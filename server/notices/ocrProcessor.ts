import { GoogleGenAI } from '@google/genai';
import { getGeminiApiKey } from '../config/env';
import { AiOrchestrationError, mapProviderError } from '../ai/errors';
import type {
  NoticeOcrAdapter,
  NoticeOcrClarity,
  RawNoticeOcrOutput,
} from './types';

let cachedOcrClient: { apiKey: string; client: GoogleGenAI } | null = null;
let activeNoticeOcrAdapter: NoticeOcrAdapter | null = null;

function getSharedOcrClient(apiKey: string): GoogleGenAI {
  if (cachedOcrClient && cachedOcrClient.apiKey === apiKey) {
    return cachedOcrClient.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  cachedOcrClient = { apiKey, client };
  return client;
}

const OCR_SYSTEM_INSTRUCTION = `You are a strict Optical Character Recognition (OCR) transcription engine for college notices.
Rules:
1. Transcribe ONLY text that is actually visible and legible in the provided notice image.
2. Preserve line breaks, headings, dates, times, venues, instructions, and deadlines accurately.
3. If any portion is blurry, cut off, or illegible, output "[UNREADABLE]" at that spot — NEVER guess, autocomplete, or invent missing words, dates, venues, or deadlines.
4. If the image contains no readable notice text (e.g., blank, completely blurry, or non-text), return an empty string for rawText and set readability to "unclear".
5. Return ONLY valid raw JSON matching the schema.`;

const OCR_OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    rawText: {
      type: 'string',
      description:
        'Verbatim readable text transcribed from the notice image, using [UNREADABLE] for blurry segments.',
    },
    readability: {
      type: 'string',
      enum: ['clear', 'partial', 'unclear'],
      description: 'Visual legibility assessment of the notice image.',
    },
    qualityNote: {
      type: 'string',
      description:
        'Brief observation if parts of the notice are blurry, cropped, or faint.',
    },
  },
  required: ['rawText', 'readability'],
} as const;

function parseOcrPayload(rawOutput: string | undefined): RawNoticeOcrOutput {
  const trimmed = (rawOutput ?? '').trim();
  if (!trimmed) {
    return { rawText: '', readability: 'unclear' };
  }

  const strippedFence = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(strippedFence) as Record<string, unknown>;
    const rawText = typeof parsed.rawText === 'string' ? parsed.rawText : '';
    const readability: NoticeOcrClarity =
      parsed.readability === 'clear' ||
      parsed.readability === 'partial' ||
      parsed.readability === 'unclear'
        ? parsed.readability
        : 'partial';
    const qualityNote =
      typeof parsed.qualityNote === 'string' && parsed.qualityNote.trim()
        ? parsed.qualityNote.trim()
        : undefined;

    return { rawText, readability, qualityNote };
  } catch {
    // If Gemini returned plain text instead of JSON, treat it safely as partial OCR text.
    return { rawText: strippedFence, readability: 'partial' };
  }
}

/**
 * Production Notice OCR adapter backed by `@google/genai` multimodal `ai.interactions.create()`.
 * Never exposes API keys or stores uploaded images.
 */
export function createGeminiNoticeOcrAdapter(): NoticeOcrAdapter {
  return {
    async extractTextFromImage(params): Promise<RawNoticeOcrOutput> {
      const apiKey = getGeminiApiKey();
      if (!apiKey) {
        throw new AiOrchestrationError(
          'GEMINI_NOT_CONFIGURED',
          'Gemini API key is not configured on the server. Please configure GEMINI_API_KEY in Settings > Secrets.',
          { status: 503, retryable: false },
        );
      }

      const ai = getSharedOcrClient(apiKey);
      const hintLine = params.qualityHint
        ? `\nQuality context: ${params.qualityHint}`
        : '';

      try {
        const interaction = await ai.interactions.create(
          {
            model: params.model,
            system_instruction: OCR_SYSTEM_INSTRUCTION,
            input: [
              {
                type: 'image',
                mime_type: params.mimeType,
                data: params.base64Data,
              },
              {
                type: 'text',
                text: `Extract all readable text verbatim from this college notice image.${hintLine}`,
              },
            ],
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: OCR_OUTPUT_SCHEMA,
            },
            store: false,
          },
          params.signal ? { signal: params.signal } : undefined,
        );

        return parseOcrPayload(interaction.output_text);
      } catch (err: unknown) {
        throw mapProviderError(err);
      }
    },
  };
}

export function getNoticeOcrAdapter(): NoticeOcrAdapter {
  if (!activeNoticeOcrAdapter) {
    activeNoticeOcrAdapter = createGeminiNoticeOcrAdapter();
  }
  return activeNoticeOcrAdapter;
}

export function setNoticeOcrAdapter(adapter: NoticeOcrAdapter): void {
  activeNoticeOcrAdapter = adapter;
}

export function resetNoticeOcrAdapter(): void {
  activeNoticeOcrAdapter = null;
}
