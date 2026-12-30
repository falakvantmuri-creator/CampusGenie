import {
  BookOpen,
  CalendarClock,
  Compass,
  Languages,
  MessageSquare,
} from 'lucide-react';
import { useState } from 'react';
import {
  Badge,
  Button,
  ErrorState,
  FeatureCard,
  LoadingState,
  PageHeader,
  Surface,
} from '@/src/components/ui';
import { useAppState } from '@/src/context/AppContext';
import { useAuth } from '@/src/context/AuthContext';
import { useAsyncData } from '@/src/hooks';
import { DEMO_USER_ID } from '@/src/repositories';
import { appConfig } from '@/src/config/app.config';
import {
  conversationService,
  eventService,
  profileService,
  studyPlanService,
} from '@/src/services';
import { formatShortDate, getLanguageLabel } from '@/src/utils';

export interface DashboardPageProps {
  onNavigate: (to: string) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'S';
  return parts
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

function getMonthDayParts(isoDate: string): { day: string; month: string } {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return { day: '--', month: '' };
  }
  return {
    day: String(parsed.getDate()).padStart(2, '0'),
    month: new Intl.DateTimeFormat('en-US', { month: 'short' })
      .format(parsed)
      .toUpperCase(),
  };
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { state: appState, setActiveConversation } = useAppState();
  const { user, session } = useAuth();
  const userId = user?.id ?? DEMO_USER_ID;
  const authToken = session?.sessionToken;
  const serviceOptions = authToken ? { authToken } : undefined;
  const [completedTasks, setCompletedTasks] = useState<Record<string, boolean>>({});

  const profileState = useAsyncData(
    () => profileService.getProfile(userId, serviceOptions),
    [userId, authToken],
  );
  const threadsState = useAsyncData(
    () => conversationService.listThreads(userId, serviceOptions),
    [userId, authToken],
  );
  const plansState = useAsyncData(
    () => studyPlanService.listPlans(userId, serviceOptions),
    [userId, authToken],
  );
  const eventsState = useAsyncData(
    () => eventService.searchEvents({}, userId, serviceOptions),
    [userId, authToken],
  );
  const savedEventsState = useAsyncData(
    () => eventService.listSavedEvents(userId, serviceOptions),
    [userId, authToken],
  );

  const isLoading =
    profileState.isLoading ||
    threadsState.isLoading ||
    plansState.isLoading ||
    eventsState.isLoading ||
    savedEventsState.isLoading;

  const error =
    profileState.error ??
    threadsState.error ??
    plansState.error ??
    eventsState.error ??
    savedEventsState.error;

  const profile = profileState.data;
  const studentName = profile?.fullName ?? 'Student';
  const languageCode = appState.preferredLanguage || profile?.preferredLanguage || 'en';
  const languageLabel = getLanguageLabel(languageCode);

  const threads = threadsState.data ?? [];
  const activePlan = plansState.data?.[0];
  const tasks = activePlan?.schedule.filter((item) => !item.isBreak) ?? [];
  const events = (eventsState.data ?? []).slice(0, 4);
  const savedCount = savedEventsState.data?.length ?? 0;

