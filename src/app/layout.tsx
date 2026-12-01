import type { Metadata } from 'next';
import { IBM_Plex_Sans, Syne } from 'next/font/google';
import './globals.css';
import { StudioShell } from '@/components/StudioShell';

const display = Syne({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

const body = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-body',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Braindance Studio',
  description:
    'Make your sets travel further. Turn long-form DJ sets and performances into short-form content worth sharing.',
  icons: {
    icon: '/logo.svg',
    apple: '/logo.svg',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`dark ${display.variable} ${body.variable}`}>
      <body className="bg-[var(--bd-bg)] text-[var(--bd-text)] min-h-screen antialiased flex flex-col selection:bg-[var(--bd-accent)]/30 selection:text-[var(--bd-text)]">
        <StudioShell />
        <main className="flex-1 flex flex-col">{children}</main>
      </body>
    </html>
  );
}
