'use client';

import { useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';

type Props = {
  children: React.ReactNode;
};

/**
 * Blocks studio workspace routes until a Supabase session exists.
 * Redirects to /login?next=… so users return to the intended page.
 */
export function RequireAuth({ children }: Props) {
  const auth = useAuth();
  const router = useRouter();
  const pathname = usePathname() || '/projects';
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!auth.configured) return;
    if (auth.loading) return;
    if (auth.user) return;

    const qs = searchParams?.toString();
    const next = qs ? `${pathname}?${qs}` : pathname;
    router.replace(`/login?next=${encodeURIComponent(next)}`);
  }, [
    auth.configured,
    auth.loading,
    auth.user,
    pathname,
    router,
    searchParams,
  ]);

  if (!auth.configured) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-16 text-center">
        <p className="font-[family-name:var(--font-display)] text-lg font-semibold text-[var(--bd-text)]">
          Auth not configured
        </p>
        <p className="mt-2 text-sm text-[var(--bd-text-muted)]">
          Set <code className="text-[var(--bd-text)]">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{' '}
          in the frontend environment, then reload.
        </p>
      </div>
    );
  }

  if (auth.loading || !auth.user) {
    return (
      <div className="flex flex-1 items-center justify-center gap-2 py-24 text-sm text-[var(--bd-text-faint)]">
        <Loader2 className="h-4 w-4 animate-spin" />
        Checking session…
      </div>
    );
  }

  return <>{children}</>;
}
