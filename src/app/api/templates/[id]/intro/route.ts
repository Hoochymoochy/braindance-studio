import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(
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

  try {
    const form = await req.formData();
    const upstream = await fetch(
      `${posterUrl}/api/templates/${encodeURIComponent(id)}/intro`,
      { method: 'POST', body: form }
    );
    const data = await upstream.json().catch(() => ({}));
    return NextResponse.json(data, { status: upstream.status });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 502 });
  }
}
