/** Canonical workspace URLs for Braindance Studio. */

export function buildWorkspacePath(opts: {
  projectId?: string | null;
  templateMode?: boolean;
  templateId?: string | null;
}): string {
  const projectId = (opts.projectId || '').trim();
  const templateMode = Boolean(opts.templateMode);
  const templateId = (opts.templateId || '').trim();

  if (projectId) {
    const qs = new URLSearchParams();
    if (templateMode) qs.set('mode', 'template');
    if (templateMode && templateId) qs.set('templateId', templateId);
    const q = qs.toString();
    return q
      ? `/projects/${encodeURIComponent(projectId)}?${q}`
      : `/projects/${encodeURIComponent(projectId)}`;
  }

  if (templateMode) {
    const qs = new URLSearchParams({ mode: 'template' });
    if (templateId) qs.set('templateId', templateId);
    return `/editor?${qs.toString()}`;
  }

  // Blank solo editor (no project folder yet).
  return '/editor';
}

/** Resolve project id from `/projects/:id` or legacy `?projectId=`. */
export function resolveOpenProjectId(): string | null {
  if (typeof window === 'undefined') return null;
  const path = window.location.pathname;
  const m = path.match(/^\/projects\/([A-Za-z0-9_-]+)/);
  if (m && m[1] !== 'new') return m[1];
  const params = new URLSearchParams(window.location.search);
  return (params.get('projectId') || '').trim() || null;
}
