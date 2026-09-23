#!/usr/bin/env python3
"""Approve / decline discovery review candidates."""

from __future__ import annotations

import os
import re
import uuid
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
RENDERS_DIR = ROOT / "workspace" / "renders"

from db import (
    get_discovery_candidate,
    next_scheduled_at,
    update_discovery_candidate,
)
from discovery_worker import render_full
from ollama_caption import rewrite_caption_with_ollama


def _safe_stem(text: str, *, fallback: str = "clip") -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "_", (text or "").strip())[:40].strip("_")
    return cleaned or fallback


def _extra_comments_from_candidate(candidate: dict[str, Any]) -> tuple[str, list[str]]:
    comments = candidate.get("source_comments") or []
    if not isinstance(comments, list):
        comments = []
    texts = [str(c.get("text") or "").strip() for c in comments if isinstance(c, dict)]
    texts = [t for t in texts if t]
    primary = texts[0] if texts else (candidate.get("caption") or "")
    return primary, texts


def regenerate_caption(candidate: dict[str, Any]) -> str:
    primary, extras = _extra_comments_from_candidate(candidate)
    result = rewrite_caption_with_ollama(
        primary,
        video_title=str(candidate.get("title") or ""),
        entry_timestamp=str(candidate.get("start_time") or ""),
        extra_comments=extras,
    )
    return (result.get("caption") or primary or candidate.get("title") or "New DJ clip").strip()


def decline_candidate(candidate_id: str, reason: str) -> dict[str, Any]:
    """
    Decline a review candidate.

    clip_bad → rejected_clip (no full render)
    caption_bad → regenerate caption, stay awaiting_review
    """
    candidate = get_discovery_candidate(candidate_id)
    if not candidate:
        raise LookupError(f"Candidate {candidate_id} not found")
    if candidate.get("status") != "awaiting_review":
        raise ValueError(f"Candidate is not awaiting review (status={candidate.get('status')})")

    clean = (reason or "").strip().lower()
    if clean not in ("clip_bad", "caption_bad"):
        raise ValueError("reason must be clip_bad or caption_bad")

    if clean == "clip_bad":
        return update_discovery_candidate(
            candidate_id,
            status="rejected_clip",
            decline_reason="clip_bad",
        )

    new_caption = regenerate_caption(candidate)
    return update_discovery_candidate(
        candidate_id,
        status="awaiting_review",
        caption=new_caption,
        decline_reason="caption_bad",
    )


def approve_candidate(candidate_id: str) -> dict[str, Any]:
    """
    Full-render the candidate, schedule with buffer, queue to poster.

    Returns {candidate, clip_id, scheduled_at, video_path}.
    """
    from web_app import queue_and_upload_clip

    candidate = get_discovery_candidate(candidate_id)
    if not candidate:
        raise LookupError(f"Candidate {candidate_id} not found")
    status = (candidate.get("status") or "").strip().lower()
    if status not in ("awaiting_review", "approved"):
        raise ValueError(f"Candidate cannot be rendered (status={candidate.get('status')})")

    update_discovery_candidate(candidate_id, status="rendering", decline_reason=None)

    youtube_url = (candidate.get("youtube_url") or "").strip()
    start = candidate.get("start_time") or "00:00:00"
    end = candidate.get("end_time") or start
    title = (candidate.get("title") or "DJ Clip").strip()
    caption = (candidate.get("caption") or title).strip()

    stem = f"{_safe_stem(title)}_{_safe_stem(str(start))}_{str(uuid.uuid4())[:8]}"
    out_path = RENDERS_DIR / f"{stem}_fullscreen.mp4"
    segment = candidate.get("segment_path")
    segment_path = Path(segment) if segment and os.path.isfile(segment) else None

    try:
        render_full(
            youtube_url=youtube_url,
            start=start,
            end=end,
            title=title,
            out_path=out_path,
            segment_path=segment_path,
        )
        scheduled_at = next_scheduled_at()
        queue_result = queue_and_upload_clip(
            youtube_url=youtube_url,
            video_path=str(out_path),
            title=title,
            caption=caption,
            start_time=start,
            end_time=end,
            scheduled_at=scheduled_at,
        )
        clip = (queue_result or {}).get("clip") or {}
        clip_id = clip.get("id")
        updated = update_discovery_candidate(
            candidate_id,
            status="queued",
            clip_id=clip_id,
            scheduled_at=scheduled_at,
        )
        return {
            "candidate": updated,
            "clip_id": clip_id,
            "scheduled_at": scheduled_at,
            "video_path": str(out_path),
            "queue": queue_result,
        }
    except Exception as exc:
        update_discovery_candidate(
            candidate_id,
            status="failed",
            error_message=str(exc)[:2000],
        )
        raise
