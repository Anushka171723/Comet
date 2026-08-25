/**
 * Aster & Row — RAG Document Indexer
 * 
 * Parses knowledge-base Markdown files with YAML front matter,
 * splits into sections, builds a TF-IDF inverted index with
 * metadata-aware authority scoring.
 */

const fs = require('fs');
const path = require('path');

const KB_DIR = path.join(__dirname, '..', '..', 'knowledge-base');

/**
 * Parse YAML front matter from a markdown file.
 * Returns { metadata, content } where content has the front matter stripped.
 */
function parseFrontMatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) return { metadata: {}, content: text };

  const yamlBlock = match[1];
  const content = match[2];
  const metadata = {};

  for (const line of yamlBlock.split(/\r?\n/)) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    let value = line.slice(colonIdx + 1).trim();
    // Remove quotes
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    // Parse booleans
    if (value === 'true') value = true;
    else if (value === 'false') value = false;
    metadata[key] = value;
  }

  return { metadata, content };
}

/**
 * Split markdown content into sections based on headings.
 * Each section has a heading and body text.
 */
function splitIntoSections(content, filename) {
  const lines = content.split(/\r?\n/);
  const sections = [];
  let currentHeading = 'Introduction';
  let currentBody = [];

  for (const line of lines) {
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      // Save previous section if it has content
      if (currentBody.length > 0) {
        const bodyText = currentBody.join('\n').trim();
        if (bodyText.length > 0) {
          sections.push({ heading: currentHeading, body: bodyText });
        }
      }
      currentHeading = headingMatch[2].trim();
      currentBody = [];
    } else {
      currentBody.push(line);
    }
  }

  // Save last section
  if (currentBody.length > 0) {
    const bodyText = currentBody.join('\n').trim();
    if (bodyText.length > 0) {
      sections.push({ heading: currentHeading, body: bodyText });
    }
  }

  return sections;
}

/**
 * Tokenize text into lowercase words for TF-IDF.
 */
function tokenize(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 1);
}

/**
 * Compute authority score based on document metadata.
 * Higher = more authoritative and trustworthy.
 */
function computeAuthorityScore(metadata) {
  let score = 1.0;

  // Status scoring
  if (metadata.status === 'active') score *= 2.0;
  else if (metadata.status === 'superseded') score *= 0.3;
  else if (metadata.status === 'draft') score *= 0.1;

  // Policy authority scoring
  if (metadata.policy_authority === 'official') score *= 2.0;
  else if (metadata.policy_authority === 'none') score *= 0.1;

  // Audience scoring — internal docs are less relevant for customer answers
  if (metadata.audience === 'internal') score *= 0.5;

  // customer_answering flag
  if (metadata.customer_answering === false) score *= 0.05;

  return score;
}

/**
 * Build the full index from the knowledge-base directory.
 * Returns an array of indexed chunks and the inverted index.
 */
function buildIndex() {
  const files = fs.readdirSync(KB_DIR).filter(f => f.endsWith('.md')).sort();
  const chunks = [];
  const invertedIndex = {}; // word -> [chunkIndex, ...]
  const docFreq = {}; // word -> number of chunks containing word

  for (const filename of files) {
    const filepath = path.join(KB_DIR, filename);
    const raw = fs.readFileSync(filepath, 'utf-8');
    const { metadata, content } = parseFrontMatter(raw);
    const sections = splitIntoSections(content, filename);
    const authorityScore = computeAuthorityScore(metadata);

    for (const section of sections) {
      const chunkIndex = chunks.length;
      const fullText = `${section.heading}\n${section.body}`;
      const tokens = tokenize(fullText);

      // Term frequency
      const tf = {};
      for (const token of tokens) {
        tf[token] = (tf[token] || 0) + 1;
      }

      // Track doc frequency
      const uniqueTokens = new Set(tokens);
      for (const token of uniqueTokens) {
        docFreq[token] = (docFreq[token] || 0) + 1;
      }

      // Build inverted index
      for (const token of uniqueTokens) {
        if (!invertedIndex[token]) invertedIndex[token] = [];
        invertedIndex[token].push(chunkIndex);
      }

      chunks.push({
        index: chunkIndex,
        filename,
        heading: section.heading,
        body: section.body,
        fullText,
        metadata: {
          document_id: metadata.document_id || '',
          title: metadata.title || '',
          status: metadata.status || 'unknown',
          effective_date: metadata.effective_date || '',
          audience: metadata.audience || 'customer',
          policy_authority: metadata.policy_authority || 'unknown',
          supersedes: metadata.supersedes || null,
          superseded_by: metadata.superseded_by || null,
          customer_answering: metadata.customer_answering !== false,
        },
        authorityScore,
        tf,
        tokenCount: tokens.length,
      });
    }
  }

  return { chunks, invertedIndex, docFreq, totalChunks: chunks.length };
}

// Singleton index
let _index = null;

function getIndex() {
  if (!_index) {
    _index = buildIndex();
    console.log(`[RAG Indexer] Indexed ${_index.totalChunks} chunks from ${new Set(_index.chunks.map(c => c.filename)).size} documents`);
  }
  return _index;
}

module.exports = { getIndex, parseFrontMatter, tokenize, computeAuthorityScore };
