import * as THREE from 'three';
import { createTextures, mkTex } from './texturesAndShaders';
import { ParkCollisionWorld } from './CollisionSystem';
import { markDynamicSubtree, markLocalBatchRoot } from './SceneOptimizer';

/**
 * Single source of truth for Lipad ng Sarimanok:
 * 1. MAIN PURE HIGH OVAL (`SARIMANOK_TRACK_POINTS`):
 *    One clean, continuous, uninterrupted high-altitude Maranao Sky-Oval soaring evenly at
 *    y = 12.60m..13.32m — zero extra siding spurs, zero bulky rail switches, zero pipe clutter.
 * 2. SYNCHRONIZED 4-BAY VERTICAL SKY-WINCH BOARDING SYSTEM (`createSarimanokWinchBayData`):
 *    All 4 winged Sarimanok gliders soar in a graceful synchronized sky-flock around the pure
 *    high oval through the 3 grounded Celestial Ring Portals. At the end of each flight, all 4
 *    birds smoothly line up simultaneously directly above Bays 1–4 on the South straightaway
 *    (y = 12.60m), stop dead-level, and descend together straight down (9.35m) on redundant
 *    twin braided stainless-steel hoist cables into padded ground docking cradles beside the
 *    open-sky 4-bay boarding deck (y = 1.05m). Once riders board and air-gates close, all 4
 *    roosters hoist smoothly back up into their overhead bogie locks and take flight!
 */
export const SARIMANOK_OVAL_ANCHOR: readonly [number, number, number] = [-34.2, 12.6, -26.4];
export const SARIMANOK_STATION_CENTER: readonly [number, number, number] = [-34.2, 3.25, -26.4];
export const SARIMANOK_STATION_YAW = 0.0; // Dead-parallel (0°) to North & West perimeter walls — 2.4m+ inside North fence!
export const SARIMANOK_DECK_Y = 1.05;
export const SARIMANOK_SIDING_LOCAL_Z = -0.03; // Centered cleanly beneath the flattened South straightaway
export const SARIMANOK_BAY_LOCAL_XS: readonly [number, number, number, number] = [-6.75, -2.25, 2.25, 6.75];
export const SARIMANOK_WINCH_DROP_M = 9.35; // Exact vertical descent from overhead rail (12.60m) to docking cradles (3.25m)

const _SAR_COS = Math.cos(SARIMANOK_STATION_YAW);
const _SAR_SIN = Math.sin(SARIMANOK_STATION_YAW);
const _OVAL_RX = 18.0;
const _OVAL_RZ = 7.4;

function _localToWorld(lx: number, y: number, lz: number): [number, number, number] {
  const wx = SARIMANOK_OVAL_ANCHOR[0] + lx * _SAR_COS + lz * _SAR_SIN;
  const wz = SARIMANOK_OVAL_ANCHOR[2] - lx * _SAR_SIN + lz * _SAR_COS;
  return [wx, y, wz];
}

function _ellipsePt(angleDeg: number): [number, number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  // C-infinity flattened stadium oval: zero-curvature straightaway across all 4 spacious boarding bays
  // (lx = -9.8m..+9.8m stays within 3cm of straight!) with broad silky banked turns at East/West ends.
  const flatCos = (9 * Math.cos(rad) - Math.cos(3 * rad)) / 8;
  const lx = -(19.6 * Math.sin(rad) + 1.15 * Math.sin(3 * rad));
  const lz = -_OVAL_RZ + _OVAL_RZ * flatCos;
  // Subtle, graceful +0.72m symmetric swell — keeps the whole oval proud, high, and dead-level over bays!
  const y = 12.6 + 0.72 * (0.5 - 0.5 * flatCos);
  return _localToWorld(lx, y, lz);
}

export const SARIMANOK_TRACK_POINTS: readonly [number, number, number][] = Array.from(
  { length: 48 },
  (_, i) => _ellipsePt((i / 48) * 360 - 22.5)
);

export interface SarimanokWinchBayData {
  /** Exact main-oval curve parameter `u` directly above ground Bays 0..3 (West leader -> East tail) */
  bayOvalUs: readonly [number, number, number, number];
  /** Main oval `u` marking the East entrance of the 15.6m overhead station span */
  stationEastU: number;
  /** Main oval `u` marking the West exit of the 15.6m overhead station span */
  stationWestU: number;
  /** Vertical hoist travel in meters (9.35m) */
  winchDropM: number;
}

export interface SarimanokWinchTelemetry {
  dropNorm: number; // 0 = hoisted & locked at sky oval, 1 = lowered & docked at boarding deck
  moving: boolean;
  aligning: boolean;
  cradleClamped?: boolean;
  gatesOpen?: boolean;
  securing?: boolean;
}

function findClosestCurveU(curve: THREE.CatmullRomCurve3, target: THREE.Vector3, samples = 600): number {
  let bestU = 0;
  let bestD = Infinity;
  const p = new THREE.Vector3();
  for (let i = 0; i < samples; i++) {
    const u = i / samples;
    curve.getPointAt(u, p);
    const d = p.distanceToSquared(target);
    if (d < bestD) {
      bestD = d;
      bestU = u;
    }
  }
  // Fine local refinement pass (< 0.5 mm precision across bay positions)
  const span = 1.5 / samples;
  for (let i = -30; i <= 30; i++) {
    const u = ((bestU + (i / 30) * span) % 1 + 1) % 1;
    curve.getPointAt(u, p);
    const d = p.distanceToSquared(target);
    if (d < bestD) {
      bestD = d;
      bestU = u;
    }
  }
  return bestU;
}

function extractCurveSubsegment(
  curve: THREE.CatmullRomCurve3,
  uStart: number,
  uEnd: number,
  closed: boolean,
  samples = 108
): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = [];
  let span = uEnd - uStart;
  if (closed && span <= 0) span += 1;
  span = Math.max(0.01, Math.min(1, span));
  for (let i = 0; i <= samples; i++) {
    let u = uStart + (i / samples) * span;
    if (closed) u = ((u % 1) + 1) % 1;
    else u = THREE.MathUtils.clamp(u, 0, 1);
    pts.push(curve.getPointAt(u));
  }
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
}

/**
 * Sweeps a rectangular hollow-section structural box-girder cleanly along any 3D curve
 * using a twist-free horizontal-up rail frame.
 */
