import type { ReactNode } from 'react';

export interface PageHeaderProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function PageHeader({ title, description, action }: PageHeaderProps) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-[29px] font-bold leading-tight text-luxury-purple">
          {title}
        </h1>
        <p className="mt-1 text-[12px] text-[rgba(50,17,61,0.68)]">
          {description}
        </p>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
