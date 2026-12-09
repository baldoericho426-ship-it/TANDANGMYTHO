import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { BottomCommandDock } from './components/BottomCommandDock';
import { ParkLoadingOverlay } from './components/ParkLoadingOverlay';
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
import { ParkAmbientAudio } from './scene/ParkAmbientAudio';
import type { NearbyInteractable, PlayerHudSnapshot } from './scene/PlayerController';
import type { TandangMythosEngine } from './scene/TandangMythosEngine';
import type { WeatherState } from './scene/WindWeatherSystem';
import {
  type BuildStageProgress,
  getInitialStartupProfile,
  type StartupProfile,
} from './utils/startupState';
import {
  type ControlDrawerTab,
  type LightingMood,
  loadSavedViewpoints,
  persistSavedViewpoints,
  type RenderMetricsSnapshot,
  type RenderQualityPreset,
  type SavedViewpoint,
} from './utils/uiState';

const FeastMenuModal = lazy(() =>
  import('./components/FeastMenuModal').then((m) => ({ default: m.FeastMenuModal }))
);
const ParkGuideModal = lazy(() =>
  import('./components/ParkGuideModal').then((m) => ({ default: m.ParkGuideModal }))
);
const QuickSearchPalette = lazy(() =>
  import('./components/QuickSearchPalette').then((m) => ({ default: m.QuickSearchPalette }))
);
const QuickSettingsDrawer = lazy(() =>
  import('./components/QuickSettingsDrawer').then((m) => ({ default: m.QuickSettingsDrawer }))
);
const TicketBoothModal = lazy(() =>
  import('./components/TicketBoothModal').then((m) => ({ default: m.TicketBoothModal }))
);
const HybridBakedTourOverlay = lazy(() =>
  import('./components/HybridBakedTourOverlay').then((m) => ({ default: m.HybridBakedTourOverlay }))
);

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
  const [contextLost, setContextLost] = useState(false);
  const [startupProfile, setStartupProfile] = useState<StartupProfile>(() =>
    getInitialStartupProfile()
  );
  const [bootAttempt, setBootAttempt] = useState(0);
  const [showLiteShortcut, setShowLiteShortcut] = useState(false);
  const [autoFallbackReason, setAutoFallbackReason] = useState<string | null>(null);
  const [fallbackBannerDismissed, setFallbackBannerDismissed] = useState(false);
  const autoFallbackTriggeredRef = useRef(false);
  const [buildProgress, setBuildProgress] = useState<BuildStageProgress>(() => {
    const initialProfile = getInitialStartupProfile();
    return {
      step: 1,
      total: 8,
      percent: 10,
      milestone: 'engine',
      label: 'Loading 3D park engine',
      detail:
        initialProfile === 'lite'
          ? 'Preparing Lighter Startup modules for smoother WebGL launch'
          : 'Streaming Three.js renderer and San Pedro scene builders',
      profile: initialProfile,
    };
  });

  const [mode, setMode] = useState<NavMode>('scroll');
  const [povRide, setPovRide] = useState<RideId>('bakunawa');
  const [stopIdx, setStopIdx] = useState(0);
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [loreCard, setLoreCard] = useState<LoreCardState>(() => stopToLoreCard(0));
  const [loreExpanded, setLoreExpanded] = useState(false);

  // Scene & Graphics state
  const [lightingMood, setLightingMood] = useState<LightingMood>('twilight');
  const [weather, setWeather] = useState<WeatherState>('calm');
  const [audioOn, setAudioOn] = useState(false);
  const audioRef = useRef<ParkAmbientAudio | null>(null);
  const audioOnRef = useRef(false);
  const hasAutoStartedAudioRef = useRef(false);
  const [qualityPreset, setQualityPreset] = useState<RenderQualityPreset>(() =>
    getInitialStartupProfile() === 'lite' ? 'eco' : 'high'
  );
  const [smart4kBoost, setSmart4kBoost] = useState(true);
  const [renderMetrics, setRenderMetrics] = useState<RenderMetricsSnapshot | null>(null);
  const [shadowsEnabled, setShadowsEnabled] = useState(() => getInitialStartupProfile() !== 'lite');
  const [crowdVisible, setCrowdVisible] = useState(true);
  const [glowsVisible, setGlowsVisible] = useState(true);

  // Camera & Viewpoints state
  const [cameraFov, setCameraFov] = useState(46);
  const [cameraSpeed, setCameraSpeed] = useState(1.0);
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [savedViewpoints, setSavedViewpoints] = useState<SavedViewpoint[]>(() =>
    loadSavedViewpoints()
  );

  // HUD Visibility state
  const [pinsOn, setPinsOn] = useState(true);
  const [vignetteOn, setVignetteOn] = useState(true);
  const [showFps, setShowFps] = useState(false);
  const [showWalkHints, setShowWalkHints] = useState(true);
  const [zenMode, setZenMode] = useState(false);

  // Drawers, Palettes & Modals
  const [controlsOpen, setControlsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportingGlb, setExportingGlb] = useState(false);
  const [bakedTourOpen, setBakedTourOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const p = new URLSearchParams(window.location.search);
    return p.get('baked') === '1' || p.get('tour') === 'baked';
  });
  // Defer booting the full procedural park if launched directly into ?baked=1
  const [liveParkBooted, setLiveParkBooted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const p = new URLSearchParams(window.location.search);
    return !(p.get('baked') === '1' || p.get('tour') === 'baked');
  });
  const [controlsTab, setControlsTab] = useState<ControlDrawerTab>('scene');
  const [searchOpen, setSearchOpen] = useState(false);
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
    rideState: null,
  });

  const anyModalOpen = guideOpen || feastOpen || ticketOpen || searchOpen || bakedTourOpen;

  const closeAllOverlays = useCallback(() => {
    setGuideOpen(false);
    setFeastOpen(false);
    setTicketOpen(false);
    setSearchOpen(false);
    setControlsOpen(false);
    setExportOpen(false);
  }, []);

  const handleFlyToNode = useCallback(
    (node: MapNode) => {
      closeAllOverlays();
      setMode('explore');
      setAutoOrbit(false);
      setFocusedNodeId(node.id);
      setSelectedMapId(node.id);
      setLoreCard(nodeToLoreCard(node));
      setLoreExpanded(true);
      engineRef.current?.flyToNode(node);
      if (node.id === 'sari') {
        engineRef.current?.triggerMascotGreet();
      }
    },
    [closeAllOverlays]
  );

  const handleEnterPov = useCallback(
    (rideId: RideId) => {
      closeAllOverlays();
      setMode('pov');
      setPovRide(rideId);
      setAutoOrbit(false);
      engineRef.current?.setPovRide(rideId);
    },
    [closeAllOverlays]
  );

  const handleSetMode = useCallback(
    (nextMode: NavMode) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setControlsOpen(false);
      setSearchOpen(false);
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
      if (target.kind === 'scangate') {
        engineRef.current?.triggerTurnstileLane(target.laneIndex ?? 1);
      } else if (target.kind === 'ride' && target.rideId) {
        handleEnterPov(target.rideId);
      } else if (target.kind === 'ticket') {
        closeAllOverlays();
        setTicketOpen(true);
      } else if (target.kind === 'feast') {
        closeAllOverlays();
        setFeastOpen(true);
      } else if (target.kind === 'mascot') {
        engineRef.current?.triggerMascotGreet();
        const sariNode = ALL_NODES.find((n) => n.id === 'sari');
        if (sariNode) {
          setSelectedMapId(sariNode.id);
          setFocusedNodeId(sariNode.id);
          setLoreCard(nodeToLoreCard(sariNode));
          setLoreExpanded(true);
        }
      }
    },
    [closeAllOverlays, handleEnterPov]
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

  const handleSelectQualityPreset = useCallback((nextPreset: RenderQualityPreset) => {
    setQualityPreset(nextPreset);
    if (nextPreset === 'ultra') {
      setShadowsEnabled(true);
      setFallbackBannerDismissed(true);
    } else if (nextPreset === 'high') {
      setFallbackBannerDismissed(true);
    }
    engineRef.current?.setQualityPreset(nextPreset, true);
  }, []);

  const handleToggleSmart4kBoost = useCallback(() => {
    setSmart4kBoost((prev) => {
      const next = !prev;
      engineRef.current?.setSmart4kBoost(next);
      return next;
    });
  }, []);

  const handleToggleShadows = useCallback(() => {
    setShadowsEnabled((prev) => {
      const next = !prev;
      engineRef.current?.setShadowsEnabled(next);
      return next;
    });
  }, []);

  const handleToggleCrowd = useCallback(() => {
    setCrowdVisible((prev) => {
      const next = !prev;
      engineRef.current?.setCrowdVisible(next);
      return next;
    });
  }, []);

  const handleToggleGlows = useCallback(() => {
    setGlowsVisible((prev) => {
      const next = !prev;
      engineRef.current?.setAmbientGlowsVisible(next);
      return next;
    });
  }, []);

  const handleToggleAudio = useCallback(() => {
    hasAutoStartedAudioRef.current = true;
    setAudioOn((prev) => {
      const next = !prev;
      audioOnRef.current = next;
      audioRef.current?.setEnabled(next);
      return next;
    });
  }, []);

  // Preload hidden YouTube IFrame audio players & start both tracks on the user's first click anywhere in the park
  useEffect(() => {
    const audio = new ParkAmbientAudio();
    audioRef.current = audio;
    audio.preload();

    const onFirstParkInteraction = (ev: Event) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest('[data-audio-toggle="true"]')) {
        return;
      }
      if (!hasAutoStartedAudioRef.current) {
        hasAutoStartedAudioRef.current = true;
        audioOnRef.current = true;
        setAudioOn(true);
        audio.setEnabled(true);
      } else if (audioOnRef.current) {
        audio.ensurePlayingFromGesture();
      }
    };

    window.addEventListener('click', onFirstParkInteraction, { capture: true });
    window.addEventListener('touchend', onFirstParkInteraction, { capture: true });
    return () => {
      window.removeEventListener('click', onFirstParkInteraction, { capture: true });
      window.removeEventListener('touchend', onFirstParkInteraction, { capture: true });
      audio.dispose();
      if (audioRef.current === audio) {
        audioRef.current = null;
      }
    };
  }, []);

  const handleSelectWeather = useCallback((nextWeather: WeatherState) => {
    setWeather(nextWeather);
    engineRef.current?.setWeather(nextWeather);
  }, []);

  const handleSelectLightingMood = useCallback((nextMood: LightingMood) => {
    setLightingMood(nextMood);
    engineRef.current?.setLightingMood(nextMood);
  }, []);

  const handleChangeCameraFov = useCallback((fov: number) => {
    const clamped = Math.min(76, Math.max(36, Math.round(fov)));
    setCameraFov(clamped);
    engineRef.current?.setCameraFov(clamped);
  }, []);

  const handleChangeCameraSpeed = useCallback((speed: number) => {
    const clamped = Math.round(Math.min(2.0, Math.max(0.5, speed)) * 10) / 10;
    setCameraSpeed(clamped);
    engineRef.current?.setCameraSpeed(clamped);
  }, []);

  const handleSaveCurrentView = useCallback((name: string) => {
    const snap = engineRef.current?.getCameraSnapshot();
    if (!snap) return;
    const entry: SavedViewpoint = {
      id: `vp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      pos: snap.pos,
      tgt: snap.tgt,
      createdAt: Date.now(),
    };
    setSavedViewpoints((prev) => {
      const next = [entry, ...prev].slice(0, 12);
      persistSavedViewpoints(next);
      return next;
    });
  }, []);

  const handleJumpToViewpoint = useCallback(
    (vp: SavedViewpoint) => {
      closeAllOverlays();
      setMode('explore');
      setAutoOrbit(false);
      setFocusedNodeId(null);
      engineRef.current?.flyToView(vp.pos, vp.tgt);
    },
    [closeAllOverlays]
  );

  const handleDeleteViewpoint = useCallback((id: string) => {
    setSavedViewpoints((prev) => {
      const next = prev.filter((vp) => vp.id !== id);
      persistSavedViewpoints(next);
      return next;
    });
  }, []);

  const handleToggleZenMode = useCallback(() => {
    setControlsOpen(false);
    setSearchOpen(false);
    setZenMode((prev) => !prev);
  }, []);

  const handleOpenGuide = useCallback(
    (tab: GuideTab = 'map') => {
      closeAllOverlays();
      setGuideTab(tab);
      setGuideOpen(true);
    },
    [closeAllOverlays]
  );

  const handleOpenFeastMenu = useCallback(() => {
    closeAllOverlays();
    setFeastOpen(true);
  }, [closeAllOverlays]);

  const handleOpenTicketBooth = useCallback(() => {
    closeAllOverlays();
    setTicketOpen(true);
  }, [closeAllOverlays]);

  const handleFocusFeastViewpoint = useCallback(
    (vp: FeastViewpoint) => {
      closeAllOverlays();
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
    },
    [closeAllOverlays]
  );

  const handleIssuePass = useCallback((pass: IssuedParkPass) => {
    setActivePass(pass);
    engineRef.current?.triggerPlayerGatePass(false);
  }, []);

  const handleEnterParkThroughGate = useCallback(() => {
    closeAllOverlays();
    setMode('explore');
    setAutoOrbit(false);
    setFocusedNodeId('arch');
    const archNode = ALL_NODES.find((n) => n.id === 'arch');
    if (archNode) {
      setLoreCard(nodeToLoreCard(archNode));
    }
    engineRef.current?.triggerPlayerGatePass(true);
  }, [closeAllOverlays]);

  const handleInspectTicketBooth = useCallback(() => {
    const takilya = ALL_NODES.find((n) => n.id === 'takilya');
    if (takilya) {
      handleFlyToNode(takilya);
    }
  }, [handleFlyToNode]);

  const handleJoystickChange = useCallback((x: number, y: number, sprint: boolean) => {
    engineRef.current?.setPlayerTouchInput(x, y, sprint);
  }, []);

  const handleRetryStartup = useCallback((nextProfile: StartupProfile) => {
    if (nextProfile === 'standard') {
      autoFallbackTriggeredRef.current = false;
      setAutoFallbackReason(null);
      setQualityPreset('high');
      setSmart4kBoost(true);
      setShadowsEnabled(true);
    } else {
      autoFallbackTriggeredRef.current = true;
      setQualityPreset('eco');
      setShadowsEnabled(false);
    }
    setFallbackBannerDismissed(false);
    setErrorMsg(null);
    setContextLost(false);
    setReady(false);
    setShowLiteShortcut(false);
    setStartupProfile(nextProfile);
    setBootAttempt((prev) => prev + 1);
  }, []);

  // Mount & asynchronously build Three.js Engine (code-split chunk + auto-fallback to Lighter Startup)
  useEffect(() => {
    if (!liveParkBooted) return;
    const viewport = viewportRef.current;
    const pinsLayer = pinsLayerRef.current;
    if (!viewport || !pinsLayer) return;

    let cancelled = false;
    let activeEngine: TandangMythosEngine | null = null;

    setReady(false);
    setErrorMsg(null);
    setContextLost(false);
    setShowLiteShortcut(false);
    setBuildProgress({
      step: 1,
      total: 8,
      percent: 10,
      milestone: 'engine',
      label: 'Loading 3D park engine',
      detail:
        startupProfile === 'lite'
          ? 'Preparing Lighter Startup modules for smoother WebGL launch'
          : 'Streaming Three.js renderer and San Pedro scene builders',
      profile: startupProfile,
    });

    const liteHintTimer = window.setTimeout(() => {
      if (!cancelled) {
        setShowLiteShortcut(true);
      }
    }, 2200);

    const stallWatchdog = window.setTimeout(() => {
      if (cancelled) return;
      if (startupProfile === 'standard' && !autoFallbackTriggeredRef.current) {
        autoFallbackTriggeredRef.current = true;
        setAutoFallbackReason(
          'Standard WebGL startup took too long — automatically switched to Lighter Startup.'
        );
        setQualityPreset('eco');
        setShadowsEnabled(false);
        setStartupProfile('lite');
        setBootAttempt((prev) => prev + 1);
      }
    }, 18000);

    const triggerAutoFallbackOrError = (reason: string) => {
      if (cancelled) return;
      window.clearTimeout(liteHintTimer);
      window.clearTimeout(stallWatchdog);

      if (startupProfile === 'standard' && !autoFallbackTriggeredRef.current) {
        autoFallbackTriggeredRef.current = true;
        setAutoFallbackReason(
          'Your browser or GPU struggled with Standard WebGL — automatically switched to Lighter Startup.'
        );
        setQualityPreset('eco');
        setShadowsEnabled(false);
        setStartupProfile('lite');
        setBootAttempt((prev) => prev + 1);
        return;
      }

      setErrorMsg(reason);
    };

    const params = new URLSearchParams(window.location.search);
    const initialModeParam = params.get('mode') === 'walk' ? 'walk' : undefined;
    const initialMoodParam = params.get('mood');
    const validMood: LightingMood | undefined =
      initialMoodParam === 'golden' ||
      initialMoodParam === 'starlight' ||
      initialMoodParam === 'twilight'
        ? initialMoodParam
        : undefined;

    if (initialModeParam === 'walk') {
      setMode('walk');
    }
    if (validMood) {
      setLightingMood(validMood);
    }

    import('./scene/TandangMythosEngine')
      .then(({ TandangMythosEngine }) => {
        if (cancelled) return;

        const engine = new TandangMythosEngine(
          {
            viewport,
            pinsLayer,
            railFill: railFillRef.current,
            povTel: povTelRef.current,
            fpsBadge: fpsBadgeRef.current,
          },
          {
            onProgress: (progress) => {
              if (!cancelled) {
                setBuildProgress(progress);
              }
            },
            onFallback: (reason, resolvedProfile) => {
              if (cancelled) return;
              setAutoFallbackReason(reason);
              if (resolvedProfile === 'lite') {
                setQualityPreset('eco');
                setShadowsEnabled(false);
              }
            },
            onAdaptiveEco: (reason) => {
              if (cancelled) return;
              setQualityPreset('eco');
              setShadowsEnabled(false);
              setAutoFallbackReason(reason);
              setFallbackBannerDismissed(false);
            },
            onRenderMetrics: (metrics) => {
              if (!cancelled) {
                setRenderMetrics((prev) => {
                  if (
                    prev &&
                    prev.width === metrics.width &&
                    prev.height === metrics.height &&
                    prev.pixelRatio === metrics.pixelRatio &&
                    prev.tierLabel === metrics.tierLabel &&
                    prev.shadowSize === metrics.shadowSize &&
                    prev.shadowsActive === metrics.shadowsActive &&
                    prev.maxAnisotropy === metrics.maxAnisotropy &&
                    prev.preset === metrics.preset &&
                    prev.smart4k === metrics.smart4k &&
                    prev.isMotionScaled === metrics.isMotionScaled &&
                    prev.isSoftwareGl === metrics.isSoftwareGl
                  ) {
                    return prev;
                  }
                  return metrics;
                });
              }
            },
            onReady: () => {
              if (cancelled) return;
              window.clearTimeout(liteHintTimer);
              window.clearTimeout(stallWatchdog);
              setErrorMsg(null);
              setContextLost(false);
              setReady(true);
            },
            onError: (msg) => {
              triggerAutoFallbackOrError(msg);
            },
            onContextLost: (duringStartup) => {
              if (cancelled) return;
              if (duringStartup && startupProfile === 'standard' && !autoFallbackTriggeredRef.current) {
                triggerAutoFallbackOrError('WebGL context lost during startup.');
                return;
              }
              setContextLost(true);
              setErrorMsg(
                'WebGL graphics context was interrupted by the browser or GPU. Retry in Lighter Startup mode to recover.'
              );
            },
            onContextRestored: () => {
              if (cancelled) return;
              setContextLost(false);
              setErrorMsg(null);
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
              if (node.id === 'sari') {
                engineRef.current?.triggerMascotGreet();
              }
            },
            onTicketBoothClick: () => {
              setGuideOpen(false);
              setFeastOpen(false);
              setControlsOpen(false);
              setSearchOpen(false);
              setTicketOpen(true);
            },
            onMascotClick: () => {
              const sariNode = ALL_NODES.find((n) => n.id === 'sari');
              if (sariNode) {
                setSelectedMapId(sariNode.id);
                setFocusedNodeId(sariNode.id);
                setLoreCard(nodeToLoreCard(sariNode));
                setLoreExpanded(true);
              }
            },
            onPlayerHud: (hud) => {
              setPlayerHud((prev) => {
                if (
                  prev.zone === hud.zone &&
                  prev.headingLabel === hud.headingLabel &&
                  prev.headingDeg === hud.headingDeg &&
                  prev.stamina === hud.stamina &&
                  prev.isSprinting === hud.isSprinting &&
                  prev.cameraMode === hud.cameraMode &&
                  prev.pointerLocked === hud.pointerLocked &&
                  prev.nearby?.id === hud.nearby?.id &&
                  prev.nearby?.actionLabel === hud.nearby?.actionLabel &&
                  prev.rideState?.activity === hud.rideState?.activity &&
                  prev.rideState?.rideId === hud.rideState?.rideId &&
                  prev.rideState?.positionInLine === hud.rideState?.positionInLine &&
                  prev.rideState?.ridePhase === hud.rideState?.ridePhase &&
                  prev.rideState?.boardingStageLabel === hud.rideState?.boardingStageLabel &&
                  prev.rideState?.estWaitSec === hud.rideState?.estWaitSec &&
                  prev.rideState?.boardingProgress === hud.rideState?.boardingProgress &&
                  prev.rideState?.tripProgress === hud.rideState?.tripProgress
                ) {
                  return prev;
                }
                return hud;
              });
            },
            onPlayerInteract: (target) => {
              playerInteractRef.current(target);
            },
            onSpatialAudioSample: (sample, nowMs) => {
              audioRef.current?.updateFromCamera(sample, nowMs);
            },
          },
          {
            startupProfile,
            initialMode: initialModeParam,
            initialMood: validMood,
          }
        );

        activeEngine = engine;
        engineRef.current = engine;
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        triggerAutoFallbackOrError(
          `Could not load the 3D park module (${msg || 'network or script error'}).`
        );
      });

    return () => {
      cancelled = true;
      window.clearTimeout(liteHintTimer);
      window.clearTimeout(stallWatchdog);
      if (activeEngine) {
        activeEngine.dispose();
      }
      if (engineRef.current === activeEngine) {
        engineRef.current = null;
      }
    };
  }, [liveParkBooted, startupProfile, bootAttempt]);

  // Pause WebGL scroll/pointer controls while any overlay is open
  useEffect(() => {
    engineRef.current?.setGuideOpen(anyModalOpen || controlsOpen);
  }, [anyModalOpen, controlsOpen]);

  // Suspend procedural render loop completely while 60 FPS Hybrid Baked Tour is active
  useEffect(() => {
    engineRef.current?.setSuspended(bakedTourOpen);
  }, [bakedTourOpen, ready]);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isTyping =
        e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setGuideOpen(false);
        setFeastOpen(false);
        setTicketOpen(false);
        setControlsOpen(false);
        setZenMode(false);
        setSearchOpen((prev) => !prev);
        return;
      }

      if (isTyping) return;

      if (e.key === '/' && !anyModalOpen) {
        e.preventDefault();
        setControlsOpen(false);
        setZenMode(false);
        setSearchOpen(true);
        return;
      }

      if (e.key === '?' && !anyModalOpen) {
        e.preventDefault();
        setZenMode(false);
        setControlsTab('shortcuts');
        setControlsOpen((prev) => (controlsTab === 'shortcuts' ? !prev : true));
        return;
      }

      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        setFeastOpen(false);
        setTicketOpen(false);
        setControlsOpen(false);
        setSearchOpen(false);
        setZenMode(false);
        setGuideOpen((prev) => !prev);
        return;
      }

      if ((e.key === 'h' || e.key === 'H') && !anyModalOpen) {
        e.preventDefault();
        setControlsOpen(false);
        setZenMode((prev) => !prev);
        return;
      }

      if (e.key === 'Escape') {
        if (searchOpen) {
          setSearchOpen(false);
          return;
        }
        if (controlsOpen) {
          setControlsOpen(false);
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

      if (anyModalOpen || controlsOpen || mode !== 'scroll') return;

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
    controlsOpen,
    controlsTab,
    feastOpen,
    guideOpen,
    handleSelectStop,
    handleSetMode,
    mode,
    searchOpen,
    stopIdx,
    ticketOpen,
    zenMode,
  ]);

  const isTakilyaFocused =
    focusedNodeId === 'takilya' || (mode === 'scroll' && TOUR_STOPS[stopIdx]?.short === 'Takilya');
  const isPlazaFocused =
    focusedNodeId === 'plaza' || (mode === 'scroll' && TOUR_STOPS[stopIdx]?.short === 'Plaza');

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0E1122] text-[#FAF3E3]">
      {/* Instant Themed Loading Curtain with Live Stage Progress & WebGL Recovery */}
      <ParkLoadingOverlay
        ready={ready}
        progress={buildProgress}
        showLiteShortcut={showLiteShortcut}
        autoFallbackReason={autoFallbackReason}
        errorMsg={errorMsg}
        contextLost={contextLost}
        onRetry={handleRetryStartup}
        onSwitchToLiteNow={() => handleRetryStartup('lite')}
      />

      {/* Quiet Dismissible Auto-Fallback Notice after Lighter Startup succeeds */}
      {ready && autoFallbackReason && !fallbackBannerDismissed && !errorMsg && !contextLost && !zenMode && (
        <div className="fixed top-[60px] left-1/2 z-35 -translate-x-1/2 max-w-[92vw] pointer-events-auto">
          <div className="hud-surface flex items-center gap-3 rounded-xl px-3.5 py-2 text-xs text-[#FAF3E3]">
            <span className="truncate text-[#F2D28B]">{autoFallbackReason}</span>
            <button
              type="button"
              onClick={() => handleRetryStartup('standard')}
              className="shrink-0 cursor-pointer font-medium text-[#FAF3E3] underline decoration-[#D4AF37]/60 underline-offset-2 hover:text-[#F2D28B] whitespace-nowrap"
            >
              Retry Standard
            </button>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={() => setFallbackBannerDismissed(true)}
              className="shrink-0 cursor-pointer px-1 text-[#C6B7A9] hover:text-[#FAF3E3]"
            >
              &times;
            </button>
          </div>
        </div>
      )}

      {/* 3D WebGL Viewport, Optional Subtle Vignette & Projected Pins */}
      <div
        id="viewport"
        ref={viewportRef}
        aria-label="Tandang Mythos: San Pedro Edition 3D Theme Park"
      />
      {vignetteOn && (
        <div
          aria-hidden="true"
          className="cinema-vignette fixed inset-0 z-10 pointer-events-none"
        />
      )}
      <div
        id="pins-layer"
        ref={pinsLayerRef}
        aria-label="Interactive 3D Landmark Pins"
        style={{
          display: pinsOn && !zenMode && mode !== 'pov' && mode !== 'walk' ? 'block' : 'none',
        }}
      />

      {/* Cinema / Zen Mode Restore Button */}
      {zenMode && (
        <button
          type="button"
          onClick={() => setZenMode(false)}
          className="fixed top-3.5 right-3.5 z-40 hud-surface rounded-lg px-3 h-9 text-xs font-medium text-[#FAF3E3] hover:border-[#D4AF37]/65 hover:text-[#F2D28B] transition-colors flex items-center gap-2 cursor-pointer"
        >
          <span>Show HUD</span>
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-[#160D17] border border-[#D4AF37]/25 font-mono text-[10px] text-[#C6B7A9]">
            H
          </kbd>
        </button>
      )}

      {/* Main Spatial HUD Layer */}
      <div
        className={`transition-opacity duration-250 ease-butter ${
          zenMode ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        {/* Minimal 2-Anchor Top Bar */}
        <header className="fixed top-0 left-0 right-0 z-30 pointer-events-none px-3 sm:px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] flex items-center justify-between gap-2">
          {/* Left: Quiet Wordmark Anchor */}
          <button
            type="button"
            onClick={() => handleSelectStop(0)}
            title="Return to Grand Park Overview"
            className="pointer-events-auto hud-surface rounded-xl px-3 h-10 flex items-center gap-2.5 shrink-0 hover:border-[#D4AF37]/60 transition-colors cursor-pointer"
          >
            <svg
              className="w-4 h-4 text-[#D4AF37] shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
            >
              <circle cx="8" cy="12" r="3.2" />
              <path d="M11.2 12H20M17.5 12v2.8M14.8 12v2" strokeLinecap="round" />
            </svg>
            <span className="text-left leading-none">
              <span className="block font-myth text-xs font-semibold text-[#FAF3E3] tracking-[0.12em]">
                TANDANG MYTHOS
              </span>
              <span className="hidden sm:block text-[10px] text-[#C6B7A9] mt-0.5">
                San Pedro, Laguna
              </span>
            </span>
          </button>

          {/* Right: Clean Utility Cluster */}
          <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
            {/* Live FPS Readout (always mounted for engine ref, shown only when enabled in Display settings) */}
            <span
              ref={fpsBadgeRef}
              className={`hud-surface rounded-lg px-2.5 h-10 items-center font-mono text-[11px] text-[#C6B7A9] tabular-nums whitespace-nowrap ${
                showFps ? 'inline-flex' : 'hidden'
              }`}
            >
              60 FPS
            </span>

            {/* 60 FPS Hybrid Cycles-Baked Tour Launcher */}
            <button
              type="button"
              onClick={() => {
                closeAllOverlays();
                setBakedTourOpen(true);
              }}
              aria-label="Open 60 FPS Cycles-Baked Tour"
              title="Open 60 FPS Hybrid Tour (4K Cycles Baked Static + Draco Dynamic)"
              className="hud-surface rounded-xl px-3 h-10 flex items-center gap-2 text-xs font-medium text-[#F2D28B] border-[#D4AF37]/45 hover:border-[#D4AF37] hover:bg-[#4A1426]/55 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              <span className="hidden sm:inline">60 FPS Tour</span>
              <span className="sm:hidden">60 FPS</span>
            </button>

            {/* Download / Export Menu (Snapshot PNG & 3D Scene GLB) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setControlsOpen(false);
                  setExportOpen((prev) => !prev);
                }}
                aria-label="Download or export park"
                aria-expanded={exportOpen}
                title="Download Snapshot (.PNG) or Export 3D Scene (.GLB)"
                className={`hud-surface rounded-xl px-3 h-10 flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  exportOpen
                    ? 'border-[#D4AF37]/65 text-[#F2D28B]'
                    : 'text-[#FAF3E3] hover:border-[#D4AF37]/60 hover:text-[#F2D28B]'
                }`}
              >
                <svg
                  className="w-3.5 h-3.5 text-[#D4AF37] shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3"
                  />
                </svg>
                <span className="hidden sm:inline">{exportingGlb ? 'Exporting…' : 'Export'}</span>
              </button>

              {exportOpen && (
                <div className="absolute right-0 mt-1.5 w-52 hud-surface rounded-xl p-1.5 shadow-2xl border border-[#D4AF37]/30 flex flex-col gap-1 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      engineRef.current?.captureSnapshotPng();
                      setExportOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#FAF3E3] hover:bg-[#D4AF37]/15 hover:text-[#F2D28B] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span>Save Snapshot</span>
                    <span className="font-mono text-[10px] text-[#C6B7A9]">.PNG</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportingGlb}
                    onClick={async () => {
                      if (!engineRef.current || exportingGlb) return;
                      setExportingGlb(true);
                      setExportOpen(false);
                      try {
                        await engineRef.current.exportSceneGlb();
                      } finally {
                        setExportingGlb(false);
                      }
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#FAF3E3] hover:bg-[#D4AF37]/15 hover:text-[#F2D28B] disabled:opacity-50 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span>{exportingGlb ? 'Exporting 3D…' : 'Export 3D Scene'}</span>
                    <span className="font-mono text-[10px] text-[#C6B7A9]">.GLB</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setControlsOpen(false);
                setExportOpen(false);
                setSearchOpen(true);
              }}
              aria-label="Quick search landmarks"
              title="Search & Jump (/)"
              className="hud-surface rounded-xl px-3 h-10 flex items-center gap-2 text-xs font-medium text-[#FAF3E3] hover:border-[#D4AF37]/60 hover:text-[#F2D28B] transition-colors cursor-pointer whitespace-nowrap"
            >
              <svg
                className="w-3.5 h-3.5 text-[#C6B7A9] shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="11" cy="11" r="7" />
                <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
              </svg>
              <span className="hidden md:inline">Search</span>
              <kbd className="hidden lg:inline-block px-1.5 py-0.5 rounded bg-[#160D17] border border-[#D4AF37]/22 font-mono text-[10px] text-[#C6B7A9]">
                /
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => handleOpenGuide('map')}
              title="Park Guide & Interactive Map (M)"
              className="hud-surface rounded-xl px-3 h-10 flex items-center gap-2 text-xs font-medium text-[#FAF3E3] hover:border-[#D4AF37]/60 hover:text-[#F2D28B] transition-colors cursor-pointer whitespace-nowrap"
            >
              <svg
                className="w-3.5 h-3.5 text-[#D4AF37] shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l5.447 2.724A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"
                />
              </svg>
              <span className="sm:hidden">Map</span>
              <span className="hidden sm:inline">Map &amp; Guide</span>
              <kbd className="hidden lg:inline-block px-1.5 py-0.5 rounded bg-[#160D17] border border-[#D4AF37]/22 font-mono text-[10px] text-[#C6B7A9]">
                M
              </kbd>
            </button>

            <button
              type="button"
              data-audio-toggle="true"
              onClick={handleToggleAudio}
              aria-label={audioOn ? 'Mute park audio' : 'Unmute park audio'}
              aria-pressed={audioOn}
              title={audioOn ? 'Mute Park Audio' : 'Unmute Park Audio'}
              className={`hud-surface rounded-xl px-3 h-10 flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                audioOn
                  ? 'border-[#D4AF37]/65 text-[#F2D28B]'
                  : 'text-[#C6B7A9] hover:border-[#D4AF37]/60 hover:text-[#FAF3E3]'
              }`}
            >
              {audioOn ? (
                <svg
                  className="w-3.5 h-3.5 text-[#D4AF37] shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M11 5L6 9H3v6h3l5 4V5z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15.54 8.46a5 5 0 010 7.07M19.07 4.93a10 10 0 010 14.14"
                  />
                </svg>
              ) : (
                <svg
                  className="w-3.5 h-3.5 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M11 5L6 9H3v6h3l5 4V5z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M22 9l-6 6M16 9l6 6"
                  />
                </svg>
              )}
              <span className="hidden sm:inline">{audioOn ? 'Sound' : 'Muted'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSearchOpen(false);
                setControlsOpen((prev) => !prev);
              }}
              aria-label="Open Controls Drawer"
              aria-expanded={controlsOpen}
              title="Environment, Camera, Display & Shortcuts"
              className={`hud-surface rounded-xl px-3 h-10 flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                controlsOpen
                  ? 'border-[#D4AF37]/70 text-[#F2D28B]'
                  : 'text-[#FAF3E3] hover:border-[#D4AF37]/60 hover:text-[#F2D28B]'
              }`}
            >
              <svg
                className="w-3.5 h-3.5 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"
                />
              </svg>
              <span className="hidden sm:inline">Controls</span>
            </button>

            <button
              type="button"
              onClick={handleToggleZenMode}
              aria-label="Hide HUD"
              title="Hide HUD (H)"
              className="hidden sm:flex hud-surface rounded-xl w-10 h-10 items-center justify-center text-[#C6B7A9] hover:text-[#F2D28B] hover:border-[#D4AF37]/60 transition-colors cursor-pointer"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 8V6a2 2 0 012-2h2M4 16v2a2 2 0 002 2h2m8-16h2a2 2 0 012 2v2m-4 12h2a2 2 0 002-2v-2"
                />
              </svg>
            </button>
          </div>
        </header>

        {/* Minimal Bottom Command Dock */}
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

        {/* Walk Mode HUD */}
        {mode === 'walk' && (
          <div
            id="player-walk-hud"
            className="fixed inset-0 z-20 pointer-events-none select-none"
          >
            {/* Top-Center Compass & Zone Readout */}
            <div className="fixed top-[58px] lg:top-[12px] left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 h-9 rounded-xl hud-surface max-w-[92vw]">
              <span className="font-mono text-xs font-semibold text-[#F2D28B] tabular-nums shrink-0">
                {playerHud.headingLabel} {String(playerHud.headingDeg).padStart(3, '0')}&deg;
              </span>
              <span className="w-px h-3.5 bg-[#D4AF37]/25 shrink-0" aria-hidden="true" />
              <span className="text-xs font-medium tracking-wide text-[#FAF3E3] truncate">
                {playerHud.zone}
              </span>
            </div>

            {/* Minimal First-Person Center Dot */}
            {playerHud.cameraMode === 'first' && (
              <div
                aria-hidden="true"
                className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-[#FAF3E3]/85 ring-2 ring-[#240A10]/70"
              />
            )}

            {/* Nearby Interactable Prompt (walking only) */}
            {playerHud.nearby && !playerHud.rideState && (
              <div className="fixed bottom-32 md:bottom-24 left-1/2 -translate-x-1/2 pointer-events-auto">
                <button
                  type="button"
                  onClick={() => engineRef.current?.triggerPlayerInteract()}
                  className="hud-surface rounded-xl px-4 py-2.5 flex items-center gap-3 border-[#D4AF37]/65 hover:border-[#F2D28B] transition-colors cursor-pointer"
                >
                  <kbd className="px-2 py-0.5 rounded bg-[#D4AF37] text-[#240A10] font-mono font-bold text-xs">
                    E
                  </kbd>
                  <div className="text-left">
                    <span className="block text-[10px] font-mono uppercase tracking-wider text-[#C6B7A9] leading-none">
                      {playerHud.nearby.label}
                    </span>
                    <span className="block text-xs font-semibold text-[#FAF3E3] mt-1 leading-none">
                      {playerHud.nearby.actionLabel}
                    </span>
                  </div>
                </button>
              </div>
            )}

            {/* Walk Mode Ride Queue / Boarding Status Card */}
            {playerHud.rideState &&
              (playerHud.rideState.activity === 'queued' ||
                playerHud.rideState.activity === 'boarding') && (
                <div className="fixed bottom-[76px] md:bottom-[72px] left-1/2 -translate-x-1/2 pointer-events-auto w-[min(92vw,420px)]">
                  <div className="hud-surface rounded-xl px-4 py-3 border-[#D4AF37]/55">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-[#C6B7A9]">
                          {playerHud.rideState.activity === 'boarding'
                            ? 'Boarding Gate Open'
                            : 'In Ride Line'}
                        </div>
                        <div className="font-myth text-sm font-semibold text-[#FAF3E3] truncate mt-0.5">
                          {playerHud.rideState.rideName}
                        </div>
                      </div>
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          engineRef.current?.leavePlayerRideOrQueue();
                        }}
                        className="shrink-0 px-2.5 h-8 rounded-lg bg-[#2E1422] hover:bg-[#4A1426] border border-[#D4AF37]/35 text-[11px] font-medium text-[#FAF3E3] whitespace-nowrap cursor-pointer transition-colors"
                      >
                        Leave Line (X)
                      </button>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2 text-xs text-[#C6B7A9] tabular-nums">
                      <span>
                        {playerHud.rideState.activity === 'boarding'
                          ? playerHud.rideState.boardingStageLabel || 'Walking to Ride'
                          : playerHud.rideState.positionInLine === 1
                            ? 'Next · Waiting for Stop'
                            : `Spot #${playerHud.rideState.positionInLine} of ${playerHud.rideState.totalInLine}`}
                      </span>
                      <span className="truncate text-[#F2D28B]">
                        {playerHud.rideState.ridePhase}
                        {playerHud.rideState.estWaitSec > 0
                          ? ` · ~${playerHud.rideState.estWaitSec}s`
                          : ''}
                      </span>
                    </div>

                    <div className="mt-2 h-1 w-full rounded-full bg-[#160D17] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-[width] ${
                          playerHud.rideState.activity === 'boarding'
                            ? 'duration-100 bg-emerald-400'
                            : 'duration-300 bg-[#D4AF37]'
                        }`}
                        style={{
                          width: `${
                            playerHud.rideState.activity === 'boarding'
                              ? Math.max(8, Math.round(playerHud.rideState.boardingProgress * 100))
                              : Math.round(
                                  ((playerHud.rideState.totalInLine -
                                    playerHud.rideState.positionInLine +
                                    1) /
                                    Math.max(1, playerHud.rideState.totalInLine)) *
                                    100
                                )
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}

            {/* Walk Mode Live On-Ride Telemetry & Exit Bar */}
            {playerHud.rideState && playerHud.rideState.activity === 'riding' && (
              <div className="fixed bottom-[76px] md:bottom-[72px] left-1/2 -translate-x-1/2 pointer-events-auto w-[min(94vw,470px)]">
                <div className="hud-surface rounded-xl px-4 py-3 border-[#D4AF37]/60">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-wider text-[#F2D28B] tabular-nums">
                        <span className="truncate">{playerHud.rideState.ridePhase}</span>
                        <span className="text-[#C6B7A9]">&middot;</span>
                        <span className="text-[#C6B7A9]">
                          {Math.round(playerHud.rideState.tripProgress * 100)}%
                        </span>
                      </div>
                      <div className="font-myth text-sm font-semibold text-[#FAF3E3] truncate mt-0.5">
                        {playerHud.rideState.shortName}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          engineRef.current?.togglePlayerView();
                        }}
                        className="px-2.5 h-8 rounded-lg bg-[#2E1422] hover:bg-[#4A1426] border border-[#D4AF37]/30 text-[11px] font-medium text-[#FAF3E3] whitespace-nowrap cursor-pointer transition-colors"
                      >
                        {playerHud.cameraMode === 'third' ? '3rd' : '1st'} (V)
                      </button>
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          engineRef.current?.leavePlayerRideOrQueue();
                        }}
                        className="px-2.5 h-8 rounded-lg bg-[#D4AF37] hover:bg-[#F2D28B] text-[#240A10] text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
                      >
                        Exit Ride (X)
                      </button>
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2 font-mono text-[11px] text-[#C6B7A9] tabular-nums">
                    <span>
                      ALT {playerHud.rideState.altitudeM.toFixed(1)}m &middot;{' '}
                      {Math.round(playerHud.rideState.speedKmh)} km/h &middot;{' '}
                      {playerHud.rideState.gForce.toFixed(1)}G
                    </span>
                    <span className="hidden sm:inline text-[10px]">Mouse Look Around</span>
                  </div>

                  <div className="mt-2 h-1 w-full rounded-full bg-[#160D17] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#D4AF37] transition-[width] duration-150"
                      style={{ width: `${Math.round(playerHud.rideState.tripProgress * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Desktop Bottom-Left Stamina & Perspective Toggle */}
            <div className="hidden md:flex fixed bottom-4 left-4 pointer-events-auto items-center gap-2">
              <div className="hud-surface rounded-xl px-3 py-2 flex items-center gap-3">
                <div>
                  <div className="flex items-center justify-between gap-3 text-[10px] font-mono uppercase tracking-wider text-[#C6B7A9]">
                    <span>{playerHud.isSprinting ? 'Sprint' : 'Stamina'}</span>
                    <span className="tabular-nums text-[#FAF3E3]">{playerHud.stamina}%</span>
                  </div>
                  <div className="w-24 h-1.5 mt-1.5 rounded-full bg-[#160D17] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-[width] duration-100 ${
                        playerHud.stamina < 25
                          ? 'bg-red-400'
                          : playerHud.isSprinting
                            ? 'bg-[#F2D28B]'
                            : 'bg-[#D4AF37]'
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
                  className="px-2.5 h-8 rounded-lg bg-[#2E1422] hover:bg-[#4A1426] border border-[#D4AF37]/30 text-[11px] font-medium text-[#FAF3E3] whitespace-nowrap cursor-pointer transition-colors"
                >
                  {playerHud.cameraMode === 'third' ? '3rd Person' : '1st Person'} (V)
                </button>
              </div>
            </div>

            {/* Optional Single-Line Desktop Control Hint */}
            {showWalkHints && !playerHud.rideState && (
              <div className="hidden lg:block fixed bottom-[68px] left-1/2 -translate-x-1/2 px-3 py-1 rounded-md bg-[#1A0D18]/85 border border-[#D4AF37]/22 text-[11px] text-[#C6B7A9] whitespace-nowrap">
                WASD Move &middot; Shift Sprint &middot; Space Jump &middot;{' '}
                {playerHud.pointerLocked ? 'Mouse Look (Esc Unlock)' : 'Click / Drag Look'} &middot; V View &middot; ? All Keys
              </div>
            )}

            {/* Mobile Analog Thumbstick (Bottom-Left, hidden while queued/riding) */}
            {!playerHud.rideState && (
              <div className="md:hidden fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-4 pointer-events-auto flex flex-col items-start gap-2">
                <div className="hud-surface rounded-lg px-2.5 py-1 flex items-center gap-2">
                  <span className="font-mono text-[10px] uppercase text-[#C6B7A9]">
                    {playerHud.isSprinting ? 'RUN' : 'STA'}
                  </span>
                  <div className="w-16 h-1.5 rounded-full bg-[#160D17] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        playerHud.stamina < 25
                          ? 'bg-red-400'
                          : playerHud.isSprinting
                            ? 'bg-[#F2D28B]'
                            : 'bg-[#D4AF37]'
                      }`}
                      style={{ width: `${playerHud.stamina}%` }}
                    />
                  </div>
                </div>
                <VirtualThumbstick onChange={handleJoystickChange} />
              </div>
            )}

            {/* Mobile Right-Thumb Action Cluster (hidden while queued/riding since Ride Card holds actions) */}
            {!playerHud.rideState && (
              <div className="md:hidden fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 pointer-events-auto flex flex-col items-end gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.togglePlayerView()}
                    className="hud-surface rounded-lg px-3 min-h-[40px] text-xs font-medium text-[#F2D28B] cursor-pointer"
                  >
                    {playerHud.cameraMode === 'third' ? '3rd' : '1st'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetMode('explore')}
                    className="hud-surface rounded-lg px-3 min-h-[40px] text-xs font-medium text-[#FAF3E3] border-[#D4AF37]/30 cursor-pointer"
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
                  className="w-14 h-14 rounded-full bg-[#D4AF37] active:bg-[#F2D28B] text-[#240A10] border border-[#FAF3E3]/70 font-bold text-[11px] tracking-wider active:scale-95 transition cursor-pointer"
                >
                  JUMP
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lazy-Loaded Offscreen Drawers, Command Palette & Modals (excluded from initial launch JS) */}
      <Suspense fallback={null}>
        {controlsOpen && (
          <QuickSettingsDrawer
            open={controlsOpen}
            activeTab={controlsTab}
            onSelectTab={setControlsTab}
            onClose={() => setControlsOpen(false)}
            lightingMood={lightingMood}
            onSelectLightingMood={handleSelectLightingMood}
            weather={weather}
            onSelectWeather={handleSelectWeather}
            audioOn={audioOn}
            onToggleAudio={handleToggleAudio}
            cameraFov={cameraFov}
            onChangeCameraFov={handleChangeCameraFov}
            cameraSpeed={cameraSpeed}
            onChangeCameraSpeed={handleChangeCameraSpeed}
            autoOrbit={autoOrbit}
            onToggleOrbit={handleToggleOrbit}
            onResetOverview={() => {
              setControlsOpen(false);
              handleSelectStop(0);
            }}
            savedViewpoints={savedViewpoints}
            onSaveCurrentView={handleSaveCurrentView}
            onJumpToViewpoint={handleJumpToViewpoint}
            onDeleteViewpoint={handleDeleteViewpoint}
            qualityPreset={qualityPreset}
            onSelectQualityPreset={handleSelectQualityPreset}
            smart4kBoost={smart4kBoost}
            onToggleSmart4kBoost={handleToggleSmart4kBoost}
            renderMetrics={renderMetrics}
            shadowsEnabled={shadowsEnabled}
            onToggleShadows={handleToggleShadows}
            crowdVisible={crowdVisible}
            onToggleCrowd={handleToggleCrowd}
            glowsVisible={glowsVisible}
            onToggleGlows={handleToggleGlows}
            pinsOn={pinsOn}
            onTogglePins={handleTogglePins}
            vignetteOn={vignetteOn}
            onToggleVignette={() => setVignetteOn((prev) => !prev)}
            showFps={showFps}
            onToggleShowFps={() => setShowFps((prev) => !prev)}
            showWalkHints={showWalkHints}
            onToggleShowWalkHints={() => setShowWalkHints((prev) => !prev)}
            activePass={activePass}
            onOpenTicketBooth={handleOpenTicketBooth}
            onOpenFeastMenu={handleOpenFeastMenu}
            onOpenGuide={() => handleOpenGuide('map')}
            onToggleZenMode={handleToggleZenMode}
          />
        )}

        {searchOpen && (
          <QuickSearchPalette
            open={searchOpen}
            onClose={() => setSearchOpen(false)}
            onFlyToNode={handleFlyToNode}
            onSelectStop={handleSelectStop}
            onEnterPov={handleEnterPov}
            onFocusFeastViewpoint={handleFocusFeastViewpoint}
          />
        )}

        {guideOpen && (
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
        )}

        {feastOpen && (
          <FeastMenuModal
            open={feastOpen}
            onClose={() => setFeastOpen(false)}
            onFocusViewpoint={handleFocusFeastViewpoint}
          />
        )}

        {ticketOpen && (
          <TicketBoothModal
            open={ticketOpen}
            activePass={activePass}
            onClose={() => setTicketOpen(false)}
            onIssuePass={handleIssuePass}
            onEnterPark={handleEnterParkThroughGate}
            onInspectBooth={handleInspectTicketBooth}
          />
        )}

        {bakedTourOpen && (
          <HybridBakedTourOverlay
            onClose={() => {
              setBakedTourOpen(false);
              setLiveParkBooted(true);
            }}
          />
        )}
      </Suspense>
    </div>
  );
}
