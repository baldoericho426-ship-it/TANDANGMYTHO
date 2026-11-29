import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { markDynamicSubtree } from './SceneOptimizer';
import { ParkCollisionWorld } from './CollisionSystem';

export type GuestState =
  | 'walk'
  | 'photo'
  | 'chat'
  | 'cheer'
  | 'dine'
  | 'bench'
  | 'queueWait'
  | 'queueStep'
  | 'routineWalk'
  | 'routineAct';

export type RoutineAction =
  | 'ticket'
  | 'pay'
  | 'turnstile'
  | 'browse'
  | 'order'
  | 'info'
  | 'wc'
  | 'deliver';
export type HeadgearKind = 'hair' | 'cap' | 'sunhat';
export type PropKind = 'none' | 'lantern' | 'balloon' | 'agimatBag' | 'tray' | 'ticket';

export interface CrowdTicketCallbacks {
  onCashierPay?: (kioskIdx: 0 | 1) => void;
  onTurnstilePass?: (laneIdx: number) => void;
}

interface PathDef {
  fn: (t: number, out: THREE.Vector3) => void;
  closed: boolean;
  zone: 'entrance' | 'plaza' | 'agimat' | 'klinika' | 'carousel' | 'bakunawa' | 'diwata' | 'sunrise';
}

interface LandmarkTarget {
  x: number;
  y: number;
  z: number;
  radius: number;
  kind: 'photo' | 'cheer';
}

interface Waypoint {
  x: number;
  z: number;
  action?: RoutineAction;
  faceX?: number;
  faceZ?: number;
  duration?: number;
  grantProp?: PropKind;
  kioskIdx?: 0 | 1;
  turnstileLane?: number;
}

interface RoutineDef {
  points: Waypoint[];
  loopBackJump?: boolean;
  initialProp: PropKind;
}

interface RideQueueDef {
  id: 'carousel' | 'tower' | 'bakunawa' | 'diwata' | 'ticketWest' | 'ticketEast';
  slots: [number, number][];
  lookX: number;
  lookZ: number;
  lookY: number;
  interval: number;
  syncToTower?: boolean;
  kioskIdx?: 0 | 1;
}

interface BenchDef {
  x: number;
  z: number;
  yaw: number; // Direction bench faces (+Z in local bench space)
  seats: number;
}

interface GuestAgent {
  role: 'stroller' | 'diner' | 'bench' | 'queuer' | 'routine';
  pathIdx: number;
  t: number;
  speed: number;
  ox: number;
  oz: number;
  x: number;
  z: number;
  yaw: number;
  targetYaw: number;
  headPitch: number;
  headYaw: number;
  scale: number;
  phase: number;
  headgear: HeadgearKind;
  hasBackpack: boolean;
  prop: PropKind;
  state: GuestState;
  stateTimer: number;
  cooldown: number;
  partnerIdx: number;
  lookTargetY: number;
  flashAge: number;
  // Seated (diner / bench)
  seatX: number;
  seatZ: number;
  seatYaw: number;
  // Queue fields
  queueIdx: number;
  queueSlot: number;
  stepFromX: number;
  stepFromZ: number;
  stepToX: number;
  stepToZ: number;
  stepProgress: number;
  // Routine waypoint fields
  routineIdx: number;
  wpIdx: number;
  routineAction: RoutineAction | null;
  moveSpeed: number;
}

const DAP_AY_TABLES: [number, number][] = [
  [-6.5, 4.0],
  [-3.2, 4.3],
  [3.2, 4.3],
  [6.5, 4.0],
  [-7.2, 7.2],
  [-3.8, 7.6],
  [3.8, 7.6],
  [7.2, 7.2],
  [-4.5, 10.2],
  [0, 10.5],
  [4.5, 10.2],
];

const PARK_BENCHES: BenchDef[] = [
  // Main Entrance Avenue flanking benches (facing inward)
  { x: -3.05, z: 25.5, yaw: Math.PI / 2, seats: 2 },
  { x: 3.05, z: 25.5, yaw: -Math.PI / 2, seats: 2 },
  { x: -3.05, z: 34.8, yaw: Math.PI / 2, seats: 2 },
  { x: 3.05, z: 34.8, yaw: -Math.PI / 2, seats: 2 },
  // Central Plaza rim benches (facing inward toward plaza)
  { x: -12.6, z: 5.2, yaw: Math.atan2(12.6, -3.2), seats: 2 },
  { x: 12.2, z: -1.4, yaw: Math.atan2(-12.2, 1.4), seats: 2 },
  { x: -11.4, z: -7.6, yaw: Math.atan2(11.4, 7.6), seats: 1 },
  // Sunrise Hub promenade bench
  { x: -3.1, z: -17.4, yaw: Math.PI / 2, seats: 1 },
];

const RIDE_QUEUES: RideQueueDef[] = [
  {
    // Grand Carousel southwest spoke -> Carousel Entry Arch at (19.2, 9.73)
    id: 'carousel',
    slots: [
      [18.2, 9.1],
      [17.34, 8.56],
      [16.48, 8.02],
      [15.62, 7.48],
      [14.76, 6.94],
      [13.9, 6.4],
    ],
    lookX: 26,
    lookZ: 14,
    lookY: 5.0,
    interval: 5.8,
  },
  {
    // Tore ng Gintong Susi Drop Tower spoke -> Boarding Arch at (13.9, -29.1) (synced to BOARDING!)
    id: 'tower',
    slots: [
      [13.45, -27.8],
      [13.03, -26.84],
      [12.61, -25.88],
      [12.19, -24.92],
      [11.77, -23.96],
      [11.35, -23.0],
    ],
    lookX: 16,
    lookZ: -34,
    lookY: 22.0,
    interval: 8.0,
    syncToTower: true,
  },
  {
    // Tilaok Laban sa Bakunawa Coaster spoke -> Bakunawa Boarding Station Arch at (-25.9, -4.4)
    id: 'bakunawa',
    slots: [
      [-24.8, -4.3],
      [-23.85, -4.21],
      [-22.9, -4.11],
      [-21.95, -4.02],
      [-21.0, -3.93],
      [-20.05, -3.83],
    ],
    lookX: -28.4,
    lookZ: -4.65,
    lookY: 7.5,
    interval: 5.2,
  },
  {
    // Agos ng Diwata Rapids spoke -> Timber Raft Dock & Lantern Arch at (23.2, -10.0)
    id: 'diwata',
    slots: [
      [21.8, -9.53],
      [20.8, -9.19],
      [19.8, -8.86],
      [18.8, -8.52],
    ],
    lookX: 26.5,
    lookZ: -11.0,
    lookY: 3.4,
    interval: 6.2,
  },
  {
    // West Takilya Ticket Kiosk South Teller Window Queue (inside velvet-rope stanchions)
    id: 'ticketWest',
    slots: [
      [-5.5, 57.5],
      [-5.5, 58.75],
      [-5.5, 60.0],
      [-5.5, 61.25],
    ],
    lookX: -5.6,
    lookZ: 55.2,
    lookY: 2.1,
    interval: 4.5,
    kioskIdx: 0,
  },
  {
    // East Takilya Ticket Kiosk South Teller Window Queue (inside velvet-rope stanchions)
    id: 'ticketEast',
    slots: [
      [5.5, 57.5],
      [5.5, 58.75],
      [5.5, 60.0],
      [5.5, 61.25],
    ],
    lookX: 5.6,
    lookZ: 55.2,
    lookY: 2.1,
    interval: 4.9,
    kioskIdx: 1,
  },
];

