import type { DocumentCategory } from '@/src/types';
import { AiOrchestrationError } from '../ai/errors';
import type { ProcessedRagQuery, RagQueryInput } from './types';

const ALLOWED_CATEGORIES: readonly DocumentCategory[] = [
  'handbook',
  'syllabus',
  'calendar',
  'exam_schedule',
  'notice',
  'circular',
  'subject_material',
];

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'do', 'does', 'for',
  'from', 'how', 'i', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'or', 'please',
  'tell', 'the', 'this', 'to', 'what', 'when', 'where', 'which', 'who', 'with',
]);

function stripControlChars(input: string): string {
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

export function inferDocumentCategory(query: string): DocumentCategory | undefined {
  const lower = query.toLowerCase();
  if (lower.includes('handbook') || lower.includes('id card') || lower.includes('rule')) {
    return 'handbook';
  }
  if (lower.includes('exam schedule') || lower.includes('exam hall') || lower.includes('timetable')) {
    return 'exam_schedule';
  }
  if (lower.includes('syllabus')) return 'syllabus';
  if (lower.includes('calendar')) return 'calendar';
  if (lower.includes('circular')) return 'circular';
  if (lower.includes('notice')) return 'notice';
  return undefined;
}

export function tokenizeRagQuery(normalized: string): string[] {
  const rawTokens = normalized
    .replace(/[^a-z0-9\u0900-\u097F\u0C80-\u0CFF\s]/gi, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  return Array.from(new Set(rawTokens));
}

export interface ProcessRagQueryDefaults {
  maxInputLength: number;
  defaultTopK: number;
  defaultMinScore: number;
}

/**
 * Validates, normalizes, and tokenizes a student knowledge query.
 * Returns null if no verified collegeId is available so the caller emits a safe fallback.
 */
export function processRagQuery(
  input: RagQueryInput,
  defaults: ProcessRagQueryDefaults,
): ProcessedRagQuery | null {
  if (typeof input.question !== 'string') {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Please enter a question about your college documents.',
      { status: 400 },
    );
  }

  const cleaned = stripControlChars(input.question).trim();
  if (!cleaned) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Please enter a question about your college documents.',
      { status: 400 },
    );
  }

  if (cleaned.length > defaults.maxInputLength) {
    throw new AiOrchestrationError(
      'PAYLOAD_TOO_LARGE',
      `Questions must be ${defaults.maxInputLength} characters or fewer.`,
      { status: 400 },
    );
  }

  const collegeId = typeof input.collegeId === 'string' ? input.collegeId.trim() : '';
  if (!collegeId) {
    return null;
  }

  if (input.category && !ALLOWED_CATEGORIES.includes(input.category)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Unsupported document category filter.',
      { status: 400 },
    );
  }

  const normalizedQuery = cleaned.toLowerCase();
  const topK = Math.min(Math.max(Math.floor(input.topK ?? defaults.defaultTopK), 1), 10);
  const minScore =
    typeof input.minScore === 'number' && Number.isFinite(input.minScore)
      ? Math.min(Math.max(input.minScore, 0), 1)
      : defaults.defaultMinScore;

  return {
    rawQuery: cleaned,
    normalizedQuery,
    tokens: tokenizeRagQuery(normalizedQuery),
    collegeId,
    category: input.category,
    topK,
    minScore,
  };
}
