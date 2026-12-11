'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  TemplateCard,
  type TemplateCardMeta,
} from '@/components/templates/TemplateCard';
import { authHeaders } from '@/lib/authHeaders';
import { buildWorkspacePath } from '@/lib/editorRoutes';

export function TemplatesGallery() {
  const router = useRouter();
  const [templates, setTemplates] = useState<TemplateCardMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/templates', {
        cache: 'no-store',
        headers: await authHeaders(),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to load templates');
      }
      const rows = (data.templates || []) as TemplateCardMeta[];
      rows.sort((a, b) =>
        String(b.updated_at || b.created_at || '').localeCompare(
          String(a.updated_at || a.created_at || '')
        )
      );
      setTemplates(rows);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onCreate = async () => {
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch('/api/templates', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ name: 'New template' }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false || !data.template?.id) {
        throw new Error(data.error || 'Failed to create template');
      }
      const id = String(data.template.id);
      router.push(
        buildWorkspacePath({ templateMode: true, templateId: id })
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
      setCreating(false);
    }
  };

  const toggleActive = async (t: TemplateCardMeta) => {
    setActingId(t.id);
    setError(null);
    try {
      const res = await fetch(`/api/templates/${encodeURIComponent(t.id)}`, {
        method: 'PATCH',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ active: !t.active }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || data.detail || 'Failed to update template');
      }
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setActingId(null);
    }
  };

  const onDelete = async (t: TemplateCardMeta) => {
    setActingId(t.id);
    setError(null);
    try {
      const res = await fetch(`/api/templates/${encodeURIComponent(t.id)}`, {
        method: 'DELETE',
        headers: await authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(
          data.error || data.detail || 'Failed to delete template'
        );
      }
      setTemplates((prev) => prev.filter((row) => row.id !== t.id));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setActingId(null);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8 flex flex-col gap-4 sm:mb-10 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[var(--bd-text)] sm:text-3xl">
            Templates
          </h1>
          <p className="max-w-md text-sm text-[var(--bd-text-muted)]">
            Intros and hooks for Discover — open a template to continue editing.
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={() => void onCreate()}
          disabled={creating}
          className="gap-1.5 self-start sm:self-auto"
        >
          {creating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Plus className="h-3.5 w-3.5" />
          )}
          New Template
        </Button>
      </div>

      {error && (
        <div className="mb-6 rounded-sm border border-[var(--bd-danger)]/30 bg-[var(--bd-danger-dim)] px-3 py-2 text-xs text-[var(--bd-danger)]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex flex-1 items-center justify-center gap-2 py-24 text-sm text-[var(--bd-text-faint)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading templates…
        </div>
      ) : templates.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center border border-dashed border-[var(--bd-border)] px-6 py-24 text-center">
          <p className="font-[family-name:var(--font-display)] text-lg font-medium text-[var(--bd-text)]">
            No templates yet
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {templates.map((t) => (
            <li key={t.id}>
              <TemplateCard
                template={t}
                acting={actingId === t.id}
                onToggleActive={(row) => void toggleActive(row)}
                onDelete={(row) => void onDelete(row)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
