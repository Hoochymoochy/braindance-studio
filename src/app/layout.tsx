import type { Metadata } from 'next';
import './globals.css';
import { Header } from '@/components/Header';

export const metadata: Metadata = {
  title: 'DJ Set Clipper Studio & Discovery Review',
  description: 'Turn YouTube DJ sets into viral vertical shorts. Review AI discovery candidates and manage social queue for YouTube, Instagram, and TikTok.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="bg-[#0a0a0f] text-gray-100 min-h-screen antialiased flex flex-col selection:bg-purple-600 selection:text-white">
        <Header />
        <main className="flex-1 flex flex-col">{children}</main>
      </body>
    </html>
  );
}
