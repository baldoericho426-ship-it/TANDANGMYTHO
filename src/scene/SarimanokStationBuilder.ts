import * as THREE from 'three';
import { createTextures, mkTex } from './texturesAndShaders';
import { ParkCollisionWorld } from './CollisionSystem';
import { markDynamicSubtree, markLocalBatchRoot } from './SceneOptimizer';

/**
 * Single source of truth for Lipad ng Sarimanok:
 * 1. MAIN HIGH OVAL (`SARIMANOK_TRACK_POINTS`):
 *    Pure, untouched, symmetrical high-altitude elliptical oval soaring evenly at y = 12.60m..13.35m.
 *    Engineered as a real suspended coaster box-girder + twin machined running-rail track with
 *    TWO physical 4.4m open switch bays where motorized swing-beam rail sections physically connect
 *    or disconnect the oval and the separate boarding siding.
 * 2. SEPARATE RAILWAY SWITCH BOARDING SIDING (`createSarimanokSidingData`):
 *    When flight time is up and the switch block is clear, the East Switch Gantry retracts its
 *    mechanical shot-bolt locks, hydraulically swings its 4.4m track beam 16 degrees across a real
 *    1.30m open gap onto the Siding stub, and locks shut so all 4 roosters smoothly trim speed and
 *    glide down to the low 4-Bay Boarding Siding (rail y = 3.25m, deck y = 1.05m). On dispatch, the
 *    West Exit Switch throws & locks first, then pinch-drive tires carry all 4 roosters back up.
 */
export const SARIMANOK_OVAL_ANCHOR: readonly [number, number, number] = [-33.4, 12.6, -31.2];
export const SARIMANOK_STATION_CENTER: readonly [number, number, number] = [-33.4, 3.25, -31.2];
export const SARIMANOK_STATION_YAW = -0.146; // Aligns local -X along station travel vector (-0.9893, 0, -0.1460)
export const SARIMANOK_DECK_Y = 1.05;
export const SARIMANOK_SIDING_LOCAL_Z = -0.6;
export const SARIMANOK_BAY_LOCAL_XS: readonly [number, number, number, number] = [-4.8, -1.6, 1.6, 4.8];

const _SAR_COS = Math.cos(SARIMANOK_STATION_YAW);
const _SAR_SIN = Math.sin(SARIMANOK_STATION_YAW);
const _OVAL_RX = 18.0;
const _OVAL_RZ = 8.2;

function _localToWorld(lx: number, y: number, lz: number): [number, number, number] {
  const wx = SARIMANOK_OVAL_ANCHOR[0] + lx * _SAR_COS + lz * _SAR_SIN;
  const wz = SARIMANOK_OVAL_ANCHOR[2] - lx * _SAR_SIN + lz * _SAR_COS;
  return [wx, y, wz];
}

function _ellipsePt(angleDeg: number): [number, number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  // C-infinity Fourier-rounded racetrack oval: broad 5.1m+ turning radius at East/West ends
  // and sleek, gently arched North/South straightaways (zero sharp pinch or polygonal corners!)
  const lx = -(19.15 * Math.sin(rad) + 1.15 * Math.sin(3 * rad));
  const lz = -_OVAL_RZ + _OVAL_RZ * Math.cos(rad);
  // Subtle, graceful +0.72m symmetric swell — keeps the whole oval proud, high, and smooth!
  const y = 12.6 + 0.72 * (0.5 - 0.5 * Math.cos(rad));
  return _localToWorld(lx, y, lz);
}

export const SARIMANOK_TRACK_POINTS: readonly [number, number, number][] = Array.from(
  { length: 48 },
  (_, i) => _ellipsePt((i / 48) * 360 - 22.5)
);

export interface SwitchBayGeometrySpec {
  heelPoint: THREE.Vector3;
  mainTipPoint: THREE.Vector3;
  sidingTipPoint: THREE.Vector3;
  beamLength: number;
  /** Exact sampled points along the Main Oval from heelPoint -> mainTipPoint for zero-kink curved switch beams */
  beamArcPts: THREE.Vector3[];
}

export interface SarimanokSidingData {
  sidingCurve: THREE.CatmullRomCurve3;
  /** Main oval u where East Entry Switch beam pivots (heel) */
  divergeU: number;
  /** Main oval u where fixed Main Oval resumes after East Switch bay */
  divergeEndU: number;
  /** Main oval u where fixed Main Oval ends entering West Merge Switch bay */
  mergeStartU: number;
  /** Main oval u where West Merge Switch beam pivots (heel) */
  mergeU: number;
  /** Siding curve u where fixed Siding track begins (right at East Siding stub) */
  sidingStartU: number;
  /** Siding curve u where fixed Siding track ends (right at West Siding stub) */
  sidingEndU: number;
  entryBay: SwitchBayGeometrySpec;
  exitBay: SwitchBayGeometrySpec;
  bayUs: readonly [number, number, number, number];
}

export interface SarimanokSwitchTelemetry {
  entryPos: number; // 0 = Main Oval, 1 = Boarding Siding
  entryLock: number; // 0 = Unlocked, 1 = Locked
  entryMoving: boolean;
  exitPos: number; // 0 = Main Oval, 1 = Boarding Siding
  exitLock: number; // 0 = Unlocked, 1 = Locked
  exitMoving: boolean;
}

function findClosestCurveU(curve: THREE.CatmullRomCurve3, target: THREE.Vector3, samples = 420): number {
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
  return bestU;
}

/**
 * Extracts a clean open CatmullRomCurve3 along `[uStart, uEnd]` of `curve`
 * (wrapping smoothly across 1.0 -> 0.0 when `closed && uStart > uEnd`).
 */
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
  /** Optional [uStart, uEnd] open sub-arc (supports wrapped uStart > uEnd on closed curves) */
  subRange?: readonly [number, number];
}

