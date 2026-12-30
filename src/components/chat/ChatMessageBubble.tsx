import { Sparkles, Square, Volume2 } from 'lucide-react';
import type { ChatMessage, MessageType } from '@/src/types';
import { cn, formatMessageTime, getLanguageLabel } from '@/src/utils';

const MESSAGE_TYPE_LABELS: Record<MessageType, string> = {
  general: 'General',
  rag: 'College knowledge',
  'study-plan': 'Study plan',
  event: 'Events',
};

export interface ChatMessageBubbleProps {
  message: ChatMessage;
  isSpeaking?: boolean;
  onToggleSpeak?: (message: ChatMessage) => void;
}

export function ChatMessageBubble({
  message,
  isSpeaking = false,
  onToggleSpeak,
}: ChatMessageBubbleProps) {
  const isUser = message.sender === 'user';
  const formattedTime = formatMessageTime(message.createdAt);
  const typeLabel = !isUser ? MESSAGE_TYPE_LABELS[message.messageType] : null;
  const langCode = message.language;
  const langLabel =
    langCode && langCode !== 'en' ? getLanguageLabel(langCode) : null;
  const showSpeakButton = !isUser && Boolean(onToggleSpeak);

  return (
    <article
      aria-label={isUser ? 'Your message' : 'CampusGenie response'}
      className={cn(
        'flex items-start gap-2.5',
        isUser ? 'justify-end' : 'justify-start',
      )}
    >
      {!isUser ? (
        <div
          aria-hidden="true"
          className="mt-0.5 grid h-7 w-7 min-w-7 place-items-center rounded-[9px] bg-ripe-plum text-white"
        >
          <Sparkles className="h-3.5 w-3.5" />
        </div>
      ) : null}

      <div
        className={cn(
          'flex max-w-[82%] flex-col sm:max-w-[76%]',
          isUser ? 'items-end' : 'items-start',
        )}
      >
        <div
          lang={langCode || undefined}
          className={cn(
            'whitespace-pre-wrap break-words rounded-[15px] px-[15px] py-[13px] text-[12px] leading-[1.75]',
            isUser
              ? 'rounded-br-[4px] bg-luxury-purple text-white'
              : 'rounded-bl-[4px] bg-soft-lavender text-dark-plum',
          )}
        >
          {message.content}
        </div>

        {(formattedTime || typeLabel || langLabel || showSpeakButton) ? (
          <div className="mt-1 flex flex-wrap items-center gap-1.5 px-1 text-[10px] text-[rgba(50,17,61,0.58)]">
            {typeLabel ? <span>{typeLabel}</span> : null}
            {typeLabel && langLabel ? <span aria-hidden="true">&middot;</span> : null}
            {langLabel ? <span lang={langCode}>{langLabel}</span> : null}
            {(typeLabel || langLabel) && formattedTime ? (
              <span aria-hidden="true">&middot;</span>
            ) : null}
            {formattedTime ? (
              <time dateTime={message.createdAt}>{formattedTime}</time>
            ) : null}
            {showSpeakButton ? (
              <>
                {(formattedTime || typeLabel || langLabel) ? (
                  <span aria-hidden="true">&middot;</span>
                ) : null}
                <button
                  type="button"
                  onClick={() => onToggleSpeak?.(message)}
                  aria-label={
                    isSpeaking ? 'Stop reading response' : 'Listen to response'
                  }
                  aria-pressed={isSpeaking}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum',
                    isSpeaking
                      ? 'bg-ripe-plum text-white'
                      : 'text-luxury-purple hover:bg-soft-lavender',
                  )}
                >
                  {isSpeaking ? (
                    <>
                      <Square className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>Stop audio</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3 w-3" aria-hidden="true" />
                      <span>Listen</span>
                    </>
                  )}
                </button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}
