import type { DocumentCategory, PineconeChunkMetadata } from '@/src/types';
import type { DocumentMetadataStore } from '../db/types';
import type { EmbeddingService } from '../embeddings/embeddingService';
import type {
  ProcessedRagQuery,
  RagRetrievalAdapter,
  RetrievedRagChunk,
} from '../rag/types';
import { resolveCollegeNamespace } from './connection';
import type {
  PineconeDocumentSchemaInfo,
  PineconeQueryFilter,
  PineconeVectorStoreAdapter,
} from './types';

export interface CreatePineconeRagAdapterOptions {
  embeddingService: EmbeddingService;
  vectorStore: PineconeVectorStoreAdapter;
  documentStore?: DocumentMetadataStore;
}

const VALID_CATEGORIES = new Set<DocumentCategory>([
  'handbook',
  'syllabus',
  'calendar',
  'exam_schedule',
  'notice',
  'circular',
  'subject_material',
]);

const TITLE_STOPWORDS = new Set([
  'what', 'which', 'when', 'where', 'who', 'why', 'how',
  'is', 'are', 'was', 'were', 'the', 'and', 'for', 'with',
  'about', 'from', 'into', 'does', 'did', 'can', 'will',
  'tell', 'explain', 'define', 'give', 'show', 'list',
  'of', 'in', 'on', 'at', 'to', 'a', 'an', 'me', 'my',
]);

function normalizeToken(token: string): string {
  let clean = token.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (clean.length > 4 && clean.endsWith('s') && !clean.endsWith('ss')) {
    clean = clean.slice(0, -1);
  }
  return clean;
}

function hasTitleTokenMatch(query: string, title: string): boolean {
  const titleTokens = new Set(
    title
      .split(/\s+/)
      .map(normalizeToken)
      .filter((t) => t.length >= 3 && !TITLE_STOPWORDS.has(t)),
  );
  if (titleTokens.size === 0) return false;

  const queryTokens = query
    .split(/\s+/)
    .map(normalizeToken)
    .filter((t) => t.length >= 3 && !TITLE_STOPWORDS.has(t));

  let matched = 0;
  for (const qt of queryTokens) {
    if (titleTokens.has(qt)) {
      matched += 1;
    }
  }
  return matched >= Math.min(2, titleTokens.size) || (titleTokens.size === 1 && matched === 1);
}

