import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applyTreeWindShader, WindUniforms } from './WindWeatherSystem';
import { markDynamicSubtree } from './SceneOptimizer';
import { ParkCollisionWorld } from './CollisionSystem';
import {
  buildLeafSprigCard,
  buildOrganicBranchSegment,
  getTreeBarkTextures,
  getTreeFoliageTextures,
} from './RealisticTreeBuilder';

export interface ParkFaunaContext {
  scene: THREE.Scene;
  groundY: (x: number, z: number) => number;
  glow: (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    s: number,
    mat?: THREE.SpriteMaterial,
    opt?: boolean
  ) => THREE.Sprite;
  gGold: THREE.SpriteMaterial;
  gWht: THREE.SpriteMaterial;
  windUniforms: WindUniforms;
}

export interface ParkFaunaRuntime {
  update: (t: number, dt: number, eco: boolean, collisionWorld?: ParkCollisionWorld) => void;
  setEco: (eco: boolean) => void;
}

// Exclusions exported so perimeter tree placement doesn't clip our high Philippine Eagle perch trees
export const FAUNA_EXCLUSIONS: [number, number, number][] = [
  [-58.5, 22.5, 4.2], // West Wall Lakeside Overlook Eagle Perch Tree
  [-3.0, -43.5, 4.2], // North Wall Sunrise Overlook Eagle Perch Tree
  [58.5, 11.5, 4.2], // East Wall Canopy Overlook Eagle Perch Tree
];

interface EagleRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  crest: THREE.Group;
  lWing: THREE.Group;
  rWing: THREE.Group;
  tail: THREE.Group;
}

interface PerchedEagle {
  rig: EagleRig;
  baseYaw: number;
  ph: number;
}

interface SoaringEagle {
  rig: EagleRig;
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  rz: number;
  speed: number;
  ph: number;
  altAmp: number;
}

interface CloudRatAgent {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
  homeX: number;
  homeZ: number;
  baseYaw: number;
  arcRadius: number;
  ph: number;
  cycleLen: number;
}

interface KoiAgent {
  root: THREE.Group;
  body: THREE.Group;
  tail: THREE.Group;
  lFin: THREE.Mesh;
  rFin: THREE.Mesh;
  ripple: THREE.Mesh | null;
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  rz: number;
  speed: number;
  ph: number;
  figure8: boolean;
  scale: number;
}

interface ButterflyAgent {
  root: THREE.Group;
  lWing: THREE.Group;
  rWing: THREE.Group;
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  rz: number;
  speed: number;
  ph: number;
}

function buildPhilippineEagle(scale: number, perched: boolean): EagleRig {
  const root = new THREE.Group();
  root.scale.setScalar(scale);
  markDynamicSubtree(root);

  // Authentic Haribon palette: deep espresso mantle, snowy cream chest, shaggy golden-brown crest, slate-blue hooked beak
  const brownM = new THREE.MeshStandardMaterial({
    color: 0x4b3222,
    roughness: 0.78,
    flatShading: true,
  });
  const darkWingM = new THREE.MeshStandardMaterial({
    color: 0x322016,
    roughness: 0.8,
    flatShading: true,
  });
  const whiteM = new THREE.MeshStandardMaterial({
    color: 0xf7f1e3,
    roughness: 0.72,
    flatShading: true,
  });
  const crestM = new THREE.MeshStandardMaterial({
    color: 0xd9b372,
    emissive: 0x422a0e,
    emissiveIntensity: 0.18,
    roughness: 0.74,
    flatShading: true,
  });
  const beakM = new THREE.MeshStandardMaterial({
    color: 0x5c7285,
    roughness: 0.45,
    metalness: 0.25,
    flatShading: true,
  });
  const talonM = new THREE.MeshStandardMaterial({
    color: 0xe6b43c,
    roughness: 0.55,
    flatShading: true,
  });
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xffd24c });

  const body = new THREE.Group();
  root.add(body);

  // Torso (upright when perched, horizontal when soaring)
  const torso = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 0), brownM);
  torso.scale.set(0.86, 1.32, 0.96);
  torso.position.set(0, 0.48, 0);
  body.add(torso);

  // Snowy white feathered chest shield
  const chest = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4, 0), whiteM);
  chest.scale.set(0.76, 1.18, 0.58);
  chest.position.set(0, 0.44, 0.24);
  body.add(chest);

  // Articulated Head & Iconic Shaggy Philippine Eagle Nape Crest
  const head = new THREE.Group();
  head.position.set(0, 1.06, 0.16);
  body.add(head);

  const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), whiteM);
  skull.scale.set(0.88, 0.92, 1.08);
  head.add(skull);

  // Bold arched slate-blue raptor beak
  const upperBeak = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.36, 5), beakM);
  upperBeak.rotation.x = Math.PI * 0.58;
  upperBeak.position.set(0, -0.02, 0.32);
  head.add(upperBeak);
  const beakHook = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 4), beakM);
  beakHook.rotation.x = Math.PI * 0.92;
  beakHook.position.set(0, -0.1, 0.44);
  head.add(beakHook);

  // Piercing golden raptor eyes
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 5, 5), eyeM);
    eye.position.set(sx * 0.18, 0.05, 0.16);
    head.add(eye);
  }

  // Iconic Shaggy Crown Crest Feathers (7 fanning lance-shaped plumes)
  const crest = new THREE.Group();
  crest.position.set(0, 0.16, -0.08);
  head.add(crest);
  for (let ci = 0; ci < 7; ci++) {
    const u = (ci / 6) * 2 - 1;
    const plume = new THREE.Mesh(
      new THREE.ConeGeometry(0.065, 0.38 - Math.abs(u) * 0.1, 4),
      ci % 2 === 0 ? crestM : brownM
    );
    plume.position.set(u * 0.2, 0.1 - Math.abs(u) * 0.04, -0.08 - Math.abs(u) * 0.05);
    plume.rotation.z = -u * 0.72;
    plume.rotation.x = -0.52;
    crest.add(plume);
  }

  // Sculpted Broad Low-Poly Wings (Left & Right Pivots)
  const makeWing = (side: -1 | 1): THREE.Group => {
    const wg = new THREE.Group();
    wg.position.set(side * 0.34, 0.72, -0.02);

    const innerWing = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.11, 0.62), brownM);
    innerWing.position.set(side * 0.56, 0, -0.05);
    wg.add(innerWing);

    const outerWing = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.05, 4), darkWingM);
    outerWing.scale.set(0.28, 1.0, 1.0);
    outerWing.rotation.z = -side * Math.PI * 0.5;
    outerWing.position.set(side * 1.48, -0.02, -0.14);
    wg.add(outerWing);

    // Underside pale cream covert accent
    const underWing = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.04, 0.48), whiteM);
    underWing.position.set(side * 0.54, -0.06, -0.03);
    wg.add(underWing);

    // 3 Splayed Primary Finger Feathers at wingtip
    for (let f = 0; f < 3; f++) {
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.42, 4), darkWingM);
      tip.rotation.z = -side * (Math.PI * 0.5 + (f - 1) * 0.16);
      tip.rotation.y = side * (f - 1) * 0.18;
      tip.position.set(side * 1.98, 0.02, -0.04 - f * 0.14);
      wg.add(tip);
    }

    return wg;
  };

  const lWing = makeWing(-1);
  const rWing = makeWing(1);
  body.add(lWing, rWing);

  // Broad Barred Tail Fan
  const tail = new THREE.Group();
  tail.position.set(0, 0.08, -0.34);
  body.add(tail);
  for (let ti = -1; ti <= 1; ti++) {
    const tf = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.85), ti === 0 ? brownM : darkWingM);
    tf.position.set(ti * 0.16, -0.04, -0.36);
    tf.rotation.y = ti * 0.22;
    tail.add(tf);
  }

  if (perched) {
    // Sturdy golden talons gripping branch
    for (const sx of [-0.18, 0.18]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.36, 5), talonM);
      leg.position.set(sx, -0.14, 0.06);
      body.add(leg);
      const claw = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.22), talonM);
      claw.position.set(sx, -0.3, 0.1);
      body.add(claw);
    }
    // Folded majestic perched wing posture
    lWing.rotation.set(0.2, 0.45, 1.18);
    rWing.rotation.set(0.2, -0.45, -1.18);
    tail.rotation.x = -0.82;
  } else {
    // Horizontal soaring raptor posture
    body.rotation.x = Math.PI * 0.44;
    head.rotation.x = -Math.PI * 0.38;
    tail.rotation.x = -Math.PI * 0.42;
  }

  return { root, body, head, crest, lWing, rWing, tail };
}

