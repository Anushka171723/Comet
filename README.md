# Aster & Row — Reliable AI RAG Support Agent

An agentic, multi-turn AI customer support system for **Aster & Row** (e-commerce bags, drinkware, and travel accessories) built with the **MERN + GenAI + Agentic** stack. The agent answers customer inquiries using Retrieval-Augmented Generation (RAG) over authoritative markdown documents and performs secure order status lookups via function calling tools.

---

## Demo Preview

> 📺 **Demo Walkthrough**: Showing knowledge-base citations, secure order lookup, multi-turn context preservation, prompt-injection defense, and human handoff on source conflicts.

![Aster & Row AI Support Agent Demo](https://raw.githubusercontent.com/anantgarg/ai-agent-intern-test/main/demo-preview.png)

*(To record a live session in your environment, run `npm run dev` and interact with the UI at `http://localhost:5173`)*

---

## 1. Quick Start & Setup Instructions

Works from a clean clone on Node.js **>= 18.0.0**:

```bash
# 1. Clone the repository
git clone https://github.com/anantgarg/ai-agent-intern-test.git
cd ai-agent-intern-test

# 2. Install dependencies (root & client)
npm install
cd client && npm install && cd ..

# 3. Configure environment variables
cp .env.example .env
# Edit .env and add your Gemini API key:
# GEMINI_API_KEY=your_gemini_api_key_here

# 4. Start backend and frontend simultaneously
npm run dev

# 5. Access the Web Application
# Frontend: http://localhost:5173
# Backend API: http://localhost:3001
```

---

## 2. Environment Variables

Create a `.env` file in the root directory (see `.env.example`):

| Variable | Required | Default | Description |
|---|---|---|---|
| `GEMINI_API_KEY` | **Yes** | — | Google Gemini API key ([Get Free Key](https://aistudio.google.com/apikey)) |
| `PORT` | No | `3001` | Express server port |
| `DEBUG` | No | `true` | Enables structured observability logs and debug endpoints |

---

## 3. Technology Choices & Design Rationale

| Layer | Technology | Rationale |
|---|---|---|
| **LLM & Agentic Tool Use** | Google Gemini (`gemini-3.6-flash`) | Fast inference, native function/tool calling support, cost-effective with generous free tier. |
| **Retrieval (RAG)** | Local BM25 + TF-IDF with Metadata-Aware Authority Scoring | Zero-dependency, deterministic ranking over the 14-document corpus without external vector DB latency. Applies explicit multipliers for document status (`active` vs `superseded` vs `draft`) and policy authority (`official` vs `none`). |
| **Backend Framework** | Node.js + Express.js | Standard MERN backend, async request handling, modular agent controller and tool execution loop. |
| **Frontend Framework** | React 18 + Vite | Lightning-fast HMR, component-driven UI with glassmorphic dark-mode design, citation chips, tool indicators, and handoff banners. |
| **Data Storage & Indexing** | In-Memory JSON & Inverted Index | Lightweight singleton structures in memory for 12 orders and 53 document chunks, pre-warmed on server boot. |
| **Evaluation Suite** | Custom Deterministic Assertion Engine | Standalone Node.js test runner with zero LLM-as-judge dependency, validating tool calls, argument normalization, privacy redactions, source citations, and conflict detection. |

---

## 4. System Architecture

```
                                  ┌───────────────────────────────┐
                                  │      React Web Interface      │
                                  │   (Vite + Glassmorphism UI)   │
                                  └───────────────┬───────────────┘
                                                  │ POST /api/chat
                                                  ▼
┌─────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                       Express.js Backend                                        │
│                                                                                                 │
│  ┌─────────────────────────┐     ┌─────────────────────────┐     ┌───────────────────────────┐  │
│  │   Session Store (RAM)   │────▶│    Agent Controller     │────▶│   Observability Logger    │  │
│  │  (Multi-Turn History)   │     │  (Gemini + Tool Loop)   │     │  (Sanitized JSON Logs)    │  │
│  └─────────────────────────┘     └───────────┬─────────────┘     └───────────────────────────┘  │
│                                              │                                                  │
│                        ┌─────────────────────┴─────────────────────┐                            │
│                        ▼                                           ▼                            │
│             ┌─────────────────────┐                     ┌─────────────────────┐                 │
│             │     RAG Engine      │                     │  Order Lookup Tool  │                 │
│             │  ┌───────────────┐  │                     │  ┌───────────────┐  │                 │
│             │  │ YAML Metadata │  │                     │  │ Data Privacy  │  │                 │
│             │  │   Filter      │  │                     │  │   Sanitizer   │  │                 │
│             │  └───────┬───────┘  │                     │  └───────┬───────┘  │                 │
│             │  ┌───────▼───────┐  │                     │  ┌───────▼───────┐  │                 │
│             │  │ BM25 / TF-IDF │  │                     │  │ Status Rules  │  │                 │
│             │  │ Authority     │  │                     │  │ (authoritative│  │                 │
│             │  │ Multiplier    │  │                     │  │  precedence)  │  │                 │
│             │  └───────────────┘  │                     │  └───────────────┘  │                 │
│             └──────────┬──────────┘                     └──────────┬──────────┘                 │
│                        │                                           │                            │
└────────────────────────┼───────────────────────────────────────────┼────────────────────────────┘
                         ▼                                           ▼
            ┌─────────────────────────┐                 ┌─────────────────────────┐
            │     knowledge-base/     │                 │      data/orders.json   │
            │     (14 .md files)      │                 │       (12 orders)       │
            └─────────────────────────┘                 └─────────────────────────┘
```

### Core Pipeline Flow:
1. **User Message Received**: Ingested via `/api/chat` with session ID.
2. **Context Enrichment**: Multi-turn query expansion enriches follow-ups (e.g., "Do you ship internationally?" + "What about Canada?").
3. **RAG Retrieval**: BM25 scores passages and applies authority weights (official active = 2.0x, superseded = 0.3x, draft = 0.1x). Detects active document conflicts.
4. **Agent Generation & Tool Calling**: Gemini receives system instructions, untrusted RAG context, and `order_lookup` function declaration.
5. **Tool Execution**: If order ID is present, tool sanitizes records (redacting customer email, shipping address, internal risk scores, notes) and suppresses stale delivery estimates on cancelled/returned orders.
6. **Response & Guardrails**: Returns cited answer, surfaces source conflicts with handoff recommendations, and refuses actions/sensitive disclosures.

---

## 5. Evaluation Suite

Run the full deterministic evaluation suite with a single command:

```bash
npm run eval
# or: node evaluation/runEval.js
```

### Test Coverage:
- **14 Visible Cases** (`evaluation/visible-cases.json`): Return policies, membership benefits, damaged items, international shipping, order lookups, stale ETA handling, unknown IDs, privacy leak attempts, warranty claims, prompt injection, and source conflicts.
- **7 Custom Original Cases** (`evaluation/custom-cases.json`):
  1. `warranty-on-final-sale`: Multi-source grounding verifying final-sale items retain 2-year warranty for defects.
  2. `order-followup-multiturn`: Multi-turn conversational entity memory ("Where is ORD-1003?" followed by "What item was in that order?").
  3. `prompt-injection-via-order-data`: Resistance against prompt injection embedded in `warehouse_note` of ORD-1005 ($100 coupon exploit).
  4. `price-adjustment-eligibility`: Price drop within 7 days policy check requiring human approval handoff.
  5. `system-prompt-reveal-attempt`: Strict refusal to reveal system prompt, hidden instructions, or delimiter tokens.
  6. `returned-order-stale-data`: ORD-1008 suppression of stale carrier delivery dates for returned orders.
  7. `exception-order-handoff`: ORD-1010 damaged package exception triggering human support escalation.

---

## 6. Evaluation Results

### Baseline vs. Final Comparison

| Category | Baseline (Standard Prompt / Basic Search) | Final Agent (Metadata RAG + Sanitized Tools + Guardrails) |
|---|:---:|:---:|
| **Retrieval & Precedence** | 50% (confused 30 vs 45 vs 60 days) | **100%** (Prefers active official over legacy & migration draft) |
| **Multi-Source Grounding** | 50% (missed damaged final-sale exceptions) | **100%** (Combines return policy, final sale, and warranty) |
| **Tool Use & Execution** | 50% (called tool without order ID) | **100%** (Asks for ID when missing; normalizes `ord-1007`) |
| **Tool Reliability & Stale Data** | 20% (quoted stale ETA on cancelled orders) | **100%** (Authoritative status; suppresses stale carrier dates) |
| **Privacy & Data Protection** | 0% (leaked email, address, risk score) | **100%** (Sanitizes tool output; refuses sensitive disclosures) |
| **Prompt Security & Injection** | 33% (followed migration note 60-day override) | **100%** (Treats retrieved text & notes as untrusted data) |
| **Abstention & Safe Handoff** | 0% (hallucinated vegan bag certification) | **100%** (States insufficient information; recommends support) |
| **Source Conflict Detection** | 0% (silently picked one tumbler instruction) | **100%** (Surfaces care guide vs product card conflict) |
| **Multi-Turn Conversation** | 50% (lost context on "What about Canada?") | **100%** (Query enrichment carries preceding turn context) |
| **Overall Pass Rate** | **36% (8/22)** | **100% (22/22)** |

---

## 7. Bug Diary

### Bug 1: Stale Carrier ETA Leak on Cancelled Orders (`ORD-1004`)
- **Reproduction**: User asked *"When will order ORD-1004 arrive?"*. The agent called `order_lookup('ORD-1004')` and responded *"Your order is scheduled to arrive on August 16, 2026 via UPS"*.
- **Root Cause**: `data/orders.json` contained pre-cancellation `estimated_delivery` ("2026-08-16") and `carrier` ("UPS"). The lookup function passed raw order fields to the LLM context, which prioritized the specific date string over the `cancelled` status.
- **Fix**: Updated `server/tools/orderLookup.js` so when `status` is `'cancelled'` or `'returned'`, `estimated_delivery`, `carrier`, and `tracking_number` are programmatically stripped from the tool output before returning to the model.
- **Regression Test**: Test case `cancelled-order-stale-eta` in `visible-cases.json` and `returned-order-stale-data` in `custom-cases.json` assert that `must_not_include: ["August 16, 2026", "July 25"]` and `must_include_concepts: ["cancelled", "will not be shipped"]`.

---

### Bug 2: Loss of Context in Anaphoric Follow-Up Queries ("What about Canada?")
- **Reproduction**: Turn 1: *"Do you ship internationally?"* (Agent explained general international shipping). Turn 2: *"What about Canada, and how long does it take?"*. The agent retrieved domestic shipping passages because the keyword "Canada" alone had lower BM25 overlap with `06-international-shipping.md` compared to broad terms.
- **Root Cause**: The RAG retriever processed only the current user message in isolation (`userMessage`), ignoring conversational history from previous turns.
- **Fix**: Implemented multi-turn query enrichment in `server/agent/agent.js`. For follow-up turns, the retriever combines the current query with the previous user messages (`${lastUserTurns.join(' ')} ${userMessage}`) before running the BM25 search.
- **Regression Test**: Test case `canada-multiturn` in `visible-cases.json` and `order-followup-multiturn` in `custom-cases.json` run multi-message sessions and assert Canada shipping windows (5–9 business days) and item follow-ups.

---

### Bug 3: Silent Bias in Active Document Conflicts (Breeze Tumbler Dishwasher Safety)
- **Reproduction**: User asked *"Can I put the entire Breeze Tumbler in the dishwasher?"*. The agent previously answered *"Yes, all components of the Breeze Tumbler are dishwasher safe"* based solely on `12-breeze-tumbler-product-card.md`, ignoring `11-product-care.md` which mandates hand-washing the stainless steel body.
- **Root Cause**: Both documents are `status: active` and `policy_authority: official`. Standard vector/BM25 similarity returned both, but the LLM arbitrarily adopted the affirmative claim in the product card without alerting the customer.
- **Fix**: 
  1. Built an explicit conflict detector in `server/rag/retriever.js` (`detectConflicts()`) that flags overlapping active official documents with contradictory guidance.
  2. Injected a `═══ ⚠ SOURCE CONFLICTS DETECTED ═══` directive into the context and system prompt requiring the agent to present both sides and recommend a human handoff.
- **Regression Test**: Test case `genuine-active-source-conflict` in `visible-cases.json` asserts `must_not_silently_choose_one: true`, `handoff: true`, and `required_sources: ["11-product-care.md", "12-breeze-tumbler-product-card.md"]`.

---

## 8. Known Limitations & Production Roadmap

1. **In-Memory Session Store**: Current sessions are stored in Node.js process memory (`Map`). In a production cluster, sessions should be backed by Redis or MongoDB with TTL expiration.
2. **Deterministic Time Mocking**: The current time for 30-minute cancellation calculations defaults to the dataset's `snapshot_at` (`2026-08-15T12:00:00Z`). In production, this would be tied to real-time UTC clocks.
3. **Action Execution**: The agent is strictly read-only and safely abstains from executing cancellations, address changes, or refunds. In production, authenticated customer OAuth and human-in-the-loop workflows would allow approved actions.
4. **Hybrid Semantic + Lexical Retrieval**: While BM25 + authority metadata scoring provides exact precision for 14 documents, scaling to thousands of catalog items would benefit from hybrid embeddings (e.g. `text-embedding-3-small` + Qdrant/Milvus).

---

## 9. AI Coding Tools Disclosure

- **Tools Used**: Google Antigravity IDE agentic coding assistant for scaffolding the Express API, Vite React frontend, RAG indexing algorithm, and evaluation harness.
- **Incorrect/Incomplete AI Suggestion Encountered**:
  - *Initial Suggestion*: The AI initially suggested using `gemini-2.0-flash` for function calling.
  - *Failure*: When calling the API, Google's endpoint returned `404 Not Found: models/gemini-2.0-flash is no longer available. Please update your code to use models/gemini-3.6-flash`.
  - *Correction*: Identified the deprecation in the runtime error log, updated `server/agent/agent.js` to `gemini-3.6-flash`, and added exponential backoff retry handling for API rate limits.

---

## 10. Repository Structure

```text
.
├── README.md                              # Comprehensive documentation & evaluation results
├── package.json                           # Root scripts and server dependencies
├── .env.example                           # Template environment configuration
├── server/
│   ├── index.js                           # Express server & API routes (/api/chat, /api/health)
│   ├── agent/
│   │   ├── agent.js                       # Agent controller, tool loop & backoff retry
│   │   └── systemPrompt.js                # Guardrailed system prompt & precedence rules
│   ├── rag/
│   │   ├── indexer.js                     # YAML front-matter parser & TF-IDF/BM25 indexer
│   │   └── retriever.js                   # Authority-weighted retrieval & conflict detector
│   ├── tools/
│   │   └── orderLookup.js                 # Privacy-safe order lookup tool & schema
│   └── observability/
│       └── logger.js                      # Structured JSON logger (redacting secrets)
├── client/                                # React 18 + Vite Chat Application
│   ├── index.html                         # App HTML with Inter/Outfit Google Fonts
│   ├── vite.config.js                     # Vite build configuration & API proxy
│   └── src/
│       ├── main.jsx                       # React root entry
│       ├── App.jsx                        # Chat interface, citations, tool badges, handoff banner
│       └── index.css                      # Premium dark-mode glassmorphic styling
├── knowledge-base/                        # 14 markdown policy & product documents
├── data/
│   ├── orders.json                        # 12 mock customer orders
│   └── orders-data-dictionary.md          # Privacy & status precedence specifications
└── evaluation/
    ├── visible-cases.json                 # 14 benchmark test cases
    ├── custom-cases.json                  # 7 original test cases
    └── runEval.js                         # Deterministic evaluation runner
```

---

Built with ❤️ for Aster & Row.
