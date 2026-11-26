'use client';

import { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { RequireAuth } from '@/components/auth/RequireAuth';

function GateFallback() {
  return (
    <div className="flex flex-1 items-center justify-center gap-2 py-24 text-sm text-[var(--bd-text-faint)]">
      <Loader2 className="h-4 w-4 animate-spin" />
      Loading…
    </div>
  );
}

/** Shared layout wrapper for protected studio sections. */
export function AuthGateLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<GateFallback />}>
      <RequireAuth>{children}</RequireAuth>
    </Suspense>
  );
}
