import express, { Router } from 'express';
import { MOCK_DOCUMENTS } from '@/src/repositories/mockDatabaseData';
import type { DocumentCategory } from '@/src/types';
import { AiOrchestrationError, toApiErrorResponse } from '../ai/errors';
import type { ServerEnvConfig } from '../config/env';
import type { DocumentMetadataStore } from '../db/types';
import type { EventCatalogAdapter } from '../events/types';
import { requireAuthenticatedStudent } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import type { DocumentIngestionService } from '../pinecone/ingestionService';
import type { StudentTokenVerifier } from '../profile';

export interface DocumentsRouterOptions {
  documentStore?: DocumentMetadataStore;
  eventAdapter?: EventCatalogAdapter;
  documentIngestionService?: DocumentIngestionService;
  tokenVerifier: StudentTokenVerifier;
  config: ServerEnvConfig;
  now?: () => number;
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

export function createMockDocumentMetadataStore(): DocumentMetadataStore {
  let docs = MOCK_DOCUMENTS.map((d) => ({ ...d }));
  return {
    async listByCollege(collegeId, category) {
      return docs.filter(
        (d) =>
          d.collegeId === collegeId &&
          d.status !== 'inactive' &&
          (!category || d.category === category),
      );
    },
    async getById(id, collegeId) {
      return docs.find((d) => d.id === id && d.collegeId === collegeId) ?? null;
    },
    async recordMetadata(input) {
      const now = new Date().toISOString();
      const created = {
        ...input,
        id: input.id ?? `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        uploadedAt: now,
        updatedAt: now,
      };
      docs = [created, ...docs];
      return created;
    },
    async updateStatus(id, collegeId, patch) {
      const idx = docs.findIndex((d) => d.id === id && d.collegeId === collegeId);
      if (idx === -1) return null;
      const existing = docs[idx];
      const updated = {
        ...existing,
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.documentName !== undefined
          ? { documentName: patch.documentName }
          : {}),
        ...(patch.fileType !== undefined ? { fileType: patch.fileType } : {}),
        ...(patch.storageKey !== undefined ? { storageKey: patch.storageKey } : {}),
        ...(patch.version !== undefined ? { version: patch.version } : {}),
        ...(patch.processedAt !== undefined
          ? { processedAt: patch.processedAt }
          : {}),
        ...(patch.vectorIds !== undefined ? { vectorIds: patch.vectorIds } : {}),
        ...(patch.chunkCount !== undefined ? { chunkCount: patch.chunkCount } : {}),
        ...(patch.lastError !== undefined
          ? patch.lastError === ''
            ? { lastError: undefined }
            : { lastError: patch.lastError }
          : {}),
        updatedAt: new Date().toISOString(),
      };
      docs[idx] = updated;
      return updated;
    },
  };
}

function parseIngestBody(
  rawBody: unknown,
  verifiedCollegeId: string,
): {
  documentId?: string;
  documentTitle: string;
  category: DocumentCategory;
  version?: string | number;
  filename: string;
  mimeType: string;
  content: Buffer;
  replaceExisting?: boolean;
} {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Request body must be a JSON object.',
      { status: 400 },
    );
  }
  const body = rawBody as Record<string, unknown>;

  if (
    typeof body.collegeId === 'string' &&
    body.collegeId.trim() &&
    body.collegeId.trim() !== verifiedCollegeId
  ) {
    throw new AiOrchestrationError(
      'FORBIDDEN',
      'You are not authorized to manage documents for another college.',
      { status: 403 },
    );
  }

  const documentTitle =
    typeof body.documentTitle === 'string' ? body.documentTitle.trim() : '';
  const filename =
    typeof body.filename === 'string' ? body.filename.trim() : '';
  const mimeType =
    typeof body.mimeType === 'string' && body.mimeType.trim()
      ? body.mimeType.trim()
      : 'text/plain';
  const category =
    typeof body.category === 'string' &&
    VALID_CATEGORIES.has(body.category as DocumentCategory)
      ? (body.category as DocumentCategory)
      : null;

  if (!documentTitle || !filename || !category) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'documentTitle, filename, and a valid category are required.',
      { status: 400 },
    );
  }

  let contentBuffer: Buffer;
  if (typeof body.contentBase64 === 'string' && body.contentBase64.trim()) {
    contentBuffer = Buffer.from(body.contentBase64.trim(), 'base64');
  } else if (typeof body.textContent === 'string') {
    contentBuffer = Buffer.from(body.textContent, 'utf8');
  } else {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Either textContent or contentBase64 must be provided.',
      { status: 400 },
    );
  }

  const version =
    typeof body.version === 'string' || typeof body.version === 'number'
      ? body.version
      : undefined;

  return {
    ...(typeof body.documentId === 'string' && body.documentId.trim()
      ? { documentId: body.documentId.trim() }
      : {}),
    documentTitle,
    category,
    ...(version !== undefined ? { version } : {}),
    filename,
    mimeType,
    content: contentBuffer,
    replaceExisting: body.replaceExisting === true,
  };
}

export function createDocumentsRouter(options: DocumentsRouterOptions): Router {
  const router = Router();
  const documentStore =
    options.documentStore ?? createMockDocumentMetadataStore();
  const ingestJsonParser = express.json({ limit: '3mb' });
  const limiter = createRateLimiter({
    maxRequests: Math.max(options.config.aiRateLimitMax, 30),
    windowMs: options.config.aiRateLimitWindowMs,
    now: options.now,
  });

  async function resolveVerifiedCollege(userId: string): Promise<string> {
    const collegeId = options.eventAdapter
      ? await options.eventAdapter.resolveCollegeId(userId)
      : null;
    if (!collegeId) {
      throw new AiOrchestrationError(
        'FORBIDDEN',
        'No active college membership is associated with your account.',
        { status: 403 },
      );
    }
    return collegeId;
  }

  router.get('/documents', limiter, async (req, res, next) => {
    try {
      const auth = await requireAuthenticatedStudent(req, options.tokenVerifier);
      const collegeId = options.eventAdapter
        ? await options.eventAdapter.resolveCollegeId(auth.userId)
        : null;
      if (!collegeId) {
        res.status(200).json({ data: [] });
        return;
      }

      const rawCategory =
        typeof req.query.category === 'string'
          ? (req.query.category.trim() as DocumentCategory)
          : undefined;
      const category =
        rawCategory && VALID_CATEGORIES.has(rawCategory)
          ? rawCategory
          : undefined;

      const items = await documentStore.listByCollege(collegeId, category);
      res.status(200).json({ data: items });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.get('/documents/:id', limiter, async (req, res, next) => {
    try {
      const auth = await requireAuthenticatedStudent(req, options.tokenVerifier);
      const collegeId = await resolveVerifiedCollege(auth.userId);
      const doc = await documentStore.getById(req.params.id, collegeId);
      if (!doc || doc.status === 'inactive') {
        res
          .status(404)
          .json(toApiErrorResponse('NOT_FOUND', 'College document not found.'));
        return;
      }
      res.status(200).json({ data: doc });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.post(
    '/documents/ingest',
    limiter,
    ingestJsonParser,
    async (req, res, next) => {
      try {
        const auth = await requireAuthenticatedStudent(req, options.tokenVerifier);
        const collegeId = await resolveVerifiedCollege(auth.userId);

        if (!options.documentIngestionService) {
          throw new AiOrchestrationError(
            'SERVICE_UNAVAILABLE',
            'Document vector ingestion is not configured on this server.',
            { status: 503 },
          );
        }

        const parsed = parseIngestBody(req.body, collegeId);
        const result = await options.documentIngestionService.ingestDocument({
          documentId: parsed.documentId,
          collegeId,
          documentTitle: parsed.documentTitle,
          category: parsed.category,
          version: parsed.version,
          replaceExisting: parsed.replaceExisting,
          file: {
            filename: parsed.filename,
            mimeType: parsed.mimeType,
            content: parsed.content,
            sizeBytes: parsed.content.byteLength,
          },
        });

        res.status(result.replacedExisting ? 200 : 201).json({ data: result });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.put(
    '/documents/:id',
    limiter,
    ingestJsonParser,
    async (req, res, next) => {
      try {
        const auth = await requireAuthenticatedStudent(req, options.tokenVerifier);
        const collegeId = await resolveVerifiedCollege(auth.userId);

        if (!options.documentIngestionService) {
          throw new AiOrchestrationError(
            'SERVICE_UNAVAILABLE',
            'Document vector ingestion is not configured on this server.',
            { status: 503 },
          );
        }

        const parsed = parseIngestBody(req.body, collegeId);
        const result = await options.documentIngestionService.updateDocument({
          documentId: req.params.id,
          collegeId,
          documentTitle: parsed.documentTitle,
          category: parsed.category,
          version: parsed.version,
          file: {
            filename: parsed.filename,
            mimeType: parsed.mimeType,
            content: parsed.content,
            sizeBytes: parsed.content.byteLength,
          },
        });

        res.status(200).json({ data: result });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.delete('/documents/:id', limiter, async (req, res, next) => {
    try {
      const auth = await requireAuthenticatedStudent(req, options.tokenVerifier);
      const collegeId = await resolveVerifiedCollege(auth.userId);

      if (!options.documentIngestionService) {
        throw new AiOrchestrationError(
          'SERVICE_UNAVAILABLE',
          'Document vector ingestion is not configured on this server.',
          { status: 503 },
        );
      }

      const result = await options.documentIngestionService.deleteDocument({
        documentId: req.params.id,
        collegeId,
      });

      res.status(200).json({ data: result });
    } catch (err: unknown) {
      next(err);
    }
  });

  return router;
}
