'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { LoginForm } from '@/components/auth/LoginForm';
import { Panel } from '@/components/ui/Panel';

function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/projects';
  if (raw.startsWith('/login')) return '/projects';
  return raw;
}

function LoginInner() {
  const auth = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get('next'));
  const initialMode =
    searchParams.get('mode') === 'signup' ? 'signup' : 'signin';

  useEffect(() => {
    if (!auth.loading && auth.user) {
      router.replace(next);
    }
  }, [auth.loading, auth.user, next, router]);

  if (auth.loading || auth.user) {
    return (
      <div className="flex flex-1 items-center justify-center gap-2 py-24 text-sm text-[var(--bd-text-faint)]">
        <Loader2 className="h-4 w-4 animate-spin" />
        {auth.user ? 'Opening Studio…' : 'Checking session…'}
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-2">
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[var(--bd-text)]">
          {initialMode === 'signup' ? 'Create account' : 'Sign in'}
        </h1>
        <p className="text-sm text-[var(--bd-text-muted)]">
          Access your projects, templates, and library.
        </p>
      </div>

      <Panel className="!p-5 sm:!p-6">
        <LoginForm
          initialMode={initialMode}
          onSuccess={() => router.replace(next)}
        />
      </Panel>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center gap-2 py-24 text-sm text-[var(--bd-text-faint)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading…
        </div>
      }
    >
      <LoginInner />
    </Suspense>
  );
}