function buildSweptBoxBeamGeometry(
  curve: THREE.CatmullRomCurve3,
  segments: number,
  width: number,
  height: number,
  yOffset: number,
  closed: boolean
): THREE.BufferGeometry {
  const halfW = width * 0.5;
  const halfH = height * 0.5;
  const faceCorners: [number, number][][] = [
    [[-halfW, halfH], [halfW, halfH]],
    [[halfW, halfH], [halfW, -halfH]],
    [[halfW, -halfH], [-halfW, -halfH]],
    [[-halfW, -halfH], [-halfW, halfH]],
  ];

  const ringCount = segments + 1;
  const vertsPerRing = 8;
  const positions = new Float32Array(ringCount * vertsPerRing * 3);
  const normals = new Float32Array(ringCount * vertsPerRing * 3);
  const uvs = new Float32Array(ringCount * vertsPerRing * 2);
  const indices: number[] = [];

  const worldUp = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const rt = new THREE.Vector3();
  const up = new THREE.Vector3();
  const nTmp = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const u = closed && i === segments ? 0 : i / segments;
    curve.getPointAt(u, p);
    curve.getTangentAt(u, tan).normalize();
    rt.crossVectors(worldUp, tan);
    if (rt.lengthSq() < 1e-5) rt.set(1, 0, 0);
    else rt.normalize();
    up.crossVectors(tan, rt).normalize();

    const baseV = i * vertsPerRing;
    const faceNormals = [
      up,
      rt,
      nTmp.copy(up).negate().clone(),
      nTmp.copy(rt).negate().clone(),
    ];

    for (let f = 0; f < 4; f++) {
      const fn = faceNormals[f];
      for (let c = 0; c < 2; c++) {
        const [lx, ly] = faceCorners[f][c];
        const vi = baseV + f * 2 + c;
        positions[vi * 3] = p.x + rt.x * lx + up.x * (ly + yOffset);
        positions[vi * 3 + 1] = p.y + rt.y * lx + up.y * (ly + yOffset);
        positions[vi * 3 + 2] = p.z + rt.z * lx + up.z * (ly + yOffset);
        normals[vi * 3] = fn.x;
        normals[vi * 3 + 1] = fn.y;
        normals[vi * 3 + 2] = fn.z;
        uvs[vi * 2] = c;
        uvs[vi * 2 + 1] = u * 18;
      }
    }

    if (i < segments) {
      const nextBase = (i + 1) * vertsPerRing;
      for (let f = 0; f < 4; f++) {
        const a = baseV + f * 2;
        const b = baseV + f * 2 + 1;
        const c = nextBase + f * 2;
        const d = nextBase + f * 2 + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function buildOffsetRailTube(
  curve: THREE.CatmullRomCurve3,
  samples: number,
  latOffset: number,
  yOffset: number,
  radius: number,
  radialSegs: number,
  closed: boolean
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const worldUp = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const rt = new THREE.Vector3();
  const up = new THREE.Vector3();
  const count = closed ? samples : samples + 1;

  for (let i = 0; i < count; i++) {
    const u = i / samples;
    curve.getPointAt(u, p);
    curve.getTangentAt(u, tan).normalize();
    rt.crossVectors(worldUp, tan);
    if (rt.lengthSq() < 1e-5) rt.set(1, 0, 0);
    else rt.normalize();
    up.crossVectors(tan, rt).normalize();
    pts.push(
      new THREE.Vector3(
        p.x + rt.x * latOffset + up.x * yOffset,
        p.y + rt.y * latOffset + up.y * yOffset,
        p.z + rt.z * latOffset + up.z * yOffset
      )
    );
  }
  const offsetCurve = new THREE.CatmullRomCurve3(pts, closed, 'centripetal');
  return new THREE.TubeGeometry(offsetCurve, Math.max(36, Math.round(samples * 2.0)), radius, radialSegs, closed);
}

export interface SuspendedBoxRailOptions {
  closed: boolean;
  spineMat: THREE.Material;
  railMat: THREE.Material;
  yokeMat: THREE.Material;
  busbarMat: THREE.Material;
  beaconMat?: THREE.Material;
  flangeMat?: THREE.Material;
  yokeSpacingM?: number;
  railGaugeHalf?: number;
  subRange?: readonly [number, number];
}

/**
 * Heavy-duty suspended sky-coaster box-girder + twin machined running-rail track builder:
 *   - Upper welded structural steel Box-Girder Spine (0.54m W x 0.48m H at y + 0.44m)
 *   - Twin machined steel cylindrical running rails (r = 0.088m at lateral +/- 0.32m, y = 0.0)
 *   - Instanced bolted steel C-yoke cross-tie ribs & spine stiffener gussets
 *   - Continuous insulated copper power busbar tucked cleanly under the box-girder spine
 */
export function buildSuspendedBoxRailTrack(
  sourceCurve: THREE.CatmullRomCurve3,
  opts: SuspendedBoxRailOptions
): THREE.Group {
  const grp = new THREE.Group();
  const gaugeHalf = opts.railGaugeHalf ?? 0.32;

  const isSubArc = Boolean(opts.subRange);
  const activeClosed = isSubArc ? false : opts.closed;
  const curve = opts.subRange
    ? extractCurveSubsegment(sourceCurve, opts.subRange[0], opts.subRange[1], opts.closed, 108)
    : sourceCurve;

  const trackLen = Math.max(8, curve.getLength());
  const boxSegs = Math.max(48, Math.round(trackLen * 3.0));
  const railSamples = Math.max(44, Math.round(trackLen * 1.8));

  // 1. Primary Heavy-Duty Welded Structural Box-Girder Spine (0.54m W x 0.48m H)
  const spineGeo = buildSweptBoxBeamGeometry(curve, boxSegs, 0.54, 0.48, 0.44, activeClosed);
  const spineMesh = new THREE.Mesh(spineGeo, opts.spineMat);
  spineMesh.castShadow = true;
  grp.add(spineMesh);

  // Heavy bolted top flange cap along the box-girder spine
  const flangeGeo = buildSweptBoxBeamGeometry(curve, boxSegs, 0.64, 0.08, 0.71, activeClosed);
  grp.add(new THREE.Mesh(flangeGeo, opts.yokeMat));

  // 2. Twin Machined Steel Running Rails (Left & Right at +/- 0.32m)
  for (const side of [-1, 1]) {
    const railGeo = buildOffsetRailTube(curve, railSamples, side * gaugeHalf, 0.0, 0.088, 10, activeClosed);
    grp.add(new THREE.Mesh(railGeo, opts.railMat));
  }

  // 3. Continuous Insulated Copper Power Busbar Rail under the box-girder spine
  const busbarGeo = buildSweptBoxBeamGeometry(curve, Math.round(boxSegs * 0.85), 0.12, 0.07, 0.14, activeClosed);
  grp.add(new THREE.Mesh(busbarGeo, opts.busbarMat));

  // 4. Instanced Heavy Bolted Steel Cross-Tie Yoke Ribs & Spine Gussets
  const spacing = opts.yokeSpacingM ?? 0.92;
  const yokeCount = Math.max(10, Math.round(trackLen / spacing));

  const crossTieI = new THREE.InstancedMesh(new THREE.BoxGeometry(gaugeHalf * 2 + 0.18, 0.13, 0.16), opts.yokeMat, yokeCount);
  const sideWebI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.105, 0.38, 0.15), opts.yokeMat, yokeCount * 2);
  const spineRibI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.44, 0.09), opts.yokeMat, Math.ceil(yokeCount / 2));
  const beaconI = opts.beaconMat
    ? new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.06, 0.24), opts.beaconMat, Math.ceil(yokeCount / 2))
    : null;

  const worldUp = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const rt = new THREE.Vector3();
  const up = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const dummy = new THREE.Object3D();

  let webIdx = 0;
  let ribIdx = 0;
  let beaconIdx = 0;

  for (let i = 0; i < yokeCount; i++) {
    const u = activeClosed ? i / yokeCount : (i + 0.5) / yokeCount;
    curve.getPointAt(u, p);
    curve.getTangentAt(u, tan).normalize();
    rt.crossVectors(worldUp, tan);
    if (rt.lengthSq() < 1e-5) rt.set(1, 0, 0);
    else rt.normalize();
    up.crossVectors(tan, rt).normalize();
    m.makeBasis(rt, up, tan);
    q.setFromRotationMatrix(m);

    dummy.position.set(p.x + up.x * 0.21, p.y + up.y * 0.21, p.z + up.z * 0.21);
    dummy.quaternion.copy(q);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    crossTieI.setMatrixAt(i, dummy.matrix);

    for (const side of [-1, 1]) {
      dummy.position.set(
        p.x + rt.x * (side * gaugeHalf) + up.x * 0.15,
        p.y + rt.y * (side * gaugeHalf) + up.y * 0.15,
        p.z + rt.z * (side * gaugeHalf) + up.z * 0.15
      );
      dummy.quaternion.copy(q);
      dummy.updateMatrix();
      sideWebI.setMatrixAt(webIdx++, dummy.matrix);
    }

    if (i % 2 === 0 && ribIdx < spineRibI.count) {
      dummy.position.set(p.x + up.x * 0.45, p.y + up.y * 0.45, p.z + up.z * 0.45);
      dummy.quaternion.copy(q);
      dummy.updateMatrix();
      spineRibI.setMatrixAt(ribIdx++, dummy.matrix);
    }

    if (beaconI && i % 2 === 0 && beaconIdx < beaconI.count) {
      dummy.position.set(p.x + up.x * 0.77, p.y + up.y * 0.77, p.z + up.z * 0.77);
      dummy.quaternion.copy(q);
      dummy.updateMatrix();
      beaconI.setMatrixAt(beaconIdx++, dummy.matrix);
    }
  }

  for (const im of [crossTieI, sideWebI, spineRibI, beaconI]) {
    if (!im) continue;
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    grp.add(im);
  }

  return grp;
}

