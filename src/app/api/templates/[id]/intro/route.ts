import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { ownerForwardHeaders } from '@/lib/posterProxy';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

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

  try {
    const upstream = await fetch(
      `${posterUrl}/api/templates/${encodeURIComponent(id)}/intro`,
      {
        cache: 'no-store',
        headers: {
          ...(await ownerForwardHeaders(req)),
        },
      }
    );
    if (!upstream.ok) {
      const data = await upstream.json().catch(() => ({}));
      return NextResponse.json(
        {
          success: false,
          error:
            (typeof data.detail === 'string' && data.detail) ||
            data.error ||
            'Intro bumper not found',
        },
        { status: upstream.status }
      );
    }
    const buf = await upstream.arrayBuffer();
    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type':
          upstream.headers.get('content-type') || 'video/mp4',
        'Cache-Control': 'private, max-age=60',
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 502 });
  }
}

export async function POST(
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

  try {
    const form = await req.formData();
    const upstream = await fetch(
      `${posterUrl}/api/templates/${encodeURIComponent(id)}/intro`,
      {
        method: 'POST',
        body: form,
        headers: {
          ...(await ownerForwardHeaders(req)),
        },
      }
    );
    const data = await upstream.json().catch(() => ({}));
    return NextResponse.json(data, { status: upstream.status });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 502 });
  }
}
