export type SupportedLanguageCode = 'en' | 'hi' | 'kn';

export interface LanguageOption {
  readonly code: SupportedLanguageCode;
  readonly label: string;
  readonly nativeLabel: string;
}

/**
 * Documented supported languages for CampusGenie (English, Hindi, Kannada).
 * Additional Indian languages require explicit validation before enabling.
 */
export const SUPPORTED_LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ' },
] as const;

export const DEFAULT_LANGUAGE_CODE: SupportedLanguageCode = 'en';

export function isSupportedLanguage(code: unknown): code is SupportedLanguageCode {
  return (
    typeof code === 'string' &&
    SUPPORTED_LANGUAGE_OPTIONS.some((opt) => opt.code === code.trim().toLowerCase())
  );
}

export function normalizeLanguageCode(code?: string | null): SupportedLanguageCode {
  if (!code) return DEFAULT_LANGUAGE_CODE;
  const lowered = code.trim().toLowerCase();
  return isSupportedLanguage(lowered) ? lowered : DEFAULT_LANGUAGE_CODE;
}

export function getLanguageLabel(code?: string | null): string {
  const normalized = normalizeLanguageCode(code);
  return (
    SUPPORTED_LANGUAGE_OPTIONS.find((opt) => opt.code === normalized)?.nativeLabel ??
    'English'
  );
}

export function detectClientLanguage(text: string): SupportedLanguageCode {
  const kannadaCount = (text.match(/[\u0C80-\u0CFF]/g) ?? []).length;
  const devanagariCount = (text.match(/[\u0900-\u097F]/g) ?? []).length;
  if (kannadaCount > 0 && kannadaCount >= devanagariCount) return 'kn';
  if (devanagariCount > 0) return 'hi';
  return 'en';
}
