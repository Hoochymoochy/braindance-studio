import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { getRequestUserId } from '@/lib/requestUser';
import { ownerForwardHeaders } from '@/lib/posterProxy';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const posterUrl = getPosterApiBaseUrl();
  const userId = await getRequestUserId(req);

  if (!posterUrl) {
    // Local fallback when poster is down — still return gated statuses.
    return NextResponse.json({
      success: true,
      authenticated: Boolean(userId),
      tiktok_app_configured: false,
      youtube_app_configured: false,
      connections: {
        tiktok: {
          status: 'unavailable',
          connected: false,
          reason:
            'Poster API offline. TikTok connect requires CLIP_API_BASE_URL and TikTok app credentials on the server.',
        },
        instagram: {
          status: 'unavailable',
          connected: false,
          reason: 'Official Instagram publishing integration coming soon.',
        },
        youtube: {
          status: 'unavailable',
          connected: false,
          reason:
            'Poster API offline. YouTube connect requires CLIP_API_BASE_URL and Google OAuth credentials on the server.',
        },
      },
      note: userId
        ? null
        : 'Sign in to manage per-creator publishing connections.',
    });
  }

  try {
    const res = await fetch(`${posterUrl}/api/creator-connections`, {
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(await ownerForwardHeaders(req)),
      },
    });
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(
      { success: res.ok, ...data },
      { status: res.status }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 502 });
  }
}