function buildHighPerchTree(
  x: number,
  y: number,
  z: number,
  faceYaw: number,
  windUniforms: WindUniforms
): { tree: THREE.Group; perchPos: THREE.Vector3 } {
  const tree = new THREE.Group();
  tree.position.set(x, y, z);
  tree.rotation.y = faceYaw;

  const barkTex = getTreeBarkTextures(4);
  const folTex = getTreeFoliageTextures(4);

  const barkM = new THREE.MeshStandardMaterial({
    color: 0xd8c8ba,
    map: barkTex.broadleafMap,
    bumpMap: barkTex.broadleafBump,
    bumpScale: 0.16,
    roughness: 0.92,
  });
  const leafM = new THREE.MeshStandardMaterial({
    color: 0x265930,
    map: folTex.leafVolumeMap,
    bumpMap: folTex.leafVolumeBump,
    bumpScale: 0.16,
    roughness: 0.80,
  });
  applyTreeWindShader(leafM, windUniforms, {
    baseY: 0,
    heightSpan: 11.0,
    swayAmp: 0.30,
    flutterAmp: 0.075,
    tag: 'fauna-perch-leaf-dark',
  });
  const sprigM = new THREE.MeshStandardMaterial({
    color: 0x3b7a40,
    map: folTex.leafSprigMap,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.74,
  });
  applyTreeWindShader(sprigM, windUniforms, {
    baseY: 0,
    heightSpan: 11.0,
    swayAmp: 0.38,
    flutterAmp: 0.13,
    tag: 'fauna-perch-sprig',
  });

  // Helper to normalize & merge parts cleanly into a single draw call per material
  const mergeParts = (parts: THREE.BufferGeometry[]) => {
    const norm = parts.map((raw) => {
      const g = raw.index ? raw.toNonIndexed() : raw.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) {
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      }
      return g;
    });
    const merged = mergeGeometries(norm, false);
    norm.forEach((g) => g.dispose());
    parts.forEach((g) => g.dispose());
    return merged!;
  };

  // Sculpted graceful heritage Narra trunk (slender natural taper 0.44 -> 0.16 over 9.6m instead of fat cylinder!)
  const barkParts: THREE.BufferGeometry[] = [];
  barkParts.push(
    buildOrganicBranchSegment(
      [
        new THREE.Vector3(0, -0.2, 0),
        new THREE.Vector3(-0.08, 2.4, 0.08),
        new THREE.Vector3(0.14, 5.4, -0.06),
        new THREE.Vector3(0.08, 8.2, -0.18),
        new THREE.Vector3(-0.04, 9.75, -0.45),
      ],
      0.44,
      0.14,
      12,
      9,
      2.3
    )
  );

  // 5 Sculpted organic buttress root spurs gripping the earth
  for (let r = 0; r < 5; r++) {
    const ra = (r / 5) * Math.PI * 2 + 0.35;
    barkParts.push(
      buildOrganicBranchSegment(
        [
          new THREE.Vector3(Math.cos(ra) * 0.22, 1.05, Math.sin(ra) * 0.22),
          new THREE.Vector3(Math.cos(ra) * 0.72, 0.24, Math.sin(ra) * 0.72),
          new THREE.Vector3(Math.cos(ra) * 1.18, -0.18, Math.sin(ra) * 1.18),
        ],
        0.18,
        0.045,
        4,
        6,
        9.1 + r
      )
    );
  }

  // 5 Sweeping structural crown boughs arching behind and above the eagle lookout perch
  const crownBoughs: [THREE.Vector3[], number, number][] = [
    [
      [new THREE.Vector3(0.05, 7.2, -0.12), new THREE.Vector3(-1.35, 8.35, -0.68), new THREE.Vector3(-2.65, 9.25, -1.05)],
      0.17,
      0.045,
    ],
    [
      [new THREE.Vector3(0.10, 7.45, -0.14), new THREE.Vector3(1.55, 8.45, -0.58), new THREE.Vector3(2.85, 9.15, -0.92)],
      0.16,
      0.045,
    ],
    [
      [new THREE.Vector3(0.04, 8.15, -0.24), new THREE.Vector3(-0.35, 9.55, -1.65), new THREE.Vector3(-0.68, 10.45, -2.75)],
      0.14,
      0.04,
    ],
    [
      [new THREE.Vector3(0.02, 8.65, -0.32), new THREE.Vector3(0.82, 10.15, -1.42), new THREE.Vector3(1.58, 11.05, -2.15)],
      0.13,
      0.038,
    ],
    [
      [new THREE.Vector3(-0.02, 8.95, -0.38), new THREE.Vector3(-0.92, 10.45, -0.65), new THREE.Vector3(-1.62, 11.25, -0.52)],
      0.12,
      0.035,
    ],
  ];
  crownBoughs.forEach(([pts, r0, r1], idx) => {
    barkParts.push(buildOrganicBranchSegment(pts, r0, r1, 6, 6, 15.2 + idx * 2.1));
  });

  // Sculpted protruding Eagle Lookout Bough sweeping cleanly to the exact perch point (0.15, 9.65, 2.05)
  barkParts.push(
    buildOrganicBranchSegment(
      [
        new THREE.Vector3(0.10, 8.25, -0.05),
        new THREE.Vector3(0.14, 9.12, 1.02),
        new THREE.Vector3(0.15, 9.52, 2.12),
        new THREE.Vector3(0.16, 9.60, 2.52),
      ],
      0.16,
      0.065,
      6,
      7,
      33.7
    )
  );

  const trunkMesh = new THREE.Mesh(mergeParts(barkParts), barkM);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  tree.add(trunkMesh);

  // Compact flattened inner shadow pads tucked deep behind the lookout bough (zero giant potato balls!)
  const coreParts: THREE.BufferGeometry[] = [];
  const coreSpecs: [number, number, number, number, number, number][] = [
    [-0.1, 10.15, -1.15, 1.65, 0.72, 1.48],
    [-1.75, 9.25, -0.88, 1.28, 0.56, 1.16],
    [1.82, 9.18, -0.78, 1.25, 0.55, 1.15],
    [-0.25, 10.75, -1.85, 1.18, 0.58, 1.10],
  ];
  coreSpecs.forEach(([cx, cy, cz, rx, ry, rz], idx) => {
    const g = new THREE.IcosahedronGeometry(1.0, 1);
    const p = g.attributes.position;
    for (let vi = 0; vi < p.count; vi++) {
      const vx = p.getX(vi);
      const vy = p.getY(vi);
      const vz = p.getZ(vi);
      const wave = 1 + Math.sin(vx * 2.8 + idx) * Math.cos(vy * 2.4 - idx) * Math.sin(vz * 2.8) * 0.2;
      p.setXYZ(vi, cx + vx * rx * wave, cy + vy * ry * wave * (vy < -0.1 ? 0.72 : 1), cz + vz * rz * wave);
    }
    g.computeVertexNormals();
    coreParts.push(g);
  });
  const coreMesh = new THREE.Mesh(mergeParts(coreParts), leafM);
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  tree.add(coreMesh);

  // Airy layered botanical foliage crown (36 crossed cupped feathery leaf cards with spherical crown normals!)
  const crownCX = 0.0;
  const crownCY = 10.15;
  const crownCZ = -1.15;
  const crownHalfH = 2.1;
  const bouquetSpots: [number, number, number, number][] = [
    [-2.75, 9.35, -1.08, 2.85],
    [-1.85, 9.65, -0.15, 2.55],
    [-2.05, 9.15, -2.05, 2.65],
    [2.85, 9.25, -0.95, 2.80],
    [1.95, 9.55, -0.05, 2.50],
    [2.10, 9.15, -1.95, 2.65],
    [-0.72, 10.55, -2.82, 2.75],
    [0.85, 10.45, -2.72, 2.70],
    [1.62, 11.15, -2.12, 2.60],
    [-1.65, 11.30, -0.55, 2.55],
    [-0.85, 11.55, -1.55, 2.65],
    [0.95, 11.45, -1.10, 2.60],
    [0.05, 11.85, -1.35, 2.75],
    [-0.15, 10.25, -0.15, 2.45],
    [-2.55, 10.45, -1.35, 2.45],
    [2.45, 10.35, -1.30, 2.45],
    [0.0, 9.45, -2.65, 2.55],
    [-1.35, 10.85, -2.35, 2.50],
  ];
  const sprigParts: THREE.BufferGeometry[] = [];
  bouquetSpots.forEach(([bx, by, bz, sz], si) => {
    const yaw = Math.atan2(bx - crownCX, bz - crownCZ) + (si % 3 - 1) * 0.25;
    sprigParts.push(
      buildLeafSprigCard(bx, by, bz, sz, yaw, -0.54, (si % 2 ? 0.18 : -0.18), crownCY, crownHalfH, crownCX, crownCZ),
      buildLeafSprigCard(
        bx,
        by + 0.15,
        bz,
        sz * 0.92,
        yaw + Math.PI * 0.52,
        -0.18,
        (si % 2 ? -0.16 : 0.16),
        crownCY,
        crownHalfH,
        crownCX,
        crownCZ
      )
    );
  });
  const crownSprigs = new THREE.Mesh(mergeParts(sprigParts), sprigM);
  crownSprigs.castShadow = true;
  crownSprigs.receiveShadow = true;
  tree.add(crownSprigs);

  // Compute exact world-space perch point on top of the protruding branch tip
  const localPerch = new THREE.Vector3(0.15, 9.65, 2.05);
  localPerch.applyAxisAngle(new THREE.Vector3(0, 1, 0), faceYaw);
  localPerch.add(new THREE.Vector3(x, y, z));

  return { tree, perchPos: localPerch };
}

