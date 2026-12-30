import crypto from 'node:crypto';
import type { Db } from 'mongodb';
import type { AccountStatus, AuthProvider, EntityId, UserRecord } from '@/src/types';
import { AiOrchestrationError } from '../../ai/errors';
import { COLLECTIONS, type StoredUserAuthRecord, type StudentUserStore } from '../types';
import { assertSafeEntityId, isDuplicateKeyError, isSafeEntityId } from './shared';

interface UserDocument {
  _id: string;
  email: string;
  authProvider: AuthProvider;
  passwordHash?: string;
  googleSubject?: string;
  accountStatus: AccountStatus;
  createdAt: string;
  updatedAt: string;
}

function toPublicUser(doc: UserDocument): UserRecord {
  return {
    id: doc._id,
    email: doc.email,
    authProvider: doc.authProvider,
    ...(doc.googleSubject ? { googleSubject: doc.googleSubject } : {}),
    accountStatus: doc.accountStatus,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function createMongoUserRepository(db: Db): StudentUserStore {
  const col = db.collection<UserDocument>(COLLECTIONS.users);

  return {
    async findByEmail(email: string): Promise<UserRecord | null> {
      if (typeof email !== 'string') return null;
      const normalized = email.trim().toLowerCase();
      if (!normalized) return null;
      const doc = await col.findOne(
        { email: normalized },
        { projection: { passwordHash: 0 } },
      );
      return doc ? toPublicUser(doc) : null;
    },

    async findAuthRecordByEmail(
      email: string,
    ): Promise<StoredUserAuthRecord | null> {
      if (typeof email !== 'string') return null;
      const normalized = email.trim().toLowerCase();
      if (!normalized) return null;
      const doc = await col.findOne({ email: normalized });
      if (!doc) return null;
      return {
        ...toPublicUser(doc),
        passwordHash: doc.passwordHash,
      };
    },

    async findById(id: EntityId): Promise<UserRecord | null> {
      if (!isSafeEntityId(id)) return null;
      const doc = await col.findOne(
        { _id: id.trim() },
        { projection: { passwordHash: 0 } },
      );
      return doc ? toPublicUser(doc) : null;
    },

    async createPasswordUser(input): Promise<UserRecord> {
      const now = new Date().toISOString();
      const doc: UserDocument = {
        _id: `user-${crypto.randomUUID()}`,
        email: input.email.trim().toLowerCase(),
        authProvider: 'password',
        passwordHash: input.passwordHash,
        accountStatus: input.accountStatus ?? 'active',
        createdAt: now,
        updatedAt: now,
      };

      try {
        await col.insertOne(doc);
      } catch (err: unknown) {
        if (isDuplicateKeyError(err)) {
          throw new AiOrchestrationError(
            'CONFLICT',
            'An account with this email already exists.',
            { status: 409 },
          );
        }
        throw err;
      }

      return toPublicUser(doc);
    },

    async markDeletionPending(id: EntityId): Promise<boolean> {
      const safeId = assertSafeEntityId(id, 'user ID');
      const result = await col.updateOne(
        { _id: safeId },
        {
          $set: {
            accountStatus: 'deletion_pending',
            updatedAt: new Date().toISOString(),
          },
        },
      );
      return result.matchedCount > 0;
    },
  };
}
