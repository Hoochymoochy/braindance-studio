import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase';
import { extractYoutubeId, normalizeYoutubeUrl } from '@/lib/config';
import {
  isYoutubeImportDenied,
  requireYoutubeImportAccess,
} from '@/lib/youtubeImportGuard';

export async function POST(req: NextRequest) {
  const access = await requireYoutubeImportAccess(req);
  if (isYoutubeImportDenied(access)) return access;

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ success: true, exists: false, configured: false });
  }

  try {
    const { url } = await req.json();
    if (!url) {
      return NextResponse.json({ success: false, error: 'URL is required' }, { status: 400 });
    }

    const videoId = extractYoutubeId(url);
    const normalized = normalizeYoutubeUrl(url);

    let query = supabase.from('clips').select('id, title, start_time, end_time, posted, scheduled_at, created_at');

    if (videoId) {
      query = query.or(`youtube_video_id.eq.${videoId},youtube_url.eq.${normalized},youtube_url.eq.${url}`);
    } else {
      query = query.eq('youtube_url', url);
    }

    const { data: clips, error } = await query.limit(5);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      exists: (clips || []).length > 0,
      count: (clips || []).length,
      clips: clips || [],
      normalized_url: normalized,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

