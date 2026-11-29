'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Clock,
  Video,
  Download,
  AlertCircle,
  CheckCircle2,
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
import { authHeaders } from '@/lib/authHeaders';
import { createProject } from '@/lib/projects';
import {
  STUDIO_AUTO_TAGS,
  appendStudioAutoTags,
  studioAutoTagsForStorage,
} from '@/lib/studioAutoTags';
import type { StudioCommentMoment } from '@/types';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Panel } from '@/components/ui/Panel';
import { cn } from '@/lib/cn';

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
          headers: await authHeaders({ 'Content-Type': 'application/json' }),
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
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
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
            headers: await authHeaders({ 'Content-Type': 'application/json' }),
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

      description = appendStudioAutoTags(description);

      if (description) {
        await fetch(`/api/clips/${encodeURIComponent(renderClipId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            caption: description,
            tags: studioAutoTagsForStorage(),
          }),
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
      router.push(`/projects/${encodeURIComponent(project.id)}`);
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
        tags: studioAutoTagsForStorage(),
      };

      const res = await fetch('/api/clips', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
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
    <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8 space-y-1.5 sm:mb-10">
        <Link
          href="/projects"
          className="text-[11px] font-medium text-[var(--bd-text-faint)] transition hover:text-[var(--bd-text-muted)]"
        >
          ← Projects
        </Link>
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[var(--bd-text)] sm:text-3xl">
          Import from YouTube
        </h1>
        <p className="max-w-lg text-sm text-[var(--bd-text-muted)]">
          Cut a moment from a DJ set and download a clean MP4 — add hooks and edit in the
          workspace.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
        <form onSubmit={handleSubmit} className="space-y-4 lg:col-span-7">
          <Panel className="space-y-4">
            <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-[var(--bd-text)]">
              Set & moment
            </h2>

            <div className="space-y-2">
              <label className="text-xs font-medium text-[var(--bd-text-muted)]">
                YouTube URL
              </label>
              <Input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                required
              />
              {duplicateWarning && (
                <div className="flex items-center gap-1.5 border border-[var(--bd-warning)]/25 bg-[var(--bd-warning)]/10 px-3 py-2 text-[11px] text-[var(--bd-warning)]">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{duplicateWarning}</span>
                </div>
              )}
            </div>

            <Button
              type="button"
              variant="secondary"
              className="w-full gap-1.5"
              onClick={() => void handleScanComments()}
              disabled={scanning || !url.trim()}
            >
              {scanning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )}
              {scanning ? 'Scanning comments…' : 'Find moments from comments'}
            </Button>

            {(momentsMessage || moments.length > 0) && (
              <div className="space-y-2">
                {momentsMessage && (
                  <p className="flex items-start gap-1.5 text-[11px] text-[var(--bd-text-faint)]">
                    <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--bd-accent)]" />
                    <span>{momentsMessage}</span>
                  </p>
                )}

                {moments.length > 0 && (
                  <div className="max-h-56 space-y-1.5 overflow-y-auto">
                    {moments.map((m) => {
                      const active = selectedRank === m.rank;
                      return (
                        <button
                          key={m.rank}
                          type="button"
                          onClick={() => handleSelectMoment(m)}
                          className={cn(
                            'w-full rounded-sm border p-2.5 text-left transition',
                            active
                              ? 'border-[var(--bd-accent-border)] bg-[var(--bd-accent-dim)]'
                              : 'border-[var(--bd-border)] bg-[var(--bd-bg)] hover:border-[var(--bd-text-faint)]'
                          )}
                        >
                          <div className="mb-1 flex items-center justify-between gap-2 text-[10px] text-[var(--bd-text-faint)]">
                            <span className="font-mono text-[var(--bd-accent)]">
                              {m.entry_timestamp} → {m.end_timestamp}
                              {m.duration_sec ? ` · ${m.duration_sec}s` : ''}
                            </span>
                            <span className="flex items-center gap-0.5 font-medium text-[var(--bd-warning)]">
                              <Flame className="h-2.5 w-2.5" />
                              {m.likes_label || m.like_count || m.likes || 0}
                            </span>
                          </div>
                          <p className="line-clamp-2 text-[11px] leading-relaxed text-[var(--bd-text-muted)]">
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
              <div className="space-y-2">
                <label className="text-xs font-medium text-[var(--bd-text-muted)]">
                  Start (HH:MM:SS)
                </label>
                <Input
                  type="text"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                  placeholder="00:15:00"
                  required
                  className="font-mono"
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-medium text-[var(--bd-text-muted)]">
                  End (HH:MM:SS)
                </label>
                <Input
                  type="text"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                  placeholder="00:15:30"
                  required
                  className="font-mono"
                />
              </div>
            </div>

            {duration !== null && (
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--bd-accent)]">
                <Clock className="h-3.5 w-3.5" />
                <span>
                  Duration:{' '}
                  <strong className="font-mono font-medium">{duration}s</strong>
                </span>
              </div>
            )}
          </Panel>

          {errorMessage && (
            <div className="flex items-center gap-2 rounded-sm border border-[var(--bd-danger)]/30 bg-[var(--bd-danger-dim)] px-3 py-2.5 text-xs text-[var(--bd-danger)]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="flex items-center gap-2 rounded-sm border border-[var(--bd-accent-border)] bg-[var(--bd-accent-dim)] px-3 py-2.5 text-xs text-[var(--bd-accent)]">
              {renderPhase === 'rendering' ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              )}
              <span>{successMessage}</span>
            </div>
          )}

          {renderPhase === 'ready' && downloadUrl && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="primary"
                className="flex-1 gap-1.5"
                onClick={() => void handleOpenAsProject()}
                disabled={openingProject}
              >
                {openingProject ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FolderPlus className="h-4 w-4" />
                )}
                {openingProject ? 'Creating project…' : 'Open as project'}
              </Button>
              <a
                href={downloadUrl}
                download
                className={cn(
                  'inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-sm border border-[var(--bd-border)]',
                  'bg-[var(--bd-surface-2)] px-3.5 text-sm font-medium text-[var(--bd-text)]',
                  'transition hover:border-[var(--bd-text-faint)]'
                )}
              >
                <Download className="h-4 w-4" />
                Download MP4
              </a>
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            className="w-full gap-1.5"
            disabled={submitting || renderPhase === 'rendering'}
          >
            {submitting || renderPhase === 'rendering' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            {submitting
              ? 'Starting render…'
              : renderPhase === 'rendering'
                ? 'Rendering…'
                : renderPhase === 'ready'
                  ? 'Render another clip'
                  : 'Create & download clip'}
          </Button>
        </form>

        <div className="lg:col-span-5">
          <Panel className="sticky top-20 space-y-4">
            <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-[var(--bd-text)]">
              Preview
            </h2>

            <div className="relative mx-auto aspect-[9/16] w-full max-w-[280px] overflow-hidden rounded-sm border border-[var(--bd-border)] bg-black">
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
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[var(--bd-bg)] p-4 text-center">
                  <Video className="h-8 w-8 text-[var(--bd-text-faint)] opacity-50" />
                  <p className="text-[11px] text-[var(--bd-text-faint)]">
                    Paste a YouTube URL to preview the set.
                  </p>
                </div>
              )}

              <div className="absolute left-2 top-2 z-10 flex items-center gap-1 border border-[var(--bd-border)] bg-[var(--bd-bg)]/90 px-2 py-1 text-[10px] font-medium text-[var(--bd-text)] backdrop-blur-sm">
                <Clock className="h-3 w-3 text-[var(--bd-accent)]" />
                <span className="font-mono">
                  {start} → {end}
                </span>
              </div>
            </div>

            <div className="space-y-1 border-t border-[var(--bd-border-subtle)] pt-3 text-[11px] text-[var(--bd-text-faint)]">
              <div className="flex justify-between gap-3">
                <span>Window</span>
                <span className="font-mono text-[var(--bd-text-muted)]">
                  {start} → {end}
                  {duration != null ? ` (${duration}s)` : ''}
                </span>
              </div>
              <div className="flex justify-between gap-3 pt-1">
                <span>Auto tags</span>
                <span className="text-right text-[var(--bd-text-muted)]">
                  {STUDIO_AUTO_TAGS.join(' ')}
                </span>
              </div>
              <p className="pt-1 leading-relaxed">
                Open as project saves a description and a folder you can reopen in the
                editor later. Auto tags are appended to the caption.
              </p>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
