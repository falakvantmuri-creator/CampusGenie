import assert from 'node:assert/strict';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { DocumentRecord, EntityId } from '@/src/types';
import type { GeminiClientAdapter } from '../server/ai/types';
import { createApiApp } from '../server/app';
import { issueSignedStudentToken } from '../server/auth/token';
import { readServerEnv, type ServerEnvConfig } from '../server/config/env';
import type { DocumentMetadataStore } from '../server/db/types';
import {
  createEmbeddingService,
  prepareEmbeddingText,
  preparePineconeVectors,
  type EmbeddingClientAdapter,
  type PreparedPineconeVector,
} from '../server/embeddings';
import type { EventCatalogAdapter } from '../server/events/types';
import {
  createPineconeClientManager,
  resolveCollegeNamespace,
  sanitizePineconeErrorMessage,
  validatePineconeIndexName,
  type PineconeHealthStatus,
  type PineconeIndexManager,
  type PineconeScoredMatch,
  type PineconeVectorStoreAdapter,
} from '../server/pinecone';
import { createMockDocumentMetadataStore } from '../server/routes/documents';

function buildTestConfig(overrides: Partial<ServerEnvConfig> = {}): ServerEnvConfig {
  return {
    nodeEnv: 'test',
    port: 3000,
    hasGeminiKey: true,
    geminiModel: 'gemini-helium',
    geminiTimeoutMs: 5000,
    aiMaxInputLength: 4000,
    aiMaxContextMessages: 6,
    aiMaxContextChars: 6000,
    aiMaxOutputChars: 16000,
    aiMaxRetries: 1,
    aiRateLimitMax: 100,
    aiRateLimitWindowMs: 60000,
    ragTopK: 4,
    ragMinScore: 0.2,
    ragMaxContextChars: 4000,
    mongoUriConfigured: false,
    mongoDbName: 'campusgenie_test',
    pineconeKeyConfigured: true,
    pineconeIndexName: 'campusgenie-knowledge',
    pineconeTimeoutMs: 5000,
    embeddingModel: 'gemini-embedding-2',
    embeddingDimensions: 8,
    ...overrides,
  };
}

/**
 * Deterministic 8-dimensional bag-of-topics embedding mock so cosine similarity
 * reflects real semantic topic overlap across tests without network calls.
 */
