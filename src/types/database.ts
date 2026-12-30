/**
 * Database-ready domain contracts aligned with DATABASE_DESIGN.md (v1.0).
 *
 * These interfaces prepare the architecture for multi-college MongoDB Atlas
 * and Pinecone integration in the final database stages without connecting
 * any live database prematurely.
 *
 * Key rules preserved from documentation:
 * - Student is the only interactive end-user role (no faculty/admin accounts).
 * - Registration collects only essential fields (no college/academic fields).
 * - College-specific records carry `collegeId` for tenant isolation.
 * - Student-facing RAG responses do not expose citations; chunk metadata
 *   retains internal traceability fields only.
 */

export type EntityId = string;
export type IsoDateString = string;

export type AuthProvider = 'password' | 'google';
export type AccountStatus =
  | 'active'
  | 'pending_verification'
  | 'disabled'
  | 'deletion_pending';

/** 4.1 `users` collection */
export interface UserRecord {
  id: EntityId;
  email: string;
  authProvider: AuthProvider;
  googleSubject?: string;
  accountStatus: AccountStatus;
  createdAt: IsoDateString;
  updatedAt: IsoDateString;
}

/** 4.2 `student_profiles` collection */
export interface StudentProfile {
  id: EntityId;
  userId: EntityId;
  fullName: string;
  profileImageUrl?: string;
  preferredLanguage?: string;
  createdAt: IsoDateString;
  updatedAt: IsoDateString;
}

export type CollegeStatus = 'active' | 'inactive';

/** 4.3 `colleges` collection */
export interface College {
  id: EntityId;
  name: string;
  slug: string;
  status: CollegeStatus;
  createdAt: IsoDateString;
  updatedAt: IsoDateString;
}

export type MembershipStatus = 'pending' | 'active' | 'revoked';

/** 4.4 `college_memberships` collection (post-registration association) */
export interface CollegeMembership {
  id: EntityId;
  userId: EntityId;
  collegeId: EntityId;
  status: MembershipStatus;
  associationMethod: string;
  createdAt: IsoDateString;
  updatedAt: IsoDateString;
}

export type ConversationStatus = 'active' | 'archived' | 'deleted';

/** 4.5 `conversations` collection */
export interface Conversation {
  id: EntityId;
  userId: EntityId;
  title: string;
  status: ConversationStatus;
  createdAt: IsoDateString;
  updatedAt: IsoDateString;
}

export type MessageSender = 'user' | 'assistant';
export type MessageType = 'general' | 'rag' | 'study-plan' | 'event';
export type MessageStatus = 'pending' | 'completed' | 'failed';

/** 4.6 `messages` collection */
export interface ChatMessage {
  id: EntityId;
  conversationId: EntityId;
  userId: EntityId;
  sender: MessageSender;
  content: string;
  messageType: MessageType;
  language?: string;
  status: MessageStatus;
  createdAt: IsoDateString;
}

export type DocumentCategory =
  | 'handbook'
  | 'syllabus'
  | 'calendar'
  | 'exam_schedule'
  | 'notice'
  | 'circular'
  | 'subject_material';

export type DocumentStatus =
  | 'pending'
  | 'processing'
  | 'approved'
  | 'failed'
  | 'inactive';

/** 4.7 `documents` collection */
export interface DocumentRecord {
  id: EntityId;
  collegeId: EntityId;
  documentName: string;
  category: DocumentCategory;
  fileType: string;
  storageKey: string;
  version: string | number;
  status: DocumentStatus;
  vectorIds?: string[];
  chunkCount?: number;
  lastError?: string;
  uploadedAt: IsoDateString;
  processedAt?: IsoDateString;
  updatedAt: IsoDateString;
}

/** 4.8 Pinecone vector chunk metadata (internal traceability only) */
export interface PineconeChunkMetadata {
  collegeId: EntityId;
  documentId: EntityId;
  chunkId: string;
  category: DocumentCategory;
  documentVersion: string | number;
  status: 'active' | 'inactive';
  sourceFilename?: string;
  page?: number;
  section?: string;
}

export interface VectorSearchResult {
  id: string;
  score: number;
  text: string;
  metadata: PineconeChunkMetadata;
}

export interface ExamDateEntry {
  subject: string;
  date: IsoDateString;
}

export interface StudyAvailabilityBlock {
  dayOfWeek: string;
  startTime: string;
  endTime: string;
}

export interface StudyPlanSession {
  id: string;
  day: string;
  startTime: string;
  endTime: string;
  subject: string;
  task: string;
  isBreak: boolean;
}

export type StudyPlanStatus = 'active' | 'completed' | 'archived';

