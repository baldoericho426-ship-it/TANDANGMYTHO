import type { RefObject } from 'react';
import {
  ATTRACTIONS,
  type LoreCardState,
  type NavMode,
  type RideId,
  TOUR_STOPS,
} from '../data/parkData';
import { getNavModeIndex, NAV_MODES } from '../utils/uiState';

interface BottomCommandDockProps {
  mode: NavMode;
  onSelectMode: (mode: NavMode) => void;
  stopIdx: number;
  onSelectStop: (index: number) => void;
  loreCard: LoreCardState;
  loreExpanded: boolean;
  onToggleLoreExpanded: () => void;
  focusedNodeId: string | null;
  onClearFocus: () => void;
  isTakilyaFocused: boolean;
  isPlazaFocused: boolean;
  povRide: RideId;
  onEnterPov: (rideId: RideId) => void;
  onOpenTicketBooth: () => void;
  onOpenFeastMenu: () => void;
  railFillRef: RefObject<HTMLDivElement | null>;
  povTelRef: RefObject<HTMLSpanElement | null>;
}

export function BottomCommandDock({
  mode,
  onSelectMode,
  stopIdx,
  onSelectStop,
  loreCard,
  loreExpanded,
  onToggleLoreExpanded,
  focusedNodeId,
  onClearFocus,
  isTakilyaFocused,
  isPlazaFocused,
  povRide,
  onEnterPov,
  onOpenTicketBooth,
  onOpenFeastMenu,
  railFillRef,
  povTelRef,
}: BottomCommandDockProps) {
  const activeModeIdx = getNavModeIndex(mode);
  const activePovAttraction =
    ATTRACTIONS.find((a) => a.id === povRide) || ATTRACTIONS[1];

  const showLoreCapsule =
    mode === 'scroll' || (mode === 'explore' && focusedNodeId !== null);

  return (
    <div
      className={`fixed bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.5rem)] max-w-[540px] pointer-events-none flex flex-col items-center gap-2 pb-[env(safe-area-inset-bottom)] ${
        mode === 'walk' ? 'hidden md:flex' : 'flex'
      }`}
    >
      {/* Contextual Shelf 1: Guided Tour or Focused Landmark (kept mounted so railFillRef persists) */}
      <aside
        className={`pointer-events-auto w-full hud-surface rounded-xl overflow-hidden transition-all duration-250 ease-butter ${
          showLoreCapsule ? 'block' : 'hidden'
        }`}
      >
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onToggleLoreExpanded}
            className="min-w-0 flex-1 text-left cursor-pointer group"
          >
            <div className="flex items-center gap-2 text-[11px] leading-none">
              <span className="font-mono font-semibold text-[#D4AF37] tabular-nums shrink-0">
                {loreCard.badge}
              </span>
              <span className="text-[#D4AF37]/30" aria-hidden="true">
                /
              </span>
              <span className="text-[#C6B7A9] truncate">{loreCard.tag}</span>
            </div>
            <h2 className="font-myth text-sm font-semibold text-[#FAF3E3] truncate mt-1 group-hover:text-[#F2D28B] transition-colors">
              {loreCard.title}
            </h2>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {loreCard.pov && (
              <button
                type="button"
                onClick={() => onEnterPov(loreCard.pov!)}
                className="px-2.5 h-8 rounded-lg bg-[#D4AF37] hover:bg-[#F2D28B] text-[#240A10] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Ride POV
              </button>
            )}
            {isTakilyaFocused && (
              <button
                type="button"
                onClick={onOpenTicketBooth}
                className="px-2.5 h-8 rounded-lg bg-[#D4AF37] hover:bg-[#F2D28B] text-[#240A10] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Tickets
              </button>
            )}
            {isPlazaFocused && (
              <button
                type="button"
                onClick={onOpenFeastMenu}
                className="px-2.5 h-8 rounded-lg bg-[#D4AF37] hover:bg-[#F2D28B] text-[#240A10] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Feast Menu
              </button>
            )}

            {mode === 'scroll' && (
              <div className="flex items-center border border-[#D4AF37]/25 rounded-lg overflow-hidden bg-[#1D0F1B]">
                <button
                  type="button"
                  aria-label="Previous tour stop"
                  onClick={() => onSelectStop(stopIdx - 1)}
                  disabled={stopIdx <= 0}
                  className="w-8 h-8 flex items-center justify-center text-[#FAF3E3] hover:bg-[#4A1426] disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <span className="w-px h-4 bg-[#D4AF37]/22" aria-hidden="true" />
                <button
                  type="button"
                  aria-label="Next tour stop"
                  onClick={() => onSelectStop(stopIdx + 1)}
                  disabled={stopIdx >= TOUR_STOPS.length - 1}
                  className="w-8 h-8 flex items-center justify-center text-[#FAF3E3] hover:bg-[#4A1426] disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>
            )}

            <button
              type="button"
              aria-label={loreExpanded ? 'Collapse details' : 'Expand details'}
              aria-expanded={loreExpanded}
              onClick={onToggleLoreExpanded}
              className="w-8 h-8 rounded-lg bg-[#1D0F1B] hover:bg-[#4A1426] border border-[#D4AF37]/25 flex items-center justify-center text-[#C6B7A9] hover:text-[#F2D28B] transition-colors cursor-pointer"
            >
              <svg
                className={`w-3.5 h-3.5 transition-transform duration-200 ease-butter ${
                  loreExpanded ? 'rotate-180' : ''
                }`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
              </svg>
            </button>

            {mode === 'explore' && (
              <button
                type="button"
                aria-label="Dismiss landmark card"
                onClick={onClearFocus}
                className="w-8 h-8 rounded-lg bg-[#1D0F1B] hover:bg-[#4A1426] border border-[#D4AF37]/25 flex items-center justify-center text-[#C6B7A9] hover:text-[#F2D28B] transition-colors cursor-pointer"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* Expandable Bilingual Description */}
        {loreExpanded && (
          <div className="px-3.5 pb-3 pt-2 border-t border-[#D4AF37]/18 space-y-1.5 bg-[#160C16]/75">
            <p className="text-xs text-[#FAF3E3]/92 leading-relaxed">{loreCard.tl}</p>
            <p className="text-[11px] text-[#C6B7A9] leading-relaxed">{loreCard.en}</p>
          </div>
        )}

        {/* Hairline Tour Scrubber */}
        <div className={`px-3.5 pb-2 pt-0.5 ${mode === 'scroll' ? 'block' : 'hidden'}`}>
          <div className="relative flex items-center justify-between h-4">
            <div className="absolute inset-x-1.5 top-1/2 -translate-y-1/2 h-[2px] bg-[#D4AF37]/20 overflow-hidden pointer-events-none">
              <div
                ref={railFillRef}
                className="w-full h-full bg-[#D4AF37] origin-left"
                style={{ transform: 'scaleX(0)' }}
              />
            </div>
            {TOUR_STOPS.map((stop, idx) => {
              const active = idx === stopIdx;
              const passed = idx < stopIdx;
              return (
                <button
                  key={stop.short}
                  type="button"
                  title={`${idx + 1}. ${stop.title}`}
                  aria-label={`Jump to stop ${idx + 1}: ${stop.short}`}
                  onClick={() => onSelectStop(idx)}
                  className="relative z-10 w-5 h-5 flex items-center justify-center cursor-pointer group"
                >
                  <span
                    className={`rounded-full transition-all duration-150 ${
                      active
                        ? 'w-2.5 h-2.5 bg-[#F2D28B] ring-2 ring-[#240A10]'
                        : passed
                          ? 'w-1.5 h-1.5 bg-[#D4AF37] group-hover:scale-125'
                          : 'w-1.5 h-1.5 bg-[#462635] group-hover:bg-[#C6B7A9]'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Contextual Shelf 2: Ride POV Telemetry & Ride Switcher (kept mounted for povTelRef) */}
      <div
        className={`pointer-events-auto w-full flex-col items-center gap-2 ${
          mode === 'pov' ? 'flex' : 'hidden'
        }`}
      >
        <div className="hud-surface rounded-xl px-3.5 py-2 flex items-center justify-between gap-3 w-full">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#D4AF37] shrink-0">
              POV
            </span>
            <span className="w-px h-3.5 bg-[#D4AF37]/25 shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold text-[#FAF3E3] truncate">
              {activePovAttraction.name}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span
              ref={povTelRef}
              className="font-mono text-[11px] text-[#C6B7A9] tabular-nums whitespace-nowrap"
            >
              ALT 12m · 64 km/h
            </span>
            <button
              type="button"
              onClick={() => onSelectMode('explore')}
              className="px-2.5 h-7 rounded-md bg-[#2E1422] hover:bg-[#5E1629] border border-[#D4AF37]/28 hover:border-red-400/50 text-[11px] font-medium text-[#FAF3E3] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Exit
            </button>
          </div>
        </div>

        <div className="hud-surface rounded-xl p-1 flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full">
          {ATTRACTIONS.map((ride) => {
            const active = ride.id === povRide;
            return (
              <button
                key={ride.id}
                type="button"
                onClick={() => onEnterPov(ride.id)}
                className={`px-3 h-8 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[#4A1426] text-[#F2D28B] border border-[#D4AF37]/50'
                    : 'text-[#C6B7A9] hover:text-[#FAF3E3] border border-transparent'
                }`}
              >
                {ride.short}
              </button>
            );
          })}
        </div>
      </div>

      {/* Primary 4-Mode Segmented Command Bar */}
      <nav
        aria-label="Navigation Modes"
        className="pointer-events-auto w-full max-w-[408px] hud-surface rounded-xl p-1"
      >
        <div className="relative grid grid-cols-4">
          <div
            aria-hidden="true"
            className="absolute top-0 bottom-0 left-0 w-1/4 rounded-lg bg-[#4A1426] border border-[#D4AF37]/52 transition-transform duration-250 ease-butter"
            style={{ transform: `translateX(${activeModeIdx * 100}%)` }}
          />

          {NAV_MODES.map((m) => {
            const active = m.id === mode;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectMode(m.id)}
                className={`relative z-10 min-h-[40px] sm:min-h-[38px] px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer select-none whitespace-nowrap ${
                  active ? 'text-[#F2D28B]' : 'text-[#C6B7A9] hover:text-[#FAF3E3]'
                }`}
              >
                {m.id === 'scroll' && (
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 12h16M13 6l6 6-6 6" />
                  </svg>
                )}
                {m.id === 'explore' && (
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <circle cx="12" cy="12" r="9" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M14.5 9.5l-5 2-2 5 5-2 2-5z" />
                  </svg>
                )}
                {m.id === 'walk' && (
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <circle cx="12" cy="5" r="2.2" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10 10.5l2-1.5 3 2.5m-3-2.5l-1.5 5.5-2.5 4.5m4-4.5l3 4.5" />
                  </svg>
                )}
                {m.id === 'pov' && (
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.5-2.5v9L15 14M4 7h9a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V9a2 2 0 012-2z" />
                  </svg>
                )}
                <span>{m.short}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