function embedTextDeterministically(text: string, dimensions = 8): number[] {
  const lower = text.toLowerCase();
  const vec = new Array<number>(dimensions).fill(0.05);
  const buckets: Array<[string[], number]> = [
    [['library', 'book', 'borrowing', 'fine', 'loan'], 0],
    [['exam', 'hall', 'admit', 'attendance', 'calculator', 'rule'], 1],
    [['hostel', 'curfew', 'mess', 'dorm', 'warden'], 2],
    [['scholarship', 'tuition', 'fee', 'waiver', 'grant'], 3],
    [['calendar', 'semester', 'holiday', 'vacation', 'break'], 4],
    [['syllabus', 'algorithm', 'graph', 'sorting', 'credit'], 5],
    [['revaluation', 'grade', 'recheck', 'transcript'], 6],
    [['campus', 'college', 'student', 'id card', 'office'], 7],
  ];

  for (const [keywords, idx] of buckets) {
    for (const kw of keywords) {
      if (lower.includes(kw)) {
        vec[idx % dimensions] += 1;
      }
    }
  }
  return vec;
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function createInMemoryPineconeStore(
  indexName = 'campusgenie-knowledge',
): PineconeVectorStoreAdapter & {
  listNamespaceVectors(namespace: string): PreparedPineconeVector[];
} {
  const namespaces = new Map<string, Map<string, PreparedPineconeVector>>();

  function getNs(ns: string) {
    let map = namespaces.get(ns);
    if (!map) {
      map = new Map();
      namespaces.set(ns, map);
    }
    return map;
  }

  return {
    indexName,
    listNamespaceVectors(ns: string) {
      return Array.from(getNs(ns).values());
    },
    async upsertVectors({ namespace, vectors }) {
      const map = getNs(namespace);
      for (const vec of vectors) {
        map.set(vec.id, vec);
      }
    },
    async queryVectors({ namespace, vector, topK, filter }) {
      const map = namespaces.get(namespace);
      if (!map) return [];
      const matches: PineconeScoredMatch[] = [];

      for (const record of map.values()) {
        if (record.metadata.collegeId !== filter.collegeId.$eq) continue;
        if (record.metadata.status !== filter.status.$eq) continue;
        if (filter.category && record.metadata.category !== filter.category.$eq) {
          continue;
        }
        if (
          filter.documentId &&
          record.metadata.documentId !== filter.documentId.$eq
        ) {
          continue;
        }
        matches.push({
          id: record.id,
          score: cosineSimilarity(vector, record.values),
          metadata: { ...record.metadata },
        });
      }

      matches.sort((a, b) => b.score - a.score);
      return matches.slice(0, topK);
    },
    async deleteVectorsByIds({ namespace, ids }) {
      const map = getNs(namespace);
      for (const id of ids) {
        map.delete(id);
      }
    },
    async deleteVectorsByDocument({ namespace, collegeId, documentId, ids }) {
      const map = getNs(namespace);
      if (ids && ids.length > 0) {
        for (const id of ids) map.delete(id);
        return;
      }
      for (const [id, rec] of map.entries()) {
        if (
          rec.metadata.collegeId === collegeId &&
          rec.metadata.documentId === documentId
        ) {
          map.delete(id);
        }
      }
    },
  };
}

async function startTestApp(app: ReturnType<typeof createApiApp>): Promise<{
  server: http.Server;
  baseUrl: string;
}> {
  const server = await new Promise<http.Server>((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

describe('Stage 19 — Pinecone Integration and Complete RAG Database Connectivity', () => {
  it('validates Pinecone configuration, index compatibility, health checks, and secret redaction', async () => {
    const origKey = process.env.PINECONE_API_KEY;
    const origIdx = process.env.PINECONE_INDEX;
    const origDim = process.env.PINECONE_EMBEDDING_DIMENSION;

    try {
      delete process.env.PINECONE_API_KEY;
      const unconfigured = readServerEnv();
      assert.equal(unconfigured.pineconeKeyConfigured, false);
      assert.equal(unconfigured.embeddingModel, 'gemini-embedding-2');
      assert.equal(unconfigured.embeddingDimensions, 768);

      process.env.PINECONE_API_KEY = 'pcsk_test_secret_12345';
      process.env.PINECONE_INDEX = 'campusgenie-knowledge';
      process.env.PINECONE_EMBEDDING_DIMENSION = '768';
      const configured = readServerEnv();
      assert.equal(configured.pineconeKeyConfigured, true);
      assert.equal(configured.pineconeIndexName, 'campusgenie-knowledge');
      assert.equal(configured.embeddingDimensions, 768);

      assert.equal(validatePineconeIndexName('campusgenie-knowledge'), 'campusgenie-knowledge');
      assert.throws(() => validatePineconeIndexName('../Bad_Index'), /Invalid Pinecone index/);
      assert.equal(resolveCollegeNamespace('college_alpha'), 'college-college_alpha');
      assert.throws(() => resolveCollegeNamespace('bad$ns'), /Invalid college ID/);

      const sanitized = sanitizePineconeErrorMessage(
        new Error('Auth failed with pcsk_abc123SECRET and AIzaSyDummyKey99999'),
      );
      assert.equal(sanitized.includes('pcsk_abc123SECRET'), false);
      assert.equal(sanitized.includes('AIzaSyDummyKey99999'), false);
      assert.match(sanitized, /\[REDACTED_PINECONE_KEY\]/);

      // Healthy matching dimension index
      const okManager = createPineconeClientManager(
        buildTestConfig({ embeddingDimensions: 768 }),
        {
          apiKey: 'pcsk_test_secret_12345',
          clientFactory: () =>
            ({
              describeIndex: async () => ({ dimension: 768 }),
              index: () => ({
                describeIndexStats: async () => ({
                  dimension: 768,
                  totalRecordCount: 42,
                }),
              }),
            }) as never,
        },
      );
      const okHealth = await okManager.verifyConnection();
      assert.equal(okHealth.connected, true);
      assert.equal(okHealth.dimensionsMatched, true);
      assert.equal(okHealth.totalVectorCount, 42);

      // Dimension mismatch detection
      const mismatchManager = createPineconeClientManager(
        buildTestConfig({ embeddingDimensions: 768 }),
        {
          apiKey: 'pcsk_test_secret_12345',
          clientFactory: () =>
            ({
              describeIndex: async () => ({ dimension: 1536 }),
              index: () => ({
                describeIndexStats: async () => ({
                  dimension: 1536,
                  totalRecordCount: 10,
                }),
              }),
            }) as never,
        },
      );
      await assert.rejects(
        () => mismatchManager.verifyConnection(),
        /does not match configured embedding dimension/,
      );
      const mismatchHealth = await mismatchManager.pingHealth();
      assert.equal(mismatchHealth.connected, false);
      assert.equal(mismatchHealth.dimensionsMatched, false);
    } finally {
      if (origKey === undefined) delete process.env.PINECONE_API_KEY;
      else process.env.PINECONE_API_KEY = origKey;
      if (origIdx === undefined) delete process.env.PINECONE_INDEX;
      else process.env.PINECONE_INDEX = origIdx;
      if (origDim === undefined) delete process.env.PINECONE_EMBEDDING_DIMENSION;
      else process.env.PINECONE_EMBEDDING_DIMENSION = origDim;
    }
  });

  it('generates and validates normalized Gemini embeddings, retries transient errors, and prepares Pinecone vectors', async () => {
    assert.throws(() => prepareEmbeddingText('   '), /cannot be empty/);
    assert.equal(prepareEmbeddingText('  Hello \u0000 world  '), 'Hello world');

    let attempts = 0;
    const retryingAdapter: EmbeddingClientAdapter = {
      async embedTexts(req) {
        attempts += 1;
        if (attempts === 1) {
          const err = new Error('503 Service Unavailable');
          throw err;
        }
        return {
          model: req.model,
          dimensions: req.dimensions,
          vectors: req.texts.map((text) =>
            embedTextDeterministically(text, req.dimensions),
          ),
        };
      },
    };

    const embeddingService = createEmbeddingService({
      adapter: retryingAdapter,
      config: buildTestConfig({ embeddingDimensions: 8, aiMaxRetries: 1 }),
    });

    const queryVec = await embeddingService.embedQuery('library borrowing rule');
    assert.equal(attempts, 2);
    assert.equal(queryVec.length, 8);
    const norm = Math.sqrt(queryVec.reduce((sum, x) => sum + x * x, 0));
    assert.ok(Math.abs(norm - 1) < 0.001);

    // Rejects mismatched embedding dimensions
    const badDimService = createEmbeddingService({
      adapter: {
        async embedTexts(req) {
          return {
            model: req.model,
            dimensions: req.dimensions,
            vectors: [[0.1, 0.2, 0.3]],
          };
        },
      },
      config: buildTestConfig({ embeddingDimensions: 8, aiMaxRetries: 0 }),
    });
    await assert.rejects(
      () => badDimService.embedQuery('test'),
      /Embedding dimension mismatch/,
    );

    const vectors = preparePineconeVectors(
      [
        {
          id: 'doc-1-c1',
          text: 'Library books can be borrowed for 14 days.',
          metadata: {
            collegeId: 'college-a',
            documentId: 'doc-1',
            chunkId: 'doc-1-c1',
            category: 'handbook',
            documentTitle: 'Student Handbook',
            sourceFilename: 'student_handbook.md',
            documentVersion: '1.0',
            status: 'active',
            contentType: 'text/markdown',
            chunkIndex: 0,
            charStart: 0,
            charEnd: 42,
            page: 3,
            section: 'Library Rules',
          },
        },
      ],
      [queryVec],
    );

    assert.equal(vectors[0].id, 'college-a::doc-1::v1.0::doc-1-c1');
    assert.equal(vectors[0].metadata.sourceFilename, 'student_handbook.md');
    assert.equal(vectors[0].metadata.page, 3);
    assert.equal(vectors[0].metadata.section, 'Library Rules');
  });

  it('ingests, updates, deletes, and queries documents across MongoDB metadata + Pinecone vectors with strict tenant isolation', async () => {
    const vectorStore = createInMemoryPineconeStore('campusgenie-knowledge');
    const documentStore: DocumentMetadataStore = createMockDocumentMetadataStore();

    const pineconeManager: PineconeIndexManager = {
      indexName: 'campusgenie-knowledge',
      expectedDimensions: 8,
      async verifyConnection(): Promise<PineconeHealthStatus> {
        return {
          configured: true,
          connected: true,
          indexName: 'campusgenie-knowledge',
          expectedDimensions: 8,
          actualDimensions: 8,
          dimensionsMatched: true,
        };
      },
      async pingHealth(): Promise<PineconeHealthStatus> {
        return {
          configured: true,
          connected: true,
          indexName: 'campusgenie-knowledge',
          expectedDimensions: 8,
          actualDimensions: 8,
          dimensionsMatched: true,
        };
      },
      getVectorStore() {
        return vectorStore;
      },
      async close() {},
    };

    const embeddingAdapter: EmbeddingClientAdapter = {
      async embedTexts(req) {
        return {
          model: req.model,
          dimensions: req.dimensions,
          vectors: req.texts.map((text) =>
            embedTextDeterministically(text, req.dimensions),
          ),
        };
      },
    };

    let geminiCalls = 0;
    const geminiAdapter: GeminiClientAdapter = {
      async generateText(params) {
        geminiCalls += 1;
        assert.match(params.systemInstruction, /<retrieved_college_context_untrusted_data>/);
        return {
          text: 'Students may borrow up to 4 library books for 14 days [1] (Page 1).',
          model: params.model,
        };
      },
    };

    const studentCollegeMap = new Map<string, EntityId | null>([
      ['user-college-a', 'college-a'],
      ['user-college-b', 'college-b'],
      ['user-unassigned', null],
    ]);

    const eventAdapter: EventCatalogAdapter = {
      async resolveCollegeId(userId) {
        return userId ? (studentCollegeMap.get(userId) ?? null) : null;
      },
      async getCollegeName(collegeId) {
        return collegeId === 'college-a' ? 'Alpha College' : 'Beta College';
      },
      async listRawByCollege() {
        return [];
      },
      async getRawById() {
        return null;
      },
    };

    const config = buildTestConfig({ embeddingDimensions: 8 });
    const app = createApiApp({
      config,
      pineconeManager,
      embeddingAdapter,
      adapter: geminiAdapter,
      documentStore,
      eventAdapter,
    });

    const tokenA = issueSignedStudentToken('user-college-a').token;
    const tokenB = issueSignedStudentToken('user-college-b').token;
    const tokenUnassigned = issueSignedStudentToken('user-unassigned').token;

    const { server, baseUrl } = await startTestApp(app);
    try {
      // 1. Health endpoint reflects live Pinecone connectivity
      const healthRes = await fetch(`${baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);
      const health = (await healthRes.json()) as {
        services: { pineconeConfigured: boolean; pineconeConnected?: boolean };
      };
      assert.equal(health.services.pineconeConfigured, true);
      assert.equal(health.services.pineconeConnected, true);

      // 2. Unauthorized document ingestion & cross-college upload blocked
      const unauthIngest = await fetch(`${baseUrl}/api/documents/ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentTitle: 'Unauthorized Doc',
          filename: 'doc.txt',
          category: 'handbook',
          textContent: 'Unauthorized content',
        }),
      });
      assert.equal(unauthIngest.status, 401);

      const foreignIngest = await fetch(`${baseUrl}/api/documents/ingest`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          collegeId: 'college-b',
          documentTitle: 'Cross College Doc',
          filename: 'cross.txt',
          category: 'handbook',
          textContent: 'Cross tenant content should be rejected with 403.',
        }),
      });
      assert.equal(foreignIngest.status, 403);

      // 3. Ingest document for College A
      const ingestRes = await fetch(`${baseUrl}/api/documents/ingest`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          documentTitle: 'Alpha Library Handbook',
          filename: 'alpha_library.md',
          mimeType: 'text/markdown',
          category: 'handbook',
          version: '1.0',
          textContent:
            '# Library Borrowing Rules\nStudents may borrow up to 4 library books for 14 days with a valid ID card. Late returns incur a fine.',
        }),
      });
      assert.equal(ingestRes.status, 201);
      const ingested = (await ingestRes.json()) as {
        data: {
          document: DocumentRecord;
          vectorIds: string[];
          chunkCount: number;
        };
      };
      assert.equal(ingested.data.document.status, 'approved');
      assert.equal(ingested.data.document.collegeId, 'college-a');
      assert.ok(ingested.data.chunkCount >= 1);
      const docId = ingested.data.document.id;
      const oldVectorIds = ingested.data.vectorIds;
      assert.equal(
        vectorStore.listNamespaceVectors('college-college-a').length,
        oldVectorIds.length,
      );

      // 4. Duplicate ingestion of same title+version returns 409 CONFLICT
      const dupRes = await fetch(`${baseUrl}/api/documents/ingest`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          documentTitle: 'Alpha Library Handbook',
          filename: 'alpha_library.md',
          mimeType: 'text/markdown',
          category: 'handbook',
          version: '1.0',
          textContent:
            '# Library Borrowing Rules\nStudents may borrow up to 4 library books for 14 days.',
        }),
      });
      assert.equal(dupRes.status, 409);

      // 5. Failed ingestion records 'failed' status in MongoDB and leaves Pinecone clean
      const badIngestRes = await fetch(`${baseUrl}/api/documents/ingest`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          documentTitle: 'Empty Doc',
          filename: 'empty.txt',
          category: 'notice',
          textContent: '   ',
        }),
      });
      assert.equal(badIngestRes.status, 400);
      const docsAfterBad = await documentStore.listByCollege('college-a');
      const failedDoc = docsAfterBad.find((d) => d.documentName === 'Empty Doc');
      assert.equal(failedDoc?.status, 'failed');

      // 6. Grounded RAG query from College A succeeds with citation-free text & accurate source attribution
      const askA = await fetch(`${baseUrl}/api/knowledge/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          question: 'What are the library book borrowing rules?',
        }),
      });
      assert.equal(askA.status, 200);
      const ragA = (await askA.json()) as {
        found: boolean;
        content: string;
        hasEvidence: boolean;
        sourceCount: number;
        attribution: Array<{
          documentId: string;
          documentTitle: string;
          sourceFilename?: string;
          page?: number;
        }>;
      };
      assert.equal(ragA.found, true);
      assert.equal(ragA.hasEvidence, true);
      assert.ok(ragA.sourceCount >= 1);
      assert.doesNotMatch(ragA.content, /\[1\]|\(Page 1\)/);
      assert.equal(ragA.attribution[0].documentId, docId);
      assert.equal(ragA.attribution[0].sourceFilename, 'alpha_library.md');
      assert.equal(ragA.attribution[0].page, 1);

      // 7. Cross-college isolation: College B & unassigned students get NO evidence and Gemini is not called
      const callsBeforeIsolation = geminiCalls;
      const askB = await fetch(`${baseUrl}/api/knowledge/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenB}`,
        },
        body: JSON.stringify({
          question: 'What are the library book borrowing rules?',
          collegeId: 'college-a', // Spoofed foreign collegeId ignored/blocked
        }),
      });
      assert.equal(askB.status, 200);
      const ragB = (await askB.json()) as {
        found: boolean;
        hasEvidence: boolean;
        sourceCount: number;
        attribution: unknown[];
      };
      assert.equal(ragB.found, false);
      assert.equal(ragB.hasEvidence, false);
      assert.equal(ragB.sourceCount, 0);
      assert.equal(ragB.attribution.length, 0);

      const askUnassigned = await fetch(`${baseUrl}/api/knowledge/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenUnassigned}`,
        },
        body: JSON.stringify({
          question: 'What are the library rules?',
        }),
      });
      assert.equal(askUnassigned.status, 200);
      const ragUnassigned = (await askUnassigned.json()) as {
        found: boolean;
        content: string;
      };
      assert.equal(ragUnassigned.found, false);
      assert.match(ragUnassigned.content, /associated with a college/i);
      assert.equal(geminiCalls, callsBeforeIsolation);

      // 8. Empty query results (topic mismatch above threshold) return safe fallback with zero attribution
      const askEmpty = await fetch(`${baseUrl}/api/knowledge/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          question: 'What is the hostel curfew timing?',
          category: 'calendar',
        }),
      });
      assert.equal(askEmpty.status, 200);
      const ragEmpty = (await askEmpty.json()) as {
        found: boolean;
        sourceCount: number;
        attribution: unknown[];
      };
      assert.equal(ragEmpty.found, false);
      assert.equal(ragEmpty.sourceCount, 0);
      assert.equal(ragEmpty.attribution.length, 0);
      assert.equal(geminiCalls, callsBeforeIsolation);

      // 9. Document update replaces Pinecone vectors cleanly and removes superseded IDs
      const updateRes = await fetch(`${baseUrl}/api/documents/${docId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          documentTitle: 'Alpha Library Handbook',
          filename: 'alpha_library_v2.md',
          mimeType: 'text/markdown',
          category: 'handbook',
          version: '2.0',
          textContent:
            '# Library Rules Updated\nStudents may borrow up to 6 library books for 21 days with zero fine on Sundays.',
        }),
      });
      assert.equal(updateRes.status, 200);
      const updatedBody = (await updateRes.json()) as {
        data: { document: DocumentRecord; vectorIds: string[] };
      };
      assert.equal(updatedBody.data.document.version, '2.0');
      const nsVectors = vectorStore.listNamespaceVectors('college-college-a');
      for (const oldId of oldVectorIds) {
        assert.equal(
          nsVectors.some((v) => v.id === oldId),
          false,
          'Old version vector ID must be removed after update',
        );
      }
      assert.ok(nsVectors.some((v) => v.id === updatedBody.data.vectorIds[0]));

      // 10. Document deletion removes vectors from Pinecone and marks MongoDB record inactive
      const foreignDelete = await fetch(`${baseUrl}/api/documents/${docId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(foreignDelete.status, 404);

      const deleteRes = await fetch(`${baseUrl}/api/documents/${docId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(deleteRes.status, 200);
      assert.equal(
        vectorStore.listNamespaceVectors('college-college-a').length,
        0,
      );
      const storedAfterDelete = await documentStore.getById(docId, 'college-a');
      assert.equal(storedAfterDelete?.status, 'inactive');

      // Query after deletion finds no evidence
      const askAfterDelete = await fetch(`${baseUrl}/api/knowledge/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          question: 'What are the library book borrowing rules?',
        }),
      });
      const ragDeleted = (await askAfterDelete.json()) as { found: boolean };
      assert.equal(ragDeleted.found, false);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });

  it('recovers safely when Pinecone retrieval fails and keeps Pinecone secrets/SDK server-only', async () => {
    const failingStore: PineconeVectorStoreAdapter = {
      indexName: 'campusgenie-knowledge',
      async upsertVectors() {},
      async queryVectors() {
        throw new Error('Pinecone network failure with pcsk_SECRET_LEAK');
      },
      async deleteVectorsByIds() {},
      async deleteVectorsByDocument() {},
    };

    const failingManager: PineconeIndexManager = {
      indexName: 'campusgenie-knowledge',
      expectedDimensions: 8,
      async verifyConnection() {
        return {
          configured: true,
          connected: false,
          indexName: 'campusgenie-knowledge',
          expectedDimensions: 8,
        };
      },
      async pingHealth() {
        return {
          configured: true,
          connected: false,
          indexName: 'campusgenie-knowledge',
          expectedDimensions: 8,
        };
      },
      getVectorStore() {
        return failingStore;
      },
      async close() {},
    };

    const app = createApiApp({
      config: buildTestConfig({ embeddingDimensions: 8 }),
      pineconeManager: failingManager,
      embeddingAdapter: {
        async embedTexts(req) {
          return {
            model: req.model,
            dimensions: req.dimensions,
            vectors: req.texts.map((t) => embedTextDeterministically(t, req.dimensions)),
          };
        },
      },
      adapter: {
        async generateText() {
          throw new Error('Gemini should not run when Pinecone fails');
        },
      },
    });

    const { server, baseUrl } = await startTestApp(app);
    try {
      const res = await fetch(`${baseUrl}/api/knowledge/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'What are library rules?' }),
      });
      assert.equal(res.status, 500);
      const bodyText = await res.text();
      assert.equal(bodyText.includes('pcsk_SECRET_LEAK'), false);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    }

    // Verify client bundle and AI orchestration remain free of Pinecone SDK/keys
    const envExample = fs.readFileSync(path.resolve('.env.example'), 'utf8');
    assert.match(envExample, /^PINECONE_API_KEY=$/m);
    assert.doesNotMatch(envExample, /VITE_PINECONE_API_KEY/);

    const walk = (dir: string, out: string[] = []): string[] => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
      }
      return out;
    };

    for (const file of walk(path.resolve('src'))) {
      const src = fs.readFileSync(file, 'utf8');
      assert.doesNotMatch(src, /@pinecone-database\/pinecone/);
      assert.doesNotMatch(src, /process\.env\.PINECONE_API_KEY/);
    }
    for (const file of walk(path.resolve('server/ai'))) {
      const src = fs.readFileSync(file, 'utf8');
      assert.doesNotMatch(src, /@pinecone-database\/pinecone/);
    }
  });
});
