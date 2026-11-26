import Link from 'next/link';
import type { EditorProjectSummary } from '@/types/project';
import { cn } from '@/lib/cn';

function formatUpdated(iso?: string) {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const diff = Date.now() - t;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 14) return `${days}d ago`;
  return new Date(t).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

type Props = {
  project: EditorProjectSummary;
};

export function ProjectCard({ project }: Props) {
  const updated = formatUpdated(project.updated_at || project.created_at);
  const assetLabel =
    project.asset_count === 1
      ? '1 asset'
      : `${project.asset_count || 0} assets`;

  return (
    <Link
      href={`/projects/${encodeURIComponent(project.id)}`}
      className={cn(
        'group flex flex-col overflow-hidden rounded-sm border border-[var(--bd-border)]',
        'bg-[var(--bd-surface)] transition duration-200',
        'hover:border-[var(--bd-text-faint)] focus-visible:outline-none',
        'focus-visible:ring-1 focus-visible:ring-[var(--bd-accent)]'
      )}
    >
      <div className="relative aspect-[4/3] bg-[var(--bd-surface-2)]">
        <div className="absolute inset-0 flex items-center justify-center">
          <div
            className={cn(
              'h-16 w-10 rounded-[2px] border border-[var(--bd-border)] bg-[var(--bd-bg)]',
              'opacity-40 transition duration-200 group-hover:opacity-70',
              'shadow-[0_0_0_1px_rgba(0,0,0,0.4)]'
            )}
            aria-hidden
          />
        </div>
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[var(--bd-surface)] to-transparent" />
      </div>
      <div className="flex flex-col gap-1 px-3.5 pb-3.5 pt-2">
        <h2 className="truncate font-[family-name:var(--font-display)] text-sm font-semibold tracking-tight text-[var(--bd-text)]">
          {project.name || 'Untitled project'}
        </h2>
        <p className="flex items-center gap-2 text-[11px] text-[var(--bd-text-faint)]">
          <span>{assetLabel}</span>
          {updated && (
            <>
              <span aria-hidden>·</span>
              <span>{updated}</span>
            </>
          )}
        </p>
      </div>
    </Link>
  );
}
