'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChevronDown,
  Clock,
  Video,
  Download,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Search,
  FolderPlus,
  LayoutTemplate,
  Library,
  ThumbsUp,
} from 'lucide-react';
import {
  parseTimeToSeconds,
  extractYoutubeId,
  youtubeEmbedUrl,
} from '@/lib/config';
import { useAuth } from '@/lib/auth';
import { authHeaders } from '@/lib/authHeaders';
import { canUseYoutubeImport } from '@/lib/internalAccess';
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
import {
  YoutubeDownloadAuthPanel,
  youtubeAuthErrorFromText,
} from '@/components/discover/YoutubeDownloadAuthPanel';
import { cn } from '@/lib/cn';

type OutcomeMode = 'templates' | 'project';

type CatalogVideo = {
  video_id?: string;
  title?: string;
  channel?: string;
  url?: string;
  thumbnail?: string;
};

type CatalogStatus = {
  state: 'idle' | 'adding' | 'ok' | 'error';
  /** Braindance response `status` (e.g. "added"). */
  result?: string;
  video?: CatalogVideo;
  storedTotal?: number;
  message?: string;
};

export default function StudioPage() {
  const router = useRouter();
  const auth = useAuth();
  const showCatalogToggle = canUseYoutubeImport(auth.user?.email);
  const [url, setUrl] = useState('');
  const [start, setStart] = useState('00:00:00');
  const [end, setEnd] = useState('00:00:30');
  const [outcomeMode, setOutcomeMode] = useState<OutcomeMode>('templates');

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
  const [selectedRanks, setSelectedRanks] = useState<Set<number>>(new Set());

  const [hasActiveTemplate, setHasActiveTemplate] = useState(false);
  const [processingLibrary, setProcessingLibrary] = useState(false);
  const [pollingIds, setPollingIds] = useState<string[]>([]);
  const [libraryReadyCount, setLibraryReadyCount] = useState(0);
  const [forceYoutubeAuth, setForceYoutubeAuth] = useState(false);
  const [catalogStatus, setCatalogStatus] = useState<CatalogStatus>({
    state: 'idle',
  });
  const [showManualWindow, setShowManualWindow] = useState(false);

  const noteDownloadError = useCallback((msg: string) => {
    setErrorMessage(msg);
    if (youtubeAuthErrorFromText(msg)) setForceYoutubeAuth(true);
  }, []);

  const handleAuthOk = useCallback(() => {
    setForceYoutubeAuth(false);
    setErrorMessage((prev) => (youtubeAuthErrorFromText(prev) ? null : prev));
  }, []);

  // A previous result belongs to the previous URL — clear it when the URL changes.
  useEffect(() => {
    setCatalogStatus({ state: 'idle' });
  }, [url]);

  const startSec = parseTimeToSeconds(start);
  const endSec = parseTimeToSeconds(end);
  const duration =
    startSec !== null && endSec !== null && endSec > startSec ? endSec - startSec : null;
  const youtubeId = extractYoutubeId(url);
  const embedSrc = youtubeEmbedUrl(url, startSec, endSec);
  const selectedCount = selectedRanks.size;

  const loadActiveTemplateFlag = useCallback(async () => {
    try {
      const res = await fetch('/api/templates', {
        cache: 'no-store',
        headers: await authHeaders(),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        setHasActiveTemplate(false);
        return false;
      }
      const rows = (data.templates || []) as Array<{
        active?: boolean;
        ready?: boolean;
      }>;
      const ok = rows.some((t) => t.active && t.ready);
      setHasActiveTemplate(ok);
      return ok;
    } catch {
      setHasActiveTemplate(false);
      return false;
    }
  }, []);

  useEffect(() => {
    void loadActiveTemplateFlag();
  }, [loadActiveTemplateFlag]);

  useEffect(() => {
    setMoments([]);
    setMomentsMessage(null);
    setSelectedRank(null);
    setSelectedRanks(new Set());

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

  useEffect(() => {
    if (pollingIds.length === 0) return;

    let cancelled = false;
    const poll = async () => {
      const still: string[] = [];
      let newlyReady = 0;
      for (const id of pollingIds) {
        try {
          const res = await fetch(`/api/review/${encodeURIComponent(id)}`, {
            cache: 'no-store',
            headers: await authHeaders(),
          });
          const data = await res.json();
          if (cancelled) return;
          const status = String(data.candidate?.status || data.status || '').toLowerCase();
          if (status === 'queued') {
            newlyReady += 1;
            continue;
          }
          if (status === 'failed' || status === 'awaiting_review') {
            const err =
              data.candidate?.error_message ||
              data.error ||
              'Render failed — check Templates and try again.';
            noteDownloadError(String(err).slice(0, 400));
            continue;
          }
          still.push(id);
        } catch {
          still.push(id);
        }
      }
      if (cancelled) return;
      if (newlyReady > 0) {
        setLibraryReadyCount((n) => n + newlyReady);
        setSuccessMessage(
          newlyReady === 1
            ? 'Ready in Library — open it to pick the template variant.'
            : `${newlyReady} clips ready in Library — open it to pick template variants.`
        );
      }
      setPollingIds(still);
    };

    void poll();
    const interval = setInterval(() => void poll(), 4000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [pollingIds, noteDownloadError]);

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
    setSelectedRanks(new Set());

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
        setMomentsMessage(null);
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

  const onMomentRowClick = (moment: StudioCommentMoment) => {
    if (outcomeMode !== 'templates') {
      handleSelectMoment(moment);
      return;
    }

    const wasSelected = selectedRanks.has(moment.rank);
    if (wasSelected) {
      setSelectedRanks((prev) => {
        const next = new Set(prev);
        next.delete(moment.rank);
        return next;
      });
      if (selectedRank === moment.rank) {
        setSelectedRank(null);
      }
      return;
    }

    setSelectedRanks((prev) => new Set(prev).add(moment.rank));
    handleSelectMoment(moment);
  };

  const selectedMoment =
    selectedRank != null
      ? moments.find((m) => m.rank === selectedRank) ?? null
      : null;

  const previewMoment = useMemo(() => {
    if (selectedRank != null) {
      const focused = moments.find((m) => m.rank === selectedRank);
      if (focused) return focused;
    }
    const s = start.trim();
    const e = end.trim();
    if (!s || !e) return null;
    return (
      moments.find((m) => m.entry_timestamp === s && m.end_timestamp === e) ??
      null
    );
  }, [moments, selectedRank, start, end]);

  const previewLikesLabel = previewMoment
    ? previewMoment.likes_label ||
      String(previewMoment.like_count || previewMoment.likes || '').trim() ||
      null
    : null;

  const buildMomentsPayload = () => {
    if (selectedRanks.size > 0) {
      return moments
        .filter((m) => selectedRanks.has(m.rank))
        .map((m) => ({
          start: m.entry_timestamp,
          end: m.end_timestamp,
          text: m.text,
          comments: (m.comments || []).map((c) => ({ text: c.text })),
        }));
    }
    return [
      {
        start: start.trim(),
        end: end.trim(),
        text: selectedMoment?.text || '',
        comments: (selectedMoment?.comments || []).map((c) => ({ text: c.text })),
      },
    ];
  };

  /** Manual: POST the URL to the Braindance catalog and show the response. */
  const addSetToCatalog = async (videoUrl: string): Promise<void> => {
    if (!showCatalogToggle) return;
    if (!videoUrl.trim()) {
      setCatalogStatus({ state: 'error', message: 'Paste a YouTube URL first.' });
      return;
    }
    setCatalogStatus({ state: 'adding' });
    try {
      const res = await fetch('/api/braindance/dj-sets/add', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ video_link: videoUrl.trim() }),
      });
      const raw = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      } catch {
        // non-JSON body (e.g. platform timeout / 404 HTML)
      }
      if (!res.ok || data.success === false) {
        const msg =
          (typeof data.error === 'string' && data.error) ||
          (typeof data.detail === 'string' && data.detail) ||
          `Catalog add failed (HTTP ${res.status})`;
        setCatalogStatus({ state: 'error', message: msg.slice(0, 240) });
        return;
      }
      setCatalogStatus({
        state: 'ok',
        result: typeof data.status === 'string' ? data.status : 'added',
        video:
          data.video && typeof data.video === 'object'
            ? (data.video as CatalogVideo)
            : undefined,
        storedTotal:
          typeof data.stored_total === 'number' ? data.stored_total : undefined,
      });
    } catch (err: unknown) {
      setCatalogStatus({
        state: 'error',
        message: (err instanceof Error ? err.message : String(err)).slice(0, 240),
      });
    }
  };

  const handleProcessToLibrary = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setLibraryReadyCount(0);

    if (!url.trim()) {
      setErrorMessage('Please enter a YouTube video URL.');
      return;
    }

    if (moments.length > 0 && selectedRanks.size === 0) {
      setErrorMessage('Select at least one moment from the list.');
      return;
    }

    const momentsPayload = buildMomentsPayload();
    if (
      momentsPayload.some(
        (m) => !String(m.start || '').trim() || !String(m.end || '').trim()
      )
    ) {
      setErrorMessage('Please enter start and end timestamps, or select moments.');
      return;
    }

    const ok = await loadActiveTemplateFlag();
    if (!ok) {
      setErrorMessage(
        'Turn on an active template in Templates first, then process here.'
      );
      return;
    }

    setProcessingLibrary(true);
    try {
      const res = await fetch('/api/studio/process-to-library', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          url: url.trim(),
          moments: momentsPayload,
          process: true,
          generate_caption: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || data.detail || 'Failed to process');
      }

      const candidates = (data.candidates || []) as Array<{ id?: string }>;
      const ids = candidates.map((c) => String(c.id || '')).filter(Boolean);
      if (ids.length) {
        setPollingIds((prev) => Array.from(new Set([...prev, ...ids])));
      }
      const base =
        data.message ||
        `Processing ${ids.length || momentsPayload.length} moment(s) — watch Library for results.`;
      setSuccessMessage(base);
      setSelectedRanks(new Set());
    } catch (err: unknown) {
      noteDownloadError(err instanceof Error ? err.message : String(err));
    } finally {
      setProcessingLibrary(false);
    }
  };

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
          noteDownloadError(`Render failed: ${detail.slice(0, 400)}`);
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
  }, [renderClipId, renderPhase, noteDownloadError]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (outcomeMode === 'templates') {
      await handleProcessToLibrary();
      return;
    }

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
      noteDownloadError(msg);
      setRenderPhase('failed');
    } finally {
      setSubmitting(false);
    }
  };

  const busy =
    submitting || processingLibrary || renderPhase === 'rendering';
  const waitingOnLibrary = pollingIds.length > 0;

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
      </div>

      <YoutubeDownloadAuthPanel
        forceOpen={
          forceYoutubeAuth ||
          (Boolean(errorMessage) && youtubeAuthErrorFromText(errorMessage))
        }
        onAuthOk={handleAuthOk}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
        <form onSubmit={handleSubmit} className="space-y-4 lg:col-span-7">
          <Panel className="space-y-3">
            <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-[var(--bd-text)]">
              Outcome
            </h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setOutcomeMode('templates')}
                className={cn(
                  'rounded-sm border p-3 text-left transition',
                  outcomeMode === 'templates'
                    ? 'border-[var(--bd-accent-border)] bg-[var(--bd-accent-dim)]'
                    : 'border-[var(--bd-border)] bg-[var(--bd-bg)] hover:border-[var(--bd-text-faint)]'
                )}
              >
                <span className="flex items-center gap-1.5 text-sm font-medium text-[var(--bd-text)]">
                  <LayoutTemplate className="h-3.5 w-3.5 text-[var(--bd-accent)]" />
                  Templates → Library
                </span>
                <span className="mt-1 block text-[11px] leading-relaxed text-[var(--bd-text-faint)]">
                  Same as Discover Process — final shorts land in Library per active
                  template.
                </span>
              </button>
              <button
                type="button"
                onClick={() => setOutcomeMode('project')}
                className={cn(
                  'rounded-sm border p-3 text-left transition',
                  outcomeMode === 'project'
                    ? 'border-[var(--bd-accent-border)] bg-[var(--bd-accent-dim)]'
                    : 'border-[var(--bd-border)] bg-[var(--bd-bg)] hover:border-[var(--bd-text-faint)]'
                )}
              >
                <span className="flex items-center gap-1.5 text-sm font-medium text-[var(--bd-text)]">
                  <FolderPlus className="h-3.5 w-3.5 text-[var(--bd-accent)]" />
                  Clean project
                </span>
                <span className="mt-1 block text-[11px] leading-relaxed text-[var(--bd-text-faint)]">
                  Render a clean MP4 and open it in the editor (no template bake).
                </span>
              </button>
            </div>
            {outcomeMode === 'templates' && !hasActiveTemplate && (
              <p className="text-[11px] text-[var(--bd-text-faint)]">
                No active template —{' '}
                <Link
                  href="/templates"
                  className="text-[var(--bd-accent)] underline-offset-2 hover:underline"
                >
                  turn one on in Templates
                </Link>{' '}
                first.
              </p>
            )}
          </Panel>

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

            <div className="space-y-2">
              <div
                className={cn(
                  'grid grid-cols-1 gap-2',
                  showCatalogToggle && 'sm:grid-cols-2'
                )}
              >
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => void handleScanComments()}
                  disabled={scanning || !url.trim()}
                >
                  {scanning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  {scanning ? 'Scanning…' : 'Find moments'}
                </Button>

                {showCatalogToggle && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => void addSetToCatalog(url)}
                    disabled={catalogStatus.state === 'adding' || !url.trim()}
                  >
                    {catalogStatus.state === 'adding' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Library className="h-3.5 w-3.5" />
                    )}
                    {catalogStatus.state === 'adding'
                      ? 'Adding…'
                      : 'Add to catalog'}
                  </Button>
                )}
              </div>

              {showCatalogToggle && catalogStatus.state === 'ok' && (
                <p className="flex items-center gap-1.5 text-[11px] text-[var(--bd-accent)]">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="min-w-0 truncate">
                    <span className="font-medium capitalize">
                      {catalogStatus.result || 'added'}
                    </span>
                    {catalogStatus.video?.title
                      ? ` · ${catalogStatus.video.title}`
                      : ''}
                    {typeof catalogStatus.storedTotal === 'number'
                      ? ` · ${catalogStatus.storedTotal} in catalog`
                      : ''}
                  </span>
                </p>
              )}
              {showCatalogToggle && catalogStatus.state === 'error' && (
                <p className="flex items-start gap-1.5 text-[11px] text-[var(--bd-danger)]">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>Catalog add failed: {catalogStatus.message}</span>
                </p>
              )}
            </div>

            {(momentsMessage || moments.length > 0) && (
              <div className="space-y-2">
                {momentsMessage && (
                  <p className="text-[11px] text-[var(--bd-text-faint)]">{momentsMessage}</p>
                )}

                {moments.length > 0 && (
                  <ul className="max-h-52 divide-y divide-[var(--bd-border-subtle)] overflow-y-auto rounded-sm border border-[var(--bd-border-subtle)]">
                    {moments.map((m) => {
                      const checked = selectedRanks.has(m.rank);
                      return (
                        <li key={m.rank}>
                          <button
                            type="button"
                            onClick={() => onMomentRowClick(m)}
                            className={cn(
                              'flex w-full items-center gap-2 px-2.5 py-2 text-left text-[11px] transition hover:bg-[var(--bd-surface-2)]',
                              checked && 'bg-[var(--bd-accent)]/5'
                            )}
                          >
                            <span
                              className={cn(
                                'shrink-0 font-mono tabular-nums',
                                checked
                                  ? 'text-[var(--bd-accent)]'
                                  : 'text-[var(--bd-text-muted)]'
                              )}
                            >
                              {m.entry_timestamp}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[var(--bd-text-faint)]">
                              {m.text}
                            </span>
                            {outcomeMode === 'templates' && (
                              <span
                                className={cn(
                                  'h-2 w-2 shrink-0 rounded-full border',
                                  checked
                                    ? 'border-[var(--bd-accent)] bg-[var(--bd-accent)]'
                                    : 'border-[var(--bd-border)] bg-transparent'
                                )}
                                aria-hidden
                              />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            <div className="border-t border-[var(--bd-border-subtle)] pt-3">
              <button
                type="button"
                onClick={() => setShowManualWindow((v) => !v)}
                className="flex w-full items-center justify-between gap-2 rounded-sm py-1 text-left text-[11px] text-[var(--bd-text-muted)] transition hover:text-[var(--bd-text)]"
                aria-expanded={showManualWindow}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--bd-accent)]" />
                  <span className="font-medium text-[var(--bd-text)]">
                    Manual clip window
                  </span>
                  {!showManualWindow && (
                    <span className="truncate font-mono text-[var(--bd-text-faint)]">
                      {start}
                      {duration != null ? ` · ${duration}s` : ''}
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={cn(
                    'h-4 w-4 shrink-0 text-[var(--bd-text-faint)] transition-transform',
                    showManualWindow && 'rotate-180'
                  )}
                />
              </button>

              {showManualWindow && (
                <div className="mt-3 space-y-3">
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
                        {outcomeMode === 'templates' && selectedCount > 1
                          ? ` · processing ${selectedCount} selected`
                          : null}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </Panel>

          {errorMessage && (
            <div className="flex items-center gap-2 rounded-sm border border-[var(--bd-danger)]/30 bg-[var(--bd-danger-dim)] px-3 py-2.5 text-xs text-[var(--bd-danger)]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="flex flex-col gap-2 rounded-sm border border-[var(--bd-accent-border)] bg-[var(--bd-accent-dim)] px-3 py-2.5 text-xs text-[var(--bd-accent)]">
              <div className="flex items-center gap-2">
                {busy || waitingOnLibrary ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                )}
                <span>{successMessage}</span>
              </div>
              {(waitingOnLibrary || libraryReadyCount > 0) && (
                <Link
                  href="/library"
                  className="inline-flex items-center gap-1.5 font-medium underline-offset-2 hover:underline"
                >
                  <Library className="h-3.5 w-3.5" />
                  Open Library
                  {libraryReadyCount > 0
                    ? ` (${libraryReadyCount} ready)`
                    : ' (processing…)'}
                </Link>
              )}
            </div>
          )}

          {outcomeMode === 'project' && renderPhase === 'ready' && downloadUrl && (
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
            disabled={busy}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : outcomeMode === 'templates' ? (
              <LayoutTemplate className="h-4 w-4" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            {outcomeMode === 'templates'
              ? processingLibrary
                ? 'Processing…'
                : selectedCount > 1
                  ? `Process ${selectedCount} with templates`
                  : 'Process with templates'
              : submitting
                ? 'Starting render…'
                : renderPhase === 'rendering'
                  ? 'Rendering…'
                  : renderPhase === 'ready'
                    ? 'Render another clip'
                    : 'Create & download clip'}
          </Button>
        </form>

        <div className="flex min-h-0 flex-col lg:col-span-5">
          <Panel className="sticky top-20 flex flex-1 flex-col items-center gap-3">
            <div className="flex w-full items-center justify-between gap-3">
              <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-[var(--bd-text)]">
                Preview
              </h2>
              {previewLikesLabel ? (
                <span
                  className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-[var(--bd-text-muted)]"
                  title="Comment likes"
                >
                  <ThumbsUp className="h-3 w-3 text-[var(--bd-text-faint)]" />
                  {previewLikesLabel}
                </span>
              ) : null}
            </div>

            <div className="relative mx-auto h-[min(72vh,40rem)] w-[min(100%,calc(min(72vh,40rem)*9/16))] overflow-hidden rounded-sm border border-[var(--bd-border)] bg-black">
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
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
