import * as THREE from 'three';
import { NavMode, RideId } from '../data/parkData';
import {
  createNeutralRiderPose,
  dampRiderPose,
  evaluateRiderBlendedPose,
  RiderPoseChannels,
} from './HumanAnimationKinematics';
import { getSeatedRiderGeometries, SeatedRiderGeometrySet } from './RealisticHumanBuilder';
import { mkTex } from './texturesAndShaders';
import { markDynamicSubtree } from './SceneOptimizer';
import type { CarouselMountRecord } from './CarouselMenagerieBuilder';

export interface RideThrillSnapshot {
  bakunawa: { pos: THREE.Vector3; intensity: number; inverted: boolean };
  tower: { pos: THREE.Vector3; intensity: number; phase: string };
  sarimanok: { pos: THREE.Vector3; intensity: number };
  diwata: { pos: THREE.Vector3; intensity: number };
}

export interface RidePassengerSetup {
  scene: THREE.Scene;
  bakunawaCars: THREE.Group[];
  towerGondola: THREE.Group;
  sarimanokVehicles: { sw: THREE.Group }[];
  diwataRafts: { m: THREE.Group }[];
  carouselMounts: CarouselMountRecord[];
}

interface SeatedPassenger {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  mouth: THREE.Mesh;
  lArm: THREE.Group;
  rArm: THREE.Group;
  lLeg: THREE.Group;
  rLeg: THREE.Group;
  ph: number;
  baseTorsoX: number;
  povGroup: RideId | null;
  pose: RiderPoseChannels;
}

interface ShoutBubble {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  active: boolean;
  age: number;
  life: number;
  origin: THREE.Vector3;
  baseScale: number;
  rideId: RideId;
}

const SKIN_TONES = [0xf2c6a0, 0xdba074, 0xc68658, 0xe8b48a, 0xb57449];
const SHIRT_COLORS = [
  0xd93848, 0x2685d9, 0xf2b729, 0x28a86b, 0x9b45d9, 0xf26d29, 0x24b8c9, 0xf0569c, 0xf5efe0,
];
const PANTS_COLORS = [0x263859, 0x3b3533, 0x5c4632, 0x1e2c3a, 0x4f3d4f];
const HAIR_COLORS = [0x1c1412, 0x2e1f18, 0x472d1e, 0x17141a];

function createShoutTexture(text: string, accentBg: string): THREE.CanvasTexture {
  return mkTex(512, 192, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);

    // Jagged comic burst pill with gold heritage border
    const cx = w * 0.5;
    const cy = h * 0.46;
    const rx = w * 0.44;
    const ry = h * 0.36;

    ctx.beginPath();
    const spikes = 16;
    for (let i = 0; i <= spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2;
      const radMul = i % 2 === 0 ? 1.04 : 0.88;
      const px = cx + Math.cos(a) * rx * radMul;
      const py = cy + Math.sin(a) * ry * radMul;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();

    // Tail pointer at bottom center
    ctx.fillStyle = accentBg;
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#FFD275';
    ctx.stroke();

    // Inner glow highlight
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#FFF5D1';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 72px Georgia, serif';
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#330812';
    ctx.strokeText(text, cx, cy + 3);
    ctx.fillStyle = '#FFF7D6';
    ctx.fillText(text, cx, cy + 3);
  });
}

interface RiderAssetPool {
  geos: SeatedRiderGeometrySet;
  mouthGeo: THREE.SphereGeometry;
  skinMats: THREE.MeshStandardMaterial[];
  shirtMats: THREE.MeshStandardMaterial[];
  pantsMats: THREE.MeshStandardMaterial[];
  hairMats: THREE.MeshStandardMaterial[];
  mouthMat: THREE.MeshBasicMaterial;
}

function createRiderAssetPool(): RiderAssetPool {
  return {
    geos: getSeatedRiderGeometries(),
    mouthGeo: new THREE.SphereGeometry(0.03, 6, 5),
    skinMats: SKIN_TONES.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.68 })),
    shirtMats: SHIRT_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.66 })),
    pantsMats: PANTS_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 })),
    hairMats: HAIR_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.84 })),
    mouthMat: new THREE.MeshBasicMaterial({ color: 0x3b0b12 }),
  };
}

