'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  LayoutTemplate,
  Loader2,
  Pencil,
  Plus,
  Square,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import type { DiscoveryCandidate } from '@/types';

type TemplateRow = {
  id: string;
  name: string;
  project_id?: string | null;
  active?: boolean;
  ready?: boolean;
  intro_bytes?: number;
  updated_at?: string | null;
};

function templateEditorHref(t: TemplateRow) {
  const qs = new URLSearchParams({ mode: 'template', templateId: t.id });
  if (t.project_id) qs.set('projectId', t.project_id);
  return `/editor?${qs.toString()}`;
}

export default function DiscoverPage() {
  const [candidates, setCandidates] = useState<DiscoveryCandidate[]>([]);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pollingIds, setPollingIds] = useState<string[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(true);
  const [creatingTemplate, setCreatingTemplate] = useState(false);

  const current = useMemo(
    () => candidates.find((c) => c.id === focusId) || candidates[0] || null,
    [candidates, focusId]
  );

  const selectedCount = selectedIds.size;

  const loadTemplateStatus = useCallback(async () => {
    setTemplatesLoading(true);
    try {
      const res = await fetch('/api/templates', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.success !== false) {
        setTemplates((data.templates || []) as TemplateRow[]);
      } else {
        setTemplates([]);
      }
    } catch {
      setTemplates([]);
    } finally {
      setTemplatesLoading(false);
    }
  }, []);

  const createTemplate = async () => {
    setCreatingTemplate(true);
    setError(null);
    try {
      const res = await fetch('/api/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `Template ${templates.length + 1}` }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || data.detail || 'Failed to create template');
      }
      const row = data.template as TemplateRow;
      setTemplates((prev) => [row, ...prev]);
      setMessage(`Created “${row.name}” — open it to build the timeline.`);
      window.location.href = templateEditorHref(row);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreatingTemplate(false);
    }
  };

  const toggleTemplateActive = async (t: TemplateRow) => {
    try {
      const res = await fetch(`/api/templates/${encodeURIComponent(t.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !t.active }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || data.detail || 'Failed to update template');
      }
      const updated = data.template as TemplateRow;
      setTemplates((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const deleteTemplate = async (t: TemplateRow) => {
    if (!window.confirm(`Delete template “${t.name}”?`)) return;
    try {
      const res = await fetch(`/api/templates/${encodeURIComponent(t.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || data.detail || 'Failed to delete template');
      }
      setTemplates((prev) => prev.filter((row) => row.id !== t.id));
      setMessage(`Deleted “${t.name}”.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/review/candidates', { cache: 'no-store' });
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
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    void loadTemplateStatus();
  }, [load, loadTemplateStatus]);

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
            cache: 'no-store',
          });
          const data = await res.json();
          const c = data.candidate as DiscoveryCandidate | undefined;
          if (!c) continue;
          if (c.status === 'queued') {
            done += 1;
          } else if (c.status === 'failed' || c.status === 'awaiting_review') {
            // Process bounced it back to Discover — keep it in the deck.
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
        setMessage(`${done} ready in Clips`);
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
        const unique = Array.from(new Set(failMsgs));
        setError(unique.join(' · '));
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

    const activeReady = templates.filter((t) => t.active && t.ready);
    if (activeReady.length === 0) {
      setError('Select a template first — turn one on in Templates (and save an intro).');
      return;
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
            headers: { 'Content-Type': 'application/json' },
            body: '{}',
          });
          const data = await res.json();
          if (!res.ok || data.success === false) {
            const detail = data.error || data.detail || id;
            failures.push(typeof detail === 'string' ? detail : JSON.stringify(detail));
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
        setError(failures.join(' · '));
      }
    } finally {
      setActing(false);
    }
  };

  const declineFocused = async (reason: 'clip_bad' | 'caption_bad') => {
    if (!current || acting) return;
    setActing(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/review/${encodeURIComponent(current.id)}/decline`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || data.detail || 'Decline failed');
      }
      if (reason === 'caption_bad' && data.candidate) {
        const updated = data.candidate as DiscoveryCandidate;
        setCandidates((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
        setMessage('Caption rewritten — review again.');
      } else {
        setMessage('Rejected.');
        removeFromDeck([current.id]);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="mx-auto flex flex-1 flex-col max-w-5xl w-full p-4 sm:p-6 space-y-6">
      <section className="rounded-2xl border border-[#1e1e2d] bg-[#12121a] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
            <LayoutTemplate className="h-5 w-5 text-fuchsia-300" />
            Templates
          </h2>
          <button
            type="button"
            disabled={creatingTemplate}
            onClick={() => void createTemplate()}
            title="Add template"
            aria-label="Add template"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#252538] text-gray-300 hover:border-fuchsia-500/40 hover:text-fuchsia-200 disabled:opacity-50"
          >
            {creatingTemplate ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
          </button>
        </div>

        {templatesLoading ? (
          <p className="text-xs text-gray-500 flex items-center gap-1.5">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Loading…
          </p>
        ) : templates.length === 0 ? (
          <p className="text-sm text-gray-500">No templates yet. Hit + to add one.</p>
        ) : (
          <ul className="space-y-2">
            {templates.map((t) => (
              <li
                key={t.id}
                className="flex items-center gap-2 rounded-xl border border-[#252538] bg-[#181824] px-3 py-2.5"
              >
                <button
                  type="button"
                  onClick={() => void toggleTemplateActive(t)}
                  className="shrink-0 text-fuchsia-300"
                  title={t.active ? 'Active — click to turn off' : 'Click to activate'}
                  aria-label={t.active ? 'Deactivate template' : 'Activate template'}
                >
                  {t.active ? (
                    <CheckSquare className="h-4 w-4" />
                  ) : (
                    <Square className="h-4 w-4 text-gray-500" />
                  )}
                </button>
                <p
                  className={`min-w-0 flex-1 truncate text-sm font-semibold ${
                    t.active ? 'text-white' : 'text-gray-400'
                  }`}
                >
                  {t.name}
                </p>
                <Link
                  href={templateEditorHref(t)}
                  title="Edit template"
                  aria-label={`Edit ${t.name}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-fuchsia-500/35 bg-fuchsia-600/15 text-fuchsia-100 hover:bg-fuchsia-600/25"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => void deleteTemplate(t)}
                  title="Delete template"
                  aria-label={`Delete ${t.name}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-500/30 text-red-200 hover:bg-red-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {(error || message) && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs ${
            error
              ? 'border-red-500/30 bg-red-500/10 text-red-200'
              : 'border-violet-500/30 bg-violet-500/10 text-violet-100'
          }`}
        >
          {error || message}
        </div>
      )}

      <div className="rounded-2xl border border-[#1e1e2d] bg-[#12121a] overflow-hidden">
        {loading && candidates.length === 0 ? (
          <div className="flex h-64 items-center justify-center text-gray-400 text-sm gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading…
          </div>
        ) : candidates.length === 0 ? (
          <div className="flex h-64 items-center justify-center text-sm text-gray-400">
            No moments to review.
          </div>
        ) : (
          <>
            <ul className="max-h-72 overflow-y-auto divide-y divide-[#1e1e2d]">
              {candidates.map((c) => {
                const selected = selectedIds.has(c.id);
                const focused = current?.id === c.id;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => toggleSelect(c.id)}
                      className={`w-full text-left px-4 py-3 flex items-center gap-3 transition ${
                        selected
                          ? 'bg-violet-600/20'
                          : focused
                            ? 'bg-[#181824]'
                            : 'hover:bg-[#181824]/80'
                      }`}
                    >
                      <span className="shrink-0 text-violet-300">
                        {selected ? (
                          <CheckSquare className="h-4 w-4" />
                        ) : (
                          <Square className="h-4 w-4 text-gray-500" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-white truncate">
                          {c.caption || c.title || 'Untitled moment'}
                        </span>
                        <span className="block text-[11px] font-mono text-gray-500">
                          {c.start_time} → {c.end_time}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {current && (
              <>
                <div className="relative aspect-[9/16] max-h-[28rem] bg-black mx-auto w-full max-w-sm border-t border-[#1e1e2d]">
                  {current.preview_url ? (
                    <video
                      key={current.id}
                      src={current.preview_url}
                      className="h-full w-full object-contain"
                      controls
                      playsInline
                      autoPlay
                      muted
                      loop
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-gray-500">
                      Preview not ready
                    </div>
                  )}
                </div>
                <div className="border-t border-[#1e1e2d] p-4 space-y-3">
                  <p className="text-sm font-semibold text-white">
                    {current.caption || current.title || 'Untitled moment'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => {
                        const ids =
                          selectedCount > 0
                            ? candidates
                                .filter((c) => selectedIds.has(c.id))
                                .map((c) => c.id)
                            : [current.id];
                        void processIds(ids);
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600/90 px-3 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {acting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      {selectedCount > 1 ? `Process (${selectedCount})` : 'Process'}
                    </button>
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => void declineFocused('clip_bad')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2.5 text-xs font-semibold text-red-200 hover:bg-red-500/20 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      Bad
                    </button>
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => void declineFocused('caption_bad')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs font-semibold text-amber-100 hover:bg-amber-500/20 disabled:opacity-50"
                    >
                      <Type className="h-3.5 w-3.5" />
                      Rewrite
                    </button>
                  </div>
                  {pollingIds.length > 0 && (
                    <p className="text-[11px] text-gray-500">
                      Rendering {pollingIds.length}…
                    </p>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
