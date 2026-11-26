import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { authForwardHeaders } from '@/lib/posterProxy';
import {
  isYoutubeImportDenied,
  requireYoutubeImportAccess,
} from '@/lib/youtubeImportGuard';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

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

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  if (!body.url || typeof body.url !== 'string' || !body.url.trim()) {
    return NextResponse.json(
      { success: false, error: 'url is required' },
      { status: 400 }
    );
  }

  try {
    const res = await fetch(`${posterUrl}/api/studio/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authForwardHeaders(req),
      },
      body: JSON.stringify({
        url: body.url,
        mode: body.mode || 'cluster',
        top_n: body.top_n ?? 8,
        duration_sec: body.duration_sec ?? 30,
        max_comments: body.max_comments ?? 400,
      }),
    });

    const data = await res.json().catch(() => ({
      success: false,
      error: `Poster returned ${res.status}`,
    }));

    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          error:
            (typeof data.detail === 'string' && data.detail) ||
            data.error ||
            `Comment scan failed (${res.status})`,
        },
        { status: res.status }
      );
    }

    return NextResponse.json(data);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Poster unreachable: ${msg}` },
      { status: 502 }
    );
  }
}
