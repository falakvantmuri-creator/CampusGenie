import type { RagDocument } from '../rag/types';
import { chunkNormalizedDocument } from './chunker';
import { sanitizeFilename, validateDocumentFile } from './fileValidator';
import type { InMemoryProcessedDocumentStore } from './inMemoryStore';
import { normalizeExtractedDocument } from './normalizer';
import { extractDocumentContent } from './textExtractor';
import {
  DocumentProcessingError,
  type ChunkingConfig,
  type DocumentInputFile,
  type DocumentMetadataInput,
  type ProcessedDocumentResult,
} from './types';

export interface ProcessDocumentOptions {
  maxFileSizeBytes?: number;
  chunking?: Partial<ChunkingConfig>;
  store?: InMemoryProcessedDocumentStore;
}

/**
 * End-to-end Stage 10 document processing pipeline:
 * validate -> extract -> normalize -> empty check -> chunk with metadata -> optional in-memory store.
 *
 * Completely independent of MongoDB Atlas, Pinecone, and OCR.
 */
export function processCollegeDocument(
  file: DocumentInputFile,
  metadata: Omit<DocumentMetadataInput, 'sourceFilename'> & { sourceFilename?: string },
  options: ProcessDocumentOptions = {},
): ProcessedDocumentResult {
  const documentId = metadata.documentId?.trim();
  const collegeId = metadata.collegeId?.trim();
  const documentTitle = metadata.documentTitle?.trim();

  if (!documentId || !collegeId || !documentTitle) {
    throw new DocumentProcessingError(
      'INVALID_DOCUMENT',
      'documentId, collegeId, and documentTitle are required.',
    );
  }

  const validated = validateDocumentFile(file, {
    maxFileSizeBytes: options.maxFileSizeBytes,
  });

  const extracted = extractDocumentContent(validated);
  const normalized = normalizeExtractedDocument(extracted);

  if (normalized.pages.length === 0 || !normalized.rawText.trim()) {
    throw new DocumentProcessingError(
      'EMPTY_DOCUMENT',
      'The document does not contain any readable text after normalization.',
    );
  }

  const safeSourceName = metadata.sourceFilename
    ? sanitizeFilename(metadata.sourceFilename)
    : validated.safeFilename;

  const chunks = chunkNormalizedDocument(
    normalized,
    {
      documentId,
      collegeId,
      documentTitle,
      category: metadata.category,
      sourceFilename: safeSourceName,
      version: metadata.version ?? '1.0',
    },
    options.chunking,
  );

  const ragDoc: RagDocument = {
    id: documentId,
    collegeId,
    title: documentTitle,
    category: metadata.category,
    version: metadata.version ?? '1.0',
    status: 'approved',
  };

  const result: ProcessedDocumentResult = {
    document: ragDoc,
    chunks,
    stats: {
      pageCount: normalized.pages.length,
      chunkCount: chunks.length,
      totalChars: normalized.rawText.length,
      format: validated.format,
      contentType: validated.mimeType,
    },
  };

  options.store?.store(result);
  return result;
}
