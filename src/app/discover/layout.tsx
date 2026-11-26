import { RequireYoutubeImport } from '@/components/auth/RequireYoutubeImport';

export default function DiscoverLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <RequireYoutubeImport>{children}</RequireYoutubeImport>;
}
