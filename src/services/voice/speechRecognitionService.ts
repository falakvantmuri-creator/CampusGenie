import { toSpeechLocale } from '@/src/utils';
import { mapVoiceError, VoiceServiceError } from './voiceErrors';

export type SpeechRecognitionLifecycle =
  | 'idle'
  | 'listening'
  | 'processing';

export interface SpeechRecognitionCallbacks {
  onStart?: () => void;
  onTranscript?: (transcript: string, isFinal: boolean) => void;
  onComplete?: (finalTranscript: string) => void;
  onError?: (error: VoiceServiceError) => void;
  onEnd?: () => void;
}

export interface BrowserSpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: { error?: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export interface SpeechRecognitionResultEventLike {
  resultIndex?: number;
  results: ArrayLike<{
    isFinal?: boolean;
    [index: number]: { transcript?: string } | undefined;
  }>;
}

export interface SpeechRecognitionAdapter {
  isSupported(): boolean;
  createRecognizer(): BrowserSpeechRecognitionInstance;
}

export function createBrowserSpeechRecognitionAdapter(): SpeechRecognitionAdapter {
  return {
    isSupported() {
      if (typeof window === 'undefined') return false;
      const win = window as unknown as {
        SpeechRecognition?: unknown;
        webkitSpeechRecognition?: unknown;
      };
      return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
    },
    createRecognizer(): BrowserSpeechRecognitionInstance {
      if (typeof window === 'undefined') {
        throw new VoiceServiceError(
          'UNSUPPORTED_BROWSER',
          'Speech recognition is not available in this environment.',
          { retryable: false },
        );
      }
      const win = window as unknown as {
        SpeechRecognition?: new () => BrowserSpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => BrowserSpeechRecognitionInstance;
      };
      const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (!Ctor) {
        throw new VoiceServiceError(
          'UNSUPPORTED_BROWSER',
          'Voice recognition is not supported in this browser. Please type your message instead.',
          { retryable: false },
        );
      }
      return new Ctor();
    },
  };
}

export interface SpeechRecognitionSession {
  isSupported(): boolean;
  start(options: {
    language?: string;
    silenceTimeoutMs?: number;
    callbacks?: SpeechRecognitionCallbacks;
  }): void;
  stop(): void;
  cancel(): void;
  dispose(): void;
}

const DEFAULT_SILENCE_TIMEOUT_MS = 10_000;

/**
 * Single-turn speech-to-text recognition manager.
 * Explicitly sets continuous=false (no always-on listening, no wake word, no background recording).
 */
export function createSpeechRecognitionService(
  adapter: SpeechRecognitionAdapter = createBrowserSpeechRecognitionAdapter(),
): SpeechRecognitionSession {
  let recognizer: BrowserSpeechRecognitionInstance | null = null;
  let silenceTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  let latestTranscript = '';
  let cancelled = false;
  let errored = false;
  let finalized = false;

  const clearTimer = () => {
    if (silenceTimer !== null) {
      globalThis.clearTimeout(silenceTimer);
      silenceTimer = null;
    }
  };

  const cleanup = () => {
    clearTimer();
    if (recognizer) {
      recognizer.onstart = null;
      recognizer.onresult = null;
      recognizer.onerror = null;
      recognizer.onend = null;
      recognizer = null;
    }
  };

  return {
    isSupported() {
      return adapter.isSupported();
    },

    start({ language, silenceTimeoutMs = DEFAULT_SILENCE_TIMEOUT_MS, callbacks }) {
      if (!adapter.isSupported()) {
        throw new VoiceServiceError(
          'UNSUPPORTED_BROWSER',
          'Voice recognition is not supported in this browser. Please type your message instead.',
          { retryable: false },
        );
      }

      this.cancel();
      latestTranscript = '';
      cancelled = false;
      errored = false;
      finalized = false;

      const instance = adapter.createRecognizer();
      // Strictly single-turn per student click; never always-on or background listening.
      instance.continuous = false;
      instance.interimResults = true;
      instance.maxAlternatives = 1;
      instance.lang = toSpeechLocale(language);

      const armSilenceTimer = () => {
        clearTimer();
        if (silenceTimeoutMs > 0) {
          silenceTimer = globalThis.setTimeout(() => {
            if (cancelled || errored || finalized) return;
            const trimmed = latestTranscript.trim();
            if (!trimmed) {
              errored = true;
              try {
                instance.abort();
              } catch {
                // Ignore abort failures on silence cleanup
              }
              cleanup();
              callbacks?.onError?.(
                new VoiceServiceError(
                  'EMPTY_SPEECH',
                  'No speech was detected. Speak clearly and try again.',
                  { retryable: true },
                ),
              );
              callbacks?.onEnd?.();
            } else {
              try {
                instance.stop();
              } catch {
                // Ignore stop failures when closing after captured speech
              }
            }
          }, silenceTimeoutMs);
        }
      };

      instance.onstart = () => {
        armSilenceTimer();
        callbacks?.onStart?.();
      };

      instance.onresult = (event) => {
        if (cancelled) return;
        let combined = '';
        let hasFinal = false;
        for (let i = 0; i < event.results.length; i += 1) {
          const item = event.results[i];
          const text = item?.[0]?.transcript ?? '';
          combined += text;
          if (item?.isFinal) {
            hasFinal = true;
          }
        }
        latestTranscript = combined.trim();
        armSilenceTimer();
        if (latestTranscript) {
          callbacks?.onTranscript?.(latestTranscript, hasFinal);
        }
      };

      instance.onerror = (event) => {
        if (cancelled) return;
        errored = true;
        cleanup();
        callbacks?.onError?.(mapVoiceError(event, 'RECOGNITION_FAILED'));
        callbacks?.onEnd?.();
      };

      instance.onend = () => {
        clearTimer();
        const alreadyCancelled = cancelled;
        const alreadyErrored = errored;
        const transcript = latestTranscript.trim();
        cleanup();

        if (alreadyCancelled || alreadyErrored) {
          return;
        }

        if (!transcript) {
          callbacks?.onError?.(
            new VoiceServiceError(
              'EMPTY_SPEECH',
              'No speech was detected. Speak clearly and try again.',
              { retryable: true },
            ),
          );
          callbacks?.onEnd?.();
          return;
        }

        if (!finalized) {
          finalized = true;
          callbacks?.onComplete?.(transcript);
        }
        callbacks?.onEnd?.();
      };

      recognizer = instance;
      try {
        instance.start();
      } catch (err: unknown) {
        cleanup();
        throw mapVoiceError(err, 'RECOGNITION_FAILED');
      }
    },

    stop() {
      clearTimer();
      if (!recognizer) return;
      try {
        recognizer.stop();
      } catch {
        // Fallback cleanup if recognizer already stopped
        cleanup();
      }
    },

    cancel() {
      clearTimer();
      if (!recognizer) return;
      cancelled = true;
      latestTranscript = '';
      const active = recognizer;
      cleanup();
      try {
        active.abort();
      } catch {
        // Ignore browser abort errors
      }
    },

    dispose() {
      this.cancel();
    },
  };
}
