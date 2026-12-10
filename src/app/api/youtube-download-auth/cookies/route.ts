import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { authForwardHeaders } from '@/lib/posterProxy';
import {
  isYoutubeImportDenied,
  requireYoutubeImportAccess,
} from '@/lib/youtubeImportGuard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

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

  let body: FormData;
  try {
    body = await req.formData();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Expected multipart form data.' },
      { status: 400 }
    );
  }

  const forward = new FormData();
  const cookies = body.get('cookies');
  const file = body.get('file');
  if (typeof cookies === 'string' && cookies.trim()) {
    forward.set('cookies', cookies);
  }
  if (file instanceof File && file.size > 0) {
    forward.set('file', file, file.name || 'cookies.txt');
  }
  if (![...forward.keys()].length) {
    return NextResponse.json(
      { success: false, error: 'Provide cookies text or a cookies.txt file.' },
      { status: 400 }
    );
  }

  try {
    const res = await fetch(`${posterUrl}/api/youtube-download-auth/cookies`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        ...authForwardHeaders(req),
      },
      body: forward,
    });
    const data = (await res.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    // FastAPI uses `detail`; Studio reads `error` / `message` too.
    if (
      res.status >= 400 &&
      typeof data.detail === 'string' &&
      !data.error &&
      !data.message
    ) {
      data.error = data.detail;
      data.message = data.detail;
      data.success = false;
    }
    return NextResponse.json(data, { status: res.status });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : String(err),
      },
      { status: 502 }
    );
  }
}
