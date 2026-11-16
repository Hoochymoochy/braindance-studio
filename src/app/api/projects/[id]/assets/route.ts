import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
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
    const res = await fetch(
      `${posterUrl}/api/projects/${encodeURIComponent(id)}/assets`,
      {
        method: 'POST',
        body: form,
      }
    );
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          error:
            (data && (typeof data.detail === 'string' ? data.detail : data.error)) ||
            `Upload failed (${res.status})`,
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
