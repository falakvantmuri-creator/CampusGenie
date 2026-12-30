import { Pinecone } from '@pinecone-database/pinecone';
import { AiOrchestrationError } from '../ai/errors';
import {
  DEFAULT_EMBEDDING_DIMENSIONS,
  getPineconeApiKey,
  readServerEnv,
  type ServerEnvConfig,
} from '../config/env';
import type { PreparedPineconeVector } from '../embeddings/types';
import type {
  PineconeDocumentMatch,
  PineconeDocumentSchemaInfo,
  PineconeHealthStatus,
  PineconeIndexManager,
  PineconeQueryFilter,
  PineconeScoredMatch,
  PineconeVectorStoreAdapter,
} from './types';

const INDEX_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,43}[a-z0-9]?$/;
const SAFE_NAMESPACE_SEGMENT = /^[A-Za-z0-9_-]{1,128}$/;
const UPSERT_BATCH_SIZE = 100;
const DELETE_BATCH_SIZE = 200;

export function sanitizePineconeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  return raw
    .replace(/pcsk_[A-Za-z0-9_-]+/g, '[REDACTED_PINECONE_KEY]')
    .replace(/AIza[A-Za-z0-9_-]{10,}/g, '[REDACTED_API_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .trim();
}

export function validatePineconeIndexName(indexName: string | undefined): string {
  const trimmed = indexName?.trim() ?? '';
  if (!trimmed || !INDEX_NAME_PATTERN.test(trimmed)) {
    throw new AiOrchestrationError(
      'SERVICE_UNAVAILABLE',
      'Invalid Pinecone index name configuration.',
      { status: 503, retryable: false },
    );
  }
  return trimmed;
}

export function resolveCollegeNamespace(collegeId: string): string {
  const trimmed = collegeId?.trim() ?? '';
  if (!SAFE_NAMESPACE_SEGMENT.test(trimmed)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Invalid college ID for vector namespace scoping.',
      { status: 400 },
    );
  }
  return `college-${trimmed}`;
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  operationLabel: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new AiOrchestrationError(
          'TIMEOUT',
          `Pinecone ${operationLabel} timed out after ${timeoutMs}ms.`,
          { status: 504, retryable: true },
        ),
      );
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientPineconeError(err: unknown): boolean {
  if (err instanceof AiOrchestrationError) {
    return err.retryable;
  }
  const message =
    err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    message.includes('timeout') ||
    message.includes('econnreset') ||
    message.includes('etimedout') ||
    message.includes('503') ||
    message.includes('429') ||
    message.includes('rate limit')
  );
}

function mapPineconeError(err: unknown, contextLabel: string): AiOrchestrationError {
  if (err instanceof AiOrchestrationError) {
    return err;
  }
  const safeMsg = sanitizePineconeErrorMessage(err);
  const lower = safeMsg.toLowerCase();

  if (lower.includes('unauthorized') || lower.includes('401') || lower.includes('403')) {
    return new AiOrchestrationError(
      'SERVICE_UNAVAILABLE',
      'Pinecone authentication failed. Verify server credentials.',
      { status: 503, retryable: false },
    );
  }
  if (lower.includes('not found') || lower.includes('404')) {
    return new AiOrchestrationError(
      'SERVICE_UNAVAILABLE',
      'Configured Pinecone index was not found.',
      { status: 503, retryable: false },
    );
  }
  return new AiOrchestrationError(
    'SERVICE_UNAVAILABLE',
    `Pinecone ${contextLabel} failed: ${safeMsg || 'upstream service unavailable.'}`,
    { status: 503, retryable: isTransientPineconeError(err) },
  );
}

export interface CreatePineconeManagerOptions {
  apiKey?: string;
  clientFactory?: (apiKey: string) => Pinecone;
}

/**
 * Centralized Pinecone client and index connection manager with timeouts,
 * bounded retries, dimension compatibility verification, and secret redaction.
 */
