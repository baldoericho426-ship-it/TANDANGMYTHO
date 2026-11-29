import { useCallback, useEffect, useRef, useState } from 'react';
import { FeastMenuModal } from './components/FeastMenuModal';
import { ParkGuideModal } from './components/ParkGuideModal';
import { TicketBoothModal } from './components/TicketBoothModal';
import { FeastViewpoint } from './data/feastMenuData';
import {
  ALL_NODES,
  ATTRACTIONS,
  GuideTab,
  LoreCardState,
  MapNode,
  NavMode,
  RideId,
  TOUR_STOPS,
} from './data/parkData';
import { IssuedParkPass } from './data/ticketBoothData';
import { TandangMythosEngine } from './scene/TandangMythosEngine';
import { WeatherState } from './scene/WindWeatherSystem';

const WEATHER_ORDER: WeatherState[] = ['calm', 'breezy', 'storm'];
const WEATHER_LABEL: Record<WeatherState, string> = {
  calm: 'Calm',
  breezy: 'Breezy',
  storm: 'Storm',
};

function stopToLoreCard(index: number): LoreCardState {
  const s = TOUR_STOPS[index] || TOUR_STOPS[0];
  return {
    badge: `${String(index + 1).padStart(2, '0')} / ${String(TOUR_STOPS.length).padStart(2, '0')}`,
    tag: s.tag,
    title: s.title,
    tl: s.tl,
    en: s.en,
    pov: s.pov,
    nav: true,
  };
}

