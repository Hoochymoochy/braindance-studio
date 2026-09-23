#!/usr/bin/env python3
"""
db.py — Supabase helpers for clips / channels.

Requires in .env:
  SUPABASE_URL=https://xxxx.supabase.co
  SUPABASE_SERVICE_ROLE_KEY=...   (preferred for this local studio)
  # or SUPABASE_ANON_KEY=...
"""

from __future__ import annotations

import os
import re
import urllib.parse
from datetime import datetime, timedelta, timezone
from typing import Any

from dotenv import load_dotenv

load_dotenv()

_client = None

_YOUTUBE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
_DEFAULT_CLIP_START = "00:00:00"
_DEFAULT_CLIP_END = "00:00:05"
_RENDER_SENTINEL_END = "99:59:59"


def is_local_media_path(value: str | None) -> bool:
    """True when the string looks like a local file path, not a YouTube URL."""
    if not value or not str(value).strip():
        return False
    if extract_youtube_video_id(value):
        return False
    raw = str(value).strip().replace("\\", "/")
    lowered = raw.lower()
    if lowered.startswith(("http://", "https://", "//")):
        return False
    if lowered.endswith((".mp4", ".mkv", ".webm", ".mov", ".m4a", ".mp3")):
        return True
    if "workspace/" in lowered or lowered.startswith(("./", "../")):
        return True
    if os.path.isfile(raw) or os.path.isfile(value):
        return True
    return False


def extract_youtube_video_id(url: str | None) -> str | None:
    """Return the YouTube video id from common URL shapes, or None."""
    if not url or not str(url).strip():
        return None
    raw = str(url).strip()

    # Render/local paths must never be treated as video ids.
    lowered = raw.replace("\\", "/").lower()
    if lowered.endswith((".mp4", ".mkv", ".webm", ".mov")) and "youtu" not in lowered:
        return None
    if _YOUTUBE_ID_RE.match(raw):
        return raw

    if not re.match(r"^[a-z][a-z0-9+.-]*://", raw, re.I):
        if raw.startswith("//"):
            raw = "https:" + raw
        elif "youtu" in raw.lower():
            raw = "https://" + raw.lstrip("/")

    try:
        parsed = urllib.parse.urlparse(raw)
        host = (parsed.netloc or "").lower()
        if host.startswith("www."):
            host = host[4:]
        path = parsed.path or ""
        qs = urllib.parse.parse_qs(parsed.query or "")

        youtube_hosts = (
            "youtube.com",
            "m.youtube.com",
            "music.youtube.com",
            "youtube-nocookie.com",
        )
        if host in youtube_hosts:
            if "v" in qs and qs["v"]:
                vid = (qs["v"][0] or "").strip()
                return vid or None
            m = re.match(r"^/(shorts|embed|live|v|watch)/([A-Za-z0-9_-]{6,})", path)
            if m:
                return m.group(2)
        if host == "youtu.be":
            vid = path.lstrip("/").split("/")[0]
            if vid:
                return vid
    except Exception:
        pass
    return None


def normalize_youtube_url(url: str | None) -> str:
    """Canonical form so watch / youtu.be / shorts URLs for the same video match."""
    vid = extract_youtube_video_id(url)
    if vid:
        return f"https://www.youtube.com/watch?v={vid}"
    text = (url or "").strip()
    if is_local_media_path(text):
        return text.replace("\\", "/")
    return text


def is_valid_clip_source(url: str | None) -> bool:
    """True for a YouTube URL/id or an existing local media file."""
    text = (url or "").strip()
    if not text:
        return False
    if extract_youtube_video_id(text):
        return True
    if is_local_media_path(text):
        return os.path.isfile(text) or os.path.isfile(text.replace("/", os.sep))
    return False


