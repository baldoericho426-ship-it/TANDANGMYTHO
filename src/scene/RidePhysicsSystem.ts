import * as THREE from 'three';
import { RideId } from '../data/parkData';
import { CoasterFrames, sampleFrame } from './texturesAndShaders';
import { ParkCollisionWorld } from './CollisionSystem';
import {
  diwataChannelWidth,
  DIWATA_WATERFALLS,
  DiwataSplashEvent,
  getDiwataRapidsBoulders,
} from './DiwataRapidsBuilder';
import type { CarouselMountKind } from './CarouselMenagerieBuilder';
import type { RideCycleInfo } from './RideQueueSystem';

export interface RideSeatPose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  forward: THREE.Vector3;
  up: THREE.Vector3;
  thrill: number;
  brace: number;
  straddle: boolean;
  scale: number;
  camBackDist: number;
  camUpOffset: number;
}

export interface RidePhysicsRefs {
  bakunawa: { f: CoasterFrames; cars: THREE.Group[]; p: number; kmh: number };
  sarimanok: {
    curve: THREE.CatmullRomCurve3;
    sidingCurve?: THREE.CatmullRomCurve3;
    divergeU?: number;
    divergeEndU?: number;
    mergeStartU?: number;
    mergeU?: number;
    sidingStartU?: number;
    sidingEndU?: number;
    bayUs?: readonly [number, number, number, number];
    list: {
      mt: THREE.Group;
      sw: THREE.Group;
      lWing: THREE.Group;
      rWing: THREE.Group;
      tail: THREE.Group;
      off: number;
    }[];
    p: number;
  };
  tower: {
    gond: THREE.Group;
    innerCarriage?: THREE.Group;
    catchCar?: THREE.Group;
    cables?: THREE.Mesh[];
    sheaves?: THREE.Mesh[];
    beacons: THREE.Sprite[];
    sheaveY?: number;
    catchCarOffset?: number;
    h: number;
    v: number;
    lbl: string;
  };
  diwata: {
    curve: THREE.CatmullRomCurve3;
    list: { m: THREE.Group; off: number; ph: number }[];
    p: number;
  };
  carousel: {
    tt: THREE.Group;
    riders: {
      m: THREE.Group;
      by: number;
      ph: number;
      kind?: CarouselMountKind;
      saddleX?: number;
      saddleY?: number;
      saddleZ?: number;
      riderScale?: number;
    }[];
  };
  collisionWorld: ParkCollisionWorld;
}

export type BakunawaPhase =
  | 'BOARDING'
  | 'LIFT CHAIN'
  | 'FREE COAST'
  | 'AIRTIME!'
  | 'INVERTED!'
  | 'MAG BRAKES';

export type TowerPhase =
  | 'BOARDING'
  | 'ASCENDING'
  | 'SUMMIT HOLD!'
  | 'FREE-FALL DROP!'
  | 'MAGNETIC BRAKE';

export type CarouselPhase = 'BOARDING' | 'SPINNING UP' | 'CRUISING' | 'BRAKING';
export type SarimanokPhase = 'FLIGHT' | 'DIVERTING' | 'BOARDING' | 'DISPATCHING';
export type DiwataPhase = 'BOARDING' | 'DISPATCHING' | 'RAPIDS FLOW';

export interface RidePhysicsSnapshot {
  bakunawaKmh: number;
  bakunawaUpY: number;
  bakunawaG: number;
  bakunawaPhase: BakunawaPhase;
  bakunawaActionIntensity: number; // 0..1 live scream sync (0.05 lift/station -> 1.0 drops/loops/turns)
  towerLbl: TowerPhase;
  towerSpeedKmh: number;
  towerG: number;
  towerActionIntensity: number; // 0..1 live scream sync (0.0 load/ascend/hold -> 1.0 free-fall -> smooth brake fade)
  sarimanokBank: number;
  sarimanokSpeedKmh: number;
  sarimanokActionIntensity: number; // 0..1 live scream sync (0.05 climb/slow -> 1.0 drops/high-speed banks)
  sarimanokStopped: boolean;
  sarimanokLiftRunning: boolean;
  sarimanokEntrySwitch: boolean;
  sarimanokExitSwitch: boolean;
  sarimanokEntrySwitchPos: number;
  sarimanokEntryLockPos: number;
  sarimanokEntryMoving: boolean;
  sarimanokExitSwitchPos: number;
  sarimanokExitLockPos: number;
  sarimanokExitMoving: boolean;
  diwataTurbulence: number;
  diwataBump: number;
  diwataSplashes: readonly DiwataSplashEvent[];
  diwataSplashCount: number;
  carouselSpinNorm: number;
  carouselAngle: number;
  carouselCamPhase: number;
  carouselStopped: boolean;
}

type SarimanokZone = 'OVAL' | 'SIDING_IN' | 'BAY' | 'SIDING_OUT';

interface SarimanokState {
  u: number;
  onSiding: boolean;
  sidingU: number;
  bayIndex: number; // 0..3 when assigned to a siding boarding bay, -1 on main oval
  speed: number; // m/s
  roll: number;
  rollVel: number;
  pitch: number;
  pitchVel: number;
  lateralG: number;
  slopeY: number;
  wingPhase: number;
  wingFold: number; // 0 = open flight spread, 1 = perched/folded upward inside boarding siding
  zone: SarimanokZone;
  smoothQuat: THREE.Quaternion;
  hasQuat: boolean;
  dynColliderIdx: number;
}

interface DiwataRaftState {
  u: number;
  speed: number; // m/s
  speedBias: number;
  latOffset: number;
  latVel: number;
  yaw: number;
  yawVel: number;
  heave: number;
  heaveVel: number;
  pitch: number;
  pitchVel: number;
  roll: number;
  rollVel: number;
  bumpImpulse: number;
  turbulence: number;
  bankSplashCd: number;
  raftSplashCd: number;
  wakeSplashCd: number;
  boulderSplashCd: Float32Array;
  worldPos: THREE.Vector3;
  dynColliderIdx: number;
}

const GRAVITY = 9.81;
const MAX_SUB_DT = 1 / 120;
const MAX_SUBSTEPS = 4;

const WATERFALLS = DIWATA_WATERFALLS;

function wrap01(u: number): number {
  const r = u % 1;
  return r < 0 ? r + 1 : r;
}

function forwardArcDelta(fromU: number, toU: number): number {
  let d = toU - fromU;
  if (d < 0) d += 1;
  return d;
}

type SwitchInterlockState = 'LOCKED' | 'UNLOCKING' | 'SWINGING' | 'LOCKING' | 'VERIFYING';

/**
 * Authoritative fail-safe mechanical railway switch state machine:
 *   1. Strictly refuses to unlock or move while its track block is occupied by any vehicle.
 *   2. Smoothly retracts shot-bolt lock pins (0.34s) -> C2 quintic smootherstep hydraulic beam swing
 *      (1.65s, zero velocity & zero acceleration at endpoints) -> engages shot-bolts (0.34s)
 *      -> safety lock-proving dwell (0.28s) before clearing ATP signals to proceed.
 */
class TrackSwitchInterlock {
  public pos = 0; // 0 = Main Oval, 1 = Boarding Siding
  public lock = 1; // 0 = Unlocked, 1 = Shot-Bolts Locked Shut
  public target: 0 | 1 = 0;
  public state: SwitchInterlockState = 'LOCKED';
  private fromPos = 0;
  private phaseElapsed = 0;

  private readonly unlockDur = 0.34;
  private readonly swingDur = 1.65;
  private readonly lockDur = 0.34;
  private readonly verifyDur = 0.28;

  public get isMoving(): boolean {
    return this.state !== 'LOCKED';
  }

  public isLockedTo(side: 0 | 1): boolean {
    return this.state === 'LOCKED' && this.target === side && this.lock >= 0.99;
  }

  public step(dt: number, desired: 0 | 1, blockOccupied: boolean): void {
    if (this.state === 'LOCKED') {
      if (desired !== this.target && !blockOccupied) {
        this.target = desired;
        this.fromPos = this.pos;
        this.phaseElapsed = 0;
        this.state = 'UNLOCKING';
      }
      return;
    }

    if (this.state === 'UNLOCKING') {
      this.phaseElapsed += dt;
      const u = Math.min(1, this.phaseElapsed / this.unlockDur);
      // Smooth hydraulic retraction of locking bolts & deployment of fail-safe end-stop guard
      this.lock = 1 - u * u * (3 - 2 * u);
      if (u >= 1) {
        this.lock = 0;
        this.phaseElapsed = 0;
        this.state = 'SWINGING';
      }
      return;
    }

    if (this.state === 'SWINGING') {
      this.phaseElapsed += dt;
      const u = Math.min(1, this.phaseElapsed / this.swingDur);
      // C2 quintic smootherstep: zero velocity AND zero acceleration/jerk at start and cushioned stop!
      const s = u * u * u * (u * (u * 6 - 15) + 10);
      this.pos = this.fromPos + (this.target - this.fromPos) * s;
      if (u >= 1) {
        this.pos = this.target;
        this.phaseElapsed = 0;
        this.state = 'LOCKING';
      }
      return;
    }

    if (this.state === 'LOCKING') {
      this.phaseElapsed += dt;
      const u = Math.min(1, this.phaseElapsed / this.lockDur);
      this.lock = u * u * (3 - 2 * u);
      if (u >= 1) {
        this.lock = 1;
        this.phaseElapsed = 0;
        this.state = 'VERIFYING';
      }
      return;
    }

    // VERIFYING: fail-safe lock-proving dwell before releasing ATP stop signals
    this.phaseElapsed += dt;
    if (this.phaseElapsed >= this.verifyDur) {
      this.phaseElapsed = 0;
      this.state = 'LOCKED';
    }
  }
}

/**
 * RidePhysicsSystem
 * Unified sub-stepped real-time physics engine for all 5 Tandang Mythos rides:
 * - Bakunawa Coaster: arc-length gravity + drag + rigid coupler car separation + G-forces
 * - Lipad ng Sarimanok: 2nd-order damped pendulum + weather wind + pylon swing stops + block spacing
 * - Tore ng Gintong Susi: hydraulic lift + summit hold + Newtonian free-fall + eddy brakes + solid deck bumper
 * - Agos ng Diwata Rapids: current surges + buoyant wave springs + solid canyon wall bounce + elastic raft-to-raft collisions
 * - Grand Carousel: turntable rotational inertia + boarding cycles + floor-clamped eccentric cam galloping
 * - Expressive spring-damped Ride POV Camera Rig with dynamic FOV & live physics telemetry
 */
export class RidePhysicsSystem {
  private refs: RidePhysicsRefs;

  // --- Bakunawa Coaster State ---
  private bTrackLen = 180;
  private bCarSpacingU = 0.015;
  private bU = 0.195; // Start cresting broad panoramic first drop for immediate visual drama
  private bSpeed = 12.2; // m/s
  private bVertG = 1.0;
  private bLatG = 0.0;
  private bUpY = 1.0;
  private bSlopeY = 0.0;
  private bAlt = 14.0;
  private bPhase: BakunawaPhase = 'FREE COAST';
  private bActionIntensity = 0.05;
  private bStationTimer = 0;
  private bStationDone = false;
  private bCarColliderIds: number[] = [];

  // --- Sarimanok Glider & Railway Switch Siding State ---
  private sTrackLen = 90;
  private sSidingLen = 78;
  private sDivergeU = 0.72;
  private sDivergeEndU = 0.79;
  private sMergeStartU = 0.6;
  private sMergeU = 0.67;
  private sSidingStartU = 0.032;
  private sSidingEndU = 0.968;
  private sBayUs: readonly [number, number, number, number] = [0.58, 0.53, 0.48, 0.43];
  private sStates: SarimanokState[] = [];
  private sActionIntensity = 0.05;
  private sPhase: SarimanokPhase = 'FLIGHT';
  private sFlightTimer = 15.0; // Uninterrupted high-oval flight timer before switching onto the boarding siding
  private sStationTimer = 0;
  private sDispatchTimer = 0;
  private sNextBayToAssign = 0;
  private sEntrySw = new TrackSwitchInterlock();
  private sExitSw = new TrackSwitchInterlock();
  private walkSarimanokIdx = 0;

  // --- Drop Tower State ---
  private readonly tYL = 4.4;
  private readonly tYBrake = 12.6;
  private readonly tYH = 32.8;
  private tHeight = 14.5;
  private tVelY = 3.8;
  private tSpin = 0;
  private tSpinVel = 0.26;
  private tVertG = 1.0;
  private tPhase: TowerPhase = 'ASCENDING';
  private tPhaseTimer = 0;
  private tRebound = 0;
  private tReboundVel = 0;
  private tReleasePulse = 0;
  private tActionIntensity = 0.0;
  private tCatchY = 14.5 + 1.08;
  private tCatchVelY = 0;
  private tDropElapsed = 0;
  private tSheaveAngle = 0;
  private tColliderIdx = -1;

  // --- Diwata Rapids State ---
  private dTrackLen = 85;
  private dStates: DiwataRaftState[] = [];
  private dPhase: DiwataPhase = 'RAPIDS FLOW';
  private dStationU = 0.22;
  private dStationTimer = 0;
  private dStationDone = false;

  // --- Grand Carousel State ---
  private cAngle = 0;
  private cAngVel = 0.52;
  private cPhase: CarouselPhase = 'CRUISING';
  private cPhaseTimer = 11.5;
  private cCamPhase = 0;

  // --- Active Player Boarding Coordination (keeps rides 100% stopped while loading!) ---
  private boardingHoldRide: RideId | null = null;
  private waitingFrontRide: RideId | null = null;
  private walkCarouselMountIdx = 0;
  private walkTowerSeatIdx = 3;
  private walkDiwataSeatIdx = 0;

  // --- Expressive Spring-Damped POV Camera State ---
  private povLeanRoll = 0;
  private povLeanRollVel = 0;
  private povHeave = 0;
  private povHeaveVel = 0;
  private povPitch = 0;
  private povPitchVel = 0;
  private povFov = 66;
  private povShake = 0;
  private povTelThrottle = 0;
  private povQuat = new THREE.Quaternion();
  private povLastRide: RideId | null = null;
  private povLastTime = -1;

  // --- Zero-GC Scratch Math Objects ---
  private _p0 = new THREE.Vector3();
  private _p1 = new THREE.Vector3();
  private _t0 = new THREE.Vector3();
  private _t1 = new THREE.Vector3();
  private _u0 = new THREE.Vector3();
  private _u1 = new THREE.Vector3();
  private _r0 = new THREE.Vector3();
  private _r1 = new THREE.Vector3();
  private _curv = new THREE.Vector3();
  private _look = new THREE.Vector3();
  private _upRef = new THREE.Vector3(0, 1, 0);
  private _m4 = new THREE.Matrix4();
  private _q0 = new THREE.Quaternion();
  private _q1 = new THREE.Quaternion();