/**
 * Shared real-world suspended coaster / monorail track builder used by BOTH the main high oval
 * (carved cleanly at the two 4.4m open switch bays!) AND the separate switch boarding siding:
 *   - Upper welded structural steel Box-Girder Spine (0.46m W x 0.38m H at y + 0.38m)
 *   - Twin machined steel cylindrical running rails (r = 0.082m at lateral +/- 0.32m, y = 0.0)
 *   - Instanced bolted steel C-yoke cross-tie ribs locking both running rails to the box-girder
 *   - Continuous insulated copper power busbar tucked cleanly under the box-girder spine
 *   - Machined steel Butt-Joint Flange Plates welded onto open ends when `subRange` is used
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

  // 1. Primary Structural Welded Box-Girder Spine
  const spineGeo = buildSweptBoxBeamGeometry(curve, boxSegs, 0.46, 0.38, 0.38, activeClosed);
  const spineMesh = new THREE.Mesh(spineGeo, opts.spineMat);
  spineMesh.castShadow = true;
  grp.add(spineMesh);

  // Upper bolted flange cap along the box-girder top
  const flangeGeo = buildSweptBoxBeamGeometry(curve, boxSegs, 0.56, 0.06, 0.58, activeClosed);
  grp.add(new THREE.Mesh(flangeGeo, opts.yokeMat));

  // 2. Twin Machined Steel Running Rails (Left & Right at +/- 0.32m, smooth 10-sided tubes)
  for (const side of [-1, 1]) {
    const railGeo = buildOffsetRailTube(curve, railSamples, side * gaugeHalf, 0.0, 0.082, 10, activeClosed);
    grp.add(new THREE.Mesh(railGeo, opts.railMat));
  }

  // 3. Continuous Insulated Copper Power Busbar Rail under the box-girder spine
  const busbarGeo = buildSweptBoxBeamGeometry(curve, Math.round(boxSegs * 0.85), 0.11, 0.07, 0.14, activeClosed);
  grp.add(new THREE.Mesh(busbarGeo, opts.busbarMat));

  // 4. Instanced Bolted Steel Cross-Tie Yoke Ribs
  const spacing = opts.yokeSpacingM ?? 1.15;
  const yokeCount = Math.max(8, Math.round(trackLen / spacing));

  const crossTieI = new THREE.InstancedMesh(new THREE.BoxGeometry(gaugeHalf * 2 + 0.14, 0.1, 0.14), opts.yokeMat, yokeCount);
  const sideWebI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.085, 0.34, 0.13), opts.yokeMat, yokeCount * 2);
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
        p.x + rt.x * (side * gaugeHalf) + up.x * 0.14,
        p.y + rt.y * (side * gaugeHalf) + up.y * 0.14,
        p.z + rt.z * (side * gaugeHalf) + up.z * 0.14
      );
      dummy.quaternion.copy(q);
      dummy.updateMatrix();
      sideWebI.setMatrixAt(webIdx++, dummy.matrix);
    }

    if (beaconI && i % 2 === 0 && beaconIdx < beaconI.count) {
      dummy.position.set(p.x + up.x * 0.63, p.y + up.y * 0.63, p.z + up.z * 0.63);
      dummy.quaternion.copy(q);
      dummy.updateMatrix();
      beaconI.setMatrixAt(beaconIdx++, dummy.matrix);
    }
  }

  for (const im of [crossTieI, sideWebI, beaconI]) {
    if (!im) continue;
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    grp.add(im);
  }

  // 5. Machined Steel Butt-Joint Alignment End-Flange Plates at open switch-bay ends!
  if (isSubArc) {
    const endMat = opts.flangeMat ?? opts.yokeMat;
    for (const endU of [0, 1]) {
      curve.getPointAt(endU, p);
      curve.getTangentAt(endU, tan).normalize();
      rt.crossVectors(worldUp, tan);
      if (rt.lengthSq() < 1e-5) rt.set(1, 0, 0);
      else rt.normalize();
      up.crossVectors(tan, rt).normalize();
      m.makeBasis(rt, up, tan);
      q.setFromRotationMatrix(m);

      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.72, 0.12), endMat);
      plate.position.set(p.x + up.x * 0.28, p.y + up.y * 0.28, p.z + up.z * 0.28);
      plate.quaternion.copy(q);
      grp.add(plate);
    }
  }

  return grp;
}

/**
 * Builds the C1-continuous separate railway switch siding curve AND exact open 4.4m switch-bay
 * geometry where the fixed Main Oval stub and fixed Boarding Siding stub sit 1.30m apart so
 * the rigid 4.4m pivoting Switch Track Beam visibly swings 16° across an open gap and mates
 * flush (0.000m) with either stub!
 */
export function createSarimanokSidingData(ovalCurve: THREE.CatmullRomCurve3): SarimanokSidingData {
  const ovalLen = ovalCurve.getLength();
  const switchBayLen = 5.6;
  const duBay = switchBayLen / ovalLen;

  const v = (lx: number, y: number, lz: number) => {
    const [wx, wy, wz] = _localToWorld(lx, y, lz);
    return new THREE.Vector3(wx, wy, wz);
  };
  const ovalCenter = v(0, 12.9, -_OVAL_RZ);
  const worldUp = new THREE.Vector3(0, 1, 0);

  // Diverge off gentle NE shoulder (angleDeg = -146°) and merge back onto gentle NW shoulder (+146°)
  const divHint = _ellipsePt(-146);
  const merHint = _ellipsePt(146);
  const divergeU = findClosestCurveU(ovalCurve, new THREE.Vector3(divHint[0], divHint[1], divHint[2]), 540);
  const mergeU = findClosestCurveU(ovalCurve, new THREE.Vector3(merHint[0], merHint[1], merHint[2]), 540);
  const divergeEndU = (divergeU + duBay) % 1;
  const mergeStartU = (mergeU - duBay + 1) % 1;

  const sampleOvalArc = (uFrom: number, deltaU: number, steps = 10) => {
    const out: THREE.Vector3[] = [];
    for (let k = 0; k <= steps; k++) {
      const u = (((uFrom + (k / steps) * deltaU) % 1) + 1) % 1;
      out.push(ovalCurve.getPointAt(u));
    }
    return out;
  };
  const entryBeamArcPts = sampleOvalArc(divergeU, duBay, 10);
  const exitBeamArcPts = sampleOvalArc(mergeU, -duBay, 10);

  // East Diverge Switch Bay: long 5.6m equal-radius bay with gentle ~10.8° deflection (1.05m clear open gap!)
  const pDivHeel = entryBeamArcPts[0].clone();
  const pDivMainTip = entryBeamArcPts[entryBeamArcPts.length - 1].clone();
  const divBeamLen = pDivHeel.distanceTo(pDivMainTip);
  const divMainDir = pDivMainTip.clone().sub(pDivHeel).normalize();
  const divRt = new THREE.Vector3().crossVectors(worldUp, divMainDir).normalize();
  const divOutSign = pDivMainTip.clone().sub(ovalCenter).dot(divRt) >= 0 ? 1 : -1;
  const pDivSidRaw = pDivMainTip.clone().addScaledVector(divRt, divOutSign * 1.05);
  pDivSidRaw.y -= 0.14;
  // Normalize to exact divBeamLen so the curved pivoting switch beam mates FLUSH (0.000m) on both stubs!
  const divSidDir = pDivSidRaw.sub(pDivHeel).normalize();
  const pDivSidTip = pDivHeel.clone().addScaledVector(divSidDir, divBeamLen);

  // West Merge Switch Bay: long 5.6m equal-radius bay with gentle ~10.8° deflection (1.05m clear open gap!)
  const pMerHeel = exitBeamArcPts[0].clone();
  const pMerMainTip = exitBeamArcPts[exitBeamArcPts.length - 1].clone();
  const merBeamLen = pMerHeel.distanceTo(pMerMainTip);
  const merBackDir = pMerMainTip.clone().sub(pMerHeel).normalize();
  const merRt = new THREE.Vector3().crossVectors(worldUp, merBackDir).normalize();
  const merOutSign = pMerMainTip.clone().sub(ovalCenter).dot(merRt) >= 0 ? 1 : -1;
  const pMerSidRaw = pMerMainTip.clone().addScaledVector(merRt, merOutSign * 1.05);
  pMerSidRaw.y -= 0.14;
  const merSidDir = pMerSidRaw.sub(pMerHeel).normalize();
  const pMerSidTip = pMerHeel.clone().addScaledVector(merSidDir, merBeamLen);

  const sz = SARIMANOK_SIDING_LOCAL_Z;
  const sy = SARIMANOK_STATION_CENTER[1]; // 3.25m rail centerline -> chariot seat flush with 1.05m deck

  // Centripetal C1-continuous railway siding spline sweeping smoothly around the wider racetrack oval!
  const sidingPts: THREE.Vector3[] = [
    pDivHeel.clone(), // 0: Exact East Switch Heel Pivot
    pDivHeel.clone().lerp(pDivSidTip, 0.5), // 1: Exact East Switch Beam Midpoint
    pDivSidTip.clone(), // 2: Exact East Fixed Siding Stub (1.05m outward of Main Oval!)
    v(21.8, 11.4, -10.2), // 3: Sweeping outer NE ease-out shoulder
    v(22.4, 8.75, -4.6), // 4: East engineered descending grade
    v(19.0, 5.9, -0.35), // 5: SE copper magnetic brake approach
    v(13.8, 3.9, -0.1), // 6: Grade transition leveling into station
    v(8.4, sy, sz), // 7: Low Boarding Siding East Entry (dead level y = 3.25m)
    v(4.8, sy, sz), // 8: Bay 3 (Rooster #4)
    v(1.6, sy, sz), // 9: Bay 2 (Rooster #3)
    v(-1.6, sy, sz), // 10: Bay 1 (Rooster #2)
    v(-4.8, sy, sz), // 11: Bay 0 (Lead Rooster #1)
    v(-8.4, sy, sz), // 12: Low Boarding Siding West Dispatch Exit
    v(-13.8, 3.9, -0.1), // 13: Climb transition onto motorized drive-tire ramp
    v(-19.0, 5.9, -0.35), // 14: SW ascending drive-tire grade
    v(-22.4, 8.75, -4.6), // 15: West ascending ramp with anti-rollback ratchet
    v(-21.8, 11.4, -10.2), // 16: Sweeping outer NW level-off approaching West Merge Switch
    pMerSidTip.clone(), // 17: Exact West Fixed Siding Stub (1.05m outward of Main Oval!)
    pMerHeel.clone().lerp(pMerSidTip, 0.5), // 18: Exact West Switch Beam Midpoint
    pMerHeel.clone(), // 19: Exact West Switch Heel Pivot
  ];

  const sidingCurve = new THREE.CatmullRomCurve3(sidingPts, false, 'centripetal');
  const sidingStartU = findClosestCurveU(sidingCurve, pDivSidTip, 480);
  const sidingEndU = findClosestCurveU(sidingCurve, pMerSidTip, 480);

  const bayUs = SARIMANOK_BAY_LOCAL_XS.map((lx) =>
    findClosestCurveU(sidingCurve, v(lx, sy, sz), 360)
  ) as [number, number, number, number];

  return {
    sidingCurve,
    divergeU,
    divergeEndU,
    mergeStartU,
    mergeU,
    sidingStartU,
    sidingEndU,
    entryBay: {
      heelPoint: pDivHeel,
      mainTipPoint: pDivMainTip,
      sidingTipPoint: pDivSidTip,
      beamLength: divBeamLen,
      beamArcPts: entryBeamArcPts,
    },
    exitBay: {
      heelPoint: pMerHeel,
      mainTipPoint: pMerMainTip,
      sidingTipPoint: pMerSidTip,
      beamLength: merBeamLen,
      beamArcPts: exitBeamArcPts,
    },
    bayUs,
  };
}