def parse_timestamp_seconds(value: Any) -> float | None:
    """Parse HH:MM:SS, MM:SS, seconds, or 1h2m3s into total seconds."""
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None

    clock = re.fullmatch(
        r"(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?",
        text,
        re.I,
    )
    if clock and any(clock.groups()):
        hours = int(clock.group(1) or 0)
        minutes = int(clock.group(2) or 0)
        seconds = float(clock.group(3) or 0)
        return hours * 3600 + minutes * 60 + seconds

    if re.fullmatch(r"\d+(?:\.\d+)?", text):
        return float(text)

    parts = text.replace(";", ":").split(":")
    try:
        nums = [float(p) for p in parts]
    except ValueError:
        return None
    if len(nums) == 3:
        return nums[0] * 3600 + nums[1] * 60 + nums[2]
    if len(nums) == 2:
        return nums[0] * 60 + nums[1]
    if len(nums) == 1:
        return nums[0]
    return None


def normalize_clip_timestamp(value: Any) -> str | None:
    """Store clip times as HH:MM:SS. Returns None for empty/invalid values."""
    secs = parse_timestamp_seconds(value)
    if secs is None or secs < 0:
        return None
    total = int(round(secs))
    hours, rem = divmod(total, 3600)
    minutes, seconds = divmod(rem, 60)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d}"


def is_render_sentinel_window(start: str | None, end: str | None) -> bool:
    """True for internal ffmpeg windows used after a segment is already cut."""
    return (
        normalize_clip_timestamp(start) == _DEFAULT_CLIP_START
        and normalize_clip_timestamp(end) == _RENDER_SENTINEL_END
    )


def looks_like_form_default_window(start: str | None, end: str | None) -> bool:
    """True for the studio form defaults (00:00:00 → 00:00:05)."""
    return (
        normalize_clip_timestamp(start) == _DEFAULT_CLIP_START
        and normalize_clip_timestamp(end) == _DEFAULT_CLIP_END
    )


def title_from_render_filename(path: str | None) -> str | None:
    """Best-effort title from clip_azyr_junction_2.mp4 → AZYR JUNCTION 2."""
    name = os.path.splitext(os.path.basename(path or ""))[0]
    if not name:
        return None
    name = re.sub(r"_(fullscreen|blur|compare)$", "", name, flags=re.I)
    name = re.sub(r"^clip_", "", name, flags=re.I)
    name = re.sub(r"[_]+", " ", name).strip()
    if not name or name.lower() in {"dj clip", "dj_clip", "raw segment"}:
        return None
    return name.upper()


def get_supabase():
    """Lazy-init Supabase client. Returns None if env is not configured."""
    global _client
    if _client is not None:
        return _client

    url = os.environ.get("SUPABASE_URL", "").strip()
    key = (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
        or os.environ.get("SUPABASE_ANON_KEY", "").strip()
    )
    if not url or not key:
        return None

    try:
        from supabase import create_client
    except ImportError as e:
        raise RuntimeError(
            "supabase package not installed. Run: pip install supabase"
        ) from e

    _client = create_client(url, key)
    return _client


def is_configured() -> bool:
    try:
        return get_supabase() is not None
    except Exception:
        return False


CLIP_SELECT = (
    "id, youtube_url, youtube_video_id, title, caption, tags, "
    "start_time, end_time, storage_url, posted, scheduled_at, created_at, updated_at, "
    "channels(id, platform, status, post_url, error_message, posted_at)"
)

ALLOWED_PLATFORMS = ("youtube", "instagram", "tiktok")
ALLOWED_CHANNEL_STATUSES = ("pending", "success", "failed")
_UNSET = object()

LIFECYCLE_LABELS = {
    "needs_video": "Needs video",
    "queued": "Queued",
    "scheduled": "Scheduled",
    "partial": "Partial",
    "posted": "Posted",
    "failed": "Failed",
}


