import { Router } from 'express';
import {
  createMockStudentUserStore,
  getCurrentStudentSession,
  loginStudentAccount,
  registerStudentAccount,
  requestStudentPasswordRecovery,
} from '../auth';
import type { ServerEnvConfig } from '../config/env';
import type { StudentUserStore } from '../db/types';
import { requireAuthenticatedStudent } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import {
  createMockProfileStores,
  type StudentProfileStore,
  type StudentTokenVerifier,
} from '../profile';

export interface AuthRouterOptions {
  userStore?: StudentUserStore;
  profileStore?: StudentProfileStore;
  tokenVerifier: StudentTokenVerifier;
  config: ServerEnvConfig;
  now?: () => number;
}

export function createAuthRouter(options: AuthRouterOptions): Router {
  const router = Router();
  const userStore = options.userStore ?? createMockStudentUserStore();
  const profileStore =
    options.profileStore ?? createMockProfileStores().profileStore;

  const authLimiter = createRateLimiter({
    maxRequests: Math.max(options.config.aiRateLimitMax, 30),
    windowMs: options.config.aiRateLimitWindowMs,
    now: options.now,
  });

  const deps = {
    userStore,
    profileStore,
    allowDemoFallback: !options.config.mongoUriConfigured,
  };

  router.post('/auth/register', authLimiter, async (req, res, next) => {
    try {
      const session = await registerStudentAccount(req.body, deps);
      res.status(201).json({ data: session });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.post('/auth/login', authLimiter, async (req, res, next) => {
    try {
      const session = await loginStudentAccount(req.body, deps);
      res.status(200).json({ data: session });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.post('/auth/logout', (_req, res) => {
    res.status(200).json({ data: { loggedOut: true } });
  });

  router.get('/auth/session', authLimiter, async (req, res, next) => {
    try {
      const auth = await requireAuthenticatedStudent(req, options.tokenVerifier);
      const result = await getCurrentStudentSession(auth, deps);
      res.status(200).json({ data: result });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.post('/auth/recover', authLimiter, async (req, res, next) => {
    try {
      const result = await requestStudentPasswordRecovery(req.body);
      res.status(200).json({ data: result });
    } catch (err: unknown) {
      next(err);
    }
  });

  return router;
}
