import type {
  ChatMessage,
  Conversation,
  ConversationStatus,
  EntityId,
  MessageSender,
  MessageStatus,
  MessageType,
} from '@/src/types';

export interface CreateConversationInput {
  title?: string;
}

export interface UpdateConversationInput {
  title?: string;
  status?: Extract<ConversationStatus, 'active' | 'archived'>;
}

export interface AppendMessageInput {
  sender: MessageSender;
  content: string;
  messageType?: MessageType;
  language?: string;
  status?: MessageStatus;
}

export interface ConversationWithMessages {
  conversation: Conversation;
  messages: ChatMessage[];
}

/**
 * MongoDB-ready repository contract for the `conversations` collection.
 * Implementations MUST scope every read/write/delete query by `userId`.
 */
export interface ConversationStore {
  listByUserId(
    userId: EntityId,
    options?: { includeArchived?: boolean; search?: string; limit?: number },
  ): Promise<Conversation[]>;
  getById(id: EntityId, userId: EntityId): Promise<Conversation | null>;
  create(userId: EntityId, title: string): Promise<Conversation>;
  update(
    id: EntityId,
    userId: EntityId,
    patch: { title?: string; status?: ConversationStatus; updatedAt?: string },
  ): Promise<Conversation | null>;
  softDelete(id: EntityId, userId: EntityId): Promise<boolean>;
}

/**
 * MongoDB-ready repository contract for the `messages` collection.
 * Implementations MUST scope every read/write query by both `conversationId` and `userId`.
 */
export interface MessageStore {
  listByConversation(
    conversationId: EntityId,
    userId: EntityId,
    options?: { limit?: number },
  ): Promise<ChatMessage[]>;
  append(input: {
    conversationId: EntityId;
    userId: EntityId;
    sender: MessageSender;
    content: string;
    messageType: MessageType;
    language?: string;
    status: MessageStatus;
  }): Promise<ChatMessage>;
}
