import { AiOrchestrationError } from './errors';

export type SupportedLanguageCode = 'en' | 'hi' | 'kn';

export interface LanguageDefinition {
  readonly code: SupportedLanguageCode;
  readonly label: string;
  readonly nativeLabel: string;
  readonly scriptName: string;
}

/**
 * Strictly the languages explicitly named in CampusGenie's project documentation
 * (INDEX.md, PRD.md, TECHNICAL_SPECIFICATIONS.md, WORKFLOW.md).
 */
export const SUPPORTED_LANGUAGES: readonly LanguageDefinition[] = [
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    scriptName: 'Latin',
  },
  {
    code: 'hi',
    label: 'Hindi',
    nativeLabel: 'हिन्दी',
    scriptName: 'Devanagari',
  },
  {
    code: 'kn',
    label: 'Kannada',
    nativeLabel: 'ಕನ್ನಡ',
    scriptName: 'Kannada',
  },
] as const;

export const DEFAULT_LANGUAGE: SupportedLanguageCode = 'en';

const SUPPORTED_CODE_SET: ReadonlySet<string> = new Set(
  SUPPORTED_LANGUAGES.map((lang) => lang.code),
);

const DEVANAGARI_RE = /[\u0900-\u097F]/g;
const KANNADA_RE = /[\u0C80-\u0CFF]/g;
const LATIN_RE = /[A-Za-z]/g;

export interface LanguageAnalysis {
  detectedLanguage: SupportedLanguageCode;
  isMixedLanguage: boolean;
  hasIndicScript: boolean;
  scriptCounts: {
    latin: number;
    devanagari: number;
    kannada: number;
  };
}

export function isSupportedLanguageCode(
  code: unknown,
): code is SupportedLanguageCode {
  return typeof code === 'string' && SUPPORTED_CODE_SET.has(code.trim().toLowerCase());
}

/**
 * Validates an explicitly requested preferred language code.
 * Throws HTTP 400 when an unsupported language code is supplied.
 */
export function resolvePreferredLanguage(
  raw: unknown,
): SupportedLanguageCode | undefined {
  if (raw === undefined || raw === null || raw === '') {
    return undefined;
  }

  if (typeof raw !== 'string') {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Language selection must be a valid language code (en, hi, or kn).',
      { status: 400 },
    );
  }

  const normalized = raw.trim().toLowerCase();
  if (!normalized) {
    return undefined;
  }

  if (!SUPPORTED_CODE_SET.has(normalized)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      `Language "${raw.trim()}" is not currently supported. Supported languages are English (en), Hindi (hi), and Kannada (kn).`,
      { status: 400 },
    );
  }

  return normalized as SupportedLanguageCode;
}

export function getLanguageDefinition(
  code: SupportedLanguageCode,
): LanguageDefinition {
  return (
    SUPPORTED_LANGUAGES.find((lang) => lang.code === code) ??
    SUPPORTED_LANGUAGES[0]
  );
}

/**
 * Analyzes Unicode script composition to detect English, Hindi, Kannada,
 * and mixed-language inputs accurately without external translation services.
 */
export function analyzeLanguage(text: string): LanguageAnalysis {
  const devanagari = (text.match(DEVANAGARI_RE) ?? []).length;
  const kannada = (text.match(KANNADA_RE) ?? []).length;
  const latin = (text.match(LATIN_RE) ?? []).length;

  const hasIndicScript = devanagari > 0 || kannada > 0;
  const activeScripts =
    (devanagari > 0 ? 1 : 0) + (kannada > 0 ? 1 : 0) + (latin > 0 ? 1 : 0);

  let detectedLanguage: SupportedLanguageCode = DEFAULT_LANGUAGE;
  if (kannada > 0 && kannada >= devanagari) {
    detectedLanguage = 'kn';
  } else if (devanagari > 0) {
    detectedLanguage = 'hi';
  } else {
    detectedLanguage = 'en';
  }

  return {
    detectedLanguage,
    isMixedLanguage: activeScripts >= 2,
    hasIndicScript,
    scriptCounts: { latin, devanagari, kannada },
  };
}

export function detectLanguage(text: string): SupportedLanguageCode {
  return analyzeLanguage(text).detectedLanguage;
}

/**
 * Resolves the response language:
 * - Explicit Indic script in the student's message takes precedence (auto-detection).
 * - Otherwise, a validated preferredLanguage is honoured.
 * - Defaults to English ('en').
 */
export function resolveEffectiveLanguage(
  text: string,
  preferredLanguage?: SupportedLanguageCode,
): SupportedLanguageCode {
  const analysis = analyzeLanguage(text);
  if (analysis.hasIndicScript) {
    return analysis.detectedLanguage;
  }
  return preferredLanguage ?? DEFAULT_LANGUAGE;
}

/**
 * Centralized Gemini multilingual prompt instruction builder.
 */
export function buildLanguageInstruction(
  targetLanguage: SupportedLanguageCode,
  options?: { isMixedLanguage?: boolean; isGroundedRag?: boolean },
): string {
  const definition = getLanguageDefinition(targetLanguage);
  const lines = [
    `Language directive: Respond in ${definition.label} (${definition.nativeLabel}, ${definition.scriptName} script).`,
    '- Preserve the original meaning and accuracy of the student query.',
    '- Render Unicode text cleanly; keep essential technical acronyms, subject codes, or proper nouns clear when appropriate.',
  ];

  if (options?.isMixedLanguage) {
    lines.push(
      `- The student used a mixed-language message. Understand the full query and answer naturally in ${definition.label}.`,
    );
  }

  if (options?.isGroundedRag) {
    lines.push(
      '- When translating or summarising facts from English college documents into another supported language, preserve the exact factual meaning (dates, timings, rules, limits). Do NOT invent, alter, or embellish translated policy details.',
    );
  }

  return lines.join('\n');
}

export const LOCALIZED_RAG_FALLBACKS: Record<
  'no_college' | 'no_evidence',
  Record<SupportedLanguageCode, string>
> = {
  no_college: {
    en: 'College-specific information is unavailable until your account is associated with a college.',
    hi: 'जब तक आपका खाता किसी कॉलेज से जुड़ा नहीं है, तब तक कॉलेज-विशिष्ट जानकारी उपलब्ध नहीं है।',
    kn: 'ನಿಮ್ಮ ಖಾತೆಯನ್ನು ಕಾಲೇಜಿನೊಂದಿಗೆ ಸಂಯೋಜಿಸುವವರೆಗೆ ಕಾಲೇಜು-ನಿರ್ದಿಷ್ಟ ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ.',
  },
  no_evidence: {
    en: 'This information was not found in the available college documents.',
    hi: 'यह जानकारी उपलब्ध कॉलेज दस्तावेज़ों में नहीं मिली।',
    kn: 'ಈ ಮಾಹಿತಿಯು ಲಭ್ಯವಿರುವ ಕಾಲೇಜು ದಾಖಲೆಗಳಲ್ಲಿ ಕಂಡುಬಂದಿಲ್ಲ.',
  },
};

export function getRagFallbackMessage(
  kind: 'no_college' | 'no_evidence',
  language: SupportedLanguageCode,
): string {
  return LOCALIZED_RAG_FALLBACKS[kind][language] ?? LOCALIZED_RAG_FALLBACKS[kind].en;
}
