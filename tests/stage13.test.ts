import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  AiOrchestrationError,
  DEFAULT_LANGUAGE,
  SUPPORTED_LANGUAGES,
  analyzeLanguage,
  buildAiPrompt,
  buildLanguageInstruction,
  detectLanguage,
  getRagFallbackMessage,
  orchestrateChatCompletion,
  prepareAiContext,
  resolveEffectiveLanguage,
  resolvePreferredLanguage,
  type GeminiClientAdapter,
} from '@/server/ai';
import { createApiApp } from '@/server/app';
import { DEFAULT_GEMINI_MODEL, type ServerEnvConfig } from '@/server/config/env';
import { answerCollegeQuestion } from '@/server/rag';
import {
  DEMO_COLLEGE_ID,
  DEMO_USER_ID,
  resetRepositories,
} from '@/src/repositories';
import {
  chatService,
  resetChatAdapter,
  setChatAdapter,
} from '@/src/services/chatService';
import {
  SUPPORTED_LANGUAGE_OPTIONS,
  detectClientLanguage,
  getLanguageLabel,
  isSupportedLanguage,
  normalizeLanguageCode,
} from '@/src/utils';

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
  aiMaxRetries: 0,
  aiRateLimitMax: 5,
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

beforeEach(() => {
  resetRepositories();
  resetChatAdapter();
});

afterEach(() => {
  resetRepositories();
  resetChatAdapter();
});