  // Zero-GC Diwata splash event ring buffer emitted each frame for DiwataRapidsBuilder particles
  private readonly _diwataSplashPool: DiwataSplashEvent[] = Array.from({ length: 24 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    intensity: 1,
    kind: 'boulder' as const,
  }));
  private _diwataSplashCount = 0;

  private _snapshot: RidePhysicsSnapshot = {
    bakunawaKmh: 60,
    bakunawaUpY: 1,
    bakunawaG: 1,
    bakunawaPhase: 'FREE COAST',
    bakunawaActionIntensity: 0.05,
    towerLbl: 'ASCENDING',
    towerSpeedKmh: 14,
    towerG: 1,
    towerActionIntensity: 0,
    sarimanokBank: 0,
    sarimanokSpeedKmh: 45,
    sarimanokActionIntensity: 0.05,
    sarimanokStopped: false,
    sarimanokLiftRunning: false,
    sarimanokEntrySwitch: false,
    sarimanokExitSwitch: false,
    sarimanokEntrySwitchPos: 0,
    sarimanokEntryLockPos: 1,
    sarimanokEntryMoving: false,
    sarimanokExitSwitchPos: 0,
    sarimanokExitLockPos: 1,
    sarimanokExitMoving: false,
    diwataTurbulence: 0,
    diwataBump: 0,
    diwataSplashes: [],
    diwataSplashCount: 0,
    carouselSpinNorm: 1,
    carouselAngle: 0,
    carouselCamPhase: 0,
    carouselStopped: false,
  };

  constructor(refs: RidePhysicsRefs) {
    this.refs = refs;

    // 1. Measure Bakunawa exact track arc length & allocate rigid car colliders
    const pts = refs.bakunawa.f.pts;
    let bLen = 0;
    for (let i = 0; i < refs.bakunawa.f.n; i++) {
      bLen += pts[i].distanceTo(pts[i + 1]);
    }
    this.bTrackLen = Math.max(60, bLen);
    // Rigid 2.28m coupler spacing guarantees coaster cars NEVER interpenetrate
    this.bCarSpacingU = 2.28 / this.bTrackLen;
    for (let c = 0; c < refs.bakunawa.cars.length; c++) {
      this.bCarColliderIds.push(refs.collisionWorld.allocDynamicSphere(1.12));
    }

    // 2. Measure Sarimanok main high oval & separate railway switch boarding siding
    this.sTrackLen = Math.max(50, refs.sarimanok.curve.getLength());
    this.sSidingLen = refs.sarimanok.sidingCurve
      ? Math.max(40, refs.sarimanok.sidingCurve.getLength())
      : 78;
    this.sDivergeU = refs.sarimanok.divergeU ?? 0.72;
    this.sDivergeEndU =
      refs.sarimanok.divergeEndU ?? wrap01(this.sDivergeU + 5.6 / this.sTrackLen);
    this.sMergeU = refs.sarimanok.mergeU ?? 0.36;
    this.sMergeStartU =
      refs.sarimanok.mergeStartU ?? wrap01(this.sMergeU - 5.6 / this.sTrackLen);
    this.sSidingStartU =
      refs.sarimanok.sidingStartU ?? Math.min(0.06, 5.6 / this.sSidingLen);
    this.sSidingEndU =
      refs.sarimanok.sidingEndU ?? Math.max(0.94, 1 - 5.6 / this.sSidingLen);
    this.sBayUs = refs.sarimanok.bayUs ?? [0.58, 0.53, 0.48, 0.43];
    refs.sarimanok.list.forEach((item, i) => {
      const startU = wrap01(0.12 + item.off);
      this.sStates.push({
        u: startU,
        onSiding: false,
        sidingU: 0,
        bayIndex: -1,
        speed: 11.8,
        roll: 0,
        rollVel: 0,
        pitch: 0,
        pitchVel: 0,
        lateralG: 0,
        slopeY: 0,
        wingPhase: i * 1.7,
        wingFold: 0,
        zone: 'OVAL',
        smoothQuat: new THREE.Quaternion(),
        hasQuat: false,
        dynColliderIdx: refs.collisionWorld.allocDynamicSphere(1.55),
      });
    });

    // 3. Allocate Drop Tower gondola solid cylinder collider
    this.tColliderIdx = refs.collisionWorld.allocDynamicCylinder(4.05, 1.35);

    this._snapshot.diwataSplashes = this._diwataSplashPool;
    const boulderCount = getDiwataRapidsBoulders().length;

    // 4. Measure Diwata rapids curve, locate NE loading dock u & initialize 4 independent rafts
    this.dTrackLen = Math.max(40, refs.diwata.curve.getLength());
    let bestDDist = Infinity;
    for (let k = 0; k < 120; k++) {
      const u = k / 120;
      refs.diwata.curve.getPointAt(u, this._p0);
      const d = Math.hypot(this._p0.x - 29.7, this._p0.z - -16.0);
      if (d < bestDDist) {
        bestDDist = d;
        this.dStationU = u;
      }
    }
    const speedBiases = [1.04, 0.94, 1.07, 0.96];
    refs.diwata.list.forEach((item, i) => {
      const u = wrap01(0.1 + item.off);
      const wp = new THREE.Vector3();
      refs.diwata.curve.getPointAt(u, wp);
      this.dStates.push({
        u,
        speed: 4.5 * speedBiases[i % speedBiases.length],
        speedBias: speedBiases[i % speedBiases.length],
        latOffset: (i % 2 === 0 ? 1 : -1) * 0.35,
        latVel: 0,
        yaw: item.ph,
        yawVel: 0.55 * (i % 2 === 0 ? 1 : -1),
        heave: 0,
        heaveVel: 0,
        pitch: 0,
        pitchVel: 0,
        roll: 0,
        rollVel: 0,
        bumpImpulse: 0,
        turbulence: 0,
        bankSplashCd: 0,
        raftSplashCd: 0,
        wakeSplashCd: i * 0.08,
        boulderSplashCd: new Float32Array(boulderCount),
        worldPos: wp,
        dynColliderIdx: refs.collisionWorld.allocDynamicCylinder(1.48, 0.85),
      });
    });

    // Prime frame-0 vehicle transforms and colliders
    this.update(0.016, 0, 0.25);
  }

  /**
   * Coordinates Walk Mode loading holds so rides stay 100% stopped while the player
   * walks from the queue line and climbs into the seat, and arrive promptly when waiting at #1.
   */
  public setBoardingControl(boardingHoldRide: RideId | null, waitingFrontRide: RideId | null) {
    this.boardingHoldRide = boardingHoldRide;
    this.waitingFrontRide = waitingFrontRide;
  }

  /**
   * Selects the physically nearest stopped seat on Carousel, Drop Tower, or Diwata Rapids
   * when a Walk Mode player starts boarding so they never cut through the ride's center!
   */
  public selectNearestWalkSeat(rideId: RideId, refX: number, refZ: number): number | null {
    if (rideId === 'carousel') {
      const riders = this.refs.carousel.riders;
      let bestIdx = 0;
      let bestDistSq = Infinity;
      for (let i = 0; i < riders.length; i++) {
        const r = riders[i];
        r.m.updateWorldMatrix(true, false);
        this._p0.set(r.saddleX ?? -0.18, r.saddleY ?? 2.38, r.saddleZ ?? 0).applyMatrix4(r.m.matrixWorld);
        const dx = this._p0.x - refX;
        const dz = this._p0.z - refZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
      this.walkCarouselMountIdx = bestIdx;
      return bestIdx;
    }
    if (rideId === 'gintongsusi') {
      const gond = this.refs.tower.gond;
      gond.updateWorldMatrix(true, false);
      let bestIdx = 3;
      let bestDistSq = Infinity;
      for (let si = 0; si < 12; si++) {
        const sa = (si / 12) * Math.PI * 2;
        this._p0.set(Math.cos(sa) * 3.36, -0.04, Math.sin(sa) * 3.36).applyMatrix4(gond.matrixWorld);
        const dx = this._p0.x - refX;
        const dz = this._p0.z - refZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = si;
        }
      }
      this.walkTowerSeatIdx = bestIdx;
      return bestIdx;
    }
    if (rideId === 'diwata') {
      const raft = this.refs.diwata.list[0];
      if (!raft) return 0;
      raft.m.updateWorldMatrix(true, false);
      let bestIdx = 0;
      let bestDistSq = Infinity;
      for (let s = 0; s < 4; s++) {
        const a = (s / 4) * Math.PI * 2 + Math.PI / 4;
        this._p0.set(Math.cos(a) * 0.76, 0.16, Math.sin(a) * 0.76).applyMatrix4(raft.m.matrixWorld);
        const dx = this._p0.x - refX;
        const dz = this._p0.z - refZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = s;
        }
      }
      this.walkDiwataSeatIdx = bestIdx;
      return bestIdx;
    }
    if (rideId === 'sarimanok') {
      const list = this.refs.sarimanok.list;
      let bestIdx = 0;
      let bestDistSq = Infinity;
      for (let i = 0; i < list.length; i++) {
        list[i].sw.updateWorldMatrix(true, false);
        this._p0.set(0.2, -1.6, -0.06).applyMatrix4(list[i].sw.matrixWorld);
        const dx = this._p0.x - refX;
        const dz = this._p0.z - refZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
      this.walkSarimanokIdx = bestIdx;
      return bestIdx;
    }
    return null;
  }

  public isTowerBoarding(): boolean {
    return this.tPhase === 'BOARDING';
  }

  public getRideCycleInfo(rideId: RideId): RideCycleInfo {
    if (rideId === 'bakunawa') {
      const stopped = this.bPhase === 'BOARDING' && this.bSpeed <= 0.16;
      return {
        isBoardingNow: this.bPhase === 'BOARDING',
        isStoppedAtStation: stopped,
        phaseLabel: stopped ? 'STOPPED · BOARDING' : this.bPhase,
        speedKmh: Math.round(this.bSpeed * 3.6),
        altitudeM: Number(this.bAlt.toFixed(1)),
        gForce: Number(this.bVertG.toFixed(1)),
      };
    }
    if (rideId === 'gintongsusi') {
      const stopped = this.tPhase === 'BOARDING' && Math.abs(this.tVelY) < 0.15;
      return {
        isBoardingNow: this.tPhase === 'BOARDING',
        isStoppedAtStation: stopped,
        phaseLabel: stopped ? 'STOPPED · BOARDING' : this.tPhase,
        speedKmh: Math.round(Math.abs(this.tVelY) * 3.6),
        altitudeM: Number(this.tHeight.toFixed(1)),
        gForce: Number(this.tVertG.toFixed(1)),
      };
    }
    if (rideId === 'carousel') {
      const rpm = (this.cAngVel * 60) / (Math.PI * 2);
      const stopped = this.cPhase === 'BOARDING' && this.cAngVel <= 0.015;
      return {
        isBoardingNow: this.cPhase === 'BOARDING',
        isStoppedAtStation: stopped,
        phaseLabel: stopped ? 'STOPPED · BOARDING' : this.cPhase,
        speedKmh: Math.round(rpm * 3.2),
        altitudeM: 1.8,
        gForce: 1.0,
      };
    }
    if (rideId === 'sarimanok') {
      const s0 = this.sStates[this.walkSarimanokIdx] ?? this.sStates[0];
      const stopped = this.sPhase === 'BOARDING';
      const yAlt = this.refs.sarimanok.list[this.walkSarimanokIdx]?.mt.position.y ?? 12.6;
      const label = stopped
        ? 'STOPPED · BOARDING'
        : this.sEntrySw.isMoving || this.sExitSw.isMoving
          ? 'THROWING RAIL SWITCH'
          : this.sPhase === 'DIVERTING'
            ? 'SWITCHING TO SIDING'
            : this.sPhase === 'DISPATCHING'
              ? 'MERGING TO SKY OVAL'
              : s0 && Math.abs(s0.roll) > 0.22
                ? 'SKY BANKING'
                : 'HIGH OVAL FLIGHT';
      return {
        isBoardingNow: this.sPhase === 'BOARDING',
        isStoppedAtStation: stopped,
        phaseLabel: label,
        speedKmh: Math.round((s0?.speed ?? 0) * 3.6),
        altitudeM: Number(Math.max(1.2, yAlt - 1.75).toFixed(1)),
        gForce: Number((1.0 + Math.abs(s0?.lateralG ?? 0) * 0.45).toFixed(1)),
      };
    }
    // diwata
    const d0 = this.dStates[0];
    const stopped = this.dPhase === 'BOARDING' && (d0?.speed ?? 1) <= 0.22;
    const flowLabel = stopped
      ? 'STOPPED · BOARDING'
      : this.dPhase === 'BOARDING'
        ? 'DOCKING AT PLATFORM'
        : this.dPhase === 'DISPATCHING'
          ? 'LAUNCHING RAFT'
          : (d0?.bumpImpulse ?? 0) > 0.35
            ? 'BANK BOUNCE!'
            : (d0?.turbulence ?? 0) > 0.45
              ? 'WHITEWATER SURGE'
              : 'RAPIDS FLOW';
    return {
      isBoardingNow: this.dPhase === 'BOARDING',
      isStoppedAtStation: stopped,
      phaseLabel: flowLabel,
      speedKmh: Math.round((d0?.speed ?? 0) * 3.6),
      altitudeM: Number((d0?.worldPos.y ?? 1.2).toFixed(1)),
      gForce: Number((1.0 + (d0?.turbulence ?? 0) * 0.45).toFixed(1)),
    };
  }

  public getAllBoardingFlags(): Record<RideId, boolean> {
    return {
      carousel: this.cPhase === 'BOARDING' && this.cAngVel <= 0.015,
      bakunawa: this.bPhase === 'BOARDING' && this.bSpeed <= 0.16,
      sarimanok: this.sPhase === 'BOARDING',
      gintongsusi: this.tPhase === 'BOARDING' && Math.abs(this.tVelY) < 0.15,
      diwata: this.dPhase === 'BOARDING' && (this.dStates[0]?.speed ?? 1) <= 0.22,
    };
  }

  /**
   * Computes exact world-space seat position & orientation (local -Z = forward, +Y = up)
   * matching the seated passenger slot so the Walk Mode explorer sits cleanly inside the vehicle.
   */
  public sampleRideSeatPose(rideId: RideId, out: RideSeatPose): boolean {
    if (rideId === 'bakunawa') {
      const car = this.refs.bakunawa.cars[0];
      if (!car) return false;
      car.updateWorldMatrix(true, false);
      out.position.set(0.21, 0.68, -0.14).applyMatrix4(car.matrixWorld);
      car.getWorldQuaternion(this._q0);
      this._q1.setFromAxisAngle(this._upRef, Math.PI);
      out.quaternion.copy(this._q0).multiply(this._q1);
      out.forward.set(0, 0, -1).applyQuaternion(out.quaternion).normalize();
      out.up.set(0, 1, 0).applyQuaternion(out.quaternion).normalize();
      out.thrill = this.bActionIntensity;
      out.brace = THREE.MathUtils.clamp(Math.abs(this.bLatG) * 0.6 + (this.bPhase === 'MAG BRAKES' ? 0.5 : 0), 0, 1);
      out.straddle = false;
      out.scale = 0.92;
      out.camBackDist = 3.2;
      out.camUpOffset = 1.45;
      return true;
    }

    if (rideId === 'gintongsusi') {
      const gond = this.refs.tower.gond;
      gond.updateWorldMatrix(true, false);
      const si = this.walkTowerSeatIdx;
      const sa = (si / 12) * Math.PI * 2;
      out.position.set(Math.cos(sa) * 3.36, -0.04, Math.sin(sa) * 3.36).applyMatrix4(gond.matrixWorld);
      gond.getWorldQuaternion(this._q0);
      this._q1.setFromAxisAngle(this._upRef, -sa - Math.PI / 2);
      out.quaternion.copy(this._q0).multiply(this._q1);
      out.forward.set(0, 0, -1).applyQuaternion(out.quaternion).normalize();
      out.up.set(0, 1, 0).applyQuaternion(out.quaternion).normalize();
      out.thrill = this.tActionIntensity;
      out.brace = this.tPhase === 'MAGNETIC BRAKE' ? 0.85 : this.tPhase === 'SUMMIT HOLD!' ? 0.35 : 0.1;
      out.straddle = false;
      out.scale = 0.96;
      out.camBackDist = 3.4;
      out.camUpOffset = 1.5;
      return true;
    }

    if (rideId === 'sarimanok') {
      const idx = this.walkSarimanokIdx;
      const s0 = this.refs.sarimanok.list[idx] ?? this.refs.sarimanok.list[0];
      const st0 = this.sStates[idx] ?? this.sStates[0];
      if (!s0 || !st0) return false;
      s0.sw.updateWorldMatrix(true, false);
      out.position.set(0.2, -1.6, -0.06).applyMatrix4(s0.sw.matrixWorld);
      s0.sw.getWorldQuaternion(this._q0);
      this._q1.setFromAxisAngle(this._upRef, Math.PI);
      out.quaternion.copy(this._q0).multiply(this._q1);
      out.forward.set(0, 0, -1).applyQuaternion(out.quaternion).normalize();
      out.up.set(0, 1, 0).applyQuaternion(out.quaternion).normalize();
      out.thrill = this.sActionIntensity;
      out.brace = THREE.MathUtils.clamp(Math.abs(st0.roll) * 1.4, 0, 1);
      out.straddle = false;
      out.scale = 0.86;
      out.camBackDist = 3.6;
      out.camUpOffset = 1.3;
      return true;
    }

    if (rideId === 'diwata') {
      const raft = this.refs.diwata.list[0];
      const st0 = this.dStates[0];
      if (!raft || !st0) return false;
      raft.m.updateWorldMatrix(true, false);
      const a = (this.walkDiwataSeatIdx / 4) * Math.PI * 2 + Math.PI / 4;
      out.position.set(Math.cos(a) * 0.76, 0.16, Math.sin(a) * 0.76).applyMatrix4(raft.m.matrixWorld);
      raft.m.getWorldQuaternion(this._q0);
      const faceCenterYaw = Math.atan2(-Math.cos(a), -Math.sin(a)) + Math.PI;
      this._q1.setFromAxisAngle(this._upRef, faceCenterYaw);
      out.quaternion.copy(this._q0).multiply(this._q1);
      out.forward.set(0, 0, -1).applyQuaternion(out.quaternion).normalize();
      out.up.set(0, 1, 0).applyQuaternion(out.quaternion).normalize();
      out.thrill = THREE.MathUtils.clamp(st0.turbulence * 0.8 + st0.bumpImpulse * 0.7, 0.15, 1);
      out.brace = THREE.MathUtils.clamp(st0.bumpImpulse * 0.9 + st0.turbulence * 0.4, 0, 1);
      out.straddle = false;
      out.scale = 0.92;
      out.camBackDist = 3.5;
      out.camUpOffset = 1.75;
      return true;
    }

    if (rideId === 'carousel') {
      const r0 = this.refs.carousel.riders[this.walkCarouselMountIdx] ?? this.refs.carousel.riders[0];
      if (!r0) return false;
      r0.m.updateWorldMatrix(true, false);
      const isCarriage = r0.kind === 'carriage';
      const sx = (r0.saddleX ?? -0.18) + (isCarriage ? -0.26 : 0);
      const sy = r0.saddleY ?? 2.38;
      const sz = r0.saddleZ ?? 0;
      out.position.set(sx, sy, sz).applyMatrix4(r0.m.matrixWorld);
      r0.m.getWorldQuaternion(this._q0);
      // Carousel creature forward is local +X (-PI/2); Royal carriage bench faces local +Z (PI)
      this._q1.setFromAxisAngle(this._upRef, isCarriage ? Math.PI : -Math.PI / 2);
      out.quaternion.copy(this._q0).multiply(this._q1);
      out.forward.set(0, 0, -1).applyQuaternion(out.quaternion).normalize();
      out.up.set(0, 1, 0).applyQuaternion(out.quaternion).normalize();
      const spinNorm = THREE.MathUtils.clamp(this.cAngVel / 0.52, 0, 1);
      out.thrill = spinNorm * 0.45;
      out.brace = spinNorm * 0.25;
      out.straddle = !isCarriage;
      out.scale = r0.riderScale ?? 0.92;
      out.camBackDist = 3.1;
      out.camUpOffset = 1.45;
      return true;
    }

    return false;
  }

  public resetPovSprings() {
    this.povLeanRoll = 0;
    this.povLeanRollVel = 0;
    this.povHeave = 0;
    this.povHeaveVel = 0;
    this.povPitch = 0;
    this.povPitchVel = 0;
    this.povShake = 0;
    this.povFov = 66;
    this.povTelThrottle = 0;
  }

  private emitDiwataSplash(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    intensity: number,
    kind: DiwataSplashEvent['kind']
  ) {
    if (this._diwataSplashCount >= this._diwataSplashPool.length) return;
    const ev = this._diwataSplashPool[this._diwataSplashCount++];
    ev.x = x;
    ev.y = y;
    ev.z = z;
    ev.nx = nx;
    ev.ny = ny;
    ev.nz = nz;
    ev.intensity = intensity;
    ev.kind = kind;
  }

  public update(dt: number, t: number, windNorm: number): RidePhysicsSnapshot {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
    const steps = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(safeDt / MAX_SUB_DT)));
    const subDt = safeDt / steps;
    this._diwataSplashCount = 0;

    for (let s = 0; s < steps; s++) {
      const subT = t - safeDt + (s + 1) * subDt;
      this.stepBakunawa(subDt);
      this.stepSarimanok(subDt, subT, windNorm);
      this.stepDropTower(subDt, subT, windNorm);
      this.stepDiwata(subDt, subT);
      this.stepCarousel(subDt);
    }

    this.applyBakunawaTransforms();
    this.applySarimanokTransforms(t, safeDt);
    this.applyDropTowerTransforms(t, windNorm);
    this.applyDiwataTransforms();
    this.applyCarouselTransforms();

    // Update live snapshot for passengers, audio, and crowd queue sync
    const d0 = this.dStates[0];
    let maxTurb = 0;
    let maxBump = 0;
    for (let i = 0; i < this.dStates.length; i++) {
      if (this.dStates[i].turbulence > maxTurb) maxTurb = this.dStates[i].turbulence;
      if (this.dStates[i].bumpImpulse > maxBump) maxBump = this.dStates[i].bumpImpulse;
    }

    this._snapshot.bakunawaKmh = this.bSpeed * 3.6;
    this._snapshot.bakunawaUpY = this.bUpY;
    this._snapshot.bakunawaG = this.bVertG;
    this._snapshot.bakunawaPhase = this.bPhase;
    this._snapshot.bakunawaActionIntensity = this.bActionIntensity;
    this._snapshot.towerLbl = this.tPhase;
    this._snapshot.towerSpeedKmh = Math.abs(this.tVelY) * 3.6;
    this._snapshot.towerG = this.tVertG;
    this._snapshot.towerActionIntensity = this.tActionIntensity;
    this._snapshot.sarimanokBank = this.sStates[0]?.roll ?? 0;
    this._snapshot.sarimanokSpeedKmh = (this.sStates[0]?.speed ?? 12) * 3.6;
    this._snapshot.sarimanokActionIntensity = this.sActionIntensity;
    this._snapshot.sarimanokStopped = this.sPhase === 'BOARDING';
    this._snapshot.sarimanokLiftRunning = this.sPhase === 'DISPATCHING';
    this._snapshot.sarimanokEntrySwitch = this.sEntrySw.pos > 0.5;
    this._snapshot.sarimanokExitSwitch = this.sExitSw.pos > 0.5;
    this._snapshot.sarimanokEntrySwitchPos = this.sEntrySw.pos;
    this._snapshot.sarimanokEntryLockPos = this.sEntrySw.lock;
    this._snapshot.sarimanokEntryMoving = this.sEntrySw.isMoving;
    this._snapshot.sarimanokExitSwitchPos = this.sExitSw.pos;
    this._snapshot.sarimanokExitLockPos = this.sExitSw.lock;
    this._snapshot.sarimanokExitMoving = this.sExitSw.isMoving;
    this._snapshot.diwataTurbulence = Math.max(maxTurb, d0?.turbulence ?? 0);
    this._snapshot.diwataBump = maxBump;
    this._snapshot.diwataSplashCount = this._diwataSplashCount;
    this._snapshot.carouselSpinNorm = THREE.MathUtils.clamp(this.cAngVel / 0.52, 0, 1);
    this._snapshot.carouselAngle = this.cAngle;
    this._snapshot.carouselCamPhase = this.cCamPhase;
    this._snapshot.carouselStopped = this.cPhase === 'BOARDING' && this.cAngVel <= 0.015;

    return this._snapshot;
  }

  /* =========================================================================
     1. BAKUNAWA ROLLER COASTER — Arc-Length Energy, Multi-Car CoM & Couplers
     ========================================================================= */
  private stepBakunawa(dt: number) {
    const f = this.refs.bakunawa.f;
    const carCount = this.refs.bakunawa.cars.length;

    // Average track slope across all 5 rigidly coupled cars (true Center-of-Mass slope)
    let sumSinPitch = 0;
    for (let c = 0; c < carCount; c++) {
      const cu = wrap01(this.bU - c * this.bCarSpacingU);
      sampleFrame(f, cu, this._p0, this._t0, this._u0, this._r0);
      sumSinPitch += this._t0.y;
    }
    const avgSinPitch = sumSinPitch / carCount;

    // Lead car frame + curvature for live G-force calculation
    const duCurv = 0.004;
    sampleFrame(f, this.bU, this._p0, this._t0, this._u0, this._r0);
    sampleFrame(f, wrap01(this.bU + duCurv), this._p1, this._t1, this._u1, this._r1);
    const ds = duCurv * this.bTrackLen;
    this._curv.subVectors(this._t1, this._t0).divideScalar(Math.max(0.01, ds));

    this.bUpY = this._u0.y;
    this.bSlopeY = this._t0.y;
    this.bAlt = this._p0.y;

    // Reset station latch once train climbs well up the lift hill
    if (this.bU > 0.22 && this.bU < 0.85) {
      this.bStationDone = false;
    }

    const inStationZone = this.bU >= 0.972 && this.bU <= 0.996;
    const inBrakeZone = this.bU >= 0.934 && this.bU < 0.972;
    const inLiftZone = this.bU < 0.184 || this.bU > 0.996;

    let accel = 0;

    if (inStationZone && !this.bStationDone) {
      if (this.bStationTimer <= 0) {
        // Smooth station stop
        const decel = Math.min(this.bSpeed / Math.max(dt, 0.008), 8.5);
        this.bSpeed = Math.max(0, this.bSpeed - decel * dt);
        accel = -decel;
        this.bPhase = 'BOARDING';
        if (this.bSpeed <= 0.08) {
          this.bSpeed = 0;
          this.bStationTimer = 4.6; // Realistic station loading stop so guests visibly hop in!
        }
      } else {
        this.bSpeed = 0;
        this.bPhase = 'BOARDING';
        if (this.boardingHoldRide === 'bakunawa') {
          this.bStationTimer = Math.max(this.bStationTimer, 0.55);
        } else {
          this.bStationTimer -= dt;
        }
        if (this.bStationTimer <= 0) {
          this.bStationDone = true;
          this.bSpeed = 2.4; // Drive-tire dispatch onto lift chain
        }
      }
    } else if (inLiftZone) {
      // Chain lift engages smoothly to ~20.5 km/h (5.7 m/s)
      const targetLift = 5.75;
      accel = (targetLift - this.bSpeed) * 3.8;
      this.bSpeed = Math.max(2.2, this.bSpeed + accel * dt);
      this.bPhase = 'LIFT CHAIN';
    } else if (inBrakeZone) {
      // Eddy-current magnetic brake run decelerates smoothly to station entry speed
      const targetEntry = 4.6;
      const excess = Math.max(0, this.bSpeed - targetEntry);
      accel = -(1.4 + excess * 0.65);
      this.bSpeed = Math.max(targetEntry, this.bSpeed + accel * dt);
      this.bPhase = 'MAG BRAKES';
    } else {
      // Free-coasting Newtonian gravity + quadratic aerodynamic drag + rolling resistance
      const gravAcc = -12.4 * avgSinPitch;
      const dragAcc = -0.0038 * this.bSpeed * this.bSpeed - 0.12;
      accel = gravAcc + dragAcc;
      this.bSpeed += accel * dt;

      // Minimum cresting kinetic floor guarantees train clears the 16.4m second hill and vertical loop smoothly
      const minCoast = this._u0.y < 0.2 ? 12.6 : 9.6;
      const maxCoast = 27.6; // ~99 km/h peak drop speed
      if (this.bSpeed < minCoast) {
        this.bSpeed = THREE.MathUtils.lerp(this.bSpeed, minCoast, Math.min(1, dt * 6));
      } else if (this.bSpeed > maxCoast) {
        this.bSpeed = maxCoast;
      }

      if (this._u0.y < -0.1) {
        this.bPhase = 'INVERTED!';
      } else if (this.bVertG < 0.38 && this.bSpeed > 11.5) {
        this.bPhase = 'AIRTIME!';
      } else {
        this.bPhase = 'FREE COAST';
      }
    }

    // Advance exact arc-length spline parameter
    this.bU = wrap01(this.bU + (this.bSpeed / this.bTrackLen) * dt);

    // Real vertical & lateral G-forces experienced by riders
    const vSq = this.bSpeed * this.bSpeed;
    const centVert = vSq * this._curv.dot(this._u0);
    const centLat = vSq * this._curv.dot(this._r0);
    const rawVertG = THREE.MathUtils.clamp((centVert + GRAVITY * this._u0.y) / GRAVITY, -0.75, 4.35);
    const rawLatG = THREE.MathUtils.clamp((centLat + GRAVITY * this._r0.y) / GRAVITY, -1.9, 1.9);

    const gSmooth = Math.min(1, dt * 10);
    this.bVertG = THREE.MathUtils.lerp(this.bVertG, rawVertG, gSmooth);
    this.bLatG = THREE.MathUtils.lerp(this.bLatG, rawLatG, gSmooth);

    // Live actionIntensity (0.05 on lift/station -> 1.0 during downward drops, loops, and high-speed turns)
    let targetBakunawaAction = 0.05;
    if (this.bPhase === 'BOARDING' || this.bPhase === 'LIFT CHAIN') {
      targetBakunawaAction = 0.05;
    } else if (this.bPhase === 'MAG BRAKES') {
      targetBakunawaAction = THREE.MathUtils.lerp(
        0.05,
        0.45,
        THREE.MathUtils.clamp((this.bSpeed - 4.8) / 10.0, 0, 1)
      );
    } else if (this.bPhase === 'INVERTED!' || this.bPhase === 'AIRTIME!') {
      targetBakunawaAction = 1.0;
    } else {
      // FREE COAST: spike to 1.0 on downward plunges, high-speed valleys, and high-G banked turns
      const dropComponent = THREE.MathUtils.clamp((-this.bSlopeY - 0.08) / 0.36, 0, 1);
      const speedComponent = THREE.MathUtils.clamp((this.bSpeed - 11.5) / 9.5, 0, 1);
      const turnComponent = THREE.MathUtils.clamp((Math.abs(this.bLatG) - 0.35) / 0.8, 0, 1);
      const peak = Math.max(dropComponent, speedComponent, turnComponent);
      targetBakunawaAction = 0.05 + peak * 0.95;
    }
    const bActionRate = targetBakunawaAction > this.bActionIntensity ? 12.0 : 4.2;
    this.bActionIntensity = THREE.MathUtils.lerp(
      this.bActionIntensity,
      targetBakunawaAction,
      Math.min(1, dt * bActionRate)
    );
  }

  private applyBakunawaTransforms() {
    const b = this.refs.bakunawa;
    b.p = this.bU;
    b.kmh = this.bSpeed * 3.6;

    for (let c = 0; c < b.cars.length; c++) {
      // Exact rigid arc-length separation prevents any car-to-car overlap
      const cu = wrap01(this.bU - c * this.bCarSpacingU);
      sampleFrame(b.f, cu, this._p0, this._t0, this._u0, this._r0);
      this._m4.makeBasis(this._r0, this._u0, this._t0);
      b.cars[c].position.copy(this._p0);
      b.cars[c].quaternion.setFromRotationMatrix(this._m4);

      // Update dynamic solid collider sphere for each moving coaster car
      this.refs.collisionWorld.updateDynamicSphere(
        this.bCarColliderIds[c],
        this._p0.x + this._u0.x * 0.55,
        this._p0.y + this._u0.y * 0.55,
        this._p0.z + this._u0.z * 0.55
      );
    }
  }

  /* =========================================================================
     2. LIPAD NG SARIMANOK — Pure High Oval Flight + Fail-Safe Interlocked Switch Siding
     ========================================================================= */
  private stepSarimanok(dt: number, t: number, windNorm: number) {
    const ovalCurve = this.refs.sarimanok.curve;
    const sidingCurve = this.refs.sarimanok.sidingCurve;
    const n = this.sStates.length;
    const armLen = 1.85;
    const bayLenM = forwardArcDelta(this.sDivergeU, this.sDivergeEndU) * this.sTrackLen;
    const stopLineOffM = 4.2; // ATP stop line strictly outside the 3.0m occupancy lock-out boundary!
    const occLeadM = 3.0;
    const occTailM = bayLenM + 3.0;

    // 1. Fail-Safe Interlocked Railway Switch State Machine:
    //    - Occupancy envelope covers 3.0m upstream + full 5.6m switch bay + 3.0m downstream.
    //    - Vehicles held at the 4.2m ATP stop line stay strictly outside the 3.0m occupancy zone
    //      so switches NEVER deadlock AND NEVER unlock while any rooster is crossing or committed!
    const entryBlockOccupied = this.sStates.some((st) => {
      if (!st.onSiding) {
        const beforeM = forwardArcDelta(st.u, this.sDivergeU) * this.sTrackLen;
        const afterM = forwardArcDelta(this.sDivergeU, st.u) * this.sTrackLen;
        return beforeM < occLeadM || afterM < occTailM;
      }
      return st.sidingU * this.sSidingLen < occTailM;
    });

    const exitBlockOccupied = this.sStates.some((st) => {
      if (!st.onSiding) {
        const beforeM = forwardArcDelta(st.u, this.sMergeStartU) * this.sTrackLen;
        const afterM = forwardArcDelta(this.sMergeStartU, st.u) * this.sTrackLen;
        return beforeM < occLeadM || afterM < occTailM;
      }
      const distToWestStubM = (this.sSidingEndU - st.sidingU) * this.sSidingLen;
      return distToWestStubM < occLeadM;
    });

    if (this.sPhase === 'FLIGHT') {
      if (this.waitingFrontRide === 'sarimanok' && this.sFlightTimer > 2.0) {
        this.sFlightTimer = 2.0;
      }
      this.sFlightTimer -= dt;
      if (this.sFlightTimer <= 0 && sidingCurve) {
        this.sPhase = 'DIVERTING';
        this.sNextBayToAssign = 0;
      }
    } else if (this.sPhase === 'DIVERTING') {
      const allParked = this.sStates.every(
        (st) =>
          st.onSiding &&
          st.bayIndex >= 0 &&
          st.speed <= 0.12 &&
          Math.abs(st.sidingU - this.sBayUs[st.bayIndex]) < 0.012
      );
      if (allParked) {
        this.sPhase = 'BOARDING';
        this.sStationTimer = 5.4;
      }
    } else if (this.sPhase === 'BOARDING') {
      if (this.boardingHoldRide === 'sarimanok') {
        this.sStationTimer = Math.max(this.sStationTimer, 0.55);
      } else {
        this.sStationTimer -= dt;
      }
      if (this.sStationTimer <= 0) {
        this.sPhase = 'DISPATCHING';
        this.sDispatchTimer = 0;
      }
    } else if (this.sPhase === 'DISPATCHING') {
      // Only start dispatch clock once West Exit Switch is 100% locked & verified onto Boarding Siding!
      if (this.sExitSw.isLockedTo(1) || this.sDispatchTimer > 0) {
        this.sDispatchTimer += dt;
      }
      const allBackOnOval = this.sStates.every((st) => !st.onSiding);
      if (allBackOnOval && this.sExitSw.isLockedTo(0) && this.sEntrySw.isLockedTo(0)) {
        this.sPhase = 'FLIGHT';
        this.sFlightTimer = 18.0;
      }
    }

    // Command both fail-safe switches (East resets to Main Oval as soon as 4th clears; West resets once 4th merges!)
    const entryDesired: 0 | 1 =
      this.sPhase === 'DIVERTING' && this.sNextBayToAssign < n ? 1 : 0;
    const exitDesired: 0 | 1 =
      this.sPhase === 'DISPATCHING' && this.sStates.some((st) => st.onSiding) ? 1 : 0;
    this.sEntrySw.step(dt, entryDesired, entryBlockOccupied);
    this.sExitSw.step(dt, exitDesired, exitBlockOccupied);

    const entryStopU = wrap01(this.sDivergeU - stopLineOffM / this.sTrackLen);
    const exitOvalStopU = wrap01(this.sMergeStartU - stopLineOffM / this.sTrackLen);
    const exitSidingStopU = Math.max(0.75, this.sSidingEndU - stopLineOffM / this.sSidingLen);

    // 2. Step each of the 4 Sarimanok Rooster Gliders with fail-safe ATP stops & anti-collision blocks
    for (let i = 0; i < n; i++) {
      const st = this.sStates[i];
      const prevSpeed = st.speed;
      let activeCurve: THREE.CatmullRomCurve3 = ovalCurve;
      let sampleU = st.u;
      let sampleLen = this.sTrackLen;
      let inStabilizer = false;
      let inSwitchZone = false;

      if (!st.onSiding) {
        // --- FLYING ON MAIN HIGH OVAL ---
        st.zone = 'OVAL';
        ovalCurve.getTangentAt(st.u, this._t0).normalize();
        ovalCurve.getTangentAt(wrap01(st.u + 0.022), this._t1).normalize();
        const turnAngle = Math.acos(THREE.MathUtils.clamp(this._t0.dot(this._t1), -1, 1));
        const ovalCurv = turnAngle / Math.max(0.2, 0.022 * this.sTrackLen); // 1/R (rad/m)
        // Smooth curve-aware cruise: exhilarating 12.1 m/s on straightaways, graceful 9.3 m/s through banked turns!
        const turnEase = THREE.MathUtils.clamp((ovalCurv - 0.05) / 0.14, 0, 1);
        const baseFlightSpeed = THREE.MathUtils.lerp(12.1, 9.3, turnEase * turnEase * (3 - 2 * turnEase));
        let targetSpeed = baseFlightSpeed - this._t0.y * 3.8;

        // Track proximity to both switches for smooth turnout damping
        const distToEntryHeelM = forwardArcDelta(st.u, this.sDivergeU) * this.sTrackLen;
        const pastEntryHeelM = forwardArcDelta(this.sDivergeU, st.u) * this.sTrackLen;
        const distToExitBayM = forwardArcDelta(st.u, this.sMergeStartU) * this.sTrackLen;
        const pastExitBayM = forwardArcDelta(this.sMergeStartU, st.u) * this.sTrackLen;
        if (
          distToEntryHeelM < 8.5 ||
          pastEntryHeelM < bayLenM + 5.0 ||
          distToExitBayM < 8.5 ||
          pastExitBayM < bayLenM + 5.0
        ) {
          inSwitchZone = true;
        }

        // Fail-Safe ATP Stop Line #1: East Switch (divergeU)
        const needEntrySide: 0 | 1 =
          this.sPhase === 'DIVERTING' && sidingCurve && this.sNextBayToAssign < n ? 1 : 0;
        const entrySafeForOval = this.sEntrySw.isLockedTo(needEntrySide);
        let hardStopAtEntry = false;
        if (!entrySafeForOval && distToEntryHeelM > occLeadM + 0.15) {
          const distToStopM = Math.max(0, distToEntryHeelM - stopLineOffM);
          if (distToStopM < 24.0) {
            const brakeV = Math.sqrt(2 * 1.85 * distToStopM);
            targetSpeed = Math.min(targetSpeed, brakeV);
            hardStopAtEntry = true;
          }
        } else if (needEntrySide === 1 && this.sEntrySw.isLockedTo(1) && distToEntryHeelM < 22.0) {
          // Ultra-smooth pre-turnout deceleration from 42 km/h cruise down to calm 18.7 km/h switch speed!
          const blend = 1 - THREE.MathUtils.clamp(distToEntryHeelM / 22.0, 0, 1);
          const smoothBlend = blend * blend * (3 - 2 * blend);
          targetSpeed = Math.min(targetSpeed, THREE.MathUtils.lerp(targetSpeed, 5.2, smoothBlend));
        }

        // Fail-Safe ATP Stop Line #2: West Switch (mergeStartU) — protects against open/moving West bay!
        const exitSafeForOval = this.sExitSw.isLockedTo(0);
        let hardStopAtExit = false;
        if (!exitSafeForOval && distToExitBayM > occLeadM + 0.15) {
          const distToStopM = Math.max(0, distToExitBayM - stopLineOffM);
          if (distToStopM < 24.0) {
            const brakeV = Math.sqrt(2 * 1.85 * distToStopM);
            targetSpeed = Math.min(targetSpeed, brakeV);
            hardStopAtExit = true;
          }
        }

        // Anti-Collision Headway Enforcement on Main Oval (smoothly matches leader speed if blocked!)
        let minLeaderGapM = Infinity;
        let leaderSpeed = 12.0;
        for (let j = 0; j < n; j++) {
          if (j === i || this.sStates[j].onSiding) continue;
          const gapM = forwardArcDelta(st.u, this.sStates[j].u) * this.sTrackLen;
          if (gapM < minLeaderGapM) {
            minLeaderGapM = gapM;
            leaderSpeed = this.sStates[j].speed;
          }
        }
        if (minLeaderGapM < 16.5) {
          const safeHeadwayV =
            minLeaderGapM <= 5.6
              ? 0
              : Math.min(
                  leaderSpeed + (minLeaderGapM - 5.6) * 0.45,
                  Math.sqrt(2 * 2.0 * (minLeaderGapM - 5.6)) + leaderSpeed * 0.85
                );
          targetSpeed = Math.min(targetSpeed, Math.max(0, safeHeadwayV));
        }

        // Smooth jerk-limited longitudinal acceleration/deceleration (comfortable <= 0.32G!)
        const maxAccel = 2.6;
        const maxDecel = hardStopAtEntry || hardStopAtExit || minLeaderGapM < 10.0 ? 3.8 : 2.9;
        const dv = THREE.MathUtils.clamp(
          (targetSpeed - st.speed) * Math.min(1, dt * 3.4),
          -maxDecel * dt,
          maxAccel * dt
        );
        st.speed = THREE.MathUtils.clamp(st.speed + dv, 0, 14.5);

        const prevU = st.u;
        let du = (st.speed / this.sTrackLen) * dt;

        // Hard Physical ATP Barrier Clamp: NEVER allow crossing an unlocked/wrong-route stop line!
        if (hardStopAtEntry) {
          const distStop = forwardArcDelta(prevU, entryStopU);
          if (distStop < 0.3 && du >= distStop) {
            du = Math.max(0, distStop - 1e-4);
            st.speed = 0;
          }
        }
        if (hardStopAtExit) {
          const distStop = forwardArcDelta(prevU, exitOvalStopU);
          if (distStop < 0.3 && du >= distStop) {
            du = Math.max(0, distStop - 1e-4);
            st.speed = 0;
          }
        }
        // Hard Physical Anti-Collision Clamp on Oval (minimum 5.0m nose-to-tail clearance!)
        if (minLeaderGapM < 5.4 && du * this.sTrackLen > Math.max(0, minLeaderGapM - 5.0)) {
          du = Math.max(0, (minLeaderGapM - 5.0) / this.sTrackLen);
          st.speed = Math.min(st.speed, leaderSpeed);
        }

        const nextU = wrap01(prevU + du);

        // Divert onto siding ONLY when East Entry Switch is 100% locked & verified onto Siding!
        if (
          this.sPhase === 'DIVERTING' &&
          sidingCurve &&
          this.sNextBayToAssign < n &&
          this.sEntrySw.isLockedTo(1)
        ) {
          const distBefore = forwardArcDelta(prevU, this.sDivergeU);
          if (distBefore <= du + 0.002) {
            const overshootM = Math.max(0, (du - distBefore) * this.sTrackLen);
            st.onSiding = true;
            st.sidingU = Math.min(0.03, overshootM / this.sSidingLen);
            st.bayIndex = Math.min(3, this.sNextBayToAssign++);
            st.zone = 'SIDING_IN';
            // Clamp turnout speed smoothly as vehicle enters the curved switch beam
            st.speed = Math.min(st.speed, 5.6);
          } else {
            st.u = nextU;
          }
        } else {
          st.u = nextU;
        }

        activeCurve = st.onSiding && sidingCurve ? sidingCurve : ovalCurve;
        sampleU = st.onSiding ? st.sidingU : st.u;
        sampleLen = st.onSiding ? this.sSidingLen : this.sTrackLen;
      } else if (sidingCurve) {
        // --- ON SEPARATE RAILWAY BOARDING SIDING ---
        activeCurve = sidingCurve;
        sampleLen = this.sSidingLen;
        const bayIdx = THREE.MathUtils.clamp(st.bayIndex >= 0 ? st.bayIndex : 0, 0, 3);
        const targetBayU = this.sBayUs[bayIdx];
        const distToBayM = (targetBayU - st.sidingU) * this.sSidingLen;

        // Smooth switch-zone damping at both East entry turnout & West exit merge!
        if (st.sidingU < this.sSidingStartU + 0.055 || st.sidingU > this.sSidingEndU - 0.055) {
          inSwitchZone = true;
        }

        // Full Anti-Collision Headway Check against any rooster ahead on the Boarding Siding!
        let minSidingLeaderM = Infinity;
        let sidingLeaderSpd = 8.0;
        for (let j = 0; j < n; j++) {
          if (j === i || !this.sStates[j].onSiding) continue;
          const aheadM = (this.sStates[j].sidingU - st.sidingU) * this.sSidingLen;
          if (aheadM > 0.01 && aheadM < minSidingLeaderM) {
            minSidingLeaderM = aheadM;
            sidingLeaderSpd = this.sStates[j].speed;
          }
        }

        if (this.sPhase === 'BOARDING') {
          st.zone = 'BAY';
          st.speed = 0;
          st.sidingU = targetBayU;
          inStabilizer = true;
        } else if (this.sPhase === 'DIVERTING') {
          if (distToBayM <= 0.08) {
            st.zone = 'BAY';
            st.speed = 0;
            st.sidingU = targetBayU;
            inStabilizer = true;
          } else {
            st.zone = 'SIDING_IN';
            // Feather-soft copper eddy-current magnetic braking (1.45 m/s²) into numbered bays!
            let targetSpd = THREE.MathUtils.clamp(Math.sqrt(2 * 1.45 * distToBayM), 0.75, 5.8);
            // Enforce safe headway behind any leading rooster (4.5m on ramps, tapering cleanly to 2.95m inside 3.2m bays!)
            const bayBlend = THREE.MathUtils.clamp(distToBayM / 10.0, 0, 1);
            const safeGapM = THREE.MathUtils.lerp(2.95, 4.5, bayBlend);
            if (minSidingLeaderM < safeGapM + 5.5) {
              const headwayV =
                minSidingLeaderM <= safeGapM + 0.15
                  ? 0
                  : Math.min(
                      sidingLeaderSpd + (minSidingLeaderM - safeGapM) * 0.55,
                      Math.sqrt(2 * 1.6 * (minSidingLeaderM - safeGapM))
                    );
              targetSpd = Math.min(targetSpd, Math.max(0, headwayV));
            }
            const rate = targetSpd < st.speed ? 3.2 : 2.2;
            st.speed = Math.max(
              0,
              st.speed + THREE.MathUtils.clamp(targetSpd - st.speed, -rate * dt, rate * dt)
            );
            let nextSidU = Math.min(targetBayU, st.sidingU + (st.speed / this.sSidingLen) * dt);
            // Hard anti-collision clamp on siding (never closer than safeGapM - 0.15m!)
            const hardSepM = safeGapM - 0.15;
            if (minSidingLeaderM < hardSepM + 0.35) {
              const maxStepU = Math.max(0, (minSidingLeaderM - hardSepM) / this.sSidingLen);
              nextSidU = Math.min(nextSidU, st.sidingU + maxStepU);
              if (maxStepU <= 1e-5) st.speed = 0;
            }
            st.sidingU = nextSidU;
            inStabilizer = st.sidingU >= 0.34;
          }
        } else {
          // DISPATCHING: wait for West Exit Switch lock-verification, then depart smoothly Bay 0 -> 1 -> 2 -> 3!
          const departDelay = bayIdx * 1.45;
          if (!this.sExitSw.isLockedTo(1) && st.sidingU <= targetBayU + 0.01) {
            st.zone = 'BAY';
            st.speed = 0;
            inStabilizer = true;
          } else if (this.sDispatchTimer < departDelay) {
            st.zone = 'BAY';
            st.speed = 0;
            inStabilizer = true;
          } else {
            st.zone = 'SIDING_OUT';
            inStabilizer = st.sidingU < 0.62;
            // Calm, smooth climb ramp -> gentle 5.4 m/s (19.4 km/h) merge speed across locked West Switch!
            let climbTarget =
              st.sidingU < 0.65 ? 5.2 : st.sidingU > this.sSidingEndU - 0.14 ? 5.4 : 7.8;

            // Fail-Safe ATP Stop Line #3: Siding side of West Switch — NEVER roll off open siding stub!
            let hardStopAtWestStub = false;
            const distToWestStubM = (this.sSidingEndU - st.sidingU) * this.sSidingLen;
            if (!this.sExitSw.isLockedTo(1) && distToWestStubM > occLeadM + 0.15) {
              const distToStopM = Math.max(0, distToWestStubM - stopLineOffM);
              if (distToStopM < 20.0) {
                climbTarget = Math.min(climbTarget, Math.sqrt(2 * 1.8 * distToStopM));
                hardStopAtWestStub = true;
              }
            }

            // Anti-collision headway on climbing ramp (2.95m inside bays -> 4.6m on climb ramp!)
            const outRampBlend = THREE.MathUtils.clamp((st.sidingU - 0.56) / 0.12, 0, 1);
            const outSafeGapM = THREE.MathUtils.lerp(2.95, 4.6, outRampBlend);
            if (minSidingLeaderM < outSafeGapM + 6.0) {
              const headwayV =
                minSidingLeaderM <= outSafeGapM + 0.15
                  ? 0
                  : Math.min(
                      sidingLeaderSpd + (minSidingLeaderM - outSafeGapM) * 0.55,
                      Math.sqrt(2 * 1.8 * (minSidingLeaderM - outSafeGapM)) + sidingLeaderSpd * 0.85
                    );
              climbTarget = Math.min(climbTarget, Math.max(0, headwayV));
            }

            const rate = climbTarget < st.speed ? 3.2 : 2.3;
            st.speed = Math.max(
              0,
              st.speed + THREE.MathUtils.clamp(climbTarget - st.speed, -rate * dt, rate * dt)
            );
            let nextSidU = st.sidingU + (st.speed / this.sSidingLen) * dt;

            // Hard ATP Stop Clamp on Siding before West Switch Stub
            if (hardStopAtWestStub && nextSidU >= exitSidingStopU) {
              nextSidU = Math.min(st.sidingU, exitSidingStopU);
              st.speed = 0;
            }
            // Hard Anti-Collision Clamp on Climbing Siding
            const outHardSepM = outSafeGapM - 0.15;
            if (minSidingLeaderM < outHardSepM + 0.35) {
              const maxStepU = Math.max(0, (minSidingLeaderM - outHardSepM) / this.sSidingLen);
              nextSidU = Math.min(nextSidU, st.sidingU + maxStepU);
            }

            st.sidingU = nextSidU;
            if (st.sidingU >= 1.0) {
              const overshootM = (st.sidingU - 1.0) * this.sSidingLen;
              st.onSiding = false;
              st.sidingU = 0;
              st.bayIndex = -1;
              st.u = wrap01(this.sMergeU + overshootM / this.sTrackLen);
              st.zone = 'OVAL';
              activeCurve = ovalCurve;
              sampleU = st.u;
              sampleLen = this.sTrackLen;
            }
          }
        }
        if (st.onSiding) {
          sampleU = THREE.MathUtils.clamp(st.sidingU, 0, 1);
        }
      }

      const longAccel = (st.speed - prevSpeed) / Math.max(dt, 1e-4);

      // Sample curvature & lateral centripetal acceleration on active track spline
      const uA =
        activeCurve === ovalCurve ? wrap01(sampleU) : THREE.MathUtils.clamp(sampleU, 0.002, 0.99);
      const uB =
        activeCurve === ovalCurve ? wrap01(sampleU + 0.008) : Math.min(0.998, uA + 0.008);
      activeCurve.getTangentAt(uA, this._t0).normalize();
      activeCurve.getTangentAt(uB, this._t1).normalize();
      this._r0.crossVectors(this._upRef, this._t0).normalize();

      const ds = Math.max(0.05, Math.abs(uB - uA) * sampleLen);
      this._curv.subVectors(this._t1, this._t0).divideScalar(ds);
      const aLat = st.speed * st.speed * this._curv.dot(this._r0);
      st.lateralG = aLat / GRAVITY;

      const windScale = inStabilizer ? 0.04 : inSwitchZone ? 0.14 : st.onSiding ? 0.22 : 1.0;
      const windGust =
        windScale *
        (0.4 + windNorm * 2.0) *
        (Math.sin(t * (1.7 + windNorm * 1.1) + i * 2.1) * 0.65 +
          Math.sin(t * 3.9 + i * 1.3) * 0.35);

      // 2nd-order damped pendulum banking: dead-level in boarding bays, stabilized through switches, silky on oval turns!
      const rollDamp = inStabilizer ? 9.5 : inSwitchZone ? 6.0 : 3.05;
      const stabTorque = inStabilizer ? -22.0 * st.roll : inSwitchZone ? -9.5 * st.roll : 0;
      const latScale = inSwitchZone ? 0.45 : 0.78;
      const rollTorque =
        (-aLat * Math.cos(st.roll) * latScale + windGust * 0.52 - GRAVITY * Math.sin(st.roll)) /
          armLen +
        stabTorque -
        rollDamp * st.rollVel;
      st.rollVel += rollTorque * dt;
      st.roll += st.rollVel * dt;

      const maxRoll = inStabilizer ? 0.04 : inSwitchZone ? 0.14 : st.onSiding ? 0.24 : 0.46;
      if (st.roll > maxRoll) {
        st.roll = maxRoll;
        if (st.rollVel > 0) st.rollVel = -st.rollVel * 0.25;
      } else if (st.roll < -maxRoll) {
        st.roll = -maxRoll;
        if (st.rollVel < 0) st.rollVel = -st.rollVel * 0.25;
      }

      const pitchStab = inStabilizer ? -16.0 * st.pitch : inSwitchZone ? -8.5 * st.pitch : 0;
      const pitchTorque =
        (longAccel * 0.28 - GRAVITY * Math.sin(st.pitch) * 1.35) / armLen +
        pitchStab -
        (inStabilizer ? 8.5 : inSwitchZone ? 5.5 : 3.2) * st.pitchVel;
      st.pitchVel += pitchTorque * dt;
      st.pitch += st.pitchVel * dt;

      const maxPitch = inStabilizer ? 0.04 : inSwitchZone ? 0.1 : 0.19;
      if (st.pitch > maxPitch) {
        st.pitch = maxPitch;
        if (st.pitchVel > 0) st.pitchVel = -st.pitchVel * 0.22;
      } else if (st.pitch < -maxPitch) {
        st.pitch = -maxPitch;
        if (st.pitchVel < 0) st.pitchVel = -st.pitchVel * 0.22;
      }

      st.slopeY = this._t0.y;

      // Gently fold wings upward like a perched rooster inside the low 4-bay siding!
      st.wingFold = THREE.MathUtils.damp(st.wingFold, inStabilizer ? 1.0 : 0.0, 4.4, dt);

      const wingFreq =
        inStabilizer || st.speed < 0.5
          ? 0.55
          : st.onSiding
            ? 1.45
            : 2.1 + (st.speed / 12.0) * 1.2 + Math.abs(st.roll) * 1.6;
      st.wingPhase += wingFreq * dt;
    }

    // Live actionIntensity (0.05 on siding/boarding -> 1.0 soaring high oval turns)
    const lead = this.sStates[0];
    if (lead) {
      let targetSAction = 0.05;
      if (this.sPhase === 'FLIGHT' && !lead.onSiding) {
        const speedBoost = THREE.MathUtils.clamp((lead.speed - 9.5) / 5.0, 0, 1);
        const bankBoost = THREE.MathUtils.clamp(
          (Math.max(Math.abs(lead.roll) / 0.42, Math.abs(lead.lateralG) / 0.58) - 0.25) / 0.65,
          0,
          1
        );
        targetSAction = 0.1 + Math.max(speedBoost * 0.75, bankBoost) * 0.9;
      }
      const sRate = targetSAction > this.sActionIntensity ? 9.5 : 3.8;
      this.sActionIntensity = THREE.MathUtils.lerp(
        this.sActionIntensity,
        targetSAction,
        Math.min(1, dt * sRate)
      );
    }
  }

  private applySarimanokTransforms(t: number, dt: number) {
    const s = this.refs.sarimanok;
    s.p = this.sStates[0]?.u ?? 0;
    const orientAlpha = 1 - Math.exp(-10.5 * Math.max(dt, 0.001));

    for (let i = 0; i < s.list.length; i++) {
      const it = s.list[i];
      const st = this.sStates[i];
      const activeCurve = st.onSiding && s.sidingCurve ? s.sidingCurve : s.curve;
      const sampleU = st.onSiding ? THREE.MathUtils.clamp(st.sidingU, 0, 1) : st.u;
      activeCurve.getPointAt(sampleU, this._p0);
      activeCurve.getTangentAt(sampleU, this._t0).normalize();
      this._r0.crossVectors(this._upRef, this._t0).normalize();
      this._u0.crossVectors(this._t0, this._r0).normalize();
      this._m4.makeBasis(this._r0, this._u0, this._t0);
      this._q0.setFromRotationMatrix(this._m4);

      if (!st.hasQuat) {
        st.smoothQuat.copy(this._q0);
        st.hasQuat = true;
      } else {
        // Silky-smooth carriage heading slerp eliminates any micro-jerk across switch heel joints!
        st.smoothQuat.slerp(this._q0, orientAlpha);
      }

      it.mt.position.copy(this._p0);
      it.mt.quaternion.copy(st.smoothQuat);

      it.sw.rotation.z = st.roll;
      it.sw.rotation.x = st.pitch;

      const flightScale = 1.0 - st.wingFold * 0.85;
      const flapAmp = (0.14 + Math.abs(st.roll) * 0.18) * flightScale;
      const flap = Math.sin(st.wingPhase) * flapAmp;
      const perchLift = st.wingFold * 0.46;
      it.lWing.rotation.z = -0.06 - perchLift - flap;
      it.rWing.rotation.z = 0.06 + perchLift + flap;

      // Aerodynamic tail plume trails opposite swing & speed
      it.tail.rotation.x = -st.pitch * 0.6 + Math.sin(st.wingPhase - 0.85) * 0.09 * flightScale;
      it.tail.rotation.y = -st.roll * 0.42 + Math.sin(t * 1.4 + i * 2.1) * 0.05;

      // Update dynamic solid sphere collider at chariot gondola center
      this.refs.collisionWorld.updateDynamicSphere(
        st.dynColliderIdx,
        this._p0.x,
        this._p0.y - 1.55,
        this._p0.z
      );
    }
  }

  /* =========================================================================
     3. TORE NG GINTONG SUSI — Newtonian Free-Fall, Eddy Brakes, Catch-Car & Cables
     ========================================================================= */
  private stepDropTower(dt: number, _t: number, _windNorm: number) {
    this.tReleasePulse = Math.max(0, this.tReleasePulse - dt * 3.8);
    const catchOff = this.refs.tower.catchCarOffset ?? 1.08;

    if (this.tPhase === 'BOARDING') {
      this.tPhaseTimer += dt;
      // Settle catch-car hydraulic suspension spring
      const springF = -48 * this.tRebound - 9.2 * this.tReboundVel;
      this.tReboundVel += springF * dt;
      this.tRebound += this.tReboundVel * dt;
      // Strict solid floor contact: never sinks below boarding deck
      if (this.tRebound < 0) {
        this.tRebound = 0;
        if (this.tReboundVel < 0) this.tReboundVel = -this.tReboundVel * 0.25;
      }

      this.tHeight = this.tYL + this.tRebound;
      this.tVelY = 0;
      this.tSpinVel = THREE.MathUtils.lerp(this.tSpinVel, 0, Math.min(1, dt * 4));
      this.tVertG = THREE.MathUtils.lerp(this.tVertG, 1.0, Math.min(1, dt * 8));

      // Decoupled catch-car descends smoothly and latches onto parked gondola before next ascent
      const dockY = this.tHeight + catchOff;
      const catchGap = this.tCatchY - dockY;
      if (catchGap > 0.015) {
        const descentRate = THREE.MathUtils.clamp(catchGap * 4.5, 1.4, 9.6);
        this.tCatchVelY = -descentRate;
        this.tCatchY = Math.max(dockY, this.tCatchY - descentRate * dt);
      } else {
        this.tCatchY = dockY;
        this.tCatchVelY = 0;
      }

      if (this.boardingHoldRide === 'gintongsusi') {
        this.tPhaseTimer = Math.min(this.tPhaseTimer, 3.85);
      }

      if (this.tPhaseTimer >= 4.6 && this.tCatchY <= dockY + 0.04) {
        this.tPhase = 'ASCENDING';
        this.tPhaseTimer = 0;
        this.tRebound = 0;
        this.tReboundVel = 0;
        this.tCatchY = this.tYL + catchOff;
      }
    } else if (this.tPhase === 'ASCENDING') {
      // Smooth hydraulic ease-in at bottom and ease-out approaching summit crown
      const distBottom = Math.max(0, this.tHeight - this.tYL);
      const distTop = Math.max(0, this.tYH - this.tHeight);
      const easeIn = THREE.MathUtils.clamp(distBottom / 2.2, 0.28, 1);
      const easeOut = THREE.MathUtils.clamp(distTop / 3.4, 0.22, 1);
      const targetClimb = 4.55 * Math.min(easeIn, easeOut);

      const prevV = this.tVelY;
      this.tVelY = THREE.MathUtils.lerp(this.tVelY, targetClimb, Math.min(1, dt * 5.5));
      const accel = (this.tVelY - prevV) / Math.max(dt, 1e-4);
      this.tHeight += this.tVelY * dt;
      this.tSpinVel = THREE.MathUtils.lerp(this.tSpinVel, 0.26, Math.min(1, dt * 2.5));
      this.tVertG = THREE.MathUtils.lerp(this.tVertG, 1.0 + accel / GRAVITY, Math.min(1, dt * 8));
      this.tCatchY = this.tHeight + catchOff;
      this.tCatchVelY = this.tVelY;

      // Solid upper crown stop buffer: never penetrates machinery catwalk
      if (this.tHeight >= this.tYH) {
        this.tHeight = this.tYH;
        this.tVelY = 0;
        this.tCatchY = this.tYH + catchOff;
        this.tCatchVelY = 0;
        this.tPhase = 'SUMMIT HOLD!';
        this.tPhaseTimer = 0;
      }
    } else if (this.tPhase === 'SUMMIT HOLD!') {
      this.tPhaseTimer += dt;
      this.tHeight = this.tYH;
      this.tVelY = 0;
      this.tCatchY = this.tYH + catchOff;
      this.tCatchVelY = 0;
      // Gently slow panoramic spin to heighten suspense
      this.tSpinVel = THREE.MathUtils.lerp(this.tSpinVel, 0.04, Math.min(1, dt * 2.2));
      this.tVertG = THREE.MathUtils.lerp(this.tVertG, 1.0, Math.min(1, dt * 10));

      if (this.tPhaseTimer >= 1.95) {
        this.tPhase = 'FREE-FALL DROP!';
        this.tPhaseTimer = 0;
        this.tDropElapsed = 0;
        this.tReleasePulse = 1.0; // Mechanical latch release jolt!
        this.tVelY = -0.6;
      }
    } else if (this.tPhase === 'FREE-FALL DROP!') {
      // True Newtonian gravitational free-fall (scaled cleanly to 28.4m visual drop height -> ~94 km/h)
      this.tDropElapsed += dt;
      const dropGrav = 16.4;
      this.tVelY -= dropGrav * dt;
      this.tHeight += this.tVelY * dt;
      this.tSpinVel = THREE.MathUtils.lerp(this.tSpinVel, 0.08, Math.min(1, dt * 2));
      this.tVertG = THREE.MathUtils.lerp(this.tVertG, 0.02, Math.min(1, dt * 14));

      // Catch-car holds at summit for 0.45s so separation is dramatic, then begins smooth retrieval descent
      if (this.tDropElapsed > 0.45) {
        const minSafeY = this.tHeight + catchOff + 0.65;
        if (this.tCatchY > minSafeY) {
          this.tCatchVelY = -9.2;
          this.tCatchY = Math.max(minSafeY, this.tCatchY - 9.2 * dt);
        } else {
          this.tCatchVelY = 0;
        }
      } else {
        this.tCatchVelY = 0;
      }

      if (this.tHeight <= this.tYBrake) {
        this.tPhase = 'MAGNETIC BRAKE';
        this.tPhaseTimer = 0;
      }
    } else {
      // MAGNETIC BRAKE: velocity-squared eddy-current braking pull-out (+3.4G peak)
      const remaining = Math.max(0.15, this.tHeight - this.tYL);
      const vDown = Math.max(0, -this.tVelY);
      // Required deceleration v² / (2d) blended with magnetic fin v² drag
      const reqDecel = (vDown * vDown) / (2 * remaining) + 3.2;
      const brakeAccel = THREE.MathUtils.clamp(reqDecel, 4.5, 36.0);
      this.tVelY = Math.min(-0.65, this.tVelY + brakeAccel * dt);
      this.tHeight += this.tVelY * dt;
      this.tSpinVel = THREE.MathUtils.lerp(this.tSpinVel, 0.02, Math.min(1, dt * 3));

      const pullG = THREE.MathUtils.clamp(1.0 + brakeAccel / GRAVITY, 1.1, 3.55);
      this.tVertG = THREE.MathUtils.lerp(this.tVertG, pullG, Math.min(1, dt * 10));

      // Catch-car continues smooth retrieval descent cleanly behind the braking gondola
      const minSafeY = this.tHeight + catchOff + 0.35;
      if (this.tCatchY > minSafeY) {
        this.tCatchVelY = -9.2;
        this.tCatchY = Math.max(minSafeY, this.tCatchY - 9.2 * dt);
      } else {
        this.tCatchVelY = 0;
      }

      // Solid catch-car bumper contact at boarding deck (strict non-interpenetration y >= yL)
      if (this.tHeight <= this.tYL) {
        const impactSpeed = Math.abs(this.tVelY);
        this.tHeight = this.tYL;
        this.tVelY = 0;
        this.tRebound = 0.0;
        // Convert residual momentum into a satisfying damped catch-car rebound upward
        this.tReboundVel = Math.min(1.65, impactSpeed * 0.42);
        this.tPhase = 'BOARDING';
        this.tPhaseTimer = 0;
      }
    }

    // Live Drop Tower actionIntensity:
    // 0.0 during BOARDING / ASCENDING / SUMMIT HOLD!, instant 1.0 spike on FREE-FALL DROP! (tVelY < 0),
    // and smooth fade back to 0.0 during MAGNETIC BRAKE at the bottom.
    if (this.tPhase === 'FREE-FALL DROP!' && this.tVelY < 0) {
      this.tActionIntensity = 1.0;
    } else if (this.tPhase === 'MAGNETIC BRAKE') {
      const brakeFrac = THREE.MathUtils.clamp(-this.tVelY / 17.5, 0, 1);
      this.tActionIntensity = THREE.MathUtils.lerp(
        this.tActionIntensity,
        brakeFrac * brakeFrac,
        Math.min(1, dt * 6.5)
      );
    } else {
      this.tActionIntensity = THREE.MathUtils.lerp(this.tActionIntensity, 0, Math.min(1, dt * 8.0));
      if (this.tActionIntensity < 0.005) this.tActionIntensity = 0;
    }

    this.tSpin += this.tSpinVel * dt;
    // Rotate overhead 0.38m-radius cable sheaves in physical lockstep with hoist catch-car travel
    this.tSheaveAngle += (this.tCatchVelY / 0.38) * dt;
  }

  private applyDropTowerTransforms(t: number, windNorm: number) {
    const tw = this.refs.tower;
    const catchOff = tw.catchCarOffset ?? 1.08;
    const sheaveY = tw.sheaveY ?? 35.15;
    let gy = this.tHeight;
    let cy = this.tCatchY;
    let pulseScale = 1.0;

    if (this.tPhase === 'SUMMIT HOLD!') {
      // Subtle wind micro-sway + cable tension tremor at 33m summit
      const sway = (0.025 + windNorm * 0.045) * Math.sin(t * (14 + windNorm * 8));
      gy += sway;
      cy += sway;
      pulseScale = 1.2 + 0.3 * Math.sin(t * 18);
    } else if (this.tPhase === 'FREE-FALL DROP!') {
      pulseScale = 1.38;
    }

    // Strict physical floor clamp
    gy = Math.max(this.tYL, Math.min(this.tYH + 0.08, gy));
    cy = Math.max(gy + catchOff, Math.min(this.tYH + catchOff + 0.08, cy));

    tw.h = gy;
    tw.v = Math.abs(this.tVelY) * 3.6;
    tw.lbl = this.tPhase;
    tw.gond.position.y = gy;
    tw.gond.rotation.y = this.tSpin;

    // Non-rotating inner guide carriage stays locked to the 4 vertical steel guide rails & brake fins
    if (tw.innerCarriage) {
      tw.innerCarriage.position.y = gy;
    }

    // Decoupled steel hoist catch-car + taut wire-rope hoist cables + spinning overhead sheaves
    if (tw.catchCar) {
      tw.catchCar.position.y = cy;
    }
    if (tw.cables && tw.cables.length > 0) {
      const cableBot = cy + 0.3;
      const cableLen = Math.max(0.2, sheaveY - cableBot);
      const cableMidY = (sheaveY + cableBot) * 0.5;
      for (let i = 0; i < tw.cables.length; i++) {
        tw.cables[i].position.y = cableMidY;
        tw.cables[i].scale.y = cableLen;
      }
    }
    if (tw.sheaves && tw.sheaves.length > 0) {
      for (let i = 0; i < tw.sheaves.length; i++) {
        tw.sheaves[i].rotation.z = this.tSheaveAngle;
      }
    }

    const baseBeaconSizes = [10.0, 7.6, 6.4];
    for (let i = 0; i < tw.beacons.length; i++) {
      const sc = (baseBeaconSizes[i] ?? 8.0) * pulseScale;
      tw.beacons[i].scale.set(sc, sc, 1);
    }

    // Sync solid gondola collider cylinder at world (23, gy, -38.5)
    this.refs.collisionWorld.updateDynamicCylinder(this.tColliderIdx, 23, gy, -38.5);
  }

  /* =========================================================================
     4. AGOS NG DIWATA RAPIDS — Buoyancy, Solid Rock Wall Bounce & Raft Collisions
     ========================================================================= */
  private stepDiwata(dt: number, t: number) {
    const curve = this.refs.diwata.curve;
    const n = this.dStates.length;
    const raftRadius = 1.44;
    const minRaftDist = raftRadius * 2.02; // 2.91m solid bumper contact distance

    const boulders = getDiwataRapidsBoulders();

    // Station dock-hold cycle synced to lead raft pulling alongside the NE Boarding Dock
    const d0 = this.dStates[0];
    if (d0) {
      const pastDock = forwardArcDelta(this.dStationU, d0.u);
      const distToDock = forwardArcDelta(d0.u, this.dStationU);
      if (pastDock > 0.22 && pastDock < 0.82) {
        this.dStationDone = false;
        if (this.dPhase === 'DISPATCHING') this.dPhase = 'RAPIDS FLOW';
      }

      const inDockApproach = !this.dStationDone && (distToDock < 0.095 || distToDock > 0.985);
      if (this.dPhase === 'BOARDING' && this.dStationTimer > 0) {
        if (this.boardingHoldRide === 'diwata') {
          this.dStationTimer = Math.max(this.dStationTimer, 0.55);
        } else {
          this.dStationTimer -= dt;
        }
        if (this.dStationTimer <= 0) {
          this.dStationDone = true;
          this.dPhase = 'DISPATCHING';
        }
      } else if (inDockApproach) {
        this.dPhase = 'BOARDING';
        if (d0.speed <= 0.18 || distToDock < 0.015) {
          this.dStationTimer = 4.8;
          d0.speed = 0;
        }
      }
    }
    const isDiwataDocked = this.dPhase === 'BOARDING' && this.dStationTimer > 0;
    const isDiwataBraking = this.dPhase === 'BOARDING' && this.dStationTimer <= 0;

    // A. Integrate individual raft river hydrodynamics, buoyancy & solid canyon bank/boulder collisions
    for (let i = 0; i < n; i++) {
      const st = this.dStates[i];
      st.bumpImpulse = Math.max(0, st.bumpImpulse - dt * 2.8);
      st.bankSplashCd = Math.max(0, st.bankSplashCd - dt);
      st.raftSplashCd = Math.max(0, st.raftSplashCd - dt);
      st.wakeSplashCd = Math.max(0, st.wakeSplashCd - dt);
      for (let bIdx = 0; bIdx < st.boulderSplashCd.length; bIdx++) {
        if (st.boulderSplashCd[bIdx] > 0) {
          st.boulderSplashCd[bIdx] = Math.max(0, st.boulderSplashCd[bIdx] - dt);
        }
      }

      curve.getPointAt(st.u, this._p0);
      curve.getTangentAt(st.u, this._t0).normalize();
      curve.getTangentAt(wrap01(st.u + 0.014), this._t1).normalize();
      this._r0.crossVectors(this._upRef, this._t0).normalize();

      // River channel width matches DiwataRapidsBuilder sculpted stone canyon banks identically
      const channelWidth = diwataChannelWidth(st.u);
      const halfW = channelWidth * 0.5;
      const constrictionBoost = THREE.MathUtils.clamp((5.3 - channelWidth) * 0.55, 0, 1.2);

      // Waterfall surge proximity
      let wfNear = 0;
      for (let w = 0; w < WATERFALLS.length; w++) {
        const d = Math.hypot(this._p0.x - WATERFALLS[w][0], this._p0.z - WATERFALLS[w][1]);
        wfNear = Math.max(wfNear, THREE.MathUtils.clamp(1 - d / 8.5, 0, 1));
      }

      // Slope- & constriction-driven current flow speed (m/s), with smooth dock stopping for boarding!
      const slopeBoost = Math.max(-0.8, -this._t0.y * 14.0);
      const targetFlow = (3.85 + slopeBoost + constrictionBoost + wfNear * 2.2) * st.speedBias;
      if (isDiwataDocked) {
        // Hold docked raft at 0 km/h and gently pause the conveyor rafts so they don't pile into the loading dock
        st.speed = i === 0 ? 0 : Math.max(0, st.speed - 4.8 * dt);
      } else if (isDiwataBraking) {
        st.speed = Math.max(0, st.speed - 4.2 * dt);
      } else {
        st.speed += (targetFlow - st.speed) * Math.min(1, dt * (this.dPhase === 'DISPATCHING' ? 1.8 : 2.4));
        st.speed = THREE.MathUtils.clamp(st.speed, 0.8, 8.8);
      }

      st.u = wrap01(st.u + (st.speed / this.dTrackLen) * dt);

      // Lateral centrifugal drift around bends pushes rafts toward outside canyon bank
      const ds = 0.014 * this.dTrackLen;
      this._curv.subVectors(this._t1, this._t0).divideScalar(Math.max(0.01, ds));
      const bendLatForce = -st.speed * st.speed * this._curv.dot(this._r0) * 0.55;
      const eddyPush = Math.sin(t * 2.3 + i * 1.9 + st.u * 18) * (0.65 + wfNear * 1.8);

      if (isDiwataDocked && i === 0) {
        // Hold docked raft steady beside the wooden boarding dock while guests step aboard
        st.latVel *= Math.exp(-8.0 * dt);
        st.latOffset = THREE.MathUtils.lerp(st.latOffset, -0.58, Math.min(1, dt * 4.0));
      } else {
        st.latVel += (bendLatForce + eddyPush - st.latVel * 1.65) * dt;
        st.latOffset += st.latVel * dt;
      }

      // SOLID CANYON WALL COLLISION LAW: elastic bank deflection + spin impulse + bank splash
      const maxLat = Math.max(0.45, halfW - raftRadius);
      if (st.latOffset > maxLat) {
        st.latOffset = maxLat;
        const impact = Math.abs(st.latVel);
        st.latVel = -Math.max(0.8, impact * 0.62);
        st.yawVel += (0.85 + st.speed * 0.22) * (1 + impact * 0.2);
        st.bumpImpulse = Math.min(1, st.bumpImpulse + 0.42 + impact * 0.18);
        if (st.bankSplashCd <= 0) {
          st.bankSplashCd = 0.24;
          this.emitDiwataSplash(
            this._p0.x + this._r0.x * halfW,
            this._p0.y + 0.16,
            this._p0.z + this._r0.z * halfW,
            -this._r0.x,
            0.7,
            -this._r0.z,
            THREE.MathUtils.clamp(0.55 + impact * 0.28 + st.speed * 0.06, 0.55, 1.35),
            'bank'
          );
        }
      } else if (st.latOffset < -maxLat) {
        st.latOffset = -maxLat;
        const impact = Math.abs(st.latVel);
        st.latVel = Math.max(0.8, impact * 0.62);
        st.yawVel -= (0.85 + st.speed * 0.22) * (1 + impact * 0.2);
        st.bumpImpulse = Math.min(1, st.bumpImpulse + 0.42 + impact * 0.18);
        if (st.bankSplashCd <= 0) {
          st.bankSplashCd = 0.24;
          this.emitDiwataSplash(
            this._p0.x - this._r0.x * halfW,
            this._p0.y + 0.16,
            this._p0.z - this._r0.z * halfW,
            this._r0.x,
            0.7,
            this._r0.z,
            THREE.MathUtils.clamp(0.55 + impact * 0.28 + st.speed * 0.06, 0.55, 1.35),
            'bank'
          );
        }
      }

      // Rotational yaw damping + turbulent river swirl (calm and steady when docked at boarding platform)
      if (isDiwataDocked && i === 0) {
        st.yawVel *= Math.exp(-7.5 * dt);
      } else {
        const eddyTorque = Math.sin(t * 1.8 + i * 2.4) * (0.4 + wfNear * 1.2);
        st.yawVel += (eddyTorque - st.yawVel * 0.72) * dt;
        st.yawVel = THREE.MathUtils.clamp(st.yawVel, -3.4, 3.4);
      }
      st.yaw += st.yawVel * dt;

      // Buoyant heave spring driven by standing river waves & waterfall splashes
      const turb = THREE.MathUtils.clamp(wfNear * 0.9 + constrictionBoost * 0.35 + st.bumpImpulse * 0.6, 0, 1);
      st.turbulence = THREE.MathUtils.lerp(st.turbulence, turb, Math.min(1, dt * 6));
      const waveTargetY =
        Math.sin(t * 3.6 + st.u * 26 + i * 1.4) * (0.08 + turb * 0.11) +
        Math.cos(t * 6.4 + i * 2.7) * (0.03 + turb * 0.06);
      const heaveAccel = (waveTargetY - st.heave) * 28 - st.heaveVel * 4.4;
      st.heaveVel += heaveAccel * dt;
      st.heave = THREE.MathUtils.clamp(st.heave + st.heaveVel * dt, -0.18, 0.26);

      // 2-axis wave tilt springs (pitch & roll)
      const targetPitch = -this._t0.y * 0.65 + Math.sin(t * 4.1 + i * 2.1) * (0.045 + turb * 0.085);
      const targetRoll = Math.cos(t * 3.3 + i * 1.7) * (0.055 + turb * 0.095) - st.latVel * 0.04;
      st.pitchVel += ((targetPitch - st.pitch) * 22 - st.pitchVel * 4.2) * dt;
      st.pitch = THREE.MathUtils.clamp(st.pitch + st.pitchVel * dt, -0.22, 0.22);
      st.rollVel += ((targetRoll - st.roll) * 22 - st.rollVel * 4.2) * dt;
      st.roll = THREE.MathUtils.clamp(st.roll + st.rollVel * dt, -0.24, 0.24);

      // Compute updated world position for boulder & raft-to-raft solid checks
      curve.getPointAt(st.u, this._p0);
      curve.getTangentAt(st.u, this._t0).normalize();
      this._r0.crossVectors(this._upRef, this._t0).normalize();
      st.worldPos.set(
        this._p0.x + this._r0.x * st.latOffset,
        this._p0.y + 0.24 + st.heave,
        this._p0.z + this._r0.z * st.latOffset
      );

      // SOLID RAPIDS BOULDER COLLISION & SPLASH DETECTION (14 bankside rapids boulders)
      for (let bIdx = 0; bIdx < boulders.length; bIdx++) {
        const b = boulders[bIdx];
        const dx = st.worldPos.x - b.x;
        const dz = st.worldPos.z - b.z;
        const contactDist = raftRadius + b.rad * 0.96;
        const sprayDist = contactDist + 0.36;
        const distSq = dx * dx + dz * dz;
        if (distSq >= sprayDist * sprayDist) continue;

        const dist = Math.sqrt(distSq) || 0.001;
        const nx = dx / dist;
        const nz = dz / dist;
        const isDirectHit = dist < contactDist;

        if (isDirectHit) {
          // Physically deflect the raft bumper away from the wet boulder surface
          const pen = contactDist - dist;
          const pushSign = -b.side;
          st.latOffset = THREE.MathUtils.clamp(
            st.latOffset + pushSign * (pen + 0.04),
            -maxLat,
            maxLat
          );
          const bounceSpd = Math.max(1.15, Math.abs(st.latVel) * 0.72 + st.speed * 0.14);
          st.latVel = pushSign * bounceSpd;
          st.yawVel = THREE.MathUtils.clamp(
            st.yawVel - b.side * (1.25 + st.speed * 0.18),
            -3.4,
            3.4
          );
          st.heaveVel += 0.75;
          st.bumpImpulse = Math.min(1, st.bumpImpulse + 0.65);

          st.worldPos.set(
            this._p0.x + this._r0.x * st.latOffset,
            this._p0.y + 0.24 + st.heave,
            this._p0.z + this._r0.z * st.latOffset
          );
        }

        if (st.boulderSplashCd[bIdx] <= 0) {
          st.boulderSplashCd[bIdx] = isDirectHit ? 0.26 : 0.38;
          const contactX = b.x + nx * b.rad * 0.92;
          const contactZ = b.z + nz * b.rad * 0.92;
          const splashInten = isDirectHit
            ? THREE.MathUtils.clamp(0.85 + st.speed * 0.1 + Math.abs(st.latVel) * 0.14, 0.85, 1.55)
            : THREE.MathUtils.clamp(0.5 + st.speed * 0.06, 0.5, 0.92);
          this.emitDiwataSplash(
            contactX,
            this._p0.y + 0.18,
            contactZ,
            nx,
            0.85,
            nz,
            splashInten,
            'boulder'
          );
        }
      }

      // Subtle bow-wake whitewater spray when surging fast or passing waterfall plunge zones
      if (st.wakeSplashCd <= 0 && (wfNear > 0.32 || st.speed > 5.1)) {
        st.wakeSplashCd = wfNear > 0.35 ? 0.14 : 0.24;
        const sideSign = ((i + Math.floor(t * 5)) % 2 === 0 ? 1 : -1) * 0.55;
        this.emitDiwataSplash(
          st.worldPos.x + this._t0.x * (raftRadius * 0.88) + this._r0.x * sideSign,
          this._p0.y + 0.12,
          st.worldPos.z + this._t0.z * (raftRadius * 0.88) + this._r0.z * sideSign,
          this._r0.x * sideSign + this._t0.x * 0.3,
          0.55,
          this._r0.z * sideSign + this._t0.z * 0.3,
          THREE.MathUtils.clamp(0.45 + wfNear * 0.55, 0.45, 1.0),
          'wake'
        );
      }
    }

    // B. SOLID RAFT-TO-RAFT ELASTIC BUMPER COLLISION LAW (Zero interpenetration!)
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = this.dStates[i];
        const b = this.dStates[j];
        const dx = b.worldPos.x - a.worldPos.x;
        const dz = b.worldPos.z - a.worldPos.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < minRaftDist * minRaftDist) {
          const dist = Math.sqrt(distSq) || 0.001;
          const overlap = minRaftDist - dist;

          // Determine which raft is ahead along the closed spline
          const aheadDelta = forwardArcDelta(a.u, b.u);
          const bIsAhead = aheadDelta < 0.5;
          const lead = bIsAhead ? b : a;
          const trail = bIsAhead ? a : b;

          // Push apart symmetrically along the river arc so bumpers never overlap
          const sepU = (overlap * 0.54) / this.dTrackLen;
          lead.u = wrap01(lead.u + sepU);
          trail.u = wrap01(trail.u - sepU);

          // Elastic 1D momentum transfer along channel (restitution e = 0.74)
          const vRel = Math.max(0, trail.speed - lead.speed);
          if (trail.speed > lead.speed) {
            const impulse = vRel * 0.87; // (1 + e) / 2
            trail.speed = Math.max(2.0, trail.speed - impulse);
            lead.speed = Math.min(8.8, lead.speed + impulse);
          } else {
            lead.speed = Math.min(8.8, lead.speed + 0.45);
            trail.speed = Math.max(2.0, trail.speed - 0.35);
          }

          // Lateral deflection + opposite spin kicks from inflatable rubber ring bounce
          const latSign = lead.latOffset >= trail.latOffset ? 1 : -1;
          lead.latVel += latSign * 0.9;
          trail.latVel -= latSign * 0.9;
          lead.yawVel += 1.4;
          trail.yawVel -= 1.4;
          lead.bumpImpulse = 1.0;
          trail.bumpImpulse = 1.0;

          if (lead.raftSplashCd <= 0 && trail.raftSplashCd <= 0) {
            lead.raftSplashCd = 0.28;
            trail.raftSplashCd = 0.28;
            const midX = (a.worldPos.x + b.worldPos.x) * 0.5;
            const midY = (a.worldPos.y + b.worldPos.y) * 0.5 - 0.06;
            const midZ = (a.worldPos.z + b.worldPos.z) * 0.5;
            this.emitDiwataSplash(
              midX,
              midY,
              midZ,
              -dz / dist,
              0.85,
              dx / dist,
              THREE.MathUtils.clamp(0.75 + vRel * 0.25, 0.75, 1.35),
              'raft'
            );
          }

          // Refresh world positions immediately after separation
          for (const rf of [lead, trail]) {
            curve.getPointAt(rf.u, this._p0);
            curve.getTangentAt(rf.u, this._t0).normalize();
            this._r0.crossVectors(this._upRef, this._t0).normalize();
            rf.worldPos.set(
              this._p0.x + this._r0.x * rf.latOffset,
              this._p0.y + 0.24 + rf.heave,
              this._p0.z + this._r0.z * rf.latOffset
            );
          }
        }
      }
    }
  }

  private applyDiwataTransforms() {
    const d = this.refs.diwata;
    d.p = this.dStates[0]?.u ?? 0;

    for (let i = 0; i < d.list.length; i++) {
      const it = d.list[i];
      const st = this.dStates[i];
      it.m.position.copy(st.worldPos);
      it.m.rotation.set(st.pitch, st.yaw, st.roll, 'YXZ');

      this.refs.collisionWorld.updateDynamicCylinder(
        st.dynColliderIdx,
        st.worldPos.x,
        st.worldPos.y + 0.45,
        st.worldPos.z
      );
    }
  }

  /* =========================================================================
     5. GRAND CAROUSEL — Rotational Inertia, Boarding Cycle & Floor-Clamped Cam
     ========================================================================= */
  private stepCarousel(dt: number) {
    const targetCruise = 0.52; // rad/s (~5.0 RPM)

    if (this.cPhase === 'BOARDING') {
      if (this.boardingHoldRide === 'carousel') {
        this.cPhaseTimer = Math.max(this.cPhaseTimer, 0.55);
      } else {
        this.cPhaseTimer -= dt;
      }
      this.cAngVel = 0;
      if (this.cPhaseTimer <= 0) {
        this.cPhase = 'SPINNING UP';
      }
    } else if (this.cPhase === 'SPINNING UP') {
      this.cAngVel += 0.22 * dt; // Smooth electric motor torque ramp (~2.4s)
      if (this.cAngVel >= targetCruise) {
        this.cAngVel = targetCruise;
        this.cPhase = 'CRUISING';
        this.cPhaseTimer = 14.5;
      }
    } else if (this.cPhase === 'CRUISING') {
      if (this.waitingFrontRide === 'carousel' && this.cPhaseTimer > 1.8) {
        // Begin braking promptly so a waiting player at #1 watches the carousel smoothly spin down and stop!
        this.cPhaseTimer = 1.8;
      }
      this.cPhaseTimer -= dt;
      this.cAngVel = THREE.MathUtils.lerp(this.cAngVel, targetCruise, Math.min(1, dt * 3));
      if (this.cPhaseTimer <= 0) {
        this.cPhase = 'BRAKING';
      }
    } else {
      // BRAKING: smooth friction + regenerative slowdown to complete stop
      this.cAngVel -= 0.22 * dt;
      if (this.cAngVel <= 0.005) {
        this.cAngVel = 0;
        this.cPhase = 'BOARDING';
        this.cPhaseTimer = 4.8;
      }
    }

    this.cAngle += this.cAngVel * dt;
    // Mechanical overhead gear cam turns proportionally to turntable angular velocity
    this.cCamPhase += this.cAngVel * 4.8 * dt;
  }

  private applyCarouselTransforms() {
    const c = this.refs.carousel;
    c.tt.rotation.y = this.cAngle;
    const ampScale = this.cAngVel <= 0.01 ? 0.02 : THREE.MathUtils.clamp(this.cAngVel / 0.52, 0.06, 1.0);

    for (let i = 0; i < c.riders.length; i++) {
      const r = c.riders[i];
      const wave = Math.sin(this.cCamPhase + r.ph);
      const lift = wave * 0.44 * ampScale;
      // Subtle forward/back galloping pitch linked to upward cam velocity
      const gallopVel = Math.cos(this.cCamPhase + r.ph) * ampScale;
      if (r.kind !== 'carriage') {
        // Strict solid floor clearance: creature mounts ride brass poles and never sink below deck
        r.m.position.y = Math.max(r.by - 0.34, r.by + lift);
        // Mythical creature mounts face local +X (galloping forward pitch)
        r.m.rotation.z = gallopVel * 0.065;
      } else {
        // Royal kalesa carriages stay grounded on their 4 wheels with gentle rocking pitch
        r.m.position.y = r.by;
        r.m.rotation.x = gallopVel * 0.025;
      }
    }
  }

  /* =========================================================================
     EXPRESSIVE SPRING-DAMPED RIDE POV CAMERA RIG & LIVE PHYSICS TELEMETRY
     ========================================================================= */
  public applyPovCamera(
    rideId: RideId,
    camera: THREE.PerspectiveCamera,
    telEl: HTMLElement | null,
    t: number,
    dt: number
  ) {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
    this.povTelThrottle += safeDt;
    const updateTel = Boolean(telEl) && this.povTelThrottle >= 0.075;
    if (updateTel) this.povTelThrottle = 0;

    let targetRoll = 0;
    let targetHeave = 0;
    let targetPitch = 0;
    let targetFov = 66;
    let targetShake = 0;

    if (rideId === 'bakunawa') {
      const b = this.refs.bakunawa;
      sampleFrame(b.f, this.bU, this._p0, this._t0, this._u0, this._r0);

      // Gentle G-force seat compression & lateral head lean
      targetHeave = THREE.MathUtils.clamp((1.0 - this.bVertG) * 0.065, -0.11, 0.11);
      targetRoll = THREE.MathUtils.clamp(-this.bLatG * 0.09, -0.13, 0.13);
      targetPitch = this.bPhase === 'MAG BRAKES' ? -0.05 : this.bPhase === 'LIFT CHAIN' ? 0.025 : 0;

      const speedNorm = THREE.MathUtils.clamp((this.bSpeed - 6) / 22, 0, 1);
      targetFov = 64 + speedNorm * 9.5;
      // Subtle rail feel & smooth lift-chain pulse
      targetShake =
        this.bPhase === 'LIFT CHAIN'
          ? 0.008 * Math.pow(Math.max(0, Math.sin(t * 26)), 4)
          : speedNorm * speedNorm * 0.015;

      this.stepPovSprings(safeDt, targetRoll, targetHeave, targetPitch, targetFov, targetShake);

      const shakeX = Math.sin(t * 53) * this.povShake;
      const shakeY = Math.cos(t * 67) * this.povShake;

      // Smooth look-ahead anticipation: blend forward tangent with actual track point ahead
      // so the rider's sightline glides naturally into drops, curves, the Eclipse Moon loop & dragon jaws
      sampleFrame(b.f, wrap01(this.bU + 0.032), this._p1, this._t1, this._u1, this._r1);

      camera.position
        .copy(this._p0)
        .addScaledVector(this._u0, 1.22 + this.povHeave + shakeY)
        .addScaledVector(this._t0, 0.32)
        .addScaledVector(this._r0, shakeX);

      this._look
        .copy(this._p0)
        .addScaledVector(this._t0, 11.0)
        .addScaledVector(this._u0, 0.8 + this.povPitch * 3.0);
      this._p1.addScaledVector(this._u1, 0.9);
      this._look.lerp(this._p1, 0.48);

      // Compute desired stabilized orientation quaternion with gentle G-force roll
      this._u1.lerpVectors(this._u0, this._u1, 0.28).normalize();
      this._q0.setFromAxisAngle(this._t0, this.povLeanRoll);
      this._u1.applyQuaternion(this._q0).normalize();
      this._m4.lookAt(camera.position, this._look, this._u1);
      this._q1.setFromRotationMatrix(this._m4);

      const needReset = this.povLastRide !== 'bakunawa' || t - this.povLastTime > 0.25;
      if (needReset) {
        this.povQuat.copy(this._q1);
      } else {
        this.povQuat.slerp(this._q1, 1 - Math.exp(-9.5 * safeDt));
      }
      this.povLastRide = 'bakunawa';
      this.povLastTime = t;
      camera.quaternion.copy(this.povQuat);

      if (updateTel && telEl) {
        telEl.textContent = `ALT ${this.bAlt.toFixed(1)}m · ${Math.round(this.bSpeed * 3.6)} km/h · ${this.bVertG.toFixed(1)}G · ${this.bPhase}`;
      }
    } else if (rideId === 'sarimanok') {
      const s0 = this.refs.sarimanok.list[0];
      const st0 = this.sStates[0];
      s0.sw.updateWorldMatrix(true, false);

      // Inertial head lag inside swinging suspended bird-chariot
      targetRoll = THREE.MathUtils.clamp(-st0.rollVel * 0.16, -0.14, 0.14);
      targetHeave = Math.sin(st0.wingPhase) * 0.025;
      targetPitch = THREE.MathUtils.clamp(-st0.pitch * 0.28, -0.08, 0.08);
      targetFov = 65 + THREE.MathUtils.clamp((st0.speed - 10) / 8, 0, 1) * 5.5;
      targetShake = 0.006 + Math.abs(st0.roll) * 0.012;

      this.stepPovSprings(safeDt, targetRoll, targetHeave, targetPitch, targetFov, targetShake);

      this._p0
        .set(Math.sin(t * 24) * this.povShake, -0.86 + this.povHeave, 0.22)
        .applyMatrix4(s0.sw.matrixWorld);
      this._look.set(0, -1.55 + this.povPitch * 4.5, 15.5).applyMatrix4(s0.sw.matrixWorld);
      this._u0.set(0, 1, 0).transformDirection(s0.sw.matrixWorld);
      this._t0.subVectors(this._look, this._p0).normalize();
      this._q0.setFromAxisAngle(this._t0, this.povLeanRoll);

      camera.position.copy(this._p0);
      camera.up.copy(this._u0).applyQuaternion(this._q0).normalize();
      camera.lookAt(this._look);

      if (updateTel && telEl) {
        const sLbl =
          this.sPhase === 'BOARDING'
            ? 'BOARDING SIDING'
            : this.sPhase === 'DIVERTING'
              ? 'SWITCHING TO SIDING'
              : this.sPhase === 'DISPATCHING'
                ? 'MERGING TO OVAL'
                : 'HIGH OVAL FLIGHT';
        telEl.textContent = `ALT ${this._p0.y.toFixed(1)}m · ${Math.round(st0.speed * 3.6)} km/h · BANK ${(
          st0.roll * 57.3
        ).toFixed(0)}° · ${sLbl}`;
      }
    } else if (rideId === 'gintongsusi') {
      const tw = this.refs.tower;
      tw.gond.updateWorldMatrix(true, false);

      // Zero-G float on drop, +3.4G seat compression on magnetic brakes, latch tremor at summit
      targetHeave = THREE.MathUtils.clamp((1.0 - this.tVertG) * 0.12, -0.2, 0.16);
      targetPitch =
        this.tPhase === 'FREE-FALL DROP!'
          ? -0.14
          : this.tPhase === 'MAGNETIC BRAKE'
            ? 0.08
            : 0;
      const dropSpeedNorm = THREE.MathUtils.clamp(Math.abs(this.tVelY) / 26, 0, 1);
      targetFov = 65 + (this.tPhase === 'FREE-FALL DROP!' ? dropSpeedNorm * 11 : 0);
      targetShake =
        this.tReleasePulse * 0.09 +
        (this.tPhase === 'FREE-FALL DROP!' ? 0.024 + dropSpeedNorm * 0.025 : 0) +
        (this.tPhase === 'MAGNETIC BRAKE' ? 0.018 : 0);

      this.stepPovSprings(safeDt, 0, targetHeave, targetPitch, targetFov, targetShake);

      const jx = Math.sin(t * 61) * this.povShake;
      const jy = Math.cos(t * 73) * this.povShake;

      this._p0.set(jx, 0.26 + this.povHeave + jy, 3.78).applyMatrix4(tw.gond.matrixWorld);
      this._look.set(0, -4.6 + this.povPitch * 12, 26).applyMatrix4(tw.gond.matrixWorld);

      camera.position.copy(this._p0);
      camera.up.set(0, 1, 0);
      camera.lookAt(this._look);

      if (updateTel && telEl) {
        telEl.textContent = `ALT ${tw.h.toFixed(1)}m · ${Math.round(tw.v)} km/h · ${this.tVertG.toFixed(1)}G · ${tw.lbl}`;
      }
    } else if (rideId === 'diwata') {
      const d = this.refs.diwata;
      const st0 = this.dStates[0];
      d.curve.getTangentAt(st0.u, this._t0).normalize();
      this._r0.crossVectors(this._upRef, this._t0).normalize();

      // Expressive wave pitch/roll jostle + solid bank-bounce / raft-bump impulse!
      targetRoll = THREE.MathUtils.clamp(st0.roll * 0.85, -0.22, 0.22);
      targetPitch = THREE.MathUtils.clamp(st0.pitch * 0.8, -0.18, 0.18);
      targetHeave = st0.heave * 0.95;
      targetFov = 65 + st0.turbulence * 4.5 + st0.bumpImpulse * 2.5;
      targetShake = 0.012 + st0.turbulence * 0.026 + st0.bumpImpulse * 0.055;

      this.stepPovSprings(safeDt, targetRoll, targetHeave, targetPitch, targetFov, targetShake);

      const jx = Math.sin(t * 43) * this.povShake;
      const jy = Math.cos(t * 51) * this.povShake;

      camera.position.set(
        st0.worldPos.x + this._r0.x * jx,
        st0.worldPos.y + 0.95 + this.povHeave + jy,
        st0.worldPos.z + this._r0.z * jx
      );
      this._look
        .copy(camera.position)
        .addScaledVector(this._t0, 11)
        .addScaledVector(this._upRef, this.povPitch * 5.0);

      this._q1.setFromAxisAngle(this._t0, this.povLeanRoll);
      camera.up.copy(this._upRef).applyQuaternion(this._q1).normalize();
      camera.lookAt(this._look);

      if (updateTel && telEl) {
        const flowLabel =
          st0.bumpImpulse > 0.35
            ? 'BANK BOUNCE!'
            : st0.turbulence > 0.45
              ? 'WHITEWATER SURGE'
              : 'RAPIDS FLOW';
        telEl.textContent = `ALT ${st0.worldPos.y.toFixed(1)}m · ${Math.round(st0.speed * 3.6)} km/h · ${flowLabel}`;
      }
    } else if (rideId === 'carousel') {
      const r0 = this.refs.carousel.riders[0];
      r0.m.updateWorldMatrix(true, false);

      const spinNorm = THREE.MathUtils.clamp(this.cAngVel / 0.52, 0, 1);
      targetRoll = -spinNorm * 0.036; // Gentle lean into the carousel turn
      targetHeave = Math.sin(this.cCamPhase + r0.ph) * 0.04 * spinNorm;
      targetPitch = Math.cos(this.cCamPhase + r0.ph) * 0.032 * spinNorm;
      targetFov = 64 + spinNorm * 2.5;

      this.stepPovSprings(safeDt, targetRoll, targetHeave, targetPitch, targetFov, 0);

      // Clear rider-eye vantage: cleanly above the golden rooster's crimson comb (y<=2.58) and
      // forward/outward of the vertical brass pole (x=0, z=0) across all gallop pitch angles,
      // while staying >1m below the canopy valance and framing the golden crest in the lower foreground.
      this._p0.set(0.24, 2.8 + this.povHeave, 0.18).applyMatrix4(r0.m.matrixWorld);
      this._look.set(9.2, 2.04 + this.povPitch * 2.9, -1.08).applyMatrix4(r0.m.matrixWorld);
      this._t0.subVectors(this._look, this._p0).normalize();
      this._q0.setFromAxisAngle(this._t0, this.povLeanRoll);

      camera.position.copy(this._p0);
      camera.up.copy(this._upRef).applyQuaternion(this._q0).normalize();
      camera.lookAt(this._look);
      this.povLastRide = 'carousel';
      this.povLastTime = t;

      if (updateTel && telEl) {
        const rpm = (this.cAngVel * 60) / (Math.PI * 2);
        telEl.textContent = `ALT ${this._p0.y.toFixed(1)}m · ${rpm.toFixed(1)} RPM · ${this.cPhase}`;
      }
    }

    // Apply smooth speed-reactive FOV only when changed meaningfully
    if (Math.abs(camera.fov - this.povFov) > 0.08) {
      camera.fov = this.povFov;
      camera.updateProjectionMatrix();
    }
  }

  private stepPovSprings(
    dt: number,
    targetRoll: number,
    targetHeave: number,
    targetPitch: number,
    targetFov: number,
    targetShake: number
  ) {
    // Critically-damped style springs for natural rider neck/seat compliance
    this.povLeanRollVel += ((targetRoll - this.povLeanRoll) * 42 - this.povLeanRollVel * 9.5) * dt;
    this.povLeanRoll = THREE.MathUtils.clamp(this.povLeanRoll + this.povLeanRollVel * dt, -0.26, 0.26);

    this.povHeaveVel += ((targetHeave - this.povHeave) * 55 - this.povHeaveVel * 11.0) * dt;
    this.povHeave = THREE.MathUtils.clamp(this.povHeave + this.povHeaveVel * dt, -0.24, 0.24);

    this.povPitchVel += ((targetPitch - this.povPitch) * 38 - this.povPitchVel * 9.0) * dt;
    this.povPitch = THREE.MathUtils.clamp(this.povPitch + this.povPitchVel * dt, -0.22, 0.22);

    this.povFov = THREE.MathUtils.lerp(this.povFov, targetFov, Math.min(1, dt * 4.5));
    this.povShake = THREE.MathUtils.lerp(this.povShake, targetShake, Math.min(1, dt * 12));
  }
}
