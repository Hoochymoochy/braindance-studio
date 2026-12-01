'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useAuth } from '@/lib/auth';
import { canUseYoutubeImport } from '@/lib/internalAccess';
import { cn } from '@/lib/cn';

type NavItem = {
  href: string;
  label: string;
  match: (p: string, templateMode: boolean) => boolean;
};

const BASE_NAV: NavItem[] = [
  {
    href: '/projects',
    label: 'Projects',
    match: (p, templateMode) =>
      !templateMode && (p === '/projects' || p.startsWith('/projects/')),
  },
  {
    href: '/editor',
    label: 'Editor',
    match: (p, templateMode) => !templateMode && p === '/editor',
  },
  {
    href: '/templates',
    label: 'Templates',
    match: (p, templateMode) =>
      templateMode || p.startsWith('/templates'),
  },
  {
    href: '/library',
    label: 'Library',
    match: (p) => p.startsWith('/library') || p.startsWith('/clips'),
  },
  {
    href: '/settings',
    label: 'Settings',
    match: (p) => p.startsWith('/settings'),
  },
];

const DISCOVER_NAV: NavItem = {
  href: '/discover',
  label: 'Discover',
  match: (p) => p.startsWith('/discover'),
};

function isImmersive(pathname: string) {
  const projectWorkspace =
    /^\/projects\/(?!new\/?$)[A-Za-z0-9_-]+/.test(pathname);
  return (
    pathname.startsWith('/editor') ||
    pathname.startsWith('/studio') ||
    pathname.startsWith('/discover') ||
    projectWorkspace
  );
}

function isLanding(pathname: string) {
  return pathname === '/';
}

function isLogin(pathname: string) {
  return pathname.startsWith('/login');
}

function StudioShellInner() {
  const pathname = usePathname() || '/';
  const searchParams = useSearchParams();
  const auth = useAuth();
  const immersive = isImmersive(pathname);
  const landing = isLanding(pathname);
  const login = isLogin(pathname);
  const signedIn = Boolean(auth.user);
  const showNav = !landing && !login && signedIn;
  const showDiscover = canUseYoutubeImport(auth.user?.email);
  const templateMode =
    (searchParams.get('mode') || '').toLowerCase() === 'template';
  const nav = showDiscover
    ? [
        ...BASE_NAV.slice(0, 4),
        DISCOVER_NAV,
        ...BASE_NAV.slice(4),
      ]
    : [...BASE_NAV];

  if (landing) {
    if (auth.loading) return null;
    return (
      <div className="pointer-events-none absolute inset-x-0 top-0 z-40 flex justify-end px-4 py-4 sm:px-6">
        <Link
          href={signedIn ? '/projects' : '/login?next=%2Fprojects'}
          className={cn(
            'pointer-events-auto inline-flex h-8 items-center rounded-sm px-3 text-xs font-medium',
            'bg-[var(--bd-accent)] text-[var(--bd-bg)] transition hover:brightness-110',
            'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--bd-accent)]'
          )}
        >
          Open Studio
        </Link>
      </div>
    );
  }

  return (
    <header
      className={cn(
        'sticky top-0 z-40 border-b border-[var(--bd-border-subtle)] bg-[var(--bd-bg)]/90 backdrop-blur-md',
        immersive && 'bg-[var(--bd-bg)]/95',
        login && 'border-transparent bg-transparent'
      )}
    >
      <div
        className={cn(
          'mx-auto flex items-center justify-between px-4 sm:px-6',
          immersive ? 'h-11 max-w-none' : 'h-14 max-w-[1400px]'
        )}
      >
        <div className="flex min-w-0 items-center gap-4 sm:gap-6">
          <Link
            href="/"
            className="group flex min-w-0 items-baseline gap-2 no-underline"
          >
            <span
              className={cn(
                'font-[family-name:var(--font-display)] tracking-tight text-[var(--bd-text)]',
                immersive
                  ? 'text-sm font-semibold'
                  : 'text-base font-semibold sm:text-lg'
              )}
            >
              Braindance
            </span>
            <span
              className={cn(
                'font-[family-name:var(--font-display)] tracking-wide text-[var(--bd-text-faint)]',
                immersive
                  ? 'text-[10px] uppercase'
                  : 'text-xs uppercase sm:text-[11px]'
              )}
            >
              Studio
            </span>
          </Link>

          {showNav && (
            <nav
              className="flex items-center gap-0.5 border-l border-[var(--bd-border)] pl-3 sm:pl-5"
              aria-label="Primary"
            >
              {nav.map((item) => {
                const active = item.match(pathname, templateMode);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      'relative px-2.5 py-1.5 text-xs font-medium transition duration-150 sm:px-3',
                      active
                        ? 'text-[var(--bd-text)]'
                        : 'text-[var(--bd-text-faint)] hover:text-[var(--bd-text-muted)]'
                    )}
                  >
                    {item.label}
                    {active && (
                      <span
                        aria-hidden
                        className="absolute inset-x-2.5 -bottom-[calc(0.5rem+1px)] h-px bg-[var(--bd-accent)] sm:inset-x-3"
                      />
                    )}
                  </Link>
                );
              })}
            </nav>
          )}
        </div>

        {!auth.loading && login && signedIn && (
          <Link
            href="/projects"
            className={cn(
              'inline-flex h-8 items-center rounded-sm px-3 text-xs font-medium',
              'bg-[var(--bd-accent)] text-[var(--bd-bg)] transition hover:brightness-110',
              'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--bd-accent)]'
            )}
          >
            Open Studio
          </Link>
        )}
      </div>
    </header>
  );
}

export function StudioShell() {
  return (
    <Suspense fallback={null}>
      <StudioShellInner />
    </Suspense>
  );
}
