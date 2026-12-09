import * as THREE from 'three';
import { RideId } from '../data/parkData';
import { mkTex } from './texturesAndShaders';
import { markDynamicSubtree } from './SceneOptimizer';

export type PlayerRideActivity = 'walking' | 'queued' | 'boarding' | 'riding';

export interface RideQueueSpec {
  rideId: RideId;
  /** Matching ParkCrowdSystem queue id */
  crowdQueueId: 'carousel' | 'bakunawa' | 'sarimanok' | 'tower' | 'diwata';
  name: string;
  shortName: string;
  /** Ordered queue slots: index 0 is front boarding gate, last index is the tail entry mat */
  slots: readonly [number, number][];
  /** Point past the boarding arch where the character walks during the boarding transition */
  boardPoint: readonly [number, number];
  /** Safe exit platform coordinate beside the station when disembarking */
  exitPoint: readonly [number, number];
  /** Facing yaw (rad) after stepping onto the exit platform */
  exitYaw: number;
  /** World point queued guests gaze toward while waiting */
  lookX: number;
  lookY: number;
  lookZ: number;
  /** Average seconds between queue wave advances */
  waveInterval: number;
  /** Typical ride trip duration in seconds for Walk Mode riding completion */
  tripDurationSec: number;
  /** Maximum seconds to wait at Slot 0 before next dispatch gate opens */
  frontDispatchMaxSec: number;
  /** Accent hex color for the station's glowing queue signpost */
  accentHex: string;
}

export const RIDE_QUEUE_LIST: readonly RideQueueSpec[] = [
  {
    rideId: 'carousel',
    crowdQueueId: 'carousel',
    name: 'Karwahe ng Kambal na Tandang',
    shortName: 'Grand Carousel',
    slots: [
      [33.15, 13.36],
      [32.12, 12.96],
      [31.09, 12.56],
      [30.06, 12.16],
    ],
    boardPoint: [34.4, 13.85],
    exitPoint: [32.4, 15.65],
    exitYaw: Math.atan2(1, 0.5),
    lookX: 41,
    lookY: 5.0,
    lookZ: 18,
    waveInterval: 2.8,
    tripDurationSec: 20.0,
    frontDispatchMaxSec: 4.2,
    accentHex: '#F2C96B',
  },
  {
    rideId: 'bakunawa',
    crowdQueueId: 'bakunawa',
    name: 'Tilaok Laban sa Bakunawa',
    shortName: 'Bakunawa Coaster',
    slots: [
      [-34.3, -3.16],
      [-33.2, -3.17],
      [-32.1, -3.17],
      [-31.0, -3.17],
    ],
    boardPoint: [-35.65, -3.15],
    exitPoint: [-32.9, -0.4],
    exitYaw: Math.atan2(-1, -0.35),
    lookX: -37.9,
    lookY: 7.5,
    lookZ: -3.15,
    waveInterval: 2.8,
    tripDurationSec: 24.0,
    frontDispatchMaxSec: 4.5,
    accentHex: '#F97316',
  },
  {
    rideId: 'sarimanok',
    crowdQueueId: 'sarimanok',
    name: 'Lipad ng Sarimanok',
    shortName: 'Sarimanok Glider',
    slots: [
      [-26.35, -24.72],
      [-25.51, -24.01],
      [-24.67, -23.3],
      [-23.83, -22.59],
    ],
    boardPoint: [-27.25, -25.58],
    exitPoint: [-24.6, -25.9],
    exitYaw: Math.atan2(-0.8, -0.7),
    lookX: -33.4,
    lookY: 2.2,
    lookZ: -31.2,
    waveInterval: 2.7,
    tripDurationSec: 23.0,
    frontDispatchMaxSec: 3.6,
    accentHex: '#38BDF8',
  },
  {
    rideId: 'gintongsusi',
    crowdQueueId: 'tower',
    name: 'Tore ng Gintong Susi',
    shortName: 'Golden Key Drop Tower',
    slots: [
      [19.45, -32.82],
      [18.87, -31.89],
      [18.29, -30.96],
      [17.71, -30.03],
    ],
    boardPoint: [20.15, -33.92],
    exitPoint: [21.8, -31.5],
    exitYaw: Math.atan2(0.4, -1),
    lookX: 23,
    lookY: 22.0,
    lookZ: -38.5,
    waveInterval: 2.9,
    tripDurationSec: 19.0,
    frontDispatchMaxSec: 4.5,
    accentHex: '#FACC15',
  },
  {
    rideId: 'diwata',
    crowdQueueId: 'diwata',
    name: 'Agos ng Diwata Rapids',
    shortName: 'Diwata River Rapids',
    slots: [
      [25.25, -15.22],
      [24.35, -14.59],
      [23.45, -13.96],
      [22.55, -13.33],
    ],
    boardPoint: [26.3, -15.95],
    exitPoint: [24.75, -13.1],
    exitYaw: Math.atan2(1, -0.3),
    lookX: 29.7,
    lookY: 3.4,
    lookZ: -17.0,
    waveInterval: 2.6,
    tripDurationSec: 22.0,
    frontDispatchMaxSec: 3.5,
    accentHex: '#2DD4BF',
  },
] as const;

