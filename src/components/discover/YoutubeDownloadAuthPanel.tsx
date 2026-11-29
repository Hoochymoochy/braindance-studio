'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Loader2, ShieldAlert } from 'lucide-react';
import { authHeaders } from '@/lib/authHeaders';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';

export type YoutubeDownloadAuthStatus = {
  success?: boolean;
  ok?: boolean;
  needs_signin?: boolean;
  message?: string | null;
  cookies?: {
    exists?: boolean;
    cookie_lines?: number;
    updated_at?: string | null;
    bytes?: number;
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
    t.includes('sign in') ||
    t.includes('not a bot') ||
    t.includes('cookies are missing') ||
    t.includes('cookie file') ||
    t.includes('netscape format') ||
    t.includes('requested format is not available') ||
    t.includes('only images are available') ||
    t.includes('no video formats found')
  );
}

type Props = {
  /** Force-open when Discover hits a sign-in style error. */
  forceOpen?: boolean;
  className?: string;
  onAuthOk?: () => void;
};

export function YoutubeDownloadAuthPanel({
  forceOpen = false,
  className,
  onAuthOk,
}: Props) {
  const [status, setStatus] = useState<YoutubeDownloadAuthStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [paste, setPaste] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);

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
        throw new Error(data.error || data.detail || 'Failed to save cookies');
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

  // Healthy (or still checking): stay completely out of the way.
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
          YouTube is blocking downloads. Paste a fresh cookies.txt from a
          logged-in browser, then save &amp; test.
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

      <ol className="list-decimal space-y-1 pl-4 text-[11px] text-[var(--bd-text-muted)]">
        <li>
          In Chrome/Edge, install{' '}
          <span className="text-[var(--bd-text)]">Get cookies.txt LOCALLY</span>{' '}
          and export while logged into youtube.com.
        </li>
        <li>Paste the file contents below, or upload the .txt.</li>
        <li>Save &amp; test — this panel hides again when auth passes.</li>
      </ol>

      <textarea
        value={paste}
        onChange={(e) => setPaste(e.target.value)}
        rows={6}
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
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={() => void onTest()}
        >
          Test only
        </Button>
      </div>
    </section>
  );
}

export function youtubeAuthErrorFromText(text: string | null | undefined): boolean {
  return isAuthFailureText(text);
}
