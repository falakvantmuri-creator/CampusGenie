import { Router } from 'express';
import { MOCK_SAVED_EVENTS } from '@/src/repositories/mockDatabaseData';
import type { EntityId, SavedEvent } from '@/src/types';
import {
  AiOrchestrationError,
  toApiErrorResponse,
  type GeminiClientAdapter,
} from '../ai';
import type { ServerEnvConfig } from '../config/env';
import type { SavedEventStore } from '../db/types';
import {
  askEventsAssistant,
  getCollegeEventById,
  listCollegeEvents,
  type EventCatalogAdapter,
} from '../events';
import { requireAuthenticatedStudent } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import type { StudentTokenVerifier } from '../profile';

export interface EventsRouterOptions {
  eventAdapter?: EventCatalogAdapter;
  savedEventStore?: SavedEventStore;
  tokenVerifier?: StudentTokenVerifier;
  geminiAdapter?: GeminiClientAdapter;
  config: ServerEnvConfig;
  now?: () => number;
}

function createMockSavedEventStore(): SavedEventStore {
  let saved: SavedEvent[] = MOCK_SAVED_EVENTS.map((item) => ({ ...item }));
  return {
    async listByUserId(userId: EntityId) {
      return saved.filter((item) => item.userId === userId);
    },
    async save(userId: EntityId, eventId: EntityId) {
      const existing = saved.find(
        (item) => item.userId === userId && item.eventId === eventId,
      );
      if (existing) return existing;
      const created: SavedEvent = {
        id: `saved-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        userId,
        eventId,
        savedAt: new Date().toISOString(),
      };
      saved = [created, ...saved];
      return created;
    },
    async remove(userId: EntityId, eventId: EntityId) {
      const before = saved.length;
      saved = saved.filter(
        (item) => !(item.userId === userId && item.eventId === eventId),
      );
      return saved.length < before;
    },
  };
}

export function createEventsRouter(options: EventsRouterOptions): Router {
  const router = Router();
  const savedEventStore = options.savedEventStore ?? createMockSavedEventStore();
  const aiLimiter = createRateLimiter({
    maxRequests: options.config.aiRateLimitMax,
    windowMs: options.config.aiRateLimitWindowMs,
    now: options.now,
  });

  const resolveOptionalUserId = async (
    req: Parameters<typeof requireAuthenticatedStudent>[0],
  ): Promise<EntityId | undefined> => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.trim()) {
      return undefined;
    }
    if (!options.tokenVerifier) {
      throw new AiOrchestrationError(
        'UNAUTHORIZED',
        'Authentication verifier unavailable.',
        { status: 401 },
      );
    }
    const auth = await requireAuthenticatedStudent(req, options.tokenVerifier);
    return auth.userId;
  };

  router.get('/events', async (req, res, next) => {
    try {
      const userId = await resolveOptionalUserId(req);
      const response = await listCollegeEvents(
        {
          category: req.query.category,
          search: req.query.search,
          fromDate: req.query.fromDate,
          toDate: req.query.toDate,
        },
        {
          eventAdapter: options.eventAdapter,
          config: options.config,
          userId,
        },
      );
      res.status(200).json(response);
    } catch (err: unknown) {
      next(err);
    }
  });

  router.get('/events/:id', async (req, res, next) => {
    try {
      const userId = await resolveOptionalUserId(req);
      const event = await getCollegeEventById(req.params.id, {
        eventAdapter: options.eventAdapter,
        config: options.config,
        userId,
      });
      if (!event) {
        res
          .status(404)
          .json(toApiErrorResponse('NOT_FOUND', 'College event not found.'));
        return;
      }
      res.status(200).json(event);
    } catch (err: unknown) {
      next(err);
    }
  });

  router.post('/events/ask', aiLimiter, async (req, res, next) => {
    try {
      const userId = await resolveOptionalUserId(req);
      const result = await askEventsAssistant(req.body, {
        eventAdapter: options.eventAdapter,
        geminiAdapter: options.geminiAdapter,
        config: options.config,
        userId,
      });
      res.status(200).json(result);
    } catch (err: unknown) {
      next(err);
    }
  });

  router.get('/saved-events', aiLimiter, async (req, res, next) => {
    try {
      if (!options.tokenVerifier) {
        throw new AiOrchestrationError(
          'INVALID_REQUEST',
          'Authentication verifier unavailable.',
          { status: 401 },
        );
      }
      const auth = await requireAuthenticatedStudent(req, options.tokenVerifier);
      const items = await savedEventStore.listByUserId(auth.userId);
      res.status(200).json({ data: items });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.post('/saved-events', aiLimiter, async (req, res, next) => {
    try {
      if (!options.tokenVerifier) {
        throw new AiOrchestrationError(
          'INVALID_REQUEST',
          'Authentication verifier unavailable.',
          { status: 401 },
        );
      }
      const auth = await requireAuthenticatedStudent(req, options.tokenVerifier);
      const body =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as Record<string, unknown>)
          : {};
      const eventId =
        typeof body.eventId === 'string' ? body.eventId.trim() : '';
      if (!eventId) {
        throw new AiOrchestrationError(
          'INVALID_REQUEST',
          'eventId is required.',
          { status: 400 },
        );
      }
      const item = await savedEventStore.save(auth.userId, eventId);
      res.status(201).json({ data: item });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.delete('/saved-events/:eventId', aiLimiter, async (req, res, next) => {
    try {
      if (!options.tokenVerifier) {
        throw new AiOrchestrationError(
          'INVALID_REQUEST',
          'Authentication verifier unavailable.',
          { status: 401 },
        );
      }
      const auth = await requireAuthenticatedStudent(req, options.tokenVerifier);
      const removed = await savedEventStore.remove(
        auth.userId,
        req.params.eventId,
      );
      res.status(200).json({ data: { removed } });
    } catch (err: unknown) {
      next(err);
    }
  });

  return router;
}
