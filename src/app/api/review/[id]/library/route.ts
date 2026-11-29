import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { authForwardHeaders } from '@/lib/posterProxy';
import { getServiceSupabase } from '@/lib/supabase';
import {
  isYoutubeImportDenied,
  requireYoutubeImportAccess,
} from '@/lib/youtubeImportGuard';

export const dynamic = 'force-dynamic';

/**
 * Remove a finished Library export (discovery candidate + clip files).
 * DELETE /api/review/{candidateId}/library
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const access = await requireYoutubeImportAccess(req);
  if (isYoutubeImportDenied(access)) return access;

  const { id } = await params;
  if (!id) {
    return NextResponse.json({ success: false, error: 'Missing candidate ID' }, { status: 400 });
  }

  const posterUrl = getPosterApiBaseUrl();
  if (posterUrl) {
    try {
      const res = await fetch(
        `${posterUrl}/api/review/${encodeURIComponent(id)}/library`,
        {
          method: 'DELETE',
          headers: {
            Accept: 'application/json',
            ...authForwardHeaders(req),
          },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        return NextResponse.json(data, { status: res.status });
      }
      // Fall through to local cleanup if poster is old / missing the route.
      if (res.status !== 404) {
        return NextResponse.json(
          { success: false, error: data.detail || data.error || 'Delete failed' },
          { status: res.status }
        );
      }
    } catch {
      // Fall through
    }
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: 'Backend unreachable and Supabase unconfigured.' },
      { status: 503 }
    );
  }

  const { data: candidate, error } = await supabase
    .from('discovery_candidates')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
  if (!candidate) {
    return NextResponse.json({ success: false, error: 'Candidate not found' }, { status: 404 });
  }

  const clipId = candidate.clip_id ? String(candidate.clip_id) : null;
  let remoteCleanup: unknown = null;

  if (clipId) {
    await supabase.from('clips').delete().eq('id', clipId);
    if (posterUrl) {
      try {
        const res = await fetch(`${posterUrl}/api/clips/${encodeURIComponent(clipId)}`, {
          method: 'DELETE',
        });
        if (res.ok) remoteCleanup = await res.json();
      } catch {
        // non-fatal
      }
    }
  }

  const { data: updated, error: updateError } = await supabase
    .from('discovery_candidates')
    .update({
      status: 'rejected_clip',
      decline_reason: 'removed_from_library',
      clip_id: null,
      error_message: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .maybeSingle();

  if (updateError) {
    return NextResponse.json({ success: false, error: updateError.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    candidate: updated,
    clip_id: clipId,
    remote_cleanup: remoteCleanup,
    message: 'Removed from library',
  });
}
