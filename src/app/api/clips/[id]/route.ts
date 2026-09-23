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

  const posterUrl = getPosterApiBaseUrl();
  const channels = (row.channels as Channel[]) || [];
  const clipPartial: Partial<Clip> = {
    ...row,
    channels,
  };
  const lifecycle = deriveLifecycle(clipPartial);

  let video_url = null;
  if (row.storage_url && posterUrl) {
    const storageStr = String(row.storage_url);
    video_url = storageStr.startsWith('http')
      ? storageStr
      : `${posterUrl}/${storageStr.replace(/^\/+/, '')}`;
  }

  return NextResponse.json({
    success: true,
    clip: { ...clipPartial, lifecycle, video_url },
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

  if ('posted' in body) updates.posted = Boolean(body.posted);
  if ('scheduled_at' in body) updates.scheduled_at = body.scheduled_at;
  if ('title' in body) updates.title = body.title;
  if ('caption' in body) updates.caption = body.caption;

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

