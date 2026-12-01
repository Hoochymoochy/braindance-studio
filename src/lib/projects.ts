import type {
  EditorProject,
  EditorProjectSummary,
  ProjectAssetMeta,
  ProjectTimeline,
} from '@/types/project';
import { projectAssetUrl } from '@/types/project';
import {
  DYNAMIC_CLIP_ASSET_ID,
  DYNAMIC_CLIP_PLACEHOLDER_NAME,
  DYNAMIC_CLIP_PLACEHOLDER_URL,
  type MediaAsset,
} from '@/lib/editor';
import { authHeaders } from '@/lib/authHeaders';

export { projectAssetUrl };

export async function listProjects(): Promise<EditorProjectSummary[]> {
  const res = await fetch('/api/projects', {
    cache: 'no-store',
    headers: await authHeaders(),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Failed to list projects');
  }
  return (data.projects || []) as EditorProjectSummary[];
}

export async function getProject(id: string): Promise<EditorProject> {
  const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
    cache: 'no-store',
    headers: await authHeaders(),
  });
  const data = await res.json();
  if (!res.ok || !data.success || !data.project) {
    throw new Error(data.error || 'Failed to load project');
  }
  return data.project as EditorProject;
}

export async function createProject(body: {
  name?: string;
  description?: string;
  source_clip_id?: string;
  asset_name?: string;
  timeline?: Partial<ProjectTimeline>;
}): Promise<EditorProject> {
  const res = await fetch('/api/projects', {
    method: 'POST',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok || !data.success || !data.project) {
    throw new Error(data.error || 'Failed to create project');
  }
  return data.project as EditorProject;
}

export async function updateProject(
  id: string,
  patch: {
    name?: string;
    description?: string;
    timeline?: ProjectTimeline;
    assets?: ProjectAssetMeta[];
  }
): Promise<EditorProject> {
  const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(patch),
  });
  const data = await res.json();
  if (!res.ok || !data.success || !data.project) {
    throw new Error(data.error || 'Failed to save project');
  }
  return data.project as EditorProject;
}

export async function deleteProject(id: string): Promise<void> {
  const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data.error || 'Failed to delete project');
  }
}

function posterPublicBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_CLIP_API_BASE_URL || '').replace(/\/+$/, '');
}

async function readApiError(res: Response): Promise<string> {
  const text = await res.text().catch(() => '');
  if (!text) return `Request failed (${res.status})`;
  try {
    const parsed = JSON.parse(text) as {
      error?: string;
      detail?: string;
    };
    return (
      parsed.error ||
      (typeof parsed.detail === 'string' ? parsed.detail : '') ||
      text.slice(0, 200)
    );
  } catch {
    if (res.status === 413 || /^Request Entity/i.test(text)) {
      return 'File is too large to upload through the web app. Use a smaller/shorter clip.';
    }
    return text.slice(0, 200);
  }
}

export async function uploadProjectAsset(
  projectId: string,
  file: Blob,
  meta: {
    filename: string;
    name?: string;
    duration?: number;
    width?: number;
    height?: number;
  }
): Promise<ProjectAssetMeta> {
  const form = new FormData();
  form.append('file', file, meta.filename);
  if (meta.name) form.append('name', meta.name);
  if (meta.duration != null) form.append('duration', String(meta.duration));
  if (meta.width != null) form.append('width', String(meta.width));
  if (meta.height != null) form.append('height', String(meta.height));

  // Upload directly to the poster host so large clips are not blocked by
  // Vercel's ~4.5MB serverless body limit ("Request Entity Too Large").
  const poster = posterPublicBaseUrl();
  const url = poster
    ? `${poster}/api/projects/${encodeURIComponent(projectId)}/assets`
    : `/api/projects/${encodeURIComponent(projectId)}/assets`;

  const res = await fetch(url, {
    method: 'POST',
    body: form,
    headers: await authHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res));
  }
  const data = (await res.json().catch(() => null)) as {
    success?: boolean;
    asset?: ProjectAssetMeta;
    error?: string;
  } | null;
  if (!data?.success || !data.asset) {
    throw new Error(data?.error || 'Failed to upload asset');
  }
  return data.asset;
}

