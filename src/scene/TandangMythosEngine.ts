import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  computeTerrainBiomeWeights,
  computeTerrainHeight,
  createTerrainPbrTextures,
  fbm2D,
} from './TerrainSystem';
import {
  createSkyPmremEnvironment,
  getRealisticMaterialLibrary,
  resetRealisticMaterialLibraryCache,
} from './RealisticMaterials';
import {
  ALL_NODES,
  ATTRACTIONS,
  MapNode,
  NavMode,
  RideId,
  TOUR_STOPS,
} from '../data/parkData';
import {
  buildCoasterFrames,
  buildRibbon,
  buildSmoothCatmullRomTrack,
  CoasterFrames,
  createSkyShader,
  createTextures,
  createWaterfallShader,
  createWaterShader,
  makeCarriage,
  makeRooster,
} from './texturesAndShaders';
import { BakunawaEnhancementRuntime, buildBakunawaEnhancements } from './BakunawaBuilder';
import {
  buildDiwataRapids,
  DiwataRapidsRuntime,
  sampleDiwataCorridor,
} from './DiwataRapidsBuilder';
import { buildFeastHallFood, FeastHallFoodRuntime } from './FeastHallFoodBuilder';
import {
  attachSarimanokHeadAndTalons,
  buildSarimanokTail,
  buildSarimanokWing,
  getChampagneGoldMaterial,
  getPearlWhitePlumageMaterial,
  resetManokSculptorCaches,
} from './ManokSculptor';
import { ParkCrowdSystem } from './ParkCrowdSystem';
import { buildParkInfill, INFILL_EXCLUSIONS, ParkInfillRuntime } from './ParkInfillBuilder';
import { ParkAmbientAudio } from './ParkAmbientAudio';
import { buildParkFauna, FAUNA_EXCLUSIONS, ParkFaunaRuntime } from './ParkFaunaBuilder';
import { RidePassengersSystem } from './RidePassengersSystem';
import {
  applyLanternWindShader,
  applyTreeWindShader,
  WeatherState,
  WindWeatherController,
} from './WindWeatherSystem';
import {
  DynamicPointLightPool,
  DynamicResolutionController,
  InstancedGlowBatch,
  markDynamicSubtree,
  markEcoDetail,
  optimizeStaticScene,
} from './SceneOptimizer';
import { CinematicLightingController, SkyMoodUniforms } from './CinematicLighting';
import {
  classifyResolutionTier,
  LightingMood,
  type RenderMetricsSnapshot,
  type RenderQualityPreset,
} from '../utils/uiState';
import {
  NearbyInteractable,
  PlayerHudSnapshot,
  PlayerWalkController,
} from './PlayerController';
import {
  createAcaciaTreeGeometries,
  createMahoganyTreeGeometries,
  getTreeBarkTextures,
  getTreeFoliageTextures,
  resetTreeTextureCaches,
} from './RealisticTreeBuilder';
import { resetHumanBuilderCaches } from './RealisticHumanBuilder';
import { ParkCollisionWorld } from './CollisionSystem';
import { RidePhysicsSystem } from './RidePhysicsSystem';
import { buildTicketBoothPlaza, TicketBoothRuntime } from './TicketBoothBuilder';
import {
  buildSuburbanHorizon,
  computeUrbanTerrainFactor,
  isUrbanFootprintClear,
  SuburbanHorizonRuntime,
} from './SuburbanHorizonBuilder';
import {
  buildParkGatesAndParking,
  ParkGatesParkingRuntime,
} from './ParkGatesParkingBuilder';
import {
  type BuildStageProgress,
  createResilientWebGLRenderer,
  type StartupProfile,
  yieldToBrowserPaint,
} from './webglStartup';

export interface EngineCallbacks {
  onReady: () => void;
  onError: (message: string) => void;
  onProgress?: (progress: BuildStageProgress) => void;
  onFallback?: (reason: string, profile: StartupProfile) => void;
  onAdaptiveEco?: (reason: string) => void;
  onRenderMetrics?: (metrics: RenderMetricsSnapshot) => void;
  onContextLost?: (duringStartup: boolean) => void;
  onContextRestored?: () => void;
  onStopChange: (index: number) => void;
  onNearestChange: (nodeId: string) => void;
  onPinClick: (node: MapNode) => void;
  onTicketBoothClick?: () => void;
  onPlayerHud?: (hud: PlayerHudSnapshot) => void;
  onPlayerInteract?: (target: NearbyInteractable) => void;
}

export interface EngineOptions {
  startupProfile?: StartupProfile;
  initialMode?: NavMode;
  initialMood?: LightingMood;
}

export interface EngineDomRefs {
  viewport: HTMLElement;
  pinsLayer: HTMLElement;
  railFill: HTMLElement | null;
  povTel: HTMLElement | null;
  fpsBadge: HTMLElement | null;
}

export class TandangMythosEngine {
  private dom: EngineDomRefs;
  private cb: EngineCallbacks;
  private requestedProfile: StartupProfile;
  private resolvedProfile: StartupProfile;
  private initialMode: NavMode | null;
  private initialMood: LightingMood | null;
  private isSoftwareGl = false;
  private initComplete = false;
  private contextLost = false;
  private resizeObserver: ResizeObserver | null = null;
  private onContextLostBound: ((e: Event) => void) | null = null;
  private onContextRestoredBound: (() => void) | null = null;

  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private controls!: OrbitControls;
  private duskKey!: THREE.DirectionalLight;
  private cinematicLighting!: CinematicLightingController;

  private gGold!: THREE.SpriteMaterial;
  private gFire!: THREE.SpriteMaterial;
  private gCyan!: THREE.SpriteMaterial;
  private gPurp!: THREE.SpriteMaterial;
  private gEmer!: THREE.SpriteMaterial;
  private gWht!: THREE.SpriteMaterial;

  private tex!: ReturnType<typeof createTextures>;

  private mode: NavMode = 'scroll';
  private povRide: RideId = 'bakunawa';
  private pinsOn = true;
  private qualityPreset: RenderQualityPreset = 'high';
  private smart4k = true;
  private userSelectedQuality = false;
  private smart4kPromoteTimer = 0;
  private eco = false;
  private userDisabledEco = false;
  private pageHidden = false;
  private onVisibilityChangeBound = () => this.handleVisibilityChange();
  private shadowsEnabled = true;
  private glowsVisible = true;
  private prevCamPos = new THREE.Vector3();
  private prevCamQuat = new THREE.Quaternion();
  private hasPrevCam = false;
  private baseFov = 46;
  private orbit = false;
  private guideOpen = false;
  private tProg = 0;
  private sProg = 0;
  private stopIdx = 0;
  private fly: { pos: THREE.Vector3; tgt: THREE.Vector3; t: number } | null = null;
  private gateGlide: {
    posCurve: THREE.CatmullRomCurve3;
    tgtCurve: THREE.CatmullRomCurve3;
    t: number;
  } | null = null;

  private posSpline!: THREE.CatmullRomCurve3;
  private tgtSpline!: THREE.CatmullRomCurve3;

  // Reusable zero-GC scratch objects
  private _d = new THREE.Object3D();
  private _m4 = new THREE.Matrix4();
  private _v0 = new THREE.Vector3();
  private _v1 = new THREE.Vector3();
  private _v2 = new THREE.Vector3();
  private _v3 = new THREE.Vector3();
  private _v4 = new THREE.Vector3();
  private _vp = new THREE.Vector3();
  private _upRef = new THREE.Vector3(0, 1, 0);
  private _col = new THREE.Color();
  private _mouse = { x: 0, y: 0 };
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private lastHoverCheck = 0;

