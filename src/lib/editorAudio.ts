/** Timeline audio mix for editor export (matches preview: Audio lanes win). */

import {
  type ExportSegment,
  type MediaAsset,
  buildAudioExportSegments,
  type TimelineClip,
} from '@/lib/editor';

const DECODE_CACHE = new Map<string, Promise<AudioBuffer>>();

async function decodeMediaAudio(url: string): Promise<AudioBuffer> {
  let pending = DECODE_CACHE.get(url);
  if (!pending) {
    pending = (async () => {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Could not load media for audio mix (${res.status})`);
      }
      const raw = await res.arrayBuffer();
      const ctx = new AudioContext();
      try {
        return await ctx.decodeAudioData(raw.slice(0));
      } finally {
        await ctx.close().catch(() => undefined);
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
      decoded.set(id, await decodeMediaAudio(url));
    })
  );

  const sampleRate = [...decoded.values()][0]?.sampleRate || 44100;
  const totalSeconds = segments.reduce((sum, seg) => sum + segmentDuration(seg), 0);
  if (totalSeconds < 0.05) {
    throw new Error('Timeline is too short to export.');
  }

  const frameCount = Math.max(1, Math.ceil(totalSeconds * sampleRate));
  const offline = new OfflineAudioContext(2, frameCount, sampleRate);
  let cursor = 0;

  for (const seg of segments) {
    const dur = segmentDuration(seg);
    if (dur < 0.01) continue;

    if (mutedLanes?.has(seg.clip.lane)) {
      cursor += dur;
      continue;
    }

    const srcBuf = decoded.get(seg.clip.assetId);
    if (!srcBuf) {
      cursor += dur;
      continue;
    }

    const source = offline.createBufferSource();
    source.buffer = srcBuf;
    const offset = Math.max(0, Math.min(seg.localStart, srcBuf.duration - 0.01));
    const playDur = Math.min(dur, Math.max(0.01, srcBuf.duration - offset));
    source.connect(offline.destination);
    source.start(cursor, offset, playDur);
    cursor += playDur;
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
