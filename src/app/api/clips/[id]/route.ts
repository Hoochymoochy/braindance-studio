import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase';
import { deriveLifecycle, getPosterApiBaseUrl } from '@/lib/config';
import { Clip, Channel } from '@/types';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Supabase not configured' }, { status: 503 });
  }

  const { data: row, error } = await supabase
    .from('clips')
    .select('*, channels(*)')
    .eq('id', id)
    .single();

  if (error || !row) {
    return NextResponse.json({ success: false, error: error?.message || 'Clip not found' }, { status: 404 });
  }

  const channels = (row.channels as Channel[]) || [];
  const clipPartial: Partial<Clip> = {
    ...row,
    channels,
  };

  // Prefer live renderer status (disk + in-memory fail/ready) over Supabase alone.
  let backendReady = false;
  let renderStatus: string | null = null;
  let renderError: string | null = null;
  const posterUrl = getPosterApiBaseUrl();
  if (posterUrl) {
    try {
      const upstream = await fetch(`${posterUrl}/api/clips/${encodeURIComponent(id)}`, {
        cache: 'no-store',
      });
      if (upstream.ok) {
        const body = await upstream.json();
        backendReady = Boolean(body.video_exists || body.ready);
        renderStatus = (body.render_status as string) || null;
        renderError = (body.render_error as string) || null;
        if (backendReady && !row.storage_url) {
          row.storage_url = body.storage_url || `clips/${id}/clip.mp4`;
        }
      }
    } catch {
      // non-fatal — fall back to Supabase fields
    }
  }

  const lifecycle = deriveLifecycle(clipPartial);
  const ready = Boolean(row.storage_url) || backendReady;

  let video_url: string | null = null;
  let download_url: string | null = null;
  if (ready) {
    video_url = `/api/clips/${id}/download?inline=1`;
    download_url = `/api/clips/${id}/download`;
  }

  return NextResponse.json({
    success: true,
    clip: {
      ...clipPartial,
      storage_url: row.storage_url,
      lifecycle: ready ? 'ready' : lifecycle,
      video_url,
      download_url,
      ready,
      render_status: renderStatus || (ready ? 'ready' : 'rendering'),
      render_error: renderError,
    },
  });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Supabase not configured' }, { status: 503 });
  }

  // 1. Delete from Supabase
  const { error } = await supabase.from('clips').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  // 2. Also notify the poster backend to clean up video storage
  const posterUrl = getPosterApiBaseUrl();
  let remoteCleanup = null;
  if (posterUrl) {
    try {
      const res = await fetch(`${posterUrl}/api/clips/${id}`, { method: 'DELETE' });
      if (res.ok) {
        remoteCleanup = await res.json();
      }
    } catch {
      // non-fatal
    }
  }

  return NextResponse.json({
    success: true,
    id,
    remote_cleanup: remoteCleanup,
    message: 'Clip deleted successfully',
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Supabase not configured' }, { status: 503 });
  }

  const body = await req.json();
  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  // Download-only: allow metadata edits; ignore posting/schedule fields from older clients.
  if ('title' in body) updates.title = body.title;
  if ('caption' in body) updates.caption = body.caption;
  if ('tags' in body) updates.tags = body.tags;

  const { data, error } = await supabase
    .from('clips')
    .update(updates)
    .eq('id', id)
    .select('*, channels(*)')
    .single();

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, clip: data });
}

