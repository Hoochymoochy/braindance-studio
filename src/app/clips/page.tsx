'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { DiscoveryCandidate } from '@/types';

type VariantOption = {
  key: string;
  name: string;
  template_id?: string | null;
  url?: string;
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
  // Only show failures from the last 24 hours (ignore old cloud/history noise).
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
  const [lastChecked, setLastChecked] = useState<string | null>(null);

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
      setLastChecked(new Date().toLocaleTimeString());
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

  // Initial load + background checker while anything is still processing.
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

  useEffect(() => {
    if (activeVariants.length === 0) return;
    if (!activeVariants.some((v) => v.key === previewVariant)) {
      setPreviewVariant(activeVariants[0].key);
    }
  }, [activeVariants, previewVariant]);

  return (
    <div className="mx-auto flex flex-1 flex-col max-w-5xl w-full p-4 sm:p-6 space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
            <Film className="h-5 w-5 text-emerald-400" />
            <span>Clips</span>
          </h1>
          <p className="text-xs text-gray-400 mt-1">
            Auto-checks render status
            {lastChecked ? ` · last check ${lastChecked}` : ''}.
            {processing.length > 0
              ? ` ${processing.length} still processing…`
              : ' Ready clips appear below when files exist.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#252538] bg-[#181824] px-3 py-2 text-xs font-semibold text-gray-200 hover:border-emerald-500/40 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
          {error}
        </div>
      )}

      {processing.length > 0 && (
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-amber-100 flex items-center gap-1.5">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Processing ({processing.length})
          </h2>
          <ul className="space-y-1.5">
            {processing.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-black/20 px-3 py-2 text-xs"
              >
                <span className="min-w-0 truncate text-amber-50">
                  <span className="font-mono text-[10px] text-amber-200/70 mr-2">
                    {c.start_time}
                  </span>
                  {c.caption || c.title || 'Untitled'}
                </span>
                <span className="shrink-0 text-[10px] uppercase tracking-wider text-amber-200/80">
                  {c.status}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {loading && ready.length === 0 && processing.length === 0 ? (
        <div className="flex h-48 items-center justify-center text-gray-400 text-sm gap-2 rounded-2xl border border-[#1e1e2d] bg-[#12121a]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Checking clips…
        </div>
      ) : ready.length === 0 ? (
        <div className="flex h-48 flex-col items-center justify-center gap-2 text-center px-6 rounded-2xl border border-dashed border-[#252538] bg-[#12121a]">
          <p className="text-sm text-gray-300">No finished clips yet.</p>
          <p className="text-xs text-gray-500">
            {processing.length > 0
              ? 'This page keeps checking until renders finish.'
              : 'Process moments on Discover — they’ll show here when ready.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="rounded-2xl border border-[#1e1e2d] bg-[#12121a] overflow-hidden">
            <div className="relative aspect-[9/16] max-h-[36rem] bg-black mx-auto w-full max-w-sm">
              {activeClipId && previewVariant ? (
                <video
                  key={`${activeClipId}-${previewVariant}`}
                  src={clipPlayHref(activeClipId, previewVariant)}
                  className="h-full w-full object-contain"
                  controls
                  playsInline
                  autoPlay
                  muted
                  loop
                />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-gray-500">
                  Select a clip
                </div>
              )}
            </div>
            {previewClip && activeClipId && (
              <div className="border-t border-[#1e1e2d] p-4 space-y-3">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-gray-500 mb-1">
                    {previewClip.start_time} → {previewClip.end_time}
                    {activeVariants.find((v) => v.key === previewVariant)?.name
                      ? ` · ${activeVariants.find((v) => v.key === previewVariant)?.name}`
                      : ''}
                  </p>
                  <p className="text-sm font-semibold text-white">
                    {previewClip.caption || previewClip.title || 'Untitled clip'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeVariants.map((v) => (
                    <button
                      key={`preview-${v.key}`}
                      type="button"
                      onClick={() => setPreviewVariant(v.key)}
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold border transition ${
                        previewVariant === v.key
                          ? 'border-emerald-500/50 bg-emerald-600/25 text-emerald-100'
                          : 'border-[#252538] text-gray-400 hover:text-white'
                      }`}
                    >
                      Preview {v.name}
                    </button>
                  ))}
                  {activeVariants.map((v) => (
                    <a
                      key={`dl-${v.key}`}
                      href={clipDownloadHref(activeClipId, v.key)}
                      className="inline-flex items-center gap-1 rounded-lg border border-fuchsia-500/35 bg-fuchsia-600/15 px-2.5 py-1.5 text-[11px] font-semibold text-fuchsia-100 hover:bg-fuchsia-600/25"
                    >
                      <Download className="h-3 w-3" />
                      {v.name}
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>

          <ul className="rounded-2xl border border-[#1e1e2d] bg-[#12121a] divide-y divide-[#1e1e2d] max-h-[40rem] overflow-y-auto">
            {ready.map((c) => {
              const clipId = String(c.clip_id || '');
              const selected = clipId === activeClipId;
              const names = variantsForClip(c)
                .map((v) => v.name)
                .join(' · ');
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewId(clipId);
                      const first = variantsForClip(c)[0];
                      if (first) setPreviewVariant(first.key);
                    }}
                    className={`w-full text-left px-3 py-3 transition ${
                      selected ? 'bg-emerald-600/15' : 'hover:bg-[#181824]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 text-[10px] text-emerald-300/90">
                      <CheckCircle2 className="h-3 w-3" />
                      Ready · {c.start_time} → {c.end_time}
                    </span>
                    <span className="block text-xs font-semibold text-white truncate mt-0.5">
                      {c.caption || c.title || 'Untitled clip'}
                    </span>
                    <span className="block text-[10px] text-gray-500 mt-1 truncate">
                      {names}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {failed.length > 0 && (
        <section className="rounded-2xl border border-red-500/25 bg-red-500/5 p-4 space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-red-200 flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5" />
            Recent failures
          </h2>
          <ul className="space-y-2">
            {failed.map((c) => (
              <li key={c.id} className="rounded-lg border border-red-500/20 bg-black/20 px-3 py-2">
                <p className="text-xs font-semibold text-red-100 truncate">
                  {c.start_time} · {c.caption || c.title || 'Untitled'}
                </p>
                <p className="text-[11px] text-red-200/70 mt-1 break-words">
                  {c.error_message}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
