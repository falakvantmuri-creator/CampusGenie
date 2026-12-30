import { AiOrchestrationError } from '../ai/errors';
import {
  resolvePreferredLanguage,
  type SupportedLanguageCode,
} from '../ai/language';
import type { PreferencesUpdateInput, ProfileUpdateInput } from './types';

const ALLOWED_PROFILE_KEYS: ReadonlySet<string> = new Set([
  'fullName',
  'profileImageUrl',
  'preferredLanguage',
]);

const ALLOWED_PREFERENCE_KEYS: ReadonlySet<string> = new Set([
  'preferredLanguage',
]);

function stripControlChars(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, '');
}

export function validateProfileFullName(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Full name must be a text value.',
      { status: 400 },
    );
  }
  const cleaned = stripControlChars(raw).trim();
  if (!cleaned) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Full name is required.',
      { status: 400 },
    );
  }
  if (cleaned.length < 2) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Full name must be at least 2 characters.',
      { status: 400 },
    );
  }
  if (cleaned.length > 100) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Full name must be 100 characters or fewer.',
      { status: 400 },
    );
  }
  return cleaned;
}

export function validateProfileImageUrl(raw: unknown): string | undefined {
  if (raw === undefined || raw === null || raw === '') {
    return undefined;
  }
  if (typeof raw !== 'string') {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Profile picture URL must be a valid HTTPS link.',
      { status: 400 },
    );
  }
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 512) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Profile picture URL must be 512 characters or fewer.',
      { status: 400 },
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Profile picture URL must be a valid HTTPS link.',
      { status: 400 },
    );
  }
  if (parsed.protocol !== 'https:') {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Profile picture URL must use HTTPS.',
      { status: 400 },
    );
  }
  return parsed.toString();
}

/**
 * Strictly validates profile update payloads against documented fields only.
 * Blocks mass-assignment of role, college, academic, email, or status fields
 * (OWASP API Security Top 10: API3 Broken Object Property Level Authorization).
 */
export function validateProfileUpdatePayload(rawBody: unknown): ProfileUpdateInput {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Profile update payload must be a JSON object.',
      { status: 400 },
    );
  }

  const record = rawBody as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 0) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Provide at least one documented profile field to update.',
      { status: 400 },
    );
  }

  for (const key of keys) {
    if (!ALLOWED_PROFILE_KEYS.has(key)) {
      throw new AiOrchestrationError(
        'INVALID_REQUEST',
        `Field "${key}" cannot be updated through student profile settings.`,
        { status: 400 },
      );
    }
  }

  const patch: ProfileUpdateInput = {};

  if ('fullName' in record) {
    patch.fullName = validateProfileFullName(record.fullName);
  }

  if ('profileImageUrl' in record) {
    patch.profileImageUrl =
      record.profileImageUrl === null || record.profileImageUrl === ''
        ? null
        : validateProfileImageUrl(record.profileImageUrl);
  }

  if ('preferredLanguage' in record) {
    const resolved = resolvePreferredLanguage(record.preferredLanguage);
    if (!resolved) {
      throw new AiOrchestrationError(
        'INVALID_REQUEST',
        'Preferred language must be English (en), Hindi (hi), or Kannada (kn).',
        { status: 400 },
      );
    }
    patch.preferredLanguage = resolved;
  }

  return patch;
}

export function validatePreferencesUpdatePayload(
  rawBody: unknown,
): PreferencesUpdateInput {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Preferences payload must be a JSON object.',
      { status: 400 },
    );
  }

  const record = rawBody as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 0) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Provide a valid preference to update.',
      { status: 400 },
    );
  }

  for (const key of keys) {
    if (!ALLOWED_PREFERENCE_KEYS.has(key)) {
      throw new AiOrchestrationError(
        'INVALID_REQUEST',
        `Preference "${key}" is not supported.`,
        { status: 400 },
      );
    }
  }

  const resolved: SupportedLanguageCode | undefined = resolvePreferredLanguage(
    record.preferredLanguage,
  );
  if (!resolved) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Preferred language must be English (en), Hindi (hi), or Kannada (kn).',
      { status: 400 },
    );
  }

  return { preferredLanguage: resolved };
}
