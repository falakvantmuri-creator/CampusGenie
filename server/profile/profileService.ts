import { AiOrchestrationError } from '../ai/errors';
import {
  DEFAULT_LANGUAGE,
  isSupportedLanguageCode,
  type SupportedLanguageCode,
} from '../ai/language';
import type {
  AccountDeletionRequestResult,
  AuthenticatedStudentContext,
  PublicStudentProfileResponse,
  StudentPreferencesRecord,
  StudentPreferencesStore,
  StudentProfileStore,
} from './types';
import {
  validatePreferencesUpdatePayload,
  validateProfileUpdatePayload,
} from './validator';

export interface ProfileServiceDependencies {
  profileStore: StudentProfileStore;
  preferencesStore: StudentPreferencesStore;
}

function toPublicProfile(
  user: {
    id: string;
    email: string;
    authProvider: 'password' | 'google';
    accountStatus: 'active' | 'pending_verification' | 'disabled' | 'deletion_pending';
  },
  profile: {
    id: string;
    userId: string;
    fullName: string;
    profileImageUrl?: string;
    preferredLanguage?: string;
    createdAt: string;
    updatedAt: string;
  },
): PublicStudentProfileResponse {
  const language: SupportedLanguageCode = isSupportedLanguageCode(
    profile.preferredLanguage,
  )
    ? profile.preferredLanguage
    : DEFAULT_LANGUAGE;

  return {
    id: profile.id,
    userId: profile.userId,
    role: 'student',
    email: user.email,
    authProvider: user.authProvider,
    accountStatus: user.accountStatus,
    fullName: profile.fullName,
    ...(profile.profileImageUrl ? { profileImageUrl: profile.profileImageUrl } : {}),
    preferredLanguage: language,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}

function assertStudentContext(
  ctx: AuthenticatedStudentContext | null | undefined,
): AuthenticatedStudentContext {
  if (!ctx || !ctx.userId || ctx.role !== 'student') {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Authentication is required to access student profile settings.',
      { status: 401 },
    );
  }
  return ctx;
}

export async function getAuthenticatedStudentProfile(
  ctx: AuthenticatedStudentContext | null | undefined,
  deps: ProfileServiceDependencies,
): Promise<PublicStudentProfileResponse> {
  const auth = assertStudentContext(ctx);
  const user = await deps.profileStore.getUserSummary(auth.userId);
  if (!user) {
    throw new AiOrchestrationError('INVALID_REQUEST', 'Student account not found.', {
      status: 404,
    });
  }

  let profile = await deps.profileStore.getProfileByUserId(auth.userId);
  if (!profile) {
    profile = await deps.profileStore.upsertProfile(auth.userId, {
      fullName: 'Student',
      preferredLanguage: DEFAULT_LANGUAGE,
    });
  }

  return toPublicProfile(user, profile);
}

export async function updateAuthenticatedStudentProfile(
  ctx: AuthenticatedStudentContext | null | undefined,
  rawBody: unknown,
  deps: ProfileServiceDependencies,
): Promise<PublicStudentProfileResponse> {
  const auth = assertStudentContext(ctx);
  const user = await deps.profileStore.getUserSummary(auth.userId);
  if (!user) {
    throw new AiOrchestrationError('INVALID_REQUEST', 'Student account not found.', {
      status: 404,
    });
  }

  const patch = validateProfileUpdatePayload(rawBody);
  const updated = await deps.profileStore.upsertProfile(auth.userId, patch);
  return toPublicProfile(user, updated);
}

export async function getAuthenticatedStudentPreferences(
  ctx: AuthenticatedStudentContext | null | undefined,
  deps: ProfileServiceDependencies,
): Promise<StudentPreferencesRecord> {
  const auth = assertStudentContext(ctx);
  const existing = await deps.preferencesStore.getPreferences(auth.userId);
  if (existing) return existing;
  return deps.preferencesStore.updatePreferences(auth.userId, {
    preferredLanguage: DEFAULT_LANGUAGE,
  });
}

export async function updateAuthenticatedStudentPreferences(
  ctx: AuthenticatedStudentContext | null | undefined,
  rawBody: unknown,
  deps: ProfileServiceDependencies,
): Promise<StudentPreferencesRecord> {
  const auth = assertStudentContext(ctx);
  const patch = validatePreferencesUpdatePayload(rawBody);
  return deps.preferencesStore.updatePreferences(auth.userId, patch);
}

export async function requestStudentAccountDeletion(
  ctx: AuthenticatedStudentContext | null | undefined,
  deps: ProfileServiceDependencies,
): Promise<AccountDeletionRequestResult> {
  const auth = assertStudentContext(ctx);
  const marked = await deps.profileStore.markDeletionPending(auth.userId);
  if (!marked) {
    throw new AiOrchestrationError('INVALID_REQUEST', 'Student account not found.', {
      status: 404,
    });
  }

  return {
    requested: true,
    accountStatus: 'deletion_pending',
    message:
      'Your account deletion request has been recorded and your account is now marked pending deletion.',
  };
}
