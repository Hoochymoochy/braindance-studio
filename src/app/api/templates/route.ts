import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { ownerForwardHeaders } from '@/lib/posterProxy';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const posterUrl = getPosterApiBaseUrl();
  if (!posterUrl) {
    return NextResponse.json(
      { success: false, error: 'CLIP_API_BASE_URL is not configured', templates: [], intro: false },
      { status: 503 }
    );
  }

  try {
    const res = await fetch(`${posterUrl}/api/templates`, {
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(await ownerForwardHeaders(req)),
      },
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: msg, templates: [], intro: false },
      { status: 502 }
    );
  }
}

export async function POST(req: NextRequest) {
  const posterUrl = getPosterApiBaseUrl();
  if (!posterUrl) {
    return NextResponse.json(
      { success: false, error: 'CLIP_API_BASE_URL is not configured' },
      { status: 503 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const res = await fetch(`${posterUrl}/api/templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(await ownerForwardHeaders(req)),
      },
      body: JSON.stringify(body || {}),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 502 });
  }
}
