import { AuthGateLayout } from '@/components/auth/AuthGateLayout';

export default function LibraryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AuthGateLayout>{children}</AuthGateLayout>;
}
