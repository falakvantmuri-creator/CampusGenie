import type { StudyPlanSession } from '@/src/types';

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

const DAY_ORDER = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

export function parseStudyTime(value: string): number | null {
  const match = value.trim().match(TIME_PATTERN);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function getSessionDurationMinutes(session: StudyPlanSession): number {
  const start = parseStudyTime(session.startTime);
  const end = parseStudyTime(session.endTime);
  if (start === null || end === null || end <= start) return 0;
  return end - start;
}

export function groupStudySessionsByDay(
  sessions: StudyPlanSession[],
): Array<{ day: string; sessions: StudyPlanSession[]; totalMinutes: number }> {
  const sorted = [...sessions].sort((a, b) => {
    const da = DAY_ORDER.indexOf(a.day.trim().toLowerCase());
    const db = DAY_ORDER.indexOf(b.day.trim().toLowerCase());
    const dayDiff = (da === -1 ? 99 : da) - (db === -1 ? 99 : db);
    if (dayDiff !== 0) return dayDiff;
    return (parseStudyTime(a.startTime) ?? 0) - (parseStudyTime(b.startTime) ?? 0);
  });

  const map = new Map<
    string,
    { day: string; sessions: StudyPlanSession[]; totalMinutes: number }
  >();

  for (const session of sorted) {
    const key = session.day.trim();
    const existing = map.get(key) ?? { day: key, sessions: [], totalMinutes: 0 };
    existing.sessions.push(session);
    existing.totalMinutes += getSessionDurationMinutes(session);
    map.set(key, existing);
  }

  return Array.from(map.values());
}

/**
 * Client-side conflict check used before saving inline edits to a timetable.
 */
export function findClientScheduleConflicts(
  sessions: StudyPlanSession[],
): string[] {
  const warnings: string[] = [];
  const groups = groupStudySessionsByDay(sessions);

  for (const group of groups) {
    for (let i = 0; i < group.sessions.length; i += 1) {
      const a = group.sessions[i];
      const aStart = parseStudyTime(a.startTime);
      const aEnd = parseStudyTime(a.endTime);

      if (aStart === null || aEnd === null || aEnd <= aStart) {
        warnings.push(
          `Invalid time range (${a.startTime}–${a.endTime}) on ${a.day}. End time must be after start time.`,
        );
        continue;
      }

      for (let j = i + 1; j < group.sessions.length; j += 1) {
        const b = group.sessions[j];
        const bStart = parseStudyTime(b.startTime);
        const bEnd = parseStudyTime(b.endTime);
        if (bStart === null || bEnd === null) continue;
        if (bStart < aEnd) {
          warnings.push(
            `Overlap on ${a.day}: "${a.subject}" (${a.startTime}–${a.endTime}) conflicts with "${b.subject}" (${b.startTime}–${b.endTime}).`,
          );
        }
      }
    }
  }

  return warnings;
}
