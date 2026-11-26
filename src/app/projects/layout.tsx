import { AuthGateLayout } from '@/components/auth/AuthGateLayout';

export default function ProjectsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AuthGateLayout>{children}</AuthGateLayout>;
}
