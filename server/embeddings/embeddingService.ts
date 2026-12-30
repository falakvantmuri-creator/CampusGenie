import { AiOrchestrationError, mapProviderError } from '../ai/errors';
import {
  DEFAULT_EMBEDDING_DIMENSIONS,
  DEFAULT_EMBEDDING_MODEL,
  readServerEnv,
  type ServerEnvConfig,
} from '../config/env';
import { getGeminiEmbeddingAdapter } from './geminiEmbeddingAdapter';
import { prepareEmbeddingBatch, prepareEmbeddingText } from './textPreparer';
import type { EmbeddingClientAdapter, EmbeddingTaskType } from './types';
import { validateEmbeddingBatch } from './vectorValidator';

const EMBEDDING_BATCH_LIMIT = 25;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface EmbeddingService {
  readonly model: string;
  readonly dimensions: number;
  embedQuery(text: string): Promise<number[]>;
  embedDocuments(
    texts: string[],
    options?: { title?: string },
  ): Promise<number[][]>;
}

export interface CreateEmbeddingServiceOptions {
  adapter?: EmbeddingClientAdapter;
  config?: ServerEnvConfig;
}

/**
 * Coordinates text preparation, batched Gemini embedding calls with bounded retries
 * and timeouts, and strict vector dimension validation.
 */
export function createEmbeddingService(
  options: CreateEmbeddingServiceOptions = {},
): EmbeddingService {
  const config = options.config ?? readServerEnv();
  const adapter = options.adapter ?? getGeminiEmbeddingAdapter();
  const model = config.embeddingModel ?? DEFAULT_EMBEDDING_MODEL;
  const dimensions = config.embeddingDimensions ?? DEFAULT_EMBEDDING_DIMENSIONS;
  const maxRetries = Math.min(Math.max(config.aiMaxRetries ?? 1, 0), 2);
  const timeoutMs = config.geminiTimeoutMs ?? 20000;

  async function runBatchWithRetry(
    texts: string[],
    taskType: EmbeddingTaskType,
    title?: string,
  ): Promise<number[][]> {
    let attempt = 0;

    while (true) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const result = await adapter.embedTexts({
          model,
          texts,
          taskType,
          dimensions,
          title,
          signal: controller.signal,
        });
        clearTimeout(timer);

        return validateEmbeddingBatch(result.vectors, texts.length, dimensions);
      } catch (err: unknown) {
        clearTimeout(timer);
        const mapped =
          err instanceof AiOrchestrationError ? err : mapProviderError(err);

        if (!mapped.retryable || attempt >= maxRetries) {
          throw mapped;
        }
        attempt += 1;
        await sleep(200 * attempt);
      }
    }
  }

  return {
    model,
    dimensions,

    async embedQuery(text: string): Promise<number[]> {
      const prepared = prepareEmbeddingText(text, { label: 'Query' });
      const vectors = await runBatchWithRetry([prepared], 'RETRIEVAL_QUERY');
      return vectors[0];
    },

    async embedDocuments(
      texts: string[],
      embedOpts?: { title?: string },
    ): Promise<number[][]> {
      const prepared = prepareEmbeddingBatch(texts);
      const allVectors: number[][] = [];

      for (let i = 0; i < prepared.length; i += EMBEDDING_BATCH_LIMIT) {
        const slice = prepared.slice(i, i + EMBEDDING_BATCH_LIMIT);
        const batchVectors = await runBatchWithRetry(
          slice,
          'RETRIEVAL_DOCUMENT',
          embedOpts?.title,
        );
        allVectors.push(...batchVectors);
      }

      return allVectors;
    },
  };
}
