'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { authHeaders } from '@/lib/authHeaders';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';

type ConnectionRow = {
  status?: string;
  connected?: boolean;
  reason?: string;
};

export default function SettingsPage() {
  const auth = useAuth();
  const router = useRouter();
  const [connections, setConnections] = useState<Record<string, ConnectionRow>>(
    {}
  );

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/creator-connections', {
          cache: 'no-store',
          headers: await authHeaders(),
        });
        const data = await res.json();
        setConnections((data.connections || {}) as Record<string, ConnectionRow>);
      } catch {
        setConnections({});
      }
    })();
  }, [auth.user?.id]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8 space-y-1.5 sm:mb-10">
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[var(--bd-text)] sm:text-3xl">
          Settings
        </h1>
        <p className="text-sm text-[var(--bd-text-muted)]">
          Account, publishing connections, and workspace preferences.
        </p>
      </div>

      <div className="space-y-4">
        <Panel>
          <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-[var(--bd-text)]">
            Account
          </h2>
          <p className="mt-2 text-sm text-[var(--bd-text-muted)]">
            Studio auth uses Supabase and can share identity later with
            braindance.live. Projects and templates stamp your user id when signed
            in.
          </p>

          <div className="mt-4 space-y-3">
            <p className="text-sm text-[var(--bd-text)]">
              Signed in as{' '}
              <span className="text-[var(--bd-accent)]">
                {auth.user?.email || auth.user?.id}
              </span>
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void (async () => {
                  await auth.signOut();
                  router.replace('/');
                })();
              }}
            >
              Sign out
            </Button>
          </div>
        </Panel>

        <Panel>
          <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-[var(--bd-text)]">
            Social connections
          </h2>
          <p className="mt-2 text-sm text-[var(--bd-text-muted)]">
            Official platform APIs only. Export remains available from the editor
            and publish panel. Browser automation is not used in the public product.
          </p>
          <ul className="mt-4 space-y-2 text-sm">
            {(
              [
                ['tiktok', 'TikTok'],
                ['instagram', 'Instagram'],
                ['youtube', 'YouTube'],
              ] as const
            ).map(([key, label]) => {
              const row = connections[key];
              return (
                <li
                  key={key}
                  className="border-b border-[var(--bd-border-subtle)] py-3 last:border-0"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[var(--bd-text)]">{label}</span>
                    <span className="text-[11px] uppercase tracking-wider text-[var(--bd-text-faint)]">
                      {row?.connected ? 'Connected' : 'Unavailable'}
                    </span>
                  </div>
                  {row?.reason && (
                    <p className="mt-1 text-[11px] leading-relaxed text-[var(--bd-text-faint)]">
                      {row.reason}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
