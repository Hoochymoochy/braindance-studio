'use client';

import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Loader2, X } from 'lucide-react';
import { authHeaders } from '@/lib/authHeaders';
import { cn } from '@/lib/cn';

export type ScheduledPost = {
  id: string;
  platform: string;
  clip_id: string;
  title: string;
  label: string;
  url: string | null;
  studio_url: string | null;
  scheduled_at: string;
  /** Derived server-side: YouTube releases the video at `scheduled_at`. */
  status: 'scheduled' | 'published';
};

const PLATFORM_LABEL: Record<string, string> = {
  youtube: 'YouTube',
  tiktok: 'TikTok',
};

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

const linkClass =
  'text-[var(--bd-accent)] underline-offset-4 hover:underline';

type Props = {
  /** Bump to refetch (e.g. after scheduling a new post). */
  refreshKey?: number;
};

export function ScheduledPosts({ refreshKey = 0 }: Props) {
  const [items, setItems] = useState<ScheduledPost[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/schedule', {
        cache: 'no-store',
        headers: await authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 503) {
        setItems([]);
        return;
      }
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to load scheduled posts');
      }
      setItems((data.items || []) as ScheduledPost[]);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  // Statuses flip on their own when the publish time passes — refresh gently.
  const hasUpcoming = items.some((i) => i.status === 'scheduled');
  useEffect(() => {
    if (!hasUpcoming) return;
    const t = setInterval(() => void load(), 60000);
    return () => clearInterval(t);
  }, [hasUpcoming, load]);

  const remove = useCallback(
    async (item: ScheduledPost) => {
      if (
        item.status === 'scheduled' &&
        !window.confirm(
          'Remove this from the list?\n\nThe video stays scheduled on YouTube. To cancel the release, open it in YouTube Studio.'
        )
      ) {
        return;
      }
      setBusyId(item.id);
      try {
        const res = await fetch(`/api/schedule/${encodeURIComponent(item.id)}`, {
          method: 'DELETE',
          headers: await authHeaders(),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) {
          throw new Error(data.error || 'Could not remove');
        }
        await load();
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusyId(null);
      }
    },
    [load]
  );

  if (items.length === 0 && !error) return null;

  return (
    <section className="overflow-hidden rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--bd-border)] px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-medium text-[var(--bd-text)]">
          <CalendarClock className="h-4 w-4 text-[var(--bd-text-faint)]" />
          Scheduled posts
        </h2>
        <span className="text-[11px] text-[var(--bd-text-faint)]">
          {items.length}
        </span>
      </div>
      {error && (
        <p className="px-4 py-2 text-[11px] text-[var(--bd-danger)]">{error}</p>
      )}
      <ul className="divide-y divide-[var(--bd-border-subtle)]">
        {items.map((item) => {
          const busy = busyId === item.id;
          const upcoming = item.status === 'scheduled';
          return (
            <li key={item.id} className="flex items-stretch">
              <div className="min-w-0 flex-1 px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="truncate text-sm font-medium text-[var(--bd-text)]">
                    {item.title || item.label || 'Untitled clip'}
                  </span>
                  <span
                    className={cn(
                      'shrink-0 text-[10px] uppercase tracking-wide',
                      upcoming
                        ? 'text-[var(--bd-accent)]'
                        : 'text-[var(--bd-text-muted)]'
                    )}
                  >
                    {upcoming ? 'Scheduled' : 'Published'}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--bd-text-faint)]">
                  {PLATFORM_LABEL[item.platform] || item.platform} ·{' '}
                  {formatWhen(item.scheduled_at)}
                  {upcoming && item.studio_url ? (
                    <>
                      {' · '}
                      <a
                        href={item.studio_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={linkClass}
                        title="Edit or cancel the release in YouTube Studio"
                      >
                        Manage in Studio
                      </a>
                    </>
                  ) : null}
                  {!upcoming && item.url ? (
                    <>
                      {' · '}
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={linkClass}
                      >
                        View
                      </a>
                    </>
                  ) : null}
                </p>
              </div>
              <button
                type="button"
                title="Remove from list"
                disabled={busy}
                onClick={() => void remove(item)}
                className={cn(
                  'shrink-0 px-3 text-[var(--bd-text-faint)] transition',
                  'hover:bg-[var(--bd-danger-dim)] hover:text-[var(--bd-danger)]',
                  'disabled:opacity-50'
                )}
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <X className="h-3.5 w-3.5" />
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
