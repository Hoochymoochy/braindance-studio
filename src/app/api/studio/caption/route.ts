import { NextRequest, NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { authForwardHeaders } from '@/lib/posterProxy';
import {
  isYoutubeImportDenied,
  requireYoutubeImportAccess,
} from '@/lib/youtubeImportGuard';

export const dynamic = 'force-dynamic';
export const maxDuration = 90;

export async function POST(req: NextRequest) {
  const access = await requireYoutubeImportAccess(req);
  if (isYoutubeImportDenied(access)) return access;

  const posterUrl = getPosterApiBaseUrl();
  if (!posterUrl) {
    return NextResponse.json(
      { success: false, error: 'CLIP_API_BASE_URL is not configured.' },
      { status: 503 }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const commentText =
    (typeof body.comment_text === 'string' && body.comment_text) ||
    (typeof body.comment === 'string' && body.comment) ||
    '';
  const videoTitle =
    (typeof body.video_title === 'string' && body.video_title) ||
    (typeof body.title === 'string' && body.title) ||
    '';

  if (!commentText.trim() && !videoTitle.trim()) {
    return NextResponse.json(
      { success: false, error: 'comment_text or video_title is required' },
      { status: 400 }
    );
  }

  try {
    const res = await fetch(`${posterUrl}/api/studio/caption`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authForwardHeaders(req),
      },
      body: JSON.stringify({
        comment_text: commentText,
        video_title: videoTitle,
        entry_timestamp: body.entry_timestamp || body.start || '',
        extra_comments: body.extra_comments || body.comments || [],
        hook_archetype: body.hook_archetype || undefined,
        custom_prompt: body.custom_prompt || body.caption_prompt || undefined,
      }),
    });

    const data = await res.json().catch(() => ({
      success: false,
      error: `Poster returned ${res.status}`,
    }));

    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          error:
            (typeof data.detail === 'string' && data.detail) ||
            data.error ||
            `Caption generation failed (${res.status})`,
          caption: data.caption || '',
        },
        { status: res.status }
      );
    }

    return NextResponse.json(data);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Poster unreachable: ${msg}` },
      { status: 502 }
    );
  }
}
