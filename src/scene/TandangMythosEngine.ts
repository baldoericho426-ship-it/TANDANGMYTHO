import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  applyTerrainGrassDetailShader,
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
  makeRooster,
} from './texturesAndShaders';
import { BakunawaEnhancementRuntime, buildBakunawaEnhancements } from './BakunawaBuilder';
import { buildGrandCarouselPavilion, CarouselPavilionRuntime } from './CarouselBuilder';
import {
  CarouselMountRecord,
  resetCarouselMenagerieCaches,
} from './CarouselMenagerieBuilder';
import {
  buildDiwataRapids,
  DiwataRapidsRuntime,
  sampleDiwataCorridor,
  sampleDiwataWalkY,
} from './DiwataRapidsBuilder';
import { buildFeastHallFood, FeastHallFoodRuntime } from './FeastHallFoodBuilder';
import { buildGintongSusiTower } from './GintongSusiBuilder';
import {
  attachSarimanokHeadAndTalons,
  buildSarimanokTail,
  buildSarimanokWing,
  getChampagneGoldMaterial,
  getPearlWhitePlumageMaterial,
  resetManokSculptorCaches,
} from './ManokSculptor';
import {
  instantiateArchRoosterFromModel,
  instantiateBakunawaTunnelFromModel,
  instantiateSarimanokFromModel,
  instantiateSarimanokV2Vehicle,
  loadArchRoosterModel,
  loadBakunawaCoasterAssets,
  loadBakunawaTunnelModel,
  loadCarouselRoosterModels,
  loadFeastHallAssets,
  loadParkPathwaysModel,
  loadParkVillageAssets,
  loadSarimanokFullAssets,
  loadSarimanokGliderModel,
  loadSariMascotModel,
  loadSunriseHubModel,
  loadWelcomeArchModel,
  loadDiwataRapidsAssets,
  loadGintongSusiAssets,
  type BakunawaCoasterAssets,
  type CarouselRoosterModelAssets,
  type DiwataBlenderAssets,
  type FeastHallBlenderAssets,
  type GintongSusiBlenderAssets,
  type ParkVillageBlenderAssets,
  type SarimanokFullAssets,
  type SarimanokGliderModelAsset,
  type SariMascotModelAsset,
} from './SarimanokModelLoader';
import { ParkCrowdSystem } from './ParkCrowdSystem';
import type { SpatialAudioSample } from './ParkAmbientAudio';
import { buildParkInfill, INFILL_EXCLUSIONS, ParkInfillRuntime } from './ParkInfillBuilder';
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
  markLocalBatchRoot,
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
import { DAP_AY_TABLES, ParkCollisionWorld } from './CollisionSystem';
import { RidePhysicsSystem } from './RidePhysicsSystem';
import { buildRideQueueStations, RideQueueStationsRuntime } from './RideQueueSystem';
import { buildTicketBoothPlaza, TicketBoothRuntime } from './TicketBoothBuilder';
import {
  buildSunriseHubPavilion,
  resetSunriseHubCaches,
  sampleSunriseHubWalkY,
  type SunriseHubHandle,
} from './SunriseHubBuilder';
import {
  buildFeastHallAndFoodCourt,
  resetFeastHallCaches,
  sampleFeastHallWalkY,
  type FeastHallHandle,
} from './FeastHallBuilder';
import {
  buildSarimanokMascot,
  resetSarimanokMascotCaches,
  type SarimanokMascotRuntime,
} from './SarimanokMascotBuilder';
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
  buildSolarGenerators,
  resetSolarGeneratorCaches,
  SOLAR_EXCLUSIONS,
  SolarGeneratorRuntime,
} from './SolarGeneratorBuilder';
import {
  buildSarimanokBoardingSystem,
  buildSuspendedBoxRailTrack,
  createSarimanokWinchBayData,
  SARIMANOK_STATION_CENTER,
  SARIMANOK_TRACK_POINTS,
  SarimanokStationRuntime,
  SarimanokWinchTelemetry,
} from './SarimanokStationBuilder';
import {
  buildInstagramTambayans,
  TAMBAYAN_EXCLUSIONS,
  TambayanRuntime,
} from './TambayanBuilder';
import { WorldLodManager } from './WorldLodManager';
import { buildLodZoneDetails } from './ZoneDetailEnhancer';
import {
  type BuildStageProgress,
  createResilientWebGLRenderer,
  type StartupProfile,
  yieldToBrowserPaint,
} from './webglStartup';
import {
  computeParkStreetLampLayout,
  PARK_PLAZA_CIRCLES,
  PARK_SPOKES,
  type ParkFestoonPairSpec,
  type ParkLampSpec,
} from './parkPathLayout';

