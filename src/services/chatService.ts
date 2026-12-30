import { API_ENDPOINTS, httpClient } from '@/src/api';
import { appConfig } from '@/src/config/app.config';
import { DEMO_USER_ID } from '@/src/repositories';
import type {
  ChatMessage,
  Conversation,
  EntityId,
  MessageType,
} from '@/src/types';
import {
  AppError,
  detectClientLanguage,
  isSupportedLanguage,
  normalizeError,
  normalizeLanguageCode,
  validateMessageContent,
} from '@/src/utils';
import { conversationService, knowledgeService } from './studentServices';

export interface ChatCompletionRequest {
  conversationId: EntityId;
  userId: EntityId;
  prompt: string;
  recentMessages: ChatMessage[];
  preferredLanguage?: string;
  authToken?: string;
}

export interface RagAttributionMetadata {
  documentId: EntityId;
  documentTitle: string;
  category: string;
  chunkId: string;
  collegeId: EntityId;
  score: number;
  version: string | number;
  page?: number;
  section?: string;
}

export interface ChatCompletionResponse {
  content: string;
  messageType: MessageType;
  language?: string;
  found?: boolean;
  hasEvidence?: boolean;
  sourceCount?: number;
  attribution?: RagAttributionMetadata[];
}

/**
 * Clean backend AI integration boundary.
 * Swap this adapter for the Express + Gemini API route in later backend stages
 * without changing UI components or conversation state logic.
 */
export interface ChatCompletionAdapter {
  generateReply(request: ChatCompletionRequest): Promise<ChatCompletionResponse>;
}

function classifyMessageType(prompt: string): MessageType {
  const lower = prompt.toLowerCase();
  if (lower.includes('plan') || lower.includes('timetable') || lower.includes('study schedule')) {
    return 'study-plan';
  }
  if (lower.includes('event') || lower.includes('symposium') || lower.includes('rehearsal')) {
    return 'event';
  }
  if (
    lower.includes('college') ||
    lower.includes('handbook') ||
    lower.includes('id card') ||
    lower.includes('library') ||
    lower.includes('document') ||
    lower.includes('exam rule') ||
    lower.includes('official')
  ) {
    return 'rag';
  }
  return 'general';
}

export function createMockChatAdapter(): ChatCompletionAdapter {
  return {
    async generateReply(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
      const lower = request.prompt.toLowerCase();
      const messageType = classifyMessageType(request.prompt);

      if (lower.includes('object-oriented') || lower.includes('oop')) {
        return {
          content:
            'Object-oriented programming (OOP) is a way of writing software by organising code into objects. Each object combines data (properties) and actions (methods). Four common principles are encapsulation, inheritance, polymorphism and abstraction. Think of a Student object: it can store a name and roll number, and have actions such as attendClass().',
          messageType: 'general',
          language: 'en',
        };
      }

      if (lower.includes('dbms') || lower.includes('database')) {
        return {
          content:
            'A DBMS (Database Management System) is software used to store, organise and retrieve data. Key topics to revise include data models, keys, relationships, SQL, normalisation, transactions and ACID properties. Start with relational concepts, then practise SQL queries.',
          messageType: 'general',
          language: 'en',
        };
      }

      if (messageType === 'study-plan') {
        return {
          content:
            'Here is a simple 7-day approach: Day 1 — list topics and identify weak areas; Days 2–4 — revise two topics daily and make concise notes; Day 5 — solve practice questions; Day 6 — attempt a timed mock test; Day 7 — review mistakes and revise key formulas. Add short breaks and adjust the workload to your syllabus.',
          messageType: 'study-plan',
          language: 'en',
        };
      }

      if (messageType === 'event') {
        return {
          content:
            'I can help you browse upcoming trusted college events from the Events section. Filter by category or date range to avoid missing campus activities.',
          messageType: 'event',
          language: 'en',
        };
      }

      if (messageType === 'rag') {
        const rag = await knowledgeService.askCollegeKnowledge(request.prompt, {
          userId: request.userId,
        });
        return {
          content: rag.answerText,
          messageType: 'rag',
          language: 'en',
        };
      }

      return {
        content:
          'That is a good question. I can help break it into smaller steps, explain key concepts and suggest a way to practise. Live AI responses and college document answers will connect through the backend service in later stages. What part would you like to explore first?',
        messageType: 'general',
        language: 'en',
      };
    },
  };
}

export function createApiChatAdapter(): ChatCompletionAdapter {
  return {
    async generateReply(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
      return httpClient.post<ChatCompletionResponse>(
        API_ENDPOINTS.assistantAsk,
        {
          conversationId: request.conversationId,
          prompt: request.prompt,
          preferredLanguage: request.preferredLanguage,
          recentMessages: request.recentMessages.map((msg) => ({
            sender: msg.sender,
            content: msg.content,
          })),
        },
        {
          timeoutMs: 25000,
          ...(request.authToken?.trim()
            ? { headers: { Authorization: `Bearer ${request.authToken.trim()}` } }
            : {}),
        },
      );
    },
  };
}

let activeChatAdapter: ChatCompletionAdapter | null = null;

export function getChatAdapter(): ChatCompletionAdapter {
  if (!activeChatAdapter) {
    activeChatAdapter =
      appConfig.chatAdapterMode === 'api' || appConfig.dataSourceMode === 'api'
        ? createApiChatAdapter()
        : createMockChatAdapter();
  }
  return activeChatAdapter;
}

