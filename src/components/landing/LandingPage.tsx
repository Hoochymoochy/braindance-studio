import { StudioShowcase } from '@/components/landing/StudioShowcase';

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

      <section className="relative mx-auto grid w-full max-w-[1400px] flex-1 grid-cols-1 items-center gap-10 px-4 py-10 sm:px-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:gap-10 xl:overflow-hidden xl:py-0 xl:min-h-[calc(100vh-3.5rem)]">
        <div className="landing-rise relative z-10 max-w-2xl space-y-7 xl:space-y-8">
          <p className="font-[family-name:var(--font-display)] text-[clamp(3.25rem,10vw,6.5rem)] font-bold leading-[0.88] tracking-[-0.04em] text-[var(--bd-text)]">
            Braindance
            <span className="mt-1.5 block text-[clamp(1rem,2.4vw,1.35rem)] font-semibold tracking-[0.22em] text-[var(--bd-text-faint)] uppercase">
              Studio
            </span>
          </p>

          <h1 className="font-[family-name:var(--font-display)] text-[clamp(2.4rem,6.5vw,4.25rem)] font-bold leading-[0.95] tracking-[-0.035em] text-[var(--bd-text)]">
            <span className="block">Edit once.</span>
            <span className="block">Post everywhere.</span>
            <span className="block text-[var(--bd-accent)]">Fast.</span>
          </h1>
        </div>

        <div className="landing-float relative z-10 w-full min-w-0 max-w-lg justify-self-center sm:max-w-xl xl:max-w-none xl:justify-self-stretch">
          <StudioShowcase />
        </div>
      </section>
    </div>
  );
}
