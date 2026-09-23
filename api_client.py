#!/usr/bin/env python3
"""
api_client.py — HTTP client for the clip poster FastAPI backend.

Uploads rendered MP4s to:
  POST {CLIP_API_BASE_URL}/api/clips/{id}

Manages social connections on the poster host:
  GET  {CLIP_API_BASE_URL}/api/connections
  POST {CLIP_API_BASE_URL}/api/connections/{platform}/connect
  POST {CLIP_API_BASE_URL}/api/connections/{platform}/disconnect

Env:
  CLIP_API_BASE_URL=https://clips.example.com
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Callable
from urllib.parse import urlparse, urlunparse

from dotenv import load_dotenv

# Always reload from generate_clips/.env so edits apply after process restart
load_dotenv(dotenv_path=Path(__file__).resolve().parent / ".env", override=True)

LogFn = Callable[[str], None]


def _noop_log(_msg: str) -> None:
    pass


def get_api_base_url() -> str:
    # Always reload from generate_clips/.env so edits apply immediately
    load_dotenv(dotenv_path=Path(__file__).resolve().parent / ".env", override=True)
    raw = os.environ.get("CLIP_API_BASE_URL", "").strip().rstrip("/")
    if not raw:
        return ""
    # Allow bare hostnames like foo.example.com (default to https)
    if "://" not in raw:
        raw = f"https://{raw}"
    return _normalize_base_url(raw)


def _is_local_host(hostname: str | None) -> bool:
    host = (hostname or "").strip().lower()
    return host in {"localhost", "127.0.0.1", "::1"} or host.endswith(".local")


def _normalize_base_url(raw: str) -> str:
    """
    Prefer HTTPS for remote hosts.

    nginx often 301-redirects http→https. Python requests follows that redirect
    and silently converts POST → GET, which hits the status endpoint instead of
    the multipart upload handler and produces a misleading 404.
    """
    parsed = urlparse(raw)
    scheme = (parsed.scheme or "https").lower()
    host = parsed.hostname or ""

    if scheme == "http" and not _is_local_host(host):
        parsed = parsed._replace(scheme="https")
        return urlunparse(parsed).rstrip("/")

    return raw.rstrip("/")


def is_api_configured() -> bool:
    return bool(get_api_base_url())


def _requests():
    try:
        import requests
    except ImportError as e:
        raise RuntimeError(
            "requests package not installed. Run: pip install requests"
        ) from e
    return requests


def _require_base() -> str:
    base = get_api_base_url()
    if not base:
        raise RuntimeError(
            "CLIP_API_BASE_URL is not set. Add it to .env, e.g.\n"
            "  CLIP_API_BASE_URL=https://clips.hoochymoochy.xyz"
        )
    return base


def get_connections(timeout: float = 10.0) -> dict[str, Any]:
    """Fetch YouTube / Instagram / TikTok connection status from the poster backend."""
    requests = _requests()
    url = f"{_require_base()}/api/connections"
    resp = requests.get(url, timeout=timeout)
    if resp.status_code >= 400:
        raise RuntimeError(f"Connections status failed ({resp.status_code}): {resp.text}")
    return resp.json()


def connect_platform(platform: str, timeout: float = 30.0) -> dict[str, Any]:
    """Start interactive connect for a platform on the poster host."""
    requests = _requests()
    platform = (platform or "").strip().lower()
    url = f"{_require_base()}/api/connections/{platform}/connect"
    resp = requests.post(url, timeout=timeout)
    if resp.status_code >= 400:
        detail = resp.text
        try:
            detail = resp.json().get("detail") or detail
        except Exception:
            pass
        raise RuntimeError(f"Connect {platform} failed ({resp.status_code}): {detail}")
    return resp.json()


def disconnect_platform(platform: str, timeout: float = 15.0) -> dict[str, Any]:
    """Remove stored credentials for a platform on the poster host."""
    requests = _requests()
    platform = (platform or "").strip().lower()
    url = f"{_require_base()}/api/connections/{platform}/disconnect"
    resp = requests.post(url, timeout=timeout)
    if resp.status_code >= 400:
        detail = resp.text
        try:
            detail = resp.json().get("detail") or detail
        except Exception:
            pass
        raise RuntimeError(f"Disconnect {platform} failed ({resp.status_code}): {detail}")
    return resp.json()


def _format_bytes(n: int) -> str:
    if n < 1024:
        return f"{n} B"
    if n < 1024 * 1024:
        return f"{n / 1024:.1f} KB"
    return f"{n / (1024 * 1024):.2f} MB"


def _response_detail(resp) -> str:
    detail = resp.text
    try:
        payload = resp.json()
        detail = payload.get("detail") or payload.get("message") or detail
    except Exception:
        pass
    return str(detail)


def _assert_post_survived_redirects(resp, *, log: LogFn) -> None:
    """Fail loudly if a redirect turned our upload POST into a GET."""
    if resp.history:
        hops = " -> ".join(
            f"{h.status_code} {h.request.method} {h.url}" for h in resp.history
        )
        log(f"[Upload] Followed redirect(s): {hops} -> {resp.request.method} {resp.url}")

    if resp.request.method and resp.request.method.upper() != "POST":
        raise RuntimeError(
            "Backend upload was redirected and the HTTP method changed from POST to "
            f"{resp.request.method} ({resp.url}). "
            "Set CLIP_API_BASE_URL to the final HTTPS URL "
            "(e.g. https://clips.hoochymoochy.xyz) so multipart upload is not lost."
        )


def upload_clip(
    *,
    clip_id: str,
    video_path: str,
    title: str | None = None,
    caption: str | None = None,
    tags: str | list[str] | None = None,
    youtube_url: str | None = None,
    scheduled_at: str | None = None,
    platforms: list[str] | None = None,
    log: LogFn | None = None,
) -> dict[str, Any]:
    """
    Multipart upload of a local MP4 to the poster backend.

    The backend saves the file as clips/{clip_id}/clip.mp4 regardless of the
    local filename. Metadata form fields are optional convenience; Supabase
    remains the source of truth for queue metadata.
    """
    log = log or _noop_log
    base = _require_base()

    path = Path(video_path)
    if not path.is_file():
        raise FileNotFoundError(f"Video file not found: {video_path}")

    requests = _requests()

    if isinstance(tags, list):
        tags_str = ",".join(str(t).strip() for t in tags if str(t).strip())
    else:
        tags_str = (tags or "").strip()

    data: dict[str, str] = {}
    if title:
        data["title"] = title
    if caption:
        data["caption"] = caption
    if tags_str:
        data["tags"] = tags_str
    if youtube_url:
        data["youtube_url"] = youtube_url
    if scheduled_at:
        data["scheduled_at"] = scheduled_at
    if platforms:
        data["platforms"] = ",".join(platforms)

    # Supabase row is created by the studio; backend only stores the video bytes.
    # (omit save_to_supabase — server default is False)

    file_size = path.stat().st_size
    url = f"{base}/api/clips/{clip_id}"
    log(f"[Upload] Local file: {path.name} ({_format_bytes(file_size)})")
    log(f"[Upload] Clip UUID: {clip_id}")
    log(f"[Upload] POST {url}")

    with open(path, "rb") as f:
        files = {"video": (path.name, f, "video/mp4")}
        # Do not silently follow redirects that would drop the multipart body.
        # allow_redirects=True is fine once we already use the final HTTPS URL;
        # _assert_post_survived_redirects catches the POST→GET trap.
        resp = requests.post(url, data=data, files=files, timeout=600, allow_redirects=True)

    _assert_post_survived_redirects(resp, log=log)

    if resp.status_code >= 400:
        detail = _response_detail(resp)
        # Common misconfiguration fingerprint from GET /api/clips/{id}
        if resp.status_code == 404 and "not found in" in detail.lower():
            raise RuntimeError(
                f"Backend upload failed ({resp.status_code}): {detail}\n"
                "This usually means the upload POST never reached the server "
                "(e.g. HTTP→HTTPS redirect turned POST into GET). "
                "Use CLIP_API_BASE_URL=https://… and retry the upload."
            )
        raise RuntimeError(f"Backend upload failed ({resp.status_code}): {detail}")

    try:
        result = resp.json()
    except Exception:
        result = {"success": True, "id": clip_id, "raw": resp.text}

    remote_path = (result.get("paths") or {}).get("video") or result.get("storage_url")
    stored_bytes = result.get("file_size_bytes")
    log(
        f"[Upload] Transfer complete -> remote={remote_path or f'clips/{clip_id}/clip.mp4'}"
        + (f" ({_format_bytes(int(stored_bytes))})" if stored_bytes is not None else "")
    )
    return result


def list_remote_clips(timeout: float = 15.0) -> dict[str, Any]:
    """List clip folders stored on the poster host."""
    requests = _requests()
    url = f"{_require_base()}/api/clips"
    resp = requests.get(url, timeout=timeout)
    if resp.status_code >= 400:
        raise RuntimeError(f"List remote clips failed ({resp.status_code}): {resp.text}")
    return resp.json()


def delete_remote_clip(clip_id: str, timeout: float = 30.0) -> dict[str, Any]:
    """Delete clips/{id}/ on the poster host (video bytes)."""
    requests = _requests()
    clean = (clip_id or "").strip()
    if not clean:
        raise ValueError("clip_id is required")
    url = f"{_require_base()}/api/clips/{clean}"
    resp = requests.delete(url, timeout=timeout)
    if resp.status_code >= 400:
        detail = _response_detail(resp)
        raise RuntimeError(f"Delete remote clip failed ({resp.status_code}): {detail}")
    try:
        return resp.json()
    except Exception:
        return {"success": True, "id": clean}


def upload_discovery_preview(
    *,
    candidate_id: str,
    video_path: str,
    timeout: float = 600.0,
    log: LogFn | None = None,
) -> dict[str, Any]:
    """Upload a discovery preview MP4 to the poster backend for Vercel review."""
    log = log or _noop_log
    requests = _requests()
    clean = (candidate_id or "").strip()
    if not clean:
        raise ValueError("candidate_id is required")
    path = Path(video_path)
    if not path.is_file():
        raise FileNotFoundError(f"Preview not found: {video_path}")

    url = f"{_require_base()}/api/review/{clean}/preview"
    size = path.stat().st_size
    log(f"[Upload] Discovery preview {clean} ({_format_bytes(size)}) -> {url}")
    with open(path, "rb") as fh:
        resp = requests.post(
            url,
            files={"video": (path.name, fh, "video/mp4")},
            timeout=timeout,
        )
    _assert_post_survived_redirects(resp, log=log)
    if resp.status_code >= 400:
        raise RuntimeError(
            f"Preview upload failed ({resp.status_code}): {_response_detail(resp)}"
        )
    try:
        return resp.json()
    except Exception:
        return {"success": True, "id": clean}
