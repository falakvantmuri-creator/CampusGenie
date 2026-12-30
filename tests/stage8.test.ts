import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  AiOrchestrationError,
  buildAiPrompt,
  classifyAiIntent,
  createGeminiClientAdapter,
  orchestrateChatCompletion,
  prepareAiContext,
  resetGeminiAdapter,
  validateAiResponse,
  type GeminiClientAdapter,
} from '@/server/ai';
import { createApiApp } from '@/server/app';
import {
  DEFAULT_GEMINI_MODEL,
  readServerEnv,
  resolveGeminiModel,
  type ServerEnvConfig,
} from '@/server/config/env';
import { DEMO_USER_ID, resetRepositories } from '@/src/repositories';
import {
  ChatSendError,
  chatService,
  resetChatAdapter,
  setChatAdapter,
} from '@/src/services/chatService';

const TEST_CONFIG: ServerEnvConfig = {
  nodeEnv: 'test',
  port: 3000,
  hasGeminiKey: true,
  geminiModel: DEFAULT_GEMINI_MODEL,
  geminiTimeoutMs: 500,
  aiMaxInputLength: 4000,
  aiMaxContextMessages: 6,
  aiMaxContextChars: 6000,
  aiMaxOutputChars: 16000,
  aiMaxRetries: 1,
  aiRateLimitMax: 3,
  aiRateLimitWindowMs: 60000,
  ragTopK: 4,
  ragMinScore: 0.15,
  ragMaxContextChars: 4000,
  mongoUriConfigured: false,
  pineconeKeyConfigured: false,
};

function startTestServer(options?: {
  adapter?: GeminiClientAdapter;
  config?: ServerEnvConfig;
}): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = createApiApp(options);
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as AddressInfo;
      resolve({
        baseUrl: `http://127.0.0.1:${address.port}`,
        close: () =>
          new Promise<void>((res, rej) => {
            server.close((err) => (err ? rej(err) : res()));
          }),
      });
    });
  });
}

const originalGeminiKey = process.env.GEMINI_API_KEY;

beforeEach(() => {
  resetRepositories();
  resetChatAdapter();
  resetGeminiAdapter();
});

afterEach(() => {
  resetRepositories();
  resetChatAdapter();
  resetGeminiAdapter();
  if (originalGeminiKey === undefined) {
    delete process.env.GEMINI_API_KEY;
  } else {
    process.env.GEMINI_API_KEY = originalGeminiKey;
  }
});

