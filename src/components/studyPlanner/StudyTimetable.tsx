import { Check, Pencil, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Surface } from '@/src/components/ui';
import type { StudyPlanSession } from '@/src/types';
import {
  cn,
  findClientScheduleConflicts,
  groupStudySessionsByDay,
} from '@/src/utils';

export interface StudyTimetableProps {
  title: string;
  subjects: string[];
  goals: string[];
  statusLabel: string;
  sessions: StudyPlanSession[];
  warnings?: string[];
  onSaveEdits?: (updatedSessions: StudyPlanSession[]) => Promise<void> | void;
  onRegenerate?: () => void;
  onSavePlan?: () => void;
  onDeletePlan?: () => void;
  isBusy?: boolean;
}

export function StudyTimetable({
  title,
  subjects,
  goals,
  statusLabel,
  sessions,
  warnings = [],
  onSaveEdits,
  onRegenerate,
  onSavePlan,
  onDeletePlan,
  isBusy = false,
}: StudyTimetableProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftSession, setDraftSession] = useState<StudyPlanSession | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  const grouped = groupStudySessionsByDay(sessions);

  const startEdit = (session: StudyPlanSession) => {
    setEditingId(session.id);
    setDraftSession({ ...session });
    setEditError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraftSession(null);
    setEditError(null);
  };

  const commitEdit = async () => {
    if (!draftSession || !onSaveEdits) return;

    const cleanedSession: StudyPlanSession = {
      ...draftSession,
      subject: draftSession.subject.trim(),
      task: draftSession.task.trim(),
    };

    if (!cleanedSession.subject || !cleanedSession.task) {
      setEditError('Subject and task description are required.');
      return;
    }

    const updated = sessions.map((item) =>
      item.id === cleanedSession.id ? cleanedSession : item,
    );
    const conflicts = findClientScheduleConflicts(updated);
    if (conflicts.length > 0) {
      setEditError(conflicts[0]);
      return;
    }

    setEditError(null);
    await onSaveEdits(updated);
    setEditingId(null);
    setDraftSession(null);
  };

  return (
    <Surface className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[rgba(75,32,107,0.13)] pb-4">
        <div>
          <h3 className="font-display text-[20px] font-bold text-luxury-purple">
            {title}
          </h3>
          <p className="mt-1 text-[11px] text-[rgba(50,17,61,0.68)]">
            Subjects: {subjects.join(', ')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="accent">{statusLabel}</Badge>
          {onRegenerate ? (
            <Button
              type="button"
              variant="secondary"
              className="min-h-[34px] px-3 py-1.5 text-[11px]"
              disabled={isBusy}
              onClick={onRegenerate}
            >
              Regenerate
            </Button>
          ) : null}
          {onSavePlan ? (
            <Button
              type="button"
              variant="primary"
              className="min-h-[34px] px-3 py-1.5 text-[11px]"
              disabled={isBusy}
              onClick={onSavePlan}
            >
              Save plan
            </Button>
          ) : null}
          {onDeletePlan ? (
            <button
              type="button"
              aria-label={`Delete ${title}`}
              disabled={isBusy}
              onClick={onDeletePlan}
              className="grid h-8 w-8 place-items-center rounded-[9px] border border-[rgba(75,32,107,0.14)] bg-soft-lavender text-luxury-purple hover:border-ripe-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {goals.length > 0 ? (
        <ul className="mt-4 list-disc space-y-1 pl-5 text-[12px] text-[rgba(50,17,61,0.82)]">
          {goals.map((goal) => (
            <li key={goal}>{goal}</li>
          ))}
        </ul>
      ) : null}

      {warnings.length > 0 ? (
        <div
          role="status"
          className="mt-4 rounded-[11px] border border-[rgba(112,41,99,0.3)] bg-soft-lavender px-3.5 py-2.5 text-[11px] text-dark-plum"
        >
          {warnings.join(' ')}
        </div>
      ) : null}

      {editError ? (
        <p
          role="alert"
          className="mt-4 rounded-[11px] border border-ripe-plum bg-soft-lavender px-3.5 py-2.5 text-[11px] font-medium text-ripe-plum"
        >
          {editError}
        </p>
      ) : null}

      <div className="mt-5 space-y-4">
        {grouped.map((dayGroup) => (
          <section key={dayGroup.day} aria-label={`${dayGroup.day} schedule`}>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-[12px] font-semibold uppercase tracking-[0.6px] text-luxury-purple">
                {dayGroup.day}
              </h4>
              <span className="text-[10px] font-medium tabular-nums text-[rgba(50,17,61,0.62)]">
                {dayGroup.totalMinutes} min total
              </span>
            </div>

            <div className="grid gap-2">
              {dayGroup.sessions.map((session) => {
                const isEditing = editingId === session.id && draftSession !== null;
                return (
                  <div
                    key={session.id}
                    className={cn(
                      'rounded-[13px] border px-4 py-3 transition-colors',
                      session.isBreak
                        ? 'border-[rgba(75,32,107,0.1)] bg-white'
                        : 'border-[rgba(75,32,107,0.14)] bg-soft-lavender',
                    )}
                  >
                    {isEditing && draftSession ? (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <input
                            type="text"
                            aria-label="Edit subject"
                            value={draftSession.subject}
                            onChange={(event) =>
                              setDraftSession({
                                ...draftSession,
                                subject: event.target.value,
                              })
                            }
                            className="rounded-[9px] border border-[rgba(75,32,107,0.16)] bg-white px-2.5 py-1.5 text-[12px] text-dark-plum focus:border-ripe-plum focus:outline-none"
                          />
                          <div className="flex items-center gap-2">
                            <input
                              type="time"
                              aria-label="Edit start time"
                              value={draftSession.startTime}
                              onChange={(event) =>
                                setDraftSession({
                                  ...draftSession,
                                  startTime: event.target.value,
                                })
                              }
                              className="w-full rounded-[9px] border border-[rgba(75,32,107,0.16)] bg-white px-2 py-1.5 text-[12px] tabular-nums text-dark-plum focus:border-ripe-plum focus:outline-none"
                            />
                            <span className="text-[11px] text-[rgba(50,17,61,0.55)]">–</span>
                            <input
                              type="time"
                              aria-label="Edit end time"
                              value={draftSession.endTime}
                              onChange={(event) =>
                                setDraftSession({
                                  ...draftSession,
                                  endTime: event.target.value,
                                })
                              }
                              className="w-full rounded-[9px] border border-[rgba(75,32,107,0.16)] bg-white px-2 py-1.5 text-[12px] tabular-nums text-dark-plum focus:border-ripe-plum focus:outline-none"
                            />
                          </div>
                        </div>
                        <input
                          type="text"
                          aria-label="Edit task description"
                          value={draftSession.task}
                          onChange={(event) =>
                            setDraftSession({
                              ...draftSession,
                              task: event.target.value,
                            })
                          }
                          className="w-full rounded-[9px] border border-[rgba(75,32,107,0.16)] bg-white px-2.5 py-1.5 text-[12px] text-dark-plum focus:border-ripe-plum focus:outline-none"
                        />
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            className="min-h-[34px] px-3 py-1.5 text-[11px]"
                            onClick={cancelEdit}
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            variant="primary"
                            className="min-h-[34px] px-3 py-1.5 text-[11px]"
                            onClick={() => void commitEdit()}
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Apply
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="text-[12px] font-semibold text-dark-plum">
                            {session.isBreak ? 'Break' : session.subject} ·{' '}
                            <span className="font-normal text-[rgba(50,17,61,0.78)]">
                              {session.task}
                            </span>
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2.5">
                          <span className="whitespace-nowrap text-[11px] font-semibold tabular-nums text-ripe-plum">
                            {session.startTime} – {session.endTime}
                          </span>
                          {onSaveEdits ? (
                            <button
                              type="button"
                              aria-label={`Edit ${session.subject} session on ${session.day}`}
                              onClick={() => startEdit(session)}
                              className="grid h-7 w-7 place-items-center rounded-[8px] border border-[rgba(75,32,107,0.14)] bg-white text-luxury-purple hover:border-ripe-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </Surface>
  );
}
