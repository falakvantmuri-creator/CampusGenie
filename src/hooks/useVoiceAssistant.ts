import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createSpeechRecognitionService,
  createSpeechSynthesisService,
  createVoiceInputController,
  mapVoiceError,
  type SpeechPlaybackStatus,
  type SpeechRecognitionSession,
  type SpeechSynthesisController,
  type VoiceErrorCode,
  type VoiceInputController,
  VoiceServiceError,
} from '@/src/services';
import { detectBrowserVoiceCapabilities } from '@/src/utils';

export type VoiceInputStatus =
  | 'idle'
  | 'requesting_permission'
  | 'recording'
  | 'processing';

export interface UseVoiceAssistantOptions {
  language?: string;
  onRecognizedSubmit?: (transcript: string) => Promise<boolean> | boolean;
  onTranscriptChange?: (transcript: string) => void;
  voiceInputFactory?: () => VoiceInputController;
  recognitionFactory?: () => SpeechRecognitionSession;
  synthesisFactory?: () => SpeechSynthesisController;
  silenceTimeoutMs?: number;
}

export function useVoiceAssistant(options: UseVoiceAssistantOptions = {}) {
  const {
    language = 'en',
    onRecognizedSubmit,
    onTranscriptChange,
    voiceInputFactory,
    recognitionFactory,
    synthesisFactory,
    silenceTimeoutMs,
  } = options;

  const [capabilities, setCapabilities] = useState(() =>
    detectBrowserVoiceCapabilities(),
  );
  const [inputStatus, setInputStatus] = useState<VoiceInputStatus>('idle');
  const [playbackStatus, setPlaybackStatus] =
    useState<SpeechPlaybackStatus>('idle');
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(
    null,
  );
  const [recognizedText, setRecognizedText] = useState('');
  const [voiceError, setVoiceError] = useState<{
    code: VoiceErrorCode;
    message: string;
  } | null>(null);

  const inputControllerRef = useRef<VoiceInputController | null>(null);
  const recognitionRef = useRef<SpeechRecognitionSession | null>(null);
  const synthesisRef = useRef<SpeechSynthesisController | null>(null);
  const mountedRef = useRef(true);
  const submitRef = useRef(onRecognizedSubmit);
  const transcriptChangeRef = useRef(onTranscriptChange);

  submitRef.current = onRecognizedSubmit;
  transcriptChangeRef.current = onTranscriptChange;

  const getInputController = useCallback(() => {
    if (!inputControllerRef.current) {
      inputControllerRef.current = voiceInputFactory
        ? voiceInputFactory()
        : createVoiceInputController();
    }
    return inputControllerRef.current;
  }, [voiceInputFactory]);

  const getRecognition = useCallback(() => {
    if (!recognitionRef.current) {
      recognitionRef.current = recognitionFactory
        ? recognitionFactory()
        : createSpeechRecognitionService();
    }
    return recognitionRef.current;
  }, [recognitionFactory]);

  const getSynthesis = useCallback(() => {
    if (!synthesisRef.current) {
      synthesisRef.current = synthesisFactory
        ? synthesisFactory()
        : createSpeechSynthesisService();
    }
    return synthesisRef.current;
  }, [synthesisFactory]);

  useEffect(() => {
    const recSupported = getRecognition().isSupported();
    const synthSupported = getSynthesis().isSupported();
    setCapabilities((prev) => ({
      ...prev,
      speechRecognitionSupported: recSupported,
      speechSynthesisSupported: synthSupported,
    }));
  }, [getRecognition, getSynthesis]);

  // Guaranteed resource cleanup on unmount (no background mic/audio left active).
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      recognitionRef.current?.dispose();
      inputControllerRef.current?.releaseMicrophone();
      synthesisRef.current?.dispose();
    };
  }, []);

  const clearVoiceError = useCallback(() => {
    setVoiceError(null);
  }, []);

  const stopSpeaking = useCallback(() => {
    getSynthesis().stop();
    if (mountedRef.current) {
      setPlaybackStatus('idle');
      setSpeakingMessageId(null);
    }
  }, [getSynthesis]);

  const speakMessage = useCallback(
    (messageId: string, text: string, messageLanguage?: string) => {
      if (speakingMessageId === messageId && playbackStatus === 'speaking') {
        stopSpeaking();
        return;
      }

      setVoiceError(null);
      setSpeakingMessageId(messageId);
      setPlaybackStatus('speaking');

      getSynthesis().speak({
        text,
        language: messageLanguage ?? language,
        onStart: () => {
          if (!mountedRef.current) return;
          setPlaybackStatus('speaking');
          setSpeakingMessageId(messageId);
        },
        onEnd: () => {
          if (!mountedRef.current) return;
          setPlaybackStatus('idle');
          setSpeakingMessageId(null);
        },
        onError: (err) => {
          if (!mountedRef.current) return;
          setPlaybackStatus('error');
          setSpeakingMessageId(null);
          setVoiceError({ code: err.code, message: err.message });
        },
      });
    },
    [getSynthesis, language, playbackStatus, speakingMessageId, stopSpeaking],
  );

  const startRecording = useCallback(async () => {
    if (
      inputStatus === 'requesting_permission' ||
      inputStatus === 'recording' ||
      inputStatus === 'processing'
    ) {
      return;
    }

    setVoiceError(null);
    setRecognizedText('');

    const recognition = getRecognition();
    if (!recognition.isSupported()) {
      setVoiceError({
        code: 'UNSUPPORTED_BROWSER',
        message:
          'Voice recognition is not supported in this browser. Please type your message instead.',
      });
      return;
    }

    // Stop any active TTS playback before opening microphone input.
    if (playbackStatus === 'speaking') {
      stopSpeaking();
    }

    const micController = getInputController();
    setInputStatus('requesting_permission');

    try {
      // Request microphone permission ONLY after explicit student click.
      if (micController.getPermissionState() !== 'unsupported') {
        await micController.activateMicrophone();
      }
    } catch (err: unknown) {
      micController.releaseMicrophone();
      if (!mountedRef.current) return;
      const mapped = mapVoiceError(err, 'AUDIO_CAPTURE_FAILED');
      setInputStatus('idle');
      setVoiceError({ code: mapped.code, message: mapped.message });
      return;
    }

    if (!mountedRef.current) {
      micController.releaseMicrophone();
      return;
    }

    try {
      setInputStatus('recording');
      recognition.start({
        language,
        silenceTimeoutMs,
        callbacks: {
          onStart: () => {
            if (mountedRef.current) {
              setInputStatus('recording');
            }
          },
          onTranscript: (text) => {
            if (!mountedRef.current) return;
            setRecognizedText(text);
            transcriptChangeRef.current?.(text);
          },
          onComplete: (finalTranscript) => {
            micController.releaseMicrophone();
            if (!mountedRef.current) return;
            const cleaned = finalTranscript.trim();
            if (!cleaned) {
              setInputStatus('idle');
              setVoiceError({
                code: 'EMPTY_SPEECH',
                message: 'No speech was detected. Speak clearly and try again.',
              });
              return;
            }
            setRecognizedText(cleaned);
            transcriptChangeRef.current?.(cleaned);
            setInputStatus('processing');

            Promise.resolve(submitRef.current?.(cleaned))
              .then((sent) => {
                if (!mountedRef.current) return;
                setInputStatus('idle');
                if (sent !== false) {
                  setRecognizedText('');
                  transcriptChangeRef.current?.('');
                }
              })
              .catch((sendErr: unknown) => {
                if (!mountedRef.current) return;
                setInputStatus('idle');
                const message =
                  sendErr instanceof Error && sendErr.message
                    ? sendErr.message
                    : 'Unable to send your voice message. Your text is saved below so you can retry.';
                setVoiceError({ code: 'RECOGNITION_FAILED', message });
              });
          },
          onError: (err) => {
            micController.releaseMicrophone();
            if (!mountedRef.current) return;
            setInputStatus('idle');
            if (err.code !== 'ABORTED') {
              setVoiceError({ code: err.code, message: err.message });
            }
          },
          onEnd: () => {
            micController.releaseMicrophone();
          },
        },
      });
    } catch (err: unknown) {
      micController.releaseMicrophone();
      if (!mountedRef.current) return;
      const mapped =
        err instanceof VoiceServiceError
          ? err
          : mapVoiceError(err, 'RECOGNITION_FAILED');
      setInputStatus('idle');
      setVoiceError({ code: mapped.code, message: mapped.message });
    }
  }, [
    getInputController,
    getRecognition,
    inputStatus,
    language,
    playbackStatus,
    silenceTimeoutMs,
    stopSpeaking,
  ]);

  const stopRecording = useCallback(() => {
    if (inputStatus !== 'recording') return;
    setInputStatus('processing');
    getRecognition().stop();
    getInputController().releaseMicrophone();
  }, [getInputController, getRecognition, inputStatus]);

  const cancelRecording = useCallback(() => {
    getRecognition().cancel();
    getInputController().releaseMicrophone();
    if (mountedRef.current) {
      setRecognizedText('');
      transcriptChangeRef.current?.('');
      setVoiceError(null);
      setInputStatus('idle');
    }
  }, [getInputController, getRecognition]);

  return {
    capabilities,
    inputStatus,
    playbackStatus,
    speakingMessageId,
    recognizedText,
    voiceError,
    isListening: inputStatus === 'recording',
    isProcessingVoice: inputStatus === 'processing',
    isRequestingPermission: inputStatus === 'requesting_permission',
    startRecording,
    stopRecording,
    cancelRecording,
    speakMessage,
    stopSpeaking,
    clearVoiceError,
  };
}
