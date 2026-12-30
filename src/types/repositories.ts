import type {
  AssistantMessage,
  CampusResource,
  ResourceCategory,
  ScheduleItem,
} from '@/src/types/domain';

export interface ResourceQuery {
  search?: string;
  category?: ResourceCategory | 'All';
}

/**
 * Database-ready repository contract for campus resources.
 * Scheduled to be backed by MongoDB in the final database stage.
 */
export interface ResourceRepository {
  list(query?: ResourceQuery): Promise<CampusResource[]>;
  getById(id: string): Promise<CampusResource | null>;
}

/**
 * Database-ready repository contract for student schedule records.
 * Scheduled to be backed by MongoDB in the final database stage.
 */
export interface ScheduleRepository {
  listUpcoming(): Promise<ScheduleItem[]>;
}

/**
 * Database-ready repository contract for assistant conversation history.
 * Scheduled to be backed by MongoDB in the final database stage.
 */
export interface ConversationRepository {
  getMessages(): Promise<AssistantMessage[]>;
  appendMessage(message: Omit<AssistantMessage, 'id' | 'createdAt'>): Promise<AssistantMessage>;
  clearMessages(): Promise<void>;
}

/**
 * Vector-search repository contract for semantic campus knowledge retrieval.
 * Scheduled to be backed by Pinecone in the final vector database stage.
 */
export interface KnowledgeSearchRepository {
  searchRelevantResources(query: string, limit?: number): Promise<CampusResource[]>;
}
