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
    const text = await res.text().catch(() => '');
    let data: { detail?: string; error?: string; success?: boolean; asset?: unknown } | null =
      null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const fallback =
        res.status === 413 || /^Request Entity/i.test(text)
          ? 'File is too large to upload through the web app. Use a smaller/shorter clip.'
          : `Upload failed (${res.status})`;
      return NextResponse.json(
        {
          success: false,
          error:
            (data &&
              (typeof data.detail === 'string' ? data.detail : data.error)) ||
            (text && !data ? text.slice(0, 200) : null) ||
            fallback,
        },
        { status: res.status }
      );
    }
    return NextResponse.json(data ?? { success: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Poster unreachable: ${msg}` },
      { status: 502 }
    );
  }
}
