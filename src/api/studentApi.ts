import type {
  ApiResponse,
  CampusEvent,
  ChatMessage,
  Conversation,
  FeedbackRecord,
  SavedEvent,
  StudentProfile,
  StudyPlan,
  UserRecord,
} from '@/src/types';
import { API_ENDPOINTS } from './endpoints';
import { requestJson } from './httpClient';

function withAuthHeaders(authToken?: string): HeadersInit | undefined {
  if (!authToken?.trim()) return undefined;
  return { Authorization: `Bearer ${authToken.trim()}` };
}

export interface ApiAuthSessionPayload {
  user: UserRecord;
  profile: StudentProfile;
  sessionToken: string;
  expiresAt: string;
}

/**
 * Typed HTTP API client for documented CampusGenie student modules.
 * Used when appConfig.dataSourceMode === 'api' or when calling MongoDB-backed routes.
 */
export const studentApi = {
  authRegister(payload: {
    fullName: string;
    email: string;
    password: string;
  }): Promise<ApiResponse<ApiAuthSessionPayload>> {
    return requestJson<ApiResponse<ApiAuthSessionPayload>>(
      API_ENDPOINTS.authRegister,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  authLogin(payload: {
    email: string;
    password: string;
  }): Promise<ApiResponse<ApiAuthSessionPayload>> {
    return requestJson<ApiResponse<ApiAuthSessionPayload>>(
      API_ENDPOINTS.authLogin,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  authLogout(authToken?: string): Promise<ApiResponse<{ loggedOut: boolean }>> {
    return requestJson<ApiResponse<{ loggedOut: boolean }>>(
      API_ENDPOINTS.authLogout,
      {
        method: 'POST',
        headers: withAuthHeaders(authToken),
      },
    );
  },

  authSession(
    authToken: string,
  ): Promise<ApiResponse<{ user: UserRecord; profile: StudentProfile }>> {
    return requestJson<
      ApiResponse<{ user: UserRecord; profile: StudentProfile }>
    >(API_ENDPOINTS.profile, {
      headers: withAuthHeaders(authToken),
    });
  },

  authRecover(
    email: string,
  ): Promise<ApiResponse<{ message: string }>> {
    return requestJson<ApiResponse<{ message: string }>>(
      API_ENDPOINTS.authRecover,
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      },
    );
  },

  async getProfile(authToken?: string): Promise<ApiResponse<StudentProfile>> {
    const raw = await requestJson<ApiResponse<StudentProfile> | StudentProfile>(
      API_ENDPOINTS.profile,
      { headers: withAuthHeaders(authToken) },
    );
    return {
      data: 'data' in raw && raw.data ? raw.data : (raw as StudentProfile),
    };
  },

  async updateProfile(
    patch: Partial<
      Pick<StudentProfile, 'fullName' | 'profileImageUrl' | 'preferredLanguage'>
    >,
    authToken?: string,
  ): Promise<ApiResponse<StudentProfile>> {
    const raw = await requestJson<ApiResponse<StudentProfile> | StudentProfile>(
      API_ENDPOINTS.profile,
      {
        method: 'PATCH',
        headers: withAuthHeaders(authToken),
        body: JSON.stringify(patch),
      },
    );
    return {
      data: 'data' in raw && raw.data ? raw.data : (raw as StudentProfile),
    };
  },

  async requestProfileDeletion(
    authToken?: string,
  ): Promise<
    ApiResponse<{
      requested: true;
      accountStatus: 'deletion_pending';
      message: string;
    }>
  > {
    const raw = await requestJson<
      | ApiResponse<{
          requested: true;
          accountStatus: 'deletion_pending';
          message: string;
        }>
      | {
          requested: true;
          accountStatus: 'deletion_pending';
          message: string;
        }
    >(API_ENDPOINTS.profileDeleteRequest, {
      method: 'POST',
      headers: withAuthHeaders(authToken),
    });
    return {
      data:
        'data' in raw && raw.data
          ? raw.data
          : (raw as {
              requested: true;
              accountStatus: 'deletion_pending';
              message: string;
            }),
    };
  },

  listConversations(
    params?: { search?: string; includeArchived?: boolean; limit?: number },
    authToken?: string,
  ): Promise<ApiResponse<Conversation[]>> {
    const query = new URLSearchParams();
    if (params?.search?.trim()) query.set('search', params.search.trim());
    if (params?.includeArchived) query.set('includeArchived', 'true');
    if (params?.limit) query.set('limit', String(params.limit));
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return requestJson<ApiResponse<Conversation[]>>(
      `${API_ENDPOINTS.conversations}${suffix}`,
      { headers: withAuthHeaders(authToken) },
    );
  },

  getConversation(
    conversationId: string,
    authToken?: string,
  ): Promise<ApiResponse<{ conversation: Conversation; messages: ChatMessage[] }>> {
    return requestJson<
      ApiResponse<{ conversation: Conversation; messages: ChatMessage[] }>
    >(API_ENDPOINTS.conversationById(conversationId), {
      headers: withAuthHeaders(authToken),
    });
  },

  createConversation(
    title: string,
    authToken?: string,
  ): Promise<ApiResponse<Conversation>> {
    return requestJson<ApiResponse<Conversation>>(API_ENDPOINTS.conversations, {
      method: 'POST',
      headers: withAuthHeaders(authToken),
      body: JSON.stringify({ title }),
    });
  },

  updateConversation(
    conversationId: string,
    patch: { title?: string; status?: 'active' | 'archived' },
    authToken?: string,
  ): Promise<ApiResponse<Conversation>> {
    return requestJson<ApiResponse<Conversation>>(
      API_ENDPOINTS.conversationById(conversationId),
      {
        method: 'PATCH',
        headers: withAuthHeaders(authToken),
        body: JSON.stringify(patch),
      },
    );
  },

  deleteConversation(
    conversationId: string,
    authToken?: string,
  ): Promise<ApiResponse<{ deleted: boolean; id: string }>> {
    return requestJson<ApiResponse<{ deleted: boolean; id: string }>>(
      API_ENDPOINTS.conversationById(conversationId),
      {
        method: 'DELETE',
        headers: withAuthHeaders(authToken),
      },
    );
  },

  listConversationMessages(
    conversationId: string,
    authToken?: string,
  ): Promise<ApiResponse<ChatMessage[]>> {
    return requestJson<ApiResponse<ChatMessage[]>>(
      API_ENDPOINTS.conversationMessages(conversationId),
      { headers: withAuthHeaders(authToken) },
    );
  },

  appendConversationMessage(
    conversationId: string,
    payload: Pick<ChatMessage, 'sender' | 'content' | 'messageType' | 'status'> & {
      language?: string;
    },
    authToken?: string,
  ): Promise<ApiResponse<ChatMessage>> {
    return requestJson<ApiResponse<ChatMessage>>(
      API_ENDPOINTS.conversationMessages(conversationId),
      {
        method: 'POST',
        headers: withAuthHeaders(authToken),
        body: JSON.stringify(payload),
      },
    );
  },

  listStudyPlans(authToken?: string): Promise<ApiResponse<StudyPlan[]>> {
    return requestJson<ApiResponse<StudyPlan[]>>(API_ENDPOINTS.studyPlans, {
      headers: withAuthHeaders(authToken),
    });
  },

  createStudyPlan(
    payload: Omit<StudyPlan, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
    authToken?: string,
  ): Promise<ApiResponse<StudyPlan>> {
    return requestJson<ApiResponse<StudyPlan>>(API_ENDPOINTS.studyPlans, {
      method: 'POST',
      headers: withAuthHeaders(authToken),
      body: JSON.stringify(payload),
    });
  },

  updateStudyPlan(
    id: string,
    patch: Partial<Pick<StudyPlan, 'title' | 'goals' | 'schedule' | 'status'>>,
    authToken?: string,
  ): Promise<ApiResponse<StudyPlan>> {
    return requestJson<ApiResponse<StudyPlan>>(
      API_ENDPOINTS.studyPlanById(id),
      {
        method: 'PATCH',
        headers: withAuthHeaders(authToken),
        body: JSON.stringify(patch),
      },
    );
  },

  deleteStudyPlan(
    id: string,
    authToken?: string,
  ): Promise<ApiResponse<{ deleted: boolean; id: string }>> {
    return requestJson<ApiResponse<{ deleted: boolean; id: string }>>(
      API_ENDPOINTS.studyPlanById(id),
      {
        method: 'DELETE',
        headers: withAuthHeaders(authToken),
      },
    );
  },

  async listEvents(
    params?: {
      category?: string;
      search?: string;
      fromDate?: string;
      toDate?: string;
    },
    authToken?: string,
  ): Promise<ApiResponse<CampusEvent[]>> {
    const query = new URLSearchParams();
    if (params?.category && params.category !== 'All') {
      query.set('category', params.category);
    }
    if (params?.search) query.set('search', params.search);
    if (params?.fromDate) query.set('fromDate', params.fromDate);
    if (params?.toDate) query.set('toDate', params.toDate);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    const raw = await requestJson<
      | ApiResponse<CampusEvent[]>
      | { events?: Array<{ event: CampusEvent } | CampusEvent> }
    >(`${API_ENDPOINTS.events}${suffix}`, {
      headers: withAuthHeaders(authToken),
    });
    if ('data' in raw && Array.isArray(raw.data)) {
      return { data: raw.data };
    }
    const items =
      'events' in raw && Array.isArray(raw.events)
        ? raw.events.map((entry: { event: CampusEvent } | CampusEvent) =>
            'event' in entry ? entry.event : entry,
          )
        : [];
    return { data: items };
  },

  listSavedEvents(authToken?: string): Promise<ApiResponse<SavedEvent[]>> {
    return requestJson<ApiResponse<SavedEvent[]>>(API_ENDPOINTS.savedEvents, {
      headers: withAuthHeaders(authToken),
    });
  },

  saveEvent(
    eventId: string,
    authToken?: string,
  ): Promise<ApiResponse<SavedEvent>> {
    return requestJson<ApiResponse<SavedEvent>>(API_ENDPOINTS.savedEvents, {
      method: 'POST',
      headers: withAuthHeaders(authToken),
      body: JSON.stringify({ eventId }),
    });
  },

  unsaveEvent(
    eventId: string,
    authToken?: string,
  ): Promise<ApiResponse<{ removed: boolean }>> {
    return requestJson<ApiResponse<{ removed: boolean }>>(
      API_ENDPOINTS.savedEventById(eventId),
      {
        method: 'DELETE',
        headers: withAuthHeaders(authToken),
      },
    );
  },

  submitFeedback(
    payload: Omit<FeedbackRecord, 'id' | 'createdAt' | 'userId'>,
    authToken?: string,
  ): Promise<ApiResponse<FeedbackRecord>> {
    return requestJson<ApiResponse<FeedbackRecord>>(API_ENDPOINTS.feedback, {
      method: 'POST',
      headers: withAuthHeaders(authToken),
      body: JSON.stringify(payload),
    });
  },
};
