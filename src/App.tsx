import { useCallback, useEffect, useRef, useState } from 'react';
import { BottomCommandDock } from './components/BottomCommandDock';
import { FeastMenuModal } from './components/FeastMenuModal';
import { ParkGuideModal } from './components/ParkGuideModal';
import { QuickSettingsDrawer } from './components/QuickSettingsDrawer';
import { TicketBoothModal } from './components/TicketBoothModal';
import { VirtualThumbstick } from './components/VirtualThumbstick';
import { FeastViewpoint } from './data/feastMenuData';
import {
  ALL_NODES,
  GuideTab,
  LoreCardState,
  MapNode,
  NavMode,
  RideId,
  TOUR_STOPS,
} from './data/parkData';
import { IssuedParkPass } from './data/ticketBoothData';
import { NearbyInteractable, PlayerHudSnapshot } from './scene/PlayerController';
import { TandangMythosEngine } from './scene/TandangMythosEngine';
import { WeatherState } from './scene/WindWeatherSystem';
import { type LightingMood } from './utils/uiState';

function stopToLoreCard(index: number): LoreCardState {
  const stop = TOUR_STOPS[index] || TOUR_STOPS[0];
  return {
    badge: `${String(index + 1).padStart(2, '0')} / ${String(TOUR_STOPS.length).padStart(2, '0')}`,
    tag: stop.tag,
    title: stop.title,
    tl: stop.tl,
    en: stop.en,
    pov: stop.pov,
    nav: true,
  };
}

function nodeToLoreCard(node: MapNode): LoreCardState {
  return {
    badge: node.short.toUpperCase(),
    tag: node.kind,
    title: node.name,
    tl: node.descTL,
    en: node.descEN,
    pov: node.pov,
    nav: false,
  };
}

