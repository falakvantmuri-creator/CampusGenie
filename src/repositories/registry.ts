import type {
  CollegeMembershipRepository,
  ConversationRepository,
  ConversationThreadRepository,
  DocumentCatalogRepository,
  EventCatalogRepository,
  FeedbackRepository,
  KnowledgeSearchRepository,
  MessageStoreRepository,
  ResourceRepository,
  SavedEventRepository,
  ScheduleRepository,
  StudentProfileRepository,
  StudyPlanRepository,
  UserAccountRepository,
  VectorKnowledgeRepository,
} from '@/src/types';
import {
  MockCollegeMembershipRepository,
  MockConversationThreadRepository,
  MockDocumentCatalogRepository,
  MockEventCatalogRepository,
  MockFeedbackRepository,
  MockMessageStoreRepository,
  MockSavedEventRepository,
  MockStudentProfileRepository,
  MockStudyPlanRepository,
  MockUserAccountRepository,
  MockVectorKnowledgeRepository,
} from './mockDatabaseRepositories';
import {
  MockConversationRepository,
  MockKnowledgeSearchRepository,
  MockResourceRepository,
  MockScheduleRepository,
} from './mockRepositories';

/**
 * Centralized repository container.
 * Swap mock implementations here for MongoDB Atlas and Pinecone adapters
 * during the final database stages without changing UI components or services.
 */
export interface RepositoryContainer {
  // Legacy baseline repositories preserved from Stage 1
  resources: ResourceRepository;
  schedule: ScheduleRepository;
  conversation: ConversationRepository;
  knowledge: KnowledgeSearchRepository;
  // Database-ready repositories aligned with DATABASE_DESIGN.md
  users: UserAccountRepository;
  profiles: StudentProfileRepository;
  memberships: CollegeMembershipRepository;
  threads: ConversationThreadRepository;
  messages: MessageStoreRepository;
  documents: DocumentCatalogRepository;
  studyPlans: StudyPlanRepository;
  events: EventCatalogRepository;
  savedEvents: SavedEventRepository;
  feedback: FeedbackRepository;
  vectors: VectorKnowledgeRepository;
}

export function createMockRepositoryContainer(): RepositoryContainer {
  return {
    resources: new MockResourceRepository(),
    schedule: new MockScheduleRepository(),
    conversation: new MockConversationRepository(),
    knowledge: new MockKnowledgeSearchRepository(),
    users: new MockUserAccountRepository(),
    profiles: new MockStudentProfileRepository(),
    memberships: new MockCollegeMembershipRepository(),
    threads: new MockConversationThreadRepository(),
    messages: new MockMessageStoreRepository(),
    documents: new MockDocumentCatalogRepository(),
    studyPlans: new MockStudyPlanRepository(),
    events: new MockEventCatalogRepository(),
    savedEvents: new MockSavedEventRepository(),
    feedback: new MockFeedbackRepository(),
    vectors: new MockVectorKnowledgeRepository(),
  };
}

let activeContainer: RepositoryContainer | null = null;

export function getRepositories(): RepositoryContainer {
  if (!activeContainer) {
    activeContainer = createMockRepositoryContainer();
  }
  return activeContainer;
}

export function setRepositories(container: RepositoryContainer): void {
  activeContainer = container;
}

export function resetRepositories(): void {
  activeContainer = null;
}
