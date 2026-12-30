import crypto from 'node:crypto';

/**
 * Centralized server-side environment, Gemini, MongoDB Atlas, and Pinecone configuration.
 * Secrets stay exclusively on the server and are never exposed in API responses
 * or client-side Vite bundles.
 */

export const SUPPORTED_GEMINI_MODELS = [
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
] as const;

export type SupportedGeminiModel = (typeof SUPPORTED_GEMINI_MODELS)[number];

export const DEFAULT_GEMINI_MODEL: SupportedGeminiModel = 'gemini-helium';

export const SUPPORTED_EMBEDDING_MODELS = ['gemini-embedding-2'] as const;
export type SupportedEmbeddingModel = (typeof SUPPORTED_EMBEDDING_MODELS)[number];
export const DEFAULT_EMBEDDING_MODEL: SupportedEmbeddingModel = 'gemini-embedding-2';
export const DEFAULT_EMBEDDING_DIMENSIONS = 768;

export interface ServerEnvConfig {
  readonly nodeEnv: string;
  readonly port: number;
  readonly hasGeminiKey: boolean;
  readonly geminiModel: SupportedGeminiModel;
  readonly geminiTimeoutMs: number;
  readonly aiMaxInputLength: number;
  readonly aiMaxContextMessages: number;
  readonly aiMaxContextChars: number;
  readonly aiMaxOutputChars: number;
  readonly aiMaxRetries: number;
  readonly aiRateLimitMax: number;
  readonly aiRateLimitWindowMs: number;
  readonly ragTopK: number;
  readonly ragMinScore: number;
  readonly ragMaxContextChars: number;
  readonly mongoUriConfigured: boolean;
  readonly mongoDbName?: string;
  readonly pineconeKeyConfigured: boolean;
  readonly pineconeIndexName?: string;
  readonly pineconeIndexHost?: string;
  readonly pineconeTimeoutMs?: number;
  readonly embeddingModel?: SupportedEmbeddingModel;
  readonly embeddingDimensions?: number;
  readonly corsAllowedOrigins?: readonly string[];
}

let ephemeralAuthSecret: string | null = null;

function parsePositiveInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return Math.min(Math.max(Math.floor(parsed), min), max);
}

export function resolveGeminiModel(raw: string | undefined): SupportedGeminiModel {
  const candidate = raw?.trim();
  if (
    candidate &&
    (SUPPORTED_GEMINI_MODELS as readonly string[]).includes(candidate)
  ) {
    return candidate as SupportedGeminiModel;
  }
  return DEFAULT_GEMINI_MODEL;
}

export function resolveEmbeddingModel(
  raw: string | undefined,
): SupportedEmbeddingModel {
  const candidate = raw?.trim();
  if (
    candidate &&
    (SUPPORTED_EMBEDDING_MODELS as readonly string[]).includes(candidate)
  ) {
    return candidate as SupportedEmbeddingModel;
  }
  return DEFAULT_EMBEDDING_MODEL;
}

function normalizeOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function resolveCorsAllowedOrigins(
  rawList: string | undefined,
  appUrl: string | undefined,
): readonly string[] {
  const origins = new Set<string>();
  const addCandidate = (value: string | undefined) => {
    if (!value) return;
    const normalized = normalizeOrigin(value);
    if (normalized) {
      origins.add(normalized);
    }
  };

  if (rawList) {
    for (const part of rawList.split(',')) {
      addCandidate(part);
    }
  }
  addCandidate(appUrl);
  return Array.from(origins);
}

function parsePineconeIndexConfig(
  rawIndex: string | undefined,
  rawHost: string | undefined,
): { indexName: string; indexHost?: string } {
  const trimmedIndex = rawIndex?.trim() || '';
  const trimmedHost = rawHost?.trim() || undefined;

  if (!trimmedIndex) {
    return { indexName: 'campusgenie-knowledge', indexHost: trimmedHost };
  }

  if (/^https?:\/\//i.test(trimmedIndex) || trimmedIndex.includes('.pinecone.io')) {
    const hostUrl = /^https?:\/\//i.test(trimmedIndex)
      ? trimmedIndex
      : `https://${trimmedIndex}`;
    try {
      const parsed = new URL(hostUrl);
      const firstLabel = parsed.hostname.split('.')[0] ?? '';
      const extractedName = firstLabel.replace(/-[a-z0-9]{6,10}$/, '') || firstLabel;
      return {
        indexName: extractedName,
        indexHost: trimmedHost ?? parsed.origin,
      };
    } catch {
      return { indexName: trimmedIndex, indexHost: trimmedHost };
    }
  }

  return { indexName: trimmedIndex, indexHost: trimmedHost };
}

