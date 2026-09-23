import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { getServiceSupabase } from '@/lib/supabase';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!id) {
    return NextResponse.json({ success: false, error: 'Missing candidate ID' }, { status: 400 });
  }

  let body: { reason?: string } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const reason = (body.reason || 'clip_bad').toLowerCase();
  const posterUrl = getPosterApiBaseUrl();

  if (posterUrl) {
    try {
      const res = await fetch(`${posterUrl}/api/review/${id}/decline`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      return NextResponse.json(data, { status: res.status });
    } catch {
      // Fall through to direct Supabase update
    }
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Backend unreachable and Supabase unconfigured.' }, { status: 503 });
  }

  const newStatus = reason === 'clip_bad' ? 'rejected_clip' : 'awaiting_review';
  const { data, error } = await supabase
    .from('discovery_candidates')
    .update({
      status: newStatus,
      decline_reason: reason,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    candidate: data,
    message: reason === 'caption_bad' ? 'Marked for caption rewrite' : 'Candidate declined',
  });
}

