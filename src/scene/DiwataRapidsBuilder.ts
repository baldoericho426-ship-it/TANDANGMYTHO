import * as THREE from 'three';
import {
  buildRibbon,
  createSplashWaveRingShader,
  createWaterfallShader,
  createWaterShader,
  createTextures,
} from './texturesAndShaders';
import type { DiwataBlenderAssets } from './SarimanokModelLoader';
import { markDynamicSubtree, markLocalBatchRoot } from './SceneOptimizer';

/** Global NE expansion offset placing Agos ng Diwata deep in the NE quadrant with a clean ~3.4m buffer inside the East perimeter wall. */
export const DIWATA_SHIFT_X = 3.2;
export const DIWATA_SHIFT_Z = -6.0;

/** Internal local-space spline points used to build the static canyon group before shifting dg. */
const DIWATA_LOCAL_RIVER_POINTS: [number, number, number][] = [
  [34.0, 2.35, -16.2],
  [28.4, 2.05, -14.2],
  [28.2, 1.75, -9.2],
  [32.4, 1.45, -6.5],
  [35.8, 1.1, -2.5],
  [40.5, 0.85, -1.0],
  [43.2, 1.05, -6.2],
  [41.6, 1.5, -12.0],
  [38.0, 2.0, -15.2],
];

/**
 * Shared single source of truth for the Agos ng Diwata river rapids spline in WORLD space.
 * Aligned with the shifted NE Boarding Dock at (26.4, 0, -16.0).
 */
export const DIWATA_RIVER_POINTS: [number, number, number][] = DIWATA_LOCAL_RIVER_POINTS.map(
  ([x, y, z]) => [x + DIWATA_SHIFT_X, y, z + DIWATA_SHIFT_Z]
);

/** Channel width function shared identically between water ribbon, stone canyon banks & physics. */
export function diwataChannelWidth(u: number): number {
  return 4.7 + Math.sin(u * Math.PI * 6) * 0.8;
}

/** Coordinates of the 3 tiered waterfall plunge pools in WORLD space for physics surge zones. */
export const DIWATA_WATERFALLS: [number, number][] = (
  [
    [34.8, -16.8],
    [43.2, -8.1],
    [43.1, 2.9],
  ] as [number, number][]
).map(([x, z]) => [x + DIWATA_SHIFT_X, z + DIWATA_SHIFT_Z]);

/** Outer canyon massif cliff colliders in WORLD space (strictly clear of the navigable river channel). */
export const DIWATA_CLIFF_COLLIDERS: [number, number, number, number][] = (
  [
    [34.5, 5.8, -24.5, 5.8],
    [43.2, 5.2, -21.8, 5.2],
    [25.6, 4.4, -21.5, 4.4],
    [51.4, 4.6, -13.2, 5.2],
    [50.4, 4.0, -8.8, 4.4],
    [51.4, 3.8, -5.0, 4.8],
    [48.4, 2.6, 1.0, 3.6],
  ] as [number, number, number, number][]
).map(([x, y, z, r]) => [x + DIWATA_SHIFT_X, y, z + DIWATA_SHIFT_Z, r]);

interface CorridorSample {
  x: number;
  y: number;
  z: number;
  halfW: number;
}

let cachedCurve: THREE.CatmullRomCurve3 | null = null;
let cachedLocalCurve: THREE.CatmullRomCurve3 | null = null;
let cachedCorridor: CorridorSample[] | null = null;

/** World-space river centerline spline (used by RidePhysicsSystem, rafts & boulder colliders). */
export function getDiwataRiverCurve(): THREE.CatmullRomCurve3 {
  if (!cachedCurve) {
    cachedCurve = new THREE.CatmullRomCurve3(
      DIWATA_RIVER_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      true,
      'catmullrom',
      0.5
    );
  }
  return cachedCurve;
}

/** Local-space river centerline spline inside the shifted `dg` canyon group. */
function getDiwataLocalRiverCurve(): THREE.CatmullRomCurve3 {
  if (!cachedLocalCurve) {
    cachedLocalCurve = new THREE.CatmullRomCurve3(
      DIWATA_LOCAL_RIVER_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      true,
      'catmullrom',
      0.5
    );
  }
  return cachedLocalCurve;
}

function getCorridorSamples(): CorridorSample[] {
  if (!cachedCorridor) {
    const curve = getDiwataLocalRiverCurve();
    const n = 72;
    const list: CorridorSample[] = [];
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const p = curve.getPointAt(u);
      list.push({ x: p.x, y: p.y, z: p.z, halfW: diwataChannelWidth(u) * 0.5 });
    }
    cachedCorridor = list;
  }
  return cachedCorridor;
}

/**
 * Fast 2D clearance probe against the Agos ng Diwata river channel & southern splash lagoon (WORLD space).
 * Used by groundY(x, z) to carve the river valley below the riverbed so ZERO terrain pokes through,
 * and by foliage placement to guarantee zero trees/bushes/flowers inside the navigable corridor.
 */
export function sampleDiwataCorridor(
  wx: number,
  wz: number
): { dist: number; riverY: number; halfW: number; inLagoon: boolean } {
  const x = wx - DIWATA_SHIFT_X;
  const z = wz - DIWATA_SHIFT_Z;
  if (x < 19 || x > 53 || z < -25 || z > 11) {
    return { dist: 999, riverY: 0, halfW: 2.35, inLagoon: false };
  }
  const samples = getCorridorSamples();
  let bestD = 999;
  let bestY = 1.4;
  let bestHW = 2.35;

  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lenSq)) : 0;
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < bestD) {
      bestD = d;
      bestY = a.y + (b.y - a.y) * t;
      bestHW = a.halfW + (b.halfW - a.halfW) * t;
    }
  }

  // Southern splash lagoon basin centered at local (40.2, 3.6), radius 6.4m
  const lagD = Math.hypot(x - 40.2, z - 3.6);
  const inLagoon = lagD < 6.8;
  if (inLagoon && lagD - 4.4 < bestD - bestHW) {
    return {
      dist: Math.max(0, lagD - 3.6),
      riverY: 0.22,
      halfW: 2.8,
      inLagoon: true,
    };
  }
  return { dist: bestD, riverY: bestY, halfW: bestHW, inLagoon: false };
}

/**
 * Samples walkable floor elevation across the Agos ng Diwata Grand Stone Staircase,
 * Mid-Flight Landing, Cantilevered Lagoon Viewing Balcony, Bamboo Footbridge, and
 * Central Sanctuary Island Viewing Overlook so Walk Mode guests can stroll all the way up!
 */
export function sampleDiwataWalkY(wx: number, wz: number, baseY: number): number {
  const x = wx - DIWATA_SHIFT_X;
  const z = wz - DIWATA_SHIFT_Z;
  if (x < 21.0 || x > 39.5 || z < -13.5 || z > 0.5) return baseY;

  let best = baseY;
  const sampleRamp = (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    halfW: number
  ) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-4) return;
    const len = Math.sqrt(lenSq);
    const t = ((x - x0) * dx + (z - z0) * dz) / lenSq;
    if (t < -0.08 || t > 1.08) return;
    const tc = Math.max(0, Math.min(1, t));
    const px = x0 + dx * tc;
    const pz = z0 + dz * tc;
    if (Math.hypot(x - px, z - pz) <= halfW) {
      best = Math.max(best, y0 + (y1 - y0) * tc);
    }
  };

  // 1. Flight 1: Entry Forecourt (23.4, 0.08, -7.8) -> Mid-Landing (26.3, 1.72, -5.0)
  sampleRamp(23.4, 0.08, -7.8, 26.3, 1.72, -5.0, 1.2);
  // 2. Mid-Flight Stone Landing (26.3, 1.72, -5.0) & Cantilevered Lagoon Viewing Balcony (26.55, 1.72, -2.25)
  if (Math.abs(x - 26.3) <= 1.25 && Math.abs(z - -5.0) <= 1.25) best = Math.max(best, 1.72);
  if (Math.abs(x - 26.55) <= 1.22 && Math.abs(z - -2.25) <= 1.62) best = Math.max(best, 1.72);
  // 3. Flight 2: Mid-Landing -> Bamboo Footbridge Outer Landing (29.60, 3.41, -2.97)
  sampleRamp(26.8, 1.72, -4.6, 29.6, 3.41, -2.97, 1.2);
  if (Math.hypot(x - 29.6, z - -2.97) <= 1.35) best = Math.max(best, 3.41);
  // 4. Arched Bamboo Footbridge spanning (29.60, -2.97) -> (36.48, -8.68), rising smoothly over the rapids!
  {
    const bx0 = 29.6;
    const bz0 = -2.97;
    const bx1 = 36.48;
    const bz1 = -8.68;
    const dx = bx1 - bx0;
    const dz = bz1 - bz0;
    const lenSq = dx * dx + dz * dz;
    const t = ((x - bx0) * dx + (z - bz0) * dz) / lenSq;
    if (t >= 0 && t <= 1) {
      const px = bx0 + dx * t;
      const pz = bz0 + dz * t;
      if (Math.hypot(x - px, z - pz) <= 1.05) {
        const xf = t * 2 - 1;
        const archY = 3.48 + Math.cos(xf * Math.PI * 0.5) * 1.68;
        best = Math.max(best, archY);
      }
    }
  }
  // 5. Island Path & Central Sanctuary Island Viewing Overlook Patio (35.8, 3.30, -10.2)
  sampleRamp(36.48, 3.41, -8.68, 35.8, 3.3, -10.2, 1.15);
  if (Math.hypot(x - 35.8, z - -10.2) <= 2.45) best = Math.max(best, 3.3);

  return best;
}

export interface DiwataBuilderDeps {
  scene: THREE.Scene;
  tex: ReturnType<typeof createTextures>;
  groundY: (x: number, z: number) => number;
  glow: (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    scale: number,
    mat?: THREE.SpriteMaterial,
    optional?: boolean
  ) => THREE.Sprite;
  regBump: (mat: THREE.MeshStandardMaterial, base: number) => THREE.MeshStandardMaterial;
  addDetail: <T extends THREE.Object3D>(parent: THREE.Object3D, obj: T) => T;
  uTimes: { value: number }[];
  gCyan: THREE.SpriteMaterial;
  gGold: THREE.SpriteMaterial;
  gPurp: THREE.SpriteMaterial;
  gEmer: THREE.SpriteMaterial;
  gWht: THREE.SpriteMaterial;
  blenderAssets?: DiwataBlenderAssets | null;
}

export interface DiwataSplashEvent {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  intensity: number;
  kind: 'boulder' | 'bank' | 'raft' | 'wake';
}

export interface DiwataBoulderCollider {
  x: number;
  y: number;
  z: number;
  rad: number;
  side: number;
  u: number;
}

/**
 * 14 Bankside Whitewater Rapids Boulders shared between visual InstancedMesh placement
 * and RidePhysicsSystem raft-boulder elastic bounce & splash impact detection.
 */
export const DIWATA_BOULDER_SPECS: ReadonlyArray<{ u: number; side: number; rad: number }> = [
  { u: 0.04, side: 1, rad: 0.78 },
  { u: 0.09, side: -1, rad: 0.88 },
  { u: 0.15, side: 1, rad: 0.72 },
  { u: 0.29, side: -1, rad: 0.82 },
  { u: 0.33, side: 1, rad: 0.76 },
  { u: 0.42, side: -1, rad: 0.9 },
  { u: 0.46, side: 1, rad: 0.84 },
  { u: 0.52, side: 1, rad: 0.78 },
  { u: 0.62, side: 1, rad: 0.85 },
  { u: 0.68, side: -1, rad: 0.92 },
  { u: 0.75, side: 1, rad: 0.82 },
  { u: 0.81, side: -1, rad: 0.86 },
  { u: 0.86, side: 1, rad: 0.74 },
  { u: 0.95, side: -1, rad: 0.95 },
];

let cachedBoulders: DiwataBoulderCollider[] | null = null;

export function getDiwataRapidsBoulders(): readonly DiwataBoulderCollider[] {
  if (!cachedBoulders) {
    const curve = getDiwataRiverCurve();
    const up = new THREE.Vector3(0, 1, 0);
    const list: DiwataBoulderCollider[] = [];
    for (let i = 0; i < DIWATA_BOULDER_SPECS.length; i++) {
      const { u, side, rad } = DIWATA_BOULDER_SPECS[i];
      const p = curve.getPointAt(u);
      const t = curve.getTangentAt(u).normalize();
      const r = new THREE.Vector3().crossVectors(up, t).normalize();
      const hw = diwataChannelWidth(u) * 0.5;
      // Place bankside boulders cleanly outside the navigable water wall so rafts bounce off outer rock faces without riders clipping through!
      const offset = side * (hw + rad * 0.94 + 0.28);
      list.push({
        x: p.x + r.x * offset,
        y: p.y + rad * 0.18,
        z: p.z + r.z * offset,
        rad,
        side,
        u,
      });
    }
    cachedBoulders = list;
  }
  return cachedBoulders;
}

export interface DiwataRapidsRuntime {
  curve: THREE.CatmullRomCurve3;
  rafts: { m: THREE.Group; off: number; ph: number }[];
  sprays: { sp: THREE.Sprite; by: number; ph: number }[];
  update: (
    t: number,
    dt: number,
    splashes?: readonly DiwataSplashEvent[],
    splashCount?: number
  ) => void;
  setEco: (eco: boolean) => void;
  markDynamic: () => void;
}

interface FoamPulse {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  baseScale: number;
  ph: number;
  speed: number;
}

interface FloatingLily {
  grp: THREE.Group;
  baseY: number;
  baseRotY: number;
  ph: number;
}

interface SwayingSampaguitaLantern {
  pivot: THREE.Group;
  ph: number;
  amp: number;
}

interface FloatingSampaguitaLantern {
  grp: THREE.Group;
  baseY: number;
  baseRotY: number;
  ph: number;
}

interface CanyonFirefly {
  bx: number;
  by: number;
  bz: number;
  rx: number;
  rz: number;
  sp: number;
  ph: number;
  isCyan: boolean;
}

function buildIndexedMesh(
  positions: number[],
  uvs: number[],
  indices: number[],
  mat: THREE.Material,
  castShadow = false,
  receiveShadow = true,
  colors?: number[]
): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (colors && colors.length === positions.length) {
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

/**
 * Generates an organically displaced, horizontally stratified volcanic/limestone canyon rock geometry
 * with baked geological vertex colors (dark wet basalt base, layered stone walls, lush mossy ledges).
 */
function createStratifiedRockGeometry(
  radius: number,
  detail: number,
  seed: number,
  strataAmp = 0.085,
  cragAmp = 0.19,
  flattenBottom = true,
  mossBias = 0.52
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const dir = v.clone().normalize();
    const nx = dir.x;
    const ny = dir.y;
    const nz = dir.z;

    // Multi-frequency deterministic ridge & crag relief
    const n1 = Math.sin(nx * 3.4 + seed) * Math.cos(nz * 3.1 - seed * 0.7) * Math.cos(ny * 2.4 + seed * 0.4);
    const n2 = Math.sin((nx * 6.8 - nz * 5.9) + seed * 1.9) * Math.sin(ny * 5.6 - seed * 1.1);
    const ridge = 1.0 - Math.abs(Math.sin(nx * 4.5 + nz * 4.2 + seed * 1.3));
    const strata = Math.sin(ny * 10.5 + n1 * 2.1 + seed * 0.5) * strataAmp;

    let disp = 1.0 + n1 * cragAmp + n2 * (cragAmp * 0.45) + (ridge - 0.5) * (cragAmp * 0.55) + strata;
    // Slightly terraced flat crown + broadened base so cliffs look grounded, not spherical
    if (ny > 0.65) {
      disp *= 1.0 - (ny - 0.65) * 0.24;
    }
    if (flattenBottom && ny < -0.38) {
      const flatT = Math.min(1, (-0.38 - ny) / 0.62);
      v.y *= 1.0 - flatT * 0.45;
      disp *= 1.0 + flatT * 0.14;
    }
    v.multiplyScalar(disp);
    pos.setXYZ(i, v.x, v.y, v.z);
  }

  geo.computeVertexNormals();

  // Geological vertex coloring: wet dark basalt base, stratified stone bands, mossy upward shelves
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const cols = new Float32Array(pos.count * 3);
  const cWet = new THREE.Color(0x4b5c58);
  const cStone = new THREE.Color(0xcbd5cc);
  const cWarmStrata = new THREE.Color(0xa6b2a3);
  const cMoss = new THREE.Color(0x528d54);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const ny = norm.getY(i);
    const hNorm = THREE.MathUtils.clamp((py / Math.max(0.01, radius)) * 0.5 + 0.5, 0, 1);
    const band = 0.5 + 0.5 * Math.sin(py * 4.2 + px * 0.9 - pz * 0.7 + seed);

    tmp.copy(cStone).lerp(cWarmStrata, band * 0.55);
    // Darken lower wet rock base & crevices
    const wetT = 1.0 - THREE.MathUtils.smoothstep(hNorm, 0.08, 0.42);
    tmp.lerp(cWet, wetT * 0.62);
    // Mossy emerald highlight on upward-facing ledges and summits
    const mossT = THREE.MathUtils.smoothstep(ny, mossBias, 0.92) * THREE.MathUtils.smoothstep(hNorm, 0.28, 0.72);
    tmp.lerp(cMoss, mossT * 0.78);

    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return geo;
}

/**
 * Generates a curved gravity-arcing parabolic waterfall curtain pivoted cleanly at its top spout lip
 * (y = 0, z = 0) and plunging downward to (y = -dropHeight, z = forwardArc).
 */
