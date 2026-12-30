import type { HTMLAttributes } from 'react';
import { cn } from '@/src/utils';

type BadgeVariant = 'default' | 'accent' | 'muted';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const variantClasses: Record<BadgeVariant, string> = {
  default: 'bg-[rgba(112,41,99,0.12)] text-ripe-plum border-transparent',
  accent: 'bg-luxury-purple text-soft-lavender border-transparent',
  muted: 'bg-soft-lavender text-[rgba(50,17,61,0.72)] border-[rgba(75,32,107,0.14)]',
};

export function Badge({
  variant = 'default',
  className,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-semibold whitespace-nowrap',
        variantClasses[variant],
        className,
      )}
      {...props}
    />
  );
}
