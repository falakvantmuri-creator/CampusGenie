import { Plus, Search, X, type LucideIcon } from 'lucide-react';
import { useEffect } from 'react';
import { BrandMark } from '@/src/components/ui';
import { cn } from '@/src/utils';

export interface SidebarThreadItem {
  id: string;
  title: string;
  updatedAt?: string;
}

export interface SidebarToolItem {
  id: string;
  label: string;
  icon: LucideIcon;
  prompt: string;
}

export interface SidebarNavProps {
  threads: SidebarThreadItem[];
  totalThreadCount?: number;
  selectedThreadId: string;
  searchQuery: string;
  isLoadingThreads?: boolean;
  threadError?: string | null;
  onRetryThreads?: () => void;
  tools: readonly SidebarToolItem[];
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onSearchChange: (value: string) => void;
  onSelectThread: (id: string) => void;
  onNewChat: () => void;
  onSelectTool: (prompt: string) => void;
}

function SidebarContent({
  threads,
  totalThreadCount,
  selectedThreadId,
  searchQuery,
  isLoadingThreads = false,
  threadError = null,
  onRetryThreads,
  tools,
  onCloseMobile,
  onSearchChange,
  onSelectThread,
  onNewChat,
  onSelectTool,
}: Omit<SidebarNavProps, 'mobileOpen'>) {
  const hasSearch = searchQuery.trim().length > 0;
  const emptyMessage =
    hasSearch || (totalThreadCount !== undefined && totalThreadCount > 0)
      ? 'No matching chats'
      : 'No conversations yet';

  return (
    <div className="flex h-full flex-col bg-dark-plum px-[15px] py-[20px] text-soft-lavender">
      <div className="mb-6 flex items-center justify-between px-1">
        <BrandMark size="sm" />
        {onCloseMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="grid h-8 w-8 place-items-center rounded-lg bg-[rgba(242,234,244,0.12)] text-soft-lavender hover:bg-[rgba(242,234,244,0.2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender md:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <button
        type="button"
        onClick={() => {
          onNewChat();
          onCloseMobile?.();
        }}
        className="mb-[15px] flex min-h-[42px] w-full items-center gap-2 rounded-[11px] bg-ripe-plum px-3 py-3 text-left text-[11px] font-semibold text-white transition-colors hover:bg-luxury-purple focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender"
      >
        <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>New chat</span>
      </button>

      <div className="relative mb-[18px]">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[rgba(242,234,244,0.65)]"
          aria-hidden="true"
        />
        <label htmlFor="chat-history-search" className="sr-only">
          Search conversations
        </label>
        <input
          id="chat-history-search"
          type="search"
          value={searchQuery}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search conversations"
          className="w-full rounded-[10px] border border-[rgba(242,234,244,0.2)] bg-[rgba(242,234,244,0.08)] py-[10px] pl-8 pr-2.5 text-[10px] text-soft-lavender placeholder:text-[rgba(242,234,244,0.62)] focus:border-soft-lavender focus:outline-none"
        />
      </div>

      <p className="mx-[7px] my-2 text-[9px] font-medium uppercase tracking-[1.3px] text-[rgba(242,234,244,0.58)]">
        Recent conversations
      </p>
      <div className="max-h-[260px] space-y-1 overflow-y-auto pr-0.5">
        {isLoadingThreads ? (
          <div role="status" aria-label="Loading conversations" className="space-y-1.5 px-[7px] py-1">
            <div className="h-9 animate-pulse rounded-[9px] bg-[rgba(242,234,244,0.12)]" />
            <div className="h-9 animate-pulse rounded-[9px] bg-[rgba(242,234,244,0.09)]" />
          </div>
        ) : threadError ? (
          <div
            role="alert"
            className="mx-[5px] rounded-[10px] border border-[rgba(242,234,244,0.25)] bg-[rgba(242,234,244,0.1)] p-2.5 text-[10px] text-soft-lavender"
          >
            <p className="leading-snug">{threadError}</p>
            {onRetryThreads ? (
              <button
                type="button"
                onClick={onRetryThreads}
                className="mt-2 font-semibold text-white underline hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender"
              >
                Retry
              </button>
            ) : null}
          </div>
        ) : threads.length === 0 ? (
          <p className="px-[9px] py-2 text-[10px] text-[rgba(242,234,244,0.68)]">
            {emptyMessage}
          </p>
        ) : (
          threads.map((item) => {
            const selected = item.id === selectedThreadId;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={selected ? 'true' : undefined}
                onClick={() => {
                  onSelectThread(item.id);
                  onCloseMobile?.();
                }}
                className={cn(
                  'block min-h-[42px] w-full rounded-[9px] px-[9px] py-[8px] text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender',
                  selected
                    ? 'bg-[rgba(242,234,244,0.18)] text-white'
                    : 'text-[rgba(242,234,244,0.86)] hover:bg-[rgba(242,234,244,0.11)] hover:text-white',
                )}
              >
                <span
                  className={cn(
                    'block truncate text-[10px]',
                    selected ? 'font-semibold' : 'font-medium',
                  )}
                >
                  {item.title}
                </span>
                {item.updatedAt ? (
                  <time
                    dateTime={item.updatedAt}
                    className="mt-0.5 block text-[9px] tabular-nums text-[rgba(242,234,244,0.62)]"
                  >
                    {item.updatedAt.slice(0, 10)}
                  </time>
                ) : null}
              </button>
            );
          })
        )}
      </div>

      <p className="mx-[7px] mb-2 mt-[25px] text-[9px] font-medium uppercase tracking-[1.3px] text-[rgba(242,234,244,0.58)]">
        Campus tools
      </p>
      <div className="space-y-0.5">
        {tools.map((tool) => {
          const Icon = tool.icon;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => {
                onSelectTool(tool.prompt);
                onCloseMobile?.();
              }}
              className="flex min-h-[38px] w-full items-center gap-2.5 truncate rounded-[9px] px-[9px] py-[9px] text-left text-[10px] text-[rgba(242,234,244,0.82)] transition-colors hover:bg-[rgba(242,234,244,0.12)] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender"
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{tool.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SidebarNav({
  mobileOpen = false,
  onCloseMobile,
  ...rest
}: SidebarNavProps) {
  useEffect(() => {
    if (!mobileOpen || !onCloseMobile) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      <aside
        aria-label="Conversation history and campus tools"
        className="hidden md:block"
      >
        <SidebarContent {...rest} />
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <div
            className="fixed inset-0 bg-[rgba(50,17,61,0.55)]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            aria-label="Mobile conversation sidebar"
            className="fixed inset-y-0 left-0 w-[265px] max-w-[82vw] overflow-y-auto shadow-[0_18px_45px_rgba(50,17,61,0.3)] animate-campus-fade"
          >
            <SidebarContent {...rest} onCloseMobile={onCloseMobile} />
          </aside>
        </div>
      ) : null}
    </>
  );
}
