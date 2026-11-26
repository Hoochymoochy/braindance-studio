import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase';
import {
  deriveLifecycle,
  extractYoutubeId,
  getPosterApiBaseUrl,
  normalizeYoutubeUrl,
} from '@/lib/config';
import { authForwardHeaders } from '@/lib/posterProxy';
import {
  isYoutubeImportDenied,
  requireYoutubeImportAccess,
} from '@/lib/youtubeImportGuard';
import { Clip, Channel } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = await requireYoutubeImportAccess(req);
  if (isYoutubeImportDenied(access)) return access;

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: 'Supabase is not configured' },
      { status: 503 }
    );
  }

  try {
    const { data: rawClips, error } = await supabase
      .from('clips')
      .select('*, channels(*)')
      .order('created_at', { ascending: false })
      .limit(300);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const posterUrl = getPosterApiBaseUrl();

    const counts = {
      total: 0,
      ready: 0,
      rendering: 0,
    };

    const clips: Clip[] = (rawClips || []).map((row: Record<string, unknown>) => {
      const channels = (row.channels as Channel[]) || [];
      const clipPartial: Partial<Clip> = {
        id: String(row.id),
        youtube_url: String(row.youtube_url || ''),
        youtube_video_id: (row.youtube_video_id as string) || null,
        title: (row.title as string) || null,
        start_time: (row.start_time as string) || null,
        end_time: (row.end_time as string) || null,
        storage_url: (row.storage_url as string) || null,
        posted: Boolean(row.posted),
        scheduled_at: (row.scheduled_at as string) || null,
        caption: (row.caption as string) || null,
        tags: (row.tags as string[]) || null,
        platforms:
          (row.platforms as string[]) ||
          (channels.length > 0 ? channels.map((c) => c.platform) : null),
        created_at: String(row.created_at || ''),
        updated_at: String(row.updated_at || ''),
        channels,
      };

      const lifecycle = deriveLifecycle(clipPartial);
      counts.total += 1;
      if (lifecycle === 'ready') counts.ready += 1;
      else counts.rendering += 1;

      const clipId = String(row.id);
      let video_url: string | null = null;
      let download_url: string | null = null;
      if (row.storage_url) {
        // Prefer Next proxy so the browser never needs direct poster access.
        video_url = `/api/clips/${clipId}/download?inline=1`;
        download_url = `/api/clips/${clipId}/download`;
        // Fallback absolute poster URL when proxy is unavailable offline.
        if (posterUrl) {
          const storageStr = String(row.storage_url);
          if (storageStr.startsWith('http')) {
            video_url = storageStr;
          }
        }
      }

      return {
        ...clipPartial,
        lifecycle,
        video_url,
        download_url,
        ready: Boolean(row.storage_url),
      } as Clip;
    });

    return NextResponse.json({
      success: true,
      clips,
      counts,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const access = await requireYoutubeImportAccess(req);
  if (isYoutubeImportDenied(access)) return access;

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: 'Supabase is not configured' },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const { url, start, end, title, caption, tags } = body;

    if (!url || !start || !end) {
      return NextResponse.json(
        { success: false, error: 'Missing required fields (url, start, end).' },
        { status: 400 }
      );
    }

    const videoId = extractYoutubeId(url);
    const cleanUrl = normalizeYoutubeUrl(url);

    // Insert clip metadata only — no social channel rows (download-only mode).
    const { data: clip, error: clipError } = await supabase
      .from('clips')
      .insert({
        youtube_url: cleanUrl || url,
        youtube_video_id: videoId,
        title: title || null,
        start_time: start,
        end_time: end,
        caption: caption || null,
        tags: Array.isArray(tags) ? tags : null,
        scheduled_at: null,
        posted: false,
      })
      .select()
      .single();

    if (clipError) {
      return NextResponse.json({ success: false, error: clipError.message }, { status: 500 });
    }

    // Kick GPU render on the poster host → clips/{id}/clip.mp4
    const posterUrl = getPosterApiBaseUrl();
    let renderStatus: string | null = null;
    if (posterUrl) {
      try {
        const renderRes = await fetch(
          `${posterUrl}/api/clips/${encodeURIComponent(clip.id)}/render`,
          {
            method: 'POST',
            headers: authForwardHeaders(req),
          }
        );
        const renderBody = await renderRes.json().catch(() => null);
        if (renderRes.ok) {
          renderStatus = (renderBody && renderBody.status) || 'rendering';
        } else {
          renderStatus = 'failed_to_start';
          console.error('Poster render kickoff failed:', renderRes.status, renderBody);
        }
      } catch (err) {
        renderStatus = 'unreachable';
        console.error('Poster render kickoff error:', err);
      }
    }

    return NextResponse.json({
      success: true,
      clip: {
        ...clip,
        channels: [],
        platforms: [],
        download_url: `/api/clips/${clip.id}/download`,
      },
      render_status: renderStatus,
      message:
        renderStatus === 'rendering' || renderStatus === 'ready'
          ? 'Rendering your clip — download will be ready shortly.'
          : posterUrl
            ? 'Clip saved, but render did not start. Check CLIP_API_BASE_URL / backend logs.'
            : 'Clip saved in Supabase only (CLIP_API_BASE_URL not set — nothing to render).',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

