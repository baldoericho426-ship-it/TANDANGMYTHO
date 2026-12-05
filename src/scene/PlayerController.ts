import * as THREE from 'three';
import { RideId } from '../data/parkData';
import { ParkCollisionWorld } from './CollisionSystem';
import {
  createNeutralPlayerPose,
  dampPlayerPose,
  dampValue,
  evaluatePlayerLocomotionPose,
  PlayerPoseChannels,
  shortestAngleDelta,
} from './HumanAnimationKinematics';
import { getDetailedHumanGeometries, getHumanContactShadowMaterial } from './RealisticHumanBuilder';
import { RideSeatPose } from './RidePhysicsSystem';
import {
  PlayerRideActivity,
  RIDE_QUEUE_LIST,
  RideCycleInfo,
  RideQueueStateMachine,
  WalkRideHudState,
} from './RideQueueSystem';
import { SARIMANOK_MASCOT_SPEC } from './SarimanokMascotBuilder';
import { markDynamicSubtree } from './SceneOptimizer';
import {
  buildRideBoardingWaypoints,
  computePolylineLength,
  PolylineSample,
  samplePolylineAtDistance,
  Waypoint3D,
} from './RideBoardingKinematics';

/* ============================================================================
 *  PURE, UNIT-TESTABLE PLAYER PHYSICS, ZONE & INTERACTION MATH
 * ============================================================================ */

export type PlayerCameraMode = 'third' | 'first';

export interface PlayerInputState {
  forward: number; // -1..+1 (W=+1, S=-1)
  strafe: number; // -1..+1 (D=+1, A=-1)
  turnKey: number; // -1..+1 (Q=+1 left, E=-1 right)
  sprint: boolean;
  jumpHeld: boolean;
  jumpJustPressed: boolean;
}

export interface PlayerSimState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number; // Camera heading radians (0 = looking North / -Z)
  pitch: number; // Camera vertical pitch radians
  bodyYaw: number; // Character facing direction
  grounded: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  stamina: number; // 0..100
  staminaExhausted: boolean;
  staminaRegenDelay: number;
  gaitDist: number;
  stepDistAccum: number;
  squashY: number;
  isSprinting: boolean;
}

export interface PlayerStepEvents {
  jumped: boolean;
  landed: boolean;
  footstep: boolean;
  speed: number;
}

export interface NearbyInteractable {
  id: string;
  label: string;
  actionLabel: string;
  kind: 'ride' | 'ticket' | 'feast' | 'mascot' | 'scangate';
  rideId?: RideId;
  laneIndex?: number;
  x: number;
  z: number;
  distance: number;
}

export interface PlayerHudSnapshot {
  zone: string;
  headingLabel: string;
  headingDeg: number;
  stamina: number;
  isSprinting: boolean;
  cameraMode: PlayerCameraMode;
  pointerLocked: boolean;
  nearby: NearbyInteractable | null;
  rideState: WalkRideHudState | null;
}

export const PLAYER_WALK_SPEED = 5.8;
export const PLAYER_SPRINT_SPEED = 10.6;
export const PLAYER_JUMP_SPEED = 7.4;
export const PLAYER_GRAVITY = 21.0;
export const PLAYER_COYOTE_TIME = 0.11;
export const PLAYER_JUMP_BUFFER = 0.12;
export const PLAYER_RADIUS = 0.3;
export const PLAYER_EYE_HEIGHT = 1.62;

export function createInitialPlayerState(x = 0, z = 69.2, yaw = 0): PlayerSimState {
  return {
    x,
    y: 0,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    pitch: -0.06,
    bodyYaw: yaw,
    grounded: true,
    coyoteTimer: PLAYER_COYOTE_TIME,
    jumpBufferTimer: 0,
    stamina: 100,
    staminaExhausted: false,
    staminaRegenDelay: 0,
    gaitDist: 0,
    stepDistAccum: 0,
    squashY: 1,
    isSprinting: false,
  };
}

export function clampCameraPitch(pitch: number, mode: PlayerCameraMode): number {
  const minP = mode === 'first' ? -1.18 : -0.68;
  const maxP = mode === 'first' ? 1.15 : 0.62;
  return Math.max(minP, Math.min(maxP, pitch));
}

export function normalizeAngleDelta(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Computes unit horizontal wish direction in world XZ space from camera yaw.
 * yaw = 0 faces North (-Z); yaw = +PI/2 faces West (-X).
 */
export function computeCameraRelativeWishDir(
  yaw: number,
  forward: number,
  strafe: number
): { wx: number; wz: number; mag: number } {
  const fwdX = -Math.sin(yaw);
  const fwdZ = -Math.cos(yaw);
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  const rx = fwdX * forward + rightX * strafe;
  const rz = fwdZ * forward + rightZ * strafe;
  const len = Math.hypot(rx, rz);
  if (len < 1e-4) return { wx: 0, wz: 0, mag: 0 };
  const inv = 1 / Math.max(1, len);
  return { wx: rx * inv, wz: rz * inv, mag: Math.min(1, len) };
}

/**
 * Advances player locomotion, sprint stamina, jump/coyote/buffer physics,
 * ground clamping, and footstep cadence in pure math (zero allocations).
 */
export function stepPlayerPhysics(
  state: PlayerSimState,
  input: PlayerInputState,
  dt: number,
  groundHeight: number,
  worldBound = 104,
  speedMultiplier = 1
): PlayerStepEvents {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  let jumped = false;
  let landed = false;
  let footstep = false;

  // Optional keyboard yaw turning (Q/E)
  if (Math.abs(input.turnKey) > 0.01) {
    state.yaw += input.turnKey * 2.1 * clampedDt;
  }

  const { wx, wz, mag } = computeCameraRelativeWishDir(state.yaw, input.forward, input.strafe);
  const wantsMove = mag > 0.05;

  // Sprint stamina with exhaustion hysteresis
  const wantsSprint = input.sprint && wantsMove && !state.staminaExhausted;
  if (wantsSprint && state.stamina > 0) {
    state.isSprinting = true;
    state.stamina = Math.max(0, state.stamina - 24 * clampedDt);
    state.staminaRegenDelay = 0.45;
    if (state.stamina <= 0.1) {
      state.staminaExhausted = true;
      state.isSprinting = false;
    }
  } else {
    state.isSprinting = false;
    if (state.staminaRegenDelay > 0) {
      state.staminaRegenDelay = Math.max(0, state.staminaRegenDelay - clampedDt);
    } else {
      state.stamina = Math.min(100, state.stamina + 28 * clampedDt);
      if (state.staminaExhausted && state.stamina >= 25) {
        state.staminaExhausted = false;
      }
    }
  }

  const clampedMult = Math.min(2.0, Math.max(0.5, speedMultiplier));
  const targetSpeed = (state.isSprinting ? PLAYER_SPRINT_SPEED : PLAYER_WALK_SPEED) * clampedMult;
  const targetVx = wx * targetSpeed;
  const targetVz = wz * targetSpeed;

  const accelRate = state.grounded ? (wantsMove ? 14.0 : 12.0) : 5.5;
  const blend = 1 - Math.exp(-accelRate * clampedDt);
  state.vx += (targetVx - state.vx) * blend;
  state.vz += (targetVz - state.vz) * blend;

  // Jump input buffer & coyote time
  if (input.jumpJustPressed) {
    state.jumpBufferTimer = PLAYER_JUMP_BUFFER;
  } else {
    state.jumpBufferTimer = Math.max(0, state.jumpBufferTimer - clampedDt);
  }

  if (state.grounded) {
    state.coyoteTimer = PLAYER_COYOTE_TIME;
  } else {
    state.coyoteTimer = Math.max(0, state.coyoteTimer - clampedDt);
  }

  if (state.jumpBufferTimer > 0 && state.coyoteTimer > 0) {
    state.vy = PLAYER_JUMP_SPEED;
    state.grounded = false;
    state.coyoteTimer = 0;
    state.jumpBufferTimer = 0;
    state.squashY = 1.18;
    jumped = true;
  }

  // Variable jump height cut if Space released early while ascending
  if (!input.jumpHeld && state.vy > 2.6) {
    state.vy *= 1 - Math.min(0.55, 8.5 * clampedDt);
  }

  // Gravity & integration
  state.vy -= PLAYER_GRAVITY * clampedDt;
  state.x += state.vx * clampedDt;
  state.z += state.vz * clampedDt;
  state.y += state.vy * clampedDt;

  // Keep player inside explorable park + parking + highway perimeter
  state.x = Math.max(-worldBound, Math.min(worldBound, state.x));
  state.z = Math.max(-82, Math.min(92, state.z));

  const wasGrounded = state.grounded;
  if (state.y <= groundHeight) {
    state.y = groundHeight;
    if (!wasGrounded && state.vy < -2.2) {
      landed = true;
      state.squashY = 0.82;
    }
    state.vy = 0;
    state.grounded = true;
  } else if (state.y > groundHeight + 0.08) {
    state.grounded = false;
  }

  // Smooth squash-and-stretch recovery
  state.squashY += (1 - state.squashY) * (1 - Math.exp(-14 * clampedDt));

  // Rotate visible character smoothly toward travel direction
  const speed = Math.hypot(state.vx, state.vz);
  if (speed > 0.35) {
    const desiredYaw = Math.atan2(-state.vx, -state.vz);
    const diff = normalizeAngleDelta(desiredYaw - state.bodyYaw);
    state.bodyYaw += diff * (1 - Math.exp(-13 * clampedDt));
  }

  // Distance-synced gait cycle & footstep trigger (zero skating!)
  if (state.grounded && speed > 0.45) {
    const step = speed * clampedDt;
    state.gaitDist += step;
    state.stepDistAccum += step;
    const strideLen = state.isSprinting ? 2.25 : 1.72;
    if (state.stepDistAccum >= strideLen) {
      state.stepDistAccum -= strideLen;
      footstep = true;
    }
  } else {
    state.stepDistAccum = 0;
  }

  return { jumped, landed, footstep, speed };
}

export function resolveParkZoneLabel(x: number, z: number, y = 0): string {
  if (z >= 77 && Math.abs(x) <= 13) return 'PARKWAY VEHICLE SECURITY GATE';
  if (z >= 55 && x < -12) return 'WEST PARKING LOT A';
  if (z >= 55 && x > 12) return 'EAST PARKING LOT B & BUS BAY';
  if (z >= 62.5 && z < 77 && Math.abs(x) <= 13) return 'MAIN SECURITY CHECKPOINT';
  if (z >= 47.5 && z < 62.5 && Math.abs(x) <= 14) return 'TAKILYA TICKET PLAZA';
  if (z >= 39 && z < 47.5 && Math.abs(x) <= 13) return 'WELCOME TO TANDANG MYTHOS ARCH';
  if (Math.hypot(x, z) <= 13.5) {
    return y >= 2.2 ? 'SUNRISE CREST · MEZZANINE SKY-DECK' : 'CENTRAL SUNRISE PLAZA · DAP-AY SUNRISE CREST';
  }
  if (x < -18 && z > 25 && z < 45) return 'TINDAHAN NG AGIMAT & SOUTH EXIT';
  if (x > 18 && z > 25 && z < 45) return 'KLINIKA NG BABAYLAN & INFO HUB';
  if (x < -19 && z > 8 && z <= 25) return 'LAKESIDE BOARDWALK PIER';
  if (x > 16 && z > 4 && z <= 26) return 'GRAND CAROUSEL PLAZA';
  if (x < -14 && z <= 8 && z > -22) return 'TILAOK LABAN SA BAKUNAWA';
  if (x < -8 && z <= -22) return 'LIPAD NG SARIMANOK SKY-STATION';
  if (x >= -8 && x <= 31 && z <= -18) return 'SUNRISE HUB & TORE NG GINTONG SUSI';
  if (x > 16 && z <= 5 && z > -32) return 'AGOS NG DIWATA RAPIDS';
  return 'TANDANG MYTHOS PROMENADE';
}

export function headingToCompass(yaw: number): { label: string; deg: number } {
  // yaw = 0 -> North (0°), yaw = -PI/2 -> East (90°), yaw = PI -> South (180°), yaw = +PI/2 -> West (270°)
  const raw = ((-yaw * 180) / Math.PI) % 360;
  const deg = Math.round((raw + 360) % 360);
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(deg / 45) % 8;
  return { label: dirs[idx], deg };
}

const INTERACT_POINTS: Omit<NearbyInteractable, 'distance'>[] = [
  { id: 'takilya', label: 'Takilya Ticket Booth', actionLabel: 'Open Ticket Counter', kind: 'ticket', x: 0, z: 54.5 },
  {
    id: 'sari',
    label: 'Sari · Little Sarimanok',
    actionLabel: 'Say Hi to Sari!',
    kind: 'mascot',
    x: SARIMANOK_MASCOT_SPEC.x,
    z: SARIMANOK_MASCOT_SPEC.z,
  },
  { id: 'feast', label: 'Dap-ay Feast Hall', actionLabel: 'View Fiesta Menu', kind: 'feast', x: 0, z: 1.8 },
  ...RIDE_QUEUE_LIST.map((spec) => {
    const tail = spec.slots[spec.slots.length - 1];
    const mid = spec.slots[Math.max(0, spec.slots.length - 2)];
    return {
      id: spec.rideId,
      label: spec.name,
      actionLabel: `Line Up · ${spec.shortName}`,
      kind: 'ride' as const,
      rideId: spec.rideId,
      x: (tail[0] + mid[0]) * 0.5,
      z: (tail[1] + mid[1]) * 0.5,
    };
  }),
];

const SCAN_GATE_LANE_XS = [-2.55, -0.85, 0.85, 2.55] as const;

export function findNearbyInteractable(
  x: number,
  z: number,
  maxRange = 10.5,
  isScanGateOpen?: (laneIndex: number) => boolean
): NearbyInteractable | null {
  // Prioritize the nearest optical pass-scanner speed gate when standing directly in front of the turnstile lanes
  if (Math.abs(z - 53.0) <= 2.35 && Math.abs(x) <= 3.65) {
    const laneIdx = Math.max(0, Math.min(3, Math.floor((x + 3.4) / 1.7)));
    if (isScanGateOpen && isScanGateOpen(laneIdx)) {
      return null;
    }
    const laneX = SCAN_GATE_LANE_XS[laneIdx];
    return {
      id: `scangate-${laneIdx + 1}`,
      label: `Pass Scanner · Lane ${laneIdx + 1}`,
      actionLabel: 'Scan Pass to Open',
      kind: 'scangate',
      laneIndex: laneIdx,
      x: laneX,
      z: 53.0,
      distance: Math.hypot(x - laneX, z - 53.0),
    };
  }

  let best: NearbyInteractable | null = null;
  let bestDist = maxRange;
  for (let i = 0; i < INTERACT_POINTS.length; i++) {
    const p = INTERACT_POINTS[i];
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < bestDist) {
      bestDist = d;
      best = { ...p, distance: d };
    }
  }
  return best;
}

