import crypto from 'node:crypto';
import type { Db } from 'mongodb';
import type { EntityId, FeedbackRecord } from '@/src/types';
import { COLLECTIONS, type FeedbackStore } from '../types';
import { assertSafeEntityId, isSafeEntityId } from './shared';

interface FeedbackDoc {
  _id: string;
  userId: string;
  conversationId?: string;
  messageId?: string;
  rating?: number;
  comment?: string;
  createdAt: string;
}

function toFeedbackRecord(doc: FeedbackDoc): FeedbackRecord {
  return {
    id: doc._id,
    userId: doc.userId,
    ...(doc.conversationId ? { conversationId: doc.conversationId } : {}),
    ...(doc.messageId ? { messageId: doc.messageId } : {}),
    ...(doc.rating !== undefined ? { rating: doc.rating } : {}),
    ...(doc.comment ? { comment: doc.comment } : {}),
    createdAt: doc.createdAt,
  };
}

export function createMongoFeedbackRepository(db: Db): FeedbackStore {
  const col = db.collection<FeedbackDoc>(COLLECTIONS.feedback);

  return {
    async listByUserId(userId: EntityId): Promise<FeedbackRecord[]> {
      if (!isSafeEntityId(userId)) return [];
      const docs = await col
        .find({ userId: userId.trim() })
        .sort({ createdAt: -1 })
        .limit(50)
        .toArray();
      return docs.map(toFeedbackRecord);
    },

    async submit(input): Promise<FeedbackRecord> {
      const safeUserId = assertSafeEntityId(input.userId, 'user ID');
      const doc: FeedbackDoc = {
        _id: `fb-${crypto.randomUUID()}`,
        userId: safeUserId,
        ...(input.conversationId
          ? {
              conversationId: assertSafeEntityId(
                input.conversationId,
                'conversation ID',
              ),
            }
          : {}),
        ...(input.messageId
          ? { messageId: assertSafeEntityId(input.messageId, 'message ID') }
          : {}),
        ...(input.rating !== undefined ? { rating: input.rating } : {}),
        ...(input.comment ? { comment: input.comment.trim() } : {}),
        createdAt: new Date().toISOString(),
      };
      await col.insertOne(doc);
      return toFeedbackRecord(doc);
    },
  };
}
