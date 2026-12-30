import type { ReactNode } from 'react';
import { Button } from './Button';

export interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: ReactNode;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[22px] border border-[rgba(75,32,107,0.13)] bg-white/80 px-6 py-12 text-center shadow-[0_8px_25px_rgba(50,17,61,0.045)]">
      {icon ? <div className="mb-3 text-ripe-plum">{icon}</div> : null}
      <h2 className="font-display text-lg font-bold text-luxury-purple">{title}</h2>
      <p className="mt-1.5 max-w-md text-[12px] leading-relaxed text-[rgba(50,17,61,0.68)]">
        {description}
      </p>
      {actionLabel && onAction ? (
        <Button variant="primary" className="mt-5" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}

export interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
}

export function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start justify-between gap-4 rounded-[18px] border border-ripe-plum/40 bg-ripe-plum/10 p-5 sm:flex-row sm:items-center"
    >
      <div>
        <h2 className="font-display text-base font-bold text-dark-plum">
          Unable to load this view
        </h2>
        <p className="mt-1 text-[12px] text-dark-plum">{message}</p>
      </div>
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export interface LoadingStateProps {
  rows?: number;
}

export function LoadingState({ rows = 3 }: LoadingStateProps) {
  return (
    <div aria-busy="true" aria-label="Loading content" className="space-y-3">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="h-16 animate-pulse rounded-[16px] border border-[rgba(75,32,107,0.12)] bg-white/60"
        />
      ))}
    </div>
  );
}
