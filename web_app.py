#!/usr/bin/env python3
"""
web_app.py — Local Web-Based Dashboard for DJ Set Clipping & Social Media Auto-Posting.

Zero additional dependencies required (uses Python standard library).
Starts a local web server and automatically opens http://localhost:5000 in your browser.

Usage:
    python web_app.py
    python web_app.py --port 5001 --no-browser
"""

import argparse
import glob
import http.server
import json
import os
import re
import socketserver
import subprocess
import sys
import threading
import time
import urllib.parse
import webbrowser

# Ensure UTF-8 output on Windows consoles
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass


# Local media layout (keeps the project root clean)
WORKSPACE_DIR = "workspace"
RENDERS_DIR = os.path.join(WORKSPACE_DIR, "renders")
POSTED_DIR = os.path.join(WORKSPACE_DIR, "posted")
PREVIEWS_DIR = os.path.join(WORKSPACE_DIR, "previews")
SEGMENTS_DIR = os.path.join(WORKSPACE_DIR, "segments")
DISCOVERY_PREVIEWS_DIR = os.path.join(WORKSPACE_DIR, "discovery_previews")
DISCOVERY_SEGMENTS_DIR = os.path.join(WORKSPACE_DIR, "discovery_segments")


def _ensure_workspace_dirs() -> None:
    """Create workspace subfolders and migrate legacy root folders / loose MP4s."""
    for path in (
        WORKSPACE_DIR,
        RENDERS_DIR,
        POSTED_DIR,
        PREVIEWS_DIR,
        SEGMENTS_DIR,
        DISCOVERY_PREVIEWS_DIR,
        DISCOVERY_SEGMENTS_DIR,
    ):
        os.makedirs(path, exist_ok=True)

    for legacy_name, dest_dir in (
        ("posted", POSTED_DIR),
        ("previews", PREVIEWS_DIR),
        ("segments", SEGMENTS_DIR),
    ):
        if not os.path.isdir(legacy_name):
            continue
        try:
            for name in os.listdir(legacy_name):
                src = os.path.join(legacy_name, name)
                dst = os.path.join(dest_dir, name)
                if os.path.isfile(src) and not os.path.exists(dst):
                    os.rename(src, dst)
            if not os.listdir(legacy_name):
                os.rmdir(legacy_name)
        except OSError:
            pass

    # Move loose root MP4s into workspace/renders (or previews if compare)
    for mp4 in glob.glob("*.mp4"):
        try:
            name = os.path.basename(mp4)
            dest_dir = PREVIEWS_DIR if "_compare" in name.lower() else RENDERS_DIR
            dest = os.path.join(dest_dir, name)
            if not os.path.exists(dest):
                os.rename(mp4, dest)
        except OSError:
            pass


def _list_studio_mp4s() -> list[str]:
    """All MP4s the studio cares about (workspace + any leftover root files)."""
    files = list(glob.glob("*.mp4"))
    files.extend(glob.glob(os.path.join(WORKSPACE_DIR, "**", "*.mp4"), recursive=True))
    # Normalize for stable comparison
    return [os.path.normpath(f) for f in files]


def _clip_meta_stem(video_path: str) -> str:
    """Shared sidecar stem so fullscreen/blur variants keep one metadata file."""
    base, _ext = os.path.splitext(os.path.normpath(video_path).replace("\\", "/"))
    return re.sub(r"_(fullscreen|blur|compare)$", "", base, flags=re.I)


def _clip_meta_path(video_path: str) -> str:
    return _clip_meta_stem(video_path) + ".meta.json"


