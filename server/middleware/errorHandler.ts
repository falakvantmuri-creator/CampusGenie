import type { NextFunction, Request, Response } from 'express';
import { AiOrchestrationError, toApiErrorResponse } from '../ai/errors';

/**
 * Consistent JSON error middleware.
 * Ensures malformed JSON, oversized payloads, and unexpected server errors
 * never leak stack traces, internal paths, or secret configuration.
 */
export function apiErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof AiOrchestrationError) {
    res.status(err.status).json(toApiErrorResponse(err.code, err.message));
    return;
  }

  const bodyParserErr = err as { type?: string; status?: number } | null;
  if (bodyParserErr?.type === 'entity.too.large' || bodyParserErr?.status === 413) {
    res
      .status(413)
      .json(
        toApiErrorResponse(
          'PAYLOAD_TOO_LARGE',
          'The request payload is too large. Please shorten your message and try again.',
        ),
      );
    return;
  }

  if (err instanceof SyntaxError && bodyParserErr?.status === 400) {
    res
      .status(400)
      .json(
        toApiErrorResponse(
          'INVALID_REQUEST',
          'Malformed JSON request body.',
        ),
      );
    return;
  }

  res
    .status(500)
    .json(
      toApiErrorResponse(
        'INTERNAL_ERROR',
        'An unexpected server error occurred. Please try again.',
      ),
    );
}
