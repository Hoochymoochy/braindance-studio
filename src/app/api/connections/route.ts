import { NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { getServiceSupabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export async function GET() {
  const supabase = getServiceSupabase();
  let supabaseConnected = false;

  if (supabase) {
    try {
      const { error } = await supabase.from('clips').select('id').limit(1);
      supabaseConnected = !error;
    } catch {
      supabaseConnected = false;
    }
  }

  const posterUrl = getPosterApiBaseUrl();
  let apiConnected = false;
  let platforms = {
    youtube: { connected: false, label: 'YouTube Shorts' },
    instagram: { connected: false, label: 'Instagram Reels' },
    tiktok: { connected: false, label: 'TikTok' },
  };
  let allConnected = false;

  if (posterUrl) {
    try {
      const res = await fetch(`${posterUrl}/health`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        apiConnected = true;
        const data = await res.json();
        if (data.connections) {
          platforms.youtube.connected = Boolean(data.connections.youtube);
          platforms.instagram.connected = Boolean(data.connections.instagram);
          platforms.tiktok.connected = Boolean(data.connections.tiktok);
          allConnected = Boolean(data.connections.all_connected);
        }
      }
    } catch {
      apiConnected = false;
    }
  }

  return NextResponse.json({
    success: true,
    supabase_connected: supabaseConnected,
    api_connected: apiConnected,
    youtube: platforms.youtube.connected,
    instagram: platforms.instagram.connected,
    tiktok: platforms.tiktok.connected,
    all_connected: allConnected,
    platforms,
  });
}

