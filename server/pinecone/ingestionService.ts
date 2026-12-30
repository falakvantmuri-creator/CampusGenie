import crypto from 'node:crypto';
import type { DocumentCategory, DocumentRecord, EntityId } from '@/src/types';
import { AiOrchestrationError } from '../ai/errors';
import { readServerEnv, type ServerEnvConfig } from '../config/env';
import type { DocumentMetadataStore } from '../db/types';
import { processCollegeDocument } from '../documents/pipeline';
import {
  DocumentProcessingError,
  type ChunkingConfig,
  type DocumentInputFile,
} from '../documents/types';
import type { EmbeddingService } from '../embeddings/embeddingService';
import { preparePineconeVectors } from '../embeddings/vectorPreparer';
import {
  resolveCollegeNamespace,
  sanitizePineconeErrorMessage,
} from './connection';
import type { PineconeVectorStoreAdapter } from './types';

export interface IngestDocumentRequest {
  documentId?: EntityId;
  collegeId: EntityId;
  documentTitle: string;
  category: DocumentCategory;
  version?: string | number;
  storageKey?: string;
  file: DocumentInputFile;
  replaceExisting?: boolean;
  chunking?: Partial<ChunkingConfig>;
}

export interface IngestDocumentResult {
  document: DocumentRecord;
  vectorIds: string[];
  chunkCount: number;
  pageCount: number;
  replacedExisting: boolean;
}

export interface DeleteDocumentRequest {
  documentId: EntityId;
  collegeId: EntityId;
}

export interface DocumentIngestionService {
  ingestDocument(request: IngestDocumentRequest): Promise<IngestDocumentResult>;
  updateDocument(
    request: Omit<IngestDocumentRequest, 'documentId' | 'replaceExisting'> & {
      documentId: EntityId;
    },
  ): Promise<IngestDocumentResult>;
  deleteDocument(
    request: DeleteDocumentRequest,
  ): Promise<{ deleted: boolean; documentId: EntityId; vectorCountDeleted: number }>;
}

export interface CreateDocumentIngestionServiceOptions {
  embeddingService: EmbeddingService;
  vectorStore: PineconeVectorStoreAdapter;
  documentStore: DocumentMetadataStore;
  config?: ServerEnvConfig;
}

function buildSafeStorageKey(
  collegeId: string,
  documentId: string,
  filename: string,
): string {
  const safeName = filename
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '_')
    .slice(0, 120);
  return `colleges/${collegeId}/documents/${documentId}/${safeName || 'document.txt'}`;
}

/**
 * Coordinates the complete RAG document ingestion lifecycle:
 * duplicate/ownership checks -> MongoDB processing metadata -> Stage 10 extraction & chunking ->
 * Gemini embeddings -> Pinecone vector storage -> MongoDB approved metadata & cleanup of old vectors.
 */
