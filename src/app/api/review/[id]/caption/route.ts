import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { authForwardHeaders } from '@/lib/posterProxy';
import { getServiceSupabase } from '@/lib/supabase';
import {
  isYoutubeImportDenied,
  requireYoutubeImportAccess,
} from '@/lib/youtubeImportGuard';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const access = await requireYoutubeImportAccess(req);
  if (isYoutubeImportDenied(access)) return access;

  const { id } = await params;
  if (!id) {
    return NextResponse.json({ success: false, error: 'Missing candidate ID' }, { status: 400 });
  }

  let body: { caption?: string; rewrite?: boolean } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const rewrite = Boolean(body.rewrite);
  const caption = String(body.caption || '').trim();
  if (!rewrite && !caption) {
    return NextResponse.json(
      { success: false, error: 'Caption cannot be empty' },
      { status: 400 }
    );
  }

  const posterUrl = getPosterApiBaseUrl();
  if (posterUrl) {
    try {
      const res = await fetch(`${posterUrl}/api/review/${encodeURIComponent(id)}/caption`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authForwardHeaders(req),
        },
        body: JSON.stringify(rewrite ? { rewrite: true } : { caption }),
      });
      // Older backends may not have /caption yet — fall through.
      if (res.status !== 404) {
        const data = await res.json();
        return NextResponse.json(data, { status: res.status });
      }
    } catch {
      // Fall through below.
    }

    if (rewrite) {
      try {
        const res = await fetch(
          `${posterUrl}/api/review/${encodeURIComponent(id)}/decline`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...authForwardHeaders(req),
            },
            body: JSON.stringify({ reason: 'caption_bad' }),
          }
        );
        const data = await res.json();
        return NextResponse.json(data, { status: res.status });
      } catch {
        return NextResponse.json(
          { success: false, error: 'Backend unreachable for AI rewrite' },
          { status: 503 }
        );
      }
    }
  }

  if (rewrite) {
    return NextResponse.json(
      { success: false, error: 'AI rewrite requires the render backend.' },
      { status: 503 }
    );
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: 'Backend unreachable and Supabase unconfigured.' },
      { status: 503 }
    );
  }

  const { data, error } = await supabase
    .from('discovery_candidates')
    .update({
      caption,
      decline_reason: null,
      error_message: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('status', 'awaiting_review')
    .select()
    .single();

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    candidate: data,
    message: 'Caption updated.',
  });
}
