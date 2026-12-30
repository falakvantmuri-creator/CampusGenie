import { AiOrchestrationError } from '../ai/errors';
import { isSupportedLanguageCode } from '../ai/language';
import type {
  ConversationStatus,
  MessageSender,
  MessageStatus,
  MessageType,
} from '@/src/types';
import type {
  AppendMessageInput,
  CreateConversationInput,
  UpdateConversationInput,
} from './types';

export const CONVERSATION_TITLE_MAX_LENGTH = 120;
export const MESSAGE_CONTENT_MAX_LENGTH = 4000;
export const CONVERSATION_ID_MAX_LENGTH = 120;
export const CONVERSATION_LIST_MAX_LIMIT = 100;
export const MESSAGE_LIST_MAX_LIMIT = 200;

const ALLOWED_CONVERSATION_CREATE_FIELDS = new Set(['title']);
const ALLOWED_CONVERSATION_UPDATE_FIELDS = new Set(['title', 'status']);
const ALLOWED_MESSAGE_FIELDS = new Set([
  'sender',
  'content',
  'messageType',
  'language',
  'status',
]);

const PROTECTED_IDENTITY_FIELDS = new Set([
  'userId',
  'ownerId',
  'collegeId',
  'role',
  '_id',
  'id',
]);

const ALLOWED_UPDATE_STATUSES = new Set<ConversationStatus>([
  'active',
  'archived',
]);
const ALLOWED_SENDERS = new Set<MessageSender>(['user', 'assistant']);
const ALLOWED_MESSAGE_TYPES = new Set<MessageType>([
  'general',
  'rag',
  'study-plan',
  'event',
]);
const ALLOWED_MESSAGE_STATUSES = new Set<MessageStatus>([
  'pending',
  'completed',
  'failed',
]);

function assertPlainObject(
  body: unknown,
  label: string,
): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      `${label} must be a JSON object.`,
      { status: 400 },
    );
  }
  return body as Record<string, unknown>;
}

function rejectDisallowedFields(
  obj: Record<string, unknown>,
  allowed: Set<string>,
  label: string,
): void {
  for (const key of Object.keys(obj)) {
    if (PROTECTED_IDENTITY_FIELDS.has(key)) {
      throw new AiOrchestrationError(
        'INVALID_REQUEST',
        `Protected field "${key}" cannot be set by the client.`,
        { status: 400 },
      );
    }
    if (!allowed.has(key)) {
      throw new AiOrchestrationError(
        'INVALID_REQUEST',
        `Field "${key}" is not allowed for ${label}.`,
        { status: 400 },
      );
    }
  }
}

export function validateConversationId(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Invalid conversation identifier.',
      { status: 400 },
    );
  }
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > CONVERSATION_ID_MAX_LENGTH ||
    !/^[a-zA-Z0-9_-]+$/.test(trimmed)
  ) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Invalid conversation identifier format.',
      { status: 400 },
    );
  }
  return trimmed;
}

export function validateConversationTitleInput(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Conversation title must be a string.',
      { status: 400 },
    );
  }
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Conversation title cannot be empty.',
      { status: 400 },
    );
  }
  if (trimmed.length > CONVERSATION_TITLE_MAX_LENGTH) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      `Conversation title must be ${CONVERSATION_TITLE_MAX_LENGTH} characters or fewer.`,
      { status: 400 },
    );
  }
  return trimmed;
}

export function parseCreateConversationInput(
  body: unknown,
): Required<CreateConversationInput> {
  if (body === undefined || body === null) {
    return { title: 'New conversation' };
  }
  const obj = assertPlainObject(body, 'Conversation payload');
  rejectDisallowedFields(obj, ALLOWED_CONVERSATION_CREATE_FIELDS, 'conversation creation');
  const title =
    obj.title === undefined
      ? 'New conversation'
      : validateConversationTitleInput(obj.title);
  return { title };
}

export function parseUpdateConversationInput(
  body: unknown,
): UpdateConversationInput {
  const obj = assertPlainObject(body, 'Conversation update payload');
  rejectDisallowedFields(obj, ALLOWED_CONVERSATION_UPDATE_FIELDS, 'conversation updates');

  const patch: UpdateConversationInput = {};
  if (obj.title !== undefined) {
    patch.title = validateConversationTitleInput(obj.title);
  }
  if (obj.status !== undefined) {
    if (
      typeof obj.status !== 'string' ||
      !ALLOWED_UPDATE_STATUSES.has(obj.status as ConversationStatus)
    ) {
      throw new AiOrchestrationError(
        'INVALID_REQUEST',
        'Conversation status must be "active" or "archived".',
        { status: 400 },
      );
    }
    patch.status = obj.status as 'active' | 'archived';
  }

  if (patch.title === undefined && patch.status === undefined) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Provide at least a title or status to update the conversation.',
      { status: 400 },
    );
  }
  return patch;
}

export function parseAppendMessageInput(body: unknown): {
  sender: MessageSender;
  content: string;
  messageType: MessageType;
  language?: string;
  status: MessageStatus;
} {
  const obj = assertPlainObject(body, 'Message payload');
  rejectDisallowedFields(obj, ALLOWED_MESSAGE_FIELDS, 'message creation');

  const sender = obj.sender ?? 'user';
  if (typeof sender !== 'string' || !ALLOWED_SENDERS.has(sender as MessageSender)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Message sender must be "user" or "assistant".',
      { status: 400 },
    );
  }

  if (typeof obj.content !== 'string') {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Message content must be a string.',
      { status: 400 },
    );
  }
  const content = obj.content.trim();
  if (!content) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Message content cannot be empty.',
      { status: 400 },
    );
  }
  if (content.length > MESSAGE_CONTENT_MAX_LENGTH) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      `Message content must be ${MESSAGE_CONTENT_MAX_LENGTH} characters or fewer.`,
      { status: 400 },
    );
  }

  const messageType = obj.messageType ?? 'general';
  if (
    typeof messageType !== 'string' ||
    !ALLOWED_MESSAGE_TYPES.has(messageType as MessageType)
  ) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Message type must be general, rag, study-plan, or event.',
      { status: 400 },
    );
  }

  let language: string | undefined;
  if (obj.language !== undefined) {
    if (typeof obj.language !== 'string' || !isSupportedLanguageCode(obj.language.trim())) {
      throw new AiOrchestrationError(
        'INVALID_REQUEST',
        'Language must be one of: en, hi, kn.',
        { status: 400 },
      );
    }
    language = obj.language.trim();
  }

  const status = obj.status ?? 'completed';
  if (
    typeof status !== 'string' ||
    !ALLOWED_MESSAGE_STATUSES.has(status as MessageStatus)
  ) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Message status must be pending, completed, or failed.',
      { status: 400 },
    );
  }

  return {
    sender: sender as MessageSender,
    content,
    messageType: messageType as MessageType,
    ...(language ? { language } : {}),
    status: status as MessageStatus,
  };
}

export function parseListQueryLimit(
  raw: unknown,
  defaultLimit: number,
  maxLimit: number,
): number {
  if (raw === undefined || raw === null || raw === '') return defaultLimit;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > maxLimit) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      `Limit must be an integer between 1 and ${maxLimit}.`,
      { status: 400 },
    );
  }
  return parsed;
}