function buildSeatedPassenger(
  pool: RiderAssetPool,
  seed: number,
  scale: number,
  straddle: boolean,
  povGroup: RideId | null
): SeatedPassenger {
  const root = new THREE.Group();
  root.scale.setScalar(scale);
  markDynamicSubtree(root);

  const skinM = pool.skinMats[seed % pool.skinMats.length];
  const shirtM = pool.shirtMats[(seed * 3 + 1) % pool.shirtMats.length];
  const pantsM = pool.pantsMats[(seed * 5 + 2) % pool.pantsMats.length];
  const hairM = pool.hairMats[seed % pool.hairMats.length];

  // Sculpted Anatomical Torso pivot at hips (y = 0)
  const torso = new THREE.Group();
  root.add(torso);

  const chest = new THREE.Mesh(pool.geos.torso, shirtM);
  torso.add(chest);

  // Sculpted Anatomical Head + Neck + Nose + Ears + Layered Hair or Curved Cap
  const head = new THREE.Group();
  head.position.set(0, 0.56, 0.008);
  torso.add(head);

  const skull = new THREE.Mesh(pool.geos.head, skinM);
  head.add(skull);

  if (seed % 4 === 0) {
    const cap = new THREE.Mesh(pool.geos.cap, shirtM);
    head.add(cap);
  } else {
    const hair = new THREE.Mesh(seed % 2 === 0 ? pool.geos.hairFull : pool.geos.hairShort, hairM);
    head.add(hair);
  }

  // Expressive shouting mouth (scales dynamically during thrills)
  const mouth = new THREE.Mesh(pool.mouthGeo, pool.mouthMat);
  mouth.position.set(0, -0.048, 0.098);
  mouth.scale.set(0.9, 0.18, 0.4);
  head.add(mouth);

  // Sculpted Single-Mesh Arms (Deltoid + Upper Arm + Natural Bent Forearm + Hand = 1 draw call per arm!)
  const lArm = new THREE.Group();
  lArm.position.set(-0.185, 0.405, 0);
  lArm.add(new THREE.Mesh(pool.geos.armLeft, shirtM));

  const rArm = new THREE.Group();
  rArm.position.set(0.185, 0.405, 0);
  rArm.add(new THREE.Mesh(pool.geos.armRight, shirtM));
  torso.add(lArm, rArm);

  // Sculpted Single-Mesh Seated Legs (Thigh + Knee + Calf + Sneaker = 1 draw call per leg!)
  const lLeg = new THREE.Group();
  lLeg.position.set(straddle ? -0.14 : -0.085, 0.03, 0.02);
  lLeg.add(new THREE.Mesh(straddle ? pool.geos.straddleLegLeft : pool.geos.seatedLeg, pantsM));

  const rLeg = new THREE.Group();
  rLeg.position.set(straddle ? 0.14 : 0.085, 0.03, 0.02);
  rLeg.add(new THREE.Mesh(straddle ? pool.geos.straddleLegRight : pool.geos.seatedLeg, pantsM));
  root.add(lLeg, rLeg);

  return {
    root,
    torso,
    head,
    mouth,
    lArm,
    rArm,
    lLeg,
    rLeg,
    ph: seed * 1.17,
    baseTorsoX: 0,
    povGroup,
    pose: createNeutralRiderPose(),
  };
}

export class RidePassengersSystem {
  private bakunawaRiders: SeatedPassenger[] = [];
  private towerRiders: SeatedPassenger[] = [];
  private sarimanokRiders: SeatedPassenger[] = [];
  private diwataRiders: SeatedPassenger[] = [];
  private carouselRiders: SeatedPassenger[] = [];

  private bakunawaCars: THREE.Group[];
  private towerGondola: THREE.Group;
  private sarimanokVehicles: { sw: THREE.Group }[];
  private diwataRafts: { m: THREE.Group }[];

  private shoutPool: ShoutBubble[] = [];
  private shoutTextures: Record<string, THREE.CanvasTexture> = {};
  private shoutCooldowns = {
    bakunawa: 0.4,
    tower: 0.5,
    sarimanok: 1.0,
    diwata: 1.2,
  };

  private eco = false;
  private curMode: NavMode = 'scroll';
  private curPovRide: RideId = 'bakunawa';

  // Reusable zero-GC scratch vectors & pose buffer
  private _wPos = new THREE.Vector3();
  private _targetPose: RiderPoseChannels = createNeutralRiderPose();
  private _snapshot: RideThrillSnapshot = {
    bakunawa: { pos: new THREE.Vector3(), intensity: 0, inverted: false },
    tower: { pos: new THREE.Vector3(), intensity: 0, phase: 'BOARDING' },
    sarimanok: { pos: new THREE.Vector3(), intensity: 0 },
    diwata: { pos: new THREE.Vector3(), intensity: 0 },
  };

