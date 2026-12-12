'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { authHeaders } from '@/lib/authHeaders';
import { cn } from '@/lib/cn';
import {
  PostPreview,
  TIKTOK_CAPTION_MAX,
  YT_TITLE_MAX,
  formatHashtags,
  parseHashtagInput,
  type PostCopy,
  type PostPlatform,
} from './postCopy';

type Props = {
  open: boolean;
  platform: PostPlatform;
  accountName?: string | null;
  /** On-video hook text — shown for reference, never reused as the title. */
  hook: string;
  setTitle: string;
  comments: string[];
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  /** Offer a Post now / Schedule toggle (YouTube only for now). */
  allowSchedule?: boolean;
  /** scheduledAt is an ISO timestamp, or null to post immediately. */
  onConfirm: (copy: PostCopy, scheduledAt: string | null) => void | Promise<void>;
};

const fieldClass = cn(
  'w-full rounded-sm border border-[var(--bd-border)] bg-[var(--bd-bg)] px-3 py-2',
  'text-sm text-[var(--bd-text)] placeholder:text-[var(--bd-text-faint)]',
  'focus:border-[var(--bd-accent-border)] focus:outline-none focus:ring-1 focus:ring-[var(--bd-accent)]/40'
);

function pad(n: number) {
  return String(n).padStart(2, '0');
}

/** `datetime-local` value (local time) for the top of the next hour. */
function defaultWhenLocal(): string {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
}

