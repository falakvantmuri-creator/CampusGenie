import type { RagSourceAttribution, RetrievedRagChunk } from './types';

/**
 * Deterministically extracts internal source attribution metadata from the
 * retrieved chunks passed into Gemini context (never hallucinated by the model).
 *
 * Kept strictly in structured metadata for traceability and quality evaluation;
 * student-facing message text remains citation-free per PRD FR-10.
 */
export function extractSourceAttribution(
  chunks: RetrievedRagChunk[],
): RagSourceAttribution[] {
  const seen = new Set<string>();
  const sources: RagSourceAttribution[] = [];

  for (const chunk of chunks) {
    const key = `${chunk.metadata.collegeId}:${chunk.metadata.documentId}:${chunk.metadata.chunkId}`;
    if (seen.has(key)) continue;
    seen.add(key);

    sources.push({
      documentId: chunk.metadata.documentId,
      documentTitle: chunk.documentTitle,
      ...(chunk.metadata.sourceFilename
        ? { sourceFilename: chunk.metadata.sourceFilename }
        : {}),
      category: chunk.metadata.category,
      chunkId: chunk.metadata.chunkId,
      collegeId: chunk.metadata.collegeId,
      score: chunk.score,
      version: chunk.metadata.documentVersion,
      ...(chunk.metadata.page !== undefined ? { page: chunk.metadata.page } : {}),
      ...(chunk.metadata.section ? { section: chunk.metadata.section } : {}),
    });
  }

  return sources;
}
