import type { ReactNode } from 'react';
import { cn } from '@/src/utils';

export interface FeatureCardProps {
  icon: ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export function FeatureCard({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  className,
}: FeatureCardProps) {
  return (
    <article
      className={cn(
        'flex min-h-[185px] flex-col items-start rounded-[22px] border border-[rgba(75,32,107,0.13)] bg-white/75 p-[21px] shadow-[0_8px_25px_rgba(50,17,61,0.045)] transition-[transform,box-shadow,background-color] duration-200 hover:-translate-y-1 hover:bg-white hover:shadow-[0_18px_45px_rgba(50,17,61,0.10)]',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="mb-[15px] grid h-[43px] w-[43px] place-items-center rounded-[14px] bg-soft-lavender text-ripe-plum"
      >
        {icon}
      </div>
      <h3 className="font-sans text-[14px] font-semibold text-dark-plum">
        {title}
      </h3>
      <p className="mb-[14px] mt-[7px] text-[11px] leading-[1.7] text-[rgba(50,17,61,0.68)]">
        {description}
      </p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-auto border-0 bg-transparent p-0 text-[11px] font-bold text-ripe-plum hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum rounded"
        >
          {actionLabel}
        </button>
      ) : null}
    </article>
  );
}
