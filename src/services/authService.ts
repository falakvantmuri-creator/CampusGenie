import { appConfig } from '@/src/config/app.config';
import { getRepositories } from '@/src/repositories';
import type { StudentProfile, UserRecord } from '@/src/types';
import {
  AppError,
  normalizeEmail,
  validateEmail,
  validateLoginForm,
  validateRegistrationForm,
} from '@/src/utils';

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterCredentials {
  fullName: string;
  email: string;
  password: string;
}

export interface AuthSession {
  user: UserRecord;
  profile: StudentProfile;
  /** Ephemeral in-memory session handle only; never persisted to localStorage. */
  sessionToken: string;
  expiresAt: string;
  isMock: boolean;
}

export interface AuthServiceAdapter {
  login(credentials: LoginCredentials): Promise<AuthSession>;
  register(credentials: RegisterCredentials): Promise<AuthSession>;
  logout(): Promise<void>;
  getSession(): Promise<AuthSession | null>;
  requestPasswordRecovery(email: string): Promise<{ message: string }>;
}

const SESSION_DURATION_MS = 60 * 60 * 1000;

export function isSessionExpired(session: AuthSession | null): boolean {
  if (!session) return true;
  const expiresMs = Date.parse(session.expiresAt);
  if (Number.isNaN(expiresMs)) return true;
  return Date.now() >= expiresMs;
}

