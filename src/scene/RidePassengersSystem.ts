import * as THREE from 'three';
import { NavMode, RideId } from '../data/parkData';
import {
  createNeutralRiderPose,
  dampRiderPose,
  evaluateRiderBlendedPose,
  RiderPoseChannels,
} from './HumanAnimationKinematics';
import { getSeatedRiderGeometries } from './RealisticHumanBuilder';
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

export interface RideStationSeatTarget {
  riderIdx: number;
  rideId: RideId;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  forward: THREE.Vector3;
  straddle: boolean;
  scale: number;
}

export interface NpcSeatAppearance {
  shirtHex: number;
  pantsHex: number;
  skinHex: number;
  hairHex: number;
}

type HairKind = 'cap' | 'full' | 'short';

interface SeatedPassenger {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  mouth: THREE.Object3D;
  lArm: THREE.Group;
  rArm: THREE.Group;
  lLeg: THREE.Group;
  rLeg: THREE.Group;
  ph: number;
  baseTorsoX: number;
  povGroup: RideId | null;
  walkSeatRide: RideId | null;
  pose: RiderPoseChannels;
  idx: number;
  straddle: boolean;
  legSlot: number;
  hairKind: HairKind;
  hairSlot: number;
  skinHex: number;
  shirtHex: number;
  pantsHex: number;
  hairHex: number;
  carouselMountIdx: number;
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

function buildSeatedPassengerRig(
  seed: number,
  scale: number,
  straddle: boolean,
  povGroup: RideId | null
): SeatedPassenger {
  const root = new THREE.Group();
  root.scale.setScalar(scale);
  markDynamicSubtree(root);

  const skinHex = SKIN_TONES[seed % SKIN_TONES.length];
  const shirtHex = SHIRT_COLORS[(seed * 3 + 1) % SHIRT_COLORS.length];
  const pantsHex = PANTS_COLORS[(seed * 5 + 2) % PANTS_COLORS.length];
  const hairHex = HAIR_COLORS[seed % HAIR_COLORS.length];
  const hairKind: HairKind = seed % 4 === 0 ? 'cap' : seed % 2 === 0 ? 'full' : 'short';

  // Lightweight transform-only articulated rig (zero individual Mesh draw calls; rendered via 11 GPU InstancedMeshes!)
  const torso = new THREE.Group();
  root.add(torso);

  const head = new THREE.Group();
  head.position.set(0, 0.56, 0.008);
  torso.add(head);

  const mouth = new THREE.Object3D();
  mouth.position.set(0, -0.048, 0.098);
  mouth.scale.set(0.9, 0.18, 0.4);
  head.add(mouth);

  const lArm = new THREE.Group();
  lArm.position.set(-0.185, 0.405, 0);
  const rArm = new THREE.Group();
  rArm.position.set(0.185, 0.405, 0);
  torso.add(lArm, rArm);

  const lLeg = new THREE.Group();
  lLeg.position.set(straddle ? -0.14 : -0.085, 0.03, 0.02);
  const rLeg = new THREE.Group();
  rLeg.position.set(straddle ? 0.14 : 0.085, 0.03, 0.02);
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
    walkSeatRide: null,
    pose: createNeutralRiderPose(),
    idx: -1,
    straddle,
    legSlot: -1,
    hairKind,
    hairSlot: -1,
    skinHex,
    shirtHex,
    pantsHex,
    hairHex,
    carouselMountIdx: -1,
  };
}

const ZERO_SCALE_MAT = new THREE.Matrix4().makeScale(0, 0, 0);

export class RidePassengersSystem {
  private bakunawaRiders: SeatedPassenger[] = [];
  private towerRiders: SeatedPassenger[] = [];
  private sarimanokRiders: SeatedPassenger[] = [];
  private diwataRiders: SeatedPassenger[] = [];
  private carouselRiders: SeatedPassenger[] = [];
  private allRiders: SeatedPassenger[] = [];

  private bakunawaCars: THREE.Group[];
  private towerGondola: THREE.Group;
  private sarimanokVehicles: { sw: THREE.Group }[];
  private diwataRafts: { m: THREE.Group }[];
  private carouselMounts: CarouselMountRecord[];

