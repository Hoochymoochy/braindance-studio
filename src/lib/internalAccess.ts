/**
 * Hardcoded allowlist for internal YouTube import / Discover tools.
 * UI hiding is convenience only — APIs must also enforce this.
 */
export const YOUTUBE_IMPORT_EMAILS = [
  'khaydenroberts22@gmail.com',
] as const;

export function normalizeEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

export function canUseYoutubeImport(email?: string | null): boolean {
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  return (YOUTUBE_IMPORT_EMAILS as readonly string[]).includes(normalized);
}
