'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Sparkles,
  Clock,
  Video,
  Download,
  AlertCircle,
  CheckCircle2,
  Palette,
  MessageSquare,
  Flame,
  Loader2,
  Search,
  FolderPlus,
} from 'lucide-react';
import {
  parseTimeToSeconds,
  extractYoutubeId,
  youtubeEmbedUrl,
} from '@/lib/config';
import { createProject } from '@/lib/projects';
import type { StudioCommentMoment } from '@/types';

export default function StudioPage() {
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [start, setStart] = useState('00:00:00');
  const [end, setEnd] = useState('00:00:30');

  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [renderClipId, setRenderClipId] = useState<string | null>(null);
  const [renderPhase, setRenderPhase] = useState<'idle' | 'rendering' | 'ready' | 'failed'>(
    'idle'
  );
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [openingProject, setOpeningProject] = useState(false);

  const [moments, setMoments] = useState<StudioCommentMoment[]>([]);
  const [momentsMessage, setMomentsMessage] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [selectedRank, setSelectedRank] = useState<number | null>(null);

  const startSec = parseTimeToSeconds(start);
  const endSec = parseTimeToSeconds(end);
  const duration =
    startSec !== null && endSec !== null && endSec > startSec ? endSec - startSec : null;
  const youtubeId = extractYoutubeId(url);
  const embedSrc = youtubeEmbedUrl(url, startSec, endSec);

  useEffect(() => {
    setMoments([]);
    setMomentsMessage(null);
    setSelectedRank(null);

    if (!url || url.length < 10) {
      setDuplicateWarning(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/check-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
        });
        const data = await res.json();
        if (data.exists && data.clips?.length > 0) {
          setDuplicateWarning(
            `This YouTube video already has ${data.clips.length} clip(s) in your library.`
          );
        } else {
          setDuplicateWarning(null);
        }
      } catch {
        // ignore
      }
    }, 600);

    return () => clearTimeout(timer);
  }, [url]);

  const handleScanComments = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setMomentsMessage(null);

    if (!url.trim()) {
      setErrorMessage('Paste a YouTube URL first, then scan comments.');
      return;
    }

    setScanning(true);
    setMoments([]);
    setSelectedRank(null);

    try {
      const res = await fetch('/api/studio/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim(),
          mode: 'cluster',
          top_n: 8,
          duration_sec: 30,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to scan comments');
      }

      const entries = (data.entries || []) as StudioCommentMoment[];
      setMoments(entries);
      if (entries.length === 0) {
        setMomentsMessage(
          data.message ||
            'No timestamped reaction comments found. Enter start/end manually or try another set.'
        );
      } else {
        setMomentsMessage(
          `Found ${entries.length} moment${entries.length === 1 ? '' : 's'} from ${
            data.scanned ?? '?'
          } comments — pick one to fill the clip window.`
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
    } finally {
      setScanning(false);
    }
  };

  const handleSelectMoment = (moment: StudioCommentMoment) => {
    setSelectedRank(moment.rank);
    setStart(moment.entry_timestamp || start);
    setEnd(moment.end_timestamp || end);
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const selectedMoment =
    selectedRank != null
      ? moments.find((m) => m.rank === selectedRank) ?? null
      : null;

  const handleOpenAsProject = async () => {
    if (!renderClipId || renderPhase !== 'ready') return;
    setOpeningProject(true);
    setErrorMessage(null);
    try {
      let description = '';
      let hookText = '';
      const commentText = selectedMoment?.text?.trim() || '';
      const extras = (selectedMoment?.comments || [])
        .map((c) => c.text)
        .filter(Boolean)
        .slice(0, 6);

      if (commentText || url.trim()) {
        try {
          const capRes = await fetch('/api/studio/caption', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              comment_text: commentText,
              video_title: '',
              entry_timestamp: start,
              extra_comments: extras,
            }),
          });
          const capData = await capRes.json();
          if (capRes.ok && capData.caption) {
            description = String(capData.caption);
            hookText = String(capData.hook_overlay || '').trim();
          }
        } catch {
          // Caption generation is optional; still create the project folder.
        }
      }

      if (description) {
        await fetch(`/api/clips/${encodeURIComponent(renderClipId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ caption: description }),
        }).catch(() => undefined);
      }

      const projectName = `Clip ${start}–${end}`;
      const project = await createProject({
        name: projectName,
        description,
        source_clip_id: renderClipId,
        asset_name: `clip-${renderClipId}.mp4`,
        timeline: hookText
          ? {
              captions: [
                {
                  id: `cap_${Date.now().toString(36)}`,
                  text: hookText,
                  start: 0,
                  duration: 3,
                },
              ],
            }
          : undefined,
      });

      setSuccessMessage('Project folder created — opening Editor…');
      router.push(`/editor?projectId=${encodeURIComponent(project.id)}`);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setOpeningProject(false);
    }
  };

  useEffect(() => {
    if (!renderClipId || renderPhase !== 'rendering') return;

    let cancelled = false;
    const startedAt = Date.now();
    const poll = async () => {
      try {
        const res = await fetch(`/api/clips/${encodeURIComponent(renderClipId)}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (cancelled) return;

        const clip = data.clip;
        if (data.success && (clip?.storage_url || clip?.ready || clip?.download_url)) {
          setRenderPhase('ready');
          setDownloadUrl(clip.download_url || `/api/clips/${renderClipId}/download`);
          setSuccessMessage(
            'Clip ready — download the MP4, or open it as a project folder (saves description + media).'
          );
          return;
        }

        if (clip?.render_status === 'failed') {
          let detail = (clip.render_error || 'Render failed on the backend.').trim();
          if (detail.includes('Traceback') || detail.includes('File "')) {
            const lines = detail
              .split('\n')
              .map((l: string) => l.trim())
              .filter(Boolean);
            const useful =
              [...lines].reverse().find(
                (l: string) =>
                  l.startsWith('RuntimeError:') ||
                  l.startsWith('ERROR:') ||
                  l.includes('ERROR:') ||
                  l.startsWith('Download failed')
              ) || lines[lines.length - 1];
            detail = (useful || detail).replace(/^RuntimeError:\s*/, '');
          }
          setRenderPhase('failed');
          setErrorMessage(`Render failed: ${detail.slice(0, 400)}`);
          setSuccessMessage(null);
          return;
        }

        if (Date.now() - startedAt > 8 * 60 * 1000) {
          setRenderPhase('failed');
          setErrorMessage(
            'Render timed out after 8 minutes. Check the backend terminal for yt-dlp/FFmpeg errors.'
          );
          setSuccessMessage(null);
        }
      } catch {
        // keep polling
      }
    };

    poll();
    const interval = setInterval(poll, 3000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [renderClipId, renderPhase]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setRenderClipId(null);
    setDownloadUrl(null);
    setRenderPhase('idle');

    if (!url.trim()) {
      setErrorMessage('Please enter a YouTube video URL.');
      return;
    }
    if (!start.trim() || !end.trim()) {
      setErrorMessage('Please enter start and end timestamps.');
      return;
    }

    setSubmitting(true);

    try {
      const payload = {
        url: url.trim(),
        start: start.trim(),
        end: end.trim(),
        title: '',
        caption: '',
        tags: [],
      };

      const res = await fetch('/api/clips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to create clip');
      }

      const clipId = data.clip?.id as string | undefined;
      if (!clipId) {
        throw new Error('Clip created but no id returned');
      }

      setRenderClipId(clipId);

      if (data.render_status === 'ready') {
        setRenderPhase('ready');
        setDownloadUrl(`/api/clips/${clipId}/download`);
        setSuccessMessage(
          'Clip ready — download the MP4, or open it as a project folder (saves description + media).'
        );
      } else if (data.render_status === 'rendering') {
        setRenderPhase('rendering');
        setSuccessMessage('Rendering a clean clip (no text overlay)…');
      } else {
        setRenderPhase('failed');
        setErrorMessage(
          data.message ||
            'Clip saved, but rendering did not start. Check that the poster backend is reachable.'
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      setRenderPhase('failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex flex-1 flex-col max-w-5xl w-full p-4 sm:p-6 space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-purple-400" />
          <span>YouTube Clip</span>
        </h1>
        <p className="text-xs text-gray-400 mt-1">
          Cut a moment from a DJ set and download a clean MP4 — add hooks and edit in the Editor.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleSubmit} className="lg:col-span-7 space-y-5">
          <div className="rounded-2xl border border-[#1e1e2d] bg-[#12121a] p-4 sm:p-5 space-y-4">
            <h3 className="text-xs font-bold text-gray-300 flex items-center gap-1.5 uppercase tracking-wider">
              <Video className="h-4 w-4 text-red-400" />
              <span>DJ Set &amp; Moment</span>
            </h3>

            <div>
              <label className="block text-xs font-medium text-gray-300 mb-1">YouTube URL</label>
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                required
                className="w-full rounded-xl border border-[#252538] bg-[#181824] px-3.5 py-2.5 text-xs text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500 transition"
              />
              {duplicateWarning && (
                <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-300">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{duplicateWarning}</span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleScanComments}
              disabled={scanning || !url.trim()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-purple-500/35 bg-purple-600/15 py-2.5 text-xs font-semibold text-purple-100 hover:bg-purple-600/25 transition disabled:opacity-50"
            >
              {scanning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )}
              <span>
                {scanning ? 'Scanning comments…' : 'Find clip moments from comments'}
              </span>
            </button>

            {(momentsMessage || moments.length > 0) && (
              <div className="space-y-2">
                {momentsMessage && (
                  <p className="text-[11px] text-gray-400 flex items-start gap-1.5">
                    <MessageSquare className="h-3.5 w-3.5 mt-0.5 shrink-0 text-purple-400" />
                    <span>{momentsMessage}</span>
                  </p>
                )}

                {moments.length > 0 && (
                  <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
                    {moments.map((m) => {
                      const active = selectedRank === m.rank;
                      return (
                        <button
                          key={m.rank}
                          type="button"
                          onClick={() => handleSelectMoment(m)}
                          className={`w-full text-left rounded-xl border p-2.5 transition ${
                            active
                              ? 'border-purple-500/50 bg-purple-600/20'
                              : 'border-[#252538] bg-[#181824] hover:border-purple-500/30 hover:bg-[#1e1e2d]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px] text-gray-500 mb-1">
                            <span className="font-mono text-purple-300">
                              {m.entry_timestamp} → {m.end_timestamp}
                              {m.duration_sec ? ` · ${m.duration_sec}s` : ''}
                            </span>
                            <span className="flex items-center gap-0.5 text-amber-400 font-medium">
                              <Flame className="h-2.5 w-2.5" />
                              {m.likes_label || m.like_count || m.likes || 0}
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-200 line-clamp-2 leading-relaxed">
                            &ldquo;{m.text}&rdquo;
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">
                  Start Time (HH:MM:SS)
                </label>
                <input
                  type="text"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                  placeholder="00:15:00"
                  required
                  className="w-full rounded-xl border border-[#252538] bg-[#181824] px-3.5 py-2.5 font-mono text-xs text-white focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500 transition"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">
                  End Time (HH:MM:SS)
                </label>
                <input
                  type="text"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                  placeholder="00:15:30"
                  required
                  className="w-full rounded-xl border border-[#252538] bg-[#181824] px-3.5 py-2.5 font-mono text-xs text-white focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500 transition"
                />
              </div>
            </div>

            {duration !== null && (
              <div className="flex items-center gap-1.5 text-[11px] text-purple-300">
                <Clock className="h-3.5 w-3.5" />
                <span>
                  Clip duration: <strong className="font-mono">{duration}s</strong>
                </span>
              </div>
            )}
          </div>

          {errorMessage && (
            <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
              {renderPhase === 'rendering' ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              )}
              <span>{successMessage}</span>
            </div>
          )}

          {renderPhase === 'ready' && downloadUrl && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void handleOpenAsProject()}
                disabled={openingProject}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 py-3.5 text-sm font-bold text-white shadow-xl shadow-violet-600/30 hover:from-violet-500 hover:to-fuchsia-500 transition disabled:opacity-50"
              >
                {openingProject ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FolderPlus className="h-4 w-4" />
                )}
                <span>
                  {openingProject
                    ? 'Creating project…'
                    : 'Open as Project Folder'}
                </span>
              </button>
              <a
                href={downloadUrl}
                download
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-600/15 py-3 text-sm font-bold text-emerald-100 hover:bg-emerald-600/25 transition"
              >
                <Download className="h-4 w-4" />
                <span>Download Clip MP4</span>
              </a>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || renderPhase === 'rendering'}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 py-3.5 text-sm font-bold text-white shadow-xl shadow-purple-600/30 hover:from-purple-500 hover:to-indigo-500 transition active:scale-98 disabled:opacity-50"
          >
            {submitting || renderPhase === 'rendering' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span>
              {submitting
                ? 'Starting render…'
                : renderPhase === 'rendering'
                  ? 'Rendering…'
                  : renderPhase === 'ready'
                    ? 'Render Another Clip'
                    : 'Create & Download Clip'}
            </span>
          </button>
        </form>

        <div className="lg:col-span-5 space-y-4">
          <div className="sticky top-20 rounded-2xl border border-[#1e1e2d] bg-[#12121a] p-5 space-y-4">
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
              <Palette className="h-4 w-4 text-purple-400" />
              <span>Clip preview</span>
            </h3>

            <div className="relative mx-auto aspect-[9/16] w-full max-w-[280px] rounded-2xl border border-[#252538] bg-black shadow-2xl overflow-hidden">
              {embedSrc ? (
                <iframe
                  key={`${youtubeId}-${startSec}-${endSec}`}
                  src={embedSrc}
                  title="YouTube clip preview"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="absolute inset-0 h-full w-full border-0"
                />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-b from-gray-900 via-purple-950/40 to-black p-4 text-center">
                  <Video className="h-8 w-8 text-gray-600" />
                  <p className="text-[11px] text-gray-500">
                    Paste a YouTube URL to embed the set here.
                  </p>
                </div>
              )}

              <div className="absolute top-2 left-2 z-10 flex items-center gap-1 rounded-full bg-black/75 backdrop-blur-md px-2 py-1 text-[10px] font-semibold text-white border border-white/10">
                <Clock className="h-3 w-3 text-purple-400" />
                <span className="font-mono">
                  {start} → {end}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-[#1e1e2d] bg-[#181824] p-3 text-[11px] text-gray-400 space-y-1">
              <div className="flex justify-between">
                <span>Window:</span>
                <span className="text-gray-200 font-mono">
                  {start} → {end}
                  {duration != null ? ` (${duration}s)` : ''}
                </span>
              </div>
              <p className="pt-1 text-[10px] text-gray-500 border-t border-[#252538]">
                Open as Project saves a description and a folder you can reopen in the Editor later.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
