import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { getRequestUserId } from '@/lib/requestUser';
import { ownerForwardHeaders } from '@/lib/posterProxy';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const posterUrl = getPosterApiBaseUrl();
  const userId = await getRequestUserId(req);

  if (!userId) {
    return NextResponse.json(
      { success: false, error: 'Sign in to disconnect TikTok.' },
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
    const res = await fetch(
      `${posterUrl}/api/creator-connections/tiktok/disconnect`,
      {
        method: 'POST',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          ...(await ownerForwardHeaders(req)),
        },
      }
    );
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
