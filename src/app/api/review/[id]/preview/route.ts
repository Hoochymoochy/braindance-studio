import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const posterUrl = getPosterApiBaseUrl();

  if (!posterUrl) {
    return NextResponse.json({ error: 'Poster API base URL not configured' }, { status: 503 });
  }

  // Redirect client directly to the poster server's streaming preview endpoint
  return NextResponse.redirect(`${posterUrl}/api/review/${id}/preview`);
}

