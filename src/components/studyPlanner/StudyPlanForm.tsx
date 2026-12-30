import { Plus, Sparkles, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button, Surface } from '@/src/components/ui';
import type { StudyPlanGenerationRequest } from '@/src/services';
import type { ExamDateEntry } from '@/src/types';
import { cn, parseStudyTime } from '@/src/utils';

const WEEK_DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

export interface StudyPlanFormProps {
  isGenerating: boolean;
  onGenerate: (request: StudyPlanGenerationRequest) => Promise<void> | void;
}

export function StudyPlanForm({ isGenerating, onGenerate }: StudyPlanFormProps) {
  const [title, setTitle] = useState('');
  const [subjectsText, setSubjectsText] = useState('Data Structures, DBMS');
  const [selectedDays, setSelectedDays] = useState<string[]>([
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
  ]);
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('20:30');
  const [sessionMinutes, setSessionMinutes] = useState(50);
  const [breakMinutes, setBreakMinutes] = useState(10);
  const [goalsText, setGoalsText] = useState('');
  const [examDates, setExamDates] = useState<ExamDateEntry[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);

  const toggleDay = (day: string) => {
    setSelectedDays((prev) =>
      prev.includes(day) ? prev.filter((item) => item !== day) : [...prev, day],
    );
    if (validationError) setValidationError(null);
  };

  const addExamRow = () => {
    setExamDates((prev) => [...prev, { subject: '', date: '' }]);
  };

  const updateExamRow = (
    index: number,
    patch: Partial<ExamDateEntry>,
  ) => {
    setExamDates((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
    );
  };

  const removeExamRow = (index: number) => {
    setExamDates((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const subjects = Array.from(
      new Set(
        subjectsText
          .split(/[\n,]/)
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    );

    if (subjects.length === 0) {
      setValidationError('Please enter at least one subject.');
      return;
    }

    if (selectedDays.length === 0) {
      setValidationError('Please select at least one study day.');
      return;
    }

    const startMin = parseStudyTime(startTime);
    const endMin = parseStudyTime(endTime);
    if (startMin === null || endMin === null || endMin <= startMin) {
      setValidationError('End time must be after start time (HH:MM).');
      return;
    }

    const cleanedExams: ExamDateEntry[] = [];
    for (const entry of examDates) {
      if (!entry.subject.trim() && !entry.date.trim()) continue;
      const dateStr = entry.date.trim();
      const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const isCalendarDate =
        match !== null &&
        (() => {
          const y = Number(match[1]);
          const m = Number(match[2]);
          const d = Number(match[3]);
          const dt = new Date(Date.UTC(y, m - 1, d));
          return (
            dt.getUTCFullYear() === y &&
            dt.getUTCMonth() === m - 1 &&
            dt.getUTCDate() === d
          );
        })();
      if (!entry.subject.trim() || !isCalendarDate) {
        setValidationError(
          'Each exam date row needs both a subject and a valid date.',
        );
        return;
      }
      cleanedExams.push({
        subject: entry.subject.trim(),
        date: dateStr,
      });
    }

    if (!Number.isFinite(sessionMinutes) || sessionMinutes < 20 || sessionMinutes > 180) {
      setValidationError('Session length must be between 20 and 180 minutes.');
      return;
    }

    if (!Number.isFinite(breakMinutes) || breakMinutes < 5 || breakMinutes > 60) {
      setValidationError('Break length must be between 5 and 60 minutes.');
      return;
    }

    const goals = goalsText
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean);

    setValidationError(null);
    void onGenerate({
      title: title.trim() || undefined,
      subjects,
      examDates: cleanedExams,
      availability: selectedDays.map((dayOfWeek) => ({
        dayOfWeek,
        startTime,
        endTime,
      })),
      goals,
      sessionMinutes,
      breakMinutes,
    });
  };

  return (
    <Surface className="p-6">
      <div className="mb-5 border-b border-[rgba(75,32,107,0.13)] pb-4">
        <h2 className="font-display text-[20px] font-bold text-luxury-purple">
          Create a study plan
        </h2>
        <p className="mt-1 text-[12px] text-[rgba(50,17,61,0.68)]">
          Provide your subjects, study hours, and goals to generate a
          conflict-free timetable with scheduled breaks.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="planner-title"
              className="mb-1.5 block text-[12px] font-semibold text-dark-plum"
            >
              Plan title <span className="font-normal text-[rgba(50,17,61,0.58)]">(optional)</span>
            </label>
            <input
              id="planner-title"
              type="text"
              value={title}
              disabled={isGenerating}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. Midterm Revision Week"
              className="w-full rounded-[12px] border border-[rgba(75,32,107,0.16)] bg-soft-lavender px-3.5 py-2.5 text-[12px] text-dark-plum placeholder:text-[rgba(50,17,61,0.5)] focus:border-ripe-plum focus:outline-none focus:ring-2 focus:ring-[rgba(112,41,99,0.2)] disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="planner-subjects"
              className="mb-1.5 block text-[12px] font-semibold text-dark-plum"
            >
              Subjects <span className="text-ripe-plum">*</span>
            </label>
            <input
              id="planner-subjects"
              type="text"
              required
              value={subjectsText}
              disabled={isGenerating}
              onChange={(event) => {
                setSubjectsText(event.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="Data Structures, DBMS, Operating Systems"
              className="w-full rounded-[12px] border border-[rgba(75,32,107,0.16)] bg-soft-lavender px-3.5 py-2.5 text-[12px] text-dark-plum placeholder:text-[rgba(50,17,61,0.5)] focus:border-ripe-plum focus:outline-none focus:ring-2 focus:ring-[rgba(112,41,99,0.2)] disabled:opacity-60"
            />
            <p className="mt-1 text-[10px] text-[rgba(50,17,61,0.62)]">
              Separate multiple subjects with commas.
            </p>
          </div>
        </div>

        <fieldset>
          <legend className="mb-2 text-[12px] font-semibold text-dark-plum">
            Available study days <span className="text-ripe-plum">*</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {WEEK_DAYS.map((day) => {
              const selected = selectedDays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={selected}
                  disabled={isGenerating}
                  onClick={() => toggleDay(day)}
                  className={cn(
                    'rounded-[10px] border px-3 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum disabled:opacity-60',
                    selected
                      ? 'border-ripe-plum bg-ripe-plum text-white'
                      : 'border-[rgba(75,32,107,0.16)] bg-soft-lavender text-dark-plum hover:border-ripe-plum',
                  )}
                >
                  {day.slice(0, 3)}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <div>
            <label
              htmlFor="planner-start"
              className="mb-1.5 block text-[12px] font-semibold text-dark-plum"
            >
              Start time
            </label>
            <input
              id="planner-start"
              type="time"
              value={startTime}
              disabled={isGenerating}
              onChange={(event) => {
                setStartTime(event.target.value);
                if (validationError) setValidationError(null);
              }}
              className="w-full rounded-[12px] border border-[rgba(75,32,107,0.16)] bg-soft-lavender px-3 py-2 text-[12px] tabular-nums text-dark-plum focus:border-ripe-plum focus:outline-none focus:ring-2 focus:ring-[rgba(112,41,99,0.2)] disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="planner-end"
              className="mb-1.5 block text-[12px] font-semibold text-dark-plum"
            >
              End time
            </label>
            <input
              id="planner-end"
              type="time"
              value={endTime}
              disabled={isGenerating}
              onChange={(event) => {
                setEndTime(event.target.value);
                if (validationError) setValidationError(null);
              }}
              className="w-full rounded-[12px] border border-[rgba(75,32,107,0.16)] bg-soft-lavender px-3 py-2 text-[12px] tabular-nums text-dark-plum focus:border-ripe-plum focus:outline-none focus:ring-2 focus:ring-[rgba(112,41,99,0.2)] disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="planner-session-len"
              className="mb-1.5 block text-[12px] font-semibold text-dark-plum"
            >
              Session (min)
            </label>
            <input
              id="planner-session-len"
              type="number"
              min={20}
              max={180}
              step={5}
              value={sessionMinutes}
              disabled={isGenerating}
              onChange={(event) => setSessionMinutes(Number(event.target.value))}
              className="w-full rounded-[12px] border border-[rgba(75,32,107,0.16)] bg-soft-lavender px-3 py-2 text-[12px] tabular-nums text-dark-plum focus:border-ripe-plum focus:outline-none focus:ring-2 focus:ring-[rgba(112,41,99,0.2)] disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="planner-break-len"
              className="mb-1.5 block text-[12px] font-semibold text-dark-plum"
            >
              Break (min)
            </label>
            <input
              id="planner-break-len"
              type="number"
              min={5}
              max={60}
              step={5}
              value={breakMinutes}
              disabled={isGenerating}
              onChange={(event) => setBreakMinutes(Number(event.target.value))}
              className="w-full rounded-[12px] border border-[rgba(75,32,107,0.16)] bg-soft-lavender px-3 py-2 text-[12px] tabular-nums text-dark-plum focus:border-ripe-plum focus:outline-none focus:ring-2 focus:ring-[rgba(112,41,99,0.2)] disabled:opacity-60"
            />
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-dark-plum">
              Exam dates <span className="font-normal text-[rgba(50,17,61,0.58)]">(optional)</span>
            </span>
            <Button
              type="button"
              variant="secondary"
              className="min-h-[34px] px-3 py-1.5 text-[11px]"
              disabled={isGenerating || examDates.length >= 12}
              onClick={addExamRow}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add exam date
            </Button>
          </div>

          {examDates.map((entry, idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_180px_auto]"
            >
              <input
                type="text"
                aria-label={`Exam subject ${idx + 1}`}
                placeholder="Subject name"
                value={entry.subject}
                disabled={isGenerating}
                onChange={(event) =>
                  updateExamRow(idx, { subject: event.target.value })
                }
                className="rounded-[10px] border border-[rgba(75,32,107,0.16)] bg-soft-lavender px-3 py-2 text-[12px] text-dark-plum focus:border-ripe-plum focus:outline-none"
              />
              <input
                type="date"
                aria-label={`Exam date ${idx + 1}`}
                value={entry.date}
                disabled={isGenerating}
                onChange={(event) =>
                  updateExamRow(idx, { date: event.target.value })
                }
                className="rounded-[10px] border border-[rgba(75,32,107,0.16)] bg-soft-lavender px-3 py-2 text-[12px] tabular-nums text-dark-plum focus:border-ripe-plum focus:outline-none"
              />
              <button
                type="button"
                aria-label={`Remove exam date ${idx + 1}`}
                onClick={() => removeExamRow(idx)}
                className="grid h-9 w-9 place-items-center rounded-[10px] border border-[rgba(75,32,107,0.14)] bg-soft-lavender text-luxury-purple hover:border-ripe-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>

        <div>
          <label
            htmlFor="planner-goals"
            className="mb-1.5 block text-[12px] font-semibold text-dark-plum"
          >
            Daily or weekly goals <span className="font-normal text-[rgba(50,17,61,0.58)]">(optional, one per line)</span>
          </label>
          <textarea
            id="planner-goals"
            rows={2}
            value={goalsText}
            disabled={isGenerating}
            onChange={(event) => setGoalsText(event.target.value)}
            placeholder="Finish 2 practice question sets per subject&#10;Revise weak topics before weekend mock"
            className="w-full rounded-[12px] border border-[rgba(75,32,107,0.16)] bg-soft-lavender px-3.5 py-2.5 text-[12px] text-dark-plum placeholder:text-[rgba(50,17,61,0.5)] focus:border-ripe-plum focus:outline-none focus:ring-2 focus:ring-[rgba(112,41,99,0.2)] disabled:opacity-60"
          />
        </div>

        {validationError ? (
          <p
            role="alert"
            className="rounded-[10px] border border-ripe-plum bg-soft-lavender px-3.5 py-2.5 text-[12px] font-medium text-ripe-plum"
          >
            {validationError}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <Button type="submit" disabled={isGenerating}>
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {isGenerating ? 'Generating study plan…' : 'Generate study plan'}
          </Button>
        </div>
      </form>
    </Surface>
  );
}
