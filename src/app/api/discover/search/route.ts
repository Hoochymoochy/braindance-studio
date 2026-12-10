import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { authForwardHeaders } from '@/lib/posterProxy';
import {
  isYoutubeImportDenied,
  requireYoutubeImportAccess,
} from '@/lib/youtubeImportGuard';

export const dynamic = 'force-dynamic';

/**
 * YouTube search → age filter → enqueue → process moments for Discover bulk review.
 */
export async function POST(req: NextRequest) {
  const access = await requireYoutubeImportAccess(req);
  if (isYoutubeImportDenied(access)) return access;

  const posterUrl = getPosterApiBaseUrl();
  if (!posterUrl) {
    return NextResponse.json(
      { success: false, error: 'CLIP_API_BASE_URL is not configured.' },
      { status: 503 }
    );
  }

  let body: {
    query?: string;
    max_results?: number;
    max_age_days?: number;
    process?: boolean;
    max_runs?: number;
  } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const query = String(body.query || '').trim();
  if (!query) {
    return NextResponse.json(
      { success: false, error: 'query is required' },
      { status: 400 }
    );
  }

  const maxResults = Number.isFinite(Number(body.max_results))
    ? Math.min(40, Math.max(1, Math.floor(Number(body.max_results))))
    : 15;
  const maxAgeDays = Number.isFinite(Number(body.max_age_days))
    ? Math.max(0, Number(body.max_age_days))
    : 7;
  const maxRuns = Number.isFinite(Number(body.max_runs))
    ? Math.min(15, Math.max(0, Math.floor(Number(body.max_runs))))
    : 5;
  const process = body.process !== false;

  try {
    const res = await fetch(`${posterUrl}/api/discover/search`, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...authForwardHeaders(req),
      },
      body: JSON.stringify({
        query,
        max_results: maxResults,
        max_age_days: maxAgeDays,
        process,
        max_runs: maxRuns,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          error:
            (data as { detail?: string; error?: string }).detail ||
            (data as { error?: string }).error ||
            'YouTube search failed',
        },
        { status: res.status }
      );
    }
    return NextResponse.json({ success: true, ...data });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 502 });
  }
}
