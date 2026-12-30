import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApiApp } from '../server/app';
import type { GeminiClientAdapter } from '../server/ai/types';
import type { ServerEnvConfig } from '../server/config/env';
import { createMockConversationStores } from '../server/conversations';
import { createMockStudentTokenVerifier } from '../server/profile';
import { DEMO_USER_ID, resetRepositories } from '../src/repositories';
import { chatService, resetChatAdapter, setChatAdapter } from '../src/services/chatService';
import { conversationService } from '../src/services/studentServices';
import type { ChatMessage, Conversation } from '../src/types';

const TEST_CONFIG: ServerEnvConfig = {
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
  aiRateLimitMax: 100,
  aiRateLimitWindowMs: 60_000,
  ragTopK: 4,
  ragMinScore: 0.2,
  ragMaxContextChars: 4000,
  mongoUriConfigured: false,
  pineconeKeyConfigured: false,
};

const STUDENT_A_ID = DEMO_USER_ID;
const STUDENT_B_ID = 'user-student-2';
const TOKEN_A = 'token-student-a';
const TOKEN_B = 'token-student-b';

const SEED_CONVERSATIONS: Conversation[] = [
  {
    id: 'conv-a-1',
    userId: STUDENT_A_ID,
    title: 'DBMS normalization notes',
    status: 'active',
    createdAt: '2026-12-27T10:00:00.000Z',
    updatedAt: '2026-12-27T10:30:00.000Z',
  },
  {
    id: 'conv-b-1',
    userId: STUDENT_B_ID,
    title: 'Private Student B thread',
    status: 'active',
    createdAt: '2026-12-28T09:00:00.000Z',
    updatedAt: '2026-12-28T09:15:00.000Z',
  },
];

const SEED_MESSAGES: ChatMessage[] = [
  {
    id: 'cmsg-a-1',
    conversationId: 'conv-a-1',
    userId: STUDENT_A_ID,
    sender: 'user',
    content: 'Explain 3NF simply.',
    messageType: 'general',
    language: 'en',
    status: 'completed',
    createdAt: '2026-12-27T10:00:00.000Z',
  },
  {
    id: 'cmsg-b-1',
    conversationId: 'conv-b-1',
    userId: STUDENT_B_ID,
    sender: 'user',
    content: 'Secret message belonging only to Student B.',
    messageType: 'general',
    language: 'en',
    status: 'completed',
    createdAt: '2026-12-28T09:00:00.000Z',
  },
];

const FAKE_GEMINI_ADAPTER: GeminiClientAdapter = {
  async generateText(params) {
    if (params.input.includes('<student_study_plan_input>')) {
      return {
        model: params.model,
        text: JSON.stringify({
          title: 'DBMS Revision Plan',
          schedule: [
            {
              day: 'Monday',
              startTime: '18:00',
              endTime: '19:00',
              subject: 'DBMS',
              task: 'Review normalization forms',
              isBreak: false,
            },
          ],
          warnings: [],
        }),
      };
    }
    return {
      text: 'Mock integrated Gemini response for Stage 15.',
      model: params.model,
    };
  },
};