describe('Stage 13 — Multilingual AI Assistant', () => {
  it('exposes strictly the three documented supported languages with English as default', () => {
    assert.equal(DEFAULT_LANGUAGE, 'en');
    assert.deepEqual(
      SUPPORTED_LANGUAGES.map((l) => l.code),
      ['en', 'hi', 'kn'],
    );
    assert.deepEqual(
      SUPPORTED_LANGUAGE_OPTIONS.map((l) => l.code),
      ['en', 'hi', 'kn'],
    );
    assert.equal(getLanguageLabel('hi'), 'हिन्दी');
    assert.equal(getLanguageLabel('kn'), 'ಕನ್ನಡ');
    assert.equal(isSupportedLanguage('en'), true);
    assert.equal(isSupportedLanguage('hi'), true);
    assert.equal(isSupportedLanguage('kn'), true);
    assert.equal(isSupportedLanguage('fr'), false);
    assert.equal(normalizeLanguageCode('ta'), 'en');
  });

  it('detects English, Hindi, Kannada, and mixed-language Unicode inputs accurately', () => {
    assert.equal(detectLanguage('Explain binary search trees.'), 'en');
    assert.equal(detectLanguage('बाइनरी सर्च ट्री को समझाएं।'), 'hi');
    assert.equal(detectLanguage('ಬೈನರಿ ಸರ್ಚ್ ಟ್ರೀ ವಿವರಿಸಿ.'), 'kn');

    assert.equal(detectClientLanguage('परीक्षा की तैयारी कैसे करें?'), 'hi');
    assert.equal(detectClientLanguage('ಪರೀಕ್ಷಾ ಸಿದ್ಧತೆ ಹೇಗೆ?'), 'kn');
    assert.equal(detectClientLanguage('How to prepare for exams?'), 'en');

    const mixedHindi = analyzeLanguage('Please explain डेटाबेस नॉर्मलाइजेशन simply');
    assert.equal(mixedHindi.detectedLanguage, 'hi');
    assert.equal(mixedHindi.isMixedLanguage, true);
    assert.equal(mixedHindi.hasIndicScript, true);

    const mixedKannada = analyzeLanguage('What is ಡೇಟಾಬೇಸ್ ಇಂಡೆಕ್ಸಿಂಗ್ in DBMS?');
    assert.equal(mixedKannada.detectedLanguage, 'kn');
    assert.equal(mixedKannada.isMixedLanguage, true);
  });

  it('resolves language precedence and rejects unsupported language codes with HTTP 400', () => {
    assert.equal(resolvePreferredLanguage(undefined), undefined);
    assert.equal(resolvePreferredLanguage('HI'), 'hi');
    assert.equal(resolvePreferredLanguage('kn'), 'kn');

    assert.throws(
      () => resolvePreferredLanguage('fr'),
      (err: unknown) =>
        err instanceof AiOrchestrationError &&
        err.status === 400 &&
        /not currently supported/i.test(err.message),
    );
    assert.throws(
      () => resolvePreferredLanguage('ta'),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 400,
    );

    // Explicit Indic script auto-detection overrides preferred English
    assert.equal(resolveEffectiveLanguage('नमस्ते, मदद चाहिए', 'en'), 'hi');
    assert.equal(resolveEffectiveLanguage('ನಮಸ್ಕಾರ, ಸಹಾಯ ಬೇಕು', 'en'), 'kn');

    // Preferred language applies when input is in Latin/English script
    assert.equal(resolveEffectiveLanguage('Explain stacks', 'hi'), 'hi');
    assert.equal(resolveEffectiveLanguage('Explain stacks', 'kn'), 'kn');
    assert.equal(resolveEffectiveLanguage('Explain stacks', undefined), 'en');
  });

  it('preserves Unicode input/output and injects centralized multilingual directives into Gemini calls', async () => {
    const hindiQuery = 'कृपया डेटाबेस सामान्यीकरण (3NF) समझाएं।';
    const kannadaReply = 'ಡೇಟಾಬೇಸ್ ನಾರ್ಮಲೈಸೇಶನ್ ಡೇಟಾ ಪುನರಾವರ್ತನೆಯನ್ನು ಕಡಿಮೆ ಮಾಡುತ್ತದೆ.';

    const prepared = prepareAiContext(
      { prompt: hindiQuery, preferredLanguage: 'en' },
      TEST_CONFIG,
    );
    assert.equal(prepared.prompt, hindiQuery);
    assert.equal(prepared.detectedLanguage, 'hi');

    const prompt = buildAiPrompt(prepared);
    assert.equal(prompt.targetLanguage, 'hi');
    assert.match(prompt.systemInstruction, /Respond in Hindi/i);

    const mixedDirective = buildLanguageInstruction('kn', {
      isMixedLanguage: true,
      isGroundedRag: true,
    });
    assert.match(mixedDirective, /mixed-language/i);
    assert.match(mixedDirective, /Do NOT invent/i);

    let receivedInstruction = '';
    const mockGemini: GeminiClientAdapter = {
      async generateText(params) {
        receivedInstruction = params.systemInstruction;
        return { text: kannadaReply, model: params.model };
      },
    };

    const result = await orchestrateChatCompletion(
      { prompt: 'Explain database normalization', preferredLanguage: 'kn' },
      { adapter: mockGemini, config: TEST_CONFIG },
    );
    assert.match(receivedInstruction, /Respond in Kannada/i);
    assert.equal(result.content, kannadaReply);
    assert.equal(result.language, 'kn');

    // Empty input rejected
    await assert.rejects(
      () => orchestrateChatCompletion({ prompt: '   ', preferredLanguage: 'hi' }, { adapter: mockGemini, config: TEST_CONFIG }),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 400,
    );
  });

  it('preserves RAG source attribution, factual instructions, and localized fallbacks in Hindi and Kannada', async () => {
    // Unassigned college fallback in Hindi and Kannada
    const noCollegeHi = await answerCollegeQuestion(
      { question: 'What is the ID card rule?', collegeId: null, preferredLanguage: 'hi' },
      { config: TEST_CONFIG },
    );
    assert.equal(noCollegeHi.found, false);
    assert.equal(noCollegeHi.language, 'hi');
    assert.equal(noCollegeHi.content, getRagFallbackMessage('no_college', 'hi'));

    // No evidence fallback in Kannada
    const noEvidenceKn = await answerCollegeQuestion(
      { question: 'zzqqxx unknown topic', collegeId: DEMO_COLLEGE_ID, preferredLanguage: 'kn' },
      { config: TEST_CONFIG },
    );
    assert.equal(noEvidenceKn.found, false);
    assert.equal(noEvidenceKn.language, 'kn');
    assert.equal(noEvidenceKn.content, getRagFallbackMessage('no_evidence', 'kn'));

    // Grounded Hindi answer preserves attribution metadata while stripping citations
    let capturedSystem = '';
    const hindiRag = await answerCollegeQuestion(
      {
        question: 'ID card exam hall rule',
        collegeId: DEMO_COLLEGE_ID,
        preferredLanguage: 'hi',
      },
      {
        config: TEST_CONFIG,
        geminiAdapter: {
          async generateText(params) {
            capturedSystem = params.systemInstruction;
            return {
              text: 'छात्रों को परीक्षा के दौरान अपना कॉलेज आईडी कार्ड साथ रखना अनिवार्य है [Page 12].',
              model: params.model,
            };
          },
        },
      },
    );

    assert.equal(hindiRag.found, true);
    assert.equal(hindiRag.language, 'hi');
    assert.match(capturedSystem, /Respond in Hindi/i);
    assert.match(capturedSystem, /Do NOT invent, alter, or embellish translated policy details/i);
    assert.doesNotMatch(hindiRag.content, /\[Page 12\]/);
    assert.ok(hindiRag.attribution.length >= 1);
    assert.equal(hindiRag.attribution[0].collegeId, DEMO_COLLEGE_ID);
  });

  it('switches languages cleanly in chatService and records Unicode languages in conversation history', async () => {
    setChatAdapter({
      async generateReply(request) {
        if (request.preferredLanguage === 'hi') {
          return {
            content: 'स्टैक LIFO नियम का पालन करता है।',
            messageType: 'general',
            language: 'hi',
          };
        }
        return {
          content: 'Stack follows LIFO ordering.',
          messageType: 'general',
          language: 'en',
        };
      },
    });

    const first = await chatService.sendMessage({
      conversationId: null,
      prompt: 'स्टैक क्या है?',
      userId: DEMO_USER_ID,
      preferredLanguage: 'en',
    });
    assert.equal(first.userMessage.language, 'hi');
    assert.equal(first.assistantMessage.language, 'hi');
    assert.match(first.assistantMessage.content, /LIFO/);

    const saved = await chatService.loadMessages(first.conversation.id, DEMO_USER_ID);
    assert.equal(saved.length, 2);
    assert.equal(saved[0].language, 'hi');
    assert.equal(saved[1].language, 'hi');

    // Unsupported language rejected on client chatService
    await assert.rejects(
      () =>
        chatService.sendMessage({
          conversationId: first.conversation.id,
          prompt: 'Bonjour',
          userId: DEMO_USER_ID,
          preferredLanguage: 'fr',
        }),
      /not currently supported/i,
    );
  });

  it('supports multilingual HTTP requests and rejects unsupported languages with 400', async () => {
    const server = await startTestServer({
      adapter: {
        async generateText(params) {
          return {
            text: params.systemInstruction.includes('Kannada')
              ? 'ನಮಸ್ಕಾರ! ನಾನು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?'
              : 'Hello! How can I help you?',
            model: params.model,
          };
        },
      },
      config: TEST_CONFIG,
    });

    try {
      const okKn = await fetch(`${server.baseUrl}/api/assistant/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Hello CampusGenie', preferredLanguage: 'kn' }),
      });
      assert.equal(okKn.status, 200);
      const bodyKn = (await okKn.json()) as { language: string; content: string };
      assert.equal(bodyKn.language, 'kn');
      assert.match(bodyKn.content, /ನಮಸ್ಕಾರ/);

      const unsupported = await fetch(`${server.baseUrl}/api/assistant/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Hello', preferredLanguage: 'es' }),
      });
      assert.equal(unsupported.status, 400);

      const ragUnsupported = await fetch(`${server.baseUrl}/api/knowledge/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'ID card', preferredLanguage: 'de' }),
      });
      assert.equal(ragUnsupported.status, 400);
    } finally {
      await server.close();
    }
  });

  it('enforces Stage 13 scope boundaries (no voice, OCR, external translation APIs, or live DBs)', () => {
    const root = process.cwd();
    const files = [
      'server/ai/language.ts',
      'server/ai/promptBuilder.ts',
      'server/rag/ragService.ts',
      'src/utils/language.ts',
      'src/components/chat/ChatHeader.tsx',
      'src/components/chat/ChatMessageBubble.tsx',
    ];
    const forbidden = [
      /SpeechRecognition|webkitSpeechRecognition|speechSynthesis/i,
      /tesseract|ocr/i,
      /google-cloud\/translate|deepl|azure-translator/i,
      /from ['"]mongodb['"]/,
      /@pinecone-database\/pinecone/,
    ];

    for (const rel of files) {
      const content = fs.readFileSync(path.join(root, rel), 'utf8');
      for (const pattern of forbidden) {
        assert.equal(
          pattern.test(content),
          false,
          `Forbidden pattern ${pattern} found in ${rel}`,
        );
      }
    }
  });
});
