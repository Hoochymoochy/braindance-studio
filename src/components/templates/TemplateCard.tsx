'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Loader2, Trash2 } from 'lucide-react';
import { buildWorkspacePath } from '@/lib/editorRoutes';
import { cn } from '@/lib/cn';

export type TemplateCardMeta = {
  id: string;
  name?: string;
  active?: boolean;
  ready?: boolean;
  has_bumper?: boolean;
  project_id?: string | null;
  updated_at?: string;
  created_at?: string;
};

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

function templateHref(t: TemplateCardMeta) {
  return buildWorkspacePath({
    templateMode: true,
    templateId: t.id,
  });
}

type Props = {
  template: TemplateCardMeta;
  acting?: boolean;
  onToggleActive?: (template: TemplateCardMeta) => void;
  onDelete?: (template: TemplateCardMeta) => void;
};

export function TemplateCard({
  template,
  acting,
  onToggleActive,
  onDelete,
}: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const updated = formatUpdated(template.updated_at || template.created_at);
  const statusLabel = template.ready
    ? template.has_bumper
      ? 'Bumper'
      : 'Hook'
    : 'Draft';

  return (
    <div
      className={cn(
        'group flex flex-col overflow-hidden rounded-sm border border-[var(--bd-border)]',
        'bg-[var(--bd-surface)] transition duration-200',
        'hover:border-[var(--bd-text-faint)]'
      )}
    >
      <Link
        href={templateHref(template)}
        className={cn(
          'relative block aspect-[4/3] bg-[var(--bd-surface-2)]',
          'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--bd-accent)]'
        )}
        aria-label={`Edit ${template.name || 'template'}`}
      >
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
      </Link>

      <div className="flex flex-col gap-1 px-3.5 pb-3.5 pt-2">
        <div className="flex items-start justify-between gap-2">
          <Link
            href={templateHref(template)}
            className="min-w-0 truncate font-[family-name:var(--font-display)] text-sm font-semibold tracking-tight text-[var(--bd-text)] hover:text-[var(--bd-accent)]"
          >
            {template.name || 'Untitled template'}
          </Link>
          {onToggleActive && (
            <button
              type="button"
              disabled={acting}
              onClick={() => {
                setConfirmDelete(false);
                onToggleActive(template);
              }}
              title={
                template.ready
                  ? template.active
                    ? 'Deactivate for Discover'
                    : 'Activate for Discover'
                  : 'Save the template in the editor before activating'
              }
              className={cn(
                'shrink-0 text-[10px] font-medium uppercase tracking-wider transition',
                template.active
                  ? 'text-[var(--bd-accent)]'
                  : 'text-[var(--bd-text-faint)] hover:text-[var(--bd-text-muted)]',
                acting && 'opacity-60'
              )}
            >
              {acting ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : template.active ? (
                'Active'
              ) : (
                'Off'
              )}
            </button>
          )}
        </div>
        <div className="flex items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-2 text-[11px] text-[var(--bd-text-faint)]">
            <span>{statusLabel}</span>
            {updated && (
              <>
                <span aria-hidden>·</span>
                <span>{updated}</span>
              </>
            )}
          </p>
          {onDelete &&
            (confirmDelete ? (
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={acting}
                  onClick={() => {
                    setConfirmDelete(false);
                    onDelete(template);
                  }}
                  className="text-[10px] font-semibold uppercase tracking-wider text-[var(--bd-danger)] transition hover:opacity-80 disabled:opacity-60"
                >
                  {acting ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    'Delete'
                  )}
                </button>
                <button
                  type="button"
                  disabled={acting}
                  onClick={() => setConfirmDelete(false)}
                  className="text-[10px] font-medium uppercase tracking-wider text-[var(--bd-text-faint)] transition hover:text-[var(--bd-text-muted)] disabled:opacity-60"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={acting}
                onClick={() => setConfirmDelete(true)}
                title="Delete template"
                aria-label={`Delete ${template.name || 'template'}`}
                className="inline-flex shrink-0 items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-[var(--bd-text-faint)] transition hover:text-[var(--bd-danger)] disabled:opacity-60"
              >
                <Trash2 className="h-3 w-3" />
                Delete
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}