/* ============================================================================
 *  3D ARTICULATED PARK EXPLORER CHARACTER + DUAL-MODE CAMERA RUNTIME
 * ============================================================================ */

interface PlayerAvatarRig {
  root: THREE.Group;
  body: THREE.Group;
  upperBody: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftForearm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftCalf: THREE.Group;
  rightCalf: THREE.Group;
  shadow: THREE.Mesh;
}

function buildPlayerAvatar(): PlayerAvatarRig {
  const geo = getDetailedHumanGeometries();
  const root = new THREE.Group();
  root.name = 'PlayableParkExplorer';

  // Soft ground contact shadow disc
  const shadow = new THREE.Mesh(geo.shadowDisc, getHumanContactShadowMaterial());
  shadow.scale.set(1.18, 1, 1.18);
  root.add(shadow);

  const body = new THREE.Group();
  root.add(body);

  // Inner anatomical model rotated 180 deg so local +Z faces player forward (-Z)
  const model = new THREE.Group();
  model.rotation.y = Math.PI;
  body.add(model);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe3b18a, roughness: 0.68 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x7a162b, roughness: 0.56 }); // Tandang Mythos maroon varsity jacket
  const goldTrimMat = new THREE.MeshStandardMaterial({ color: 0xe6be54, roughness: 0.3, metalness: 0.68 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xf7eedc, roughness: 0.76 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e2c44, roughness: 0.8 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf2f4f8, roughness: 0.52 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1c1513, roughness: 0.84 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x151218 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x204d3a, roughness: 0.7 });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x182620, roughness: 0.82 });

  // Sculpted pelvis (anchored at hips) + Articulated Upper-Body Spine Pivot (y = 0.82)
  const pelvis = new THREE.Mesh(geo.pelvis, pantsMat);
  pelvis.position.set(0, 0.82, 0);
  model.add(pelvis);

  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.82, 0);
  model.add(upperBody);

  const torso = new THREE.Mesh(geo.torso, jacketMat);
  torso.position.set(0, 0, 0);
  torso.castShadow = true;
  upperBody.add(torso);

  // Inner cream shirt V-front & varsity collar trim
  const chestTee = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.055, 0.44, 8), shirtMat);
  chestTee.scale.set(1.0, 1.0, 0.42);
  chestTee.position.set(0, 0.27, 0.098);
  upperBody.add(chestTee);

  const collar = new THREE.Mesh(geo.collar, goldTrimMat);
  collar.position.set(0, 0.535, 0.002);
  upperBody.add(collar);

  // Contoured rounded Explorer Daypack on back (-Z in model space = rear of player)
  const backpack = new THREE.Mesh(geo.backpack, packMat);
  backpack.position.set(0, 0.3, -0.175);
  backpack.scale.set(0.95, 0.96, 0.92);
  backpack.castShadow = true;
  upperBody.add(backpack);

  const packClasp = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), goldTrimMat);
  packClasp.scale.set(1.8, 0.7, 0.6);
  packClasp.position.set(0, 0.36, -0.27);
  upperBody.add(packClasp);

  for (const sx of [-0.11, 0.11]) {
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.016, 5, 12, Math.PI * 1.12), strapMat);
    strap.rotation.y = Math.PI / 2;
    strap.rotation.z = -0.35;
    strap.position.set(sx, 0.35, -0.02);
    upperBody.add(strap);
  }

  // Sculpted Anatomical Head + Hair + Curved Maroon & Gold Park Explorer Cap
  const head = new THREE.Group();
  head.position.set(0, 0.715, 0.006);
  upperBody.add(head);

  const skull = new THREE.Mesh(geo.head, skinMat);
  skull.castShadow = true;
  head.add(skull);

  const hair = new THREE.Mesh(geo.hairShort, hairMat);
  head.add(hair);

  // Subtle expressive eyes & brows
  const eyeGeo = new THREE.SphereGeometry(0.013, 6, 5);
  for (const sx of [-0.036, 0.036]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(sx, 0.014, 0.098);
    head.add(eye);
  }

  const capCrown = new THREE.Mesh(geo.capCrown, jacketMat);
  capCrown.position.set(0, 0.022, -0.004);
  head.add(capCrown);

  const capVisor = new THREE.Mesh(geo.capVisor, goldTrimMat);
  capVisor.position.set(0, 0.025, 0.064);
  head.add(capVisor);

  // Articulated 2-Segment Arms (Shoulder -> Upper Arm -> Elbow -> Forearm + Hand)
  const mkArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.196, 0.465, 0);

    const upper = new THREE.Mesh(geo.upperArm, jacketMat);
    upper.castShadow = true;
    shoulder.add(upper);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.01, 5, 10), goldTrimMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.258;
    shoulder.add(cuff);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.268, 0);
    elbow.rotation.x = -0.18;

    const forearm = new THREE.Mesh(geo.forearm, skinMat);
    elbow.add(forearm);

    const hand = new THREE.Mesh(geo.hand, skinMat);
    hand.position.set(0, -0.275, 0.008);
    elbow.add(hand);

    shoulder.add(elbow);
    upperBody.add(shoulder);
    return { shoulder, elbow };
  };
  const leftArmRig = mkArm(-1);
  const rightArmRig = mkArm(1);

  // Articulated 2-Segment Legs (Hip -> Thigh -> Knee -> Calf + Sculpted Sneaker)
  const mkLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, 0.805, 0);

    const thigh = new THREE.Mesh(geo.thigh, pantsMat);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.405, 0);

    const calf = new THREE.Mesh(geo.calf, pantsMat);
    calf.castShadow = true;
    knee.add(calf);

    const shoe = new THREE.Mesh(geo.shoe, shoeMat);
    shoe.position.set(0, -0.365, 0.032);
    knee.add(shoe);

    hip.add(knee);
    model.add(hip);
    return { hip, knee };
  };
  const leftLegRig = mkLeg(-1);
  const rightLegRig = mkLeg(1);

  markDynamicSubtree(root);
  root.visible = false;

  return {
    root,
    body,
    upperBody,
    head,
    leftArm: leftArmRig.shoulder,
    rightArm: rightArmRig.shoulder,
    leftForearm: leftArmRig.elbow,
    rightForearm: rightArmRig.elbow,
    leftLeg: leftLegRig.hip,
    rightLeg: rightLegRig.hip,
    leftCalf: leftLegRig.knee,
    rightCalf: rightLegRig.knee,
    shadow,
  };
}

export interface PlayerControllerCallbacks {
  onHudUpdate: (snapshot: PlayerHudSnapshot) => void;
  onInteract: (target: NearbyInteractable) => void;
  onFootstep?: (sprinting: boolean) => void;
  onJump?: () => void;
  onLand?: () => void;
  isScanGateOpen?: (laneIndex: number) => boolean;
  getRideCycleInfo?: (rideId: RideId) => RideCycleInfo;
  sampleRideSeatPose?: (rideId: RideId, out: RideSeatPose) => boolean;
  onRideQueueWave?: (rideId: RideId, playerStillQueued: boolean) => void;
  onRideActivityChange?: (activity: PlayerRideActivity, rideId: RideId | null) => void;
}

