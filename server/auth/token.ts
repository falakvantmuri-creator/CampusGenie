import crypto from 'node:crypto';
import type { EntityId } from '@/src/types';
import { getAuthSessionSecret } from '../config/env';
import type {
  AuthenticatedStudentContext,
  StudentTokenVerifier,
} from '../profile/types';

export const DEFAULT_SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour

interface StudentTokenClaims {
  sub: EntityId;
  role: 'student';
  iat: number;
  exp: number;
  jti: string;
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
  return Buffer.from(padded, 'base64');
}

function signPayload(encodedPayload: string, secret: string): string {
  return toBase64Url(
    crypto.createHmac('sha256', secret).update(encodedPayload).digest(),
  );
}

export function issueSignedStudentToken(
  userId: EntityId,
  options?: { ttlMs?: number; secret?: string; nowMs?: number },
): { token: string; expiresAt: string } {
  const nowMs = options?.nowMs ?? Date.now();
  const ttlMs = options?.ttlMs ?? DEFAULT_SESSION_TTL_MS;
  const expMs = nowMs + ttlMs;
  const claims: StudentTokenClaims = {
    sub: userId,
    role: 'student',
    iat: Math.floor(nowMs / 1000),
    exp: Math.floor(expMs / 1000),
    jti: crypto.randomUUID(),
  };
  const encodedPayload = toBase64Url(JSON.stringify(claims));
  const signature = signPayload(
    encodedPayload,
    options?.secret ?? getAuthSessionSecret(),
  );
  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt: new Date(expMs).toISOString(),
  };
}

export function verifySignedStudentToken(
  token: string,
  options?: { secret?: string; nowMs?: number },
): AuthenticatedStudentContext | null {
  const trimmed = token.trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) return null;

  const encodedPayload = trimmed.slice(0, dotIdx);
  const providedSig = trimmed.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig || providedSig.includes('.')) {
    return null;
  }

  const secret = options?.secret ?? getAuthSessionSecret();
  const expectedSig = signPayload(encodedPayload, secret);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      fromBase64Url(encodedPayload).toString('utf8'),
    ) as Partial<StudentTokenClaims>;
    const nowSec = Math.floor((options?.nowMs ?? Date.now()) / 1000);
    if (
      typeof parsed.sub !== 'string' ||
      !parsed.sub.trim() ||
      parsed.role !== 'student' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= nowSec
    ) {
      return null;
    }
    return {
      userId: parsed.sub,
      role: 'student',
    };
  } catch {
    return null;
  }
}

export function createSignedStudentTokenVerifier(options?: {
  fallbackVerifier?: StudentTokenVerifier;
  secret?: string;
}): StudentTokenVerifier {
  return {
    async verifyBearerToken(
      token: string,
    ): Promise<AuthenticatedStudentContext | null> {
      const signed = verifySignedStudentToken(token, {
        secret: options?.secret,
      });
      if (signed) return signed;
      if (options?.fallbackVerifier) {
        return options.fallbackVerifier.verifyBearerToken(token);
      }
      return null;
    },
  };
}
