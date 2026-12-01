/**
 * Visual recreation of the Braindance Studio editor chrome for the landing page.
 * Minimal mock — quiet labels, clean structure.
 */
export function StudioShowcase() {
  return (
    <div className="relative w-full min-w-0">
      <div className="overflow-hidden rounded-sm border border-[var(--bd-border)] bg-[var(--bd-surface)] shadow-[0_36px_80px_-28px_rgba(0,0,0,0.85)]">
        {/* Workspace chrome */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--bd-border-subtle)] px-3 py-2">
          <span className="truncate text-[11px] text-[var(--bd-text-muted)]">
            Clip 01
          </span>
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-[10px] text-[var(--bd-text-faint)]">Export</span>
            <span className="rounded-sm bg-[var(--bd-accent)] px-2 py-0.5 text-[10px] font-medium text-[var(--bd-bg)]">
              Play
            </span>
          </div>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-0 sm:grid-cols-[minmax(0,1fr)_112px]">
          {/* Preview stage */}
          <div className="relative flex items-center justify-center bg-[var(--bd-bg)] px-3 py-4 sm:px-5 sm:py-5">
            <div className="relative aspect-[9/16] w-full max-w-[148px] overflow-hidden rounded-sm border border-[var(--bd-border)] bg-black sm:max-w-[168px]">
              <div className="absolute inset-0 bg-[linear-gradient(165deg,#0c0c10_0%,#16161c_42%,#0a0a0c_100%)]" />
            </div>
          </div>

          {/* Media rail */}
          <aside className="border-l border-[var(--bd-border-subtle)] bg-[var(--bd-surface)] p-2 sm:p-2.5">
            <p className="mb-2 text-[9px] tracking-wide text-[var(--bd-text-faint)]">
              Media
            </p>
            <div className="space-y-1.5">
              {['Set', 'Intro', 'Outro', 'Audio'].map((name) => (
                <div
                  key={name}
                  className="rounded-sm border border-[var(--bd-border-subtle)] bg-[var(--bd-surface-2)] px-1.5 py-1.5"
                >
                  <p className="truncate text-[9px] text-[var(--bd-text-muted)]">
                    {name}
                  </p>
                </div>
              ))}
            </div>
          </aside>
        </div>

        {/* Timeline */}
        <div className="border-t border-[var(--bd-border)] bg-[var(--bd-surface)]">
          <div className="flex items-center gap-3 border-b border-[var(--bd-border-subtle)] px-2.5 py-1.5">
            <span className="text-[9px] text-[var(--bd-text-faint)]">Play</span>
            <span className="text-[9px] text-[var(--bd-text-faint)]">Split</span>
            <span className="ml-auto font-mono text-[9px] text-[var(--bd-text-faint)]">
              00:14
            </span>
          </div>

          <div className="relative space-y-1 overflow-hidden px-2.5 py-2">
            <div className="landing-playhead-line pointer-events-none absolute inset-y-2 left-[42%] z-10 w-px bg-[var(--bd-accent)]" />

            <TimelineLane
              label="V"
              segments={[
                { left: '6%', width: '14%', tone: 'bumper' },
                { left: '22%', width: '46%', tone: 'clip' },
                { left: '70%', width: '12%', tone: 'bumper' },
              ]}
            />
            <TimelineLane
              label="A"
              segments={[{ left: '6%', width: '70%', tone: 'audio' }]}
            />
            <TimelineLane
              label="T"
              segments={[{ left: '34%', width: '26%', tone: 'caption' }]}
            />
          </div>
        </div>
      </div>

      <p className="mt-2.5 text-sm font-medium tracking-wide text-[var(--bd-text-muted)] sm:text-[15px]">
        Reuse templates. Connect socials. Ship clips without starting over.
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
    left: string;
    width: string;
    tone: 'clip' | 'bumper' | 'audio' | 'caption';
  }>;
}) {
  const toneClass = {
    clip: 'border-[var(--bd-accent-border)] bg-[var(--bd-accent-dim)]',
    bumper: 'border-[var(--bd-border)] bg-[var(--bd-surface-2)]',
    audio: 'border-emerald-500/30 bg-emerald-500/10',
    caption: 'border-amber-500/35 bg-amber-500/10',
  } as const;

  return (
    <div className="flex items-center gap-1.5">
      <span className="w-4 shrink-0 text-right text-[8px] text-[var(--bd-text-faint)]">
        {label}
      </span>
      <div className="relative h-5 min-w-0 flex-1 rounded-sm border border-[var(--bd-border-subtle)] bg-[var(--bd-bg)]">
        {segments.map((seg, i) => (
          <div
            key={`${label}-${i}`}
            className={`absolute top-0.5 bottom-0.5 rounded-[2px] border ${toneClass[seg.tone]}`}
            style={{ left: seg.left, width: seg.width }}
          />
        ))}
      </div>
    </div>
  );
}