  const toggleTask = (id: string) => {
    setCompletedTasks((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-7">
      <PageHeader
        title="Student Dashboard"
        description="Quick access to your AI chatbot, notice scanner, study plan, upcoming college events, and recent conversations."
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="secondary"
              onClick={() => onNavigate('/notice-scanner')}
            >
              Notice Scanner
            </Button>
            <Button variant="primary" onClick={() => onNavigate('/assistant')}>
              Open AI Chatbot
            </Button>
          </div>
        }
      />

      {error ? (
        <ErrorState
          message={error}
          onRetry={() => {
            profileState.reload();
            threadsState.reload();
            plansState.reload();
            eventsState.reload();
            savedEventsState.reload();
          }}
        />
      ) : null}

      {isLoading ? (
        <LoadingState rows={4} />
      ) : (
        <>
          {/* Welcome Strip matching HTML .welcome-strip */}
          <section
            aria-label="Welcome summary"
            className="flex flex-wrap items-center justify-between gap-4 rounded-[18px] bg-gradient-to-br from-luxury-purple to-ripe-plum px-[23px] py-[20px] text-soft-lavender shadow-[0_14px_34px_rgba(50,17,61,0.14)]"
          >
            <div>
              <h2 className="font-display text-[21px] font-bold leading-snug text-white">
                Welcome back, {studentName}
              </h2>
              <p className="mt-1 text-[11px] text-[rgba(242,234,244,0.86)]">
                Preferred language: {languageLabel} · Automatic language detection ready ·{' '}
                {appConfig.dataSourceMode === 'api'
                  ? 'Connected workspace'
                  : 'Preview workspace mode'}
              </p>
            </div>
            <div
              aria-hidden="true"
              className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-[16px] bg-soft-lavender font-display text-[17px] font-bold text-luxury-purple"
            >
              {getInitials(studentName)}
            </div>
          </section>

          {/* Summary Stat Cards matching HTML .stats */}
          <div className="grid grid-cols-1 gap-[13px] sm:grid-cols-3">
            <Surface className="p-[17px]">
              <p className="text-[10px] font-medium text-[rgba(50,17,61,0.65)]">
                Saved Conversations
              </p>
              <p className="mt-1.5 font-display text-[24px] font-bold tabular-nums text-luxury-purple">
                {threads.length}
              </p>
            </Surface>
            <Surface className="p-[17px]">
              <p className="text-[10px] font-medium text-[rgba(50,17,61,0.65)]">
                Active Study Tasks
              </p>
              <p className="mt-1.5 font-display text-[24px] font-bold tabular-nums text-luxury-purple">
                {tasks.length}
              </p>
            </Surface>
            <Surface className="p-[17px]">
              <p className="text-[10px] font-medium text-[rgba(50,17,61,0.65)]">
                Saved College Events
              </p>
              <p className="mt-1.5 font-display text-[24px] font-bold tabular-nums text-luxury-purple">
                {savedCount}
              </p>
            </Surface>
          </div>

          {/* Documented MVP Feature Cards matching HTML .feature-grid */}
          <section aria-label="CampusGenie modules">
            <div className="grid grid-cols-1 gap-[15px] sm:grid-cols-2 lg:grid-cols-4">
              <FeatureCard
                icon={<MessageSquare className="h-5 w-5" />}
                title="AI Campus Chatbot"
                description="Ask academic questions and manage saved conversations in one simple workspace."
                actionLabel="Open chat →"
                onAction={() => onNavigate('/assistant')}
              />
              <FeatureCard
                icon={<CalendarClock className="h-5 w-5" />}
                title="AI Study Planner"
                description="Review your structured study sessions, goals, and scheduled breaks."
                actionLabel="View planner →"
                onAction={() => onNavigate('/study-planner')}
              />
              <FeatureCard
                icon={<Compass className="h-5 w-5" />}
                title="College Events"
                description="Search trusted upcoming events by date or category and save favourites."
                actionLabel="Browse events →"
                onAction={() => onNavigate('/events')}
              />
              <FeatureCard
                icon={<BookOpen className="h-5 w-5" />}
                title="Campus Resources"
                description="Explore library hours, advising offices, and student support contacts."
                actionLabel="Open directory →"
                onAction={() => onNavigate('/resources')}
              />
            </div>
          </section>

          {/* Two-column Dashboard Grid matching HTML .dashboard-grid */}
          <div className="grid grid-cols-1 gap-[18px] lg:grid-cols-[1.15fr_0.85fr]">
            <Surface className="p-[23px]">
              <div className="mb-[18px] flex items-center justify-between gap-2">
                <h2 className="font-display text-[19px] font-bold text-luxury-purple">
                  Today&apos;s Study Sessions
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('/study-planner')}
                  className="text-[11px] font-bold text-ripe-plum hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum rounded"
                >
                  Open planner
                </button>
              </div>

              {tasks.length === 0 ? (
                <p className="text-[12px] text-[rgba(50,17,61,0.68)]">
                  No study sessions scheduled yet.
                </p>
              ) : (
                <ul className="grid gap-[11px]">
                  {tasks.map((task) => {
                    const checked = Boolean(completedTasks[task.id]);
                    return (
                      <li
                        key={task.id}
                        className="flex items-center gap-3 rounded-[13px] bg-soft-lavender p-3"
                      >
                        <input
                          id={`task-${task.id}`}
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTask(task.id)}
                          className="h-[19px] w-[19px] accent-ripe-plum"
                        />
                        <label
                          htmlFor={`task-${task.id}`}
                          className="flex-1 cursor-pointer"
                        >
                          <strong
                            className={`block text-[11px] font-semibold text-dark-plum ${
                              checked ? 'line-through opacity-60' : ''
                            }`}
                          >
                            {task.subject}
                          </strong>
                          <small className="block text-[10px] text-[rgba(50,17,61,0.68)]">
                            {task.task} · {task.day}
                          </small>
                        </label>
                        <Badge variant="default" className="tabular-nums">
                          {task.startTime}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Surface>

            <Surface className="p-[23px]">
              <div className="mb-[18px] flex items-center justify-between gap-2">
                <h2 className="font-display text-[19px] font-bold text-luxury-purple">
                  Upcoming Events
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('/events')}
                  className="text-[11px] font-bold text-ripe-plum hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum rounded"
                >
                  View all
                </button>
              </div>

              {events.length === 0 ? (
                <p className="text-[12px] text-[rgba(50,17,61,0.68)]">
                  No upcoming events found for your college.
                </p>
              ) : (
                <ul className="grid gap-3">
                  {events.map((evt) => {
                    const { day, month } = getMonthDayParts(evt.startAt);
                    return (
                      <li key={evt.id} className="flex items-center gap-3">
                        <div className="w-[47px] min-w-[47px] rounded-[12px] bg-soft-lavender px-1 py-2 text-center text-ripe-plum">
                          <b className="block text-[17px] leading-[1.1] tabular-nums">
                            {day}
                          </b>
                          <small className="text-[8px] font-bold">{month}</small>
                        </div>
                        <div className="min-w-0">
                          <strong className="block truncate text-[11px] font-semibold text-dark-plum">
                            {evt.title}
                          </strong>
                          <small className="block truncate text-[10px] text-[rgba(50,17,61,0.68)]">
                            {evt.category} · {formatShortDate(evt.startAt)}
                            {evt.venue ? ` · ${evt.venue}` : ''}
                          </small>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Surface>
          </div>

          {/* Recent Conversations & Language Preferences */}
          <Surface className="p-[23px]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Languages
                  className="h-4 w-4 text-ripe-plum"
                  aria-hidden="true"
                />
                <h2 className="font-display text-[19px] font-bold text-luxury-purple">
                  Recent Conversations
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/profile')}
                className="text-[11px] font-bold text-ripe-plum hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum rounded"
              >
                Manage language
              </button>
            </div>
            {threads.length === 0 ? (
              <p className="text-[12px] text-[rgba(50,17,61,0.68)]">
                No saved conversations yet. Start a new chat to begin.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {threads.slice(0, 4).map((thread) => (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => {
                      setActiveConversation(thread.id);
                      onNavigate('/assistant');
                    }}
                    className="flex items-center justify-between gap-3 rounded-[13px] bg-soft-lavender px-4 py-3 text-left transition-colors hover:bg-white hover:shadow-[0_6px_16px_rgba(50,17,61,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum"
                  >
                    <span className="truncate text-[12px] font-medium text-dark-plum">
                      {thread.title}
                    </span>
                    <span className="shrink-0 text-[10px] font-semibold tabular-nums text-ripe-plum">
                      {formatShortDate(thread.updatedAt)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </Surface>
        </>
      )}
    </div>
  );
}
