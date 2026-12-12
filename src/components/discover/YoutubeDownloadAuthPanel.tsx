'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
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
  auth_mode?: string;
  cookies?: {
    exists?: boolean;
    has_session?: boolean;
    is_visitor_dump?: boolean;
  };
  probe?: {
    ok?: boolean;
    needs_signin?: boolean;
    error?: string | null;
    title?: string | null;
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
    t.includes('visitor dump') ||
    t.includes('not signed in')
  );
}

function apiErrorMessage(data: YoutubeDownloadAuthStatus): string {
  const detail = data.detail;
  if (typeof detail === 'string' && detail.trim()) return detail.trim();
  if (typeof data.error === 'string' && data.error.trim()) return data.error.trim();
  if (typeof data.message === 'string' && data.message.trim()) return data.message.trim();
  return 'Could not save cookies';
}

/** Map backend/jargon errors into one short line for the UI. */
function friendlyAuthMessage(
  status: YoutubeDownloadAuthStatus | null,
  localError: string | null
): string | null {
  const raw = (
    localError ||
    status?.message ||
    status?.probe?.error ||
    ''
  ).trim();
  if (!raw) return null;

  const lower = raw.toLowerCase();
  if (
    lower.includes('visitor dump') ||
    (lower.includes('not') && lower.includes('signed in')) ||
    lower.includes('missing login_info')
  ) {
    return 'These cookies are not from a signed-in YouTube account. Sign in, export again, then Save & test.';
  }
  if (
    isYoutubeDownloadAuthError(raw) ||
    lower.includes('sign in') ||
    lower.includes('bot')
  ) {
    return 'YouTube blocked the download. Upload cookies from a signed-in youtube.com session.';
  }
  // Keep short; drop multi-paragraph admin dumps.
  const first = raw.split(/\n+/)[0]?.trim() || raw;
  return first.length > 160 ? `${first.slice(0, 157)}…` : first;
}

type SaveResult = {
  code: 'COOKIES_SAVED' | 'COOKIES_SAVED_TEST_FAILED' | 'COOKIES_SAVE_FAILED';
  tone: 'success' | 'warning' | 'error';
  httpStatus?: number;
  text: string;
};

