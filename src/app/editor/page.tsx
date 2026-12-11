'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Film,
  FolderOpen,
  FolderPlus,
  Pause,
  Play,
  Scissors,
  SkipBack,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Download,
  Upload,
  Plus,
  Minus,
  Type,
  X,
  Music,
  Volume2,
  VolumeX,
  Save,
  Pencil,
  Loader2,
  LayoutTemplate,
  Sparkles,
  Share2,
} from 'lucide-react';
import { PublishPanel } from '@/components/publish/PublishPanel';
import {
  pickRecorderMime,
  audioBufferToWavBlob,
  convertToMp3Blob,
  renderTimelineAudioBuffer,
  triggerBlobDownload,
} from '@/lib/editorAudio';
import {
  type CaptionClip,
  type MediaAsset,
  type TimelineClip,
  AUDIO_LANE_BASE,
  AUDIO_SECTION_HEADER_PX,
  CAPTION_LANE_HEIGHT_PX,
  LANE_GUTTER_PX,
  LANE_HEIGHT_PX,
  MAX_AUDIO_LANES,
  MAX_LANES,
  audioLaneIndex,
  captionAtTime,
  captionEnd,
  clamp,
  clipDuration,
  clipEnd,
  drawHookOverlay,
  DYNAMIC_CLIP_ASSET_ID,
  ensureDynamicClipPlaceholder,
  formatTimecode,
  buildTimelineTicks,
  formatRulerLabel,
  isAudioLane,
  isMediaFile,
  loadMediaMeta,
  loadVideoMetaFromUrl,
  pixelsPerSecond,
  resolveAudioPlayhead,
  resolvePlayhead,
  resolveVideoPlayhead,
  bumperCaptionsForTemplateExport,
  bumperClipsForTemplateExport,
  planBumperTemplateExport,
  isDynamicClipAsset,
  timelineDuration,
  timelineTickStep,
  toAudioLane,
  uid,
} from '@/lib/editor';
import {
  clipInlineUrl,
  takeEditorImports,
  type PendingEditorImport,
} from '@/lib/editorImport';
import {
  createProject,
  deleteProject,
  deleteProjectAsset,
  getProject,
  listProjects,
  mediaAssetsFromProject,
  persistBlobAssets,
  updateProject,
  uploadProjectAsset,
  projectAssetUrl,
} from '@/lib/projects';
import { buildWorkspacePath, resolveOpenProjectId } from '@/lib/editorRoutes';
import { authHeaders } from '@/lib/authHeaders';
import type { EditorProjectSummary } from '@/types/project';
import {
  DEFAULT_OVERLAY_FONT,
  DEFAULT_OVERLAY_FONT_SIZE,
  DEFAULT_OVERLAY_STYLE,
  DEFAULT_OVERLAY_TEXT_Y,
  OVERLAY_FONTS,
  OVERLAY_STYLES,
  persistOverlayTypography,
  readStoredOverlayFont,
  readStoredOverlayFontSize,
  readStoredOverlayStyle,
  readStoredOverlayTextY,
} from '@/lib/config';

const DEFAULT_HOOK = 'THIS DROP HITS DIFFERENT';

