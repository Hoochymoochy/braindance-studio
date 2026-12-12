import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { getRequestUserId } from '@/lib/requestUser';
import { ownerForwardHeaders } from '@/lib/posterProxy';

export const dynamic = 'force-dynamic';

async function proxy(req: NextRequest, method: 'GET' | 'POST') {
  const posterUrl = getPosterApiBaseUrl();
  const userId = await getRequestUserId(req);

  if (!userId) {
    return NextResponse.json(
      { success: false, error: 'Sign in to schedule posts.' },
      { status: 401 }
    );
  }
  if (!posterUrl) {
    return NextResponse.json(
      { success: false, error: 'Poster API is not configured.' },
      { status: 503 }
    );
  }

  let body: string | undefined;
  if (method === 'POST') {
    try {
      body = JSON.stringify(await req.json());
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON body' },
        { status: 400 }
      );
    }
  }

  try {
    const res = await fetch(`${posterUrl}/api/creator-connections/schedule`, {
      method,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        ...(await ownerForwardHeaders(req)),
      },
      body,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          error:
            (data as { detail?: string }).detail ||
            (data as { error?: string }).error ||
            'Scheduling request failed',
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

export function GET(req: NextRequest) {
  return proxy(req, 'GET');
}

export function POST(req: NextRequest) {
  return proxy(req, 'POST');
}
