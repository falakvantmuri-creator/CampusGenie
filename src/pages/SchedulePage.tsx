import { useState } from 'react';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Surface,
} from '@/src/components/ui';
import { useAsyncData } from '@/src/hooks';
import { scheduleService } from '@/src/services';
import type { ScheduleItemType } from '@/src/types';
import { cn, formatShortDate } from '@/src/utils';

const SCHEDULE_TYPES: Array<ScheduleItemType | 'All'> = [
  'All',
  'Class',
  'Deadline',
  'Office Hours',
  'Event',
];

export function SchedulePage() {
  const [selectedType, setSelectedType] = useState<ScheduleItemType | 'All'>(
    'All',
  );
  const { data, isLoading, error, reload } = useAsyncData(
    () => scheduleService.listUpcoming(),
    [],
  );

  const items = (data ?? []).filter(
    (item) => selectedType === 'All' || item.type === selectedType,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Upcoming Schedule"
        description="Classes, deadlines, walk-in office hours, and campus events loaded from the mock schedule repository."
      />

      <div
        className="inline-flex flex-wrap items-center gap-1 rounded-[12px] border border-[rgba(75,32,107,0.13)] bg-white/75 p-1"
        role="tablist"
        aria-label="Filter schedule items by type"
      >
        {SCHEDULE_TYPES.map((type) => {
          const active = selectedType === type;
          return (
            <button
              key={type}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedType(type)}
              className={cn(
                'min-h-[36px] rounded-[9px] px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum',
                active
                  ? 'bg-luxury-purple text-white'
                  : 'text-[rgba(50,17,61,0.72)] hover:bg-soft-lavender hover:text-dark-plum',
              )}
            >
              {type}
            </button>
          );
        })}
      </div>

      {error ? <ErrorState message={error} onRetry={reload} /> : null}

      {isLoading ? (
        <LoadingState rows={4} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No schedule items for this filter"
          description="Select another category to view all upcoming dates."
          actionLabel="Show All Items"
          onAction={() => setSelectedType('All')}
        />
      ) : (
        <Surface className="overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-[rgba(75,32,107,0.13)] text-[11px] font-semibold text-luxury-purple">
                <th className="px-5 py-3.5">Item</th>
                <th className="px-5 py-3.5">Type</th>
                <th className="px-5 py-3.5">Location</th>
                <th className="px-5 py-3.5 text-right">Date</th>
                <th className="px-5 py-3.5 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgba(75,32,107,0.1)]">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-soft-lavender/60">
                  <td className="px-5 py-3.5 font-semibold text-dark-plum">
                    {item.title}
                  </td>
                  <td className="px-5 py-3.5 text-[rgba(50,17,61,0.72)]">
                    {item.type}
                  </td>
                  <td className="px-5 py-3.5 text-[rgba(50,17,61,0.72)]">
                    {item.location}
                  </td>
                  <td className="px-5 py-3.5 text-right font-medium tabular-nums text-ripe-plum whitespace-nowrap">
                    {formatShortDate(item.date)}
                  </td>
                  <td className="px-5 py-3.5 text-right tabular-nums text-[rgba(50,17,61,0.72)] whitespace-nowrap">
                    {item.timeRange}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Surface>
      )}
    </div>
  );
}
