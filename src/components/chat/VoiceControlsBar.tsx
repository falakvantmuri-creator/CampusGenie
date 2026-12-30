import { AlertCircle, Mic, Square, X } from 'lucide-react';
import type { VoiceInputStatus } from '@/src/hooks/useVoiceAssistant';
import { cn } from '@/src/utils';

export interface VoiceControlsBarProps {
  inputStatus: VoiceInputStatus;
  recognizedText: string;
  voiceError: { code: string; message: string } | null;
  onStopRecording: () => void;
  onCancelRecording: () => void;
  onDismissError: () => void;
}

const STATUS_LABELS: Record<Exclude<VoiceInputStatus, 'idle'>, string> = {
  requesting_permission: 'Requesting microphone permission…',
  recording: 'Listening… speak clearly now',
  processing: 'Processing speech…',
};

export function VoiceControlsBar({
  inputStatus,
  recognizedText,
  voiceError,
  onStopRecording,
  onCancelRecording,
  onDismissError,
}: VoiceControlsBarProps) {
  const isActive = inputStatus !== 'idle';

  if (!isActive && !voiceError) {
    return null;
  }

  return (
    <div className="mb-2.5 space-y-2">
      {isActive ? (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-[13px] border border-ripe-plum bg-soft-lavender px-3.5 py-2.5 text-dark-plum"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span
              className={cn(
                'grid h-7 w-7 shrink-0 place-items-center rounded-[9px] bg-ripe-plum text-white',
                inputStatus === 'recording' ? 'animate-pulse' : '',
              )}
              aria-hidden="true"
            >
              <Mic className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-luxury-purple">
                {STATUS_LABELS[inputStatus]}
              </p>
              {recognizedText ? (
                <p className="mt-0.5 truncate text-[11px] text-dark-plum">
                  “{recognizedText}”
                </p>
              ) : (
                <p className="mt-0.5 text-[10px] text-[rgba(50,17,61,0.68)]">
                  Single-turn voice capture — microphone turns off automatically when stopped.
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {inputStatus === 'recording' ? (
              <button
                type="button"
                onClick={onStopRecording}
                aria-label="Stop recording and send"
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-[9px] bg-luxury-purple px-3 py-1 text-[10px] font-semibold text-white transition-colors hover:bg-ripe-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum"
              >
                <Square className="h-3 w-3" aria-hidden="true" />
                <span>Stop &amp; send</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={onCancelRecording}
              aria-label="Cancel voice input"
              className="inline-flex min-h-[32px] items-center gap-1 rounded-[9px] border border-[rgba(75,32,107,0.22)] bg-white px-2.5 py-1 text-[10px] font-medium text-luxury-purple transition-colors hover:border-ripe-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum"
            >
              <X className="h-3 w-3" aria-hidden="true" />
              <span>Cancel</span>
            </button>
          </div>
        </div>
      ) : null}

      {voiceError ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-2.5 rounded-[12px] border border-ripe-plum bg-soft-lavender px-3 py-2 text-[11px] text-dark-plum"
        >
          <div className="flex items-start gap-2">
            <AlertCircle
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ripe-plum"
              aria-hidden="true"
            />
            <span>{voiceError.message}</span>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss voice notice"
            className="grid h-5 w-5 shrink-0 place-items-center rounded text-luxury-purple hover:bg-[rgba(75,32,107,0.1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
