import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  getAuthAdapter,
  type AuthSession,
  type LoginCredentials,
  type RegisterCredentials,
} from '@/src/services/authService';
import { profileService } from '@/src/services';
import type { StudentProfile, UserRecord } from '@/src/types';
import { normalizeError } from '@/src/utils';

export interface AuthContextValue {
  session: AuthSession | null;
  user: UserRecord | null;
  profile: StudentProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  login: (credentials: LoginCredentials) => Promise<boolean>;
  register: (credentials: RegisterCredentials) => Promise<boolean>;
  logout: () => Promise<void>;
  requestPasswordRecovery: (email: string) => Promise<string | null>;
  refreshProfile: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getAuthAdapter()
      .getSession()
      .then((existing) => {
        if (active) {
          setSession(existing);
        }
      })
      .catch(() => {
        if (active) {
          setSession(null);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (credentials: LoginCredentials) => {
    setIsLoading(true);
    setError(null);
    try {
      const next = await getAuthAdapter().login(credentials);
      setSession(next);
      return true;
    } catch (err: unknown) {
      setError(normalizeError(err).message);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const register = useCallback(async (credentials: RegisterCredentials) => {
    setIsLoading(true);
    setError(null);
    try {
      const next = await getAuthAdapter().register(credentials);
      setSession(next);
      return true;
    } catch (err: unknown) {
      setError(normalizeError(err).message);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      await getAuthAdapter().logout();
      setSession(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const requestPasswordRecovery = useCallback(async (email: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await getAuthAdapter().requestPasswordRecovery(email);
      return result.message;
    } catch (err: unknown) {
      setError(normalizeError(err).message);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!session) return;
    const latest = await profileService.getProfile(session.user.id, {
      authToken: session.sessionToken,
    });
    if (latest) {
      setSession((prev) => (prev ? { ...prev, profile: latest } : null));
    }
  }, [session]);

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile: session?.profile ?? null,
      isAuthenticated: Boolean(session),
      isLoading,
      error,
      login,
      register,
      logout,
      requestPasswordRecovery,
      refreshProfile,
      clearError,
    }),
    [
      session,
      isLoading,
      error,
      login,
      register,
      logout,
      requestPasswordRecovery,
      refreshProfile,
      clearError,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
