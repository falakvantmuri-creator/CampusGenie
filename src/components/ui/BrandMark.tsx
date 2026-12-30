import { cn } from '@/src/utils';

export interface BrandMarkProps {
  size?: 'md' | 'sm';
  className?: string;
}

export function BrandMark({ size = 'md', className }: BrandMarkProps) {
  return (
    <span className={cn('inline-flex items-center gap-[11px] whitespace-nowrap shrink-0', className)}>
      <span
        aria-hidden="true"
        className={cn(
          'grid place-items-center rounded-[13px] bg-ripe-plum text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.18)]',
          size === 'md' ? 'h-[39px] w-[39px] text-[20px]' : 'h-[35px] w-[35px] text-[18px]',
        )}
      >
        ✦
      </span>
      <span
        className={cn(
          'font-display font-bold tracking-[-0.4px]',
          size === 'md' ? 'text-[23px]' : 'text-[20px]',
        )}
      >
        CampusGenie
      </span>
    </span>
  );
}
