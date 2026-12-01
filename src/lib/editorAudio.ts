/** Timeline audio mix for editor export (matches preview: Audio lanes win). */

import {
  type ExportSegment,
  type MediaAsset,
  buildAudioExportSegments,
  timelineDuration,
  type TimelineClip,
} from '@/lib/editor';

const DECODE_CACHE = new Map<string, Promise<AudioBuffer>>();

function silentBuffer(durationSec = 300, sampleRate = 44100): AudioBuffer {
  const frames = Math.max(1, Math.ceil(durationSec * sampleRate));
  const ctx = new OfflineAudioContext(2, frames, sampleRate);
  return ctx.createBuffer(2, frames, sampleRate);
}

async function decodeArrayBuffer(raw: ArrayBuffer): Promise<AudioBuffer> {
  const ctx = new AudioContext();
  try {
    // copy — decodeAudioData detaches the buffer in some browsers
    return await ctx.decodeAudioData(raw.slice(0));
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

/**
 * Decode timeline media for export.
 * Chrome often rejects raw MP4 video with "Unable to decode audio data";
 * fall back to backend FFmpeg → MP3, then decode that.
 */
async function decodeMediaAudio(
  url: string,
  hintName = 'clip'
): Promise<AudioBuffer> {
  let pending = DECODE_CACHE.get(url);
  if (!pending) {
    pending = (async () => {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Could not load media for audio mix (${res.status})`);
      }
      const raw = await res.arrayBuffer();
      if (raw.byteLength < 32) {
        return silentBuffer(1);
      }

      try {
        return await decodeArrayBuffer(raw);
      } catch {
        // Common for video/mp4 containers — extract audio via FFmpeg first.
      }

      try {
        const extMatch = hintName.match(/\.[^.]+$/) || url.match(/\.[a-z0-9]+(?:\?|$)/i);
        const ext = (extMatch?.[0] || '.mp4').replace(/\?.*$/, '');
        const stem =
          hintName.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_').slice(0, 40) ||
          'clip';
        const blob = new Blob([raw], { type: 'application/octet-stream' });
        const mp3 = await convertToMp3Blob(blob, `${stem}${ext}`, stem);
        const mp3Buf = await mp3.arrayBuffer();
        return await decodeArrayBuffer(mp3Buf);
      } catch (err: unknown) {
        console.warn('Audio decode failed; using silence for', url, err);
        return silentBuffer(1);
      }
    })();
    DECODE_CACHE.set(url, pending);
    pending.catch(() => {
      DECODE_CACHE.delete(url);
    });
  }
  return pending;
}

function segmentDuration(seg: ExportSegment): number {
  return Math.max(0, seg.localEnd - seg.localStart);
}

/** Build one AudioBuffer from the timeline (Audio section wins over video audio). */
export async function renderTimelineAudioBuffer(
  clips: TimelineClip[],
  assetMap: Map<string, MediaAsset>,
  mutedLanes?: ReadonlySet<number>
): Promise<AudioBuffer> {
  const segments = buildAudioExportSegments(clips);
  if (segments.length === 0) {
    throw new Error('Add clips to the timeline before exporting.');
  }

  const uniqueUrls = new Map<string, string>();
  for (const seg of segments) {
    if (mutedLanes?.has(seg.clip.lane)) continue;
    const asset = assetMap.get(seg.clip.assetId);
    if (!asset) continue;
    uniqueUrls.set(asset.id, asset.url);
  }

  const decoded = new Map<string, AudioBuffer>();
  await Promise.all(
    [...uniqueUrls.entries()].map(async ([id, url]) => {
      const asset = assetMap.get(id);
      decoded.set(id, await decodeMediaAudio(url, asset?.name || id));
    })
  );

  const sampleRate = [...decoded.values()][0]?.sampleRate || 44100;
  const totalSeconds = Math.max(0.05, timelineDuration(clips));

  const frameCount = Math.max(1, Math.ceil(totalSeconds * sampleRate));
  const offline = new OfflineAudioContext(2, frameCount, sampleRate);

  for (const seg of segments) {
    const dur = segmentDuration(seg);
    if (dur < 0.01) continue;

    if (mutedLanes?.has(seg.clip.lane)) {
      continue;
    }

    const srcBuf = decoded.get(seg.clip.assetId);
    if (!srcBuf) {
      continue;
    }

    const source = offline.createBufferSource();
    source.buffer = srcBuf;
    const offset = Math.max(0, Math.min(seg.localStart, srcBuf.duration - 0.01));
    const playDur = Math.min(dur, Math.max(0.01, srcBuf.duration - offset));
    source.connect(offline.destination);
    source.start(seg.timelineStart, offset, playDur);
  }

  return offline.startRendering();
}

export function pickRecorderMime(): { mime: string; ext: 'mp4' | 'webm' } {
  const mp4Candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1.4D401F,mp4a.40.2',
    'video/mp4',
  ];
  for (const mime of mp4Candidates) {
    if (
      typeof MediaRecorder !== 'undefined' &&
      MediaRecorder.isTypeSupported(mime)
    ) {
      return { mime, ext: 'mp4' };
    }
  }
  if (
    typeof MediaRecorder !== 'undefined' &&
    MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
  ) {
    return { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' };
  }
  if (
    typeof MediaRecorder !== 'undefined' &&
    MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
  ) {
    return { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' };
  }
  return { mime: 'video/webm', ext: 'webm' };
}

/** PCM WAV blob from an AudioBuffer (for backend → MP3). */
export function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const samples = buffer.length;
  const blockAlign = (numChannels * bitDepth) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples * blockAlign;
  const headerSize = 44;
  const array = new ArrayBuffer(headerSize + dataSize);
  const view = new DataView(array);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) channels.push(buffer.getChannelData(c));

  let offset = 44;
  for (let i = 0; i < samples; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i] ?? 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([array], { type: 'audio/wav' });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Send media/audio bytes to the backend FFmpeg converter; returns an MP3 blob. */
export async function convertToMp3Blob(
  file: Blob,
  filename: string,
  title?: string
): Promise<Blob> {
  const form = new FormData();
  form.append('file', file, filename);
  if (title?.trim()) form.append('title', title.trim());

  const poster = (process.env.NEXT_PUBLIC_CLIP_API_BASE_URL || '').replace(
    /\/+$/,
    ''
  );
  // Prefer direct poster upload so large media skips Vercel's body limit.
  const url = poster ? `${poster}/api/media/to-mp3` : '/api/media/to-mp3';
  const res = await fetch(url, { method: 'POST', body: form });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let detail = text.slice(0, 400);
    try {
      const parsed = JSON.parse(text) as { error?: string; detail?: string };
      detail = parsed.error || parsed.detail || detail;
    } catch {
      if (res.status === 413 || /^Request Entity/i.test(text)) {
        detail =
          'File is too large to convert through the web app. Use a smaller clip.';
      }
    }
    throw new Error(detail || `MP3 conversion failed (${res.status})`);
  }
  return res.blob();
}