function createParabolicWaterfallGeometry(
  width: number,
  dropHeight: number,
  forwardArc: number,
  bowOut = 0.24,
  flareRatio = 1.16,
  segsX = 16,
  segsY = 18
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segsY; iy++) {
    // v = 1 at top rock lip (y = 0), v = 0 at plunge base (y = -dropHeight)
    const v = 1 - iy / segsY;
    const fall = 1 - v;
    const y = -fall * dropHeight;
    const wHere = width * (0.9 + (flareRatio - 0.9) * Math.pow(fall, 0.85));
    // Parabolic gravity curve: spills outward smoothly over the lip, then plunges steeply downward
    const zCurve = forwardArc * Math.pow(fall, 0.72);

    for (let ix = 0; ix <= segsX; ix++) {
      const u = ix / segsX;
      const x = (u - 0.5) * wHere;
      const archBow = Math.sin(u * Math.PI) * bowOut * (0.25 + 0.75 * Math.sin(fall * Math.PI));
      const undul = Math.sin(u * Math.PI * 3.0) * 0.055 * fall;
      const z = zCurve + archBow + undul;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const row = segsX + 1;
  for (let iy = 0; iy < segsY; iy++) {
    for (let ix = 0; ix < segsX; ix++) {
      const a = iy * row + ix;
      const b = (iy + 1) * row + ix;
      const c = (iy + 1) * row + (ix + 1);
      const d = iy * row + (ix + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createLilyPadGeometry(radius: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const notchHalf = 0.22;
  shape.moveTo(0, 0);
  const segs = 20;
  for (let i = 0; i <= segs; i++) {
    const a = notchHalf + (i / segs) * (Math.PI * 2 - notchHalf * 2);
    const wave = 1 + Math.sin(a * 7) * 0.03;
    shape.lineTo(Math.cos(a) * radius * wave, Math.sin(a) * radius * wave);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

export function buildDiwataRapids(deps: DiwataBuilderDeps): DiwataRapidsRuntime {
  const {
    scene,
    tex,
    groundY: rawGroundY,
    glow,
    regBump,
    addDetail,
    uTimes,
    gCyan,
    gGold,
    gPurp,
    gEmer,
    gWht,
  } = deps;
  const groundY = (lx: number, lz: number) => rawGroundY(lx + DIWATA_SHIFT_X, lz + DIWATA_SHIFT_Z);
  const dg = new THREE.Group();
  dg.position.set(DIWATA_SHIFT_X, 0, DIWATA_SHIFT_Z);
  const rCurve = getDiwataLocalRiverCurve();
  const worldUp = new THREE.Vector3(0, 1, 0);

  // Reusable scratch objects (zero per-frame GC in update loop)
  const _dummy = new THREE.Object3D();
  const _col = new THREE.Color();

  // --- SHARED PBR MATERIALS (Varied Roughness & Metalness) ---
  const mossyRockM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.mossyCanyonRock(),
      bumpMap: tex.mossyCanyonRockBump(),
      color: 0xdbe8df,
      roughness: 0.84,
      metalness: 0.05,
    }),
    0.12
  );
  const stratifiedRockM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.mossyCanyonRock(),
      bumpMap: tex.mossyCanyonRockBump(),
      color: 0xe6efe8,
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.05,
    }),
    0.14
  );
  const wetStoneM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.basaltRock(),
      bumpMap: tex.basaltRockBump(),
      color: 0x2a3b38,
      roughness: 0.36,
      metalness: 0.14,
    }),
    0.09
  );
  const wetBasaltM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.basaltRock(),
      bumpMap: tex.basaltRockBump(),
      color: 0x3b4e4a,
      vertexColors: true,
      roughness: 0.32,
      metalness: 0.16,
    }),
    0.11
  );
  const ashlarShrineM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.ashlarStone(),
      bumpMap: tex.ashlarStoneBump(),
      color: 0xc2d4c8,
      roughness: 0.72,
      metalness: 0.06,
    }),
    0.07
  );
  const mossCapM = new THREE.MeshStandardMaterial({
    color: 0x28633a,
    roughness: 0.9,
    metalness: 0.02,
    flatShading: false,
  });
  const fernLeafM = new THREE.MeshStandardMaterial({
    color: 0x2e7a44,
    emissive: 0x092414,
    emissiveIntensity: 0.25,
    roughness: 0.68,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  const bambooM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.wovenBamboo(),
      bumpMap: tex.wovenBambooBump(),
      color: 0xf5dfb6,
      roughness: 0.72,
      metalness: 0.04,
    }),
    0.06
  );
  const bambooPoleM = new THREE.MeshStandardMaterial({
    color: 0x8e6b3a,
    roughness: 0.62,
    metalness: 0.05,
  });
  const narraM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.narraWood(),
      bumpMap: tex.narraWoodBump(),
      color: 0xa67452,
      roughness: 0.66,
    }),
    0.055
  );
  const goldM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.hammeredGold(),
      bumpMap: tex.hammeredGoldBump(),
      color: 0xf0c954,
      emissive: 0x9c6b14,
      emissiveIntensity: 0.55,
      metalness: 0.82,
      roughness: 0.24,
    }),
    0.035
  );
  const darkRopeM = new THREE.MeshStandardMaterial({
    color: 0x3b2818,
    roughness: 0.92,
  });
  const emeraldVineM = new THREE.MeshStandardMaterial({
    color: 0x226e42,
    emissive: 0x104026,
    emissiveIntensity: 0.45,
    roughness: 0.78,
  });
  const lilyPadM = new THREE.MeshStandardMaterial({
    color: 0x237544,
    emissive: 0x0b3822,
    emissiveIntensity: 0.38,
    roughness: 0.52,
    metalness: 0.06,
  });
  const ptM = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xd8fbff,
    emissiveIntensity: 1.55,
    roughness: 0.38,
  });
  const cnM = new THREE.MeshStandardMaterial({
    color: 0xffdf73,
    emissive: 0xffae2b,
    emissiveIntensity: 1.85,
    roughness: 0.32,
  });

  // --- MYTHICAL SAMPAGUITA LANTERN MATERIALS & SHARED COMPOSITE GEOMETRIES ---
  const sampaguitaPetalMat = new THREE.MeshStandardMaterial({
    color: 0xfffef8,
    emissive: 0xfff0c8,
    emissiveIntensity: 1.48,
    roughness: 0.3,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const sampaguitaCoreMat = new THREE.MeshStandardMaterial({
    color: 0xffe596,
    emissive: 0xffb838,
    emissiveIntensity: 2.25,
    roughness: 0.22,
    metalness: 0.12,
  });
  const sampaguitaCalyxMat = new THREE.MeshStandardMaterial({
    color: 0x1e6b3c,
    emissive: 0x0b3a20,
    emissiveIntensity: 0.42,
    roughness: 0.62,
    metalness: 0.06,
  });

  // Shared procedural geometries for every sculpted Sampaguita blossom lantern
  const sampRingGeo = new THREE.TorusGeometry(0.055, 0.014, 6, 10);
  const sampCalyxCupGeo = new THREE.CylinderGeometry(0.11, 0.055, 0.1, 7);
  const sampSepalGeo = new THREE.ConeGeometry(0.048, 0.22, 4);
  const sampPetalGeo = new THREE.SphereGeometry(0.16, 7, 5);
  sampPetalGeo.scale(0.56, 0.16, 1.42);
  const sampCoreGeo = new THREE.OctahedronGeometry(0.135, 1);
  const sampFiligreeGeo = new THREE.TorusGeometry(0.19, 0.016, 5, 12);
  const sampTasselCordGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.24, 4);
  const sampBudGeo = new THREE.SphereGeometry(0.042, 6, 5);
  const sampSaucerGeo = new THREE.CylinderGeometry(0.32, 0.22, 0.055, 10);

  const swayingSampaguitas: SwayingSampaguitaLantern[] = [];
  const floatingSampaguitas: FloatingSampaguitaLantern[] = [];

  /**
   * Builds a composite mythical glowing Sampaguita Blossom Lantern pivoted cleanly at its top ring (y = 0)
   * so it can sway organically in the enchanted canyon breeze.
   */
  const buildSampaguitaLantern = (opts?: {
    scale?: number;
    cordLen?: number;
    haloScale?: number;
    haloMat?: THREE.SpriteMaterial;
    optionalGlow?: boolean;
    swayAmp?: number;
    phase?: number;
    withTassel?: boolean;
  }): THREE.Group => {
    const sc = opts?.scale ?? 1.0;
    const cordLen = opts?.cordLen ?? 0.28;
    const haloScale = opts?.haloScale ?? 3.1;
    const haloMat = opts?.haloMat ?? gWht;
    const optionalGlow = opts?.optionalGlow ?? true;
    const withTassel = opts?.withTassel ?? true;

    const pivot = new THREE.Group();

    // Suspension cord & hammered-gold filigree crown ring
    if (cordLen > 0.02) {
      const cord = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.012, cordLen, 5),
        goldM
      );
      cord.position.y = -cordLen * 0.5;
      pivot.add(cord);
    }

    const blossom = new THREE.Group();
    blossom.position.y = -cordLen;
    blossom.scale.setScalar(sc);

    // 1. Hammered-gold hanging crown ring + emerald Sampaguita calyx cup
    const ring = new THREE.Mesh(sampRingGeo, goldM);
    ring.position.y = 0.03;
    blossom.add(ring);

    const calyx = new THREE.Mesh(sampCalyxCupGeo, sampaguitaCalyxMat);
    calyx.position.y = -0.055;
    blossom.add(calyx);

    // 5 pointed emerald-green sepal leaves hugging the upper lantern crown
    for (let s = 0; s < 5; s++) {
      const sa = (s / 5) * Math.PI * 2 + 0.31;
      const sepal = new THREE.Mesh(sampSepalGeo, sampaguitaCalyxMat);
      sepal.position.set(Math.cos(sa) * 0.125, -0.1, Math.sin(sa) * 0.125);
      sepal.rotation.set(Math.sin(sa) * 1.05, 0, -Math.cos(sa) * 1.05);
      blossom.add(sepal);
    }

    // 2. Two overlapping star whorls (10 sculpted glowing white Sampaguita petals cupping the light)
    for (let tier = 0; tier < 2; tier++) {
      const count = 5;
      const tierY = tier === 0 ? -0.19 : -0.27;
      const tilt = tier === 0 ? 0.68 : 1.08;
      const rad = tier === 0 ? 0.175 : 0.135;
      const rotOff = tier * (Math.PI / 5);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + rotOff;
        const pw = new THREE.Group();
        pw.position.set(0, tierY, 0);
        pw.rotation.y = a;
        const pet = new THREE.Mesh(sampPetalGeo, sampaguitaPetalMat);
        pet.position.set(0, -0.02, rad);
        pet.rotation.x = tilt;
        pw.add(pet);
        blossom.add(pw);
      }
    }

    // 3. Radiant golden-amber stamen core + gold filigree equator halo ring
    const core = new THREE.Mesh(sampCoreGeo, sampaguitaCoreMat);
    core.scale.set(0.95, 1.18, 0.95);
    core.position.y = -0.25;
    blossom.add(core);

    const filigree = new THREE.Mesh(sampFiligreeGeo, goldM);
    filigree.rotation.x = Math.PI / 2;
    filigree.position.y = -0.14;
    blossom.add(filigree);

    // 4. Delicate hanging Sampaguita lei bud tassel dangling below the blossom
    if (withTassel) {
      const tCord = new THREE.Mesh(sampTasselCordGeo, goldM);
      tCord.position.y = -0.49;
      blossom.add(tCord);
      for (let b = 0; b < 3; b++) {
        const bud = new THREE.Mesh(sampBudGeo, b === 2 ? sampaguitaCoreMat : sampaguitaPetalMat);
        bud.scale.set(0.85, 1.2, 0.85);
        bud.position.y = -0.41 - b * 0.085;
        blossom.add(bud);
      }
    }

    // 5. Dreamy moonlit-pearl & warm gold glow halo
    glow(blossom, 0, -0.24, 0, haloScale, haloMat, optionalGlow);
    pivot.add(blossom);

    swayingSampaguitas.push({
      pivot,
      ph: opts?.phase ?? swayingSampaguitas.length * 0.93,
      amp: opts?.swayAmp ?? 0.065,
    });
    return pivot;
  };

  // =========================================================================
  // 1. CONTINUOUS SCULPTED STRATIFIED STONE CANYON BANKS & RECESSED RIVERBED
  // =========================================================================
  const bankSteps = 108;
  const bedPos: number[] = [];
  const bedUv: number[] = [];
  const bedIdx: number[] = [];

  const outerBankPos: number[] = [];
  const outerBankUv: number[] = [];
  const outerBankCol: number[] = [];
  const outerBankIdx: number[] = [];

  const innerBankPos: number[] = [];
  const innerBankUv: number[] = [];
  const innerBankCol: number[] = [];
  const innerBankIdx: number[] = [];

  interface RiverFrame {
    u: number;
    p: THREE.Vector3;
    t: THREE.Vector3;
    r: THREE.Vector3; // +r points INSIDE loop (toward central island); -r points OUTSIDE loop
    halfW: number;
  }
  const frames: RiverFrame[] = [];

  for (let i = 0; i <= bankSteps; i++) {
    const u = i === bankSteps ? 0 : i / bankSteps;
    const p = rCurve.getPointAt(u);
    const t = rCurve.getTangentAt(u).normalize();
    const r = new THREE.Vector3().crossVectors(worldUp, t).normalize();
    const halfW = diwataChannelWidth(u) * 0.5;
    frames.push({ u, p, t, r, halfW });
  }

  // Build recessed dark stone riverbed directly beneath the water ribbon
  for (let i = 0; i <= bankSteps; i++) {
    const fr = frames[i];
    const vf = (i / bankSteps) * 18;
    const wBed = fr.halfW + 0.68;
    const bedCols = [-wBed, -wBed * 0.45, wBed * 0.45, wBed];
    const bedDrop = [-0.28, -0.58, -0.58, -0.28];
    for (let j = 0; j < 4; j++) {
      const bx = fr.p.x + fr.r.x * bedCols[j];
      const bz = fr.p.z + fr.r.z * bedCols[j];
      const by = fr.p.y + bedDrop[j];
      bedPos.push(bx, by, bz);
      bedUv.push(j / 3, vf);
    }
  }
  for (let i = 0; i < bankSteps; i++) {
    for (let j = 0; j < 3; j++) {
      const a = i * 4 + j;
      const b = (i + 1) * 4 + j;
      const c = (i + 1) * 4 + (j + 1);
      const d = i * 4 + (j + 1);
      bedIdx.push(a, b, d, b, c, d);
    }
  }
  dg.add(buildIndexedMesh(bedPos, bedUv, bedIdx, wetStoneM, false, true));

  // Build continuous sculpted stratified mossy stone canyon banks (8-point geological terrace profile)
  // Color palette from outer grassy-moss toe -> mossy summit ledge -> stratified limestone -> glistening wet curb
  const outerProfCols: [number, number, number][] = [
    [0.54, 0.67, 0.54], // 0: outer toe
    [0.72, 0.80, 0.72], // 1: lower outer talus
    [0.50, 0.72, 0.49], // 2: mid mossy bench
    [0.44, 0.69, 0.44], // 3: mossy canyon rim crest
    [0.80, 0.85, 0.78], // 4: upper stratified limestone face
    [0.64, 0.71, 0.66], // 5: stepped wet rock shelf
    [0.36, 0.46, 0.43], // 6: glistening splash-zone basalt curb
    [0.24, 0.32, 0.31], // 7: submerged dark stone ledge
  ];
  const innerProfCols: [number, number, number][] = [
    [0.24, 0.32, 0.31], // 0: submerged ledge
    [0.36, 0.46, 0.43], // 1: wet splash curb
    [0.68, 0.75, 0.69], // 2: lower rock bench
    [0.80, 0.85, 0.79], // 3: stratified limestone rim
    [0.46, 0.71, 0.46], // 4: mossy island shoulder
    [0.42, 0.68, 0.43], // 5: mossy terrace
    [0.50, 0.72, 0.49], // 6: inner slope
    [0.54, 0.68, 0.52], // 7: island floor blend
  ];

  const profPts = 8;
  for (let i = 0; i <= bankSteps; i++) {
    const fr = frames[i];
    const u = i / bankSteps;
    const vf = u * 26;
    const undul =
      Math.sin(u * Math.PI * 16) * 0.24 +
      Math.cos(u * Math.PI * 10) * 0.2 +
      Math.sin(u * Math.PI * 34 + 0.6) * 0.11;
    const cragJit = Math.sin(u * Math.PI * 46) * 0.14 + Math.cos(u * Math.PI * 28) * 0.11;

    // --- OUTER BANK (-r): gracefully lowered at Boarding Dock, Splash Lagoon, and Waterfall Gorges ---
    const dockBlend =
      THREE.MathUtils.smoothstep(u, 0.14, 0.19) * (1 - THREE.MathUtils.smoothstep(u, 0.24, 0.29));
    const lagoonBlend =
      THREE.MathUtils.smoothstep(u, 0.48, 0.54) * (1 - THREE.MathUtils.smoothstep(u, 0.60, 0.66));
    // Carved rock gorge notches at WF1 (u ~ 0.0 / 1.0) & WF2 (u ~ 0.73) so cascades pour straight into water!
    const wf1Dist = Math.min(u, 1 - u);
    const wf1Notch = 1 - THREE.MathUtils.smoothstep(wf1Dist, 0.018, 0.055);
    const wf2Notch = 1 - THREE.MathUtils.smoothstep(Math.abs(u - 0.732), 0.016, 0.052);
    const wfNotch = Math.max(wf1Notch, wf2Notch);

    const cliffBoost =
      (u > 0.68 || u < 0.14 ? 1.12 : 0.24) +
      Math.max(0, Math.sin((u - 0.72) * Math.PI * 2)) * 0.62;

    const outHBase = Math.max(
      0.3,
      (1.26 + cliffBoost + undul) *
        (1 - dockBlend * 0.78) *
        (1 - lagoonBlend * 0.86) *
        (1 - wfNotch * 0.76)
    );
    const outCurbH = Math.max(
      0.14,
      (0.54 + cragJit * 0.25) *
        (1 - dockBlend * 0.55) *
        (1 - lagoonBlend * 0.88) *
        (1 - wfNotch * 0.82)
    );
    const outSpread = 3.25 + cliffBoost * 0.92 + Math.sin(u * Math.PI * 22) * 0.26;

    // Profile runs from outer toe (-halfW - outSpread) INWARD toward water edge (-halfW - 0.08)
    const outOffsets = [
      -(fr.halfW + outSpread),
      -(fr.halfW + outSpread * 0.74 + cragJit * 0.4),
      -(fr.halfW + outSpread * 0.5 + cragJit * 0.28),
      -(fr.halfW + 1.38 + cragJit * 0.22),
      -(fr.halfW + 0.92 + cragJit * 0.16),
      -(fr.halfW + 0.56 + cragJit * 0.08),
      -(fr.halfW + 0.28),
      -(fr.halfW + 0.08),
    ];
    const outHeights = [
      -999, // ground-snapped toe below
      fr.p.y + outHBase * 0.52,
      fr.p.y + outHBase * 0.84 + cragJit * 0.12,
      fr.p.y + outHBase,
      fr.p.y + outHBase * 0.88 - Math.abs(cragJit) * 0.08,
      fr.p.y + outCurbH * 1.18,
      fr.p.y + outCurbH * 0.65,
      fr.p.y - 0.52,
    ];
    for (let j = 0; j < profPts; j++) {
      const ox = fr.p.x + fr.r.x * outOffsets[j];
      const oz = fr.p.z + fr.r.z * outOffsets[j];
      const oy = j === 0 ? Math.min(fr.p.y - 0.35, groundY(ox, oz) - 0.35) : outHeights[j];
      outerBankPos.push(ox, oy, oz);
      outerBankUv.push(j / (profPts - 1), vf);
      const c = outerProfCols[j];
      const shade = 0.94 + Math.sin(u * Math.PI * 40 + j * 1.4) * 0.07;
      outerBankCol.push(c[0] * shade, c[1] * shade, c[2] * shade);
    }

    // --- INNER ISLAND BANK (+r): stratified stepped rock rising from water onto central sanctuary island ---
    const inH = 1.08 + Math.sin(u * Math.PI * 12 + 1.2) * 0.28 + Math.cos(u * Math.PI * 26) * 0.1;
    const inOffsets = [
      fr.halfW + 0.08,
      fr.halfW + 0.3,
      fr.halfW + 0.62 + cragJit * 0.08,
      fr.halfW + 1.05 + cragJit * 0.14,
      fr.halfW + 1.52 + cragJit * 0.16,
      fr.halfW + 2.08,
      fr.halfW + 2.65,
      fr.halfW + 3.2,
    ];
    const inHeights = [
      fr.p.y - 0.52,
      fr.p.y + 0.44,
      fr.p.y + 0.72 + cragJit * 0.08,
      fr.p.y + inH * 0.96,
      fr.p.y + inH * 1.04,
      fr.p.y + inH * 0.9,
      fr.p.y + inH * 0.62,
      -999,
    ];
    for (let j = 0; j < profPts; j++) {
      const ix = fr.p.x + fr.r.x * inOffsets[j];
      const iz = fr.p.z + fr.r.z * inOffsets[j];
      const iy = j === profPts - 1 ? Math.max(groundY(ix, iz) - 0.25, fr.p.y - 0.2) : inHeights[j];
      innerBankPos.push(ix, iy, iz);
      innerBankUv.push(j / (profPts - 1), vf);
      const c = innerProfCols[j];
      const shade = 0.94 + Math.cos(u * Math.PI * 36 + j * 1.2) * 0.07;
      innerBankCol.push(c[0] * shade, c[1] * shade, c[2] * shade);
    }
  }
  for (let i = 0; i < bankSteps; i++) {
    for (let j = 0; j < profPts - 1; j++) {
      const a = i * profPts + j;
      const b = (i + 1) * profPts + j;
      const c = (i + 1) * profPts + (j + 1);
      const d = i * profPts + (j + 1);
      outerBankIdx.push(a, b, d, b, c, d);
      innerBankIdx.push(a, b, d, b, c, d);
    }
  }
  // Track all sculpted rock/terrain structures so Sampaguita blossoms & lanterns seat cleanly ON TOP!
  const terrainSurfaceMeshes: THREE.Object3D[] = [];
  const hasBlenderTerrain = Boolean(deps.blenderAssets?.canyonTerrain);

  if (deps.blenderAssets?.canyonTerrain) {
    const blTerrain = deps.blenderAssets.canyonTerrain.clone(true);
    blTerrain.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    dg.add(blTerrain);
    terrainSurfaceMeshes.push(blTerrain);
    // Warm mystical Sampaguita aura over the carved Central Island Sanctuary Pedestal
    glow(dg, 35.8, 4.45, -10.2, 4.2, gWht, true);
  } else {
  const outerBankMesh = buildIndexedMesh(
    outerBankPos,
    outerBankUv,
    outerBankIdx,
    stratifiedRockM,
    true,
    true,
    outerBankCol
  );
  const innerBankMesh = buildIndexedMesh(
    innerBankPos,
    innerBankUv,
    innerBankIdx,
    stratifiedRockM,
    true,
    true,
    innerBankCol
  );
  dg.add(outerBankMesh);
  dg.add(innerBankMesh);

  terrainSurfaceMeshes.push(outerBankMesh, innerBankMesh);

  // --- SCULPTED MULTI-TIER CENTRAL MOSSY SANCTUARY ISLAND (strictly inside inner river loop!) ---
  const islandGroup = new THREE.Group();
  islandGroup.position.set(35.8, 0, -10.6);

  // 1. Stratified rocky basalt foundation mound
  const islandBaseGeo = createStratifiedRockGeometry(2.55, 3, 2.7, 0.095, 0.16, true, 0.56);
  const islandBase = new THREE.Mesh(islandBaseGeo, stratifiedRockM);
  islandBase.scale.set(1.22, 0.84, 0.78);
  islandBase.position.set(0, 1.38, 0);
  islandBase.castShadow = true;
  islandBase.receiveShadow = true;
  islandGroup.add(islandBase);

  // 2. Stepped mossy terrace ledge & weathered ashlar sanctuary ring
  const islandMidGeo = createStratifiedRockGeometry(2.05, 2, 7.1, 0.075, 0.12, true, 0.45);
  const islandMid = new THREE.Mesh(islandMidGeo, stratifiedRockM);
  islandMid.scale.set(1.16, 0.42, 0.72);
  islandMid.position.set(0, 2.38, 0);
  islandMid.receiveShadow = true;
  islandGroup.add(islandMid);

  const sanctuaryStoneRing = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.72, 0.28, 12), ashlarShrineM);
  sanctuaryStoneRing.scale.set(1.16, 1, 0.74);
  sanctuaryStoneRing.position.set(0, 2.68, 0);
  sanctuaryStoneRing.receiveShadow = true;
  islandGroup.add(sanctuaryStoneRing);

  const islandMossGeo = createStratifiedRockGeometry(1.52, 2, 11.4, 0.04, 0.09, true, 0.2);
  const islandMossCap = new THREE.Mesh(islandMossGeo, mossCapM);
  islandMossCap.scale.set(1.15, 0.24, 0.73);
  islandMossCap.position.set(0, 2.86, 0);
  islandMossCap.receiveShadow = true;
  islandGroup.add(islandMossCap);

  // 3. Sculpted perimeter outcrop rocks hugging the island flanks
  const islandFlankGeo = createStratifiedRockGeometry(0.68, 2, 4.3, 0.07, 0.18, true, 0.5);
  const islandFlankSpecs: [number, number, number, number, number, number, number][] = [
    [-2.45, 1.82, 0.38, 1.05, 0.85, 0.92, 0.4],
    [2.38, 1.84, -0.32, 1.1, 0.88, 0.9, 1.9],
    [-1.4, 1.98, -1.45, 0.95, 0.78, 0.86, 3.1],
    [1.45, 1.96, 1.38, 0.98, 0.76, 0.85, 4.7],
    [-0.2, 2.02, -1.62, 0.88, 0.72, 0.78, 2.2],
    [0.35, 1.95, 1.56, 0.92, 0.72, 0.82, 5.4],
  ];
  islandFlankSpecs.forEach(([fx, fy, fz, sx, sy, sz, rot]) => {
    const rock = new THREE.Mesh(islandFlankGeo, wetBasaltM);
    rock.position.set(fx, fy, fz);
    rock.rotation.y = rot;
    rock.scale.set(sx, sy, sz);
    rock.castShadow = true;
    rock.receiveShadow = true;
    islandGroup.add(rock);
  });

  dg.add(islandGroup);
  terrainSurfaceMeshes.push(islandGroup);
  }

  // Flowing Rapids Water Ribbon (144x10 subdivided 3D standing-wave grid!) + Lower Splash Lagoon Basin
  const rvM = createWaterShader(true);
  uTimes.push(rvM.uniforms.uTime);
  dg.add(new THREE.Mesh(buildRibbon(rCurve, 144, diwataChannelWidth, 10), rvM));

  // Dark stone basin beneath the lower splash lagoon + subdivided concentric lagoon water disc for 3D ripples
  const lagoonBed = new THREE.Mesh(new THREE.CircleGeometry(6.95, 36), wetStoneM);
  lagoonBed.rotation.x = -Math.PI / 2;
  lagoonBed.position.set(40.2, -0.18, 3.6);
  dg.add(lagoonBed);
  const lp = new THREE.Mesh(new THREE.RingGeometry(0.06, 6.45, 48, 10), rvM);
  lp.rotation.x = -Math.PI / 2;
  lp.position.set(40.2, 0.22, 3.6);
  dg.add(lp);

  // Sculpted natural stone & mossy boulder shoreline framing the Splash Lagoon perimeter (skipped when Blender canyon terrain is active!)
  if (!hasBlenderTerrain) {
  const lagoonShoreGroup = new THREE.Group();
  const shoreRockGeo = createStratifiedRockGeometry(1.0, 2, 16.5, 0.08, 0.19, true, 0.5);
  const shoreSpecs: [number, number, number, number, number, number, number][] = [
    [33.8, 0.42, 2.2, 1.35, 0.88, 1.15, 0.5],
    [33.4, 0.48, 4.0, 1.55, 0.96, 1.3, 1.3],
    [34.2, 0.52, 6.1, 1.65, 1.08, 1.35, 2.1],
    [35.9, 0.44, 8.2, 1.5, 0.92, 1.25, 2.9],
    [38.1, 0.36, 9.6, 1.65, 0.82, 1.2, 3.7],
    [40.6, 0.38, 10.1, 1.75, 0.86, 1.22, 4.4],
    [43.1, 0.44, 9.4, 1.68, 0.94, 1.32, 5.1],
    [45.3, 0.56, 7.9, 1.72, 1.14, 1.4, 0.9],
    [46.8, 0.68, 5.8, 1.75, 1.28, 1.48, 1.7],
    [47.3, 0.84, 3.6, 1.85, 1.45, 1.52, 2.6],
    [46.2, 0.66, -0.4, 1.48, 1.12, 1.35, 3.8],
    [34.6, 0.38, 0.9, 1.22, 0.78, 1.05, 4.9],
  ];
  shoreSpecs.forEach(([sx, sy, sz, scx, scy, scz, rot], idx) => {
    const sr = new THREE.Mesh(shoreRockGeo, idx % 3 === 0 ? wetBasaltM : stratifiedRockM);
    sr.position.set(sx, sy, sz);
    sr.rotation.y = rot;
    sr.scale.set(scx, scy, scz);
    sr.castShadow = true;
    sr.receiveShadow = true;
    lagoonShoreGroup.add(sr);
  });
  dg.add(lagoonShoreGroup);
  terrainSurfaceMeshes.push(lagoonShoreGroup);

  // =========================================================================
  // 2. OUTER SCULPTED STRATIFIED CANYON CLIFF MASSIFS (Strictly clear of river!)
  // =========================================================================
  const cliffGroup = new THREE.Group();
  const cliffMassifs: [number, number, number, number, number, number, number][] = [
    [34.5, 4.8, -24.5, 8.2, 6.2, 4.7, 0.16], // M1: Grand North Waterfall Massif
    [43.2, 4.5, -21.8, 6.8, 5.6, 4.6, 1.05], // M2: NE Amethyst Grotto Massif
    [25.6, 3.6, -21.5, 5.2, 4.6, 4.2, 2.25], // M3: NW Canyon Shoulder Massif
    [51.4, 4.0, -13.2, 5.8, 5.5, 5.2, 3.35], // M4: East Jade Grotto Massif
    [50.4, 3.8, -8.8, 4.6, 5.0, 4.2, 2.85],  // M5: East Jade Waterfall Springhead Massif
    [51.4, 3.3, -5.0, 5.2, 4.8, 4.7, 4.45],  // M6: SE Sun-Gold Grotto Massif
    [48.4, 2.2, 1.0, 4.1, 3.6, 3.5, 3.9],    // M7: East Splash Lagoon Waterfall Crag
  ];

  // Shared high-detail stratified cliff geometries with different geological seeds
  const cliffCoreGeos = [
    createStratifiedRockGeometry(1.0, 3, 1.3, 0.105, 0.2, true, 0.52),
    createStratifiedRockGeometry(1.0, 3, 5.7, 0.095, 0.22, true, 0.5),
    createStratifiedRockGeometry(1.0, 3, 9.4, 0.11, 0.18, true, 0.54),
  ];
  const cliffLedgeGeo = createStratifiedRockGeometry(0.84, 2, 13.8, 0.09, 0.18, true, 0.48);
  const cliffButtressGeo = createStratifiedRockGeometry(0.68, 2, 19.2, 0.12, 0.22, true, 0.62);
  const cliffMossCapGeo = createStratifiedRockGeometry(0.88, 2, 23.1, 0.04, 0.11, true, 0.22);

  cliffMassifs.forEach(([x, y, z, sx, sy, sz, rot], mIdx) => {
    const cliff = new THREE.Group();
    cliff.position.set(x, y, z);
    cliff.rotation.y = rot;

    // 1. Primary sculpted stratified canyon monolith
    const base = new THREE.Mesh(cliffCoreGeos[mIdx % cliffCoreGeos.length], stratifiedRockM);
    base.scale.set(sx, sy, sz);
    base.castShadow = true;
    base.receiveShadow = true;
    cliff.add(base);

    // 2. Stepped upper wet-basalt crag terrace shelf
    const ledge = new THREE.Mesh(cliffLedgeGeo, wetBasaltM);
    ledge.scale.set(sx * 0.76, sy * 0.44, sz * 0.74);
    ledge.position.set(sx * 0.08, sy * 0.42, -sz * 0.06);
    ledge.rotation.y = 0.75 + mIdx * 0.4;
    ledge.castShadow = true;
    ledge.receiveShadow = true;
    cliff.add(ledge);

    // 3. Twin flanking vertical columnar basalt buttress ribs grounding the cliff into the canyon floor
    for (const side of [-1, 1]) {
      const rib = new THREE.Mesh(cliffButtressGeo, side < 0 ? stratifiedRockM : wetBasaltM);
      rib.scale.set(sx * 0.42, sy * 0.68, sz * 0.48);
      rib.position.set(side * sx * 0.56, -sy * 0.16, sz * 0.22);
      rib.rotation.set(0.06, side * 0.45 + mIdx * 0.3, side * -0.1);
      rib.castShadow = true;
      rib.receiveShadow = true;
      cliff.add(rib);
    }

    // 4. Contoured lush emerald moss-turf plateau crowning the upper cliff terrace
    const cap = new THREE.Mesh(cliffMossCapGeo, mossCapM);
    cap.scale.set(sx * 0.74, sy * 0.2, sz * 0.72);
    cap.position.set(0, sy * 0.74, 0);
    cap.receiveShadow = true;
    cliff.add(cap);

    // 5. Draping emerald canyon vines cascading organically down the cliff face
    for (let vIdx = 0; vIdx < 2; vIdx++) {
      const va = (vIdx === 0 ? -0.38 : 0.42) + (mIdx % 3) * 0.12;
      const vx = Math.sin(va) * sx * 0.58;
      const vz = Math.cos(va) * sz * 0.76;
      const vineCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(vx, sy * 0.66, vz * 0.85),
        new THREE.Vector3(vx * 1.06, sy * 0.24, vz * 1.04),
        new THREE.Vector3(vx * 0.96, -sy * 0.28, vz * 1.08),
      ]);
      cliff.add(new THREE.Mesh(new THREE.TubeGeometry(vineCurve, 9, 0.085, 5, false), emeraldVineM));
    }

    cliffGroup.add(cliff);
  });
  dg.add(cliffGroup);
  terrainSurfaceMeshes.push(cliffGroup);
  }

  // --- TROPICAL CANYON FERN & MOSS ROSETTES (InstancedMesh, grounded cleanly on cliffs/banks/island) ---
  // Composite 5-frond curved fern tuft merged into one fast instanced BufferGeometry
  const createFernTuftGeometry = (): THREE.BufferGeometry => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vOff = 0;
    const fronds = 6;
    for (let f = 0; f < fronds; f++) {
      const ang = (f / fronds) * Math.PI * 2 + (f % 2) * 0.18;
      const len = 0.72 + (f % 3) * 0.14;
      const arch = 0.28 + (f % 2) * 0.12;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const perpX = -sinA;
      const perpZ = cosA;
      const segs = 4;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const r = t * len;
        const y = Math.sin(t * Math.PI * 0.82) * arch + 0.04;
        const halfW = Math.sin(t * Math.PI) * 0.19 * (1 - t * 0.22);
        const cx = cosA * r;
        const cz = sinA * r;
        positions.push(cx - perpX * halfW, y, cz - perpZ * halfW);
        uvs.push(0, t);
        positions.push(cx + perpX * halfW, y, cz + perpZ * halfW);
        uvs.push(1, t);
      }
      for (let s = 0; s < segs; s++) {
        const a = vOff + s * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
      }
      vOff += (segs + 1) * 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  };
  const fernGeo = createFernTuftGeometry();

  // =========================================================================
  // 3. PACK 1 — SCULPTED DIWATA SANCTUARY SHRINE ARCH & 3 CRYSTAL CAVE GROTTOES
  // =========================================================================
  // 3A. Grand Sculpted Diwata Sanctuary Shrine Arch spanning over upper rapids (u = 0.84)
  // Placed cleanly between the Amethyst (u=0.91) and Jade (u=0.77) grottoes — >4.4m clear of all cliffs/grottoes!
  const archU = 0.84;
  const archP = rCurve.getPointAt(archU);
  const archT = rCurve.getTangentAt(archU).normalize();
  const archR = new THREE.Vector3().crossVectors(worldUp, archT).normalize();
  const archHalfW = diwataChannelWidth(archU) * 0.5;
  const pierOffset = archHalfW + 1.32; // Firmly planted on both mossy stone canyon banks!
  const clearSpanH = 4.65; // > 3.1m above seated riders & Ride POV camera!

  const shrineArch = new THREE.Group();
  shrineArch.position.set(archP.x, archP.y, archP.z);
  const archBasis = new THREE.Matrix4().makeBasis(archR, worldUp, archT);
  shrineArch.quaternion.setFromRotationMatrix(archBasis);

  if (deps.blenderAssets?.shrineArch) {
    const blShrine = deps.blenderAssets.shrineArch.clone(true);
    blShrine.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    shrineArch.add(blShrine);
    // Soft mystical pearl & gold halos framing the Open-Sky 12-Petal Sampaguita Crest & 4 hanging Sampaguita lanterns
    glow(shrineArch, 0, clearSpanH + 2.38, 0, 5.2, gWht, true);
    for (const s of [-1, 1]) {
      glow(shrineArch, s * (pierOffset - 1.32), 4.3, 0, 3.8, gWht, true);
      glow(shrineArch, s * (pierOffset * 0.44), clearSpanH + 0.56, 0, 3.2, gGold, true);
    }
    dg.add(shrineArch);
  } else {
  // Smooth arch profile helper so stone arch, gold ribs, keystone & lantern hooks align to the millimeter
  const archCenterYAt = (xNorm: number) => clearSpanH + 0.72 + Math.cos(xNorm * Math.PI * 0.5) * 1.18;

  for (const s of [-1, 1]) {
    const px = s * pierOffset;

    // Deeply grounded mossy basalt foundation pier extending well below canyon slope (zero underside gaps!)
    const deepFoot = new THREE.Mesh(new THREE.BoxGeometry(1.76, 3.6, 1.76), mossyRockM);
    deepFoot.position.set(px, -0.45, 0);
    deepFoot.castShadow = true;
    deepFoot.receiveShadow = true;
    shrineArch.add(deepFoot);

    // Carved stepped ashlar sanctuary pedestal + molded gold plinth collar
    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(1.48, 1.05, 1.48), ashlarShrineM);
    pedestal.position.set(px, 1.48, 0);
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    shrineArch.add(pedestal);

    const pedCap = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.2, 1.64), ashlarShrineM);
    pedCap.position.set(px, 2.08, 0);
    shrineArch.add(pedCap);

    const baseCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.72, 0.24, 8), goldM);
    baseCollar.position.set(px, 2.26, 0);
    shrineArch.add(baseCollar);

    // Fluted octagonal carved stone temple pillar rising cleanly from pedestal cap to capital
    const shaftH = clearSpanH + 0.45 - 2.3;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, shaftH, 8), ashlarShrineM);
    pillar.position.set(px, 2.3 + shaftH * 0.5, 0);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    shrineArch.add(pillar);

    // Hammered-gold temple collars & multi-stepped carved capital
    for (const cy of [3.2, clearSpanH + 0.34]) {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.18, 8), goldM);
      collar.position.set(px, cy, 0);
      shrineArch.add(collar);
    }
    const capLower = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.24, 1.24), ashlarShrineM);
    capLower.position.set(px, clearSpanH + 0.54, 0);
    shrineArch.add(capLower);

    const capUpper = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.24, 1.44), ashlarShrineM);
    capUpper.position.set(px, clearSpanH + 0.76, 0);
    capUpper.castShadow = true;
    shrineArch.add(capUpper);

    const capGold = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.09, 1.52), goldM);
    capGold.position.set(px, clearSpanH + 0.91, 0);
    shrineArch.add(capGold);

    // Sculpted lotus flame finial atop each pier capital
    const finBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.24, 8), goldM);
    finBase.position.set(px, clearSpanH + 1.07, 0);
    shrineArch.add(finBase);
    const finOrb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), goldM);
    finOrb.position.set(px, clearSpanH + 1.32, 0);
    shrineArch.add(finOrb);
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.92, 6), goldM);
    finial.position.set(px, clearSpanH + 1.88, 0);
    shrineArch.add(finial);

    // Sculpted inward-projecting gilded bracket arm & diagonal knee brace physically holding the Hero Lantern
    const inwardDir = -s;
    const armLen = 0.92;
    const armY = clearSpanH + 0.42;
    const bracketArm = new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.11, 0.12), goldM);
    bracketArm.position.set(px + inwardDir * (0.45 + armLen * 0.5), armY, 0);
    shrineArch.add(bracketArm);

    const bracketBrace = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.1), goldM);
    bracketBrace.position.set(px + inwardDir * 0.72, armY - 0.28, 0);
    bracketBrace.rotation.z = s * 0.72;
    shrineArch.add(bracketBrace);

    const hookRing = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.025, 5, 10), goldM);
    const lx = px + inwardDir * (0.45 + armLen - 0.08);
    hookRing.position.set(lx, armY - 0.08, 0);
    shrineArch.add(hookRing);

    // Hanging Hero Sampaguita Blossom Lantern attached cleanly to the bracket hook (zero floating!)
    const shrineLantern = buildSampaguitaLantern({
      scale: 1.38,
      cordLen: 0.56,
      haloScale: 4.5,
      haloMat: gWht,
      optionalGlow: false,
      swayAmp: 0.07,
      phase: s > 0 ? 0.6 : 2.1,
    });
    shrineLantern.position.set(lx, armY - 0.08, 0);
    shrineArch.add(shrineLantern);

    // Lush spiral emerald Sampaguita vine hugging the carved octagonal pillar shaft
    const vinePts: THREE.Vector3[] = [];
    for (let vi = 0; vi <= 10; vi++) {
      const vf = vi / 10;
      const va = vf * Math.PI * 2.1 + (s > 0 ? 0.3 : 2.2);
      const vr = 0.53 - vf * 0.04;
      vinePts.push(new THREE.Vector3(px + Math.cos(va) * vr, 2.38 + vf * (shaftH - 0.18), Math.sin(va) * vr));
    }
    const vineCurve = new THREE.CatmullRomCurve3(vinePts);
    shrineArch.add(new THREE.Mesh(new THREE.TubeGeometry(vineCurve, 18, 0.055, 5, false), emeraldVineM));
    for (const vt of [0.22, 0.48, 0.74, 0.92]) {
      const vp = vineCurve.getPoint(vt);
      const bud = new THREE.Mesh(new THREE.SphereGeometry(0.095, 6, 5), ptM);
      bud.position.copy(vp);
      shrineArch.add(bud);
    }
  }

  // Sweeping multi-layered Carved Stone & Hammered-Gold Temple Arch Span with Sculpted Voussoirs
  const archSegs = 16;
  const mainBeamPts: THREE.Vector3[] = [];
  const innerGoldPts: THREE.Vector3[] = [];
  const outerGoldPts: THREE.Vector3[] = [];
  for (let k = 0; k <= archSegs; k++) {
    const xNorm = (k / archSegs) * 2 - 1;
    const ax = xNorm * pierOffset;
    const ay = archCenterYAt(xNorm);
    mainBeamPts.push(new THREE.Vector3(ax, ay, 0));
    innerGoldPts.push(new THREE.Vector3(ax, ay - 0.34, 0));
    outerGoldPts.push(new THREE.Vector3(ax, ay + 0.38, 0));
  }
  const mainBeamCurve = new THREE.CatmullRomCurve3(mainBeamPts);
  const mainArchSpan = new THREE.Mesh(new THREE.TubeGeometry(mainBeamCurve, 28, 0.34, 8, false), ashlarShrineM);
  mainArchSpan.castShadow = true;
  shrineArch.add(mainArchSpan);

  // Carved stone voussoir collar ribs stepping rhythmically along the arch curvature
  for (let k = 2; k <= archSegs - 2; k += 2) {
    const xNorm = (k / archSegs) * 2 - 1;
    const ax = xNorm * pierOffset;
    const ay = archCenterYAt(xNorm);
    const slope = -(Math.sin(xNorm * Math.PI * 0.5) * 1.18 * (Math.PI * 0.5)) / pierOffset;
    const isCenter = k === archSegs / 2;
    const vBlock = new THREE.Mesh(
      new THREE.BoxGeometry(isCenter ? 0.64 : 0.32, isCenter ? 0.96 : 0.82, isCenter ? 0.94 : 0.82),
      isCenter ? ashlarShrineM : mossyRockM
    );
    vBlock.position.set(ax, ay + (isCenter ? 0.06 : 0), 0);
    vBlock.rotation.z = Math.atan(slope);
    vBlock.castShadow = true;
    shrineArch.add(vBlock);
  }

  // Twin gilded inner soffit rib & outer crest trim framing the stone arch cleanly
  shrineArch.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(innerGoldPts), 24, 0.085, 6, false), goldM));
  shrineArch.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outerGoldPts), 24, 0.11, 6, false), goldM));

  // Sculpted Gilded Lotus Pedestal & Cradle rising seamlessly from the Keystone to hold the Crescent Moon & Diwata Pearl
  const apexY = archCenterYAt(0);
  const crestPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 0.42, 8), goldM);
  crestPedestal.position.set(0, apexY + 0.64, 0);
  shrineArch.add(crestPedestal);

  const crestStem = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.13, 0.44, 8), goldM);
  crestStem.position.set(0, apexY + 0.98, 0);
  shrineArch.add(crestStem);

  const moonCrescent = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.1, 8, 22, Math.PI * 1.32), goldM);
  moonCrescent.position.set(0, apexY + 1.54, 0);
  moonCrescent.rotation.z = Math.PI * 0.84;
  shrineArch.add(moonCrescent);

  const pearlSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.12, 0.18, 8), goldM);
  pearlSeat.position.set(0, apexY + 1.24, 0);
  shrineArch.add(pearlSeat);

  const shrinePearl = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), ptM);
  shrinePearl.position.set(0, apexY + 1.56, 0);
  shrineArch.add(shrinePearl);
  glow(shrineArch, 0, apexY + 1.56, 0, 5.8, gCyan, true);

  // Twin graceful Sampaguita Lanterns hung from solid bronze eyelets mounted flush beneath the arch soffit
  for (const s of [-1, 1]) {
    const xNorm = s * 0.42;
    const mx = xNorm * pierOffset;
    const soffitY = archCenterYAt(xNorm) - 0.38;
    const eyelet = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.022, 5, 10), goldM);
    eyelet.position.set(mx, soffitY, 0);
    shrineArch.add(eyelet);

    const midLantern = buildSampaguitaLantern({
      scale: 1.06,
      cordLen: 0.38,
      haloScale: 3.4,
      haloMat: gGold,
      optionalGlow: true,
      swayAmp: 0.08,
      phase: s > 0 ? 1.4 : 3.2,
    });
    midLantern.position.set(mx, soffitY - 0.04, 0);
    shrineArch.add(midLantern);
  }
  dg.add(shrineArch);
  }

  // 3B. 3 Sculpted Natural Crystal Cave Grottoes nestled cleanly into the outer canyon cliffs
  //     (Rebuilt with grounded rock portals, properly Z-oriented dark cave alcoves & layered crystal clusters)
  const grottoSpecs: [number, number, number, number, number, number, THREE.SpriteMaterial][] = [
    [40.8, 3.05, -19.2, -0.35, 0xc66bff, 0x7b2cbf, gPurp], // Amethyst Crystal Grotto
    [46.8, 2.25, -11.8, -1.24, 0x3df09a, 0x109958, gEmer], // Jade Emerald Grotto
    [46.8, 1.85, -4.5, -1.48, 0xffd275, 0xd48414, gGold], // Sun-Gold Grotto
  ];
  const crystalMeshes: THREE.Mesh[] = [];
  const grottoBoulderGeo = createStratifiedRockGeometry(0.76, 2, 19.7, 0.1, 0.22, true, 0.56);
  const grottoChamberGeo = new THREE.CylinderGeometry(1.76, 1.84, 2.5, 14, 1, true, Math.PI * 0.5, Math.PI);
  grottoChamberGeo.rotateX(Math.PI / 2);
  grottoChamberGeo.translate(0, 0, -1.25);

  grottoSpecs.forEach(([x, y, z, ry, colHex, emHex, gm], gi) => {
    const cv = new THREE.Group();
    cv.position.set(x, y, z);
    cv.rotation.y = ry;

    if (deps.blenderAssets?.grottoPortal) {
      const blGrotto = deps.blenderAssets.grottoPortal.clone(true);
      blGrotto.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.castShadow = true;
        o.receiveShadow = true;
        const m = o.material;
        if (m instanceof THREE.MeshStandardMaterial && m.name === 'Mat_Diwata_Crystal') {
          const tinted = m.clone();
          tinted.color.setHex(colHex);
          tinted.emissive.setHex(emHex);
          tinted.emissiveIntensity = 1.75;
          o.material = tinted;
          crystalMeshes.push(o);
        }
      });
      cv.add(blGrotto);
      glow(cv, 0, 0.9, -0.15, 6.4, gm);
      dg.add(cv);
      return;
    }

    // 1. Deep grounded mossy basalt foundation & cave floor slab extending cleanly below the canyon bank
    const caveFoundation = new THREE.Mesh(new THREE.BoxGeometry(5.1, 2.8, 3.2), mossyRockM);
    caveFoundation.position.set(0, -1.35, -0.85);
    caveFoundation.receiveShadow = true;
    cv.add(caveFoundation);

    const caveFloor = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.45, 0.36, 12), wetBasaltM);
    caveFloor.position.set(0, -0.08, -0.35);
    caveFloor.receiveShadow = true;
    cv.add(caveFloor);

    // 2. Properly oriented dark recessed cave tunnel vault receding deep along -Z into the cliff
    const chamberMat = new THREE.MeshStandardMaterial({
      color: 0x090e13,
      roughness: 0.96,
      side: THREE.BackSide,
    });
    const chamber = new THREE.Mesh(grottoChamberGeo, chamberMat);
    cv.add(chamber);

    // Dark recessed stone back wall + soft mystical crystal alcove aura (no harsh flat unlit disc!)
    const backWall = new THREE.Mesh(
      new THREE.CircleGeometry(1.86, 14, 0, Math.PI),
      new THREE.MeshStandardMaterial({
        color: 0x101820,
        emissive: emHex,
        emissiveIntensity: 0.35,
        roughness: 0.92,
      })
    );
    backWall.position.set(0, 0.02, -2.42);
    cv.add(backWall);

    // 3. Natural overlapping sculpted boulder cave arch & mossy cliff buttresses (replaces floating smooth torus!)
    const archRockCount = 9;
    for (let ri = 0; ri < archRockCount; ri++) {
      const ang = (ri / (archRockCount - 1)) * Math.PI;
      const rx = Math.cos(ang) * 2.08;
      const ryPos = Math.sin(ang) * 1.98 + 0.14;
      const rock = new THREE.Mesh(
        grottoBoulderGeo,
        ri % 3 === 0 ? wetBasaltM : stratifiedRockM
      );
      rock.position.set(rx, ryPos, 0.06 - Math.sin(ang) * 0.12);
      rock.rotation.set(gi * 0.7 + ri * 0.4, ri * 1.15, ang - Math.PI * 0.5);
      const rs = ri === 0 || ri === archRockCount - 1 ? 1.28 : 1.02 + (ri % 2) * 0.14;
      rock.scale.set(rs * 0.92, rs * 1.08, rs * 1.38);
      rock.castShadow = true;
      rock.receiveShadow = true;
      cv.add(rock);
    }

    // Lush mossy overhang brow boulders crowning the cave mouth to blend organically into the cliff massif
    for (const bx of [-1.25, 0, 1.25]) {
      const brow = new THREE.Mesh(grottoBoulderGeo, mossCapM);
      brow.position.set(bx, 2.25 - Math.abs(bx) * 0.25, -0.55);
      brow.scale.set(1.35, 0.82, 1.55);
      brow.rotation.y = bx + gi;
      cv.add(brow);
    }

    // 4. 7 Protruding Faceted Glowing Crystal Spires rooted solidly into the cave floor & alcove walls
    const crystM = new THREE.MeshStandardMaterial({
      color: colHex,
      emissive: emHex,
      emissiveIntensity: 1.75,
      roughness: 0.18,
      metalness: 0.25,
    });
    const spireOffsets: [number, number, number, number, number, number][] = [
      [-1.12, 0.52, -0.35, 0.22, 1.22, 0.24],
      [-0.74, 0.4, -0.15, 0.16, 0.9, 0.12],
      [1.1, 0.54, -0.38, 0.24, 1.28, -0.22],
      [0.68, 0.36, -0.14, 0.15, 0.84, -0.12],
      [0.0, 0.42, -0.92, 0.22, 1.18, 0.04],
      [-1.28, 1.22, -0.52, 0.15, 0.86, 0.55],
      [1.26, 1.24, -0.52, 0.15, 0.88, -0.52],
    ];
    spireOffsets.forEach(([cx, cy, cz, cr, ch, rz]) => {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(cr, ch, 5), crystM);
      spire.position.set(cx, cy, cz);
      spire.rotation.set(0.14, gi * 0.8, rz);
      cv.add(spire);
      crystalMeshes.push(spire);
    });

    // Hanging wet-stone stalactites emerging from the arched cave ceiling
    for (const sx of [-0.72, -0.18, 0.38, 0.82]) {
      const stal = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.58, 5), wetStoneM);
      stal.position.set(sx, 1.66, -0.32);
      stal.rotation.x = Math.PI;
      cv.add(stal);
    }

    glow(cv, 0, 0.9, -0.15, 6.8, gm);
    dg.add(cv);
  });

  // =========================================================================
  // 4. PACK 2 — ARCHED BAMBOO FOOTBRIDGE & WOVEN CANYON RIM LANTERNS
  // =========================================================================
  const bridgeU = 0.36;
  const brP = rCurve.getPointAt(bridgeU);
  const brT = rCurve.getTangentAt(bridgeU).normalize();
  const brR = new THREE.Vector3().crossVectors(worldUp, brT).normalize();
  const brHalfW = diwataChannelWidth(bridgeU) * 0.5;
  const brSpanHalf = brHalfW + 1.55;
  const brDeckApex = 3.85; // > 2.4m above seated riders & Ride POV camera!

  const footbridge = new THREE.Group();
  footbridge.position.set(brP.x, brP.y, brP.z);
  const brBasis = new THREE.Matrix4().makeBasis(brR, worldUp, brT);
  footbridge.quaternion.setFromRotationMatrix(brBasis);

  if (deps.blenderAssets?.footbridge) {
    const blBridge = deps.blenderAssets.footbridge.clone(true);
    blBridge.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    footbridge.add(blBridge);
    for (const s of [-1, 1]) {
      for (const sz of [-0.92, 0.92]) {
        glow(footbridge, s * (brSpanHalf + 0.16), 4.18, sz, 2.8, gGold, true);
      }
    }
    dg.add(footbridge);
  } else {
  // Deeply grounded mossy stone bridge abutments & stepped cap ledges (zero underside gaps on outer slope!)
  for (const s of [-1, 1]) {
    const ax = s * (brSpanHalf + 0.35);
    const abut = new THREE.Mesh(new THREE.BoxGeometry(1.75, 3.6, 2.45), mossyRockM);
    abut.position.set(ax, 0.14, 0);
    abut.castShadow = true;
    abut.receiveShadow = true;
    footbridge.add(abut);

    const abutCap = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.24, 2.6), ashlarShrineM);
    abutCap.position.set(ax, 1.98, 0);
    abutCap.receiveShadow = true;
    footbridge.add(abutCap);
  }

  // Arched timber-and-bamboo structural stringers & slatted footbridge walkway
  const brSegs = 16;
  const bridgeDeckY = (xf: number) => 2.15 + Math.cos(xf * Math.PI * 0.5) * (brDeckApex - 2.15);
  for (const sz of [-0.78, 0.78]) {
    const strPts: THREE.Vector3[] = [];
    const railPts: THREE.Vector3[] = [];
    for (let k = 0; k <= brSegs; k++) {
      const xf = (k / brSegs) * 2 - 1;
      const x = xf * brSpanHalf;
      const y = bridgeDeckY(xf);
      strPts.push(new THREE.Vector3(x, y - 0.14, sz));
      railPts.push(new THREE.Vector3(x, y + 0.92, sz));
    }
    const strCurve = new THREE.CatmullRomCurve3(strPts);
    const railCurve = new THREE.CatmullRomCurve3(railPts);
    footbridge.add(new THREE.Mesh(new THREE.TubeGeometry(strCurve, 20, 0.13, 6, false), bambooPoleM));
    footbridge.add(new THREE.Mesh(new THREE.TubeGeometry(railCurve, 20, 0.085, 6, false), bambooPoleM));

    // Mid-rail bamboo pole
    const midPts = strPts.map((pt) => new THREE.Vector3(pt.x, pt.y + 0.56, pt.z));
    footbridge.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(midPts), 16, 0.055, 5, false), bambooPoleM));
  }

  // Slatted woven-bamboo deck planks + vertical stanchions with dark rattan lashing rings
  for (let k = 0; k < brSegs; k++) {
    const xf = ((k + 0.5) / brSegs) * 2 - 1;
    const x = xf * brSpanHalf;
    const y = bridgeDeckY(xf);
    const slope = -Math.sin(xf * Math.PI * 0.5) * ((brDeckApex - 2.15) * (Math.PI * 0.5)) / brSpanHalf;
    const plank = new THREE.Mesh(new THREE.BoxGeometry((brSpanHalf * 2) / brSegs - 0.05, 0.1, 1.72), bambooM);
    plank.position.set(x, y, 0);
    plank.rotation.z = Math.atan(slope);
    plank.castShadow = true;
    footbridge.add(plank);

    if (k % 2 === 0) {
      for (const sz of [-0.78, 0.78]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.08, 6), bambooPoleM);
        post.position.set(x, y + 0.44, sz);
        footbridge.add(post);
        const lash = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.02, 4, 8), darkRopeM);
        lash.rotation.x = Math.PI / 2;
        lash.position.set(x, y + 0.92, sz);
        footbridge.add(lash);
      }
    }
  }

  // 4 Enchanted Hanging Sampaguita Blossom Lanterns mounted on curved bamboo bridge crook posts
  let bridgeLanternIdx = 0;
  for (const sx of [-0.62, 0.62]) {
    for (const sz of [-0.82, 0.82]) {
      const lx = sx * brSpanHalf;
      const ly = bridgeDeckY(sx);
      const lPost = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.92, 6), bambooPoleM);
      lPost.position.set(lx, ly + 0.96, sz);
      footbridge.add(lPost);
      const lArm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.56, 5), bambooPoleM);
      lArm.rotation.x = Math.PI / 2;
      lArm.position.set(lx, ly + 1.9, sz + Math.sign(sz) * 0.24);
      footbridge.add(lArm);
      const bLantern = buildSampaguitaLantern({
        scale: 0.92,
        cordLen: 0.24,
        haloScale: 3.3,
        haloMat: bridgeLanternIdx % 2 === 0 ? gWht : gGold,
        optionalGlow: true,
        swayAmp: 0.08,
        phase: bridgeLanternIdx * 1.35 + 0.4,
      });
      bLantern.position.set(lx, ly + 1.88, sz + Math.sign(sz) * 0.48);
      footbridge.add(bLantern);
      bridgeLanternIdx++;
    }
  }
  dg.add(footbridge);
  }

  // Build-time downward raycaster against sculpted rock/cliff/island/bank geometry so every
  // Sampaguita blossom, sanctuary lantern pedestal, rim post & fern sits cleanly ON TOP of rock!
  dg.updateMatrixWorld(true);
  const surfaceRay = new THREE.Raycaster();
  const rayOrigin = new THREE.Vector3();
  const rayDown = new THREE.Vector3(0, -1, 0);
  const surfaceNormalMat = new THREE.Matrix3();
  const sampleRockSurface = (px: number, pz: number, outNormal?: THREE.Vector3): number => {
    rayOrigin.set(px, 28, pz);
    surfaceRay.set(rayOrigin, rayDown);
    const hits = surfaceRay.intersectObjects(terrainSurfaceMeshes, true);
    let bestY = groundY(px, pz);
    if (outNormal) outNormal.set(0, 1, 0);
    if (hits.length > 0) {
      const top = hits[0];
      if (top.point.y >= bestY) {
        bestY = top.point.y;
        if (outNormal && top.face) {
          surfaceNormalMat.getNormalMatrix(top.object.matrixWorld);
          outNormal.copy(top.face.normal).applyMatrix3(surfaceNormalMat).normalize();
          if (outNormal.y < 0) outNormal.negate();
        }
      }
    }
    return bestY;
  };

  // Canyon Rim Curved Bamboo Crook Posts with Glowing Hanging Sampaguita Lanterns
  // (14 mythical Sampaguita lantern posts framing the boarding dock, canyon bends & lagoon rim)
  const rimLanternSpecs: { u: number; side: number; extraOut: number; scale?: number }[] = [
    { u: 0.06, side: -1, extraOut: 1.15 },
    { u: 0.14, side: -1, extraOut: 1.05 },
    { u: 0.2, side: -1, extraOut: 1.08, scale: 1.15 }, // Boarding Dock North greeting lantern
    { u: 0.25, side: -1, extraOut: 1.08, scale: 1.15 }, // Boarding Dock South greeting lantern
    { u: 0.28, side: -1, extraOut: 1.15 },
    { u: 0.46, side: -1, extraOut: 1.1 },
    { u: 0.56, side: -1, extraOut: 1.25, scale: 1.12 }, // Splash Lagoon overlook lantern
    { u: 0.66, side: -1, extraOut: 1.2 },
    { u: 0.79, side: -1, extraOut: 1.15 },
    { u: 0.92, side: -1, extraOut: 1.15 },
    { u: 0.12, side: 1, extraOut: 1.05 },
    { u: 0.48, side: 1, extraOut: 1.05 },
    { u: 0.72, side: 1, extraOut: 1.05 },
    { u: 0.96, side: 1, extraOut: 1.05 },
  ];
  const lanternGroup = new THREE.Group();
  rimLanternSpecs.forEach(({ u, side, extraOut, scale }, idx) => {
    const p = rCurve.getPointAt(u);
    const t = rCurve.getTangentAt(u).normalize();
    const r = new THREE.Vector3().crossVectors(worldUp, t).normalize();
    const hw = diwataChannelWidth(u) * 0.5;
    const px = p.x + r.x * side * (hw + extraOut);
    const pz = p.z + r.z * side * (hw + extraOut);
    const py = Math.max(p.y + 0.55, sampleRockSurface(px, pz) - 0.08);

    const poleGrp = new THREE.Group();
    poleGrp.position.set(px, py, pz);
    // Point crook arm slightly inward toward the water without intruding over rafts
    const inward = r.clone().multiplyScalar(-side);
    poleGrp.rotation.y = Math.atan2(inward.x, inward.z);

    const crookCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.35, 0),
      new THREE.Vector3(0, 1.42, 0.05),
      new THREE.Vector3(0, 2.38, 0.34),
      new THREE.Vector3(0, 2.32, 0.76),
    ]);
    poleGrp.add(new THREE.Mesh(new THREE.TubeGeometry(crookCurve, 10, 0.065, 6, false), bambooPoleM));

    // Gold decorative bamboo collar & curling emerald vine sprig near the crook bend
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 5, 10), goldM);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 1.5, 0.06);
    poleGrp.add(collar);

    const rimLantern = buildSampaguitaLantern({
      scale: scale ?? 1.04,
      cordLen: 0.26,
      haloScale: 3.4,
      haloMat: idx % 2 === 0 ? gWht : gGold,
      optionalGlow: idx % 3 !== 0,
      swayAmp: 0.075,
      phase: idx * 0.85,
    });
    rimLantern.position.set(0, 2.32, 0.76);
    poleGrp.add(rimLantern);

    lanternGroup.add(poleGrp);
  });

  // 3 Enchanted Overhead Sampaguita Vine & Lantern Canopy Garlands spanning high across scenic rapids bends!
  // (Posts grounded on banks at hw + 1.25m, garlands hang >= 3.85m above water — completely clear of rafts & POV!)
  const overheadCanopyUs = [0.08, 0.48, 0.74];
  overheadCanopyUs.forEach((u, spanIdx) => {
    const p = rCurve.getPointAt(u);
    const t = rCurve.getTangentAt(u).normalize();
    const r = new THREE.Vector3().crossVectors(worldUp, t).normalize();
    const hw = diwataChannelWidth(u) * 0.5;
    const spanHalf = hw + 1.28;
    const postTopY = 5.18;

    const spanGrp = new THREE.Group();
    spanGrp.position.set(p.x, p.y, p.z);
    const basis = new THREE.Matrix4().makeBasis(r, worldUp, t);
    spanGrp.quaternion.setFromRotationMatrix(basis);

    // Twin tall mossy bamboo-and-gold arch posts anchoring the overhead Sampaguita festoon on both banks
    for (const s of [-1, 1]) {
      const px = s * spanHalf;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.125, postTopY + 0.9, 7), bambooPoleM);
      post.position.set(px, postTopY * 0.5 - 0.15, 0);
      post.castShadow = true;
      spanGrp.add(post);

      for (const cy of [1.4, postTopY - 0.25]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.025, 5, 10), goldM);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(px, cy, 0);
        spanGrp.add(ring);
      }
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.36, 6), goldM);
      tip.position.set(px, postTopY + 0.48, 0);
      spanGrp.add(tip);
    }

    // Graceful catenary emerald Sampaguita vine garland curving high above the rapids
    const garlandPts: THREE.Vector3[] = [];
    const segs = 12;
    const sag = 0.72;
    for (let k = 0; k <= segs; k++) {
      const f = k / segs;
      const x = THREE.MathUtils.lerp(-spanHalf, spanHalf, f);
      const y = postTopY - 0.08 - Math.sin(f * Math.PI) * sag;
      garlandPts.push(new THREE.Vector3(x, y, 0));
    }
    const garlandCurve = new THREE.CatmullRomCurve3(garlandPts);
    spanGrp.add(new THREE.Mesh(new THREE.TubeGeometry(garlandCurve, 18, 0.045, 5, false), emeraldVineM));

    // 5 Glowing Hanging Sampaguita Blossom Lanterns suspended along each overhead canyon span
    const hangFracs = [0.16, 0.33, 0.5, 0.67, 0.84];
    hangFracs.forEach((f, lIdx) => {
      const gp = garlandCurve.getPoint(f);
      const isCenter = lIdx === 2;
      const canopyLantern = buildSampaguitaLantern({
        scale: isCenter ? 1.24 : 0.96,
        cordLen: isCenter ? 0.36 : 0.24,
        haloScale: isCenter ? 4.4 : 3.2,
        haloMat: isCenter ? gGold : gWht,
        optionalGlow: !isCenter,
        swayAmp: 0.09,
        phase: spanIdx * 2.1 + lIdx * 0.78,
      });
      canopyLantern.position.copy(gp);
      spanGrp.add(canopyLantern);
    });

    lanternGroup.add(spanGrp);
  });

  addDetail(dg, lanternGroup);

  // =========================================================================
  // 5. PACK 3 — 3 PARABOLIC TIERED WATERFALLS, RAPIDS BOULDERS & FOAM RINGS
  // =========================================================================
  const wfM = createWaterfallShader();
  uTimes.push(wfM.uniforms.uTime);
  const sprays: { sp: THREE.Sprite; by: number; ph: number }[] = [];
  const foamPulses: FoamPulse[] = [];

  const addFoamRing = (x: number, y: number, z: number, innerR: number, outerR: number, ph: number, speed = 1.6) => {
    const fMat = new THREE.MeshBasicMaterial({
      color: 0xdcfbff,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(innerR, outerR, 18), fMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y, z);
    dg.add(ring);
    foamPulses.push({ mesh: ring, mat: fMat, baseScale: 1.0, ph, speed });
  };

  interface TieredWaterfallSpec {
    lipX: number;
    lipY: number;
    lipZ: number;
    w: number;
    ry: number;
    upperDrop: number;
    upperArc: number;
    lowerDrop: number;
    lowerArc: number;
    waterSurfaceY: number;
  }

  // 3 Multi-Tiered Parabolic Waterfalls: each spills from a carved cliff springhead basin,
  // hits a wet stratified basalt mid-shelf, and plunges directly into the river or Splash Lagoon!
  const tieredWaterfallSpecs: TieredWaterfallSpec[] = [
    {
      // WF1: Grand North Canyon Fall -> leaps boldly forward in front of recessed Cliff M1 into upper North rapids
      lipX: 34.6,
      lipY: 8.85,
      lipZ: -19.15,
      w: 4.25,
      ry: 0.08,
      upperDrop: 3.45,
      upperArc: 1.15,
      lowerDrop: 3.25,
      lowerArc: 1.18,
      waterSurfaceY: 2.32,
    },
    {
      // WF2: East Jade Cliff Fall -> leaps boldly out of recessed East Jade Springhead M5 into East rapids
      lipX: 45.55,
      lipY: 6.75,
      lipZ: -8.7,
      w: 3.55,
      ry: -1.32,
      upperDrop: 2.75,
      upperArc: 1.15,
      lowerDrop: 2.9,
      lowerArc: 1.24,
      waterSurfaceY: 1.22,
    },
    {
      // WF3: Southern Splash Lagoon Sanctuary Fall -> leaps boldly out of recessed Lagoon Crag M7 into Lagoon
      lipX: 45.05,
      lipY: 4.55,
      lipZ: 2.1,
      w: 3.45,
      ry: -1.16,
      upperDrop: 2.1,
      upperArc: 0.98,
      lowerDrop: 2.32,
      lowerArc: 1.1,
      waterSurfaceY: 0.22,
    },
  ];

  const wfShelfGeo = createStratifiedRockGeometry(1.0, 2, 31.4, 0.08, 0.16, true, 0.48);
  const wfFlankGeo = createStratifiedRockGeometry(1.0, 2, 37.9, 0.1, 0.2, true, 0.56);
  const wfChutePoolM = new THREE.MeshStandardMaterial({
    color: 0x1aa8c4,
    emissive: 0x0b5870,
    emissiveIntensity: 0.55,
    roughness: 0.18,
    metalness: 0.15,
  });

  const wfRockGroup = new THREE.Group();
  const wfResolvedCoords: {
    shelfX: number;
    shelfY: number;
    shelfZ: number;
    plungeX: number;
    plungeY: number;
    plungeZ: number;
    fwdX: number;
    fwdZ: number;
    rightX: number;
    rightZ: number;
    w: number;
    totalH: number;
  }[] = [];

  tieredWaterfallSpecs.forEach((spec, idx) => {
    const { lipX, lipY, lipZ, w, ry, upperDrop, upperArc, lowerDrop, lowerArc, waterSurfaceY } = spec;
    const totalH = upperDrop + lowerDrop;
    const fwdX = Math.sin(ry);
    const fwdZ = Math.cos(ry);
    const rightX = Math.cos(ry);
    const rightZ = -Math.sin(ry);

    const wfGrp = new THREE.Group();
    wfGrp.position.set(lipX, lipY, lipZ);
    wfGrp.rotation.y = ry;

    const shelfLocalY = -upperDrop;
    const shelfLocalZ = upperArc;

    // When Blender sculpted waterfall gorges are loaded, skip all clunky procedural rocks & flat shelfPool discs!
    if (!hasBlenderTerrain) {
      const springPool = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.28, 1.35), wfChutePoolM);
      springPool.position.set(0, -0.06, -0.58);
      wfGrp.add(springPool);

      const lipSill = new THREE.Mesh(wfShelfGeo, wetBasaltM);
      lipSill.scale.set(w * 0.56, 0.42, 0.72);
      lipSill.position.set(0, -0.34, -0.18);
      wfGrp.add(lipSill);

      for (const s of [-1, 1]) {
        const upperFlank = new THREE.Mesh(wfFlankGeo, stratifiedRockM);
        upperFlank.scale.set(0.96, totalH * 0.48, 1.15);
        upperFlank.position.set(s * (w * 0.58), -totalH * 0.34, 0.15);
        upperFlank.rotation.y = s * 0.5 + idx * 0.9;
        upperFlank.castShadow = true;
        upperFlank.receiveShadow = true;
        wfGrp.add(upperFlank);

        const brow = new THREE.Mesh(wfShelfGeo, stratifiedRockM);
        brow.scale.set(0.95, 0.68, 0.92);
        brow.position.set(s * (w * 0.54), 0.35, -0.25);
        brow.rotation.y = s * 0.8;
        wfGrp.add(brow);
      }

      const midShelf = new THREE.Mesh(wfShelfGeo, wetBasaltM);
      midShelf.scale.set(w * 0.58, 0.56, 0.95);
      midShelf.position.set(0, shelfLocalY - 0.18, shelfLocalZ - 0.08);
      midShelf.rotation.y = idx * 0.7;
      midShelf.castShadow = true;
      midShelf.receiveShadow = true;
      wfGrp.add(midShelf);

      const shelfPool = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.42, w * 0.46, 0.12, 12), wfChutePoolM);
      shelfPool.scale.set(1.0, 1.0, 0.52);
      shelfPool.position.set(0, shelfLocalY + 0.14, shelfLocalZ + 0.04);
      wfGrp.add(shelfPool);

      const backWall = new THREE.Mesh(wfFlankGeo, wetBasaltM);
      backWall.scale.set(w * 0.54, totalH * 0.52, 0.78);
      backWall.position.set(0, -totalH * 0.48, -0.35);
      wfGrp.add(backWall);
    } else {
      // Natural flowing mountain stream spillway feeding smoothly over the sculpted Blender wet-basalt lip!
      const spillwayGeo = new THREE.PlaneGeometry(w * 0.92, 1.55, 10, 6);
      spillwayGeo.rotateX(-Math.PI / 2);
      const spillway = new THREE.Mesh(spillwayGeo, rvM);
      spillway.position.set(0, 0.06, -0.58);
      spillway.renderOrder = 5;
      wfGrp.add(spillway);

      // Churning animated 3D whitewater splash foam erupting right off the sculpted mid-height basalt ledge!
      const shelfFoamMat = createSplashWaveRingShader(3.9 + idx * 0.3, 0.94);
      uTimes.push(shelfFoamMat.uniforms.uTime);
      const shelfFoamGeo = new THREE.CylinderGeometry(w * 0.46, w * 0.30, 0.78, 24, 3, true);
      const shelfFoam = new THREE.Mesh(shelfFoamGeo, shelfFoamMat);
      shelfFoam.scale.set(1.0, 1.0, 0.55);
      shelfFoam.position.set(0, shelfLocalY + 0.30, shelfLocalZ + 0.12);
      shelfFoam.renderOrder = 9;
      wfGrp.add(shelfFoam);
    }

    // 3. Wide multi-stream upper curved parabolic waterfall curtains (main torrent + twin mossy side trickles!)
    const upperCurtainGeo = createParabolicWaterfallGeometry(w * 0.96, upperDrop + 0.22, upperArc, 0.24, 1.14, 18, 16);
    const upperCurtain = new THREE.Mesh(upperCurtainGeo, wfM);
    upperCurtain.position.set(0, 0.08, 0.02);
    upperCurtain.renderOrder = 6;
    wfGrp.add(upperCurtain);

    const upperVeilGeo = createParabolicWaterfallGeometry(w * 0.78, upperDrop + 0.14, upperArc * 0.92, 0.15, 1.08, 12, 12);
    const upperVeil = new THREE.Mesh(upperVeilGeo, wfM);
    upperVeil.position.set(0, 0.02, -0.14);
    upperVeil.renderOrder = 5;
    wfGrp.add(upperVeil);

    // 5. Lower wider parabolic waterfall curtain + organic flanking side-chutes plunging into the rapids!
    const lowerStartY = shelfLocalY + 0.12;
    const lowerStartZ = shelfLocalZ + 0.18;
    const lowerCurtainGeo = createParabolicWaterfallGeometry(w * 1.16, lowerDrop + 0.22, lowerArc, 0.30, 1.20, 20, 18);
    const lowerCurtain = new THREE.Mesh(lowerCurtainGeo, wfM);
    lowerCurtain.position.set(0, lowerStartY, lowerStartZ);
    lowerCurtain.renderOrder = 7;
    wfGrp.add(lowerCurtain);

    const lowerVeilGeo = createParabolicWaterfallGeometry(w * 0.94, lowerDrop + 0.12, lowerArc * 0.92, 0.18, 1.12, 12, 12);
    const lowerVeil = new THREE.Mesh(lowerVeilGeo, wfM);
    lowerVeil.position.set(0, lowerStartY - 0.02, lowerStartZ - 0.16);
    lowerVeil.renderOrder = 6;
    wfGrp.add(lowerVeil);

    // Twin natural split side-trickle ribbons cascading gracefully around the sculpted wet basalt side cheeks
    for (const side of [-1, 1]) {
      const sideChuteGeo = createParabolicWaterfallGeometry(w * 0.34, lowerDrop + 0.32, lowerArc * 0.88, 0.14, 1.12, 10, 12);
      const sideChute = new THREE.Mesh(sideChuteGeo, wfM);
      sideChute.position.set(side * w * 0.42, lowerStartY + 0.22, lowerStartZ - 0.12);
      sideChute.rotation.y = side * 0.18;
      sideChute.renderOrder = 7;
      wfGrp.add(sideChute);
    }

    wfRockGroup.add(wfGrp);

    // Exact world-space shelf & plunge coordinates for foam rings, mist halos & ballistic particle emitters
    const shelfWorldX = lipX + fwdX * (shelfLocalZ + 0.15);
    const shelfWorldY = lipY + shelfLocalY + 0.15;
    const shelfWorldZ = lipZ + fwdZ * (shelfLocalZ + 0.15);
    const plungeDist = lowerStartZ + lowerArc;
    const plungeWorldX = lipX + fwdX * plungeDist;
    const plungeWorldY = waterSurfaceY + 0.05;
    const plungeWorldZ = lipZ + fwdZ * plungeDist;

    wfResolvedCoords.push({
      shelfX: shelfWorldX,
      shelfY: shelfWorldY,
      shelfZ: shelfWorldZ,
      plungeX: plungeWorldX,
      plungeY: plungeWorldY,
      plungeZ: plungeWorldZ,
      fwdX,
      fwdZ,
      rightX,
      rightZ,
      w,
      totalH,
    });

    // Rising cyan-white mist spray + twin concentric foaming plunge rings + 3D Animated Splash-Crown Wave!
    const sp = glow(dg, plungeWorldX, plungeWorldY + 0.42, plungeWorldZ, 4.8, gCyan);
    sprays.push({ sp, by: plungeWorldY + 0.42, ph: idx * 2.1 });
    addFoamRing(plungeWorldX, waterSurfaceY + 0.04, plungeWorldZ, 0.85, 2.15, idx * 1.7, 2.1);
    addFoamRing(plungeWorldX, waterSurfaceY + 0.06, plungeWorldZ, 0.45, 1.35, idx * 1.7 + 1.5, 2.6);

    // 3D Translucent Flared Splash-Crown Wave bursting upward from each waterfall plunge pool!
    const crownMat = createSplashWaveRingShader(3.4 + idx * 0.25, 0.92);
    uTimes.push(crownMat.uniforms.uTime);
    const crownGeo = new THREE.CylinderGeometry(w * 0.62, w * 0.34, 1.38, 28, 4, true);
    const crownMesh = new THREE.Mesh(crownGeo, crownMat);
    crownMesh.position.set(plungeWorldX, waterSurfaceY + 0.56, plungeWorldZ);
    crownMesh.renderOrder = 10;
    dg.add(crownMesh);
  });
  dg.add(wfRockGroup);

  // 14 Bankside Whitewater Rapids Boulders + Animated Splash Foam Collars & 3D Whitewater Breaking Pillows!
  // Uses shared getDiwataRapidsBoulders() so sculpted Blender rocks and physics bounce colliders match 1:1!
  const rapidsBoulders = getDiwataRapidsBoulders();
  const boulderSplashMat = createSplashWaveRingShader(3.6, 0.86);
  uTimes.push(boulderSplashMat.uniforms.uTime);
  const boulderPillowGeo = new THREE.CylinderGeometry(1.12, 0.72, 0.52, 16, 2, true);

  if (deps.blenderAssets?.rapidsBoulder) {
    rapidsBoulders.forEach(({ u, side, rad, x: wbx, y: by, z: wbz }, idx) => {
      const bx = wbx - DIWATA_SHIFT_X;
      const bz = wbz - DIWATA_SHIFT_Z;
      const p = rCurve.getPointAt(u);
      const t = rCurve.getTangentAt(u).normalize();
      const r = new THREE.Vector3().crossVectors(worldUp, t).normalize();

      const rockClone = deps.blenderAssets!.rapidsBoulder!.clone(true);
      rockClone.position.set(bx, by, bz);
      rockClone.rotation.set((idx % 3 - 1) * 0.14, idx * 1.37, (idx % 2 === 0 ? 1 : -1) * 0.1);
      rockClone.scale.set(rad * 1.16, rad * 0.92, rad * 1.04);
      rockClone.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      dg.add(rockClone);

      // Animated whitewater foam ring + 3D breaking splash pillow hugging the upstream face of every rapids boulder!
      const fx = bx - r.x * side * rad * 0.36;
      const fz = bz - r.z * side * rad * 0.36;
      addFoamRing(fx, p.y + 0.07, fz, rad * 0.65, rad * 1.28, idx * 0.95, 2.1);
      if (idx % 2 === 0) {
        const pillow = new THREE.Mesh(boulderPillowGeo, boulderSplashMat);
        pillow.position.set(fx - t.x * rad * 0.28, p.y + 0.18, fz - t.z * rad * 0.28);
        pillow.scale.setScalar(rad * 0.92);
        pillow.renderOrder = 10;
        dg.add(pillow);
      }
    });
  } else {
    const boulderGeo = createStratifiedRockGeometry(1.0, 2, 41.2, 0.07, 0.18, true, 0.58);
    const boulderInst = new THREE.InstancedMesh(boulderGeo, wetBasaltM, rapidsBoulders.length);
    boulderInst.castShadow = true;
    boulderInst.receiveShadow = true;

    rapidsBoulders.forEach(({ u, side, rad, x: wbx, y: by, z: wbz }, idx) => {
      const bx = wbx - DIWATA_SHIFT_X;
      const bz = wbz - DIWATA_SHIFT_Z;
      const p = rCurve.getPointAt(u);
      const t = rCurve.getTangentAt(u).normalize();
      const r = new THREE.Vector3().crossVectors(worldUp, t).normalize();

      _dummy.position.set(bx, by, bz);
      _dummy.rotation.set(idx * 0.35, idx * 1.15, idx * 0.22);
      _dummy.scale.set(rad * 1.14, rad * 0.78, rad * 0.98);
      _dummy.updateMatrix();
      boulderInst.setMatrixAt(idx, _dummy.matrix);
      _col.setHSL(0.46 + (idx % 3) * 0.015, 0.14, 0.78 + (idx % 4) * 0.06);
      boulderInst.setColorAt(idx, _col);

      addFoamRing(bx - r.x * side * rad * 0.35, p.y + 0.07, bz - r.z * side * rad * 0.35, rad * 0.65, rad * 1.25, idx * 0.95, 1.9);
    });
    boulderInst.instanceMatrix.needsUpdate = true;
    if (boulderInst.instanceColor) boulderInst.instanceColor.needsUpdate = true;
    boulderInst.computeBoundingSphere();
    dg.add(boulderInst);
  }

  // Populate 48 Lush Tropical Canyon Fern Rosettes seated via surface raycast on cliffs, banks, island & lagoon rim!
  const fernCoords: [number, number, number][] = [
    // Central Sanctuary Island fern accents
    [34.3, -11.4, 0.95],
    [37.1, -11.3, 0.9],
    [34.6, -9.8, 0.85],
    [37.0, -9.9, 0.92],
    [35.8, -11.8, 0.82],
    [35.7, -9.3, 0.88],
    // Cliff shoulders & waterfall flanks
    [30.5, -21.2, 1.35],
    [38.8, -21.8, 1.3],
    [41.5, -19.2, 1.2],
    [45.8, -19.5, 1.25],
    [48.5, -15.4, 1.28],
    [48.2, -11.5, 1.18],
    [48.6, -6.2, 1.22],
    [48.8, -2.5, 1.2],
    [47.5, 3.2, 1.12],
    [46.9, 5.2, 1.05],
    // Lagoon rocky shoreline ferns
    [33.8, 2.5, 1.08],
    [33.5, 4.4, 1.15],
    [34.4, 6.4, 1.05],
    [36.2, 8.4, 1.1],
    [38.6, 9.7, 1.0],
    [41.2, 10.1, 1.08],
    [43.6, 9.2, 1.12],
    [45.5, 7.6, 1.18],
  ];
  // Add 24 canyon rim ferns along outer and inner mossy banks (clear of boarding dock & river)
  for (let i = 0; i < 24; i++) {
    const u = (i / 24 + 0.025) % 1;
    // Skip boarding dock area on outer bank
    const side = i % 3 === 0 ? 1 : -1;
    if (side === -1 && u > 0.15 && u < 0.28) continue;
    if (side === -1 && u > 0.50 && u < 0.64) continue;
    const p = rCurve.getPointAt(u);
    const t = rCurve.getTangentAt(u).normalize();
    const r = new THREE.Vector3().crossVectors(worldUp, t).normalize();
    const hw = diwataChannelWidth(u) * 0.5;
    const off = side * (hw + 1.45 + (i % 3) * 0.35);
    fernCoords.push([p.x + r.x * off, p.z + r.z * off, 0.85 + (i % 4) * 0.14]);
  }

  const fernInst = new THREE.InstancedMesh(fernGeo, fernLeafM, fernCoords.length);
  fernInst.receiveShadow = true;
  const _fNorm = new THREE.Vector3();
  const _fQuat = new THREE.Quaternion();
  const _fYaw = new THREE.Quaternion();
  fernCoords.forEach(([fx, fz, sc], idx) => {
    const fy = sampleRockSurface(fx, fz, _fNorm);
    _fNorm.lerp(worldUp, 0.65).normalize();
    _fQuat.setFromUnitVectors(worldUp, _fNorm);
    _fYaw.setFromAxisAngle(worldUp, idx * 1.37);
    _dummy.position.set(fx, fy - 0.02, fz);
    _dummy.quaternion.copy(_fQuat).multiply(_fYaw);
    _dummy.scale.setScalar(sc);
    _dummy.updateMatrix();
    fernInst.setMatrixAt(idx, _dummy.matrix);
    _col.setHSL(0.35 + (idx % 5) * 0.012, 0.45 + (idx % 3) * 0.06, 0.34 + (idx % 4) * 0.05);
    fernInst.setColorAt(idx, _col);
  });
  fernInst.instanceMatrix.needsUpdate = true;
  if (fernInst.instanceColor) fernInst.instanceColor.needsUpdate = true;
  fernInst.computeBoundingSphere();
  addDetail(dg, fernInst);

  // =========================================================================
  // 6. PACK 4 — GIANT GLOWING LILY PADS, ELEVATED SAMPAGUITAS & FIREFLIES
  // =========================================================================
  const lilyPadGeo = createLilyPadGeometry(0.68);
  const floatingLilies: FloatingLily[] = [];

  // 18 Giant Lily Pads floating in the calm lower Splash Lagoon & sheltered bank alcoves (clear of WF3 plunge!)
  const lilySpecs: [number, number, number, number, boolean][] = [
    [37.2, 0.26, 2.2, 1.15, true],
    [36.0, 0.26, 3.6, 0.92, false],
    [37.8, 0.26, 5.2, 1.25, true],
    [39.4, 0.26, 6.2, 0.88, false],
    [41.5, 0.26, 5.8, 1.18, true],
    [43.0, 0.26, 4.7, 0.95, false],
    [42.1, 0.26, 2.4, 0.86, true],
    [39.8, 0.26, 4.1, 1.05, false],
    [38.2, 0.26, 3.3, 0.78, false],
    [41.0, 0.26, 3.1, 0.82, false],
    [42.3, 0.26, 3.8, 1.02, true],
    [35.4, 0.26, 5.0, 0.85, false],
    [36.5, 0.26, 6.4, 0.98, true],
    [40.4, 0.26, 7.1, 0.9, false],
    [42.6, 0.26, 6.8, 1.12, true],
    [38.8, 0.26, 1.5, 0.82, false],
    [43.4, 0.26, 5.6, 0.84, false],
    [36.8, 0.26, 1.1, 0.76, false],
  ];
  lilySpecs.forEach(([lx, ly, lz, sc, hasBloom], idx) => {
    const lg = new THREE.Group();
    lg.position.set(lx, ly, lz);
    const baseRotY = idx * 1.15;
    lg.rotation.y = baseRotY;
    lg.scale.setScalar(sc);

    const pad = new THREE.Mesh(lilyPadGeo, lilyPadM);
    lg.add(pad);

    if (hasBloom) {
      // Luminous miniature sampaguita/lotus blossom perched cleanly atop the lily pad center
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        const pet = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 4), ptM);
        pet.position.set(Math.cos(a) * 0.14, 0.14, Math.sin(a) * 0.14);
        pet.rotation.set(Math.sin(a) * 0.65, 0, -Math.cos(a) * 0.65);
        lg.add(pet);
      }
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), cnM);
      core.position.y = 0.16;
      lg.add(core);
      glow(lg, 0, 0.28, 0, 1.85, gWht, true);
    }

    dg.add(lg);
    floatingLilies.push({ grp: lg, baseY: ly, baseRotY, ph: idx * 0.87 });
  });

  // 14 Giant Sculpted Luminous 10-Petal Sampaguita Blossoms seated cleanly ON TOP of cliff summits,
  // sanctuary island ledges, canyon terraces & lagoon rim rocks via multi-point surface raycast!
  // ZERO buried centers or clipped petals anywhere!
  const pGeo = new THREE.SphereGeometry(0.64, 8, 6);
  pGeo.scale(0.58, 0.16, 1.44);
  const giantLeafGeo = new THREE.SphereGeometry(0.58, 7, 5);
  giantLeafGeo.scale(0.52, 0.11, 1.38);
  const giantCalyxGeo = new THREE.CylinderGeometry(0.36, 0.24, 0.26, 8);
  const giantCoreGeo = new THREE.OctahedronGeometry(0.31, 1);

  const sampaguitaPlacements: [number, number, number][] = [
    // High northern & eastern waterfall cliff terraces (x, z, scale — exact Y solved by raycast!)
    [36.8, -23.6, 1.75],
    [32.0, -23.0, 1.52],
    [42.8, -21.4, 1.5],
    [50.6, -13.4, 1.48],
    [50.8, -5.2, 1.42],
    // Central Mossy Sanctuary Island (neatly seated atop the terraced moss crown & diagonal shelves!)
    [35.8, -10.6, 1.38],
    [34.65, -11.25, 0.98],
    [36.95, -11.2, 1.0],
    [34.8, -9.85, 0.95],
    // Outer canyon stone rim terraces (strictly outside outer bank!)
    [25.2, -16.8, 1.25],
    [28.4, -3.9, 1.2],
    [32.0, 0.8, 1.15],
    // Lagoon rocky rim accents (strictly outside the 6.4m lagoon shore!)
    [47.2, 3.8, 1.18],
    [33.4, 6.2, 1.12],
  ];
  const _sNorm = new THREE.Vector3();
  const _sQuat = new THREE.Quaternion();
  const _sYaw = new THREE.Quaternion();

  sampaguitaPlacements.forEach(([x, z, s], idx) => {
    // Wide 12-point perimeter probe matching full ~1.5m blossom diameter so ZERO petals ever bury into cliffs or ferns!
    const centerY = sampleRockSurface(x, z, _sNorm);
    let maxPerimY = centerY;
    const probeR = 1.42 * s;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const py = sampleRockSurface(x + Math.cos(a) * probeR, z + Math.sin(a) * probeR);
      if (py > maxPerimY) maxPerimY = py;
      const pyMid = sampleRockSurface(x + Math.cos(a) * (probeR * 0.52), z + Math.sin(a) * (probeR * 0.52));
      if (pyMid > maxPerimY) maxPerimY = pyMid;
    }
    const baseY = Math.max(centerY, maxPerimY) + 0.34 * s;

    const f = new THREE.Group();
    f.position.set(x, baseY, z);
    // Keep giant Sampaguita blooms proudly upright skyward above the moss & fern crowns
    _sNorm.lerp(worldUp, 0.88).normalize();
    _sQuat.setFromUnitVectors(worldUp, _sNorm);
    _sYaw.setFromAxisAngle(worldUp, idx * 0.95);
    f.quaternion.copy(_sQuat).multiply(_sYaw);

    if (deps.blenderAssets?.sampaguitaBlossom) {
      // Grounded dark-emerald stem calyx & leafy mound pedestal lifting the blossom cleanly above rocks/ferns
      const moundPed = new THREE.Mesh(giantCalyxGeo, sampaguitaCalyxMat);
      moundPed.scale.set(1.65, 2.2, 1.65);
      moundPed.position.y = -0.22;
      f.add(moundPed);

      const blSamp = deps.blenderAssets.sampaguitaBlossom.clone(true);
      blSamp.scale.setScalar(2.45);
      blSamp.position.y = 0.08;
      f.add(blSamp);
      glow(f, 0, 0.62, 0, 3.6, gWht, true);
      f.scale.setScalar(s);
      dg.add(f);
      return;
    }

    // 1. Grounded 5-leaf glossy emerald Sampaguita foliage rosette pad
    for (let l = 0; l < 5; l++) {
      const lw = new THREE.Group();
      lw.rotation.y = (l / 5) * Math.PI * 2 + Math.PI / 5;
      const leaf = new THREE.Mesh(giantLeafGeo, sampaguitaCalyxMat);
      leaf.position.set(0, 0.08, 0.86);
      leaf.rotation.x = 0.08;
      lw.add(leaf);
      f.add(lw);
    }

    // 2. Elevated green calyx pedestal lifting the luminous blossom clear above the leaf pad & rock
    const calyx = new THREE.Mesh(giantCalyxGeo, sampaguitaCalyxMat);
    calyx.position.y = 0.16;
    f.add(calyx);

    // 3. Two overlapping star whorls (10 sculpted glowing white Sampaguita petals cupping skyward)
    for (let tier = 0; tier < 2; tier++) {
      const tierY = tier === 0 ? 0.28 : 0.37;
      const rad = tier === 0 ? 0.8 : 0.56;
      const tilt = tier === 0 ? -0.24 : -0.58;
      const scaleTier = tier === 0 ? 1.0 : 0.74;
      const rotOff = tier * (Math.PI / 5);
      for (let i = 0; i < 5; i++) {
        const pw = new THREE.Group();
        pw.position.y = tierY;
        pw.rotation.y = (i / 5) * Math.PI * 2 + rotOff;
        const p = new THREE.Mesh(pGeo, ptM);
        p.position.set(0, 0.06, rad);
        p.rotation.x = tilt;
        p.scale.setScalar(scaleTier);
        pw.add(p);
        f.add(pw);
      }
    }

    // 4. Radiant golden stamen cluster perched proudly in the open blossom heart
    const c = new THREE.Mesh(giantCoreGeo, cnM);
    c.scale.set(1.0, 0.82, 1.0);
    c.position.y = 0.4;
    f.add(c);
    glow(f, 0, 0.58, 0, 3.6, gWht, true);
    f.scale.setScalar(s);
    dg.add(f);
  });

  // 10 Mystical Sculpted Blender Sampaguita Lantern Posts lining the Proper Stone Staircase,
  // Cantilevered Lagoon Viewing Balcony, Bamboo Footbridge Landing & Central Sanctuary Island!
  if (deps.blenderAssets?.sampaguitaLanternPost) {
    const pathwayLanternSpots: [number, number, number, number | null][] = [
      [22.4, -7.2, 0.85, 0.08],   // Staircase Entry Forecourt left
      [24.4, -8.5, 0.35, 0.08],   // Staircase Entry Forecourt right
      [25.2, -5.2, 0.95, 1.72],   // Mid-Landing West
      [25.3, -1.0, 1.35, 1.72],   // Cantilevered Lagoon Balcony SW corner
      [27.8, -1.0, -1.35, 1.72],  // Cantilevered Lagoon Balcony SE corner
      [28.5, -3.5, 0.65, 3.35],   // Footbridge Top Landing
      [34.6, -9.2, 2.35, null],   // Central Sanctuary Island overlook SW
      [37.2, -9.3, -2.35, null],  // Central Sanctuary Island overlook SE
      [35.8, -12.0, 0.0, null],   // Central Sanctuary Island overlook North facing waterfall
      [33.4, 5.2, 0.75, null],    // Lagoon shoreline rock garden
    ];
    pathwayLanternSpots.forEach(([lx, lz, yaw, fixedY], idx) => {
      const ly = fixedY !== null ? fixedY : sampleRockSurface(lx, lz);
      const postClone = deps.blenderAssets!.sampaguitaLanternPost!.clone(true);
      postClone.position.set(lx, ly - 0.06, lz);
      postClone.rotation.y = yaw;
      postClone.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      dg.add(postClone);
      const glowX = lx + Math.sin(yaw) * 0.76;
      const glowZ = lz + Math.cos(yaw) * 0.76;
      glow(dg, glowX, ly + 1.92, glowZ, 3.4, idx % 2 === 0 ? gWht : gGold, true);
    });
  }

  // 9 Floating Glowing Sampaguita Water Lanterns drifting softly across the calm Lower Splash Lagoon
  const floatingSampaguitaCoords: [number, number, number, number][] = [
    [38.5, 0.24, 2.4, 1.05],
    [40.6, 0.24, 2.1, 0.95],
    [42.0, 0.24, 3.4, 1.12],
    [37.0, 0.24, 4.3, 0.98],
    [39.1, 0.24, 5.2, 1.08],
    [41.8, 0.24, 4.8, 0.94],
    [42.9, 0.24, 1.6, 1.0],
    [35.8, 0.24, 2.5, 0.92],
    [40.0, 0.24, 6.5, 1.04],
  ];
  floatingSampaguitaCoords.forEach(([fx, fy, fz, sc], idx) => {
    const fl = new THREE.Group();
    fl.position.set(fx, fy, fz);
    const baseRotY = idx * 0.95;
    fl.rotation.y = baseRotY;
    fl.scale.setScalar(sc);

    // Floating emerald leaf saucer + hammered-gold rim
    const saucer = new THREE.Mesh(sampSaucerGeo, sampaguitaCalyxMat);
    saucer.position.y = 0.025;
    fl.add(saucer);
    const goldRim = new THREE.Mesh(sampFiligreeGeo, goldM);
    goldRim.rotation.x = Math.PI / 2;
    goldRim.scale.setScalar(1.38);
    goldRim.position.y = 0.055;
    fl.add(goldRim);

    // Upright blooming 10-petal glowing Sampaguita lantern chalice
    for (let tier = 0; tier < 2; tier++) {
      const tilt = tier === 0 ? -0.45 : -0.88;
      const rad = tier === 0 ? 0.18 : 0.13;
      const yOff = tier === 0 ? 0.1 : 0.16;
      const rotOff = tier * (Math.PI / 5);
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2 + rotOff;
        const pw = new THREE.Group();
        pw.position.y = yOff;
        pw.rotation.y = a;
        const pet = new THREE.Mesh(sampPetalGeo, sampaguitaPetalMat);
        pet.position.set(0, 0.04, rad);
        pet.rotation.x = tilt;
        pw.add(pet);
        fl.add(pw);
      }
    }

    const core = new THREE.Mesh(sampCoreGeo, sampaguitaCoreMat);
    core.scale.set(0.88, 1.08, 0.88);
    core.position.y = 0.19;
    fl.add(core);
    glow(fl, 0, 0.26, 0, 2.7, idx % 2 === 0 ? gWht : gGold, idx % 2 === 1);

    dg.add(fl);
    floatingSampaguitas.push({ grp: fl, baseY: fy, baseRotY, ph: idx * 1.13 });
  });

  // 4 Sacred Pedestal Sampaguita Lanterns ringing the Central Mossy Sanctuary Island (grounded via raycast!)
  const sanctuaryLanternCoords: [number, number][] = [
    [33.9, -10.4],
    [37.6, -10.8],
    [35.7, -11.9],
    [35.9, -9.2],
  ];
  sanctuaryLanternCoords.forEach(([sx, sz], idx) => {
    const sy = Math.max(2.35, sampleRockSurface(sx, sz) - 0.04);
    const stand = new THREE.Group();
    stand.position.set(sx, sy, sz);
    // Point curved golden shepherd's staff outward toward the river
    stand.rotation.y = Math.atan2(sx - 35.8, sz + 10.6);

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.28, 7), ashlarShrineM);
    plinth.position.y = 0.14;
    stand.add(plinth);

    const staffCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.24, 0),
      new THREE.Vector3(0, 1.15, 0.04),
      new THREE.Vector3(0, 1.68, 0.26),
      new THREE.Vector3(0, 1.62, 0.48),
    ]);
    stand.add(new THREE.Mesh(new THREE.TubeGeometry(staffCurve, 9, 0.036, 6, false), goldM));

    const islLantern = buildSampaguitaLantern({
      scale: 0.94,
      cordLen: 0.2,
      haloScale: 3.1,
      haloMat: idx % 2 === 0 ? gWht : gGold,
      optionalGlow: true,
      swayAmp: 0.065,
      phase: idx * 1.45 + 0.5,
    });
    islLantern.position.set(0, 1.62, 0.48);
    stand.add(islLantern);
    dg.add(stand);
  });

  // Dedicated Enchanted Diwata Canyon Firefly Swarm (72 glowing orbs via InstancedMesh, Eco-aware)
  const fireflyCount = 72;
  const fireflies: CanyonFirefly[] = [];
  for (let i = 0; i < fireflyCount; i++) {
    let bx: number;
    let by: number;
    let bz: number;
    if (i < 44) {
      // Orbit gently over mossy canyon banks & shrine/bridge rim
      const u = (i / 44 + 0.03) % 1;
      const p = rCurve.getPointAt(u);
      const t = rCurve.getTangentAt(u).normalize();
      const r = new THREE.Vector3().crossVectors(worldUp, t).normalize();
      const hw = diwataChannelWidth(u) * 0.5;
      const side = i % 2 === 0 ? 1 : -1;
      const off = side * (hw + 1.1 + (i % 4) * 0.55);
      bx = p.x + r.x * off;
      bz = p.z + r.z * off;
      by = p.y + 1.45 + (i % 5) * 0.45;
    } else if (i < 58) {
      // Central Sanctuary Island cluster
      const a = ((i - 44) / 14) * Math.PI * 2;
      const rad = 1.4 + (i % 3) * 1.1;
      bx = 35.2 + Math.cos(a) * rad;
      bz = -10.5 + Math.sin(a) * rad * 0.8;
      by = 3.1 + (i % 4) * 0.42;
    } else {
      // Southern Splash Lagoon lily pad swarm
      const a = ((i - 58) / 14) * Math.PI * 2;
      const rad = 2.0 + (i % 4) * 1.2;
      bx = 40.2 + Math.cos(a) * rad;
      bz = 3.6 + Math.sin(a) * rad;
      by = 1.05 + (i % 4) * 0.35;
    }
    fireflies.push({
      bx,
      by,
      bz,
      rx: 0.45 + (i % 4) * 0.22,
      rz: 0.45 + ((i + 2) % 4) * 0.22,
      sp: 0.65 + (i % 5) * 0.16,
      ph: i * 1.17,
      isCyan: i % 3 === 0,
    });
  }

  const ffMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.095, 5, 4),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    fireflyCount
  );
  ffMesh.frustumCulled = false;
  dg.add(ffMesh);

  // Ambient turquoise-emerald river canyon glow light (kept localized inside the canyon, clear of Feast Hall)
  const dl = new THREE.PointLight(0x2df3ff, 22.0, 25, 0.85);
  dl.position.set(35.2, 7.6, -11.5);
  dg.add(dl);

  // =========================================================================
  // 7. UPGRADED COMPOSITE WOVEN-BAMBOO CIRCULAR RAFTS (×4)
  // Seats aligned identically to RidePassengersSystem (r = 0.76m, 45/135/225/315°)
  // =========================================================================
  const rafts: { m: THREE.Group; off: number; ph: number }[] = [];
  const bumperTubeM = new THREE.MeshStandardMaterial({
    color: 0x1b6d85,
    roughness: 0.42,
    metalness: 0.08,
  });
  const cushionM = new THREE.MeshStandardMaterial({
    color: 0x8f2822,
    roughness: 0.76,
  });
  const pearlOrbM = new THREE.MeshStandardMaterial({
    color: 0xdffcff,
    emissive: 0x4df5ff,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });

  const wakeWaveMat = createSplashWaveRingShader(3.0, 0.84);
  uTimes.push(wakeWaveMat.uniforms.uTime);
  const raftWakeGeo = new THREE.CylinderGeometry(1.86, 1.38, 0.42, 28, 3, true);

  for (let i = 0; i < 4; i++) {
    const rf = new THREE.Group();

    if (deps.blenderAssets?.raft) {
      const blRaft = deps.blenderAssets.raft.clone(true);
      blRaft.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      rf.add(blRaft);
    } else {
      // 1. Primary Inflatable Outer Bumper Torus (r = 1.12, tube = 0.31 -> outer radius 1.43m, matches physics 1.44m!)
      const tbR = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.31, 10, 22), bumperTubeM);
      tbR.rotation.x = Math.PI / 2;
      tbR.castShadow = true;
      rf.add(tbR);
      for (let st = 0; st < 8; st++) {
        const sa = (st / 8) * Math.PI * 2;
        const strap = new THREE.Mesh(new THREE.TorusGeometry(0.325, 0.042, 6, 12), st % 2 === 0 ? bambooM : darkRopeM);
        strap.position.set(Math.cos(sa) * 1.12, 0, Math.sin(sa) * 1.12);
        strap.rotation.y = -sa + Math.PI / 2;
        rf.add(strap);
      }
      const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.22, 16), narraM);
      deck.position.y = -0.02;
      rf.add(deck);
      const matDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.04, 16), bambooM);
      matDisk.position.y = 0.1;
      rf.add(matDisk);
      for (let s = 0; s < 4; s++) {
        const a = (s / 4) * Math.PI * 2 + Math.PI / 4;
        const seat = new THREE.Group();
        seat.position.set(Math.cos(a) * 0.78, 0.14, Math.sin(a) * 0.78);
        seat.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
        const bench = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.42), bambooM);
        seat.add(bench);
        const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.36), cushionM);
        cushion.position.y = 0.08;
        seat.add(cushion);
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.44, 0.11), bambooM);
        back.position.set(0, 0.24, -0.2);
        back.rotation.x = -0.18;
        seat.add(back);
        const backTrim = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.06, 0.13), goldM);
        backTrim.position.set(0, 0.45, -0.24);
        seat.add(backTrim);
        rf.add(seat);
      }
      for (let h = 0; h < 4; h++) {
        const ha = (h / 4) * Math.PI * 2;
        const handle = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.032, 6, 10, Math.PI), goldM);
        handle.position.set(Math.cos(ha) * 1.12, 0.28, Math.sin(ha) * 1.12);
        handle.rotation.y = -ha;
        rf.add(handle);
      }
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.46, 8), narraM);
      ped.position.y = 0.32;
      rf.add(ped);
      const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.042, 7, 16), goldM);
      wheelRim.rotation.x = Math.PI / 2;
      wheelRim.position.y = 0.54;
      rf.add(wheelRim);
      for (let sp = 0; sp < 4; sp++) {
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.62, 5), bambooPoleM);
        spoke.rotation.z = Math.PI / 2;
        spoke.rotation.y = (sp / 4) * Math.PI;
        spoke.position.y = 0.54;
        rf.add(spoke);
      }
      const centerPearl = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), pearlOrbM);
      centerPearl.position.y = 0.6;
      rf.add(centerPearl);
    }

    // Live GPU-animated 3D whitewater bow-wave & swirling wake collar hugging the raft waterline!
    const wakeMesh = new THREE.Mesh(raftWakeGeo, wakeWaveMat);
    wakeMesh.position.y = -0.02;
    wakeMesh.renderOrder = 11;
    rf.add(wakeMesh);

    glow(rf, 0, 0.18, 0, 3.0, gCyan, true);
    scene.add(rf);
    rafts.push({ m: rf, off: i * 0.25, ph: i * 1.6 });
  }

  // =========================================================================
  // 7B. DYNAMIC DUAL-LAYER GPU WATER SPLASH & BILLOWING MIST PARTICLE SYSTEM
  //     Zero-GC typed arrays, 2 custom GLSL ShaderMaterial Points draw calls:
  //     (A) Ballistic water splash droplets (waterfalls + boulder/bank/raft impacts)
  //     (B) Buoyant billowing mist plumes (waterfall plunge pools + impact spray mist)
  // =========================================================================
  const pixelRatio = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

  // Deterministic fast LCG PRNG for smooth, zero-allocation particle bursts
  let rngState = 0x517cc1b7;
  const rand01 = () => {
    rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
    return rngState / 4294967296;
  };
  const randRange = (lo: number, hi: number) => lo + (hi - lo) * rand01();

  // Precomputed emission geometry for each of the 3 tiered waterfalls
  interface WaterfallEmitter {
    baseX: number;
    baseY: number;
    baseZ: number;
    shelfX: number;
    shelfY: number;
    shelfZ: number;
    fwdX: number;
    fwdZ: number;
    rightX: number;
    rightZ: number;
    halfWidth: number;
    dropRate: number;
    mistRate: number;
    dropAccum: number;
    mistAccum: number;
  }

  const wfEmitters: WaterfallEmitter[] = wfResolvedCoords.map((rc) => {
    const power = THREE.MathUtils.clamp((rc.w * rc.totalH) / 18, 0.72, 1.65);
    return {
      baseX: rc.plungeX,
      baseY: rc.plungeY + 0.04,
      baseZ: rc.plungeZ,
      shelfX: rc.shelfX,
      shelfY: rc.shelfY,
      shelfZ: rc.shelfZ,
      fwdX: rc.fwdX,
      fwdZ: rc.fwdZ,
      rightX: rc.rightX,
      rightZ: rc.rightZ,
      halfWidth: rc.w * 0.48,
      dropRate: 78 * power,
      mistRate: 21.0 * power,
      dropAccum: rand01(),
      mistAccum: rand01(),
    };
  });

  // --- LAYER A: Ballistic Water Splash Droplets (760 pooled particles for rich arching splashes!) ---
  const MAX_DROPS = 760;
  const dropPos = new Float32Array(MAX_DROPS * 3);
  const dropSize = new Float32Array(MAX_DROPS);
  const dropAlpha = new Float32Array(MAX_DROPS);
  const dropTint = new Float32Array(MAX_DROPS);
  const dropVx = new Float32Array(MAX_DROPS);
  const dropVy = new Float32Array(MAX_DROPS);
  const dropVz = new Float32Array(MAX_DROPS);
  const dropAge = new Float32Array(MAX_DROPS);
  const dropLife = new Float32Array(MAX_DROPS);
  const dropBaseSize = new Float32Array(MAX_DROPS);
  const dropFloorY = new Float32Array(MAX_DROPS);
  let dropCursor = 0;

  for (let i = 0; i < MAX_DROPS; i++) {
    dropPos[i * 3 + 1] = -999;
    dropLife[i] = 0;
    dropAge[i] = 1;
    dropAlpha[i] = 0;
  }

  const dropGeo = new THREE.BufferGeometry();
  const dropPosAttr = new THREE.BufferAttribute(dropPos, 3);
  const dropSizeAttr = new THREE.BufferAttribute(dropSize, 1);
  const dropAlphaAttr = new THREE.BufferAttribute(dropAlpha, 1);
  const dropTintAttr = new THREE.BufferAttribute(dropTint, 1);
  dropPosAttr.setUsage(THREE.DynamicDrawUsage);
  dropSizeAttr.setUsage(THREE.DynamicDrawUsage);
  dropAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  dropTintAttr.setUsage(THREE.DynamicDrawUsage);
  dropGeo.setAttribute('position', dropPosAttr);
  dropGeo.setAttribute('aSize', dropSizeAttr);
  dropGeo.setAttribute('aAlpha', dropAlphaAttr);
  dropGeo.setAttribute('aTint', dropTintAttr);

  const dropMat = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: pixelRatio },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute float aTint;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying float vTint;
      void main() {
        vAlpha = aAlpha;
        vTint = aTint;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float dist = max(1.2, -mvPosition.z);
        gl_PointSize = clamp(aSize * uPixelRatio * (275.0 / dist), 1.5, 44.0);
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      varying float vTint;
      void main() {
        if (vAlpha <= 0.005) discard;
        vec2 uv = gl_PointCoord - 0.5;
        float r2 = dot(uv, uv);
        if (r2 > 0.25) discard;
        float r = sqrt(r2) * 2.0;
        // Crisp glistening frothy droplet core + soft spray aura + specular glint
        float core = exp(-r * r * 5.2);
        float rim = smoothstep(1.0, 0.28, r) * 0.55;
        float glint = exp(-dot(uv - vec2(-0.11, -0.11), uv - vec2(-0.11, -0.11)) * 46.0) * 0.6;
        float shape = clamp(core * 0.85 + rim + glint, 0.0, 1.0);
        vec3 foamWhite = vec3(0.95, 0.99, 1.0);
        vec3 aquaCyan = vec3(0.45, 0.93, 1.0);
        vec3 col = mix(aquaCyan, foamWhite, clamp(vTint + core * 0.45, 0.0, 1.0));
        gl_FragColor = vec4(col, shape * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const dropPoints = new THREE.Points(dropGeo, dropMat);
  dropPoints.frustumCulled = false;
  dropPoints.renderOrder = 14;
  dg.add(dropPoints);

  let dropTintDirty = true;

  const spawnDrop = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    tint: number,
    floorY: number
  ) => {
    const i = dropCursor;
    dropCursor = (dropCursor + 1) % MAX_DROPS;
    const i3 = i * 3;
    dropPos[i3] = x;
    dropPos[i3 + 1] = y;
    dropPos[i3 + 2] = z;
    dropVx[i] = vx;
    dropVy[i] = vy;
    dropVz[i] = vz;
    dropAge[i] = 0;
    dropLife[i] = life;
    dropBaseSize[i] = size;
    dropSize[i] = size;
    dropAlpha[i] = 0.9;
    dropTint[i] = tint;
    dropFloorY[i] = floorY;
    dropTintDirty = true;
  };

  // --- LAYER B: Billowing Waterfall & Impact Mist Plumes (280 pooled particles) ---
  const MAX_MIST = 280;
  const mistPos = new Float32Array(MAX_MIST * 3);
  const mistSize = new Float32Array(MAX_MIST);
  const mistAlpha = new Float32Array(MAX_MIST);
  const mistRot = new Float32Array(MAX_MIST);
  const mistVx = new Float32Array(MAX_MIST);
  const mistVy = new Float32Array(MAX_MIST);
  const mistVz = new Float32Array(MAX_MIST);
  const mistAge = new Float32Array(MAX_MIST);
  const mistLife = new Float32Array(MAX_MIST);
  const mistStartSize = new Float32Array(MAX_MIST);
  const mistEndSize = new Float32Array(MAX_MIST);
  const mistPeakAlpha = new Float32Array(MAX_MIST);
  const mistSpin = new Float32Array(MAX_MIST);
  let mistCursor = 0;

  for (let i = 0; i < MAX_MIST; i++) {
    mistPos[i * 3 + 1] = -999;
    mistLife[i] = 0;
    mistAge[i] = 1;
    mistAlpha[i] = 0;
  }

  const mistGeo = new THREE.BufferGeometry();
  const mistPosAttr = new THREE.BufferAttribute(mistPos, 3);
  const mistSizeAttr = new THREE.BufferAttribute(mistSize, 1);
  const mistAlphaAttr = new THREE.BufferAttribute(mistAlpha, 1);
  const mistRotAttr = new THREE.BufferAttribute(mistRot, 1);
  mistPosAttr.setUsage(THREE.DynamicDrawUsage);
  mistSizeAttr.setUsage(THREE.DynamicDrawUsage);
  mistAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  mistRotAttr.setUsage(THREE.DynamicDrawUsage);
  mistGeo.setAttribute('position', mistPosAttr);
  mistGeo.setAttribute('aSize', mistSizeAttr);
  mistGeo.setAttribute('aAlpha', mistAlphaAttr);
  mistGeo.setAttribute('aRot', mistRotAttr);

  const mistMat = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: pixelRatio },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute float aRot;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying float vRot;
      void main() {
        vAlpha = aAlpha;
        vRot = aRot;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float dist = max(1.5, -mvPosition.z);
        gl_PointSize = clamp(aSize * uPixelRatio * (330.0 / dist), 4.0, 148.0);
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      varying float vRot;
      void main() {
        if (vAlpha <= 0.004) discard;
        vec2 p = gl_PointCoord - 0.5;
        float c = cos(vRot);
        float s = sin(vRot);
        vec2 rp = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
        // Multi-lobed soft vapor puff with organic wispy silhouette
        float l0 = exp(-dot(rp, rp) * 11.5);
        float l1 = exp(-dot(rp - vec2(0.14, 0.07), rp - vec2(0.14, 0.07)) * 18.0) * 0.72;
        float l2 = exp(-dot(rp - vec2(-0.13, 0.09), rp - vec2(-0.13, 0.09)) * 19.0) * 0.68;
        float l3 = exp(-dot(rp - vec2(0.02, -0.14), rp - vec2(0.02, -0.14)) * 20.0) * 0.62;
        float edge = smoothstep(0.5, 0.16, length(p));
        float puff = clamp((l0 + l1 + l2 + l3) * 0.58, 0.0, 1.0) * edge;
        // Airy turquoise-tinted river vapor brighter at top crest
        vec3 shadowMist = vec3(0.74, 0.93, 0.98);
        vec3 brightMist = vec3(0.95, 0.99, 1.0);
        vec3 col = mix(shadowMist, brightMist, clamp(0.5 - p.y * 0.8 + puff * 0.3, 0.0, 1.0));
        gl_FragColor = vec4(col, puff * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  const mistPoints = new THREE.Points(mistGeo, mistMat);
  mistPoints.frustumCulled = false;
  mistPoints.renderOrder = 13;
  dg.add(mistPoints);

  const spawnMist = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    startSz: number,
    endSz: number,
    peakAlpha: number
  ) => {
    const i = mistCursor;
    mistCursor = (mistCursor + 1) % MAX_MIST;
    const i3 = i * 3;
    mistPos[i3] = x;
    mistPos[i3 + 1] = y;
    mistPos[i3 + 2] = z;
    mistVx[i] = vx;
    mistVy[i] = vy;
    mistVz[i] = vz;
    mistAge[i] = 0;
    mistLife[i] = life;
    mistStartSize[i] = startSz;
    mistEndSize[i] = endSz;
    mistSize[i] = startSz;
    mistPeakAlpha[i] = peakAlpha;
    mistAlpha[i] = 0.01;
    mistRot[i] = randRange(0, Math.PI * 2);
    mistSpin[i] = randRange(-0.55, 0.55);
  };

  // Helper to spawn waterfall splash droplets + rising mist plumes
  const emitWaterfallParticles = (dtStep: number, ecoScale: number) => {
    for (let w = 0; w < wfEmitters.length; w++) {
      const em = wfEmitters[w];

      // 1. Ballistic splash droplets at plunge base & mid-ledge rock shelf
      em.dropAccum += em.dropRate * ecoScale * dtStep;
      const dropCount = Math.min(8, Math.floor(em.dropAccum));
      em.dropAccum -= dropCount;

      for (let k = 0; k < dropCount; k++) {
        const isShelf = rand01() < 0.28;
        const lat = randRange(-em.halfWidth, em.halfWidth);
        const sx = (isShelf ? em.shelfX : em.baseX) + em.rightX * lat + randRange(-0.22, 0.22);
        const sy = (isShelf ? em.shelfY : em.baseY) + randRange(-0.08, 0.24);
        const sz = (isShelf ? em.shelfZ : em.baseZ) + em.rightZ * lat + randRange(-0.22, 0.22);

        const fwdSpd = isShelf ? randRange(1.4, 3.3) : randRange(1.3, 4.4);
        const latSpd = randRange(-1.7, 1.7);
        const vx = em.fwdX * fwdSpd + em.rightX * latSpd;
        const vz = em.fwdZ * fwdSpd + em.rightZ * latSpd;
        const vy = isShelf ? randRange(1.1, 3.1) : randRange(2.4, 5.4);
        const life = isShelf ? randRange(0.42, 0.78) : randRange(0.5, 0.95);
        const szVal = randRange(0.24, 0.52);
        spawnDrop(sx, sy, sz, vx, vy, vz, life, szVal, randRange(0.3, 0.95), em.baseY - 0.12);
      }

      // 2. Buoyant billowing mist plumes rising from plunge basin & shelf
      em.mistAccum += em.mistRate * ecoScale * dtStep;
      const mistCount = Math.min(4, Math.floor(em.mistAccum));
      em.mistAccum -= mistCount;

      for (let k = 0; k < mistCount; k++) {
        const isShelf = rand01() < 0.24;
        const lat = randRange(-em.halfWidth * 1.12, em.halfWidth * 1.12);
        const sx = (isShelf ? em.shelfX : em.baseX) + em.rightX * lat + em.fwdX * randRange(0.0, 0.75);
        const sy = (isShelf ? em.shelfY + 0.15 : em.baseY + 0.22) + randRange(-0.1, 0.35);
        const sz = (isShelf ? em.shelfZ : em.baseZ) + em.rightZ * lat + em.fwdZ * randRange(0.0, 0.75);

        const fwdDrift = randRange(0.55, 1.85);
        const latDrift = randRange(-0.85, 0.85);
        const vx = em.fwdX * fwdDrift + em.rightX * latDrift;
        const vz = em.fwdZ * fwdDrift + em.rightZ * latDrift;
        const vy = isShelf ? randRange(0.45, 1.05) : randRange(0.72, 1.55);
        const life = isShelf ? randRange(1.2, 2.0) : randRange(1.7, 2.9);
        const s0 = isShelf ? randRange(0.75, 1.25) : randRange(1.15, 1.85);
        const s1 = s0 * randRange(2.1, 2.9);
        const alpha = isShelf ? randRange(0.22, 0.34) : randRange(0.28, 0.44);
        spawnMist(sx, sy, sz, vx, vy, vz, life, s0, s1, alpha);
      }
    }
  };

  // Helper to spawn dramatic splash droplets + mist puffs when rafts strike boulders/banks/rafts
  const emitImpactBurst = (ev: DiwataSplashEvent, ecoScale: number) => {
    const inten = THREE.MathUtils.clamp(ev.intensity, 0.35, 1.6);
    const baseDrops =
      ev.kind === 'boulder' ? 24 : ev.kind === 'raft' ? 18 : ev.kind === 'bank' ? 15 : 4;
    const dropN = Math.max(2, Math.round(baseDrops * (0.65 + inten * 0.45) * ecoScale));

    // Build an orthonormal tangent pair perpendicular to the impact normal (for realistic fan spray)
    let tx = -ev.nz;
    let tz = ev.nx;
    const tLen = Math.hypot(tx, tz);
    if (tLen > 1e-4) {
      tx /= tLen;
      tz /= tLen;
    } else {
      tx = 1;
      tz = 0;
    }

    const evLocalX = ev.x - DIWATA_SHIFT_X;
    const evLocalZ = ev.z - DIWATA_SHIFT_Z;

    for (let k = 0; k < dropN; k++) {
      const fan = randRange(-1.0, 1.0);
      const fwd = ev.kind === 'wake' ? randRange(0.6, 1.8) : randRange(1.4, 4.4) * inten;
      const side = fan * (ev.kind === 'wake' ? randRange(0.5, 1.5) : randRange(1.2, 3.6) * inten);
      const vy =
        ev.kind === 'boulder'
          ? randRange(2.6, 5.8) * inten
          : ev.kind === 'wake'
            ? randRange(1.1, 2.5) * inten
            : randRange(2.0, 4.6) * inten;

      const sx = evLocalX + tx * randRange(-0.28, 0.28) + ev.nx * randRange(-0.1, 0.18);
      const sy = ev.y + randRange(-0.04, 0.22);
      const sz = evLocalZ + tz * randRange(-0.28, 0.28) + ev.nz * randRange(-0.1, 0.18);

      const vx = ev.nx * fwd + tx * side;
      const vz = ev.nz * fwd + tz * side;
      const life = ev.kind === 'wake' ? randRange(0.3, 0.55) : randRange(0.48, 0.92);
      const szVal = ev.kind === 'boulder' ? randRange(0.3, 0.62) : randRange(0.24, 0.48);
      spawnDrop(sx, sy, sz, vx, vy, vz, life, szVal, randRange(0.5, 1.0), ev.y - 0.18);
    }

    if (ev.kind !== 'wake') {
      const baseMist = ev.kind === 'boulder' ? 5 : 3;
      const mistN = Math.max(1, Math.round(baseMist * ecoScale));
      for (let k = 0; k < mistN; k++) {
        const spread = randRange(-0.65, 0.65);
        const sx = evLocalX + tx * spread + ev.nx * randRange(0.0, 0.35);
        const sy = ev.y + randRange(0.08, 0.35);
        const sz = evLocalZ + tz * spread + ev.nz * randRange(0.0, 0.35);
        const vx = ev.nx * randRange(0.55, 1.65) * inten + tx * randRange(-0.9, 0.9);
        const vz = ev.nz * randRange(0.55, 1.65) * inten + tz * randRange(-0.9, 0.9);
        const vy = randRange(0.65, 1.45) * inten;
        const s0 = ev.kind === 'boulder' ? randRange(0.85, 1.35) : randRange(0.65, 1.05);
        const s1 = s0 * randRange(2.0, 2.7);
        const alpha = ev.kind === 'boulder' ? randRange(0.28, 0.42) : randRange(0.2, 0.32);
        spawnMist(sx, sy, sz, vx, vy, vz, randRange(0.95, 1.65), s0, s1, alpha);
      }
    }
  };

  // Integrate both GPU particle layers (zero allocations)
  const stepParticles = (t: number, dtStep: number) => {
    const grav = -11.4;
    const dropDrag = Math.exp(-0.95 * dtStep);

    for (let i = 0; i < MAX_DROPS; i++) {
      const life = dropLife[i];
      if (life <= 0) continue;
      const age = dropAge[i] + dtStep;
      if (age >= life) {
        dropLife[i] = 0;
        dropAlpha[i] = 0;
        dropPos[i * 3 + 1] = -999;
        continue;
      }
      dropAge[i] = age;
      const i3 = i * 3;
      dropVy[i] += grav * dtStep;
      dropVx[i] *= dropDrag;
      dropVz[i] *= dropDrag;

      const nx = dropPos[i3] + dropVx[i] * dtStep;
      const ny = dropPos[i3 + 1] + dropVy[i] * dtStep;
      const nz = dropPos[i3 + 2] + dropVz[i] * dtStep;

      if (ny < dropFloorY[i] && dropVy[i] < 0) {
        dropLife[i] = 0;
        dropAlpha[i] = 0;
        dropPos[i3 + 1] = -999;
        continue;
      }

      dropPos[i3] = nx;
      dropPos[i3 + 1] = ny;
      dropPos[i3 + 2] = nz;

      const p = age / life;
      const fadeIn = p < 0.12 ? p / 0.12 : 1.0;
      const fadeOut = p > 0.65 ? (1.0 - p) / 0.35 : 1.0;
      dropAlpha[i] = fadeIn * fadeOut * 0.92;
      dropSize[i] = dropBaseSize[i] * (0.85 + p * 0.45);
    }

    const mistDrag = Math.exp(-1.15 * dtStep);
    const breezeX = Math.sin(t * 0.45) * 0.32;
    const breezeZ = Math.cos(t * 0.38) * 0.28;

    for (let i = 0; i < MAX_MIST; i++) {
      const life = mistLife[i];
      if (life <= 0) continue;
      const age = mistAge[i] + dtStep;
      if (age >= life) {
        mistLife[i] = 0;
        mistAlpha[i] = 0;
        mistPos[i * 3 + 1] = -999;
        continue;
      }
      mistAge[i] = age;
      const i3 = i * 3;
      mistVx[i] = mistVx[i] * mistDrag + breezeX * dtStep;
      mistVz[i] = mistVz[i] * mistDrag + breezeZ * dtStep;
      mistVy[i] = mistVy[i] * mistDrag + 0.18 * dtStep;

      mistPos[i3] += mistVx[i] * dtStep;
      mistPos[i3 + 1] += mistVy[i] * dtStep;
      mistPos[i3 + 2] += mistVz[i] * dtStep;
      mistRot[i] += mistSpin[i] * dtStep;

      const p = age / life;
      const easeOut = 1.0 - (1.0 - p) * (1.0 - p);
      mistSize[i] = mistStartSize[i] + (mistEndSize[i] - mistStartSize[i]) * easeOut;

      const fadeIn = p < 0.18 ? p / 0.18 : 1.0;
      const fadeOut = p > 0.42 ? Math.pow(1.0 - (p - 0.42) / 0.58, 1.35) : 1.0;
      mistAlpha[i] = mistPeakAlpha[i] * fadeIn * fadeOut;
    }

    dropPosAttr.needsUpdate = true;
    dropSizeAttr.needsUpdate = true;
    dropAlphaAttr.needsUpdate = true;
    if (dropTintDirty) {
      dropTintAttr.needsUpdate = true;
      dropTintDirty = false;
    }
    mistPosAttr.needsUpdate = true;
    mistSizeAttr.needsUpdate = true;
    mistAlphaAttr.needsUpdate = true;
    mistRotAttr.needsUpdate = true;
  };

  scene.add(dg);

  // =========================================================================
  // 8. RUNTIME ANIMATION & ECO-MODE SCALING
  // =========================================================================
  let isEco = false;
  let diwataTick = 0;

  const update = (
    t: number,
    dt: number,
    splashes?: readonly DiwataSplashEvent[],
    splashCount = 0
  ) => {
    diwataTick++;
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
    const ecoScale = isEco ? 0.48 : 1.0;

    // 0. Dynamic waterfall splash droplets & billowing mist + continuous raft bow spray + boulder impact bursts
    emitWaterfallParticles(safeDt, ecoScale);
    // Continuous lively whitewater bow-spray droplets kicking off every moving raft!
    if ((diwataTick & 1) === 0) {
      for (let ri = 0; ri < rafts.length; ri++) {
        const rm = rafts[ri].m;
        const lx = rm.position.x - DIWATA_SHIFT_X;
        const lz = rm.position.z - DIWATA_SHIFT_Z;
        const ly = rm.position.y;
        const sprayN = isEco ? 1 : 2;
        for (let sk = 0; sk < sprayN; sk++) {
          const ang = randRange(0, Math.PI * 2);
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          spawnDrop(
            lx + ca * 1.44,
            ly + 0.08,
            lz + sa * 1.44,
            ca * randRange(0.9, 2.2),
            randRange(1.4, 3.1),
            sa * randRange(0.9, 2.2),
            randRange(0.32, 0.58),
            randRange(0.24, 0.46),
            randRange(0.55, 1.0),
            ly - 0.14
          );
        }
      }
    }
    if (splashes && splashCount > 0) {
      const count = Math.min(splashCount, splashes.length);
      for (let i = 0; i < count; i++) {
        emitImpactBurst(splashes[i], ecoScale);
      }
    }
    stepParticles(t, safeDt);

    // Stagger gentle ambient canyon/flora animations cleanly across even/odd 30Hz frames (zero visual difference)
    if (diwataTick <= 2 || (diwataTick & 1) === 0) {
      // 1. Expand & shimmer whitewater splash foam collars around boulders & waterfall bases
      for (let i = 0; i < foamPulses.length; i++) {
        const fp = foamPulses[i];
        const cyc = (t * fp.speed * 0.38 + fp.ph) % 1;
        const sc = fp.baseScale * (0.82 + cyc * 0.44);
        fp.mesh.scale.set(sc, sc, 1);
        fp.mat.opacity = Math.sin(cyc * Math.PI) * 0.62;
      }

      // 2. Gentle buoyant bob & ripple rock on giant floating lily pads
      for (let i = 0; i < floatingLilies.length; i++) {
        const fl = floatingLilies[i];
        fl.grp.position.y = fl.baseY + Math.sin(t * 1.65 + fl.ph) * 0.028;
        fl.grp.rotation.z = Math.sin(t * 1.2 + fl.ph) * 0.035;
        fl.grp.rotation.x = Math.cos(t * 1.05 + fl.ph * 1.3) * 0.03;
      }

      // 3. Subtle mystical crystal grotto pulse + enchanted Sampaguita lantern breeze sway & lagoon bob
      for (let i = 0; i < crystalMeshes.length; i++) {
        const cm = crystalMeshes[i];
        (cm.material as THREE.MeshStandardMaterial).emissiveIntensity =
          1.55 + Math.sin(t * 2.1 + i * 0.7) * 0.45;
      }

      sampaguitaPetalMat.emissiveIntensity = 1.4 + Math.sin(t * 1.45) * 0.18;
      sampaguitaCoreMat.emissiveIntensity = 2.15 + Math.sin(t * 1.9 + 0.8) * 0.32;

      for (let i = 0; i < swayingSampaguitas.length; i++) {
        const sl = swayingSampaguitas[i];
        sl.pivot.rotation.z = Math.sin(t * 1.35 + sl.ph) * sl.amp;
        sl.pivot.rotation.x = Math.cos(t * 1.05 + sl.ph * 1.2) * sl.amp * 0.65;
      }
      for (let i = 0; i < floatingSampaguitas.length; i++) {
        const fl = floatingSampaguitas[i];
        fl.grp.position.y = fl.baseY + Math.sin(t * 1.5 + fl.ph) * 0.026;
        fl.grp.rotation.y = fl.baseRotY + t * 0.14;
        fl.grp.rotation.z = Math.sin(t * 1.15 + fl.ph) * 0.045;
        fl.grp.rotation.x = Math.cos(t * 0.98 + fl.ph * 1.3) * 0.038;
      }
    }

    // 4. Drifting enchanted Diwata canyon firefly swarm (30Hz on odd frames, skipped when hidden in Eco mode)
    if (!isEco && (diwataTick <= 2 || (diwataTick & 1) === 1)) {
      for (let i = 0; i < fireflies.length; i++) {
        const ff = fireflies[i];
        const ang = t * ff.sp + ff.ph;
        const x = ff.bx + Math.cos(ang) * ff.rx;
        const z = ff.bz + Math.sin(ang * 0.85) * ff.rz;
        const y = ff.by + Math.sin(t * (ff.sp * 1.6) + ff.ph) * 0.34;
        const blink = 0.38 + 0.62 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.4 + ff.ph * 1.9), 2);
        _dummy.position.set(x, y, z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(0.55 + blink * 0.85);
        _dummy.updateMatrix();
        ffMesh.setMatrixAt(i, _dummy.matrix);
        if (ff.isCyan) {
          _col.setRGB(0.45 * blink, 0.96 * blink, 1.0 * blink);
        } else {
          _col.setRGB(0.85 * blink, 1.0 * blink, 0.45 * blink);
        }
        ffMesh.setColorAt(i, _col);
      }
      ffMesh.instanceMatrix.needsUpdate = true;
      if (ffMesh.instanceColor) ffMesh.instanceColor.needsUpdate = true;
    }
  };

  const setEco = (eco: boolean) => {
    isEco = eco;
    ffMesh.visible = !eco;
  };

  const markDynamic = () => {
    rafts.forEach((r) => markLocalBatchRoot(r.m));
    sprays.forEach((s) => markDynamicSubtree(s.sp));
    foamPulses.forEach((f) => markDynamicSubtree(f.mesh));
    floatingLilies.forEach((fl) => markLocalBatchRoot(fl.grp));
    swayingSampaguitas.forEach((sl) => markLocalBatchRoot(sl.pivot));
    floatingSampaguitas.forEach((fl) => markLocalBatchRoot(fl.grp));
    crystalMeshes.forEach((cm) => markDynamicSubtree(cm));
    markDynamicSubtree(ffMesh);
    markDynamicSubtree(dropPoints);
    markDynamicSubtree(mistPoints);
  };

  // Pre-warm ~2.0 seconds of waterfall splashes & mist so waterfalls are alive on Frame 0
  for (let pre = 0; pre < 40; pre++) {
    emitWaterfallParticles(0.05, 1.0);
    stepParticles(pre * 0.05, 0.05);
  }
  update(0, 0.016);

  return { curve: getDiwataRiverCurve(), rafts, sprays, update, setEco, markDynamic };
}
