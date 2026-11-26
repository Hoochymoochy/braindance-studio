import { cn } from '@/lib/cn';
import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md';

const variantClass: Record<Variant, string> = {
  primary:
    'bg-[var(--bd-accent)] text-[var(--bd-bg)] hover:brightness-110 disabled:opacity-40',
  secondary:
    'border border-[var(--bd-border)] bg-[var(--bd-surface-2)] text-[var(--bd-text)] hover:border-[var(--bd-text-faint)] disabled:opacity-40',
  ghost:
    'text-[var(--bd-text-muted)] hover:bg-[var(--bd-surface-2)] hover:text-[var(--bd-text)] disabled:opacity-40',
  danger:
    'border border-[var(--bd-danger)]/30 bg-[var(--bd-danger-dim)] text-[var(--bd-danger)] hover:bg-[var(--bd-danger)]/20 disabled:opacity-40',
};

const sizeClass: Record<Size, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-9 px-3.5 text-sm gap-2',
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
};

export function Button({
  className,
  variant = 'secondary',
  size = 'md',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center rounded-sm font-medium transition duration-150',
        'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--bd-accent)]',
        variantClass[variant],
        sizeClass[size],
        className
      )}
      {...props}
    />
  );
}
