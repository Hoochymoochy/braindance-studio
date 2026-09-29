import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase';
import { getPosterApiBaseUrl } from '@/lib/config';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const cleanId = id?.trim();
  if (!cleanId) {
    return NextResponse.json({ success: false, error: 'Missing clip ID' }, { status: 400 });
  }

  const searchParams = req.nextUrl.searchParams;
  let platform = searchParams.get('platform')?.trim().toLowerCase() || null;
  let force = searchParams.get('force') === 'true' || searchParams.get('force') === '1';
  let immediate = searchParams.get('immediate') !== 'false' && searchParams.get('immediate') !== '0';

  try {
    const body = await req.json();
    if (body && typeof body === 'object') {
      if (typeof body.platform === 'string') platform = body.platform.trim().toLowerCase();
      if (typeof body.force === 'boolean') force = body.force;
      if (typeof body.immediate === 'boolean') immediate = body.immediate;
    }
  } catch {
    // Request body may be empty; ignore
  }

  const posterUrl = getPosterApiBaseUrl();

  // 1. If backend server is configured, forward to the backend retry endpoints
  if (posterUrl) {
    try {
      const endpoint = platform
        ? `${posterUrl}/api/clips/${encodeURIComponent(cleanId)}/retry/${encodeURIComponent(platform)}`
        : `${posterUrl}/api/clips/${encodeURIComponent(cleanId)}/retry`;

      const targetUrl = new URL(endpoint);
      targetUrl.searchParams.set('force', force ? 'true' : 'false');
      targetUrl.searchParams.set('immediate', immediate ? 'true' : 'false');
      if (platform && !endpoint.includes(`/${platform}`)) {
        targetUrl.searchParams.set('platform', platform);
      }

      const res = await fetch(targetUrl.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform, force, immediate }),
        signal: AbortSignal.timeout(60000),
      });

      const data = await res.json().catch(() => null);

      if (res.ok) {
        return NextResponse.json(data || { success: true });
      } else if (res.status === 404) {
        console.warn(`[Retry API] Backend endpoint returned 404 (${targetUrl.pathname}), falling back to direct Supabase update.`);
      } else {
        const errorMsg =
          data?.detail || data?.error || data?.message || `Backend returned status ${res.status}`;
        return NextResponse.json(
          { success: false, error: errorMsg, ...data },
          { status: res.status }
        );
      }
    } catch (err: unknown) {
      console.warn(`[Retry API] Backend unreachable at ${posterUrl}, falling back to database:`, err);
    }
  }

  // 2. Direct Supabase fallback if backend is unreachable
  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: 'Poster backend unreachable and Supabase not configured' },
      { status: 503 }
    );
  }

  if (platform) {
    // Retry specific platform
    const { data: channel, error: chErr } = await supabase
      .from('channels')
      .select('*')
      .eq('clip_id', cleanId)
      .eq('platform', platform)
      .maybeSingle();

    if (chErr) {
      return NextResponse.json({ success: false, error: chErr.message }, { status: 500 });
    }
    if (!channel) {
      return NextResponse.json(
        { success: false, error: `No ${platform} channel found for clip ${cleanId}` },
        { status: 404 }
      );
    }

    if (channel.status === 'success' && !force) {
      return NextResponse.json(
        { success: false, error: `${platform} already succeeded. Pass force=true to retry.` },
        { status: 400 }
      );
    }

    const { data: updatedChannel, error: updateErr } = await supabase
      .from('channels')
      .update({ status: 'pending', error_message: null, updated_at: new Date().toISOString() })
      .eq('id', channel.id)
      .select()
      .single();

    if (updateErr) {
      return NextResponse.json({ success: false, error: updateErr.message }, { status: 500 });
    }

    await supabase
      .from('clips')
      .update({ posted: false, updated_at: new Date().toISOString() })
      .eq('id', cleanId);

    return NextResponse.json({
      success: true,
      clip_id: cleanId,
      platform,
      channel: updatedChannel,
      message: `${platform} channel reset to pending.`,
      backend_notified: false,
    });
  }

  // Retry all failed channels
  const query = supabase
    .from('channels')
    .update({ status: 'pending', error_message: null, updated_at: new Date().toISOString() })
    .eq('clip_id', cleanId);

  if (force) {
    query.in('status', ['failed', 'uncertain']);
  } else {
    query.eq('status', 'failed');
  }

  const { error: channelError } = await query;
  if (channelError) {
    return NextResponse.json({ success: false, error: channelError.message }, { status: 500 });
  }

  // Mark clip as posted = false so scheduler or worker picks it up
  const { data: clip, error: clipError } = await supabase
    .from('clips')
    .update({ posted: false, updated_at: new Date().toISOString() })
    .eq('id', cleanId)
    .select('*, channels(*)')
    .single();

  if (clipError) {
    return NextResponse.json({ success: false, error: clipError.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    clip,
    message: 'Failed channels reset to pending.',
    backend_notified: false,
  });
}
