import type {
  AssistantReplyPayload,
  CampusEvent,
  CampusResource,
  DocumentCategory,
  EntityId,
  EventSearchFilter,
  ResourceQuery,
  ScheduleItem,
  StudyPlan,
  UserRecord,
  VectorSearchResult,
} from '@/src/types';

/**
 * Planned backend service contracts for Stage 8+ Express routes.
 * No live MongoDB, Pinecone, or Gemini connections are initialized in Stage 2.
 */
export interface BackendDataAdapter {
  listResources(query?: ResourceQuery): Promise<CampusResource[]>;
  listSchedule(): Promise<ScheduleItem[]>;
}

export interface BackendVectorAdapter {
  searchCampusKnowledge(query: string, limit?: number): Promise<CampusResource[]>;
}

export interface BackendAssistantAdapter {
  generateAnswer(prompt: string): Promise<AssistantReplyPayload>;
}

export interface BackendAuthAdapter {
  findUserByEmail(email: string): Promise<UserRecord | null>;
  verifySession(token: string): Promise<{ userId: EntityId } | null>;
}

export interface BackendRagAdapter {
  retrieveByCollege(
    collegeId: EntityId,
    query: string,
    options?: { category?: DocumentCategory; topK?: number },
  ): Promise<VectorSearchResult[]>;
}

export interface BackendEventAdapter {
  searchEvents(filter: EventSearchFilter): Promise<CampusEvent[]>;
}

export interface BackendStudyPlanAdapter {
  listPlansForUser(userId: EntityId): Promise<StudyPlan[]>;
  savePlan(
    plan: Omit<StudyPlan, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<StudyPlan>;
}
