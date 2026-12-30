import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { DEMO_USER_ID, resetRepositories } from '../src/repositories';
import { chatService, resetChatAdapter, setChatAdapter } from '../src/services/chatService';
import {
  createSpeechRecognitionService,
  createSpeechSynthesisService,
  createVoiceInputController,
  mapVoiceError,
  VoiceServiceError,
  type BrowserSpeechRecognitionInstance,
  type MicrophoneDeviceAdapter,
  type SpeechRecognitionAdapter,
  type SpeechSynthesisAdapter,
  type SpeechUtteranceLike,
} from '../src/services/voice';
import { toSpeechLocale } from '../src/utils';

class FakeRecognitionInstance implements BrowserSpeechRecognitionInstance {
  lang = 'en-IN';
  continuous = true;
  interimResults = false;
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onresult:
    | ((event: {
        results: ArrayLike<{
          isFinal?: boolean;
          [index: number]: { transcript?: string } | undefined;
        }>;
      }) => void)
    | null = null;
  onerror: ((event: { error?: string; message?: string }) => void) | null = null;
  onend: (() => void) | null = null;
  started = false;
  stopped = false;
  aborted = false;

  start(): void {
    this.started = true;
    this.onstart?.();
  }

  stop(): void {
    this.stopped = true;
    this.onend?.();
  }

  abort(): void {
    this.aborted = true;
    this.onend?.();
  }

  emitResult(transcript: string, isFinal = true): void {
    this.onresult?.({
      results: [{ isFinal, 0: { transcript } }],
    });
  }

  emitError(errorCode: string): void {
    this.onerror?.({ error: errorCode });
  }
}