export const RIDE_QUEUE_SPECS: Record<RideId, RideQueueSpec> = {
  carousel: RIDE_QUEUE_LIST[0],
  bakunawa: RIDE_QUEUE_LIST[1],
  sarimanok: RIDE_QUEUE_LIST[2],
  gintongsusi: RIDE_QUEUE_LIST[3],
  diwata: RIDE_QUEUE_LIST[4],
};

export interface RideCycleInfo {
  isBoardingNow: boolean;
  /** True only when the ride vehicle has physically decelerated to 0 km/h at its loading station */
  isStoppedAtStation?: boolean;
  phaseLabel: string;
  speedKmh: number;
  altitudeM: number;
  gForce: number;
}

export interface WalkRideHudState {
  activity: PlayerRideActivity;
  rideId: RideId;
  rideName: string;
  shortName: string;
  /** 1-based position in line while queued (1 = next to board) */
  positionInLine: number;
  /** Total guests currently in line including the player */
  totalInLine: number;
  /** Live ride phase label (e.g. STOPPED · BOARDING, BRAKING TO STATION, FREE-FALL DROP!) */
  ridePhase: string;
  /** Estimated wait seconds remaining while queued */
  estWaitSec: number;
  /** 0..1 progress through walk-to-vehicle -> climb-in -> buckle-in animation */
  boardingProgress: number;
  /** Human-readable current boarding animation stage */
  boardingStageLabel: string;
  /** 0..1 trip completion progress while riding */
  tripProgress: number;
  /** Live vehicle speed in km/h while riding */
  speedKmh: number;
  /** Live altitude in meters while riding */
  altitudeM: number;
  /** Live vertical G-force while riding */
  gForce: number;
}

export interface QueueStepUpdateResult {
  activity: PlayerRideActivity;
  rideId: RideId | null;
  /** Target world coordinate for the player avatar while queued or boarding */
  targetX: number;
  targetZ: number;
  targetYaw: number;
  /** 0..1 animation progress during the physical line-to-ride boarding sequence */
  boardingProgress: number;
  /** True on the exact tick a queue wave advanced (so NPC crowd advances in lockstep) */
  advancedWaveRide: RideId | null;
  /** True on the exact tick the player finished buckling in and begins riding */
  justBoarded: boolean;
  /** True on the exact tick the player completed the ride and disembarked */
  justCompletedRide: boolean;
  hud: WalkRideHudState | null;
}

const BOARDING_ANIM_DURATION_SEC = 3.05;

function resolveBoardingStageLabel(progress: number): string {
  if (progress < 0.48) return 'Walking to Ride';
  if (progress < 0.84) return 'Climbing Into Seat';
  return 'Seated · Buckling In';
}

/**
 * Pure, deterministic state machine governing Walk Mode ride queues, stop-synced
 * line-to-ride boarding animations, full on-ride trips, and clean station disembarkation.
 */
export class RideQueueStateMachine {
  private activity: PlayerRideActivity = 'walking';
  private activeRide: RideId | null = null;
  private playerSlot = 0;
  private waveTimer = 0;
  private frontWaitTimer = 0;
  private stoppedHoldTimer = 0;
  private boardTimer = 0;
  private tripTimer = 0;
  private hasLeftStation = false;

  public getActivity(): PlayerRideActivity {
    return this.activity;
  }

  public getActiveRide(): RideId | null {
    return this.activeRide;
  }

  public getPlayerSlot(): number {
    return this.playerSlot;
  }

