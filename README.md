# Clipping DJ Sets

Turn YouTube DJ sets, festival recordings, or local videos into modern vertical shorts (1080x1920) optimized for TikTok, Instagram Reels, and YouTube Shorts.

Equipped with GPU hardware acceleration, viral text styles, built-in font presets, color grading, standalone audio extraction (MP3/WAV/M4A/FLAC), and a dual-run comparison mode to preview fullscreen vs. blurred layouts side-by-side.

---

## Quick Start (Windows)

### 1. Launch the Visual Web Studio (Recommended)
Simply double-click **`launch_ui.bat`** or run:
```powershell
python web_app.py
```
This opens the dark-themed visual studio in your browser at `http://localhost:5000`:
- Interactive video clipping with start/end time controls
- Title overlays, font presets (`impact`, `bahnschrift`, etc.), and viral text styles
- In-browser video player with instant playback of generated shorts
- Queue clips to Supabase for **remote** posting (`Post now` or scheduled later)
- Live streaming terminal log console

> **Posting lives in a separate project:** `../clip_poster_server`  
> This studio only generates clips and writes queue rows. Run `python worker.py` in that folder to poll the queue and upload to YouTube / Instagram / TikTok.

---

### 2. Command Line Usage (CLI)

1. **Prerequisites**:
   ```powershell
   # Install FFmpeg (if not already installed)
   winget install Gyan.FFmpeg.Essentials

   # Install Python requirements
   pip install -r requirements.txt
   ```
   *(Note: `main.py` dynamically detects FFmpeg and newly installed tools without requiring a terminal reboot).*

2. **Clip a set (Default: Full Screen 9:16 + Impact Font + TikTok Stroke)**:
   ```powershell
   python main.py `
       --url "https://www.youtube.com/watch?v=VIDEO_ID" `
       --start 00:29:03 `
       --end 00:29:33 `
       --title "FRED AGAIN - BOILER ROOM" `
       --output fred_clip.mp4
   ```

---

## Key Features

### 1. Run Both Styles at the Same Time (`--both`)
Download the video once and export all 3 formats simultaneously:
1. `clip_fullscreen.mp4`: Edge-to-edge 9:16 vertical crop.
2. `clip_blur.mp4`: Centered original wide frame with blurred background bars.
3. `workspace/previews/clip_compare.mp4`: Synchronized side-by-side reference video comparing both layouts in one frame (isolated in `workspace/previews/`).

```powershell
python main.py `
    --url "https://www.youtube.com/watch?v=VIDEO_ID" `
    --start 00:15:00 `
    --end 00:15:30 `
    --title "SKRILLEX - RED ROCKS" `
    --font bahnschrift `
    --text-style neon `
    --both `
    --output skrillex.mp4
```

> **Smart Folder Organization & Auto-Cleanup**:
> - **`workspace/renders/`**: Finished vertical shorts waiting to preview / queue (fullscreen, blur, etc.).
> - **`workspace/previews/`**: Reference comparison videos (`_compare.mp4`) are automatically saved here for quick visual checking and are **strictly blocked from social media upload**.
> - **`workspace/posted/`**: When you post a video to social media, it is automatically moved to the `workspace/posted/` archive folder.
> - **`workspace/segments/`**: Raw YouTube time-range cuts from Step 1 (before vertical short rendering).
> - **Automatic Layout Pruning**: When posting from `--both`, specify `--choose fullscreen` (default) or `--choose blur`. The selected layout is posted and archived into `workspace/posted/`, while the unused alternative layout is automatically deleted so your workspace stays clean!

### 2. Standalone Side-by-Side Comparison (`--compare`)
To generate only the comparison video:
```powershell
python main.py `
    --url "https://www.youtube.com/watch?v=VIDEO_ID" `
    --start 00:05:10 `
    --end 00:05:40 `
    --title "PEGGY GOU" `
    --compare `
    --output peggy_compare.mp4
