import { useCallback, useEffect, useState } from 'react';
import { useAppState } from '@/src/context/AppContext';
import { useAuth } from '@/src/context/AuthContext';
import { DEMO_USER_ID } from '@/src/repositories';
import { profileService } from '@/src/services';
import {
  ChatSendError,
  chatService,
  type RagAttributionMetadata,
} from '@/src/services/chatService';
import type { ChatMessage, Conversation } from '@/src/types';
import {
  getLanguageLabel,
  isSupportedLanguage,
  normalizeError,
  normalizeLanguageCode,
  validateConversationTitle,
  validateMessageContent,
} from '@/src/utils';

function sortByRecentActivity(items: Conversation[]): Conversation[] {
  return [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function useChatWorkspace() {
  const { user, session } = useAuth();
  const {
    state: appState,
    setActiveConversation,
    setPreferredLanguage: setAppLanguage,
    showToast,
  } = useAppState();
  const userId = user?.id ?? DEMO_USER_ID;
  const authToken = session?.sessionToken;
  const preferredLanguage = normalizeLanguageCode(appState.preferredLanguage);

  const [threads, setThreads] = useState<Conversation[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(
    appState.activeConversationId,
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoadingThreads, setIsLoadingThreads] = useState(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isMutatingThread, setIsMutatingThread] = useState(false);
  const [lastAttribution, setLastAttribution] = useState<
    RagAttributionMetadata[]
  >([]);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const serviceOptions = authToken ? { authToken } : undefined;

  const loadThreads = useCallback(async () => {
    setIsLoadingThreads(true);
    setThreadError(null);
    try {
      const loaded = await chatService.listConversations(userId, serviceOptions);
      setThreads(sortByRecentActivity(loaded));
      setSelectedThreadId((current) => {
        if (current && !loaded.some((item) => item.id === current)) {
          return null;
        }
        return current;
      });
    } catch (err: unknown) {
      setThreadError(normalizeError(err).message);
    } finally {
      setIsLoadingThreads(false);
    }
  }, [userId, authToken]);

  // Sync when Dashboard or another module selects a conversation
  useEffect(() => {
    if (appState.activeConversationId !== selectedThreadId) {
      setSelectedThreadId(appState.activeConversationId);
    }
  }, [appState.activeConversationId, selectedThreadId]);

  // Load conversations for the active student
  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  // Load messages when selected thread changes
  useEffect(() => {
    if (!selectedThreadId) {
      setMessages([]);
      setIsLoadingMessages(false);
      return;
    }

    let active = true;
    setIsLoadingMessages(true);
    setError(null);
    chatService
      .loadMessages(selectedThreadId, userId, serviceOptions)
      .then((loaded) => {
        if (!active) return;
        setMessages(loaded);
        setIsLoadingMessages(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(normalizeError(err).message);
        setIsLoadingMessages(false);
      });

    return () => {
      active = false;
    };
  }, [selectedThreadId, userId, authToken]);

  const selectThread = useCallback(
    (threadId: string) => {
      setError(null);
      setSelectedThreadId(threadId);
      setActiveConversation(threadId);
    },
    [setActiveConversation],
  );

  const createNewChat = useCallback(() => {
    setError(null);
    setSelectedThreadId(null);
    setMessages([]);
    setActiveConversation(null);
    showToast('Started a new conversation');
  }, [setActiveConversation, showToast]);

  const clearChat = useCallback(() => {
    setError(null);
    setMessages([]);
    setSelectedThreadId(null);
    setActiveConversation(null);
    showToast('Chat view cleared');
  }, [setActiveConversation, showToast]);

  const renameThread = useCallback(
    async (threadId: string, nextTitle: string): Promise<boolean> => {
      const titleError = validateConversationTitle(nextTitle);
      if (titleError) {
        setError(titleError);
        return false;
      }

      setError(null);
      setIsMutatingThread(true);
      try {
        const updated = await chatService.renameConversation(
          threadId,
          nextTitle,
          userId,
          serviceOptions,
        );
        setThreads((prev) =>
          sortByRecentActivity(
            prev.map((item) => (item.id === updated.id ? updated : item)),
          ),
        );
        showToast('Conversation renamed');
        return true;
      } catch (err: unknown) {
        setError(normalizeError(err).message);
        return false;
      } finally {
        setIsMutatingThread(false);
      }
    },
    [userId, authToken, showToast],
  );

  const deleteThread = useCallback(
    async (threadId: string): Promise<boolean> => {
      setError(null);
      setIsMutatingThread(true);
      try {
        const deleted = await chatService.deleteConversation(
          threadId,
          userId,
          serviceOptions,
        );
        if (!deleted) {
          setError('Conversation not found.');
          return false;
        }
        setThreads((prev) => prev.filter((item) => item.id !== threadId));
        if (selectedThreadId === threadId) {
          setSelectedThreadId(null);
          setActiveConversation(null);
          setMessages([]);
        }
        showToast('Conversation deleted');
        return true;
      } catch (err: unknown) {
        setError(normalizeError(err).message);
        return false;
      } finally {
        setIsMutatingThread(false);
      }
    },
    [userId, authToken, selectedThreadId, setActiveConversation, showToast],
  );

  const sendMessage = useCallback(
    async (prompt: string): Promise<boolean> => {
      const validationError = validateMessageContent(prompt);
      if (validationError) {
        setError(validationError);
        return false;
      }

      setError(null);
      setIsSending(true);
      try {
        const result = await chatService.sendMessage({
          conversationId: selectedThreadId,
          prompt,
          userId,
          preferredLanguage,
          authToken,
        });

        setSelectedThreadId(result.conversation.id);
        setActiveConversation(result.conversation.id);
        setThreads((prev) => {
          const exists = prev.some((item) => item.id === result.conversation.id);
          const next = exists
            ? prev.map((item) =>
                item.id === result.conversation.id ? result.conversation : item,
              )
            : [result.conversation, ...prev];
          return sortByRecentActivity(next);
        });
        setMessages((prev) => [
          ...prev,
          result.userMessage,
          result.assistantMessage,
        ]);
        setLastAttribution(result.attribution ?? []);
        return true;
      } catch (err: unknown) {
        setError(normalizeError(err).message);
        // Reload persisted messages so the student's sent message stays visible,
        // including when AI generation fails on the very first turn of a new chat.
        const targetThreadId =
          err instanceof ChatSendError ? err.conversationId : selectedThreadId;
        if (targetThreadId) {
          setSelectedThreadId(targetThreadId);
          setActiveConversation(targetThreadId);
          try {
            const [loadedThreads, savedMessages] = await Promise.all([
              chatService.listConversations(userId, serviceOptions),
              chatService.loadMessages(targetThreadId, userId, serviceOptions),
            ]);
            setThreads(sortByRecentActivity(loadedThreads));
            setMessages(savedMessages);
          } catch {
            // Preserve the primary send error message for the student.
          }
        }
        return false;
      } finally {
        setIsSending(false);
      }
    },
    [selectedThreadId, userId, authToken, preferredLanguage, setActiveConversation],
  );

  const changeLanguage = useCallback(
    async (nextLanguage: string) => {
      if (!isSupportedLanguage(nextLanguage)) {
        setError(
          'Selected language is not supported. Choose English, Hindi, or Kannada.',
        );
        return;
      }
      setError(null);
      setAppLanguage(nextLanguage);
      try {
        await profileService.updateProfile(
          { preferredLanguage: nextLanguage },
          userId,
          serviceOptions,
        );
      } catch {
        // Keep session language selection active even if mock profile sync fails.
      }
      showToast(`Response language set to ${getLanguageLabel(nextLanguage)}`);
    },
    [setAppLanguage, showToast, userId, authToken],
  );

  const filteredThreads = threads.filter((thread) =>
    thread.title.toLowerCase().includes(searchQuery.trim().toLowerCase()),
  );

  const activeThread = threads.find((t) => t.id === selectedThreadId) ?? null;

  return {
    threads: filteredThreads,
    totalThreadCount: threads.length,
    activeThread,
    selectedThreadId,
    messages,
    searchQuery,
    preferredLanguage,
    isLoadingThreads,
    isLoadingMessages,
    isSending,
    isMutatingThread,
    lastAttribution,
    threadError,
    error,
    setSearchQuery,
    changeLanguage,
    reloadThreads: loadThreads,
    selectThread,
    createNewChat,
    renameThread,
    deleteThread,
    clearChat,
    sendMessage,
    clearError: () => setError(null),
  };
}
