'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  ExternalLink,
  Loader2,
  RefreshCw,
  Square,
  Type,
  X,
} from 'lucide-react';
import type { DiscoveryCandidate } from '@/types';
import { authHeaders } from '@/lib/authHeaders';
import {
  parseTimeToSeconds,
  youtubeEmbedUrl,
} from '@/lib/config';
import { Button } from '@/components/ui/Button';
import {
  YoutubeDownloadAuthPanel,
  youtubeAuthErrorFromText,
} from '@/components/discover/YoutubeDownloadAuthPanel';
import { cn } from '@/lib/cn';

export default function DiscoverPage() {
  const [candidates, setCandidates] = useState<DiscoveryCandidate[]>([]);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pollingIds, setPollingIds] = useState<string[]>([]);
  const [hasActiveTemplate, setHasActiveTemplate] = useState(false);
  const [forceYoutubeAuth, setForceYoutubeAuth] = useState(false);
  const [editingCaption, setEditingCaption] = useState(false);
  const [captionDraft, setCaptionDraft] = useState('');

  const current = useMemo(
    () => candidates.find((c) => c.id === focusId) || candidates[0] || null,
    [candidates, focusId]
  );

  useEffect(() => {
    setEditingCaption(false);
    setCaptionDraft(current?.caption || current?.title || '');
  }, [current?.id]);

  const embedSrc = useMemo(() => {
    if (!current?.youtube_url) return null;
    const startSec = parseTimeToSeconds(current.start_time);
    const endSec = parseTimeToSeconds(current.end_time);
    return youtubeEmbedUrl(current.youtube_url, startSec, endSec);
  }, [current?.youtube_url, current?.start_time, current?.end_time, current?.id]);

  const selectedCount = selectedIds.size;

  const loadActiveTemplateFlag = useCallback(async () => {
    try {
      const res = await fetch('/api/templates', {
        cache: 'no-store',
        headers: await authHeaders(),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        setHasActiveTemplate(false);
        return;
      }
      const rows = (data.templates || []) as Array<{
        active?: boolean;
        ready?: boolean;
      }>;
      setHasActiveTemplate(rows.some((t) => t.active && t.ready));
    } catch {
      setHasActiveTemplate(false);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/review/candidates', {
        cache: 'no-store',
        headers: await authHeaders(),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || data.detail || 'Failed to load candidates');
      }
      const list = (data.candidates || []) as DiscoveryCandidate[];
      setCandidates(list);
      setSelectedIds((prev) => {
        const keep = new Set(list.map((c) => c.id));
        return new Set([...prev].filter((id) => keep.has(id)));
      });
      setFocusId((prev) => {
        if (prev && list.some((c) => c.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    void loadActiveTemplateFlag();
  }, [load, loadActiveTemplateFlag]);

  const handleAuthOk = useCallback(() => {
    setForceYoutubeAuth(false);
    setError((prev) => (youtubeAuthErrorFromText(prev) ? null : prev));
    void load();
  }, [load]);

  const refreshDiscover = useCallback(async () => {
    if (refreshing || acting) return;
    setRefreshing(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch('/api/discover/refresh', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ max_runs: 2 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(data.error || data.detail || 'Refresh failed');
      }
      const queue = (data.queue || {}) as {
        inserted?: number;
        recent?: number;
        cancelled_pending?: number;
      };
      const expired = (data.expired_reviews || {}) as {
        expired?: number;
        previews_deleted?: number;
      };
      const inserted = Number(queue.inserted || 0);
      const expiredN = Number(expired.expired || 0);
      const parts: string[] = [];
      if (inserted > 0) parts.push(`queued ${inserted} new set${inserted === 1 ? '' : 's'}`);
      else parts.push('no new sets');
      if (expiredN > 0) parts.push(`cleared ${expiredN} old moment${expiredN === 1 ? '' : 's'}`);
      const processed = Array.isArray(data.processed) ? data.processed.length : 0;
      if (processed > 0) parts.push(`processed ${processed} run${processed === 1 ? '' : 's'}`);
      setMessage(`Refresh done — ${parts.join(' · ')}.`);
      await load();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      if (youtubeAuthErrorFromText(msg)) setForceYoutubeAuth(true);
    } finally {
      setRefreshing(false);
    }
  }, [acting, load, refreshing]);

  useEffect(() => {
    if (pollingIds.length === 0) return;
    let cancelled = false;

    const tick = async () => {
      const still: string[] = [];
      const restored: DiscoveryCandidate[] = [];
      let done = 0;
      const failMsgs: string[] = [];
      for (const id of pollingIds) {
        try {
          const res = await fetch(`/api/review/${encodeURIComponent(id)}`, {
            headers: await authHeaders(),
            cache: 'no-store',
          });
          const data = await res.json();
          const c = data.candidate as DiscoveryCandidate | undefined;
          if (!c) continue;
          if (c.status === 'queued') {
            done += 1;
          } else if (c.status === 'failed' || c.status === 'awaiting_review') {
            restored.push(c);
            failMsgs.push(
              (c.error_message || '').trim() ||
                (c.status === 'failed' ? 'Processing failed' : 'Select a template')
            );
          } else if (c.status === 'approved' || c.status === 'rendering') {
            still.push(id);
          }
        } catch {
          still.push(id);
        }
      }
      if (cancelled) return;
      if (done) {
        setMessage(`${done} ready in Library`);
      }
      if (restored.length) {
        setCandidates((prev) => {
          const byId = new Map(prev.map((c) => [c.id, c]));
          for (const c of restored) byId.set(c.id, c);
          const next = Array.from(byId.values());
          setFocusId((cur) => {
            if (cur && next.some((c) => c.id === cur)) return cur;
            return restored[0]?.id ?? next[0]?.id ?? null;
          });
          return next;
        });
        const failText = Array.from(new Set(failMsgs)).join(' · ');
        setError(failText);
        if (youtubeAuthErrorFromText(failText)) setForceYoutubeAuth(true);
      }
      setPollingIds(still);
    };

    void tick();
    const t = setInterval(() => void tick(), 4000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [pollingIds]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setFocusId(id);
  };

  const removeFromDeck = (ids: string[]) => {
    const drop = new Set(ids);
    setCandidates((prev) => {
      const next = prev.filter((c) => !drop.has(c.id));
      setFocusId((cur) => {
        if (cur && !drop.has(cur)) return cur;
        return next[0]?.id ?? null;
      });
      return next;
    });
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.delete(id);
      return next;
    });
  };

  const processIds = async (ids: string[]) => {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    if (unique.length === 0 || acting) return;

    await loadActiveTemplateFlag();
    if (!hasActiveTemplate) {
      // Re-check after refresh in case state was stale
      const res = await fetch('/api/templates', {
        cache: 'no-store',
        headers: await authHeaders(),
      });
      const data = await res.json().catch(() => null);
      const rows = (data?.templates || []) as Array<{
        active?: boolean;
        ready?: boolean;
      }>;
      const ok = rows.some((t) => t.active && t.ready);
      setHasActiveTemplate(ok);
      if (!ok) {
        setError(
          'Turn on an active template in Templates first, then process moments here.'
        );
        return;
      }
    }

    setActing(true);
    setError(null);
    setMessage(null);
    const okIds: string[] = [];
    const failures: string[] = [];
    try {
      for (const id of unique) {
        try {
          const res = await fetch(`/api/review/${encodeURIComponent(id)}/approve`, {
            method: 'POST',
            headers: await authHeaders({ 'Content-Type': 'application/json' }),
            body: '{}',
          });
          const data = await res.json();
          if (!res.ok || data.success === false) {
            const detail = data.error || data.detail || id;
            failures.push(
              typeof detail === 'string' ? detail : JSON.stringify(detail)
            );
            continue;
          }
          okIds.push(id);
        } catch (err: unknown) {
          failures.push(err instanceof Error ? err.message : String(err));
        }
      }
      if (okIds.length) {
        setPollingIds((prev) => Array.from(new Set([...prev, ...okIds])));
        removeFromDeck(okIds);
        setMessage(`Queued ${okIds.length}`);
      }
      if (failures.length) {
        const failText = failures.join(' · ');
        setError(failText);
        if (youtubeAuthErrorFromText(failText)) setForceYoutubeAuth(true);
        // A moment may have been retired as a duplicate (already in Library) —
        // resync so the deck matches what's actually rendering.
        if (/already/i.test(failText)) {
          void load().then(() => setError(failText));
        }
      }
    } finally {
      setActing(false);
    }
  };

  const declineIds = async (ids: string[], reason: 'clip_bad' = 'clip_bad') => {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    if (unique.length === 0 || acting) return;

    setActing(true);
    setError(null);
    setMessage(null);
    const okIds: string[] = [];
    const failures: string[] = [];
    try {
      for (const id of unique) {
        try {
          const res = await fetch(
            `/api/review/${encodeURIComponent(id)}/decline`,
            {
              method: 'POST',
              headers: await authHeaders({ 'Content-Type': 'application/json' }),
              body: JSON.stringify({ reason }),
            }
          );
          const data = await res.json();
          if (!res.ok || data.success === false) {
            const detail = data.error || data.detail || id;
            failures.push(
              typeof detail === 'string' ? detail : JSON.stringify(detail)
            );
            continue;
          }
          okIds.push(id);
        } catch (err: unknown) {
          failures.push(err instanceof Error ? err.message : String(err));
        }
      }
      if (okIds.length) {
        removeFromDeck(okIds);
        setMessage(
          okIds.length === 1
            ? 'Rejected.'
            : `Rejected ${okIds.length} moments.`
        );
      }
      if (failures.length) {
        setError(failures.join(' · '));
      }
    } finally {
      setActing(false);
    }
  };

  const openCaptionEditor = () => {
    if (!current) return;
    setCaptionDraft(current.caption || current.title || '');
    setEditingCaption(true);
    setError(null);
    setMessage(null);
  };

  const applyCandidateUpdate = (updated: DiscoveryCandidate) => {
    setCandidates((prev) =>
      prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c))
    );
    setCaptionDraft(updated.caption || updated.title || '');
  };

  const saveCaptionDraft = async () => {
    if (!current || acting) return;
    const next = captionDraft.trim();
    if (!next) {
      setError('Caption cannot be empty.');
      return;
    }
    setActing(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/review/${encodeURIComponent(current.id)}/caption`,
        {
          method: 'POST',
          headers: await authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ caption: next }),
        }
      );
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || data.detail || 'Failed to save caption');
      }
      if (data.candidate) {
        applyCandidateUpdate(data.candidate as DiscoveryCandidate);
      } else {
        setCandidates((prev) =>
          prev.map((c) => (c.id === current.id ? { ...c, caption: next } : c))
        );
      }
      setEditingCaption(false);
      setMessage('Caption saved.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setActing(false);
    }
  };

  const aiRewriteCaption = async () => {
    if (!current || acting) return;
    setActing(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/review/${encodeURIComponent(current.id)}/caption`,
        {
          method: 'POST',
          headers: await authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ rewrite: true }),
        }
      );
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || data.detail || 'AI rewrite failed');
      }
      if (data.candidate) {
        applyCandidateUpdate(data.candidate as DiscoveryCandidate);
      }
      setMessage('AI rewrote the caption — edit further or save.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8 flex flex-col gap-4 sm:mb-10 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[var(--bd-text)] sm:text-3xl">
            Discover
          </h1>
          <p className="max-w-md text-sm text-[var(--bd-text-muted)]">
            Review suggested moments, process with your active template, send
            keepers to Library. Moments older than 3 days are cleared
            automatically.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            className="gap-2"
            disabled={refreshing || acting || loading}
            onClick={() => void refreshDiscover()}
            title="Search Braindance for new sets and process discovery runs"
          >
            {refreshing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            {refreshing ? 'Refreshing…' : 'Find new moments'}
          </Button>
          <Link
            href="/templates"
            className="text-xs text-[var(--bd-text-faint)] underline-offset-4 hover:text-[var(--bd-text-muted)] hover:underline"
          >
            Manage templates
          </Link>
        </div>
      </div>

      <YoutubeDownloadAuthPanel
        forceOpen={
          forceYoutubeAuth ||
          (Boolean(error) && youtubeAuthErrorFromText(error))
        }
        onAuthOk={handleAuthOk}
      />

      {(error || message) && (
        <div
          className={cn(
            'mb-6 rounded-sm border px-3 py-2 text-xs',
            error
              ? 'border-[var(--bd-danger)]/30 bg-[var(--bd-danger-dim)] text-[var(--bd-danger)]'
              : 'border-[var(--bd-accent-border)] bg-[var(--bd-accent)]/10 text-[var(--bd-accent)]'
          )}
        >
          {error || message}
        </div>
      )}

      {loading && candidates.length === 0 ? (
        <div className="flex flex-1 items-center justify-center gap-2 py-24 text-sm text-[var(--bd-text-faint)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading moments…
        </div>
      ) : candidates.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center border border-dashed border-[var(--bd-border)] px-6 py-24 text-center">
          <p className="font-[family-name:var(--font-display)] text-lg font-medium text-[var(--bd-text)]">
            No moments to review
          </p>
          <p className="mt-2 max-w-sm text-sm text-[var(--bd-text-muted)]">
            Hit Find new moments to pull fresh sets. If a download fails, you can
            reconnect YouTube download auth here.
          </p>
          <Button
            variant="primary"
            size="sm"
            className="mt-4 gap-2"
            disabled={refreshing || acting}
            onClick={() => void refreshDiscover()}
          >
            {refreshing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            {refreshing ? 'Refreshing…' : 'Find new moments'}
          </Button>
        </div>
      ) : (
        <div className="grid flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,22rem)] lg:min-h-[36rem]">
          <section className="flex min-h-0 flex-col overflow-hidden rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)]">
            <div className="relative flex min-h-[22rem] flex-1 items-center justify-center bg-[var(--bd-bg)] p-4 sm:p-6">
              {embedSrc ? (
                <div className="relative mx-auto aspect-[9/16] w-full max-w-[min(100%,calc(min(68vh,38rem)*9/16))] shrink-0 overflow-hidden rounded-sm border border-[var(--bd-border)] bg-black">
                  <iframe
                    key={`${current?.id}-${current?.start_time}-${current?.end_time}`}
                    src={embedSrc}
                    title="YouTube moment preview"
                    className="absolute inset-0 h-full w-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                  />
                </div>
              ) : current?.preview_url ? (
                <div className="relative mx-auto aspect-[9/16] w-full max-w-[min(100%,calc(min(68vh,38rem)*9/16))] shrink-0 overflow-hidden rounded-sm border border-[var(--bd-border)] bg-black">
                  <video
                    key={current.id}
                    src={current.preview_url}
                    className="absolute inset-0 h-full w-full bg-black object-contain"
                    controls
                    playsInline
                    preload="metadata"
                    aria-label="Moment preview"
                  />
                </div>
              ) : (
                <p className="text-sm text-[var(--bd-text-faint)]">
                  No YouTube URL for this moment.
                </p>
              )}
            </div>

            {current && (
              <div className="space-y-3 border-t border-[var(--bd-border-subtle)] px-4 py-4 sm:px-5">
                {editingCaption ? (
                  <div className="space-y-2">
                    <label className="block text-[11px] font-medium text-[var(--bd-text-muted)]">
                      Caption
                    </label>
                    <textarea
                      value={captionDraft}
                      onChange={(e) => setCaptionDraft(e.target.value)}
                      rows={3}
                      disabled={acting}
                      className="w-full rounded-sm border border-[var(--bd-border)] bg-[var(--bd-bg)] px-3 py-2 text-sm text-[var(--bd-text)] outline-none focus:border-[var(--bd-accent-border)]"
                      placeholder="Write the hook / caption…"
                    />
                    <p className="font-mono text-[11px] text-[var(--bd-text-faint)]">
                      {current.start_time} → {current.end_time}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={acting}
                        onClick={() => void saveCaptionDraft()}
                      >
                        {acting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : null}
                        Save
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={acting}
                        className="gap-1.5"
                        onClick={() => void aiRewriteCaption()}
                      >
                        <Type className="h-3.5 w-3.5" />
                        AI rewrite
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={acting}
                        onClick={() => {
                          setEditingCaption(false);
                          setCaptionDraft(
                            current.caption || current.title || ''
                          );
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="space-y-1">
                      <p className="font-[family-name:var(--font-display)] text-sm font-semibold text-[var(--bd-text)]">
                        {current.caption || current.title || 'Untitled moment'}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[var(--bd-text-faint)]">
                        <span>
                          {current.start_time} → {current.end_time}
                        </span>
                        {current.youtube_url ? (
                          <a
                            href={current.youtube_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-sans text-[11px] text-[var(--bd-text-muted)] underline-offset-4 hover:text-[var(--bd-text)] hover:underline"
                          >
                            Open on YouTube
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={acting}
                        className="gap-1.5"
                        onClick={() => {
                          const ids =
                            selectedCount > 0
                              ? candidates
                                  .filter((c) => selectedIds.has(c.id))
                                  .map((c) => c.id)
                              : [current.id];
                          void processIds(ids);
                        }}
                      >
                        {acting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        {selectedCount > 1
                          ? `Process (${selectedCount})`
                          : 'Process'}
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={acting}
                        className="gap-1.5"
                        onClick={() => {
                          const ids =
                            selectedCount > 0
                              ? candidates
                                  .filter((c) => selectedIds.has(c.id))
                                  .map((c) => c.id)
                              : [current.id];
                          void declineIds(ids);
                        }}
                      >
                        <X className="h-3.5 w-3.5" />
                        {selectedCount > 1
                          ? `Reject (${selectedCount})`
                          : 'Bad'}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={acting}
                        className="gap-1.5"
                        onClick={openCaptionEditor}
                      >
                        <Type className="h-3.5 w-3.5" />
                        Rewrite
                      </Button>
                    </div>
                  </>
                )}
                {pollingIds.length > 0 && (
                  <p className="text-[11px] text-[var(--bd-text-faint)]">
                    Rendering {pollingIds.length}…
                  </p>
                )}
              </div>
            )}
          </section>

          <aside className="flex min-h-0 flex-col overflow-hidden rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)]">
            <div className="border-b border-[var(--bd-border-subtle)] px-4 py-3">
              <p className="text-xs font-medium text-[var(--bd-text-muted)]">
                Queue · {candidates.length}
              </p>
            </div>
            <ul className="min-h-0 flex-1 overflow-y-auto">
              {candidates.map((c) => {
                const selected = selectedIds.has(c.id);
                const focused = current?.id === c.id;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => toggleSelect(c.id)}
                      className={cn(
                        'flex w-full items-center gap-3 border-b border-[var(--bd-border-subtle)] px-4 py-3 text-left transition',
                        selected
                          ? 'bg-[var(--bd-accent)]/10'
                          : focused
                            ? 'bg-[var(--bd-surface-2)]'
                            : 'hover:bg-[var(--bd-surface-2)]'
                      )}
                    >
                      <span
                        className={cn(
                          'shrink-0',
                          selected
                            ? 'text-[var(--bd-accent)]'
                            : 'text-[var(--bd-text-faint)]'
                        )}
                      >
                        {selected ? (
                          <CheckSquare className="h-4 w-4" />
                        ) : (
                          <Square className="h-4 w-4" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-[var(--bd-text)]">
                          {c.caption || c.title || 'Untitled moment'}
                        </span>
                        <span className="mt-0.5 block font-mono text-[11px] text-[var(--bd-text-faint)]">
                          {c.start_time} → {c.end_time}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>
        </div>
      )}
    </div>
  );
}