export {
  computeParkStreetLampLayout,
  PARK_PLAZA_CIRCLES,
  PARK_SPOKES,
  type ParkFestoonPairSpec,
  type ParkLampSpec,
};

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
  onMascotClick?: () => void;
  onPlayerHud?: (hud: PlayerHudSnapshot) => void;
  onPlayerInteract?: (target: NearbyInteractable) => void;
  onSpatialAudioSample?: (sample: SpatialAudioSample, nowMs: number) => void;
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
  private solarGrid: SolarGeneratorRuntime | null = null;
  private sarimanokStation: SarimanokStationRuntime | null = null;
  private readonly worldLod = new WorldLodManager();
  private readonly _sarWinchTelemetry: SarimanokWinchTelemetry = {
    dropNorm: 0,
    moving: false,
    aligning: false,
  };
  private readonly _idleBoardingControl = {
    holdRide: null as RideId | null,
    waitingFrontRide: null as RideId | null,
  };
  private readonly _crowdTicketCb = {
    onCashierPay: (kioskIdx: 0 | 1) => this.ticketBooth?.triggerCashierPay(kioskIdx),
    onTurnstilePass: (laneIdx: number) => this.ticketBooth?.triggerTurnstile(laneIdx, false),
    onMascotSelfie: (guestX: number, guestZ: number, flashFired: boolean) =>
      this.mascot?.notifySelfiePose(guestX, guestZ, flashFired),
  };
  private tambayans: TambayanRuntime | null = null;
  private ridePassengers: RidePassengersSystem | null = null;
  private rideQueueStations: RideQueueStationsRuntime | null = null;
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
  private lastAudioSampleMs = -Infinity;
  private audioPrevCamX = 0;
  private audioPrevCamY = 44;
  private audioPrevCamZ = 86;
  private audioHasPrevCam = false;
  private audioCelebrationPulse = 0;
  private audioSampleScratch: SpatialAudioSample = {
    camX: 0,
    camY: 44,
    camZ: 86,
    activePovRide: 'none',
    hasLiveVehicles: false,
    bakunawaX: -34,
    bakunawaY: 8,
    bakunawaZ: -4,
    bakunawaAction: 0.05,
    bakunawaLiftTension: 0,
    sarimanokX: -24,
    sarimanokY: 20,
    sarimanokZ: -28,
    sarimanokAction: 0.05,
    towerX: 16,
    towerY: 18,
    towerZ: -34,
    towerAction: 0,
    towerSuspense: 0,
    diwataX: 34,
    diwataY: 4,
    diwataZ: -14,
    diwataAction: 0,
    carouselSpinNorm: 1,
    cameraSpeedNorm: 0,
    celebrationPulse: 0,
  };
  private pins: {
    w: THREE.Vector3;
    el: HTMLDivElement;
    node: MapNode;
    lastX: number;
    lastY: number;
    lastVis: boolean;
  }[] = [];
  private eyes: THREE.Mesh[] = [];
  private sunriseHub: SunriseHubHandle | null = null;
  private feastHall: FeastHallHandle | null = null;
  private mascot: SarimanokMascotRuntime | null = null;
  private sarimanokGliderAsset: SarimanokGliderModelAsset | null = null;
  private sarimanokFullAssets: SarimanokFullAssets | null = null;
  private feastHallAssets: FeastHallBlenderAssets | null = null;
  private welcomeArchAsset: THREE.Object3D | null = null;
  private sunriseHubAsset: THREE.Object3D | null = null;
  private parkPathwaysAsset: THREE.Object3D | null = null;
  private parkVillageAssets: ParkVillageBlenderAssets | null = null;
  private diwataAssets: DiwataBlenderAssets | null = null;
  private gintongSusiAssets: GintongSusiBlenderAssets | null = null;
  private diwataStopperArm: THREE.Object3D | null = null;
  private diwataGateL: THREE.Object3D | null = null;
  private diwataGateR: THREE.Object3D | null = null;
  private diwataSignalMat: THREE.MeshStandardMaterial | null = null;
  private diwataStopperOpen = 0; // 0 = lowered across water (blocking/holding raft), 1 = raised out of water
  private diwataGateOpen = 0; // 0 = closed safety gate, 1 = open for boarding/offloading
  private archRoosterAsset: THREE.Object3D | null = null;
  private carouselRoosterAssets: CarouselRoosterModelAssets = {
    tandang: null,
    sarimanok: null,
    pavilion: null,
    kalesa: null,
    tikbalang: null,
    bakunawa: null,
    adarna: null,
  };
  private bakunawaTunnelAsset: THREE.Object3D | null = null;
  private bakunawaCoasterAssets: BakunawaCoasterAssets | null = null;
  private sariMascotAsset: SariMascotModelAsset | null = null;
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
  private archRoosterLights: THREE.PointLight[] = [];
  private archMarqueeLights: THREE.PointLight[] = [];
  private archRoosterMaterials: THREE.MeshStandardMaterial[] = [];
  private archOrbGlowMats: THREE.MeshStandardMaterial[] = [];
  private archCoveGlowMats: THREE.MeshStandardMaterial[] = [];
  private archLetterMats: THREE.MeshStandardMaterial[] = [];
  private archUplightBeamMat: THREE.ShaderMaterial | null = null;
  private archGatewayLight: THREE.PointLight | null = null;
  private archGatewayBaseIntensity = 12.0;
  private archRoosterBaseIntensity = 16.5;

  private bakunawaMouthLight: THREE.PointLight | null = null;
  private bakunawaThroatLight: THREE.PointLight | null = null;
  private bakunawaExitLight: THREE.PointLight | null = null;
  private bakunawaFaceKeyLight: THREE.PointLight | null = null;
  private bakunawaLightBase = { mouth: 24.0, throat: 28.0, exit: 16.0, face: 22.0 };
  private bakunawaLavaMaterials: THREE.MeshStandardMaterial[] = [];
  private bakunawaExteriorMaterials: THREE.MeshStandardMaterial[] = [];

  private bakunawa!: { f: CoasterFrames; cars: THREE.Group[]; p: number; kmh: number };
  private bakunawaEnhancements: BakunawaEnhancementRuntime | null = null;
  private diwataRuntime: DiwataRapidsRuntime | null = null;
  private feastHallFood: FeastHallFoodRuntime | null = null;
  private sarimanok!: {
    curve: THREE.CatmullRomCurve3;
    bayOvalUs?: readonly [number, number, number, number];
    winchDropM?: number;
    list: {
      mt: THREE.Group;
      sw: THREE.Group;
      lWing: THREE.Group;
      rWing: THREE.Group;
      tail: THREE.Group;
      cableL?: THREE.Mesh;
      cableR?: THREE.Mesh;
      cableC?: THREE.Mesh;
      cableMat?: THREE.MeshStandardMaterial;
      drumL?: THREE.Object3D | null;
      drumR?: THREE.Object3D | null;
      wheels?: THREE.Object3D[];
      latchL?: THREE.Object3D | null;
      latchR?: THREE.Object3D | null;
      harnessL?: THREE.Object3D | null;
      harnessR?: THREE.Object3D | null;
      hangingFish?: THREE.Object3D | null;
      isV2?: boolean;
      off: number;
    }[];
    p: number;
  };
  private tower!: {
    gond: THREE.Group;
    innerCarriage: THREE.Group;
    catchCar: THREE.Group;
    cables: THREE.Mesh[];
    sheaves: THREE.Mesh[];
    beacons: THREE.Sprite[];
    sheaveY: number;
    catchCarOffset: number;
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
    riders: CarouselMountRecord[];
  };
  private carouselPavilion: CarouselPavilionRuntime | null = null;

  private fpsN = 0;
  private fpsT = performance.now();
  private frameId = 0;
  private timerId = 0;
  private disposed = false;
  private suspended = false;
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
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      const sarimanokAssetPromise = loadSarimanokGliderModel(maxAniso);
      const sarimanokFullPromise = loadSarimanokFullAssets(maxAniso);
      const feastHallPromise = loadFeastHallAssets(maxAniso);
      const welcomeArchPromise = loadWelcomeArchModel(maxAniso);
      const sunriseHubPromise = loadSunriseHubModel(maxAniso);
      const parkPathwaysPromise = loadParkPathwaysModel(maxAniso);
      const parkVillagePromise = loadParkVillageAssets(maxAniso);
      const diwataRapidsPromise = loadDiwataRapidsAssets(maxAniso);
      const gintongSusiPromise = loadGintongSusiAssets(maxAniso);
      const archRoosterPromise = loadArchRoosterModel(maxAniso);
      const carouselModelsPromise = loadCarouselRoosterModels(maxAniso);
      const bakunawaTunnelPromise = loadBakunawaTunnelModel(maxAniso);
      const bakunawaCoasterPromise = loadBakunawaCoasterAssets(maxAniso);
      const sariMascotPromise = loadSariMascotModel(maxAniso);

      this.emitProgress(
        3,
        32,
        'world',
        'Shaping San Pedro terrain & horizon',
        'Sculpting Laguna valleys, pathways, gates & parking'
      );
      await yieldToBrowserPaint();
      if (this.disposed || this.contextLost) return;
      this.parkPathwaysAsset = await parkPathwaysPromise;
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
      [
        this.archRoosterAsset,
        this.sariMascotAsset,
        this.feastHallAssets,
        this.welcomeArchAsset,
        this.sunriseHubAsset,
        this.parkVillageAssets,
        this.diwataAssets,
      ] = await Promise.all([
        archRoosterPromise,
        sariMascotPromise,
        feastHallPromise,
        welcomeArchPromise,
        sunriseHubPromise,
        parkVillagePromise,
        diwataRapidsPromise,
      ]);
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
      [
        this.sarimanokGliderAsset,
        this.sarimanokFullAssets,
        this.carouselRoosterAssets,
        this.bakunawaTunnelAsset,
        this.bakunawaCoasterAssets,
        this.gintongSusiAssets,
      ] = await Promise.all([
        sarimanokAssetPromise,
        sarimanokFullPromise,
        carouselModelsPromise,
        bakunawaTunnelPromise,
        bakunawaCoasterPromise,
        gintongSusiPromise,
      ]);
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

      // Build 7 spatial 3-tier Zone THREE.LOD environmental detail chunks BEFORE static batching
      // so each LOD level (Near 0-58m / Mid 58-122m / Far Culled 122m+) merges cleanly via Pass 3!
      buildLodZoneDetails({
        scene: this.scene,
        lodManager: this.worldLod,
        collisionWorld: this.collisionWorld,
        tex: this.tex,
        groundY: (x, z) => this.groundY(x, z),
        regBump: (mat, base) => this.regBump(mat, base),
      });

      this.emitProgress(
        7,
        90,
        'launch',
        'Optimizing geometry & dynamic lights',
        'Batching static meshes, THREE.LOD zones, virtual light pool & walk controls'
      );
      await yieldToBrowserPaint();
      if (this.disposed || this.contextLost) return;
      this.markDynamicObjects();
      const batchStats = optimizeStaticScene(this.scene);
      this.detailBatchRoot = batchStats.detailBatchRoot;
      // Attach Hero Fur-Shell LOD on Sari Mascot (sheds multi-shell fur past 26m) + horizon glow fade
      if (this.mascot?.group) {
        this.worldLod.registerHeroFurModel(this.mascot.group, 26, 140);
      }
      this.worldLod.attachGlowFogFade(this.optGlows);
      this.worldLod.update(this.camera, this.eco);
      // Collapse 20+ static PointLights into 6 dynamic camera-tracked GPU light slots so hero
      // landmarks (Welcome Arch + twin roosters + nearby plaza/attractions) stay richly illuminated
      this.lightPool = new DynamicPointLightPool(this.scene, 6);
      this.player = new PlayerWalkController(
        this.scene,
        this.renderer.domElement,
        (x, z, currentY) => this.walkGroundY(x, z, currentY),
        this.collisionWorld,
        {
          onHudUpdate: (hud) => this.cb.onPlayerHud?.(hud),
          onInteract: (target) => this.cb.onPlayerInteract?.(target),
          isScanGateOpen: (laneIdx) => this.ticketBooth?.isLaneOpen(laneIdx) ?? false,
          getRideCycleInfo: (rideId) => this.ridePhysics.getRideCycleInfo(rideId),
          sampleRideSeatPose: (rideId, out) => this.ridePhysics.sampleRideSeatPose(rideId, out),
          onRideQueueWave: (rideId, playerStillQueued) => {
            this.crowd.advanceRideQueueByRideId(rideId, playerStillQueued);
          },
          onRideActivityChange: (activity, rideId) => {
            this.crowd.setPlayerQueuedRide(activity === 'queued' ? rideId : null);
            if (activity === 'boarding' && rideId) {
              // Pick the physically nearest stopped seat to the loading platform so the player never clips across the ride!
              const pos = this.player?.getPosition(this._v0);
              const localSeatIdx = this.ridePhysics.selectNearestWalkSeat(
                rideId,
                pos?.x ?? 0,
                pos?.z ?? 0
              );
              const riderIdx =
                this.ridePassengers?.getRiderIdxForWalkSeat(rideId, localSeatIdx) ?? null;
              this.ridePassengers?.setWalkRider(rideId, riderIdx);
            } else if (activity === 'walking' || activity === 'queued') {
              this.ridePassengers?.setWalkRider(null, null);
            }
            if (activity === 'boarding' || activity === 'riding') {
              this.audioCelebrationPulse = Math.max(this.audioCelebrationPulse, 0.8);
            }
          },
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

      // Start in crisp High Fidelity at native display resolution (Ultra 4K remains selectable in Controls -> Display)
      // so integrated/laptop GPUs aren't silently forced into 4K supersampling (4x-9x pixel fill cost).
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
      undefined,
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
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !useLighterStartup;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Render 1024x1024 soft shadows on a calm ~10Hz schedule + immediate trigger on mood/frustum shift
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
      this.scene.environmentIntensity = 0.86;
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

  private walkGroundY(x: number, z: number, currentY = 0): number {
    const base = this.groundY(x, z);
    return sampleDiwataWalkY(x, z, sampleFeastHallWalkY(x, z, sampleSunriseHubWalkY(x, z, base), currentY));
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
    this.spokes = PARK_SPOKES.map((s) => [...s] as [number, number, number, number, number]);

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

    // Smooth per-vertex biome splat tinting blending rich 3-tone tropical grass, earthy dirt paths, weathered asphalt & hillside rock
    const norm = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const cGrassDeep = new THREE.Color(0x244c22);
    const cGrassCarabao = new THREE.Color(0x36662c);
    const cGrassSun = new THREE.Color(0x4d7a34);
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

      // Multi-scale organic sunlit meadow variation across grass zones (matched to 3D grass blade palette)
      const patch = 0.5 + 0.5 * fbm2D(vx * 0.042 + 2.1, vz * 0.042 - 1.4, 3, 0.5, 2.0);
      const micro = 0.5 + 0.5 * fbm2D(vx * 0.12 - 3.7, vz * 0.12 + 4.3, 2, 0.5, 2.0);
      if (patch < 0.5) {
        cGrassVar.copy(cGrassDeep).lerp(cGrassCarabao, patch * 2.0);
      } else {
        cGrassVar.copy(cGrassCarabao).lerp(cGrassSun, (patch - 0.5) * 2.0);
      }
      cGrassVar.multiplyScalar(0.92 + micro * 0.16);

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
        normalMap: terrainPbr.normalMap,
        normalScale: new THREE.Vector2(1.45, 1.45),
        bumpMap: terrainPbr.bumpMap,
        roughnessMap: terrainPbr.roughnessMap,
        vertexColors: true,
        color: 0xffffff,
        roughness: 0.96,
        metalness: 0.0,
      }),
      0.14
    );
    applyTerrainGrassDetailShader(terMat);
    const ter = new THREE.Mesh(geo, terMat);
    ter.receiveShadow = true;
    this.scene.add(ter);

    // Reflective Twilight Lake (Lower-Left beside Bakunawa — segmented mesh for smooth 3D wave swells)
    const lakeM = createWaterShader(false);
    this.uTimes.push(lakeM.uniforms.uTime);
    const lake = new THREE.Mesh(new THREE.PlaneGeometry(26, 26, 20, 20), lakeM);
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
        color: 0xc2af93,
        roughness: 0.86,
      }),
      0.092
    );
    const cM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: this.tex.ashlarStone(),
        bumpMap: this.tex.ashlarStoneBump(),
        color: 0x766959,
        emissive: 0x3b2c1a,
        emissiveIntensity: 0.14,
        roughness: 0.68,
      }),
      0.045
    );
    this.cobbleMat = pM;
    this.curbMat = cM;

    if (this.parkPathwaysAsset) {
      const pathClone = this.parkPathwaysAsset.clone(true);
      pathClone.position.set(0, 0, 0);
      pathClone.rotation.set(0, 0, 0);
      pathClone.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const isLight = obj.name.includes('CurbStepLights');
          obj.castShadow = false;
          obj.receiveShadow = !isLight;
        }
        obj.updateMatrix();
        obj.matrixAutoUpdate = false;
      });
      this.scene.add(pathClone);
      return;
    }

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(14.5, 14.8, 0.16, 36), pM);
    hub.position.y = 0.06;
    hub.receiveShadow = true;
    this.scene.add(hub);

    const court = new THREE.Mesh(new THREE.CylinderGeometry(9.4, 9.8, 0.14, 24), pM);
    court.position.set(0, 0.054, 44);
    court.receiveShadow = true;
    this.scene.add(court);

    const cPl = new THREE.Mesh(new THREE.CylinderGeometry(9.2, 9.5, 0.14, 26), pM);
    cPl.position.set(41, 0.054, 18);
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

    const plazaCircles: [number, number, number][] = PARK_PLAZA_CIRCLES.map(
      (c) => [...c] as [number, number, number]
    );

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
    addClippedPlazaRingCurb(41, 18, 9.05, 9.45, 0.145, 56);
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

    // 1. Tarangkahan ng San Pedro (Bottom Center — Authentic San Pedro, Laguna Art-Deco Welcome Arch!)
    const arch = new THREE.Group();
    arch.position.set(0, 0, 44);
    if (this.welcomeArchAsset) {
      const archClone = this.welcomeArchAsset.clone(true);
      archClone.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const isGlowMesh = o.name.includes('OrbGlow') || o.name.includes('HaloCove');
        o.castShadow = !isGlowMesh;
        o.receiveShadow = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!(m instanceof THREE.MeshStandardMaterial)) continue;
          if (m.name === 'Mat_Arch_RoosterMarble' && !this.archRoosterMaterials.includes(m)) {
            this.archRoosterMaterials.push(m);
          } else if (m.name === 'Mat_Arch_OrbGlow' && !this.archOrbGlowMats.includes(m)) {
            this.archOrbGlowMats.push(m);
          } else if (m.name === 'Mat_Arch_HaloCove' && !this.archCoveGlowMats.includes(m)) {
            this.archCoveGlowMats.push(m);
          } else if (m.name === 'Mat_Arch_LetterIvory' && !this.archLetterMats.includes(m)) {
            this.archLetterMats.push(m);
          }
        }
      });
      arch.add(archClone);

      // Soft Fresnel volumetric uplight beam shader grazing both monumental outward-facing roosters!
      if (!this.archUplightBeamMat) {
        const beamU = { value: 0 };
        this.uTimes.push(beamU);
        this.archUplightBeamMat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.FrontSide,
          uniforms: {
            uTime: beamU,
            uColor: { value: new THREE.Color(0xffcc78) },
            uOpacity: { value: 0.28 },
          },
          vertexShader: `
            varying vec2 vUv;
            varying vec3 vN;
            varying vec3 vV;
            void main() {
              vUv = uv;
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vN = normalize(normalMatrix * normal);
              vV = normalize(-mv.xyz);
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: `
            uniform float uTime;
            uniform vec3 uColor;
            uniform float uOpacity;
            varying vec2 vUv;
            varying vec3 vN;
            varying vec3 vV;
            void main() {
              float ndv = abs(dot(normalize(vN), normalize(vV)));
              float edge = pow(smoothstep(0.06, 0.72, ndv), 1.5);
              float fade = smoothstep(0.0, 0.14, vUv.y) * pow(1.0 - vUv.y, 1.75);
              float shimmer = 0.92 + 0.08 * sin(uTime * 1.4 + vUv.y * 6.0);
              float a = edge * fade * shimmer * uOpacity;
              if (a < 0.003) discard;
              gl_FragColor = vec4(uColor * a, a);
            }
          `,
        });
      }

      for (const s of [-1, 1]) {
        // Warm glow halos on crowning pearl-ivory finial orbs & inner-arch hanging heritage lanterns
        this.glow(arch, s * 4.94, 11.78, 0, 4.2);
        this.glow(arch, s * 3.4, 5.56, 0, 1.85, this.gGold, true);

        // Twin bronze architectural uplight fixtures mounted on the front corners of each front rooster pedestal!
        const roostX = s * 5.1;
        const roostZ = 2.85;
        const roosterAim = new THREE.Vector3(roostX, 5.15, roostZ);
        for (const fxSign of [-1, 1]) {
          const fx = roostX + fxSign * 1.12;
          const fz = 3.68;
          const spotBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.11, 10), plinthM);
          spotBase.position.set(fx, 2.78, fz);
          arch.add(spotBase);

          const spotPivot = new THREE.Group();
          spotPivot.position.set(fx, 2.86, fz);
          const dirToRooster = roosterAim.clone().sub(spotPivot.position).normalize();
          spotPivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirToRooster);

          const spotHood = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.08, 0.22, 10), gdM);
          spotHood.position.y = 0.08;
          spotPivot.add(spotHood);

          const spotLens = new THREE.Mesh(new THREE.CircleGeometry(0.09, 10), obM);
          spotLens.position.y = 0.195;
          spotLens.rotation.x = -Math.PI / 2;
          spotPivot.add(spotLens);

          const coneGeo = new THREE.CylinderGeometry(1.1, 0.1, 3.4, 12, 1, true);
          coneGeo.translate(0, 1.7 + 0.19, 0);
          const coneMesh = new THREE.Mesh(coneGeo, this.archUplightBeamMat);
          coneMesh.renderOrder = 3;
          markDynamicSubtree(coneMesh);
          spotPivot.add(coneMesh);

          arch.add(spotPivot);
          this.glow(arch, fx, 2.98, fz, 0.88, this.gGold, true);
        }

        // Dedicated warm uplight illuminating both front-mounted faceted spread-wing roosters!
        const roosterKeyLight = new THREE.PointLight(0xffd28a, this.archRoosterBaseIntensity, 20, 1.08);
        roosterKeyLight.position.set(roostX, 4.45, 5.15);
        arch.add(roosterKeyLight);
        this.archRoosterLights.push(roosterKeyLight);
      }

      // Dedicated Front & Rear Marquee Grazing Lights illuminating 3D "WELCOME / SAN PEDRO" & "TANDANG MYTHOS" + Keys!
      for (const mz of [3.2, -3.2]) {
        const mLight = new THREE.PointLight(0xffcf82, 10.5, 19, 1.3);
        mLight.position.set(0, 9.2, mz);
        arch.add(mLight);
        this.archMarqueeLights.push(mLight);
      }

      // Warm golden gateway vault light illuminating Main Entrance Avenue beneath the arch
      const al = new THREE.PointLight(0xffb958, 12.0, 22, 1.35);
      al.position.set(0, 6.4, 0.0);
      arch.add(al);
      this.archGatewayLight = al;
      this.scene.add(arch);
    } else {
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
      b1.receiveShadow = true;
      arch.add(b1);

      const baseCollar = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.2, 2.15), gdM);
      baseCollar.position.set(px, 1.06, 0);
      arch.add(baseCollar);

      const sh = new THREE.Mesh(new THREE.BoxGeometry(1.75, 9.2, 1.75), stM);
      sh.position.set(px, 5.55, 0);
      sh.castShadow = true;
      sh.receiveShadow = true;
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
      this.glow(arch, px, 11.2, 0, 4.4);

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
      this.glow(arch, px - s * 1.46, 5.53, 0, 1.9, this.gGold, true);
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
      ped.receiveShadow = true;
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

      // Carved dark-stone pedestal plinth cap inlaid with a sleek recessed golden LED cove strip
      // (replaces the flat yellow emissive slab with a realistic monument plinth & working uplight ring)
      const capPlinth = new THREE.Mesh(new THREE.BoxGeometry(3.72, 0.16, 3.22), plinthM);
      capPlinth.position.set(s * 7.5, 2.38, pedZ);
      capPlinth.receiveShadow = true;
      arch.add(capPlinth);

      const coveTrim = new THREE.Mesh(new THREE.BoxGeometry(3.78, 0.045, 3.28), obM);
      coveTrim.position.set(s * 7.5, 2.31, pedZ);
      arch.add(coveTrim);

      const r = this.archRoosterAsset
        ? instantiateArchRoosterFromModel(this.archRoosterAsset, 1.36)
        : makeRooster(1.36, false);
      r.position.set(s * 7.5, 2.46, pedZ);
      r.rotation.y = s === -1 ? Math.PI : 0;
      r.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (
              m instanceof THREE.MeshStandardMaterial &&
              m.userData.archRoosterBounceMat &&
              !this.archRoosterMaterials.includes(m)
            ) {
              this.archRoosterMaterials.push(m);
            }
          }
        }
      });
      arch.add(r);

      // Twin architectural bronze/gold uplight fixtures mounted on the front corners of each pedestal,
      // complete with glowing lens flares & Fresnel-softened volumetric uplight beams grazing each rooster!
      if (!this.archUplightBeamMat) {
        const beamU = { value: 0 };
        this.uTimes.push(beamU);
        this.archUplightBeamMat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.FrontSide,
          uniforms: {
            uTime: beamU,
            uColor: { value: new THREE.Color(0xffcc78) },
            uOpacity: { value: 0.28 },
          },
          vertexShader: `
            varying vec2 vUv;
            varying vec3 vN;
            varying vec3 vV;
            void main() {
              vUv = uv;
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vN = normalize(normalMatrix * normal);
              vV = normalize(-mv.xyz);
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: `
            uniform float uTime;
            uniform vec3 uColor;
            uniform float uOpacity;
            varying vec2 vUv;
            varying vec3 vN;
            varying vec3 vV;
            void main() {
              float ndv = abs(dot(normalize(vN), normalize(vV)));
              float edge = pow(smoothstep(0.06, 0.72, ndv), 1.5);
              float fade = smoothstep(0.0, 0.14, vUv.y) * pow(1.0 - vUv.y, 1.75);
              float shimmer = 0.92 + 0.08 * sin(uTime * 1.4 + vUv.y * 6.0);
              float a = edge * fade * shimmer * uOpacity;
              if (a < 0.003) discard;
              gl_FragColor = vec4(uColor * a, a);
            }
          `,
        });
      }

      const roosterAim = new THREE.Vector3(s * 7.5, 4.75, pedZ);
      for (const fxSign of [-1, 1]) {
        const fx = s * 7.5 + fxSign * 1.38;
        const fz = pedZ + 1.24;
        const spotBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.11, 10), plinthM);
        spotBase.position.set(fx, 2.51, fz);
        arch.add(spotBase);

        const spotPivot = new THREE.Group();
        spotPivot.position.set(fx, 2.60, fz);
        const dirToRooster = roosterAim.clone().sub(spotPivot.position).normalize();
        spotPivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirToRooster);

        const spotHood = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.08, 0.22, 10), gdM);
        spotHood.position.y = 0.08;
        spotPivot.add(spotHood);

        const spotLens = new THREE.Mesh(new THREE.CircleGeometry(0.09, 10), obM);
        spotLens.position.y = 0.195;
        spotLens.rotation.x = -Math.PI / 2;
        spotPivot.add(spotLens);

        // Soft volumetric uplight cone shooting visibly from the fixture lens across the rooster!
        const coneGeo = new THREE.CylinderGeometry(1.15, 0.10, 3.6, 12, 1, true);
        coneGeo.translate(0, 1.8 + 0.19, 0);
        const coneMesh = new THREE.Mesh(coneGeo, this.archUplightBeamMat);
        coneMesh.renderOrder = 3;
        markDynamicSubtree(coneMesh);
        spotPivot.add(coneMesh);

        arch.add(spotPivot);
        this.glow(arch, fx, 2.74, fz, 0.95, this.gGold, true);
      }

      // Dedicated warm uplight positioned along the fixture beam axis illuminating belly, wings, comb & beak
      const roosterKeyLight = new THREE.PointLight(0xffd28a, this.archRoosterBaseIntensity, 20, 1.05);
      roosterKeyLight.position.set(s * 7.85, 4.15, pedZ + 2.15);
      arch.add(roosterKeyLight);
      this.archRoosterLights.push(roosterKeyLight);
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
    br.receiveShadow = true;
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
      emissive: 0xfff0d4,
      emissiveIntensity: 0.34,
      roughness: 0.48,
    });
    for (const z of [0.83, -0.83]) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 2.1), aMat);
      pl.position.set(0, 8.45, z);
      if (z < 0) pl.rotation.y = Math.PI;
      arch.add(pl);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.11, 0.12), gdM);
      topBar.position.set(0, 9.54, z * 0.98);
      arch.add(topBar);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.11, 0.12), gdM);
      botBar.position.set(0, 7.36, z * 0.98);
      arch.add(botBar);
    }

    // Warm golden gateway vault light (natural decay = 1.35 prevents washing out front arch stone & banner!)
    const al = new THREE.PointLight(0xffb958, 12.0, 22, 1.35);
    al.position.set(0, 6.6, 0.8);
    arch.add(al);
    this.archGatewayLight = al;
    this.scene.add(arch);
    }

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
        hasBlenderPathways: Boolean(this.parkPathwaysAsset),
        gGold: this.gGold,
        gEmer: this.gEmer,
        addRoofFinial,
        addGlow: (p, x, y, z, s, m, opt) => this.glow(p, x, y, z, s, m, opt),
      },
      this.collisionWorld
    );
    // TicketBoothBuilder already marks only its animated cashiers, turnstile rotors, lamps & hitbox dynamic
    this.scene.add(this.ticketBooth.group);

    // 2. Dap-ay Feast Hall (Authentic 2-Story Bahay-na-Bato Dining Hall + Walkable Shaded Veranda
    //    + 11 Crafted Teak Tables, Vented Canvas Umbrellas & Overhead Bistro String Lights)
    this.feastHall = buildFeastHallAndFoodCourt({
      tables: DAP_AY_TABLES,
      maxAniso: this.maxAniso,
      addDetail: (parent, obj) => this.addDetail(parent, obj),
      registerBumpMat: (mat, scale) => this.regBump(mat, scale),
      windUniforms: this.windWeather.uniforms,
      blenderAssets: this.feastHallAssets,
    });
    this.scene.add(this.feastHall.group);

    // 2B. Sculpted Filipino Feast Spreads (Integrated Veranda Artisan Stalls + 11 Courtyard Tables + Steam & Embers)
    this.feastHallFood = buildFeastHallFood({
      scene: this.scene,
      tables: DAP_AY_TABLES,
      collisionWorld: this.collisionWorld,
      addGlow: (p, x, y, z, s, m, o) => this.glow(p, x, y, z, s, m, o),
      gFire: this.gFire,
      gGold: this.gGold,
      timberMat: timberM,
      goldMat: gdM,
      maxAniso: this.renderer.capabilities.getMaxAnisotropy(),
    });

    // 2C. Official Park Mascot ("Sari" the Cute Young Sarimanok — Welcome Arch Court NE Meet & Greet)
    this.mascot = buildSarimanokMascot({
      maxAniso: this.maxAniso,
      glowGoldMat: this.gGold,
      modelAsset: this.sariMascotAsset,
    });
    this.scene.add(this.mascot.group);

    // 3. Sunrise Hub Pavilion — Clean, Walkable Open-Air Filipino Heritage Neoclassical Rotunda
    //    (Inlaid compass floor, 12 fluted entasis columns, recessed uplighting, coffered Narra ceiling,
    //     capiz chandelier, standing-seam classical dome & sculpted bronze-gold 9-ray cupola sun crest)
    this.sunriseHub = buildSunriseHubPavilion({
      maxAniso: this.maxAniso,
      stuccoTex,
      stuccoBump,
      capizWinMat,
      glowGoldMat: this.gGold,
      addDetail: (parent, obj) => this.addDetail(parent, obj),
      addOptionalGlow: (parent, x, y, z, scale, mat, optional) =>
        this.glow(parent, x, y, z, scale, mat, optional),
      registerBumpMat: (mat, scale) => this.regBump(mat, scale),
      blenderAsset: this.sunriseHubAsset,
    });
    this.sunriseSolarRing = this.sunriseHub.sunriseSolarRing;
    this.scene.add(this.sunriseHub.group);

    // Helper: creates a 4-sided hipped roof geometry whose base is an exact 1x1 axis-aligned square
    // (pre-rotated by PI/4 BEFORE scaling so non-uniform X/Z scales never twist roofs diagonally!)
    const makeHipRoofGeo = (height: number) => {
      const geo = new THREE.ConeGeometry(Math.SQRT1_2, height, 4);
      geo.rotateY(Math.PI / 4);
      return geo;
    };

    // 4. Tindahan ng Agimat, Klinika ng Babaylan, 3 Restrooms & South Exit Gate (Bahay-na-Bato Pavilions)
    const mkShop = (
      x: number,
      z: number,
      ry: number,
      label: string,
      badge: 'cross' | 'wc' | null,
      w = 6.2,
      d = 4.4
    ) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = ry;

      const bldModel =
        badge === 'wc'
          ? this.parkVillageAssets?.restroomPavilion
          : badge === 'cross'
            ? this.parkVillageAssets?.klinikaHub
            : this.parkVillageAssets?.tindahanAgimat;

      if (bldModel) {
        const clone = bldModel.clone(true);
        clone.position.set(0, 0, 0);
        clone.rotation.set(0, 0, 0);
        clone.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            const isGlow =
              obj.name.includes('CapizGlow') ||
              obj.name.includes('ShowcaseGlow') ||
              obj.name.includes('CrossEmerald');
            obj.castShadow = !isGlow;
            obj.receiveShadow = !isGlow;
          }
          obj.updateMatrix();
          obj.matrixAutoUpdate = false;
        });
        g.add(clone);

        // Keep crisp illuminated Filipino heritage fascia signboard mounted cleanly on the eaves!
        const signFaceW = Math.min(w * 0.78, 4.1);
        const signFaceH = 0.52;
        const signY = badge === null ? 2.84 : badge === 'cross' ? 3.52 : 3.24;
        const signZ = d * 0.5 + (badge === null ? 0.62 : badge === 'cross' ? 0.56 : 0.44);
        const signBack = new THREE.Mesh(
          new THREE.BoxGeometry(signFaceW + 0.16, signFaceH + 0.08, 0.1),
          timberM
        );
        signBack.position.set(0, signY, signZ);
        g.add(signBack);
        const t = this.tex.sign(
          label,
          badge === 'wc' ? '#1B4332' : badge === 'cross' ? '#164A3E' : '#6B1426',
          '#FFD275',
          badge,
          signFaceW / signFaceH
        );
        const s = new THREE.Mesh(
          new THREE.PlaneGeometry(signFaceW, signFaceH),
          new THREE.MeshStandardMaterial({
            map: t,
            emissiveMap: t,
            emissive: 0xffffff,
            emissiveIntensity: 0.72,
            roughness: 0.45,
          })
        );
        s.position.set(0, signY, signZ + 0.06);
        g.add(s);

        this.glow(g, 0, 2.2, d * 0.5 + 1.0, badge === 'wc' ? 3.2 : 5.8, this.gGold, badge === 'wc');
        this.scene.add(g);
        return;
      }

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
      const r = new THREE.Mesh(makeHipRoofGeo(roofH), rfM);
      r.scale.set(w + 1.24, 1, d + 1.24);
      r.position.y = 3.72 + roofH * 0.5;
      r.castShadow = true;
      r.receiveShadow = true;
      g.add(r);
      const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.44), gdM);
      ridgeCap.position.y = 3.7 + roofH;
      g.add(ridgeCap);
      addRoofFinial(g, 0, 3.72 + roofH - 0.02, 0, isCompact ? 0.72 : 0.92);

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

      // Signboard mounted cleanly below the front eaves soffit on twin timber hanger brackets (zero roof clipping)
      const signFaceW = Math.min(w * 0.82, 4.4);
      const signFaceH = 0.56;
      const signBack = new THREE.Mesh(new THREE.BoxGeometry(signFaceW + 0.18, signFaceH + 0.08, 0.1), timberM);
      signBack.position.set(0, 3.26, d * 0.5 + 0.56);
      g.add(signBack);
      for (const sx of [-signFaceW * 0.36, signFaceW * 0.36]) {
        const sHanger = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.14), timberM);
        sHanger.position.set(sx, 3.56, d * 0.5 + 0.52);
        g.add(sHanger);
      }
      const t = this.tex.sign(
        label,
        badge === 'wc' ? '#1B4332' : '#6B1426',
        '#FFD275',
        badge,
        signFaceW / signFaceH
      );
      const s = new THREE.Mesh(
        new THREE.PlaneGeometry(signFaceW, signFaceH),
        new THREE.MeshStandardMaterial({
          map: t,
          emissiveMap: t,
          emissive: 0xffffff,
          emissiveIntensity: 0.68,
          roughness: 0.45,
        })
      );
      s.position.set(0, 3.26, d * 0.5 + 0.62);
      g.add(s);

      this.glow(g, 0, 2.2, d * 0.5 + 1.0, badge === 'wc' ? 3.2 : 5.8, this.gGold, badge === 'wc');
      this.scene.add(g);
    };

    // Seated snugly onto their smooth-union piedra china stone aprons facing their circular forecourts cleanly
    mkShop(-27.4, 33.4, 1.07, 'TINDAHAN NG AGIMAT', null, 6.6, 4.6);
    mkShop(27.4, 33.4, -1.07, 'KLINIKA & INFO HUB', 'cross', 5.8, 4.4);
    (
      [
        [17.2, 3.4, -1.77], // Central Plaza WC facing west-southwest onto Central Plaza spur
        [-18.2, 2.2, Math.PI], // Left Wing WC facing north onto Bakunawa spoke spur
        [51.6, 24.5, -2.12], // Right Wing WC facing northwest onto expanded Carousel Plaza spur
      ] as [number, number, number][]
    ).forEach(([x, z, ry]) => mkShop(x, z, ry, 'RESTROOMS', 'wc', 3.6, 2.8));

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
    const exCanopy = new THREE.Mesh(makeHipRoofGeo(0.72), rfM);
    exCanopy.scale.set(5.55, 1, 1.24);
    exCanopy.position.y = 4.45 + 0.36;
    ex.add(exCanopy);
    addRoofFinial(ex, 0, 5.15, 0, 0.68);

    const exT = this.tex.sign('SOUTH EXIT GATE', '#2D0711', '#FFD275', null, 4.0 / 0.72);
    const exSignMat = new THREE.MeshStandardMaterial({
      map: exT,
      emissiveMap: exT,
      emissive: 0xffffff,
      emissiveIntensity: 0.7,
      roughness: 0.44,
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
      const tx = this.tex.sign(label, bg, fg, null, w / h);
      return new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshStandardMaterial({
          map: tx,
          emissiveMap: tx,
          emissive: 0xffffff,
          emissiveIntensity: 0.72,
          roughness: 0.44,
        })
      );
    };

    // 5A. Bakunawa Coaster Boarding Station Pavilion (Expanded West Spoke Terminus)
    const bakSt = new THREE.Group();
    bakSt.position.set(-37.9, 0, -3.15);
    bakSt.rotation.y = 1.573;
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
      const orbArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.38), gdM);
      orbArm.position.set(sx, 3.52, 2.52);
      bakSt.add(orbArm);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), obM);
      orb.position.set(sx, 3.52, 2.72);
      bakSt.add(orb);
      this.glow(bakSt, sx, 3.52, 2.72, 3.2, this.gFire, true);
    }
    addArchBrackets(bakSt, 2.3, 3.52, 2.35);
    const bakBeam = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.74, 0.58), marM);
    bakBeam.position.set(0, 3.85, 2.35);
    bakSt.add(bakBeam);
    const bakSign = mkSignPlate('BAKUNAWA STATION', '#450914', '#FFD275', 4.3, 0.62);
    bakSign.position.set(0, 3.78, 2.66);
    bakSt.add(bakSign);
    addEavesBrackets(bakSt, 4.9, 4.9, 4.02, 4, 4);
    const bakFascia = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.14, 6.2), gdM);
    bakFascia.position.set(0, 4.18, 0.08);
    bakSt.add(bakFascia);
    const bakRoof = new THREE.Mesh(makeHipRoofGeo(2.15), rfM);
    bakRoof.scale.set(6.58, 1, 6.48);
    bakRoof.position.set(0, 4.25 + 1.075, 0.08);
    bakRoof.castShadow = true;
    bakSt.add(bakRoof);
    addRoofFinial(bakSt, 0, 6.38, 0.08, 0.92);
    // Open walk-through Heritage Entry Pavilion threshold leading cleanly west onto the Boarding Corridor
    addArchBrackets(bakSt, 2.3, 3.52, -2.2);
    const bakWestBeam = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.52, 0.44), marM);
    bakWestBeam.position.set(0, 3.85, -2.2);
    bakSt.add(bakWestBeam);
    const bakWalkDeck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 5.2), deckM);
    bakWalkDeck.position.set(0, 0.28, -0.05);
    bakWalkDeck.receiveShadow = true;
    bakSt.add(bakWalkDeck);
    for (const sx of [-1.62, 1.62]) {
      const guideRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 4.5), gdM);
      guideRail.position.set(sx, 1.04, -0.05);
      bakSt.add(guideRail);
      for (const gz of [-2.0, -0.7, 0.6, 1.9]) {
        const gPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 0.08), timberM);
        gPost.position.set(sx, 0.66, gz);
        bakSt.add(gPost);
      }
    }
    addStationTrussAndStanchions(bakSt, 2.3, 3.68, 2.35, true);
    this.glow(bakSt, 0, 2.8, 1.8, 6.2, this.gFire);
    this.scene.add(bakSt);

    // 5A-2. Tilaok Laban sa Bakunawa Welcoming Entry Arch (West Spoke u=0.55, BEFORE queue stanchions!)
    const bakEntryArch = new THREE.Group();
    const bakAx = -25.54;
    const bakAz = -3.18;
    const bakAry = Math.atan2(21.7, -0.04); // Local +Z faces +X toward approaching Central Plaza guests
    bakEntryArch.position.set(bakAx, 0, bakAz);
    bakEntryArch.rotation.y = bakAry;
    const bakACos = Math.cos(bakAry);
    const bakASin = Math.sin(bakAry);
    for (const sx of [-2.22, 2.22]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.44, 0.92), plinthM);
      foot.position.set(sx, 0.22, 0);
      bakEntryArch.add(foot);
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.6, 3.85, 0.6), marM);
      pil.position.set(sx, 2.15, 0);
      pil.castShadow = true;
      bakEntryArch.add(pil);
      const inlay = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.25, 0.66), gdM);
      inlay.position.set(sx, 2.15, 0);
      bakEntryArch.add(inlay);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.22, 0.76), gdM);
      band.position.set(sx, 4.08, 0);
      bakEntryArch.add(band);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), obM);
      orb.position.set(sx, 4.56, 0);
      bakEntryArch.add(orb);
      this.glow(bakEntryArch, sx, 4.56, 0, 3.0, this.gFire, true);
      this.collisionWorld.addCylinder(bakAx + sx * bakACos, bakAz - sx * bakASin, 0.46, 0, 4.6, true);
    }
    addArchBrackets(bakEntryArch, 2.22, 3.68, 0);
    const bakArchBeam = new THREE.Mesh(new THREE.BoxGeometry(5.25, 0.76, 0.62), marM);
    bakArchBeam.position.set(0, 4.05, 0);
    bakEntryArch.add(bakArchBeam);
    const bakArchCrown = new THREE.Mesh(new THREE.BoxGeometry(5.48, 0.14, 0.74), gdM);
    bakArchCrown.position.set(0, 4.48, 0);
    bakEntryArch.add(bakArchCrown);
    // Sculpted gilded crescent dragon-crest finials crowning the Bakunawa gateway
    const bakCrest = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.085, 7, 14, Math.PI), gdM);
    bakCrest.position.set(0, 4.56, 0);
    bakEntryArch.add(bakCrest);
    const bakSignFront = mkSignPlate('TILAOK LABAN SA BAKUNAWA', '#3A0810', '#FFD275', 4.45, 0.6);
    bakSignFront.position.set(0, 4.05, 0.33);
    bakEntryArch.add(bakSignFront);
    const bakSignBack = mkSignPlate('TILAOK LABAN SA BAKUNAWA', '#3A0810', '#FFD275', 4.45, 0.6);
    bakSignBack.position.set(0, 4.05, -0.33);
    bakSignBack.rotation.y = Math.PI;
    bakEntryArch.add(bakSignBack);
    this.glow(bakEntryArch, 0, 4.68, 0.25, 4.0, this.gFire, true);
    this.scene.add(bakEntryArch);

    // 5B. Lipad ng Sarimanok Illuminated Maranao Welcoming Arch (updated NW Spoke u=0.45, BEFORE queue!)
    const sarSt = new THREE.Group();
    const sarAx = -19.34;
    const sarAz = -15.64;
    const sarRy = Math.atan2(21.2, 11.2);
    sarSt.position.set(sarAx, 0, sarAz);
    sarSt.rotation.y = sarRy;
    const sarCos = Math.cos(sarRy);
    const sarSin = Math.sin(sarRy);
    for (const sx of [-2.18, 2.18]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.42, 0.86), plinthM);
      foot.position.set(sx, 0.21, 0);
      sarSt.add(foot);
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.56, 3.65, 0.56), marM);
      pil.position.set(sx, 2.05, 0);
      pil.castShadow = true;
      sarSt.add(pil);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.2, 0.72), gdM);
      band.position.set(sx, 3.88, 0);
      sarSt.add(band);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), cyanOrbM);
      orb.position.set(sx, 4.32, 0);
      sarSt.add(orb);
      this.glow(sarSt, sx, 4.32, 0, 2.6, this.gCyan, true);
      const wx = sarAx + sx * sarCos;
      const wz = sarAz - sx * sarSin;
      this.collisionWorld.addCylinder(wx, wz, 0.42, 0, 4.4, true);
    }
    addArchBrackets(sarSt, 2.18, 3.55, 0);
    const sarBeam = new THREE.Mesh(new THREE.BoxGeometry(5.15, 0.72, 0.56), marM);
    sarBeam.position.set(0, 3.92, 0);
    sarSt.add(sarBeam);
    const sarCrown = new THREE.Mesh(new THREE.BoxGeometry(5.38, 0.14, 0.68), gdM);
    sarCrown.position.set(0, 4.34, 0);
    sarSt.add(sarCrown);
    const sarSign = mkSignPlate('LIPAD NG SARIMANOK', '#2D0711', '#FFD275', 4.35, 0.58);
    sarSign.position.set(0, 3.9, 0.3);
    sarSt.add(sarSign);
    const sarSignBack = mkSignPlate('LIPAD NG SARIMANOK', '#2D0711', '#FFD275', 4.35, 0.58);
    sarSignBack.position.set(0, 3.9, -0.3);
    sarSignBack.rotation.y = Math.PI;
    sarSt.add(sarSignBack);
    this.glow(sarSt, 0, 3.5, 0.2, 3.4, this.gGold, true);
    this.scene.add(sarSt);

    // 5C. Tore ng Gintong Susi Illuminated Welcoming Arch (NE Drop Tower Spoke u=0.55, BEFORE queue!)
    const twArch = new THREE.Group();
    const twAx = 14.06;
    const twAz = -24.21;
    const twRy = Math.atan2(-13.2, 21.1);
    twArch.position.set(twAx, 0, twAz);
    twArch.rotation.y = twRy;
    const twCos = Math.cos(twRy);
    const twSin = Math.sin(twRy);
    for (const sx of [-2.22, 2.22]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.44, 0.92), plinthM);
      foot.position.set(sx, 0.22, 0);
      twArch.add(foot);
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.62, 3.85, 0.62), marM);
      pil.position.set(sx, 2.15, 0);
      pil.castShadow = true;
      twArch.add(pil);
      const inlay = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.2, 0.68), gdM);
      inlay.position.set(sx, 2.15, 0);
      twArch.add(inlay);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.22, 0.78), gdM);
      band.position.set(sx, 4.08, 0);
      twArch.add(band);
      const orbBase = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.1, 8), gdM);
      orbBase.position.set(sx, 4.59, 0);
      twArch.add(orbBase);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), obM);
      orb.position.set(sx, 4.82, 0);
      twArch.add(orb);
      this.glow(twArch, sx, 4.82, 0, 3.2, this.gGold, true);
      this.collisionWorld.addCylinder(twAx + sx * twCos, twAz - sx * twSin, 0.46, 0, 4.6, true);
    }
    addArchBrackets(twArch, 2.22, 3.68, 0);
    const twBeam = new THREE.Mesh(new THREE.BoxGeometry(5.28, 0.78, 0.66), marM);
    twBeam.position.set(0, 4.05, 0);
    twArch.add(twBeam);
    const twCrown = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.15, 0.78), gdM);
    twCrown.position.set(0, 4.48, 0);
    twArch.add(twCrown);
    const twSign = mkSignPlate('TORE NG GINTONG SUSI', '#2D0711', '#FFD275', 4.35, 0.62);
    twSign.position.set(0, 4.05, 0.35);
    twArch.add(twSign);
    const twSignBack = mkSignPlate('TORE NG GINTONG SUSI', '#2D0711', '#FFD275', 4.35, 0.62);
    twSignBack.position.set(0, 4.05, -0.35);
    twSignBack.rotation.y = Math.PI;
    twArch.add(twSignBack);
    // Miniature Golden Key Crest grounded with brass brackets atop the Drop Tower welcoming arch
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
    for (const bx of [-0.55, 0.42]) {
      const miniPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.42, 6), gdM);
      miniPost.position.set(bx, 4.7, 0);
      twArch.add(miniPost);
    }
    this.glow(twArch, 0, 4.78, 0.25, 4.6, this.gGold);
    this.scene.add(twArch);

    // 5D. Agos ng Diwata Dual-Bay Riverside Boarding & Offloading Wharf (Aligned dead-parallel to river tangent at u = 0.20!)
    const diwDock = new THREE.Group();
    diwDock.position.set(26.35, 0, -16.85);
    diwDock.rotation.y = -1.481; // Waterfront (-Z) perpendicular to river bank (28.79, -17.07), stairs (+Z) meet NE Spoke!
    const diwCos = Math.cos(-1.481);
    const diwSin = Math.sin(-1.481);
    for (const sx of [-3.85, 3.85]) {
      this.collisionWorld.addCylinder(26.35 + sx * diwCos, -16.85 - sx * diwSin, 0.42, 0, 4.6, true);
    }
    if (this.diwataAssets?.dock) {
      const dockClone = this.diwataAssets.dock.clone(true);
      dockClone.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
          if (o.material instanceof THREE.MeshStandardMaterial && o.material.name === 'Mat_Dock_SignalLight') {
            const sigClone = o.material.clone();
            o.material = sigClone;
            this.diwataSignalMat = sigClone;
          }
        }
      });
      this.diwataStopperArm = dockClone.getObjectByName('Dock_StopperArm') ?? null;
      this.diwataGateL = dockClone.getObjectByName('Dock_BoardingGate_L') ?? null;
      this.diwataGateR = dockClone.getObjectByName('Dock_BoardingGate_R') ?? null;
      if (this.diwataStopperArm) markDynamicSubtree(this.diwataStopperArm);
      if (this.diwataGateL) markDynamicSubtree(this.diwataGateL);
      if (this.diwataGateR) markDynamicSubtree(this.diwataGateR);
      diwDock.add(dockClone);

      // Clear riverside wharf overhead signage + dedicated BOARDING (Left) & EXIT (Right) lane plaques!
      const diwSign = mkSignPlate('DIWATA RAPIDS · BOARDING & EXIT WHARF', '#0D3540', '#C2FCFF', 5.2, 0.42);
      diwSign.position.set(0, 4.52, -0.18);
      diwDock.add(diwSign);
      const boardLaneSign = mkSignPlate('BOARDING ↑', '#0F4D3F', '#C8FFE8', 1.65, 0.30);
      boardLaneSign.position.set(-1.58, 3.42, -0.22);
      diwDock.add(boardLaneSign);
      const exitLaneSign = mkSignPlate('EXIT ↓', '#5E1A22', '#FFE4B8', 1.55, 0.30);
      exitLaneSign.position.set(0.68, 3.42, -0.22);
      diwDock.add(exitLaneSign);

      for (const sx of [-3.85, -1.95, 1.95, 3.85]) {
        this.glow(diwDock, sx, 4.06, -0.18, 2.8, this.gGold, true);
        this.glow(diwDock, sx, 4.06, -2.28, 2.8, this.gGold, true);
      }
      this.glow(diwDock, 0, 2.95, -2.05, 5.2, this.gCyan, true);

      // Dedicated Welcoming Pathway Entry Portal centered dead-perpendicular over the realigned Diwata Spoke (12.6,-6.4)->(23.3,-16.2)!
      if (this.diwataAssets.entryPortal) {
        const entryGrp = new THREE.Group();
        entryGrp.position.set(17.95, 0, -11.3);
        const spokeYaw = Math.atan2(10.7, -9.8) + Math.PI;
        entryGrp.rotation.y = spokeYaw;
        const pClone = this.diwataAssets.entryPortal.clone(true);
        pClone.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        entryGrp.add(pClone);
        const welcomeSign = mkSignPlate('AGOS NG DIWATA AT SAMPAGUITA', '#0C323B', '#E2FFFF', 4.35, 0.56);
        welcomeSign.position.set(0, 4.55, 0.16);
        entryGrp.add(welcomeSign);
        const welcomeSignBack = mkSignPlate('AGOS NG DIWATA AT SAMPAGUITA', '#0C323B', '#E2FFFF', 4.35, 0.56);
        welcomeSignBack.position.set(0, 4.55, -0.16);
        welcomeSignBack.rotation.y = Math.PI;
        entryGrp.add(welcomeSignBack);
        this.glow(entryGrp, 0, 5.55, 0, 3.8, this.gWht, true);
        const dpCos = Math.cos(spokeYaw);
        const dpSin = Math.sin(spokeYaw);
        for (const sx of [-2.22, 2.22]) {
          this.collisionWorld.addCylinder(17.95 + sx * dpCos, -11.3 - sx * dpSin, 0.42, 0, 4.6, true);
        }
        for (const sx of [-1.69, 1.69]) {
          this.glow(entryGrp, sx, 3.44, 0, 3.2, this.gWht, true);
        }
        this.scene.add(entryGrp);
      }
    } else {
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
        const orbArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.38), gdM);
        orbArm.position.set(sx, 3.55, 0.19);
        diwDock.add(orbArm);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.21, 8, 6), cyanOrbM);
        orb.position.set(sx, 3.55, 0.38);
        diwDock.add(orb);
        this.glow(diwDock, sx, 3.55, 0.38, 3.6, this.gCyan, true);
      }
      addArchBrackets(diwDock, 1.9, 3.5, 0);
      const diwBeam = new THREE.Mesh(new THREE.BoxGeometry(4.55, 0.72, 0.54), marM);
      diwBeam.position.set(0, 3.85, 0);
      diwDock.add(diwBeam);
      const diwCanopy = new THREE.Mesh(makeHipRoofGeo(0.68), rfM);
      diwCanopy.scale.set(4.85, 1, 0.98);
      diwCanopy.position.set(0, 4.21 + 0.34, 0);
      diwDock.add(diwCanopy);
      addRoofFinial(diwDock, 0, 4.88, 0, 0.65);
      const diwSign = mkSignPlate('DIWATA RAPIDS', '#0D3540', '#C2FCFF', 3.7, 0.62);
      diwSign.position.set(0, 3.85, 0.29);
      diwDock.add(diwSign);
      const gangwaySlope = Math.atan2(1.68, 1.62);
      const gangway = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.22, 2.34), deckM);
      gangway.position.set(0, 0.9, -0.49);
      gangway.rotation.x = gangwaySlope;
      diwDock.add(gangway);
      const dockPlat = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.26, 1.16), deckM);
      dockPlat.position.set(0, 1.72, -1.86);
      diwDock.add(dockPlat);
      const dockFender = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 4.35, 8), gdM);
      dockFender.rotation.z = Math.PI / 2;
      dockFender.position.set(0, 1.66, -2.44);
      diwDock.add(dockFender);
      const dockPergolaBeam = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 0.18), timberM);
      dockPergolaBeam.position.set(0, 3.85, -2.28);
      diwDock.add(dockPergolaBeam);
      for (let r = -2; r <= 2; r++) {
        const rafter = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 2.45, 6), timberM);
        rafter.rotation.x = Math.PI / 2;
        rafter.position.set(r * 0.95, 3.92, -1.16);
        diwDock.add(rafter);
      }
      const buoyPeg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.08), timberM);
      buoyPeg.position.set(2.09, 2.48, -2.28);
      diwDock.add(buoyPeg);
      const buoyGrp = new THREE.Group();
      buoyGrp.position.set(2.18, 2.48, -2.28);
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
        const dPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.25, 7), timberM);
        dPost.position.set(sx, 2.82, -2.28);
        diwDock.add(dPost);
        const dLanternRod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 6), gdM);
        dLanternRod.position.set(sx * 0.92, 3.76, -2.28);
        diwDock.add(dLanternRod);
        const dLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.34, 7), obM);
        dLantern.position.set(sx * 0.92, 3.55, -2.28);
        diwDock.add(dLantern);
        this.glow(diwDock, sx * 0.92, 3.55, -2.28, 2.8, this.gGold, true);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 2.34), gdM);
        rail.position.set(sx * 0.8, 1.78, -0.49);
        rail.rotation.x = gangwaySlope;
        diwDock.add(rail);
        for (const u of [0.12, 0.5, 0.88]) {
          const gz = 0.32 - 1.62 * u;
          const gy = 0.06 + 1.68 * u;
          const rPost = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.88, 0.09), timberM);
          rPost.position.set(sx * 0.8, gy + 0.44, gz);
          diwDock.add(rPost);
        }
      }
      addStationTrussAndStanchions(diwDock, 1.9, 3.65, 0, false);
      this.glow(diwDock, 0, 2.55, -1.95, 4.8, this.gCyan);
    }
    this.scene.add(diwDock);

    // 5E. Karwahe ng Kambal na Tandang (Grand Carousel) Welcoming Arch (East Spoke u=0.60, BEFORE queue!)
    const carArch = new THREE.Group();
    const carAx = 25.56;
    const carAz = 10.48;
    const carRy = Math.atan2(-22.6, -8.8);
    carArch.position.set(carAx, 0, carAz);
    carArch.rotation.y = carRy;
    const carCos = Math.cos(carRy);
    const carSin = Math.sin(carRy);
    const carBurgundyMat = new THREE.MeshStandardMaterial({
      color: 0x4d0e1d,
      roughness: 0.44,
      metalness: 0.14,
    });
    const carIvoryMat = new THREE.MeshStandardMaterial({
      color: 0xe6dcc8,
      roughness: 0.56,
      metalness: 0.06,
    });
    for (const sx of [-2.52, 2.52]) {
      const cFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.42, 8), plinthM);
      cFoot.position.set(sx, 0.21, 0);
      carArch.add(cFoot);
      const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 3.85, 12), carIvoryMat);
      pil.position.set(sx, 2.08, 0);
      pil.castShadow = true;
      carArch.add(pil);
      const midRing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 10), gdM);
      midRing.position.set(sx, 2.05, 0);
      carArch.add(midRing);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.18, 10), gdM);
      collar.position.set(sx, 3.92, 0);
      carArch.add(collar);
      const orbBase = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.1, 8), gdM);
      orbBase.position.set(sx, 4.44, 0);
      carArch.add(orbBase);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), obM);
      orb.position.set(sx, 4.66, 0);
      carArch.add(orb);
      this.glow(carArch, sx, 4.66, 0, 3.0, this.gGold, true);
      this.collisionWorld.addCylinder(carAx + sx * carCos, carAz - sx * carSin, 0.44, 0, 4.4, true);
    }
    addArchBrackets(carArch, 2.52, 3.55, 0);
    const carBeam = new THREE.Mesh(new THREE.BoxGeometry(5.85, 0.76, 0.58), carBurgundyMat);
    carBeam.position.set(0, 3.92, 0);
    carArch.add(carBeam);
    const carTrim = new THREE.Mesh(new THREE.BoxGeometry(6.05, 0.15, 0.68), gdM);
    carTrim.position.set(0, 4.33, 0);
    carArch.add(carTrim);
    const carPediment = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.1, 8, 16, Math.PI), gdM);
    carPediment.position.set(0, 4.36, 0);
    carArch.add(carPediment);
    addRoofFinial(carArch, 0, 5.18, 0, 0.7);
    const carSign = mkSignPlate('KARWAHE NG KAMBAL NA TANDANG', '#5A1022', '#FFD275', 4.95, 0.62);
    carSign.position.set(0, 3.92, 0.31);
    carArch.add(carSign);
    const carSignBack = mkSignPlate('KARWAHE NG KAMBAL NA TANDANG', '#5A1022', '#FFD275', 4.95, 0.62);
    carSignBack.position.set(0, 3.92, -0.31);
    carSignBack.rotation.y = Math.PI;
    carArch.add(carSignBack);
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
    // Wide flowing waypoints shifted deeper into the open West Wing (-9.5, +1.5) for generous separation
    const BAKUNAWA_DX = -9.5;
    const BAKUNAWA_DZ = 1.5;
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
    ).map(([x, y, z]) => new THREE.Vector3(x + BAKUNAWA_DX, y, z + BAKUNAWA_DZ));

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
      color: 0xe6a13c,
      emissive: 0x3b1a04,
      emissiveIntensity: 0.14,
      metalness: 0.78,
      roughness: 0.24,
    });
    const spM = new THREE.MeshStandardMaterial({
      color: 0x8a1c14,
      emissive: 0x240602,
      emissiveIntensity: 0.1,
      metalness: 0.68,
      roughness: 0.34,
    });

    if (this.bakunawaCoasterAssets?.track) {
      // Spline-Locked Blender PBR Roller Coaster Track (`bakunawa_track.glb`):
      // Twin running rails with polished silver bare-steel wheel-wear top strips, heavy crimson
      // painted-steel backbone spine, 173 beveled triangular crossties, and bolted splice flanges!
      const trackClone = this.bakunawaCoasterAssets.track.clone(true);
      trackClone.position.set(0, 0, 0);
      trackClone.rotation.set(0, 0, 0);
      trackClone.scale.set(1, 1, 1);
      trackClone.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          const cal = (m: THREE.Material) => {
            if (!(m instanceof THREE.MeshStandardMaterial)) return m;
            const mc = m.clone();
            if (mc.normalMap) mc.normalScale.set(1.15, 1.15);
            if (mc.name === 'Mat_BakTrack_RunningRail') {
              mc.envMapIntensity = 1.38;
              mc.emissive.setHex(0x452004);
              mc.emissiveIntensity = 0.08;
            } else if (mc.name === 'Mat_BakTrack_CrimsonSpine') {
              mc.envMapIntensity = 1.15;
              mc.emissive.setHex(0x280602);
              mc.emissiveIntensity = 0.06;
            } else if (mc.name === 'Mat_BakTrack_BoltGold') {
              mc.envMapIntensity = 1.35;
            } else {
              mc.envMapIntensity = 1.1;
            }
            mc.needsUpdate = true;
            return mc;
          };
          obj.material = Array.isArray(obj.material)
            ? obj.material.map(cal)
            : cal(obj.material);
        }
      });
      bg.add(trackClone);
    } else {
      // Fallback procedural tubes & instanced crossties if GLB fails to load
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
    }

    // Grounded support piers with concrete footings & spine collars (strictly avoiding cavern, station, walkway, and lower rails)
    const supIdx: number[] = [];
    for (let i = 0; i < bN; i += 16) {
      const u = i / bN;
      const p = bF.pts[i];
      // Skip inverted / near-vertical loop walls and cavern interior
      if (bF.ups[i].y < 0.38 || Math.abs(bF.tans[i].y) > 0.72) continue;
      if (u >= uStart - 0.015 && u <= uEnd + 0.015) continue;
      // Keep expanded Bakunawa Boarding Station & West Spoke walkway completely clear of piers
      if (
        p.x > -32.4 + BAKUNAWA_DX &&
        p.x < -24.4 + BAKUNAWA_DX &&
        p.z > -8.4 + BAKUNAWA_DZ &&
        p.z < -1.0 + BAKUNAWA_DZ
      )
        continue;
      if (
        p.x > -25.8 + BAKUNAWA_DX &&
        p.x < -17.5 + BAKUNAWA_DX &&
        p.z > -6.6 + BAKUNAWA_DZ &&
        p.z < -1.6 + BAKUNAWA_DZ
      )
        continue;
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
        [-40.5 + BAKUNAWA_DX, 16.6, 8.0 + BAKUNAWA_DZ],
        [-27.5 + BAKUNAWA_DX, 15.7, 2.2 + BAKUNAWA_DZ],
        [-19.3 + BAKUNAWA_DX, 14.6, -5.2 + BAKUNAWA_DZ],
      ] as [number, number, number][]
    ).forEach(([x, y, z]) => this.glow(bg, x, y, z, 11, this.gFire, true));

    const bl = new THREE.PointLight(0xff6b24, 18.5, 42, 0.55);
    bl.position.set(-34 + BAKUNAWA_DX, 10, -4 + BAKUNAWA_DZ);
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

    if (this.bakunawaTunnelAsset) {
      // High-Detail Blender-Sculpted Bakunawa Crimson Dragon & Volcanic Basalt Pass-Through Tunnel
      // Mathematically fitted & carved along the exact Bakunawa spline (origin: world -43.25, 0, -14.10)
      const bakInst = instantiateBakunawaTunnelFromModel(this.bakunawaTunnelAsset);
      bakInst.root.position.set(-43.25, 0.0, -14.1);
      bg.add(bakInst.root);

      this.eyes.push(...bakInst.eyes);
      this.bakunawaLavaMaterials = bakInst.lavaMaterials;
      this.bakunawaExteriorMaterials = bakInst.exteriorMaterials;

      // Grounded exterior volcanic mountain flank collision volumes (strictly outside track corridor)
      this.collisionWorld.addCylinder(-43.4, -20.6, 4.4, 0, 12.0);
      this.collisionWorld.addCylinder(-43.4, -7.8, 3.8, 0, 12.0);

      // Cinematic 4-Point Bakunawa Volcanic & Hero Sculpting Lighting Rig (virtualized via DynamicPointLightPool)
      const mouthLight = new THREE.PointLight(0xff5514, 24.0, 28, 1.15);
      mouthLight.position.set(-37.85, 4.65, -14.0);
      bg.add(mouthLight);
      this.bakunawaMouthLight = mouthLight;

      const throatLight = new THREE.PointLight(0xff3c0a, 28.0, 24, 1.25);
      throatLight.position.set(-44.45, 5.15, -14.55);
      bg.add(throatLight);
      this.bakunawaThroatLight = throatLight;

      const exitLight = new THREE.PointLight(0xff6a22, 16.0, 22, 1.2);
      exitLight.position.set(-51.1, 5.2, -13.95);
      bg.add(exitLight);
      this.bakunawaExitLight = exitLight;

      // Hero exterior sculptural key/rim light carving highlights across crimson scales, fangs & curved horns
      const faceKeyLight = new THREE.PointLight(0xffa852, 22.0, 36, 0.95);
      faceKeyLight.position.set(-33.4, 8.8, -9.2);
      bg.add(faceKeyLight);
      this.bakunawaFaceKeyLight = faceKeyLight;

      // Blazing ocular flare halos aligned to the exact sculpted dragon eye sockets + fiery breath & exit haze
      this.glow(bg, -39.14, 9.14, -17.89, 3.6, this.gFire);
      this.glow(bg, -39.66, 9.16, -9.84, 3.6, this.gFire);
      this.glow(bg, -37.85, 4.65, -14.0, 7.6, this.gFire, true);
      this.glow(bg, -44.5, 4.85, -14.62, 6.8, this.gFire, false);
      this.glow(bg, -50.95, 4.85, -14.0, 5.2, this.gFire, true);
    } else {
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
    }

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
      coasterAssets: this.bakunawaCoasterAssets,
    });
    const bCars = this.bakunawaEnhancements.cars;
    this.scene.add(bg);
    this.bakunawa = { f: bF, cars: bCars, p: 0.195, kmh: 62 };

    /* --- RIDE 1: LIPAD NG SARIMANOK (Top-Left Wing — Feasible Suspended Sky-Coaster) --- */
    const sg = new THREE.Group();
    // Physically feasible station-dip (y=6.45m) -> 22.8m chain-lift hill -> gravity course -> magnetic brake run
    const sCurve = new THREE.CatmullRomCurve3(
      SARIMANOK_TRACK_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      true,
      'centripetal'
    );

    // Rich Maranao Sarimanok PBR Palette (Iridescent Cyan, Emerald, Magenta, Crimson & Leather accents)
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

    // 1A. Real Structural Box-Girder + Twin Machined Running-Rail Sky-Monorail Spine
    const sMachinedRailM = new THREE.MeshStandardMaterial({
      color: 0xebd9a2,
      metalness: 0.9,
      roughness: 0.2,
    });
    const sDarkSteelM = new THREE.MeshStandardMaterial({
      color: 0x202630,
      metalness: 0.82,
      roughness: 0.32,
    });
    const sStructSteelM = new THREE.MeshStandardMaterial({
      color: 0x4b1a26,
      metalness: 0.68,
      roughness: 0.36,
    });
    const sBusbarM = new THREE.MeshStandardMaterial({
      color: 0xd47238,
      metalness: 0.88,
      roughness: 0.22,
    });
    const sConcreteM = this.regBump(
      new THREE.MeshStandardMaterial({
        map: this.tex.adobePlinth(),
        bumpMap: this.tex.adobePlinthBump(),
        color: 0xd9cbb4, // Warm San Pedro heritage limestone plinths harmonizing with the Welcome Arch & Plaza
        roughness: 0.84,
        metalness: 0.04,
      }),
      0.07
    );
    const sWheelTireM = new THREE.MeshStandardMaterial({
      color: 0x1c1f26,
      metalness: 0.08,
      roughness: 0.86,
    });
    const sChromeM = new THREE.MeshStandardMaterial({
      color: 0xe2eaf4,
      metalness: 0.94,
      roughness: 0.14,
    });

    const sWinchData = createSarimanokWinchBayData(sCurve);
    const hasBlenderSarimanokTrack = Boolean(this.sarimanokFullAssets?.trackPortals);

    // Compute exact station U and the 3 Grounded Celestial Sky-Gate Portal locations FIRST so
    // regular A-frame bents yield cleanly to the 3 load-bearing Celestial Ring Portals (no pole clutter!)
    const [stX0, , stZ0] = SARIMANOK_STATION_CENTER;
    let sStationU = 0.068;
    let bestSD = Infinity;
    for (let k = 0; k < 180; k++) {
      const u = k / 180;
      const pt = sCurve.getPointAt(u);
      const d = Math.hypot(pt.x - stX0, pt.z - stZ0);
      if (d < bestSD) {
        bestSD = d;
        sStationU = u;
      }
    }
    const gateSpecs: {
      u: number;
      accent: THREE.Material;
      glowMat: THREE.SpriteMaterial;
      lightHex: number;
    }[] = [
      { u: (sStationU + 0.21) % 1, accent: sCy, glowMat: this.gCyan, lightHex: 0x38e8ff },
      { u: (sStationU + 0.355) % 1, accent: sMag, glowMat: this.gPurp, lightHex: 0xff55b8 },
      { u: (sStationU + 0.5) % 1, accent: cG, glowMat: this.gGold, lightHex: 0xffd24d },
      { u: (sStationU + 0.645) % 1, accent: sEm, glowMat: this.gEmer, lightHex: 0x22f0a0 },
      { u: (sStationU + 0.79) % 1, accent: sCy, glowMat: this.gCyan, lightHex: 0x38e8ff },
    ];
    const isNearGate = (u: number) =>
      gateSpecs.some((gs) => {
        const diff = Math.abs(u - gs.u);
        return Math.min(diff, 1 - diff) < 0.042;
      });
    const isInArc = (u: number, a: number, b: number) => (a <= b ? u >= a && u <= b : u >= a || u <= b);
    const towerCount = 12;

    const sSafetyYellowM = new THREE.MeshStandardMaterial({
      color: 0xe6b64c, // Refined burnished gold-amber safety indicator harmonizing with Maranao palette
      roughness: 0.34,
      metalness: 0.42,
    });
    const sSafetyPadM = new THREE.MeshStandardMaterial({
      color: 0x3b1818,
      roughness: 0.76,
      metalness: 0.05,
    });

    if (hasBlenderSarimanokTrack && this.sarimanokFullAssets?.trackPortals) {
      // BLENDER 5.3 SPLINE-LOCKED INVERTED BOX-GIRDER SKY-OVAL, 6 A-FRAME BENTS & 3 SINGLE-PEDESTAL CELESTIAL RINGS
      const trackClone = this.sarimanokFullAssets.trackPortals.clone(true);
      trackClone.position.set(0, 0, 0);
      trackClone.rotation.set(0, 0, 0);
      sg.add(trackClone);

      // Register exact Walk Mode collision cylinders + balanced warm tower lantern glow sprites for the 6 bents
      for (let i = 0; i < towerCount; i++) {
        const u = i / towerCount;
        if (
          isInArc(u, (sWinchData.stationEastU - 0.015 + 1) % 1, (sWinchData.stationWestU + 0.015) % 1) ||
          isNearGate(u)
        ) {
          continue;
        }
        const p = sCurve.getPointAt(u);
        const rawT = sCurve.getTangentAt(u).normalize();
        const rightV = new THREE.Vector3().crossVectors(this._upRef, rawT).normalize();
        const inDir = rightV.clone().negate();
        const sideOff = 3.65;
        const tx = p.x + inDir.x * sideOff;
        const tz = p.z + inDir.z * sideOff;
        const gy = this.groundY(tx, tz);
        const h = Math.max(3.8, p.y + 1.1 - gy);
        this.collisionWorld.addCylinder(tx, tz, 0.76, gy, gy + h + 1.8, true);
        if (h > 5.8) {
          const rx = tx + inDir.x * 2.25;
          const rz = tz + inDir.z * 2.25;
          const rGy = this.groundY(rx, rz);
          this.collisionWorld.addCylinder(rx, rz, 0.52, rGy, rGy + 2.4, true);
        }
        if (i % 2 === 0) {
          this.glow(sg, tx, gy + h + 2.0, tz, 3.0, this.gGold, true);
        }
      }

      // Register exact Walk Mode collision cylinders + subtle balanced jewel accent lights for all 5 Celestial Rings!
      for (const gs of gateSpecs) {
        const p = sCurve.getPointAt(gs.u);
        const pGy = this.groundY(p.x, p.z);
        this.collisionWorld.addCylinder(p.x, p.z, 0.96, pGy, pGy + 3.8, true);
        const ringLight = new THREE.PointLight(gs.lightHex, 3.8, 15, 1.5);
        ringLight.position.set(p.x, p.y - 1.2, p.z);
        sg.add(ringLight);
        this.glow(sg, p.x, p.y + 2.75, p.z, 4.0, gs.glowMat, true);
      }
    } else {
      // ONE pure, unbroken, continuous high-altitude Maranao Sky-Oval (procedural fallback)
      const ovalTrack = buildSuspendedBoxRailTrack(sCurve, {
        closed: true,
        spineMat: sStructSteelM,
        railMat: sMachinedRailM,
        yokeMat: sDarkSteelM,
        busbarMat: sBusbarM,
        beaconMat: sCy,
        flangeMat: cG,
        yokeSpacingM: 0.92,
        railGaugeHalf: 0.32,
      });
      sg.add(ovalTrack);

      const sTrackDetail = new THREE.Group();
      for (let i = 0; i < towerCount; i++) {
        const u = i / towerCount;
        if (
          isInArc(u, (sWinchData.stationEastU - 0.015 + 1) % 1, (sWinchData.stationWestU + 0.015) % 1) ||
          isNearGate(u)
        ) {
          continue;
        }
        const p = sCurve.getPointAt(u);
        const rawT = sCurve.getTangentAt(u).normalize();
        const rightV = new THREE.Vector3().crossVectors(this._upRef, rawT).normalize();
        const inDir = rightV.clone().negate();
        const sideOff = 3.65;
        const tx = p.x + inDir.x * sideOff;
        const tz = p.z + inDir.z * sideOff;
        const gy = this.groundY(tx, tz);
        const h = Math.max(3.8, p.y + 1.1 - gy);
        const yaw = Math.atan2(inDir.x, inDir.z);

        const tGrp = new THREE.Group();
        tGrp.position.set(tx, gy, tz);
        tGrp.rotation.y = yaw;

        const plinthLower = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.06, 0.52, 8), sConcreteM);
        plinthLower.position.y = 0.26;
        plinthLower.receiveShadow = true;
        tGrp.add(plinthLower);
        const plinthUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.84, 0.44, 8), sConcreteM);
        plinthUpper.position.y = 0.74;
        plinthUpper.receiveShadow = true;
        tGrp.add(plinthUpper);
        const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.7, 0.1, 8), sDarkSteelM);
        basePlate.position.y = 1.0;
        tGrp.add(basePlate);
        const baseGoldCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.54, 0.22, 12), cG);
        baseGoldCollar.position.y = 1.16;
        tGrp.add(baseGoldCollar);

        const colH = h - 0.98;
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, colH, 12), sStructSteelM);
        shaft.position.y = 1.02 + colH * 0.5;
        shaft.castShadow = true;
        tGrp.add(shaft);
        this.collisionWorld.addCylinder(tx, tz, 0.76, gy, gy + h + 1.8, true);

        for (const frac of [0.34, 0.66]) {
          const band = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.14, 12), cG);
          band.position.y = 1.02 + colH * frac;
          tGrp.add(band);
        }

        if (h > 5.8) {
          const rearZ = 2.25;
          const rearTopY = h * 0.78;
          const rx = tx + inDir.x * rearZ;
          const rz = tz + inDir.z * rearZ;
          const rGy = this.groundY(rx, rz);
          const rLocalY = rGy - gy;

          const rearPlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.66, 0.68, 8), sConcreteM);
          rearPlinth.position.set(0, rLocalY + 0.34, rearZ);
          rearPlinth.receiveShadow = true;
          tGrp.add(rearPlinth);
          const rearGoldTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.16, 10), cG);
          rearGoldTrim.position.set(0, rLocalY + 0.74, rearZ);
          tGrp.add(rearGoldTrim);

          const rise = rearTopY - (rLocalY + 0.68);
          const legLen = Math.hypot(rise, rearZ);
          const buttressLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.29, legLen, 10), sStructSteelM);
          buttressLeg.position.set(0, (rLocalY + 0.68 + rearTopY) * 0.5, rearZ * 0.5);
          buttressLeg.rotation.x = -Math.atan2(rearZ, rise);
          buttressLeg.castShadow = true;
          tGrp.add(buttressLeg);

          const apexCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.49, 0.36, 12), sDarkSteelM);
          apexCollar.position.y = rearTopY;
          tGrp.add(apexCollar);
          const apexRing = new THREE.Mesh(new THREE.CylinderGeometry(0.51, 0.51, 0.08, 12), cG);
          apexRing.position.y = rearTopY;
          tGrp.add(apexRing);

          const tieY = rLocalY + 0.68 + rise * 0.46;
          const tieSpan = rearZ * (1 - 0.46);
          const hTransom = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, tieSpan), sStructSteelM);
          hTransom.position.set(0, tieY, tieSpan * 0.5);
          tGrp.add(hTransom);
          const okirBoss = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), cG);
          okirBoss.scale.set(0.75, 1.1, 1.1);
          okirBoss.position.set(0, tieY, tieSpan * 0.5);
          tGrp.add(okirBoss);

          const diagH = rearTopY - tieY - 0.35;
          const diagLen = Math.hypot(diagH, tieSpan * 0.92);
          const diagStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, diagLen, 8), sDarkSteelM);
          diagStrut.position.set(0, tieY + diagH * 0.5, tieSpan * 0.46);
          diagStrut.rotation.x = Math.PI / 2 - Math.atan2(diagH, tieSpan * 0.92);
          tGrp.add(diagStrut);

          this.collisionWorld.addCylinder(rx, rz, 0.52, rGy, rGy + 2.4, true);
        }

        const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.42, 0.52, 10), sDarkSteelM);
        topCap.position.y = h;
        tGrp.add(topCap);

        const cArm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.38, sideOff + 0.72), sStructSteelM);
        cArm.position.set(0, h + 0.04, -sideOff * 0.5);
        cArm.castShadow = true;
        tGrp.add(cArm);
        const cTopFlange = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, sideOff + 0.78), cG);
        cTopFlange.position.set(0, h + 0.25, -sideOff * 0.5);
        tGrp.add(cTopFlange);

        const braceDrop = 2.45;
        const braceReach = 1.92;
        const braceLen = Math.hypot(braceDrop, braceReach);
        for (const sx of [-0.12, 0.12]) {
          const kneeBrace = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, braceLen, 8), sDarkSteelM);
          kneeBrace.position.set(sx, h - braceDrop * 0.5 - 0.06, -braceReach * 0.5);
          kneeBrace.rotation.x = Math.PI / 2 + Math.atan2(braceDrop, braceReach);
          tGrp.add(kneeBrace);
        }

        const trackClamp = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.5, 0.68), sDarkSteelM);
        trackClamp.position.set(0, h - 0.25, -sideOff);
        tGrp.add(trackClamp);
        const clampBoltPlate = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.09, 0.76), cG);
        clampBoltPlate.position.set(0, h - 0.47, -sideOff);
        tGrp.add(clampBoltPlate);

        const topMast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 1.95, 8), sDarkSteelM);
        topMast.position.set(0, h + 1.1, 0);
        tGrp.add(topMast);
        const tieLen = Math.hypot(sideOff * 0.82, 1.56);
        for (const sx of [-0.15, 0.15]) {
          const tieStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, tieLen, 6), cG);
          tieStrut.position.set(sx, h + 1.02, -sideOff * 0.41);
          tieStrut.rotation.x = Math.PI / 2 - Math.atan2(1.56, sideOff * 0.82);
          tGrp.add(tieStrut);
        }

        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.86, 6), cG);
        spire.position.set(0, h + 2.48, 0);
        tGrp.add(spire);
        const tLantern = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), sOrbM);
        tLantern.position.set(0, h + 2.0, 0);
        tGrp.add(tLantern);

        sg.add(tGrp);
        if (i % 2 === 0) {
          this.glow(sg, tx, gy + h + 2.0, tz, 3.6, this.gGold, true);
        }
      }

      for (const gs of gateSpecs) {
        const p = sCurve.getPointAt(gs.u);
        const tDir = sCurve.getTangentAt(gs.u).normalize();
        const rt = new THREE.Vector3().crossVectors(this._upRef, tDir).normalize();
        const up = new THREE.Vector3().crossVectors(tDir, rt).normalize();

        const ringR = 3.95;
        const ringCenterY = p.y - 1.55;
        const gate = new THREE.Group();
        gate.position.set(p.x, ringCenterY, p.z);
        gate.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(rt, up, tDir));

        const backingTorus = new THREE.Mesh(new THREE.TorusGeometry(ringR + 0.14, 0.18, 8, 36), sStructSteelM);
        gate.add(backingTorus);
        const outerHalo = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.2, 10, 36), cG);
        outerHalo.castShadow = true;
        gate.add(outerHalo);
        const innerHalo = new THREE.Mesh(new THREE.TorusGeometry(ringR - 0.28, 0.085, 8, 36), gs.accent);
        gate.add(innerHalo);

        const spineLocalY = 2.02;
        const spineSaddle = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.62, 0.84), sDarkSteelM);
        spineSaddle.position.set(0, spineLocalY, 0);
        gate.add(spineSaddle);
        const saddleGoldCap = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.1, 0.92), cG);
        saddleGoldCap.position.set(0, spineLocalY + 0.34, 0);
        gate.add(saddleGoldCap);

        const crownMastH = ringR - spineLocalY;
        const crownMast = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, crownMastH, 8), sStructSteelM);
        crownMast.position.set(0, spineLocalY + crownMastH * 0.5, 0);
        gate.add(crownMast);
        for (const sx of [-1, 1]) {
          const ang = sx * 0.68;
          const rxPt = Math.sin(ang) * ringR;
          const ryPt = Math.cos(ang) * ringR;
          const dx = rxPt - sx * 0.24;
          const dy = ryPt - (spineLocalY + 0.1);
          const sLen = Math.hypot(dx, dy);
          const diagBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, sLen, 8), cG);
          diagBeam.position.set(sx * 0.24 + dx * 0.5, spineLocalY + 0.1 + dy * 0.5, 0);
          diagBeam.rotation.z = -Math.atan2(dx, dy);
          gate.add(diagBeam);
          const topHub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.42, 8), sDarkSteelM);
          topHub.rotation.x = Math.PI / 2;
          topHub.position.set(rxPt, ryPt, 0);
          gate.add(topHub);
        }

        for (let fi = -2; fi <= 2; fi++) {
          const fa = fi * 0.2;
          const flen = 1.48 - Math.abs(fi) * 0.22;
          const plume = new THREE.Mesh(
            new THREE.SphereGeometry(0.22, 8, 8),
            fi === 0 ? gs.accent : cG
          );
          plume.scale.set(0.85, flen / 0.42, 0.48);
          plume.position.set(
            Math.sin(fa) * (ringR + 0.24 + flen * 0.42),
            Math.cos(fa) * (ringR + 0.24 + flen * 0.42),
            0
          );
          plume.rotation.z = -fa;
          gate.add(plume);
        }
        for (const sx of [-1, 1]) {
          const sideJewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), gs.accent);
          sideJewel.position.set(sx * (ringR + 0.18), 0, 0);
          gate.add(sideJewel);
        }
        const cradleArc = new THREE.Mesh(
          new THREE.TorusGeometry(ringR + 0.24, 0.22, 10, 20, Math.PI * 0.34),
          cG
        );
        cradleArc.rotation.z = -Math.PI * 0.5 - Math.PI * 0.17;
        gate.add(cradleArc);
        const cradleKeystone = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.56, 10), sDarkSteelM);
        cradleKeystone.rotation.x = Math.PI / 2;
        cradleKeystone.position.set(0, -(ringR + 0.14), 0);
        gate.add(cradleKeystone);
        const cradleJewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), gs.accent);
        cradleJewel.position.set(0, -(ringR + 0.14), 0.3);
        gate.add(cradleJewel);
        const cradleJewelBack = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), gs.accent);
        cradleJewelBack.position.set(0, -(ringR + 0.14), -0.3);
        gate.add(cradleJewelBack);

        this.glow(gate, 0, ringR + 0.35, 0, 6.0, gs.glowMat, true);
        sg.add(gate);

        const pGy = this.groundY(p.x, p.z);
        const ringBottomY = ringCenterY - ringR - 0.14;
        const pedGrp = new THREE.Group();
        pedGrp.position.set(p.x, pGy, p.z);
        pedGrp.rotation.y = Math.atan2(rt.x, rt.z);

        const pedBaseLow = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.3, 0.56, 8), sConcreteM);
        pedBaseLow.position.y = 0.28;
        pedBaseLow.receiveShadow = true;
        pedGrp.add(pedBaseLow);
        const pedBaseUp = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 1.0, 0.48, 8), sConcreteM);
        pedBaseUp.position.y = 0.8;
        pedBaseUp.receiveShadow = true;
        pedGrp.add(pedBaseUp);
        const pedPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.82, 0.12, 8), sDarkSteelM);
        pedPlate.position.y = 1.08;
        pedGrp.add(pedPlate);
        const pedCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.66, 0.24, 12), cG);
        pedCollar.position.y = 1.24;
        pedGrp.add(pedCollar);

        const capH = 0.54;
        const colTopY = Math.max(2.4, ringBottomY - pGy - capH * 0.65);
        const colH = Math.max(1.2, colTopY - 1.2);
        const pedShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, colH, 12), sStructSteelM);
        pedShaft.position.y = 1.2 + colH * 0.5;
        pedShaft.castShadow = true;
        pedGrp.add(pedShaft);

        for (const frac of [0.33, 0.66]) {
          const rBand = THREE.MathUtils.lerp(0.57, 0.44, frac);
          const band = new THREE.Mesh(new THREE.CylinderGeometry(rBand, rBand, 0.15, 12), cG);
          band.position.y = 1.2 + colH * frac;
          pedGrp.add(band);
        }
        for (let ri = 0; ri < 4; ri++) {
          const ra = (ri * Math.PI) / 2;
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, colH - 0.18, 0.08), cG);
          rib.position.set(Math.cos(ra) * 0.49, 1.2 + colH * 0.5, Math.sin(ra) * 0.49);
          pedGrp.add(rib);
        }

        const lotusCap = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.44, capH, 12), sStructSteelM);
        lotusCap.position.y = colTopY + capH * 0.42;
        lotusCap.castShadow = true;
        pedGrp.add(lotusCap);
        const lotusLip = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.78, 0.12, 12), cG);
        lotusLip.position.y = colTopY + capH * 0.72;
        pedGrp.add(lotusLip);

        sg.add(pedGrp);
        this.collisionWorld.addCylinder(p.x, p.z, 0.96, pGy, pGy + 3.8, true);
      }
      this.addDetail(sg, sTrackDetail);
    }

    // 1D. 4 Sculpted Mythological Sarimanok Winged Sky-Glider Vehicles with Synchronized Winch Drums & Braided Hoist Cables
    const sCarriages: {
      mt: THREE.Group;
      sw: THREE.Group;
      lWing: THREE.Group;
      rWing: THREE.Group;
      tail: THREE.Group;
      cableL: THREE.Mesh;
      cableR: THREE.Mesh;
      cableC: THREE.Mesh;
      cableMat?: THREE.MeshStandardMaterial;
      drumL?: THREE.Object3D | null;
      drumR?: THREE.Object3D | null;
      wheels?: THREE.Object3D[];
      latchL?: THREE.Object3D | null;
      latchR?: THREE.Object3D | null;
      harnessL?: THREE.Object3D | null;
      harnessR?: THREE.Object3D | null;
      hangingFish?: THREE.Object3D | null;
      isV2?: boolean;
      off: number;
    }[] = [];
    const sHoistCableGeo = new THREE.CylinderGeometry(0.036, 0.036, 1.0, 8);
    const sGuideCableGeo = new THREE.CylinderGeometry(0.022, 0.022, 1.0, 6);
    const sHoistCableM = new THREE.MeshStandardMaterial({
      color: 0xe6ebf4,
      emissive: 0x262d38,
      emissiveIntensity: 0.45,
      metalness: 0.88,
      roughness: 0.22,
    });

    const accentMats = [sCy, sMag, sEm, sCy];
    const glowMats = [this.gCyan, this.gPurp, this.gEmer, this.gGold];
    const v2JewelPalettes: readonly [number, number][] = [
      [0x26ecff, 0x0ea5cc], // Bird 1: Celestial Turquoise Cyan
      [0xff4ca8, 0xcc1874], // Bird 2: Royal Maranao Magenta
      [0x20f2a2, 0x0ea86e], // Bird 3: Laguna Emerald Jade
      [0xffd24d, 0xd49214], // Bird 4: Sovereign 24K Sun Gold
    ];

    const hasBlenderGliderV2 = Boolean(
      this.sarimanokFullAssets?.bogie && this.sarimanokFullAssets?.swingChariot
    );

    for (let i = 0; i < 4; i++) {
      const accentM = accentMats[i];
      const gMat = glowMats[i];

      if (hasBlenderGliderV2 && this.sarimanokFullAssets) {
        const [jewelHex, emHex] = v2JewelPalettes[i % v2JewelPalettes.length];
        const v2 = instantiateSarimanokV2Vehicle(this.sarimanokFullAssets, jewelHex, emHex);
        if (v2) {
          this.glow(v2.sw, 0, -1.72, 0.25, 2.8, gMat, true);
          sg.add(v2.mt);
          sCarriages.push({
            mt: v2.mt,
            sw: v2.sw,
            lWing: v2.lWing,
            rWing: v2.rWing,
            tail: v2.tail,
            cableL: v2.cableL,
            cableR: v2.cableR,
            cableC: v2.cableC,
            cableMat: v2.cableMat,
            drumL: v2.drumL,
            drumR: v2.drumR,
            wheels: v2.wheels,
            latchL: v2.latchL,
            latchR: v2.latchR,
            harnessL: v2.harnessL,
            harnessR: v2.harnessR,
            hangingFish: v2.hangingFish,
            isV2: true,
            off: i * 0.25,
          });
          continue;
        }
      }

      const mt = new THREE.Group();

      // Real 3-Axis Articulated Suspended Coaster Wheel Bogie wrapping around the twin running rails (+/- 0.32m)
      const bogieMain = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 1.44), sDarkSteelM);
      bogieMain.position.y = -0.18;
      mt.add(bogieMain);
      const bogieTrim = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.08, 1.5), cG);
      bogieTrim.position.y = -0.28;
      mt.add(bogieTrim);

      // Left & Right C-clamp wheel carrier cheek frames wrapping UP around both machined running rails
      for (const sx of [-0.44, 0.44]) {
        const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 1.32), sStructSteelM);
        cheek.position.set(sx, 0.0, 0);
        mt.add(cheek);
        for (const sz of [-0.46, 0.46]) {
          // 4 Main Polyurethane Road Wheels rolling on TOP of the twin running rails (y = +0.16)
          const roadWhl = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.09, 10), sWheelTireM);
          roadWhl.rotation.z = Math.PI / 2;
          roadWhl.position.set(sx * 0.74, 0.16, sz);
          mt.add(roadWhl);
          const roadHub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.11, 8), cG);
          roadHub.rotation.z = Math.PI / 2;
          roadHub.position.set(sx * 0.74, 0.16, sz);
          mt.add(roadHub);

          // 4 Lower Up-Stop Wheels locked UNDERNEATH the twin running rails (prevents derailment!)
          const upStopWhl = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.08, 8), sWheelTireM);
          upStopWhl.rotation.z = Math.PI / 2;
          upStopWhl.position.set(sx * 0.74, -0.14, sz);
          mt.add(upStopWhl);

          // 4 Horizontal Side-Friction Guide Wheels hugging the outer edge of each rail
          const guideWhl = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.07, 8), sWheelTireM);
          guideWhl.position.set(sx * 0.92, 0.0, sz);
          mt.add(guideWhl);
        }
      }

      // Forged Steel Pendulum Pivot Trunnion, Twin Motorized Sky-Winch Drums & Taut Braided Stainless-Steel Hoist Cables!
      const gimbal = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.42, 10), sDarkSteelM);
      gimbal.rotation.x = Math.PI / 2;
      gimbal.position.y = -0.34;
      mt.add(gimbal);
      const catchPlate = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.34), sSafetyYellowM);
      catchPlate.position.set(0, -0.34, 0);
      mt.add(catchPlate);

      // Twin motorized bronze-and-gold cable hoist drums mounted on the rail bogie (spin during vertical boarding!)
      const drumL = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.15, 10), cG);
      drumL.rotation.z = Math.PI / 2;
      drumL.position.set(-0.21, -0.34, -0.22);
      mt.add(drumL);
      const drumR = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.15, 10), cG);
      drumR.rotation.z = Math.PI / 2;
      drumR.position.set(0.21, -0.34, -0.22);
      mt.add(drumR);

      // Twin redundant braided stainless-steel hoist cables + central anti-sway tension cable (scaled live to dropM)
      const cableL = new THREE.Mesh(sHoistCableGeo, sHoistCableM);
      cableL.position.set(-0.21, -0.34, -0.22);
      cableL.visible = false;
      mt.add(cableL);
      const cableR = new THREE.Mesh(sHoistCableGeo, sHoistCableM);
      cableR.position.set(0.21, -0.34, -0.22);
      cableR.visible = false;
      mt.add(cableR);
      const cableC = new THREE.Mesh(sGuideCableGeo, sDarkSteelM);
      cableC.position.set(0, -0.34, 0.08);
      cableC.visible = false;
      mt.add(cableC);

      const sw = new THREE.Group();
      sw.position.y = -0.34;
      mt.add(sw);

      // Twin angled hydraulic sway-damper pistons bracing the swinging yoke (real Arrow/Vekoma suspended physics!)
      for (const sx of [-1, 1]) {
        const damperBody = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.38, 8), sStructSteelM);
        damperBody.position.set(sx * 0.25, -0.18, -0.08);
        damperBody.rotation.z = sx * 0.55;
        sw.add(damperBody);
        const damperRod = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.4, 6), sChromeM);
        damperRod.position.set(sx * 0.14, -0.28, -0.08);
        damperRod.rotation.z = sx * 0.55;
        sw.add(damperRod);
      }

      // Heavy Reinforced Twin Forged Suspension Yoke Arms + Cross-Spreader Bar + Redundant Steel Safety Tether Cables!
      // (Swept cleanly behind the cockpit so POV view stays 100% unobstructed)
      for (const sx of [-0.21, 0.21]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.108, 1.48, 8), cG);
        strut.position.set(sx, -0.68, -0.28);
        strut.rotation.x = -0.24;
        sw.add(strut);
        // Redundant stainless steel backup catch cable linking bogie gimbal pin directly to cockpit spine
        const tether = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.38, 6), sChromeM);
        tether.position.set(sx * 0.58, -0.66, -0.2);
        tether.rotation.x = -0.18;
        sw.add(tether);
      }
      // Bolted structural cross-brace spreader bar locking both suspension yoke arms rigidly together
      const yokeSpreader = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.12, 0.16), sDarkSteelM);
      yokeSpreader.position.set(0, -0.82, -0.31);
      sw.add(yokeSpreader);

      const sariBodyM = getPearlWhitePlumageMaterial();
      const sariGoldM = getChampagneGoldMaterial();
      // Sleek sculpted teardrop yoke fairing matching the Royal Maroon rooster torso (zero boxy edges)
      const yokeFairing = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8), sariBodyM);
      yokeFairing.scale.set(1.1, 0.58, 1.42);
      yokeFairing.position.set(0, -1.42, -0.44);
      sw.add(yokeFairing);
      const yokeCrest = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), sariGoldM);
      yokeCrest.position.set(0, -1.36, -0.14);
      sw.add(yokeCrest);

      // Reinforced 2-Rider Safety Cockpit: High-Back Contoured Bucket Seats, Padded Headrest Bolsters,
      // Class-5 Over-The-Shoulder Restraints (OTSR) with Locking Lap Ratchet, Grab Handles & Footrest Bar!
      const cockpitRim = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.085, 8, 18), cG);
      cockpitRim.rotation.x = Math.PI / 2;
      cockpitRim.scale.set(1.04, 1.38, 1);
      cockpitRim.position.set(0, -1.5, 0.02);
      sw.add(cockpitRim);

      // Raised side hip-containment safety bolsters flanking left & right cockpit walls
      for (const side of [-1, 1]) {
        const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.72), sDarkSteelM);
        sideWall.position.set(side * 0.45, -1.58, 0.02);
        sw.add(sideWall);
      }

      // Anti-slip steel footrest stirrup bar cleanly cradled under the forward cockpit nose
      const footBar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.76, 8), sChromeM);
      footBar.rotation.z = Math.PI / 2;
      footBar.position.set(0, -1.86, 0.36);
      sw.add(footBar);

      const windShield = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.49, 0.25, 12, 1, true, -0.9, 1.8), sGlass);
      windShield.position.set(0, -1.39, 0.42);
      windShield.rotation.x = -0.35;
      sw.add(windShield);

      for (const sx of [-0.21, 0.21]) {
        // High-back contoured leather bucket seat + cushioned side headrest bolsters
        const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.56, 0.13), sLeather);
        seatBack.position.set(sx, -1.51, -0.23);
        seatBack.rotation.x = -0.14;
        sw.add(seatBack);
        const headRest = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.14), sSafetyPadM);
        headRest.position.set(sx, -1.24, -0.27);
        headRest.rotation.x = -0.1;
        sw.add(headRest);

        // Dual padded Over-The-Shoulder Restraint (OTSR) harness yokes hinged from above each shoulder!
        for (const hSide of [-0.095, 0.095]) {
          const shoulderArm = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.038, 6, 12, Math.PI * 0.92), sSafetyPadM);
          shoulderArm.position.set(sx + hSide, -1.36, -0.11);
          shoulderArm.rotation.y = Math.PI / 2;
          shoulderArm.rotation.x = 0.22;
          sw.add(shoulderArm);
        }
        // Forged steel chest-to-lap locking bridge + central safety-yellow hydraulic lock indicator latch!
        const chestBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.07), cG);
        chestBar.position.set(sx, -1.46, 0.035);
        sw.add(chestBar);
        const lockLatch = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.09, 0.085), sSafetyYellowM);
        lockLatch.position.set(sx, -1.52, 0.055);
        sw.add(lockLatch);
        // Rider front grab-handle loop for secure hand placement during banking turns
        const grabBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.22, 6), sChromeM);
        grabBar.rotation.z = Math.PI / 2;
        grabBar.position.set(sx, -1.43, 0.1);
        sw.add(grabBar);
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
      let lWing: THREE.Group;
      let rWing: THREE.Group;
      let tail: THREE.Group;
      if (this.sarimanokGliderAsset) {
        const gliderParts = instantiateSarimanokFromModel(
          this.sarimanokGliderAsset,
          sw,
          sarimanokMats
        );
        lWing = gliderParts.lWing;
        rWing = gliderParts.rWing;
        tail = gliderParts.tail;
      } else {
        attachSarimanokHeadAndTalons(sw, sarimanokMats);

        // Articulated Multi-Tiered Royal-Maroon, Gold & Celestial-Jewel Feather Wings
        lWing = buildSarimanokWing(-1, sarimanokMats, (parent, obj) => this.addDetail(parent, obj));
        rWing = buildSarimanokWing(1, sarimanokMats, (parent, obj) => this.addDetail(parent, obj));
        sw.add(lWing);
        sw.add(rWing);

        // Proud High-Arching 9-Plume Sun-Gold & Royal-Maroon Rooster Sickle Tail Fan
        tail = buildSarimanokTail(sarimanokMats);
        sw.add(tail);
      }

      this.glow(sw, 0, -1.76, 0.2, 4.4, gMat);
      sg.add(mt);
      sCarriages.push({ mt, sw, lWing, rWing, tail, cableL, cableR, cableC, drumL, drumR, off: i * 0.25 });
    }
    this.scene.add(sg);
    this.sarimanok = {
      curve: sCurve,
      bayOvalUs: sWinchData.bayOvalUs,
      winchDropM: sWinchData.winchDropM,
      list: sCarriages,
      p: 0.08,
    };
    this.sarimanokStation = buildSarimanokBoardingSystem({
      scene: this.scene,
      curve: sCurve,
      winchData: sWinchData,
      collisionWorld: this.collisionWorld,
      tex: this.tex,
      groundY: (x, z) => this.groundY(x, z),
      glow: (parent, x, y, z, s, mat, opt) => this.glow(parent, x, y, z, s, mat, opt),
      gGold: this.gGold,
      gCyan: this.gCyan,
      gEmer: this.gEmer,
      regBump: (mat, base) => this.regBump(mat, base),
      stationModel: this.sarimanokFullAssets?.station ?? null,
    });

    /* --- RIDE 3: TORE NG GINTONG SUSI (Top-Right Wing — 38m Tubular Steel Gyro-Drop Tower) --- */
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
    const towerBuilt = buildGintongSusiTower({
      scene: this.scene,
      tex: this.tex,
      rideGold,
      rideGoldBump,
      sMar,
      regBump: (mat, base) => this.regBump(mat, base),
      addDetail: (parent, obj) => this.addDetail(parent, obj),
      glow: (parent, x, y, z, s, mat, opt) => this.glow(parent, x, y, z, s, mat, opt),
      gGold: this.gGold,
      gCyan: this.gCyan,
      gWht: this.gWht,
      blenderAssets: this.gintongSusiAssets,
    });
    this.tower = {
      gond: towerBuilt.gond,
      innerCarriage: towerBuilt.innerCarriage,
      catchCar: towerBuilt.catchCar,
      cables: towerBuilt.cables,
      sheaves: towerBuilt.sheaves,
      beacons: towerBuilt.beacons,
      sheaveY: towerBuilt.sheaveY,
      catchCarOffset: towerBuilt.catchCarOffset,
      h: 2.05,
      v: 0,
      lbl: 'ASCENDING',
    };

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
      blenderAssets: this.diwataAssets,
    });
    this.sprays.push(...this.diwataRuntime.sprays);
    this.diwata = {
      curve: this.diwataRuntime.curve,
      list: this.diwataRuntime.rafts,
      p: 0.1,
    };

    /* --- RIDE 5: KARWAHE NG KAMBAL NA TANDANG — Bespoke Capiz-Parol & Clockwork Sunburst Pavilion --- */
    this.carouselPavilion = buildGrandCarouselPavilion({
      maxAniso: this.maxAniso,
      ashlarMap: this.tex.ashlarStone(),
      ashlarBump: this.tex.ashlarStoneBump(),
      narraMap: this.tex.narraWood(),
      narraBump: this.tex.narraWoodBump(),
      addGlow: (parent, gx, gy, gz, size) => {
        this.glow(parent, gx, gy, gz, size);
      },
      addDetail: (parent, obj) => this.addDetail(parent, obj),
      pavilionModel: this.carouselRoosterAssets.pavilion,
      tandangModel: this.carouselRoosterAssets.tandang,
      sarimanokModel: this.carouselRoosterAssets.sarimanok,
      kalesaModel: this.carouselRoosterAssets.kalesa,
      tikbalangModel: this.carouselRoosterAssets.tikbalang,
      bakunawaModel: this.carouselRoosterAssets.bakunawa,
      adarnaModel: this.carouselRoosterAssets.adarna,
    });
    this.scene.add(this.carouselPavilion.group);
    this.carousel = {
      tt: this.carouselPavilion.tt,
      riders: this.carouselPavilion.riders,
    };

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

    // Grounded 3D Queue Entry Signposts, live boarding beacons & glowing entry mats across all 5 rides
    this.rideQueueStations = buildRideQueueStations(this.maxAniso);
    this.scene.add(this.rideQueueStations.group);
  }

  private buildLightsFoliageGuests() {
    // 1. Sculpted Heritage Street Lamps (Plaza Rim, Main Avenue, Pathway Anchors & Ride Queues)
    //    Automatically keeps every cobblestone spoke, plaza, and pier junction 100% clear of blocking posts.
    const { lamps, pairs } = computeParkStreetLampLayout(this.spokes, PARK_PLAZA_CIRCLES);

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
      this.collisionWorld.addCylinder(p.x, p.z, 0.24, 0, 4.4, true);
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
        Math.hypot(x, z) < 20 ||
        (Math.abs(x) < 12.2 && z > 13 && z < 69) ||
        (Math.abs(x) > 10 && Math.abs(x) < 66 && z > 52 && z < 86) || // Keep Parking Lots A & B and drives 100% clear of blocking trees
        (Math.abs(x) < 11.5 && z < -11 && z > -32) ||
        Math.hypot(x + 36, z - 18) < 15.5 ||
        Math.hypot(x + 28, z - 33) < 8.5 ||
        Math.hypot(x - 28, z - 33) < 8.5 ||
        Math.hypot(x + 23.2, z - 35.6) < 7.2 ||
        Math.hypot(x - 23.2, z - 35.6) < 7.2 ||
        Math.hypot(x + 22, z - 42) < 6.0 ||
        (x > -62 && x < -26 && z > -24 && z < 13) || // Expanded Bakunawa footprint
        Math.hypot(x + 39.5, z + 14.5) < 12.5 || // Unobstructed dramatic sightline apron in front of Bakunawa Dragon Head!
        Math.hypot(x + 37.9, z + 3.15) < 7.5 || // Bakunawa station
        Math.hypot(x + 29.1, z + 27.35) < 8.5 || // Expanded Sarimanok station
        (x > -55 && x < -11 && z > -47 && z < -25) || // Expanded Sarimanok flight corridor
        Math.hypot(x - 23, z + 38.5) < 10.5 || // Expanded Drop Tower
        Math.hypot(x - 20.14, z + 33.92) < 6.5 || // Drop Tower boarding arch
        (x > 32 && x < 65 && z > -36 && z < 4) || // Expanded Diwata Rapids canyon
        Math.hypot(x - 34.2, z + 18.0) < 7.5 || // Diwata boarding dock
        Math.hypot(x - 41, z - 18) < 12.5 || // Expanded Grand Carousel Pavilion
        Math.hypot(x - 17.2, z - 3.4) < 5.2 ||
        Math.hypot(x + 18.2, z - 2.2) < 5.2 ||
        Math.hypot(x - 51.6, z - 24.5) < 6.0 // Expanded Right Wing WC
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
      // Keep Back-of-House Solar Microgrid & Emergency UPS arrays free of shading trees
      for (let s = 0; s < SOLAR_EXCLUSIONS.length; s++) {
        const [sx, sz, sr] = SOLAR_EXCLUSIONS[s];
        if (Math.hypot(x - sx, z - sz) < sr) {
          return false;
        }
      }
      // Keep Instagrammable Tambayan lounges completely free of overlapping forest trees
      for (let tb = 0; tb < TAMBAYAN_EXCLUSIONS.length; tb++) {
        const [tx, tz, tr] = TAMBAYAN_EXCLUSIONS[tb];
        if (Math.hypot(x - tx, z - tz) < tr + 1.5) {
          return false;
        }
      }
      // Keep every cobblestone spoke, queue lane & restroom spur clear of obstructing trees
      for (let s = 0; s < this.spokes.length; s++) {
        const [x1, z1, x2, z2, w] = this.spokes[s];
        if (distToSegment(x, z, x1, z1, x2, z2) < w * 0.5 + 3.2) {
          return false;
        }
      }
      // Keep SLEX expressway, viaduct overpass, boulevards, parkway & suburban building plots clear
      if (!isUrbanFootprintClear(x, z, 2.2)) {
        return false;
      }
      return true;
    };

    // Keep the park interior wide-open and spacious: chop down ~90% of interior trees inside the walls
    // (leaving only a handful of wall-hugging corner shade accents) while keeping the lush outer Laguna forest!
    const trees: { x: number; y: number; z: number; s: number }[] = [];
    let interiorAccentCount = 0;
    const MAX_INTERIOR_ACCENT_TREES = 12;

    for (let i = 0; i < 2400 && trees.length < 210; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const d = 28 + Math.pow((i % 97) / 97, 0.72) * 102;
      const x = Math.cos(a) * d * 1.16;
      const z = Math.sin(a) * d * 0.96;
      if ((z > 52 && Math.abs(x) < 26) || !clear(x, z)) continue;

      const insideWalls = x > -66.5 && x < 67.5 && z > -49.5 && z < 52.5;
      if (insideWalls) {
        // Inside the security walls, ONLY allow sparse wall-hugging shade trees near the outer wall margins
        const nearWallEdge = Math.abs(x) > 56.5 || z < -42.5 || (z > 43.5 && Math.abs(x) > 30);
        if (!nearWallEdge || interiorAccentCount >= MAX_INTERIOR_ACCENT_TREES) continue;
        // Maintain generous 11m spacing between interior accent trees so sightlines stay wide open
        let tooClose = false;
        for (let k = 0; k < trees.length; k++) {
          if (Math.hypot(x - trees[k].x, z - trees[k].z) < 11.0) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;
        interiorAccentCount++;
      }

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
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.76,
    });
    applyTreeWindShader(perimSprigMat, this.windWeather.uniforms, {
      baseY: 0,
      heightSpan: 6.8,
      swayAmp: 0.42,
      flutterAmp: 0.14,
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
      trI.castShadow = true;
      trI.receiveShadow = true;
      caI.castShadow = true;
      caI.receiveShadow = true;
      // Solid volumetric canopies (caI) already cast complete lush tree shadows; skipping alpha-tested
      // double-sided sprigs in the shadow pass preserves 100% visual fidelity while cutting shadow GPU cost.
      spI.castShadow = false;
      spI.receiveShadow = true;
      const col = new THREE.Color();

      list.forEach((t, i) => {
        const idx = i + seedOffset;
        const leanX = (((idx * 37) % 11) - 5) * 0.011;
        const leanZ = (((idx * 53) % 11) - 5) * 0.011;
        // Taller, airier natural tree silhouette (slender trunk + graceful reach instead of squat puff)
        const widthScale = t.s * (0.86 + ((idx * 17) % 5) * 0.055);
        const heightScale = t.s * (1.02 + ((idx * 29) % 5) * 0.06);

        this._d.rotation.set(leanX, idx * 1.13, leanZ);
        this._d.position.set(t.x, t.y, t.z);
        this._d.scale.set(widthScale, heightScale, widthScale);
        this._d.updateMatrix();
        trI.setMatrixAt(i, this._d.matrix);
        caI.setMatrixAt(i, this._d.matrix);
        spI.setMatrixAt(i, this._d.matrix);

        const v = 0.80 + (idx % 6) * 0.072;
        const warmOlive = (idx % 4 === 0 ? 0.065 : idx % 3 === 0 ? 0.03 : -0.015) + hueShift;
        col.setRGB(
          (0.17 + warmOlive) * v,
          (0.45 + warmOlive * 0.42) * v,
          (0.18 - warmOlive * 0.28) * v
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
      villageAssets: this.parkVillageAssets,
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
    this.crowd = new ParkCrowdSystem(
      this.scene,
      this.gGold,
      this.gWht,
      Boolean(this.feastHallAssets?.solihiyaChair)
    );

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
      groundY: (x, z) => this.groundY(x, z),
      glow: (parent, x, y, z, s, mat, opt) => this.glow(parent, x, y, z, s, mat, opt),
      gGold: this.gGold,
      gEmer: this.gEmer,
      gCyan: this.gCyan,
      gFire: this.gFire,
      gWht: this.gWht,
      windUniforms: this.windWeather.uniforms,
      maxAniso: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()),
    });

    // Backup Solar Power Microgrid, LiFePO4 BESS Compound, Lot A/B Solar Parking Canopies & West Thrill Zone UPS
    this.solarGrid = buildSolarGenerators({
      scene: this.scene,
      collisionWorld: this.collisionWorld,
      groundY: (x, z) => this.groundY(x, z),
      glow: (parent, x, y, z, s, mat, opt) => this.glow(parent, x, y, z, s, mat, opt),
      gGold: this.gGold,
      gCyan: this.gCyan,
      gEmer: this.gEmer,
      maxAniso: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()),
    });

    // 6 Themed Filipino-Mythology Instagrammable Tambayans filling the wide-open park lawns
    this.tambayans = buildInstagramTambayans({
      scene: this.scene,
      collisionWorld: this.collisionWorld,
      tex: this.tex,
      groundY: (x, z) => this.groundY(x, z),
      glow: (parent, x, y, z, s, mat, opt) => this.glow(parent, x, y, z, s, mat, opt),
      gGold: this.gGold,
      gCyan: this.gCyan,
      gEmer: this.gEmer,
      gPurp: this.gPurp,
      gFire: this.gFire,
      uTimes: this.uTimes,
      regBump: (mat, base) => this.regBump(mat, base),
    });
  }

  private markDynamicObjects() {
    // Tag every animated, Eco-toggled, or runtime-updated subtree so static scene batching preserves 100% of behavior
    // and Pass 3 locally merges multi-part rigid ride assemblies into minimal draw calls
    this.bakunawa.cars.forEach((c) => markLocalBatchRoot(c));
    this.sarimanok.list.forEach((it) => {
      markLocalBatchRoot(it.mt);
      markLocalBatchRoot(it.sw);
      markLocalBatchRoot(it.lWing);
      markLocalBatchRoot(it.rWing);
      markLocalBatchRoot(it.tail);
      if (it.cableL) markDynamicSubtree(it.cableL);
      if (it.cableR) markDynamicSubtree(it.cableR);
      if (it.cableC) markDynamicSubtree(it.cableC);
      if (it.drumL) markLocalBatchRoot(it.drumL);
      if (it.drumR) markLocalBatchRoot(it.drumR);
      if (it.latchL) markLocalBatchRoot(it.latchL);
      if (it.latchR) markLocalBatchRoot(it.latchR);
      if (it.harnessL) markLocalBatchRoot(it.harnessL);
      if (it.harnessR) markLocalBatchRoot(it.harnessR);
      if (it.hangingFish) markLocalBatchRoot(it.hangingFish);
      if (it.wheels) {
        for (let w = 0; w < it.wheels.length; w++) markLocalBatchRoot(it.wheels[w]);
      }
    });
    markLocalBatchRoot(this.tower.gond);
    markLocalBatchRoot(this.tower.innerCarriage);
    markLocalBatchRoot(this.tower.catchCar);
    this.tower.cables.forEach((c) => markDynamicSubtree(c));
    this.tower.sheaves.forEach((s) => markDynamicSubtree(s));
    this.tower.beacons.forEach((b) => markDynamicSubtree(b));
    this.diwata.list.forEach((it) => markLocalBatchRoot(it.m));
    this.diwataRuntime?.markDynamic();
    markLocalBatchRoot(this.carousel.tt);
    markLocalBatchRoot(this.sunriseSolarRing);
    markDynamicSubtree(this.mascot?.group);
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
    this.solarGrid?.markDynamic();
    this.sarimanokStation?.markDynamic();
    this.tambayans?.markDynamic();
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

    if ((!this.ticketBooth && !this.mascot) || this.mode === 'pov' || this.guideOpen || !this.camera) return;
    const now = performance.now();
    if (now - this.lastHoverCheck < 55) return;
    this.lastHoverCheck = now;

    this.pointerNdc.set(this._mouse.x, this._mouse.y);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const ticketHits = this.ticketBooth
      ? this.raycaster.intersectObjects(this.ticketBooth.clickTargets, false)
      : [];
    const mascotHits = this.mascot
      ? this.raycaster.intersectObjects(this.mascot.clickTargets, false)
      : [];

    if (ticketHits.length > 0) {
      const idx = (ticketHits[0].object.userData.kioskIndex as 0 | 1 | undefined) ?? 0;
      this.ticketBooth?.setHovered(idx);
      this.mascot?.setHovered(false);
      this.dom.viewport.style.cursor = 'pointer';
    } else if (mascotHits.length > 0) {
      this.ticketBooth?.setHovered(-1);
      this.mascot?.setHovered(true);
      this.dom.viewport.style.cursor = 'pointer';
    } else {
      this.ticketBooth?.setHovered(-1);
      this.mascot?.setHovered(false);
      this.dom.viewport.style.cursor = '';
    }
  }

  private handlePointerDown(e: PointerEvent) {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  }

  private handlePointerUp(e: PointerEvent) {
    if ((!this.ticketBooth && !this.mascot) || this.mode === 'pov' || this.guideOpen || !this.camera) return;
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (moved > 6) return;

    const rect = this.dom.viewport.getBoundingClientRect();
    this.pointerNdc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    if (this.ticketBooth) {
      const hits = this.raycaster.intersectObjects(this.ticketBooth.clickTargets, false);
      if (hits.length > 0) {
        this.cb.onTicketBoothClick?.();
        return;
      }
    }
    if (this.mascot) {
      const mHits = this.raycaster.intersectObjects(this.mascot.clickTargets, false);
      if (mHits.length > 0) {
        this.triggerMascotGreet();
        this.cb.onMascotClick?.();
      }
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

  public setSuspended(suspended: boolean) {
    if (this.suspended === suspended) return;
    this.suspended = suspended;
    if (suspended) {
      if (this.frameId) {
        cancelAnimationFrame(this.frameId);
        this.frameId = 0;
      }
      this.player?.exitPointerLock();
    } else if (!this.disposed && !this.contextLost && !this.pageHidden && this.initComplete) {
      this.lastFrameMs = performance.now();
      this.animate();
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

  public leavePlayerRideOrQueue() {
    this.player?.leaveRideOrQueue();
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
    this.sunriseHub?.setGlowsVisible(this.glowsVisible, eco);
    this.feastHall?.setGlowsVisible(this.glowsVisible, eco);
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
    this.mascot?.setEco(eco);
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
    this.sunriseHub?.setGlowsVisible(visible, this.eco);
    this.feastHall?.setGlowsVisible(visible, this.eco);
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
    this.sunriseHub?.setMood(mood);
    this.feastHall?.setMood(mood);
    this.mascot?.setMood(mood);
    // Sync Welcome Arch gateway, guardian uplights, volumetric cones & subtle bounce to match active park mood
    const archMoodHex = mood === 'golden' ? 0xffb868 : mood === 'starlight' ? 0xc2d8ff : 0xffd28a;
    const archMoodInt = mood === 'golden' ? 14.5 : mood === 'starlight' ? 15.5 : 16.5;
    this.archRoosterBaseIntensity = archMoodInt;
    for (let i = 0; i < this.archRoosterLights.length; i++) {
      this.archRoosterLights[i].color.setHex(archMoodHex);
      this.archRoosterLights[i].intensity = archMoodInt;
    }
    if (this.archUplightBeamMat) {
      this.archUplightBeamMat.uniforms.uColor.value.setHex(
        mood === 'golden' ? 0xffc06e : mood === 'starlight' ? 0xb4d0ff : 0xffcc78
      );
      this.archUplightBeamMat.uniforms.uOpacity.value =
        mood === 'golden' ? 0.24 : mood === 'starlight' ? 0.34 : 0.28;
    }
    const bounceHex = mood === 'golden' ? 0xffcc8c : mood === 'starlight' ? 0x9cb9e8 : 0xffe2bc;
    const bounceInt = mood === 'golden' ? 0.16 : mood === 'starlight' ? 0.13 : 0.16;
    for (let i = 0; i < this.archRoosterMaterials.length; i++) {
      this.archRoosterMaterials[i].emissive.setHex(bounceHex);
      this.archRoosterMaterials[i].emissiveIntensity = bounceInt;
    }
    if (this.archGatewayLight) {
      this.archGatewayBaseIntensity = mood === 'golden' ? 9.5 : mood === 'starlight' ? 14.5 : 12.0;
      this.archGatewayLight.color.setHex(
        mood === 'golden' ? 0xffa84c : mood === 'starlight' ? 0xffc66e : 0xffb958
      );
      this.archGatewayLight.intensity = this.archGatewayBaseIntensity;
    }
    const marqueeInt = mood === 'golden' ? 6.2 : mood === 'starlight' ? 13.5 : 10.5;
    for (let i = 0; i < this.archMarqueeLights.length; i++) {
      this.archMarqueeLights[i].intensity = marqueeInt;
      this.archMarqueeLights[i].color.setHex(mood === 'starlight' ? 0xffd68e : 0xffca78);
    }
    const orbInt = mood === 'golden' ? 0.95 : mood === 'starlight' ? 2.15 : 1.55;
    for (let i = 0; i < this.archOrbGlowMats.length; i++) {
      this.archOrbGlowMats[i].emissiveIntensity = orbInt;
    }
    const coveInt = mood === 'golden' ? 0.85 : mood === 'starlight' ? 2.25 : 1.65;
    for (let i = 0; i < this.archCoveGlowMats.length; i++) {
      this.archCoveGlowMats[i].emissiveIntensity = coveInt;
    }
    const letterInt = mood === 'golden' ? 0.14 : mood === 'starlight' ? 0.52 : 0.34;
    for (let i = 0; i < this.archLetterMats.length; i++) {
      this.archLetterMats[i].emissiveIntensity = letterInt;
    }
    // Sync Bakunawa dragon tunnel volcanic & sculptural lighting to active park mood
    const bakFaceHex = mood === 'golden' ? 0xffb65e : mood === 'starlight' ? 0xff8d42 : 0xffa852;
    this.bakunawaLightBase =
      mood === 'golden'
        ? { mouth: 21.0, throat: 26.0, exit: 14.5, face: 16.0 }
        : mood === 'starlight'
          ? { mouth: 27.0, throat: 32.0, exit: 18.5, face: 25.0 }
          : { mouth: 24.0, throat: 28.0, exit: 16.0, face: 22.0 };
    if (this.bakunawaFaceKeyLight) {
      this.bakunawaFaceKeyLight.color.setHex(bakFaceHex);
      this.bakunawaFaceKeyLight.intensity = this.bakunawaLightBase.face;
    }
    if (this.bakunawaMouthLight) {
      this.bakunawaMouthLight.intensity = this.bakunawaLightBase.mouth;
    }
    if (this.bakunawaThroatLight) {
      this.bakunawaThroatLight.intensity = this.bakunawaLightBase.throat;
    }
    if (this.bakunawaExitLight) {
      this.bakunawaExitLight.intensity = this.bakunawaLightBase.exit;
    }
    const bakEnvMul = mood === 'golden' ? 1.22 : mood === 'starlight' ? 0.95 : 1.15;
    for (let i = 0; i < this.bakunawaExteriorMaterials.length; i++) {
      const m = this.bakunawaExteriorMaterials[i];
      m.envMapIntensity = m.name === 'Mat_Bakunawa_Head' ? bakEnvMul : bakEnvMul * 0.8;
    }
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

  public triggerMascotGreet() {
    if (!this.initComplete) return;
    this.mascot?.triggerGreet();
    this.audioCelebrationPulse = 1.0;
  }

  public triggerTurnstileLane(laneIndex: number) {
    if (!this.initComplete) return;
    this.ticketBooth?.triggerTurnstile(laneIndex, true);
    this.audioCelebrationPulse = Math.max(this.audioCelebrationPulse, 0.78);
  }

  /**
   * Unlocks the brass turnstile gates and optionally glides the camera smoothly
   * through the turnstiles beneath Tarangkahan ng San Pedro.
   */
  public triggerPlayerGatePass(startGlide = false) {
    if (!this.initComplete) return;
    this.ticketBooth?.triggerPlayerGateUnlock();
    this.audioCelebrationPulse = 1.0;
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
    if (this.disposed || this.contextLost || this.pageHidden || this.suspended) return;

    const frameNow = performance.now();
    const dt = Math.min((frameNow - this.lastFrameMs) * 0.001, 0.05);
    this.lastFrameMs = frameNow;
    this.elapsedSec += dt;
    const t = this.elapsedSec;

    for (const u of this.uTimes) u.value = t;
    this.windWeather.update(t, dt, this.scene, this.duskKey, true);
    if (this.sunriseSolarRing) this.sunriseSolarRing.rotation.z = t * 0.18;
    this.sunriseHub?.update?.(t);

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
    const shadowTick =
      isLockedUltra ||
      (isUltra ? (this.frameTick & 1) === 0 : this.frameTick % 3 === 0 || this.frameTick <= 2);
    const ambientDt = isLockedUltra ? dt : dt * 2;

    // Stagger secondary ambient animations at 30Hz in Eco/High, or full 60Hz in Ultra 4K
    if (evenFrame || this.frameTick <= 2) {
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
      // Subtle organic architectural breathing on the Welcome Arch gateway & rooster uplights
      if (this.archGatewayLight) {
        this.archGatewayLight.intensity =
          this.archGatewayBaseIntensity * (0.96 + 0.04 * Math.sin(t * 1.35));
      }
      for (let i = 0; i < this.archRoosterLights.length; i++) {
        this.archRoosterLights[i].intensity =
          this.archRoosterBaseIntensity * (0.95 + 0.05 * Math.sin(t * 1.6 + i * 1.4));
      }
      // Organic volcanic fire flicker & train-passage inferno boost on Bakunawa dragon tunnel
      if (this.bakunawaMouthLight || this.bakunawaThroatLight) {
        const bU = this.bakunawa?.p ?? 0;
        const trainProximity =
          bU >= 0.78 && bU <= 0.95
            ? Math.sin(((bU - 0.78) / 0.17) * Math.PI)
            : 0;
        const surge = 1.0 + trainProximity * 0.38;
        const f1 = Math.sin(t * 4.2) * 0.11 + Math.sin(t * 8.7 + 1.2) * 0.05;
        const f2 = Math.sin(t * 3.5 + 2.1) * 0.12 + Math.cos(t * 7.3) * 0.05;
        if (this.bakunawaMouthLight) {
          this.bakunawaMouthLight.intensity = this.bakunawaLightBase.mouth * (1.0 + f1) * surge;
        }
        if (this.bakunawaThroatLight) {
          this.bakunawaThroatLight.intensity = this.bakunawaLightBase.throat * (1.0 + f2) * surge;
        }
        if (this.bakunawaExitLight) {
          this.bakunawaExitLight.intensity =
            this.bakunawaLightBase.exit * (1.0 + f1 * 0.8) * (1.0 + trainProximity * 0.25);
        }
        if (this.bakunawaFaceKeyLight) {
          this.bakunawaFaceKeyLight.intensity =
            this.bakunawaLightBase.face * (0.95 + 0.05 * Math.sin(t * 2.1) + trainProximity * 0.14);
        }
        const lavaEm = (2.25 + Math.sin(t * 2.8) * 0.35) * (1.0 + trainProximity * 0.22);
        for (let i = 0; i < this.bakunawaLavaMaterials.length; i++) {
          this.bakunawaLavaMaterials[i].emissiveIntensity = lavaEm;
        }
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

    // Hold any ride safely stopped at 0 km/h while the Walk Mode player is climbing aboard
    const boardingControl =
      this.mode === 'walk' && this.player?.isActive()
        ? this.player.getBoardingControl()
        : this._idleBoardingControl;
    this.ridePhysics.setBoardingControl(boardingControl.holdRide, boardingControl.waitingFrontRide);

    // Unified Sub-Stepped Ride Physics (Gravity, Inertia, Pendulums, Buoyancy & Solid Collisions)
    const phys = this.ridePhysics.update(dt, t, this.windWeather.getNormalizedWind());

    // Blender-Sculpted Gintong Tandang (Manok) Coaster Train, Eclipse Monument, Station Air-Gates & Dynamic Lighting
    if (this.bakunawaEnhancements) {
      const bSpeedNorm = THREE.MathUtils.clamp(phys.bakunawaKmh / 90, 0, 1);
      this.bakunawaEnhancements.update(
        t,
        dt,
        bSpeedNorm,
        phys.bakunawaPhase,
        phys.bakunawaG,
        phys.bakunawaActionIntensity
      );
    }

    // Bespoke Capiz-Parol & Clockwork Carousel mechanical gear, astrolabe, rocker & Kulintang organ sync
    this.carouselPavilion?.update(
      t,
      phys.carouselAngle,
      phys.carouselCamPhase,
      phys.carouselSpinNorm,
      phys.carouselStopped
    );

    // Agos ng Diwata Rapids: waterfalls, boulders, foam collars, lilies, fireflies & dynamic splash/mist particles
    if (this.diwataRuntime) {
      this.diwataRuntime.update(t, dt, phys.diwataSplashes, phys.diwataSplashCount);
    }

    // Realistic Animated Boarding/Offloading Stopper Boom, Safety Gates & Dispatch Signal Beacon on Diwata Dock!
    if (this.diwataStopperArm || this.diwataGateL || this.diwataSignalMat) {
      const dStatus = this.ridePhysics.getRideCycleInfo('diwata');
      const isDockingOrBoarding = dStatus.isBoardingNow;
      const isFullyStopped = dStatus.isStoppedAtStation;
      // Lower pneumatic stopper boom across channel during docking/boarding (0 rad), raise cleanly out of water during rapids flow (+0.96 rad)
      const targetStopper = isDockingOrBoarding ? 0.0 : 1.0;
      const targetGate = isFullyStopped ? 1.0 : 0.0;
      const kAnim = Math.min(1, dt * 4.5);
      this.diwataStopperOpen += (targetStopper - this.diwataStopperOpen) * kAnim;
      this.diwataGateOpen += (targetGate - this.diwataGateOpen) * kAnim;
      if (this.diwataStopperArm) {
        this.diwataStopperArm.rotation.x = this.diwataStopperOpen * 0.96;
      }
      if (this.diwataGateL) {
        this.diwataGateL.rotation.y = this.diwataGateOpen * 1.18;
      }
      if (this.diwataGateR) {
        this.diwataGateR.rotation.y = -this.diwataGateOpen * 1.18;
      }
      if (this.diwataSignalMat) {
        if (isFullyStopped) {
          this.diwataSignalMat.color.setHex(0x2cf57a);
          this.diwataSignalMat.emissive.setHex(0x1ee66b);
          this.diwataSignalMat.emissiveIntensity = 1.9 + Math.sin(t * 4.0) * 0.25;
        } else if (isDockingOrBoarding || dStatus.phaseLabel.includes('LAUNCHING')) {
          this.diwataSignalMat.color.setHex(0xffbe3b);
          this.diwataSignalMat.emissive.setHex(0xff9f1a);
          this.diwataSignalMat.emissiveIntensity = 1.7 + Math.sin(t * 7.0) * 0.4;
        } else {
          this.diwataSignalMat.color.setHex(0xf24444);
          this.diwataSignalMat.emissive.setHex(0xd62424);
          this.diwataSignalMat.emissiveIntensity = 1.45;
        }
      }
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

    // Full-rate 60Hz updates for Twin Entrance Fountains, droplets, steam, sculptures, buntings, fireflies & pass-scanner turnstiles
    this.infill?.update(t, dt, this.eco);
    let walkPlayerPos: THREE.Vector3 | null = null;
    if (this.mode === 'walk' && this.player?.isActive()) {
      walkPlayerPos = this.player.getPosition(this._v0);
    }
    this.ticketBooth?.update(t, dt, walkPlayerPos);

    // Sarimanok Synchronized 4-Bay Vertical Sky-Winch Boarding Station: cradles, air-gates, load bridges & docking beacons
    const wTel = this._sarWinchTelemetry;
    wTel.dropNorm = phys.sarimanokWinchDropNorm;
    wTel.moving = phys.sarimanokWinchMoving;
    wTel.aligning = phys.sarimanokAligning;
    wTel.cradleClamped = phys.sarimanokCradleClamped;
    wTel.gatesOpen = phys.sarimanokGatesOpen;
    wTel.securing = phys.sarimanokSecuring;
    this.sarimanokStation?.update(t, dt, phys.sarimanokStopped, wTel);

    // Staggered 30Hz ambient park life updates in Eco/High, or full 60Hz in Ultra 4K
    if (evenFrame || this.frameTick <= 2) {
      this.fauna?.update(t, ambientDt, this.eco, this.collisionWorld);
    }
    if (oddFrame || this.frameTick <= 2) {
      this.suburbanHorizon?.update(t, ambientDt, this.eco);
      this.gatesParking?.update(t, ambientDt, this.eco);
      this.solarGrid?.update(t, ambientDt, this.eco);
      this.tambayans?.update(t, ambientDt, this.eco);
    }

    // Articulated Park Guests, Autonomous Interactions, Ticket Window Payments, Mascot Selfies & Live Ride Boarding Handoffs
    const allRideBoardingFlags = this.ridePhysics.getAllBoardingFlags();
    this.crowd.update(
      dt,
      t,
      allRideBoardingFlags,
      this.collisionWorld,
      this._crowdTicketCb,
      this.ridePassengers ?? undefined
    );

    // Live boarding beacons & entry mats at all 5 ride queues
    const activeWalkRide = this.mode === 'walk' ? this.player?.getActiveRideActivity() : null;
    this.rideQueueStations?.update(t, activeWalkRide?.rideId ?? null, allRideBoardingFlags);

    // Lively per-frame animation & friendly look-at tracking for Sari the young Sarimanok mascot
    if (this.mascot) {
      let focus: THREE.Vector3 | null = null;
      if (this.mode === 'walk' && this.player?.isActive()) {
        this.player.getPosition(this._v0);
        this._v0.y += 1.52;
        focus = this._v0;
      } else if (this.camera) {
        focus = this.camera.position;
      }
      this.mascot.update(t, dt, focus);
    }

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
    const exploreCamDist =
      this.mode === 'explore'
        ? this.camera.position.distanceTo(this.controls.target)
        : 60;
    const atm = this.windWeather.getAtmosphereState();
    const shadowMoved = this.cinematicLighting.update(
      t,
      dt,
      atm.keyScale,
      atm.fogDensity,
      atm.fogColor,
      this.mode === 'walk' || this.mode === 'explore' ? this.lightFocusPos : null,
      this.mode === 'walk',
      exploreCamDist,
      this.camera.position.y
    );
    // Update Hybrid Hero + Zone THREE.LOD streaming & horizon-fog glow attenuation
    this.worldLod.update(this.camera, this.eco);
    // Smooth 30Hz animated shadows when close up in Walk/Explore (e.g. near Sari waving/hopping),
    // 20Hz in High overview, 30Hz in Smart 4K, or 60Hz in Locked Ultra
    const closeHeroShadowTick = (this.mode === 'walk' || exploreCamDist < 28) && evenFrame;
    if (this.renderer.shadowMap.enabled && (shadowTick || closeHeroShadowTick || shadowMoved)) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    // Decay mascot/turnstile celebration swell smoothly
    if (this.audioCelebrationPulse > 0) {
      this.audioCelebrationPulse = Math.max(0, this.audioCelebrationPulse - dt * 0.42);
    }

    // Throttled (~120ms) zero-GC camera + live 3D ride/motion action snapshot for dynamic park audio mixing
    if (this.cb.onSpatialAudioSample && frameNow - this.lastAudioSampleMs >= 120) {
      const sampleDt =
        this.lastAudioSampleMs === -Infinity
          ? 0.12
          : Math.max(0.05, (frameNow - this.lastAudioSampleMs) * 0.001);
      this.lastAudioSampleMs = frameNow;
      const s = this.audioSampleScratch;
      const cx = this.camera.position.x;
      const cy = this.camera.position.y;
      const cz = this.camera.position.z;

      let camSpeedMps = 0;
      if (this.audioHasPrevCam) {
        camSpeedMps =
          Math.hypot(cx - this.audioPrevCamX, cy - this.audioPrevCamY, cz - this.audioPrevCamZ) /
          sampleDt;
      }
      this.audioPrevCamX = cx;
      this.audioPrevCamY = cy;
      this.audioPrevCamZ = cz;
      this.audioHasPrevCam = true;

      s.camX = cx;
      s.camY = cy;
      s.camZ = cz;
      const walkRidingId =
        this.mode === 'walk' && activeWalkRide?.activity === 'riding' && activeWalkRide.rideId
          ? activeWalkRide.rideId
          : null;
      s.activePovRide = this.mode === 'pov' ? this.povRide : (walkRidingId ?? 'none');
      s.bakunawaAction = phys.bakunawaActionIntensity;
      s.bakunawaLiftTension =
        phys.bakunawaPhase === 'LIFT CHAIN' || phys.bakunawaPhase === 'BOARDING' ? 1.0 : 0.0;
      s.sarimanokAction = phys.sarimanokActionIntensity;
      s.towerAction = phys.towerActionIntensity;
      s.towerSuspense =
        phys.towerLbl === 'SUMMIT HOLD!'
          ? 1.0
          : phys.towerLbl === 'ASCENDING' && this.tower.h > 24.5
            ? THREE.MathUtils.clamp((this.tower.h - 24.5) / 8.0, 0, 0.55)
            : 0.0;
      s.diwataAction = THREE.MathUtils.clamp(
        phys.diwataTurbulence * 0.65 +
          phys.diwataBump * 0.85 +
          (phys.diwataSplashCount > 0 ? 0.35 : 0),
        0,
        1
      );
      s.carouselSpinNorm = phys.carouselSpinNorm;
      s.cameraSpeedNorm = THREE.MathUtils.clamp((camSpeedMps - 1.2) / 12.0, 0, 1);
      s.celebrationPulse = this.audioCelebrationPulse;

      if (rideThrills) {
        s.hasLiveVehicles = true;
        s.bakunawaX = rideThrills.bakunawa.pos.x;
        s.bakunawaY = rideThrills.bakunawa.pos.y;
        s.bakunawaZ = rideThrills.bakunawa.pos.z;
        s.sarimanokX = rideThrills.sarimanok.pos.x;
        s.sarimanokY = rideThrills.sarimanok.pos.y;
        s.sarimanokZ = rideThrills.sarimanok.pos.z;
        s.towerX = rideThrills.tower.pos.x;
        s.towerY = rideThrills.tower.pos.y;
        s.towerZ = rideThrills.tower.pos.z;
        s.diwataX = rideThrills.diwata.pos.x;
        s.diwataY = rideThrills.diwata.pos.y;
        s.diwataZ = rideThrills.diwata.pos.z;
      } else {
        s.hasLiveVehicles = false;
      }
      this.cb.onSpatialAudioSample(s, frameNow);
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

  /** Captures a crisp PNG snapshot of the current 3D camera view and triggers a browser download. */
  public captureSnapshotPng(filename = 'tandang-mythos-snapshot.png'): void {
    if (!this.renderer || !this.scene || !this.camera || this.disposed) return;
    this.renderer.render(this.scene, this.camera);
    const dataUrl = this.renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  /** Exports the live 3D park scene as a binary .GLB file (lazy-loads Three.js GLTFExporter). */
  public async exportSceneGlb(filename = 'tandang-mythos-park.glb'): Promise<void> {
    if (!this.scene || this.disposed) return;
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
    const exporter = new GLTFExporter();
    const result = await exporter.parseAsync(this.scene, { binary: true });
    if (!(result instanceof ArrayBuffer)) return;
    const blob = new Blob([result], { type: 'model/gltf-binary' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  public dispose() {
    this.disposed = true;
    this.initComplete = false;
    this.player?.dispose();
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
            if (std.normalMap) std.normalMap.dispose();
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
    resetSunriseHubCaches();
    resetFeastHallCaches();
    resetSarimanokMascotCaches();
    resetCarouselMenagerieCaches();
    resetSolarGeneratorCaches();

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
