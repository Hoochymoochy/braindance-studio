'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { authHeaders } from '@/lib/authHeaders';
import { isYoutubeDownloadAuthError } from '@/lib/youtubeDownloadErrors';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';

export type YoutubeDownloadAuthStatus = {
  success?: boolean;
  ok?: boolean;
  needs_signin?: boolean;
  message?: string | null;
  auth_mode?: 'po_token' | 'browser' | 'cookies_file' | 'none' | string;
  cookie_auth_mode?: 'browser' | 'cookies_file' | 'none' | string;
  browser?: {
    configured?: boolean;
    profile_exists?: boolean;
    profile_populated?: boolean;
    profile_path?: string | null;
    browser?: string | null;
  };
  cookies?: {
    exists?: boolean;
    cookie_lines?: number;
    updated_at?: string | null;
    bytes?: number;
    path?: string | null;
    has_session?: boolean;
    is_visitor_dump?: boolean;
    session_cookies_found?: string[];
    visitor_cookies_found?: string[];
  };
  po_token?: {
    enabled?: boolean;
    plugin_installed?: boolean;
    base_url?: string | null;
    reachable?: boolean;
    ready?: boolean;
    player_clients?: string[];
  };
  reconnect?: {
    summary?: string;
    steps?: string[];
    cli?: string;
    profile_path?: string | null;
    browser?: string | null;
    note?: string;
  };
  probe?: {
    ok?: boolean;
    needs_signin?: boolean;
    error?: string | null;
    title?: string | null;
    auth_mode?: string | null;
    strategy?: string | null;
  } | null;
  error?: string;
  detail?: string;
};

function isAuthFailureText(text: string | null | undefined): boolean {
  const t = (text || '').toLowerCase();
  if (!t) return false;
  return (
    isYoutubeDownloadAuthError(t) ||
    t.includes("couldn't download a preview") ||
    t.includes("couldn't download the youtube segment") ||
    t.includes('visitor dump')
  );
}

function apiErrorMessage(data: YoutubeDownloadAuthStatus): string {
  const detail = data.detail;
  if (typeof detail === 'string' && detail.trim()) return detail.trim();
  if (typeof data.error === 'string' && data.error.trim()) return data.error.trim();
  if (typeof data.message === 'string' && data.message.trim()) return data.message.trim();
  return 'Failed to save cookies';
}

function modeLabel(status: YoutubeDownloadAuthStatus | null): string {
  const mode = status?.auth_mode;
  if (mode === 'po_token') return 'PO tokens';
  if (mode === 'browser') return 'browser profile';
  if (mode === 'cookies_file') return 'cookies.txt';
  return 'not configured';
}

function potStatusLine(status: YoutubeDownloadAuthStatus | null): string | null {
  const pot = status?.po_token;
  if (!pot) return null;
  if (!pot.enabled) return 'PO tokens disabled (YT_PO_TOKEN=0)';
  if (!pot.plugin_installed) return 'PO plugin missing — pip install bgutil-ytdlp-pot-provider';
  if (pot.reachable) return `PO provider up · ${pot.base_url || '127.0.0.1:4416'}`;
  return `PO plugin ready · server unreachable at ${pot.base_url || '127.0.0.1:4416'} (cookies fallback)`;
}

type Props = {
  /** Force-open when Discover hits a sign-in style error. */
  forceOpen?: boolean;
  /**
   * `alert` (default): hide when healthy — Discover failure panel.
   * `status`: always show compact connection strip (Studio).
   */
  variant?: 'alert' | 'status';
  className?: string;
  onAuthOk?: () => void;
};