/**
 * Returns non-secret server configuration safe for diagnostics and orchestration.
 */
export function readServerEnv(): ServerEnvConfig {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const defaultPort = nodeEnv === 'production' ? parsePositiveInt(process.env.PORT, 8080, 1, 65535) : 3000;
  const pineconeIndexConfig = parsePineconeIndexConfig(
    process.env.PINECONE_INDEX,
    process.env.PINECONE_INDEX_HOST,
  );
  return {
    nodeEnv,
    port: nodeEnv === 'production' ? parsePositiveInt(process.env.PORT, 8080, 1, 65535) : 3000,
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    geminiModel: resolveGeminiModel(process.env.GEMINI_MODEL),
    geminiTimeoutMs: parsePositiveInt(process.env.GEMINI_TIMEOUT_MS, 20000, 1000, 60000),
    aiMaxInputLength: parsePositiveInt(process.env.AI_MAX_INPUT_LENGTH, 4000, 100, 8000),
    aiMaxContextMessages: parsePositiveInt(process.env.AI_MAX_CONTEXT_MESSAGES, 6, 0, 20),
    aiMaxContextChars: parsePositiveInt(process.env.AI_MAX_CONTEXT_CHARS, 6000, 500, 20000),
    aiMaxOutputChars: parsePositiveInt(process.env.AI_MAX_OUTPUT_CHARS, 16000, 500, 32000),
    aiMaxRetries: parsePositiveInt(process.env.AI_MAX_RETRIES, 1, 0, 3),
    aiRateLimitMax: parsePositiveInt(process.env.AI_RATE_LIMIT_MAX, 20, 1, 500),
    aiRateLimitWindowMs: parsePositiveInt(
      process.env.AI_RATE_LIMIT_WINDOW_MS,
      60000,
      1000,
      3600000,
    ),
    ragTopK: parsePositiveInt(process.env.RAG_TOP_K, 4, 1, 10),
    ragMinScore: (() => {
      const parsed = Number(process.env.RAG_MIN_SCORE);
      return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : 0.15;
    })(),
    ragMaxContextChars: parsePositiveInt(process.env.RAG_MAX_CONTEXT_CHARS, 4000, 500, 12000),
    mongoUriConfigured: Boolean(process.env.MONGODB_URI?.trim()),
    mongoDbName: process.env.MONGODB_DB_NAME?.trim() || 'campusgenie',
    pineconeKeyConfigured: Boolean(process.env.PINECONE_API_KEY?.trim()),
    pineconeIndexName: pineconeIndexConfig.indexName,
    pineconeIndexHost: pineconeIndexConfig.indexHost,
    pineconeTimeoutMs: parsePositiveInt(process.env.PINECONE_TIMEOUT_MS, 15000, 1000, 60000),
    embeddingModel: resolveEmbeddingModel(process.env.GEMINI_EMBEDDING_MODEL),
    embeddingDimensions: parsePositiveInt(
      process.env.PINECONE_EMBEDDING_DIMENSION,
      DEFAULT_EMBEDDING_DIMENSIONS,
      64,
      3072,
    ),
    corsAllowedOrigins: resolveCorsAllowedOrigins(
      process.env.CORS_ALLOWED_ORIGINS,
      process.env.APP_URL,
    ),
  };
}

/**
 * Internal server-only secret accessor for Gemini.
 * Never serialize, log, or return this value in HTTP responses.
 */
export function getGeminiApiKey(): string | undefined {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key && key.length > 0 ? key : undefined;
}

/**
 * Internal server-only secret accessor for MongoDB Atlas.
 * Never serialize, log, or return this value in HTTP responses.
 */
export function getMongoUri(): string | undefined {
  const uri = process.env.MONGODB_URI?.trim();
  return uri && uri.length > 0 ? uri : undefined;
}

/**
 * Internal server-only secret accessor for Pinecone.
 * Never serialize, log, or return this value in HTTP responses.
 */
export function getPineconeApiKey(): string | undefined {
  const key = process.env.PINECONE_API_KEY?.trim();
  return key && key.length > 0 ? key : undefined;
}

/**
 * Internal server-only session signing secret with an in-memory CSPRNG fallback.
 */
export function getAuthSessionSecret(): string {
  const configured = process.env.AUTH_SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (!ephemeralAuthSecret) {
    ephemeralAuthSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralAuthSecret;
}
