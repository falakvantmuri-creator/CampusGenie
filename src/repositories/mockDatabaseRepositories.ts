import type {
  AccountStatus,
  CampusEvent,
  ChatMessage,
  CollegeMembership,
  CollegeMembershipRepository,
  Conversation,
  ConversationThreadRepository,
  DocumentCatalogRepository,
  DocumentCategory,
  DocumentRecord,
  EntityId,
  EventCatalogRepository,
  EventSearchFilter,
  FeedbackRecord,
  FeedbackRepository,
  MessageStoreRepository,
  SavedEvent,
  SavedEventRepository,
  StudentProfile,
  StudentProfileRepository,
  StudyPlan,
  StudyPlanRepository,
  UserAccountRepository,
  UserRecord,
  VectorKnowledgeRepository,
  VectorSearchResult,
} from '@/src/types';
import {
  MOCK_COLLEGE_MEMBERSHIPS,
  MOCK_CONVERSATIONS,
  MOCK_DOCUMENTS,
  MOCK_EVENTS,
  MOCK_MESSAGES,
  MOCK_SAVED_EVENTS,
  MOCK_STUDENT_PROFILES,
  MOCK_STUDY_PLANS,
  MOCK_USERS,
  MOCK_VECTOR_CHUNKS,
} from './mockDatabaseData';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export class MockUserAccountRepository implements UserAccountRepository {
  private users: UserRecord[] = [...MOCK_USERS];

  async findByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.trim().toLowerCase();
    return this.users.find((u) => u.email.toLowerCase() === normalized) ?? null;
  }

  async findById(id: EntityId): Promise<UserRecord | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }

  async create(
    input: Omit<UserRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<UserRecord> {
    const now = new Date().toISOString();
    const record: UserRecord = {
      ...input,
      email: input.email.trim().toLowerCase(),
      id: makeId('user'),
      createdAt: now,
      updatedAt: now,
    };
    this.users = [...this.users, record];
    return record;
  }

  async updateStatus(
    id: EntityId,
    status: AccountStatus,
  ): Promise<UserRecord | null> {
    const existing = this.users.find((u) => u.id === id);
    if (!existing) return null;
    const updated: UserRecord = {
      ...existing,
      accountStatus: status,
      updatedAt: new Date().toISOString(),
    };
    this.users = this.users.map((u) => (u.id === id ? updated : u));
    return updated;
  }
}

export class MockStudentProfileRepository implements StudentProfileRepository {
  private profiles: StudentProfile[] = [...MOCK_STUDENT_PROFILES];

  async getByUserId(userId: EntityId): Promise<StudentProfile | null> {
    return this.profiles.find((p) => p.userId === userId) ?? null;
  }

  async upsert(
    userId: EntityId,
    input: Partial<
      Pick<StudentProfile, 'fullName' | 'profileImageUrl' | 'preferredLanguage'>
    >,
  ): Promise<StudentProfile> {
    const now = new Date().toISOString();
    const existing = this.profiles.find((p) => p.userId === userId);
    if (existing) {
      const updated: StudentProfile = {
        ...existing,
        ...input,
        updatedAt: now,
      };
      this.profiles = this.profiles.map((p) =>
        p.userId === userId ? updated : p,
      );
      return updated;
    }

    const created: StudentProfile = {
      id: makeId('profile'),
      userId,
      fullName: input.fullName?.trim() || 'Student',
      profileImageUrl: input.profileImageUrl,
      preferredLanguage: input.preferredLanguage ?? 'en',
      createdAt: now,
      updatedAt: now,
    };
    this.profiles = [...this.profiles, created];
    return created;
  }
}

export class MockCollegeMembershipRepository
  implements CollegeMembershipRepository
{
  private memberships: CollegeMembership[] = [...MOCK_COLLEGE_MEMBERSHIPS];

  async listByUserId(userId: EntityId): Promise<CollegeMembership[]> {
    return this.memberships.filter((m) => m.userId === userId);
  }

  async getActiveMembership(userId: EntityId): Promise<CollegeMembership | null> {
    return (
      this.memberships.find(
        (m) => m.userId === userId && m.status === 'active',
      ) ?? null
    );
  }
}

