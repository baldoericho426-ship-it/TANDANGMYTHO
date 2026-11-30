import {
  BUILD_MILESTONES,
  type BuildStageProgress,
  type StartupProfile,
} from '../utils/startupState';

interface ParkLoadingOverlayProps {
  ready: boolean;
  progress: BuildStageProgress;
  showLiteShortcut: boolean;
  autoFallbackReason: string | null;
  errorMsg: string | null;
  contextLost: boolean;
  onRetry: (profile: StartupProfile) => void;
  onSwitchToLiteNow: () => void;
}

export function ParkLoadingOverlay({
  ready,
  progress,
  showLiteShortcut,
  autoFallbackReason,
  errorMsg,
  contextLost,
  onRetry,
  onSwitchToLiteNow,
}: ParkLoadingOverlayProps) {
  const hasFailure = Boolean(errorMsg || contextLost);
  const clampedPercent = Math.max(0, Math.min(100, Math.round(progress.percent)));
  const activeMilestoneIndex = BUILD_MILESTONES.findIndex((m) => m.id === progress.milestone);

  return (
    <div
      id="loader"
      role="status"
      aria-live="polite"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-gradient-to-b from-[#1A0D18] via-[#131325] to-[#0E1524] p-6 text-center ${
        ready && !hasFailure ? 'fade-out' : ''
      }`}
    >
      <div className="w-full max-w-md px-2">
        {/* Emblem Crest */}
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-xl border border-[#D4AF37]/45 bg-[#2E1320] shadow-[0_10px_28px_rgba(4,5,14,0.55)]">
          <svg
            className="h-7 w-7 text-[#D4AF37]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          >
            <circle cx="8" cy="12" r="3.4" />
            <path d="M11.4 12H20.5M17.8 12v3M15 12v2.1" strokeLinecap="round" />
          </svg>
        </div>

        {/* Park Title */}
        <h1 className="font-myth text-xl sm:text-2xl font-semibold tracking-[0.18em] text-[#FAF3E3]">
          TANDANG MYTHOS
        </h1>
        <p className="mt-1.5 text-xs text-[#C6B7A9]">
          San Pedro Edition · Interactive 3D Theme Park
        </p>

        {hasFailure ? (
          /* WebGL Error / Context Loss Recovery View */
          <div className="mt-7 border-t border-[#D4AF37]/20 pt-6">
            <p className="text-sm font-semibold text-[#F2D28B]">
              {contextLost ? 'Graphics Context Interrupted' : '3D Viewport Could Not Start'}
            </p>
            <p className="mt-2 text-xs sm:text-sm leading-relaxed text-[#C6B7A9]">
              {errorMsg ||
                'Your browser paused or reset the WebGL graphics context. Retry in Lighter Startup mode for reduced GPU memory usage.'}
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => onRetry('lite')}
                className="h-10 cursor-pointer rounded-lg bg-[#D4AF37] px-4 text-xs font-semibold text-[#240A10] transition-colors hover:bg-[#F2D28B] whitespace-nowrap"
              >
                Retry Lighter Startup
              </button>
              <button
                type="button"
                onClick={() => onRetry('standard')}
                className="h-10 cursor-pointer rounded-lg border border-[#D4AF37]/40 bg-[#2E1320]/85 px-4 text-xs font-medium text-[#FAF3E3] transition-colors hover:border-[#F2D28B] hover:text-[#F2D28B] whitespace-nowrap"
              >
                Retry Standard
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="h-10 cursor-pointer px-3 text-xs font-medium text-[#C6B7A9] transition-colors hover:text-[#FAF3E3] whitespace-nowrap"
              >
                Reload Page
              </button>
            </div>
          </div>
        ) : (
          /* Live Stage Progress View */
          <div className="mt-7 border-t border-[#D4AF37]/20 pt-6">
            {/* Active Stage Label & Percentage */}
            <div className="flex items-baseline justify-between gap-4 text-left">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[#FAF3E3]">{progress.label}</p>
                <p className="mt-0.5 truncate text-xs text-[#C6B7A9]">{progress.detail}</p>
              </div>
              <span className="shrink-0 font-mono text-xs font-semibold text-[#F2D28B] tabular-nums">
                {clampedPercent}%
              </span>
            </div>

            {/* Smooth Compositor Progress Bar */}
            <div
              className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-[#241322] border border-[#D4AF37]/20"
              role="progressbar"
              aria-valuenow={clampedPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={progress.label}
            >
              <div
                className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#8A1E35] via-[#D4AF37] to-[#F2D28B] transition-transform duration-300 ease-butter"
                style={{ transform: `scaleX(${Math.max(0.03, clampedPercent / 100)})` }}
              />
            </div>

            {/* Clean 4-Phase Milestone Strip (static typography, zero pills, zero pulsing dots) */}
            <div className="mt-4 grid grid-cols-4 gap-2 text-[11px]">
              {BUILD_MILESTONES.map((m, idx) => {
                const completed = idx < activeMilestoneIndex || clampedPercent >= 100;
                const current = idx === activeMilestoneIndex && clampedPercent < 100;
                return (
                  <div key={m.id} className="text-left">
                    <div
                      className={`h-0.5 w-full rounded-full transition-colors duration-200 ${
                        completed
                          ? 'bg-[#D4AF37]'
                          : current
                            ? 'bg-[#F2D28B]/75'
                            : 'bg-[#FAF3E3]/12'
                      }`}
                    />
                    <span
                      className={`mt-1.5 block truncate transition-colors duration-200 ${
                        completed
                          ? 'text-[#F2D28B]'
                          : current
                            ? 'font-medium text-[#FAF3E3]'
                            : 'text-[#C6B7A9]/55'
                      }`}
                    >
                      {m.label}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Startup Mode Metadata & Optional Lighter Startup Action */}
            <div className="mt-5 flex min-h-[32px] flex-col items-center justify-center gap-2">
              {autoFallbackReason ? (
                <p className="text-[11px] leading-relaxed text-[#F2D28B]/90">
                  {autoFallbackReason}
                </p>
              ) : progress.profile === 'lite' ? (
                <p className="text-[11px] text-[#C6B7A9]">
                  Lighter Startup active · Reduced shadows &amp; GPU load
                </p>
              ) : (
                <p className="text-[11px] text-[#C6B7A9]/75 tabular-nums">
                  Stage {progress.step} of {progress.total}
                </p>
              )}

              {showLiteShortcut && progress.profile === 'standard' && (
                <button
                  type="button"
                  onClick={onSwitchToLiteNow}
                  className="mt-1 h-9 cursor-pointer rounded-lg border border-[#D4AF37]/35 bg-[#2E1320]/80 px-3.5 text-xs font-medium text-[#F2D28B] transition-colors hover:border-[#F2D28B] hover:bg-[#3B1729] whitespace-nowrap"
                >
                  Switch to Lighter Startup
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