export async function deleteProjectAsset(
  projectId: string,
  assetId: string
): Promise<void> {
  const res = await fetch(
    `/api/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(assetId)}`,
    { method: 'DELETE' }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data.error || 'Failed to delete asset');
  }
}

export function mediaAssetsFromProject(
  project: EditorProject
): MediaAsset[] {
  return (project.assets || []).map((a) => {
    const nameNorm = (a.name || '').toLowerCase().replace(/[_-]+/g, ' ');
    const taggedSlot = a.templateSlot === 'dynamic_clip';
    const isDynamicVideo =
      a.id === DYNAMIC_CLIP_ASSET_ID ||
      a.name === DYNAMIC_CLIP_PLACEHOLDER_NAME ||
      (a.kind !== 'audio' && (taggedSlot || /dynamic clip/i.test(a.name || '')));
    // Stripped placeholder audio stays tagged so Save never bakes it into the bumper.
    const isDynamicAudio =
      a.kind === 'audio' &&
      (taggedSlot ||
        /dynamic clip/i.test(nameNorm) ||
        /render placeholder/i.test(nameNorm));
    const isDynamic = taggedSlot || isDynamicVideo || isDynamicAudio;
    return {
      id: isDynamicVideo ? DYNAMIC_CLIP_ASSET_ID : a.id,
      name: isDynamicVideo ? DYNAMIC_CLIP_PLACEHOLDER_NAME : a.name,
      // Always use the shared public placeholder — not a project asset file.
      url: isDynamicVideo
        ? DYNAMIC_CLIP_PLACEHOLDER_URL
        : projectAssetUrl(project.id, a.id),
      duration: Number(a.duration) || (isDynamicVideo ? 30 : 0),
      width: Number(a.width) || (isDynamicVideo ? 1080 : 0),
      height: Number(a.height) || (isDynamicVideo ? 1920 : 0),
      kind: a.kind === 'audio' ? 'audio' : 'video',
      revokeOnClear: false,
      ...(isDynamic ? { templateSlot: 'dynamic_clip' as const } : {}),
    };
  });
}

/** Persist blob: assets to the project folder; rewrite ids/urls. */
export async function persistBlobAssets(
  projectId: string,
  assets: MediaAsset[]
): Promise<{ assets: MediaAsset[]; idMap: Record<string, string> }> {
  const idMap: Record<string, string> = {};
  const next: MediaAsset[] = [];

  for (const asset of assets) {
    const isBlob = asset.url.startsWith('blob:');
    const alreadyOnProject =
      asset.url.includes(`/api/projects/${encodeURIComponent(projectId)}/assets/`) ||
      asset.url.includes(`/api/projects/${projectId}/assets/`);

    if (!isBlob || alreadyOnProject) {
      next.push(asset);
      continue;
    }

    const blob = await fetch(asset.url).then((r) => r.blob());
    const ext =
      asset.kind === 'audio'
        ? asset.name.match(/\.[a-z0-9]+$/i)?.[0] || '.mp3'
        : asset.name.match(/\.[a-z0-9]+$/i)?.[0] || '.mp4';
    const filename = asset.name.includes('.') ? asset.name : `${asset.name}${ext}`;
    const uploaded = await uploadProjectAsset(projectId, blob, {
      filename,
      name: asset.name,
      duration: asset.duration,
      width: asset.width,
      height: asset.height,
    });
    idMap[asset.id] = uploaded.id;
    if (asset.revokeOnClear) {
      try {
        URL.revokeObjectURL(asset.url);
      } catch {
        // ignore
      }
    }
    next.push({
      id: uploaded.id,
      name: uploaded.name,
      url: projectAssetUrl(projectId, uploaded.id),
      duration: uploaded.duration || asset.duration,
      width: uploaded.width || asset.width,
      height: uploaded.height || asset.height,
      kind: uploaded.kind === 'audio' ? 'audio' : 'video',
      revokeOnClear: false,
      ...(asset.templateSlot ? { templateSlot: asset.templateSlot } : {}),
    });
  }

  return { assets: next, idMap };
}
