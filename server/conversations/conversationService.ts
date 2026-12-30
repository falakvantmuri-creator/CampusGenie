import { AiOrchestrationError } from '../ai/errors';
import type { AuthenticatedStudentContext } from '../profile/types';
import type { ChatMessage, Conversation } from '@/src/types';
import type {
  ConversationStore,
  ConversationWithMessages,
  MessageStore,
} from './types';
import {
  CONVERSATION_LIST_MAX_LIMIT,
  MESSAGE_LIST_MAX_LIMIT,
  parseAppendMessageInput,
  parseCreateConversationInput,
  parseListQueryLimit,
  parseUpdateConversationInput,
  validateConversationId,
} from './validator';

export interface ConversationServiceDependencies {
  conversationStore: ConversationStore;
  messageStore: MessageStore;
}

function assertStudentContext(auth: AuthenticatedStudentContext): string {
  if (!auth?.userId || auth.role !== 'student') {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Authenticated student context is required.',
      { status: 401 },
    );
  }
  return auth.userId;
}

export async function listStudentConversations(
  auth: AuthenticatedStudentContext,
  query: { search?: unknown; includeArchived?: unknown; limit?: unknown },
  deps: ConversationServiceDependencies,
): Promise<Conversation[]> {
  const userId = assertStudentContext(auth);
  const search = typeof query.search === 'string' ? query.search.trim() : undefined;
  const includeArchived = query.includeArchived === 'true';
  const limit = parseListQueryLimit(query.limit, 50, CONVERSATION_LIST_MAX_LIMIT);

  return deps.conversationStore.listByUserId(userId, {
    search,
    includeArchived,
    limit,
  });
}

export async function createStudentConversation(
  auth: AuthenticatedStudentContext,
  body: unknown,
  deps: ConversationServiceDependencies,
): Promise<Conversation> {
  const userId = assertStudentContext(auth);
  const input = parseCreateConversationInput(body);
  return deps.conversationStore.create(userId, input.title);
}

export async function getStudentConversation(
  auth: AuthenticatedStudentContext,
  rawConversationId: unknown,
  deps: ConversationServiceDependencies,
): Promise<ConversationWithMessages> {
  const userId = assertStudentContext(auth);
  const conversationId = validateConversationId(rawConversationId);
  const conversation = await deps.conversationStore.getById(
    conversationId,
    userId,
  );
  if (!conversation) {
    // Always return 404 so cross-student probes cannot enumerate conversation IDs.
    throw new AiOrchestrationError('NOT_FOUND', 'Conversation not found.', {
      status: 404,
    });
  }
  const messages = await deps.messageStore.listByConversation(
    conversation.id,
    userId,
  );
  return { conversation, messages };
}

export async function updateStudentConversation(
  auth: AuthenticatedStudentContext,
  rawConversationId: unknown,
  body: unknown,
  deps: ConversationServiceDependencies,
): Promise<Conversation> {
  const userId = assertStudentContext(auth);
  const conversationId = validateConversationId(rawConversationId);
  const patch = parseUpdateConversationInput(body);
  const updated = await deps.conversationStore.update(
    conversationId,
    userId,
    patch,
  );
  if (!updated) {
    throw new AiOrchestrationError('NOT_FOUND', 'Conversation not found.', {
      status: 404,
    });
  }
  return updated;
}

export async function deleteStudentConversation(
  auth: AuthenticatedStudentContext,
  rawConversationId: unknown,
  deps: ConversationServiceDependencies,
): Promise<{ deleted: true; id: string }> {
  const userId = assertStudentContext(auth);
  const conversationId = validateConversationId(rawConversationId);
  const deleted = await deps.conversationStore.softDelete(
    conversationId,
    userId,
  );
  if (!deleted) {
    throw new AiOrchestrationError('NOT_FOUND', 'Conversation not found.', {
      status: 404,
    });
  }
  return { deleted: true, id: conversationId };
}

export async function listStudentConversationMessages(
  auth: AuthenticatedStudentContext,
  rawConversationId: unknown,
  query: { limit?: unknown },
  deps: ConversationServiceDependencies,
): Promise<ChatMessage[]> {
  const userId = assertStudentContext(auth);
  const conversationId = validateConversationId(rawConversationId);
  const limit = parseListQueryLimit(query.limit, 100, MESSAGE_LIST_MAX_LIMIT);

  const conversation = await deps.conversationStore.getById(
    conversationId,
    userId,
  );
  if (!conversation) {
    throw new AiOrchestrationError('NOT_FOUND', 'Conversation not found.', {
      status: 404,
    });
  }

  return deps.messageStore.listByConversation(conversationId, userId, { limit });
}

export async function appendStudentConversationMessage(
  auth: AuthenticatedStudentContext,
  rawConversationId: unknown,
  body: unknown,
  deps: ConversationServiceDependencies,
): Promise<ChatMessage> {
  const userId = assertStudentContext(auth);
  const conversationId = validateConversationId(rawConversationId);
  const input = parseAppendMessageInput(body);

  const conversation = await deps.conversationStore.getById(
    conversationId,
    userId,
  );
  if (!conversation) {
    throw new AiOrchestrationError('NOT_FOUND', 'Conversation not found.', {
      status: 404,
    });
  }

  const saved = await deps.messageStore.append({
    conversationId: conversation.id,
    userId,
    sender: input.sender,
    content: input.content,
    messageType: input.messageType,
    language: input.language,
    status: input.status,
  });

  await deps.conversationStore.update(conversation.id, userId, {
    updatedAt: saved.createdAt,
  });

  return saved;
}
