import { appConfig } from '@/src/config/app.config';

export type FieldErrors<T extends string = string> = Partial<Record<T, string>>;

export interface ValidationResult<T extends string = string> {
  valid: boolean;
  errors: FieldErrors<T>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateEmail(email: string): string | null {
  const normalized = normalizeEmail(email);
  if (!normalized) return 'Email address is required.';
  if (normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) {
    return 'Enter a valid email address.';
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) return 'Password is required.';
  if (password.length < 6) return 'Password must be at least 6 characters.';
  if (password.length > 128) return 'Password must be 128 characters or fewer.';
  return null;
}

export function validateFullName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Full name is required.';
  if (trimmed.length < 2) return 'Full name must be at least 2 characters.';
  if (trimmed.length > 100) return 'Full name must be 100 characters or fewer.';
  return null;
}

export function validateMessageContent(content: string): string | null {
  const trimmed = content.trim();
  if (!trimmed) return 'Please enter a message before sending.';
  if (trimmed.length > appConfig.maxMessageLength) {
    return `Message must be ${appConfig.maxMessageLength} characters or fewer.`;
  }
  return null;
}

export function validateConversationTitle(title: string): string | null {
  const trimmed = title.trim();
  if (!trimmed) return 'Conversation title cannot be empty.';
  if (trimmed.length > appConfig.maxTitleLength) {
    return `Title must be ${appConfig.maxTitleLength} characters or fewer.`;
  }
  return null;
}

export function validateLoginForm(values: {
  email: string;
  password: string;
}): ValidationResult<'email' | 'password'> {
  const errors: FieldErrors<'email' | 'password'> = {};
  const emailError = validateEmail(values.email);
  const passwordError = validatePassword(values.password);
  if (emailError) errors.email = emailError;
  if (passwordError) errors.password = passwordError;
  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * Validates student registration using essential fields only (PRD §3.1).
 * Intentionally excludes college, course, department, semester, year, and role.
 */
export function validateRegistrationForm(values: {
  fullName: string;
  email: string;
  password: string;
}): ValidationResult<'fullName' | 'email' | 'password'> {
  const errors: FieldErrors<'fullName' | 'email' | 'password'> = {};
  const nameError = validateFullName(values.fullName);
  const emailError = validateEmail(values.email);
  const passwordError = validatePassword(values.password);
  if (nameError) errors.fullName = nameError;
  if (emailError) errors.email = emailError;
  if (passwordError) errors.password = passwordError;
  return { valid: Object.keys(errors).length === 0, errors };
}