function buildCloudRat(scale: number, darkSaddle: boolean): {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
} {
  const root = new THREE.Group();
  root.scale.setScalar(scale);
  markDynamicSubtree(root);

  // Northern Luzon Giant Cloud Rat (Phloeomys pallidus): fluffy cream fur + charcoal saddle + plush dark tail
  const creamM = new THREE.MeshStandardMaterial({
    color: 0xefe5d1,
    roughness: 0.88,
    flatShading: true,
  });
  const charcoalM = new THREE.MeshStandardMaterial({
    color: darkSaddle ? 0x3b3330 : 0x5c4a3e,
    roughness: 0.9,
    flatShading: true,
  });
  const noseM = new THREE.MeshStandardMaterial({ color: 0x8f5d56, roughness: 0.6 });
  const eyeM = new THREE.MeshBasicMaterial({ color: 0x161214 });

  const body = new THREE.Group();
  root.add(body);

  // Plump fluffy low-poly torso
  const torso = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), creamM);
  torso.scale.set(0.88, 0.85, 1.28);
  torso.position.set(0, 0.28, 0);
  body.add(torso);

  // Characteristic dark shoulder/back saddle patch
  const saddle = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), charcoalM);
  saddle.scale.set(0.92, 0.72, 0.85);
  saddle.position.set(0, 0.34, 0.06);
  body.add(saddle);

  // Tiny tucked paws
  for (const sx of [-0.16, 0.16]) {
    for (const sz of [-0.2, 0.22]) {
      const paw = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.13), charcoalM);
      paw.position.set(sx, 0.05, sz);
      body.add(paw);
    }
  }

  // Articulated Cute Head with rounded ears & dark eye mask
  const head = new THREE.Group();
  head.position.set(0, 0.36, 0.34);
  body.add(head);

  const cranium = new THREE.Mesh(new THREE.DodecahedronGeometry(0.21, 0), creamM);
  cranium.scale.set(0.92, 0.88, 1.12);
  head.add(cranium);

  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 5), noseM);
  snout.rotation.x = Math.PI * 0.5;
  snout.position.set(0, -0.03, 0.24);
  head.add(snout);

  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.035, 6), charcoalM);
    ear.rotation.x = Math.PI * 0.42;
    ear.rotation.z = -sx * 0.35;
    ear.position.set(sx * 0.15, 0.16, -0.02);
    head.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 5, 5), eyeM);
    eye.position.set(sx * 0.12, 0.03, 0.15);
    head.add(eye);
  }

  // Long Plush Bushy Cloud Rat Tail (3 tapered segments curving gently upward)
  const tail = new THREE.Group();
  tail.position.set(0, 0.22, -0.34);
  body.add(tail);

  const t1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 0.34, 6), charcoalM);
  t1.rotation.x = Math.PI * 0.42;
  t1.position.set(0, 0.02, -0.15);
  tail.add(t1);

  const t2 = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.36, 6), charcoalM);
  t2.rotation.x = Math.PI * 0.3;
  t2.position.set(0, 0.12, -0.44);
  tail.add(t2);

  const tTip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 6), creamM);
  tTip.rotation.x = -Math.PI * 0.28;
  tTip.position.set(0, 0.28, -0.66);
  tail.add(tTip);

  return { root, body, head, tail };
}

