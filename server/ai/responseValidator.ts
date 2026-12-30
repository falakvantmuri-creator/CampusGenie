import { AiOrchestrationError } from './errors';
import { detectLanguage } from './language';
import type { AiIntent, AiOrchestratedResponse } from './types';

/**
 * Strips accidental student-facing citation or page markers per PRD FR-10
 * and TECHNICAL_SPECIFICATIONS.md §8.5.
 */
function removeCitationMarkers(text: string): string {
  return text
    .replace(/\s*\[(?:page|p\.?|source|citation|ref)[^\]]*\]/gi, '')
    .replace(/\s*\((?:page|p\.?|source|citation)\s+[^)]*\)/gi, '')
    .replace(/\s*\[\d+(?:\s*,\s*\d+)*\](?=[.,;:!?)]|\s|$)/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

export function validateAiResponse(
  rawText: string | undefined,
  intent: AiIntent,
  maxOutputChars: number,
): AiOrchestratedResponse {
  if (typeof rawText !== 'string') {
    throw new AiOrchestrationError(
      'INVALID_AI_RESPONSE',
      'The AI assistant returned an empty response. Please try again.',
      { status: 502, retryable: true },
    );
  }

  const cleaned = removeCitationMarkers(rawText.replace(/\u0000/g, ''));
  if (!cleaned) {
    throw new AiOrchestrationError(
      'INVALID_AI_RESPONSE',
      'The AI assistant returned an empty response. Please try again.',
      { status: 502, retryable: true },
    );
  }

  const bounded =
    cleaned.length > maxOutputChars
      ? `${cleaned.slice(0, maxOutputChars).trimEnd()}...`
      : cleaned;

  return {
    content: bounded,
    messageType: intent,
    language: detectLanguage(bounded),
  };
}
