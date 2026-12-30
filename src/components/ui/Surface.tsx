import type { HTMLAttributes } from 'react';
import { cn } from '@/src/utils';

export interface SurfaceProps extends HTMLAttributes<HTMLDivElement> {}

export function Surface({ className, ...props }: SurfaceProps) {
  return (
    <div
      className={cn(
        'rounded-[22px] border border-[rgba(75,32,107,0.13)] bg-white/80 shadow-[0_8px_25px_rgba(50,17,61,0.045)]',
        className,
      )}
      {...props}
    />
  );
}