function buildColorfulKoi(
  scale: number,
  morph: 'kohaku' | 'yamabuki' | 'showa' | 'orenji',
  withRipple: boolean
): {
  root: THREE.Group;
  body: THREE.Group;
  tail: THREE.Group;
  lFin: THREE.Mesh;
  rFin: THREE.Mesh;
  ripple: THREE.Mesh | null;
} {
  const root = new THREE.Group();
  root.scale.setScalar(scale);
  markDynamicSubtree(root);

  const palette = {
    kohaku: { base: 0xfff8eb, emBase: 0x453520, spot: 0xf03824, emSpot: 0x70140a, fin: 0xffecd2 },
    yamabuki: { base: 0xffca2b, emBase: 0x6b4505, spot: 0xff9d12, emSpot: 0x693404, fin: 0xffe68a },
    showa: { base: 0xfff3de, emBase: 0x3b2c1a, spot: 0xe62929, emSpot: 0x610c0c, fin: 0x262226 },
    orenji: { base: 0xff7024, emBase: 0x6e2405, spot: 0xfff3d1, emSpot: 0x4a391e, fin: 0xffad66 },
  }[morph];

  const baseM = new THREE.MeshStandardMaterial({
    color: palette.base,
    emissive: palette.emBase,
    emissiveIntensity: 0.45,
    roughness: 0.32,
    flatShading: true,
  });
  const spotM = new THREE.MeshStandardMaterial({
    color: palette.spot,
    emissive: palette.emSpot,
    emissiveIntensity: 0.5,
    roughness: 0.34,
    flatShading: true,
  });
  const finM = new THREE.MeshStandardMaterial({
    color: palette.fin,
    emissive: palette.emBase,
    emissiveIntensity: 0.3,
    roughness: 0.42,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });

  const body = new THREE.Group();
  root.add(body);

  // Sleek low-poly fusiform koi body (+Z is forward swimming direction)
  const torso = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 1), baseM);
  torso.scale.set(0.68, 0.58, 2.15);
  body.add(torso);

  // Vivid dorsal markings (calico patches)
  const spot1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.15, 0), spotM);
  spot1.scale.set(0.88, 0.52, 1.35);
  spot1.position.set(0, 0.08, 0.14);
  body.add(spot1);

  const spot2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12, 0), morph === 'showa' ? finM : spotM);
  spot2.scale.set(0.75, 0.45, 1.1);
  spot2.position.set(0.03, 0.07, -0.18);
  body.add(spot2);

  // Dorsal ridge fin
  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.36, 4), finM);
  dorsal.rotation.x = -Math.PI * 0.46;
  dorsal.position.set(0, 0.15, -0.04);
  body.add(dorsal);

  // Articulated Pectoral Fins
  const finGeo = new THREE.ConeGeometry(0.11, 0.28, 3);
  const lFin = new THREE.Mesh(finGeo, finM);
  lFin.rotation.z = Math.PI * 0.48;
  lFin.rotation.y = -0.35;
  lFin.position.set(-0.18, -0.02, 0.16);
  body.add(lFin);

  const rFin = new THREE.Mesh(finGeo, finM);
  rFin.rotation.z = -Math.PI * 0.48;
  rFin.rotation.y = 0.35;
  rFin.position.set(0.18, -0.02, 0.16);
  body.add(rFin);

  // Articulated Swishing Caudal Tail Fin
  const tail = new THREE.Group();
  tail.position.set(0, 0, -0.44);
  body.add(tail);

  const tailPed = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 5), baseM);
  tailPed.rotation.x = -Math.PI * 0.5;
  tailPed.position.z = -0.08;
  tail.add(tailPed);

  const tailFan = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.34, 4), finM);
  tailFan.scale.set(0.2, 1.0, 1.0);
  tailFan.rotation.x = Math.PI * 0.5;
  tailFan.position.z = -0.26;
  tail.add(tailFan);

  // Subtle translucent water-surface wake ring around cruising lakeside koi
  let ripple: THREE.Mesh | null = null;
  if (withRipple) {
    ripple = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.42, 14),
      new THREE.MeshBasicMaterial({
        color: 0xc2f6ff,
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    ripple.rotation.x = -Math.PI / 2;
    ripple.position.y = 0.04;
    root.add(ripple);
  }

  return { root, body, tail, lFin, rFin, ripple };
}