function extractDocumentText(
  fields: Record<string, unknown>,
  schema: PineconeDocumentSchemaInfo,
): string {
  const candidates = [
    schema.embedField,
    'chunk_text',
    'text',
    'content',
    'body',
    'description',
    ...schema.textFields.filter((f) => f !== schema.titleField),
  ];

  for (const key of candidates) {
    const val = fields[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

function extractDocumentTitle(
  fields: Record<string, unknown>,
  schema: PineconeDocumentSchemaInfo,
  fallbackId: string,
): string {
  const candidates = [
    schema.titleField,
    'title',
    'documentTitle',
    'name',
    'source',
  ].filter((k): k is string => Boolean(k));

  for (const key of candidates) {
    const val = fields[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return fallbackId;
}

function parseChunkMetadata(
  raw: Record<string, unknown> | undefined,
  expectedCollegeId: string,
): {
  text: string;
  documentTitle: string;
  metadata: PineconeChunkMetadata;
} | null {
  if (!raw) return null;

  const collegeId = typeof raw.collegeId === 'string' ? raw.collegeId.trim() : '';
  const documentId = typeof raw.documentId === 'string' ? raw.documentId.trim() : '';
  const chunkId = typeof raw.chunkId === 'string' ? raw.chunkId.trim() : '';
  const text = typeof raw.text === 'string' ? raw.text.trim() : '';
  const category =
    typeof raw.category === 'string' &&
    VALID_CATEGORIES.has(raw.category as DocumentCategory)
      ? (raw.category as DocumentCategory)
      : null;

  if (!collegeId || collegeId !== expectedCollegeId || !documentId || !chunkId || !text || !category) {
    return null;
  }

  if (raw.status !== 'active') {
    return null;
  }

  const documentTitle =
    typeof raw.documentTitle === 'string' && raw.documentTitle.trim()
      ? raw.documentTitle.trim()
      : documentId;

  const sourceFilename =
    typeof raw.sourceFilename === 'string' && raw.sourceFilename.trim()
      ? raw.sourceFilename.trim()
      : undefined;

  const documentVersion =
    typeof raw.documentVersion === 'string' || typeof raw.documentVersion === 'number'
      ? raw.documentVersion
      : '1.0';

  const page = typeof raw.page === 'number' && Number.isFinite(raw.page) ? raw.page : undefined;
  const section =
    typeof raw.section === 'string' && raw.section.trim()
      ? raw.section.trim()
      : undefined;

  return {
    text,
    documentTitle,
    metadata: {
      collegeId,
      documentId,
      chunkId,
      category,
      documentVersion,
      status: 'active',
      ...(sourceFilename ? { sourceFilename } : {}),
      ...(page !== undefined ? { page } : {}),
      ...(section ? { section } : {}),
    },
  };
}

/**
 * Production Pinecone RAG retrieval adapter implementing:
 * - For schema-based indexes with integrated embedding: Pinecone Documents API search
 * - For standard vector indexes: query embedding -> college-namespace & metadata-filtered
 *   similarity search -> MongoDB approved-status verification -> minScore & topK filtering.
 */
export function createPineconeRagRetrievalAdapter(
  options: CreatePineconeRagAdapterOptions,
): RagRetrievalAdapter {
  const { embeddingService, vectorStore, documentStore } = options;

  return {
    providerName: 'pinecone',

    async retrieve(query: ProcessedRagQuery): Promise<RetrievedRagChunk[]> {
      if (!query.collegeId || !query.rawQuery.trim()) {
        return [];
      }

      const namespace = resolveCollegeNamespace(query.collegeId);
      const fetchTopK = Math.min(Math.max(query.topK * 2, query.topK), 20);

      // Schema-based Pinecone index with integrated embedding (e.g., llama-text-embed-v2).
      if (vectorStore.getDocumentSchema && vectorStore.searchDocuments) {
        const docSchema = await vectorStore.getDocumentSchema();
        if (docSchema) {
          const { matches } = await vectorStore.searchDocuments({
            namespace,
            query: query.rawQuery,
            topK: fetchTopK,
          });

          if (matches.length === 0) {
            return [];
          }

          const results: RetrievedRagChunk[] = [];
          const minSemanticScore = Math.max(query.minScore, 0.25);

          for (const match of matches) {
            const fields = match.fields ?? {};
            const hasTenantFields =
              typeof fields.collegeId === 'string' && typeof fields.status === 'string';

            if (hasTenantFields) {
              if (fields.collegeId !== query.collegeId || fields.status !== 'active') {
                continue;
              }
            }

            const text = extractDocumentText(fields, docSchema);
            if (!text) continue;

            const documentTitle = extractDocumentTitle(fields, docSchema, match.id);
            const titleMatches = hasTitleTokenMatch(query.rawQuery, documentTitle);

            if (match.score < minSemanticScore && !titleMatches) {
              continue;
            }

            const documentId =
              typeof fields.documentId === 'string' && fields.documentId.trim()
                ? fields.documentId.trim()
                : match.id;

            const category =
              typeof fields.category === 'string' &&
              VALID_CATEGORIES.has(fields.category as DocumentCategory)
                ? (fields.category as DocumentCategory)
                : 'subject_material';

            if (documentStore && hasTenantFields) {
              const doc = await documentStore.getById(documentId, query.collegeId);
              if (!doc || doc.status !== 'approved' || doc.collegeId !== query.collegeId) {
                continue;
              }
            }

            const page =
              typeof fields.page === 'number' && Number.isFinite(fields.page)
                ? fields.page
                : undefined;
            const section =
              typeof fields.section === 'string' && fields.section.trim()
                ? fields.section.trim()
                : undefined;

            results.push({
              id: match.id,
              score: Number(match.score.toFixed(4)),
              text,
              documentTitle,
              metadata: {
                collegeId: query.collegeId,
                documentId,
                chunkId: match.id,
                category,
                documentVersion: '1.0',
                status: 'active',
                ...(page !== undefined ? { page } : {}),
                ...(section ? { section } : {}),
              },
            });
          }

          results.sort((a, b) => b.score - a.score);
          return results.slice(0, query.topK);
        }
      }

      const queryVector = await embeddingService.embedQuery(query.rawQuery);

      const filter: PineconeQueryFilter = {
        collegeId: { $eq: query.collegeId },
        status: { $eq: 'active' },
        ...(query.category ? { category: { $eq: query.category } } : {}),
      };

      const matches = await vectorStore.queryVectors({
        namespace,
        vector: queryVector,
        topK: fetchTopK,
        filter,
      });

      if (matches.length === 0) {
        return [];
      }

      // Cross-check active/approved status against MongoDB document metadata when available
      // so deactivated or deleted documents never leak into answers.
      const approvalCache = new Map<string, { approved: boolean; documentName?: string }>();
      const results: RetrievedRagChunk[] = [];

      for (const match of matches) {
        if (match.score < query.minScore) continue;
        const parsed = parseChunkMetadata(match.metadata, query.collegeId);
        if (!parsed) continue;

        if (documentStore) {
          let cached = approvalCache.get(parsed.metadata.documentId);
          if (!cached) {
            const doc = await documentStore.getById(
              parsed.metadata.documentId,
              query.collegeId,
            );
            cached = doc
              ? {
                  approved: doc.status === 'approved' && doc.collegeId === query.collegeId,
                  documentName: doc.documentName,
                }
              : { approved: false };
            approvalCache.set(parsed.metadata.documentId, cached);
          }

          if (!cached.approved) {
            continue;
          }
          if (cached.documentName) {
            parsed.documentTitle = cached.documentName;
          }
        }

        results.push({
          id: match.id,
          score: Number(match.score.toFixed(4)),
          text: parsed.text,
          documentTitle: parsed.documentTitle,
          metadata: parsed.metadata,
        });
      }

      results.sort((a, b) => b.score - a.score);
      return results.slice(0, query.topK);
    },
  };
}
