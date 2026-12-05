import * as THREE from 'three';
import { RideId } from '../data/parkData';
import { SARIMANOK_DECK_Y, SARIMANOK_STATION_CENTER, SARIMANOK_STATION_YAW } from './SarimanokStationBuilder';

export interface Waypoint3D {
  x: number;
  y: number;
  z: number;
}

export interface PolylineSample {
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  yaw: number;
  isClimbingStairs: boolean;
}

export interface HopPoseOutput {
  x: number;
  y: number;
  z: number;
  yaw: number;
  hipY: number;
  useSeatedLegs: boolean;
  leftLegX: number;
  rightLegX: number;
  leftLegZ: number;
  rightLegZ: number;
  leftKneeX: number;
  rightKneeX: number;
  leftArmX: number;
  rightArmX: number;
  leftArmZ: number;
  rightArmZ: number;
  leftElbowX: number;
  rightElbowX: number;
  torsoPitch: number;
  torsoRoll: number;
  headPitch: number;
  headYaw: number;
  /** True during the mid-air leap portion (shadow shrinks softly) */
  airborneFactor: number;
}

export interface PlatformStagingSlot {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

// Transform helper for Sarimanok Sky-Station local -> world coordinates
const SAR_COS = Math.cos(SARIMANOK_STATION_YAW);
const SAR_SIN = Math.sin(SARIMANOK_STATION_YAW);
function sarLocalToWorld(lx: number, ly: number, lz: number): Waypoint3D {
  return {
    x: SARIMANOK_STATION_CENTER[0] + lx * SAR_COS + lz * SAR_SIN,
    y: ly,
    z: SARIMANOK_STATION_CENTER[2] - lx * SAR_SIN + lz * SAR_COS,
  };
}
function sarWorldToLocalX(wx: number, wz: number): number {
  const dx = wx - SARIMANOK_STATION_CENTER[0];
  const dz = wz - SARIMANOK_STATION_CENTER[2];
  return dx * SAR_COS - dz * SAR_SIN;
}

// Transform helper for Diwata Rapids Timber Boarding Dock local -> world coordinates
// diwDock at (26.4, 0, -16.0), rotation.y = -1.246
const DIW_COS = Math.cos(-1.246);
const DIW_SIN = Math.sin(-1.246);
function diwLocalToWorld(lx: number, ly: number, lz: number): Waypoint3D {
  return {
    x: 26.4 + lx * DIW_COS + lz * DIW_SIN,
    y: ly,
    z: -16.0 - lx * DIW_SIN + lz * DIW_COS,
  };
}

// Drop Tower curved stairway helper: center (23, 0, -38.5), r = 4.26m
function towerStairPoint(angle: number, y: number, r = 4.24): Waypoint3D {
  return {
    x: 23 + Math.cos(angle) * r,
    y,
    z: -38.5 + Math.sin(angle) * r,
  };
}

/**
 * Elevated platform staging spots right behind each elevated ride's air-gates so NPCs
 * visibly wait on the real boarding deck and immediately hop onto stopped vehicles!
 */
export const ELEVATED_PLATFORM_STAGING: Partial<Record<RideId, readonly PlatformStagingSlot[]>> = {
  bakunawa: [
    // Right behind the Crimson & Gold air-gates on Bakunawa elevated deck (platX = -54.45, platY = 4.30)
    { x: -54.2, y: 4.3, z: -3.55, yaw: -Math.PI / 2 },
    { x: -54.2, y: 4.3, z: -5.15, yaw: -Math.PI / 2 },
  ],
  sarimanok: [
    // Low 4-Bay Railway Switch Boarding Siding right behind the motorized air-gates (y = 1.05m)
    { ...sarLocalToWorld(1.6, SARIMANOK_DECK_Y, 1.45), yaw: Math.PI - SARIMANOK_STATION_YAW },
    { ...sarLocalToWorld(3.0, SARIMANOK_DECK_Y, 1.85), yaw: Math.PI - SARIMANOK_STATION_YAW + 0.35 },
  ],
  gintongsusi: [
    // Top boarding catwalk landing overlooking the docked gondola seats (y = 3.60m)
    { ...towerStairPoint(0.76, 3.62), yaw: Math.atan2(-Math.cos(0.76), -Math.sin(0.76)) },
    { ...towerStairPoint(0.94, 3.62), yaw: Math.atan2(-Math.cos(0.94), -Math.sin(0.94)) },
  ],
};

/**
 * Reference point on each ride's loading deck used to find the physically closest stopped seat.
 */
export function getRideDeckReferencePoint(rideId: RideId): Waypoint3D {
  if (rideId === 'carousel') {
    return { x: 35.6, y: 0.74, z: 14.85 };
  }
  if (rideId === 'diwata') {
    return diwLocalToWorld(0, 1.85, -2.18);
  }
  if (rideId === 'sarimanok') {
    return sarLocalToWorld(1.6, SARIMANOK_DECK_Y, 0.42);
  }
  if (rideId === 'bakunawa') {
    return { x: -55.35, y: 4.3, z: -3.6 };
  }
  // gintongsusi (Drop Tower top catwalk landing)
  return towerStairPoint(0.76, 3.62, 4.12);
}

/**
 * Computes a grounded, obstacle-free 3D boarding path (following real stairs, gangways,
 * and carousel outer walkways — never clipping through pillars or flying through walls!)
 * from a starting position to the exact hop-launch spot right beside `seatPos`.
 */
export function buildRideBoardingWaypoints(
  rideId: RideId,
  start: Waypoint3D,
  seatPos: Waypoint3D,
  fromElevatedDeck = false
): Waypoint3D[] {
  const pts: Waypoint3D[] = [{ x: start.x, y: start.y, z: start.z }];

  if (rideId === 'carousel') {
    // Carousel center (41, 0, 18), turntable deck y = 0.74, outer walkway r = 5.55m, mounts at r = 4.6m
    const cx = 41;
    const cz = 18;
    const deckY = 0.74;
    const entryPt: Waypoint3D = { x: 35.55, y: deckY, z: 14.8 };
    if (!fromElevatedDeck) {
      pts.push({ x: 34.45, y: 0.44, z: 14.15 });
      pts.push(entryPt);
    }

    const startAngle = Math.atan2(
      (fromElevatedDeck ? start.z : entryPt.z) - cz,
      (fromElevatedDeck ? start.x : entryPt.x) - cx
    );
    const seatAngle = Math.atan2(seatPos.z - cz, seatPos.x - cx);
    let delta = seatAngle - startAngle;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;

    // Walk smoothly around the outer perimeter track (r = 5.58m) so guests NEVER clip the central clockwork column
    const arcSteps = Math.max(1, Math.ceil(Math.abs(delta) / 0.42));
    for (let s = 1; s <= arcSteps; s++) {
      const a = startAngle + (delta * s) / arcSteps;
      pts.push({
        x: cx + Math.cos(a) * 5.58,
        y: deckY,
        z: cz + Math.sin(a) * 5.58,
      });
    }
    return pts;
  }

  if (rideId === 'diwata') {
    if (!fromElevatedDeck) {
      pts.push(diwLocalToWorld(0, 0.16, 0.25)); // Arch threshold / gangway foot
      pts.push(diwLocalToWorld(0, 0.98, -0.58)); // Mid sloped timber gangway
      pts.push(diwLocalToWorld(0, 1.85, -1.65)); // Top wooden dock quay
    }
    // Stand right at the waterfront dock edge aligned with the docked raft seat
    const quayEdge = diwLocalToWorld(0, 1.85, -2.18);
    // Nudge slightly along quay toward the specific raft seat while staying firmly on the wooden dock
    const alongX = DIW_COS;
    const alongZ = -DIW_SIN;
    const latOffset = THREE.MathUtils.clamp(
      (seatPos.x - quayEdge.x) * alongX + (seatPos.z - quayEdge.z) * alongZ,
      -1.2,
      1.2
    );
    pts.push({
      x: quayEdge.x + alongX * latOffset,
      y: 1.85,
      z: quayEdge.z + alongZ * latOffset,
    });
    return pts;
  }

  if (rideId === 'sarimanok') {
    const bayLx = THREE.MathUtils.clamp(sarWorldToLocalX(seatPos.x, seatPos.z), -5.0, 5.0);
    if (!fromElevatedDeck) {
      // Walk from ground queue -> easy 4-step SE stairs -> low 4-Bay Boarding Siding deck (y = 1.05m)
      pts.push(sarLocalToWorld(3.0, 0.16, 4.45)); // Approach from SARIMANOK STATION pavilion
      pts.push(sarLocalToWorld(3.0, 0.16, 3.65)); // Foot of easy 4-step SE stairs
      pts.push(sarLocalToWorld(3.0, SARIMANOK_DECK_Y, 2.45)); // Top of steps onto low siding deck
      pts.push(sarLocalToWorld(3.0, SARIMANOK_DECK_Y, 1.45)); // Enter platform walkway behind air-gates
    }
    // Walk neatly along the low siding platform to the exact parked rooster bay, then cross the retractable bridge!
    pts.push(sarLocalToWorld(bayLx, SARIMANOK_DECK_Y, 1.45));
    pts.push(sarLocalToWorld(bayLx, SARIMANOK_DECK_Y, 0.42));
    return pts;
  }

  if (rideId === 'bakunawa') {
    if (!fromElevatedDeck) {
      // Walk from queue -> east stair base -> climb 10 timber steps -> elevated loading platform (platY = 4.30)
      pts.push({ x: -42.5, y: 0.14, z: -4.2 });
      pts.push({ x: -48.85, y: 0.18, z: -5.0 }); // Foot of Bakunawa timber stairs
      pts.push({ x: -51.0, y: 2.22, z: -5.0 }); // Mid staircase
      pts.push({ x: -53.15, y: 4.3, z: -5.0 }); // Top of stairs onto platform
      pts.push({ x: -54.2, y: 4.3, z: THREE.MathUtils.clamp(seatPos.z, -7.8, -2.2) });
    }
    // Step through the Crimson & Gold air-gate right alongside the stopped dragon coaster car!
    pts.push({
      x: -55.35,
      y: 4.3,
      z: THREE.MathUtils.clamp(seatPos.z, -8.2, -1.8),
    });
    return pts;
  }

  // gintongsusi (Drop Tower): climb curved steel-and-brass SW stairway to elevated catwalk landing!
  if (!fromElevatedDeck) {
    pts.push({ x: 20.4, y: 0.24, z: -34.15 }); // Through Golden Key Boarding Arch
    pts.push(towerStairPoint(2.02, 0.36)); // Foot of curved stairway
    pts.push(towerStairPoint(1.66, 1.44)); // Lower curved stair
    pts.push(towerStairPoint(1.3, 2.52)); // Upper curved stair
    pts.push(towerStairPoint(0.96, 3.62)); // Top of stairs onto catwalk
  }
  // Align along the catwalk landing closest to the docked gondola seat
  const seatA = Math.atan2(seatPos.z - -38.5, seatPos.x - 23);
  const clampedA = THREE.MathUtils.clamp(seatA, 0.54, 0.94);
  pts.push(towerStairPoint(clampedA, 3.62, 4.02));
  return pts;
}

/**
 * Computes total Euclidean 3D length of a waypoint polyline.
 */
export function computePolylineLength(pts: readonly Waypoint3D[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x;
    const dy = pts[i].y - pts[i - 1].y;
    const dz = pts[i].z - pts[i - 1].z;
    len += Math.hypot(dx, dy, dz);
  }
  return len;
}

/**
 * Samples a position, tangent direction, facing yaw (+Z forward convention), and stair-climb flag
 * at exact arc-length distance `dist` along a 3D waypoint polyline.
 */
export function samplePolylineAtDistance(
  pts: readonly Waypoint3D[],
  dist: number,
  out: PolylineSample
): boolean {
  if (pts.length === 0) return false;
  if (pts.length === 1) {
    out.x = pts[0].x;
    out.y = pts[0].y;
    out.z = pts[0].z;
    out.dirX = 0;
    out.dirY = 0;
    out.dirZ = 1;
    out.yaw = 0;
    out.isClimbingStairs = false;
    return true;
  }

  let rem = Math.max(0, dist);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const segLen = Math.hypot(dx, dy, dz);
    if (segLen < 1e-5) continue;

    if (rem <= segLen || i === pts.length - 1) {
      const u = Math.min(1, rem / segLen);
      out.x = a.x + dx * u;
      out.y = a.y + dy * u;
      out.z = a.z + dz * u;
      out.dirX = dx / segLen;
      out.dirY = dy / segLen;
      out.dirZ = dz / segLen;
      const horiz = Math.hypot(dx, dz);
      out.yaw = horiz > 1e-4 ? Math.atan2(dx, dz) : out.yaw;
      out.isClimbingStairs = Math.abs(out.dirY) > 0.2;
      return true;
    }
    rem -= segLen;
  }
  return false;
}

