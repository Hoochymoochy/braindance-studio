'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { DiscoveryCandidate } from '@/types';
import { Check, X, RefreshCw, MessageSquare, Sparkles, ExternalLink, Clock, Flame, Type } from 'lucide-react';
import Link from 'next/link';
import {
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

export default function ReviewPage() {
  const [candidates, setCandidates] = useState<DiscoveryCandidate[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyMessage, setBusyMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showDeclineSheet, setShowDeclineSheet] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [font, setFont] = useState(DEFAULT_OVERLAY_FONT);
  const [textStyle, setTextStyle] = useState(DEFAULT_OVERLAY_STYLE);
  const [fontSize, setFontSize] = useState(DEFAULT_OVERLAY_FONT_SIZE);
  const [textY, setTextY] = useState(DEFAULT_OVERLAY_TEXT_Y);
  const [showTextSize, setShowTextSize] = useState(false);
  const [typographyReady, setTypographyReady] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const textPadding = Math.max(8, Math.round(40 - fontSize * 0.7));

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

  const currentCandidate = candidates[currentIndex] || null;
  const hookOverlay = currentCandidate?.caption
    ? hookOverlayFromCaption(currentCandidate.caption)
    : 'THIS DROP HITS DIFFERENT';

  const loadCandidates = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch('/api/review/candidates', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to load candidates');
      }
      setCandidates(data.candidates || []);
      setCurrentIndex(0);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCandidates();
  }, [loadCandidates]);

  // Handle Approve
  const handleApprove = async () => {
    if (!currentCandidate || busy) return;
    setBusy(true);
    setBusyMessage('Approving & queueing full GPU render…');

    try {
      const res = await fetch(`/api/review/${currentCandidate.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Approval failed');
      }

      // Remove from deck
      setCandidates((prev) => prev.filter((_, idx) => idx !== currentIndex));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Approval error: ${msg}`);
      await loadCandidates();
    } finally {
      setBusy(false);
    }
  };

  // Handle Decline
  const handleDecline = async (reason: 'clip_bad' | 'caption_bad') => {
    if (!currentCandidate || busy) return;
    setShowDeclineSheet(false);
    setBusy(true);
    setBusyMessage(reason === 'caption_bad' ? 'Ollama AI rewriting caption…' : 'Discarding candidate…');

    try {
      const res = await fetch(`/api/review/${currentCandidate.id}/decline`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Decline failed');
      }

      if (reason === 'caption_bad' && data.candidate) {
        // Update current candidate's caption in place
        setCandidates((prev) =>
          prev.map((c, idx) => (idx === currentIndex ? { ...c, caption: data.candidate.caption } : c))
        );
      } else {
        // Remove from deck
        setCandidates((prev) => prev.filter((_, idx) => idx !== currentIndex));
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Decline error: ${msg}`);
      await loadCandidates();
    } finally {
      setBusy(false);
    }
  };

  // Keyboard Navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (busy || showDeclineSheet || !currentCandidate) return;
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'a') {
        e.preventDefault();
        handleApprove();
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setShowDeclineSheet(true);
      } else if (e.key === ' ') {
        e.preventDefault();
        if (videoRef.current) {
          if (videoRef.current.paused) {
            videoRef.current.play();
          } else {
            videoRef.current.pause();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  return (
    <div className="relative flex flex-1 flex-col items-center justify-between p-3 sm:p-6 max-w-lg mx-auto w-full">
      {/* Top Header / Counter Bar */}
      <div className="flex w-full items-center justify-between py-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="flex h-2 w-2 rounded-full bg-purple-500 animate-pulse" />
          <span className="font-semibold text-gray-300">Discovery Review</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-[#181824] px-2.5 py-1 text-[11px] font-medium text-gray-400 border border-[#252538]">
            {candidates.length} {candidates.length === 1 ? 'clip left' : 'clips left'}
          </span>
          <button
            type="button"
            onClick={() => setShowTextSize((v) => !v)}
            className={`transition p-1 ${showTextSize ? 'text-purple-300' : 'text-gray-400 hover:text-white'}`}
            title="Font settings"
            aria-label="Toggle font settings"
          >
            <Type className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={loadCandidates}
            className="text-gray-400 hover:text-white transition p-1"
            title="Reload candidates"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {showTextSize && (
        <div className="w-full rounded-xl border border-[#252538] bg-[#181824] px-3 py-2.5 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="review-font-family" className="mb-1 block text-[11px] font-medium text-gray-300">
                Font
              </label>
              <select
                id="review-font-family"
                value={font}
                onChange={(e) => setFont(e.target.value)}
                className="w-full rounded-lg border border-[#252538] bg-[#12121a] px-2 py-1.5 text-[11px] text-white focus:border-purple-500 focus:outline-none"
              >
                {OVERLAY_FONTS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="review-font-style" className="mb-1 block text-[11px] font-medium text-gray-300">
                Style
              </label>
              <select
                id="review-font-style"
                value={textStyle}
                onChange={(e) => setTextStyle(e.target.value)}
                className="w-full rounded-lg border border-[#252538] bg-[#12121a] px-2 py-1.5 text-[11px] text-white focus:border-purple-500 focus:outline-none"
              >
                {OVERLAY_STYLES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="review-font-size" className="text-[11px] font-medium text-gray-300">
                Size
              </label>
              <span className="font-mono text-[10px] text-purple-300">{fontSize}px</span>
            </div>
            <input
              id="review-font-size"
              type="range"
              min={12}
              max={36}
              step={1}
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              className="hook-size-slider w-full"
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="review-text-y" className="text-[11px] font-medium text-gray-300">
                Height
              </label>
              <span className="font-mono text-[10px] text-purple-300">{textY}%</span>
            </div>
            <input
              id="review-text-y"
              type="range"
              min={15}
              max={85}
              step={1}
              value={textY}
              onChange={(e) => setTextY(Number(e.target.value))}
              className="hook-size-slider w-full"
            />
            <div className="flex justify-between text-[10px] text-gray-500">
              <span>Higher</span>
              <span>Lower</span>
            </div>
          </div>
        </div>
      )}

      {/* Main Review Stage */}
      <div className="relative my-auto flex w-full flex-1 flex-col items-center justify-center py-2">
        {loading ? (
          <div className="flex flex-col items-center justify-center p-12 text-center space-y-3">
            <RefreshCw className="h-8 w-8 animate-spin text-purple-400" />
            <p className="text-sm text-gray-400">Loading discovery candidates…</p>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-center text-xs text-red-200 space-y-3 max-w-sm">
            <p className="font-semibold">Unable to load candidates</p>
            <p className="text-gray-300 text-[11px]">{error}</p>
            <button
              onClick={loadCandidates}
              className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-500 transition"
            >
              Retry
            </button>
          </div>
        ) : !currentCandidate ? (
          <div className="flex flex-col items-center justify-center p-8 text-center space-y-4 rounded-3xl border border-[#1e1e2d] bg-[#12121a]/80 backdrop-blur-sm max-w-sm">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-purple-500/10 border border-purple-500/20 text-3xl">
              🎉
            </div>
            <div>
              <h3 className="text-base font-bold text-white">All Caught Up!</h3>
              <p className="text-xs text-gray-400 mt-1">
                No new discovery candidates waiting for review. The discovery worker continuously analyzes DJ sets in the background.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 w-full pt-2">
              <Link
                href="/queue"
                className="w-full rounded-xl bg-purple-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-purple-600/30 hover:bg-purple-500 transition"
              >
                View Live Queue
              </Link>
              <Link
                href="/studio"
                className="w-full rounded-xl bg-[#1e1e2d] px-4 py-2.5 text-xs font-semibold text-gray-300 hover:bg-[#252538] hover:text-white transition"
              >
                Clip a Set Manually
              </Link>
            </div>
          </div>
        ) : (
          /* Active Card Deck Item */
          <div className="relative flex flex-col w-full max-w-[420px] rounded-3xl border border-[#252538] bg-[#12121a] shadow-2xl overflow-hidden">
            {/* Video Player */}
            <div className="relative aspect-[9/14] w-full bg-black flex items-center justify-center overflow-hidden">
              {currentCandidate.preview_url ? (
                <video
                  ref={videoRef}
                  src={currentCandidate.preview_url}
                  playsInline
                  autoPlay
                  loop
                  muted
                  controls
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="p-6 text-center text-xs text-gray-500">
                  Preview video unavailable for this candidate.
                </div>
              )}

              {/* Timestamp window pill badge */}
              <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5 rounded-full bg-black/70 backdrop-blur-md px-2.5 py-1 text-[11px] font-semibold text-white border border-white/10 shadow-lg">
                <Clock className="h-3 w-3 text-purple-400" />
                <span>
                  {currentCandidate.start_time || '00:00:00'} → {currentCandidate.end_time || '00:00:30'}
                </span>
              </div>

              {/* Source YouTube Link */}
              {currentCandidate.youtube_url && (
                <a
                  href={currentCandidate.youtube_url}
                  target="_blank"
                  rel="noreferrer"
                  className="absolute top-3 right-3 z-10 flex items-center gap-1 rounded-full bg-black/70 backdrop-blur-md px-2 py-1 text-[10px] font-medium text-gray-300 border border-white/10 hover:text-white transition"
                >
                  <span>Source</span>
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              )}

              {/* Caption hook only — burned-in set title is cropped off the preview */}
              <div
                className="pointer-events-none absolute inset-x-0 z-10 -translate-y-1/2 px-2 text-center"
                style={{ top: `${textY}%` }}
              >
                <p
                  className={`font-black uppercase tracking-wider preview-style-${textStyle} font-${font} break-words leading-tight`}
                  style={{
                    fontSize: `${fontSize}px`,
                    paddingLeft: textPadding,
                    paddingRight: textPadding,
                  }}
                >
                  {hookOverlay}
                </p>
              </div>
            </div>

            {/* Candidate Metadata */}
            <div className="p-4 space-y-2.5 border-t border-[#1e1e2d] bg-[#12121a]">
              <div>
                <h2 className="text-sm font-bold text-white line-clamp-1">
                  {currentCandidate.title || 'Untitled DJ Set'}
                </h2>
                <div className="mt-1 flex items-start gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-purple-400 mt-0.5 shrink-0" />
                  <p className="text-xs text-purple-100 font-medium leading-relaxed">
                    {currentCandidate.caption || '(No caption generated)'}
                  </p>
                </div>
              </div>

              {/* Comments expander toggle */}
              {currentCandidate.source_comments && currentCandidate.source_comments.length > 0 && (
                <div className="border-t border-[#1e1e2d] pt-2">
                  <button
                    type="button"
                    onClick={() => setShowComments(!showComments)}
                    className="flex items-center gap-1.5 text-[11px] text-gray-400 hover:text-white transition"
                  >
                    <MessageSquare className="h-3 w-3" />
                    <span>
                      {showComments ? 'Hide source comments' : `View ${currentCandidate.source_comments.length} viral comments`}
                    </span>
                  </button>

                  {showComments && (
                    <div className="mt-2 max-h-28 overflow-y-auto space-y-1.5 pr-1 text-[11px]">
                      {currentCandidate.source_comments.map((c, i) => (
                        <div key={i} className="rounded-lg bg-[#181824] p-2 border border-[#252538]/60">
                          <p className="text-gray-200">&ldquo;{c.text}&rdquo;</p>
                          <div className="mt-1 flex items-center justify-between text-[10px] text-gray-500">
                            <span>{c.author || 'User'}</span>
                            {c.likes !== undefined && c.likes > 0 && (
                              <span className="flex items-center gap-0.5 text-amber-400 font-medium">
                                <Flame className="h-2.5 w-2.5" />
                                {c.likes} likes
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Floating Action Buttons */}
      {currentCandidate && !loading && (
        <div className="flex w-full max-w-[420px] items-center justify-between gap-3 pt-3">
          <button
            type="button"
            onClick={() => setShowDeclineSheet(true)}
            disabled={busy}
            className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-[#221217] border border-red-500/30 py-3.5 text-sm font-bold text-red-300 shadow-lg shadow-red-950/40 hover:bg-red-950/60 hover:border-red-500 transition active:scale-95 disabled:opacity-50"
          >
            <X className="h-5 w-5 text-red-400" />
            <span>Decline</span>
          </button>

          <button
            type="button"
            onClick={handleApprove}
            disabled={busy}
            className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 py-3.5 text-sm font-bold text-white shadow-lg shadow-emerald-600/30 hover:from-emerald-500 hover:to-teal-500 transition active:scale-95 disabled:opacity-50"
          >
            <Check className="h-5 w-5" />
            <span>Approve</span>
          </button>
        </div>
      )}

      {/* Decline Reason Modal Bottom Sheet */}
      {showDeclineSheet && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-3xl border border-[#252538] bg-[#181824] p-5 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div>
              <h3 className="text-sm font-bold text-white">Why decline this candidate?</h3>
              <p className="text-xs text-gray-400 mt-1">
                Choose whether to drop the clip entirely or have Ollama generate a fresh caption.
              </p>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleDecline('clip_bad')}
                className="w-full rounded-xl bg-red-600/20 border border-red-500/30 p-3 text-left hover:bg-red-600/30 transition group"
              >
                <div className="text-xs font-bold text-red-200 group-hover:text-white">Clip is bad</div>
                <div className="text-[11px] text-gray-400">Discard this segment; not interesting or bad transition.</div>
              </button>

              <button
                type="button"
                onClick={() => handleDecline('caption_bad')}
                className="w-full rounded-xl bg-amber-600/20 border border-amber-500/30 p-3 text-left hover:bg-amber-600/30 transition group"
              >
                <div className="text-xs font-bold text-amber-200 group-hover:text-white">Caption isn&apos;t good</div>
                <div className="text-[11px] text-gray-400">Keep the video cut, but invoke Ollama AI to rewrite the caption.</div>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowDeclineSheet(false)}
              className="w-full rounded-xl bg-[#252538] py-2.5 text-xs font-semibold text-gray-300 hover:text-white transition"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Busy Spinner Overlay */}
      {busy && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/60 backdrop-blur-sm p-4 space-y-3">
          <RefreshCw className="h-8 w-8 animate-spin text-purple-400" />
          <p className="text-xs font-semibold text-white">{busyMessage}</p>
        </div>
      )}
    </div>
  );
}
