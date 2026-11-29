import * as THREE from 'three';
import { RideId } from '../data/parkData';
import { ParkCollisionWorld } from './CollisionSystem';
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
  kind: 'ride' | 'ticket' | 'feast';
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
  worldBound = 104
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

  const targetSpeed = state.isSprinting ? PLAYER_SPRINT_SPEED : PLAYER_WALK_SPEED;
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

export function resolveParkZoneLabel(x: number, z: number): string {
  if (z >= 77 && Math.abs(x) <= 13) return 'PARKWAY VEHICLE SECURITY GATE';
  if (z >= 55 && x < -12) return 'WEST PARKING LOT A';
  if (z >= 55 && x > 12) return 'EAST PARKING LOT B & BUS BAY';
  if (z >= 62.5 && z < 77 && Math.abs(x) <= 13) return 'MAIN SECURITY CHECKPOINT';
  if (z >= 47.5 && z < 62.5 && Math.abs(x) <= 14) return 'TAKILYA TICKET PLAZA';
  if (z >= 39 && z < 47.5 && Math.abs(x) <= 13) return 'WELCOME TO TANDANG MYTHOS ARCH';
  if (Math.hypot(x, z) <= 13.5) return 'CENTRAL SUNRISE PLAZA · DAP-AY FEAST HALL';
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
  { id: 'feast', label: 'Dap-ay Feast Hall', actionLabel: 'View Fiesta Menu', kind: 'feast', x: 0, z: 2.2 },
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
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  shadow: THREE.Mesh;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(4, 8, 20, 0.56)');
    g.addColorStop(0.55, 'rgba(4, 8, 20, 0.25)');
    g.addColorStop(1, 'rgba(4, 8, 20, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function buildPlayerAvatar(): PlayerAvatarRig {
  const root = new THREE.Group();
  root.name = 'PlayableParkExplorer';

  // Soft ground contact shadow disc
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 16),
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  const body = new THREE.Group();
  root.add(body);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe3b38c, roughness: 0.72 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x7a162b, roughness: 0.58 }); // Tandang Mythos maroon varsity jacket
  const goldTrimMat = new THREE.MeshStandardMaterial({ color: 0xe6be54, roughness: 0.28, metalness: 0.72 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xf7eedc, roughness: 0.76 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e2c44, roughness: 0.82 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf3f5f8, roughness: 0.55 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1a1514, roughness: 0.86 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x204d3a, roughness: 0.72 });

  // Torso (layered cream tee + maroon jacket with gold piping & collar)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.56, 0.24), jacketMat);
  torso.position.y = 1.06;
  torso.castShadow = true;
  body.add(torso);

  const chestTee = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.48, 0.255), shirtMat);
  chestTee.position.set(0, 1.06, -0.005);
  body.add(chestTee);

  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.26), goldTrimMat);
  collar.position.set(0, 1.35, 0);
  body.add(collar);

  // Explorer Daypack on back (+Z is rear because character faces -Z!)
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.16), packMat);
  backpack.position.set(0, 1.08, 0.19);
  backpack.castShadow = true;
  body.add(backpack);

  const packFlap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.18), goldTrimMat);
  packFlap.position.set(0, 1.24, 0.19);
  body.add(packFlap);

  // Articulated Head + Explorer Cap facing -Z
  const head = new THREE.Group();
  head.position.set(0, 1.44, 0);
  body.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 10), skinMat);
  skull.position.y = 0.12;
  skull.castShadow = true;
  head.add(skull);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.162, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
  hair.position.set(0, 0.14, 0.02);
  head.add(hair);

  // Maroon & Gold Park Explorer Cap
  const capCrown = new THREE.Mesh(new THREE.SphereGeometry(0.168, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), jacketMat);
  capCrown.position.y = 0.15;
  head.add(capCrown);

  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 0.16), goldTrimMat);
  capBrim.position.set(0, 0.17, -0.15);
  capBrim.rotation.x = 0.12;
  head.add(capBrim);

  // Articulated Arms
  const mkArm = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.28, 1.29, 0);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.36, 8), jacketMat);
    sleeve.position.y = -0.18;
    sleeve.castShadow = true;
    pivot.add(sleeve);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.04, 8), goldTrimMat);
    cuff.position.y = -0.36;
    pivot.add(cuff);
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.045, 0.22, 8), skinMat);
    forearm.position.y = -0.47;
    pivot.add(forearm);
    body.add(pivot);
    return pivot;
  };
  const leftArm = mkArm(-1);
  const rightArm = mkArm(1);

  // Articulated Legs + Sneakers
  const mkLeg = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.115, 0.78, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.068, 0.66, 8), pantsMat);
    thigh.position.y = -0.34;
    thigh.castShadow = true;
    pivot.add(thigh);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.11, 0.25), shoeMat);
    shoe.position.set(0, -0.72, -0.04);
    pivot.add(shoe);
    body.add(pivot);
    return pivot;
  };
  const leftLeg = mkLeg(-1);
  const rightLeg = mkLeg(1);

  markDynamicSubtree(root);
  root.visible = false;

  return { root, body, head, leftArm, rightArm, leftLeg, rightLeg, shadow };
}

