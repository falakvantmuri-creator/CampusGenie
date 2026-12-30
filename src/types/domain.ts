export type ResourceCategory =
  | 'Academic'
  | 'Library'
  | 'Housing'
  | 'Student Services'
  | 'Health';

export interface CampusResource {
  id: string;
  title: string;
  category: ResourceCategory;
  location: string;
  hours: string;
  summary: string;
  contact: string;
}

export type ScheduleItemType = 'Class' | 'Deadline' | 'Office Hours' | 'Event';

export interface ScheduleItem {
  id: string;
  title: string;
  type: ScheduleItemType;
  date: string;
  timeRange: string;
  location: string;
}

export type MessageRole = 'user' | 'assistant';

export interface AssistantCitation {
  resourceId: string;
  title: string;
  category: ResourceCategory;
}

export interface AssistantMessage {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: string;
  citations?: AssistantCitation[];
}

export interface AssistantReplyPayload {
  message: AssistantMessage;
  matchedResources: CampusResource[];
}

/**
 * Shared response envelope for backend API compatibility.
 */
export interface ApiResponse<T> {
  data: T;
  meta?: {
    source: 'mock' | 'mongodb' | 'pinecone' | 'gemini';
    timestamp: string;
  };
}
