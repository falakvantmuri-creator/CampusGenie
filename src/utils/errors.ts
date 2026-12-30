export type ErrorCategory =
  | 'validation'
  | 'network'
  | 'timeout'
  | 'unauthorized'
  | 'not_found'
  | 'rate_limit'
  | 'service'
  | 'unknown';

export interface NormalizedError {
  category: ErrorCategory;
  message: string;
  status?: number;
  retryable: boolean;
}

export class AppError extends Error {
  readonly category: ErrorCategory;
  readonly status?: number;
  readonly retryable: boolean;

  constructor(
    message: string,
    options: {
      category?: ErrorCategory;
      status?: number;
      retryable?: boolean;
    } = {},
  ) {
    super(message);
    this.name = 'AppError';
    this.category = options.category ?? 'unknown';
    this.status = options.status;
    this.retryable = options.retryable ?? false;
  }
}

export function normalizeError(error: unknown): NormalizedError {
  if (error instanceof AppError) {
    return {
      category: error.category,
      message: error.message,
      status: error.status,
      retryable: error.retryable,
    };
  }

  if (error instanceof DOMException && error.name === 'AbortError') {
    return {
      category: 'timeout',
      message: 'The request timed out. Please try again.',
      retryable: true,
    };
  }

  if (error instanceof Error) {
    const status = (error as Error & { status?: unknown }).status;
    if (typeof status === 'number') {
      if (status === 401 || status === 403) {
        return {
          category: 'unauthorized',
          message: 'Please sign in to access this resource.',
          status,
          retryable: false,
        };
      }
      if (status === 404) {
        return {
          category: 'not_found',
          message: 'The requested item could not be found.',
          status,
          retryable: false,
        };
      }
      if (status === 429) {
        return {
          category: 'rate_limit',
          message: 'Usage limit reached. Please wait a moment and try again.',
          status,
          retryable: true,
        };
      }
      if (status >= 500) {
        return {
          category: 'service',
          message: 'The service is temporarily unavailable. Please try again later.',
          status,
          retryable: true,
        };
      }
      return {
        category: 'validation',
        message: error.message || 'Please check your input and try again.',
        status,
        retryable: false,
      };
    }

    if (error.name === 'TypeError' && error.message.toLowerCase().includes('fetch')) {
      return {
        category: 'network',
        message: 'Unable to reach the server. Check your connection and try again.',
        retryable: true,
      };
    }

    return {
      category: 'unknown',
      message: error.message || 'Something went wrong. Please try again.',
      retryable: false,
    };
  }

  return {
    category: 'unknown',
    message: 'Something went wrong. Please try again.',
    retryable: false,
  };
}
