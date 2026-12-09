import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LightingMood } from '../utils/uiState';
import {
  createRealisticPalmGeometries,
  getTreeBarkTextures,
  getTreeFoliageTextures,
} from './RealisticTreeBuilder';
import { markEcoDetail } from './SceneOptimizer';
import { applyTreeWindShader, type WindUniforms } from './WindWeatherSystem';
import type { FeastHallBlenderAssets } from './SarimanokModelLoader';

export interface SunriseCrestStallSpec {
  id:
    | 'ihawan_lechon'
    | 'palayok_halohalo'
    | 'sisig_bulalo'
    | 'seafood_paluto'
    | 'street_grill'
    | 'merienda_drinks';
  title: string;
  subtitle: string;
  // Ground bay footprint (solid up to y = 2.92m, completely clear for mezzanine walkers at y = 3.10m)
  bayMinX: number;
  bayMaxX: number;
  bayMinZ: number;
  bayMaxZ: number;
  // Counter placement & orientation (faces customer side along local +Z)
  counterX: number;
  counterZ: number;
  yaw: number;
  counterW: number;
  counterD: number;
  // Signboard marquee palette (matching Option 4: Sunrise Crest vibrant fiesta signage)
  signBgTop: string;
  signBgBot: string;
  signText: string;
  signBorder: string;
  awningColorA: number;
  awningColorB: number;
  frontSignFace: '+Z' | '+X' | '-X';
}

/**
 * Shared architectural specification for the Option 4: "Sunrise Crest" Dap-ay Feast Hall
 * & Two-Tier Open-Air Filipino Festival Market:
 * - Sculpted 11-Blade Radial Sunburst Fan Crown + Glowing Hammered-Brass Half-Sun Hub
 * - Twin Flanking Cantilevered Slatted Timber Wing Canopies pitched upward toward the sunburst
 * - Walkable U-Shaped Second-Tier Mezzanine Viewing Deck (y = 3.10m) with Sunset Bar & Lounge
 * - Walkable NW Exterior Timber-and-Stone Staircase (0.025m -> 3.10m)
 * - 6 Illuminated Open-Front Ground-Level Palengke Food Stalls framing a wide 4.50m Central Portal
 * - Multi-Colored Instanced Filipino Fiesta Banderitas Bunting, Floating Capiz Lanterns,
 *   4 Heritage Wrought-Iron Lamp Posts, 2 Framing Tropical Palm Trees & Unified Terracotta Courtyard
 *
 * Single source of truth across FeastHallBuilder, FeastHallFoodBuilder, CollisionSystem,
 * ParkCrowdSystem, Walk Mode elevation sampling, and automated unit tests.
 */
export const FEAST_HALL_SPEC = {
  // Unified expanded warm patterned terracotta-limestone courtyard paving centered on Central Plaza (0, 0)
  courtyardPad: {
    minX: -8.8,
    maxX: 8.8,
    minZ: -7.2,
    maxZ: 9.6,
    floorY: 0.025,
    rampMargin: 0.3,
  },
  // Open central fiesta portal leading straight through to Sunrise Hub Pavilion
  centralPortalHalfWidth: 2.55,
  // Corner utility/prep enclosures anchoring NW & NE outer corners cleanly under the mezzanine
  cornerPantries: [
    { id: 'nw_pantry', minX: -8.72, maxX: -6.3, minZ: -7.08, maxZ: -3.1, height: 3.05 },
    { id: 'ne_pantry', minX: 6.3, maxX: 8.72, minZ: -7.08, maxZ: -3.1, height: 3.05 },
  ] as readonly {
    id: string;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    height: number;
  }[],
  // 6 Expanded Open-Front Illuminated Ground-Level Palengke Stalls nested directly beneath the U-Mezzanine
  stalls: [
    {
      id: 'ihawan_lechon',
      title: 'IHAWAN & LECHON',
      subtitle: 'Charcoal Pit & Chicken Inasal',
      bayMinX: -6.3,
      bayMaxX: -2.55,
      bayMinZ: -7.08,
      bayMaxZ: -3.2,
      counterX: -4.425,
      counterZ: -3.65,
      yaw: 0,
      counterW: 3.4,
      counterD: 0.82,
      signBgTop: '#F8D246',
      signBgBot: '#D89B14',
      signText: '#3A1908',
      signBorder: '#FFF4B8',
      awningColorA: 0xb8361c,
      awningColorB: 0xf4e3b8,
      frontSignFace: '+Z',
    },
    {
      id: 'palayok_halohalo',
      title: 'PALAYOK & HALO-HALO',
      subtitle: 'Sinigang, Adobo & Bilao',
      bayMinX: 2.55,
      bayMaxX: 6.3,
      bayMinZ: -7.08,
      bayMaxZ: -3.2,
      counterX: 4.425,
      counterZ: -3.65,
      yaw: 0,
      counterW: 3.4,
      counterD: 0.82,
      signBgTop: '#FBF1D6',
      signBgBot: '#DFC086',
      signText: '#4D1B14',
      signBorder: '#B87C28',
      awningColorA: 0x8f2820,
      awningColorB: 0xf5e8cc,
      frontSignFace: '+Z',
    },
    {
      id: 'sisig_bulalo',
      title: 'SISIG & BULALO',
      subtitle: 'Sizzling Cast-Iron & Broth',
      bayMinX: -8.72,
      bayMaxX: -6.4,
      bayMinZ: -2.9,
      bayMaxZ: 2.25,
      counterX: -6.86,
      counterZ: -0.325,
      yaw: Math.PI / 2,
      counterW: 3.45,
      counterD: 0.82,
      signBgTop: '#C93824',
      signBgBot: '#8A1C12',
      signText: '#FFF3CC',
      signBorder: '#F2C14E',
      awningColorA: 0x2a663c,
      awningColorB: 0xf2e4c2,
      frontSignFace: '+X',
    },
    {
      id: 'seafood_paluto',
      title: 'SEAFOOD PALUTO',
      subtitle: 'Fresh Bangus, Prawns & Pusit',
      bayMinX: -8.72,
      bayMaxX: -6.4,
      bayMinZ: 2.4,
      bayMaxZ: 7.55,
      counterX: -6.86,
      counterZ: 4.975,
      yaw: Math.PI / 2,
      counterW: 3.45,
      counterD: 0.82,
      signBgTop: '#33D4E0',
      signBgBot: '#1393AD',
      signText: '#FFFFFF',
      signBorder: '#C6FAFF',
      awningColorA: 0x267a44,
      awningColorB: 0xd9a838,
      frontSignFace: '+X',
    },
    {
      id: 'street_grill',
      title: 'KWEK-KWEK & GRILL',
      subtitle: 'Isaw, BBQ & Street Skewers',
      bayMinX: 6.4,
      bayMaxX: 8.72,
      bayMinZ: -2.9,
      bayMaxZ: 2.25,
      counterX: 6.86,
      counterZ: -0.325,
      yaw: -Math.PI / 2,
      counterW: 3.45,
      counterD: 0.82,
      signBgTop: '#F5B832',
      signBgBot: '#D17C14',
      signText: '#3A1408',
      signBorder: '#FFE9A8',
      awningColorA: 0xc23c1c,
      awningColorB: 0xf5e6c8,
      frontSignFace: '-X',
    },
    {
      id: 'merienda_drinks',
      title: 'SAMALAMIG & KAKANIN',
      subtitle: 'Buko, Sorbetes & Bibingka',
      bayMinX: 6.4,
      bayMaxX: 8.72,
      bayMinZ: 2.4,
      bayMaxZ: 7.55,
      counterX: 6.86,
      counterZ: 4.975,
      yaw: -Math.PI / 2,
      counterW: 3.45,
      counterD: 0.82,
      signBgTop: '#F05324',
      signBgBot: '#B82012',
      signText: '#FFF8DF',
      signBorder: '#FFD266',
      awningColorA: 0xc43018,
      awningColorB: 0xf4b23c,
      frontSignFace: '-X',
    },
  ] as readonly SunriseCrestStallSpec[],
  // Walkable Expanded U-Shaped Second-Tier Mezzanine Viewing Deck (y = 3.25m, 17.52m wide!)
  mezzanine: {
    floorY: 3.25,
    outerMinX: -8.76,
    outerMaxX: 8.76,
    outerMinZ: -7.12,
    outerMaxZ: 7.65,
    // Widened 12.60m inner courtyard cutout overlooking the 8 grand banquet tables below
    innerMinX: -6.3,
    innerMaxX: 6.3,
    innerMinZ: -3.05,
    railHeight: 1.02,
    railThickness: 0.14,
    // Staircase top-landing opening along the NW outer West rail (1.55m wide, cleanly inside plaza ring!)
    stairPortalMinZ: -5.1,
    stairPortalMaxZ: -3.55,
    // Canopy underside clear height above ground
    canopyOuterY: 6.15,
    canopyInnerY: 6.72,
    // Front-center Z coordinate where the 11-Blade Sunrise Crest unites the grand front gable
    crestZ: 7.42,
    // Structural upper canopy columns rising cleanly from expanded mezzanine deck
    canopyPosts: [
      [-8.62, -6.98],
      [-6.45, -6.9],
      [6.45, -6.9],
      [8.62, -6.98],
      [-8.62, -3.2],
      [-6.45, -3.2],
      [6.45, -3.2],
      [8.62, -3.2],
      [-8.62, 2.2],
      [-6.45, 2.2],
      [6.45, 2.2],
      [8.62, 2.2],
      [-8.62, 7.48],
      [-6.45, 7.48],
      [6.45, 7.48],
      [8.62, 7.48],
    ] as readonly [number, number][],
    canopyPostRadius: 0.13,
    // North-center Sunset Bar tucked along the rear North rail beneath the completed two-tier roof
    sunsetBar: {
      cx: 0,
      cz: -6.38,
      width: 3.8,
      depth: 0.78,
      height: 1.04,
    },
    // 8 Proportional Mezzanine Café High-Top Tables (1.04m diameter! 2 West, 2 East, 4 North Sunset Terrace)
    highTopTables: [
      [-6.96, -0.55],
      [-6.96, 4.65],
      [6.96, -0.55],
      [6.96, 4.65],
      [-4.2, -6.08],
      [4.2, -6.08],
      [-7.15, -6.08],
      [7.15, -6.08],
    ] as readonly [number, number][],
    highTopRadius: 0.52,
    highTopHeight: 0.94,
  },
  // Grounded Walkable NW Exterior Timber-and-Stone Staircase (0.025m -> 3.25m, 3.25m inside Central Plaza ring!)
  rooftopStair: {
    minX: -9.96,
    maxX: -8.78,
    wallOuterX: -10.08,
    landingMinZ: -5.1,
    topRunZ: -3.55,
    startZ: 0.25,
    entryRampEndZ: 0.65,
    stepCount: 19,
    bottomY: 0.025,
    topY: 3.25,
  },
  // Front heritage lamp posts & front palm trees removed for grand unobstructed ceremonial approach & wider courtyard
  heritageLamps: [] as readonly [number, number][],
  lampPostRadius: 0.18,
  frontPalms: [] as readonly [number, number][],
  palmPlanterRadius: 0.52,
  // Grand proportional dining-table dimensions (1.88m diameter, 0.76m height) matched to 32 solihiya chairs & diners
  tableTopY: 0.76,
  tableRadius: 0.94,
} as const;

/** Helper: checks whether (x, z) lies on the walkable U-shaped Sunrise Crest mezzanine deck. */
export function isOnSunriseCrestMezzanine(x: number, z: number, margin = 0): boolean {
  const m = FEAST_HALL_SPEC.mezzanine;
  const inOuter =
    x >= m.outerMinX - margin &&
    x <= m.outerMaxX + margin &&
    z >= m.outerMinZ - margin &&
    z <= m.outerMaxZ + margin;
  if (!inOuter) return false;
  // Exclude the open-sky inner courtyard cutout (z > innerMinZ and x strictly between West & East wings)
  const inCutout =
    x > m.innerMinX + margin && x < m.innerMaxX - margin && z > m.innerMinZ + margin;
  return !inCutout;
}

/**
 * Samples smooth walkable floor elevation across the Sunrise Crest Feast Hall:
 * - Ground level (currentY < 1.65m): unified terracotta-limestone courtyard & central portal (0.025m)
 * - NW Exterior Staircase (x in [-8.74, -7.50], z in [-4.30, +0.75]): smooth 0.025m -> 3.10m climb + flat top landing
 * - Second-Tier U-Shaped Mezzanine Deck (currentY >= 1.65m): 3.10m across North bridge, West wing & East wing
 */
export function sampleFeastHallWalkY(
  x: number,
  z: number,
  baseTerrainY: number,
  currentY = 0
): number {
  const { courtyardPad, mezzanine, rooftopStair } = FEAST_HALL_SPEC;

  let elev = baseTerrainY;

  // 1. Unified low-profile patterned terracotta-limestone courtyard & central portal (0.0m -> 0.025m)
  if (
    x >= courtyardPad.minX - courtyardPad.rampMargin &&
    x <= courtyardPad.maxX + courtyardPad.rampMargin &&
    z >= courtyardPad.minZ - courtyardPad.rampMargin &&
    z <= courtyardPad.maxZ + courtyardPad.rampMargin
  ) {
    const dxPad = Math.max(0, courtyardPad.minX - x, x - courtyardPad.maxX);
    const dzPad = Math.max(0, courtyardPad.minZ - z, z - courtyardPad.maxZ);
    const distPad = Math.hypot(dxPad, dzPad);
    if (distPad <= 0) {
      elev = Math.max(elev, courtyardPad.floorY);
    } else if (distPad < courtyardPad.rampMargin) {
      const tPad = 1 - distPad / courtyardPad.rampMargin;
      elev = Math.max(elev, courtyardPad.floorY * tPad);
    }
  }

  // 2. Walkable NW Exterior Timber-and-Stone Staircase (continuous 0.025m -> 3.10m flight + top landing)
  if (
    x >= rooftopStair.minX - 0.08 &&
    x <= rooftopStair.maxX + 0.08 &&
    z >= rooftopStair.landingMinZ - 0.08 &&
    z <= rooftopStair.entryRampEndZ
  ) {
    if (z <= rooftopStair.topRunZ) {
      elev = Math.max(elev, rooftopStair.topY);
    } else if (z <= rooftopStair.startZ) {
      const t = (rooftopStair.startZ - z) / (rooftopStair.startZ - rooftopStair.topRunZ);
      elev = Math.max(elev, rooftopStair.bottomY + t * (rooftopStair.topY - rooftopStair.bottomY));
    } else {
      const tEntry = 1 - (z - rooftopStair.startZ) / (rooftopStair.entryRampEndZ - rooftopStair.startZ);
      elev = Math.max(elev, elev + (rooftopStair.bottomY - elev) * Math.max(0, Math.min(1, tEntry)));
    }
  }

  // 3. Walkable U-Shaped Second-Tier Mezzanine Viewing Deck (3.10m when player climbs past mid-stair)
  if (currentY >= 1.65 && isOnSunriseCrestMezzanine(x, z, 0.04)) {
    elev = Math.max(elev, mezzanine.floorY);
  }

  return elev;
}

// ---------------------------------------------------------------------------
// Cached Procedural PBR Texture Generators (100% Procedural, Zero External 404s)
// ---------------------------------------------------------------------------

interface TexPair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

interface TeakTexTriple {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

let cachedTerracottaCourtyard: TexPair | null = null;
let cachedNarraDeck: TexPair | null = null;
let cachedAdobePlinth: TexPair | null = null;
let cachedWarmTileWall: TexPair | null = null;
let cachedTeakTop: TeakTexTriple | null = null;
let cachedCreamStucco: TexPair | null = null;
let cachedWarmWalnutWood: TexPair | null = null;
let cachedStandingSeam: TexPair | null = null;
const cachedStallSigns = new Map<string, THREE.CanvasTexture>();

export function resetFeastHallCaches() {
  if (cachedTerracottaCourtyard) {
    cachedTerracottaCourtyard.map.dispose();
    cachedTerracottaCourtyard.bumpMap.dispose();
    cachedTerracottaCourtyard = null;
  }
  if (cachedNarraDeck) {
    cachedNarraDeck.map.dispose();
    cachedNarraDeck.bumpMap.dispose();
    cachedNarraDeck = null;
  }
  if (cachedAdobePlinth) {
    cachedAdobePlinth.map.dispose();
    cachedAdobePlinth.bumpMap.dispose();
    cachedAdobePlinth = null;
  }
  if (cachedWarmTileWall) {
    cachedWarmTileWall.map.dispose();
    cachedWarmTileWall.bumpMap.dispose();
    cachedWarmTileWall = null;
  }
  if (cachedTeakTop) {
    cachedTeakTop.map.dispose();
    cachedTeakTop.roughnessMap.dispose();
    cachedTeakTop.bumpMap.dispose();
    cachedTeakTop = null;
  }
  if (cachedCreamStucco) {
    cachedCreamStucco.map.dispose();
    cachedCreamStucco.bumpMap.dispose();
    cachedCreamStucco = null;
  }
  if (cachedWarmWalnutWood) {
    cachedWarmWalnutWood.map.dispose();
    cachedWarmWalnutWood.bumpMap.dispose();
    cachedWarmWalnutWood = null;
  }
  if (cachedStandingSeam) {
    cachedStandingSeam.map.dispose();
    cachedStandingSeam.bumpMap.dispose();
    cachedStandingSeam = null;
  }
  cachedStallSigns.forEach((tex) => tex.dispose());
  cachedStallSigns.clear();
}

/** Warm sun-baked terracotta & sandstone herringbone-brick courtyard tiles (matching Option 4) */
function getTerracottaCourtyardTextures(maxAniso: number): TexPair {
  if (cachedTerracottaCourtyard) return cachedTerracottaCourtyard;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bctx = b.getContext('2d')!;

  ctx.fillStyle = '#8b6a52';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#383838';
  bctx.fillRect(0, 0, size, size);

  let seed = 6217;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const rows = 8;
  const cols = 6;
  const rh = size / rows;
  const cw = size / cols;
  const joint = 3.5;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let k = -1; k <= cols; k++) {
      const x = k * cw + offset;
      const y = r * rh;
      const warmAccent = rand() > 0.65;
      const shift = Math.round((rand() - 0.5) * 24);
      const cr = Math.min(238, Math.max(175, (warmAccent ? 216 : 204) + shift));
      const cg = Math.min(206, Math.max(138, (warmAccent ? 168 : 168) + shift));
      const cb = Math.min(176, Math.max(106, (warmAccent ? 128 : 136) + shift));
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.fillRect(x + joint, y + joint, cw - joint * 2, rh - joint * 2);

      const bv = Math.round(176 + (rand() - 0.5) * 24);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x + joint, y + joint, cw - joint * 2, rh - joint * 2);

