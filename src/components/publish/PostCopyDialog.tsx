'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { authHeaders } from '@/lib/authHeaders';
import { cn } from '@/lib/cn';

export type PostPlatform = 'youtube' | 'tiktok';

export type PostCopy = {
  /** YouTube title (without the auto-added #Shorts). */
  title: string;
  /** YouTube description body (hashtags are added separately). */
  description: string;
  /** TikTok caption (hashtags are added separately). */
  caption: string;
  /** Tags without the leading #. */
  hashtags: string[];
};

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
  onConfirm: (copy: PostCopy) => void | Promise<void>;
};

const YT_TITLE_MAX = 90; // leaves room for the auto-added " #Shorts"
const TIKTOK_CAPTION_MAX = 150;

export function parseHashtagInput(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\s,]+/)) {
    const tag = part.replace(/^#+/, '').replace(/[^0-9A-Za-z_]/g, '').toLowerCase();
    if (tag.length >= 2 && !seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
    }
  }
  return out;
}

function formatHashtags(tags: string[]): string {
  return tags.map((t) => `#${t}`).join(' ');
}

// Keep in sync with backend publish_copy.py (limits) + youtube_publish.py.
const YT_HASHTAG_LIMIT = 5;
const TIKTOK_HASHTAG_LIMIT = 6;

/** Mirrors backend append_hashtags: skips tags already in the text, caps total. */
function withHashtags(
  text: string,
  tags: string[],
  limit: number,
  block: boolean
): { text: string; used: string[]; dropped: string[] } {
  const base = text.trim();
  const present = new Set(
    Array.from(base.matchAll(/#([0-9A-Za-z_]+)/g)).map((m) => m[1].toLowerCase())
  );
  const fresh = tags.filter((t) => !present.has(t));
  const room = Math.max(0, limit - present.size);
  const used = fresh.slice(0, room);
  const dropped = fresh.slice(room);
  if (used.length === 0) return { text: base, used, dropped };
  const line = formatHashtags(used);
  return {
    text: block ? `${base}\n\n${line}`.trim() : `${base} ${line}`.trim(),
    used,
    dropped,
  };
}

function buildPreview(
  platform: PostPlatform,
  copy: { title: string; description: string; caption: string },
  tags: string[]
): { title?: string; body: string; dropped: string[] } {
  if (platform === 'tiktok') {
    const out = withHashtags(copy.caption, tags, TIKTOK_HASHTAG_LIMIT, false);
    return { body: out.text, dropped: out.dropped };
  }
  const clean = copy.title.trim().slice(0, YT_TITLE_MAX) || 'Braindance clip';
  const suffix = ' #Shorts';
  const title = /#shorts/i.test(clean)
    ? clean.slice(0, 100)
    : `${clean.slice(0, 100 - suffix.length).trimEnd()}${suffix}`;
  const desc = withHashtags(copy.description, tags, YT_HASHTAG_LIMIT, true);
  const body = /#shorts/i.test(desc.text)
    ? desc.text
    : desc.text
      ? `${desc.text}\n#Shorts`
      : '#Shorts';
  return { title, body, dropped: desc.dropped };
}

function renderWithTags(text: string) {
  return text.split(/(#[0-9A-Za-z_]+)/g).map((part, i) =>
    part.startsWith('#') ? (
      <span key={i} className="text-[var(--bd-accent)]">
        {part}
      </span>
    ) : (
      <span key={i}>{part}</span>
    )
  );
}

const fieldClass = cn(
  'w-full rounded-sm border border-[var(--bd-border)] bg-[var(--bd-bg)] px-3 py-2',
  'text-sm text-[var(--bd-text)] placeholder:text-[var(--bd-text-faint)]',
  'focus:border-[var(--bd-accent-border)] focus:outline-none focus:ring-1 focus:ring-[var(--bd-accent)]/40'
);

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
  onConfirm,
}: Props) {
  const [title, setTitleValue] = useState('');
  const [description, setDescription] = useState('');
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [generating, setGenerating] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const requestRef = useRef(0);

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
        setNote(
          'AI is offline — filled from a template. Edit anything below.'
        );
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
    setTitleValue('');
    setDescription('');
    setCaption('');
    setHashtags('');
    void generate();
    return () => {
      requestRef.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, platform, hook, setTitle]);

  if (!open) return null;

  const isYouTube = platform === 'youtube';
  const tags = parseHashtagInput(hashtags);
  const preview = buildPreview(platform, { title, description, caption }, tags);
  const canSubmit = isYouTube
    ? title.trim().length > 0
    : caption.trim().length > 0;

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
              ? ' · first 3 show above the title on YouTube'
              : ' · 4–6 works best on TikTok'}
          </p>
        </div>

        <div className="space-y-1.5">
          <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--bd-text-faint)]">
            Preview · exactly what gets posted
          </p>
          <div className="space-y-2 rounded-sm border border-[var(--bd-accent-border)] bg-[var(--bd-bg)] p-3">
            {generating ? (
              <p className="flex items-center gap-2 text-xs text-[var(--bd-text-faint)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Writing copy…
              </p>
            ) : (
              <>
                {preview.title !== undefined && (
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-[var(--bd-text-faint)]">
                      Title
                    </p>
                    <p className="text-sm font-semibold leading-snug text-[var(--bd-text)]">
                      {renderWithTags(preview.title)}
                    </p>
                  </div>
                )}
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[var(--bd-text-faint)]">
                    {isYouTube ? 'Description' : 'Caption'}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--bd-text-muted)]">
                    {preview.body ? (
                      renderWithTags(preview.body)
                    ) : (
                      <span className="text-[var(--bd-text-faint)]">
                        (empty)
                      </span>
                    )}
                  </p>
                </div>
                {preview.dropped.length > 0 && (
                  <p className="text-[11px] text-[var(--bd-warning)]">
                    Over the limit — not posted:{' '}
                    {formatHashtags(preview.dropped)}
                  </p>
                )}
                {!isYouTube && (
                  <p className="text-[11px] text-[var(--bd-text-faint)]">
                    Posts as private until TikTok approves Content Posting.
                  </p>
                )}
              </>
            )}
          </div>
        </div>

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
            onClick={() =>
              void onConfirm({
                title: title.trim().slice(0, YT_TITLE_MAX),
                description: description.trim(),
                caption: caption.trim(),
                hashtags: tags,
              })
            }
          >
            {busy ? 'Posting…' : isYouTube ? 'Post to YouTube' : 'Post to TikTok'}
          </Button>
        </div>
      </div>
    </div>
  );
}
