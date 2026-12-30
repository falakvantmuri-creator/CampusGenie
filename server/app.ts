import express, { type Express } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { toApiErrorResponse } from './ai/errors';
import type { GeminiClientAdapter } from './ai/types';
import {
  createMockStudentUserStore,
  createSignedStudentTokenVerifier,
} from './auth';
import { readServerEnv, type ServerEnvConfig } from './config/env';
import type { ConversationStore, MessageStore } from './conversations/types';
import type {
  DatabaseHealthStatus,
  DocumentMetadataStore,
  FeedbackStore,
  SavedEventStore,
  StudentUserStore,
  StudyPlanStore,
} from './db/types';
import {
  createEmbeddingService,
  type EmbeddingClientAdapter,
} from './embeddings';
import type { EventCatalogAdapter } from './events/types';
import { apiErrorHandler } from './middleware/errorHandler';
import type { NoticeOcrAdapter } from './notices/types';
import {
  createDocumentIngestionService,
  createPineconeRagRetrievalAdapter,
  type DocumentIngestionService,
  type PineconeHealthStatus,
  type PineconeIndexManager,
} from './pinecone';
import {
  createMockProfileStores,
  createMockStudentTokenVerifier,
} from './profile/mockProfileRepository';
import type {
  StudentPreferencesStore,
  StudentProfileStore,
  StudentTokenVerifier,
} from './profile/types';
import type { RagRetrievalAdapter } from './rag/types';
import { createAssistantRouter } from './routes/assistant';
import { createAuthRouter } from './routes/auth';
import { createConversationsRouter } from './routes/conversations';
import {
  createDocumentsRouter,
  createMockDocumentMetadataStore,
} from './routes/documents';
import { createEventsRouter } from './routes/events';
import { createFeedbackRouter } from './routes/feedback';
import { createHealthRouter } from './routes/health';
import { createKnowledgeRouter } from './routes/knowledge';
import { createNoticesRouter } from './routes/notices';
import { createProfileRouter } from './routes/profile';
import { createStudyPlansRouter } from './routes/studyPlans';

export interface CreateAppOptions {
  adapter?: GeminiClientAdapter;
  embeddingAdapter?: EmbeddingClientAdapter;
  ragAdapter?: RagRetrievalAdapter;
  pineconeManager?: PineconeIndexManager;
  documentIngestionService?: DocumentIngestionService;
  eventAdapter?: EventCatalogAdapter;
  noticeOcrAdapter?: NoticeOcrAdapter;
  userStore?: StudentUserStore;
  profileStore?: StudentProfileStore;
  preferencesStore?: StudentPreferencesStore;
  conversationStore?: ConversationStore;
  messageStore?: MessageStore;
  studyPlanStore?: StudyPlanStore;
  savedEventStore?: SavedEventStore;
  documentStore?: DocumentMetadataStore;
  feedbackStore?: FeedbackStore;
  tokenVerifier?: StudentTokenVerifier;
  pingDatabase?: () => Promise<DatabaseHealthStatus>;
  pingPinecone?: () => Promise<PineconeHealthStatus>;
  config?: ServerEnvConfig;
  now?: () => number;
}

let activeViteMiddleware: any = null;

export function setViteMiddleware(middleware: any) {
  activeViteMiddleware = middleware;
}

