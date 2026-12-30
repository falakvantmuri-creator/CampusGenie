import { useCallback, useState } from 'react';
import { StudyPlanForm, StudyTimetable } from '@/src/components/studyPlanner';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Surface,
} from '@/src/components/ui';
import { useAppState } from '@/src/context/AppContext';
import { useAuth } from '@/src/context/AuthContext';
import { useAsyncData } from '@/src/hooks';
import { DEMO_USER_ID } from '@/src/repositories';
import {
  studyPlanService,
  type StudyPlanGenerationRequest,
  type StudyPlanGenerationResponse,
} from '@/src/services';
import type { StudyPlanSession } from '@/src/types';
import { normalizeError } from '@/src/utils';

export function StudyPlannerPage() {
  const { user, session } = useAuth();
  const { showToast } = useAppState();
  const userId = user?.id ?? DEMO_USER_ID;
  const authToken = session?.sessionToken;

  const { data, isLoading, error, reload } = useAsyncData(
    () => studyPlanService.listPlans(userId, authToken ? { authToken } : undefined),
    [userId, authToken],
  );

  const [lastRequest, setLastRequest] = useState<StudyPlanGenerationRequest | null>(
    null,
  );
  const [draft, setDraft] = useState<StudyPlanGenerationResponse | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);

  const plans = data ?? [];

  const handleGenerate = useCallback(
    async (request: StudyPlanGenerationRequest) => {
      setLastRequest(request);
      setGenerationError(null);
      setIsGenerating(true);

      try {
        const generated = await studyPlanService.generatePlan(request);
        setDraft(generated);
        showToast('Study plan generated. Review it below before saving.');
      } catch (err: unknown) {
        setGenerationError(normalizeError(err).message);
      } finally {
        setIsGenerating(false);
      }
    },
    [showToast],
  );

  const handleRegenerate = useCallback(() => {
    if (!lastRequest || isGenerating) return;
    void handleGenerate(lastRequest);
  }, [handleGenerate, isGenerating, lastRequest]);

  const handleUpdateDraftSessions = useCallback(
    (updatedSessions: StudyPlanSession[]) => {
      setDraft((prev) => (prev ? { ...prev, schedule: updatedSessions } : null));
      showToast('Draft session updated.');
    },
    [showToast],
  );

  const handleSaveDraft = useCallback(async () => {
    if (!draft || isSavingDraft) return;
    setIsSavingDraft(true);
    setGenerationError(null);

    try {
      await studyPlanService.savePlan(
        {
          userId,
          title: draft.title,
          subjects: draft.subjects,
          examDates: draft.examDates,
          availability: draft.availability,
          goals: draft.goals,
          schedule: draft.schedule,
          status: 'active',
        },
        authToken ? { authToken } : undefined,
      );
      setDraft(null);
      reload();
      showToast('Study plan saved to your planner.');
    } catch (err: unknown) {
      setGenerationError(normalizeError(err).message);
    } finally {
      setIsSavingDraft(false);
    }
  }, [authToken, draft, isSavingDraft, reload, showToast, userId]);

  const handleUpdateSavedPlan = useCallback(
    async (planId: string, updatedSessions: StudyPlanSession[]) => {
      setBusyPlanId(planId);
      try {
        await studyPlanService.updatePlan(
          planId,
          { schedule: updatedSessions },
          userId,
          authToken ? { authToken } : undefined,
        );
        reload();
        showToast('Saved schedule updated.');
      } catch (err: unknown) {
        showToast(normalizeError(err).message);
      } finally {
        setBusyPlanId(null);
      }
    },
    [authToken, reload, showToast, userId],
  );

  const handleDeleteSavedPlan = useCallback(
    async (planId: string) => {
      setBusyPlanId(planId);
      try {
        await studyPlanService.deletePlan(
          planId,
          userId,
          authToken ? { authToken } : undefined,
        );
        reload();
        showToast('Study plan deleted.');
      } catch (err: unknown) {
        showToast(normalizeError(err).message);
      } finally {
        setBusyPlanId(null);
      }
    },
    [authToken, reload, showToast, userId],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Study Planner"
        description="Build conflict-free study timetables with breaks using your subjects, availability, and goals."
      />

      <StudyPlanForm isGenerating={isGenerating} onGenerate={handleGenerate} />

      {generationError ? (
        <ErrorState
          message={generationError}
          onRetry={lastRequest ? handleRegenerate : undefined}
        />
      ) : null}

      {isGenerating ? (
        <Surface className="p-6">
          <p className="mb-3 font-display text-[17px] font-bold text-luxury-purple">
            Building your personalized timetable…
          </p>
          <LoadingState rows={3} />
        </Surface>
      ) : null}

      {draft && !isGenerating ? (
        <section aria-label="Generated study plan draft" className="space-y-3">
          <h2 className="font-display text-[20px] font-bold text-dark-plum">
            Generated draft
          </h2>
          <StudyTimetable
            title={draft.title}
            subjects={draft.subjects}
            goals={draft.goals}
            statusLabel="Draft"
            sessions={draft.schedule}
            warnings={draft.warnings}
            isBusy={isSavingDraft || isGenerating}
            onSaveEdits={handleUpdateDraftSessions}
            onRegenerate={lastRequest ? handleRegenerate : undefined}
            onSavePlan={() => void handleSaveDraft()}
          />
        </section>
      ) : null}

      <section aria-label="Saved study plans" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-[20px] font-bold text-dark-plum">
            Saved study plans
          </h2>
          <span className="text-[11px] font-medium tabular-nums text-[rgba(50,17,61,0.65)]">
            {plans.length} {plans.length === 1 ? 'plan' : 'plans'}
          </span>
        </div>

        {error ? <ErrorState message={error} onRetry={reload} /> : null}

        {isLoading ? (
          <LoadingState rows={3} />
        ) : plans.length === 0 ? (
          <EmptyState
            title="No saved study plans yet"
            description="Generate a draft above and save it to keep your weekly timetable here."
          />
        ) : (
          <div className="space-y-4">
            {plans.map((plan) => (
              <StudyTimetable
                key={plan.id}
                title={plan.title}
                subjects={plan.subjects}
                goals={plan.goals}
                statusLabel={plan.status}
                sessions={plan.schedule}
                isBusy={busyPlanId === plan.id}
                onSaveEdits={(sessions) => handleUpdateSavedPlan(plan.id, sessions)}
                onDeletePlan={() => void handleDeleteSavedPlan(plan.id)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
