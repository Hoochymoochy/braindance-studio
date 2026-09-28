'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { Clip, Channel, LifecycleStatus, Platform } from '@/types';
import {
  RefreshCw,
  Search,
  Trash2,
  RotateCcw,
  ExternalLink,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Play,
  Share2,
} from 'lucide-react';

export default function QueuePage() {
  const [clips, setClips] = useState<Clip[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const loadClips = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await fetch('/api/clips', { cache: 'no-store' });
      const data = await res.json();
      if (data.success) {
        setClips(data.clips || []);
        setCounts(data.counts || {});
        // Select first clip if none selected
        if (!selectedId && data.clips?.length > 0) {
          setSelectedId(data.clips[0].id);
        }
      }
    } catch {
      // ignore
    } finally {
      if (!silent) setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    loadClips();
  }, [loadClips]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => loadClips(true), 10000);
    return () => clearInterval(interval);
  }, [autoRefresh, loadClips]);

  // Filtered Clips
  const filteredClips = useMemo(() => {
    return clips.filter((c) => {
      // Tab filter
      if (activeTab !== 'all') {
        if (activeTab === 'failed' && c.lifecycle !== 'failed') return false;
        if (activeTab === 'queued' && c.lifecycle !== 'queued') return false;
        if (activeTab === 'scheduled' && c.lifecycle !== 'scheduled') return false;
        if (activeTab === 'publishing' && c.lifecycle !== 'publishing') return false;
        if (activeTab === 'posted' && c.lifecycle !== 'posted') return false;
      }
      // Search filter
      if (search.trim()) {
        const query = search.toLowerCase();
        const matchesTitle = (c.title || '').toLowerCase().includes(query);
        const matchesUrl = (c.youtube_url || '').toLowerCase().includes(query);
        const matchesId = c.id.toLowerCase().includes(query);
        if (!matchesTitle && !matchesUrl && !matchesId) return false;
      }
      return true;
    });
  }, [clips, activeTab, search]);

  const selectedClip = useMemo(() => {
    return clips.find((c) => c.id === selectedId) || null;
  }, [clips, selectedId]);

  const [retryingChannel, setRetryingChannel] = useState<string | null>(null);

  // Actions
  const handleRetryPlatform = async (clipId: string, platform: Platform, force = false) => {
    const key = `${clipId}:${platform}`;
    try {
      setRetryingChannel(key);
      setActionBusy(true);
      const res = await fetch(
        `/api/clips/${encodeURIComponent(clipId)}/retry/${encodeURIComponent(platform)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ force, immediate: true }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || data.detail || 'Platform retry failed');
      }
      await loadClips(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Retry failed for ${platform}: ${msg}`);
    } finally {
      setRetryingChannel(null);
      setActionBusy(false);
    }
  };

  const handleRetry = async (clipId: string, force = false) => {
    try {
      setActionBusy(true);
      const res = await fetch(`/api/clips/${encodeURIComponent(clipId)}/retry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force, immediate: true }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || data.detail || 'Retry failed');
      await loadClips(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Retry failed: ${msg}`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleDelete = async (clipId: string) => {
    try {
      setActionBusy(true);
      const res = await fetch(`/api/clips/${clipId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Delete failed');
      setDeleteConfirmId(null);
      setClips((prev) => prev.filter((c) => c.id !== clipId));
      if (selectedId === clipId) {
        setSelectedId(null);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Delete failed: ${msg}`);
    } finally {
      setActionBusy(false);
    }
  };

  const handlePostNow = async (clipId: string) => {
    try {
      setActionBusy(true);
      const res = await fetch(`/api/clips/${clipId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scheduled_at: null }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Update failed');
      await loadClips(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Schedule update failed: ${msg}`);
    } finally {
      setActionBusy(false);
    }
  };

  const getPlatformIcon = (platform: Platform) => {
    switch (platform) {
      case 'youtube':
        return <span className="font-bold text-red-400">YT</span>;
      case 'instagram':
        return <span className="font-bold text-pink-400">IG</span>;
      case 'tiktok':
        return <span className="font-bold text-cyan-300">TT</span>;
    }
  };

  const getLifecycleBadge = (lifecycle?: LifecycleStatus) => {
    switch (lifecycle) {
      case 'posted':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
            <CheckCircle2 className="h-3 w-3" />
            Posted
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-500/10 border border-red-500/25 px-2 py-0.5 text-[10px] font-semibold text-red-300">
            <XCircle className="h-3 w-3" />
            Failed
          </span>
        );
      case 'publishing':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/10 border border-blue-500/25 px-2 py-0.5 text-[10px] font-semibold text-blue-300">
            <RefreshCw className="h-3 w-3 animate-spin" />
            Publishing
          </span>
        );
      case 'scheduled':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
            <Clock className="h-3 w-3" />
            Scheduled
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-purple-500/10 border border-purple-500/25 px-2 py-0.5 text-[10px] font-semibold text-purple-300">
            <Clock className="h-3 w-3" />
            Queued
          </span>
        );
    }
  };

  return (
    <div className="mx-auto flex flex-1 flex-col max-w-7xl w-full p-4 sm:p-6 space-y-4">
      {/* Top Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-500" />
          <input
            type="search"
            placeholder="Search by title, YouTube URL, or clip ID…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-[#1e1e2d] bg-[#12121a] py-2 pl-9 pr-3 text-xs text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500 transition"
          />
        </div>

        {/* Auto Refresh & Action */}
        <div className="flex items-center gap-3 text-xs">
          <label className="flex items-center gap-1.5 text-gray-400 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="rounded border-[#252538] bg-[#181824] text-purple-600 focus:ring-purple-500"
            />
            <span className="text-[11px]">Auto-refresh</span>
          </label>

          <button
            type="button"
            onClick={() => loadClips()}
            className="flex items-center gap-1.5 rounded-lg border border-[#252538] bg-[#181824] px-2.5 py-1.5 text-[11px] font-medium text-gray-300 hover:text-white hover:bg-[#252538] transition"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin text-purple-400' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Tabs Bar */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#1e1e2d] pb-2 text-xs">
        {[
          { key: 'all', label: 'All', count: counts.total || clips.length },
          { key: 'queued', label: 'Queued', count: counts.queued || 0 },
          { key: 'scheduled', label: 'Scheduled', count: counts.scheduled || 0 },
          { key: 'publishing', label: 'Publishing', count: counts.publishing || 0 },
          { key: 'posted', label: 'Posted', count: counts.posted || 0 },
          { key: 'failed', label: 'Failed', count: counts.failed || 0 },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              activeTab === tab.key
                ? 'bg-purple-600/25 border border-purple-500/40 text-purple-200'
                : 'text-gray-400 hover:bg-[#181824] hover:text-gray-200'
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                activeTab === tab.key
                  ? 'bg-purple-500/30 text-purple-200'
                  : 'bg-[#181824] text-gray-500 border border-[#252538]'
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Master Detail Grid */}
      <div className="grid flex-1 grid-cols-1 lg:grid-cols-12 gap-4 min-h-[500px]">
        {/* Clips List (Left 5 Cols) */}
        <section className="lg:col-span-5 flex flex-col rounded-2xl border border-[#1e1e2d] bg-[#12121a] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#1e1e2d] px-4 py-3">
            <h2 className="text-xs font-semibold text-gray-300">
              Clips ({filteredClips.length})
            </h2>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1.5 max-h-[68vh]">
            {loading && clips.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-500">Loading clips…</div>
            ) : filteredClips.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-500">No clips match this filter.</div>
            ) : (
              filteredClips.map((clip) => {
                const isSelected = clip.id === selectedId;
                return (
                  <div
                    key={clip.id}
                    onClick={() => setSelectedId(clip.id)}
                    className={`cursor-pointer rounded-xl border p-3 transition space-y-2 ${
                      isSelected
                        ? 'border-purple-500/50 bg-[#1e1e2d] shadow-sm'
                        : 'border-[#1e1e2d]/60 bg-[#181824]/50 hover:bg-[#181824] hover:border-[#252538]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs font-semibold text-white line-clamp-1">
                        {clip.title || 'Untitled Clip'}
                      </h3>
                      {getLifecycleBadge(clip.lifecycle)}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-gray-400">
                      <span className="flex items-center gap-1 font-mono text-[10px]">
                        <Clock className="h-2.5 w-2.5" />
                        {clip.start_time || '00:00:00'} → {clip.end_time || '00:00:30'}
                      </span>

                      {/* Channel status dots */}
                      <div className="flex items-center gap-1">
                        {(clip.channels || []).map((ch) => (
                          <span
                            key={ch.platform}
                            className={`rounded px-1 text-[9px] font-bold border ${
                              ch.status === 'success'
                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                                : ch.status === 'failed' ? 'bg-red-500/10 border-red-500/30 text-red-400' : ch.status === 'uncertain' ? 'bg-amber-500/10 border-amber-500/30 text-amber-400' : ch.status === 'processing' ? 'bg-purple-500/10 border-purple-500/30 text-purple-400 animate-pulse' : 'bg-gray-800 border-gray-700 text-gray-400'
                            }`}
                            title={`${ch.platform}: ${ch.status}`}
                          >
                            {ch.platform === 'youtube' ? 'YT' : ch.platform === 'instagram' ? 'IG' : 'TT'}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Clip Detail Inspector (Right 7 Cols) */}
        <section className="lg:col-span-7 flex flex-col rounded-2xl border border-[#1e1e2d] bg-[#12121a] overflow-hidden p-4 sm:p-5">
          {!selectedClip ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-xs text-gray-500 space-y-2">
              <Play className="h-8 w-8 text-gray-600" />
              <p>Select a clip from the queue list to inspect its posting status and preview video.</p>
            </div>
          ) : (
            <div className="flex flex-1 flex-col space-y-4 overflow-y-auto pr-1">
              {/* Header Info */}
              <div className="flex items-start justify-between gap-3 border-b border-[#1e1e2d] pb-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-white">
                      {selectedClip.title || 'Untitled Clip'}
                    </h2>
                    {getLifecycleBadge(selectedClip.lifecycle)}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-gray-400">
                    <span className="flex items-center gap-1 font-mono text-[11px]">
                      <Clock className="h-3 w-3" />
                      {selectedClip.start_time} - {selectedClip.end_time}
                    </span>
                    {selectedClip.youtube_url && (
                      <a
                        href={selectedClip.youtube_url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1 text-purple-400 hover:text-purple-300 text-[11px]"
                      >
                        <span>Original Set</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Top Action Buttons */}
                <div className="flex items-center gap-1.5">
                  {((selectedClip.channels || []).some((c) => c.status === 'failed' || c.status === 'uncertain') ||
                    selectedClip.lifecycle === 'failed') && (
                    <button
                      type="button"
                      onClick={() => handleRetry(selectedClip.id)}
                      disabled={actionBusy}
                      className="flex items-center gap-1 rounded-lg bg-purple-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-purple-500 transition disabled:opacity-50"
                      title="Retry all failed platform uploads"
                    >
                      <RotateCcw className={`h-3.5 w-3.5 ${actionBusy && !retryingChannel ? 'animate-spin' : ''}`} />
                      <span>Retry Failed</span>
                    </button>
                  )}

                  {selectedClip.lifecycle === 'scheduled' && (
                    <button
                      type="button"
                      onClick={() => handlePostNow(selectedClip.id)}
                      disabled={actionBusy}
                      className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 transition disabled:opacity-50"
                      title="Post immediately instead of waiting for scheduled time"
                    >
                      <span>Post Now</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setDeleteConfirmId(selectedClip.id)}
                    disabled={actionBusy}
                    className="flex items-center rounded-lg border border-[#252538] bg-[#181824] p-1.5 text-gray-400 hover:text-red-400 hover:border-red-500/30 transition disabled:opacity-50"
                    title="Delete clip fully"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Video Player (if available) */}
              {selectedClip.video_url && (
                <div className="rounded-2xl overflow-hidden border border-[#252538] bg-black max-w-sm mx-auto w-full aspect-[9/14] max-h-72">
                  <video
                    src={selectedClip.video_url}
                    controls
                    playsInline
                    className="h-full w-full object-contain"
                  />
                </div>
              )}

              {/* Caption & Tags */}
              {selectedClip.caption && (
                <div className="rounded-xl border border-[#1e1e2d] bg-[#181824] p-3 text-xs space-y-1">
                  <div className="font-semibold text-gray-400 text-[11px]">Caption</div>
                  <p className="text-gray-200 whitespace-pre-wrap">{selectedClip.caption}</p>
                </div>
              )}

              {/* Platform Cards Breakdown */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-gray-400">Social Publishing Channels</h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(selectedClip.channels || []).map((ch: Channel) => {
                    const isRetrying = retryingChannel === `${selectedClip.id}:${ch.platform}`;
                    const isFailed = ch.status === 'failed';
                    const isUncertain = ch.status === 'uncertain';
                    const isProcessing = ch.status === 'processing';
                    const canRetry = isFailed || isUncertain;

                    return (
                      <div
                        key={ch.platform}
                        className="rounded-xl border border-[#1e1e2d] bg-[#181824] p-3 space-y-2 flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 text-xs font-bold">
                            {getPlatformIcon(ch.platform)}
                            <span className="capitalize">{ch.platform}</span>
                          </div>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-semibold border ${
                              ch.status === 'success'
                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                : ch.status === 'failed'
                                ? 'bg-red-500/10 border-red-500/30 text-red-300'
                                : ch.status === 'uncertain'
                                ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                                : ch.status === 'processing'
                                ? 'bg-purple-500/10 border-purple-500/30 text-purple-300 animate-pulse'
                                : 'bg-yellow-500/10 border-yellow-500/30 text-yellow-300'
                            }`}
                          >
                            {ch.status}
                          </span>
                        </div>

                        {ch.post_url ? (
                          <a
                            href={ch.post_url}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1 text-[11px] font-semibold text-purple-400 hover:text-purple-300"
                          >
                            <span>View Live Post</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : ch.error_message ? (
                          <div className="text-[10px] text-red-300 bg-red-950/40 p-1.5 rounded border border-red-500/20 line-clamp-3">
                            {ch.error_message}
                          </div>
                        ) : isProcessing ? (
                          <div className="text-[10px] text-purple-300 flex items-center gap-1">
                            <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                            <span>Uploading to {ch.platform}…</span>
                          </div>
                        ) : (
                          <div className="text-[10px] text-gray-500">Waiting for runner…</div>
                        )}

                        {/* Per-Platform Retry Button */}
                        {canRetry && (
                          <div className="pt-2 border-t border-[#252538]/60">
                            <button
                              type="button"
                              onClick={() => handleRetryPlatform(selectedClip.id, ch.platform, isUncertain)}
                              disabled={actionBusy || isRetrying}
                              className={`flex w-full items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition disabled:opacity-50 ${
                                isUncertain
                                  ? 'bg-amber-500/15 border border-amber-500/30 text-amber-300 hover:bg-amber-500/25'
                                  : 'bg-purple-600/20 border border-purple-500/30 text-purple-300 hover:bg-purple-600/30'
                              }`}
                              title={
                                isUncertain
                                  ? `Force retry ${ch.platform} (may double post)`
                                  : `Retry upload for ${ch.platform}`
                              }
                            >
                              {isRetrying ? (
                                <>
                                  <RefreshCw className="h-3 w-3 animate-spin text-purple-300" />
                                  <span>Retrying {ch.platform}…</span>
                                </>
                              ) : (
                                <>
                                  <RotateCcw className="h-3 w-3" />
                                  <span>{isUncertain ? `Force Retry ${ch.platform}` : `Retry ${ch.platform}`}</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Metadata Details */}
              <div className="rounded-xl border border-[#1e1e2d] bg-[#181824]/50 p-3 text-[11px] text-gray-400 space-y-1">
                <div className="flex justify-between">
                  <span>Clip UUID:</span>
                  <span className="font-mono text-gray-300">{selectedClip.id}</span>
                </div>
                <div className="flex justify-between">
                  <span>Scheduled For:</span>
                  <span className="text-gray-300">
                    {selectedClip.scheduled_at ? new Date(selectedClip.scheduled_at).toLocaleString() : 'ASAP (Immediate)'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Created:</span>
                  <span className="text-gray-300">
                    {new Date(selectedClip.created_at).toLocaleString()}
                  </span>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#252538] bg-[#181824] p-5 shadow-2xl space-y-4">
            <h3 className="text-sm font-bold text-white">Delete this clip?</h3>
            <p className="text-xs text-gray-400">
              This completely deletes the clip and all platform channel records from Supabase, and cleans up video files from the poster server.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmId(null)}
                className="rounded-lg bg-[#252538] px-3 py-1.5 text-xs text-gray-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDelete(deleteConfirmId)}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
              >
                Delete Fully
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