export function setChatAdapter(adapter: ChatCompletionAdapter): void {
  activeChatAdapter = adapter;
}

export function resetChatAdapter(): void {
  activeChatAdapter = null;
}

export class ChatSendError extends AppError {
  readonly conversationId: EntityId;

  constructor(
    message: string,
    conversationId: EntityId,
    options: {
      category?: AppError['category'];
      status?: number;
      retryable?: boolean;
    } = {},
  ) {
    super(message, options);
    this.name = 'ChatSendError';
    this.conversationId = conversationId;
  }
}

function buildThreadTitle(prompt: string): string {
  const cleaned = prompt.trim().replace(/\s+/g, ' ');
  return cleaned.length > 48 ? `${cleaned.slice(0, 45)}...` : cleaned;
}

export interface SendChatMessageResult {
  conversation: Conversation;
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
  hasEvidence?: boolean;
  sourceCount?: number;
  attribution?: RagAttributionMetadata[];
}

/**
 * Modular conversation lifecycle & message orchestration service.
 * Keeps UI components decoupled from repositories and AI adapter boundaries.
 */
export const chatService = {
  async listConversations(
    userId: EntityId = DEMO_USER_ID,
    options?: { search?: string; authToken?: string },
  ): Promise<Conversation[]> {
    return conversationService.listThreads(userId, options);
  },

  async getConversation(
    conversationId: EntityId,
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<Conversation | null> {
    return conversationService.getThread(conversationId, userId, options);
  },

  async createConversation(
    title = 'New conversation',
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<Conversation> {
    return conversationService.createThread(title, userId, options);
  },

  async renameConversation(
    conversationId: EntityId,
    title: string,
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<Conversation> {
    const updated = await conversationService.renameThread(
      conversationId,
      title,
      userId,
      options,
    );
    if (!updated) {
      throw new AppError('Conversation not found.', {
        category: 'not_found',
        status: 404,
      });
    }
    return updated;
  },

  async deleteConversation(
    conversationId: EntityId,
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<boolean> {
    return conversationService.deleteThread(conversationId, userId, options);
  },

  async loadMessages(
    conversationId: EntityId,
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<ChatMessage[]> {
    return conversationService.listMessages(conversationId, userId, options);
  },

  async sendMessage(params: {
    conversationId: EntityId | null;
    prompt: string;
    userId?: EntityId;
    preferredLanguage?: string;
    authToken?: string;
  }): Promise<SendChatMessageResult> {
    const userId = params.userId ?? DEMO_USER_ID;
    const validationError = validateMessageContent(params.prompt);
    if (validationError) {
      throw new AppError(validationError, { category: 'validation', status: 400 });
    }

    if (
      params.preferredLanguage !== undefined &&
      params.preferredLanguage !== '' &&
      !isSupportedLanguage(params.preferredLanguage)
    ) {
      throw new AppError(
        `Language "${params.preferredLanguage}" is not currently supported. Choose English, Hindi, or Kannada.`,
        { category: 'validation', status: 400 },
      );
    }

    const serviceOptions = params.authToken
      ? { authToken: params.authToken }
      : undefined;
    const trimmedPrompt = params.prompt.trim();
    const detectedInputLanguage = detectClientLanguage(trimmedPrompt);
    const effectivePreferredLanguage =
      detectedInputLanguage !== 'en'
        ? detectedInputLanguage
        : normalizeLanguageCode(params.preferredLanguage);

    let conversation = params.conversationId
      ? await conversationService.getThread(
          params.conversationId,
          userId,
          serviceOptions,
        )
      : null;

    if (!conversation) {
      conversation = await conversationService.createThread(
        buildThreadTitle(trimmedPrompt),
        userId,
        serviceOptions,
      );
    }

    const priorMessages = await conversationService.listMessages(
      conversation.id,
      userId,
      serviceOptions,
    );

    const userMessage = await conversationService.appendMessage(
      {
        conversationId: conversation.id,
        userId,
        sender: 'user',
        content: trimmedPrompt,
        messageType: 'general',
        language: detectedInputLanguage,
        status: 'completed',
      },
      serviceOptions,
    );

    try {
      const reply = await getChatAdapter().generateReply({
        conversationId: conversation.id,
        userId,
        prompt: trimmedPrompt,
        recentMessages: priorMessages.slice(-6),
        preferredLanguage: effectivePreferredLanguage,
        ...(params.authToken ? { authToken: params.authToken } : {}),
      });

      const assistantMessage = await conversationService.appendMessage(
        {
          conversationId: conversation.id,
          userId,
          sender: 'assistant',
          content: reply.content,
          messageType: reply.messageType,
          language: reply.language,
          status: 'completed',
        },
        serviceOptions,
      );

      return {
        conversation: {
          ...conversation,
          updatedAt: assistantMessage.createdAt,
        },
        userMessage,
        assistantMessage,
        ...(reply.hasEvidence !== undefined ? { hasEvidence: reply.hasEvidence } : {}),
        ...(reply.sourceCount !== undefined ? { sourceCount: reply.sourceCount } : {}),
        ...(reply.attribution ? { attribution: reply.attribution } : {}),
      };
    } catch (err: unknown) {
      // Preserve the student's message even when AI generation fails (WORKFLOW.md §11).
      const normalized = normalizeError(err);
      throw new ChatSendError(normalized.message, conversation.id, {
        category: normalized.category,
        status: normalized.status,
        retryable: true,
      });
    }
  },
};
