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

export interface RidePhysicsRefs {
  bakunawa: { f: CoasterFrames; cars: THREE.Group[]; p: number; kmh: number };
  sarimanok: {
    curve: THREE.CatmullRomCurve3;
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
    riders: { m: THREE.Group; by: number; ph: number; kind?: CarouselMountKind }[];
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
  diwataTurbulence: number;
  diwataBump: number;
  diwataSplashes: readonly DiwataSplashEvent[];
  diwataSplashCount: number;
  carouselSpinNorm: number;
}

interface SarimanokState {
  u: number;
  speed: number; // m/s
  roll: number;
  rollVel: number;
  pitch: number;
  pitchVel: number;
  lateralG: number;
  slopeY: number;
  wingPhase: number;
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

  // --- Sarimanok Glider State ---
  private sTrackLen = 120;
  private sStates: SarimanokState[] = [];
  private sActionIntensity = 0.05;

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

  // --- Grand Carousel State ---
  private cAngle = 0;
  private cAngVel = 0.52;
  private cPhase: CarouselPhase = 'CRUISING';
  private cPhaseTimer = 11.5;
  private cCamPhase = 0;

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
    diwataTurbulence: 0,
    diwataBump: 0,
    diwataSplashes: [],
    diwataSplashCount: 0,
    carouselSpinNorm: 1,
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

    // 2. Measure Sarimanok track length & initialize 4 pendulum chariots
    this.sTrackLen = Math.max(50, refs.sarimanok.curve.getLength());
    refs.sarimanok.list.forEach((item, i) => {
      this.sStates.push({
        u: wrap01(0.08 + item.off),
        speed: 12.4,
        roll: 0,
        rollVel: 0,
        pitch: 0,
        pitchVel: 0,
        lateralG: 0,
        slopeY: 0,
        wingPhase: i * 1.7,
        dynColliderIdx: refs.collisionWorld.allocDynamicSphere(1.55),
      });
    });

    // 3. Allocate Drop Tower gondola solid cylinder collider
    this.tColliderIdx = refs.collisionWorld.allocDynamicCylinder(4.05, 1.35);

    this._snapshot.diwataSplashes = this._diwataSplashPool;
    const boulderCount = getDiwataRapidsBoulders().length;

    // 4. Measure Diwata rapids curve & initialize 4 independent rafts
    this.dTrackLen = Math.max(40, refs.diwata.curve.getLength());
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

