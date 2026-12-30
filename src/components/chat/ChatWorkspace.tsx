import {
  AlertCircle,
  CalendarClock,
  Compass,
  Languages,
  Search,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { SidebarNav } from '@/src/components/navigation';
import { Badge } from '@/src/components/ui';
import { useChatWorkspace, useVoiceAssistant } from '@/src/hooks';
import { ChatComposer } from './ChatComposer';
import { ChatHeader } from './ChatHeader';
import { ChatMessageList } from './ChatMessageList';

/**
 * MVP campus prompt shortcuts.
 * Notice Scanner/OCR remains a planned future enhancement.
 */
const CAMPUS_TOOLS = [
  {
    id: 'study-planner',
    label: 'Study planner',
    icon: CalendarClock,
    prompt:
      'Create a personalised study plan for my subjects, available study hours and exam date. Ask me for any missing details.',
  },
  {
    id: 'college-knowledge',
    label: 'College knowledge (RAG)',
    icon: Search,
    prompt:
      'Answer my question using the approved college documents available for my college, and tell me if the documents do not contain the answer.',
  },
  {
    id: 'college-events',
    label: 'College events',
    icon: Compass,
    prompt:
      'Help me find and understand upcoming college events. Ask me for my date range or category if needed.',
  },
  {
    id: 'multilingual',
    label: 'Multilingual assistant',
    icon: Languages,
    prompt:
      'Please continue this conversation in the language I specify. You can translate explanations and simplify academic content.',
  },
] as const;

export interface ChatWorkspaceProps {
  onNavigate?: (to: string) => void;
}

export function ChatWorkspace(_props: ChatWorkspaceProps) {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const {
    threads,
    totalThreadCount,
    activeThread,
    selectedThreadId,
    messages,
    searchQuery,
    preferredLanguage,
    isLoadingThreads,
    isLoadingMessages,
    isSending,
    isMutatingThread,
    threadError,
    error,
    setSearchQuery,
    changeLanguage,
    reloadThreads,
    selectThread,
    createNewChat,
    renameThread,
    deleteThread,
    clearChat,
    sendMessage,
    clearError,
  } = useChatWorkspace();

  const voice = useVoiceAssistant({
    language: preferredLanguage,
    onRecognizedSubmit: (transcript) => sendMessage(transcript),
  });

  const handleSelectThread = (threadId: string) => {
    voice.stopSpeaking();
    selectThread(threadId);
  };

  const handleNewChat = () => {
    voice.stopSpeaking();
    voice.cancelRecording();
    createNewChat();
  };

  const handleClearChat = () => {
    voice.stopSpeaking();
    voice.cancelRecording();
    clearChat();
  };

  const sidebarThreads = threads.map((thread) => ({
    id: thread.id,
    title: thread.title,
    updatedAt: thread.updatedAt,
  }));

  const headerTitle = activeThread?.title ?? 'CampusGenie Assistant';

  return (
    <section aria-label="CampusGenie AI Chatbot">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[29px] font-bold leading-tight text-luxury-purple">
            CampusGenie
          </h1>
          <p className="mt-1 text-[12px] text-[rgba(50,17,61,0.68)]">
            Your smart campus companion — everything starts here.
          </p>
        </div>
        <Badge variant="default">AI assistant</Badge>
      </div>

      <div className="grid min-h-[640px] grid-cols-1 overflow-hidden rounded-[24px] border border-[rgba(75,32,107,0.13)] bg-white/80 shadow-[0_18px_45px_rgba(50,17,61,0.10)] md:grid-cols-[245px_1fr]">
        <SidebarNav
          threads={sidebarThreads}
          totalThreadCount={totalThreadCount}
          selectedThreadId={selectedThreadId ?? ''}
          searchQuery={searchQuery}
          isLoadingThreads={isLoadingThreads}
          threadError={threadError}
          onRetryThreads={() => void reloadThreads()}
          tools={CAMPUS_TOOLS}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          onSearchChange={setSearchQuery}
          onSelectThread={handleSelectThread}
          onNewChat={handleNewChat}
          onSelectTool={(prompt) => {
            void sendMessage(prompt);
          }}
        />

        <div className="flex min-w-0 flex-col">
          <ChatHeader
            title={headerTitle}
            conversationId={activeThread?.id ?? null}
            updatedAt={activeThread?.updatedAt ?? null}
            hasMessages={messages.length > 0}
            isBusy={isSending || isMutatingThread}
            preferredLanguage={preferredLanguage}
            onLanguageChange={(lang) => void changeLanguage(lang)}
            onRenameConversation={
              activeThread
                ? (nextTitle) => renameThread(activeThread.id, nextTitle)
                : undefined
            }
            onDeleteConversation={
              activeThread
                ? () => {
                    voice.stopSpeaking();
                    return deleteThread(activeThread.id);
                  }
                : undefined
            }
            onOpenSidebar={() => setMobileSidebarOpen(true)}
            onNewChat={handleNewChat}
            onClearChat={handleClearChat}
          />

          {error ? (
            <div
              role="alert"
              className="mx-[18px] mt-3 flex items-start justify-between gap-3 rounded-[12px] border border-ripe-plum bg-soft-lavender px-3.5 py-2.5 text-[11px] text-dark-plum sm:mx-[28px]"
            >
              <div className="flex items-start gap-2">
                <AlertCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ripe-plum"
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={clearError}
                aria-label="Dismiss error message"
                className="grid h-5 w-5 shrink-0 place-items-center rounded-md text-luxury-purple transition-colors hover:bg-[rgba(75,32,107,0.1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          <ChatMessageList
            messages={messages}
            isLoading={isLoadingMessages}
            isSending={isSending}
            speakingMessageId={voice.speakingMessageId}
            onToggleSpeak={(msg) =>
              voice.speakMessage(msg.id, msg.content, msg.language)
            }
            onSelectSuggestion={(prompt) => {
              void sendMessage(prompt);
            }}
          />

          <ChatComposer
            disabled={isSending}
            onSend={sendMessage}
            voice={{
              inputStatus: voice.inputStatus,
              recognizedText: voice.recognizedText,
              voiceError: voice.voiceError,
              speechRecognitionSupported:
                voice.capabilities.speechRecognitionSupported,
              onStartRecording: () => void voice.startRecording(),
              onStopRecording: voice.stopRecording,
              onCancelRecording: voice.cancelRecording,
              onDismissVoiceError: voice.clearVoiceError,
            }}
          />
        </div>
      </div>
    </section>
  );
}
