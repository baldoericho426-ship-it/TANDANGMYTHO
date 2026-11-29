import * as THREE from 'three';
import { buildRibbon, createWaterfallShader, createWaterShader, createTextures } from './texturesAndShaders';
import { markDynamicSubtree } from './SceneOptimizer';

/**
 * Shared single source of truth for the Agos ng Diwata river rapids spline.
 * Kept aligned with the NE Boarding Dock at (23.2, 0, -10.0) while shifting
 * the west bend slightly east (+1.4m) so the dock platform kisses the west bank cleanly.
 */
export const DIWATA_RIVER_POINTS: [number, number, number][] = [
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

/** Channel width function shared identically between water ribbon, stone canyon banks & physics. */
export function diwataChannelWidth(u: number): number {
  return 4.7 + Math.sin(u * Math.PI * 6) * 0.8;
}

/** Coordinates of the 3 tiered waterfalls for physics surge zones & visual cascades. */
export const DIWATA_WATERFALLS: [number, number][] = [
  [34.6, -19.8],
  [46.4, -8.4],
  [42.4, 1.3],
];

/** Outer canyon massif cliff colliders (strictly clear of the navigable river channel). */
export const DIWATA_CLIFF_COLLIDERS: [number, number, number, number][] = [
  [34.5, 5.8, -24.5, 5.8],
  [43.2, 5.2, -21.8, 5.2],
  [25.6, 4.4, -21.5, 4.4],
  [51.4, 4.6, -13.2, 5.2],
  [51.4, 3.8, -5.0, 4.8],
];

interface CorridorSample {
  x: number;
  y: number;
  z: number;
  halfW: number;
}

let cachedCurve: THREE.CatmullRomCurve3 | null = null;
let cachedCorridor: CorridorSample[] | null = null;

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

function getCorridorSamples(): CorridorSample[] {
  if (!cachedCorridor) {
    const curve = getDiwataRiverCurve();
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
 * Fast 2D clearance probe against the Agos ng Diwata river channel & southern splash lagoon.
 * Used by groundY(x, z) to carve the river valley below the riverbed so ZERO terrain pokes through,
 * and by foliage placement to guarantee zero trees/bushes/flowers inside the navigable corridor.
 */
export function sampleDiwataCorridor(
  x: number,
  z: number
): { dist: number; riverY: number; halfW: number; inLagoon: boolean } {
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

  // Southern splash lagoon basin centered at (40.2, 3.6), radius 6.4m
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
      const offset = side * (hw + rad * 0.45 + 0.18);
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
  receiveShadow = true
): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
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
  const { scene, tex, groundY, glow, regBump, addDetail, uTimes, gCyan, gGold, gPurp, gEmer, gWht } = deps;
  const dg = new THREE.Group();
  const rCurve = getDiwataRiverCurve();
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
    color: 0x265c36,
    roughness: 0.9,
    flatShading: true,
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
  const lanternGlowM = new THREE.MeshStandardMaterial({
    color: 0xfff3cc,
    emissive: 0xffa834,
    emissiveIntensity: 2.1,
    roughness: 0.35,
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

  // =========================================================================
  // 1. CONTINUOUS SCULPTED MOSSY STONE CANYON BANKS & RECESSED RIVERBED
  // =========================================================================
  const bankSteps = 96;
  const bedPos: number[] = [];
  const bedUv: number[] = [];
  const bedIdx: number[] = [];

  const outerBankPos: number[] = [];
  const outerBankUv: number[] = [];
  const outerBankIdx: number[] = [];

  const innerBankPos: number[] = [];
  const innerBankUv: number[] = [];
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
    const wBed = fr.halfW + 0.65;
    const bedCols = [-wBed, -wBed * 0.45, wBed * 0.45, wBed];
    const bedDrop = [-0.28, -0.56, -0.56, -0.28];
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

  // Build continuous sculpted mossy stone canyon banks on OUTER (-r) and INNER (+r) flanks
  // 5 profile rings per bank: outer toe -> mid terrace -> mossy rim peak -> wet curb -> submerged ledge
  const profPts = 5;
  for (let i = 0; i <= bankSteps; i++) {
    const fr = frames[i];
    const u = i / bankSteps;
    const vf = u * 22;
    const undul = Math.sin(u * Math.PI * 16) * 0.28 + Math.cos(u * Math.PI * 10) * 0.22;

    // --- OUTER BANK (-r): lowered gracefully at Boarding Dock (u ~ 0.16..0.27) & Splash Lagoon (u ~ 0.50..0.64) ---
    const dockBlend =
      THREE.MathUtils.smoothstep(u, 0.14, 0.19) * (1 - THREE.MathUtils.smoothstep(u, 0.24, 0.29));
    const lagoonBlend =
      THREE.MathUtils.smoothstep(u, 0.48, 0.54) * (1 - THREE.MathUtils.smoothstep(u, 0.60, 0.66));
    const cliffBoost =
      (u > 0.68 || u < 0.14 ? 1.15 : 0.25) +
      Math.max(0, Math.sin((u - 0.72) * Math.PI * 2)) * 0.65;

    const outHBase = Math.max(0.32, (1.28 + cliffBoost + undul) * (1 - dockBlend * 0.78) * (1 - lagoonBlend * 0.85));
    const outCurbH = Math.max(0.18, 0.52 * (1 - dockBlend * 0.55) * (1 - lagoonBlend * 0.88));
    const outSpread = 2.95 + cliffBoost * 0.85;

    // Profile runs from outer toe (-halfW - outSpread) INWARD toward water edge (-halfW - 0.12)
    // Increasing j moves in +r direction => outward/upward normal winding (a, b, d, b, c, d)!
    const outOffsets = [
      -(fr.halfW + outSpread),
      -(fr.halfW + outSpread * 0.56),
      -(fr.halfW + 1.05),
      -(fr.halfW + 0.38),
      -(fr.halfW + 0.08),
    ];
    const outHeights = [
      -999, // ground-snapped toe below
      fr.p.y + outHBase * 0.72,
      fr.p.y + outHBase,
      fr.p.y + outCurbH,
      fr.p.y - 0.52,
    ];
    for (let j = 0; j < profPts; j++) {
      const ox = fr.p.x + fr.r.x * outOffsets[j];
      const oz = fr.p.z + fr.r.z * outOffsets[j];
      const oy = j === 0 ? Math.min(fr.p.y - 0.35, groundY(ox, oz) - 0.35) : outHeights[j];
      outerBankPos.push(ox, oy, oz);
      outerBankUv.push(j / (profPts - 1), vf);
    }

    // --- INNER ISLAND BANK (+r): runs from water edge (+halfW + 0.08) OUTWARD onto central sanctuary island ---
    // Increasing j moves in +r direction => outward/upward normal winding (a, b, d, b, c, d)!
    const inH = 1.05 + Math.sin(u * Math.PI * 12 + 1.2) * 0.32;
    const inOffsets = [
      fr.halfW + 0.08,
      fr.halfW + 0.42,
      fr.halfW + 1.15,
      fr.halfW + 2.15,
      fr.halfW + 3.15,
    ];
    const inHeights = [
      fr.p.y - 0.52,
      fr.p.y + 0.56,
      fr.p.y + inH,
      fr.p.y + inH * 0.85,
      -999, // ground-snapped inside central island
    ];
    for (let j = 0; j < profPts; j++) {
      const ix = fr.p.x + fr.r.x * inOffsets[j];
      const iz = fr.p.z + fr.r.z * inOffsets[j];
      const iy = j === profPts - 1 ? Math.max(groundY(ix, iz) - 0.25, fr.p.y - 0.2) : inHeights[j];
      innerBankPos.push(ix, iy, iz);
      innerBankUv.push(j / (profPts - 1), vf);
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
  dg.add(buildIndexedMesh(outerBankPos, outerBankUv, outerBankIdx, mossyRockM, true, true));
  dg.add(buildIndexedMesh(innerBankPos, innerBankUv, innerBankIdx, mossyRockM, true, true));

  // Central Mossy Rock Sanctuary Island Mound sculpted strictly inside the inner river loop!
  const islandMound = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.75, 2.1, 14), mossyRockM);
  islandMound.scale.set(1.18, 1, 0.72);
  islandMound.position.set(35.8, 1.55, -10.6);
  islandMound.receiveShadow = true;
  dg.add(islandMound);
  const islandMossCap = new THREE.Mesh(new THREE.DodecahedronGeometry(2.05, 1), mossCapM);
  islandMossCap.scale.set(1.2, 0.26, 0.74);
  islandMossCap.position.set(35.8, 2.62, -10.6);
  dg.add(islandMossCap);

  // Flowing Rapids Water Ribbon + Lower Splash Lagoon Basin
  const rvM = createWaterShader(true);
  uTimes.push(rvM.uniforms.uTime);
  dg.add(new THREE.Mesh(buildRibbon(rCurve, 96, diwataChannelWidth), rvM));

  // Dark stone basin beneath the lower splash lagoon + sculpted lagoon stone rim
  const lagoonBed = new THREE.Mesh(new THREE.CircleGeometry(6.9, 28), wetStoneM);
  lagoonBed.rotation.x = -Math.PI / 2;
  lagoonBed.position.set(40.2, -0.18, 3.6);
  dg.add(lagoonBed);
  const lp = new THREE.Mesh(new THREE.CircleGeometry(6.4, 28), rvM);
  lp.rotation.x = -Math.PI / 2;
  lp.position.set(40.2, 0.22, 3.6);
  dg.add(lp);

  // =========================================================================
  // 2. OUTER SCULPTED MOSSY CANYON CLIFF MASSIFS (Strictly clear of river!)
  // =========================================================================
  const cliffMassifs: [number, number, number, number, number, number, number][] = [
    [34.5, 5.2, -24.5, 8.2, 6.8, 4.6, 0.2],
    [43.2, 4.8, -21.8, 6.8, 6.0, 4.5, 1.1],
    [25.6, 3.9, -21.5, 5.2, 4.8, 4.2, 2.3],
    [51.4, 4.2, -13.2, 5.8, 5.8, 5.4, 3.4],
    [51.4, 3.4, -5.0, 5.2, 5.0, 4.8, 4.5],
  ];
  cliffMassifs.forEach(([x, y, z, sx, sy, sz, rot]) => {
    const cliff = new THREE.Group();
    cliff.position.set(x, y, z);
    cliff.rotation.y = rot;
    // Lower stratified canyon stone base
    const base = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 1), mossyRockM);
    base.scale.set(sx, sy, sz);
    base.castShadow = true;
    base.receiveShadow = true;
    cliff.add(base);
    // Stepped upper crag ledge
    const ledge = new THREE.Mesh(new THREE.DodecahedronGeometry(0.82, 1), wetStoneM);
    ledge.scale.set(sx * 0.72, sy * 0.48, sz * 0.72);
    ledge.position.set(0.3, sy * 0.45, -0.25);
    ledge.rotation.y = 0.7;
    cliff.add(ledge);
    // Lush emerald moss cap crowning the cliff top
    const cap = new THREE.Mesh(new THREE.IcosahedronGeometry(0.92, 1), mossCapM);
    cap.scale.set(sx * 0.76, sy * 0.24, sz * 0.76);
    cap.position.set(0, sy * 0.78, 0);
    cliff.add(cap);
    dg.add(cliff);
  });

  // =========================================================================
  // 3. PACK 1 — GLOWING DIWATA SHRINE ARCH & 3 CRYSTAL CAVE GROTTOES
  // =========================================================================
  // 3A. Grand Sculpted Diwata Sanctuary Shrine Arch spanning over upper rapids (u = 0.90)
  const archU = 0.9;
  const archP = rCurve.getPointAt(archU);
  const archT = rCurve.getTangentAt(archU).normalize();
  const archR = new THREE.Vector3().crossVectors(worldUp, archT).normalize();
  const archHalfW = diwataChannelWidth(archU) * 0.5;
  const pierOffset = archHalfW + 1.32; // Firmly planted on both mossy stone canyon banks!
  const clearSpanH = 4.35; // > 2.9m above seated riders & Ride POV camera!

  const shrineArch = new THREE.Group();
  shrineArch.position.set(archP.x, archP.y, archP.z);
  const archBasis = new THREE.Matrix4().makeBasis(archR, worldUp, archT);
  shrineArch.quaternion.setFromRotationMatrix(archBasis);

  for (const s of [-1, 1]) {
    const px = s * pierOffset;
    // Stepped mossy ashlar pedestal & carved shrine pillar
    const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.85, 1.42), mossyRockM);
    basePlinth.position.set(px, 0.35, 0);
    basePlinth.castShadow = true;
    shrineArch.add(basePlinth);

    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, clearSpanH, 8), ashlarShrineM);
    pillar.position.set(px, clearSpanH * 0.5 + 0.55, 0);
    pillar.castShadow = true;
    shrineArch.add(pillar);

    // Hammered-gold temple collars & stepped capital
    for (const cy of [1.45, clearSpanH + 0.35]) {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.22, 8), goldM);
      collar.position.set(px, cy, 0);
      shrineArch.add(collar);
    }
    const capital = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.38, 1.25), ashlarShrineM);
    capital.position.set(px, clearSpanH + 0.66, 0);
    shrineArch.add(capital);

    // Finial lotus flame spire atop each pier
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.15, 6), goldM);
    finial.position.set(px, clearSpanH + 1.42, 0);
    shrineArch.add(finial);

    // Hanging glowing shrine lantern suspended cleanly inside the pier edge (clear of raft!)
    const lx = s * (pierOffset - 0.88);
    const lCord = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 5), goldM);
    lCord.position.set(lx, clearSpanH + 0.12, 0);
    shrineArch.add(lCord);
    const lGlobe = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 1), lanternGlowM);
    lGlobe.scale.set(0.85, 1.25, 0.85);
    lGlobe.position.set(lx, clearSpanH - 0.35, 0);
    shrineArch.add(lGlobe);
    glow(shrineArch, lx, clearSpanH - 0.35, 0, 4.2, gGold, true);

    // Draping bioluminescent sampaguita vine curving gently along the outer pier shoulder
    const vineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * (pierOffset - 0.25), clearSpanH + 0.75, 0.38),
      new THREE.Vector3(s * (pierOffset - 0.52), clearSpanH - 0.15, 0.42),
      new THREE.Vector3(s * (pierOffset - 0.32), clearSpanH - 1.25, 0.36),
    ]);
    shrineArch.add(new THREE.Mesh(new THREE.TubeGeometry(vineCurve, 10, 0.065, 5, false), emeraldVineM));
    for (const vt of [0.35, 0.7, 1.0]) {
      const vp = vineCurve.getPoint(vt);
      const bud = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), ptM);
      bud.position.copy(vp);
      shrineArch.add(bud);
    }
  }

  // Sweeping arched shrine stone + gold double lintel spanning above the rapids
  const spanW = pierOffset * 2;
  const mainBeamCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-pierOffset, clearSpanH + 0.65, 0),
    new THREE.Vector3(-pierOffset * 0.48, clearSpanH + 1.38, 0),
    new THREE.Vector3(0, clearSpanH + 1.68, 0),
    new THREE.Vector3(pierOffset * 0.48, clearSpanH + 1.38, 0),
    new THREE.Vector3(pierOffset, clearSpanH + 0.65, 0),
  ]);
  const mainArchSpan = new THREE.Mesh(new THREE.TubeGeometry(mainBeamCurve, 22, 0.34, 8, false), ashlarShrineM);
  mainArchSpan.castShadow = true;
  shrineArch.add(mainArchSpan);

  const goldCrestCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-pierOffset * 0.92, clearSpanH + 0.92, 0),
    new THREE.Vector3(0, clearSpanH + 2.08, 0),
    new THREE.Vector3(pierOffset * 0.92, clearSpanH + 0.92, 0),
  ]);
  shrineArch.add(new THREE.Mesh(new THREE.TubeGeometry(goldCrestCurve, 18, 0.13, 6, false), goldM));

  // Glowing Crescent Moon & Luminous Diwata Pearl Medallion crowning the arch apex
  const moonCrescent = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.11, 7, 18, Math.PI * 1.35), goldM);
  moonCrescent.position.set(0, clearSpanH + 2.55, 0);
  moonCrescent.rotation.z = Math.PI * 0.82;
  shrineArch.add(moonCrescent);
  const shrinePearl = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 8), ptM);
  shrinePearl.position.set(0, clearSpanH + 2.58, 0);
  shrineArch.add(shrinePearl);
  glow(shrineArch, 0, clearSpanH + 2.58, 0, 6.2, gCyan, true);
  dg.add(shrineArch);

  // 3B. 3 Sculpted Crystal Cave Grottoes nestled into the outer canyon cliffs (Amethyst, Jade, Sun-Gold)
  const grottoSpecs: [number, number, number, number, number, number, THREE.SpriteMaterial][] = [
    [40.8, 3.3, -19.2, -0.35, 0xc66bff, 0x7b2cbf, gPurp], // Amethyst Crystal Grotto
    [46.8, 2.35, -11.8, -1.24, 0x3df09a, 0x109958, gEmer], // Jade Emerald Grotto
    [46.8, 1.85, -4.5, -1.48, 0xffd275, 0xd48414, gGold], // Sun-Gold Grotto
  ];
  const crystalMeshes: THREE.Mesh[] = [];
  grottoSpecs.forEach(([x, y, z, ry, colHex, emHex, gm], gi) => {
    const cv = new THREE.Group();
    cv.position.set(x, y, z);
    cv.rotation.y = ry;

    // Multi-layered rugged mossy stone grotto portal
    const outerArch = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.68, 7, 14, Math.PI), mossyRockM);
    outerArch.castShadow = true;
    cv.add(outerArch);
    const innerArch = new THREE.Mesh(new THREE.TorusGeometry(1.82, 0.36, 6, 12, Math.PI), wetStoneM);
    innerArch.position.z = 0.25;
    cv.add(innerArch);

    // Dark recessed cave chamber + luminous aura backplane
    const chamber = new THREE.Mesh(
      new THREE.CylinderGeometry(1.78, 1.85, 2.4, 12, 1, false, 0, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x0b1014, roughness: 0.95, side: THREE.BackSide })
    );
    chamber.rotation.z = Math.PI / 2;
    chamber.rotation.y = Math.PI / 2;
    chamber.position.set(0, 0.02, -0.95);
    cv.add(chamber);

    const backGlow = new THREE.Mesh(
      new THREE.CircleGeometry(1.62, 14, 0, Math.PI),
      new THREE.MeshBasicMaterial({ color: colHex })
    );
    backGlow.position.set(0, 0.02, -0.65);
    cv.add(backGlow);

    // 7 Protruding Faceted Glowing Crystal Spires erupting from the grotto floor & walls
    const crystM = new THREE.MeshStandardMaterial({
      color: colHex,
      emissive: emHex,
      emissiveIntensity: 1.85,
      roughness: 0.18,
      metalness: 0.25,
    });
    const spireOffsets: [number, number, number, number, number, number][] = [
      [-1.18, 0.55, 0.32, 0.22, 1.25, 0.28],
      [-0.78, 0.42, 0.45, 0.16, 0.92, 0.12],
      [1.15, 0.58, 0.28, 0.24, 1.32, -0.26],
      [0.72, 0.38, 0.48, 0.15, 0.85, -0.14],
      [0.0, 0.32, 0.24, 0.2, 1.05, 0.04],
      [-1.45, 1.35, 0.36, 0.15, 0.88, 0.65],
      [1.42, 1.38, 0.34, 0.15, 0.92, -0.62],
    ];
    spireOffsets.forEach(([cx, cy, cz, cr, ch, rz]) => {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(cr, ch, 5), crystM);
      spire.position.set(cx, cy, cz);
      spire.rotation.set(0.18, gi * 0.8, rz);
      cv.add(spire);
      crystalMeshes.push(spire);
    });

    // Hanging stone stalactites along the top cave ceiling
    for (const sx of [-0.72, -0.18, 0.38, 0.82]) {
      const stal = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.62, 5), wetStoneM);
      stal.position.set(sx, 1.62, 0.12);
      stal.rotation.x = Math.PI;
      cv.add(stal);
    }

    glow(cv, 0, 0.95, 0.55, 7.6, gm);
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

  // Stone bridge abutments seated solidly on both mossy canyon banks
  for (const s of [-1, 1]) {
    const abut = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.35, 2.35), mossyRockM);
    abut.position.set(s * (brSpanHalf + 0.35), 0.72, 0);
    abut.castShadow = true;
    footbridge.add(abut);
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

  // 4 Warm Woven-Rattan Bridge Lanterns mounted on curved bamboo crook posts
  for (const sx of [-0.62, 0.62]) {
    for (const sz of [-0.82, 0.82]) {
      const lx = sx * brSpanHalf;
      const ly = bridgeDeckY(sx);
      const lPost = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.85, 6), bambooPoleM);
      lPost.position.set(lx, ly + 0.92, sz);
      footbridge.add(lPost);
      const lArm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.55, 5), bambooPoleM);
      lArm.rotation.x = Math.PI / 2;
      lArm.position.set(lx, ly + 1.82, sz + Math.sign(sz) * 0.22);
      footbridge.add(lArm);
      const lShell = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.36, 7), lanternGlowM);
      lShell.position.set(lx, ly + 1.56, sz + Math.sign(sz) * 0.44);
      footbridge.add(lShell);
      const lCap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.14, 7), bambooM);
      lCap.position.set(lx, ly + 1.78, sz + Math.sign(sz) * 0.44);
      footbridge.add(lCap);
      glow(footbridge, lx, ly + 1.56, sz + Math.sign(sz) * 0.44, 3.2, gGold, true);
    }
  }
  dg.add(footbridge);

  // Canyon Rim Curved Bamboo Lantern Posts lining the rapids course (10 warm woven lanterns)
  const rimLanternSpecs: { u: number; side: number; extraOut: number }[] = [
    { u: 0.06, side: -1, extraOut: 1.15 },
    { u: 0.14, side: -1, extraOut: 1.05 },
    { u: 0.28, side: -1, extraOut: 1.15 },
    { u: 0.46, side: -1, extraOut: 1.1 },
    { u: 0.66, side: -1, extraOut: 1.2 },
    { u: 0.8, side: -1, extraOut: 1.15 },
    { u: 0.12, side: 1, extraOut: 1.05 },
    { u: 0.48, side: 1, extraOut: 1.05 },
    { u: 0.72, side: 1, extraOut: 1.05 },
    { u: 0.96, side: 1, extraOut: 1.05 },
  ];
  const lanternGroup = new THREE.Group();
  rimLanternSpecs.forEach(({ u, side, extraOut }) => {
    const p = rCurve.getPointAt(u);
    const t = rCurve.getTangentAt(u).normalize();
    const r = new THREE.Vector3().crossVectors(worldUp, t).normalize();
    const hw = diwataChannelWidth(u) * 0.5;
    const px = p.x + r.x * side * (hw + extraOut);
    const pz = p.z + r.z * side * (hw + extraOut);
    const py = p.y + (side === 1 ? 0.95 : 1.05);

    const poleGrp = new THREE.Group();
    poleGrp.position.set(px, py, pz);
    // Point crook arm slightly inward toward the water without intruding over rafts
    const inward = r.clone().multiplyScalar(-side);
    poleGrp.rotation.y = Math.atan2(inward.x, inward.z);

    const crookCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.35, 0),
      new THREE.Vector3(0, 1.35, 0.05),
      new THREE.Vector3(0, 2.25, 0.32),
      new THREE.Vector3(0, 2.18, 0.72),
    ]);
    poleGrp.add(new THREE.Mesh(new THREE.TubeGeometry(crookCurve, 10, 0.065, 6, false), bambooPoleM));

    const lBody = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.42, 7), lanternGlowM);
    lBody.position.set(0, 1.88, 0.72);
    poleGrp.add(lBody);
    const lHat = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.16, 7), bambooM);
    lHat.position.set(0, 2.14, 0.72);
    poleGrp.add(lHat);
    glow(poleGrp, 0, 1.88, 0.72, 3.0, gGold, true);
    lanternGroup.add(poleGrp);
  });
  addDetail(dg, lanternGroup);

  // =========================================================================
  // 5. PACK 3 — 3 TIERED WATERFALLS, BANKSIDE RAPIDS BOULDERS & FOAM RINGS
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

  // 3 Multi-Tiered Cascading Waterfalls (upper crest + mid rock splash shelf + lower plunge curtain)
  const tieredWaterfallSpecs: [number, number, number, number, number, number][] = [
    [34.6, 5.8, -19.8, 3.9, 7.2, 0.12], // WF1: Grand North Canyon Fall
    [46.4, 4.1, -8.4, 3.1, 5.8, -1.24], // WF2: East Jade Cliff Fall
    [42.4, 1.85, 1.3, 3.3, 3.3, -0.45], // WF3: Southern Lagoon Fall
  ];
  tieredWaterfallSpecs.forEach(([x, y, z, w, h, ry], idx) => {
    const wfGrp = new THREE.Group();
    wfGrp.position.set(x, y, z);
    wfGrp.rotation.y = ry;

    // Upper pouring curtain
    const upperCurtain = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.78, h * 0.52), wfM);
    upperCurtain.position.set(0, h * 0.24, -0.35);
    upperCurtain.rotation.x = 0.2;
    wfGrp.add(upperCurtain);

    // Mid-height mossy rock splash shelf splitting the fall into two lively tiers
    const midShelf = new THREE.Mesh(new THREE.DodecahedronGeometry(w * 0.38, 1), wetStoneM);
    midShelf.scale.set(1.32, 0.36, 0.85);
    midShelf.position.set(0, -0.05, -0.05);
    wfGrp.add(midShelf);

    // Lower foaming curtain pouring into rapids/lagoon
    const lowerCurtain = new THREE.Mesh(new THREE.PlaneGeometry(w, h * 0.58), wfM);
    lowerCurtain.position.set(0, -h * 0.22, 0.25);
    lowerCurtain.rotation.x = 0.12;
    wfGrp.add(lowerCurtain);

    // Flanking wet cliff buttress rocks framing the waterfall spout
    for (const s of [-1, 1]) {
      const flank = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), mossyRockM);
      flank.scale.set(0.9, h * 0.32, 0.85);
      flank.position.set(s * (w * 0.54), 0, -0.15);
      wfGrp.add(flank);
    }
    dg.add(wfGrp);

    // Rising cyan-white mist spray + twin concentric foaming plunge rings
    const baseY = y - h * 0.46;
    const fwdX = Math.sin(ry);
    const fwdZ = Math.cos(ry);
    const sp = glow(dg, x + fwdX * 0.85, baseY + 0.35, z + fwdZ * 0.85, 5.0, gCyan);
    sprays.push({ sp, by: baseY + 0.35, ph: idx * 2.1 });
    addFoamRing(x + fwdX * 1.15, Math.max(0.28, baseY - 0.05), z + fwdZ * 1.15, 0.75, 1.85, idx * 1.7, 2.1);
    addFoamRing(x + fwdX * 1.15, Math.max(0.3, baseY - 0.03), z + fwdZ * 1.15, 0.45, 1.15, idx * 1.7 + 1.5, 2.6);
  });

  // 14 Bankside Whitewater Rapids Boulders + Animated Splash Foam Collars
  // Uses shared getDiwataRapidsBoulders() so visual meshes and physics splash colliders match 1:1!
  const rapidsBoulders = getDiwataRapidsBoulders();
  const boulderGeo = new THREE.DodecahedronGeometry(1, 1);
  const boulderInst = new THREE.InstancedMesh(boulderGeo, wetStoneM, rapidsBoulders.length);
  boulderInst.castShadow = true;
  boulderInst.receiveShadow = true;

  rapidsBoulders.forEach(({ u, side, rad, x: bx, y: by, z: bz }, idx) => {
    const p = rCurve.getPointAt(u);
    const t = rCurve.getTangentAt(u).normalize();
    const r = new THREE.Vector3().crossVectors(worldUp, t).normalize();

    _dummy.position.set(bx, by, bz);
    _dummy.rotation.set(idx * 0.5, idx * 1.1, idx * 0.3);
    _dummy.scale.set(rad * 1.12, rad * 0.74, rad * 0.95);
    _dummy.updateMatrix();
    boulderInst.setMatrixAt(idx, _dummy.matrix);

    // Animated whitewater foam ring hugging the wet boulder waterline
    addFoamRing(bx - r.x * side * rad * 0.35, p.y + 0.07, bz - r.z * side * rad * 0.35, rad * 0.65, rad * 1.25, idx * 0.95, 1.9);
  });
  boulderInst.instanceMatrix.needsUpdate = true;
  boulderInst.computeBoundingSphere();
  dg.add(boulderInst);

  // =========================================================================
  // 6. PACK 4 — GIANT GLOWING LILY PADS, REPOSITIONED SAMPAGUITAS & FIREFLIES
  // =========================================================================
  const lilyPadGeo = createLilyPadGeometry(0.68);
  const floatingLilies: FloatingLily[] = [];

  // 18 Giant Lily Pads floating in the calm lower Splash Lagoon & sheltered bank alcoves (0% raft overlap!)
  const lilySpecs: [number, number, number, number, boolean][] = [
    [37.2, 0.26, 2.2, 1.15, true],
    [36.0, 0.26, 3.6, 0.92, false],
    [37.8, 0.26, 5.2, 1.25, true],
    [39.4, 0.26, 6.2, 0.88, false],
    [41.5, 0.26, 5.8, 1.18, true],
    [43.2, 0.26, 4.4, 0.95, false],
    [42.8, 0.26, 2.5, 0.86, true],
    [39.8, 0.26, 4.1, 1.05, false],
    [38.2, 0.26, 3.3, 0.78, false],
    [41.0, 0.26, 3.1, 0.82, false],
    [44.1, 0.26, 3.4, 1.02, true],
    [35.4, 0.26, 5.0, 0.85, false],
    [36.5, 0.26, 6.4, 0.98, true],
    [40.4, 0.26, 7.1, 0.9, false],
    [42.6, 0.26, 6.8, 1.12, true],
    [38.8, 0.26, 1.5, 0.82, false],
    [43.8, 0.26, 5.5, 0.84, false],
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
      // Luminous miniature sampaguita/lotus blossom perched at the lily pad center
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

  // 14 Giant Luminous 5-Petal Sampaguita Flowers strictly placed on canyon ledges, central island & cliffs!
  // ZERO flowers inside the river channel!
  const pGeo = new THREE.SphereGeometry(0.68, 7, 5);
  pGeo.scale(0.62, 0.16, 1.48);
  const sampaguitaPlacements: [number, number, number, number][] = [
    // High northern & eastern waterfall cliff terraces
    [37.2, 10.2, -23.2, 2.05],
    [32.2, 9.2, -22.5, 1.7],
    [42.2, 8.6, -20.8, 1.65],
    [49.8, 8.2, -14.2, 1.55],
    [49.8, 7.2, -5.8, 1.48],
    // Central Mossy Sanctuary Island (neatly seated inside the river loop, zero water overlap!)
    [35.8, 2.95, -10.6, 1.72],
    [34.2, 2.68, -11.0, 1.35],
    [37.2, 2.68, -10.2, 1.38],
    [35.6, 2.55, -9.6, 1.25],
    // Outer canyon stone rim terraces (strictly outside outer bank!)
    [25.0, 3.25, -16.8, 1.4],
    [28.5, 3.1, -4.0, 1.35],
    [32.0, 2.45, 0.8, 1.3],
    // Lagoon rocky rim accents (strictly outside the 6.4m lagoon shore!)
    [47.4, 1.45, 3.8, 1.35],
    [33.2, 1.35, 6.8, 1.25],
  ];
  sampaguitaPlacements.forEach(([x, y, z, s], idx) => {
    const f = new THREE.Group();
    f.position.set(x, y, z);
    f.rotation.set(0.16, idx * 0.9, 0);
    for (let i = 0; i < 5; i++) {
      const pw = new THREE.Group();
      pw.rotation.y = (i / 5) * Math.PI * 2;
      const p = new THREE.Mesh(pGeo, ptM);
      p.position.set(0, 0.08, 0.85);
      p.rotation.x = -0.18;
      pw.add(p);
      f.add(pw);
    }
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.32, 7, 5), cnM);
    c.position.y = 0.12;
    f.add(c);
    glow(f, 0, 0.35, 0, 3.8, gWht, true);
    f.scale.setScalar(s);
    dg.add(f);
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

  // Ambient turquoise-emerald river canyon glow light
  const dl = new THREE.PointLight(0x2df3ff, 22.0, 42, 0.55);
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

  for (let i = 0; i < 4; i++) {
    const rf = new THREE.Group();

    // 1. Primary Inflatable Outer Bumper Torus (r = 1.12, tube = 0.31 -> outer radius 1.43m, matches physics 1.44m!)
    const tbR = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.31, 10, 22), bumperTubeM);
    tbR.rotation.x = Math.PI / 2;
    tbR.castShadow = true;
    rf.add(tbR);

    // 2. 8 Radial Woven-Bamboo & Dark Rattan Bumper Fender Straps wrapping the outer tube
    for (let st = 0; st < 8; st++) {
      const sa = (st / 8) * Math.PI * 2;
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.325, 0.042, 6, 12), st % 2 === 0 ? bambooM : darkRopeM);
      strap.position.set(Math.cos(sa) * 1.12, 0, Math.sin(sa) * 1.12);
      strap.rotation.y = -sa + Math.PI / 2;
      rf.add(strap);
    }

    // 3. Recessed Narra Timber Floor Deck + Woven Bamboo Inner Mat Medallion
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.22, 16), narraM);
    deck.position.y = -0.02;
    rf.add(deck);
    const matDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.04, 16), bambooM);
    matDisk.position.y = 0.1;
    rf.add(matDisk);

    // 4. 4 Sculpted Cushioned Passenger Seats aligned precisely to RidePassengersSystem (45/135/225/315°, r=0.76m)
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI * 2 + Math.PI / 4;
      const seat = new THREE.Group();
      seat.position.set(Math.cos(a) * 0.78, 0.14, Math.sin(a) * 0.78);
      seat.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));

      // Woven-bamboo bench frame + contoured crimson-maroon cushion
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.42), bambooM);
      seat.add(bench);
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.36), cushionM);
      cushion.position.y = 0.08;
      seat.add(cushion);

      // Curved woven-bamboo & gold-trimmed backrest hugging the outer tube behind the rider
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.44, 0.11), bambooM);
      back.position.set(0, 0.24, -0.2);
      back.rotation.x = -0.18;
      seat.add(back);
      const backTrim = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.06, 0.13), goldM);
      backTrim.position.set(0, 0.45, -0.24);
      seat.add(backTrim);
      rf.add(seat);
    }

    // 5. 4 Curved Hammered-Brass & Bamboo Safety Grab Handles between seats (0/90/180/270°)
    for (let h = 0; h < 4; h++) {
      const ha = (h / 4) * Math.PI * 2;
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.032, 6, 10, Math.PI), goldM);
      handle.position.set(Math.cos(ha) * 1.12, 0.28, Math.sin(ha) * 1.12);
      handle.rotation.y = -ha;
      rf.add(handle);
    }

    // 6. Central Elevated Pedestal + Carved Wood-and-Brass Grab Wheel + Glowing Diwata Pearl Cap
    // Stays at y <= 0.62m so the Ride POV camera at y = 0.95m glides cleanly right above it!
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

    glow(rf, 0, 0.18, 0, 3.4, gCyan);
    dg.add(rf);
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

  const wfEmitters: WaterfallEmitter[] = tieredWaterfallSpecs.map(([x, y, z, w, h, ry]) => {
    const fwdX = Math.sin(ry);
    const fwdZ = Math.cos(ry);
    const rightX = Math.cos(ry);
    const rightZ = -Math.sin(ry);
    const baseY = Math.max(0.28, y - h * 0.46);
    const power = THREE.MathUtils.clamp((w * h) / 18, 0.65, 1.65);
    return {
      baseX: x + fwdX * 0.92,
      baseY: baseY + 0.08,
      baseZ: z + fwdZ * 0.92,
      shelfX: x + fwdX * 0.16,
      shelfY: y - 0.02,
      shelfZ: z + fwdZ * 0.16,
      fwdX,
      fwdZ,
      rightX,
      rightZ,
      halfWidth: w * 0.46,
      dropRate: 44 * power,
      mistRate: 13.5 * power,
      dropAccum: rand01(),
      mistAccum: rand01(),
    };
  });

  // --- LAYER A: Ballistic Water Splash Droplets (420 pooled particles) ---
  const MAX_DROPS = 420;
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
  };

  // --- LAYER B: Billowing Waterfall & Impact Mist Plumes (220 pooled particles) ---
  const MAX_MIST = 220;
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

      const sx = ev.x + tx * randRange(-0.28, 0.28) + ev.nx * randRange(-0.1, 0.18);
      const sy = ev.y + randRange(-0.04, 0.22);
      const sz = ev.z + tz * randRange(-0.28, 0.28) + ev.nz * randRange(-0.1, 0.18);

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
        const sx = ev.x + tx * spread + ev.nx * randRange(0.0, 0.35);
        const sy = ev.y + randRange(0.08, 0.35);
        const sz = ev.z + tz * spread + ev.nz * randRange(0.0, 0.35);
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
    dropTintAttr.needsUpdate = true;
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

  const update = (
    t: number,
    dt: number,
    splashes?: readonly DiwataSplashEvent[],
    splashCount = 0
  ) => {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
    const ecoScale = isEco ? 0.48 : 1.0;

    // 0. Dynamic waterfall splash droplets & billowing mist + real-time raft-boulder impact bursts
    emitWaterfallParticles(safeDt, ecoScale);
    if (splashes && splashCount > 0) {
      const count = Math.min(splashCount, splashes.length);
      for (let i = 0; i < count; i++) {
        emitImpactBurst(splashes[i], ecoScale);
      }
    }
    stepParticles(t, safeDt);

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

    // 3. Subtle mystical crystal grotto pulse
    for (let i = 0; i < crystalMeshes.length; i++) {
      const cm = crystalMeshes[i];
      (cm.material as THREE.MeshStandardMaterial).emissiveIntensity =
        1.55 + Math.sin(t * 2.1 + i * 0.7) * 0.45;
    }

    // 4. Drifting enchanted Diwata canyon firefly swarm (skipped when hidden in Eco mode)
    if (!isEco) {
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
    rafts.forEach((r) => markDynamicSubtree(r.m));
    sprays.forEach((s) => markDynamicSubtree(s.sp));
    foamPulses.forEach((f) => markDynamicSubtree(f.mesh));
    floatingLilies.forEach((fl) => markDynamicSubtree(fl.grp));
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

  return { curve: rCurve, rafts, sprays, update, setEco, markDynamic };
}