describe('Stage 8 — Gemini Integration & Modular AI Orchestration', () => {
  it('enforces centralized Gemini model allowlist and non-secret env reporting', () => {
    assert.equal(resolveGeminiModel(undefined), 'gemini-helium');
    assert.equal(resolveGeminiModel('gemini-4-hydrogen'), 'gemini-4-hydrogen');
    assert.equal(resolveGeminiModel('gemini-1.5-flash'), 'gemini-helium');
    assert.equal(resolveGeminiModel('gemini-2.0-flash'), 'gemini-helium');
    assert.equal(resolveGeminiModel('unknown-model'), 'gemini-helium');

    process.env.GEMINI_API_KEY = 'unit-test-placeholder-not-real';
    const env = readServerEnv();
    assert.equal(env.hasGeminiKey, true);
    assert.equal(env.mongoUriConfigured, false);
    assert.equal(env.pineconeKeyConfigured, false);
    assert.equal('geminiApiKey' in env, false);
    assert.equal(JSON.stringify(env).includes('unit-test-placeholder-not-real'), false);
  });

  it('prepares validated bounded context and rejects malformed or oversized inputs', () => {
    assert.throws(
      () => prepareAiContext(null, TEST_CONFIG),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 400,
    );
    assert.throws(
      () => prepareAiContext({ prompt: '   \n\t  ' }, TEST_CONFIG),
      (err: unknown) => err instanceof AiOrchestrationError && err.code === 'INVALID_REQUEST',
    );
    assert.throws(
      () => prepareAiContext({ prompt: 'x'.repeat(4001) }, TEST_CONFIG),
      (err: unknown) => err instanceof AiOrchestrationError && err.code === 'PAYLOAD_TOO_LARGE',
    );

    const prepared = prepareAiContext(
      {
        conversationId: ' conv-1 ',
        prompt: 'Explain normalization\u0007',
        recentMessages: Array.from({ length: 10 }, (_, idx) => ({
          sender: idx % 2 === 0 ? 'user' : 'assistant',
          content: `Turn ${idx}`,
        })),
      },
      TEST_CONFIG,
    );

    assert.equal(prepared.conversationId, 'conv-1');
    assert.equal(prepared.prompt, 'Explain normalization');
    assert.equal(prepared.recentMessages.length, 6);
    assert.equal(prepared.recentMessages[0].content, 'Turn 4');
  });

  it('builds grounded prompts with injection delimiters and no-fabrication notices', () => {
    assert.equal(classifyAiIntent('Create a study plan for my exams'), 'study-plan');
    assert.equal(classifyAiIntent('What college events are coming up?'), 'event');
    assert.equal(classifyAiIntent('What is the attendance policy in my handbook?'), 'rag');
    assert.equal(classifyAiIntent('Explain binary search'), 'general');

    const ragPrompt = buildAiPrompt({
      prompt: 'What does my college handbook say about ID cards?',
      recentMessages: [{ sender: 'user', content: 'Hi CampusGenie' }],
    });

    assert.equal(ragPrompt.intent, 'rag');
    assert.equal(ragPrompt.hasRetrievalEvidence, false);
    assert.match(ragPrompt.systemInstruction, /NOT connected/i);
    assert.match(ragPrompt.systemInstruction, /Never include document citations/i);
    assert.match(ragPrompt.input, /<conversation_history_untrusted_reference>/);
    assert.match(ragPrompt.input, /<student_message>/);
  });

  it('validates responses, strips citations, detects language, and rejects empty outputs', () => {
    const english = validateAiResponse(
      'Normalisation reduces redundancy [Page 4] (p. 12).',
      'general',
      16000,
    );
    assert.equal(english.content, 'Normalisation reduces redundancy.');
    assert.equal(english.language, 'en');

    const hindi = validateAiResponse('डेटाबेस सामान्यीकरण का अर्थ है।', 'general', 16000);
    assert.equal(hindi.language, 'hi');

    const kannada = validateAiResponse('ಡೇಟಾಬೇಸ್ ನಾರ್ಮಲೈಸೇಶನ್ ಎಂದರೆ ಏನು?', 'general', 16000);
    assert.equal(kannada.language, 'kn');

    assert.throws(
      () => validateAiResponse('   ', 'general', 16000),
      (err: unknown) => err instanceof AiOrchestrationError && err.code === 'INVALID_AI_RESPONSE',
    );
  });

  it('fails explicitly with GEMINI_NOT_CONFIGURED when API key is missing', async () => {
    delete process.env.GEMINI_API_KEY;
    const adapter = createGeminiClientAdapter();

    await assert.rejects(
      () =>
        adapter.generateText({
          model: 'gemini-helium',
          systemInstruction: 'test',
          input: 'hello',
        }),
      (err: unknown) =>
        err instanceof AiOrchestrationError &&
        err.code === 'GEMINI_NOT_CONFIGURED' &&
        err.status === 503,
    );
  });

  it('handles transient retries, auth/quota mapping, and timeouts safely', async () => {
    let attempts = 0;
    const flakyAdapter: GeminiClientAdapter = {
      async generateText() {
        attempts += 1;
        if (attempts === 1) {
          const err = Object.assign(new Error('Upstream 503'), { status: 503 });
          throw err;
        }
        return { text: 'Recovered answer', model: 'gemini-helium' };
      },
    };

    const recovered = await orchestrateChatCompletion(
      { prompt: 'Explain ACID properties' },
      { adapter: flakyAdapter, config: TEST_CONFIG },
    );
    assert.equal(attempts, 2);
    assert.equal(recovered.content, 'Recovered answer');

    const authFailAdapter: GeminiClientAdapter = {
      async generateText() {
        throw Object.assign(new Error('API_KEY_INVALID secret-leak-check'), { status: 400 });
      },
    };
    await assert.rejects(
      () =>
        orchestrateChatCompletion(
          { prompt: 'Hello' },
          { adapter: authFailAdapter, config: TEST_CONFIG },
        ),
      (err: unknown) =>
        err instanceof AiOrchestrationError &&
        err.code === 'GEMINI_AUTH_ERROR' &&
        !err.message.includes('secret-leak-check'),
    );

    const quotaAdapter: GeminiClientAdapter = {
      async generateText() {
        throw Object.assign(new Error('RESOURCE_EXHAUSTED'), { status: 429 });
      },
    };
    await assert.rejects(
      () =>
        orchestrateChatCompletion(
          { prompt: 'Hello' },
          { adapter: quotaAdapter, config: TEST_CONFIG },
        ),
      (err: unknown) => err instanceof AiOrchestrationError && err.code === 'GEMINI_QUOTA_EXCEEDED',
    );

    const slowAdapter: GeminiClientAdapter = {
      async generateText({ signal }) {
        return new Promise((_resolve, reject) => {
          const t = setTimeout(() => reject(new Error('late')), 5000);
          signal?.addEventListener('abort', () => {
            clearTimeout(t);
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      },
    };
    await assert.rejects(
      () =>
        orchestrateChatCompletion(
          { prompt: 'Explain recursion' },
          {
            adapter: slowAdapter,
            config: { ...TEST_CONFIG, geminiTimeoutMs: 60, aiMaxRetries: 0 },
          },
        ),
      (err: unknown) =>
        err instanceof AiOrchestrationError &&
        err.code === 'GEMINI_TIMEOUT' &&
        err.status === 504,
    );
  });

  it('serves /api/health and /api/assistant/ask with validation, size limits, and rate limiting', async () => {
    const mockAdapter: GeminiClientAdapter = {
      async generateText(params) {
        assert.equal(params.model, 'gemini-helium');
        return {
          text: 'A stack follows Last-In, First-Out (LIFO) ordering.',
          model: params.model,
        };
      },
    };

    const server = await startTestServer({
      adapter: mockAdapter,
      config: { ...TEST_CONFIG, aiRateLimitMax: 2 },
    });

    try {
      const healthRes = await fetch(`${server.baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);
      assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
      const health = (await healthRes.json()) as {
        status: string;
        services: {
          geminiConfigured: boolean;
          mongodbConfigured: boolean;
          pineconeConfigured: boolean;
        };
      };
      assert.equal(health.status, 'ok');
      assert.equal(health.services.mongodbConfigured, false);
      assert.equal(health.services.pineconeConfigured, false);

      // Valid request #1
      const okRes = await fetch(`${server.baseUrl}/api/assistant/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'What is a stack data structure?' }),
      });
      assert.equal(okRes.status, 200);
      const okBody = (await okRes.json()) as {
        content: string;
        messageType: string;
        language: string;
      };
      assert.match(okBody.content, /LIFO/);
      assert.equal(okBody.messageType, 'general');
      assert.equal(okBody.language, 'en');

      // Invalid empty input (#2 inside rate limit window)
      const emptyRes = await fetch(`${server.baseUrl}/api/assistant/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: '   ' }),
      });
      assert.equal(emptyRes.status, 400);

      // Request #3 exceeds limit of 2
      const rateRes = await fetch(`${server.baseUrl}/api/assistant/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Another question' }),
      });
      assert.equal(rateRes.status, 429);
      assert.ok(rateRes.headers.get('retry-after'));

      // Malformed JSON
      const badJsonRes = await fetch(`${server.baseUrl}/api/assistant/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid-json',
      });
      assert.equal(badJsonRes.status, 400);

      // Oversized payload > 64kb
      const bigRes = await fetch(`${server.baseUrl}/api/assistant/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'a'.repeat(70000) }),
      });
      assert.equal(bigRes.status, 413);
    } finally {
      await server.close();
    }
  });

  it('integrates chatbot service with /api/assistant/ask and preserves messages on backend failure', async () => {
    const server = await startTestServer({
      adapter: {
        async generateText() {
          return {
            text: 'Queues follow First-In, First-Out (FIFO) ordering.',
            model: 'gemini-helium',
          };
        },
      },
      config: { ...TEST_CONFIG, aiRateLimitMax: 10 },
    });

    try {
      setChatAdapter({
        async generateReply(request) {
          const res = await fetch(`${server.baseUrl}/api/assistant/ask`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              conversationId: request.conversationId,
              prompt: request.prompt,
              recentMessages: request.recentMessages.map((m) => ({
                sender: m.sender,
                content: m.content,
              })),
            }),
          });
          if (!res.ok) {
            const payload = (await res.json()) as { error?: { message?: string } };
            throw new Error(payload.error?.message ?? 'API error');
          }
          return (await res.json()) as {
            content: string;
            messageType: 'general' | 'rag' | 'study-plan' | 'event';
            language: string;
          };
        },
      });

      const ok = await chatService.sendMessage({
        conversationId: null,
        prompt: 'Explain queues',
        userId: DEMO_USER_ID,
      });
      assert.match(ok.assistantMessage.content, /FIFO/);

      const saved = await chatService.loadMessages(ok.conversation.id, DEMO_USER_ID);
      assert.equal(saved.length, 2);
      assert.equal(saved[0].sender, 'user');
      assert.equal(saved[1].sender, 'assistant');
    } finally {
      await server.close();
    }

    const failingServer = await startTestServer({
      adapter: {
        async generateText() {
          throw Object.assign(new Error('Service down'), { status: 503 });
        },
      },
      config: { ...TEST_CONFIG, aiMaxRetries: 0 },
    });

    try {
      setChatAdapter({
        async generateReply(request) {
          const res = await fetch(`${failingServer.baseUrl}/api/assistant/ask`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: request.prompt }),
          });
          const payload = (await res.json()) as { error?: { message?: string } };
          throw new Error(payload.error?.message ?? 'Service unavailable');
        },
      });

      let caught: unknown;
      try {
        await chatService.sendMessage({
          conversationId: null,
          prompt: 'Will my message be preserved?',
          userId: DEMO_USER_ID,
        });
      } catch (err) {
        caught = err;
      }

      assert.ok(caught instanceof ChatSendError);
      const preserved = await chatService.loadMessages(caught.conversationId, DEMO_USER_ID);
      assert.equal(preserved.length, 1);
      assert.equal(preserved[0].content, 'Will my message be preserved?');
    } finally {
      await failingServer.close();
    }
  });

  it('keeps secrets server-only, avoids legacy Gemini SDK patterns, and leaves MongoDB/Pinecone disconnected', () => {
    const serverGeminiFile = fs.readFileSync(
      path.resolve(process.cwd(), 'server/ai/geminiClient.ts'),
      'utf8',
    );
    assert.match(serverGeminiFile, /ai\.interactions\.create/);
    assert.match(serverGeminiFile, /store:\s*false/);
    assert.match(serverGeminiFile, /User-Agent':\s*'aistudio-build'/);
    assert.doesNotMatch(serverGeminiFile, /GoogleGenerativeAI|generateContent|ai\.chats\.create/);

    const scanDir = (dir: string, checks: RegExp[]) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          scanDir(full, checks);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          const content = fs.readFileSync(full, 'utf8');
          for (const pattern of checks) {
            assert.equal(
              pattern.test(content),
              false,
              `Forbidden pattern ${pattern} found in ${full}`,
            );
          }
        }
      }
    };

    // Client code must never import @google/genai, read GEMINI_API_KEY, or touch DB drivers.
    scanDir(path.resolve(process.cwd(), 'src'), [
      /@google\/genai/,
      /process\.env\.GEMINI_API_KEY/,
      /(?:import\.meta\.env|process\.env)\.VITE_GEMINI_API_KEY/,
      /from ['"]mongodb['"]/,
      /@pinecone-database\/pinecone/,
    ]);

    // Server AI orchestration must not import MongoDB or Pinecone drivers directly.
    scanDir(path.resolve(process.cwd(), 'server/ai'), [
      /from ['"]mongodb['"]/,
      /mongoose/,
      /@pinecone-database\/pinecone/,
    ]);
    scanDir(path.resolve(process.cwd(), 'server'), [/mongoose/]);

    // Pinecone SDK imports must stay confined to server/pinecone/.
    for (const entry of fs.readdirSync(path.resolve(process.cwd(), 'server'), {
      withFileTypes: true,
    })) {
      if (entry.isDirectory() && entry.name !== 'pinecone') {
        scanDir(path.resolve(process.cwd(), 'server', entry.name), [
          /@pinecone-database\/pinecone/,
        ]);
      }
    }
  });
});
