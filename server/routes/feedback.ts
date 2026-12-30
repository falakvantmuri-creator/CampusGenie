import { Router } from 'express';
import type { FeedbackRecord } from '@/src/types';
import { AiOrchestrationError } from '../ai';
import type { ServerEnvConfig } from '../config/env';
import type { FeedbackStore } from '../db/types';
import { requireAuthenticatedStudent } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import type { StudentTokenVerifier } from '../profile';

export interface FeedbackRouterOptions {
  feedbackStore?: FeedbackStore;
  tokenVerifier: StudentTokenVerifier;
  config: ServerEnvConfig;
  now?: () => number;
}

function createMockFeedbackStore(): FeedbackStore {
  let items: FeedbackRecord[] = [];
  return {
    async listByUserId(userId) {
      return items.filter((item) => item.userId === userId);
    },
    async submit(input) {
      const created: FeedbackRecord = {
        ...input,
        id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
      };
      items = [created, ...items];
      return created;
    },
  };
}

export function createFeedbackRouter(options: FeedbackRouterOptions): Router {
  const router = Router();
  const feedbackStore = options.feedbackStore ?? createMockFeedbackStore();
  const limiter = createRateLimiter({
    maxRequests: Math.max(options.config.aiRateLimitMax, 30),
    windowMs: options.config.aiRateLimitWindowMs,
    now: options.now,
  });

  router.get('/feedback', limiter, async (req, res, next) => {
    try {
      const auth = await requireAuthenticatedStudent(req, options.tokenVerifier);
      const items = await feedbackStore.listByUserId(auth.userId);
      res.status(200).json({ data: items });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.post('/feedback', limiter, async (req, res, next) => {
    try {
      const auth = await requireAuthenticatedStudent(req, options.tokenVerifier);
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        throw new AiOrchestrationError(
          'INVALID_REQUEST',
          'Feedback payload must be a JSON object.',
          { status: 400 },
        );
      }

      const body = req.body as Record<string, unknown>;
      const rating =
        body.rating !== undefined
          ? typeof body.rating === 'number' &&
            Number.isInteger(body.rating) &&
            body.rating >= 1 &&
            body.rating <= 5
            ? body.rating
            : (() => {
                throw new AiOrchestrationError(
                  'INVALID_REQUEST',
                  'Rating must be an integer between 1 and 5.',
                  { status: 400 },
                );
              })()
          : undefined;

      const comment =
        typeof body.comment === 'string'
          ? body.comment.trim().slice(0, 1000)
          : undefined;

      if (rating === undefined && !comment) {
        throw new AiOrchestrationError(
          'INVALID_REQUEST',
          'Provide a rating or comment for feedback.',
          { status: 400 },
        );
      }

      const saved = await feedbackStore.submit({
        userId: auth.userId,
        ...(typeof body.conversationId === 'string' && body.conversationId.trim()
          ? { conversationId: body.conversationId.trim() }
          : {}),
        ...(typeof body.messageId === 'string' && body.messageId.trim()
          ? { messageId: body.messageId.trim() }
          : {}),
        ...(rating !== undefined ? { rating } : {}),
        ...(comment ? { comment } : {}),
      });

      res.status(201).json({ data: saved });
    } catch (err: unknown) {
      next(err);
    }
  });

  return router;
}
