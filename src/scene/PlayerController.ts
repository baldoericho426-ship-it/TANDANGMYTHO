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
import { SARIMANOK_MASCOT_SPEC } from './SarimanokMascotBuilder';
import { markDynamicSubtree } from './SceneOptimizer';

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
  kind: 'ride' | 'ticket' | 'feast' | 'mascot';
  rideId?: RideId;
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
}

export const PLAYER_WALK_SPEED = 5.8;
export const PLAYER_SPRINT_SPEED = 10.6;
export const PLAYER_JUMP_SPEED = 7.4;
export const PLAYER_GRAVITY = 21.0;
export const PLAYER_COYOTE_TIME = 0.11;
export const PLAYER_JUMP_BUFFER = 0.12;
export const PLAYER_RADIUS = 0.48;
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
  if (x > 16 && z > 5 && z <= 25) return 'GRAND CAROUSEL PLAZA';
  if (x < -14 && z <= 8 && z > -22) return 'TILAOK LABAN SA BAKUNAWA';
  if (x < -8 && z <= -22) return 'LIPAD NG SARIMANOK SKY-STATION';
  if (x >= -8 && x <= 26 && z <= -18) return 'SUNRISE HUB & TORE NG GINTONG SUSI';
  if (x > 16 && z <= 5 && z > -26) return 'AGOS NG DIWATA RAPIDS';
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
  { id: 'carousel', label: 'Karwahe ng Kambal na Tandang', actionLabel: 'Ride Carousel POV', kind: 'ride', rideId: 'carousel', x: 26, z: 16.5 },
  { id: 'bakunawa', label: 'Tilaok Laban sa Bakunawa', actionLabel: 'Board Coaster POV', kind: 'ride', rideId: 'bakunawa', x: -24, z: 2.5 },
  { id: 'sarimanok', label: 'Lipad ng Sarimanok', actionLabel: 'Board Glider POV', kind: 'ride', rideId: 'sarimanok', x: -18, z: -21 },
  { id: 'gintongsusi', label: 'Tore ng Gintong Susi', actionLabel: 'Board Drop Tower POV', kind: 'ride', rideId: 'gintongsusi', x: 14, z: -26 },
  { id: 'diwata', label: 'Agos ng Diwata Rapids', actionLabel: 'Board River Raft POV', kind: 'ride', rideId: 'diwata', x: 26, z: -8 },
];

export function findNearbyInteractable(x: number, z: number, maxRange = 10.5): NearbyInteractable | null {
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

  public triggerInteract() {
    if (!this.active || !this.currentNearby) return;
    this.exitPointerLock();
    this.cb.onInteract(this.currentNearby);
  }

  public toggleCameraView() {
    this.cameraMode = this.cameraMode === 'third' ? 'first' : 'third';
    this.state.pitch = clampCameraPitch(this.state.pitch, this.cameraMode);
    this.avatar.root.visible = this.active && this.cameraMode === 'third';
    this.computeCameraTargets(this.smoothCamPos, this.smoothCamLook);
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
      this.avatar.root.visible = this.cameraMode === 'third';
      this.avatar.root.position.set(this.state.x, this.state.y, this.state.z);
      this.avatar.body.rotation.y = this.state.bodyYaw;

      if (camera) {
        camera.fov = this.walkFov;
        camera.updateProjectionMatrix();
        this.computeCameraTargets(this.smoothCamPos, this.smoothCamLook);
        camera.position.copy(this.smoothCamPos);
        camera.lookAt(this.smoothCamLook);
      }
      this.pushHudSnapshot();
    } else {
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

    if (code === 'Space' && !e.repeat) {
      this.jumpQueued = true;
    }
    if (code === 'KeyV' && !e.repeat) {
      this.toggleCameraView();
      return;
    }
    if ((code === 'KeyE' || code === 'KeyF') && !e.repeat && this.currentNearby) {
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
      nearby: this.currentNearby,
    });
  }

  public update(dt: number, camera: THREE.PerspectiveCamera, paused: boolean) {
    if (!this.active) return;
    if (paused) {
      this.clearInputs();
      return;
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

    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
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

    // Solid-body collision against buildings, benches, stools, tables, rooftop railings, ticket booths & ride bases
    const hitObstacle = this.collisionWorld.resolveAgent2D(this.state, PLAYER_RADIUS, this.state.y);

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
      this.currentNearby = findNearbyInteractable(this.state.x, this.state.z);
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
