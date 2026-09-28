import { Clip, LifecycleStatus } from '@/types';

export function getPosterApiBaseUrl(): string {
  const url =
    process.env.CLIP_API_BASE_URL ||
    process.env.NEXT_PUBLIC_CLIP_API_BASE_URL ||
    '';
  return url.replace(/\/+$/, '');
}

export function deriveLifecycle(clip: Partial<Clip>): LifecycleStatus {
  if (clip.posted) {
    return 'posted';
  }

  const channels = clip.channels || [];
  if (channels.length > 0) {
    // If all defined channels failed
    const allFailed = channels.every((c) => c.status === 'failed');
    if (allFailed) return 'failed';

    // If any channel is currently publishing
    const anyPublishing = channels.some((c) => (c.status as string) === 'publishing');
    if (anyPublishing) return 'publishing';

    // If any channel succeeded
    const anySuccess = channels.some((c) => c.status === 'success');
    if (anySuccess) return 'posted';
  }

  // Future scheduled
  if (clip.scheduled_at) {
    const scheduledTime = new Date(clip.scheduled_at).getTime();
    if (!isNaN(scheduledTime) && scheduledTime > Date.now()) {
      return 'scheduled';
    }
  }

  return 'queued';
}

export function extractYoutubeId(url?: string | null): string | null {
  if (!url) return null;
  const raw = url.trim();
  const idRegex = /^[A-Za-z0-9_-]{11}$/;
  if (idRegex.test(raw)) return raw;

  try {
    const parsed = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    const host = parsed.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      return parsed.pathname.slice(1).split('/')[0] || null;
    }
    if (['youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
      const v = parsed.searchParams.get('v');
      if (v) return v;
      const m = parsed.pathname.match(/^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})/);
      if (m) return m[1];
    }
  } catch {
    // ignore
  }
  return null;
}

export function normalizeYoutubeUrl(url?: string | null): string {
  const id = extractYoutubeId(url);
  if (id) {
    return `https://www.youtube.com/watch?v=${id}`;
  }
  return (url || '').trim();
}

export function formatTimeSeconds(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const pad = (n: number) => n.toString().padStart(2, '0');
  if (h > 0) {
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }
  return `${pad(m)}:${pad(s)}`;
}

export function parseTimeToSeconds(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const parts = timeStr.trim().split(':').map(Number);
  if (parts.some(isNaN)) return null;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 1) {
    return parts[0];
  }
  return null;
}

/** YouTube embed URL clipped to start/end (seconds). Remount iframe when this changes. */
export function youtubeEmbedUrl(
  urlOrId?: string | null,
  startSec?: number | null,
  endSec?: number | null
): string | null {
  const id = extractYoutubeId(urlOrId);
  if (!id) return null;
  const start = Math.max(0, Math.floor(startSec ?? 0));
  const params = new URLSearchParams({
    start: String(start),
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
  });
  if (endSec != null && endSec > start) {
    params.set('end', String(Math.floor(endSec)));
  }
  return `https://www.youtube.com/embed/${id}?${params.toString()}`;
}

