/** Client-side video editor helpers (multi-lane timeline) */

export type MediaKind = 'video' | 'audio';

export type MediaAsset = {
  id: string;
  name: string;
  url: string;
  duration: number;
  width: number;
  height: number;
  kind: MediaKind;
  /** Revoke object URL on remove/unmount (blob: imports only) */
  revokeOnClear?: boolean;
};

export function isAudioFile(file: File): boolean {
  if (file.type.startsWith('audio/')) return true;
  return /\.(mp3|wav|m4a|aac|flac|ogg|opus)$/i.test(file.name);
}

export function isVideoFile(file: File): boolean {
  if (file.type.startsWith('video/')) return true;
  return /\.(mp4|webm|mov|mkv|m4v|avi)$/i.test(file.name);
}

export function isMediaFile(file: File): boolean {
  return isAudioFile(file) || isVideoFile(file);
}

export type TimelineClip = {
  id: string;
  assetId: string;
  /** Trim start within source (seconds) */
  inPoint: number;
  /** Trim end within source (seconds) */
  outPoint: number;
  /** 0-based lane index (higher = drawn on top / preferred for playback) */
  lane: number;
  /** Position of clip start on the global timeline (seconds) */
  start: number;
};

/** Timed on-video text overlay (lives on the caption lane). */
export type CaptionClip = {
  id: string;
  text: string;
  /** Timeline start (seconds) */
  start: number;
  /** How long the text stays on screen (seconds) */
  duration: number;
};

export const LANE_GUTTER_PX = 56;
export const LANE_HEIGHT_PX = 72;
export const CAPTION_LANE_HEIGHT_PX = 44;
export const AUDIO_SECTION_HEADER_PX = 22;
export const MAX_LANES = 6;
export const MAX_AUDIO_LANES = 3;
/** Audio-lane indexes live at AUDIO_LANE_BASE + i so they never collide with V lanes. */
export const AUDIO_LANE_BASE = 100;

export function isAudioLane(lane: number): boolean {
  return lane >= AUDIO_LANE_BASE;
}

export function toAudioLane(index: number): number {
  return AUDIO_LANE_BASE + clamp(index, 0, MAX_AUDIO_LANES - 1);
}

export function audioLaneIndex(lane: number): number {
  return isAudioLane(lane) ? lane - AUDIO_LANE_BASE : 0;
}

export function videoClips(clips: TimelineClip[]): TimelineClip[] {
  return clips.filter((c) => !isAudioLane(c.lane));
}

