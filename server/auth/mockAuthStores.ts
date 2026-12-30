import crypto from 'node:crypto';
import { MOCK_USERS } from '@/src/repositories/mockDatabaseData';
import type { AccountStatus, EntityId, UserRecord } from '@/src/types';
import type { StoredUserAuthRecord, StudentUserStore } from '../db/types';

/**
 * In-memory mock StudentUserStore used only when MongoDB Atlas is not configured.
 * Stores scrypt hashes exclusively when users register in memory — never plaintext passwords.
 */
export function createMockStudentUserStore(
  initialUsers: StoredUserAuthRecord[] = MOCK_USERS.map((u) => ({ ...u })),
): StudentUserStore {
  let users: StoredUserAuthRecord[] = initialUsers.map((u) => ({ ...u }));

  const stripSecret = (row: StoredUserAuthRecord): UserRecord => ({
    id: row.id,
    email: row.email,
    authProvider: row.authProvider,
    ...(row.googleSubject ? { googleSubject: row.googleSubject } : {}),
    accountStatus: row.accountStatus,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });

  return {
    async findByEmail(email: string) {
      const normalized = email.trim().toLowerCase();
      const found = users.find((u) => u.email.toLowerCase() === normalized);
      return found ? stripSecret(found) : null;
    },

    async findAuthRecordByEmail(email: string) {
      const normalized = email.trim().toLowerCase();
      const found = users.find((u) => u.email.toLowerCase() === normalized);
      return found ? { ...found } : null;
    },

    async findById(id: EntityId) {
      const found = users.find((u) => u.id === id);
      return found ? stripSecret(found) : null;
    },

    async createPasswordUser(input) {
      const now = new Date().toISOString();
      const created: StoredUserAuthRecord = {
        id: `user-${crypto.randomUUID()}`,
        email: input.email.trim().toLowerCase(),
        authProvider: 'password',
        passwordHash: input.passwordHash,
        accountStatus: input.accountStatus ?? 'active',
        createdAt: now,
        updatedAt: now,
      };
      users = [...users, created];
      return stripSecret(created);
    },

    async markDeletionPending(id: EntityId) {
      const idx = users.findIndex((u) => u.id === id);
      if (idx === -1) return false;
      users[idx] = {
        ...users[idx],
        accountStatus: 'deletion_pending' satisfies AccountStatus,
        updatedAt: new Date().toISOString(),
      };
      return true;
    },
  };
}
