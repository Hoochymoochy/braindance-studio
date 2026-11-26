'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { canUseYoutubeImport } from '@/lib/internalAccess';

/** Blocks /studio and /discover unless the signed-in email is allowlisted. */
export function RequireYoutubeImport({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const router = useRouter();
  const allowed = canUseYoutubeImport(auth.user?.email);

  useEffect(() => {
    if (auth.loading) return;
    if (!auth.user) {
      router.replace('/login?next=%2Fprojects');
      return;
    }
    if (!allowed) {
      router.replace('/projects');
    }
  }, [auth.loading, auth.user, allowed, router]);

  if (auth.loading || !auth.user || !allowed) {
    return (
      <div className="flex flex-1 items-center justify-center gap-2 py-24 text-sm text-[var(--bd-text-faint)]">
        <Loader2 className="h-4 w-4 animate-spin" />
        Checking access…
      </div>
    );
  }

  return <>{children}</>;
}
