import { RequireYoutubeImport } from '@/components/auth/RequireYoutubeImport';

export default function StudioLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <RequireYoutubeImport>{children}</RequireYoutubeImport>;
}
