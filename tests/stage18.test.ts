import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { Db, IndexDescription, MongoClient } from 'mongodb';
import { createApiApp } from '../server/app';
import { hashPassword, verifyPassword } from '../server/auth';
import type { ServerEnvConfig } from '../server/config/env';
import {
  COLLECTIONS,
  createMongoRepositories,
  ensureDatabaseSchema,
  MongoConnectionManager,
  sanitizeDatabaseErrorMessage,
  seedDatabaseDefaultsIfEmpty,
  validateMongoConnectionUri,
} from '../server/db';

const MONGO_TEST_CONFIG: ServerEnvConfig = {
  port: 0,
  nodeEnv: 'test',
  hasGeminiKey: true,
  geminiModel: 'gemini-helium',
  geminiTimeoutMs: 5000,
  aiMaxInputLength: 4000,
  aiMaxContextMessages: 6,
  aiMaxContextChars: 6000,
  aiMaxOutputChars: 16000,
  aiMaxRetries: 0,
  aiRateLimitMax: 200,
  aiRateLimitWindowMs: 60_000,
  ragTopK: 4,
  ragMinScore: 0.2,
  ragMaxContextChars: 4000,
  mongoUriConfigured: true,
  mongoDbName: 'campusgenie_test',
  pineconeKeyConfigured: false,
};

/**
 * Lightweight in-memory MongoDB `Db` contract simulator used strictly in tests
 * to verify real `server/db/schemas.ts` & `server/db/repositories/*` queries,
 * unique constraints, projections, sorting, and cross-restart persistence
 * without requiring live internet Atlas credentials in CI.
 */