      for (let p = 0; p < 10; p++) {
        const px = x + joint + rand() * (cw - joint * 2);
        const py = y + joint + rand() * (rh - joint * 2);
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,244,226,0.08)' : 'rgba(92,52,28,0.08)';
        ctx.fillRect(px, py, 3 + rand() * 7, 2 + rand() * 5);
      }
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(7.5, 7.2);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(7.5, 7.2);
  bumpMap.anisotropy = maxAniso;

  cachedTerracottaCourtyard = { map, bumpMap };
  return cachedTerracottaCourtyard;
}

/** Rich oiled Filipino Narra hardwood deck planking for mezzanine floor & canopy beams */
function getNarraDeckTextures(maxAniso: number): TexPair {
  if (cachedNarraDeck) return cachedNarraDeck;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bctx = b.getContext('2d')!;

  ctx.fillStyle = '#5c331b';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#888888';
  bctx.fillRect(0, 0, size, size);

  let seed = 8819;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const planks = 12;
  const ph = size / planks;
  for (let i = 0; i < planks; i++) {
    const y = i * ph;
    const shift = Math.round((rand() - 0.5) * 22);
    ctx.fillStyle = `rgb(${102 + shift},${58 + Math.round(shift * 0.65)},${32 + Math.round(shift * 0.45)})`;
    ctx.fillRect(0, y + 2, size, ph - 3);
    for (let g = 0; g < 16; g++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(176,112,56,0.14)' : 'rgba(32,14,6,0.16)';
      ctx.fillRect(0, y + 2 + rand() * (ph - 4), size, 1.5);
    }
    ctx.fillStyle = '#2b150a';
    ctx.fillRect(0, y, size, 2.5);
    bctx.fillStyle = '#262626';
    bctx.fillRect(0, y, size, 3);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 3);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4, 3);
  bumpMap.anisotropy = maxAniso;

  cachedNarraDeck = { map, bumpMap };
  return cachedNarraDeck;
}

/** Manila Adobe Stone Ashlar for staircase cheek walls, column plinths & planter beds */
function getAdobePlinthTextures(maxAniso: number): TexPair {
  if (cachedAdobePlinth) return cachedAdobePlinth;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bctx = b.getContext('2d')!;

  ctx.fillStyle = '#9c8c78';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#383838';
  bctx.fillRect(0, 0, size, size);

  let seed = 1397;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const rows = 6;
  const cols = 3;
  const rh = size / rows;
  const cw = size / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let k = -1; k <= cols; k++) {
      const s = Math.round((rand() - 0.5) * 24);
      ctx.fillStyle = `rgb(${208 + s},${192 + s},${168 + s})`;
      ctx.fillRect(k * cw + off + 3, r * rh + 3, cw - 6, rh - 6);
      const bv = Math.round(168 + (rand() - 0.5) * 28);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(k * cw + off + 3, r * rh + 3, cw - 6, rh - 6);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.5, 1.5);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2.5, 1.5);
  bumpMap.anisotropy = maxAniso;

  cachedAdobePlinth = { map, bumpMap };
  return cachedAdobePlinth;
}

/** Warm cream ceramic kitchen subway-tile backdrop for glowing open-front palengke stall interiors */
function getWarmTileWallTextures(maxAniso: number): TexPair {
  if (cachedWarmTileWall) return cachedWarmTileWall;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bctx = b.getContext('2d')!;

  ctx.fillStyle = '#c8ab82';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#404040';
  bctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const rh = size / rows;
  const cw = size / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let k = -1; k <= cols; k++) {
      ctx.fillStyle = (r + k) % 3 === 0 ? '#faebd2' : '#f4dfb8';
      ctx.fillRect(k * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
      bctx.fillStyle = '#d4d4d4';
      bctx.fillRect(k * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.2, 1.6);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2.2, 1.6);
  bumpMap.anisotropy = maxAniso;

  cachedWarmTileWall = { map, bumpMap };
  return cachedWarmTileWall;
}

/** Vibrant illuminated Filipino fiesta backlit marquee signboard texture per stall */
function getStallMarqueeTexture(
  stall: SunriseCrestStallSpec,
  maxAniso: number,
  aspect = 4.2
): THREE.CanvasTexture {
  const clampedAspect = Math.max(3.0, Math.min(7.5, aspect));
  const h = 256;
  const w = Math.round(h * clampedAspect);
  const cacheKey = `${stall.id}:${w}`;
  const existing = cachedStallSigns.get(cacheKey);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, stall.signBgTop);
  grad.addColorStop(1, stall.signBgBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle sunburst radial highlight behind lettering
  const rad = ctx.createRadialGradient(w * 0.5, h * 0.45, 14, w * 0.5, h * 0.5, w * 0.48);
  rad.addColorStop(0, 'rgba(255,255,255,0.22)');
  rad.addColorStop(1, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, w, h);

  // Fiesta decorative border & corner flourishes
  ctx.strokeStyle = stall.signBorder;
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, w - 24, h - 24);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, w - 48, h - 48);

  // Small iconic sun motif on left & right flanks
  for (const sx of [62, w - 62]) {
    ctx.fillStyle = stall.signBorder;
    ctx.beginPath();
    ctx.arc(sx, h * 0.5, 16, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dynamically fit title & subtitle strictly between flanking sun motifs
  const availW = w - 204;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = stall.signText;
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;

  let titleSize = 72;
  while (titleSize > 38) {
    ctx.font = `bold ${titleSize}px Georgia, "Times New Roman", serif`;
    if (ctx.measureText(stall.title).width <= availW) break;
    titleSize -= 2;
  }
  ctx.fillText(stall.title, w * 0.5, h * 0.4, availW);

  // Subtitle tagline
  ctx.shadowBlur = 0;
  const subText = stall.subtitle.toUpperCase();
  let subSize = 32;
  while (subSize > 20) {
    ctx.font = `bold ${subSize}px sans-serif`;
    if (ctx.measureText(subText).width <= availW) break;
    subSize -= 2;
  }
  ctx.globalAlpha = 0.94;
  ctx.fillText(subText, w * 0.5, h * 0.74, availW);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  cachedStallSigns.set(cacheKey, tex);
  return tex;
}

function getSlattedTeakTopTextures(maxAniso: number): TeakTexTriple {
  if (cachedTeakTop) return cachedTeakTop;
  const size = 512;
  const cx = size / 2;
  const cy = size / 2;
  const R = size * 0.49;

  const col = document.createElement('canvas');
  col.width = size;
  col.height = size;
  const ctx = col.getContext('2d')!;
  const rough = document.createElement('canvas');
  rough.width = size;
  rough.height = size;
  const rctx = rough.getContext('2d')!;
  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bctx = bump.getContext('2d')!;

  ctx.fillStyle = '#6A3F23';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#929292';
  rctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#969696';
  bctx.fillRect(0, 0, size, size);

  let seed = 5531;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const slats = 11;
  const sw = size / slats;
  for (let i = 0; i < slats; i++) {
    const x = i * sw;
    const shift = Math.round((rand() - 0.5) * 20);
    ctx.fillStyle = `rgb(${108 + shift},${65 + Math.round(shift * 0.65)},${37 + Math.round(shift * 0.45)})`;
    ctx.fillRect(x + 2, 0, sw - 4, size);
    ctx.fillStyle = '#2B160B';
    ctx.fillRect(x, 0, 3, size);
    bctx.fillStyle = '#202020';
    bctx.fillRect(x, 0, 3.5, size);
    rctx.fillStyle = '#dcdcdc';
    rctx.fillRect(x, 0, 3.5, size);
  }
  ctx.beginPath();
  ctx.arc(cx, cy, R - 10, 0, Math.PI * 2);
  ctx.strokeStyle = '#532F18';
  ctx.lineWidth = 22;
  ctx.stroke();

  const map = new THREE.CanvasTexture(col);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAniso;
  const roughnessMap = new THREE.CanvasTexture(rough);
  roughnessMap.anisotropy = maxAniso;
  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.anisotropy = maxAniso;

  cachedTeakTop = { map, roughnessMap, bumpMap };
  return cachedTeakTop;
}

/** Matte off-white & warm-beige running-bond architectural bricks for non-glare 1st-floor Feast Hall exteriors */
function getCreamStuccoTextures(maxAniso: number): TexPair {
  if (cachedCreamStucco) return cachedCreamStucco;
  const size = 512;
  const col = document.createElement('canvas');
  col.width = size;
  col.height = size;
  const ctx = col.getContext('2d')!;
  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bctx = bump.getContext('2d')!;

  // Recessed matte sandy-taupe lime mortar background
  ctx.fillStyle = '#bfb4a2';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#262626';
  bctx.fillRect(0, 0, size, size);

  let seed = 4729;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Classic running-bond brick grid (5 bricks across x 14 courses tall per 1.6m tile -> ~32cm x 11.4cm bricks)
  const cols = 5;
  const rows = 14;
  const bw = size / cols;
  const bh = size / rows;
  const mortarX = 4;
  const mortarY = 3.5;

  // Chalky matte white, warm alabaster, and soft sand-beige brick swatches (low-glare, natural masonry)
  const brickSwatches: [number, number, number][] = [
    [232, 224, 210], // warm chalk white
    [224, 214, 196], // soft limestone beige
    [238, 232, 220], // matte off-white
    [217, 205, 186], // warm sand beige
    [228, 220, 204], // muted cream brick
  ];

  for (let r = 0; r < rows; r++) {
    const stagger = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * bw + stagger + mortarX * 0.5;
      const by = r * bh + mortarY * 0.5;
      const w = bw - mortarX;
      const h = bh - mortarY;

      const sw = brickSwatches[Math.floor(rand() * brickSwatches.length)];
      const jitter = Math.round((rand() - 0.5) * 14);
      const R = Math.min(244, Math.max(185, sw[0] + jitter));
      const G = Math.min(238, Math.max(175, sw[1] + jitter));
      const B = Math.min(228, Math.max(162, sw[2] + jitter));

      // Subtle vertical warmth gradient across each brick face
      const bGrad = ctx.createLinearGradient(bx, by, bx, by + h);
      bGrad.addColorStop(0, `rgb(${Math.min(246, R + 4)},${Math.min(240, G + 4)},${Math.min(230, B + 3)})`);
      bGrad.addColorStop(1, `rgb(${Math.max(175, R - 7)},${Math.max(166, G - 7)},${Math.max(154, B - 7)})`);
      ctx.fillStyle = bGrad;
      ctx.fillRect(bx, by, w, h);

      // Subtle dry-pressed brick edge shadow line for crisp masonry readability
      ctx.strokeStyle = 'rgba(138, 124, 106, 0.28)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(bx + 0.6, by + 0.6, w - 1.2, h - 1.2);

      // Raised brick relief in bump map
      const bv = Math.round(176 + (rand() - 0.5) * 32);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(bx + 1, by + 1, w - 2, h - 2);
    }
  }

  // Fine porous kiln-brick mineral speckles & matte chalky grain
  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 1 + rand() * 2.1;
    const dark = rand() > 0.42;
    ctx.fillStyle = dark ? 'rgba(138, 122, 102, 0.14)' : 'rgba(250, 246, 238, 0.14)';
    ctx.fillRect(x, y, s, s * 0.85);

    const bv = dark ? 110 + Math.floor(rand() * 35) : 190 + Math.floor(rand() * 45);
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.45)`;
    bctx.fillRect(x, y, s, s);
  }

  // Repeat at 1 / 1.6m = 0.625 per world meter so ExtrudeGeometry & world-UV BoxGeometry match 1:1
  const map = new THREE.CanvasTexture(col);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(0.625, 0.625);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(0.625, 0.625);
  bumpMap.anisotropy = maxAniso;

  cachedCreamStucco = { map, bumpMap };
  return cachedCreamStucco;
}

/** Rich warm honey-walnut / cedar laminated timber texture for the 3D Sunrise Crest petals & walnut framing */
function getWarmWalnutWoodTextures(maxAniso: number): TexPair {
  if (cachedWarmWalnutWood) return cachedWarmWalnutWood;
  const size = 256;
  const col = document.createElement('canvas');
  col.width = size;
  col.height = size;
  const ctx = col.getContext('2d')!;
  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bctx = bump.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, '#b5743c');
  grad.addColorStop(0.28, '#cc894b');
  grad.addColorStop(0.62, '#bc7a40');
  grad.addColorStop(1, '#a96832');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  let seed = 8841;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Smooth laminated timber planks & warm longitudinal wood grain streaks
  const strips = 6;
  const sw = size / strips;
  for (let s = 0; s < strips; s++) {
    const sx = s * sw;
    const tone = Math.round((rand() - 0.5) * 18);
    ctx.fillStyle = `rgba(${198 + tone},${130 + Math.round(tone * 0.65)},${72 + Math.round(tone * 0.4)},0.34)`;
    ctx.fillRect(sx + 1, 0, sw - 2, size);
    ctx.fillStyle = 'rgba(84,42,16,0.28)';
    ctx.fillRect(sx, 0, 1.5, size);
    bctx.fillStyle = '#4a4a4a';
    bctx.fillRect(sx, 0, 2, size);
  }

  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const w = 1 + rand() * 2.8;
    const warm = rand() > 0.45;
    ctx.fillStyle = warm ? 'rgba(255,212,152,0.16)' : 'rgba(82,40,16,0.16)';
    ctx.fillRect(x, 0, w, size);

    const bv = warm ? 156 : 96;
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.42)`;
    bctx.fillRect(x, 0, w, size);
  }

  const map = new THREE.CanvasTexture(col);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.2, 1.8);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1.2, 1.8);
  bumpMap.anisotropy = maxAniso;

  cachedWarmWalnutWood = { map, bumpMap };
  return cachedWarmWalnutWood;
}

/** Standing-seam copper-terracotta architectural roofing sheathing for flanking wing canopies */
function getStandingSeamCopperTextures(maxAniso: number): TexPair {
  if (cachedStandingSeam) return cachedStandingSeam;
  const size = 256;
  const col = document.createElement('canvas');
  col.width = size;
  col.height = size;
  const ctx = col.getContext('2d')!;
  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bctx = bump.getContext('2d')!;

  ctx.fillStyle = '#9e4a28';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#6c6c6c';
  bctx.fillRect(0, 0, size, size);

  const panels = 8;
  const pw = size / panels;
  for (let i = 0; i < panels; i++) {
    const x = i * pw;
    const pGrad = ctx.createLinearGradient(x, 0, x + pw, 0);
    pGrad.addColorStop(0, '#853c1e');
    pGrad.addColorStop(0.18, '#b45a34');
    pGrad.addColorStop(0.82, '#9e4927');
    pGrad.addColorStop(1, '#753318');
    ctx.fillStyle = pGrad;
    ctx.fillRect(x + 2, 0, pw - 4, size);

    // Crisp raised copper seam highlight
    ctx.fillStyle = '#d48252';
    ctx.fillRect(x, 0, 2.5, size);
    bctx.fillStyle = '#ececec';
    bctx.fillRect(x, 0, 4, size);
  }

  const map = new THREE.CanvasTexture(col);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 4);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 4);
  bumpMap.anisotropy = maxAniso;

  cachedStandingSeam = { map, bumpMap };
  return cachedStandingSeam;
}

// ---------------------------------------------------------------------------
// Main Builder
// ---------------------------------------------------------------------------

export interface FeastHallBuildOptions {
  tables: readonly [number, number][];
  maxAniso: number;
  addDetail: <T extends THREE.Object3D>(parent: THREE.Object3D, obj: T) => T;
  registerBumpMat: (mat: THREE.MeshStandardMaterial, scale: number) => THREE.MeshStandardMaterial;
  windUniforms?: WindUniforms;
  blenderAssets?: FeastHallBlenderAssets | null;
}

export interface FeastHallHandle {
  group: THREE.Group;
  setMood: (mood: LightingMood) => void;
  setGlowsVisible: (visible: boolean, eco: boolean) => void;
}

/**
 * Builds the Option 4: "Sunrise Crest" Dap-ay Feast Hall & Open-Air Festival Market:
 * 1. Sculpted 11-Blade Radial Sunburst Fan Crown + Glowing Hammered-Brass Half-Sun Hub
 * 2. Twin Flanking Cantilevered Slatted Timber Wing Canopies pitched upward toward the Sunburst
 * 3. Walkable U-Shaped Second-Tier Mezzanine Viewing Deck (y = 3.10m) with Dark Narra Fascia,
 *    Wrought-Iron & Timber Railings, North Sunset Bar, 4 High-Top Bistro Tables & Overhead Festoon Lights
 * 4. Walkable NW Exterior Timber-and-Stone Staircase (0.025m -> 3.10m)
 * 5. 6 Illuminated Open-Front Ground-Level Palengke Bays with Color-Coded Backlit Fiesta Marquees
 *    & Striped Awnings flanking a wide 4.50m Central Fiesta Portal looking straight to Sunrise Hub
 * 6. Instanced Multi-Colored Triangular Fiesta Banderitas Bunting, Floating Cream Capiz Lanterns,
 *    2 Wind-Swaying Botanical Tropical Palm Trees & Unified Terracotta Courtyard
 */
