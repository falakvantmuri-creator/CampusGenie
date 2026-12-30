import {
  MOCK_CONVERSATIONS,
  MOCK_MESSAGES,
} from '@/src/repositories/mockDatabaseData';
import type { ChatMessage, Conversation, EntityId } from '@/src/types';
import type { ConversationStore, MessageStore } from './types';

function makeServerId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * In-memory MongoDB-ready mock stores for `conversations` and `messages`.
 * Every query strictly filters by `userId` to mirror production multi-tenant isolation.
 */
export function createMockConversationStores(options?: {
  conversations?: Conversation[];
  messages?: ChatMessage[];
}): {
  conversationStore: ConversationStore;
  messageStore: MessageStore;
} {
  let conversations: Conversation[] = (
    options?.conversations ?? MOCK_CONVERSATIONS
  ).map((c) => ({ ...c }));
  let messages: ChatMessage[] = (options?.messages ?? MOCK_MESSAGES).map(
    (m) => ({ ...m }),
  );

  const conversationStore: ConversationStore = {
    async listByUserId(userId: EntityId, queryOptions = {}) {
      const normalizedSearch = queryOptions.search?.trim().toLowerCase() ?? '';
      const includeArchived = Boolean(queryOptions.includeArchived);
      const limit = queryOptions.limit ?? 50;

      return conversations
        .filter((conv) => {
          if (conv.userId !== userId) return false;
          if (conv.status === 'deleted') return false;
          if (!includeArchived && conv.status === 'archived') return false;
          if (
            normalizedSearch &&
            !conv.title.toLowerCase().includes(normalizedSearch)
          ) {
            return false;
          }
          return true;
        })
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, limit)
        .map((c) => ({ ...c }));
    },

    async getById(id: EntityId, userId: EntityId) {
      const found = conversations.find(
        (conv) =>
          conv.id === id &&
          conv.userId === userId &&
          conv.status !== 'deleted',
      );
      return found ? { ...found } : null;
    },

    async create(userId: EntityId, title: string) {
      const now = new Date().toISOString();
      const created: Conversation = {
        id: makeServerId('conv'),
        userId,
        title: title.trim() || 'New conversation',
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };
      conversations = [created, ...conversations];
      return { ...created };
    },

    async update(id: EntityId, userId: EntityId, patch) {
      const existing = conversations.find(
        (conv) =>
          conv.id === id &&
          conv.userId === userId &&
          conv.status !== 'deleted',
      );
      if (!existing) return null;

      const updated: Conversation = {
        ...existing,
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        updatedAt: patch.updatedAt ?? new Date().toISOString(),
      };
      conversations = conversations.map((conv) =>
        conv.id === id && conv.userId === userId ? updated : conv,
      );
      return { ...updated };
    },

    async softDelete(id: EntityId, userId: EntityId) {
      const existing = conversations.find(
        (conv) =>
          conv.id === id &&
          conv.userId === userId &&
          conv.status !== 'deleted',
      );
      if (!existing) return false;

      const updatedAt = new Date().toISOString();
      conversations = conversations.map((conv) =>
        conv.id === id && conv.userId === userId
          ? { ...conv, status: 'deleted', updatedAt }
          : conv,
      );
      return true;
    },
  };

  const messageStore: MessageStore = {
    async listByConversation(
      conversationId: EntityId,
      userId: EntityId,
      queryOptions = {},
    ) {
      const limit = queryOptions.limit ?? 100;
      const owned = conversations.some(
        (conv) =>
          conv.id === conversationId &&
          conv.userId === userId &&
          conv.status !== 'deleted',
      );
      if (!owned) return [];

      return messages
        .filter(
          (msg) =>
            msg.conversationId === conversationId && msg.userId === userId,
        )
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .slice(0, limit)
        .map((m) => ({ ...m }));
    },

    async append(input) {
      const saved: ChatMessage = {
        ...input,
        id: makeServerId('cmsg'),
        createdAt: new Date().toISOString(),
      };
      messages = [...messages, saved];
      return { ...saved };
    },
  };

  return { conversationStore, messageStore };
}