function buildGoldenBirdwing(scale: number): {
  root: THREE.Group;
  lWing: THREE.Group;
  rWing: THREE.Group;
} {
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  // Endemic Philippine Golden Birdwing (Troides rhadamantus): velvety ebony forewings + luminous golden hindwings
  const bodyM = new THREE.MeshStandardMaterial({ color: 0x1e181a, roughness: 0.7 });
  const foreM = new THREE.MeshStandardMaterial({
    color: 0x221b26,
    emissive: 0x3b2a10,
    emissiveIntensity: 0.25,
    side: THREE.DoubleSide,
  });
  const goldWingM = new THREE.MeshStandardMaterial({
    color: 0xffd23f,
    emissive: 0xffa812,
    emissiveIntensity: 0.72,
    side: THREE.DoubleSide,
  });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.28, 5), bodyM);
  body.rotation.x = Math.PI / 2;
  root.add(body);

  const makeWing = (side: -1 | 1) => {
    const wg = new THREE.Group();
    const fore = new THREE.Mesh(new THREE.CircleGeometry(0.22, 5), foreM);
    fore.rotation.x = -Math.PI / 2;
    fore.scale.set(1.25, 0.85, 1);
    fore.position.set(side * 0.22, 0, 0.08);
    wg.add(fore);

    const hind = new THREE.Mesh(new THREE.CircleGeometry(0.17, 5), goldWingM);
    hind.rotation.x = -Math.PI / 2;
    hind.position.set(side * 0.16, 0.005, -0.09);
    wg.add(hind);
    return wg;
  };

  const lWing = makeWing(-1);
  const rWing = makeWing(1);
  root.add(lWing, rWing);

  return { root, lWing, rWing };
}

