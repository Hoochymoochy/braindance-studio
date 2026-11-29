/**
 * Visual recreation of the Braindance Studio editor chrome for the landing page.
 * Mirrors real workspace surfaces (9:16 preview, timeline lanes, captions, bumpers)
 * without inventing product features.
 */
export function StudioShowcase() {
  return (
    <div className="relative w-full min-w-0">
      <div className="overflow-hidden rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] shadow-[0_36px_80px_-28px_rgba(0,0,0,0.85)]">
        {/* Workspace chrome */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--bd-border-subtle)] px-3 py-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-[family-name:var(--font-display)] text-[11px] font-semibold tracking-tight text-[var(--bd-text)]">
              Warehouse set — peak hour
            </span>
            <span className="hidden shrink-0 rounded-sm border border-[var(--bd-border)] px-1.5 py-0.5 text-[8px] uppercase tracking-wider text-[var(--bd-text-faint)] sm:inline">
              Template
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] px-2 py-1 text-[9px] font-medium text-[var(--bd-text-muted)]">
              Export
            </span>
            <span className="rounded-sm bg-[var(--bd-accent)] px-2 py-1 text-[9px] font-semibold text-[var(--bd-bg)]">
              Play
            </span>
          </div>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_112px] gap-0 sm:grid-cols-[minmax(0,1fr)_132px]">
          {/* Preview stage */}
          <div className="relative flex items-center justify-center bg-[var(--bd-bg)] px-3 py-4 sm:px-5 sm:py-5">
            <div className="relative aspect-[9/16] w-full max-w-[148px] overflow-hidden rounded-sm border border-[var(--bd-border)] bg-black sm:max-w-[168px]">
              <div className="absolute inset-0 bg-[linear-gradient(165deg,#0c0c10_0%,#16161c_42%,#0a0a0c_100%)]" />

              <div className="absolute inset-x-0 top-[10%] bottom-[26%] mx-2 overflow-hidden rounded-[2px] border border-white/5 bg-black/45">
                <div className="landing-scan absolute inset-0 bg-[linear-gradient(180deg,transparent_0%,rgba(94,234,212,0.05)_50%,transparent_100%)]" />
                <div className="absolute inset-x-2.5 top-1/2 flex -translate-y-1/2 flex-col gap-1 opacity-70">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div
                      key={i}
                      className="landing-wave h-0.5 rounded-full bg-[var(--bd-accent)]/45"
                      style={{
                        width: `${42 + ((i * 19) % 48)}%`,
                        animationDelay: `${i * 0.11}s`,
                      }}
                    />
                  ))}
                </div>
              </div>

              <div className="absolute left-2 top-2 rounded-[2px] border border-white/10 bg-black/55 px-1.5 py-0.5">
                <p className="text-[7px] font-medium tracking-[0.14em] text-white/80 uppercase">
                  Night Shift
                </p>
              </div>

              <div className="absolute inset-x-2.5 bottom-[16%] text-center">
                <p className="font-[family-name:var(--font-display)] text-[11px] font-semibold leading-tight tracking-wide text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                  that drop at 1:14:32
                </p>
              </div>

              <div className="absolute inset-x-0 bottom-0 border-t border-white/10 bg-black/70 px-2 py-1">
                <div className="relative h-1 rounded-full bg-white/15">
                  <div className="landing-playhead absolute top-1/2 h-2 w-0.5 -translate-y-1/2 bg-[var(--bd-accent)]" />
                  <div className="absolute left-[16%] top-0 h-full w-[34%] rounded-full bg-white/30" />
                </div>
              </div>
            </div>
          </div>

          {/* Media rail */}
          <aside className="border-l border-[var(--bd-border-subtle)] bg-[var(--bd-surface)] p-2 sm:p-2.5">
            <p className="mb-1.5 text-[8px] font-bold tracking-wider text-[var(--bd-text-muted)] uppercase">
              Media
            </p>
            <div className="space-y-1">
              {[
                { name: 'Set master', meta: '1:48:12' },
                { name: 'Intro bumper', meta: '0:02.4' },
                { name: 'Outro sting', meta: '0:01.8' },
                { name: 'Room bed', meta: 'audio' },
              ].map((asset) => (
                <div
                  key={asset.name}
                  className="rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface-2)] px-1.5 py-1"
                >
                  <p className="truncate text-[9px] font-medium text-[var(--bd-text)]">
                    {asset.name}
                  </p>
                  <p className="font-mono text-[8px] text-[var(--bd-text-faint)]">
                    {asset.meta}
                  </p>
                </div>
              ))}
            </div>
          </aside>
        </div>

        {/* Timeline */}
        <div className="border-t border-[var(--bd-border)] bg-[var(--bd-surface)]">
          <div className="flex items-center gap-1.5 border-b border-[var(--bd-border-subtle)] px-2.5 py-1.5">
            <span className="rounded-sm bg-[var(--bd-accent)] px-1.5 py-0.5 text-[8px] font-bold text-[var(--bd-bg)]">
              Play
            </span>
            <span className="rounded-sm border border-[var(--bd-border)] px-1.5 py-0.5 text-[8px] font-semibold text-[var(--bd-text-muted)]">
              Split
            </span>
            <span className="rounded-sm border border-amber-500/35 bg-[var(--bd-accent-dim)] px-1.5 py-0.5 text-[8px] font-semibold text-[var(--bd-warning)]">
              Caption
            </span>
            <span className="ml-auto font-mono text-[8px] text-[var(--bd-text-faint)]">
              00:14.2
            </span>
          </div>

          <div className="relative space-y-1 overflow-hidden px-2.5 py-2">
            <div className="landing-playhead-line pointer-events-none absolute inset-y-2 left-[42%] z-10 w-px bg-[var(--bd-accent)]" />

            <TimelineLane
              label="V1"
              segments={[
                { label: 'Intro', width: '14%', tone: 'bumper' },
                { label: 'Peak cut', width: '46%', tone: 'clip' },
                { label: 'Outro', width: '12%', tone: 'bumper' },
              ]}
            />
            <TimelineLane
              label="A1"
              segments={[{ label: 'Room bed', width: '70%', tone: 'audio' }]}
            />
            <TimelineLane
              label="Aa"
              segments={[
                { label: 'Caption', width: '26%', offset: '34%', tone: 'caption' },
              ]}
            />
          </div>
        </div>
      </div>

      <p className="mt-2.5 hidden text-[10px] tracking-wide text-[var(--bd-text-faint)] sm:block">
        Vertical preview · timeline · audio · bumpers · captions · templates
      </p>
    </div>
  );
}

