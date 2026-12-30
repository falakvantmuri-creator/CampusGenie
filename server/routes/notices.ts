import express, { Router } from 'express';
import type { GeminiClientAdapter } from '../ai/types';
import type { ServerEnvConfig } from '../config/env';
import { createRateLimiter } from '../middleware/rateLimit';
import { scanCollegeNotice, type NoticeOcrAdapter } from '../notices';

export interface NoticesRouterOptions {
  ocrAdapter?: NoticeOcrAdapter;
  geminiAdapter?: GeminiClientAdapter;
  config: ServerEnvConfig;
  now?: () => number;
}

export function createNoticesRouter(options: NoticesRouterOptions): Router {
  const router = Router();
  const scanLimiter = createRateLimiter({
    maxRequests: options.config.aiRateLimitMax,
    windowMs: options.config.aiRateLimitWindowMs,
    now: options.now,
  });

  // Scoped 6 MB JSON body limit strictly for base64 notice image uploads (up to 4 MB decoded).
  router.post(
    '/notices/scan',
    scanLimiter,
    express.json({ limit: '6mb' }),
    async (req, res, next) => {
      try {
        const result = await scanCollegeNotice(req.body, {
          ocrAdapter: options.ocrAdapter,
          geminiAdapter: options.geminiAdapter,
          config: options.config,
        });
        res.status(200).json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  return router;
}