export function buildParkFauna(ctx: ParkFaunaContext): ParkFaunaRuntime {
  const { scene, groundY, windUniforms } = ctx;
  const root = new THREE.Group();
  root.name = 'ParkFaunaRoot';
  scene.add(root);

  const perchedEagles: PerchedEagle[] = [];
  const soaringEagles: SoaringEagle[] = [];
  const cloudRats: CloudRatAgent[] = [];
  const koiList: KoiAgent[] = [];
  const butterflies: ButterflyAgent[] = [];
  const butterflyGroup = new THREE.Group();
  markDynamicSubtree(butterflyGroup);
  root.add(butterflyGroup);

  /* =====================================================================
     1. PHILIPPINE EAGLES (HARIBON): 3 PERCHED IN HIGH TREES + 2 SOARING
     ===================================================================== */
  const perchSpecs: [number, number, number, number][] = [
    [-58.5, 22.5, Math.PI * 0.42, 0.0], // West Wall Lakeside Overlook -> gazes across Twilight Lake & Park
    [-3.0, -43.5, Math.PI * 0.08, 2.3], // North Wall Overlook -> overlooks Sunrise Hub & Feast Hall
    [58.5, 11.5, -Math.PI * 0.52, 4.7], // East Wall Overlook -> watches Grand Carousel & East Gardens
  ];

  perchSpecs.forEach(([tx, tz, faceYaw, ph]) => {
    const ty = groundY(tx, tz);
    const { tree, perchPos } = buildHighPerchTree(tx, ty, tz, faceYaw, windUniforms);
    root.add(tree);

    const rig = buildPhilippineEagle(1.38, true);
    rig.root.position.copy(perchPos);
    rig.root.rotation.y = faceYaw;
    root.add(rig.root);
    perchedEagles.push({ rig, baseYaw: faceYaw, ph });
  });

  // 2 Majestic Soaring Philippine Eagles circling high above Twilight Lake & Valley Rim
  const soarSpecs: [number, number, number, number, number, number, number, number][] = [
    [-28, 23.5, 16, 22, 14, 0.22, 0.4, 2.1], // Circling over Twilight Lake & Bakunawa ridge
    [16, 26.0, -8, 24, 17, -0.18, 3.5, 2.6], // Thermal gliding above East Gardens & Sunrise Valley
  ];
  soarSpecs.forEach(([cx, cy, cz, rx, rz, speed, ph, altAmp]) => {
    const rig = buildPhilippineEagle(1.52, false);
    root.add(rig.root);
    soaringEagles.push({ rig, cx, cy, cz, rx, rz, speed, ph, altAmp });
  });

  /* =====================================================================
     2. NORTHERN LUZON GIANT CLOUD RATS (BUOT) IN LUSH GARDEN BUSHES
     ===================================================================== */
  const ratSpecs: [number, number, number, number, boolean, number][] = [
    [-13.4, 24.4, 0.85, 0.9, true, 0.4], // West Entrance Fountain Court bush
    [13.4, 29.4, -2.1, 0.95, false, 1.7], // East Entrance Fountain Court bush
    [-18.6, 13.4, 1.2, 0.88, true, 2.9], // Lakeside Boardwalk shoreline shrubs
    [-15.0, 5.2, 1.5, 0.92, false, 4.1], // Southwest Plaza Rim hedge
    [16.8, -4.6, -0.9, 0.9, true, 5.3], // Diwata Breeze Gazebo bush
    [22.6, 29.2, -1.8, 0.94, false, 6.2], // Carousel Garden Gazebo hedge
    [15.6, -18.8, -2.5, 0.86, true, 7.6], // NE Hub Lotus Island shrubs
  ];

  ratSpecs.forEach(([rx, rz, baseYaw, sc, darkSaddle, ph], idx) => {
    const rat = buildCloudRat(sc, darkSaddle);
    rat.root.position.set(rx, groundY(rx, rz), rz);
    rat.root.rotation.y = baseYaw;
    root.add(rat.root);
    cloudRats.push({
      ...rat,
      homeX: rx,
      homeZ: rz,
      baseYaw,
      arcRadius: 0.72 + (idx % 3) * 0.18,
      ph,
      cycleLen: 6.2 + (idx % 4) * 1.15,
    });
  });

  /* =====================================================================
     3. COLORFUL LAKESIDE & FOUNTAIN KOI (14 TWILIGHT LAKE + 4 FOUNTAINS)
     ===================================================================== */
  const morphs: ('kohaku' | 'yamabuki' | 'showa' | 'orenji')[] = [
    'kohaku',
    'yamabuki',
    'showa',
    'orenji',
  ];

  // 14 Vibrant Koi gliding visibly at the Twilight Lake surface around the boardwalk & lotus lilies
  const lakeKoiSpecs: [number, number, number, number, number, number, boolean, number][] = [
    [-32.0, 18.8, 4.2, 2.6, 0.38, 0.2, false, 1.18],
    [-33.2, 19.4, 4.8, 2.9, 0.34, 1.1, false, 1.05],
    [-30.5, 13.5, 3.6, 1.9, -0.42, 2.0, true, 1.15],
    [-29.2, 19.8, 3.4, 2.2, 0.44, 2.9, false, 1.08],
    [-38.5, 17.6, 5.4, 3.4, -0.31, 3.8, true, 1.25],
    [-40.2, 15.2, 4.0, 2.5, 0.39, 4.7, false, 1.12],
    [-36.5, 22.0, 4.5, 2.1, -0.36, 5.4, false, 1.16],
    [-35.0, 14.2, 3.9, 2.0, 0.41, 0.8, true, 1.04],
    [-25.2, 19.6, 2.6, 1.8, -0.48, 1.9, false, 1.02],
    [-24.8, 13.6, 2.4, 1.5, 0.46, 3.1, false, 0.98],
    [-42.5, 20.0, 3.6, 2.4, 0.35, 4.3, false, 1.2],
    [-37.8, 12.6, 3.2, 1.6, -0.4, 5.8, false, 1.06],
    [-31.8, 22.8, 3.0, 1.6, 0.43, 2.5, false, 1.1],
    [-34.2, 17.8, 5.2, 3.1, -0.29, 1.4, true, 1.22],
  ];

  lakeKoiSpecs.forEach(([cx, cz, rx, rz, speed, ph, figure8, scale], idx) => {
    const koi = buildColorfulKoi(scale, morphs[idx % morphs.length], true);
    root.add(koi.root);
    koiList.push({
      ...koi,
      cx,
      cy: -0.02, // Skims clearly right at Twilight Lake water surface (y = -0.06)
      cz,
      rx,
      rz,
      speed,
      ph,
      figure8,
      scale,
    });
  });

  // 4 Miniature Golden & Crimson Koi circling inside the West & East Entrance Heritage Fountains
  const fountainKoiSpecs: [number, number, number, number, number][] = [
    [-10.0, 27.0, 1.58, 0.72, 0.0],
    [-10.0, 27.0, 1.82, 0.64, Math.PI],
    [10.0, 27.0, 1.58, -0.7, 0.8],
    [10.0, 27.0, 1.82, -0.62, Math.PI + 0.8],
  ];
  fountainKoiSpecs.forEach(([cx, cz, rad, speed, ph], idx) => {
    const koi = buildColorfulKoi(0.68, idx % 2 === 0 ? 'yamabuki' : 'kohaku', false);
    root.add(koi.root);
    koiList.push({
      ...koi,
      cx,
      cy: groundY(cx, cz) + 0.77, // Right at the shimmering fountain basin surface
      cz,
      rx: rad,
      rz: rad,
      speed,
      ph,
      figure8: false,
      scale: 0.68,
    });
  });

  /* =====================================================================
     4. ENDEMIC GOLDEN BIRDWING BUTTERFLIES OVER FLOWER GARDENS & LOTUS PADS
     ===================================================================== */
  const bfSpecs: [number, number, number, number, number][] = [
    [-10.0, 27.0, 3.6, 1.4, 0.3],
    [-10.0, 27.0, 3.2, -1.6, 2.4],
    [10.0, 27.0, 3.6, 1.5, 1.1],
    [10.0, 27.0, 3.0, -1.4, 3.8],
    [-23.5, -11.5, 2.4, 1.7, 0.7],
    [19.2, -20.0, 2.3, -1.5, 2.9],
    [19.6, -2.2, 3.4, 1.3, 4.5],
    [26.0, 26.2, 3.5, -1.4, 5.2],
    [-28.8, 12.6, 2.2, 1.6, 1.8],
    [-31.2, 21.8, 2.4, -1.5, 3.3],
  ];
  bfSpecs.forEach(([cx, cz, rad, speed, ph], idx) => {
    const bf = buildGoldenBirdwing(0.85 + (idx % 3) * 0.14);
    butterflyGroup.add(bf.root);
    butterflies.push({
      ...bf,
      cx,
      cy: Math.max(0.2, groundY(cx, cz)) + 1.35 + (idx % 3) * 0.35,
      cz,
      rx: rad,
      rz: rad * 0.82,
      speed,
      ph,
    });
  });

  let isEcoMode = false;

  const setEco = (eco: boolean) => {
    isEcoMode = eco;
    butterflyGroup.visible = !eco;
    for (let i = 0; i < koiList.length; i++) {
      const r = koiList[i].ripple;
      if (r) r.visible = !eco;
    }
  };

  const ratPosScratch = { x: 0, z: 0 };

  const update = (
    t: number,
    _dt: number,
    eco: boolean,
    collisionWorld?: ParkCollisionWorld
  ) => {
    // 1. Perched Philippine Eagles: vigilant head scanning, breathing, crest ruffle & periodic wing stretch
    for (let i = 0; i < perchedEagles.length; i++) {
      const pe = perchedEagles[i];
      const rig = pe.rig;

      // Subtle breathing bob
      rig.body.position.y = Math.sin(t * 2.1 + pe.ph) * 0.025;

      // Alert raptor head turns (smooth stepped gaze shifts looking left/right/down)
      const gaze = Math.sin(t * 0.55 + pe.ph) + Math.sin(t * 1.15 + pe.ph * 2.1) * 0.4;
      rig.head.rotation.y = THREE.MathUtils.clamp(gaze * 0.52, -0.78, 0.78);
      rig.head.rotation.x = 0.08 + Math.sin(t * 0.72 + pe.ph) * 0.14;

      // Expressive shaggy crest fan-up when alert
      rig.crest.rotation.x = Math.max(0, Math.sin(t * 0.8 + pe.ph)) * 0.24;

      // Periodic majestic wing-mantle / stretch every ~11 seconds
      const stretchCycle = (t * 0.09 + pe.ph * 0.17) % 1;
      const stretch =
        stretchCycle < 0.16 ? Math.sin((stretchCycle / 0.16) * Math.PI) : 0;
      rig.lWing.rotation.z = 1.18 - stretch * 0.92;
      rig.rWing.rotation.z = -1.18 + stretch * 0.92;
      rig.lWing.rotation.y = 0.45 - stretch * 0.35;
      rig.rWing.rotation.y = -0.45 + stretch * 0.35;
      rig.tail.rotation.x = -0.82 + stretch * 0.22;
    }

    // 2. Soaring Philippine Eagles: thermal gliding circles with banking turns & natural flap/glide cycles
    for (let i = 0; i < soaringEagles.length; i++) {
      const se = soaringEagles[i];
      const ang = t * se.speed + se.ph;
      const x = se.cx + Math.cos(ang) * se.rx;
      const z = se.cz + Math.sin(ang) * se.rz;
      const y = se.cy + Math.sin(ang * 2.0 + se.ph) * se.altAmp;

      const vx = -Math.sin(ang) * se.rx * se.speed;
      const vz = Math.cos(ang) * se.rz * se.speed;
      const heading = Math.atan2(vx, vz);

      se.rig.root.position.set(x, y, z);
      se.rig.root.rotation.y = heading;
      // Graceful inward bank angle matching turn direction
      se.rig.root.rotation.z = Math.sign(se.speed) * -0.26 + Math.sin(t * 0.7 + se.ph) * 0.06;

      // Alternate between slow powerful wingbeats and broad motionless thermal glides
      const flapGate = Math.max(0, Math.sin(t * 0.45 + se.ph));
      const beat = Math.sin(t * 4.4 + se.ph) * 0.46 * Math.pow(flapGate, 1.6);
      se.rig.lWing.rotation.z = 0.06 + beat;
      se.rig.rWing.rotation.z = -0.06 - beat;
      se.rig.tail.rotation.y = Math.sin(t * 1.2 + se.ph) * 0.12;
    }

    // Solid-body separation among soaring eagles (never pass through each other mid-air)
    const minEagleDist = 3.2;
    for (let i = 0; i < soaringEagles.length; i++) {
      const a = soaringEagles[i].rig.root.position;
      for (let j = i + 1; j < soaringEagles.length; j++) {
        const b = soaringEagles[j].rig.root.position;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < minEagleDist * minEagleDist) {
          const d = Math.sqrt(dSq) || 0.001;
          const push = (minEagleDist - d) * 0.5;
          a.x -= (dx / d) * push;
          a.y -= (dy / d) * push;
          a.z -= (dz / d) * push;
          b.x += (dx / d) * push;
          b.y += (dy / d) * push;
          b.z += (dz / d) * push;
        }
      }
    }

    // 3. Giant Cloud Rats: sniffing idles, bushy tail curl & cute periodic bush-edge scurry hops
    for (let i = 0; i < cloudRats.length; i++) {
      const rat = cloudRats[i];
      const phaseT = (t + rat.ph * 2.3) % rat.cycleLen;
      const u = phaseT / rat.cycleLen;

      // 0.0..0.38: idle sniffing & nibbling at home spot; 0.38..0.62: playful hop scurry out;
      // 0.62..0.80: curious peek; 0.80..1.0: scurry back to home bush
      let progress = 0;
      let hop = 0;
      let facingDir = 1;
      if (u < 0.38) {
        progress = 0;
      } else if (u < 0.62) {
        const k = (u - 0.38) / 0.24;
        progress = k * k * (3 - 2 * k);
        hop = Math.abs(Math.sin(k * Math.PI * 3)) * 0.16;
        facingDir = 1;
      } else if (u < 0.8) {
        progress = 1;
      } else {
        const k = (u - 0.8) / 0.2;
        progress = 1 - k * k * (3 - 2 * k);
        hop = Math.abs(Math.sin(k * Math.PI * 3)) * 0.16;
        facingDir = -1;
      }

      const arcAng = rat.baseYaw + progress * 1.15;
      ratPosScratch.x = rat.homeX + Math.sin(arcAng) * rat.arcRadius * progress;
      ratPosScratch.z = rat.homeZ + Math.cos(arcAng) * rat.arcRadius * progress;
      if (collisionWorld) {
        collisionWorld.resolveAgent2D(ratPosScratch, 0.36);
      }
      const rx = ratPosScratch.x;
      const rz = ratPosScratch.z;
      const ry = groundY(rx, rz);

      rat.root.position.set(rx, ry + hop, rz);
      rat.root.rotation.y = arcAng + (facingDir < 0 ? Math.PI : 0);

      // Cute upright nibbling / sniffing head wiggle when paused
      const isPaused = hop < 0.01;
      rat.head.rotation.x = isPaused ? Math.sin(t * 8.5 + rat.ph) * 0.12 - 0.08 : -0.15;
      rat.head.rotation.y = isPaused ? Math.sin(t * 1.7 + rat.ph) * 0.38 : 0;
      rat.body.rotation.x = isPaused ? -0.12 - Math.max(0, Math.sin(t * 1.2 + rat.ph)) * 0.16 : 0.08;
      rat.tail.rotation.y = Math.sin(t * 3.2 + rat.ph) * 0.28;
      rat.tail.rotation.x = Math.sin(t * 2.1 + rat.ph) * 0.1;
    }

    // 4. Colorful Koi: graceful cruising trajectories, sinusoidal swim wiggle, tail swish & wake ripples
    for (let i = 0; i < koiList.length; i++) {
      const k = koiList[i];
      const a = t * k.speed + k.ph;

      let x: number;
      let z: number;
      let vx: number;
      let vz: number;
      if (k.figure8) {
        x = k.cx + Math.sin(a) * k.rx;
        z = k.cz + Math.sin(a * 2) * k.rz * 0.55;
        vx = Math.cos(a) * k.rx * k.speed;
        vz = Math.cos(a * 2) * 2 * k.rz * 0.55 * k.speed;
      } else {
        x = k.cx + Math.cos(a) * k.rx;
        z = k.cz + Math.sin(a) * k.rz;
        vx = -Math.sin(a) * k.rx * k.speed;
        vz = Math.cos(a) * k.rz * k.speed;
      }

      // Occasional gentle surface rise as if sipping beneath lotus pads
      const rise = Math.max(0, Math.sin(t * 0.85 + k.ph * 2.1)) * 0.03;
      k.root.position.set(x, k.cy + rise, z);
      k.root.rotation.y = Math.atan2(vx, vz);

      // Natural S-curve fish swim undulation
      const swimFreq = 7.2 + Math.abs(k.speed) * 4.5;
      const wiggle = Math.sin(t * swimFreq + k.ph * 3.0);
      k.body.rotation.y = wiggle * 0.14;
      k.tail.rotation.y = -Math.sin(t * swimFreq + k.ph * 3.0 - 0.7) * 0.48;
      k.lFin.rotation.y = -0.35 + wiggle * 0.22;
      k.rFin.rotation.y = 0.35 - wiggle * 0.22;

      if (k.ripple && !eco && !isEcoMode) {
        const rc = (t * 0.7 + k.ph * 0.4) % 1;
        const rsc = 0.7 + rc * 1.5;
        k.ripple.scale.set(rsc, rsc, 1);
        (k.ripple.material as THREE.MeshBasicMaterial).opacity = (1 - rc) * 0.24;
      }
    }

    // Solid-body pairwise separation among swimming koi (zero fish-through-fish overlap)
    const minKoiDist = 0.85;
    for (let i = 0; i < koiList.length; i++) {
      const a = koiList[i].root.position;
      for (let j = i + 1; j < koiList.length; j++) {
        const b = koiList[j].root.position;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < minKoiDist * minKoiDist) {
          const d = Math.sqrt(dSq) || 0.001;
          const push = (minKoiDist - d) * 0.5;
          a.x -= (dx / d) * push;
          a.z -= (dz / d) * push;
          b.x += (dx / d) * push;
          b.z += (dz / d) * push;
        }
      }
    }

    if (eco || isEcoMode) return;

    // 5. Golden Birdwing Butterflies fluttering over flower gardens & lotus pads
    for (let i = 0; i < butterflies.length; i++) {
      const bf = butterflies[i];
      const a = t * bf.speed + bf.ph;
      const x = bf.cx + Math.sin(a) * bf.rx;
      const z = bf.cz + Math.sin(a * 2) * bf.rz * 0.65;
      const y = bf.cy + Math.sin(t * 2.8 + bf.ph * 1.9) * 0.42;

      const vx = Math.cos(a) * bf.rx * bf.speed;
      const vz = Math.cos(a * 2) * 2 * bf.rz * 0.65 * bf.speed;

      bf.root.position.set(x, y, z);
      bf.root.rotation.y = Math.atan2(vx, vz);
      bf.root.rotation.x = Math.sin(t * 2.8 + bf.ph) * 0.15;

      const flap = Math.sin(t * 14.5 + bf.ph * 3.1) * 0.92;
      bf.lWing.rotation.z = flap;
      bf.rWing.rotation.z = -flap;
    }

    // Solid-body pairwise separation among fluttering butterflies
    const minBfDist = 0.65;
    for (let i = 0; i < butterflies.length; i++) {
      const a = butterflies[i].root.position;
      for (let j = i + 1; j < butterflies.length; j++) {
        const b = butterflies[j].root.position;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < minBfDist * minBfDist) {
          const d = Math.sqrt(dSq) || 0.001;
          const push = (minBfDist - d) * 0.5;
          a.x -= (dx / d) * push;
          a.y -= (dy / d) * push;
          a.z -= (dz / d) * push;
          b.x += (dx / d) * push;
          b.y += (dy / d) * push;
          b.z += (dz / d) * push;
        }
      }
    }
  };

  // Prime all wildlife positions and postures before frame-0 render
  update(0, 0, false);

  return { update, setEco };
}
