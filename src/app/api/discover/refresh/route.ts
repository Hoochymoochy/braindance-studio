import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { authForwardHeaders } from '@/lib/posterProxy';
import {
  isYoutubeImportDenied,
  requireYoutubeImportAccess,
} from '@/lib/youtubeImportGuard';

export const dynamic = 'force-dynamic';

/**
 * Manually refresh Discover: expire stale moments, enqueue new Braindance sets,
 * and process a few discovery runs on the poster.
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

  let maxRuns = 2;
  try {
    const body = await req.json().catch(() => ({}));
    const raw = Number((body as { max_runs?: unknown })?.max_runs);
    if (Number.isFinite(raw) && raw >= 0) {
      maxRuns = Math.min(5, Math.floor(raw));
    }
  } catch {
    // default maxRuns
  }

  try {
    const url = new URL(`${posterUrl}/api/update-queue`);
    url.searchParams.set('process', 'true');
    url.searchParams.set('max_runs', String(maxRuns));

    const res = await fetch(url.toString(), {
      method: 'POST',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...authForwardHeaders(req),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          error:
            (data as { detail?: string; error?: string }).detail ||
            (data as { error?: string }).error ||
            'Discover refresh failed',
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
