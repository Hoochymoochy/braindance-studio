'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Clapperboard } from 'lucide-react';

export function Header() {
  const pathname = usePathname();

  const navLink = (href: string, label: string, active: boolean) => (
    <Link
      href={href}
      className={`relative flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
        active
          ? 'bg-violet-600/25 text-violet-200 border border-violet-500/40 shadow-sm'
          : 'text-gray-400 hover:bg-[#1e1e2d] hover:text-white'
      }`}
    >
      <span>{label}</span>
    </Link>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-[#1e1e2d] bg-[#12121a]/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between px-4 sm:px-6">
        <div className="flex items-center space-x-3 sm:space-x-4">
          <Link href="/editor" className="flex items-center space-x-3 group">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-violet-600 to-fuchsia-500 shadow-lg shadow-violet-500/25 transition group-hover:scale-105">
              <Clapperboard className="h-4 w-4 text-white" />
            </div>
          </Link>

          <nav className="flex items-center gap-1 border-l border-[#1e1e2d] pl-3 sm:pl-4">
            {navLink('/editor', 'Editor', pathname === '/editor' || pathname === '/')}
            {navLink('/studio', 'YouTube Clip', pathname === '/studio')}
            {navLink('/discover', 'Discover', pathname === '/discover')}
            {navLink('/clips', 'Clips', pathname === '/clips')}
          </nav>
        </div>
      </div>
    </header>
  );
}
