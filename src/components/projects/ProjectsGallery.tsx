'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Clapperboard, Loader2, Plus, Video } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { canUseYoutubeImport } from '@/lib/internalAccess';
import { listProjects } from '@/lib/projects';
import type { EditorProjectSummary } from '@/types/project';
import { Button } from '@/components/ui/Button';
import { ProjectCard } from '@/components/projects/ProjectCard';

export function ProjectsGallery() {
  const auth = useAuth();
  const showYoutube = canUseYoutubeImport(auth.user?.email);
  const [projects, setProjects] = useState<EditorProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await listProjects();
      rows.sort((a, b) =>
        String(b.updated_at || b.created_at || '').localeCompare(
          String(a.updated_at || a.created_at || '')
        )
      );
      setProjects(rows);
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

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8 flex flex-col gap-4 sm:mb-10 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[var(--bd-text)] sm:text-3xl">
            Projects
          </h1>
          <p className="max-w-md text-sm text-[var(--bd-text-muted)]">
            Your performances, cuts, and short-form edits — open a project to continue.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showYoutube && (
            <Link href="/studio">
              <Button variant="ghost" size="sm" className="gap-1.5">
                <Video className="h-3.5 w-3.5" />
                Import from YouTube
              </Button>
            </Link>
          )}
          <Link href="/editor">
            <Button variant="ghost" size="sm" className="gap-1.5">
              <Clapperboard className="h-3.5 w-3.5" />
              Solo editor
            </Button>
          </Link>
          <Link href="/projects/new">
            <Button variant="primary" size="sm" className="gap-1.5">
              <Plus className="h-3.5 w-3.5" />
              New Project
            </Button>
          </Link>
        </div>
      </div>

      {error && (
        <div className="mb-6 rounded-sm border border-[var(--bd-danger)]/30 bg-[var(--bd-danger-dim)] px-3 py-2 text-xs text-[var(--bd-danger)]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex flex-1 items-center justify-center gap-2 py-24 text-sm text-[var(--bd-text-faint)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading projects…
        </div>
      ) : projects.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center border border-dashed border-[var(--bd-border)] px-6 py-24 text-center">
          <p className="font-[family-name:var(--font-display)] text-lg font-medium text-[var(--bd-text)]">
            No projects yet
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {projects.map((p) => (
            <li key={p.id}>
              <ProjectCard project={p} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
