import { LandingAuthCta } from '@/components/landing/LandingAuthCta';

export function LandingPage() {
  return (
    <div className="relative flex flex-1 flex-col overflow-hidden">
      {/* Atmospheric stage light — supports the vertical preview, not the main idea */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute -left-1/4 top-[-20%] h-[70vh] w-[70vw] rounded-full bg-[radial-gradient(closest-side,rgba(94,234,212,0.07),transparent)] blur-2xl" />
        <div className="absolute -right-1/4 bottom-[-10%] h-[55vh] w-[55vw] rounded-full bg-[radial-gradient(closest-side,rgba(255,255,255,0.04),transparent)] blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.035]"
          style={{
            backgroundImage:
              'url("data:image/svg+xml,%3Csvg viewBox=%270 0 200 200%27 xmlns=%27http://www.w3.org/2000/svg%27%3E%3Cfilter id=%27n%27%3E%3CfeTurbulence type=%27fractalNoise%27 baseFrequency=%270.85%27 numOctaves=%274%27 stitchTiles=%27stitch%27/%3E%3C/filter%3E%3Crect width=%27100%25%27 height=%27100%25%27 filter=%27url(%23n)%27/%3E%3C/svg%3E")',
          }}
        />
      </div>

      {/* Hero — one composition */}
      <section className="relative mx-auto grid w-full max-w-[1400px] flex-1 grid-cols-1 items-center gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-16 lg:py-0 lg:min-h-[calc(100vh-3.5rem)]">
        <div className="landing-rise relative z-10 max-w-xl space-y-7 lg:space-y-8">
          <p className="font-[family-name:var(--font-display)] text-[clamp(2.75rem,8vw,5.5rem)] font-semibold leading-[0.92] tracking-tight text-[var(--bd-text)]">
            Braindance
            <span className="mt-1 block text-[clamp(1.15rem,2.8vw,1.75rem)] font-medium tracking-[0.18em] text-[var(--bd-text-faint)] uppercase">
              Studio
            </span>
          </p>

          <h1 className="max-w-md text-lg font-medium leading-snug text-[var(--bd-text-muted)] sm:text-xl">
            Turn long sets into short-form that travels.
          </h1>

          <p className="max-w-sm text-sm leading-relaxed text-[var(--bd-text-faint)]">
            A minimal workspace for DJs, promoters, and labels — cut moments,
            apply templates, export for TikTok, Reels, and Shorts.
          </p>

          <LandingAuthCta />
        </div>

        {/* Dominant product visual — vertical short preview */}
        <div className="landing-float relative z-10 mx-auto flex w-full max-w-[280px] justify-center sm:max-w-[300px] lg:mx-0 lg:max-w-none lg:justify-end">
          <div className="relative aspect-[9/16] w-full max-w-[280px] overflow-hidden rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] shadow-[0_40px_80px_-20px_rgba(0,0,0,0.75)] sm:max-w-[300px]">
            <div className="absolute inset-0 bg-[linear-gradient(165deg,#0c0c10_0%,#14141a_45%,#0a0a0c_100%)]" />

            {/* Simulated set frame */}
            <div className="absolute inset-x-0 top-[12%] bottom-[28%] mx-3 overflow-hidden rounded-[2px] border border-white/5 bg-black/50">
              <div className="landing-scan absolute inset-0 bg-[linear-gradient(180deg,transparent_0%,rgba(94,234,212,0.06)_50%,transparent_100%)]" />
              <div className="absolute inset-x-4 top-1/2 flex -translate-y-1/2 flex-col gap-1.5 opacity-70">
                {Array.from({ length: 7 }).map((_, i) => (
                  <div
                    key={i}
                    className="landing-wave h-0.5 rounded-full bg-[var(--bd-accent)]/50"
                    style={{
                      width: `${45 + ((i * 17) % 50)}%`,
                      animationDelay: `${i * 0.12}s`,
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Hook overlay — product language */}
            <div className="absolute inset-x-4 bottom-[14%] text-center">
              <p className="font-[family-name:var(--font-display)] text-[13px] font-semibold leading-tight tracking-wide text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                that drop at 1:14:32
              </p>
            </div>

            {/* Compact timeline strip */}
            <div className="absolute inset-x-0 bottom-0 border-t border-[var(--bd-border-subtle)] bg-[var(--bd-bg)]/90 px-3 py-2.5">
              <div className="relative h-1 rounded-full bg-[var(--bd-border)]">
                <div className="landing-playhead absolute top-1/2 h-2.5 w-0.5 -translate-y-1/2 bg-[var(--bd-accent)]" />
                <div className="absolute left-[18%] top-0 h-full w-[28%] rounded-full bg-white/25" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* One-purpose section below the fold */}
      <section className="relative border-t border-[var(--bd-border-subtle)]">
        <div className="mx-auto grid max-w-[1400px] gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-3 lg:gap-12">
          {[
            {
              step: '01',
              title: 'Capture the moment',
              body: 'Upload a performance recording. Find peaks by ear and cut the moment that travels.',
            },
            {
              step: '02',
              title: 'Shape the cut',
              body: 'Trim on a focused timeline. Layer audio, captions, and branding with templates you control.',
            },
            {
              step: '03',
              title: 'Ship vertical',
              body: 'Preview the final 9:16, export, and publish when official platform connections are ready.',
            },
          ].map((item) => (
            <div key={item.step} className="space-y-3">
              <p className="font-[family-name:var(--font-display)] text-xs tracking-[0.2em] text-[var(--bd-accent)]">
                {item.step}
              </p>
              <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold tracking-tight text-[var(--bd-text)]">
                {item.title}
              </h2>
              <p className="max-w-xs text-sm leading-relaxed text-[var(--bd-text-muted)]">
                {item.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      <footer className="relative border-t border-[var(--bd-border-subtle)]">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-2 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="font-[family-name:var(--font-display)] text-sm text-[var(--bd-text-faint)]">
            Braindance Studio
          </p>
          <p className="text-xs text-[var(--bd-text-faint)]">
            Part of the Braindance ecosystem — help listeners discover DJs.
          </p>
        </div>
      </footer>
    </div>
  );
}
