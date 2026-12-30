import { ArrowUp, Mic, Square } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { appConfig } from '@/src/config/app.config';
import type { VoiceInputStatus } from '@/src/hooks/useVoiceAssistant';
import { cn, validateMessageContent } from '@/src/utils';
import { VoiceControlsBar } from './VoiceControlsBar';

export interface ChatComposerVoiceProps {
  inputStatus: VoiceInputStatus;
  recognizedText: string;
  voiceError: { code: string; message: string } | null;
  speechRecognitionSupported: boolean;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onCancelRecording: () => void;
  onDismissVoiceError: () => void;
}

export interface ChatComposerProps {
  disabled?: boolean;
  onSend: (prompt: string) => Promise<boolean> | boolean;
  voice?: ChatComposerVoiceProps;
}

export function ChatComposer({
  disabled = false,
  onSend,
  voice,
}: ChatComposerProps) {
  const [draft, setDraft] = useState('');
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const maxLength = appConfig.maxMessageLength;
  const charCount = draft.length;
  const showCharCounter = charCount >= Math.floor(maxLength * 0.8);
  const isOverLimit = charCount > maxLength;

  const voiceActive = voice ? voice.inputStatus !== 'idle' : false;
  const isListening = voice?.inputStatus === 'recording';

  // Mirror recognized voice transcript into the visible input box while keeping typed edits intact when idle.
  useEffect(() => {
    if (!voice) return;
    if (voice.recognizedText) {
      setDraft(voice.recognizedText);
      setValidationError(null);
    }
  }, [voice?.recognizedText]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [draft]);

  const submitPrompt = async () => {
    if (disabled || voiceActive) return;
    
    let promptToSend = draft.trim();
    if (attachedFile) {
      const fileContext = `[Attached Document: ${attachedFile.name}]`;
      promptToSend = promptToSend ? `${fileContext}\n\n${promptToSend}` : `${fileContext}\nPlease analyze this attached document, extract important dates/deadlines, and summarize key points.`;
    }

    const error = validateMessageContent(promptToSend);
    if (error && !attachedFile) {
      setValidationError(error);
      return;
    }

    setValidationError(null);
    const ok = await onSend(promptToSend);
    if (ok) {
      setDraft('');
      setAttachedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      textareaRef.current?.focus();
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitPrompt();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submitPrompt();
    }
  };

  const canSubmit =
    !disabled && !voiceActive && (draft.trim().length > 0 || attachedFile !== null) && !isOverLimit;

  const handleMicClick = () => {
    if (!voice || disabled) return;
    if (isListening) {
      voice.onStopRecording();
    } else {
      voice.onStartRecording();
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setAttachedFile(file);
      setValidationError(null);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="border-t border-[rgba(75,32,107,0.13)] px-3 pb-4 pt-3.5 sm:px-5 sm:pb-[19px] sm:pt-4"
    >
      {voice ? (
        <VoiceControlsBar
          inputStatus={voice.inputStatus}
          recognizedText={voice.recognizedText}
          voiceError={voice.voiceError}
          onStopRecording={voice.onStopRecording}
          onCancelRecording={voice.onCancelRecording}
          onDismissError={voice.onDismissVoiceError}
        />
      ) : null}

      <div className="mb-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="rounded-[9px] border border-[rgba(75,32,107,0.13)] bg-soft-lavender px-2.5 py-1.5 text-[10px] font-medium text-luxury-purple hover:border-ripe-plum transition-colors flex items-center gap-1.5"
        >
          <span>＋</span> Attach document / notice
        </button>
        <input
          ref={fileInputRef}
          type="file"
          hidden
          accept=".pdf,.txt,.doc,.docx,.png,.jpg,.jpeg"
          onChange={handleFileChange}
        />
      </div>

      {attachedFile ? (
        <div className="mb-2 flex items-center justify-between rounded-lg bg-soft-lavender px-3 py-1.5 text-[11px] text-dark-plum border border-[rgba(75,32,107,0.15)] animate-campus-fade">
          <span className="truncate">📎 Attached: {attachedFile.name} ({(attachedFile.size / 1024).toFixed(1)} KB)</span>
          <button
            type="button"
            onClick={() => {
              setAttachedFile(null);
              if (fileInputRef.current) fileInputRef.current.value = '';
            }}
            className="text-luxury-purple hover:text-ripe-plum font-bold ml-2 px-1 text-xs"
            aria-label="Remove attached file"
          >
            ×
          </button>
        </div>
      ) : null}

      <div
        className={cn(
          'flex items-end gap-[9px] rounded-[15px] border bg-soft-lavender p-[7px] transition-colors focus-within:border-ripe-plum',
          validationError || isOverLimit
            ? 'border-ripe-plum'
            : 'border-[rgba(75,32,107,0.14)]',
        )}
      >
        <label htmlFor="campus-chat-input" className="sr-only">
          Message CampusGenie
        </label>
        <textarea
          ref={textareaRef}
          id="campus-chat-input"
          rows={1}
          value={draft}
          disabled={disabled || voiceActive}
          aria-invalid={validationError || isOverLimit ? 'true' : undefined}
          aria-describedby={
            validationError ? 'campus-chat-composer-error' : 'campus-chat-helper'
          }
          onChange={(event) => {
            setDraft(event.target.value);
            if (validationError) {
              setValidationError(null);
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            isListening ? 'Listening… speak now' : 'Message CampusGenie or ask about attached document...'
          }
          className="max-h-[120px] min-h-[38px] flex-1 resize-none border-0 bg-transparent px-2 py-[9px] text-[12px] text-dark-plum placeholder:text-[rgba(50,17,61,0.52)] focus:outline-none disabled:opacity-60"
        />

        {voice ? (
          <button
            type="button"
            disabled={
              disabled ||
              voice.inputStatus === 'requesting_permission' ||
              voice.inputStatus === 'processing'
            }
            aria-label={
              isListening
                ? 'Stop voice input'
                : voice.speechRecognitionSupported
                  ? 'Start voice input'
                  : 'Voice input unavailable in this browser'
            }
            aria-pressed={isListening}
            onClick={handleMicClick}
            className={cn(
              'grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[12px] border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45',
              isListening
                ? 'border-ripe-plum bg-luxury-purple text-white'
                : 'border-[rgba(75,32,107,0.18)] bg-white text-luxury-purple hover:border-ripe-plum hover:bg-soft-lavender',
            )}
          >
            {isListening ? (
              <Square className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Mic className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        ) : null}

        <button
          type="submit"
          disabled={!canSubmit}
          aria-label="Send message"
          className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[12px] bg-ripe-plum text-white transition-[transform,background-color,opacity] duration-150 hover:scale-[1.03] hover:bg-luxury-purple focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:scale-100"
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {validationError ? (
        <p
          id="campus-chat-composer-error"
          role="alert"
          className="mt-2 px-1 text-[11px] font-medium text-ripe-plum"
        >
          {validationError}
        </p>
      ) : null}

      <div className="mt-[9px] flex items-center justify-between gap-3 px-1">
        <p
          id="campus-chat-helper"
          className="flex-1 text-center text-[10px] text-[rgba(50,17,61,0.62)]"
        >
          Attach notes, notices or PDFs, or press Enter to send.
        </p>
        {showCharCounter ? (
          <span
            className={cn(
              'shrink-0 text-[10px] font-medium tabular-nums',
              isOverLimit ? 'text-ripe-plum' : 'text-[rgba(50,17,61,0.62)]',
            )}
          >
            {charCount}/{maxLength}
          </span>
        ) : null}
      </div>
    </form>
  );
}
