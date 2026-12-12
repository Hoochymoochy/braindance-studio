import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { authForwardHeaders, ownerForwardHeaders } from '@/lib/posterProxy';
import { getServiceSupabase } from '@/lib/supabase';
import {
  isYoutubeImportDenied,
  requireYoutubeImportAccess,
} from '@/lib/youtubeImportGuard';

async function posterHeaders(req: NextRequest): Promise<Record<string, string>> {
  return {
    ...authForwardHeaders(req),
    ...(await ownerForwardHeaders(req)),
  };
}

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

type MomentIn = {
  start?: string;
  end?: string;
  start_time?: string;
  end_time?: string;
  caption?: string;
  title?: string;
  text?: string;
  comment_text?: string;
  comments?: unknown;
  source_comments?: unknown;
};

function normalizeTimestamp(value: unknown): string | null {
  const text = String(value ?? '').trim();
  if (!text) return null;
  // Accept HH:MM:SS, MM:SS, or bare seconds — pass through for poster/DB.
  return text;
}

function asCommentRows(raw: unknown, fallbackText?: string): Array<{ text: string }> {
  const out: Array<{ text: string }> = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && item.trim()) {
        out.push({ text: item.trim() });
      } else if (item && typeof item === 'object') {
        const text = String((item as { text?: unknown }).text ?? '').trim();
        if (text) out.push({ text });
      }
    }
  }
  const fallback = String(fallbackText || '').trim();
  if (fallback && !out.some((c) => c.text === fallback)) {
    out.unshift({ text: fallback });
  }
  return out;
}

function youtubeVideoId(rawUrl: string): string | null {
  const m =
    rawUrl.match(/[?&]v=([\w-]{11})/) ||
    rawUrl.match(/youtu\.be\/([\w-]{11})/) ||
    rawUrl.match(/\/(?:shorts|embed|live)\/([\w-]{11})/);
  return m ? m[1] : null;
}

function toSeconds(value: unknown): number | null {
  const text = String(value ?? '').trim();
  if (!text) return null;
  if (/^\d+(\.\d+)?$/.test(text)) return Number(text);
  const parts = text.split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/** Same rule as backend discovery.candidates.moments_match. */
function momentsMatch(
  aStart: unknown,
  aEnd: unknown,
  bStart: unknown,
  bEnd: unknown
): boolean {
  const as = toSeconds(aStart);
  const bs = toSeconds(bStart);
  if (as === null || bs === null) return false;
  let ae = toSeconds(aEnd);
  let be = toSeconds(bEnd);
  if (ae === null || ae <= as) ae = as + 30;
  if (be === null || be <= bs) be = bs + 30;
  if (Math.abs(as - bs) <= 5) return true;
  const overlap = Math.min(ae, be) - Math.max(as, bs);
  if (overlap <= 0) return false;
  const shorter = Math.min(ae - as, be - bs);
  return shorter > 0 && overlap >= shorter * 0.5;
}

async function hasActiveReadyTemplate(
  posterUrl: string,
  req: NextRequest
): Promise<boolean> {
  try {
    // Must forward owner id — poster filters templates strictly per creator.
    const res = await fetch(`${posterUrl}/api/templates`, {
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(await posterHeaders(req)),
      },
    });
    const data = await res.json().catch(() => null);
    const rows = (data?.templates || []) as Array<{
      active?: boolean;
      ready?: boolean;
    }>;
    return rows.some((t) => t.active && t.ready);
  } catch {
    return false;
  }
}

