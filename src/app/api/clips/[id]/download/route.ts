import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Proxy (not redirect) the poster host MP4 so <video> and downloads work
 * reliably on localhost without cross-origin redirect issues.
 * ?inline=1 → playable in <video>; otherwise forces attachment download.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const posterUrl = getPosterApiBaseUrl();
  if (!posterUrl) {
    return NextResponse.json(
      { success: false, error: 'CLIP_API_BASE_URL is not configured' },
      { status: 503 }
    );
  }

  const inline = req.nextUrl.searchParams.get('inline') === '1';
  const variant = (req.nextUrl.searchParams.get('variant') || 'header').trim();
  const query = new URLSearchParams({
    inline: inline ? 'true' : 'false',
    variant,
  });
  const upstream = `${posterUrl}/api/clips/${encodeURIComponent(id)}/download?${query.toString()}`;

  try {
    const range = req.headers.get('range');
    const headers: HeadersInit = { Accept: 'video/mp4,*/*' };
    if (range) headers.Range = range;

    const res = await fetch(upstream, {
      headers,
      cache: 'no-store',
      redirect: 'follow',
    });

    if (!res.ok && res.status !== 206) {
      const detail = await res.text().catch(() => '');
      return NextResponse.json(
        {
          success: false,
          error: detail || `Upstream download failed (${res.status})`,
        },
        { status: res.status }
      );
    }

    const outHeaders = new Headers();
    const pass = [
      'content-type',
      'content-length',
      'content-range',
      'accept-ranges',
      'content-disposition',
      'cache-control',
    ];
    for (const key of pass) {
      const value = res.headers.get(key);
      if (value) outHeaders.set(key, value);
    }
    if (!outHeaders.has('content-type')) {
      outHeaders.set('content-type', 'video/mp4');
    }
    if (!outHeaders.has('cache-control')) {
      outHeaders.set('cache-control', 'private, max-age=60');
    }

    return new NextResponse(res.body, {
      status: res.status,
      headers: outHeaders,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 502 });
  }
}
