import type { SupportedLanguageCode } from './language';

export type AiIntent = 'general' | 'rag' | 'study-plan' | 'event';

export type AiErrorCode =
  | 'INVALID_REQUEST'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'PAYLOAD_TOO_LARGE'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'SERVICE_UNAVAILABLE'
  | 'GEMINI_NOT_CONFIGURED'
  | 'GEMINI_AUTH_ERROR'
  | 'GEMINI_MODEL_NOT_FOUND'
  | 'GEMINI_QUOTA_EXCEEDED'
  | 'GEMINI_TIMEOUT'
  | 'GEMINI_UPSTREAM_ERROR'
  | 'INVALID_AI_RESPONSE';

export interface AiHistoryMessage {
  sender: 'user' | 'assistant';
  content: string;
}

export interface AiChatRequest {
  conversationId?: string;
  prompt: string;
  recentMessages?: AiHistoryMessage[];
  preferredLanguage?: string;
}

export interface PreparedAiContext {
  conversationId?: string;
  prompt: string;
  recentMessages: AiHistoryMessage[];
  preferredLanguage?: SupportedLanguageCode;
  detectedLanguage?: SupportedLanguageCode;
  isMixedLanguage?: boolean;
}

export interface BuiltAiPrompt {
  intent: AiIntent;
  systemInstruction: string;
  input: string;
  hasRetrievalEvidence: boolean;
  targetLanguage: SupportedLanguageCode;
}

export interface GeminiGenerateParams {
  model: string;
  systemInstruction: string;
  input: string;
  signal?: AbortSignal;
}

export interface GeminiGenerateResult {
  text: string | undefined;
  model: string;
}

/**
 * Dependency-injection boundary for Gemini communication.
 * Production uses `@google/genai` via `ai.interactions.create()`; tests inject mocks.
 */
export interface GeminiClientAdapter {
  generateText(params: GeminiGenerateParams): Promise<GeminiGenerateResult>;
}

export interface RagPromptContext {
  hasEvidence: boolean;
  contextBlock: string;
  systemInstructionOverride?: string;
}

export interface AiOrchestratedResponse {
  content: string;
  messageType: AiIntent;
  language: string;
}
