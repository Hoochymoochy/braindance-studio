import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { getRequestUserId } from '@/lib/requestUser';
import { ownerForwardHeaders } from '@/lib/posterProxy';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const posterUrl = getPosterApiBaseUrl();
  const userId = await getRequestUserId(req);

  if (!userId) {
    return NextResponse.json(
      { success: false, error: 'Sign in to publish to TikTok.' },
      { status: 401 }
    );
  }
  if (!posterUrl) {
    return NextResponse.json(
      { success: false, error: 'Poster API is not configured.' },
      { status: 503 }
    );
  }

  try {
    const form = await req.formData();
    const forward = new FormData();
    const file = form.get('file');
    if (!(file instanceof Blob)) {
      return NextResponse.json(
        { success: false, error: 'Video file is required.' },
        { status: 400 }
      );
    }
    const filename =
      file instanceof File && file.name ? file.name : 'export.mp4';
    forward.append('file', file, filename);
    const caption = form.get('caption');
    const privacy = form.get('privacy');
    const hashtags = form.get('hashtags');
    if (typeof caption === 'string') forward.append('caption', caption);
    if (typeof hashtags === 'string') forward.append('hashtags', hashtags);
    if (typeof privacy === 'string') forward.append('privacy', privacy);

    const res = await fetch(
      `${posterUrl}/api/creator-connections/tiktok/publish-upload`,
      {
        method: 'POST',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          ...(await ownerForwardHeaders(req)),
        },
        body: forward,
      }
    );
    const text = await res.text().catch(() => '');
    let data: { detail?: string; error?: string; success?: boolean } = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = {};
    }
    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          error:
            data.detail ||
            data.error ||
            (res.status === 413 || /^Request Entity/i.test(text)
              ? 'Video is too large to publish through the web app.'
              : text.slice(0, 200) || 'TikTok publish failed'),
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
