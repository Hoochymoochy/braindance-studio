import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { canUseYoutubeImport, normalizeEmail } from '@/lib/internalAccess';

export type AuthedUser = {
  id: string;
  email: string;
};

function supabaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ''
  ).trim();
}

function supabaseAnonKey(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();
}

/** Resolve verified user from Authorization Bearer JWT. */
export async function getRequestUser(
  req: NextRequest
): Promise<AuthedUser | null> {
  const url = supabaseUrl();
  const anon = supabaseAnonKey();
  if (!url || !anon) return null;

  const header = req.headers.get('authorization') || '';
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;

  const client = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user?.id) return null;
  return {
    id: data.user.id,
    email: normalizeEmail(data.user.email),
  };
}

/**
 * Server-side gate for YouTube import / Discover API routes.
 * Returns the user on success, or a NextResponse error to return immediately.
 */
export async function requireYoutubeImportAccess(
  req: NextRequest
): Promise<AuthedUser | NextResponse> {
  const user = await getRequestUser(req);
  if (!user) {
    return NextResponse.json(
      { success: false, error: 'Sign in required.' },
      { status: 401 }
    );
  }
  if (!canUseYoutubeImport(user.email)) {
    return NextResponse.json(
      {
        success: false,
        error: 'YouTube import is restricted to authorized Braindance operators.',
      },
      { status: 403 }
    );
  }
  return user;
}

export function isYoutubeImportDenied(
  result: AuthedUser | NextResponse
): result is NextResponse {
  return result instanceof NextResponse;
}
