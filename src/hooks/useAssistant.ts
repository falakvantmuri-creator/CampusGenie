import { useCallback, useEffect, useState } from 'react';
import { assistantService } from '@/src/services';
import type { AssistantMessage } from '@/src/types';

export function useAssistant() {
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    assistantService
      .getMessages()
      .then((initial) => {
        if (active) {
          setMessages(initial);
          setIsLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Failed to load messages.',
          );
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const sendMessage = useCallback(async (prompt: string) => {
    setError(null);
    setIsSending(true);
    try {
      const { userMessage, assistantReply } =
        await assistantService.sendMessage(prompt);
      setMessages((prev) => [...prev, userMessage, assistantReply.message]);
      return true;
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to send your question.',
      );
      return false;
    } finally {
      setIsSending(false);
    }
  }, []);

  const clearConversation = useCallback(async () => {
    setError(null);
    const reset = await assistantService.clearMessages();
    setMessages(reset);
  }, []);

  return {
    messages,
    isLoading,
    isSending,
    error,
    sendMessage,
    clearConversation,
  };
}
