import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/src/utils';

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'light' | 'ghost';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-ripe-plum text-white border border-transparent hover:bg-luxury-purple hover:-translate-y-0.5 hover:shadow-[0_9px_20px_rgba(50,17,61,0.16)]',
  secondary:
    'bg-soft-lavender text-luxury-purple border border-[rgba(75,32,107,0.14)] hover:border-ripe-plum hover:bg-white',
  outline:
    'bg-transparent text-soft-lavender border border-[rgba(242,234,244,0.4)] hover:bg-[rgba(242,234,244,0.12)] hover:-translate-y-0.5',
  light:
    'bg-soft-lavender text-dark-plum border border-transparent hover:bg-white hover:-translate-y-0.5',
  ghost:
    'bg-transparent text-dark-plum border border-transparent hover:bg-soft-lavender hover:text-luxury-purple',
};

export function Button({
  variant = 'primary',
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex min-h-[40px] items-center justify-center gap-2 rounded-[12px] px-[17px] py-[10px] text-[12px] font-semibold whitespace-nowrap shrink-0 transition-[transform,box-shadow,background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ripe-plum focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:transform-none',
        variantClasses[variant],
        className,
      )}
      {...props}
    />
  );
}
