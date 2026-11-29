import type { RefObject } from 'react';
import type { IssuedParkPass } from '../data/ticketBoothData';
import type { WeatherState } from '../scene/WindWeatherSystem';
import {
  LIGHTING_MOODS,
  type LightingMood,
  WEATHER_OPTIONS,
} from '../utils/uiState';

interface QuickSettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  lightingMood: LightingMood;
  onSelectLightingMood: (mood: LightingMood) => void;
  weather: WeatherState;
  onSelectWeather: (weather: WeatherState) => void;
  pinsOn: boolean;
  onTogglePins: () => void;
  autoOrbit: boolean;
  onToggleOrbit: () => void;
  audioOn: boolean;
  onToggleAudio: () => void;
  ecoQuality: boolean;
  onToggleQuality: () => void;
  activePass: IssuedParkPass | null;
  onOpenTicketBooth: () => void;
  onOpenFeastMenu: () => void;
  onToggleZenMode: () => void;
  fpsBadgeRef: RefObject<HTMLSpanElement | null>;
}

export function QuickSettingsDrawer({
  open,
  onClose,
  lightingMood,
  onSelectLightingMood,
  weather,
  onSelectWeather,
  pinsOn,
  onTogglePins,
  autoOrbit,
  onToggleOrbit,
  audioOn,
  onToggleAudio,
  ecoQuality,
  onToggleQuality,
  activePass,
  onOpenTicketBooth,
  onOpenFeastMenu,
  onToggleZenMode,
  fpsBadgeRef,
}: QuickSettingsDrawerProps) {
  const lightingIdx = Math.max(
    0,
    LIGHTING_MOODS.findIndex((m) => m.id === lightingMood)
  );
  const weatherIdx = Math.max(
    0,
    WEATHER_OPTIONS.findIndex((w) => w.id === weather)
  );
  const activeMoodMeta = LIGHTING_MOODS[lightingIdx] || LIGHTING_MOODS[0];

  return (
    <div
      aria-hidden={!open}
      className={`fixed inset-0 z-40 transition-opacity duration-200 ${
        open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
    >
      {/* Click-outside scrim (darker on mobile bottom-sheet, transparent on desktop popover) */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-black/55 sm:bg-transparent"
      />

      {/* Responsive Container: Bottom Sheet on Mobile, Floating Top-Right Popover on PC */}
      <section
        role="dialog"
        aria-label="Park Controls and Atmosphere Settings"
        className={`fixed inset-x-0 bottom-0 sm:inset-auto sm:top-14 sm:right-3 z-10 w-full sm:w-[324px] max-h-[82vh] overflow-y-auto guide-scroll modal-glass rounded-t-3xl sm:rounded-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 space-y-3.5 transition-transform duration-300 ease-butter ${
          open
            ? 'translate-y-0 sm:scale-100'
            : 'translate-y-full sm:-translate-y-2 sm:scale-[0.97]'
        }`}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden flex justify-center -mt-1 pb-1">
          <span className="w-10 h-1 rounded-full bg-gold/40" />
        </div>

        {/* Header with live GPU FPS readout */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-myth text-xs font-bold tracking-[0.14em] gold-text uppercase">
              Park Studio Controls
            </h2>
            <p className="text-[10px] text-amber-100/65 mt-0.5">
              Lighting, atmosphere &amp; graphics
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <span
              ref={fpsBadgeRef}
              className="px-2 py-0.5 rounded-lg bg-black/45 border border-emerald-400/35 text-[10px] font-mono font-semibold text-emerald-300 tabular-nums"
            >
              60 FPS
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="w-8 h-8 rounded-xl bg-white/5 hover:bg-maroon/80 border border-gold/30 flex items-center justify-center text-amber-100/85 hover:text-gold-bright transition cursor-pointer"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        </div>

        {/* 1. Cinematic Lighting Mood Selector */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-gold-bright/90">
              Cinematic Lighting
            </span>
            <span className="text-[10px] text-amber-100/70">
              {activeMoodMeta.label}
            </span>
          </div>
          <div className="relative grid grid-cols-3 p-1 rounded-xl bg-black/40 border border-gold/25">
            <div
              aria-hidden="true"
              className="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-lg bg-gradient-to-r from-maroon-light to-maroon border border-gold/60 shadow transition-transform duration-300 ease-butter"
              style={{ transform: `translateX(${lightingIdx * 100}%)` }}
            />
            {LIGHTING_MOODS.map((m) => {
              const active = m.id === lightingMood;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectLightingMood(m.id)}
                  className={`relative z-10 py-1.5 min-h-[36px] sm:min-h-[32px] rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    active ? 'text-gold-bright' : 'text-amber-100/75 hover:text-amber-50'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: m.swatch }}
                  />
                  <span>{m.short}</span>
                </button>
              );
            })}
          </div>
          <p className="text-[10px] text-amber-100/65 leading-snug">
            {activeMoodMeta.description}
          </p>
        </div>

        {/* 2. Sky & Wind Weather Selector */}
        <div className="space-y-1.5">
          <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-gold-bright/90">
            Sky &amp; Wind
          </span>
          <div className="relative grid grid-cols-3 p-1 rounded-xl bg-black/40 border border-gold/25">
            <div
              aria-hidden="true"
              className="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-lg bg-forest/95 border border-gold/50 shadow transition-transform duration-300 ease-butter"
              style={{ transform: `translateX(${weatherIdx * 100}%)` }}
            />
            {WEATHER_OPTIONS.map((w) => {
              const active = w.id === weather;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onSelectWeather(w.id)}
                  className={`relative z-10 py-1.5 min-h-[36px] sm:min-h-[32px] rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    active ? 'text-gold-pale' : 'text-amber-100/75 hover:text-amber-50'
                  }`}
                >
                  {w.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Viewport & Graphics Toggles */}
        <div className="space-y-1.5">
          <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-gold-bright/90">
            Viewport &amp; Performance
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onTogglePins}
              className={`min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl border text-left flex items-center justify-between transition cursor-pointer ${
                pinsOn
                  ? 'bg-maroon/70 border-gold/60 text-gold-bright'
                  : 'bg-black/35 border-gold/20 text-amber-100/70 hover:border-gold/40'
              }`}
            >
              <span className="text-[11px] font-semibold">3D Pins</span>
              <span className="text-[10px] font-bold uppercase opacity-90">
                {pinsOn ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleOrbit}
              className={`min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl border text-left flex items-center justify-between transition cursor-pointer ${
                autoOrbit
                  ? 'bg-maroon/70 border-gold/60 text-gold-bright'
                  : 'bg-black/35 border-gold/20 text-amber-100/70 hover:border-gold/40'
              }`}
            >
              <span className="text-[11px] font-semibold">Auto-Orbit</span>
              <span className="text-[10px] font-bold uppercase opacity-90">
                {autoOrbit ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleAudio}
              className={`min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl border text-left flex items-center justify-between transition cursor-pointer ${
                audioOn
                  ? 'bg-forest/80 border-cyanbio/55 text-cyanbio'
                  : 'bg-black/35 border-gold/20 text-amber-100/70 hover:border-gold/40'
              }`}
            >
              <span className="text-[11px] font-semibold">Park Audio</span>
              <span className="text-[10px] font-bold uppercase opacity-90">
                {audioOn ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleQuality}
              className={`min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl border text-left flex items-center justify-between transition cursor-pointer ${
                !ecoQuality
                  ? 'bg-maroon/70 border-gold/60 text-gold-bright'
                  : 'bg-black/35 border-gold/25 text-amber-100/80 hover:border-gold/40'
              }`}
            >
              <span className="text-[11px] font-semibold">Graphics</span>
              <span className="text-[10px] font-bold uppercase opacity-90">
                {ecoQuality ? 'Eco' : 'High'}
              </span>
            </button>
          </div>
        </div>

        {/* 4. Park Services & Cinema Mode */}
        <div className="pt-1 border-t border-gold/20 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenTicketBooth();
            }}
            className="min-h-[40px] px-2 py-1.5 rounded-xl bg-gradient-to-r from-gold-bright/95 to-gold text-maroon-deep font-bold text-[10px] truncate hover:brightness-105 active:scale-[0.98] transition cursor-pointer"
          >
            {activePass ? activePass.serial : 'Tickets'}
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFeastMenu();
            }}
            className="min-h-[40px] px-2 py-1.5 rounded-xl bg-white/8 hover:bg-maroon/75 border border-gold/35 text-amber-50 font-semibold text-[10px] active:scale-[0.98] transition cursor-pointer"
          >
            Feast Menu
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onToggleZenMode();
            }}
            className="min-h-[40px] px-2 py-1.5 rounded-xl bg-white/8 hover:bg-maroon/75 border border-gold/35 text-amber-50 font-semibold text-[10px] active:scale-[0.98] transition cursor-pointer"
          >
            Cinema (H)
          </button>
        </div>
      </section>
    </div>
  );
}