/** Short on-video hook from a social caption (mirrors poster short_hook_overlay). */
export function hookOverlayFromCaption(caption: string, maxLen = 42): string {
  let text = (caption || '')
    .replace(/[#@]\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[-–—|,.\s]+|[-–—|,.\s]+$/g, '');
  if (!text) return 'THIS DROP HITS DIFFERENT';

  const parts = text.split(/[.!?…]+|\s+[—-]\s+/).map((p) => p.trim()).filter(Boolean);
  let chosen = '';
  for (const part of parts) {
    const cleaned = part
      .replace(/^(ladies and gentlemen[,.]?\s*|check this[,.]?\s*|watch this[,.]?\s*)/i, '')
      .trim();
    if (cleaned.length >= 8) {
      chosen = cleaned;
      break;
    }
    if (!chosen && part.length >= 8) chosen = part;
  }
  text = chosen || text;

  if (text.length > maxLen) {
    const clipped = text.slice(0, maxLen).replace(/\s+\S*$/, '').trim();
    text = clipped || text.slice(0, maxLen);
  }
  return (text || 'THIS DROP HITS DIFFERENT').toUpperCase();
}

export const OVERLAY_FONT_SIZE_KEY = 'dj-clipping-hook-font-size';
export const OVERLAY_FONT_KEY = 'dj-clipping-hook-font';
export const OVERLAY_STYLE_KEY = 'dj-clipping-hook-style';
export const OVERLAY_TEXT_Y_KEY = 'dj-clipping-hook-text-y';

export const DEFAULT_OVERLAY_FONT_SIZE = 18;
export const DEFAULT_OVERLAY_FONT = 'impact';
export const DEFAULT_OVERLAY_STYLE = 'stroke';
/** Vertical position of on-video hook as % from top (50 = center). */
export const DEFAULT_OVERLAY_TEXT_Y = 50;

export const OVERLAY_FONTS = [
  { value: 'impact', label: 'Impact (Bold Classic)' },
  { value: 'bahnschrift', label: 'Bahnschrift (Clean Modern)' },
  { value: 'gothic', label: 'Century Gothic' },
  { value: 'segoe', label: 'Segoe UI Bold' },
  { value: 'arial', label: 'Arial Bold' },
  { value: 'trebuchet', label: 'Trebuchet MS' },
  { value: 'verdana', label: 'Verdana Bold' },
] as const;

export const OVERLAY_STYLES = [
  { value: 'stroke', label: 'Viral Stroke (TikTok Outline)' },
  { value: 'neon', label: 'Neon Rave (Cyan Glow)' },
  { value: 'yellow', label: 'Punchy Yellow' },
  { value: 'box', label: 'Dark Blur Pill Box' },
  { value: 'minimal', label: 'Minimal Typography' },
] as const;

const OVERLAY_FONT_VALUES = new Set<string>(OVERLAY_FONTS.map((f) => f.value));
const OVERLAY_STYLE_VALUES = new Set<string>(OVERLAY_STYLES.map((s) => s.value));

export function readStoredOverlayFontSize(): number {
  if (typeof window === 'undefined') return DEFAULT_OVERLAY_FONT_SIZE;
  const raw = Number(window.localStorage.getItem(OVERLAY_FONT_SIZE_KEY));
  if (!Number.isFinite(raw)) return DEFAULT_OVERLAY_FONT_SIZE;
  return Math.min(36, Math.max(12, Math.round(raw)));
}

export function readStoredOverlayFont(): string {
  if (typeof window === 'undefined') return DEFAULT_OVERLAY_FONT;
  const raw = window.localStorage.getItem(OVERLAY_FONT_KEY) || '';
  return OVERLAY_FONT_VALUES.has(raw) ? raw : DEFAULT_OVERLAY_FONT;
}

export function readStoredOverlayStyle(): string {
  if (typeof window === 'undefined') return DEFAULT_OVERLAY_STYLE;
  const raw = window.localStorage.getItem(OVERLAY_STYLE_KEY) || '';
  return OVERLAY_STYLE_VALUES.has(raw) ? raw : DEFAULT_OVERLAY_STYLE;
}

export function readStoredOverlayTextY(): number {
  if (typeof window === 'undefined') return DEFAULT_OVERLAY_TEXT_Y;
  const raw = Number(window.localStorage.getItem(OVERLAY_TEXT_Y_KEY));
  if (!Number.isFinite(raw)) return DEFAULT_OVERLAY_TEXT_Y;
  return Math.min(85, Math.max(15, Math.round(raw)));
}

export function persistOverlayTypography(
  font: string,
  textStyle: string,
  fontSize: number,
  textY: number
): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(OVERLAY_FONT_KEY, font);
  window.localStorage.setItem(OVERLAY_STYLE_KEY, textStyle);
  window.localStorage.setItem(OVERLAY_FONT_SIZE_KEY, String(fontSize));
  window.localStorage.setItem(OVERLAY_TEXT_Y_KEY, String(textY));
}

