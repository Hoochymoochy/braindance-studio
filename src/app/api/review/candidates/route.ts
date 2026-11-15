import { NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { getServiceSupabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

function withPreviewCacheBust(
  previewUrl: string | null | undefined,
  posterUrl: string
): string | null {
  if (!previewUrl) return null;
  let url = previewUrl;
  if (url.startsWith('/') && posterUrl) {
    url = `${posterUrl}${url}`;
  }
  if (!url.includes('v=notitle')) {
    url += url.includes('?') ? '&v=notitle' : '?v=notitle';
  }
  return url;
}

export async function GET() {
  const posterUrl = getPosterApiBaseUrl();

  // Try fetching from the live FastAPI backend first
  if (posterUrl) {
    try {
      const res = await fetch(`${posterUrl}/api/review/candidates`, {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        const candidates = (data.candidates || []).map((c: Record<string, unknown>) => ({
          ...c,
          preview_url: withPreviewCacheBust(c.preview_url as string | null, posterUrl),
        }));
        return NextResponse.json({ ...data, candidates, count: candidates.length });
      }
    } catch {
      // Fall through to Supabase query
    }
  }

  // Fallback: Query Supabase directly
  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: 'Neither backend nor Supabase is configured.' },
      { status: 503 }
    );
  }

  try {
    const { data, error } = await supabase
      .from('discovery_candidates')
      .select('*')
      .eq('status', 'awaiting_review')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    // Format preview URL with poster base if relative
    const candidates = (data || []).map((c) => ({
      ...c,
      preview_url: withPreviewCacheBust(c.preview_url as string | null, posterUrl),
    }));

    return NextResponse.json({
      success: true,
      candidates,
      count: candidates.length,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