export interface SarimanokStationContext {
  scene: THREE.Scene;
  curve: THREE.CatmullRomCurve3;
  sidingData: SarimanokSidingData;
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
}

export interface SarimanokStationRuntime {
  update: (
    t: number,
    dt: number,
    isBoardingStopped: boolean,
    switchState: SarimanokSwitchTelemetry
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
    ctx.font = '700 32px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('SARIMANOK BOARDING SIDING', w / 2, 58);
    ctx.fillStyle = '#7CEEFF';
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillText('WAIT FOR RAIL SWITCH · ALL 4 ROOSTERS DOCK HERE', w / 2, 110);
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
  const { scene, sidingData, collisionWorld, tex, groundY, glow, gGold, gCyan, gEmer, regBump } = ctx;
  const { sidingCurve, sidingStartU, sidingEndU, entryBay, exitBay } = sidingData;
  const root = new THREE.Group();
  root.name = 'SarimanokBoardingSystem';
  scene.add(root);

  // =========================================================================
  // REALISTIC STRUCTURAL STEEL, CONCRETE, MACHINED ALLOY & TIMBER MATERIALS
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
  const chromePistonM = new THREE.MeshStandardMaterial({
    color: 0xdde5ef,
    metalness: 0.94,
    roughness: 0.14,
  });
  const brassM = new THREE.MeshStandardMaterial({
    color: 0xe6be5c,
    metalness: 0.85,
    roughness: 0.24,
  });
  const machinedRailM = new THREE.MeshStandardMaterial({
    color: 0xebd9a2,
    metalness: 0.9,
    roughness: 0.2,
  });
  const sidingSpineM = new THREE.MeshStandardMaterial({
    color: 0x561624,
    metalness: 0.66,
    roughness: 0.38,
  });
  const switchBeamSpineM = new THREE.MeshStandardMaterial({
    color: 0x8f2438, // Distinct painted crimson-maroon moving switch beam so riders instantly spot it swinging!
    metalness: 0.72,
    roughness: 0.28,
  });
  const concreteM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.adobePlinth(),
      bumpMap: tex.adobePlinthBump(),
      color: 0x9e9c96,
      roughness: 0.88,
      metalness: 0.04,
    }),
    0.07
  );
  const copperFinM = new THREE.MeshStandardMaterial({
    color: 0xd47238,
    metalness: 0.88,
    roughness: 0.22,
  });
  const safetyYellowM = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    metalness: 0.38,
    roughness: 0.42,
  });
  const rubberTireM = new THREE.MeshStandardMaterial({
    color: 0x1b1d22,
    metalness: 0.06,
    roughness: 0.9,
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

  // Reusable math scratch
  const _p = new THREE.Vector3();
  const _t = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const _rt = new THREE.Vector3();
  const _tUp = new THREE.Vector3();
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _dummy = new THREE.Object3D();

  // =========================================================================
  // 1. REAL ENGINEERED BOX-GIRDER + TWIN-RAIL SEPARATE BOARDING SIDING SPUR
  //    (Physically starts at East Siding Stub and ends at West Siding Stub!)
  // =========================================================================
  const sidingTrackGrp = buildSuspendedBoxRailTrack(sidingCurve, {
    closed: false,
    spineMat: sidingSpineM,
    railMat: machinedRailM,
    yokeMat: darkSteelM,
    busbarMat: copperFinM,
    flangeMat: brassM,
    yokeSpacingM: 1.15,
    railGaugeHalf: 0.32,
    subRange: [sidingStartU, sidingEndU],
  });
  root.add(sidingTrackGrp);

  // =========================================================================
  // 1B. 10 KNEE-BRACED TUBULAR STEEL SIDING SUPPORT BENTS WITH CONCRETE FOOTINGS
  // =========================================================================
  const rampSupportUs = [0.095, 0.155, 0.215, 0.28, 0.345, 0.655, 0.72, 0.785, 0.845, 0.905];
  for (const su of rampSupportUs) {
    sidingCurve.getPointAt(su, _p);
    sidingCurve.getTangentAt(su, _t).normalize();
    _rt.crossVectors(_up, _t).normalize();

    const sideOff = 3.05;
    const tx = _p.x + _rt.x * sideOff;
    const tz = _p.z + _rt.z * sideOff;
    const gy = groundY(tx, tz);
    const girderH = Math.max(2.6, _p.y + 0.92 - gy);

    const pGrp = new THREE.Group();
    pGrp.position.set(tx, gy, tz);
    pGrp.rotation.y = Math.atan2(_rt.x, _rt.z);

    const concretePier = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.68, 0.62, 8), concreteM);
    concretePier.position.y = 0.31;
    concretePier.receiveShadow = true;
    pGrp.add(concretePier);
    const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.08, 0.92), darkSteelM);
    basePlate.position.y = 0.64;
    pGrp.add(basePlate);
    for (const bx of [-0.34, 0.34]) {
      for (const bz of [-0.34, 0.34]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.12, 6), brassM);
        bolt.position.set(bx, 0.7, bz);
        pGrp.add(bolt);
      }
    }

    const colH = girderH - 0.52;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, colH, 10), structuralSteelM);
    shaft.position.y = 0.68 + colH * 0.5;
    shaft.castShadow = true;
    pGrp.add(shaft);

    const spliceCount = Math.floor(colH / 3.4);
    for (let s = 1; s <= spliceCount; s++) {
      const sy = 0.68 + s * 3.4;
      if (sy < girderH - 1.1) {
        const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.12, 10), darkSteelM);
        flange.position.y = sy;
        pGrp.add(flange);
      }
    }

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, sideOff + 0.56), structuralSteelM);
    arm.position.set(0, girderH, -sideOff * 0.5);
    arm.castShadow = true;
    pGrp.add(arm);
    const armCap = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.07, sideOff + 0.62), darkSteelM);
    armCap.position.set(0, girderH + 0.19, -sideOff * 0.5);
    pGrp.add(armCap);

    if (girderH > 3.2) {
      const braceDrop = Math.min(2.15, girderH - 1.45);
      const braceReach = 1.65;
      const braceLen = Math.hypot(braceDrop, braceReach);
      const kneeBrace = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, braceLen), darkSteelM);
      kneeBrace.position.set(0, girderH - braceDrop * 0.5 - 0.08, -braceReach * 0.5);
      kneeBrace.rotation.x = Math.atan2(braceDrop, braceReach);
      pGrp.add(kneeBrace);
    }

    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.56), darkSteelM);
    saddle.position.set(0, girderH - 0.26, -sideOff);
    pGrp.add(saddle);
    const saddleFlange = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 0.64), brassM);
    saddleFlange.position.set(0, girderH - 0.44, -sideOff);
    pGrp.add(saddleFlange);

    root.add(pGrp);
    collisionWorld.addCylinder(tx, tz, 0.5, gy, gy + girderH + 0.5, true);
  }

  // =========================================================================
  // 1C. WEST CLIMB-RAMP MOTORIZED DRIVE TIRES & ANTI-ROLLBACK RATCHET
  // =========================================================================
  const rampDriveWheels: THREE.Mesh[] = [];
  const climbUnitCount = 8;
  for (let i = 0; i < climbUnitCount; i++) {
    const u = 0.64 + (i / (climbUnitCount - 1)) * 0.25;
    sidingCurve.getPointAt(u, _p);
    sidingCurve.getTangentAt(u, _t).normalize();
    _rt.crossVectors(_up, _t).normalize();
    _tUp.crossVectors(_t, _rt).normalize();
    _m.makeBasis(_rt, _tUp, _t);
    _q.setFromRotationMatrix(_m);

    const driveMod = new THREE.Group();
    driveMod.position.copy(_p);
    driveMod.quaternion.copy(_q);

    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.26, 0.64), darkSteelM);
    housing.position.set(0, 0.72, 0);
    driveMod.add(housing);
    const motorCan = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.36, 8), structuralSteelM);
    motorCan.rotation.z = Math.PI / 2;
    motorCan.position.set(0.5, 0.72, 0);
    driveMod.add(motorCan);

    for (const side of [-1, 1]) {
      const mount = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.14), darkSteelM);
      mount.position.set(side * 0.44, 0.44, 0);
      driveMod.add(mount);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.15, 12), rubberTireM);
      tire.position.set(side * 0.44, 0.18, 0);
      driveMod.add(tire);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.17, 8), brassM);
      hub.position.set(side * 0.44, 0.18, 0);
      driveMod.add(hub);
      rampDriveWheels.push(tire);
    }

    root.add(driveMod);
  }

  const ratchetCount = 32;
  const ratchetI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.11, 0.22), chromePistonM, ratchetCount);
  for (let i = 0; i < ratchetCount; i++) {
    const u = 0.62 + (i / (ratchetCount - 1)) * 0.28;
    sidingCurve.getPointAt(u, _p);
    sidingCurve.getTangentAt(u, _t).normalize();
    _rt.crossVectors(_up, _t).normalize();
    _tUp.crossVectors(_t, _rt).normalize();
    _m.makeBasis(_rt, _tUp, _t);
    _q.setFromRotationMatrix(_m);
    _dummy.position.set(_p.x + _tUp.x * 0.64, _p.y + _tUp.y * 0.64, _p.z + _tUp.z * 0.64);
    _dummy.quaternion.copy(_q);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    ratchetI.setMatrixAt(i, _dummy.matrix);
  }
  ratchetI.instanceMatrix.needsUpdate = true;
  ratchetI.computeBoundingSphere();
  root.add(ratchetI);

  // =========================================================================
  // 2. TWO REAL OPEN-GAP SWING-BEAM SWITCH GANTRY PORTALS WITH SHOT-BOLT LOCKS,
  //    CURVED SLEWING GUIDE I-BEAMS, HYDRAULIC ACTUATORS & 3-ASPECT SIGNALS!
  // =========================================================================
  const buildTrackSwitch = (bay: SwitchBayGeometrySpec) => {
    const pHeel = bay.heelPoint.clone();
    const pMainTip = bay.mainTipPoint.clone();
    const pSidTip = bay.sidingTipPoint.clone();
    const beamLen = bay.beamLength;

    // Build orthonormal frames pointing from Heel -> Main Stub (qMain) and Heel -> Siding Stub (qSiding)
    const dirMain = pMainTip.clone().sub(pHeel).normalize();
    const dirSid = pSidTip.clone().sub(pHeel).normalize();
    const dirMid = dirMain.clone().add(dirSid).normalize();

    const makeDirQuat = (dir: THREE.Vector3) => {
      const rt = new THREE.Vector3().crossVectors(_up, dir).normalize();
      const up = new THREE.Vector3().crossVectors(dir, rt).normalize();
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(rt, up, dir));
    };

    const qMain = makeDirQuat(dirMain);
    const qSiding = makeDirQuat(dirSid);
    const qMid = makeDirQuat(dirMid);

    // Gantry root sits at pHeel aligned along the bisector (dirMid) so Main Stub & Siding Stub sit symmetrically!
    const swGrp = new THREE.Group();
    swGrp.position.copy(pHeel);
    swGrp.quaternion.copy(qMid);
    root.add(swGrp);

    const invMid = qMid.clone().invert();
    const localMainTip = pMainTip.clone().sub(pHeel).applyQuaternion(invMid);
    const localSidTip = pSidTip.clone().sub(pHeel).applyQuaternion(invMid);
    const localQMain = invMid.clone().multiply(qMain);
    const localQSiding = invMid.clone().multiply(qSiding);

    const toWorldFromSw = (localV: THREE.Vector3) => localV.clone().applyQuaternion(qMid).add(pHeel);

    // 2A. Twin Heavy Structural Steel Portal Towers straddling the open switch bay near the moving tip!
    const portalSpanHalf = 3.65;
    const bridgeY = 1.62;
    const portalZ = beamLen * 0.84;
    for (const side of [-1, 1]) {
      const px = side * portalSpanHalf;
      const wBase = toWorldFromSw(new THREE.Vector3(px, 0, portalZ));
      const gy = groundY(wBase.x, wBase.z);
      const colBotY = gy - pHeel.y;
      const colH = Math.max(3.5, bridgeY - colBotY);

      const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.72, 0.75, 8), concreteM);
      pier.position.set(px, colBotY + 0.375, portalZ);
      swGrp.add(pier);
      const baseP = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.1, 0.96), darkSteelM);
      baseP.position.set(px, colBotY + 0.78, portalZ);
      swGrp.add(baseP);

      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, colH - 0.75, 10), structuralSteelM);
      col.position.set(px, colBotY + 0.75 + (colH - 0.75) * 0.5, portalZ);
      col.castShadow = true;
      swGrp.add(col);

      for (const frac of [0.33, 0.66]) {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.12, 10), darkSteelM);
        ring.position.set(px, colBotY + colH * frac, portalZ);
        swGrp.add(ring);
      }

      const gusset = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.24, 0.24), darkSteelM);
      gusset.position.set(px - side * 0.55, bridgeY - 0.55, portalZ);
      gusset.rotation.z = side * 0.78;
      swGrp.add(gusset);

      collisionWorld.addCylinder(wBase.x, wBase.z, 0.54, gy, pHeel.y + bridgeY + 1.2, true);
    }

    // 2B. Overhead Switch Gantry Box-Beam Bridge + Steel Maintenance Catwalk & Safety Handrails
    const gantryW = portalSpanHalf * 2 + 0.9;
    const gantryBeam = new THREE.Mesh(new THREE.BoxGeometry(gantryW, 0.44, 0.82), structuralSteelM);
    gantryBeam.position.set(0, bridgeY, portalZ);
    gantryBeam.castShadow = true;
    swGrp.add(gantryBeam);

    const catwalk = new THREE.Mesh(new THREE.BoxGeometry(gantryW - 0.3, 0.08, 1.12), darkSteelM);
    catwalk.position.set(0, bridgeY + 0.26, portalZ);
    swGrp.add(catwalk);
    for (const rz of [-0.52, 0.52]) {
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(gantryW - 0.4, 0.055, 0.055), safetyYellowM);
      topRail.position.set(0, bridgeY + 1.12, portalZ + rz);
      swGrp.add(topRail);
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(gantryW - 0.4, 0.04, 0.04), safetyYellowM);
      midRail.position.set(0, bridgeY + 0.7, portalZ + rz);
      swGrp.add(midRail);
      for (let pi = -3; pi <= 3; pi++) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.86, 0.05), darkSteelM);
        post.position.set(pi * 1.08, bridgeY + 0.7, portalZ + rz);
        swGrp.add(post);
      }
    }

    // Curved Steel Slewing Roller Guide I-Beam spanning cleanly between the Main Stub & Siding Stub!
    const slewArcPts: THREE.Vector3[] = [];
    const slewRadius = beamLen * 0.84;
    for (let s = 0; s <= 12; s++) {
      const frac = s / 12;
      const qS = localQMain.clone().slerp(localQSiding, frac);
      const pt = new THREE.Vector3(0, 0.86, slewRadius).applyQuaternion(qS);
      slewArcPts.push(pt);
    }
    const slewCurve = new THREE.CatmullRomCurve3(slewArcPts, false, 'catmullrom', 0.4);
    const slewRail = new THREE.Mesh(new THREE.TubeGeometry(slewCurve, 24, 0.1, 6, false), darkSteelM);
    swGrp.add(slewRail);
    // Twin vertical drop hangers from overhead gantry bridge down to the curved slewing guide beam
    for (const endPt of [slewArcPts[0], slewArcPts[slewArcPts.length - 1]]) {
      const dropH = Math.max(0.3, bridgeY - endPt.y);
      const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.16, dropH, 0.22), darkSteelM);
      hanger.position.set(endPt.x, endPt.y + dropH * 0.5, endPt.z);
      swGrp.add(hanger);
    }

    // Heavy Bolted Steel Hinge Trunnion Pedestal right at the switch heel pivot (0, 0, 0)
    const trunnionPin = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.88, 12), darkSteelM);
    trunnionPin.position.set(0, 0.64, 0);
    swGrp.add(trunnionPin);
    const trunnionCap = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.12, 12), brassM);
    trunnionCap.position.set(0, 1.1, 0);
    swGrp.add(trunnionCap);

    // 2C. Oval-Curvature-Matched 5.6m Articulated Moving Switch Track Beam!
    // Swept along the exact Main Oval arc (localBeamCurve) so when locked to Main Oval (pos = 0),
    // the switch beam joins BOTH butt-joint flanges with 0.000mm sagitta and 0.000 deg kink!
    const bladePivot = new THREE.Group();
    bladePivot.position.set(0, 0, 0);
    bladePivot.quaternion.copy(localQMain);

    const invMainWorld = qMain.clone().invert();
    const localBeamPts = bay.beamArcPts.map((pt) => pt.clone().sub(pHeel).applyQuaternion(invMainWorld));
    const localBeamCurve = new THREE.CatmullRomCurve3(localBeamPts, false, 'centripetal');

    // Crimson-painted structural curved box-girder spine matching Main Oval curvature identically!
    const swSpine = new THREE.Mesh(
      buildSweptBoxBeamGeometry(localBeamCurve, 22, 0.48, 0.38, 0.38, false),
      switchBeamSpineM
    );
    swSpine.castShadow = true;
    bladePivot.add(swSpine);
    bladePivot.add(
      new THREE.Mesh(buildSweptBoxBeamGeometry(localBeamCurve, 22, 0.58, 0.06, 0.58, false), brassM)
    );
    bladePivot.add(
      new THREE.Mesh(buildSweptBoxBeamGeometry(localBeamCurve, 18, 0.11, 0.07, 0.14, false), copperFinM)
    );

    // Matching twin parallel curved machined steel running rails (+/- 0.32m)
    for (const side of [-1, 1]) {
      bladePivot.add(
        new THREE.Mesh(
          buildOffsetRailTube(localBeamCurve, 18, side * 0.32, 0.0, 0.084, 10, false),
          machinedRailM
        )
      );
    }

    // 5 bolted steel C-yoke cross-ties following the exact curved switch beam frame
    const _bPt = new THREE.Vector3();
    const _bTan = new THREE.Vector3();
    const _bRt = new THREE.Vector3();
    const _bUp = new THREE.Vector3();
    const _bM = new THREE.Matrix4();
    const _bQ = new THREE.Quaternion();
    for (const frac of [0.14, 0.33, 0.52, 0.71, 0.9]) {
      localBeamCurve.getPointAt(frac, _bPt);
      localBeamCurve.getTangentAt(frac, _bTan).normalize();
      _bRt.crossVectors(_up, _bTan).normalize();
      _bUp.crossVectors(_bTan, _bRt).normalize();
      _bM.makeBasis(_bRt, _bUp, _bTan);
      _bQ.setFromRotationMatrix(_bM);

      const yokeGrp = new THREE.Group();
      yokeGrp.position.copy(_bPt);
      yokeGrp.quaternion.copy(_bQ);
      const yokeBar = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.1, 0.14), darkSteelM);
      yokeBar.position.set(0, 0.21, 0);
      yokeGrp.add(yokeBar);
      for (const side of [-1, 1]) {
        const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.34, 0.13), darkSteelM);
        cheek.position.set(side * 0.32, 0.14, 0);
        yokeGrp.add(cheek);
      }
      bladePivot.add(yokeGrp);
    }

    // Machined brass butt-joint end-plate aligned tangentially at the moving tip!
    localBeamCurve.getPointAt(0.99, _bPt);
    localBeamCurve.getTangentAt(0.99, _bTan).normalize();
    _bRt.crossVectors(_up, _bTan).normalize();
    _bUp.crossVectors(_bTan, _bRt).normalize();
    _bM.makeBasis(_bRt, _bUp, _bTan);
    _bQ.setFromRotationMatrix(_bM);
    const tipFlange = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.7, 0.12), brassM);
    tipFlange.position.set(_bPt.x + _bUp.x * 0.28, _bPt.y + _bUp.y * 0.28, _bPt.z + _bUp.z * 0.28);
    tipFlange.quaternion.copy(_bQ);
    bladePivot.add(tipFlange);

    // Upper slewing roller trolley riding smoothly along the curved overhead guide I-beam
    const rollerTrolley = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.28, 0.52), darkSteelM);
    rollerTrolley.position.set(0, 0.72, slewRadius);
    bladePivot.add(rollerTrolley);
    for (const rSide of [-0.22, 0.22]) {
      const slewWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10), safetyYellowM);
      slewWheel.rotation.x = Math.PI / 2;
      slewWheel.position.set(rSide, 0.86, slewRadius);
      bladePivot.add(slewWheel);
    }
    swGrp.add(bladePivot);

    // 2D. Animated Mechanical Shot-Bolt Locking Pins + Fail-Safe Pop-Up Rail End-Stop Guards!
    // Each lock pin retracts BEFORE the beam moves, AND a fail-safe hazard buffer arm automatically
    // deploys across the unaligned open rail end so no vehicle could ever roll off an open stub!
    const buildStubSafetyAssembly = (stubTip: THREE.Vector3, stubQuat: THREE.Quaternion) => {
      const lockGrp = new THREE.Group();
      lockGrp.position.copy(stubTip);
      lockGrp.quaternion.copy(stubQuat);
      // Heavy steel bolt receiver housing bolted onto the fixed stub top
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.42), darkSteelM);
      housing.position.set(0, 0.72, 0.22);
      lockGrp.add(housing);
      // Sliding high-visibility yellow-steel locking bolt that extends forward across the rail seam!
      const boltPin = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.68), safetyYellowM);
      boltPin.position.set(0, 0.72, 0.08);
      lockGrp.add(boltPin);

      // Fail-safe hinged steel wheel-stop buffer arm (swings DOWN across open stub when unaligned, UP clear when locked!)
      const stopPivot = new THREE.Group();
      stopPivot.position.set(0, 0.68, -0.02);
      const stopArm = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.56, 0.1), hazardM);
      stopArm.position.set(0, -0.34, -0.05);
      stopPivot.add(stopArm);
      const stopCap = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.12, 0.14), darkSteelM);
      stopCap.position.set(0, -0.62, -0.05);
      stopPivot.add(stopCap);
      lockGrp.add(stopPivot);

      swGrp.add(lockGrp);
      return { boltPin, stopPivot };
    };
    const mainSafety = buildStubSafetyAssembly(localMainTip, localQMain);
    const sidingSafety = buildStubSafetyAssembly(localSidTip, localQSiding);

    // 2E. Telescoping Hydraulic Throw-Actuator Cylinder + Chrome Piston Rod anchored to Gantry Tower!
    // Physically bridges the fixed hydraulic anchor on the side tower to the moving slewing trolley!
    const actAnchorX = (localSidTip.x >= localMainTip.x ? -1 : 1) * 2.55;
    const actAnchor = new THREE.Vector3(actAnchorX, 0.82, slewRadius);
    const actHousing = new THREE.Group();
    actHousing.position.copy(actAnchor);
    const barrelMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.35, 10), structuralSteelM);
    barrelMesh.rotation.x = Math.PI / 2;
    barrelMesh.position.z = 0.68;
    actHousing.add(barrelMesh);
    const pistonRod = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.0, 8), chromePistonM);
    pistonRod.rotation.x = Math.PI / 2;
    pistonRod.position.z = 1.35;
    actHousing.add(pistonRod);
    swGrp.add(actHousing);

    // 2F. Authentic 3-Aspect Hooded Railroad Signal Mast + Overhead ATP Block-Signal Bar:
    //     Top = Emerald/Cyan (Main Oval Locked & Proven Safe)
    //     Middle = Flashing Red-Amber Warning (Switch Unlocking / Beam In Transit — ATP Hold!)
    //     Bottom = Solid Amber (Boarding Siding Routed & Proven Safe)
    const mainLensM = makeLensMat(0x45f5c6, 0x10d9a0, 1.9);
    const warnLensM = makeLensMat(0x3a1410, 0x180504, 0.12);
    const sideLensM = makeLensMat(0x332610, 0x120d04, 0.15);
    const atpBarM = makeLensMat(0x45f5c6, 0x10d9a0, 1.6);

    const sigX = portalSpanHalf - 0.55;
    const sigMast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 1.85, 8), darkSteelM);
    sigMast.position.set(sigX, bridgeY + 1.15, portalZ);
    swGrp.add(sigMast);
    const sigHoodBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.24, 0.34), darkSteelM);
    sigHoodBox.position.set(sigX, bridgeY + 2.02, portalZ);
    swGrp.add(sigHoodBox);

    // Overhead ATP Block-Signal LED strip across the gantry bridge fascia (instant visual safety readout!)
    const atpBar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 0.88), atpBarM);
    atpBar.position.set(0, bridgeY - 0.24, portalZ);
    swGrp.add(atpBar);

    const upperY = bridgeY + 2.38;
    const midY = bridgeY + 2.02;
    const lowerY = bridgeY + 1.66;
    const upperLens = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), mainLensM);
    upperLens.position.set(sigX, upperY, portalZ);
    swGrp.add(upperLens);
    const midLens = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), warnLensM);
    midLens.position.set(sigX, midY, portalZ);
    swGrp.add(midLens);
    const lowerLens = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), sideLensM);
    lowerLens.position.set(sigX, lowerY, portalZ);
    swGrp.add(lowerLens);
    const halo = glow(swGrp, sigX, upperY, portalZ, 3.0, gCyan, true);

    const _trolleyTmp = new THREE.Vector3();
    const _qTmp = new THREE.Quaternion();
    const _actDirTmp = new THREE.Vector3();
    const _zAxis = new THREE.Vector3(0, 0, 1);

    const applySwitchVisual = (pos: number, lock: number, moving: boolean, t: number) => {
      // 1. Exact Quaternion.slerp of the rigid 5.6m steel switch beam between Main Oval (0) & Siding (1)
      _qTmp.copy(localQMain).slerp(localQSiding, pos);
      bladePivot.quaternion.copy(_qTmp);

      // 2. Mechanical telescoping hydraulic actuator tracks the moving slewing trolley with 0 gap!
      _trolleyTmp.set(0, 0.78, slewRadius).applyQuaternion(_qTmp);
      const dist = actAnchor.distanceTo(_trolleyTmp);
      _actDirTmp.copy(_trolleyTmp).sub(actAnchor).normalize();
      actHousing.quaternion.setFromUnitVectors(_zAxis, _actDirTmp);
      const rodLen = Math.max(0.25, dist - 0.85);
      pistonRod.scale.set(1, 1, rodLen);
      pistonRod.position.z = 0.85 + rodLen * 0.5;

      // 3. Shot-bolt locking pins & Fail-Safe Pop-Up End-Stop Guards!
      const mainLocked = pos < 0.03 ? lock : 0;
      const sideLocked = pos > 0.97 ? lock : 0;
      // z = -0.10 (extended across seam = LOCKED) vs z = +0.34 (retracted inside housing = UNLOCKED)
      mainSafety.boltPin.position.z = THREE.MathUtils.lerp(0.34, -0.1, mainLocked);
      sidingSafety.boltPin.position.z = THREE.MathUtils.lerp(0.34, -0.1, sideLocked);
      // End-stop buffer arm swings UP & clear (-1.62 rad) ONLY when stub is aligned & locked;
      // otherwise swings DOWN (0 rad) directly across the open rail stub as a physical fail-safe bumper!
      mainSafety.stopPivot.rotation.x = -1.62 * mainLocked;
      sidingSafety.stopPivot.rotation.x = -1.62 * sideLocked;

      // 4. 3-Aspect Railroad Signal Head + Overhead ATP Safety Bar
      if (moving) {
        const flash = Math.sin(t * 14.0) > 0;
        mainLensM.color.setHex(0x102a24);
        mainLensM.emissive.setHex(0x04120e);
        mainLensM.emissiveIntensity = 0.12;
        sideLensM.color.setHex(0x332610);
        sideLensM.emissive.setHex(0x120d04);
        sideLensM.emissiveIntensity = 0.12;

        warnLensM.color.setHex(flash ? 0xff4d2e : 0x5c1810);
        warnLensM.emissive.setHex(flash ? 0xff3b1f : 0x260805);
        warnLensM.emissiveIntensity = flash ? 2.4 : 0.25;
        atpBarM.color.setHex(flash ? 0xff4d2e : 0x7a1c12);
        atpBarM.emissive.setHex(flash ? 0xff2b14 : 0x3b0b06);
        atpBarM.emissiveIntensity = flash ? 2.2 : 0.4;
        halo.position.y = midY;
        halo.scale.setScalar(flash ? 4.2 : 1.6);
      } else if (pos > 0.5) {
        mainLensM.color.setHex(0x102a24);
        mainLensM.emissive.setHex(0x04120e);
        mainLensM.emissiveIntensity = 0.12;
        warnLensM.color.setHex(0x3a1410);
        warnLensM.emissive.setHex(0x180504);
        warnLensM.emissiveIntensity = 0.12;
        sideLensM.color.setHex(0xffc94d);
        sideLensM.emissive.setHex(0xf59e0b);
        sideLensM.emissiveIntensity = 2.0;
        atpBarM.color.setHex(0xffc94d);
        atpBarM.emissive.setHex(0xf59e0b);
        atpBarM.emissiveIntensity = 1.6;
        halo.position.y = lowerY;
        halo.scale.setScalar(3.3 + Math.sin(t * 5.0) * 0.25);
      } else {
        mainLensM.color.setHex(0x45f5c6);
        mainLensM.emissive.setHex(0x10d9a0);
        mainLensM.emissiveIntensity = 1.9;
        warnLensM.color.setHex(0x3a1410);
        warnLensM.emissive.setHex(0x180504);
        warnLensM.emissiveIntensity = 0.12;
        sideLensM.color.setHex(0x332610);
        sideLensM.emissive.setHex(0x120d04);
        sideLensM.emissiveIntensity = 0.12;
        atpBarM.color.setHex(0x45f5c6);
        atpBarM.emissive.setHex(0x10d9a0);
        atpBarM.emissiveIntensity = 1.4;
        halo.position.y = upperY;
        halo.scale.setScalar(2.4);
      }
    };

    // Initialize cleanly at Main Oval locked
    applySwitchVisual(0, 1, false, 0);

    return {
      bladePivot,
      actHousing,
      pistonRod,
      mainLockPin: mainSafety.boltPin,
      sidingLockPin: sidingSafety.boltPin,
      mainStopPivot: mainSafety.stopPivot,
      sidingStopPivot: sidingSafety.stopPivot,
      applySwitchVisual,
    };
  };

  const entrySwitch = buildTrackSwitch(entryBay);
  const exitSwitch = buildTrackSwitch(exitBay);

  // =========================================================================
  // 3. LOW GROUND-ACCESSIBLE 4-BAY SARIMANOK BOARDING SIDING STATION (y = 1.05m Deck)
  // =========================================================================
  const house = new THREE.Group();
  const [sx0, sy0, sz0] = SARIMANOK_STATION_CENTER;
  house.position.set(sx0, 0, sz0);
  house.rotation.y = SARIMANOK_STATION_YAW;
  root.add(house);

  const cosY = Math.cos(SARIMANOK_STATION_YAW);
  const sinY = Math.sin(SARIMANOK_STATION_YAW);
  const toWorld = (lx: number, lz: number): [number, number] => [
    sx0 + lx * cosY + lz * sinY,
    sz0 - lx * sinY + lz * cosY,
  ];

  const railZ = SARIMANOK_SIDING_LOCAL_Z;
  const platFrontZ = railZ + 1.08;
  const platBackZ = railZ + 3.05;
  const platCenterZ = (platFrontZ + platBackZ) * 0.5;
  const platDepth = platBackZ - platFrontZ;
  const platLen = 15.6;

  const groundPad = new THREE.Mesh(new THREE.BoxGeometry(platLen + 0.8, 0.22, 4.8), concreteM);
  groundPad.position.set(0, 0.11, railZ + 1.15);
  groundPad.receiveShadow = true;
  house.add(groundPad);

  const deckBase = new THREE.Mesh(new THREE.BoxGeometry(platLen, SARIMANOK_DECK_Y - 0.18, platDepth), plinthM);
  deckBase.position.set(0, (SARIMANOK_DECK_Y - 0.18) * 0.5, platCenterZ);
  deckBase.receiveShadow = true;
  house.add(deckBase);

  const loadDeck = new THREE.Mesh(new THREE.BoxGeometry(platLen + 0.16, 0.2, platDepth + 0.14), deckTimberM);
  loadDeck.position.set(0, SARIMANOK_DECK_Y - 0.1, platCenterZ);
  loadDeck.receiveShadow = true;
  house.add(loadDeck);

  const hazardStrip = new THREE.Mesh(new THREE.BoxGeometry(platLen, 0.04, 0.26), hazardM);
  hazardStrip.position.set(0, SARIMANOK_DECK_Y + 0.015, platFrontZ + 0.14);
  house.add(hazardStrip);

  const bentXs = [-7.2, -3.6, 0, 3.6, 7.2];
  const girderY = sy0 + 1.18;
  const eaveY = sy0 + 1.35;
  for (const bx of bentXs) {
    for (const bz of [railZ - 1.4, platBackZ - 0.12]) {
      const baseP = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.56), darkSteelM);
      baseP.position.set(bx, 0.24, bz);
      house.add(baseP);

      const col = new THREE.Mesh(new THREE.BoxGeometry(0.32, eaveY - 0.2, 0.32), structuralSteelM);
      col.position.set(bx, (eaveY - 0.2) * 0.5 + 0.2, bz);
      col.castShadow = true;
      house.add(col);
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.42), brassM);
      collar.position.set(bx, SARIMANOK_DECK_Y + 0.06, bz);
      house.add(collar);
      const [wx, wz] = toWorld(bx, bz);
      collisionWorld.addCylinder(wx, wz, 0.36, 0, eaveY + 0.3, true);
    }

    const beamSpan = platBackZ - 0.12 - (railZ - 1.4);
    const beamCenterZ = (platBackZ - 0.12 + (railZ - 1.4)) * 0.5;
    const girder = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, beamSpan + 0.5), structuralSteelM);
    girder.position.set(bx, girderY, beamCenterZ);
    girder.castShadow = true;
    house.add(girder);

    for (const sgn of [-1, 1]) {
      const bz = sgn < 0 ? railZ - 1.05 : platBackZ - 0.48;
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.85), darkSteelM);
      brace.position.set(bx, girderY - 0.36, bz);
      brace.rotation.x = sgn * 0.78;
      house.add(brace);
    }

    const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.62, 0.54), darkSteelM);
    hanger.position.set(bx, sy0 + 0.8, railZ);
    house.add(hanger);
  }

  const roofCenterZ = (platBackZ - 0.12 + (railZ - 1.4)) * 0.5;
  for (const bz of [railZ - 1.4, platBackZ - 0.12]) {
    const eave = new THREE.Mesh(new THREE.BoxGeometry(platLen + 0.4, 0.28, 0.32), structuralSteelM);
    eave.position.set(0, eaveY, bz);
    house.add(eave);
    const eaveGold = new THREE.Mesh(new THREE.BoxGeometry(platLen + 0.6, 0.09, 0.38), brassM);
    eaveGold.position.set(0, eaveY + 0.18, bz);
    house.add(eaveGold);
  }
  const stationRoof = new THREE.Mesh(makeHipRoofGeo(1.25), roofM);
  stationRoof.scale.set(platLen + 1.2, 1.0, 5.25);
  stationRoof.position.set(0, eaveY + 0.22 + 0.625, roofCenterZ);
  stationRoof.castShadow = true;
  house.add(stationRoof);

  for (const lx of [-5.2, -1.7, 1.7, 5.2]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), warmLampM);
    lamp.position.set(lx, girderY - 0.28, platCenterZ);
    house.add(lamp);
  }
  glow(house, 0, girderY - 0.35, platCenterZ, 6.4, gGold);

  const boardSign = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.05, 0.12), boardSignM);
  boardSign.position.set(0, girderY - 0.62, platBackZ - 0.28);
  house.add(boardSign);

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
  addDeckRail(-7.7, platBackZ - 0.08, -6.05, platBackZ - 0.08);
  addDeckRail(-3.55, platBackZ - 0.08, 1.65, platBackZ - 0.08);
  addDeckRail(4.35, platBackZ - 0.08, 7.7, platBackZ - 0.08);
  addDeckRail(-7.7, platFrontZ + 0.1, -7.7, platBackZ - 0.08);
  addDeckRail(7.7, platFrontZ + 0.1, 7.7, platBackZ - 0.08);

  // =========================================================================
  // 4. FOUR NUMBERED BOARDING BAYS (MOTORIZED AIR-GATES + RETRACTABLE BRIDGES)
  // =========================================================================
  const airGatePivots: { grp: THREE.Group; openSign: number }[] = [];
  const loadBridges: THREE.Group[] = [];
  const bayGateZ = platFrontZ + 0.22;

  for (let b = 0; b < SARIMANOK_BAY_LOCAL_XS.length; b++) {
    const bx = SARIMANOK_BAY_LOCAL_XS[b];

    const badgeM = new THREE.MeshStandardMaterial({
      map: makeBayBadgeTex(b + 1),
      emissive: 0x3a2a10,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.54, 0.08), badgeM);
    badge.position.set(bx, SARIMANOK_DECK_Y + 2.38, bayGateZ + 0.05);
    house.add(badge);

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

    const bridge = new THREE.Group();
    bridge.position.set(bx, SARIMANOK_DECK_Y - 0.05, platFrontZ - 0.05);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.1, 0.68), darkSteelM);
    bridge.add(plate);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.03, 0.12), hazardM);
    trim.position.set(0, 0.055, -0.28);
    bridge.add(trim);
    house.add(bridge);
    loadBridges.push(bridge);
  }
  addDeckRail(-7.6, bayGateZ, -6.0, bayGateZ);
  addDeckRail(-3.6, bayGateZ, -2.8, bayGateZ);
  addDeckRail(-0.4, bayGateZ, 0.4, bayGateZ);
  addDeckRail(2.8, bayGateZ, 3.6, bayGateZ);
  addDeckRail(6.0, bayGateZ, 7.6, bayGateZ);

  for (const sideSign of [-1, 1]) {
    const guideRail = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.11, 0.12), brassM);
    guideRail.position.set(0, SARIMANOK_DECK_Y - 0.35, railZ + sideSign * 0.62);
    house.add(guideRail);
  }

  const pinchWheels: THREE.Mesh[] = [];
  for (const wx of [-6.0, -2.8, 0.4, 3.6, 6.2]) {
    const motorHousing = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 0.96), darkSteelM);
    motorHousing.position.set(wx, sy0 + 0.68, railZ);
    house.add(motorHousing);
    for (const sideSign of [-1, 1]) {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 12), rubberTireM);
      tire.position.set(wx, sy0 + 0.2, railZ + sideSign * 0.44);
      house.add(tire);
      pinchWheels.push(tire);
    }
  }

  const consoleGrp = new THREE.Group();
  consoleGrp.position.set(6.55, SARIMANOK_DECK_Y, platCenterZ);
  const deskBody = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.98, 0.68), steelM);
  deskBody.position.y = 0.49;
  consoleGrp.add(deskBody);
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.1, 0.76), brassM);
  deskTop.position.set(0, 1.02, 0);
  deskTop.rotation.x = 0.14;
  consoleGrp.add(deskTop);
  const beaconPost = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.68, 8), darkSteelM);
  beaconPost.position.set(0, 1.36, -0.18);
  consoleGrp.add(beaconPost);
  const beaconBulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), statusLampM);
  beaconBulb.position.set(0, 1.74, -0.18);
  consoleGrp.add(beaconBulb);
  house.add(consoleGrp);
  const opGlow = glow(house, 6.55, SARIMANOK_DECK_Y + 1.74, platCenterZ - 0.18, 1.9, gEmer, true);

  // =========================================================================
  // 5. EASY 4-STEP GROUND ENTRY STAIRS (SE) & EXIT STAIRS (SW)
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
    }
    const hyp = Math.hypot(1.3, SARIMANOK_DECK_Y - 0.18);
    const pitch = Math.atan2(SARIMANOK_DECK_Y - 0.18, 1.3);
    for (const sideOff of [-width * 0.5 - 0.05, width * 0.5 + 0.05]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, hyp), brassM);
      rail.position.set(cx + sideOff, SARIMANOK_DECK_Y * 0.5 + 0.88, platBackZ + 0.72);
      rail.rotation.x = pitch;
      house.add(rail);
    }
  };
  buildEasySteps(3.0, 2.5);
  buildEasySteps(-4.8, 2.3);

  // =========================================================================
  // 6. EAST DESCENT COPPER MAGNETIC EDDY-CURRENT BRAKE FINS & BOLTED BRACKETS
  // =========================================================================
  const brakePairs = 14;
  const copperFinI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.28, 0.48), copperFinM, brakePairs * 2);
  const brakeBracketI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.96, 0.1, 0.18), darkSteelM, brakePairs);
  let finIdx = 0;
  for (let i = 0; i < brakePairs; i++) {
    const u = 0.16 + (i / (brakePairs - 1)) * 0.2;
    sidingCurve.getPointAt(u, _p);
    sidingCurve.getTangentAt(u, _t).normalize();
    _rt.crossVectors(_up, _t).normalize();
    _tUp.crossVectors(_t, _rt).normalize();
    _m.makeBasis(_rt, _tUp, _t);
    _q.setFromRotationMatrix(_m);

    _dummy.position.set(_p.x + _tUp.x * 0.34, _p.y + _tUp.y * 0.34, _p.z + _tUp.z * 0.34);
    _dummy.quaternion.copy(_q);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    brakeBracketI.setMatrixAt(i, _dummy.matrix);

    for (const side of [-1, 1]) {
      _dummy.position.set(
        _p.x + _rt.x * side * 0.44 + _tUp.x * 0.16,
        _p.y + _rt.y * side * 0.44 + _tUp.y * 0.16,
        _p.z + _rt.z * side * 0.44 + _tUp.z * 0.16
      );
      _dummy.quaternion.copy(_q);
      _dummy.updateMatrix();
      copperFinI.setMatrixAt(finIdx++, _dummy.matrix);
    }
  }
  for (const im of [copperFinI, brakeBracketI]) {
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    root.add(im);
  }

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
    switchState: SarimanokSwitchTelemetry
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
      loadBridges[i].position.z = platFrontZ - 0.05 - bridgeSlide;
    }

    // 1:1 synchronized mechanical switch beams, hydraulic pistons, shot-bolt lock pins & 3-aspect signals!
    entrySwitch.applySwitchVisual(
      switchState.entryPos,
      switchState.entryLock,
      switchState.entryMoving,
      t
    );
    exitSwitch.applySwitchVisual(
      switchState.exitPos,
      switchState.exitLock,
      switchState.exitMoving,
      t
    );

    if (isBoardingStopped) {
      statusLampM.color.setHex(0x38f29c);
      statusLampM.emissive.setHex(0x18e080);
      opGlow.scale.setScalar(2.1 + Math.sin(t * 4.5) * 0.25);
    } else if (switchState.entryMoving || switchState.exitMoving) {
      statusLampM.color.setHex(0xff5a36);
      statusLampM.emissive.setHex(0xff3b1f);
      opGlow.scale.setScalar(2.0 + Math.sin(t * 10.0) * 0.4);
    } else {
      statusLampM.color.setHex(0xffc94d);
      statusLampM.emissive.setHex(0xf59e0b);
      opGlow.scale.setScalar(1.35);
    }

    const stationWheelSpeed = isBoardingStopped ? 0.0 : 5.2;
    for (let i = 0; i < pinchWheels.length; i++) {
      pinchWheels[i].rotation.y += stationWheelSpeed * dt * (i % 2 === 0 ? 1 : -1);
    }
    const climbWheelSpeed = switchState.exitPos > 0.5 ? 9.5 : 2.2;
    for (let i = 0; i < rampDriveWheels.length; i++) {
      rampDriveWheels[i].rotation.y += climbWheelSpeed * dt * (i % 2 === 0 ? 1 : -1);
    }
  };

  const markDynamic = () => {
    for (let i = 0; i < airGatePivots.length; i++) markLocalBatchRoot(airGatePivots[i].grp);
    for (let i = 0; i < loadBridges.length; i++) markLocalBatchRoot(loadBridges[i]);
    for (const sw of [entrySwitch, exitSwitch]) {
      markLocalBatchRoot(sw.bladePivot);
      markDynamicSubtree(sw.actHousing);
      markDynamicSubtree(sw.pistonRod);
      markDynamicSubtree(sw.mainLockPin);
      markDynamicSubtree(sw.sidingLockPin);
      markLocalBatchRoot(sw.mainStopPivot);
      markLocalBatchRoot(sw.sidingStopPivot);
    }
    for (let i = 0; i < pinchWheels.length; i++) markDynamicSubtree(pinchWheels[i]);
    for (let i = 0; i < rampDriveWheels.length; i++) markDynamicSubtree(rampDriveWheels[i]);
  };

  return { update, markDynamic };
}