// Purpose-built doorway & infrastructure waypoint routines (strictly on cobblestone)
const BUILDING_ROUTINES: RoutineDef[] = [
  // 0: West Parking Lot A -> Main Security Bag-Check -> West Takilya Pay -> Lane 0 Turnstile -> Main Promenade
  {
    initialProp: 'none',
    loopBackJump: true,
    points: [
      { x: -16.5, z: 67.2, grantProp: 'none' },
      { x: -3.0, z: 67.0, grantProp: 'none' },
      {
        x: -3.0,
        z: 65.8,
        action: 'ticket',
        faceX: -4.2,
        faceZ: 66.2,
        duration: 1.4,
        grantProp: 'none',
      },
      { x: -3.15, z: 63.4, grantProp: 'none' },
      { x: -3.45, z: 57.6 },
      {
        x: -3.55,
        z: 55.2,
        action: 'pay',
        faceX: -5.6,
        faceZ: 55.2,
        duration: 2.5,
        grantProp: 'ticket',
        kioskIdx: 0,
      },
      { x: -2.55, z: 54.0, grantProp: 'ticket' },
      {
        x: -2.55,
        z: 53.35,
        action: 'turnstile',
        faceX: -2.55,
        faceZ: 50.0,
        duration: 0.72,
        grantProp: 'ticket',
        turnstileLane: 0,
      },
      { x: -2.2, z: 48.0, grantProp: 'ticket' },
      { x: -1.55, z: 42.0, grantProp: 'ticket' },
      { x: -1.45, z: 27.0, grantProp: 'none' },
      { x: -1.8, z: 14.4 },
    ],
  },
  // 1: East Parking Lot B -> Main Security Bag-Check -> East Takilya Pay -> Lane 3 Turnstile -> Main Promenade
  {
    initialProp: 'none',
    loopBackJump: true,
    points: [
      { x: 16.5, z: 67.2, grantProp: 'none' },
      { x: 3.0, z: 67.0, grantProp: 'none' },
      {
        x: 3.0,
        z: 65.8,
        action: 'ticket',
        faceX: 4.2,
        faceZ: 66.2,
        duration: 1.4,
        grantProp: 'none',
      },
      { x: 3.15, z: 63.4, grantProp: 'none' },
      { x: 3.45, z: 57.6 },
      {
        x: 3.55,
        z: 55.2,
        action: 'pay',
        faceX: 5.6,
        faceZ: 55.2,
        duration: 2.5,
        grantProp: 'ticket',
        kioskIdx: 1,
      },
      { x: 2.55, z: 54.0, grantProp: 'ticket' },
      {
        x: 2.55,
        z: 53.35,
        action: 'turnstile',
        faceX: 2.55,
        faceZ: 50.0,
        duration: 0.72,
        grantProp: 'ticket',
        turnstileLane: 3,
      },
      { x: 2.2, z: 48.0, grantProp: 'ticket' },
      { x: 1.55, z: 42.0, grantProp: 'ticket' },
      { x: 1.45, z: 27.0, grantProp: 'none' },
      { x: 1.8, z: 14.4 },
    ],
  },
  // 2: Tindahan ng Agimat Browsing (Window 1) -> Pick Up Bag -> South Exit Gate -> West Parking Lot A
  {
    initialProp: 'none',
    loopBackJump: true,
    points: [
      { x: -10.5, z: 12.2, grantProp: 'none' },
      { x: -16.8, z: 24.2 },
      { x: -22.2, z: 34.4 },
      {
        x: -24.2,
        z: 34.1,
        action: 'browse',
        faceX: -28.0,
        faceZ: 33.0,
        duration: 4.0,
        grantProp: 'agimatBag',
      },
      { x: -23.1, z: 36.2, grantProp: 'agimatBag' },
      { x: -22.0, z: 42.0, grantProp: 'agimatBag' },
      { x: -20.6, z: 49.6, grantProp: 'agimatBag' },
      { x: -20.4, z: 55.0, grantProp: 'agimatBag' },
    ],
  },
  // 3: Tindahan ng Agimat Browsing (Window 2) -> South Exit Gate -> West Parking Lot A
  {
    initialProp: 'none',
    loopBackJump: true,
    points: [
      { x: -11.4, z: 13.8, grantProp: 'none' },
      { x: -17.8, z: 26.0 },
      { x: -23.0, z: 35.4 },
      {
        x: -25.0,
        z: 35.5,
        action: 'browse',
        faceX: -28.0,
        faceZ: 33.0,
        duration: 3.6,
        grantProp: 'agimatBag',
      },
      { x: -23.0, z: 36.8, grantProp: 'agimatBag' },
      { x: -22.0, z: 42.0, grantProp: 'agimatBag' },
      { x: -20.5, z: 49.8, grantProp: 'agimatBag' },
      { x: -20.4, z: 55.0, grantProp: 'agimatBag' },
    ],
  },
  // 4: Dap-ay Feast Hall Order -> Carry Food Tray to West Courtyard
  {
    initialProp: 'none',
    points: [
      { x: -0.4, z: 3.4, grantProp: 'none' },
      { x: 0.0, z: 1.9, action: 'order', faceX: 0, faceZ: -2, duration: 3.0, grantProp: 'tray' },
      { x: -1.6, z: 3.4, grantProp: 'tray' },
      { x: -5.0, z: 5.7, action: 'deliver', faceX: -6.5, faceZ: 4.0, duration: 2.5, grantProp: 'none' },
      { x: -2.0, z: 6.2, grantProp: 'none' },
    ],
  },
  // 5: Dap-ay Feast Hall Order -> Carry Food Tray to East Courtyard
  {
    initialProp: 'none',
    points: [
      { x: 0.4, z: 3.4, grantProp: 'none' },
      { x: 0.0, z: 1.9, action: 'order', faceX: 0, faceZ: -2, duration: 3.0, grantProp: 'tray' },
      { x: 1.6, z: 3.4, grantProp: 'tray' },
      { x: 5.0, z: 5.7, action: 'deliver', faceX: 6.5, faceZ: 4.0, duration: 2.5, grantProp: 'none' },
      { x: 2.0, z: 6.2, grantProp: 'none' },
    ],
  },
  // 6: Klinika ng Babaylan & Info Hub Inquiry Loop (strictly on SE Spoke, Forecourt & SE Cross-Connector)
  {
    initialProp: 'none',
    points: [
      { x: 10.5, z: 12.2 },
      { x: 16.8, z: 24.2 },
      { x: 22.6, z: 34.8 },
      { x: 24.8, z: 34.7, action: 'info', faceX: 28.0, faceZ: 33.0, duration: 4.2 },
      { x: 22.4, z: 35.6 },
      { x: 13.5, z: 35.9 },
      { x: 5.5, z: 36.1 },
      { x: 15.5, z: 35.8 },
      { x: 22.4, z: 35.4 },
      { x: 16.5, z: 23.6 },
    ],
  },
  // 7: Central Plaza Restroom Pavilion Visit (dedicated East Plaza WC Spur)
  {
    initialProp: 'none',
    points: [
      { x: 11.4, z: 2.2 },
      { x: 13.6, z: 2.7 },
      { x: 14.9, z: 2.96, action: 'wc', faceX: 17.2, faceZ: 3.4, duration: 3.4 },
      { x: 13.4, z: 2.65 },
      { x: 11.0, z: 4.2 },
      { x: 11.0, z: 0.2 },
    ],
  },
  // 8: Left Wing Restroom Pavilion Visit (dedicated Bakunawa Spoke WC Spur, east of queue tail)
  {
    initialProp: 'none',
    points: [
      { x: -13.8, z: -3.2 },
      { x: -18.2, z: -3.65 },
      { x: -18.2, z: -0.3, action: 'wc', faceX: -18.2, faceZ: 2.2, duration: 3.5 },
      { x: -18.2, z: -3.65 },
      { x: -15.5, z: -3.4 },
    ],
  },
  // 9: Right Wing Restroom Pavilion Visit (dedicated Carousel Plaza WC Spur)
  {
    initialProp: 'none',
    points: [
      { x: 30.5, z: 16.8 },
      { x: 33.2, z: 18.4 },
      { x: 34.4, z: 19.15, action: 'wc', faceX: 36.6, faceZ: 20.5, duration: 3.5 },
      { x: 33.0, z: 18.3 },
      { x: 31.2, z: 15.2 },
      { x: 31.8, z: 17.5 },
    ],
  },
];

const LANDMARK_TARGETS: LandmarkTarget[] = [
  { x: 0, y: 6.5, z: 44, radius: 13.5, kind: 'photo' },
  { x: 0, y: 6.0, z: -24, radius: 15.0, kind: 'photo' },
  { x: 26, y: 5.5, z: 14, radius: 13.5, kind: 'photo' },
  { x: 0, y: 4.5, z: -2, radius: 11.5, kind: 'photo' },
  { x: 34, y: 5.0, z: -14, radius: 16.0, kind: 'photo' },
  { x: -34, y: 14.0, z: -4, radius: 18.0, kind: 'cheer' },
  { x: -24, y: 17.5, z: -26, radius: 20.0, kind: 'cheer' },
  { x: 16, y: 24.0, z: -34, radius: 22.0, kind: 'cheer' },
];

// Obstacle-safe strolling paths (stay strictly centered on active cobblestone walkways)
const WALK_PATHS: PathDef[] = [
  {
    // Main Entrance Promenade (between benches & arch opening)
    fn: (t, o) => o.set(Math.sin(t * Math.PI * 3) * 1.15, 0, THREE.MathUtils.lerp(42.0, 14.5, t)),
    closed: false,
    zone: 'entrance',
  },
  {
    // Outer Central Plaza Promenade Ring (cleanly clear of Feast Hall & umbrella tables)
    fn: (t, o) => o.set(Math.cos(t * Math.PI * 2) * 11.4, 0, Math.sin(t * Math.PI * 2) * 11.4),
    closed: true,
    zone: 'plaza',
  },
  {
    // North Sunrise Hub Spoke (stops cleanly before Sunrise Hub arched doorway)
    fn: (t, o) => o.set(Math.sin(t * Math.PI) * 1.1, 0, THREE.MathUtils.lerp(-11.0, -17.4, t)),
    closed: false,
    zone: 'sunrise',
  },
  {
    // Southwest Spoke -> Agimat Forecourt
    fn: (t, o) => o.set(THREE.MathUtils.lerp(-10.2, -22.2, t), 0, THREE.MathUtils.lerp(11.6, 34.4, t)),
    closed: false,
    zone: 'agimat',
  },
  {
    // Southeast Spoke -> Klinika Forecourt
    fn: (t, o) => o.set(THREE.MathUtils.lerp(10.2, 22.2, t), 0, THREE.MathUtils.lerp(11.6, 34.4, t)),
    closed: false,
    zone: 'klinika',
  },
  {
    // Northwest Spoke -> Sarimanok Sky-Station Entrance
    fn: (t, o) => o.set(THREE.MathUtils.lerp(-10.2, -18.6, t), 0, THREE.MathUtils.lerp(-11.0, -20.2, t)),
    closed: false,
    zone: 'sunrise',
  },
  {
    // South Cross-Connector (Agimat Forecourt <-> Entrance Avenue <-> Klinika Forecourt)
    fn: (t, o) => o.set(THREE.MathUtils.lerp(-22.0, 22.0, t), 0, 35.9),
    closed: false,
    zone: 'entrance',
  },
  {
    // South Exit Walkway (Agimat Forecourt through South Exit Gate to West Parking Lot A)
    fn: (t, o) => o.set(THREE.MathUtils.lerp(-23.0, -20.4, t), 0, THREE.MathUtils.lerp(36.4, 54.4, t)),
    closed: false,
    zone: 'agimat',
  },
  {
    // New Southeast Garden Promenade Loop (Klinika Forecourt <-> Grand Carousel Plaza)
    fn: (t, o) => {
      if (t < 0.5) {
        const u = t * 2;
        o.set(THREE.MathUtils.lerp(23.2, 19.2, u), 0, THREE.MathUtils.lerp(35.6, 24.8, u));
      } else {
        const u = (t - 0.5) * 2;
        o.set(THREE.MathUtils.lerp(19.2, 23.6, u), 0, THREE.MathUtils.lerp(24.8, 16.8, u));
      }
    },
    closed: false,
    zone: 'carousel',
  },
  {
    // New Southwest Lakeside Promenade Loop (Agimat Forecourt <-> Lakeside Boardwalk Pier)
    fn: (t, o) => {
      if (t < 0.65) {
        const u = t / 0.65;
        o.set(THREE.MathUtils.lerp(-23.2, -20.5, u), 0, THREE.MathUtils.lerp(35.6, 24.2, u));
      } else {
        const u = (t - 0.65) / 0.35;
        o.set(THREE.MathUtils.lerp(-20.5, -21.2, u), 0, THREE.MathUtils.lerp(24.2, 18.2, u));
      }
    },
    closed: false,
    zone: 'agimat',
  },
];