export function createDocumentIngestionService(
  options: CreateDocumentIngestionServiceOptions,
): DocumentIngestionService {
  const { embeddingService, vectorStore, documentStore } = options;
  const config = options.config ?? readServerEnv();

  async function runIngestion(
    request: IngestDocumentRequest,
  ): Promise<IngestDocumentResult> {
    const collegeId = request.collegeId?.trim();
    const documentTitle = request.documentTitle?.trim();
    const requestedVersion = request.version ?? '1.0';

    if (!collegeId || !documentTitle) {
      throw new AiOrchestrationError(
        'INVALID_REQUEST',
        'collegeId and documentTitle are required for ingestion.',
        { status: 400 },
      );
    }

    const namespace = resolveCollegeNamespace(collegeId);
    let existingRecord: DocumentRecord | null = null;

    if (request.documentId?.trim()) {
      existingRecord = await documentStore.getById(
        request.documentId.trim(),
        collegeId,
      );
      if (existingRecord && !request.replaceExisting) {
        throw new AiOrchestrationError(
          'CONFLICT',
          'A document with this ID already exists. Use update to replace it.',
          { status: 409 },
        );
      }
    } else {
      const existingByCollege = await documentStore.listByCollege(
        collegeId,
        request.category,
      );
      const duplicate = existingByCollege.find(
        (doc) =>
          doc.status === 'approved' &&
          doc.documentName.toLowerCase() === documentTitle.toLowerCase() &&
          String(doc.version) === String(requestedVersion),
      );
      if (duplicate && !request.replaceExisting) {
        throw new AiOrchestrationError(
          'CONFLICT',
          'This document version is already ingested. Increment the version or use update.',
          { status: 409 },
        );
      }
      if (duplicate && request.replaceExisting) {
        existingRecord = duplicate;
      }
    }

    const documentId =
      existingRecord?.id ??
      (request.documentId?.trim() || `doc-${crypto.randomUUID()}`);
    const previousVectorIds = existingRecord?.vectorIds ?? [];
    const storageKey =
      request.storageKey?.trim() ||
      buildSafeStorageKey(collegeId, documentId, request.file.filename);

    let activeRecord: DocumentRecord;
    if (existingRecord) {
      const updated = await documentStore.updateStatus?.(documentId, collegeId, {
        status: 'processing',
        documentName: documentTitle,
        version: requestedVersion,
        storageKey,
        lastError: '',
      });
      activeRecord = updated ?? existingRecord;
    } else {
      activeRecord = await documentStore.recordMetadata({
        id: documentId,
        collegeId,
        documentName: documentTitle,
        category: request.category,
        fileType: request.file.mimeType || 'text/plain',
        storageKey,
        version: requestedVersion,
        status: 'processing',
      });
    }

    try {
      const processed = processCollegeDocument(
        request.file,
        {
          documentId: activeRecord.id,
          collegeId,
          documentTitle,
          category: request.category,
          sourceFilename: request.file.filename,
          version: requestedVersion,
        },
        { chunking: request.chunking },
      );

      const embeddings = await embeddingService.embedDocuments(
        processed.chunks.map((chunk) => chunk.text),
        { title: documentTitle },
      );

      const vectors = preparePineconeVectors(processed.chunks, embeddings, {
        status: 'active',
      });

      await vectorStore.upsertVectors({ namespace, vectors });

      const newVectorIds = vectors.map((vec) => vec.id);
      const processedAt = new Date().toISOString();

      const approvedDoc =
        (await documentStore.updateStatus?.(activeRecord.id, collegeId, {
          status: 'approved',
          documentName: documentTitle,
          fileType: processed.stats.contentType,
          version: requestedVersion,
          storageKey,
          processedAt,
          vectorIds: newVectorIds,
          chunkCount: newVectorIds.length,
          lastError: '',
        })) ?? {
          ...activeRecord,
          status: 'approved' as const,
          fileType: processed.stats.contentType,
          processedAt,
          vectorIds: newVectorIds,
          chunkCount: newVectorIds.length,
          updatedAt: processedAt,
        };

      // Clean up any stale vectors from an older version after the new version is live.
      if (previousVectorIds.length > 0) {
        const newIdSet = new Set(newVectorIds);
        const obsoleteIds = previousVectorIds.filter((id) => !newIdSet.has(id));
        if (obsoleteIds.length > 0) {
          await vectorStore.deleteVectorsByIds({
            namespace,
            ids: obsoleteIds,
          });
        }
      }

      return {
        document: approvedDoc,
        vectorIds: newVectorIds,
        chunkCount: newVectorIds.length,
        pageCount: processed.stats.pageCount,
        replacedExisting: Boolean(existingRecord),
      };
    } catch (err: unknown) {
      const safeMessage = sanitizePineconeErrorMessage(err);
      await documentStore
        .updateStatus?.(activeRecord.id, collegeId, {
          status: 'failed',
          lastError: safeMessage.slice(0, 500),
        })
        .catch(() => undefined);

      if (err instanceof DocumentProcessingError) {
        throw new AiOrchestrationError('INVALID_REQUEST', err.message, {
          status: err.status,
        });
      }
      if (err instanceof AiOrchestrationError) {
        throw err;
      }
      throw new AiOrchestrationError(
        'SERVICE_UNAVAILABLE',
        `Document ingestion failed: ${safeMessage}`,
        { status: 503 },
      );
    }
  }

  return {
    async ingestDocument(request) {
      return runIngestion(request);
    },

    async updateDocument(request) {
      const existing = await documentStore.getById(
        request.documentId,
        request.collegeId,
      );
      if (!existing) {
        throw new AiOrchestrationError('NOT_FOUND', 'Document not found.', {
          status: 404,
        });
      }

      const nextVersion =
        request.version ??
        (typeof existing.version === 'number'
          ? existing.version + 1
          : `${existing.version}-rev-${config.ragTopK}-${Date.now()}`);

      return runIngestion({
        ...request,
        version: nextVersion,
        replaceExisting: true,
      });
    },

    async deleteDocument({ documentId, collegeId }) {
      const existing = await documentStore.getById(documentId, collegeId);
      if (!existing) {
        throw new AiOrchestrationError('NOT_FOUND', 'Document not found.', {
          status: 404,
        });
      }

      const namespace = resolveCollegeNamespace(collegeId);
      const storedIds = existing.vectorIds ?? [];

      await vectorStore.deleteVectorsByDocument({
        namespace,
        collegeId,
        documentId: existing.id,
        ids: storedIds,
      });

      await documentStore.updateStatus?.(existing.id, collegeId, {
        status: 'inactive',
        vectorIds: [],
        chunkCount: 0,
      });

      return {
        deleted: true,
        documentId: existing.id,
        vectorCountDeleted: storedIds.length,
      };
    },
  };
}
