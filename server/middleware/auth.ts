import type { Request } from 'express';
import { AiOrchestrationError } from '../ai/errors';
import type {
  AuthenticatedStudentContext,
  StudentTokenVerifier,
} from '../profile/types';

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export async function requireAuthenticatedStudent(
  req: Request,
  tokenVerifier: StudentTokenVerifier,
): Promise<AuthenticatedStudentContext> {
  const token = extractBearerToken(req);
  if (!token) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Missing or invalid authorization token.',
      { status: 401 },
    );
  }

  const context = await tokenVerifier.verifyBearerToken(token);
  if (!context || context.role !== 'student' || !context.userId) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Invalid or expired student session.',
      { status: 401 },
    );
  }

  return context;
}
