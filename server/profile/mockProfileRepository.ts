import {
  DEMO_USER_ID,
  MOCK_STUDENT_PROFILES,
  MOCK_USERS,
} from '@/src/repositories/mockDatabaseData';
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
} from '../ai/language';
import type {
  AuthenticatedStudentContext,
  PreferencesUpdateInput,
  ProfileUpdateInput,
  StudentPreferencesRecord,
  StudentPreferencesStore,
  StudentProfileStore,
  StudentTokenVerifier,
} from './types';

interface MockUserRow {
  id: EntityId;
  email: string;
  authProvider: AuthProvider;
  accountStatus: AccountStatus;
}

/**
 * In-memory mock repository for student profiles and preferences.
 * Prepared for MongoDB Atlas replacement without connecting any live database.
 */
export function createMockProfileStores(options?: {
  users?: MockUserRow[];
  profiles?: StudentProfile[];
  userLookup?: {
    findById(id: EntityId): Promise<MockUserRow | null>;
    markDeletionPending?(id: EntityId): Promise<boolean>;
  };
}): {
  profileStore: StudentProfileStore;
  preferencesStore: StudentPreferencesStore;
} {
  let users: MockUserRow[] = (options?.users ?? MOCK_USERS).map((u) => ({
    id: u.id,
    email: u.email,
    authProvider: u.authProvider,
    accountStatus: u.accountStatus,
  }));
  let profiles: StudentProfile[] = (options?.profiles ?? MOCK_STUDENT_PROFILES).map(
    (p) => ({ ...p }),
  );

  const profileStore: StudentProfileStore = {
    async getUserSummary(userId) {
      if (options?.userLookup) {
        const lookedUp = await options.userLookup.findById(userId);
        if (lookedUp) {
          return {
            id: lookedUp.id,
            email: lookedUp.email,
            authProvider: lookedUp.authProvider,
            accountStatus: lookedUp.accountStatus,
          };
        }
      }
      const user = users.find((entry) => entry.id === userId);
      return user ? { ...user } : null;
    },

    async getProfileByUserId(userId) {
      const profile = profiles.find((entry) => entry.userId === userId);
      return profile ? { ...profile } : null;
    },

    async upsertProfile(userId, patch: ProfileUpdateInput) {
      const now = new Date().toISOString();
      const existing = profiles.find((entry) => entry.userId === userId);
      if (existing) {
        const updated: StudentProfile = {
          ...existing,
          ...(patch.fullName !== undefined ? { fullName: patch.fullName } : {}),
          ...(patch.profileImageUrl !== undefined
            ? {
                profileImageUrl:
                  patch.profileImageUrl === null ? undefined : patch.profileImageUrl,
              }
            : {}),
          ...(patch.preferredLanguage !== undefined
            ? { preferredLanguage: patch.preferredLanguage }
            : {}),
          updatedAt: now,
        };
        profiles = profiles.map((entry) =>
          entry.userId === userId ? updated : entry,
        );
        return { ...updated };
      }

      const created: StudentProfile = {
        id: `profile-${userId}`,
        userId,
        fullName: patch.fullName ?? 'Student',
        profileImageUrl:
          patch.profileImageUrl === null ? undefined : patch.profileImageUrl,
        preferredLanguage: patch.preferredLanguage ?? DEFAULT_LANGUAGE,
        createdAt: now,
        updatedAt: now,
      };
      profiles = [...profiles, created];
      return { ...created };
    },

    async markDeletionPending(userId) {
      if (options?.userLookup?.markDeletionPending) {
        const updated = await options.userLookup.markDeletionPending(userId);
        if (updated) return true;
      }
      const exists = users.some((entry) => entry.id === userId);
      if (!exists) return false;
      users = users.map((entry) =>
        entry.id === userId
          ? { ...entry, accountStatus: 'deletion_pending' }
          : entry,
      );
      return true;
    },
  };

  const preferencesStore: StudentPreferencesStore = {
    async getPreferences(userId): Promise<StudentPreferencesRecord | null> {
      const profile = await profileStore.getProfileByUserId(userId);
      if (!profile) return null;
      const language: SupportedLanguageCode = isSupportedLanguageCode(
        profile.preferredLanguage,
      )
        ? profile.preferredLanguage
        : DEFAULT_LANGUAGE;
      return {
        userId,
        preferredLanguage: language,
        updatedAt: profile.updatedAt,
      };
    },

    async updatePreferences(
      userId,
      patch: PreferencesUpdateInput,
    ): Promise<StudentPreferencesRecord> {
      const updated = await profileStore.upsertProfile(userId, {
        preferredLanguage: patch.preferredLanguage,
      });
      return {
        userId,
        preferredLanguage: patch.preferredLanguage,
        updatedAt: updated.updatedAt,
      };
    },
  };

  return { profileStore, preferencesStore };
}

/**
 * Mock bearer token verifier used while live authentication provider integration
 * is deferred. Never accepts raw userId values or unsigned guesses as identity.
 */
export function createMockStudentTokenVerifier(
  tokenMap: Record<string, EntityId> = {
    'mock-student-token': DEMO_USER_ID,
  },
): StudentTokenVerifier {
  return {
    async verifyBearerToken(
      token: string,
    ): Promise<AuthenticatedStudentContext | null> {
      const trimmed = token.trim();
      if (!trimmed) return null;
      const userId = tokenMap[trimmed];
      if (!userId) return null;
      return {
        userId,
        role: 'student',
      };
    },
  };
}
