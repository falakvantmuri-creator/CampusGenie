import { Search } from 'lucide-react';
import { useState } from 'react';
import {
  Badge,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  PageHeader,
  Surface,
} from '@/src/components/ui';
import { useAsyncData } from '@/src/hooks';
import { resourceService } from '@/src/services';
import type { ResourceCategory } from '@/src/types';
import { cn } from '@/src/utils';

const CATEGORIES: Array<ResourceCategory | 'All'> = [
  'All',
  'Academic',
  'Library',
  'Housing',
  'Student Services',
  'Health',
];

export function ResourcesPage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<ResourceCategory | 'All'>('All');

  const { data, isLoading, error, reload } = useAsyncData(
    () => resourceService.listResources({ search, category }),
    [search, category],
  );

  const resources = data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Campus Resources"
        description="Search student offices, library hours, housing support, and contact details from the mock directory."
      />

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div
          className="flex flex-wrap items-center gap-1 rounded-[12px] border border-[rgba(75,32,107,0.13)] bg-white/75 p-1"
          role="tablist"
          aria-label="Filter resources by category"
        >
          {CATEGORIES.map((item) => {
            const active = category === item;
            return (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(item)}
                className={cn(
                  'min-h-[36px] rounded-[9px] px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum',
                  active
                    ? 'bg-luxury-purple text-white'
                    : 'text-[rgba(50,17,61,0.72)] hover:bg-soft-lavender hover:text-dark-plum',
                )}
              >
                {item}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[rgba(50,17,61,0.52)]"
            aria-hidden="true"
          />
          <label htmlFor="resource-search" className="sr-only">
            Search campus resources
          </label>
          <Input
            id="resource-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search offices or services..."
            className="pl-9"
          />
        </div>
      </div>

      {error ? <ErrorState message={error} onRetry={reload} /> : null}

      {isLoading ? (
        <LoadingState rows={4} />
      ) : resources.length === 0 ? (
        <EmptyState
          title="No matching resources"
          description="Try adjusting your search keywords or switching back to all categories."
          actionLabel="Clear Filters"
          onAction={() => {
            setSearch('');
            setCategory('All');
          }}
        />
      ) : (
        <Surface className="divide-y divide-[rgba(75,32,107,0.12)] overflow-hidden">
          {resources.map((resource) => (
            <article key={resource.id} className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-[19px] font-bold text-luxury-purple">
                  {resource.title}
                </h2>
                <Badge variant="default">{resource.category}</Badge>
              </div>
              <p className="mt-2 max-w-3xl text-[12px] leading-relaxed text-[rgba(50,17,61,0.75)]">
                {resource.summary}
              </p>
              <p className="mt-3 text-[11px] text-[rgba(50,17,61,0.65)]">
                <span>{resource.location}</span>
                <span className="mx-2" aria-hidden="true">·</span>
                <span className="tabular-nums">{resource.hours}</span>
                <span className="mx-2" aria-hidden="true">·</span>
                <span>{resource.contact}</span>
              </p>
            </article>
          ))}
        </Surface>
      )}
    </div>
  );
}
