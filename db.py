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
from datetime import datetime, timezone
from typing import Any

from dotenv import load_dotenv

load_dotenv()

_client = None


def extract_youtube_video_id(url: str) -> str | None:
    """Return the YouTube video id from common URL shapes, or None."""
    if not url or not url.strip():
        return None
    raw = url.strip()
    try:
        parsed = urllib.parse.urlparse(raw)
        host = (parsed.netloc or "").lower().replace("www.", "")
        path = parsed.path or ""
        qs = urllib.parse.parse_qs(parsed.query or "")

        if host in ("youtube.com", "m.youtube.com", "music.youtube.com"):
            # Prefer ?v= even on typo paths like /cwatch
            if "v" in qs and qs["v"]:
                return qs["v"][0]
            # /shorts/VIDEO_ID or /embed/VIDEO_ID or /live/VIDEO_ID
            m = re.match(r"^/(shorts|embed|live)/([A-Za-z0-9_-]{6,})", path)
            if m:
                return m.group(2)
        if host == "youtu.be":
            vid = path.lstrip("/").split("/")[0]
            if vid:
                return vid
    except Exception:
        pass
    return None


def normalize_youtube_url(url: str) -> str:
    """Canonical form so watch / youtu.be / shorts URLs for the same video match."""
    vid = extract_youtube_video_id(url)
    if vid:
        return f"https://www.youtube.com/watch?v={vid}"
    return (url or "").strip()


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

    query = client.table("clips").select(
        "id, youtube_url, youtube_video_id, title, start_time, end_time, "
        "storage_url, posted, scheduled_at, created_at"
    )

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


def parse_scheduled_at(value: Any) -> str | None:
    """
    Accept ISO datetime string, or None / '' / 'now' meaning immediate (store null).
    Returns ISO timestamptz string for Supabase, or None for immediate.
    """
    if value is None:
        return None
    if isinstance(value, datetime):
        dt = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
        return dt.isoformat()

    text = str(value).strip()
    if not text or text.lower() in ("now", "immediate", "asap"):
        return None

    # datetime-local from browsers: 2026-09-17T18:30
    if re.match(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$", text):
        text = text + ":00"
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            # Treat naive local-looking values as UTC for the queue worker
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.isoformat()
    except ValueError:
        raise ValueError(f"Invalid scheduled_at value: {value!r}")


def save_clip(
    *,
    youtube_url: str,
    storage_url: str | None = None,
    title: str | None = None,
    start_time: str | None = None,
    end_time: str | None = None,
    scheduled_at: Any = None,
    platforms: list[str] | None = None,
) -> dict[str, Any]:
    """
    Insert a clip row and pending channel rows for the remote posting queue.
    Does not upload/post — another server will pick these up.
    """
    client = get_supabase()
    if client is None:
        raise RuntimeError(
            "Supabase is not configured. Set SUPABASE_URL and "
            "SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_ANON_KEY) in .env"
        )

    normalized = normalize_youtube_url(youtube_url)
    video_id = extract_youtube_video_id(youtube_url)
    sched = parse_scheduled_at(scheduled_at)

    row = {
        "youtube_url": normalized,
        "youtube_video_id": video_id,
        "title": title or None,
        "start_time": start_time or None,
        "end_time": end_time or None,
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
