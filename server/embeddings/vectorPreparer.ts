import type { ProcessedDocumentChunk } from '../documents/types';
import type { PreparedPineconeVector } from './types';

const MAX_PINECONE_TEXT_METADATA_CHARS = 3500;

function buildVectorId(
  collegeId: string,
  documentId: string,
  chunkId: string,
  version: string | number,
): string {
  const safeVersion = String(version).replace(/[^A-Za-z0-9._-]/g, '_');
  return `${collegeId}::${documentId}::v${safeVersion}::${chunkId}`;
}

/**
 * Combines Stage 10 document chunks with validated embedding vectors into
 * Pinecone records containing full internal traceability metadata.
 */
export function preparePineconeVectors(
  chunks: ProcessedDocumentChunk[],
  embeddings: number[][],
  options: { status?: 'active' | 'inactive' } = {},
): PreparedPineconeVector[] {
  if (chunks.length !== embeddings.length) {
    throw new Error(
      `Chunk/embedding length mismatch (${chunks.length} chunks vs ${embeddings.length} vectors).`,
    );
  }

  const status = options.status ?? 'active';

  return chunks.map((chunk, index) => {
    const vectorId = buildVectorId(
      chunk.metadata.collegeId,
      chunk.metadata.documentId,
      chunk.metadata.chunkId,
      chunk.metadata.documentVersion,
    );

    return {
      id: vectorId,
      values: embeddings[index],
      metadata: {
        collegeId: chunk.metadata.collegeId,
        documentId: chunk.metadata.documentId,
        chunkId: chunk.metadata.chunkId,
        category: chunk.metadata.category,
        documentTitle: chunk.metadata.documentTitle,
        sourceFilename: chunk.metadata.sourceFilename,
        documentVersion: String(chunk.metadata.documentVersion),
        status,
        text: chunk.text.slice(0, MAX_PINECONE_TEXT_METADATA_CHARS),
        chunkIndex: chunk.metadata.chunkIndex,
        ...(chunk.metadata.page !== undefined ? { page: chunk.metadata.page } : {}),
        ...(chunk.metadata.section ? { section: chunk.metadata.section } : {}),
      },
    };
  });
}