function nowLocalMin(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Convert a `datetime-local` value (browser local time) to an ISO UTC string. */
function localToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function PostCopyDialog({
  open,
  platform,
  accountName,
  hook,
  setTitle,
  comments,
  busy,
  error,
  onClose,
  allowSchedule = false,
  onConfirm,
}: Props) {
  const [title, setTitleValue] = useState('');
  const [description, setDescription] = useState('');
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [generating, setGenerating] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const requestRef = useRef(0);
  const [mode, setMode] = useState<'now' | 'later'>('now');
  const [whenLocal, setWhenLocal] = useState(defaultWhenLocal);

  const generate = useCallback(async () => {
    const requestId = ++requestRef.current;
    setGenerating(true);
    setNote(null);
    try {
      const res = await fetch('/api/publish-copy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(await authHeaders()),
        },
        body: JSON.stringify({ hook, set_title: setTitle, comments }),
      });
      const data = await res.json().catch(() => ({}));
      if (requestId !== requestRef.current) return;
      if (!res.ok || data.success === false) {
        throw new Error(data.error || data.detail || 'Could not generate copy');
      }
      setTitleValue(String(data.youtube_title || ''));
      setDescription(String(data.youtube_description || ''));
      setCaption(String(data.tiktok_caption || ''));
      setHashtags(
        formatHashtags(Array.isArray(data.hashtags) ? data.hashtags : [])
      );
      if (data.fallback) {
        setNote('AI is offline — filled from a template. Edit anything below.');
      }
    } catch (err: unknown) {
      if (requestId !== requestRef.current) return;
      setNote(err instanceof Error ? err.message : String(err));
    } finally {
      if (requestId === requestRef.current) setGenerating(false);
    }
  }, [hook, setTitle, comments]);

  // Auto-generate each time the dialog opens for a clip.
  useEffect(() => {
    if (!open) return;
    void generate();
    return () => {
      requestRef.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, platform, hook, setTitle]);

  if (!open) return null;

  const isYouTube = platform === 'youtube';
  const tags = parseHashtagInput(hashtags);
  const copy: PostCopy = {
    title: title.trim().slice(0, YT_TITLE_MAX),
    description: description.trim(),
    caption: caption.trim(),
    hashtags: tags,
  };
  const scheduling = allowSchedule && isYouTube && mode === 'later';
  const scheduledAt = scheduling ? localToIso(whenLocal) : null;
  const scheduleInvalid =
    scheduling && (!scheduledAt || new Date(scheduledAt).getTime() < Date.now() + 60_000);
  const canSubmit =
    (isYouTube ? title.trim().length > 0 : caption.trim().length > 0) &&
    !scheduleInvalid;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        className="absolute inset-0 bg-black/60"
        aria-label="Close"
        onClick={onClose}
      />
      <div
        className={cn(
          'relative z-10 flex max-h-[92vh] w-full max-w-lg flex-col gap-4 overflow-y-auto',
          'border border-[var(--bd-border)] bg-[var(--bd-surface)] p-5 shadow-2xl sm:rounded-sm'
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold text-[var(--bd-text)]">
              {isYouTube ? 'Post to YouTube Shorts' : 'Post to TikTok'}
            </h2>
            {accountName ? (
              <p className="text-[11px] text-[var(--bd-text-faint)]">
                {accountName}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm p-1 text-[var(--bd-text-faint)] hover:text-[var(--bd-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {hook ? (
          <div className="rounded-sm border border-[var(--bd-border)] bg-[var(--bd-bg)] px-3 py-2">
            <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--bd-text-faint)]">
              On-video hook (not used as the title)
            </p>
            <p className="mt-0.5 text-xs text-[var(--bd-text-muted)]">{hook}</p>
          </div>
        ) : null}

        <Button
          variant="secondary"
          size="sm"
          className="w-fit gap-2"
          disabled={generating || busy}
          onClick={() => void generate()}
        >
          {generating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          {generating ? 'Generating…' : 'Regenerate with AI'}
        </Button>

        {isYouTube ? (
          <>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-[var(--bd-text-muted)]">
                  Title
                </label>
                <span
                  className={cn(
                    'text-[11px]',
                    title.length > YT_TITLE_MAX
                      ? 'text-[var(--bd-danger)]'
                      : 'text-[var(--bd-text-faint)]'
                  )}
                >
                  {title.length}/{YT_TITLE_MAX} · #Shorts added automatically
                </span>
              </div>
              <input
                value={title}
                onChange={(e) => setTitleValue(e.target.value)}
                className={fieldClass}
                placeholder="Searchable title for this short…"
                disabled={generating}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--bd-text-muted)]">
                Description
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
                className={fieldClass}
                placeholder="What's happening in this clip…"
                disabled={generating}
              />
            </div>
          </>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[var(--bd-text-muted)]">
                Caption
              </label>
              <span
                className={cn(
                  'text-[11px]',
                  caption.length > TIKTOK_CAPTION_MAX
                    ? 'text-[var(--bd-danger)]'
                    : 'text-[var(--bd-text-faint)]'
                )}
              >
                {caption.length}/{TIKTOK_CAPTION_MAX}
              </span>
            </div>
            <textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              rows={3}
              className={fieldClass}
              placeholder="Caption for TikTok…"
              disabled={generating}
            />
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--bd-text-muted)]">
            Hashtags
          </label>
          <input
            value={hashtags}
            onChange={(e) => setHashtags(e.target.value)}
            className={fieldClass}
            placeholder="#djset #clubbing #techno"
            disabled={generating}
          />
          <p className="text-[11px] text-[var(--bd-text-faint)]">
            {tags.length} tags
            {isYouTube
              ? ' · first 5 post, first 3 show above the title'
              : ' · first 6 post'}
          </p>
        </div>

        <div className="space-y-1.5">
          <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--bd-text-faint)]">
            Preview · exactly what gets posted
          </p>
          <PostPreview
            platform={platform}
            copy={copy}
            loading={generating}
            className="border-[var(--bd-accent-border)]"
          />
          {!isYouTube && !generating && (
            <p className="text-[11px] text-[var(--bd-text-faint)]">
              Posts as private until TikTok approves Content Posting.
            </p>
          )}
        </div>

        {allowSchedule && isYouTube ? (
          <div className="space-y-2">
            <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--bd-text-faint)]">
              When
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['now', 'Post now'],
                  ['later', 'Schedule'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  disabled={busy}
                  onClick={() => setMode(id)}
                  className={cn(
                    'rounded-sm border px-2.5 py-1.5 text-xs font-medium transition',
                    mode === id
                      ? 'border-[var(--bd-accent)] bg-[var(--bd-accent)]/15 text-[var(--bd-accent)]'
                      : 'border-[var(--bd-border)] text-[var(--bd-text-muted)] hover:border-[var(--bd-text-faint)] hover:text-[var(--bd-text)]'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            {mode === 'later' ? (
              <div className="space-y-1">
                <input
                  type="datetime-local"
                  value={whenLocal}
                  min={nowLocalMin()}
                  onChange={(e) => setWhenLocal(e.target.value)}
                  className={fieldClass}
                  disabled={busy}
                />
                <p
                  className={cn(
                    'text-[11px]',
                    scheduleInvalid
                      ? 'text-[var(--bd-danger)]'
                      : 'text-[var(--bd-text-faint)]'
                  )}
                >
                  {scheduleInvalid
                    ? 'Pick a time at least a minute from now.'
                    : `Uploads now as private; YouTube publishes it at ${new Date(whenLocal).toLocaleString()} (your time zone).`}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}

        {note ? (
          <p className="text-[11px] text-[var(--bd-warning)]">{note}</p>
        ) : null}
        {error ? (
          <p className="text-[11px] text-[var(--bd-danger)]">{error}</p>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={!canSubmit || generating || busy}
            onClick={() => void onConfirm(copy, scheduledAt)}
          >
            {busy
              ? scheduling
                ? 'Scheduling…'
                : 'Posting…'
              : scheduling
                ? 'Schedule post'
                : isYouTube
                  ? 'Post to YouTube'
                  : 'Post to TikTok'}
          </Button>
        </div>
      </div>
    </div>
  );
}
