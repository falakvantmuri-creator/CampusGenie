import { campusApi } from '@/src/api';
import { appConfig } from '@/src/config/app.config';
import { getRepositories } from '@/src/repositories';
import type {
  AssistantMessage,
  AssistantReplyPayload,
  CampusResource,
  ResourceQuery,
  ScheduleItem,
} from '@/src/types';

/**
 * Core Stage 1 campus services preserved for zero regression.
 * Backed by the centralized repository container (mock mode by default).
 */
export const resourceService = {
  async listResources(query?: ResourceQuery): Promise<CampusResource[]> {
    if (appConfig.dataSourceMode === 'api') {
      const response = await campusApi.getResources(query);
      return response.data;
    }
    return getRepositories().resources.list(query);
  },

  async getResourceById(id: string): Promise<CampusResource | null> {
    return getRepositories().resources.getById(id);
  },
};

export const scheduleService = {
  async listUpcoming(): Promise<ScheduleItem[]> {
    if (appConfig.dataSourceMode === 'api') {
      const response = await campusApi.getSchedule();
      return response.data;
    }
    return getRepositories().schedule.listUpcoming();
  },
};

export const assistantService = {
  async getMessages(): Promise<AssistantMessage[]> {
    if (appConfig.dataSourceMode === 'api') {
      const response = await campusApi.getMessages();
      return response.data;
    }
    return getRepositories().conversation.getMessages();
  },

  async clearMessages(): Promise<AssistantMessage[]> {
    const { conversation } = getRepositories();
    await conversation.clearMessages();
    return conversation.getMessages();
  },

  async sendMessage(prompt: string): Promise<{
    userMessage: AssistantMessage;
    assistantReply: AssistantReplyPayload;
  }> {
    const trimmed = prompt.trim();
    if (!trimmed) {
      throw new Error('Please enter a question before sending.');
    }

    if (appConfig.dataSourceMode === 'api') {
      const userMessage: AssistantMessage = {
        id: `msg-local-${Date.now()}`,
        role: 'user',
        content: trimmed,
        createdAt: new Date().toISOString(),
      };
      const response = await campusApi.askAssistant(trimmed);
      return { userMessage, assistantReply: response.data };
    }

    const { conversation, knowledge } = getRepositories();
    const userMessage = await conversation.appendMessage({
      role: 'user',
      content: trimmed,
    });

    const matchedResources = await knowledge.searchRelevantResources(trimmed, 2);

    const replyContent =
      matchedResources.length > 0
        ? `Based on the campus directory, here is what matches your question:\n${matchedResources
            .map(
              (item) =>
                `• ${item.title} (${item.location}, ${item.hours}): ${item.summary}`,
            )
            .join('\n')}`
        : 'I could not find a direct match in the local mock directory. Try asking about library hours, advising, housing, health services, IT help, or career services.';

    const message = await conversation.appendMessage({
      role: 'assistant',
      content: replyContent,
      citations: matchedResources.map((item) => ({
        resourceId: item.id,
        title: item.title,
        category: item.category,
      })),
    });

    return {
      userMessage,
      assistantReply: { message, matchedResources },
    };
  },
};
