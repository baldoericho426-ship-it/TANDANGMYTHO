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
    bayOvalUs?: readonly [number, number, number, number];
    winchDropM?: number;
    list: {
      mt: THREE.Group;
      sw: THREE.Group;
      lWing: THREE.Group;
      rWing: THREE.Group;
      tail: THREE.Group;
      cableL?: THREE.Mesh;
      cableR?: THREE.Mesh;
      cableC?: THREE.Mesh;
      cableMat?: THREE.MeshStandardMaterial;
      drumL?: THREE.Object3D | null;
      drumR?: THREE.Object3D | null;
      wheels?: THREE.Object3D[];
      latchL?: THREE.Object3D | null;
      latchR?: THREE.Object3D | null;
      harnessL?: THREE.Object3D | null;
      harnessR?: THREE.Object3D | null;
      hangingFish?: THREE.Object3D | null;
      isV2?: boolean;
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
export type SarimanokPhase =
  | 'FLIGHT'
  | 'ALIGNING'
  | 'UNLOCKING'
  | 'LOWERING'
  | 'BOARDING'
  | 'SECURING'
  | 'HOISTING'
  | 'LOCKING';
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
  sarimanokWinchDropNorm: number;
  sarimanokWinchMoving: boolean;
  sarimanokAligning: boolean;
  sarimanokCradleClamped: boolean;
  sarimanokGatesOpen: boolean;
  sarimanokSecuring: boolean;
  diwataTurbulence: number;
  diwataBump: number;
  diwataSplashes: readonly DiwataSplashEvent[];
  diwataSplashCount: number;
  carouselSpinNorm: number;
  carouselAngle: number;
  carouselCamPhase: number;
  carouselStopped: boolean;
}

interface SarimanokState {
  u: number;
  bayIndex: number; // 0..3 dedicated overhead bay slot (West leader -> East tail)
  arrived: boolean; // True once aligned directly overhead of bayOvalUs[bayIndex]
  speed: number; // m/s
  roll: number;
  rollVel: number;
  pitch: number;
  pitchVel: number;
  lateralG: number;
  slopeY: number;
  wingPhase: number;
  wingFold: number; // 0 = full gliding spread, 1 = perched/folded neatly during vertical sky-winch boarding
  wheelAngle: number;
  fishRoll: number;
  fishRollVel: number;
  fishPitch: number;
  fishPitchVel: number;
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
  private bStationStopU = 0.012; // Computed precisely from track frames so all 5 cars center on platform gates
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

  // --- Sarimanok Glider & Synchronized 4-Bay Vertical Sky-Winch State ---
  private sTrackLen = 103;
  private sBayOvalUs: readonly [number, number, number, number] = [0.105, 0.074, 0.043, 0.012];
  private sWinchDropM = 9.35;
  private sWinchNorm = 0; // 0 = hoisted & locked at sky oval, 1 = docked in ground cradles
  private sWinchTimer = 0;
  private sWinchDrumAngle = 0;
  private sCableReelM = 0;
  private sLatchOpen = 0; // 0 = bogie jaws locked on collar, 1 = open for vertical hoist
  private sHarnessOpen = 0; // 0 = OTSR harnesses clamped on riders, 1 = lifted open for boarding
  private sBoardElapsed = 0;
  private sCradleClamped = false;
  private sGatesOpen = false;
  private sStates: SarimanokState[] = [];
  private sActionIntensity = 0.05;
  private sPhase: SarimanokPhase = 'FLIGHT';
  private sFlightTimer = 9.5; // High-oval synchronized flight timer before lining up & lowering
  private sStationTimer = 0;
  private walkSarimanokIdx = 0;

  // --- Drop Tower State ---
  private readonly tYL = 2.05; // Lowered to align seats cleanly 5cm above the 1.15m circular boarding terrace!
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
  private dStationU = 0.2; // Aligned dead-center with the Dual-Bay Wharf & Downstream Pneumatic Stopper!
  private dStationTimer = 0;
  private dStationDone = false;
  private dLapCount = 0; // Rafts complete 2 full laps before stopper lowers to dock!
  private dLapArmed = true;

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
    sarimanokWinchDropNorm: 0,
    sarimanokWinchMoving: false,
    sarimanokAligning: false,
    sarimanokCradleClamped: false,
    sarimanokGatesOpen: false,
    sarimanokSecuring: false,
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
    // Locate exact track spline u opposite the loading platform center (-57.1, 4.4, -5.0)
    // so Car #2 (middle of 5-car train) parks dead-center on the 5 animated station air-gates!
    let bestStationI = 0;
    let bestStationDistSq = Infinity;
    for (let i = 0; i < refs.bakunawa.f.n; i++) {
      const pt = pts[i];
      if (pt.x < -55.0 && pt.y < 5.6 && pt.z > -10.5 && pt.z < 0.5) {
        const dSq = (pt.z + 5.0) * (pt.z + 5.0) + (pt.x + 57.1) * (pt.x + 57.1);
        if (dSq < bestStationDistSq) {
          bestStationDistSq = dSq;
          bestStationI = i;
        }
      }
    }
    const stationCenterU = bestStationI / refs.bakunawa.f.n;
    // Lead car parks 1.75 car-lengths ahead of platform center so all 5 cars align squarely along the flat platform
    this.bStationStopU = wrap01(stationCenterU + 1.75 * this.bCarSpacingU);
    for (let c = 0; c < refs.bakunawa.cars.length; c++) {
      this.bCarColliderIds.push(refs.collisionWorld.allocDynamicSphere(1.12));
    }