const SHIRT_COLORS = [
  0xa82844, 0x2a6684, 0xd4af37, 0x2d6a4f, 0x84478c, 0xd46238,
  0xe8d5b5, 0x3b5998, 0xb83b5e, 0x1e8080, 0xd99b26, 0x5c7c47,
];
const PANTS_COLORS = [0x1f2838, 0x342a24, 0x283645, 0x4b3b2c, 0x222630, 0x544b42];
const SKIN_COLORS = [0xf2cba8, 0xe2b189, 0xcf966a, 0xb87e54, 0xf7d8ba];
const HAIR_COLORS = [0x181312, 0x2b1d16, 0x3d281c, 0x121216, 0x563522];
const CAP_COLORS = [0x8e1d35, 0x1b4332, 0xd4af37, 0x234c78, 0xc95232, 0xf2e4c9];
const SUNHAT_COLORS = [0xdec18b, 0xd2b073, 0xe8d2a2, 0xc79e5e];
const BAG_COLORS = [0x593722, 0x243b4a, 0x731d32, 0x2b4c3b, 0x996b2f, 0x3b3347];
const BALLOON_COLORS = [0xff6b8b, 0xffd275, 0x2df3ff, 0xc77dff, 0xff9e54, 0x56e39f];

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function lerpAngle(current: number, target: number, alpha: number): number {
  return current + normalizeAngle(target - current) * alpha;
}

function buildCapGeometry(): THREE.BufferGeometry {
  const dome = new THREE.SphereGeometry(0.155, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.54);
  const brim = new THREE.BoxGeometry(0.19, 0.025, 0.14);
  brim.translate(0, 0.012, 0.13);
  const merged = mergeGeometries([dome, brim], false);
  dome.dispose();
  brim.dispose();
  return merged || new THREE.SphereGeometry(0.155, 8, 6);
}

function buildSunhatGeometry(): THREE.BufferGeometry {
  const crown = new THREE.ConeGeometry(0.15, 0.13, 10);
  crown.translate(0, 0.095, 0);
  const brim = new THREE.CylinderGeometry(0.14, 0.3, 0.035, 12);
  brim.translate(0, 0.02, 0);
  const merged = mergeGeometries([crown, brim], false);
  crown.dispose();
  brim.dispose();
  return merged || new THREE.ConeGeometry(0.28, 0.14, 10);
}

function buildAgimatBagGeometry(): THREE.BufferGeometry {
  const body = new THREE.BoxGeometry(0.16, 0.22, 0.1);
  body.translate(0, -0.14, 0);
  const handle = new THREE.TorusGeometry(0.045, 0.012, 5, 8, Math.PI);
  handle.translate(0, -0.025, 0);
  const merged = mergeGeometries([body, handle], false);
  body.dispose();
  handle.dispose();
  return merged || new THREE.BoxGeometry(0.16, 0.22, 0.1);
}

function buildFoodTrayGeometry(): THREE.BufferGeometry {
  const board = new THREE.BoxGeometry(0.36, 0.025, 0.24);
  const bowl = new THREE.CylinderGeometry(0.065, 0.045, 0.055, 7);
  bowl.translate(-0.075, 0.04, 0);
  const cup = new THREE.CylinderGeometry(0.035, 0.028, 0.075, 6);
  cup.translate(0.09, 0.05, 0.02);
  const merged = mergeGeometries([board, bowl, cup], false);
  board.dispose();
  bowl.dispose();
  cup.dispose();
  return merged || new THREE.BoxGeometry(0.36, 0.03, 0.24);
}

function buildParkBenchGeometry(): THREE.BufferGeometry {
  const seat = new THREE.BoxGeometry(1.75, 0.08, 0.52);
  seat.translate(0, 0.44, 0.04);
  const back = new THREE.BoxGeometry(1.75, 0.42, 0.07);
  back.rotateX(-0.16);
  back.translate(0, 0.72, -0.22);
  const legL = new THREE.BoxGeometry(0.1, 0.44, 0.48);
  legL.translate(-0.76, 0.22, 0.02);
  const legR = new THREE.BoxGeometry(0.1, 0.44, 0.48);
  legR.translate(0.76, 0.22, 0.02);
  const armL = new THREE.BoxGeometry(0.08, 0.2, 0.48);
  armL.translate(-0.84, 0.56, 0.02);
  const armR = new THREE.BoxGeometry(0.08, 0.2, 0.48);
  armR.translate(0.84, 0.56, 0.02);

  const parts = [seat, back, legL, legR, armL, armR];
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged || new THREE.BoxGeometry(1.75, 0.5, 0.52);
}

export class ParkCrowdSystem {
  private scene: THREE.Scene;
  private group = new THREE.Group();
  private agents: GuestAgent[] = [];

  private strollerCount = 48;
  private routineCount = 26;
  private queuerCount = 30;
  private benchCount = 14;
  private dinerCount = 22;
  private totalCount = 140;
  private eco = false;

  // Queue advance clocks
  private queueTimers = [0, 0, 0, 0, 0, 0];
  private prevTowerBoarding = false;

  // Articulated InstancedMeshes
  private torsoMesh!: THREE.InstancedMesh;
  private headMesh!: THREE.InstancedMesh;
  private leftLegMesh!: THREE.InstancedMesh;
  private rightLegMesh!: THREE.InstancedMesh;
  private leftArmMesh!: THREE.InstancedMesh;
  private rightArmMesh!: THREE.InstancedMesh;

  // Headgear & Accessories InstancedMeshes
  private hairMesh!: THREE.InstancedMesh;
  private capMesh!: THREE.InstancedMesh;
  private sunhatMesh!: THREE.InstancedMesh;
  private backpackMesh!: THREE.InstancedMesh;

  // Hand-held Props InstancedMeshes
  private lanternMesh!: THREE.InstancedMesh;
  private balloonMesh!: THREE.InstancedMesh;
  private balloonStringMesh!: THREE.InstancedMesh;
  private agimatBagMesh!: THREE.InstancedMesh;
  private phoneMesh!: THREE.InstancedMesh;
  private trayMesh!: THREE.InstancedMesh;
  private ticketPropMesh!: THREE.InstancedMesh;

  // Pooled Sprites (Camera Flashes & Lantern Halos)
  private flashSprites: THREE.Sprite[] = [];
  private lanternSprites: THREE.Sprite[] = [];
  private lanternOwnerIndices: number[] = [];
  private seedLanternSpriteMat!: THREE.SpriteMaterial;

  // Reusable Zero-GC Math Objects
  private _rootM = new THREE.Matrix4();
  private _partM = new THREE.Matrix4();
  private _localM = new THREE.Matrix4();
  private _handM = new THREE.Matrix4();
  private _zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
  private _pos = new THREE.Vector3();
  private _nextPos = new THREE.Vector3();
  private _worldHand = new THREE.Vector3();
  private _quat = new THREE.Quaternion();
  private _euler = new THREE.Euler();
  private _scale = new THREE.Vector3();
  private _color = new THREE.Color();

  constructor(
    scene: THREE.Scene,
    glowGoldMat: THREE.SpriteMaterial,
    glowWhiteMat: THREE.SpriteMaterial
  ) {
    this.scene = scene;
    this.totalCount =
      this.strollerCount +
      this.routineCount +
      this.queuerCount +
      this.benchCount +
      this.dinerCount;

    this.buildStreetFurniture();
    this.buildDiningProps();
    this.buildCrowdMeshes(glowGoldMat, glowWhiteMat);
    this.seedAgents();
    this.update(0.016, 0, false);
    markDynamicSubtree(this.group);
    this.scene.add(this.group);
  }