  /**
   * Player joins the tail of a ride's physical queue.
   * Returns the tail slot position so the avatar can walk smoothly into line.
   */
  public joinQueue(rideId: RideId, initialAheadCount?: number): { x: number; z: number; yaw: number } {
    const spec = RIDE_QUEUE_SPECS[rideId];
    const maxSlot = spec.slots.length - 1;
    const startSlot =
      initialAheadCount !== undefined
        ? Math.max(0, Math.min(maxSlot, initialAheadCount))
        : Math.min(maxSlot, 3);

    this.activity = 'queued';
    this.activeRide = rideId;
    this.playerSlot = startSlot;
    this.waveTimer = 0;
    this.frontWaitTimer = 0;
    this.stoppedHoldTimer = 0;
    this.boardTimer = 0;
    this.tripTimer = 0;
    this.hasLeftStation = false;

    const [tx, tz] = spec.slots[startSlot];
    const yaw = Math.atan2(-(spec.lookX - tx), -(spec.lookZ - tz));
    return { x: tx, z: tz, yaw };
  }

  /**
   * Leaves the current queue or exits the current ride early onto the safe exit platform.
   */
  public leaveOrDisembark(): { x: number; z: number; yaw: number } | null {
    if (this.activity === 'walking' || !this.activeRide) return null;
    const spec = RIDE_QUEUE_SPECS[this.activeRide];
    const wasRidingOrBoarding = this.activity === 'riding' || this.activity === 'boarding';

    // If still in line, step slightly aside from current slot; if boarding/riding, step onto the Exit Platform
    let outX: number;
    let outZ: number;
    let outYaw: number;
    if (wasRidingOrBoarding) {
      outX = spec.exitPoint[0];
      outZ = spec.exitPoint[1];
      outYaw = spec.exitYaw;
    } else {
      const tail = spec.slots[spec.slots.length - 1];
      const front = spec.slots[0];
      const dx = tail[0] - front[0];
      const dz = tail[1] - front[1];
      const len = Math.hypot(dx, dz) || 1;
      // Step 1.15m back behind the tail mat onto open plaza cobble
      outX = tail[0] + (dx / len) * 1.15;
      outZ = tail[1] + (dz / len) * 1.15;
      outYaw = Math.atan2(-dx, -dz);
    }

    this.activity = 'walking';
    this.activeRide = null;
    this.playerSlot = 0;
    this.waveTimer = 0;
    this.frontWaitTimer = 0;
    this.stoppedHoldTimer = 0;
    this.boardTimer = 0;
    this.tripTimer = 0;
    this.hasLeftStation = false;

    return { x: outX, z: outZ, yaw: outYaw };
  }

