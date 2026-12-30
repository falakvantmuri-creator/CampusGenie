export interface AppConfig {
  readonly appName: string;
  readonly apiBaseUrl: string;
  readonly dataSourceMode: 'mock' | 'api';
  readonly chatAdapterMode: 'mock' | 'api';
  readonly defaultRoute: string;
  readonly requestTimeoutMs: number;
  readonly maxMessageLength: number;
  readonly maxTitleLength: number;
  readonly supportedLanguages: readonly string[];
}

const viteEnv = import.meta.env as Partial<ImportMetaEnv> & Record<string, string | undefined> | undefined;

const parsedTimeout = Number(viteEnv?.VITE_API_TIMEOUT_MS ?? 10000);

function resolveChatAdapterMode(): 'mock' | 'api' {
  if (viteEnv?.VITE_CHAT_MODE === 'mock') return 'mock';
  if (viteEnv?.VITE_CHAT_MODE === 'api') return 'api';
  return typeof window !== 'undefined' ? 'api' : 'mock';
}

export const appConfig: AppConfig = {
  appName: 'CampusGenie',
  apiBaseUrl: viteEnv?.VITE_API_BASE_URL ?? '/api',
  dataSourceMode: viteEnv?.VITE_DATA_SOURCE === 'api' ? 'api' : 'mock',
  chatAdapterMode: resolveChatAdapterMode(),
  defaultRoute: '/',
  requestTimeoutMs:
    Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 10000,
  maxMessageLength: 4000,
  maxTitleLength: 120,
  supportedLanguages: ['en', 'hi', 'kn'] as const,
};

const FORBIDDEN_PUBLIC_KEYS = [
  'VITE_GEMINI_API_KEY',
  'VITE_MONGODB_URI',
  'VITE_PINECONE_API_KEY',
] as const;

/**
 * Verifies client-side environment configuration follows OWASP ASVS secret handling:
 * server-only credentials must never be exposed via VITE_* variables.
 */
export function validateClientEnv(
  env: Record<string, unknown> | undefined = viteEnv,
): { valid: boolean; issues: string[] } {
  const issues: string[] = [];
  if (!env) {
    return { valid: true, issues };
  }

  for (const key of FORBIDDEN_PUBLIC_KEYS) {
    const value = env[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      issues.push(`Secret variable ${key} must not be exposed to the browser.`);
    }
  }

  return { valid: issues.length === 0, issues };
}
