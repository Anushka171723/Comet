/**
 * Aster & Row — Observability Logger
 * 
 * Structured JSON logging for debugging and tracing agent behavior.
 * Logs user messages, retrieved passages, tool calls, and final responses.
 * NEVER logs secrets, internal fields, or sensitive customer data.
 */

const DEBUG = process.env.DEBUG === 'true';

const LOG_LEVELS = {
  INFO: 'INFO',
  DEBUG: 'DEBUG',
  WARN: 'WARN',
  ERROR: 'ERROR',
  TRACE: 'TRACE',
};

/**
 * Create a structured log entry.
 */
function log(level, event, data = {}) {
  if (level === LOG_LEVELS.DEBUG && !DEBUG) return;
  if (level === LOG_LEVELS.TRACE && !DEBUG) return;

  const entry = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...data,
  };

  // Sanitize: never log sensitive fields
  if (entry.orderData) {
    delete entry.orderData.customer;
    delete entry.orderData.internal;
  }

  const output = JSON.stringify(entry, null, DEBUG ? 2 : 0);
  
  if (level === LOG_LEVELS.ERROR) {
    console.error(output);
  } else if (level === LOG_LEVELS.WARN) {
    console.warn(output);
  } else {
    console.log(output);
  }
}

/**
 * Log a user message received.
 */
function logUserMessage(sessionId, message, historyLength) {
  log(LOG_LEVELS.INFO, 'user_message', {
    sessionId,
    message: message.substring(0, 500),
    historyLength,
  });
}

/**
 * Log retrieved passages from RAG.
 */
function logRetrieval(sessionId, query, results) {
  log(LOG_LEVELS.DEBUG, 'rag_retrieval', {
    sessionId,
    query,
    resultCount: results.results.length,
    passages: results.results.map(r => ({
      filename: r.filename,
      heading: r.heading,
      score: r.score,
      status: r.metadata.status,
      authority: r.metadata.policy_authority,
    })),
    conflicts: results.conflicts,
  });
}

/**
 * Log a tool call (order lookup).
 */
function logToolCall(sessionId, toolName, args, result) {
  const sanitizedResult = { ...result };
  // Remove any accidentally included sensitive data
  if (sanitizedResult.order) {
    sanitizedResult.order = {
      order_id: sanitizedResult.order.order_id,
      status: sanitizedResult.order.status,
      item_count: sanitizedResult.order.items?.length,
    };
  }

  log(LOG_LEVELS.INFO, 'tool_call', {
    sessionId,
    tool: toolName,
    arguments: args,
    result_summary: sanitizedResult,
  });
}

/**
 * Log the final agent response.
 */
function logAgentResponse(sessionId, response, hasHandoff) {
  log(LOG_LEVELS.INFO, 'agent_response', {
    sessionId,
    responseLength: response.length,
    hasHandoff,
    preview: response.substring(0, 200),
  });
}

/**
 * Log errors and fallbacks.
 */
function logError(sessionId, error, context = '') {
  log(LOG_LEVELS.ERROR, 'error', {
    sessionId,
    error: error.message || String(error),
    context,
    stack: DEBUG ? error.stack : undefined,
  });
}

/**
 * Log conversation history snapshot (debug only).
 */
function logConversationHistory(sessionId, history) {
  log(LOG_LEVELS.TRACE, 'conversation_history', {
    sessionId,
    turns: history.length,
    messages: history.map(h => ({
      role: h.role,
      preview: (typeof h.parts?.[0]?.text === 'string'
        ? h.parts[0].text.substring(0, 100)
        : '[non-text]'),
    })),
  });
}

module.exports = {
  logUserMessage,
  logRetrieval,
  logToolCall,
  logAgentResponse,
  logError,
  logConversationHistory,
  LOG_LEVELS,
};