type Props = {
  forceOpen?: boolean;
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
  const [saveResult, setSaveResult] = useState<SaveResult | null>(null);
  const onAuthOkRef = useRef(onAuthOk);
  const hadUnhealthyRef = useRef(false);

  useEffect(() => {
    onAuthOkRef.current = onAuthOk;
  }, [onAuthOk]);

  const applyStatus = useCallback(
    (data: YoutubeDownloadAuthStatus, notifyIfHealthy = false) => {
      setStatus(data);
      const healthy = data.ok === true && data.needs_signin !== true;
      if (healthy) {
        setLocalError(null);
        const shouldNotify = notifyIfHealthy || hadUnhealthyRef.current;
        hadUnhealthyRef.current = false;
        if (shouldNotify) {
          onAuthOkRef.current?.();
        }
      } else {
        hadUnhealthyRef.current = true;
      }
    },
    []
  );

  const refresh = useCallback(
    async (probe: boolean, notifyIfHealthy = false) => {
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
        throw new Error(data.error || data.detail || 'Failed to check YouTube auth');
      }
      applyStatus(data, notifyIfHealthy);
      return data;
    },
    [applyStatus]
  );

  // Alert (Discover): only check auth after a real download failure forces the panel open.
  // Status (Studio): check on mount so the always-visible status row can show Connected.
  useEffect(() => {
    if (variant === 'alert' && !forceOpen) {
      setChecked(true);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        await refresh(true, false);
      } catch (err: unknown) {
        if (!cancelled) {
          hadUnhealthyRef.current = true;
          setLocalError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setChecked(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refresh, variant, forceOpen]);

  const probeNeedsSignin =
    Boolean(status?.needs_signin) ||
    status?.ok === false ||
    isAuthFailureText(status?.message) ||
    isAuthFailureText(status?.probe?.error) ||
    Boolean(localError);

  // Alert: only after parent reports a download failure (forceOpen).
  // Status: reflect live probe so Studio can show Connected / Fix sign-in.
  const needsSignin =
    variant === 'alert' ? forceOpen || Boolean(localError) : forceOpen || probeNeedsSignin;

  const healthy = checked && !needsSignin && status?.ok === true;
  const tip = friendlyAuthMessage(status, localError);
  const notSignedIn =
    Boolean(status?.cookies?.is_visitor_dump) ||
    (tip || '').toLowerCase().includes('not from a signed-in');

  useEffect(() => {
    if (needsSignin && variant === 'status') {
      setShowReconnect(true);
    }
  }, [needsSignin, variant]);

  const saveCookies = async (payload: FormData) => {
    setBusy(true);
    setLocalError(null);
    setSaveResult(null);
    let httpStatus: number | undefined;
    try {
      const res = await fetch('/api/youtube-download-auth/cookies', {
        method: 'POST',
        headers: await authHeaders(),
        body: payload,
      });
      httpStatus = res.status;
      const data = (await res.json().catch(() => ({}))) as YoutubeDownloadAuthStatus;
      if (!res.ok || data.success === false) {
        throw new Error(apiErrorMessage(data));
      }
      const verified = data.ok === true && data.needs_signin !== true;
      setSaveResult(
        verified
          ? {
              code: 'COOKIES_SAVED',
              tone: 'success',
              httpStatus,
              text: `Cookies saved to backend and YouTube sign-in verified${
                data.probe?.title ? ` (${data.probe.title})` : ''
              }.`,
            }
          : {
              code: 'COOKIES_SAVED_TEST_FAILED',
              tone: 'warning',
              httpStatus,
              text: `Cookies saved to backend, but the YouTube test failed: ${
                friendlyAuthMessage(data, null) || 'unknown reason'
              }`,
            }
      );
      applyStatus(data, true);
      setPaste('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setSaveResult({
        code: 'COOKIES_SAVE_FAILED',
        tone: 'error',
        httpStatus,
        text: `Failed to save cookies${httpStatus ? ` (HTTP ${httpStatus})` : ''}: ${msg}`,
      });
      setLocalError(msg);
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
    const text = paste.trim();
    if (!text) {
      setLocalError('Paste your cookies.txt contents first.');
      return;
    }
    const fd = new FormData();
    fd.set('cookies', text);
    await saveCookies(fd);
  };

  const onTest = async () => {
    setBusy(true);
    setLocalError(null);
    try {
      await refresh(true, true);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const saveBanner = busy ? (
    <div className="flex items-center gap-2 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] px-3 py-2 text-[11px] text-[var(--bd-text-muted)]">
      <Loader2 className="h-3.5 w-3.5 animate-spin" />
      Saving cookies and testing YouTube…
    </div>
  ) : saveResult ? (
    <div
      role="status"
      className={cn(
        'flex gap-2 rounded-sm border px-3 py-2 text-[11px]',
        saveResult.tone === 'success' &&
          'border-[var(--bd-accent-border)] bg-[var(--bd-accent)]/10 text-[var(--bd-accent)]',
        saveResult.tone === 'warning' &&
          'border-[var(--bd-warning)]/35 bg-[var(--bd-warning)]/10 text-[var(--bd-warning)]',
        saveResult.tone === 'error' &&
          'border-[var(--bd-danger)]/30 bg-[var(--bd-danger-dim)] text-[var(--bd-danger)]'
      )}
    >
      {saveResult.tone === 'success' ? (
        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      ) : (
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      )}
      <p>
        <span className="font-mono font-semibold">{saveResult.code}</span>
        {saveResult.httpStatus ? ` · HTTP ${saveResult.httpStatus}` : ''}
        <br />
        {saveResult.text}
      </p>
    </div>
  ) : null;

  const cookiesForm = (
    <div className="space-y-3">
      <ol className="list-decimal space-y-1 pl-4 text-[11px] text-[var(--bd-text-muted)]">
        <li>
          Open an <strong className="font-medium text-[var(--bd-text)]">Incognito / Private</strong>{' '}
          window and sign into YouTube.
        </li>
        <li>
          In that same tab go to{' '}
          <span className="font-mono text-[10px] text-[var(--bd-text)]">
            youtube.com/robots.txt
          </span>
          .
        </li>
        <li>
          Click the <strong className="font-medium text-[var(--bd-text)]">Get cookies.txt LOCALLY</strong>{' '}
          extension → export for this site.
        </li>
        <li>Close the Incognito window, then paste or Add file here → Save &amp; test.</li>
      </ol>
      {saveBanner}
      {notSignedIn ? (
        <div className="flex gap-2 rounded-sm border border-[var(--bd-warning)]/35 bg-[var(--bd-warning)]/10 px-3 py-2 text-[11px] text-[var(--bd-warning)]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <p>
            Last upload looked signed-out (visitor cookies only). Use Incognito →
            robots.txt → Get cookies.txt LOCALLY again. Seeing VISITOR_* names is
            normal — the login cookies are usually the hidden HttpOnly ones.
          </p>
        </div>
      ) : null}
      <textarea
        value={paste}
        onChange={(e) => setPaste(e.target.value)}
        rows={4}
        spellCheck={false}
        placeholder="Paste cookies.txt here…"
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
          Add file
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

  if (variant === 'alert') {
    if (saveResult?.code === 'COOKIES_SAVED') {
      return (
        <section className={cn('mb-6 space-y-2', className)}>
          {saveBanner}
          <button
            type="button"
            className="text-[11px] text-[var(--bd-text-faint)] underline-offset-4 hover:underline"
            onClick={() => setSaveResult(null)}
          >
            Dismiss
          </button>
        </section>
      );
    }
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
            YouTube sign-in needed
          </h2>
          <p className="text-xs text-[var(--bd-text-muted)]">
            {tip ||
              'Upload cookies from a signed-in YouTube account so downloads work.'}
          </p>
        </div>
        {cookiesForm}
      </section>
    );
  }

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
              YouTube downloads
            </p>
            <p className="truncate text-[11px] text-[var(--bd-text-muted)]">
              {healthy ? (
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3 text-[var(--bd-accent)]" />
                  Connected
                  {status?.probe?.title ? ` · ${status.probe.title}` : ''}
                </span>
              ) : (
                tip || 'Sign-in required'
              )}
            </p>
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
            Test
          </Button>
          <Button
            variant={healthy ? 'secondary' : 'primary'}
            size="sm"
            disabled={busy}
            onClick={() => setShowReconnect((v) => !v)}
          >
            {showReconnect ? 'Hide' : 'Fix sign-in'}
          </Button>
        </div>
      </div>

      {showReconnect ? (
        <div className="border-t border-[var(--bd-border)]/60 pt-3">{cookiesForm}</div>
      ) : null}
    </section>
  );
}

export function youtubeAuthErrorFromText(text: string | null | undefined): boolean {
  return isAuthFailureText(text);
}
