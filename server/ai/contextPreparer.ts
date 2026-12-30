import type { ServerEnvConfig } from '../config/env';
import { AiOrchestrationError } from './errors';
import { analyzeLanguage, resolvePreferredLanguage } from './language';
import type { AiChatRequest, AiHistoryMessage, PreparedAiContext } from './types';

function stripControlChars(input: string): string {
  // Preserve newlines and tabs while stripping unsafe ASCII control bytes.
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

/**
 * Validates and sanitizes incoming chat requests and bounded conversation context.
 */
export function prepareAiContext(
  rawBody: unknown,
  config: Pick<
    ServerEnvConfig,
    'aiMaxInputLength' | 'aiMaxContextMessages' | 'aiMaxContextChars'
  >,
): PreparedAiContext {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Request body must be a JSON object.',
      { status: 400 },
    );
  }

  const body = rawBody as Partial<AiChatRequest>;
  if (typeof body.prompt !== 'string') {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Please enter a message before sending.',
      { status: 400 },
    );
  }

  const prompt = stripControlChars(body.prompt).trim();
  if (!prompt) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Please enter a message before sending.',
      { status: 400 },
    );
  }

  if (prompt.length > config.aiMaxInputLength) {
    throw new AiOrchestrationError(
      'PAYLOAD_TOO_LARGE',
      `Messages must be ${config.aiMaxInputLength} characters or fewer.`,
      { status: 400 },
    );
  }

  let conversationId: string | undefined;
  if (body.conversationId !== undefined) {
    if (typeof body.conversationId !== 'string' || body.conversationId.trim().length > 128) {
      throw new AiOrchestrationError(
        'INVALID_REQUEST',
        'Invalid conversation reference.',
        { status: 400 },
      );
    }
    conversationId = body.conversationId.trim() || undefined;
  }

  const recentMessages: AiHistoryMessage[] = [];
  if (body.recentMessages !== undefined) {
    if (!Array.isArray(body.recentMessages)) {
      throw new AiOrchestrationError(
        'INVALID_REQUEST',
        'Conversation context must be an array.',
        { status: 400 },
      );
    }

    const bounded = body.recentMessages.slice(-config.aiMaxContextMessages);
    let remainingChars = config.aiMaxContextChars;

    for (let i = bounded.length - 1; i >= 0; i -= 1) {
      const entry = bounded[i] as Partial<AiHistoryMessage> | null;
      if (!entry || typeof entry !== 'object') continue;
      if (entry.sender !== 'user' && entry.sender !== 'assistant') continue;
      if (typeof entry.content !== 'string') continue;

      const cleaned = stripControlChars(entry.content).trim();
      if (!cleaned) continue;

      const maxPerMessage = Math.min(cleaned.length, 1500, remainingChars);
      if (maxPerMessage <= 0) break;

      const truncated = cleaned.slice(0, maxPerMessage);
      remainingChars -= truncated.length;
      recentMessages.unshift({
        sender: entry.sender,
        content: truncated,
      });
    }
  }

  const preferredLanguage = resolvePreferredLanguage(body.preferredLanguage);
  const analysis = analyzeLanguage(prompt);

  return {
    conversationId,
    prompt,
    recentMessages,
    preferredLanguage,
    detectedLanguage: analysis.detectedLanguage,
    isMixedLanguage: analysis.isMixedLanguage,
  };
}
