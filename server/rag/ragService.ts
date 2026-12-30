import {
  analyzeLanguage,
  getRagFallbackMessage,
  orchestrateChatCompletion,
  resolveEffectiveLanguage,
  resolvePreferredLanguage,
  type GeminiClientAdapter,
} from '../ai';
import { readServerEnv, type ServerEnvConfig } from '../config/env';
import { prepareRagContext } from './contextPreparer';
import { getRagRetrievalAdapter } from './mockRetrievalAdapter';
import { buildRagSystemInstruction } from './promptBuilder';
import { processRagQuery } from './queryProcessor';
import { validateRagResponse } from './responseValidator';
import type {
  RagAnswerResponse,
  RagQueryInput,
  RagRetrievalAdapter,
} from './types';

export interface AnswerCollegeQuestionOptions {
  retrievalAdapter?: RagRetrievalAdapter;
  geminiAdapter?: GeminiClientAdapter;
  config?: ServerEnvConfig;
}

/**
 * Coordinates the full modular RAG pipeline:
 * language resolution -> query processing -> college-scoped retrieval -> context prep
 * -> attribution -> localized safe fallback OR grounded multilingual Gemini generation.
 */
export async function answerCollegeQuestion(
  input: RagQueryInput,
  options: AnswerCollegeQuestionOptions = {},
): Promise<RagAnswerResponse> {
  const config = options.config ?? readServerEnv();
  const retrievalAdapter = options.retrievalAdapter ?? getRagRetrievalAdapter();

  const preferredLanguage = resolvePreferredLanguage(input.preferredLanguage);
  const analysis = analyzeLanguage(input.question ?? '');
  const effectiveLanguage = resolveEffectiveLanguage(
    input.question ?? '',
    preferredLanguage,
  );

  const processed = processRagQuery(input, {
    maxInputLength: config.aiMaxInputLength,
    defaultTopK: config.ragTopK,
    defaultMinScore: config.ragMinScore,
  });

  if (!processed) {
    return {
      found: false,
      content: getRagFallbackMessage('no_college', effectiveLanguage),
      messageType: 'rag',
      language: effectiveLanguage,
      hasEvidence: false,
      sourceCount: 0,
      attribution: [],
    };
  }

  const retrievedChunks = await retrievalAdapter.retrieve(processed);
  const preparedContext = prepareRagContext(
    retrievedChunks,
    config.ragMaxContextChars,
  );

  // Never ask Gemini to guess college-specific facts when retrieval returns no evidence.
  if (!preparedContext.hasEvidence) {
    return {
      found: false,
      content: getRagFallbackMessage('no_evidence', effectiveLanguage),
      messageType: 'rag',
      language: effectiveLanguage,
      hasEvidence: false,
      sourceCount: 0,
      attribution: [],
    };
  }

  const systemInstruction = buildRagSystemInstruction(preparedContext, {
    targetLanguage: effectiveLanguage,
    isMixedLanguage: analysis.isMixedLanguage,
  });

  const generated = await orchestrateChatCompletion(
    {
      prompt: processed.rawQuery,
      recentMessages: input.recentMessages,
      preferredLanguage: effectiveLanguage,
    },
    {
      adapter: options.geminiAdapter,
      config,
      ragContext: {
        hasEvidence: true,
        contextBlock: preparedContext.contextBlock,
        systemInstructionOverride: systemInstruction,
      },
    },
  );

  return validateRagResponse(
    generated.content,
    config.aiMaxOutputChars,
    preparedContext.sources,
  );
}
