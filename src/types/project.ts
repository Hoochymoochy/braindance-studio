import type { CaptionClip, TimelineClip } from '@/lib/editor';

export type ProjectAssetMeta = {
  id: string;
  name: string;
  kind: 'video' | 'audio';
  filename: string;
  duration: number;
  width: number;
  height: number;
  source?: string;
  source_clip_id?: string | null;
  /** Template slot — Dynamic stand-in swapped for the Discover moment on Process. */
  templateSlot?: 'dynamic_clip';
};

export type ProjectTimeline = {
  laneCount: number;
  audioLaneCount: number;
  clips: TimelineClip[];
  captions: CaptionClip[];
  hookFont?: string | null;
  hookStyle?: string | null;
  hookFontSize?: number | null;
  hookTextY?: number | null;
};

export type EditorProject = {
  id: string;
  name: string;
  description: string;
  source_clip_id?: string | null;
  owner_id?: string | null;
  created_at?: string;
  updated_at?: string;
  assets: ProjectAssetMeta[];
  timeline: ProjectTimeline;
};

export type EditorProjectSummary = {
  id: string;
  name: string;
  description: string;
  source_clip_id?: string | null;
  owner_id?: string | null;
  created_at?: string;
  updated_at?: string;
  asset_count: number;
};

export function projectAssetUrl(projectId: string, assetId: string): string {
  return `/api/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(assetId)}`;
}
