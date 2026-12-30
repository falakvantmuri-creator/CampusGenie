import { AiOrchestrationError } from '../ai/errors';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ValidatedRegisterPayload {
  fullName: string;
  email: string;
  password: string;
}

export interface ValidatedLoginPayload {
  email: string;
  password: string;
}

function assertPlainObject(raw: unknown, label: string): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      `${label} must be a JSON object.`,
      { status: 400 },
    );
  }
  return raw as Record<string, unknown>;
}

function assertStringField(
  obj: Record<string, unknown>,
  key: string,
  label: string,
): string {
  const val = obj[key];
  if (typeof val !== 'string') {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      `${label} must be a valid string.`,
      { status: 400 },
    );
  }
  return val;
}

export function validateNormalizedEmail(rawEmail: string): string {
  const normalized = rawEmail.trim().toLowerCase();
  if (!normalized || normalized.length > 254 || !EMAIL_REGEX.test(normalized)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Please enter a valid email address.',
      { status: 400 },
    );
  }
  return normalized;
}

export function validateRegisterInput(raw: unknown): ValidatedRegisterPayload {
  const body = assertPlainObject(raw, 'Registration request');

  // PRD §3.1: student-only essential fields; reject role or college escalation fields if supplied.
  if (body.role !== undefined && body.role !== 'student') {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Only student registration is supported.',
      { status: 400 },
    );
  }

  const rawName = assertStringField(body, 'fullName', 'Full name').trim();
  if (rawName.length < 2 || rawName.length > 100) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Full name must be between 2 and 100 characters.',
      { status: 400 },
    );
  }

  const email = validateNormalizedEmail(
    assertStringField(body, 'email', 'Email address'),
  );

  const password = assertStringField(body, 'password', 'Password');
  if (password.length < 6 || password.length > 128) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Password must be between 6 and 128 characters.',
      { status: 400 },
    );
  }

  return {
    fullName: rawName,
    email,
    password,
  };
}

export function validateLoginInput(raw: unknown): ValidatedLoginPayload {
  const body = assertPlainObject(raw, 'Login request');
  const email = validateNormalizedEmail(
    assertStringField(body, 'email', 'Email address'),
  );
  const password = assertStringField(body, 'password', 'Password');
  if (!password || password.length > 128) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Password is required.',
      { status: 400 },
    );
  }

  return { email, password };
}

export function validateRecoveryInput(raw: unknown): { email: string } {
  const body = assertPlainObject(raw, 'Password recovery request');
  const email = validateNormalizedEmail(
    assertStringField(body, 'email', 'Email address'),
  );
  return { email };
}