export default function EditorPage() {
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [clips, setClips] = useState<TimelineClip[]>([]);
  const [laneCount, setLaneCount] = useState(2);
  const [audioLaneCount, setAudioLaneCount] = useState(1);
  const [activeLane, setActiveLane] = useState(0);
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([]);
  const selectedClipId = selectedClipIds[selectedClipIds.length - 1] ?? null;
  const selectedClipIdsRef = useRef(selectedClipIds);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const playOriginRef = useRef(0);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportingMp3, setExportingMp3] = useState(false);
  const [showPublishPanel, setShowPublishPanel] = useState(false);
  const [extractingAssetId, setExtractingAssetId] = useState<string | null>(null);
  const [mediaSidebarOpen, setMediaSidebarOpen] = useState(true);
  const [mutedLanes, setMutedLanes] = useState<Set<number>>(() => new Set());
  const mutedLanesRef = useRef(mutedLanes);

  const [captions, setCaptions] = useState<CaptionClip[]>([]);
  const [selectedCaptionId, setSelectedCaptionId] = useState<string | null>(null);
  const [showCaptionPanel, setShowCaptionPanel] = useState(false);
  const [hookFont, setHookFont] = useState(DEFAULT_OVERLAY_FONT);
  const [hookStyle, setHookStyle] = useState(DEFAULT_OVERLAY_STYLE);
  const [hookFontSize, setHookFontSize] = useState(DEFAULT_OVERLAY_FONT_SIZE);
  const [hookTextY, setHookTextY] = useState(DEFAULT_OVERLAY_TEXT_Y);
  const [hookReady, setHookReady] = useState(false);
  const hookPad = Math.max(8, Math.round(40 - hookFontSize * 0.7));

  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState('Untitled project');
  const [projectDescription, setProjectDescription] = useState('');
  const [projectList, setProjectList] = useState<EditorProjectSummary[]>([]);
  const [showProjectsPanel, setShowProjectsPanel] = useState(false);
  const [showDescriptionPanel, setShowDescriptionPanel] = useState(false);
  const [projectBusy, setProjectBusy] = useState(false);
  const [projectStatus, setProjectStatus] = useState<string | null>(null);
  const [templateMode, setTemplateMode] = useState(false);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [aiCaptionOn, setAiCaptionOn] = useState(false);
  const [captionPrompt, setCaptionPrompt] = useState('');
  const [savingCaptionPrompt, setSavingCaptionPrompt] = useState(false);
  /** Full-screen gate until template meta + timeline + caption prompt are in. */
  const [templateLoading, setTemplateLoading] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return (
        (new URLSearchParams(window.location.search).get('mode') || '').toLowerCase() ===
        'template'
      );
    } catch {
      return false;
    }
  });
  const [templateLoadStatus, setTemplateLoadStatus] = useState<string | null>(
    'Loading template…'
  );
  const projectIdRef = useRef<string | null>(null);
  const templateIdRef = useRef<string | null>(null);
  const captionPromptRef = useRef('');
  const projectHydratedRef = useRef(false);
  const templateBootRef = useRef(false);

  useEffect(() => {
    templateIdRef.current = templateId;
  }, [templateId]);

  useEffect(() => {
    captionPromptRef.current = captionPrompt;
  }, [captionPrompt]);

  const loadTemplateCaptionPrompt = useCallback(async (tid: string) => {
    try {
      const res = await fetch(`/api/templates/${encodeURIComponent(tid)}`, {
        cache: 'no-store',
        headers: await authHeaders(),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) return false;
      const prompt = String(data.template?.caption_prompt || '').trim();
      setCaptionPrompt(prompt);
      captionPromptRef.current = prompt;
      setAiCaptionOn(Boolean(prompt));
      return true;
    } catch {
      // keep local defaults
      return false;
    }
  }, []);

  const persistCaptionPrompt = useCallback(
    async (prompt: string, enabled: boolean) => {
      const tid = templateIdRef.current;
      if (!tid) return false;
      setSavingCaptionPrompt(true);
      try {
        const res = await fetch(`/api/templates/${encodeURIComponent(tid)}`, {
          method: 'PATCH',
          headers: await authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            caption_prompt: enabled ? prompt : '',
          }),
        });
        const data = await res.json();
        if (!res.ok || data.success === false) {
          throw new Error(
            data.error || data.detail || 'Failed to save AI caption prompt'
          );
        }
        const saved = String(data.template?.caption_prompt || '').trim();
        setCaptionPrompt(saved);
        captionPromptRef.current = saved;
        setAiCaptionOn(Boolean(saved) || enabled);
        return true;
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : String(err));
        return false;
      } finally {
        setSavingCaptionPrompt(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!templateMode || !templateId) return;
    void loadTemplateCaptionPrompt(templateId);
  }, [templateMode, templateId, loadTemplateCaptionPrompt]);

  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef<number | null>(null);
  const playheadRef = useRef(0);
  /** True while transport should be playing (survives async media load / outside-gesture effects). */
  const wantPlayingRef = useRef(false);
  const clipsRef = useRef(clips);
  const captionsRef = useRef(captions);
  const assetsRef = useRef(assets);
  const studioImportDoneRef = useRef(false);
  const draggingPlayheadRef = useRef(false);
  const [draggingPlayhead, setDraggingPlayhead] = useState(false);
  const [dropLane, setDropLane] = useState<number | null>(null);
  const audioLaneCountRef = useRef(audioLaneCount);
  const [draggingAsset, setDraggingAsset] = useState(false);
  const [draggingClipId, setDraggingClipId] = useState<string | null>(null);
  const clipDragRef = useRef<{
    clipId: string;
    offset: number;
    /** Selected clips' positions at drag start (for multi-move). */
    origins: Record<string, { start: number; lane: number }>;
    recordedHistory: boolean;
  } | null>(null);
  const pastRef = useRef<{ clips: TimelineClip[]; captions: CaptionClip[] }[]>(
    []
  );
  const futureRef = useRef<{ clips: TimelineClip[]; captions: CaptionClip[] }[]>(
    []
  );
  const applyingHistoryRef = useRef(false);
  const trimHistoryRecordedRef = useRef(false);
  const captionTrimHistoryRecordedRef = useRef(false);
  const captionDragRef = useRef<{
    captionId: string;
    offset: number;
    recordedHistory: boolean;
  } | null>(null);
  const [draggingCaptionId, setDraggingCaptionId] = useState<string | null>(null);
  const [trimmingClipId, setTrimmingClipId] = useState<string | null>(null);
  const [trimmingCaptionId, setTrimmingCaptionId] = useState<string | null>(null);
  const trimEdgeRef = useRef<{
    clipId: string;
    edge: 'left' | 'right';
    originX: number;
    start: number;
    inPoint: number;
    outPoint: number;
    assetDuration: number;
  } | null>(null);
  const captionTrimRef = useRef<{
    captionId: string;
    edge: 'left' | 'right';
    originX: number;
    start: number;
    duration: number;
  } | null>(null);
  const [trimmingEdge, setTrimmingEdge] = useState<'left' | 'right' | null>(null);

  useEffect(() => {
    clipsRef.current = clips;
  }, [clips]);
  useEffect(() => {
    captionsRef.current = captions;
  }, [captions]);

  useEffect(() => {
    projectIdRef.current = projectId;
  }, [projectId]);
  useEffect(() => {
    assetsRef.current = assets;
  }, [assets]);
  useEffect(() => {
    playheadRef.current = playhead;
  }, [playhead]);
  useEffect(() => {
    mutedLanesRef.current = mutedLanes;
  }, [mutedLanes]);
  useEffect(() => {
    audioLaneCountRef.current = audioLaneCount;
  }, [audioLaneCount]);
  useEffect(() => {
    selectedClipIdsRef.current = selectedClipIds;
  }, [selectedClipIds]);

  const takeSnapshot = useCallback(
    () => ({
      clips: clipsRef.current.map((c) => ({ ...c })),
      captions: captionsRef.current.map((c) => ({ ...c })),
    }),
    []
  );

  const recordHistory = useCallback(() => {
    if (applyingHistoryRef.current) return;
    pastRef.current.push(takeSnapshot());
    if (pastRef.current.length > 60) pastRef.current.shift();
    futureRef.current = [];
  }, [takeSnapshot]);

  const undo = useCallback(() => {
    if (pastRef.current.length === 0) return;
    futureRef.current.push(takeSnapshot());
    const prev = pastRef.current.pop();
    if (!prev) return;
    applyingHistoryRef.current = true;
    clipsRef.current = prev.clips;
    captionsRef.current = prev.captions;
    setClips(prev.clips);
    setCaptions(prev.captions);
    applyingHistoryRef.current = false;
  }, [takeSnapshot]);

  const redo = useCallback(() => {
    if (futureRef.current.length === 0) return;
    pastRef.current.push(takeSnapshot());
    const next = futureRef.current.pop();
    if (!next) return;
    applyingHistoryRef.current = true;
    clipsRef.current = next.clips;
    captionsRef.current = next.captions;
    setClips(next.clips);
    setCaptions(next.captions);
    applyingHistoryRef.current = false;
  }, [takeSnapshot]);

  useEffect(() => {
    setHookFont(readStoredOverlayFont());
    setHookStyle(readStoredOverlayStyle());
    setHookFontSize(readStoredOverlayFontSize());
    setHookTextY(readStoredOverlayTextY());
    setHookReady(true);
  }, []);

  useEffect(() => {
    if (!hookReady) return;
    persistOverlayTypography(hookFont, hookStyle, hookFontSize, hookTextY);
  }, [hookFont, hookStyle, hookFontSize, hookTextY, hookReady]);

  const ingestPending = useCallback(async (items: PendingEditorImport[], addToTimeline: boolean) => {
    if (items.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      const loaded: MediaAsset[] = [];
      const timelineAdds: TimelineClip[] = [];
      for (const item of items) {
        const meta = await loadVideoMetaFromUrl(item.url, item.name);
        const asset: MediaAsset = {
          id: uid('asset'),
          ...meta,
          revokeOnClear: item.revokeOnClear ?? meta.revokeOnClear,
        };
        loaded.push(asset);
        if (addToTimeline) {
          const dur = asset.duration || 1;
          const start =
            timelineAdds.length === 0
              ? 0
              : clipEnd(timelineAdds[timelineAdds.length - 1]);
          timelineAdds.push({
            id: uid('clip'),
            assetId: asset.id,
            inPoint: 0,
            outPoint: dur,
            lane: 0,
            start,
          });
        }
      }
      setAssets((prev) => [...prev, ...loaded]);
      if (timelineAdds.length > 0) {
        recordHistory();
        setLaneCount((n) => Math.max(n, 1));
        setClips((prev) => [...prev, ...timelineAdds]);
        setSelectedClipIds(timelineAdds.map((c) => c.id));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImporting(false);
    }
  }, [recordHistory]);

  const refreshProjectList = useCallback(async () => {
    try {
      const projects = await listProjects();
      setProjectList(projects);
    } catch {
      // Poster may be offline; keep existing list
    }
  }, []);

  /** Re-import a saved library bumper into an empty template project. */
  const restoreSavedTemplateBumper = useCallback(
    async (projectId: string, tid: string): Promise<boolean> => {
      try {
        const res = await fetch(
          `/api/templates/${encodeURIComponent(tid)}/intro`,
          { cache: 'no-store' }
        );
        if (!res.ok) return false;
        const blob = await res.blob();
        if (!blob || blob.size < 1000) return false;

        const uploaded = await uploadProjectAsset(projectId, blob, {
          filename: 'intro.mp4',
          name: 'Intro bumper',
        });
        const url = projectAssetUrl(projectId, uploaded.id);
        let duration = Number(uploaded.duration || 0);
        let width = Number(uploaded.width || 0);
        let height = Number(uploaded.height || 0);
        if (duration < 0.05) {
          try {
            const meta = await loadVideoMetaFromUrl(url, 'Intro bumper');
            duration = meta.duration || duration;
            width = meta.width || width;
            height = meta.height || height;
          } catch {
            // keep uploaded metadata
          }
        }
        const bumper: MediaAsset = {
          id: uploaded.id,
          name: uploaded.name || 'Intro bumper',
          url,
          duration: Math.max(0.1, duration || 1),
          width,
          height,
          kind: 'video',
          revokeOnClear: false,
        };
        const media = await ensureDynamicClipPlaceholder([bumper]);
        const dynamic = media.find(
          (a) =>
            a.id === DYNAMIC_CLIP_ASSET_ID || a.templateSlot === 'dynamic_clip'
        );
        const bumperDur = Math.max(0.1, bumper.duration || 1);
        const dynDur = Math.max(0.5, dynamic?.duration || 30);
        setAssets(media);
        setClips([
          {
            id: uid('clip'),
            assetId: bumper.id,
            inPoint: 0,
            outPoint: bumperDur,
            lane: 0,
            start: 0,
          },
          ...(dynamic
            ? [
                {
                  id: uid('clip'),
                  assetId: dynamic.id,
                  inPoint: 0,
                  outPoint: dynDur,
                  lane: 0,
                  start: bumperDur,
                },
              ]
            : []),
        ]);
        setProjectStatus(
          'Restored saved intro bumper — Dynamic clip is after it on the timeline'
        );
        return true;
      } catch (err) {
        console.warn('Failed to restore template bumper', err);
        return false;
      }
    },
    []
  );

  const hydrateProject = useCallback(
    async (id: string): Promise<boolean> => {
      setProjectBusy(true);
      setError(null);
      setProjectStatus('Loading project…');
      try {
        const project = await getProject(id);
        let media = mediaAssetsFromProject(project);

        // Remap only Dynamic VIDEO ids to the stable placeholder id.
        // Never remap Dynamic_clip.mp3 — that would steal the A-lane clip onto the MP4.
        const dynamicIdRemap: Record<string, string> = {};
        for (const raw of project.assets || []) {
          if (raw.kind === 'audio') continue;
          const isDynamic =
            raw.id === DYNAMIC_CLIP_ASSET_ID ||
            /dynamic clip/i.test(raw.name || '');
          if (isDynamic && raw.id !== DYNAMIC_CLIP_ASSET_ID) {
            dynamicIdRemap[raw.id] = DYNAMIC_CLIP_ASSET_ID;
          }
        }

        // Probe durations for assets that were copied without metadata
        const probed: MediaAsset[] = [];
        for (const asset of media) {
          if (asset.duration > 0.05) {
            probed.push(asset);
            continue;
          }
          try {
            const meta = await loadVideoMetaFromUrl(asset.url, asset.name);
            probed.push({
              ...asset,
              duration: meta.duration || asset.duration,
              width: meta.width || asset.width,
              height: meta.height || asset.height,
              kind: meta.kind || asset.kind,
              revokeOnClear: false,
            });
          } catch {
            probed.push(asset);
          }
        }
        media = probed;

        const params = new URLSearchParams(window.location.search);
        const asTemplate =
          (params.get('mode') || '').toLowerCase() === 'template' || templateMode;
        if (asTemplate) {
          setTemplateMode(true);
          try {
            media = await ensureDynamicClipPlaceholder(media);
          } catch (err: unknown) {
            console.warn('Dynamic clip placeholder failed to load', err);
          }
        }

        const tl = project.timeline || {
          laneCount: 2,
          audioLaneCount: 1,
          clips: [],
          captions: [],
        };
        let nextClips = Array.isArray(tl.clips)
          ? tl.clips.map((c) => ({
              ...c,
              assetId: dynamicIdRemap[c.assetId] || c.assetId,
            }))
          : [];
        const nextCaptions = Array.isArray(tl.captions)
          ? tl.captions.map((c) => ({ ...c }))
          : [];

        // Fresh project from Studio: place first video on the timeline
        if (nextClips.length === 0 && media.length > 0) {
          const first = media[0];
          const dur = first.duration || 1;
          nextClips = [
            {
              id: uid('clip'),
              assetId: first.id,
              inPoint: 0,
              outPoint: dur,
              lane: first.kind === 'audio' ? toAudioLane(0) : 0,
              start: 0,
            },
          ];
        } else {
          // Clamp outPoints to known durations
          const durById = new Map(media.map((a) => [a.id, a.duration]));
          nextClips = nextClips.map((c) => {
            const maxDur = durById.get(c.assetId);
            if (!maxDur || maxDur <= 0) return c;
            const outPoint = Math.min(c.outPoint, maxDur);
            const inPoint = Math.min(c.inPoint, Math.max(0, outPoint - 0.05));
            return { ...c, inPoint, outPoint };
          });
        }

        setProjectId(project.id);
        setProjectName(project.name || 'Untitled project');
        setProjectDescription(project.description || '');
        setAssets(media);
        setClips(nextClips);
        setCaptions(nextCaptions);
        setLaneCount(Math.max(1, Number(tl.laneCount) || 2));
        setAudioLaneCount(Math.max(1, Number(tl.audioLaneCount) || 1));
        setSelectedClipIds([]);
        setSelectedCaptionId(null);
        setPlayhead(0);
        setPlaying(false);
        pastRef.current = [];
        futureRef.current = [];

        if (tl.hookFont) setHookFont(String(tl.hookFont));
        if (tl.hookStyle) setHookStyle(String(tl.hookStyle));
        if (tl.hookFontSize != null) setHookFontSize(Number(tl.hookFontSize));
        if (tl.hookTextY != null) setHookTextY(Number(tl.hookTextY));

        setProjectStatus(
          asTemplate
            ? `Template ready — Dynamic clip placeholder is in Media`
            : `Loaded “${project.name || 'project'}”`
        );
        const tid = templateIdRef.current || params.get('templateId');
        if (asTemplate && tid) {
          setTemplateId(tid);
        }
        window.history.replaceState(
          {},
          '',
          buildWorkspacePath({
            projectId: project.id,
            templateMode: asTemplate,
            templateId: asTemplate ? tid : null,
          })
        );
        // Empty healed project after a wipe — pull the saved library bumper back in.
        if (asTemplate && tid) {
          const hasRealVideo = media.some(
            (a) =>
              a.kind === 'video' &&
              a.id !== DYNAMIC_CLIP_ASSET_ID &&
              a.templateSlot !== 'dynamic_clip'
          );
          if (!hasRealVideo) {
            await restoreSavedTemplateBumper(project.id, tid);
          }
        }
        await refreshProjectList();
        return true;
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load project');
        setProjectStatus(null);
        return false;
      } finally {
        setProjectBusy(false);
      }
    },
    [refreshProjectList, restoreSavedTemplateBumper, templateMode]
  );

  // Keep the Dynamic clip stand-in in Media (+ timeline if empty) in template mode.
  useEffect(() => {
    if (!templateMode) return;
    let cancelled = false;
    void (async () => {
      try {
        const next = await ensureDynamicClipPlaceholder(assetsRef.current);
        if (cancelled) return;
        const placeholder = next.find(
          (a) =>
            a.kind === 'video' &&
            (a.id === DYNAMIC_CLIP_ASSET_ID || a.templateSlot === 'dynamic_clip')
        );
        const assetsChanged =
          next.length !== assetsRef.current.length ||
          !next.every(
            (a, i) =>
              a.id === assetsRef.current[i]?.id &&
              a.templateSlot === assetsRef.current[i]?.templateSlot &&
              a.kind === assetsRef.current[i]?.kind
          );
        if (assetsChanged) {
          setAssets(next);
        }
        // Auto-drop onto V0 when the timeline is empty so Save template isn't blocked.
        if (placeholder && clipsRef.current.length === 0) {
          const dur = Math.max(0.5, placeholder.duration || 30);
          setClips([
            {
              id: uid('clip'),
              assetId: placeholder.id,
              inPoint: 0,
              outPoint: dur,
              lane: 0,
              start: 0,
            },
          ]);
          setProjectStatus(
            'Dynamic clip is on the timeline — add Caption/hook (bumper optional), then Save template'
          );
        } else if (assetsChanged && placeholder) {
          // Timeline may still reference Dynamic video even if Media only had the MP3.
          const hasDynamicVideoClip = clipsRef.current.some(
            (c) => c.assetId === DYNAMIC_CLIP_ASSET_ID || c.assetId === placeholder.id
          );
          setProjectStatus(
            hasDynamicVideoClip
              ? 'Dynamic clip MP4 restored in Media — keep Dynamic MP3 on A for preview'
              : 'Dynamic clip MP4 is in Media — drag it to a V lane (MP3 stays on Audio)'
          );
        }
      } catch (err: unknown) {
        console.warn('Dynamic clip placeholder failed to load', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [templateMode, projectId]);

  const saveCurrentProject = useCallback(async () => {
    setProjectBusy(true);
    setError(null);
    setProjectStatus('Saving…');
    try {
      let id = projectIdRef.current;
      if (!id) {
        const created = await createProject({
          name: projectName.trim() || 'Untitled project',
          description: projectDescription,
        });
        id = created.id;
        setProjectId(id);
      }

      const { assets: persisted, idMap } = await persistBlobAssets(
        id,
        assetsRef.current
      );
      const remap = (assetId: string) => idMap[assetId] || assetId;
      const remappedClips = clipsRef.current.map((c) => ({
        ...c,
        assetId: remap(c.assetId),
      }));

      setAssets(persisted);
      setClips(remappedClips);
      assetsRef.current = persisted;
      clipsRef.current = remappedClips;

      const saved = await updateProject(id, {
        name: projectName.trim() || 'Untitled project',
        description: projectDescription,
        timeline: {
          laneCount,
          audioLaneCount,
          clips: remappedClips,
          captions: captionsRef.current,
          hookFont,
          hookStyle,
          hookFontSize,
          hookTextY,
        },
        assets: persisted.map((a) => ({
          id: a.id,
          name: a.name,
          kind: a.kind,
          filename: '',
          duration: a.duration,
          width: a.width,
          height: a.height,
          ...(a.templateSlot ? { templateSlot: a.templateSlot } : {}),
        })),
      });

      setProjectName(saved.name);
      setProjectDescription(saved.description || '');
      setProjectStatus('Saved');
      window.history.replaceState(
        {},
        '',
        buildWorkspacePath({
          projectId: id,
          templateMode,
          templateId: templateMode ? templateId : null,
        })
      );
      await refreshProjectList();
      return id;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save project');
      setProjectStatus(null);
      return null;
    } finally {
      setProjectBusy(false);
    }
  }, [
    projectName,
    projectDescription,
    laneCount,
    audioLaneCount,
    hookFont,
    hookStyle,
    hookFontSize,
    hookTextY,
    refreshProjectList,
    templateMode,
    templateId,
  ]);

  const startNewProject = useCallback(async (opts?: {
    name?: string;
    description?: string;
    templateMode?: boolean;
  }) => {
    setProjectBusy(true);
    setError(null);
    try {
      const asTemplate = Boolean(opts?.templateMode);
      const created = await createProject({
        name:
          (opts?.name || '').trim() ||
          (asTemplate ? 'Untitled template' : 'Untitled project'),
        description:
          opts?.description ||
          (asTemplate
            ? 'Template: bumper + Dynamic on timeline. Strip Dynamic → MP3 for preview; Save still bakes bumper only.'
            : ''),
      });
      setAssets((prev) => {
        prev.forEach((a) => {
          if (a.revokeOnClear) {
            try {
              URL.revokeObjectURL(a.url);
            } catch {
              // ignore
            }
          }
        });
        return [];
      });
      setClips([]);
      setCaptions([]);
      setSelectedClipIds([]);
      setSelectedCaptionId(null);
      setPlayhead(0);
      setPlaying(false);
      pastRef.current = [];
      futureRef.current = [];
      setProjectId(created.id);
      projectIdRef.current = created.id;
      setProjectName(created.name);
      setProjectDescription(created.description || opts?.description || '');
      setTemplateMode(asTemplate);
      if (asTemplate) {
        const tid = templateIdRef.current;
        let restored = false;
        if (tid) {
          restored = await restoreSavedTemplateBumper(created.id, tid);
        }
        if (!restored) {
          try {
            const withPlaceholder = await ensureDynamicClipPlaceholder([]);
            setAssets(withPlaceholder);
            setProjectStatus(
              'Template ready — Dynamic clip placeholder is in Media'
            );
          } catch (err: unknown) {
            setProjectStatus('Template editor ready — import your intro video');
            console.warn('Dynamic clip placeholder failed to load', err);
          }
        }
      } else {
        setProjectStatus('New project folder created');
      }
      const tid = templateIdRef.current;
      window.history.replaceState(
        {},
        '',
        buildWorkspacePath({
          projectId: created.id,
          templateMode: asTemplate,
          templateId: asTemplate ? tid : null,
        })
      );
      await refreshProjectList();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setProjectBusy(false);
    }
  }, [refreshProjectList, restoreSavedTemplateBumper]);

  const removeProject = useCallback(
    async (id: string) => {
      if (!window.confirm('Delete this project folder and its media?')) return;
      setProjectBusy(true);
      try {
        await deleteProject(id);
        if (projectIdRef.current === id) {
          setProjectId(null);
          setProjectName('Untitled project');
          setProjectDescription('');
          setAssets([]);
          setClips([]);
          setCaptions([]);
          window.history.replaceState({}, '', '/projects');
        }
        setProjectStatus('Project deleted');
        await refreshProjectList();
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to delete project');
      } finally {
        setProjectBusy(false);
      }
    },
    [refreshProjectList]
  );

  // Auto-import clips / open project from URL
  useEffect(() => {
    if (studioImportDoneRef.current) return;
    studioImportDoneRef.current = true;

    const pending = takeEditorImports();
    const params = new URLSearchParams(window.location.search);
    const openProjectId = resolveOpenProjectId();
    const clipId = params.get('clipId');
    const nameParam = params.get('name');
    const mode = (params.get('mode') || '').toLowerCase();
    const asTemplate = mode === 'template';
    const urlTemplateId = (params.get('templateId') || '').trim() || null;
    setTemplateMode(asTemplate);
    if (urlTemplateId) {
      setTemplateId(urlTemplateId);
      templateIdRef.current = urlTemplateId;
    }

    if (asTemplate && !openProjectId && !templateBootRef.current) {
      templateBootRef.current = true;
      projectHydratedRef.current = true;
      setTemplateLoading(true);
      setTemplateLoadStatus('Loading template…');
      void (async () => {
        let templateName = '';
        let allowFreshProject = true;
        // Reopen this template's bound project when possible; heal if it was deleted.
        try {
          if (urlTemplateId) {
            setTemplateLoadStatus('Fetching template…');
            const res = await fetch(
              `/api/templates/${encodeURIComponent(urlTemplateId)}`,
              { cache: 'no-store', headers: await authHeaders() }
            );
            const data = await res.json();
            if (!res.ok || data.success === false) {
              throw new Error(
                data.detail || data.error || 'Failed to load template'
              );
            }
            const boundId = String(data.template?.project_id || '').trim();
            templateName = String(data.template?.name || '').trim();
            // Caption prompt can come from this same payload — apply early.
            const prompt = String(data.template?.caption_prompt || '').trim();
            setCaptionPrompt(prompt);
            captionPromptRef.current = prompt;
            setAiCaptionOn(Boolean(prompt));
            if (boundId) {
              setTemplateLoadStatus('Loading timeline…');
              const ok = await hydrateProject(boundId);
              if (ok) {
                // Prefer the template library name over a stale project folder name.
                if (templateName) setProjectName(templateName);
                setTemplateLoadStatus('Finishing template…');
                await loadTemplateCaptionPrompt(urlTemplateId);
                return;
              }
              // Stale project id (e.g. after a clean-slate wipe) — clear and recreate.
              setError(null);
              setTemplateLoadStatus('Creating fresh template project…');
              setProjectStatus(
                templateName
                  ? `“${templateName}” project was deleted — creating a fresh one…`
                  : 'Bound project was deleted — creating a fresh template project…'
              );
              await fetch(`/api/templates/${encodeURIComponent(urlTemplateId)}`, {
                method: 'PATCH',
                headers: await authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ project_id: null }),
              }).catch(() => undefined);
            }
          } else {
            setTemplateLoadStatus('Fetching templates…');
            const res = await fetch('/api/templates', {
              cache: 'no-store',
              headers: await authHeaders(),
            });
            const data = await res.json();
            if (!res.ok || data.success === false) {
              throw new Error(
                data.detail || data.error || 'Failed to load templates'
              );
            }
            const boundId = String(data.editor_project_id || '').trim();
            const first = data.templates?.[0];
            const firstId = String(first?.id || '').trim();
            templateName = String(first?.name || '').trim();
            if (firstId) {
              setTemplateId(firstId);
              templateIdRef.current = firstId;
            }
            if (boundId) {
              setTemplateLoadStatus('Loading timeline…');
              const ok = await hydrateProject(boundId);
              if (ok) {
                if (templateName) setProjectName(templateName);
                if (firstId) {
                  setTemplateLoadStatus('Loading caption settings…');
                  await loadTemplateCaptionPrompt(firstId);
                }
                return;
              }
              setError(null);
            }
          }
        } catch (err: unknown) {
          allowFreshProject = false;
          setError(err instanceof Error ? err.message : String(err));
          setProjectStatus(null);
          return;
        }
        if (!allowFreshProject) return;
        setTemplateLoadStatus('Creating template project…');
        await startNewProject({
          templateMode: true,
          name: templateName || undefined,
        });
        // Bind the new folder back to this template so Discover Process can find it.
        const newId = projectIdRef.current;
        const tid = templateIdRef.current || urlTemplateId;
        if (newId && tid) {
          setTemplateLoadStatus('Binding template…');
          await fetch(`/api/templates/${encodeURIComponent(tid)}`, {
            method: 'PATCH',
            headers: await authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              project_id: newId,
              ...(templateName ? { name: templateName } : {}),
            }),
          }).catch(() => undefined);
          setTemplateLoadStatus('Loading caption settings…');
          await loadTemplateCaptionPrompt(tid);
        }
      })().finally(() => {
        setTemplateLoading(false);
        setTemplateLoadStatus(null);
      });
      return;
    }

    if (openProjectId) {
      projectHydratedRef.current = true;
      if (asTemplate) {
        setTemplateLoading(true);
        setTemplateLoadStatus('Loading template…');
      }
      void (async () => {
        try {
          let templateName = '';
          if (urlTemplateId) {
            try {
              setTemplateLoadStatus('Fetching template…');
              const res = await fetch(
                `/api/templates/${encodeURIComponent(urlTemplateId)}`,
                { cache: 'no-store', headers: await authHeaders() }
              );
              const data = await res.json();
              if (res.ok && data.success !== false) {
                templateName = String(data.template?.name || '').trim();
                const prompt = String(data.template?.caption_prompt || '').trim();
                setCaptionPrompt(prompt);
                captionPromptRef.current = prompt;
                setAiCaptionOn(Boolean(prompt));
              }
            } catch {
              // ignore
            }
          }
          setTemplateLoadStatus('Loading timeline…');
          const ok = await hydrateProject(openProjectId);
          if (ok) {
            if (
              ((params.get('mode') || '').toLowerCase() === 'template' ||
                Boolean(urlTemplateId)) &&
              templateName
            ) {
              setProjectName(templateName);
            }
            if (asTemplate && urlTemplateId) {
              setTemplateLoadStatus('Loading caption settings…');
              await loadTemplateCaptionPrompt(urlTemplateId);
            }
            return;
          }
          const asTpl =
            (params.get('mode') || '').toLowerCase() === 'template' ||
            Boolean(urlTemplateId);
          if (!asTpl) return;
          setError(null);
          setTemplateMode(true);
          setTemplateLoadStatus('Creating fresh template project…');
          if (urlTemplateId) {
            setTemplateId(urlTemplateId);
            templateIdRef.current = urlTemplateId;
            await fetch(`/api/templates/${encodeURIComponent(urlTemplateId)}`, {
              method: 'PATCH',
              headers: await authHeaders({ 'Content-Type': 'application/json' }),
              body: JSON.stringify({ project_id: null }),
            }).catch(() => undefined);
          }
          await startNewProject({
            templateMode: true,
            name: templateName || undefined,
          });
          const newId = projectIdRef.current;
          const tid = templateIdRef.current || urlTemplateId;
          if (newId && tid) {
            await fetch(`/api/templates/${encodeURIComponent(tid)}`, {
              method: 'PATCH',
              headers: await authHeaders({ 'Content-Type': 'application/json' }),
              body: JSON.stringify({
                project_id: newId,
                ...(templateName ? { name: templateName } : {}),
              }),
            }).catch(() => undefined);
            await loadTemplateCaptionPrompt(tid);
          }
        } finally {
          if (asTemplate) {
            setTemplateLoading(false);
            setTemplateLoadStatus(null);
          }
        }
      })();
      return;
    }

    // Not opening a template — clear any URL-init loading gate.
    if (!asTemplate) {
      setTemplateLoading(false);
      setTemplateLoadStatus(null);
    }

    const items = [...pending];
    if (clipId) {
      const url = clipInlineUrl(clipId);
      if (!items.some((i) => i.url === url || i.url.includes(clipId))) {
        items.push({
          url,
          name: nameParam || `clip-${clipId}.mp4`,
        });
      }
    }

    void refreshProjectList();

    // Solo editor: blank timeline at /editor with no project bound yet.
    if (items.length === 0) {
      if (window.location.pathname.startsWith('/editor')) {
        projectHydratedRef.current = true;
      }
      return;
    }

    void ingestPending(items, true).then(() => {
      if (window.location.search || window.location.pathname.startsWith('/editor')) {
        window.history.replaceState({}, '', buildWorkspacePath({}));
      }
    });
  }, [
    ingestPending,
    hydrateProject,
    loadTemplateCaptionPrompt,
    refreshProjectList,
    startNewProject,
  ]);

  const totalDuration = useMemo(() => timelineDuration(clips), [clips]);
  const selectedClip = clips.find((c) => c.id === selectedClipId) ?? null;
  const selectedCaption =
    captions.find((c) => c.id === selectedCaptionId) ?? null;
  const activeCaption = captionAtTime(captions, playhead);

  const assetMap = useMemo(() => {
    const m = new Map<string, MediaAsset>();
    assets.forEach((a) => m.set(a.id, a));
    return m;
  }, [assets]);

  const activeVideoHit = resolveVideoPlayhead(clips, playhead);
  const activeAudioHit = resolveAudioPlayhead(clips, playhead);
  const activeAsset = activeVideoHit
    ? assetMap.get(activeVideoHit.clip.assetId) ?? null
    : null;
  const activeAudioAsset = activeAudioHit
    ? assetMap.get(activeAudioHit.clip.assetId) ?? null
    : null;
  const audioFromAudioLane =
    !!activeAudioHit && isAudioLane(activeAudioHit.clip.lane);

  const syncMediaToPlayhead = useCallback((time: number) => {
    const video = videoRef.current;
    const audio = audioRef.current;
    const clipsNow = clipsRef.current;
    const videoHit = resolveVideoPlayhead(clipsNow, time);
    const audioHit = resolveAudioPlayhead(clipsNow, time);
    const muted = mutedLanesRef.current;
    const shouldPlay = wantPlayingRef.current;

    // --- Picture (video lanes only) ---
    if (video) {
      if (!videoHit) {
        video.pause();
        video.removeAttribute('src');
        delete video.dataset.assetId;
      } else {
        const vAsset = assetsRef.current.find((a) => a.id === videoHit.clip.assetId);
        if (vAsset) {
          const needsSrc = video.dataset.assetId !== vAsset.id;
          if (needsSrc) {
            video.src = vAsset.url;
            video.dataset.assetId = vAsset.id;
            video.load();
          }
          const seekV = () => {
            if (Math.abs(video.currentTime - videoHit.localTime) > 0.08) {
              video.currentTime = videoHit.localTime;
            }
          };
          if (needsSrc) {
            video.onloadeddata = () => {
              seekV();
              if (wantPlayingRef.current) void video.play().catch(() => undefined);
            };
          } else {
            seekV();
          }
        }
      }
    }

    // --- Sound: Audio section wins; otherwise video lane audio ---
    const useDedicatedAudio = !!(audioHit && isAudioLane(audioHit.clip.lane));
    const audioMuted = audioHit ? muted.has(audioHit.clip.lane) : true;

    if (video) {
      // Mute embedded video audio whenever an Audio-lane clip is driving sound
      // (or when that video lane itself is muted / no audio hit).
      // A-lane MP3 must be the only audible source — never let MP4 bleed through.
      if (useDedicatedAudio) {
        video.muted = true;
        video.defaultMuted = true;
      } else if (audioHit && !isAudioLane(audioHit.clip.lane)) {
        video.muted = muted.has(audioHit.clip.lane);
        video.defaultMuted = video.muted;
      } else {
        video.muted = true;
        video.defaultMuted = true;
      }
      video.volume = 1;
    }

    if (audio) {
      if (!useDedicatedAudio || !audioHit || audioMuted) {
        audio.pause();
        audio.muted = true;
        if (!useDedicatedAudio) {
          audio.removeAttribute('src');
          delete audio.dataset.assetId;
        }
      } else {
        const aAsset = assetsRef.current.find((a) => a.id === audioHit.clip.assetId);
        if (aAsset) {
          const needsSrc = audio.dataset.assetId !== aAsset.id || !audio.src;
          if (needsSrc) {
            audio.src = aAsset.url;
            audio.dataset.assetId = aAsset.id;
            audio.load();
          }
          audio.muted = false;
          audio.volume = 1;
          const seekA = () => {
            if (Math.abs(audio.currentTime - audioHit.localTime) > 0.08) {
              audio.currentTime = audioHit.localTime;
            }
          };
          const playA = () => {
            if (!wantPlayingRef.current) return;
            void audio.play().catch(() => undefined);
          };
          if (needsSrc) {
            audio.onloadeddata = () => {
              seekA();
              playA();
            };
            audio.oncanplay = () => {
              playA();
            };
          } else {
            seekA();
            if (shouldPlay) playA();
          }
        }
      }
    }
  }, []);

  // Playback clock
  useEffect(() => {
    if (!playing) {
      wantPlayingRef.current = false;
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      lastTickRef.current = null;
      videoRef.current?.pause();
      audioRef.current?.pause();
      return;
    }

    wantPlayingRef.current = true;

    const tick = (now: number) => {
      if (lastTickRef.current == null) lastTickRef.current = now;
      const dt = (now - lastTickRef.current) / 1000;
      lastTickRef.current = now;

      let next = playheadRef.current + dt;
      const total = timelineDuration(clipsRef.current);
      if (next >= total) {
        next = total;
        wantPlayingRef.current = false;
        setPlayhead(next);
        setPlaying(false);
        return;
      }

      const prevV = resolveVideoPlayhead(clipsRef.current, playheadRef.current);
      const nextV = resolveVideoPlayhead(clipsRef.current, next);
      const prevA = resolveAudioPlayhead(clipsRef.current, playheadRef.current);
      const nextA = resolveAudioPlayhead(clipsRef.current, next);
      setPlayhead(next);

      if (
        prevV?.clip.id !== nextV?.clip.id ||
        prevV?.clip.assetId !== nextV?.clip.assetId ||
        prevA?.clip.id !== nextA?.clip.id ||
        prevA?.clip.assetId !== nextA?.clip.assetId
      ) {
        syncMediaToPlayhead(next);
      }

      // Keep A-lane audio alive if the element stalled after an async load.
      const audio = audioRef.current;
      if (
        audio &&
        wantPlayingRef.current &&
        audio.src &&
        audio.paused &&
        !audio.muted
      ) {
        void audio.play().catch(() => undefined);
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    syncMediaToPlayhead(playheadRef.current);
    void videoRef.current?.play().catch(() => undefined);
    void audioRef.current?.play().catch(() => undefined);
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      lastTickRef.current = null;
    };
  }, [playing, syncMediaToPlayhead]);

  // Scrub when paused
  useEffect(() => {
    if (playing) return;
    syncMediaToPlayhead(playhead);
  }, [playhead, playing, syncMediaToPlayhead, clips, assets]);

  // Apply mute immediately when lane mute toggles
  useEffect(() => {
    syncMediaToPlayhead(playheadRef.current);
  }, [mutedLanes, syncMediaToPlayhead]);

  // Keep audio files on the Audio section if they were dropped on a V lane earlier
  useEffect(() => {
    setClips((prev) => {
      let changed = false;
      const next = prev.map((c) => {
        const asset = assets.find((a) => a.id === c.assetId);
        if (asset?.kind === 'audio' && !isAudioLane(c.lane)) {
          changed = true;
          return { ...c, lane: toAudioLane(0) };
        }
        return c;
      });
      if (changed) setAudioLaneCount((n) => Math.max(n, 1));
      return changed ? next : prev;
    });
  }, [assets]);

  // When Dynamic MP3 is on an A lane, mute Dynamic VIDEO lanes so MP4 never
  // bleeds through — A-lane MP3 must be the only audible source.
  useEffect(() => {
    const hasDynamicMp3OnA = clips.some((c) => {
      if (!isAudioLane(c.lane)) return false;
      return isDynamicClipAsset(assets.find((a) => a.id === c.assetId));
    });
    if (!hasDynamicMp3OnA) return;
    const dynamicVideoLanes = clips
      .filter((c) => {
        if (isAudioLane(c.lane)) return false;
        return isDynamicClipAsset(assets.find((a) => a.id === c.assetId));
      })
      .map((c) => c.lane);
    if (dynamicVideoLanes.length === 0) return;
    setMutedLanes((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const lane of dynamicVideoLanes) {
        if (!next.has(lane)) {
          next.add(lane);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [clips, assets]);

  const toggleLaneMute = (lane: number) => {
    setMutedLanes((prev) => {
      const next = new Set(prev);
      if (next.has(lane)) next.delete(lane);
      else next.add(lane);
      return next;
    });
  };

  const importFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter(isMediaFile);
    if (list.length === 0) {
      setError('Drop or pick video or audio files (mp4, webm, mp3, wav, etc.).');
      return;
    }
    setImporting(true);
    setError(null);
    try {
      const loaded: MediaAsset[] = [];
      const openId = projectIdRef.current;
      for (const file of list) {
        const meta = await loadMediaMeta(file);
        if (openId) {
          const uploaded = await uploadProjectAsset(openId, file, {
            filename: file.name,
            name: file.name,
            duration: meta.duration,
            width: meta.width,
            height: meta.height,
          });
          if (meta.revokeOnClear && meta.url.startsWith('blob:')) {
            try {
              URL.revokeObjectURL(meta.url);
            } catch {
              // ignore
            }
          }
          loaded.push({
            id: uploaded.id,
            name: uploaded.name,
            url: projectAssetUrl(openId, uploaded.id),
            duration: uploaded.duration || meta.duration,
            width: uploaded.width || meta.width,
            height: uploaded.height || meta.height,
            kind: uploaded.kind === 'audio' ? 'audio' : meta.kind,
            revokeOnClear: false,
          });
        } else {
          loaded.push({ id: uid('asset'), ...meta });
        }
      }
      setAssets((prev) => [...prev, ...loaded]);

      // Template mode: drop imported bumper MP3 under the first bumper video.
      if (templateMode) {
        const audioImports = loaded.filter(
          (a) => a.kind === 'audio' && !isDynamicClipAsset(a)
        );
        const allAssets = [...assetsRef.current, ...loaded];
        const bump = clipsRef.current
          .filter((c) => {
            if (isAudioLane(c.lane)) return false;
            const a = allAssets.find((x) => x.id === c.assetId);
            return a?.kind === 'video' && !isDynamicClipAsset(a);
          })
          .sort((a, b) => a.start - b.start)[0];
        if (audioImports.length > 0 && bump) {
          const audioAsset = audioImports[0];
          const bumpDur = Math.max(0.05, clipEnd(bump) - bump.start);
          const useDur = Math.min(
            bumpDur,
            Math.max(0.05, audioAsset.duration || bumpDur)
          );
          setAudioLaneCount((n) => Math.max(n, 1));
          const audioClip: TimelineClip = {
            id: uid('clip'),
            assetId: audioAsset.id,
            inPoint: 0,
            outPoint: useDur,
            lane: toAudioLane(0),
            start: bump.start,
          };
          recordHistory();
          setClips((prev) => [...prev, audioClip]);
          setSelectedClipIds([audioClip.id]);
          setActiveLane(audioClip.lane);
          setProjectStatus(
            `Bumper MP3 on A1 under your bumper (${formatTimecode(useDur)}) — Save template when ready`
          );
        } else if (openId) {
          setProjectStatus(`Added ${loaded.length} file(s) to project folder`);
        }
      } else if (openId) {
        setProjectStatus(`Added ${loaded.length} file(s) to project folder`);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const placeAssetOnTimeline = (
    asset: MediaAsset,
    lane: number,
    start: number
  ) => {
    const dur = asset.duration || 1;
    // Audio files always land on the Audio section; video stays on V lanes.
    let targetLane: number;
    if (asset.kind === 'audio') {
      targetLane = isAudioLane(lane)
        ? toAudioLane(clamp(audioLaneIndex(lane), 0, Math.max(audioLaneCount - 1, 0)))
        : toAudioLane(0);
      setAudioLaneCount((n) => Math.max(n, 1));
    } else {
      targetLane = isAudioLane(lane)
        ? clamp(activeLane < AUDIO_LANE_BASE ? activeLane : 0, 0, Math.max(laneCount - 1, 0))
        : clamp(lane, 0, Math.max(laneCount - 1, 0));
    }
    const clip: TimelineClip = {
      id: uid('clip'),
      assetId: asset.id,
      inPoint: 0,
      outPoint: dur,
      lane: targetLane,
      start: Math.max(0, start),
    };
    recordHistory();
    setClips((prev) => [...prev, clip]);
    setSelectedClipIds([clip.id]);
    setActiveLane(clip.lane);
  };

  const snapClipStart = useCallback(
    (clipId: string, proposedStart: number) => {
      const moving = clipsRef.current.find((c) => c.id === clipId);
      if (!moving) return Math.max(0, proposedStart);

      const pps = pixelsPerSecond(zoom);
      const threshold = Math.max(0.04, 14 / pps); // ~14px magnetic pull
      const dur = clipDuration(moving);
      const proposedEnd = proposedStart + dur;

      const targets: number[] = [0];
      for (const c of clipsRef.current) {
        if (c.id === clipId) continue;
        targets.push(c.start, clipEnd(c));
      }
      for (const c of captionsRef.current) {
        targets.push(c.start, captionEnd(c));
      }

      let bestStart = proposedStart;
      let bestDist = threshold;

      for (const t of targets) {
        const dStart = Math.abs(proposedStart - t);
        if (dStart <= bestDist) {
          bestDist = dStart;
          bestStart = t;
        }
        const dEnd = Math.abs(proposedEnd - t);
        if (dEnd <= bestDist) {
          bestDist = dEnd;
          bestStart = t - dur;
        }
      }

      return Math.max(0, bestStart);
    },
    [zoom]
  );

  const clampLaneForTrack = (lane: number, trackIsAudio: boolean) => {
    if (trackIsAudio) {
      const idx = isAudioLane(lane)
        ? audioLaneIndex(lane)
        : clamp(lane, 0, Math.max(audioLaneCount - 1, 0));
      return toAudioLane(clamp(idx, 0, Math.max(audioLaneCount - 1, 0)));
    }
    return clamp(
      isAudioLane(lane) ? 0 : lane,
      0,
      Math.max(laneCount - 1, 0)
    );
  };

  const moveClipGroupOnTimeline = (
    primaryId: string,
    lane: number,
    start: number,
    origins: Record<string, { start: number; lane: number }>
  ) => {
    const primaryOrigin = origins[primaryId];
    if (!primaryOrigin) return;
    const trackIsAudio = isAudioLane(primaryOrigin.lane);
    // Keep the group on its original track (V vs A) — no cross-section drags.
    const nextLane = clampLaneForTrack(lane, trackIsAudio);
    const nextStart = Math.max(0, start);
    const deltaStart = nextStart - primaryOrigin.start;
    const primaryNextIdx = trackIsAudio
      ? audioLaneIndex(nextLane)
      : nextLane;
    const primaryOriginIdx = trackIsAudio
      ? audioLaneIndex(primaryOrigin.lane)
      : primaryOrigin.lane;
    const deltaLane = primaryNextIdx - primaryOriginIdx;
    const ids = Object.keys(origins);

    setClips((prev) => {
      let changed = false;
      const next = prev.map((c) => {
        const origin = origins[c.id];
        if (!origin) return c;
        const originIdx = trackIsAudio
          ? audioLaneIndex(origin.lane)
          : origin.lane;
        const laneN = clampLaneForTrack(
          trackIsAudio ? toAudioLane(originIdx + deltaLane) : originIdx + deltaLane,
          trackIsAudio
        );
        const startN = Math.max(0, origin.start + deltaStart);
        if (c.lane === laneN && Math.abs(c.start - startN) < 0.001) return c;
        changed = true;
        return { ...c, lane: laneN, start: startN };
      });
      return changed ? next : prev;
    });
    setSelectedClipIds(ids);
    setActiveLane(nextLane);
  };

  const onLaneDragOver = (e: React.DragEvent, lane: number) => {
    const types = Array.from(e.dataTransfer.types);
    const isOurs =
      types.includes('application/x-dj-asset') ||
      types.includes('text/plain');
    if (!isOurs) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    setDropLane(lane);
  };

  const onLaneDrop = (e: React.DragEvent, lane: number) => {
    e.preventDefault();
    e.stopPropagation();
    setDropLane(null);
    setDraggingAsset(false);

    const dropTime = Math.max(0, timeFromClientX(e.clientX));
    const raw =
      e.dataTransfer.getData('application/x-dj-asset') ||
      e.dataTransfer.getData('text/plain');

    if (raw.startsWith('asset:')) {
      const assetId = raw.slice('asset:'.length);
      const asset = assetsRef.current.find((a) => a.id === assetId);
      if (asset) placeAssetOnTimeline(asset, lane, dropTime);
    }
  };

  const RULER_H = 28;

  const laneFromClientY = useCallback(
    (clientY: number) => {
      const el = trackRef.current;
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      // Caption → video lanes → audio header → audio lanes
      const y = clientY - rect.top - RULER_H - CAPTION_LANE_HEIGHT_PX;
      const videoBlock = laneCount * LANE_HEIGHT_PX;
      if (y < videoBlock) {
        const indexFromTop = clamp(
          Math.floor(y / LANE_HEIGHT_PX),
          0,
          Math.max(laneCount - 1, 0)
        );
        return laneCount - 1 - indexFromTop;
      }
      const audioY = y - videoBlock - AUDIO_SECTION_HEADER_PX;
      const aCount = Math.max(audioLaneCount, 1);
      const aIndex = clamp(Math.floor(audioY / LANE_HEIGHT_PX), 0, aCount - 1);
      return toAudioLane(aIndex);
    },
    [laneCount, audioLaneCount]
  );

  const addCaptionAtPlayhead = (atTime?: number) => {
    const start = Math.max(0, atTime ?? playheadRef.current);
    const lastText =
      captionsRef.current.find((c) => c.id === selectedCaptionId)?.text ||
      captionsRef.current[captionsRef.current.length - 1]?.text ||
      DEFAULT_HOOK;
    const caption: CaptionClip = {
      id: uid('cap'),
      text: lastText.trim() || DEFAULT_HOOK,
      start,
      duration: 3,
    };
    recordHistory();
    setCaptions((prev) => [...prev, caption]);
    setSelectedCaptionId(caption.id);
    setSelectedClipIds([]);
    setShowCaptionPanel(true);
  };

  const updateSelectedCaptionText = (text: string) => {
    if (!selectedCaptionId) return;
    setCaptions((prev) =>
      prev.map((c) => (c.id === selectedCaptionId ? { ...c, text } : c))
    );
  };

  const moveCaptionOnTimeline = (captionId: string, start: number) => {
    const nextStart = Math.max(0, start);
    setCaptions((prev) => {
      const current = prev.find((c) => c.id === captionId);
      if (!current || Math.abs(current.start - nextStart) < 0.001) return prev;
      return prev.map((c) =>
        c.id === captionId ? { ...c, start: nextStart } : c
      );
    });
  };

  const snapCaptionStart = useCallback(
    (captionId: string, proposedStart: number) => {
      const moving = captionsRef.current.find((c) => c.id === captionId);
      if (!moving) return Math.max(0, proposedStart);
      const pps = pixelsPerSecond(zoom);
      const threshold = Math.max(0.04, 14 / pps);
      const dur = Math.max(0.05, moving.duration);
      const proposedEnd = proposedStart + dur;
      const targets: number[] = [0];
      for (const c of clipsRef.current) {
        targets.push(c.start, clipEnd(c));
      }
      for (const c of captionsRef.current) {
        if (c.id === captionId) continue;
        targets.push(c.start, captionEnd(c));
      }
      let bestStart = proposedStart;
      let bestDist = threshold;
      for (const t of targets) {
        const dStart = Math.abs(proposedStart - t);
        if (dStart <= bestDist) {
          bestDist = dStart;
          bestStart = t;
        }
        const dEnd = Math.abs(proposedEnd - t);
        if (dEnd <= bestDist) {
          bestDist = dEnd;
          bestStart = t - dur;
        }
      }
      return Math.max(0, bestStart);
    },
    [zoom]
  );

  const onClipPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    clip: TimelineClip
  ) => {
    if (trimmingClipId === clip.id || trimEdgeRef.current) return;
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const multi = e.ctrlKey || e.metaKey;
    let ids = selectedClipIdsRef.current;
    if (multi) {
      if (ids.includes(clip.id)) {
        ids = ids.filter((id) => id !== clip.id);
        setSelectedClipIds(ids);
        if (ids.length === 0) {
          setActiveLane(clip.lane);
          return;
        }
      } else {
        ids = [...ids, clip.id];
        setSelectedClipIds(ids);
      }
    } else if (!ids.includes(clip.id)) {
      ids = [clip.id];
      setSelectedClipIds(ids);
    }

    setSelectedCaptionId(null);
    setActiveLane(clip.lane);
    setTrimmingClipId(null);

    // Ctrl/Cmd click alone = toggle selection, no drag
    if (multi) return;

    const grabTime = timeFromClientX(e.clientX);
    const origins: Record<string, { start: number; lane: number }> = {};
    for (const id of ids) {
      const c = clipsRef.current.find((x) => x.id === id);
      if (c) origins[id] = { start: c.start, lane: c.lane };
    }
    if (!origins[clip.id]) {
      origins[clip.id] = { start: clip.start, lane: clip.lane };
    }

    clipDragRef.current = {
      clipId: clip.id,
      offset: Math.max(0, grabTime - clip.start),
      origins,
      recordedHistory: false,
    };
    setDraggingClipId(clip.id);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onClipPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = clipDragRef.current;
    if (!drag) return;
    if (!drag.recordedHistory) {
      recordHistory();
      drag.recordedHistory = true;
    }
    const dropTime = Math.max(0, timeFromClientX(e.clientX));
    const rawStart = Math.max(0, dropTime - drag.offset);
    const start = snapClipStart(drag.clipId, rawStart);
    const lane = laneFromClientY(e.clientY);
    moveClipGroupOnTimeline(drag.clipId, lane, start, drag.origins);
  };

  const onClipPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!clipDragRef.current) return;
    clipDragRef.current = null;
    setDraggingClipId(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // already released
    }
  };

  const onCaptionPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    caption: CaptionClip
  ) => {
    if (trimmingCaptionId === caption.id || captionTrimRef.current) return;
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const grabTime = timeFromClientX(e.clientX);
    captionDragRef.current = {
      captionId: caption.id,
      offset: Math.max(0, grabTime - caption.start),
      recordedHistory: false,
    };
    setDraggingCaptionId(caption.id);
    setSelectedCaptionId(caption.id);
    setSelectedClipIds([]);
    setTrimmingCaptionId(null);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onCaptionPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = captionDragRef.current;
    if (!drag) return;
    if (!drag.recordedHistory) {
      recordHistory();
      drag.recordedHistory = true;
    }
    const dropTime = Math.max(0, timeFromClientX(e.clientX));
    const rawStart = Math.max(0, dropTime - drag.offset);
    moveCaptionOnTimeline(drag.captionId, snapCaptionStart(drag.captionId, rawStart));
  };

  const onCaptionPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!captionDragRef.current) return;
    captionDragRef.current = null;
    setDraggingCaptionId(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // already released
    }
  };

  const onCaptionTrimPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    caption: CaptionClip,
    edge: 'left' | 'right'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    captionTrimRef.current = {
      captionId: caption.id,
      edge,
      originX: e.clientX,
      start: caption.start,
      duration: caption.duration,
    };
    setTrimmingCaptionId(caption.id);
    setTrimmingEdge(edge);
    setSelectedCaptionId(caption.id);
    setSelectedClipIds([]);
    captionTrimHistoryRecordedRef.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onCaptionTrimPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const t = captionTrimRef.current;
    if (!t) return;
    if (!captionTrimHistoryRecordedRef.current) {
      recordHistory();
      captionTrimHistoryRecordedRef.current = true;
    }
    const dx = e.clientX - t.originX;
    const dt = dx / pixelsPerSecond(zoom);
    if (t.edge === 'left') {
      const maxShrink = t.duration - 0.2;
      const delta = clamp(dt, -t.start, maxShrink);
      setCaptions((prev) =>
        prev.map((c) =>
          c.id === t.captionId
            ? {
                ...c,
                start: t.start + delta,
                duration: t.duration - delta,
              }
            : c
        )
      );
    } else {
      setCaptions((prev) =>
        prev.map((c) =>
          c.id === t.captionId
            ? { ...c, duration: Math.max(0.2, t.duration + dt) }
            : c
        )
      );
    }
  };

  const onCaptionTrimPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!captionTrimRef.current) return;
    captionTrimRef.current = null;
    setTrimmingEdge(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // already released
    }
  };

  const removeSelected = useCallback(() => {
    const captionId = selectedCaptionId;
    if (captionId) {
      recordHistory();
      setCaptions((prev) => prev.filter((c) => c.id !== captionId));
      setSelectedCaptionId(null);
      return;
    }
    const ids = selectedClipIdsRef.current;
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    recordHistory();
    setClips((prev) => prev.filter((c) => !idSet.has(c.id)));
    setSelectedClipIds([]);
  }, [selectedCaptionId, recordHistory]);

  const nudgeSelectedTime = (dir: -1 | 1) => {
    if (selectedClipIds.length === 0) return;
    const ids = new Set(selectedClipIds);
    recordHistory();
    setClips((prev) =>
      prev.map((c) =>
        ids.has(c.id) ? { ...c, start: Math.max(0, c.start + dir * 0.5) } : c
      )
    );
  };

  const moveSelectedLane = (dir: -1 | 1) => {
    if (selectedClipIds.length === 0) return;
    const ids = new Set(selectedClipIds);
    recordHistory();
    setClips((prev) =>
      prev.map((c) => {
        if (!ids.has(c.id)) return c;
        if (isAudioLane(c.lane)) {
          const idx = clamp(
            audioLaneIndex(c.lane) + dir,
            0,
            Math.max(audioLaneCount - 1, 0)
          );
          return { ...c, lane: toAudioLane(idx) };
        }
        const lane = clamp(c.lane + dir, 0, Math.max(laneCount - 1, 0));
        return { ...c, lane };
      })
    );
  };

  const addLane = () => {
    setLaneCount((n) => {
      if (n >= MAX_LANES) {
        setError(`Max ${MAX_LANES} video lanes.`);
        return n;
      }
      setError(null);
      setActiveLane(n);
      return n + 1;
    });
  };

  const addAudioLane = () => {
    setAudioLaneCount((n) => {
      if (n >= MAX_AUDIO_LANES) {
        setError(`Max ${MAX_AUDIO_LANES} audio lanes.`);
        return n;
      }
      setError(null);
      setActiveLane(toAudioLane(n));
      return n + 1;
    });
  };

  const removeLane = () => {
    if (isAudioLane(activeLane)) {
      setAudioLaneCount((n) => {
        if (n <= 1) {
          setError('Keep at least one audio lane.');
          return n;
        }
        const top = toAudioLane(n - 1);
        const occupied = clipsRef.current.some((c) => c.lane === top);
        if (occupied) {
          setError(`Lane A${n} still has clips — move or delete them first.`);
          return n;
        }
        setError(null);
        setActiveLane(toAudioLane(Math.max(0, n - 2)));
        return n - 1;
      });
      return;
    }
    setLaneCount((n) => {
      if (n <= 1) {
        setError('Keep at least one video lane.');
        return n;
      }
      const top = n - 1;
      const occupied = clipsRef.current.some((c) => c.lane === top);
      if (occupied) {
        setError(`Lane V${n} still has clips — move or delete them first.`);
        return n;
      }
      setError(null);
      setActiveLane((lane) =>
        isAudioLane(lane) ? lane : Math.min(lane, n - 2)
      );
      return n - 1;
    });
  };

  const splitAtPlayhead = () => {
    const hit = resolvePlayhead(clips, playhead);
    if (!hit) return;
    const { clip, localTime } = hit;
    const minSlice = 0.1;
    if (
      localTime - clip.inPoint < minSlice ||
      clip.outPoint - localTime < minSlice
    ) {
      setError('Move the playhead inside a clip to split.');
      return;
    }
    setError(null);
    const left: TimelineClip = {
      ...clip,
      id: uid('clip'),
      outPoint: localTime,
    };
    const right: TimelineClip = {
      ...clip,
      id: uid('clip'),
      inPoint: localTime,
      start: playhead,
    };
    recordHistory();
    setClips((prev) => {
      const next = prev.filter((c) => c.id !== clip.id);
      next.push(left, right);
      return next;
    });
    setSelectedClipIds([right.id]);
  };

  const onTrimHandlePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    clip: TimelineClip,
    edge: 'left' | 'right',
    assetDuration: number
  ) => {
    e.preventDefault();
    e.stopPropagation();
    trimEdgeRef.current = {
      clipId: clip.id,
      edge,
      originX: e.clientX,
      start: clip.start,
      inPoint: clip.inPoint,
      outPoint: clip.outPoint,
      assetDuration: assetDuration || clip.outPoint,
    };
    setTrimmingEdge(edge);
    setTrimmingClipId(clip.id);
    setSelectedClipIds([clip.id]);
    trimHistoryRecordedRef.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onTrimHandlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const t = trimEdgeRef.current;
    if (!t) return;
    e.preventDefault();
    e.stopPropagation();
    if (!trimHistoryRecordedRef.current) {
      recordHistory();
      trimHistoryRecordedRef.current = true;
    }
    const dt = (e.clientX - t.originX) / pixelsPerSecond(zoom);

    if (t.edge === 'left') {
      // Keep the right edge fixed on the timeline while cropping the start
      let newIn = t.inPoint + dt;
      let newStart = t.start + dt;
      if (newStart < 0) {
        newIn -= newStart;
        newStart = 0;
      }
      newIn = clamp(newIn, 0, t.outPoint - 0.05);
      newStart = Math.max(0, t.start + (newIn - t.inPoint));
      setClips((prev) =>
        prev.map((c) =>
          c.id === t.clipId ? { ...c, inPoint: newIn, start: newStart } : c
        )
      );
    } else {
      const newOut = clamp(t.outPoint + dt, t.inPoint + 0.05, t.assetDuration);
      setClips((prev) =>
        prev.map((c) => (c.id === t.clipId ? { ...c, outPoint: newOut } : c))
      );
    }
  };

  const onTrimHandlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!trimEdgeRef.current) return;
    trimEdgeRef.current = null;
    setTrimmingEdge(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // already released
    }
  };

  const togglePlayWithReturn = useCallback(() => {
    if (clipsRef.current.length === 0) return;
    if (playing) {
      wantPlayingRef.current = false;
      setPlaying(false);
      setPlayhead(playOriginRef.current);
      return;
    }
    playOriginRef.current = playheadRef.current;
    // Kick media inside the user-gesture stack so unmuted A-lane MP3 isn't
    // blocked by autoplay (useEffect play() alone is often rejected).
    wantPlayingRef.current = true;
    syncMediaToPlayhead(playheadRef.current);
    void videoRef.current?.play().catch(() => undefined);
    void audioRef.current?.play().catch(() => undefined);
    setPlaying(true);
  }, [playing, syncMediaToPlayhead]);

  // Escape / Space / Delete / Ctrl+Z / Ctrl+Shift+Z
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        setTrimmingClipId(null);
        setTrimmingCaptionId(null);
        setShowCaptionPanel(false);
        setSelectedClipIds([]);
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (typing) return;
        e.preventDefault();
        undo();
        return;
      }
      if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        if (typing) return;
        e.preventDefault();
        redo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'a') {
        if (typing) return;
        e.preventDefault();
        setSelectedClipIds(clipsRef.current.map((c) => c.id));
        setSelectedCaptionId(null);
        return;
      }

      if (!typing && (e.key === 'Delete' || e.key === 'Backspace')) {
        if (selectedClipIdsRef.current.length > 0 || selectedCaptionId) {
          e.preventDefault();
          removeSelected();
        }
        return;
      }

      if (e.code !== 'Space' && e.key !== ' ') return;
      if (typing) return;
      e.preventDefault();
      togglePlayWithReturn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlayWithReturn, undo, redo, selectedCaptionId, removeSelected]);

  const seekTimeline = useCallback(
    (time: number) => {
      setPlaying(false);
      const next = clamp(time, 0, Math.max(totalDuration, 0));
      playheadRef.current = next;
      setPlayhead(next);
    },
    [totalDuration]
  );

  const timeFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      return (clientX - rect.left - LANE_GUTTER_PX) / pixelsPerSecond(zoom);
    },
    [zoom]
  );

  const onPlayheadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    draggingPlayheadRef.current = true;
    setDraggingPlayhead(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    seekTimeline(timeFromClientX(e.clientX));
  };

  const onPlayheadPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingPlayheadRef.current) return;
    seekTimeline(timeFromClientX(e.clientX));
  };

  const onPlayheadPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingPlayheadRef.current) return;
    draggingPlayheadRef.current = false;
    setDraggingPlayhead(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // already released
    }
  };

  const exportTimelineMp3 = async () => {
    if (clips.length === 0) {
      setError('Add clips to the timeline before exporting.');
      return;
    }
    setExportingMp3(true);
    setError(null);
    setPlaying(false);
    videoRef.current?.pause();
    audioRef.current?.pause();
    try {
      const audioBuffer = await renderTimelineAudioBuffer(
        clipsRef.current,
        assetMap,
        mutedLanesRef.current
      );
      const wav = audioBufferToWavBlob(audioBuffer);
      const stem = (projectName || 'dj-clipper').replace(/[^\w.-]+/g, '_').slice(0, 40);
      const mp3 = await convertToMp3Blob(wav, `${stem}.wav`, stem);
      triggerBlobDownload(mp3, `${stem}-${Date.now()}.mp3`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'MP3 export failed');
    } finally {
      setExportingMp3(false);
    }
  };

  const extractAssetMp3 = async (asset: MediaAsset) => {
    setExtractingAssetId(asset.id);
    setError(null);
    try {
      const fromDynamic = isDynamicClipAsset(asset);
      const res = await fetch(asset.url);
      if (!res.ok) throw new Error(`Could not read ${asset.name}`);
      const blob = await res.blob();
      const stem = fromDynamic
        ? 'Dynamic_clip'
        : asset.name.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_').slice(0, 40) ||
          'clip';
      const ext =
        asset.kind === 'audio'
          ? asset.name.match(/\.[^.]+$/)?.[0] || '.mp4'
          : '.mp4';
      const mp3 = await convertToMp3Blob(blob, `${stem}${ext}`, stem);
      // Add stripped audio into Media so you can drop it on an A lane
      const fileName = `${stem}.mp3`;
      const file = new File([mp3], fileName, { type: 'audio/mpeg' });
      const meta = await loadMediaMeta(file);
      const openId = projectIdRef.current;
      let audioAsset: MediaAsset = {
        id: uid('asset'),
        ...meta,
        name: fileName,
        revokeOnClear: true,
        ...(fromDynamic ? { templateSlot: 'dynamic_clip' as const } : {}),
      };
      if (openId) {
        const uploaded = await uploadProjectAsset(openId, file, {
          filename: fileName,
          name: fileName,
          duration: meta.duration,
          width: 0,
          height: 0,
        });
        if (meta.revokeOnClear && meta.url.startsWith('blob:')) {
          try {
            URL.revokeObjectURL(meta.url);
          } catch {
            // ignore
          }
        }
        audioAsset = {
          id: uploaded.id,
          name: uploaded.name || fileName,
          url: projectAssetUrl(openId, uploaded.id),
          duration: uploaded.duration || meta.duration,
          width: 0,
          height: 0,
          kind: 'audio',
          revokeOnClear: false,
          ...(fromDynamic ? { templateSlot: 'dynamic_clip' as const } : {}),
        };
      }
      setAssets((prev) => [...prev, audioAsset]);

      // Mute video lanes that currently play this video (picture stays, sound from A lane)
      const sourceClips = clipsRef.current.filter(
        (c) => c.assetId === asset.id && !isAudioLane(c.lane)
      );
      setMutedLanes((prev) => {
        const next = new Set(prev);
        for (const c of sourceClips) next.add(c.lane);
        return next;
      });

      // Auto-drop stripped MP3 under the source clip(s) on A1.
      if (sourceClips.length > 0) {
        const target = [...sourceClips].sort((a, b) => a.start - b.start)[0];
        const targetDur = Math.max(0.05, clipEnd(target) - target.start);
        const audioDur = Math.max(0.05, audioAsset.duration || targetDur);
        // Dynamic: keep full placeholder MP3 for timeline preview.
        // Bumper: trim MP3 to the bumper video length so Save stays short.
        const useDur = fromDynamic ? audioDur : Math.min(targetDur, audioDur);
        setAudioLaneCount((n) => Math.max(n, 1));
        const audioClip: TimelineClip = {
          id: uid('clip'),
          assetId: audioAsset.id,
          inPoint: 0,
          outPoint: useDur,
          lane: toAudioLane(0),
          start: target.start,
        };
        recordHistory();
        setClips((prev) => [
          ...prev.filter((c) => !(isAudioLane(c.lane) && c.assetId === audioAsset.id)),
          audioClip,
        ]);
        setSelectedClipIds([audioClip.id]);
        setActiveLane(audioClip.lane);
        // Preload A-lane MP3 so the next Play gesture can start it (autoplay-safe).
        requestAnimationFrame(() => syncMediaToPlayhead(playheadRef.current));
        setProjectStatus(
          fromDynamic
            ? `Dynamic audio timing on A1 — Process uses the real Discover moment’s MP3/MP4 (not this placeholder strip)`
            : templateMode
              ? `Bumper MP3 on A1 (${formatTimecode(useDur)}) — Save template to bake it into the intro`
              : `Stripped audio from “${asset.name}” — on A1`
        );
      } else {
        setProjectStatus(
          fromDynamic
            ? `Dynamic MP3 in Media — timing only; Process swaps in the downloaded moment audio`
            : `Stripped audio from “${asset.name}” — drag the MP3 to an Audio lane`
        );
      }
      if (!templateMode) {
        triggerBlobDownload(mp3, fileName);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'MP3 extract failed');
    } finally {
      setExtractingAssetId(null);
    }
  };

  const ensureTemplateBound = useCallback(
    async (boundProjectId: string | null) => {
      let tid = templateIdRef.current;
      if (!tid) {
        const created = await fetch('/api/templates', {
          method: 'POST',
          headers: await authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            name: projectName.trim() || 'Untitled template',
            project_id: boundProjectId,
          }),
        });
        const createdData = await created.json().catch(() => ({}));
        tid = String(createdData.template?.id || '').trim() || null;
        if (!tid) {
          throw new Error(
            createdData.error || createdData.detail || 'Failed to create template'
          );
        }
        setTemplateId(tid);
        templateIdRef.current = tid;
      } else if (boundProjectId) {
        const res = await fetch(`/api/templates/${encodeURIComponent(tid)}`, {
          method: 'PATCH',
          headers: await authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            project_id: boundProjectId,
            name: projectName.trim() || undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) {
          throw new Error(
            data.error || data.detail || 'Failed to bind template project'
          );
        }
      }
      window.history.replaceState(
        {},
        '',
        buildWorkspacePath({
          projectId: boundProjectId,
          templateMode: true,
          templateId: tid,
        })
      );
      return tid;
    },
    [projectName]
  );

  const saveTemplateLayoutOnly = useCallback(async () => {
    setSavingTemplate(true);
    setError(null);
    setProjectStatus('Saving template…');
    try {
      const id = await saveCurrentProject();
      const boundId = id || projectIdRef.current;
      if (!boundId) {
        setError('Could not save the template project folder.');
        return;
      }
      await ensureTemplateBound(boundId);
      if (aiCaptionOn || captionPromptRef.current.trim()) {
        await persistCaptionPrompt(captionPromptRef.current, aiCaptionOn);
      }
      setProjectStatus(
        'Template saved — hook/layout ready for Process (no bumper).'
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save template');
      setProjectStatus(null);
    } finally {
      setSavingTemplate(false);
    }
  }, [
    saveCurrentProject,
    ensureTemplateBound,
    persistCaptionPrompt,
    aiCaptionOn,
  ]);

  const exportSequence = async (opts?: {
    saveAsIntroTemplate?: boolean;
    /** When true, return the recorded blob instead of downloading it. */
    returnBlob?: boolean;
  }): Promise<Blob | void> => {
    if (clips.length === 0) {
      setError('Add clips to the timeline before exporting.');
      return;
    }
    const saveAsIntro = Boolean(opts?.saveAsIntroTemplate);
    if (saveAsIntro) setSavingTemplate(true);
    setExporting(true);
    setError(null);
    setPlaying(false);
    videoRef.current?.pause();
    audioRef.current?.pause();

    let audioCtx: AudioContext | null = null;
    try {
      // Template save: export bumper only — never bake the Dynamic stand-in
      // (placeholder video or Dynamic MP3). Process applies those from the project.
      const bumperPlan = saveAsIntro
        ? planBumperTemplateExport(clipsRef.current, assetsRef.current)
        : null;
      const clipsNow = saveAsIntro
        ? bumperPlan?.clips ?? bumperClipsForTemplateExport(clipsRef.current, assetsRef.current)
        : clipsRef.current;
      const captionsNow = saveAsIntro
        ? bumperCaptionsForTemplateExport(captionsRef.current, bumperPlan)
        : captionsRef.current;
      // Hook-only templates: no bumper to bake — persist project + binding instead.
      if (saveAsIntro && clipsNow.length === 0) {
        setExporting(false);
        setSavingTemplate(false);
        await saveTemplateLayoutOnly();
        return;
      }
      if (saveAsIntro) {
        const hasOwnVideo = clipsNow.some((c) => {
          const a = assetsRef.current.find((x) => x.id === c.assetId);
          return a?.kind === 'video';
        });
        if (!hasOwnVideo) {
          setExporting(false);
          setSavingTemplate(false);
          await saveTemplateLayoutOnly();
          return;
        }
      }
      const total = timelineDuration(clipsNow);
      if (total < 0.05) {
        if (saveAsIntro) {
          setExporting(false);
          setSavingTemplate(false);
          await saveTemplateLayoutOnly();
          return;
        }
        throw new Error('Timeline is too short to export.');
      }

      // Prefer a video asset for canvas size (vertical shorts when available)
      const videoHitAsset =
        assets.find((a) => a.kind === 'video' && a.templateSlot !== 'dynamic_clip') ||
        assets.find((a) => a.kind === 'video') ||
        assets.find((a) => a.id === clipsNow[0]?.assetId);
      const w = videoHitAsset?.width || 1080;
      const h = videoHitAsset?.height || 1920;

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unsupported');

      // Mix audio the same way as preview (Audio lane wins, mutes respected)
      const audioBuffer = await renderTimelineAudioBuffer(
        clipsNow,
        assetMap,
        mutedLanesRef.current
      );

      audioCtx = new AudioContext();
      const dest = audioCtx.createMediaStreamDestination();
      const bufferSource = audioCtx.createBufferSource();
      bufferSource.buffer = audioBuffer;
      bufferSource.connect(dest);

      const canvasStream = canvas.captureStream(30);
      const combined = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...dest.stream.getAudioTracks(),
      ]);

      const { mime, ext } = pickRecorderMime();
      const recorder = new MediaRecorder(combined, {
        mimeType: mime,
        videoBitsPerSecond: 8_000_000,
        audioBitsPerSecond: 192_000,
      });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      const done = new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
        recorder.onerror = () => reject(new Error('Recording failed'));
      });

      const drawVideo = document.createElement('video');
      drawVideo.muted = true;
      drawVideo.playsInline = true;
      let loadedAssetId: string | null = null;
      let switchToken = 0;

      const switchToVideo = (asset: MediaAsset, localTime: number) => {
        const token = ++switchToken;
        loadedAssetId = asset.id;
        drawVideo.src = asset.url;
        drawVideo.onloadeddata = () => {
          if (token !== switchToken) return;
          drawVideo.currentTime = Math.max(0, localTime);
        };
        drawVideo.onseeked = () => {
          if (token !== switchToken) return;
          void drawVideo.play().catch(() => undefined);
        };
        drawVideo.onerror = () => undefined;
      };

      const drawFrameAt = (timelineT: number) => {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, h);
        const vHit = resolveVideoPlayhead(clipsNow, timelineT);
        if (vHit) {
          const asset = assetMap.get(vHit.clip.assetId);
          if (asset?.kind === 'video') {
            if (loadedAssetId !== asset.id) {
              switchToVideo(asset, vHit.localTime);
            } else if (Math.abs(drawVideo.currentTime - vHit.localTime) > 0.25) {
              drawVideo.currentTime = Math.max(0, vHit.localTime);
            } else if (drawVideo.paused) {
              void drawVideo.play().catch(() => undefined);
            }
            const vw = drawVideo.videoWidth || 0;
            const vh = drawVideo.videoHeight || 0;
            if (vw > 0 && vh > 0) {
              const scale = Math.min(w / vw, h / vh);
              const dw = vw * scale;
              const dh = vh * scale;
              ctx.drawImage(drawVideo, (w - dw) / 2, (h - dh) / 2, dw, dh);
            }
          }
        } else {
          drawVideo.pause();
          loadedAssetId = null;
        }
        const cap = captionAtTime(captionsNow, timelineT);
        if (cap?.text.trim()) {
          drawHookOverlay(ctx, w, h, {
            text: cap.text,
            font: hookFont,
            textStyle: hookStyle,
            fontSize: hookFontSize,
            textY: hookTextY,
          });
        }
      };

      // Prime first video clip, then start audio + recorder together
      const firstHit = resolveVideoPlayhead(clipsNow, 0);
      if (firstHit) {
        const firstAsset = assetMap.get(firstHit.clip.assetId);
        if (firstAsset?.kind === 'video') {
          await new Promise<void>((res, rej) => {
            drawVideo.onloadeddata = () => res();
            drawVideo.onerror = () =>
              rej(new Error(`Failed to load ${firstAsset.name}`));
            drawVideo.src = firstAsset.url;
            loadedAssetId = firstAsset.id;
          });
          drawVideo.currentTime = Math.max(0, firstHit.localTime);
          await new Promise<void>((res) => {
            drawVideo.onseeked = () => res();
          });
        }
      }
      drawFrameAt(0);

      recorder.start(100);
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      bufferSource.start(0);
      void drawVideo.play().catch(() => undefined);
      const startedAt = performance.now();

      await new Promise<void>((resolve) => {
        let stopped = false;
        const finish = () => {
          if (stopped) return;
          stopped = true;
          drawVideo.pause();
          try {
            bufferSource.stop();
          } catch {
            // already ended
          }
          if (recorder.state !== 'inactive') recorder.stop();
          resolve();
        };

        bufferSource.onended = () => finish();

        const step = () => {
          if (stopped) return;
          const t = (performance.now() - startedAt) / 1000;
          if (t >= total - 0.02) {
            drawFrameAt(Math.min(t, total));
            finish();
            return;
          }
          drawFrameAt(t);
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);

        window.setTimeout(finish, Math.ceil(total * 1000) + 1500);
      });

      const blob = await done;
      if (opts?.returnBlob) {
        if (ext !== 'mp4') {
          setError(
            'This browser exported WebM. Prefer Chrome/Edge for MP4 before posting to TikTok.'
          );
        }
        return blob;
      }
      if (saveAsIntro) {
        const form = new FormData();
        const filename = ext === 'mp4' ? 'intro.mp4' : `intro.${ext}`;
        form.append('video', blob, filename);
        const boundProjectId = projectIdRef.current;
        if (boundProjectId) {
          form.append('project_id', boundProjectId);
        }
        if (projectName) {
          form.append('name', projectName);
        }
        const tid = await ensureTemplateBound(boundProjectId);
        form.append('template_id', tid);
        const saveUrl = `/api/templates/${encodeURIComponent(tid)}/intro`;
        const res = await fetch(saveUrl, {
          method: 'POST',
          body: form,
          headers: await authHeaders(),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) {
          throw new Error(data.error || data.detail || 'Failed to save intro template');
        }
        if (aiCaptionOn || captionPromptRef.current.trim()) {
          await persistCaptionPrompt(captionPromptRef.current, aiCaptionOn);
        }
        setProjectStatus(
          'Template saved — bumper baked; Process uses your Dynamic audio + hook style from this project.'
        );
        if (ext !== 'mp4') {
          setError(
            'Saved, but this browser exported WebM. Prefer Chrome/Edge for MP4 intros.'
          );
        }
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `dj-clipper-${Date.now()}.${ext}`;
        a.click();
        URL.revokeObjectURL(url);
        if (ext !== 'mp4') {
          setError(
            'Exported with audio. This browser saved WebM — Chrome/Edge usually export MP4.'
          );
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Export failed');
      if (opts?.returnBlob) throw err;
    } finally {
      await audioCtx?.close().catch(() => undefined);
      setExporting(false);
      setSavingTemplate(false);
    }
  };

  // Cleanup blob object URLs only
  useEffect(() => {
    return () => {
      assetsRef.current.forEach((a) => {
        if (a.revokeOnClear) URL.revokeObjectURL(a.url);
      });
    };
  }, []);

  const pps = pixelsPerSecond(zoom);
  const contentWidth = Math.max(totalDuration * pps + 120, 480);
  const trackWidth = LANE_GUTTER_PX + contentWidth;
  const tickStep = timelineTickStep(pps);
  const rulerTicks = buildTimelineTicks(totalDuration, tickStep);
  const laneIndexes = Array.from({ length: laneCount }, (_, i) => laneCount - 1 - i); // top → bottom
  const audioLaneIndexes = Array.from({ length: audioLaneCount }, (_, i) => i);
  const timelineBodyHeight =
    CAPTION_LANE_HEIGHT_PX +
    laneCount * LANE_HEIGHT_PX +
    AUDIO_SECTION_HEADER_PX +
    audioLaneCount * LANE_HEIGHT_PX;

  const laneTopPx = (lane: number) => {
    if (isAudioLane(lane)) {
      return (
        CAPTION_LANE_HEIGHT_PX +
        laneCount * LANE_HEIGHT_PX +
        AUDIO_SECTION_HEADER_PX +
        audioLaneIndex(lane) * LANE_HEIGHT_PX
      );
    }
    return CAPTION_LANE_HEIGHT_PX + (laneCount - 1 - lane) * LANE_HEIGHT_PX;
  };

  const clipLayouts = clips.map((clip) => {
    const dur = clipDuration(clip);
    return {
      clip,
      left: LANE_GUTTER_PX + clip.start * pps,
      width: Math.max(dur * pps, 4),
      dur,
    };
  });

  // Cut marks = unique clip edges (starts/ends) for orientation
  const cutMarks = (() => {
    const edges = new Map<number, string>();
    clips.forEach((c) => {
      edges.set(Number(c.start.toFixed(2)), 'In');
      edges.set(Number(clipEnd(c).toFixed(2)), 'Out');
    });
    return [...edges.entries()]
      .filter(([t]) => t > 0.05 && t < totalDuration - 0.05)
      .sort((a, b) => a[0] - b[0])
      .map(([time], i) => ({
        time,
        left: LANE_GUTTER_PX + time * pps,
        label: `M${i + 1}`,
      }));
  })();

  const removeMediaAsset = async (assetId: string) => {
    const target = assetsRef.current.find((a) => a.id === assetId);
    // Dynamic VIDEO is a shared public stand-in — keep it in template Media.
    if (templateMode && target?.kind === 'video' && isDynamicClipAsset(target)) {
      setError('Keep the Dynamic clip MP4 in Media — strip it for MP3, or remove the MP3 instead.');
      return;
    }
    const openId = projectIdRef.current;
    // Placeholder video is not a project file; only delete uploaded assets.
    if (openId && assetId !== DYNAMIC_CLIP_ASSET_ID) {
      try {
        await deleteProjectAsset(openId, assetId);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to delete asset');
        return;
      }
    }
    setAssets((prev) => {
      const doomed = prev.find((a) => a.id === assetId);
      if (doomed?.revokeOnClear) {
        try {
          URL.revokeObjectURL(doomed.url);
        } catch {
          // ignore
        }
      }
      return prev.filter((a) => a.id !== assetId);
    });
    recordHistory();
    setClips((prev) => prev.filter((c) => c.assetId !== assetId));
    setSelectedClipIds((ids) =>
      ids.filter((id) => {
        const clip = clipsRef.current.find((c) => c.id === id);
        return clip && clip.assetId !== assetId;
      })
    );
  };

  return (
    <div className="relative mx-auto flex w-full max-w-[1680px] flex-1 flex-col gap-3 p-3 sm:p-4">
      {templateMode && templateLoading && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-[var(--bd-bg)]/92 px-6 backdrop-blur-[2px]"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <Loader2 className="h-7 w-7 animate-spin text-[var(--bd-accent)]" />
          <p className="font-[family-name:var(--font-display)] text-sm font-semibold tracking-tight text-[var(--bd-text)]">
            Loading template
          </p>
          <p className="max-w-sm text-center text-xs text-[var(--bd-text-muted)]">
            {templateLoadStatus ||
              'Fetching timeline, media, and caption settings…'}
          </p>
        </div>
      )}

      {error && (
        <div className="rounded-sm border border-[var(--bd-danger)]/30 bg-[var(--bd-danger-dim)] px-3 py-2 text-xs text-[var(--bd-danger)]">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] px-3 py-2">
        {templateMode ? (
          <LayoutTemplate className="h-4 w-4 shrink-0 text-[var(--bd-accent)]" />
        ) : (
          <FolderOpen className="h-4 w-4 shrink-0 text-[var(--bd-accent)]" />
        )}
        <input
          type="text"
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          placeholder={templateMode ? 'Template name' : 'Project name'}
          className="min-w-[140px] flex-1 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] px-2.5 py-1.5 text-xs font-semibold text-[var(--bd-text)] focus:border-[var(--bd-accent)] focus:outline-none sm:max-w-[240px]"
        />
        {projectId ? (
          <span className="hidden font-mono text-[10px] text-[var(--bd-text-faint)] sm:inline">
            {projectId.slice(0, 8)}
          </span>
        ) : (
          <span className="text-[10px] text-[var(--bd-warning)]">Unsaved</span>
        )}
        {projectStatus && (
          <span className="text-[10px] text-[var(--bd-accent)]">{projectStatus}</span>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {!templateMode && (
            <button
              type="button"
              onClick={() => setShowDescriptionPanel((v) => !v)}
              className="inline-flex items-center gap-1 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] px-2 py-1.5 text-[10px] font-semibold text-[var(--bd-text-muted)] hover:border-[var(--bd-accent-border)] hover:text-[var(--bd-text)] transition"
              title="Edit saved social description"
            >
              <Pencil className="h-3 w-3" />
              Description
            </button>
          )}
          {templateMode ? (
            <Link
              href="/templates"
              className="inline-flex items-center gap-1 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] px-2 py-1.5 text-[10px] font-semibold text-[var(--bd-text-muted)] hover:border-[var(--bd-accent-border)] hover:text-[var(--bd-text)] transition"
            >
              <LayoutTemplate className="h-3 w-3" />
              Templates
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => {
                setShowProjectsPanel((v) => !v);
                if (!showProjectsPanel) void refreshProjectList();
              }}
              className="inline-flex items-center gap-1 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] px-2 py-1.5 text-[10px] font-semibold text-[var(--bd-text-muted)] hover:border-[var(--bd-accent-border)] hover:text-[var(--bd-text)] transition"
            >
              <FolderOpen className="h-3 w-3" />
              Projects
            </button>
          )}
          <button
            type="button"
            onClick={() => void startNewProject(templateMode ? { templateMode: true } : undefined)}
            disabled={projectBusy}
            className="inline-flex items-center gap-1 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] px-2 py-1.5 text-[10px] font-semibold text-[var(--bd-text-muted)] hover:border-[var(--bd-accent-border)] hover:text-[var(--bd-text)] transition disabled:opacity-50"
          >
            <FolderPlus className="h-3 w-3" />
            New
          </button>
          <button
            type="button"
            onClick={() => {
              if (templateMode) {
                void (async () => {
                  // Persist timeline + media first so Edit template reopens your layout.
                  const id = await saveCurrentProject();
                  if (!id && !projectIdRef.current) {
                    setError('Could not save the template project folder.');
                    return;
                  }
                  // Bake bumper when present; otherwise save hook/layout only.
                  const bumperPlan = planBumperTemplateExport(
                    clipsRef.current,
                    assetsRef.current
                  );
                  const bumperClips =
                    bumperPlan?.clips ??
                    bumperClipsForTemplateExport(
                      clipsRef.current,
                      assetsRef.current
                    );
                  const hasBumperVideo = bumperClips.some((c) => {
                    const a = assetsRef.current.find((x) => x.id === c.assetId);
                    return a?.kind === 'video';
                  });
                  if (hasBumperVideo) {
                    await exportSequence({ saveAsIntroTemplate: true });
                  } else {
                    await saveTemplateLayoutOnly();
                  }
                })();
              } else {
                void saveCurrentProject();
              }
            }}
            disabled={projectBusy || (templateMode && (exporting || savingTemplate))}
            className="inline-flex items-center gap-1 rounded-sm border border-[var(--bd-accent-border)] bg-[var(--bd-accent)] px-2.5 py-1.5 text-[10px] font-semibold text-[var(--bd-bg)] transition hover:brightness-110 disabled:opacity-50"
            title={
              templateMode
                ? 'Save template (hook/layout always; bumper only if you added one)'
                : 'Save project folder'
            }
          >
            {projectBusy || savingTemplate || (templateMode && exporting) ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Save className="h-3 w-3" />
            )}
            {templateMode
              ? savingTemplate || exporting
                ? 'Saving template…'
                : 'Save template'
              : projectBusy
                ? 'Working…'
                : 'Save'}
          </button>
        </div>
      </div>

      {showDescriptionPanel && (
        <div className="rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--bd-text-muted)]">
              Social description
            </h3>
            <button
              type="button"
              onClick={() => setShowDescriptionPanel(false)}
              className="rounded-md p-1 text-[var(--bd-text-faint)] hover:text-[var(--bd-text)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <textarea
            value={projectDescription}
            onChange={(e) => setProjectDescription(e.target.value)}
            rows={4}
            placeholder="Caption / description saved with this project…"
            className="w-full rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] px-3 py-2 text-xs text-[var(--bd-text)] focus:border-[var(--bd-accent)] focus:outline-none"
          />
          <p className="text-[10px] text-[var(--bd-text-faint)]">
            Saved with the project folder so you can reuse it later for posting.
          </p>
        </div>
      )}

      {showProjectsPanel && (
        <div className="rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--bd-text-muted)]">
              Project folders
            </h3>
            <div className="flex items-center gap-1">
              <Link
                href="/projects"
                className="rounded-md px-2 py-1 text-[10px] font-semibold text-[var(--bd-text-muted)] hover:text-[var(--bd-text)]"
              >
                All projects
              </Link>
              <button
                type="button"
                onClick={() => setShowProjectsPanel(false)}
                className="rounded-md p-1 text-[var(--bd-text-faint)] hover:text-[var(--bd-text)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          {projectList.length === 0 ? (
            <p className="text-xs text-[var(--bd-text-faint)]">
              No saved projects yet. Create a project to upload a performance, or click New.
            </p>
          ) : (
            <div className="max-h-56 space-y-1.5 overflow-y-auto">
              {projectList.map((p) => (
                <div
                  key={p.id}
                  className={`flex items-center gap-2 rounded-sm border px-2.5 py-2 ${
                    p.id === projectId
                      ? 'border-[var(--bd-accent-border)] bg-[var(--bd-accent-dim)]'
                      : 'border-[var(--bd-border)] bg-[var(--bd-surface-2)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setShowProjectsPanel(false);
                      void hydrateProject(p.id);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-xs font-semibold text-[var(--bd-text)]">{p.name}</p>
                    <p className="truncate text-[10px] text-[var(--bd-text-faint)]">
                      {p.asset_count} media
                      {p.description ? ` · ${p.description.slice(0, 60)}` : ''}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeProject(p.id)}
                    className="rounded-sm border border-[var(--bd-danger)]/30 p-1.5 text-[var(--bd-danger)] hover:bg-[var(--bd-danger-dim)] transition"
                    title="Delete project folder"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void importFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="flex flex-1 gap-3 min-h-0">
        {/* Media bin */}
        {mediaSidebarOpen ? (
          <aside className="flex w-full shrink-0 flex-col overflow-hidden rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] lg:w-[240px]">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--bd-border)] px-3 py-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--bd-text-muted)] flex items-center gap-1.5">
                <FolderOpen className="h-3.5 w-3.5 text-[var(--bd-accent)]" />
                Media
                <span className="font-mono font-medium normal-case tracking-normal text-[var(--bd-text-faint)]">
                  ({assets.length})
                </span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={importing}
                  className="inline-flex items-center gap-1 rounded-sm border border-[var(--bd-accent-border)] bg-[var(--bd-accent-dim)] px-2 py-1 text-[10px] font-semibold text-[var(--bd-text)] hover:bg-[var(--bd-accent)]/20 transition disabled:opacity-50"
                  title="Import videos or audio (mp3) into Media"
                >
                  <Upload className="h-3 w-3" />
                  {importing ? 'Adding…' : 'Add'}
                </button>
                <button
                  type="button"
                  onClick={() => setMediaSidebarOpen(false)}
                  className="rounded-sm border border-[var(--bd-border)] p-1 text-[var(--bd-text-faint)] hover:border-[var(--bd-accent-border)] hover:text-[var(--bd-accent)] transition"
                  title="Collapse media sidebar"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div
              className="flex-1 overflow-y-auto p-2 space-y-1.5 min-h-[160px]"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files?.length) void importFiles(e.dataTransfer.files);
              }}
            >
              {assets.length === 0 ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-36 w-full flex-col items-center justify-center gap-2 rounded-sm border border-dashed border-[var(--bd-border)] text-center text-[11px] text-[var(--bd-text-faint)] hover:border-[var(--bd-accent-border)] hover:text-[var(--bd-accent)] transition"
                >
                  <Upload className="h-5 w-5 opacity-60" />
                  <span>
                    Drop video or mp3 here
                    <br />
                    or click <span className="text-[var(--bd-accent)]">Add</span>
                  </span>
                </button>
              ) : (
                <>
                  {assets.map((asset) => (
                    <div
                      key={asset.id}
                      draggable
                      onDragStart={(e) => {
                        setDraggingAsset(true);
                        e.dataTransfer.setData('application/x-dj-asset', `asset:${asset.id}`);
                        e.dataTransfer.setData('text/plain', `asset:${asset.id}`);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onDragEnd={() => {
                        setDraggingAsset(false);
                        setDropLane(null);
                      }}
                      className={`group flex cursor-grab items-center gap-2 rounded-sm border p-2 transition active:cursor-grabbing ${
                        isDynamicClipAsset(asset)
                          ? 'border-[var(--bd-accent-border)] bg-[var(--bd-accent-dim)] hover:border-[var(--bd-accent-border)]'
                          : 'border-[var(--bd-border)] bg-[var(--bd-surface-2)] hover:border-[var(--bd-accent-border)]'
                      }`}
                      title={
                        isDynamicClipAsset(asset)
                          ? asset.kind === 'audio'
                            ? 'Dynamic MP3 — drag onto an Audio lane under Dynamic'
                            : 'Dynamic clip slot — drag onto a V lane'
                          : 'Drag onto a timeline lane'
                      }
                    >
                      <div className="relative flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-sm bg-black pointer-events-none">
                        {asset.kind === 'audio' ? (
                          <Music className="h-5 w-5 text-emerald-400/80" />
                        ) : (
                          <video
                            src={asset.url}
                            muted
                            preload="metadata"
                            className="h-full w-full object-cover"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] font-medium text-[var(--bd-text)]">
                          {asset.name}
                        </p>
                        <p className="font-mono text-[10px] text-[var(--bd-text-faint)]">
                          {formatTimecode(asset.duration)}
                          {asset.kind === 'audio'
                            ? ' · audio'
                            : asset.width > 0
                              ? ` · ${asset.width}×${asset.height}`
                              : ''}
                        </p>
                        {isDynamicClipAsset(asset) ? (
                          <p className="text-[9px] text-[var(--bd-accent)]/90 mt-0.5">
                            {asset.kind === 'audio'
                              ? 'Dynamic MP3 — use on A under Dynamic (excluded from bumper Save)'
                              : 'Stand-in for layout — Process replaces with the real moment MP4/MP3'}
                          </p>
                        ) : (
                          <p className="text-[9px] text-[var(--bd-accent)]/80 mt-0.5">
                            {asset.kind === 'audio'
                              ? templateMode
                                ? 'Bumper MP3 — drag under your bumper on A1'
                                : 'Drag to Audio (A) lane'
                              : 'Drag to a V lane'}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-col gap-0.5 opacity-0 group-hover:opacity-100 transition">
                        {asset.kind === 'video' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void extractAssetMp3(asset);
                            }}
                            disabled={extractingAssetId === asset.id}
                            className="rounded-md p-1 text-[var(--bd-text-faint)] hover:text-sky-300 transition disabled:opacity-50"
                            title={
                              isDynamicClipAsset(asset)
                                ? 'Strip Dynamic audio → MP3 for the A lane (preview; not baked into bumper)'
                                : 'Strip audio → add MP3 to Media (mutes this video’s V lane)'
                            }
                          >
                            {extractingAssetId === asset.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Music className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void removeMediaAsset(asset.id);
                          }}
                          className="rounded-md p-1 text-[var(--bd-text-faint)] hover:text-[var(--bd-danger)] transition"
                          title="Remove from media / project folder"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={importing}
                    className="flex w-full items-center justify-center gap-1.5 rounded-sm border border-dashed border-[var(--bd-border)] px-3 py-2.5 text-[11px] text-[var(--bd-text-faint)] hover:border-[var(--bd-accent-border)] hover:text-[var(--bd-accent)] transition disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Add more media
                  </button>
                </>
              )}
            </div>
            <div className="space-y-1.5 border-t border-[var(--bd-border)] p-2">
              <button
                type="button"
                onClick={() => void exportSequence()}
                disabled={exporting || exportingMp3 || clips.length === 0}
                className="flex w-full items-center justify-center gap-1.5 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] px-2 py-2 text-[10px] font-semibold text-[var(--bd-text-muted)] hover:border-[var(--bd-accent-border)] hover:text-[var(--bd-accent)] transition disabled:opacity-40"
                title="Export preview as MP4 (video + audio + captions)"
              >
                <Download className="h-3 w-3" />
                {exporting ? 'Exporting…' : 'Export MP4'}
              </button>
              <button
                type="button"
                onClick={() => void exportTimelineMp3()}
                disabled={exporting || exportingMp3 || clips.length === 0}
                className="flex w-full items-center justify-center gap-1.5 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] px-2 py-2 text-[10px] font-semibold text-[var(--bd-text-muted)] hover:border-sky-500/30 hover:text-sky-200 transition disabled:opacity-40"
                title="Export timeline audio as MP3"
              >
                <Music className="h-3 w-3" />
                {exportingMp3 ? 'Exporting…' : 'Export MP3'}
              </button>
              {!templateMode && (
                <button
                  type="button"
                  onClick={() => setShowPublishPanel(true)}
                  disabled={clips.length === 0}
                  className="flex w-full items-center justify-center gap-1.5 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] px-2 py-2 text-[10px] font-semibold text-[var(--bd-text-muted)] hover:border-teal-500/30 hover:text-teal-200 transition disabled:opacity-40"
                  title="Caption, privacy, export or publish"
                >
                  <Share2 className="h-3 w-3" />
                  Publish
                </button>
              )}
            </div>
          </aside>
        ) : (
          <aside className="flex w-11 shrink-0 flex-col items-center gap-2 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] py-2">
            <button
              type="button"
              onClick={() => setMediaSidebarOpen(true)}
              className="rounded-sm border border-[var(--bd-border)] p-1.5 text-[var(--bd-text-muted)] hover:border-[var(--bd-accent-border)] hover:text-[var(--bd-accent)] transition"
              title="Expand media sidebar"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMediaSidebarOpen(true)}
              className="flex flex-col items-center gap-1 rounded-sm px-1 py-2 text-[var(--bd-text-faint)] hover:text-[var(--bd-accent)] transition"
              title="Expand media sidebar"
            >
              <FolderOpen className="h-3.5 w-3.5 text-[var(--bd-accent)]" />
              <span className="font-mono text-[9px] text-[var(--bd-text-faint)]">{assets.length}</span>
            </button>
            <div className="mt-auto flex flex-col items-center gap-1.5 px-1 pb-1">
              <button
                type="button"
                onClick={() => void exportSequence()}
                disabled={exporting || exportingMp3 || clips.length === 0}
                className="rounded-sm border border-[var(--bd-border)] p-1.5 text-[var(--bd-text-faint)] hover:border-[var(--bd-accent-border)] hover:text-[var(--bd-accent)] transition disabled:opacity-40"
                title="Export MP4"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void exportTimelineMp3()}
                disabled={exporting || exportingMp3 || clips.length === 0}
                className="rounded-sm border border-[var(--bd-border)] p-1.5 text-[var(--bd-text-faint)] hover:border-sky-500/30 hover:text-sky-200 transition disabled:opacity-40"
                title="Export MP3"
              >
                <Music className="h-3.5 w-3.5" />
              </button>
            </div>
          </aside>
        )}

        {/* Preview */}
        <section className="flex min-w-0 flex-1 flex-col gap-3 min-h-0">
          <div className="relative rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] p-3">
            <div className="flex justify-center">
              <div className="relative aspect-[9/16] h-[min(72vh,780px)] w-auto max-w-full overflow-hidden rounded-sm bg-black">
              <audio ref={audioRef} preload="auto" className="hidden" />
              {clips.length === 0 ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[var(--bd-text-faint)]">
                  <Film className="h-10 w-10 opacity-40" />
                  <p className="text-sm">Add media to the timeline to preview</p>
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    playsInline
                    muted={audioFromAudioLane || (activeVideoHit ? mutedLanes.has(activeVideoHit.clip.lane) : true)}
                    className={`h-full w-full object-cover ${
                      !activeAsset ? 'opacity-0' : ''
                    }`}
                  />
                  {!activeAsset && activeAudioAsset ? (
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0a0a12]">
                      <Music className="h-12 w-12 text-emerald-400/80" />
                      <p className="max-w-[80%] truncate text-sm text-[var(--bd-text-muted)]">
                        {activeAudioAsset.name}
                      </p>
                      <p className="text-[11px] uppercase tracking-wider text-emerald-500/70">
                        Audio lane
                      </p>
                    </div>
                  ) : null}
                  {activeAsset && audioFromAudioLane && activeAudioAsset ? (
                    <div className="pointer-events-none absolute bottom-2 right-2 z-10 max-w-[55%] truncate rounded-full border border-emerald-500/30 bg-black/70 px-2.5 py-1 text-[10px] text-emerald-200">
                      ♪ {activeAudioAsset.name}
                    </div>
                  ) : null}
                </>
              )}
              {activeCaption?.text.trim() ? (
                <div
                  className="pointer-events-none absolute inset-x-0 z-10 -translate-y-1/2 text-center"
                  style={{
                    top: `${hookTextY}%`,
                    paddingLeft: hookPad,
                    paddingRight: hookPad,
                  }}
                >
                  <p
                    className={`font-black uppercase tracking-wider preview-style-${hookStyle} font-${hookFont} break-words leading-tight`}
                    style={{ fontSize: `${hookFontSize}px` }}
                  >
                    {activeCaption.text}
                  </p>
                </div>
              ) : null}
              <div className="absolute bottom-2 left-2 rounded-full bg-black/70 px-2.5 py-1 font-mono text-[11px] text-[var(--bd-text)] border border-white/10">
                {formatTimecode(playhead)} / {formatTimecode(totalDuration)}
              </div>
              </div>
            </div>

            {showCaptionPanel && (
              <div className="mt-3 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--bd-text-muted)] flex items-center gap-1.5">
                    <Type className="h-3.5 w-3.5 text-amber-300" />
                    Caption
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowCaptionPanel(false)}
                    className="rounded-md p-1 text-[var(--bd-text-faint)] hover:text-[var(--bd-text)] transition"
                    title="Hide caption settings"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-[var(--bd-warning)] flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      AI caption
                    </p>
                    <p className="text-[10px] text-[var(--bd-text-faint)]">
                      {aiCaptionOn
                        ? 'Prompt writes the social caption from clip data'
                        : 'Manual overlay text only'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={aiCaptionOn}
                    disabled={savingCaptionPrompt || (templateMode && !templateId)}
                    onClick={() => {
                      const next = !aiCaptionOn;
                      setAiCaptionOn(next);
                      if (templateMode && templateId) {
                        void persistCaptionPrompt(
                          captionPromptRef.current,
                          next
                        );
                      }
                    }}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                      aiCaptionOn ? 'bg-[var(--bd-accent)]' : 'bg-[#2a2a3a]'
                    } disabled:opacity-50`}
                    title={
                      templateMode && !templateId
                        ? 'Save the template once so AI caption can attach'
                        : aiCaptionOn
                          ? 'Turn off AI caption'
                          : 'Turn on AI caption'
                    }
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition ${
                        aiCaptionOn ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {aiCaptionOn && (
                  <div className="space-y-2">
                    <label className="block text-[11px] font-medium text-[var(--bd-text-muted)]">
                      Custom prompt
                    </label>
                    <textarea
                      value={captionPrompt}
                      onChange={(e) => setCaptionPrompt(e.target.value)}
                      onBlur={() => {
                        if (templateMode && templateId && aiCaptionOn) {
                          void persistCaptionPrompt(captionPrompt, true);
                        }
                      }}
                      rows={4}
                      placeholder="Write a hype TikTok caption from this DJ moment. Mention the vibe of {title}."
                      className="w-full rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] px-3 py-2 text-xs text-[var(--bd-text)] placeholder:text-[var(--bd-text-faint)] focus:border-[var(--bd-accent)] focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[10px] text-[var(--bd-text-faint)]">
                        Use {'{title}'}, {'{comment}'}, {'{timestamp}'}, or{' '}
                        {'{comments}'}. Clip data is always attached.
                      </p>
                      {templateMode && templateId ? (
                        <button
                          type="button"
                          disabled={savingCaptionPrompt}
                          onClick={() =>
                            void persistCaptionPrompt(captionPrompt, true)
                          }
                          className="inline-flex items-center gap-1 rounded-sm border border-[var(--bd-accent-border)] bg-[var(--bd-accent-dim)] px-2 py-1 text-[10px] font-semibold text-[var(--bd-warning)] hover:bg-[var(--bd-accent)]/20 disabled:opacity-50"
                        >
                          {savingCaptionPrompt ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Save className="h-3 w-3" />
                          )}
                          Save prompt
                        </button>
                      ) : (
                        <p className="text-[10px] text-[var(--bd-warning)]">
                          Save template to keep this prompt
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {!selectedCaption ? (
                  <p className="text-xs text-[var(--bd-text-faint)]">
                    Select an Aa block on the timeline, or hit Caption to add one at the playhead.
                  </p>
                ) : (
                  <>
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--bd-text-muted)] mb-1">
                        {aiCaptionOn
                          ? 'Preview text (AI fills the real caption on Process)'
                          : 'Text (only shows while the Aa block covers the playhead)'}
                      </label>
                      <input
                        type="text"
                        value={selectedCaption.text}
                        onChange={(e) => updateSelectedCaptionText(e.target.value)}
                        placeholder="THIS DROP HITS DIFFERENT"
                        className="w-full rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] px-3 py-2 text-xs text-[var(--bd-text)] uppercase focus:border-[var(--bd-accent)] focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div>
                        <label className="block text-[10px] font-medium text-[var(--bd-text-muted)] mb-1">
                          Font
                        </label>
                        <select
                          value={hookFont}
                          onChange={(e) => setHookFont(e.target.value)}
                          className="w-full rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] px-2 py-1.5 text-[11px] text-[var(--bd-text)] focus:border-[var(--bd-accent)] focus:outline-none"
                        >
                          {OVERLAY_FONTS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-medium text-[var(--bd-text-muted)] mb-1">
                          Style
                        </label>
                        <select
                          value={hookStyle}
                          onChange={(e) => setHookStyle(e.target.value)}
                          className="w-full rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] px-2 py-1.5 text-[11px] text-[var(--bd-text)] focus:border-[var(--bd-accent)] focus:outline-none"
                        >
                          {OVERLAY_STYLES.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between text-[10px] text-[var(--bd-text-muted)]">
                          <label htmlFor="editor-hook-size">Size</label>
                          <span className="font-mono text-[var(--bd-warning)]">{hookFontSize}px</span>
                        </div>
                        <input
                          id="editor-hook-size"
                          type="range"
                          min={12}
                          max={36}
                          step={1}
                          value={hookFontSize}
                          onChange={(e) => setHookFontSize(Number(e.target.value))}
                          className="hook-size-slider w-full"
                        />
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between text-[10px] text-[var(--bd-text-muted)]">
                          <label htmlFor="editor-hook-y">Height</label>
                          <span className="font-mono text-[var(--bd-warning)]">{hookTextY}%</span>
                        </div>
                        <input
                          id="editor-hook-y"
                          type="range"
                          min={15}
                          max={85}
                          step={1}
                          value={hookTextY}
                          onChange={(e) => setHookTextY(Number(e.target.value))}
                          className="hook-size-slider w-full"
                        />
                      </div>
                    </div>
                    <p className="text-[10px] text-[var(--bd-text-faint)]">
                      Drag the Aa block to place it · double-click then drag ends to set how long it shows
                    </p>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Timeline */}
          <div className="rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--bd-border)] px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => seekTimeline(0)}
                  className="rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] p-1.5 text-[var(--bd-text-muted)] hover:text-[var(--bd-text)] transition"
                  title="Go to start"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onPointerDown={() => {
                    // Attach/preload A-lane MP3 during the gesture so Play can unmute it.
                    if (!playing) syncMediaToPlayhead(playheadRef.current);
                  }}
                  onClick={togglePlayWithReturn}
                  disabled={clips.length === 0}
                  className="inline-flex items-center gap-1 rounded-sm bg-[var(--bd-accent)] px-2.5 py-1.5 text-[10px] font-bold text-[var(--bd-bg)] hover:brightness-110 transition disabled:opacity-50"
                  title="Space · play / stop & return"
                >
                  {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {playing ? 'Stop' : 'Play'}
                </button>
                <button
                  type="button"
                  onClick={splitAtPlayhead}
                  disabled={!selectedClip && clips.length === 0}
                  className="inline-flex items-center gap-1 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] px-2 py-1.5 text-[10px] font-semibold text-[var(--bd-text)] hover:border-[var(--bd-accent-border)] transition disabled:opacity-50"
                  title="Split at playhead"
                >
                  <Scissors className="h-3 w-3" />
                  Split
                </button>
                <button
                  type="button"
                  onClick={() => nudgeSelectedTime(-1)}
                  disabled={selectedClipIds.length === 0}
                  className="rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] p-1.5 text-[var(--bd-text-muted)] hover:text-[var(--bd-text)] transition disabled:opacity-40"
                  title="Nudge selected earlier (−0.5s)"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => nudgeSelectedTime(1)}
                  disabled={selectedClipIds.length === 0}
                  className="rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] p-1.5 text-[var(--bd-text-muted)] hover:text-[var(--bd-text)] transition disabled:opacity-40"
                  title="Nudge selected later (+0.5s)"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => moveSelectedLane(1)}
                  disabled={selectedClipIds.length === 0}
                  className="rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] p-1.5 text-[var(--bd-text-muted)] hover:text-[var(--bd-text)] transition disabled:opacity-40"
                  title="Move selected up a lane"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => moveSelectedLane(-1)}
                  disabled={selectedClipIds.length === 0}
                  className="rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] p-1.5 text-[var(--bd-text-muted)] hover:text-[var(--bd-text)] transition disabled:opacity-40"
                  title="Move selected down a lane"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={removeSelected}
                  disabled={selectedClipIds.length === 0 && !selectedCaptionId}
                  className="rounded-sm border border-[var(--bd-danger)]/30 bg-red-950/40 p-1.5 text-[var(--bd-danger)] hover:bg-red-900/50 transition disabled:opacity-40"
                  title="Delete selected (Del) · Undo Ctrl+Z"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <span className="mx-1 hidden h-4 w-px bg-[var(--bd-border)] sm:block" aria-hidden />
                <button
                  type="button"
                  onClick={() => addCaptionAtPlayhead()}
                  className="inline-flex items-center gap-1 rounded-sm border border-amber-500/35 bg-[var(--bd-accent-dim)] px-2 py-1 text-[10px] font-semibold text-[var(--bd-warning)] hover:bg-[var(--bd-accent)]/20 transition"
                  title="Add caption at playhead"
                >
                  <Type className="h-3 w-3" />
                  Caption
                </button>
                <button
                  type="button"
                  onClick={addLane}
                  className="inline-flex items-center gap-1 rounded-sm border border-[var(--bd-accent-border)] bg-[var(--bd-accent-dim)] px-2 py-1 text-[10px] font-semibold text-[var(--bd-text)] hover:bg-[var(--bd-accent)]/20 transition"
                  title="Add video lane"
                >
                  <Plus className="h-3 w-3" />
                  Add V
                </button>
                <button
                  type="button"
                  onClick={addAudioLane}
                  className="inline-flex items-center gap-1 rounded-sm border border-emerald-500/35 bg-emerald-600/15 px-2 py-1 text-[10px] font-semibold text-emerald-100 hover:bg-emerald-600/25 transition"
                  title="Add audio lane"
                >
                  <Plus className="h-3 w-3" />
                  Add A
                </button>
                <button
                  type="button"
                  onClick={removeLane}
                  className="inline-flex items-center gap-1 rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] px-2 py-1 text-[10px] font-semibold text-[var(--bd-text-muted)] hover:text-[var(--bd-text)] transition"
                  title="Remove active lane (V or A)"
                >
                  <Minus className="h-3 w-3" />
                  Remove lane
                </button>
              </div>
              <div className="flex items-center gap-3 text-[10px] text-[var(--bd-text-muted)]">
                <span>Zoom</span>
                <input
                  type="range"
                  min={0.5}
                  max={3}
                  step={0.1}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="hook-size-slider w-24"
                />
              </div>
            </div>
            <div className="overflow-x-auto p-3">
              <div
                ref={trackRef}
                className="relative select-none rounded-sm bg-[#0a0a0f] border border-[var(--bd-border)] overflow-hidden"
                style={{ width: trackWidth }}
                onClick={(e) => {
                  if (
                    draggingPlayheadRef.current ||
                    trimEdgeRef.current ||
                    clipDragRef.current ||
                    captionDragRef.current ||
                    captionTrimRef.current
                  ) {
                    return;
                  }
                  setTrimmingClipId(null);
                  setTrimmingCaptionId(null);
                  seekTimeline(timeFromClientX(e.clientX));
                }}
              >
                {/* Time ruler */}
                <div className="relative h-7 border-b border-[var(--bd-border)] bg-[var(--bd-surface)]">
                  <div
                    className="absolute inset-y-0 left-0 flex items-center justify-center border-r border-[var(--bd-border)] text-[9px] font-bold uppercase tracking-wider text-[var(--bd-text-faint)]"
                    style={{ width: LANE_GUTTER_PX }}
                  >
                    Time
                  </div>
                  {rulerTicks.map((t) => (
                    <div
                      key={`tick-${t}`}
                      className="absolute top-0 bottom-0"
                      style={{ left: LANE_GUTTER_PX + t * pps }}
                    >
                      <div className="h-full w-px bg-[#2a2a40]" />
                      <span className="absolute top-1 left-1 font-mono text-[9px] text-[var(--bd-text-faint)]">
                        {formatRulerLabel(t)}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Caption lane + video lanes */}
                <div
                  className="relative"
                  style={{
                    height: timelineBodyHeight,
                  }}
                >
                  {/* Caption / text overlay lane */}
                  <div
                    className="absolute left-0 right-0 border-b border-amber-500/20 bg-[var(--bd-accent)]/[0.04]"
                    style={{ top: 0, height: CAPTION_LANE_HEIGHT_PX }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedCaptionId(null);
                      seekTimeline(timeFromClientX(e.clientX));
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      const t = Math.max(0, timeFromClientX(e.clientX));
                      seekTimeline(t);
                      addCaptionAtPlayhead(t);
                    }}
                  >
                    <div
                      className="absolute inset-y-0 left-0 z-[15] flex items-center justify-center border-r border-[var(--bd-border)] bg-[var(--bd-surface)] text-[10px] font-bold text-amber-300/80 pointer-events-none"
                      style={{ width: LANE_GUTTER_PX }}
                    >
                      Aa
                    </div>
                    {rulerTicks.map((t) => (
                      <div
                        key={`grid-cap-${t}`}
                        className="pointer-events-none absolute top-0 bottom-0 w-px bg-[var(--bd-border-subtle)]"
                        style={{ left: LANE_GUTTER_PX + t * pps }}
                      />
                    ))}
                    {captions.length === 0 && (
                      <p className="pointer-events-none absolute inset-y-0 left-[64px] right-2 flex items-center text-[10px] text-[var(--bd-warning)]/40">
                        Double-click to add caption · or use Add caption
                      </p>
                    )}
                  </div>

                  {captions.map((caption) => {
                    const left = LANE_GUTTER_PX + caption.start * pps;
                    const width = Math.max(caption.duration * pps, 4);
                    const active = caption.id === selectedCaptionId;
                    const cropping = trimmingCaptionId === caption.id;
                    return (
                      <div
                        key={caption.id}
                        role="button"
                        tabIndex={0}
                        onPointerDown={(e) => onCaptionPointerDown(e, caption)}
                        onPointerMove={onCaptionPointerMove}
                        onPointerUp={onCaptionPointerUp}
                        onPointerCancel={onCaptionPointerUp}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedCaptionId(caption.id);
                          setSelectedClipIds([]);
                          setShowCaptionPanel(true);
                          seekTimeline(caption.start);
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          setSelectedCaptionId(caption.id);
                          setSelectedClipIds([]);
                          setTrimmingCaptionId(caption.id);
                          setShowCaptionPanel(true);
                        }}
                        className={`absolute rounded-md border text-left touch-none ${
                          cropping
                            ? 'border-amber-300 bg-[var(--bd-accent)]/40 z-[16] cursor-default ring-1 ring-amber-300/50'
                            : draggingCaptionId === caption.id
                              ? 'border-amber-300 bg-[var(--bd-accent)]/35 z-[20] cursor-grabbing'
                              : active
                                ? 'border-[var(--bd-warning)]/80 bg-[var(--bd-accent)]/30 z-[14] cursor-grab'
                                : 'border-amber-500/35 bg-[var(--bd-accent)]/20 z-[11] cursor-grab hover:border-[var(--bd-warning)]/60'
                        }`}
                        style={{
                          left,
                          width,
                          top: 6,
                          height: CAPTION_LANE_HEIGHT_PX - 12,
                        }}
                        title={
                          cropping
                            ? 'Drag ends to set caption length · Esc to exit'
                            : `${caption.text || 'Caption'} · click to edit · double-click to trim`
                        }
                      >
                        <div className="flex h-full items-center overflow-hidden px-2 pointer-events-none">
                          <p className="truncate text-[10px] font-semibold uppercase text-amber-50">
                            {caption.text || 'Caption'}
                          </p>
                        </div>
                        {cropping && (
                          <>
                            <div
                              className={`absolute inset-y-0 left-0 z-20 w-2.5 cursor-ew-resize touch-none ${
                                trimmingEdge === 'left'
                                  ? 'bg-amber-300/60'
                                  : 'bg-amber-300/30 hover:bg-amber-300/50'
                              }`}
                              onPointerDown={(e) =>
                                onCaptionTrimPointerDown(e, caption, 'left')
                              }
                              onPointerMove={onCaptionTrimPointerMove}
                              onPointerUp={onCaptionTrimPointerUp}
                              onPointerCancel={onCaptionTrimPointerUp}
                            />
                            <div
                              className={`absolute inset-y-0 right-0 z-20 w-2.5 cursor-ew-resize touch-none ${
                                trimmingEdge === 'right'
                                  ? 'bg-amber-300/60'
                                  : 'bg-amber-300/30 hover:bg-amber-300/50'
                              }`}
                              onPointerDown={(e) =>
                                onCaptionTrimPointerDown(e, caption, 'right')
                              }
                              onPointerMove={onCaptionTrimPointerMove}
                              onPointerUp={onCaptionTrimPointerUp}
                              onPointerCancel={onCaptionTrimPointerUp}
                            />
                          </>
                        )}
                      </div>
                    );
                  })}

                  {laneIndexes.map((lane) => {
                    const isDropTarget = dropLane === lane;
                    const top = laneTopPx(lane);
                    return (
                      <div
                        key={`lane-${lane}`}
                        className={`absolute left-0 right-0 border-b border-[var(--bd-border)] transition-colors ${
                          isDropTarget
                            ? 'bg-[var(--bd-accent-dim)] ring-1 ring-inset ring-[var(--bd-accent)]/50'
                            : 'bg-transparent'
                        }`}
                        style={{ top, height: LANE_HEIGHT_PX }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveLane(lane);
                          setSelectedCaptionId(null);
                          setSelectedClipIds([]);
                          seekTimeline(timeFromClientX(e.clientX));
                        }}
                        onDragOver={(e) => onLaneDragOver(e, lane)}
                        onDragLeave={() => {
                          setDropLane((current) => (current === lane ? null : current));
                        }}
                        onDrop={(e) => onLaneDrop(e, lane)}
                      >
                        <div
                          className={`absolute inset-y-0 left-0 z-[15] flex flex-col items-center justify-center gap-0.5 border-r border-[var(--bd-border)] text-[10px] font-bold ${
                            isDropTarget
                              ? 'bg-[var(--bd-accent)]/40 text-[var(--bd-text)]'
                              : mutedLanes.has(lane)
                                ? 'bg-[var(--bd-surface)] text-rose-400/80'
                                : 'bg-[var(--bd-surface)] text-[var(--bd-text-faint)]'
                          }`}
                          style={{ width: LANE_GUTTER_PX }}
                        >
                          <span className="pointer-events-none leading-none">
                            V{lane + 1}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleLaneMute(lane);
                            }}
                            className={`rounded p-0.5 transition ${
                              mutedLanes.has(lane)
                                ? 'text-rose-400 hover:text-rose-300'
                                : 'text-[var(--bd-text-faint)] hover:text-[var(--bd-text-muted)]'
                            }`}
                            title={
                              mutedLanes.has(lane)
                                ? `Unmute lane V${lane + 1}`
                                : `Mute lane V${lane + 1}`
                            }
                          >
                            {mutedLanes.has(lane) ? (
                              <VolumeX className="h-3 w-3" />
                            ) : (
                              <Volume2 className="h-3 w-3" />
                            )}
                          </button>
                        </div>

                        {rulerTicks.map((t) => (
                          <div
                            key={`grid-${lane}-${t}`}
                            className="pointer-events-none absolute top-0 bottom-0 w-px bg-[var(--bd-border-subtle)]"
                            style={{ left: LANE_GUTTER_PX + t * pps }}
                          />
                        ))}
                      </div>
                    );
                  })}

                  {/* Audio section header + lanes */}
                  <div
                    className="absolute left-0 right-0 z-[12] flex items-center border-y border-emerald-500/25 bg-emerald-950/40"
                    style={{
                      top: CAPTION_LANE_HEIGHT_PX + laneCount * LANE_HEIGHT_PX,
                      height: AUDIO_SECTION_HEADER_PX,
                    }}
                  >
                    <div
                      className="flex h-full items-center justify-center border-r border-emerald-500/20 text-[9px] font-bold uppercase tracking-wider text-emerald-300/90"
                      style={{ width: LANE_GUTTER_PX }}
                    >
                      Audio
                    </div>
                    <p className="px-2 text-[9px] text-emerald-200/50">
                      {templateMode
                        ? 'A lane: bumper MP3 + Dynamic MP3 for preview · Save bakes bumper only'
                        : 'Drop mp3 here · plays over muted video audio'}
                    </p>
                  </div>

                  {audioLaneIndexes.map((aIdx) => {
                    const lane = toAudioLane(aIdx);
                    const isDropTarget = dropLane === lane;
                    const top = laneTopPx(lane);
                    return (
                      <div
                        key={`audio-lane-${lane}`}
                        className={`absolute left-0 right-0 border-b border-emerald-900/40 transition-colors ${
                          isDropTarget
                            ? 'bg-emerald-600/25 ring-1 ring-inset ring-emerald-400/50'
                            : 'bg-emerald-950/20'
                        }`}
                        style={{ top, height: LANE_HEIGHT_PX }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveLane(lane);
                          setSelectedCaptionId(null);
                          setSelectedClipIds([]);
                          seekTimeline(timeFromClientX(e.clientX));
                        }}
                        onDragOver={(e) => onLaneDragOver(e, lane)}
                        onDragLeave={() => {
                          setDropLane((current) => (current === lane ? null : current));
                        }}
                        onDrop={(e) => onLaneDrop(e, lane)}
                      >
                        <div
                          className={`absolute inset-y-0 left-0 z-[15] flex flex-col items-center justify-center gap-0.5 border-r border-emerald-900/40 text-[10px] font-bold ${
                            isDropTarget
                              ? 'bg-emerald-600/40 text-emerald-50'
                              : mutedLanes.has(lane)
                                ? 'bg-[var(--bd-surface)] text-rose-400/80'
                                : 'bg-[var(--bd-surface)] text-emerald-500/80'
                          }`}
                          style={{ width: LANE_GUTTER_PX }}
                        >
                          <span className="pointer-events-none leading-none">
                            A{aIdx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleLaneMute(lane);
                            }}
                            className={`rounded p-0.5 transition ${
                              mutedLanes.has(lane)
                                ? 'text-rose-400 hover:text-rose-300'
                                : 'text-emerald-600 hover:text-emerald-300'
                            }`}
                            title={
                              mutedLanes.has(lane)
                                ? `Unmute lane A${aIdx + 1}`
                                : `Mute lane A${aIdx + 1}`
                            }
                          >
                            {mutedLanes.has(lane) ? (
                              <VolumeX className="h-3 w-3" />
                            ) : (
                              <Volume2 className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                        {rulerTicks.map((t) => (
                          <div
                            key={`grid-a-${lane}-${t}`}
                            className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#0f1612]"
                            style={{ left: LANE_GUTTER_PX + t * pps }}
                          />
                        ))}
                      </div>
                    );
                  })}

                  {/* Milestones across all lanes */}
                  {cutMarks.map((mark) => (
                    <div
                      key={`cut-${mark.time}`}
                      className="pointer-events-none absolute top-0 bottom-0 z-10"
                      style={{ left: mark.left }}
                    >
                      <div className="h-full w-px bg-amber-400/50" />
                      <span className="absolute top-1 left-1 rounded bg-[var(--bd-accent-dim)] px-1 py-0.5 text-[8px] font-bold uppercase tracking-wide text-[var(--bd-warning)]/90 border border-amber-500/25">
                        {mark.label}
                      </span>
                    </div>
                  ))}

                  {clipLayouts.map(({ clip, left, width, dur }) => {
                    const asset = assetMap.get(clip.assetId);
                    const active = selectedClipIds.includes(clip.id);
                    const cropping = trimmingClipId === clip.id;
                    const top = laneTopPx(clip.lane) + 8;
                    const onAudioTrack = isAudioLane(clip.lane);
                    return (
                      <div
                        key={clip.id}
                        role="button"
                        tabIndex={0}
                        onPointerDown={(e) => onClipPointerDown(e, clip)}
                        onPointerMove={onClipPointerMove}
                        onPointerUp={onClipPointerUp}
                        onPointerCancel={onClipPointerUp}
                        onClick={(e) => {
                          e.stopPropagation();
                          // Selection handled on pointer down (supports Ctrl/Cmd multi-select)
                          setActiveLane(clip.lane);
                          if (!(e.ctrlKey || e.metaKey)) {
                            seekTimeline(clip.start);
                          }
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          setSelectedClipIds([clip.id]);
                          setSelectedCaptionId(null);
                          setActiveLane(clip.lane);
                          setTrimmingClipId(clip.id);
                          setError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedClipIds([clip.id]);
                            setActiveLane(clip.lane);
                            seekTimeline(clip.start);
                          }
                        }}
                        className={`absolute rounded-sm border text-left touch-none ${
                          draggingAsset ? 'pointer-events-none' : ''
                        } ${
                          cropping
                            ? asset?.kind === 'audio'
                              ? 'border-[var(--bd-warning)] bg-emerald-600/45 z-[14] cursor-default ring-1 ring-[var(--bd-warning)]/40'
                              : 'border-[var(--bd-warning)] bg-[var(--bd-accent)]/50 z-[14] cursor-default ring-1 ring-[var(--bd-warning)]/40'
                            : draggingClipId === clip.id ||
                                (draggingClipId != null && active)
                              ? asset?.kind === 'audio'
                                ? 'border-emerald-400 bg-emerald-600/45 z-[20] cursor-grabbing ring-1 ring-emerald-400/50'
                                : 'border-[var(--bd-accent)] bg-[var(--bd-accent)]/45 z-[20] cursor-grabbing ring-1 ring-[var(--bd-accent)]/50'
                              : active
                                ? asset?.kind === 'audio'
                                  ? 'border-emerald-400 bg-emerald-600/45 z-[12] cursor-grab ring-1 ring-emerald-300/30'
                                  : 'border-[var(--bd-accent)] bg-[var(--bd-accent)]/45 z-[12] cursor-grab ring-1 ring-[var(--bd-accent)]/30'
                                : asset?.kind === 'audio'
                                  ? 'border-emerald-900/60 bg-emerald-950/40 hover:border-emerald-500/40 z-[8] cursor-grab'
                                  : 'border-[#2a2a40] bg-[#1a1a28] hover:border-[var(--bd-accent-border)] z-[8] cursor-grab'
                        }`}
                        style={{
                          left,
                          width,
                          top,
                          height: LANE_HEIGHT_PX - 16,
                        }}
                        title={
                          cropping
                            ? 'Drag the amber ends to crop · Esc to exit'
                            : `${asset?.name || 'Clip'} · Ctrl/Cmd+click to multi-select · double-click to crop`
                        }
                      >
                        <div className="flex h-full flex-col justify-between overflow-hidden px-2.5 py-1 pointer-events-none">
                          <div className="flex items-start justify-between gap-1">
                            <p className="truncate text-[10px] font-semibold text-[var(--bd-text)] flex items-center gap-1">
                              {asset?.kind === 'audio' ? (
                                <Music className="h-3 w-3 shrink-0 text-emerald-300" />
                              ) : null}
                              {asset?.name || 'Clip'}
                            </p>
                            <span
                              className={`shrink-0 rounded bg-black/40 px-1 font-mono text-[9px] ${
                                onAudioTrack ? 'text-emerald-200' : 'text-[var(--bd-accent)]'
                              }`}
                            >
                              {cropping
                                ? 'CROP'
                                : onAudioTrack
                                  ? `A${audioLaneIndex(clip.lane) + 1}`
                                  : `V${clip.lane + 1}`}
                            </span>
                          </div>
                          <p className="font-mono text-[9px] text-[var(--bd-text-muted)]">
                            {formatTimecode(dur)}
                            <span className="text-[var(--bd-text-faint)]"> @ </span>
                            {formatRulerLabel(clip.start)}
                          </p>
                        </div>

                        {cropping && (
                          <>
                            {/* Left crop handle */}
                            <div
                              className={`absolute inset-y-0 left-0 z-20 w-3 cursor-ew-resize touch-none ${
                                trimmingEdge === 'left' ? 'bg-amber-400/50' : 'bg-amber-400/25 hover:bg-amber-400/45'
                              }`}
                              onPointerDown={(e) =>
                                onTrimHandlePointerDown(
                                  e,
                                  clip,
                                  'left',
                                  asset?.duration || clip.outPoint
                                )
                              }
                              onPointerMove={onTrimHandlePointerMove}
                              onPointerUp={onTrimHandlePointerUp}
                              onPointerCancel={onTrimHandlePointerUp}
                              title="Drag to crop start"
                            >
                              <div className="absolute inset-y-1 left-0.5 w-1 rounded-full bg-amber-300 shadow" />
                            </div>
                            {/* Right crop handle */}
                            <div
                              className={`absolute inset-y-0 right-0 z-20 w-3 cursor-ew-resize touch-none ${
                                trimmingEdge === 'right' ? 'bg-amber-400/50' : 'bg-amber-400/25 hover:bg-amber-400/45'
                              }`}
                              onPointerDown={(e) =>
                                onTrimHandlePointerDown(
                                  e,
                                  clip,
                                  'right',
                                  asset?.duration || clip.outPoint
                                )
                              }
                              onPointerMove={onTrimHandlePointerMove}
                              onPointerUp={onTrimHandlePointerUp}
                              onPointerCancel={onTrimHandlePointerUp}
                              title="Drag to crop end"
                            >
                              <div className="absolute inset-y-1 right-0.5 w-1 rounded-full bg-amber-300 shadow" />
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}

                  {/* Draggable playhead spanning all lanes */}
                  <div
                    role="slider"
                    aria-label="Playhead"
                    aria-valuemin={0}
                    aria-valuemax={Math.max(totalDuration, 0)}
                    aria-valuenow={playhead}
                    tabIndex={0}
                    className="absolute top-0 bottom-0 z-30 cursor-ew-resize touch-none"
                    style={{
                      left: LANE_GUTTER_PX + playhead * pps,
                      width: 16,
                      marginLeft: -8,
                    }}
                    onPointerDown={onPlayheadPointerDown}
                    onPointerMove={onPlayheadPointerMove}
                    onPointerUp={onPlayheadPointerUp}
                    onPointerCancel={onPlayheadPointerUp}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowLeft') {
                        e.preventDefault();
                        seekTimeline(playhead - (e.shiftKey ? 1 : 0.1));
                      } else if (e.key === 'ArrowRight') {
                        e.preventDefault();
                        seekTimeline(playhead + (e.shiftKey ? 1 : 0.1));
                      }
                    }}
                  >
                    <div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-[var(--bd-accent)]" />
                    <div
                      className={`absolute top-0 left-1/2 -translate-x-1/2 rounded-sm bg-[var(--bd-accent)] shadow-lg shadow-[var(--bd-accent)]/40 ${
                        draggingPlayhead ? 'h-3 w-3' : 'h-2.5 w-2.5 rotate-45'
                      }`}
                    />
                    <div className="absolute bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-[var(--bd-accent-dim)] px-1 py-0.5 font-mono text-[9px] font-semibold text-[var(--bd-accent)] border border-[var(--bd-accent-border)]">
                      {formatTimecode(playhead)}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      <PublishPanel
        open={showPublishPanel}
        onClose={() => setShowPublishPanel(false)}
        caption={projectDescription}
        onCaptionChange={setProjectDescription}
        publishing={exporting}
        canPublish={clips.length > 0}
        onPublishTikTok={async ({ caption, privacy }) => {
          const blob = await exportSequence({ returnBlob: true });
          if (!(blob instanceof Blob) || blob.size < 1) {
            throw new Error('Could not render a video to post.');
          }
          const form = new FormData();
          const type = blob.type || 'video/mp4';
          const ext = type.includes('webm') ? 'webm' : 'mp4';
          form.append('file', blob, `braindance-${Date.now()}.${ext}`);
          form.append(
            'caption',
            caption.trim() || projectName || 'Braindance clip'
          );
          form.append('privacy', privacy);

          const poster = (
            process.env.NEXT_PUBLIC_CLIP_API_BASE_URL || ''
          ).replace(/\/+$/, '');
          // Direct to poster so large renders skip Vercel's body limit.
          // Poster resolves the creator from the Authorization Bearer JWT.
          const url = poster
            ? `${poster}/api/creator-connections/tiktok/publish-upload`
            : '/api/tiktok/publish-upload';
          const res = await fetch(url, {
            method: 'POST',
            body: form,
            headers: await authHeaders(),
          });
          const text = await res.text().catch(() => '');
          let data: {
            success?: boolean;
            error?: string;
            detail?: string;
            note?: string;
            publish_id?: string;
            privacy_level?: string;
          } = {};
          try {
            data = text ? JSON.parse(text) : {};
          } catch {
            throw new Error(
              res.status === 413 || /^Request Entity/i.test(text)
                ? 'Rendered video is too large to publish through the web app.'
                : text.slice(0, 200) || 'TikTok publish failed'
            );
          }
          if (!res.ok || data.success === false) {
            throw new Error(
              data.error || data.detail || 'TikTok publish failed'
            );
          }
          setProjectStatus(
            data.note ||
              `Posted to TikTok (${data.privacy_level || privacy}).${
                data.publish_id ? ` id: ${data.publish_id}` : ''
              }`
          );
        }}
      />
    </div>
  );
}
