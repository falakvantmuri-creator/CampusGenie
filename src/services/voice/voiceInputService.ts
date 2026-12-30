import { mapVoiceError, VoiceServiceError } from './voiceErrors';

export type MicrophonePermissionState =
  | 'idle'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'unsupported';

export interface AudioTrackHandle {
  stop(): void;
}

export interface MicrophoneStreamHandle {
  getTracks(): AudioTrackHandle[];
}

export interface MicrophoneDeviceAdapter {
  isSupported(): boolean;
  requestStream(): Promise<MicrophoneStreamHandle>;
}

/**
 * Browser MediaDevices adapter.
 * Requests microphone access ONLY when invoked by an explicit student gesture
 * and never persists or transmits raw audio streams.
 */
export function createBrowserMicrophoneAdapter(): MicrophoneDeviceAdapter {
  return {
    isSupported() {
      return (
        typeof navigator !== 'undefined' &&
        Boolean(navigator.mediaDevices?.getUserMedia)
      );
    },
    async requestStream(): Promise<MicrophoneStreamHandle> {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        throw new VoiceServiceError(
          'UNSUPPORTED_BROWSER',
          'Microphone input is not supported in this browser. Please type your message instead.',
          { retryable: false },
        );
      }
      return navigator.mediaDevices.getUserMedia({ audio: true });
    },
  };
}

export interface VoiceInputController {
  getPermissionState(): MicrophonePermissionState;
  activateMicrophone(): Promise<void>;
  releaseMicrophone(): void;
}

/**
 * Manages user-initiated microphone activation and guaranteed track release.
 * Raw audio is never recorded, buffered, or stored.
 */
export function createVoiceInputController(
  adapter: MicrophoneDeviceAdapter = createBrowserMicrophoneAdapter(),
): VoiceInputController {
  let permissionState: MicrophonePermissionState = adapter.isSupported()
    ? 'idle'
    : 'unsupported';
  let activeStream: MicrophoneStreamHandle | null = null;

  const releaseMicrophone = () => {
    if (!activeStream) return;
    try {
      const tracks = activeStream.getTracks();
      for (const track of tracks) {
        track.stop();
      }
    } finally {
      activeStream = null;
    }
  };

  return {
    getPermissionState() {
      return permissionState;
    },

    async activateMicrophone() {
      if (!adapter.isSupported()) {
        permissionState = 'unsupported';
        throw new VoiceServiceError(
          'UNSUPPORTED_BROWSER',
          'Microphone input is not supported in this browser. Please type your message instead.',
          { retryable: false },
        );
      }

      releaseMicrophone();
      permissionState = 'requesting';

      try {
        activeStream = await adapter.requestStream();
        permissionState = 'granted';
      } catch (err: unknown) {
        releaseMicrophone();
        const mapped = mapVoiceError(err, 'AUDIO_CAPTURE_FAILED');
        permissionState =
          mapped.code === 'PERMISSION_DENIED' ? 'denied' : 'idle';
        throw mapped;
      }
    },

    releaseMicrophone,
  };
}
