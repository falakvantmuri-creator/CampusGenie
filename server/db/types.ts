import type {
  AccountStatus,
  AuthProvider,
  DocumentCategory,
  DocumentRecord,
  EntityId,
  FeedbackRecord,
  SavedEvent,
  StudyPlan,
  UserRecord,
} from '@/src/types';
import type { ConversationStore, MessageStore } from '../conversations/types';
import type { EventCatalogAdapter } from '../events/types';
import type {
  StudentPreferencesStore,
  StudentProfileStore,
} from '../profile/types';

export const COLLECTIONS = {
  users: 'users',
  studentProfiles: 'student_profiles',
  colleges: 'colleges',
  collegeMemberships: 'college_memberships',
  conversations: 'conversations',
  messages: 'messages',
  documents: 'documents',
  studyPlans: 'study_plans',
  events: 'events',
  savedEvents: 'saved_events',
  feedback: 'feedback',
} as const;

export type CollectionName = (typeof COLLECTIONS)[keyof typeof COLLECTIONS];

export interface DatabaseHealthStatus {
  configured: boolean;
  connected: boolean;
  dbName: string;
  latencyMs?: number;
  error?: string;
}

export interface StoredUserAuthRecord extends UserRecord {
  passwordHash?: string;
}

export interface StudentUserStore {
  findByEmail(email: string): Promise<UserRecord | null>;
  findAuthRecordByEmail(email: string): Promise<StoredUserAuthRecord | null>;
  findById(id: EntityId): Promise<UserRecord | null>;
  createPasswordUser(input: {
    email: string;
    passwordHash: string;
    accountStatus?: AccountStatus;
  }): Promise<UserRecord>;
  markDeletionPending(id: EntityId): Promise<boolean>;
}

export interface StudyPlanStore {
  listByUserId(userId: EntityId): Promise<StudyPlan[]>;
  getById(id: EntityId, userId: EntityId): Promise<StudyPlan | null>;
  create(
    plan: Omit<StudyPlan, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<StudyPlan>;
  update(
    id: EntityId,
    userId: EntityId,
    patch: Partial<Pick<StudyPlan, 'title' | 'goals' | 'schedule' | 'status'>>,
  ): Promise<StudyPlan | null>;
  remove(id: EntityId, userId: EntityId): Promise<boolean>;
}

export interface SavedEventStore {
  listByUserId(userId: EntityId): Promise<SavedEvent[]>;
  save(userId: EntityId, eventId: EntityId): Promise<SavedEvent>;
  remove(userId: EntityId, eventId: EntityId): Promise<boolean>;
}

export interface DocumentMetadataUpdatePatch {
  status?: DocumentRecord['status'];
  documentName?: string;
  fileType?: string;
  storageKey?: string;
  version?: string | number;
  processedAt?: string;
  vectorIds?: string[];
  chunkCount?: number;
  lastError?: string;
}

export interface DocumentMetadataStore {
  listByCollege(
    collegeId: EntityId,
    category?: DocumentCategory,
  ): Promise<DocumentRecord[]>;
  getById(id: EntityId, collegeId: EntityId): Promise<DocumentRecord | null>;
  recordMetadata(
    input: Omit<DocumentRecord, 'id' | 'uploadedAt' | 'updatedAt'> & {
      id?: EntityId;
    },
  ): Promise<DocumentRecord>;
  updateStatus?(
    id: EntityId,
    collegeId: EntityId,
    patch: DocumentMetadataUpdatePatch,
  ): Promise<DocumentRecord | null>;
}

export interface FeedbackStore {
  listByUserId(userId: EntityId): Promise<FeedbackRecord[]>;
  submit(
    input: Omit<FeedbackRecord, 'id' | 'createdAt'>,
  ): Promise<FeedbackRecord>;
}

export interface DatabaseRepositoryBundle {
  userStore: StudentUserStore;
  profileStore: StudentProfileStore;
  preferencesStore: StudentPreferencesStore;
  conversationStore: ConversationStore;
  messageStore: MessageStore;
  studyPlanStore: StudyPlanStore;
  eventAdapter: EventCatalogAdapter;
  savedEventStore: SavedEventStore;
  documentStore: DocumentMetadataStore;
  feedbackStore: FeedbackStore;
}

export type AuthUserSummary = {
  id: EntityId;
  email: string;
  authProvider: AuthProvider;
  accountStatus: AccountStatus;
};
