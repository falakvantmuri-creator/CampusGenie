import { GoogleGenAI } from '@google/genai';
import { AiOrchestrationError, mapProviderError } from '../ai/errors';
import { getGeminiApiKey } from '../config/env';
import type {
  EmbeddingBatchRequest,
  EmbeddingBatchResult,
  EmbeddingClientAdapter,
} from './types';

let cachedEmbeddingClient: { apiKey: string; client: GoogleGenAI } | null = null;
let activeEmbeddingAdapter: EmbeddingClientAdapter | null = null;

function getSharedEmbeddingClient(apiKey: string): GoogleGenAI {
  if (cachedEmbeddingClient && cachedEmbeddingClient.apiKey === apiKey) {
    return cachedEmbeddingClient.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  cachedEmbeddingClient = { apiKey, client };
  return client;
}

/**
 * Production Gemini embedding adapter using `@google/genai` `ai.models.embedContent`
 * with `gemini-embedding-2` and configurable output dimensions matching Pinecone.
 */
export function createGeminiEmbeddingAdapter(): EmbeddingClientAdapter {
  return {
    async embedTexts(
      request: EmbeddingBatchRequest,
    ): Promise<EmbeddingBatchResult> {
      const apiKey = getGeminiApiKey();
      if (!apiKey) {
        throw new AiOrchestrationError(
          'GEMINI_NOT_CONFIGURED',
          'Gemini API key is not configured on the server for embedding generation.',
          { status: 503, retryable: false },
        );
      }

      const ai = getSharedEmbeddingClient(apiKey);
      try {
        const response = await ai.models.embedContent({
          model: request.model,
          contents: request.texts,
          config: {
            taskType: request.taskType,
            outputDimensionality: request.dimensions,
            ...(request.taskType === 'RETRIEVAL_DOCUMENT' && request.title
              ? { title: request.title }
              : {}),
            ...(request.signal ? { abortSignal: request.signal } : {}),
          },
        });

        const vectors = (response.embeddings ?? []).map((entry) =>
          Array.isArray(entry.values) ? entry.values : [],
        );

        return {
          vectors,
          model: request.model,
          dimensions: request.dimensions,
        };
      } catch (err: unknown) {
        throw mapProviderError(err);
      }
    },
  };
}

export function getGeminiEmbeddingAdapter(): EmbeddingClientAdapter {
  if (!activeEmbeddingAdapter) {
    activeEmbeddingAdapter = createGeminiEmbeddingAdapter();
  }
  return activeEmbeddingAdapter;
}

export function setGeminiEmbeddingAdapter(adapter: EmbeddingClientAdapter): void {
  activeEmbeddingAdapter = adapter;
}

export function resetGeminiEmbeddingAdapter(): void {
  activeEmbeddingAdapter = null;
}
