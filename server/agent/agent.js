/**
 * Aster & Row — Agent Controller
 * 
 * Orchestrates the Gemini LLM with RAG retrieval and tool calling.
 * Handles multi-turn conversation, tool execution loop, and response formatting.
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');
const { SYSTEM_PROMPT } = require('./systemPrompt');
const { retrieve, formatContext } = require('../rag/retriever');
const { lookupOrder, ORDER_LOOKUP_DECLARATION } = require('../tools/orderLookup');
const logger = require('../observability/logger');

let genAI = null;
let model = null;

function initializeModel() {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY environment variable is required. Get one at https://aistudio.google.com/apikey');
  }

  genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  model = genAI.getGenerativeModel({
    model: 'gemini-3.6-flash',
    systemInstruction: SYSTEM_PROMPT,
    tools: [{
      functionDeclarations: [ORDER_LOOKUP_DECLARATION],
    }],
  });

  console.log('[Agent] Initialized Gemini 2.0 Flash with order_lookup tool');
}

// In-memory session store
const sessions = new Map();

const MAX_HISTORY_TURNS = 20; // Keep last 20 turns (10 exchanges)

/**
 * Get or create a conversation session.
 */
function getSession(sessionId) {
  if (!sessions.has(sessionId)) {
    sessions.set(sessionId, {
      history: [],
      createdAt: new Date().toISOString(),
    });
  }
  return sessions.get(sessionId);
}

/**
 * Reset a conversation session.
 */
function resetSession(sessionId) {
  sessions.delete(sessionId);
}

/**
 * Generate content with exponential backoff on rate limits / temporary errors.
 */