export interface PlayerControllerCallbacks {
  onHudUpdate: (snapshot: PlayerHudSnapshot) => void;
  onInteract: (target: NearbyInteractable) => void;
  onFootstep: (sprinting: boolean) => void;
  onJump: () => void;
  onLand: () => void;
}

export class PlayerWalkController {
  private scene: THREE.Scene;
  private domElement: HTMLElement;
  private groundY: (x: number, z: number) => number;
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
    groundY: (x: number, z: number) => number,
    collisionWorld: ParkCollisionWorld,
    cb: PlayerControllerCallbacks
  ) {
    this.scene = scene;
    this.domElement = domElement;
    this.groundY = groundY;
    this.collisionWorld = collisionWorld;
    this.cb = cb;

    this.state = createInitialPlayerState(0, 69.2, 0);
    this.state.y = this.groundY(this.state.x, this.state.z);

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

  public setActive(enabled: boolean, camera?: THREE.PerspectiveCamera, spawnAt?: { x: number; z: number; yaw?: number }) {
    this.active = enabled;
    this.clearInputs();

    if (enabled) {
      if (spawnAt) {
        this.state = createInitialPlayerState(spawnAt.x, spawnAt.z, spawnAt.yaw ?? 0);
        this.state.y = this.groundY(this.state.x, this.state.z);
      } else {
        this.state.y = Math.max(this.state.y, this.groundY(this.state.x, this.state.z));
      }
      this.avatar.root.visible = this.cameraMode === 'third';
      this.avatar.root.position.set(this.state.x, this.state.y, this.state.z);
      this.avatar.body.rotation.y = this.state.bodyYaw;

      if (camera) {
        camera.fov = 60;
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
      Math.max(this.groundY(pivotX - fwdX * dist, pivotZ - fwdZ * dist) + 0.65, pivotY - fwdY * dist + 0.55),
      pivotZ - fwdZ * dist
    );

    // Pull camera smoothly away from solid park walls/pillars
    const camGround = this.groundY(posOut.x, posOut.z);
    this.collisionWorld.resolveSphere3D(posOut, 0.55, false, camGround + 0.55);

    lookOut.set(pivotX + fwdX * 10, pivotY + fwdY * 10 + 0.1, pivotZ + fwdZ * 10);
  }

  private pushHudSnapshot() {
    const compass = headingToCompass(this.state.yaw);
    this.cb.onHudUpdate({
      zone: resolveParkZoneLabel(this.state.x, this.state.z),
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

    const groundH = Math.max(0, this.groundY(this.state.x, this.state.z));
    const events = stepPlayerPhysics(
      this.state,
      { forward, strafe, turnKey, sprint, jumpHeld, jumpJustPressed },
      dt,
      groundH
    );

    // Solid-body collision against buildings, arch pillars, ticket booths, fountains & ride bases
    this.collisionWorld.resolveAgent2D(this.state, PLAYER_RADIUS);

    // Keep player out of deep lagoon water (walk safely up to shoreline/boardwalk)
    const lakeDist = Math.hypot((this.state.x + 36) / 13.4, (this.state.z - 18) / 8.4);
    if (lakeDist < 1.0 && this.state.y < 0.25) {
      const push = 1.0 / Math.max(0.05, lakeDist);
      this.state.x = -36 + (this.state.x + 36) * push;
      this.state.z = 18 + (this.state.z - 18) * push;
    }

    // Re-evaluate ground after collision push
    const postGround = Math.max(0, this.groundY(this.state.x, this.state.z));
    if (this.state.y < postGround) {
      this.state.y = postGround;
      this.state.vy = 0;
      this.state.grounded = true;
    }

    // Procedural sound cues
    if (events.jumped) this.cb.onJump();
    if (events.landed) this.cb.onLand();
    if (events.footstep) this.cb.onFootstep(this.state.isSprinting);

    // Animate 3D Explorer Avatar (gait synced to actual ground distance!)
    this.avatar.root.visible = this.cameraMode === 'third';
    this.avatar.root.position.set(this.state.x, this.state.y, this.state.z);
    this.avatar.body.rotation.y = this.state.bodyYaw;

    const invSq = 1 / Math.sqrt(Math.max(0.65, this.state.squashY));
    this.avatar.body.scale.set(invSq, this.state.squashY, invSq);

    const speedNorm = Math.min(1, events.speed / PLAYER_SPRINT_SPEED);
    const swing = this.state.grounded ? Math.sin(this.state.gaitDist * 3.4) * (0.28 + speedNorm * 0.58) : 0.35;
    const bounce = this.state.grounded ? Math.abs(Math.sin(this.state.gaitDist * 3.4)) * (0.035 + speedNorm * 0.055) : 0;

    this.avatar.body.position.y = bounce;
    this.avatar.leftLeg.rotation.x = swing;
    this.avatar.rightLeg.rotation.x = -swing;
    this.avatar.leftArm.rotation.x = -swing * 0.85;
    this.avatar.rightArm.rotation.x = swing * 0.85;
    this.avatar.head.rotation.x = this.state.pitch * 0.35;

    // Ground contact shadow stays anchored cleanly on terrain even while jumping
    const airHeight = Math.max(0, this.state.y - postGround);
    this.avatar.shadow.position.y = -airHeight + 0.03;
    const shScale = Math.max(0.45, 1 - airHeight * 0.22);
    this.avatar.shadow.scale.set(shScale, shScale, 1);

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
