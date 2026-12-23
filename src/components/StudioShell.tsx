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

  return (
    <header
      className={cn(
        'z-40 h-14',
        landing
          ? 'fixed inset-x-0 top-0 bg-transparent'
          : cn(
              'sticky top-0 border-b border-[var(--bd-border-subtle)] bg-[var(--bd-bg)]/90 backdrop-blur-md',
              immersive && 'bg-[var(--bd-bg)]/95',
              login && 'border-transparent bg-transparent'
            )
      )}
    >
      <div
        className={cn(
          'mx-auto flex h-14 items-center px-4 sm:px-6',
          landing ? 'justify-between gap-3' : 'justify-between',
          immersive ? 'max-w-none' : 'max-w-[1400px]'
        )}
      >
        {landing && (
          <nav
            className="flex min-w-0 items-center gap-2.5 sm:gap-4"
            aria-label="Legal"
          >
            <Link
              href="/terms"
              aria-label="Terms of Service"
              className="inline-flex h-8 shrink-0 items-center rounded-sm border border-white/10 bg-black/70 px-2.5 text-xs text-[var(--bd-text-muted)] no-underline transition hover:bg-black/80 hover:text-[var(--bd-text)] sm:px-3"
            >
              <span className="min-[375px]:hidden">Terms</span>
              <span className="hidden min-[375px]:inline">Terms of Service</span>
            </Link>
            <Link
              href="/privacy"
              aria-label="Privacy Policy"
              className="inline-flex h-8 shrink-0 items-center rounded-sm border border-white/10 bg-black/70 px-2.5 text-xs text-[var(--bd-text-muted)] no-underline transition hover:bg-black/80 hover:text-[var(--bd-text)] sm:px-3"
            >
              <span className="min-[375px]:hidden">Privacy</span>
              <span className="hidden min-[375px]:inline">Privacy Policy</span>
            </Link>
          </nav>
        )}
        {!landing && (
          <div className="flex min-w-0 items-center gap-4 sm:gap-6">
            <Link
              href="/"
              className="group flex min-w-0 items-center gap-2 no-underline"
            >
              <img
                src="/logo.svg"
                alt=""
                width={28}
                height={22}
                className="h-7 w-auto shrink-0"
              />
              <span className="font-[family-name:var(--font-display)] text-base font-semibold tracking-tight text-[var(--bd-text)] sm:text-lg">
                Braindance
              </span>
              <span className="font-[family-name:var(--font-display)] text-xs uppercase tracking-wide text-[var(--bd-text-faint)] sm:text-[11px]">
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
        )}

        {!auth.loading && (landing || (login && signedIn)) && (
          <Link
            href={
              signedIn || login
                ? '/projects'
                : '/login?next=%2Fprojects'
            }
            className={cn(
              'inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-sm px-3 text-xs font-medium',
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
