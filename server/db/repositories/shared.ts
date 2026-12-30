import { AiOrchestrationError } from '../../ai/errors';

const SAFE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export function isSafeEntityId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_ID_PATTERN.test(value.trim());
}

export function assertSafeEntityId(value: unknown, label = 'ID'): string {
  if (!isSafeEntityId(value)) {
    throw new AiOrchestrationError('INVALID_REQUEST', `Invalid ${label}.`, {
      status: 400,
    });
  }
  return value.trim();
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function fromMongoDoc<T extends Record<string, unknown>>(
  doc: ({ _id: string } & T) | null,
): ({ id: string } & T) | null {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  return { id: _id, ...(rest as unknown as T) };
}

export function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}
