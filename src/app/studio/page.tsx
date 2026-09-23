'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Sparkles,
  Clock,
  Video,
  Send,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Layers,
  Palette,
  Type,
} from 'lucide-react';
import { parseTimeToSeconds } from '@/lib/config';

export default function StudioPage() {
  const router = useRouter();

  // Form State
  const [url, setUrl] = useState('');
  const [start, setStart] = useState('00:00:00');
  const [end, setEnd] = useState('00:00:30');
  const [title, setTitle] = useState('FRED AGAIN - BOILER ROOM');
  const [font, setFont] = useState('impact');
  const [textStyle, setTextStyle] = useState('stroke');
  const [colorGrade, setColorGrade] = useState('none');
  const [layout, setLayout] = useState('fullscreen');
  const [caption, setCaption] = useState('Insane energy at this Boiler Room set! 🔥 Tag a friend who needs to see this.');
  const [tags, setTags] = useState('DJ,EDM,BoilerRoom,ElectronicMusic');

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

  // Duration calculation
  const startSec = parseTimeToSeconds(start);
  const endSec = parseTimeToSeconds(end);
  const duration = startSec !== null && endSec !== null && endSec > startSec ? endSec - startSec : null;

  // Duplicate URL check debounce
  useEffect(() => {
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
          setDuplicateWarning(`This YouTube video already has ${data.clips.length} clip(s) queued or posted in your database.`);
        } else {
          setDuplicateWarning(null);
        }
      } catch {
        // ignore
      }
    }, 600);

    return () => clearTimeout(timer);
  }, [url]);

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
        scheduled_at: scheduleMode === 'later' && scheduledAt ? new Date(scheduledAt).toISOString() : null,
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

      setSuccessMessage('Clip successfully registered into the posting queue!');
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
          Slice any YouTube set into a viral vertical short, configure title text styles, and queue to Supabase.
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
                  Clip Duration: <strong className="font-mono">{duration}s</strong> {duration <= 60 ? '✓ (Optimal for Shorts & Reels)' : '⚠ (> 60s will not be treated as a Short)'}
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
                Title Overlay
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="FRED AGAIN - BOILER ROOM"
                className="w-full rounded-xl border border-[#252538] bg-[#181824] px-3.5 py-2.5 text-xs text-white uppercase focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500 transition"
              />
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
                  <option value="impact">Impact (Bold Classic)</option>
                  <option value="bahnschrift">Bahnschrift (Clean Modern)</option>
                  <option value="gothic">Century Gothic</option>
                  <option value="segoe">Segoe UI Bold</option>
                  <option value="arial">Arial Bold</option>
                  <option value="trebuchet">Trebuchet MS</option>
                  <option value="verdana">Verdana Bold</option>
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
                  <option value="stroke">Viral Stroke (TikTok Outline)</option>
                  <option value="neon">Neon Rave (Cyan Glow)</option>
                  <option value="yellow">Punchy Yellow</option>
                  <option value="box">Dark Blur Pill Box</option>
                  <option value="minimal">Minimal Typography</option>
                </select>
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
                <label className="block text-xs font-medium text-gray-300 mb-1">
                  Social Post Caption
                </label>
                <textarea
                  rows={2}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Amazing transition from the set!..."
                  className="w-full rounded-xl border border-[#252538] bg-[#181824] p-3 text-xs text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none transition resize-none"
                />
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
            disabled={submitting}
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
              <span>Live Visual Typography Preview</span>
            </h3>

            {/* Mock 9:16 Short Viewport */}
            <div className="relative mx-auto aspect-[9/16] w-full max-w-[280px] rounded-2xl border border-[#252538] bg-gradient-to-b from-gray-900 via-purple-950/40 to-black shadow-2xl flex flex-col items-center justify-between p-4 overflow-hidden">
              {/* Top Bar Mock */}
              <div className="w-full flex justify-between items-center text-[10px] text-gray-500">
                <span className="font-mono">9:16 Short</span>
                <span className="capitalize">{layout}</span>
              </div>

              {/* Center Title with selected font & style class */}
              <div className="w-full text-center px-2 py-4">
                <p
                  className={`text-lg sm:text-xl font-black uppercase tracking-wider preview-style-${textStyle} font-${font} break-words leading-tight`}
                >
                  {title || 'YOUR TITLE HERE'}
                </p>
              </div>

              {/* Bottom Caption Mock */}
              <div className="w-full space-y-1 bg-black/60 backdrop-blur-sm p-2.5 rounded-xl border border-white/5">
                <p className="text-[10px] text-white line-clamp-2 leading-relaxed">
                  {caption}
                </p>
                <div className="text-[9px] text-purple-400 font-mono">
                  {tags.split(',').map((t) => `#${t.trim()}`).join(' ')}
                </div>
              </div>
            </div>

            {/* Quick Summary Pill Details */}
            <div className="rounded-xl border border-[#1e1e2d] bg-[#181824] p-3 text-[11px] text-gray-400 space-y-1">
              <div className="flex justify-between">
                <span>Font:</span>
                <span className="text-gray-200 capitalize">{font}</span>
              </div>
              <div className="flex justify-between">
                <span>Style:</span>
                <span className="text-gray-200 capitalize">{textStyle}</span>
              </div>
              <div className="flex justify-between">
                <span>Grade:</span>
                <span className="text-gray-200 capitalize">{colorGrade}</span>
              </div>
              <div className="flex justify-between">
                <span>Window:</span>
                <span className="text-gray-200 font-mono">{start} → {end}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
