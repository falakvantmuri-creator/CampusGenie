import type { StudentProfile, UserRecord } from '@/src/types';
import { AiOrchestrationError } from '../ai/errors';
import type { StudentUserStore } from '../db/types';
import type {
  AuthenticatedStudentContext,
  StudentProfileStore,
} from '../profile/types';
import { hashPassword, verifyPassword } from './password';
import { issueSignedStudentToken } from './token';
import {
  validateLoginInput,
  validateRecoveryInput,
  validateRegisterInput,
} from './validator';

export interface AuthDependencies {
  userStore: StudentUserStore;
  profileStore: StudentProfileStore;
  secret?: string;
  /** Allows dummy/demo logins when running in in-memory fallback mode (no MongoDB Atlas). */
  allowDemoFallback?: boolean;
}

export interface ServerAuthSessionResponse {
  user: UserRecord;
  profile: StudentProfile;
  sessionToken: string;
  expiresAt: string;
}

export async function registerStudentAccount(
  rawBody: unknown,
  deps: AuthDependencies,
): Promise<ServerAuthSessionResponse> {
  const input = validateRegisterInput(rawBody);
  const existing = await deps.userStore.findByEmail(input.email);
  if (existing) {
    throw new AiOrchestrationError(
      'CONFLICT',
      'An account with this email already exists.',
      { status: 409 },
    );
  }

  const passwordHash = await hashPassword(input.password);
  const user = await deps.userStore.createPasswordUser({
    email: input.email,
    passwordHash,
    accountStatus: 'active',
  });

  const profile = await deps.profileStore.upsertProfile(user.id, {
    fullName: input.fullName,
    preferredLanguage: 'en',
  });

  const { token, expiresAt } = issueSignedStudentToken(user.id, {
    secret: deps.secret,
  });

  return {
    user,
    profile,
    sessionToken: token,
    expiresAt,
  };
}

function deriveDisplayName(email: string): string {
  const local = email.split('@')[0] ?? '';
  const cleaned = local.replace(/[._-]+/g, ' ').trim();
  if (!cleaned) return 'Student';
  return cleaned
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export async function loginStudentAccount(
  rawBody: unknown,
  deps: AuthDependencies,
): Promise<ServerAuthSessionResponse> {
  const input = validateLoginInput(rawBody);
  let authRecord = await deps.userStore.findAuthRecordByEmail(input.email);

  if (deps.allowDemoFallback) {
    if (!authRecord) {
      const passwordHash = await hashPassword(input.password);
      const created = await deps.userStore.createPasswordUser({
        email: input.email,
        passwordHash,
        accountStatus: 'active',
      });
      authRecord = {
        ...created,
        passwordHash,
      };
    }

    if (authRecord.accountStatus !== 'active') {
      throw new AiOrchestrationError(
        'UNAUTHORIZED',
        'Invalid email or password.',
        { status: 401 },
      );
    }
  } else {
    const validPassword = await verifyPassword(
      input.password,
      authRecord?.passwordHash,
    );

    if (
      !authRecord ||
      !validPassword ||
      authRecord.accountStatus !== 'active'
    ) {
      throw new AiOrchestrationError(
        'UNAUTHORIZED',
        'Invalid email or password.',
        { status: 401 },
      );
    }
  }

  const user: UserRecord = {
    id: authRecord.id,
    email: authRecord.email,
    authProvider: authRecord.authProvider,
    ...(authRecord.googleSubject
      ? { googleSubject: authRecord.googleSubject }
      : {}),
    accountStatus: authRecord.accountStatus,
    createdAt: authRecord.createdAt,
    updatedAt: authRecord.updatedAt,
  };

  const profile =
    (await deps.profileStore.getProfileByUserId(user.id)) ??
    (await deps.profileStore.upsertProfile(user.id, {
      fullName: deriveDisplayName(user.email),
      preferredLanguage: 'en',
    }));

  const { token, expiresAt } = issueSignedStudentToken(user.id, {
    secret: deps.secret,
  });

  return {
    user,
    profile,
    sessionToken: token,
    expiresAt,
  };
}

export async function getCurrentStudentSession(
  auth: AuthenticatedStudentContext,
  deps: AuthDependencies,
): Promise<{ user: UserRecord; profile: StudentProfile }> {
  const user = await deps.userStore.findById(auth.userId);
  if (!user || user.accountStatus !== 'active') {
    throw new AiOrchestrationError(
      'UNAUTHORIZED',
      'Invalid or inactive student session.',
      { status: 401 },
    );
  }

  const profile =
    (await deps.profileStore.getProfileByUserId(user.id)) ??
    (await deps.profileStore.upsertProfile(user.id, {
      fullName: 'Student',
      preferredLanguage: 'en',
    }));

  return { user, profile };
}

export async function requestStudentPasswordRecovery(
  rawBody: unknown,
): Promise<{ message: string }> {
  validateRecoveryInput(rawBody);
  return {
    message:
      'If an account matches that email, password recovery instructions will be sent once email delivery is configured.',
  };
}
