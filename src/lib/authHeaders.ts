import { getBrowserSupabase } from '@/lib/supabaseBrowser';

/** Attach Bearer token when a creator session exists. */
export async function authHeaders(
  extra?: HeadersInit
): Promise<Record<string, string>> {
  const base: Record<string, string> = {};
  if (extra) {
    const h = new Headers(extra);
    h.forEach((v, k) => {
      base[k] = v;
    });
  }
  try {
    const sb = getBrowserSupabase();
    if (!sb) return base;
    const { data } = await sb.auth.getSession();
    const token = data.session?.access_token;
    if (token) base.Authorization = `Bearer ${token}`;
  } catch {
    // Browser-only; ignore on SSR
  }
  return base;
}
