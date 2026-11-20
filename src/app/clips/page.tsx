'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Loader2,
} from 'lucide-react';
import type { DiscoveryCandidate } from '@/types';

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

function isRecentFailedClip(c: DiscoveryCandidate): boolean {
  if (c.status !== 'failed' || !c.error_message) return false;
  const updated = Date.parse(String(c.updated_at || ''));
  if (!Number.isFinite(updated)) return false;
  return Date.now() - updated < 24 * 60 * 60 * 1000;
}

export default function ClipsPage() {
  const [ready, setReady] = useState<DiscoveryCandidate[]>([]);
  const [processing, setProcessing] = useState<DiscoveryCandidate[]>([]);
  const [failed, setFailed] = useState<DiscoveryCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewVariant, setPreviewVariant] = useState<string>('intro');
  const videoRef = useRef<HTMLVideoElement>(null);

  const load = useCallback(async (opts?: { quiet?: boolean }) => {
    if (!opts?.quiet) setLoading(true);
    try {
      const res = await fetch('/api/review/candidates', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || data.detail || 'Failed to load clips');
      }
      const rows = (data.ready || []) as DiscoveryCandidate[];
      const nextReady = rows.filter(isReadyClip);
      const nextProcessing = rows.filter(isProcessingClip);
      const nextFailed = rows
        .filter(isRecentFailedClip)
        .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
        .slice(0, 8);

      setReady(nextReady);
      setProcessing(nextProcessing);
      setFailed(nextFailed);
      setError(null);
      setPreviewId((prev) => {
        if (prev && nextReady.some((c) => c.clip_id === prev)) return prev;
        return nextReady[0]?.clip_id ?? null;
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (!opts?.quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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
    activeVariants.find((v) => v.key === previewVariant) || activeVariants[0] || null;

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
      clipId: null,
      title: shortTitle(c),
      status: 'failed' as const,
      candidate: c,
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
      // Reset playback when switching clips; keep unmuted so final audio is audible.
      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (!video) return;
        video.currentTime = 0;
        void video.play().catch(() => undefined);
      });
    },
    [ready]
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
    <div className="mx-auto flex flex-1 flex-col w-full max-w-7xl p-4 sm:p-6 gap-4">
      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
          {error}
        </div>
      )}

      {loading && queueItems.length === 0 ? (
        <div className="flex h-[28rem] items-center justify-center gap-2 rounded-2xl border border-[#1e1e2d] bg-[#12121a] text-sm text-gray-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading clips…
        </div>
      ) : queueItems.length === 0 ? (
        <div className="flex h-[28rem] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#252538] bg-[#12121a] px-6 text-center">
          <p className="text-sm text-gray-300">No clips yet</p>
          <p className="text-xs text-gray-500">
            Process moments on Discover and they’ll show up here.
          </p>
        </div>
      ) : (
        <div className="grid flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,22rem)] lg:min-h-[36rem]">
          {/* Main preview */}
          <section className="flex min-h-0 flex-col rounded-2xl border border-[#1e1e2d] bg-[#12121a] overflow-hidden">
            <div className="relative flex flex-1 items-center justify-center bg-[#0a0a0f] min-h-[22rem] p-4 sm:p-6">
              {playHref ? (
                <div className="relative mx-auto aspect-[9/16] h-[min(68vh,38rem)] max-w-full overflow-hidden rounded-xl bg-black">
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
                <div className="flex aspect-[9/16] h-[min(68vh,38rem)] max-w-full items-center justify-center rounded-xl bg-black text-sm text-gray-500">
                  {previewClip ? 'No rendered file for this template' : 'Select a clip'}
                </div>
              )}
            </div>

            <div className="border-t border-[#1e1e2d] p-4 sm:p-5 space-y-4">
              <div>
                <p className="text-base font-semibold text-white leading-snug">
                  {previewClip
                    ? previewClip.caption || previewClip.title || 'Untitled clip'
                    : 'No clip selected'}
                </p>
                {previewClip?.title &&
                  previewClip.caption &&
                  previewClip.title !== previewClip.caption && (
                    <p className="mt-1 text-xs text-gray-500 truncate">{previewClip.title}</p>
                  )}
              </div>

              {downloadHref ? (
                <a
                  href={downloadHref}
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500"
                >
                  <Download className="h-4 w-4" />
                  Download Clip
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  title="Rendered file unavailable"
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-[#252538] bg-[#181824] px-4 py-2.5 text-sm font-semibold text-gray-500 opacity-60"
                >
                  <Download className="h-4 w-4" />
                  Download Clip
                </button>
              )}
            </div>
          </section>

          {/* Clip queue */}
          <aside className="flex min-h-0 flex-col rounded-2xl border border-[#1e1e2d] bg-[#12121a] overflow-hidden max-h-[40rem] lg:max-h-none">
            <div className="flex items-center justify-between gap-2 border-b border-[#1e1e2d] px-4 py-3">
              <h2 className="text-sm font-semibold text-white">Your Clips</h2>
              <span className="rounded-full border border-[#252538] bg-[#181824] px-2 py-0.5 text-[11px] font-medium text-gray-400">
                {queueItems.length}
              </span>
            </div>
            <ul className="flex-1 overflow-y-auto divide-y divide-[#1e1e2d]">
              {queueItems.map((item) => {
                const selected =
                  item.status === 'ready' &&
                  Boolean(item.clipId) &&
                  item.clipId === activeClipId;
                const canSelect = item.status === 'ready' && Boolean(item.clipId);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={!canSelect}
                      onClick={() => {
                        if (item.clipId) selectClip(item.clipId);
                      }}
                      className={`w-full text-left px-3 py-3 transition disabled:cursor-default ${
                        selected
                          ? 'bg-violet-600/20'
                          : canSelect
                            ? 'hover:bg-[#181824]'
                            : 'opacity-80'
                      }`}
                    >
                      <span className="block min-w-0">
                        <span className="flex items-center gap-2">
                          {item.status === 'processing' && (
                            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-300" />
                          )}
                          <span className="truncate text-sm font-medium text-white">
                            {item.title}
                          </span>
                        </span>
                        {item.status === 'failed' && item.candidate.error_message && (
                          <span className="mt-1 block text-[11px] text-red-300/80 line-clamp-2">
                            {item.candidate.error_message}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>
        </div>
      )}

      {failed.length > 0 && ready.length === 0 && processing.length === 0 && (
        <section className="rounded-2xl border border-red-500/25 bg-red-500/5 p-4 space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-red-200 flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5" />
            Recent failures
          </h2>
          <ul className="space-y-2">
            {failed.map((c) => (
              <li key={c.id} className="rounded-lg border border-red-500/20 bg-black/20 px-3 py-2">
                <p className="text-xs font-semibold text-red-100 truncate">
                  {c.caption || c.title || 'Untitled'}
                </p>
                <p className="text-[11px] text-red-200/70 mt-1 break-words">{c.error_message}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
