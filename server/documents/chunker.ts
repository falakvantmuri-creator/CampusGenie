import type { DocumentCategory } from '@/src/types';
import {
  DEFAULT_CHUNKING_CONFIG,
  DocumentProcessingError,
  type ChunkingConfig,
  type DocumentMetadataInput,
  type ExtractedDocument,
  type ProcessedDocumentChunk,
} from './types';

function validateChunkingConfig(config: ChunkingConfig): void {
  if (
    !Number.isFinite(config.chunkSizeChars) ||
    config.chunkSizeChars < 50 ||
    config.chunkSizeChars > 8000
  ) {
    throw new DocumentProcessingError(
      'INVALID_CHUNKING_CONFIG',
      'chunkSizeChars must be between 50 and 8000.',
    );
  }

  if (
    !Number.isFinite(config.chunkOverlapChars) ||
    config.chunkOverlapChars < 0 ||
    config.chunkOverlapChars >= config.chunkSizeChars
  ) {
    throw new DocumentProcessingError(
      'INVALID_CHUNKING_CONFIG',
      'chunkOverlapChars must be >= 0 and smaller than chunkSizeChars.',
    );
  }

  if (!Number.isFinite(config.minChunkChars) || config.minChunkChars < 1) {
    throw new DocumentProcessingError(
      'INVALID_CHUNKING_CONFIG',
      'minChunkChars must be at least 1.',
    );
  }
}

function chooseChunkEnd(text: string, start: number, maxEnd: number, minChars: number): number {
  if (maxEnd >= text.length) return text.length;

  const minBreak = start + Math.max(minChars, Math.floor((maxEnd - start) * 0.5));
  const slice = text.slice(start, maxEnd);

  // Prefer paragraph break, then sentence break, then whitespace boundary.
  const paragraphBreak = slice.lastIndexOf('\n\n');
  if (paragraphBreak !== -1 && start + paragraphBreak >= minBreak) {
    return start + paragraphBreak;
  }

  const lineBreak = slice.lastIndexOf('\n');
  if (lineBreak !== -1 && start + lineBreak >= minBreak) {
    return start + lineBreak;
  }

  const sentenceMatch = Math.max(
    slice.lastIndexOf('. '),
    slice.lastIndexOf('! '),
    slice.lastIndexOf('? '),
  );
  if (sentenceMatch !== -1 && start + sentenceMatch + 1 >= minBreak) {
    return start + sentenceMatch + 1;
  }

  const spaceBreak = slice.lastIndexOf(' ');
  if (spaceBreak !== -1 && start + spaceBreak >= minBreak) {
    return start + spaceBreak;
  }

  return maxEnd;
}

const ALLOWED_CATEGORIES: readonly DocumentCategory[] = [
  'handbook',
  'syllabus',
  'calendar',
  'exam_schedule',
  'notice',
  'circular',
  'subject_material',
];

/**
 * Splits normalized document pages into overlapping chunks with deterministic
 * chunk identifiers and full RAG-compatible source metadata.
 * Completely independent of MongoDB or Pinecone.
 */
export function chunkNormalizedDocument(
  document: ExtractedDocument,
  meta: DocumentMetadataInput,
  configOverrides?: Partial<ChunkingConfig>,
): ProcessedDocumentChunk[] {
  const config: ChunkingConfig = {
    ...DEFAULT_CHUNKING_CONFIG,
    ...configOverrides,
  };
  validateChunkingConfig(config);

  if (!ALLOWED_CATEGORIES.includes(meta.category)) {
    throw new DocumentProcessingError(
      'INVALID_DOCUMENT',
      `Unsupported document category "${meta.category}".`,
    );
  }

  const chunks: ProcessedDocumentChunk[] = [];
  let globalIndex = 0;

  for (const page of document.pages) {
    const text = page.text;
    if (!text.trim()) continue;

    let cursor = 0;
    let pageChunkIndex = 0;

    while (cursor < text.length) {
      const tentativeEnd = Math.min(cursor + config.chunkSizeChars, text.length);
      const end = chooseChunkEnd(text, cursor, tentativeEnd, config.minChunkChars);
      const rawSlice = text.slice(cursor, end).trim();

      if (rawSlice.length >= config.minChunkChars || chunks.length === 0 || text.length < config.minChunkChars) {
        const chunkId = `${meta.documentId}-p${page.pageNumber}-c${pageChunkIndex}`;
        chunks.push({
          id: chunkId,
          text: rawSlice,
          metadata: {
            collegeId: meta.collegeId,
            documentId: meta.documentId,
            chunkId,
            category: meta.category,
            documentVersion: meta.version ?? '1.0',
            status: 'active',
            page: page.pageNumber,
            ...(page.section ? { section: page.section } : {}),
            documentTitle: meta.documentTitle,
            sourceFilename: document.safeFilename,
            contentType: document.mimeType,
            chunkIndex: globalIndex,
            charStart: cursor,
            charEnd: end,
          },
        });
        globalIndex += 1;
        pageChunkIndex += 1;
      }

      if (end >= text.length) break;

      const nextCursor = Math.max(end - config.chunkOverlapChars, cursor + 1);
      cursor = nextCursor;
    }
  }

  return chunks;
}
