'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Download, Loader2, Trash2, Upload } from 'lucide-react';
import type { DiscoveryCandidate } from '@/types';
import { useAuth } from '@/lib/auth';
import { authHeaders } from '@/lib/authHeaders';
import { canUseYoutubeImport } from '@/lib/internalAccess';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { ScheduledPosts } from '@/components/library/ScheduledPosts';
import { PostCopyDialog } from '@/components/publish/PostCopyDialog';
import type { PostCopy, PostPlatform } from '@/components/publish/postCopy';

type VariantOption = {
  key: string;
  name: string;
  template_id?: string | null;
  url?: string;
};

type QueueItem = {
  id: string;
  clipId: string | null;
  title: string;
  status: 'ready' | 'processing' | 'failed';
  candidate: DiscoveryCandidate;
  error?: string | null;
};

function clipDownloadHref(clipId: string, variant: string) {
  return `/api/clips/${encodeURIComponent(clipId)}/download?variant=${encodeURIComponent(variant)}`;
}

function clipPlayHref(clipId: string, variant: string) {
  return `${clipDownloadHref(clipId, variant)}&inline=1`;
}

function variantsForClip(c: DiscoveryCandidate): VariantOption[] {
  if (c.variant_list && c.variant_list.length > 0) {
    return c.variant_list;
  }
  const fallback: VariantOption[] = [];
  if (c.variants?.intro || c.download_urls?.intro) {
    fallback.push({ key: 'intro', name: 'Intro' });
  }
  if (c.variants?.header || c.download_urls?.header) {
    fallback.push({ key: 'header', name: 'Hook' });
  }
  return fallback;
}

function shortTitle(c: DiscoveryCandidate): string {
  const text = (c.caption || c.title || 'Untitled clip').trim();
  return text.length > 72 ? `${text.slice(0, 69)}…` : text;
}

function isReadyClip(c: DiscoveryCandidate): boolean {
  return c.status === 'queued' && Boolean(c.clip_id) && variantsForClip(c).length > 0;
}

function isProcessingClip(c: DiscoveryCandidate): boolean {
  return c.status === 'approved' || c.status === 'rendering';
}

function isFailedClip(c: DiscoveryCandidate): boolean {
  if (c.status !== 'failed') return false;
  const err = (c.error_message || '').toLowerCase();
  // Discover auto-preview failures stay off Library — those were never exported.
  if (
    err.includes("couldn't download a preview") ||
    err.includes('while scanning the set')
  ) {
    return false;
  }
  return Boolean(err.trim());
}