def read_clip_source_meta(video_path: str) -> dict:
    """Load source YouTube URL / title / timestamps saved next to a render."""
    meta_path = _clip_meta_path(video_path)
    if not os.path.isfile(meta_path):
        return {}
    try:
        with open(meta_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def write_clip_source_meta(video_paths: list[str] | str, meta: dict) -> None:
    """Persist source clip metadata beside rendered/segment files."""
    if isinstance(video_paths, str):
        video_paths = [video_paths]
    payload = {k: v for k, v in (meta or {}).items() if v not in (None, "")}
    if not payload:
        return
    written = set()
    for path in video_paths:
        if not path:
            continue
        meta_path = _clip_meta_path(path)
        if meta_path in written:
            continue
        try:
            os.makedirs(os.path.dirname(meta_path) or ".", exist_ok=True)
            existing = read_clip_source_meta(path)
            merged = {**existing, **payload}
            with open(meta_path, "w", encoding="utf-8") as f:
                json.dump(merged, f, indent=2)
            written.add(meta_path)
        except OSError as e:
            JOB_MANAGER.append_log(f"[Meta] Could not write {meta_path}: {e}")


def _same_media_path(a: str | None, b: str | None) -> bool:
    if not a or not b:
        return False
    left = os.path.normpath(str(a).replace("\\", "/")).lower()
    right = os.path.normpath(str(b).replace("\\", "/")).lower()
    return left == right or os.path.basename(left) == os.path.basename(right)


def resolve_clip_queue_meta(
    *,
    youtube_url: str | None,
    video_path: str,
    title: str | None = None,
    start_time: str | None = None,
    end_time: str | None = None,
    extra_meta_paths: list[str] | None = None,
) -> dict:
    """
    Prefer the original YouTube source + overlay title + drop window.
    Never fall back to the rendered MP4 path as youtube_url.
    """
    from db import (
        extract_youtube_video_id,
        is_local_media_path,
        is_render_sentinel_window,
        looks_like_form_default_window,
        normalize_clip_timestamp,
        normalize_youtube_url,
        title_from_render_filename,
    )

    sidecar = {}
    for path in list(extra_meta_paths or []) + [video_path]:
        if path:
            sidecar.update(read_clip_source_meta(path))
    candidates = [youtube_url, sidecar.get("youtube_url")]
    chosen_url = ""
    for candidate in candidates:
        text = (candidate or "").strip()
        if not text:
            continue
        if extract_youtube_video_id(text):
            chosen_url = normalize_youtube_url(text)
            break
        if _same_media_path(text, video_path):
            continue
        if is_local_media_path(text):
            chosen_url = text.replace("\\", "/")
            continue
        chosen_url = text
        break

    chosen_title = (
        (title or "").strip()
        or str(sidecar.get("title") or "").strip()
        or (title_from_render_filename(video_path) or "")
    )

    start_norm = normalize_clip_timestamp(start_time)
    end_norm = normalize_clip_timestamp(end_time)
    side_start = normalize_clip_timestamp(sidecar.get("start_time"))
    side_end = normalize_clip_timestamp(sidecar.get("end_time"))

    payload_is_placeholder = (
        is_render_sentinel_window(start_norm, end_norm)
        or (
            looks_like_form_default_window(start_norm, end_norm)
            and side_start
            and side_end
            and (side_start, side_end) != (start_norm, end_norm)
        )
        or not start_norm
        or not end_norm
    )
    if payload_is_placeholder:
        start_norm = side_start or start_norm
        end_norm = side_end or end_norm

    return {
        "youtube_url": chosen_url,
        "title": chosen_title or None,
        "start_time": start_norm,
        "end_time": end_norm,
    }


def _delete_local_video(path: str) -> None:
    """Remove a rendered local MP4 after it has been uploaded to the backend."""
    try:
        if path and os.path.isfile(path):
            os.remove(path)
            JOB_MANAGER.append_log(f"[Upload] Deleted local copy: {path}")
    except OSError as e:
        JOB_MANAGER.append_log(f"[Upload] Could not delete local file {path}: {e}")

    meta_path = _clip_meta_path(path) if path else ""
    if not meta_path or not os.path.isfile(meta_path):
        return
    stem = _clip_meta_stem(path)
    siblings = [
        f"{stem}.mp4",
        f"{stem}_fullscreen.mp4",
        f"{stem}_blur.mp4",
    ]
    if any(os.path.isfile(p) for p in siblings):
        return
    try:
        os.remove(meta_path)
    except OSError:
        pass


def queue_and_upload_clip(
    *,
    youtube_url: str,
    video_path: str,
    title: str | None = None,
    caption: str | None = None,
    tags: str | list[str] | None = None,
    start_time: str | None = None,
    end_time: str | None = None,
    scheduled_at=None,
    platforms: list[str] | None = None,
    extra_meta_paths: list[str] | None = None,
    clip_id: str | None = None,
) -> dict:
    """
    1) Insert metadata into Supabase (or reuse existing clip_id for retry)
    2) Upload MP4 to poster backend at /api/clips/{id}
       Backend stores it as clips/{id}/clip.mp4 (local filename is ignored)
    3) Set storage_url to clips/{id}/clip.mp4 only after transfer succeeds
    4) Delete the local MP4 only after the full upload+DB update succeeds

    Pass clip_id to retry an upload for an existing Supabase row without
    re-rendering or inserting a duplicate clip.
    """
    from api_client import get_api_base_url, is_api_configured, upload_clip
    from db import get_clip_by_id, is_configured, save_clip, update_clip_storage_url

    if not is_configured():
        raise RuntimeError(
            "Supabase is not configured in .env.\n"
            "Please add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to your .env file."
        )
    if not is_api_configured():
        raise RuntimeError(
            "CLIP_API_BASE_URL is not set in .env.\n"
            "Add e.g. CLIP_API_BASE_URL=https://clips.hoochymoochy.xyz and start the poster server."
        )

    norm_video = os.path.normpath(video_path).replace("\\", "/")
    if not os.path.isfile(norm_video):
        raise FileNotFoundError(f"Video file not found: {video_path}")

    meta = resolve_clip_queue_meta(
        youtube_url=youtube_url,
        video_path=norm_video,
        title=title,
        start_time=start_time,
        end_time=end_time,
        extra_meta_paths=extra_meta_paths,
    )
    youtube_url = meta["youtube_url"]
    title = meta["title"]
    start_time = meta["start_time"]
    end_time = meta["end_time"]

    local_name = os.path.basename(norm_video)
    file_size = os.path.getsize(norm_video)
    api_base = get_api_base_url()
    JOB_MANAGER.append_log(
        f"[Upload] Preparing transfer - local={local_name} "
        f"({file_size} bytes) -> backend={api_base}"
    )
    JOB_MANAGER.append_log(
        f"[DB] Source meta url={youtube_url or '(none)'} title={title or '(none)'} "
        f"window={start_time or '?'}→{end_time or '?'}"
    )

    result: dict
    if clip_id:
        existing = get_clip_by_id(str(clip_id).strip())
        if not existing:
            raise RuntimeError(
                f"Cannot retry upload: clip {clip_id} was not found in Supabase."
            )
        clip_id = str(existing["id"])
        result = {"clip": existing, "channels": existing.get("channels") or []}
        JOB_MANAGER.append_log(
            f"[DB] Reusing existing clip id={clip_id} (retry upload, no re-render)"
        )
    else:
        # Insert queue row first (storage_url filled after upload succeeds)
        result = save_clip(
            youtube_url=youtube_url,
            storage_url=None,
            title=title or None,
            caption=caption or None,
            tags=tags,
            start_time=start_time or None,
            end_time=end_time or None,
            scheduled_at=scheduled_at,
            platforms=platforms if platforms else None,
        )
        clip = result.get("clip") or {}
        clip_id = clip.get("id")
        if not clip_id:
            raise RuntimeError("Supabase insert succeeded but returned no clip id.")
        JOB_MANAGER.append_log(
            f"[DB] Clip registered id={clip_id} - uploading video to backend..."
        )

    try:
        upload_result = upload_clip(
            clip_id=str(clip_id),
            video_path=norm_video,
            title=title,
            caption=caption,
            tags=tags,
            youtube_url=youtube_url,
            scheduled_at=scheduled_at if isinstance(scheduled_at, str) else None,
            platforms=platforms,
            log=JOB_MANAGER.append_log,
        )
    except Exception as e:
        JOB_MANAGER.append_log(
            f"[Upload] Backend transfer failed for clip {clip_id}: {e}\n"
            f"[Upload] Local file kept at {norm_video} - retry without re-rendering "
            f"via Queue Post (or pass clip_id={clip_id})."
        )
        raise

    storage_url = f"clips/{clip_id}/clip.mp4"
    try:
        updated = update_clip_storage_url(str(clip_id), storage_url)
    except Exception as e:
        JOB_MANAGER.append_log(
            f"[Upload] File reached backend but Supabase storage_url update failed: {e}\n"
            f"[Upload] Remote path should be {storage_url}; local file kept for retry."
        )
        raise

    result["clip"] = updated
    result["upload"] = upload_result
    result["storage_url"] = storage_url

    remote_saved = (upload_result.get("paths") or {}).get("video") or storage_url
    JOB_MANAGER.append_log(
        f"[Upload] Success - UUID={clip_id} local={local_name} "
        f"remote={remote_saved} storage_url={storage_url} "
        f"bytes={upload_result.get('file_size_bytes', file_size)}"
    )
    JOB_MANAGER.append_log(
        "[Upload] Supabase storage_url set; remote worker can now pick up the clip."
    )

    _delete_local_video(norm_video)
    return result


# ==============================================================================
# Global Job Manager (Thread-Safe Subprocess Runner)
# ==============================================================================

class JobManager:
    def __init__(self):
        self.lock = threading.RLock()
        self.status = "idle"  # "idle", "running", "finished", "failed"
        self.logs = []
        self.max_logs = 1000
        self.current_process = None
        self.output_videos = []
        self.saved_clip = None  # last clip row saved to Supabase (if any)

    def clear(self):
        with self.lock:
            self.logs = []
            self.output_videos = []
            self.saved_clip = None
            self.status = "idle"

    def append_log(self, text: str):
        with self.lock:
            self.logs.append(text)
            if len(self.logs) > self.max_logs:
                self.logs.pop(0)

    def get_state(self):
        with self.lock:
            return {
                "status": self.status,
                "logs": "\n".join(self.logs),
                "output_videos": list(self.output_videos),
                "saved_clip": self.saved_clip,
            }

    def cancel(self):
        with self.lock:
            if self.current_process and self.current_process.poll() is None:
                try:
                    self.current_process.terminate()
                    time.sleep(0.5)
                    if self.current_process.poll() is None:
                        self.current_process.kill()
                    self.append_log("\n[JobManager] Job process successfully cancelled.")
                except Exception as e:
                    self.append_log(f"\n[JobManager] Error cancelling process: {e}")
                self.status = "failed"

    def run_command(
        self,
        cmd: list[str],
        expected_outputs: list[str] | None = None,
        on_success=None,
    ):
        with self.lock:
            if self.status == "running":
                return False, "A job is already running."
            self.status = "running"
            self.logs = []
            self.output_videos = []
            self.saved_clip = None

        def worker():
            cmd_str = " ".join(f'"{c}"' if " " in c else c for c in cmd)
            self.append_log(f">> Running: {cmd_str}\n" + "-" * 60)
            try:
                # Capture existing mp4 timestamps before run
                pre_files = {f: os.path.getmtime(f) for f in _list_studio_mp4s()}

                process = subprocess.Popen(
                    cmd,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    bufsize=1,
                )
                with self.lock:
                    self.current_process = process

                for line in iter(process.stdout.readline, ""):
                    clean_line = line.rstrip("\r\n")
                    if clean_line:
                        self.append_log(clean_line)

                process.stdout.close()
                return_code = process.wait()

                # Find any newly created or updated MP4 files
                post_files = {f: os.path.getmtime(f) for f in _list_studio_mp4s()}
                new_or_updated = [
                    f.replace("\\", "/") for f, mtime in post_files.items()
                    if f not in pre_files or mtime > pre_files[f]
                ]

                # If specific expected outputs were specified, check them
                found_outputs = []
                if expected_outputs:
                    for exp in expected_outputs:
                        exp_norm = exp.replace("\\", "/")
                        if os.path.isfile(exp) and exp_norm not in found_outputs:
                            found_outputs.append(exp_norm)

                for f in new_or_updated:
                    if f not in found_outputs:
                        found_outputs.append(f)

                with self.lock:
                    self.current_process = None
                    self.output_videos = found_outputs
                    if return_code == 0:
                        # Mark finished only after render; upload callback may still fail.
                        self.status = "finished"
                        self.append_log("\n" + "=" * 60)
                        self.append_log("[JobManager] Execution completed successfully!")
                        if found_outputs:
                            self.append_log(f"[JobManager] Generated videos: {', '.join(found_outputs)}")
                        self.append_log("=" * 60)
                    else:
                        self.status = "failed"
                        self.append_log(f"\n[JobManager] Process exited with error code {return_code}")

                if return_code == 0 and callable(on_success):
                    try:
                        result = on_success(found_outputs)
                        if result is not None:
                            with self.lock:
                                self.saved_clip = result
                                self.status = "finished"
                            self.append_log("[JobManager] Queue + backend upload completed successfully.")
                    except Exception as e:
                        with self.lock:
                            self.status = "failed"
                        self.append_log(
                            f"\n[Upload] Render succeeded but queue/upload failed: {e}\n"
                            "[Upload] Job marked failed. Local MP4 was kept for retry without re-rendering."
                        )
            except Exception as e:
                with self.lock:
                    self.current_process = None
                    self.status = "failed"
                    self.append_log(f"\n[JobManager] Exception during execution: {e}")

        t = threading.Thread(target=worker, daemon=True)
        t.start()
        return True, "Job started successfully."


JOB_MANAGER = JobManager()

CLIP_ID_PATH_RE = re.compile(r"^/api/clips/([A-Za-z0-9_-]+)(/.*)?$")
REVIEW_ID_PATH_RE = re.compile(
    r"^/api/review/([0-9a-fA-F-]{36})/(approve|decline)$"
)


def parse_clip_api_path(path: str):
    """Return (clip_id, rest) for /api/clips/{id}... or None for other routes."""
    match = CLIP_ID_PATH_RE.match(path or "")
    if not match:
        return None
    clip_id, rest = match.group(1), match.group(2) or ""
    if clip_id in ("check-url",):
        return None
    return clip_id, rest


def parse_review_action_path(path: str):
    """Return (candidate_id, action) for /api/review/{id}/approve|decline."""
    match = REVIEW_ID_PATH_RE.match(path or "")
    if not match:
        return None
    return match.group(1), match.group(2)

def _load_enriched_clip(clip_id: str):
    from db import enrich_clip, get_clip_by_id

    clip = get_clip_by_id(clip_id)
    return enrich_clip(clip) if clip else None


def _attach_poster_presence(clips: list) -> str | None:
    """Join poster disk status onto clip dicts. Returns poster error if any."""
    if not clips:
        return None
    try:
        from api_client import is_api_configured, list_remote_clips
    except Exception:
        for clip in clips:
            clip["video_on_poster"] = None
        return None

    if not is_api_configured():
        for clip in clips:
            clip["video_on_poster"] = None
        return None

    try:
        remote = list_remote_clips()
    except Exception as e:
        for clip in clips:
            clip["video_on_poster"] = None
        return str(e)

    stored = {item.get("id"): item for item in (remote.get("clips") or []) if item.get("id")}
    for clip in clips:
        info = stored.get(clip.get("id"))
        clip["video_on_poster"] = bool(info and info.get("video_exists"))
        if info:
            clip["video_size_bytes"] = info.get("video_size_bytes")
    return None

# ==============================================================================
# HTTP Request Handler & REST API
# ==============================================================================

class StudioRequestHandler(http.server.BaseHTTPRequestHandler):
    # Quiet standard logging to keep console clean
    def log_message(self, format, *args):
        pass

    def send_json(self, data: dict, status: int = 200):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)
        self.wfile.flush()
        self.close_connection = True

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path in ("/", "/index.html"):
            self.serve_template("index.html")
        elif path in ("/clips", "/clips.html"):
            self.serve_template("clips.html")
        elif path in ("/review", "/review.html"):
            self.serve_template("review.html")
        elif path == "/api/status":
            self.handle_api_status()
        elif path == "/api/connections":
            self.handle_api_connections()
        elif path == "/api/job":
            self.send_json(JOB_MANAGER.get_state())
        elif path == "/api/clip-meta":
            self.handle_api_clip_meta(parsed)
        elif path == "/api/clips":
            self.handle_api_list_clips()
        elif path == "/api/review/candidates":
            self.handle_api_review_candidates()
        elif parse_clip_api_path(path):
            clip_id, rest = parse_clip_api_path(path)
            if rest in ("", "/"):
                self.handle_api_get_clip(clip_id)
            else:
                self.send_json({"success": False, "error": "Unknown API endpoint"}, 404)
        elif path.startswith("/video/"):
            self.serve_video(path[7:])
        else:
            self.send_response(404)
            self.end_headers()
            self.wfile.write(b"404 Not Found")

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        content_len = int(self.headers.get("Content-Length", 0))
        post_body = self.rfile.read(content_len).decode("utf-8") if content_len > 0 else "{}"
        try:
            payload = json.loads(post_body) if post_body else {}
        except json.JSONDecodeError:
            self.send_json({"success": False, "error": "Invalid JSON"}, 400)
            return

        clip_route = parse_clip_api_path(path)
        if clip_route:
            clip_id, rest = clip_route
            if rest in ("/delete",):
                self.handle_api_delete_clip(clip_id)
            elif rest in ("/status",):
                self.handle_api_clip_status(clip_id, payload)
            elif rest in ("/retry",):
                self.handle_api_retry_clip(clip_id, payload)
            elif rest.startswith("/channels/"):
                parts = [p for p in rest.split("/") if p]
                channel_id = parts[1] if len(parts) >= 2 else ""
                self.handle_api_channel_status(clip_id, channel_id, payload)
            else:
                self.send_json({"success": False, "error": "Unknown API endpoint"}, 404)
            return

        review_route = parse_review_action_path(path)
        if review_route:
            candidate_id, action = review_route
            if action == "approve":
                self.handle_api_review_approve(candidate_id)
            else:
                self.handle_api_review_decline(candidate_id, payload)
            return

        if path == "/api/clip":
            self.handle_api_clip(payload)
        elif path == "/api/fetch-segment":
            self.handle_api_fetch_segment(payload)
        elif path == "/api/comment-entries":
            self.handle_api_comment_entries(payload)
        elif path == "/api/rewrite-caption":
            self.handle_api_rewrite_caption(payload)
        elif path == "/api/queue-post":
            self.handle_api_queue_post(payload)
        elif path == "/api/cancel":
            JOB_MANAGER.cancel()
            self.send_json({"success": True, "message": "Job cancellation initiated."})
        elif path == "/api/clips/check-url":
            self.handle_api_check_url(payload)
        elif path == "/api/post":
            self.handle_api_post(payload)
        elif path == "/api/setup-tiktok":
            self.handle_api_setup_platform("tiktok")
        elif path == "/api/setup-instagram":
            self.handle_api_setup_platform("instagram")
        elif path == "/api/setup-youtube":
            self.handle_api_setup_platform("youtube")
        elif path.startswith("/api/connections/") and path.endswith("/connect"):
            # /api/connections/{platform}/connect
            parts = path.strip("/").split("/")
            platform = parts[2] if len(parts) >= 4 else ""
            self.handle_api_setup_platform(platform)
        elif path.startswith("/api/connections/") and path.endswith("/disconnect"):
            parts = path.strip("/").split("/")
            platform = parts[2] if len(parts) >= 4 else ""
            self.handle_api_disconnect_platform(platform)
        else:
            self.send_json({"success": False, "error": "Unknown API endpoint"}, 404)

    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        clip_route = parse_clip_api_path(path)
        if clip_route:
            clip_id, rest = clip_route
            if rest in ("", "/", "/delete"):
                self.handle_api_delete_clip(clip_id)
                return
        self.send_json({"success": False, "error": "Unknown API endpoint"}, 404)

    # --------------------------------------------------------------------------
    # Handlers
    # --------------------------------------------------------------------------

    def serve_template(self, filename: str):
        template_path = os.path.join(os.path.dirname(__file__), "templates", filename)
        if not os.path.isfile(template_path):
            self.send_response(500)
            self.end_headers()
            self.wfile.write(f"templates/{filename} not found!".encode("utf-8"))
            return

        with open(template_path, "rb") as f:
            content = f.read()

        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        # Phones / Safari aggressively cache local HTML — never cache studio pages.
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(content)
        self.wfile.flush()
        self.close_connection = True

    def serve_index(self):
        self.serve_template("index.html")

    def handle_api_clip_meta(self, parsed):
        qs = urllib.parse.parse_qs(parsed.query or "")
        video = (qs.get("video") or [""])[0].strip()
        if not video:
            self.send_json({"success": False, "error": "Missing video."}, 400)
            return
        meta = read_clip_source_meta(video)
        resolved = resolve_clip_queue_meta(
            youtube_url=meta.get("youtube_url"),
            video_path=video,
            title=meta.get("title"),
            start_time=meta.get("start_time"),
            end_time=meta.get("end_time"),
        )
        self.send_json({"success": True, "meta": resolved, "raw": meta})

    def handle_api_review_candidates(self):
        from db import list_discovery_candidates

        try:
            rows = list_discovery_candidates(status="awaiting_review", limit=50)
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 500)
            return
        self.send_json({"success": True, "candidates": rows, "count": len(rows)})

    def handle_api_review_approve(self, candidate_id: str):
        from discovery_review import approve_candidate

        try:
            result = approve_candidate(candidate_id)
            self.send_json({"success": True, **result})
        except LookupError as e:
            self.send_json({"success": False, "error": str(e)}, 404)
        except ValueError as e:
            self.send_json({"success": False, "error": str(e)}, 400)
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 500)

    def handle_api_review_decline(self, candidate_id: str, payload: dict):
        from discovery_review import decline_candidate

        reason = (payload.get("reason") or "").strip().lower()
        try:
            updated = decline_candidate(candidate_id, reason)
            self.send_json({
                "success": True,
                "candidate": updated,
                "regenerated": reason == "caption_bad",
            })
        except LookupError as e:
            self.send_json({"success": False, "error": str(e)}, 404)
        except ValueError as e:
            self.send_json({"success": False, "error": str(e)}, 400)
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 500)

    def handle_api_status(self):
        # 1. Check YouTube
        yt_ready = (
            os.path.isfile("client_secrets.json")
            or os.path.isfile("client_secrets.json.json")
            or os.path.isfile("token.json")
        )

        # 2. Check Instagram from browser session / .env
        ig_session_dir = "instagram_browser"
        if os.path.isfile("config.json"):
            try:
                with open("config.json", "r", encoding="utf-8") as f:
                    ig_session_dir = json.load(f).get("instagram", {}).get("session_dir", ig_session_dir)
            except Exception:
                pass
        ig_session_exists = (
            (os.path.isdir(ig_session_dir) and bool(os.listdir(ig_session_dir)))
            or (os.path.isfile("instagram_session.json") and os.path.getsize("instagram_session.json") > 0)
        )
        ig_configured = False
        ig_user = ""
        if os.path.isfile(".env"):
            with open(".env", "r", encoding="utf-8", errors="ignore") as f:
                content = f.read()
                m = re.search(r"INSTAGRAM_USERNAME=([^\r\n]+)", content)
                if m and m.group(1).strip():
                    ig_configured = True
                    ig_user = m.group(1).strip()
                if "INSTAGRAM_SESSIONID=" in content:
                    ig_configured = True

        # 3. Check TikTok Session
        tt_ready = os.path.isdir("tiktok_session") and bool(os.listdir("tiktok_session"))

        # 4. List MP4 video files by category
        _ensure_workspace_dirs()

        # Auto-migrate any legacy compare videos in root to workspace/previews/
        for comp in glob.glob("*_compare.mp4"):
            try:
                dest = os.path.join(PREVIEWS_DIR, os.path.basename(comp))
                if not os.path.exists(dest):
                    os.rename(comp, dest)
            except Exception:
                pass

        renders_glob = os.path.join(RENDERS_DIR, "*.mp4")
        active_videos = [
            os.path.join(RENDERS_DIR, os.path.basename(f)).replace("\\", "/")
            for f in glob.glob(renders_glob)
            if "_compare" not in os.path.basename(f).lower()
        ]
        active_videos.sort(key=lambda f: os.path.getmtime(f) if os.path.isfile(f) else 0, reverse=True)

        posted_glob = os.path.join(POSTED_DIR, "*.mp4")
        posted_videos = [
            os.path.join(POSTED_DIR, os.path.basename(f)).replace("\\", "/")
            for f in glob.glob(posted_glob)
        ]
        posted_videos.sort(key=lambda f: os.path.getmtime(f) if os.path.isfile(f) else 0, reverse=True)

        preview_glob = os.path.join(PREVIEWS_DIR, "*.mp4")
        preview_videos = [
            os.path.join(PREVIEWS_DIR, os.path.basename(f)).replace("\\", "/")
            for f in glob.glob(preview_glob)
        ]
        preview_videos.sort(key=lambda f: os.path.getmtime(f) if os.path.isfile(f) else 0, reverse=True)

        recent_videos = active_videos + posted_videos + preview_videos

        data = {
            "youtube_ready": yt_ready,
            "instagram_configured": ig_configured,
            "instagram_session_exists": ig_session_exists,
            "instagram_username": ig_user,
            "tiktok_session_exists": tt_ready,
            "recent_videos": recent_videos[:20],
            "active_videos": active_videos,
            "posted_videos": posted_videos,
            "preview_videos": preview_videos,
            "job": JOB_MANAGER.get_state(),
            "supabase_configured": False,
            "clip_api_configured": False,
            "connections": None,
            "connections_source": "local",
        }
        try:
            from db import is_configured
            data["supabase_configured"] = is_configured()
        except Exception:
            pass
        try:
            from api_client import get_connections, is_api_configured
            data["clip_api_configured"] = is_api_configured()
            if is_api_configured():
                try:
                    data["connections"] = get_connections()
                    data["connections_source"] = "poster"
                    # Prefer poster readiness for auto-post (worker uses poster creds)
                    platforms = (data["connections"] or {}).get("platforms") or {}
                    data["youtube_ready"] = bool(platforms.get("youtube", {}).get("connected"))
                    data["instagram_session_exists"] = bool(platforms.get("instagram", {}).get("connected"))
                    data["tiktok_session_exists"] = bool(platforms.get("tiktok", {}).get("connected"))
                except Exception as e:
                    data["connections_error"] = str(e)
        except Exception:
            pass

        # Local fallback shape when poster is unreachable
        if not data.get("connections"):
            data["connections"] = {
                "success": True,
                "host": "local",
                "platforms": {
                    "youtube": {
                        "connected": yt_ready,
                        "can_connect": yt_ready or os.path.isfile("client_secrets.json") or os.path.isfile("client_secrets.json.json"),
                        "label": "YouTube Shorts",
                        "detail": "OAuth token present" if yt_ready else "Not connected (local)",
                        "setup": {"running": False},
                    },
                    "instagram": {
                        "connected": ig_session_exists or ig_configured,
                        "can_connect": True,
                        "label": "Instagram Reels",
                        "detail": "Session present" if (ig_session_exists or ig_configured) else "Not connected (local)",
                        "setup": {"running": False},
                    },
                    "tiktok": {
                        "connected": tt_ready,
                        "can_connect": True,
                        "label": "TikTok",
                        "detail": "Session present" if tt_ready else "Not connected (local)",
                        "setup": {"running": False},
                    },
                },
            }
        self.send_json(data)

    def handle_api_connections(self):
        """Proxy poster connection status (or local fallback)."""
        try:
            from api_client import get_connections, is_api_configured
            if is_api_configured():
                self.send_json(get_connections())
                return
        except Exception as e:
            self.send_json({"success": False, "error": str(e), "host": "poster"}, 502)
            return

        # Local-only fallback when CLIP_API_BASE_URL is unset
        yt = os.path.isfile("token.json")
        ig_dir = "instagram_browser"
        if os.path.isfile("config.json"):
            try:
                with open("config.json", "r", encoding="utf-8") as f:
                    ig_dir = json.load(f).get("instagram", {}).get("session_dir", ig_dir)
            except Exception:
                pass
        ig = (os.path.isdir(ig_dir) and bool(os.listdir(ig_dir))) or (
            os.path.isfile("instagram_session.json") and os.path.getsize("instagram_session.json") > 0
        )
        tt = os.path.isdir("tiktok_session") and bool(os.listdir("tiktok_session"))
        self.send_json({
            "success": True,
            "host": "local",
            "platforms": {
                "youtube": {
                    "connected": yt,
                    "can_connect": yt or os.path.isfile("client_secrets.json") or os.path.isfile("client_secrets.json.json"),
                    "label": "YouTube Shorts",
                    "detail": "OAuth token present" if yt else "Not connected (local)",
                    "setup": {"running": False},
                },
                "instagram": {
                    "connected": ig,
                    "can_connect": True,
                    "label": "Instagram Reels",
                    "detail": "Session present" if ig else "Not connected (local)",
                    "setup": {"running": False},
                },
                "tiktok": {
                    "connected": tt,
                    "can_connect": True,
                    "label": "TikTok",
                    "detail": "Session present" if tt else "Not connected (local)",
                    "setup": {"running": False},
                },
            },
            "all_connected": yt and ig and tt,
            "any_connected": yt or ig or tt,
        })

    def handle_api_check_url(self, payload: dict):
        url = (payload.get("url") or "").strip()
        if not url:
            self.send_json({"success": False, "error": "Missing url."}, 400)
            return

        try:
            from db import find_clips_by_youtube_url, is_configured, normalize_youtube_url
        except Exception as e:
            self.send_json({"success": False, "error": f"Database module error: {e}"}, 500)
            return

        if not is_configured():
            self.send_json({
                "success": True,
                "configured": False,
                "exists": False,
                "clips": [],
                "normalized_url": normalize_youtube_url(url),
                "message": "Supabase not configured — duplicate check skipped.",
            })
            return

        try:
            clips = find_clips_by_youtube_url(url)
            self.send_json({
                "success": True,
                "configured": True,
                "exists": len(clips) > 0,
                "count": len(clips),
                "clips": clips,
                "normalized_url": normalize_youtube_url(url),
            })
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 500)

    def handle_api_list_clips(self):
        try:
            from db import enrich_clip, is_configured, lifecycle_counts, list_clips
        except Exception as e:
            self.send_json({"success": False, "error": f"Database module error: {e}"}, 500)
            return

        if not is_configured():
            self.send_json({
                "success": True,
                "configured": False,
                "clips": [],
                "counts": lifecycle_counts([]),
                "message": "Supabase is not configured.",
            })
            return

        try:
            clips = [enrich_clip(c) for c in list_clips()]
            poster_error = _attach_poster_presence(clips)
            self.send_json({
                "success": True,
                "configured": True,
                "clips": clips,
                "counts": lifecycle_counts(clips),
                "poster_error": poster_error,
            })
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 500)

    def handle_api_get_clip(self, clip_id: str):
        try:
            from db import is_configured
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 500)
            return

        if not is_configured():
            self.send_json({"success": False, "error": "Supabase is not configured."}, 400)
            return

        try:
            clip = _load_enriched_clip(clip_id)
            if not clip:
                self.send_json({"success": False, "error": "Clip not found."}, 404)
                return
            poster_error = _attach_poster_presence([clip])
            self.send_json({
                "success": True,
                "clip": clip,
                "poster_error": poster_error,
            })
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 500)

    def handle_api_clip_status(self, clip_id: str, payload: dict):
        try:
            from db import _UNSET, enrich_clip, is_configured, update_clip
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 500)
            return

        if not is_configured():
            self.send_json({"success": False, "error": "Supabase is not configured."}, 400)
            return

        posted = payload.get("posted")
        if posted is not None:
            posted = bool(posted)

        scheduled_at = _UNSET
        if "scheduled_at" in payload:
            scheduled_at = payload.get("scheduled_at")

        try:
            updated = update_clip(clip_id, posted=posted, scheduled_at=scheduled_at)
            clip = enrich_clip(updated)
            _attach_poster_presence([clip] if clip else [])
            self.send_json({"success": True, "clip": clip})
        except ValueError as e:
            self.send_json({"success": False, "error": str(e)}, 400)
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 500)

    def handle_api_channel_status(self, clip_id: str, channel_id: str, payload: dict):
        try:
            from db import (
                ALLOWED_CHANNEL_STATUSES,
                enrich_clip,
                get_clip_by_id,
                is_configured,
                update_channel_status,
                update_clip,
            )
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 500)
            return

        if not is_configured():
            self.send_json({"success": False, "error": "Supabase is not configured."}, 400)
            return

        channel_id = (channel_id or "").strip()
        status = (payload.get("status") or "").strip().lower()
        if not channel_id:
            self.send_json({"success": False, "error": "Missing channel id."}, 400)
            return
        if status not in ALLOWED_CHANNEL_STATUSES:
            self.send_json({
                "success": False,
                "error": f"Status must be one of: {', '.join(ALLOWED_CHANNEL_STATUSES)}",
            }, 400)
            return

        try:
            existing = get_clip_by_id(clip_id)
            if not existing:
                self.send_json({"success": False, "error": "Clip not found."}, 404)
                return
            owned = {
                str(ch.get("id")) for ch in (existing.get("channels") or [])
            }
            if channel_id not in owned:
                self.send_json({
                    "success": False,
                    "error": "That platform row does not belong to this clip.",
                }, 404)
                return

            kwargs = {}
            if "post_url" in payload:
                kwargs["post_url"] = payload.get("post_url") or None
            if "error_message" in payload:
                kwargs["error_message"] = payload.get("error_message")

            update_channel_status(channel_id, status, **kwargs)
            if status == "pending":
                update_clip(clip_id, posted=False)

            clip = enrich_clip(get_clip_by_id(clip_id))
            _attach_poster_presence([clip] if clip else [])
            self.send_json({"success": True, "clip": clip})
        except ValueError as e:
            self.send_json({"success": False, "error": str(e)}, 400)
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 500)

    def handle_api_retry_clip(self, clip_id: str, payload: dict):
        try:
            from db import (
                enrich_clip,
                get_clip_by_id,
                is_configured,
                reset_channels,
                update_clip,
            )
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 500)
            return

        if not is_configured():
            self.send_json({"success": False, "error": "Supabase is not configured."}, 400)
            return

        platforms = payload.get("platforms")
        if isinstance(platforms, str):
            platforms = [p.strip() for p in platforms.split(",") if p.strip()]
        elif platforms is not None and not isinstance(platforms, list):
            platforms = None

        scope = (payload.get("scope") or "failed").strip().lower()
        from_statuses = None
        if not platforms:
            if scope == "failed":
                from_statuses = ["failed"]
            elif scope in ("unsuccessful", "all_unsuccessful"):
                from_statuses = ["failed", "pending"]
            elif scope == "all":
                from_statuses = None
            else:
                from_statuses = ["failed"]

        try:
            if not get_clip_by_id(clip_id):
                self.send_json({"success": False, "error": "Clip not found."}, 404)
                return
            updated = reset_channels(
                clip_id,
                platforms=platforms,
                from_statuses=from_statuses,
            )
            update_clip(clip_id, posted=False)
            clip = enrich_clip(get_clip_by_id(clip_id))
            _attach_poster_presence([clip] if clip else [])
            self.send_json({
                "success": True,
                "reset": len(updated),
                "clip": clip,
            })
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 500)

    def handle_api_delete_clip(self, clip_id: str):
        try:
            from db import delete_clip, enrich_clip, is_configured
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 500)
            return

        if not is_configured():
            self.send_json({"success": False, "error": "Supabase is not configured."}, 400)
            return

        remote = None
        remote_error = None
        try:
            deleted = delete_clip(clip_id)
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 500)
            return

        if not deleted:
            self.send_json({"success": False, "error": "Clip not found."}, 404)
            return

        try:
            from api_client import delete_remote_clip, is_api_configured
            if is_api_configured():
                remote = delete_remote_clip(clip_id)
        except Exception as e:
            remote_error = str(e)

        file_gone = bool(remote and remote.get("deleted"))
        message = "Clip removed from the database"
        if file_gone:
            message += " and posting server storage."
        elif remote_error:
            message += f". Poster file cleanup failed: {remote_error}"
        elif remote is not None:
            message += ". No video folder was on the posting server."
        else:
            message += "."

        self.send_json({
            "success": True,
            "deleted": enrich_clip(deleted),
            "remote": remote,
            "remote_error": remote_error,
            "message": message,
        })

    def handle_api_clip(self, payload: dict):
        from db import is_valid_clip_source, normalize_clip_timestamp

        url = payload.get("url", "").strip()
        start = payload.get("start", "").strip()
        end = payload.get("end", "").strip()
        title = payload.get("title", "").strip()
        start = normalize_clip_timestamp(start) or start
        end = normalize_clip_timestamp(end) or end
        font = payload.get("font", "impact")
        font_size = str(payload.get("font_size", 52))
        title_y = payload.get("title_y", "h*0.25")
        text_style = payload.get("text_style", "stroke")
        color = payload.get("color", "none")
        layout = payload.get("layout", "fullscreen")
        choose_layout = payload.get("choose", "fullscreen")
        save_audio = payload.get("save_audio", False)
        max_res = payload.get("max_res", "1080")

        # Queue for remote posting server (not local uploader)
        queue_post = payload.get("queue_post", True)
        platforms = payload.get("platforms", [])
        schedule_mode = (payload.get("schedule_mode") or "now").strip().lower()
        scheduled_at = payload.get("scheduled_at")  # ISO / datetime-local, or null for now
        allow_duplicate = bool(payload.get("allow_duplicate", False))

        # Legacy local autopost (off by default — posting is handled by another server)
        autopost = payload.get("autopost", False)
        dry_run = payload.get("dry_run", True)
        caption = payload.get("caption", "")
        privacy = payload.get("privacy", "public")

        if not url or not start or not end:
            self.send_json({"success": False, "error": "Missing required fields (url, start, or end)."}, 400)
            return

        segment_path_early = str(payload.get("segment_path") or "").strip()
        if not is_valid_clip_source(url) and not os.path.isfile(segment_path_early):
            self.send_json({
                "success": False,
                "error": (
                    "That source is not a YouTube URL or local MP4 file.\n"
                    "Paste the video link in the URL field. The caption "
                    "belongs on the Post step, not here."
                ),
            }, 400)
            return

        if schedule_mode == "later" and not scheduled_at:
            self.send_json({
                "success": False,
                "error": "Pick a date/time to schedule, or choose Post Now.",
            }, 400)
            return

        if schedule_mode == "now":
            scheduled_at = None

        # Fail early if user wants to queue but Supabase / backend aren't set up
        try:
            from api_client import is_api_configured
            from db import is_configured
            if queue_post and not is_configured():
                self.send_json({
                    "success": False,
                    "error": (
                        "Supabase is not configured — cannot queue this clip.\n\n"
                        "Add these to your .env file, then restart the studio:\n"
                        "  SUPABASE_URL=https://YOUR_PROJECT.supabase.co\n"
                        "  SUPABASE_SERVICE_ROLE_KEY=your_service_role_key\n\n"
                        "Find them in Supabase → Project Settings → API."
                    ),
                }, 400)
                return
            if queue_post and not is_api_configured():
                self.send_json({
                    "success": False,
                    "error": (
                        "CLIP_API_BASE_URL is not set — cannot upload the video.\n\n"
                        "Add to .env, then restart:\n"
                        "  CLIP_API_BASE_URL=https://clips.hoochymoochy.xyz\n\n"
                        "Make sure the poster FastAPI server is running."
                    ),
                }, 400)
                return
        except Exception as e:
            if queue_post:
                self.send_json({
                    "success": False,
                    "error": f"Configuration error: {e}",
                }, 500)
                return

        # Duplicate URL guard (UI should prompt first; this is a safety net)
        try:
            from db import find_clips_by_youtube_url, is_configured
            if is_configured() and not allow_duplicate:
                existing = find_clips_by_youtube_url(url)
                if existing:
                    self.send_json({
                        "success": False,
                        "duplicate": True,
                        "error": "This YouTube URL already has clip(s) in the database.",
                        "clips": existing,
                    }, 409)
                    return
        except Exception:
            pass

        # Check if a previously extracted raw segment was provided
        segment_path = payload.get("segment_path", "").strip()
        run_url = url
        run_start = start
        run_end = end
        if segment_path and os.path.isfile(segment_path):
            run_url = segment_path
            run_start = "00:00:00"
            run_end = "99:59:59"

        # Build clean output base name under workspace/renders/
        _ensure_workspace_dirs()
        safe_title = re.sub(r"[^a-zA-Z0-9_\-]+", "_", title.lower()).strip("_")
        base_name = f"clip_{safe_title}" if safe_title else "dj_clip"
        out_file = os.path.join(RENDERS_DIR, f"{base_name}.mp4").replace("\\", "/")

        cmd = [
            sys.executable, "-u", "main.py",
            "--url", run_url,
            "--start", run_start,
            "--end", run_end,
            "--title", title,
            "--font", font,
            "--font-size", font_size,
            "--title-y", title_y,
            "--text-style", text_style,
            "--color", color,
            "--max-res", max_res,
            "--output", out_file,
        ]

        expected_outputs = []
        if layout == "both":
            cmd.append("--both")
            expected_outputs = [
                os.path.join(RENDERS_DIR, f"{base_name}_fullscreen.mp4").replace("\\", "/"),
                os.path.join(RENDERS_DIR, f"{base_name}_blur.mp4").replace("\\", "/"),
                os.path.join(PREVIEWS_DIR, f"{base_name}_compare.mp4").replace("\\", "/"),
            ]
        elif layout == "blur":
            cmd.append("--blur")
            expected_outputs = [out_file]
        else:
            expected_outputs = [out_file]

        if save_audio:
            cmd.append("--save-audio")

        if autopost and platforms:
            cmd.extend(["--post", ",".join(platforms)])
            if layout == "both" and choose_layout in ("fullscreen", "blur"):
                cmd.extend(["--choose", choose_layout])
            if dry_run:
                cmd.append("--dry-run")
            if caption:
                cmd.extend(["--caption", caption])
            if privacy:
                cmd.extend(["--privacy", privacy])

        def pick_primary_video(outputs: list[str]) -> str | None:
            if not outputs:
                return None
            preferred = []
            for f in outputs:
                name = os.path.basename(f).lower()
                if "_compare" in name or "previews" in f.replace("\\", "/"):
                    continue
                preferred.append(f)
            if layout == "both":
                for f in preferred:
                    if "_fullscreen" in os.path.basename(f).lower():
                        return f.replace("\\", "/")
            return (preferred[0] if preferred else outputs[0]).replace("\\", "/")

        def persist_source_meta(outputs: list[str]):
            seed = read_clip_source_meta(segment_path) if segment_path else {}
            write_clip_source_meta(
                [out_file, *(outputs or [])],
                {
                    **seed,
                    "youtube_url": url,
                    "title": title,
                    "start_time": start,
                    "end_time": end,
                },
            )

        def save_to_db(outputs: list[str]):
            persist_source_meta(outputs)
            if not queue_post:
                return None
            primary = pick_primary_video(outputs)
            if not primary:
                JOB_MANAGER.append_log("[Upload] No primary video found to upload.")
                return None
            try:
                result = queue_and_upload_clip(
                    youtube_url=url,
                    video_path=primary,
                    title=title or None,
                    caption=caption or None,
                    start_time=start,
                    end_time=end,
                    scheduled_at=scheduled_at,
                    platforms=platforms if platforms else None,
                    extra_meta_paths=[segment_path] if segment_path else None,
                )
            except Exception as e:
                JOB_MANAGER.append_log(f"[Upload] Failed to queue/upload: {e}")
                raise
            clip = result.get("clip") or {}
            when = scheduled_at or "immediately (queue ASAP)"
            JOB_MANAGER.append_log(
                f"[DB] Clip queued id={clip.get('id')} scheduled_at={when} "
                f"platforms={[c.get('platform') for c in result.get('channels', [])]}"
            )
            return result

        ok, msg = JOB_MANAGER.run_command(
            cmd,
            expected_outputs=expected_outputs,
            on_success=save_to_db,
        )
        self.send_json({"success": ok, "message": msg})

    def handle_api_comment_entries(self, payload: dict):
        """Scrape YouTube comments for most-liked timestamp entry points."""
        from comment_entries import DEFAULT_ENTRY_DURATION_SEC, DEFAULT_TOP_N, find_comment_entry_points
        from db import extract_youtube_video_id

        url = (payload.get("url") or "").strip()
        if not extract_youtube_video_id(url):
            self.send_json({
                "success": False,
                "error": "Paste a YouTube URL first — comment scraping needs a video link.",
                "entries": [],
            }, 400)
            return

        try:
            top_n = int(payload.get("top_n") or DEFAULT_TOP_N)
        except (TypeError, ValueError):
            top_n = DEFAULT_TOP_N
        try:
            duration_sec = int(payload.get("duration_sec") or DEFAULT_ENTRY_DURATION_SEC)
        except (TypeError, ValueError):
            duration_sec = DEFAULT_ENTRY_DURATION_SEC

        result = find_comment_entry_points(
            url,
            top_n=top_n,
            duration_sec=duration_sec,
        )
        status = 200 if result.get("success") else 502
        self.send_json(result, status)

    def handle_api_rewrite_caption(self, payload: dict):
        """Rewrite a comment into an engaging post caption via local Ollama."""
        from ollama_caption import rewrite_caption_with_ollama

        comment = (payload.get("comment") or payload.get("text") or "").strip()
        video_title = (payload.get("video_title") or payload.get("title") or "").strip()
        entry_timestamp = (payload.get("entry_timestamp") or payload.get("timestamp") or "").strip()
        model = (payload.get("model") or "").strip() or None
        if not comment and not video_title:
            self.send_json({"success": False, "error": "Missing comment or title.", "caption": ""}, 400)
            return

        result = rewrite_caption_with_ollama(
            comment,
            video_title=video_title,
            entry_timestamp=entry_timestamp,
            model=model,
        )
        status = 200 if result.get("caption") else 502
        self.send_json(result, status)

    def handle_api_fetch_segment(self, payload: dict):
        from db import is_valid_clip_source, normalize_clip_timestamp

        url = payload.get("url", "").strip()
        start = payload.get("start", "").strip()
        end = payload.get("end", "").strip()
        max_res = payload.get("max_res", "1080")
        start = normalize_clip_timestamp(start) or start
        end = normalize_clip_timestamp(end) or end

        if not url or not start or not end:
            self.send_json({"success": False, "error": "Missing required fields (url, start, or end)."}, 400)
            return

        if not is_valid_clip_source(url):
            self.send_json({
                "success": False,
                "error": (
                    "That source is not a YouTube URL or local MP4 file.\n"
                    "Paste the YouTube link in the URL field. "
                    "\"If you want to watch more DJ sets like this. Link in Bio.\" "
                    "is the post caption, not the video source."
                ),
            }, 400)
            return

        _ensure_workspace_dirs()
        clean_name = re.sub(r"[^a-zA-Z0-9_\-]+", "_", os.path.basename(url).split("?")[0].lower()).strip("_")
        if not clean_name:
            clean_name = "raw_segment"
        out_file = os.path.join(SEGMENTS_DIR, f"segment_{clean_name}_{int(time.time())}.mp4").replace("\\", "/")

        cmd = [
            sys.executable, "-u", "main.py",
            "--url", url,
            "--start", start,
            "--end", end,
            "--max-res", max_res,
            "--segment-only",
            "--output", out_file,
        ]

        def persist_segment_meta(outputs: list[str]):
            write_clip_source_meta(
                [out_file, *(outputs or [])],
                {
                    "youtube_url": url,
                    "start_time": start,
                    "end_time": end,
                },
            )

        ok, msg = JOB_MANAGER.run_command(
            cmd,
            expected_outputs=[out_file],
            on_success=persist_segment_meta,
        )
        self.send_json({
            "success": ok,
            "message": msg,
            "segment_path": out_file,
            "video_url": f"/video/{out_file}",
        })

    def handle_api_queue_post(self, payload: dict):
        url = payload.get("url", "").strip()
        video = payload.get("video", "").strip()
        title = payload.get("title", "").strip()
        caption = payload.get("caption", "").strip()
        tags = payload.get("tags")
        start = payload.get("start", "").strip()
        end = payload.get("end", "").strip()
        platforms = payload.get("platforms", [])
        schedule_mode = (payload.get("schedule_mode") or "now").strip().lower()
        scheduled_at = payload.get("scheduled_at")
        clip_id = (payload.get("clip_id") or "").strip() or None
        segment_path = (payload.get("segment_path") or "").strip() or None

        if not video:
            self.send_json({"success": False, "error": "No video specified."}, 400)
            return

        norm_video = os.path.normpath(video).replace("\\", "/")
        if not os.path.isfile(norm_video):
            self.send_json({"success": False, "error": f"Video file not found: {video}"}, 400)
            return

        if schedule_mode == "now":
            scheduled_at = None

        extra_paths = [segment_path] if segment_path else []

        try:
            result = queue_and_upload_clip(
                youtube_url=url,
                video_path=norm_video,
                title=title or None,
                caption=caption or None,
                tags=tags,
                start_time=start or None,
                end_time=end or None,
                scheduled_at=scheduled_at,
                platforms=platforms if platforms else None,
                extra_meta_paths=extra_paths,
                clip_id=clip_id,
            )
            clip_id = result.get("clip", {}).get("id")
            JOB_MANAGER.append_log(
                f"[DB] Clip queued+uploaded id={clip_id} "
                f"scheduled_at={scheduled_at or 'ASAP'}"
            )
            self.send_json({"success": True, "data": result})
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 500)

    def handle_api_post(self, payload: dict):
        video = payload.get("video", "").strip()
        title = payload.get("title", "").strip()
        caption = payload.get("caption", "").strip()
        platforms = payload.get("platforms", "all").strip()
        dry_run = payload.get("dry_run", True)
        privacy = payload.get("privacy", "public")
        discard_unused = payload.get("discard_unused", True)

        if not video:
            self.send_json({"success": False, "error": "No video specified."}, 400)
            return

        norm_video = os.path.normpath(video).lower()
        if "_compare" in os.path.basename(norm_video) or "previews" in norm_video.split(os.sep):
            self.send_json({
                "success": False,
                "error": "Reference comparison videos (_compare.mp4) cannot be posted to social media.\nPlease select Full Screen or Blur."
            }, 400)
            return

        if not os.path.isfile(video):
            self.send_json({"success": False, "error": f"Video file not found: {video}"}, 400)
            return

        cmd = [
            sys.executable, "-u", "uploader.py",
            "--video", video,
            "--platforms", platforms,
            "--privacy", privacy,
        ]
        if title:
            cmd.extend(["--title", title])
        if caption:
            cmd.extend(["--caption", caption])
        if dry_run:
            cmd.append("--dry-run")

        # Determine unused sibling layout to delete upon posting
        sibling = None
        if discard_unused:
            if "_fullscreen." in video:
                candidate = video.replace("_fullscreen.", "_blur.")
                if os.path.isfile(candidate):
                    sibling = candidate
            elif "_blur." in video:
                candidate = video.replace("_blur.", "_fullscreen.")
                if os.path.isfile(candidate):
                    sibling = candidate

        ok, msg = JOB_MANAGER.run_command(cmd)

        # Asynchronously delete unused sibling once post finishes
        if ok and sibling and os.path.isfile(sibling):
            def cleanup_unused():
                while True:
                    time.sleep(0.5)
                    state = JOB_MANAGER.get_state()
                    st = state.get("status")
                    if st in ("finished", "failed"):
                        if st == "finished" and os.path.isfile(sibling):
                            try:
                                os.remove(sibling)
                                JOB_MANAGER.append_log(f"[Cleanup] Deleted unused layout alternative: {sibling}")
                            except Exception as e:
                                JOB_MANAGER.append_log(f"[Warning] Could not remove unused layout: {e}")
                        break
            threading.Thread(target=cleanup_unused, daemon=True).start()

        self.send_json({"success": ok, "message": msg})

    def handle_api_setup_platform(self, platform: str):
        """
        Start platform connect on the poster backend when configured;
        otherwise fall back to local uploader.py setup on this machine.
        """
        platform = (platform or "").strip().lower()
        if platform not in ("youtube", "instagram", "tiktok"):
            self.send_json({"success": False, "error": f"Unsupported platform: {platform}"}, 400)
            return

        try:
            from api_client import connect_platform, is_api_configured
            if is_api_configured():
                result = connect_platform(platform)
                self.send_json(result)
                return
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 502)
            return

        flag = {
            "youtube": "--setup-youtube",
            "instagram": "--setup-instagram",
            "tiktok": "--setup-tiktok",
        }[platform]
        cmd = [sys.executable, "-u", "uploader.py", flag]
        ok, msg = JOB_MANAGER.run_command(cmd)
        self.send_json({
            "success": ok,
            "started": ok,
            "platform": platform,
            "message": msg if ok else msg,
            "host": "local",
        })

    def handle_api_disconnect_platform(self, platform: str):
        platform = (platform or "").strip().lower()
        if platform not in ("youtube", "instagram", "tiktok"):
            self.send_json({"success": False, "error": f"Unsupported platform: {platform}"}, 400)
            return
        try:
            from api_client import disconnect_platform, is_api_configured
            if not is_api_configured():
                self.send_json({
                    "success": False,
                    "error": "CLIP_API_BASE_URL not set — disconnect only works against the poster backend.",
                }, 400)
                return
            self.send_json(disconnect_platform(platform))
        except Exception as e:
            self.send_json({"success": False, "error": str(e)}, 502)

    def serve_video(self, requested_path: str):
        # Decode path and normalize
        unquoted = urllib.parse.unquote(requested_path).replace("\\", "/").lstrip("/")

        # Prevent path traversal
        workspace_root = os.path.abspath(".")
        candidate = os.path.abspath(os.path.join(workspace_root, unquoted))

        if not candidate.startswith(workspace_root):
            self.send_response(403)
            self.end_headers()
            self.wfile.write(b"Forbidden")
            return

        if not os.path.isfile(candidate) or not candidate.lower().endswith((".mp4", ".mov", ".mkv", ".webm")):
            self.send_response(404)
            self.end_headers()
            self.wfile.write(b"Video not found")
            return

        video_path = candidate
        file_size = os.path.getsize(video_path)
        range_header = self.headers.get("Range", None)

        # Support HTTP Byte-Range requests for seamless video scrub and playback
        if range_header:
            match = re.match(r"bytes=(\d+)-(\d*)", range_header)
            if match:
                start_byte = int(match.group(1))
                end_byte = int(match.group(2)) if match.group(2) else file_size - 1
                if start_byte >= file_size:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{file_size}")
                    self.end_headers()
                    return

                chunk_length = end_byte - start_byte + 1

                self.send_response(206)
                self.send_header("Content-Type", "video/mp4")
                self.send_header("Content-Range", f"bytes {start_byte}-{end_byte}/{file_size}")
                self.send_header("Content-Length", str(chunk_length))
                self.send_header("Accept-Ranges", "bytes")
                self.end_headers()

                with open(video_path, "rb") as f:
                    f.seek(start_byte)
                    bytes_remaining = chunk_length
                    while bytes_remaining > 0:
                        chunk_size = min(bytes_remaining, 64 * 1024)
                        data = f.read(chunk_size)
                        if not data:
                            break
                        try:
                            self.wfile.write(data)
                            bytes_remaining -= len(data)
                        except (ConnectionResetError, BrokenPipeError):
                            break
                return

        # Full file fallback
        self.send_response(200)
        self.send_header("Content-Type", "video/mp4")
        self.send_header("Content-Length", str(file_size))
        self.send_header("Accept-Ranges", "bytes")
        self.end_headers()

        with open(video_path, "rb") as f:
            while True:
                chunk = f.read(64 * 1024)
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (ConnectionResetError, BrokenPipeError):
                    break