function createEphemeralToken(): string {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    return `mock-${globalThis.crypto.randomUUID()}`;
  }
  return `mock-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function buildSession(user: UserRecord, profile: StudentProfile): AuthSession {
  return {
    user,
    profile,
    sessionToken: createEphemeralToken(),
    expiresAt: new Date(Date.now() + SESSION_DURATION_MS).toISOString(),
    isMock: true,
  };
}

/**
 * Database-ready mock authentication service.
 *
 * Safeguards enforced:
 * - Never stores or returns plaintext passwords.
 * - Never writes session tokens to localStorage or sessionStorage.
 * - Does not implement custom cryptography.
 * - Returns generic login errors to avoid account enumeration.
 * - Scheduled to be swapped for server-backed Express + MongoDB auth in later stages.
 */
export function createMockAuthService(): AuthServiceAdapter {
  let activeSession: AuthSession | null = null;
  // Tracks emails registered during the current mock runtime without storing passwords.
  const registeredInSession = new Set<string>();

  return {
    async login(credentials: LoginCredentials): Promise<AuthSession> {
      const check = validateLoginForm(credentials);
      if (!check.valid) {
        const firstMessage =
          check.errors.email ?? check.errors.password ?? 'Invalid login details.';
        throw new AppError(firstMessage, { category: 'validation', status: 400 });
      }

      const email = normalizeEmail(credentials.email);
      const repos = getRepositories();
      let user = await repos.users.findByEmail(email);

      // Auto-create user on login if not found so any dummy login details are accepted seamlessly
      if (!user) {
        user = await repos.users.create({
          email,
          authProvider: 'password',
          accountStatus: 'active',
        });
      }

      if (user.accountStatus !== 'active') {
        throw new AppError('Account is inactive.', {
          category: 'unauthorized',
          status: 401,
        });
      }

      const profile =
        (await repos.profiles.getByUserId(user.id)) ??
        (await repos.profiles.upsert(user.id, {
          fullName: email.split('@')[0] ? email.split('@')[0].charAt(0).toUpperCase() + email.split('@')[0].slice(1) : 'Student',
        }));

      activeSession = buildSession(user, profile);
      return activeSession;
    },

    async register(credentials: RegisterCredentials): Promise<AuthSession> {
      const check = validateRegistrationForm(credentials);
      if (!check.valid) {
        const firstMessage =
          check.errors.fullName ??
          check.errors.email ??
          check.errors.password ??
          'Please check your registration details.';
        throw new AppError(firstMessage, { category: 'validation', status: 400 });
      }

      const email = normalizeEmail(credentials.email);
      const repos = getRepositories();
      const existing = await repos.users.findByEmail(email);
      if (existing) {
        throw new AppError('An account with this email already exists.', {
          category: 'validation',
          status: 409,
        });
      }

      // Intentionally discards plaintext password; real hashing belongs server-side.
      const user = await repos.users.create({
        email,
        authProvider: 'password',
        accountStatus: 'active',
      });
      const profile = await repos.profiles.upsert(user.id, {
        fullName: credentials.fullName.trim(),
        preferredLanguage: 'en',
      });
      registeredInSession.add(email);

      activeSession = buildSession(user, profile);
      return activeSession;
    },

    async logout(): Promise<void> {
      activeSession = null;
    },

    async getSession(): Promise<AuthSession | null> {
      if (isSessionExpired(activeSession)) {
        activeSession = null;
        return null;
      }
      return activeSession;
    },

    async requestPasswordRecovery(email: string): Promise<{ message: string }> {
      const emailError = validateEmail(email);
      if (emailError) {
        throw new AppError(emailError, { category: 'validation', status: 400 });
      }
      return {
        message:
          'If an account exists for that email, recovery instructions would be sent once backend email delivery is connected.',
      };
    },
  };
}

let activeAuthAdapter: AuthServiceAdapter | null = null;

/**
 * Server-backed authentication service calling Express + MongoDB /api/auth/* endpoints.
 * Keeps bearer session tokens strictly in JS memory (never localStorage/sessionStorage).
 */
export function createApiAuthService(): AuthServiceAdapter {
  let activeSession: AuthSession | null = null;

  return {
    async login(credentials: LoginCredentials): Promise<AuthSession> {
      const check = validateLoginForm(credentials);
      if (!check.valid) {
        const firstMessage =
          check.errors.email ?? check.errors.password ?? 'Invalid login details.';
        throw new AppError(firstMessage, { category: 'validation', status: 400 });
      }
      const { studentApi } = await import('@/src/api/studentApi');
      const res = await studentApi.authLogin({
        email: normalizeEmail(credentials.email),
        password: credentials.password,
      });
      activeSession = {
        ...res.data,
        isMock: false,
      };
      return activeSession;
    },

    async register(credentials: RegisterCredentials): Promise<AuthSession> {
      const check = validateRegistrationForm(credentials);
      if (!check.valid) {
        const firstMessage =
          check.errors.fullName ??
          check.errors.email ??
          check.errors.password ??
          'Please check your registration details.';
        throw new AppError(firstMessage, { category: 'validation', status: 400 });
      }
      const { studentApi } = await import('@/src/api/studentApi');
      const res = await studentApi.authRegister({
        fullName: credentials.fullName.trim(),
        email: normalizeEmail(credentials.email),
        password: credentials.password,
      });
      activeSession = {
        ...res.data,
        isMock: false,
      };
      return activeSession;
    },

    async logout(): Promise<void> {
      const token = activeSession?.sessionToken;
      activeSession = null;
      try {
        const { studentApi } = await import('@/src/api/studentApi');
        await studentApi.authLogout(token);
      } catch {
        // Session cleared in memory even if network fails
      }
    },

    async getSession(): Promise<AuthSession | null> {
      if (isSessionExpired(activeSession)) {
        activeSession = null;
        return null;
      }
      return activeSession;
    },

    async requestPasswordRecovery(email: string): Promise<{ message: string }> {
      const emailError = validateEmail(email);
      if (emailError) {
        throw new AppError(emailError, { category: 'validation', status: 400 });
      }
      const { studentApi } = await import('@/src/api/studentApi');
      const res = await studentApi.authRecover(normalizeEmail(email));
      return res.data;
    },
  };
}

export function getAuthAdapter(): AuthServiceAdapter {
  if (!activeAuthAdapter) {
    activeAuthAdapter =
      appConfig.dataSourceMode === 'api'
        ? createApiAuthService()
        : createMockAuthService();
  }
  return activeAuthAdapter;
}

export function setAuthAdapter(adapter: AuthServiceAdapter): void {
  activeAuthAdapter = adapter;
}

export function resetAuthAdapter(): void {
  activeAuthAdapter = null;
}