export class PlayerWalkController {
  private scene: THREE.Scene;
  private domElement: HTMLElement;
  private groundY: (x: number, z: number, currentY?: number) => number;
  private collisionWorld: ParkCollisionWorld;
  private cb: PlayerControllerCallbacks;

  private avatar: PlayerAvatarRig;
  private state: PlayerSimState;
  private cameraMode: PlayerCameraMode = 'third';
  private active = false;
  private pointerLocked = false;
  private dragging = false;
  private lastDragX = 0;
  private lastDragY = 0;

  private keys = new Set<string>();
  private jumpQueued = false;
  private touchMove = { x: 0, y: 0, sprint: false };
  private smoothCamPos = new THREE.Vector3();
  private smoothCamLook = new THREE.Vector3();
  private desiredCamPos = new THREE.Vector3();
  private desiredCamLook = new THREE.Vector3();
  private hudAccum = 0;
  private currentNearby: NearbyInteractable | null = null;
  private animElapsed = 0;
  private landingCrouch = 0;
  private prevBodyYaw = 0;
  private smoothTurnRate = 0;
  private curPose: PlayerPoseChannels = createNeutralPlayerPose();
  private targetPose: PlayerPoseChannels = createNeutralPlayerPose();

  // Walk Mode real ride queue & live vehicle riding state
  private rideQueue = new RideQueueStateMachine();
  private currentRideHud: WalkRideHudState | null = null;
  private lastNotifiedRideActivity: PlayerRideActivity = 'walking';
  private rideLookYaw = 0;
  private rideLookPitch = 0;
  private rideCamInitialized = false;
  private rideCamFov = 60;
  private rideCamSmoothUp = new THREE.Vector3(0, 1, 0);
  private rideCamWorldUp = new THREE.Vector3(0, 1, 0);
  private rideCamFwd = new THREE.Vector3();
  private rideCamRight = new THREE.Vector3();
  private rideCamUp = new THREE.Vector3();
  private rideCamQuat = new THREE.Quaternion();
  private rideSeatScratch: RideSeatPose = {
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    forward: new THREE.Vector3(0, 0, -1),
    up: new THREE.Vector3(0, 1, 0),
    thrill: 0,
    brace: 0,
    straddle: false,
    scale: 1,
    camBackDist: 3.3,
    camUpOffset: 1.5,
  };
  private boardingActive = false;
  private boardingClimbStarted = false;
  private boardingClimbStartYaw = 0;
  private boardingStartPos = new THREE.Vector3();
  private boardingDeckPos = new THREE.Vector3();
  private boardingPath: Waypoint3D[] = [];
  private boardingPathLen = 0;
  private boardingPolyScratch: PolylineSample = {
    x: 0,
    y: 0,
    z: 0,
    dirX: 0,
    dirY: 0,
    dirZ: 1,
    yaw: 0,
    isClimbingStairs: false,
  };
  private boardingClimbStartPose: PlayerPoseChannels = createNeutralPlayerPose();
  private boardingStandQuat = new THREE.Quaternion();
  private boardingWalkCamPos = new THREE.Vector3();
  private boardingWalkCamLook = new THREE.Vector3();
  private boardingRideCamPos = new THREE.Vector3();
  private boardingRideCamLook = new THREE.Vector3();

  // Smooth parabolic hop-off disembark transition when a Walk Mode ride completes
  private disembarkActive = false;
  private disembarkProgress = 0;
  private disembarkStartPos = new THREE.Vector3();
  private disembarkEndPos = new THREE.Vector3();
  private disembarkStartQuat = new THREE.Quaternion();
  private disembarkEndYaw = 0;
  private disembarkStartScale = 1;
  private disembarkStraddle = false;

  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onBlurBound: () => void;
  private onPointerLockChangeBound: () => void;
  private onMouseMoveBound: (e: MouseEvent) => void;
  private onMouseDownBound: (e: MouseEvent) => void;
  private onMouseUpBound: () => void;

  constructor(
    scene: THREE.Scene,
    domElement: HTMLElement,
    groundY: (x: number, z: number, currentY?: number) => number,
    collisionWorld: ParkCollisionWorld,
    cb: PlayerControllerCallbacks
  ) {
    this.scene = scene;
    this.domElement = domElement;
    this.groundY = groundY;
    this.collisionWorld = collisionWorld;
    this.cb = cb;

    this.state = createInitialPlayerState(0, 69.2, 0);
    this.state.y = this.groundY(this.state.x, this.state.z, 0);

    this.avatar = buildPlayerAvatar();
    this.scene.add(this.avatar.root);

    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onBlurBound = this.clearInputs.bind(this);
    this.onPointerLockChangeBound = this.handlePointerLockChange.bind(this);
    this.onMouseMoveBound = this.handleMouseMove.bind(this);
    this.onMouseDownBound = this.handleMouseDown.bind(this);
    this.onMouseUpBound = this.handleMouseUp.bind(this);

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener('visibilitychange', this.onBlurBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    this.domElement.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
  }

  public isActive(): boolean {
    return this.active;
  }

  public getPosition(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.state.x, this.state.y + 1.2, this.state.z);
  }

  public setTouchInput(x: number, y: number, sprint: boolean) {
    this.touchMove.x = x;
    this.touchMove.y = y;
    this.touchMove.sprint = sprint;
  }

  public triggerJump() {
    if (!this.active) return;
    this.jumpQueued = true;
  }

  public getActiveRideActivity(): { activity: PlayerRideActivity; rideId: RideId | null } {
    return {
      activity: this.rideQueue.getActivity(),
      rideId: this.rideQueue.getActiveRide(),
    };
  }

  /**
   * Communicates to RidePhysicsSystem which ride must stay halted at 0 km/h while the
   * player is walking & climbing aboard, or which ride has the player waiting #1 in line.
   */
  public getBoardingControl(): { holdRide: RideId | null; waitingFrontRide: RideId | null } {
    const act = this.rideQueue.getActivity();
    const rideId = this.rideQueue.getActiveRide();
    if (!this.active || !rideId) {
      return { holdRide: null, waitingFrontRide: null };
    }
    return {
      holdRide: act === 'boarding' ? rideId : null,
      waitingFrontRide: act === 'queued' && this.rideQueue.getPlayerSlot() === 0 ? rideId : null,
    };
  }

  public joinRideQueue(rideId: RideId) {
    if (!this.active) return;
    if (this.rideQueue.getActivity() !== 'walking') return;
    this.rideQueue.joinQueue(rideId);
    this.rideLookYaw = 0;
    this.rideLookPitch = 0;
    this.rideCamInitialized = false;
    this.boardingActive = false;
    this.boardingClimbStarted = false;
    this.currentNearby = null;
    this.lastNotifiedRideActivity = 'queued';
    const cycle = this.cb.getRideCycleInfo?.(rideId) ?? null;
    const initStep = this.rideQueue.step(0, cycle);
    this.currentRideHud = initStep.hud;
    this.cb.onRideActivityChange?.('queued', rideId);
    this.pushHudSnapshot();
  }

  public leaveRideOrQueue() {
    const exit = this.rideQueue.leaveOrDisembark();
    if (!exit) return;
    this.resetAvatarStandingTransforms();
    this.state.x = exit.x;
    this.state.z = exit.z;
    this.state.y = Math.max(0, this.groundY(exit.x, exit.z, 0));
    this.state.vx = 0;
    this.state.vy = 0;
    this.state.vz = 0;
    this.state.grounded = true;
    this.state.bodyYaw = exit.yaw;
    this.state.yaw = exit.yaw;
    this.state.pitch = -0.06;
    this.prevBodyYaw = exit.yaw;
    this.rideLookYaw = 0;
    this.rideLookPitch = 0;
    this.rideCamInitialized = false;
    this.boardingActive = false;
    this.boardingClimbStarted = false;
    this.disembarkActive = false;
    this.disembarkProgress = 0;
    this.rideCamSmoothUp.set(0, 1, 0);
    this.currentRideHud = null;
    this.lastNotifiedRideActivity = 'walking';
    this.cb.onRideActivityChange?.('walking', null);
    this.computeCameraTargets(this.smoothCamPos, this.smoothCamLook);
    this.currentNearby = findNearbyInteractable(
      this.state.x,
      this.state.z,
      10.5,
      this.cb.isScanGateOpen
    );
    this.pushHudSnapshot();
  }

  private resetAvatarStandingTransforms() {
    this.avatar.root.quaternion.identity();
    this.avatar.root.scale.set(1, 1, 1);
    this.avatar.shadow.visible = true;
    this.avatar.leftLeg.rotation.z = 0;
    this.avatar.rightLeg.rotation.z = 0;
    this.avatar.body.position.y = 0;
  }

  public triggerInteract() {
    if (!this.active) return;
    if (this.rideQueue.getActivity() !== 'walking') return;
    if (!this.currentNearby) return;
    const target = this.currentNearby;
    // Joining a ride queue happens directly inside Walk Mode without dropping Pointer Lock
    if (target.kind === 'ride' && target.rideId) {
      this.joinRideQueue(target.rideId);
      return;
    }
    // Scanning a speed-gate pass happens smoothly in-world without dropping Walk Mode Pointer Lock
    if (target.kind !== 'scangate') {
      this.exitPointerLock();
    }
    this.cb.onInteract(target);
    if (target.kind === 'scangate') {
      this.currentNearby = findNearbyInteractable(
        this.state.x,
        this.state.z,
        10.5,
        this.cb.isScanGateOpen
      );
      this.pushHudSnapshot();
    }
  }

  public toggleCameraView() {
    this.cameraMode = this.cameraMode === 'third' ? 'first' : 'third';
    this.state.pitch = clampCameraPitch(this.state.pitch, this.cameraMode);
    this.avatar.root.visible = this.active && this.cameraMode === 'third';
    if (this.rideQueue.getActivity() === 'riding') {
      this.rideCamInitialized = false;
    } else {
      this.computeCameraTargets(this.smoothCamPos, this.smoothCamLook);
    }
    this.pushHudSnapshot();
  }

  private speedMultiplier = 1;
  private walkFov = 60;

  public setSpeedMultiplier(multiplier: number) {
    this.speedMultiplier = Math.min(2.0, Math.max(0.5, multiplier));
  }

  public setWalkFov(fov: number) {
    this.walkFov = Math.min(86, Math.max(46, fov));
  }

