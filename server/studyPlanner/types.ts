import type {
  ExamDateEntry,
  StudyAvailabilityBlock,
  StudyPlanSession,
} from '@/src/types';

export interface StudyPlanGenerateInput {
  title?: string;
  subjects: string[];
  examDates?: ExamDateEntry[];
  availability: StudyAvailabilityBlock[];
  goals?: string[];
  sessionMinutes?: number;
  breakMinutes?: number;
}

export interface NormalizedStudyPlanInput {
  title: string;
  subjects: string[];
  examDates: ExamDateEntry[];
  availability: StudyAvailabilityBlock[];
  goals: string[];
  sessionMinutes: number;
  breakMinutes: number;
}

export interface ScheduleConflict {
  day: string;
  firstSessionId: string;
  secondSessionId: string;
  reason: string;
}

export interface FormattedDaySchedule {
  day: string;
  sessions: StudyPlanSession[];
  totalStudyMinutes: number;
  totalBreakMinutes: number;
}

export interface GeneratedStudyPlanDraft {
  title: string;
  subjects: string[];
  examDates: ExamDateEntry[];
  availability: StudyAvailabilityBlock[];
  goals: string[];
  schedule: StudyPlanSession[];
  formattedByDay: FormattedDaySchedule[];
  warnings: string[];
}
