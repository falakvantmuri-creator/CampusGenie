import { AiOrchestrationError } from '../ai/errors';
import {
  MIN_READABLE_OCR_CHARS,
  type NoticeConfidence,
  type NoticeInterpretation,
  type NoticeOcrClarity,
  type StructuredNoticeFields,
} from './types';
import { inspectNoticeTextMetrics } from './textNormalizer';

export interface OcrValidationReport {
  clarity: NoticeOcrClarity;
  warnings: string[];
  readableCharCount: number;
  unreadableMarkerCount: number;
}

export function validateExtractedOcrText(options: {
  normalizedText: string;
  modelReadability?: NoticeOcrClarity;
  qualityWarnings: string[];
  qualityNote?: string;
}): OcrValidationReport {
  const metrics = inspectNoticeTextMetrics(options.normalizedText);
  const warnings = [...options.qualityWarnings];

  if (options.qualityNote) {
    warnings.push(options.qualityNote);
  }

  if (
    metrics.readableCharCount === 0 ||
    metrics.readableCharCount < MIN_READABLE_OCR_CHARS
  ) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'No readable text could be extracted from this notice image. Upload a clearer, well-lit image and try again.',
      { status: 422 },
    );
  }

  let clarity: NoticeOcrClarity = options.modelReadability ?? 'clear';
  if (metrics.unreadableMarkerCount > 0 && clarity === 'clear') {
    clarity = 'partial';
  }
  if (warnings.length > 0 && clarity === 'clear') {
    clarity = 'partial';
  }

  if (metrics.unreadableMarkerCount > 0) {
    warnings.push(
      'Some parts of the notice were blurry or illegible and are marked [UNREADABLE] instead of being guessed.',
    );
  }

  return {
    clarity,
    warnings: Array.from(new Set(warnings)),
    readableCharCount: metrics.readableCharCount,
    unreadableMarkerCount: metrics.unreadableMarkerCount,
  };
}

function tokenizeForGrounding(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9\u0900-\u097f\u0c80-\u0cff]+/)
    .filter((token) => token.length >= 2);
}

function isGroundedInText(candidate: string, sourceLower: string, sourceTokens: Set<string>): boolean {
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  if (sourceLower.includes(trimmed.toLowerCase())) return true;

  const tokens = tokenizeForGrounding(trimmed);
  if (tokens.length === 0) return false;

  const matched = tokens.filter(
    (t) => sourceTokens.has(t) || sourceLower.includes(t),
  ).length;
  return matched / tokens.length >= 0.45;
}

function cleanOptionalField(
  raw: unknown,
  maxLen: number,
  sourceLower: string,
  sourceTokens: Set<string>,
  droppedWarnings: string[],
  label: string,
): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, maxLen);
  if (!trimmed) return null;
  if (/^(not specified|n\/a|none|unknown|not mentioned)$/i.test(trimmed)) {
    return null;
  }
  if (!isGroundedInText(trimmed, sourceLower, sourceTokens)) {
    droppedWarnings.push(
      `Omitted unverified ${label} because it could not be confirmed in the extracted notice text.`,
    );
    return null;
  }
  return trimmed;
}

function cleanGroundedList(
  raw: unknown,
  maxItems: number,
  maxItemLen: number,
  sourceLower: string,
  sourceTokens: Set<string>,
  droppedWarnings: string[],
  label: string,
): string[] {
  if (!Array.isArray(raw)) return [];
  const results: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, maxItemLen);
    if (!trimmed) continue;
    if (!isGroundedInText(trimmed, sourceLower, sourceTokens)) {
      droppedWarnings.push(
        `Omitted an unverified ${label} entry not supported by the extracted notice text.`,
      );
      continue;
    }
    if (!results.includes(trimmed)) {
      results.push(trimmed);
    }
    if (results.length >= maxItems) break;
  }
  return results;
}

export function validateStructuredNoticeInterpretation(
  rawJsonText: string,
  normalizedOcrText: string,
  clarity: NoticeOcrClarity,
): NoticeInterpretation {
  const stripped = rawJsonText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(stripped) as Record<string, unknown>;
  } catch {
    throw new AiOrchestrationError(
      'INVALID_AI_RESPONSE',
      'Unable to structure the extracted notice text cleanly. Review the raw extracted text above.',
      { status: 502, retryable: true },
    );
  }

  const sourceLower = normalizedOcrText.toLowerCase();
  const sourceTokens = new Set(tokenizeForGrounding(normalizedOcrText));
  const warnings: string[] = [];

  const fields: StructuredNoticeFields = {
    title: cleanOptionalField(
      parsed.title,
      180,
      sourceLower,
      sourceTokens,
      warnings,
      'notice title',
    ),
    date: cleanOptionalField(
      parsed.date,
      120,
      sourceLower,
      sourceTokens,
      warnings,
      'notice date',
    ),
    eventInfo: cleanOptionalField(
      parsed.eventInfo,
      400,
      sourceLower,
      sourceTokens,
      warnings,
      'event information',
    ),
    venue: cleanOptionalField(
      parsed.venue,
      180,
      sourceLower,
      sourceTokens,
      warnings,
      'venue',
    ),
    deadlines: cleanGroundedList(
      parsed.deadlines,
      8,
      220,
      sourceLower,
      sourceTokens,
      warnings,
      'deadline',
    ),
    instructions: cleanGroundedList(
      parsed.instructions,
      10,
      300,
      sourceLower,
      sourceTokens,
      warnings,
      'instruction',
    ),
  };

  const rawSummary =
    typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 600) : '';
  const summary =
    rawSummary ||
    'Summary generated strictly from the readable notice text extracted above.';

  const confidence: NoticeConfidence =
    clarity === 'clear' && warnings.length === 0 ? 'grounded' : 'uncertain';

  if (confidence === 'uncertain') {
    warnings.unshift(
      'OCR readability was partial or uncertain — verify every detail against the original notice image.',
    );
  }

  return {
    summary,
    fields,
    confidence,
    warnings: Array.from(new Set(warnings)),
  };
}