  private buildStreetFurniture() {
    // 1. Grounded Timber & Antique-Gold Park Benches (8 benches)
    const benchWood = new THREE.MeshStandardMaterial({ color: 0x5c361d, roughness: 0.72 });
    const benchTrimMat = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      emissive: 0x855a14,
      emissiveIntensity: 0.4,
      metalness: 0.7,
      roughness: 0.35,
    });
    const benchGeo = buildParkBenchGeometry();
    const benchI = new THREE.InstancedMesh(benchGeo, benchWood, PARK_BENCHES.length);
    const trimI = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.78, 0.045, 0.08),
      benchTrimMat,
      PARK_BENCHES.length
    );

    const dummy = new THREE.Object3D();
    PARK_BENCHES.forEach((b, i) => {
      dummy.position.set(b.x, 0.12, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      benchI.setMatrixAt(i, dummy.matrix);

      // Gold top rail accent on backrest
      const bx = b.x - Math.sin(b.yaw) * 0.25;
      const bz = b.z - Math.cos(b.yaw) * 0.25;
      dummy.position.set(bx, 1.05, bz);
      dummy.updateMatrix();
      trimI.setMatrixAt(i, dummy.matrix);
    });
    benchI.instanceMatrix.needsUpdate = true;
    benchI.computeBoundingSphere();
    trimI.instanceMatrix.needsUpdate = true;
    trimI.computeBoundingSphere();
    this.group.add(benchI, trimI);

    // 2. Royal Maroon & Antique Gold Velvet-Rope Queue Stanchions (Ride Queues & Feast Hall;
    //    Takilya ticket plaza stanchions & brass turnstiles are built by TicketBoothBuilder at z = 53..62.4)
    const postPositions: [number, number][] = [];
    const ropeSegments: [[number, number], [number, number]][] = [];

    const addCorridor = (
      startX: number,
      startZ: number,
      endX: number,
      endZ: number,
      halfWidth: number,
      postCount: number
    ) => {
      const dx = endX - startX;
      const dz = endZ - startZ;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      for (const side of [-1, 1]) {
        let prev: [number, number] | null = null;
        for (let k = 0; k < postCount; k++) {
          const u = k / (postCount - 1);
          const px = startX + dx * u + nx * halfWidth * side;
          const pz = startZ + dz * u + nz * halfWidth * side;
          const cur: [number, number] = [px, pz];
          postPositions.push(cur);
          if (prev) ropeSegments.push([prev, cur]);
          prev = cur;
        }
      }
    };

    // Stanchion corridors for the 4 Ride Queues (leading straight into each boarding arch)
    RIDE_QUEUES.forEach((q) => {
      if (q.id === 'ticketWest' || q.id === 'ticketEast') return;
      const head = q.slots[0];
      const tail = q.slots[q.slots.length - 1];
      addCorridor(tail[0], tail[1], head[0], head[1], 0.72, q.slots.length >= 6 ? 4 : 3);
    });

    // Dap-ay Feast Hall Ordering Lane stanchions
    addCorridor(0, 3.6, 0, 1.7, 0.88, 2);

    const postBaseGeo = new THREE.CylinderGeometry(0.042, 0.14, 0.88, 7);
    postBaseGeo.translate(0, 0.44, 0);
    const postOrbGeo = new THREE.SphereGeometry(0.075, 6, 5);
    postOrbGeo.translate(0, 0.91, 0);
    const postGeo = mergeGeometries([postBaseGeo, postOrbGeo], false) || postBaseGeo;
    postBaseGeo.dispose();
    postOrbGeo.dispose();

    const postI = new THREE.InstancedMesh(postGeo, benchTrimMat, postPositions.length);
    postPositions.forEach(([x, z], i) => {
      dummy.position.set(x, 0.12, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postI.setMatrixAt(i, dummy.matrix);
    });
    postI.instanceMatrix.needsUpdate = true;
    postI.computeBoundingSphere();
    this.group.add(postI);

    // Draped Royal Maroon Velvet Ropes between stanchions
    const ropeMat = new THREE.MeshStandardMaterial({
      color: 0x8e1d35,
      emissive: 0x450b18,
      emissiveIntensity: 0.35,
      roughness: 0.65,
    });
    const ropeGeos: THREE.BufferGeometry[] = [];
    ropeSegments.forEach(([a, b]) => {
      const p0 = new THREE.Vector3(a[0], 0.92, a[1]);
      const p2 = new THREE.Vector3(b[0], 0.92, b[1]);
      const p1 = p0.clone().lerp(p2, 0.5);
      p1.y -= 0.18;
      const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
      ropeGeos.push(new THREE.TubeGeometry(curve, 6, 0.028, 5, false));
    });
    if (ropeGeos.length > 0) {
      const mergedRopes = mergeGeometries(ropeGeos, false);
      ropeGeos.forEach((g) => g.dispose());
      if (mergedRopes) {
        this.group.add(new THREE.Mesh(mergedRopes, ropeMat));
      }
    }
  }

  private buildDiningProps() {
    // Wooden stools around the 11 Dap-ay Feast Hall tables (authentic Pinoy dishes are built by FeastHallFoodBuilder)
    const stoolWood = new THREE.MeshStandardMaterial({ color: 0x5c361d, roughness: 0.78 });

    const stools = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.19, 0.22, 0.42, 7),
      stoolWood,
      this.dinerCount
    );

    const dummy = new THREE.Object3D();
    let idx = 0;
    DAP_AY_TABLES.forEach(([tx, tz], tIdx) => {
      const baseAngle = (tIdx * 1.17) % (Math.PI * 2);
      for (let s = 0; s < 2; s++) {
        const a = baseAngle + s * (Math.PI * 0.88 + (tIdx % 3) * 0.16);
        const sx = tx + Math.cos(a) * 1.12;
        const sz = tz + Math.sin(a) * 1.12;
        dummy.position.set(sx, 0.28, sz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        stools.setMatrixAt(idx, dummy.matrix);
        idx++;
      }
    });

    stools.instanceMatrix.needsUpdate = true;
    stools.computeBoundingSphere();
    this.group.add(stools);
  }

  private buildCrowdMeshes(
    glowGoldMat: THREE.SpriteMaterial,
    glowWhiteMat: THREE.SpriteMaterial
  ) {
    const N = this.totalCount;

    const torsoGeo = new THREE.CylinderGeometry(0.155, 0.135, 0.5, 7);
    torsoGeo.translate(0, 0.25, 0);

    const legGeo = new THREE.CylinderGeometry(0.064, 0.052, 0.56, 6);
    legGeo.translate(0, -0.28, 0);

    const armGeo = new THREE.CylinderGeometry(0.05, 0.042, 0.44, 6);
    armGeo.translate(0, -0.2, 0);

    const headGeo = new THREE.SphereGeometry(0.145, 8, 7);
    const hairGeo = new THREE.SphereGeometry(0.156, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6);
    hairGeo.rotateX(-0.22);

    const capGeo = buildCapGeometry();
    const sunhatGeo = buildSunhatGeometry();
    const backpackGeo = new THREE.BoxGeometry(0.24, 0.3, 0.13);

    const lanternGeo = new THREE.OctahedronGeometry(0.1, 0);
    const balloonGeo = new THREE.SphereGeometry(0.17, 8, 7);
    balloonGeo.scale(0.88, 1.12, 0.88);
    const stringGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.72, 4);
    stringGeo.translate(0, 0.36, 0);

    const bagGeo = buildAgimatBagGeometry();
    const phoneGeo = new THREE.BoxGeometry(0.08, 0.12, 0.02);
    const trayGeo = buildFoodTrayGeometry();

    const clothMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x2c1b12,
      emissiveIntensity: 0.26,
      roughness: 0.74,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x141822,
      emissiveIntensity: 0.22,
      roughness: 0.82,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x4f3018,
      emissiveIntensity: 0.28,
      roughness: 0.65,
    });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    const hatMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x261a10,
      emissiveIntensity: 0.22,
      roughness: 0.7,
    });
    const bagMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xfff0b3,
      emissive: 0xffb833,
      emissiveIntensity: 2.1,
      roughness: 0.25,
    });
    const balloonMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x3b2434,
      emissiveIntensity: 0.42,
      roughness: 0.24,
      metalness: 0.15,
    });
    const stringMat = new THREE.MeshBasicMaterial({
      color: 0xfff0d4,
      transparent: true,
      opacity: 0.6,
    });
    const agimatBagMat = new THREE.MeshStandardMaterial({
      color: 0x8e1d35,
      emissive: 0x5c1420,
      emissiveIntensity: 0.42,
      roughness: 0.45,
      metalness: 0.25,
    });
    const phoneMat = new THREE.MeshStandardMaterial({
      color: 0x151a24,
      emissive: 0x99e6ff,
      emissiveIntensity: 1.4,
      roughness: 0.3,
    });
    const trayMat = new THREE.MeshStandardMaterial({
      color: 0xd9a86c,
      emissive: 0x8c5922,
      emissiveIntensity: 0.45,
      roughness: 0.55,
    });

    this.torsoMesh = new THREE.InstancedMesh(torsoGeo, clothMat, N);
    this.headMesh = new THREE.InstancedMesh(headGeo, skinMat, N);
    this.leftLegMesh = new THREE.InstancedMesh(legGeo, pantsMat, N);
    this.rightLegMesh = new THREE.InstancedMesh(legGeo, pantsMat, N);
    this.leftArmMesh = new THREE.InstancedMesh(armGeo, clothMat, N);
    this.rightArmMesh = new THREE.InstancedMesh(armGeo, clothMat, N);

    this.hairMesh = new THREE.InstancedMesh(hairGeo, hairMat, N);
    this.capMesh = new THREE.InstancedMesh(capGeo, hatMat, N);
    this.sunhatMesh = new THREE.InstancedMesh(sunhatGeo, hatMat, N);
    this.backpackMesh = new THREE.InstancedMesh(backpackGeo, bagMat, N);

    this.lanternMesh = new THREE.InstancedMesh(lanternGeo, lanternMat, N);
    this.balloonMesh = new THREE.InstancedMesh(balloonGeo, balloonMat, N);
    this.balloonStringMesh = new THREE.InstancedMesh(stringGeo, stringMat, N);
    this.agimatBagMesh = new THREE.InstancedMesh(bagGeo, agimatBagMat, N);
    this.phoneMesh = new THREE.InstancedMesh(phoneGeo, phoneMat, N);
    this.trayMesh = new THREE.InstancedMesh(trayGeo, trayMat, N);
    const ticketPropGeo = new THREE.BoxGeometry(0.16, 0.02, 0.1);
    const ticketPropMat = new THREE.MeshStandardMaterial({
      color: 0xffe07d,
      emissive: 0xffb830,
      emissiveIntensity: 0.9,
      roughness: 0.25,
      metalness: 0.45,
    });
    this.ticketPropMesh = new THREE.InstancedMesh(ticketPropGeo, ticketPropMat, N);

    [
      this.torsoMesh,
      this.headMesh,
      this.leftLegMesh,
      this.rightLegMesh,
      this.leftArmMesh,
      this.rightArmMesh,
      this.hairMesh,
      this.capMesh,
      this.sunhatMesh,
      this.backpackMesh,
      this.lanternMesh,
      this.balloonMesh,
      this.balloonStringMesh,
      this.agimatBagMesh,
      this.phoneMesh,
      this.trayMesh,
      this.ticketPropMesh,
    ].forEach((m) => {
      m.frustumCulled = false;
      this.group.add(m);
    });

    for (let i = 0; i < 10; i++) {
      const flashMat = glowWhiteMat.clone();
      flashMat.opacity = 0;
      const sp = new THREE.Sprite(flashMat);
      sp.visible = false;
      this.group.add(sp);
      this.flashSprites.push(sp);
    }

    this.seedLanternSpriteMat = glowGoldMat;
  }

  private pushBaseAgent(partial: Partial<GuestAgent> & Pick<GuestAgent, 'role' | 'state'>): number {
    const i = this.agents.length;
    const hgRoll = i % 10;
    const headgear: HeadgearKind = hgRoll < 5 ? 'hair' : hgRoll < 8 ? 'cap' : 'sunhat';

    const agent: GuestAgent = {
      role: partial.role,
      pathIdx: partial.pathIdx ?? 0,
      t: partial.t ?? 0,
      speed: partial.speed ?? 0,
      ox: partial.ox ?? 0,
      oz: partial.oz ?? 0,
      x: partial.x ?? 0,
      z: partial.z ?? 0,
      yaw: partial.yaw ?? 0,
      targetYaw: partial.targetYaw ?? partial.yaw ?? 0,
      headPitch: 0,
      headYaw: 0,
      scale: partial.scale ?? (i % 9 === 0 ? 0.8 : 0.93 + (i % 5) * 0.03),
      phase: i * 1.37,
      headgear: partial.headgear ?? headgear,
      hasBackpack: partial.hasBackpack ?? (i % 5 < 2),
      prop: partial.prop ?? 'none',
      state: partial.state,
      stateTimer: partial.stateTimer ?? 0,
      cooldown: partial.cooldown ?? (2.0 + Math.random() * 6.5),
      partnerIdx: -1,
      lookTargetY: partial.lookTargetY ?? 6,
      flashAge: -1,
      seatX: partial.seatX ?? 0,
      seatZ: partial.seatZ ?? 0,
      seatYaw: partial.seatYaw ?? 0,
      queueIdx: partial.queueIdx ?? -1,
      queueSlot: partial.queueSlot ?? 0,
      stepFromX: partial.x ?? 0,
      stepFromZ: partial.z ?? 0,
      stepToX: partial.x ?? 0,
      stepToZ: partial.z ?? 0,
      stepProgress: 1,
      routineIdx: partial.routineIdx ?? -1,
      wpIdx: partial.wpIdx ?? 0,
      routineAction: null,
      moveSpeed: partial.moveSpeed ?? (1.65 + (i % 4) * 0.14),
    };

    this.agents.push(agent);
    this.assignColors(i, this._color);

    if (agent.prop === 'lantern') {
      this.lanternOwnerIndices.push(i);
      const sp = new THREE.Sprite(this.seedLanternSpriteMat);
      sp.scale.set(1.4, 1.4, 1);
      this.group.add(sp);
      this.lanternSprites.push(sp);
    }

    return i;
  }

  private seedAgents() {
    // 1. Free Strollers (52 guests on obstacle-safe promenades)
    for (let i = 0; i < this.strollerCount; i++) {
      const pathIdx = i % WALK_PATHS.length;
      const path = WALK_PATHS[pathIdx];
      const t = (i * 0.149 + Math.random() * 0.12) % 1;
      const dir = i % 2 === 0 ? 1 : -1;
      const speed = (0.02 + Math.random() * 0.016) * dir;
      const ox = (Math.random() - 0.5) * 1.1;
      const oz = (Math.random() - 0.5) * 1.1;
      path.fn(t, this._pos);

      let prop: PropKind = 'none';
      if (path.zone === 'agimat' && i % 2 === 0) prop = 'agimatBag';
      else if (i % 7 === 1) prop = 'lantern';
      else if (i % 8 === 2) prop = 'balloon';
      else if (i % 10 === 4) prop = 'agimatBag';

      this.pushBaseAgent({
        role: 'stroller',
        state: 'walk',
        pathIdx,
        t,
        speed,
        ox,
        oz,
        x: this._pos.x + ox,
        z: this._pos.z + oz,
        yaw: Math.random() * Math.PI * 2,
        prop,
      });
    }

    // 2. Building & Infrastructure Routine Guests (26 guests across Takilya/Turnstiles, Agimat/Exit, Feast Hall, Info Hub, 3 WCs)
    const routineAssignments = [
      0, 0, 0, 0, 1, 1, 1, 1, // 8 Takilya Ticket-Paying -> Brass Turnstile entrants
      2, 2, 2, 3, 3, 3,       // 6 Tindahan ng Agimat -> South Exit shoppers
      4, 4, 5, 5,             // 4 Dap-ay Feast Hall order & food-tray runners
      6, 6, 6, 6,             // 4 Klinika & Info Hub visitors
      7, 7, 8, 9,             // 4 Restroom visitors across all 3 WC units
    ];
    routineAssignments.forEach((rIdx, k) => {
      const def = BUILDING_ROUTINES[rIdx];
      const startWp = k % def.points.length;
      const pt = def.points[startWp];
      const nextWp = (startWp + 1) % def.points.length;
      const npt = def.points[nextWp];
      const jitterX = (Math.random() - 0.5) * 0.35;
      const jitterZ = (Math.random() - 0.5) * 0.35;

      this.pushBaseAgent({
        role: 'routine',
        state: 'routineWalk',
        routineIdx: rIdx,
        wpIdx: nextWp,
        x: pt.x + jitterX,
        z: pt.z + jitterZ,
        yaw: Math.atan2(npt.x - pt.x, npt.z - pt.z),
        prop: pt.grantProp ?? def.initialProp,
        hasBackpack: k % 3 !== 0,
      });
    });

    // 3. Ride Queue Guests (18 guests: 6 Carousel + 6 Drop Tower + 6 Bakunawa)
    RIDE_QUEUES.forEach((q, qIdx) => {
      q.slots.forEach(([sx, sz], slotIdx) => {
        const yaw = Math.atan2(q.lookX - sx, q.lookZ - sz);
        this.pushBaseAgent({
          role: 'queuer',
          state: 'queueWait',
          queueIdx: qIdx,
          queueSlot: slotIdx,
          x: sx,
          z: sz,
          yaw,
          targetYaw: yaw,
          lookTargetY: q.lookY,
          prop: slotIdx === 3 && qIdx === 0 ? 'balloon' : 'none',
          hasBackpack: slotIdx % 2 === 0,
        });
      });
    });

    // 4. Park Bench Sitters (14 guests seated across 8 timber & gold benches)
    PARK_BENCHES.forEach((b, bIdx) => {
      for (let s = 0; s < b.seats; s++) {
        const lateral = b.seats === 2 ? (s === 0 ? -0.42 : 0.42) : 0;
        const rightX = Math.cos(b.yaw);
        const rightZ = -Math.sin(b.yaw);
        const fwdX = Math.sin(b.yaw);
        const fwdZ = Math.cos(b.yaw);
        const seatX = b.x + rightX * lateral + fwdX * 0.08;
        const seatZ = b.z + rightZ * lateral + fwdZ * 0.08;

        let prop: PropKind = 'none';
        if (bIdx === 0 && s === 1) prop = 'lantern';
        else if (bIdx === 4 && s === 0) prop = 'agimatBag';
        else if (bIdx === 1 && s === 0) prop = 'balloon';

        this.pushBaseAgent({
          role: 'bench',
          state: 'bench',
          x: seatX,
          z: seatZ,
          seatX,
          seatZ,
          seatYaw: b.yaw,
          yaw: b.yaw,
          hasBackpack: false,
          prop,
        });
      }
    });

    // 5. Dap-ay Feast Hall Seated Diners (22 guests across 11 umbrella tables)
    DAP_AY_TABLES.forEach(([tx, tz], tIdx) => {
      const baseAngle = (tIdx * 1.17) % (Math.PI * 2);
      for (let s = 0; s < 2; s++) {
        const a = baseAngle + s * (Math.PI * 0.88 + (tIdx % 3) * 0.16);
        const seatX = tx + Math.cos(a) * 1.12;
        const seatZ = tz + Math.sin(a) * 1.12;
        const seatYaw = Math.atan2(tx - seatX, tz - seatZ);

        this.pushBaseAgent({
          role: 'diner',
          state: 'dine',
          x: seatX,
          z: seatZ,
          seatX,
          seatZ,
          seatYaw,
          yaw: seatYaw,
          hasBackpack: false,
          prop: 'none',
        });
      }
    });

    [
      this.torsoMesh,
      this.headMesh,
      this.leftLegMesh,
      this.rightLegMesh,
      this.leftArmMesh,
      this.rightArmMesh,
      this.hairMesh,
      this.capMesh,
      this.sunhatMesh,
      this.backpackMesh,
      this.balloonMesh,
    ].forEach((m) => {
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
  }

  private assignColors(i: number, col: THREE.Color) {
    col.setHex(SHIRT_COLORS[i % SHIRT_COLORS.length]);
    this.torsoMesh.setColorAt(i, col);
    this.leftArmMesh.setColorAt(i, col);
    this.rightArmMesh.setColorAt(i, col);

    col.setHex(PANTS_COLORS[(i * 3) % PANTS_COLORS.length]);
    this.leftLegMesh.setColorAt(i, col);
    this.rightLegMesh.setColorAt(i, col);

    col.setHex(SKIN_COLORS[(i * 5) % SKIN_COLORS.length]);
    this.headMesh.setColorAt(i, col);

    col.setHex(HAIR_COLORS[(i * 7) % HAIR_COLORS.length]);
    this.hairMesh.setColorAt(i, col);

    col.setHex(CAP_COLORS[(i * 3 + 1) % CAP_COLORS.length]);
    this.capMesh.setColorAt(i, col);

    col.setHex(SUNHAT_COLORS[i % SUNHAT_COLORS.length]);
    this.sunhatMesh.setColorAt(i, col);

    col.setHex(BAG_COLORS[(i * 2 + 1) % BAG_COLORS.length]);
    this.backpackMesh.setColorAt(i, col);

    col.setHex(BALLOON_COLORS[i % BALLOON_COLORS.length]);
    this.balloonMesh.setColorAt(i, col);
  }

  public setEcoMode(eco: boolean) {
    this.eco = eco;
    this.lanternSprites.forEach((sp) => {
      if (eco) sp.visible = false;
    });
  }

  private isAgentVisible(i: number, g: GuestAgent): boolean {
    if (!this.eco) return true;
    if (g.role === 'stroller') return i < Math.floor(this.strollerCount * 0.45);
    if (g.role === 'queuer') return g.queueSlot < 4;
    if (g.role === 'diner' || g.role === 'bench') return i % 2 === 0;
    return i % 2 === 0;
  }

  private advanceRideQueue(qIdx: number) {
    const def = RIDE_QUEUES[qIdx];
    const slotCount = def.slots.length;
    for (let i = 0; i < this.agents.length; i++) {
      const g = this.agents[i];
      if (g.role !== 'queuer' || g.queueIdx !== qIdx) continue;
      if (g.queueSlot === 0) {
        // Front guest cycles seamlessly to the back of the line as a fresh guest arriving
        const tailSlot = slotCount - 1;
        const tailPos = def.slots[tailSlot];
        g.queueSlot = tailSlot;
        g.x = tailPos[0];
        g.z = tailPos[1];
        g.stepFromX = tailPos[0];
        g.stepFromZ = tailPos[1];
        g.stepToX = tailPos[0];
        g.stepToZ = tailPos[1];
        g.stepProgress = 1;
        g.state = 'queueWait';
      } else {
        // Everyone else steps forward smoothly by one slot
        const nextSlot = g.queueSlot - 1;
        const target = def.slots[nextSlot];
        g.queueSlot = nextSlot;
        g.stepFromX = g.x;
        g.stepFromZ = g.z;
        g.stepToX = target[0];
        g.stepToZ = target[1];
        g.stepProgress = 0;
        g.state = 'queueStep';
      }
    }
  }

  private tryTriggerStrollerInteraction(idx: number, g: GuestAgent) {
    // 1. Check nearby idle walkers to wave & chat
    if (Math.random() < 0.34) {
      for (let j = idx + 1; j < this.strollerCount; j++) {
        const other = this.agents[j];
        if (!this.isAgentVisible(j, other)) continue;
        if (other.state !== 'walk' || other.cooldown > 0) continue;
        const dx = other.x - g.x;
        const dz = other.z - g.z;
        const distSq = dx * dx + dz * dz;
        if (distSq > 0.65 && distSq < 6.8) {
          const dur = 3.6 + Math.random() * 2.6;
          g.state = 'chat';
          g.stateTimer = dur;
          g.partnerIdx = j;
          g.targetYaw = Math.atan2(dx, dz);

          other.state = 'chat';
          other.stateTimer = dur;
          other.partnerIdx = idx;
          other.targetYaw = Math.atan2(-dx, -dz);
          return;
        }
      }
    }

    // 2. Check nearby landmarks & thrill rides for photo-taking or cheering
    let bestTarget: LandmarkTarget | null = null;
    let bestDistSq = Infinity;
    for (let k = 0; k < LANDMARK_TARGETS.length; k++) {
      const lm = LANDMARK_TARGETS[k];
      const dx = lm.x - g.x;
      const dz = lm.z - g.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < lm.radius * lm.radius && d2 < bestDistSq) {
        bestDistSq = d2;
        bestTarget = lm;
      }
    }

    if (bestTarget) {
      const dx = bestTarget.x - g.x;
      const dz = bestTarget.z - g.z;
      g.targetYaw = Math.atan2(dx, dz);
      g.lookTargetY = bestTarget.y;

      if (bestTarget.kind === 'photo' && g.prop !== 'lantern' && g.prop !== 'balloon') {
        g.state = 'photo';
        g.stateTimer = 2.6 + Math.random() * 1.4;
        g.flashAge = -1;
        return;
      }
      if (bestTarget.kind === 'cheer') {
        g.state = 'cheer';
        g.stateTimer = 3.0 + Math.random() * 2.4;
        return;
      }
      g.state = Math.random() < 0.5 && g.prop === 'none' ? 'photo' : 'cheer';
      g.stateTimer = 2.8 + Math.random() * 1.8;
      g.flashAge = -1;
      return;
    }

    g.cooldown = 2.2 + Math.random() * 3.0;
  }

  public update(
    dt: number,
    t: number,
    towerBoarding: boolean,
    collisionWorld?: ParkCollisionWorld,
    ticketCb?: CrowdTicketCallbacks
  ) {
    // Advance ride & Takilya ticket window queues
    for (let qIdx = 0; qIdx < RIDE_QUEUES.length; qIdx++) {
      const q = RIDE_QUEUES[qIdx];
      if (q.syncToTower) {
        if (towerBoarding && !this.prevTowerBoarding) {
          this.advanceRideQueue(qIdx);
        }
      } else {
        this.queueTimers[qIdx] += dt;
        if (this.queueTimers[qIdx] >= q.interval) {
          this.queueTimers[qIdx] = 0;
          this.advanceRideQueue(qIdx);
          if (q.kioskIdx !== undefined) {
            ticketCb?.onCashierPay?.(q.kioskIdx);
          }
        }
      }
    }
    this.prevTowerBoarding = towerBoarding;

    let activeFlashIdx = 0;
    let lanternIdx = 0;

    for (let i = 0; i < this.totalCount; i++) {
      const g = this.agents[i];
      const visible = this.isAgentVisible(i, g);

      if (!visible) {
        this.hideInstance(i);
        if (g.prop === 'lantern' && lanternIdx < this.lanternSprites.length) {
          this.lanternSprites[lanternIdx].visible = false;
          lanternIdx++;
        }
        continue;
      }

      let legSwing = 0;
      let leftArmX = 0;
      let leftArmZ = 0.09;
      let rightArmX = 0;
      let rightArmZ = -0.09;
      let torsoPitch = 0;
      let targetHeadPitch = 0;
      let targetHeadYaw = 0;
      let hopY = 0;
      let showPhone = false;
      const isSeated = g.role === 'diner' || g.role === 'bench';

      if (g.role === 'diner') {
        g.x = g.seatX;
        g.z = g.seatZ;
        g.yaw = g.seatYaw;
        const eatWave = Math.sin(t * 2.1 + g.phase);
        const sip = Math.max(0, Math.sin(t * 1.15 + g.phase * 1.7));
        rightArmX = -0.78 - sip * 0.58;
        rightArmZ = -0.14 + eatWave * 0.08;
        leftArmX = -0.62 + Math.sin(t * 1.6 + g.phase) * 0.14;
        leftArmZ = 0.16;
        targetHeadYaw = Math.sin(t * 0.9 + g.phase) * 0.28;
        targetHeadPitch = sip > 0.65 ? -0.12 : 0.12 + Math.sin(t * 1.8 + g.phase) * 0.06;
        torsoPitch = 0.06;
      } else if (g.role === 'bench') {
        g.x = g.seatX;
        g.z = g.seatZ;
        g.yaw = g.seatYaw;
        // Relaxed bench sitting, watching passersby & chatting with bench neighbor
        torsoPitch = -0.07;
        leftArmX = -0.45 + Math.sin(t * 1.3 + g.phase) * 0.08;
        rightArmX = -0.45 + Math.cos(t * 1.1 + g.phase) * 0.08;
        leftArmZ = 0.16;
        rightArmZ = -0.16;
        targetHeadYaw = Math.sin(t * 0.75 + g.phase) * 0.36;
        targetHeadPitch = Math.sin(t * 1.1 + g.phase) * 0.07;
      } else if (g.role === 'queuer') {
        const qDef = RIDE_QUEUES[g.queueIdx];
        if (g.state === 'queueStep') {
          g.stepProgress = Math.min(1, g.stepProgress + dt * 1.15);
          const smooth = g.stepProgress * g.stepProgress * (3 - 2 * g.stepProgress);
          g.x = THREE.MathUtils.lerp(g.stepFromX, g.stepToX, smooth);
          g.z = THREE.MathUtils.lerp(g.stepFromZ, g.stepToZ, smooth);
          g.targetYaw = Math.atan2(g.stepToX - g.stepFromX, g.stepToZ - g.stepFromZ);

          const stride = t * 7.2 + g.phase;
          legSwing = Math.sin(stride) * 0.44;
          leftArmX = -legSwing * 0.6;
          rightArmX = legSwing * 0.6;
          hopY = Math.abs(Math.sin(stride)) * 0.035;

          if (g.stepProgress >= 1) {
            g.state = 'queueWait';
            g.targetYaw = Math.atan2(qDef.lookX - g.x, qDef.lookZ - g.z);
          }
        } else {
          // Relaxed queue idle: subtle weight shift, checking wrist, glancing up at ride, chatting
          const rideYaw = Math.atan2(qDef.lookX - g.x, qDef.lookZ - g.z);
          const isTicketWindowFront =
            (qDef.id === 'ticketWest' || qDef.id === 'ticketEast') && g.queueSlot === 0;
          if (isTicketWindowFront) {
            // Front guest at Takilya counter reaching forward to pay the cashier
            g.targetYaw = rideYaw;
            const payWave = Math.sin(t * 3.8 + g.phase);
            rightArmX = -1.12 + payWave * 0.16;
            rightArmZ = -0.1;
            leftArmX = -0.45;
            targetHeadPitch = -0.06;
            targetHeadYaw = Math.sin(t * 1.4 + g.phase) * 0.12;
          } else {
            const chatCycle = Math.sin(t * 0.48 + g.phase);
            if (chatCycle > 0.65 && g.queueSlot < qDef.slots.length - 1) {
              // Glance back slightly to chat with neighbor in line
              g.targetYaw = rideYaw + (g.queueSlot % 2 === 0 ? 0.85 : -0.85);
              rightArmX = -0.55 + Math.sin(t * 4.5 + g.phase) * 0.16;
              targetHeadPitch = Math.sin(t * 3.5 + g.phase) * 0.08;
            } else {
              g.targetYaw = rideYaw;
              const lookUp =
                qDef.id === 'tower'
                  ? -0.34
                  : qDef.id === 'bakunawa'
                    ? -0.22
                    : qDef.id === 'diwata'
                      ? -0.12
                      : -0.06;
              targetHeadPitch = lookUp + Math.sin(t * 0.9 + g.phase) * 0.08;
              targetHeadYaw = Math.sin(t * 0.65 + g.phase) * 0.2;
              const checkWatch = Math.sin(t * 0.35 + g.phase) > 0.78;
              leftArmX = checkWatch ? -0.95 : -0.1 + Math.sin(t * 1.4 + g.phase) * 0.06;
              leftArmZ = checkWatch ? -0.22 : 0.1;
              rightArmX = -0.1 + Math.cos(t * 1.3 + g.phase) * 0.06;
            }
          }
          torsoPitch = Math.sin(t * 1.2 + g.phase) * 0.03;
        }
        g.yaw = lerpAngle(g.yaw, g.targetYaw, Math.min(1, dt * 6));
      } else if (g.role === 'routine') {
        const def = BUILDING_ROUTINES[g.routineIdx];
        const wp = def.points[g.wpIdx];
        if (g.state === 'routineWalk') {
          const dx = wp.x - g.x;
          const dz = wp.z - g.z;
          const dist = Math.hypot(dx, dz);
          const step = g.moveSpeed * dt;
          if (dist <= step + 0.08) {
            g.x = wp.x;
            g.z = wp.z;
            if (wp.grantProp !== undefined) {
              g.prop = wp.grantProp;
            }
            if (wp.action) {
              g.state = 'routineAct';
              g.routineAction = wp.action;
              g.stateTimer = wp.duration ?? 2.8;
              if (wp.faceX !== undefined && wp.faceZ !== undefined) {
                g.targetYaw = Math.atan2(wp.faceX - g.x, wp.faceZ - g.z);
              }
              if (wp.action === 'pay' && wp.kioskIdx !== undefined) {
                ticketCb?.onCashierPay?.(wp.kioskIdx);
              }
              if (wp.action === 'turnstile' && wp.turnstileLane !== undefined) {
                ticketCb?.onTurnstilePass?.(wp.turnstileLane);
              }
            } else {
              this.advanceRoutineWaypoint(g, def);
            }
          } else {
            const nx = dx / dist;
            const nz = dz / dist;
            g.x += nx * step;
            g.z += nz * step;
            g.targetYaw = Math.atan2(nx, nz);

            const stride = t * 6.8 + g.phase;
            legSwing = Math.sin(stride) * 0.54;
            hopY = Math.abs(Math.sin(stride)) * 0.04;
            torsoPitch = 0.05;
            leftArmX = -legSwing * 0.7;
            rightArmX = legSwing * 0.7;
          }
        } else {
          // Performing building/infrastructure action
          g.stateTimer -= dt;
          if (g.routineAction === 'ticket' || g.routineAction === 'turnstile') {
            // Tap golden park pass onto brass turnstile scanner
            rightArmX = -1.24;
            rightArmZ = -0.1;
            targetHeadPitch = 0.14;
          } else if (g.routineAction === 'pay') {
            // Pay cashier at Takilya window & collect golden park pass
            const gest = Math.sin(t * 4.2 + g.phase);
            rightArmX = -1.16 + gest * 0.18;
            rightArmZ = -0.12;
            leftArmX = -0.52;
            targetHeadPitch = -0.06;
            targetHeadYaw = gest * 0.12;
          } else if (g.routineAction === 'browse') {
            // Inspect souvenir window beneath striped awning
            targetHeadYaw = Math.sin(t * 1.4 + g.phase) * 0.34;
            targetHeadPitch = -0.05 + Math.sin(t * 2.1 + g.phase) * 0.08;
            rightArmX = -0.82 + Math.sin(t * 2.6 + g.phase) * 0.16;
            leftArmX = -0.35;
          } else if (g.routineAction === 'order') {
            // Order at Dap-ay Feast Hall counter
            rightArmX = -0.95 + Math.sin(t * 3.8 + g.phase) * 0.22;
            leftArmX = -0.45;
            targetHeadPitch = -0.1;
          } else if (g.routineAction === 'info') {
            // Consult Klinika & Info Hub window
            const gest = Math.sin(t * 3.6 + g.phase);
            rightArmX = -0.78 + gest * 0.22;
            leftArmX = -0.62 - gest * 0.15;
            targetHeadPitch = Math.sin(t * 2.8 + g.phase) * 0.1;
          } else if (g.routineAction === 'deliver') {
            // Set down tray / greet diners
            rightArmX = -0.9;
            leftArmX = -0.9;
            torsoPitch = 0.14;
          } else if (g.routineAction === 'wc') {
            // Brief stop at restroom entrance
            targetHeadPitch = 0.05;
          }

          if (g.stateTimer <= 0) {
            g.state = 'routineWalk';
            g.routineAction = null;
            this.advanceRoutineWaypoint(g, def);
          }
        }
        g.yaw = lerpAngle(g.yaw, g.targetYaw, Math.min(1, dt * 6.5));
      } else {
        // Free Stroller State Machine
        if (g.state === 'walk') {
          const path = WALK_PATHS[g.pathIdx];
          const prevT = g.t;
          g.t += g.speed * dt;
          if (path.closed) {
            g.t = ((g.t % 1) + 1) % 1;
          } else {
            if (g.t >= 0.98) {
              g.t = 0.98;
              g.speed = -Math.abs(g.speed);
            } else if (g.t <= 0.02) {
              g.t = 0.02;
              g.speed = Math.abs(g.speed);
            }
          }

          path.fn(g.t, this._pos);
          const lookAheadT = path.closed
            ? ((g.t + Math.sign(g.speed) * 0.012 + 1) % 1)
            : THREE.MathUtils.clamp(g.t + Math.sign(g.speed) * 0.012, 0.005, 0.995);
          path.fn(lookAheadT, this._nextPos);

          const dx = this._nextPos.x - this._pos.x;
          const dz = this._nextPos.z - this._pos.z;
          if (dx * dx + dz * dz > 1e-6) {
            g.targetYaw = Math.atan2(dx, dz);
          }

          g.x = this._pos.x + g.ox;
          g.z = this._pos.z + g.oz;

          const stridePhase = t * 6.8 + g.phase;
          const moveFactor = Math.abs(g.t - prevT) > 0 ? 1 : 0;
          legSwing = Math.sin(stridePhase) * 0.56 * moveFactor;
          hopY = Math.abs(Math.sin(stridePhase)) * 0.045 * moveFactor;
          torsoPitch = 0.05;

          leftArmX = -legSwing * 0.72;
          rightArmX = legSwing * 0.72;
          targetHeadYaw = Math.sin(t * 0.8 + g.phase) * 0.14;

          g.cooldown -= dt;
          if (g.cooldown <= 0) {
            this.tryTriggerStrollerInteraction(i, g);
          }
        } else if (g.state === 'photo') {
          g.stateTimer -= dt;
          showPhone = true;
          leftArmX = -1.48;
          leftArmZ = -0.26;
          rightArmX = -1.48;
          rightArmZ = 0.26;
          targetHeadPitch = -0.18;
          torsoPitch = -0.04;

          if (g.flashAge < 0 && g.stateTimer < 1.55) {
            g.flashAge = 0;
          }
          if (g.stateTimer <= 0) {
            g.state = 'walk';
            g.cooldown = 7.0 + Math.random() * 9.0;
          }
        } else if (g.state === 'chat') {
          g.stateTimer -= dt;
          const waving = g.stateTimer > 2.4;
          if (waving) {
            rightArmX = -2.42;
            rightArmZ = -0.32 + Math.sin(t * 14 + g.phase) * 0.3;
            leftArmX = -0.22;
          } else {
            const gest = Math.sin(t * 5.2 + g.phase);
            rightArmX = -0.62 + gest * 0.26;
            rightArmZ = -0.18;
            leftArmX = -0.52 - gest * 0.2;
            leftArmZ = 0.18;
          }
          targetHeadPitch = Math.sin(t * 4.2 + g.phase) * 0.11;
          targetHeadYaw = Math.sin(t * 1.9 + g.phase) * 0.14;

          if (g.stateTimer <= 0) {
            g.state = 'walk';
            g.partnerIdx = -1;
            g.cooldown = 8.0 + Math.random() * 10.0;
          }
        } else if (g.state === 'cheer') {
          g.stateTimer -= dt;
          const pump = Math.sin(t * 10.5 + g.phase);
          rightArmX = -2.55 + pump * 0.28;
          rightArmZ = -0.28;
          leftArmX = -2.35 - pump * 0.24;
          leftArmZ = 0.28;
          targetHeadPitch = -0.46;
          torsoPitch = -0.09;
          hopY = Math.abs(Math.sin(t * 6.2 + g.phase)) * 0.12;

          if (g.stateTimer <= 0) {
            g.state = 'walk';
            g.cooldown = 7.5 + Math.random() * 9.5;
          }
        }

        g.yaw = lerpAngle(g.yaw, g.targetYaw, Math.min(1, dt * 6.5));
      }

      // Prop-specific arm pose overrides
      if (g.prop === 'tray') {
        leftArmX = -1.06;
        leftArmZ = -0.14;
        rightArmX = -1.06;
        rightArmZ = 0.14;
      } else if (
        g.state !== 'photo' &&
        g.state !== 'cheer' &&
        g.routineAction !== 'ticket' &&
        g.routineAction !== 'pay' &&
        g.routineAction !== 'turnstile'
      ) {
        if (g.prop === 'lantern') {
          rightArmX = -0.88 + Math.sin(t * 3.0 + g.phase) * 0.07;
          rightArmZ = -0.14;
        } else if (g.prop === 'balloon') {
          rightArmX = -0.62 + Math.sin(t * 2.4 + g.phase) * 0.08;
          rightArmZ = -0.18;
        } else if (g.prop === 'ticket') {
          rightArmX = -0.78 + Math.sin(t * 2.8 + g.phase) * 0.08;
          rightArmZ = -0.12;
        } else if (g.prop === 'agimatBag' && !isSeated) {
          leftArmX = -legSwing * 0.26;
          leftArmZ = 0.16;
        }
      }

      const headRate = Math.min(1, dt * 7.5);
      g.headPitch = THREE.MathUtils.lerp(g.headPitch, targetHeadPitch, headRate);
      g.headYaw = THREE.MathUtils.lerp(g.headYaw, targetHeadYaw, headRate);

      if (g.flashAge >= 0) {
        g.flashAge += dt;
        if (g.flashAge > 0.28) g.flashAge = -1;
      }

      // Solid-body non-interpenetration law for walking guests (never pass through structures or other guests)
      if (g.role === 'stroller' || g.role === 'routine') {
        if (collisionWorld) {
          collisionWorld.resolveAgent2D(g, 0.42);
        }
        // Pairwise personal-space separation against active moving & queuing guests
        const minDist = 0.68;
        const minDistSq = minDist * minDist;
        const checkLimit = this.strollerCount + this.routineCount + this.queuerCount;
        for (let j = 0; j < checkLimit; j++) {
          if (j === i) continue;
          const other = this.agents[j];
          if (!this.isAgentVisible(j, other)) continue;
          const dx = g.x - other.x;
          const dz = g.z - other.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < minDistSq) {
            const d = Math.sqrt(dSq);
            if (d > 1e-4) {
              const push = (minDist - d) * (other.role === 'queuer' ? 0.9 : 0.5);
              const nx = dx / d;
              const nz = dz / d;
              g.x += nx * push;
              g.z += nz * push;
              if (other.role === 'stroller' || other.role === 'routine') {
                other.x -= nx * push;
                other.z -= nz * push;
              }
            } else {
              const ang = (i * 1.73 + j * 0.91) % (Math.PI * 2);
              g.x += Math.cos(ang) * 0.25;
              g.z += Math.sin(ang) * 0.25;
            }
          }
        }
        if (collisionWorld) {
          collisionWorld.resolveAgent2D(g, 0.42);
        }
      }

      // Compute Root Transform
      const groundOffset = 0.12;
      this._euler.set(0, g.yaw, 0, 'YXZ');
      this._quat.setFromEuler(this._euler);
      this._scale.setScalar(g.scale);
      this._pos.set(g.x, groundOffset + hopY, g.z);
      this._rootM.compose(this._pos, this._quat, this._scale);

      const hipY = isSeated ? 0.44 : 0.56;
      const shoulderY = hipY + 0.43;
      const headY = hipY + 0.65;

      // 1. Torso
      this.composeLocal(0, hipY, 0, torsoPitch, 0, 0, 1, 1, 1);
      this._partM.multiplyMatrices(this._rootM, this._localM);
      this.torsoMesh.setMatrixAt(i, this._partM);

      // 2. Legs
      if (isSeated) {
        this.composeLocal(0.1, hipY, 0.06, -1.28, 0.08, 0, 1, 0.92, 1);
        this._partM.multiplyMatrices(this._rootM, this._localM);
        this.leftLegMesh.setMatrixAt(i, this._partM);

        this.composeLocal(-0.1, hipY, 0.06, -1.28, -0.08, 0, 1, 0.92, 1);
        this._partM.multiplyMatrices(this._rootM, this._localM);
        this.rightLegMesh.setMatrixAt(i, this._partM);
      } else {
        this.composeLocal(0.095, hipY, 0, legSwing, 0, 0, 1, 1, 1);
        this._partM.multiplyMatrices(this._rootM, this._localM);
        this.leftLegMesh.setMatrixAt(i, this._partM);

        this.composeLocal(-0.095, hipY, 0, -legSwing, 0, 0, 1, 1, 1);
        this._partM.multiplyMatrices(this._rootM, this._localM);
        this.rightLegMesh.setMatrixAt(i, this._partM);
      }

      // 3. Arms + Agimat Bag
      this.composeLocal(0.2, shoulderY, 0, leftArmX, 0, leftArmZ, 1, 1, 1);
      this._partM.multiplyMatrices(this._rootM, this._localM);
      this.leftArmMesh.setMatrixAt(i, this._partM);

      if (g.prop === 'agimatBag') {
        this.composeLocal(0, -0.4, 0, -leftArmX * 0.5, 0, 0, 1, 1, 1);
        this._handM.multiplyMatrices(this._partM, this._localM);
        this.agimatBagMesh.setMatrixAt(i, this._handM);
      } else {
        this.agimatBagMesh.setMatrixAt(i, this._zeroM);
      }

      this.composeLocal(-0.2, shoulderY, 0, rightArmX, 0, rightArmZ, 1, 1, 1);
      this._partM.multiplyMatrices(this._rootM, this._localM);
      this.rightArmMesh.setMatrixAt(i, this._partM);

      // 4. Handheld Props (Lantern, Balloon, Food Tray, Camera Phone)
      if (g.prop === 'lantern') {
        this._worldHand.set(0, -0.42, 0.04).applyMatrix4(this._partM);
        const sway = Math.sin(t * 3.4 + g.phase) * 0.14;
        this._euler.set(sway, g.yaw, sway * 0.6, 'YXZ');
        this._quat.setFromEuler(this._euler);
        this._scale.setScalar(g.scale);
        this._handM.compose(
          this._pos.set(this._worldHand.x, this._worldHand.y - 0.12 * g.scale, this._worldHand.z),
          this._quat,
          this._scale
        );
        this.lanternMesh.setMatrixAt(i, this._handM);

        if (lanternIdx < this.lanternSprites.length) {
          const sp = this.lanternSprites[lanternIdx];
          sp.visible = !this.eco;
          if (!this.eco) {
            sp.position.set(
              this._worldHand.x,
              this._worldHand.y - 0.12 * g.scale,
              this._worldHand.z
            );
          }
          lanternIdx++;
        }
      } else {
        this.lanternMesh.setMatrixAt(i, this._zeroM);
      }

      if (g.prop === 'balloon') {
        this._worldHand.set(0, -0.41, 0).applyMatrix4(this._partM);
        const bx = Math.sin(t * 2.1 + g.phase) * 0.09;
        const bz = Math.cos(t * 1.7 + g.phase) * 0.09;
        this._euler.set(bz * 0.7, 0, -bx * 0.7, 'YXZ');
        this._quat.setFromEuler(this._euler);
        this._scale.setScalar(g.scale);
        this._handM.compose(this._worldHand, this._quat, this._scale);
        this.balloonStringMesh.setMatrixAt(i, this._handM);

        this._pos.set(
          this._worldHand.x + bx * g.scale,
          this._worldHand.y + 0.78 * g.scale,
          this._worldHand.z + bz * g.scale
        );
        this._handM.compose(this._pos, this._quat, this._scale);
        this.balloonMesh.setMatrixAt(i, this._handM);
      } else {
        this.balloonStringMesh.setMatrixAt(i, this._zeroM);
        this.balloonMesh.setMatrixAt(i, this._zeroM);
      }

      if (g.prop === 'tray') {
        this.composeLocal(0, shoulderY - 0.14, 0.36, 0, 0, 0, 1, 1, 1);
        this._handM.multiplyMatrices(this._rootM, this._localM);
        this.trayMesh.setMatrixAt(i, this._handM);
      } else {
        this.trayMesh.setMatrixAt(i, this._zeroM);
      }

      if (g.prop === 'ticket') {
        this.composeLocal(0, -0.4, 0.07, 0.25, 0, 0, 1, 1, 1);
        this._handM.multiplyMatrices(this._partM, this._localM);
        this.ticketPropMesh.setMatrixAt(i, this._handM);
      } else {
        this.ticketPropMesh.setMatrixAt(i, this._zeroM);
      }

      if (showPhone) {
        this.composeLocal(0, shoulderY + 0.09, 0.36, -0.12, 0, 0, 1, 1, 1);
        this._handM.multiplyMatrices(this._rootM, this._localM);
        this.phoneMesh.setMatrixAt(i, this._handM);

        if (g.flashAge >= 0 && activeFlashIdx < this.flashSprites.length) {
          this._worldHand.set(0, 0.02, 0.09).applyMatrix4(this._handM);
          const sp = this.flashSprites[activeFlashIdx++];
          const k = 1 - g.flashAge / 0.28;
          const intensity = Math.max(0, k * k);
          const flashSize = (1.6 + (1 - k) * 2.4) * g.scale;
          sp.visible = true;
          sp.position.copy(this._worldHand);
          sp.scale.set(flashSize, flashSize, 1);
          (sp.material as THREE.SpriteMaterial).opacity = intensity * 0.95;
        }
      } else {
        this.phoneMesh.setMatrixAt(i, this._zeroM);
      }

      // 5. Head & Headgear
      this.composeLocal(0, headY, 0, g.headPitch, g.headYaw, 0, 1, 1, 1);
      this._partM.multiplyMatrices(this._rootM, this._localM);
      this.headMesh.setMatrixAt(i, this._partM);

      if (g.headgear === 'hair') {
        this.hairMesh.setMatrixAt(i, this._partM);
        this.capMesh.setMatrixAt(i, this._zeroM);
        this.sunhatMesh.setMatrixAt(i, this._zeroM);
      } else if (g.headgear === 'cap') {
        this.composeLocal(0, 0.03, 0, -0.05, 0, 0, 1, 1, 1);
        this._handM.multiplyMatrices(this._partM, this._localM);
        this.capMesh.setMatrixAt(i, this._handM);
        this.hairMesh.setMatrixAt(i, this._zeroM);
        this.sunhatMesh.setMatrixAt(i, this._zeroM);
      } else {
        this.composeLocal(0, 0.055, 0, -0.06, 0, 0, 1, 1, 1);
        this._handM.multiplyMatrices(this._partM, this._localM);
        this.sunhatMesh.setMatrixAt(i, this._handM);
        this.hairMesh.setMatrixAt(i, this._zeroM);
        this.capMesh.setMatrixAt(i, this._zeroM);
      }

      // 6. Backpack
      if (g.hasBackpack && !isSeated) {
        this.composeLocal(0, hipY + 0.26, -0.17, torsoPitch, 0, 0, 1, 1, 1);
        this._partM.multiplyMatrices(this._rootM, this._localM);
        this.backpackMesh.setMatrixAt(i, this._partM);
      } else {
        this.backpackMesh.setMatrixAt(i, this._zeroM);
      }
    }

    for (let f = activeFlashIdx; f < this.flashSprites.length; f++) {
      this.flashSprites[f].visible = false;
    }

    this.torsoMesh.instanceMatrix.needsUpdate = true;
    this.headMesh.instanceMatrix.needsUpdate = true;
    this.leftLegMesh.instanceMatrix.needsUpdate = true;
    this.rightLegMesh.instanceMatrix.needsUpdate = true;
    this.leftArmMesh.instanceMatrix.needsUpdate = true;
    this.rightArmMesh.instanceMatrix.needsUpdate = true;
    this.hairMesh.instanceMatrix.needsUpdate = true;
    this.capMesh.instanceMatrix.needsUpdate = true;
    this.sunhatMesh.instanceMatrix.needsUpdate = true;
    this.backpackMesh.instanceMatrix.needsUpdate = true;
    this.lanternMesh.instanceMatrix.needsUpdate = true;
    this.balloonMesh.instanceMatrix.needsUpdate = true;
    this.balloonStringMesh.instanceMatrix.needsUpdate = true;
    this.agimatBagMesh.instanceMatrix.needsUpdate = true;
    this.phoneMesh.instanceMatrix.needsUpdate = true;
    this.trayMesh.instanceMatrix.needsUpdate = true;
    this.ticketPropMesh.instanceMatrix.needsUpdate = true;
  }

  private advanceRoutineWaypoint(g: GuestAgent, def: RoutineDef) {
    const next = g.wpIdx + 1;
    if (next >= def.points.length) {
      if (def.loopBackJump) {
        const start = def.points[0];
        g.x = start.x;
        g.z = start.z;
        g.wpIdx = 1 % def.points.length;
        g.prop = start.grantProp ?? def.initialProp;
      } else {
        g.wpIdx = 0;
      }
    } else {
      g.wpIdx = next;
    }
  }

  public countGuestsInRadius(x: number, z: number, radius: number): number {
    const rSq = radius * radius;
    let count = 0;
    for (let i = 0; i < this.agents.length; i++) {
      if (this.eco && i % 2 !== 0) continue;
      const g = this.agents[i];
      const dx = g.x - x;
      const dz = g.z - z;
      if (dx * dx + dz * dz <= rSq) {
        count++;
      }
    }
    return count;
  }

  private hideInstance(i: number) {
    this.torsoMesh.setMatrixAt(i, this._zeroM);
    this.headMesh.setMatrixAt(i, this._zeroM);
    this.leftLegMesh.setMatrixAt(i, this._zeroM);
    this.rightLegMesh.setMatrixAt(i, this._zeroM);
    this.leftArmMesh.setMatrixAt(i, this._zeroM);
    this.rightArmMesh.setMatrixAt(i, this._zeroM);
    this.hairMesh.setMatrixAt(i, this._zeroM);
    this.capMesh.setMatrixAt(i, this._zeroM);
    this.sunhatMesh.setMatrixAt(i, this._zeroM);
    this.backpackMesh.setMatrixAt(i, this._zeroM);
    this.lanternMesh.setMatrixAt(i, this._zeroM);
    this.balloonMesh.setMatrixAt(i, this._zeroM);
    this.balloonStringMesh.setMatrixAt(i, this._zeroM);
    this.agimatBagMesh.setMatrixAt(i, this._zeroM);
    this.phoneMesh.setMatrixAt(i, this._zeroM);
    this.trayMesh.setMatrixAt(i, this._zeroM);
    this.ticketPropMesh.setMatrixAt(i, this._zeroM);
  }

  private composeLocal(
    px: number,
    py: number,
    pz: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number
  ) {
    this._pos.set(px, py, pz);
    this._euler.set(rx, ry, rz, 'YXZ');
    this._quat.setFromEuler(this._euler);
    this._scale.set(sx, sy, sz);
    this._localM.compose(this._pos, this._quat, this._scale);
  }
}
