import { toSpeechLocale } from '@/src/utils';
import { mapVoiceError, VoiceServiceError } from './voiceErrors';

export type SpeechPlaybackStatus = 'idle' | 'speaking' | 'error';

export interface SpeechUtteranceLike {
  text: string;
  lang: string;
  rate: number;
  pitch: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: unknown) => void) | null;
}

export interface SpeechSynthesisAdapter {
  isSupported(): boolean;
  createUtterance(text: string): SpeechUtteranceLike;
  speak(utterance: SpeechUtteranceLike): void;
  cancel(): void;
}

export function createBrowserSpeechSynthesisAdapter(): SpeechSynthesisAdapter {
  return {
    isSupported() {
      return (
        typeof window !== 'undefined' &&
        'speechSynthesis' in window &&
        typeof SpeechSynthesisUtterance !== 'undefined'
      );
    },
    createUtterance(text: string): SpeechUtteranceLike {
      return new SpeechSynthesisUtterance(text) as unknown as SpeechUtteranceLike;
    },
    speak(utterance: SpeechUtteranceLike) {
      if (typeof window === 'undefined' || !window.speechSynthesis) {
        throw new VoiceServiceError(
          'UNSUPPORTED_BROWSER',
          'Voice playback is not supported in this browser.',
          { retryable: false },
        );
      }
      window.speechSynthesis.speak(
        utterance as unknown as SpeechSynthesisUtterance,
      );
    },
    cancel() {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    },
  };
}

export interface SpeechSynthesisController {
  isSupported(): boolean;
  speak(options: {
    text: string;
    language?: string;
    onStart?: () => void;
    onEnd?: () => void;
    onError?: (error: VoiceServiceError) => void;
  }): void;
  stop(): void;
  dispose(): void;
}

/**
 * Browser Text-to-Speech controller.
 * Speaks the exact chatbot response text without altering content or invoking external paid services.
 */
export function createSpeechSynthesisService(
  adapter: SpeechSynthesisAdapter = createBrowserSpeechSynthesisAdapter(),
): SpeechSynthesisController {
  let activeUtterance: SpeechUtteranceLike | null = null;
  let stoppedByUser = false;

  const clearActive = () => {
    if (activeUtterance) {
      activeUtterance.onstart = null;
      activeUtterance.onend = null;
      activeUtterance.onerror = null;
      activeUtterance = null;
    }
  };

  return {
    isSupported() {
      return adapter.isSupported();
    },

    speak({ text, language, onStart, onEnd, onError }) {
      if (!adapter.isSupported()) {
        const err = new VoiceServiceError(
          'UNSUPPORTED_BROWSER',
          'Voice playback is not supported in this browser.',
          { retryable: false },
        );
        onError?.(err);
        return;
      }

      const trimmed = text.trim();
      if (!trimmed) {
        const err = new VoiceServiceError(
          'SYNTHESIS_FAILED',
          'There is no response text to read aloud.',
          { retryable: false },
        );
        onError?.(err);
        return;
      }

      // Stop any previous playback before starting a new utterance.
      this.stop();
      stoppedByUser = false;

      const utterance = adapter.createUtterance(trimmed);
      utterance.lang = toSpeechLocale(language);
      utterance.rate = 1;
      utterance.pitch = 1;

      utterance.onstart = () => {
        if (!stoppedByUser) {
          onStart?.();
        }
      };

      utterance.onend = () => {
        clearActive();
        onEnd?.();
      };

      utterance.onerror = (event) => {
        const wasStopped = stoppedByUser;
        clearActive();
        if (wasStopped) {
          onEnd?.();
          return;
        }
        onError?.(mapVoiceError(event, 'SYNTHESIS_FAILED'));
      };

      activeUtterance = utterance;
      try {
        adapter.speak(utterance);
      } catch (err: unknown) {
        clearActive();
        onError?.(mapVoiceError(err, 'SYNTHESIS_FAILED'));
      }
    },

    stop() {
      stoppedByUser = true;
      clearActive();
      if (adapter.isSupported()) {
        try {
          adapter.cancel();
        } catch {
          // Ignore browser cancel errors
        }
      }
    },

    dispose() {
      this.stop();
    },
  };
}
