import crypto from 'node:crypto';
import type { Db } from 'mongodb';
import type {
  AccountStatus,
  AuthProvider,
  EntityId,
  StudentProfile,
} from '@/src/types';
import {
  DEFAULT_LANGUAGE,
  isSupportedLanguageCode,
  type SupportedLanguageCode,
} from '../../ai/language';
import type {
  PreferencesUpdateInput,
  ProfileUpdateInput,
  StudentPreferencesRecord,
  StudentPreferencesStore,
  StudentProfileStore,
} from '../../profile/types';
import { COLLECTIONS } from '../types';
import { assertSafeEntityId, isSafeEntityId } from './shared';

interface UserSummaryDoc {
  _id: string;
  email: string;
  authProvider: AuthProvider;
  accountStatus: AccountStatus;
}

interface ProfileDoc {
  _id: string;
  userId: string;
  fullName: string;
  profileImageUrl?: string;
  preferredLanguage?: SupportedLanguageCode;
  createdAt: string;
  updatedAt: string;
}

function toProfile(doc: ProfileDoc): StudentProfile {
  return {
    id: doc._id,
    userId: doc.userId,
    fullName: doc.fullName,
    ...(doc.profileImageUrl ? { profileImageUrl: doc.profileImageUrl } : {}),
    preferredLanguage: doc.preferredLanguage ?? DEFAULT_LANGUAGE,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function createMongoProfileRepositories(db: Db): {
  profileStore: StudentProfileStore;
  preferencesStore: StudentPreferencesStore;
} {
  const usersCol = db.collection<UserSummaryDoc>(COLLECTIONS.users);
  const profilesCol = db.collection<ProfileDoc>(COLLECTIONS.studentProfiles);

  const profileStore: StudentProfileStore = {
    async getUserSummary(userId: EntityId) {
      if (!isSafeEntityId(userId)) return null;
      const user = await usersCol.findOne(
        { _id: userId.trim() },
        {
          projection: {
            _id: 1,
            email: 1,
            authProvider: 1,
            accountStatus: 1,
          },
        },
      );
      if (!user) return null;
      return {
        id: user._id,
        email: user.email,
        authProvider: user.authProvider,
        accountStatus: user.accountStatus,
      };
    },

    async getProfileByUserId(userId: EntityId) {
      if (!isSafeEntityId(userId)) return null;
      const doc = await profilesCol.findOne({ userId: userId.trim() });
      return doc ? toProfile(doc) : null;
    },

    async upsertProfile(
      userId: EntityId,
      patch: ProfileUpdateInput,
    ): Promise<StudentProfile> {
      const safeUserId = assertSafeEntityId(userId, 'user ID');
      const now = new Date().toISOString();

      const setFields: Record<string, unknown> = {
        updatedAt: now,
      };
      const unsetFields: Record<string, ''> = {};

      if (patch.fullName !== undefined) {
        setFields.fullName = patch.fullName;
      }
      if (patch.preferredLanguage !== undefined) {
        setFields.preferredLanguage = patch.preferredLanguage;
      }
      if (patch.profileImageUrl === null) {
        unsetFields.profileImageUrl = '';
      } else if (patch.profileImageUrl !== undefined) {
        setFields.profileImageUrl = patch.profileImageUrl;
      }

      const setOnInsert: Record<string, unknown> = {
        _id: `profile-${crypto.randomUUID()}`,
        userId: safeUserId,
        createdAt: now,
      };
      if (patch.fullName === undefined) {
        setOnInsert.fullName = 'Student';
      }
      if (patch.preferredLanguage === undefined) {
        setOnInsert.preferredLanguage = DEFAULT_LANGUAGE;
      }

      const updateDoc: Record<string, unknown> = {
        $set: setFields,
        $setOnInsert: setOnInsert,
      };
      if (Object.keys(unsetFields).length > 0) {
        updateDoc.$unset = unsetFields;
      }

      const updated = await profilesCol.findOneAndUpdate(
        { userId: safeUserId },
        updateDoc,
        { upsert: true, returnDocument: 'after' },
      );

      if (!updated) {
        throw new Error('Failed to persist student profile.');
      }
      return toProfile(updated);
    },

    async markDeletionPending(userId: EntityId): Promise<boolean> {
      if (!isSafeEntityId(userId)) return false;
      const res = await usersCol.updateOne(
        { _id: userId.trim() },
        {
          $set: {
            accountStatus: 'deletion_pending',
            updatedAt: new Date().toISOString(),
          },
        },
      );
      return res.matchedCount > 0;
    },
  };

  const preferencesStore: StudentPreferencesStore = {
    async getPreferences(
      userId: EntityId,
    ): Promise<StudentPreferencesRecord | null> {
      const profile = await profileStore.getProfileByUserId(userId);
      if (!profile) return null;
      const preferredLanguage: SupportedLanguageCode = isSupportedLanguageCode(
        profile.preferredLanguage,
      )
        ? profile.preferredLanguage
        : DEFAULT_LANGUAGE;
      return {
        userId: profile.userId,
        preferredLanguage,
        updatedAt: profile.updatedAt,
      };
    },

    async updatePreferences(
      userId: EntityId,
      patch: PreferencesUpdateInput,
    ): Promise<StudentPreferencesRecord> {
      const updated = await profileStore.upsertProfile(userId, {
        preferredLanguage: patch.preferredLanguage,
      });
      return {
        userId: updated.userId,
        preferredLanguage: patch.preferredLanguage,
        updatedAt: updated.updatedAt,
      };
    },
  };

  return { profileStore, preferencesStore };
}
