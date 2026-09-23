import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase';
import { getPosterApiBaseUrl } from '@/lib/config';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Supabase not configured' }, { status: 503 });
  }

  // 1. Reset channels with status 'failed' to 'pending'
  const { error: channelError } = await supabase
    .from('channels')
    .update({ status: 'pending', error_message: null, updated_at: new Date().toISOString() })
    .eq('clip_id', id)
    .eq('status', 'failed');

  if (channelError) {
    return NextResponse.json({ success: false, error: channelError.message }, { status: 500 });
  }

  // 2. Mark clip as posted = false so scheduler picks it up
  const { data: clip, error: clipError } = await supabase
    .from('clips')
    .update({ posted: false, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*, channels(*)')
    .single();

  if (clipError) {
    return NextResponse.json({ success: false, error: clipError.message }, { status: 500 });
  }

  // 3. Notify poster backend if running
  const posterUrl = getPosterApiBaseUrl();
  if (posterUrl) {
    try {
      await fetch(`${posterUrl}/api/update-queue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clip_id: id }),
      }).catch(() => {});
    } catch {
      // non-blocking
    }
  }

  return NextResponse.json({
    success: true,
    clip,
    message: 'Failed channels reset to pending.',
  });
}

