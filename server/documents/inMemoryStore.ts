import type {
  ProcessedRagQuery,
  RagDocument,
  RagRetrievalAdapter,
  RetrievedRagChunk,
} from '../rag/types';
import type { ProcessedDocumentChunk, ProcessedDocumentResult } from './types';

function computeTokenScore(
  tokens: string[],
  text: string,
  title: string,
  section?: string,
): number {
  if (tokens.length === 0) return 0;
  const haystack = `${title} ${section ?? ''} ${text}`.toLowerCase();
  let matched = 0;
  for (const token of tokens) {
    if (haystack.includes(token)) matched += 1;
  }
  return matched === 0 ? 0 : Number((matched / tokens.length).toFixed(4));
}

/**
 * In-memory processed-document store implementing Stage 9's `RagRetrievalAdapter`.
 * Keeps processed documents searchable without connecting MongoDB or Pinecone.
 */
export class InMemoryProcessedDocumentStore implements RagRetrievalAdapter {
  readonly providerName = 'processed-in-memory';
  private readonly documents = new Map<string, RagDocument>();
  private readonly chunksByDoc = new Map<string, ProcessedDocumentChunk[]>();

  store(result: ProcessedDocumentResult): void {
    this.documents.set(result.document.id, { ...result.document });
    this.chunksByDoc.set(
      result.document.id,
      result.chunks.map((chunk) => ({
        id: chunk.id,
        text: chunk.text,
        metadata: { ...chunk.metadata },
      })),
    );
  }

  listDocuments(collegeId: string): RagDocument[] {
    return Array.from(this.documents.values()).filter(
      (doc) => doc.collegeId === collegeId,
    );
  }

  removeDocument(documentId: string, collegeId: string): boolean {
    const existing = this.documents.get(documentId);
    if (!existing || existing.collegeId !== collegeId) return false;
    this.documents.delete(documentId);
    this.chunksByDoc.delete(documentId);
    return true;
  }

  clear(): void {
    this.documents.clear();
    this.chunksByDoc.clear();
  }

  async retrieve(query: ProcessedRagQuery): Promise<RetrievedRagChunk[]> {
    if (!query.collegeId || query.tokens.length === 0) return [];

    const scored: RetrievedRagChunk[] = [];

    for (const [docId, doc] of this.documents.entries()) {
      // Strict multi-college isolation and approved-only retrieval
      if (doc.collegeId !== query.collegeId) continue;
      if (doc.status !== 'approved') continue;
      if (query.category && doc.category !== query.category) continue;

      const chunks = this.chunksByDoc.get(docId) ?? [];
      for (const chunk of chunks) {
        if (chunk.metadata.collegeId !== query.collegeId) continue;
        if (chunk.metadata.status !== 'active') continue;

        const score = computeTokenScore(
          query.tokens,
          chunk.text,
          doc.title,
          chunk.metadata.section,
        );
        if (score < query.minScore) continue;

        scored.push({
          id: chunk.id,
          score,
          text: chunk.text,
          documentTitle: doc.title,
          metadata: { ...chunk.metadata },
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, query.topK);
  }
}

/**
 * Merges retrieval results across multiple `RagRetrievalAdapter` implementations
 * (e.g., Stage 9 mock fixtures + Stage 10 processed in-memory store).
 */
export function createCompositeRagRetrievalAdapter(
  adapters: readonly RagRetrievalAdapter[],
): RagRetrievalAdapter {
  return {
    providerName: adapters.map((a) => a.providerName).join('+'),
    async retrieve(query: ProcessedRagQuery): Promise<RetrievedRagChunk[]> {
      const lists = await Promise.all(adapters.map((a) => a.retrieve(query)));
      const merged = new Map<string, RetrievedRagChunk>();

      for (const list of lists) {
        for (const item of list) {
          const existing = merged.get(item.id);
          if (!existing || item.score > existing.score) {
            merged.set(item.id, item);
          }
        }
      }

      return Array.from(merged.values())
        .sort((a, b) => b.score - a.score)
        .slice(0, query.topK);
    },
  };
}