function apiRequest(
  baseUrl: string,
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(`${baseUrl}${route}`);
    const payload =
      options.body !== undefined ? JSON.stringify(options.body) : undefined;
    const headers: Record<string, string> = {};
    if (options.token) {
      headers.Authorization = `Bearer ${options.token}`;
    }
    if (payload !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = String(Buffer.byteLength(payload));
    }

    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: `${parsed.pathname}${parsed.search}`,
        method: options.method ?? 'GET',
        headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          resolve({
            status: res.statusCode ?? 0,
            json: raw ? (JSON.parse(raw) as Record<string, unknown>) : {},
          });
        });
      },
    );
    req.on('error', reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

describe('Stage 15 — Conversation History & Complete Application Integration', () => {
  let server: http.Server;
  let baseUrl = '';

  before(async () => {
    const { conversationStore, messageStore } = createMockConversationStores({
      conversations: SEED_CONVERSATIONS,
      messages: SEED_MESSAGES,
    });
    const tokenVerifier = createMockStudentTokenVerifier({
      [TOKEN_A]: STUDENT_A_ID,
      [TOKEN_B]: STUDENT_B_ID,
    });

    const app = createApiApp({
      adapter: FAKE_GEMINI_ADAPTER,
      conversationStore,
      messageStore,
      tokenVerifier,
      config: TEST_CONFIG,
    });

    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    resetRepositories();
    resetChatAdapter();
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  });

  it('rejects unauthenticated and invalid-token conversation requests with 401', async () => {
    const missing = await apiRequest(baseUrl, '/api/conversations');
    assert.equal(missing.status, 401);

    const invalid = await apiRequest(baseUrl, '/api/conversations', {
      token: 'forged-token',
    });
    assert.equal(invalid.status, 401);

    const createUnauth = await apiRequest(baseUrl, '/api/conversations', {
      method: 'POST',
      body: { title: 'Unauthorized chat' },
    });
    assert.equal(createUnauth.status, 401);
  });

  it('supports conversation creation, listing, search, selection, message history, rename, and soft delete', async () => {
    // List Student A initial threads (only A's thread visible)
    const initialList = await apiRequest(baseUrl, '/api/conversations', {
      token: TOKEN_A,
    });
    assert.equal(initialList.status, 200);
    const initialData = initialList.json.data as Conversation[];
    assert.equal(initialData.length, 1);
    assert.equal(initialData[0].id, 'conv-a-1');

    // Create a new conversation
    const created = await apiRequest(baseUrl, '/api/conversations', {
      method: 'POST',
      token: TOKEN_A,
      body: { title: 'Operating Systems revision' },
    });
    assert.equal(created.status, 201);
    const conv = created.json.data as Conversation;
    assert.ok(conv.id.startsWith('conv-'));
    assert.equal(conv.userId, STUDENT_A_ID);
    assert.equal(conv.title, 'Operating Systems revision');
    assert.equal(conv.status, 'active');
    assert.ok(conv.createdAt);
    assert.ok(conv.updatedAt);

    // Search filters results
    const searched = await apiRequest(
      baseUrl,
      '/api/conversations?search=operating',
      { token: TOKEN_A },
    );
    assert.equal(searched.status, 200);
    const matched = searched.json.data as Conversation[];
    assert.equal(matched.length, 1);
    assert.equal(matched[0].id, conv.id);

    // Append user + assistant messages
    const userMsgRes = await apiRequest(
      baseUrl,
      `/api/conversations/${conv.id}/messages`,
      {
        method: 'POST',
        token: TOKEN_A,
        body: {
          sender: 'user',
          content: 'What is a deadlock?',
          messageType: 'general',
          language: 'en',
          status: 'completed',
        },
      },
    );
    assert.equal(userMsgRes.status, 201);

    const assistantMsgRes = await apiRequest(
      baseUrl,
      `/api/conversations/${conv.id}/messages`,
      {
        method: 'POST',
        token: TOKEN_A,
        body: {
          sender: 'assistant',
          content: 'Deadlock occurs when processes wait indefinitely for resources.',
          messageType: 'general',
          language: 'en',
          status: 'completed',
        },
      },
    );
    assert.equal(assistantMsgRes.status, 201);

    // Retrieve conversation with full message history
    const detail = await apiRequest(baseUrl, `/api/conversations/${conv.id}`, {
      token: TOKEN_A,
    });
    assert.equal(detail.status, 200);
    const payload = detail.json.data as {
      conversation: Conversation;
      messages: ChatMessage[];
    };
    assert.equal(payload.conversation.id, conv.id);
    assert.equal(payload.messages.length, 2);
    assert.equal(payload.messages[0].sender, 'user');
    assert.equal(payload.messages[1].sender, 'assistant');

    // Rename conversation
    const renamed = await apiRequest(baseUrl, `/api/conversations/${conv.id}`, {
      method: 'PATCH',
      token: TOKEN_A,
      body: { title: 'OS Deadlocks & Concurrency' },
    });
    assert.equal(renamed.status, 200);
    assert.equal(
      (renamed.json.data as Conversation).title,
      'OS Deadlocks & Concurrency',
    );

    // Soft-delete conversation
    const deleted = await apiRequest(baseUrl, `/api/conversations/${conv.id}`, {
      method: 'DELETE',
      token: TOKEN_A,
    });
    assert.equal(deleted.status, 200);

    // Deleted conversation is no longer retrievable
    const afterDelete = await apiRequest(
      baseUrl,
      `/api/conversations/${conv.id}`,
      { token: TOKEN_A },
    );
    assert.equal(afterDelete.status, 404);
  });

  it('strictly isolates conversations and messages between students (BOLA prevention)', async () => {
    const readOther = await apiRequest(baseUrl, '/api/conversations/conv-b-1', {
      token: TOKEN_A,
    });
    assert.equal(readOther.status, 404);

    const readOtherMessages = await apiRequest(
      baseUrl,
      '/api/conversations/conv-b-1/messages',
      { token: TOKEN_A },
    );
    assert.equal(readOtherMessages.status, 404);

    const appendOther = await apiRequest(
      baseUrl,
      '/api/conversations/conv-b-1/messages',
      {
        method: 'POST',
        token: TOKEN_A,
        body: { sender: 'user', content: 'Injected cross-student message' },
      },
    );
    assert.equal(appendOther.status, 404);

    const renameOther = await apiRequest(
      baseUrl,
      '/api/conversations/conv-b-1',
      {
        method: 'PATCH',
        token: TOKEN_A,
        body: { title: 'Tampered title' },
      },
    );
    assert.equal(renameOther.status, 404);

    const deleteOther = await apiRequest(
      baseUrl,
      '/api/conversations/conv-b-1',
      {
        method: 'DELETE',
        token: TOKEN_A,
      },
    );
    assert.equal(deleteOther.status, 404);

    // Verify Student B's thread remained completely intact
    const bView = await apiRequest(baseUrl, '/api/conversations/conv-b-1', {
      token: TOKEN_B,
    });
    assert.equal(bView.status, 200);
    const bPayload = bView.json.data as {
      conversation: Conversation;
      messages: ChatMessage[];
    };
    assert.equal(bPayload.conversation.title, 'Private Student B thread');
    assert.equal(bPayload.messages.length, 1);
  });

  it('rejects mass-assignment and invalid conversation/message payloads with 400', async () => {
    const spoofedCreate = await apiRequest(baseUrl, '/api/conversations', {
      method: 'POST',
      token: TOKEN_A,
      body: { title: 'Valid title', userId: STUDENT_B_ID },
    });
    assert.equal(spoofedCreate.status, 400);

    const emptyTitle = await apiRequest(baseUrl, '/api/conversations', {
      method: 'POST',
      token: TOKEN_A,
      body: { title: '   ' },
    });
    assert.equal(emptyTitle.status, 400);

    const spoofedMessage = await apiRequest(
      baseUrl,
      '/api/conversations/conv-a-1/messages',
      {
        method: 'POST',
        token: TOKEN_A,
        body: { sender: 'user', content: 'Hello', userId: STUDENT_B_ID },
      },
    );
    assert.equal(spoofedMessage.status, 400);

    const invalidLang = await apiRequest(
      baseUrl,
      '/api/conversations/conv-a-1/messages',
      {
        method: 'POST',
        token: TOKEN_A,
        body: { sender: 'user', content: 'Hello', language: 'fr' },
      },
    );
    assert.equal(invalidLang.status, 400);

    const invalidId = await apiRequest(
      baseUrl,
      '/api/conversations/bad$id/messages',
      { token: TOKEN_A },
    );
    assert.equal(invalidId.status, 400);
  });

  it('unifies frontend conversationService and chatService with isolated mock persistence', async () => {
    resetRepositories();
    setChatAdapter({
      async generateReply(req) {
        return {
          content: `Unified reply for: ${req.prompt}`,
          messageType: 'general',
          language: req.preferredLanguage ?? 'en',
        };
      },
    });

    const created = await conversationService.createThread(
      'Stage 15 integrated thread',
      STUDENT_A_ID,
    );
    assert.equal(created.userId, STUDENT_A_ID);

    const viaChat = await chatService.sendMessage({
      conversationId: created.id,
      prompt: 'Summarize OS scheduling algorithms',
      userId: STUDENT_A_ID,
      preferredLanguage: 'en',
    });
    assert.equal(viaChat.conversation.id, created.id);
    assert.equal(viaChat.userMessage.sender, 'user');
    assert.equal(viaChat.assistantMessage.sender, 'assistant');

    const loadedByOwner = await conversationService.listMessages(
      created.id,
      STUDENT_A_ID,
    );
    assert.equal(loadedByOwner.length, 2);

    const loadedByOther = await conversationService.listMessages(
      created.id,
      STUDENT_B_ID,
    );
    assert.equal(loadedByOther.length, 0);

    await assert.rejects(
      () =>
        conversationService.appendMessage({
          conversationId: created.id,
          userId: STUDENT_B_ID,
          sender: 'user',
          content: 'Cross-student append attempt',
          messageType: 'general',
          status: 'completed',
        }),
      /not found/i,
    );
  });

  it('integrates health, assistant, knowledge, study planner, events, profile, and conversations routes with MongoDB & Pinecone disconnected', async () => {
    const health = await apiRequest(baseUrl, '/api/health');
    assert.equal(health.status, 200);
    const services = health.json.services as Record<string, boolean>;
    assert.equal(services.geminiConfigured, true);
    assert.equal(services.mongodbConfigured, false);
    assert.equal(services.pineconeConfigured, false);

    const assistant = await apiRequest(baseUrl, '/api/assistant/ask', {
      method: 'POST',
      body: { prompt: 'Explain binary search briefly.' },
    });
    assert.equal(assistant.status, 200);

    const knowledge = await apiRequest(baseUrl, '/api/knowledge/ask', {
      method: 'POST',
      body: { question: 'What ID card rule applies during exams?' },
    });
    assert.equal(knowledge.status, 200);

    const events = await apiRequest(baseUrl, '/api/events');
    assert.equal(events.status, 200);

    const studyPlan = await apiRequest(baseUrl, '/api/study-plans/generate', {
      method: 'POST',
      body: {
        subjects: ['DBMS'],
        availability: [{ dayOfWeek: 'Monday', startTime: '18:00', endTime: '20:00' }],
      },
    });
    assert.equal(studyPlan.status, 200);

    const profile = await apiRequest(baseUrl, '/api/profile', {
      token: TOKEN_A,
    });
    assert.equal(profile.status, 200);

    const conversations = await apiRequest(baseUrl, '/api/conversations', {
      token: TOKEN_A,
    });
    assert.equal(conversations.status, 200);
  });

  it('preserves accessibility, browser-dialog ban, and no-localStorage-token hygiene in updated UI files', () => {
    const filesToCheck = [
      'src/components/chat/ChatHeader.tsx',
      'src/components/chat/ChatWorkspace.tsx',
      'src/components/navigation/SidebarNav.tsx',
      'src/hooks/useChatWorkspace.ts',
      'src/pages/DashboardPage.tsx',
    ];

    for (const relPath of filesToCheck) {
      const content = fs.readFileSync(path.resolve(relPath), 'utf8');
      assert.doesNotMatch(content, /\bwindow\.(?:alert|confirm|prompt)\s*\(/);
      assert.doesNotMatch(content, /\bdangerouslySetInnerHTML\b/);
      assert.doesNotMatch(content, /localStorage\.(?:setItem|getItem)/);
      assert.doesNotMatch(content, /sessionStorage\.(?:setItem|getItem)/);
    }

    const headerSource = fs.readFileSync(
      path.resolve('src/components/chat/ChatHeader.tsx'),
      'utf8',
    );
    assert.match(headerSource, /aria-label="Rename conversation"/);
    assert.match(headerSource, /aria-label="Delete conversation"/);
    assert.match(headerSource, /Confirm/);
  });
});