export default function App() {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const pinsLayerRef = useRef<HTMLDivElement | null>(null);
  const railFillRef = useRef<HTMLDivElement | null>(null);
  const povTelRef = useRef<HTMLSpanElement | null>(null);
  const fpsBadgeRef = useRef<HTMLSpanElement | null>(null);
  const engineRef = useRef<TandangMythosEngine | null>(null);

  const [ready, setReady] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [mode, setMode] = useState<NavMode>('scroll');
  const [povRide, setPovRide] = useState<RideId>('bakunawa');
  const [stopIdx, setStopIdx] = useState(0);
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [loreCard, setLoreCard] = useState<LoreCardState>(() => stopToLoreCard(0));
  const [loreExpanded, setLoreExpanded] = useState(false);

  const [pinsOn, setPinsOn] = useState(true);
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [ecoQuality, setEcoQuality] = useState(false);
  const [audioOn, setAudioOn] = useState(false);
  const [weather, setWeather] = useState<WeatherState>('calm');
  const [lightingMood, setLightingMood] = useState<LightingMood>('twilight');

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [zenMode, setZenMode] = useState(false);

  const [guideOpen, setGuideOpen] = useState(false);
  const [guideTab, setGuideTab] = useState<GuideTab>('map');
  const [selectedMapId, setSelectedMapId] = useState<string>(ALL_NODES[0].id);
  const [nearestMapId, setNearestMapId] = useState<string>(ALL_NODES[0].id);

  const [feastOpen, setFeastOpen] = useState(false);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [activePass, setActivePass] = useState<IssuedParkPass | null>(null);
  const [playerHud, setPlayerHud] = useState<PlayerHudSnapshot>({
    zone: 'MAIN SECURITY CHECKPOINT',
    headingLabel: 'N',
    headingDeg: 0,
    stamina: 100,
    isSprinting: false,
    cameraMode: 'third',
    pointerLocked: false,
    nearby: null,
  });

  const anyModalOpen = guideOpen || feastOpen || ticketOpen;

  const handleFlyToNode = useCallback((node: MapNode) => {
    setGuideOpen(false);
    setFeastOpen(false);
    setTicketOpen(false);
    setSettingsOpen(false);
    setMode('explore');
    setAutoOrbit(false);
    setFocusedNodeId(node.id);
    setSelectedMapId(node.id);
    setLoreCard(nodeToLoreCard(node));
    setLoreExpanded(true);
    engineRef.current?.flyToNode(node);
  }, []);

  const handleEnterPov = useCallback((rideId: RideId) => {
    setGuideOpen(false);
    setFeastOpen(false);
    setTicketOpen(false);
    setSettingsOpen(false);
    setMode('pov');
    setPovRide(rideId);
    setAutoOrbit(false);
    engineRef.current?.setPovRide(rideId);
  }, []);

  const handleSetMode = useCallback(
    (nextMode: NavMode) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setSettingsOpen(false);
      setMode(nextMode);
      if (nextMode !== 'explore') {
        setAutoOrbit(false);
      }
      if (nextMode === 'scroll') {
        setFocusedNodeId(null);
        setLoreCard(stopToLoreCard(stopIdx));
      }
      if (nextMode === 'pov') {
        engineRef.current?.setPovRide(povRide);
      } else {
        engineRef.current?.setMode(nextMode);
      }
    },
    [povRide, stopIdx]
  );

  const handlePlayerInteract = useCallback(
    (target: NearbyInteractable) => {
      if (target.kind === 'ride' && target.rideId) {
        handleEnterPov(target.rideId);
      } else if (target.kind === 'ticket') {
        setGuideOpen(false);
        setFeastOpen(false);
        setSettingsOpen(false);
        setTicketOpen(true);
      } else if (target.kind === 'feast') {
        setGuideOpen(false);
        setTicketOpen(false);
        setSettingsOpen(false);
        setFeastOpen(true);
      }
    },
    [handleEnterPov]
  );

  const playerInteractRef = useRef(handlePlayerInteract);
  playerInteractRef.current = handlePlayerInteract;

  const handleSelectStop = useCallback((index: number) => {
    const clamped = Math.max(0, Math.min(TOUR_STOPS.length - 1, index));
    setMode('scroll');
    setAutoOrbit(false);
    setStopIdx(clamped);
    setFocusedNodeId(null);
    setLoreCard(stopToLoreCard(clamped));
    engineRef.current?.setMode('scroll');
    engineRef.current?.setStopIndex(clamped);
  }, []);

  const handleTogglePins = useCallback(() => {
    setPinsOn((prev) => {
      const next = !prev;
      engineRef.current?.setPinsVisible(next);
      return next;
    });
  }, []);

  const handleToggleOrbit = useCallback(() => {
    setAutoOrbit((prev) => {
      const next = !prev;
      if (next) {
        setMode('explore');
      }
      engineRef.current?.setAutoOrbit(next);
      return next;
    });
  }, []);

  const handleToggleQuality = useCallback(() => {
    setEcoQuality((prev) => {
      const next = !prev;
      engineRef.current?.setEcoQuality(next);
      return next;
    });
  }, []);

  const handleToggleAudio = useCallback(() => {
    setAudioOn((prev) => {
      const next = !prev;
      engineRef.current?.setAudioEnabled(next);
      return next;
    });
  }, []);

  const handleSelectWeather = useCallback((nextWeather: WeatherState) => {
    setWeather(nextWeather);
    engineRef.current?.setWeather(nextWeather);
  }, []);

  const handleSelectLightingMood = useCallback((nextMood: LightingMood) => {
    setLightingMood(nextMood);
    engineRef.current?.setLightingMood(nextMood);
  }, []);

  const handleToggleZenMode = useCallback(() => {
    setSettingsOpen(false);
    setZenMode((prev) => !prev);
  }, []);

  const handleOpenGuide = useCallback((tab: GuideTab = 'map') => {
    setFeastOpen(false);
    setTicketOpen(false);
    setSettingsOpen(false);
    setGuideTab(tab);
    setGuideOpen(true);
  }, []);

  const handleOpenFeastMenu = useCallback(() => {
    setGuideOpen(false);
    setTicketOpen(false);
    setSettingsOpen(false);
    setFeastOpen(true);
  }, []);

  const handleOpenTicketBooth = useCallback(() => {
    setGuideOpen(false);
    setFeastOpen(false);
    setSettingsOpen(false);
    setTicketOpen(true);
  }, []);

  const handleFocusFeastViewpoint = useCallback((vp: FeastViewpoint) => {
    setFeastOpen(false);
    setGuideOpen(false);
    setSettingsOpen(false);
    setMode('explore');
    setAutoOrbit(false);
    setFocusedNodeId('plaza');
    setLoreCard({
      badge: 'DAP-AY FEAST',
      tag: vp.subtitle,
      title: vp.label,
      tl: 'Sentrong kainan ng mga pamilya sa Central Plaza na naghahain ng lechon, inasal, pancit bilao, sinigang sa palayok, at espesyal na halo-halo.',
      en: 'Close-up 3D view of the Dap-ay Feast Hall culinary stations and fiesta dining courtyard.',
      pov: null,
      nav: false,
    });
    setLoreExpanded(true);
    engineRef.current?.flyToView(vp.pos, vp.tgt);
  }, []);

  const handleIssuePass = useCallback((pass: IssuedParkPass) => {
    setActivePass(pass);
    engineRef.current?.triggerPlayerGatePass(false);
  }, []);

  const handleEnterParkThroughGate = useCallback(() => {
    setTicketOpen(false);
    setGuideOpen(false);
    setFeastOpen(false);
    setSettingsOpen(false);
    setMode('explore');
    setAutoOrbit(false);
    setFocusedNodeId('arch');
    const archNode = ALL_NODES.find((n) => n.id === 'arch');
    if (archNode) {
      setLoreCard(nodeToLoreCard(archNode));
    }
    engineRef.current?.triggerPlayerGatePass(true);
  }, []);

  const handleInspectTicketBooth = useCallback(() => {
    const takilya = ALL_NODES.find((n) => n.id === 'takilya');
    if (takilya) {
      handleFlyToNode(takilya);
    }
  }, [handleFlyToNode]);

  const handleJoystickChange = useCallback((x: number, y: number, sprint: boolean) => {
    engineRef.current?.setPlayerTouchInput(x, y, sprint);
  }, []);

  // Mount Three.js Engine
  useEffect(() => {
    const viewport = viewportRef.current;
    const pinsLayer = pinsLayerRef.current;
    if (!viewport || !pinsLayer) return;

    const fallbackTimer = window.setTimeout(() => setReady(true), 2500);

    const engine = new TandangMythosEngine(
      {
        viewport,
        pinsLayer,
        railFill: railFillRef.current,
        povTel: povTelRef.current,
        fpsBadge: fpsBadgeRef.current,
      },
      {
        onReady: () => {
          window.clearTimeout(fallbackTimer);
          setReady(true);
        },
        onError: (msg) => {
          setErrorMsg(msg);
          setReady(true);
        },
        onStopChange: (index) => {
          setStopIdx(index);
          setFocusedNodeId(null);
          setLoreCard(stopToLoreCard(index));
        },
        onNearestChange: (nodeId) => {
          setNearestMapId(nodeId);
        },
        onPinClick: (node) => {
          if (node.id === 'takilya') {
            setSelectedMapId(node.id);
            setFocusedNodeId(node.id);
            setLoreCard(nodeToLoreCard(node));
            engineRef.current?.flyToNode(node);
            setMode('explore');
            setAutoOrbit(false);
            setTicketOpen(true);
            return;
          }
          setMode('explore');
          setAutoOrbit(false);
          setFocusedNodeId(node.id);
          setSelectedMapId(node.id);
          setLoreCard(nodeToLoreCard(node));
          setLoreExpanded(true);
          engineRef.current?.flyToNode(node);
        },
        onTicketBoothClick: () => {
          setGuideOpen(false);
          setFeastOpen(false);
          setSettingsOpen(false);
          setTicketOpen(true);
        },
        onPlayerHud: (hud) => {
          setPlayerHud(hud);
        },
        onPlayerInteract: (target) => {
          playerInteractRef.current(target);
        },
      }
    );

    engineRef.current = engine;
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'walk') {
      setMode('walk');
      engine.setMode('walk');
    }
    const initialMood = params.get('mood');
    if (initialMood === 'golden' || initialMood === 'starlight' || initialMood === 'twilight') {
      setLightingMood(initialMood);
      engine.setLightingMood(initialMood);
    }

    return () => {
      window.clearTimeout(fallbackTimer);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync modal / drawer open state so scroll/pointer input doesn't bleed through to WebGL
  useEffect(() => {
    engineRef.current?.setGuideOpen(anyModalOpen || settingsOpen);
  }, [anyModalOpen, settingsOpen]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        setFeastOpen(false);
        setTicketOpen(false);
        setSettingsOpen(false);
        setZenMode(false);
        setGuideOpen((prev) => !prev);
        return;
      }

      if ((e.key === 'h' || e.key === 'H') && !anyModalOpen) {
        e.preventDefault();
        setSettingsOpen(false);
        setZenMode((prev) => !prev);
        return;
      }

      if (e.key === 'Escape') {
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        if (guideOpen) {
          setGuideOpen(false);
          return;
        }
        if (feastOpen) {
          setFeastOpen(false);
          return;
        }
        if (ticketOpen) {
          setTicketOpen(false);
          return;
        }
        if (zenMode) {
          setZenMode(false);
          return;
        }
        if (mode === 'pov') {
          handleSetMode('explore');
        }
        return;
      }

      if (anyModalOpen || settingsOpen || mode !== 'scroll') return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleSelectStop(stopIdx + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSelectStop(stopIdx - 1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    anyModalOpen,
    feastOpen,
    guideOpen,
    handleSelectStop,
    handleSetMode,
    mode,
    settingsOpen,
    stopIdx,
    ticketOpen,
    zenMode,
  ]);

  const isTakilyaFocused =
    focusedNodeId === 'takilya' || (mode === 'scroll' && TOUR_STOPS[stopIdx]?.short === 'Takilya');
  const isPlazaFocused =
    focusedNodeId === 'plaza' || (mode === 'scroll' && TOUR_STOPS[stopIdx]?.short === 'Plaza');

  return (
    <div className="relative w-full h-full overflow-hidden bg-twilight text-[#FBF4E4]">
      {/* Loading Curtain */}
      <div
        id="loader"
        className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-gradient-to-b from-[#070E26] via-[#1B0C18] to-[#081915] p-6 text-center ${
          ready ? 'fade-out' : ''
        }`}
      >
        <div className="w-14 h-14 rounded-2xl bg-maroon/90 border border-gold/75 flex items-center justify-center shadow-[0_0_28px_rgba(212,175,55,0.45)] mb-4">
          <svg
            className="w-8 h-8 text-gold-bright"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="8" cy="12" r="3.4" />
            <path d="M11.4 12H20.5M17.8 12v3M15 12v2.1" strokeLinecap="round" />
          </svg>
        </div>
        <h1 className="font-myth text-xl sm:text-2xl font-bold gold-text tracking-widest">
          TANDANG MYTHOS
        </h1>
        <p className="text-xs text-amber-100/80 mt-1">
          San Pedro Edition · Unlocking the Gateway to Philippine Legends...
        </p>
      </div>

      {/* 3D WebGL Viewport & Cinema Vignette & Projected Pins */}
      <div
        id="viewport"
        ref={viewportRef}
        aria-label="Tandang Mythos: San Pedro Edition 3D Theme Park"
      />
      <div
        aria-hidden="true"
        className="cinema-vignette fixed inset-0 z-10 pointer-events-none"
      />
      <div
        id="pins-layer"
        ref={pinsLayerRef}
        aria-label="Interactive 3D Landmark Pins"
        style={{
          display: pinsOn && !zenMode && mode !== 'pov' && mode !== 'walk' ? 'block' : 'none',
        }}
      />

      {/* Cinema / Zen Mode Floating Restore Pill */}
      {zenMode && (
        <button
          type="button"
          onClick={() => setZenMode(false)}
          className="fixed top-3 right-3 z-40 glass rounded-full px-3.5 h-9 text-[11px] font-bold text-gold-bright hover:brightness-110 active:scale-95 transition flex items-center gap-1.5 cursor-pointer"
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
          </svg>
          <span>Show HUD</span>
          <kbd className="hidden sm:inline-block px-1 rounded bg-white/10 text-[9px] text-amber-100/85">
            H
          </kbd>
        </button>
      )}

      {/* Main Spatial HUD Layer (Smoothly fades away in Cinema/Zen Mode) */}
      <div
        className={`transition-opacity duration-300 ease-butter ${
          zenMode ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        {/* Minimal 2-Anchor Top Bar (Zero Multi-Row Wrapping on PC & Mobile) */}
        <header className="fixed top-0 left-0 right-0 z-30 pointer-events-none px-2.5 sm:px-3.5 pt-[calc(0.6rem+env(safe-area-inset-top))] flex items-center justify-between gap-2">
          {/* Top-Left Brand Anchor */}
          <button
            type="button"
            onClick={() => handleSelectStop(0)}
            title="Return to Grand Park Overview"
            className="pointer-events-auto glass rounded-2xl px-2.5 h-10 flex items-center gap-2 shrink-0 hover:border-gold/75 active:scale-[0.98] transition cursor-pointer"
          >
            <span className="w-7 h-7 rounded-xl bg-maroon-deep/90 border border-gold/60 flex items-center justify-center shrink-0">
              <svg
                className="w-4 h-4 text-gold-bright"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="8" cy="12" r="3.2" />
                <path d="M11.2 12H20M17.5 12v2.8M14.8 12v2" strokeLinecap="round" />
              </svg>
            </span>
            <span className="text-left">
              <span className="block font-myth text-[11px] sm:text-xs font-bold gold-text tracking-wider leading-none">
                TANDANG MYTHOS
              </span>
              <span className="hidden sm:block text-[9px] text-amber-100/70 leading-tight mt-0.5">
                San Pedro Edition
              </span>
            </span>
          </button>

          {/* Top-Right Compact Action Cluster */}
          <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleOpenGuide('map')}
              title="Park Guide & Interactive Map (M)"
              className="rounded-2xl px-3 h-10 text-[11px] font-bold bg-gradient-to-r from-gold-bright via-gold to-[#B98D26] text-maroon-deep border border-gold-pale/80 shadow-[0_6px_18px_rgba(212,175,55,0.35)] hover:brightness-105 active:scale-95 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <svg
                className="w-4 h-4 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l5.447 2.724A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"
                />
              </svg>
              <span className="sm:hidden">Map</span>
              <span className="hidden sm:inline">Map &amp; Guide</span>
              <kbd className="hidden md:inline-block px-1 rounded bg-maroon-deep/20 text-[9px] font-extrabold">
                M
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen((prev) => !prev)}
              aria-label="Open Park Studio Controls"
              aria-expanded={settingsOpen}
              title="Lighting, Weather & Graphics Settings"
              className={`glass rounded-2xl px-2.5 sm:px-3 h-10 flex items-center gap-1.5 text-[11px] font-semibold active:scale-95 transition cursor-pointer ${
                settingsOpen
                  ? 'border-gold-bright text-gold-bright'
                  : 'text-amber-50 hover:text-gold-bright'
              }`}
            >
              <svg
                className="w-4 h-4 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"
                />
              </svg>
              <span className="hidden sm:inline">Studio</span>
            </button>

            <button
              type="button"
              onClick={handleToggleZenMode}
              aria-label="Hide HUD for Cinema View"
              title="Cinema Mode — Hide HUD (H)"
              className="hidden sm:flex glass rounded-2xl w-10 h-10 items-center justify-center text-amber-100/85 hover:text-gold-bright active:scale-95 transition cursor-pointer"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 8V6a2 2 0 012-2h2M4 16v2a2 2 0 002 2h2m8-16h2a2 2 0 012 2v2m-4 12h2a2 2 0 002-2v-2" />
              </svg>
            </button>
          </div>
        </header>

        {/* Unified Morphing Bottom Command Dock (Replaces Top Nav, Right Rail, & Bottom-Left Card) */}
        <BottomCommandDock
          mode={mode}
          onSelectMode={handleSetMode}
          stopIdx={stopIdx}
          onSelectStop={handleSelectStop}
          loreCard={loreCard}
          loreExpanded={loreExpanded}
          onToggleLoreExpanded={() => setLoreExpanded((prev) => !prev)}
          focusedNodeId={focusedNodeId}
          onClearFocus={() => setFocusedNodeId(null)}
          isTakilyaFocused={isTakilyaFocused}
          isPlazaFocused={isPlazaFocused}
          povRide={povRide}
          onEnterPov={handleEnterPov}
          onOpenTicketBooth={handleOpenTicketBooth}
          onOpenFeastMenu={handleOpenFeastMenu}
          railFillRef={railFillRef}
          povTelRef={povTelRef}
        />

        {/* Playable Park Explorer HUD (Streamlined for Desktop & Mobile Analog Controls) */}
        {mode === 'walk' && (
          <div
            id="player-walk-hud"
            className="fixed inset-0 z-20 pointer-events-none select-none"
          >
            {/* Top-Center Compass & Live Park Zone Banner */}
            <div className="fixed top-[54px] lg:top-[11px] left-1/2 -translate-x-1/2 flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 h-8 sm:h-9 rounded-full glass max-w-[94vw]">
              <span className="font-mono text-[10px] sm:text-[11px] font-extrabold text-gold-bright tabular-nums tracking-wide shrink-0">
                {playerHud.headingLabel} {String(playerHud.headingDeg).padStart(3, '0')}&deg;
              </span>
              <span className="text-gold/40 shrink-0">|</span>
              <span className="font-myth text-[10px] sm:text-[11px] font-bold tracking-[0.03em] sm:tracking-[0.1em] text-amber-50 truncate">
                {playerHud.zone}
              </span>
            </div>

            {/* Subtle Center Eye-Level Reticle in First-Person View */}
            {playerHud.cameraMode === 'first' && (
              <div
                aria-hidden="true"
                className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full border border-gold-pale/80 bg-gold-bright/50 shadow-[0_0_6px_rgba(255,210,117,0.85)]"
              />
            )}

            {/* Contextual Nearby Ride / Booth Interaction Prompt */}
            {playerHud.nearby && (
              <div className="fixed bottom-32 md:bottom-24 left-1/2 -translate-x-1/2 pointer-events-auto">
                <button
                  type="button"
                  onClick={() => engineRef.current?.triggerPlayerInteract()}
                  className="glass rounded-2xl px-4 py-2 flex items-center gap-2.5 hover:brightness-110 active:scale-95 transition cursor-pointer border-gold/75"
                >
                  <kbd className="px-2 py-0.5 rounded-lg bg-gold-bright text-maroon-deep font-extrabold text-xs">
                    E
                  </kbd>
                  <div className="text-left">
                    <span className="block text-[10px] uppercase tracking-wider text-gold-bright/90 font-semibold leading-none">
                      {playerHud.nearby.label}
                    </span>
                    <span className="block text-xs font-bold text-amber-50 mt-0.5 leading-tight">
                      {playerHud.nearby.actionLabel}
                    </span>
                  </div>
                </button>
              </div>
            )}

            {/* Desktop Bottom-Left Compact Stamina & Perspective Toggle */}
            <div className="hidden md:flex fixed bottom-3.5 left-3.5 pointer-events-auto items-center gap-2">
              <div className="glass rounded-2xl px-3 py-2 flex items-center gap-2.5">
                <div>
                  <div className="flex items-center justify-between gap-3 text-[9px] font-bold tracking-[0.14em] uppercase text-gold-bright/90">
                    <span>{playerHud.isSprinting ? 'SPRINT' : 'STAMINA'}</span>
                    <span className="tabular-nums text-amber-100">{playerHud.stamina}%</span>
                  </div>
                  <div className="w-24 h-1.5 mt-1 rounded-full bg-black/55 border border-gold/25 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-[width] duration-100 ${
                        playerHud.stamina < 25
                          ? 'bg-red-400'
                          : playerHud.isSprinting
                            ? 'bg-gold-bright'
                            : 'bg-emerald-400'
                      }`}
                      style={{ width: `${playerHud.stamina}%` }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    engineRef.current?.togglePlayerView();
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-maroon/90 hover:bg-maroon-light border border-gold/55 text-[10px] font-bold text-gold-bright whitespace-nowrap cursor-pointer transition"
                >
                  [V] {playerHud.cameraMode === 'third' ? '3rd Person' : '1st Person'}
                </button>
              </div>
            </div>

            {/* Desktop Flat Single-Line Control Hint above Bottom Command Dock */}
            <div className="hidden lg:block fixed bottom-[60px] left-1/2 -translate-x-1/2 text-[10px] font-medium text-amber-100/80 tracking-wide whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
              WASD Move &middot; Shift Sprint &middot; Space Jump &middot;{' '}
              {playerHud.pointerLocked ? 'Mouse Look (Esc Unlock)' : 'Click / Drag Look'} &middot; V View &middot; Q/E Turn
            </div>

            {/* Mobile Ergonomic Analog Thumbstick (Bottom-Left) + Stamina Pill */}
            <div className="md:hidden fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-4 pointer-events-auto flex flex-col items-start gap-2">
              <div className="glass rounded-full px-2.5 py-1 flex items-center gap-2">
                <span className="text-[9px] font-bold uppercase tracking-wider text-gold-bright">
                  {playerHud.isSprinting ? 'RUN' : 'STA'}
                </span>
                <div className="w-16 h-1.5 rounded-full bg-black/55 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      playerHud.stamina < 25
                        ? 'bg-red-400'
                        : playerHud.isSprinting
                          ? 'bg-gold-bright'
                          : 'bg-emerald-400'
                    }`}
                    style={{ width: `${playerHud.stamina}%` }}
                  />
                </div>
              </div>
              <VirtualThumbstick onChange={handleJoystickChange} />
            </div>

            {/* Mobile Right-Thumb Action Cluster (Jump, View Switch, Exit Walk) */}
            <div className="md:hidden fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 pointer-events-auto flex flex-col items-end gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => engineRef.current?.togglePlayerView()}
                  className="glass rounded-xl px-3 min-h-[40px] text-[10px] font-bold text-gold-bright active:scale-95 transition cursor-pointer"
                >
                  {playerHud.cameraMode === 'third' ? '3rd' : '1st'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSetMode('explore')}
                  className="glass rounded-xl px-3 min-h-[40px] text-[10px] font-bold text-amber-100 border-red-400/45 active:scale-95 transition cursor-pointer"
                >
                  Exit
                </button>
              </div>
              <button
                type="button"
                aria-label="Jump"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  engineRef.current?.triggerPlayerJump();
                }}
                className="w-14 h-14 rounded-full bg-gradient-to-br from-gold-pale via-gold-bright to-gold text-maroon-deep border-2 border-gold-pale/90 font-extrabold text-[11px] tracking-wider shadow-[0_8px_22px_rgba(212,175,55,0.45)] active:scale-90 transition cursor-pointer"
              >
                JUMP
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Responsive Quick Settings Popover (PC) / Bottom Sheet (Mobile) — Always Mounted for Live FPS Ref */}
      <QuickSettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        lightingMood={lightingMood}
        onSelectLightingMood={handleSelectLightingMood}
        weather={weather}
        onSelectWeather={handleSelectWeather}
        pinsOn={pinsOn}
        onTogglePins={handleTogglePins}
        autoOrbit={autoOrbit}
        onToggleOrbit={handleToggleOrbit}
        audioOn={audioOn}
        onToggleAudio={handleToggleAudio}
        ecoQuality={ecoQuality}
        onToggleQuality={handleToggleQuality}
        activePass={activePass}
        onOpenTicketBooth={handleOpenTicketBooth}
        onOpenFeastMenu={handleOpenFeastMenu}
        onToggleZenMode={handleToggleZenMode}
        fpsBadgeRef={fpsBadgeRef}
      />

      {/* Non-blocking WebGL Error Notice */}
      {errorMsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-twilight/95">
          <div className="glass rounded-2xl p-6 max-w-md text-center space-y-3">
            <h2 className="font-myth text-lg text-gold-bright font-bold">3D Viewport Notice</h2>
            <p className="text-xs sm:text-sm text-amber-100/85">{errorMsg}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-maroon border border-gold/55 text-gold-bright text-xs font-semibold cursor-pointer"
            >
              Reload
            </button>
          </div>
        </div>
      )}

      {/* 4-Tab Park Guide & Interactive Sunrise Hub-and-Spoke Map Modal */}
      <ParkGuideModal
        open={guideOpen}
        activeTab={guideTab}
        selectedMapId={selectedMapId}
        nearestMapId={nearestMapId}
        onClose={() => setGuideOpen(false)}
        onTabChange={setGuideTab}
        onSelectMapNode={setSelectedMapId}
        onFlyToNode={handleFlyToNode}
        onEnterPov={handleEnterPov}
        onOpenFeastMenu={handleOpenFeastMenu}
        onOpenTicketBooth={handleOpenTicketBooth}
      />

      {/* Dap-ay Feast Hall Menu Modal */}
      <FeastMenuModal
        open={feastOpen}
        onClose={() => setFeastOpen(false)}
        onFocusViewpoint={handleFocusFeastViewpoint}
      />

      {/* Takilya Ticket Booth Modal */}
      <TicketBoothModal
        open={ticketOpen}
        activePass={activePass}
        onClose={() => setTicketOpen(false)}
        onIssuePass={handleIssuePass}
        onEnterPark={handleEnterParkThroughGate}
        onInspectBooth={handleInspectTicketBooth}
      />
    </div>
  );
}
