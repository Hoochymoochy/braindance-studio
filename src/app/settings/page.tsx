import { Suspense } from 'react';
import { SettingsClient } from '@/app/settings/SettingsClient';

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-8 sm:px-6 sm:py-10">
          <p className="text-sm text-[var(--bd-text-muted)]">Loading settings…</p>
        </div>
      }
    >
      <SettingsClient />
    </Suspense>
  );
}
