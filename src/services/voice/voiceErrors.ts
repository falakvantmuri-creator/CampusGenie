export type VoiceErrorCode =
  | 'UNSUPPORTED_BROWSER'
  | 'PERMISSION_DENIED'
  | 'NO_MICROPHONE'
  | 'AUDIO_CAPTURE_FAILED'
  | 'EMPTY_SPEECH'
  | 'RECOGNITION_FAILED'
  | 'NETWORK_ERROR'
  | 'SYNTHESIS_FAILED'
  | 'ABORTED';

export class VoiceServiceError extends Error {
  readonly code: VoiceErrorCode;
  readonly retryable: boolean;

  constructor(
    code: VoiceErrorCode,
    message: string,
    options: { retryable?: boolean } = {},
  ) {
    super(message);
    this.name = 'VoiceServiceError';
    this.code = code;
    this.retryable = options.retryable ?? true;
  }
}

export function mapVoiceError(
  err: unknown,
  fallbackCode: VoiceErrorCode = 'RECOGNITION_FAILED',
): VoiceServiceError {
  if (err instanceof VoiceServiceError) {
    return err;
  }

  const candidate = err as { name?: unknown; error?: unknown; message?: unknown } | null;
  const rawCode =
    typeof candidate?.error === 'string'
      ? candidate.error.toLowerCase()
      : typeof candidate?.name === 'string'
        ? candidate.name.toLowerCase()
        : '';

  if (
    rawCode === 'not-allowed' ||
    rawCode === 'service-not-allowed' ||
    rawCode === 'notallowederror' ||
    rawCode === 'permissiondeniederror'
  ) {
    return new VoiceServiceError(
      'PERMISSION_DENIED',
      'Microphone access was denied. Enable microphone permission in your browser settings or type your message.',
      { retryable: false },
    );
  }

  if (
    rawCode === 'notfounderror' ||
    rawCode === 'devicesnotfounderror' ||
    rawCode === 'audio-capture'
  ) {
    return new VoiceServiceError(
      rawCode === 'audio-capture' ? 'AUDIO_CAPTURE_FAILED' : 'NO_MICROPHONE',
      'No working microphone was detected. Check your audio device or type your message.',
      { retryable: true },
    );
  }

  if (rawCode === 'no-speech') {
    return new VoiceServiceError(
      'EMPTY_SPEECH',
      'No speech was detected. Speak clearly and try again.',
      { retryable: true },
    );
  }

  if (rawCode === 'network') {
    return new VoiceServiceError(
      'NETWORK_ERROR',
      'Voice recognition could not connect right now. Check your connection or type your message.',
      { retryable: true },
    );
  }

  if (rawCode === 'aborted' || rawCode === 'aborterror') {
    return new VoiceServiceError(
      'ABORTED',
      'Voice input was cancelled.',
      { retryable: true },
    );
  }

  if (fallbackCode === 'SYNTHESIS_FAILED') {
    return new VoiceServiceError(
      'SYNTHESIS_FAILED',
      'Unable to play voice output right now. You can continue reading the text response.',
      { retryable: true },
    );
  }

  return new VoiceServiceError(
    fallbackCode,
    'Could not recognise speech. Please try again or type your message.',
    { retryable: true },
  );
}
