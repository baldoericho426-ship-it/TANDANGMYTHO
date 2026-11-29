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
      className={`fixed bottom-2 sm:bottom-3.5 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1rem)] max-w-[520px] pointer-events-none flex flex-col items-center gap-1 pb-[env(safe-area-inset-bottom)] ${
        mode === 'walk' ? 'hidden md:flex' : 'flex'
      }`}
    >
      {/* Contextual Top Shelf 1: Tour or Focused Landmark Capsule (Always mounted so railFillRef stays attached to one DOM node) */}
      <aside
        className={`pointer-events-auto w-full glass rounded-2xl overflow-hidden transition-all duration-300 ease-butter ${
          showLoreCapsule ? 'block' : 'hidden'
        }`}
      >
        <div className="px-2.5 sm:px-3 py-1.5 sm:py-2 flex items-center justify-between gap-2">
          {/* Compact Title & Stop Counter */}
          <button
            type="button"
            onClick={onToggleLoreExpanded}
            className="min-w-0 flex-1 text-left cursor-pointer group"
          >
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold tracking-[0.14em] text-gold-bright tabular-nums shrink-0">
                {loreCard.badge}
              </span>
              <span className="hidden sm:inline-block px-1.5 py-0.5 rounded-md text-[9px] font-semibold bg-forest/90 text-amber-100 border border-gold/30 truncate max-w-[140px]">
                {loreCard.tag}
              </span>
            </div>
            <h2 className="font-myth text-xs sm:text-sm font-bold gold-text truncate mt-0.5 group-hover:brightness-110 transition">
              {loreCard.title}
            </h2>
          </button>

          {/* Contextual Action + Prev/Next + Expand */}
          <div className="flex items-center gap-1 shrink-0">
            {loreCard.pov && (
              <button
                type="button"
                onClick={() => onEnterPov(loreCard.pov!)}
                className="px-2.5 h-8 rounded-xl bg-gradient-to-r from-maroon-light to-maroon border border-gold/60 text-gold-bright text-[10px] font-bold hover:brightness-110 active:scale-95 transition cursor-pointer whitespace-nowrap"
              >
                Ride POV
              </button>
            )}
            {isTakilyaFocused && (
              <button
                type="button"
                onClick={onOpenTicketBooth}
                className="px-2.5 h-8 rounded-xl bg-gradient-to-r from-gold-bright to-gold text-maroon-deep text-[10px] font-extrabold hover:brightness-105 active:scale-95 transition cursor-pointer whitespace-nowrap"
              >
                Tickets
              </button>
            )}
            {isPlazaFocused && (
              <button
                type="button"
                onClick={onOpenFeastMenu}
                className="px-2.5 h-8 rounded-xl bg-gradient-to-r from-gold-bright to-gold text-maroon-deep text-[10px] font-extrabold hover:brightness-105 active:scale-95 transition cursor-pointer whitespace-nowrap"
              >
                Feast
              </button>
            )}

            {mode === 'scroll' && (
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  aria-label="Previous tour stop"
                  onClick={() => onSelectStop(stopIdx - 1)}
                  disabled={stopIdx <= 0}
                  className="w-8 h-8 rounded-xl bg-white/5 hover:bg-maroon/80 border border-gold/25 flex items-center justify-center text-amber-100 disabled:opacity-35 transition cursor-pointer"
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <button
                  type="button"
                  aria-label="Next tour stop"
                  onClick={() => onSelectStop(stopIdx + 1)}
                  disabled={stopIdx >= TOUR_STOPS.length - 1}
                  className="w-8 h-8 rounded-xl bg-white/5 hover:bg-maroon/80 border border-gold/25 flex items-center justify-center text-amber-100 disabled:opacity-35 transition cursor-pointer"
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>
            )}

            <button
              type="button"
              aria-label={loreExpanded ? 'Collapse landmark story' : 'Expand landmark story'}
              aria-expanded={loreExpanded}
              onClick={onToggleLoreExpanded}
              className="w-8 h-8 rounded-xl bg-white/5 hover:bg-maroon/80 border border-gold/30 flex items-center justify-center text-gold-bright transition cursor-pointer"
            >
              <svg
                className={`w-3.5 h-3.5 transition-transform duration-250 ease-butter ${
                  loreExpanded ? 'rotate-180' : ''
                }`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
              </svg>
            </button>

            {mode === 'explore' && (
              <button
                type="button"
                aria-label="Dismiss landmark card"
                onClick={onClearFocus}
                className="w-8 h-8 rounded-xl bg-white/5 hover:bg-maroon/80 border border-gold/25 flex items-center justify-center text-amber-100/80 hover:text-gold-bright transition cursor-pointer"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                  <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* Expandable Bilingual Lore Body */}
        {loreExpanded && (
          <div className="px-3 pb-2.5 pt-1.5 border-t border-gold/15 space-y-1">
            <p className="text-[11px] sm:text-xs text-amber-50/95 leading-snug">
              {loreCard.tl}
            </p>
            <p className="text-[10px] sm:text-[11px] text-amber-100/70 italic leading-snug">
              {loreCard.en}
            </p>
          </div>
        )}

        {/* Integrated Horizontal Tour Scrubber (Replaces Right Vertical Rail) */}
        <div
          className={`px-2.5 sm:px-3 pb-1.5 pt-0 ${mode === 'scroll' ? 'block' : 'hidden'}`}
        >
          <div className="relative flex items-center justify-between h-3">
            {/* Track background */}
            <div className="absolute inset-x-1 top-1/2 -translate-y-1/2 h-[3px] rounded-full bg-white/15 overflow-hidden pointer-events-none">
              <div
                ref={railFillRef}
                className="w-full h-full bg-gradient-to-r from-gold-bright via-gold to-cyanbio origin-left"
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
                    className={`rounded-full transition-all duration-200 ${
                      active
                        ? 'w-2.5 h-2.5 bg-gold-bright ring-2 ring-gold-pale/70 shadow-[0_0_8px_rgba(255,210,117,0.9)]'
                        : passed
                          ? 'w-1.5 h-1.5 bg-gold/90 group-hover:scale-125'
                          : 'w-1.5 h-1.5 bg-maroon-deep border border-gold/60 group-hover:border-gold-bright group-hover:scale-125'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Contextual Top Shelf 2: Ride POV Live Telemetry & Ride Picker (Always mounted so povTelRef stays valid) */}
      <div
        className={`pointer-events-auto w-full flex-col items-center gap-1.5 ${
          mode === 'pov' ? 'flex' : 'hidden'
        }`}
      >
        <div className="glass rounded-full px-3.5 py-1.5 flex items-center gap-2 text-[11px] max-w-full">
          <span className="px-1.5 py-0.5 rounded bg-maroon-light border border-gold/50 text-[9px] font-extrabold tracking-wider text-gold-bright shrink-0">
            POV
          </span>
          <span className="font-myth font-bold gold-text truncate">
            {activePovAttraction.name}
          </span>
          <span className="text-gold/40 shrink-0">|</span>
          <span
            ref={povTelRef}
            className="font-mono text-[10px] sm:text-[11px] text-cyanbio tabular-nums whitespace-nowrap"
          >
            ALT 12m · 64 km/h
          </span>
          <button
            type="button"
            onClick={() => onSelectMode('explore')}
            className="ml-1 px-2 py-0.5 rounded-full bg-red-900/90 hover:bg-red-800 border border-gold/45 text-[10px] font-bold text-amber-50 cursor-pointer shrink-0 transition"
          >
            Exit
          </button>
        </div>
        <div className="glass rounded-2xl p-1 flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full">
          {ATTRACTIONS.map((ride) => {
            const active = ride.id === povRide;
            return (
              <button
                key={ride.id}
                type="button"
                onClick={() => onEnterPov(ride.id)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-maroon-light to-maroon text-gold-bright border border-gold/65 shadow'
                    : 'text-amber-100/80 hover:text-gold-bright'
                }`}
              >
                {ride.short}
              </button>
            );
          })}
        </div>
      </div>

      {/* Unified 4-Mode Sliding Segmented Command Bar */}
      <nav
        aria-label="Navigation Modes"
        className="pointer-events-auto w-full max-w-[400px] glass rounded-2xl p-1"
      >
        <div className="relative grid grid-cols-4">
          {/* Butter-smooth sliding pill indicator */}
          <div
            aria-hidden="true"
            className={`absolute top-0 bottom-0 left-0 w-1/4 rounded-xl transition-transform duration-300 ease-butter ${
              mode === 'walk'
                ? 'bg-gradient-to-r from-gold-bright via-gold to-[#C89B2E] border border-gold-pale shadow-[0_0_14px_rgba(255,210,117,0.45)]'
                : 'bg-gradient-to-r from-maroon-light to-maroon border border-gold/60 shadow'
            }`}
            style={{ transform: `translateX(${activeModeIdx * 100}%)` }}
          />

          {NAV_MODES.map((m) => {
            const active = m.id === mode;
            const isWalkActive = active && m.id === 'walk';
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMode(m.id)}
                className={`relative z-10 min-h-[40px] sm:min-h-[36px] px-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors duration-200 cursor-pointer select-none ${
                  isWalkActive
                    ? 'text-maroon-deep'
                    : active
                      ? 'text-gold-bright'
                      : 'text-amber-100/80 hover:text-gold-pale'
                }`}
              >
                {m.id === 'scroll' && (
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 12h16M13 6l6 6-6 6" />
                  </svg>
                )}
                {m.id === 'explore' && (
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="9" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M14.5 9.5l-5 2-2 5 5-2 2-5z" />
                  </svg>
                )}
                {m.id === 'walk' && (
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <circle cx="12" cy="5" r="2.2" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10 10.5l2-1.5 3 2.5m-3-2.5l-1.5 5.5-2.5 4.5m4-4.5l3 4.5" />
                  </svg>
                )}
                {m.id === 'pov' && (
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.5-2.5v9L15 14M4 7h9a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V9a2 2 0 012-2z" />
                  </svg>
                )}
                <span className="truncate">{m.short}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
