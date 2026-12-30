import crypto from 'node:crypto';
import type { Db } from 'mongodb';
import type {
  ChatMessage,
  Conversation,
  ConversationStatus,
  EntityId,
  MessageSender,
  MessageStatus,
  MessageType,
} from '@/src/types';
import type { ConversationStore, MessageStore } from '../../conversations/types';
import { COLLECTIONS } from '../types';
import { assertSafeEntityId, escapeRegex, isSafeEntityId } from './shared';

interface ConversationDoc {
  _id: string;
  userId: string;
  title: string;
  status: ConversationStatus;
  createdAt: string;
  updatedAt: string;
}

interface MessageDoc {
  _id: string;
  conversationId: string;
  userId: string;
  sender: MessageSender;
  content: string;
  messageType: MessageType;
  language?: string;
  status: MessageStatus;
  createdAt: string;
}

function toConversation(doc: ConversationDoc): Conversation {
  return {
    id: doc._id,
    userId: doc.userId,
    title: doc.title,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function toMessage(doc: MessageDoc): ChatMessage {
  return {
    id: doc._id,
    conversationId: doc.conversationId,
    userId: doc.userId,
    sender: doc.sender,
    content: doc.content,
    messageType: doc.messageType,
    ...(doc.language ? { language: doc.language } : {}),
    status: doc.status,
    createdAt: doc.createdAt,
  };
}

export function createMongoConversationRepositories(db: Db): {
  conversationStore: ConversationStore;
  messageStore: MessageStore;
} {
  const convsCol = db.collection<ConversationDoc>(COLLECTIONS.conversations);
  const msgsCol = db.collection<MessageDoc>(COLLECTIONS.messages);

  const conversationStore: ConversationStore = {
    async listByUserId(userId: EntityId, queryOptions = {}) {
      if (!isSafeEntityId(userId)) return [];
      const limit = Math.min(Math.max(queryOptions.limit ?? 50, 1), 100);
      const filter: Record<string, unknown> = {
        userId: userId.trim(),
        status: queryOptions.includeArchived
          ? { $ne: 'deleted' }
          : 'active',
      };

      const search = queryOptions.search?.trim();
      if (search) {
        filter.title = { $regex: escapeRegex(search), $options: 'i' };
      }

      const docs = await convsCol
        .find(filter)
        .sort({ updatedAt: -1 })
        .limit(limit)
        .toArray();
      return docs.map(toConversation);
    },

    async getById(id: EntityId, userId: EntityId) {
      if (!isSafeEntityId(id) || !isSafeEntityId(userId)) return null;
      const doc = await convsCol.findOne({
        _id: id.trim(),
        userId: userId.trim(),
        status: { $ne: 'deleted' },
      });
      return doc ? toConversation(doc) : null;
    },

    async create(userId: EntityId, title: string) {
      const safeUserId = assertSafeEntityId(userId, 'user ID');
      const now = new Date().toISOString();
      const doc: ConversationDoc = {
        _id: `conv-${crypto.randomUUID()}`,
        userId: safeUserId,
        title: title.trim() || 'New conversation',
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };
      await convsCol.insertOne(doc);
      return toConversation(doc);
    },

    async update(id: EntityId, userId: EntityId, patch) {
      if (!isSafeEntityId(id) || !isSafeEntityId(userId)) return null;
      const updates: Record<string, unknown> = {
        updatedAt: patch.updatedAt ?? new Date().toISOString(),
      };
      if (patch.title !== undefined) updates.title = patch.title;
      if (patch.status !== undefined) updates.status = patch.status;

      const updated = await convsCol.findOneAndUpdate(
        {
          _id: id.trim(),
          userId: userId.trim(),
          status: { $ne: 'deleted' },
        },
        { $set: updates },
        { returnDocument: 'after' },
      );
      return updated ? toConversation(updated) : null;
    },

    async softDelete(id: EntityId, userId: EntityId) {
      if (!isSafeEntityId(id) || !isSafeEntityId(userId)) return false;
      const res = await convsCol.updateOne(
        {
          _id: id.trim(),
          userId: userId.trim(),
          status: { $ne: 'deleted' },
        },
        {
          $set: {
            status: 'deleted',
            updatedAt: new Date().toISOString(),
          },
        },
      );
      return res.matchedCount > 0;
    },
  };

  const messageStore: MessageStore = {
    async listByConversation(
      conversationId: EntityId,
      userId: EntityId,
      queryOptions = {},
    ) {
      if (!isSafeEntityId(conversationId) || !isSafeEntityId(userId)) {
        return [];
      }
      const owned = await convsCol.findOne(
        {
          _id: conversationId.trim(),
          userId: userId.trim(),
          status: { $ne: 'deleted' },
        },
        { projection: { _id: 1 } },
      );
      if (!owned) return [];

      const limit = Math.min(Math.max(queryOptions.limit ?? 100, 1), 200);
      const docs = await msgsCol
        .find({
          conversationId: conversationId.trim(),
          userId: userId.trim(),
        })
        .sort({ createdAt: 1 })
        .limit(limit)
        .toArray();
      return docs.map(toMessage);
    },

    async append(input) {
      const safeConversationId = assertSafeEntityId(
        input.conversationId,
        'conversation ID',
      );
      const safeUserId = assertSafeEntityId(input.userId, 'user ID');
      const doc: MessageDoc = {
        _id: `cmsg-${crypto.randomUUID()}`,
        conversationId: safeConversationId,
        userId: safeUserId,
        sender: input.sender,
        content: input.content,
        messageType: input.messageType,
        ...(input.language ? { language: input.language } : {}),
        status: input.status,
        createdAt: new Date().toISOString(),
      };
      await msgsCol.insertOne(doc);
      return toMessage(doc);
    },
  };

  return { conversationStore, messageStore };
}
