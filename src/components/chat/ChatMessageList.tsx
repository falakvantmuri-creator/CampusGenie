import { Sparkles } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { LoadingState } from '@/src/components/ui';
import type { ChatMessage } from '@/src/types';
import { ChatMessageBubble } from './ChatMessageBubble';
import { ChatWelcomeState } from './ChatWelcomeState';

export interface ChatMessageListProps {
  messages: ChatMessage[];
  isLoading: boolean;
  isSending: boolean;
  speakingMessageId?: string | null;
  onToggleSpeak?: (message: ChatMessage) => void;
  onSelectSuggestion: (prompt: string) => void;
}

export function ChatMessageList({
  messages,
  isLoading,
  isSending,
  speakingMessageId = null,
  onToggleSpeak,
  onSelectSuggestion,
}: ChatMessageListProps) {
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isSending]);

  return (
    <div
      role="log"
      aria-live="polite"
      aria-relevant="additions"
      aria-label="Conversation messages"
      className="min-h-[380px] max-h-[560px] flex-1 overflow-y-auto px-[18px] py-6 sm:px-[28px] sm:py-7"
    >
      {isLoading ? (
        <div className="py-4">
          <LoadingState rows={3} />
        </div>
      ) : messages.length === 0 && !isSending ? (
        <ChatWelcomeState
          disabled={isSending}
          onSelectSuggestion={onSelectSuggestion}
        />
      ) : (
        <div className="space-y-4">
          {messages.map((msg) => (
            <ChatMessageBubble
              key={msg.id}
              message={msg}
              isSpeaking={speakingMessageId === msg.id}
              onToggleSpeak={onToggleSpeak}
            />
          ))}

          {isSending ? (
            <div
              role="status"
              aria-label="CampusGenie is generating a response"
              className="flex items-start gap-2.5"
            >
              <div
                aria-hidden="true"
                className="grid h-7 w-7 min-w-7 place-items-center rounded-[9px] bg-ripe-plum text-white"
              >
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <div className="flex items-center gap-2 rounded-[15px] rounded-bl-[4px] bg-soft-lavender px-[15px] py-[13px] text-[12px] text-dark-plum">
                <span>CampusGenie is thinking</span>
                <span className="inline-flex items-center gap-1" aria-hidden="true">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ripe-plum" />
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ripe-plum [animation-delay:150ms]" />
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ripe-plum [animation-delay:300ms]" />
                </span>
              </div>
            </div>
          ) : null}

          <div ref={scrollEndRef} />
        </div>
      )}
    </div>
  );
}
