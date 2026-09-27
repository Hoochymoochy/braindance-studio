This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).
# DJ Set Clipper Web Studio & Discovery Review (Next.js)

## Getting Started
Modern Next.js web application for reviewing AI-discovered viral DJ clips and managing multi-platform social media publishing (YouTube Shorts, Instagram Reels, TikTok). Built to deploy directly to **Vercel**.

First, run the development server:
---

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
## Architecture Overview

```
┌────────────────────────────────────────┐
│             Vercel Cloud               │
│   Next.js 16 + React 19 + Tailwind     │
│  - Discovery Review Deck (Mobile)      │
│  - Clip Queue & Status Dashboard       │
│  - Manual Clip Submission Studio       │
└───────────────┬────────────────┬───────┘
                │                │
        Supabase Queries    API Proxy / Previews
                ▼                ▼
┌──────────────────────┐ ┌──────────────────────────────────────┐
│       Supabase       │ │     FastAPI Poster / GPU Server      │
│  - clips             │ │  (https://clips.hoochymoochy.xyz)    │
│  - channels          │ │  - yt-dlp & FFmpeg GPU rendering     │
│  - discovery_runs    │ │  - Ollama AI caption generation      │
│  - discovery_candidates│  - Playwright browser uploads (IG/TT) │
└──────────────────────┘ │  - YouTube Data API v3 uploads        │
                         └──────────────────────────────────────┘
┌────────────────────────────────────────────────────────┐
│                   Vercel Cloud                         │
│       Next.js 16 + React 19 + TypeScript + Tailwind    │
│  - Discovery Review Deck (Mobile Swipe)                │
│  - Clip Queue & Status Dashboard                       │
│  - Manual Clip Submission Studio                       │
└───────────────────┬────────────────┬───────────────────┘
                    │                │
            Supabase Queries    API Proxy / Previews
                    ▼                ▼
    ┌──────────────────────┐ ┌──────────────────────────────────────┐
    │       Supabase       │ │     FastAPI Poster / GPU Server      │
    │  - clips             │ │  (https://clips.hoochymoochy.xyz)    │
    │  - channels          │ │  - yt-dlp & FFmpeg GPU rendering     │
    │  - discovery_runs    │ │  - Ollama AI caption generation      │
    │  - candidates        │ │  - Playwright browser uploads (IG/TT) │
    └──────────────────────┘ │  - YouTube Data API v3 uploads        │
                             └──────────────────────────────────────┘
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.
---

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.
## Pages & Capabilities

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.
1. **Discovery Review Deck (`/`)**:
   - Mobile-first card deck to review candidates from the automated YouTube discovery pipeline.
   - In-browser HTML5 video player streaming preview cuts from the poster host.
   - One-tap **Approve** (schedules full GPU render & posting).
   - One-tap **Decline**:
     - *Clip is bad*: Discards candidate.
     - *Caption isn't good*: Calls Ollama AI on the host to rewrite the caption live.
   - Keyboard shortcuts: `A` / `Right Arrow` (Approve), `D` / `Left Arrow` (Decline), `Space` (Play/Pause).

## Learn More
2. **Clip Queue & Status Dashboard (`/queue`)**:
   - Live queue of all clips in Supabase with counts for `Queued`, `Scheduled`, `Publishing`, `Posted`, `Failed`.
   - Multi-platform channel status breakdown with direct live post links.
   - One-click **Retry** for failed channel uploads.
   - One-click **Post Now** to bypass schedule.
   - One-click **Delete** (cleans up Supabase rows and remote server files).

To learn more about Next.js, take a look at the following resources:
3. **Manual Clip Studio (`/studio`)**:
   - Slice any YouTube set by URL and timestamps (`00:15:00 → 00:15:30`).
   - **Find clip moments from comments** — scrapes timestamped reactions on the poster host (same clustering as discovery).
   - Click a moment to fill start/end and **auto-caption via Ollama**; regenerate anytime with the caption wand.
   - Duplicate URL checking against existing Supabase clips.
   - Typography selector with live CSS preview (`Viral Stroke`, `Neon Rave`, `Punchy Yellow`, `Dark Blur Box`, `Minimal`).
   - Target social platform toggles (YouTube, Instagram, TikTok).
   - Instant or scheduled posting.

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.
---

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!
## Deploying to Vercel (Step-by-Step)

## Deploy on Vercel
### Step 1: Push to GitHub
Commit and push the `web` folder to your GitHub repository:
Commit and push this repository to GitHub:
```bash
git add web
git commit -m "Add Next.js web application for Vercel deployment"
git add .
git commit -m "Convert repository to Next.js application for Vercel deployment"
git push origin main
```

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.
### Step 2: Import into Vercel
1. Log in to [Vercel](https://vercel.com/) and click **"Add New Project"**.
2. Select your repository: `Hoochymoochy/clipping_dj_sets`.
3. In **Project Configuration**:
   - **Root Directory**: Click *Edit* and select **`web`**.
   - **Root Directory**: Leave as default (`./`).
   - **Framework Preset**: *Next.js* (auto-detected).

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
### Step 3: Configure Environment Variables in Vercel
Add the following environment variables in the Vercel project settings:

| Variable | Value | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://wdicvftwawzjvbgzyyyc.supabase.co` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | `eyJhbGciOi...` | Supabase Service Role Key |
| `SUPABASE_SERVICE_ROLE_KEY` | *(Your Supabase Service Role Key)* | Supabase Service Role Key |
| `CLIP_API_BASE_URL` | `https://clips.hoochymoochy.xyz` | FastAPI poster server backend |
| `NEXT_PUBLIC_CLIP_API_BASE_URL` | `https://clips.hoochymoochy.xyz` | Public fallback for direct links |

### Step 4: Click Deploy
Vercel will build and deploy the Next.js app. Your live dashboard and mobile review deck will be available at your `*.vercel.app` domain!

---

## Local Development

```bash
cd web
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.
