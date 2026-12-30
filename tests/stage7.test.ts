import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { DEMO_USER_ID, resetRepositories } from '@/src/repositories';
import {
  ChatSendError,
  chatService,
  createApiChatAdapter,
  resetChatAdapter,
  setChatAdapter,
} from '@/src/services/chatService';
import { AppError } from '@/src/utils';

beforeEach(() => {
  resetRepositories();
  resetChatAdapter();
});

afterEach(() => {
  resetRepositories();
  resetChatAdapter();
});

describe('Stage 7 — AI Campus Chatbot & Conversation Management', () => {
  it('creates a conversation and returns ordered user + assistant messages on first send', async () => {
    const result = await chatService.sendMessage({
      conversationId: null,
      prompt: 'Explain object-oriented programming in simple terms',
      userId: DEMO_USER_ID,
    });

    assert.ok(result.conversation.id);
    assert.equal(result.conversation.userId, DEMO_USER_ID);
    assert.equal(result.userMessage.sender, 'user');
    assert.equal(result.assistantMessage.sender, 'assistant');
    assert.equal(result.userMessage.conversationId, result.conversation.id);
    assert.equal(result.assistantMessage.conversationId, result.conversation.id);
    assert.ok(result.userMessage.createdAt);
    assert.ok(result.assistantMessage.createdAt);
    assert.match(result.assistantMessage.content, /object/i);

    const stored = await chatService.loadMessages(result.conversation.id, DEMO_USER_ID);
    assert.equal(stored.length, 2);
    assert.equal(stored[0].sender, 'user');
    assert.equal(stored[1].sender, 'assistant');
  });

  it('rejects empty, whitespace-only, and oversized messages', async () => {
    await assert.rejects(
      () =>
        chatService.sendMessage({
          conversationId: null,
          prompt: '',
          userId: DEMO_USER_ID,
        }),
      (err: unknown) => err instanceof AppError && err.category === 'validation',
    );

    await assert.rejects(
      () =>
        chatService.sendMessage({
          conversationId: null,
          prompt: '    \n\t  ',
          userId: DEMO_USER_ID,
        }),
      (err: unknown) => err instanceof AppError && err.category === 'validation',
    );

    await assert.rejects(
      () =>
        chatService.sendMessage({
          conversationId: null,
          prompt: 'a'.repeat(4001),
          userId: DEMO_USER_ID,
        }),
      (err: unknown) => err instanceof AppError && err.category === 'validation',
    );
  });

  it('preserves message ordering and passes recent context across multiple turns', async () => {
    const seenContextLengths: number[] = [];
    setChatAdapter({
      async generateReply(request) {
        seenContextLengths.push(request.recentMessages.length);
        return {
          content: `Echo: ${request.prompt}`,
          messageType: 'general',
          language: 'en',
        };
      },
    });

    const first = await chatService.sendMessage({
      conversationId: null,
      prompt: 'First question about algorithms',
      userId: DEMO_USER_ID,
    });

    const second = await chatService.sendMessage({
      conversationId: first.conversation.id,
      prompt: 'Follow-up on time complexity',
      userId: DEMO_USER_ID,
    });

    assert.equal(second.conversation.id, first.conversation.id);
    assert.deepEqual(seenContextLengths, [0, 2]);

    const history = await chatService.loadMessages(first.conversation.id, DEMO_USER_ID);
    assert.equal(history.length, 4);
    assert.deepEqual(
      history.map((m) => m.sender),
      ['user', 'assistant', 'user', 'assistant'],
    );
  });

  it('supports conversation lifecycle with validation and user ownership isolation', async () => {
    const created = await chatService.createConversation('DBMS Exam Prep', DEMO_USER_ID);
    assert.equal(created.title, 'DBMS Exam Prep');

    const listed = await chatService.listConversations(DEMO_USER_ID);
    assert.ok(listed.some((item) => item.id === created.id));

    await assert.rejects(
      () => chatService.renameConversation(created.id, '   ', DEMO_USER_ID),
      (err: unknown) => err instanceof AppError && err.category === 'validation',
    );

    const renamed = await chatService.renameConversation(
      created.id,
      'DBMS Normalization Notes',
      DEMO_USER_ID,
    );
    assert.equal(renamed.title, 'DBMS Normalization Notes');

    await assert.rejects(
      () => chatService.renameConversation(created.id, 'Unauthorized Edit', 'other-student'),
      (err: unknown) => err instanceof AppError && err.category === 'not_found',
    );

    const otherUserMessages = await chatService.loadMessages(created.id, 'other-student');
    assert.equal(otherUserMessages.length, 0);

    const deletedByOther = await chatService.deleteConversation(created.id, 'other-student');
    assert.equal(deletedByOther, false);

    const deletedByOwner = await chatService.deleteConversation(created.id, DEMO_USER_ID);
    assert.equal(deletedByOwner, true);
  });

  it('preserves the student message and exposes conversationId when AI generation fails', async () => {
    setChatAdapter({
      async generateReply() {
        throw new Error('Upstream model unavailable');
      },
    });

    let caught: unknown;
    try {
      await chatService.sendMessage({
        conversationId: null,
        prompt: 'What is ACID in DBMS?',
        userId: DEMO_USER_ID,
      });
    } catch (err) {
      caught = err;
    }

    assert.ok(caught instanceof ChatSendError);
    assert.equal(caught.retryable, true);
    assert.ok(caught.conversationId);

    const saved = await chatService.loadMessages(caught.conversationId, DEMO_USER_ID);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].sender, 'user');
    assert.equal(saved[0].content, 'What is ACID in DBMS?');
  });

  it('routes college-knowledge queries as RAG without exposing citations or page numbers', async () => {
    const result = await chatService.sendMessage({
      conversationId: null,
      prompt: 'How do I replace my college ID card from the handbook?',
      userId: DEMO_USER_ID,
    });

    assert.equal(result.assistantMessage.messageType, 'rag');
    assert.doesNotMatch(result.assistantMessage.content, /\[?\bpage\s+\d+\b\]?/i);
    assert.doesNotMatch(result.assistantMessage.content, /\bcitation\b/i);
  });

  it('exposes the reusable API chat adapter boundary without duplicating secrets', () => {
    const apiAdapter = createApiChatAdapter();
    assert.equal(typeof apiAdapter.generateReply, 'function');

    const filesToScan = [
      'src/services/chatService.ts',
      'src/hooks/useChatWorkspace.ts',
      'src/components/chat/ChatWorkspace.tsx',
      'src/components/chat/ChatHeader.tsx',
      'src/components/chat/ChatMessageList.tsx',
      'src/components/chat/ChatMessageBubble.tsx',
      'src/components/chat/ChatWelcomeState.tsx',
      'src/components/chat/ChatComposer.tsx',
    ];

    const forbiddenPatterns = [
      /GEMINI_API_KEY/,
      /localStorage/,
      /sessionStorage/,
      /dangerouslySetInnerHTML/,
      /innerHTML/,
      /SpeechRecognition/,
      /type=["']file["']/,
    ];

    for (const relPath of filesToScan) {
      const content = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
      for (const pattern of forbiddenPatterns) {
        assert.equal(
          pattern.test(content),
          false,
          `Unexpected pattern ${pattern} found in ${relPath}`,
        );
      }
    }
  });
});
