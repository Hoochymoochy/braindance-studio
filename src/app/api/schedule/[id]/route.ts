import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { getRequestUserId } from '@/lib/requestUser';
import { ownerForwardHeaders } from '@/lib/posterProxy';

export const dynamic = 'force-dynamic';

/** Remove an entry from the list (the YouTube video itself is untouched). */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const posterUrl = getPosterApiBaseUrl();
  const userId = await getRequestUserId(req);
  const { id } = await params;

  if (!userId) {
    return NextResponse.json(
      { success: false, error: 'Sign in to manage scheduled posts.' },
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
      `${posterUrl}/api/creator-connections/schedule/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          ...(await ownerForwardHeaders(req)),
        },
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          error:
            (data as { detail?: string }).detail ||
            (data as { error?: string }).error ||
            'Could not remove scheduled post',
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
