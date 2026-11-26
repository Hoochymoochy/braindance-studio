import { cn } from '@/lib/cn';
import type { InputHTMLAttributes } from 'react';

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

export function Input({ className, ...props }: InputProps) {
  return (
    <input
      className={cn(
        'h-9 w-full rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)]',
        'px-3 text-sm text-[var(--bd-text)] placeholder:text-[var(--bd-text-faint)]',
        'transition duration-150',
        'focus:border-[var(--bd-accent-border)] focus:outline-none focus:ring-1 focus:ring-[var(--bd-accent)]/40',
        'disabled:opacity-50',
        className
      )}
      {...props}
    />
  );
}