export default function App() {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const pinsLayerRef = useRef<HTMLDivElement | null>(null);
  const railFillRef = useRef<HTMLDivElement | null>(null);
  const povTelRef = useRef<HTMLSpanElement | null>(null);
  const fpsBadgeRef = useRef<HTMLSpanElement | null>(null);
  const engineRef = useRef<TandangMythosEngine | null>(null);

  const [loaded, setLoaded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mode, setMode] = useState<NavMode>('scroll');
  const [povRide, setPovRide] = useState<RideId>('bakunawa');
  const [pinsOn, setPinsOn] = useState(true);
  const [orbit, setOrbit] = useState(false);
  const [eco, setEco] = useState(false);
  const [audioOn, setAudioOn] = useState(false);
  const [weather, setWeather] = useState<WeatherState>('calm');
  const [loreClosed, setLoreClosed] = useState(false);
  const [stopIdx, setStopIdx] = useState(0);
  const [loreCard, setLoreCard] = useState<LoreCardState>(() => stopToLoreCard(0));

  const [guideOpen, setGuideOpen] = useState(false);
  const [feastMenuOpen, setFeastMenuOpen] = useState(false);
  const [ticketBoothOpen, setTicketBoothOpen] = useState(false);
  const [activePass, setActivePass] = useState<IssuedParkPass | null>(null);
  const [activeTab, setActiveTab] = useState<GuideTab>('map');
  const [selectedMapId, setSelectedMapId] = useState('takilya');
  const [nearestMapId, setNearestMapId] = useState('takilya');

  const modeRef = useRef<NavMode>(mode);
  const guideOpenRef = useRef<boolean>(guideOpen);
  const feastMenuOpenRef = useRef<boolean>(feastMenuOpen);
  const ticketBoothOpenRef = useRef<boolean>(ticketBoothOpen);
  const stopIdxRef = useRef<number>(stopIdx);
  modeRef.current = mode;
  guideOpenRef.current = guideOpen;
  feastMenuOpenRef.current = feastMenuOpen;
  ticketBoothOpenRef.current = ticketBoothOpen;
  stopIdxRef.current = stopIdx;

  const handleSetMode = useCallback((nextMode: NavMode) => {
    setMode(nextMode);
    if (nextMode !== 'explore') {
      setOrbit(false);
    }
    if (nextMode === 'scroll') {
      setLoreCard(stopToLoreCard(stopIdxRef.current));
    }
    engineRef.current?.setMode(nextMode);
  }, []);

  const handleEnterPov = useCallback((rideId: RideId) => {
    const r = ATTRACTIONS.find((a) => a.id === rideId) || ATTRACTIONS[1];
    setPovRide(r.id);
    setGuideOpen(false);
    setOrbit(false);
    setMode('pov');
    engineRef.current?.setGuideOpen(false);
    engineRef.current?.setPovRide(r.id);
  }, []);

  const handleFlyToNode = useCallback((node: MapNode) => {
    setGuideOpen(false);
    setOrbit(false);
    setMode('explore');
    setLoreCard({
      badge: '3D FOCUS',
      tag: node.kind,
      title: node.name,
      tl: node.descTL,
      en: node.descEN,
      pov: node.pov,
      nav: false,
    });
    engineRef.current?.setGuideOpen(false);
    engineRef.current?.flyToNode(node);
  }, []);

  const handleOpenGuide = useCallback((tab: GuideTab = 'map') => {
    const nearId = engineRef.current?.getNearestNodeId() || 'takilya';
    setNearestMapId(nearId);
    setSelectedMapId(nearId);
    setActiveTab(tab);
    setFeastMenuOpen(false);
    setTicketBoothOpen(false);
    setGuideOpen(true);
    engineRef.current?.setGuideOpen(true);
  }, []);

  const handleCloseGuide = useCallback(() => {
    setGuideOpen(false);
    engineRef.current?.setGuideOpen(false);
  }, []);

  const handleOpenFeastMenu = useCallback(() => {
    setGuideOpen(false);
    setTicketBoothOpen(false);
    setFeastMenuOpen(true);
    engineRef.current?.setGuideOpen(true);
  }, []);

  const handleCloseFeastMenu = useCallback(() => {
    setFeastMenuOpen(false);
    engineRef.current?.setGuideOpen(false);
  }, []);

  const handleOpenTicketBooth = useCallback(() => {
    setGuideOpen(false);
    setFeastMenuOpen(false);
    setTicketBoothOpen(true);
    engineRef.current?.setGuideOpen(true);
  }, []);

  const handleCloseTicketBooth = useCallback(() => {
    setTicketBoothOpen(false);
    engineRef.current?.setGuideOpen(false);
  }, []);

  const handleIssuePass = useCallback((pass: IssuedParkPass) => {
    setActivePass(pass);
    engineRef.current?.triggerPlayerGatePass(false);
  }, []);

  const handleEnterParkGate = useCallback(() => {
    setTicketBoothOpen(false);
    setGuideOpen(false);
    setOrbit(false);
    setMode('explore');
    setLoreCard({
      badge: 'PASS VERIFIED',
      tag: 'Gate Unlocked · Entry Granted',
      title: 'Maligayang Pagdating sa Tandang Mythos!',
      tl: 'Bukas na ang tansong turnstile ng Takilya ng San Pedro. Tumuloy sa ilalim ng Tarangkahan at tuklasin ang limang alamat ng parke.',
      en: 'Your brass turnstile is unlocked. Glide beneath the Tarangkahan ng San Pedro Welcome Arch into Sunrise Avenue.',
      pov: null,
      nav: false,
    });
    engineRef.current?.setGuideOpen(false);
    engineRef.current?.triggerPlayerGatePass(true);
  }, []);

  const handleInspectTicketBooth = useCallback(() => {
    setTicketBoothOpen(false);
    const node = ALL_NODES.find((n) => n.id === 'takilya');
    if (node) {
      handleFlyToNode(node);
    } else {
      engineRef.current?.setGuideOpen(false);
    }
  }, [handleFlyToNode]);

  const handleFocusFeastViewpoint = useCallback((vp: FeastViewpoint) => {
    setFeastMenuOpen(false);
    setGuideOpen(false);
    setOrbit(false);
    setMode('explore');
    setLoreCard({
      badge: 'FEAST FOCUS',
      tag: 'Dap-ay Feast Hall',
      title: 'Dap-ay Feast Hall',
      tl: `${vp.subtitle} — Ipinapakita ang mga lutuing Pinoy tulad ng Lechon, Inasal, Pancit Bilao, Palayok Sinigang at Adobo, Boodle Fight, at Halo-Halo.`,
      en: `${vp.subtitle} — Inspect authentic Filipino dishes, glowing charcoal embers, and rising steam up close.`,
      pov: null,
      nav: false,
    });
    engineRef.current?.setGuideOpen(false);
    engineRef.current?.flyToView(vp.pos, vp.tgt);
  }, []);

  const handleTogglePins = useCallback(() => {
    setPinsOn((prev) => {
      const next = !prev;
      engineRef.current?.setPinsVisible(next);
      return next;
    });
  }, []);

  const handleToggleOrbit = useCallback(() => {
    setOrbit((prev) => {
      const next = !prev;
      if (next && modeRef.current !== 'explore') {
        setMode('explore');
      }
      engineRef.current?.setAutoOrbit(next);
      return next;
    });
  }, []);

  const handleToggleQuality = useCallback(() => {
    setEco((prev) => {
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

  const handleCycleWeather = useCallback(() => {
    setWeather((prev) => {
      const next = WEATHER_ORDER[(WEATHER_ORDER.indexOf(prev) + 1) % WEATHER_ORDER.length];
      engineRef.current?.setWeather(next);
      return next;
    });
  }, []);

  // Mount Three.js engine once
  useEffect(() => {
    const fallbackTimer = window.setTimeout(() => setLoaded(true), 2500);
    if (!viewportRef.current || !pinsLayerRef.current) {
      return () => clearTimeout(fallbackTimer);
    }

    const engine = new TandangMythosEngine(
      {
        viewport: viewportRef.current,
        pinsLayer: pinsLayerRef.current,
        railFill: railFillRef.current,
        povTel: povTelRef.current,
        fpsBadge: fpsBadgeRef.current,
      },
      {
        onReady: () => setLoaded(true),
        onError: (msg) => setErrorMsg(msg),
        onStopChange: (idx) => {
          setStopIdx(idx);
          setLoreCard(stopToLoreCard(idx));
        },
        onNearestChange: (id) => setNearestMapId(id),
        onPinClick: (node) => handleFlyToNode(node),
        onTicketBoothClick: () => handleOpenTicketBooth(),
      }
    );

    engineRef.current = engine;

    return () => {
      clearTimeout(fallbackTimer);
      engine.dispose();
      engineRef.current = null;
    };
  }, [handleFlyToNode, handleOpenTicketBooth]);

  // Global keyboard shortcuts (M, Escape, Arrow keys)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        if (guideOpenRef.current) handleCloseGuide();
        else handleOpenGuide('map');
        return;
      }
      if (e.key === 'Escape') {
        if (ticketBoothOpenRef.current) handleCloseTicketBooth();
        else if (feastMenuOpenRef.current) handleCloseFeastMenu();
        else if (guideOpenRef.current) handleCloseGuide();
        else if (modeRef.current === 'pov') handleSetMode('explore');
        return;
      }
      if (
        guideOpenRef.current ||
        ticketBoothOpenRef.current ||
        feastMenuOpenRef.current ||
        modeRef.current !== 'scroll'
      ) {
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        engineRef.current?.nudgeScroll(0.045);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        engineRef.current?.nudgeScroll(-0.045);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleCloseFeastMenu,
    handleCloseGuide,
    handleCloseTicketBooth,
    handleOpenGuide,
    handleSetMode,
  ]);

  const activePovRide = ATTRACTIONS.find((a) => a.id === povRide) || ATTRACTIONS[1];

  const modeBtnActive =
    'px-3 py-1.5 rounded-full text-[11px] font-semibold transition bg-gradient-to-r from-maroon-light to-maroon text-gold-bright border border-gold/60 shadow cursor-pointer';
  const modeBtnIdle =
    'px-3 py-1.5 rounded-full text-[11px] font-semibold transition text-amber-100/80 hover:text-gold-bright cursor-pointer';

  return (
    <>
      {/* Sleek Loading Curtain */}
      <div
        id="loader"
        className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-gradient-to-b from-[#070E26] via-[#1B0C18] to-[#081915] p-6 text-center ${
          loaded ? 'fade-out' : ''
        }`}
      >
        <div className="w-14 h-14 rounded-2xl bg-maroon/90 border border-gold/70 flex items-center justify-center shadow-[0_0_28px_rgba(212,175,55,0.45)] mb-4 animate-pulse">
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

      {/* 3D WebGL Viewport & Projected Pins Layer */}
      <div
        id="viewport"
        ref={viewportRef}
        aria-label="Tandang Mythos: San Pedro Edition 3D Theme Park"
      />
      <div
        id="pins-layer"
        ref={pinsLayerRef}
        aria-label="Interactive 3D Landmark Pins"
        className={!pinsOn || mode === 'pov' ? 'hidden' : ''}
      />

      {/* Top Glassmorphic HUD Bar */}
      <header className="fixed top-0 left-0 right-0 z-30 pointer-events-none p-2 sm:p-3 flex flex-wrap items-center justify-between gap-2">
        {/* Brand */}
        <div className="pointer-events-auto glass rounded-2xl px-3 py-1.5 flex items-center gap-2">
          <div className="w-7 h-7 rounded-xl bg-maroon-deep/90 border border-gold/60 flex items-center justify-center shrink-0">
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
          </div>
          <div>
            <span className="block font-myth text-xs sm:text-sm font-bold gold-text tracking-wider leading-none">
              TANDANG MYTHOS
            </span>
            <span className="block text-[9px] sm:text-[10px] text-amber-100/75 leading-tight mt-0.5">
              San Pedro Edition
            </span>
          </div>
        </div>

        {/* Mode Switcher */}
        <nav
          className="pointer-events-auto glass rounded-2xl sm:rounded-full p-1 flex items-center gap-1 order-3 xl:order-2 w-full xl:w-auto justify-center flex-wrap"
          aria-label="Navigation Modes"
        >
          <button
            id="btn-scroll"
            type="button"
            onClick={() => handleSetMode('scroll')}
            className={mode === 'scroll' ? modeBtnActive : modeBtnIdle}
          >
            Free Scroll Tour
          </button>
          <button
            id="btn-explore"
            type="button"
            onClick={() => handleSetMode('explore')}
            className={mode === 'explore' ? modeBtnActive : modeBtnIdle}
          >
            Free Explore 3D
          </button>
          <button
            id="btn-pov"
            type="button"
            onClick={() => handleEnterPov(povRide)}
            className={mode === 'pov' ? modeBtnActive : modeBtnIdle}
          >
            Ride POV
          </button>
          {mode === 'pov' && (
            <button
              id="btn-exit-pov"
              type="button"
              onClick={() => handleSetMode('explore')}
              className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-red-900/90 hover:bg-red-800 text-amber-50 border border-gold/50 transition cursor-pointer"
            >
              Exit POV
            </button>
          )}
        </nav>

        {/* Utility Toggles & Park Guide Trigger */}
        <div className="pointer-events-auto flex items-center gap-1.5 order-2 xl:order-3 flex-wrap justify-end">
          <button
            id="btn-pins"
            type="button"
            onClick={handleTogglePins}
            className="glass rounded-full px-2.5 py-1.5 text-[10px] sm:text-[11px] font-semibold text-gold-bright hover:bg-maroon/80 transition cursor-pointer"
          >
            Pins: {pinsOn ? 'On' : 'Off'}
          </button>
          <button
            id="btn-orbit"
            type="button"
            onClick={handleToggleOrbit}
            className={`glass rounded-full px-2.5 py-1.5 text-[10px] sm:text-[11px] font-semibold hover:text-gold-bright transition cursor-pointer ${
              orbit ? 'text-gold-bright' : 'text-amber-100/85'
            }`}
          >
            Auto-Orbit: {orbit ? 'On' : 'Off'}
          </button>
          <button
            id="btn-quality"
            type="button"
            onClick={handleToggleQuality}
            className="glass rounded-full px-2.5 py-1.5 text-[10px] sm:text-[11px] font-semibold text-amber-100 hover:text-gold-bright transition cursor-pointer"
          >
            Quality: {eco ? 'Eco' : 'High'}
          </button>
          <button
            id="btn-audio"
            type="button"
            title="Toggle localized ambient park soundscape"
            onClick={handleToggleAudio}
            className={`glass rounded-full px-2.5 py-1.5 text-[10px] sm:text-[11px] font-semibold transition flex items-center gap-1.5 cursor-pointer ${
              audioOn
                ? 'text-gold-bright border border-gold/55 shadow-[0_0_12px_rgba(212,175,55,0.3)]'
                : 'text-amber-100/85 hover:text-gold-bright'
            }`}
          >
            <svg
              className="w-3.5 h-3.5 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M11 5L6 9H3v6h3l5 4V5z"
              />
              {audioOn ? (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15.54 8.46a5 5 0 010 7.07M18.36 5.64a9 9 0 010 12.73"
                />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" d="M22 9l-6 6M16 9l6 6" />
              )}
            </svg>
            <span>Sound: {audioOn ? 'On' : 'Off'}</span>
          </button>
          <button
            id="btn-weather"
            type="button"
            title="Cycle park weather & GPU wind state (Calm / Breezy / Storm)"
            onClick={handleCycleWeather}
            className={`glass rounded-full px-2.5 py-1.5 text-[10px] sm:text-[11px] font-semibold transition flex items-center gap-1.5 cursor-pointer ${
              weather === 'storm'
                ? 'text-sky-200 border border-sky-400/60 shadow-[0_0_12px_rgba(56,189,248,0.35)]'
                : weather === 'breezy'
                ? 'text-gold-bright border border-gold/55 shadow-[0_0_12px_rgba(212,175,55,0.28)]'
                : 'text-amber-100/85 hover:text-gold-bright'
            }`}
          >
            <svg
              className="w-3.5 h-3.5 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              {weather === 'storm' ? (
                <>
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6.5 14a4 4 0 01-.4-7.98A5.5 5.5 0 0117 7.5a3.5 3.5 0 01.5 6.96"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9 16l-1.2 3M13 16l-1.2 3M17 16l-1.2 3"
                  />
                </>
              ) : weather === 'breezy' ? (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 8h11a2.5 2.5 0 10-2.4-3.2M3 12h15a2.5 2.5 0 11-2.4 3.2M3 16h8"
                />
              ) : (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21 12.8A8.5 8.5 0 1111.2 3a6.5 6.5 0 009.8 9.8z"
                />
              )}
            </svg>
            <span>Weather: {WEATHER_LABEL[weather]}</span>
          </button>
          <span
            id="fps-badge"
            ref={fpsBadgeRef}
            className="hidden sm:inline-flex glass rounded-full px-2.5 py-1.5 text-[10px] font-semibold text-emerald-300 tabular-nums"
          >
            60 FPS
          </span>
          <button
            id="btn-tickets"
            type="button"
            title="Takilya ng San Pedro — Buy Admission Pass"
            onClick={handleOpenTicketBooth}
            className={`rounded-full px-3 py-1.5 text-[10px] sm:text-[11px] font-bold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activePass
                ? 'bg-emerald-950/95 text-emerald-200 border border-emerald-400/60 hover:bg-emerald-900'
                : 'bg-maroon/95 text-gold-bright border border-gold/65 hover:bg-maroon-light'
            }`}
          >
            <svg
              className="w-3.5 h-3.5 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
            >
              {activePass ? (
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              ) : (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 8a2 2 0 012-2h14a2 2 0 012 2v2a2 2 0 100 4v2a2 2 0 01-2 2H5a2 2 0 01-2-2v-2a2 2 0 100-4V8z"
                />
              )}
            </svg>
            <span>{activePass ? 'Pass Active' : 'Tickets'}</span>
          </button>
          <button
            id="btn-guide"
            type="button"
            title="Park Guide & Interactive Map (M)"
            onClick={() => handleOpenGuide('map')}
            className="rounded-full px-3 py-1.5 text-[10px] sm:text-[11px] font-bold bg-gradient-to-r from-gold-bright via-gold to-[#B98D26] text-maroon-deep border border-gold-pale/80 shadow-[0_0_14px_rgba(212,175,55,0.45)] hover:brightness-110 active:scale-95 transition flex items-center gap-1.5 cursor-pointer"
          >
            <svg
              className="w-3.5 h-3.5 shrink-0"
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
            <span>Park Guide &amp; Map</span>
            <kbd className="hidden md:inline-block px-1 rounded bg-maroon-deep/20 text-[9px] font-extrabold">
              M
            </kbd>
          </button>
        </div>
      </header>

      {/* Right-Side 9-Stop Vertical Progress Rail (Free Scroll Tour) */}
      <nav
        id="scroll-rail"
        aria-label="Scenic Tour Stops"
        className={`fixed right-2.5 sm:right-4 top-1/2 -translate-y-1/2 z-20 flex flex-col items-end pointer-events-auto ${
          mode !== 'scroll' ? 'hidden' : ''
        }`}
      >
        <div className="relative flex flex-col items-end gap-2 py-2 px-1.5 rounded-2xl glass">
          <div className="absolute right-[13px] top-4 bottom-4 w-0.5 bg-white/15 rounded-full overflow-hidden pointer-events-none">
            <div
              id="rail-fill"
              ref={railFillRef}
              className="w-full bg-gradient-to-b from-gold-bright via-gold to-cyanbio rounded-full"
              style={{ height: '0%' }}
            />
          </div>
          <div id="rail-stops" className="relative z-10 flex flex-col items-end gap-2">
            {TOUR_STOPS.map((s, i) => {
              const active = i === stopIdx;
              return (
                <button
                  key={s.short}
                  type="button"
                  title={s.title}
                  onClick={() => engineRef.current?.setStopIndex(i)}
                  className={`rail-btn group flex items-center gap-2 py-0.5 cursor-pointer ${
                    active ? 'active' : ''
                  }`}
                >
                  <span className="rail-lbl hidden sm:inline-block px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-maroon-deep/90 text-gold-pale border border-gold/35 whitespace-nowrap">
                    {i + 1}. {s.short}
                  </span>
                  <span
                    className={
                      active
                        ? 'pip w-3.5 h-3.5 rounded-full border-2 border-gold-pale bg-gold-bright shadow-[0_0_10px_#FFD275] transition-all'
                        : 'pip w-2.5 h-2.5 rounded-full border border-gold/55 bg-twilight/90 transition-all'
                    }
                  />
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Collapsible Bottom-Left Bilingual Lore / Focus Info Card */}
      <aside
        id="lore-card"
        className={`fixed bottom-3 sm:bottom-4 left-3 sm:left-4 z-20 w-[calc(100%-3.8rem)] sm:w-[25.5rem] max-w-md pointer-events-auto ${
          mode === 'pov' ? 'hidden' : ''
        }`}
      >
        <div className="glass rounded-2xl overflow-hidden">
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  id="card-badge"
                  className="text-[10px] font-bold tracking-[0.16em] text-gold-bright tabular-nums"
                >
                  {loreCard.badge}
                </span>
                <span
                  id="card-tag"
                  className="px-2 py-0.5 rounded-full text-[9px] font-semibold bg-forest/90 text-amber-100 border border-gold/35"
                >
                  {loreCard.tag}
                </span>
              </div>
              <h2
                id="card-title"
                className="font-myth text-sm sm:text-base font-bold gold-text truncate mt-0.5"
              >
                {loreCard.title}
              </h2>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {loreCard.pov && (
                <button
                  id="btn-card-pov"
                  type="button"
                  onClick={() => handleEnterPov(loreCard.pov!)}
                  className="px-2.5 py-1 rounded-xl bg-gradient-to-r from-maroon-light to-maroon border border-gold/60 text-gold-bright text-[10px] font-semibold hover:brightness-110 transition cursor-pointer"
                >
                  Launch Ride POV
                </button>
              )}
              {loreCard.title.includes('Dap-ay Feast Hall') && (
                <button
                  id="btn-card-feast-menu"
                  type="button"
                  onClick={handleOpenFeastMenu}
                  className="px-2.5 py-1 rounded-xl bg-gradient-to-r from-gold-bright to-gold text-maroon-deep text-[10px] font-bold hover:brightness-110 transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Feast Menu
                </button>
              )}
              {(loreCard.title.includes('Takilya') || loreCard.title.includes('Tarangkahan')) && (
                <button
                  id="btn-card-tickets"
                  type="button"
                  onClick={handleOpenTicketBooth}
                  className="px-2.5 py-1 rounded-xl bg-gradient-to-r from-gold-bright to-gold text-maroon-deep text-[10px] font-bold hover:brightness-110 transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {activePass ? 'View Pass' : 'Buy Tickets'}
                </button>
              )}
              <button
                id="btn-toggle-lore"
                type="button"
                aria-label="Collapse lore card"
                onClick={() => setLoreClosed((c) => !c)}
                className="w-8 h-8 rounded-xl bg-white/5 hover:bg-maroon/80 border border-gold/30 flex items-center justify-center text-gold-bright transition cursor-pointer"
              >
                <svg
                  id="lore-chev"
                  className="w-4 h-4 transition-transform duration-200"
                  style={{ transform: loreClosed ? 'rotate(180deg)' : 'rotate(0deg)' }}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            </div>
          </div>

          {!loreClosed && (
            <div id="lore-body" className="px-3.5 pb-3 pt-1 border-t border-gold/15 space-y-1.5">
              <p id="card-tl" className="text-[11px] sm:text-xs text-amber-50/95 leading-snug">
                {loreCard.tl}
              </p>
              <p id="card-en" className="text-[10px] sm:text-[11px] text-amber-100/70 italic leading-snug">
                {loreCard.en}
              </p>
              {loreCard.nav && (
                <div
                  id="card-nav"
                  className="pt-1 flex items-center justify-between text-[10px] text-gold/85"
                >
                  <span>Scroll · Swipe · Arrow Keys</span>
                  <div className="flex items-center gap-1">
                    <button
                      id="btn-prev"
                      type="button"
                      onClick={() => engineRef.current?.setStopIndex(Math.max(0, stopIdx - 1))}
                      className="px-2 py-0.5 rounded-lg bg-white/5 hover:bg-maroon/80 border border-gold/30 text-amber-100 transition cursor-pointer"
                    >
                      Prev
                    </button>
                    <button
                      id="btn-next"
                      type="button"
                      onClick={() =>
                        engineRef.current?.setStopIndex(
                          Math.min(TOUR_STOPS.length - 1, stopIdx + 1)
                        )
                      }
                      className="px-2 py-0.5 rounded-lg bg-white/5 hover:bg-maroon/80 border border-gold/30 text-amber-100 transition cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Ride POV Selector Bar & Live Telemetry */}
      <div
        id="pov-dock"
        className={`fixed bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-30 w-[94%] max-w-2xl pointer-events-auto flex flex-col items-center gap-2 ${
          mode !== 'pov' ? 'hidden' : ''
        }`}
      >
        <div className="glass rounded-full px-4 py-1.5 flex items-center gap-2.5 text-[11px] sm:text-xs max-w-full overflow-hidden">
          <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse shrink-0" />
          <span id="pov-name" className="font-myth font-bold gold-text truncate">
            {activePovRide.name}
          </span>
          <span className="text-gold/40 shrink-0">|</span>
          <span
            id="pov-tel"
            ref={povTelRef}
            className="font-mono text-[10px] sm:text-[11px] text-cyanbio tabular-nums whitespace-nowrap"
          >
            ALT 12m · 64 km/h
          </span>
        </div>

        <div
          id="pov-bar"
          className="glass rounded-2xl sm:rounded-full p-1 flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full"
        >
          {ATTRACTIONS.map((a) => {
            const act = a.id === povRide;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => handleEnterPov(a.id)}
                className={
                  act
                    ? 'pov-sel px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap transition flex items-center gap-1.5 bg-gradient-to-r from-maroon-light to-maroon text-gold-bright border border-gold/65 shadow cursor-pointer'
                    : 'pov-sel px-3 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap transition flex items-center gap-1.5 text-amber-100/80 hover:text-gold-bright cursor-pointer'
                }
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: a.color }}
                />
                <span>{a.short}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Non-blocking WebGL Error Notice */}
      {errorMsg && (
        <div
          id="err-box"
          className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-twilight/95"
        >
          <div className="glass rounded-2xl p-6 max-w-md text-center space-y-3">
            <h2 className="font-myth text-lg text-gold-bright font-bold">3D Viewport Notice</h2>
            <p id="err-msg" className="text-xs sm:text-sm text-amber-100/85">
              {errorMsg}
            </p>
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
        activeTab={activeTab}
        selectedMapId={selectedMapId}
        nearestMapId={nearestMapId}
        onClose={handleCloseGuide}
        onTabChange={setActiveTab}
        onSelectMapNode={setSelectedMapId}
        onFlyToNode={handleFlyToNode}
        onEnterPov={handleEnterPov}
        onOpenFeastMenu={handleOpenFeastMenu}
        onOpenTicketBooth={handleOpenTicketBooth}
      />

      {/* Interactive Dap-ay Feast Hall Filipino Menu Card Modal */}
      <FeastMenuModal
        open={feastMenuOpen}
        onClose={handleCloseFeastMenu}
        onFocusViewpoint={handleFocusFeastViewpoint}
      />

      {/* Interactive Takilya ng San Pedro Ticket Counter Modal */}
      <TicketBoothModal
        open={ticketBoothOpen}
        activePass={activePass}
        onClose={handleCloseTicketBooth}
        onIssuePass={handleIssuePass}
        onEnterPark={handleEnterParkGate}
        onInspectBooth={handleInspectTicketBooth}
      />
    </>
  );
}
