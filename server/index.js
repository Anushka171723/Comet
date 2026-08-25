/**
 * Aster & Row — Express Server
 * 
 * API endpoints for the AI Support Agent.
 * Serves the React frontend in production mode.
 */

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { processMessage, resetSession } = require('./agent/agent');
const { getIndex } = require('./rag/indexer');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Serve React build in production
const clientBuildPath = path.join(__dirname, '..', 'client', 'dist');
app.use(express.static(clientBuildPath));

// ────────────────────────────────────────
// API Routes
// ────────────────────────────────────────

/**
 * POST /api/chat
 * Process a chat message within a session.
 * Body: { sessionId?: string, message: string }
 * Returns: { sessionId, response, sources, conflicts, toolCalls, hasHandoff }
 */
app.post('/api/chat', async (req, res) => {
  try {
    const { message, sessionId: providedSessionId } = req.body;

    if (!message || typeof message !== 'string' || message.trim().length === 0) {
      return res.status(400).json({ error: 'Message is required and must be a non-empty string.' });
    }

    const sessionId = providedSessionId || uuidv4();

    const result = await processMessage(sessionId, message.trim());

    res.json({
      sessionId,
      ...result,
    });
  } catch (error) {
    console.error('Chat error:', error);
    res.status(500).json({
      error: 'Internal server error. Please try again.',
      details: process.env.DEBUG === 'true' ? error.message : undefined,
    });
  }
});

/**
 * POST /api/chat/reset
 * Reset a conversation session.
 * Body: { sessionId: string }
 */
app.post('/api/chat/reset', (req, res) => {
  const { sessionId } = req.body;
  if (sessionId) {
    resetSession(sessionId);
  }
  res.json({ success: true, message: 'Session reset.' });
});

/**
 * GET /api/health
 * Health check endpoint.
 */
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'Aster & Row Support Agent',
    timestamp: new Date().toISOString(),
  });
});

/**
 * GET /api/debug/index
 * Debug endpoint to inspect the RAG index (only in DEBUG mode).
 */
app.get('/api/debug/index', (req, res) => {
  if (process.env.DEBUG !== 'true') {
    return res.status(403).json({ error: 'Debug mode is not enabled.' });
  }

  const index = getIndex();
  res.json({
    totalChunks: index.totalChunks,
    documents: [...new Set(index.chunks.map(c => c.filename))],
    chunks: index.chunks.map(c => ({
      filename: c.filename,
      heading: c.heading,
      authorityScore: c.authorityScore,
      status: c.metadata.status,
      authority: c.metadata.policy_authority,
      tokenCount: c.tokenCount,
    })),
  });
});

// SPA fallback — serve React app for all non-API routes
app.get('*', (req, res) => {
  const indexPath = path.join(clientBuildPath, 'index.html');
  const fs = require('fs');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.json({
      message: 'Aster & Row Support Agent API is running.',
      hint: 'Run "cd client && npm run build" to serve the frontend, or "cd client && npm run dev" for development.',
      endpoints: {
        chat: 'POST /api/chat',
        reset: 'POST /api/chat/reset',
        health: 'GET /api/health',
      },
    });
  }
});

// ────────────────────────────────────────
// Start Server
// ────────────────────────────────────────

// Pre-warm the RAG index
getIndex();

app.listen(PORT, () => {
  console.log(`\n${'═'.repeat(60)}`);
  console.log(`  🌟 Aster & Row Support Agent`);
  console.log(`  📡 Server running at http://localhost:${PORT}`);
  console.log(`  🔍 Debug mode: ${process.env.DEBUG === 'true' ? 'ON' : 'OFF'}`);
  console.log(`${'═'.repeat(60)}\n`);
});

module.exports = app;
