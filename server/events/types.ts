import type { CampusEvent, EntityId } from '@/src/types';

export interface EventSourceReference {
  eventId: EntityId;
  collegeId: EntityId;
  collegeName?: string;
  title: string;
  sourceType: 'college_event_record';
  sourceLabel: string;
  updatedAt: string;
}

export interface NormalizedEventFilter {
  collegeId: EntityId;
  category?: string;
  search?: string;
  fromDate?: string;
  toDate?: string;
}

export interface ValidatedEventResult {
  event: CampusEvent;
  source: EventSourceReference;
}

export interface EventListResponse {
  collegeId: EntityId | null;
  events: ValidatedEventResult[];
  invalidSkippedCount: number;
  message?: string;
}

export interface EventAssistantRequest {
  question: string;
  category?: string;
  search?: string;
  fromDate?: string;
  toDate?: string;
}

export interface EventAssistantResponse {
  found: boolean;
  answerText: string;
  events: ValidatedEventResult[];
  sources: EventSourceReference[];
}

export interface EventCatalogAdapter {
  resolveCollegeId(userId?: EntityId): Promise<EntityId | null>;
  getCollegeName(collegeId: EntityId): Promise<string | undefined>;
  listRawByCollege(collegeId: EntityId): Promise<CampusEvent[]>;
  getRawById(id: EntityId, collegeId: EntityId): Promise<CampusEvent | null>;
}
