'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Headphones, CheckCircle2, XCircle, RefreshCw } from 'lucide-react';

interface ConnectionData {
  youtube: boolean;
  instagram: boolean;
  tiktok: boolean;
  all_connected: boolean;
  supabase_connected: boolean;
  api_connected: boolean;
}

export function Header() {
  const pathname = usePathname();
  const [connections, setConnections] = useState<ConnectionData | null>(null);
  const [reviewCount, setReviewCount] = useState<number | null>(null);
  const [queueCount, setQueueCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchStatus = async () => {
    try {
      setLoading(true);
      // Fetch connections
      const connRes = await fetch('/api/connections');
      if (connRes.ok) {
        const data = await connRes.json();
        setConnections(data);
      }

      // Fetch review count
      const revRes = await fetch('/api/review/candidates');
      if (revRes.ok) {
        const data = await revRes.json();
        setReviewCount(data.count ?? (data.candidates ? data.candidates.length : 0));
      }

      // Fetch queue count
      const queueRes = await fetch('/api/clips');
      if (queueRes.ok) {
        const data = await queueRes.json();
        const active = (data.counts?.queued || 0) + (data.counts?.publishing || 0) + (data.counts?.scheduled || 0);
        setQueueCount(active);
      }
    } catch {
      // ignore non-fatal background poll error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 30000);
    return () => clearInterval(interval);
  }, []);

  return (
    <header className="sticky top-0 z-40 border-b border-[#1e1e2d] bg-[#12121a]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        {/* Brand & Nav */}
        <div className="flex items-center space-x-3 sm:space-x-4">
          <Link href="/" className="flex items-center space-x-3 group">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-500 shadow-lg shadow-purple-500/25 transition group-hover:scale-105">
              <Headphones className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="bg-gradient-to-r from-white via-purple-100 to-purple-300 bg-clip-text text-base font-bold tracking-tight text-transparent">
                  DJ Clipper
                </span>
                <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-purple-300 border border-purple-500/30">
                  Cloud Studio
                </span>
              </div>
              <p className="hidden text-[11px] text-gray-400 sm:block">Vertical Shorts &amp; Discovery</p>
            </div>
          </Link>

          {/* Navigation Links */}
          <nav className="flex items-center gap-1 border-l border-[#1e1e2d] pl-3 sm:pl-4">
            <Link
              href="/"
              className={`relative flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                pathname === '/' || pathname === '/review'
                  ? 'bg-purple-600/25 text-purple-200 border border-purple-500/40 shadow-sm'
                  : 'text-gray-400 hover:bg-[#1e1e2d] hover:text-white'
              }`}
            >
              <span>Review Deck</span>
              {reviewCount !== null && reviewCount > 0 && (
                <span className="inline-flex items-center justify-center rounded-full bg-purple-500 px-1.5 py-0.2 text-[10px] font-bold text-white shadow-sm animate-pulse">
                  {reviewCount}
                </span>
              )}
            </Link>

            <Link
              href="/queue"
              className={`relative flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                pathname === '/queue' || pathname === '/clips'
                  ? 'bg-purple-600/25 text-purple-200 border border-purple-500/40 shadow-sm'
                  : 'text-gray-400 hover:bg-[#1e1e2d] hover:text-white'
              }`}
            >
              <span>Queue</span>
              {queueCount !== null && queueCount > 0 && (
                <span className="inline-flex items-center justify-center rounded-full bg-blue-500/20 border border-blue-500/30 px-1.5 py-0.2 text-[10px] font-bold text-blue-300">
                  {queueCount}
                </span>
              )}
            </Link>

            <Link
              href="/studio"
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                pathname === '/studio'
                  ? 'bg-purple-600/25 text-purple-200 border border-purple-500/40 shadow-sm'
                  : 'text-gray-400 hover:bg-[#1e1e2d] hover:text-white'
              }`}
            >
              Studio
            </Link>
          </nav>
        </div>

        {/* Status Indicators & Refresh */}
        <div className="flex items-center space-x-2 text-xs">
          {/* Social Platforms status */}
          <div className="hidden items-center gap-1.5 rounded-full border border-[#252538] bg-[#181824] px-2.5 py-1 text-[11px] md:flex">
            <span className="text-gray-400">Socials:</span>
            <span className="flex items-center gap-1">
              <span
                className={`h-2 w-2 rounded-full ${connections?.youtube ? 'bg-red-500 shadow-sm shadow-red-500/50' : 'bg-gray-600'}`}
                title={`YouTube: ${connections?.youtube ? 'Connected' : 'Offline'}`}
              />
              <span
                className={`h-2 w-2 rounded-full ${connections?.instagram ? 'bg-pink-500 shadow-sm shadow-pink-500/50' : 'bg-gray-600'}`}
                title={`Instagram: ${connections?.instagram ? 'Connected' : 'Offline'}`}
              />
              <span
                className={`h-2 w-2 rounded-full ${connections?.tiktok ? 'bg-cyan-400 shadow-sm shadow-cyan-400/50' : 'bg-gray-600'}`}
                title={`TikTok: ${connections?.tiktok ? 'Connected' : 'Offline'}`}
              />
            </span>
          </div>

          {/* Backend poster status */}
          <div
            className={`hidden items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] sm:flex ${
              connections?.api_connected
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                : 'border-yellow-500/30 bg-yellow-500/10 text-yellow-400'
            }`}
          >
            {connections?.api_connected ? (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="font-medium">Poster Live</span>
              </>
            ) : (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-yellow-400" />
                <span>Local/Offline</span>
              </>
            )}
          </div>

          {/* Supabase status */}
          <div
            className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] ${
              connections?.supabase_connected
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                : 'border-gray-700 bg-[#181824] text-gray-400'
            }`}
          >
            {connections?.supabase_connected ? (
              <CheckCircle2 className="h-3 w-3" />
            ) : (
              <XCircle className="h-3 w-3 text-gray-500" />
            )}
            <span className="hidden sm:inline font-medium">Supabase</span>
          </div>

          {/* Manual Refresh */}
          <button
            type="button"
            onClick={fetchStatus}
            disabled={loading}
            className="rounded-lg border border-[#252538] bg-[#181824] p-1.5 text-gray-400 hover:bg-[#252538] hover:text-white transition disabled:opacity-50"
            title="Refresh status"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-purple-400' : ''}`} />
          </button>
        </div>
      </div>
    </header>
  );
}

