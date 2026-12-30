import { GoogleGenAI } from '@google/genai';
import { getGeminiApiKey } from '../config/env';
import { AiOrchestrationError, mapProviderError } from './errors';
import type {
  GeminiClientAdapter,
  GeminiGenerateParams,
  GeminiGenerateResult,
} from './types';

let cachedClient: { apiKey: string; client: GoogleGenAI } | null = null;
let activeAdapter: GeminiClientAdapter | null = null;

function getSharedClient(apiKey: string): GoogleGenAI {
  if (cachedClient && cachedClient.apiKey === apiKey) {
    return cachedClient.client;
  }

  const client = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  cachedClient = { apiKey, client };
  return client;
}

const FALLBACK_TEXT_MODEL = 'gemini-3.5-flash-lite';
const RATE_LIMIT_COOLDOWN_MS = 10 * 60 * 1000;
const modelCooldownUntil = new Map<string, number>();

function pickActiveModel(requestedModel: string): string {
  const until = modelCooldownUntil.get(requestedModel);
  if (until && until > Date.now() && requestedModel !== FALLBACK_TEXT_MODEL) {
    return FALLBACK_TEXT_MODEL;
  }
  return requestedModel;
}

/**
 * Production Gemini adapter using the modern `@google/genai` Interactions API
 * (`ai.interactions.create`) with `store: false` for multi-user stateless calls.
 * Note: Deprecated sampling fields (temperature, top_p, top_k) are intentionally omitted.
 */
export function createGeminiClientAdapter(): GeminiClientAdapter {
  return {
    async generateText(params: GeminiGenerateParams): Promise<GeminiGenerateResult> {
      const apiKey = getGeminiApiKey();
      if (!apiKey) {
        throw new AiOrchestrationError(
          'GEMINI_NOT_CONFIGURED',
          'Gemini API key is not configured on the server. Please configure GEMINI_API_KEY in Settings > Secrets.',
          { status: 503, retryable: false },
        );
      }

      const ai = getSharedClient(apiKey);
      const primaryModel = pickActiveModel(params.model);
      try {
        const interaction = await ai.interactions.create(
          {
            model: primaryModel,
            input: params.input,
            system_instruction: params.systemInstruction,
            store: false,
          },
          params.signal ? { signal: params.signal } : undefined,
        );

        return {
          text: interaction.output_text,
          model: primaryModel,
        };
      } catch (err: unknown) {
        const mapped = mapProviderError(err);
        if (
          primaryModel !== FALLBACK_TEXT_MODEL &&
          (mapped.code === 'GEMINI_QUOTA_EXCEEDED' || mapped.code === 'GEMINI_TIMEOUT')
        ) {
          modelCooldownUntil.set(primaryModel, Date.now() + RATE_LIMIT_COOLDOWN_MS);
          try {
            const fallback = await ai.interactions.create(
              {
                model: FALLBACK_TEXT_MODEL,
                input: params.input,
                system_instruction: params.systemInstruction,
                store: false,
              },
              params.signal ? { signal: params.signal } : undefined,
            );
            return {
              text: fallback.output_text,
              model: FALLBACK_TEXT_MODEL,
            };
          } catch (fallbackErr: unknown) {
            throw mapProviderError(fallbackErr);
          }
        }
        throw mapped;
      }
    },
  };
}

export function getGeminiAdapter(): GeminiClientAdapter {
  if (!activeAdapter) {
    activeAdapter = createGeminiClientAdapter();
  }
  return activeAdapter;
}

export function setGeminiAdapter(adapter: GeminiClientAdapter): void {
  activeAdapter = adapter;
}

export function resetGeminiAdapter(): void {
  activeAdapter = null;
}
