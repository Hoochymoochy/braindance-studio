import { NextRequest, NextResponse } from 'next/server';
import {
  isYoutubeImportDenied,
  requireYoutubeImportAccess,
} from '@/lib/youtubeImportGuard';

export const dynamic = 'force-dynamic';
// Catalog ingest enriches metadata + tracklists, so it can take a while.
export const maxDuration = 60;

function detailToText(detail: unknown): string | null {
  if (typeof detail === 'string' && detail.trim()) return detail.trim();
  if (Array.isArray(detail)) {
    const parts = detail
      .map((d) =>
        d && typeof d === 'object' && 'msg' in d
          ? String((d as { msg?: unknown }).msg || '')
          : typeof d === 'string'
            ? d
            : ''
      )
      .filter(Boolean);
    if (parts.length) return parts.join('; ');
  }
  return null;
}

const DEFAULT_ADD_URL = 'https://braindance.hoochymoochy.xyz/dj-sets/add';

function catalogAddUrl(): string {
  return (
    process.env.BRAINDANCE_DJ_SET_ADD_URL ||
    process.env.DJ_SET_ADD_URL ||
    DEFAULT_ADD_URL
  ).trim() || DEFAULT_ADD_URL;
}

/**
 * Operator-only: add a YouTube set to the Braindance DJ-set catalog.
 * Proxies POST { video_link } → braindance.hoochymoochy.xyz/dj-sets/add
 */
export async function POST(req: NextRequest) {
  const access = await requireYoutubeImportAccess(req);
  if (isYoutubeImportDenied(access)) return access;

  let videoLink = '';
  try {
    const body = (await req.json()) as { video_link?: unknown; url?: unknown };
    videoLink = String(body.video_link || body.url || '').trim();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid JSON body.' },
      { status: 400 }
    );
  }

  if (!videoLink) {
    return NextResponse.json(
      { success: false, error: 'video_link is required.' },
      { status: 400 }
    );
  }

  try {
    const res = await fetch(catalogAddUrl(), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ video_link: videoLink }),
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const detail =
        detailToText(data.detail) ||
        (typeof data.error === 'string' && data.error) ||
        (typeof data.message === 'string' && data.message) ||
        `Catalog add failed (HTTP ${res.status})`;
      return NextResponse.json(
        { success: false, error: detail },
        { status: res.status >= 400 && res.status < 600 ? res.status : 502 }
      );
    }
    return NextResponse.json({ success: true, ...data });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 502 });
  }
}
