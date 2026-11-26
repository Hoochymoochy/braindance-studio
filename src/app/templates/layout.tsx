import { AuthGateLayout } from '@/components/auth/AuthGateLayout';

export default function TemplatesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AuthGateLayout>{children}</AuthGateLayout>;
}