  public setActive(enabled: boolean, camera?: THREE.PerspectiveCamera, spawnAt?: { x: number; z: number; yaw?: number }) {
    this.active = enabled;
    this.clearInputs();

    if (enabled) {
      if (spawnAt) {
        this.state = createInitialPlayerState(spawnAt.x, spawnAt.z, spawnAt.yaw ?? 0);
        this.state.y = this.groundY(this.state.x, this.state.z, 0);
      } else {
        this.state.y = Math.max(this.state.y, this.groundY(this.state.x, this.state.z, this.state.y));
      }
      this.resetAvatarStandingTransforms();
      this.avatar.root.visible = this.cameraMode === 'third';
      this.avatar.root.position.set(this.state.x, this.state.y, this.state.z);
      this.avatar.body.rotation.y = this.state.bodyYaw;

      if (camera) {
        camera.up.set(0, 1, 0);
        camera.fov = this.walkFov;
        this.rideCamFov = this.walkFov;
        camera.updateProjectionMatrix();
        this.computeCameraTargets(this.smoothCamPos, this.smoothCamLook);
        camera.position.copy(this.smoothCamPos);
        camera.lookAt(this.smoothCamLook);
      }
      this.pushHudSnapshot();
    } else {
      if (this.rideQueue.getActivity() !== 'walking') {
        this.leaveRideOrQueue();
      }
      this.avatar.root.visible = false;
      this.exitPointerLock();
    }
  }

  public exitPointerLock() {
    if (document.pointerLockElement === this.domElement) {
      document.exitPointerLock?.();
    }
    this.pointerLocked = false;
    this.dragging = false;
  }

  private clearInputs() {
    this.keys.clear();
    this.jumpQueued = false;
    this.dragging = false;
    this.touchMove.x = 0;
    this.touchMove.y = 0;
    this.touchMove.sprint = false;
  }

  private handlePointerLockChange() {
    this.pointerLocked = document.pointerLockElement === this.domElement;
    if (this.active) {
      this.pushHudSnapshot();
    }
  }

