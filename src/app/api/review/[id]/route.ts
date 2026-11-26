import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { authForwardHeaders } from '@/lib/posterProxy';
import { getServiceSupabase } from '@/lib/supabase';
import {
  isYoutubeImportDenied,
  requireYoutubeImportAccess,
} from '@/lib/youtubeImportGuard';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const access = await requireYoutubeImportAccess(req);
  if (isYoutubeImportDenied(access)) return access;

  const { id } = await params;
  if (!id) {
    return NextResponse.json({ success: false, error: 'Missing candidate ID' }, { status: 400 });
  }

  const posterUrl = getPosterApiBaseUrl();
  if (posterUrl) {
    try {
      const res = await fetch(`${posterUrl}/api/review/${encodeURIComponent(id)}`, {
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          ...authForwardHeaders(req),
        },
      });
      const data = await res.json();
      return NextResponse.json(data, { status: res.status });
    } catch {
      // Fall through to Supabase
    }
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
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ success: false, error: 'Candidate not found' }, { status: 404 });
  }

  return NextResponse.json({ success: true, candidate: data });
}
