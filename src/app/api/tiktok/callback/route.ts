import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';

export const dynamic = 'force-dynamic';

/**
 * TikTok Login Kit redirect URI (public frontend domain).
 * Forwards code/state to the poster API, which exchanges the token and
 * redirects the creator back to /settings.
 */
export async function GET(req: NextRequest) {
  const posterUrl = getPosterApiBaseUrl();
  const incoming = req.nextUrl.searchParams;

  if (!posterUrl) {
    const settings = new URL('/settings', req.nextUrl.origin);
    settings.searchParams.set('tiktok', 'error');
    settings.searchParams.set(
      'message',
      'Poster API is not configured (CLIP_API_BASE_URL).'
    );
    return NextResponse.redirect(settings);
  }

  const target = new URL(
    `${posterUrl}/api/creator-connections/tiktok/callback`
  );
  incoming.forEach((value, key) => {
    target.searchParams.set(key, value);
  });

  return NextResponse.redirect(target, 302);
}