function normalizeAng(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function lerpAng(a: number, b: number, t: number): number {
  return a + normalizeAng(b - a) * t;
}

/**
 * Pure, smooth 3-phase articulated "Hop Onto Ride" kinematic pose evaluator (0..1):
 *   0.00 -> 0.18: Crouch anticipation facing the open ride seat (bend knees, pull arms back)
 *   0.18 -> 0.76: Parabolic hop up & over sidewall / carousel saddle with lead-leg swing,
 *                 reaching hands, smooth yaw turn into seat alignment & transition into seated knees
 *   0.76 -> 1.00: Soft cushion bounce settle + pulling down lap bar / harness / gripping reins
 *
 * All leg/arm conventions match ParkCrowdSystem (+Z character forward, hipY ~ 0.82 standing / 0.0 seat).
 */
export function evaluateHopOnRidePose(
  uRaw: number,
  deckPos: Waypoint3D,
  seatPos: Waypoint3D,
  seatYaw: number,
  straddle: boolean,
  out: HopPoseOutput
): void {
  const u = THREE.MathUtils.clamp(uRaw, 0, 1);
  const dx = seatPos.x - deckPos.x;
  const dz = seatPos.z - deckPos.z;
  const faceSeatYaw = dx * dx + dz * dz > 1e-4 ? Math.atan2(dx, dz) : seatYaw;
  const hopApex = straddle ? 0.56 : 0.44;
  // Seated seatPos is already at pelvis/cushion height (~seat root); standing deckPos is at feet (pelvis +0.82)
  const seatFeetEquivY = seatPos.y - 0.45;

  if (u < 0.18) {
    // PHASE 1: Crouch anticipation before hopping in
    const a = u / 0.18;
    const crouch = Math.sin(a * Math.PI * 0.85);
    out.x = deckPos.x;
    out.y = deckPos.y;
    out.z = deckPos.z;
    out.yaw = faceSeatYaw;
    out.hipY = 0.82 - crouch * 0.11;
    out.useSeatedLegs = false;
    out.leftLegX = -crouch * 0.34;
    out.rightLegX = -crouch * 0.28;
    out.leftLegZ = 0;
    out.rightLegZ = 0;
    out.leftKneeX = crouch * 0.62;
    out.rightKneeX = crouch * 0.54;
    out.leftArmX = crouch * 0.38 - 0.12;
    out.rightArmX = crouch * 0.38 - 0.12;
    out.leftArmZ = 0.14 + crouch * 0.1;
    out.rightArmZ = -0.14 - crouch * 0.1;
    out.leftElbowX = -0.35 - crouch * 0.35;
    out.rightElbowX = -0.35 - crouch * 0.35;
    out.torsoPitch = 0.24 * crouch;
    out.torsoRoll = 0;
    out.headPitch = -0.06 * crouch;
    out.headYaw = 0;
    out.airborneFactor = 0;
    return;
  }

  if (u < 0.76) {
    // PHASE 2: Parabolic hop up & over the ride sidewall / creature saddle into the seat!
    const h = (u - 0.18) / 0.58;
    const sh = h * h * (3 - 2 * h);
    const arc = Math.sin(h * Math.PI);

    // Horizontally glide smoothly from platform edge to seat; vertically follow parabolic hop arc
    const baseY = THREE.MathUtils.lerp(deckPos.y, seatFeetEquivY, sh);
    out.x = THREE.MathUtils.lerp(deckPos.x, seatPos.x, sh);
    out.y = baseY + arc * hopApex;
    out.z = THREE.MathUtils.lerp(deckPos.z, seatPos.z, sh);

    // Rotate naturally mid-hop so rider faces forward in the seat by touchdown
    const yawBlend = THREE.MathUtils.smoothstep(h, 0.22, 0.92);
    out.yaw = lerpAng(faceSeatYaw, seatYaw, yawBlend);

    // Smoothly tuck hips from standing (0.72) down to seated cushion height (0.45 above seatFeetEquivY -> seatPos.y)
    out.hipY = THREE.MathUtils.lerp(0.76, 0.45, sh);
    out.useSeatedLegs = h >= 0.54;

    // Lead leg swings high forward & sideways to step cleanly over sidewall / saddle
    const leadLift = Math.sin(THREE.MathUtils.clamp(h * 1.15, 0, 1) * Math.PI);
    const straddleOut = straddle ? 0.28 * sh + 0.28 * arc : 0.05 * sh;
    out.leftLegX = THREE.MathUtils.lerp(-0.32, -1.38, sh) - leadLift * 0.38;
    out.rightLegX = THREE.MathUtils.lerp(-0.26, -1.38, sh) - arc * 0.22;
    out.leftLegZ = -straddleOut;
    out.rightLegZ = straddleOut;
    out.leftKneeX = THREE.MathUtils.lerp(0.55, straddle ? 1.15 : 1.38, sh) + leadLift * 0.32;
    out.rightKneeX = THREE.MathUtils.lerp(0.5, straddle ? 1.15 : 1.38, sh) + arc * 0.22;

    // Both arms reach forward & grasp the lap bar / saddle pole / raft handrail
    out.leftArmX = THREE.MathUtils.lerp(0.2, -1.18, sh) - arc * 0.32;
    out.rightArmX = THREE.MathUtils.lerp(0.2, -1.18, sh) - arc * 0.32;
    out.leftArmZ = 0.22 + arc * 0.14;
    out.rightArmZ = -0.22 - arc * 0.14;
    out.leftElbowX = THREE.MathUtils.lerp(-0.65, -0.92, sh);
    out.rightElbowX = THREE.MathUtils.lerp(-0.65, -0.92, sh);

    out.torsoPitch = 0.22 * arc - 0.05 * sh;
    out.torsoRoll = straddle ? -0.14 * arc : 0.06 * arc;
    out.headPitch = 0.12 * arc;
    out.headYaw = 0;
    out.airborneFactor = arc;
    return;
  }

  // PHASE 3: Soft cushion landing bounce & pulling restraint / gripping reins!
  const b = (u - 0.76) / 0.24;
  const settleBounce = Math.sin(b * Math.PI);
  out.x = seatPos.x;
  out.y = seatFeetEquivY - settleBounce * 0.045;
  out.z = seatPos.z;
  out.yaw = seatYaw;
  out.hipY = 0.45;
  out.useSeatedLegs = true;
  out.leftLegX = -1.38;
  out.rightLegX = -1.38;
  out.leftLegZ = straddle ? -0.28 : -0.05;
  out.rightLegZ = straddle ? 0.28 : 0.05;
  out.leftKneeX = straddle ? 1.15 : 1.38;
  out.rightKneeX = straddle ? 1.15 : 1.38;

  // Reach slightly upward then pull down restraint bar / grip reins calmly
  const pullDown = Math.sin(b * Math.PI);
  out.leftArmX = -0.95 - pullDown * 0.32;
  out.rightArmX = -0.95 - pullDown * 0.32;
  out.leftArmZ = 0.14;
  out.rightArmZ = -0.14;
  out.leftElbowX = -0.92 - pullDown * 0.18;
  out.rightElbowX = -0.92 - pullDown * 0.18;
  out.torsoPitch = -0.05 + settleBounce * 0.07;
  out.torsoRoll = 0;
  out.headPitch = settleBounce * 0.06;
  out.headYaw = Math.sin(b * Math.PI * 1.3) * 0.16;
  out.airborneFactor = 0;
}

/**
 * Pure articulated "Hop Off Ride" kinematic pose evaluator (0..1):
 * Rider pushes off from the seat, hops cleanly over the sidewall onto the exit deck,
 * lands with a soft knee absorption crouch, and stands tall ready to walk away!
 */
export function evaluateHopOffRidePose(
  uRaw: number,
  seatPos: Waypoint3D,
  exitDeckPos: Waypoint3D,
  seatYaw: number,
  straddle: boolean,
  out: HopPoseOutput
): void {
  const u = THREE.MathUtils.clamp(uRaw, 0, 1);
  const dx = exitDeckPos.x - seatPos.x;
  const dz = exitDeckPos.z - seatPos.z;
  const exitYaw = dx * dx + dz * dz > 1e-4 ? Math.atan2(dx, dz) : seatYaw;
  const seatFeetEquivY = seatPos.y - 0.45;

  if (u < 0.72) {
    const h = u / 0.72;
    const sh = h * h * (3 - 2 * h);
    const arc = Math.sin(h * Math.PI);
    out.x = THREE.MathUtils.lerp(seatPos.x, exitDeckPos.x, sh);
    out.y = THREE.MathUtils.lerp(seatFeetEquivY, exitDeckPos.y, sh) + arc * (straddle ? 0.48 : 0.38);
    out.z = THREE.MathUtils.lerp(seatPos.z, exitDeckPos.z, sh);
    out.yaw = lerpAng(seatYaw, exitYaw, THREE.MathUtils.smoothstep(h, 0.08, 0.8));
    out.hipY = THREE.MathUtils.lerp(0.45, 0.76, sh);
    out.useSeatedLegs = h < 0.35;
    out.leftLegX = THREE.MathUtils.lerp(-1.38, -0.25, sh) - arc * 0.3;
    out.rightLegX = THREE.MathUtils.lerp(-1.38, -0.2, sh) - arc * 0.18;
    out.leftLegZ = straddle ? -0.28 * (1 - sh) - 0.2 * arc : 0;
    out.rightLegZ = straddle ? 0.28 * (1 - sh) + 0.2 * arc : 0;
    out.leftKneeX = THREE.MathUtils.lerp(1.3, 0.48, sh);
    out.rightKneeX = THREE.MathUtils.lerp(1.3, 0.45, sh);
    out.leftArmX = THREE.MathUtils.lerp(-0.95, -0.2, sh) - arc * 0.25;
    out.rightArmX = THREE.MathUtils.lerp(-0.95, -0.2, sh) - arc * 0.25;
    out.leftArmZ = 0.16 + arc * 0.18;
    out.rightArmZ = -0.16 - arc * 0.18;
    out.leftElbowX = THREE.MathUtils.lerp(-0.85, -0.35, sh);
    out.rightElbowX = THREE.MathUtils.lerp(-0.85, -0.35, sh);
    out.torsoPitch = 0.18 * arc;
    out.torsoRoll = straddle ? 0.12 * arc : 0;
    out.headPitch = 0.1 * arc;
    out.headYaw = 0;
    out.airborneFactor = arc;
    return;
  }

  // Soft landing knee-bend recovery onto exit deck
  const l = (u - 0.72) / 0.28;
  const crouch = Math.sin((1 - l) * Math.PI * 0.5);
  out.x = exitDeckPos.x;
  out.y = exitDeckPos.y;
  out.z = exitDeckPos.z;
  out.yaw = exitYaw;
  out.hipY = 0.82 - crouch * 0.09;
  out.useSeatedLegs = false;
  out.leftLegX = -crouch * 0.24;
  out.rightLegX = -crouch * 0.22;
  out.leftLegZ = 0;
  out.rightLegZ = 0;
  out.leftKneeX = crouch * 0.48;
  out.rightKneeX = crouch * 0.44;
  out.leftArmX = -0.08 - crouch * 0.15;
  out.rightArmX = -0.08 - crouch * 0.15;
  out.leftArmZ = 0.08 + crouch * 0.1;
  out.rightArmZ = -0.08 - crouch * 0.1;
  out.leftElbowX = -0.2 - crouch * 0.2;
  out.rightElbowX = -0.2 - crouch * 0.2;
  out.torsoPitch = 0.14 * crouch;
  out.torsoRoll = 0;
  out.headPitch = 0.05 * crouch;
  out.headYaw = 0;
  out.airborneFactor = 0;
}