export function buildFeastHallAndFoodCourt(opts: FeastHallBuildOptions): FeastHallHandle {
  const { tables, maxAniso, addDetail, registerBumpMat, windUniforms } = opts;

  const root = new THREE.Group();
  root.name = 'DapAySunriseCrestFeastHall';

  // -------------------------------------------------------------------------
  // 1. Curated "Sunrise Crest" Fiesta Market Material Palette
  // -------------------------------------------------------------------------
  const courtTex = getTerracottaCourtyardTextures(maxAniso);
  const narraTex = getNarraDeckTextures(maxAniso);
  const adobeTex = getAdobePlinthTextures(maxAniso);
  const tileTex = getWarmTileWallTextures(maxAniso);
  const teakTopTex = getSlattedTeakTopTextures(maxAniso);
  const creamStuccoTex = getCreamStuccoTextures(maxAniso);
  const walnutWoodTex = getWarmWalnutWoodTextures(maxAniso);
  const standingSeamTex = getStandingSeamCopperTextures(maxAniso);

  const courtyardTileMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: courtTex.map,
      bumpMap: courtTex.bumpMap,
      color: 0xf4dec6,
      roughness: 0.84,
      metalness: 0.03,
    }),
    0.045
  );

  const fiestaRunnerMat = new THREE.MeshStandardMaterial({
    color: 0xa63c2c,
    roughness: 0.82,
    metalness: 0.02,
  });

  const limestoneTrimMat = new THREE.MeshStandardMaterial({
    color: 0x8b7b66,
    emissive: 0xebd6b5,
    emissiveIntensity: 0.38,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.0,
  });

  const adobePlinthMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: adobeTex.map,
      emissiveMap: adobeTex.map,
      bumpMap: adobeTex.bumpMap,
      color: 0x85745f,
      emissive: 0xebd4b0,
      emissiveIntensity: 0.36,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.0,
    }),
    0.08
  );

  // Matte off-white & warm-beige architectural brick for 1st-floor exterior walls:
  // roughness=1 & envMapIntensity=0 kill specular/sky reflections, while low-blue albedo + warm
  // textured sconce bounce neutralize cold blue twilight/moonlight tint on shaded North/East facades.
  const exteriorStuccoMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: creamStuccoTex.map,
      emissiveMap: creamStuccoTex.map,
      bumpMap: creamStuccoTex.bumpMap,
      color: 0x7a6955,
      emissive: 0xf5dfb8,
      emissiveIntensity: 0.56,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.0,
    }),
    0.09
  );

  /** Creates a BoxGeometry whose UVs are scaled to exact world meters so brick courses never stretch */
  const makeWorldUvBox = (w: number, h: number, d: number): THREE.BoxGeometry => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const face = Math.floor(i / 4);
      const u = uv.getX(i);
      const v = uv.getY(i);
      if (face === 0 || face === 1) {
        uv.setXY(i, u * d, v * h);
      } else if (face === 2 || face === 3) {
        uv.setXY(i, u * w, v * d);
      } else {
        uv.setXY(i, u * w, v * h);
      }
    }
    uv.needsUpdate = true;
    return geo;
  };

  const narraDeckMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: narraTex.map,
      bumpMap: narraTex.bumpMap,
      color: 0xffffff,
      roughness: 0.64,
      metalness: 0.05,
    }),
    0.05
  );

  // Rich Oiled Walnut-Narra structural timber (lifted from near-black so beams & pilasters read as warm wood!)
  const darkNarraMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: walnutWoodTex.map,
      bumpMap: walnutWoodTex.bumpMap,
      color: 0x7e4d2e,
      roughness: 0.56,
      metalness: 0.05,
    }),
    0.035
  );

  const warmTimberMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: walnutWoodTex.map,
      bumpMap: walnutWoodTex.bumpMap,
      color: 0xc27e46,
      roughness: 0.52,
      metalness: 0.05,
    }),
    0.035
  );

  // Warm backlit cream-amber coffered ceiling backing panel visible beneath the wing & North roofs
  const slatCeilingBackMat = new THREE.MeshStandardMaterial({
    color: 0xffe2b0,
    emissive: 0xffb34e,
    emissiveIntensity: 0.62,
    roughness: 0.55,
    metalness: 0.02,
  });

  const slatLouverMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: walnutWoodTex.map,
      bumpMap: walnutWoodTex.bumpMap,
      color: 0x9b5a2c,
      emissive: 0x4f2308,
      emissiveIntensity: 0.22,
      roughness: 0.52,
      metalness: 0.04,
    }),
    0.03
  );

  // Sculpted Warm Honey-Cedar / Walnut Wood material for the 11-Blade Arched Sunrise Crest Canopy
  const sunburstPetalMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: walnutWoodTex.map,
      bumpMap: walnutWoodTex.bumpMap,
      color: 0xdf9854,
      emissive: 0x6a2f0c,
      emissiveIntensity: 0.26,
      roughness: 0.44,
      metalness: 0.07,
    }),
    0.04
  );

  // Standing-seam architectural terracotta-bronze roof deck capping both wing canopies & enclosed North roof
  const standingSeamRoofMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: standingSeamTex.map,
      bumpMap: standingSeamTex.bumpMap,
      color: 0xb85e36,
      roughness: 0.44,
      metalness: 0.36,
    }),
    0.055
  );

  const brassSunHubMat = new THREE.MeshStandardMaterial({
    color: 0xfad04e,
    emissive: 0xffae28,
    emissiveIntensity: 1.12,
    roughness: 0.26,
    metalness: 0.56,
  });

  const sunCoveStripMat = new THREE.MeshStandardMaterial({
    color: 0xffeaa8,
    emissive: 0xffbc48,
    emissiveIntensity: 1.48,
    roughness: 0.22,
    metalness: 0.04,
  });

  // Glowing Bahay-na-Bato Capiz-shell exterior accent window panes
  const capizWindowMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d8,
    emissive: 0xffc264,
    emissiveIntensity: 0.92,
    roughness: 0.28,
    metalness: 0.05,
  });

  const warmTileInteriorMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: tileTex.map,
      bumpMap: tileTex.bumpMap,
      color: 0xfff0d8,
      emissive: 0xffb85c,
      emissiveIntensity: 0.34,
      roughness: 0.46,
      metalness: 0.04,
    }),
    0.04
  );

  const stallInteriorCeilingMat = new THREE.MeshStandardMaterial({
    color: 0xffe4b8,
    emissive: 0xffb95a,
    emissiveIntensity: 0.72,
    roughness: 0.5,
  });

  const wroughtIronMat = new THREE.MeshStandardMaterial({
    color: 0x1e1d20,
    roughness: 0.42,
    metalness: 0.84,
  });

  const antiqueBronzeMat = new THREE.MeshStandardMaterial({
    color: 0x85602c,
    roughness: 0.34,
    metalness: 0.78,
  });

  const lampGlassMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: 0xffd27a,
    emissiveIntensity: 1.65,
    roughness: 0.18,
    metalness: 0.04,
  });

  const capizLanternMat = new THREE.MeshStandardMaterial({
    color: 0xfff4dc,
    emissive: 0xffc666,
    emissiveIntensity: 1.35,
    roughness: 0.32,
    metalness: 0.04,
  });

  const bistroBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff6dc,
    emissive: 0xffc65c,
    emissiveIntensity: 1.85,
    roughness: 0.16,
    metalness: 0.04,
  });

  const teakTopMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: teakTopTex.map,
      roughnessMap: teakTopTex.roughnessMap,
      bumpMap: teakTopTex.bumpMap,
      roughness: 0.74,
      metalness: 0.06,
    }),
    0.04
  );

  const palmBarkTex = getTreeBarkTextures(Math.min(4, maxAniso));
  const palmFoliageTex = getTreeFoliageTextures(Math.min(4, maxAniso));

  const palmTrunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: palmBarkTex.palmMap,
    bumpMap: palmBarkTex.palmBump,
    bumpScale: 0.16,
    roughness: 0.9,
  });

  const palmFrondMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: palmFoliageTex.palmFrondMap,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.72,
  });

  if (windUniforms) {
    applyTreeWindShader(palmTrunkMat, windUniforms, {
      baseY: 0,
      heightSpan: 4.8,
      swayAmp: 0.34,
      flutterAmp: 0.018,
      tag: 'feast-front-palm-trunk',
    });
    applyTreeWindShader(palmFrondMat, windUniforms, {
      baseY: 0,
      heightSpan: 4.8,
      swayAmp: 0.38,
      flutterAmp: 0.15,
      tag: 'feast-front-palm-crown',
    });
  }

  const soilMat = new THREE.MeshStandardMaterial({
    color: 0x35251a,
    roughness: 0.95,
  });

  const marqueeMats: THREE.MeshStandardMaterial[] = [];

  // =========================================================================
  // BLENDER 5.3 HIGH-DETAIL DAP-AY FEAST HALL + 16 TABLES + GOLDEN TANDANG STATUES
  // =========================================================================
  if (opts.blenderAssets?.hallMain) {
    const bAssets = opts.blenderAssets;
    const pad = FEAST_HALL_SPEC.courtyardPad;
    const mez = FEAST_HALL_SPEC.mezzanine;
    const groundH = 3.05;

    // 1. Mount Main Blender Feast Hall Architecture (`feast_hall_main.glb`)
    const hallClone = bAssets.hallMain.clone(true);
    hallClone.position.set(0, 0, 0);
    hallClone.rotation.set(0, 0, 0);

    const sunHubMats = new Set<THREE.MeshStandardMaterial>();
    const capizMats = new Set<THREE.MeshStandardMaterial>();
    const warmGlowMats = new Set<THREE.MeshStandardMaterial>();
    const bulbGlowMats = new Set<THREE.MeshStandardMaterial>();
    const bulbMeshes: THREE.Mesh[] = [];

    hallClone.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const isGlowMesh =
        o.name.includes('BulbGlow') || o.name.includes('WarmGlow') || o.name.includes('Flag');
      o.castShadow = !isGlowMesh && !o.name.includes('TerracottaFloor') && !o.name.includes('FiestaRunner');
      o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          if (m.name === 'Mat_Feast_SunHub') sunHubMats.add(m);
          else if (m.name === 'Mat_Feast_CapizShell') capizMats.add(m);
          else if (m.name === 'Mat_Feast_WarmGlow') warmGlowMats.add(m);
          else if (m.name === 'Mat_Feast_BulbGlow') {
            bulbGlowMats.add(m);
            bulbMeshes.push(o);
          }
        }
      }
    });
    root.add(hallClone);

    // 2. Mount Crisp Backlit Canvas Stall Marquee Signboards on all 6 Open-Front Palengke Stalls!
    for (const stall of FEAST_HALL_SPEC.stalls) {
      const bw = stall.bayMaxX - stall.bayMinX;
      const bd = stall.bayMaxZ - stall.bayMinZ;
      const bcx = (stall.bayMinX + stall.bayMaxX) * 0.5;
      const bcz = (stall.bayMinZ + stall.bayMaxZ) * 0.5;
      const signH = 0.56;
      const signW = (stall.frontSignFace === '+Z' ? bw : bd) - 0.24;
      const signTex = getStallMarqueeTexture(stall, maxAniso, signW / signH);
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex,
        emissiveMap: signTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.28,
        roughness: 0.48,
        metalness: 0.04,
      });
      marqueeMats.push(signMat);

      const signGrp = new THREE.Group();
      // Mount cleanly ABOVE the striped awning (y = 2.48..3.04 vs awning 2.18..2.36) so titles stay 100% readable!
      signGrp.position.set(bcx, groundH - signH * 0.5 - 0.01, bcz);
      const box = new THREE.Mesh(new THREE.BoxGeometry(signW + 0.08, signH + 0.08, 0.1), darkNarraMat);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(signW, signH), signMat);
      face.position.z = 0.056;
      signGrp.add(box, face);

      if (stall.frontSignFace === '+Z') {
        signGrp.position.z = stall.bayMaxZ + 0.07;
      } else if (stall.frontSignFace === '+X') {
        signGrp.position.x = stall.bayMaxX + 0.07;
        signGrp.rotation.y = Math.PI / 2;
      } else {
        signGrp.position.x = stall.bayMinX - 0.07;
        signGrp.rotation.y = -Math.PI / 2;
      }
      root.add(signGrp);
    }

    // 3. Place 8 Grand Proportional Blender Narra Banquet Tables (1.88m dia!) & 32 Woven Solihiya Chairs!
    const cloneStaticProp = (src: THREE.Object3D, x: number, y: number, z: number, yaw = 0) => {
      const c = src.clone(true);
      c.position.set(x, y, z);
      c.rotation.set(0, yaw, 0);
      c.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      root.add(c);
    };

    tables.forEach(([tx, tz], i) => {
      if (bAssets.diningTable) {
        cloneStaticProp(bAssets.diningTable, tx, pad.floorY, tz, ((i * 0.43) % 1) * (Math.PI / 4));
      }
      if (bAssets.solihiyaChair) {
        const baseAngle = Math.PI / 4;
        for (let s = 0; s < 4; s++) {
          const a = baseAngle + s * (Math.PI / 2);
          const cx = tx + Math.cos(a) * 1.18;
          const cz = tz + Math.sin(a) * 1.18;
          const faceYaw = Math.atan2(tx - cx, tz - cz);
          cloneStaticProp(bAssets.solihiyaChair, cx, pad.floorY, cz, faceYaw);
        }
      }
    });

    // 4. Place 8 Proportional Blender Mezzanine Café High-Top Tables (1.04m dia!) & 18 Bar Stools (y = 3.25m)!
    if (bAssets.highTopTable) {
      mez.highTopTables.forEach(([tx, tz], idx) => {
        cloneStaticProp(bAssets.highTopTable!, tx, mez.floorY, tz, idx * 0.35);
      });
    }
    if (bAssets.barStool) {
      for (const [tx, tz] of mez.highTopTables) {
        if (tz <= -4.5) {
          cloneStaticProp(bAssets.barStool, tx - 0.76, mez.floorY, tz, 0);
          cloneStaticProp(bAssets.barStool, tx + 0.76, mez.floorY, tz, 0);
        } else {
          cloneStaticProp(bAssets.barStool, tx, mez.floorY, tz - 0.76, 0);
          cloneStaticProp(bAssets.barStool, tx, mez.floorY, tz + 0.76, 0);
        }
      }
      // 2 stools flanking the standing patrons along the expanded North Sunset Bar
      cloneStaticProp(bAssets.barStool, -1.5, mez.floorY, -5.66, 0);
      cloneStaticProp(bAssets.barStool, 1.5, mez.floorY, -5.66, 0);
    }

    // 5. The park's sole iconic 24K Golden Rooster lives inside Dap-ay Feast Hall;
    //    (-8.6, 18.8) is now dedicated cleanly to the Floral Sampaguita Selfie Bench Photo-Op!

    // 6. Optional front palms (now empty by design for expanded ceremonial approach & unobstructed sightlines!)
    if (FEAST_HALL_SPEC.frontPalms.length > 0) {
      const planterPotGeo = new THREE.CylinderGeometry(0.56, 0.62, 0.42, 12);
      const planterRimGeo = new THREE.TorusGeometry(0.57, 0.055, 6, 16);
      const planterSoilGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.06, 10);
      for (const [px, pz] of FEAST_HALL_SPEC.frontPalms) {
        const planter = new THREE.Group();
        planter.position.set(px, 0, pz);
        const pot = new THREE.Mesh(planterPotGeo, adobePlinthMat);
        pot.position.y = 0.21;
        const rim = new THREE.Mesh(planterRimGeo, limestoneTrimMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.y = 0.42;
        const soil = new THREE.Mesh(planterSoilGeo, soilMat);
        soil.position.y = 0.4;
        planter.add(pot, rim, soil);
        root.add(planter);
      }
    }

    // 7. Balanced Warm Fiesta Lighting for the Expanded Full-Roof Pavilion + Soaring Golden Rooster Crown!
    const sunburstWarmLight = new THREE.PointLight(0xffc262, 14.5, 25, 1.2);
    sunburstWarmLight.position.set(0, 9.6, 10.6);
    root.add(sunburstWarmLight);

    const courtNorthLight = new THREE.PointLight(0xffc976, 14.5, 25, 1.25);
    courtNorthLight.position.set(0, 4.1, 0.5);
    root.add(courtNorthLight);

    const courtSouthLight = new THREE.PointLight(0xffc66e, 14.5, 25, 1.25);
    courtSouthLight.position.set(0, 4.1, 6.4);
    root.add(courtSouthLight);

    const roofNaveGlowLight = new THREE.PointLight(0xffca7a, 12.0, 24, 1.3);
    roofNaveGlowLight.position.set(0, 7.2, 1.8);
    root.add(roofNaveGlowLight);

    const portalWarmLight = new THREE.PointLight(0xffcd80, 11.0, 19, 1.3);
    portalWarmLight.position.set(0, 2.75, -5.0);
    root.add(portalWarmLight);

    const setMood = (mood: LightingMood) => {
      const isGolden = mood === 'golden';
      const isStar = mood === 'starlight';
      sunHubMats.forEach((m) => (m.emissiveIntensity = isGolden ? 0.42 : isStar ? 1.15 : 0.78));
      capizMats.forEach((m) => (m.emissiveIntensity = isGolden ? 0.55 : isStar ? 1.25 : 0.88));
      warmGlowMats.forEach((m) => (m.emissiveIntensity = isGolden ? 1.1 : isStar ? 2.3 : 1.75));
      bulbGlowMats.forEach((m) => (m.emissiveIntensity = isGolden ? 1.25 : isStar ? 2.6 : 2.0));
      marqueeMats.forEach((m) => (m.emissiveIntensity = isGolden ? 0.22 : isStar ? 0.54 : 0.38));
      sunburstWarmLight.intensity = isGolden ? 10.0 : isStar ? 18.5 : 14.5;
      courtNorthLight.intensity = isGolden ? 12.5 : isStar ? 18.5 : 14.5;
      courtSouthLight.intensity = isGolden ? 12.5 : isStar ? 18.5 : 14.5;
      roofNaveGlowLight.intensity = isGolden ? 10.5 : isStar ? 16.0 : 12.0;
      portalWarmLight.intensity = isGolden ? 8.0 : isStar ? 14.5 : 11.0;
    };

    const setGlowsVisible = (visible: boolean, eco: boolean) => {
      for (let i = 0; i < bulbMeshes.length; i++) {
        bulbMeshes[i].visible = visible || !eco;
      }
    };

    return { group: root, setMood, setGlowsVisible };
  }

  // -------------------------------------------------------------------------
  // 2. Unified Warm Patterned Terracotta Courtyard & Central Fiesta Runner
  // -------------------------------------------------------------------------
  const pad = FEAST_HALL_SPEC.courtyardPad;
  const padW = pad.maxX - pad.minX;
  const padD = pad.maxZ - pad.minZ;
  const padCz = (pad.minZ + pad.maxZ) * 0.5;

  const courtyardSlab = new THREE.Mesh(
    new THREE.BoxGeometry(padW, pad.floorY, padD),
    courtyardTileMat
  );
  courtyardSlab.position.set(0, pad.floorY * 0.5, padCz);
  courtyardSlab.receiveShadow = true;
  root.add(courtyardSlab);

  // Subtle warm crimson-terracotta fiesta runner leading straight down the central portal toward Sunrise Hub
  const centralRunner = new THREE.Mesh(
    new THREE.BoxGeometry(2.15, 0.008, padD - 0.6),
    fiestaRunnerMat
  );
  centralRunner.position.set(0, pad.floorY + 0.004, padCz);
  centralRunner.receiveShadow = true;
  root.add(centralRunner);

  // Clean honed-limestone perimeter border curbs
  const curbH = 0.036;
  for (const cz of [pad.minZ, pad.maxZ]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(padW + 0.16, curbH, 0.14), limestoneTrimMat);
    curb.position.set(0, curbH * 0.5, cz);
    curb.receiveShadow = true;
    root.add(curb);
  }
  for (const cx of [pad.minX, pad.maxX]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.14, curbH, padD), limestoneTrimMat);
    curb.position.set(cx, curbH * 0.5, padCz);
    curb.receiveShadow = true;
    root.add(curb);
  }

  // -------------------------------------------------------------------------
  // 3. Ground-Level U-Shaped Open-Front Palengke Architectural Bays
  //    (Warm Filipino Bahay-na-Bato Cream Stucco, Manila Adobe Stone Plinth,
  //     Walnut Timber Pilasters & Lit Capiz-Shell Exterior Windows + 6 Open Stalls!)
  // -------------------------------------------------------------------------
  const mez = FEAST_HALL_SPEC.mezzanine;
  const groundH = mez.floorY - 0.24; // 2.86m underside of bold walnut mezzanine fascia
  const plinthH = 0.58; // Grounded continuous Manila adobe stone wainscoting height
  const stuccoH = groundH - plinthH;
  const bayDetailGroup = new THREE.Group();

  // Reusable Bahay-na-Bato mullioned Capiz-shell glowing exterior window + terracotta-bronze brow hood
  // (local +Z faces outward — repeats the Sunrise Crest roof's standing-seam terracotta & bronze language!)
  const buildCapizFacadeWindow = (winW: number, winH: number, withBrowHood = true): THREE.Group => {
    const wg = new THREE.Group();
    const frameD = 0.08;
    const fThick = 0.065;
    // Recessed dark-Narra casing frame
    const topF = new THREE.Mesh(new THREE.BoxGeometry(winW + fThick * 2, fThick, frameD), darkNarraMat);
    topF.position.set(0, winH * 0.5 + fThick * 0.5, 0.025);
    wg.add(topF);
    const botSill = new THREE.Mesh(
      new THREE.BoxGeometry(winW + fThick * 2 + 0.1, 0.075, frameD + 0.08),
      limestoneTrimMat
    );
    botSill.position.set(0, -winH * 0.5 - 0.038, 0.045);
    wg.add(botSill);
    for (const sx of [-1, 1]) {
      const sideF = new THREE.Mesh(new THREE.BoxGeometry(fThick, winH, frameD), darkNarraMat);
      sideF.position.set(sx * (winW * 0.5 + fThick * 0.5), 0, 0.025);
      wg.add(sideF);
    }
    // Glowing mother-of-pearl Capiz-shell pane
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), capizWindowMat);
    pane.position.set(0, 0, 0.032);
    wg.add(pane);
    // Traditional criss-cross Capiz wooden lattice muntins (3 columns x 2 rows)
    const muntinXs = winW >= 1.1 ? [-winW * 0.22, winW * 0.22] : [0];
    for (const mx of muntinXs) {
      const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.028, winH, 0.026), warmTimberMat);
      vBar.position.set(mx, 0, 0.048);
      wg.add(vBar);
    }
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.03, 0.026), warmTimberMat);
    hBar.position.set(0, 0, 0.048);
    wg.add(hBar);

    // Projecting standing-seam terracotta-bronze brow hood echoing the main Sunrise Crest pavilion roof
    if (withBrowHood) {
      const hoodW = winW + fThick * 2 + 0.24;
      const hoodD = 0.34;
      const hoodY = winH * 0.5 + fThick + 0.07;

      const hoodPivot = new THREE.Group();
      hoodPivot.position.set(0, hoodY, 0.02);

      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(hoodW, 0.042, hoodD),
        standingSeamRoofMat
      );
      deck.position.set(0, 0.02, hoodD * 0.5);
      deck.rotation.x = 0.34;
      deck.castShadow = true;
      hoodPivot.add(deck);

      // Raised antique-bronze standing-seam ribs & front drip flashing
      const ribCount = Math.max(3, Math.round(hoodW / 0.36));
      for (let r = 0; r < ribCount; r++) {
        const rx = THREE.MathUtils.lerp(-hoodW * 0.44, hoodW * 0.44, r / (ribCount - 1));
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.032, hoodD - 0.02), antiqueBronzeMat);
        rib.position.set(rx, 0.045, hoodD * 0.5);
        rib.rotation.x = 0.34;
        hoodPivot.add(rib);
      }
      const frontLip = new THREE.Mesh(new THREE.BoxGeometry(hoodW + 0.03, 0.052, 0.036), darkNarraMat);
      frontLip.position.set(0, -0.045, hoodD * 0.96);
      hoodPivot.add(frontLip);
      const frontBronze = new THREE.Mesh(new THREE.BoxGeometry(hoodW + 0.05, 0.018, 0.02), antiqueBronzeMat);
      frontBronze.position.set(0, -0.068, hoodD * 0.99);
      hoodPivot.add(frontBronze);

      // Twin sculpted dark-Narra diagonal corbel brackets under the brow hood
      for (const sx of [-1, 1]) {
        const bx = sx * (hoodW * 0.42);
        const corbel = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.26, 0.055), darkNarraMat);
        corbel.position.set(bx, -0.14, 0.14);
        corbel.rotation.x = 0.72;
        hoodPivot.add(corbel);
      }
      wg.add(hoodPivot);
    }

    return wg;
  };

  // Matching miniature wrought-iron & amber glass exterior wall sconce (echoes courtyard heritage lamps!)
  const buildHeritageWallSconce = (): THREE.Group => {
    const sg = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.28, 0.03), wroughtIronMat);
    plate.position.set(0, 0, 0.015);
    sg.add(plate);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.17), wroughtIronMat);
    arm.position.set(0, 0.07, 0.095);
    sg.add(arm);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.046, 0.18, 6), lampGlassMat);
    glass.position.set(0, -0.02, 0.165);
    sg.add(glass);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.092, 0.075, 6), wroughtIronMat);
    cap.position.set(0, 0.1, 0.165);
    sg.add(cap);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 5), antiqueBronzeMat);
    finial.position.set(0, 0.15, 0.165);
    sg.add(finial);
    return sg;
  };

  interface ExteriorWindowSpec {
    localX: number;
    width: number;
    height?: number;
  }

  /**
   * Builds ONE continuous, seamless, zero-gap first-floor Sunrise Crest Bahay-na-Bato exterior wall
   * (local +Z faces outward) with:
   * - Unbroken Manila adobe stone plinth + honed-limestone water-table + antique-bronze accent bead
   * - Seamless warm cream stucco curtain wall (zero bay cracks or stepped offsets!)
   * - Continuous upper backlit slatted-walnut transom vent band echoing the Sunrise Crest roof ceiling
   * - Full-height dark-Narra structural pilasters aligned 1:1 beneath the upper mezzanine columns
   * - Harmonized mullioned Capiz windows with terracotta-bronze standing-seam brow hoods & wall sconces
   */
  const buildUnifiedExteriorWall = (opts: {
    totalW: number;
    pilasterXs: number[];
    windows: ExteriorWindowSpec[];
    sconceXs: number[];
  }): THREE.Group => {
    const { totalW, pilasterXs, windows, sconceXs } = opts;
    const fg = new THREE.Group();

    const transomBotY = 2.4;
    const transomTopY = groundH - 0.05; // 2.81m -> marries seamlessly into dark-Narra mezzanine fascia!
    const transomH = transomTopY - transomBotY;

    // 1. Continuous Grounded Manila Adobe Stone Plinth (y = 0 .. 0.58m)
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(totalW + 0.08, plinthH, 0.11),
      adobePlinthMat
    );
    plinth.position.set(0, plinthH * 0.5, 0.0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    fg.add(plinth);

    // 2. Continuous Honed-Limestone Water-Table Ledge + Crisp Antique-Bronze Drip Bead
    const ledge = new THREE.Mesh(
      new THREE.BoxGeometry(totalW + 0.14, 0.072, 0.15),
      limestoneTrimMat
    );
    ledge.position.set(0, plinthH + 0.024, 0.015);
    ledge.receiveShadow = true;
    fg.add(ledge);

    const waterBronze = new THREE.Mesh(
      new THREE.BoxGeometry(totalW + 0.15, 0.02, 0.025),
      antiqueBronzeMat
    );
    waterBronze.position.set(0, plinthH + 0.068, 0.078);
    fg.add(waterBronze);

    // 3. Unbroken Matte White & Beige Architectural Brick Curtain Wall (y = 0.58 .. groundH)
    const stucco = new THREE.Mesh(
      makeWorldUvBox(totalW + 0.02, stuccoH, 0.1),
      exteriorStuccoMat
    );
    stucco.position.set(0, plinthH + stuccoH * 0.5, -0.025);
    stucco.castShadow = true;
    stucco.receiveShadow = true;
    fg.add(stucco);

    // 4. Continuous Upper Slatted Walnut Transom Vent Band (unifies 1st floor with Sunrise Crest roof!)
    const transomBotRail = new THREE.Mesh(
      new THREE.BoxGeometry(totalW + 0.08, 0.068, 0.082),
      darkNarraMat
    );
    transomBotRail.position.set(0, transomBotY, 0.042);
    fg.add(transomBotRail);

    const transomTopRail = new THREE.Mesh(
      new THREE.BoxGeometry(totalW + 0.1, 0.095, 0.088),
      darkNarraMat
    );
    transomTopRail.position.set(0, groundH - 0.035, 0.045);
    fg.add(transomTopRail);

    const transomBronze = new THREE.Mesh(
      new THREE.BoxGeometry(totalW + 0.12, 0.022, 0.024),
      antiqueBronzeMat
    );
    transomBronze.position.set(0, transomBotY - 0.044, 0.076);
    fg.add(transomBronze);

    const transomBack = new THREE.Mesh(
      new THREE.BoxGeometry(totalW - 0.08, transomH - 0.05, 0.022),
      slatCeilingBackMat
    );
    transomBack.position.set(0, (transomBotY + transomTopY) * 0.5, 0.024);
    fg.add(transomBack);

    const slatCount = Math.max(8, Math.floor((totalW - 0.3) / 0.24));
    const slatGeo = new THREE.BoxGeometry(0.044, transomH - 0.06, 0.042);
    for (let i = 0; i <= slatCount; i++) {
      const sx = THREE.MathUtils.lerp(-totalW * 0.48, totalW * 0.48, i / slatCount);
      // Skip slats directly buried inside structural pilasters
      if (pilasterXs.some((px) => Math.abs(sx - px) < 0.13)) continue;
      const slat = new THREE.Mesh(slatGeo, slatLouverMat);
      slat.position.set(sx, (transomBotY + transomTopY) * 0.5, 0.046);
      fg.add(slat);
    }

    // 5. Full-Height Structural Dark-Narra Pilasters (aligned 1:1 beneath upper mezzanine columns!)
    for (const px of pilasterXs) {
      const pBase = new THREE.Mesh(new THREE.BoxGeometry(0.27, plinthH + 0.02, 0.14), adobePlinthMat);
      pBase.position.set(px, (plinthH + 0.02) * 0.5, 0.032);
      pBase.receiveShadow = true;
      fg.add(pBase);

      const pCollar = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.072, 0.175), limestoneTrimMat);
      pCollar.position.set(px, plinthH + 0.028, 0.044);
      fg.add(pCollar);

      const pShaft = new THREE.Mesh(new THREE.BoxGeometry(0.21, stuccoH + 0.02, 0.115), darkNarraMat);
      pShaft.position.set(px, plinthH + stuccoH * 0.5, 0.044);
      pShaft.castShadow = true;
      fg.add(pShaft);

      const pCap = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.095, 0.145), antiqueBronzeMat);
      pCap.position.set(px, groundH - 0.048, 0.052);
      fg.add(pCap);
    }

    // 6. Harmonized Mullioned Capiz Windows with Terracotta-Bronze Standing-Seam Brow Hoods
    for (const wSpec of windows) {
      const winH = wSpec.height ?? 1.04;
      const win = buildCapizFacadeWindow(wSpec.width, winH, true);
      win.position.set(wSpec.localX, 1.48, 0.025);
      fg.add(win);
    }

    // 7. Heritage Wrought-Iron Wall Sconces mounted cleanly on structural pilasters
    for (const sx of sconceXs) {
      const sconce = buildHeritageWallSconce();
      sconce.position.set(sx, 2.02, 0.1);
      fg.add(sconce);
    }

    return fg;
  };

  // 3A. NW & NE Corner Prep/Pantry Interior Structural Cores (recessed 0.05m inside the unified exterior skin!)
  for (const pantry of FEAST_HALL_SPEC.cornerPantries) {
    const isWest = pantry.id === 'nw_pantry';
    const minX = isWest ? pantry.minX + 0.05 : pantry.minX;
    const maxX = isWest ? pantry.maxX : pantry.maxX - 0.05;
    const minZ = pantry.minZ + 0.05;
    const maxZ = pantry.maxZ;
    const pw = maxX - minX;
    const pd = maxZ - minZ;
    const pcx = (minX + maxX) * 0.5;
    const pcz = (minZ + maxZ) * 0.5;

    const corePlinth = new THREE.Mesh(new THREE.BoxGeometry(pw, plinthH, pd), adobePlinthMat);
    corePlinth.position.set(pcx, plinthH * 0.5, pcz);
    corePlinth.receiveShadow = true;
    root.add(corePlinth);

    const coreUpper = new THREE.Mesh(makeWorldUvBox(pw, stuccoH, pd), exteriorStuccoMat);
    coreUpper.position.set(pcx, plinthH + stuccoH * 0.5, pcz);
    coreUpper.castShadow = true;
    coreUpper.receiveShadow = true;
    root.add(coreUpper);
  }

  // 3A-2. Continuous Seamless Unified Exterior Facades (East, West & North Wings — ZERO Gaps!)
  // East Outer Wall (x = +7.45, z in [-6.34 .. +6.54], local +X points world -Z)
  const eastWall = buildUnifiedExteriorWall({
    totalW: 12.88,
    pilasterXs: [6.4, 2.85, -1.75, -6.32], // Aligned 1:1 with mezzanine columns z = -6.30, -2.75, +1.85, +6.42
    windows: [
      { localX: 4.625, width: 1.38 }, // North bay (z = -4.525)
      { localX: 0.55, width: 1.62 }, // Mid bay (z = -0.45)
      { localX: -4.035, width: 1.62 }, // South bay (z = +4.135)
    ],
    sconceXs: [2.85, -1.75],
  });
  eastWall.position.set(7.45, 0, 0.1);
  eastWall.rotation.y = Math.PI / 2;
  root.add(eastWall);

  // West Outer Wall (x = -7.45, z in [-6.34 .. +6.54], local +X points world +Z)
  // Leaves z in [-4.55 .. +0.35] window-free behind the NW Exterior Staircase while preserving continuous stucco, plinth & slatted transom!
  const westWall = buildUnifiedExteriorWall({
    totalW: 12.88,
    pilasterXs: [-6.4, -2.85, 1.75, 6.32], // Aligned 1:1 with mezzanine columns z = -6.30, -2.75, +1.85, +6.42
    windows: [
      { localX: 4.035, width: 1.62 }, // South bay (z = +4.135, completely clear of NW stairs!)
    ],
    sconceXs: [1.75],
  });
  westWall.position.set(-7.45, 0, 0.1);
  westWall.rotation.y = -Math.PI / 2;
  root.add(westWall);

  // North Outer Wall — West Wing (z = -6.32, x in [-7.45 .. -2.23], local +X points world -X)
  const northWestWall = buildUnifiedExteriorWall({
    totalW: 5.22,
    pilasterXs: [2.54, 0.58, -2.59], // Aligned 1:1 with North mezzanine columns x = -7.38, -5.42, -2.25
    windows: [
      { localX: 1.56, width: 0.84 }, // Corner bay (x = -6.40)
      { localX: -1.005, width: 1.44 }, // Main stall back bay (x = -3.835)
    ],
    sconceXs: [-2.59],
  });
  northWestWall.position.set(-4.84, 0, -6.32);
  northWestWall.rotation.y = Math.PI;
  root.add(northWestWall);

  // North Outer Wall — East Wing (z = -6.32, x in [+2.23 .. +7.45], local +X points world -X)
  const northEastWall = buildUnifiedExteriorWall({
    totalW: 5.22,
    pilasterXs: [2.59, -0.58, -2.54], // Aligned 1:1 with North mezzanine columns x = +2.25, +5.42, +7.38
    windows: [
      { localX: 1.005, width: 1.44 }, // Main stall back bay (x = +3.835)
      { localX: -1.56, width: 0.84 }, // Corner bay (x = +6.40)
    ],
    sconceXs: [2.59],
  });
  northEastWall.position.set(4.84, 0, -6.32);
  northEastWall.rotation.y = Math.PI;
  root.add(northEastWall);

  // South Outer End-Cap Wall — West Wing (z = +6.50, x in [-7.45 .. -5.33], local +X points world +X)
  const southWestWall = buildUnifiedExteriorWall({
    totalW: 2.12,
    pilasterXs: [-1.0], // Aligns with outer SW corner at x = -7.39; inner edge meets [-5.26, 6.48] corner column
    windows: [{ localX: 0.04, width: 0.96 }],
    sconceXs: [-1.0],
  });
  southWestWall.position.set(-6.39, 0, 6.5);
  root.add(southWestWall);

  // South Outer End-Cap Wall — East Wing (z = +6.50, x in [+5.33 .. +7.45], local +X points world +X)
  const southEastWall = buildUnifiedExteriorWall({
    totalW: 2.12,
    pilasterXs: [1.0], // Aligns with outer SE corner at x = +7.39; inner edge meets [+5.26, 6.48] corner column
    windows: [{ localX: -0.04, width: 0.96 }],
    sconceXs: [1.0],
  });
  southEastWall.position.set(6.39, 0, 6.5);
  root.add(southEastWall);

  // 3B. Six Uniform Single-Front Open-Courtyard Ground-Level Palengke Stalls
  for (const stall of FEAST_HALL_SPEC.stalls) {
    const bw = stall.bayMaxX - stall.bayMinX;
    const bd = stall.bayMaxZ - stall.bayMinZ;
    const bcx = (stall.bayMinX + stall.bayMaxX) * 0.5;
    const bcz = (stall.bayMinZ + stall.bayMaxZ) * 0.5;

    const bg = new THREE.Group();
    bg.position.set(bcx, 0, bcz);

    // Warm glowing interior kitchen ceiling & recessed back/side tiled walls
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.08, 0.06, bd - 0.08), stallInteriorCeilingMat);
    ceiling.position.y = groundH - 0.05;
    bg.add(ceiling);

    // Build interior tiled backdrop walls leaving ONE single customer-facing courtyard front completely open!
    const wallH = groundH - 0.08;
    const wallY = pad.floorY + wallH * 0.5;

    if (stall.frontSignFace === '+Z') {
      // North-wing stalls (Ihawan & Lechon, Palayok & Halo-Halo) facing South (+Z) into the courtyard
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.12, wallH, 0.12), warmTileInteriorMat);
      backWall.position.set(0, wallY, -bd * 0.5 + 0.14);
      backWall.castShadow = true;
      backWall.receiveShadow = true;
      bg.add(backWall);

      for (const sx of [-1, 1]) {
        const sWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, wallH, bd - 0.1), warmTileInteriorMat);
        sWall.position.set(sx * (bw * 0.5 - 0.07), wallY, 0);
        sWall.castShadow = true;
        bg.add(sWall);
      }

      // Warm backlit kitchen display shelves along the rear tiled wall
      for (const sy of [1.18, 1.58]) {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.36, 0.05, 0.24), warmTimberMat);
        shelf.position.set(0, sy, -bd * 0.5 + 0.3);
        bg.add(shelf);
        for (let k = -2; k <= 2; k++) {
          const jar = new THREE.Mesh(
            new THREE.CylinderGeometry(0.048, 0.054, 0.18, 7),
            k % 2 === 0 ? capizLanternMat : antiqueBronzeMat
          );
          jar.position.set(k * (bw * 0.15), sy + 0.11, -bd * 0.5 + 0.3);
          bayDetailGroup.add(
            jar.translateX(bcx).translateZ(bcz)
          );
        }
      }

      // Vibrant Backlit Marquee Signboard right under the walnut mezzanine fascia
      const signW = bw - 0.16;
      const signH = 0.64;
      const signTex = getStallMarqueeTexture(stall, maxAniso, signW / signH);
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex,
        emissiveMap: signTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.62,
        roughness: 0.42,
        metalness: 0.05,
      });
      marqueeMats.push(signMat);

      const signBox = new THREE.Mesh(new THREE.BoxGeometry(signW + 0.08, signH + 0.08, 0.12), darkNarraMat);
      signBox.position.set(0, groundH - signH * 0.5 - 0.05, bd * 0.5 - 0.02);
      bg.add(signBox);
      const signFace = new THREE.Mesh(new THREE.PlaneGeometry(signW, signH), signMat);
      signFace.position.set(0, groundH - signH * 0.5 - 0.05, bd * 0.5 + 0.048);
      bg.add(signFace);
    } else {
      // West-wing (+X: Sisig & Bulalo, Seafood Paluto) & East-wing (-X: Kwek-Kwek & Grill, Samalamig & Kakanin) stalls
      const faceDir = stall.frontSignFace === '+X' ? 1 : -1;
      const isSouthEndCap = stall.id === 'seafood_paluto' || stall.id === 'merienda_drinks';

      // Outer perimeter tiled interior back wall (inset cleanly inside the unified outer stucco wall)
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, wallH, bd - 0.12), warmTileInteriorMat);
      backWall.position.set(-faceDir * (bw * 0.5 - 0.14), wallY, 0);
      backWall.castShadow = true;
      bg.add(backWall);

      // North & South divider walls (inset South end-cap wall 0.14m so interior tile never pokes through outer stucco)
      for (const sz of [-1, 1]) {
        const insetZ = isSouthEndCap && sz === 1 ? 0.14 : 0.07;
        const dWall = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.16, wallH, 0.14), warmTileInteriorMat);
        dWall.position.set(faceDir * 0.04, wallY, sz * (bd * 0.5 - insetZ));
        bg.add(dWall);
      }

      // Warm backlit display shelves along the outer tiled wall
      for (const sy of [1.18, 1.58]) {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, bd - 0.38), warmTimberMat);
        shelf.position.set(-faceDir * (bw * 0.5 - 0.3), sy, 0);
        bg.add(shelf);
      }

      // Single Vibrant Backlit Marquee Signboard facing inward into the bustling dining court
      const signW = bd - 0.24;
      const signH = 0.62;
      const signTex = getStallMarqueeTexture(stall, maxAniso, signW / signH);
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex,
        emissiveMap: signTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.62,
        roughness: 0.42,
        metalness: 0.05,
      });
      marqueeMats.push(signMat);

      const signBox = new THREE.Mesh(new THREE.BoxGeometry(0.12, signH + 0.08, signW + 0.08), darkNarraMat);
      signBox.position.set(faceDir * (bw * 0.5 - 0.02), groundH - signH * 0.5 - 0.05, 0);
      bg.add(signBox);

      const signFace = new THREE.Mesh(new THREE.PlaneGeometry(signW, signH), signMat);
      signFace.position.set(faceDir * (bw * 0.5 + 0.048), groundH - signH * 0.5 - 0.05, 0);
      signFace.rotation.y = faceDir * (Math.PI / 2);
      bg.add(signFace);
    }

    root.add(bg);
  }
  addDetail(root, bayDetailGroup);

  // Structural Ground Timber Columns flanking the Inner Courtyard & Portal (outer corners are anchored by unified pilasters!)
  const groundColPositions: [number, number][] = [
    [-2.22, -2.72],
    [2.22, -2.72],
    [-5.26, -2.55],
    [5.26, -2.55],
    [-5.26, 1.98],
    [5.26, 1.98],
    [-5.26, 6.48],
    [5.26, 6.48],
  ];
  const gColBaseGeo = new THREE.BoxGeometry(0.32, 0.34, 0.32);
  const gColShaftGeo = new THREE.BoxGeometry(0.22, groundH - 0.24, 0.22);
  for (const [cx, cz] of groundColPositions) {
    const plinth = new THREE.Mesh(gColBaseGeo, adobePlinthMat);
    plinth.position.set(cx, pad.floorY + 0.17, cz);
    plinth.receiveShadow = true;
    root.add(plinth);
    const shaft = new THREE.Mesh(gColShaftGeo, darkNarraMat);
    shaft.position.set(cx, pad.floorY + 0.32 + (groundH - 0.24) * 0.5, cz);
    shaft.castShadow = true;
    root.add(shaft);
  }

  // Warm Central Fiesta Portal Ceiling Soffit & Hanging Capiz Lanterns framing Sunrise Hub!
  const portalCeiling = new THREE.Mesh(
    new THREE.BoxGeometry(FEAST_HALL_SPEC.centralPortalHalfWidth * 2 + 0.12, 0.08, 3.8),
    warmTimberMat
  );
  portalCeiling.position.set(0, groundH - 0.02, -4.52);
  root.add(portalCeiling);

  for (const pz of [-5.58, -4.52, -3.46]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(4.56, 0.14, 0.16), darkNarraMat);
    beam.position.set(0, groundH - 0.1, pz);
    root.add(beam);
  }
  const portalLanternRod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.24, 6), antiqueBronzeMat);
  portalLanternRod.position.set(0, groundH - 0.22, -4.52);
  root.add(portalLanternRod);
  const portalLantern = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), capizLanternMat);
  portalLantern.scale.set(1, 0.82, 1);
  portalLantern.position.set(0, groundH - 0.38, -4.52);
  root.add(portalLantern);

  // -------------------------------------------------------------------------
  // 4. U-Shaped Second-Tier Mezzanine Viewing Deck (y = 3.10m)
  //    Bold Dark-Narra Edge Fascia, Walkable Plank Deck, Timber & Iron Railings,
  //    North Sunset Bar & 4 High-Top Bistro Tables!
  // -------------------------------------------------------------------------
  const mezGroup = new THREE.Group();
  const mezY = mez.floorY; // 3.10m
  const slabThick = 0.28; // Bottom at 2.82m, top at 3.10m

  // 3 Seamless U-Shape Deck Slabs: North Bridge + West Wing + East Wing
  const northW = mez.outerMaxX - mez.outerMinX; // 15.1m
  const northD = mez.innerMinZ - mez.outerMinZ; // 4.0m
  const northCz = (mez.outerMinZ + mez.innerMinZ) * 0.5; // -2.25m

  const wingW = mez.innerMinX - mez.outerMinX; // 2.30m
  const wingD = mez.outerMaxZ - mez.innerMinZ; // 7.90m
  const wingCz = (mez.innerMinZ + mez.outerMaxZ) * 0.5; // +3.70m

  const addMezSlab = (cx: number, cz: number, w: number, d: number) => {
    // Structural dark-Narra fascia box (creates the crisp signature brown band from Option 4!)
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, slabThick, d + 0.14), darkNarraMat);
    fascia.position.set(cx, mezY - slabThick * 0.5 - 0.01, cz);
    fascia.castShadow = true;
    fascia.receiveShadow = true;
    mezGroup.add(fascia);

    // Warm golden bronze accent molding stripe along the fascia midpoint
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.17, 0.036, d + 0.17), antiqueBronzeMat);
    trim.position.set(cx, mezY - slabThick * 0.5 - 0.01, cz);
    mezGroup.add(trim);

    // Walkable oiled Narra plank surface flush at exact y = 3.10m
    const plank = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, 0.03, d - 0.04), narraDeckMat);
    plank.position.set(cx, mezY - 0.01, cz);
    plank.receiveShadow = true;
    mezGroup.add(plank);
  };

  addMezSlab(0, northCz, northW, northD);
  addMezSlab((mez.outerMinX + mez.innerMinX) * 0.5, wingCz, wingW, wingD);
  addMezSlab((mez.innerMaxX + mez.outerMaxX) * 0.5, wingCz, wingW, wingD);

  // U-Shaped Mezzanine Safety Railings (Dark Narra Top Drink-Ledge + Matte Iron Vertical Pickets)
  const railDetail = new THREE.Group();
  const rH = mez.railHeight; // 1.02m
  const picketGeo = new THREE.CylinderGeometry(0.016, 0.016, rH - 0.14, 5);
  const postNewelGeo = new THREE.BoxGeometry(0.14, rH + 0.06, 0.14);

  const addMezRailRun = (x1: number, z1: number, x2: number, z2: number) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const cx = (x1 + x2) * 0.5;
    const cz = (z1 + z2) * 0.5;
    const rotY = Math.atan2(x2 - x1, z2 - z1);

    const run = new THREE.Group();
    run.position.set(cx, mezY, cz);
    run.rotation.y = rotY;

    // Lower curb rail & wide smooth dark-Narra top drink-ledge handrail
    const botRail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, len), darkNarraMat);
    botRail.position.y = 0.07;
    run.add(botRail);

    const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, len), wroughtIronMat);
    midRail.position.y = rH * 0.54;
    run.add(midRail);

    const topLedge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.075, len + 0.06), warmTimberMat);
    topLedge.position.y = rH - 0.02;
    topLedge.castShadow = true;
    run.add(topLedge);

    mezGroup.add(run);

    // Endpoint corner newel posts
    for (const [px, pz] of [
      [x1, z1],
      [x2, z2],
    ]) {
      const post = new THREE.Mesh(postNewelGeo, darkNarraMat);
      post.position.set(px, mezY + (rH + 0.06) * 0.5, pz);
      mezGroup.add(post);
    }

    // Crisp matte-iron vertical safety pickets
    const count = Math.max(2, Math.floor(len / 0.22));
    for (let i = 1; i < count; i++) {
      const u = i / count;
      const p = new THREE.Mesh(picketGeo, wroughtIronMat);
      p.position.set(
        THREE.MathUtils.lerp(x1, x2, u),
        mezY + 0.1 + (rH - 0.14) * 0.5,
        THREE.MathUtils.lerp(z1, z2, u)
      );
      railDetail.add(p);
    }
  };

  // Outer U-perimeter safety rails (keeping mid-NW stair portal z in [-4.55, -3.10] wide open!)
  const oMinX = mez.outerMinX + 0.07; // -7.41
  const oMaxX = mez.outerMaxX - 0.07; // +7.41
  const oMinZ = mez.outerMinZ + 0.07; // -6.33
  const oMaxZ = mez.outerMaxZ - 0.07; // +6.53
  const iMinX = mez.innerMinX + 0.07; // -5.18
  const iMaxX = mez.innerMaxX - 0.07; // +5.18
  const iMinZ = mez.innerMinZ - 0.07; // -2.67

  // North outer rail
  addMezRailRun(oMinX, oMinZ, oMaxX, oMinZ);
  // East outer rail
  addMezRailRun(oMaxX, oMinZ, oMaxX, oMaxZ);
  // West outer rail split cleanly around the staircase top-landing entry portal (z in [-4.55, -3.10])
  addMezRailRun(oMinX, oMinZ, oMinX, mez.stairPortalMinZ);
  addMezRailRun(oMinX, mez.stairPortalMaxZ, oMinX, oMaxZ);
  // South end-cap front balcony rails (West & East overlooking the entrance plaza!)
  addMezRailRun(oMinX, oMaxZ, iMinX, oMaxZ);
  addMezRailRun(iMaxX, oMaxZ, oMaxX, oMaxZ);
  // Inner U-shaped courtyard viewing balcony rails (wrapping the lengthened dining court below!)
  addMezRailRun(iMinX, oMaxZ, iMinX, iMinZ);
  addMezRailRun(iMinX, iMinZ, iMaxX, iMinZ);
  addMezRailRun(iMaxX, iMinZ, iMaxX, oMaxZ);

  addDetail(mezGroup, railDetail);

  // North-Center Sunset Bar tucked along the North bridge beneath the 11-blade Sunburst!
  const bar = mez.sunsetBar;
  const barGrp = new THREE.Group();
  barGrp.position.set(bar.cx, mezY, bar.cz);

  const barBase = new THREE.Mesh(new THREE.BoxGeometry(bar.width, bar.height - 0.08, bar.depth), darkNarraMat);
  barBase.position.y = (bar.height - 0.08) * 0.5;
  barBase.castShadow = true;
  barBase.receiveShadow = true;
  barGrp.add(barBase);

  // Warm illuminated bamboo front bar apron
  const barFront = new THREE.Mesh(new THREE.BoxGeometry(bar.width - 0.2, 0.58, 0.04), warmTimberMat);
  barFront.position.set(0, 0.48, bar.depth * 0.5 + 0.01);
  barGrp.add(barFront);
  const barGlowStrip = new THREE.Mesh(new THREE.BoxGeometry(bar.width - 0.16, 0.045, 0.05), sunCoveStripMat);
  barGlowStrip.position.set(0, bar.height - 0.11, bar.depth * 0.5 + 0.02);
  barGrp.add(barGlowStrip);

  const barTop = new THREE.Mesh(new THREE.BoxGeometry(bar.width + 0.18, 0.08, bar.depth + 0.18), warmTimberMat);
  barTop.position.y = bar.height;
  barTop.castShadow = true;
  barGrp.add(barTop);

  // Glowing bar bottles & brass cocktail shaker atop the Sunset Bar
  const bottleColors = [0xd9532f, 0x2ab574, 0xf2b938, 0x3894c8, 0xc7365c];
  for (let b = 0; b < 5; b++) {
    const bx = -1.15 + b * 0.58;
    const bMat = new THREE.MeshStandardMaterial({
      color: bottleColors[b],
      emissive: bottleColors[b],
      emissiveIntensity: 0.35,
      roughness: 0.18,
    });
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 0.24, 8), bMat);
    bottle.position.set(bx, bar.height + 0.16, -0.14);
    barGrp.add(bottle);
  }
  mezGroup.add(barGrp);

  // 4 Mezzanine High-Top Bistro Tables & Stools along West & East Viewing Wings
  const htTopGeo = new THREE.CylinderGeometry(mez.highTopRadius, mez.highTopRadius - 0.02, 0.05, 16);
  const htStemGeo = new THREE.CylinderGeometry(0.036, 0.048, mez.highTopHeight - 0.05, 8);
  const htFootGeo = new THREE.CylinderGeometry(0.24, 0.27, 0.04, 12);
  const stoolSeatGeo = new THREE.CylinderGeometry(0.17, 0.15, 0.045, 12);
  const stoolLegGeo = new THREE.CylinderGeometry(0.024, 0.032, 0.64, 7);

  for (const [hx, hz] of mez.highTopTables) {
    const ht = new THREE.Group();
    ht.position.set(hx, mezY, hz);

    const foot = new THREE.Mesh(htFootGeo, wroughtIronMat);
    foot.position.y = 0.02;
    ht.add(foot);
    const stem = new THREE.Mesh(htStemGeo, wroughtIronMat);
    stem.position.y = (mez.highTopHeight - 0.05) * 0.5 + 0.02;
    ht.add(stem);
    const top = new THREE.Mesh(htTopGeo, teakTopMat);
    top.position.y = mez.highTopHeight;
    top.castShadow = true;
    ht.add(top);

    // Warm tabletop Capiz candle lantern
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.12, 8), capizLanternMat);
    candle.position.y = mez.highTopHeight + 0.085;
    ht.add(candle);

    // Pair of bar stools tucked neatly North & South of each high-top table (keeping walkway open!)
    for (const sz of [-0.62, 0.62]) {
      const sLeg = new THREE.Mesh(stoolLegGeo, wroughtIronMat);
      sLeg.position.set(0, 0.32, sz);
      ht.add(sLeg);
      const sSeat = new THREE.Mesh(stoolSeatGeo, warmTimberMat);
      sSeat.position.set(0, 0.65, sz);
      ht.add(sSeat);
    }

    mezGroup.add(ht);
  }

  root.add(mezGroup);

  // -------------------------------------------------------------------------
  // 5. HERO ARCHITECTURE: 100% WATERTIGHT FULL-SPAN DUAL-PITCHED PAVILION ROOF
  //    (Continuous Zero-Gap Standing-Seam Roof + Backlit Slatted Timber Ceiling +
  //     Cathedral King-Post Trusses + Closed North/South Gables + Sculpted 11-Blade
  //     3D Arched Warm-Wood Sunrise Crest Fan Canopy!)
  // -------------------------------------------------------------------------
  const roofGroup = new THREE.Group();
  const roofDetail = new THREE.Group();

  const roofHalfSpanX = 8.08; // Full width 16.16m covering West & East mezzanine eaves with overhang
  const roofMinZ = -6.62;
  const roofMaxZ = 6.96;
  const roofLenZ = roofMaxZ - roofMinZ; // 13.58m
  const roofCenterZ = (roofMinZ + roofMaxZ) * 0.5; // +0.17m
  const roofEaveY = 5.66; // Outer eave height at |x| = 8.08m
  const roofRidgeY = 7.36; // Central ridge height at x = 0m
  const roofRise = roofRidgeY - roofEaveY; // 1.70m
  const roofSlope = roofRise / roofHalfSpanX; // 0.2104 (11.88 deg pitch)
  const roofTiltAngle = Math.atan2(roofRise, roofHalfSpanX);
  const roofYAt = (x: number) => roofRidgeY - Math.abs(x) * roofSlope;

  // 5A. Structural Upper Mezzanine Columns rising flush to the exact underside of the pitched roof
  for (const [px, pz] of mez.canopyPosts) {
    const colTopY = roofYAt(px) - 0.14;
    const colH = colTopY - mezY;

    const baseShoe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.22), wroughtIronMat);
    baseShoe.position.set(px, mezY + 0.08, pz);
    roofGroup.add(baseShoe);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.102, colH, 8), darkNarraMat);
    shaft.position.set(px, mezY + colH * 0.5, pz);
    shaft.castShadow = true;
    roofGroup.add(shaft);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.26), antiqueBronzeMat);
    cap.position.set(px, colTopY, pz);
    roofGroup.add(cap);
  }

  // Twin slender North-rail support columns tucked cleanly at the outer North rail to anchor the North gable
  for (const nx of [-2.25, 2.25]) {
    const colTopY = roofYAt(nx) - 0.16;
    const colH = colTopY - mezY;
    const baseShoe = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.2), wroughtIronMat);
    baseShoe.position.set(nx, mezY + 0.07, -6.28);
    roofGroup.add(baseShoe);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.092, colH, 8), darkNarraMat);
    shaft.position.set(nx, mezY + colH * 0.5, -6.28);
    shaft.castShadow = true;
    roofGroup.add(shaft);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.24), antiqueBronzeMat);
    cap.position.set(nx, colTopY, -6.28);
    roofGroup.add(cap);
  }

  // 5B. Continuous Full-Span Dual-Pitched Roof Halves (West -8.08..0 & East 0..+8.08 — ZERO GAPS!)
  const slopeSpanW = Math.hypot(roofHalfSpanX, roofRise); // 8.257m exact sloped run from eave to ridge
  const buildFullRoofHalf = (side: -1 | 1) => {
    const cg = new THREE.Group();
    const ccx = side * (roofHalfSpanX * 0.5); // ±4.04m
    const ccy = (roofEaveY + roofRidgeY) * 0.5; // 6.51m
    const tiltAngle = side < 0 ? roofTiltAngle : -roofTiltAngle;

    cg.position.set(ccx, ccy, roofCenterZ);
    cg.rotation.z = tiltAngle;

    const beamH = 0.26;
    const beamT = 0.2;
    const innerDir = side < 0 ? 1 : -1;

    // Layer 1: Bold Warm-Walnut Perimeter Fascia Bargeboards & Outer Eave Beam + Antique-Bronze Drip Flashing
    for (const sz of [-1, 1]) {
      const bargeBeam = new THREE.Mesh(new THREE.BoxGeometry(slopeSpanW + 0.16, beamH, beamT), darkNarraMat);
      bargeBeam.position.set(0, 0, sz * (roofLenZ * 0.5 - beamT * 0.5));
      bargeBeam.castShadow = true;
      cg.add(bargeBeam);

      const bargeTrim = new THREE.Mesh(new THREE.BoxGeometry(slopeSpanW + 0.2, 0.048, 0.055), antiqueBronzeMat);
      bargeTrim.position.set(0, beamH * 0.5 + 0.025, sz * (roofLenZ * 0.5 + 0.01));
      cg.add(bargeTrim);
    }

    // Outer eave beam & bronze gutter lip
    const outerEaveBeam = new THREE.Mesh(new THREE.BoxGeometry(beamT, beamH, roofLenZ + 0.06), darkNarraMat);
    outerEaveBeam.position.set(-innerDir * (slopeSpanW * 0.5 - beamT * 0.5), 0, 0);
    outerEaveBeam.castShadow = true;
    cg.add(outerEaveBeam);

    const outerEaveTrim = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.048, roofLenZ + 0.14), antiqueBronzeMat);
    outerEaveTrim.position.set(-innerDir * (slopeSpanW * 0.5 + 0.01), beamH * 0.5 + 0.025, 0);
    cg.add(outerEaveTrim);

    // Layer 2: Continuous Watertight Standing-Seam Terracotta-Bronze Roof Deck (overlaps 0.14m at ridge!)
    const deckW = slopeSpanW + 0.18;
    const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.085, roofLenZ + 0.12), standingSeamRoofMat);
    upperDeck.position.set(innerDir * 0.05, beamH * 0.5 + 0.045, 0);
    upperDeck.castShadow = true;
    upperDeck.receiveShadow = true;
    cg.add(upperDeck);

    // Raised architectural standing-seam ribs spanning cleanly from outer eave all the way to the ridge
    const seamCount = 17;
    const seamGeo = new THREE.BoxGeometry(deckW - 0.04, 0.058, 0.048);
    for (let s = 0; s < seamCount; s++) {
      const sz = -roofLenZ * 0.48 + (s / (seamCount - 1)) * (roofLenZ * 0.96);
      const rib = new THREE.Mesh(seamGeo, antiqueBronzeMat);
      rib.position.set(innerDir * 0.04, beamH * 0.5 + 0.102, sz);
      cg.add(rib);
    }

    // Layer 3: Continuous Glowing Warm Cream-Amber Backlit Coffered Ceiling Backing + Dual Cove Strips
    const ceilingBounce = new THREE.Mesh(
      new THREE.BoxGeometry(slopeSpanW + 0.08, 0.04, roofLenZ - 0.16),
      slatCeilingBackMat
    );
    ceilingBounce.position.set(innerDir * 0.04, beamH * 0.5 - 0.04, 0);
    cg.add(ceilingBounce);

    for (const sx of [-slopeSpanW * 0.34, 0, slopeSpanW * 0.34]) {
      const soffitGlow = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.032, roofLenZ - 0.44), sunCoveStripMat);
      soffitGlow.position.set(sx, 0.015, 0);
      cg.add(soffitGlow);
    }

    // Layer 4: Crisp Walnut Coffered Underside Rafter Slats + Longitudinal Purlins (Zero interior gaps!)
    const slatCount = 21;
    const slatGeo = new THREE.BoxGeometry(slopeSpanW - 0.18, 0.135, 0.105);
    for (let i = 0; i < slatCount; i++) {
      const sz = -roofLenZ * 0.46 + (i / (slatCount - 1)) * (roofLenZ * 0.92);
      const slat = new THREE.Mesh(slatGeo, slatLouverMat);
      slat.position.set(0, -0.045, sz);
      slat.castShadow = true;
      cg.add(slat);
    }

    for (const px of [-slopeSpanW * 0.24, slopeSpanW * 0.18]) {
      const purlin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, roofLenZ - 0.24), darkNarraMat);
      purlin.position.set(px, -0.02, 0);
      cg.add(purlin);
    }

    roofGroup.add(cg);
  };
  buildFullRoofHalf(-1);
  buildFullRoofHalf(1);

  // Watertight Central Ridge Beam & Sculpted Antique-Bronze Standing-Seam Ridge Cap (seals x = 0 cleanly!)
  const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, roofLenZ + 0.16), darkNarraMat);
  ridgeBeam.position.set(0, roofRidgeY + 0.04, roofCenterZ);
  ridgeBeam.castShadow = true;
  roofGroup.add(ridgeBeam);

  const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, roofLenZ + 0.22), antiqueBronzeMat);
  ridgeCap.position.set(0, roofRidgeY + 0.22, roofCenterZ);
  roofGroup.add(ridgeCap);

  // 5C. Exposed Cathedral Walnut King-Post Trusses & Closed North/South Gable Tympanums (ZERO GABLE GAPS!)
  const buildGableTympanum = (gz: number, isFront: boolean) => {
    const gg = new THREE.Group();
    const baseY = 6.02;
    const halfBaseW = (roofRidgeY - baseY) / roofSlope; // 6.37m -> meets sloped soffit cleanly!

    const triShape = new THREE.Shape();
    triShape.moveTo(-halfBaseW, baseY);
    triShape.lineTo(halfBaseW, baseY);
    triShape.lineTo(0, roofRidgeY + 0.04);
    triShape.closePath();

    // Solid gable backing wall so no sky or void ever leaks through either end of the pitched roof
    const gableBack = new THREE.Mesh(
      new THREE.ExtrudeGeometry(triShape, { depth: 0.14, bevelEnabled: false }),
      isFront ? slatCeilingBackMat : exteriorStuccoMat
    );
    gableBack.position.set(0, 0, gz - 0.07);
    gableBack.castShadow = true;
    gableBack.receiveShadow = true;
    gg.add(gableBack);

    // Horizontal bottom walnut tie-beam framing the gable base
    const tieBeam = new THREE.Mesh(new THREE.BoxGeometry(halfBaseW * 2 + 0.14, 0.18, 0.22), darkNarraMat);
    tieBeam.position.set(0, baseY, gz);
    tieBeam.castShadow = true;
    gg.add(tieBeam);

    // Decorative vertical walnut gable battens across the tympanum face
    const faceOff = isFront ? 0.085 : -0.085;
    for (let k = -5; k <= 5; k++) {
      const bx = k * 1.02;
      const topY = roofYAt(bx) - 0.04;
      const bH = topY - baseY;
      if (bH < 0.15) continue;
      const batten = new THREE.Mesh(new THREE.BoxGeometry(0.085, bH, 0.055), darkNarraMat);
      batten.position.set(bx, baseY + bH * 0.5, gz + faceOff);
      gg.add(batten);
    }

    // Rear North gable gets a warm glowing semicircular Capiz fanlight overlooking Sunrise Hub!
    if (!isFront) {
      const fanGlow = new THREE.Mesh(new THREE.CircleGeometry(0.95, 20, 0, Math.PI), capizWindowMat);
      fanGlow.position.set(0, baseY + 0.12, gz - 0.095);
      fanGlow.rotation.y = Math.PI;
      gg.add(fanGlow);
      const fanRim = new THREE.Mesh(new THREE.TorusGeometry(0.97, 0.055, 7, 22, Math.PI), darkNarraMat);
      fanRim.position.set(0, baseY + 0.12, gz - 0.095);
      fanRim.rotation.y = Math.PI;
      gg.add(fanRim);
    }

    roofGroup.add(gg);
  };

  buildGableTympanum(roofMinZ + 0.16, false); // Closed North rear gable (facing Sunrise Hub)
  buildGableTympanum(roofMaxZ - 0.16, true); // Closed South front gable (behind Sunrise Crest)

  // 3 Grand Exposed Walnut Cathedral King-Post Trusses spanning across the interior dining hall
  for (const tz of [-2.75, 1.85, 6.42]) {
    const trussY = 6.08;
    const spanW = 10.95; // Spans cleanly between inner mezzanine columns (-5.42 .. +5.42)
    const tie = new THREE.Mesh(new THREE.BoxGeometry(spanW, 0.18, 0.18), darkNarraMat);
    tie.position.set(0, trussY, tz);
    tie.castShadow = true;
    roofGroup.add(tie);

    const kingH = roofRidgeY - trussY - 0.08;
    const kingPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, kingH, 0.16), darkNarraMat);
    kingPost.position.set(0, trussY + kingH * 0.5, tz);
    roofGroup.add(kingPost);

    // Diagonal queen struts fanning upward from truss center to sloped rafters
    for (const sx of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.35, 0.11), warmTimberMat);
      strut.position.set(sx * 1.45, trussY + 0.56, tz);
      strut.rotation.z = sx * 1.12;
      roofDetail.add(strut);
    }
  }

  // 5D. HERO FOCAL POINT: 3D ARCHED WARM-WOOD 11-BLADE SUNRISE CREST CANOPY
  //     + LAYERED GLOWING GOLDEN RISING HALF-SUN MEDALLION (Crowning the South Front Gable!)
  const crestHubZ = roofMaxZ + 0.06; // +7.02m — cleanly mounted on front gable fascia so petals arch forward!
  const crestHubY = 6.24; // Seated proudly at the focal center of the front gable

  // Parametric 3D Sculpted Curved Warm-Wood Paddle Petal Builder:
  // Builds a solid beveled 3D wood airfoil petal that fans radially along +Y while arching gracefully
  // forward (+Z) over the courtyard approach like a sculpted laminated-timber sunburst canopy!
  const buildCurvedSunburstPetalGeo = (): THREE.BufferGeometry => {
    const rStart = 0.82;
    const rEnd = 4.92;
    const lenSegs = 18;
    const ringPts = 8; // Closed beveled elliptical/paddle cross-section

    const secX: number[] = [];
    const secZ: number[] = [];
    for (let j = 0; j <= ringPts; j++) {
      const a = (j / ringPts) * Math.PI * 2;
      secX.push(Math.cos(a));
      const sz = Math.sin(a);
      secZ.push(Math.sign(sz) * Math.pow(Math.abs(sz), 0.78));
    }

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const evalPetalCenter = (t: number): { y: number; z: number; halfW: number; halfT: number } => {
      const y = THREE.MathUtils.lerp(rStart, rEnd, t);
      // Graceful forward cantilevered arch sweeping ~1.52m forward over the front plaza!
      const z = 0.4 * t + 1.12 * t * t;
      // Sculpted paddle silhouette: sleek 0.11m root -> 0.47m broad blade -> smooth semicircular rounded tip
      let halfW: number;
      if (t <= 0.76) {
        const u = t / 0.76;
        halfW = 0.105 + 0.365 * Math.pow(u, 0.88);
      } else {
        const uTip = (t - 0.76) / 0.24;
        halfW = 0.47 * Math.sqrt(Math.max(0.0004, 1 - uTip * uTip));
      }
      const halfT = THREE.MathUtils.lerp(0.115, 0.042, Math.pow(t, 1.35));
      return { y, z, halfW, halfT };
    };

    for (let i = 0; i <= lenSegs; i++) {
      const t = i / lenSegs;
      const cur = evalPetalCenter(t);
      const tNext = Math.min(1, t + 0.01);
      const tPrev = Math.max(0, t - 0.01);
      const pNext = evalPetalCenter(tNext);
      const pPrev = evalPetalCenter(tPrev);
      const dy = pNext.y - pPrev.y;
      const dz = pNext.z - pPrev.z;
      const invL = 1 / Math.hypot(dy, dz);
      const ny = -dz * invL;
      const nz = dy * invL;

      for (let j = 0; j <= ringPts; j++) {
        const px = secX[j] * cur.halfW;
        const offN = secZ[j] * cur.halfT;
        const py = cur.y + ny * offN;
        const pz = cur.z + nz * offN;
        positions.push(px, py, pz);
        uvs.push(j / ringPts, t * 2.2);
      }
    }

    const stride = ringPts + 1;
    for (let i = 0; i < lenSegs; i++) {
      for (let j = 0; j < ringPts; j++) {
        const a = i * stride + j;
        const b = (i + 1) * stride + j;
        const c = (i + 1) * stride + (j + 1);
        const d = i * stride + (j + 1);
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    // Cap the root end (t = 0) cleanly where it seats into the golden half-sun hub
    const rootCenterIdx = positions.length / 3;
    const rootCenter = evalPetalCenter(0);
    positions.push(0, rootCenter.y, rootCenter.z);
    uvs.push(0.5, 0);
    for (let j = 0; j < ringPts; j++) {
      indices.push(rootCenterIdx, j, j + 1);
    }

    // Cap the rounded outer tip cleanly
    const tipCenterIdx = positions.length / 3;
    const tipCenter = evalPetalCenter(1);
    positions.push(0, tipCenter.y, tipCenter.z);
    uvs.push(0.5, 2.2);
    const tipRingStart = lenSegs * stride;
    for (let j = 0; j < ringPts; j++) {
      indices.push(tipCenterIdx, tipRingStart + j + 1, tipRingStart + j);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  // Matching curved underside structural walnut spine rib & twin glowing amber cove strips
  const buildPetalUndersideCurve = (xOff: number, zBias: number): THREE.CatmullRomCurve3 => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = 0.04 + (i / 10) * 0.86;
      const y = THREE.MathUtils.lerp(0.82, 4.92, t);
      const z = 0.4 * t + 1.12 * t * t;
      const halfT = THREE.MathUtils.lerp(0.115, 0.042, Math.pow(t, 1.35));
      pts.push(new THREE.Vector3(xOff, y, z + halfT + zBias));
    }
    return new THREE.CatmullRomCurve3(pts);
  };

  const curvedPetalGeo = buildCurvedSunburstPetalGeo();
  const spineRibGeo = new THREE.TubeGeometry(buildPetalUndersideCurve(0, 0.025), 16, 0.048, 6, false);
  const coveLeftGeo = new THREE.TubeGeometry(buildPetalUndersideCurve(-0.085, 0.012), 14, 0.022, 5, false);
  const coveRightGeo = new THREE.TubeGeometry(buildPetalUndersideCurve(0.085, 0.012), 14, 0.022, 5, false);

  const sunburst = new THREE.Group();
  sunburst.position.set(0, crestHubY, crestHubZ);

  // Layered Glowing Golden Rising Half-Sun Core Medallion (clean focal hub matching Option 4!)
  const halfSunShape = new THREE.Shape();
  halfSunShape.absarc(0, 0, 0.9, 0, Math.PI, false);
  halfSunShape.closePath();
  const halfSunGeo = new THREE.ExtrudeGeometry(halfSunShape, {
    depth: 0.3,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 28,
  });
  halfSunGeo.translate(0, 0, -0.15);
  const halfSunMesh = new THREE.Mesh(halfSunGeo, brassSunHubMat);
  halfSunMesh.castShadow = true;
  sunburst.add(halfSunMesh);

  // Warm glowing inner sun-disc face & concentric antique-bronze / dark-walnut halo arcs
  const innerSunFace = new THREE.Mesh(new THREE.CircleGeometry(0.66, 24, 0, Math.PI), sunCoveStripMat);
  innerSunFace.position.z = 0.2;
  sunburst.add(innerSunFace);

  const hubOuterArc = new THREE.Mesh(new THREE.TorusGeometry(0.97, 0.068, 8, 28, Math.PI), darkNarraMat);
  sunburst.add(hubOuterArc);
  const hubGoldArc = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.036, 7, 24, Math.PI), antiqueBronzeMat);
  hubGoldArc.position.z = 0.18;
  sunburst.add(hubGoldArc);

  // Clean horizontal antique-bronze horizon bar closing the flat bottom of the rising half-sun medallion
  const sunHorizonBar = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.11, 0.34), darkNarraMat);
  sunHorizonBar.position.set(0, -0.02, 0);
  sunburst.add(sunHorizonBar);
  const sunHorizonGold = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.045, 0.37), antiqueBronzeMat);
  sunHorizonGold.position.set(0, 0.02, 0);
  sunburst.add(sunHorizonGold);

  // 11 Sculpted 3D Arched Warm-Wood Radiating Canopy Petals (sweeping wing-to-wing from -82° to +82°!)
  const bladeCount = 11;
  const maxFanAngle = THREE.MathUtils.degToRad(82);
  for (let i = 0; i < bladeCount; i++) {
    const u = i / (bladeCount - 1);
    const angle = THREE.MathUtils.lerp(-maxFanAngle, maxFanAngle, u);
    const centerFactor = 1 - Math.abs(u - 0.5) * 0.12; // Slightly taller sovereign crown blades at top-center!

    const bladeGrp = new THREE.Group();
    bladeGrp.rotation.z = -angle;
    bladeGrp.scale.set(0.95 + centerFactor * 0.07, centerFactor * 1.02, 1.0);

    const bladeMesh = new THREE.Mesh(curvedPetalGeo, sunburstPetalMat);
    bladeMesh.castShadow = true;
    bladeMesh.receiveShadow = true;
    bladeGrp.add(bladeMesh);

    // Sculpted curved dark-walnut underside structural spine rib
    const spineMesh = new THREE.Mesh(spineRibGeo, darkNarraMat);
    bladeGrp.add(spineMesh);

    // Twin warm recessed golden-amber LED cove strips glowing cleanly along the curved petal underside
    const coveL = new THREE.Mesh(coveLeftGeo, sunCoveStripMat);
    const coveR = new THREE.Mesh(coveRightGeo, sunCoveStripMat);
    bladeGrp.add(coveL, coveR);

    sunburst.add(bladeGrp);
  }

  roofGroup.add(sunburst);
  addDetail(roofGroup, roofDetail);
  root.add(roofGroup);

  // -------------------------------------------------------------------------
  // 6. INSTANCED MULTI-COLORED TRIANGULAR FILIPINO FIESTA BANDERITAS BUNTING
  //    & OVERHEAD MEZZANINE FESTOON EDISON STRING LIGHTS (Zero messy poles!)
  // -------------------------------------------------------------------------
  const buntingRuns: [THREE.Vector3, THREE.Vector3, number, number][] = [
    // Iconic Option 4 Front Fiesta Swag spanning West Eave -> Under Golden Half-Sun Hub -> East Eave!
    [new THREE.Vector3(-7.75, 5.58, 6.88), new THREE.Vector3(-4.82, 6.08, 6.88), 0.18, 12],
    [new THREE.Vector3(-4.82, 6.08, 6.88), new THREE.Vector3(0, 6.02, 6.96), 0.28, 18],
    [new THREE.Vector3(0, 6.02, 6.96), new THREE.Vector3(4.82, 6.08, 6.88), 0.28, 18],
    [new THREE.Vector3(4.82, 6.08, 6.88), new THREE.Vector3(7.75, 5.58, 6.88), 0.18, 12],
    // Inner West & East interior balcony swags overlooking the dining courtyard
    [new THREE.Vector3(-5.15, 5.95, -2.65), new THREE.Vector3(-5.15, 5.95, 6.45), 0.3, 26],
    [new THREE.Vector3(5.15, 5.95, -2.65), new THREE.Vector3(5.15, 5.95, 6.45), 0.3, 26],
    // Rear North interior truss swag framing the Sunset Bar
    [new THREE.Vector3(-5.15, 5.95, -2.75), new THREE.Vector3(5.15, 5.95, -2.75), 0.26, 22],
    // Festive colorful fiesta bunting draped across the Ground-Level Central Rear Portal (Option 4!)
    [new THREE.Vector3(-2.18, 2.74, -2.72), new THREE.Vector3(2.18, 2.74, -2.72), 0.24, 14],
    [new THREE.Vector3(-2.18, 2.74, -6.22), new THREE.Vector3(2.18, 2.74, -6.22), 0.24, 14],
  ];

  // Build crisp triangular pennant geometry pointing downward (-Y)
  const flagShape = new THREE.Shape();
  flagShape.moveTo(-0.11, 0);
  flagShape.lineTo(0.11, 0);
  flagShape.lineTo(0, -0.28);
  flagShape.closePath();
  const flagGeo = new THREE.ShapeGeometry(flagShape);

  const fiestaPalette = [
    new THREE.Color(0xe63946), // Fiesta Crimson Red
    new THREE.Color(0xffbe0b), // Sunburst Saffron Gold
    new THREE.Color(0x00b4d8), // Tropical Turquoise
    new THREE.Color(0x2a9d8f), // Emerald Fiesta Green
    new THREE.Color(0xf77f00), // Sunset Tangerine
    new THREE.Color(0xc7388e), // Bougainvillea Magenta
    new THREE.Color(0x3a86ff), // Royal Fiesta Blue
  ];

  const flagPlacements: { pos: THREE.Vector3; yaw: number; color: THREE.Color }[] = [];
  const buntingRopeGeos: THREE.BufferGeometry[] = [];
  let flagColorIdx = 0;

  for (const [start, end, sag, count] of buntingRuns) {
    const mid = start.clone().lerp(end, 0.5);
    mid.y -= sag;
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    buntingRopeGeos.push(new THREE.TubeGeometry(curve, 12, 0.008, 4, false));

    const dir = end.clone().sub(start);
    const yaw = Math.atan2(dir.x, dir.z) + Math.PI / 2;

    for (let i = 1; i <= count; i++) {
      const u = i / (count + 1);
      const pt = curve.getPoint(u);
      flagPlacements.push({
        pos: pt,
        yaw,
        color: fiestaPalette[flagColorIdx % fiestaPalette.length],
      });
      flagColorIdx++;
    }
  }

  const buntingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x382010,
    emissiveIntensity: 0.22,
    roughness: 0.62,
    side: THREE.DoubleSide,
  });
  const buntingI = new THREE.InstancedMesh(flagGeo, buntingMat, flagPlacements.length);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < flagPlacements.length; i++) {
    const fp = flagPlacements[i];
    dummy.position.copy(fp.pos);
    dummy.rotation.set(0, fp.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    buntingI.setMatrixAt(i, dummy.matrix);
    buntingI.setColorAt(i, fp.color);
  }
  buntingI.instanceMatrix.needsUpdate = true;
  if (buntingI.instanceColor) buntingI.instanceColor.needsUpdate = true;
  buntingI.computeBoundingSphere();
  root.add(buntingI);

  // Overhead Warm Edison Festoon String Lights along Wing Canopies & Spanning Lengthened Courtyard
  const festoonStrands: [THREE.Vector3, THREE.Vector3, number, number][] = [
    // Under West & East Slatted Wing Canopies
    [new THREE.Vector3(-6.36, 5.7, -6.2), new THREE.Vector3(-6.36, 5.7, 6.45), 0.14, 16],
    [new THREE.Vector3(6.36, 5.7, -6.2), new THREE.Vector3(6.36, 5.7, 6.45), 0.14, 16],
    // Under Rear North Pergola in front of Sunset Bar
    [new THREE.Vector3(-5.1, 5.88, -4.55), new THREE.Vector3(5.1, 5.88, -4.55), 0.2, 12],
    // Clean high festoon wires across the lengthened dining courtyard (aligned to inner eaves, zero clutter!)
    [new THREE.Vector3(-5.05, 5.72, 0.25), new THREE.Vector3(5.05, 5.72, 0.25), 0.32, 10],
    [new THREE.Vector3(-5.05, 5.72, 3.75), new THREE.Vector3(5.05, 5.72, 3.75), 0.32, 10],
  ];

  const bulbPositions: THREE.Vector3[] = [];
  for (const [start, end, sag, count] of festoonStrands) {
    const mid = start.clone().lerp(end, 0.5);
    mid.y -= sag;
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    buntingRopeGeos.push(new THREE.TubeGeometry(curve, 12, 0.009, 4, false));
    for (let i = 1; i <= count; i++) {
      bulbPositions.push(curve.getPoint(i / (count + 1)));
    }
  }

  const mergedRopes = mergeGeometries(buntingRopeGeos, false);
  buntingRopeGeos.forEach((g) => g.dispose());
  if (mergedRopes) {
    root.add(new THREE.Mesh(mergedRopes, wroughtIronMat));
  }

  const bulbGeo = new THREE.SphereGeometry(0.048, 8, 6);
  const bulbI = new THREE.InstancedMesh(bulbGeo, bistroBulbMat, bulbPositions.length);
  for (let i = 0; i < bulbPositions.length; i++) {
    const pt = bulbPositions[i];
    dummy.position.set(pt.x, pt.y - 0.055, pt.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1.25, 1);
    dummy.updateMatrix();
    bulbI.setMatrixAt(i, dummy.matrix);
  }
  bulbI.instanceMatrix.needsUpdate = true;
  bulbI.computeBoundingSphere();
  root.add(bulbI);

  // Hanging Cream Capiz / Paper Lanterns suspended via bronze cords from the courtyard festoon wires
  const floatingLanternCoords: [number, number, number][] = [
    [0, 5.05, 0.25],
    [0, 4.98, 3.75],
    [-2.4, 5.22, 0.25],
    [2.4, 5.22, 0.25],
    [-2.4, 5.18, 3.75],
    [2.4, 5.18, 3.75],
  ];
  const lanternBodyGeo = new THREE.OctahedronGeometry(0.22, 1);
  const lanternCapGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.05, 8);
  for (const [lx, ly, lz] of floatingLanternCoords) {
    const lg = new THREE.Group();
    lg.position.set(lx, ly, lz);
    // Exact quadratic catenary height of the overhead courtyard festoon wire at x = lx (span -5.05..5.05, sag 0.32)
    const uWire = (lx + 5.05) / 10.1;
    const wireY = 5.72 - 2 * uWire * (1 - uWire) * 0.32;
    const cordLen = Math.max(0.08, wireY - (ly + 0.24));
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, cordLen, 5), wroughtIronMat);
    cord.position.y = 0.24 + cordLen * 0.5;
    lg.add(cord);

    const body = new THREE.Mesh(lanternBodyGeo, capizLanternMat);
    body.scale.set(1, 1.15, 1);
    lg.add(body);
    const topC = new THREE.Mesh(lanternCapGeo, antiqueBronzeMat);
    topC.position.y = 0.24;
    lg.add(topC);
    const botC = new THREE.Mesh(lanternCapGeo, antiqueBronzeMat);
    botC.position.y = -0.24;
    lg.add(botC);
    root.add(lg);
  }

  // -------------------------------------------------------------------------
  // 7. WALKABLE NW EXTERIOR TIMBER-AND-STONE STAIRCASE (0.025m -> 3.10m)
  //    Cleanly hugs the NW outer flank (x in [-8.72, -7.55], 0.89m clear of ring!)
  // -------------------------------------------------------------------------
  const st = FEAST_HALL_SPEC.rooftopStair;
  const stairGrp = new THREE.Group();
  const stairW = st.maxX - st.minX; // 1.17m clear walkable treads
  const stairMidX = (st.minX + st.maxX) * 0.5; // -8.135m
  const runLen = st.startZ - st.topRunZ; // 3.45m
  const totalRise = st.topY - st.bottomY; // 3.075m
  const stepRun = runLen / st.stepCount;
  const stepRise = totalRise / st.stepCount;

  // Solid stepped Manila adobe stone carriage base + warm limestone treads + glowing riser strips
  for (let i = 0; i < st.stepCount; i++) {
    const treadTopY = st.bottomY + (i + 1) * stepRise;
    const stepCz = st.startZ - (i + 0.5) * stepRun;

    const riserMass = new THREE.Mesh(
      new THREE.BoxGeometry(stairW, treadTopY - 0.03, stepRun + 0.02),
      adobePlinthMat
    );
    riserMass.position.set(stairMidX, (treadTopY - 0.03) * 0.5, stepCz);
    riserMass.castShadow = true;
    riserMass.receiveShadow = true;
    stairGrp.add(riserMass);

    const tread = new THREE.Mesh(
      new THREE.BoxGeometry(stairW + 0.04, 0.045, stepRun + 0.04),
      limestoneTrimMat
    );
    tread.position.set(stairMidX, treadTopY - 0.02, stepCz + 0.01);
    tread.receiveShadow = true;
    stairGrp.add(tread);

    // Subtle warm step edge marker light on every 3rd step for twilight visibility
    if (i % 3 === 1) {
      const stepGlow = new THREE.Mesh(
        new THREE.BoxGeometry(stairW - 0.24, 0.025, 0.02),
        sunCoveStripMat
      );
      stepGlow.position.set(stairMidX, treadTopY - 0.055, stepCz + stepRun * 0.5 + 0.015);
      stairGrp.add(stepGlow);
    }
  }

  // Top landing platform flush with mezzanine floorY (3.10m)
  const landingD = st.topRunZ - st.landingMinZ;
  const landingCz = (st.landingMinZ + st.topRunZ) * 0.5;
  const landingMass = new THREE.Mesh(
    new THREE.BoxGeometry(stairW, st.topY - 0.04, landingD),
    adobePlinthMat
  );
  landingMass.position.set(stairMidX, (st.topY - 0.04) * 0.5, landingCz);
  landingMass.castShadow = true;
  landingMass.receiveShadow = true;
  stairGrp.add(landingMass);

  const landingDeck = new THREE.Mesh(
    new THREE.BoxGeometry(stairW + 0.06, 0.05, landingD + 0.04),
    narraDeckMat
  );
  landingDeck.position.set(stairMidX, st.topY - 0.02, landingCz);
  landingDeck.receiveShadow = true;
  stairGrp.add(landingDeck);

  // Sculpted Outer West Cheek Wall + Sloped Dark-Narra Handrail + North Landing Parapet
  const cheekW = st.minX - st.wallOuterX; // 0.12m
  const cheekCx = (st.wallOuterX + st.minX) * 0.5;
  const cheekShape = new THREE.Shape();
  cheekShape.moveTo(st.startZ + 0.08, 0);
  cheekShape.lineTo(st.startZ + 0.08, st.bottomY + 0.96);
  cheekShape.lineTo(st.topRunZ, st.topY + 1.02);
  cheekShape.lineTo(st.landingMinZ - 0.06, st.topY + 1.02);
  cheekShape.lineTo(st.landingMinZ - 0.06, 0);
  cheekShape.closePath();

  const cheekGeo = new THREE.ExtrudeGeometry(cheekShape, { depth: cheekW, bevelEnabled: false });
  cheekGeo.rotateY(-Math.PI / 2);
  cheekGeo.translate(cheekCx + cheekW * 0.5, 0, 0);
  const cheekMesh = new THREE.Mesh(cheekGeo, adobePlinthMat);
  cheekMesh.castShadow = true;
  cheekMesh.receiveShadow = true;
  stairGrp.add(cheekMesh);

  // Unified Bahay-na-Bato Cream Stucco Upper Cladding + Limestone Water-Table + Dark-Narra Pilasters
  // on the outer West cheek face so the NW staircase blends seamlessly with the 1st-floor exterior wall!
  const cheekStuccoShape = new THREE.Shape();
  cheekStuccoShape.moveTo(st.startZ + 0.04, plinthH + 0.04);
  cheekStuccoShape.lineTo(st.startZ + 0.04, st.bottomY + 0.91);
  cheekStuccoShape.lineTo(st.topRunZ, st.topY + 0.96);
  cheekStuccoShape.lineTo(st.landingMinZ - 0.02, st.topY + 0.96);
  cheekStuccoShape.lineTo(st.landingMinZ - 0.02, plinthH + 0.04);
  cheekStuccoShape.closePath();
  const cheekStuccoGeo = new THREE.ExtrudeGeometry(cheekStuccoShape, { depth: 0.032, bevelEnabled: false });
  cheekStuccoGeo.rotateY(-Math.PI / 2);
  cheekStuccoGeo.translate(st.wallOuterX + 0.008, 0, 0);
  const cheekStuccoMesh = new THREE.Mesh(cheekStuccoGeo, exteriorStuccoMat);
  cheekStuccoMesh.receiveShadow = true;
  stairGrp.add(cheekStuccoMesh);

  const cheekSpanZ = st.startZ - st.landingMinZ + 0.14;
  const cheekMidZ = (st.landingMinZ - 0.06 + st.startZ + 0.08) * 0.5;
  const cheekLedge = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.072, cheekSpanZ),
    limestoneTrimMat
  );
  cheekLedge.position.set(st.wallOuterX - 0.018, plinthH + 0.024, cheekMidZ);
  stairGrp.add(cheekLedge);

  // Rhythmic vertical dark-Narra trim pilasters articulating the outer stair cheek wall
  const stairPilasterZs = [st.landingMinZ + 0.02, st.topRunZ, (st.topRunZ + st.startZ) * 0.5];
  for (const pz of stairPilasterZs) {
    const pTopY =
      pz <= st.topRunZ
        ? st.topY + 0.96
        : st.bottomY + 0.94 + ((st.startZ - pz) / runLen) * totalRise;
    const pH = pTopY - plinthH - 0.04;
    if (pH > 0.25) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.08, pH, 0.16), darkNarraMat);
      sp.position.set(st.wallOuterX - 0.02, plinthH + 0.04 + pH * 0.5, pz);
      sp.castShadow = true;
      stairGrp.add(sp);
    }
  }

  // Sloped Narra top handrail & antique-bronze accent bead along the stair climb
  const railSlopeLen = Math.hypot(runLen, totalRise);
  const railSlopeAngle = Math.atan2(totalRise, runLen);
  const stairHandrail = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.075, railSlopeLen + 0.16),
    darkNarraMat
  );
  stairHandrail.position.set(
    cheekCx,
    (st.bottomY + st.topY) * 0.5 + 1.0,
    (st.startZ + st.topRunZ) * 0.5
  );
  stairHandrail.rotation.x = railSlopeAngle;
  stairGrp.add(stairHandrail);

  const stairBronzeTrim = new THREE.Mesh(
    new THREE.BoxGeometry(0.028, 0.024, railSlopeLen + 0.14),
    antiqueBronzeMat
  );
  stairBronzeTrim.position.set(
    st.wallOuterX - 0.025,
    (st.bottomY + st.topY) * 0.5 + 0.955,
    (st.startZ + st.topRunZ) * 0.5
  );
  stairBronzeTrim.rotation.x = railSlopeAngle;
  stairGrp.add(stairBronzeTrim);

  // Horizontal dark-Narra cap along top landing parapet
  const landingTopCap = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.075, landingD + 0.12),
    darkNarraMat
  );
  landingTopCap.position.set(cheekCx, st.topY + 1.02, landingCz - 0.03);
  stairGrp.add(landingTopCap);

  // North top-landing parapet guard wall (dressed with matching stucco upper panel & dark-Narra cap)
  const northGuardW = st.maxX - st.wallOuterX + 0.06;
  const northGuardCx = (st.wallOuterX + st.maxX) * 0.5;
  const northGuardBase = new THREE.Mesh(
    new THREE.BoxGeometry(northGuardW, plinthH + 0.02, 0.14),
    adobePlinthMat
  );
  northGuardBase.position.set(northGuardCx, (plinthH + 0.02) * 0.5, st.landingMinZ - 0.04);
  stairGrp.add(northGuardBase);

  const northGuardUpperH = st.topY + 1.02 - plinthH;
  const northGuard = new THREE.Mesh(
    makeWorldUvBox(northGuardW, northGuardUpperH, 0.13),
    exteriorStuccoMat
  );
  northGuard.position.set(northGuardCx, plinthH + northGuardUpperH * 0.5, st.landingMinZ - 0.04);
  northGuard.castShadow = true;
  stairGrp.add(northGuard);

  const northGuardCap = new THREE.Mesh(
    new THREE.BoxGeometry(northGuardW + 0.06, 0.08, 0.18),
    darkNarraMat
  );
  northGuardCap.position.set(northGuardCx, st.topY + 1.02, st.landingMinZ - 0.04);
  stairGrp.add(northGuardCap);

  // Warm welcoming lantern post marking the ground-level stair entrance to the Sunrise Crest Mezzanine!
  const entryPost = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.48, 0.24), darkNarraMat);
  entryPost.position.set(cheekCx, 0.74, st.startZ + 0.12);
  stairGrp.add(entryPost);
  const entryLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.075, 0.22, 8), lampGlassMat);
  entryLantern.position.set(cheekCx, 1.62, st.startZ + 0.12);
  stairGrp.add(entryLantern);
  const entryHood = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.1, 8), wroughtIronMat);
  entryHood.position.set(cheekCx, 1.77, st.startZ + 0.12);
  stairGrp.add(entryHood);

  root.add(stairGrp);

  // -------------------------------------------------------------------------
  // 8. 4 POLE-FREE SLATTED TEAK COURTYARD DINING TABLES (Authentic 0.76m Height)
  // -------------------------------------------------------------------------
  const nTables = tables.length;
  const padY = pad.floorY; // 0.025m
  const topThickness = 0.052;
  const apronHeight = 0.044;
  const topGeo = new THREE.CylinderGeometry(
    FEAST_HALL_SPEC.tableRadius,
    FEAST_HALL_SPEC.tableRadius - 0.018,
    topThickness,
    24
  );
  const apronGeo = new THREE.CylinderGeometry(
    FEAST_HALL_SPEC.tableRadius - 0.08,
    FEAST_HALL_SPEC.tableRadius - 0.1,
    apronHeight,
    20
  );
  const pedHeight = FEAST_HALL_SPEC.tableTopY - padY - topThickness - 0.03;
  const pedShaftGeo = new THREE.CylinderGeometry(0.052, 0.07, pedHeight, 10);
  const pedFootRingGeo = new THREE.TorusGeometry(0.24, 0.02, 6, 16);
  pedFootRingGeo.rotateX(Math.PI / 2);
  const pedBaseDiscGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.05, 14);
  pedShaftGeo.translate(0, 0.04 + pedHeight * 0.5, 0);
  pedFootRingGeo.translate(0, 0.19, 0);
  pedBaseDiscGeo.translate(0, 0.025, 0);
  const mergedPedestalGeo =
    mergeGeometries([pedShaftGeo, pedFootRingGeo, pedBaseDiscGeo], false) || pedShaftGeo;
  pedShaftGeo.dispose();
  pedFootRingGeo.dispose();
  pedBaseDiscGeo.dispose();

  const tableTopI = new THREE.InstancedMesh(topGeo, teakTopMat, nTables);
  tableTopI.castShadow = true;
  tableTopI.receiveShadow = true;
  const tableApronI = new THREE.InstancedMesh(apronGeo, darkNarraMat, nTables);
  const tablePedI = new THREE.InstancedMesh(mergedPedestalGeo, wroughtIronMat, nTables);
  tablePedI.castShadow = true;

  tables.forEach(([tx, tz], i) => {
    const yawOffset = ((i * 0.43) % 1) * (Math.PI / 4);
    dummy.position.set(tx, FEAST_HALL_SPEC.tableTopY - topThickness * 0.5, tz);
    dummy.rotation.set(0, yawOffset, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    tableTopI.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, FEAST_HALL_SPEC.tableTopY - topThickness - apronHeight * 0.5, tz);
    dummy.updateMatrix();
    tableApronI.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, padY, tz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    tablePedI.setMatrixAt(i, dummy.matrix);
  });
  [tableTopI, tableApronI, tablePedI].forEach((m) => {
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  });
  root.add(tableTopI, tableApronI, tablePedI);

  // -------------------------------------------------------------------------
  // 9. FOREGROUND FRAMING: 2 DETAILED WIND-SWAYING TROPICAL PALM TREES IN PLANTER BEDS
  // -------------------------------------------------------------------------
  // Carved stone circular planter beds framing the South-West & South-East market corners
  const planterPotGeo = new THREE.CylinderGeometry(0.56, 0.62, 0.42, 12);
  const planterRimGeo = new THREE.TorusGeometry(0.57, 0.055, 6, 16);
  const planterSoilGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.06, 10);

  for (const [px, pz] of FEAST_HALL_SPEC.frontPalms) {
    const planter = new THREE.Group();
    planter.position.set(px, 0, pz);

    const pot = new THREE.Mesh(planterPotGeo, adobePlinthMat);
    pot.position.y = 0.21;
    pot.castShadow = true;
    pot.receiveShadow = true;
    planter.add(pot);

    const rim = new THREE.Mesh(planterRimGeo, limestoneTrimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.42;
    planter.add(rim);

    const soil = new THREE.Mesh(planterSoilGeo, soilMat);
    soil.position.y = 0.4;
    planter.add(soil);

    root.add(planter);
  }

  // Detailed ringed coconut palm trunks + 13 feathered 3-tier arching fronds matching all other park palms
  const { trunkGeo: frontPalmTrunkGeo, crownGeo: frontPalmCrownGeo } =
    createRealisticPalmGeometries(4.8, 0.68);
  const frontPalmCount = FEAST_HALL_SPEC.frontPalms.length;
  const frontPalmTrunkI = new THREE.InstancedMesh(frontPalmTrunkGeo, palmTrunkMat, frontPalmCount);
  const frontPalmCrownI = new THREE.InstancedMesh(frontPalmCrownGeo, palmFrondMat, frontPalmCount);
  frontPalmTrunkI.castShadow = true;
  frontPalmTrunkI.receiveShadow = true;
  frontPalmCrownI.castShadow = true;
  frontPalmCrownI.receiveShadow = true;

  const palmDummy = new THREE.Object3D();
  const palmTint = new THREE.Color();
  FEAST_HALL_SPEC.frontPalms.forEach(([px, pz], idx) => {
    const isWest = px < 0;
    // Lean symmetrically outward away from the Feast Hall corners toward South-West / South-East
    palmDummy.position.set(px, 0.36, pz);
    palmDummy.rotation.set(0, isWest ? -Math.PI + 0.36 : -0.36, 0);
    palmDummy.scale.setScalar(isWest ? 0.94 : 0.98);
    palmDummy.updateMatrix();
    frontPalmTrunkI.setMatrixAt(idx, palmDummy.matrix);
    frontPalmCrownI.setMatrixAt(idx, palmDummy.matrix);

    const shade = isWest ? 0.92 : 0.98;
    palmTint.setRGB(0.2 * shade, 0.54 * shade, 0.23 * shade);
    frontPalmCrownI.setColorAt(idx, palmTint);
  });
  frontPalmTrunkI.instanceMatrix.needsUpdate = true;
  frontPalmTrunkI.computeBoundingSphere();
  frontPalmCrownI.instanceMatrix.needsUpdate = true;
  if (frontPalmCrownI.instanceColor) frontPalmCrownI.instanceColor.needsUpdate = true;
  frontPalmCrownI.computeBoundingSphere();
  root.add(frontPalmTrunkI, frontPalmCrownI);

  // -------------------------------------------------------------------------
  // 10. Balanced Warm Fiesta Sunset PointLights (Auto-Pooled) & Mood Hooks
  // -------------------------------------------------------------------------
  const sunburstWarmLight = new THREE.PointLight(0xffb84d, 15.0, 22, 1.15);
  sunburstWarmLight.position.set(0, 6.85, 7.65);
  root.add(sunburstWarmLight);

  const portalWarmLight = new THREE.PointLight(0xffc978, 12.5, 18, 1.2);
  portalWarmLight.position.set(0, 2.55, -4.4);
  root.add(portalWarmLight);

  const courtWarmLight = new THREE.PointLight(0xffc46b, 15.5, 25, 1.15);
  courtWarmLight.position.set(0, 3.9, 1.9);
  root.add(courtWarmLight);

  markEcoDetail(bayDetailGroup);
  markEcoDetail(railDetail);
  markEcoDetail(roofDetail);

  const setMood = (mood: LightingMood) => {
    if (mood === 'golden') {
      brassSunHubMat.emissiveIntensity = 0.72;
      sunCoveStripMat.emissiveIntensity = 0.96;
      slatCeilingBackMat.emissiveIntensity = 0.42;
      capizWindowMat.emissiveIntensity = 0.56;
      exteriorStuccoMat.emissiveIntensity = 0.34;
      adobePlinthMat.emissiveIntensity = 0.22;
      limestoneTrimMat.emissiveIntensity = 0.24;
      warmTileInteriorMat.emissiveIntensity = 0.2;
      stallInteriorCeilingMat.emissiveIntensity = 0.45;
      lampGlassMat.emissiveIntensity = 0.95;
      capizLanternMat.emissiveIntensity = 0.78;
      bistroBulbMat.emissiveIntensity = 1.05;
      marqueeMats.forEach((m) => (m.emissiveIntensity = 0.42));
      sunburstWarmLight.intensity = 9.0;
      portalWarmLight.intensity = 8.0;
      courtWarmLight.intensity = 9.5;
    } else if (mood === 'starlight') {
      brassSunHubMat.emissiveIntensity = 1.44;
      sunCoveStripMat.emissiveIntensity = 1.9;
      slatCeilingBackMat.emissiveIntensity = 0.84;
      capizWindowMat.emissiveIntensity = 1.32;
      exteriorStuccoMat.emissiveIntensity = 0.48;
      adobePlinthMat.emissiveIntensity = 0.32;
      limestoneTrimMat.emissiveIntensity = 0.34;
      warmTileInteriorMat.emissiveIntensity = 0.46;
      stallInteriorCeilingMat.emissiveIntensity = 0.95;
      lampGlassMat.emissiveIntensity = 2.05;
      capizLanternMat.emissiveIntensity = 1.75;
      bistroBulbMat.emissiveIntensity = 2.25;
      marqueeMats.forEach((m) => (m.emissiveIntensity = 0.85));
      sunburstWarmLight.intensity = 19.5;
      portalWarmLight.intensity = 16.5;
      courtWarmLight.intensity = 19.5;
    } else {
      brassSunHubMat.emissiveIntensity = 1.12;
      sunCoveStripMat.emissiveIntensity = 1.48;
      slatCeilingBackMat.emissiveIntensity = 0.62;
      capizWindowMat.emissiveIntensity = 0.92;
      exteriorStuccoMat.emissiveIntensity = 0.56;
      adobePlinthMat.emissiveIntensity = 0.36;
      limestoneTrimMat.emissiveIntensity = 0.38;
      warmTileInteriorMat.emissiveIntensity = 0.34;
      stallInteriorCeilingMat.emissiveIntensity = 0.72;
      lampGlassMat.emissiveIntensity = 1.65;
      capizLanternMat.emissiveIntensity = 1.35;
      bistroBulbMat.emissiveIntensity = 1.85;
      marqueeMats.forEach((m) => (m.emissiveIntensity = 0.62));
      sunburstWarmLight.intensity = 15.0;
      portalWarmLight.intensity = 12.5;
      courtWarmLight.intensity = 15.5;
    }
  };

  const setGlowsVisible = (visible: boolean, eco: boolean) => {
    bulbI.visible = visible || !eco;
  };

  return {
    group: root,
    setMood,
    setGlowsVisible,
  };
}
