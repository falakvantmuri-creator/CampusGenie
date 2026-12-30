import type {
  DocumentCategory,
  EntityId,
  PineconeChunkMetadata,
} from '@/src/types';
import type { RagDocument } from '../rag/types';

/**
 * Implemented and tested formats in Stage 10.
 * Binary PDF/DOCX parsing and OCR/notice scanning remain deferred open decisions
 * (INDEX.md §11 item 6, WORKFLOW.md §14 item 3).
 */
export const SUPPORTED_DOCUMENT_FORMATS = ['txt', 'md'] as const;
export type SupportedDocumentFormat = (typeof SUPPORTED_DOCUMENT_FORMATS)[number];

export const SUPPORTED_MIME_TYPES: Record<SupportedDocumentFormat, readonly string[]> = {
  txt: ['text/plain'],
  md: ['text/markdown', 'text/x-markdown', 'text/plain'],
};

export const DEFAULT_MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB configurable limit

export type DocumentErrorCode =
  | 'INVALID_DOCUMENT'
  | 'UNSUPPORTED_FORMAT'
  | 'FILE_TOO_LARGE'
  | 'EMPTY_DOCUMENT'
  | 'BINARY_OR_SPOOFED_FILE'
  | 'EXTRACTION_FAILED'
  | 'INVALID_CHUNKING_CONFIG';

export class DocumentProcessingError extends Error {
  readonly code: DocumentErrorCode;
  readonly status: number;

  constructor(code: DocumentErrorCode, message: string, status = 400) {
    super(message);
    this.name = 'DocumentProcessingError';
    this.code = code;
    this.status = status;
  }
}

export interface DocumentInputFile {
  filename: string;
  mimeType: string;
  content: Buffer | Uint8Array;
  sizeBytes?: number;
}

export interface DocumentMetadataInput {
  documentId: EntityId;
  collegeId: EntityId;
  documentTitle: string;
  category: DocumentCategory;
  sourceFilename: string;
  version?: string | number;
}

export interface ValidatedDocumentFile {
  safeFilename: string;
  format: SupportedDocumentFormat;
  mimeType: string;
  sizeBytes: number;
  bytes: Uint8Array;
}

export interface ExtractedPage {
  pageNumber: number;
  text: string;
  section?: string;
}

export interface ExtractedDocument {
  safeFilename: string;
  format: SupportedDocumentFormat;
  mimeType: string;
  pages: ExtractedPage[];
  rawText: string;
}

export interface DocumentExtractor {
  readonly supportedFormats: readonly SupportedDocumentFormat[];
  extract(file: ValidatedDocumentFile): ExtractedDocument;
}

export interface ChunkingConfig {
  chunkSizeChars: number;
  chunkOverlapChars: number;
  minChunkChars: number;
}

export const DEFAULT_CHUNKING_CONFIG: ChunkingConfig = {
  chunkSizeChars: 800,
  chunkOverlapChars: 120,
  minChunkChars: 40,
};

/**
 * Extended chunk metadata compatible with Stage 9 `PineconeChunkMetadata`
 * while preserving document title, source filename, content type, and offsets.
 */
export interface ProcessedChunkMetadata extends PineconeChunkMetadata {
  documentTitle: string;
  sourceFilename: string;
  contentType: string;
  chunkIndex: number;
  charStart: number;
  charEnd: number;
}

export interface ProcessedDocumentChunk {
  id: string;
  text: string;
  metadata: ProcessedChunkMetadata;
}

export interface ProcessedDocumentResult {
  document: RagDocument;
  chunks: ProcessedDocumentChunk[];
  stats: {
    pageCount: number;
    chunkCount: number;
    totalChars: number;
    format: SupportedDocumentFormat;
    contentType: string;
  };
}
