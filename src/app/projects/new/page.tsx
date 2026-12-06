'use client';

import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Clapperboard, Loader2, Upload, Video } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { canUseYoutubeImport } from '@/lib/internalAccess';
import { createProject, uploadProjectAsset } from '@/lib/projects';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Panel } from '@/components/ui/Panel';
import { cn } from '@/lib/cn';

export default function NewProjectPage() {
  const router = useRouter();
  const auth = useAuth();
  const showYoutube = canUseYoutubeImport(auth.user?.email);
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openProject = useCallback(
    (id: string) => {
      router.push(`/projects/${encodeURIComponent(id)}`);
    },
    [router]
  );

  const createBlank = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const project = await createProject({
        name: name.trim() || 'Untitled project',
      });
      openProject(project.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  const createFromUpload = async (file: File) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const project = await createProject({
        name: name.trim() || file.name.replace(/\.[^.]+$/, '') || 'Untitled project',
      });
      await uploadProjectAsset(project.id, file, {
        filename: file.name,
        name: file.name,
      });
      openProject(project.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-8 space-y-1.5">
        <Link
          href="/projects"
          className="text-[11px] font-medium text-[var(--bd-text-faint)] hover:text-[var(--bd-text-muted)]"
        >
          ← Projects
        </Link>
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[var(--bd-text)] sm:text-3xl">
          New project
        </h1>
        <p className="text-sm text-[var(--bd-text-muted)]">
          {showYoutube
            ? 'Start from a performance file, pull a YouTube moment, or open a blank timeline.'
            : 'Upload a performance file or open a blank timeline.'}
        </p>
      </div>

      <div className="mb-6 space-y-2">
        <label className="text-xs font-medium text-[var(--bd-text-muted)]">
          Project name
        </label>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Untitled project"
          disabled={busy}
        />
      </div>

      {error && (
        <div className="mb-6 rounded-sm border border-[var(--bd-danger)]/30 bg-[var(--bd-danger-dim)] px-3 py-2 text-xs text-[var(--bd-danger)]">
          {error}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-1">
        <Panel className="!p-0 overflow-hidden">
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className={cn(
              'flex w-full items-start gap-4 p-5 text-left transition',
              'hover:bg-[var(--bd-surface-2)] disabled:opacity-50'
            )}
          >
            <span className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-sm border border-[var(--bd-border)] bg-[var(--bd-bg)] text-[var(--bd-accent)]">
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-[family-name:var(--font-display)] text-sm font-semibold text-[var(--bd-text)]">
                Upload performance
              </span>
              <span className="mt-1 block text-sm text-[var(--bd-text-muted)]">
                Drop an original or authorized recording. Opens the editor with the file on the
                timeline media shelf.
              </span>
            </span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="video/*,audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void createFromUpload(file);
            }}
          />
        </Panel>

        {showYoutube && (
          <Panel className="!p-0 overflow-hidden">
            <Link
              href="/studio"
              className={cn(
                'flex w-full items-start gap-4 p-5 text-left transition',
                'hover:bg-[var(--bd-surface-2)]',
                busy && 'pointer-events-none opacity-50'
              )}
            >
              <span className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-sm border border-[var(--bd-border)] bg-[var(--bd-bg)] text-[var(--bd-accent)]">
                <Video className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-[family-name:var(--font-display)] text-sm font-semibold text-[var(--bd-text)]">
                  Import from YouTube
                </span>
                <span className="mt-1 block text-sm text-[var(--bd-text-muted)]">
                  Paste a set URL, pick moments, process with your active templates into Library —
                  or open a clean cut as a project.
                </span>
              </span>
            </Link>
          </Panel>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <Link href="/editor">
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              className="gap-1.5"
            >
              <Clapperboard className="h-3.5 w-3.5" />
              Solo editor
            </Button>
          </Link>
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => void createBlank()}
            className="gap-1.5"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Blank project
          </Button>
        </div>
      </div>
    </div>
  );
}
