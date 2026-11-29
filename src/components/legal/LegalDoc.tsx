import Link from 'next/link';

type Props = {
  title: string;
  updated: string;
  children: React.ReactNode;
};

export function LegalDoc({ title, updated, children }: Props) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-10 sm:px-6 sm:py-14">
      <p className="text-[11px] uppercase tracking-[0.18em] text-[var(--bd-text-faint)]">
        Braindance Studio
      </p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-[var(--bd-text)]">
        {title}
      </h1>
      <p className="mt-2 text-sm text-[var(--bd-text-muted)]">
        Last updated: {updated}
      </p>
      <div className="prose-legal mt-8 space-y-6 text-sm leading-relaxed text-[var(--bd-text-muted)] [&_h2]:font-[family-name:var(--font-display)] [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-[var(--bd-text)] [&_a]:text-[var(--bd-accent)] [&_a]:underline-offset-4 hover:[&_a]:underline [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </div>
      <p className="mt-10 text-xs text-[var(--bd-text-faint)]">
        <Link href="/">← Back to Studio</Link>
        {' · '}
        <Link href="/terms">Terms</Link>
        {' · '}
        <Link href="/privacy">Privacy</Link>
      </p>
    </div>
  );
}