async function generateWithRetry(contents, maxRetries = 5, initialDelay = 2500) {
  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await model.generateContent({ contents });
    } catch (err) {
      lastErr = err;
      const msg = err.message || '';
      const isThrottled = msg.includes('429') ||
        msg.includes('Resource has been exhausted') ||
        msg.includes('Quota exceeded') ||
        msg.includes('overloaded') ||
        msg.includes('503');

      if (isThrottled && attempt < maxRetries) {
        const delay = initialDelay * Math.pow(2, attempt) + Math.floor(Math.random() * 1000);
        console.warn(`[Agent] API rate limit/overload encountered. Retrying in ${Math.round(delay / 1000)}s (attempt ${attempt + 1}/${maxRetries})...`);
        await new Promise(r => setTimeout(r, delay));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

/**
 * Process a user message and generate a response.
 * Handles RAG retrieval, tool calling loop, and response generation.
 */
async function processMessage(sessionId, userMessage) {
  if (!model) initializeModel();

  const session = getSession(sessionId);
  const traceData = {
    sessionId,
    userMessage,
    retrievalResults: null,
    toolCalls: [],
    finalResponse: null,
    hasHandoff: false,
    error: null,
  };

  try {
    // 1. Log incoming message
    logger.logUserMessage(sessionId, userMessage, session.history.length);
    logger.logConversationHistory(sessionId, session.history);

    // 2. Multi-turn query enrichment for RAG retrieval
    let retrievalQuery = userMessage;
    if (session.history.length > 0) {
      const lastUserTurns = session.history
        .filter(h => h.role === 'user')
        .slice(-2)
        .map(h => h.parts?.[0]?.text || '')
        .filter(Boolean);
      if (lastUserTurns.length > 0) {
        retrievalQuery = `${lastUserTurns.join(' ')} ${userMessage}`;
      }
    }

    // 3. RAG Retrieval — find relevant knowledge-base passages
    const retrievalResult = retrieve(retrievalQuery);
    traceData.retrievalResults = retrievalResult;
    logger.logRetrieval(sessionId, retrievalQuery, retrievalResult);

    // 4. Format context from retrieved passages
    const ragContext = formatContext(retrievalResult);

    // 5. Build the augmented user message with RAG context
    const augmentedMessage = `${ragContext}\n\n═══ CUSTOMER MESSAGE ═══\n${userMessage}`;

    // 6. Build conversation contents for Gemini
    const contents = [
      ...session.history,
      { role: 'user', parts: [{ text: augmentedMessage }] },
    ];

    // 7. Generate response (with potential tool calling loop and backoff retry)
    let response = await generateWithRetry(contents);
    let result = response.response;
    let iterationCount = 0;
    const MAX_TOOL_ITERATIONS = 5;

    // Tool calling loop
    while (iterationCount < MAX_TOOL_ITERATIONS) {
      const candidate = result.candidates?.[0];
      if (!candidate) break;

      const parts = candidate.content?.parts || [];
      const functionCalls = parts.filter(p => p.functionCall);

      if (functionCalls.length === 0) break; // No tool calls, we're done

      // Process each function call
      const functionResponses = [];
      for (const part of functionCalls) {
        const { name, args } = part.functionCall;

        if (name === 'order_lookup') {
          const lookupResult = lookupOrder(args.order_id);
          traceData.toolCalls.push({
            tool: name,
            arguments: args,
            result: lookupResult,
          });
          logger.logToolCall(sessionId, name, args, lookupResult);

          functionResponses.push({
            functionResponse: {
              name,
              response: lookupResult,
            },
          });
        }
      }

      // Add the model's tool call and tool response to contents
      contents.push({ role: 'model', parts });
      contents.push({ role: 'user', parts: functionResponses });

      // Generate next response with tool results
      response = await generateWithRetry(contents);
      result = response.response;
      iterationCount++;
    }

    // 7. Extract final text response
    const finalText = result.text() || 'I apologize, but I was unable to generate a response. Please try again or contact our support team.';

    // 8. Check for handoff recommendation
    const hasHandoff = finalText.includes('🤝') ||
      finalText.toLowerCase().includes('recommend contacting') ||
      finalText.toLowerCase().includes('contact our support') ||
      finalText.toLowerCase().includes('human support') ||
      finalText.toLowerCase().includes('reach out to') ||
      finalText.toLowerCase().includes('recommend reaching out') ||
      finalText.toLowerCase().includes('human agent') ||
      finalText.toLowerCase().includes('support team');

    traceData.hasHandoff = hasHandoff;
    traceData.finalResponse = finalText;

    // 9. Update conversation history (store original user message, not augmented)
    session.history.push({ role: 'user', parts: [{ text: userMessage }] });
    session.history.push({ role: 'model', parts: [{ text: finalText }] });

    // Also add tool call/response pairs to history for context
    for (const tc of traceData.toolCalls) {
      // These are already in the model's context for this turn
    }

    // Trim history if too long
    if (session.history.length > MAX_HISTORY_TURNS * 2) {
      session.history = session.history.slice(-MAX_HISTORY_TURNS * 2);
    }

    // 10. Log final response
    logger.logAgentResponse(sessionId, finalText, hasHandoff);

    return {
      response: finalText,
      sources: retrievalResult.results.map(r => ({
        filename: r.filename,
        heading: r.heading,
        status: r.metadata.status,
        authority: r.metadata.policy_authority,
      })),
      conflicts: retrievalResult.conflicts,
      toolCalls: traceData.toolCalls.map(tc => ({
        tool: tc.tool,
        arguments: tc.arguments,
        success: tc.result.success,
      })),
      hasHandoff,
      debug: process.env.DEBUG === 'true' ? traceData : undefined,
    };

  } catch (error) {
    logger.logError(sessionId, error, 'processMessage');
    traceData.error = error.message;

    return {
      response: 'I apologize, but I encountered an error processing your request. Please try again or contact our support team for assistance.',
      sources: [],
      conflicts: [],
      toolCalls: [],
      hasHandoff: true,
      error: error.message,
      debug: process.env.DEBUG === 'true' ? traceData : undefined,
    };
  }
}

module.exports = { processMessage, resetSession, initializeModel };
