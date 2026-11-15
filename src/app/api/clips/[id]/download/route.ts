import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';

export const dynamic = 'force-dynamic';

/**
 * Redirect to the poster host download URL so large MP4s are not
 * proxied through Vercel (avoids body-size / timeout limits).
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
  const upstream = `${posterUrl}/api/clips/${encodeURIComponent(id)}/download?inline=${
    inline ? 'true' : 'false'
  }`;

  return NextResponse.redirect(upstream, 302);
}
