import { NextRequest } from 'next/server';
import { getRequestUserId } from '@/lib/requestUser';

/** Forward the caller's Bearer token so the poster can verify JWT. */
export function authForwardHeaders(req: NextRequest): Record<string, string> {
  const header = req.headers.get('authorization') || '';
  if (!header.toLowerCase().startsWith('bearer ')) return {};
  return { Authorization: header };
}

/** Forward verified creator id to the poster host for isolation. */
export async function ownerForwardHeaders(
  req: NextRequest
): Promise<Record<string, string>> {
  const userId = await getRequestUserId(req);
  if (!userId) return {};
  return { 'X-Braindance-Owner-Id': userId };
}