async function generateCaption(
  posterUrl: string,
  req: NextRequest,
  opts: {
    commentText: string;
    videoTitle: string;
    start: string;
    extras: string[];
  }
): Promise<string | null> {
  if (!opts.commentText.trim() && !opts.videoTitle.trim()) return null;
  try {
    const res = await fetch(`${posterUrl}/api/studio/caption`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(await posterHeaders(req)),
      },
      body: JSON.stringify({
        comment_text: opts.commentText || opts.videoTitle,
        video_title: opts.videoTitle,
        entry_timestamp: opts.start,
        extra_comments: opts.extras,
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return null;
    const caption = String(data?.caption || '').trim();
    return caption || null;
  } catch {
    return null;
  }
}

async function approveOnPoster(
  posterUrl: string,
  req: NextRequest,
  candidateId: string
): Promise<{ ok: boolean; candidate?: Record<string, unknown>; error?: string }> {
  try {
    const res = await fetch(
      `${posterUrl}/api/review/${encodeURIComponent(candidateId)}/approve`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(await posterHeaders(req)),
        },
        body: '{}',
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      return {
        ok: false,
        error:
          (typeof data.detail === 'string' && data.detail) ||
          data.error ||
          `Approve failed (${res.status})`,
      };
    }
    return {
      ok: true,
      candidate: (data.candidate || undefined) as Record<string, unknown> | undefined,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Fallback when the poster does not yet expose /api/studio/process-to-library. */
async function processViaExistingApis(
  req: NextRequest,
  posterUrl: string,
  body: Record<string, unknown>
) {
  const url = String(body.url || '').trim();
  if (!url) {
    return NextResponse.json(
      { success: false, error: 'url is required' },
      { status: 400 }
    );
  }

  const process = body.process === undefined ? true : Boolean(body.process);
  const generateCaptionFlag =
    body.generate_caption === undefined ? true : Boolean(body.generate_caption);
  const videoTitle = String(body.title || body.video_title || '').trim();

  const moments: Array<{
    start: string;
    end: string;
    caption: string | null;
    title: string | null;
    comments: Array<{ text: string }>;
    commentText: string;
  }> = [];

  const rawMoments = body.moments;
  if (Array.isArray(rawMoments) && rawMoments.length > 0) {
    for (const row of rawMoments as MomentIn[]) {
      if (!row || typeof row !== 'object') continue;
      const start = normalizeTimestamp(row.start ?? row.start_time);
      const end = normalizeTimestamp(row.end ?? row.end_time);
      if (!start || !end) continue;
      const commentText = String(row.comment_text || row.text || '').trim();
      moments.push({
        start,
        end,
        caption: String(row.caption || '').trim() || null,
        title: String(row.title || videoTitle || '').trim() || null,
        comments: asCommentRows(row.comments ?? row.source_comments, commentText),
        commentText,
      });
    }
  } else {
    const start = normalizeTimestamp(body.start ?? body.start_time);
    const end = normalizeTimestamp(body.end ?? body.end_time);
    if (!start || !end) {
      return NextResponse.json(
        { success: false, error: 'start/end (or moments[]) are required' },
        { status: 400 }
      );
    }
    const commentText = String(body.comment_text || body.text || '').trim();
    moments.push({
      start,
      end,
      caption: String(body.caption || '').trim() || null,
      title: videoTitle || null,
      comments: asCommentRows(body.comments ?? body.source_comments, commentText),
      commentText,
    });
  }

  if (moments.length === 0) {
    return NextResponse.json(
      { success: false, error: 'No valid moments to process' },
      { status: 400 }
    );
  }
  if (moments.length > 12) {
    return NextResponse.json(
      { success: false, error: 'At most 12 moments per request' },
      { status: 400 }
    );
  }

  // Prefer an early UI-friendly check, but don't hard-block solely on the
  // owner-filtered list — approve/render is the source of truth (same as Discover).
  if (process) {
    const ok = await hasActiveReadyTemplate(posterUrl, req);
    if (!ok) {
      // Still continue: poster may have active templates the list filter hides.
      // If none exist, approve will return the same Select-a-template message.
    }
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: 'Supabase is not configured on the web app.' },
      { status: 503 }
    );
  }

  const created: Array<Record<string, unknown>> = [];
  const failures: string[] = [];
  let processed = 0;
  let templateGateError: string | null = null;

  const videoId = youtubeVideoId(url);
  let duplicates = 0;

  for (const moment of moments) {
    // One moment = one candidate: reuse the Discover row, skip anything already
    // rendering / in Library.
    let reuse: Record<string, unknown> | null = null;
    if (videoId) {
      const { data: existing } = await supabase
        .from('discovery_candidates')
        .select('*')
        .ilike('youtube_url', `%${videoId}%`)
        .in('status', ['awaiting_review', 'approved', 'rendering', 'queued'])
        .order('created_at', { ascending: false })
        .limit(200);
      const matches = (existing || []).filter((r: Record<string, unknown>) =>
        momentsMatch(moment.start, moment.end, r.start_time, r.end_time)
      );
      const inLibrary = matches.find((r: Record<string, unknown>) =>
        ['approved', 'rendering', 'queued'].includes(String(r.status))
      );
      if (inLibrary) {
        duplicates += 1;
        created.push(inLibrary);
        continue;
      }
      reuse =
        matches.find((r: Record<string, unknown>) => r.status === 'awaiting_review') ||
        null;
    }
    if (reuse) {
      const reuseId = String(reuse.id || '');
      if (process && reuseId) {
        const approved = await approveOnPoster(posterUrl, req, reuseId);
        if (approved.ok) {
          processed += 1;
          created.push(approved.candidate || reuse);
        } else {
          failures.push(approved.error || `Failed to approve ${reuseId}`);
          created.push(reuse);
        }
      } else {
        created.push(reuse);
      }
      continue;
    }

    let caption = moment.caption;
    if (generateCaptionFlag && !caption) {
      const extras = moment.comments
        .slice(1, 7)
        .map((c) => c.text)
        .filter(Boolean);
      caption = await generateCaption(posterUrl, req, {
        commentText: moment.commentText || moment.comments[0]?.text || '',
        videoTitle: moment.title || videoTitle,
        start: moment.start,
        extras,
      });
    }
    if (!caption) {
      caption = moment.commentText || moment.title || videoTitle || 'DJ Clip';
    }

    const { data: row, error } = await supabase
      .from('discovery_candidates')
      .insert({
        youtube_url: url,
        start_time: moment.start,
        end_time: moment.end,
        title: moment.title || videoTitle || null,
        caption,
        source_comments: moment.comments,
        status: 'awaiting_review',
      })
      .select('*')
      .single();

    if (error || !row) {
      failures.push(error?.message || 'Failed to create candidate');
      continue;
    }

    const candidateId = String(row.id || '');
    if (process && candidateId) {
      const approved = await approveOnPoster(posterUrl, req, candidateId);
      if (approved.ok) {
        processed += 1;
        created.push(approved.candidate || row);
      } else {
        const err = approved.error || `Failed to approve ${candidateId}`;
        failures.push(err);
        if (/select a template|turn one on in templates/i.test(err)) {
          templateGateError = err;
        }
        created.push(row);
      }
    } else {
      created.push(row);
    }
  }

  if (templateGateError && processed === 0) {
    return NextResponse.json(
      { success: false, error: templateGateError, failures, candidates: created },
      { status: 400 }
    );
  }

  if (!created.length && failures.length) {
    return NextResponse.json(
      { success: false, error: failures.slice(0, 3).join(' · ') },
      { status: 500 }
    );
  }

  const n = created.length;
  const message =
    process && processed
      ? `Processing ${processed} moment${processed === 1 ? '' : 's'} with active templates — watch Library for final results.`
      : duplicates && n <= duplicates && !failures.length
        ? 'Already rendering or in Library — nothing new to process.'
        : n
        ? `Queued ${n} moment${n === 1 ? '' : 's'} for review in Discover.`
        : 'Nothing created.';

  return NextResponse.json({
    success: true,
    candidates: created,
    processed,
    duplicates,
    failures,
    message,
  });
}

export async function POST(req: NextRequest) {
  const access = await requireYoutubeImportAccess(req);
  if (isYoutubeImportDenied(access)) return access;

  const posterUrl = getPosterApiBaseUrl();
  if (!posterUrl) {
    return NextResponse.json(
      { success: false, error: 'CLIP_API_BASE_URL is not configured.' },
      { status: 503 }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  if (!body.url || typeof body.url !== 'string' || !body.url.trim()) {
    return NextResponse.json(
      { success: false, error: 'url is required' },
      { status: 400 }
    );
  }

  // Prefer the dedicated poster endpoint when deployed; otherwise use existing APIs.
  try {
    const res = await fetch(`${posterUrl}/api/studio/process-to-library`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(await posterHeaders(req)),
      },
      body: JSON.stringify(body),
    });

    if (res.status !== 404) {
      const data = await res.json().catch(() => ({
        success: false,
        error: `Poster returned ${res.status}`,
      }));

      if (!res.ok) {
        return NextResponse.json(
          {
            success: false,
            error:
              (typeof data.detail === 'string' && data.detail) ||
              data.error ||
              `Process failed (${res.status})`,
          },
          { status: res.status }
        );
      }

      return NextResponse.json(data);
    }
  } catch {
    // Fall through to local compose path.
  }

  return processViaExistingApis(req, posterUrl, body);
}