function createInMemoryMongoDb(): {
  db: Db;
  rawStore: Map<string, Array<Record<string, unknown>>>;
  indexes: Map<string, IndexDescription[]>;
} {
  const rawStore = new Map<string, Array<Record<string, unknown>>>();
  const indexes = new Map<string, IndexDescription[]>();

  const matchesFilter = (
    doc: Record<string, unknown>,
    filter: Record<string, unknown>,
  ): boolean => {
    for (const [key, expected] of Object.entries(filter)) {
      const actual = doc[key];
      if (
        expected &&
        typeof expected === 'object' &&
        !Array.isArray(expected)
      ) {
        const op = expected as Record<string, unknown>;
        if ('$ne' in op && actual === op.$ne) return false;
        if ('$regex' in op && typeof op.$regex === 'string') {
          const flags = typeof op.$options === 'string' ? op.$options : '';
          const regex = new RegExp(op.$regex, flags);
          if (typeof actual !== 'string' || !regex.test(actual)) return false;
        }
      } else if (actual !== expected) {
        return false;
      }
    }
    return true;
  };

  const applyProjection = (
    doc: Record<string, unknown>,
    projection?: Record<string, number>,
  ): Record<string, unknown> => {
    const clone = structuredClone(doc);
    if (!projection) return clone;
    const entries = Object.entries(projection);
    const hasInclude = entries.some(([, v]) => v === 1);
    if (hasInclude) {
      const out: Record<string, unknown> = {};
      if ('_id' in clone && projection._id !== 0) out._id = clone._id;
      for (const [k, v] of entries) {
        if (v === 1 && k in clone) out[k] = clone[k];
      }
      return out;
    }
    for (const [k, v] of entries) {
      if (v === 0) delete clone[k];
    }
    return clone;
  };

  const enforceUniqueIndexes = (
    colName: string,
    candidate: Record<string, unknown>,
    ignoreId?: unknown,
  ) => {
    const colIndexes = indexes.get(colName) ?? [];
    const rows = rawStore.get(colName) ?? [];
    for (const idx of colIndexes) {
      if (!idx.unique) continue;
      const keys = Object.keys(idx.key);
      const conflict = rows.some((row) => {
        if (ignoreId !== undefined && row._id === ignoreId) return false;
        return keys.every((k) => row[k] !== undefined && row[k] === candidate[k]);
      });
      if (conflict) {
        const err = new Error(`E11000 duplicate key error on ${colName}`);
        (err as Error & { code?: number }).code = 11000;
        throw err;
      }
    }
  };

  const makeCollection = (colName: string) => {
    if (!rawStore.has(colName)) rawStore.set(colName, []);
    const getRows = () => rawStore.get(colName)!;

    return {
      async createIndexes(defs: IndexDescription[]) {
        const existing = indexes.get(colName) ?? [];
        indexes.set(colName, [...existing, ...defs]);
        return defs.map((d) => d.name ?? 'idx');
      },
      async countDocuments(filter: Record<string, unknown> = {}) {
        return getRows().filter((r) => matchesFilter(r, filter)).length;
      },
      async findOne(
        filter: Record<string, unknown>,
        options?: { projection?: Record<string, number> },
      ) {
        const hit = getRows().find((r) => matchesFilter(r, filter));
        return hit ? applyProjection(hit, options?.projection) : null;
      },
      find(
        filter: Record<string, unknown>,
        options?: { projection?: Record<string, number> },
      ) {
        let items = getRows()
          .filter((r) => matchesFilter(r, filter))
          .map((r) => applyProjection(r, options?.projection));
        const cursor = {
          sort(sortSpec: Record<string, 1 | -1>) {
            const entries = Object.entries(sortSpec);
            items = [...items].sort((a, b) => {
              for (const [field, dir] of entries) {
                const av = String(a[field] ?? '');
                const bv = String(b[field] ?? '');
                if (av !== bv) return dir === 1 ? av.localeCompare(bv) : bv.localeCompare(av);
              }
              return 0;
            });
            return cursor;
          },
          limit(max: number) {
            items = items.slice(0, max);
            return cursor;
          },
          async toArray() {
            return items;
          },
        };
        return cursor;
      },
      async insertOne(doc: Record<string, unknown>) {
        enforceUniqueIndexes(colName, doc);
        getRows().push(structuredClone(doc));
        return { acknowledged: true, insertedId: doc._id };
      },
      async insertMany(docs: Array<Record<string, unknown>>) {
        for (const d of docs) {
          enforceUniqueIndexes(colName, d);
          getRows().push(structuredClone(d));
        }
        return { acknowledged: true, insertedCount: docs.length };
      },
      async updateOne(
        filter: Record<string, unknown>,
        update: { $set?: Record<string, unknown>; $unset?: Record<string, unknown> },
      ) {
        const rows = getRows();
        const idx = rows.findIndex((r) => matchesFilter(r, filter));
        if (idx === -1) return { matchedCount: 0, modifiedCount: 0 };
        const next = structuredClone(rows[idx]);
        if (update.$set) Object.assign(next, update.$set);
        if (update.$unset) {
          for (const k of Object.keys(update.$unset)) delete next[k];
        }
        enforceUniqueIndexes(colName, next, next._id);
        rows[idx] = next;
        return { matchedCount: 1, modifiedCount: 1 };
      },
      async findOneAndUpdate(
        filter: Record<string, unknown>,
        update: {
          $set?: Record<string, unknown>;
          $unset?: Record<string, unknown>;
          $setOnInsert?: Record<string, unknown>;
        },
        options?: { upsert?: boolean; returnDocument?: 'before' | 'after' },
      ) {
        const rows = getRows();
        const idx = rows.findIndex((r) => matchesFilter(r, filter));
        if (idx === -1) {
          if (!options?.upsert) return null;
          const inserted = structuredClone({
            ...(update.$setOnInsert ?? {}),
            ...(update.$set ?? {}),
          });
          enforceUniqueIndexes(colName, inserted);
          rows.push(inserted);
          return structuredClone(inserted);
        }
        const before = structuredClone(rows[idx]);
        const next = structuredClone(rows[idx]);
        if (update.$set) Object.assign(next, update.$set);
        if (update.$unset) {
          for (const k of Object.keys(update.$unset)) delete next[k];
        }
        enforceUniqueIndexes(colName, next, next._id);
        rows[idx] = next;
        return options?.returnDocument === 'before'
          ? before
          : structuredClone(next);
      },
      async deleteOne(filter: Record<string, unknown>) {
        const rows = getRows();
        const idx = rows.findIndex((r) => matchesFilter(r, filter));
        if (idx === -1) return { deletedCount: 0 };
        rows.splice(idx, 1);
        return { deletedCount: 1 };
      },
    };
  };

  const db = {
    listCollections() {
      return {
        async toArray() {
          return Array.from(rawStore.keys()).map((name) => ({ name }));
        },
      };
    },
    async createCollection(name: string) {
      if (!rawStore.has(name)) rawStore.set(name, []);
      return makeCollection(name);
    },
    async command(cmd: Record<string, unknown>) {
      if ('ping' in cmd) return { ok: 1 };
      return { ok: 1 };
    },
    collection(name: string) {
      return makeCollection(name);
    },
  } as unknown as Db;

  return { db, rawStore, indexes };
}

