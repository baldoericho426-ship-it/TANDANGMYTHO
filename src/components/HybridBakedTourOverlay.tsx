import { useCallback, useEffect, useRef, useState } from 'react';
import {
  HYBRID_CAMERA_PRESETS,
  HybridBakedTourEngine,
  type HybridTourStats,
} from '../scene/HybridBakedTourEngine';

interface HybridBakedTourOverlayProps {
  onClose: () => void;
}

const INITIAL_STATS: HybridTourStats = {
  fps: 60,
  drawCalls: 0,
  triangles: 0,
  staticLoaded: false,
  staticName: null,
  staticMeshes: 0,
  dynamicLoaded: false,
  dynamicName: null,
  dynamicMeshes: 0,
  loadingLabel: 'Booting 60 FPS Draco viewer…',
};

export function HybridBakedTourOverlay({ onClose }: HybridBakedTourOverlayProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HybridBakedTourEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [stats, setStats] = useState<HybridTourStats>(INITIAL_STATS);
  const [activePreset, setActivePreset] = useState<string>('frame1');
  const [flythrough, setFlythrough] = useState(false);
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [showStatic, setShowStatic] = useState(true);
  const [showDynamic, setShowDynamic] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const engine = new HybridBakedTourEngine(el, (next) => setStats(next));
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setLayerVisibility(showStatic, showDynamic);
  }, [showStatic, showDynamic]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleFiles = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0 || !engineRef.current) return;
    setLoadError(null);
    for (const file of Array.from(files)) {
      if (!file.name.toLowerCase().endsWith('.glb') && !file.name.toLowerCase().endsWith('.gltf')) {
        setLoadError(`Skipped "${file.name}" — please select a .glb file.`);
        continue;
      }
      try {
        await engineRef.current.loadLocalGlbFile(file);
      } catch (err) {
        setLoadError(
          `Failed to load ${file.name}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  }, []);

  const handlePresetClick = (presetId: string) => {
    setActivePreset(presetId);
    setFlythrough(false);
    engineRef.current?.jumpToPreset(presetId);
  };

  const handleToggleFlythrough = () => {
    const next = !flythrough;
    setFlythrough(next);
    if (next) setAutoOrbit(false);
    engineRef.current?.setFlythrough(next);
  };

  const handleToggleAutoOrbit = () => {
    const next = !autoOrbit;
    setAutoOrbit(next);
    if (next) setFlythrough(false);
    engineRef.current?.setAutoOrbit(next);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0E1122] text-[#FAF3E3] select-none"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        void handleFiles(e.dataTransfer.files);
      }}
    >
      {/* Dedicated 60 FPS WebGL Viewport */}
      <div
        ref={hostRef}
        className="w-full h-full"
        aria-label="60 FPS Hybrid Cycles-Baked Tour Viewport"
      />

      {/* Hidden GLB File Picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Drag-and-Drop Overlay */}
      {isDragging && (
        <div className="fixed inset-4 z-60 rounded-2xl border-2 border-dashed border-[#D4AF37] bg-[#160C16]/85 backdrop-blur-md flex flex-col items-center justify-center gap-2 pointer-events-none">
          <div className="font-myth text-lg font-semibold text-[#F2D28B] tracking-wide">
            Drop park_static_baked.glb or park_dynamic.glb
          </div>
          <p className="text-xs text-[#C6B7A9]">
            Auto-aligns 1:1 at world origin (0, 0, 0) with local Draco WASM decoding
          </p>
        </div>
      )}

      {/* Top HUD Bar */}
      <header className="fixed top-0 left-0 right-0 z-55 pointer-events-none px-3 sm:px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] flex items-center justify-between gap-2 flex-wrap">
        <div className="pointer-events-auto flex items-center gap-2 flex-wrap">
          <div className="hud-surface rounded-xl px-3.5 h-10 flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
            <div className="leading-none">
              <div className="font-myth text-xs font-semibold text-[#FAF3E3] tracking-[0.12em]">
                60 FPS HYBRID TOUR
              </div>
              <div className="text-[10px] text-[#C6B7A9] mt-0.5">
                Cycles 4K Unlit Static + Draco PBR Dynamic
              </div>
            </div>
          </div>

          <div className="hud-surface rounded-xl px-3 h-10 flex items-center gap-3 font-mono text-[11px] tabular-nums">
            <span className="text-emerald-300 font-semibold">{stats.fps} FPS</span>
            <span className="text-[#D4AF37]/30">|</span>
            <span className="text-[#C6B7A9]">{stats.drawCalls} calls</span>
            <span className="hidden sm:inline text-[#D4AF37]/30">|</span>
            <span className="hidden sm:inline text-[#C6B7A9]">
              {(stats.triangles / 1000).toFixed(0)}k tris
            </span>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="hud-surface rounded-xl px-3 h-10 flex items-center gap-2 text-xs font-medium text-[#F2D28B] border-[#D4AF37]/50 hover:border-[#D4AF37] hover:bg-[#4A1426]/60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <svg
              className="w-3.5 h-3.5 text-[#D4AF37] shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 9l5-5 5 5M12 4v12" />
            </svg>
            <span>{stats.staticLoaded ? 'Reload .GLB' : 'Load park_static_baked.glb'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="hud-surface rounded-xl px-3.5 h-10 flex items-center gap-2 text-xs font-medium text-[#FAF3E3] hover:border-[#D4AF37]/60 hover:text-[#F2D28B] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Live Park</span>
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-[#160D17] border border-[#D4AF37]/25 font-mono text-[10px] text-[#C6B7A9]">
              ESC
            </kbd>
          </button>
        </div>
      </header>

      {/* Loading Indicator */}
      {stats.loadingLabel && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-55 pointer-events-none">
          <div className="hud-surface rounded-xl px-4 py-2 text-xs text-[#F2D28B] flex items-center gap-2.5 border border-[#D4AF37]/40">
            <span className="w-3 h-3 rounded-full border-2 border-[#D4AF37] border-t-transparent animate-spin" />
            <span>{stats.loadingLabel}</span>
          </div>
        </div>
      )}

      {/* Error Toast */}
      {loadError && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-55">
          <div className="hud-surface rounded-xl px-4 py-2 text-xs text-red-200 border border-red-400/50 flex items-center gap-3">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => setLoadError(null)}
              className="text-red-300 hover:text-white cursor-pointer"
            >
              &times;
            </button>
          </div>
        </div>
      )}

      {/* Helper Banner when park_static_baked.glb is not yet dropped or placed in public/models/ */}
      {!stats.staticLoaded && !stats.loadingLabel && !bannerDismissed && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-55 max-w-[92vw] w-[540px]">
          <div className="hud-surface rounded-xl px-4 py-3 border border-[#D4AF37]/45 shadow-2xl flex items-start justify-between gap-3">
            <div className="space-y-1 text-xs">
              <div className="font-semibold text-[#F2D28B] flex items-center gap-2">
                <span>
                  {stats.dynamicLoaded
                    ? `Dynamic Hero Layer Ready (${stats.dynamicMeshes.toLocaleString()} Draco meshes)`
                    : 'Ready for Hybrid Baked Tour Assets'}
                </span>
              </div>
              <p className="text-[11px] text-[#C6B7A9] leading-relaxed">
                Once <code className="text-[#FAF3E3]">1_bake_tour_colab.ipynb</code> finishes baking,
                drop <code className="text-[#F2D28B]">park_static_baked.glb</code> right onto this
                window for an instant preview — or save it to{' '}
                <code className="text-[#FAF3E3]">public/models/park_static_baked.glb</code> for
                automatic loading.
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 h-8 rounded-lg bg-[#D4AF37] hover:bg-[#F2D28B] text-[#240A10] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Select File
              </button>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => setBannerDismissed(true)}
                className="w-7 h-8 flex items-center justify-center text-[#C6B7A9] hover:text-[#FAF3E3] cursor-pointer"
              >
                &times;
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Camera Presets & Layer Toggles Dock */}
      <div className="fixed bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-55 w-[calc(100%-1.5rem)] max-w-[780px] pointer-events-none flex flex-col items-center gap-2 pb-[env(safe-area-inset-bottom)]">
        {/* Camera Presets Strip */}
        <div className="pointer-events-auto hud-surface rounded-xl p-1 flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full">
          {HYBRID_CAMERA_PRESETS.map((preset) => {
            const active = !flythrough && activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handlePresetClick(preset.id)}
                className={`px-3 h-8 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[#4A1426] text-[#F2D28B] border border-[#D4AF37]/50'
                    : 'text-[#C6B7A9] hover:text-[#FAF3E3] border border-transparent'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Playback + Layer Visibility Bar */}
        <div className="pointer-events-auto hud-surface rounded-xl px-2.5 py-1.5 flex items-center justify-center gap-1.5 flex-wrap text-xs">
          <button
            type="button"
            onClick={handleToggleFlythrough}
            className={`px-3 h-8 rounded-lg font-medium transition-colors cursor-pointer whitespace-nowrap ${
              flythrough
                ? 'bg-[#D4AF37] text-[#240A10] font-semibold'
                : 'bg-[#1D0F1B] text-[#FAF3E3] border border-[#D4AF37]/25 hover:border-[#D4AF37]/60'
            }`}
          >
            {flythrough ? 'Stop Promo Flythrough' : 'Play Promo Flythrough'}
          </button>

          <button
            type="button"
            onClick={handleToggleAutoOrbit}
            className={`px-3 h-8 rounded-lg font-medium transition-colors cursor-pointer whitespace-nowrap ${
              autoOrbit
                ? 'bg-[#4A1426] text-[#F2D28B] border border-[#D4AF37]/55'
                : 'bg-[#1D0F1B] text-[#C6B7A9] border border-[#D4AF37]/20 hover:text-[#FAF3E3]'
            }`}
          >
            Auto-Orbit
          </button>

          <span className="w-px h-4 bg-[#D4AF37]/25 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            onClick={() => setShowStatic((v) => !v)}
            className={`px-2.5 h-8 rounded-lg font-mono text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
              showStatic && stats.staticLoaded
                ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/45'
                : showStatic
                  ? 'bg-[#1D0F1B] text-[#C6B7A9] border border-[#D4AF37]/25'
                  : 'bg-[#140B14] text-[#8E7F74] border border-white/10 line-through'
            }`}
          >
            Static 4K {stats.staticLoaded ? '✓' : '· Pending'}
          </button>

          <button
            type="button"
            onClick={() => setShowDynamic((v) => !v)}
            className={`px-2.5 h-8 rounded-lg font-mono text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
              showDynamic && stats.dynamicLoaded
                ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/45'
                : showDynamic
                  ? 'bg-[#1D0F1B] text-[#C6B7A9] border border-[#D4AF37]/25'
                  : 'bg-[#140B14] text-[#8E7F74] border border-white/10 line-through'
            }`}
          >
            Dynamic PBR {stats.dynamicLoaded ? '✓' : '…'}
          </button>

          <span className="hidden md:inline text-[10px] text-[#C6B7A9]/80 pl-1.5">
            Drag orbit · Scroll zoom · WASD/QE fly
          </span>
        </div>
      </div>
    </div>
  );
}
