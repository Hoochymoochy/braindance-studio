import { AuthGateLayout } from '@/components/auth/AuthGateLayout';

export default function ClipsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AuthGateLayout>{children}</AuthGateLayout>;
}
