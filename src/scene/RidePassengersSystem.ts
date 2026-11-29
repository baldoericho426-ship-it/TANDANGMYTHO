import * as THREE from 'three';
import { NavMode, RideId } from '../data/parkData';
import { mkTex } from './texturesAndShaders';
import { markDynamicSubtree } from './SceneOptimizer';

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
  carouselMounts: { m: THREE.Group }[];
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
  chestGeo: THREE.BoxGeometry;
  skullGeo: THREE.SphereGeometry;
  capGeo: THREE.SphereGeometry;
  brimGeo: THREE.BoxGeometry;
  hairGeo: THREE.SphereGeometry;
  eyeGeo: THREE.SphereGeometry;
  mouthGeo: THREE.SphereGeometry;
  sleeveGeo: THREE.CylinderGeometry;
  forearmGeo: THREE.CylinderGeometry;
  handGeo: THREE.SphereGeometry;
  thighGeo: THREE.CylinderGeometry;
  shinGeo: THREE.CylinderGeometry;
  skinMats: THREE.MeshStandardMaterial[];
  shirtMats: THREE.MeshStandardMaterial[];
  pantsMats: THREE.MeshStandardMaterial[];
  hairMats: THREE.MeshStandardMaterial[];
  mouthMat: THREE.MeshBasicMaterial;
  eyeMat: THREE.MeshBasicMaterial;
}

