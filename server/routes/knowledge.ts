import { Router } from 'express';
import { DEMO_COLLEGE_ID } from '@/src/repositories/mockDatabaseData';
import type { DocumentCategory } from '@/src/types';
import { AiOrchestrationError } from '../ai/errors';
import type { ServerEnvConfig } from '../config/env';
import type { EventCatalogAdapter } from '../events/types';
import { requireAuthenticatedStudent } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import type { StudentTokenVerifier } from '../profile';
import {
  answerCollegeQuestion,
  type RagRetrievalAdapter,
} from '../rag';

export interface KnowledgeRouterOptions {
  geminiAdapter?: Parameters<typeof answerCollegeQuestion>[1] extends infer O
    ? O extends { geminiAdapter?: infer G }
      ? G
      : never
    : never;
  ragAdapter?: RagRetrievalAdapter;
  tokenVerifier?: StudentTokenVerifier;
  eventAdapter?: EventCatalogAdapter;
  config: ServerEnvConfig;
  now?: () => number;
}

/**
 * Dedicated college-knowledge RAG endpoint (`POST /api/knowledge/ask`).
 * Resolves college membership server-side when authenticated and enforces
 * tenant isolation without trusting foreign client-supplied college IDs.
 */
export function createKnowledgeRouter(options: KnowledgeRouterOptions): Router {
  const router = Router();
  const limiter = createRateLimiter({
    maxRequests: options.config.aiRateLimitMax,
    windowMs: options.config.aiRateLimitWindowMs,
    now: options.now,
  });

  router.post('/knowledge/ask', limiter, async (req, res, next) => {
    try {
      const body = req.body as {
        question?: unknown;
        collegeId?: unknown;
        category?: unknown;
        topK?: unknown;
        recentMessages?: unknown;
        preferredLanguage?: unknown;
      } | null;

      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw new AiOrchestrationError(
          'INVALID_REQUEST',
          'Request body must be a JSON object.',
          { status: 400 },
        );
      }

      let resolvedCollegeId: string | null = null;
      const authHeader = req.headers.authorization;

      if (typeof authHeader === 'string' && authHeader.trim().length > 0) {
        if (!options.tokenVerifier) {
          throw new AiOrchestrationError(
            'UNAUTHORIZED',
            'Authentication verifier is unavailable.',
            { status: 401 },
          );
        }
        const auth = await requireAuthenticatedStudent(req, options.tokenVerifier);
        const verifiedCollegeId = options.eventAdapter
          ? await options.eventAdapter.resolveCollegeId(auth.userId)
          : DEMO_COLLEGE_ID;

        if (
          typeof body.collegeId === 'string' &&
          body.collegeId.trim().length > 0 &&
          body.collegeId.trim() !== verifiedCollegeId
        ) {
          resolvedCollegeId = null;
        } else {
          resolvedCollegeId = verifiedCollegeId;
        }
      } else {
        // Server resolves the demo college scope in unauthenticated preview mode
        // instead of trusting arbitrary client-supplied foreign tenant IDs.
        const requestedCollege =
          typeof body.collegeId === 'string' && body.collegeId.trim().length > 0
            ? body.collegeId.trim()
            : DEMO_COLLEGE_ID;

        resolvedCollegeId =
          requestedCollege === DEMO_COLLEGE_ID ? DEMO_COLLEGE_ID : null;
      }

      const result = await answerCollegeQuestion(
        {
          question: typeof body.question === 'string' ? body.question : '',
          collegeId: resolvedCollegeId,
          category:
            typeof body.category === 'string'
              ? (body.category as DocumentCategory)
              : undefined,
          topK: typeof body.topK === 'number' ? body.topK : undefined,
          recentMessages: Array.isArray(body.recentMessages)
            ? body.recentMessages.filter(
                (
                  item,
                ): item is { sender: 'user' | 'assistant'; content: string } =>
                  Boolean(item) &&
                  typeof item === 'object' &&
                  ((item as { sender?: unknown }).sender === 'user' ||
                    (item as { sender?: unknown }).sender === 'assistant') &&
                  typeof (item as { content?: unknown }).content === 'string',
              )
            : undefined,
          preferredLanguage:
            typeof body.preferredLanguage === 'string'
              ? body.preferredLanguage
              : undefined,
        },
        {
          retrievalAdapter: options.ragAdapter,
          geminiAdapter: options.geminiAdapter,
          config: options.config,
        },
      );

      res.status(200).json(result);
    } catch (err: unknown) {
      next(err);
    }
  });

  return router;
}