  /**
   * Advances queue progression, stop-synced boarding walk-in/climb-in, and full ride trip completion.
   */
  public step(dt: number, cycle: RideCycleInfo | null): QueueStepUpdateResult {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    if (this.activity === 'walking' || !this.activeRide) {
      return {
        activity: 'walking',
        rideId: null,
        targetX: 0,
        targetZ: 0,
        targetYaw: 0,
        boardingProgress: 0,
        advancedWaveRide: null,
        justBoarded: false,
        justCompletedRide: false,
        hud: null,
      };
    }

    const spec = RIDE_QUEUE_SPECS[this.activeRide];
    const isStopped = cycle ? (cycle.isStoppedAtStation ?? cycle.isBoardingNow) : true;
    const phaseLabel = cycle?.phaseLabel ?? 'OPERATING';
    let advancedWaveRide: RideId | null = null;
    let justBoarded = false;
    let justCompletedRide = false;

    if (this.activity === 'queued') {
      if (this.playerSlot > 0) {
        this.waveTimer += safeDt;
        // Advance briskly whenever the ride is stopped at station loading guests, and steadily between waves
        const effectiveInterval = isStopped ? spec.waveInterval * 0.45 : spec.waveInterval * 1.05;
        if (this.waveTimer >= effectiveInterval) {
          this.waveTimer = 0;
          this.playerSlot = Math.max(0, this.playerSlot - 1);
          advancedWaveRide = this.activeRide;
        }
      } else {
        // Player is #1 in line at the boarding gate — wait until the ride physically stops at 0 km/h!
        this.frontWaitTimer += safeDt;
        if (isStopped) {
          this.stoppedHoldTimer += safeDt;
        } else {
          this.stoppedHoldTimer = 0;
        }
        // Once stopped, open the boarding gate after a crisp 0.35s beat (fallback only if no physics cycle provided)
        const readyToBoard =
          (isStopped && this.stoppedHoldTimer >= 0.35) ||
          (cycle === null && this.frontWaitTimer >= spec.frontDispatchMaxSec);
        if (readyToBoard) {
          this.activity = 'boarding';
          this.boardTimer = 0;
          advancedWaveRide = this.activeRide;
        }
      }

      const [tx, tz] = spec.slots[Math.min(this.playerSlot, spec.slots.length - 1)];
      const yaw = Math.atan2(-(spec.lookX - tx), -(spec.lookZ - tz));
      const estWaitSec =
        this.playerSlot > 0
          ? Math.max(1, Math.ceil((this.playerSlot - 1) * spec.waveInterval + (spec.waveInterval - this.waveTimer) + 2.0))
          : isStopped
            ? 0
            : Math.max(1, Math.ceil(Math.max(1, spec.frontDispatchMaxSec - this.frontWaitTimer * 0.45)));

      const displayPhase =
        this.activity === 'boarding'
          ? 'STOPPED · BOARDING'
          : this.playerSlot === 0 && !isStopped
            ? phaseLabel === 'OPERATING'
              ? 'WAITING FOR RIDE TO STOP'
              : phaseLabel
            : phaseLabel;

      return {
        activity: this.activity,
        rideId: this.activeRide,
        targetX: this.activity === 'boarding' ? spec.boardPoint[0] : tx,
        targetZ: this.activity === 'boarding' ? spec.boardPoint[1] : tz,
        targetYaw: yaw,
        boardingProgress: 0,
        advancedWaveRide,
        justBoarded: false,
        justCompletedRide: false,
        hud: {
          activity: this.activity,
          rideId: this.activeRide,
          rideName: spec.name,
          shortName: spec.shortName,
          positionInLine: this.playerSlot + 1,
          totalInLine: spec.slots.length,
          ridePhase: displayPhase,
          estWaitSec: this.activity === 'boarding' ? 0 : estWaitSec,
          boardingProgress: 0,
          boardingStageLabel: this.activity === 'boarding' ? resolveBoardingStageLabel(0) : '',
          tripProgress: 0,
          speedKmh: cycle?.speedKmh ?? 0,
          altitudeM: cycle?.altitudeM ?? 0,
          gForce: cycle?.gForce ?? 1,
        },
      };
    }

    if (this.activity === 'boarding') {
      this.boardTimer += safeDt;
      const boardingProgress = Math.min(1, this.boardTimer / BOARDING_ANIM_DURATION_SEC);
      const [bx, bz] = spec.boardPoint;
      const yaw = Math.atan2(-(spec.lookX - bx), -(spec.lookZ - bz));
      if (this.boardTimer >= BOARDING_ANIM_DURATION_SEC) {
        this.activity = 'riding';
        this.tripTimer = 0;
        this.hasLeftStation = false;
        justBoarded = true;
      }

      return {
        activity: this.activity,
        rideId: this.activeRide,
        targetX: bx,
        targetZ: bz,
        targetYaw: yaw,
        boardingProgress,
        advancedWaveRide: null,
        justBoarded,
        justCompletedRide: false,
        hud: {
          activity: this.activity,
          rideId: this.activeRide,
          rideName: spec.name,
          shortName: spec.shortName,
          positionInLine: 1,
          totalInLine: spec.slots.length,
          ridePhase: justBoarded ? 'DEPARTING STATION' : 'STOPPED · 0 KM/H',
          estWaitSec: 0,
          boardingProgress,
          boardingStageLabel: resolveBoardingStageLabel(boardingProgress),
          tripProgress: 0,
          speedKmh: cycle?.speedKmh ?? 0,
          altitudeM: cycle?.altitudeM ?? 0,
          gForce: cycle?.gForce ?? 1,
        },
      };
    }

    // activity === 'riding'
    this.tripTimer += safeDt;
    if (!isStopped && this.tripTimer > 2.4) {
      this.hasLeftStation = true;
    }

    const tripProgress = Math.min(1, this.tripTimer / spec.tripDurationSec);
    // Complete trip cleanly once the ride has departed, completed its run, and physically stopped back at the station!
    const returnedAndStopped =
      this.hasLeftStation && isStopped && this.tripTimer >= spec.tripDurationSec * 0.55;
    const safetyMaxDuration = spec.tripDurationSec * 1.65;
    if (returnedAndStopped || this.tripTimer >= safetyMaxDuration) {
      const exitX = spec.exitPoint[0];
      const exitZ = spec.exitPoint[1];
      const exitYaw = spec.exitYaw;
      const finishedRide = this.activeRide;
      this.activity = 'walking';
      this.activeRide = null;
      this.playerSlot = 0;
      this.tripTimer = 0;
      this.hasLeftStation = false;
      justCompletedRide = true;

      return {
        activity: 'walking',
        rideId: finishedRide,
        targetX: exitX,
        targetZ: exitZ,
        targetYaw: exitYaw,
        boardingProgress: 0,
        advancedWaveRide: null,
        justBoarded: false,
        justCompletedRide,
        hud: null,
      };
    }

    return {
      activity: 'riding',
      rideId: this.activeRide,
      targetX: spec.boardPoint[0],
      targetZ: spec.boardPoint[1],
      targetYaw: spec.exitYaw,
      boardingProgress: 1,
      advancedWaveRide: null,
      justBoarded: false,
      justCompletedRide: false,
      hud: {
        activity: 'riding',
        rideId: this.activeRide,
        rideName: spec.name,
        shortName: spec.shortName,
        positionInLine: 0,
        totalInLine: spec.slots.length,
        ridePhase: phaseLabel,
        estWaitSec: 0,
        boardingProgress: 1,
        boardingStageLabel: '',
        tripProgress,
        speedKmh: cycle?.speedKmh ?? 0,
        altitudeM: cycle?.altitudeM ?? 0,
        gForce: cycle?.gForce ?? 1,
      },
    };
  }
}