function createRiderAssetPool(): RiderAssetPool {
  return {
    chestGeo: new THREE.BoxGeometry(0.28, 0.36, 0.18),
    skullGeo: new THREE.SphereGeometry(0.135, 8, 7),
    capGeo: new THREE.SphereGeometry(0.145, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.56),
    brimGeo: new THREE.BoxGeometry(0.18, 0.025, 0.14),
    hairGeo: new THREE.SphereGeometry(0.144, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.62),
    eyeGeo: new THREE.SphereGeometry(0.018, 5, 4),
    mouthGeo: new THREE.SphereGeometry(0.036, 6, 5),
    sleeveGeo: new THREE.CylinderGeometry(0.046, 0.042, 0.16, 6),
    forearmGeo: new THREE.CylinderGeometry(0.038, 0.034, 0.22, 6),
    handGeo: new THREE.SphereGeometry(0.042, 6, 5),
    thighGeo: new THREE.CylinderGeometry(0.056, 0.05, 0.28, 6),
    shinGeo: new THREE.CylinderGeometry(0.048, 0.042, 0.26, 6),
    skinMats: SKIN_TONES.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.72 })),
    shirtMats: SHIRT_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.68 })),
    pantsMats: PANTS_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.82 })),
    hairMats: HAIR_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 })),
    mouthMat: new THREE.MeshBasicMaterial({ color: 0x3b0b12 }),
    eyeMat: new THREE.MeshBasicMaterial({ color: 0x121014 }),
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

  // Torso pivot at hips (y = 0)
  const torso = new THREE.Group();
  root.add(torso);

  const chest = new THREE.Mesh(pool.chestGeo, shirtM);
  chest.position.y = 0.2;
  torso.add(chest);

  // Head pivot atop torso
  const head = new THREE.Group();
  head.position.set(0, 0.44, 0.01);
  torso.add(head);

  const skull = new THREE.Mesh(pool.skullGeo, skinM);
  skull.position.y = 0.08;
  head.add(skull);

  // Hair cap or stylized park cap
  if (seed % 4 === 0) {
    const cap = new THREE.Mesh(pool.capGeo, shirtM);
    cap.position.y = 0.1;
    head.add(cap);
    const brim = new THREE.Mesh(pool.brimGeo, shirtM);
    brim.position.set(0, 0.12, 0.12);
    head.add(brim);
  } else {
    const hair = new THREE.Mesh(pool.hairGeo, hairM);
    hair.position.set(0, 0.1, -0.02);
    head.add(hair);
  }

  // Expressive eyes + shouting open mouth (scales up during thrills!)
  for (const sx of [-0.048, 0.048]) {
    const eye = new THREE.Mesh(pool.eyeGeo, pool.eyeMat);
    eye.position.set(sx, 0.095, 0.122);
    head.add(eye);
  }
  const mouth = new THREE.Mesh(pool.mouthGeo, pool.mouthMat);
  mouth.position.set(0, 0.032, 0.126);
  mouth.scale.set(0.9, 0.18, 0.4);
  head.add(mouth);

  // Articulated Arms pivoting at shoulders
  const makeArm = (side: -1 | 1): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.17, 0.34, 0);
    const sleeve = new THREE.Mesh(pool.sleeveGeo, shirtM);
    sleeve.position.y = -0.07;
    arm.add(sleeve);
    const forearm = new THREE.Mesh(pool.forearmGeo, skinM);
    forearm.position.y = -0.24;
    arm.add(forearm);
    const hand = new THREE.Mesh(pool.handGeo, skinM);
    hand.position.y = -0.36;
    arm.add(hand);
    return arm;
  };
  const lArm = makeArm(-1);
  const rArm = makeArm(1);
  torso.add(lArm, rArm);

  // Seated Legs (forward bent or straddling Carousel rooster)
  const makeLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * (straddle ? 0.14 : 0.075), 0.03, 0.04);
    const thigh = new THREE.Mesh(pool.thighGeo, pantsM);
    if (straddle) {
      thigh.rotation.z = side * 0.42;
      thigh.position.set(side * 0.08, -0.14, 0.02);
    } else {
      thigh.rotation.x = Math.PI * 0.48;
      thigh.position.set(0, -0.02, 0.14);
      const shin = new THREE.Mesh(pool.shinGeo, pantsM);
      shin.position.set(0, -0.14, 0.26);
      leg.add(shin);
    }
    leg.add(thigh);
    return leg;
  };
  const lLeg = makeLeg(-1);
  const rLeg = makeLeg(1);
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

  // Reusable zero-GC scratch vectors
  private _wPos = new THREE.Vector3();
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

    // 5. Grand Carousel: 1 rider per golden rooster + 2 riders per ornate kalesa carriage (12 riders)
    setup.carouselMounts.forEach((mount, mi) => {
      const isRooster = mi % 2 === 0;
      if (isRooster) {
        // Compensate for makeRooster(0.76, true) scale so rider matches park scale cleanly
        const rider = buildSeatedPassenger(pool, seed++, 0.92 / 0.76, true, mi === 0 ? 'carousel' : null);
        rider.root.position.set(-0.08, 2.02, 0);
        rider.root.rotation.y = Math.PI / 2; // Face +X (rooster forward direction)
        mount.m.add(rider.root);
        this.carouselRiders.push(rider);
      } else {
        for (const sx of [-0.26, 0.26]) {
          const rider = buildSeatedPassenger(pool, seed++, 0.9, false, null);
          rider.root.position.set(sx, 0.78, -0.14);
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
    thrill: number,
    brace: number,
    leanZ: number,
    wave: boolean
  ) {
    if (!r.root.visible) return;
    const p = r.ph;

    if (thrill > 0.2) {
      // Excited fast-ride posture: BOTH arms thrown high, bouncing torso, wide shouting mouth!
      const cheerWave = Math.sin(t * 11.5 + p) * 0.24 * thrill;
      const lift = THREE.MathUtils.lerp(0.65, 2.85, thrill);
      r.lArm.rotation.x = -lift + cheerWave;
      r.rArm.rotation.x = -lift - cheerWave;
      r.lArm.rotation.z = -0.22 - thrill * 0.32;
      r.rArm.rotation.z = 0.22 + thrill * 0.32;

      r.torso.rotation.x = -0.18 * thrill + Math.sin(t * 9.0 + p) * 0.08 * thrill;
      r.torso.rotation.z = leanZ;
      r.head.rotation.x = -0.22 * thrill + Math.sin(t * 10 + p) * 0.08;
      r.head.rotation.y = Math.sin(t * 4.5 + p) * 0.2 * thrill;

      // Open shouting mouth scales dynamically with thrill intensity
      const shoutOpen = 0.45 + 0.85 * thrill + Math.sin(t * 14 + p) * 0.2 * thrill;
      r.mouth.scale.set(1.0 + 0.25 * thrill, Math.max(0.25, shoutOpen), 0.5);

      // Legs kick slightly outward during free-fall or high G airtime
      const kick = Math.sin(t * 10.5 + p) * 0.24 * thrill;
      r.lLeg.rotation.x = -0.15 * thrill + kick;
      r.rLeg.rotation.x = -0.15 * thrill - kick;
    } else if (brace > 0.2) {
      // Tense climb / summit hold / rapids brace: gripping lap bar / harness & looking around
      const shiver = Math.sin(t * 16 + p) * 0.04 * brace;
      r.lArm.rotation.x = -1.05;
      r.rArm.rotation.x = -1.05;
      r.lArm.rotation.z = 0.22;
      r.rArm.rotation.z = -0.22;
      r.torso.rotation.x = 0.14 * brace + shiver;
      r.torso.rotation.z = leanZ;
      r.head.rotation.x = 0.22 * brace;
      r.head.rotation.y = Math.sin(t * 2.2 + p) * 0.42;
      r.mouth.scale.set(0.85, 0.26, 0.4);
      r.lLeg.rotation.x = 0;
      r.rLeg.rotation.x = 0;
    } else if (wave) {
      // Gentle cheerful family ride (Grand Carousel): one hand holds pole/reins, other waves happily!
      r.lArm.rotation.x = -0.95;
      r.lArm.rotation.z = 0.12;
      r.rArm.rotation.x = -2.25 + Math.sin(t * 5.2 + p) * 0.22;
      r.rArm.rotation.z = 0.35 + Math.sin(t * 5.2 + p) * 0.35;
      r.torso.rotation.x = Math.sin(t * 2.4 + p) * 0.06;
      r.torso.rotation.z = Math.sin(t * 1.8 + p) * 0.05;
      r.head.rotation.x = -0.05;
      r.head.rotation.y = Math.sin(t * 1.5 + p) * 0.35;
      r.mouth.scale.set(0.95, 0.32, 0.4);
      r.lLeg.rotation.x = 0;
      r.rLeg.rotation.x = 0;
    } else {
      // Relaxed happy cruising
      r.lArm.rotation.x = -0.82 + Math.sin(t * 3.0 + p) * 0.12;
      r.rArm.rotation.x = -0.82 - Math.sin(t * 3.0 + p) * 0.12;
      r.lArm.rotation.z = 0.14;
      r.rArm.rotation.z = -0.14;
      r.torso.rotation.x = Math.sin(t * 2.8 + p) * 0.05;
      r.torso.rotation.z = leanZ;
      r.head.rotation.x = 0;
      r.head.rotation.y = Math.sin(t * 1.9 + p) * 0.3;
      r.mouth.scale.set(0.9, 0.22, 0.4);
      r.lLeg.rotation.x = 0;
      r.rLeg.rotation.x = 0;
    }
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
      this.poseRider(this.bakunawaRiders[i], t, bThrill, bBrace, 0, false);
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
      this.poseRider(this.towerRiders[i], t, tThrill, tBrace, 0, false);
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
      this.poseRider(this.sarimanokRiders[i], t, sThrill, 0, lean, sThrill < 0.2);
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
        const lean = Math.sin(t * 3.1 + rider.ph) * (0.14 + bumpBoost * 0.16);
        this.poseRider(rider, t, raftExcite * 0.88, raftExcite < 0.25 ? 0.3 : 0, lean, false);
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

    // --- 5. Grand Carousel (Cheerful waving while spinning, relaxed settle during boarding) ---
    const carouselMoving = (physics?.carouselSpinNorm ?? 1) > 0.15;
    for (let i = 0; i < this.carouselRiders.length; i++) {
      this.poseRider(this.carouselRiders[i], t, 0, 0, 0, carouselMoving && i % 2 === 0);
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