  private instGroup = new THREE.Group();
  private torsoInst!: THREE.InstancedMesh;
  private headInst!: THREE.InstancedMesh;
  private armLInst!: THREE.InstancedMesh;
  private armRInst!: THREE.InstancedMesh;
  private mouthInst!: THREE.InstancedMesh;
  private capInst!: THREE.InstancedMesh;
  private hairFullInst!: THREE.InstancedMesh;
  private hairShortInst!: THREE.InstancedMesh;
  private seatedLegInst!: THREE.InstancedMesh;
  private straddleLegLInst!: THREE.InstancedMesh;
  private straddleLegRInst!: THREE.InstancedMesh;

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
  private _wQuat = new THREE.Quaternion();
  private _wColor = new THREE.Color();
  private _targetPose: RiderPoseChannels = createNeutralRiderPose();
  private npcHiddenSeats = new Set<number>();
  private walkRiderSeatIdx: number | null = null;
  private poseTick = 0;
  private hiddenRiders = new Uint8Array(128);
  private static readonly WF_COORDS: readonly [number, number][] = [
    [34.2, -19.4],
    [45.2, -8.2],
    [42.0, 1.2],
  ];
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
    this.carouselMounts = setup.carouselMounts;

    let seed = 1;

    // 1. Bakunawa Roller Coaster: 2 side-by-side riders in each of the 5 cars (10 riders)
    setup.bakunawaCars.forEach((car, ci) => {
      for (const sx of [-0.21, 0.21]) {
        const rider = buildSeatedPassengerRig(seed++, 0.92, false, ci === 0 ? 'bakunawa' : null);
        rider.walkSeatRide = ci === 0 && sx > 0 ? 'bakunawa' : null;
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
      const rider = buildSeatedPassengerRig(seed++, 0.98, false, isPovSeat ? 'gintongsusi' : null);
      rider.walkSeatRide = si === 3 ? 'gintongsusi' : null;
      rider.root.position.set(Math.cos(sa) * 3.36, -0.04, Math.sin(sa) * 3.36);
      rider.root.rotation.y = -sa + Math.PI / 2;
      setup.towerGondola.add(rider.root);
      this.towerRiders.push(rider);
    }

    // 3. Lipad ng Sarimanok: 2 riders inside each of the 4 sculpted bird-chariot cockpits (8 riders)
    setup.sarimanokVehicles.forEach((veh, vi) => {
      for (const sx of [-0.2, 0.2]) {
        const rider = buildSeatedPassengerRig(seed++, 0.86, false, vi === 0 ? 'sarimanok' : null);
        rider.walkSeatRide = vi === 0 && sx > 0 ? 'sarimanok' : null;
        rider.root.position.set(sx, -1.6, -0.06);
        veh.sw.add(rider.root);
        this.sarimanokRiders.push(rider);
      }
    });

    // 4. Agos ng Diwata Rapids: 4 riders seated facing inward around each circular raft (16 riders)
    setup.diwataRafts.forEach((raft, ri) => {
      for (let s = 0; s < 4; s++) {
        const a = (s / 4) * Math.PI * 2 + Math.PI / 4;
        const rider = buildSeatedPassengerRig(seed++, 0.94, false, ri === 0 ? 'diwata' : null);
        rider.walkSeatRide = ri === 0 && s === 0 ? 'diwata' : null;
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
        const rider = buildSeatedPassengerRig(
          seed++,
          mount.riderScale,
          true,
          mi === 0 ? 'carousel' : null
        );
        rider.walkSeatRide = mi === 0 ? 'carousel' : null;
        rider.carouselMountIdx = mi;
        rider.root.position.set(mount.saddleX, mount.saddleY, mount.saddleZ);
        rider.root.rotation.y = Math.PI / 2; // Face +X (creature forward direction)
        mount.m.add(rider.root);
        this.carouselRiders.push(rider);
      } else {
        for (const sx of [-0.26, 0.26]) {
          const rider = buildSeatedPassengerRig(seed++, mount.riderScale, false, null);
          rider.walkSeatRide = null;
          rider.carouselMountIdx = mi;
          rider.root.position.set(mount.saddleX + sx, mount.saddleY, mount.saddleZ);
          mount.m.add(rider.root);
          this.carouselRiders.push(rider);
        }
      }
    });

    // Build 11 GPU-Instanced Meshes collapsing all 56 riders (448 meshes -> 11 draw calls!)
    this.allRiders = [
      ...this.bakunawaRiders,
      ...this.towerRiders,
      ...this.sarimanokRiders,
      ...this.diwataRiders,
      ...this.carouselRiders,
    ];
    let capCount = 0;
    let hairFullCount = 0;
    let hairShortCount = 0;
    let seatedLegRiderCount = 0;
    let straddleCount = 0;
    for (let i = 0; i < this.allRiders.length; i++) {
      const r = this.allRiders[i];
      r.idx = i;
      if (r.hairKind === 'cap') r.hairSlot = capCount++;
      else if (r.hairKind === 'full') r.hairSlot = hairFullCount++;
      else r.hairSlot = hairShortCount++;
      if (r.straddle) r.legSlot = straddleCount++;
      else r.legSlot = seatedLegRiderCount++;
    }

    const geos = getSeatedRiderGeometries();
    const mouthGeo = new THREE.SphereGeometry(0.03, 6, 5);
    const shirtInstMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.66 });
    const skinInstMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68 });
    const pantsInstMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
    const hairInstMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 });
    const mouthMat = new THREE.MeshBasicMaterial({ color: 0x3b0b12 });

    const mkInst = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number) => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.instGroup.add(m);
      return m;
    };

    const total = this.allRiders.length;
    this.torsoInst = mkInst(geos.torso, shirtInstMat, total);
    this.headInst = mkInst(geos.head, skinInstMat, total);
    this.armLInst = mkInst(geos.armLeft, shirtInstMat, total);
    this.armRInst = mkInst(geos.armRight, shirtInstMat, total);
    this.mouthInst = mkInst(mouthGeo, mouthMat, total);
    this.capInst = mkInst(geos.cap, shirtInstMat, capCount);
    this.hairFullInst = mkInst(geos.hairFull, hairInstMat, hairFullCount);
    this.hairShortInst = mkInst(geos.hairShort, hairInstMat, hairShortCount);
    this.seatedLegInst = mkInst(geos.seatedLeg, pantsInstMat, seatedLegRiderCount * 2);
    this.straddleLegLInst = mkInst(geos.straddleLegLeft, pantsInstMat, straddleCount);
    this.straddleLegRInst = mkInst(geos.straddleLegRight, pantsInstMat, straddleCount);

    const tmpCol = new THREE.Color();
    for (let i = 0; i < total; i++) {
      const r = this.allRiders[i];
      tmpCol.setHex(r.shirtHex);
      this.torsoInst.setColorAt(i, tmpCol);
      this.armLInst.setColorAt(i, tmpCol);
      this.armRInst.setColorAt(i, tmpCol);
      tmpCol.setHex(r.skinHex);
      this.headInst.setColorAt(i, tmpCol);

      if (r.hairKind === 'cap') {
        tmpCol.setHex(r.shirtHex);
        this.capInst.setColorAt(r.hairSlot, tmpCol);
      } else if (r.hairKind === 'full') {
        tmpCol.setHex(r.hairHex);
        this.hairFullInst.setColorAt(r.hairSlot, tmpCol);
      } else {
        tmpCol.setHex(r.hairHex);
        this.hairShortInst.setColorAt(r.hairSlot, tmpCol);
      }

      tmpCol.setHex(r.pantsHex);
      if (r.straddle) {
        this.straddleLegLInst.setColorAt(r.legSlot, tmpCol);
        this.straddleLegRInst.setColorAt(r.legSlot, tmpCol);
      } else {
        this.seatedLegInst.setColorAt(r.legSlot * 2, tmpCol);
        this.seatedLegInst.setColorAt(r.legSlot * 2 + 1, tmpCol);
      }
    }
    [
      this.torsoInst,
      this.headInst,
      this.armLInst,
      this.armRInst,
      this.capInst,
      this.hairFullInst,
      this.hairShortInst,
      this.seatedLegInst,
      this.straddleLegLInst,
      this.straddleLegRInst,
    ].forEach((im) => {
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    });

    this.instGroup.name = 'RidePassengersInstancedRoot';
    markDynamicSubtree(this.instGroup);
    setup.scene.add(this.instGroup);
    this.syncInstancedRiders();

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

  private walkRiderRide: RideId | null = null;

  public setWalkRider(rideId: RideId | null, customSeatRiderIdx: number | null = null) {
    if (this.walkRiderRide === rideId && this.walkRiderSeatIdx === customSeatRiderIdx) return;
    this.walkRiderRide = rideId;
    this.walkRiderSeatIdx = rideId !== null ? customSeatRiderIdx : null;
    this.refreshPassengerVisibility();
  }

  public setViewContext(mode: NavMode, povRide: RideId) {
    this.curMode = mode;
    this.curPovRide = povRide;
    this.refreshPassengerVisibility();
  }

  private getRidersForRide(rideId: RideId): SeatedPassenger[] {
    if (rideId === 'bakunawa') return this.bakunawaRiders;
    if (rideId === 'gintongsusi') return this.towerRiders;
    if (rideId === 'sarimanok') return this.sarimanokRiders;
    if (rideId === 'diwata') return this.diwataRiders;
    return this.carouselRiders;
  }

  /**
   * Finds the physically closest ride seat on the stopped station vehicle so NPCs & Walk Mode
   * players walk cleanly to the nearest seat instead of cutting across a ride!
   */
  public findNearestStationSeat(
    rideId: RideId,
    refX: number,
    refZ: number,
    excludeBusySeats = true
  ): RideStationSeatTarget | null {
    const list = this.getRidersForRide(rideId);
    let candidates = list;
    // Limit to the vehicle actually docked at the loading station (Glider 0 for Sarimanok, Raft 0 for Diwata)
    if (rideId === 'sarimanok') {
      candidates = list.slice(0, 2);
    } else if (rideId === 'diwata') {
      candidates = list.slice(0, 4);
    }

    let best: SeatedPassenger | null = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const r = candidates[i];
      if (excludeBusySeats) {
        if (this.npcHiddenSeats.has(r.idx)) continue;
        if (this.walkRiderRide === rideId) {
          const isWalkSlot =
            this.walkRiderSeatIdx !== null
              ? r.idx === this.walkRiderSeatIdx
              : r.walkSeatRide === rideId;
          if (isWalkSlot) continue;
        }
      }
      r.root.updateWorldMatrix(true, false);
      r.root.getWorldPosition(this._wPos);
      const dx = this._wPos.x - refX;
      const dz = this._wPos.z - refZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = r;
      }
    }

    if (!best) return null;
    best.root.updateWorldMatrix(true, false);
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    best.root.getWorldPosition(pos);
    best.root.getWorldQuaternion(quat);
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(quat).normalize();

    return {
      riderIdx: best.idx,
      rideId,
      position: pos,
      quaternion: quat,
      forward,
      straddle: best.straddle,
      scale: best.root.scale.x,
    };
  }

  /**
   * Samples live world-space seat position & orientation (SeatedPassenger forward is +Z) for an active rider slot.
   */
  public sampleSeatWorldPose(
    riderIdx: number,
    outPos: THREE.Vector3,
    outQuat: THREE.Quaternion,
    outForward?: THREE.Vector3
  ): boolean {
    const r = this.allRiders[riderIdx];
    if (!r) return false;
    r.root.updateWorldMatrix(true, false);
    r.root.getWorldPosition(outPos);
    r.root.getWorldQuaternion(outQuat);
    if (outForward) {
      outForward.set(0, 0, 1).applyQuaternion(outQuat).normalize();
    }
    return true;
  }

  /**
   * Hides an empty seat while an NPC guest is physically hopping into it, then re-enables the
   * seat with the NPC's exact clothing/skin/hair colors for a zero-pop seamless handoff!
   */
  public setNpcSeatBoarding(
    riderIdx: number,
    hidden: boolean,
    appearance?: NpcSeatAppearance
  ) {
    const r = this.allRiders[riderIdx];
    if (!r) return;
    if (hidden) {
      this.npcHiddenSeats.add(riderIdx);
    } else {
      this.npcHiddenSeats.delete(riderIdx);
      if (appearance) {
        r.shirtHex = appearance.shirtHex;
        r.pantsHex = appearance.pantsHex;
        r.skinHex = appearance.skinHex;
        r.hairHex = appearance.hairHex;

        this._wColor.setHex(r.shirtHex);
        this.torsoInst.setColorAt(r.idx, this._wColor);
        this.armLInst.setColorAt(r.idx, this._wColor);
        this.armRInst.setColorAt(r.idx, this._wColor);
        if (this.torsoInst.instanceColor) this.torsoInst.instanceColor.needsUpdate = true;
        if (this.armLInst.instanceColor) this.armLInst.instanceColor.needsUpdate = true;
        if (this.armRInst.instanceColor) this.armRInst.instanceColor.needsUpdate = true;

        this._wColor.setHex(r.skinHex);
        this.headInst.setColorAt(r.idx, this._wColor);
        if (this.headInst.instanceColor) this.headInst.instanceColor.needsUpdate = true;

        if (r.hairKind === 'cap') {
          this._wColor.setHex(r.shirtHex);
          this.capInst.setColorAt(r.hairSlot, this._wColor);
          if (this.capInst.instanceColor) this.capInst.instanceColor.needsUpdate = true;
        } else if (r.hairKind === 'full') {
          this._wColor.setHex(r.hairHex);
          this.hairFullInst.setColorAt(r.hairSlot, this._wColor);
          if (this.hairFullInst.instanceColor) this.hairFullInst.instanceColor.needsUpdate = true;
        } else {
          this._wColor.setHex(r.hairHex);
          this.hairShortInst.setColorAt(r.hairSlot, this._wColor);
          if (this.hairShortInst.instanceColor) this.hairShortInst.instanceColor.needsUpdate = true;
        }

        this._wColor.setHex(r.pantsHex);
        if (r.straddle) {
          this.straddleLegLInst.setColorAt(r.legSlot, this._wColor);
          this.straddleLegRInst.setColorAt(r.legSlot, this._wColor);
          if (this.straddleLegLInst.instanceColor) this.straddleLegLInst.instanceColor.needsUpdate = true;
          if (this.straddleLegRInst.instanceColor) this.straddleLegRInst.instanceColor.needsUpdate = true;
        } else {
          this.seatedLegInst.setColorAt(r.legSlot * 2, this._wColor);
          this.seatedLegInst.setColorAt(r.legSlot * 2 + 1, this._wColor);
          if (this.seatedLegInst.instanceColor) this.seatedLegInst.instanceColor.needsUpdate = true;
        }
      }
    }
    this.refreshPassengerVisibility();
  }

  public getSeatAppearance(riderIdx: number): NpcSeatAppearance | null {
    const r = this.allRiders[riderIdx];
    if (!r) return null;
    return {
      shirtHex: r.shirtHex,
      pantsHex: r.pantsHex,
      skinHex: r.skinHex,
      hairHex: r.hairHex,
    };
  }

  /**
   * Maps the local seat index chosen by RidePhysicsSystem.selectNearestWalkSeat() to
   * the exact SeatedPassenger.idx so that seat is cleared when the Walk Mode player boards.
   */
  public getRiderIdxForWalkSeat(rideId: RideId, localSeatIdx: number): number | null {
    if (rideId === 'carousel') {
      const r = this.carouselRiders.find((c) => c.carouselMountIdx === localSeatIdx);
      return r ? r.idx : null;
    }
    if (rideId === 'gintongsusi') {
      return this.towerRiders[localSeatIdx]?.idx ?? null;
    }
    if (rideId === 'diwata') {
      return this.diwataRiders[localSeatIdx]?.idx ?? null;
    }
    if (rideId === 'bakunawa') {
      return this.bakunawaRiders[1]?.idx ?? this.bakunawaRiders[0]?.idx ?? null;
    }
    if (rideId === 'sarimanok') {
      return this.sarimanokRiders[1]?.idx ?? this.sarimanokRiders[0]?.idx ?? null;
    }
    return null;
  }

  private refreshPassengerVisibility() {
    const allGroups = [
      this.bakunawaRiders,
      this.towerRiders,
      this.sarimanokRiders,
      this.diwataRiders,
      this.carouselRiders,
    ];
    for (const grp of allGroups) {
      for (const r of grp) {
        const hideForPov = this.curMode === 'pov' && r.povGroup === this.curPovRide;
        const hideForWalkRider =
          this.walkRiderRide !== null &&
          (this.walkRiderSeatIdx !== null
            ? r.idx === this.walkRiderSeatIdx
            : r.walkSeatRide === this.walkRiderRide);
        const hideForNpcBoard = this.npcHiddenSeats.has(r.idx);
        r.root.visible = !hideForPov && !hideForWalkRider && !hideForNpcBoard;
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
    this.poseTick++;
    // Pace articulated rider gesture/arm kinematics at 30Hz (or full 60Hz in POV close-up)
    // while keeping syncInstancedRiders locked to vehicles at full 60Hz (zero ride-seat lag!)
    const updatePoses = this.curMode === 'pov' || this.poseTick <= 2 || (this.poseTick & 1) === 0;
    const poseDt = this.curMode === 'pov' ? dt : dt * 2;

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

    if (updatePoses) {
      for (let i = 0; i < this.bakunawaRiders.length; i++) {
        this.poseRider(this.bakunawaRiders[i], t, poseDt, bThrill, bBrace, 0, 0);
      }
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

    if (updatePoses) {
      for (let i = 0; i < this.towerRiders.length; i++) {
        this.poseRider(this.towerRiders[i], t, poseDt, tThrill, tBrace, 0, 0);
      }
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
    if (updatePoses) {
      for (let i = 0; i < this.sarimanokRiders.length; i++) {
        const lean = THREE.MathUtils.clamp(-sarimanokBank * 0.45, -0.26, 0.26);
        this.poseRider(this.sarimanokRiders[i], t, poseDt, sThrill, 0, lean, sThrill < 0.2 ? 0.55 : 0);
      }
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
    const wfCoords = RidePassengersSystem.WF_COORDS;
    const bumpBoost = (physics?.diwataBump ?? 0) * 0.65;
    for (let ri = 0; ri < this.diwataRafts.length; ri++) {
      this.diwataRafts[ri].m.getWorldPosition(this._wPos);
      let nearWf = 0;
      for (let wi = 0; wi < wfCoords.length; wi++) {
        const d = Math.hypot(this._wPos.x - wfCoords[wi][0], this._wPos.z - wfCoords[wi][1]);
        nearWf = Math.max(nearWf, THREE.MathUtils.clamp(1 - d / 8.5, 0, 1));
      }
      const raftExcite = Math.min(1, nearWf + bumpBoost);
      if (raftExcite > bestSplash) {
        bestSplash = raftExcite;
        splashRaftIdx = ri;
      }
      if (updatePoses) {
        for (let s = 0; s < 4; s++) {
          const rider = this.diwataRiders[ri * 4 + s];
          const lean = Math.sin(t * 2.6 + rider.ph) * (0.11 + bumpBoost * 0.14);
          this.poseRider(rider, t, poseDt, raftExcite * 0.85, (1 - raftExcite) * 0.25, lean, 0);
        }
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
    if (updatePoses) {
      for (let i = 0; i < this.carouselRiders.length; i++) {
        this.poseRider(
          this.carouselRiders[i],
          t,
          poseDt,
          0,
          0,
          0,
          i % 2 === 0 ? carouselWaveWeight : 0
        );
      }
    }

    // --- 6. Sync all 56 articulated passenger rigs into 11 GPU InstancedMeshes ---
    this.syncInstancedRiders();

    // --- 7. Update Floating Comic Shout Callouts ---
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

  private syncInstancedRiders() {
    // Ensure parent ride vehicle world matrices reflect the latest physics step before reading limb transforms
    for (let i = 0; i < this.bakunawaCars.length; i++) {
      this.bakunawaCars[i].updateWorldMatrix(true, false);
    }
    this.towerGondola.updateWorldMatrix(true, false);
    for (let i = 0; i < this.sarimanokVehicles.length; i++) {
      this.sarimanokVehicles[i].sw.updateWorldMatrix(true, false);
    }
    for (let i = 0; i < this.diwataRafts.length; i++) {
      this.diwataRafts[i].m.updateWorldMatrix(true, false);
    }
    for (let i = 0; i < this.carouselMounts.length; i++) {
      this.carouselMounts[i].m.updateWorldMatrix(true, false);
    }

    for (let i = 0; i < this.allRiders.length; i++) {
      const r = this.allRiders[i];
      if (!r.root.visible) {
        if (!this.hiddenRiders[i]) {
          this.hiddenRiders[i] = 1;
          this.torsoInst.setMatrixAt(i, ZERO_SCALE_MAT);
          this.headInst.setMatrixAt(i, ZERO_SCALE_MAT);
          this.armLInst.setMatrixAt(i, ZERO_SCALE_MAT);
          this.armRInst.setMatrixAt(i, ZERO_SCALE_MAT);
          this.mouthInst.setMatrixAt(i, ZERO_SCALE_MAT);
          if (r.hairKind === 'cap') this.capInst.setMatrixAt(r.hairSlot, ZERO_SCALE_MAT);
          else if (r.hairKind === 'full') this.hairFullInst.setMatrixAt(r.hairSlot, ZERO_SCALE_MAT);
          else this.hairShortInst.setMatrixAt(r.hairSlot, ZERO_SCALE_MAT);
          if (r.straddle) {
            this.straddleLegLInst.setMatrixAt(r.legSlot, ZERO_SCALE_MAT);
            this.straddleLegRInst.setMatrixAt(r.legSlot, ZERO_SCALE_MAT);
          } else {
            this.seatedLegInst.setMatrixAt(r.legSlot * 2, ZERO_SCALE_MAT);
            this.seatedLegInst.setMatrixAt(r.legSlot * 2 + 1, ZERO_SCALE_MAT);
          }
        }
        continue;
      }
      this.hiddenRiders[i] = 0;

      r.root.updateMatrixWorld(true);
      this.torsoInst.setMatrixAt(i, r.torso.matrixWorld);
      this.headInst.setMatrixAt(i, r.head.matrixWorld);
      this.armLInst.setMatrixAt(i, r.lArm.matrixWorld);
      this.armRInst.setMatrixAt(i, r.rArm.matrixWorld);
      this.mouthInst.setMatrixAt(i, r.mouth.matrixWorld);
      if (r.hairKind === 'cap') this.capInst.setMatrixAt(r.hairSlot, r.head.matrixWorld);
      else if (r.hairKind === 'full') this.hairFullInst.setMatrixAt(r.hairSlot, r.head.matrixWorld);
      else this.hairShortInst.setMatrixAt(r.hairSlot, r.head.matrixWorld);

      if (r.straddle) {
        this.straddleLegLInst.setMatrixAt(r.legSlot, r.lLeg.matrixWorld);
        this.straddleLegRInst.setMatrixAt(r.legSlot, r.rLeg.matrixWorld);
      } else {
        this.seatedLegInst.setMatrixAt(r.legSlot * 2, r.lLeg.matrixWorld);
        this.seatedLegInst.setMatrixAt(r.legSlot * 2 + 1, r.rLeg.matrixWorld);
      }
    }

    this.torsoInst.instanceMatrix.needsUpdate = true;
    this.headInst.instanceMatrix.needsUpdate = true;
    this.armLInst.instanceMatrix.needsUpdate = true;
    this.armRInst.instanceMatrix.needsUpdate = true;
    this.mouthInst.instanceMatrix.needsUpdate = true;
    this.capInst.instanceMatrix.needsUpdate = true;
    this.hairFullInst.instanceMatrix.needsUpdate = true;
    this.hairShortInst.instanceMatrix.needsUpdate = true;
    this.seatedLegInst.instanceMatrix.needsUpdate = true;
    this.straddleLegLInst.instanceMatrix.needsUpdate = true;
    this.straddleLegRInst.instanceMatrix.needsUpdate = true;
  }
}