  constructor(setup: RidePassengerSetup) {
    this.bakunawaCars = setup.bakunawaCars;
    this.towerGondola = setup.towerGondola;
    this.sarimanokVehicles = setup.sarimanokVehicles;
    this.diwataRafts = setup.diwataRafts;

    let seed = 1;
    const pool = createRiderAssetPool();

    // 1. Bakunawa Roller Coaster: 2 side-by-side riders in each of the 5 cars (10 riders)
    setup.bakunawaCars.forEach((car, ci) => {
      for (const sx of [-0.21, 0.21]) {
        const rider = buildSeatedPassenger(pool, seed++, 0.92, false, ci === 0 ? 'bakunawa' : null);
        rider.root.position.set(sx, 0.68, -0.14);
        car.add(rider.root);
        this.bakunawaRiders.push(rider);
      }
    });

    // 2. Tore ng Gintong Susi Drop Tower: 12 radial riders in all gondola seats
    for (let si = 0; si < 12; si++) {
      const sa = (si / 12) * Math.PI * 2;
      // Camera sits at local (0, 0.26, 3.78), which is sa = PI/2 (si = 3). Hide seats 2, 3, 4 in POV.
      const isPovSeat = si === 2 || si === 3 || si === 4;
      const rider = buildSeatedPassenger(pool, seed++, 0.98, false, isPovSeat ? 'gintongsusi' : null);
      rider.root.position.set(Math.cos(sa) * 3.36, -0.04, Math.sin(sa) * 3.36);
      rider.root.rotation.y = -sa + Math.PI / 2;
      setup.towerGondola.add(rider.root);
      this.towerRiders.push(rider);
    }

    // 3. Lipad ng Sarimanok: 2 riders inside each of the 4 sculpted bird-chariot cockpits (8 riders)
    setup.sarimanokVehicles.forEach((veh, vi) => {
      for (const sx of [-0.2, 0.2]) {
        const rider = buildSeatedPassenger(pool, seed++, 0.86, false, vi === 0 ? 'sarimanok' : null);
        rider.root.position.set(sx, -1.6, -0.06);
        veh.sw.add(rider.root);
        this.sarimanokRiders.push(rider);
      }
    });

    // 4. Agos ng Diwata Rapids: 4 riders seated facing inward around each circular raft (16 riders)
    setup.diwataRafts.forEach((raft, ri) => {
      for (let s = 0; s < 4; s++) {
        const a = (s / 4) * Math.PI * 2 + Math.PI / 4;
        const rider = buildSeatedPassenger(pool, seed++, 0.94, false, ri === 0 ? 'diwata' : null);
        rider.root.position.set(Math.cos(a) * 0.76, 0.16, Math.sin(a) * 0.76);
        // Face toward the center of the raft
        rider.root.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
        raft.m.add(rider.root);
        this.diwataRiders.push(rider);
      }
    });

    // 5. Grand Carousel: 1 straddled rider per mythical creature (6) + 2 bench riders per royal carriage (4) = 10 riders
    setup.carouselMounts.forEach((mount, mi) => {
      if (mount.kind === 'creature') {
        const rider = buildSeatedPassenger(
          pool,
          seed++,
          mount.riderScale,
          true,
          mi === 0 ? 'carousel' : null
        );
        rider.root.position.set(mount.saddleX, mount.saddleY, mount.saddleZ);
        rider.root.rotation.y = Math.PI / 2; // Face +X (creature forward direction)
        mount.m.add(rider.root);
        this.carouselRiders.push(rider);
      } else {
        for (const sx of [-0.26, 0.26]) {
          const rider = buildSeatedPassenger(pool, seed++, mount.riderScale, false, null);
          rider.root.position.set(mount.saddleX + sx, mount.saddleY, mount.saddleZ);
          mount.m.add(rider.root);
          this.carouselRiders.push(rider);
        }
      }
    });

    // Build Comic Shout Callout Textures & Pooled Sprites
    const shoutSpecs: [string, string][] = [
      ['AAAAAH!!', '#9E1428'],
      ['WOOHOO!', '#B8640E'],
      ['WHOA!!', '#6B1426'],
      ['YEEEAH!', '#8A1C32'],
      ['WEEE!!', '#0E6B78'],
      ['SPLASH!', '#13608A'],
    ];
    shoutSpecs.forEach(([label, bg]) => {
      this.shoutTextures[label] = createShoutTexture(label, bg);
    });

    for (let i = 0; i < 10; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.shoutTextures['WOOHOO!'],
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      markDynamicSubtree(sprite);
      setup.scene.add(sprite);
      this.shoutPool.push({
        sprite,
        mat,
        active: false,
        age: 0,
        life: 1.35,
        origin: new THREE.Vector3(),
        baseScale: 2.6,
        rideId: 'bakunawa',
      });
    }
  }

