import type { StudyPlanSession } from '@/src/types';
import { AiOrchestrationError } from '../ai/errors';
import type {
  FormattedDaySchedule,
  NormalizedStudyPlanInput,
  ScheduleConflict,
  StudyPlanGenerateInput,
} from './types';

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const DAY_ORDER = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

export function parseTimeToMinutes(value: string): number | null {
  const match = value.trim().match(TIME_PATTERN);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatMinutesToTime(minutes: number): string {
  const clamped = Math.max(0, Math.min(minutes, 23 * 60 + 59));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function isValidIsoDate(value: string): boolean {
  const match = value.trim().match(ISO_DATE_PATTERN);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function cleanText(raw: string, maxLen: number): string {
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

export function validateStudyPlanInput(rawBody: unknown): NormalizedStudyPlanInput {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Study plan input must be a JSON object.',
      { status: 400 },
    );
  }

  const input = rawBody as Partial<StudyPlanGenerateInput>;

  if (!Array.isArray(input.subjects) || input.subjects.length === 0) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Please enter at least one subject to generate a study plan.',
      { status: 400 },
    );
  }

  const subjects = Array.from(
    new Set(
      input.subjects
        .filter((item): item is string => typeof item === 'string')
        .map((item) => cleanText(item, 80))
        .filter((item) => item.length > 0),
    ),
  );

  if (subjects.length === 0 || subjects.length > 12) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Please provide between 1 and 12 valid subjects.',
      { status: 400 },
    );
  }

  if (!Array.isArray(input.availability) || input.availability.length === 0) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Please select at least one available study day and time window.',
      { status: 400 },
    );
  }

  const availability = input.availability.slice(0, 7).map((block) => {
    if (!block || typeof block !== 'object') {
      throw new AiOrchestrationError(
        'INVALID_REQUEST',
        'Invalid study availability block.',
        { status: 400 },
      );
    }

    const dayOfWeek = typeof block.dayOfWeek === 'string' ? cleanText(block.dayOfWeek, 30) : '';
    const startTime = typeof block.startTime === 'string' ? block.startTime.trim() : '';
    const endTime = typeof block.endTime === 'string' ? block.endTime.trim() : '';
    const startMin = parseTimeToMinutes(startTime);
    const endMin = parseTimeToMinutes(endTime);

    if (!dayOfWeek || startMin === null || endMin === null || endMin <= startMin) {
      throw new AiOrchestrationError(
        'INVALID_REQUEST',
        'Each availability slot must include a valid day and an end time after the start time (HH:MM).',
        { status: 400 },
      );
    }

    return { dayOfWeek, startTime, endTime };
  });

  const examDates = Array.isArray(input.examDates)
    ? input.examDates.slice(0, 12).map((entry) => {
        if (!entry || typeof entry !== 'object') {
          throw new AiOrchestrationError(
            'INVALID_REQUEST',
            'Invalid exam date entry.',
            { status: 400 },
          );
        }
        const subject = typeof entry.subject === 'string' ? cleanText(entry.subject, 80) : '';
        const date = typeof entry.date === 'string' ? entry.date.trim() : '';
        if (!subject || !isValidIsoDate(date)) {
          throw new AiOrchestrationError(
            'INVALID_REQUEST',
            'Exam dates must include a subject and a valid date (YYYY-MM-DD).',
            { status: 400 },
          );
        }
        return { subject, date };
      })
    : [];

  const goals = Array.isArray(input.goals)
    ? input.goals
        .filter((g): g is string => typeof g === 'string')
        .map((g) => cleanText(g, 160))
        .filter((g) => g.length > 0)
        .slice(0, 10)
    : [];

  const sessionMinutes = Number(input.sessionMinutes ?? 60);
  if (!Number.isFinite(sessionMinutes) || sessionMinutes < 20 || sessionMinutes > 180) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Preferred session length must be between 20 and 180 minutes.',
      { status: 400 },
    );
  }

  const breakMinutes = Number(input.breakMinutes ?? 15);
  if (!Number.isFinite(breakMinutes) || breakMinutes < 5 || breakMinutes > 60) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Break length must be between 5 and 60 minutes.',
      { status: 400 },
    );
  }

  const rawTitle = typeof input.title === 'string' ? cleanText(input.title, 120) : '';
  const defaultTitle =
    subjects.length <= 2
      ? `${subjects.join(' & ')} Study Plan`
      : `${subjects.slice(0, 2).join(', ')} + ${subjects.length - 2} More Plan`;

  return {
    title: rawTitle || defaultTitle,
    subjects,
    examDates,
    availability,
    goals,
    sessionMinutes: Math.round(sessionMinutes),
    breakMinutes: Math.round(breakMinutes),
  };
}

function dayRank(day: string): number {
  const idx = DAY_ORDER.indexOf(day.trim().toLowerCase());
  return idx === -1 ? 99 : idx;
}

export function sortSessionsChronologically(
  sessions: StudyPlanSession[],
): StudyPlanSession[] {
  return [...sessions].sort((a, b) => {
    const dDiff = dayRank(a.day) - dayRank(b.day);
    if (dDiff !== 0) return dDiff;
    const sA = parseTimeToMinutes(a.startTime) ?? 0;
    const sB = parseTimeToMinutes(b.startTime) ?? 0;
    return sA - sB;
  });
}

