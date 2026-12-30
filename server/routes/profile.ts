import { Router } from 'express';
import type { ServerEnvConfig } from '../config/env';
import { requireAuthenticatedStudent } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import {
  createMockProfileStores,
  createMockStudentTokenVerifier,
  getAuthenticatedStudentPreferences,
  getAuthenticatedStudentProfile,
  requestStudentAccountDeletion,
  updateAuthenticatedStudentPreferences,
  updateAuthenticatedStudentProfile,
  type StudentPreferencesStore,
  type StudentProfileStore,
  type StudentTokenVerifier,
} from '../profile';

export interface ProfileRouterOptions {
  profileStore?: StudentProfileStore;
  preferencesStore?: StudentPreferencesStore;
  tokenVerifier?: StudentTokenVerifier;
  config: ServerEnvConfig;
  now?: () => number;
}

export function createProfileRouter(options: ProfileRouterOptions): Router {
  const router = Router();
  const mockDefaults =
    !options.profileStore || !options.preferencesStore
      ? createMockProfileStores()
      : null;

  const profileStore = options.profileStore ?? mockDefaults!.profileStore;
  const preferencesStore =
    options.preferencesStore ?? mockDefaults!.preferencesStore;
  const tokenVerifier =
    options.tokenVerifier ?? createMockStudentTokenVerifier();

  const limiter = createRateLimiter({
    maxRequests: Math.max(options.config.aiRateLimitMax, 30),
    windowMs: options.config.aiRateLimitWindowMs,
    now: options.now,
  });

  const requireStudent = (req: Parameters<typeof requireAuthenticatedStudent>[0]) =>
    requireAuthenticatedStudent(req, tokenVerifier);

  router.get('/profile', limiter, async (req, res, next) => {
    try {
      const auth = await requireStudent(req);
      const profile = await getAuthenticatedStudentProfile(auth, {
        profileStore,
        preferencesStore,
      });
      res.status(200).json(profile);
    } catch (err: unknown) {
      next(err);
    }
  });

  router.patch('/profile', limiter, async (req, res, next) => {
    try {
      const auth = await requireStudent(req);
      const profile = await updateAuthenticatedStudentProfile(auth, req.body, {
        profileStore,
        preferencesStore,
      });
      res.status(200).json(profile);
    } catch (err: unknown) {
      next(err);
    }
  });

  router.get('/profile/preferences', limiter, async (req, res, next) => {
    try {
      const auth = await requireStudent(req);
      const preferences = await getAuthenticatedStudentPreferences(auth, {
        profileStore,
        preferencesStore,
      });
      res.status(200).json(preferences);
    } catch (err: unknown) {
      next(err);
    }
  });

  router.patch('/profile/preferences', limiter, async (req, res, next) => {
    try {
      const auth = await requireStudent(req);
      const preferences = await updateAuthenticatedStudentPreferences(
        auth,
        req.body,
        {
          profileStore,
          preferencesStore,
        },
      );
      res.status(200).json(preferences);
    } catch (err: unknown) {
      next(err);
    }
  });

  router.post('/profile/delete-request', limiter, async (req, res, next) => {
    try {
      const auth = await requireStudent(req);
      const result = await requestStudentAccountDeletion(auth, {
        profileStore,
        preferencesStore,
      });
      res.status(200).json(result);
    } catch (err: unknown) {
      next(err);
    }
  });

  return router;
}
