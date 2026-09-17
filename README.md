# Clipping DJ Sets

Turn YouTube DJ sets, festival recordings, or local videos into modern vertical shorts (1080x1920) optimized for TikTok, Instagram Reels, and YouTube Shorts.

Equipped with GPU hardware acceleration, viral text styles, built-in font presets, color grading, standalone audio extraction (MP3/WAV/M4A/FLAC), and a dual-run comparison mode to preview fullscreen vs. blurred layouts side-by-side.

---

## Quick Start (Windows)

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
3. `clip_compare.mp4`: Synchronized side-by-side video comparing both layouts in one frame.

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
| `--cpu` | Force CPU software encoding (`libx264`) instead of auto-detecting GPU | `False` |
