import {
  MOCK_DOCUMENTS,
  MOCK_VECTOR_CHUNKS,
} from '@/src/repositories/mockDatabaseData';
import type {
  ProcessedRagQuery,
  RagRetrievalAdapter,
  RetrievedRagChunk,
} from './types';

function computeRelevanceScore(
  tokens: string[],
  text: string,
  title: string,
  section?: string,
): number {
  if (tokens.length === 0) return 0;

  const haystack = `${title} ${section ?? ''} ${text}`.toLowerCase();
  let matched = 0;

  for (const token of tokens) {
    if (haystack.includes(token)) {
      matched += 1;
    }
  }

  if (matched === 0) return 0;
  return Number((matched / tokens.length).toFixed(4));
}

/**
 * In-memory mock retrieval adapter reusing existing Stage 2 repository fixtures
 * without inventing new college documents or connecting Pinecone/MongoDB.
 *
 * Enforces strict multi-college tenant isolation and active/approved status checks.
 */
export function createMockRagRetrievalAdapter(options?: {
  documents?: typeof MOCK_DOCUMENTS;
  chunks?: typeof MOCK_VECTOR_CHUNKS;
}): RagRetrievalAdapter {
  const documents = options?.documents ?? MOCK_DOCUMENTS;
  const chunks = options?.chunks ?? MOCK_VECTOR_CHUNKS;

  const docById = new Map(documents.map((doc) => [doc.id, doc]));

  return {
    providerName: 'mock-in-memory',
    async retrieve(query: ProcessedRagQuery): Promise<RetrievedRagChunk[]> {
      if (!query.collegeId || query.tokens.length === 0) {
        return [];
      }

      const scored: RetrievedRagChunk[] = [];

      for (const chunk of chunks) {
        // Strict tenant isolation (DATABASE_DESIGN.md §6)
        if (chunk.metadata.collegeId !== query.collegeId) continue;
        if (chunk.metadata.status !== 'active') continue;
        if (query.category && chunk.metadata.category !== query.category) continue;

        const parentDoc = docById.get(chunk.metadata.documentId);
        if (!parentDoc) continue;
        if (parentDoc.collegeId !== query.collegeId) continue;
        if (parentDoc.status !== 'approved') continue;

        const score = computeRelevanceScore(
          query.tokens,
          chunk.text,
          parentDoc.documentName,
          chunk.metadata.section,
        );

        if (score < query.minScore) continue;

        scored.push({
          id: chunk.id,
          score,
          text: chunk.text,
          documentTitle: parentDoc.documentName,
          metadata: { ...chunk.metadata },
        });
      }

      scored.sort((a, b) => b.score - a.score);
      return scored.slice(0, query.topK);
    },
  };
}

let activeRagAdapter: RagRetrievalAdapter | null = null;

export function getRagRetrievalAdapter(): RagRetrievalAdapter {
  if (!activeRagAdapter) {
    activeRagAdapter = createMockRagRetrievalAdapter();
  }
  return activeRagAdapter;
}

export function setRagRetrievalAdapter(adapter: RagRetrievalAdapter): void {
  activeRagAdapter = adapter;
}

export function resetRagRetrievalAdapter(): void {
  activeRagAdapter = null;
}
