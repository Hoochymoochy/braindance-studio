'use client';

import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';

const primaryClass = cn(
  'inline-flex h-10 items-center justify-center rounded-sm px-5 text-sm font-medium',
  'bg-[var(--bd-accent)] text-[var(--bd-bg)] transition duration-200',
  'hover:brightness-110 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--bd-accent)]'
);

const secondaryClass = cn(
  'inline-flex h-10 items-center justify-center rounded-sm px-4 text-sm font-medium',
  'border border-[var(--bd-border)] text-[var(--bd-text-muted)] transition duration-200',
  'hover:border-[var(--bd-text-faint)] hover:text-[var(--bd-text)]',
  'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--bd-accent)]'
);

type Props = {
  /** Closing CTA: primary button only */
  primaryOnly?: boolean;
};

export function LandingAuthCta({ primaryOnly = false }: Props) {
  const auth = useAuth();
  const signedIn = Boolean(auth.user);

  const openHref = signedIn ? '/projects' : '/login?next=%2Fprojects';
  const createHref = signedIn
    ? '/projects/new'
    : '/login?mode=signup&next=%2Fprojects%2Fnew';

  if (auth.loading) {
    return (
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <span className={cn(primaryClass, 'pointer-events-none opacity-50')}>
          …
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3 pt-1">
      <Link href={openHref} className={primaryClass}>
        Open Studio
      </Link>
      {!primaryOnly && (
        <Link href={createHref} className={secondaryClass}>
          Create a project
        </Link>
      )}
    </div>
  );
}
