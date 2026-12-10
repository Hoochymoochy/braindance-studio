import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { authForwardHeaders } from '@/lib/posterProxy';
import { getServiceSupabase } from '@/lib/supabase';
import { friendlyYoutubeDownloadError } from '@/lib/youtubeDownloadErrors';
import {
  isYoutubeImportDenied,
  requireYoutubeImportAccess,
} from '@/lib/youtubeImportGuard';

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

function withFriendlyError(c: Record<string, unknown>): Record<string, unknown> {
  const status = String(c.status || '').toLowerCase();
  const err = c.error_message;
  if (typeof err !== 'string' || !err.trim()) return c;
  const lower = err.toLowerCase();
  // Preview-pipeline failures vs Library export failures both use status=failed.
  const stage =
    status === 'failed' &&
    (lower.includes('preview') || lower.includes('scanning the set'))
      ? 'preview'
      : 'export';
  return {
    ...c,
    error_message: friendlyYoutubeDownloadError(err, stage),
  };
}

export async function GET(req: NextRequest) {
  const access = await requireYoutubeImportAccess(req);
  if (isYoutubeImportDenied(access)) return access;

  const posterUrl = getPosterApiBaseUrl();

  // Try fetching from the live FastAPI backend first
  if (posterUrl) {
    try {
      const res = await fetch(`${posterUrl}/api/review/candidates`, {
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          ...authForwardHeaders(req),
        },
      });
      if (res.ok) {
        const data = await res.json();
        const mapRow = (c: Record<string, unknown>) =>
          withFriendlyError({
            ...c,
            preview_url: withPreviewCacheBust(
              c.preview_url as string | null,
              posterUrl
            ),
          });
        const candidates = (data.candidates || []).map(mapRow);
        const ready = (data.ready || []).map(mapRow);
        return NextResponse.json({
          ...data,
          candidates,
          ready,
          count: candidates.length,
        });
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

    const mapRow = (c: Record<string, unknown>) =>
      withFriendlyError({
        ...c,
        preview_url: withPreviewCacheBust(
          c.preview_url as string | null,
          posterUrl
        ),
      });

    const candidates = (data || []).map(mapRow);

    const { data: readyData } = await supabase
      .from('discovery_candidates')
      .select('*')
      .in('status', ['queued', 'rendering', 'approved', 'failed'])
      .order('created_at', { ascending: false })
      .limit(20);

    const ready = (readyData || []).map(mapRow);

    return NextResponse.json({
      success: true,
      candidates,
      ready,
      count: candidates.length,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

