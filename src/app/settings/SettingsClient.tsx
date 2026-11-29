'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { authHeaders } from '@/lib/authHeaders';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';

type ConnectionRow = {
  status?: string;
  connected?: boolean;
  reason?: string;
  display_name?: string | null;
  scope?: string | null;
};

export function SettingsClient() {
  const auth = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [connections, setConnections] = useState<Record<string, ConnectionRow>>(
    {}
  );
  const [tiktokAppConfigured, setTiktokAppConfigured] = useState(false);
  const [youtubeAppConfigured, setYoutubeAppConfigured] = useState(false);
  const [busy, setBusy] = useState<'tiktok' | 'youtube' | null>(null);
  const [flash, setFlash] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );

  const refreshConnections = useCallback(async () => {
    try {
      const res = await fetch('/api/creator-connections', {
        cache: 'no-store',
        headers: await authHeaders(),
      });
      const data = await res.json();
      setConnections((data.connections || {}) as Record<string, ConnectionRow>);
      setTiktokAppConfigured(Boolean(data.tiktok_app_configured));
      setYoutubeAppConfigured(Boolean(data.youtube_app_configured));
    } catch {
      setConnections({});
      setTiktokAppConfigured(false);
      setYoutubeAppConfigured(false);
    }
  }, []);

  useEffect(() => {
    void refreshConnections();
  }, [auth.user?.id, refreshConnections]);

  useEffect(() => {
    const tiktokStatus = searchParams.get('tiktok');
    const youtubeStatus = searchParams.get('youtube');
    if (!tiktokStatus && !youtubeStatus) return;

    if (tiktokStatus === 'connected') {
      setFlash({
        kind: 'ok',
        text: 'TikTok connected. You can publish from Library (private until Content Posting is audited).',
      });
      void refreshConnections();
    } else if (tiktokStatus === 'error') {
      setFlash({
        kind: 'err',
        text: searchParams.get('message') || 'TikTok connection failed.',
      });
    }

    if (youtubeStatus === 'connected') {
      setFlash({
        kind: 'ok',
        text: 'YouTube connected. You can post Shorts from Library.',
      });
      void refreshConnections();
    } else if (youtubeStatus === 'error') {
      setFlash({
        kind: 'err',
        text: searchParams.get('message') || 'YouTube connection failed.',
      });
    }

    router.replace('/settings', { scroll: false });
  }, [searchParams, router, refreshConnections]);

  async function connectTikTok() {
    setBusy('tiktok');
    setFlash(null);
    try {
      const res = await fetch('/api/tiktok/connect', {
        method: 'POST',
        headers: await authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.authorize_url) {
        setFlash({
          kind: 'err',
          text: data.error || data.detail || 'Could not start TikTok connect.',
        });
        return;
      }
      window.location.href = data.authorize_url as string;
    } catch (err: unknown) {
      setFlash({
        kind: 'err',
        text: err instanceof Error ? err.message : 'TikTok connect failed.',
      });
    } finally {
      setBusy(null);
    }
  }

  async function disconnectTikTok() {
    setBusy('tiktok');
    setFlash(null);
    try {
      const res = await fetch('/api/tiktok/disconnect', {
        method: 'POST',
        headers: await authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFlash({
          kind: 'err',
          text: data.error || data.detail || 'Could not disconnect TikTok.',
        });
        return;
      }
      setConnections((data.connections || {}) as Record<string, ConnectionRow>);
      setFlash({ kind: 'ok', text: 'TikTok disconnected.' });
    } catch (err: unknown) {
      setFlash({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Disconnect failed.',
      });
    } finally {
      setBusy(null);
    }
  }

  async function connectYouTube() {
    setBusy('youtube');
    setFlash(null);
    try {
      const res = await fetch('/api/youtube/connect', {
        method: 'POST',
        headers: await authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.authorize_url) {
        setFlash({
          kind: 'err',
          text: data.error || data.detail || 'Could not start YouTube connect.',
        });
        return;
      }
      window.location.href = data.authorize_url as string;
    } catch (err: unknown) {
      setFlash({
        kind: 'err',
        text: err instanceof Error ? err.message : 'YouTube connect failed.',
      });
    } finally {
      setBusy(null);
    }
  }

  async function disconnectYouTube() {
    setBusy('youtube');
    setFlash(null);
    try {
      const res = await fetch('/api/youtube/disconnect', {
        method: 'POST',
        headers: await authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFlash({
          kind: 'err',
          text: data.error || data.detail || 'Could not disconnect YouTube.',
        });
        return;
      }
      setConnections((data.connections || {}) as Record<string, ConnectionRow>);
      setFlash({ kind: 'ok', text: 'YouTube disconnected.' });
    } catch (err: unknown) {
      setFlash({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Disconnect failed.',
      });
    } finally {
      setBusy(null);
    }
  }

  const tiktok = connections.tiktok;
  const youtube = connections.youtube;
  const instagram = connections.instagram;
  const tiktokConnected = Boolean(tiktok?.connected);
  const youtubeConnected = Boolean(youtube?.connected);
  const canConnectTikTok =
    Boolean(auth.user) && tiktokAppConfigured && !tiktokConnected;
  const canConnectYouTube =
    Boolean(auth.user) && youtubeAppConfigured && !youtubeConnected;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8 space-y-1.5 sm:mb-10">
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[var(--bd-text)] sm:text-3xl">
          Settings
        </h1>
        <p className="text-sm text-[var(--bd-text-muted)]">
          Account, publishing connections, and workspace preferences.
        </p>
      </div>

      {flash && (
        <p
          className={
            flash.kind === 'ok'
              ? 'mb-4 text-sm text-[var(--bd-accent)]'
              : 'mb-4 text-sm text-red-400'
          }
        >
          {flash.text}
        </p>
      )}

      <div className="space-y-4">
        <Panel>
          <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-[var(--bd-text)]">
            Account
          </h2>
          <p className="mt-2 text-sm text-[var(--bd-text-muted)]">
            Studio auth uses Supabase and can share identity later with
            braindance.live. Projects and templates stamp your user id when signed
            in.
          </p>

          <div className="mt-4 space-y-3">
            <p className="text-sm text-[var(--bd-text)]">
              Signed in as{' '}
              <span className="text-[var(--bd-accent)]">
                {auth.user?.email || auth.user?.id}
              </span>
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void (async () => {
                  await auth.signOut();
                  router.replace('/');
                })();
              }}
            >
              Sign out
            </Button>
          </div>
        </Panel>

        <Panel>
          <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-[var(--bd-text)]">
            Social connections
          </h2>
          <p className="mt-2 text-sm text-[var(--bd-text-muted)]">
            Official platform APIs only. Export remains available from the editor
            and publish panel. Browser automation is not used in the public product.
          </p>
          <ul className="mt-4 space-y-2 text-sm">
            <li className="border-b border-[var(--bd-border-subtle)] py-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="text-[var(--bd-text)]">TikTok</span>
                  {tiktokConnected && tiktok?.display_name && (
                    <p className="mt-0.5 text-[11px] text-[var(--bd-text-muted)]">
                      {tiktok.display_name}
                    </p>
                  )}
                </div>
                <span className="text-[11px] uppercase tracking-wider text-[var(--bd-text-faint)]">
                  {tiktokConnected
                    ? 'Connected'
                    : tiktokAppConfigured
                      ? 'Ready'
                      : 'Unavailable'}
                </span>
              </div>
              {tiktok?.reason && !tiktokConnected && (
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--bd-text-faint)]">
                  {tiktok.reason}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {tiktokConnected ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy === 'tiktok'}
                    onClick={() => void disconnectTikTok()}
                  >
                    Disconnect
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busy !== null || !canConnectTikTok}
                    title={
                      !auth.user
                        ? 'Sign in first'
                        : !tiktokAppConfigured
                          ? 'Configure TikTok app credentials on the server first'
                          : 'Connect TikTok'
                    }
                    onClick={() => void connectTikTok()}
                  >
                    {busy === 'tiktok' ? 'Connecting…' : 'Connect TikTok'}
                  </Button>
                )}
              </div>
            </li>

            <li className="border-b border-[var(--bd-border-subtle)] py-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="text-[var(--bd-text)]">YouTube</span>
                  {youtubeConnected && youtube?.display_name && (
                    <p className="mt-0.5 text-[11px] text-[var(--bd-text-muted)]">
                      {youtube.display_name}
                    </p>
                  )}
                </div>
                <span className="text-[11px] uppercase tracking-wider text-[var(--bd-text-faint)]">
                  {youtubeConnected
                    ? 'Connected'
                    : youtubeAppConfigured
                      ? 'Ready'
                      : 'Unavailable'}
                </span>
              </div>
              {youtube?.reason && !youtubeConnected && (
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--bd-text-faint)]">
                  {youtube.reason}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {youtubeConnected ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy === 'youtube'}
                    onClick={() => void disconnectYouTube()}
                  >
                    Disconnect
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busy !== null || !canConnectYouTube}
                    title={
                      !auth.user
                        ? 'Sign in first'
                        : !youtubeAppConfigured
                          ? 'Configure YouTube OAuth credentials on the server first'
                          : 'Connect YouTube'
                    }
                    onClick={() => void connectYouTube()}
                  >
                    {busy === 'youtube' ? 'Connecting…' : 'Connect YouTube'}
                  </Button>
                )}
              </div>
            </li>

            <li className="border-b border-[var(--bd-border-subtle)] py-3 last:border-0">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[var(--bd-text)]">Instagram</span>
                <span className="text-[11px] uppercase tracking-wider text-[var(--bd-text-faint)]">
                  {instagram?.connected ? 'Connected' : 'Unavailable'}
                </span>
              </div>
              {instagram?.reason && (
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--bd-text-faint)]">
                  {instagram.reason}
                </p>
              )}
            </li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}