  private lastFrameMs = performance.now();
  private elapsedSec = 0;
  private uTimes: { value: number }[] = [];
  private mist: { m: THREE.Mesh; bx: number; sp: number; ph: number }[] = [];
  private sprays: { sp: THREE.Sprite; by: number; ph: number }[] = [];
  private optGlows: THREE.Sprite[] = [];
  private bumpMats: { mat: THREE.MeshStandardMaterial; base: number }[] = [];
  private detailMeshes: THREE.Object3D[] = [];
  private detailBatchRoot: THREE.Group | null = null;
  private crowd!: ParkCrowdSystem;
  private ticketBooth: TicketBoothRuntime | null = null;
  private cobbleMat!: THREE.MeshStandardMaterial;
  private curbMat!: THREE.MeshStandardMaterial;
  private infill: ParkInfillRuntime | null = null;
  private fauna: ParkFaunaRuntime | null = null;
  private suburbanHorizon: SuburbanHorizonRuntime | null = null;
  private gatesParking: ParkGatesParkingRuntime | null = null;
  private ridePassengers: RidePassengersSystem | null = null;
  private collisionWorld!: ParkCollisionWorld;
  private ridePhysics!: RidePhysicsSystem;
  private windWeather!: WindWeatherController;
  private drs!: DynamicResolutionController;
  private lightPool: DynamicPointLightPool | null = null;
  private player: PlayerWalkController | null = null;
  private skyEnvCache: Partial<Record<LightingMood, THREE.Texture>> = {};
  private maxAniso = 4;
  private viewW = 1280;
  private viewH = 720;
  private frameTick = 0;
  private lightFocusPos = new THREE.Vector3();
  private ambientAudio = new ParkAmbientAudio();
  private pins: {
    w: THREE.Vector3;
    el: HTMLDivElement;
    node: MapNode;
    lastX: number;
    lastY: number;
    lastVis: boolean;
  }[] = [];
  private eyes: THREE.Mesh[] = [];
  private sunburst: THREE.Group | null = null;
  private sunriseSolarRing: THREE.Group | null = null;
  private spokes: [number, number, number, number, number][] = [];
  private capizShellMesh: THREE.InstancedMesh | null = null;
  private capizFrameMesh: THREE.InstancedMesh | null = null;
  private capizHaloBatch: InstancedGlowBatch | null = null;
  private capizLanterns: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    ph: number;
    s: number;
    r: number;
    g: number;
    b: number;
    opt: boolean;
  }[] = [];
  private lampBulbMesh: THREE.InstancedMesh | null = null;
  private queueHaloBatch: InstancedGlowBatch | null = null;
  private queuePoolMesh: THREE.InstancedMesh | null = null;
  private queueLamps: {
    idx: number;
    x: number;
    z: number;
    baseScale: number;
    ph: number;
    r: number;
    g: number;
    b: number;
  }[] = [];
  private queueLights: { light: THREE.PointLight; baseIntensity: number; ph: number }[] = [];

  private bakunawa!: { f: CoasterFrames; cars: THREE.Group[]; p: number; kmh: number };
  private bakunawaEnhancements: BakunawaEnhancementRuntime | null = null;
  private diwataRuntime: DiwataRapidsRuntime | null = null;
  private feastHallFood: FeastHallFoodRuntime | null = null;
  private sarimanok!: {
    curve: THREE.CatmullRomCurve3;
    list: {
      mt: THREE.Group;
      sw: THREE.Group;
      lWing: THREE.Group;
      rWing: THREE.Group;
      tail: THREE.Group;
      off: number;
    }[];
    p: number;
  };
  private tower!: {
    gond: THREE.Group;
    beacons: THREE.Sprite[];
    h: number;
    v: number;
    lbl: string;
  };
  private diwata!: {
    curve: THREE.CatmullRomCurve3;
    list: { m: THREE.Group; off: number; ph: number }[];
    p: number;
  };
  private carousel!: {
    tt: THREE.Group;
    riders: { m: THREE.Group; by: number; ph: number }[];
  };

  private fpsN = 0;
  private fpsT = performance.now();
  private frameId = 0;
  private timerId = 0;
  private disposed = false;
  private lastTouchY: number | null = null;

  private onWheelBound: (e: WheelEvent) => void;
  private onTouchStartBound: (e: TouchEvent) => void;
  private onTouchMoveBound: (e: TouchEvent) => void;
  private onTouchEndBound: () => void;
  private onMouseMoveBound: (e: MouseEvent) => void;
  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerUpBound: (e: PointerEvent) => void;
  private onResizeBound: () => void;

  constructor(dom: EngineDomRefs, cb: EngineCallbacks, options?: EngineOptions) {
    this.dom = dom;
    this.cb = cb;
    this.requestedProfile = options?.startupProfile ?? 'standard';
    this.resolvedProfile = this.requestedProfile;
    this.initialMode = options?.initialMode ?? null;
    this.initialMood = options?.initialMood ?? null;

    this.onWheelBound = this.handleWheel.bind(this);
    this.onTouchStartBound = this.handleTouchStart.bind(this);
    this.onTouchMoveBound = this.handleTouchMove.bind(this);
    this.onTouchEndBound = this.handleTouchEnd.bind(this);
    this.onMouseMoveBound = this.handleMouseMove.bind(this);
    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onPointerUpBound = this.handlePointerUp.bind(this);
    this.onResizeBound = this.handleResize.bind(this);

    void this.initAsync();
  }

  private emitProgress(
    step: number,
    percent: number,
    milestone: BuildStageProgress['milestone'],
    label: string,
    detail: string
  ) {
    if (this.disposed) return;
    this.cb.onProgress?.({
      step,
      total: 8,
      percent,
      milestone,
      label,
      detail,
      profile: this.resolvedProfile,
    });
  }

  private async initAsync() {
    try {
      this.emitProgress(
        2,
        18,
        'engine',
        'Initializing WebGL & sky reflections',
        'Configuring 3D renderer, sky reflections & core materials'
      );
      await yieldToBrowserPaint();
      if (this.disposed || this.contextLost) return;
      this.setupScene();

      this.emitProgress(
        3,
        32,
        'world',
        'Shaping San Pedro terrain & horizon',
        'Sculpting Laguna valleys, pathways, gates & parking'
      );
      await yieldToBrowserPaint();
      if (this.disposed || this.contextLost) return;
      this.buildEnvironment();

      this.emitProgress(
        4,
        48,
        'world',
        'Raising plaza & heritage landmarks',
        'Tarangkahan arch, Takilya ticket plaza & Dap-ay Feast Hall'
      );
      await yieldToBrowserPaint();
      if (this.disposed || this.contextLost) return;
      this.buildArchitecture();

      this.emitProgress(
        5,
        64,
        'rides',
        'Assembling five mythic rides',
        'Bakunawa coaster, Sarimanok glider, Kapre tower & Diwata rapids'
      );
      await yieldToBrowserPaint();
      if (this.disposed || this.contextLost) return;
      this.buildRides();

      this.emitProgress(
        6,
        78,
        'rides',
        'Populating trees, lanterns & guests',
        'Tropical canopy, wildlife, capiz lanterns & park crowd'
      );
      await yieldToBrowserPaint();
      if (this.disposed || this.contextLost) return;
      this.buildLightsFoliageGuests();

      this.emitProgress(
        7,
        90,
        'launch',
        'Optimizing geometry & dynamic lights',
        'Batching static meshes, virtual light pool & walk controls'
      );
      await yieldToBrowserPaint();
      if (this.disposed || this.contextLost) return;
      this.markDynamicObjects();
      const batchStats = optimizeStaticScene(this.scene);
      this.detailBatchRoot = batchStats.detailBatchRoot;
      // Collapse 18+ static PointLights into 4 dynamic camera-tracked GPU light slots (much faster PBR fragment shading)
      this.lightPool = new DynamicPointLightPool(this.scene, 4);
      this.player = new PlayerWalkController(
        this.scene,
        this.renderer.domElement,
        (x, z) => this.groundY(x, z),
        this.collisionWorld,
        {
          onHudUpdate: (hud) => this.cb.onPlayerHud?.(hud),
          onInteract: (target) => this.cb.onPlayerInteract?.(target),
          onFootstep: (sprinting) => this.ambientAudio.playFootstep(sprinting),
          onJump: () => this.ambientAudio.playJumpCue(false),
          onLand: () => this.ambientAudio.playJumpCue(true),
        }
      );
      this.setupSplinesAndPins();
      this.bindEvents();

      this.initComplete = true;

      if (this.resolvedProfile === 'lite') {
        this.setQualityPreset('eco', false);
      } else {
        this.emitRenderMetrics();
      }
      if (this.initialMode && this.initialMode !== 'scroll') {
        this.setMode(this.initialMode);
      }
      if (this.initialMood && this.initialMood !== 'twilight') {
        this.setLightingMood(this.initialMood);
      }

      this.emitProgress(
        8,
        96,
        'launch',
        'Warming shaders & first frame',
        this.resolvedProfile === 'lite'
          ? 'Preparing lightweight first frame for your GPU'
          : 'Compiling materials and opening the park gates'
      );
      await yieldToBrowserPaint();
      if (this.disposed || this.contextLost) return;

      this.lightPool.update(this.camera.position);
      // Prefer non-blocking compileAsync (with a short safety timeout) so Netlify desktop launches never freeze
      if (!this.isSoftwareGl && this.resolvedProfile === 'standard') {
        try {
          const maybeAsync = this.renderer as THREE.WebGLRenderer & {
            compileAsync?: (scene: THREE.Object3D, camera: THREE.Camera) => Promise<THREE.Object3D>;
          };
          if (typeof maybeAsync.compileAsync === 'function') {
            await Promise.race([
              maybeAsync.compileAsync(this.scene, this.camera),
              new Promise<void>((resolve) => window.setTimeout(resolve, 900)),
            ]);
          }
        } catch (compileErr) {
          console.warn('Async shader pre-warm skipped:', compileErr);
        }
      }
      if (this.disposed || this.contextLost) return;
      this.renderer.render(this.scene, this.camera);
      if (this.disposed || this.contextLost) return;

      this.emitProgress(8, 100, 'launch', 'Park gates open', 'Welcome to Tandang Mythos');
      this.lastFrameMs = performance.now();
      this.animate();
      this.cb.onReady();

      // Fast Launch -> Smart 4K Default: keep initial frames instant in High, then seamlessly promote to Smart 4K UHD
      if (!this.isSoftwareGl && this.resolvedProfile === 'standard' && !this.userSelectedQuality) {
        this.smart4kPromoteTimer = window.setTimeout(() => {
          if (this.disposed || this.contextLost || this.userSelectedQuality) return;
          this.setQualityPreset('ultra', false);
        }, 650);
      }
    } catch (err) {
      if (this.disposed) return;
      const msg = err instanceof Error ? err.message : String(err);
      console.error('TandangMythosEngine startup error:', err);
      this.cb.onError(msg || 'WebGL failed to initialize on this browser.');
    }
  }

  private setupScene() {
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x0b1632, 0.0026);
    this.collisionWorld = new ParkCollisionWorld();
    this.windWeather = new WindWeatherController(this.scene);

    const w = Math.max(1, this.dom.viewport.clientWidth || window.innerWidth || 1280);
    const h = Math.max(1, this.dom.viewport.clientHeight || window.innerHeight || 720);
    this.viewW = w;
    this.viewH = h;
    const aspect = w / h;
    const fov = aspect < 0.85 ? Math.min(66, 46 / Math.pow(aspect, 0.36)) : 46;
    this.camera = new THREE.PerspectiveCamera(fov, aspect, 0.4, 660);
    this.camera.position.set(...TOUR_STOPS[0].pos);

    const initResult = createResilientWebGLRenderer(this.requestedProfile);
    this.renderer = initResult.renderer;
    this.isSoftwareGl = initResult.isSoftwareGl;
    this.resolvedProfile = initResult.resolvedProfile;
    if (initResult.autoFallbackReason) {
      this.cb.onFallback?.(initResult.autoFallbackReason, this.resolvedProfile);
    }

    const useLighterStartup = this.resolvedProfile === 'lite' || this.isSoftwareGl;
    this.qualityPreset = useLighterStartup ? 'eco' : 'high';
    this.eco = useLighterStartup;
    this.renderer.setSize(w, h);
    this.drs = new DynamicResolutionController(
      this.renderer,
      this.isSoftwareGl,
      () => {
        if (this.disposed || !this.initComplete || this.qualityPreset !== 'high' || this.userDisabledEco) return;
        this.setQualityPreset('eco', false);
        this.cb.onAdaptiveEco?.(
          'Auto-enabled Performance Mode to boost FPS on this GPU.'
        );
      },
      () => {
        if (this.initComplete && !this.disposed) {
          this.emitRenderMetrics();
        }
      },
      w,
      h
    );
    if (useLighterStartup) {
      this.drs.setQualityPreset('eco', w, h);
    }
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !useLighterStartup;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Render 1024x1024 shadows on an adaptive 15Hz schedule + immediate trigger on mood/frustum shift (~8x lower shadow GPU cost)
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = !useLighterStartup;

    // Attach WebGL context loss & restoration guards before mounting the canvas
    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.timerId);
      this.cb.onContextLost?.(!this.initComplete);
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
      this.cb.onContextRestored?.();
      if (this.initComplete && !this.disposed) {
        this.lastFrameMs = performance.now();
        this.animate();
      }
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound, false);
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.onContextRestoredBound,
      false
    );

    this.dom.viewport.innerHTML = '';
    this.dom.viewport.appendChild(this.renderer.domElement);

    // Observe viewport container resizes so embedded/iframe desktop layouts never stay 0x0
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.handleResize();
      });
      this.resizeObserver.observe(this.dom.viewport);
    }

    // Procedural sky-dome PMREM environment for authentic sky, sun & warm park reflections on glass, brass & water
    try {
      this.skyEnvCache.twilight = createSkyPmremEnvironment(this.renderer, 'twilight');
      this.scene.environment = this.skyEnvCache.twilight;
      this.scene.environmentIntensity = 0.72;
    } catch (pmremErr) {
      console.warn('PMREM environment fallback skipped:', pmremErr);
    }

    const maxAniso = useLighterStartup
      ? 1
      : Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.maxAniso = maxAniso;
    this.tex = createTextures(maxAniso);

    // Zero-lag Additive Glow Sprite Materials
    const mkGlow = (c0: string, c1: string, col: number, op = 0.78) =>
      new THREE.SpriteMaterial({
        map: this.tex.glow(c0, c1),
        color: col,
        transparent: true,
        opacity: op,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

    this.gGold = mkGlow('rgba(255,242,190,0.96)', 'rgba(255,176,62,0.42)', 0xffd275);
    this.gFire = mkGlow('rgba(255,214,130,0.96)', 'rgba(255,92,24,0.46)', 0xff7b2b, 0.85);
    this.gCyan = mkGlow('rgba(205,253,255,0.95)', 'rgba(45,243,255,0.42)', 0x2df3ff, 0.74);
    this.gPurp = mkGlow('rgba(240,195,255,0.94)', 'rgba(176,72,255,0.42)', 0xc66bff);
    this.gEmer = mkGlow('rgba(195,255,220,0.94)', 'rgba(42,235,130,0.42)', 0x3df09a);
    this.gWht = mkGlow('rgba(255,255,255,0.92)', 'rgba(185,248,255,0.34)', 0xf0feff, 0.65);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.target.set(...TOUR_STOPS[0].tgt);
    this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
    this.controls.minPolarAngle = 0.12;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 176;
    this.controls.autoRotateSpeed = 0.65;
    this.controls.enabled = false;
    this.controls.addEventListener('start', () => {
      this.fly = null;
    });

    // Cinema-Grade Lighting Rig (3-point + hemisphere + 1-draw-call volumetric shafts + mood transitions)
    this.cinematicLighting = new CinematicLightingController(
      this.renderer,
      this.scene,
      this.isSoftwareGl
    );
    this.duskKey = this.cinematicLighting.getKeyLight();

    const hubL = new THREE.PointLight(0xffd275, 20.5, 58, 0.55);
    hubL.position.set(0, 12, 2);
    this.scene.add(hubL);
  }

  private glow(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    s: number,
    mat: THREE.SpriteMaterial = this.gGold,
    opt = false
  ): THREE.Sprite {
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, y, z);
    sp.scale.set(s, s, 1);
    parent.add(sp);
    if (opt) this.optGlows.push(sp);
    return sp;
  }

  private regBump(mat: THREE.MeshStandardMaterial, base: number): THREE.MeshStandardMaterial {
    mat.bumpScale = base;
    this.bumpMats.push({ mat, base });
    return mat;
  }

  private addDetail<T extends THREE.Object3D>(parent: THREE.Object3D, obj: T): T {
    parent.add(obj);
    this.detailMeshes.push(obj);
    return obj;
  }

  private groundY(x: number, z: number): number {
    const urbanFactor = computeUrbanTerrainFactor(x, z);
    const dc = sampleDiwataCorridor(x, z);
    const diwataSample =
      dc.dist < dc.halfW + 4.4
        ? {
            dist: dc.dist,
            width: dc.halfW * 2,
            floorY: dc.inLagoon ? -0.45 : dc.riverY - 0.72,
          }
        : null;
    return computeTerrainHeight(x, z, urbanFactor, diwataSample);
  }

  private buildEnvironment() {
    // Twilight Sky Dome + Drifting Valley Mist
    const skyMat = createSkyShader();
    this.uTimes.push(skyMat.uniforms.uTime);
    this.cinematicLighting.attachSkyUniforms(skyMat.uniforms as unknown as SkyMoodUniforms);
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), skyMat));

    const mTex = this.tex.mist();
    const mistSpecs: [number, number, number, number][] = [
      [-68, 9, -28, 54],
      [-56, 6, 18, 42],
      [-22, 11, -60, 60],
      [22, 11, -60, 60],
      [62, 10, -24, 52],
      [62, 7.5, 16, 44],
    ];
    mistSpecs.forEach(([x, y, z, s], i) => {
      const p = new THREE.Mesh(
        new THREE.PlaneGeometry(s, s * 0.5),
        new THREE.MeshBasicMaterial({
          map: mTex,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      p.position.set(x, y, z);
      p.rotation.y = i * 0.55 - 0.7;
      this.scene.add(p);
      this.mist.push({ m: p, bx: x, sp: 0.15 + (i % 3) * 0.05, ph: i * 1.4 });
    });

    // Register Hub-and-Spoke pathway geometry first so the 256x256 terrain blends dirt verges smoothly along walkways
    this.spokes = [
      [0, 14, 0, 49.5, 7.0], // Main Entrance Avenue (Central Plaza -> Entrance Arch Court -> Takilya Ticket Plaza)
      [0, -13.5, 0, -18.6, 5.4], // North Sunrise Hub Spoke
      [6.8, -12.6, 13.8, -28.6, 3.6], // Drop Tower Spoke -> Boarding Arch
      [12.6, -6.4, 23.0, -9.9, 3.6], // Diwata Rapids Spoke -> Timber Dock Arch
      [12.0, 5.2, 19.6, 10.0, 4.2], // Grand Carousel Spoke -> Entry Arch
      [9.5, 10.5, 22.4, 34.8, 3.5], // Southeast Spoke -> Klinika Forecourt
      [-9.5, 10.5, -22.4, 34.8, 3.5], // Southwest Spoke -> Agimat Forecourt
      [-13.6, -3.2, -25.8, -4.4, 3.6], // West Spoke -> Bakunawa Boarding Station
      [-9.8, -10.6, -19.2, -20.8, 3.5], // Northwest Spoke -> Sarimanok Sky-Station
      [-23.2, 35.6, -20.4, 50.6, 3.2], // South Exit Walkway through South Exit Gate
      [13.9, 2.76, 16.0, 3.18, 2.2], // Central Plaza Restroom Spur
      [-18.2, -3.65, -18.2, 0.8, 2.4], // Left Wing Restroom Spur
      [32.6, 18.05, 35.4, 19.75, 2.4], // Right Wing Restroom Spur
      [4.2, 36.2, 22.6, 35.6, 2.8], // Southeast Cross-Connector -> Klinika Forecourt
      [-4.2, 36.2, -22.6, 35.6, 2.8], // Southwest Cross-Connector -> Agimat Forecourt
      [-16.2, 15.5, -12.15, 15.5, 2.6], // Lakeside Boardwalk Pier Branch -> Southwest Spoke
    ];

    // Smooth Simplex/Perlin fBM Terrain with Procedural PBR Albedo, Bump & Roughness Maps
    // 160x160 (128x128 in lite mode) cuts startup vertex math & GPU triangle load by ~61-75% vs 256x256 while preserving smooth terrain relief
    const terrainSegs = this.resolvedProfile === 'lite' || this.isSoftwareGl ? 128 : 160;
    const geo = new THREE.PlaneGeometry(520, 520, terrainSegs, terrainSegs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, this.groundY(pos.getX(i), pos.getZ(i)));
    }
    geo.computeVertexNormals();

    // Smooth per-vertex biome splat tinting blending lush grass, earthy dirt paths, weathered asphalt & hillside rock
    const norm = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const cGrassRich = new THREE.Color(0x2a5428);
    const cGrassSun = new THREE.Color(0x3f6e33);
    const cDirt = new THREE.Color(0x6e5942);
    const cAsphalt = new THREE.Color(0x343942);
    const cRock = new THREE.Color(0x4c524b);
    const cMix = new THREE.Color();
    const cGrassVar = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const ny = Math.max(0, Math.min(1, norm.getY(i)));
      const slope = 1 - ny;
      const w = computeTerrainBiomeWeights(vx, vz, vy, slope, this.spokes);

      // Organic sunlit meadow variation across grass zones
      const patch = 0.5 + 0.5 * fbm2D(vx * 0.042 + 2.1, vz * 0.042 - 1.4, 3, 0.5, 2.0);
      cGrassVar.copy(cGrassRich).lerp(cGrassSun, patch);

      cMix.setRGB(
        cGrassVar.r * w.grass + cDirt.r * w.dirt + cAsphalt.r * w.asphalt + cRock.r * w.rock,
        cGrassVar.g * w.grass + cDirt.g * w.dirt + cAsphalt.g * w.asphalt + cRock.g * w.rock,
        cGrassVar.b * w.grass + cDirt.b * w.dirt + cAsphalt.b * w.asphalt + cRock.b * w.rock
      );
      colors[i * 3] = cMix.r;
      colors[i * 3 + 1] = cMix.g;
      colors[i * 3 + 2] = cMix.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const terrainPbr = createTerrainPbrTextures(this.maxAniso);
    const terMat = this.regBump(
      new THREE.MeshStandardMaterial({
        map: terrainPbr.map,
        bumpMap: terrainPbr.bumpMap,
        roughnessMap: terrainPbr.roughnessMap,
        vertexColors: true,
        color: 0xffffff,
        roughness: 0.94,
        metalness: 0.02,
      }),
      0.11
    );
    const ter = new THREE.Mesh(geo, terMat);
    ter.receiveShadow = true;
    this.scene.add(ter);

    // Reflective Twilight Lake (Lower-Left beside Bakunawa)
    const lakeM = createWaterShader(false);
    this.uTimes.push(lakeM.uniforms.uTime);
    const lake = new THREE.Mesh(new THREE.CircleGeometry(13, 32), lakeM);
    lake.rotation.x = -Math.PI / 2;
    lake.scale.set(1.18, 0.76, 1);
    lake.position.set(-36, -0.06, 18);
    this.scene.add(lake);

    const rkM = new THREE.MeshStandardMaterial({
      color: 0x1d2b26,
      roughness: 0.9,
      flatShading: true,
    });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = new THREE.Mesh(new THREE.IcosahedronGeometry(1.0 + (i % 3) * 0.4, 0), rkM);
      r.position.set(-36 + Math.cos(a) * 14.5, 0.25, 18 + Math.sin(a) * 9.5);
      r.scale.set(1.3, 0.65, 1);
      this.scene.add(r);
    }

    // Sunrise Hub-and-Spoke Cobblestone Plaza & Pathways (with PBR roughness relief for twilight lamp sheen)
    const pM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: this.tex.cobble(),
        bumpMap: this.tex.cobbleBump(),
        roughnessMap: this.tex.cobbleRoughness(),
        color: 0xe6d2ae,
        roughness: 0.88,
      }),
      0.092
    );
    const cM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: this.tex.ashlarStone(),
        bumpMap: this.tex.ashlarStoneBump(),
        color: 0xf7e7c4,
        emissive: 0x734e1a,
        emissiveIntensity: 0.24,
        roughness: 0.56,
      }),
      0.045
    );
    this.cobbleMat = pM;
    this.curbMat = cM;

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(14.5, 14.8, 0.16, 36), pM);
    hub.position.y = 0.06;
    hub.receiveShadow = true;
    this.scene.add(hub);

    const court = new THREE.Mesh(new THREE.CylinderGeometry(9.4, 9.8, 0.14, 24), pM);
    court.position.set(0, 0.054, 44);
    court.receiveShadow = true;
    this.scene.add(court);

    const cPl = new THREE.Mesh(new THREE.CylinderGeometry(9.2, 9.5, 0.14, 26), pM);
    cPl.position.set(26, 0.054, 14);
    cPl.receiveShadow = true;
    this.scene.add(cPl);

    // Front-door cobblestone forecourts for Tindahan ng Agimat and Klinika & Info Hub
    for (const fx of [-23.2, 23.2]) {
      const fc = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.05, 0.14, 22), pM);
      fc.position.set(fx, 0.054, 35.6);
      fc.receiveShadow = true;
      this.scene.add(fc);
    }

    // Seamless circular cobblestone paving hub at Lakeside Boardwalk Landing
    const bendPads: [number, number, number][] = [
      [-16.2, 15.5, 2.05], // Lakeside Boardwalk Pier cobblestone landing
    ];
    for (const [bx, bz, br] of bendPads) {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(br, br + 0.14, 0.14, 20), pM);
      pad.position.set(bx, 0.052, bz);
      pad.receiveShadow = true;
      this.scene.add(pad);
    }

    // Spokes already populated above for terrain biome verge blending

    const plazaCircles: [number, number, number][] = [
      [0, 0, 14.55], // Central Sunrise Plaza
      [0, 44, 9.25], // Entrance Arch Court
      [26, 14, 9.05], // Grand Carousel Plaza
      [-23.2, 35.6, 4.75], // Agimat Forecourt
      [23.2, 35.6, 4.75], // Klinika Forecourt
      [-16.2, 15.5, 2.0], // Lakeside Boardwalk Pier landing
    ];

    const ptDistToSeg = (
      px: number,
      pz: number,
      ax: number,
      az: number,
      bx: number,
      bz: number
    ) => {
      const sdx = bx - ax;
      const sdz = bz - az;
      const l2 = sdx * sdx + sdz * sdz;
      const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * sdx + (pz - az) * sdz) / l2)) : 0;
      return Math.hypot(px - (ax + sdx * t), pz - (az + sdz * t));
    };

    const isPointInsideOtherRoadOrPlaza = (px: number, pz: number, skipIdx: number): boolean => {
      for (let c = 0; c < plazaCircles.length; c++) {
        const [cx, cz, cr] = plazaCircles[c];
        if (Math.hypot(px - cx, pz - cz) < cr) return true;
      }
      // Takilya Ticket Forecourt & Security Apron widening zone
      if (Math.abs(px) < 11.4 && pz > 48.35 && pz < 69.6) return true;
      for (let j = 0; j < this.spokes.length; j++) {
        if (j === skipIdx) continue;
        const [ox1, oz1, ox2, oz2, ow] = this.spokes[j];
        if (ptDistToSeg(px, pz, ox1, oz1, ox2, oz2) < ow * 0.5 + 0.04) return true;
      }
      return false;
    };

    // Build spoke cobblestone decks + cleanly clipped outer curbstones (zero white curbs cutting across plazas or junctions!)
    this.spokes.forEach(([x1, z1, x2, z2, w], idx) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) return;
      const yaw = Math.atan2(dx, dz);
      const ux = dx / len;
      const uz = dz / len;
      const nx = -uz;
      const nz = ux;

      // Subtle deterministic micro-step avoids coplanar cobblestone flicker at road crossings
      const deckY = 0.046 + (idx % 5) * 0.0008;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, len), pM);
      deck.position.set((x1 + x2) * 0.5, deckY, (z1 + z2) * 0.5);
      deck.rotation.y = yaw;
      deck.receiveShadow = true;
      this.scene.add(deck);

      const step = 0.35;
      const samples = Math.max(4, Math.ceil(len / step));
      const curbOff = w * 0.5 + 0.1;

      for (const side of [-1, 1]) {
        let runStart = -1;
        const emitCurbRun = (tStart: number, tEnd: number) => {
          const segLen = tEnd - tStart;
          if (segLen < 0.55) return;
          const tMid = (tStart + tEnd) * 0.5;
          const cb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, segLen), cM);
          cb.position.set(
            x1 + ux * tMid + nx * side * curbOff,
            0.08,
            z1 + uz * tMid + nz * side * curbOff
          );
          cb.rotation.y = yaw;
          this.scene.add(cb);
        };

        for (let k = 0; k <= samples; k++) {
          const dist = Math.min(len, k * step);
          const px = x1 + ux * dist + nx * side * curbOff;
          const pz = z1 + uz * dist + nz * side * curbOff;
          const blocked = isPointInsideOtherRoadOrPlaza(px, pz, idx);
          if (!blocked && runStart < 0) {
            runStart = dist;
          } else if (blocked && runStart >= 0) {
            emitCurbRun(runStart, dist);
            runStart = -1;
          }
        }
        if (runStart >= 0) {
          emitCurbRun(runStart, len);
        }
      }
    });

    // Build clean arc curbstones around circular plazas that automatically open cleanly at every joining road mouth
    const addClippedPlazaRingCurb = (
      cx: number,
      cz: number,
      rInner: number,
      rOuter: number,
      yPos: number,
      segs: number,
      extraOpen?: (px: number, pz: number) => boolean
    ) => {
      const rMid = (rInner + rOuter) * 0.5;
      const isOpenAt = (a: number) => {
        const px = cx + Math.cos(a) * rMid;
        const pz = cz + Math.sin(a) * rMid;
        if (extraOpen && extraOpen(px, pz)) return true;
        for (let j = 0; j < this.spokes.length; j++) {
          const [ox1, oz1, ox2, oz2, ow] = this.spokes[j];
          if (ptDistToSeg(px, pz, ox1, oz1, ox2, oz2) < ow * 0.5 + 0.12) return true;
        }
        return false;
      };

      const dA = (Math.PI * 2) / segs;
      const flags = Array.from({ length: segs }, (_, i) => !isOpenAt((i + 0.5) * dA));
      let i = 0;
      while (i < segs) {
        if (!flags[i]) {
          i++;
          continue;
        }
        const start = i;
        while (i < segs && flags[i]) i++;
        const count = i - start;
        if (count >= 1) {
          const thetaStart = start * dA;
          const thetaLen = count * dA;
          // Note: RingGeometry rotated -PI/2 around X maps angle theta to (cos(theta), -sin(theta)) in XZ!
          // Using -thetaStart - thetaLen maps cleanly into standard world XZ (cos(a), sin(a)).
          const arcGeo = new THREE.RingGeometry(
            rInner,
            rOuter,
            Math.max(3, count * 2),
            1,
            -thetaStart - thetaLen,
            thetaLen
          );
          const arcMesh = new THREE.Mesh(arcGeo, cM);
          arcMesh.rotation.x = -Math.PI / 2;
          arcMesh.position.set(cx, yPos, cz);
          this.scene.add(arcMesh);
        }
      }
    };

    addClippedPlazaRingCurb(0, 0, 14.4, 15.0, 0.16, 72);
    addClippedPlazaRingCurb(0, 44, 9.25, 9.65, 0.145, 56, (_px, pz) => pz > 48.25);
    addClippedPlazaRingCurb(26, 14, 9.05, 9.45, 0.145, 56);
    addClippedPlazaRingCurb(-23.2, 35.6, 4.72, 5.05, 0.145, 44);
    addClippedPlazaRingCurb(23.2, 35.6, 4.72, 5.05, 0.145, 44);
    addClippedPlazaRingCurb(-16.2, 15.5, 1.92, 2.2, 0.14, 28, (px, pz) => px < -16.8 && Math.abs(pz - 15.5) < 1.35);
  }

  private buildArchitecture() {
    const ashlarTex = this.tex.ashlarStone();
    const ashlarBump = this.tex.ashlarStoneBump();
    const adobeTex = this.tex.adobePlinth();
    const adobeBump = this.tex.adobePlinthBump();
    const stuccoTex = this.tex.stucco();
    const stuccoBump = this.tex.stuccoBump();
    const narraTex = this.tex.narraWood();
    const narraBump = this.tex.narraWoodBump();
    const goldTex = this.tex.hammeredGold();
    const goldBump = this.tex.hammeredGoldBump();

    const stM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: ashlarTex,
        bumpMap: ashlarBump,
        color: 0xffffff,
        roughness: 0.7,
      }),
      0.055
    );
    const plinthM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: adobeTex,
        bumpMap: adobeBump,
        color: 0xffffff,
        roughness: 0.82,
      }),
      0.09
    );
    const timberM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: narraTex,
        bumpMap: narraBump,
        color: 0xc29a82,
        roughness: 0.64,
      }),
      0.055
    );
    const gdM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: goldTex,
        bumpMap: goldBump,
        color: 0xe6c356,
        emissive: 0xa8731a,
        emissiveIntensity: 0.68,
        metalness: 0.8,
        roughness: 0.25,
      }),
      0.035
    );
    const obM = new THREE.MeshStandardMaterial({
      color: 0xfff9e2,
      emissive: 0xffd275,
      emissiveIntensity: 1.9,
    });
    const rfM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: this.tex.roofTile(),
        bumpMap: this.tex.roofTileBump(),
        roughnessMap: this.tex.roofTileRoughness(),
        color: 0xffffff,
        roughness: 0.72,
      }),
      0.105
    );
    const wdM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: narraTex,
        bumpMap: narraBump,
        roughnessMap: this.tex.narraWoodRoughness(),
        color: 0xf2cfb2,
        roughness: 0.76,
      }),
      0.068
    );
    const marM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: stuccoTex,
        bumpMap: stuccoBump,
        color: 0x7c1d2e,
        roughness: 0.54,
      }),
      0.04
    );
    const wnM = new THREE.MeshStandardMaterial({
      color: 0xffeba8,
      emissive: 0xffb03b,
      emissiveIntensity: 1.7,
    });
    const capizTex = this.tex.capizWindow();
    const capizWinMat = this.regBump(
      new THREE.MeshStandardMaterial({
        map: capizTex,
        emissiveMap: capizTex,
        bumpMap: this.tex.capizBump(),
        emissive: 0xffc666,
        emissiveIntensity: 1.32,
        roughness: 0.14,
        metalness: 0.14,
        envMapIntensity: 1.65,
      }),
      0.045
    );
    const pbrLib = getRealisticMaterialLibrary(this.maxAniso);
    const archGlassMat = pbrLib.createReflectiveGlass({
      tint: 0x2a3f59,
      emissive: 0xffc46b,
      emissiveIntensity: 0.34,
      transparent: true,
      opacity: 0.56,
    });
    const brickM = new THREE.MeshStandardMaterial({
      map: pbrLib.brick.map,
      normalMap: pbrLib.brick.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: pbrLib.brick.roughnessMap,
      color: 0xe6c8b6,
      roughness: 0.88,
    });
    const recessBackM = new THREE.MeshStandardMaterial({
      color: 0x161210,
      roughness: 0.92,
    });

    // Shared Filipino Heritage Bahay-na-Bato Architectural Detail Helpers (physically recessed windows + sky-reflective glass)
    const addFramedCapizWindow = (
      parent: THREE.Object3D,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      ry = 0,
      withShutters = false
    ) => {
      const wg = new THREE.Group();
      wg.position.set(x, y, z);
      wg.rotation.y = ry;

      const frameT = 0.105;
      const frameD = 0.19;
      // Recessed backing cavity + glowing Capiz lattice set back inside deep timber surround
      const backing = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h + 0.04, 0.04), recessBackM);
      backing.position.z = 0.015;
      wg.add(backing);

      const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), capizWinMat);
      pane.position.z = 0.042;
      wg.add(pane);

      // Exterior reflective glass glazing pane catching procedural sky-dome PMREM highlights
      const glaze = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, h - 0.04), archGlassMat);
      glaze.position.z = 0.068;
      wg.add(glaze);

      // Raised timber mullions dividing the recessed window bay
      const vMullion = new THREE.Mesh(new THREE.BoxGeometry(0.045, h, 0.05), timberM);
      vMullion.position.set(0, 0, 0.082);
      wg.add(vMullion);
      const hMullion = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, 0.05), timberM);
      hMullion.position.set(0, h * 0.14, 0.082);
      wg.add(hMullion);

      // Deep beveled header lintel & gold crown molding
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(w + frameT * 2.5, frameT * 1.35, frameD), timberM);
      topBar.position.set(0, h * 0.5 + frameT * 0.55, 0.075);
      wg.add(topBar);
      const crownCornice = new THREE.Mesh(new THREE.BoxGeometry(w + frameT * 3.1, 0.065, frameD + 0.07), stM);
      crownCornice.position.set(0, h * 0.5 + frameT * 1.32, 0.095);
      wg.add(crownCornice);
      const goldTrim = new THREE.Mesh(new THREE.BoxGeometry(w + frameT * 1.9, 0.045, frameD + 0.04), gdM);
      goldTrim.position.set(0, h * 0.5 + frameT * 1.12, 0.085);
      wg.add(goldTrim);
      // Projecting beveled stone & timber sill ledge
      const sill = new THREE.Mesh(new THREE.BoxGeometry(w + frameT * 3.2, frameT * 1.25, frameD + 0.1), stM);
      sill.position.set(0, -h * 0.5 - frameT * 0.48, 0.095);
      wg.add(sill);
      // Deep recessed left & right window jambs
      for (const sx of [-1, 1]) {
        const jamb = new THREE.Mesh(new THREE.BoxGeometry(frameT, h + frameT, frameD), timberM);
        jamb.position.set(sx * (w * 0.5 + frameT * 0.45), 0, 0.075);
        wg.add(jamb);
        if (withShutters) {
          const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.24, h * 0.96, 0.07), timberM);
          shutter.position.set(sx * (w * 0.5 + frameT + 0.15), 0, 0.06);
          wg.add(shutter);
          const slatAcc = new THREE.Mesh(new THREE.BoxGeometry(0.15, h * 0.84, 0.085), wdM);
          slatAcc.position.set(sx * (w * 0.5 + frameT + 0.15), 0, 0.065);
          wg.add(slatAcc);
        }
      }
      parent.add(wg);
    };

    const addWallSconce = (parent: THREE.Object3D, x: number, y: number, z: number, ry = 0) => {
      const sc = new THREE.Group();
      sc.position.set(x, y, z);
      sc.rotation.y = ry;
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.05), timberM);
      plate.position.set(0, 0, 0.02);
      sc.add(plate);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.22), gdM);
      arm.position.set(0, -0.02, 0.12);
      sc.add(arm);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 6), obM);
      bulb.position.set(0, 0.06, 0.21);
      sc.add(bulb);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.1, 6), timberM);
      cap.position.set(0, 0.17, 0.21);
      sc.add(cap);
      parent.add(sc);
    };

    const addEavesBrackets = (
      parent: THREE.Object3D,
      w: number,
      d: number,
      y: number,
      countX: number,
      countZ: number
    ) => {
      for (let i = 0; i < countX; i++) {
        const bx = countX === 1 ? 0 : THREE.MathUtils.lerp(-w * 0.44, w * 0.44, i / (countX - 1));
        for (const sz of [-1, 1]) {
          const brk = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.26, 0.34), timberM);
          brk.position.set(bx, y, sz * (d * 0.5 + 0.12));
          brk.rotation.x = sz * 0.38;
          parent.add(brk);
        }
      }
      for (let i = 0; i < countZ; i++) {
        const bz = countZ === 1 ? 0 : THREE.MathUtils.lerp(-d * 0.4, d * 0.4, i / (countZ - 1));
        for (const sx of [-1, 1]) {
          const brk = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.11), timberM);
          brk.position.set(sx * (w * 0.5 + 0.12), y, bz);
          brk.rotation.z = -sx * 0.38;
          parent.add(brk);
        }
      }
    };

    const addRoofFinial = (parent: THREE.Object3D, x: number, y: number, z: number, s = 1) => {
      const fn = new THREE.Group();
      fn.position.set(x, y, z);
      fn.scale.setScalar(s);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.18, 8), gdM);
      base.position.y = 0.08;
      fn.add(base);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), gdM);
      orb.position.y = 0.26;
      fn.add(orb);
      const needle = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.52, 6), gdM);
      needle.position.y = 0.62;
      fn.add(needle);
      parent.add(fn);
    };

    const addArchBrackets = (parent: THREE.Object3D, halfSpan: number, y: number, z = 0) => {
      for (const sx of [-1, 1]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.18), timberM);
        strut.position.set(sx * (halfSpan - 0.34), y - 0.28, z);
        strut.rotation.z = sx * 0.72;
        parent.add(strut);
        const accent = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.58, 0.22), gdM);
        accent.position.set(sx * (halfSpan - 0.34), y - 0.28, z);
        accent.rotation.z = sx * 0.72;
        parent.add(accent);
      }
    };

    // 1. Tarangkahan ng San Pedro (Bottom Center)
    const arch = new THREE.Group();
    arch.position.set(0, 0, 44);
    for (const s of [-1, 1]) {
      const px = s * 5.2;
      // Stepped adobe stone footing & gold base collar
      const footing = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.38, 3.55), plinthM);
      footing.position.set(px, 0.19, 0);
      footing.receiveShadow = true;
      arch.add(footing);

      const b1 = new THREE.Mesh(new THREE.BoxGeometry(3.05, 0.65, 3.05), stM);
      b1.position.set(px, 0.65, 0);
      b1.castShadow = true;
      arch.add(b1);

      const baseCollar = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.2, 2.15), gdM);
      baseCollar.position.set(px, 1.06, 0);
      arch.add(baseCollar);

      const sh = new THREE.Mesh(new THREE.BoxGeometry(1.75, 9.2, 1.75), stM);
      sh.position.set(px, 5.55, 0);
      sh.castShadow = true;
      arch.add(sh);

      // Carved dark-timber corner flutes & mid-height belt cornice on main pillars
      for (const cx of [-0.82, 0.82]) {
        for (const cz of [-0.82, 0.82]) {
          const flute = new THREE.Mesh(new THREE.BoxGeometry(0.16, 8.6, 0.16), plinthM);
          flute.position.set(px + cx, 5.5, cz);
          arch.add(flute);
        }
      }
      const midBand = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.22, 2.04), gdM);
      midBand.position.set(px, 4.95, 0);
      arch.add(midBand);

      const ks = new THREE.Mesh(new THREE.BoxGeometry(0.32, 6.2, 1.88), gdM);
      ks.position.set(px, 5.5, 0);
      arch.add(ks);

      const kr = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.08, 7, 14), gdM);
      kr.position.set(px, 8.8, 0.94);
      arch.add(kr);

      // Molded stone & antique-gold pillar capital cornice beneath glowing orb
      const capStone = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.34, 2.22), stM);
      capStone.position.set(px, 10.12, 0);
      arch.add(capStone);
      const capGold = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.16, 2.42), gdM);
      capGold.position.set(px, 10.36, 0);
      arch.add(capGold);

      const ob = new THREE.Mesh(new THREE.SphereGeometry(0.88, 12, 10), obM);
      ob.position.set(px, 11.2, 0);
      arch.add(ob);
      this.glow(arch, px, 11.2, 0, 5.5);

      // Wrought-gold inner pillar lantern scroll bracket & hanging lamp (Eco-scalable LOD)
      const scGroup = new THREE.Group();
      scGroup.position.set(px - s * 0.94, 5.85, 0);
      const scArm = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.1), gdM);
      scArm.position.x = -s * 0.26;
      scGroup.add(scArm);
      const scBrace = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.07, 0.08), gdM);
      scBrace.position.set(-s * 0.22, -0.22, 0);
      scBrace.rotation.z = s * 0.68;
      scGroup.add(scBrace);
      const scCap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.2, 6), gdM);
      scCap.position.set(-s * 0.52, -0.1, 0);
      scGroup.add(scCap);
      const scOrb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), obM);
      scOrb.position.set(-s * 0.52, -0.32, 0);
      scGroup.add(scOrb);
      this.addDetail(arch, scGroup);

      // Twin Sculpted Rooster Pedestals (Kambal na Tandang)
      const pedZ = 1.9;
      const pedFoot = new THREE.Mesh(new THREE.BoxGeometry(4.05, 0.38, 3.55), plinthM);
      pedFoot.position.set(s * 7.5, 0.19, pedZ);
      pedFoot.receiveShadow = true;
      arch.add(pedFoot);

      const pedCollar = new THREE.Mesh(new THREE.BoxGeometry(3.72, 0.16, 3.22), gdM);
      pedCollar.position.set(s * 7.5, 0.44, pedZ);
      arch.add(pedCollar);

      const ped = new THREE.Mesh(new THREE.BoxGeometry(3.45, 1.85, 2.95), stM);
      ped.position.set(s * 7.5, 1.38, pedZ);
      ped.castShadow = true;
      arch.add(ped);

      // Stepped stone corner quoins & gilded heraldic ring on rooster pedestals
      const pedDetail = new THREE.Group();
      for (const qx of [-1.66, 1.66]) {
        for (const qz of [-1.42, 1.42]) {
          for (let qi = 0; qi < 3; qi++) {
            const quoin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.28), plinthM);
            quoin.position.set(s * 7.5 + qx, 0.72 + qi * 0.58, pedZ + qz);
            pedDetail.add(quoin);
          }
        }
      }
      const heraldRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.045, 6, 16), gdM);
      heraldRing.position.set(s * 7.5, 1.38, pedZ + 1.56);
      pedDetail.add(heraldRing);
      this.addDetail(arch, pedDetail);

      // Recessed Royal Maroon & Gold heraldic relief plaques on front and outer pedestal faces
      const frontPlaque = new THREE.Mesh(new THREE.BoxGeometry(2.45, 1.15, 0.1), marM);
      frontPlaque.position.set(s * 7.5, 1.38, pedZ + 1.48);
      arch.add(frontPlaque);
      const frontPlaqueTrim = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.92, 0.13), gdM);
      frontPlaqueTrim.position.set(s * 7.5, 1.38, pedZ + 1.49);
      arch.add(frontPlaqueTrim);
      const frontPlaqueCenter = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.72, 0.15), marM);
      frontPlaqueCenter.position.set(s * 7.5, 1.38, pedZ + 1.5);
      arch.add(frontPlaqueCenter);
      const frontCrestStud = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), gdM);
      frontCrestStud.position.set(s * 7.5, 1.38, pedZ + 1.58);
      arch.add(frontCrestStud);

      const sidePlaque = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 2.0), marM);
      sidePlaque.position.set(s * (7.5 + 1.73), 1.38, pedZ);
      arch.add(sidePlaque);
      const sideCrestStud = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), gdM);
      sideCrestStud.position.set(s * (7.5 + 1.79), 1.38, pedZ);
      arch.add(sideCrestStud);

      // Molded antique-gold cornice beneath glowing pedestal rim
      const pedCornice = new THREE.Mesh(new THREE.BoxGeometry(3.82, 0.18, 3.32), gdM);
      pedCornice.position.set(s * 7.5, 2.24, pedZ);
      arch.add(pedCornice);

      const rim = new THREE.Mesh(new THREE.BoxGeometry(3.65, 0.18, 3.15), obM);
      rim.position.set(s * 7.5, 2.39, pedZ);
      arch.add(rim);

      const r = makeRooster(1.36, false);
      r.position.set(s * 7.5, 2.48, pedZ);
      r.rotation.y = s === -1 ? Math.PI : 0;
      arch.add(r);
    }

    const sp = new THREE.Shape();
    sp.moveTo(-5, 6.4);
    sp.quadraticCurveTo(0, 8.3, 5, 6.4);
    sp.lineTo(5, 9.0);
    sp.quadraticCurveTo(0, 10.9, -5, 9.0);
    sp.closePath();
    const bGeo = new THREE.ExtrudeGeometry(sp, {
      depth: 1.36,
      bevelEnabled: true,
      bevelThickness: 0.1,
      bevelSize: 0.1,
      bevelSegments: 2,
    });
    bGeo.translate(0, 0, -0.68);
    const br = new THREE.Mesh(bGeo, stM);
    br.castShadow = true;
    arch.add(br);

    // 7 Sculpted stone voussoir keystone blocks curving along the underside of the Welcome Arch bridge
    const voussoirGroup = new THREE.Group();
    for (let vi = 0; vi < 7; vi++) {
      const t = (vi + 0.5) / 7;
      const omt = 1 - t;
      const vx = omt * omt * -4.6 + 2 * omt * t * 0 + t * t * 4.6;
      const vy = omt * omt * 6.45 + 2 * omt * t * 8.32 + t * t * 6.45;
      const isCenter = vi === 3;
      const vBlock = new THREE.Mesh(
        new THREE.BoxGeometry(isCenter ? 0.58 : 0.44, isCenter ? 0.62 : 0.44, 1.56),
        isCenter ? gdM : plinthM
      );
      vBlock.position.set(vx, vy - 0.08, 0);
      vBlock.rotation.z = -(t - 0.5) * 0.55;
      voussoirGroup.add(vBlock);
    }
    this.addDetail(arch, voussoirGroup);

    // Ornate antique-gold bridge crest finial & horizontal trim bars framing header plaques
    addRoofFinial(arch, 0, 10.02, 0, 1.35);
    const aTex = this.tex.arch();
    const aMat = new THREE.MeshStandardMaterial({
      map: aTex,
      emissiveMap: aTex,
      emissive: 0xffe29e,
      emissiveIntensity: 0.82,
    });
    for (const z of [0.8, -0.8]) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 2.1), aMat);
      pl.position.set(0, 8.45, z);
      if (z < 0) pl.rotation.y = Math.PI;
      arch.add(pl);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.11, 0.12), gdM);
      topBar.position.set(0, 9.54, z * 0.96);
      arch.add(topBar);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.11, 0.12), gdM);
      botBar.position.set(0, 7.36, z * 0.96);
      arch.add(botBar);
    }

    // Radiant 8-pointed golden-orange sunburst emblem in arch opening
    const sb = new THREE.Group();
    sb.position.set(0, 5.45, 0);
    const co = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 0.9, 0.3, 14),
      new THREE.MeshStandardMaterial({
        color: 0xff4f12,
        emissive: 0xff3e08,
        emissiveIntensity: 1.9,
      })
    );
    co.rotation.x = Math.PI / 2;
    sb.add(co);
    const ryM = new THREE.MeshStandardMaterial({
      color: 0xffd275,
      emissive: 0xff931a,
      emissiveIntensity: 2.0,
    });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const ray = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.32, 4), ryM);
      ray.position.set(Math.cos(a) * 1.25, Math.sin(a) * 1.25, 0);
      ray.rotation.z = a - Math.PI / 2;
      sb.add(ray);
    }
    this.glow(sb, 0, 0, 0.25, 5.8, this.gFire);
    arch.add(sb);
    this.sunburst = sb;

    const al = new THREE.PointLight(0xffc25c, 18.0, 32, 0.55);
    al.position.set(0, 7.2, 2.8);
    arch.add(al);
    this.scene.add(arch);

    const wlM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: stuccoTex,
        bumpMap: stuccoBump,
        color: 0xf7e7ca,
        roughness: 0.78,
      }),
      0.048
    );

    // 1B. Takilya ng San Pedro (Twin Bahay-na-Bato Ticket Booth Plaza & Brass Turnstiles before Entrance Arch)
    this.ticketBooth = buildTicketBoothPlaza(
      {
        stM,
        plinthM,
        timberM,
        marM,
        gdM,
        obM,
        wlM,
        cobbleM: this.cobbleMat,
        curbM: this.curbMat,
        gGold: this.gGold,
        gEmer: this.gEmer,
        addRoofFinial,
        addGlow: (p, x, y, z, s, m, opt) => this.glow(p, x, y, z, s, m, opt),
      },
      this.collisionWorld
    );
    // TicketBoothBuilder already marks only its animated cashiers, turnstile rotors, lamps & hitbox dynamic
    this.scene.add(this.ticketBooth.group);

    // 2. Dap-ay Feast Hall (Center Hub — Bahay-na-Bato Grand Pavilion) + Umbrella Dining Tables
    const hall = new THREE.Group();
    hall.position.set(0, 0, -2);

    // Stone zaguan foundation plinth & compact 2-step front entrance threshold (clears guest waypoints at local z=3.9)
    const hallPlinth = new THREE.Mesh(new THREE.BoxGeometry(14.3, 0.56, 7.1), plinthM);
    hallPlinth.position.y = 0.28;
    hallPlinth.receiveShadow = true;
    hall.add(hallPlinth);
    const step1 = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.18, 0.52), plinthM);
    step1.position.set(0, 0.09, 3.46);
    hall.add(step1);
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.34, 0.28), stM);
    step2.position.set(0, 0.17, 3.34);
    hall.add(step2);

    const hb = new THREE.Mesh(new THREE.BoxGeometry(13.6, 3.8, 6.4), wlM);
    hb.position.y = 2.15;
    hb.castShadow = true;
    hall.add(hb);

    // Waist belt-course molding, upper eaves frieze & gold trim wrapping all 4 walls
    const hallBelt = new THREE.Mesh(new THREE.BoxGeometry(13.88, 0.16, 6.68), timberM);
    hallBelt.position.y = 1.12;
    hall.add(hallBelt);
    const hallFrieze = new THREE.Mesh(new THREE.BoxGeometry(13.94, 0.24, 6.74), timberM);
    hallFrieze.position.y = 3.96;
    hall.add(hallFrieze);
    const hallGoldBand = new THREE.Mesh(new THREE.BoxGeometry(14.04, 0.08, 6.84), gdM);
    hallGoldBand.position.y = 4.12;
    hall.add(hallGoldBand);

    // Corner & bay-divider dark-timber pilasters
    for (const px of [-6.74, -3.86, -1.28, 1.28, 3.86, 6.74]) {
      for (const sz of [-3.18, 3.18]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.86, 0.22), timberM);
        pil.position.set(px, 2.15, sz);
        hall.add(pil);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.3), gdM);
        cap.position.set(px, 3.88, sz);
        hall.add(cap);
      }
    }
    for (const sx of [-6.76, 6.76]) {
      const sidePil = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.86, 0.24), timberM);
      sidePil.position.set(sx, 2.15, 0);
      hall.add(sidePil);
    }

    // Front & rear central portals + backlit Capiz mullion windows with persiana shutters
    for (const sz of [1, -1]) {
      const faceZ = sz * 3.21;
      const faceRy = sz > 0 ? 0 : Math.PI;
      // Central grand doorway portal
      const door = new THREE.Mesh(new THREE.PlaneGeometry(1.88, 2.42), capizWinMat);
      door.position.set(0, 1.62, faceZ + sz * 0.02);
      door.rotation.y = faceRy;
      hall.add(door);
      for (const dx of [-1.02, 1.02]) {
        const dj = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.55, 0.18), timberM);
        dj.position.set(dx, 1.66, faceZ + sz * 0.04);
        hall.add(dj);
      }
      const dHeader = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.22, 0.24), timberM);
      dHeader.position.set(0, 2.94, faceZ + sz * 0.06);
      hall.add(dHeader);
      const dGold = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.09, 0.28), gdM);
      dGold.position.set(0, 3.08, faceZ + sz * 0.07);
      hall.add(dGold);

      // Flanking warm brass wall sconces beside central entrance
      addWallSconce(hall, -1.32, 2.48, faceZ, faceRy);
      addWallSconce(hall, 1.32, 2.48, faceZ, faceRy);

      // 4 Bay Capiz windows with shutters
      for (const i of [-2, -1, 1, 2]) {
        addFramedCapizWindow(hall, i * 2.55, 2.15, faceZ, 1.32, 1.65, faceRy, true);
      }
    }
    // Side wall Capiz windows on East & West facades
    for (const sx of [-1, 1]) {
      for (const bz of [-1.52, 1.52]) {
        addFramedCapizWindow(hall, sx * 6.81, 2.15, bz, 1.42, 1.62, sx > 0 ? Math.PI / 2 : -Math.PI / 2, true);
      }
    }

    // Classic Filipino Bahay-na-Bato Straight Four-Slope Hip Roof (Level, Square & Flat-Eaved)
    // Generates 4 crisp flat planar terracotta roof slopes with zero corner lift and distortion-free horizontal tile UVs
    const buildStraightHipRoof = (
      baseHx: number,
      baseHz: number,
      topHx: number,
      topHz: number,
      height: number,
      rings = 4,
      uSegs = 6
    ): THREE.BufferGeometry => {
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];

      const sideRuns = [baseHz - topHz, baseHx - topHx, baseHz - topHz, baseHx - topHx];
      const tileW = 3.2;
      const tileH = 2.1;
      let vertOffset = 0;

      for (let side = 0; side < 4; side++) {
        const slopeLen = Math.hypot(Math.max(0.01, sideRuns[side]), height);
        for (let r = 0; r <= rings; r++) {
          const s = r / rings;
          const hx = THREE.MathUtils.lerp(baseHx, topHx, s);
          const hz = THREE.MathUtils.lerp(baseHz, topHz, s);
          const y = height * s;
          const halfSpan = side === 0 || side === 2 ? hx : hz;

          for (let c = 0; c <= uSegs; c++) {
            const u = (c / uSegs) * 2 - 1; // [-1, 1]
            let px = 0;
            let pz = 0;
            if (side === 0) {
              px = u * hx;
              pz = hz;
            } else if (side === 1) {
              px = hx;
              pz = -u * hz;
            } else if (side === 2) {
              px = -u * hx;
              pz = -hz;
            } else {
              px = -hx;
              pz = u * hz;
            }
            positions.push(px, y, pz);
            // World-proportional UVs keep horizontal clay tile courses straight across the trapezoid
            uvs.push((u * halfSpan) / tileW + 0.5, (s * slopeLen) / tileH);
          }
        }

        const stride = uSegs + 1;
        for (let r = 0; r < rings; r++) {
          for (let c = 0; c < uSegs; c++) {
            const i00 = vertOffset + r * stride + c;
            const i10 = i00 + 1;
            const i01 = i00 + stride;
            const i11 = i01 + 1;
            indices.push(i00, i10, i11, i00, i11, i01);
          }
        }
        vertOffset += (rings + 1) * stride;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    };

    // Level flat wood soffit, crisp horizontal dark-timber fascia, gold drip molding & straight diagonal hip-ridge caps
    const addStraightHipRoofTrim = (
      parent: THREE.Group,
      baseHx: number,
      baseHz: number,
      topHx: number,
      topHz: number,
      height: number,
      fasciaH: number,
      hipSize: number
    ) => {
      // 1. Flat level warm-wood underside soffit ceiling (clean & solid when viewed from beneath in Walk Mode)
      const soffit = new THREE.Mesh(
        new THREE.BoxGeometry(baseHx * 2 - 0.08, 0.08, baseHz * 2 - 0.08),
        wdM
      );
      soffit.position.y = -0.02;
      parent.add(soffit);

      // 2. Crisp horizontal perimeter dark-timber fascia boards + antique-gold eaves drip trim (level at every corner)
      const trimThick = 0.14;
      const goldH = Math.max(0.05, fasciaH * 0.34);
      for (const sz of [-1, 1]) {
        const fasciaFB = new THREE.Mesh(
          new THREE.BoxGeometry(baseHx * 2 + trimThick, fasciaH, trimThick),
          timberM
        );
        fasciaFB.position.set(0, -fasciaH * 0.35, sz * baseHz);
        parent.add(fasciaFB);

        const goldFB = new THREE.Mesh(
          new THREE.BoxGeometry(baseHx * 2 + trimThick + 0.06, goldH, trimThick + 0.05),
          gdM
        );
        goldFB.position.set(0, 0.04, sz * baseHz);
        parent.add(goldFB);
      }
      for (const sx of [-1, 1]) {
        const fasciaLR = new THREE.Mesh(
          new THREE.BoxGeometry(trimThick, fasciaH, baseHz * 2 + trimThick),
          timberM
        );
        fasciaLR.position.set(sx * baseHx, -fasciaH * 0.35, 0);
        parent.add(fasciaLR);

        const goldLR = new THREE.Mesh(
          new THREE.BoxGeometry(trimThick + 0.05, goldH, baseHz * 2 + trimThick + 0.06),
          gdM
        );
        goldLR.position.set(sx * baseHx, 0.04, 0);
        parent.add(goldLR);
      }

      // 3. Four straight diagonal antique-gold hip-ridge cap beams (no upward curve, no corner spires)
      const p0 = new THREE.Vector3();
      const p1 = new THREE.Vector3();
      const mid = new THREE.Vector3();
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          p0.set(sx * baseHx, 0.04, sz * baseHz);
          p1.set(sx * topHx, height + 0.04, sz * topHz);
          const len = p0.distanceTo(p1);
          mid.addVectors(p0, p1).multiplyScalar(0.5);

          const hipCap = new THREE.Mesh(new THREE.BoxGeometry(hipSize, hipSize * 0.85, len + 0.06), gdM);
          hipCap.position.copy(mid);
          hipCap.lookAt(p1);
          parent.add(hipCap);
        }
      }
    };

    // Flush dark-timber frieze collar & exposed wooden eaves brackets supporting the level soffit cleanly
    const hallRoofCollar = new THREE.Mesh(new THREE.BoxGeometry(13.56, 0.24, 6.36), timberM);
    hallRoofCollar.position.y = 4.2;
    hall.add(hallRoofCollar);
    addEavesBrackets(hall, 13.6, 6.4, 3.88, 7, 3);

    // Squared, Level Bahay-na-Bato Main Hip Roof Assembly (Zero Tilt, Zero Twist, Zero Lifted Corners)
    const roofGroup = new THREE.Group();
    roofGroup.position.set(0, 4.3, 0);
    roofGroup.rotation.set(0, 0, 0);

    const mainBaseHx = 8.45;
    const mainBaseHz = 4.95;
    const mainTopHx = 2.45;
    const mainTopHz = 1.2;
    const mainRoofH = 2.85;

    const mainRoofMesh = new THREE.Mesh(
      buildStraightHipRoof(mainBaseHx, mainBaseHz, mainTopHx, mainTopHz, mainRoofH, 4, 6),
      rfM
    );
    mainRoofMesh.castShadow = true;
    mainRoofMesh.receiveShadow = true;
    roofGroup.add(mainRoofMesh);

    addStraightHipRoofTrim(
      roofGroup,
      mainBaseHx,
      mainBaseHz,
      mainTopHx,
      mainTopHz,
      mainRoofH,
      0.22,
      0.16
    );

    // Elevated Bahay-na-Bato Ventilated Capiz Clerestory Cupola seated level and square on top of the main hip roof
    const cupola = new THREE.Group();
    cupola.position.set(0, mainRoofH - 0.02, 0);

    // Flared gold & maroon saddle base seals seamlessly against the upper roof ridge opening
    const cupCollar = new THREE.Mesh(
      new THREE.BoxGeometry(mainTopHx * 2.06, 0.2, mainTopHz * 2.1),
      gdM
    );
    cupCollar.position.y = 0.06;
    cupola.add(cupCollar);

    const hallCupPlinth = new THREE.Mesh(
      new THREE.BoxGeometry(mainTopHx * 1.92, 0.16, mainTopHz * 1.94),
      marM
    );
    hallCupPlinth.position.y = 0.22;
    cupola.add(hallCupPlinth);

    const cupW = mainTopHx * 1.78;
    const cupD = mainTopHz * 1.74;
    const cupH = 1.04;
    for (const cx of [-cupW * 0.48, 0, cupW * 0.48]) {
      for (const cz of [-cupD * 0.48, cupD * 0.48]) {
        const cPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, cupH, 0.16), timberM);
        cPost.position.set(cx, 0.3 + cupH * 0.5, cz);
        cupola.add(cPost);
        const cCap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.22), gdM);
        cCap.position.set(cx, 0.3 + cupH, cz);
        cupola.add(cCap);
      }
    }
    // Glowing backlit Capiz clerestory panes on all 4 cupola faces
    for (const sz of [-1, 1]) {
      const cWin = new THREE.Mesh(new THREE.PlaneGeometry(cupW * 0.9, cupH * 0.78), capizWinMat);
      cWin.position.set(0, 0.3 + cupH * 0.5, sz * (cupD * 0.49));
      if (sz < 0) cWin.rotation.y = Math.PI;
      cupola.add(cWin);
    }
    for (const sx of [-1, 1]) {
      const cSide = new THREE.Mesh(new THREE.PlaneGeometry(cupD * 0.86, cupH * 0.78), capizWinMat);
      cSide.position.set(sx * (cupW * 0.49), 0.3 + cupH * 0.5, 0);
      cSide.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      cupola.add(cSide);
    }

    // Upper cupola gilded cornice & matching straight flat-eave terracotta hip roof
    const cupRim = new THREE.Mesh(new THREE.BoxGeometry(cupW + 0.42, 0.14, cupD + 0.42), gdM);
    cupRim.position.y = 0.3 + cupH + 0.06;
    cupola.add(cupRim);

    const cupRoofGroup = new THREE.Group();
    cupRoofGroup.position.y = 0.3 + cupH + 0.14;
    const cupBaseHx = cupW * 0.65;
    const cupBaseHz = cupD * 0.76;
    const cupTopHx = 0.62;
    const cupTopHz = 0.06;
    const cupRoofH = 1.18;

    const cupRoofMesh = new THREE.Mesh(
      buildStraightHipRoof(cupBaseHx, cupBaseHz, cupTopHx, cupTopHz, cupRoofH, 3, 4),
      rfM
    );
    cupRoofMesh.castShadow = true;
    cupRoofGroup.add(cupRoofMesh);

    addStraightHipRoofTrim(
      cupRoofGroup,
      cupBaseHx,
      cupBaseHz,
      cupTopHx,
      cupTopHz,
      cupRoofH,
      0.14,
      0.1
    );

    // Clean straight horizontal Filipino heritage ridge cap & central brass finial crowning the cupola
    const cupCrest = new THREE.Mesh(new THREE.BoxGeometry(cupTopHx * 2 + 0.16, 0.14, 0.2), gdM);
    cupCrest.position.y = cupRoofH + 0.04;
    cupRoofGroup.add(cupCrest);
    addRoofFinial(cupRoofGroup, 0, cupRoofH + 0.12, 0, 0.78);

    cupola.add(cupRoofGroup);
    roofGroup.add(cupola);

    // Warm hanging eaves pendant lanterns suspended at a uniform level height from the flat wooden soffit
    const roofDetail = new THREE.Group();
    const lanternZ = mainBaseHz - 0.65;
    const soffitY = -0.05;
    for (const sz of [-1, 1]) {
      for (const lx of [-6.4, -2.8, 2.8, 6.4]) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.44, 5), gdM);
        rod.position.set(lx, soffitY - 0.21, sz * lanternZ);
        roofDetail.add(rod);
        const lCap = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.14, 6), timberM);
        lCap.position.set(lx, soffitY - 0.43, sz * lanternZ);
        roofDetail.add(lCap);
        const lOrb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), obM);
        lOrb.position.set(lx, soffitY - 0.59, sz * lanternZ);
        roofDetail.add(lOrb);
      }
    }
    this.addDetail(roofGroup, roofDetail);
    hall.add(roofGroup);

    // Front plinth heritage balustrade rails, illuminated pier urns & calado fretwork (Eco LOD)
    const hallDetail = new THREE.Group();
    // Front plinth heritage balustrade rails & 4 illuminated stone corner/entrance pier urns (clears guest waypoints at z=3.9)
    for (const side of [-1, 1]) {
      const railLen = 4.95;
      const railX = side * 4.35;
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(railLen, 0.1, 0.16), timberM);
      topRail.position.set(railX, 1.04, 3.44);
      hallDetail.add(topRail);
      const railGold = new THREE.Mesh(new THREE.BoxGeometry(railLen, 0.05, 0.18), gdM);
      railGold.position.set(railX, 1.11, 3.44);
      hallDetail.add(railGold);
      for (let bi = 0; bi < 8; bi++) {
        const bx = side * THREE.MathUtils.lerp(2.15, 6.55, bi / 7);
        const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.48, 6), gdM);
        bal.position.set(bx, 0.78, 3.44);
        hallDetail.add(bal);
      }
      for (const px of [1.78, 6.92]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.68, 0.42), stM);
        pier.position.set(side * px, 0.88, 3.44);
        hallDetail.add(pier);
        const pierCap = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.5), gdM);
        pierCap.position.set(side * px, 1.24, 3.44);
        hallDetail.add(pierCap);
        const urnGlow = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), obM);
        urnGlow.position.set(side * px, 1.44, 3.44);
        hallDetail.add(urnGlow);
      }
    }
    for (let fi = -5; fi <= 5; fi++) {
      for (const sz of [-1, 1]) {
        const dia = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), gdM);
        dia.scale.set(1.1, 0.85, 0.45);
        dia.position.set(fi * 1.18, 3.84, sz * 3.32);
        hallDetail.add(dia);
      }
    }
    this.addDetail(hall, hallDetail);

    // Ornate Illuminated Heritage Marquee Sign tucked cleanly beneath the overhanging tilted eaves
    const dpFrame = new THREE.Mesh(new THREE.BoxGeometry(5.54, 0.98, 0.16), gdM);
    dpFrame.position.set(0, 3.66, 3.38);
    hall.add(dpFrame);
    const dpBack = new THREE.Mesh(new THREE.BoxGeometry(5.38, 0.88, 0.18), timberM);
    dpBack.position.set(0, 3.66, 3.4);
    hall.add(dpBack);
    const dpT = this.tex.sign('DAP-AY FEAST HALL');
    const dpS = new THREE.Mesh(
      new THREE.PlaneGeometry(5.16, 0.78),
      new THREE.MeshStandardMaterial({
        map: dpT,
        emissiveMap: dpT,
        emissive: 0xffdf8c,
        emissiveIntensity: 0.82,
      })
    );
    dpS.position.set(0, 3.66, 3.5);
    hall.add(dpS);
    this.glow(hall, 0, 2.8, 4.2, 8.6);

    const hl = new THREE.PointLight(0xffb347, 17.5, 28, 0.55);
    hl.position.set(0, 3.8, 5.6);
    hall.add(hl);
    this.scene.add(hall);

    const tbls: [number, number][] = [
      [-6.5, 4.0],
      [-3.2, 4.3],
      [3.2, 4.3],
      [6.5, 4.0],
      [-7.2, 7.2],
      [-3.8, 7.6],
      [3.8, 7.6],
      [7.2, 7.2],
      [-4.5, 10.2],
      [0, 10.5],
      [4.5, 10.2],
    ];
    const canI = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1.48, 0.56, 8),
      new THREE.MeshStandardMaterial({ color: 0x1b4332, roughness: 0.72 }),
      tbls.length
    );
    const polI = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.06, 0.08, 2.35, 6),
      gdM,
      tbls.length
    );
    const topI = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.84, 0.84, 0.1, 8),
      wdM,
      tbls.length
    );
    const finI = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.11, 6, 6),
      gdM,
      tbls.length
    );
    const lampRingI = new THREE.InstancedMesh(
      new THREE.TorusGeometry(0.32, 0.04, 5, 10),
      obM,
      tbls.length
    );
    tbls.forEach(([x, z], i) => {
      this._d.rotation.set(0, 0, 0);
      this._d.scale.set(1, 1, 1);
      this._d.position.set(x, 2.52, z);
      this._d.updateMatrix();
      canI.setMatrixAt(i, this._d.matrix);
      this._d.position.set(x, 1.32, z);
      this._d.updateMatrix();
      polI.setMatrixAt(i, this._d.matrix);
      this._d.position.set(x, 0.9, z);
      this._d.updateMatrix();
      topI.setMatrixAt(i, this._d.matrix);
      this._d.position.set(x, 2.86, z);
      this._d.updateMatrix();
      finI.setMatrixAt(i, this._d.matrix);
      this._d.rotation.set(Math.PI / 2, 0, 0);
      this._d.position.set(x, 2.24, z);
      this._d.updateMatrix();
      lampRingI.setMatrixAt(i, this._d.matrix);
    });
    [canI, polI, topI, finI, lampRingI].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      this.scene.add(m);
    });

    // 2B. Sculpted Filipino Feast Spreads (West & East Veranda Stalls + 11 Courtyard Tables + Steam & Embers)
    this.feastHallFood = buildFeastHallFood({
      scene: this.scene,
      tables: tbls,
      collisionWorld: this.collisionWorld,
      addGlow: (p, x, y, z, s, m, o) => this.glow(p, x, y, z, s, m, o),
      gFire: this.gFire,
      gGold: this.gGold,
      timberMat: timberM,
      goldMat: gdM,
      maxAniso: this.renderer.capabilities.getMaxAnisotropy(),
    });

    // 3. Sunrise Hub Pavilion (Grand 360° Filipino Heritage Solar Rotunda Pavilion behind Feast Hall)
    const sh = new THREE.Group();
    sh.position.set(0, 0, -24);
    const sRy = new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffc440,
      emissiveIntensity: 1.55,
      metalness: 0.35,
      roughness: 0.24,
    });
    const domeMarM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: stuccoTex,
        bumpMap: stuccoBump,
        color: 0x6f1628,
        roughness: 0.48,
        metalness: 0.18,
      }),
      0.04
    );

    // 3A. Full 360° Multi-Tiered Stone Podium, Gold Step Nosings & Ceremonial Front Staircase
    const sPod1 = new THREE.Mesh(new THREE.CylinderGeometry(6.72, 7.04, 0.36, 32), plinthM);
    sPod1.position.y = 0.18;
    sPod1.receiveShadow = true;
    sh.add(sPod1);
    const sPodRing1 = new THREE.Mesh(new THREE.CylinderGeometry(6.75, 6.8, 0.08, 32), gdM);
    sPodRing1.position.y = 0.38;
    sh.add(sPodRing1);

    const sPod2 = new THREE.Mesh(new THREE.CylinderGeometry(6.32, 6.46, 0.32, 32), stM);
    sPod2.position.y = 0.54;
    sPod2.receiveShadow = true;
    sh.add(sPod2);
    const sPodRing2 = new THREE.Mesh(new THREE.CylinderGeometry(6.36, 6.4, 0.07, 32), gdM);
    sPodRing2.position.y = 0.71;
    sh.add(sPodRing2);

    // 3-Step Ceremonial Front Approach Staircase (stays <= local z=6.52, clear of North Spoke walker turn-around at 6.6)
    for (let st = 0; st < 3; st++) {
      const sw = 4.4 - st * 0.28;
      const step = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.22, 0.36), st === 0 ? plinthM : stM);
      step.position.set(0, 0.11 + st * 0.21, 6.32 - st * 0.26);
      step.receiveShadow = true;
      sh.add(step);
    }
    for (const sx of [-2.26, 2.26]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.86, 0.96), plinthM);
      cheek.position.set(sx, 0.43, 6.08);
      sh.add(cheek);
      const cheekCap = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.1, 1.04), gdM);
      cheekCap.position.set(sx, 0.88, 6.08);
      sh.add(cheekCap);
      const bolOrb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), obM);
      bolOrb.position.set(sx, 1.12, 6.26);
      sh.add(bolOrb);
      this.glow(sh, sx, 1.12, 6.26, 2.4, this.gGold, true);
    }

    // 3B. Vertical Inner Sanctuary Rotunda Drum (zero-clipping flush cylindrical gallery walls)
    const innerDrum = new THREE.Mesh(new THREE.CylinderGeometry(4.65, 4.65, 3.86, 28), wlM);
    innerDrum.position.y = 2.62;
    innerDrum.castShadow = true;
    innerDrum.receiveShadow = true;
    sh.add(innerDrum);

    const drumDado = new THREE.Mesh(new THREE.CylinderGeometry(4.74, 4.78, 0.74, 28), timberM);
    drumDado.position.y = 1.06;
    sh.add(drumDado);
    const drumBelt = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, 0.1, 28), gdM);
    drumBelt.position.y = 1.46;
    sh.add(drumBelt);
    const drumFrieze = new THREE.Mesh(new THREE.CylinderGeometry(4.76, 4.74, 0.56, 28), marM);
    drumFrieze.position.y = 4.24;
    sh.add(drumFrieze);
    const drumCrown = new THREE.Mesh(new THREE.CylinderGeometry(4.88, 4.84, 0.14, 28), gdM);
    drumCrown.position.y = 4.54;
    sh.add(drumCrown);

    // 6 Tall Arched Backlit Capiz Ventanilla Windows mounted flush around the vertical Inner Sanctuary Drum
    const alcoveAngles = [-2.22, -1.42, -0.68, 0.68, 1.42, 2.22];
    for (const ang of alcoveAngles) {
      const ar = 4.68;
      const alc = new THREE.Group();
      alc.position.set(Math.sin(ang) * ar, 2.66, Math.cos(ang) * ar);
      alc.rotation.y = ang;

      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.88), capizWinMat);
      pane.position.z = 0.03;
      alc.add(pane);
      const archPane = new THREE.Mesh(new THREE.CircleGeometry(0.59, 14, 0, Math.PI), capizWinMat);
      archPane.position.set(0, 0.94, 0.03);
      alc.add(archPane);

      for (const sx of [-0.64, 0.64]) {
        const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.94, 0.15), timberM);
        jamb.position.set(sx, 0, 0.05);
        alc.add(jamb);
      }
      const sill = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.14, 0.22), timberM);
      sill.position.set(0, -0.98, 0.08);
      alc.add(sill);
      const archCrown = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.075, 6, 16, Math.PI), gdM);
      archCrown.position.set(0, 0.94, 0.06);
      alc.add(archCrown);
      const keySt = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.18), stM);
      keySt.position.set(0, 1.56, 0.08);
      alc.add(keySt);
      sh.add(alc);
    }

    // 3C. 12-Column Open Peristyle Colonnade, Radial Ceiling Rafters & Curved Balustrade
    const colCount = 12;
    for (let i = 0; i < colCount; i++) {
      const ang = (i / colCount) * Math.PI * 2;
      // Leave front entrance bay open at angle 0 for the grand portico archway
      if (i === 0) continue;
      const rad = 5.88;
      const cx = Math.sin(ang) * rad;
      const cz = Math.cos(ang) * rad;

      const cBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.28, 10), plinthM);
      cBase.position.set(cx, 0.84, cz);
      sh.add(cBase);
      const cShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.25, 3.24, 10), stM);
      cShaft.position.set(cx, 2.58, cz);
      cShaft.castShadow = true;
      sh.add(cShaft);
      const cBand = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.12, 10), gdM);
      cBand.position.set(cx, 2.48, cz);
      sh.add(cBand);
      const cCap = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.24, 0.24, 10), gdM);
      cCap.position.set(cx, 4.28, cz);
      sh.add(cCap);

      // Radial carved timber beam linking outer column capital inward to sanctuary drum
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 1.38), timberM);
      beam.position.set(Math.sin(ang) * 5.26, 4.38, Math.cos(ang) * 5.26);
      beam.rotation.y = ang;
      sh.add(beam);
    }

    // Peristyle upper entablature ring supporting the circular sweeping eaves roof
    const periEntab = new THREE.Mesh(new THREE.CylinderGeometry(6.08, 6.02, 0.34, 32), marM);
    periEntab.position.y = 4.56;
    sh.add(periEntab);
    const periGold = new THREE.Mesh(new THREE.CylinderGeometry(6.16, 6.16, 0.1, 32), gdM);
    periGold.position.y = 4.4;
    sh.add(periGold);

    // 3D. Grand Projecting Front Ceremonial Portico & Deep-Set Arched Sunrise Sanctuary Portal
    const portalZ = 4.72;
    const sDoor = new THREE.Mesh(new THREE.PlaneGeometry(3.16, 2.0), capizWinMat);
    sDoor.position.set(0, 1.68, portalZ);
    sh.add(sDoor);
    const sDoorArch = new THREE.Mesh(new THREE.CircleGeometry(1.58, 18, 0, Math.PI), wnM);
    sDoorArch.position.set(0, 2.68, portalZ + 0.01);
    sh.add(sDoorArch);
    const sArchRing = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.14, 8, 22, Math.PI), gdM);
    sArchRing.position.set(0, 2.68, portalZ + 0.05);
    sh.add(sArchRing);
    for (let fi = 1; fi <= 7; fi++) {
      const fa = (fi / 8) * Math.PI;
      const fSpk = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.54, 0.07), gdM);
      fSpk.position.set(Math.cos(fa) * 0.77, 2.68 + Math.sin(fa) * 0.77, portalZ + 0.06);
      fSpk.rotation.z = fa - Math.PI / 2;
      sh.add(fSpk);
    }
    const sKeystone = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.28), stM);
    sKeystone.position.set(0, 4.32, portalZ + 0.08);
    sh.add(sKeystone);
    for (const sx of [-1.72, 1.72]) {
      const pJamb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.6, 0.26), timberM);
      pJamb.position.set(sx, 2.48, portalZ + 0.05);
      sh.add(pJamb);
      addWallSconce(sh, sx * 1.18, 2.55, portalZ + 0.16, sx > 0 ? 0.24 : -0.24);
    }

    // Twin Paired Grand Portico Columns & Illuminated "SUNRISE HUB PAVILION" Entablature
    for (const sx of [-1, 1]) {
      for (const [ox, oz] of [
        [1.92, 5.74],
        [2.44, 5.42],
      ] as [number, number][]) {
        const pCol = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 3.62, 10), stM);
        pCol.position.set(sx * ox, 2.5, oz);
        pCol.castShadow = true;
        sh.add(pCol);
        const pFoot = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.62), plinthM);
        pFoot.position.set(sx * ox, 0.84, oz);
        sh.add(pFoot);
        const pCap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 0.62), gdM);
        pCap.position.set(sx * ox, 4.36, oz);
        sh.add(pCap);
      }
    }
    const portBeam = new THREE.Mesh(new THREE.BoxGeometry(5.55, 0.9, 1.56), marM);
    portBeam.position.set(0, 4.78, 5.4);
    portBeam.castShadow = true;
    sh.add(portBeam);
    const portCornice = new THREE.Mesh(new THREE.BoxGeometry(5.86, 0.16, 1.78), gdM);
    portCornice.position.set(0, 5.26, 5.44);
    sh.add(portCornice);
    const shSignTex = this.tex.sign('SUNRISE HUB PAVILION', '#450914', '#FFD275');
    const shSign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 0.72),
      new THREE.MeshStandardMaterial({
        map: shSignTex,
        emissiveMap: shSignTex,
        emissive: 0xffe29e,
        emissiveIntensity: 0.82,
      })
    );
    shSign.position.set(0, 4.78, 6.2);
    sh.add(shSign);
    const portRoof = new THREE.Mesh(new THREE.ConeGeometry(3.85, 1.15, 4), rfM);
    portRoof.rotation.y = Math.PI / 4;
    portRoof.scale.set(1.16, 1, 0.56);
    portRoof.position.set(0, 5.88, 5.38);
    sh.add(portRoof);

    // 3E. Sweeping Tiered Bahay-na-Bato Clay-Tile Roof, 360° Capiz Clerestory Gallery & Ribbed Rotunda Dome
    const skirtRoof = new THREE.Mesh(new THREE.CylinderGeometry(4.42, 7.08, 1.66, 32), rfM);
    skirtRoof.position.y = 5.44;
    skirtRoof.castShadow = true;
    sh.add(skirtRoof);
    const eavesGold = new THREE.Mesh(new THREE.TorusGeometry(7.06, 0.11, 7, 36), gdM);
    eavesGold.rotation.x = Math.PI / 2;
    eavesGold.position.y = 4.62;
    sh.add(eavesGold);

    // Upper 360° Backlit Capiz Clerestory Gallery
    const clereWin = new THREE.Mesh(new THREE.CylinderGeometry(4.28, 4.28, 1.18, 28), capizWinMat);
    clereWin.position.y = 6.82;
    sh.add(clereWin);
    for (let mi = 0; mi < 16; mi++) {
      const ma = (mi / 16) * Math.PI * 2;
      const mull = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.24, 0.16), timberM);
      mull.position.set(Math.sin(ma) * 4.32, 6.82, Math.cos(ma) * 4.32);
      mull.rotation.y = ma;
      sh.add(mull);
    }
    const clereCornice = new THREE.Mesh(new THREE.CylinderGeometry(4.56, 4.44, 0.28, 32), marM);
    clereCornice.position.y = 7.52;
    sh.add(clereCornice);
    const clereGold = new THREE.Mesh(new THREE.TorusGeometry(4.58, 0.1, 7, 32), gdM);
    clereGold.rotation.x = Math.PI / 2;
    clereGold.position.y = 7.66;
    sh.add(clereGold);

    // Ribbed Royal-Maroon & Hammered-Gold Rotunda Cupola Dome + Crown Lantern Spire
    const rotDome = new THREE.Mesh(
      new THREE.SphereGeometry(4.3, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.45),
      domeMarM
    );
    rotDome.scale.set(1, 0.54, 1);
    rotDome.position.y = 7.56;
    rotDome.castShadow = true;
    sh.add(rotDome);

    const cupolaLantern = new THREE.Group();
    cupolaLantern.position.y = 9.75;
    const cupPlinth = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.28, 0.28, 12), gdM);
    cupolaLantern.add(cupPlinth);
    const cupCore = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.96, 12), obM);
    cupCore.position.y = 0.62;
    cupolaLantern.add(cupCore);
    for (let li = 0; li < 6; li++) {
      const la = (li / 6) * Math.PI * 2;
      const lp = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.02, 6), gdM);
      lp.position.set(Math.cos(la) * 0.9, 0.62, Math.sin(la) * 0.9);
      cupolaLantern.add(lp);
    }
    const cupCap = new THREE.Mesh(new THREE.ConeGeometry(1.18, 0.95, 12), gdM);
    cupCap.position.y = 1.56;
    cupolaLantern.add(cupCap);
    addRoofFinial(cupolaLantern, 0, 1.98, 0, 1.1);
    sh.add(cupolaLantern);

    // 3F. Eco-Scalable Micro-Details: Balustrade, Hanging Colonnade Lanterns, Eaves Valances & Dome Meridian Ribs
    const sunDetail = new THREE.Group();
    // Curved promenade balustrade spanning around all non-entrance bays
    const balArc = new THREE.Mesh(
      new THREE.TorusGeometry(5.88, 0.085, 6, 36, Math.PI * 1.72),
      timberM
    );
    balArc.rotation.x = Math.PI / 2;
    balArc.rotation.z = Math.PI * 0.64;
    balArc.position.y = 1.48;
    sunDetail.add(balArc);
    for (let bi = 0; bi < 32; bi++) {
      const ang = (bi / 32) * Math.PI * 2;
      const norm = Math.atan2(Math.sin(ang), Math.cos(ang));
      if (Math.abs(norm) < 0.44) continue;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.06, 0.74, 6), gdM);
      post.position.set(Math.sin(ang) * 5.88, 1.08, Math.cos(ang) * 5.88);
      sunDetail.add(post);
    }
    // Hanging warm Capiz colonnade pendant lanterns between columns
    for (let i = 1; i < colCount - 1; i++) {
      const ang = ((i + 0.5) / colCount) * Math.PI * 2;
      const lx = Math.sin(ang) * 5.86;
      const lz = Math.cos(ang) * 5.86;
      const lRod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.72, 5), gdM);
      lRod.position.set(lx, 4.08, lz);
      sunDetail.add(lRod);
      const lHat = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 6), timberM);
      lHat.position.set(lx, 3.74, lz);
      sunDetail.add(lHat);
      const lCore = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.34, 6), obM);
      lCore.position.set(lx, 3.52, lz);
      sunDetail.add(lCore);
    }
    // Exposed radial eaves rafters & gold valance pendants beneath lower circular tile roof
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const raf = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 1.2), timberM);
      raf.position.set(Math.sin(a) * 6.48, 4.54, Math.cos(a) * 6.48);
      raf.rotation.y = a;
      sunDetail.add(raf);
      const pend = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), gdM);
      pend.position.set(Math.sin(a) * 7.06, 4.42, Math.cos(a) * 7.06);
      sunDetail.add(pend);
    }
    // 12 Hammered-gold meridian dome ribs curving cleanly over the rotunda cupola
    for (let ri = 0; ri < 6; ri++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(4.34, 0.075, 5, 24, Math.PI), gdM);
      rib.scale.set(1, 0.54, 1);
      rib.position.y = 7.56;
      rib.rotation.y = (ri / 6) * Math.PI;
      sunDetail.add(rib);
    }
    this.addDetail(sh, sunDetail);

    // 3G. Iconic Sculpted 9-Ray Golden Sunrise Monument (Architecturally Anchored above the Front Portico)
    const sunPed = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.45, 1.15), marM);
    sunPed.position.set(0, 6.26, 4.48);
    sh.add(sunPed);
    const sunPedTrim = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.16, 1.32), gdM);
    sunPedTrim.position.set(0, 7.0, 4.48);
    sh.add(sunPedTrim);

    const solarMon = new THREE.Group();
    solarMon.position.set(0, 8.48, 4.48);

    const sBackDisc = new THREE.Mesh(new THREE.CylinderGeometry(2.48, 2.48, 0.36, 24), marM);
    sBackDisc.rotation.x = Math.PI / 2;
    solarMon.add(sBackDisc);

    const sCoreDisc = new THREE.Mesh(new THREE.CylinderGeometry(2.08, 2.08, 0.44, 24), sRy);
    sCoreDisc.rotation.x = Math.PI / 2;
    sCoreDisc.position.z = 0.04;
    solarMon.add(sCoreDisc);

    const sMedallionRing = new THREE.Mesh(new THREE.TorusGeometry(2.44, 0.15, 8, 28), gdM);
    sMedallionRing.position.z = 0.2;
    solarMon.add(sMedallionRing);
    const sInnerRing = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.09, 8, 24), gdM);
    sInnerRing.position.z = 0.24;
    solarMon.add(sInnerRing);

    // Gently rotating inner golden filigree sunburst medallion
    const innerSun = new THREE.Group();
    innerSun.position.z = 0.26;
    const sunBoss = new THREE.Mesh(new THREE.SphereGeometry(0.56, 12, 8), gdM);
    sunBoss.scale.set(1, 1, 0.45);
    innerSun.add(sunBoss);
    for (let si = 0; si < 12; si++) {
      const sa = (si / 12) * Math.PI * 2;
      const fRay = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.05, 4), gdM);
      fRay.position.set(Math.cos(sa) * 0.92, Math.sin(sa) * 0.92, 0);
      fRay.rotation.z = sa - Math.PI / 2;
      innerSun.add(fRay);
    }
    solarMon.add(innerSun);
    this.sunriseSolarRing = innerSun;

    // 16 Hammered-gold diamond studs around solar bezel (Eco LOD)
    const solarStuds = new THREE.Group();
    for (let si = 0; si < 16; si++) {
      const sa = (si / 16) * Math.PI * 2;
      const stud = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), gdM);
      stud.position.set(Math.cos(sa) * 1.98, Math.sin(sa) * 1.98, 0.28);
      solarStuds.add(stud);
    }
    this.addDetail(solarMon, solarStuds);

    // 9 Sculpted Faceted Golden Sun-Rays with raised gold spine ridges + secondary filigree needles
    for (let i = 0; i < 9; i++) {
      const a = THREE.MathUtils.lerp(-Math.PI * 0.43, Math.PI * 0.43, i / 8);
      const maj = i % 2 === 0;
      const len = maj ? 5.2 : 3.75;
      const rayGrp = new THREE.Group();
      rayGrp.position.set(Math.sin(a) * (2.32 + len * 0.44), Math.cos(a) * (2.32 + len * 0.44), 0.04);
      rayGrp.rotation.z = -a;

      const rMesh = new THREE.Mesh(new THREE.ConeGeometry(maj ? 0.56 : 0.4, len, 4), sRy);
      rMesh.scale.set(1, 1, 0.42);
      rayGrp.add(rMesh);

      const spine = new THREE.Mesh(new THREE.ConeGeometry(maj ? 0.2 : 0.14, len * 0.82, 4), gdM);
      spine.position.set(0, -len * 0.06, 0.16);
      spine.scale.set(1, 1, 0.5);
      rayGrp.add(spine);
      solarMon.add(rayGrp);

      if (i < 8) {
        const na = a + (Math.PI * 0.86) / 16;
        const needle = new THREE.Mesh(new THREE.ConeGeometry(0.11, 2.35, 4), gdM);
        needle.position.set(Math.sin(na) * 3.35, Math.cos(na) * 3.35, 0.06);
        needle.rotation.z = -na;
        this.addDetail(solarMon, needle);
      }
    }
    sh.add(solarMon);

    this.glow(sh, 0, 8.8, 5.05, 15.5);
    this.glow(sh, 0, 10.4, 0, 6.4, this.gGold, true);
    const sl = new THREE.PointLight(0xffc452, 22.0, 38, 0.55);
    sl.position.set(0, 6.8, 6.2);
    sh.add(sl);
    this.scene.add(sh);

    // 4. Tindahan ng Agimat, Klinika ng Babaylan, 3 Restrooms & South Exit Gate (Bahay-na-Bato Pavilions)
    const mkShop = (
      x: number,
      z: number,
      ry: number,
      label: string,
      badge: 'cross' | 'wc' | null,
      w = 6.2,
      d = 4.4,
      awning = false
    ) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = ry;

      // Grounded stone foundation plinth & compact entry step (<= 0.46m projection)
      const sPlinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.52, 0.44, d + 0.52), plinthM);
      sPlinth.position.y = 0.22;
      sPlinth.receiveShadow = true;
      g.add(sPlinth);
      const entryStep = new THREE.Mesh(new THREE.BoxGeometry(Math.min(2.6, w * 0.56), 0.22, 0.46), stM);
      entryStep.position.set(0, 0.11, d * 0.5 + 0.24);
      g.add(entryStep);

      // Textured brick lower wainscot + upper heritage stucco/timber facade
      const wallMat = badge === 'wc' ? stM : badge === 'cross' ? wlM : wdM;
      const lowerWainscot = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 1.04, d + 0.08), brickM);
      lowerWainscot.position.y = 0.82;
      lowerWainscot.castShadow = true;
      lowerWainscot.receiveShadow = true;
      g.add(lowerWainscot);

      const b = new THREE.Mesh(new THREE.BoxGeometry(w, 2.52, d), wallMat);
      b.position.y = 2.34;
      b.castShadow = true;
      b.receiveShadow = true;
      g.add(b);

      // Dark-timber corner pilasters, waist belt molding & beveled eaves frieze
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const pil = new THREE.Mesh(new THREE.BoxGeometry(0.26, 3.48, 0.26), timberM);
          pil.position.set(sx * (w * 0.5 - 0.04), 1.86, sz * (d * 0.5 - 0.04));
          g.add(pil);
        }
      }
      const belt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.14, d + 0.24), stM);
      belt.position.y = 1.32;
      g.add(belt);
      const frieze = new THREE.Mesh(new THREE.BoxGeometry(w + 0.34, 0.24, d + 0.34), timberM);
      frieze.position.y = 3.5;
      g.add(frieze);
      const goldTrim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.07, d + 0.4), gdM);
      goldTrim.position.y = 3.63;
      g.add(goldTrim);

      // Recessed Timber & Glass Entrance Doorway + Flanking Backlit Capiz Windows
      const isCompact = badge === 'wc';
      const doorW = isCompact ? 1.12 : 1.56;
      const doorH = 2.28;
      const doorGrp = new THREE.Group();
      doorGrp.position.set(0, 0.38 + doorH * 0.5, d * 0.5);
      // Recessed dark surround reveal
      const doorReveal = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.26, doorH + 0.18, 0.22), timberM);
      doorReveal.position.z = 0.05;
      doorGrp.add(doorReveal);
      const doorCavity = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.06), recessBackM);
      doorCavity.position.z = 0.09;
      doorGrp.add(doorCavity);
      // Double wooden door leaves with reflective upper glass lites & brass pulls
      const leafW = doorW * 0.48;
      for (const sx of [-1, 1]) {
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(leafW, doorH - 0.08, 0.06), timberM);
        leaf.position.set(sx * (leafW * 0.5 + 0.015), -0.02, 0.12);
        doorGrp.add(leaf);
        const doorGlass = new THREE.Mesh(new THREE.PlaneGeometry(leafW * 0.66, doorH * 0.46), archGlassMat);
        doorGlass.position.set(sx * (leafW * 0.5 + 0.015), doorH * 0.15, 0.155);
        doorGrp.add(doorGlass);
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.24, 6), gdM);
        handle.position.set(sx * 0.08, -0.06, 0.17);
        doorGrp.add(handle);
      }
      // Stone threshold & lintel header
      const doorLintel = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.48, 0.16, 0.28), stM);
      doorLintel.position.set(0, doorH * 0.5 + 0.12, 0.08);
      doorGrp.add(doorLintel);
      g.add(doorGrp);

      if (!isCompact) {
        // Twin recessed Capiz showcase windows flanking the entrance doorway
        const sideFrontW = Math.max(1.05, (w - doorW) * 0.34);
        addFramedCapizWindow(g, -(doorW * 0.5 + sideFrontW * 0.5 + 0.34), 1.98, d * 0.5, sideFrontW, 1.48, 0, true);
        addFramedCapizWindow(g, doorW * 0.5 + sideFrontW * 0.5 + 0.34, 1.98, d * 0.5, sideFrontW, 1.48, 0, true);
        addWallSconce(g, -doorW * 0.5 - 0.2, 2.38, d * 0.5, 0);
        addWallSconce(g, doorW * 0.5 + 0.2, 2.38, d * 0.5, 0);
      } else {
        addWallSconce(g, 0, 2.98, d * 0.5, 0);
      }

      // Framed Capiz side windows & rear window for 360-degree architectural polish
      const sideWinW = Math.max(0.92, d * 0.44);
      const sideWinH = isCompact ? 1.1 : 1.45;
      for (const sx of [-1, 1]) {
        addFramedCapizWindow(g, sx * (w * 0.5), 1.96, 0, sideWinW, sideWinH, sx > 0 ? Math.PI / 2 : -Math.PI / 2, false);
      }
      addFramedCapizWindow(g, 0, 2.02, -d * 0.5, w * 0.44, isCompact ? 0.96 : 1.35, Math.PI, false);

      // Multi-part Pitched Overhanging Clay-Tile Hip Roof with Deep Eaves Soffit, Ridge Beam & Finial
      addEavesBrackets(g, w, d, 3.44, isCompact ? 3 : 4, 2);
      const soffit = new THREE.Mesh(new THREE.BoxGeometry(w + 1.05, 0.14, d + 1.05), timberM);
      soffit.position.y = 3.66;
      soffit.castShadow = true;
      soffit.receiveShadow = true;
      g.add(soffit);
      const roofH = isCompact ? 1.85 : 2.25;
      const r = new THREE.Mesh(new THREE.ConeGeometry(w * 0.88, roofH, 4), rfM);
      r.rotation.y = Math.PI / 4;
      r.scale.set(1.18, 1, (d / w) * 1.26);
      r.position.y = 3.68 + roofH * 0.5;
      r.castShadow = true;
      r.receiveShadow = true;
      g.add(r);
      const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.45, w * 0.28), 0.14, 0.2), gdM);
      ridgeCap.position.y = 3.66 + roofH;
      g.add(ridgeCap);
      addRoofFinial(g, 0, 3.68 + roofH - 0.02, 0, isCompact ? 0.72 : 0.92);

      if (awning) {
        const awMat = this.regBump(
          new THREE.MeshStandardMaterial({
            map: this.tex.stripes(),
            bumpMap: this.tex.stripesBump(),
            roughness: 0.62,
          }),
          0.05
        );
        const aw = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.14, 1.45), awMat);
        aw.position.set(0, 2.98, d * 0.5 + 0.56);
        aw.rotation.x = 0.34;
        g.add(aw);
        const awRim = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.08, 0.08), gdM);
        awRim.position.set(0, 2.74, d * 0.5 + 1.24);
        g.add(awRim);
        for (const sx of [-w * 0.38, 0, w * 0.38]) {
          const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.15), timberM);
          strut.position.set(sx, 2.66, d * 0.5 + 0.52);
          strut.rotation.x = -0.32;
          g.add(strut);
        }
      } else if (badge === 'cross') {
        // Sculpted Royal Maroon & Gold entrance porch hood over Klinika & Info Hub
        const hood = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 0.16, 0.92), marM);
        hood.position.set(0, 3.04, d * 0.5 + 0.42);
        hood.rotation.x = 0.22;
        g.add(hood);
        const hoodTrim = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.07, 0.08), gdM);
        hoodTrim.position.set(0, 2.94, d * 0.5 + 0.86);
        g.add(hoodTrim);
        for (const sx of [-w * 0.3, w * 0.3]) {
          const hBrk = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.48, 0.12), timberM);
          hBrk.position.set(sx, 2.8, d * 0.5 + 0.28);
          hBrk.rotation.x = -0.58;
          g.add(hBrk);
        }
      }

      // Pierced calado transom fretwork, stepped plinth corner quoins & hanging craft emblem (Eco LOD)
      const shopDetail = new THREE.Group();
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const quoin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.48, 0.28), stM);
          quoin.position.set(sx * (w * 0.5 + 0.14), 0.24, sz * (d * 0.5 + 0.14));
          shopDetail.add(quoin);
        }
      }
      const caladoCount = isCompact ? 3 : 5;
      for (let ci = 0; ci < caladoCount; ci++) {
        const cx = THREE.MathUtils.lerp(-w * 0.28, w * 0.28, ci / (caladoCount - 1));
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), gdM);
        gem.scale.set(1, 0.85, 0.45);
        gem.position.set(cx, 3.24, d * 0.5 + 0.07);
        shopDetail.add(gem);
      }
      if (!isCompact) {
        // Wrought-gold hanging trade emblem bracket on the right facade corner
        const brkArm = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.06), gdM);
        brkArm.position.set(w * 0.5 + 0.35, 3.18, d * 0.5 - 0.18);
        shopDetail.add(brkArm);
        const embRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 14), gdM);
        embRing.position.set(w * 0.5 + 0.56, 2.86, d * 0.5 - 0.18);
        shopDetail.add(embRing);
        const embCore = new THREE.Mesh(
          badge === 'cross' ? new THREE.BoxGeometry(0.26, 0.09, 0.06) : new THREE.OctahedronGeometry(0.12, 0),
          badge === 'cross' ? obM : gdM
        );
        embCore.position.set(w * 0.5 + 0.56, 2.86, d * 0.5 - 0.18);
        shopDetail.add(embCore);
        if (badge === 'cross') {
          const embVert = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.26, 0.06), obM);
          embVert.position.set(w * 0.5 + 0.56, 2.86, d * 0.5 - 0.18);
          shopDetail.add(embVert);
        }
      }
      this.addDetail(g, shopDetail);

      const signBack = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.96, 0.12), timberM);
      signBack.position.set(0, 3.68, d * 0.5 + 0.12);
      g.add(signBack);
      const t = this.tex.sign(label, badge === 'wc' ? '#1B4332' : '#6B1426', '#FFD275', badge);
      const s = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 0.78, 0.84),
        new THREE.MeshStandardMaterial({
          map: t,
          emissiveMap: t,
          emissive: 0xffe29e,
          emissiveIntensity: 0.78,
        })
      );
      s.position.set(0, 3.68, d * 0.5 + 0.19);
      g.add(s);

      this.glow(g, 0, 2.2, d * 0.5 + 1.0, badge === 'wc' ? 3.2 : 5.8, this.gGold, badge === 'wc');
      this.scene.add(g);
    };

    // Rotated to face their cobblestone forecourts & dedicated restroom spurs cleanly
    mkShop(-28, 33, 1.07, 'TINDAHAN NG AGIMAT', null, 6.6, 4.6, true);
    mkShop(28, 33, -1.07, 'KLINIKA & INFO HUB', 'cross', 5.8, 4.4, false);
    (
      [
        [17.2, 3.4, -1.77], // Central Plaza WC facing west-southwest onto Central Plaza spur
        [-18.2, 2.2, Math.PI], // Left Wing WC facing north onto Bakunawa spoke spur
        [36.6, 20.5, -2.12], // Right Wing WC facing northwest onto Carousel Plaza spur
      ] as [number, number, number][]
    ).forEach(([x, z, ry]) => mkShop(x, z, ry, 'RESTROOMS', 'wc', 3.6, 2.8, false));

    // South Exit Gate — Heritage Stone Pillars, Knee-Brackets & Tiled Canopy Crest
    const ex = new THREE.Group();
    ex.position.set(-22, 0, 42);
    ex.rotation.y = 0.185;
    for (const sx of [-2.1, 2.1]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.42, 1.06), plinthM);
      foot.position.set(sx, 0.21, 0);
      ex.add(foot);
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.68, 3.6, 0.68), stM);
      p.position.set(sx, 2.02, 0);
      p.castShadow = true;
      ex.add(p);
      const pTrim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.8, 0.74), timberM);
      pTrim.position.set(sx, 2.0, 0);
      ex.add(pTrim);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.18, 0.88), gdM);
      cap.position.set(sx, 3.82, 0);
      ex.add(cap);
    }
    addArchBrackets(ex, 2.1, 3.52, 0);
    const eb = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.84, 0.74), marM);
    eb.position.y = 3.92;
    ex.add(eb);
    const exCornice = new THREE.Mesh(new THREE.BoxGeometry(5.36, 0.14, 0.92), gdM);
    exCornice.position.y = 4.38;
    ex.add(exCornice);
    const exCanopy = new THREE.Mesh(new THREE.ConeGeometry(3.4, 0.92, 4), rfM);
    exCanopy.rotation.y = Math.PI / 4;
    exCanopy.scale.set(1.24, 1, 0.36);
    exCanopy.position.y = 4.86;
    ex.add(exCanopy);
    addRoofFinial(ex, -1.65, 4.46, 0, 0.62);
    addRoofFinial(ex, 1.65, 4.46, 0, 0.62);

    const exT = this.tex.sign('SOUTH EXIT GATE', '#2D0711', '#FFD275');
    const exSignMat = new THREE.MeshStandardMaterial({
      map: exT,
      emissiveMap: exT,
      emissive: 0xffd980,
      emissiveIntensity: 0.8,
    });
    for (const sz of [0.39, -0.39]) {
      const exS = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 0.72), exSignMat);
      exS.position.set(0, 3.92, sz);
      if (sz < 0) exS.rotation.y = Math.PI;
      ex.add(exS);
    }
    this.glow(ex, 0, 3.9, 0.5, 4.2, this.gGold, true);
    const exDetail = new THREE.Group();
    for (const sx of [-2.1, 2.1]) {
      const midBand = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.14, 0.82), gdM);
      midBand.position.set(sx, 2.02, 0);
      exDetail.add(midBand);
    }
    const exKey = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), gdM);
    exKey.position.set(0, 3.45, 0.38);
    exDetail.add(exKey);
    this.addDetail(ex, exDetail);
    this.scene.add(ex);

    // 5. Themed Ride Boarding Stations, Timber Dock & Illuminated Entry Arches
    const deckM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: narraTex,
        bumpMap: narraBump,
        color: 0xd0a282,
        roughness: 0.74,
      }),
      0.065
    );
    const cyanOrbM = new THREE.MeshStandardMaterial({
      color: 0xc2fcff,
      emissive: 0x2df3ff,
      emissiveIntensity: 1.9,
    });

    const addStationTrussAndStanchions = (
      parent: THREE.Object3D,
      spanX: number,
      trussY: number,
      frontZ: number,
      withTruss: boolean
    ) => {
      const grp = new THREE.Group();
      for (const sx of [-1, 1]) {
        // Gilded entrance threshold stanchion posts framing walkway without obstructing guests
        const stPost = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 1.05, 8), gdM);
        stPost.position.set(sx * (spanX - 0.58), 0.58, frontZ + 0.42);
        grp.add(stPost);
        const stCap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), gdM);
        stCap.position.set(sx * (spanX - 0.58), 1.14, frontZ + 0.42);
        grp.add(stCap);
        const stBase = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.14, 8), plinthM);
        stBase.position.set(sx * (spanX - 0.58), 0.08, frontZ + 0.42);
        grp.add(stBase);
      }
      if (withTruss) {
        // Exposed timber truss tie-beam & king-post braces under station eaves
        const tieBeam = new THREE.Mesh(new THREE.BoxGeometry(spanX * 2 - 0.4, 0.16, 0.16), timberM);
        tieBeam.position.set(0, trussY, frontZ - 0.55);
        grp.add(tieBeam);
        const kingPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.65, 0.14), gdM);
        kingPost.position.set(0, trussY + 0.34, frontZ - 0.55);
        grp.add(kingPost);
        for (const sx of [-1, 1]) {
          const diag = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.92, 0.12), timberM);
          diag.position.set(sx * (spanX * 0.42), trussY + 0.25, frontZ - 0.55);
          diag.rotation.z = sx * 0.92;
          grp.add(diag);
        }
      }
      this.addDetail(parent, grp);
    };

    const mkSignPlate = (label: string, bg: string, fg: string, w: number, h: number) => {
      const tx = this.tex.sign(label, bg, fg);
      return new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshStandardMaterial({
          map: tx,
          emissiveMap: tx,
          emissive: 0xffe4a0,
          emissiveIntensity: 0.85,
        })
      );
    };

    // 5A. Bakunawa Coaster Boarding Station Pavilion (West Spoke Terminus)
    const bakSt = new THREE.Group();
    bakSt.position.set(-28.4, 0, -4.65);
    bakSt.rotation.y = 1.473;
    const bakPad = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.3, 5.6), plinthM);
    bakPad.position.y = 0.15;
    bakPad.receiveShadow = true;
    bakSt.add(bakPad);
    for (const sx of [-2.3, 2.3]) {
      for (const sz of [-2.2, 2.35]) {
        const cFoot = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.44, 0.76), stM);
        cFoot.position.set(sx, 0.46, sz);
        bakSt.add(cFoot);
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.46, 3.7, 0.46), marM);
        col.position.set(sx, 2.2, sz);
        col.castShadow = true;
        bakSt.add(col);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 0.62), gdM);
        trim.position.set(sx, 3.98, sz);
        bakSt.add(trim);
      }
      // Heritage side balustrade rails & balusters enclosing left/right pavilion bays
      const sideTop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 4.4), timberM);
      sideTop.position.set(sx, 1.12, 0.08);
      bakSt.add(sideTop);
      const sideBot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 4.4), timberM);
      sideBot.position.set(sx, 0.44, 0.08);
      bakSt.add(sideBot);
      for (let bp = -1.5; bp <= 1.6; bp += 0.62) {
        const bal = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.64, 0.08), gdM);
        bal.position.set(sx, 0.78, bp);
        bakSt.add(bal);
      }
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), obM);
      orb.position.set(sx, 4.32, 2.35);
      bakSt.add(orb);
      this.glow(bakSt, sx, 4.32, 2.35, 3.2, this.gFire, true);
    }
    addArchBrackets(bakSt, 2.3, 3.52, 2.35);
    const bakBeam = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.74, 0.58), marM);
    bakBeam.position.set(0, 3.85, 2.35);
    bakSt.add(bakBeam);
    const bakSign = mkSignPlate('BAKUNAWA STATION', '#450914', '#FFD275', 4.3, 0.68);
    bakSign.position.set(0, 3.85, 2.66);
    bakSt.add(bakSign);
    addEavesBrackets(bakSt, 4.9, 4.9, 4.02, 4, 4);
    const bakFascia = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.14, 6.2), gdM);
    bakFascia.position.set(0, 4.18, 0.08);
    bakSt.add(bakFascia);
    const bakRoof = new THREE.Mesh(new THREE.ConeGeometry(4.75, 2.15, 4), rfM);
    bakRoof.rotation.y = Math.PI / 4;
    bakRoof.scale.set(1.06, 1, 1.02);
    bakRoof.position.set(0, 5.26, 0.08);
    bakRoof.castShadow = true;
    bakSt.add(bakRoof);
    addRoofFinial(bakSt, 0, 6.3, 0.08, 0.92);
    // Interior loading steps rising gently toward coaster track
    for (let st = 0; st < 6; st++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.34, 0.62), deckM);
      step.position.set(0, 0.34 + st * 0.34, 0.8 - st * 0.6);
      bakSt.add(step);
    }
    const bakDeck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.28, 1.8), deckM);
    bakDeck.position.set(0, 2.38, -2.9);
    bakSt.add(bakDeck);
    for (const sx of [-1.85, 1.85]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 3.8), gdM);
      rail.position.set(sx, 1.85, -0.8);
      rail.rotation.x = 0.52;
      bakSt.add(rail);
    }
    addStationTrussAndStanchions(bakSt, 2.3, 3.68, 2.35, true);
    this.glow(bakSt, 0, 2.8, 1.8, 6.2, this.gFire);
    this.scene.add(bakSt);

    // 5B. Lipad ng Sarimanok Sky-Station Pavilion & Boarding Stairway (NW Spoke Terminus)
    const sarSt = new THREE.Group();
    sarSt.position.set(-21.1, 0, -22.85);
    sarSt.rotation.y = 0.745;
    const sarPlinth = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.0, 5.6), plinthM);
    sarPlinth.position.y = 0.22;
    sarPlinth.receiveShadow = true;
    sarSt.add(sarPlinth);
    const sarPlinthRim = new THREE.Mesh(new THREE.BoxGeometry(5.92, 0.12, 5.72), gdM);
    sarPlinthRim.position.y = 0.72;
    sarSt.add(sarPlinthRim);
    // Entry threshold steps from cobblestone up onto station plinth
    for (let st = 0; st < 2; st++) {
      const eStep = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.28, 0.65), stM);
      eStep.position.set(0, 0.16 + st * 0.26, 3.1 - st * 0.52);
      sarSt.add(eStep);
    }
    for (const sx of [-2.2, 2.2]) {
      for (const sz of [-2.1, 2.3]) {
        const cBase = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.4, 0.66), stM);
        cBase.position.set(sx, 0.92, sz);
        sarSt.add(cBase);
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 3.7, 10), stM);
        col.position.set(sx, 2.7, sz);
        col.castShadow = true;
        sarSt.add(col);
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.18, 10), gdM);
        ring.position.set(sx, 4.48, sz);
        sarSt.add(ring);
      }
      // Side balustrades along elevated plinth
      const sTop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 4.2), timberM);
      sTop.position.set(sx, 1.56, 0.1);
      sarSt.add(sTop);
      for (let bp = -1.4; bp <= 1.6; bp += 0.6) {
        const bal = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.08), gdM);
        bal.position.set(sx, 1.16, bp);
        sarSt.add(bal);
      }
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), cyanOrbM);
      orb.position.set(sx, 4.82, 2.3);
      sarSt.add(orb);
      this.glow(sarSt, sx, 4.82, 2.3, 3.0, this.gCyan, true);
    }
    addArchBrackets(sarSt, 2.2, 3.98, 2.3);
    const sarBeam = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.74, 0.54), marM);
    sarBeam.position.set(0, 4.32, 2.3);
    sarSt.add(sarBeam);
    const sarSign = mkSignPlate('SARIMANOK STATION', '#2D0711', '#FFD275', 4.2, 0.66);
    sarSign.position.set(0, 4.32, 2.59);
    sarSt.add(sarSign);
    addEavesBrackets(sarSt, 4.7, 4.7, 4.48, 3, 3);
    const sarFascia = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.14, 6.0), gdM);
    sarFascia.position.set(0, 4.62, 0.1);
    sarSt.add(sarFascia);
    const sarRoof = new THREE.Mesh(new THREE.ConeGeometry(4.55, 2.0, 4), rfM);
    sarRoof.rotation.y = Math.PI / 4;
    sarRoof.position.set(0, 5.65, 0.1);
    sarRoof.castShadow = true;
    sarSt.add(sarRoof);
    addRoofFinial(sarSt, 0, 6.6, 0.1, 0.9);
    // Ascending sky-stairs up to elevated boarding platform beneath monorail
    for (let st = 0; st < 8; st++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.3, 0.56), deckM);
      step.position.set(0, 0.9 + st * 0.42, 0.7 - st * 0.52);
      sarSt.add(step);
    }
    const sarDeck = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.28, 2.2), deckM);
    sarDeck.position.set(0, 4.25, -3.7);
    sarSt.add(sarDeck);
    for (const sx of [-1.75, 1.75]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 4.3, 6), stM);
      post.position.set(sx, 2.15, -4.4);
      sarSt.add(post);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 4.8), gdM);
      rail.position.set(sx, 3.15, -1.2);
      rail.rotation.x = 0.68;
      sarSt.add(rail);
    }
    addStationTrussAndStanchions(sarSt, 2.2, 4.14, 2.3, true);
    this.glow(sarSt, 0, 3.4, 1.8, 5.8, this.gGold);
    this.scene.add(sarSt);

    // 5C. Tore ng Gintong Susi Illuminated Boarding Arch (Drop Tower Base)
    const twArch = new THREE.Group();
    twArch.position.set(13.9, 0, -29.1);
    twArch.rotation.y = -0.406;
    const twThresh = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.24, 2.4), plinthM);
    twThresh.position.set(0, 0.12, -0.5);
    twArch.add(twThresh);
    for (const sx of [-1.95, 1.95]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.44, 0.96), plinthM);
      foot.position.set(sx, 0.22, 0);
      twArch.add(foot);
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.64, 3.85, 0.64), marM);
      pil.position.set(sx, 2.15, 0);
      pil.castShadow = true;
      twArch.add(pil);
      const inlay = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.2, 0.7), gdM);
      inlay.position.set(sx, 2.15, 0);
      twArch.add(inlay);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.22, 0.8), gdM);
      band.position.set(sx, 4.08, 0);
      twArch.add(band);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), obM);
      orb.position.set(sx, 4.46, 0);
      twArch.add(orb);
      this.glow(twArch, sx, 4.46, 0, 3.2, this.gGold, true);
    }
    addArchBrackets(twArch, 1.95, 3.68, 0);
    const twBeam = new THREE.Mesh(new THREE.BoxGeometry(4.75, 0.78, 0.68), marM);
    twBeam.position.set(0, 4.05, 0);
    twArch.add(twBeam);
    const twCrown = new THREE.Mesh(new THREE.BoxGeometry(4.96, 0.15, 0.8), gdM);
    twCrown.position.set(0, 4.48, 0);
    twArch.add(twCrown);
    const twSign = mkSignPlate('GINTONG SUSI', '#2D0711', '#FFD275', 3.7, 0.64);
    twSign.position.set(0, 4.05, 0.36);
    twArch.add(twSign);
    // Miniature Golden Key Crest crowning the Drop Tower boarding arch
    const miniBow = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.07, 6, 12), gdM);
    miniBow.position.set(-0.95, 4.92, 0);
    twArch.add(miniBow);
    const miniShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.8, 6), gdM);
    miniShaft.rotation.z = Math.PI / 2;
    miniShaft.position.set(0.22, 4.92, 0);
    twArch.add(miniShaft);
    const miniTooth = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.14), gdM);
    miniTooth.position.set(0.95, 4.69, 0);
    twArch.add(miniTooth);
    addStationTrussAndStanchions(twArch, 1.95, 3.85, 0, false);
    this.glow(twArch, 0, 4.78, 0.25, 4.6, this.gGold);
    this.scene.add(twArch);

    // 5D. Agos ng Diwata Timber Raft Boarding Dock & Lantern Arch (NE Spoke Terminus)
    const diwDock = new THREE.Group();
    diwDock.position.set(23.2, 0, -10.0);
    diwDock.rotation.y = -1.246;
    for (const sx of [-1.9, 1.9]) {
      const pFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.42, 8), plinthM);
      pFoot.position.set(sx, 0.21, 0);
      diwDock.add(pFoot);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 3.85, 8), timberM);
      post.position.set(sx, 2.08, 0);
      post.castShadow = true;
      diwDock.add(post);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.16, 8), gdM);
      collar.position.set(sx, 3.88, 0);
      diwDock.add(collar);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), cyanOrbM);
      orb.position.set(sx, 4.26, 0);
      diwDock.add(orb);
      this.glow(diwDock, sx, 4.26, 0, 3.6, this.gCyan, true);
    }
    addArchBrackets(diwDock, 1.9, 3.5, 0);
    const diwBeam = new THREE.Mesh(new THREE.BoxGeometry(4.55, 0.72, 0.54), marM);
    diwBeam.position.set(0, 3.85, 0);
    diwDock.add(diwBeam);
    const diwCanopy = new THREE.Mesh(new THREE.ConeGeometry(3.2, 0.85, 4), rfM);
    diwCanopy.rotation.y = Math.PI / 4;
    diwCanopy.scale.set(1.22, 1, 0.34);
    diwCanopy.position.set(0, 4.62, 0);
    diwDock.add(diwCanopy);
    addRoofFinial(diwDock, 0, 5.02, 0, 0.65);
    const diwSign = mkSignPlate('DIWATA RAPIDS', '#0D3540', '#C2FCFF', 3.7, 0.62);
    diwSign.position.set(0, 3.85, 0.29);
    diwDock.add(diwSign);
    // Compact sloped timber gangway rising smoothly onto a flush riverside raft boarding quay (zero river overhang!)
    const gangway = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.24, 1.65), deckM);
    gangway.position.set(0, 0.94, -0.78);
    gangway.rotation.x = 0.72;
    diwDock.add(gangway);
    const dockPlat = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.26, 1.16), deckM);
    dockPlat.position.set(0, 1.72, -1.86);
    diwDock.add(dockPlat);

    // Waterfront rubber-and-bamboo bumper fender kissing the exact west water edge
    const dockFender = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 4.35, 8), gdM);
    dockFender.rotation.z = Math.PI / 2;
    dockFender.position.set(0, 1.66, -2.44);
    diwDock.add(dockFender);

    // Overhead woven-bamboo boarding pergola rafters & twin warm dock lanterns
    const dockPergolaBeam = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 0.18), timberM);
    dockPergolaBeam.position.set(0, 3.85, -2.28);
    diwDock.add(dockPergolaBeam);
    for (let r = -2; r <= 2; r++) {
      const rafter = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 2.45, 6), timberM);
      rafter.rotation.x = Math.PI / 2;
      rafter.position.set(r * 0.95, 3.92, -1.16);
      diwDock.add(rafter);
    }

    // Classic red-and-ivory river safety life-ring buoy + coiled hemp mooring rope on the boarding deck
    const buoyGrp = new THREE.Group();
    buoyGrp.position.set(2.08, 2.45, -1.88);
    buoyGrp.rotation.y = Math.PI / 2;
    const buoyRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.085, 7, 14),
      new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.48 })
    );
    buoyGrp.add(buoyRing);
    for (let b = 0; b < 4; b++) {
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.09, 6, 6, 0.45), obM);
      stripe.rotation.z = (b / 4) * Math.PI * 2;
      buoyGrp.add(stripe);
    }
    diwDock.add(buoyGrp);

    const mooringBollard = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.48, 8), timberM);
    mooringBollard.position.set(-1.78, 2.04, -2.18);
    diwDock.add(mooringBollard);
    const ropeCoil = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.06, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0xb88f54, roughness: 0.9 })
    );
    ropeCoil.rotation.x = Math.PI / 2;
    ropeCoil.position.set(-1.78, 1.9, -2.18);
    diwDock.add(ropeCoil);

    for (const sx of [-2.05, 2.05]) {
      for (const sz of [-1.45, -2.35]) {
        const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.4, 6), timberM);
        piling.position.set(sx, 0.9, sz);
        diwDock.add(piling);
      }
      // Tall dock pergola front corner post + hanging warm amber dock lantern
      const dPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.25, 7), timberM);
      dPost.position.set(sx, 2.82, -2.28);
      diwDock.add(dPost);
      const dLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.34, 7), obM);
      dLantern.position.set(sx * 0.92, 3.55, -2.28);
      diwDock.add(dLantern);
      this.glow(diwDock, sx * 0.92, 3.55, -2.28, 2.8, this.gGold, true);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.72), gdM);
      rail.position.set(sx * 0.85, 1.72, -0.78);
      rail.rotation.x = 0.72;
      diwDock.add(rail);
      for (const gz of [-0.36, -0.85, -1.32]) {
        const rPost = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.1), timberM);
        const gy = 0.52 + (-gz - 0.36) * 0.72;
        rPost.position.set(sx * 0.85, gy + 0.42, gz);
        diwDock.add(rPost);
      }
    }
    addStationTrussAndStanchions(diwDock, 1.9, 3.65, 0, false);
    this.glow(diwDock, 0, 2.55, -1.95, 4.8, this.gCyan);
    this.scene.add(diwDock);

    // 5E. Grand Carousel Entry Arch (Carousel Spoke Terminus)
    const carArch = new THREE.Group();
    carArch.position.set(19.2, 0, 9.73);
    carArch.rotation.y = -2.132;
    for (const sx of [-2.05, 2.05]) {
      const cFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.42, 8), plinthM);
      cFoot.position.set(sx, 0.21, 0);
      carArch.add(cFoot);
      const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 3.85, 10), marM);
      pil.position.set(sx, 2.08, 0);
      pil.castShadow = true;
      carArch.add(pil);
      const midRing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 10), gdM);
      midRing.position.set(sx, 2.05, 0);
      carArch.add(midRing);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.18, 10), gdM);
      collar.position.set(sx, 3.92, 0);
      carArch.add(collar);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), obM);
      orb.position.set(sx, 4.3, 0);
      carArch.add(orb);
      this.glow(carArch, sx, 4.3, 0, 3.0, this.gGold, true);
    }
    addArchBrackets(carArch, 2.05, 3.55, 0);
    const carBeam = new THREE.Mesh(new THREE.BoxGeometry(4.85, 0.74, 0.58), marM);
    carBeam.position.set(0, 3.92, 0);
    carArch.add(carBeam);
    const carTrim = new THREE.Mesh(new THREE.BoxGeometry(5.05, 0.15, 0.68), gdM);
    carTrim.position.set(0, 4.33, 0);
    carArch.add(carTrim);
    const carPediment = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.1, 8, 16, Math.PI), gdM);
    carPediment.position.set(0, 4.36, 0);
    carArch.add(carPediment);
    addRoofFinial(carArch, 0, 5.18, 0, 0.7);
    const carSign = mkSignPlate('GRAND CAROUSEL', '#6B1426', '#FFD275', 3.9, 0.64);
    carSign.position.set(0, 3.92, 0.31);
    carArch.add(carSign);
    addStationTrussAndStanchions(carArch, 2.05, 3.72, 0, false);
    this.scene.add(carArch);
  }

  private buildRides() {
    const rideStucco = this.tex.stucco();
    const rideStuccoBump = this.tex.stuccoBump();
    const rideGold = this.tex.hammeredGold();
    const rideGoldBump = this.tex.hammeredGoldBump();
    const sMar = this.regBump(
      new THREE.MeshStandardMaterial({
        map: rideStucco,
        bumpMap: rideStuccoBump,
        color: 0x7c1c30,
        metalness: 0.34,
        roughness: 0.48,
      }),
      0.035
    );
    const cG = this.regBump(
      new THREE.MeshStandardMaterial({
        map: rideGold,
        bumpMap: rideGoldBump,
        color: 0xf0c752,
        emissive: 0xc98818,
        emissiveIntensity: 0.86,
        metalness: 0.78,
        roughness: 0.24,
      }),
      0.035
    );

    /* --- RIDE 2: TILAOK LABAN SA BAKUNAWA (Left Wing above Lake) --- */
    const bg = new THREE.Group();
    const uStart = 0.85;
    const uEnd = 0.931;
    // Wide flowing waypoints with big thrilling drops & a dead-level pullout BEFORE the Bakunawa Dragon Mouth
    const bPts = (
      [
        [-47.6, 4.4, -8.8], // 0: Level station straight (+Z)
        [-47.6, 4.4, -3.6], // 1: Station dispatch / lift chain foot
        [-47.5, 8.0, 1.6], // 2: Straight lift hill lower
        [-46.8, 12.6, 6.2], // 3: Upper lift hill above twilight lake shore
        [-44.5, 16.2, 8.5], // 4: Lift crest shoulder A (broad sweep)
        [-40.1, 16.7, 7.9], // 5: Lift crest shoulder B (panoramic crest turn)
        [-36.5, 13.0, 4.6], // 6: Sweeping curved first drop upper
        [-34.0, 7.4, 1.8], // 7: Steep thrilling first drop plunge
        [-30.4, 3.5, 0.4], // 8: Broad first drop pullout valley
        [-25.6, 4.2, 0.7], // 9: Clothoid vertical loop entry sweep
        [-22.4, 9.0, 1.3], // 10: Loop east ascending lower wall
        [-23.3, 14.2, 1.8], // 11: Loop crown east shoulder
        [-27.5, 15.8, 2.2], // 12: Loop inverted clothoid crown (frames Eclipse Moon!)
        [-31.5, 13.4, 2.7], // 13: Loop crown west shoulder
        [-31.7, 8.2, 3.2], // 14: Loop west descending lower wall
        [-28.5, 3.9, 3.7], // 15: Loop pullout curve
        [-23.8, 3.6, 4.0], // 16: Broad loop exit valley (+X)
        [-19.8, 7.4, 1.4], // 17: Sweeping banked climb North
        [-19.1, 13.0, -1.6], // 18: Airtime camelback crown shoulder A
        [-19.3, 14.8, -5.2], // 19: Airtime camelback crown shoulder B (broad hill over West Spoke)
        [-20.5, 12.0, -9.0], // 20: Wide flowing camelback descent
        [-22.6, 6.8, -12.4], // 21: Steep plunge completes BEFORE dragon cavern
        [-25.4, 4.1, -14.6], // 22: Level pullout approach ahead of Dragon Mouth
        [-29.4, 4.0, -15.8], // 23: Dead-level Dragon Mouth entry (0-deg head-safe!)
        [-35.0, 4.0, -16.2], // 24: Level deep magma cavern heart
        [-41.0, 4.2, -15.6], // 25: Level Volcanic Exit Portal
        [-45.8, 4.5, -13.2], // 26: Wide banked magnetic brake turn
      ] as [number, number, number][]
    ).map(([x, y, z]) => new THREE.Vector3(x, y, z));

    const bCurve = buildSmoothCatmullRomTrack(bPts, 220);
    const bN = 520;
    const bF = buildCoasterFrames(bCurve, bN);
    const railHalfW = 0.46;
    const spineDrop = 0.44;
    const lPts: THREE.Vector3[] = [];
    const rPts: THREE.Vector3[] = [];
    const sPts: THREE.Vector3[] = [];
    for (let i = 0; i < bN; i++) {
      lPts.push(bF.pts[i].clone().addScaledVector(bF.rights[i], -railHalfW));
      rPts.push(bF.pts[i].clone().addScaledVector(bF.rights[i], railHalfW));
      sPts.push(bF.pts[i].clone().addScaledVector(bF.ups[i], -spineDrop));
    }

    const railM = new THREE.MeshStandardMaterial({
      color: 0xff9c3b,
      emissive: 0xff5a12,
      emissiveIntensity: 1.75,
      metalness: 0.55,
      roughness: 0.3,
    });
    const spM = new THREE.MeshStandardMaterial({
      color: 0x9e2614,
      emissive: 0x7a1e08,
      emissiveIntensity: 0.7,
      metalness: 0.65,
      roughness: 0.36,
    });
    // Matched high-resolution centripetal Catmull-Rom tubes keep running rails and spine locked in smooth parallel alignment
    bg.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lPts, true, 'centripetal'), 400, 0.105, 7, true),
        railM
      )
    );
    bg.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rPts, true, 'centripetal'), 400, 0.105, 7, true),
        railM
      )
    );
    bg.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sPts, true, 'centripetal'), 400, 0.185, 8, true),
        spM
      )
    );

    // Instanced triangular steel coaster cross-ties locking left/right rails to lower backbone spine (1 draw call)
    const tieStep = 3;
    const tieCount = Math.floor(bN / tieStep);
    const tieParts: THREE.BufferGeometry[] = [];
    const topBar = new THREE.BoxGeometry(railHalfW * 2 + 0.08, 0.075, 0.11);
    topBar.translate(0, -0.04, 0);
    tieParts.push(topBar);
    const strutLen = Math.hypot(railHalfW, spineDrop);
    const strutAngle = Math.atan2(railHalfW, spineDrop);
    for (const side of [-1, 1]) {
      const strut = new THREE.BoxGeometry(0.075, strutLen, 0.1);
      strut.rotateZ(side * strutAngle);
      strut.translate(side * railHalfW * 0.5, -spineDrop * 0.5, 0);
      tieParts.push(strut);
    }
    const tieGeo = mergeGeometries(tieParts, false);
    tieParts.forEach((g) => g.dispose());
    if (tieGeo) {
      const tieMesh = new THREE.InstancedMesh(tieGeo, spM, tieCount);
      const tieBasis = new THREE.Matrix4();
      const tieMat = new THREE.Matrix4();
      for (let k = 0; k < tieCount; k++) {
        const idx = k * tieStep;
        tieBasis.makeBasis(bF.rights[idx], bF.ups[idx], bF.tans[idx]);
        tieMat.copy(tieBasis);
        tieMat.setPosition(bF.pts[idx]);
        tieMesh.setMatrixAt(k, tieMat);
      }
      tieMesh.instanceMatrix.needsUpdate = true;
      tieMesh.computeBoundingSphere();
      bg.add(tieMesh);
    }

    // Grounded support piers with concrete footings & spine collars (strictly avoiding cavern, station, walkway, and lower rails)
    const supIdx: number[] = [];
    for (let i = 0; i < bN; i += 16) {
      const u = i / bN;
      const p = bF.pts[i];
      // Skip inverted / near-vertical loop walls and cavern interior
      if (bF.ups[i].y < 0.38 || Math.abs(bF.tans[i].y) > 0.72) continue;
      if (u >= uStart - 0.015 && u <= uEnd + 0.015) continue;
      // Keep Bakunawa Boarding Station & West Spoke walkway completely clear of piers
      if (p.x > -32.4 && p.x < -24.4 && p.z > -8.4 && p.z < -1.0) continue;
      if (p.x > -25.8 && p.x < -17.5 && p.z > -6.6 && p.z < -1.6) continue;
      // Never allow a vertical support column to pierce through a lower track section
      let piercesLowerTrack = false;
      for (let j = 0; j < bN; j += 2) {
        const dIdx = Math.min(Math.abs(i - j), bN - Math.abs(i - j));
        if (dIdx < 14) continue;
        const q = bF.pts[j];
        if (q.y < p.y - 0.7) {
          const dx = p.x - q.x;
          const dz = p.z - q.z;
          if (dx * dx + dz * dz < 1.75 * 1.75) {
            piercesLowerTrack = true;
            break;
          }
        }
      }
      if (piercesLowerTrack) continue;
      supIdx.push(i);
    }

    const supMat = new THREE.MeshStandardMaterial({
      color: 0x6e2018,
      metalness: 0.65,
      roughness: 0.4,
    });
    const footMat = new THREE.MeshStandardMaterial({
      color: 0x4b443e,
      roughness: 0.88,
      metalness: 0.08,
    });
    const supI = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.18, 0.25, 1, 8),
      supMat,
      supIdx.length
    );
    const footI = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.38, 0.5, 0.55, 8),
      footMat,
      supIdx.length
    );
    const capI = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.28, 0.22, 0.34, 8),
      spM,
      supIdx.length
    );
    supIdx.forEach((idx, k) => {
      const p = bF.pts[idx];
      const spY = p.y - spineDrop;
      const gy = this.groundY(p.x, p.z);
      const h = Math.max(0.5, spY - gy);

      this._d.position.set(p.x, gy + h * 0.5, p.z);
      this._d.rotation.set(0, 0, 0);
      this._d.scale.set(1, h, 1);
      this._d.updateMatrix();
      supI.setMatrixAt(k, this._d.matrix);

      this._d.position.set(p.x, gy + 0.22, p.z);
      this._d.scale.set(1, 1, 1);
      this._d.updateMatrix();
      footI.setMatrixAt(k, this._d.matrix);

      this._d.position.set(p.x, spY - 0.05, p.z);
      this._d.scale.set(1, 1, 1);
      this._d.updateMatrix();
      capI.setMatrixAt(k, this._d.matrix);
    });
    supI.instanceMatrix.needsUpdate = true;
    supI.computeBoundingSphere();
    footI.instanceMatrix.needsUpdate = true;
    footI.computeBoundingSphere();
    capI.instanceMatrix.needsUpdate = true;
    capI.computeBoundingSphere();
    bg.add(supI, footI, capI);

    (
      [
        [-40.5, 16.6, 8.0],
        [-27.5, 15.7, 2.2],
        [-19.3, 14.6, -5.2],
      ] as [number, number, number][]
    ).forEach(([x, y, z]) => this.glow(bg, x, y, z, 11, this.gFire, true));

    const bl = new THREE.PointLight(0xff6b24, 18.5, 42, 0.55);
    bl.position.set(-34, 10, -4);
    bg.add(bl);

    // Sculpted Bakunawa Giant Crimson Dragon Head & Volcanic Basalt Cave Tunnel
    const basaltTex = this.tex.basaltRock();
    const basaltBump = this.tex.basaltRockBump();
    const crimsonScaleTex = this.tex.crimsonDragonScales();
    const crimsonScaleBump = this.tex.crimsonDragonScalesBump();
    const crimsonScaleEmissive = this.tex.crimsonDragonScalesEmissive();

    const dkR = this.regBump(
      new THREE.MeshStandardMaterial({
        map: basaltTex,
        bumpMap: basaltBump,
        color: 0x4e4854,
        emissive: 0x1c0806,
        emissiveIntensity: 0.28,
        roughness: 0.88,
        metalness: 0.05,
        flatShading: true,
      }),
      0.11
    );
    const innerCaveM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: basaltTex,
        bumpMap: basaltBump,
        color: 0x7a2520,
        emissive: 0x460b07,
        emissiveIntensity: 0.72,
        roughness: 0.85,
        flatShading: true,
      }),
      0.085
    );
    const scaleM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: crimsonScaleTex,
        bumpMap: crimsonScaleBump,
        emissiveMap: crimsonScaleEmissive,
        color: 0xffffff,
        emissive: 0xff5414,
        emissiveIntensity: 1.05,
        roughness: 0.42,
        metalness: 0.24,
      }),
      0.135
    );
    const darkScaleM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: crimsonScaleTex,
        bumpMap: crimsonScaleBump,
        emissiveMap: crimsonScaleEmissive,
        color: 0x9c3234,
        emissive: 0xd6360c,
        emissiveIntensity: 0.58,
        roughness: 0.48,
        metalness: 0.28,
      }),
      0.11
    );
    const hornM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: this.tex.ashlarStone(),
        bumpMap: this.tex.ashlarStoneBump(),
        color: 0xf0ddb2,
        emissive: 0x7a5416,
        emissiveIntensity: 0.26,
        roughness: 0.38,
      }),
      0.045
    );
    const lavaRibM = new THREE.MeshStandardMaterial({
      color: 0xff7524,
      emissive: 0xff3b08,
      emissiveIntensity: 1.95,
      roughness: 0.36,
    });
    const eyeM = new THREE.MeshStandardMaterial({
      color: 0xffb624,
      emissive: 0xff2c00,
      emissiveIntensity: 3.4,
      roughness: 0.18,
    });
    const pupilM = new THREE.MeshStandardMaterial({
      color: 0x050102,
      roughness: 0.1,
      metalness: 0.25,
    });
    const socketM = new THREE.MeshStandardMaterial({
      color: 0x160305,
      roughness: 0.78,
      metalness: 0.15,
    });

    const tunSteps = 26;
    const splitK = 16; // Front 62% = Deep Crimson Dragon Head/Neck; Rear 38% = Volcanic Basalt Mountain Cave
    const profSegs = 12;
    const worldUp = new THREE.Vector3(0, 1, 0);

    const dragonPos: number[] = [];
    const dragonUv: number[] = [];
    const dragonIdx: number[] = [];
    const rockPos: number[] = [];
    const rockUv: number[] = [];
    const rockIdx: number[] = [];
    const innerPos: number[] = [];
    const innerUv: number[] = [];
    const innerIdx: number[] = [];
    const entryCapPos: number[] = [];
    const entryCapUv: number[] = [];
    const entryCapIdx: number[] = [];
    const exitCapPos: number[] = [];
    const exitCapUv: number[] = [];
    const exitCapIdx: number[] = [];

    const ringOuter: THREE.Vector3[][] = [];
    const ringInner: THREE.Vector3[][] = [];
    const tunFrames: { p: THREE.Vector3; t: THREE.Vector3; r: THREE.Vector3 }[] = [];

    for (let k = 0; k <= tunSteps; k++) {
      const f = k / tunSteps;
      const u = THREE.MathUtils.lerp(uStart, uEnd, f);
      const p = bCurve.getPointAt(u);
      const rawT = bCurve.getTangentAt(u);
      const tH = new THREE.Vector3(rawT.x, 0, rawT.z).normalize();
      const rH = new THREE.Vector3().crossVectors(tH, worldUp).normalize();
      tunFrames.push({ p, t: tH, r: rH });

      // Enlarged hollow throat/cavern envelope guarantees >1.75m overhead & lateral rider head clearance throughout
      const rxIn = 3.45;
      const ryIn = 3.95;

      // Muscular crimson dragon skull/neck swelling at the front, transitioning into a rugged volcanic rock ridge at the rear
      const neckSwell = Math.sin(Math.min(1, f / 0.7) * Math.PI);
      const ribSegment = f < 0.68 ? Math.sin(f * Math.PI * 11) * 0.16 : 0;
      const rockLump = f >= 0.62 ? Math.sin(k * 1.9) * 0.34 : 0;
      const rxOut = 4.65 + neckSwell * 1.1 + ribSegment + rockLump;
      const ryOut = 5.35 + neckSwell * 1.55 + ribSegment * 0.75 + Math.abs(rockLump) * 0.8;

      const rOut: THREE.Vector3[] = [];
      const rIn: THREE.Vector3[] = [];
      for (let j = 0; j <= profSegs; j++) {
        const jf = j / profSegs;
        const theta = THREE.MathUtils.lerp(-0.2 * Math.PI, 1.2 * Math.PI, jf);
        const c = Math.cos(theta);
        const s = Math.sin(theta);

        // Pronounced dragon dorsal ridge on crimson front half; craggy volcanic rock facets on basalt rear half
        const dorsalPinch =
          f < 0.68
            ? Math.exp(-Math.pow((jf - 0.5) * 6.5, 2)) * (0.52 + neckSwell * 0.32)
            : Math.sin(k * 2.1 + j * 1.7) * 0.28;
        const ribIn = Math.sin(k * 1.6) * 0.08 * Math.sin(f * Math.PI);

        const inPt = new THREE.Vector3()
          .copy(p)
          .addScaledVector(rH, c * (rxIn + ribIn));
        inPt.y = p.y + 0.35 + s * (ryIn + ribIn);
        if (j === 0 || j === profSegs) {
          inPt.y = Math.min(inPt.y, this.groundY(inPt.x, inPt.z) - 0.35);
        }
        rIn.push(inPt);

        const cragJitter = f >= 0.62 ? Math.cos(k * 2.7 + j * 3.1) * 0.26 : 0;
        const outPt = new THREE.Vector3()
          .copy(p)
          .addScaledVector(rH, c * (rxOut + cragJitter));
        outPt.y = p.y + 0.42 + s * (ryOut + cragJitter * 0.8) + dorsalPinch;
        if (j === 0 || j === profSegs) {
          outPt.addScaledVector(rH, Math.sign(c) * (0.52 + neckSwell * 0.32));
          outPt.y = this.groundY(outPt.x, outPt.z) - 0.55;
        }
        rOut.push(outPt);

        innerPos.push(inPt.x, inPt.y, inPt.z);
        innerUv.push(f * 4.0, jf * 2.6);
      }
      ringOuter.push(rOut);
      ringInner.push(rIn);
    }

    const stride = profSegs + 1;
    // Inner volcanic magma throat mesh
    for (let k = 0; k < tunSteps; k++) {
      for (let j = 0; j < profSegs; j++) {
        const a = k * stride + j;
        const b = (k + 1) * stride + j;
        const c = (k + 1) * stride + (j + 1);
        const d = k * stride + (j + 1);
        innerIdx.push(a, c, b, a, d, c);
      }
    }

    // Front-to-mid Crimson Dragon Scales Outer Shell (k = 0..splitK + 1)
    const dragonEndK = splitK + 1;
    for (let k = 0; k <= dragonEndK; k++) {
      const f = k / tunSteps;
      for (let j = 0; j <= profSegs; j++) {
        const pt = ringOuter[k][j];
        dragonPos.push(pt.x, pt.y, pt.z);
        dragonUv.push(f * 5.2, (j / profSegs) * 2.8);
      }
    }
    for (let k = 0; k < dragonEndK; k++) {
      for (let j = 0; j < profSegs; j++) {
        const a = k * stride + j;
        const b = (k + 1) * stride + j;
        const c = (k + 1) * stride + (j + 1);
        const d = k * stride + (j + 1);
        dragonIdx.push(a, b, c, a, c, d);
      }
    }

    // Rear Volcanic Basalt Mountain Outer Shell (k = splitK..tunSteps) — overlaps by 1 ring with jagged rock seam!
    for (let k = splitK; k <= tunSteps; k++) {
      const f = k / tunSteps;
      for (let j = 0; j <= profSegs; j++) {
        const pt = ringOuter[k][j];
        rockPos.push(pt.x, pt.y, pt.z);
        rockUv.push(f * 4.2, (j / profSegs) * 2.4);
      }
    }
    const rockRings = tunSteps - splitK;
    for (let k = 0; k < rockRings; k++) {
      for (let j = 0; j < profSegs; j++) {
        const a = k * stride + j;
        const b = (k + 1) * stride + j;
        const c = (k + 1) * stride + (j + 1);
        const d = k * stride + (j + 1);
        rockIdx.push(a, b, c, a, c, d);
      }
    }

    // Portal rim collars: Crimson Scales at Entry (jaws), Volcanic Basalt at Exit (cave mouth)
    const addPortalCapTo = (
      k: number,
      reverse: boolean,
      posArr: number[],
      uvArr: number[],
      idxArr: number[]
    ) => {
      const baseV = posArr.length / 3;
      for (let j = 0; j <= profSegs; j++) {
        const jf = j / profSegs;
        const ip = ringInner[k][j];
        const op = ringOuter[k][j];
        posArr.push(ip.x, ip.y, ip.z, op.x, op.y, op.z);
        uvArr.push(0, jf * 3.0, 1, jf * 3.0);
      }
      for (let j = 0; j < profSegs; j++) {
        const in0 = baseV + j * 2;
        const out0 = baseV + j * 2 + 1;
        const in1 = baseV + (j + 1) * 2;
        const out1 = baseV + (j + 1) * 2 + 1;
        if (!reverse) {
          idxArr.push(in0, out0, out1, in0, out1, in1);
        } else {
          idxArr.push(in0, out1, out0, in0, in1, out1);
        }
      }
    };
    addPortalCapTo(0, false, entryCapPos, entryCapUv, entryCapIdx);
    addPortalCapTo(tunSteps, true, exitCapPos, exitCapUv, exitCapIdx);

    const buildShellMesh = (
      posArr: number[],
      uvArr: number[],
      idxArr: number[],
      mat: THREE.Material,
      cast = false
    ) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
      g.setIndex(idxArr);
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      return mesh;
    };
    bg.add(buildShellMesh(dragonPos, dragonUv, dragonIdx, scaleM, true));
    bg.add(buildShellMesh(rockPos, rockUv, rockIdx, dkR, true));
    bg.add(buildShellMesh(innerPos, innerUv, innerIdx, innerCaveM, false));
    bg.add(buildShellMesh(entryCapPos, entryCapUv, entryCapIdx, darkScaleM, true));
    bg.add(buildShellMesh(exitCapPos, exitCapUv, exitCapIdx, dkR, true));

    // Swept Crimson Dragon Dorsal Crest Spines & Glowing Magma Fin Webs tapering cleanly into the volcanic mountain!
    for (let k = 1; k <= splitK - 1; k += 2) {
      const f = k / splitK;
      const topPt = ringOuter[k][Math.floor(profSegs / 2)];
      const frame = tunFrames[k];
      const yaw = Math.atan2(frame.t.x, frame.t.z);
      const spineH = THREE.MathUtils.lerp(2.75, 1.35, f);

      // Broad crimson armored dorsal osteoderm plate hugging the neck ridge
      const plate = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.38, 1.15), darkScaleM);
      plate.position.set(topPt.x, topPt.y - 0.08, topPt.z);
      plate.rotation.y = yaw;
      bg.add(plate);

      // Swept ivory dragon crest horn (angled aerodynamically backward)
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.38, spineH, 5), hornM);
      spike.scale.set(0.36, 1, 1.48);
      spike.position.set(topPt.x, topPt.y + spineH * 0.42, topPt.z);
      spike.rotation.y = yaw;
      spike.rotation.x = 0.42;
      spike.castShadow = true;
      bg.add(spike);

      // Glowing volcanic magma dorsal fin web nestled behind each horn spine
      const web = new THREE.Mesh(new THREE.ConeGeometry(0.22, spineH * 0.72, 4), lavaRibM);
      web.scale.set(0.24, 1, 1.55);
      web.position.set(
        topPt.x + frame.t.x * 0.35,
        topPt.y + spineH * 0.24,
        topPt.z + frame.t.z * 0.35
      );
      web.rotation.y = yaw;
      web.rotation.x = 0.48;
      bg.add(web);
    }

    // Glowing lateral magma flank veins sweeping along the crimson dragon neck before plunging into volcanic basalt
    for (const side of [-1, 1]) {
      const flankPts: THREE.Vector3[] = [];
      const ridgeJ = side > 0 ? 3 : profSegs - 3;
      for (let k = 1; k <= splitK; k += 2) {
        const fp = ringOuter[k][ridgeJ].clone();
        fp.addScaledVector(tunFrames[k].r, side * 0.14);
        flankPts.push(fp);
      }
      const flankCurve = new THREE.CatmullRomCurve3(flankPts, false, 'centripetal');
      bg.add(new THREE.Mesh(new THREE.TubeGeometry(flankCurve, 22, 0.15, 6, false), lavaRibM));
    }

    // Jagged Volcanic Basalt Collar Rocks bridging the crimson dragon neck into the dark volcanic mountain!
    for (let j = 1; j < profSegs; j += 2) {
      const seamPt = ringOuter[splitK][j];
      const crag = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), dkR);
      const s = 1.1 + (j % 3) * 0.22;
      crag.scale.set(s * 1.15, s * 0.95, s * 1.25);
      crag.position.set(seamPt.x, seamPt.y + 0.15, seamPt.z);
      crag.rotation.set(j * 0.5, splitK * 0.3 + j * 0.6, j * 0.25);
      crag.castShadow = true;
      bg.add(crag);
    }

    // Glowing interior dragon ribcage arches & volcanic ember clusters inside the enlarged throat
    for (const k of [4, 9, 13, 17, 22]) {
      const fr = tunFrames[k];
      const ribGroup = new THREE.Group();
      ribGroup.position.set(fr.p.x, fr.p.y + 0.35, fr.p.z);
      const basis = new THREE.Matrix4().makeBasis(fr.r, worldUp, fr.t.clone().negate());
      ribGroup.quaternion.setFromRotationMatrix(basis);

      const archRib = new THREE.Mesh(new THREE.TorusGeometry(3.25, 0.15, 6, 18, Math.PI), lavaRibM);
      ribGroup.add(archRib);

      for (const sx of [-1, 1]) {
        const crys = new THREE.Mesh(new THREE.ConeGeometry(0.26, 1.05, 5), lavaRibM);
        crys.position.set(sx * 2.95, -0.35, 0);
        crys.rotation.z = sx * 0.42;
        ribGroup.add(crys);
      }
      bg.add(ribGroup);
    }
    for (const k of [8, 18]) {
      const fr = tunFrames[k];
      this.glow(bg, fr.p.x, fr.p.y + 2.35, fr.p.z, 7.6, this.gFire, false);
    }

    // Grounded Volcanic Mountain Buttress Boulders anchoring the dragon neck & rear basalt cave into the terrain
    for (const k of [5, 13, 18, 23]) {
      const fr = tunFrames[k];
      for (const side of [-1, 1]) {
        const lateralDist = k >= splitK ? 5.95 : 6.45;
        const bx = fr.p.x + fr.r.x * side * lateralDist;
        const bz = fr.p.z + fr.r.z * side * lateralDist;
        const gy = this.groundY(bx, bz);
        const crag = new THREE.Mesh(new THREE.DodecahedronGeometry(1.0, 0), dkR);
        const s = (k >= splitK ? 1.85 : 1.45) + ((k + (side > 0 ? 2 : 0)) % 3) * 0.35;
        crag.scale.set(s * 1.25, s * 1.15, s * 1.1);
        crag.position.set(bx, gy + s * 0.45, bz);
        crag.rotation.set(0.2 * side, k * 0.7, 0.15 * side);
        crag.castShadow = true;
        bg.add(crag);
      }
    }

    // Giant Sculpted Predatory Crimson Bakunawa Dragon Skull & Heavy Hooked Snout Entrance (>1.75m rider headroom!)
    const entryFr = tunFrames[0];
    const mth = new THREE.Group();
    mth.position.set(entryFr.p.x, entryFr.p.y + 0.35, entryFr.p.z);
    const entryBasis = new THREE.Matrix4().makeBasis(entryFr.r, worldUp, entryFr.t.clone().negate());
    mth.quaternion.setFromRotationMatrix(entryBasis);

    const palateM = new THREE.MeshStandardMaterial({
      color: 0x9e180c,
      emissive: 0xff3b08,
      emissiveIntensity: 1.25,
      roughness: 0.62,
      metalness: 0.08,
    });

    // Continuous 11-Station Lofted 3D Predatory Dragon Upper Skull & Heavy Hooked Snout (z = -3.8m -> +6.65m)
    // Shifts visual weight cleanly from flat front arch into an elongated, high-bridged apex predator profile!
    interface SkullStation {
      z: number;
      halfW: number;
      lipY: number;
      crownY: number;
      palateY: number;
      pinch: number;
    }
    const skullStations: SkullStation[] = [
      { z: -3.8, halfW: 4.95, lipY: 0.05, crownY: 6.45, palateY: 4.3, pinch: 0.32 }, // Rear cranium fused into neck
      { z: -2.5, halfW: 4.82, lipY: 0.15, crownY: 6.72, palateY: 4.35, pinch: 0.38 }, // Mid-cranium dome (horn roots)
      { z: -1.35, halfW: 4.45, lipY: 0.65, crownY: 6.52, palateY: 4.38, pinch: 0.42 }, // Deep-set orbital temple zone
      { z: -0.1, halfW: 3.92, lipY: 1.85, crownY: 6.18, palateY: 4.42, pinch: 0.46 }, // Pre-orbital brow dip
      { z: 1.15, halfW: 3.42, lipY: 3.15, crownY: 6.26, palateY: 4.46, pinch: 0.52 }, // Muscular upper maxilla base
      { z: 2.35, halfW: 2.96, lipY: 3.72, crownY: 6.52, palateY: 4.48, pinch: 0.58 }, // Rising nasal bridge crest
      { z: 3.55, halfW: 2.58, lipY: 3.96, crownY: 6.82, palateY: 4.46, pinch: 0.64 }, // High aggressive nasal arch peak
      { z: 4.65, halfW: 2.28, lipY: 4.06, crownY: 6.76, palateY: 4.42, pinch: 0.58 }, // Bulging nostril boss volume
      { z: 5.55, halfW: 1.85, lipY: 4.26, crownY: 6.38, palateY: 4.54, pinch: 0.44 }, // Heavy hooked nose curve
      { z: 6.22, halfW: 1.24, lipY: 4.16, crownY: 5.52, palateY: 4.48, pinch: 0.28 }, // Hooked predator beak front
      { z: 6.65, halfW: 0.42, lipY: 4.08, crownY: 4.76, palateY: 4.42, pinch: 0.12 }, // Sharp hooked beak tip (>1.4m clear!)
    ];
    const sProfSegs = 12;
    const uPos: number[] = [];
    const uUv: number[] = [];
    const uIdx: number[] = [];
    const pPos: number[] = [];
    const pUv: number[] = [];
    const pIdx: number[] = [];
    const lipPos: number[] = [];
    const lipUv: number[] = [];
    const lipIdx: number[] = [];

    const outerRings: THREE.Vector3[][] = [];
    const palateRings: THREE.Vector3[][] = [];

    for (let k = 0; k < skullStations.length; k++) {
      const st = skullStations[k];
      const kf = k / (skullStations.length - 1);
      const oRing: THREE.Vector3[] = [];
      const pRing: THREE.Vector3[] = [];
      for (let j = 0; j <= sProfSegs; j++) {
        const jf = j / sProfSegs; // 0 = left lip (-X), 0.5 = dorsal ridge (+Y), 1 = right lip (+X)
        const uSigned = jf * 2 - 1; // -1..+1
        const absU = Math.abs(uSigned);
        const theta = (1 - jf) * Math.PI; // PI -> 0 so cos = -1..+1, sin = 0..1..0
        const c = Math.cos(theta);
        const s = Math.sin(theta);

        // Angular reptilian cheek bevel + prominent central dorsal keel along the nasal bridge
        const cheekFlare = Math.pow(absU, 0.78) * Math.sign(uSigned);
        const keel = Math.exp(-Math.pow(uSigned * 3.8, 2)) * st.pinch;
        const lipWave = absU > 0.85 ? Math.sin(st.z * 1.45) * 0.14 : 0; // Scalloped predatory lip edge
        const ox = cheekFlare * st.halfW;
        const oy = st.lipY + Math.pow(s, 0.74) * (st.crownY - st.lipY) + keel + lipWave;
        oRing.push(new THREE.Vector3(ox, oy, st.z));
        uPos.push(ox, oy, st.z);
        uUv.push(kf * 3.4, jf * 2.2);

        // Matching inner glowing molten palate vault (strictly above rider headroom!)
        const inW = Math.max(0.28, st.halfW - (k < 4 ? 0.62 : 0.44));
        const px = c * inW;
        const py = st.lipY + 0.16 + Math.pow(s, 0.85) * Math.max(0.22, st.palateY - st.lipY);
        pRing.push(new THREE.Vector3(px, py, st.z));
        pPos.push(px, py, st.z);
        pUv.push(kf * 2.6, jf * 1.8);
      }
      outerRings.push(oRing);
      palateRings.push(pRing);
    }

    const sStride = sProfSegs + 1;
    for (let k = 0; k < skullStations.length - 1; k++) {
      for (let j = 0; j < sProfSegs; j++) {
        const a = k * sStride + j;
        const b = (k + 1) * sStride + j;
        const c = (k + 1) * sStride + (j + 1);
        const d = k * sStride + (j + 1);
        uIdx.push(a, b, d, b, c, d); // Outward-facing normals on sculpted crimson skull/snout
        pIdx.push(a, d, b, b, d, c); // Inward/downward-facing normals on glowing molten palate
      }
    }

    // Thickened scalloped lip rim bridging outer maxilla edges to inner glowing palate on both flanks
    for (const sideIdx of [0, sProfSegs]) {
      const baseV = lipPos.length / 3;
      const isRight = sideIdx === sProfSegs;
      for (let k = 0; k < skullStations.length; k++) {
        const kf = k / (skullStations.length - 1);
        const op = outerRings[k][sideIdx];
        const ip = palateRings[k][sideIdx];
        lipPos.push(op.x, op.y, op.z, ip.x, ip.y, ip.z);
        lipUv.push(kf * 3.0, 0, kf * 3.0, 1);
      }
      for (let k = 0; k < skullStations.length - 1; k++) {
        const o0 = baseV + k * 2;
        const i0 = baseV + k * 2 + 1;
        const o1 = baseV + (k + 1) * 2;
        const i1 = baseV + (k + 1) * 2 + 1;
        if (!isRight) {
          lipIdx.push(o0, i0, o1, i0, i1, o1);
        } else {
          lipIdx.push(o0, o1, i0, i0, o1, i1);
        }
      }
    }

    // Cap the hooked predator nose beak tip cleanly so there is zero hollow opening at z = +6.65m
    const lastK = skullStations.length - 1;
    const tipCenterV = uPos.length / 3;
    uPos.push(0, 4.36, 6.82);
    uUv.push(3.5, 1.1);
    for (let j = 0; j < sProfSegs; j++) {
      const a = lastK * sStride + j;
      const d = lastK * sStride + (j + 1);
      uIdx.push(a, tipCenterV, d);
    }

    const skullMesh = buildShellMesh(uPos, uUv, uIdx, scaleM, true);
    mth.add(skullMesh);
    const palateMesh = buildShellMesh(pPos, pUv, pIdx, palateM, false);
    mth.add(palateMesh);
    const lipRimMesh = buildShellMesh(lipPos, lipUv, lipIdx, darkScaleM, true);
    mth.add(lipRimMesh);

    // Glowing molten palate roof ribs visible as riders plunge straight into the roaring jaws
    for (const pz of [0.8, 2.2, 3.6, 4.9]) {
      const ribW = THREE.MathUtils.lerp(2.75, 1.35, (pz - 0.8) / 4.2);
      const pRib = new THREE.Mesh(new THREE.TorusGeometry(ribW, 0.11, 6, 14, Math.PI), lavaRibM);
      pRib.scale.set(1, 0.28, 1);
      pRib.position.set(0, 4.18, pz);
      mth.add(pRib);
    }

    // High Armored Nasal Crest Plates sweeping aggressively along the raised snout ridge + Upturned Predator Nose Horn
    const nasalCrestSpec: [number, number, number, number, number][] = [
      [0.45, 6.28, 1.55, 0.55, -0.22],
      [1.65, 6.48, 1.42, 0.64, -0.18],
      [2.85, 6.82, 1.32, 0.72, -0.12],
      [4.05, 7.05, 1.24, 0.78, -0.05],
      [5.05, 6.72, 1.08, 0.62, 0.24],
    ];
    for (const [nz, ny, nw, nh, rx] of nasalCrestSpec) {
      const nPlate = new THREE.Mesh(new THREE.BoxGeometry(nw, nh, 1.15), darkScaleM);
      nPlate.position.set(0, ny, nz);
      nPlate.rotation.x = rx;
      nPlate.castShadow = true;
      mth.add(nPlate);

      const nFin = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.12, 5), hornM);
      nFin.scale.set(0.45, 1, 1.45);
      nFin.position.set(0, ny + nh * 0.68, nz - 0.08);
      nFin.rotation.x = -0.45;
      mth.add(nFin);
    }

    // Bold Upturned Predator Nose Horn atop the hooked snout peak + forward hooked nose beak spur
    const noseHorn = new THREE.Mesh(new THREE.ConeGeometry(0.44, 2.25, 6), hornM);
    noseHorn.scale.set(0.65, 1, 1.25);
    noseHorn.position.set(0, 7.12, 5.18);
    noseHorn.rotation.x = -0.36;
    noseHorn.castShadow = true;
    mth.add(noseHorn);

    const beakSpur = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.25, 5), darkScaleM);
    beakSpur.position.set(0, 5.48, 6.32);
    beakSpur.rotation.x = Math.PI * 0.38;
    mth.add(beakSpur);

    // Swept Rear Crown Crest Horn anchored deep on the mid-rear cranium
    const crownCrest = new THREE.Mesh(new THREE.ConeGeometry(0.66, 3.15, 6), hornM);
    crownCrest.scale.set(0.52, 1, 1.38);
    crownCrest.position.set(0, 7.55, -2.15);
    crownCrest.rotation.x = -0.52;
    mth.add(crownCrest);

    // Furious furrowed V-snarl glabella plate deep between the recessed mid-cranium eyes!
    const glabella = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.68, 1.75), darkScaleM);
    glabella.position.set(0, 6.42, -0.85);
    glabella.rotation.x = 0.26;
    mth.add(glabella);

    // Deep-Set Glowing Slit Eyes & Sweeping Horned Brow Shields recessed toward the MID-CRANIUM (z = -1.35m!)
    // Creates a dramatic ~8m predatory snout-to-cranium silhouette with blazing eyes visible from front & profile!
    for (const s of [-1, 1]) {
      const eyeGrp = new THREE.Group();
      eyeGrp.position.set(s * 3.72, 4.92, -1.35);
      // Angled outward & forward from the mid-cranium temples with sharp angry V-scowl (\ /) on rotation.z!
      eyeGrp.rotation.set(0.06, s * 0.62, s * 0.36);

      // Deep charred obsidian orbital cavity framing the recessed glowing eye
      const eyeSocket = new THREE.Mesh(new THREE.SphereGeometry(1.18, 14, 10), socketM);
      eyeSocket.scale.set(1.56, 0.84, 0.74);
      eyeSocket.position.set(0, 0, -0.14);
      eyeGrp.add(eyeSocket);

      // Blazing hellfire-gold/red glowing eyeball narrowed into a ferocious predatory slit glare
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.95, 16, 12), eyeM);
      e.scale.set(1.52, 0.66, 0.86);
      e.position.set(0, -0.04, 0.16);
      eyeGrp.add(e);
      this.eyes.push(e);

      // Razor-thin pitch-black vertical reptilian slit pupil staring wrathfully down the track
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 10), pupilM);
      pupil.scale.set(0.18, 0.92, 0.22);
      pupil.position.set(-s * 0.08, -0.05, 0.92);
      pupil.rotation.z = -s * 0.24;
      eyeGrp.add(pupil);

      // Heavy angled dark upper eyelid slicing diagonally over the top of the eye in pure wrath
      const angryLid = new THREE.Mesh(new THREE.BoxGeometry(3.28, 0.74, 1.58), socketM);
      angryLid.position.set(-s * 0.1, 0.56, 0.38);
      angryLid.rotation.z = s * 0.16;
      angryLid.rotation.x = 0.22;
      eyeGrp.add(angryLid);

      // Sweeping Horned Brow Shield curving dramatically from the nasal brow ridge back over the recessed temple!
      const browShieldCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-s * 1.95, 0.78, 0.65),
        new THREE.Vector3(-s * 0.35, 1.05, 0.42),
        new THREE.Vector3(s * 1.15, 1.38, -0.12),
        new THREE.Vector3(s * 2.25, 1.85, -1.15),
      ]);
      const browShield = new THREE.Mesh(
        new THREE.TubeGeometry(browShieldCurve, 14, 0.44, 7, false),
        darkScaleM
      );
      browShield.castShadow = true;
      eyeGrp.add(browShield);

      // Jagged triplet of swept brow-shield horns erupting along the sweeping orbital crest
      const browSpikes: [number, number, number, number, number][] = [
        [s * 0.35, 1.42, 0.18, 1.45, 0.32],
        [s * 1.35, 1.62, -0.22, 2.05, 0.56],
        [s * 2.25, 2.02, -1.08, 2.45, 0.78],
      ];
      for (const [bx, by, bz, bh, bTilt] of browSpikes) {
        const bSpk = new THREE.Mesh(new THREE.ConeGeometry(0.32, bh, 5), hornM);
        bSpk.position.set(bx, by, bz);
        bSpk.rotation.set(-0.46, 0, -s * bTilt);
        eyeGrp.add(bSpk);
      }

      // Armored lower orbital cheekbone ridge pushing upward in an angry squint
      const lowerSquint = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.42, 1.25), darkScaleM);
      lowerSquint.position.set(s * 0.08, -0.74, 0.24);
      lowerSquint.rotation.z = s * 0.08;
      eyeGrp.add(lowerSquint);

      // Blazing ocular flare halo radiating from each deep-set eye
      this.glow(eyeGrp, 0, -0.04, 1.0, 7.0, this.gFire);
      mth.add(eyeGrp);

      // Aggressive Flared Snout Wrinkle Ridges & Massive Sculpted Volcanic Nostrils on the high hooked nose!
      const snarlRidge = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.46, 2.85), darkScaleM);
      snarlRidge.position.set(s * 1.52, 5.65, 3.05);
      snarlRidge.rotation.y = s * 0.22;
      snarlRidge.rotation.z = s * 0.26;
      mth.add(snarlRidge);

      const nostrilHood = new THREE.Mesh(new THREE.SphereGeometry(0.82, 10, 8), darkScaleM);
      nostrilHood.scale.set(1.02, 0.92, 1.72);
      nostrilHood.position.set(s * 1.42, 5.42, 4.92);
      nostrilHood.rotation.y = s * 0.24;
      mth.add(nostrilHood);

      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 6), lavaRibM);
      nostril.scale.set(0.85, 0.78, 1.35);
      nostril.position.set(s * 1.48, 5.22, 5.45);
      mth.add(nostril);
      this.glow(mth, s * 1.58, 5.22, 5.72, 3.2, this.gFire, true);

      // Further-Recessed Massive Sweeping Curved Primary Dragon Horns rooted deep in the mid-rear cranium!
      const hornCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 2.55, 5.95, -2.45),
        new THREE.Vector3(s * 3.65, 7.35, -3.95),
        new THREE.Vector3(s * 4.55, 8.55, -6.1),
        new THREE.Vector3(s * 4.95, 9.05, -8.2),
      ]);
      const mainHorn = new THREE.Mesh(new THREE.TubeGeometry(hornCurve, 18, 0.48, 8, false), hornM);
      mainHorn.castShadow = true;
      mth.add(mainHorn);

      const hornTipCone = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.75, 8), hornM);
      hornTipCone.position.set(s * 5.12, 9.28, -8.95);
      hornTipCone.rotation.set(-1.32, 0, -s * 0.22);
      mth.add(hornTipCone);

      // Secondary branching crown horn tine + lower rear temple horn
      const tine = new THREE.Mesh(new THREE.ConeGeometry(0.3, 2.05, 6), hornM);
      tine.position.set(s * 4.05, 8.38, -4.15);
      tine.rotation.set(-0.24, 0, -s * 0.4);
      mth.add(tine);

      const lowerHornCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 3.85, 4.05, -2.55),
        new THREE.Vector3(s * 4.85, 4.35, -4.25),
        new THREE.Vector3(s * 5.35, 4.95, -6.15),
      ]);
      mth.add(new THREE.Mesh(new THREE.TubeGeometry(lowerHornCurve, 12, 0.28, 7, false), hornM));

      // Heavy Sculpted Armored Jaw-Hinge Cheek Plates & Swept Spurs framing the open roaring mouth
      const hingeArmor = new THREE.Mesh(new THREE.BoxGeometry(1.38, 3.25, 2.95), darkScaleM);
      hingeArmor.position.set(s * 4.35, 1.65, -0.75);
      hingeArmor.rotation.z = s * 0.14;
      hingeArmor.rotation.y = -s * 0.16;
      hingeArmor.castShadow = true;
      mth.add(hingeArmor);

      // Glowing volcanic magma fissure pulsing inside the heavy jaw hinge joint
      const hingeVent = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.85, 0.35), lavaRibM);
      hingeVent.position.set(s * 4.95, 1.45, -0.45);
      hingeVent.rotation.z = s * 0.18;
      mth.add(hingeVent);

      for (let fi = 0; fi < 3; fi++) {
        const cheekHorn = new THREE.Mesh(
          new THREE.ConeGeometry(0.38 - fi * 0.04, 2.85 - fi * 0.3, 6),
          fi === 1 ? lavaRibM : hornM
        );
        cheekHorn.scale.set(0.55, 1, 1.18);
        cheekHorn.position.set(s * (4.78 - fi * 0.12), 2.55 - fi * 1.05, -0.95 - fi * 0.22);
        cheekHorn.rotation.set(-0.56, 0, -s * (1.08 + fi * 0.16));
        mth.add(cheekHorn);
      }
    }

    // Jagged Overhanging Upper Lip Fangs (12 graduated predator fangs strictly clear of raised-arm riders!)
    const upperFangs: [number, number, number, number][] = [
      [-1.08, 4.26, 5.88, 1.02], // Front hooked beak saber-fangs (>1.0m clear over raised-arm riders!)
      [1.08, 4.26, 5.88, 1.02],
      [-1.78, 4.08, 4.95, 1.42], // Massive primary upper canines!
      [1.78, 4.08, 4.95, 1.42],
      [-2.28, 4.02, 3.85, 0.96],
      [2.28, 4.02, 3.85, 0.96],
      [-2.74, 3.82, 2.75, 1.24],
      [2.74, 3.82, 2.75, 1.24],
      [-3.18, 3.35, 1.65, 1.02],
      [3.18, 3.35, 1.65, 1.02],
      [-3.62, 2.45, 0.55, 1.16],
      [3.62, 2.45, 0.55, 1.16],
    ];
    for (const [fx, fy, fz, flen] of upperFangs) {
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.24, flen, 6), hornM);
      fang.position.set(fx, fy - flen * 0.34, fz);
      fang.rotation.x = Math.PI + 0.14;
      fang.rotation.z = -Math.sign(fx) * 0.14;
      fang.castShadow = true;
      mth.add(fang);
    }

    // Sculpted Elongated Armored Crimson Lower Dragon Mandible resting safely below track spine & bogies
    const lowerJaw = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 3.05, 5.25, 10), scaleM);
    lowerJaw.rotation.x = Math.PI / 2 - 0.08;
    lowerJaw.scale.set(1.08, 1.0, 0.3);
    lowerJaw.position.set(0, -2.48, 2.15);
    lowerJaw.castShadow = true;
    mth.add(lowerJaw);

    // Armored forked dragon chin & curved chin blade at the front of the lower mandible
    const chinArmor = new THREE.Mesh(new THREE.SphereGeometry(1.22, 10, 8), darkScaleM);
    chinArmor.scale.set(1.12, 0.56, 1.35);
    chinArmor.position.set(0, -2.55, 4.65);
    mth.add(chinArmor);

    const chinSpike = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.95, 5), hornM);
    chinSpike.position.set(0, -3.05, 5.15);
    chinSpike.rotation.x = Math.PI - 0.62;
    mth.add(chinSpike);

    // Glowing molten lower jaw floor / lava tongue deep inside the roaring mouth
    const lavaTongue = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 1.55, 3.85, 8), palateM);
    lavaTongue.rotation.x = Math.PI / 2 - 0.06;
    lavaTongue.scale.set(1.0, 1.0, 0.18);
    lavaTongue.position.set(0, -1.96, 2.05);
    mth.add(lavaTongue);

    for (const sx of [-1, 1]) {
      const jSide = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.68, 3.85), darkScaleM);
      jSide.position.set(sx * 3.25, -1.22, 0.95);
      jSide.rotation.z = sx * 0.22;
      jSide.rotation.y = -sx * 0.22;
      mth.add(jSide);

      const lowerFangs: [number, number, number, number][] = [
        [sx * 2.75, -0.95, 1.15, 1.05],
        [sx * 2.25, -1.12, 2.35, 0.96],
        [sx * 1.65, -1.28, 3.55, 1.18],
        [sx * 1.02, -1.36, 4.45, 0.94],
      ];
      for (const [lx, ly, lz, llen] of lowerFangs) {
        const lFang = new THREE.Mesh(new THREE.ConeGeometry(0.2, llen, 6), hornM);
        lFang.position.set(lx, ly, lz);
        lFang.rotation.x = -0.12;
        lFang.rotation.z = sx * 0.12;
        mth.add(lFang);
      }
    }

    // Secondary glowing magma cheek veins along the upper maxilla & jaw hinges (Eco LOD)
    const dragonDetail = new THREE.Group();
    for (const s of [-1, 1]) {
      const cheekVein = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 3.65), lavaRibM);
      cheekVein.position.set(s * 2.95, 4.45, 2.25);
      cheekVein.rotation.y = s * 0.28;
      cheekVein.rotation.z = s * 0.22;
      dragonDetail.add(cheekVein);
    }
    this.addDetail(mth, dragonDetail);
    this.glow(mth, 0, 1.45, 1.25, 8.4, this.gFire, true);
    bg.add(mth);

    // Jagged Volcanic Basalt Cave Exit Portal (Western Exit at uEnd — fades naturally into volcanic shoreline rock!)
    const exitFr = tunFrames[tunSteps];
    const exitPort = new THREE.Group();
    exitPort.position.set(exitFr.p.x, exitFr.p.y + 0.35, exitFr.p.z);
    const exitBasis = new THREE.Matrix4().makeBasis(exitFr.r.clone().negate(), worldUp, exitFr.t.clone());
    exitPort.quaternion.setFromRotationMatrix(exitBasis);

    // Rugged basalt cave rim arch (completely open overhead clearance >1.75m!)
    const exitArch = new THREE.Mesh(new THREE.TorusGeometry(3.78, 0.72, 7, 16, Math.PI), dkR);
    exitArch.position.y = 0.22;
    exitPort.add(exitArch);

    // Layered jagged basalt boulders crowning the volcanic cave mouth (strictly outside inner cave radius)
    const caveRimCrags: [number, number, number, number, number, number][] = [
      [-3.85, 2.35, 0.15, 1.35, 1.25, 1.15],
      [-2.45, 4.15, 0.22, 1.45, 1.12, 1.2],
      [0.0, 4.78, 0.18, 1.75, 1.05, 1.35],
      [2.45, 4.15, 0.22, 1.45, 1.12, 1.2],
      [3.85, 2.35, 0.15, 1.35, 1.25, 1.15],
      [-4.45, -0.45, 0.45, 1.65, 1.95, 1.55],
      [4.45, -0.45, 0.45, 1.65, 1.95, 1.55],
    ];
    for (let ci = 0; ci < caveRimCrags.length; ci++) {
      const [cx, cy, cz, sx, sy, sz] = caveRimCrags[ci];
      const crag = new THREE.Mesh(new THREE.DodecahedronGeometry(0.92, 0), dkR);
      crag.scale.set(sx, sy, sz);
      crag.position.set(cx, cy, cz);
      crag.rotation.set(ci * 0.55, ci * 0.85, ci * 0.35);
      crag.castShadow = true;
      exitPort.add(crag);
    }

    // Subtle volcanic magma fissures glowing along the lower basalt cave walls
    for (const sx of [-1, 1]) {
      const exFissure = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.12, 5), lavaRibM);
      exFissure.position.set(sx * 3.35, -0.42, 0.25);
      exFissure.rotation.z = sx * 0.32;
      exitPort.add(exFissure);
    }
    this.glow(exitPort, 0, 1.25, -0.25, 5.4, this.gFire, true);
    bg.add(exitPort);

    const bakTimberM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: this.tex.narraWood(),
        bumpMap: this.tex.narraWoodBump(),
        color: 0xc29a82,
        roughness: 0.64,
      }),
      0.055
    );
    const bakRoofM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: this.tex.roofTile(),
        bumpMap: this.tex.roofTileBump(),
        color: 0xffffff,
        roughness: 0.58,
      }),
      0.095
    );

    this.bakunawaEnhancements = buildBakunawaEnhancements({
      parent: bg,
      frames: bF,
      railHalfW,
      spineDrop,
      uStart,
      uEnd,
      groundY: (x, z) => this.groundY(x, z),
      addGlow: (p, x, y, z, s, m, opt) => this.glow(p, x, y, z, s, m, opt),
      addDetail: (p, ch) => this.addDetail(p, ch),
      gFire: this.gFire,
      gGold: this.gGold,
      scaleMat: scaleM,
      hornMat: hornM,
      basaltMat: dkR,
      lavaMat: lavaRibM,
      spineMat: spM,
      supportMat: supMat,
      footingMat: footMat,
      timberMat: bakTimberM,
      roofMat: bakRoofM,
      collisionWorld: this.collisionWorld,
    });
    const bCars = this.bakunawaEnhancements.cars;
    this.scene.add(bg);
    this.bakunawa = { f: bF, cars: bCars, p: 0.195, kmh: 62 };

    /* --- RIDE 1: LIPAD NG SARIMANOK (Top-Left Wing — Mythical Suspended Sky-Glider) --- */
    const sg = new THREE.Group();
    // Elevated sky-arc flight track soaring cleanly ABOVE the Bakunawa Dragon's North Horn
    // (horn tips peak at Y~14.5m near X=-38.5, Z=-21.2; lowest banked Sarimanok wingtip clears >3.4m above!)
    const sCurve = new THREE.CatmullRomCurve3(
      (
        [
          [-40.5, 22.4, -25.2],
          [-43.2, 23.4, -33.2],
          [-33.0, 22.6, -40.0],
          [-19.0, 21.0, -39.5],
          [-6.5, 18.2, -34.2],
          [-5.5, 16.4, -27.2],
          [-15.2, 17.2, -24.0],
          [-28.2, 20.6, -23.8],
        ] as [number, number, number][]
      ).map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      true,
      'catmullrom',
      0.5
    );

    // Rich Maranao Sarimanok PBR Palette (Hammered Gold, Royal Maroon, Iridescent Cyan, Emerald & Magenta)
    const sRailM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: rideGold,
        bumpMap: rideGoldBump,
        color: 0xf4dc94,
        emissive: 0xc2952c,
        emissiveIntensity: 0.62,
        metalness: 0.78,
        roughness: 0.24,
      }),
      0.035
    );
    const sSpineM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: rideStucco,
        bumpMap: rideStuccoBump,
        color: 0x5d1122,
        metalness: 0.42,
        roughness: 0.44,
      }),
      0.04
    );
    const sTowerStone = this.regBump(
      new THREE.MeshStandardMaterial({
        map: this.tex.ashlarStone(),
        bumpMap: this.tex.ashlarStoneBump(),
        color: 0xf2e4c8,
        roughness: 0.66,
      }),
      0.055
    );
    const sTowerPlinth = this.regBump(
      new THREE.MeshStandardMaterial({
        map: this.tex.adobePlinth(),
        bumpMap: this.tex.adobePlinthBump(),
        color: 0xffffff,
        roughness: 0.8,
      }),
      0.085
    );
    const sCy = new THREE.MeshStandardMaterial({
      color: 0x8efbff,
      emissive: 0x2df3ff,
      emissiveIntensity: 1.75,
      metalness: 0.25,
      roughness: 0.22,
    });
    const sMag = new THREE.MeshStandardMaterial({
      color: 0xff4f9a,
      emissive: 0xc41868,
      emissiveIntensity: 1.15,
      metalness: 0.32,
      roughness: 0.3,
    });
    const sEm = new THREE.MeshStandardMaterial({
      color: 0x3ef09a,
      emissive: 0x16a862,
      emissiveIntensity: 1.1,
      metalness: 0.3,
      roughness: 0.28,
    });
    const sCrim = new THREE.MeshStandardMaterial({
      color: 0xd91c34,
      emissive: 0x7d0a1a,
      emissiveIntensity: 0.55,
      roughness: 0.38,
    });
    const sLeather = new THREE.MeshStandardMaterial({
      color: 0x2a1410,
      roughness: 0.72,
    });
    const sGlass = new THREE.MeshStandardMaterial({
      color: 0xfff5dc,
      emissive: 0xd4af37,
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.44,
      roughness: 0.12,
      metalness: 0.25,
    });
    const sOrbM = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xffcf66,
      emissiveIntensity: 1.9,
    });

    // 1A. Twin-Rail Ornamental Sky-Monorail Spine + Glowing Underside Track Beacons
    sg.add(new THREE.Mesh(new THREE.TubeGeometry(sCurve, 150, 0.28, 8, true), sRailM));
    const upperTrackPts: THREE.Vector3[] = [];
    const trackSegs = 64;
    for (let i = 0; i < trackSegs; i++) {
      const p = sCurve.getPointAt(i / trackSegs);
      upperTrackPts.push(new THREE.Vector3(p.x, p.y + 0.42, p.z));
    }
    const upperTrackCurve = new THREE.CatmullRomCurve3(upperTrackPts, true, 'catmullrom', 0.5);
    sg.add(new THREE.Mesh(new THREE.TubeGeometry(upperTrackCurve, 140, 0.14, 6, true), sSpineM));

    // Structural truss struts & glowing cyan rail beacons linking the twin monorail tubes
    const strutCount = 48;
    const strutI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.42, 0.22), cG, strutCount);
    const beaconI = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 6, 6), sCy, strutCount);
    for (let i = 0; i < strutCount; i++) {
      const u = i / strutCount;
      const p = sCurve.getPointAt(u);
      const tDir = sCurve.getTangentAt(u).normalize();
      const yaw = Math.atan2(tDir.x, tDir.z);
      this._d.position.set(p.x, p.y + 0.21, p.z);
      this._d.rotation.set(0, yaw, 0);
      this._d.scale.set(1, 1, 1);
      this._d.updateMatrix();
      strutI.setMatrixAt(i, this._d.matrix);

      this._d.position.set(p.x, p.y + 0.54, p.z);
      this._d.updateMatrix();
      beaconI.setMatrixAt(i, this._d.matrix);
    }
    [strutI, beaconI].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      sg.add(m);
    });

    // 1B. 12 Sculpted Heritage Support Towers placed 3.85m INWARD from track with Overhead Tensioned Cantilevers
    // Guarantees >0.40m open air clearance even for maximum-banked Sarimanok wings (wing sweep <= 3.12m)
    const towerCount = 12;
    const sTrackDetail = new THREE.Group();
    for (let i = 0; i < towerCount; i++) {
      const u = i / towerCount;
      const p = sCurve.getPointAt(u);
      const rawT = sCurve.getTangentAt(u).normalize();
      const rightV = new THREE.Vector3().crossVectors(this._upRef, rawT).normalize();
      // Point INWARD toward the spacious loop center so outward-banked chariots swing AWAY from the shafts
      const inDir = rightV.clone().negate();
      const sideOff = 3.85;
      const tx = p.x + inDir.x * sideOff;
      const tz = p.z + inDir.z * sideOff;
      const gy = this.groundY(tx, tz);
      // Tower capital sits cleanly ABOVE the twin monorail spine so overhead cantilever never enters wing sweep
      const h = Math.max(3.2, p.y + 0.96 - gy);
      const yaw = Math.atan2(inDir.x, inDir.z);

      const tGrp = new THREE.Group();
      tGrp.position.set(tx, gy, tz);
      tGrp.rotation.y = yaw;

      // Grounded octagonal adobe footing & hammered-gold base collar
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.86, 0.95, 8), sTowerPlinth);
      plinth.position.y = 0.45;
      tGrp.add(plinth);
      const baseCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.62, 0.24, 8), cG);
      baseCollar.position.y = 1.02;
      tGrp.add(baseCollar);

      // Tapered ashlar stone tower shaft (register solid cylinder so Explore camera respects it too)
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, h - 0.85, 8), sTowerStone);
      shaft.position.y = 0.95 + (h - 0.85) * 0.5;
      shaft.castShadow = true;
      tGrp.add(shaft);
      this.collisionWorld.addCylinder(tx, tz, 0.65, gy, gy + h + 1.8, true);

      const midBand = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.58, 8), sSpineM);
      midBand.position.y = h * 0.46;
      tGrp.add(midBand);
      const midGold = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.14, 8), cG);
      midGold.position.y = h * 0.46 + 0.32;
      tGrp.add(midGold);

      // Upper gilded crown capital & elevated overhead cantilever girder reaching ABOVE the monorail spine
      const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.34, 0.36, 8), cG);
      topCap.position.y = h;
      tGrp.add(topCap);

      const cArm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, sideOff + 0.52), sSpineM);
      cArm.position.set(0, h + 0.1, -sideOff * 0.5);
      tGrp.add(cArm);
      const cGold = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.11, sideOff + 0.58), cG);
      cGold.position.set(0, h + 0.28, -sideOff * 0.5);
      tGrp.add(cGold);

      // Vertical suspension clamp dropping strictly from overhead girder down onto the upper rail spine (above bogie)
      const trackClamp = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.58, 0.32), cG);
      trackClamp.position.set(0, h - 0.26, -sideOff);
      tGrp.add(trackClamp);

      // Upper mast & angled tension tie-strut ABOVE the girder (keeps underside wing envelope 100% unobstructed)
      const topMast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 1.85, 8), cG);
      topMast.position.set(0, h + 1.05, 0);
      tGrp.add(topMast);
      const tieLen = Math.hypot(sideOff * 0.72, 1.45);
      const tieStrut = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, tieLen), cG);
      tieStrut.position.set(0, h + 0.96, -sideOff * 0.36);
      tieStrut.rotation.x = -Math.atan2(1.45, sideOff * 0.72);
      tGrp.add(tieStrut);

      // Ornamental spire finial & glowing warm lantern crown atop the upper mast
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.9, 6), cG);
      spire.position.set(0, h + 2.38, 0);
      tGrp.add(spire);
      const tLantern = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), sOrbM);
      tLantern.position.set(0, h + 1.92, 0);
      tGrp.add(tLantern);

      sg.add(tGrp);
      if (i % 2 === 0) {
        this.glow(sg, tx, gy + h + 1.92, tz, 3.6, this.gGold, true);
      }
    }

    // 1C. 3 Illuminated Aerial Sarimanok Celestial Sky-Gate Portals (widened to 4.02m inner radius for generous wing clearance)
    const gateSpecs: { u: number; accent: THREE.Material; glowMat: THREE.SpriteMaterial }[] = [
      { u: 0.16, accent: sCy, glowMat: this.gCyan },
      { u: 0.48, accent: sMag, glowMat: this.gPurp },
      { u: 0.78, accent: sEm, glowMat: this.gEmer },
    ];
    for (const gs of gateSpecs) {
      const p = sCurve.getPointAt(gs.u);
      const tDir = sCurve.getTangentAt(gs.u).normalize();
      const rt = new THREE.Vector3().crossVectors(this._upRef, tDir).normalize();
      const up = new THREE.Vector3().crossVectors(tDir, rt).normalize();

      const gate = new THREE.Group();
      gate.position.set(p.x, p.y - 1.45, p.z);
      gate.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(rt, up, tDir));

      const outerHalo = new THREE.Mesh(new THREE.TorusGeometry(4.35, 0.22, 8, 32), cG);
      gate.add(outerHalo);
      const innerHalo = new THREE.Mesh(new THREE.TorusGeometry(4.02, 0.08, 6, 32), gs.accent);
      gate.add(innerHalo);

      // Ornate Maranao okir feather crest crowning top & flanks of each sky-gate
      for (let fi = -2; fi <= 2; fi++) {
        const fa = fi * 0.22;
        const flen = 1.55 - Math.abs(fi) * 0.22;
        const plume = new THREE.Mesh(
          new THREE.ConeGeometry(0.22, flen, 5),
          fi === 0 ? gs.accent : cG
        );
        plume.position.set(
          Math.sin(fa) * (4.42 + flen * 0.45),
          Math.cos(fa) * (4.42 + flen * 0.45),
          0
        );
        plume.rotation.z = -fa;
        gate.add(plume);
      }
      for (const sx of [-1, 1]) {
        const sideJewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), gs.accent);
        sideJewel.position.set(sx * 4.35, 0, 0);
        gate.add(sideJewel);
      }
      this.glow(gate, 0, 4.5, 0, 6.4, gs.glowMat, true);
      sTrackDetail.add(gate);
    }
    this.addDetail(sg, sTrackDetail);

    // 1D. 4 Sculpted Mythological Sarimanok Winged Sky-Glider Vehicles
    const sCarriages: {
      mt: THREE.Group;
      sw: THREE.Group;
      lWing: THREE.Group;
      rWing: THREE.Group;
      tail: THREE.Group;
      off: number;
    }[] = [];

    const accentMats = [sCy, sMag, sEm, sCy];
    const glowMats = [this.gCyan, this.gPurp, this.gEmer, this.gCyan];

    for (let i = 0; i < 4; i++) {
      const accentM = accentMats[i];
      const gMat = glowMats[i];
      const mt = new THREE.Group();

      // Overhead Track Bogie Carriage riding flush on the golden monorail
      const bogie = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.46, 1.38), sSpineM);
      bogie.position.y = 0.06;
      mt.add(bogie);
      const bogieTrim = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 1.48), cG);
      bogieTrim.position.y = 0.28;
      mt.add(bogieTrim);
      for (const sx of [-0.36, 0.36]) {
        for (const sz of [-0.42, 0.42]) {
          const whl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.12, 8), cG);
          whl.rotation.z = Math.PI / 2;
          whl.position.set(sx, 0.04, sz);
          mt.add(whl);
        }
      }
      const gimbal = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), cG);
      gimbal.position.y = -0.18;
      mt.add(gimbal);

      const sw = new THREE.Group();
      sw.position.y = -0.18;
      mt.add(sw);

      // Swept-back Twin Gilded Suspension Yoke (mounted behind the cockpit so POV view is 100% unobstructed)
      for (const sx of [-0.18, 0.18]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 1.56, 7), cG);
        strut.position.set(sx, -0.74, -0.26);
        strut.rotation.x = -0.24;
        sw.add(strut);
      }
      const sariBodyM = getPearlWhitePlumageMaterial();
      const sariGoldM = getChampagneGoldMaterial();
      // Sleek sculpted teardrop yoke fairing matching the Royal Maroon rooster torso (zero boxy edges)
      const yokeFairing = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 8), sariBodyM);
      yokeFairing.scale.set(1.05, 0.56, 1.38);
      yokeFairing.position.set(0, -1.42, -0.44);
      sw.add(yokeFairing);
      const yokeCrest = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), sariGoldM);
      yokeCrest.position.set(0, -1.36, -0.14);
      sw.add(yokeCrest);

      // Open 2-Rider Cockpit with Leather Bucket Seats, Champagne Windscreen & Gilded Shoulder Restraints
      // (Curved avian belly, keel filigree & side accent ribbons are seamlessly sculpted in attachSarimanokHeadAndTalons)
      const cockpitRim = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.075, 6, 16), cG);
      cockpitRim.rotation.x = Math.PI / 2;
      cockpitRim.scale.set(1.02, 1.36, 1);
      cockpitRim.position.set(0, -1.5, 0.02);
      sw.add(cockpitRim);

      const windShield = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.48, 0.24, 12, 1, true, -0.9, 1.8), sGlass);
      windShield.position.set(0, -1.4, 0.42);
      windShield.rotation.x = -0.35;
      sw.add(windShield);

      for (const sx of [-0.21, 0.21]) {
        const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.48, 0.12), sLeather);
        seatBack.position.set(sx, -1.54, -0.22);
        seatBack.rotation.x = -0.15;
        sw.add(seatBack);
        const harness = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.032, 5, 10, Math.PI), cG);
        harness.position.set(sx, -1.36, -0.1);
        harness.rotation.x = 0.65;
        sw.add(harness);
      }

      // Continuous Curved Rooster Belly-to-Breast-to-Neck Hull, Hackle Cape, Hooked Gold Beak,
      // Tall 7-Point Serrated Crimson Comb, Twin Crimson Wattles & Ventral Gilded Talons
      const sarimanokMats = {
        gold: cG,
        crimson: sCrim,
        emerald: sEm,
        magenta: sMag,
        accent: accentM,
        orb: sOrbM,
        maroon: sMar,
      };
      attachSarimanokHeadAndTalons(sw, sarimanokMats);

      // Articulated Multi-Tiered Royal-Maroon, Gold & Celestial-Jewel Feather Wings
      const lWing = buildSarimanokWing(-1, sarimanokMats, (parent, obj) => this.addDetail(parent, obj));
      const rWing = buildSarimanokWing(1, sarimanokMats, (parent, obj) => this.addDetail(parent, obj));
      sw.add(lWing);
      sw.add(rWing);

      // Proud High-Arching 9-Plume Sun-Gold & Royal-Maroon Rooster Sickle Tail Fan
      const tail = buildSarimanokTail(sarimanokMats);
      sw.add(tail);

      this.glow(sw, 0, -1.76, 0.2, 4.4, gMat);
      sg.add(mt);
      sCarriages.push({ mt, sw, lWing, rWing, tail, off: i * 0.25 });
    }
    this.scene.add(sg);
    this.sarimanok = { curve: sCurve, list: sCarriages, p: 0.08 };

    /* --- RIDE 3: TORE NG GINTONG SUSI (Top-Right Wing) --- */
    const tw = new THREE.Group();
    tw.position.set(16, 0, -34);
    const tSt = this.regBump(
      new THREE.MeshStandardMaterial({
        map: this.tex.adobePlinth(),
        bumpMap: this.tex.adobePlinthBump(),
        color: 0x6a2c3a,
        roughness: 0.68,
      }),
      0.075
    );
    const bGd = this.regBump(
      new THREE.MeshStandardMaterial({
        map: rideGold,
        bumpMap: rideGoldBump,
        color: 0xfff2bc,
        emissive: 0xffd275,
        emissiveIntensity: 1.55,
        metalness: 0.68,
        roughness: 0.24,
      }),
      0.035
    );
    const fT = this.tex.filigree();
    const shM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: fT,
        emissiveMap: fT,
        bumpMap: this.tex.filigreeBump(),
        emissive: 0xffcc66,
        emissiveIntensity: 0.92,
        metalness: 0.5,
        roughness: 0.42,
      }),
      0.065
    );

    const tb = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.2, 2.2, 8), tSt);
    tb.position.y = 1.1;
    tb.castShadow = true;
    tw.add(tb);

    // 8 Octagonal stone buttress piers anchoring the Drop Tower base
    for (let bi = 0; bi < 8; bi++) {
      const a = (bi / 8) * Math.PI * 2;
      const butt = new THREE.Mesh(new THREE.BoxGeometry(0.92, 2.6, 1.35), tSt);
      butt.position.set(Math.cos(a) * 4.55, 1.25, Math.sin(a) * 4.55);
      butt.rotation.y = -a + Math.PI / 2;
      butt.rotation.x = 0.16;
      tw.add(butt);
      const bCap = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.18, 1.4), bGd);
      bCap.position.set(Math.cos(a) * 4.42, 2.52, Math.sin(a) * 4.42);
      bCap.rotation.y = -a + Math.PI / 2;
      tw.add(bCap);
    }

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(3.2, 32.5, 3.2), shM);
    shaft.position.y = 18.4;
    shaft.castShadow = true;
    tw.add(shaft);

    for (const sx of [-1.66, 1.66]) {
      for (const sz of [-1.66, 1.66]) {
        const rb = new THREE.Mesh(new THREE.BoxGeometry(0.26, 33, 0.26), bGd);
        rb.position.set(sx, 18.4, sz);
        tw.add(rb);
      }
    }

    // Vertical twin guide-track rails along all 4 shaft faces + railed observation deck balconies (Eco LOD)
    const twDetail = new THREE.Group();
    const guideRailM = new THREE.MeshStandardMaterial({
      color: 0xd9e1e8,
      metalness: 0.85,
      roughness: 0.26,
    });
    for (const side of [-1, 1]) {
      for (const off of [-0.52, 0.52]) {
        const gZ = new THREE.Mesh(new THREE.BoxGeometry(0.11, 31.8, 0.14), guideRailM);
        gZ.position.set(off, 18.4, side * 1.64);
        twDetail.add(gZ);
        const gX = new THREE.Mesh(new THREE.BoxGeometry(0.14, 31.8, 0.11), guideRailM);
        gX.position.set(side * 1.64, 18.4, off);
        twDetail.add(gX);
      }
    }

    // Sleek vertical copper eddy-current magnetic brake fins tucked flush inside the lower drop zone (y = 4.6..12.4m)
    const finMat = new THREE.MeshStandardMaterial({
      color: 0xd97d3a,
      emissive: 0x6e320c,
      emissiveIntensity: 0.45,
      metalness: 0.82,
      roughness: 0.28,
    });
    for (const side of [-1, 1]) {
      const fZ = new THREE.Mesh(new THREE.BoxGeometry(0.09, 7.8, 0.24), finMat);
      fZ.position.set(0, 8.5, side * 1.72);
      twDetail.add(fZ);
      const fX = new THREE.Mesh(new THREE.BoxGeometry(0.24, 7.8, 0.09), finMat);
      fX.position.set(side * 1.72, 8.5, 0);
      twDetail.add(fX);
    }

    // Flush mid-shaft ornamental molding at y = 19.5m (strictly inside gondola inner bore 2.74m — zero balcony clipping!)
    const midTrim = new THREE.Mesh(new THREE.BoxGeometry(3.36, 0.72, 3.36), tSt);
    midTrim.position.y = 19.5;
    tw.add(midTrim);
    const midGoldBand = new THREE.Mesh(new THREE.BoxGeometry(3.46, 0.22, 3.46), bGd);
    midGoldBand.position.y = 19.5;
    tw.add(midGoldBand);

    // Lower hydraulic catch-car bumper deck collar cleanly beneath gondola bottom (y = 3.52m < yL = 4.4m)
    const catchDeck = new THREE.Mesh(new THREE.CylinderGeometry(3.65, 4.1, 0.44, 16), tSt);
    catchDeck.position.y = 3.48;
    tw.add(catchDeck);
    const catchTrim = new THREE.Mesh(new THREE.TorusGeometry(3.68, 0.1, 6, 20), bGd);
    catchTrim.rotation.x = Math.PI / 2;
    catchTrim.position.y = 3.7;
    tw.add(catchTrim);

    // Grand Summit Observation Deck Balcony mounted exclusively at y = 35.2m (cleanly ABOVE gondola summit stop yH = 32.8m)
    const crownY = 35.2;
    const crownW = 4.9;
    const crownBase = new THREE.Mesh(new THREE.BoxGeometry(crownW, 1.1, crownW), tSt);
    crownBase.position.y = crownY;
    tw.add(crownBase);
    const crownTop = new THREE.Mesh(new THREE.BoxGeometry(crownW + 0.42, 0.32, crownW + 0.42), bGd);
    crownTop.position.y = crownY + 0.58;
    tw.add(crownTop);

    const half = (crownW + 0.26) * 0.5;
    for (const sx of [-half, half]) {
      for (const sz of [-half, half]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.86, 6), bGd);
        post.position.set(sx, crownY + 1.14, sz);
        twDetail.add(post);
        const fin = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), bGd);
        fin.position.set(sx, crownY + 1.66, sz);
        twDetail.add(fin);
      }
    }
    for (const side of [-1, 1]) {
      const rX = new THREE.Mesh(new THREE.BoxGeometry(crownW + 0.32, 0.08, 0.08), bGd);
      rX.position.set(0, crownY + 1.48, side * half);
      twDetail.add(rX);
      const rZ = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, crownW + 0.32), bGd);
      rZ.position.set(side * half, crownY + 1.48, 0);
      twDetail.add(rZ);
    }
    this.addDetail(tw, twDetail);

    // Monumental Octagonal Stone & Gold Support Pillar + Saddle Cradle grounding the Gintong Susi Key onto the Summit Deck
    const keyPillar = new THREE.Group();
    // Stepped octagonal base plinth anchored flush into crownTop (y = 35.94)
    const kpPlinth = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.56, 0.42, 8), tSt);
    kpPlinth.position.y = 36.11;
    kpPlinth.castShadow = true;
    keyPillar.add(kpPlinth);
    const kpGoldStep = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.46, 0.12, 8), bGd);
    kpGoldStep.position.y = 36.34;
    keyPillar.add(kpGoldStep);
    const kpMaroonCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 1.18, 0.34, 8), sMar);
    kpMaroonCollar.position.y = 36.52;
    keyPillar.add(kpMaroonCollar);

    // Fluted octagonal main column rising cleanly to the underside of the Golden Key shaft (y = 38.24)
    const kpColumn = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, 1.56, 8), tSt);
    kpColumn.position.y = 37.38;
    kpColumn.castShadow = true;
    keyPillar.add(kpColumn);
    for (let fi = 0; fi < 4; fi++) {
      const fa = (fi / 4) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.52, 0.16), bGd);
      rib.position.set(Math.cos(fa) * 0.68, 37.38, Math.sin(fa) * 0.68);
      keyPillar.add(rib);
    }
    const kpCapital = new THREE.Mesh(new THREE.CylinderGeometry(0.94, 0.64, 0.3, 8), bGd);
    kpCapital.position.y = 38.12;
    keyPillar.add(kpCapital);

    // Sculpted Royal Maroon & Gold Saddle Cradle + Twin Clamping Rings locking the Golden Key barrel
    const kpCradle = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.52, 0.96), sMar);
    kpCradle.position.y = 38.32;
    kpCradle.castShadow = true;
    keyPillar.add(kpCradle);
    const kpCradleTrim = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.2, 1.06), bGd);
    kpCradleTrim.position.y = 38.16;
    keyPillar.add(kpCradleTrim);
    for (const cx of [-0.54, 0.54]) {
      const clampRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.085, 8, 18), bGd);
      clampRing.rotation.y = Math.PI / 2;
      clampRing.position.set(cx, 38.6, 0);
      keyPillar.add(clampRing);
    }

    // Twin Angled Golden Cantilever Struts bracing the horizontal key shaft outward toward the bow & teeth
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.78, 8), bGd);
      strut.position.set(side * 1.12, 37.76, 0);
      strut.rotation.z = -side * 0.84;
      strut.castShadow = true;
      keyPillar.add(strut);
      const outerCollar = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.07, 6, 16), bGd);
      outerCollar.rotation.y = Math.PI / 2;
      outerCollar.position.set(side * 1.78, 38.6, 0);
      keyPillar.add(outerCollar);
    }
    tw.add(keyPillar);

    // Massive Glowing Horizontal 3D Golden Key Pinnacle
    const key = new THREE.Group();
    key.position.set(0.3, 38.6, 0);
    const bow = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.3, 8, 18), bGd);
    bow.position.x = -4.1;
    key.add(bow);
    // Ornate 8-spoke golden rosette filigree inside the Golden Key bow
    const bowDetail = new THREE.Group();
    bowDetail.position.x = -4.1;
    const bowInner = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.1, 6, 14), bGd);
    bowDetail.add(bowInner);
    for (let si = 0; si < 8; si++) {
      const sa = (si / 8) * Math.PI * 2;
      const spk = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.38, 0.14), bGd);
      spk.position.set(Math.cos(sa) * 0.72, Math.sin(sa) * 0.72, 0);
      spk.rotation.z = sa + Math.PI / 2;
      bowDetail.add(spk);
    }
    this.addDetail(key, bowDetail);

    const ksh = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 8.2, 8), bGd);
    ksh.rotation.z = Math.PI / 2;
    ksh.position.x = 1.1;
    key.add(ksh);
    const kt1 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.2, 0.5), bGd);
    kt1.position.set(4.5, -1.15, 0);
    key.add(kt1);
    const kt2 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.6, 0.5), bGd);
    kt2.position.set(3.55, -0.85, 0);
    key.add(kt2);
    const tBeacons = [
      this.glow(key, -4.1, 0, 0.6, 11),
      this.glow(key, 0.4, 0, 0.6, 9),
      this.glow(key, 4.3, -0.4, 0.6, 8.5),
    ];
    tw.add(key);

    const tl = new THREE.PointLight(0xffd275, 21.5, 40, 0.55);
    tl.position.set(0, 37.5, 3.5);
    tw.add(tl);

    // Circular Drop Gondola sized with a generous 2.74m clear inner bore so it spins cleanly around the 2.53m shaft corners
    const gond = new THREE.Group();
    gond.position.y = 4.4;
    const gr = new THREE.Mesh(new THREE.TorusGeometry(3.08, 0.34, 8, 24), sMar);
    gr.rotation.x = Math.PI / 2;
    gond.add(gr);
    const gInnerRing = new THREE.Mesh(new THREE.TorusGeometry(2.74, 0.08, 6, 24), bGd);
    gInnerRing.rotation.x = Math.PI / 2;
    gond.add(gInnerRing);
    const gt = new THREE.Mesh(new THREE.TorusGeometry(3.46, 0.13, 6, 24), bGd);
    gt.rotation.x = Math.PI / 2;
    gond.add(gt);
    // 12 Sculpted radial passenger seats & overhead restraint harnesses on the drop gondola
    const gondSeats = new THREE.Group();
    for (let si = 0; si < 12; si++) {
      const sa = (si / 12) * Math.PI * 2;
      const seat = new THREE.Group();
      seat.position.set(Math.cos(sa) * 3.32, -0.08, Math.sin(sa) * 3.32);
      seat.rotation.y = -sa + Math.PI / 2;
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.78, 0.14), sMar);
      back.position.set(0, 0.24, -0.14);
      seat.add(back);
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.46), sMar);
      cushion.position.set(0, -0.12, 0.08);
      seat.add(cushion);
      const bar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 5, 10, Math.PI), bGd);
      bar.position.set(0, 0.46, 0.04);
      bar.rotation.x = 0.55;
      seat.add(bar);
      gondSeats.add(seat);
    }
    this.addDetail(gond, gondSeats);
    this.glow(gond, 0, 0, 0, 9.2);
    tw.add(gond);
    this.scene.add(tw);
    this.tower = { gond, beacons: tBeacons, h: 4.4, v: 0, lbl: 'ASCENDING' };

    /* --- RIDE 4: AGOS NG DIWATA AT SAMPAGUITA (Sculpted Mossy Canyon, Shrine Arch, Grottoes, Bamboo Bridge & Rafts) --- */
    this.diwataRuntime = buildDiwataRapids({
      scene: this.scene,
      tex: this.tex,
      groundY: (x, z) => this.groundY(x, z),
      glow: (parent, x, y, z, s, mat, opt) => this.glow(parent, x, y, z, s, mat, opt),
      regBump: (mat, base) => this.regBump(mat, base),
      addDetail: (parent, obj) => this.addDetail(parent, obj),
      uTimes: this.uTimes,
      gCyan: this.gCyan,
      gGold: this.gGold,
      gPurp: this.gPurp,
      gEmer: this.gEmer,
      gWht: this.gWht,
    });
    this.sprays.push(...this.diwataRuntime.sprays);
    this.diwata = {
      curve: this.diwataRuntime.curve,
      list: this.diwataRuntime.rafts,
      p: 0.1,
    };

    /* --- RIDE 5: KARWAHE NG KAMBAL NA TANDANG (Lower-Right Wing) --- */
    const cg = new THREE.Group();
    cg.position.set(26, 0, 14);
    const bM = new THREE.MeshBasicMaterial({ color: 0xfff4c8 });
    const st1Mat = this.regBump(
      new THREE.MeshStandardMaterial({
        map: this.tex.ashlarStone(),
        bumpMap: this.tex.ashlarStoneBump(),
        color: 0xf4e6ca,
        roughness: 0.68,
      }),
      0.055
    );
    const st1 = new THREE.Mesh(new THREE.CylinderGeometry(7.3, 7.6, 0.4, 28), st1Mat);
    st1.position.y = 0.2;
    cg.add(st1);

    const st2 = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.0, 0.36, 28), sMar);
    st2.position.y = 0.56;
    cg.add(st2);

    const col = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.8, 5.4, 14), cG);
    col.position.y = 3.4;
    cg.add(col);

    const fas = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 6.8, 0.92, 24, 1, true), sMar);
    fas.position.y = 6.2;
    cg.add(fas);

    const fTop = new THREE.Mesh(new THREE.TorusGeometry(6.85, 0.15, 6, 28), bGd);
    fTop.rotation.x = Math.PI / 2;
    fTop.position.y = 6.64;
    cg.add(fTop);

    const canMat = this.regBump(
      new THREE.MeshStandardMaterial({
        map: this.tex.stripes(),
        bumpMap: this.tex.stripesBump(),
        roughness: 0.46,
      }),
      0.055
    );
    const can = new THREE.Mesh(new THREE.ConeGeometry(7.2, 3.7, 28), canMat);
    can.position.y = 8.48;
    can.castShadow = true;
    cg.add(can);

    const spi = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.7, 8), bGd);
    spi.position.y = 11.15;
    cg.add(spi);

    // Ornate scalloped valance arches, gilded crest shields, fluted mirror core ribs & perimeter railing (Eco LOD)
    const carDetail = new THREE.Group();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const vx = Math.cos(a) * 6.84;
      const vz = Math.sin(a) * 6.84;
      const archVal = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.065, 5, 10, Math.PI), bGd);
      archVal.position.set(vx, 5.76, vz);
      archVal.rotation.y = -a + Math.PI / 2;
      carDetail.add(archVal);

      if (i % 2 === 0) {
        const shield = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), bGd);
        shield.scale.set(1, 1.25, 0.35);
        shield.position.set(Math.cos(a) * 6.9, 6.22, Math.sin(a) * 6.9);
        shield.rotation.y = -a + Math.PI / 2;
        carDetail.add(shield);
      }
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 5.2, 6), bGd);
      rib.position.set(Math.cos(a) * 1.66, 3.35, Math.sin(a) * 1.66);
      carDetail.add(rib);
    }
    // Perimeter deck brass stanchion posts & rail segments leaving wide open boarding gap toward entry arch
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      // Leave generous boarding entry opening facing the Carousel Entry Arch (angle ~ -2.55 rad)
      const diff = Math.abs(Math.atan2(Math.sin(a + 2.55), Math.cos(a + 2.55)));
      if (diff < 0.42) continue;
      const px = Math.cos(a) * 6.72;
      const pz = Math.sin(a) * 6.72;
      const pPost = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.92, 6), bGd);
      pPost.position.set(px, 1.18, pz);
      carDetail.add(pPost);
      const pKnob = new THREE.Mesh(new THREE.SphereGeometry(0.085, 6, 6), bGd);
      pKnob.position.set(px, 1.68, pz);
      carDetail.add(pKnob);
    }
    this.addDetail(cg, carDetail);

    this.glow(cg, 0, 11.0, 0, 5.0);
    this.glow(cg, 0, 3.8, 0, 11.0);

    const cl = new THREE.PointLight(0xffbe58, 22.5, 26, 0.55);
    cl.position.set(0, 4.6, 0);
    cg.add(cl);

    // Double-lit Rim Bulbs & Draped Fairy Swags
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.13, 5, 5), bM);
      b1.position.set(Math.cos(a) * 6.95, 6.45, Math.sin(a) * 6.95);
      cg.add(b1);
      const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.11, 5, 5), bM);
      b2.position.set(
        Math.cos(a) * 6.92,
        5.65 - Math.abs(Math.sin(a * 4)) * 0.45,
        Math.sin(a) * 6.92
      );
      cg.add(b2);
    }

    const tt = new THREE.Group();
    tt.position.y = 0.74;
    const deckWoodM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: this.tex.narraWood(),
        bumpMap: this.tex.narraWoodBump(),
        color: 0xa63046,
        roughness: 0.54,
      }),
      0.045
    );
    tt.add(new THREE.Mesh(new THREE.CylinderGeometry(6.35, 6.35, 0.14, 24), deckWoodM));
    const riders: { m: THREE.Group; by: number; ph: number }[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rx = Math.cos(a) * 4.6;
      const rz = Math.sin(a) * 4.6;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 5.1, 6), bGd);
      p.position.set(rx, 2.55, rz);
      tt.add(p);
      const obj = i % 2 === 0 ? makeRooster(0.76, true) : makeCarriage();
      obj.rotation.y = i % 2 === 0 ? -a + Math.PI / 2 : -a;
      obj.position.set(rx, 0.72, rz);
      tt.add(obj);
      riders.push({ m: obj, by: 0.72, ph: i * (Math.PI / 2) });
    }
    cg.add(tt);
    this.scene.add(cg);
    this.carousel = { tt, riders };

    // Animated Seated Passengers across all 5 rides with speed-triggered thrill reactions & comic shouts
    this.ridePassengers = new RidePassengersSystem({
      scene: this.scene,
      bakunawaCars: this.bakunawa.cars,
      towerGondola: this.tower.gond,
      sarimanokVehicles: this.sarimanok.list,
      diwataRafts: this.diwata.list,
      carouselMounts: this.carousel.riders,
    });
    this.ridePassengers.setViewContext(this.mode, this.povRide);

    // Unified real-time ride physics & solid-body vehicle collision engine
    this.ridePhysics = new RidePhysicsSystem({
      bakunawa: this.bakunawa,
      sarimanok: this.sarimanok,
      tower: this.tower,
      diwata: this.diwata,
      carousel: this.carousel,
      collisionWorld: this.collisionWorld,
    });
  }

  private buildLightsFoliageGuests() {
    // 1. Sculpted Heritage Street Lamps (Plaza Rim, Main Avenue, Pathway Anchors & Ride Queues)
    const lamps: { x: number; z: number; isQueue: boolean; halo: boolean }[] = [];
    const pairs: {
      a: THREE.Vector3;
      b: THREE.Vector3;
      capizCount: number;
      sag: number;
      fairy: boolean;
    }[] = [];

    // Central Plaza 16-lamp heritage crown
    const plazaRing: THREE.Vector3[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const lx = Math.cos(a) * 14.9;
      const lz = Math.sin(a) * 14.9;
      plazaRing.push(new THREE.Vector3(lx, 0, lz));
      lamps.push({ x: lx, z: lz, isQueue: false, halo: true });
    }
    for (let i = 0; i < 16; i++) {
      pairs.push({
        a: plazaRing[i],
        b: plazaRing[(i + 1) % 16],
        capizCount: 1,
        sag: 0.62,
        fairy: true,
      });
    }

    // Main Entrance Avenue flanking heritage lamps & 5 overhead Capiz festoon arches
    for (let z = 18; z <= 38; z += 5) {
      lamps.push({ x: -4.4, z, isQueue: false, halo: true });
      lamps.push({ x: 4.4, z, isQueue: false, halo: true });
      pairs.push({
        a: new THREE.Vector3(-4.4, 0, z),
        b: new THREE.Vector3(4.4, 0, z),
        capizCount: 3,
        sag: 0.58,
        fairy: true,
      });
    }

    // Helper: place symmetric curb-aligned lamp pairs + overhead Capiz festoon spans along any spoke
    const addSpokeLampSpans = (
      x1: number,
      z1: number,
      x2: number,
      z2: number,
      halfOffset: number,
      us: number[],
      isQueue: boolean,
      capizPerSpan: number
    ) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      for (const u of us) {
        const cx = x1 + dx * u;
        const cz = z1 + dz * u;
        const lx = cx + nx * halfOffset;
        const lz = cz + nz * halfOffset;
        const rx = cx - nx * halfOffset;
        const rz = cz - nz * halfOffset;
        lamps.push({ x: lx, z: lz, isQueue, halo: isQueue });
        lamps.push({ x: rx, z: rz, isQueue, halo: isQueue });
        if (capizPerSpan > 0) {
          pairs.push({
            a: new THREE.Vector3(lx, 0, lz),
            b: new THREE.Vector3(rx, 0, rz),
            capizCount: capizPerSpan,
            sag: 0.42,
            fairy: isQueue,
          });
        }
      }
    };

    // Warm-hued Heritage Street Lamps flanking all 4 Active Ride Queues (clear of stanchions & arches)
    // A. Grand Carousel Queue ([13.9, 6.4] -> [18.2, 9.1])
    addSpokeLampSpans(13.4, 6.08, 18.4, 9.22, 2.55, [0.22, 0.78], true, 2);
    // B. Tore ng Gintong Susi Drop Tower Queue ([11.35, -23.0] -> [13.45, -27.8])
    addSpokeLampSpans(10.8, -21.75, 13.5, -27.95, 2.35, [0.22, 0.8], true, 2);
    // C. Tilaok Laban sa Bakunawa Coaster Queue ([-20.05, -3.83] -> [-24.8, -4.3])
    addSpokeLampSpans(-19.7, -3.8, -25.1, -4.33, 2.35, [0.18, 0.8], true, 2);
    // D. Agos ng Diwata Rapids Queue ([18.8, -8.52] -> [21.8, -9.53])
    addSpokeLampSpans(18.1, -8.28, 22.1, -9.63, 2.35, [0.2, 0.82], true, 2);

    // Pathway Capiz Lantern Arches along Major Walkways
    // North Sunrise Hub Spoke (grand 3-lantern welcome span before Sunrise Hub)
    addSpokeLampSpans(0, -13.5, 0, -18.6, 3.2, [0.42], false, 3);
    // Southwest Spoke -> Tindahan ng Agimat Forecourt
    addSpokeLampSpans(-9.5, 10.5, -22.4, 34.8, 2.35, [0.28, 0.56, 0.82], false, 2);
    // Southeast Spoke -> Klinika & Info Hub Forecourt
    addSpokeLampSpans(9.5, 10.5, 22.4, 34.8, 2.35, [0.28, 0.56, 0.82], false, 2);
    // Northwest Spoke -> Lipad ng Sarimanok Sky-Station
    addSpokeLampSpans(-9.8, -10.6, -19.2, -20.8, 2.3, [0.35, 0.72], false, 2);
    // South Cross-Connectors (Agimat <-> Entrance Ave <-> Klinika)
    addSpokeLampSpans(-4.2, 36.2, -22.6, 35.6, 2.0, [0.34, 0.7], false, 2);
    addSpokeLampSpans(4.2, 36.2, 22.6, 35.6, 2.0, [0.34, 0.7], false, 2);
    // South Exit Walkway (framing South Exit Gate)
    addSpokeLampSpans(-23.2, 35.6, -20.4, 50.6, 2.2, [0.76], false, 2);

    // Build merged heritage street-lamp post geometry (plinth + bronze shaft + collar + pagoda cap)
    const lpBase = new THREE.CylinderGeometry(0.2, 0.27, 0.52, 6);
    lpBase.translate(0, 0.26, 0);
    const lpShaft = new THREE.CylinderGeometry(0.075, 0.13, 3.15, 7);
    lpShaft.translate(0, 2.05, 0);
    const lpCollar = new THREE.CylinderGeometry(0.19, 0.1, 0.18, 6);
    lpCollar.translate(0, 3.58, 0);
    const lpCap = new THREE.ConeGeometry(0.36, 0.28, 6);
    lpCap.translate(0, 4.24, 0);
    const lpFinial = new THREE.ConeGeometry(0.05, 0.22, 5);
    lpFinial.translate(0, 4.46, 0);
    const lampPostGeo =
      mergeGeometries([lpBase, lpShaft, lpCollar, lpCap, lpFinial], false) ||
      new THREE.CylinderGeometry(0.08, 0.14, 3.8, 6);
    [lpBase, lpShaft, lpCollar, lpCap, lpFinial].forEach((g) => g.dispose());

    const lampGlassGeo = new THREE.CylinderGeometry(0.23, 0.16, 0.48, 6);
    lampGlassGeo.translate(0, 3.88, 0);

    const poleI = new THREE.InstancedMesh(
      lampPostGeo,
      new THREE.MeshStandardMaterial({ color: 0x2a1c17, metalness: 0.65, roughness: 0.42 }),
      lamps.length
    );
    const bulbI = new THREE.InstancedMesh(
      lampGlassGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
      }),
      lamps.length
    );
    this.lampBulbMesh = bulbI;
    this.queueLamps = [];

    const poolGeo = new THREE.PlaneGeometry(5.0, 5.0);
    poolGeo.rotateX(-Math.PI / 2);

    const bulbColor = new THREE.Color();
    lamps.forEach((p, i) => {
      this._d.rotation.set(0, 0, 0);
      this._d.scale.set(1, 1, 1);
      this._d.position.set(p.x, 0, p.z);
      this._d.updateMatrix();
      poleI.setMatrixAt(i, this._d.matrix);
      bulbI.setMatrixAt(i, this._d.matrix);
      // Queue street lamps glow warm honey-amber for cozy nighttime legibility
      bulbColor.setHex(p.isQueue ? 0xffcb66 : 0xfff1c9);
      bulbI.setColorAt(i, bulbColor);
      if (p.halo) {
        const baseScale = p.isQueue ? 3.7 : 2.7;
        if (p.isQueue) {
          this.queueLamps.push({
            idx: i,
            x: p.x,
            z: p.z,
            baseScale,
            ph: i * 1.13,
            r: bulbColor.r,
            g: bulbColor.g,
            b: bulbColor.b,
          });
        } else {
          this.glow(this.scene, p.x, 3.88, p.z, baseScale, this.gGold, true);
        }
      }
    });
    poleI.instanceMatrix.needsUpdate = true;
    poleI.computeBoundingSphere();
    bulbI.instanceMatrix.needsUpdate = true;
    if (bulbI.instanceColor) bulbI.instanceColor.needsUpdate = true;
    bulbI.computeBoundingSphere();
    this.scene.add(poleI, bulbI);

    // 1-draw-call batched queue lamp halos + 1-draw-call instanced warm ground light pools
    if (this.queueLamps.length > 0 && this.gGold.map) {
      this.queueHaloBatch = new InstancedGlowBatch(this.gGold.map, this.queueLamps.length, true);
      const poolMat = new THREE.MeshBasicMaterial({
        map: this.gGold.map,
        color: 0xffb84d,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.queuePoolMesh = new THREE.InstancedMesh(poolGeo, poolMat, this.queueLamps.length);
      this.queuePoolMesh.frustumCulled = false;
      markDynamicSubtree(this.queuePoolMesh);
      this.queueLamps.forEach((qm, qi) => {
        this.queueHaloBatch!.setGlow(qi, qm.x, 3.88, qm.z, qm.baseScale, 1.0, 0.79, 0.4, 0.78);
        this._d.position.set(qm.x, 0.16, qm.z);
        this._d.rotation.set(0, 0, 0);
        this._d.scale.set(1, 1, 1);
        this._d.updateMatrix();
        this.queuePoolMesh!.setMatrixAt(qi, this._d.matrix);
      });
      this.queueHaloBatch.commit();
      this.queuePoolMesh.instanceMatrix.needsUpdate = true;
      this.scene.add(this.queueHaloBatch.mesh, this.queuePoolMesh);
    }

    // Queue lighting is handled via breathing bulbs, batched halos & ground light pools (keeps active PBR PointLights <= 8)
    this.queueLights = [];

    // 2. Overhead Catenary Cables, Fairy Lights & Decorative Hanging Capiz Lanterns
    const perFairy = 7;
    const fairyCount = pairs.reduce((acc, p) => acc + (p.fairy ? perFairy : 0), 0);
    const fI = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.085, 5, 5),
      new THREE.MeshBasicMaterial({ color: 0xffe494 }),
      Math.max(1, fairyCount)
    );

    const verts: number[] = [];
    this.capizLanterns = [];
    let fi = 0;

    pairs.forEach(({ a, b, capizCount, sag, fairy }, pIdx) => {
      const s = new THREE.Vector3(a.x, 4.18, a.z);
      const e = new THREE.Vector3(b.x, 4.18, b.z);
      const m = s.clone().lerp(e, 0.5);
      m.y -= sag;
      const c = new THREE.QuadraticBezierCurve3(s, m, e);
      const segs = 8;
      const pts = c.getPoints(segs);
      for (let k = 0; k < pts.length - 1; k++) {
        verts.push(pts[k].x, pts[k].y, pts[k].z, pts[k + 1].x, pts[k + 1].y, pts[k + 1].z);
      }

      if (fairy) {
        for (let k = 1; k <= perFairy; k++) {
          this._d.position.copy(c.getPoint(k / (perFairy + 1)));
          this._d.scale.set(1, 1, 1);
          this._d.rotation.set(0, 0, 0);
          this._d.updateMatrix();
          fI.setMatrixAt(fi++, this._d.matrix);
        }
      }

      // Suspend decorative Capiz lanterns along the catenary wire
      const spanYaw = Math.atan2(b.x - a.x, b.z - a.z);
      for (let k = 1; k <= capizCount; k++) {
        const u = k / (capizCount + 1);
        const pt = c.getPoint(u);
        const scale = capizCount === 1 ? 1.12 : k === 2 && capizCount === 3 ? 1.16 : 0.96;
        this.capizLanterns.push({
          x: pt.x,
          y: pt.y,
          z: pt.z,
          yaw: spanYaw + k * 0.45,
          ph: pIdx * 0.87 + k * 1.65,
          s: scale,
          r: 1,
          g: 1,
          b: 1,
          opt: (this.capizLanterns.length & 1) === 1,
        });
      }
    });

    fI.instanceMatrix.needsUpdate = true;
    fI.computeBoundingSphere();
    this.scene.add(fI);

    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    this.scene.add(
      new THREE.LineSegments(
        wg,
        new THREE.LineBasicMaterial({ color: 0x94703a, transparent: true, opacity: 0.42 })
      )
    );

    // Build Instanced Filipino Capiz Shell Lanterns (Origin at top wire hook for realistic breeze sway)
    const pivotY = -0.52;
    const capTopCone = new THREE.ConeGeometry(0.24, 0.25, 6);
    capTopCone.translate(0, pivotY + 0.125, 0);
    const capBotCone = new THREE.ConeGeometry(0.24, 0.28, 6);
    capBotCone.rotateX(Math.PI);
    capBotCone.translate(0, pivotY - 0.14, 0);
    const capizShellGeo =
      mergeGeometries([capTopCone, capBotCone], false) || new THREE.OctahedronGeometry(0.24, 0);
    capTopCone.dispose();
    capBotCone.dispose();

    const cordGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.34, 4);
    cordGeo.translate(0, -0.17, 0);
    const crownCapGeo = new THREE.CylinderGeometry(0.06, 0.13, 0.07, 6);
    crownCapGeo.translate(0, pivotY + 0.25, 0);
    const eqRingGeo = new THREE.TorusGeometry(0.245, 0.018, 5, 6);
    eqRingGeo.rotateX(Math.PI / 2);
    eqRingGeo.translate(0, pivotY, 0);
    const botCupGeo = new THREE.CylinderGeometry(0.08, 0.04, 0.06, 6);
    botCupGeo.translate(0, pivotY - 0.28, 0);
    const tasselGeo = new THREE.ConeGeometry(0.042, 0.18, 6);
    tasselGeo.translate(0, pivotY - 0.39, 0);
    const capizFrameGeo =
      mergeGeometries([cordGeo, crownCapGeo, eqRingGeo, botCupGeo, tasselGeo], false) ||
      new THREE.CylinderGeometry(0.012, 0.012, 0.34, 4);
    [cordGeo, crownCapGeo, eqRingGeo, botCupGeo, tasselGeo].forEach((g) => g.dispose());

    // Self-luminous translucent shell & brass frame with GPU vertex-shader wind pendulum sway
    const capizShellMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    applyLanternWindShader(capizShellMat, this.windWeather.uniforms, {
      swayScale: 1.0,
      tag: 'catenary-capiz-shell',
    });
    const capizFrameMat = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      emissive: 0x8f5d14,
      emissiveIntensity: 0.45,
      metalness: 0.78,
      roughness: 0.28,
    });
    applyLanternWindShader(capizFrameMat, this.windWeather.uniforms, {
      swayScale: 1.0,
      tag: 'catenary-capiz-frame',
    });

    const capizN = this.capizLanterns.length;
    this.capizShellMesh = new THREE.InstancedMesh(capizShellGeo, capizShellMat, capizN);
    this.capizFrameMesh = new THREE.InstancedMesh(capizFrameGeo, capizFrameMat, capizN);
    this.capizShellMesh.frustumCulled = false;
    this.capizFrameMesh.frustumCulled = false;

    // Warm pearlescent Filipino Capiz shell palette (ivory pearl, golden amber, warm coral-rose, pale champagne)
    const capizPalette = [0xfff6dc, 0xffd98a, 0xffbfa0, 0xfff0c4, 0xfce7b2];
    const cCol = new THREE.Color();
    this.capizHaloBatch =
      capizN > 0 && this.gGold.map ? new InstancedGlowBatch(this.gGold.map, capizN, true) : null;
    this.capizLanterns.forEach((ln, i) => {
      this._d.position.set(ln.x, ln.y, ln.z);
      this._d.rotation.set(0, ln.yaw, 0);
      this._d.scale.setScalar(ln.s);
      this._d.updateMatrix();
      this.capizShellMesh!.setMatrixAt(i, this._d.matrix);
      this.capizFrameMesh!.setMatrixAt(i, this._d.matrix);
      cCol.setHex(capizPalette[i % capizPalette.length]);
      ln.r = cCol.r;
      ln.g = cCol.g;
      ln.b = cCol.b;
      this.capizShellMesh!.setColorAt(i, cCol);

      // 1-draw-call batched candlelight aura on every Capiz lantern
      this.capizHaloBatch?.setGlow(i, ln.x, ln.y + pivotY * ln.s, ln.z, 2.1 * ln.s, ln.r, ln.g, ln.b, 0.62);
    });
    this.capizHaloBatch?.commit();
    this.capizShellMesh.instanceMatrix.needsUpdate = true;
    if (this.capizShellMesh.instanceColor) this.capizShellMesh.instanceColor.needsUpdate = true;
    this.capizFrameMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.capizShellMesh, this.capizFrameMesh);
    if (this.capizHaloBatch) this.scene.add(this.capizHaloBatch.mesh);

    // Instanced Tropical Perimeter Trees (~240) with targeted pathway, queue & station clearance
    const distToSegment = (
      px: number,
      pz: number,
      x1: number,
      z1: number,
      x2: number,
      z2: number
    ) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 1e-6) return Math.hypot(px - x1, pz - z1);
      const u = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
      return Math.hypot(px - (x1 + u * dx), pz - (z1 + u * dz));
    };

    const clear = (x: number, z: number) => {
      if (
        Math.hypot(x, z) < 18 ||
        (Math.abs(x) < 12.2 && z > 13 && z < 69) ||
        (Math.abs(x) < 10.5 && z < -11 && z > -30) ||
        Math.hypot(x + 36, z - 18) < 15 ||
        Math.hypot(x + 28, z - 33) < 8.5 ||
        Math.hypot(x - 28, z - 33) < 8.5 ||
        Math.hypot(x + 23.2, z - 35.6) < 7.2 ||
        Math.hypot(x - 23.2, z - 35.6) < 7.2 ||
        Math.hypot(x + 22, z - 42) < 6.0 ||
        (x > -52 && x < -18 && z > -25 && z < 10) ||
        Math.hypot(x + 28.4, z + 4.65) < 7.0 ||
        Math.hypot(x + 21.1, z + 22.85) < 7.2 ||
        Math.hypot(x - 16, z + 34) < 9.5 ||
        Math.hypot(x - 13.9, z + 29.1) < 6.0 ||
        (x > 21 && x < 55 && z > -28 && z < 11) ||
        Math.hypot(x - 24.5, z + 10.5) < 6.5 ||
        Math.hypot(x - 26, z - 14) < 11.2 ||
        Math.hypot(x - 17.2, z - 3.4) < 5.2 ||
        Math.hypot(x + 18.2, z - 2.2) < 5.2 ||
        Math.hypot(x - 36.6, z - 20.5) < 5.5
      ) {
        return false;
      }
      // Guarantee zero perimeter trees/bushes near the Agos ng Diwata river canyon & lagoon
      const dcTree = sampleDiwataCorridor(x, z);
      if (dcTree.dist < dcTree.halfW + 5.5) {
        return false;
      }
      // Keep new park infill landmarks (fountains, gazebos, boardwalk, carts, sculptures) & eagle perch trees clear
      for (let e = 0; e < INFILL_EXCLUSIONS.length; e++) {
        const [ex, ez, er] = INFILL_EXCLUSIONS[e];
        if (Math.hypot(x - ex, z - ez) < er + 1.2) {
          return false;
        }
      }
      for (let f = 0; f < FAUNA_EXCLUSIONS.length; f++) {
        const [fx, fz, fr] = FAUNA_EXCLUSIONS[f];
        if (Math.hypot(x - fx, z - fz) < fr) {
          return false;
        }
      }
      // Keep every cobblestone spoke, queue lane & restroom spur clear of obstructing trees
      for (let s = 0; s < this.spokes.length; s++) {
        const [x1, z1, x2, z2, w] = this.spokes[s];
        if (distToSegment(x, z, x1, z1, x2, z2) < w * 0.5 + 2.6) {
          return false;
        }
      }
      // Keep SLEX expressway, viaduct overpass, boulevards, parkway & suburban building plots clear
      if (!isUrbanFootprintClear(x, z, 2.2)) {
        return false;
      }
      return true;
    };

    const trees: { x: number; y: number; z: number; s: number }[] = [];
    for (let i = 0; i < 1800 && trees.length < 270; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const d = 22 + Math.pow((i % 97) / 97, 0.72) * 102;
      const x = Math.cos(a) * d * 1.15;
      const z = Math.sin(a) * d * 0.96;
      if ((z > 52 && Math.abs(x) < 26) || !clear(x, z)) continue;
      trees.push({ x, y: this.groundY(x, z), z, s: 0.95 + (i % 7) * 0.18 });
    }

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const barkTex = getTreeBarkTextures(maxAniso);
    const foliageTex = getTreeFoliageTextures(maxAniso);

    const perimTrunkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: barkTex.broadleafMap,
      bumpMap: barkTex.broadleafBump,
      bumpScale: 0.14,
      roughness: 0.92,
    });
    applyTreeWindShader(perimTrunkMat, this.windWeather.uniforms, {
      baseY: 0,
      heightSpan: 6.0,
      swayAmp: 0.34,
      flutterAmp: 0.014,
      tag: 'perim-tree-trunk',
    });

    const perimCanopyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: foliageTex.leafVolumeMap,
      bumpMap: foliageTex.leafVolumeBump,
      bumpScale: 0.16,
      vertexColors: true,
      roughness: 0.78,
    });
    applyTreeWindShader(perimCanopyMat, this.windWeather.uniforms, {
      baseY: 0,
      heightSpan: 6.0,
      swayAmp: 0.38,
      flutterAmp: 0.095,
      tag: 'perim-tree-canopy',
    });

    const perimSprigMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: foliageTex.leafSprigMap,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.74,
    });
    applyTreeWindShader(perimSprigMat, this.windWeather.uniforms, {
      baseY: 0,
      heightSpan: 6.0,
      swayAmp: 0.41,
      flutterAmp: 0.135,
      tag: 'perim-tree-sprig',
    });

    // Mix two distinct authentic tropical Philippine tree species (Acacia Rain Tree & Tall Mahogany)
    const acaciaTrees = trees.filter((_, i) => i % 5 !== 0 && i % 5 !== 3);
    const mahoganyTrees = trees.filter((_, i) => i % 5 === 0 || i % 5 === 3);

    const acaciaGeo = createAcaciaTreeGeometries();
    const mahoganyGeo = createMahoganyTreeGeometries();

    const mountRealisticForestSpecies = (
      list: { x: number; y: number; z: number; s: number }[],
      geoSet: ReturnType<typeof createAcaciaTreeGeometries>,
      seedOffset: number,
      hueShift: number
    ) => {
      if (list.length === 0) return;
      const trI = new THREE.InstancedMesh(geoSet.trunkGeo, perimTrunkMat, list.length);
      const caI = new THREE.InstancedMesh(geoSet.canopyGeo, perimCanopyMat, list.length);
      const spI = new THREE.InstancedMesh(geoSet.sprigGeo, perimSprigMat, list.length);
      trI.castShadow = false;
      trI.receiveShadow = true;
      caI.castShadow = true;
      caI.receiveShadow = true;
      const col = new THREE.Color();

      list.forEach((t, i) => {
        const idx = i + seedOffset;
        const leanX = (((idx * 37) % 11) - 5) * 0.011;
        const leanZ = (((idx * 53) % 11) - 5) * 0.011;
        const widthScale = t.s * (0.9 + ((idx * 17) % 5) * 0.06);
        const heightScale = t.s * (0.92 + ((idx * 29) % 5) * 0.05);

        this._d.rotation.set(leanX, idx * 1.13, leanZ);
        this._d.position.set(t.x, t.y, t.z);
        this._d.scale.set(widthScale, heightScale, widthScale);
        this._d.updateMatrix();
        trI.setMatrixAt(i, this._d.matrix);
        caI.setMatrixAt(i, this._d.matrix);
        spI.setMatrixAt(i, this._d.matrix);

        const v = 0.78 + (idx % 6) * 0.075;
        const warmOlive = (idx % 4 === 0 ? 0.05 : 0) + hueShift;
        col.setRGB(
          (0.16 + warmOlive) * v,
          (0.42 + warmOlive * 0.45) * v,
          (0.2 - warmOlive * 0.25) * v
        );
        caI.setColorAt(i, col);
        spI.setColorAt(i, col);
      });

      trI.instanceMatrix.needsUpdate = true;
      trI.computeBoundingSphere();
      caI.instanceMatrix.needsUpdate = true;
      if (caI.instanceColor) caI.instanceColor.needsUpdate = true;
      caI.computeBoundingSphere();
      spI.instanceMatrix.needsUpdate = true;
      if (spI.instanceColor) spI.instanceColor.needsUpdate = true;
      spI.computeBoundingSphere();
      this.scene.add(trI, caI, spI);
    };

    mountRealisticForestSpecies(acaciaTrees, acaciaGeo, 0, 0.015);
    mountRealisticForestSpecies(mahoganyTrees, mahoganyGeo, 1000, -0.01);

    // Park Infill: Twin Fountains, Lakeside Boardwalk, Fiesta Carts, Sculptures, Gazebos, Palms & Fireflies
    this.infill = buildParkInfill({
      scene: this.scene,
      collisionWorld: this.collisionWorld,
      tex: this.tex,
      spokes: this.spokes,
      groundY: (x, z) => this.groundY(x, z),
      glow: (parent, x, y, z, s, mat, opt) => this.glow(parent, x, y, z, s, mat, opt),
      gGold: this.gGold,
      gCyan: this.gCyan,
      gEmer: this.gEmer,
      gFire: this.gFire,
      gWht: this.gWht,
      uTimes: this.uTimes,
      regBump: (mat, base) => this.regBump(mat, base),
      addDetail: (parent, obj) => this.addDetail(parent, obj),
      isSoftwareGl: this.isSoftwareGl,
      windUniforms: this.windWeather.uniforms,
      sampleLanternOffset: (wx, wz, hangDepth, out, swayScale) =>
        this.windWeather.sampleLanternOffset(wx, wz, hangDepth, out, swayScale),
    });

    // Low-Poly Filipino Wildlife Ecosystem: Philippine Eagles, Giant Cloud Rats, Lakeside Koi & Golden Birdwings
    this.fauna = buildParkFauna({
      scene: this.scene,
      groundY: (x, z) => this.groundY(x, z),
      glow: (parent, x, y, z, s, mat, opt) => this.glow(parent, x, y, z, s, mat, opt),
      gGold: this.gGold,
      gWht: this.gWht,
      windUniforms: this.windWeather.uniforms,
    });

    // Articulated Stylized Park Crowd & Dap-ay Feast Hall Diners (~110 guests)
    this.crowd = new ParkCrowdSystem(this.scene, this.gGold, this.gWht);

    // Laguna / SLEX Suburban Cityscape, 6-Lane Expressway, Elevated Overpass, Live Traffic & Tree-Lined Greenbelt
    this.suburbanHorizon = buildSuburbanHorizon({
      scene: this.scene,
      groundY: (x, z) => this.groundY(x, z),
      glow: (parent, x, y, z, s, mat, opt) => this.glow(parent, x, y, z, s, mat, opt),
      gGold: this.gGold,
      gWht: this.gWht,
      gFire: this.gFire,
      windUniforms: this.windWeather.uniforms,
      maxAniso: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()),
    });

    // Upgraded Pathways (Mosaic, Solar LEDs, Wayfinding), Official Security Gates w/ Guards & Dual Parking Lots
    this.gatesParking = buildParkGatesAndParking({
      scene: this.scene,
      spokes: this.spokes,
      collisionWorld: this.collisionWorld,
      glow: (parent, x, y, z, s, mat, opt) => this.glow(parent, x, y, z, s, mat, opt),
      gGold: this.gGold,
      gEmer: this.gEmer,
      gCyan: this.gCyan,
      gFire: this.gFire,
      gWht: this.gWht,
      windUniforms: this.windWeather.uniforms,
      maxAniso: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()),
    });
  }

  private markDynamicObjects() {
    // Tag every animated, Eco-toggled, or runtime-updated subtree so static scene batching preserves 100% of behavior
    this.bakunawa.cars.forEach((c) => markDynamicSubtree(c));
    this.sarimanok.list.forEach((it) => markDynamicSubtree(it.mt));
    markDynamicSubtree(this.tower.gond);
    this.tower.beacons.forEach((b) => markDynamicSubtree(b));
    this.diwata.list.forEach((it) => markDynamicSubtree(it.m));
    this.diwataRuntime?.markDynamic();
    markDynamicSubtree(this.carousel.tt);
    markDynamicSubtree(this.sunburst);
    markDynamicSubtree(this.sunriseSolarRing);
    this.eyes.forEach((e) => markDynamicSubtree(e));
    this.mist.forEach((m) => markDynamicSubtree(m.m));
    this.sprays.forEach((s) => markDynamicSubtree(s.sp));
    this.detailMeshes.forEach((o) => markEcoDetail(o));
    this.optGlows.forEach((g) => markEcoDetail(g));
    markDynamicSubtree(this.capizShellMesh);
    markDynamicSubtree(this.capizFrameMesh);
    markDynamicSubtree(this.capizHaloBatch?.mesh);
    markDynamicSubtree(this.queueHaloBatch?.mesh);
    markDynamicSubtree(this.queuePoolMesh);
    markDynamicSubtree(this.lampBulbMesh);
    this.suburbanHorizon?.markDynamic();
    this.gatesParking?.markDynamic();
  }

  private setupSplinesAndPins() {
    this.posSpline = new THREE.CatmullRomCurve3(
      TOUR_STOPS.map((s) => new THREE.Vector3(...s.pos)),
      false,
      'centripetal',
      0.5
    );
    this.tgtSpline = new THREE.CatmullRomCurve3(
      TOUR_STOPS.map((s) => new THREE.Vector3(...s.tgt)),
      false,
      'centripetal',
      0.5
    );

    // Projected 3D Landmark Pins
    this.dom.pinsLayer.innerHTML = '';
    ALL_NODES.filter((n) => n.pin !== null).forEach((n) => {
      const d = document.createElement('div');
      d.className = 'pin-3d';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pin-pill';
      const dot = document.createElement('span');
      dot.className = 'pin-dot';
      dot.style.background = n.color;
      const label = document.createElement('span');
      label.textContent = n.name;
      btn.appendChild(dot);
      btn.appendChild(label);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.cb.onPinClick(n);
      });
      const stem = document.createElement('div');
      stem.className = 'pin-stem';
      d.appendChild(btn);
      d.appendChild(stem);
      this.dom.pinsLayer.appendChild(d);
      this.pins.push({
        w: new THREE.Vector3(...(n.pin as [number, number, number])),
        el: d,
        node: n,
        lastX: -9999,
        lastY: -9999,
        lastVis: false,
      });
    });
  }

  private bindEvents() {
    window.addEventListener('wheel', this.onWheelBound, { passive: false });
    this.dom.viewport.addEventListener('touchstart', this.onTouchStartBound, { passive: true });
    this.dom.viewport.addEventListener('touchmove', this.onTouchMoveBound, { passive: true });
    this.dom.viewport.addEventListener('touchend', this.onTouchEndBound, { passive: true });
    this.dom.viewport.addEventListener('pointerdown', this.onPointerDownBound);
    this.dom.viewport.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('resize', this.onResizeBound);
    document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    this.controls.addEventListener('start', () => {
      this.fly = null;
      this.gateGlide = null;
    });
  }

  private handleVisibilityChange() {
    if (this.disposed) return;
    this.pageHidden = document.hidden;
    if (this.pageHidden) {
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.timerId);
    } else if (this.initComplete && !this.contextLost) {
      this.lastFrameMs = performance.now();
      this.animate();
    }
  }

  private handleWheel(e: WheelEvent) {
    if (this.mode !== 'scroll' || this.guideOpen) return;
    e.preventDefault();
    this.tProg = THREE.MathUtils.clamp(
      this.tProg + Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 120) * 0.00058,
      0,
      1
    );
  }

  private handleTouchStart(e: TouchEvent) {
    if (this.mode === 'scroll' && !this.guideOpen && e.touches.length === 1) {
      this.lastTouchY = e.touches[0].clientY;
    }
  }

  private handleTouchMove(e: TouchEvent) {
    if (
      this.mode === 'scroll' &&
      !this.guideOpen &&
      e.touches.length === 1 &&
      this.lastTouchY !== null
    ) {
      const dy = this.lastTouchY - e.touches[0].clientY;
      this.lastTouchY = e.touches[0].clientY;
      this.tProg = THREE.MathUtils.clamp(this.tProg + dy * 0.0011, 0, 1);
    }
  }

  private handleTouchEnd() {
    this.lastTouchY = null;
  }

  private handleMouseMove(e: MouseEvent) {
    this._mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    this._mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;

    if (!this.ticketBooth || this.mode === 'pov' || this.guideOpen || !this.camera) return;
    const now = performance.now();
    if (now - this.lastHoverCheck < 55) return;
    this.lastHoverCheck = now;

    this.pointerNdc.set(this._mouse.x, this._mouse.y);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.ticketBooth.clickTargets, false);
    if (hits.length > 0) {
      const idx = (hits[0].object.userData.kioskIndex as 0 | 1 | undefined) ?? 0;
      this.ticketBooth.setHovered(idx);
      this.dom.viewport.style.cursor = 'pointer';
    } else {
      this.ticketBooth.setHovered(-1);
      this.dom.viewport.style.cursor = '';
    }
  }

  private handlePointerDown(e: PointerEvent) {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  }

  private handlePointerUp(e: PointerEvent) {
    if (!this.ticketBooth || this.mode === 'pov' || this.guideOpen || !this.camera) return;
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (moved > 6) return;

    const rect = this.dom.viewport.getBoundingClientRect();
    this.pointerNdc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.ticketBooth.clickTargets, false);
    if (hits.length > 0) {
      this.cb.onTicketBoothClick?.();
    }
  }

  private handleResize() {
    if (!this.camera || !this.renderer || this.contextLost) return;
    this.viewW = Math.max(1, this.dom.viewport.clientWidth || window.innerWidth || 1280);
    this.viewH = Math.max(1, this.dom.viewport.clientHeight || window.innerHeight || 720);
    const aspect = this.viewW / this.viewH;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.85 ? Math.min(66, 46 / Math.pow(aspect, 0.36)) : this.baseFov;
    this.camera.updateProjectionMatrix();
    this.drs?.handleResize(this.viewW, this.viewH);
    if (this.scene && this.initComplete) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  /* =====================================================================
     PUBLIC CONTROLS API CALLED BY REACT UI
     ===================================================================== */
  public setGuideOpen(open: boolean) {
    this.guideOpen = open;
    if (open && this.initComplete) {
      this.player?.exitPointerLock();
      this.updateNearest();
    }
  }

  public togglePlayerView() {
    this.player?.toggleCameraView();
  }

  public triggerPlayerJump() {
    this.player?.triggerJump();
  }

  public triggerPlayerInteract() {
    this.player?.triggerInteract();
  }

  public setPlayerTouchInput(x: number, y: number, sprint: boolean) {
    this.player?.setTouchInput(x, y, sprint);
  }

  public setMode(m: NavMode) {
    if (!this.initComplete) {
      this.initialMode = m;
      return;
    }
    const prev = this.mode;
    this.mode = m;
    if (prev === 'walk' && m !== 'walk') {
      this.player?.setActive(false);
    }
    if ((prev === 'pov' || prev === 'walk') && m !== 'pov' && m !== 'walk') {
      this.camera.up.set(0, 1, 0);
      this.camera.fov = this.baseFov;
      this.camera.updateProjectionMatrix();
    }
    if (m !== 'explore' && this.orbit) {
      this.orbit = false;
      this.controls.autoRotate = false;
    }
    this.controls.enabled = m === 'explore';
    if (m === 'explore') {
      if (prev === 'pov' || prev === 'walk') {
        this.camera.position.set(0, 44, 86);
        this.controls.target.set(0, 6, -4);
      } else {
        this.tgtSpline.getPointAt(this.sProg, this._v0);
        this.controls.target.copy(this._v0);
      }
      this.controls.update();
    } else if (m === 'walk') {
      this.camera.up.set(0, 1, 0);
      this.fly = null;
      this.gateGlide = null;
      // Spawn cleanly on the main entrance approach facing Security Gate -> Welcome Arch when entering walk mode for the first time
      this.player?.setActive(true, this.camera, prev === 'walk' ? undefined : { x: 0, z: 69.2, yaw: 0 });
    } else if (m === 'pov') {
      this.camera.fov = 66;
      this.camera.updateProjectionMatrix();
      this.ridePhysics?.resetPovSprings();
    }
    this.ridePassengers?.setViewContext(this.mode === 'walk' ? 'explore' : this.mode, this.povRide);
  }

  public setPovRide(id: RideId) {
    if (!this.initComplete) return;
    const r = ATTRACTIONS.find((a) => a.id === id) || ATTRACTIONS[1];
    this.povRide = r.id;
    this.ridePhysics?.resetPovSprings();
    this.setMode('pov');
    this.ridePassengers?.setViewContext(this.mode, this.povRide);
  }

  public setStopIndex(index: number) {
    const clamped = Math.max(0, Math.min(TOUR_STOPS.length - 1, index));
    this.tProg = clamped / (TOUR_STOPS.length - 1);
  }

  public nudgeScroll(delta: number) {
    this.tProg = THREE.MathUtils.clamp(this.tProg + delta, 0, 1);
  }

  public setPinsVisible(visible: boolean) {
    this.pinsOn = visible;
  }

  public setAutoOrbit(enabled: boolean) {
    this.orbit = enabled;
    if (!this.initComplete) return;
    if (this.orbit && this.mode !== 'explore') {
      this.setMode('explore');
    }
    this.controls.autoRotate = this.orbit;
  }

  public setEcoQuality(eco: boolean, fromUser = true) {
    this.setQualityPreset(eco ? 'eco' : 'high', fromUser);
  }

  public setQualityPreset(preset: RenderQualityPreset, fromUser = true) {
    if (fromUser) {
      this.userSelectedQuality = true;
      if (this.smart4kPromoteTimer) {
        window.clearTimeout(this.smart4kPromoteTimer);
        this.smart4kPromoteTimer = 0;
      }
    }
    this.qualityPreset = preset;
    const eco = preset === 'eco';
    const isUltra = preset === 'ultra';
    this.eco = eco;
    if (isUltra) {
      this.shadowsEnabled = true;
    }
    if (fromUser && !eco) {
      this.userDisabledEco = true;
    }
    if (!this.initComplete) return;

    this.drs.setQualityPreset(preset, this.viewW, this.viewH, this.smart4k);
    this.lightPool?.setQualityPreset(preset);
    this.cinematicLighting.setQualityPreset(preset, this.smart4k);

    const shadows = !eco && this.shadowsEnabled && !this.isSoftwareGl;
    this.renderer.shadowMap.enabled = shadows;
    this.duskKey.castShadow = shadows;
    if (shadows) this.renderer.shadowMap.needsUpdate = true;

    const hwMaxAniso = Math.max(1, this.renderer.capabilities.getMaxAnisotropy());
    const targetAniso =
      eco || this.isSoftwareGl
        ? 1
        : isUltra
          ? Math.min(16, hwMaxAniso)
          : Math.min(4, hwMaxAniso);
    if (targetAniso !== this.maxAniso) {
      this.maxAniso = targetAniso;
      this.applySceneAnisotropy(targetAniso);
    }

    this.crowd.setEcoMode(eco);
    this.optGlows.forEach((s) => {
      s.visible = !eco && this.glowsVisible;
    });
    this.bumpMats.forEach((b) => {
      b.mat.bumpScale = eco ? b.base * 0.2 : isUltra ? b.base * 1.12 : b.base;
    });
    this.detailMeshes.forEach((obj) => {
      obj.visible = !eco;
    });
    if (this.detailBatchRoot) {
      this.detailBatchRoot.visible = !eco;
    }
    this.infill?.setEco(eco);
    this.ticketBooth?.setEco(eco);
    this.diwataRuntime?.setEco(eco);
    this.fauna?.setEco(eco);
    this.ridePassengers?.setEcoMode(eco);
    this.windWeather.setEcoMode(eco);

    this.emitRenderMetrics();
    if (this.scene && this.camera && !this.contextLost) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public setSmart4kBoost(enabled: boolean) {
    this.smart4k = enabled;
    if (!this.initComplete) return;
    this.drs.setSmart4k(enabled);
    this.cinematicLighting.setQualityPreset(this.qualityPreset, enabled);
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.emitRenderMetrics();
    if (this.scene && this.camera && !this.contextLost) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private applySceneAnisotropy(aniso: number) {
    if (!this.scene) return;
    const seen = new Set<THREE.Texture>();
    const updateTex = (tex: THREE.Texture | null | undefined) => {
      if (!tex || seen.has(tex)) return;
      seen.add(tex);
      if (tex.anisotropy !== aniso) {
        tex.anisotropy = aniso;
        tex.needsUpdate = true;
      }
    };
    this.scene.traverse((obj) => {
      const mat = (obj as THREE.Mesh).material;
      if (!mat) return;
      const mats = Array.isArray(mat) ? mat : [mat];
      for (let i = 0; i < mats.length; i++) {
        const m = mats[i] as THREE.MeshStandardMaterial;
        updateTex(m.map);
        updateTex(m.bumpMap);
        updateTex(m.normalMap);
        updateTex(m.roughnessMap);
        updateTex(m.metalnessMap);
        updateTex(m.emissiveMap);
      }
    });
  }

  public getRenderMetrics(): RenderMetricsSnapshot {
    const buf = this.drs
      ? this.drs.getDrawingBufferMetrics()
      : { width: this.viewW, height: this.viewH, pixelRatio: 1, isMotionScaled: false };
    const shadowsActive = Boolean(this.renderer?.shadowMap.enabled && this.duskKey?.castShadow);
    return {
      width: buf.width,
      height: buf.height,
      pixelRatio: buf.pixelRatio,
      tierLabel: classifyResolutionTier(buf.width, buf.height),
      shadowSize: this.cinematicLighting ? this.cinematicLighting.getShadowResolution() : 1024,
      shadowsActive,
      maxAnisotropy: this.maxAniso,
      preset: this.qualityPreset,
      smart4k: this.smart4k,
      isMotionScaled: buf.isMotionScaled,
      isSoftwareGl: this.isSoftwareGl,
    };
  }

  private emitRenderMetrics() {
    this.cb.onRenderMetrics?.(this.getRenderMetrics());
  }

  public setShadowsEnabled(enabled: boolean) {
    this.shadowsEnabled = enabled;
    if (!this.initComplete) return;
    const shadows = enabled && !this.eco && !this.isSoftwareGl;
    this.renderer.shadowMap.enabled = shadows;
    this.duskKey.castShadow = shadows;
    if (shadows) this.renderer.shadowMap.needsUpdate = true;
    this.emitRenderMetrics();
  }

  public setCrowdVisible(visible: boolean) {
    if (!this.initComplete) return;
    this.crowd.setCrowdVisible(visible);
  }

  public setAmbientGlowsVisible(visible: boolean) {
    this.glowsVisible = visible;
    if (!this.initComplete) return;
    this.optGlows.forEach((s) => {
      s.visible = visible && !this.eco;
    });
  }

  public setCameraFov(fov: number) {
    const clamped = Math.min(76, Math.max(36, Math.round(fov)));
    this.baseFov = clamped;
    if (!this.initComplete) return;
    this.player?.setWalkFov(clamped + 14);
    if (this.mode === 'walk') {
      this.camera.fov = Math.min(86, clamped + 14);
      this.camera.updateProjectionMatrix();
    } else if (this.mode !== 'pov') {
      this.camera.fov = clamped;
      this.camera.updateProjectionMatrix();
    }
  }

  public setCameraSpeed(multiplier: number) {
    if (!this.initComplete) return;
    const clamped = Math.min(2.0, Math.max(0.5, multiplier));
    this.controls.rotateSpeed = clamped;
    this.controls.zoomSpeed = clamped;
    this.controls.panSpeed = clamped;
    this.controls.autoRotateSpeed = 0.65 * clamped;
    this.player?.setSpeedMultiplier(clamped);
  }

  public getCameraSnapshot(): { pos: [number, number, number]; tgt: [number, number, number] } {
    if (!this.initComplete || !this.camera || !this.controls) {
      return {
        pos: [...TOUR_STOPS[0].pos],
        tgt: [...TOUR_STOPS[0].tgt],
      };
    }
    const p = this.camera.position;
    let tx = this.controls.target.x;
    let ty = this.controls.target.y;
    let tz = this.controls.target.z;
    if (this.mode !== 'explore') {
      this.camera.getWorldDirection(this._v0);
      tx = p.x + this._v0.x * 22;
      ty = Math.max(1.2, p.y + this._v0.y * 22);
      tz = p.z + this._v0.z * 22;
    }
    const r = (v: number) => Math.round(v * 100) / 100;
    return {
      pos: [r(p.x), r(p.y), r(p.z)],
      tgt: [r(tx), r(ty), r(tz)],
    };
  }

  public setLightingMood(mood: LightingMood) {
    if (!this.initComplete) {
      this.initialMood = mood;
      return;
    }
    this.cinematicLighting.setMood(mood);
    if (!this.skyEnvCache[mood]) {
      try {
        this.skyEnvCache[mood] = createSkyPmremEnvironment(this.renderer, mood);
      } catch (err) {
        console.warn('PMREM mood update skipped:', err);
      }
    }
    this.scene.environment = this.skyEnvCache[mood] ?? this.scene.environment;
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  public setAudioEnabled(enabled: boolean) {
    this.ambientAudio.setEnabled(enabled);
  }

  public setWeather(state: WeatherState) {
    if (!this.initComplete) return;
    this.windWeather.setWeather(state);
  }

  public flyToNode(node: MapNode) {
    if (!this.initComplete) return;
    if (this.mode !== 'explore') {
      this.setMode('explore');
    }
    this.orbit = false;
    this.controls.autoRotate = false;
    this.gateGlide = null;
    this.fly = {
      pos: new THREE.Vector3(...node.viewPos),
      tgt: new THREE.Vector3(...node.viewTgt),
      t: 0,
    };
  }

  public flyToView(pos: [number, number, number], tgt: [number, number, number]) {
    if (!this.initComplete) return;
    if (this.mode !== 'explore') {
      this.setMode('explore');
    }
    this.orbit = false;
    this.controls.autoRotate = false;
    this.gateGlide = null;
    this.fly = {
      pos: new THREE.Vector3(...pos),
      tgt: new THREE.Vector3(...tgt),
      t: 0,
    };
  }

  /**
   * Unlocks the brass turnstile gates, plays the welcome ticket chime, and optionally
   * glides the camera smoothly through the turnstiles beneath Tarangkahan ng San Pedro.
   */
  public triggerPlayerGatePass(startGlide = false) {
    if (!this.initComplete) return;
    this.ticketBooth?.triggerPlayerGateUnlock();
    this.ambientAudio.playTicketChime();
    if (!startGlide) return;

    if (this.mode !== 'explore') {
      this.setMode('explore');
    }
    this.orbit = false;
    this.controls.autoRotate = false;
    this.fly = null;
    this.camera.position.set(0.85, 3.2, 60.5);
    this.controls.target.set(0, 3.6, 44.0);
    this.controls.update();

    this.gateGlide = {
      posCurve: new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(0.85, 3.2, 60.5),
          new THREE.Vector3(0.85, 2.75, 53.0),
          new THREE.Vector3(0.45, 3.4, 44.0),
          new THREE.Vector3(0.0, 5.4, 30.5),
        ],
        false,
        'centripetal',
        0.5
      ),
      tgtCurve: new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(0.4, 2.6, 51.0),
          new THREE.Vector3(0.0, 5.2, 43.0),
          new THREE.Vector3(0.0, 4.4, 22.0),
          new THREE.Vector3(0.0, 4.2, -2.0),
        ],
        false,
        'centripetal',
        0.5
      ),
      t: 0,
    };
  }

  public getNearestNodeId(): string {
    if (!this.initComplete || !this.camera || !this.controls) {
      return ALL_NODES[0].id;
    }
    const ref = this.mode === 'explore' ? this.controls.target : this.camera.position;
    let best = ALL_NODES[0];
    let bd = Infinity;
    for (const n of ALL_NODES) {
      const d2 =
        (ref.x - n.world[0]) ** 2 + (ref.y - n.world[1]) ** 2 + (ref.z - n.world[2]) ** 2;
      if (d2 < bd) {
        bd = d2;
        best = n;
      }
    }
    return best.id;
  }

  private updateNearest() {
    this.cb.onNearestChange(this.getNearestNodeId());
  }

  /* =====================================================================
     60 FPS ANIMATION LOOP (RIDES, POV TELEMETRY, PINS & CAMERA)
     ===================================================================== */
  private updatePOV(t: number, dt: number) {
    this.ridePhysics.applyPovCamera(this.povRide, this.camera, this.dom.povTel, t, dt);
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.timerId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.timerId = window.setTimeout(poll, 16);
      } else {
        if (sync) gl.deleteSync(sync);
        this.timerId = window.setTimeout(cb, 220);
      }
    };
    this.timerId = window.setTimeout(poll, 16);
  }

  private animate = () => {
    if (this.disposed || this.contextLost || this.pageHidden) return;

    const frameNow = performance.now();
    const dt = Math.min((frameNow - this.lastFrameMs) * 0.001, 0.05);
    this.lastFrameMs = frameNow;
    this.elapsedSec += dt;
    const t = this.elapsedSec;

    for (const u of this.uTimes) u.value = t;
    this.windWeather.update(t, dt, this.scene, this.duskKey, true);
    if (this.sunburst) this.sunburst.rotation.z = Math.sin(t * 0.72) * 0.09;
    if (this.sunriseSolarRing) this.sunriseSolarRing.rotation.z = t * 0.18;

    const ep = 2.65 + Math.sin(t * 3.4) * 0.95;
    for (const e of this.eyes) {
      (e.material as THREE.MeshStandardMaterial).emissiveIntensity = ep;
    }

    this.frameTick++;
    const isUltra = this.qualityPreset === 'ultra';
    const isLockedUltra = isUltra && !this.smart4k;
    const evenFrame = isLockedUltra || (this.frameTick & 1) === 0;
    const oddFrame = isLockedUltra || (this.frameTick & 1) === 1;
    const lanternTick = isLockedUltra || this.frameTick % 3 === 0 || this.frameTick <= 2;
    const quarterRateTick = isLockedUltra || (this.frameTick & 3) === 0 || this.frameTick <= 2;
    const shadowTick = isLockedUltra || (isUltra ? (this.frameTick & 1) === 0 : quarterRateTick);
    const ambientDt = isLockedUltra ? dt : dt * 2;

    // Stagger secondary ambient animations at 30Hz in Eco/High, or full 60Hz in Ultra 4K
    if (evenFrame || this.frameTick <= 2) {
      if (this.bakunawaEnhancements) {
        const bSpeedNorm = THREE.MathUtils.clamp((this.bakunawa?.kmh ?? 40) / 90, 0, 1);
        this.bakunawaEnhancements.update(t, ambientDt, bSpeedNorm);
      }
      if (this.feastHallFood) {
        this.feastHallFood.update(t, ambientDt);
      }
      if (!this.eco) {
        const mistMul = this.windWeather.getMistSpeedMultiplier();
        for (const m of this.mist) {
          m.m.position.x = m.bx + Math.sin(t * m.sp * mistMul + m.ph) * (4.2 + (mistMul - 1) * 1.8);
        }
      }
    }

    // Ride Queue Street Lamps & Hanging Capiz Lanterns: batched 1-draw-call GPU uploads at 20Hz
    if (lanternTick) {
      for (let i = 0; i < this.queueLights.length; i++) {
        const ql = this.queueLights[i];
        const breathe =
          0.88 + 0.17 * Math.sin(t * 1.15 + ql.ph) + 0.06 * Math.sin(t * 2.55 + ql.ph * 1.7);
        ql.light.intensity = ql.baseIntensity * breathe;
      }
      if (this.lampBulbMesh && this.queueLamps.length > 0) {
        for (let i = 0; i < this.queueLamps.length; i++) {
          const qm = this.queueLamps[i];
          const wave = 0.5 + 0.5 * Math.sin(t * 1.25 + qm.ph) * 0.78 + 0.5 * Math.sin(t * 2.75 + qm.ph * 1.55) * 0.22;
          this._col.setRGB(
            qm.r * (0.82 + 0.48 * wave),
            qm.g * (0.72 + 0.56 * wave),
            qm.b * (0.58 + 0.68 * wave)
          );
          this.lampBulbMesh.setColorAt(qm.idx, this._col);

          if (this.queueHaloBatch) {
            const sc = qm.baseScale * (0.86 + 0.28 * wave);
            const op = 0.52 + 0.42 * wave;
            this.queueHaloBatch.setGlow(i, qm.x, 3.88, qm.z, sc, 1.0, 0.79, 0.4, op);
          }
          if (this.queuePoolMesh) {
            const pSc = 0.94 + 0.18 * wave;
            this._d.position.set(qm.x, 0.16, qm.z);
            this._d.rotation.set(0, 0, 0);
            this._d.scale.set(pSc, 1, pSc);
            this._d.updateMatrix();
            this.queuePoolMesh.setMatrixAt(i, this._d.matrix);
          }
        }
        if (this.lampBulbMesh.instanceColor) {
          this.lampBulbMesh.instanceColor.needsUpdate = true;
        }
        this.queueHaloBatch?.commit();
        if (this.queuePoolMesh) {
          this.queuePoolMesh.instanceMatrix.needsUpdate = true;
        }
      }

      // Hanging Capiz Lanterns: organic candlelight flicker + 1-draw-call GPU-synced halo cloud
      if (this.capizShellMesh && this.capizFrameMesh) {
        const windNorm = this.windWeather.getNormalizedWind();
        for (let i = 0; i < this.capizLanterns.length; i++) {
          const ln = this.capizLanterns[i];
          const slow = Math.sin(t * 2.15 + ln.ph);
          const mid = Math.sin(t * 6.8 + ln.ph * 2.3);
          const flutter = Math.sin(t * (14.5 + windNorm * 6.0) + ln.ph * 4.7);
          const gustDip =
            Math.pow(0.5 + 0.5 * Math.sin(t * (1.15 + windNorm * 0.9) + ln.ph * 1.7), 3) *
            (0.26 + windNorm * 0.14);
          const pulse = THREE.MathUtils.clamp(
            0.95 + 0.25 * slow + 0.14 * mid + 0.08 * flutter - gustDip,
            0.42,
            1.46
          );
          this._col.setRGB(
            ln.r * (0.42 + 0.72 * pulse),
            ln.g * (0.28 + 0.8 * pulse),
            ln.b * (0.14 + 0.88 * pulse)
          );
          this.capizShellMesh.setColorAt(i, this._col);

          if (this.capizHaloBatch) {
            if (this.eco && ln.opt) {
              this.capizHaloBatch.setGlow(i, ln.x, ln.y, ln.z, 0, ln.r, ln.g, ln.b, 0);
            } else {
              const hs = (1.16 + pulse * 0.94) * ln.s;
              const hop = THREE.MathUtils.clamp(0.24 + pulse * 0.46, 0.22, 0.92);
              const depth = 0.52 * ln.s;
              this.windWeather.sampleLanternOffset(ln.x, ln.z, depth, this._v0, 1.0);
              this.capizHaloBatch.setGlow(
                i,
                ln.x + this._v0.x,
                ln.y - depth + this._v0.y,
                ln.z + this._v0.z,
                hs,
                ln.r,
                ln.g,
                ln.b,
                hop
              );
            }
          }
        }
        if (this.capizShellMesh.instanceColor) {
          this.capizShellMesh.instanceColor.needsUpdate = true;
        }
        this.capizHaloBatch?.commit();
      }
    }

    for (const ws of this.sprays) {
      const c = (t * 0.8 + ws.ph) % 1;
      const s = 3.2 + Math.sin(c * Math.PI) * 2.0;
      ws.sp.position.y = ws.by + c * 1.8;
      ws.sp.scale.set(s, s, 1);
    }

    // Unified Sub-Stepped Ride Physics (Gravity, Inertia, Pendulums, Buoyancy & Solid Collisions)
    const phys = this.ridePhysics.update(dt, t, this.windWeather.getNormalizedWind());

    // Agos ng Diwata Rapids: waterfalls, boulders, foam collars, lilies, fireflies & dynamic splash/mist particles
    if (this.diwataRuntime) {
      this.diwataRuntime.update(t, dt, phys.diwataSplashes, phys.diwataSplashCount);
    }

    // Seated Ride Passengers: dynamic G-force/airtime/braking/bump reactions & comic shouts
    const rideThrills =
      this.ridePassengers?.update(
        t,
        dt,
        phys.bakunawaKmh,
        phys.bakunawaUpY,
        phys.towerLbl,
        phys.towerSpeedKmh,
        phys.sarimanokBank,
        phys
      ) ?? null;

    // Staggered 30Hz ambient park life updates in Eco/High, or full 60Hz in Ultra 4K
    if (evenFrame || this.frameTick <= 2) {
      this.infill?.update(t, ambientDt, this.eco);
      this.fauna?.update(t, ambientDt, this.eco, this.collisionWorld);
    }
    if (oddFrame || this.frameTick <= 2) {
      this.ticketBooth?.update(t, ambientDt);
      this.suburbanHorizon?.update(t, ambientDt, this.eco);
      this.gatesParking?.update(t, ambientDt, this.eco);
    }

    // Articulated Park Guests, Autonomous Interactions, Ticket Window Payments & Solid-Body Separation
    this.crowd.update(dt, t, this.ridePhysics.isTowerBoarding(), this.collisionWorld, {
      onCashierPay: (kioskIdx) => this.ticketBooth?.triggerCashierPay(kioskIdx),
      onTurnstilePass: (laneIdx) => this.ticketBooth?.triggerTurnstile(laneIdx, false),
    });

    // Camera Modes
    if (this.mode === 'scroll') {
      this.sProg = THREE.MathUtils.lerp(this.sProg, this.tProg, Math.min(1, dt * 6));
      this.posSpline.getPointAt(this.sProg, this._v0);
      this.tgtSpline.getPointAt(this.sProg, this._v1);
      this.camera.position.set(
        this._v0.x + this._mouse.x * 1.1,
        this._v0.y + this._mouse.y * 0.6,
        this._v0.z
      );
      this.camera.lookAt(this._v1);
      if (this.dom.railFill) {
        this.dom.railFill.style.transform = `scaleX(${Math.max(0, Math.min(1, this.sProg))})`;
      }
      const nextStop = Math.min(
        TOUR_STOPS.length - 1,
        Math.max(0, Math.round(this.sProg * (TOUR_STOPS.length - 1)))
      );
      if (nextStop !== this.stopIdx) {
        this.stopIdx = nextStop;
        this.cb.onStopChange(nextStop);
      }
    } else if (this.mode === 'explore') {
      if (this.gateGlide) {
        this.gateGlide.t = Math.min(1, this.gateGlide.t + dt * 0.24);
        const u =
          this.gateGlide.t * this.gateGlide.t * (3 - 2 * this.gateGlide.t);
        this.gateGlide.posCurve.getPointAt(u, this._v0);
        this.gateGlide.tgtCurve.getPointAt(u, this._v1);
        const k = Math.min(1, dt * 6.5);
        this.camera.position.lerp(this._v0, k);
        this.controls.target.lerp(this._v1, k);
        if (this.gateGlide.t >= 1) this.gateGlide = null;
      } else if (this.fly) {
        this.fly.t += dt * 2.4;
        const k = Math.min(1, dt * 5.2);
        this.camera.position.lerp(this.fly.pos, k);
        this.controls.target.lerp(this.fly.tgt, k);
        if (this.fly.t >= 1.2) this.fly = null;
      }
      this.controls.update();
      if (this.controls.target.y < 1.2) this.controls.target.y = 1.2;
      // Solid-body non-interpenetration law: Explore camera slides smoothly around buildings, terrain & moving rides
      this.collisionWorld.resolveSphere3D(this.camera.position, 0.9, true, 0.72);
    } else if (this.mode === 'walk') {
      this.player?.update(dt, this.camera, this.guideOpen);
    } else {
      this.updatePOV(t, dt);
    }

    // Update camera-tracked dynamic PointLight pool + Cinematic Lighting Mood & Walk Shadow Frustum
    if (this.mode === 'walk' && this.player) {
      this.player.getPosition(this.lightFocusPos);
    } else if (this.mode === 'explore') {
      this.lightFocusPos.copy(this.controls.target);
    } else {
      this.lightFocusPos.copy(this.camera.position);
    }
    if (quarterRateTick) {
      this.lightPool?.update(this.lightFocusPos, isLockedUltra ? dt : dt * 4);
    }
    const atm = this.windWeather.getAtmosphereState();
    const shadowMoved = this.cinematicLighting.update(
      t,
      dt,
      atm.keyScale,
      atm.fogDensity,
      atm.fogColor,
      this.mode === 'walk' ? this.lightFocusPos : null,
      this.mode === 'walk'
    );
    // 15Hz 1024px shadows in High, 30Hz 2048px shadows in Smart 4K, or 60Hz 4096px shadows in Locked Ultra
    if (this.renderer.shadowMap.enabled && (shadowTick || shadowMoved)) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    // Dynamic 3D Localized Ambient Audio Zones (skip completely when audio is muted)
    if (this.ambientAudio.isEnabled()) {
      this.ambientAudio.update(
        this.camera,
        t,
        dt,
        (x, z, r) => this.crowd.countGuestsInRadius(x, z, r),
        this.eco,
        rideThrills,
        this.windWeather.getNormalizedWind()
      );
    }

    // Project 3D Landmark Pins (cached DOM writes + cached viewport dims skip forced layout queries every frame)
    if (this.pinsOn && this.mode !== 'pov' && this.mode !== 'walk') {
      const w = this.viewW;
      const h = this.viewH;
      for (const p of this.pins) {
        this._vp.copy(p.w).project(this.camera);
        const vis =
          this._vp.z >= -1 &&
          this._vp.z <= 1 &&
          Math.abs(this._vp.x) <= 1.08 &&
          Math.abs(this._vp.y) <= 1.08;
        if (vis !== p.lastVis) {
          p.el.style.opacity = vis ? '1' : '0';
          p.el.style.pointerEvents = vis ? 'auto' : 'none';
          p.lastVis = vis;
        }
        if (vis) {
          const sx = (this._vp.x * 0.5 + 0.5) * w;
          const sy = (-this._vp.y * 0.5 + 0.5) * h;
          if (Math.abs(sx - p.lastX) >= 0.4 || Math.abs(sy - p.lastY) >= 0.4) {
            p.el.style.transform = `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0)`;
            p.lastX = sx;
            p.lastY = sy;
          }
        }
      }
    }

    // Track camera motion (never resizes canvas!) and run DRS tick BEFORE render() so no frame is ever cleared blank
    if (this.hasPrevCam) {
      const posDelta = this.camera.position.distanceTo(this.prevCamPos);
      const rotDelta = this.camera.quaternion.angleTo(this.prevCamQuat);
      const isScrollIdle = this.mode === 'scroll' && Math.abs(this.tProg - this.sProg) < 0.0015;
      const camMotion = isScrollIdle ? 0 : posDelta * 0.16 + rotDelta * 1.4;
      const moving = this.drs.notifyCameraMotion(camMotion, frameNow);
      if (moving && this.qualityPreset === 'ultra' && this.smart4k && !shadowMoved) {
        // Relax shadow re-renders to 15Hz while camera is moving fast (zero visual blink, smoother GPU frame time)
        if ((this.frameTick & 3) !== 0) {
          this.renderer.shadowMap.needsUpdate = false;
        }
      }
    } else {
      this.hasPrevCam = true;
    }
    this.prevCamPos.copy(this.camera.position);
    this.prevCamQuat.copy(this.camera.quaternion);

    // Run Dynamic Resolution Controller BEFORE rendering so any canvas resize is painted immediately in this frame
    this.drs.tick(frameNow);
    this.renderer.render(this.scene, this.camera);

    // Live FPS & Proximity Beacon Tracker
    this.fpsN++;
    const now = performance.now();
    if (now - this.fpsT >= 500) {
      const fps = Math.max(1, Math.min(120, Math.round((this.fpsN * 1000) / (now - this.fpsT))));
      if (this.dom.fpsBadge) {
        this.dom.fpsBadge.textContent = `${fps} FPS`;
      }
      if (this.guideOpen) {
        this.updateNearest();
      }
      this.fpsN = 0;
      this.fpsT = now;
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.animate);
    } else {
      this.frameId = requestAnimationFrame(this.animate);
    }
  };

  public dispose() {
    this.disposed = true;
    this.initComplete = false;
    this.player?.dispose();
    this.ambientAudio.dispose();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.timerId);
    if (this.smart4kPromoteTimer) {
      window.clearTimeout(this.smart4kPromoteTimer);
      this.smart4kPromoteTimer = 0;
    }

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    window.removeEventListener('wheel', this.onWheelBound);
    this.dom.viewport.removeEventListener('touchstart', this.onTouchStartBound);
    this.dom.viewport.removeEventListener('touchmove', this.onTouchMoveBound);
    this.dom.viewport.removeEventListener('touchend', this.onTouchEndBound);
    this.dom.viewport.removeEventListener('pointerdown', this.onPointerDownBound);
    this.dom.viewport.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('resize', this.onResizeBound);
    document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);

    if (this.controls) {
      this.controls.dispose();
    }

    if (this.scene) {
      this.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        if (mat) {
          const mats = Array.isArray(mat) ? mat : [mat];
          mats.forEach((m) => {
            const std = m as THREE.MeshStandardMaterial;
            if (std.map) std.map.dispose();
            if (std.emissiveMap) std.emissiveMap.dispose();
            if (std.bumpMap) std.bumpMap.dispose();
            if (std.roughnessMap) std.roughnessMap.dispose();
            m.dispose();
          });
        }
      });
      for (const envTex of Object.values(this.skyEnvCache)) {
        envTex?.dispose();
      }
      this.skyEnvCache = {};
      this.scene.environment = null;
    }

    // Reset shared procedural resource caches so retries/auto-fallbacks build fresh GPU resources
    resetRealisticMaterialLibraryCache();
    resetTreeTextureCaches();
    resetManokSculptorCaches();
    resetHumanBuilderCaches();

    if (this.renderer) {
      if (this.onContextLostBound) {
        this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
      }
      if (this.onContextRestoredBound) {
        this.renderer.domElement.removeEventListener(
          'webglcontextrestored',
          this.onContextRestoredBound
        );
      }
      this.renderer.dispose();
      if (this.renderer.domElement.parentNode === this.dom.viewport) {
        this.dom.viewport.removeChild(this.renderer.domElement);
      }
    }

    this.dom.pinsLayer.innerHTML = '';
  }
}