    // 2. Measure Sarimanok pure continuous high sky-oval & spawn 4 birds with generous spacing
    this.sTrackLen = Math.max(50, refs.sarimanok.curve.getLength());
    this.sBayOvalUs = refs.sarimanok.bayOvalUs ?? [0.125, 0.082, 0.039, 0.996];
    this.sWinchDropM = refs.sarimanok.winchDropM ?? 9.35;
    const flockSpacingU = 6.8 / this.sTrackLen;
    refs.sarimanok.list.forEach((_item, i) => {
      const startU = wrap01(this.sBayOvalUs[0] + 0.16 - i * flockSpacingU);
      this.sStates.push({
        u: startU,
        bayIndex: i,
        arrived: false,
        speed: 11.4,
        roll: 0,
        rollVel: 0,
        pitch: 0,
        pitchVel: 0,
        lateralG: 0,
        slopeY: 0,
        wingPhase: i * 1.35,
        wingFold: 0,
        wheelAngle: i * 0.7,
        fishRoll: 0,
        fishRollVel: 0,
        fishPitch: 0,
        fishPitchVel: 0,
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
      const railY = this.refs.sarimanok.list[this.walkSarimanokIdx]?.mt.position.y ?? 12.6;
      const dropY = this.sWinchNorm * this.sWinchDropM;
      const label = stopped
        ? 'STOPPED · BOARDING'
        : this.sPhase === 'UNLOCKING'
          ? 'RELEASING RAIL LOCKS'
          : this.sPhase === 'LOWERING'
            ? 'SKY-WINCH DESCENDING'
            : this.sPhase === 'SECURING'
              ? 'LOCKING HARNESSES'
              : this.sPhase === 'HOISTING'
                ? 'SKY-WINCH ASCENDING'
                : this.sPhase === 'LOCKING'
                  ? 'ENGAGING RAIL LOCKS'
                  : this.sPhase === 'ALIGNING'
                    ? 'LINING UP OVER BAYS'
                    : s0 && Math.abs(s0.roll) > 0.22
                      ? 'SKY BANKING'
                      : 'HIGH OVAL FLIGHT';
      return {
        isBoardingNow: this.sPhase === 'BOARDING',
        isStoppedAtStation: stopped,
        phaseLabel: label,
        speedKmh: Math.round((s0?.speed ?? 0) * 3.6),
        altitudeM: Number(Math.max(1.2, railY - dropY - 1.9).toFixed(1)),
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
    this._snapshot.sarimanokWinchDropNorm = this.sWinchNorm;
    this._snapshot.sarimanokWinchMoving =
      this.sPhase === 'UNLOCKING' ||
      this.sPhase === 'LOWERING' ||
      this.sPhase === 'SECURING' ||
      this.sPhase === 'HOISTING' ||
      this.sPhase === 'LOCKING';
    this._snapshot.sarimanokAligning = this.sPhase === 'ALIGNING';
    this._snapshot.sarimanokCradleClamped = this.sCradleClamped;
    this._snapshot.sarimanokGatesOpen = this.sGatesOpen;
    this._snapshot.sarimanokSecuring = this.sPhase === 'SECURING';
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

    const distToStopU = forwardArcDelta(this.bU, this.bStationStopU);
    const distToStopM = distToStopU * this.bTrackLen;
    const inStationApproach = !this.bStationDone && (distToStopU < 0.052 || distToStopU > 0.996);
    const inBrakeZone = this.bU >= 0.92 && this.bU < 0.975 && !inStationApproach;
    const inLiftZone = this.bU < 0.184 && !inStationApproach;

    let accel = 0;

    if (inStationApproach) {
      if (this.bStationTimer <= 0) {
        // Precision drive-tire station braking: brings all 5 cars to a dead-centered stop at bStationStopU!
        const stopReached = distToStopM <= 0.18 || distToStopU > 0.996;
        if (stopReached) {
          this.bU = this.bStationStopU;
          this.bSpeed = 0;
          this.bPhase = 'BOARDING';
          this.bStationTimer = 5.2; // Realistic offloading + onboarding stop while air-gates & harnesses open!
        } else {
          const desiredV = Math.min(4.6, Math.max(0.55, Math.sqrt(2.0 * 2.2 * distToStopM)));
          const prevV = this.bSpeed;
          this.bSpeed = THREE.MathUtils.lerp(this.bSpeed, desiredV, Math.min(1, dt * 6.5));
          accel = (this.bSpeed - prevV) / Math.max(dt, 1e-4);
          this.bPhase = distToStopM < 2.2 ? 'BOARDING' : 'MAG BRAKES';
        }
      } else {
        this.bU = this.bStationStopU;
        this.bSpeed = 0;
        this.bPhase = 'BOARDING';
        if (this.boardingHoldRide === 'bakunawa') {
          this.bStationTimer = Math.max(this.bStationTimer, 0.55);
        } else {
          this.bStationTimer -= dt;
        }
        if (this.bStationTimer <= 0) {
          this.bStationDone = true;
          this.bSpeed = 2.6; // Drive-tire dispatch smoothly onto lift chain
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
     2. LIPAD NG SARIMANOK — Pure High Oval Flock + Synchronized 4-Bay Sky-Winch
     ========================================================================= */
  private stepSarimanok(dt: number, t: number, windNorm: number) {
    const ovalCurve = this.refs.sarimanok.curve;
    const n = this.sStates.length;
    const armLen = 1.85;
    const winchDur = 3.5; // Smooth 3.5s C2 smootherstep descent & hoist (9.35m travel)
    const unlockDur = 0.50; // Overhead BogieLatch_L/R release
    const secureDur = 1.05; // Pre-hoist safety interlock: gates/bridges close -> harnesses clamp -> cradles release!
    const lockDur = 0.40; // Overhead BogieLatch_L/R clamp engagement
    const drumRadius = 0.078;

    // 1. Synchronized 8-Stage Mechanical Cycle:
    //    FLIGHT -> ALIGNING -> UNLOCKING -> LOWERING -> BOARDING -> SECURING -> HOISTING -> LOCKING -> FLIGHT
    let wantLatchOpen = 0;
    let wantHarnessOpen = 0;

    if (this.sPhase === 'FLIGHT') {
      this.sWinchNorm = 0;
      this.sCradleClamped = false;
      this.sGatesOpen = false;
      wantLatchOpen = 0;
      wantHarnessOpen = 0;
      if (this.waitingFrontRide === 'sarimanok' && this.sFlightTimer > 1.2) {
        this.sFlightTimer = 1.2;
      }
      this.sFlightTimer -= dt;
      const lead = this.sStates[0];
      const leadDistToBay0M = lead
        ? forwardArcDelta(lead.u, this.sBayOvalUs[0]) * this.sTrackLen
        : 50;
      // Trigger ALIGNING once flight timer completes AND lead bird has >= 18m of smooth braking runway!
      if (this.sFlightTimer <= 0 && leadDistToBay0M >= 18.0) {
        this.sPhase = 'ALIGNING';
        for (let i = 0; i < n; i++) {
          this.sStates[i].arrived = false;
        }
      }
    } else if (this.sPhase === 'ALIGNING') {
      this.sWinchNorm = 0;
      this.sCradleClamped = false;
      this.sGatesOpen = false;
      wantLatchOpen = 0;
      wantHarnessOpen = 0;
      const allAligned = this.sStates.every((st) => st.arrived && st.speed <= 0.05);
      if (allAligned) {
        this.sPhase = 'UNLOCKING';
        this.sWinchTimer = 0;
      }
    } else if (this.sPhase === 'UNLOCKING') {
      this.sWinchNorm = 0;
      this.sCradleClamped = false;
      this.sGatesOpen = false;
      wantLatchOpen = 1;
      wantHarnessOpen = 0;
      this.sWinchTimer += dt;
      if (this.sWinchTimer >= unlockDur) {
        this.sPhase = 'LOWERING';
        this.sWinchTimer = 0;
      }
    } else if (this.sPhase === 'LOWERING') {
      this.sCradleClamped = false;
      this.sGatesOpen = false;
      wantLatchOpen = 1;
      wantHarnessOpen = 0;
      this.sWinchTimer += dt;
      const p = THREE.MathUtils.clamp(this.sWinchTimer / winchDur, 0, 1);
      const nextNorm = p * p * p * (p * (p * 6 - 15) + 10);
      const deltaDropM = (nextNorm - this.sWinchNorm) * this.sWinchDropM;
      this.sWinchNorm = nextNorm;
      this.sWinchDrumAngle += deltaDropM / drumRadius;
      this.sCableReelM += deltaDropM;
      if (p >= 1) {
        this.sWinchNorm = 1;
        this.sPhase = 'BOARDING';
        this.sStationTimer = 5.8;
        this.sBoardElapsed = 0;
      }
    } else if (this.sPhase === 'BOARDING') {
      this.sWinchNorm = 1;
      wantLatchOpen = 1;
      this.sBoardElapsed += dt;
      // Realistic staged touchdown offloading:
      // 0.00s: Hydraulic V-cradle arms immediately close to lock the forged-gold skids dead-still!
      this.sCradleClamped = true;
      // 0.25s: Once cradles verify skid lock, load bridges extend, air-gates open, and OTSR harnesses lift!
      const unlockedForGuests = this.sBoardElapsed >= 0.25;
      this.sGatesOpen = unlockedForGuests;
      wantHarnessOpen = unlockedForGuests ? 1 : 0;

      if (this.boardingHoldRide === 'sarimanok') {
        this.sStationTimer = Math.max(this.sStationTimer, 0.55);
      } else {
        this.sStationTimer -= dt;
      }
      if (this.sStationTimer <= 0) {
        this.sPhase = 'SECURING';
        this.sWinchTimer = 0;
      }
    } else if (this.sPhase === 'SECURING') {
      // Pre-Hoist Dispatch Safety Interlock (1.05s):
      // First 0.55s: air-gates swing shut, load bridges retract, Class-5 OTSR harnesses clamp down!
      // Final 0.50s: hydraulic V-cradle stabilizer arms release outward to clear skids BEFORE hoist!
      this.sWinchNorm = 1;
      wantLatchOpen = 1;
      this.sGatesOpen = false;
      wantHarnessOpen = 0;
      this.sWinchTimer += dt;
      this.sCradleClamped = this.sWinchTimer < 0.55;
      if (this.sWinchTimer >= secureDur) {
        this.sPhase = 'HOISTING';
        this.sWinchTimer = 0;
      }
    } else if (this.sPhase === 'HOISTING') {
      // HOISTING: simultaneously wind all 4 gliders smoothly back into overhead rail bogie locks!
      this.sCradleClamped = false;
      this.sGatesOpen = false;
      wantLatchOpen = 1;
      wantHarnessOpen = 0;
      this.sWinchTimer += dt;
      const p = THREE.MathUtils.clamp(this.sWinchTimer / winchDur, 0, 1);
      const nextNorm = 1 - p * p * p * (p * (p * 6 - 15) + 10);
      const deltaDropM = (nextNorm - this.sWinchNorm) * this.sWinchDropM;
      this.sWinchNorm = nextNorm;
      this.sWinchDrumAngle += deltaDropM / drumRadius;
      this.sCableReelM += deltaDropM;
      if (p >= 1) {
        this.sWinchNorm = 0;
        this.sPhase = 'LOCKING';
        this.sWinchTimer = 0;
      }
    } else {
      // LOCKING: engage mechanical overhead BogieLatch_L/R jaws firmly onto chariot docking collar!
      this.sWinchNorm = 0;
      this.sCradleClamped = false;
      this.sGatesOpen = false;
      wantLatchOpen = 0;
      wantHarnessOpen = 0;
      this.sWinchTimer += dt;
      if (this.sWinchTimer >= lockDur) {
        this.sPhase = 'FLIGHT';
        this.sFlightTimer = 13.5;
        for (let i = 0; i < n; i++) {
          this.sStates[i].arrived = false;
        }
      }
    }

    this.sLatchOpen = THREE.MathUtils.damp(this.sLatchOpen, wantLatchOpen, 14.0, dt);
    this.sHarnessOpen = THREE.MathUtils.damp(this.sHarnessOpen, wantHarnessOpen, 8.5, dt);

    const isVerticallyDockedOrMoving =
      this.sPhase === 'UNLOCKING' ||
      this.sPhase === 'LOWERING' ||
      this.sPhase === 'BOARDING' ||
      this.sPhase === 'SECURING' ||
      this.sPhase === 'HOISTING' ||
      this.sPhase === 'LOCKING';

    // 2. Step each of the 4 Sarimanok Rooster Gliders in synchronized sky-flock formation
    for (let i = 0; i < n; i++) {
      const st = this.sStates[i];
      const prevSpeed = st.speed;
      const bayIdx = THREE.MathUtils.clamp(st.bayIndex, 0, 3);
      const targetBayU = this.sBayOvalUs[bayIdx];
      let inStabilizer = isVerticallyDockedOrMoving;

      if (isVerticallyDockedOrMoving) {
        // Locked dead-still directly overhead of assigned ground boarding cradle
        st.u = targetBayU;
        st.speed = 0;
        st.arrived = true;
      } else if (this.sPhase === 'ALIGNING') {
        if (st.arrived) {
          st.u = targetBayU;
          st.speed = 0;
          inStabilizer = true;
        } else {
          const distToBayU = forwardArcDelta(st.u, targetBayU);
          const distToBayM = distToBayU * this.sTrackLen;
          if (distToBayM <= 0.1) {
            st.u = targetBayU;
            st.speed = 0;
            st.arrived = true;
            inStabilizer = true;
          } else {
            // Feather-soft curve-aware approach & synchronous braking right into Bays 1–4!
            ovalCurve.getTangentAt(st.u, this._t0).normalize();
            ovalCurve.getTangentAt(wrap01(st.u + 0.022), this._t1).normalize();
            const turnAngle = Math.acos(THREE.MathUtils.clamp(this._t0.dot(this._t1), -1, 1));
            const ovalCurv = turnAngle / Math.max(0.2, 0.022 * this.sTrackLen);
            const turnEase = THREE.MathUtils.clamp((ovalCurv - 0.05) / 0.14, 0, 1);
            const cruiseCap = THREE.MathUtils.lerp(11.6, 8.8, turnEase * turnEase * (3 - 2 * turnEase));

            let targetSpeed = Math.min(cruiseCap, Math.max(0.75, Math.sqrt(2 * 1.95 * distToBayM)));

            // Deadlock-free flock headway: safeGapM stays strictly <= (bayGapM - 0.45m) so when
            // bird (i-1) parks at bayOvalUs[i-1], bird i always glides cleanly into bayOvalUs[i]!
            if (i > 0) {
              const ahead = this.sStates[i - 1];
              const gapM = forwardArcDelta(st.u, ahead.u) * this.sTrackLen;
              const bayGapM = forwardArcDelta(targetBayU, this.sBayOvalUs[i - 1]) * this.sTrackLen;
              const safeGapM = Math.min(3.85, Math.max(2.5, bayGapM - 0.45));
              if (gapM < safeGapM + 4.8) {
                const headwayV =
                  gapM <= safeGapM + 0.04
                    ? ahead.speed
                    : Math.min(
                        ahead.speed + (gapM - safeGapM) * 1.45,
                        Math.sqrt(2 * 2.1 * (gapM - safeGapM)) + ahead.speed * 0.9
                      );
                targetSpeed = Math.min(targetSpeed, Math.max(0, headwayV));
              }
            }

            const maxRate = targetSpeed < st.speed ? 3.8 : 2.8;
            st.speed = THREE.MathUtils.clamp(
              st.speed + THREE.MathUtils.clamp(targetSpeed - st.speed, -maxRate * dt, maxRate * dt),
              0,
              13.5
            );

            let du = (st.speed / this.sTrackLen) * dt;
            if (du >= distToBayU) {
              st.u = targetBayU;
              st.speed = 0;
              st.arrived = true;
              inStabilizer = true;
            } else {
              // Hard anti-collision clamp strictly below bayGapM so it NEVER blocks bay arrival
              if (i > 0) {
                const ahead = this.sStates[i - 1];
                const gapM = forwardArcDelta(st.u, ahead.u) * this.sTrackLen;
                const bayGapM = forwardArcDelta(targetBayU, this.sBayOvalUs[i - 1]) * this.sTrackLen;
                const hardGapM = Math.min(3.7, Math.max(2.4, bayGapM - 0.55));
                if (gapM < hardGapM + 0.1 && du * this.sTrackLen > Math.max(0, gapM - hardGapM)) {
                  du = Math.max(0, (gapM - hardGapM) / this.sTrackLen);
                  st.speed = Math.min(st.speed, ahead.speed);
                }
              }
              st.u = wrap01(st.u + du);
              inStabilizer = distToBayM < 5.5;
            }
          }
        }
      } else {
        // --- FLIGHT: Spacious 4-Bird Sky-Flock Soaring Around the Pure High Oval ---
        ovalCurve.getTangentAt(st.u, this._t0).normalize();
        ovalCurve.getTangentAt(wrap01(st.u + 0.022), this._t1).normalize();
        const turnAngle = Math.acos(THREE.MathUtils.clamp(this._t0.dot(this._t1), -1, 1));
        const ovalCurv = turnAngle / Math.max(0.2, 0.022 * this.sTrackLen);
        const turnEase = THREE.MathUtils.clamp((ovalCurv - 0.05) / 0.14, 0, 1);
        const baseFlightSpeed = THREE.MathUtils.lerp(12.2, 9.4, turnEase * turnEase * (3 - 2 * turnEase));
        let targetSpeed = baseFlightSpeed - this._t0.y * 3.4;

        // Follower birds smoothly maintain a spacious 6.80m gap behind the bird ahead in flight!
        if (i > 0) {
          const ahead = this.sStates[i - 1];
          const gapM = forwardArcDelta(st.u, ahead.u) * this.sTrackLen;
          const desiredGapM = 6.8;
          const gapErr = gapM - desiredGapM;
          targetSpeed = THREE.MathUtils.clamp(ahead.speed + gapErr * 1.15, 0, 14.4);
        }

        const maxAccel = 3.2;
        const maxDecel = 3.4;
        const dv = THREE.MathUtils.clamp(
          (targetSpeed - st.speed) * Math.min(1, dt * 3.6),
          -maxDecel * dt,
          maxAccel * dt
        );
        st.speed = THREE.MathUtils.clamp(st.speed + dv, 0, 14.4);

        let du = (st.speed / this.sTrackLen) * dt;
        if (i > 0) {
          const gapM = forwardArcDelta(st.u, this.sStates[i - 1].u) * this.sTrackLen;
          if (gapM < 4.4 && du * this.sTrackLen > Math.max(0, gapM - 4.2)) {
            du = Math.max(0, (gapM - 4.2) / this.sTrackLen);
            st.speed = Math.min(st.speed, this.sStates[i - 1].speed);
          }
        }
        st.u = wrap01(st.u + du);
      }

      const longAccel = (st.speed - prevSpeed) / Math.max(dt, 1e-4);

      // Sample curvature & lateral centripetal acceleration on the pure sky-oval
      const uA = wrap01(st.u);
      const uB = wrap01(st.u + 0.008);
      ovalCurve.getTangentAt(uA, this._t0).normalize();
      ovalCurve.getTangentAt(uB, this._t1).normalize();
      this._r0.crossVectors(this._upRef, this._t0).normalize();

      const ds = Math.max(0.05, 0.008 * this.sTrackLen);
      this._curv.subVectors(this._t1, this._t0).divideScalar(ds);
      const aLat = st.speed * st.speed * this._curv.dot(this._r0);
      st.lateralG = aLat / GRAVITY;

      const windScale = inStabilizer ? 0.0 : 1.0;
      const windGust =
        windScale *
        (0.4 + windNorm * 2.0) *
        (Math.sin(t * (1.7 + windNorm * 1.1) + i * 2.1) * 0.65 +
          Math.sin(t * 3.9 + i * 1.3) * 0.35);

      // 2nd-order damped pendulum banking: dead-level on hoist cables, silky gliding banks on turns!
      const rollDamp = inStabilizer ? 11.5 : 3.05;
      const stabTorque = inStabilizer ? -28.0 * st.roll : 0;
      const rollTorque =
        (-aLat * Math.cos(st.roll) * 0.78 + windGust * 0.52 - GRAVITY * Math.sin(st.roll)) /
          armLen +
        stabTorque -
        rollDamp * st.rollVel;
      st.rollVel += rollTorque * dt;
      st.roll += st.rollVel * dt;

      const maxRoll = inStabilizer ? 0.025 : 0.46;
      if (st.roll > maxRoll) {
        st.roll = maxRoll;
        if (st.rollVel > 0) st.rollVel = -st.rollVel * 0.25;
      } else if (st.roll < -maxRoll) {
        st.roll = -maxRoll;
        if (st.rollVel < 0) st.rollVel = -st.rollVel * 0.25;
      }

      const pitchStab = inStabilizer ? -22.0 * st.pitch : 0;
      const pitchTorque =
        (longAccel * 0.26 - GRAVITY * Math.sin(st.pitch) * 1.35) / armLen +
        pitchStab -
        (inStabilizer ? 9.5 : 3.2) * st.pitchVel;
      st.pitchVel += pitchTorque * dt;
      st.pitch += st.pitchVel * dt;

      const maxPitch = inStabilizer ? 0.025 : 0.19;
      if (st.pitch > maxPitch) {
        st.pitch = maxPitch;
        if (st.pitchVel > 0) st.pitchVel = -st.pitchVel * 0.22;
      } else if (st.pitch < -maxPitch) {
        st.pitch = -maxPitch;
        if (st.pitchVel < 0) st.pitchVel = -st.pitchVel * 0.22;
      }

      st.slopeY = this._t0.y;

      // Fold wings smoothly during unlocking/descent/boarding/securing & unfold gracefully near top hoist lock!
      const wantFold =
        this.sPhase === 'UNLOCKING' ||
        this.sPhase === 'LOWERING' ||
        this.sPhase === 'BOARDING' ||
        this.sPhase === 'SECURING' ||
        (this.sPhase === 'HOISTING' && this.sWinchNorm > 0.35) ||
        (this.sPhase === 'ALIGNING' && st.arrived);
      st.wingFold = THREE.MathUtils.damp(st.wingFold, wantFold ? 1.0 : 0.0, 4.4, dt);

      const wingFreq =
        inStabilizer || st.speed < 0.5
          ? 0.55
          : 2.15 + (st.speed / 12.0) * 1.25 + Math.abs(st.roll) * 1.6;
      st.wingPhase += wingFreq * dt;

      // True mechanical rail bogie road-wheel spin (r = 0.088m!)
      st.wheelAngle += (st.speed / 0.088) * dt;

      // Dynamic 2nd-order dangling ceremonial fish pendulum (Hanging_Fish held in beak!)
      const fishTargetRoll = -st.roll * 0.72 + Math.sin(t * 2.8 + i * 1.9) * (0.04 + st.speed * 0.008);
      const fishTargetPitch =
        THREE.MathUtils.clamp(st.speed * 0.028 - st.pitch * 0.55, -0.18, 0.42) +
        Math.cos(t * 3.4 + i * 1.3) * 0.035;
      st.fishRollVel += ((fishTargetRoll - st.fishRoll) * 26.0 - st.fishRollVel * 4.5) * dt;
      st.fishRoll = THREE.MathUtils.clamp(st.fishRoll + st.fishRollVel * dt, -0.62, 0.62);
      st.fishPitchVel += ((fishTargetPitch - st.fishPitch) * 28.0 - st.fishPitchVel * 4.8) * dt;
      st.fishPitch = THREE.MathUtils.clamp(st.fishPitch + st.fishPitchVel * dt, -0.32, 0.55);
    }

    // Live actionIntensity (0.05 boarding/hoisting -> 1.0 soaring high oval turns)
    const lead = this.sStates[0];
    if (lead) {
      let targetSAction = 0.05;
      if (this.sPhase === 'FLIGHT') {
        const speedBoost = THREE.MathUtils.clamp((lead.speed - 9.2) / 4.8, 0, 1);
        const bankBoost = THREE.MathUtils.clamp(
          (Math.max(Math.abs(lead.roll) / 0.42, Math.abs(lead.lateralG) / 0.58) - 0.25) / 0.65,
          0,
          1
        );
        targetSAction = 0.12 + Math.max(speedBoost * 0.75, bankBoost) * 0.88;
      } else if (this.sPhase === 'LOWERING' || this.sPhase === 'HOISTING') {
        targetSAction = 0.14;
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
    const dropM = this.sWinchNorm * this.sWinchDropM;
    const showCables = dropM > 0.03;
    const cableLen = dropM + 0.16;
    const cableMidY = -0.34 - cableLen * 0.5;
    // Subtle damped cable micro-sway while suspended mid-air on cables (zeroed cleanly at dock/top!)
    const midAirEnvelope = Math.sin(this.sWinchNorm * Math.PI);
    const cableSwayActive =
      (this.sPhase === 'LOWERING' || this.sPhase === 'HOISTING') ? midAirEnvelope : 0;

    for (let i = 0; i < s.list.length; i++) {
      const it = s.list[i];
      const st = this.sStates[i];
      s.curve.getPointAt(st.u, this._p0);
      s.curve.getTangentAt(st.u, this._t0).normalize();
      this._r0.crossVectors(this._upRef, this._t0).normalize();
      this._u0.crossVectors(this._t0, this._r0).normalize();
      this._m4.makeBasis(this._r0, this._u0, this._t0);
      this._q0.setFromRotationMatrix(this._m4);

      if (!st.hasQuat) {
        st.smoothQuat.copy(this._q0);
        st.hasQuat = true;
      } else {
        st.smoothQuat.slerp(this._q0, orientAlpha);
      }

      it.mt.position.copy(this._p0);
      it.mt.quaternion.copy(st.smoothQuat);

      // Lower & hoist the swinging Sarimanok glider straight down on taut braided steel hoist cables!
      const swayRoll = cableSwayActive * Math.sin(t * 2.4 + i * 1.4) * 0.018;
      const swayPitch = cableSwayActive * Math.cos(t * 2.1 + i * 1.1) * 0.012;
      it.sw.position.y = -0.34 - dropM;
      it.sw.rotation.z = st.roll + swayRoll;
      it.sw.rotation.x = st.pitch + swayPitch;

      if (it.cableL) {
        it.cableL.visible = showCables;
        if (showCables) {
          it.cableL.scale.y = cableLen;
          it.cableL.position.y = cableMidY;
        }
      }
      if (it.cableR) {
        it.cableR.visible = showCables;
        if (showCables) {
          it.cableR.scale.y = cableLen;
          it.cableR.position.y = cableMidY;
        }
      }
      if (it.cableC) {
        it.cableC.visible = showCables;
        if (showCables) {
          it.cableC.scale.y = cableLen;
          it.cableC.position.y = cableMidY;
        }
      }
      // Live helical braided wire-rope UV repeat & reel scroll!
      if (it.cableMat && showCables) {
        const repY = Math.max(1.0, cableLen * 4.2);
        const offY = -this.sCableReelM * 4.2;
        if (it.cableMat.map) {
          it.cableMat.map.repeat.y = repY;
          it.cableMat.map.offset.y = offY;
        }
        if (it.cableMat.normalMap) {
          it.cableMat.normalMap.repeat.y = repY;
          it.cableMat.normalMap.offset.y = offY;
        }
        if (it.cableMat.roughnessMap) {
          it.cableMat.roughnessMap.repeat.y = repY;
          it.cableMat.roughnessMap.offset.y = offY;
        }
      }

      // Spin grooved gold hoist winch drums along axle!
      if (it.isV2) {
        if (it.drumL) it.drumL.rotation.x = this.sWinchDrumAngle;
        if (it.drumR) it.drumR.rotation.x = this.sWinchDrumAngle;
      } else {
        if (it.drumL) it.drumL.rotation.y = this.sWinchDrumAngle;
        if (it.drumR) it.drumR.rotation.y = this.sWinchDrumAngle;
      }

      // Spin all 4 spoked rail bogie road wheels at true linear velocity!
      if (it.wheels) {
        for (let w = 0; w < it.wheels.length; w++) {
          it.wheels[w].rotation.x = st.wheelAngle;
        }
      }

      // Mechanical overhead docking lock jaws (BogieLatch_L/R) unclamp outward during winch cycle!
      if (it.latchL) it.latchL.rotation.z = -this.sLatchOpen * 0.58;
      if (it.latchR) it.latchR.rotation.z = this.sLatchOpen * 0.58;

      // Animated Class-5 OTSR Harnesses swing cleanly upward (-1.12 rad) during grounded boarding!
      const harnessAng = -this.sHarnessOpen * 1.12;
      if (it.harnessL) it.harnessL.rotation.x = harnessAng;
      if (it.harnessR) it.harnessR.rotation.x = harnessAng;

      // Swinging ceremonial Maranao fish held in beak!
      if (it.hangingFish) {
        it.hangingFish.rotation.z = st.fishRoll;
        it.hangingFish.rotation.x = st.fishPitch;
      }

      // Natural aerodynamic avian wingbeat (powerful downstroke + graceful gliding upstroke + turn dihedral!)
      const flightScale = 1.0 - st.wingFold * 0.86;
      const rawWave = Math.sin(st.wingPhase);
      const shapedWave = rawWave + 0.18 * Math.sin(st.wingPhase * 2.0 - 0.5);
      const flapAmp = (0.14 + Math.abs(st.roll) * 0.16) * flightScale;
      const flap = shapedWave * flapAmp;
      const perchLift = st.wingFold * 0.78;
      const sweepPitch = Math.cos(st.wingPhase) * 0.08 * flightScale;
      it.lWing.rotation.z = -0.05 - perchLift - flap + st.roll * 0.12 * flightScale;
      it.rWing.rotation.z = 0.05 + perchLift + flap + st.roll * 0.12 * flightScale;
      it.lWing.rotation.x = sweepPitch;
      it.rWing.rotation.x = sweepPitch;

      // Aerodynamic tail plume trails opposite swing & speed
      it.tail.rotation.x = -st.pitch * 0.6 + Math.sin(st.wingPhase - 0.85) * 0.09 * flightScale;
      it.tail.rotation.y = -st.roll * 0.42 + Math.sin(t * 1.4 + i * 2.1) * 0.05;

      // Update dynamic solid sphere collider at chariot gondola center (tracks vertical winch drop!)
      this.refs.collisionWorld.updateDynamicSphere(
        st.dynColliderIdx,
        this._p0.x,
        this._p0.y - dropM - 1.55,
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

    // Station dock-hold cycle: rafts complete 2 full laps before the stopper lowers & holds them at the Dual-Bay Wharf!
    const d0 = this.dStates[0];
    if (d0) {
      const pastDock = forwardArcDelta(this.dStationU, d0.u);
      const distToDock = forwardArcDelta(d0.u, this.dStationU);
      // Re-arm lap counter once lead raft is well downstream of the wharf
      if (pastDock > 0.22 && pastDock < 0.78) {
        this.dLapArmed = true;
        this.dStationDone = false;
        if (this.dPhase === 'DISPATCHING') this.dPhase = 'RAPIDS FLOW';
      }

      // If a Walk Mode player is actively waiting at the front of the Diwata queue, dock on the very next arrival
      if (this.waitingFrontRide === 'diwata' && this.dLapCount < 1) {
        this.dLapCount = 1;
      }

      const inDockApproach = !this.dStationDone && (distToDock < 0.085 || distToDock > 0.99);
      const distToDockM = distToDock > 0.5 ? 0 : distToDock * this.dTrackLen;

      if (this.dPhase === 'BOARDING' && this.dStationTimer > 0) {
        d0.u = this.dStationU;
        d0.speed = 0;
        if (this.boardingHoldRide === 'diwata') {
          this.dStationTimer = Math.max(this.dStationTimer, 0.55);
        } else {
          this.dStationTimer -= dt;
        }
        if (this.dStationTimer <= 0) {
          this.dStationDone = true;
          this.dLapCount = 0;
          this.dLapArmed = false;
          this.dPhase = 'DISPATCHING';
          d0.speed = 1.6;
        }
      } else if (inDockApproach) {
        if (this.dLapCount < 1) {
          // End of Lap 1: keep stopper raised and fly straight past the wharf into Lap 2!
          if (this.dLapArmed) {
            this.dLapCount += 1;
            this.dLapArmed = false;
            this.dStationDone = true;
          }
          this.dPhase = 'RAPIDS FLOW';
        } else {
          // End of Lap 2: lower stopper & bring lead raft to a calm, dead-centered stop at the Dual-Bay Wharf!
          this.dPhase = 'BOARDING';
          if (distToDockM <= 0.22 || distToDock > 0.99) {
            d0.u = this.dStationU;
            d0.speed = 0;
            this.dStationTimer = 5.2; // Realistic dual-bay offloading + onboarding stop!
          }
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

      // Slope- & constriction-driven current flow speed (m/s), with realistic precision docking & calm river queueing!
      const slopeBoost = Math.max(-0.8, -this._t0.y * 14.0);
      const targetFlow = (3.85 + slopeBoost + constrictionBoost + wfNear * 2.2) * st.speedBias;
      let isQueuedBehindDock = false;
      if (i === 0 && isDiwataDocked) {
        // Hold docked raft at 0 km/h snugly against the lowered downstream pneumatic stopper boom
        st.speed = 0;
      } else if (i === 0 && isDiwataBraking) {
        // Precision channel braking: raft glides along rubber pinch-rollers to a dead stop at dStationU!
        const remU = forwardArcDelta(st.u, this.dStationU);
        const remM = remU > 0.5 ? 0 : remU * this.dTrackLen;
        const desiredDockSpeed = Math.min(2.6, Math.max(0.45, Math.sqrt(2.0 * 1.4 * remM)));
        st.speed = THREE.MathUtils.lerp(st.speed, desiredDockSpeed, Math.min(1, dt * 5.2));
      } else {
        // Trailing rafts flow naturally through the rapids and gently queue behind any stopped raft ahead!
        let queueCap = 8.8;
        if (i > 0 && (isDiwataDocked || isDiwataBraking)) {
          let minGapAheadM = 999;
          for (let k = 0; k < n; k++) {
            if (k === i) continue;
            const other = this.dStates[k];
            const gapM = forwardArcDelta(st.u, other.u) * this.dTrackLen;
            if (gapM < minGapAheadM && (k === 0 || other.speed < 0.85)) {
              minGapAheadM = gapM;
            }
          }
          if (minGapAheadM < 8.5) {
            queueCap = Math.max(0, (minGapAheadM - 3.32) * 0.72);
            if (minGapAheadM < 4.2) isQueuedBehindDock = true;
          }
        }
        const desiredSpd = Math.min(targetFlow, queueCap);
        st.speed += (desiredSpd - st.speed) * Math.min(1, dt * (this.dPhase === 'DISPATCHING' ? 2.0 : 2.8));
        st.speed = THREE.MathUtils.clamp(st.speed, queueCap < 0.8 ? 0 : 0.8, 8.8);
      }

      const isRaftCalm = (i === 0 && (isDiwataDocked || isDiwataBraking)) || (isQueuedBehindDock && st.speed < 0.55);

      st.u = wrap01(st.u + (st.speed / this.dTrackLen) * dt);

      // Lateral centrifugal drift around bends pushes rafts toward outside canyon bank
      const ds = 0.014 * this.dTrackLen;
      this._curv.subVectors(this._t1, this._t0).divideScalar(Math.max(0.01, ds));
      const bendLatForce = -st.speed * st.speed * this._curv.dot(this._r0) * 0.55;
      const eddyPush = Math.sin(t * 2.3 + i * 1.9 + st.u * 18) * (0.65 + wfNear * 1.8);
      const maxLat = Math.max(0.28, halfW - raftRadius - 0.18);

      if (isRaftCalm) {
        // Hold docked & queued rafts calmly inside the safe channel margin (never triggering bank wall bounce!)
        const safeDockLat = Math.max(-maxLat + 0.14, -0.48);
        st.latVel *= Math.exp(-9.0 * dt);
        st.latOffset = THREE.MathUtils.lerp(st.latOffset, i === 0 ? safeDockLat : 0, Math.min(1, dt * 4.2));
      } else {
        st.latVel += (bendLatForce + eddyPush - st.latVel * 1.65) * dt;
        st.latOffset += st.latVel * dt;
      }

      // SOLID CANYON WALL COLLISION LAW: elastic bank deflection + spin impulse + bank splash (skipped when calmly docked!)
      if (!isRaftCalm && st.latOffset > maxLat) {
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
      } else if (!isRaftCalm && st.latOffset < -maxLat) {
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

      // Rotational yaw damping + turbulent river swirl (100% calm and steady when docked or queued at wharf!)
      if (isRaftCalm) {
        st.yawVel *= Math.exp(-10.5 * dt);
        if (Math.abs(st.yawVel) < 0.015) st.yawVel = 0;
      } else {
        const eddyTorque = Math.sin(t * 1.8 + i * 2.4) * (0.4 + wfNear * 1.2);
        st.yawVel += (eddyTorque - st.yawVel * 0.72) * dt;
        st.yawVel = THREE.MathUtils.clamp(st.yawVel, -3.4, 3.4);
      }
      st.yaw += st.yawVel * dt;

      // Buoyant heave spring synced directly to our 3D GLSL rolling standing waves & waterfall plunge-pool dips!
      const turb = isRaftCalm
        ? 0.08
        : THREE.MathUtils.clamp(wfNear * 0.95 + constrictionBoost * 0.42 + st.bumpImpulse * 0.72, 0, 1);
      st.turbulence = THREE.MathUtils.lerp(st.turbulence, turb, Math.min(1, dt * 6));
      const glslWaveY =
        Math.sin(st.u * 58.0 - t * 6.2) * (0.075 + turb * 0.085) +
        Math.cos(st.u * 31.0 - t * 4.4 + i * 1.4) * (0.048 + turb * 0.055) -
        wfNear * 0.085;
      const heaveAccel = (glslWaveY - st.heave) * 32 - st.heaveVel * 4.2;
      st.heaveVel += heaveAccel * dt;
      st.heave = THREE.MathUtils.clamp(st.heave + st.heaveVel * dt, -0.22, 0.30);

      // 2-axis dynamic standing-wave pitch & roll springs (visibly rocks over crests & boulder impacts!)
      const waveSlope = Math.cos(st.u * 58.0 - t * 6.2) * (0.06 + turb * 0.09);
      const targetPitch = -this._t0.y * 0.72 + waveSlope;
      const targetRoll = Math.sin(st.u * 31.0 - t * 4.4 + i * 1.7) * (0.065 + turb * 0.11) - st.latVel * 0.055;
      st.pitchVel += ((targetPitch - st.pitch) * 24 - st.pitchVel * 3.9) * dt;
      st.pitch = THREE.MathUtils.clamp(st.pitch + st.pitchVel * dt, -0.26, 0.26);
      st.rollVel += ((targetRoll - st.roll) * 24 - st.rollVel * 3.9) * dt;
      st.roll = THREE.MathUtils.clamp(st.roll + st.rollVel * dt, -0.28, 0.28);

      // Compute updated world position for boulder & raft-to-raft solid checks
      curve.getPointAt(st.u, this._p0);
      curve.getTangentAt(st.u, this._t0).normalize();
      this._r0.crossVectors(this._upRef, this._t0).normalize();
      st.worldPos.set(
        this._p0.x + this._r0.x * st.latOffset,
        this._p0.y + 0.24 + st.heave,
        this._p0.z + this._r0.z * st.latOffset
      );

      // SOLID RAPIDS BOULDER COLLISION & SPLASH DETECTION (14 bankside rapids boulders — calm when docked!)
      if (!isRaftCalm) for (let bIdx = 0; bIdx < boulders.length; bIdx++) {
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
          // Physically deflect the raft bumper off the sculpted wet boulder with punchy recoil, spin-kick & tilt jolt!
          const pen = contactDist - dist;
          const pushSign = -b.side;
          st.latOffset = THREE.MathUtils.clamp(
            st.latOffset + pushSign * (pen + 0.055),
            -maxLat,
            maxLat
          );
          const bounceSpd = Math.max(1.45, Math.abs(st.latVel) * 0.82 + st.speed * 0.18);
          st.latVel = pushSign * bounceSpd;
          st.yawVel = THREE.MathUtils.clamp(
            st.yawVel - b.side * (1.65 + st.speed * 0.22),
            -3.8,
            3.8
          );
          st.heaveVel += 1.05;
          st.rollVel += pushSign * 1.35;
          st.pitchVel += (i % 2 === 0 ? 0.85 : -0.75);
          st.bumpImpulse = Math.min(1, st.bumpImpulse + 0.82);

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
          const isLeadLockedAtDock = (lead === d0 && (isDiwataDocked || isDiwataBraking)) || lead.speed < 0.55;

          if (isLeadLockedAtDock) {
            // Soft silent rubber-bumper queuing behind a docked/stopped raft: NEVER push lead off dock, NEVER spin!
            const sepU = (overlap + 0.04) / this.dTrackLen;
            trail.u = wrap01(trail.u - sepU);
            trail.speed = Math.min(trail.speed, lead.speed);
            trail.yawVel *= 0.5;
            lead.yawVel *= 0.5;
          } else {
            // Push apart symmetrically along the river arc so bumpers never overlap during open rapids flow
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
            lead.yawVel += 1.1;
            trail.yawVel -= 1.1;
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
        // Royal Kalesa carriages now ride brass jumper poles with smooth synchronized up-and-down bobbing & gentle pitch!
        r.m.position.y = Math.max(r.by - 0.34, r.by + lift);
        r.m.rotation.x = gallopVel * 0.055;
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
            ? 'GROUND CRADLE BOARDING'
            : this.sPhase === 'UNLOCKING'
              ? 'RELEASING RAIL LOCKS'
              : this.sPhase === 'LOWERING'
                ? 'SKY-WINCH DESCENDING'
                : this.sPhase === 'SECURING'
                  ? 'LOCKING HARNESSES'
                  : this.sPhase === 'HOISTING'
                    ? 'SKY-WINCH ASCENDING'
                    : this.sPhase === 'LOCKING'
                      ? 'ENGAGING RAIL LOCKS'
                      : this.sPhase === 'ALIGNING'
                        ? 'LINING UP OVER BAYS'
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
      d.curve.getPointAt(wrap01(st0.u + 0.042), this._p1);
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
        st0.worldPos.y + 1.12 + this.povHeave + jy,
        st0.worldPos.z + this._r0.z * jx
      );
      // Anticipate river bends smoothly so 1st-person POV looks naturally down the open water channel instead of into cliff walls!
      this._look
        .copy(camera.position)
        .addScaledVector(this._t0, 10.0)
        .addScaledVector(this._upRef, this.povPitch * 4.5);
      this._p1.y += 1.05;
      this._look.lerp(this._p1, 0.52);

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
