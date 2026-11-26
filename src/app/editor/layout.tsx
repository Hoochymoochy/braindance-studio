import { AuthGateLayout } from '@/components/auth/AuthGateLayout';

export default function EditorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AuthGateLayout>{children}</AuthGateLayout>;
}
