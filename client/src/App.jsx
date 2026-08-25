import { useState, useRef, useEffect, useCallback } from 'react';
import './App.css';

/* ── API Helper ── */
const API_BASE = '/api';

async function sendMessage(sessionId, message) {
  const res = await fetch(`${API_BASE}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, message }),
  });
  if (!res.ok) throw new Error(`Server error: ${res.status}`);
  return res.json();
}

async function resetChat(sessionId) {
  await fetch(`${API_BASE}/chat/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId }),
  });
}

/* ── Simple Markdown Renderer ── */
function renderMarkdown(text) {
  if (!text) return '';
  let html = text
    // Bold
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    // Italic
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    // Inline code
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    // Headers
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    // Unordered lists
    .replace(/^[-*] (.+)$/gm, '<li>$1</li>')
    // Line breaks
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br/>');
  
  // Wrap in paragraphs
  html = '<p>' + html + '</p>';
  
  // Fix list items
  html = html.replace(/(<li>.*?<\/li>)/gs, '<ul>$1</ul>');
  html = html.replace(/<\/ul>\s*<ul>/g, '');
  
  // Clean up empty paragraphs
  html = html.replace(/<p>\s*<\/p>/g, '');
  html = html.replace(/<p>\s*<ul>/g, '<ul>');
  html = html.replace(/<\/ul>\s*<\/p>/g, '</ul>');
  html = html.replace(/<p>\s*<h([1-3])>/g, '<h$1>');
  html = html.replace(/<\/h([1-3])>\s*<\/p>/g, '</h$1>');
  
  return html;
}

/* ── Suggestion Cards ── */
const SUGGESTIONS = [
  { icon: '📦', text: 'What is the return policy for a regular customer?' },
  { icon: '🔍', text: 'Where is my order ORD-1007?' },
  { icon: '🌍', text: 'Do you ship internationally?' },
  { icon: '🛡️', text: 'Do your products have a lifetime warranty?' },
];

/* ── Generate Session ID ── */
function generateSessionId() {
  return 'sess-' + Date.now() + '-' + Math.random().toString(36).substring(2, 8);
}

