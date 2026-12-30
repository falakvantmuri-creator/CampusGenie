import { readServerEnv, type ServerEnvConfig } from '../config/env';
import { prepareAiContext } from './contextPreparer';
import { AiOrchestrationError, mapProviderError } from './errors';
import { getGeminiAdapter } from './geminiClient';
import { buildAiPrompt } from './promptBuilder';
import { validateAiResponse } from './responseValidator';
import type {
  AiOrchestratedResponse,
  GeminiClientAdapter,
  RagPromptContext,
} from './types';

export interface OrchestrateOptions {
  adapter?: GeminiClientAdapter;
  config?: ServerEnvConfig;
  ragContext?: RagPromptContext;
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function callWithTimeout(
  adapter: GeminiClientAdapter,
  params: {
    model: string;
    systemInstruction: string;
    input: string;
  },
  timeoutMs: number,
) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(
        new AiOrchestrationError(
          'GEMINI_TIMEOUT',
          'The AI assistant took too long to respond. Please try again.',
          { status: 504, retryable: true },
        ),
      );
    }, timeoutMs);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  });

  try {
    return await Promise.race([
      adapter.generateText({
        ...params,
        signal: controller.signal,
      }),
      timeoutPromise,
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

/**
 * Coordinates the full CampusGenie AI pipeline:
 * validation/context -> prompt construction -> Gemini call with timeout & bounded retry -> response validation.
 */
export async function orchestrateChatCompletion(
  rawBody: unknown,
  options: OrchestrateOptions = {},
): Promise<AiOrchestratedResponse> {
  const config = options.config ?? readServerEnv();
  const adapter = options.adapter ?? getGeminiAdapter();

  const context = prepareAiContext(rawBody, config);
  const builtPrompt = buildAiPrompt(context, options.ragContext);

  let lastError: AiOrchestrationError | null = null;
  const maxAttempts = config.aiMaxRetries + 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const result = await callWithTimeout(
        adapter,
        {
          model: config.geminiModel,
          systemInstruction: builtPrompt.systemInstruction,
          input: builtPrompt.input,
        },
        config.geminiTimeoutMs,
      );

      return validateAiResponse(
        result.text,
        builtPrompt.intent,
        config.aiMaxOutputChars,
      );
    } catch (err: unknown) {
      const mapped = mapProviderError(err);
      lastError = mapped;

      if (!mapped.retryable || attempt >= maxAttempts) {
        throw mapped;
      }

      await waitMs(250 * attempt);
    }
  }

  throw (
    lastError ??
    new AiOrchestrationError(
      'GEMINI_UPSTREAM_ERROR',
      'Unable to generate a response right now. Please try again.',
      { status: 502, retryable: true },
    )
  );
}
