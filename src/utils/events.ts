import type { CampusEvent } from '@/src/types';

const ISO_DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidEventDateInput(value: string): boolean {
  const match = value.trim().match(ISO_DATE_ONLY);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function normalizeEventDateBound(
  raw: string | undefined,
  bound: 'start' | 'end',
): string | undefined {
  if (!raw || !raw.trim()) return undefined;
  const trimmed = raw.trim();
  if (ISO_DATE_ONLY.test(trimmed)) {
    return bound === 'start'
      ? `${trimmed}T00:00:00.000Z`
      : `${trimmed}T23:59:59.999Z`;
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : undefined;
}

export function validateEventDateRange(
  fromDate: string,
  toDate: string,
): string | null {
  if (fromDate && !isValidEventDateInput(fromDate)) {
    return 'Please enter a valid start date (YYYY-MM-DD).';
  }
  if (toDate && !isValidEventDateInput(toDate)) {
    return 'Please enter a valid end date (YYYY-MM-DD).';
  }
  if (fromDate && toDate && fromDate > toDate) {
    return 'Start date cannot be after end date.';
  }
  return null;
}

export function formatEventDate(isoTimestamp?: string): string {
  if (!isoTimestamp) return 'Date not specified';
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return 'Date not specified';
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}

export function formatEventTimeRange(startAt?: string, endAt?: string): string {
  if (!startAt) return 'Time not specified';
  const start = new Date(startAt);
  if (Number.isNaN(start.getTime())) return 'Time not specified';

  const fmt = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
  const startText = fmt.format(start);

  if (!endAt) {
    return `${startText} (end time not specified)`;
  }

  const end = new Date(endAt);
  if (Number.isNaN(end.getTime()) || end.getTime() <= start.getTime()) {
    return `${startText} (end time not specified)`;
  }

  return `${startText} – ${fmt.format(end)}`;
}

export function formatEventVenue(venue?: string): string {
  return venue && venue.trim() ? venue.trim() : 'Venue not specified';
}

export function formatEventCategory(category?: string): string {
  return category && category.trim() ? category.trim() : 'Uncategorized';
}

export function getEventSourceLabel(event: CampusEvent): string {
  return `College Event Record (${event.id})`;
}

export function sanitizeExternalEventUrl(rawUrl?: string): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function isDisplayableEvent(event: unknown): event is CampusEvent {
  if (!event || typeof event !== 'object') return false;
  const candidate = event as Partial<CampusEvent>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.trim().length > 0 &&
    typeof candidate.collegeId === 'string' &&
    candidate.collegeId.trim().length > 0 &&
    typeof candidate.title === 'string' &&
    candidate.title.trim().length > 0 &&
    typeof candidate.description === 'string' &&
    candidate.description.trim().length > 0 &&
    typeof candidate.startAt === 'string' &&
    Number.isFinite(Date.parse(candidate.startAt)) &&
    candidate.status === 'published'
  );
}
