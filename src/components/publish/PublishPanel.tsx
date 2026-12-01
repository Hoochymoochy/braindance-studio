'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { authHeaders } from '@/lib/authHeaders';
import { cn } from '@/lib/cn';

type ConnectionRow = {
  status?: string;
  connected?: boolean;
  reason?: string;
  display_name?: string | null;
};

type Props = {
  open: boolean;
  onClose: () => void;
  caption: string;
  onCaptionChange: (value: string) => void;
  onPublishTikTok: (opts: {
    caption: string;
    privacy: 'public' | 'friends' | 'private';
  }) => Promise<void> | void;
  publishing?: boolean;
  canPublish?: boolean;
};

const PRIVACY = [
  { id: 'private', label: 'Private' },
  { id: 'friends', label: 'Friends' },
  { id: 'public', label: 'Public' },
] as const;

export function PublishPanel({
  open,
  onClose,
  caption,
  onCaptionChange,
  onPublishTikTok,
  publishing,
  canPublish = true,
}: Props) {
  const [privacy, setPrivacy] =
    useState<(typeof PRIVACY)[number]['id']>('private');
  const [connections, setConnections] = useState<Record<string, ConnectionRow>>(
    {}
  );
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setStatusNote(null);
    void (async () => {
      try {
        const res = await fetch('/api/creator-connections', {
          cache: 'no-store',
          headers: await authHeaders(),
        });
        const data = await res.json().catch(() => ({}));
        setConnections(
          (data.connections || {}) as Record<string, ConnectionRow>
        );
      } catch {
        setConnections({});
      }
    })();
  }, [open]);

  if (!open) return null;

  const tiktok = connections.tiktok;
  const publishReady = Boolean(tiktok?.connected);

  async function handlePublish() {
    if (!publishReady || publishing || !canPublish) return;
    setError(null);
    setStatusNote('Rendering and posting to TikTok…');
    try {
      await onPublishTikTok({ caption, privacy });
      setStatusNote('Posted to TikTok.');
    } catch (err: unknown) {
      setStatusNote(null);
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        className="absolute inset-0 bg-black/60"
        aria-label="Close publish"
        onClick={onClose}
      />
      <div
        className={cn(
          'relative z-10 flex w-full max-w-lg flex-col gap-5 border border-[var(--bd-border)]',
          'bg-[var(--bd-surface)] p-5 shadow-2xl sm:rounded-sm'
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold text-[var(--bd-text)]">
            Publish
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm p-1 text-[var(--bd-text-faint)] hover:text-[var(--bd-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-[var(--bd-text-muted)]">
            Caption
          </label>
          <textarea
            value={caption}
            onChange={(e) => onCaptionChange(e.target.value)}
            rows={4}
            className={cn(
              'w-full rounded-sm border border-[var(--bd-border)] bg-[var(--bd-bg)] px-3 py-2',
              'text-sm text-[var(--bd-text)] placeholder:text-[var(--bd-text-faint)]',
              'focus:border-[var(--bd-accent-border)] focus:outline-none focus:ring-1 focus:ring-[var(--bd-accent)]/40'
            )}
            placeholder="Caption for this short…"
          />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-[var(--bd-text-muted)]">
            Privacy
          </p>
          <div className="flex flex-wrap gap-2">
            {PRIVACY.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPrivacy(opt.id)}
                className={cn(
                  'h-8 rounded-sm border px-3 text-xs font-medium transition',
                  privacy === opt.id
                    ? 'border-[var(--bd-accent-border)] bg-[var(--bd-accent-dim)] text-[var(--bd-accent)]'
                    : 'border-[var(--bd-border)] text-[var(--bd-text-faint)] hover:text-[var(--bd-text-muted)]'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-[var(--bd-text-faint)]">
            Unaudited TikTok apps usually require Private until Content Posting
            is approved.
          </p>
        </div>

        <div className="space-y-2 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-bg)] p-3">
          <p className="text-xs font-medium text-[var(--bd-text)]">TikTok</p>
          <p className="text-[11px] leading-relaxed text-[var(--bd-text-faint)]">
            {publishReady
              ? `Connected${tiktok?.display_name ? ` as ${tiktok.display_name}` : ''}.`
              : tiktok?.reason ||
                'Connect TikTok in Settings first.'}
          </p>
          <Link
            href="/settings"
            className="inline-block text-[11px] text-[var(--bd-accent)] underline-offset-4 hover:underline"
          >
            Manage connections
          </Link>
        </div>

        {statusNote && (
          <p className="text-[11px] text-[var(--bd-accent)]">{statusNote}</p>
        )}
        {error && (
          <p className="text-[11px] text-red-400">{error}</p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            variant="primary"
            size="sm"
            disabled={!publishReady || !canPublish || publishing}
            title={
              publishReady
                ? 'Render timeline and post to TikTok'
                : 'Connect TikTok in Settings first'
            }
            onClick={() => void handlePublish()}
          >
            {publishing ? 'Posting…' : 'Publish to TikTok'}
          </Button>
        </div>
      </div>
    </div>
  );
}
