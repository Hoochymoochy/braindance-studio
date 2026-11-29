import { LandingAuthCta } from '@/components/landing/LandingAuthCta';
import { StudioShowcase } from '@/components/landing/StudioShowcase';

const WORKFLOW = [
  {
    step: '01',
    title: 'Bring your sound.',
    body: 'Start with your own DJ sets, live recordings, and promotional footage. Bring the content you want to turn into something more.',
  },
  {
    step: '02',
    title: 'Make it yours.',
    body: 'Shape the moment with precise editing, audio, captions, visual treatments, and reusable templates that match your identity.',
  },
  {
    step: '03',
    title: 'Send it further.',
    body: 'Export vertical content ready for TikTok, Instagram Reels, and YouTube Shorts. Give your audience another reason to discover the full set.',
  },
] as const;

export function LandingPage() {
  return (
    <div className="relative flex flex-1 flex-col overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute -left-1/4 top-[-18%] h-[65vh] w-[65vw] rounded-full bg-[radial-gradient(closest-side,rgba(94,234,212,0.06),transparent)] blur-2xl" />
        <div className="absolute -right-1/5 bottom-[10%] h-[50vh] w-[50vw] rounded-full bg-[radial-gradient(closest-side,rgba(255,255,255,0.035),transparent)] blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage:
              'url("data:image/svg+xml,%3Csvg viewBox=%270 0 200 200%27 xmlns=%27http://www.w3.org/2000/svg%27%3E%3Cfilter id=%27n%27%3E%3CfeTurbulence type=%27fractalNoise%27 baseFrequency=%270.85%27 numOctaves=%274%27 stitchTiles=%27stitch%27/%3E%3C/filter%3E%3Crect width=%27100%25%27 height=%27100%25%27 filter=%27url(%23n)%27/%3E%3C/svg%3E")',
          }}
        />
      </div>

      {/* Hero — brand, message, CTAs, editing experience */}
      <section className="relative mx-auto grid w-full max-w-[1400px] flex-1 grid-cols-1 items-center gap-10 px-4 py-10 sm:px-6 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] xl:gap-12 xl:overflow-hidden xl:py-0 xl:min-h-[calc(100vh-3.5rem)]">
        <div className="landing-rise relative z-10 max-w-xl space-y-6 xl:space-y-7">
          <p className="font-[family-name:var(--font-display)] text-[clamp(2.75rem,8vw,5.25rem)] font-semibold leading-[0.92] tracking-tight text-[var(--bd-text)]">
            Braindance
            <span className="mt-1 block text-[clamp(1.1rem,2.6vw,1.65rem)] font-medium tracking-[0.18em] text-[var(--bd-text-faint)] uppercase">
              Studio
            </span>
          </p>

          <h1 className="max-w-md font-[family-name:var(--font-display)] text-[clamp(1.35rem,3.2vw,1.85rem)] font-semibold leading-snug tracking-tight text-[var(--bd-text)]">
            Make your sets travel further.
          </h1>

          <p className="max-w-md text-sm leading-relaxed text-[var(--bd-text-muted)] sm:text-[15px]">
            Turn long-form DJ sets and performances into short-form content
            worth sharing. Edit, brand, and export clips built to bring more
            listeners back to the full experience.
          </p>

          <LandingAuthCta />
        </div>

        <div className="landing-float relative z-10 w-full min-w-0 max-w-lg justify-self-center sm:max-w-xl xl:max-w-none xl:justify-self-stretch">
          <StudioShowcase />
        </div>
      </section>

      {/* Workflow */}
      <section className="relative border-t border-[var(--bd-border-subtle)]">
        <div className="mx-auto grid max-w-[1400px] gap-12 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-3 lg:gap-14">
          {WORKFLOW.map((item) => (
            <div key={item.step} className="space-y-3">
              <p className="font-[family-name:var(--font-display)] text-xs tracking-[0.2em] text-[var(--bd-accent)]">
                {item.step}
              </p>
              <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold tracking-tight text-[var(--bd-text)]">
                {item.title}
              </h2>
              <p className="max-w-sm text-sm leading-relaxed text-[var(--bd-text-muted)]">
                {item.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Closing CTA */}
      <section className="relative border-t border-[var(--bd-border-subtle)]">
        <div className="landing-rise mx-auto flex max-w-[1400px] flex-col items-start gap-6 px-4 py-16 sm:px-6 sm:py-20 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl space-y-3">
            <h2 className="font-[family-name:var(--font-display)] text-[clamp(1.5rem,3.5vw,2.25rem)] font-semibold leading-tight tracking-tight text-[var(--bd-text)]">
              Your next set deserves more than one upload.
            </h2>
            <p className="max-w-md text-sm leading-relaxed text-[var(--bd-text-muted)]">
              Build a collection of short-form moments that keep your music
              moving.
            </p>
          </div>
          <LandingAuthCta primaryOnly />
        </div>
      </section>

      <footer className="relative border-t border-[var(--bd-border-subtle)]">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-3 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="font-[family-name:var(--font-display)] text-sm text-[var(--bd-text-faint)]">
            Braindance Studio
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--bd-text-faint)]">
            <span>Short-form editing for DJs, labels, and promoters.</span>
            <a href="/terms" className="hover:text-[var(--bd-text-muted)]">
              Terms
            </a>
            <a href="/privacy" className="hover:text-[var(--bd-text-muted)]">
              Privacy
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