  public isTowerBoarding(): boolean {
    return this.tPhase === 'BOARDING';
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
    this.applySarimanokTransforms(t);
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
    this._snapshot.diwataTurbulence = Math.max(maxTurb, d0?.turbulence ?? 0);
    this._snapshot.diwataBump = maxBump;
    this._snapshot.diwataSplashCount = this._diwataSplashCount;
    this._snapshot.carouselSpinNorm = THREE.MathUtils.clamp(this.cAngVel / 0.52, 0, 1);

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
          this.bStationTimer = 1.85; // Brief 1.85s station dispatch hold
        }
      } else {
        this.bSpeed = 0;
        this.bPhase = 'BOARDING';
        this.bStationTimer -= dt;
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
     2. LIPAD NG SARIMANOK — 2nd-Order Pendulum, Weather Wind & Block Spacing
     ========================================================================= */
  private stepSarimanok(dt: number, t: number, windNorm: number) {
    const curve = this.refs.sarimanok.curve;
    const n = this.sStates.length;
    const armLen = 1.85; // Pendulum pivot length (meters)
    const minBlockGapU = 0.21; // Strict anti-overlap block clearance around closed rail

    for (let i = 0; i < n; i++) {
      const st = this.sStates[i];
      const nextSt = this.sStates[(i + 1) % n];

      curve.getTangentAt(st.u, this._t0).normalize();
      curve.getTangentAt(wrap01(st.u + 0.008), this._t1).normalize();
      this._r0.crossVectors(this._upRef, this._t0).normalize();

      // Slope-assisted soaring speed with smooth aerodynamic inertia
      let targetSpeed = 12.4 - this._t0.y * 5.2;

      // Solid block-zone speed governor prevents chariots from catching or overlapping one another
      const gapAhead = forwardArcDelta(st.u, nextSt.u);
      if (gapAhead < minBlockGapU) {
        const proximity = (minBlockGapU - gapAhead) / minBlockGapU;
        targetSpeed *= Math.max(0.55, 1 - proximity * 0.45);
      }

      const prevSpeed = st.speed;
      st.speed += (targetSpeed - st.speed) * Math.min(1, dt * 1.9);
      const longAccel = (st.speed - prevSpeed) / Math.max(dt, 1e-4);

      st.u = wrap01(st.u + (st.speed / this.sTrackLen) * dt);

      // True lateral centripetal acceleration: a_lat = v² * (dT/ds · right)
      const ds = 0.008 * this.sTrackLen;
      this._curv.subVectors(this._t1, this._t0).divideScalar(Math.max(0.01, ds));
      const aLat = st.speed * st.speed * this._curv.dot(this._r0);
      st.lateralG = aLat / GRAVITY;

      // Ambient weather wind gusts excite natural pendulum flutter
      const windGust =
        (0.45 + windNorm * 2.2) *
        (Math.sin(t * (1.7 + windNorm * 1.1) + i * 2.1) * 0.65 +
          Math.sin(t * 3.9 + i * 1.3) * 0.35);

      // Second-order pendulum roll: I*alpha = centripetal torque - gravity restore - air damping + wind
      const rollTorque =
        (-aLat * 0.88 + windGust * 0.72 - GRAVITY * Math.sin(st.roll)) / armLen -
        2.35 * st.rollVel;
      st.rollVel += rollTorque * dt;
      st.roll += st.rollVel * dt;

      // Solid mechanical swing-limit stop (prevents suspended wing from clipping overhead support pylon)
      const maxRoll = 0.50;
      if (st.roll > maxRoll) {
        st.roll = maxRoll;
        if (st.rollVel > 0) st.rollVel = -st.rollVel * 0.32;
      } else if (st.roll < -maxRoll) {
        st.roll = -maxRoll;
        if (st.rollVel < 0) st.rollVel = -st.rollVel * 0.32;
      }

      // Second-order fore/aft pendulum pitch driven by longitudinal acceleration & slope transitions
      const pitchTorque =
        (longAccel * 0.42 - GRAVITY * Math.sin(st.pitch) * 1.35) / armLen - 3.2 * st.pitchVel;
      st.pitchVel += pitchTorque * dt;
      st.pitch += st.pitchVel * dt;

      const maxPitch = 0.22;
      if (st.pitch > maxPitch) {
        st.pitch = maxPitch;
        if (st.pitchVel > 0) st.pitchVel = -st.pitchVel * 0.25;
      } else if (st.pitch < -maxPitch) {
        st.pitch = -maxPitch;
        if (st.pitchVel < 0) st.pitchVel = -st.pitchVel * 0.25;
      }

      st.slopeY = this._t0.y;

      // Airspeed & bank-coupled wing-beat rhythm
      const wingFreq = 2.0 + (st.speed / 12.4) * 1.15 + Math.abs(st.roll) * 1.6;
      st.wingPhase += wingFreq * dt;
    }

    // Live actionIntensity for Yellow Sarimanok Flying Coaster (0.05 slow climb -> 1.0 dives & fast banked turns)
    const lead = this.sStates[0];
    if (lead) {
      const diveBoost = THREE.MathUtils.clamp((-lead.slopeY - 0.06) / 0.24, 0, 1);
      const speedBoost = THREE.MathUtils.clamp((lead.speed - 12.4) / 2.4, 0, 1);
      const bankBoost = THREE.MathUtils.clamp(
        (Math.max(Math.abs(lead.roll) / 0.42, Math.abs(lead.lateralG) / 0.58) - 0.32) / 0.62,
        0,
        1
      );
      const climbSuppress = lead.slopeY > 0.14 && lead.speed < 11.6 ? 0.15 : 1.0;
      const targetSAction = 0.05 + Math.max(diveBoost, speedBoost, bankBoost) * 0.95 * climbSuppress;
      const sRate = targetSAction > this.sActionIntensity ? 9.5 : 3.8;
      this.sActionIntensity = THREE.MathUtils.lerp(
        this.sActionIntensity,
        targetSAction,
        Math.min(1, dt * sRate)
      );
    }
  }

  private applySarimanokTransforms(t: number) {
    const s = this.refs.sarimanok;
    s.p = this.sStates[0]?.u ?? 0;

    for (let i = 0; i < s.list.length; i++) {
      const it = s.list[i];
      const st = this.sStates[i];
      s.curve.getPointAt(st.u, this._p0);
      s.curve.getTangentAt(st.u, this._t0).normalize();
      this._r0.crossVectors(this._upRef, this._t0).normalize();
      this._u0.crossVectors(this._t0, this._r0).normalize();
      this._m4.makeBasis(this._r0, this._u0, this._t0);

      it.mt.position.copy(this._p0);
      it.mt.quaternion.setFromRotationMatrix(this._m4);

      it.sw.rotation.z = st.roll;
      it.sw.rotation.x = st.pitch;

      const flapAmp = 0.14 + Math.abs(st.roll) * 0.18;
      const flap = Math.sin(st.wingPhase) * flapAmp;
      it.lWing.rotation.z = -0.06 - flap;
      it.rWing.rotation.z = 0.06 + flap;

      // Aerodynamic tail plume trails opposite swing & speed
      it.tail.rotation.x = -st.pitch * 0.6 + Math.sin(st.wingPhase - 0.85) * 0.1;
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

      if (this.tPhaseTimer >= 2.4 && this.tCatchY <= dockY + 0.04) {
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

    // Sync solid gondola collider cylinder at world (16, gy, -34)
    this.refs.collisionWorld.updateDynamicCylinder(this.tColliderIdx, 16, gy, -34);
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

      // Slope- & constriction-driven current flow speed (m/s)
      const slopeBoost = Math.max(-0.8, -this._t0.y * 14.0);
      const targetFlow = (3.85 + slopeBoost + constrictionBoost + wfNear * 2.2) * st.speedBias;
      st.speed += (targetFlow - st.speed) * Math.min(1, dt * 2.4);
      st.speed = THREE.MathUtils.clamp(st.speed, 2.2, 8.8);

      st.u = wrap01(st.u + (st.speed / this.dTrackLen) * dt);

      // Lateral centrifugal drift around bends pushes rafts toward outside canyon bank
      const ds = 0.014 * this.dTrackLen;
      this._curv.subVectors(this._t1, this._t0).divideScalar(Math.max(0.01, ds));
      const bendLatForce = -st.speed * st.speed * this._curv.dot(this._r0) * 0.55;
      const eddyPush = Math.sin(t * 2.3 + i * 1.9 + st.u * 18) * (0.65 + wfNear * 1.8);

      st.latVel += (bendLatForce + eddyPush - st.latVel * 1.65) * dt;
      st.latOffset += st.latVel * dt;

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

      // Rotational yaw damping + turbulent river swirl
      const eddyTorque = Math.sin(t * 1.8 + i * 2.4) * (0.4 + wfNear * 1.2);
      st.yawVel += (eddyTorque - st.yawVel * 0.72) * dt;
      st.yawVel = THREE.MathUtils.clamp(st.yawVel, -3.4, 3.4);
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
      this.cPhaseTimer -= dt;
      this.cAngVel = 0;
      if (this.cPhaseTimer <= 0) {
        this.cPhase = 'SPINNING UP';
      }
    } else if (this.cPhase === 'SPINNING UP') {
      this.cAngVel += 0.22 * dt; // Smooth electric motor torque ramp (~2.4s)
      if (this.cAngVel >= targetCruise) {
        this.cAngVel = targetCruise;
        this.cPhase = 'CRUISING';
        this.cPhaseTimer = 15.5;
      }
    } else if (this.cPhase === 'CRUISING') {
      this.cPhaseTimer -= dt;
      this.cAngVel = THREE.MathUtils.lerp(this.cAngVel, targetCruise, Math.min(1, dt * 3));
      if (this.cPhaseTimer <= 0) {
        this.cPhase = 'BRAKING';
      }
    } else {
      // BRAKING: smooth friction + regenerative slowdown
      this.cAngVel -= 0.21 * dt;
      if (this.cAngVel <= 0.005) {
        this.cAngVel = 0;
        this.cPhase = 'BOARDING';
        this.cPhaseTimer = 2.4;
      }
    }

    this.cAngle += this.cAngVel * dt;
    // Mechanical overhead gear cam turns proportionally to turntable angular velocity
    this.cCamPhase += this.cAngVel * 4.8 * dt;
  }

  private applyCarouselTransforms() {
    const c = this.refs.carousel;
    c.tt.rotation.y = this.cAngle;
    const ampScale = THREE.MathUtils.clamp(this.cAngVel / 0.52, 0.12, 1.0);

    for (let i = 0; i < c.riders.length; i++) {
      const r = c.riders[i];
      const wave = Math.sin(this.cCamPhase + r.ph);
      const lift = wave * 0.44 * ampScale;
      // Strict solid floor clearance: mounts never sink below the wooden turntable deck
      r.m.position.y = Math.max(r.by - 0.34, r.by + lift);
      // Subtle forward/back galloping pitch linked to upward cam velocity
      const gallopVel = Math.cos(this.cCamPhase + r.ph) * ampScale;
      if (r.kind !== 'carriage') {
        // Mythical creature mounts face local +X (galloping forward pitch)
        r.m.rotation.z = gallopVel * 0.065;
      } else {
        // Royal kalesa carriages face local +Z (gentle rocking pitch)
        r.m.rotation.x = gallopVel * 0.04;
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
        telEl.textContent = `ALT ${this._p0.y.toFixed(1)}m · ${Math.round(st0.speed * 3.6)} km/h · BANK ${(
          st0.roll * 57.3
        ).toFixed(0)}° · GLIDING`;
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

      // Clear rider-eye vantage: cleanly above the golden rooster's head/comb (y<=3.46) and
      // forward/outward of the vertical brass pole (x=0, z=0) across all gallop pitch angles,
      // while staying >1m below the canopy valance and framing the golden crest in the lower foreground.
      this._p0.set(0.3, 3.68 + this.povHeave, 0.22).applyMatrix4(r0.m.matrixWorld);
      this._look.set(12, 2.68 + this.povPitch * 3.8, -1.4).applyMatrix4(r0.m.matrixWorld);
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