```

### 3. Font Presets (`--font`)
You can pass font preset names directly without hunting for file paths:
- `impact` (Default): Bold, punchy classic font for shorts and viral reels.
- `bahnschrift`: Ultra-modern German DIN geometric sans-serif (great for EDM/house).
- `gothic`: Century Gothic Bold, clean aesthetic.
- `segoe`: Segoe UI Bold.
- `arial`: Arial Bold.
- `trebuchet`: Trebuchet MS Bold.
- `verdana`: Verdana Bold.
- Or pass any custom `.ttf`/`.otf` path (e.g. `--font "C:\Path\To\MyFont.ttf"`).

```powershell
python main.py --url "..." --start 00:01:00 --end 00:01:30 --title "FISHER" --font bahnschrift
```

### 4. Text Overlay Styles (`--text-style`)
- `stroke` (Default): Clean white lettering with thick black outline & drop shadow (viral TikTok/Reels look without clunky background boxes).
- `neon`: Vibrant cyan glow with black stroke (rave / festival aesthetic).
- `yellow`: High-contrast punchy yellow with black outline.
- `box`: Semi-transparent dark background pill.
- `minimal`: Elegant white typography with drop shadow.

```powershell
python main.py --url "..." --start 00:01:00 --end 00:01:30 --title "CHARLOTTE DE WITTE" --text-style neon
```

### 5. Video Color Grading (`--color`)
- `none` (Default): Original colors untouched.
- `vibrant` / `rave`: +25% saturation, +10% contrast for energetic festival lights.
- `warm`: Warmer golden-hour / club tones.
- `cool`: Deep cyber / blue tones.

```powershell
python main.py --url "..." --start 00:01:00 --end 00:01:30 --title "BICEP" --color vibrant
```

### 6. Extract Audio (`--save-audio` / `--audio-only`)
- **Video + Audio**: Export both the vertical video short AND a high-quality `.mp3` with artist title metadata:
  ```powershell
  python main.py --url "..." --start 00:10:00 --end 00:10:30 --title "CHRIS LAKE" --save-audio
  ```
- **Audio Only**: Skip video rendering completely and download the audio in 1-2 seconds:
  ```powershell
  python main.py --url "..." --start 00:10:00 --end 00:10:30 --title "CHRIS LAKE" --audio-only --audio-format mp3
  ```
  *(Supported formats: `mp3`, `wav`, `m4a`, `flac`).*

### 7. Auto-Post to YouTube Shorts, Instagram Reels & TikTok (`--post`)
Automatically publish rendered clips straight to social media or upload existing videos:
- **Clip & Post in one command**:
  ```powershell
  python main.py `
      --url "https://www.youtube.com/watch?v=VIDEO_ID" `
      --start 00:20:00 `
      --end 00:20:30 `
      --title "FISHER AT COACHELLA" `
      --post all `
      --output fisher.mp4
  ```
- **Post specific platforms**:
  ```powershell
  python main.py --url "..." --start 00:10:00 --end 00:10:30 --title "CHRIS LAKE" --post youtube,instagram
  ```
- **Test with Dry Run** (simulates caption formatting & duration checks without publishing):
  ```powershell
  python main.py --url "..." --start 00:10:00 --end 00:10:30 --title "TEST" --post all --dry-run
  ```

---

## Social Media Setup & Credentials

Before posting live, configure your platform credentials once:

### Quick Setup Wizard
Run the interactive onboarding wizard:
```powershell
python uploader.py --setup
```
This creates a local `config.json` (protected by `.gitignore`).

### Platform Credentials Breakdown

1. **YouTube Shorts (Official Google YouTube Data API v3)**:
   - Go to [Google Cloud Console](https://console.cloud.google.com/) -> Create a project -> Enable **YouTube Data API v3**.
   - Under **APIs & Services > Credentials**, create an **OAuth 2.0 Client ID** (Application type: *Desktop App*).
   - Download the client JSON file and save it as `client_secrets.json` in this project directory.
   - On the first run, a browser tab opens to authorize your YouTube channel and saves `token.json` for subsequent headless runs.

2. **Instagram Reels (Browser session via Playwright)**:
   - Instagram blocks password / API logins from scripts (CAA). Uploads use a saved Chromium profile, same approach as TikTok:
     ```powershell
     python uploader.py --setup-instagram
     ```
     *(Or click **"📸 Instagram Login"** in the Web Studio).*
   - A browser window opens to Instagram. Log in normally and wait until the script detects your feed.
   - The login is saved under `instagram_browser/`. Subsequent uploads reuse that profile headlessly.

3. **TikTok (TikTok Studio via Playwright)**:
   - Run the one-time interactive browser login:
     ```powershell
     python uploader.py --setup-tiktok
     ```
     *(Or click **"🔑 TikTok Login"** in the Web Studio).*
   - A Chromium browser window opens to TikTok Studio. Log into your account and complete any captcha.
   - Return to the terminal and press Enter. Your login session is saved in `tiktok_session/` for automated headless uploads.

### Standalone Video Uploader (`uploader.py`)
Already have an MP4 video you want to publish without re-rendering? Use `uploader.py` directly:
```powershell
# Dry run test
python uploader.py --video myclip.mp4 --title "FRED AGAIN" --platforms all --dry-run

