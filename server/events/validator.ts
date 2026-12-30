import type { CampusEvent, EntityId, EventStatus } from '@/src/types';
import { AiOrchestrationError } from '../ai/errors';
import type {
  EventSourceReference,
  NormalizedEventFilter,
  ValidatedEventResult,
} from './types';

const ALLOWED_STATUSES: ReadonlySet<EventStatus> = new Set([
  'draft',
  'published',
  'cancelled',
  'completed',
]);

const ISO_DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function cleanText(raw: string, maxLen: number): string {
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function isValidIsoTimestamp(value: string): boolean {
  if (!value || typeof value !== 'string') return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed);
}

function parseFilterDateBound(raw: string, bound: 'start' | 'end'): string {
  const trimmed = raw.trim();
  const dateOnly = trimmed.match(ISO_DATE_ONLY_PATTERN);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    const check = new Date(Date.UTC(year, month - 1, day));
    const valid =
      check.getUTCFullYear() === year &&
      check.getUTCMonth() === month - 1 &&
      check.getUTCDate() === day;
    if (!valid) {
      throw new AiOrchestrationError(
        'INVALID_REQUEST',
        `Invalid ${bound === 'start' ? 'from' : 'to'} date. Use a valid calendar date (YYYY-MM-DD).`,
        { status: 400 },
      );
    }
    return bound === 'start'
      ? `${trimmed}T00:00:00.000Z`
      : `${trimmed}T23:59:59.999Z`;
  }

  if (!isValidIsoTimestamp(trimmed)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      `Invalid ${bound === 'start' ? 'from' : 'to'} date filter format.`,
      { status: 400 },
    );
  }
  return new Date(trimmed).toISOString();
}

export function validateEventFilter(
  collegeId: EntityId,
  raw: {
    category?: unknown;
    search?: unknown;
    fromDate?: unknown;
    toDate?: unknown;
  },
): NormalizedEventFilter {
  const category =
    typeof raw.category === 'string' && raw.category.trim()
      ? cleanText(raw.category, 40)
      : undefined;
  const search =
    typeof raw.search === 'string' && raw.search.trim()
      ? cleanText(raw.search, 120)
      : undefined;
  const fromDate =
    typeof raw.fromDate === 'string' && raw.fromDate.trim()
      ? parseFilterDateBound(raw.fromDate, 'start')
      : undefined;
  const toDate =
    typeof raw.toDate === 'string' && raw.toDate.trim()
      ? parseFilterDateBound(raw.toDate, 'end')
      : undefined;

  if (fromDate && toDate && Date.parse(fromDate) > Date.parse(toDate)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'The start date filter cannot be after the end date filter.',
      { status: 400 },
    );
  }

  return {
    collegeId,
    category: category && category.toLowerCase() !== 'all' ? category : undefined,
    search,
    fromDate,
    toDate,
  };
}

/**
 * Strictly validates a raw event record from storage/mock seed data.
 * Rejects incomplete or malformed records so invalid data is never shown.
 */
export function validateCampusEvent(raw: unknown): CampusEvent | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const candidate = raw as Partial<CampusEvent>;
  if (
    typeof candidate.id !== 'string' ||
    !candidate.id.trim() ||
    typeof candidate.collegeId !== 'string' ||
    !candidate.collegeId.trim() ||
    typeof candidate.title !== 'string' ||
    !candidate.title.trim() ||
    typeof candidate.description !== 'string' ||
    !candidate.description.trim() ||
    typeof candidate.category !== 'string' ||
    !candidate.category.trim() ||
    typeof candidate.startAt !== 'string' ||
    !isValidIsoTimestamp(candidate.startAt) ||
    typeof candidate.status !== 'string' ||
    !ALLOWED_STATUSES.has(candidate.status as EventStatus)
  ) {
    return null;
  }

  let endAt: string | undefined;
  if (candidate.endAt !== undefined && candidate.endAt !== null && candidate.endAt !== '') {
    if (
      typeof candidate.endAt !== 'string' ||
      !isValidIsoTimestamp(candidate.endAt) ||
      Date.parse(candidate.endAt) <= Date.parse(candidate.startAt)
    ) {
      return null;
    }
    endAt = candidate.endAt;
  }

  let registrationUrl: string | undefined;
  if (typeof candidate.registrationUrl === 'string' && candidate.registrationUrl.trim()) {
    try {
      const parsedUrl = new URL(candidate.registrationUrl.trim());
      if (parsedUrl.protocol === 'https:') {
        registrationUrl = parsedUrl.toString();
      }
    } catch {
      // Drop malformed URLs rather than exposing unsafe links.
    }
  }

  return {
    id: cleanText(candidate.id, 80),
    collegeId: cleanText(candidate.collegeId, 80),
    title: cleanText(candidate.title, 160),
    category: cleanText(candidate.category, 40),
    description: cleanText(candidate.description, 1200),
    startAt: candidate.startAt,
    endAt,
    venue:
      typeof candidate.venue === 'string' && candidate.venue.trim()
        ? cleanText(candidate.venue, 160)
        : undefined,
    status: candidate.status as EventStatus,
    registrationUrl,
    createdAt:
      typeof candidate.createdAt === 'string' && isValidIsoTimestamp(candidate.createdAt)
        ? candidate.createdAt
        : candidate.startAt,
    updatedAt:
      typeof candidate.updatedAt === 'string' && isValidIsoTimestamp(candidate.updatedAt)
        ? candidate.updatedAt
        : candidate.startAt,
  };
}

export function buildEventSourceReference(
  event: CampusEvent,
  collegeName?: string,
): EventSourceReference {
  return {
    eventId: event.id,
    collegeId: event.collegeId,
    collegeName,
    title: event.title,
    sourceType: 'college_event_record',
    sourceLabel: collegeName
      ? `${collegeName} Event Record (${event.id})`
      : `College Event Record (${event.id})`,
    updatedAt: event.updatedAt,
  };
}

export function filterActiveCollegeEvents(
  rawEvents: unknown[],
  filter: NormalizedEventFilter,
  collegeName?: string,
): { results: ValidatedEventResult[]; invalidSkippedCount: number } {
  let invalidSkippedCount = 0;
  const searchLower = filter.search?.toLowerCase() ?? '';
  const categoryLower = filter.category?.toLowerCase() ?? '';
  const fromMs = filter.fromDate ? Date.parse(filter.fromDate) : undefined;
  const toMs = filter.toDate ? Date.parse(filter.toDate) : undefined;

  const valid: CampusEvent[] = [];

  for (const raw of rawEvents) {
    const validated = validateCampusEvent(raw);
    if (!validated) {
      invalidSkippedCount += 1;
      continue;
    }

    // Strict tenant isolation and active-published-only rule.
    if (validated.collegeId !== filter.collegeId) continue;
    if (validated.status !== 'published') continue;

    if (categoryLower && validated.category.toLowerCase() !== categoryLower) {
      continue;
    }

    const startMs = Date.parse(validated.startAt);
    if (fromMs !== undefined && startMs < fromMs) continue;
    if (toMs !== undefined && startMs > toMs) continue;

    if (searchLower) {
      const haystack = `${validated.title} ${validated.description} ${validated.venue ?? ''} ${validated.category}`.toLowerCase();
      if (!haystack.includes(searchLower)) continue;
    }

    valid.push(validated);
  }

  valid.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));

  return {
    results: valid.map((event) => ({
      event,
      source: buildEventSourceReference(event, collegeName),
    })),
    invalidSkippedCount,
  };
}