  private handleMouseDown(e: MouseEvent) {
    if (!this.active || e.button !== 0) return;
    this.dragging = true;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
    // Request Pointer Lock cleanly when clicking the 3D viewport in Walk Mode (falls back silently to drag-look if blocked by iframe)
    if (!this.pointerLocked && typeof this.domElement.requestPointerLock === 'function') {
      try {
        const res = this.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            /* Drag-look fallback remains active */
          });
        }
      } catch {
        /* Drag-look fallback remains active */
      }
    }
  }

  private handleMouseUp() {
    this.dragging = false;
  }

  private handleMouseMove(e: MouseEvent) {
    if (!this.active) return;
    let dx = 0;
    let dy = 0;
    if (this.pointerLocked) {
      dx = e.movementX || 0;
      dy = e.movementY || 0;
    } else if (this.dragging) {
      dx = e.clientX - this.lastDragX;
      dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    } else {
      return;
    }

    const sens = this.pointerLocked ? 0.0024 : 0.0042;
    if (this.rideQueue.getActivity() === 'riding') {
      this.rideLookYaw = THREE.MathUtils.clamp(this.rideLookYaw - dx * sens, -1.45, 1.45);
      this.rideLookPitch = THREE.MathUtils.clamp(this.rideLookPitch - dy * sens, -0.58, 0.52);
      return;
    }
    this.state.yaw -= dx * sens;
    this.state.pitch = clampCameraPitch(this.state.pitch - dy * sens, this.cameraMode);
  }

  private handleKeyDown(e: KeyboardEvent) {
    if (!this.active) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

    const code = e.code;
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (code === 'KeyX' && !e.repeat && this.rideQueue.getActivity() !== 'walking') {
      this.leaveRideOrQueue();
      return;
    }
    if (code === 'Space' && !e.repeat && this.rideQueue.getActivity() === 'walking') {
      this.jumpQueued = true;
    }
    if (code === 'KeyV' && !e.repeat) {
      this.toggleCameraView();
      return;
    }
    if ((code === 'KeyE' || code === 'KeyF') && !e.repeat && this.currentNearby && this.rideQueue.getActivity() === 'walking') {
      this.triggerInteract();
      return;
    }
    this.keys.add(code);
  }

  private handleKeyUp(e: KeyboardEvent) {
    this.keys.delete(e.code);
  }

  private computeCameraTargets(posOut: THREE.Vector3, lookOut: THREE.Vector3) {
    const headY = this.state.y + PLAYER_EYE_HEIGHT;
    const sinY = Math.sin(this.state.yaw);
    const cosY = Math.cos(this.state.yaw);
    const cosP = Math.cos(this.state.pitch);
    const sinP = Math.sin(this.state.pitch);

    // Forward view direction unit vector
    const fwdX = -sinY * cosP;
    const fwdY = sinP;
    const fwdZ = -cosY * cosP;

    if (this.cameraMode === 'first') {
      const bob =
        this.state.grounded && Math.hypot(this.state.vx, this.state.vz) > 0.5
          ? Math.sin(this.state.gaitDist * 3.4) * (this.state.isSprinting ? 0.065 : 0.038)
          : 0;
      posOut.set(this.state.x, headY + bob, this.state.z);
      lookOut.set(posOut.x + fwdX * 12, posOut.y + fwdY * 12, posOut.z + fwdZ * 12);
      return;
    }

    // 3rd-person over-the-shoulder camera with solid wall pull-in
    const dist = 4.9;
    const shoulderRight = 0.42;
    const rightX = cosY;
    const rightZ = -sinY;

    const pivotX = this.state.x + rightX * shoulderRight;
    const pivotY = this.state.y + 1.58;
    const pivotZ = this.state.z + rightZ * shoulderRight;

    posOut.set(
      pivotX - fwdX * dist,
      Math.max(this.groundY(pivotX - fwdX * dist, pivotZ - fwdZ * dist, 0) + 0.65, pivotY - fwdY * dist + 0.55),
      pivotZ - fwdZ * dist
    );

    // Pull camera smoothly away from solid park walls/pillars
    const camGround = this.groundY(posOut.x, posOut.z, 0);
    this.collisionWorld.resolveSphere3D(posOut, 0.55, false, camGround + 0.55);

    lookOut.set(pivotX + fwdX * 10, pivotY + fwdY * 10 + 0.1, pivotZ + fwdZ * 10);
  }

  private pushHudSnapshot() {
    const compass = headingToCompass(this.state.yaw);
    this.cb.onHudUpdate({
      zone: resolveParkZoneLabel(this.state.x, this.state.z, this.state.y),
      headingLabel: compass.label,
      headingDeg: compass.deg,
      stamina: Math.round(this.state.stamina),
      isSprinting: this.state.isSprinting,
      cameraMode: this.cameraMode,
      pointerLocked: this.pointerLocked,
      nearby: this.rideQueue.getActivity() === 'walking' ? this.currentNearby : null,
      rideState: this.currentRideHud,
    });
  }

  private updateQueuedOrBoarding(
    safeDt: number,
    dt: number,
    camera: THREE.PerspectiveCamera,
    targetX: number,
    targetZ: number,
    targetYaw: number,
    isBoarding: boolean
  ) {
    this.resetAvatarStandingTransforms();
    this.animElapsed += safeDt;

    // Smoothly walk the explorer into their queue slot (or through the boarding gate)
    const dx = targetX - this.state.x;
    const dz = targetZ - this.state.z;
    const dist = Math.hypot(dx, dz);
    const maxStepSpeed = isBoarding ? 3.1 : 2.55;
    let moveSpeed = 0;

    if (dist > 0.035) {
      const stepDist = Math.min(dist, maxStepSpeed * safeDt);
      const ux = dx / dist;
      const uz = dz / dist;
      this.state.x += ux * stepDist;
      this.state.z += uz * stepDist;
      moveSpeed = stepDist / safeDt;
      this.state.vx = ux * moveSpeed;
      this.state.vz = uz * moveSpeed;

      const walkYaw = Math.atan2(-ux, -uz);
      const yawDiff = normalizeAngleDelta(walkYaw - this.state.bodyYaw);
      this.state.bodyYaw += yawDiff * (1 - Math.exp(-12 * safeDt));

      this.state.gaitDist += stepDist;
      this.state.stepDistAccum += stepDist;
      if (this.state.stepDistAccum >= 1.55) {
        this.state.stepDistAccum -= 1.55;
        this.cb.onFootstep?.(false);
      }
    } else {
      this.state.x = targetX;
      this.state.z = targetZ;
      this.state.vx = 0;
      this.state.vz = 0;
      this.state.stepDistAccum = 0;
      const yawDiff = normalizeAngleDelta(targetYaw - this.state.bodyYaw);
      this.state.bodyYaw += yawDiff * (1 - Math.exp(-7.5 * safeDt));
    }

    this.state.y = Math.max(0, this.groundY(this.state.x, this.state.z, this.state.y));
    this.state.vy = 0;
    this.state.grounded = true;
    this.state.isSprinting = false;
    this.state.stamina = Math.min(100, this.state.stamina + 25 * safeDt);

    const rawTurnRate = shortestAngleDelta(this.prevBodyYaw, this.state.bodyYaw) / safeDt;
    this.prevBodyYaw = this.state.bodyYaw;
    this.smoothTurnRate = dampValue(this.smoothTurnRate, rawTurnRate, 10.0, safeDt);
    const headLookYaw = shortestAngleDelta(this.state.bodyYaw, this.state.yaw);

    evaluatePlayerLocomotionPose(this.targetPose, {
      elapsed: this.animElapsed,
      gaitDist: this.state.gaitDist,
      speed: moveSpeed,
      walkSpeed: PLAYER_WALK_SPEED,
      sprintSpeed: PLAYER_SPRINT_SPEED,
      vy: 0,
      grounded: true,
      isSprinting: false,
      landingCrouch: 0,
      turnRate: this.smoothTurnRate,
      cameraPitch: this.state.pitch,
      headLookYaw,
    });
    dampPlayerPose(this.curPose, this.targetPose, safeDt, true);

    this.avatar.root.visible = this.cameraMode === 'third';
    this.avatar.root.position.set(this.state.x, this.state.y, this.state.z);
    this.avatar.body.rotation.y = this.state.bodyYaw;
    this.avatar.body.scale.set(1, 1, 1);
    this.avatar.body.position.y = this.curPose.pelvisY;
    this.avatar.upperBody.rotation.set(
      this.curPose.spinePitch,
      this.curPose.spineYaw,
      this.curPose.spineRoll,
      'YXZ'
    );
    this.avatar.head.rotation.set(this.curPose.headPitch, this.curPose.headYaw, 0, 'YXZ');
    this.avatar.leftLeg.rotation.x = this.curPose.leftHipX;
    this.avatar.rightLeg.rotation.x = this.curPose.rightHipX;
    this.avatar.leftCalf.rotation.x = this.curPose.leftKneeX;
    this.avatar.rightCalf.rotation.x = this.curPose.rightKneeX;
    this.avatar.leftArm.rotation.set(this.curPose.leftShoulderX, 0, this.curPose.leftShoulderZ);
    this.avatar.rightArm.rotation.set(this.curPose.rightShoulderX, 0, this.curPose.rightShoulderZ);
    this.avatar.leftForearm.rotation.x = this.curPose.leftElbowX;
    this.avatar.rightForearm.rotation.x = this.curPose.rightElbowX;
    this.avatar.shadow.position.y = 0;
    this.avatar.shadow.scale.set(1.18, 1, 1.18);

    // Free look Walk Mode camera around the player while waiting in line
    camera.up.set(0, 1, 0);
    if (Math.abs(camera.fov - this.walkFov) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, this.walkFov, Math.min(1, safeDt * 6));
      camera.updateProjectionMatrix();
    }
    this.computeCameraTargets(this.desiredCamPos, this.desiredCamLook);
    const camLambda = this.cameraMode === 'first' ? 28 : 13;
    const alpha = 1 - Math.exp(-camLambda * Math.min(dt, 0.05));
    this.smoothCamPos.lerp(this.desiredCamPos, alpha);
    this.smoothCamLook.lerp(this.desiredCamLook, alpha);
    camera.position.copy(this.smoothCamPos);
    camera.lookAt(this.smoothCamLook);

    this.hudAccum += dt;
    if (this.hudAccum >= 0.1) {
      this.hudAccum = 0;
      this.currentNearby = null;
      this.pushHudSnapshot();
    }
  }

  /**
   * Full 3-stage line-to-ride boarding animation while the ride is physically stopped at 0 km/h:
   *   Stage 1 (0.00 -> 0.48): Walk with full gait from Slot 0 through the boarding arch right up to the stopped vehicle
   *   Stage 2 (0.48 -> 0.82): Step over the sidewall in a parabolic arc, rotate into seat alignment, and lower into seated pose
   *   Stage 3 (0.82 -> 1.00): Seated calmly inside the stopped vehicle, settling hands onto restraints for seamless departure
   */
  private updateBoardingAnimation(
    safeDt: number,
    dt: number,
    camera: THREE.PerspectiveCamera,
    rideId: RideId,
    boardingProgress: number,
    boardPointX: number,
    boardPointZ: number
  ) {
    this.animElapsed += safeDt;
    const hasSeat = this.cb.sampleRideSeatPose?.(rideId, this.rideSeatScratch) ?? false;
    if (!hasSeat) {
      this.updateQueuedOrBoarding(safeDt, dt, camera, boardPointX, boardPointZ, this.state.bodyYaw, true);
      return;
    }
    const seat = this.rideSeatScratch;

    if (!this.boardingActive) {
      this.boardingActive = true;
      this.boardingClimbStarted = false;
      this.disembarkActive = false;
      this.boardingStartPos.set(this.state.x, this.state.y, this.state.z);
      this.boardingPath = buildRideBoardingWaypoints(
        rideId,
        { x: this.state.x, y: this.state.y, z: this.state.z },
        { x: seat.position.x, y: seat.position.y, z: seat.position.z },
        false
      );
      this.boardingPathLen = computePolylineLength(this.boardingPath);
      const lastPt = this.boardingPath[this.boardingPath.length - 1];
      if (lastPt) {
        this.boardingDeckPos.set(lastPt.x, lastPt.y, lastPt.z);
      } else {
        this.boardingDeckPos.set(boardPointX, this.state.y, boardPointZ);
      }
      this.rideCamSmoothUp.set(0, 1, 0);
    }

    const p = THREE.MathUtils.clamp(boardingProgress, 0, 1);
    const prevX = this.state.x;
    const prevZ = this.state.z;

    if (p < 0.48) {
      // STAGE 1: Grounded stair/gangway/outer-deck walk up beside the stopped vehicle (never clips walls or Carousel column!)
      this.resetAvatarStandingTransforms();
      const t1 = p / 0.48;
      const s = t1 * t1 * (3 - 2 * t1);
      samplePolylineAtDistance(this.boardingPath, s * this.boardingPathLen, this.boardingPolyScratch);

      const nx = this.boardingPolyScratch.x;
      const ny = this.boardingPolyScratch.y;
      const nz = this.boardingPolyScratch.z;

      this.state.x = nx;
      this.state.y = ny;
      this.state.z = nz;

      const stepDx = nx - prevX;
      const stepDz = nz - prevZ;
      const stepDist = Math.hypot(stepDx, stepDz);
      const walkSpeed = Math.min(PLAYER_WALK_SPEED * 1.25, stepDist / safeDt);
      if (stepDist > 0.002) {
        const walkYaw = Math.atan2(-stepDx / stepDist, -stepDz / stepDist);
        const yawDiff = normalizeAngleDelta(walkYaw - this.state.bodyYaw);
        this.state.bodyYaw += yawDiff * (1 - Math.exp(-12 * safeDt));
        this.state.gaitDist += Math.min(stepDist, PLAYER_WALK_SPEED * 1.25 * safeDt);
        this.state.stepDistAccum += Math.min(stepDist, PLAYER_WALK_SPEED * 1.25 * safeDt);
        if (this.state.stepDistAccum >= 1.35) {
          this.state.stepDistAccum -= 1.35;
          this.cb.onFootstep?.(false);
        }
      }

      const rawTurnRate = shortestAngleDelta(this.prevBodyYaw, this.state.bodyYaw) / safeDt;
      this.prevBodyYaw = this.state.bodyYaw;
      this.smoothTurnRate = dampValue(this.smoothTurnRate, rawTurnRate, 10.0, safeDt);

      evaluatePlayerLocomotionPose(this.targetPose, {
        elapsed: this.animElapsed,
        gaitDist: this.state.gaitDist,
        speed: Math.max(1.85, walkSpeed),
        walkSpeed: PLAYER_WALK_SPEED,
        sprintSpeed: PLAYER_SPRINT_SPEED,
        vy: 0,
        grounded: true,
        isSprinting: false,
        landingCrouch: 0,
        turnRate: this.smoothTurnRate,
        cameraPitch: this.state.pitch,
        headLookYaw: 0,
      });
      dampPlayerPose(this.curPose, this.targetPose, safeDt, true);

      this.avatar.root.visible = this.cameraMode === 'third';
      this.avatar.root.position.set(this.state.x, this.state.y, this.state.z);
      this.avatar.body.rotation.y = this.state.bodyYaw;
      this.avatar.body.scale.set(1, 1, 1);
      this.avatar.body.position.y = this.curPose.pelvisY;
      this.avatar.upperBody.rotation.set(
        this.curPose.spinePitch,
        this.curPose.spineYaw,
        this.curPose.spineRoll,
        'YXZ'
      );
      this.avatar.head.rotation.set(this.curPose.headPitch, this.curPose.headYaw, 0, 'YXZ');
      this.avatar.leftLeg.rotation.set(this.curPose.leftHipX, 0, 0);
      this.avatar.rightLeg.rotation.set(this.curPose.rightHipX, 0, 0);
      this.avatar.leftCalf.rotation.x = this.curPose.leftKneeX;
      this.avatar.rightCalf.rotation.x = this.curPose.rightKneeX;
      this.avatar.leftArm.rotation.set(this.curPose.leftShoulderX, 0, this.curPose.leftShoulderZ);
      this.avatar.rightArm.rotation.set(this.curPose.rightShoulderX, 0, this.curPose.rightShoulderZ);
      this.avatar.leftForearm.rotation.x = this.curPose.leftElbowX;
      this.avatar.rightForearm.rotation.x = this.curPose.rightElbowX;
      this.avatar.shadow.visible = true;
      this.avatar.shadow.position.y = 0;
    } else if (p < 0.84) {
      // STAGE 2: Zero-Snap Crouch Anticipation -> Parabolic Hop Up & Over Sidewall/Saddle -> Soft Seat Cushion Landing!
      if (!this.boardingClimbStarted) {
        this.boardingClimbStarted = true;
        this.boardingClimbStartYaw = this.state.bodyYaw;
        Object.assign(this.boardingClimbStartPose, this.curPose);
        this.boardingDeckPos.set(this.state.x, this.state.y, this.state.z);
      }
      const u = (p - 0.48) / 0.36;
      const sp = this.boardingClimbStartPose;
      const straddleZTarget = seat.straddle ? 0.28 : 0.04;
      const targetKnee = seat.straddle ? 1.15 : 1.38;

      let cx: number;
      let cy: number;
      let cz: number;
      let rotBlend: number;
      let scaleBlend: number;
      let bodyOffsetY: number;
      let spinePitch: number;
      let spineYaw: number;
      let spineRoll: number;
      let headPitch: number;
      let lHipX: number;
      let rHipX: number;
      let lHipZ: number;
      let rHipZ: number;
      let lKnee: number;
      let rKnee: number;
      let lArmX: number;
      let rArmX: number;
      let lArmZ: number;
      let rArmZ: number;
      let lElbow: number;
      let rElbow: number;

      if (u < 0.22) {
        // Phase 2A: Athletic crouch anticipation on deck before launching over sidewall/saddle
        const k = u / 0.22;
        const sk = k * k * (3 - 2 * k);
        cx = this.boardingDeckPos.x;
        cy = this.boardingDeckPos.y;
        cz = this.boardingDeckPos.z;
        rotBlend = sk * 0.14;
        scaleBlend = 0;
        bodyOffsetY = THREE.MathUtils.lerp(sp.pelvisY, -0.17, sk);
        spinePitch = THREE.MathUtils.lerp(sp.spinePitch, 0.26, sk);
        spineYaw = THREE.MathUtils.lerp(sp.spineYaw, 0, sk);
        spineRoll = THREE.MathUtils.lerp(sp.spineRoll, 0, sk);
        headPitch = THREE.MathUtils.lerp(sp.headPitch, 0.14, sk);
        lHipX = THREE.MathUtils.lerp(sp.leftHipX, -0.52, sk);
        rHipX = THREE.MathUtils.lerp(sp.rightHipX, -0.52, sk);
        lHipZ = 0;
        rHipZ = 0;
        lKnee = THREE.MathUtils.lerp(sp.leftKneeX, 0.88, sk);
        rKnee = THREE.MathUtils.lerp(sp.rightKneeX, 0.88, sk);
        lArmX = THREE.MathUtils.lerp(sp.leftShoulderX, -0.42, sk);
        rArmX = THREE.MathUtils.lerp(sp.rightShoulderX, -0.42, sk);
        lArmZ = THREE.MathUtils.lerp(sp.leftShoulderZ, -0.22, sk);
        rArmZ = THREE.MathUtils.lerp(sp.rightShoulderZ, 0.22, sk);
        lElbow = THREE.MathUtils.lerp(sp.leftElbowX, -0.78, sk);
        rElbow = THREE.MathUtils.lerp(sp.rightElbowX, -0.78, sk);
      } else {
        // Phase 2B: Parabolic Hop Up & Over Sidewall/Saddle -> Cushioned Seat Landing
        const j = (u - 0.22) / 0.78;
        const sj = j * j * (3 - 2 * j);
        const hopArc = 4 * j * (1 - j); // clean parabola peaking at j = 0.5
        const hopPeak = seat.straddle ? 0.56 : 0.44;
        const cushionDip = j > 0.78 ? Math.sin(((j - 0.78) / 0.22) * Math.PI) * 0.055 : 0;

        cx = THREE.MathUtils.lerp(this.boardingDeckPos.x, seat.position.x, sj);
        cy = THREE.MathUtils.lerp(this.boardingDeckPos.y, seat.position.y, sj) + hopArc * hopPeak - cushionDip;
        cz = THREE.MathUtils.lerp(this.boardingDeckPos.z, seat.position.z, sj);
        rotBlend = THREE.MathUtils.lerp(0.14, 1, sj);
        scaleBlend = sj;
        bodyOffsetY = THREE.MathUtils.lerp(-0.17, -0.74, sj);

        const leadSwing = Math.sin(Math.min(1, j * 1.18) * Math.PI);
        spinePitch = THREE.MathUtils.lerp(0.26, -0.06, sj) + hopArc * 0.12;
        spineYaw = 0;
        spineRoll = (seat.straddle ? -0.14 : -0.07) * hopArc;
        headPitch = THREE.MathUtils.lerp(0.14, 0, sj) + hopArc * 0.08;

        const baseHip = THREE.MathUtils.lerp(-0.52, -1.42, sj);
        lHipX = baseHip + hopArc * 0.28 * (1 - sj);
        rHipX = baseHip - leadSwing * (seat.straddle ? 0.46 : 0.36);
        const splayNow = THREE.MathUtils.lerp(0, straddleZTarget, sj);
        lHipZ = -splayNow;
        rHipZ = splayNow + (seat.straddle ? leadSwing * 0.42 : 0);

        const baseKnee = THREE.MathUtils.lerp(0.88, targetKnee, sj);
        lKnee = baseKnee + hopArc * 0.22;
        rKnee = baseKnee + leadSwing * 0.46;

        lArmX = THREE.MathUtils.lerp(-0.42, -0.92, sj) - hopArc * 0.36;
        rArmX = THREE.MathUtils.lerp(-0.42, -0.92, sj) - hopArc * 0.36;
        lArmZ = THREE.MathUtils.lerp(-0.22, -0.12, sj) - hopArc * 0.14;
        rArmZ = THREE.MathUtils.lerp(0.22, 0.12, sj) + hopArc * 0.14;
        lElbow = THREE.MathUtils.lerp(-0.78, -0.95, sj);
        rElbow = THREE.MathUtils.lerp(-0.78, -0.95, sj);
      }

      this.state.x = cx;
      this.state.y = cy;
      this.state.z = cz;

      this.boardingStandQuat.setFromAxisAngle(this.rideCamWorldUp, this.boardingClimbStartYaw);
      this.avatar.root.visible = this.cameraMode === 'third';
      this.avatar.root.position.set(cx, cy, cz);
      this.avatar.root.quaternion.copy(this.boardingStandQuat).slerp(seat.quaternion, rotBlend);
      this.avatar.root.scale.setScalar(THREE.MathUtils.lerp(1, seat.scale, scaleBlend));
      this.avatar.shadow.visible = u < 0.26;
      this.avatar.body.rotation.y = 0;
      this.avatar.body.scale.set(1, 1, 1);
      this.avatar.body.position.y = bodyOffsetY;

      this.avatar.upperBody.rotation.set(spinePitch, spineYaw, spineRoll, 'YXZ');
      this.avatar.head.rotation.set(headPitch, 0, 0, 'YXZ');
      this.avatar.leftLeg.rotation.set(lHipX, 0, lHipZ);
      this.avatar.rightLeg.rotation.set(rHipX, 0, rHipZ);
      this.avatar.leftCalf.rotation.x = lKnee;
      this.avatar.rightCalf.rotation.x = rKnee;
      this.avatar.leftArm.rotation.set(lArmX, 0, lArmZ);
      this.avatar.rightArm.rotation.set(rArmX, 0, rArmZ);
      this.avatar.leftForearm.rotation.x = lElbow;
      this.avatar.rightForearm.rotation.x = rElbow;
    } else {
      // STAGE 3: Settled in the seat inside the still-stopped vehicle, pulling down restraints for departure
      const u3 = (p - 0.84) / 0.16;
      const bucklePull = Math.sin(u3 * Math.PI);

      this.state.x = seat.position.x;
      this.state.y = seat.position.y;
      this.state.z = seat.position.z;

      this.avatar.root.visible = this.cameraMode === 'third';
      this.avatar.root.position.copy(seat.position);
      this.avatar.root.quaternion.copy(seat.quaternion);
      this.avatar.root.scale.setScalar(seat.scale);
      this.avatar.shadow.visible = false;
      this.avatar.body.rotation.y = 0;
      this.avatar.body.scale.set(1, 1, 1);
      this.avatar.body.position.y = -0.74;

      const straddleZ = seat.straddle ? 0.28 : 0.04;
      const targetKnee = seat.straddle ? 1.15 : 1.38;
      this.avatar.upperBody.rotation.set(-0.06 + bucklePull * 0.05, 0, 0, 'YXZ');
      this.avatar.head.rotation.set(bucklePull * 0.06, Math.sin(u3 * Math.PI * 1.4) * 0.2, 0, 'YXZ');
      this.avatar.leftLeg.rotation.set(-1.42, 0, -straddleZ);
      this.avatar.rightLeg.rotation.set(-1.42, 0, straddleZ);
      this.avatar.leftCalf.rotation.x = targetKnee;
      this.avatar.rightCalf.rotation.x = targetKnee;
      this.avatar.leftArm.rotation.set(-0.92 - bucklePull * 0.22, 0, -0.12);
      this.avatar.rightArm.rotation.set(-0.92 - bucklePull * 0.22, 0, 0.12);
      this.avatar.leftForearm.rotation.x = -0.95 - bucklePull * 0.18;
      this.avatar.rightForearm.rotation.x = -0.95 - bucklePull * 0.18;
    }

    // Smoothly transition camera from Walk Mode framing into the exact on-ride seat camera
    this.state.yaw = Math.atan2(-seat.forward.x, -seat.forward.z);
    this.computeCameraTargets(this.boardingWalkCamPos, this.boardingWalkCamLook);

    this.rideCamFwd.copy(seat.forward).normalize();
    this.rideCamUp
      .copy(seat.up)
      .lerp(this.rideCamWorldUp, rideId === 'bakunawa' ? 0.08 : 0.65)
      .normalize();

    if (this.cameraMode === 'first') {
      this.boardingRideCamPos
        .copy(seat.position)
        .addScaledVector(seat.up, 0.78 * seat.scale)
        .addScaledVector(seat.forward, 0.14 * seat.scale);
      this.boardingRideCamLook.copy(this.boardingRideCamPos).addScaledVector(this.rideCamFwd, 16);
    } else {
      const headAnchorX = seat.position.x + seat.up.x * (0.65 * seat.scale);
      const headAnchorY = seat.position.y + seat.up.y * (0.65 * seat.scale);
      const headAnchorZ = seat.position.z + seat.up.z * (0.65 * seat.scale);
      this.boardingRideCamPos.set(
        headAnchorX - this.rideCamFwd.x * seat.camBackDist + this.rideCamUp.x * seat.camUpOffset,
        headAnchorY - this.rideCamFwd.y * seat.camBackDist + this.rideCamUp.y * seat.camUpOffset,
        headAnchorZ - this.rideCamFwd.z * seat.camBackDist + this.rideCamUp.z * seat.camUpOffset
      );
      const camFloor =
        Math.max(0, this.groundY(this.boardingRideCamPos.x, this.boardingRideCamPos.z, 0)) + 0.55;
      if (this.boardingRideCamPos.y < camFloor) {
        this.boardingRideCamPos.y = camFloor;
      }
      this.boardingRideCamLook.set(
        headAnchorX + this.rideCamFwd.x * 4.5,
        headAnchorY + this.rideCamFwd.y * 4.5,
        headAnchorZ + this.rideCamFwd.z * 4.5
      );
    }

    const camBlend = THREE.MathUtils.smoothstep(p, 0.3, 0.92);
    this.desiredCamPos.lerpVectors(this.boardingWalkCamPos, this.boardingRideCamPos, camBlend);
    this.desiredCamLook.lerpVectors(this.boardingWalkCamLook, this.boardingRideCamLook, camBlend);

    const alpha = 1 - Math.exp(-8.5 * safeDt);
    this.smoothCamPos.lerp(this.desiredCamPos, alpha);
    this.smoothCamLook.lerp(this.desiredCamLook, alpha);
    this.rideCamSmoothUp.lerp(this.rideCamUp, camBlend * Math.min(1, safeDt * 6)).normalize();

    camera.position.copy(this.smoothCamPos);
    camera.up.copy(this.rideCamSmoothUp);
    camera.lookAt(this.smoothCamLook);

    this.hudAccum += dt;
    if (this.hudAccum >= 0.08) {
      this.hudAccum = 0;
      this.currentNearby = null;
      this.pushHudSnapshot();
    }
  }

  private updateRidingOnVehicle(
    safeDt: number,
    dt: number,
    camera: THREE.PerspectiveCamera,
    rideId: RideId
  ) {
    this.animElapsed += safeDt;
    const hasSeat = this.cb.sampleRideSeatPose?.(rideId, this.rideSeatScratch) ?? false;
    if (!hasSeat) return;
    const seat = this.rideSeatScratch;

    // Sync world coordinates so dynamic lighting, compass & zone label follow the ride
    this.state.x = seat.position.x;
    this.state.y = seat.position.y;
    this.state.z = seat.position.z;
    this.state.vx = 0;
    this.state.vy = 0;
    this.state.vz = 0;
    this.state.yaw = Math.atan2(-seat.forward.x, -seat.forward.z);
    this.state.stamina = Math.min(100, this.state.stamina + 30 * safeDt);

    // Mount the 3D Explorer Avatar directly into the live moving ride seat with expressive seated kinematics
    this.avatar.root.visible = this.cameraMode === 'third';
    this.avatar.root.position.copy(seat.position);
    this.avatar.root.quaternion.copy(seat.quaternion);
    this.avatar.root.scale.setScalar(seat.scale);
    this.avatar.shadow.visible = false;
    this.avatar.body.rotation.y = 0;
    this.avatar.body.scale.set(1, 1, 1);
    this.avatar.body.position.y = -0.74;

    const thrill = seat.thrill;
    const brace = seat.brace;
    const wave = Math.sin(this.animElapsed * 8.5);
    const cheer = THREE.MathUtils.clamp((thrill - 0.42) / 0.48, 0, 1) * (1 - brace * 0.55);

    // Seated torso lean & head look tracking player's free-look
    const spinePitch = -0.06 - cheer * 0.14 + brace * 0.16;
    this.avatar.upperBody.rotation.set(spinePitch, this.rideLookYaw * 0.18, 0, 'YXZ');
    this.avatar.head.rotation.set(
      THREE.MathUtils.clamp(-this.rideLookPitch * 0.55 - cheer * 0.12, -0.45, 0.45),
      THREE.MathUtils.clamp(this.rideLookYaw * 0.55, -0.75, 0.75),
      0,
      'YXZ'
    );

    // Bent seated hips & knees (with saddle straddle on Grand Carousel creatures)
    const straddleZ = seat.straddle ? 0.28 : 0.04;
    this.avatar.leftLeg.rotation.set(-1.42, 0, -straddleZ);
    this.avatar.rightLeg.rotation.set(-1.42, 0, straddleZ);
    this.avatar.leftCalf.rotation.x = seat.straddle ? 1.15 : 1.38;
    this.avatar.rightCalf.rotation.x = seat.straddle ? 1.15 : 1.38;

    // Hands grip the lap bar / saddle reins at calm speeds and raise overhead on big thrills!
    const armLiftX = THREE.MathUtils.lerp(-0.92, -2.65, cheer);
    const armOutZ = THREE.MathUtils.lerp(0.12, 0.44, cheer) + wave * 0.08 * cheer;
    const elbowBendX = THREE.MathUtils.lerp(-0.95, -0.28, cheer);
    this.avatar.leftArm.rotation.set(armLiftX + wave * 0.09 * cheer, 0, -armOutZ);
    this.avatar.rightArm.rotation.set(armLiftX - wave * 0.09 * cheer, 0, armOutZ);
    this.avatar.leftForearm.rotation.x = elbowBendX;
    this.avatar.rightForearm.rotation.x = elbowBendX;

    // On-Ride Walk Mode Camera (supports both 3rd-Person chase view AND 1st-Person rider eyes + free mouse look!)
    const useFullRoll = rideId === 'bakunawa';
    this.rideCamUp
      .copy(seat.up)
      .lerp(this.rideCamWorldUp, useFullRoll ? 0.08 : 0.65)
      .normalize();
    if (!this.rideCamInitialized) {
      this.rideCamSmoothUp.copy(this.rideCamUp);
    } else {
      this.rideCamSmoothUp.lerp(this.rideCamUp, 1 - Math.exp(-9.5 * safeDt)).normalize();
    }

    // Apply player's free mouse look around the seat forward axis
    this.rideCamFwd.copy(seat.forward).normalize();
    this.rideCamQuat.setFromAxisAngle(seat.up, this.rideLookYaw);
    this.rideCamFwd.applyQuaternion(this.rideCamQuat).normalize();
    this.rideCamRight.crossVectors(this.rideCamFwd, seat.up);
    if (this.rideCamRight.lengthSq() > 1e-5) {
      this.rideCamRight.normalize();
      this.rideCamQuat.setFromAxisAngle(this.rideCamRight, this.rideLookPitch);
      this.rideCamFwd.applyQuaternion(this.rideCamQuat).normalize();
    }

    if (this.cameraMode === 'first') {
      this.desiredCamPos
        .copy(seat.position)
        .addScaledVector(seat.up, 0.78 * seat.scale)
        .addScaledVector(seat.forward, 0.14 * seat.scale);
      this.desiredCamLook.copy(this.desiredCamPos).addScaledVector(this.rideCamFwd, 16);
    } else {
      // 3rd-Person chase view framing the explorer riding the live vehicle
      const headAnchorX = seat.position.x + seat.up.x * (0.65 * seat.scale);
      const headAnchorY = seat.position.y + seat.up.y * (0.65 * seat.scale);
      const headAnchorZ = seat.position.z + seat.up.z * (0.65 * seat.scale);

      this.desiredCamPos.set(
        headAnchorX - this.rideCamFwd.x * seat.camBackDist + this.rideCamSmoothUp.x * seat.camUpOffset,
        headAnchorY - this.rideCamFwd.y * seat.camBackDist + this.rideCamSmoothUp.y * seat.camUpOffset,
        headAnchorZ - this.rideCamFwd.z * seat.camBackDist + this.rideCamSmoothUp.z * seat.camUpOffset
      );
      const camFloor = Math.max(0, this.groundY(this.desiredCamPos.x, this.desiredCamPos.z, 0)) + 0.55;
      if (this.desiredCamPos.y < camFloor) {
        this.desiredCamPos.y = camFloor;
      }
      this.desiredCamLook.set(
        headAnchorX + this.rideCamFwd.x * 4.5,
        headAnchorY + this.rideCamFwd.y * 4.5,
        headAnchorZ + this.rideCamFwd.z * 4.5
      );
    }

    if (!this.rideCamInitialized) {
      this.smoothCamPos.copy(this.desiredCamPos);
      this.smoothCamLook.copy(this.desiredCamLook);
      this.rideCamInitialized = true;
    } else {
      const camAlpha = 1 - Math.exp(-(this.cameraMode === 'first' ? 28 : 14) * safeDt);
      this.smoothCamPos.lerp(this.desiredCamPos, camAlpha);
      this.smoothCamLook.lerp(this.desiredCamLook, camAlpha);
    }

    const targetFov = Math.min(82, this.walkFov + 3 + thrill * 8);
    this.rideCamFov = THREE.MathUtils.lerp(this.rideCamFov, targetFov, Math.min(1, safeDt * 4.5));
    if (Math.abs(camera.fov - this.rideCamFov) > 0.1) {
      camera.fov = this.rideCamFov;
      camera.updateProjectionMatrix();
    }

    camera.position.copy(this.smoothCamPos);
    camera.up.copy(this.rideCamSmoothUp);
    camera.lookAt(this.smoothCamLook);

    this.hudAccum += dt;
    if (this.hudAccum >= 0.1) {
      this.hudAccum = 0;
      this.currentNearby = null;
      this.pushHudSnapshot();
    }
  }

  public update(dt: number, camera: THREE.PerspectiveCamera, paused: boolean) {
    if (!this.active) return;
    if (paused) {
      this.clearInputs();
      return;
    }

    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);

    // Handle active Walk Mode ride queue, boarding walk-in, and live on-ride experience
    const activeRide = this.rideQueue.getActiveRide();
    if (activeRide !== null) {
      const cycle = this.cb.getRideCycleInfo?.(activeRide) ?? null;
      const stepRes = this.rideQueue.step(safeDt, cycle);
      this.currentRideHud = stepRes.hud;

      if (stepRes.advancedWaveRide) {
        this.cb.onRideQueueWave?.(stepRes.advancedWaveRide, stepRes.activity === 'queued');
      }

      if (stepRes.justBoarded) {
        this.rideLookYaw = 0;
        this.rideLookPitch = 0;
        // Keep smoothCamPos & smoothCamLook seamlessly from the end of updateBoardingAnimation!
        this.rideCamInitialized = true;
        this.boardingActive = false;
        this.boardingClimbStarted = false;
        this.lastNotifiedRideActivity = 'riding';
        this.cb.onRideActivityChange?.('riding', activeRide);
        this.pushHudSnapshot();
      } else if (stepRes.activity !== this.lastNotifiedRideActivity && !stepRes.justCompletedRide) {
        this.lastNotifiedRideActivity = stepRes.activity;
        this.cb.onRideActivityChange?.(stepRes.activity, stepRes.rideId);
        this.pushHudSnapshot();
      }

      if (stepRes.justCompletedRide) {
        // Trigger a smooth parabolic Hop-Off animation instead of hard-teleporting out of the ride seat!
        this.disembarkActive = true;
        this.disembarkProgress = 0;
        this.disembarkStartPos.copy(this.avatar.root.position);
        this.disembarkStartQuat.copy(this.avatar.root.quaternion);
        this.disembarkStartScale = this.avatar.root.scale.x || 1;
        this.disembarkStraddle = this.rideSeatScratch.straddle;
        const exitGroundY = Math.max(0, this.groundY(stepRes.targetX, stepRes.targetZ, 0));
        this.disembarkEndPos.set(stepRes.targetX, exitGroundY, stepRes.targetZ);
        this.disembarkEndYaw = stepRes.targetYaw;
        this.rideLookYaw = 0;
        this.rideLookPitch = 0;
        this.rideCamInitialized = false;
        this.boardingActive = false;
        this.boardingClimbStarted = false;
        this.rideCamSmoothUp.set(0, 1, 0);
        this.currentRideHud = null;
        this.lastNotifiedRideActivity = 'walking';
        camera.up.set(0, 1, 0);
        camera.fov = this.walkFov;
        this.rideCamFov = this.walkFov;
        camera.updateProjectionMatrix();
        this.cb.onRideActivityChange?.('walking', null);
        this.pushHudSnapshot();
        return;
      } else if (stepRes.activity === 'queued') {
        this.updateQueuedOrBoarding(
          safeDt,
          dt,
          camera,
          stepRes.targetX,
          stepRes.targetZ,
          stepRes.targetYaw,
          false
        );
        return;
      } else if (stepRes.activity === 'boarding') {
        this.updateBoardingAnimation(
          safeDt,
          dt,
          camera,
          activeRide,
          stepRes.boardingProgress,
          stepRes.targetX,
          stepRes.targetZ
        );
        return;
      } else if (stepRes.activity === 'riding') {
        this.updateRidingOnVehicle(safeDt, dt, camera, activeRide);
        return;
      }
    }

    // Smooth parabolic Hop-Off disembark animation before handing full WASD control back to the player
    if (this.disembarkActive) {
      this.disembarkProgress = Math.min(1, this.disembarkProgress + safeDt / 0.82);
      const u = this.disembarkProgress;
      const su = u * u * (3 - 2 * u);
      const hopArc = u < 0.78 ? 4 * (u / 0.78) * (1 - u / 0.78) : 0;
      const landDip = u >= 0.78 ? Math.sin(((u - 0.78) / 0.22) * Math.PI) * 0.11 : 0;

      const cx = THREE.MathUtils.lerp(this.disembarkStartPos.x, this.disembarkEndPos.x, su);
      const cy =
        THREE.MathUtils.lerp(this.disembarkStartPos.y, this.disembarkEndPos.y, su) +
        hopArc * 0.55;
      const cz = THREE.MathUtils.lerp(this.disembarkStartPos.z, this.disembarkEndPos.z, su);

      this.state.x = cx;
      this.state.y = cy;
      this.state.z = cz;
      this.state.bodyYaw = this.disembarkEndYaw;
      this.state.yaw = this.disembarkEndYaw;
      this.state.pitch = -0.06;
      this.prevBodyYaw = this.disembarkEndYaw;

      this.boardingStandQuat.setFromAxisAngle(this.rideCamWorldUp, this.disembarkEndYaw);
      this.avatar.root.visible = this.cameraMode === 'third';
      this.avatar.root.position.set(cx, cy, cz);
      this.avatar.root.quaternion.copy(this.disembarkStartQuat).slerp(this.boardingStandQuat, su);
      this.avatar.root.scale.setScalar(THREE.MathUtils.lerp(this.disembarkStartScale, 1, su));
      this.avatar.shadow.visible = u > 0.72;
      this.avatar.body.rotation.y = 0;
      this.avatar.body.position.y = THREE.MathUtils.lerp(-0.74, 0, su) - landDip;

      const splay = THREE.MathUtils.lerp(this.disembarkStraddle ? 0.28 : 0.04, 0, su);
      const hipBase = THREE.MathUtils.lerp(-1.42, 0, su) - landDip * 2.2;
      const kneeBase = THREE.MathUtils.lerp(1.3, 0, su) + landDip * 3.6;
      this.avatar.upperBody.rotation.set(hopArc * 0.16 + landDip * 1.4, 0, 0, 'YXZ');
      this.avatar.head.rotation.set(hopArc * 0.08, 0, 0, 'YXZ');
      this.avatar.leftLeg.rotation.set(hipBase - hopArc * 0.3, 0, -splay);
      this.avatar.rightLeg.rotation.set(hipBase + hopArc * 0.2, 0, splay);
      this.avatar.leftCalf.rotation.x = kneeBase + hopArc * 0.35;
      this.avatar.rightCalf.rotation.x = kneeBase;
      const armX = THREE.MathUtils.lerp(-0.92, -0.06, su) - hopArc * 0.35;
      this.avatar.leftArm.rotation.set(armX, 0, -0.14 - hopArc * 0.2);
      this.avatar.rightArm.rotation.set(armX, 0, 0.14 + hopArc * 0.2);
      this.avatar.leftForearm.rotation.x = THREE.MathUtils.lerp(-0.95, -0.18, su);
      this.avatar.rightForearm.rotation.x = THREE.MathUtils.lerp(-0.95, -0.18, su);

      this.computeCameraTargets(this.desiredCamPos, this.desiredCamLook);
      const camAlpha = 1 - Math.exp(-8.5 * safeDt);
      this.smoothCamPos.lerp(this.desiredCamPos, camAlpha);
      this.smoothCamLook.lerp(this.desiredCamLook, camAlpha);
      camera.up.set(0, 1, 0);
      camera.position.copy(this.smoothCamPos);
      camera.lookAt(this.smoothCamLook);

      if (this.disembarkProgress >= 1) {
        this.disembarkActive = false;
        this.resetAvatarStandingTransforms();
        this.state.x = this.disembarkEndPos.x;
        this.state.y = this.disembarkEndPos.y;
        this.state.z = this.disembarkEndPos.z;
        this.state.vx = 0;
        this.state.vy = 0;
        this.state.vz = 0;
        this.state.grounded = true;
        this.landingCrouch = 0.25;
        this.cb.onLand?.();
        this.currentNearby = findNearbyInteractable(
          this.state.x,
          this.state.z,
          10.5,
          this.cb.isScanGateOpen
        );
        this.pushHudSnapshot();
      }
      return;
    }

    camera.up.set(0, 1, 0);
    if (Math.abs(camera.fov - this.walkFov) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, this.walkFov, Math.min(1, safeDt * 7));
      camera.updateProjectionMatrix();
    }

    const forward =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) +
      this.touchMove.y;
    const strafe =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) +
      this.touchMove.x;
    const turnKey = (this.keys.has('KeyQ') ? 1 : 0) - (this.keys.has('KeyE') && !this.currentNearby ? 1 : 0);
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchMove.sprint;
    const jumpHeld = this.keys.has('Space');
    const jumpJustPressed = this.jumpQueued;
    this.jumpQueued = false;

    const preX = this.state.x;
    const preZ = this.state.z;
    const preGaitDist = this.state.gaitDist;
    const preStepAccum = this.state.stepDistAccum;

    const groundH = Math.max(0, this.groundY(this.state.x, this.state.z, this.state.y));
    const events = stepPlayerPhysics(
      this.state,
      { forward, strafe, turnKey, sprint, jumpHeld, jumpJustPressed },
      dt,
      groundH,
      104,
      this.speedMultiplier
    );

    // Solid-body collision with anti-tunneling micro-substepping (<= 0.14m per step) so sprinting
    // can never pass through thin 3.6cm closed glass speed-gate wings while still sliding seamlessly
    const targetX = this.state.x;
    const targetZ = this.state.z;
    const moveDisp = Math.hypot(targetX - preX, targetZ - preZ);
    const substeps = Math.max(1, Math.ceil(moveDisp / 0.14));
    let hitObstacle = false;
    if (substeps === 1) {
      hitObstacle = this.collisionWorld.resolveAgent2D(this.state, PLAYER_RADIUS, this.state.y, true);
    } else {
      const stepDx = (targetX - preX) / substeps;
      const stepDz = (targetZ - preZ) / substeps;
      this.state.x = preX;
      this.state.z = preZ;
      for (let s = 0; s < substeps; s++) {
        this.state.x += stepDx;
        this.state.z += stepDz;
        if (this.collisionWorld.resolveAgent2D(this.state, PLAYER_RADIUS, this.state.y, true)) {
          hitObstacle = true;
        }
      }
    }

    // Keep player out of deep lagoon water (walk safely up to shoreline/boardwalk)
    let hitLake = false;
    const lakeDist = Math.hypot((this.state.x + 36) / 13.4, (this.state.z - 18) / 8.4);
    if (lakeDist < 1.0 && this.state.y < 0.25) {
      const push = 1.0 / Math.max(0.05, lakeDist);
      this.state.x = -36 + (this.state.x + 36) * push;
      this.state.z = 18 + (this.state.z - 18) * push;
      hitLake = true;
    }

    // Reconcile velocity, gait phase, and footsteps with post-collision displacement (prevents running in place into walls/benches!)
    const actualDx = this.state.x - preX;
    const actualDz = this.state.z - preZ;
    const actualDisp = Math.hypot(actualDx, actualDz);
    const actualSpeed = actualDisp / safeDt;
    const expectedDisp = events.speed * safeDt;
    let playFootstep = events.footstep;

    if ((hitObstacle || hitLake) && expectedDisp > 1e-4 && actualDisp < expectedDisp * 0.88) {
      this.state.vx = actualDx / safeDt;
      this.state.vz = actualDz / safeDt;
      if (this.state.grounded) {
        if (actualSpeed > 0.45) {
          this.state.gaitDist = preGaitDist + actualDisp;
          const strideLen = this.state.isSprinting ? 2.25 : 1.72;
          const nextAccum = preStepAccum + actualDisp;
          if (nextAccum >= strideLen) {
            this.state.stepDistAccum = nextAccum - strideLen;
            playFootstep = true;
          } else {
            this.state.stepDistAccum = nextAccum;
            playFootstep = false;
          }
        } else {
          this.state.gaitDist = preGaitDist;
          this.state.stepDistAccum = 0;
          playFootstep = false;
        }
      }
    }

    // Re-evaluate ground after collision push
    const postGround = Math.max(0, this.groundY(this.state.x, this.state.z, this.state.y));
    if (this.state.y < postGround) {
      this.state.y = postGround;
      this.state.vy = 0;
      this.state.grounded = true;
    }

    // Anatomical landing crouch impulse & optional movement hooks
    if (events.jumped) {
      this.cb.onJump?.();
      this.landingCrouch = 0;
    }
    if (events.landed) {
      this.cb.onLand?.();
      this.landingCrouch = 1.0;
    }
    if (playFootstep) this.cb.onFootstep?.(this.state.isSprinting);

    // Animate 3D Explorer Avatar with natural damped everyday biomechanics
    this.animElapsed += safeDt;
    this.landingCrouch = dampValue(this.landingCrouch, 0, 9.5, safeDt);

    const rawTurnRate = shortestAngleDelta(this.prevBodyYaw, this.state.bodyYaw) / safeDt;
    this.prevBodyYaw = this.state.bodyYaw;
    this.smoothTurnRate = dampValue(this.smoothTurnRate, rawTurnRate, 10.0, safeDt);

    const headLookYaw = shortestAngleDelta(this.state.bodyYaw, this.state.yaw);

    evaluatePlayerLocomotionPose(this.targetPose, {
      elapsed: this.animElapsed,
      gaitDist: this.state.gaitDist,
      speed: hitObstacle || hitLake ? Math.min(events.speed, actualSpeed) : events.speed,
      walkSpeed: PLAYER_WALK_SPEED,
      sprintSpeed: PLAYER_SPRINT_SPEED,
      vy: this.state.vy,
      grounded: this.state.grounded,
      isSprinting: this.state.isSprinting && actualSpeed > PLAYER_WALK_SPEED * 0.9,
      landingCrouch: this.landingCrouch,
      turnRate: this.smoothTurnRate,
      cameraPitch: this.state.pitch,
      headLookYaw,
    });
    dampPlayerPose(this.curPose, this.targetPose, safeDt, this.state.grounded);

    this.avatar.root.visible = this.cameraMode === 'third';
    this.avatar.root.position.set(this.state.x, this.state.y, this.state.z);
    this.avatar.body.rotation.y = this.state.bodyYaw;
    this.avatar.body.scale.set(1, 1, 1);
    this.avatar.body.position.y = this.curPose.pelvisY;

    this.avatar.upperBody.rotation.set(
      this.curPose.spinePitch,
      this.curPose.spineYaw,
      this.curPose.spineRoll,
      'YXZ'
    );
    this.avatar.head.rotation.set(this.curPose.headPitch, this.curPose.headYaw, 0, 'YXZ');

    this.avatar.leftLeg.rotation.x = this.curPose.leftHipX;
    this.avatar.rightLeg.rotation.x = this.curPose.rightHipX;
    this.avatar.leftCalf.rotation.x = this.curPose.leftKneeX;
    this.avatar.rightCalf.rotation.x = this.curPose.rightKneeX;

    this.avatar.leftArm.rotation.set(this.curPose.leftShoulderX, 0, this.curPose.leftShoulderZ);
    this.avatar.rightArm.rotation.set(this.curPose.rightShoulderX, 0, this.curPose.rightShoulderZ);
    this.avatar.leftForearm.rotation.x = this.curPose.leftElbowX;
    this.avatar.rightForearm.rotation.x = this.curPose.rightElbowX;

    // Ground contact shadow stays anchored cleanly on terrain even while jumping
    const airHeight = Math.max(0, this.state.y - postGround);
    this.avatar.shadow.position.y = -airHeight;
    const shScale = Math.max(0.45, 1.18 - airHeight * 0.22);
    this.avatar.shadow.scale.set(shScale, 1, shScale);

    // Smooth camera follow
    this.computeCameraTargets(this.desiredCamPos, this.desiredCamLook);
    const camLambda = this.cameraMode === 'first' ? 28 : 14;
    const alpha = 1 - Math.exp(-camLambda * Math.min(dt, 0.05));
    this.smoothCamPos.lerp(this.desiredCamPos, alpha);
    this.smoothCamLook.lerp(this.desiredCamLook, alpha);
    camera.position.copy(this.smoothCamPos);
    camera.lookAt(this.smoothCamLook);

    // Throttled HUD updates (~10Hz) so React never thrash-renders at 60Hz
    this.hudAccum += dt;
    if (this.hudAccum >= 0.1) {
      this.hudAccum = 0;
      this.currentNearby = findNearbyInteractable(
        this.state.x,
        this.state.z,
        10.5,
        this.cb.isScanGateOpen
      );
      this.pushHudSnapshot();
    }
  }

  public dispose() {
    this.exitPointerLock();
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener('visibilitychange', this.onBlurBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    this.domElement.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
  }
}
