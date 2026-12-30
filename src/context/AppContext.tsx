import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react';
import type { AuthModalMode } from '@/src/components/auth/AuthModal';
import { appConfig } from '@/src/config/app.config';

export interface AppState {
  authModalOpen: boolean;
  authModalMode: AuthModalMode;
  activeConversationId: string | null;
  preferredLanguage: string;
  toastMessage: string | null;
  globalError: string | null;
}

export type AppAction =
  | { type: 'OPEN_AUTH_MODAL'; mode: AuthModalMode }
  | { type: 'CLOSE_AUTH_MODAL' }
  | { type: 'SET_AUTH_MODE'; mode: AuthModalMode }
  | { type: 'SET_ACTIVE_CONVERSATION'; id: string | null }
  | { type: 'SET_PREFERRED_LANGUAGE'; language: string }
  | { type: 'SHOW_TOAST'; message: string }
  | { type: 'CLEAR_TOAST' }
  | { type: 'SET_GLOBAL_ERROR'; message: string | null };

export const INITIAL_APP_STATE: AppState = {
  authModalOpen: false,
  authModalMode: 'login',
  activeConversationId: null,
  preferredLanguage: appConfig.supportedLanguages[0],
  toastMessage: null,
  globalError: null,
};

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'OPEN_AUTH_MODAL':
      return {
        ...state,
        authModalOpen: true,
        authModalMode: action.mode,
      };
    case 'CLOSE_AUTH_MODAL':
      return {
        ...state,
        authModalOpen: false,
      };
    case 'SET_AUTH_MODE':
      return {
        ...state,
        authModalMode: action.mode,
      };
    case 'SET_ACTIVE_CONVERSATION':
      return {
        ...state,
        activeConversationId: action.id,
      };
    case 'SET_PREFERRED_LANGUAGE':
      return {
        ...state,
        preferredLanguage: appConfig.supportedLanguages.includes(action.language)
          ? action.language
          : state.preferredLanguage,
      };
    case 'SHOW_TOAST':
      return {
        ...state,
        toastMessage: action.message,
      };
    case 'CLEAR_TOAST':
      return {
        ...state,
        toastMessage: null,
      };
    case 'SET_GLOBAL_ERROR':
      return {
        ...state,
        globalError: action.message,
      };
    default:
      return state;
  }
}

export interface AppContextValue {
  state: AppState;
  dispatch: (action: AppAction) => void;
  openAuthModal: (mode: AuthModalMode) => void;
  closeAuthModal: () => void;
  setAuthMode: (mode: AuthModalMode) => void;
  setActiveConversation: (id: string | null) => void;
  setPreferredLanguage: (language: string) => void;
  showToast: (message: string) => void;
  clearGlobalError: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export interface AppProviderProps {
  children: ReactNode;
  initialState?: Partial<AppState>;
}

export function AppProvider({ children, initialState }: AppProviderProps) {
  const [state, dispatch] = useReducer(appReducer, {
    ...INITIAL_APP_STATE,
    ...initialState,
  });
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    dispatch({ type: 'SHOW_TOAST', message });
    toastTimerRef.current = window.setTimeout(() => {
      dispatch({ type: 'CLEAR_TOAST' });
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const openAuthModal = useCallback(
    (mode: AuthModalMode) => dispatch({ type: 'OPEN_AUTH_MODAL', mode }),
    [],
  );
  const closeAuthModal = useCallback(
    () => dispatch({ type: 'CLOSE_AUTH_MODAL' }),
    [],
  );
  const setAuthMode = useCallback(
    (mode: AuthModalMode) => dispatch({ type: 'SET_AUTH_MODE', mode }),
    [],
  );
  const setActiveConversation = useCallback(
    (id: string | null) => dispatch({ type: 'SET_ACTIVE_CONVERSATION', id }),
    [],
  );
  const setPreferredLanguage = useCallback(
    (language: string) =>
      dispatch({ type: 'SET_PREFERRED_LANGUAGE', language }),
    [],
  );
  const clearGlobalError = useCallback(
    () => dispatch({ type: 'SET_GLOBAL_ERROR', message: null }),
    [],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      state,
      dispatch,
      openAuthModal,
      closeAuthModal,
      setAuthMode,
      setActiveConversation,
      setPreferredLanguage,
      showToast,
      clearGlobalError,
    }),
    [
      state,
      openAuthModal,
      closeAuthModal,
      setAuthMode,
      setActiveConversation,
      setPreferredLanguage,
      showToast,
      clearGlobalError,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppState(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppState must be used within an AppProvider.');
  }
  return ctx;
}
