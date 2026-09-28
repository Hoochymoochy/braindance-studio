export type Platform = 'youtube' | 'instagram' | 'tiktok';

export type PostStatus = 'pending' | 'processing' | 'success' | 'failed' | 'uncertain';

export type CandidateStatus =
  | 'previewing'
  | 'awaiting_review'
  | 'approved'
  | 'rejected_clip'
  | 'rejected_caption'
  | 'rendering'
  | 'queued'
  | 'failed';

export type LifecycleStatus = 'scheduled' | 'queued' | 'publishing' | 'posted' | 'failed';

export interface Channel {
  id: string;
  clip_id: string;
  platform: Platform;
  status: PostStatus;
  post_url: string | null;
  error_message: string | null;
  posted_at: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface Clip {
  id: string;
  youtube_url: string;
  youtube_video_id?: string | null;
  title: string | null;
  start_time: string | null;
  end_time: string | null;
  storage_url: string | null;
  posted: boolean;
  scheduled_at: string | null;
  caption?: string | null;
  tags?: string[] | null;
  platforms?: string[] | null;
  created_at: string;
  updated_at: string;
  channels: Channel[];
  lifecycle?: LifecycleStatus;
  poster_file_exists?: boolean;
  video_url?: string | null;
}

export interface SourceComment {
  text: string;
  author?: string;
  likes?: number;
  like_count?: number;
  entry_timestamp?: string;
  entry_seconds?: number;
  comment_id?: string;
}

/** Timestamped / clustered comment moment from Manual Clip Studio scan. */
export interface StudioCommentMoment {
  rank: number;
  text: string;
  like_count: number;
  likes: number;
  likes_label?: string;
  likes_peak?: number;
  author?: string | null;
  comment_id?: string;
  entry_seconds?: number;
  entry_timestamp: string;
  end_timestamp: string;
  duration_sec: number;
  cluster_size?: number;
  comments?: SourceComment[];
}

export interface DiscoveryCandidate {
  id: string;
  discovery_run_id?: string | null;
  youtube_url: string;
  start_time: string | null;
  end_time: string | null;
  title: string | null;
  caption: string | null;
  source_comments?: SourceComment[] | null;
  preview_path?: string | null;
  preview_url: string | null;
  segment_path?: string | null;
  status: CandidateStatus;
  decline_reason?: string | null;
  clip_id?: string | null;
  scheduled_at?: string | null;
  error_message?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlatformConnection {
  connected: boolean;
  label: string;
  can_connect?: boolean;
  detail?: string;
  error?: string;
}

export interface ConnectionsState {
  youtube: boolean;
  instagram: boolean;
  tiktok: boolean;
  all_connected: boolean;
  supabase_connected: boolean;
  api_connected: boolean;
  platforms?: Record<string, PlatformConnection>;
}