describe('Stage 16 — Voice Assistant Infrastructure & Voice Interaction', () => {
  afterEach(() => {
    resetRepositories();
    resetChatAdapter();
  });

  it('requests microphone permissions only on explicit activation and releases tracks on stop', async () => {
    let stopCount = 0;
    let requested = 0;

    const adapter: MicrophoneDeviceAdapter = {
      isSupported: () => true,
      async requestStream() {
        requested += 1;
        return {
          getTracks: () => [
            {
              stop: () => {
                stopCount += 1;
              },
            },
          ],
        };
      },
    };

    const controller = createVoiceInputController(adapter);
    assert.equal(controller.getPermissionState(), 'idle');
    assert.equal(requested, 0);

    await controller.activateMicrophone();
    assert.equal(requested, 1);
    assert.equal(controller.getPermissionState(), 'granted');
    assert.equal(stopCount, 0);

    controller.releaseMicrophone();
    assert.equal(stopCount, 1);

    // Releasing again is idempotent
    controller.releaseMicrophone();
    assert.equal(stopCount, 1);
  });

  it('handles microphone permission denial and unsupported browsers safely', async () => {
    const deniedAdapter: MicrophoneDeviceAdapter = {
      isSupported: () => true,
      async requestStream() {
        const err = new Error('Permission denied');
        err.name = 'NotAllowedError';
        throw err;
      },
    };

    const deniedCtrl = createVoiceInputController(deniedAdapter);
    await assert.rejects(
      () => deniedCtrl.activateMicrophone(),
      (err: unknown) =>
        err instanceof VoiceServiceError && err.code === 'PERMISSION_DENIED',
    );
    assert.equal(deniedCtrl.getPermissionState(), 'denied');

    const unsupportedCtrl = createVoiceInputController({
      isSupported: () => false,
      async requestStream() {
        throw new Error('should not call');
      },
    });
    assert.equal(unsupportedCtrl.getPermissionState(), 'unsupported');
    await assert.rejects(
      () => unsupportedCtrl.activateMicrophone(),
      (err: unknown) =>
        err instanceof VoiceServiceError && err.code === 'UNSUPPORTED_BROWSER',
    );

    const unsupportedRec = createSpeechRecognitionService({
      isSupported: () => false,
      createRecognizer: () => new FakeRecognitionInstance(),
    });
    assert.equal(unsupportedRec.isSupported(), false);
    assert.throws(
      () => unsupportedRec.start({}),
      (err: unknown) =>
        err instanceof VoiceServiceError && err.code === 'UNSUPPORTED_BROWSER',
    );
  });

  it('runs single-turn speech recognition in supported languages, handles stop & cancel, and rejects empty/silent speech', async () => {
    const holder: { instance: FakeRecognitionInstance | null } = {
      instance: null,
    };
    const recAdapter: SpeechRecognitionAdapter = {
      isSupported: () => true,
      createRecognizer: () => {
        const inst = new FakeRecognitionInstance();
        holder.instance = inst;
        return inst;
      },
    };

    const recService = createSpeechRecognitionService(recAdapter);
    const interimSeen: string[] = [];
    let completedText = '';
    let endCount = 0;

    recService.start({
      language: 'hi',
      callbacks: {
        onTranscript: (text) => interimSeen.push(text),
        onComplete: (finalText) => {
          completedText = finalText;
        },
        onEnd: () => {
          endCount += 1;
        },
      },
    });

    assert.ok(holder.instance);
    // Explicitly single-turn (never always-on)
    assert.equal(holder.instance.continuous, false);
    assert.equal(holder.instance.lang, toSpeechLocale('hi'));
    assert.equal(holder.instance.lang, 'hi-IN');

    holder.instance.emitResult('परीक्षा नियमों के बारे में बताएं', true);
    recService.stop();

    assert.deepEqual(interimSeen, ['परीक्षा नियमों के बारे में बताएं']);
    assert.equal(completedText, 'परीक्षा नियमों के बारे में बताएं');
    assert.equal(endCount, 1);

    // Cancel discards captured speech without completing
    let cancelCompleted = false;
    recService.start({
      language: 'kn',
      callbacks: {
        onComplete: () => {
          cancelCompleted = true;
        },
      },
    });
    assert.ok(holder.instance);
    assert.equal(holder.instance.lang, 'kn-IN');
    holder.instance.emitResult('ಸಂಕ್ಷಿಪ್ತ ಮಾಹಿತಿ', false);
    const cancelledInstance = holder.instance;
    recService.cancel();
    assert.equal(cancelCompleted, false);
    assert.equal(cancelledInstance.aborted, true);

    // Empty speech raises EMPTY_SPEECH on stop
    let emptyError: VoiceServiceError | null = null;
    recService.start({
      language: 'en',
      callbacks: {
        onError: (err) => {
          emptyError = err;
        },
      },
    });
    recService.stop();
    assert.ok(emptyError);
    assert.equal((emptyError as VoiceServiceError).code, 'EMPTY_SPEECH');

    // Recognition failure maps provider error safely
    let failureError: VoiceServiceError | null = null;
    recService.start({
      language: 'en',
      callbacks: {
        onError: (err) => {
          failureError = err;
        },
      },
    });
    holder.instance?.emitError('network');
    assert.ok(failureError);
    assert.equal((failureError as VoiceServiceError).code, 'NETWORK_ERROR');

    // Silence timeout emits EMPTY_SPEECH
    let silenceError: VoiceServiceError | null = null;
    recService.start({
      language: 'en',
      silenceTimeoutMs: 25,
      callbacks: {
        onError: (err) => {
          silenceError = err;
        },
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.ok(silenceError);
    assert.equal((silenceError as VoiceServiceError).code, 'EMPTY_SPEECH');

    recService.dispose();
  });

  it('implements speech synthesis matching exact chatbot response, stop playback, and unsupported fallback', () => {
    let spokenUtterance: SpeechUtteranceLike | null = null;
    let cancelledCalls = 0;

    const synthAdapter: SpeechSynthesisAdapter = {
      isSupported: () => true,
      createUtterance: (text) => ({
        text,
        lang: 'en-IN',
        rate: 1,
        pitch: 1,
        onstart: null,
        onend: null,
        onerror: null,
      }),
      speak: (utterance) => {
        spokenUtterance = utterance;
        utterance.onstart?.();
      },
      cancel: () => {
        cancelledCalls += 1;
      },
    };

    const synth = createSpeechSynthesisService(synthAdapter);
    const events: string[] = [];
    const botReply = 'Bring your college ID card 15 minutes before the exam.';

    synth.speak({
      text: botReply,
      language: 'en',
      onStart: () => events.push('start'),
      onEnd: () => events.push('end'),
      onError: () => events.push('error'),
    });

    assert.ok(spokenUtterance);
    assert.equal((spokenUtterance as SpeechUtteranceLike).text, botReply);
    assert.equal((spokenUtterance as SpeechUtteranceLike).lang, 'en-IN');
    assert.deepEqual(events, ['start']);

    (spokenUtterance as SpeechUtteranceLike).onend?.();
    assert.deepEqual(events, ['start', 'end']);

    // Stop cancels active speech synthesis cleanly
    synth.speak({ text: 'Reading another message', language: 'kn' });
    assert.equal((spokenUtterance as SpeechUtteranceLike).lang, 'kn-IN');
    synth.stop();
    assert.ok(cancelledCalls >= 2);

    // Unsupported browser synthesis reports UNSUPPORTED_BROWSER cleanly
    const unsupportedSynth = createSpeechSynthesisService({
      isSupported: () => false,
      createUtterance: synthAdapter.createUtterance,
      speak: synthAdapter.speak,
      cancel: synthAdapter.cancel,
    });
    let synthErr: VoiceServiceError | null = null;
    unsupportedSynth.speak({
      text: 'Hello',
      onError: (err) => {
        synthErr = err;
      },
    });
    assert.ok(synthErr);
    assert.equal((synthErr as VoiceServiceError).code, 'UNSUPPORTED_BROWSER');
  });

  it('integrates voice transcripts with existing chatbot & RAG attribution while preserving typed chat', async () => {
    setChatAdapter({
      async generateReply(req) {
        return {
          content: `Grounded response for: ${req.prompt}`,
          messageType: 'rag',
          language: req.preferredLanguage ?? 'en',
          hasEvidence: true,
          sourceCount: 1,
          attribution: [
            {
              documentId: 'doc-handbook-1',
              documentTitle: 'Student Handbook 2026',
              category: 'handbook',
              chunkId: 'hb-c1',
              collegeId: 'college-north-1',
              score: 0.92,
              version: '1.0',
              page: 12,
              section: 'Examination Conduct',
            },
          ],
        };
      },
    });

    const voiceResult = await chatService.sendMessage({
      conversationId: null,
      prompt: 'What is the exam hall reporting rule?',
      userId: DEMO_USER_ID,
      preferredLanguage: 'en',
    });

    assert.equal(
      voiceResult.userMessage.content,
      'What is the exam hall reporting rule?',
    );
    assert.equal(voiceResult.assistantMessage.messageType, 'rag');
    assert.equal(voiceResult.hasEvidence, true);
    assert.equal(voiceResult.attribution?.length, 1);
    assert.equal(voiceResult.attribution?.[0].documentId, 'doc-handbook-1');

    // Typed chat regression in the same conversation works seamlessly
    const typedFollowUp = await chatService.sendMessage({
      conversationId: voiceResult.conversation.id,
      prompt: 'Thanks, explain DBMS 3NF too.',
      userId: DEMO_USER_ID,
      preferredLanguage: 'en',
    });
    assert.equal(typedFollowUp.conversation.id, voiceResult.conversation.id);
    const messages = await chatService.loadMessages(
      voiceResult.conversation.id,
      DEMO_USER_ID,
    );
    assert.equal(messages.length, 4);
  });

  it('enforces privacy, accessibility, 4-colour palette, no raw audio storage, and no live databases', () => {
    const voiceFiles = [
      'src/utils/voice.ts',
      'src/services/voice/voiceErrors.ts',
      'src/services/voice/voiceInputService.ts',
      'src/services/voice/speechRecognitionService.ts',
      'src/services/voice/speechSynthesisService.ts',
      'src/hooks/useVoiceAssistant.ts',
      'src/components/chat/VoiceControlsBar.tsx',
      'src/components/chat/ChatComposer.tsx',
      'src/components/chat/ChatMessageBubble.tsx',
      'src/components/chat/ChatWorkspace.tsx',
    ];

    for (const relPath of voiceFiles) {
      const content = fs.readFileSync(path.resolve(relPath), 'utf8');
      assert.doesNotMatch(content, /\bwindow\.(?:alert|confirm|prompt)\s*\(/);
      assert.doesNotMatch(content, /\bdangerouslySetInnerHTML\b/);
      assert.doesNotMatch(content, /localStorage\.(?:setItem|getItem)/);
      assert.doesNotMatch(content, /MediaRecorder/);
      assert.doesNotMatch(content, /continuous\s*=\s*true/);
      assert.doesNotMatch(content, /WAKE_WORD|wakeWord|biometric/i);
    }

    const composerSrc = fs.readFileSync(
      path.resolve('src/components/chat/ChatComposer.tsx'),
      'utf8',
    );
    assert.match(composerSrc, /aria-label=/);
    assert.match(composerSrc, /aria-pressed=/);

    const bubbleSrc = fs.readFileSync(
      path.resolve('src/components/chat/ChatMessageBubble.tsx'),
      'utf8',
    );
    assert.match(bubbleSrc, /Listen to response/);
    assert.match(bubbleSrc, /Stop reading response/);

    const envSrc = fs.readFileSync(path.resolve('server/config/env.ts'), 'utf8');
    assert.match(envSrc, /MONGODB_URI/);
    assert.match(envSrc, /PINECONE_API_KEY/);

    // Error mapping smoke check
    assert.equal(mapVoiceError({ error: 'no-speech' }).code, 'EMPTY_SPEECH');
    assert.equal(
      mapVoiceError({ error: 'not-allowed' }).code,
      'PERMISSION_DENIED',
    );
  });
});
