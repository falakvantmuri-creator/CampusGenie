import { validateAiResponse } from '../ai/responseValidator';
import type { RagAnswerResponse, RagSourceAttribution } from './types';

/**
 * Reuses Stage 8 response validation (citation stripping, length bounding,
 * empty-response rejection, and language detection) for grounded RAG answers.
 */
export function validateRagResponse(
  rawText: string | undefined,
  maxOutputChars: number,
  attribution: RagSourceAttribution[],
): RagAnswerResponse {
  const validated = validateAiResponse(rawText, 'rag', maxOutputChars);

  return {
    found: attribution.length > 0,
    content: validated.content,
    messageType: 'rag',
    language: validated.language,
    hasEvidence: attribution.length > 0,
    sourceCount: attribution.length,
    attribution,
  };
}
