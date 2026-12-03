import { useState } from 'react';
import type { IssuedParkPass } from '../data/ticketBoothData';
import type { WeatherState } from '../scene/WindWeatherSystem';
import {
  type ControlDrawerTab,
  KEYBOARD_SHORTCUTS,
  LIGHTING_MOODS,
  type LightingMood,
  RENDER_QUALITY_PRESETS,
  type RenderMetricsSnapshot,
  type RenderQualityPreset,
  type SavedViewpoint,
  WEATHER_OPTIONS,
} from '../utils/uiState';

interface QuickSettingsDrawerProps {
  open: boolean;
  activeTab: ControlDrawerTab;
  onSelectTab: (tab: ControlDrawerTab) => void;
  onClose: () => void;

  // Scene & Atmosphere
  lightingMood: LightingMood;
  onSelectLightingMood: (mood: LightingMood) => void;
  weather: WeatherState;
  onSelectWeather: (weather: WeatherState) => void;
  audioOn: boolean;
  onToggleAudio: () => void;

  // Camera & Viewpoints
  cameraFov: number;
  onChangeCameraFov: (fov: number) => void;
  cameraSpeed: number;
  onChangeCameraSpeed: (speed: number) => void;
  autoOrbit: boolean;
  onToggleOrbit: () => void;
  onResetOverview: () => void;
  savedViewpoints: SavedViewpoint[];
  onSaveCurrentView: (name: string) => void;
  onJumpToViewpoint: (vp: SavedViewpoint) => void;
  onDeleteViewpoint: (id: string) => void;

  // Granular Graphics, Crowd & HUD Display
  qualityPreset: RenderQualityPreset;
  onSelectQualityPreset: (preset: RenderQualityPreset) => void;
  smart4kBoost: boolean;
  onToggleSmart4kBoost: () => void;
  renderMetrics: RenderMetricsSnapshot | null;
  shadowsEnabled: boolean;
  onToggleShadows: () => void;
  crowdVisible: boolean;
  onToggleCrowd: () => void;
  glowsVisible: boolean;
  onToggleGlows: () => void;
  pinsOn: boolean;
  onTogglePins: () => void;
  vignetteOn: boolean;
  onToggleVignette: () => void;
  showFps: boolean;
  onToggleShowFps: () => void;
  showWalkHints: boolean;
  onToggleShowWalkHints: () => void;

  // Park Services & Cinema Mode
  activePass: IssuedParkPass | null;
  onOpenTicketBooth: () => void;
  onOpenFeastMenu: () => void;
  onOpenGuide: () => void;
  onToggleZenMode: () => void;
}

const DRAWER_TABS: { id: ControlDrawerTab; label: string }[] = [
  { id: 'scene', label: 'Scene' },
  { id: 'camera', label: 'Camera' },
  { id: 'display', label: 'Display' },
  { id: 'shortcuts', label: 'Keys' },
];

interface ToggleRowProps {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}

