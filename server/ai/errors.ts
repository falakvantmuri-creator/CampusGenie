import type { ApiErrorResponse } from '../contracts/api';
import type { AiErrorCode } from './types';

export class AiOrchestrationError extends Error {
  readonly code: AiErrorCode;
  readonly status: number;
  readonly retryable: boolean;

  constructor(
    code: AiErrorCode,
    message: string,
    options: {
      status: number;
      retryable?: boolean;
    },
  ) {
    super(message);
    this.name = 'AiOrchestrationError';
    this.code = code;
    this.status = options.status;
    this.retryable = options.retryable ?? false;
  }
}

export function toApiErrorResponse(
  code: string,
  message: string,
): ApiErrorResponse {
  return {
    error: { code, message },
    timestamp: new Date().toISOString(),
  };
}

/**
 * Maps upstream SDK/network errors into safe, user-facing errors.
 * Never leaks API keys, raw provider payloads, or internal stack traces.
 */
export function mapProviderError(err: unknown): AiOrchestrationError {
  if (err instanceof AiOrchestrationError) {
    return err;
  }

  if (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  ) {
    return new AiOrchestrationError(
      'GEMINI_TIMEOUT',
      'The AI assistant took too long to respond. Please try again.',
      { status: 504, retryable: true },
    );
  }

  const candidate = err as { status?: unknown; code?: unknown; message?: unknown } | null;
  const status = typeof candidate?.status === 'number' ? candidate.status : undefined;
  const rawMessage = typeof candidate?.message === 'string' ? candidate.message : '';
  const upper = rawMessage.toUpperCase();

  if (
    status === 401 ||
    status === 403 ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('API_KEY_INVALID')
  ) {
    return new AiOrchestrationError(
      'GEMINI_AUTH_ERROR',
      'The AI service credentials are unavailable or invalid. Please check Settings > Secrets.',
      { status: 503, retryable: false },
    );
  }

  if (status === 404 || upper.includes('NOT_FOUND')) {
    return new AiOrchestrationError(
      'GEMINI_MODEL_NOT_FOUND',
      'The configured AI model is currently unavailable.',
      { status: 502, retryable: false },
    );
  }

  if (status === 429 || upper.includes('RESOURCE_EXHAUSTED')) {
    return new AiOrchestrationError(
      'GEMINI_QUOTA_EXCEEDED',
      'The AI assistant is busy or has reached its usage quota. Please try again shortly.',
      { status: 429, retryable: true },
    );
  }

  if (status === 400 || upper.includes('INVALID_ARGUMENT')) {
    return new AiOrchestrationError(
      'INVALID_REQUEST',
      'Your request could not be processed by the AI assistant. Please rephrase and try again.',
      { status: 400, retryable: false },
    );
  }

  if (status !== undefined && status >= 500) {
    return new AiOrchestrationError(
      'GEMINI_UPSTREAM_ERROR',
      'The AI service is temporarily unavailable. Please try again shortly.',
      { status: 502, retryable: true },
    );
  }

  return new AiOrchestrationError(
    'GEMINI_UPSTREAM_ERROR',
    'Unable to generate a response right now. Please try again.',
    { status: 502, retryable: true },
  );
}