# ==============================================================================
# Main Server Runner
# ==============================================================================

class ThreadingTCPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def run_server(port: int = 5000, open_browser: bool = True, host: str | None = None):
    # 0.0.0.0 so phones on the LAN/Tailscale can open /review
    bind_host = (host or os.environ.get("HOST", "0.0.0.0")).strip() or "0.0.0.0"
    server_address = (bind_host, port)
    try:
        httpd = ThreadingTCPServer(server_address, StudioRequestHandler)
    except OSError:
        # Fallback to port 5001 if 5000 is occupied
        port += 1
        server_address = (bind_host, port)
        httpd = ThreadingTCPServer(server_address, StudioRequestHandler)

    url = f"http://localhost:{port}"
    print("\n" + "=" * 60)
    print(">> DJ Set Clipper & Short Studio UI")
    print(f">> Dashboard running at: {url}")
    print(f">> Clip queue manager:   {url}/clips")
    print(f">> Discovery review:     {url}/review")
    print(f">> Bound to:             {bind_host}:{port}")
    print(">> Press Ctrl+C in this terminal to stop.")
    print("=" * 60 + "\n")

    if open_browser:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping server...")
        httpd.shutdown()


def main():
    p = argparse.ArgumentParser(description="DJ Set Clipper Web Studio")
    p.add_argument("--port", type=int, default=5000, help="Port to run web server on (default: 5000)")
    p.add_argument("--host", default=None, help="Bind host (default: 0.0.0.0 or HOST env)")
    p.add_argument("--no-browser", action="store_true", help="Do not automatically open the default browser")
    p.add_argument("--test-mode", action="store_true", help="Initialize and exit immediately for verification")
    args = p.parse_args()

    if args.test_mode:
        print("Test mode check: web_app imports and syntax valid.")
        sys.exit(0)

    run_server(port=args.port, open_browser=not args.no_browser, host=args.host)


if __name__ == "__main__":
    main()