  public setEcoMode(eco: boolean) {
    this.eco = eco;
    if (eco) {
      for (const b of this.shoutPool) {
        b.active = false;
        b.sprite.visible = false;
      }
    }
  }

  public setViewContext(mode: NavMode, povRide: RideId) {
    this.curMode = mode;
    this.curPovRide = povRide;
    const allGroups = [
      this.bakunawaRiders,
      this.towerRiders,
      this.sarimanokRiders,
      this.diwataRiders,
      this.carouselRiders,
    ];
    for (const grp of allGroups) {
      for (const r of grp) {
        const hideForPov = mode === 'pov' && r.povGroup === povRide;
        r.root.visible = !hideForPov;
      }
    }
  }

  private spawnShout(rideId: RideId, worldPos: THREE.Vector3, label: string, scale = 2.8) {
    if (this.eco) return;
    // Never pop a comic sprite right inside the active POV ride camera
    if (this.curMode === 'pov' && this.curPovRide === rideId) return;

    const slot = this.shoutPool.find((b) => !b.active);
    if (!slot) return;
    const tex = this.shoutTextures[label] || this.shoutTextures['WOOHOO!'];
    slot.mat.map = tex;
    slot.mat.needsUpdate = true;
    slot.active = true;
    slot.age = 0;
    slot.life = 1.25 + Math.random() * 0.35;
    slot.origin.copy(worldPos);
    slot.origin.x += (Math.random() - 0.5) * 1.4;
    slot.origin.z += (Math.random() - 0.5) * 1.4;
    slot.baseScale = scale;
    slot.rideId = rideId;
    slot.sprite.visible = true;
    slot.sprite.position.copy(slot.origin);
  }

  private poseRider(
    r: SeatedPassenger,
    t: number,
    dt: number,
    thrill: number,
    brace: number,
    leanZ: number,
    waveWeight: number
  ) {
    if (!r.root.visible) return;

    evaluateRiderBlendedPose(this._targetPose, t, r.ph, thrill, brace, waveWeight, leanZ);
    dampRiderPose(r.pose, this._targetPose, dt);

    const p = r.pose;
    r.lArm.rotation.x = p.lArmX;
    r.rArm.rotation.x = p.rArmX;
    r.lArm.rotation.z = p.lArmZ;
    r.rArm.rotation.z = p.rArmZ;
    r.torso.rotation.x = p.torsoX;
    r.torso.rotation.z = p.torsoZ;
    r.head.rotation.x = p.headX;
    r.head.rotation.y = p.headY;
    r.lLeg.rotation.x = p.lLegX;
    r.rLeg.rotation.x = p.rLegX;
    r.mouth.scale.set(0.9 + Math.min(0.32, (p.mouthY - 0.22) * 0.28), Math.max(0.18, p.mouthY), 0.45);
  }

