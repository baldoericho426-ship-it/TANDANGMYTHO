import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { InstancedGlowBatch, markDynamicSubtree } from './SceneOptimizer';
import {
  getDapAyStools,
  PARK_BENCHES,
  ParkCollisionWorld,
} from './CollisionSystem';
import { FEAST_HALL_SPEC } from './FeastHallBuilder';
import {
  dampValue,
  evaluateStaffDutyPulse,
  GaitStepResult,
  stepDistanceSyncedGait,
} from './HumanAnimationKinematics';
import {
  getCrowdHumanGeometries,
  getHumanContactShadowMaterial,
} from './RealisticHumanBuilder';
import { SARIMANOK_MASCOT_SPEC } from './SarimanokMascotBuilder';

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
  | 'deliver'
  | 'selfie';
export type HeadgearKind = 'hair' | 'cap' | 'sunhat';
export type PropKind = 'none' | 'lantern' | 'balloon' | 'agimatBag' | 'tray' | 'ticket';

export interface CrowdTicketCallbacks {
  onCashierPay?: (kioskIdx: 0 | 1) => void;
  onTurnstilePass?: (laneIdx: number) => void;
  onMascotSelfie?: (guestX: number, guestZ: number, flashFired: boolean) => void;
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

interface GuestAgent {
  role: 'stroller' | 'routine' | 'queuer' | 'bench' | 'diner';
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
  seatX: number;
  seatZ: number;
  seatYaw: number;
  queueIdx: number;
  queueSlot: number;
  stepFromX: number;
  stepFromZ: number;
  stepToX: number;
  stepToZ: number;
  stepProgress: number;
  routineIdx: number;
  wpIdx: number;
  routineAction: RoutineAction | null;
  moveSpeed: number;
  prevX: number;
  prevZ: number;
  gaitDist: number;
  moveBlend: number;
  curLegSwing: number;
  curLeftArmX: number;
  curLeftArmZ: number;
  curRightArmX: number;
  curRightArmZ: number;
  curTorsoPitch: number;
  curTorsoYaw: number;
  curTorsoRoll: number;
  curHopY: number;
  curSeatLegL: number;
  curSeatLegR: number;
  isWalking: boolean;
  showPhone: boolean;
  slideSign: 1 | -1;
}

const AGENT_COLLISION_RADIUS = 0.36;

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

// Purpose-built doorway & infrastructure waypoint routines (strictly on cobblestone & clear of all colliders)
const BUILDING_ROUTINES: RoutineDef[] = [
  // 0: West Parking Lot A -> Main Security Bag-Check -> West Takilya Pay -> Lane 0 Turnstile -> Main Promenade
  {
    initialProp: 'none',
    loopBackJump: true,
    points: [
      { x: -21.2, z: 67.6, grantProp: 'none' },
      { x: -13.0, z: 67.6, grantProp: 'none' },
      { x: -3.0, z: 67.4, grantProp: 'none' },
      {
        x: -3.0,
        z: 65.8,
        action: 'ticket',
        faceX: -4.2,
        faceZ: 66.2,
        duration: 1.4,
        grantProp: 'none',
      },
      { x: -3.0, z: 63.4, grantProp: 'none' },
      { x: -3.2, z: 57.6 },
      {
        x: -3.22,
        z: 55.2,
        action: 'pay',
        faceX: -5.6,
        faceZ: 55.2,
        duration: 2.5,
        grantProp: 'ticket',
        kioskIdx: 0,
      },
      { x: -2.55, z: 54.15, grantProp: 'ticket' },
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
      { x: -2.1, z: 48.0, grantProp: 'ticket' },
      { x: -1.25, z: 44.2, grantProp: 'ticket' },
      { x: -1.25, z: 41.5, grantProp: 'ticket' },
      { x: -1.35, z: 27.0, grantProp: 'none' },
      { x: -1.65, z: 14.4 },
    ],
  },
  // 1: East Parking Lot B -> Main Security Bag-Check -> East Takilya Pay -> Lane 3 Turnstile -> Main Promenade
  {
    initialProp: 'none',
    loopBackJump: true,
    points: [
      { x: 21.2, z: 67.6, grantProp: 'none' },
      { x: 13.0, z: 67.6, grantProp: 'none' },
      { x: 3.0, z: 67.4, grantProp: 'none' },
      {
        x: 3.0,
        z: 65.8,
        action: 'ticket',
        faceX: 4.2,
        faceZ: 66.2,
        duration: 1.4,
        grantProp: 'none',
      },
      { x: 3.0, z: 63.4, grantProp: 'none' },
      { x: 3.2, z: 57.6 },
      {
        x: 3.22,
        z: 55.2,
        action: 'pay',
        faceX: 5.6,
        faceZ: 55.2,
        duration: 2.5,
        grantProp: 'ticket',
        kioskIdx: 1,
      },
      { x: 2.55, z: 54.15, grantProp: 'ticket' },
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
      { x: 2.1, z: 48.0, grantProp: 'ticket' },
      { x: 1.25, z: 44.2, grantProp: 'ticket' },
      { x: 1.25, z: 41.5, grantProp: 'ticket' },
      { x: 1.35, z: 27.0, grantProp: 'none' },
      { x: 1.65, z: 14.4 },
    ],
  },
  // 2: Tindahan ng Agimat Browsing (Window 1) -> Pick Up Bag -> South Exit Gate -> West Parking Lot A
  {
    initialProp: 'none',
    loopBackJump: true,
    points: [
      { x: -10.0, z: 12.6, grantProp: 'none' },
      { x: -15.8, z: 24.4 },
      { x: -21.6, z: 34.4 },
      {
        x: -24.05,
        z: 34.1,
        action: 'browse',
        faceX: -28.0,
        faceZ: 33.0,
        duration: 4.0,
        grantProp: 'agimatBag',
      },
      { x: -23.0, z: 36.2, grantProp: 'agimatBag' },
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
      { x: -10.8, z: 13.8, grantProp: 'none' },
      { x: -16.4, z: 26.2 },
      { x: -22.2, z: 35.4 },
      {
        x: -24.05,
        z: 35.6,
        action: 'browse',
        faceX: -28.0,
        faceZ: 33.0,
        duration: 3.6,
        grantProp: 'agimatBag',
      },
      { x: -22.8, z: 36.8, grantProp: 'agimatBag' },
      { x: -22.0, z: 42.0, grantProp: 'agimatBag' },
      { x: -20.5, z: 49.8, grantProp: 'agimatBag' },
      { x: -20.4, z: 55.0, grantProp: 'agimatBag' },
    ],
  },
  // 4: Dap-ay Feast Hall Order -> Carry Food Tray cleanly down the wide central aisle & West flank corridor
  {
    initialProp: 'none',
    points: [
      { x: -0.75, z: 3.5, grantProp: 'none' },
      { x: -0.85, z: 1.9, action: 'order', faceX: -4.55, faceZ: 2.08, duration: 3.0, grantProp: 'tray' },
      { x: -0.85, z: 4.2, grantProp: 'tray' },
      { x: -0.85, z: 6.65, grantProp: 'tray' },
      { x: -5.35, z: 6.65, action: 'deliver', faceX: -7.5, faceZ: 6.5, duration: 2.5, grantProp: 'none' },
      { x: -0.85, z: 6.65, grantProp: 'none' },
      { x: -0.85, z: 4.2, grantProp: 'none' },
    ],
  },
  // 5: Dap-ay Feast Hall Order -> Carry Food Tray cleanly down the wide central aisle & East flank corridor
  {
    initialProp: 'none',
    points: [
      { x: 0.75, z: 3.5, grantProp: 'none' },
      { x: 0.85, z: 1.9, action: 'order', faceX: 4.55, faceZ: 2.08, duration: 3.0, grantProp: 'tray' },
      { x: 0.85, z: 4.2, grantProp: 'tray' },
      { x: 0.85, z: 6.65, grantProp: 'tray' },
      { x: 5.35, z: 6.65, action: 'deliver', faceX: 7.5, faceZ: 6.5, duration: 2.5, grantProp: 'none' },
      { x: 0.85, z: 6.65, grantProp: 'none' },
      { x: 0.85, z: 4.2, grantProp: 'none' },
    ],
  },
  // 6: Klinika ng Babaylan & Info Hub Inquiry Loop (clear of wayfinding totem & benches)
  {
    initialProp: 'none',
    points: [
      { x: 10.0, z: 12.6 },
      { x: 15.2, z: 24.2 },
      { x: 21.8, z: 34.8 },
      { x: 24.05, z: 34.7, action: 'info', faceX: 28.0, faceZ: 33.0, duration: 4.2 },
      { x: 22.0, z: 36.2 },
      { x: 13.5, z: 36.35 },
      { x: 5.5, z: 36.35 },
      { x: 15.5, z: 36.35 },
      { x: 21.8, z: 35.6 },
      { x: 15.0, z: 23.6 },
    ],
  },
  // 7: Central Plaza Restroom Pavilion Visit (dedicated East Plaza WC Spur)
  {
    initialProp: 'none',
    points: [
      { x: 11.4, z: 2.2 },
      { x: 13.4, z: 2.7 },
      { x: 14.55, z: 2.96, action: 'wc', faceX: 17.2, faceZ: 3.4, duration: 3.4 },
      { x: 13.2, z: 2.65 },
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
      { x: -18.2, z: -0.35, action: 'wc', faceX: -18.2, faceZ: 2.2, duration: 3.5 },
      { x: -18.2, z: -3.65 },
      { x: -15.5, z: -3.4 },
    ],
  },
  // 9: Right Wing Restroom Pavilion Visit (cleanly outside Grand Carousel perimeter & WC wall)
  {
    initialProp: 'none',
    points: [
      { x: 33.2, z: 18.4 },
      { x: 33.95, z: 19.15, action: 'wc', faceX: 36.6, faceZ: 20.5, duration: 3.5 },
      { x: 33.2, z: 18.4 },
      { x: 34.4, z: 15.2 },
      { x: 33.9, z: 17.3 },
    ],
  },
  // 10: Meet Sari! Front-Left Shoulder-to-Shoulder Mascot Selfie Loop (Welcome Arch Court NE, 1.46m clear of Sari & 1.41m clear of lamp)
  {
    initialProp: 'none',
    points: [
      { x: 1.4, z: 31.2 },
      { x: 1.8, z: 36.6 },
      { x: 3.2, z: 39.2 },
      {
        x: 4.45,
        z: 39.41,
        action: 'selfie',
        faceX: 3.07,
        faceZ: 40.01,
        duration: 5.4,
      },
      { x: 2.6, z: 39.9 },
      { x: -1.4, z: 38.5 },
      { x: -1.4, z: 31.4 },
      { x: 0.0, z: 29.8 },
    ],
  },
  // 11: Meet Sari! Front-Right Mascot Selfie Loop via SE Cross-Connector & Welcome Arch Court (1.37m clear of Sari & 1.80m clear of sign)
  {
    initialProp: 'none',
    points: [
      { x: 12.5, z: 36.25 },
      { x: 6.4, z: 36.25 },
      { x: 2.0, z: 36.6 },
      { x: 2.8, z: 40.3 },
      {
        x: 4.89,
        z: 40.53,
        action: 'selfie',
        faceX: 3.51,
        faceZ: 41.13,
        duration: 5.2,
      },
      { x: 2.6, z: 40.4 },
      { x: 1.9, z: 36.5 },
      { x: 8.8, z: 36.25 },
    ],
  },
];

const LANDMARK_TARGETS: LandmarkTarget[] = [
  { x: 0, y: 6.5, z: 44, radius: 13.5, kind: 'photo' },
  { x: SARIMANOK_MASCOT_SPEC.x, y: 1.65, z: SARIMANOK_MASCOT_SPEC.z, radius: 7.2, kind: 'photo' },
  { x: 0, y: 6.0, z: -24, radius: 15.0, kind: 'photo' },
  { x: 26, y: 5.5, z: 14, radius: 13.5, kind: 'photo' },
  { x: 0, y: 4.5, z: -2, radius: 11.5, kind: 'photo' },
  { x: 34, y: 5.0, z: -14, radius: 16.0, kind: 'photo' },
  { x: -34, y: 14.0, z: -4, radius: 18.0, kind: 'cheer' },
  { x: -24, y: 17.5, z: -26, radius: 20.0, kind: 'cheer' },
  { x: 16, y: 24.0, z: -34, radius: 22.0, kind: 'cheer' },
];

// Obstacle-safe strolling paths (stay strictly centered on active cobblestone walkways & real-life sidewalks)
const WALK_PATHS: PathDef[] = [
  {
    // Main Entrance Royal Promenade (smooth straight flow under Welcome Arch between Takilya Plaza & Central Plaza)
    fn: (t, o) => o.set(Math.sin(t * Math.PI) * 0.35, 0, THREE.MathUtils.lerp(46.2, 14.5, t)),
    closed: false,
    zone: 'entrance',
  },
  {
    // Outer Central Plaza Promenade Ring (bulges gently south to stay clear of Dap-ay tables, stools & east bench)
    fn: (t, o) => {
      const a = t * Math.PI * 2;
      const south = Math.max(0, Math.sin(a));
      const r = 10.7 + 2.95 * Math.pow(south, 1.45);
      o.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    },
    closed: true,
    zone: 'plaza',
  },
  {
    // North Sunrise Hub Spoke (stops cleanly before Sunrise Hub arched doorway)
    fn: (t, o) => o.set(Math.sin(t * Math.PI) * 0.45, 0, THREE.MathUtils.lerp(-11.0, -17.4, t)),
    closed: false,
    zone: 'sunrise',
  },
  {
    // Southwest Spoke -> Agimat Forecourt (strictly centered on SW cobblestone avenue)
    fn: (t, o) => o.set(THREE.MathUtils.lerp(-9.6, -21.4, t), 0, THREE.MathUtils.lerp(11.4, 33.8, t)),
    closed: false,
    zone: 'agimat',
  },
  {
    // Southeast Spoke -> Klinika Forecourt (strictly centered on SE cobblestone avenue)
    fn: (t, o) => o.set(THREE.MathUtils.lerp(9.6, 21.4, t), 0, THREE.MathUtils.lerp(11.4, 33.8, t)),
    closed: false,
    zone: 'klinika',
  },
  {
    // Northwest Spoke -> Sarimanok Sky-Station Entrance (aligned strictly to NW cobblestone avenue centerline)
    fn: (t, o) => o.set(THREE.MathUtils.lerp(-10.4, -18.6, t), 0, THREE.MathUtils.lerp(-11.2, -20.1, t)),
    closed: false,
    zone: 'sunrise',
  },
  {
    // South Cross-Connector (cleanly south of entrance benches at z = 34.8 and signposts at z = 34.0)
    fn: (t, o) => o.set(THREE.MathUtils.lerp(-21.8, 21.8, t), 0, 36.25),
    closed: false,
    zone: 'entrance',
  },
  {
    // Entrance Security Forecourt & Lot A/B Sidewalk Promenade (replaces unrealistic two-way walking in one-way Exit Gate)
    fn: (t, o) => o.set(THREE.MathUtils.lerp(-17.0, 17.0, t), 0, 67.65),
    closed: false,
    zone: 'entrance',
  },
  {
    // Southeast Spoke -> Central Plaza Ring -> Grand Carousel Spoke (100% on active cobblestone)
    fn: (t, o) => {
      if (t < 0.54) {
        const u = t / 0.54;
        o.set(THREE.MathUtils.lerp(21.6, 9.5, u), 0, THREE.MathUtils.lerp(33.3, 10.5, u));
      } else if (t < 0.74) {
        const u = (t - 0.54) / 0.2;
        const a = THREE.MathUtils.lerp(0.835, 0.409, u);
        const r = THREE.MathUtils.lerp(13.6, 13.1, u);
        o.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      } else {
        const u = (t - 0.74) / 0.26;
        o.set(THREE.MathUtils.lerp(12.0, 18.6, u), 0, THREE.MathUtils.lerp(5.2, 9.4, u));
      }
    },
    closed: false,
    zone: 'carousel',
  },
  {
    // Southwest Spoke -> Lakeside Boardwalk Pier Branch (Agimat -> SW Spoke -> Pier Landing)
    fn: (t, o) => {
      if (t < 0.76) {
        const u = t / 0.76;
        o.set(THREE.MathUtils.lerp(-21.8, -12.15, u), 0, THREE.MathUtils.lerp(33.7, 15.5, u));
      } else {
        const u = (t - 0.76) / 0.24;
        o.set(THREE.MathUtils.lerp(-12.15, -16.2, u), 0, 15.5);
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
  private routineCount = 30;
  private queuerCount = 30;
  private benchCount = 14;
  private dinerCount = getDapAyStools().length;
  private totalCount = 138;
  private eco = false;

  // Queue advance clocks
  private queueTimers = [0, 0, 0, 0, 0, 0];
  private prevTowerBoarding = false;

  // Articulated InstancedMeshes
  private torsoMesh!: THREE.InstancedMesh;
  private headMesh!: THREE.InstancedMesh;
  private leftLegMesh!: THREE.InstancedMesh;
  private rightLegMesh!: THREE.InstancedMesh;
  private seatedLeftLegMesh!: THREE.InstancedMesh;
  private seatedRightLegMesh!: THREE.InstancedMesh;
  private leftArmMesh!: THREE.InstancedMesh;
  private rightArmMesh!: THREE.InstancedMesh;

  // Headgear, Hair & Accessories InstancedMeshes
  private hairMesh!: THREE.InstancedMesh;
  private hairFullMesh!: THREE.InstancedMesh;
  private capMesh!: THREE.InstancedMesh;
  private sunhatMesh!: THREE.InstancedMesh;
  private backpackMesh!: THREE.InstancedMesh;
  private shadowMesh!: THREE.InstancedMesh;
  private updateTick = 0;

  // Hand-held Props InstancedMeshes
  private lanternMesh!: THREE.InstancedMesh;
  private balloonMesh!: THREE.InstancedMesh;
  private balloonStringMesh!: THREE.InstancedMesh;
  private agimatBagMesh!: THREE.InstancedMesh;
  private phoneMesh!: THREE.InstancedMesh;
  private trayMesh!: THREE.InstancedMesh;
  private ticketPropMesh!: THREE.InstancedMesh;
  private dinerUtensilMesh!: THREE.InstancedMesh;

  // Pooled Sprites (Camera Flashes) & 1-draw-call GPU Lantern Halo Batch
  private flashSprites: THREE.Sprite[] = [];
  private lanternGlowBatch: InstancedGlowBatch | null = null;
  private lanternOwnerCount = 0;
  private lanternColorR = 1.0;
  private lanternColorG = 0.82;
  private lanternColorB = 0.46;
  private lanternOpacity = 0.78;
  private seedLanternSpriteMat!: THREE.SpriteMaterial;

  // Reusable Zero-GC Math Objects
  private _rootM = new THREE.Matrix4();
  private _torsoM = new THREE.Matrix4();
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
  private _gaitScratch: GaitStepResult = { gaitDist: 0, moveBlend: 0, actualSpeed: 0 };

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
    // Dap-ay Feast Hall central portal stays completely open with zero velvet ropes!
    RIDE_QUEUES.forEach((q) => {
      if (q.id === 'ticketWest' || q.id === 'ticketEast') return;
      const head = q.slots[0];
      const tail = q.slots[q.slots.length - 1];
      addCorridor(tail[0], tail[1], head[0], head[1], 0.72, q.slots.length >= 6 ? 4 : 3);
    });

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
    // Crafted 4-leg turned teak dining chairs with slatted backrests around all 4 spaced Dap-ay tables
    // (16 chairs total — 4 per table, grounded on the 0.025m flagstone patio, seat top y=0.45m world,
    //  matched 1:1 to 0.76m dining tables, grounded eating diners & CollisionSystem)
    const seatWood = new THREE.MeshStandardMaterial({ color: 0x6c4024, roughness: 0.64 });
    const frameWood = new THREE.MeshStandardMaterial({ color: 0x3b2114, roughness: 0.72 });
    const chairCoords = getDapAyStools();
    const padY = FEAST_HALL_SPEC.courtyardPad.floorY; // 0.025m

    // Contoured wooden dining chair seat (local top at y = 0.425m -> world y = 0.450m)
    const seatGeo = new THREE.BoxGeometry(0.42, 0.04, 0.4);
    seatGeo.translate(0, 0.405, 0);

    // 4 tapered legs + stretchers + tall slatted wooden backrest positioned cleanly behind the seated diner (-Z)
    const frameParts: THREE.BufferGeometry[] = [];
    for (const [lx, lz] of [
      [-0.17, 0.16],
      [0.17, 0.16],
    ]) {
      const frontLeg = new THREE.CylinderGeometry(0.02, 0.016, 0.405, 6);
      frontLeg.translate(lx, 0.2025, lz);
      frameParts.push(frontLeg);
    }
    // Continuous rear leg + upright backrest stiles rising to local y = 0.885m (world y = 0.91m)
    for (const sx of [-0.17, 0.17]) {
      const backLeg = new THREE.CylinderGeometry(0.021, 0.017, 0.405, 6);
      backLeg.translate(sx, 0.2025, -0.17);
      frameParts.push(backLeg);

      const stile = new THREE.BoxGeometry(0.036, 0.48, 0.036);
      stile.rotateX(-0.08);
      stile.translate(sx, 0.645, -0.2);
      frameParts.push(stile);
    }
    // Curved/angled top crest rail & mid lumbar backrest slat (clear behind seated torso!)
    const topRail = new THREE.BoxGeometry(0.4, 0.072, 0.032);
    topRail.rotateX(-0.08);
    topRail.translate(0, 0.85, -0.215);
    frameParts.push(topRail);

    const midSlat = new THREE.BoxGeometry(0.36, 0.052, 0.026);
    midSlat.rotateX(-0.08);
    midSlat.translate(0, 0.66, -0.2);
    frameParts.push(midSlat);

    // Side & front lower stretcher bars for sturdy café silhouette
    for (const sx of [-0.17, 0.17]) {
      const sideBar = new THREE.BoxGeometry(0.024, 0.024, 0.33);
      sideBar.translate(sx, 0.14, 0);
      frameParts.push(sideBar);
    }
    const frontBar = new THREE.BoxGeometry(0.34, 0.024, 0.024);
    frontBar.translate(0, 0.14, 0.16);
    frameParts.push(frontBar);

    const frameGeo = mergeGeometries(frameParts, false) || frameParts[0];
    frameParts.forEach((g) => g.dispose());

    const seatI = new THREE.InstancedMesh(seatGeo, seatWood, chairCoords.length);
    seatI.castShadow = true;
    seatI.receiveShadow = true;
    const frameI = new THREE.InstancedMesh(frameGeo, frameWood, chairCoords.length);
    frameI.castShadow = true;

    const dummy = new THREE.Object3D();
    for (let idx = 0; idx < chairCoords.length; idx++) {
      const sc = chairCoords[idx];
      // Orient every chair facing inward toward its table center (+Z forward, backrest at -Z)
      const faceYaw = Math.atan2(sc.tableX - sc.x, sc.tableZ - sc.z);
      dummy.position.set(sc.x, padY, sc.z);
      dummy.rotation.set(0, faceYaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      seatI.setMatrixAt(idx, dummy.matrix);
      frameI.setMatrixAt(idx, dummy.matrix);
    }

    seatI.instanceMatrix.needsUpdate = true;
    seatI.computeBoundingSphere();
    frameI.instanceMatrix.needsUpdate = true;
    frameI.computeBoundingSphere();
    this.group.add(seatI, frameI);
  }

  private buildCrowdMeshes(
    glowGoldMat: THREE.SpriteMaterial,
    glowWhiteMat: THREE.SpriteMaterial
  ) {
    const N = this.totalCount;
    const hGeo = getCrowdHumanGeometries();

    const torsoGeo = hGeo.torso;
    const legGeo = hGeo.leg;
    const seatedLegGeo = hGeo.seatedLeg;
    const armGeo = hGeo.arm;
    const headGeo = hGeo.head;
    const hairShortGeo = hGeo.hairShort;
    const hairFullGeo = hGeo.hairFull;
    const capGeo = hGeo.cap;
    const sunhatGeo = hGeo.sunhat;
    const backpackGeo = hGeo.backpack;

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
      emissiveIntensity: 0.24,
      roughness: 0.72,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x141822,
      emissiveIntensity: 0.2,
      roughness: 0.8,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x4f3018,
      emissiveIntensity: 0.25,
      roughness: 0.64,
    });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 });
    const hatMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x261a10,
      emissiveIntensity: 0.2,
      roughness: 0.68,
    });
    const bagMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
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
    this.seatedLeftLegMesh = new THREE.InstancedMesh(seatedLegGeo, pantsMat, N);
    this.seatedRightLegMesh = new THREE.InstancedMesh(seatedLegGeo, pantsMat, N);
    this.leftArmMesh = new THREE.InstancedMesh(armGeo, clothMat, N);
    this.rightArmMesh = new THREE.InstancedMesh(armGeo, clothMat, N);

    this.hairMesh = new THREE.InstancedMesh(hairShortGeo, hairMat, N);
    this.hairFullMesh = new THREE.InstancedMesh(hairFullGeo, hairMat, N);
    this.capMesh = new THREE.InstancedMesh(capGeo, hatMat, N);
    this.sunhatMesh = new THREE.InstancedMesh(sunhatGeo, hatMat, N);
    this.backpackMesh = new THREE.InstancedMesh(backpackGeo, bagMat, N);
    this.shadowMesh = new THREE.InstancedMesh(hGeo.shadowDisc, getHumanContactShadowMaterial(), N);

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

    // Crafted metallic spoon prop held in seated diners' right hand while eating
    const spoonHandle = new THREE.BoxGeometry(0.016, 0.01, 0.16);
    spoonHandle.translate(0, 0, 0.06);
    const spoonBowl = new THREE.SphereGeometry(0.024, 6, 5);
    spoonBowl.scale(0.85, 0.35, 1.35);
    spoonBowl.translate(0, 0.004, 0.145);
    const utensilGeo = mergeGeometries([spoonHandle, spoonBowl], false) || spoonHandle;
    spoonHandle.dispose();
    spoonBowl.dispose();
    const utensilMat = new THREE.MeshStandardMaterial({
      color: 0xdcdcdc,
      metalness: 0.85,
      roughness: 0.25,
    });
    this.dinerUtensilMesh = new THREE.InstancedMesh(utensilGeo, utensilMat, N);

    [
      this.torsoMesh,
      this.headMesh,
      this.leftLegMesh,
      this.rightLegMesh,
      this.seatedLeftLegMesh,
      this.seatedRightLegMesh,
      this.leftArmMesh,
      this.rightArmMesh,
      this.hairMesh,
      this.hairFullMesh,
      this.capMesh,
      this.sunhatMesh,
      this.backpackMesh,
      this.shadowMesh,
      this.lanternMesh,
      this.balloonMesh,
      this.balloonStringMesh,
      this.agimatBagMesh,
      this.phoneMesh,
      this.trayMesh,
      this.ticketPropMesh,
      this.dinerUtensilMesh,
    ].forEach((m) => {
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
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
    this.lanternColorR = glowGoldMat.color.r;
    this.lanternColorG = glowGoldMat.color.g;
    this.lanternColorB = glowGoldMat.color.b;
    this.lanternOpacity = glowGoldMat.opacity;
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
      prevX: partial.x ?? 0,
      prevZ: partial.z ?? 0,
      gaitDist: (i * 0.73) % 6.28,
      moveBlend: partial.role === 'stroller' || partial.role === 'routine' ? 0.6 : 0,
      curLegSwing: 0,
      curLeftArmX: -0.06,
      curLeftArmZ: 0.08,
      curRightArmX: -0.06,
      curRightArmZ: -0.08,
      curTorsoPitch: 0,
      curTorsoYaw: 0,
      curTorsoRoll: 0,
      curHopY: 0,
      curSeatLegL: 0,
      curSeatLegR: 0,
      isWalking: false,
      showPhone: false,
      slideSign: i % 2 === 0 ? 1 : -1,
    };

    this.agents.push(agent);
    this.assignColors(i, this._color);

    if (agent.prop === 'lantern') {
      this.lanternOwnerCount++;
    }

    return i;
  }

  private seedAgents() {
    // 1. Free Strollers (48 guests on obstacle-safe promenades with bounded lateral offsets)
    for (let i = 0; i < this.strollerCount; i++) {
      const pathIdx = i % WALK_PATHS.length;
      const path = WALK_PATHS[pathIdx];
      const t = (i * 0.149 + Math.random() * 0.12) % 1;
      const dir = i % 2 === 0 ? 1 : -1;
      const speed = (0.02 + Math.random() * 0.014) * dir;
      const ox = (Math.random() - 0.5) * 0.56;
      const oz = (Math.random() - 0.5) * 0.56;
      path.fn(t, this._pos);
      const lookAheadT = path.closed
        ? ((t + dir * 0.012 + 1) % 1)
        : THREE.MathUtils.clamp(t + dir * 0.012, 0.005, 0.995);
      path.fn(lookAheadT, this._nextPos);
      const initYaw = Math.atan2(this._nextPos.x - this._pos.x, this._nextPos.z - this._pos.z);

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
        yaw: initYaw,
        targetYaw: initYaw,
        moveSpeed: 1.55 + (i % 4) * 0.14,
        prop,
      });
    }

    // 2. Building & Infrastructure Routine Guests (30 guests across Takilya/Turnstiles, Agimat/Exit, Feast Hall, Info Hub, 3 WCs & Meet Sari Selfies)
    const routineAssignments = [
      0, 0, 0, 0, 1, 1, 1, 1, // 8 Takilya Ticket-Paying -> Brass Turnstile entrants
      2, 2, 2, 3, 3, 3,       // 6 Tindahan ng Agimat -> South Exit shoppers
      4, 4, 5, 5,             // 4 Dap-ay Feast Hall order & food-tray runners
      6, 6, 6, 6,             // 4 Klinika & Info Hub visitors
      7, 7, 8, 9,             // 4 Restroom visitors across all 3 WC units
      10, 11, 10, 11,         // 4 Sari Mascot Selfie visitors (2 per side, staggered halfway apart)
    ];
    routineAssignments.forEach((rIdx, k) => {
      const def = BUILDING_ROUTINES[rIdx];
      // Stagger the two guests on each mascot selfie loop to opposite sides so they take turns cleanly
      const startWp =
        rIdx === 10
          ? k === 26
            ? 2
            : 6
          : rIdx === 11
            ? k === 27
              ? 1
              : 5
            : k % def.points.length;
      const pt = def.points[startWp];
      const nextWp = (startWp + 1) % def.points.length;
      const npt = def.points[nextWp];
      const jitterX = (Math.random() - 0.5) * 0.22;
      const jitterZ = (Math.random() - 0.5) * 0.22;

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

    // 3. Ride & Ticket Queue Guests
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

    // 5. Dap-ay Feast Hall Seated Diners (16 adult/teen guests synced 1:1 with getDapAyStools())
    const stoolCoords = getDapAyStools();
    for (let i = 0; i < stoolCoords.length; i++) {
      const sc = stoolCoords[i];
      const seatYaw = Math.atan2(sc.tableX - sc.x, sc.tableZ - sc.z);

      this.pushBaseAgent({
        role: 'diner',
        state: 'dine',
        x: sc.x,
        z: sc.z,
        seatX: sc.x,
        seatZ: sc.z,
        seatYaw,
        yaw: seatYaw,
        scale: 0.96 + (i % 4) * 0.02,
        hasBackpack: false,
        prop: 'none',
      });
    }

    [
      this.torsoMesh,
      this.headMesh,
      this.leftLegMesh,
      this.rightLegMesh,
      this.seatedLeftLegMesh,
      this.seatedRightLegMesh,
      this.leftArmMesh,
      this.rightArmMesh,
      this.hairMesh,
      this.hairFullMesh,
      this.capMesh,
      this.sunhatMesh,
      this.backpackMesh,
      this.balloonMesh,
    ].forEach((m) => {
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
    if (this.lanternOwnerCount > 0 && this.seedLanternSpriteMat.map) {
      this.lanternGlowBatch = new InstancedGlowBatch(
        this.seedLanternSpriteMat.map,
        this.lanternOwnerCount,
        true
      );
      this.group.add(this.lanternGlowBatch.mesh);
    }
  }

  private assignColors(i: number, col: THREE.Color) {
    col.setHex(SHIRT_COLORS[i % SHIRT_COLORS.length]);
    this.torsoMesh.setColorAt(i, col);
    this.leftArmMesh.setColorAt(i, col);
    this.rightArmMesh.setColorAt(i, col);

    col.setHex(PANTS_COLORS[(i * 3) % PANTS_COLORS.length]);
    this.leftLegMesh.setColorAt(i, col);
    this.rightLegMesh.setColorAt(i, col);
    this.seatedLeftLegMesh.setColorAt(i, col);
    this.seatedRightLegMesh.setColorAt(i, col);

    col.setHex(SKIN_COLORS[(i * 5) % SKIN_COLORS.length]);
    this.headMesh.setColorAt(i, col);

    col.setHex(HAIR_COLORS[(i * 7) % HAIR_COLORS.length]);
    this.hairMesh.setColorAt(i, col);
    this.hairFullMesh.setColorAt(i, col);

    col.setHex(CAP_COLORS[(i * 3 + 1) % CAP_COLORS.length]);
    this.capMesh.setColorAt(i, col);

    col.setHex(SUNHAT_COLORS[i % SUNHAT_COLORS.length]);
    this.sunhatMesh.setColorAt(i, col);

    col.setHex(BAG_COLORS[(i * 2 + 1) % BAG_COLORS.length]);
    this.backpackMesh.setColorAt(i, col);

    col.setHex(BALLOON_COLORS[i % BALLOON_COLORS.length]);
    this.balloonMesh.setColorAt(i, col);
  }

  private crowdVisible = true;
  private ecoDtAccum = 0;

  public setEcoMode(eco: boolean) {
    this.eco = eco;
    this.ecoDtAccum = 0;
    if (this.lanternGlowBatch) {
      this.lanternGlowBatch.mesh.visible = !eco && this.crowdVisible;
    }
  }

  public setCrowdVisible(visible: boolean) {
    this.crowdVisible = visible;
    const meshes = [
      this.torsoMesh,
      this.headMesh,
      this.leftLegMesh,
      this.rightLegMesh,
      this.seatedLeftLegMesh,
      this.seatedRightLegMesh,
      this.leftArmMesh,
      this.rightArmMesh,
      this.hairMesh,
      this.hairFullMesh,
      this.capMesh,
      this.sunhatMesh,
      this.backpackMesh,
      this.shadowMesh,
      this.lanternMesh,
      this.balloonMesh,
      this.balloonStringMesh,
      this.agimatBagMesh,
      this.phoneMesh,
      this.trayMesh,
      this.ticketPropMesh,
    ];
    for (let m = 0; m < meshes.length; m++) {
      if (meshes[m]) meshes[m].visible = visible;
    }
    if (!visible) {
      for (let f = 0; f < this.flashSprites.length; f++) {
        this.flashSprites[f].visible = false;
      }
    }
    if (this.lanternGlowBatch) {
      this.lanternGlowBatch.mesh.visible = visible && !this.eco;
    }
  }

  private isAgentVisible(i: number, g: GuestAgent): boolean {
    if (!this.crowdVisible) return false;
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
        g.prevX = tailPos[0];
        g.prevZ = tailPos[1];
        g.stepFromX = tailPos[0];
        g.stepFromZ = tailPos[1];
        g.stepToX = tailPos[0];
        g.stepToZ = tailPos[1];
        g.stepProgress = 1;
        g.state = 'queueWait';
        const lookYaw = Math.atan2(def.lookX - g.x, def.lookZ - g.z);
        g.yaw = lookYaw;
        g.targetYaw = lookYaw;
        g.moveBlend = 0;
        g.curLegSwing = 0;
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
    if (!this.crowdVisible) return;

    // In Eco / Performance mode, accumulate dt and update 21 instanced guest meshes at 30Hz
    // (halves crowd CPU kinematics and GPU matrix buffer uploads while staying smooth)
    let stepDt = dt;
    if (this.eco) {
      this.ecoDtAccum += dt;
      if ((this.updateTick & 1) === 1 && this.ecoDtAccum < 0.05) {
        this.updateTick++;
        return;
      }
      stepDt = this.ecoDtAccum;
      this.ecoDtAccum = 0;
    }

    const safeDt = stepDt > 0.0005 ? Math.min(stepDt, 0.08) : 0.016;

    // Advance ride & Takilya ticket window queues
    for (let qIdx = 0; qIdx < RIDE_QUEUES.length; qIdx++) {
      const q = RIDE_QUEUES[qIdx];
      if (q.syncToTower) {
        if (towerBoarding && !this.prevTowerBoarding) {
          this.advanceRideQueue(qIdx);
        }
      } else {
        this.queueTimers[qIdx] += safeDt;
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

    this.updateTick++;
    const seatedParity = this.updateTick & 1;

    /* =========================================================================
     * PHASE 1: SMOOTH VELOCITY-CAPPED MOVEMENT & STATE MACHINES (NO TELEPORTING)
     * ========================================================================= */
    for (let i = 0; i < this.totalCount; i++) {
      const g = this.agents[i];
      if (!this.isAgentVisible(i, g)) continue;

      g.isWalking = false;
      g.showPhone = false;

      if (g.role === 'diner' || g.role === 'bench') {
        g.x = g.seatX;
        g.z = g.seatZ;
        g.yaw = g.seatYaw;
      } else if (g.role === 'queuer') {
        const qDef = RIDE_QUEUES[g.queueIdx];
        if (g.state === 'queueStep') {
          g.stepProgress = Math.min(1, g.stepProgress + safeDt * 1.15);
          const smooth = g.stepProgress * g.stepProgress * (3 - 2 * g.stepProgress);
          g.x = THREE.MathUtils.lerp(g.stepFromX, g.stepToX, smooth);
          g.z = THREE.MathUtils.lerp(g.stepFromZ, g.stepToZ, smooth);
          const sdx = g.stepToX - g.stepFromX;
          const sdz = g.stepToZ - g.stepFromZ;
          if (sdx * sdx + sdz * sdz > 1e-6) {
            g.targetYaw = Math.atan2(sdx, sdz);
          }
          g.isWalking = true;

          if (g.stepProgress >= 1) {
            g.state = 'queueWait';
            g.targetYaw = Math.atan2(qDef.lookX - g.x, qDef.lookZ - g.z);
          }
        }
      } else if (g.role === 'routine') {
        const def = BUILDING_ROUTINES[g.routineIdx];
        const wp = def.points[g.wpIdx];
        if (g.state === 'routineWalk') {
          const dx = wp.x - g.x;
          const dz = wp.z - g.z;
          const dist = Math.hypot(dx, dz);
          const step = g.moveSpeed * safeDt;
          if (dist <= step + 0.14) {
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
            const preX = g.x;
            const preZ = g.z;
            g.x += nx * step;
            g.z += nz * step;
            if (collisionWorld && collisionWorld.resolveAgent2D(g, AGENT_COLLISION_RADIUS)) {
              // Smooth tangential slide around obstacle corner so walker glides past instead of sticking
              const slideStep = step * 0.55;
              g.x += -nz * g.slideSign * slideStep;
              g.z += nx * g.slideSign * slideStep;
              collisionWorld.resolveAgent2D(g, AGENT_COLLISION_RADIUS);
            }
            const mdx = g.x - preX;
            const mdz = g.z - preZ;
            if (mdx * mdx + mdz * mdz > 1e-6) {
              g.targetYaw = Math.atan2(mdx, mdz);
            } else {
              g.targetYaw = Math.atan2(nx, nz);
            }
            g.isWalking = true;
          }
        } else {
          const prevTimer = g.stateTimer;
          g.stateTimer -= safeDt;
          if (g.routineAction === 'selfie') {
            g.showPhone = true;
            // Fire two joyful selfie camera flashes during the pose (first snap & second candid snap)
            const snap1 = prevTimer > 3.2 && g.stateTimer <= 3.2;
            const snap2 = prevTimer > 1.35 && g.stateTimer <= 1.35;
            const flashFired = snap1 || snap2;
            if (flashFired) {
              g.flashAge = 0;
            }
            ticketCb?.onMascotSelfie?.(g.x, g.z, flashFired);
          }
          if (g.stateTimer <= 0) {
            g.state = 'routineWalk';
            g.routineAction = null;
            this.advanceRoutineWaypoint(g, def);
          }
        }
      } else {
        // Free Stroller State Machine — smooth curve-following steering (NEVER hard-overwrites g.x/g.z!)
        if (g.state === 'walk') {
          const path = WALK_PATHS[g.pathIdx];
          path.fn(g.t, this._pos);
          let tx = this._pos.x + g.ox;
          let tz = this._pos.z + g.oz;
          const distToTarget = Math.hypot(tx - g.x, tz - g.z);

          // Advance curve parameter smoothly only when keeping up with the target (prevents rubber-banding)
          const advanceScale = distToTarget < 1.35 ? 1.0 : Math.max(0.15, 1.35 / distToTarget);
          g.t += g.speed * safeDt * advanceScale;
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
          tx = this._pos.x + g.ox;
          tz = this._pos.z + g.oz;

          const dx = tx - g.x;
          const dz = tz - g.z;
          const dist = Math.hypot(dx, dz);
          const maxStep = g.moveSpeed * safeDt;
          const preX = g.x;
          const preZ = g.z;

          if (dist > 1e-4) {
            const moveDist = Math.min(dist, maxStep);
            const nx = dx / dist;
            const nz = dz / dist;
            g.x += nx * moveDist;
            g.z += nz * moveDist;

            if (collisionWorld && collisionWorld.resolveAgent2D(g, AGENT_COLLISION_RADIUS)) {
              const slideStep = maxStep * 0.5;
              g.x += -nz * g.slideSign * slideStep;
              g.z += nx * g.slideSign * slideStep;
              collisionWorld.resolveAgent2D(g, AGENT_COLLISION_RADIUS);
            }
          }

          const mdx = g.x - preX;
          const mdz = g.z - preZ;
          if (mdx * mdx + mdz * mdz > 1e-6) {
            g.targetYaw = Math.atan2(mdx, mdz);
          } else {
            const lookAheadT = path.closed
              ? ((g.t + Math.sign(g.speed) * 0.012 + 1) % 1)
              : THREE.MathUtils.clamp(g.t + Math.sign(g.speed) * 0.012, 0.005, 0.995);
            path.fn(lookAheadT, this._nextPos);
            const ldx = this._nextPos.x - this._pos.x;
            const ldz = this._nextPos.z - this._pos.z;
            if (ldx * ldx + ldz * ldz > 1e-6) {
              g.targetYaw = Math.atan2(ldx, ldz);
            }
          }

          g.isWalking = true;
          g.cooldown -= safeDt;
          if (g.cooldown <= 0) {
            this.tryTriggerStrollerInteraction(i, g);
          }
        } else if (g.state === 'photo') {
          g.stateTimer -= safeDt;
          g.showPhone = true;
          if (g.flashAge < 0 && g.stateTimer < 1.55) {
            g.flashAge = 0;
          }
          if (g.stateTimer <= 0) {
            g.state = 'walk';
            g.cooldown = 7.0 + Math.random() * 9.0;
          }
        } else if (g.state === 'chat') {
          g.stateTimer -= safeDt;
          if (g.stateTimer <= 0) {
            g.state = 'walk';
            g.partnerIdx = -1;
            g.cooldown = 8.0 + Math.random() * 10.0;
          }
        } else if (g.state === 'cheer') {
          g.stateTimer -= safeDt;
          if (g.stateTimer <= 0) {
            g.state = 'walk';
            g.cooldown = 7.5 + Math.random() * 9.5;
          }
        }
      }

      if (g.flashAge >= 0) {
        g.flashAge += safeDt;
        if (g.flashAge > 0.28) g.flashAge = -1;
      }
    }

    /* =========================================================================
     * PHASE 2: EVERY-FRAME SMOOTH SYMMETRIC SEPARATION + SOLID COLLISION PASS
     * ========================================================================= */
    const movingLimit = this.strollerCount + this.routineCount;
    const minMovingDist = 0.72;
    const minMovingDistSq = minMovingDist * minMovingDist;
    const minStaticDist = 0.78;
    const minStaticDistSq = minStaticDist * minStaticDist;
    const maxMovingPush = 2.0 * safeDt;
    const maxStaticPush = 2.5 * safeDt;

    for (let i = 0; i < movingLimit; i++) {
      const g = this.agents[i];
      if (!this.isAgentVisible(i, g)) continue;

      // 2A. Moving vs. Moving (symmetric, speed-capped, every frame -> zero 30Hz vibration!)
      for (let j = i + 1; j < movingLimit; j++) {
        const other = this.agents[j];
        const dx = g.x - other.x;
        if (dx > minMovingDist || dx < -minMovingDist) continue;
        const dz = g.z - other.z;
        if (dz > minMovingDist || dz < -minMovingDist) continue;
        if (!this.isAgentVisible(j, other)) continue;
        const dSq = dx * dx + dz * dz;
        if (dSq < minMovingDistSq) {
          const d = Math.sqrt(dSq);
          if (d > 1e-4) {
            const push = Math.min((minMovingDist - d) * 0.42, maxMovingPush);
            const nx = dx / d;
            const nz = dz / d;
            g.x += nx * push;
            g.z += nz * push;
            other.x -= nx * push;
            other.z -= nz * push;
          } else {
            const ang = (i * 1.73 + j * 0.91) % (Math.PI * 2);
            const eps = maxMovingPush * 0.5;
            g.x += Math.cos(ang) * eps;
            g.z += Math.sin(ang) * eps;
            other.x -= Math.cos(ang) * eps;
            other.z -= Math.sin(ang) * eps;
          }
        }
      }

      // 2B. Moving vs. Stationary (queuers, bench sitters, seated diners) — push ONLY moving walker
      for (let j = movingLimit; j < this.totalCount; j++) {
        const other = this.agents[j];
        const dx = g.x - other.x;
        if (dx > minStaticDist || dx < -minStaticDist) continue;
        const dz = g.z - other.z;
        if (dz > minStaticDist || dz < -minStaticDist) continue;
        if (!this.isAgentVisible(j, other)) continue;
        const dSq = dx * dx + dz * dz;
        if (dSq < minStaticDistSq) {
          const d = Math.sqrt(dSq);
          if (d > 1e-4) {
            const push = Math.min((minStaticDist - d) * 0.65, maxStaticPush);
            g.x += (dx / d) * push;
            g.z += (dz / d) * push;
          } else {
            const ang = (i * 1.37 + j * 0.73) % (Math.PI * 2);
            g.x += Math.cos(ang) * maxStaticPush;
            g.z += Math.sin(ang) * maxStaticPush;
          }
        }
      }
    }

    // 2C. Authoritative Final Solid-Body Collision Enforcement (so separation can NEVER shove into chairs/walls)
    if (collisionWorld) {
      for (let i = 0; i < movingLimit; i++) {
        const g = this.agents[i];
        if (!this.isAgentVisible(i, g)) continue;
        collisionWorld.resolveAgent2D(g, AGENT_COLLISION_RADIUS);
      }
    }

    /* =========================================================================
     * PHASE 3: POST-COLLISION GAIT, SMOOTH DAMPED POSES & MATRIX UPLOAD
     * ========================================================================= */
    let activeFlashIdx = 0;
    let lanternIdx = 0;

    for (let i = 0; i < this.totalCount; i++) {
      const g = this.agents[i];
      const visible = this.isAgentVisible(i, g);

      if (!visible) {
        this.hideInstance(i);
        if (g.prop === 'lantern' && lanternIdx < this.lanternOwnerCount) {
          this.lanternGlowBatch?.setGlow(lanternIdx, 0, -50, 0, 0, 0, 0, 0, 0);
          lanternIdx++;
        }
        continue;
      }

      const isSeated = g.role === 'diner' || g.role === 'bench';
      // Stagger stationary seated diner/bench-sitter subtle sway updates at 30Hz (skip half per frame after first frame)
      if (isSeated && this.updateTick > 2 && (i & 1) !== seatedParity) {
        if (g.prop === 'lantern' && lanternIdx < this.lanternOwnerCount) {
          lanternIdx++;
        }
        continue;
      }

      const poseDt = isSeated ? safeDt * 2.0 : safeDt;
      const breath = Math.sin(t * 1.95 + g.phase);
      const sway = Math.sin(t * 0.72 + g.phase);

      let targetLegSwing = 0;
      let targetLeftArmX = -0.05 + breath * 0.025;
      let targetLeftArmZ = 0.075;
      let targetRightArmX = -0.05 - breath * 0.025;
      let targetRightArmZ = -0.075;
      let targetTorsoPitch = 0.015 + breath * 0.014;
      let targetTorsoYaw = sway * 0.025;
      let targetTorsoRoll = sway * 0.016;
      let targetHeadPitch = 0;
      let targetHeadYaw = 0;
      let targetHopY = 0;
      let targetSeatLegL = 0;
      let targetSeatLegR = 0;

      if (g.role === 'diner') {
        // Expressive natural dining cycle: scoop from plate -> lift bite to mouth -> chew & chat with tablemates
        const eatWindow = evaluateStaffDutyPulse(t, g.phase * 1.3, 6.4, 0.62);
        const scoopPhase = (Math.sin(t * 2.1 + g.phase * 1.5) + 1) * 0.5; // 0 = plate, 1 = mouth
        const liftToMouth = Math.pow(scoopPhase, 1.35) * eatWindow;
        const chewNod = Math.sin(t * 5.2 + g.phase) * 0.035 * (1 - liftToMouth) * eatWindow;

        // Right arm hovers cleanly above the 0.76m tabletop & dinner plate (-1.34) and lifts spoon smoothly to mouth (-1.88)
        targetRightArmX = -1.34 - liftToMouth * 0.54;
        targetRightArmZ = -0.08 + liftToMouth * 0.2;
        // Left arm rests naturally above the tabletop rim while chatting (zero tabletop clipping!)
        targetLeftArmX = -1.3 - (1 - eatWindow) * 0.08 + Math.sin(t * 1.5 + g.phase) * 0.045;
        targetLeftArmZ = 0.14;

        targetTorsoPitch = 0.075 + eatWindow * 0.035 - liftToMouth * 0.025 + breath * 0.01;
        targetTorsoYaw = (1 - eatWindow) * Math.sin(t * 0.65 + g.phase) * 0.16 + eatWindow * Math.sin(t * 0.45 + g.phase) * 0.05;
        targetTorsoRoll = sway * 0.02;

        targetHeadYaw = (1 - eatWindow) * Math.sin(t * 0.85 + g.phase) * 0.34 + eatWindow * Math.sin(t * 0.5 + g.phase) * 0.1;
        targetHeadPitch = 0.14 * (1 - liftToMouth) + 0.03 * liftToMouth + chewNod;

        targetSeatLegL = Math.sin(t * 0.65 + g.phase) * 0.05;
        targetSeatLegR = Math.cos(t * 0.55 + g.phase) * 0.05;
      } else if (g.role === 'bench') {
        const chatWindow = evaluateStaffDutyPulse(t, g.phase * 1.7, 9.2, 0.36);
        targetTorsoPitch = -0.065 + breath * 0.015;
        targetTorsoYaw = Math.sin(t * 0.48 + g.phase) * 0.1 + chatWindow * 0.14 * (i % 2 === 0 ? 1 : -1);
        targetTorsoRoll = sway * 0.025;

        targetLeftArmX = -0.38 + Math.sin(t * 0.95 + g.phase) * 0.05 - chatWindow * 0.16;
        targetRightArmX = -0.38 + Math.cos(t * 0.9 + g.phase) * 0.05 - chatWindow * (0.18 + Math.sin(t * 3.1 + g.phase) * 0.1);
        targetLeftArmZ = 0.14;
        targetRightArmZ = -0.14;

        targetHeadYaw = (1 - chatWindow) * Math.sin(t * 0.62 + g.phase) * 0.34 + chatWindow * (i % 2 === 0 ? 0.36 : -0.36);
        targetHeadPitch = Math.sin(t * 0.9 + g.phase) * 0.06;

        targetSeatLegL = 0.05 + Math.sin(t * 0.5 + g.phase) * 0.08;
        targetSeatLegR = -0.04 + Math.cos(t * 0.45 + g.phase) * 0.08;
      } else if (g.role === 'queuer') {
        const qDef = RIDE_QUEUES[g.queueIdx];
        if (g.state !== 'queueStep') {
          const rideYaw = Math.atan2(qDef.lookX - g.x, qDef.lookZ - g.z);
          const isTicketWindowFront =
            (qDef.id === 'ticketWest' || qDef.id === 'ticketEast') && g.queueSlot === 0;
          if (isTicketWindowFront) {
            g.targetYaw = rideYaw;
            const payActive = evaluateStaffDutyPulse(t, g.phase, 5.0, 0.56);
            const payWave = Math.sin(t * 3.1 + g.phase);
            targetRightArmX = -0.24 - payActive * (0.82 - payWave * 0.14);
            targetRightArmZ = -0.1;
            targetLeftArmX = -0.34 - payActive * 0.14;
            targetHeadPitch = -0.05;
            targetHeadYaw = Math.sin(t * 1.2 + g.phase) * 0.12;
          } else {
            const chatCycle = evaluateStaffDutyPulse(t, g.phase * 1.4, 11.0, 0.3);
            if (chatCycle > 0.35 && g.queueSlot < qDef.slots.length - 1) {
              g.targetYaw = rideYaw + (g.queueSlot % 2 === 0 ? 0.72 : -0.72);
              targetRightArmX = -0.45 + Math.sin(t * 3.4 + g.phase) * 0.14;
              targetHeadPitch = Math.sin(t * 2.6 + g.phase) * 0.07;
              targetTorsoYaw = (g.queueSlot % 2 === 0 ? 0.12 : -0.12) * chatCycle;
            } else {
              g.targetYaw = rideYaw;
              const lookUp =
                qDef.id === 'tower'
                  ? -0.32
                  : qDef.id === 'bakunawa'
                    ? -0.2
                    : qDef.id === 'diwata'
                      ? -0.1
                      : -0.05;
              targetHeadPitch = lookUp + Math.sin(t * 0.75 + g.phase) * 0.07;
              targetHeadYaw = Math.sin(t * 0.55 + g.phase) * 0.2;
              const checkWatch = evaluateStaffDutyPulse(t, g.phase * 2.1, 13.5, 0.2);
              targetLeftArmX = -0.08 - checkWatch * 0.84 + Math.sin(t * 1.2 + g.phase) * 0.04;
              targetLeftArmZ = 0.09 - checkWatch * 0.28;
              targetRightArmX = -0.08 + Math.cos(t * 1.1 + g.phase) * 0.04;
            }
          }
          targetTorsoPitch = 0.015 + breath * 0.018;
          targetTorsoRoll = sway * 0.025;
        }
        g.yaw = lerpAngle(g.yaw, g.targetYaw, Math.min(1, safeDt * 6.0));
      } else if (g.role === 'routine') {
        if (g.state === 'routineAct') {
          if (g.routineAction === 'ticket' || g.routineAction === 'turnstile') {
            targetRightArmX = -1.16;
            targetRightArmZ = -0.1;
            targetHeadPitch = 0.14;
            targetTorsoPitch = 0.06;
          } else if (g.routineAction === 'pay') {
            const gest = Math.sin(t * 3.4 + g.phase);
            targetRightArmX = -1.08 + gest * 0.14;
            targetRightArmZ = -0.12;
            targetLeftArmX = -0.46;
            targetHeadPitch = -0.05;
            targetHeadYaw = gest * 0.1;
            targetTorsoPitch = 0.05;
          } else if (g.routineAction === 'browse') {
            targetHeadYaw = Math.sin(t * 1.15 + g.phase) * 0.32;
            targetHeadPitch = -0.04 + Math.sin(t * 1.7 + g.phase) * 0.07;
            targetRightArmX = -0.72 + Math.sin(t * 2.1 + g.phase) * 0.12;
            targetLeftArmX = -0.3;
          } else if (g.routineAction === 'order') {
            targetRightArmX = -0.88 + Math.sin(t * 3.1 + g.phase) * 0.16;
            targetLeftArmX = -0.4;
            targetHeadPitch = -0.08;
          } else if (g.routineAction === 'info') {
            const gest = Math.sin(t * 2.9 + g.phase);
            targetRightArmX = -0.72 + gest * 0.18;
            targetLeftArmX = -0.55 - gest * 0.12;
            targetHeadPitch = Math.sin(t * 2.2 + g.phase) * 0.08;
          } else if (g.routineAction === 'deliver') {
            targetRightArmX = -0.86;
            targetLeftArmX = -0.86;
            targetTorsoPitch = 0.12;
          } else if (g.routineAction === 'wc') {
            targetHeadPitch = 0.05;
          } else if (g.routineAction === 'selfie') {
            // Authentic outstretched-arm selfie pose beside Sari!
            // Right arm extends forward & slightly upward holding the smartphone camera angled back toward guest & Sari
            const leanSign = g.routineIdx === 10 ? 1 : -1; // Lean gently toward Sari's side
            targetRightArmX = -1.82 + Math.sin(t * 2.2 + g.phase) * 0.035;
            targetRightArmZ = 0.14;
            // Free left arm strikes a cheerful selfie pose (high wave or upbeat side pose)
            if ((i & 1) === 0) {
              targetLeftArmX = -2.08;
              targetLeftArmZ = 0.28 + Math.sin(t * 7.6 + g.phase) * 0.18;
            } else {
              targetLeftArmX = -1.52 + Math.sin(t * 3.4 + g.phase) * 0.08;
              targetLeftArmZ = 0.36;
            }
            targetHeadPitch = -0.1 + Math.sin(t * 1.9 + g.phase) * 0.03;
            targetHeadYaw = leanSign * 0.07 + Math.sin(t * 1.4 + g.phase) * 0.05;
            targetTorsoPitch = -0.04;
            targetTorsoRoll = -leanSign * 0.065;
            targetTorsoYaw = leanSign * 0.08;
            if (g.flashAge >= 0) {
              targetHopY = Math.sin((1 - g.flashAge / 0.28) * Math.PI) * 0.045;
            }
          }
        }
        g.yaw = lerpAngle(g.yaw, g.targetYaw, Math.min(1, safeDt * 6.5));
      } else {
        // Free Stroller Poses
        if (g.state === 'walk') {
          targetHeadYaw = Math.sin(t * 0.72 + g.phase) * 0.15;
        } else if (g.state === 'photo') {
          targetLeftArmX = -1.42;
          targetLeftArmZ = -0.24;
          targetRightArmX = -1.42;
          targetRightArmZ = 0.24;
          targetHeadPitch = -0.16;
          targetTorsoPitch = -0.04;
        } else if (g.state === 'chat') {
          const waving = g.stateTimer > 2.55;
          if (waving) {
            targetRightArmX = -2.25;
            targetRightArmZ = -0.28 + Math.sin(t * 9.5 + g.phase) * 0.24;
            targetLeftArmX = -0.18;
          } else {
            const gest = Math.sin(t * 3.8 + g.phase);
            targetRightArmX = -0.56 + gest * 0.2;
            targetRightArmZ = -0.16;
            targetLeftArmX = -0.44 - gest * 0.15;
            targetLeftArmZ = 0.16;
          }
          targetHeadPitch = Math.sin(t * 3.1 + g.phase) * 0.09;
          targetHeadYaw = Math.sin(t * 1.5 + g.phase) * 0.12;
          targetTorsoYaw = Math.sin(t * 1.4 + g.phase) * 0.07;
        } else if (g.state === 'cheer') {
          const pump = Math.sin(t * 7.8 + g.phase);
          targetRightArmX = -2.35 + pump * 0.22;
          targetRightArmZ = -0.24;
          targetLeftArmX = -2.18 - pump * 0.2;
          targetLeftArmZ = 0.24;
          targetHeadPitch = -0.42;
          targetTorsoPitch = -0.08;
          targetHopY = Math.abs(Math.sin(t * 5.2 + g.phase)) * 0.075;
        }
        g.yaw = lerpAngle(g.yaw, g.targetYaw, Math.min(1, safeDt * 6.5));
      }

      // Compute post-collision true ground displacement -> Zero Foot-Sliding Gait!
      if (!isSeated) {
        const dispX = g.x - g.prevX;
        const dispZ = g.z - g.prevZ;
        g.prevX = g.x;
        g.prevZ = g.z;

        // Guard against any large single-frame displacement jump
        const dispLen = Math.hypot(dispX, dispZ);
        const maxGaitDisp = g.moveSpeed * safeDt * 1.45;
        let gaitDx = g.isWalking ? dispX : 0;
        let gaitDz = g.isWalking ? dispZ : 0;
        if (g.isWalking && dispLen > maxGaitDisp && dispLen > 1e-5) {
          const clampScale = maxGaitDisp / dispLen;
          gaitDx *= clampScale;
          gaitDz *= clampScale;
        }

        stepDistanceSyncedGait(
          this._gaitScratch,
          g.gaitDist,
          g.moveBlend,
          gaitDx,
          gaitDz,
          safeDt,
          g.role === 'routine' ? g.moveSpeed : 1.55
        );
        g.gaitDist = this._gaitScratch.gaitDist;
        g.moveBlend = this._gaitScratch.moveBlend;

        if (g.isWalking || g.moveBlend > 0.02) {
          const stridePhase = g.gaitDist * 3.25 + g.phase;
          const sinS = Math.sin(stridePhase);
          const mb = g.moveBlend;
          targetLegSwing = sinS * 0.48 * mb;
          targetHopY = Math.max(targetHopY, Math.abs(sinS) * 0.032 * mb);
          if (g.isWalking) {
            targetTorsoPitch = 0.045 * mb + breath * 0.012;
            targetTorsoYaw = -sinS * 0.08 * mb;
            targetTorsoRoll = sinS * 0.024 * mb;
            targetLeftArmX = -targetLegSwing * 0.68 - 0.04 * (1 - mb);
            targetRightArmX = targetLegSwing * 0.68 - 0.04 * (1 - mb);
          }
        }
      }

      // Prop-specific arm pose overrides (applied BEFORE damping so picking up/putting down props blends smoothly!)
      if (g.prop === 'tray') {
        targetLeftArmX = -1.04;
        targetLeftArmZ = -0.14;
        targetRightArmX = -1.04;
        targetRightArmZ = 0.14;
      } else if (
        g.state !== 'photo' &&
        g.state !== 'cheer' &&
        g.routineAction !== 'ticket' &&
        g.routineAction !== 'pay' &&
        g.routineAction !== 'turnstile'
      ) {
        if (g.prop === 'lantern') {
          targetRightArmX = -0.84 + Math.sin(t * 2.4 + g.phase) * 0.06;
          targetRightArmZ = -0.14;
        } else if (g.prop === 'balloon') {
          targetRightArmX = -0.58 + Math.sin(t * 2.0 + g.phase) * 0.07;
          targetRightArmZ = -0.16;
        } else if (g.prop === 'ticket') {
          targetRightArmX = -0.74 + Math.sin(t * 2.3 + g.phase) * 0.07;
          targetRightArmZ = -0.12;
        } else if (g.prop === 'agimatBag' && !isSeated) {
          targetLeftArmX = -targetLegSwing * 0.22 - 0.06;
          targetLeftArmZ = 0.14;
        }
      }

      // Smoothly damp every joint channel -> Zero Snappy Pose Pops!
      const limbLambda = 11.0;
      const torsoLambda = 9.0;
      g.curLegSwing = dampValue(g.curLegSwing, targetLegSwing, 13.0, poseDt);
      g.curLeftArmX = dampValue(g.curLeftArmX, targetLeftArmX, limbLambda, poseDt);
      g.curLeftArmZ = dampValue(g.curLeftArmZ, targetLeftArmZ, limbLambda, poseDt);
      g.curRightArmX = dampValue(g.curRightArmX, targetRightArmX, limbLambda, poseDt);
      g.curRightArmZ = dampValue(g.curRightArmZ, targetRightArmZ, limbLambda, poseDt);
      g.curTorsoPitch = dampValue(g.curTorsoPitch, targetTorsoPitch, torsoLambda, poseDt);
      g.curTorsoYaw = dampValue(g.curTorsoYaw, targetTorsoYaw, torsoLambda, poseDt);
      g.curTorsoRoll = dampValue(g.curTorsoRoll, targetTorsoRoll, torsoLambda, poseDt);
      g.curHopY = dampValue(g.curHopY, targetHopY, 14.0, poseDt);
      g.curSeatLegL = dampValue(g.curSeatLegL, targetSeatLegL, 6.0, poseDt);
      g.curSeatLegR = dampValue(g.curSeatLegR, targetSeatLegR, 6.0, poseDt);
      g.headPitch = dampValue(g.headPitch, targetHeadPitch, 7.5, poseDt);
      g.headYaw = dampValue(g.headYaw, targetHeadYaw, 7.5, poseDt);

      // Compute Root Transform & Grounded Contact Shadow
      // Seated courtyard diners rest directly on the 0.025m flagstone patio (zero floating!)
      const groundOffset = g.role === 'diner' ? FEAST_HALL_SPEC.courtyardPad.floorY : 0.12;
      this._euler.set(0, g.yaw, 0, 'YXZ');
      this._quat.setFromEuler(this._euler);
      this._scale.setScalar(g.scale);
      this._pos.set(g.x, groundOffset + g.curHopY, g.z);
      this._rootM.compose(this._pos, this._quat, this._scale);

      if (!isSeated) {
        this._pos.set(g.x, groundOffset, g.z);
        this._handM.compose(this._pos, this._quat, this._scale);
        this.shadowMesh.setMatrixAt(i, this._handM);
      } else {
        this.shadowMesh.setMatrixAt(i, this._zeroM);
      }

      // Authentic sculpted human proportions (diner hips sit flush on 0.45m wooden chair seat, shoes on flagstone)
      const hipY = g.role === 'diner' ? 0.435 : isSeated ? 0.47 : 0.82;
      const shoulderLocalY = 0.465;
      const headLocalY = 0.715;

      // 1. Sculpted Anatomical Torso (Parent transform for arms, head, and backpack!)
      this.composeLocal(0, hipY, 0, g.curTorsoPitch, g.curTorsoYaw, g.curTorsoRoll, 1, 1, 1);
      this._torsoM.multiplyMatrices(this._rootM, this._localM);
      this.torsoMesh.setMatrixAt(i, this._torsoM);

      // 2. Sculpted Anatomical Legs + Sneakers (Bent-knee seated legs for diners/bench sitters!)
      if (isSeated) {
        this.leftLegMesh.setMatrixAt(i, this._zeroM);
        this.rightLegMesh.setMatrixAt(i, this._zeroM);
        const seatedLegY = g.role === 'diner' ? hipY + 0.005 : hipY + 0.02;

        this.composeLocal(0.098, seatedLegY, 0.04, g.curSeatLegL, 0.07, 0, 1.0, 1.0, 1.0);
        this._partM.multiplyMatrices(this._rootM, this._localM);
        this.seatedLeftLegMesh.setMatrixAt(i, this._partM);

        this.composeLocal(-0.098, seatedLegY, 0.04, g.curSeatLegR, -0.07, 0, 1.0, 1.0, 1.0);
        this._partM.multiplyMatrices(this._rootM, this._localM);
        this.seatedRightLegMesh.setMatrixAt(i, this._partM);
      } else {
        this.seatedLeftLegMesh.setMatrixAt(i, this._zeroM);
        this.seatedRightLegMesh.setMatrixAt(i, this._zeroM);

        this.composeLocal(0.102, hipY, 0, g.curLegSwing, 0, 0, 1, 1, 1);
        this._partM.multiplyMatrices(this._rootM, this._localM);
        this.leftLegMesh.setMatrixAt(i, this._partM);

        this.composeLocal(-0.102, hipY, 0, -g.curLegSwing, 0, 0, 1, 1, 1);
        this._partM.multiplyMatrices(this._rootM, this._localM);
        this.rightLegMesh.setMatrixAt(i, this._partM);
      }

      // 3. Sculpted Anatomical Arms (parented cleanly to _torsoM) + Agimat Bag
      this.composeLocal(0.196, shoulderLocalY, 0, g.curLeftArmX, 0, g.curLeftArmZ, 1, 1, 1);
      this._partM.multiplyMatrices(this._torsoM, this._localM);
      this.leftArmMesh.setMatrixAt(i, this._partM);

      if (g.prop === 'agimatBag') {
        this.composeLocal(0, -0.54, 0.08, -g.curLeftArmX * 0.5, 0, 0, 1, 1, 1);
        this._handM.multiplyMatrices(this._partM, this._localM);
        this.agimatBagMesh.setMatrixAt(i, this._handM);
      } else {
        this.agimatBagMesh.setMatrixAt(i, this._zeroM);
      }

      this.composeLocal(-0.196, shoulderLocalY, 0, g.curRightArmX, 0, g.curRightArmZ, 1, 1, 1);
      this._partM.multiplyMatrices(this._torsoM, this._localM);
      this.rightArmMesh.setMatrixAt(i, this._partM);

      // 4. Handheld Props (Lantern, Balloon, Food Tray, Camera Phone)
      if (g.prop === 'lantern') {
        this._worldHand.set(0, -0.54, 0.1).applyMatrix4(this._partM);
        const lSway = Math.sin(t * 2.8 + g.phase) * 0.12;
        this._euler.set(lSway, g.yaw, lSway * 0.6, 'YXZ');
        this._quat.setFromEuler(this._euler);
        this._scale.setScalar(g.scale);
        this._handM.compose(
          this._pos.set(this._worldHand.x, this._worldHand.y - 0.12 * g.scale, this._worldHand.z),
          this._quat,
          this._scale
        );
        this.lanternMesh.setMatrixAt(i, this._handM);

        if (lanternIdx < this.lanternOwnerCount && this.lanternGlowBatch) {
          if (!this.eco && this.crowdVisible) {
            this.lanternGlowBatch.setGlow(
              lanternIdx,
              this._worldHand.x,
              this._worldHand.y - 0.12 * g.scale,
              this._worldHand.z,
              1.4,
              this.lanternColorR,
              this.lanternColorG,
              this.lanternColorB,
              this.lanternOpacity
            );
          } else {
            this.lanternGlowBatch.setGlow(lanternIdx, 0, -50, 0, 0, 0, 0, 0, 0);
          }
          lanternIdx++;
        }
      } else {
        this.lanternMesh.setMatrixAt(i, this._zeroM);
      }

      if (g.prop === 'balloon') {
        this._worldHand.set(0, -0.53, 0.08).applyMatrix4(this._partM);
        const bx = Math.sin(t * 2.0 + g.phase) * 0.09;
        const bz = Math.cos(t * 1.6 + g.phase) * 0.09;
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
        this.composeLocal(0, shoulderLocalY - 0.18, 0.38, -g.curTorsoPitch * 0.6, 0, 0, 1, 1, 1);
        this._handM.multiplyMatrices(this._torsoM, this._localM);
        this.trayMesh.setMatrixAt(i, this._handM);
      } else {
        this.trayMesh.setMatrixAt(i, this._zeroM);
      }

      if (g.prop === 'ticket') {
        this.composeLocal(0, -0.53, 0.12, 0.25, 0, 0, 1, 1, 1);
        this._handM.multiplyMatrices(this._partM, this._localM);
        this.ticketPropMesh.setMatrixAt(i, this._handM);
      } else {
        this.ticketPropMesh.setMatrixAt(i, this._zeroM);
      }

      if (g.role === 'diner') {
        this.composeLocal(0.02, -0.52, 0.08, 0.45, -0.35, 0, 1, 1, 1);
        this._handM.multiplyMatrices(this._partM, this._localM);
        this.dinerUtensilMesh.setMatrixAt(i, this._handM);
      } else {
        this.dinerUtensilMesh.setMatrixAt(i, this._zeroM);
      }

      if (g.showPhone) {
        const isSelfie = g.state === 'routineAct' && g.routineAction === 'selfie';
        if (isSelfie) {
          // Parent smartphone directly to outstretched right hand (_partM = rightArmMesh transform),
          // tilted upright facing back toward the guest & Sari for a true selfie camera angle!
          this.composeLocal(0, -0.53, 0.05, 1.45, 0.18, 0, 1.15, 1.15, 1.15);
          this._handM.multiplyMatrices(this._partM, this._localM);
        } else {
          this.composeLocal(0, shoulderLocalY + 0.08, 0.38, -0.12, 0, 0, 1, 1, 1);
          this._handM.multiplyMatrices(this._torsoM, this._localM);
        }
        this.phoneMesh.setMatrixAt(i, this._handM);

        if (g.flashAge >= 0 && activeFlashIdx < this.flashSprites.length) {
          this._worldHand.set(0, 0.02, isSelfie ? -0.07 : 0.09).applyMatrix4(this._handM);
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

      // 5. Sculpted Head, Neck & Layered Hair / Headgear (parented cleanly to _torsoM)
      this.composeLocal(0, headLocalY, 0.005, g.headPitch, g.headYaw, 0, 1, 1, 1);
      this._partM.multiplyMatrices(this._torsoM, this._localM);
      this.headMesh.setMatrixAt(i, this._partM);

      if (g.headgear === 'hair') {
        if ((i & 1) === 0) {
          this.hairMesh.setMatrixAt(i, this._partM);
          this.hairFullMesh.setMatrixAt(i, this._zeroM);
        } else {
          this.hairFullMesh.setMatrixAt(i, this._partM);
          this.hairMesh.setMatrixAt(i, this._zeroM);
        }
        this.capMesh.setMatrixAt(i, this._zeroM);
        this.sunhatMesh.setMatrixAt(i, this._zeroM);
      } else if (g.headgear === 'cap') {
        this.capMesh.setMatrixAt(i, this._partM);
        this.hairMesh.setMatrixAt(i, this._partM);
        this.hairFullMesh.setMatrixAt(i, this._zeroM);
        this.sunhatMesh.setMatrixAt(i, this._zeroM);
      } else {
        this.sunhatMesh.setMatrixAt(i, this._partM);
        this.hairFullMesh.setMatrixAt(i, this._partM);
        this.hairMesh.setMatrixAt(i, this._zeroM);
        this.capMesh.setMatrixAt(i, this._zeroM);
      }

      // 6. Contoured Rounded Daypack (parented cleanly to _torsoM)
      if (g.hasBackpack && !isSeated) {
        this.composeLocal(0, 0.3, -0.17, 0, 0, 0, 0.84, 0.84, 0.84);
        this._partM.multiplyMatrices(this._torsoM, this._localM);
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
    this.seatedLeftLegMesh.instanceMatrix.needsUpdate = true;
    this.seatedRightLegMesh.instanceMatrix.needsUpdate = true;
    this.leftArmMesh.instanceMatrix.needsUpdate = true;
    this.rightArmMesh.instanceMatrix.needsUpdate = true;
    this.hairMesh.instanceMatrix.needsUpdate = true;
    this.hairFullMesh.instanceMatrix.needsUpdate = true;
    this.capMesh.instanceMatrix.needsUpdate = true;
    this.sunhatMesh.instanceMatrix.needsUpdate = true;
    this.backpackMesh.instanceMatrix.needsUpdate = true;
    this.shadowMesh.instanceMatrix.needsUpdate = true;
    this.lanternMesh.instanceMatrix.needsUpdate = true;
    this.balloonMesh.instanceMatrix.needsUpdate = true;
    this.balloonStringMesh.instanceMatrix.needsUpdate = true;
    this.agimatBagMesh.instanceMatrix.needsUpdate = true;
    this.phoneMesh.instanceMatrix.needsUpdate = true;
    this.trayMesh.instanceMatrix.needsUpdate = true;
    this.ticketPropMesh.instanceMatrix.needsUpdate = true;
    this.dinerUtensilMesh.instanceMatrix.needsUpdate = true;
    if (this.lanternGlowBatch && !this.eco && this.crowdVisible) {
      this.lanternGlowBatch.commit();
    }
  }

  private advanceRoutineWaypoint(g: GuestAgent, def: RoutineDef) {
    const next = g.wpIdx + 1;
    if (next >= def.points.length) {
      if (def.loopBackJump) {
        const start = def.points[0];
        const second = def.points[1 % def.points.length];
        g.x = start.x;
        g.z = start.z;
        g.prevX = start.x;
        g.prevZ = start.z;
        g.wpIdx = 1 % def.points.length;
        g.prop = start.grantProp ?? def.initialProp;
        const startYaw = Math.atan2(second.x - start.x, second.z - start.z);
        g.yaw = startYaw;
        g.targetYaw = startYaw;
        g.moveBlend = 0;
        g.curLegSwing = 0;
      } else {
        g.wpIdx = 0;
      }
    } else {
      g.wpIdx = next;
    }
  }

  /** Read-only snapshot of crowd positions and roles for collision/smoothness testing. */
  public getAgentDiagnostics(): ReadonlyArray<{
    role: GuestAgent['role'];
    state: GuestState;
    x: number;
    z: number;
    moveBlend: number;
  }> {
    return this.agents;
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
    this.seatedLeftLegMesh.setMatrixAt(i, this._zeroM);
    this.seatedRightLegMesh.setMatrixAt(i, this._zeroM);
    this.leftArmMesh.setMatrixAt(i, this._zeroM);
    this.rightArmMesh.setMatrixAt(i, this._zeroM);
    this.hairMesh.setMatrixAt(i, this._zeroM);
    this.hairFullMesh.setMatrixAt(i, this._zeroM);
    this.capMesh.setMatrixAt(i, this._zeroM);
    this.sunhatMesh.setMatrixAt(i, this._zeroM);
    this.backpackMesh.setMatrixAt(i, this._zeroM);
    this.shadowMesh.setMatrixAt(i, this._zeroM);
    this.lanternMesh.setMatrixAt(i, this._zeroM);
    this.balloonMesh.setMatrixAt(i, this._zeroM);
    this.balloonStringMesh.setMatrixAt(i, this._zeroM);
    this.agimatBagMesh.setMatrixAt(i, this._zeroM);
    this.phoneMesh.setMatrixAt(i, this._zeroM);
    this.trayMesh.setMatrixAt(i, this._zeroM);
    this.ticketPropMesh.setMatrixAt(i, this._zeroM);
    this.dinerUtensilMesh.setMatrixAt(i, this._zeroM);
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