async function apiRequest(
  baseUrl: string,
  routePath: string,
  options?: { method?: string; token?: string; body?: unknown },
): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}${routePath}`, {
    method: options?.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options?.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json()) as Record<string, unknown>;
  return { status: res.status, data };
}

describe('Stage 18 — MongoDB Atlas Integration and Persistence', () => {
  const mem = createInMemoryMongoDb();
  let server: http.Server;
  let baseUrl = '';

  before(async () => {
    await ensureDatabaseSchema(mem.db);
    await seedDatabaseDefaultsIfEmpty(mem.db);

    const repos = createMongoRepositories(mem.db);
    const app = createApiApp({
      config: MONGO_TEST_CONFIG,
      ...repos,
      pingDatabase: async () => ({
        configured: true,
        connected: true,
        dbName: 'campusgenie_test',
        latencyMs: 2,
      }),
    });
    server = http.createServer(app);
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', () => resolve()),
    );
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  });

  it('validates MongoDB connection configuration, handles connection errors, redacts secrets, and supports health ping & graceful shutdown', async () => {
    assert.throws(() => validateMongoConnectionUri(''), /not configured/i);
    assert.throws(() => validateMongoConnectionUri('http://localhost:27017'), /Invalid MongoDB/i);
    assert.equal(
      validateMongoConnectionUri('mongodb+srv://user:pass@cluster.mongodb.net/campusgenie'),
      'mongodb+srv://user:pass@cluster.mongodb.net/campusgenie',
    );

    const redacted = sanitizeDatabaseErrorMessage(
      new Error('Failed connecting to mongodb+srv://dbadmin:SuperSecretPass@cluster0.example.net/campusgenie'),
    );
    assert.doesNotMatch(redacted, /SuperSecretPass/);
    assert.match(redacted, /\[redacted\]@/);

    // Connection failure closes client cleanly and throws 503
    let failedClosed = false;
    const failingMgr = new MongoConnectionManager({
      uri: 'mongodb+srv://u:secretPass@bad.example.net/db',
      dbName: 'campusgenie',
      clientFactory: () =>
        ({
          async connect() {
            throw new Error('Authentication failed for mongodb+srv://u:secretPass@bad.example.net');
          },
          async close() {
            failedClosed = true;
          },
        }) as unknown as MongoClient,
    });

    await assert.rejects(
      () => failingMgr.connect(),
      (err: unknown) =>
        err instanceof Error &&
        'status' in err &&
        (err as { status?: number }).status === 503 &&
        !err.message.includes('secretPass'),
    );
    assert.equal(failedClosed, true);

    // Successful connection, ping, and graceful disconnect
    let cleanClosed = false;
    const okMgr = new MongoConnectionManager({
      uri: 'mongodb+srv://u:pass@ok.example.net/db',
      dbName: 'campusgenie',
      clientFactory: () =>
        ({
          async connect() {},
          db() {
            return mem.db;
          },
          async close() {
            cleanClosed = true;
          },
        }) as unknown as MongoClient,
    });

    await okMgr.connect();
    const health = await okMgr.pingHealth();
    assert.equal(health.configured, true);
    assert.equal(health.connected, true);
    await okMgr.disconnect();
    assert.equal(cleanClosed, true);
    assert.equal((await okMgr.pingHealth()).connected, false);
  });

  it('creates all documented collections, unique indexes, and default college/event/document metadata without seeding plaintext passwords', async () => {
    for (const colName of Object.values(COLLECTIONS)) {
      assert.ok(mem.rawStore.has(colName), `Missing collection ${colName}`);
    }
    const userIndexes = mem.indexes.get(COLLECTIONS.users) ?? [];
    assert.ok(userIndexes.some((idx) => idx.unique && 'email' in idx.key));
    const savedIndexes = mem.indexes.get(COLLECTIONS.savedEvents) ?? [];
    assert.ok(
      savedIndexes.some((idx) => idx.unique && 'userId' in idx.key && 'eventId' in idx.key),
    );
    assert.ok((mem.rawStore.get(COLLECTIONS.colleges)?.length ?? 0) >= 2);
    assert.ok((mem.rawStore.get(COLLECTIONS.events)?.length ?? 0) >= 3);
    assert.ok((mem.rawStore.get(COLLECTIONS.documents)?.length ?? 0) >= 2);

    // Password hashing unit verification
    const hash = await hashPassword('CampusPass123!');
    assert.notEqual(hash, 'CampusPass123!');
    assert.ok(hash.includes(':'));
    assert.equal(await verifyPassword('CampusPass123!', hash), true);
    assert.equal(await verifyPassword('WrongPass123!', hash), false);
  });

  it('registers, authenticates, persists profiles/conversations/study-plans/saved-events/feedback, and enforces strict cross-student isolation', async () => {
    // 1. Rejects NoSQL operator injection and role escalation on registration
    const injected = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Hacker',
        email: { $ne: '' },
        password: 'Password123!',
      },
    });
    assert.equal(injected.status, 400);

    const roleEscalation = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Admin Attempt',
        email: 'admin@campus.edu',
        password: 'Password123!',
        role: 'admin',
      },
    });
    assert.equal(roleEscalation.status, 400);

    // 2. Register Student A & Student B
    const regA = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Aarav Sharma',
        email: 'Aarav.Sharma@Campus.edu',
        password: 'Password123!',
      },
    });
    assert.equal(regA.status, 201);
    const sessionA = regA.data.data as {
      user: { id: string; email: string };
      sessionToken: string;
    };
    assert.equal(sessionA.user.email, 'aarav.sharma@campus.edu');
    assert.ok(!('passwordHash' in sessionA.user));

    // Stored MongoDB user record has hashed password, never plaintext
    const storedUserA = mem.rawStore
      .get(COLLECTIONS.users)
      ?.find((u) => u._id === sessionA.user.id);
    assert.ok(storedUserA?.passwordHash);
    assert.notEqual(storedUserA?.passwordHash, 'Password123!');

    // Duplicate email rejected with 409
    const dup = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Duplicate',
        email: 'aarav.sharma@campus.edu',
        password: 'Password123!',
      },
    });
    assert.equal(dup.status, 409);

    const regB = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Meera Nair',
        email: 'meera@campus.edu',
        password: 'Password456!',
      },
    });
    assert.equal(regB.status, 201);
    const tokenB = (regB.data.data as { sessionToken: string }).sessionToken;

    // 3. Login verification & generic errors
    const wrongPass = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'aarav.sharma@campus.edu', password: 'WrongPassword!' },
    });
    assert.equal(wrongPass.status, 401);

    const loginA = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'aarav.sharma@campus.edu', password: 'Password123!' },
    });
    assert.equal(loginA.status, 200);
    const tokenA = (loginA.data.data as { sessionToken: string }).sessionToken;

    // Mock bearer token rejected when mongoUriConfigured is true
    const mockDenied = await apiRequest(baseUrl, '/api/profile', {
      token: 'mock-student-token',
    });
    assert.equal(mockDenied.status, 401);

    // 4. Profile & preferences persistence
    const patchPref = await apiRequest(baseUrl, '/api/profile/preferences', {
      method: 'PATCH',
      token: tokenA,
      body: { preferredLanguage: 'hi' },
    });
    assert.equal(patchPref.status, 200);
    assert.equal(patchPref.data.preferredLanguage, 'hi');

    // 5. Conversations & messages persistence + cross-student isolation
    const createConv = await apiRequest(baseUrl, '/api/conversations', {
      method: 'POST',
      token: tokenA,
      body: { title: 'OS Deadlock Notes' },
    });
    assert.equal(createConv.status, 201);
    const convId = (createConv.data.data as { id: string }).id;

    const msg1 = await apiRequest(baseUrl, `/api/conversations/${convId}/messages`, {
      method: 'POST',
      token: tokenA,
      body: { sender: 'user', content: 'Explain Coffman conditions.', messageType: 'general', status: 'completed' },
    });
    assert.equal(msg1.status, 201);

    const msg2 = await apiRequest(baseUrl, `/api/conversations/${convId}/messages`, {
      method: 'POST',
      token: tokenA,
      body: { sender: 'assistant', content: 'Mutual exclusion, hold and wait, no preemption, circular wait.', messageType: 'general', status: 'completed' },
    });
    assert.equal(msg2.status, 201);

    // Student B cannot read, rename, append to, or delete Student A's conversation
    assert.equal(
      (await apiRequest(baseUrl, `/api/conversations/${convId}`, { token: tokenB })).status,
      404,
    );
    assert.equal(
      (
        await apiRequest(baseUrl, `/api/conversations/${convId}`, {
          method: 'PATCH',
          token: tokenB,
          body: { title: 'Hijacked' },
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await apiRequest(baseUrl, `/api/conversations/${convId}`, {
          method: 'DELETE',
          token: tokenB,
        })
      ).status,
      404,
    );

    // 6. Study plan persistence & isolation
    const createPlan = await apiRequest(baseUrl, '/api/study-plans', {
      method: 'POST',
      token: tokenA,
      body: {
        title: 'Finals Prep',
        subjects: ['OS', 'DBMS'],
        schedule: [
          { id: 's1', day: 'Monday', startTime: '18:00', endTime: '19:00', subject: 'OS', task: 'Deadlocks', isBreak: false },
        ],
      },
    });
    assert.equal(createPlan.status, 201);
    const planId = (createPlan.data.data as { id: string }).id;

    assert.equal(
      (
        await apiRequest(baseUrl, `/api/study-plans/${planId}`, {
          method: 'DELETE',
          token: tokenB,
        })
      ).status,
      404,
    );

    // 7. Saved events persistence & deduplication
    const save1 = await apiRequest(baseUrl, '/api/saved-events', {
      method: 'POST',
      token: tokenA,
      body: { eventId: 'evt-1' },
    });
    assert.equal(save1.status, 201);
    const saveDup = await apiRequest(baseUrl, '/api/saved-events', {
      method: 'POST',
      token: tokenA,
      body: { eventId: 'evt-1' },
    });
    assert.equal(saveDup.status, 201);
    const savedListA = await apiRequest(baseUrl, '/api/saved-events', { token: tokenA });
    assert.equal((savedListA.data.data as unknown[]).length, 1);

    // 8. Feedback persistence
    const fb = await apiRequest(baseUrl, '/api/feedback', {
      method: 'POST',
      token: tokenA,
      body: { conversationId: convId, rating: 5, comment: 'Clear summary!' },
    });
    assert.equal(fb.status, 201);

    // 9. SIMULATE SERVER RESTART: brand new createApiApp instance wired to same persisted DB
    const restartedApp = createApiApp({
      config: MONGO_TEST_CONFIG,
      ...createMongoRepositories(mem.db),
      pingDatabase: async () => ({
        configured: true,
        connected: true,
        dbName: 'campusgenie_test',
      }),
    });
    const restartedServer = http.createServer(restartedApp);
    await new Promise<void>((resolve) =>
      restartedServer.listen(0, '127.0.0.1', () => resolve()),
    );
    const restartedUrl = `http://127.0.0.1:${(restartedServer.address() as AddressInfo).port}`;

    try {
      // Re-login after restart (password hash persisted)
      const relogin = await apiRequest(restartedUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'aarav.sharma@campus.edu', password: 'Password123!' },
      });
      assert.equal(relogin.status, 200);
      const restartedToken = (relogin.data.data as { sessionToken: string }).sessionToken;

      const persistedProfile = await apiRequest(restartedUrl, '/api/profile', {
        token: restartedToken,
      });
      assert.equal(persistedProfile.status, 200);
      assert.equal(persistedProfile.data.preferredLanguage, 'hi');

      const persistedMessages = await apiRequest(
        restartedUrl,
        `/api/conversations/${convId}/messages`,
        { token: restartedToken },
      );
      assert.equal(persistedMessages.status, 200);
      const msgs = persistedMessages.data.data as Array<{ content: string }>;
      assert.equal(msgs.length, 2);
      assert.match(msgs[0].content, /Coffman/);

      const persistedPlans = await apiRequest(restartedUrl, '/api/study-plans', {
        token: restartedToken,
      });
      assert.equal((persistedPlans.data.data as unknown[]).length, 1);

      const persistedSaved = await apiRequest(restartedUrl, '/api/saved-events', {
        token: restartedToken,
      });
      assert.equal((persistedSaved.data.data as unknown[]).length, 1);

      // Account deletion request blocks subsequent login
      const delReq = await apiRequest(restartedUrl, '/api/profile/delete-request', {
        method: 'POST',
        token: restartedToken,
      });
      assert.equal(delReq.status, 200);
      const blockedLogin = await apiRequest(restartedUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'aarav.sharma@campus.edu', password: 'Password123!' },
      });
      assert.equal(blockedLogin.status, 401);
    } finally {
      await new Promise<void>((resolve, reject) =>
        restartedServer.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });

  it('prevents client-side and AI-layer secret or driver leakage', () => {
    const envSrc = fs.readFileSync(path.resolve('server/config/env.ts'), 'utf8');
    assert.match(envSrc, /PINECONE_API_KEY/);

    const exampleSrc = fs.readFileSync(path.resolve('.env.example'), 'utf8');
    assert.match(exampleSrc, /^MONGODB_URI=$/m);
    assert.doesNotMatch(exampleSrc, /VITE_MONGODB_URI/);
    assert.doesNotMatch(exampleSrc, /VITE_PINECONE_API_KEY/);

    const walk = (dir: string, out: string[] = []): string[] => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
      }
      return out;
    };

    for (const file of walk(path.resolve('src'))) {
      const content = fs.readFileSync(file, 'utf8');
      assert.doesNotMatch(content, /from ['"]mongodb['"]/);
      assert.doesNotMatch(content, /process\.env\.MONGODB_URI/);
      assert.doesNotMatch(content, /@pinecone-database\/pinecone/);
    }

    for (const file of walk(path.resolve('server/ai'))) {
      const content = fs.readFileSync(file, 'utf8');
      assert.doesNotMatch(content, /@pinecone-database\/pinecone/);
    }
  });
});