export class MockConversationThreadRepository
  implements ConversationThreadRepository
{
  private threads: Conversation[] = [...MOCK_CONVERSATIONS];

  async listByUserId(userId: EntityId): Promise<Conversation[]> {
    return this.threads
      .filter((t) => t.userId === userId && t.status === 'active')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getById(id: EntityId, userId: EntityId): Promise<Conversation | null> {
    return (
      this.threads.find(
        (t) => t.id === id && t.userId === userId && t.status === 'active',
      ) ?? null
    );
  }

  async create(userId: EntityId, title: string): Promise<Conversation> {
    const now = new Date().toISOString();
    const created: Conversation = {
      id: makeId('conv'),
      userId,
      title: title.trim() || 'New conversation',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    this.threads = [created, ...this.threads];
    return created;
  }

  async rename(
    id: EntityId,
    userId: EntityId,
    title: string,
  ): Promise<Conversation | null> {
    const existing = await this.getById(id, userId);
    if (!existing) return null;
    const updated: Conversation = {
      ...existing,
      title: title.trim() || existing.title,
      updatedAt: new Date().toISOString(),
    };
    this.threads = this.threads.map((t) => (t.id === id ? updated : t));
    return updated;
  }

  async remove(id: EntityId, userId: EntityId): Promise<boolean> {
    const existing = await this.getById(id, userId);
    if (!existing) return false;
    this.threads = this.threads.map((t) =>
      t.id === id
        ? { ...t, status: 'deleted', updatedAt: new Date().toISOString() }
        : t,
    );
    return true;
  }
}

export class MockMessageStoreRepository implements MessageStoreRepository {
  private messages: ChatMessage[] = [...MOCK_MESSAGES];

  async listByConversation(
    conversationId: EntityId,
    userId: EntityId,
  ): Promise<ChatMessage[]> {
    return this.messages
      .filter((m) => m.conversationId === conversationId && m.userId === userId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async append(
    input: Omit<ChatMessage, 'id' | 'createdAt'>,
  ): Promise<ChatMessage> {
    const saved: ChatMessage = {
      ...input,
      id: makeId('cmsg'),
      createdAt: new Date().toISOString(),
    };
    this.messages = [...this.messages, saved];
    return saved;
  }
}

export class MockDocumentCatalogRepository implements DocumentCatalogRepository {
  private documents: DocumentRecord[] = [...MOCK_DOCUMENTS];

  async listByCollege(
    collegeId: EntityId,
    category?: DocumentCategory,
  ): Promise<DocumentRecord[]> {
    return this.documents.filter(
      (doc) =>
        doc.collegeId === collegeId &&
        doc.status === 'approved' &&
        (!category || doc.category === category),
    );
  }

  async getById(
    id: EntityId,
    collegeId: EntityId,
  ): Promise<DocumentRecord | null> {
    return (
      this.documents.find(
        (doc) => doc.id === id && doc.collegeId === collegeId,
      ) ?? null
    );
  }
}

export class MockStudyPlanRepository implements StudyPlanRepository {
  private plans: StudyPlan[] = [...MOCK_STUDY_PLANS];

  async listByUserId(userId: EntityId): Promise<StudyPlan[]> {
    return this.plans
      .filter((p) => p.userId === userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getById(id: EntityId, userId: EntityId): Promise<StudyPlan | null> {
    return this.plans.find((p) => p.id === id && p.userId === userId) ?? null;
  }

  async save(
    plan: Omit<StudyPlan, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<StudyPlan> {
    const now = new Date().toISOString();
    const created: StudyPlan = {
      ...plan,
      id: makeId('plan'),
      createdAt: now,
      updatedAt: now,
    };
    this.plans = [created, ...this.plans];
    return created;
  }

  async update(
    id: EntityId,
    userId: EntityId,
    patch: Partial<Pick<StudyPlan, 'title' | 'goals' | 'schedule' | 'status'>>,
  ): Promise<StudyPlan | null> {
    const existing = await this.getById(id, userId);
    if (!existing) return null;
    const updated: StudyPlan = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.plans = this.plans.map((p) => (p.id === id ? updated : p));
    return updated;
  }

  async remove(id: EntityId, userId: EntityId): Promise<boolean> {
    const existing = await this.getById(id, userId);
    if (!existing) return false;
    this.plans = this.plans.filter((p) => p.id !== id);
    return true;
  }
}

export class MockEventCatalogRepository implements EventCatalogRepository {
  private events: CampusEvent[] = [...MOCK_EVENTS];

  async search(filter: EventSearchFilter): Promise<CampusEvent[]> {
    const normalizedSearch = filter.search?.trim().toLowerCase() ?? '';
    return this.events
      .filter((evt) => {
        if (evt.collegeId !== filter.collegeId || evt.status !== 'published') {
          return false;
        }
        if (filter.category && filter.category !== 'All' && evt.category !== filter.category) {
          return false;
        }
        if (filter.fromDate && evt.startAt < filter.fromDate) {
          return false;
        }
        if (filter.toDate && evt.startAt > filter.toDate) {
          return false;
        }
        if (!normalizedSearch) return true;
        return (
          evt.title.toLowerCase().includes(normalizedSearch) ||
          evt.description.toLowerCase().includes(normalizedSearch) ||
          (evt.venue ?? '').toLowerCase().includes(normalizedSearch)
        );
      })
      .sort((a, b) => a.startAt.localeCompare(b.startAt));
  }

  async getById(id: EntityId, collegeId: EntityId): Promise<CampusEvent | null> {
    return (
      this.events.find(
        (evt) =>
          evt.id === id &&
          evt.collegeId === collegeId &&
          evt.status === 'published',
      ) ?? null
    );
  }
}

export class MockSavedEventRepository implements SavedEventRepository {
  private saved: SavedEvent[] = [...MOCK_SAVED_EVENTS];

  async listByUserId(userId: EntityId): Promise<SavedEvent[]> {
    return this.saved.filter((entry) => entry.userId === userId);
  }

  async save(userId: EntityId, eventId: EntityId): Promise<SavedEvent> {
    const existing = this.saved.find(
      (entry) => entry.userId === userId && entry.eventId === eventId,
    );
    if (existing) return existing;

    const record: SavedEvent = {
      id: makeId('saved'),
      userId,
      eventId,
      savedAt: new Date().toISOString(),
    };
    this.saved = [...this.saved, record];
    return record;
  }

  async remove(userId: EntityId, eventId: EntityId): Promise<boolean> {
    const before = this.saved.length;
    this.saved = this.saved.filter(
      (entry) => !(entry.userId === userId && entry.eventId === eventId),
    );
    return this.saved.length < before;
  }
}

export class MockFeedbackRepository implements FeedbackRepository {
  private items: FeedbackRecord[] = [];

  async submit(
    input: Omit<FeedbackRecord, 'id' | 'createdAt'>,
  ): Promise<FeedbackRecord> {
    const record: FeedbackRecord = {
      ...input,
      id: makeId('fb'),
      createdAt: new Date().toISOString(),
    };
    this.items = [...this.items, record];
    return record;
  }
}

/**
 * College-filtered keyword-scoring stand-in for Pinecone semantic retrieval.
 * Scheduled for replacement in Stage 18 (Pinecone integration).
 */
export class MockVectorKnowledgeRepository
  implements VectorKnowledgeRepository
{
  async queryByCollege(
    collegeId: EntityId,
    queryText: string,
    options?: { category?: DocumentCategory; topK?: number },
  ): Promise<VectorSearchResult[]> {
    const terms = queryText
      .toLowerCase()
      .split(/\W+/)
      .filter((term) => term.length > 2);

    if (terms.length === 0) return [];

    const topK = options?.topK ?? 3;
    const candidates = MOCK_VECTOR_CHUNKS.filter(
      (chunk) =>
        chunk.metadata.collegeId === collegeId &&
        chunk.metadata.status === 'active' &&
        (!options?.category || chunk.metadata.category === options.category),
    );

    const scored = candidates
      .map((chunk) => {
        const text = chunk.text.toLowerCase();
        const matches = terms.reduce(
          (acc, term) => acc + (text.includes(term) ? 1 : 0),
          0,
        );
        return {
          id: chunk.id,
          score: matches / terms.length,
          text: chunk.text,
          metadata: chunk.metadata,
        };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);

    return scored.slice(0, topK);
  }
}
