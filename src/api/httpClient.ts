import { appConfig } from '@/src/config/app.config';
import { normalizeError } from '@/src/utils/errors';

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export interface RequestOptions extends RequestInit {
  timeoutMs?: number;
}

export function buildQueryString(
  params: Record<string, string | number | boolean | undefined | null>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const encoded = search.toString();
  return encoded ? `?${encoded}` : '';
}

async function parseErrorMessage(response: Response): Promise<{
  message: string;
  code?: string;
}> {
  try {
    const body = (await response.json()) as {
      error?: { message?: string; code?: string };
      message?: string;
    };
    if (body?.error?.message) {
      return { message: body.error.message, code: body.error.code };
    }
    if (body?.message) {
      return { message: body.message };
    }
  } catch {
    // Non-JSON error body; fall back to status text safely
  }
  return {
    message: `Request failed (${response.status}): ${response.statusText || 'Error'}`,
  };
}

export async function requestJson<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { timeoutMs = appConfig.requestTimeoutMs, signal, ...fetchInit } = options;
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    const url = `${appConfig.apiBaseUrl}${path}`;
    const response = await fetch(url, {
      ...fetchInit,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...fetchInit.headers,
      },
    });

    if (!response.ok) {
      const { message, code } = await parseErrorMessage(response);
      throw new ApiError(message, response.status, code);
    }

    return (await response.json()) as T;
  } catch (error: unknown) {
    if (error instanceof ApiError) {
      throw error;
    }
    const normalized = normalizeError(error);
    throw new Error(normalized.message);
  } finally {
    globalThis.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

export const httpClient = {
  get<T>(path: string, options?: RequestOptions): Promise<T> {
    return requestJson<T>(path, { ...options, method: 'GET' });
  },
  post<T>(path: string, body: unknown, options?: RequestOptions): Promise<T> {
    return requestJson<T>(path, {
      ...options,
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  patch<T>(path: string, body: unknown, options?: RequestOptions): Promise<T> {
    return requestJson<T>(path, {
      ...options,
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  delete<T>(path: string, options?: RequestOptions): Promise<T> {
    return requestJson<T>(path, { ...options, method: 'DELETE' });
  },
};