/** 4.9 `study_plans` collection */
export interface StudyPlan {
  id: EntityId;
  userId: EntityId;
  title: string;
  subjects: string[];
  examDates: ExamDateEntry[];
  availability: StudyAvailabilityBlock[];
  goals: string[];
  schedule: StudyPlanSession[];
  status: StudyPlanStatus;
  createdAt: IsoDateString;
  updatedAt: IsoDateString;
}

export type EventStatus = 'draft' | 'published' | 'cancelled' | 'completed';

/** 4.10 `events` collection */
export interface CampusEvent {
  id: EntityId;
  collegeId: EntityId;
  title: string;
  category: string;
  description: string;
  startAt: IsoDateString;
  endAt?: IsoDateString;
  venue?: string;
  status: EventStatus;
  registrationUrl?: string;
  createdAt: IsoDateString;
  updatedAt: IsoDateString;
}

/** 4.11 `saved_events` collection */
export interface SavedEvent {
  id: EntityId;
  userId: EntityId;
  eventId: EntityId;
  savedAt: IsoDateString;
}

/** 4.12 `feedback` collection */
export interface FeedbackRecord {
  id: EntityId;
  userId: EntityId;
  conversationId?: EntityId;
  messageId?: EntityId;
  rating?: number;
  comment?: string;
  createdAt: IsoDateString;
}

/* -------------------------------------------------------------------------- */
/* Database-ready repository interfaces (implemented with mocks until final   */
/* MongoDB Atlas and Pinecone integration stages).                            */
/* -------------------------------------------------------------------------- */

export interface EventSearchFilter {
  collegeId: EntityId;
  category?: string;
  fromDate?: IsoDateString;
  toDate?: IsoDateString;
  search?: string;
}

export interface UserAccountRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: EntityId): Promise<UserRecord | null>;
  create(input: Omit<UserRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<UserRecord>;
  updateStatus(id: EntityId, status: AccountStatus): Promise<UserRecord | null>;
}

export interface StudentProfileRepository {
  getByUserId(userId: EntityId): Promise<StudentProfile | null>;
  upsert(
    userId: EntityId,
    input: Partial<Pick<StudentProfile, 'fullName' | 'profileImageUrl' | 'preferredLanguage'>>,
  ): Promise<StudentProfile>;
}

export interface CollegeMembershipRepository {
  listByUserId(userId: EntityId): Promise<CollegeMembership[]>;
  getActiveMembership(userId: EntityId): Promise<CollegeMembership | null>;
}

export interface ConversationThreadRepository {
  listByUserId(userId: EntityId): Promise<Conversation[]>;
  getById(id: EntityId, userId: EntityId): Promise<Conversation | null>;
  create(userId: EntityId, title: string): Promise<Conversation>;
  rename(id: EntityId, userId: EntityId, title: string): Promise<Conversation | null>;
  remove(id: EntityId, userId: EntityId): Promise<boolean>;
}

export interface MessageStoreRepository {
  listByConversation(conversationId: EntityId, userId: EntityId): Promise<ChatMessage[]>;
  append(input: Omit<ChatMessage, 'id' | 'createdAt'>): Promise<ChatMessage>;
}

export interface DocumentCatalogRepository {
  listByCollege(collegeId: EntityId, category?: DocumentCategory): Promise<DocumentRecord[]>;
  getById(id: EntityId, collegeId: EntityId): Promise<DocumentRecord | null>;
}

export interface StudyPlanRepository {
  listByUserId(userId: EntityId): Promise<StudyPlan[]>;
  getById(id: EntityId, userId: EntityId): Promise<StudyPlan | null>;
  save(plan: Omit<StudyPlan, 'id' | 'createdAt' | 'updatedAt'>): Promise<StudyPlan>;
  update(
    id: EntityId,
    userId: EntityId,
    patch: Partial<Pick<StudyPlan, 'title' | 'goals' | 'schedule' | 'status'>>,
  ): Promise<StudyPlan | null>;
  remove(id: EntityId, userId: EntityId): Promise<boolean>;
}

export interface EventCatalogRepository {
  search(filter: EventSearchFilter): Promise<CampusEvent[]>;
  getById(id: EntityId, collegeId: EntityId): Promise<CampusEvent | null>;
}

export interface SavedEventRepository {
  listByUserId(userId: EntityId): Promise<SavedEvent[]>;
  save(userId: EntityId, eventId: EntityId): Promise<SavedEvent>;
  remove(userId: EntityId, eventId: EntityId): Promise<boolean>;
}

export interface FeedbackRepository {
  submit(input: Omit<FeedbackRecord, 'id' | 'createdAt'>): Promise<FeedbackRecord>;
}

export interface VectorKnowledgeRepository {
  queryByCollege(
    collegeId: EntityId,
    queryText: string,
    options?: { category?: DocumentCategory; topK?: number },
  ): Promise<VectorSearchResult[]>;
}