export function audioTrackClips(clips: TimelineClip[]): TimelineClip[] {
  return clips.filter((c) => isAudioLane(c.lane));
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function clipDuration(clip: TimelineClip): number {
  return Math.max(0, clip.outPoint - clip.inPoint);
}

export function clipEnd(clip: TimelineClip): number {
  return clip.start + clipDuration(clip);
}

export function captionEnd(caption: CaptionClip): number {
  return caption.start + Math.max(0, caption.duration);
}

/** Active caption under the playhead (last overlapping wins). */
export function captionAtTime(
  captions: CaptionClip[],
  time: number
): CaptionClip | null {
  const t = Math.max(0, time);
  for (let i = captions.length - 1; i >= 0; i--) {
    const c = captions[i];
    if (t >= c.start && t < captionEnd(c)) return c;
  }
  return null;
}

export function timelineDuration(clips: TimelineClip[]): number {
  if (clips.length === 0) return 0;
  return Math.max(0, ...clips.map(clipEnd));
}

export function laneEnd(clips: TimelineClip[], lane: number): number {
  const onLane = clips.filter((c) => c.lane === lane);
  if (onLane.length === 0) return 0;
  return Math.max(0, ...onLane.map(clipEnd));
}

export type PlayheadHit = {
  clip: TimelineClip;
  localTime: number;
  lane: number;
};

function hitFromClips(
  clips: TimelineClip[],
  time: number
): PlayheadHit | null {
  if (clips.length === 0) return null;
  const t = Math.max(0, time);
  const hits = clips.filter((c) => t >= c.start && t < clipEnd(c));
  if (hits.length === 0) {
    // Allow standing on the exact end of the last frame
    const atEnd = clips.filter((c) => Math.abs(clipEnd(c) - t) < 0.04);
    if (atEnd.length === 0) return null;
    atEnd.sort((a, b) => b.lane - a.lane);
    const clip = atEnd[0];
    return {
      clip,
      localTime: Math.max(clip.inPoint, clip.outPoint - 0.001),
      lane: clip.lane,
    };
  }
  hits.sort((a, b) => b.lane - a.lane);
  const clip = hits[0];
  const localTime = clip.inPoint + (t - clip.start);
  return {
    clip,
    localTime: clamp(
      localTime,
      clip.inPoint,
      Math.max(clip.outPoint - 0.001, clip.inPoint)
    ),
    lane: clip.lane,
  };
}

/** Topmost clip under the playhead (any lane). */
export function resolvePlayhead(
  clips: TimelineClip[],
  time: number
): PlayheadHit | null {
  return hitFromClips(clips, time);
}

/** Picture source: video lanes only (ignores Audio section). */
export function resolveVideoPlayhead(
  clips: TimelineClip[],
  time: number
): PlayheadHit | null {
  return hitFromClips(videoClips(clips), time);
}

/**
 * Sound source: prefer Audio-section clips; otherwise fall back to the
 * video-lane clip under the playhead (so a lone MP4 still has audio).
 */
export function resolveAudioPlayhead(
  clips: TimelineClip[],
  time: number
): PlayheadHit | null {
  return (
    hitFromClips(audioTrackClips(clips), time) ||
    hitFromClips(videoClips(clips), time)
  );
}

export type ExportSegment = {
  clip: TimelineClip;
  timelineStart: number;
  timelineEnd: number;
  localStart: number;
  localEnd: number;
};

function buildSegmentsWithResolver(
  clips: TimelineClip[],
  resolve: (clips: TimelineClip[], time: number) => PlayheadHit | null
): ExportSegment[] {
  if (clips.length === 0) return [];
  const bounds = new Set<number>([0, timelineDuration(clips)]);
  for (const c of clips) {
    bounds.add(Number(c.start.toFixed(3)));
    bounds.add(Number(clipEnd(c).toFixed(3)));
  }
  const times = [...bounds].sort((a, b) => a - b);
  const segs: ExportSegment[] = [];
  for (let i = 0; i < times.length - 1; i++) {
    const t0 = times[i];
    const t1 = times[i + 1];
    if (t1 - t0 < 0.02) continue;
    const hit = resolve(clips, (t0 + t1) / 2);
    if (!hit) continue;
    segs.push({
      clip: hit.clip,
      timelineStart: t0,
      timelineEnd: t1,
      localStart: hit.clip.inPoint + (t0 - hit.clip.start),
      localEnd: hit.clip.inPoint + (t1 - hit.clip.start),
    });
  }
  return segs;
}

/** Flatten video lanes into top-clip segments for picture export. */
export function buildExportSegments(clips: TimelineClip[]): ExportSegment[] {
  return buildSegmentsWithResolver(clips, resolveVideoPlayhead);
}

/** Flatten timeline for audio export (Audio section wins over video audio). */
export function buildAudioExportSegments(clips: TimelineClip[]): ExportSegment[] {
  return buildSegmentsWithResolver(clips, resolveAudioPlayhead);
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.00';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

function readVideoElementMeta(
  url: string,
  name: string,
  revokeOnClear?: boolean
): Promise<Omit<MediaAsset, 'id'>> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = url;

    const cleanup = () => {
      video.removeAttribute('src');
      video.load();
    };

    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      const width = video.videoWidth || 0;
      const height = video.videoHeight || 0;
      // Some browsers load mp3 in <video> with 0×0 — treat as audio
      const kind: MediaKind = width > 0 && height > 0 ? 'video' : 'audio';
      resolve({
        name,
        url,
        duration,
        width,
        height,
        kind,
        revokeOnClear,
      });
      cleanup();
    };

    video.onerror = () => {
      cleanup();
      reject(new Error(`Could not read ${name}`));
    };
  });
}

function readAudioElementMeta(
  url: string,
  name: string,
  revokeOnClear?: boolean
): Promise<Omit<MediaAsset, 'id'>> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    audio.src = url;

    const cleanup = () => {
      audio.removeAttribute('src');
      audio.load();
    };

    audio.onloadedmetadata = () => {
      const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      resolve({
        name,
        url,
        duration,
        width: 0,
        height: 0,
        kind: 'audio',
        revokeOnClear,
      });
      cleanup();
    };

    audio.onerror = () => {
      cleanup();
      reject(new Error(`Could not read ${name}`));
    };
  });
}

export function loadVideoMeta(file: File): Promise<Omit<MediaAsset, 'id'>> {
  return loadMediaMeta(file);
}

export function loadMediaMeta(file: File): Promise<Omit<MediaAsset, 'id'>> {
  const url = URL.createObjectURL(file);
  const loader = isAudioFile(file)
    ? readAudioElementMeta(url, file.name, true)
    : readVideoElementMeta(url, file.name, true);
  return loader.catch((err) => {
    URL.revokeObjectURL(url);
    throw err;
  });
}

