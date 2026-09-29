'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Sparkles,
  Clock,
  Video,
  Send,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Palette,
  Type,
  MessageSquare,
  Flame,
  Loader2,
  Wand2,
  Search,
} from 'lucide-react';
import {
  parseTimeToSeconds,
  extractYoutubeId,
  youtubeEmbedUrl,
  hookOverlayFromCaption,
  DEFAULT_OVERLAY_FONT,
  DEFAULT_OVERLAY_FONT_SIZE,
  DEFAULT_OVERLAY_STYLE,
  DEFAULT_OVERLAY_TEXT_Y,
  OVERLAY_FONTS,
  OVERLAY_STYLES,
  persistOverlayTypography,
  readStoredOverlayFont,
  readStoredOverlayFontSize,
  readStoredOverlayStyle,
  readStoredOverlayTextY,
} from '@/lib/config';
import type { StudioCommentMoment } from '@/types';

const DEFAULT_HOOK = 'THIS DROP HITS DIFFERENT';

export default function StudioPage() {
  const router = useRouter();

  // Form State
  const [url, setUrl] = useState('');
  const [start, setStart] = useState('00:00:00');
  const [end, setEnd] = useState('00:00:30');
  /** On-video hook overlay (burned into the short) — keep short & punchy */
  const [title, setTitle] = useState(DEFAULT_HOOK);
  const [font, setFont] = useState(DEFAULT_OVERLAY_FONT);
  const [textStyle, setTextStyle] = useState(DEFAULT_OVERLAY_STYLE);
  /** Center hook size in the phone preview (px). Also drives side padding. */
  const [fontSize, setFontSize] = useState(DEFAULT_OVERLAY_FONT_SIZE);
  /** Vertical position of hook as % from top (50 = center). */
  const [textY, setTextY] = useState(DEFAULT_OVERLAY_TEXT_Y);
  const [colorGrade, setColorGrade] = useState('none');
  const [layout, setLayout] = useState('fullscreen');
  const [typographyReady, setTypographyReady] = useState(false);
  /** Horizontal inset so larger type still fits the frame */
  const textPadding = Math.max(8, Math.round(40 - fontSize * 0.7));
  const [caption, setCaption] = useState(
    'Insane energy at this Boiler Room set! 🔥 Tag a friend who needs to see this.'
  );
  const [tags, setTags] = useState('DJ,EDM,BoilerRoom,ElectronicMusic');

  useEffect(() => {
    setFont(readStoredOverlayFont());
    setTextStyle(readStoredOverlayStyle());
    setFontSize(readStoredOverlayFontSize());
    setTextY(readStoredOverlayTextY());
    setTypographyReady(true);
  }, []);

  useEffect(() => {
    if (!typographyReady) return;
    persistOverlayTypography(font, textStyle, fontSize, textY);
  }, [font, textStyle, fontSize, textY, typographyReady]);

  // Platforms
  const [ytChecked, setYtChecked] = useState(true);
  const [igChecked, setIgChecked] = useState(true);
  const [ttChecked, setTtChecked] = useState(true);

  // Schedule
  const [scheduleMode, setScheduleMode] = useState<'now' | 'later'>('now');
  const [scheduledAt, setScheduledAt] = useState('');

  // Duplicate Check & Status
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Comment moments + AI caption
  const [moments, setMoments] = useState<StudioCommentMoment[]>([]);
  const [scannedCount, setScannedCount] = useState<number | null>(null);
  const [scannedVideoTitle, setScannedVideoTitle] = useState<string | null>(null);
  const [momentsMessage, setMomentsMessage] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [selectedRank, setSelectedRank] = useState<number | null>(null);
  const [selectedMoment, setSelectedMoment] = useState<StudioCommentMoment | null>(null);
  const [captionBusy, setCaptionBusy] = useState(false);
  const [captionHint, setCaptionHint] = useState<string | null>(null);

  // Duration + embed
  const startSec = parseTimeToSeconds(start);
  const endSec = parseTimeToSeconds(end);
  const duration =
    startSec !== null && endSec !== null && endSec > startSec ? endSec - startSec : null;
  const youtubeId = extractYoutubeId(url);
  const embedSrc = youtubeEmbedUrl(url, startSec, endSec);

  // Duplicate URL check debounce — clear moments when URL changes
  useEffect(() => {
    setMoments([]);
    setScannedCount(null);
    setScannedVideoTitle(null);
    setMomentsMessage(null);
    setSelectedRank(null);
    setSelectedMoment(null);
    setCaptionHint(null);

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
            `This YouTube video already has ${data.clips.length} clip(s) queued or posted in your database.`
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

  const applyCaptionResult = useCallback((data: {
    caption?: string;
    hook_overlay?: string;
    fallback?: boolean;
    error?: string;
    hook_archetype?: string;
  }) => {
    if (data.caption) {
      setCaption(data.caption);
    }
    const hook =
      (data.hook_overlay || '').trim() ||
      (data.caption ? hookOverlayFromCaption(data.caption) : '');
    if (hook) {
      setTitle(hook);
    }
    if (data.fallback) {
      setCaptionHint(
        data.error
          ? `Used fallback caption (${data.error})`
          : 'Used fallback caption (Ollama unavailable)'
      );
    } else {
      setCaptionHint(
        data.hook_archetype
          ? `AI caption + on-video hook ready · ${data.hook_archetype}`
          : 'AI caption + on-video hook ready'
      );
    }
  }, []);

  const generateCaptionForMoment = useCallback(
    async (moment: StudioCommentMoment, videoTitle: string) => {
      setCaptionBusy(true);
      setCaptionHint(null);
      setErrorMessage(null);
      try {
        const extras = (moment.comments || [])
          .map((c) => (c.text || '').trim())
          .filter(Boolean);

        const res = await fetch('/api/studio/caption', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            comment_text: moment.text,
            video_title: videoTitle,
            entry_timestamp: moment.entry_timestamp,
            extra_comments: extras,
          }),
        });
        const data = await res.json();
        if (!res.ok || (!data.success && !data.caption)) {
          throw new Error(data.error || 'Caption generation failed');
        }
        applyCaptionResult(data);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMessage(msg);
      } finally {
        setCaptionBusy(false);
      }
    },
    [applyCaptionResult]
  );

  const handleScanComments = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setCaptionHint(null);
    setMomentsMessage(null);

    if (!url.trim()) {
      setErrorMessage('Paste a YouTube URL first, then scan comments.');
      return;
    }

    setScanning(true);
    setMoments([]);
    setSelectedRank(null);
    setSelectedMoment(null);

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
      setScannedCount(typeof data.scanned === 'number' ? data.scanned : null);
      const vt = (data.video_title as string) || null;
      setScannedVideoTitle(vt);
      // Keep venue/set title as context only — never stuff it into the on-video hook
      if (entries.length === 0) {
        setMomentsMessage(
          data.message ||
            'No timestamped reaction comments found. Enter start/end manually or try another set.'
        );
      } else {
        setMomentsMessage(
          `Found ${entries.length} moment${entries.length === 1 ? '' : 's'} from ${
            data.scanned ?? '?'
          } comments — pick one to fill the clip window and auto-caption.`
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
    } finally {
      setScanning(false);
    }
  };

  const handleSelectMoment = async (moment: StudioCommentMoment) => {
    setSelectedRank(moment.rank);
    setSelectedMoment(moment);
    setStart(moment.entry_timestamp || start);
    setEnd(moment.end_timestamp || end);
    setErrorMessage(null);
    setSuccessMessage(null);

    // Temporary short hook from the comment while Ollama runs
    const tempHook = hookOverlayFromCaption(moment.text);
    if (tempHook) setTitle(tempHook);

    const videoTitle = scannedVideoTitle || '';
    await generateCaptionForMoment(moment, videoTitle);
  };

  const handleRegenCaption = async () => {
    if (selectedMoment) {
      await generateCaptionForMoment(selectedMoment, scannedVideoTitle || '');
      return;
    }

    // No moment selected — rewrite from current caption / set title context
    setCaptionBusy(true);
    setCaptionHint(null);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/studio/caption', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          comment_text: caption.trim(),
          video_title: scannedVideoTitle || '',
          entry_timestamp: start,
        }),
      });
      const data = await res.json();
      if (!res.ok || (!data.success && !data.caption)) {
        throw new Error(data.error || 'Caption generation failed');
      }
      applyCaptionResult(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
    } finally {
      setCaptionBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!url.trim()) {
      setErrorMessage('Please enter a YouTube video URL.');
      return;
    }
    if (!start.trim() || !end.trim()) {
      setErrorMessage('Please enter start and end timestamps.');
      return;
    }
    if (scheduleMode === 'later' && !scheduledAt) {
      setErrorMessage('Please pick a date and time for scheduled posting.');
      return;
    }

    const platforms = [];
    if (ytChecked) platforms.push('youtube');
    if (igChecked) platforms.push('instagram');
    if (ttChecked) platforms.push('tiktok');

    if (platforms.length === 0) {
      setErrorMessage('Please select at least one social media platform.');
      return;
    }

    setSubmitting(true);

    try {
      const tagList = tags
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);

      const payload = {
        url: url.trim(),
        start: start.trim(),
        end: end.trim(),
        title: title.trim(),
        caption: caption.trim(),
        tags: tagList,
        platforms,
        scheduled_at:
          scheduleMode === 'later' && scheduledAt
            ? new Date(scheduledAt).toISOString()
            : null,
      };

      const res = await fetch('/api/clips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to queue clip');
      }

      setSuccessMessage(
        data.render_status === 'rendering' || data.render_status === 'ready'
          ? 'Queued — poster is rendering the video file now.'
          : data.message || 'Clip registered. Check that the poster backend is reachable for rendering.'
      );
      setTimeout(() => {
        router.push('/queue');
      }, 1500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex flex-1 flex-col max-w-5xl w-full p-4 sm:p-6 space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-purple-400" />
          <span>Manual Clip Studio</span>
        </h1>
        <p className="text-xs text-gray-400 mt-1">
          Slice any YouTube set by hand, or pull viral comment timestamps and auto-caption with
          Ollama — then queue to Supabase.
        </p>
      </div>

      {/* Main Grid: Form Left, Preview Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Form (7 Cols) */}
        <form onSubmit={handleSubmit} className="lg:col-span-7 space-y-5">
          {/* Section 1: Source & Time */}
          <div className="rounded-2xl border border-[#1e1e2d] bg-[#12121a] p-4 sm:p-5 space-y-4">
            <h3 className="text-xs font-bold text-gray-300 flex items-center gap-1.5 uppercase tracking-wider">
              <Video className="h-4 w-4 text-red-400" />
              <span>1. YouTube Video Source &amp; Window</span>
            </h3>

            <div>
              <label className="block text-xs font-medium text-gray-300 mb-1">
                YouTube URL
              </label>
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
                {scanning
                  ? 'Scanning comments on poster host…'
                  : 'Find clip moments from comments'}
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
                          disabled={captionBusy}
                          className={`w-full text-left rounded-xl border p-2.5 transition ${
                            active
                              ? 'border-purple-500/50 bg-purple-600/20'
                              : 'border-[#252538] bg-[#181824] hover:border-purple-500/30 hover:bg-[#1e1e2d]'
                          } disabled:opacity-60`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px] text-gray-500 mb-1">
                            <span className="font-mono text-purple-300">
                              {m.entry_timestamp} → {m.end_timestamp}
                              {m.duration_sec ? ` · ${m.duration_sec}s` : ''}
                            </span>
                            <span className="flex items-center gap-2">
                              {m.cluster_size && m.cluster_size > 1 && (
                                <span className="text-gray-400">
                                  {m.cluster_size} comments
                                </span>
                              )}
                              <span className="flex items-center gap-0.5 text-amber-400 font-medium">
                                <Flame className="h-2.5 w-2.5" />
                                {m.likes_label || m.like_count || m.likes || 0}
                              </span>
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-200 line-clamp-2 leading-relaxed">
                            &ldquo;{m.text}&rdquo;
                          </p>
                          {m.author && (
                            <p className="mt-1 text-[10px] text-gray-500">{m.author}</p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Timestamps */}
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
                  Clip Duration: <strong className="font-mono">{duration}s</strong>{' '}
                  {duration <= 60
                    ? '✓ (Optimal for Shorts & Reels)'
                    : '⚠ (> 60s will not be treated as a Short)'}
                </span>
              </div>
            )}
          </div>

          {/* Section 2: Style & Overlay */}
          <div className="rounded-2xl border border-[#1e1e2d] bg-[#12121a] p-4 sm:p-5 space-y-4">
            <h3 className="text-xs font-bold text-gray-300 flex items-center gap-1.5 uppercase tracking-wider">
              <Type className="h-4 w-4 text-purple-400" />
              <span>2. Visual Title &amp; Typography</span>
            </h3>

            <div>
              <label className="block text-xs font-medium text-gray-300 mb-1">
                On-video hook (burned into the short)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="THIS DROP HITS DIFFERENT"
                className="w-full rounded-xl border border-[#252538] bg-[#181824] px-3.5 py-2.5 text-xs text-white uppercase focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500 transition"
              />
              <p className="mt-1 text-[10px] text-gray-500">
                Keep this short (a few words). Auto-caption fills it from the AI hook — not the
                full YouTube venue title.
              </p>
              {scannedVideoTitle && (
                <p className="mt-1 text-[10px] text-gray-500 truncate">
                  Set context (not overlay): {scannedVideoTitle}
                </p>
              )}
            </div>

            {/* Font & Style Pickers */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">
                  Font Family
                </label>
                <select
                  value={font}
                  onChange={(e) => setFont(e.target.value)}
                  className="w-full rounded-xl border border-[#252538] bg-[#181824] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none transition"
                >
                  {OVERLAY_FONTS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">
                  Text Style
                </label>
                <select
                  value={textStyle}
                  onChange={(e) => setTextStyle(e.target.value)}
                  className="w-full rounded-xl border border-[#252538] bg-[#181824] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none transition"
                >
                  {OVERLAY_STYLES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Center hook size */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="hook-font-size" className="text-xs font-medium text-gray-300">
                  Center text size
                </label>
                <span className="font-mono text-[10px] text-purple-300">{fontSize}px</span>
              </div>
              <input
                id="hook-font-size"
                type="range"
                min={12}
                max={36}
                step={1}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="hook-size-slider w-full"
              />
              <div className="mt-1 flex justify-between text-[10px] text-gray-500">
                <span>Smaller</span>
                <span>Larger</span>
              </div>
            </div>

            {/* Vertical position */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="hook-text-y" className="text-xs font-medium text-gray-300">
                  Text height
                </label>
                <span className="font-mono text-[10px] text-purple-300">{textY}%</span>
              </div>
              <input
                id="hook-text-y"
                type="range"
                min={15}
                max={85}
                step={1}
                value={textY}
                onChange={(e) => setTextY(Number(e.target.value))}
                className="hook-size-slider w-full"
              />
              <div className="mt-1 flex justify-between text-[10px] text-gray-500">
                <span>Higher</span>
                <span>Lower</span>
              </div>
            </div>

            {/* Layout & Color */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">
                  Layout Mode
                </label>
                <select
                  value={layout}
                  onChange={(e) => setLayout(e.target.value)}
                  className="w-full rounded-xl border border-[#252538] bg-[#181824] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none transition"
                >
                  <option value="fullscreen">Edge-to-Edge 9:16 Full Screen</option>
                  <option value="blur">Blurred Background Bars</option>
                  <option value="both">Both (Side-by-side run)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">
                  Color Grading
                </label>
                <select
                  value={colorGrade}
                  onChange={(e) => setColorGrade(e.target.value)}
                  className="w-full rounded-xl border border-[#252538] bg-[#181824] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none transition"
                >
                  <option value="none">Original Colors</option>
                  <option value="vibrant">Vibrant / Rave (+25% Saturation)</option>
                  <option value="warm">Warm Golden Hour</option>
                  <option value="cool">Cool Cyber Tones</option>
                </select>
              </div>
            </div>
          </div>

          {/* Section 3: Social & Schedule */}
          <div className="rounded-2xl border border-[#1e1e2d] bg-[#12121a] p-4 sm:p-5 space-y-4">
            <h3 className="text-xs font-bold text-gray-300 flex items-center gap-1.5 uppercase tracking-wider">
              <Calendar className="h-4 w-4 text-blue-400" />
              <span>3. Social Platforms &amp; Scheduling</span>
            </h3>

            {/* Platform Checkboxes */}
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-gray-300 mb-1">
                Target Channels
              </label>
              <div className="grid grid-cols-3 gap-2">
                <label className="flex items-center gap-2 rounded-xl border border-[#252538] bg-[#181824] p-2.5 text-xs text-gray-200 cursor-pointer hover:bg-[#1e1e2d] transition">
                  <input
                    type="checkbox"
                    checked={ytChecked}
                    onChange={(e) => setYtChecked(e.target.checked)}
                    className="rounded border-[#252538] bg-[#12121a] text-purple-600 focus:ring-purple-500"
                  />
                  <span className="font-semibold text-red-400">YouTube</span>
                </label>

                <label className="flex items-center gap-2 rounded-xl border border-[#252538] bg-[#181824] p-2.5 text-xs text-gray-200 cursor-pointer hover:bg-[#1e1e2d] transition">
                  <input
                    type="checkbox"
                    checked={igChecked}
                    onChange={(e) => setIgChecked(e.target.checked)}
                    className="rounded border-[#252538] bg-[#12121a] text-purple-600 focus:ring-purple-500"
                  />
                  <span className="font-semibold text-pink-400">Instagram</span>
                </label>

                <label className="flex items-center gap-2 rounded-xl border border-[#252538] bg-[#181824] p-2.5 text-xs text-gray-200 cursor-pointer hover:bg-[#1e1e2d] transition">
                  <input
                    type="checkbox"
                    checked={ttChecked}
                    onChange={(e) => setTtChecked(e.target.checked)}
                    className="rounded border-[#252538] bg-[#12121a] text-purple-600 focus:ring-purple-500"
                  />
                  <span className="font-semibold text-cyan-300">TikTok</span>
                </label>
              </div>
            </div>

            {/* Schedule Mode */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-gray-300">
                Publishing Schedule
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setScheduleMode('now')}
                  className={`flex-1 rounded-xl py-2 text-xs font-semibold border transition ${
                    scheduleMode === 'now'
                      ? 'bg-purple-600/25 border-purple-500/40 text-purple-200'
                      : 'bg-[#181824] border-[#252538] text-gray-400 hover:text-white'
                  }`}
                >
                  Post Now (Immediate)
                </button>

                <button
                  type="button"
                  onClick={() => setScheduleMode('later')}
                  className={`flex-1 rounded-xl py-2 text-xs font-semibold border transition ${
                    scheduleMode === 'later'
                      ? 'bg-purple-600/25 border-purple-500/40 text-purple-200'
                      : 'bg-[#181824] border-[#252538] text-gray-400 hover:text-white'
                  }`}
                >
                  Schedule Later
                </button>
              </div>

              {scheduleMode === 'later' && (
                <div className="pt-1">
                  <input
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[#252538] bg-[#181824] px-3.5 py-2.5 text-xs text-white focus:border-purple-500 focus:outline-none transition"
                  />
                </div>
              )}
            </div>

            {/* Caption & Tags */}
            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-gray-300">
                    Social Post Caption
                  </label>
                  <button
                    type="button"
                    onClick={handleRegenCaption}
                    disabled={captionBusy}
                    className="inline-flex items-center gap-1 rounded-lg border border-purple-500/30 bg-purple-600/10 px-2 py-1 text-[10px] font-semibold text-purple-200 hover:bg-purple-600/20 transition disabled:opacity-50"
                  >
                    {captionBusy ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Wand2 className="h-3 w-3" />
                    )}
                    <span>{captionBusy ? 'Generating…' : 'Auto caption (Ollama)'}</span>
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Amazing transition from the set!..."
                  className="w-full rounded-xl border border-[#252538] bg-[#181824] p-3 text-xs text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none transition resize-none"
                />
                {captionHint && (
                  <p className="mt-1 text-[10px] text-emerald-400/90">{captionHint}</p>
                )}
                {selectedMoment && (
                  <p className="mt-1 text-[10px] text-gray-500 line-clamp-1">
                    Based on: &ldquo;{selectedMoment.text}&rdquo;
                    {scannedCount != null ? ` · scanned ${scannedCount} comments` : ''}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">
                  Hashtags (comma separated)
                </label>
                <input
                  type="text"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  placeholder="DJ,EDM,BoilerRoom"
                  className="w-full rounded-xl border border-[#252538] bg-[#181824] px-3.5 py-2 text-xs text-white focus:border-purple-500 focus:outline-none transition"
                />
              </div>
            </div>
          </div>

          {/* Feedback & Submit */}
          {errorMessage && (
            <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || captionBusy}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 py-3.5 text-sm font-bold text-white shadow-xl shadow-purple-600/30 hover:from-purple-500 hover:to-indigo-500 transition active:scale-98 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            <span>{submitting ? 'Registering Clip…' : 'Queue Clip to Supabase'}</span>
          </button>
        </form>

        {/* Right Preview Card (5 Cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="sticky top-20 rounded-2xl border border-[#1e1e2d] bg-[#12121a] p-5 space-y-4">
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
              <Palette className="h-4 w-4 text-purple-400" />
              <span>Clip preview</span>
            </h3>

            {/* Live YouTube embed + hook overlay */}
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

              {/* Timestamp pill */}
              <div className="absolute top-2 left-2 z-10 flex items-center gap-1 rounded-full bg-black/75 backdrop-blur-md px-2 py-1 text-[10px] font-semibold text-white border border-white/10">
                <Clock className="h-3 w-3 text-purple-400" />
                <span className="font-mono">
                  {start} → {end}
                </span>
              </div>

              {/* On-video hook overlay preview */}
              <div
                className="pointer-events-none absolute inset-x-0 z-10 -translate-y-1/2 text-center"
                style={{ top: `${textY}%`, paddingLeft: textPadding, paddingRight: textPadding }}
              >
                <p
                  className={`font-black uppercase tracking-wider preview-style-${textStyle} font-${font} break-words leading-tight drop-shadow-lg`}
                  style={{ fontSize: `${fontSize}px` }}
                >
                  {captionBusy ? '…' : title || 'YOUR HOOK HERE'}
                </p>
              </div>

              {/* Social caption strip */}
              <div className="absolute inset-x-0 bottom-0 z-10 space-y-1 bg-gradient-to-t from-black via-black/85 to-transparent p-3 pt-8">
                <p className="text-[10px] text-white/90 line-clamp-2 leading-relaxed">
                  {captionBusy ? 'Generating caption…' : caption}
                </p>
                <div className="text-[9px] text-purple-300 font-mono line-clamp-1">
                  {tags
                    .split(',')
                    .filter((t) => t.trim())
                    .map((t) => `#${t.trim()}`)
                    .join(' ')}
                </div>
              </div>
            </div>

            {youtubeId && (
              <a
                href={`https://www.youtube.com/watch?v=${youtubeId}${
                  startSec != null ? `&t=${Math.floor(startSec)}s` : ''
                }`}
                target="_blank"
                rel="noopener noreferrer"
                className="block text-center text-[10px] text-purple-300 hover:text-purple-200 transition"
              >
                Open moment on YouTube ↗
              </a>
            )}

            {/* Quick Summary */}
            <div className="rounded-xl border border-[#1e1e2d] bg-[#181824] p-3 text-[11px] text-gray-400 space-y-1">
              <div className="flex justify-between gap-2">
                <span>On-video hook:</span>
                <span className="text-gray-200 text-right line-clamp-1 max-w-[60%]">
                  {title}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Font / style:</span>
                <span className="text-gray-200 capitalize">
                  {font} · {textStyle} · {fontSize}px · {textY}%
                </span>
              </div>
              <div className="flex justify-between">
                <span>Window:</span>
                <span className="text-gray-200 font-mono">
                  {start} → {end}
                  {duration != null ? ` (${duration}s)` : ''}
                </span>
              </div>
              {selectedMoment && (
                <div className="flex justify-between pt-1 border-t border-[#252538]">
                  <span>Moment:</span>
                  <span className="text-purple-300">
                    #{selectedMoment.rank}
                    {selectedMoment.cluster_size && selectedMoment.cluster_size > 1
                      ? ` · ${selectedMoment.cluster_size} comments`
                      : ''}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