def find_clips_by_youtube_url(url: str) -> list[dict[str, Any]]:
    """
    Find existing clips that share this YouTube source.
    Matches on youtube_video_id when possible, else exact normalized youtube_url.
    """
    client = get_supabase()
    if client is None:
        return []

    normalized = normalize_youtube_url(url)
    video_id = extract_youtube_video_id(url)

    query = client.table("clips").select(CLIP_SELECT)

    if video_id:
        result = (
            query.eq("youtube_video_id", video_id)
            .order("created_at", desc=True)
            .execute()
        )
    else:
        result = (
            query.eq("youtube_url", normalized)
            .order("created_at", desc=True)
            .execute()
        )

    return list(result.data or [])


def get_clip_by_id(clip_id: str) -> dict[str, Any] | None:
    """Fetch a single clip by UUID, including channel rows when available."""
    client = get_supabase()
    if client is None:
        return None

    clean = (clip_id or "").strip()
    if not clean:
        return None

    result = (
        client.table("clips")
        .select(CLIP_SELECT)
        .eq("id", clean)
        .limit(1)
        .execute()
    )
    if result.data:
        return result.data[0]
    return None


def parse_scheduled_at(value: Any) -> str | None:
    """
    Accept ISO datetime string, or None / '' / 'now' meaning immediate (store null).
    Returns ISO timestamptz string (UTC) for Supabase, or None for immediate.

    Browser datetime-local values have no timezone (e.g. 2026-09-17T21:32).
    Those are treated as the *machine's local time*, then converted to UTC.
    """
    if value is None:
        return None
    if isinstance(value, datetime):
        dt = value if value.tzinfo else value.astimezone()
        return dt.astimezone(timezone.utc).isoformat()

    text = str(value).strip()
    if not text or text.lower() in ("now", "immediate", "asap"):
        return None

    # datetime-local from browsers: 2026-09-17T18:30
    if re.match(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$", text):
        text = text + ":00"
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            # Naive = user's local wall clock from datetime-local
            local_tz = datetime.now().astimezone().tzinfo
            dt = dt.replace(tzinfo=local_tz)
        return dt.astimezone(timezone.utc).isoformat()
    except ValueError:
        raise ValueError(f"Invalid scheduled_at value: {value!r}")


def _normalize_tags(tags: Any) -> list[str] | None:
    """Accept list or comma-separated string; return clean list or None."""
    if tags is None:
        return None
    if isinstance(tags, str):
        items = [t.strip().lstrip("#") for t in tags.split(",") if t.strip()]
    elif isinstance(tags, (list, tuple)):
        items = [str(t).strip().lstrip("#") for t in tags if str(t).strip()]
    else:
        return None
    return items or None


def save_clip(
    *,
    youtube_url: str,
    storage_url: str | None = None,
    title: str | None = None,
    caption: str | None = None,
    tags: Any = None,
    start_time: str | None = None,
    end_time: str | None = None,
    scheduled_at: Any = None,
    platforms: list[str] | None = None,
) -> dict[str, Any]:
    """
    Insert a clip row and pending channel rows for the remote posting queue.
    Video bytes are uploaded separately to the poster backend.
    """
    client = get_supabase()
    if client is None:
        raise RuntimeError(
            "Supabase is not configured. Set SUPABASE_URL and "
            "SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_ANON_KEY) in .env"
        )

    normalized = normalize_youtube_url(youtube_url)
    video_id = extract_youtube_video_id(youtube_url)
    # Render outputs must not land in youtube_url — that column is the source video.
    if is_local_media_path(normalized) and not video_id:
        if re.search(r"(^|/)workspace/(renders|previews|posted)/", normalized.replace("\\", "/")):
            normalized = ""
            video_id = None
    if not normalized:
        # Column is NOT NULL; empty string means local-only / unknown source.
        normalized = ""
    sched = parse_scheduled_at(scheduled_at)
    tag_list = _normalize_tags(tags)
    start_norm = normalize_clip_timestamp(start_time)
    end_norm = normalize_clip_timestamp(end_time)
    if end_norm == _RENDER_SENTINEL_END:
        end_norm = None

    row = {
        "youtube_url": normalized,
        "youtube_video_id": video_id,
        "title": (title or "").strip() or None,
        "caption": (caption or "").strip() or None,
        "tags": tag_list,
        "start_time": start_norm,
        "end_time": end_norm,
        "storage_url": storage_url or None,
        "posted": False,
        "scheduled_at": sched,
    }

    clip_result = client.table("clips").insert(row).execute()
    if not clip_result.data:
        raise RuntimeError("Failed to insert clip row into Supabase.")
    clip = clip_result.data[0]
    clip_id = clip["id"]

    allowed = {"youtube", "instagram", "tiktok"}
    platforms = [p.lower().strip() for p in (platforms or []) if p]
    platforms = [p for p in platforms if p in allowed]
    if not platforms:
        platforms = ["youtube", "instagram", "tiktok"]

    channel_rows = [
        {
            "clip_id": clip_id,
            "platform": p,
            "status": "pending",
        }
        for p in platforms
    ]
    channels_result = client.table("channels").insert(channel_rows).execute()

    return {
        "clip": clip,
        "channels": list(channels_result.data or []),
    }


def update_clip_storage_url(clip_id: str, storage_url: str) -> dict[str, Any]:
    """Point a clip row at the backend-stored video path after upload."""
    client = get_supabase()
    if client is None:
        raise RuntimeError("Supabase is not configured.")

    result = (
        client.table("clips")
        .update({"storage_url": storage_url})
        .eq("id", clip_id)
        .execute()
    )
    if not result.data:
        raise RuntimeError(f"Failed to update storage_url for clip {clip_id}.")
    return result.data[0]


def list_clips(limit: int = 300) -> list[dict[str, Any]]:
    """Return recent clips with nested channel rows, newest first."""
    client = get_supabase()
    if client is None:
        return []

    result = (
        client.table("clips")
        .select(CLIP_SELECT)
        .order("created_at", desc=True)
        .limit(max(1, min(int(limit), 1000)))
        .execute()
    )
    return list(result.data or [])


def _parse_iso_dt(value: Any) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def _is_future_schedule(scheduled_at: Any) -> bool:
    dt = _parse_iso_dt(scheduled_at)
    if dt is None:
        return False
    return dt > datetime.now(timezone.utc)


def derive_lifecycle(clip: dict[str, Any]) -> str:
    """
    Compute a single UI status from posted + per-platform channel rows.

    posted      — every channel succeeded
    partial     — mix of success and failed/pending (including mid-post)
    failed      — every channel failed
    needs_video — no storage_url yet
    scheduled   — queued for a future time
    queued      — ready for the worker (or waiting to be picked up)
    """
    channels = clip.get("channels") or []
    statuses = [str(c.get("status") or "pending") for c in channels]
    n_success = sum(1 for s in statuses if s == "success")
    n_failed = sum(1 for s in statuses if s == "failed")
    n_pending = sum(1 for s in statuses if s == "pending")
    n = len(statuses)
    has_video = bool(clip.get("storage_url"))

    if n and n_success == n:
        return "posted"
    if n_success > 0 and (n_failed > 0 or n_pending > 0):
        return "partial"
    if n and n_failed == n:
        return "failed"
    if not has_video:
        return "needs_video"
    if _is_future_schedule(clip.get("scheduled_at")):
        return "scheduled"
    return "queued"


def enrich_clip(clip: dict[str, Any] | None) -> dict[str, Any] | None:
    """Attach derived lifecycle fields used by the queue UI."""
    if not clip:
        return None

    channels = list(clip.get("channels") or [])
    channels.sort(
        key=lambda c: ALLOWED_PLATFORMS.index(c.get("platform"))
        if c.get("platform") in ALLOWED_PLATFORMS
        else 99
    )

    counts = {"pending": 0, "success": 0, "failed": 0, "total": len(channels)}
    for ch in channels:
        status = str(ch.get("status") or "pending")
        if status in counts:
            counts[status] += 1

    lifecycle = derive_lifecycle(clip)
    scheduled_future = _is_future_schedule(clip.get("scheduled_at"))
    due = (
        not clip.get("posted")
        and bool(clip.get("storage_url"))
        and counts["pending"] > 0
        and not scheduled_future
    )

    out = dict(clip)
    out["channels"] = channels
    out["lifecycle"] = lifecycle
    out["lifecycle_label"] = LIFECYCLE_LABELS.get(lifecycle, lifecycle)
    out["channel_counts"] = counts
    out["is_scheduled"] = scheduled_future
    out["is_due"] = due
    out["has_video"] = bool(clip.get("storage_url"))
    out["in_progress"] = lifecycle in ("queued", "scheduled", "needs_video") or (
        lifecycle == "partial" and counts["pending"] > 0
    )
    return out


def lifecycle_counts(clips: list[dict[str, Any]]) -> dict[str, int]:
    counts = {
        "all": len(clips),
        "in_progress": 0,
        "queued": 0,
        "scheduled": 0,
        "needs_video": 0,
        "partial": 0,
        "posted": 0,
        "failed": 0,
    }
    for clip in clips:
        life = clip.get("lifecycle") or derive_lifecycle(clip)
        if life in counts:
            counts[life] += 1
        if clip.get("in_progress") or life in ("queued", "scheduled", "needs_video") or (
            life == "partial" and (clip.get("channel_counts") or {}).get("pending", 0) > 0
        ):
            counts["in_progress"] += 1
    return counts


def update_clip(
    clip_id: str,
    *,
    posted: bool | None = None,
    scheduled_at: Any = _UNSET,
) -> dict[str, Any]:
    """Update overall queue flags on a clip row."""
    client = get_supabase()
    if client is None:
        raise RuntimeError("Supabase is not configured.")

    payload: dict[str, Any] = {}
    if posted is not None:
        payload["posted"] = bool(posted)
    if scheduled_at is not _UNSET:
        payload["scheduled_at"] = parse_scheduled_at(scheduled_at)

    if not payload:
        existing = get_clip_by_id(clip_id)
        if not existing:
            raise RuntimeError(f"Clip {clip_id} was not found.")
        return existing

    result = (
        client.table("clips")
        .update(payload)
        .eq("id", clip_id)
        .execute()
    )
    if not result.data:
        raise RuntimeError(f"Failed to update clip {clip_id}.")
    updated = get_clip_by_id(clip_id)
    return updated or result.data[0]


def update_channel_status(
    channel_id: str,
    status: str,
    *,
    post_url: str | None = _UNSET,
    error_message: str | None = _UNSET,
) -> dict[str, Any]:
    """Set a platform row to pending / success / failed."""
    client = get_supabase()
    if client is None:
        raise RuntimeError("Supabase is not configured.")

    clean_status = (status or "").strip().lower()
    if clean_status not in ALLOWED_CHANNEL_STATUSES:
        raise ValueError(f"Invalid channel status: {status!r}")

    payload: dict[str, Any] = {"status": clean_status}
    if clean_status == "pending":
        payload["error_message"] = None
        payload["posted_at"] = None
        if post_url is _UNSET:
            payload["post_url"] = None
    elif clean_status == "success":
        payload["posted_at"] = datetime.now(timezone.utc).isoformat()
        payload["error_message"] = None
    elif clean_status == "failed":
        if error_message is _UNSET:
            payload["error_message"] = "Marked failed from queue UI"
        else:
            payload["error_message"] = (error_message or "Unknown error")[:2000]

    if post_url is not _UNSET:
        payload["post_url"] = post_url
    if error_message is not _UNSET and clean_status != "success":
        payload["error_message"] = (
            None if error_message is None else str(error_message)[:2000]
        )

    result = (
        client.table("channels")
        .update(payload)
        .eq("id", channel_id)
        .execute()
    )
    if not result.data:
        raise RuntimeError(f"Failed to update channel {channel_id}.")
    return result.data[0]


def reset_channels(
    clip_id: str,
    *,
    platforms: list[str] | None = None,
    from_statuses: list[str] | None = None,
) -> list[dict[str, Any]]:
    """
    Set matching channel rows back to pending so the worker will retry them.
    Returns the updated channel rows.
    """
    clip = get_clip_by_id(clip_id)
    if not clip:
        raise RuntimeError(f"Clip {clip_id} was not found.")

    wanted_platforms = None
    if platforms:
        wanted_platforms = {
            p.lower().strip()
            for p in platforms
            if p and p.lower().strip() in ALLOWED_PLATFORMS
        }

    wanted_statuses = None
    if from_statuses:
        wanted_statuses = {s.lower().strip() for s in from_statuses if s}

    updated: list[dict[str, Any]] = []
    for ch in clip.get("channels") or []:
        platform = (ch.get("platform") or "").lower()
        status = (ch.get("status") or "").lower()
        if wanted_platforms is not None and platform not in wanted_platforms:
            continue
        if wanted_statuses is not None and status not in wanted_statuses:
            continue
        updated.append(update_channel_status(ch["id"], "pending"))
    return updated


def delete_clip(clip_id: str) -> dict[str, Any] | None:
    """Delete a clip row. Channel rows cascade via FK."""
    client = get_supabase()
    if client is None:
        raise RuntimeError("Supabase is not configured.")

    existing = get_clip_by_id(clip_id)
    if not existing:
        return None

    client.table("clips").delete().eq("id", clip_id).execute()
    return existing


# ---------------------------------------------------------------------------
# Discovery review candidates + schedule buffer
# ---------------------------------------------------------------------------

DISCOVERY_CANDIDATE_STATUSES = (
    "previewing",
    "awaiting_review",
    "approved",
    "rejected_clip",
    "rejected_caption",
    "rendering",
    "queued",
    "failed",
)

DEFAULT_POST_BUFFER_HOURS = float(os.environ.get("POST_BUFFER_HOURS", "2") or "2")


def next_scheduled_at(
    *,
    buffer_hours: float | None = None,
    now: datetime | None = None,
) -> str:
    """
    Next open post slot: max(now, latest future/queued scheduled_at) + buffer.

    Used by discovery approve so posts are spaced ~POST_BUFFER_HOURS apart.
    """
    hours = DEFAULT_POST_BUFFER_HOURS if buffer_hours is None else float(buffer_hours)
    hours = max(0.0, hours)
    buffer = timedelta(hours=hours)
    anchor = now or datetime.now(timezone.utc)
    if anchor.tzinfo is None:
        anchor = anchor.replace(tzinfo=timezone.utc)
    else:
        anchor = anchor.astimezone(timezone.utc)

    latest = anchor
    client = get_supabase()
    if client is not None:
        try:
            # Pull recent clips and compute the furthest schedule / recent post in Python
            # (avoids fragile PostgREST null-filter chaining across client versions).
            rows = (
                client.table("clips")
                .select("scheduled_at, updated_at, posted")
                .order("created_at", desc=True)
                .limit(100)
                .execute()
            )
            for row in rows.data or []:
                sched = _parse_iso_dt(row.get("scheduled_at"))
                if sched and sched > latest:
                    latest = sched
                if row.get("posted"):
                    posted_at = _parse_iso_dt(row.get("updated_at"))
                    if (
                        posted_at
                        and (anchor - posted_at) <= buffer * 2
                        and posted_at > latest - buffer
                    ):
                        latest = max(latest, posted_at)
        except Exception as exc:
            print(f"  [WARN] next_scheduled_at lookup failed: {exc}")

    slot = max(latest, anchor) + buffer
    return slot.isoformat()


def insert_discovery_candidate(
    *,
    youtube_url: str,
    discovery_run_id: str | None = None,
    start_time: str | None = None,
    end_time: str | None = None,
    title: str | None = None,
    caption: str | None = None,
    source_comments: list[dict[str, Any]] | None = None,
    preview_path: str | None = None,
    preview_url: str | None = None,
    segment_path: str | None = None,
    status: str = "previewing",
) -> dict[str, Any]:
    """Insert a discovery_candidates row."""
    client = get_supabase()
    if client is None:
        raise RuntimeError("Supabase is not configured.")

    clean_status = (status or "previewing").strip().lower()
    if clean_status not in DISCOVERY_CANDIDATE_STATUSES:
        raise ValueError(f"Invalid discovery candidate status: {status!r}")

    row = {
        "discovery_run_id": discovery_run_id,
        "youtube_url": normalize_youtube_url(youtube_url),
        "start_time": normalize_clip_timestamp(start_time),
        "end_time": normalize_clip_timestamp(end_time),
        "title": (title or "").strip() or None,
        "caption": (caption or "").strip() or None,
        "source_comments": source_comments or [],
        "preview_path": preview_path,
        "preview_url": preview_url,
        "segment_path": segment_path,
        "status": clean_status,
    }
    result = client.table("discovery_candidates").insert(row).execute()
    if not result.data:
        raise RuntimeError("Failed to insert discovery_candidates row.")
    return result.data[0]


def update_discovery_candidate(
    candidate_id: str,
    **fields: Any,
) -> dict[str, Any]:
    """Patch a discovery_candidates row. Pass only fields to change."""
    client = get_supabase()
    if client is None:
        raise RuntimeError("Supabase is not configured.")

    payload: dict[str, Any] = {}
    allowed = {
        "caption",
        "title",
        "preview_path",
        "preview_url",
        "segment_path",
        "status",
        "decline_reason",
        "clip_id",
        "scheduled_at",
        "error_message",
        "source_comments",
        "start_time",
        "end_time",
    }
    for key, value in fields.items():
        if key not in allowed:
            continue
        if key == "status" and value is not None:
            clean = str(value).strip().lower()
            if clean not in DISCOVERY_CANDIDATE_STATUSES:
                raise ValueError(f"Invalid discovery candidate status: {value!r}")
            payload["status"] = clean
        elif key == "scheduled_at":
            payload["scheduled_at"] = parse_scheduled_at(value) if value is not None else None
        elif key in ("start_time", "end_time"):
            payload[key] = normalize_clip_timestamp(value)
        else:
            payload[key] = value

    if not payload:
        existing = get_discovery_candidate(candidate_id)
        if not existing:
            raise RuntimeError(f"Discovery candidate {candidate_id} was not found.")
        return existing

    payload["updated_at"] = datetime.now(timezone.utc).isoformat()
    result = (
        client.table("discovery_candidates")
        .update(payload)
        .eq("id", candidate_id)
        .execute()
    )
    if not result.data:
        raise RuntimeError(f"Failed to update discovery candidate {candidate_id}.")
    return result.data[0]


def get_discovery_candidate(candidate_id: str) -> dict[str, Any] | None:
    client = get_supabase()
    if client is None:
        return None
    result = (
        client.table("discovery_candidates")
        .select("*")
        .eq("id", candidate_id)
        .limit(1)
        .execute()
    )
    rows = list(result.data or [])
    return rows[0] if rows else None


def list_discovery_candidates(
    *,
    status: str | list[str] | None = "awaiting_review",
    limit: int = 50,
) -> list[dict[str, Any]]:
    client = get_supabase()
    if client is None:
        return []

    query = client.table("discovery_candidates").select("*")
    if status is not None:
        if isinstance(status, str):
            query = query.eq("status", status)
        else:
            query = query.in_("status", list(status))
    result = (
        query.order("created_at", desc=False)
        .limit(max(1, min(int(limit), 200)))
        .execute()
    )
    return list(result.data or [])
