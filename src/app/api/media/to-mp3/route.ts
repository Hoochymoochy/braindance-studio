import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Proxy Editor media → backend FFmpeg MP3 conversion. */
export async function POST(req: NextRequest) {
  const posterUrl = getPosterApiBaseUrl();
  if (!posterUrl) {
    return NextResponse.json(
      { success: false, error: 'CLIP_API_BASE_URL is not configured' },
      { status: 503 }
    );
  }

  try {
    const form = await req.formData();
    const upstream = await fetch(`${posterUrl}/api/media/to-mp3`, {
      method: 'POST',
      body: form,
      cache: 'no-store',
    });

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => '');
      let detail = errText.slice(0, 400);
      try {
        const parsed = JSON.parse(errText);
        detail = parsed.detail || parsed.error || detail;
      } catch {
        // keep text
      }
      return NextResponse.json(
        { success: false, error: detail || `MP3 conversion failed (${upstream.status})` },
        { status: upstream.status }
      );
    }

    const bytes = await upstream.arrayBuffer();
    const disposition =
      upstream.headers.get('content-disposition') ||
      'attachment; filename="clip.mp3"';
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Disposition': disposition,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Poster unreachable: ${msg}` },
      { status: 502 }
    );
  }
}