/* ============================================================================
 *  3D PHYSICAL RIDE QUEUE STANCHIONS, ENTRY MATS & LIVE WAIT-STATUS BOARDS
 * ============================================================================ */

export interface RideQueueStationsRuntime {
  group: THREE.Group;
  update: (t: number, activeRide: RideId | null, boardingMap: Partial<Record<RideId, boolean>>) => void;
}

function createQueueSignTexture(shortName: string, accentHex: string): THREE.CanvasTexture {
  return mkTex(512, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#2B0913');
    grad.addColorStop(1, '#16050B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = accentHex;
    ctx.fillRect(24, 24, w - 48, 8);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#F2D28B';
    ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
    ctx.fillText('RIDE QUEUE  ·  LINE UP HERE', w / 2, 68);

    ctx.fillStyle = '#FAF3E3';
    ctx.font = 'bold 40px Georgia, serif';
    ctx.fillText(shortName.toUpperCase(), w / 2, 134);

    ctx.fillStyle = '#9FE8C8';
    ctx.font = 'bold 26px monospace';
    ctx.fillText('PRESS [E] TO JOIN LINE', w / 2, 200);
  });
}

function createQueueMatTexture(accentHex: string): THREE.CanvasTexture {
  return mkTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.fillStyle = 'rgba(32, 10, 18, 0.72)';
    ctx.fillRect(26, 26, w - 52, h - 52);

    // Forward chevron arrow pointing toward the ride station (-Z in plane local space)
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.moveTo(w / 2, 46);
    ctx.lineTo(w / 2 + 46, 98);
    ctx.lineTo(w / 2 + 20, 98);
    ctx.lineTo(w / 2, 74);
    ctx.lineTo(w / 2 - 20, 98);
    ctx.lineTo(w / 2 - 46, 98);
    ctx.closePath();
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FAF3E3';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText('LINE UP', w / 2, 148);
    ctx.fillStyle = '#F2D28B';
    ctx.font = 'bold 24px monospace';
    ctx.fillText('[E] RIDE', w / 2, 192);
  });
}

/**
 * Builds grounded Queue Entry Signposts with live boarding beacon LEDs and flush
 * glowing tail entry floor mats at all 5 Tandang Mythos ride stanchion corridors.
 */
