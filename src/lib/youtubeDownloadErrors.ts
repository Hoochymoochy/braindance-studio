/** Rewrite cryptic yt-dlp / bot-check errors for Library + Discover UI. */

const AUTH_HINTS = [
  'sign in',
  'not a bot',
  'cookies are missing',
  'cookie file',
  'download cookies',
  'cookies-from-browser',
  'use --cookies',
  'netscape format',
  'requested format is not available',
  'only images are available',
  'no video formats',
  'po token',
  'potoken',
  'gvs po',
  'download auth',
  'http error 401',
  'http error 403',
] as const;

const DOWNLOAD_HINTS = [
  '[download]',
  'yt-dlp',
  'download failed',
  'segment download',
  'ffmpeg',
  'http error',
  'unable to download',
  'error 403',
  'error 401',
] as const;

export function isYoutubeDownloadAuthError(
  text: string | null | undefined
): boolean {
  const t = (text || '').toLowerCase();
  if (!t) return false;
  return AUTH_HINTS.some((h) => t.includes(h));
}

function looksLikeDownloadError(text: string): boolean {
  const t = text.toLowerCase();
  return (
    isYoutubeDownloadAuthError(t) || DOWNLOAD_HINTS.some((h) => t.includes(h))
  );
}

export function friendlyYoutubeDownloadError(
  message: string | null | undefined,
  stage: 'preview' | 'export' | 'download' = 'download'
): string {
  const raw = (message || '').trim();
  if (!raw) return raw;

  if (
    raw.startsWith("Discover couldn't download") ||
    raw.startsWith("Couldn't download the YouTube segment")
  ) {
    return raw.slice(0, 2000);
  }

  if (!looksLikeDownloadError(raw)) {
    return raw.slice(0, 2000);
  }

  const lower = raw.toLowerCase();
  const cookiesFix =
    'Reconnect YouTube download auth in Studio (PO tokens and/or cookies), then retry.';

  let reason: string;
  if (
    lower.includes('po token') ||
    lower.includes('potoken') ||
    lower.includes('gvs po')
  ) {
    reason = `YouTube rejected the video download (PO token / download auth issue). ${cookiesFix}`;
  } else if (isYoutubeDownloadAuthError(raw)) {
    reason = `YouTube blocked the video download (sign-in / bot check). ${cookiesFix}`;
  } else {
    const clipped = raw.replace(/\s+/g, ' ');
    reason =
      clipped.length > 280 ? `${clipped.slice(0, 277).trimEnd()}…` : clipped;
  }

  const prefix =
    stage === 'preview'
      ? "Discover couldn't download a preview clip for this moment (this happens automatically while scanning the set — you didn't start a Library download)."
      : stage === 'export'
        ? "Couldn't download the YouTube segment to finish this export."
        : 'YouTube download failed.';

  return `${prefix} ${reason}`.trim().slice(0, 2000);
}
