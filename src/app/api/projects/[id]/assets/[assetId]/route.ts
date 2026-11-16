import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

type Ctx = { params: Promise<{ id: string; assetId: string }> };

/**
 * Proxy asset bytes from the poster host so the editor can play them same-origin.
 */
export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id, assetId } = await params;
  const posterUrl = getPosterApiBaseUrl();
  if (!posterUrl) {
    return NextResponse.json(
      { success: false, error: 'CLIP_API_BASE_URL is not configured' },
      { status: 503 }
    );
  }

  try {
    const upstream = await fetch(
      `${posterUrl}/api/projects/${encodeURIComponent(id)}/assets/${encodeURIComponent(assetId)}`,
      { cache: 'no-store' }
    );
    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => '');
      return NextResponse.json(
        {
          success: false,
          error: detail || `Asset not found (${upstream.status})`,
        },
        { status: upstream.status }
      );
    }

    const headers = new Headers();
    const contentType = upstream.headers.get('content-type');
    if (contentType) headers.set('Content-Type', contentType);
    headers.set('Cache-Control', 'private, max-age=3600');
    const disposition = upstream.headers.get('content-disposition');
    if (disposition) headers.set('Content-Disposition', disposition);

    return new NextResponse(upstream.body, {
      status: 200,
      headers,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Poster unreachable: ${msg}` },
      { status: 502 }
    );
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { id, assetId } = await params;
  const posterUrl = getPosterApiBaseUrl();
  if (!posterUrl) {
    return NextResponse.json(
      { success: false, error: 'CLIP_API_BASE_URL is not configured' },
      { status: 503 }
    );
  }

  try {
    const res = await fetch(
      `${posterUrl}/api/projects/${encodeURIComponent(id)}/assets/${encodeURIComponent(assetId)}`,
      { method: 'DELETE' }
    );
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          error:
            (data && (typeof data.detail === 'string' ? data.detail : data.error)) ||
            `Failed to delete asset (${res.status})`,
        },
        { status: res.status }
      );
    }
    return NextResponse.json(data || { success: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Poster unreachable: ${msg}` },
      { status: 502 }
    );
  }
}