export function buildRideQueueStations(maxAniso: number): RideQueueStationsRuntime {
  const root = new THREE.Group();
  root.name = 'RideQueueStations';

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9b35c,
    roughness: 0.28,
    metalness: 0.78,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x262129,
    roughness: 0.45,
    metalness: 0.65,
  });

  const animatedBeacons: {
    rideId: RideId;
    ledMat: THREE.MeshStandardMaterial;
    matMesh: THREE.Mesh;
    matMaterial: THREE.MeshBasicMaterial;
  }[] = [];

  for (const spec of RIDE_QUEUE_LIST) {
    const front = spec.slots[0];
    const tail = spec.slots[spec.slots.length - 1];
    // Direction from tail -> front (forward along the queue)
    const fdx = front[0] - tail[0];
    const fdz = front[1] - tail[1];
    const fLen = Math.hypot(fdx, fdz) || 1;
    const fx = fdx / fLen;
    const fz = fdz / fLen;
    // Right perpendicular vector
    const rx = -fz;
    const rz = fx;
    // Direction angle such that (-sin(a), -cos(a)) === (fx, fz) (pointing toward ride station)
    const forwardYaw = Math.atan2(-fx, -fz);

    // 1. Grounded Queue Entry Signpost at the tail slot shoulder (cleanly outside the stanchion rail!)
    const signX = tail[0] + rx * 1.15;
    const signZ = tail[1] + rz * 1.15;
    const signGrp = new THREE.Group();
    signGrp.position.set(signX, 0, signZ);
    signGrp.rotation.y = forwardYaw; // +Z face points along (-fx, -fz) toward guests approaching the queue tail

    const sBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.12, 8), ironMat);
    sBase.position.y = 0.06;
    signGrp.add(sBase);

    const sPole = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 1.55, 8), ironMat);
    sPole.position.y = 0.84;
    signGrp.add(sPole);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.5, 0.07), brassMat);
    frame.position.y = 1.66;
    signGrp.add(frame);

    const signTex = createQueueSignTexture(spec.shortName, spec.accentHex);
    signTex.anisotropy = Math.min(8, maxAniso);
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.42,
      roughness: 0.35,
    });
    for (const faceZ of [0.038, -0.038]) {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.42), signMat);
      face.position.set(0, 1.66, faceZ);
      if (faceZ < 0) face.rotation.y = Math.PI;
      signGrp.add(face);
    }

    // Top live status LED beacon bar (pulses emerald during boarding, warm gold when ready)
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xffd275,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });
    const ledBar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.065, 0.09), ledMat);
    ledBar.position.y = 1.94;
    markDynamicSubtree(ledBar);
    signGrp.add(ledBar);

    root.add(signGrp);

    // 3. Flush Ground Queue Entry Mat at the tail slot ("LINE UP · [E] RIDE")
    const matTex = createQueueMatTexture(spec.accentHex);
    matTex.anisotropy = Math.min(4, maxAniso);
    const matMaterial = new THREE.MeshBasicMaterial({
      map: matTex,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const matMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), matMaterial);
    matMesh.rotation.x = -Math.PI / 2;
    matMesh.rotation.z = forwardYaw;
    matMesh.position.set(tail[0], 0.032, tail[1]);
    markDynamicSubtree(matMesh);
    root.add(matMesh);

    animatedBeacons.push({ rideId: spec.rideId, ledMat, matMesh, matMaterial });
  }

  const colGold = new THREE.Color(0xffd275);
  const colGoldEm = new THREE.Color(0xf59e0b);
  const colEmer = new THREE.Color(0x6ee7b7);
  const colEmerEm = new THREE.Color(0x10b981);

  return {
    group: root,
    update(t, activeRide, boardingMap) {
      for (let i = 0; i < animatedBeacons.length; i++) {
        const b = animatedBeacons[i];
        const isBoarding = Boolean(boardingMap[b.rideId]);
        const isPlayerHere = activeRide === b.rideId;
        const pulse = 0.5 + 0.5 * Math.sin(t * (isBoarding ? 6.5 : 2.6) + i);

        if (isBoarding || isPlayerHere) {
          b.ledMat.color.copy(colEmer);
          b.ledMat.emissive.copy(colEmerEm);
          b.ledMat.emissiveIntensity = 1.3 + pulse * 1.1;
        } else {
          b.ledMat.color.copy(colGold);
          b.ledMat.emissive.copy(colGoldEm);
          b.ledMat.emissiveIntensity = 0.85 + pulse * 0.45;
        }
        b.matMaterial.opacity = isPlayerHere ? 0.96 : 0.72 + pulse * 0.16;
      }
    },
  };
}
