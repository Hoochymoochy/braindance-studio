import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase';
import { deriveLifecycle, extractYoutubeId, getPosterApiBaseUrl } from '@/lib/config';
import { Clip, Channel, Platform } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET() {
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
      queued: 0,
      scheduled: 0,
      publishing: 0,
      posted: 0,
      failed: 0,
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
      counts[lifecycle] = (counts[lifecycle] || 0) + 1;

      let video_url = null;
      if (row.storage_url && posterUrl) {
        const storageStr = String(row.storage_url);
        video_url = storageStr.startsWith('http')
          ? storageStr
          : `${posterUrl}/${storageStr.replace(/^\/+/, '')}`;
      }

      return {
        ...clipPartial,
        lifecycle,
        video_url,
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
  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: 'Supabase is not configured' },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const {
      url,
      start,
      end,
      title,
      caption,
      tags,
      platforms = ['youtube', 'instagram', 'tiktok'],
      scheduled_at,
    } = body;

    if (!url || !start || !end) {
      return NextResponse.json(
        { success: false, error: 'Missing required fields (url, start, end).' },
        { status: 400 }
      );
    }

    const videoId = extractYoutubeId(url);

    // 1. Insert clip row
    const { data: clip, error: clipError } = await supabase
      .from('clips')
      .insert({
        youtube_url: url,
        youtube_video_id: videoId,
        title: title || null,
        start_time: start,
        end_time: end,
        caption: caption || null,
        tags: Array.isArray(tags) ? tags : null,
        scheduled_at: scheduled_at || null,
        posted: false,
      })
      .select()
      .single();

    if (clipError) {
      return NextResponse.json({ success: false, error: clipError.message }, { status: 500 });
    }

    // 2. Insert channel rows
    const channelRows = (platforms as Platform[]).map((p) => ({
      clip_id: clip.id,
      platform: p,
      status: 'pending',
    }));

    if (channelRows.length > 0) {
      const { error: channelError } = await supabase.from('channels').insert(channelRows);
      if (channelError) {
        console.error('Failed to insert channel rows:', channelError);
      }
    }

    // Kick GPU render on the poster host → clips/{id}/clip.mp4
    // (metadata alone is not enough; the worker needs a local video file)
    const posterUrl = getPosterApiBaseUrl();
    let renderStatus: string | null = null;
    if (posterUrl) {
      try {
        const renderRes = await fetch(
          `${posterUrl}/api/clips/${encodeURIComponent(clip.id)}/render`,
          { method: 'POST' }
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
        channels: channelRows,
        platforms: Array.isArray(platforms) ? platforms : null,
      },
      render_status: renderStatus,
      message:
        renderStatus === 'rendering' || renderStatus === 'ready'
          ? 'Clip queued — rendering video on the poster backend.'
          : posterUrl
            ? 'Clip queued in Supabase, but poster render did not start. Check CLIP_API_BASE_URL / backend logs.'
            : 'Clip queued in Supabase only (CLIP_API_BASE_URL not set — no local video will be rendered).',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

