import { X } from 'lucide-react';
import { Button, Input } from '@/src/components/ui';
import { cn } from '@/src/utils';

export const EVENT_CATEGORY_TABS = [
  'All',
  'Academic',
  'Career',
  'Cultural',
  'Saved',
] as const;

export type EventCategoryTab = (typeof EVENT_CATEGORY_TABS)[number];

export interface EventFiltersBarProps {
  category: EventCategoryTab;
  search: string;
  fromDate: string;
  toDate: string;
  dateError: string | null;
  hasActiveFilters: boolean;
  onCategoryChange: (category: EventCategoryTab) => void;
  onSearchChange: (search: string) => void;
  onFromDateChange: (value: string) => void;
  onToDateChange: (value: string) => void;
  onClearFilters: () => void;
}

export function EventFiltersBar({
  category,
  search,
  fromDate,
  toDate,
  dateError,
  hasActiveFilters,
  onCategoryChange,
  onSearchChange,
  onFromDateChange,
  onToDateChange,
  onClearFilters,
}: EventFiltersBarProps) {
  return (
    <div className="space-y-3 rounded-[16px] border border-[rgba(75,32,107,0.13)] bg-white/80 p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-[12px] border border-[rgba(75,32,107,0.13)] bg-soft-lavender/70 p-1"
          role="tablist"
          aria-label="Filter events by category"
        >
          {EVENT_CATEGORY_TABS.map((item) => {
            const active = category === item;
            return (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onCategoryChange(item)}
                className={cn(
                  'min-h-[34px] rounded-[9px] px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum',
                  active
                    ? 'bg-luxury-purple text-white'
                    : 'text-[rgba(50,17,61,0.75)] hover:bg-white hover:text-dark-plum',
                )}
              >
                {item}
              </button>
            );
          })}
        </div>

        <div className="w-full lg:max-w-xs">
          <label htmlFor="event-search" className="sr-only">
            Search college events
          </label>
          <Input
            id="event-search"
            type="search"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search events or venues..."
          />
        </div>
      </div>

      <div className="flex flex-col gap-3 border-t border-[rgba(75,32,107,0.1)] pt-3 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="w-full sm:w-44">
          <label
            htmlFor="event-from-date"
            className="mb-1 block text-[11px] font-semibold text-dark-plum"
          >
            From date
          </label>
          <input
            id="event-from-date"
            type="date"
            value={fromDate}
            onChange={(event) => onFromDateChange(event.target.value)}
            className="w-full rounded-[10px] border border-[rgba(75,32,107,0.16)] bg-soft-lavender px-3 py-2 text-[12px] tabular-nums text-dark-plum focus:border-ripe-plum focus:outline-none focus:ring-2 focus:ring-[rgba(112,41,99,0.2)]"
          />
        </div>

        <div className="w-full sm:w-44">
          <label
            htmlFor="event-to-date"
            className="mb-1 block text-[11px] font-semibold text-dark-plum"
          >
            To date
          </label>
          <input
            id="event-to-date"
            type="date"
            value={toDate}
            onChange={(event) => onToDateChange(event.target.value)}
            className="w-full rounded-[10px] border border-[rgba(75,32,107,0.16)] bg-soft-lavender px-3 py-2 text-[12px] tabular-nums text-dark-plum focus:border-ripe-plum focus:outline-none focus:ring-2 focus:ring-[rgba(112,41,99,0.2)]"
          />
        </div>

        {hasActiveFilters ? (
          <Button
            type="button"
            variant="ghost"
            className="min-h-[36px] px-3 py-1.5 text-[11px]"
            onClick={onClearFilters}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Clear filters
          </Button>
        ) : null}
      </div>

      {dateError ? (
        <p
          role="alert"
          className="rounded-[10px] border border-ripe-plum bg-soft-lavender px-3 py-2 text-[11px] font-medium text-ripe-plum"
        >
          {dateError}
        </p>
      ) : null}
    </div>
  );
}
