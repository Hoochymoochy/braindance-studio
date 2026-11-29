'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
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
  onExport: () => void;
  exporting?: boolean;
  canExport?: boolean;
};

const PRIVACY = [
  { id: 'public', label: 'Public' },
  { id: 'friends', label: 'Friends' },
  { id: 'private', label: 'Private' },
] as const;

export function PublishPanel({
  open,
  onClose,
  caption,
  onCaptionChange,
  onExport,
  exporting,
  canExport = true,
}: Props) {
  const [privacy, setPrivacy] = useState<(typeof PRIVACY)[number]['id']>('public');
  const [allowComments, setAllowComments] = useState(true);
  const [allowDuet, setAllowDuet] = useState(true);
  const [connections, setConnections] = useState<Record<string, ConnectionRow>>({});
  const [authNote, setAuthNote] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    void (async () => {
      try {
        const res = await fetch('/api/creator-connections', {
          cache: 'no-store',
          headers: await authHeaders(),
        });
        const data = await res.json();
        setConnections((data.connections || {}) as Record<string, ConnectionRow>);
        setAuthNote(data.note || null);
      } catch {
        setConnections({});
      }
    })();
  }, [open]);

  if (!open) return null;

  const tiktok = connections.tiktok;
  const publishReady = Boolean(tiktok?.connected);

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
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold text-[var(--bd-text)]">
              Publish
            </h2>
            <p className="mt-1 text-xs text-[var(--bd-text-muted)]">
              Preview your caption and settings. Export is always available; official platform
              posting requires approved API access.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm p-1 text-[var(--bd-text-faint)] hover:text-[var(--bd-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-[var(--bd-text-muted)]">Caption</label>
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
          <p className="text-xs font-medium text-[var(--bd-text-muted)]">Privacy</p>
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
        </div>

        <div className="flex flex-wrap gap-4 text-xs text-[var(--bd-text-muted)]">
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={allowComments}
              onChange={(e) => setAllowComments(e.target.checked)}
              className="accent-[var(--bd-accent)]"
            />
            Allow comments
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={allowDuet}
              onChange={(e) => setAllowDuet(e.target.checked)}
              className="accent-[var(--bd-accent)]"
            />
            Allow duet / stitch
          </label>
        </div>

        <div className="space-y-2 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-bg)] p-3">
          <p className="text-xs font-medium text-[var(--bd-text)]">TikTok</p>
          <p className="text-[11px] leading-relaxed text-[var(--bd-text-faint)]">
            {publishReady
              ? `Connected${tiktok?.display_name ? ` as ${tiktok.display_name}` : ''}. Publish uses the official Content Posting API.`
              : tiktok?.reason ||
                'Connect TikTok in Settings after Content Posting API + Login Kit are configured. Browser automation is not used in Studio.'}
          </p>
          {authNote && (
            <p className="text-[11px] text-[var(--bd-text-faint)]">{authNote}</p>
          )}
          <Link
            href="/settings"
            className="inline-block text-[11px] text-[var(--bd-accent)] underline-offset-4 hover:underline"
          >
            Manage connections
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            variant="primary"
            size="sm"
            className="gap-1.5"
            disabled={!canExport || exporting}
            onClick={onExport}
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? 'Exporting…' : 'Export MP4'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={!publishReady}
            title={
              publishReady
                ? 'Publish to TikTok (upload endpoint next)'
                : 'Connect TikTok in Settings first'
            }
          >
            Publish to TikTok
          </Button>
          {/* Keep privacy/interaction choices in state for when APIs land */}
          <Input type="hidden" value={privacy} readOnly className="hidden" />
        </div>
      </div>
    </div>
  );
}