export function createPineconeClientManager(
  config: ServerEnvConfig = readServerEnv(),
  options: CreatePineconeManagerOptions = {},
): PineconeIndexManager {
  const indexName = validatePineconeIndexName(
    config.pineconeIndexName ?? 'campusgenie-knowledge',
  );
  const expectedDimensions =
    config.embeddingDimensions ?? DEFAULT_EMBEDDING_DIMENSIONS;
  const timeoutMs = config.pineconeTimeoutMs ?? 15000;
  const maxRetries = Math.min(Math.max(config.aiMaxRetries ?? 1, 0), 2);

  let client: Pinecone | null = null;

  function ensureClient(): Pinecone {
    const apiKey = options.apiKey ?? getPineconeApiKey();
    if (!apiKey) {
      throw new AiOrchestrationError(
        'SERVICE_UNAVAILABLE',
        'Pinecone API key is not configured on the server.',
        { status: 503, retryable: false },
      );
    }
    if (!client) {
      client = options.clientFactory
        ? options.clientFactory(apiKey)
        : new Pinecone({ apiKey });
    }
    return client;
  }

  function getTargetIndex() {
    const pc = ensureClient();
    return pc.index({
      name: indexName,
      ...(config.pineconeIndexHost ? { host: config.pineconeIndexHost } : {}),
    });
  }

  async function runWithRetry<T>(
    label: string,
    fn: () => Promise<T>,
  ): Promise<T> {
    let attempt = 0;
    while (true) {
      try {
        return await withTimeout(fn(), timeoutMs, label);
      } catch (err: unknown) {
        if (!isTransientPineconeError(err) || attempt >= maxRetries) {
          throw mapPineconeError(err, label);
        }
        attempt += 1;
        await sleep(200 * attempt);
      }
    }
  }

  const SCHEMA_CACHE_TTL_MS = 60_000;
  let cachedSchema: {
    value: PineconeDocumentSchemaInfo | null;
    expiresAt: number;
  } | null = null;

  function extractDocumentSchema(
    desc: Record<string, unknown>,
    stats: { namespaces?: Record<string, { recordCount?: number }> },
  ): PineconeDocumentSchemaInfo | null {
    const schema = desc.schema as
      | { fields?: Record<string, Record<string, unknown>> }
      | undefined;
    const fields = schema?.fields;
    if (!fields || typeof fields !== 'object') {
      return null;
    }

    let embedField: string | undefined;
    let embedModel: string | undefined;
    let embedDimension: number | undefined;
    const textFields: string[] = [];

    for (const [fieldName, fieldDef] of Object.entries(fields)) {
      if (!fieldDef || typeof fieldDef !== 'object') continue;
      if (fieldDef.type !== 'string') continue;

      if (fieldDef.storeText !== false) {
        textFields.push(fieldName);
      }

      const embedDef = fieldDef.embed as Record<string, unknown> | undefined;
      if (!embedField && embedDef && typeof embedDef === 'object') {
        embedField = fieldName;
        if (typeof embedDef.model === 'string') {
          embedModel = embedDef.model;
        }
        if (typeof embedDef.dimension === 'number') {
          embedDimension = embedDef.dimension;
        }
      }
    }

    if (!embedField) {
      return null;
    }

    const titleField =
      textFields.find((f) => f === 'title') ??
      textFields.find((f) => f === 'documentTitle') ??
      textFields.find((f) => f === 'name') ??
      textFields.find((f) => f !== embedField && f.toLowerCase().includes('title')) ??
      textFields.find((f) => f !== embedField);

    const populatedNamespaces = Object.entries(stats.namespaces ?? {})
      .filter(([, nsInfo]) => (nsInfo?.recordCount ?? 0) > 0)
      .map(([nsName]) => nsName);

    const defaultNamespace = populatedNamespaces.includes('__default__')
      ? '__default__'
      : populatedNamespaces.includes('')
        ? ''
        : (populatedNamespaces[0] ?? '__default__');

    return {
      embedField,
      ...(embedModel ? { embedModel } : {}),
      ...(embedDimension !== undefined ? { embedDimension } : {}),
      textFields,
      ...(titleField ? { titleField } : {}),
      defaultNamespace,
      populatedNamespaces,
    };
  }

  async function resolveDocumentSchema(
    forceRefresh = false,
  ): Promise<PineconeDocumentSchemaInfo | null> {
    if (!forceRefresh && cachedSchema && Date.now() < cachedSchema.expiresAt) {
      return cachedSchema.value;
    }

    const pc = ensureClient();
    const [desc, stats] = await Promise.all([
      withTimeout(pc.describeIndex(indexName), timeoutMs, 'describeIndex'),
      withTimeout(
        getTargetIndex().describeIndexStats(),
        timeoutMs,
        'describeIndexStats',
      ),
    ]);

    const docSchema = extractDocumentSchema(
      desc as unknown as Record<string, unknown>,
      stats,
    );
    cachedSchema = {
      value: docSchema,
      expiresAt: Date.now() + SCHEMA_CACHE_TTL_MS,
    };
    return docSchema;
  }

  async function inspectHealth(): Promise<PineconeHealthStatus> {
    const hasKey = Boolean(options.apiKey ?? getPineconeApiKey());
    if (!hasKey) {
      return {
        configured: false,
        connected: false,
        indexName,
        expectedDimensions,
      };
    }

    try {
      const pc = ensureClient();
      const [desc, stats] = await Promise.all([
        withTimeout(pc.describeIndex(indexName), timeoutMs, 'describeIndex'),
        withTimeout(
          getTargetIndex().describeIndexStats(),
          timeoutMs,
          'describeIndexStats',
        ),
      ]);

      const docSchema = extractDocumentSchema(
        desc as unknown as Record<string, unknown>,
        stats,
      );
      cachedSchema = {
        value: docSchema,
        expiresAt: Date.now() + SCHEMA_CACHE_TTL_MS,
      };

      if (docSchema) {
        return {
          configured: true,
          connected: true,
          indexName,
          expectedDimensions: docSchema.embedDimension ?? expectedDimensions,
          ...(docSchema.embedDimension !== undefined
            ? { actualDimensions: docSchema.embedDimension }
            : {}),
          dimensionsMatched: true,
          schemaMode: 'documents',
          ...(docSchema.embedModel ? { embedModel: docSchema.embedModel } : {}),
          embedField: docSchema.embedField,
          ...(stats.totalRecordCount !== undefined
            ? { totalVectorCount: stats.totalRecordCount }
            : {}),
        };
      }

      const actualDimensions =
        typeof desc.dimension === 'number' ? desc.dimension : stats.dimension;
      const dimensionsMatched =
        typeof actualDimensions === 'number'
          ? actualDimensions === expectedDimensions
          : undefined;

      return {
        configured: true,
        connected: dimensionsMatched !== false,
        indexName,
        expectedDimensions,
        schemaMode: 'vector',
        ...(actualDimensions !== undefined ? { actualDimensions } : {}),
        ...(dimensionsMatched !== undefined ? { dimensionsMatched } : {}),
        ...(stats.totalRecordCount !== undefined
          ? { totalVectorCount: stats.totalRecordCount }
          : {}),
        ...(dimensionsMatched === false
          ? {
              error: `Pinecone index dimension (${actualDimensions}) does not match configured embedding dimension (${expectedDimensions}).`,
            }
          : {}),
      };
    } catch (err: unknown) {
      return {
        configured: true,
        connected: false,
        indexName,
        expectedDimensions,
        error: sanitizePineconeErrorMessage(err),
      };
    }
  }

  const vectorStore: PineconeVectorStoreAdapter = {
    indexName,

    async upsertVectors({
      namespace,
      vectors,
    }: {
      namespace: string;
      vectors: PreparedPineconeVector[];
    }): Promise<void> {
      if (vectors.length === 0) return;
      const idx = getTargetIndex().namespace(namespace);

      for (let i = 0; i < vectors.length; i += UPSERT_BATCH_SIZE) {
        const batch = vectors.slice(i, i + UPSERT_BATCH_SIZE);
        await runWithRetry('upsert', () =>
          idx.upsert({
            records: batch.map((item) => ({
              id: item.id,
              values: item.values,
              metadata: item.metadata,
            })),
          }),
        );
      }
    },

    async queryVectors({
      namespace,
      vector,
      topK,
      filter,
    }: {
      namespace: string;
      vector: number[];
      topK: number;
      filter: PineconeQueryFilter;
    }): Promise<PineconeScoredMatch[]> {
      if (vector.length !== expectedDimensions) {
        throw new AiOrchestrationError(
          'INVALID_REQUEST',
          `Query vector dimension mismatch: expected ${expectedDimensions}, got ${vector.length}.`,
          { status: 400 },
        );
      }

      const idx = getTargetIndex().namespace(namespace);
      const response = await runWithRetry('query', () =>
        idx.query({
          vector,
          topK,
          includeMetadata: true,
          filter,
        }),
      );

      return (response.matches ?? []).map((match) => ({
        id: match.id,
        score: typeof match.score === 'number' ? match.score : 0,
        metadata: match.metadata as Record<string, unknown> | undefined,
      }));
    },

    async getDocumentSchema(): Promise<PineconeDocumentSchemaInfo | null> {
      return resolveDocumentSchema(false);
    },

    async searchDocuments({
      namespace,
      query,
      topK,
      filter,
    }: {
      namespace: string;
      query: string;
      topK: number;
      filter?: Record<string, unknown>;
    }): Promise<{
      matches: PineconeDocumentMatch[];
      schema: PineconeDocumentSchemaInfo;
    }> {
      const schema = await resolveDocumentSchema(false);
      if (!schema) {
        throw new AiOrchestrationError(
          'SERVICE_UNAVAILABLE',
          'Pinecone index does not have an integrated-embedding document schema.',
          { status: 503, retryable: false },
        );
      }

      const candidateNamespaces: string[] = [];
      if (schema.populatedNamespaces.includes(namespace)) {
        candidateNamespaces.push(namespace);
      }
      if (!candidateNamespaces.includes(schema.defaultNamespace)) {
        candidateNamespaces.push(schema.defaultNamespace);
      }
      for (const ns of schema.populatedNamespaces) {
        if (!candidateNamespaces.includes(ns) && candidateNamespaces.length < 3) {
          candidateNamespaces.push(ns);
        }
      }

      const pc = ensureClient();
      const collected: PineconeDocumentMatch[] = [];

      for (const targetNs of candidateNamespaces) {
        const docIdx = pc.index({
          name: indexName,
          ...(config.pineconeIndexHost ? { host: config.pineconeIndexHost } : {}),
          namespace: targetNs,
        });

        const response = await runWithRetry('documents.search', () =>
          docIdx.documents.search({
            scoreBy: [
              {
                type: 'embed',
                field: schema.embedField,
                query,
              },
            ],
            topK,
            includeFields: ['*'],
            ...(filter ? { filter } : {}),
          }),
        );

        for (const match of response.matches ?? []) {
          const { _id, _score, _clauses: _ignoredClauses, ...rest } = match as Record<
            string,
            unknown
          >;
          collected.push({
            id: typeof _id === 'string' ? _id : String(_id ?? ''),
            score: typeof _score === 'number' && Number.isFinite(_score) ? _score : 0,
            fields: rest,
            namespace: targetNs,
          });
        }

        // If the college-specific namespace had matching documents, don't mix other namespaces.
        if (targetNs === namespace && collected.length > 0) {
          break;
        }
      }

      collected.sort((a, b) => b.score - a.score);
      return {
        matches: collected.slice(0, topK),
        schema,
      };
    },

    async deleteVectorsByIds({
      namespace,
      ids,
    }: {
      namespace: string;
      ids: string[];
    }): Promise<void> {
      const cleaned = Array.from(
        new Set(ids.map((id) => id.trim()).filter(Boolean)),
      );
      if (cleaned.length === 0) return;
      const idx = getTargetIndex().namespace(namespace);

      for (let i = 0; i < cleaned.length; i += DELETE_BATCH_SIZE) {
        const batch = cleaned.slice(i, i + DELETE_BATCH_SIZE);
        await runWithRetry('deleteMany', () => idx.deleteMany({ ids: batch }));
      }
    },

    async deleteVectorsByDocument({
      namespace,
      collegeId,
      documentId,
      ids,
    }: {
      namespace: string;
      collegeId: string;
      documentId: string;
      ids?: string[];
    }): Promise<void> {
      if (ids && ids.length > 0) {
        await this.deleteVectorsByIds({ namespace, ids });
        return;
      }

      const idx = getTargetIndex().namespace(namespace);
      await runWithRetry('deleteManyByFilter', () =>
        idx.deleteMany({
          filter: {
            collegeId: { $eq: collegeId },
            documentId: { $eq: documentId },
          },
        }),
      );
    },
  };

  return {
    indexName,
    expectedDimensions,

    async verifyConnection(): Promise<PineconeHealthStatus> {
      const status = await inspectHealth();
      if (!status.connected) {
        throw new AiOrchestrationError(
          'SERVICE_UNAVAILABLE',
          status.error ?? 'Unable to connect to Pinecone index.',
          { status: 503, retryable: false },
        );
      }
      return status;
    },

    async pingHealth(): Promise<PineconeHealthStatus> {
      return inspectHealth();
    },

    getVectorStore(): PineconeVectorStoreAdapter {
      return vectorStore;
    },

    async close(): Promise<void> {
      client = null;
    },
  };
}
