import { normalizeLanguageCode, type SupportedLanguageCode } from './language';

const SPEECH_LOCALE_BY_LANGUAGE: Record<SupportedLanguageCode, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  kn: 'kn-IN',
};

export function toSpeechLocale(language?: string | null): string {
  const normalized = normalizeLanguageCode(language);
  return SPEECH_LOCALE_BY_LANGUAGE[normalized] ?? 'en-IN';
}

export interface BrowserVoiceCapabilities {
  speechRecognitionSupported: boolean;
  speechSynthesisSupported: boolean;
  microphoneApiSupported: boolean;
}

export function detectBrowserVoiceCapabilities(): BrowserVoiceCapabilities {
  if (typeof window === 'undefined') {
    return {
      speechRecognitionSupported: false,
      speechSynthesisSupported: false,
      microphoneApiSupported: false,
    };
  }

  const win = window as unknown as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
    speechSynthesis?: unknown;
  };
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;

  return {
    speechRecognitionSupported: Boolean(
      win.SpeechRecognition || win.webkitSpeechRecognition,
    ),
    speechSynthesisSupported: Boolean(
      win.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined',
    ),
    microphoneApiSupported: Boolean(nav?.mediaDevices?.getUserMedia),
  };
}