export function detectScheduleConflicts(
  sessions: StudyPlanSession[],
): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];
  const byDay = new Map<string, StudyPlanSession[]>();

  for (const session of sessions) {
    const key = session.day.trim().toLowerCase();
    const list = byDay.get(key) ?? [];
    list.push(session);
    byDay.set(key, list);
  }

  for (const [, daySessions] of byDay.entries()) {
    const ordered = sortSessionsChronologically(daySessions);

    for (let i = 0; i < ordered.length; i += 1) {
      const current = ordered[i];
      const cStart = parseTimeToMinutes(current.startTime);
      const cEnd = parseTimeToMinutes(current.endTime);

      if (cStart === null || cEnd === null || cEnd <= cStart) {
        conflicts.push({
          day: current.day,
          firstSessionId: current.id,
          secondSessionId: current.id,
          reason: `Invalid time slot (${current.startTime}–${current.endTime}) on ${current.day}.`,
        });
        continue;
      }

      for (let j = i + 1; j < ordered.length; j += 1) {
        const next = ordered[j];
        const nStart = parseTimeToMinutes(next.startTime);
        const nEnd = parseTimeToMinutes(next.endTime);
        if (nStart === null || nEnd === null) continue;

        if (nStart < cEnd) {
          conflicts.push({
            day: current.day,
            firstSessionId: current.id,
            secondSessionId: next.id,
            reason: `Overlapping sessions on ${current.day}: "${current.subject}" (${current.startTime}–${current.endTime}) overlaps "${next.subject}" (${next.startTime}–${next.endTime}).`,
          });
        }
      }
    }
  }

  return conflicts;
}

export function formatScheduleByDay(
  sessions: StudyPlanSession[],
): FormattedDaySchedule[] {
  const ordered = sortSessionsChronologically(sessions);
  const grouped = new Map<string, FormattedDaySchedule>();

  for (const session of ordered) {
    const key = session.day.trim();
    const start = parseTimeToMinutes(session.startTime) ?? 0;
    const end = parseTimeToMinutes(session.endTime) ?? start;
    const duration = Math.max(end - start, 0);

    const existing = grouped.get(key) ?? {
      day: key,
      sessions: [],
      totalStudyMinutes: 0,
      totalBreakMinutes: 0,
    };

    existing.sessions.push(session);
    if (session.isBreak) {
      existing.totalBreakMinutes += duration;
    } else {
      existing.totalStudyMinutes += duration;
    }
    grouped.set(key, existing);
  }

  return Array.from(grouped.values());
}

/**
 * Validates AI-generated schedule sessions before displaying or saving.
 * Rejects empty lists, malformed times, invalid durations, and overlaps.
 */
export function validateGeneratedSchedule(
  rawSessions: unknown,
): { sessions: StudyPlanSession[]; warnings: string[] } {
  if (!Array.isArray(rawSessions) || rawSessions.length === 0) {
    throw new AiOrchestrationError(
      'INVALID_AI_RESPONSE',
      'The AI generated an empty study schedule. Please try again.',
      { status: 502, retryable: true },
    );
  }

  const sessions: StudyPlanSession[] = rawSessions.slice(0, 42).map((entry, idx) => {
    if (!entry || typeof entry !== 'object') {
      throw new AiOrchestrationError(
        'INVALID_AI_RESPONSE',
        'The AI returned an invalid study session entry.',
        { status: 502, retryable: true },
      );
    }

    const item = entry as Partial<StudyPlanSession>;
    const day = typeof item.day === 'string' ? cleanText(item.day, 30) : '';
    const startTime = typeof item.startTime === 'string' ? item.startTime.trim() : '';
    const endTime = typeof item.endTime === 'string' ? item.endTime.trim() : '';
    const isBreak = Boolean(item.isBreak);
    const subject =
      typeof item.subject === 'string' && item.subject.trim()
        ? cleanText(item.subject, 80)
        : isBreak
          ? 'Break'
          : '';
    const task =
      typeof item.task === 'string' && item.task.trim()
        ? cleanText(item.task, 200)
        : isBreak
          ? 'Short rest and hydration break'
          : '';

    const startMin = parseTimeToMinutes(startTime);
    const endMin = parseTimeToMinutes(endTime);

    if (!day || !subject || !task || startMin === null || endMin === null || endMin <= startMin) {
      throw new AiOrchestrationError(
        'INVALID_AI_RESPONSE',
        'The AI returned a study session with invalid day, subject, task, or time range.',
        { status: 502, retryable: true },
      );
    }

    return {
      id: `sess-${idx + 1}`,
      day,
      startTime,
      endTime,
      subject,
      task,
      isBreak,
    };
  });

  const conflicts = detectScheduleConflicts(sessions);
  if (conflicts.length > 0) {
    throw new AiOrchestrationError(
      'INVALID_AI_RESPONSE',
      `The generated schedule contained a time conflict: ${conflicts[0].reason}`,
      { status: 502, retryable: true },
    );
  }

  const ordered = sortSessionsChronologically(sessions);
  const warnings: string[] = [];
  if (!ordered.some((s) => s.isBreak) && ordered.length >= 2) {
    warnings.push('No explicit break sessions were scheduled; consider adding short breaks.');
  }

  return { sessions: ordered, warnings };
}
