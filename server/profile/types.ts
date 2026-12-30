import type {
  AccountStatus,
  AuthProvider,
  EntityId,
  IsoDateString,
  StudentProfile,
} from '@/src/types';
import type { SupportedLanguageCode } from '../ai/language';

/**
 * Backend-only Student Profile & Preferences domain contracts.
 * Strictly aligned with DATABASE_DESIGN.md §4.1–4.2 and PRD §3.3 / §10.1.
 *
 * Student is the only supported role. No undocumented college/course/department/
 * semester/academic-year fields exist on profile records.
 */

export interface AuthenticatedStudentContext {
  userId: EntityId;
  role: 'student';
}

export interface StudentPreferencesRecord {
  userId: EntityId;
  preferredLanguage: SupportedLanguageCode;
  updatedAt: IsoDateString;
}

export interface PublicStudentProfileResponse {
  id: EntityId;
  userId: EntityId;
  role: 'student';
  email: string;
  authProvider: AuthProvider;
  accountStatus: AccountStatus;
  fullName: string;
  profileImageUrl?: string;
  preferredLanguage: SupportedLanguageCode;
  createdAt: IsoDateString;
  updatedAt: IsoDateString;
}

export interface ProfileUpdateInput {
  fullName?: string;
  profileImageUrl?: string | null;
  preferredLanguage?: SupportedLanguageCode;
}

export interface PreferencesUpdateInput {
  preferredLanguage: SupportedLanguageCode;
}

export interface AccountDeletionRequestResult {
  requested: true;
  accountStatus: 'deletion_pending';
  message: string;
}

export interface StudentProfileStore {
  getUserSummary(
    userId: EntityId,
  ): Promise<{
    id: EntityId;
    email: string;
    authProvider: AuthProvider;
    accountStatus: AccountStatus;
  } | null>;
  getProfileByUserId(userId: EntityId): Promise<StudentProfile | null>;
  upsertProfile(
    userId: EntityId,
    patch: ProfileUpdateInput,
  ): Promise<StudentProfile>;
  markDeletionPending(userId: EntityId): Promise<boolean>;
}

export interface StudentPreferencesStore {
  getPreferences(userId: EntityId): Promise<StudentPreferencesRecord | null>;
  updatePreferences(
    userId: EntityId,
    patch: PreferencesUpdateInput,
  ): Promise<StudentPreferencesRecord>;
}

export interface StudentTokenVerifier {
  verifyBearerToken(token: string): Promise<AuthenticatedStudentContext | null>;
}
