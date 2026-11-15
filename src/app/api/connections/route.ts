import { NextResponse } from 'next/server';
import { getPosterApiBaseUrl } from '@/lib/config';
import { getServiceSupabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

/** Health for renderer + Supabase only (social platform flags omitted in download-only UI). */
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

  if (posterUrl) {
    try {
      const res = await fetch(`${posterUrl}/health`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
      apiConnected = res.ok;
    } catch {
      apiConnected = false;
    }
  }

  return NextResponse.json({
    success: true,
    supabase_connected: supabaseConnected,
    api_connected: apiConnected,
  });
}