export function ClipsLibrary() {
  const auth = useAuth();
  const showInternal = canUseYoutubeImport(auth.user?.email);
  const [ready, setReady] = useState<DiscoveryCandidate[]>([]);
  const [processing, setProcessing] = useState<DiscoveryCandidate[]>([]);
  const [failed, setFailed] = useState<DiscoveryCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewVariant, setPreviewVariant] = useState<string>('intro');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [tiktokConnected, setTiktokConnected] = useState(false);
  const [tiktokName, setTiktokName] = useState<string | null>(null);
  const [youtubeConnected, setYoutubeConnected] = useState(false);
  const [youtubeName, setYoutubeName] = useState<string | null>(null);
  const [publishing, setPublishing] = useState<'tiktok' | 'youtube' | null>(
    null
  );
  const [publishNote, setPublishNote] = useState<string | null>(null);
  const [publishUrl, setPublishUrl] = useState<string | null>(null);
  const [postDialog, setPostDialog] = useState<PostPlatform | null>(null);
  const [scheduleRefresh, setScheduleRefresh] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);

  const loadConnections = useCallback(async () => {
    try {
      const res = await fetch('/api/creator-connections', {
        cache: 'no-store',
        headers: await authHeaders(),
      });
      const data = await res.json();
      const tiktok = (data.connections || {}).tiktok || {};
      const youtube = (data.connections || {}).youtube || {};
      setTiktokConnected(Boolean(tiktok.connected));
      setTiktokName(
        typeof tiktok.display_name === 'string' ? tiktok.display_name : null
      );
      setYoutubeConnected(Boolean(youtube.connected));
      setYoutubeName(
        typeof youtube.display_name === 'string' ? youtube.display_name : null
      );
    } catch {
      setTiktokConnected(false);
      setTiktokName(null);
      setYoutubeConnected(false);
      setYoutubeName(null);
    }
  }, []);

  const load = useCallback(async (opts?: { quiet?: boolean }) => {
    if (!showInternal) {
      setReady([]);
      setProcessing([]);
      setFailed([]);
      setLoading(false);
      setError(null);
      return;
    }
    if (!opts?.quiet) setLoading(true);
    try {
      const res = await fetch('/api/review/candidates', {
        cache: 'no-store',
        headers: await authHeaders(),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || data.detail || 'Failed to load clips');
      }
      const rows = (data.ready || []) as DiscoveryCandidate[];
      // Library = exports you started (ready / still rendering / failed). Skip Discover
      // preview failures — those moments were never approved or downloaded.
      const nextReady = rows.filter(isReadyClip);
      const nextProcessing = rows.filter(isProcessingClip);
      const nextFailed = rows.filter(isFailedClip);

      setReady(nextReady);
      setProcessing(nextProcessing);
      setFailed(nextFailed);
      // Quiet polls should not wipe a publish / action error the user is reading.
      if (!opts?.quiet) setError(null);
      setPreviewId((prev) => {
        if (prev && nextReady.some((c) => c.clip_id === prev)) return prev;
        return nextReady[0]?.clip_id ?? null;
      });
      void loadConnections();
    } catch (err: unknown) {
      if (!opts?.quiet) {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (!opts?.quiet) setLoading(false);
    }
  }, [showInternal, loadConnections]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadConnections();
  }, [loadConnections, auth.user?.id]);

  useEffect(() => {
    const hasWork = processing.length > 0;
    const t = setInterval(
      () => {
        void load({ quiet: true });
      },
      hasWork ? 3000 : 12000
    );
    return () => clearInterval(t);
  }, [load, processing.length]);

  const previewClip = ready.find((c) => c.clip_id === previewId) || ready[0] || null;
  const activeClipId = previewClip?.clip_id || null;
  const activeVariants = useMemo(
    () => (previewClip ? variantsForClip(previewClip) : []),
    [previewClip]
  );
  const activeVariant =
    activeVariants.find((v) => v.key === previewVariant) ||
    activeVariants[0] ||
    null;

  useEffect(() => {
    if (activeVariants.length === 0) return;
    if (!activeVariants.some((v) => v.key === previewVariant)) {
      setPreviewVariant(activeVariants[0].key);
    }
  }, [activeVariants, previewVariant]);

  const queueItems = useMemo<QueueItem[]>(() => {
    const readyItems: QueueItem[] = ready.map((c) => ({
      id: c.id,
      clipId: String(c.clip_id || ''),
      title: shortTitle(c),
      status: 'ready' as const,
      candidate: c,
    }));
    const processingItems: QueueItem[] = processing.map((c) => ({
      id: c.id,
      clipId: c.clip_id ? String(c.clip_id) : null,
      title: shortTitle(c),
      status: 'processing' as const,
      candidate: c,
    }));
    const failedItems: QueueItem[] = failed.map((c) => ({
      id: c.id,
      clipId: c.clip_id ? String(c.clip_id) : null,
      title: shortTitle(c),
      status: 'failed' as const,
      candidate: c,
      error: (c.error_message || '').trim() || 'Export failed',
    }));
    return [...readyItems, ...processingItems, ...failedItems];
  }, [ready, processing, failed]);

  const selectableReady = useMemo(
    () => queueItems.filter((q) => q.status === 'ready' && q.clipId),
    [queueItems]
  );

  const selectClip = useCallback(
    (clipId: string) => {
      const hit = ready.find((c) => c.clip_id === clipId);
      if (!hit) return;
      setPreviewId(clipId);
      const first = variantsForClip(hit)[0];
      if (first) setPreviewVariant(first.key);
      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (!video) return;
        video.currentTime = 0;
        void video.play().catch(() => undefined);
      });
    },
    [ready]
  );

  const activeVariantKey = activeVariant?.key || 'intro';

  const openPostDialog = useCallback(
    (platform: PostPlatform) => {
      if (!activeClipId || !previewClip) return;
      if (platform === 'tiktok' && !tiktokConnected) {
        setPublishNote('Connect TikTok in Settings first.');
        return;
      }
      if (platform === 'youtube' && !youtubeConnected) {
        setPublishNote('Connect YouTube in Settings first.');
        return;
      }
      setPublishNote(null);
      setPublishUrl(null);
      setError(null);
      setPostDialog(platform);
    },
    [activeClipId, previewClip, tiktokConnected, youtubeConnected]
  );

  const postComments = useMemo(
    () =>
      (previewClip?.source_comments || [])
        .map((c) => String(c?.text || '').trim())
        .filter(Boolean)
        .slice(0, 5),
    [previewClip]
  );

  const confirmPost = useCallback(
    async (
      platform: PostPlatform,
      copy: PostCopy,
      scheduledAt: string | null
    ) => {
      if (!activeClipId) return;
      setPublishing(platform);
      setPublishNote(null);
      setPublishUrl(null);
      setError(null);
      try {
        if (scheduledAt && platform === 'youtube') {
          const res = await fetch('/api/schedule', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(await authHeaders()),
            },
            body: JSON.stringify({
              platform,
              clip_id: activeClipId,
              variant: activeVariantKey,
              scheduled_at: scheduledAt,
              title: copy.title,
              description: copy.description,
              hashtags: copy.hashtags,
              label: previewClip ? shortTitle(previewClip) : '',
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || data.success === false) {
            throw new Error(data.error || data.detail || 'Could not schedule post');
          }
          setPostDialog(null);
          setScheduleRefresh((n) => n + 1);
          setPublishNote(
            `Uploaded — YouTube will publish it ${new Date(scheduledAt).toLocaleString()}.`
          );
          return;
        }
        const common = {
          clip_id: activeClipId,
          variant: activeVariantKey,
          hashtags: copy.hashtags,
        };
        const res = await fetch(
          platform === 'youtube' ? '/api/youtube/publish' : '/api/tiktok/publish',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(await authHeaders()),
            },
            body: JSON.stringify(
              platform === 'youtube'
                ? {
                    ...common,
                    title: copy.title,
                    description: copy.description,
                    privacy: 'public',
                  }
                : { ...common, caption: copy.caption, privacy: 'private' }
            ),
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) {
          throw new Error(
            data.error ||
              data.detail ||
              (platform === 'youtube'
                ? 'YouTube publish failed'
                : 'TikTok publish failed')
          );
        }
        setPostDialog(null);
        if (platform === 'youtube') {
          const url = typeof data.url === 'string' ? data.url : '';
          setPublishUrl(url || null);
          setPublishNote(
            url
              ? 'Posted to YouTube:'
              : `Posted to YouTube (${data.privacy_status || 'ok'}).`
          );
        } else {
          const privacy = data.privacy_level || 'SELF_ONLY';
          setPublishNote(
            data.note ||
              `Posted to TikTok (${privacy}). publish_id: ${data.publish_id || 'ok'}`
          );
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setPublishing(null);
      }
    },
    [activeClipId, activeVariantKey, previewClip]
  );

  const deleteExport = useCallback(
    async (candidateId: string, title: string) => {
      const ok = window.confirm(
        `Are you sure you want to delete “${title}”?\n\nThis removes it from Library and deletes the rendered files.`
      );
      if (!ok) return;
      setDeletingId(candidateId);
      setError(null);
      try {
        const res = await fetch(
          `/api/review/${encodeURIComponent(candidateId)}/library`,
          {
            method: 'DELETE',
            headers: await authHeaders(),
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) {
          throw new Error(data.error || data.detail || 'Delete failed');
        }
        await load({ quiet: true });
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setDeletingId(null);
      }
    },
    [load]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      if (selectableReady.length === 0) return;
      e.preventDefault();
      const idx = Math.max(
        0,
        selectableReady.findIndex((q) => q.clipId === activeClipId)
      );
      const nextIdx =
        e.key === 'ArrowDown'
          ? Math.min(selectableReady.length - 1, idx + 1)
          : Math.max(0, idx - 1);
      const next = selectableReady[nextIdx];
      if (next?.clipId) selectClip(next.clipId);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeClipId, selectableReady, selectClip]);

  const downloadHref =
    activeClipId && activeVariant
      ? clipDownloadHref(activeClipId, activeVariant.key)
      : null;
  const playHref =
    activeClipId && activeVariant
      ? clipPlayHref(activeClipId, activeVariant.key)
      : null;

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-4 px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-2 space-y-1.5 sm:mb-4">
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[var(--bd-text)] sm:text-3xl">
          Library
        </h1>
        <p className="max-w-md text-sm text-[var(--bd-text-muted)]">
          Finished short-form exports ready to download and post.
        </p>
      </div>

      {error && (
        <div className="rounded-sm border border-[var(--bd-danger)]/30 bg-[var(--bd-danger-dim)] px-3 py-2 text-xs text-[var(--bd-danger)]">
          {error}
        </div>
      )}

      {loading && queueItems.length === 0 ? (
        <div className="flex h-[28rem] items-center justify-center gap-2 border border-[var(--bd-border)] bg-[var(--bd-surface)] text-sm text-[var(--bd-text-faint)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading library…
        </div>
      ) : queueItems.length === 0 ? (
        <div className="flex h-[28rem] flex-col items-center justify-center gap-3 border border-dashed border-[var(--bd-border)] bg-[var(--bd-surface)] px-6 text-center">
          <p className="font-[family-name:var(--font-display)] text-lg font-medium text-[var(--bd-text)]">
            No clips yet
          </p>
          <p className="max-w-sm text-sm text-[var(--bd-text-muted)]">
            {showInternal
              ? 'Export from the editor, or process moments from Discover — they’ll appear here.'
              : 'Exported clips from your projects will show up here.'}
          </p>
          <div className="mt-1 flex flex-wrap justify-center gap-3">
            <Link
              href="/projects"
              className="text-sm text-[var(--bd-accent)] underline-offset-4 hover:underline"
            >
              Open Projects
            </Link>
            {showInternal && (
              <Link
                href="/discover"
                className="text-sm text-[var(--bd-text-muted)] underline-offset-4 hover:underline"
              >
                Discover
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className="grid flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,22rem)] lg:min-h-[36rem]">
          <section className="flex min-h-0 flex-col overflow-hidden rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)]">
            <div className="relative flex min-h-[22rem] flex-1 items-center justify-center bg-[var(--bd-bg)] p-4 sm:p-6">
              {playHref ? (
                <div className="relative mx-auto aspect-[9/16] h-[min(68vh,38rem)] max-w-full overflow-hidden rounded-sm bg-black">
                  <video
                    ref={videoRef}
                    key={`${activeClipId}-${activeVariant?.key || 'none'}`}
                    src={playHref}
                    className="h-full w-full bg-black object-contain"
                    controls
                    playsInline
                    autoPlay
                    loop
                    preload="metadata"
                    aria-label="Finished clip preview"
                  />
                </div>
              ) : (
                <div className="flex aspect-[9/16] h-[min(68vh,38rem)] max-w-full items-center justify-center rounded-sm bg-black text-sm text-[var(--bd-text-faint)]">
                  {previewClip
                    ? 'No rendered file for this template'
                    : 'Select a clip'}
                </div>
              )}
            </div>

            <div className="space-y-4 border-t border-[var(--bd-border)] p-4 sm:p-5">
              {activeVariants.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--bd-text-faint)]">
                    Templates
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {activeVariants.map((v) => {
                      const selected = v.key === activeVariant?.key;
                      return (
                        <button
                          key={v.key}
                          type="button"
                          onClick={() => {
                            setPreviewVariant(v.key);
                            requestAnimationFrame(() => {
                              const video = videoRef.current;
                              if (!video) return;
                              video.currentTime = 0;
                              void video.play().catch(() => undefined);
                            });
                          }}
                          className={cn(
                            'rounded-sm border px-2.5 py-1.5 text-xs font-medium transition',
                            selected
                              ? 'border-[var(--bd-accent)] bg-[var(--bd-accent)]/15 text-[var(--bd-accent)]'
                              : 'border-[var(--bd-border)] text-[var(--bd-text-muted)] hover:border-[var(--bd-text-faint)] hover:text-[var(--bd-text)]'
                          )}
                        >
                          {v.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div
                className={cn(
                  'flex flex-wrap items-center gap-2',
                  // Separate Download / Post from the template picker above.
                  activeVariants.length > 0 &&
                    'mt-2 border-t border-[var(--bd-border-subtle)] pt-5'
                )}
              >
                {downloadHref ? (
                  <a
                    href={downloadHref}
                    className={cn(
                      'inline-flex w-full sm:w-auto items-center justify-center gap-2',
                      'h-9 rounded-sm bg-[var(--bd-accent)] px-4 text-sm font-medium text-[var(--bd-bg)]',
                      'transition hover:brightness-110'
                    )}
                  >
                    <Download className="h-4 w-4" />
                    Download
                    {activeVariant?.name ? ` · ${activeVariant.name}` : ' Clip'}
                  </a>
                ) : (
                  <Button variant="secondary" disabled className="w-full sm:w-auto">
                    <Download className="h-4 w-4" />
                    Download Clip
                  </Button>
                )}
                {previewClip && activeClipId && (
                  <>
                    {tiktokConnected ? (
                      <Button
                        variant="secondary"
                        className="w-full sm:w-auto gap-2"
                        disabled={publishing !== null || !downloadHref}
                        title={`Post to TikTok${tiktokName ? ` (${tiktokName})` : ''}`}
                        onClick={() => openPostDialog('tiktok')}
                      >
                        {publishing === 'tiktok' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Upload className="h-4 w-4" />
                        )}
                        {publishing === 'tiktok' ? 'Posting…' : 'Post to TikTok'}
                      </Button>
                    ) : (
                      <Link
                        href="/settings"
                        className={cn(
                          'inline-flex w-full sm:w-auto items-center justify-center gap-2',
                          'h-9 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)]',
                          'px-4 text-sm font-medium text-[var(--bd-text)]',
                          'transition hover:border-[var(--bd-accent)] hover:text-[var(--bd-accent)]'
                        )}
                        title="Connect TikTok in Settings first"
                      >
                        <Upload className="h-4 w-4" />
                        Connect TikTok
                      </Link>
                    )}
                    {youtubeConnected ? (
                      <Button
                        variant="secondary"
                        className="w-full sm:w-auto gap-2"
                        disabled={publishing !== null || !downloadHref}
                        title={`Post to YouTube${youtubeName ? ` (${youtubeName})` : ''}`}
                        onClick={() => openPostDialog('youtube')}
                      >
                        {publishing === 'youtube' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Upload className="h-4 w-4" />
                        )}
                        {publishing === 'youtube'
                          ? 'Posting…'
                          : 'Post to YouTube'}
                      </Button>
                    ) : (
                      <Link
                        href="/settings"
                        className={cn(
                          'inline-flex w-full sm:w-auto items-center justify-center gap-2',
                          'h-9 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)]',
                          'px-4 text-sm font-medium text-[var(--bd-text)]',
                          'transition hover:border-[var(--bd-accent)] hover:text-[var(--bd-accent)]'
                        )}
                        title="Connect YouTube in Settings first"
                      >
                        <Upload className="h-4 w-4" />
                        Connect YouTube
                      </Link>
                    )}
                  </>
                )}
                {previewClip && (
                  <Button
                    variant="danger"
                    className="w-full sm:w-auto"
                    disabled={deletingId === previewClip.id}
                    onClick={() =>
                      void deleteExport(previewClip.id, shortTitle(previewClip))
                    }
                  >
                    {deletingId === previewClip.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                    Delete
                  </Button>
                )}
              </div>
              {publishNote && (
                <p className="text-[11px] text-[var(--bd-accent)]">
                  {publishNote}
                  {publishUrl && (
                    <>
                      {' '}
                      <a
                        href={publishUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="break-all underline underline-offset-4 hover:brightness-125"
                      >
                        {publishUrl}
                      </a>
                    </>
                  )}
                </p>
              )}
            </div>
          </section>

          <aside className="flex max-h-[40rem] min-h-0 flex-col overflow-hidden rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] lg:max-h-none">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--bd-border)] px-4 py-3">
              <h2 className="text-sm font-medium text-[var(--bd-text)]">
                Exports
              </h2>
              <span className="text-[11px] text-[var(--bd-text-faint)]">
                {queueItems.length}
              </span>
            </div>
            <ul className="flex-1 divide-y divide-[var(--bd-border-subtle)] overflow-y-auto">
              {queueItems.map((item) => {
                const selected =
                  item.status === 'ready' &&
                  Boolean(item.clipId) &&
                  item.clipId === activeClipId;
                const canSelect =
                  item.status === 'ready' && Boolean(item.clipId);
                  const canDelete =
                    item.status === 'ready' || item.status === 'failed';
                  const busy = deletingId === item.id;
                return (
                  <li key={item.id} className="flex items-stretch">
                    <button
                      type="button"
                      disabled={!canSelect}
                      onClick={() => {
                        if (item.clipId) selectClip(item.clipId);
                      }}
                      className={cn(
                        'min-w-0 flex-1 px-3 py-3 text-left transition disabled:cursor-default',
                        selected
                          ? 'bg-[var(--bd-accent-dim)]'
                          : canSelect
                            ? 'hover:bg-[var(--bd-surface-2)]'
                            : 'opacity-80'
                      )}
                    >
                      <span className="block min-w-0">
                        <span className="flex items-center gap-2">
                          {item.status === 'processing' && (
                            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--bd-warning)]" />
                          )}
                          <span className="truncate text-sm font-medium text-[var(--bd-text)]">
                            {item.title}
                          </span>
                          {item.status === 'failed' && (
                            <span className="shrink-0 text-[10px] uppercase tracking-wide text-[var(--bd-danger)]">
                              Failed
                            </span>
                          )}
                        </span>
                        {item.status === 'failed' && item.error ? (
                          <span className="mt-1 block line-clamp-2 text-[11px] text-[var(--bd-text-faint)]">
                            {item.error}
                          </span>
                        ) : null}
                      </span>
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        title="Delete from library"
                        disabled={busy}
                        onClick={(e) => {
                          e.stopPropagation();
                          void deleteExport(item.id, item.title);
                        }}
                        className={cn(
                          'shrink-0 px-3 text-[var(--bd-text-faint)] transition',
                          'hover:bg-[var(--bd-danger-dim)] hover:text-[var(--bd-danger)]',
                          'disabled:opacity-50',
                          selected && 'bg-[var(--bd-accent-dim)]'
                        )}
                      >
                        {busy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </aside>
        </div>
      )}

      {postDialog && (
        <PostCopyDialog
          open
          platform={postDialog}
          accountName={
            postDialog === 'youtube'
              ? youtubeName
              : tiktokName
                ? `@${tiktokName}`
                : null
          }
          hook={(previewClip?.caption || '').trim()}
          setTitle={(previewClip?.title || '').trim()}
          comments={postComments}
          busy={publishing === postDialog}
          error={error}
          onClose={() => {
            if (publishing) return;
            setPostDialog(null);
          }}
          allowSchedule={postDialog === 'youtube'}
          onConfirm={(copy, scheduledAt) =>
            confirmPost(postDialog, copy, scheduledAt)
          }
        />
      )}

      <ScheduledPosts refreshKey={scheduleRefresh} />
    </div>
  );
}