function TimelineLane({
  label,
  segments,
}: {
  label: string;
  segments: Array<{
    label: string;
    width: string;
    offset?: string;
    tone: 'clip' | 'bumper' | 'audio' | 'caption';
  }>;
}) {
  const toneClass = {
    clip: 'border-[var(--bd-accent-border)] bg-[var(--bd-accent-dim)] text-[var(--bd-accent)]',
    bumper:
      'border-[var(--bd-border)] bg-[var(--bd-surface-2)] text-[var(--bd-text-muted)]',
    audio: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300/90',
    caption: 'border-amber-500/35 bg-amber-500/10 text-[var(--bd-warning)]',
  } as const;

  return (
    <div className="flex items-center gap-1.5">
      <span className="w-5 shrink-0 text-right font-mono text-[8px] text-[var(--bd-text-faint)]">
        {label}
      </span>
      <div className="relative h-6 min-w-0 flex-1 rounded-sm border border-[var(--bd-border-subtle)] bg-[var(--bd-bg)]">
        {segments.map((seg) => (
          <div
            key={`${label}-${seg.label}`}
            className={`absolute top-0.5 bottom-0.5 flex items-center overflow-hidden rounded-[2px] border px-1 text-[8px] font-medium ${toneClass[seg.tone]}`}
            style={{
              left: seg.offset || '6%',
              width: seg.width,
            }}
          >
            <span className="truncate">{seg.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