export function loadVideoMetaFromUrl(
  url: string,
  name: string
): Promise<Omit<MediaAsset, 'id'>> {
  if (/\.(mp3|wav|m4a|aac|flac|ogg|opus)(\?|$)/i.test(name) ||
      /\.(mp3|wav|m4a|aac|flac|ogg|opus)(\?|$)/i.test(url)) {
    return readAudioElementMeta(url, name, false);
  }
  return readVideoElementMeta(url, name, false);
}

export function pixelsPerSecond(zoom: number): number {
  return 40 * zoom;
}

/** Major ruler tick step (seconds) so marks stay ~60–80px apart. */
export function timelineTickStep(pps: number): number {
  const raw = 70 / Math.max(pps, 1);
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120];
  return steps.find((s) => s >= raw) ?? 120;
}

export function formatRulerLabel(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Evenly spaced ruler marks from 0 → duration (inclusive). */
export function buildTimelineTicks(duration: number, step: number): number[] {
  if (duration <= 0 || step <= 0) return [0];
  const ticks: number[] = [];
  for (let t = 0; t <= duration + 0.0001; t += step) {
    ticks.push(Number(t.toFixed(3)));
  }
  const last = ticks[ticks.length - 1];
  if (Math.abs(last - duration) > 0.05) ticks.push(Number(duration.toFixed(3)));
  return ticks;
}

const CANVAS_FONT_STACK: Record<string, string> = {
  impact: 'Impact, "Arial Black", sans-serif',
  bahnschrift: 'Bahnschrift, "Segoe UI", Arial, sans-serif',
  gothic: '"Century Gothic", "Tw Cen MT", sans-serif',
  segoe: '"Segoe UI", sans-serif',
  arial: 'Arial, sans-serif',
  trebuchet: '"Trebuchet MS", sans-serif',
  verdana: 'Verdana, sans-serif',
};

export type HookOverlaySettings = {
  text: string;
  font: string;
  textStyle: string;
  fontSize: number;
  textY: number;
};

/** Draw the on-video hook onto an export/preview canvas. */
export function drawHookOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  settings: HookOverlaySettings
): void {
  const text = (settings.text || '').trim();
  if (!text) return;

  const scale = width / 320;
  const fontSize = Math.max(14, settings.fontSize * scale);
  const padX = Math.max(8, Math.round(40 - settings.fontSize * 0.7) * scale);
  const fontStack = CANVAS_FONT_STACK[settings.font] || CANVAS_FONT_STACK.impact;
  const y = (clamp(settings.textY, 15, 85) / 100) * height;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${fontSize}px ${fontStack}`;

  const lines = text.toUpperCase().split(/\n+/);
  const lineHeight = fontSize * 1.15;
  const blockH = lines.length * lineHeight;
  const startY = y - blockH / 2 + lineHeight / 2;
  const style = (settings.textStyle || 'stroke').toLowerCase();

  if (style === 'box') {
    let maxW = 0;
    for (const line of lines) maxW = Math.max(maxW, ctx.measureText(line).width);
    const boxW = maxW + padX * 2;
    const boxH = blockH + fontSize * 0.45;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    const bx = (width - boxW) / 2;
    const by = y - boxH / 2;
    ctx.fillRect(bx, by, boxW, boxH);
  }

  lines.forEach((line, i) => {
    const ly = startY + i * lineHeight;
    const x = width / 2;
    if (style === 'neon') {
      ctx.fillStyle = '#00ffff';
      ctx.shadowColor = '#00ffff';
      ctx.shadowBlur = 18 * scale;
      ctx.fillText(line, x, ly);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#000';
      ctx.lineWidth = Math.max(1, fontSize * 0.06);
      ctx.strokeText(line, x, ly);
    } else if (style === 'yellow') {
      ctx.lineWidth = Math.max(2, fontSize * 0.12);
      ctx.strokeStyle = '#000';
      ctx.strokeText(line, x, ly);
      ctx.fillStyle = '#ffee00';
      ctx.fillText(line, x, ly);
    } else if (style === 'minimal') {
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 6 * scale;
      ctx.shadowOffsetX = 2 * scale;
      ctx.shadowOffsetY = 2 * scale;
      ctx.fillStyle = '#fff';
      ctx.fillText(line, x, ly);
      ctx.shadowBlur = 0;
    } else {
      // stroke / box fill
      ctx.lineWidth = Math.max(2, fontSize * 0.14);
      ctx.strokeStyle = '#000';
      ctx.strokeText(line, x, ly);
      ctx.fillStyle = '#fff';
      ctx.fillText(line, x, ly);
    }
  });

  ctx.restore();
}
