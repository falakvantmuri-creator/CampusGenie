import { cn } from '@/src/utils';

export interface ToastProps {
  message: string | null;
}

export function Toast({ message }: ToastProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'pointer-events-none fixed bottom-[22px] right-[22px] z-[80] max-w-sm rounded-[12px] bg-dark-plum px-[18px] py-[13px] text-[11px] font-medium text-soft-lavender shadow-[0_18px_45px_rgba(50,17,61,0.22)] transition-[opacity,transform] duration-200',
        message ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0',
      )}
    >
      {message ?? ''}
    </div>
  );
}