/**
 * Maps the 4 ground-station boarding bays (`lx = -4.8, -1.6, +1.6, +4.8`) directly onto the
 * South straightaway of the pure high oval so all 4 Sarimanok gliders align simultaneously
 * overhead and lower straight down on taut twin steel hoist cables into their ground cradles!
 */
export function createSarimanokWinchBayData(ovalCurve: THREE.CatmullRomCurve3): SarimanokWinchBayData {
  const v = (lx: number, y: number, lz: number) => {
    const [wx, wy, wz] = _localToWorld(lx, y, lz);
    return new THREE.Vector3(wx, wy, wz);
  };
  const bayOvalUs = SARIMANOK_BAY_LOCAL_XS.map((lx) =>
    findClosestCurveU(ovalCurve, v(lx, 12.6, SARIMANOK_SIDING_LOCAL_Z), 600)
  ) as [number, number, number, number];

  const stationEastU = findClosestCurveU(ovalCurve, v(10.2, 12.6, SARIMANOK_SIDING_LOCAL_Z), 600);
  const stationWestU = findClosestCurveU(ovalCurve, v(-10.2, 12.6, SARIMANOK_SIDING_LOCAL_Z), 600);

  return {
    bayOvalUs,
    stationEastU,
    stationWestU,
    winchDropM: SARIMANOK_WINCH_DROP_M,
  };
}

export interface SarimanokStationContext {
  scene: THREE.Scene;
  curve: THREE.CatmullRomCurve3;
  winchData: SarimanokWinchBayData;
  collisionWorld: ParkCollisionWorld;
  tex: ReturnType<typeof createTextures>;
  groundY: (x: number, z: number) => number;
  glow: (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    s: number,
    mat?: THREE.SpriteMaterial,
    opt?: boolean
  ) => THREE.Sprite;
  gGold: THREE.SpriteMaterial;
  gCyan: THREE.SpriteMaterial;
  gEmer: THREE.SpriteMaterial;
  regBump: (mat: THREE.MeshStandardMaterial, base: number) => THREE.MeshStandardMaterial;
  stationModel?: THREE.Object3D | null;
}

export interface SarimanokStationRuntime {
  update: (
    t: number,
    dt: number,
    isBoardingStopped: boolean,
    winchState: SarimanokWinchTelemetry
  ) => void;
  markDynamic: () => void;
}

function makeHazardEdgeTex(): THREE.CanvasTexture {
  return mkTex(256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#EAB308';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#18181B';
    for (let x = -h; x < w + h; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 18, h);
      ctx.lineTo(x + 18 + h, 0);
      ctx.lineTo(x + h, 0);
      ctx.closePath();
      ctx.fill();
    }
  });
}

function makeDispatchBoardTex(): THREE.CanvasTexture {
  return mkTex(512, 192, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1E1118');
    g.addColorStop(1, '#33111E');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#E6B84C';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#FFE8A3';
    ctx.font = '700 30px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('SARIMANOK SKY-WINCH STATION', w / 2, 58);
    ctx.fillStyle = '#7CEEFF';
    ctx.font = '600 21px system-ui, sans-serif';
    ctx.fillText('ALL 4 SKY-BIRDS DESCEND TOGETHER TO BOARD', w / 2, 110);
    ctx.fillStyle = '#D9C298';
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillText('BAY 1  ·  BAY 2  ·  BAY 3  ·  BAY 4  ·  HOP IN!', w / 2, 154);
  });
}

function makeBayBadgeTex(num: number): THREE.CanvasTexture {
  return mkTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#2B0D18';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#E6BE5C';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#FFE8A3';
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BAY', w / 2, 46);
    ctx.fillStyle = '#7CEEFF';
    ctx.font = '700 56px Georgia, serif';
    ctx.fillText(String(num), w / 2, 102);
  });
}

function makeHipRoofGeo(height: number): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(Math.SQRT1_2, height, 4);
  geo.rotateY(Math.PI / 4);
  return geo;
}