/* ── Main App Component ── */
function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [sessionId] = useState(generateSessionId);
  const [showDebug, setShowDebug] = useState(false);
  const [lastDebug, setLastDebug] = useState(null);
  const [error, setError] = useState(null);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  // Auto-scroll to bottom
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading, scrollToBottom]);

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Send message handler
  const handleSend = useCallback(async (messageText) => {
    const text = (messageText || input).trim();
    if (!text || isLoading) return;

    setInput('');
    setError(null);

    // Add user message
    const userMsg = { role: 'user', content: text, id: Date.now() };
    setMessages(prev => [...prev, userMsg]);
    setIsLoading(true);

    try {
      const data = await sendMessage(sessionId, text);
      
      const agentMsg = {
        role: 'agent',
        content: data.response,
        sources: data.sources || [],
        hasHandoff: data.hasHandoff || false,
        toolCalls: data.toolCalls || [],
        conflicts: data.conflicts || [],
        id: Date.now() + 1,
      };
      
      setMessages(prev => [...prev, agentMsg]);
      
      if (data.debug) {
        setLastDebug(data.debug);
      }
    } catch (err) {
      setError(err.message);
      setMessages(prev => [...prev, {
        role: 'error',
        content: 'Failed to get a response. Please check that the server is running and try again.',
        id: Date.now() + 1,
      }]);
    } finally {
      setIsLoading(false);
      inputRef.current?.focus();
    }
  }, [input, isLoading, sessionId]);

  // Handle Enter key
  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }, [handleSend]);

  // Reset conversation
  const handleReset = useCallback(async () => {
    await resetChat(sessionId);
    setMessages([]);
    setLastDebug(null);
    setError(null);
    inputRef.current?.focus();
  }, [sessionId]);

  // Auto-resize textarea
  const handleInputChange = useCallback((e) => {
    setInput(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px';
  }, []);

  return (
    <>
      {/* Background orbs */}
      <div className="app-background">
        <div className="orb orb-1" />
        <div className="orb orb-2" />
        <div className="orb orb-3" />
      </div>

      <div className="app-container">
        {/* Header */}
        <header className="app-header">
          <div className="header-brand">
            <div className="header-logo">✦</div>
            <div>
              <div className="header-title">Aster & Row</div>
              <div className="header-subtitle">
                <span className="status-dot" style={{ display: 'inline-block', marginRight: 6, verticalAlign: 'middle' }} />
                AI Support Agent
              </div>
            </div>
          </div>
          <div className="header-actions">
            <button
              className="btn-icon"
              onClick={() => setShowDebug(!showDebug)}
              title="Toggle debug panel"
              id="btn-debug"
            >
              🔍
            </button>
            <button
              className="btn-icon"
              onClick={handleReset}
              title="New conversation"
              id="btn-reset"
            >
              🔄
            </button>
          </div>
        </header>

        {/* Messages */}
        <div className="messages-container" id="messages-area">
          {messages.length === 0 ? (
            <div className="welcome-screen">
              <div className="welcome-icon">✦</div>
              <h1 className="welcome-title">How can I help you today?</h1>
              <p className="welcome-subtitle">
                I'm the Aster & Row support assistant. Ask me about orders, returns, shipping, products, warranty, and more.
              </p>
              <div className="welcome-suggestions">
                {SUGGESTIONS.map((s, i) => (
                  <button
                    key={i}
                    className="suggestion-card"
                    onClick={() => handleSend(s.text)}
                    id={`suggestion-${i}`}
                  >
                    <span className="suggestion-icon">{s.icon}</span>
                    <span className="suggestion-text">{s.text}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg) => (
                <MessageBubble key={msg.id} message={msg} />
              ))}
              {isLoading && (
                <div className="message message-agent">
                  <div className="message-avatar avatar-agent">✦</div>
                  <div className="message-content typing-indicator">
                    <div className="typing-dots">
                      <div className="typing-dot" />
                      <div className="typing-dot" />
                      <div className="typing-dot" />
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="input-container">
          {error && (
            <div className="error-message" style={{ marginBottom: 10 }}>
              ⚠️ {error}
            </div>
          )}
          <div className="input-wrapper">
            <textarea
              ref={inputRef}
              className="chat-input"
              value={input}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              placeholder="Ask about orders, returns, shipping..."
              rows={1}
              disabled={isLoading}
              id="chat-input"
            />
            <button
              className="btn-send"
              onClick={() => handleSend()}
              disabled={!input.trim() || isLoading}
              id="btn-send"
            >
              ↑
            </button>
          </div>
          <div className="input-hint">
            Press Enter to send · Shift+Enter for new line
          </div>
        </div>
      </div>

      {/* Debug Panel */}
      {showDebug && lastDebug && (
        <div className="debug-panel">
          <div className="debug-header">
            <span>🔍 Debug Trace</span>
            <button className="btn-icon" onClick={() => setShowDebug(false)} style={{ width: 28, height: 28, fontSize: 12 }}>✕</button>
          </div>
          <div className="debug-content">
            {JSON.stringify(lastDebug, null, 2)}
          </div>
        </div>
      )}
    </>
  );
}

/* ── Message Bubble Component ── */
function MessageBubble({ message }) {
  if (message.role === 'error') {
    return (
      <div className="error-message">
        ⚠️ {message.content}
      </div>
    );
  }

  const isUser = message.role === 'user';
  const uniqueSources = message.sources
    ? [...new Map(message.sources.map(s => [s.filename, s])).values()]
        .filter(s => s.status === 'active' && s.authority === 'official')
    : [];

  return (
    <div className={`message ${isUser ? 'message-user' : 'message-agent'}`}>
      <div className={`message-avatar ${isUser ? 'avatar-user' : 'avatar-agent'}`}>
        {isUser ? '👤' : '✦'}
      </div>
      <div>
        <div
          className="message-content"
          dangerouslySetInnerHTML={{
            __html: isUser ? message.content : renderMarkdown(message.content),
          }}
        />
        
        {/* Tool Calls */}
        {message.toolCalls?.length > 0 && (
          <div className="message-sources" style={{ borderTopColor: 'rgba(16, 185, 129, 0.2)' }}>
            {message.toolCalls.map((tc, i) => (
              <span key={i} className="source-chip" style={{ 
                background: 'rgba(16, 185, 129, 0.1)', 
                borderColor: 'rgba(16, 185, 129, 0.2)',
                color: '#10b981'
              }}>
                <span className="source-chip-icon">⚡</span>
                {tc.tool}({tc.arguments?.order_id || '...'})
                {tc.success ? ' ✓' : ' ✗'}
              </span>
            ))}
          </div>
        )}
        
        {/* Sources */}
        {uniqueSources.length > 0 && (
          <div className="message-sources">
            {uniqueSources.map((source, i) => (
              <span key={i} className="source-chip">
                <span className="source-chip-icon">📄</span>
                {source.filename.replace('.md', '')}
              </span>
            ))}
          </div>
        )}

        {/* Conflicts */}
        {message.conflicts?.length > 0 && (
          <div className="handoff-banner" style={{ background: 'rgba(239, 68, 68, 0.1)', borderColor: 'rgba(239, 68, 68, 0.25)', color: '#ef4444' }}>
            <span className="handoff-icon">⚠️</span>
            <span>Source conflict detected — {message.conflicts[0].description}</span>
          </div>
        )}

        {/* Handoff Banner */}
        {message.hasHandoff && (
          <div className="handoff-banner">
            <span className="handoff-icon">🤝</span>
            <span>Human support recommended for this inquiry</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
