import { Router } from 'express';
import { MOCK_STUDY_PLANS } from '@/src/repositories/mockDatabaseData';
import type { EntityId, StudyPlan, StudyPlanStatus } from '@/src/types';
import { AiOrchestrationError, toApiErrorResponse } from '../ai';
import type { ServerEnvConfig } from '../config/env';
import type { StudyPlanStore } from '../db/types';
import { requireAuthenticatedStudent } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import type { StudentTokenVerifier } from '../profile';
import { generateStudyPlan } from '../studyPlanner';

export interface StudyPlansRouterOptions {
  adapter?: import('../ai/types').GeminiClientAdapter;
  studyPlanStore?: StudyPlanStore;
  tokenVerifier?: StudentTokenVerifier;
  config: ServerEnvConfig;
  now?: () => number;
}

function createMockStudyPlanStore(): StudyPlanStore {
  let plans: StudyPlan[] = MOCK_STUDY_PLANS.map((p) => ({ ...p }));
  return {
    async listByUserId(userId: EntityId) {
      return plans
        .filter((p) => p.userId === userId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async getById(id: EntityId, userId: EntityId) {
      return plans.find((p) => p.id === id && p.userId === userId) ?? null;
    },
    async create(plan) {
      const now = new Date().toISOString();
      const created: StudyPlan = {
        ...plan,
        id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: now,
        updatedAt: now,
      };
      plans = [created, ...plans];
      return created;
    },
    async update(id, userId, patch) {
      const idx = plans.findIndex((p) => p.id === id && p.userId === userId);
      if (idx === -1) return null;
      const updated: StudyPlan = {
        ...plans[idx],
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      plans[idx] = updated;
      return updated;
    },
    async remove(id, userId) {
      const before = plans.length;
      plans = plans.filter((p) => !(p.id === id && p.userId === userId));
      return plans.length < before;
    },
  };
}

const TIME_HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function sanitizeScheduleEntries(raw: unknown): StudyPlan['schedule'] {
  if (!Array.isArray(raw)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Schedule must be an array of study sessions.',
      { status: 400 },
    );
  }
  return raw.slice(0, 60).map((entry, idx) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new AiOrchestrationError(
        'INVALID_REQUEST',
        'Each schedule entry must be an object.',
        { status: 400 },
      );
    }
    const item = entry as Record<string, unknown>;
    const day = typeof item.day === 'string' ? item.day.trim().slice(0, 30) : '';
    const startTime = typeof item.startTime === 'string' ? item.startTime.trim() : '';
    const endTime = typeof item.endTime === 'string' ? item.endTime.trim() : '';
    const subject =
      typeof item.subject === 'string' ? item.subject.trim().slice(0, 80) : '';
    const task = typeof item.task === 'string' ? item.task.trim().slice(0, 200) : '';

    if (
      !day ||
      !subject ||
      !task ||
      !TIME_HHMM_RE.test(startTime) ||
      !TIME_HHMM_RE.test(endTime) ||
      toMinutes(endTime) <= toMinutes(startTime)
    ) {
      throw new AiOrchestrationError(
        'INVALID_REQUEST',
        'Each study session must include a valid day, subject, task, and HH:MM time range.',
        { status: 400 },
      );
    }

    const id =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim().slice(0, 80)
        : `sess-${idx + 1}`;

    return {
      id,
      day,
      startTime,
      endTime,
      subject,
      task,
      isBreak: Boolean(item.isBreak),
    };
  });
}

function validateNewStudyPlanBody(raw: unknown): Omit<
  StudyPlan,
  'id' | 'userId' | 'createdAt' | 'updatedAt'
> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Study plan payload must be a JSON object.',
      { status: 400 },
    );
  }
  const body = raw as Record<string, unknown>;
  if ('userId' in body) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Client-supplied userId is not allowed.',
      { status: 400 },
    );
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > 160) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Study plan title must be between 1 and 160 characters.',
      { status: 400 },
    );
  }

  const subjects = Array.from(
    new Set(
      (Array.isArray(body.subjects) ? body.subjects : [])
        .filter((s): s is string => typeof s === 'string' && Boolean(s.trim()))
        .map((s) => s.trim().slice(0, 80))
        .slice(0, 12),
    ),
  );
  if (subjects.length === 0) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'At least one subject is required.',
      { status: 400 },
    );
  }

  const schedule =
    body.schedule !== undefined ? sanitizeScheduleEntries(body.schedule) : [];
  const examDates = Array.isArray(body.examDates)
    ? body.examDates
        .slice(0, 12)
        .filter(
          (e): e is { subject: string; date: string } =>
            Boolean(e) &&
            typeof e === 'object' &&
            typeof (e as { subject?: unknown }).subject === 'string' &&
            typeof (e as { date?: unknown }).date === 'string',
        )
        .map((e) => ({
          subject: e.subject.trim().slice(0, 80),
          date: e.date.trim().slice(0, 20),
        }))
    : [];
  const availability = Array.isArray(body.availability)
    ? body.availability
        .slice(0, 7)
        .filter(
          (a): a is { dayOfWeek: string; startTime: string; endTime: string } =>
            Boolean(a) &&
            typeof a === 'object' &&
            typeof (a as { dayOfWeek?: unknown }).dayOfWeek === 'string' &&
            typeof (a as { startTime?: unknown }).startTime === 'string' &&
            typeof (a as { endTime?: unknown }).endTime === 'string',
        )
        .map((a) => ({
          dayOfWeek: a.dayOfWeek.trim().slice(0, 30),
          startTime: a.startTime.trim(),
          endTime: a.endTime.trim(),
        }))
    : [];
  const goals = Array.isArray(body.goals)
    ? body.goals
        .filter((g): g is string => typeof g === 'string' && Boolean(g.trim()))
        .map((g) => g.trim().slice(0, 160))
        .slice(0, 12)
    : [];
  const status: StudyPlanStatus =
    body.status === 'completed' || body.status === 'archived'
      ? body.status
      : 'active';

  return {
    title,
    subjects,
    examDates,
    availability,
    goals,
    schedule,
    status,
  };
}

export function createStudyPlansRouter(options: StudyPlansRouterOptions): Router {
  const router = Router();
  const studyPlanStore = options.studyPlanStore ?? createMockStudyPlanStore();
  const limiter = createRateLimiter({
    maxRequests: options.config.aiRateLimitMax,
    windowMs: options.config.aiRateLimitWindowMs,
    now: options.now,
  });

  router.post('/study-plans/generate', limiter, async (req, res, next) => {
    try {
      const draft = await generateStudyPlan(req.body, {
        adapter: options.adapter,
        config: options.config,
      });
      res.status(200).json(draft);
    } catch (err: unknown) {
      next(err);
    }
  });

  router.get('/study-plans', limiter, async (req, res, next) => {
    try {
      if (!options.tokenVerifier) {
        throw new AiOrchestrationError(
          'INVALID_REQUEST',
          'Authentication verifier unavailable.',
          { status: 401 },
        );
      }
      const auth = await requireAuthenticatedStudent(req, options.tokenVerifier);
      const plans = await studyPlanStore.listByUserId(auth.userId);
      res.status(200).json({ data: plans });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.post('/study-plans', limiter, async (req, res, next) => {
    try {
      if (!options.tokenVerifier) {
        throw new AiOrchestrationError(
          'INVALID_REQUEST',
          'Authentication verifier unavailable.',
          { status: 401 },
        );
      }
      const auth = await requireAuthenticatedStudent(req, options.tokenVerifier);
      const validated = validateNewStudyPlanBody(req.body);
      const created = await studyPlanStore.create({
        ...validated,
        userId: auth.userId,
      });
      res.status(201).json({ data: created });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.patch('/study-plans/:id', limiter, async (req, res, next) => {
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
      const patch: Partial<Pick<StudyPlan, 'title' | 'goals' | 'schedule' | 'status'>> =
        {};
      if (typeof body.title === 'string' && body.title.trim()) {
        patch.title = body.title.trim().slice(0, 160);
      }
      if (Array.isArray(body.goals)) {
        patch.goals = body.goals
          .filter((g): g is string => typeof g === 'string' && Boolean(g.trim()))
          .map((g) => g.trim().slice(0, 160))
          .slice(0, 12);
      }
      if (body.schedule !== undefined) {
        patch.schedule = sanitizeScheduleEntries(body.schedule);
      }
      if (
        body.status === 'active' ||
        body.status === 'completed' ||
        body.status === 'archived'
      ) {
        patch.status = body.status;
      }

      const updated = await studyPlanStore.update(req.params.id, auth.userId, patch);
      if (!updated) {
        res
          .status(404)
          .json(toApiErrorResponse('NOT_FOUND', 'Study plan not found.'));
        return;
      }
      res.status(200).json({ data: updated });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.delete('/study-plans/:id', limiter, async (req, res, next) => {
    try {
      if (!options.tokenVerifier) {
        throw new AiOrchestrationError(
          'INVALID_REQUEST',
          'Authentication verifier unavailable.',
          { status: 401 },
        );
      }
      const auth = await requireAuthenticatedStudent(req, options.tokenVerifier);
      const deleted = await studyPlanStore.remove(req.params.id, auth.userId);
      if (!deleted) {
        res
          .status(404)
          .json(toApiErrorResponse('NOT_FOUND', 'Study plan not found.'));
        return;
      }
      res.status(200).json({ data: { deleted: true, id: req.params.id } });
    } catch (err: unknown) {
      next(err);
    }
  });

  return router;
}
