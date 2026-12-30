import type { NextFunction, Request, Response } from 'express';
import { toApiErrorResponse } from '../ai/errors';

export interface RateLimitOptions {
  maxRequests: number;
  windowMs: number;
  now?: () => number;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

/**
 * Lightweight in-memory fixed-window rate limiter keyed by client IP.
 * Suitable for single-instance MVP API protection (OWASP API4:2023).
 */
export function createRateLimiter(options: RateLimitOptions) {
  const { maxRequests, windowMs } = options;
  const now = options.now ?? Date.now;
  const buckets = new Map<string, BucketEntry>();

  const pruneExpired = (timestamp: number) => {
    if (buckets.size < 1000) return;
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= timestamp) {
        buckets.delete(key);
      }
    }
  };

  return (req: Request, res: Response, next: NextFunction): void => {
    const timestamp = now();
    pruneExpired(timestamp);

    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= timestamp) {
      buckets.set(key, { count: 1, resetAt: timestamp + windowMs });
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(maxRequests - 1, 0)));
      next();
      return;
    }

    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.max(Math.ceil((existing.resetAt - timestamp) / 1000), 1);
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      res
        .status(429)
        .json(
          toApiErrorResponse(
            'RATE_LIMITED',
            'Too many messages sent in a short time. Please wait a moment and try again.',
          ),
        );
      return;
    }

    existing.count += 1;
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(maxRequests - existing.count, 0)));
    next();
  };
}
