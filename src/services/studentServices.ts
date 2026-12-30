import { API_ENDPOINTS, httpClient, studentApi } from '@/src/api';
import { appConfig } from '@/src/config/app.config';
import { DEMO_USER_ID, getRepositories } from '@/src/repositories';
import type {
  CampusEvent,
  ChatMessage,
  Conversation,
  DocumentCategory,
  EntityId,
  EventSearchFilter,
  ExamDateEntry,
  FeedbackRecord,
  SavedEvent,
  StudentProfile,
  StudyAvailabilityBlock,
  StudyPlan,
  StudyPlanSession,
  UserRecord,
} from '@/src/types';
import {
  AppError,
  DEFAULT_LANGUAGE_CODE,
  isSupportedLanguage,
  normalizeLanguageCode,
  validateConversationTitle,
  validateFullName,
  validateMessageContent,
  validateProfileImageUrl,
} from '@/src/utils';

/**
 * Modular student-domain services backed by database-ready repositories.
 * Enforces documented product constraints:
 * - Student is the only interactive role.
 * - Registration accepts essential fields only (no college/academic fields).
 * - College-specific queries require a resolved college context.
 * - RAG answers do not return citations to students.
 */
export const authService = {
  async getCurrentUser(userId: EntityId = DEMO_USER_ID): Promise<UserRecord | null> {
    return getRepositories().users.findById(userId);
  },

  async resolveCollegeId(userId: EntityId = DEMO_USER_ID): Promise<EntityId | null> {
    const membership = await getRepositories().memberships.getActiveMembership(userId);
    return membership?.collegeId ?? null;
  },
};

export interface StudentPreferencesSnapshot {
  userId: EntityId;
  preferredLanguage: string;
  updatedAt?: string;
}

