import type {
  AssistantMessage,
  CampusResource,
  ConversationRepository,
  KnowledgeSearchRepository,
  ResourceQuery,
  ResourceRepository,
  ScheduleItem,
  ScheduleRepository,
} from '@/src/types';
import {
  INITIAL_ASSISTANT_MESSAGES,
  MOCK_RESOURCES,
  MOCK_SCHEDULE,
} from './mockData';

export class MockResourceRepository implements ResourceRepository {
  async list(query?: ResourceQuery): Promise<CampusResource[]> {
    const normalizedSearch = query?.search?.trim().toLowerCase() ?? '';
    const category = query?.category ?? 'All';

    return MOCK_RESOURCES.filter((resource) => {
      const matchesCategory = category === 'All' || resource.category === category;
      if (!matchesCategory) return false;
      if (!normalizedSearch) return true;

      return (
        resource.title.toLowerCase().includes(normalizedSearch) ||
        resource.summary.toLowerCase().includes(normalizedSearch) ||
        resource.location.toLowerCase().includes(normalizedSearch) ||
        resource.category.toLowerCase().includes(normalizedSearch)
      );
    });
  }

  async getById(id: string): Promise<CampusResource | null> {
    return MOCK_RESOURCES.find((resource) => resource.id === id) ?? null;
  }
}

export class MockScheduleRepository implements ScheduleRepository {
  async listUpcoming(): Promise<ScheduleItem[]> {
    return [...MOCK_SCHEDULE];
  }
}

export class MockConversationRepository implements ConversationRepository {
  private messages: AssistantMessage[] = [...INITIAL_ASSISTANT_MESSAGES];

  async getMessages(): Promise<AssistantMessage[]> {
    return [...this.messages];
  }

  async appendMessage(
    message: Omit<AssistantMessage, 'id' | 'createdAt'>,
  ): Promise<AssistantMessage> {
    const saved: AssistantMessage = {
      ...message,
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
    };
    this.messages = [...this.messages, saved];
    return saved;
  }

  async clearMessages(): Promise<void> {
    this.messages = [...INITIAL_ASSISTANT_MESSAGES];
  }
}

/**
 * Simple keyword-overlap stand-in for Pinecone semantic retrieval.
 * Scheduled for replacement in the final vector database stage.
 */
export class MockKnowledgeSearchRepository implements KnowledgeSearchRepository {
  async searchRelevantResources(
    query: string,
    limit = 3,
  ): Promise<CampusResource[]> {
    const terms = query
      .toLowerCase()
      .split(/\W+/)
      .filter((term) => term.length > 2);

    if (terms.length === 0) {
      return [];
    }

    const scored = MOCK_RESOURCES.map((resource) => {
      const haystack =
        `${resource.title} ${resource.category} ${resource.summary} ${resource.location}`.toLowerCase();
      const score = terms.reduce(
        (total, term) => total + (haystack.includes(term) ? 1 : 0),
        0,
      );
      return { resource, score };
    })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score);

    return scored.slice(0, limit).map((entry) => entry.resource);
  }
}
