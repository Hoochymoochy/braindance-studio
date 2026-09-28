import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase';
import { getPosterApiBaseUrl } from '@/lib/config';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; platform: string }> }
) {
  const { id, platform } = await params;
  const cleanId = id?.trim();
  const cleanPlatform = platform?.trim().toLowerCase();

  if (!cleanId || !cleanPlatform) {
    return NextResponse.json(
      { success: false, error: 'Missing clip ID or platform' },
      { status: 400 }
    );
  }

  if (!['youtube', 'instagram', 'tiktok'].includes(cleanPlatform)) {
    return NextResponse.json(
      { success: false, error: `Invalid platform "${cleanPlatform}". Must be youtube, instagram, or tiktok.` },
      { status: 400 }
    );
  }

  const searchParams = req.nextUrl.searchParams;
  let force = searchParams.get('force') === 'true' || searchParams.get('force') === '1';
  let immediate = searchParams.get('immediate') !== 'false' && searchParams.get('immediate') !== '0';

  try {
    const body = await req.json();
    if (body && typeof body === 'object') {
      if (typeof body.force === 'boolean') force = body.force;
      if (typeof body.immediate === 'boolean') immediate = body.immediate;
    }
  } catch {
    // Request body may be empty; ignore
  }

  // 1. Try to contact the poster backend server if configured
  const posterUrl = getPosterApiBaseUrl();
  if (posterUrl) {
    try {
      const backendUrl = new URL(
        `${posterUrl}/api/clips/${encodeURIComponent(cleanId)}/retry/${encodeURIComponent(cleanPlatform)}`
      );
      backendUrl.searchParams.set('force', force ? 'true' : 'false');
      backendUrl.searchParams.set('immediate', immediate ? 'true' : 'false');

      const res = await fetch(backendUrl.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force, immediate }),
        signal: AbortSignal.timeout(60000),
      });

      const data = await res.json().catch(() => null);

      if (res.ok) {
        return NextResponse.json(data || { success: true, platform: cleanPlatform });
      } else {
        const errorMsg =
          data?.detail || data?.error || data?.message || `Backend returned status ${res.status}`;
        return NextResponse.json(
          { success: false, error: errorMsg, ...data },
          { status: res.status }
        );
      }
    } catch (err: unknown) {
      console.warn(`[Retry Platform API] Backend unreachable at ${posterUrl}, falling back to database:`, err);
    }
  }

  // 2. Fallback to direct Supabase update if backend is unreachable
  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: 'Poster backend unreachable and Supabase not configured' },
      { status: 503 }
    );
  }

  const { data: channel, error: chErr } = await supabase
    .from('channels')
    .select('*')
    .eq('clip_id', cleanId)
    .eq('platform', cleanPlatform)
    .maybeSingle();

  if (chErr) {
    return NextResponse.json({ success: false, error: chErr.message }, { status: 500 });
  }

  if (!channel) {
    return NextResponse.json(
      { success: false, error: `No ${cleanPlatform} channel row found for clip ${cleanId}` },
      { status: 404 }
    );
  }

  const currentStatus = (channel.status || '').toLowerCase();
  if (currentStatus === 'success' && !force) {
    return NextResponse.json(
      {
        success: false,
        error: `${cleanPlatform} already succeeded (post_url=${channel.post_url}). Pass force=true to retry.`,
      },
      { status: 400 }
    );
  }
  if (currentStatus === 'uncertain' && !force) {
    return NextResponse.json(
      {
        success: false,
        error: `${cleanPlatform} is uncertain. Verify the account first, then pass force=true to retry.`,
      },
      { status: 400 }
    );
  }

  // Reset channel to pending
  const { data: updatedChannel, error: updateErr } = await supabase
    .from('channels')
    .update({
      status: 'pending',
      error_message: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', channel.id)
    .select()
    .single();

  if (updateErr) {
    return NextResponse.json({ success: false, error: updateErr.message }, { status: 500 });
  }

  // Mark clip as not posted
  await supabase
    .from('clips')
    .update({ posted: false, updated_at: new Date().toISOString() })
    .eq('id', cleanId);

  return NextResponse.json({
    success: true,
    clip_id: cleanId,
    platform: cleanPlatform,
    channel: updatedChannel,
    message: `${cleanPlatform} channel reset to pending.`,
    backend_notified: false,
  });
}