export const profileService = {
  async getProfile(
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<StudentProfile | null> {
    if (appConfig.dataSourceMode === 'api') {
      const response = await studentApi.getProfile(options?.authToken);
      return response.data;
    }
    return getRepositories().profiles.getByUserId(userId);
  },

  async updateProfile(
    patch: Partial<
      Pick<StudentProfile, 'fullName' | 'profileImageUrl' | 'preferredLanguage'>
    >,
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<StudentProfile> {
    const cleanedPatch: Partial<
      Pick<StudentProfile, 'fullName' | 'profileImageUrl' | 'preferredLanguage'>
    > = {};

    if (patch.fullName !== undefined) {
      const nameError = validateFullName(patch.fullName);
      if (nameError) {
        throw new AppError(nameError, { category: 'validation', status: 400 });
      }
      cleanedPatch.fullName = patch.fullName.trim();
    }

    if (patch.profileImageUrl !== undefined) {
      const trimmedUrl = patch.profileImageUrl.trim();
      if (trimmedUrl) {
        const urlError = validateProfileImageUrl(trimmedUrl);
        if (urlError) {
          throw new AppError(urlError, { category: 'validation', status: 400 });
        }
        cleanedPatch.profileImageUrl = trimmedUrl;
      } else {
        cleanedPatch.profileImageUrl = undefined;
      }
    }

    if (patch.preferredLanguage !== undefined) {
      if (!isSupportedLanguage(patch.preferredLanguage)) {
        throw new AppError(
          'Preferred language must be English, Hindi, or Kannada.',
          { category: 'validation', status: 400 },
        );
      }
      cleanedPatch.preferredLanguage = normalizeLanguageCode(patch.preferredLanguage);
    }

    if (appConfig.dataSourceMode === 'api') {
      const response = await studentApi.updateProfile(
        cleanedPatch,
        options?.authToken,
      );
      return response.data;
    }
    return getRepositories().profiles.upsert(userId, cleanedPatch);
  },

  async getPreferences(
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<StudentPreferencesSnapshot> {
    const profile = await this.getProfile(userId, options);
    return {
      userId,
      preferredLanguage: normalizeLanguageCode(
        profile?.preferredLanguage ?? DEFAULT_LANGUAGE_CODE,
      ),
      updatedAt: profile?.updatedAt,
    };
  },

  async updatePreferences(
    preferredLanguage: string,
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<StudentPreferencesSnapshot> {
    const updated = await this.updateProfile({ preferredLanguage }, userId, options);
    return {
      userId,
      preferredLanguage: normalizeLanguageCode(updated.preferredLanguage),
      updatedAt: updated.updatedAt,
    };
  },

  async requestAccountDeletion(
    _userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<{ requested: true; message: string }> {
    if (appConfig.dataSourceMode === 'api') {
      const response = await studentApi.requestProfileDeletion(options?.authToken);
      return {
        requested: true,
        message: response.data.message,
      };
    }
    return {
      requested: true,
      message:
        'Your account deletion request has been recorded in mock mode. No live database data was deleted.',
    };
  },
};

export const conversationService = {
  async listThreads(
    userId: EntityId = DEMO_USER_ID,
    options?: { search?: string; authToken?: string },
  ): Promise<Conversation[]> {
    if (appConfig.dataSourceMode === 'api') {
      const response = await studentApi.listConversations(
        { search: options?.search },
        options?.authToken,
      );
      return response.data;
    }
    const items = await getRepositories().threads.listByUserId(userId);
    const search = options?.search?.trim().toLowerCase();
    if (!search) return items;
    return items.filter((item) => item.title.toLowerCase().includes(search));
  },

  async getThread(
    id: EntityId,
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<Conversation | null> {
    if (appConfig.dataSourceMode === 'api') {
      try {
        const response = await studentApi.getConversation(id, options?.authToken);
        return response.data.conversation;
      } catch (err: unknown) {
        if (err instanceof Error && 'status' in err && (err as { status?: number }).status === 404) {
          return null;
        }
        throw err;
      }
    }
    return getRepositories().threads.getById(id, userId);
  },

  async createThread(
    title: string,
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<Conversation> {
    const titleError = validateConversationTitle(title);
    if (titleError) {
      throw new AppError(titleError, { category: 'validation', status: 400 });
    }
    const cleaned = title.trim();
    if (appConfig.dataSourceMode === 'api') {
      const response = await studentApi.createConversation(cleaned, options?.authToken);
      return response.data;
    }
    return getRepositories().threads.create(userId, cleaned);
  },

  async renameThread(
    id: EntityId,
    title: string,
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<Conversation | null> {
    const titleError = validateConversationTitle(title);
    if (titleError) {
      throw new AppError(titleError, { category: 'validation', status: 400 });
    }
    const cleaned = title.trim();
    if (appConfig.dataSourceMode === 'api') {
      try {
        const response = await studentApi.updateConversation(
          id,
          { title: cleaned },
          options?.authToken,
        );
        return response.data;
      } catch (err: unknown) {
        if (err instanceof Error && 'status' in err && (err as { status?: number }).status === 404) {
          return null;
        }
        throw err;
      }
    }
    return getRepositories().threads.rename(id, userId, cleaned);
  },

  async deleteThread(
    id: EntityId,
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<boolean> {
    if (appConfig.dataSourceMode === 'api') {
      try {
        const response = await studentApi.deleteConversation(id, options?.authToken);
        return response.data.deleted;
      } catch (err: unknown) {
        if (err instanceof Error && 'status' in err && (err as { status?: number }).status === 404) {
          return false;
        }
        throw err;
      }
    }
    return getRepositories().threads.remove(id, userId);
  },

  async listMessages(
    conversationId: EntityId,
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<ChatMessage[]> {
    if (appConfig.dataSourceMode === 'api') {
      const response = await studentApi.listConversationMessages(
        conversationId,
        options?.authToken,
      );
      return response.data;
    }
    return getRepositories().messages.listByConversation(conversationId, userId);
  },

  async appendMessage(
    input: Omit<ChatMessage, 'id' | 'createdAt'>,
    options?: { authToken?: string },
  ): Promise<ChatMessage> {
    const contentError = validateMessageContent(input.content);
    if (contentError) {
      throw new AppError(contentError, { category: 'validation', status: 400 });
    }
    if (appConfig.dataSourceMode === 'api') {
      const response = await studentApi.appendConversationMessage(
        input.conversationId,
        {
          sender: input.sender,
          content: input.content.trim(),
          messageType: input.messageType,
          ...(input.language ? { language: input.language } : {}),
          status: input.status,
        },
        options?.authToken,
      );
      return response.data;
    }
    const repos = getRepositories();
    const owned = await repos.threads.getById(input.conversationId, input.userId);
    if (!owned) {
      throw new AppError('Conversation not found.', {
        category: 'not_found',
        status: 404,
      });
    }
    return repos.messages.append({
      ...input,
      content: input.content.trim(),
    });
  },
};

export interface StudyPlanGenerationRequest {
  title?: string;
  subjects: string[];
  examDates?: ExamDateEntry[];
  availability: StudyAvailabilityBlock[];
  goals?: string[];
  sessionMinutes?: number;
  breakMinutes?: number;
}

export interface StudyPlanGenerationResponse {
  title: string;
  subjects: string[];
  examDates: ExamDateEntry[];
  availability: StudyAvailabilityBlock[];
  goals: string[];
  schedule: StudyPlanSession[];
  warnings: string[];
}

export const studyPlanService = {
  async listPlans(
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<StudyPlan[]> {
    if (appConfig.dataSourceMode === 'api') {
      const response = await studentApi.listStudyPlans(options?.authToken);
      return response.data;
    }
    return getRepositories().studyPlans.listByUserId(userId);
  },

  async generatePlan(
    payload: StudyPlanGenerationRequest,
  ): Promise<StudyPlanGenerationResponse> {
    return httpClient.post<StudyPlanGenerationResponse>(
      API_ENDPOINTS.studyPlansGenerate,
      payload,
      { timeoutMs: 25000 },
    );
  },

  async savePlan(
    plan: Omit<StudyPlan, 'id' | 'createdAt' | 'updatedAt'>,
    options?: { authToken?: string },
  ): Promise<StudyPlan> {
    if (appConfig.dataSourceMode === 'api') {
      const { userId: _ignoredUserId, ...payload } = plan;
      const response = await studentApi.createStudyPlan(
        payload,
        options?.authToken,
      );
      return response.data;
    }
    return getRepositories().studyPlans.save(plan);
  },

  async updatePlan(
    id: EntityId,
    patch: Partial<Pick<StudyPlan, 'title' | 'goals' | 'schedule' | 'status'>>,
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<StudyPlan | null> {
    if (appConfig.dataSourceMode === 'api') {
      const response = await studentApi.updateStudyPlan(
        id,
        patch,
        options?.authToken,
      );
      return response.data;
    }
    return getRepositories().studyPlans.update(id, userId, patch);
  },

  async deletePlan(
    id: EntityId,
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<boolean> {
    if (appConfig.dataSourceMode === 'api') {
      const response = await studentApi.deleteStudyPlan(id, options?.authToken);
      return response.data.deleted;
    }
    return getRepositories().studyPlans.remove(id, userId);
  },
};

export interface EventSourceMeta {
  eventId: EntityId;
  collegeId: EntityId;
  collegeName?: string;
  title: string;
  sourceType: 'college_event_record';
  sourceLabel: string;
  updatedAt: string;
}

export interface EventAssistantAnswer {
  found: boolean;
  answerText: string;
  events: Array<{ event: CampusEvent; source: EventSourceMeta }>;
  sources: EventSourceMeta[];
}

export const eventService = {
  async searchEvents(
    params: Omit<EventSearchFilter, 'collegeId'> & { collegeId?: EntityId },
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<CampusEvent[]> {
    const normalizedFrom =
      params.fromDate && /^\d{4}-\d{2}-\d{2}$/.test(params.fromDate.trim())
        ? `${params.fromDate.trim()}T00:00:00.000Z`
        : params.fromDate;
    const normalizedTo =
      params.toDate && /^\d{4}-\d{2}-\d{2}$/.test(params.toDate.trim())
        ? `${params.toDate.trim()}T23:59:59.999Z`
        : params.toDate;

    if (appConfig.dataSourceMode === 'api') {
      const response = await studentApi.listEvents(
        {
          category: params.category,
          search: params.search,
          fromDate: normalizedFrom,
          toDate: normalizedTo,
        },
        options?.authToken,
      );
      return response.data;
    }

    const collegeId =
      params.collegeId ?? (await authService.resolveCollegeId(userId));
    if (!collegeId) {
      return [];
    }
    return getRepositories().events.search({
      ...params,
      fromDate: normalizedFrom,
      toDate: normalizedTo,
      collegeId,
    });
  },

  async getEventById(
    eventId: EntityId,
    userId: EntityId = DEMO_USER_ID,
  ): Promise<CampusEvent | null> {
    const collegeId = await authService.resolveCollegeId(userId);
    if (!collegeId) {
      return null;
    }
    return getRepositories().events.getById(eventId, collegeId);
  },

  async askEventsAssistant(
    payload: {
      question: string;
      category?: string;
      search?: string;
      fromDate?: string;
      toDate?: string;
    },
    options?: { authToken?: string },
  ): Promise<EventAssistantAnswer> {
    return httpClient.post<EventAssistantAnswer>(
      API_ENDPOINTS.eventsAsk,
      payload,
      {
        timeoutMs: 25000,
        headers: options?.authToken
          ? { Authorization: `Bearer ${options.authToken}` }
          : undefined,
      },
    );
  },

  async listSavedEvents(
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<SavedEvent[]> {
    if (appConfig.dataSourceMode === 'api') {
      const response = await studentApi.listSavedEvents(options?.authToken);
      return response.data;
    }
    return getRepositories().savedEvents.listByUserId(userId);
  },

  async toggleSavedEvent(
    eventId: EntityId,
    currentlySaved: boolean,
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<boolean> {
    if (appConfig.dataSourceMode === 'api') {
      if (currentlySaved) {
        await studentApi.unsaveEvent(eventId, options?.authToken);
        return false;
      }
      await studentApi.saveEvent(eventId, options?.authToken);
      return true;
    }

    const repo = getRepositories().savedEvents;
    if (currentlySaved) {
      await repo.remove(userId, eventId);
      return false;
    }
    await repo.save(userId, eventId);
    return true;
  },
};

export interface GroundedKnowledgeAnswer {
  found: boolean;
  answerText: string;
}

/**
 * Mock college-filtered knowledge lookup aligned with PRD FR-08 to FR-11.
 * Returns grounded content without exposing citations or page numbers.
 */
export const knowledgeService = {
  async askCollegeKnowledge(
    question: string,
    options?: {
      collegeId?: EntityId | null;
      category?: DocumentCategory;
      userId?: EntityId;
    },
  ): Promise<GroundedKnowledgeAnswer> {
    const resolvedCollegeId =
      options?.collegeId === undefined
        ? await authService.resolveCollegeId(options?.userId ?? DEMO_USER_ID)
        : options.collegeId;

    if (!resolvedCollegeId) {
      return {
        found: false,
        answerText:
          'College-specific information is unavailable until your account is associated with a college.',
      };
    }

    const chunks = await getRepositories().vectors.queryByCollege(
      resolvedCollegeId,
      question,
      { category: options?.category, topK: 2 },
    );

    if (chunks.length === 0) {
      return {
        found: false,
        answerText:
          'This information was not found in the available college documents.',
      };
    }

    return {
      found: true,
      answerText: chunks.map((chunk) => chunk.text).join(' '),
    };
  },
};

export const feedbackService = {
  async submit(
    payload: Omit<FeedbackRecord, 'id' | 'createdAt' | 'userId'>,
    userId: EntityId = DEMO_USER_ID,
    options?: { authToken?: string },
  ): Promise<FeedbackRecord> {
    if (appConfig.dataSourceMode === 'api') {
      const response = await studentApi.submitFeedback(
        payload,
        options?.authToken,
      );
      return response.data;
    }
    return getRepositories().feedback.submit({ ...payload, userId });
  },
};