  public update(
    t: number,
    dt: number,
    bakunawaKmh: number,
    bakunawaUpY: number,
    towerLbl: string,
    towerSpeedKmh: number,
    sarimanokBank: number,
    physics?: {
      bakunawaG: number;
      bakunawaPhase: string;
      towerG: number;
      diwataTurbulence: number;
      diwataBump: number;
      carouselSpinNorm: number;
    }
  ): RideThrillSnapshot {
    // --- 1. Bakunawa Roller Coaster ---
    const isInverted = bakunawaUpY < 0.2;
    const bPhase = physics?.bakunawaPhase ?? '';
    const bG = physics?.bakunawaG ?? 1.0;
    const isAirtime = bPhase === 'AIRTIME!' || (bG < 0.42 && bakunawaKmh > 38);
    const isBraking = bPhase === 'MAG BRAKES';
    const isBoarding = bPhase === 'BOARDING';

    let bThrill = 0;
    let bBrace = 0;
    if (isBoarding) {
      bThrill = 0;
      bBrace = 0;
    } else if (isInverted || isAirtime) {
      bThrill = 1.0;
    } else if (isBraking) {
      bThrill = 0.12;
      bBrace = 0.85; // Riders brace forward into harness during magnetic braking
    } else if (bPhase === 'LIFT CHAIN') {
      bBrace = 0.52;
    } else {
      bThrill = THREE.MathUtils.clamp((bakunawaKmh - 50) / 34, 0, 1);
      bBrace = bakunawaKmh < 44 ? THREE.MathUtils.clamp((44 - bakunawaKmh) / 14, 0, 0.7) : 0;
    }

    for (let i = 0; i < this.bakunawaRiders.length; i++) {
      this.poseRider(this.bakunawaRiders[i], t, dt, bThrill, bBrace, 0, 0);
    }
    this.bakunawaCars[0].getWorldPosition(this._snapshot.bakunawa.pos);
    this._snapshot.bakunawa.intensity = bThrill;
    this._snapshot.bakunawa.inverted = isInverted;

    this.shoutCooldowns.bakunawa -= dt;
    if (bThrill > 0.55 && this.shoutCooldowns.bakunawa <= 0) {
      const carIdx = Math.floor(Math.random() * this.bakunawaCars.length);
      this.bakunawaCars[carIdx].getWorldPosition(this._wPos);
      this._wPos.y += 1.65;
      const lbl = isInverted
        ? 'AAAAAH!!'
        : isAirtime
          ? 'WOOHOO!'
          : Math.random() < 0.5
            ? 'WOOHOO!'
            : 'WHOA!!';
      this.spawnShout('bakunawa', this._wPos, lbl, 2.75);
      this.shoutCooldowns.bakunawa = isInverted || isAirtime ? 0.85 : 1.55;
    }

    // --- 2. Tore ng Gintong Susi Drop Tower ---
    let tThrill = 0;
    let tBrace = 0;
    const towerG = physics?.towerG ?? 1.0;
    if (towerLbl === 'FREE-FALL DROP!') {
      tThrill = THREE.MathUtils.clamp(0.65 + towerSpeedKmh / 115, 0.72, 1.0);
    } else if (towerLbl === 'SUMMIT HOLD!') {
      tBrace = 1.0;
    } else if (towerLbl === 'ASCENDING') {
      tBrace = 0.52;
    } else if (towerLbl === 'MAGNETIC BRAKE') {
      // Heavy +3G pull-out pushes riders into seats & triggers excited relief cheers
      tThrill = THREE.MathUtils.clamp((towerG - 1.2) * 0.35, 0.35, 0.75);
      tBrace = 0.55;
    }

    for (let i = 0; i < this.towerRiders.length; i++) {
      this.poseRider(this.towerRiders[i], t, dt, tThrill, tBrace, 0, 0);
    }
    this.towerGondola.getWorldPosition(this._snapshot.tower.pos);
    this._snapshot.tower.intensity = tThrill;
    this._snapshot.tower.phase = towerLbl;

    this.shoutCooldowns.tower -= dt;
    if (towerLbl === 'FREE-FALL DROP!' && this.shoutCooldowns.tower <= 0) {
      this._wPos.copy(this._snapshot.tower.pos);
      this._wPos.y += 2.2;
      this._wPos.x += (Math.random() - 0.5) * 4.5;
      this._wPos.z += (Math.random() - 0.5) * 4.5;
      const lbl = Math.random() < 0.65 ? 'AAAAAH!!' : 'YEEEAH!';
      this.spawnShout('gintongsusi', this._wPos, lbl, 3.25);
      this.shoutCooldowns.tower = 0.42;
    } else if (towerLbl === 'SUMMIT HOLD!' && this.shoutCooldowns.tower <= 0) {
      this._wPos.copy(this._snapshot.tower.pos);
      this._wPos.y += 2.4;
      this.spawnShout('gintongsusi', this._wPos, 'WHOA!!', 2.8);
      this.shoutCooldowns.tower = 1.8;
    }

    // --- 3. Lipad ng Sarimanok ---
    const absBank = Math.abs(sarimanokBank);
    const sThrill = THREE.MathUtils.clamp((absBank - 0.12) / 0.28, 0, 0.94);
    for (let i = 0; i < this.sarimanokRiders.length; i++) {
      const lean = THREE.MathUtils.clamp(-sarimanokBank * 0.45, -0.26, 0.26);
      this.poseRider(this.sarimanokRiders[i], t, dt, sThrill, 0, lean, sThrill < 0.2 ? 0.55 : 0);
    }
    this.sarimanokVehicles[0].sw.getWorldPosition(this._snapshot.sarimanok.pos);
    this._snapshot.sarimanok.intensity = sThrill;

    this.shoutCooldowns.sarimanok -= dt;
    if (sThrill > 0.45 && this.shoutCooldowns.sarimanok <= 0) {
      const vIdx = Math.floor(Math.random() * this.sarimanokVehicles.length);
      this.sarimanokVehicles[vIdx].sw.getWorldPosition(this._wPos);
      this._wPos.y -= 0.4;
      this.spawnShout('sarimanok', this._wPos, Math.random() < 0.55 ? 'WEEE!!' : 'WOOHOO!', 2.65);
      this.shoutCooldowns.sarimanok = 2.2;
    }

    // --- 4. Agos ng Diwata Rapids ---
    // React both to cascading waterfall splashes AND solid rock-wall / raft-to-raft bumper bounces!
    let bestSplash = Math.min(1, (physics?.diwataBump ?? 0) * 0.85);
    let splashRaftIdx = 0;
    const wfCoords: [number, number][] = [
      [34.2, -19.4],
      [45.2, -8.2],
      [42.0, 1.2],
    ];
    const bumpBoost = (physics?.diwataBump ?? 0) * 0.65;
    for (let ri = 0; ri < this.diwataRafts.length; ri++) {
      this.diwataRafts[ri].m.getWorldPosition(this._wPos);
      let nearWf = 0;
      for (const [wx, wz] of wfCoords) {
        const d = Math.hypot(this._wPos.x - wx, this._wPos.z - wz);
        nearWf = Math.max(nearWf, THREE.MathUtils.clamp(1 - d / 8.5, 0, 1));
      }
      const raftExcite = Math.min(1, nearWf + bumpBoost);
      if (raftExcite > bestSplash) {
        bestSplash = raftExcite;
        splashRaftIdx = ri;
      }
      for (let s = 0; s < 4; s++) {
        const rider = this.diwataRiders[ri * 4 + s];
        const lean = Math.sin(t * 2.6 + rider.ph) * (0.11 + bumpBoost * 0.14);
        this.poseRider(rider, t, dt, raftExcite * 0.85, (1 - raftExcite) * 0.25, lean, 0);
      }
    }
    this.diwataRafts[splashRaftIdx].m.getWorldPosition(this._snapshot.diwata.pos);
    this._snapshot.diwata.intensity = bestSplash;

    this.shoutCooldowns.diwata -= dt;
    if (bestSplash > 0.48 && this.shoutCooldowns.diwata <= 0) {
      this._wPos.copy(this._snapshot.diwata.pos);
      this._wPos.y += 1.9;
      const lbl = bumpBoost > 0.38 ? 'WHOA!!' : Math.random() < 0.6 ? 'SPLASH!' : 'WOOHOO!';
      this.spawnShout('diwata', this._wPos, lbl, 2.5);
      this.shoutCooldowns.diwata = 2.2;
    }

    // --- 5. Grand Carousel (Cheerful natural waving while spinning, relaxed settle during boarding) ---
    const carouselSpin = physics?.carouselSpinNorm ?? 1;
    const carouselWaveWeight = THREE.MathUtils.clamp((carouselSpin - 0.12) / 0.35, 0, 1);
    for (let i = 0; i < this.carouselRiders.length; i++) {
      this.poseRider(
        this.carouselRiders[i],
        t,
        dt,
        0,
        0,
        0,
        i % 2 === 0 ? carouselWaveWeight : 0
      );
    }

    // --- 6. Update Floating Comic Shout Callouts ---
    for (let i = 0; i < this.shoutPool.length; i++) {
      const b = this.shoutPool[i];
      if (!b.active) continue;
      b.age += dt;
      if (b.age >= b.life) {
        b.active = false;
        b.sprite.visible = false;
        continue;
      }
      const u = b.age / b.life;
      // Snappy pop-in overshoot then smooth upward float & fade out
      const pop = u < 0.16 ? Math.sin((u / 0.16) * (Math.PI * 0.65)) * 1.12 : 1.0 - (u - 0.16) * 0.12;
      const alpha = u < 0.12 ? u / 0.12 : u > 0.68 ? Math.max(0, 1 - (u - 0.68) / 0.32) : 1.0;
      b.sprite.position.set(b.origin.x, b.origin.y + u * 2.1, b.origin.z);
      b.sprite.scale.set(b.baseScale * pop, b.baseScale * 0.38 * pop, 1);
      b.mat.opacity = alpha * 0.94;
    }

    return this._snapshot;
  }
}