export function buildSarimanokBoardingSystem(
  ctx: SarimanokStationContext
): SarimanokStationRuntime {
  const { scene, collisionWorld, tex, groundY, glow, gGold, gCyan, gEmer, regBump } = ctx;
  const root = new THREE.Group();
  root.name = 'SarimanokSkyWinchStation';
  scene.add(root);

  // =========================================================================
  // COHESIVE MARANAO ARCHITECTURAL STEEL, LIMESTONE & TIMBER MATERIALS
  // =========================================================================
  const steelM = new THREE.MeshStandardMaterial({
    color: 0x3b222a,
    metalness: 0.72,
    roughness: 0.34,
  });
  const structuralSteelM = new THREE.MeshStandardMaterial({
    color: 0x4b1a26,
    metalness: 0.68,
    roughness: 0.36,
  });
  const darkSteelM = new THREE.MeshStandardMaterial({
    color: 0x202630,
    metalness: 0.82,
    roughness: 0.32,
  });
  const brassM = new THREE.MeshStandardMaterial({
    color: 0xe6be5c,
    metalness: 0.85,
    roughness: 0.24,
  });
  const safetyYellowM = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    metalness: 0.38,
    roughness: 0.42,
  });
  const deckTimberM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.narraWood(),
      bumpMap: tex.narraWoodBump(),
      color: 0xc99660,
      roughness: 0.72,
    }),
    0.05
  );
  const plinthM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.adobePlinth(),
      bumpMap: tex.adobePlinthBump(),
      color: 0xdfd0b4,
      roughness: 0.82,
    }),
    0.075
  );
  const roofM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.roofTile(),
      bumpMap: tex.roofTileBump(),
      color: 0x9b2d23,
      roughness: 0.62,
    }),
    0.06
  );
  const glassM = new THREE.MeshPhysicalMaterial({
    color: 0xdaf4ff,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const hazardM = new THREE.MeshStandardMaterial({
    map: makeHazardEdgeTex(),
    roughness: 0.55,
  });
  const boardSignM = new THREE.MeshStandardMaterial({
    map: makeDispatchBoardTex(),
    emissive: 0x553d16,
    emissiveIntensity: 0.38,
    roughness: 0.45,
  });
  const statusLampM = new THREE.MeshStandardMaterial({
    color: 0x38f29c,
    emissive: 0x18e080,
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });
  const skyBeaconM = new THREE.MeshStandardMaterial({
    color: 0x45f5c6,
    emissive: 0x10d9a0,
    emissiveIntensity: 1.5,
    roughness: 0.22,
  });
  const warmLampM = new THREE.MeshStandardMaterial({
    color: 0xfff3cc,
    emissive: 0xffc857,
    emissiveIntensity: 1.85,
  });

  const makeLensMat = (hex: number, emHex: number, emInt: number) =>
    new THREE.MeshStandardMaterial({
      color: hex,
      emissive: emHex,
      emissiveIntensity: emInt,
      roughness: 0.2,
    });

  // =========================================================================
  // 1. OPEN-SKY 4-BAY MARANAO BOARDING STATION PAVILION (y = 1.05m Deck)
  //    Platform canopy sits strictly behind z = +0.92 so the 4 vertical sky-drop
  //    corridors at z = -0.08 are 100% open to the overhead main oval!
  // =========================================================================
  const house = new THREE.Group();
  const [sx0, , sz0] = SARIMANOK_STATION_CENTER;
  house.position.set(sx0, 0, sz0);
  house.rotation.y = SARIMANOK_STATION_YAW;
  root.add(house);

  const cosY = Math.cos(SARIMANOK_STATION_YAW);
  const sinY = Math.sin(SARIMANOK_STATION_YAW);
  const toWorld = (lx: number, lz: number): [number, number] => [
    sx0 + lx * cosY + lz * sinY,
    sz0 - lx * sinY + lz * cosY,
  ];

  const dropZ = SARIMANOK_SIDING_LOCAL_Z; // -0.03 (directly under main oval South straightaway)
  const platFrontZ = 0.88; // Clear front edge beside the 4 descending gliders
  const platBackZ = 2.75; // Rear edge meeting SE/SW entry & exit stairs
  const platCenterZ = (platFrontZ + platBackZ) * 0.5;
  const platDepth = platBackZ - platFrontZ;
  const platLen = 19.6;

  // =========================================================================
  // BLENDER 5.3 MARANAO SKY-WINCH STATION PAVILION (`sarimanok_station.glb`)
  // Full baked PBR textures (clay roof tiles, ashlar limestone, Narra deck, hammered gold,
  // diamond-plate bridges) + animated hydraulic V-cradle arms, air-gates & balanced lighting!
  // =========================================================================
  if (ctx.stationModel) {
    const baseGy = groundY(sx0, sz0);
    if (Math.abs(baseGy) > 0.02) {
      house.position.y = baseGy;
    }

    const stClone = ctx.stationModel.clone(true);
    stClone.position.set(0, 0, 0);
    stClone.rotation.set(0, 0, 0);

    const airGatePivots: { obj: THREE.Object3D; openSign: number }[] = [];
    const loadBridges: { obj: THREE.Object3D; baseZ: number }[] = [];
    const cradleArms: { obj: THREE.Object3D; sideSign: number }[] = [];
    const skyBeaconMats = new Set<THREE.MeshStandardMaterial>();
    const opBeaconMats = new Set<THREE.MeshStandardMaterial>();

    stClone.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = !o.name.includes('Glass') && !o.name.includes('Glow') && !o.name.includes('Strip');
        o.receiveShadow = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            if (m.name === 'Mat_SarSt_SkyBeacon') skyBeaconMats.add(m);
            if (m.name === 'Mat_SarSt_OpBeacon') opBeaconMats.add(m);
          }
        }
      }
    });
    house.add(stClone);

    for (let b = 0; b < SARIMANOK_BAY_LOCAL_XS.length; b++) {
      const gL = stClone.getObjectByName(`AirGate_${b}_L`);
      if (gL) airGatePivots.push({ obj: gL, openSign: -1 });
      const gR = stClone.getObjectByName(`AirGate_${b}_R`);
      if (gR) airGatePivots.push({ obj: gR, openSign: 1 });

      const br = stClone.getObjectByName(`LoadBridge_${b}`);
      if (br) loadBridges.push({ obj: br, baseZ: br.position.z });

      const armN = stClone.getObjectByName(`CradleArm_${b}_N`);
      if (armN) cradleArms.push({ obj: armN, sideSign: -1 });
      const armS = stClone.getObjectByName(`CradleArm_${b}_S`);
      if (armS) cradleArms.push({ obj: armS, sideSign: 1 });
    }

    // Preserve exact Walk Mode collision cylinders for canopy columns & twin flanking portal towers!
    const canopyFrontZ = platFrontZ + 0.22;
    const canopyBackZ = platBackZ - 0.12;
    const canopyCenterZ = (canopyFrontZ + canopyBackZ) * 0.5;
    const girderY = 4.25;
    const eaveY = 4.44;
    for (const bx of [-9.0, -4.5, 0, 4.5, 9.0]) {
      for (const bz of [canopyFrontZ, canopyBackZ]) {
        const [wx, wz] = toWorld(bx, bz);
        collisionWorld.addCylinder(wx, wz, 0.28, 0, eaveY + 0.3, true);
      }
    }
    const overheadBridgeY = 12.6 + 1.12;
    for (const sideX of [-9.9, 9.9]) {
      const towerZ = dropZ - 2.35;
      const [twx, twz] = toWorld(sideX, towerZ);
      const tGy = groundY(twx, twz);
      collisionWorld.addCylinder(twx, twz, 0.76, tGy, overheadBridgeY + 2.0, true);
      const [rwx, rwz] = toWorld(sideX, towerZ - 2.2);
      const rGy = groundY(rwx, rwz);
      collisionWorld.addCylinder(rwx, rwz, 0.52, rGy, rGy + 2.4, true);
      glow(house, sideX, overheadBridgeY + 0.78, towerZ, 3.0, gGold, true);
    }

    // Readable Canvas Signage (Dispatch Board + Numbered BAY 1..4 Badges) mounted onto the Blender canopy
    const boardSign = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.05, 0.12), boardSignM);
    boardSign.position.set(0, girderY - 0.58, canopyBackZ - 0.18);
    house.add(boardSign);
    for (let b = 0; b < SARIMANOK_BAY_LOCAL_XS.length; b++) {
      const badgeM = new THREE.MeshStandardMaterial({
        map: makeBayBadgeTex(b + 1),
        emissive: 0x3a2a10,
        emissiveIntensity: 0.32,
        roughness: 0.42,
      });
      const badge = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.54, 0.08), badgeM);
      badge.position.set(SARIMANOK_BAY_LOCAL_XS[b], SARIMANOK_DECK_Y + 2.48, canopyFrontZ + 0.02);
      house.add(badge);
    }

    // Balanced Cinematic Lighting (warm pavilion eaves + overhead winch bridge + subtle beacons)
    const pavilionLight = new THREE.PointLight(0xffcb7d, 8.2, 22, 1.4);
    pavilionLight.position.set(0, girderY - 0.45, canopyCenterZ);
    house.add(pavilionLight);

    const winchBridgeLight = new THREE.PointLight(0xffe1a8, 6.2, 21, 1.4);
    winchBridgeLight.position.set(0, overheadBridgeY - 0.65, dropZ + 0.45);
    house.add(winchBridgeLight);

    glow(house, 0, girderY - 0.35, canopyCenterZ, 4.4, gGold, true);
    const skyBeaconGlow = glow(house, 0, overheadBridgeY - 0.25, dropZ + 0.4, 3.6, gCyan, true);
    const opGlow = glow(house, 8.75, SARIMANOK_DECK_Y + 1.76, platCenterZ - 0.2, 1.65, gEmer, true);

    let gateOpenT = 0;
    let bridgeExtT = 0;
    let cradleClampT = 0;

    const update = (
      t: number,
      dt: number,
      isBoardingStopped: boolean,
      winchState: SarimanokWinchTelemetry
    ) => {
      const wantGates = winchState.gatesOpen ?? isBoardingStopped;
      const wantCradle = winchState.cradleClamped ?? isBoardingStopped;

      gateOpenT = THREE.MathUtils.damp(gateOpenT, wantGates ? 1 : 0, 7.2, dt);
      bridgeExtT = THREE.MathUtils.damp(bridgeExtT, wantGates ? 1 : 0, 8.2, dt);
      cradleClampT = THREE.MathUtils.damp(cradleClampT, wantCradle ? 1 : 0, 10.5, dt);

      for (let i = 0; i < airGatePivots.length; i++) {
        const g = airGatePivots[i];
        g.obj.rotation.y = g.openSign * gateOpenT * 1.42;
      }
      const bridgeSlide = bridgeExtT * 0.38;
      for (let i = 0; i < loadBridges.length; i++) {
        loadBridges[i].obj.position.z = loadBridges[i].baseZ - bridgeSlide;
      }
      // Hydraulic V-cradle arms swing from wide-open (±0.44 rad) to snugly clamping the keel skids (∓0.20 rad)!
      for (let i = 0; i < cradleArms.length; i++) {
        const arm = cradleArms[i];
        arm.obj.rotation.x = arm.sideSign * (0.44 - cradleClampT * 0.64);
      }

      if (isBoardingStopped && wantGates) {
        skyBeaconMats.forEach((m) => {
          m.color.setHex(0x38f29c);
          m.emissive.setHex(0x14d87c);
          m.emissiveIntensity = 1.65;
        });
        opBeaconMats.forEach((m) => {
          m.color.setHex(0x38f29c);
          m.emissive.setHex(0x14d87c);
          m.emissiveIntensity = 1.8;
        });
        opGlow.scale.setScalar(1.7 + Math.sin(t * 4.5) * 0.2);
        skyBeaconGlow.scale.setScalar(3.8 + Math.sin(t * 4.5) * 0.3);
      } else if (winchState.moving || winchState.aligning || winchState.securing) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 9.5);
        skyBeaconMats.forEach((m) => {
          m.color.setHex(0xffc94d);
          m.emissive.setHex(0xf59e0b);
          m.emissiveIntensity = 1.0 + pulse * 0.95;
        });
        opBeaconMats.forEach((m) => {
          m.color.setHex(0xffc94d);
          m.emissive.setHex(0xf59e0b);
          m.emissiveIntensity = 1.1 + pulse * 1.0;
        });
        opGlow.scale.setScalar(1.55 + pulse * 0.4);
        skyBeaconGlow.scale.setScalar(3.4 + pulse * 0.9);
      } else {
        skyBeaconMats.forEach((m) => {
          m.color.setHex(0x45f5c6);
          m.emissive.setHex(0x10d9a0);
          m.emissiveIntensity = 1.15;
        });
        opBeaconMats.forEach((m) => {
          m.color.setHex(0x45f5c6);
          m.emissive.setHex(0x10d9a0);
          m.emissiveIntensity = 1.25;
        });
        opGlow.scale.setScalar(1.25);
        skyBeaconGlow.scale.setScalar(3.0);
      }
    };

    const markDynamic = () => {
      for (let i = 0; i < airGatePivots.length; i++) markLocalBatchRoot(airGatePivots[i].obj);
      for (let i = 0; i < loadBridges.length; i++) markLocalBatchRoot(loadBridges[i].obj);
      for (let i = 0; i < cradleArms.length; i++) markLocalBatchRoot(cradleArms[i].obj);
    };

    return { update, markDynamic };
  }

  // Ground stone apron spanning under both the 4 docking cradles & the boarding platform
  const groundPad = new THREE.Mesh(new THREE.BoxGeometry(platLen + 1.2, 0.22, 4.6), plinthM);
  groundPad.position.set(0, 0.11, 1.05);
  groundPad.receiveShadow = true;
  house.add(groundPad);

  // Elevated heritage limestone base & Narra timber boarding deck (y = 1.05m)
  const deckBase = new THREE.Mesh(new THREE.BoxGeometry(platLen, SARIMANOK_DECK_Y - 0.18, platDepth), plinthM);
  deckBase.position.set(0, (SARIMANOK_DECK_Y - 0.18) * 0.5, platCenterZ);
  deckBase.receiveShadow = true;
  house.add(deckBase);

  const loadDeck = new THREE.Mesh(new THREE.BoxGeometry(platLen + 0.16, 0.2, platDepth + 0.14), deckTimberM);
  loadDeck.position.set(0, SARIMANOK_DECK_Y - 0.1, platCenterZ);
  loadDeck.receiveShadow = true;
  house.add(loadDeck);

  const hazardStrip = new THREE.Mesh(new THREE.BoxGeometry(platLen, 0.04, 0.24), hazardM);
  hazardStrip.position.set(0, SARIMANOK_DECK_Y + 0.015, platFrontZ + 0.13);
  house.add(hazardStrip);

  // Guest Pavilion Canopy strictly covering the boarding platform (platFrontZ+0.18 .. platBackZ)
  // -> Leaves the entire vertical drop zone at dropZ = -0.08 100% open to the sky!
  const canopyFrontZ = platFrontZ + 0.22;
  const canopyBackZ = platBackZ - 0.12;
  const canopyCenterZ = (canopyFrontZ + canopyBackZ) * 0.5;
  const canopySpanZ = canopyBackZ - canopyFrontZ;
  const girderY = 4.25;
  const eaveY = 4.42;
  const bentXs = [-9.0, -4.5, 0, 4.5, 9.0];

  for (const bx of bentXs) {
    for (const bz of [canopyFrontZ, canopyBackZ]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.26, eaveY - SARIMANOK_DECK_Y, 0.26), structuralSteelM);
      col.position.set(bx, SARIMANOK_DECK_Y + (eaveY - SARIMANOK_DECK_Y) * 0.5, bz);
      col.castShadow = true;
      house.add(col);
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.36), brassM);
      collar.position.set(bx, SARIMANOK_DECK_Y + 0.07, bz);
      house.add(collar);
      const [wx, wz] = toWorld(bx, bz);
      collisionWorld.addCylinder(wx, wz, 0.28, 0, eaveY + 0.3, true);
    }

    const girder = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, canopySpanZ + 0.4), structuralSteelM);
    girder.position.set(bx, girderY, canopyCenterZ);
    girder.castShadow = true;
    house.add(girder);
  }

  for (const bz of [canopyFrontZ, canopyBackZ]) {
    const eave = new THREE.Mesh(new THREE.BoxGeometry(platLen + 0.3, 0.24, 0.28), structuralSteelM);
    eave.position.set(0, eaveY, bz);
    house.add(eave);
    const eaveGold = new THREE.Mesh(new THREE.BoxGeometry(platLen + 0.45, 0.08, 0.34), brassM);
    eaveGold.position.set(0, eaveY + 0.16, bz);
    house.add(eaveGold);
  }

  const stationRoof = new THREE.Mesh(makeHipRoofGeo(1.1), roofM);
  stationRoof.scale.set(platLen + 1.0, 1.0, canopySpanZ + 1.15);
  stationRoof.position.set(0, eaveY + 0.2 + 0.55, canopyCenterZ);
  stationRoof.castShadow = true;
  house.add(stationRoof);

  for (const lx of [-6.75, -2.25, 2.25, 6.75]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), warmLampM);
    lamp.position.set(lx, girderY - 0.24, canopyCenterZ);
    house.add(lamp);
  }
  glow(house, 0, girderY - 0.3, canopyCenterZ, 6.2, gGold);

  const boardSign = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.05, 0.12), boardSignM);
  boardSign.position.set(0, girderY - 0.58, canopyBackZ - 0.18);
  house.add(boardSign);

  // =========================================================================
  // 2. MONUMENTAL TWIN FLANKING MARANAO SKY-WINCH PORTAL TOWERS & OVERHEAD WINCH BRIDGE
  //    Carries the overhead high-oval track spine cleanly across the 15.6m boarding zone
  //    at y = 12.60m without any columns interrupting the 4 open-sky vertical drop bays!
  // =========================================================================
  const skyRailY = 12.6;
  const overheadBridgeY = skyRailY + 1.12; // Sits flush above the 0.54x0.48m box-girder spine!

  for (const sideX of [-9.9, 9.9]) {
    const towerZ = dropZ - 2.35; // Positioned neatly inward (North) of the vertical drop shaft -> 0 wing clash!
    const [twx, twz] = toWorld(sideX, towerZ);
    const gy = groundY(twx, twz);
    const baseLocalY = gy - house.position.y;
    const h = overheadBridgeY - baseLocalY;

    // Stepped warm San Pedro limestone pier + champagne-gold collar
    const pLow = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 1.12, 0.56, 8), plinthM);
    pLow.position.set(sideX, baseLocalY + 0.28, towerZ);
    pLow.receiveShadow = true;
    house.add(pLow);
    const pUp = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.88, 0.44, 8), plinthM);
    pUp.position.set(sideX, baseLocalY + 0.78, towerZ);
    pUp.receiveShadow = true;
    house.add(pUp);
    const collarG = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.58, 0.24, 12), brassM);
    collarG.position.set(sideX, baseLocalY + 1.14, towerZ);
    house.add(collarG);

    // Primary royal-maroon tapered structural portal column
    const colH = h - 1.0;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, colH, 12), structuralSteelM);
    shaft.position.set(sideX, baseLocalY + 1.02 + colH * 0.5, towerZ);
    shaft.castShadow = true;
    house.add(shaft);
    for (const frac of [0.34, 0.66]) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.14, 12), brassM);
      ring.position.set(sideX, baseLocalY + 1.02 + colH * frac, towerZ);
      house.add(ring);
    }

    // Graceful raked rear A-frame buttress leg angled inward (-2.2m North) for rock-solid lateral rigidity
    const rearZ = towerZ - 2.2;
    const [rwx, rwz] = toWorld(sideX, rearZ);
    const rGy = groundY(rwx, rwz);
    const rLocalY = rGy - house.position.y;
    const rearTopY = baseLocalY + h * 0.78;
    const rPier = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.68, 0.68, 8), plinthM);
    rPier.position.set(sideX, rLocalY + 0.34, rearZ);
    rPier.receiveShadow = true;
    house.add(rPier);
    const rTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.16, 10), brassM);
    rTrim.position.set(sideX, rLocalY + 0.74, rearZ);
    house.add(rTrim);

    const rise = rearTopY - (rLocalY + 0.68);
    const legLen = Math.hypot(rise, 2.2);
    const rearLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, legLen, 10), structuralSteelM);
    rearLeg.position.set(sideX, (rLocalY + 0.68 + rearTopY) * 0.5, (towerZ + rearZ) * 0.5);
    rearLeg.rotation.x = Math.atan2(2.2, rise);
    rearLeg.castShadow = true;
    house.add(rearLeg);

    // Overhead cantilever arm reaching cleanly out to the South straightaway track spine at dropZ
    const armSpan = Math.abs(dropZ - towerZ) + 0.85;
    const armCenterZ = (towerZ + dropZ) * 0.5;
    const cantArm = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, armSpan), structuralSteelM);
    cantArm.position.set(sideX, overheadBridgeY, armCenterZ);
    cantArm.castShadow = true;
    house.add(cantArm);
    const cantCap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, armSpan + 0.08), brassM);
    cantCap.position.set(sideX, overheadBridgeY + 0.25, armCenterZ);
    house.add(cantCap);

    // Diagonal knee-brace + track spine saddle clamp
    const kbDrop = 2.1;
    const kbReach = 1.65;
    const kbLen = Math.hypot(kbDrop, kbReach);
    const kb = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, kbLen, 8), darkSteelM);
    kb.position.set(sideX, overheadBridgeY - kbDrop * 0.5 - 0.08, towerZ + kbReach * 0.5);
    kb.rotation.x = -(Math.PI / 2 + Math.atan2(kbDrop, kbReach));
    house.add(kb);

    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.52, 0.72), darkSteelM);
    saddle.position.set(sideX, overheadBridgeY - 0.28, dropZ);
    house.add(saddle);

    // Ornamental gilded finial lantern crowning both flanking station portal towers
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.05, 6), brassM);
    spire.position.set(sideX, overheadBridgeY + 1.35, towerZ);
    house.add(spire);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), warmLampM);
    orb.position.set(sideX, overheadBridgeY + 0.75, towerZ);
    house.add(orb);
    glow(house, sideX, overheadBridgeY + 0.75, towerZ, 3.8, gGold, true);

    collisionWorld.addCylinder(twx, twz, 0.76, gy, gy + h + 1.5, true);
    collisionWorld.addCylinder(rwx, rwz, 0.52, rGy, rGy + 2.4, true);
  }

  // Overhead Sky-Winch Docking Fascia & 4 Gilded Hoist-Lock Bays mounted cleanly above Bays 1–4 at y = 13.7m!
  const skyFascia = new THREE.Mesh(new THREE.BoxGeometry(19.6, 0.36, 0.72), structuralSteelM);
  skyFascia.position.set(0, overheadBridgeY, dropZ);
  skyFascia.castShadow = true;
  house.add(skyFascia);
  const skyFasciaTrim = new THREE.Mesh(new THREE.BoxGeometry(19.8, 0.09, 0.8), brassM);
  skyFasciaTrim.position.set(0, overheadBridgeY + 0.22, dropZ);
  house.add(skyFasciaTrim);

  // Continuous LED docking-status bar across the overhead Sky-Winch bridge
  const skyStatusBar = new THREE.Mesh(new THREE.BoxGeometry(15.4, 0.1, 0.78), skyBeaconM);
  skyStatusBar.position.set(0, overheadBridgeY - 0.2, dropZ);
  house.add(skyStatusBar);
  const skyBeaconGlow = glow(house, 0, overheadBridgeY - 0.25, dropZ + 0.4, 4.6, gCyan, true);

  // =========================================================================
  // 3. DECK RAILINGS, 4 NUMBERED BOARDING BAYS, MOTORIZED AIR-GATES & GROUND DOCKING CRADLES
  // =========================================================================
  const addDeckRail = (x1: number, z1: number, x2: number, z2: number) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 0.15) return;
    const yaw = Math.atan2(x2 - x1, z2 - z1);
    const rGrp = new THREE.Group();
    rGrp.position.set((x1 + x2) * 0.5, SARIMANOK_DECK_Y, (z1 + z2) * 0.5);
    rGrp.rotation.y = yaw;
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, len), brassM);
    topBar.position.y = 0.96;
    rGrp.add(topBar);
    const midBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, len), steelM);
    midBar.position.y = 0.52;
    rGrp.add(midBar);
    const posts = Math.max(2, Math.round(len / 1.4) + 1);
    for (let i = 0; i < posts; i++) {
      const t = i / (posts - 1) - 0.5;
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.96, 0.07), steelM);
      p.position.set(0, 0.48, t * len);
      rGrp.add(p);
    }
    house.add(rGrp);
  };
  addDeckRail(-9.7, platBackZ - 0.08, -6.05, platBackZ - 0.08);
  addDeckRail(-3.55, platBackZ - 0.08, 1.65, platBackZ - 0.08);
  addDeckRail(4.35, platBackZ - 0.08, 9.7, platBackZ - 0.08);
  addDeckRail(-9.7, platFrontZ + 0.1, -9.7, platBackZ - 0.08);
  addDeckRail(9.7, platFrontZ + 0.1, 9.7, platBackZ - 0.08);

  const airGatePivots: { grp: THREE.Group; openSign: number }[] = [];
  const loadBridges: THREE.Group[] = [];
  const bayGateZ = platFrontZ + 0.2;

  for (let b = 0; b < SARIMANOK_BAY_LOCAL_XS.length; b++) {
    const bx = SARIMANOK_BAY_LOCAL_XS[b];

    // Overhead winch-lock receiver housing directly above each bay on the sky oval
    const lockHousing = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.42, 0.92), darkSteelM);
    lockHousing.position.set(bx, overheadBridgeY - 0.06, dropZ);
    house.add(lockHousing);
    const lockTrim = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.08, 0.98), brassM);
    lockTrim.position.set(bx, overheadBridgeY + 0.18, dropZ);
    house.add(lockTrim);

    // Sculpted Ground Docking Cradle right beneath each bay (locks lowered gliders motionless!)
    const cradleBase = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.08, 0.34, 8), plinthM);
    cradleBase.position.set(bx, 0.38, dropZ);
    cradleBase.receiveShadow = true;
    house.add(cradleBase);
    const cradleGlowRing = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.045, 6, 20), skyBeaconM);
    cradleGlowRing.rotation.x = Math.PI / 2;
    cradleGlowRing.position.set(bx, 0.56, dropZ);
    house.add(cradleGlowRing);
    // Twin padded V-cradle stabilizer arms catching the descending glider keel cleanly
    for (const sgn of [-1, 1]) {
      const padArm = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.22, 0.14), darkSteelM);
      padArm.position.set(bx, 0.72, dropZ + sgn * 0.46);
      padArm.rotation.x = -sgn * 0.34;
      house.add(padArm);
      const padTrim = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.05, 0.16), brassM);
      padTrim.position.set(bx, 0.84, dropZ + sgn * 0.5);
      padTrim.rotation.x = -sgn * 0.34;
      house.add(padTrim);
    }

    // Numbered Bay Sign mounted neatly on the pavilion eave fascia
    const badgeM = new THREE.MeshStandardMaterial({
      map: makeBayBadgeTex(b + 1),
      emissive: 0x3a2a10,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.54, 0.08), badgeM);
    badge.position.set(bx, SARIMANOK_DECK_Y + 2.48, canopyFrontZ + 0.02);
    house.add(badge);

    // Motorized Double-Leaf Glass & Brass Air-Gates
    for (const leafSign of [-1, 1]) {
      const hingeX = bx + leafSign * 1.18;
      const pivot = new THREE.Group();
      pivot.position.set(hingeX, SARIMANOK_DECK_Y, bayGateZ);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.06, 8), brassM);
      post.position.y = 0.53;
      pivot.add(post);

      const leafLen = 1.08;
      const leafOff = -leafSign * (leafLen * 0.5);
      const top = new THREE.Mesh(new THREE.BoxGeometry(leafLen, 0.07, 0.06), brassM);
      top.position.set(leafOff, 0.94, 0);
      pivot.add(top);
      const bot = new THREE.Mesh(new THREE.BoxGeometry(leafLen, 0.07, 0.06), steelM);
      bot.position.set(leafOff, 0.2, 0);
      pivot.add(bot);
      const glassLeaf = new THREE.Mesh(new THREE.BoxGeometry(leafLen - 0.1, 0.68, 0.03), glassM);
      glassLeaf.position.set(leafOff, 0.57, 0);
      pivot.add(glassLeaf);

      house.add(pivot);
      airGatePivots.push({ grp: pivot, openSign: leafSign });
    }

    // Retractable Steel Load Bridge sliding out to meet each grounded Sarimanok glider
    const bridge = new THREE.Group();
    bridge.position.set(bx, SARIMANOK_DECK_Y - 0.05, platFrontZ - 0.04);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.1, 0.72), darkSteelM);
    bridge.add(plate);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.03, 0.12), hazardM);
    trim.position.set(0, 0.055, -0.3);
    bridge.add(trim);
    house.add(bridge);
    loadBridges.push(bridge);
  }
  addDeckRail(-9.65, bayGateZ, -7.95, bayGateZ);
  addDeckRail(-5.55, bayGateZ, -3.45, bayGateZ);
  addDeckRail(-1.05, bayGateZ, 1.05, bayGateZ);
  addDeckRail(3.45, bayGateZ, 5.55, bayGateZ);
  addDeckRail(7.95, bayGateZ, 9.65, bayGateZ);

  // Operator Dispatch Console with Red E-STOP Mushroom Button & Live Status Beacon
  const consoleGrp = new THREE.Group();
  consoleGrp.position.set(8.75, SARIMANOK_DECK_Y, platCenterZ);
  const deskBody = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.98, 0.68), steelM);
  deskBody.position.y = 0.49;
  consoleGrp.add(deskBody);
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.1, 0.76), brassM);
  deskTop.position.set(0, 1.02, 0);
  deskTop.rotation.x = 0.14;
  consoleGrp.add(deskTop);
  const estopCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.05, 10), safetyYellowM);
  estopCollar.position.set(-0.28, 1.07, 0.14);
  consoleGrp.add(estopCollar);
  const estopBtn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.05, 0.06, 10),
    makeLensMat(0xe6192e, 0xb80d1e, 0.9)
  );
  estopBtn.position.set(-0.28, 1.11, 0.14);
  consoleGrp.add(estopBtn);
  const beaconPost = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.68, 8), darkSteelM);
  beaconPost.position.set(0, 1.36, -0.18);
  consoleGrp.add(beaconPost);
  const beaconBulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), statusLampM);
  beaconBulb.position.set(0, 1.74, -0.18);
  consoleGrp.add(beaconBulb);
  house.add(consoleGrp);
  const opGlow = glow(house, 8.75, SARIMANOK_DECK_Y + 1.74, platCenterZ - 0.18, 1.9, gEmer, true);

  // =========================================================================
  // 4. EASY 4-STEP GROUND ENTRY (SE) & EXIT (SW) STAIRS + RIDER HEIGHT CHECK BAR
  // =========================================================================
  const buildEasySteps = (cx: number, width: number) => {
    const stepCount = 4;
    for (let i = 0; i < stepCount; i++) {
      const u = i / stepCount;
      const stepY = SARIMANOK_DECK_Y - 0.14 - u * (SARIMANOK_DECK_Y - 0.24);
      const stepZ = platBackZ + 0.18 + u * 1.15;
      const tread = new THREE.Mesh(new THREE.BoxGeometry(width, 0.16, 0.36), deckTimberM);
      tread.position.set(cx, stepY, stepZ);
      tread.receiveShadow = true;
      house.add(tread);
      const nosing = new THREE.Mesh(new THREE.BoxGeometry(width - 0.04, 0.025, 0.06), safetyYellowM);
      nosing.position.set(cx, stepY + 0.085, stepZ + 0.145);
      house.add(nosing);
    }
    const hyp = Math.hypot(1.3, SARIMANOK_DECK_Y - 0.18);
    const pitch = Math.atan2(SARIMANOK_DECK_Y - 0.18, 1.3);
    for (const sideOff of [-width * 0.5 - 0.05, width * 0.5 + 0.05]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, hyp), brassM);
      rail.position.set(cx + sideOff, SARIMANOK_DECK_Y * 0.5 + 0.88, platBackZ + 0.72);
      rail.rotation.x = pitch;
      house.add(rail);
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, hyp), steelM);
      midRail.position.set(cx + sideOff, SARIMANOK_DECK_Y * 0.5 + 0.48, platBackZ + 0.72);
      midRail.rotation.x = pitch;
      house.add(midRail);
      const botPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.98, 0.08), darkSteelM);
      botPost.position.set(cx + sideOff, 0.62, platBackZ + 1.32);
      house.add(botPost);
    }
  };
  buildEasySteps(3.0, 2.5);
  buildEasySteps(-4.8, 2.3);

  // Rider Minimum Height-Check Bar (1.22m clearance bar beside SE boarding stair entrance)
  const hcGrp = new THREE.Group();
  hcGrp.position.set(4.55, 0.22, platBackZ + 1.38);
  const hcBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.12, 8), darkSteelM);
  hcBase.position.y = 0.06;
  hcGrp.add(hcBase);
  const hcPole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.55, 8), brassM);
  hcPole.position.y = 0.84;
  hcGrp.add(hcPole);
  const hcBar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.09, 0.09), safetyYellowM);
  hcBar.position.set(-0.28, 1.22, 0);
  hcGrp.add(hcBar);
  house.add(hcGrp);

  const baseGy = groundY(sx0, sz0);
  if (Math.abs(baseGy) > 0.02) {
    house.position.y = baseGy;
  }

  let gateOpenT = 0;
  let bridgeExtT = 0;

  const update = (
    t: number,
    dt: number,
    isBoardingStopped: boolean,
    winchState: SarimanokWinchTelemetry
  ) => {
    const targetOpen = isBoardingStopped ? 1 : 0;
    gateOpenT = THREE.MathUtils.damp(gateOpenT, targetOpen, 6.2, dt);
    bridgeExtT = THREE.MathUtils.damp(bridgeExtT, targetOpen, 7.5, dt);

    for (let i = 0; i < airGatePivots.length; i++) {
      const g = airGatePivots[i];
      g.grp.rotation.y = g.openSign * gateOpenT * 1.4;
    }

    const bridgeSlide = bridgeExtT * 0.42;
    for (let i = 0; i < loadBridges.length; i++) {
      loadBridges[i].position.z = platFrontZ - 0.04 - bridgeSlide;
    }

    if (isBoardingStopped) {
      statusLampM.color.setHex(0x38f29c);
      statusLampM.emissive.setHex(0x18e080);
      skyBeaconM.color.setHex(0x38f29c);
      skyBeaconM.emissive.setHex(0x18e080);
      skyBeaconM.emissiveIntensity = 1.9;
      opGlow.scale.setScalar(2.1 + Math.sin(t * 4.5) * 0.25);
      skyBeaconGlow.scale.setScalar(4.8 + Math.sin(t * 4.5) * 0.4);
    } else if (winchState.moving || winchState.aligning) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 9.0);
      statusLampM.color.setHex(0xffc94d);
      statusLampM.emissive.setHex(0xf59e0b);
      skyBeaconM.color.setHex(0xffc94d);
      skyBeaconM.emissive.setHex(0xf59e0b);
      skyBeaconM.emissiveIntensity = 1.1 + pulse * 1.1;
      opGlow.scale.setScalar(1.8 + pulse * 0.5);
      skyBeaconGlow.scale.setScalar(4.2 + pulse * 1.2);
    } else {
      statusLampM.color.setHex(0x45f5c6);
      statusLampM.emissive.setHex(0x10d9a0);
      skyBeaconM.color.setHex(0x45f5c6);
      skyBeaconM.emissive.setHex(0x10d9a0);
      skyBeaconM.emissiveIntensity = 1.3;
      opGlow.scale.setScalar(1.35);
      skyBeaconGlow.scale.setScalar(3.6);
    }
  };

  const markDynamic = () => {
    for (let i = 0; i < airGatePivots.length; i++) markLocalBatchRoot(airGatePivots[i].grp);
    for (let i = 0; i < loadBridges.length; i++) markLocalBatchRoot(loadBridges[i]);
  };

  return { update, markDynamic };
}
