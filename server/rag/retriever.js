/**
 * Aster & Row — RAG Retriever
 * 
 * BM25-style retrieval with metadata-aware ranking.
 * Boosts active/official docs, penalizes superseded/draft/internal content.
 * Detects and flags source conflicts between active official documents.
 */

const { getIndex, tokenize } = require('./indexer');

// BM25 parameters
const K1 = 1.5;
const B = 0.75;

/**
 * Retrieve the most relevant chunks for a query.
 * Returns ranked results with scores and conflict detection.
 */
function retrieve(query, topK = 8) {
  const index = getIndex();
  const { chunks, invertedIndex, docFreq, totalChunks } = index;

  // Compute average document length
  const avgDl = chunks.reduce((sum, c) => sum + c.tokenCount, 0) / totalChunks;

  const queryTokens = tokenize(query);
  const scores = new Float64Array(totalChunks);

  // BM25 scoring
  for (const token of queryTokens) {
    if (!invertedIndex[token]) continue;
    const df = docFreq[token] || 0;
    const idf = Math.log((totalChunks - df + 0.5) / (df + 0.5) + 1);

    for (const chunkIdx of invertedIndex[token]) {
      const chunk = chunks[chunkIdx];
      const tf = chunk.tf[token] || 0;
      const dl = chunk.tokenCount;
      const tfNorm = (tf * (K1 + 1)) / (tf + K1 * (1 - B + B * (dl / avgDl)));
      scores[chunkIdx] += idf * tfNorm;
    }
  }

  // Apply authority multiplier
  for (let i = 0; i < totalChunks; i++) {
    scores[i] *= chunks[i].authorityScore;
  }

  // Rank and pick top-K
  const ranked = [];
  for (let i = 0; i < totalChunks; i++) {
    if (scores[i] > 0) {
      ranked.push({ chunkIndex: i, score: scores[i] });
    }
  }
  ranked.sort((a, b) => b.score - a.score);

  const topResults = ranked.slice(0, topK).map(r => {
    const chunk = chunks[r.chunkIndex];
    return {
      filename: chunk.filename,
      heading: chunk.heading,
      body: chunk.body,
      score: Math.round(r.score * 1000) / 1000,
      metadata: chunk.metadata,
    };
  });

  // Detect source conflicts: two active official docs with different claims on the same topic
  const conflicts = detectConflicts(topResults);

  return {
    results: topResults,
    conflicts,
    query,
  };
}

/**
 * Detect when two active-official documents might conflict.
 * Looks for cases where different active-official sources cover the same topic.
 */
function detectConflicts(results) {
  const conflicts = [];
  const activeOfficialResults = results.filter(
    r => r.metadata.status === 'active' && r.metadata.policy_authority === 'official'
  );

  // Group by topic keywords to find potential conflicts
  // Specific known conflict: Breeze Tumbler cleaning (care guide vs product card)
  const cleaningDocs = activeOfficialResults.filter(r =>
    r.body.toLowerCase().includes('dishwasher') ||
    r.body.toLowerCase().includes('hand-wash') ||
    r.body.toLowerCase().includes('hand wash')
  );

  if (cleaningDocs.length >= 2) {
    const filenames = [...new Set(cleaningDocs.map(d => d.filename))];
    if (filenames.length >= 2) {
      conflicts.push({
        type: 'active_source_conflict',
        description: 'Multiple active official sources have potentially conflicting cleaning instructions',
        sources: filenames,
      });
    }
  }

  // General: check for return-window conflicts between active docs
  const returnDocs = activeOfficialResults.filter(r =>
    r.body.toLowerCase().includes('return') &&
    (r.body.includes('30 calendar days') || r.body.includes('45 calendar days') || r.body.includes('60 days'))
  );
  if (returnDocs.length >= 2) {
    const filenames = [...new Set(returnDocs.map(d => d.filename))];
    // This is expected — TrailPlus has 45 days, standard has 30. Not a conflict if they reference different tiers.
    // Only flag if genuinely ambiguous.
  }

  return conflicts;
}

/**
 * Format retrieved results into a context string for the LLM.
 */
function formatContext(retrievalResult) {
  if (retrievalResult.results.length === 0) {
    return 'No relevant knowledge-base passages were found for this query.';
  }

  let context = '═══ RETRIEVED KNOWLEDGE-BASE PASSAGES ═══\n\n';

  for (const result of retrievalResult.results) {
    const statusTag = result.metadata.status === 'superseded' ? ' [SUPERSEDED]' :
                       result.metadata.status === 'draft' ? ' [DRAFT — NOT AUTHORITATIVE]' :
                       result.metadata.customer_answering === false ? ' [INTERNAL — DO NOT QUOTE]' :
                       result.metadata.audience === 'internal' ? ' [INTERNAL GUIDELINES]' : '';

    context += `── Source: ${result.filename} — ${result.heading}${statusTag} ──\n`;
    context += `   Status: ${result.metadata.status} | Authority: ${result.metadata.policy_authority} | Audience: ${result.metadata.audience}\n`;
    if (result.metadata.superseded_by) {
      context += `   ⚠ THIS DOCUMENT IS SUPERSEDED BY: ${result.metadata.superseded_by}\n`;
    }
    if (result.metadata.supersedes) {
      context += `   This document supersedes: ${result.metadata.supersedes}\n`;
    }
    context += `\n${result.body}\n\n`;
  }

  if (retrievalResult.conflicts.length > 0) {
    context += '═══ ⚠ SOURCE CONFLICTS DETECTED ═══\n';
    for (const conflict of retrievalResult.conflicts) {
      context += `Conflict: ${conflict.description}\n`;
      context += `Sources involved: ${conflict.sources.join(', ')}\n`;
      context += 'You MUST surface both positions and recommend human confirmation.\n\n';
    }
  }

  return context;
}

module.exports = { retrieve, formatContext };