# Live upload to YouTube Shorts as unlisted (for private preview)
python uploader.py --video myclip.mp4 --title "FRED AGAIN" --platforms youtube --privacy unlisted

# Live upload to all three platforms
python uploader.py --video myclip.mp4 --title "FRED AGAIN" --platforms all
```

---

## GPU Acceleration

Hardware acceleration is enabled automatically:
- **NVIDIA / DirectX Hardware Encoding (`h264_mf` / `h264_nvenc`)**: Offloads H.264 video encoding to your GPU, rendering at **~8.5x real-time speed**.
- **Hardware Decoding (`-hwaccel auto`)**: Video frame decoding is accelerated through Direct3D/DXVA2.
- To force CPU encoding, simply pass `--cpu`.

---

## CLI Options Reference

| Flag | Description | Default |
| --- | --- | --- |
| `--url` | YouTube video URL or path to a local video file | *(Required)* |
| `--start` | Clip start time (`HH:MM:SS` or `MM:SS`) | *(Required)* |
| `--end` | Clip end time (`HH:MM:SS` or `MM:SS`) | *(Required)* |
| `--title` | Title text to overlay on the video & save to audio ID3 tags | `""` |
| `--output` | Destination video filename | `short.mp4` |
| `--post` | Target platforms to publish to: `all`, or comma-separated `youtube,instagram,tiktok` | `None` |
| `--caption` | Custom post caption (default: auto-formatted with DJ hashtags) | Auto |
| `--tags` | Custom comma-separated tags / hashtags for social media | Auto |
| `--privacy` | YouTube Shorts privacy status: `public`, `unlisted`, `private` | `public` |
| `--dry-run` | Simulate social media upload and validate video without publishing | `False` |
| `--font` | Font preset name (`impact`, `bahnschrift`, etc.) or path to a `.ttf`/`.otf` file | `impact` |
| `--font-size` | Font size in pixels (default: 52, fitting ~2/4 of screen width) | `52` |
| `--title-y` | Vertical position expression or pixel value (default: 1/4 height down) | `h*0.25` |
| `--text-style` | Title text style: `stroke`, `box`, `neon`, `yellow`, `minimal` | `stroke` |
| `--color` | Color grade: `none`, `vibrant`, `rave`, `warm`, `cool` | `none` |
| `--mode` | Layout: `fullscreen` (edge-to-edge), `blur` (bars), `landscape` (16:9), `compare` | `fullscreen` |
| `--both` | Export both fullscreen and blur shorts PLUS a side-by-side comparison video | `False` |
| `--compare` | Export only the side-by-side comparison video | `False` |
| `--blur` | Shortcut for `--mode blur` | `False` |
| `--landscape` | Shortcut for `--mode landscape` (16:9 widescreen) | `False` |
| `--save-audio` | Also export a standalone audio file alongside the video short | `False` |
| `--audio-only` | Only download and export the audio file (skips video rendering) | `False` |
| `--audio-format` | Format for standalone audio export (`mp3`, `wav`, `m4a`, `flac`) | `mp3` |
| `--audio-output` | Custom output filename for the exported audio file | Auto-derived |
| `--max-res` | Maximum video height to download (`720`, `1080`, `1440`, `2160`, `max`) | `1080` |
| `--choose` | When using `--both` with `--post`, select layout to publish: `fullscreen` or `blur` (deletes the other) | `fullscreen` |
| `--cpu` | Force CPU software encoding (`libx264`) instead of auto-detecting GPU | `False` |

