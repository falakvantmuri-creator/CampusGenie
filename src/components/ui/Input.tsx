import type { InputHTMLAttributes } from 'react';
import { cn } from '@/src/utils';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {}

export function Input({ className, ...props }: InputProps) {
  return (
    <input
      className={cn(
        'min-h-[42px] w-full rounded-[11px] border border-[rgba(75,32,107,0.16)] bg-white px-3.5 py-2.5 text-[12px] text-dark-plum placeholder:text-[rgba(50,17,61,0.52)] transition-colors duration-150 focus:border-ripe-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum/25 disabled:bg-soft-lavender/60 disabled:text-[rgba(50,17,61,0.55)]',
        className,
      )}
      {...props}
    />
  );
}