export function YoutubeDownloadAuthPanel({
  forceOpen = false,
  variant = 'alert',
  className,
  onAuthOk,
}: Props) {
  const [status, setStatus] = useState<YoutubeDownloadAuthStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [paste, setPaste] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [showReconnect, setShowReconnect] = useState(false);
  const [showCookiesFallback, setShowCookiesFallback] = useState(false);

  const applyStatus = useCallback(
    (data: YoutubeDownloadAuthStatus) => {
      setStatus(data);
      const healthy = data.ok === true && data.needs_signin !== true;
      if (healthy) {
        setLocalError(null);
        onAuthOk?.();
      }
    },
    [onAuthOk]
  );

  const refresh = useCallback(
    async (probe: boolean) => {
      setLocalError(null);
      const res = await fetch(
        `/api/youtube-download-auth${probe ? '?probe=true' : ''}`,
        {
          cache: 'no-store',
          headers: await authHeaders(),
        }
      );
      const data = (await res.json().catch(() => ({}))) as YoutubeDownloadAuthStatus;
      if (!res.ok) {
        throw new Error(data.error || data.detail || 'Failed to load YouTube auth');
      }
      applyStatus(data);
      return data;
    },
    [applyStatus]
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await refresh(true);
      } catch (err: unknown) {
        if (!cancelled) {
          setLocalError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setChecked(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  const needsSignin =
    forceOpen ||
    Boolean(status?.needs_signin) ||
    status?.ok === false ||
    isAuthFailureText(status?.message) ||
    isAuthFailureText(status?.probe?.error) ||
    Boolean(localError);

  const healthy = checked && !needsSignin && status?.ok === true;

  useEffect(() => {
    if (needsSignin && variant === 'status') {
      setShowReconnect(true);
    }
  }, [needsSignin, variant]);

  const saveCookies = async (payload: FormData) => {
    setBusy(true);
    setLocalError(null);
    try {
      const res = await fetch('/api/youtube-download-auth/cookies', {
        method: 'POST',
        headers: await authHeaders(),
        body: payload,
      });
      const data = (await res.json().catch(() => ({}))) as YoutubeDownloadAuthStatus;
      if (!res.ok || data.success === false) {
        throw new Error(apiErrorMessage(data));
      }
      applyStatus(data);
      setPaste('');
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const onUploadFile = async (file: File | null) => {
    if (!file) return;
    const fd = new FormData();
    fd.set('file', file, file.name || 'cookies.txt');
    await saveCookies(fd);
  };

  const onSavePaste = async () => {
    if (!paste.trim()) {
      setLocalError('Paste a Netscape cookies.txt export first.');
      return;
    }
    const fd = new FormData();
    fd.set('cookies', paste);
    await saveCookies(fd);
  };

  const onTest = async () => {
    setBusy(true);
    setLocalError(null);
    try {
      const res = await fetch('/api/youtube-download-auth/test', {
        method: 'POST',
        headers: await authHeaders(),
      });
      const data = (await res.json().catch(() => ({}))) as YoutubeDownloadAuthStatus;
      if (!res.ok) {
        throw new Error(data.error || data.detail || 'Test failed');
      }
      applyStatus(data);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const reconnectSteps =
    status?.reconnect?.steps && status.reconnect.steps.length > 0
      ? status.reconnect.steps
      : [
          'SSH (or VNC) into the Ubuntu GPU / clip host as the FastAPI service user.',
          'cd into the backend directory and run: python youtube_browser_login.py',
          'Complete Google / YouTube sign-in in the Chrome window that opens.',
          'Close the browser when prompted / after login is detected.',
          'In Studio, click Test connection.',
        ];
  const reconnectCli =
    status?.reconnect?.cli || 'python youtube_browser_login.py';

  const visitorDump =
    Boolean(status?.cookies?.is_visitor_dump) ||
    (status?.message || '').toLowerCase().includes('visitor dump');

  const cookiesFallbackBlock = (
    <div className="space-y-3 border-t border-[var(--bd-border)]/60 pt-3">
      <p className="text-[11px] text-[var(--bd-text-muted)]">
        Cookies fallback when the PO token provider fails or the host browser
        profile is unavailable: export a Netscape cookies.txt while logged into
        youtube.com, then save &amp; test.
      </p>
      {visitorDump ? (
        <div className="flex gap-2 rounded-sm border border-[var(--bd-warning)]/35 bg-[var(--bd-warning)]/10 px-3 py-2 text-[11px] text-[var(--bd-warning)]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <p>
            You&apos;re using a visitor dump. This file has YouTube visitor
            cookies (VISITOR_INFO1_LIVE / YSC / etc.) but no real login session
            (LOGIN_INFO / SID / SAPISID). Export again while signed into
            youtube.com, then Save &amp; test.
          </p>
        </div>
      ) : null}
      <textarea
        value={paste}
        onChange={(e) => setPaste(e.target.value)}
        rows={5}
        spellCheck={false}
        placeholder="# Netscape HTTP Cookie File&#10;.youtube.com	TRUE	/	TRUE	0	LOGIN_INFO	…"
        className="w-full rounded-sm border border-[var(--bd-border)] bg-[var(--bd-bg)] px-3 py-2 font-mono text-[11px] text-[var(--bd-text)] outline-none focus:border-[var(--bd-accent-border)]"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          size="sm"
          disabled={busy}
          onClick={() => void onSavePaste()}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          Save &amp; test
        </Button>
        <label className="inline-flex h-8 cursor-pointer items-center rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] px-3 text-xs font-medium text-[var(--bd-text)] hover:border-[var(--bd-text-faint)]">
          Upload cookies.txt
          <input
            type="file"
            accept=".txt,text/plain"
            className="hidden"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0] || null;
              e.target.value = '';
              void onUploadFile(file);
            }}
          />
        </label>
      </div>
    </div>
  );

  const reconnectBlock = (
    <div className="space-y-2">
      <p className="text-[11px] leading-relaxed text-[var(--bd-text-muted)]">
        {status?.reconnect?.summary ||
          'Sign into YouTube once on the clip host using the dedicated browser profile. Do not expose Chrome remote-debugging ports publicly.'}
      </p>
      <ol className="list-decimal space-y-1 pl-4 text-[11px] text-[var(--bd-text-muted)]">
        {reconnectSteps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <pre className="overflow-x-auto rounded-sm border border-[var(--bd-border)] bg-[var(--bd-bg)] px-3 py-2 font-mono text-[11px] text-[var(--bd-text)]">
        {reconnectCli}
      </pre>
      {status?.reconnect?.note ? (
        <p className="text-[11px] text-[var(--bd-text-faint)]">{status.reconnect.note}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button
          variant="primary"
          size="sm"
          disabled={busy}
          onClick={() => void onTest()}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          I&apos;ve re-logged in — Test
        </Button>
      </div>
    </div>
  );

  // Discover alert mode: stay out of the way when healthy / still loading.
  if (variant === 'alert') {
    if (!checked || !needsSignin) {
      return null;
    }

    return (
      <section
        className={cn(
          'mb-6 space-y-3 rounded-sm border border-[var(--bd-warning)]/35 bg-[var(--bd-warning)]/10 px-4 py-4',
          className
        )}
      >
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--bd-text)]">
            <ShieldAlert className="h-4 w-4 text-[var(--bd-warning)]" />
            YouTube download sign-in
          </h2>
          <p className="max-w-2xl text-xs leading-relaxed text-[var(--bd-text-muted)]">
            YouTube is blocking downloads. Reconnect the host browser session, or
            use cookies.txt as a fallback.
          </p>
        </div>

        {(localError || status?.message || status?.probe?.error) && (
          <div className="flex gap-2 rounded-sm border border-[var(--bd-danger)]/25 bg-[var(--bd-danger-dim)] px-3 py-2 text-[11px] text-[var(--bd-danger)]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <pre className="whitespace-pre-wrap break-words font-sans">
              {localError || status?.probe?.error || status?.message}
            </pre>
          </div>
        )}

        {reconnectBlock}

        <button
          type="button"
          className="flex items-center gap-1 text-[11px] font-medium text-[var(--bd-text-muted)] hover:text-[var(--bd-text)]"
          onClick={() => setShowCookiesFallback((v) => !v)}
        >
          {showCookiesFallback ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
          cookies.txt fallback
        </button>
        {showCookiesFallback ? cookiesFallbackBlock : null}
      </section>
    );
  }

  // Studio status strip — always visible once checked.
  if (!checked) {
    return (
      <section
        className={cn(
          'mb-6 flex items-center gap-2 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] px-4 py-3 text-xs text-[var(--bd-text-faint)]',
          className
        )}
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Checking YouTube download auth…
      </section>
    );
  }

  return (
    <section
      className={cn(
        'mb-6 space-y-3 rounded-sm border px-4 py-3',
        healthy
          ? 'border-[var(--bd-border)] bg-[var(--bd-surface)]'
          : 'border-[var(--bd-warning)]/35 bg-[var(--bd-warning)]/10',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {healthy ? (
            <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--bd-accent)]" />
          ) : (
            <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--bd-warning)]" />
          )}
          <div className="min-w-0">
            <p className="text-sm font-medium text-[var(--bd-text)]">
              YouTube download auth
            </p>
            <p className="truncate text-[11px] text-[var(--bd-text-muted)]">
              {healthy ? (
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3 text-[var(--bd-accent)]" />
                  Connected via {modeLabel(status)}
                  {status?.probe?.title ? ` · ${status.probe.title}` : ''}
                </span>
              ) : (
                status?.message ||
                status?.probe?.error ||
                localError ||
                'Needs reconnect'
              )}
            </p>
            {(() => {
              const potLine = potStatusLine(status);
              return potLine ? (
                <p className="truncate text-[10px] text-[var(--bd-text-faint)]">
                  {potLine}
                </p>
              ) : null;
            })()}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => void onTest()}
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Test connection
          </Button>
          <Button
            variant={healthy ? 'secondary' : 'primary'}
            size="sm"
            disabled={busy}
            onClick={() => setShowReconnect((v) => !v)}
          >
            Reconnect
          </Button>
        </div>
      </div>

      {(localError || (!healthy && (status?.message || status?.probe?.error))) &&
        showReconnect && (
          <div className="flex gap-2 rounded-sm border border-[var(--bd-danger)]/25 bg-[var(--bd-danger-dim)] px-3 py-2 text-[11px] text-[var(--bd-danger)]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <pre className="whitespace-pre-wrap break-words font-sans">
              {localError || status?.probe?.error || status?.message}
            </pre>
          </div>
        )}

      {showReconnect ? (
        <div className="space-y-3 border-t border-[var(--bd-border)]/60 pt-3">
          {reconnectBlock}
          <button
            type="button"
            className="flex items-center gap-1 text-[11px] font-medium text-[var(--bd-text-muted)] hover:text-[var(--bd-text)]"
            onClick={() => setShowCookiesFallback((v) => !v)}
          >
            {showCookiesFallback ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
            cookies.txt fallback
          </button>
          {showCookiesFallback ? cookiesFallbackBlock : null}
        </div>
      ) : null}
    </section>
  );
}

export function youtubeAuthErrorFromText(text: string | null | undefined): boolean {
  return isAuthFailureText(text);
}
