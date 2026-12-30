import type {
  ApiResponse,
  AssistantMessage,
  AssistantReplyPayload,
  CampusResource,
  ResourceQuery,
  ScheduleItem,
} from '@/src/types';
import { API_ENDPOINTS } from './endpoints';
import { requestJson } from './httpClient';

/**
 * HTTP API client matching the planned Express backend boundary.
 * Used when appConfig.dataSourceMode === 'api'.
 */
export const campusApi = {
  getResources(query?: ResourceQuery): Promise<ApiResponse<CampusResource[]>> {
    const params = new URLSearchParams();
    if (query?.search) params.set('search', query.search);
    if (query?.category && query.category !== 'All') {
      params.set('category', query.category);
    }
    const suffix = params.toString() ? `?${params.toString()}` : '';
    return requestJson<ApiResponse<CampusResource[]>>(
      `${API_ENDPOINTS.resources}${suffix}`,
    );
  },

  getSchedule(): Promise<ApiResponse<ScheduleItem[]>> {
    return requestJson<ApiResponse<ScheduleItem[]>>(API_ENDPOINTS.schedule);
  },

  getMessages(): Promise<ApiResponse<AssistantMessage[]>> {
    return requestJson<ApiResponse<AssistantMessage[]>>(
      API_ENDPOINTS.assistantMessages,
    );
  },

  askAssistant(prompt: string): Promise<ApiResponse<AssistantReplyPayload>> {
    return requestJson<ApiResponse<AssistantReplyPayload>>(
      API_ENDPOINTS.assistantAsk,
      {
        method: 'POST',
        body: JSON.stringify({ prompt }),
      },
    );
  },
};
