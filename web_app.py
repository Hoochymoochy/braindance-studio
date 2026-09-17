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
                pre_files = {f: os.path.getmtime(f) for f in glob.glob("*.mp4")}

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
                post_files = {f: os.path.getmtime(f) for f in glob.glob("*.mp4")}
                new_or_updated = [
                    f for f, mtime in post_files.items()
                    if f not in pre_files or mtime > pre_files[f]
                ]

                # If specific expected outputs were specified, check them
                found_outputs = []
                if expected_outputs:
                    for exp in expected_outputs:
                        if os.path.isfile(exp):
                            found_outputs.append(exp)

                for f in new_or_updated:
                    if f not in found_outputs:
                        found_outputs.append(f)

                with self.lock:
                    self.current_process = None
                    self.output_videos = found_outputs
                    if return_code == 0:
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
                    except Exception as e:
                        self.append_log(f"\n[DB] Failed to save clip to Supabase: {e}")
            except Exception as e:
                with self.lock:
                    self.current_process = None
                    self.status = "failed"
                    self.append_log(f"\n[JobManager] Exception during execution: {e}")

        t = threading.Thread(target=worker, daemon=True)
        t.start()
        return True, "Job started successfully."


JOB_MANAGER = JobManager()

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
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path in ("/", "/index.html"):
            self.serve_index()
        elif path == "/api/status":
            self.handle_api_status()
        elif path == "/api/job":
            self.send_json(JOB_MANAGER.get_state())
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

        if path == "/api/clip":
            self.handle_api_clip(payload)
        elif path == "/api/fetch-segment":
            self.handle_api_fetch_segment(payload)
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
            self.handle_api_setup_tiktok()
        elif path == "/api/setup-instagram":
            self.handle_api_setup_instagram()
        else:
            self.send_json({"success": False, "error": "Unknown API endpoint"}, 404)

    # --------------------------------------------------------------------------
    # Handlers
    # --------------------------------------------------------------------------

    def serve_index(self):
        template_path = os.path.join(os.path.dirname(__file__), "templates", "index.html")
        if not os.path.isfile(template_path):
            self.send_response(500)
            self.end_headers()
            self.wfile.write(b"templates/index.html not found!")
            return

        with open(template_path, "rb") as f:
            content = f.read()

        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(content)
        self.wfile.flush()
        self.close_connection = True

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
        os.makedirs("posted", exist_ok=True)
        os.makedirs("previews", exist_ok=True)

        # Auto-migrate any legacy compare videos in root to previews/
        for comp in glob.glob("*_compare.mp4"):
            try:
                dest = os.path.join("previews", os.path.basename(comp))
                if not os.path.exists(dest):
                    os.rename(comp, dest)
            except Exception:
                pass

        all_root_mp4 = [os.path.basename(f) for f in glob.glob("*.mp4")]
        active_videos = [f for f in all_root_mp4 if "_compare" not in f]
        active_videos.sort(key=lambda f: os.path.getmtime(f) if os.path.isfile(f) else 0, reverse=True)

        posted_videos = [os.path.join("posted", os.path.basename(f)).replace("\\", "/") for f in glob.glob("posted/*.mp4")]
        posted_videos.sort(key=lambda f: os.path.getmtime(f) if os.path.isfile(f) else 0, reverse=True)

        preview_videos = [os.path.join("previews", os.path.basename(f)).replace("\\", "/") for f in glob.glob("previews/*.mp4")]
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
        }
        try:
            from db import is_configured
            data["supabase_configured"] = is_configured()
        except Exception:
            pass
        self.send_json(data)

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

    def handle_api_clip(self, payload: dict):
        url = payload.get("url", "").strip()
        start = payload.get("start", "").strip()
        end = payload.get("end", "").strip()
        title = payload.get("title", "").strip()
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

        if schedule_mode == "later" and not scheduled_at:
            self.send_json({
                "success": False,
                "error": "Pick a date/time to schedule, or choose Post Now.",
            }, 400)
            return

        if schedule_mode == "now":
            scheduled_at = None

        # Fail early if user wants to queue but Supabase isn't set up
        try:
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
        except Exception as e:
            if queue_post:
                self.send_json({
                    "success": False,
                    "error": f"Database module error: {e}",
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

        # Build clean output base name
        safe_title = re.sub(r"[^a-zA-Z0-9_\-]+", "_", title.lower()).strip("_")
        base_name = f"clip_{safe_title}" if safe_title else "dj_clip"
        out_file = f"{base_name}.mp4"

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
                f"{base_name}_fullscreen.mp4",
                f"{base_name}_blur.mp4",
                os.path.join("previews", f"{base_name}_compare.mp4").replace("\\", "/"),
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

        def save_to_db(outputs: list[str]):
            if not queue_post:
                return None
            try:
                from db import is_configured, save_clip
            except Exception as e:
                JOB_MANAGER.append_log(f"[DB] Import error: {e}")
                return None

            if not is_configured():
                JOB_MANAGER.append_log(
                    "[DB] Supabase not configured — clip was generated locally but not queued."
                )
                return None

            primary = pick_primary_video(outputs)
            result = save_clip(
                youtube_url=url,
                storage_url=primary,
                title=title or None,
                start_time=start,
                end_time=end,
                scheduled_at=scheduled_at,
                platforms=platforms if platforms else None,
            )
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
            on_success=save_to_db if queue_post else None,
        )
        self.send_json({"success": ok, "message": msg})

    def handle_api_fetch_segment(self, payload: dict):
        url = payload.get("url", "").strip()
        start = payload.get("start", "").strip()
        end = payload.get("end", "").strip()
        max_res = payload.get("max_res", "1080")

        if not url or not start or not end:
            self.send_json({"success": False, "error": "Missing required fields (url, start, or end)."}, 400)
            return

        os.makedirs("segments", exist_ok=True)
        clean_name = re.sub(r"[^a-zA-Z0-9_\-]+", "_", os.path.basename(url).split("?")[0].lower()).strip("_")
        if not clean_name:
            clean_name = "raw_segment"
        out_file = os.path.join("segments", f"segment_{clean_name}_{int(time.time())}.mp4").replace("\\", "/")

        cmd = [
            sys.executable, "-u", "main.py",
            "--url", url,
            "--start", start,
            "--end", end,
            "--max-res", max_res,
            "--segment-only",
            "--output", out_file,
        ]

        ok, msg = JOB_MANAGER.run_command(cmd, expected_outputs=[out_file])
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
        start = payload.get("start", "").strip()
        end = payload.get("end", "").strip()
        platforms = payload.get("platforms", [])
        schedule_mode = (payload.get("schedule_mode") or "now").strip().lower()
        scheduled_at = payload.get("scheduled_at")

        if not video:
            self.send_json({"success": False, "error": "No video specified."}, 400)
            return

        norm_video = os.path.normpath(video).replace("\\", "/")
        if not os.path.isfile(norm_video):
            self.send_json({"success": False, "error": f"Video file not found: {video}"}, 400)
            return

        try:
            from db import is_configured, save_clip
            if not is_configured():
                self.send_json({
                    "success": False,
                    "error": (
                        "Supabase is not configured in .env.\n"
                        "Please add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to your .env file."
                    ),
                }, 400)
                return

            if schedule_mode == "now":
                scheduled_at = None

            result = save_clip(
                youtube_url=url or norm_video,
                storage_url=norm_video,
                title=title or None,
                start_time=start or None,
                end_time=end or None,
                scheduled_at=scheduled_at,
                platforms=platforms if platforms else None,
            )
            JOB_MANAGER.append_log(
                f"[DB] Clip queued via API id={result.get('clip', {}).get('id')} scheduled_at={scheduled_at or 'ASAP'}"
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

    def handle_api_setup_tiktok(self):
        cmd = [sys.executable, "-u", "uploader.py", "--setup-tiktok"]
        ok, msg = JOB_MANAGER.run_command(cmd)
        self.send_json({"success": ok, "message": msg})

    def handle_api_setup_instagram(self):
        cmd = [sys.executable, "-u", "uploader.py", "--setup-instagram"]
        ok, msg = JOB_MANAGER.run_command(cmd)
        self.send_json({"success": ok, "message": msg})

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


def run_server(port: int = 5000, open_browser: bool = True):
    server_address = ("127.0.0.1", port)
    try:
        httpd = ThreadingTCPServer(server_address, StudioRequestHandler)
    except OSError:
        # Fallback to port 5001 if 5000 is occupied
        port += 1
        server_address = ("127.0.0.1", port)
        httpd = ThreadingTCPServer(server_address, StudioRequestHandler)

    url = f"http://localhost:{port}"
    print("\n" + "=" * 60)
    print(">> DJ Set Clipper & Short Studio UI")
    print(f">> Dashboard running at: {url}")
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
    p.add_argument("--no-browser", action="store_true", help="Do not automatically open the default browser")
    p.add_argument("--test-mode", action="store_true", help="Initialize and exit immediately for verification")
    args = p.parse_args()

    if args.test_mode:
        print("Test mode check: web_app imports and syntax valid.")
        sys.exit(0)

    run_server(port=args.port, open_browser=not args.no_browser)


if __name__ == "__main__":
    main()
