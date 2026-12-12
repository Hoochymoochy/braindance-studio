'use client';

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

export const YT_TITLE_MAX = 90; // leaves room for the auto-added " #Shorts"
export const TIKTOK_CAPTION_MAX = 150;

// Keep in sync with backend publish_copy.py (limits) + youtube_publish.py.
const YT_HASHTAG_LIMIT = 5;
const TIKTOK_HASHTAG_LIMIT = 6;

export function parseHashtagInput(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\s,]+/)) {
    const tag = part
      .replace(/^#+/, '')
      .replace(/[^0-9A-Za-z_]/g, '')
      .toLowerCase();
    if (tag.length >= 2 && !seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
    }
  }
  return out;
}

export function formatHashtags(tags: string[]): string {
  return tags.map((t) => `#${t}`).join(' ');
}

/** Mirrors backend append_hashtags: skips tags already in the text, caps total. */
function withHashtags(
  text: string,
  tags: string[],
  limit: number,
  block: boolean
): { text: string; dropped: string[] } {
  const base = text.trim();
  const present = new Set(
    Array.from(base.matchAll(/#([0-9A-Za-z_]+)/g)).map((m) =>
      m[1].toLowerCase()
    )
  );
  const fresh = tags.filter((t) => !present.has(t));
  const room = Math.max(0, limit - present.size);
  const used = fresh.slice(0, room);
  const dropped = fresh.slice(room);
  if (used.length === 0) return { text: base, dropped };
  const line = formatHashtags(used);
  return {
    text: block ? `${base}\n\n${line}`.trim() : `${base} ${line}`.trim(),
    dropped,
  };
}

export function buildPreview(
  platform: PostPlatform,
  copy: PostCopy
): { title?: string; body: string; dropped: string[] } {
  if (platform === 'tiktok') {
    const out = withHashtags(
      copy.caption,
      copy.hashtags,
      TIKTOK_HASHTAG_LIMIT,
      false
    );
    return { body: out.text, dropped: out.dropped };
  }
  const clean = copy.title.trim().slice(0, YT_TITLE_MAX) || 'Braindance clip';
  const suffix = ' #Shorts';
  const title = /#shorts/i.test(clean)
    ? clean.slice(0, 100)
    : `${clean.slice(0, 100 - suffix.length).trimEnd()}${suffix}`;
  const desc = withHashtags(
    copy.description,
    copy.hashtags,
    YT_HASHTAG_LIMIT,
    true
  );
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

/** Read-only card showing exactly what will be posted to one platform. */
export function PostPreview({
  platform,
  copy,
  loading,
  className,
}: {
  platform: PostPlatform;
  copy: PostCopy | null;
  loading?: boolean;
  className?: string;
}) {
  const isYouTube = platform === 'youtube';
  const preview = copy ? buildPreview(platform, copy) : null;

  return (
    <div
      className={cn(
        'space-y-2 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-bg)] p-3',
        className
      )}
    >
      <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--bd-text-faint)]">
        {isYouTube ? 'YouTube Shorts' : 'TikTok'}
      </p>
      {loading || !preview ? (
        <p className="text-xs text-[var(--bd-text-faint)]">
          {loading ? 'Writing copy…' : 'No copy yet.'}
        </p>
      ) : (
        <>
          {preview.title !== undefined && (
            <p className="text-sm font-semibold leading-snug text-[var(--bd-text)]">
              {renderWithTags(preview.title)}
            </p>
          )}
          <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--bd-text-muted)]">
            {preview.body ? (
              renderWithTags(preview.body)
            ) : (
              <span className="text-[var(--bd-text-faint)]">(empty)</span>
            )}
          </p>
          {preview.dropped.length > 0 && (
            <p className="text-[11px] text-[var(--bd-warning)]">
              Over the limit — not posted: {formatHashtags(preview.dropped)}
            </p>
          )}
        </>
      )}
    </div>
  );
}
