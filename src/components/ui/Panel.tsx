import { cn } from '@/lib/cn';
import type { HTMLAttributes } from 'react';

export type PanelProps = HTMLAttributes<HTMLDivElement> & {
  padded?: boolean;
};

export function Panel({ className, padded = true, ...props }: PanelProps) {
  return (
    <div
      className={cn(
        'rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)]',
        padded && 'p-4 sm:p-5',
        className
      )}
      {...props}
    />
  );
}
