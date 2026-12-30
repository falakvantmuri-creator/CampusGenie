import { useCallback, useMemo, useState } from 'react';
import {
  EventAssistantPanel,
  EventCard,
  EventDetailModal,
  EventFiltersBar,
  type EventCategoryTab,
} from '@/src/components/events';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from '@/src/components/ui';
import { useAppState } from '@/src/context/AppContext';
import { useAuth } from '@/src/context/AuthContext';
import { useAsyncData } from '@/src/hooks';
import { DEMO_USER_ID } from '@/src/repositories';
import { eventService } from '@/src/services';
import type { CampusEvent } from '@/src/types';
import {
  isDisplayableEvent,
  normalizeError,
  validateEventDateRange,
} from '@/src/utils';

export function EventsPage() {
  const { user, session } = useAuth();
  const { showToast } = useAppState();
  const userId = user?.id ?? DEMO_USER_ID;
  const authToken = session?.sessionToken;

  const [category, setCategory] = useState<EventCategoryTab>('All');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedEvent, setSelectedEvent] = useState<CampusEvent | null>(null);
  const [savingEventId, setSavingEventId] = useState<string | null>(null);
  const [savedOverrides, setSavedOverrides] = useState<Record<string, boolean>>({});

  const dateError = validateEventDateRange(fromDate, toDate);
  const queryCategory = category === 'Saved' ? 'All' : category;

  const eventsState = useAsyncData(
    () => {
      if (dateError) return Promise.resolve<CampusEvent[]>([]);
      return eventService.searchEvents(
        {
          category: queryCategory,
          search,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
        },
        userId,
        authToken ? { authToken } : undefined,
      );
    },
    [queryCategory, search, fromDate, toDate, dateError, userId, authToken],
  );

  const savedState = useAsyncData(
    () =>
      eventService.listSavedEvents(
        userId,
        authToken ? { authToken } : undefined,
      ),
    [userId, authToken],
  );

  const baseSavedIds = useMemo(
    () => new Set((savedState.data ?? []).map((entry) => entry.eventId)),
    [savedState.data],
  );

  const isEventSaved = useCallback(
    (eventId: string) => savedOverrides[eventId] ?? baseSavedIds.has(eventId),
    [savedOverrides, baseSavedIds],
  );

  const visibleEvents = useMemo(() => {
    const raw = (eventsState.data ?? []).filter(isDisplayableEvent);
    if (category === 'Saved') {
      return raw.filter((evt) => isEventSaved(evt.id));
    }
    return raw;
  }, [eventsState.data, category, isEventSaved]);

  const handleToggleSave = useCallback(
    async (eventId: string) => {
      setSavingEventId(eventId);
      try {
        const currentlySaved = isEventSaved(eventId);
        const next = await eventService.toggleSavedEvent(
          eventId,
          currentlySaved,
          userId,
          authToken ? { authToken } : undefined,
        );
        setSavedOverrides((prev) => ({ ...prev, [eventId]: next }));
        showToast(next ? 'Event saved for later.' : 'Event removed from saved.');
      } catch (err: unknown) {
        showToast(normalizeError(err).message);
      } finally {
        setSavingEventId(null);
      }
    },
    [authToken, isEventSaved, showToast, userId],
  );

  const handleClearFilters = useCallback(() => {
    setCategory('All');
    setSearch('');
    setFromDate('');
    setToDate('');
  }, []);

  const handleAskAssistant = useCallback(
    (question: string) =>
      eventService.askEventsAssistant(
        {
          question,
          category: queryCategory,
          search: search || undefined,
          fromDate: dateError ? undefined : fromDate || undefined,
          toDate: dateError ? undefined : toDate || undefined,
        },
        authToken ? { authToken } : undefined,
      ),
    [authToken, queryCategory, search, fromDate, toDate, dateError],
  );

  const hasActiveFilters =
    category !== 'All' ||
    search.trim().length > 0 ||
    fromDate.length > 0 ||
    toDate.length > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="College Events"
        description="Browse verified college-scoped events, inspect details and sources, bookmark favourites, and ask grounded questions."
      />

      <EventAssistantPanel
        activeCategory={category}
        activeSearch={search}
        activeFromDate={fromDate}
        activeToDate={toDate}
        onAsk={handleAskAssistant}
      />

      <EventFiltersBar
        category={category}
        search={search}
        fromDate={fromDate}
        toDate={toDate}
        dateError={dateError}
        hasActiveFilters={hasActiveFilters}
        onCategoryChange={setCategory}
        onSearchChange={setSearch}
        onFromDateChange={setFromDate}
        onToDateChange={setToDate}
        onClearFilters={handleClearFilters}
      />

      {eventsState.error ? (
        <ErrorState message={eventsState.error} onRetry={eventsState.reload} />
      ) : null}

      {savedState.error ? (
        <ErrorState message={savedState.error} onRetry={savedState.reload} />
      ) : null}

      {eventsState.isLoading || savedState.isLoading ? (
        <LoadingState rows={3} />
      ) : dateError ? (
        <EmptyState
          title="Adjust your date range"
          description="Fix the date filter above to load matching college events."
          actionLabel="Clear filters"
          onAction={handleClearFilters}
        />
      ) : visibleEvents.length === 0 ? (
        <EmptyState
          title={category === 'Saved' ? 'No saved events yet' : 'No matching events'}
          description={
            category === 'Saved'
              ? 'Save any event from the catalog to revisit it here.'
              : 'No verified college events match the current filters.'
          }
          actionLabel={hasActiveFilters ? 'Clear filters' : undefined}
          onAction={hasActiveFilters ? handleClearFilters : undefined}
        />
      ) : (
        <div className="space-y-3">
          <p className="text-[11px] font-medium tabular-nums text-[rgba(50,17,61,0.65)]">
            Showing {visibleEvents.length}{' '}
            {visibleEvents.length === 1 ? 'verified event' : 'verified events'}
          </p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {visibleEvents.map((evt) => (
              <EventCard
                key={evt.id}
                event={evt}
                isSaved={isEventSaved(evt.id)}
                isSaving={savingEventId === evt.id}
                onViewDetails={setSelectedEvent}
                onToggleSave={(id) => void handleToggleSave(id)}
              />
            ))}
          </div>
        </div>
      )}

      <EventDetailModal
        event={selectedEvent}
        isSaved={selectedEvent ? isEventSaved(selectedEvent.id) : false}
        isSaving={selectedEvent ? savingEventId === selectedEvent.id : false}
        onClose={() => setSelectedEvent(null)}
        onToggleSave={(id) => void handleToggleSave(id)}
      />
    </div>
  );
}
