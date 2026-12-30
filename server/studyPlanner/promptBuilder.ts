import { CAMPUSGENIE_SYSTEM_INSTRUCTION } from '../ai/promptBuilder';
import type { NormalizedStudyPlanInput } from './types';

/**
 * Centralized prompt builder for structured JSON study plan generation.
 * Reuses Stage 8's CampusGenie system instruction.
 */
export function buildStudyPlanPrompt(input: NormalizedStudyPlanInput): {
  systemInstruction: string;
  input: string;
} {
  const systemInstruction = [
    CAMPUSGENIE_SYSTEM_INSTRUCTION,
    '',
    'Task mode: Structured AI Study Planner.',
    'Output format rules:',
    '- Respond ONLY with valid raw JSON (no markdown fences, no commentary).',
    '- JSON schema:',
    '  { "title": string, "goals": string[], "schedule": [{ "day": string, "startTime": "HH:MM", "endTime": "HH:MM", "subject": string, "task": string, "isBreak": boolean }] }',
    'Scheduling rules:',
    '- Use ONLY the student-provided subjects, days, and available time windows.',
    '- Use 24-hour HH:MM format with endTime strictly after startTime.',
    '- Do NOT create overlapping sessions on the same day.',
    '- Include short break sessions (isBreak: true, subject: "Break") between study blocks.',
    '- Do NOT invent official college exam dates, syllabus codes, or institutional policies.',
  ].join('\n');

  const payload = {
    title: input.title,
    subjects: input.subjects,
    examDates: input.examDates,
    availability: input.availability,
    goals: input.goals,
    preferredSessionMinutes: input.sessionMinutes,
    preferredBreakMinutes: input.breakMinutes,
  };

  return {
    systemInstruction,
    input: [
      'Generate a practical, conflict-free study timetable for this student input:',
      '<student_study_plan_input>',
      JSON.stringify(payload, null, 2),
      '</student_study_plan_input>',
    ].join('\n'),
  };
}