export function createApiApp(options: CreateAppOptions = {}): Express {
  const config = options.config ?? readServerEnv();
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const userStore = options.userStore ?? createMockStudentUserStore();
  const fallbackProfiles =
    !options.profileStore || !options.preferencesStore
      ? createMockProfileStores({ userLookup: userStore })
      : null;

  const profileStore =
    options.profileStore ?? fallbackProfiles!.profileStore;
  const preferencesStore =
    options.preferencesStore ?? fallbackProfiles!.preferencesStore;
  const documentStore =
    options.documentStore ?? createMockDocumentMetadataStore();

  const tokenVerifier =
    options.tokenVerifier ??
    createSignedStudentTokenVerifier({
      // Only allow the static dev mock token when MongoDB Atlas is not active.
      fallbackVerifier: config.mongoUriConfigured
        ? undefined
        : createMockStudentTokenVerifier(),
    });

  const embeddingService =
    options.pineconeManager || options.embeddingAdapter
      ? createEmbeddingService({
          adapter: options.embeddingAdapter,
          config,
        })
      : undefined;

  const ragAdapter =
    options.ragAdapter ??
    (options.pineconeManager && embeddingService
      ? createPineconeRagRetrievalAdapter({
          embeddingService,
          vectorStore: options.pineconeManager.getVectorStore(),
          documentStore,
        })
      : undefined);

  const documentIngestionService =
    options.documentIngestionService ??
    (options.pineconeManager && embeddingService
      ? createDocumentIngestionService({
          embeddingService,
          vectorStore: options.pineconeManager.getVectorStore(),
          documentStore,
          config,
        })
      : undefined);

  const pingPinecone =
    options.pingPinecone ??
    (options.pineconeManager
      ? () => options.pineconeManager!.pingHealth()
      : undefined);

  const allowedCorsOrigins = new Set(config.corsAllowedOrigins ?? []);

  app.use('/api', (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=()');

    const origin = req.headers.origin;
    if (typeof origin === 'string' && origin.trim().length > 0) {
      const host = req.get('x-forwarded-host') || req.get('host');
      const proto = req.get('x-forwarded-proto') || req.protocol;
      const sameOrigin = host ? `${proto}://${host}` === origin : false;

      if (sameOrigin || allowedCorsOrigins.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader(
          'Access-Control-Allow-Methods',
          'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        );
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Authorization',
        );
        if (req.method === 'OPTIONS') {
          res.status(204).end();
          return;
        }
      } else if (req.method === 'OPTIONS') {
        res
          .status(403)
          .json(toApiErrorResponse('FORBIDDEN', 'Origin not allowed by CORS policy.'));
        return;
      }
    }

    next();
  });

  // Mount notice scanner and document ingestion before global 64kb parser so only their upload endpoints accept larger bodies.
  app.use(
    '/api',
    createNoticesRouter({
      ocrAdapter: options.noticeOcrAdapter,
      geminiAdapter: options.adapter,
      config,
      now: options.now,
    }),
  );
  app.use(
    '/api',
    createDocumentsRouter({
      documentStore,
      eventAdapter: options.eventAdapter,
      documentIngestionService,
      tokenVerifier,
      config,
      now: options.now,
    }),
  );

  app.use('/api', express.json({ limit: '64kb' }));
  app.use(
    '/api',
    createHealthRouter({
      config,
      pingDatabase: options.pingDatabase,
      pingPinecone,
    }),
  );
  app.use(
    '/api',
    createAuthRouter({
      userStore,
      profileStore,
      tokenVerifier,
      config,
      now: options.now,
    }),
  );
  app.use(
    '/api',
    createAssistantRouter({
      adapter: options.adapter,
      ragAdapter,
      tokenVerifier,
      eventAdapter: options.eventAdapter,
      config,
      now: options.now,
    }),
  );
  app.use(
    '/api',
    createKnowledgeRouter({
      geminiAdapter: options.adapter,
      ragAdapter,
      tokenVerifier,
      eventAdapter: options.eventAdapter,
      config,
      now: options.now,
    }),
  );
  app.use(
    '/api',
    createStudyPlansRouter({
      adapter: options.adapter,
      studyPlanStore: options.studyPlanStore,
      tokenVerifier,
      config,
      now: options.now,
    }),
  );
  app.use(
    '/api',
    createEventsRouter({
      eventAdapter: options.eventAdapter,
      savedEventStore: options.savedEventStore,
      tokenVerifier,
      geminiAdapter: options.adapter,
      config,
      now: options.now,
    }),
  );
  app.use(
    '/api',
    createProfileRouter({
      profileStore,
      preferencesStore,
      tokenVerifier,
      config,
      now: options.now,
    }),
  );
  app.use(
    '/api',
    createConversationsRouter({
      conversationStore: options.conversationStore,
      messageStore: options.messageStore,
      tokenVerifier,
      config,
      now: options.now,
    }),
  );
  app.use(
    '/api',
    createFeedbackRouter({
      feedbackStore: options.feedbackStore,
      tokenVerifier,
      config,
      now: options.now,
    }),
  );

  if (config.nodeEnv !== 'production') {
    app.use(async (req, res, next) => {
      if (!activeViteMiddleware) {
        const start = Date.now();
        while (!activeViteMiddleware && Date.now() - start < 4000) {
          await new Promise((r) => setTimeout(r, 50));
        }
      }
      if (activeViteMiddleware) {
        return activeViteMiddleware(req, res, next);
      }
      if (req.path.startsWith('/api')) {
        return next();
      }
      const indexPath = path.resolve(process.cwd(), 'index.html');
      if (fs.existsSync(indexPath)) {
        res.setHeader('Content-Type', 'text/html');
        res.setHeader('Cache-Control', 'no-store');
        return res.send(fs.readFileSync(indexPath, 'utf-8'));
      }
      res.status(503).send('CampusGenie is starting up...');
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.use('/api', (_req, res) => {
    res
      .status(404)
      .json(toApiErrorResponse('NOT_FOUND', 'API endpoint not found.'));
  });

  app.use(apiErrorHandler);

  return app;
}