function ToggleRow({ label, description, checked, disabled, onChange }: ToggleRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onChange}
      className="w-full py-2.5 px-3 rounded-lg bg-[#24111D] hover:bg-[#2F1625] border border-[#D4AF37]/20 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
    >
      <div className="min-w-0">
        <span className="block text-xs font-medium text-[#FAF3E3]">{label}</span>
        {description && (
          <span className="block text-[11px] text-[#C6B7A9] mt-0.5 leading-snug">
            {description}
          </span>
        )}
      </div>
      <span
        aria-hidden="true"
        className={`relative w-9 h-5 rounded-full shrink-0 transition-colors duration-150 ${
          checked ? 'bg-[#D4AF37]' : 'bg-[#3C2231]'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-[#240A10] transition-transform duration-150 ease-butter ${
            checked ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </span>
    </button>
  );
}

export function QuickSettingsDrawer({
  open,
  activeTab,
  onSelectTab,
  onClose,
  lightingMood,
  onSelectLightingMood,
  weather,
  onSelectWeather,
  audioOn,
  onToggleAudio,
  cameraFov,
  onChangeCameraFov,
  cameraSpeed,
  onChangeCameraSpeed,
  autoOrbit,
  onToggleOrbit,
  onResetOverview,
  savedViewpoints,
  onSaveCurrentView,
  onJumpToViewpoint,
  onDeleteViewpoint,
  qualityPreset,
  onSelectQualityPreset,
  smart4kBoost,
  onToggleSmart4kBoost,
  renderMetrics,
  shadowsEnabled,
  onToggleShadows,
  crowdVisible,
  onToggleCrowd,
  glowsVisible,
  onToggleGlows,
  pinsOn,
  onTogglePins,
  vignetteOn,
  onToggleVignette,
  showFps,
  onToggleShowFps,
  showWalkHints,
  onToggleShowWalkHints,
  activePass,
  onOpenTicketBooth,
  onOpenFeastMenu,
  onOpenGuide,
  onToggleZenMode,
}: QuickSettingsDrawerProps) {
  const [viewpointName, setViewpointName] = useState('');

  const lightingIdx = Math.max(
    0,
    LIGHTING_MOODS.findIndex((m) => m.id === lightingMood)
  );
  const weatherIdx = Math.max(
    0,
    WEATHER_OPTIONS.findIndex((w) => w.id === weather)
  );
  const qualityIdx = Math.max(
    0,
    RENDER_QUALITY_PRESETS.findIndex((q) => q.id === qualityPreset)
  );
  const activeMoodMeta = LIGHTING_MOODS[lightingIdx] || LIGHTING_MOODS[0];
  const activeQualityMeta = RENDER_QUALITY_PRESETS[qualityIdx] || RENDER_QUALITY_PRESETS[1];
  const isEco = qualityPreset === 'eco';

  const handleSaveView = () => {
    const label = viewpointName.trim() || `Viewpoint ${savedViewpoints.length + 1}`;
    onSaveCurrentView(label);
    setViewpointName('');
  };

  return (
    <div
      aria-hidden={!open}
      className={`fixed inset-0 z-40 transition-opacity duration-200 ${
        open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
    >
      {/* Subtle scrim (click outside to dismiss) */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-[#080B18]/60 sm:bg-[#080B18]/28"
      />

      {/* Slide-out Right Drawer (Desktop) / Bottom Sheet (Mobile) */}
      <aside
        role="dialog"
        aria-label="Park Controls Drawer"
        className={`fixed inset-x-0 bottom-0 sm:inset-y-0 sm:left-auto sm:right-0 z-10 w-full sm:w-[364px] max-h-[85vh] sm:max-h-full panel-surface rounded-t-2xl sm:rounded-none sm:border-l sm:border-[#D4AF37]/30 flex flex-col transition-transform duration-300 ease-butter ${
          open
            ? 'translate-y-0 sm:translate-x-0'
            : 'translate-y-full sm:translate-y-0 sm:translate-x-full'
        }`}
      >
        {/* Mobile grab indicator */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <span className="w-9 h-1 rounded-full bg-[#D4AF37]/35" />
        </div>

        {/* Drawer Header */}
        <div className="px-4 py-3.5 border-b border-[#D4AF37]/20 flex items-center justify-between gap-3 bg-[#1E0E1A]/85">
          <div>
            <h2 className="font-myth text-sm font-semibold text-[#FAF3E3] tracking-wide">
              Controls
            </h2>
            <p className="text-[11px] text-[#C6B7A9] mt-0.5">
              Environment, camera, graphics &amp; shortcuts
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close controls drawer"
            className="w-8 h-8 rounded-lg bg-[#2A1320] hover:bg-[#4A1426] border border-[#D4AF37]/28 flex items-center justify-center text-[#C6B7A9] hover:text-[#F2D28B] transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        {/* 4-Tab Segmented Switcher */}
        <div className="px-4 py-2.5 border-b border-[#D4AF37]/18">
          <div
            role="tablist"
            aria-label="Control categories"
            className="grid grid-cols-4 p-1 rounded-lg bg-[#160D17] border border-[#D4AF37]/20"
          >
            {DRAWER_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectTab(tab.id)}
                  className={`h-8 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#4A1426] text-[#F2D28B] border border-[#D4AF37]/50'
                      : 'text-[#C6B7A9] hover:text-[#FAF3E3] border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Tab Content */}
        <div className="flex-1 overflow-y-auto guide-scroll p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-5">
          {activeTab === 'scene' && (
            <>
              {/* Lighting Mood */}
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#C6B7A9]">
                    Lighting
                  </h3>
                  <span className="text-xs text-[#F2D28B] font-medium">
                    {activeMoodMeta.label}
                  </span>
                </div>
                <div className="relative grid grid-cols-3 p-1 rounded-lg bg-[#160D17] border border-[#D4AF37]/20">
                  <div
                    aria-hidden="true"
                    className="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-md bg-[#4A1426] border border-[#D4AF37]/50 transition-transform duration-250 ease-butter"
                    style={{ transform: `translateX(${lightingIdx * 100}%)` }}
                  />
                  {LIGHTING_MOODS.map((m) => {
                    const active = m.id === lightingMood;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onSelectLightingMood(m.id)}
                        className={`relative z-10 h-8 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          active ? 'text-[#F2D28B]' : 'text-[#C6B7A9] hover:text-[#FAF3E3]'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-sm shrink-0"
                          style={{ backgroundColor: m.swatch }}
                        />
                        <span>{m.short}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#C6B7A9] leading-relaxed">
                  {activeMoodMeta.description}
                </p>
              </section>

              {/* Weather & Wind */}
              <section className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#C6B7A9]">
                  Weather &amp; Wind
                </h3>
                <div className="relative grid grid-cols-3 p-1 rounded-lg bg-[#160D17] border border-[#D4AF37]/20">
                  <div
                    aria-hidden="true"
                    className="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-md bg-[#1B4332] border border-[#D4AF37]/45 transition-transform duration-250 ease-butter"
                    style={{ transform: `translateX(${weatherIdx * 100}%)` }}
                  />
                  {WEATHER_OPTIONS.map((w) => {
                    const active = w.id === weather;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => onSelectWeather(w.id)}
                        className={`relative z-10 h-8 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                          active ? 'text-[#FAF3E3]' : 'text-[#C6B7A9] hover:text-[#FAF3E3]'
                        }`}
                      >
                        {w.label}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Audio */}
              <section className="space-y-2" data-audio-toggle="true">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#C6B7A9]">
                  Soundscape
                </h3>
                <ToggleRow
                  label="Park Audio"
                  description="Background music and coaster ambience"
                  checked={audioOn}
                  onChange={onToggleAudio}
                />
              </section>

              {/* Park Services */}
              <section className="space-y-2 pt-2 border-t border-[#D4AF37]/18">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#C6B7A9]">
                  Park Services
                </h3>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenTicketBooth();
                    }}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#24111D] hover:bg-[#341626] border border-[#D4AF37]/20 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                  >
                    <div>
                      <span className="block text-xs font-medium text-[#FAF3E3]">
                        Takilya Ticket Counter
                      </span>
                      <span className="block text-[11px] text-[#C6B7A9]">
                        {activePass
                          ? `Active pass: ${activePass.serial}`
                          : 'Issue park pass & unlock turnstiles'}
                      </span>
                    </div>
                    <span className="text-xs font-medium text-[#D4AF37] shrink-0">
                      Open
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenFeastMenu();
                    }}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#24111D] hover:bg-[#341626] border border-[#D4AF37]/20 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                  >
                    <div>
                      <span className="block text-xs font-medium text-[#FAF3E3]">
                        Dap-ay Feast Hall Menu
                      </span>
                      <span className="block text-[11px] text-[#C6B7A9]">
                        Filipino dishes &amp; 3D courtyard viewpoints
                      </span>
                    </div>
                    <span className="text-xs font-medium text-[#D4AF37] shrink-0">
                      Open
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenGuide();
                    }}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#24111D] hover:bg-[#341626] border border-[#D4AF37]/20 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                  >
                    <div>
                      <span className="block text-xs font-medium text-[#FAF3E3]">
                        Park Guide &amp; Interactive Map
                      </span>
                      <span className="block text-[11px] text-[#C6B7A9]">
                        Overview map, folklore story, rides &amp; facilities
                      </span>
                    </div>
                    <span className="text-xs font-medium text-[#D4AF37] shrink-0">
                      Open
                    </span>
                  </button>
                </div>
              </section>
            </>
          )}

          {activeTab === 'camera' && (
            <>
              {/* Field of View */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="camera-fov-slider"
                    className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#C6B7A9]"
                  >
                    Field of View
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-[#F2D28B] tabular-nums">
                      {cameraFov}&deg;
                    </span>
                    {cameraFov !== 46 && (
                      <button
                        type="button"
                        onClick={() => onChangeCameraFov(46)}
                        className="text-[11px] text-[#C6B7A9] hover:text-[#FAF3E3] underline cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
                <input
                  id="camera-fov-slider"
                  type="range"
                  min={36}
                  max={76}
                  step={1}
                  value={cameraFov}
                  onChange={(e) => onChangeCameraFov(Number(e.target.value))}
                  className="studio-slider"
                />
                <div className="flex justify-between text-[10px] font-mono text-[#C6B7A9]/75 tabular-nums">
                  <span>36&deg; Narrow</span>
                  <span>46&deg; Default</span>
                  <span>76&deg; Wide</span>
                </div>
              </section>

              {/* Camera & Walk Speed */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="camera-speed-slider"
                    className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#C6B7A9]"
                  >
                    Camera &amp; Walk Speed
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-[#F2D28B] tabular-nums">
                      {cameraSpeed.toFixed(1)}&times;
                    </span>
                    {cameraSpeed !== 1 && (
                      <button
                        type="button"
                        onClick={() => onChangeCameraSpeed(1)}
                        className="text-[11px] text-[#C6B7A9] hover:text-[#FAF3E3] underline cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
                <input
                  id="camera-speed-slider"
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={cameraSpeed}
                  onChange={(e) => onChangeCameraSpeed(Number(e.target.value))}
                  className="studio-slider"
                />
                <div className="flex justify-between text-[10px] font-mono text-[#C6B7A9]/75 tabular-nums">
                  <span>0.5&times; Slow</span>
                  <span>1.0&times; Normal</span>
                  <span>2.0&times; Fast</span>
                </div>
              </section>

              {/* Orbit & Reset */}
              <section className="space-y-2">
                <ToggleRow
                  label="Auto-Orbit Camera"
                  description="Slowly revolve around the active focus in Free Explore"
                  checked={autoOrbit}
                  onChange={onToggleOrbit}
                />
                <button
                  type="button"
                  onClick={onResetOverview}
                  className="w-full h-9 px-3 rounded-lg bg-[#24111D] hover:bg-[#341626] border border-[#D4AF37]/25 text-xs font-medium text-[#FAF3E3] transition-colors cursor-pointer"
                >
                  Reset to Grand Overview
                </button>
              </section>

              {/* Saved Viewpoints */}
              <section className="space-y-2.5 pt-2 border-t border-[#D4AF37]/18">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#C6B7A9]">
                    Saved Viewpoints
                  </h3>
                  <span className="font-mono text-[11px] text-[#C6B7A9] tabular-nums">
                    {savedViewpoints.length}
                  </span>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSaveView();
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={viewpointName}
                    onChange={(e) => setViewpointName(e.target.value)}
                    placeholder="Label current angle..."
                    maxLength={40}
                    className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#160D17] border border-[#D4AF37]/24 text-xs text-[#FAF3E3] placeholder:text-[#C6B7A9]/60 focus:border-[#D4AF37]/65"
                  />
                  <button
                    type="submit"
                    className="h-9 px-3 rounded-lg bg-[#D4AF37] hover:bg-[#F2D28B] text-[#240A10] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    Save View
                  </button>
                </form>

                {savedViewpoints.length === 0 ? (
                  <p className="text-[11px] text-[#C6B7A9] bg-[#24111D] border border-[#D4AF37]/16 rounded-lg px-3 py-2.5 leading-relaxed">
                    Position the camera anywhere in the park and save angles here for one-click recall.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {savedViewpoints.map((vp) => (
                      <div
                        key={vp.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#24111D] border border-[#D4AF37]/20"
                      >
                        <button
                          type="button"
                          onClick={() => onJumpToViewpoint(vp)}
                          className="min-w-0 flex-1 text-left group cursor-pointer"
                        >
                          <span className="block text-xs font-medium text-[#FAF3E3] group-hover:text-[#F2D28B] truncate transition-colors">
                            {vp.name}
                          </span>
                          <span className="block font-mono text-[10px] text-[#C6B7A9] tabular-nums">
                            {Math.round(vp.pos[0])}, {Math.round(vp.pos[1])}, {Math.round(vp.pos[2])}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteViewpoint(vp.id)}
                          aria-label={`Delete saved viewpoint ${vp.name}`}
                          className="w-7 h-7 rounded-md hover:bg-[#4A1426] flex items-center justify-center text-[#C6B7A9] hover:text-red-300 transition-colors shrink-0 cursor-pointer"
                        >
                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
                          </svg>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {activeTab === 'display' && (
            <>
              {/* Render Quality Preset (Eco / High / Ultra 4K) */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#C6B7A9]">
                    Render Quality
                  </h3>
                  <span className="text-xs text-[#F2D28B] font-medium whitespace-nowrap">
                    {activeQualityMeta.label}
                  </span>
                </div>
                <div
                  role="radiogroup"
                  aria-label="Render quality preset"
                  className="relative grid grid-cols-3 p-1 rounded-lg bg-[#160D17] border border-[#D4AF37]/20"
                >
                  <div
                    aria-hidden="true"
                    className="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-md bg-[#4A1426] border border-[#D4AF37]/50 transition-transform duration-200 ease-butter"
                    style={{ transform: `translateX(${qualityIdx * 100}%)` }}
                  />
                  {RENDER_QUALITY_PRESETS.map((preset) => {
                    const active = preset.id === qualityPreset;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onSelectQualityPreset(preset.id)}
                        className={`relative z-10 h-8 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          active ? 'text-[#F2D28B]' : 'text-[#C6B7A9] hover:text-[#FAF3E3]'
                        }`}
                      >
                        {preset.short}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#C6B7A9] leading-relaxed">
                  {activeQualityMeta.description}
                </p>

                {/* Smart 4K Boost Toggle (Default ON in Ultra 4K) */}
                {qualityPreset === 'ultra' && (
                  <ToggleRow
                    label="Smart 4K Boost"
                    description="Steady 4K UHD with 2048px 30Hz hero shadows, staggered ambient updates & calm FPS guard"
                    checked={smart4kBoost}
                    onChange={onToggleSmart4kBoost}
                  />
                )}

                {/* Live Factual WebGL Output Resolution Readout */}
                {renderMetrics && (
                  <div className="pt-2 border-t border-[#D4AF37]/16 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#C6B7A9]">Live Output</span>
                      <span className="font-mono text-xs text-[#FAF3E3] tabular-nums whitespace-nowrap">
                        {renderMetrics.width} &times; {renderMetrics.height}
                        <span className="text-[#D4AF37]/70 mx-1.5" aria-hidden="true">
                          &middot;
                        </span>
                        {renderMetrics.pixelRatio.toFixed(2)}&times;
                        <span className="text-[#D4AF37]/70 mx-1.5" aria-hidden="true">
                          &middot;
                        </span>
                        <span className="text-[#F2D28B]">{renderMetrics.tierLabel}</span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#C6B7A9]">
                      <span className="font-mono tabular-nums">
                        {renderMetrics.shadowsActive
                          ? `Shadows ${renderMetrics.shadowSize}px`
                          : 'Shadows Off'}
                        <span className="mx-1.5 text-[#D4AF37]/50" aria-hidden="true">
                          &middot;
                        </span>
                        {renderMetrics.maxAnisotropy}&times; AF
                      </span>
                      <span className="whitespace-nowrap">
                        {qualityPreset === 'ultra'
                          ? smart4kBoost
                            ? renderMetrics.isMotionScaled
                              ? 'Smart 4K · QHD+ Guard'
                              : 'Smart 4K · Steady'
                            : 'Locked 4K (Max)'
                          : qualityPreset === 'eco'
                            ? 'Battery / FPS Saver'
                            : 'Auto Resolution Scale'}
                      </span>
                    </div>
                    {renderMetrics.isSoftwareGl && qualityPreset === 'ultra' && (
                      <p className="text-[11px] text-[#F2D28B]/90 leading-snug pt-0.5">
                        Software WebGL detected &mdash; pixel scale stays clamped at 1.00&times; for stability.
                      </p>
                    )}
                  </div>
                )}
              </section>

              {/* Granular Scene Toggles */}
              <section className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#C6B7A9]">
                  Scene Elements
                </h3>
                <div className="space-y-1.5">
                  <ToggleRow
                    label="Real-Time Shadows"
                    description={
                      isEco
                        ? 'Disabled while Eco Performance is active'
                        : qualityPreset === 'ultra'
                          ? smart4kBoost
                            ? 'Crisp 2048px 30Hz hero shadows (Smart 4K)'
                            : 'Maximum 60Hz directional sunlight shadows'
                          : 'Directional sunlight and structural shadows'
                    }
                    checked={!isEco && shadowsEnabled}
                    disabled={isEco}
                    onChange={onToggleShadows}
                  />
                  <ToggleRow
                    label="Park Crowd"
                    description="Animated strolling visitors, diners, and ride queues"
                    checked={crowdVisible}
                    onChange={onToggleCrowd}
                  />
                  <ToggleRow
                    label="Atmospheric Glows"
                    description={
                      isEco
                        ? 'Disabled while Eco Performance is active'
                        : 'Lantern halos and glowing accent sprites'
                    }
                    checked={!isEco && glowsVisible}
                    disabled={isEco}
                    onChange={onToggleGlows}
                  />
                </div>
              </section>

              {/* HUD Visibility Toggles */}
              <section className="space-y-2 pt-2 border-t border-[#D4AF37]/18">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#C6B7A9]">
                  HUD Visibility
                </h3>
                <div className="space-y-1.5">
                  <ToggleRow
                    label="3D Landmark Pins"
                    description="Floating labels above major rides and buildings"
                    checked={pinsOn}
                    onChange={onTogglePins}
                  />
                  <ToggleRow
                    label="Cinema Vignette"
                    description="Subtle dark edge framing around the viewport"
                    checked={vignetteOn}
                    onChange={onToggleVignette}
                  />
                  <ToggleRow
                    label="FPS Readout"
                    description="Show live frame rate in the top bar"
                    checked={showFps}
                    onChange={onToggleShowFps}
                  />
                  <ToggleRow
                    label="Walk Control Hints"
                    description="Display compact key hints during Walk Mode"
                    checked={showWalkHints}
                    onChange={onToggleShowWalkHints}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onToggleZenMode();
                  }}
                  className="w-full h-9 px-3 rounded-lg bg-[#24111D] hover:bg-[#341626] border border-[#D4AF37]/25 text-xs font-medium text-[#FAF3E3] flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span>Hide Entire HUD (Cinema View)</span>
                  <kbd className="px-1.5 py-0.5 rounded bg-[#160D17] border border-[#D4AF37]/25 font-mono text-[10px] text-[#C6B7A9]">
                    H
                  </kbd>
                </button>
              </section>
            </>
          )}

          {activeTab === 'shortcuts' && (
            <div className="space-y-4">
              {KEYBOARD_SHORTCUTS.map((section) => (
                <section key={section.group} className="space-y-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#C6B7A9]">
                    {section.group}
                  </h3>
                  <div className="rounded-lg bg-[#24111D] border border-[#D4AF37]/20 divide-y divide-[#D4AF37]/12">
                    {section.items.map((item) => (
                      <div
                        key={item.action}
                        className="px-3 py-2 flex items-center justify-between gap-3"
                      >
                        <span className="text-xs text-[#FAF3E3]/92">{item.action}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          {item.keys.map((k) => (
                            <kbd
                              key={k}
                              className="px-1.5 py-0.5 min-w-[22px] text-center rounded bg-[#160D17] border border-[#D4AF37]/28 font-mono text-[10px] font-medium text-[#F2D28B]"
                            >
                              {k}
                            </kbd>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
