import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createTextures, createWaterShader, mkTex } from './texturesAndShaders';
import { applyLanternWindShader, applyTreeWindShader, WindUniforms } from './WindWeatherSystem';
import { markDynamicSubtree, markLocalBatchRoot } from './SceneOptimizer';
import {
  createRealisticPalmGeometries,
  getTreeBarkTextures,
  getTreeFoliageTextures,
} from './RealisticTreeBuilder';
import { ParkCollisionWorld } from './CollisionSystem';
import type { ParkVillageBlenderAssets } from './SarimanokModelLoader';

export interface ParkInfillContext {
  scene: THREE.Scene;
  collisionWorld?: ParkCollisionWorld;
  tex: ReturnType<typeof createTextures>;
  spokes: [number, number, number, number, number][];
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
  gCyan: THREE.SpriteMaterial;
  gEmer: THREE.SpriteMaterial;
  gFire: THREE.SpriteMaterial;
  gWht: THREE.SpriteMaterial;
  uTimes: { value: number }[];
  regBump: (mat: THREE.MeshStandardMaterial, base: number) => THREE.MeshStandardMaterial;
  addDetail: <T extends THREE.Object3D>(parent: THREE.Object3D, obj: T) => T;
  isSoftwareGl: boolean;
  windUniforms: WindUniforms;
  sampleLanternOffset: (
    wx: number,
    wz: number,
    hangDepth: number,
    out: THREE.Vector3,
    swayScale?: number
  ) => void;
  villageAssets?: ParkVillageBlenderAssets | null;
}

export interface ParkInfillRuntime {
  update: (t: number, dt: number, eco: boolean) => void;
  setEco: (eco: boolean) => void;
}

export interface ParkMonumentSpec {
  id: string;
  x: number;
  z: number;
  outerRadius: number;
  collisionRadius: number;
}

// Single source of truth for sculpted garden monuments (verified clear of all cobblestone spokes, curbs, plazas & lamps)
export const PARK_MONUMENT_SPECS: readonly ParkMonumentSpec[] = [
  {
    id: 'SanPedroSampaguitaMonument',
    x: -24.8,
    z: -10.2,
    outerRadius: 2.8,
    collisionRadius: 2.72,
  },
  {
    id: 'DiwataLotusLanternMonument',
    x: 19.2,
    z: -20.0,
    outerRadius: 2.48,
    collisionRadius: 2.42,
  },
] as const;

// Exclusions exported so perimeter tree placement never collides with new infill landmarks
export const INFILL_EXCLUSIONS: [number, number, number][] = [
  [-10.0, 27.0, 5.8], // West Entrance Fountain Court
  [10.0, 27.0, 5.8], // East Entrance Fountain Court
  [-22.0, 16.0, 7.6], // Lakeside Boardwalk & Over-Water Pier
  [-7.5, -16.8, 3.6], // NW Fiesta Sorbetes Cart
  [13.8, -14.2, 3.8], // NE Fiesta Kakanin Stall
  [-15.8, 8.6, 3.6], // SW Fiesta Grill Cart
  [-8.6, 18.8, 4.0], // West Entrance Fountain Companion: Golden Tandang Selfie Arch Photo-Op Stage
  [8.6, 18.8, 4.0], // East Entrance Fountain Companion: Sampaguita & Diwata Moon Floral Selfie Arch Stage
  [PARK_MONUMENT_SPECS[0].x, PARK_MONUMENT_SPECS[0].z, 4.0], // San Pedro Sampaguita Blossom Monument Island
  [PARK_MONUMENT_SPECS[1].x, PARK_MONUMENT_SPECS[1].z, 3.8], // Diwata Lotus Water-Basin & Capiz Lantern Monument
  [19.6, -2.2, 4.8], // Diwata Breeze Bahay Kubo Gazebo
  [25.2, 23.6, 5.0], // Carousel Garden Bahay Kubo Gazebo
  [-4.9, 34.0, 2.2], // West Arrival Signpost
  [4.9, 34.0, 2.2], // East Arrival Signpost
  [-9.2, -14.8, 2.2], // NW Hub Signpost
  [13.0, 11.4, 2.2], // SE Hub Signpost
];

export interface WayfinderBladeSpec {
  label: string;
  target: [number, number];
}

export interface WayfinderPostSpec {
  x: number;
  z: number;
  blades: WayfinderBladeSpec[];
}

export const WAYFINDER_POST_SPECS: WayfinderPostSpec[] = [
  {
    x: -4.9,
    z: 34.0,
    blades: [
      { label: 'AGIMAT SHOP', target: [-28, 33] },
      { label: 'BAKUNAWA', target: [-37.9, -3.15] },
      { label: 'FEAST HALL', target: [0, 0] },
    ],
  },
  {
    x: 4.9,
    z: 34.0,
    blades: [
      { label: 'KLINIKA', target: [28, 33] },
      { label: 'CAROUSEL', target: [41, 18] },
      { label: 'SUNRISE HUB', target: [0, -24] },
    ],
  },
  {
    x: -9.2,
    z: -14.8,
    blades: [
      { label: 'SARIMANOK', target: [-29.1, -27.35] },
      { label: 'SUNRISE HUB', target: [0, -24] },
      { label: 'BAKUNAWA', target: [-37.9, -3.15] },
    ],
  },
  {
    x: 13.0,
    z: 11.4,
    blades: [
      { label: 'CAROUSEL', target: [41, 18] },
      { label: 'DIWATA RAPIDS', target: [26.4, -16.0] },
      { label: 'FEAST HALL', target: [0, 0] },
    ],
  },
];

/**
 * Computes the exact Y rotation (`angle`) and side (`right`) for a directional
 * wayfinder blade at `(postX, postZ)` so its tip physically points straight at
 * `(targetX, targetZ)` in Three.js right-handed Y-up world coordinates.
 */
export function computeWayfinderBlade(
  postX: number,
  postZ: number,
  targetX: number,
  targetZ: number
): { angle: number; right: boolean } {
  const dx = targetX - postX;
  const dz = targetZ - postZ;
  const right = dx >= 0;
  const angle = right ? Math.atan2(-dz, dx) : Math.atan2(dz, -dx);
  return { angle, right };
}

function distToSegment(
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number
): number {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - x1, pz - z1);
  const u = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
  return Math.hypot(px - (x1 + u * dx), pz - (z1 + u * dz));
}

function createCanopyStripeTex(c1: string, c2: string): THREE.CanvasTexture {
  return mkTex(256, 256, (ctx, w, h) => {
    const bands = 8;
    const bw = w / bands;
    for (let i = 0; i < bands; i++) {
      ctx.fillStyle = i % 2 === 0 ? c1 : c2;
      ctx.fillRect(i * bw, 0, bw + 1, h);
    }
    // Subtle woven canvas fabric grain & gold lower hem trim
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let y = 0; y < h; y += 6) {
      ctx.fillRect(0, y, w, 1);
    }
    ctx.fillStyle = '#D4AF37';
    ctx.fillRect(0, h - 22, w, 14);
    ctx.fillStyle = '#5E1020';
    ctx.fillRect(0, h - 8, w, 8);
  });
}

function createWayfinderBladeTex(label: string, arrowRight: boolean): THREE.CanvasTexture {
  // 768 x 160 (4.8:1) matches the 1.46m x 0.30m (4.87:1) directional blade cleanly
  return mkTex(
    768,
    160,
    (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#5A311D');
      g.addColorStop(0.5, '#3E2012');
      g.addColorStop(1, '#2B140A');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#E0B850';
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, w - 16, h - 16);

      const txt = arrowRight ? `${label}  ▸` : `◂  ${label}`;
      const availW = w - 68;
      let fontSize = 54;
      while (fontSize > 30) {
        ctx.font = `700 ${fontSize}px Georgia, serif`;
        if (ctx.measureText(txt).width <= availW) break;
        fontSize -= 2;
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillText(txt, w / 2 + 2, h / 2 + 4, availW);
      ctx.fillStyle = '#FFE8A6';
      ctx.fillText(txt, w / 2, h / 2 + 2, availW);
    },
    1,
    1,
    8
  );
}

export function buildParkInfill(ctx: ParkInfillContext): ParkInfillRuntime {
  const {
    scene,
    collisionWorld,
    tex,
    spokes,
    groundY,
    glow,
    gGold,
    gCyan,
    gEmer,
    gWht,
    uTimes,
    regBump,
    addDetail,
    windUniforms,
    sampleLanternOffset,
    villageAssets,
  } = ctx;

  const cloneStaticVillageAsset = (asset: THREE.Object3D): THREE.Object3D => {
    const clone = asset.clone(true);
    clone.position.set(0, 0, 0);
    clone.rotation.set(0, 0, 0);
    clone.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const isGlow =
          obj.name.includes('Glow') ||
          obj.name.includes('Capiz') ||
          obj.name.includes('Light') ||
          obj.name.includes('Embers');
        obj.castShadow = !isGlow;
        obj.receiveShadow = !isGlow;
      }
      obj.updateMatrix();
      obj.matrixAutoUpdate = false;
    });
    return clone;
  };

  const root = new THREE.Group();
  root.name = 'ParkInfillRoot';
  scene.add(root);

  // Shared PBR Heritage Materials (matching Bahay-na-Bato aesthetic & Eco Mode bump scaling)
  const stoneM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.ashlarStone(),
      bumpMap: tex.ashlarStoneBump(),
      color: 0xf4e4c4,
      roughness: 0.72,
    }),
    0.055
  );
  const adobeM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.adobePlinth(),
      bumpMap: tex.adobePlinthBump(),
      color: 0xe6d4b5,
      roughness: 0.84,
    }),
    0.085
  );
  const narraM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.narraWood(),
      bumpMap: tex.narraWoodBump(),
      color: 0xc29372,
      roughness: 0.65,
    }),
    0.055
  );
  const darkTimberM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.narraWood(),
      bumpMap: tex.narraWoodBump(),
      color: 0x6b4530,
      roughness: 0.72,
    }),
    0.06
  );
  const goldM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.hammeredGold(),
      bumpMap: tex.hammeredGoldBump(),
      color: 0xe8c455,
      emissive: 0x9c6b18,
      emissiveIntensity: 0.56,
      metalness: 0.82,
      roughness: 0.26,
    }),
    0.032
  );
  const bronzeM = new THREE.MeshStandardMaterial({
    color: 0x8f6b3a,
    emissive: 0x3b260c,
    emissiveIntensity: 0.25,
    metalness: 0.78,
    roughness: 0.34,
  });
  const roofM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.roofTile(),
      bumpMap: tex.roofTileBump(),
      color: 0xffffff,
      roughness: 0.58,
    }),
    0.09
  );
  const nipaM = new THREE.MeshStandardMaterial({
    color: 0x8d6b3e,
    roughness: 0.92,
  });
  const stuccoCreamM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.stucco(),
      bumpMap: tex.stuccoBump(),
      color: 0xf7e7ca,
      roughness: 0.78,
    }),
    0.045
  );
  const maroonM = new THREE.MeshStandardMaterial({
    color: 0x7a1c2d,
    roughness: 0.55,
  });
  const capizGlowM = new THREE.MeshStandardMaterial({
    color: 0xfff5d6,
    emissive: 0xffc663,
    emissiveIntensity: 1.65,
    roughness: 0.3,
  });
  // Flowing aerated water stream shader (UV-scrolled foam streaks + glistening specular caustics)
  const createFountainFlowShader = (
    flowSpeed: number,
    isCurtain: boolean,
    phaseOffset = 0
  ): THREE.ShaderMaterial => {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSpeed: { value: flowSpeed },
        uPhase: { value: phaseOffset },
        uCurtain: { value: isCurtain ? 1.0 : 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalW;
        uniform float uTime;
        uniform float uCurtain;
        uniform float uPhase;
        void main() {
          vUv = uv;
          vec3 p = position;
          if (uCurtain > 0.5) {
            // Subtle organic flutter on the falling mid-bowl waterfall sheet
            float wave = sin(uv.x * 37.699 + uTime * 5.2 + uPhase) * 0.022
                       + sin(uv.y * 14.0 - uTime * 8.5) * 0.014;
            float fallMask = smoothstep(1.0, 0.25, uv.y);
            p.x += normal.x * wave * fallMask;
            p.z += normal.z * wave * fallMask;
          }
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalW;
        uniform float uTime;
        uniform float uSpeed;
        uniform float uPhase;
        uniform float uCurtain;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        void main() {
          // For tubes, uv.x runs along the arc; for vertical cylinders/curtains, uv.y runs vertically
          float along = uCurtain > 0.5 ? (1.0 - vUv.y) : vUv.x;
          float across = uCurtain > 0.5 ? vUv.x : vUv.y;

          float flow1 = vnoise(vec2(across * (uCurtain > 0.5 ? 24.0 : 8.0), along * 9.0 - uTime * uSpeed + uPhase));
          float flow2 = vnoise(vec2(across * (uCurtain > 0.5 ? 42.0 : 14.0) + 3.1, along * 17.0 - uTime * (uSpeed * 1.48) - uPhase));
          float foam = smoothstep(0.36, 0.84, flow1 * 0.58 + flow2 * 0.42);

          // Bright aerated crest foam + glistening turquoise core
          vec3 coreCol = vec3(0.42, 0.92, 1.0);
          vec3 foamCol = vec3(0.95, 0.99, 1.0);
          vec3 col = mix(coreCol, foamCol, foam * 0.82);

          // Splash froth highlight near basin landing (bottom of curtain or far end of arc)
          float splashEdge = smoothstep(0.76, 1.0, along);
          col = mix(col, vec3(1.0), splashEdge * 0.45);

          // Soft entrance/exit feathering so water streams never show hard polygon edges
          float endFade = smoothstep(0.0, 0.08, along) * smoothstep(1.0, 0.92, along);
          float alpha = (uCurtain > 0.5 ? 0.34 : 0.48) + foam * (uCurtain > 0.5 ? 0.36 : 0.38);
          alpha *= endFade;

          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    uTimes.push(mat.uniforms.uTime);
    return mat;
  };

  const fountainArcMat = createFountainFlowShader(3.4, false, 0.0);
  const fountainJetCoreMat = createFountainFlowShader(4.6, true, 1.3);
  const fountainCurtainMat = createFountainFlowShader(2.7, true, 2.6);

  // Dedicated GPU wind-animated hanging Capiz lantern materials & origin-pivoted geometries
  const hangingLanternGoldM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.hammeredGold(),
      bumpMap: tex.hammeredGoldBump(),
      color: 0xe8c455,
      emissive: 0x9c6b18,
      emissiveIntensity: 0.56,
      metalness: 0.82,
      roughness: 0.26,
    }),
    0.032
  );
  applyLanternWindShader(hangingLanternGoldM, windUniforms, {
    swayScale: 0.9,
    tag: 'infill-lantern-gold',
  });
  const hangingLanternGlowM = new THREE.MeshStandardMaterial({
    color: 0xfff5d6,
    emissive: 0xffc663,
    emissiveIntensity: 1.65,
    roughness: 0.3,
  });
  applyLanternWindShader(hangingLanternGlowM, windUniforms, {
    swayScale: 0.9,
    tag: 'infill-lantern-shell',
  });

  const hlCordGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.36, 4);
  hlCordGeo.translate(0, -0.18, 0);
  const hlCapGeo = new THREE.ConeGeometry(0.24, 0.14, 6);
  hlCapGeo.translate(0, -0.38, 0);
  const hlTasselGeo = new THREE.ConeGeometry(0.04, 0.18, 5);
  hlTasselGeo.translate(0, -0.9, 0);
  const infillLanternFrameGeo =
    mergeGeometries([hlCordGeo, hlCapGeo, hlTasselGeo], false) || hlCordGeo;
  hlCordGeo.dispose();
  hlCapGeo.dispose();
  hlTasselGeo.dispose();

  const infillLanternShellGeo = new THREE.OctahedronGeometry(0.22, 0);
  infillLanternShellGeo.scale(1, 1.25, 1);
  infillLanternShellGeo.translate(0, -0.58, 0);

  // Animated runtime collections
  const fountainJets: {
    core: THREE.Mesh;
    sheath: THREE.Mesh;
    upperArcs: THREE.Group;
    lowerArcs: THREE.Group;
    overflowCurtain: THREE.Mesh;
    mistSprites: THREE.Sprite[];
    baseY: number;
    ph: number;
    crownGlow: THREE.Sprite;
    basinGlow: THREE.Sprite;
  }[] = [];
  const fountainRings: {
    mesh: THREE.Mesh;
    ph: number;
    speed: number;
    minScale: number;
    maxScale: number;
    baseOpacity: number;
  }[] = [];
  interface FountainDropletSeed {
    ox: number;
    oy: number;
    oz: number;
    vx: number;
    vy: number;
    vz: number;
    life: number;
    ph: number;
    size: number;
    isSplash: boolean;
    choreoPh: number;
  }
  const fountainDroplets: FountainDropletSeed[] = [];
  interface CartSteamSeed {
    ox: number;
    oy: number;
    oz: number;
    riseH: number;
    speed: number;
    ph: number;
    size: number;
    colHex: number;
  }
  const cartSteams: CartSteamSeed[] = [];
  const animatedEmberGlows: { sp: THREE.Sprite; baseScale: number; ph: number }[] = [];
  const sampaguitaMonumentAnim: {
    innerPetals: { pivot: THREE.Group; baseTilt: number; ph: number }[];
    glow: THREE.Sprite;
    ph: number;
  }[] = [];
  const diwataLanternAnim: {
    glassMat: THREE.MeshStandardMaterial;
    glow: THREE.Sprite;
    ph: number;
  }[] = [];
  const floorPoolShimmers: { mat: THREE.MeshBasicMaterial; baseOp: number; ph: number }[] = [];
  const monumentMotes: {
    cx: number;
    cy: number;
    cz: number;
    rad: number;
    height: number;
    speed: number;
    ph: number;
    colHex: number;
  }[] = [];
  const hangingLanterns: {
    grp: THREE.Group;
    halo: THREE.Sprite;
    scale: number;
    wp: THREE.Vector3;
    invQuat: THREE.Quaternion;
    init: boolean;
  }[] = [];
  const lilyNodes: {
    obj: THREE.Object3D;
    baseX: number;
    baseY: number;
    baseZ: number;
    baseYaw: number;
    ph: number;
    ring?: THREE.Mesh;
  }[] = [];
  const flowerCollectors: { x: number; y: number; z: number; s: number; col: number }[] = [];
  const hedgeCollectors: { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }[] = [];

  const addRoofFinial = (parent: THREE.Object3D, x: number, y: number, z: number, s = 1) => {
    const fn = new THREE.Group();
    fn.position.set(x, y, z);
    fn.scale.setScalar(s);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.16, 8), goldM);
    b.position.y = 0.08;
    fn.add(b);
    const o = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), goldM);
    o.position.y = 0.24;
    fn.add(o);
    const n = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.46, 6), goldM);
    n.position.y = 0.54;
    fn.add(n);
    parent.add(fn);
  };

  const addHangingCapizLantern = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    scale = 1,
    _ph = 0
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(scale);
    markDynamicSubtree(g);

    // Both frame and Capiz shell pivot cleanly at local (0, 0, 0) for GPU vertex-shader pendulum sway
    const frame = new THREE.Mesh(infillLanternFrameGeo, hangingLanternGoldM);
    const shell = new THREE.Mesh(infillLanternShellGeo, hangingLanternGlowM);
    g.add(frame, shell);

    const halo = glow(g, 0, -0.58, 0, 2.2 * scale, gGold, false);
    parent.add(g);
    hangingLanterns.push({
      grp: g,
      halo,
      scale,
      wp: new THREE.Vector3(),
      invQuat: new THREE.Quaternion(),
      init: false,
    });
  };

  const addFloralCluster = (cx: number, cy: number, cz: number, radius: number, count: number, seed: number) => {
    // Bougainvillea magenta, Santan coral-red, Marigold gold, Sampaguita ivory, Orchid lilac
    const palette = [0xe83b7c, 0xff5a36, 0xffc83d, 0xfff6dc, 0xd46bff];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + seed * 1.3;
      const r = radius * (0.35 + ((i * 37 + Math.floor(seed * 10)) % 10) * 0.065);
      const fx = cx + Math.cos(a) * r;
      const fz = cz + Math.sin(a) * r;
      const sc = 0.22 + ((i * 19) % 5) * 0.045;
      flowerCollectors.push({
        x: fx,
        y: cy + sc * 0.6,
        z: fz,
        s: sc,
        col: palette[(i + Math.floor(seed * 7)) % palette.length],
      });
    }
  };

  /* =====================================================================
     1. MAIN ENTRANCE AVENUE FLANKING GARDEN COURTS (TWIN FOUNTAINS + HEDGES)
     ===================================================================== */
  const fountainWaterMat = createWaterShader(false);
  uTimes.push(fountainWaterMat.uniforms.uTime);

  for (const side of [-1, 1]) {
    const fx = side * 10.0;
    const fz = 27.0;
    const fy = groundY(fx, fz);
    const court = new THREE.Group();
    court.position.set(fx, fy, fz);

    if (villageAssets?.entranceFountain) {
      court.add(cloneStaticVillageAsset(villageAssets.entranceFountain));
    } else {
      // Circular cobblestone garden terrace pad with stone curb
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.75, 0.16, 24), adobeM);
      pad.position.y = 0.08;
      pad.receiveShadow = true;
      court.add(pad);

      const padTrim = new THREE.Mesh(new THREE.RingGeometry(4.25, 4.55, 24), stoneM);
      padTrim.rotation.x = -Math.PI / 2;
      padTrim.position.y = 0.17;
      court.add(padTrim);

      // Octagonal Spanish-Filipino Stone Fountain Basin
      const outerBasin = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.75, 0.68, 8), stoneM);
      outerBasin.position.y = 0.48;
      outerBasin.castShadow = true;
      outerBasin.receiveShadow = true;
      court.add(outerBasin);

      const basinLip = new THREE.Mesh(new THREE.TorusGeometry(2.52, 0.14, 7, 8), goldM);
      basinLip.rotation.x = Math.PI / 2;
      basinLip.rotation.z = Math.PI / 8;
      basinLip.position.y = 0.84;
      court.add(basinLip);
    }

    // Shimmering animated water surface
    const waterDisc = new THREE.Mesh(new THREE.CircleGeometry(2.38, 16), fountainWaterMat);
    waterDisc.rotation.x = -Math.PI / 2;
    waterDisc.position.y = 0.74;
    court.add(waterDisc);

    // Layered expanding center water ripple rings (3 staggered concentric waves — continuous flow)
    const fPhase = side > 0 ? 0 : 1.75;
    for (let ri = 0; ri < 3; ri++) {
      const ripple = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.56, 22),
        new THREE.MeshBasicMaterial({
          color: 0xd8fdff,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      ripple.rotation.x = -Math.PI / 2;
      ripple.position.y = 0.765 + ri * 0.004;
      markDynamicSubtree(ripple);
      court.add(ripple);
      fountainRings.push({
        mesh: ripple,
        ph: fPhase + ri / 3,
        speed: 0.46,
        minScale: 0.55,
        maxScale: 3.7,
        baseOpacity: 0.44,
      });
    }

    if (!villageAssets?.entranceFountain) {
      // Sculpted 2-Tier Fountain Pedestal & Bronze Spout
      const stem1 = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 1.15, 8), stoneM);
      stem1.position.y = 1.1;
      stem1.castShadow = true;
      court.add(stem1);

      const midBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 0.48, 0.42, 10), stoneM);
      midBowl.position.y = 1.72;
      midBowl.castShadow = true;
      court.add(midBowl);

      const midBowlGold = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.06, 6, 16), goldM);
      midBowlGold.rotation.x = Math.PI / 2;
      midBowlGold.position.y = 1.92;
      court.add(midBowlGold);
    }

    const midWater = new THREE.Mesh(new THREE.CircleGeometry(1.06, 12), fountainWaterMat);
    midWater.rotation.x = -Math.PI / 2;
    midWater.position.y = 1.88;
    court.add(midWater);

    // 360° Flowing Mid-Bowl Overflow Waterfall Veil cascading into the lower stone basin
    const overflowCurtain = new THREE.Mesh(
      new THREE.CylinderGeometry(1.14, 1.38, 1.14, 20, 4, true),
      fountainCurtainMat
    );
    overflowCurtain.position.y = 1.33;
    markDynamicSubtree(overflowCurtain);
    court.add(overflowCurtain);

    if (!villageAssets?.entranceFountain) {
      const stem2 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 0.92, 8), bronzeM);
      stem2.position.y = 2.28;
      court.add(stem2);

      const topLotus = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.18, 0.34, 8), goldM);
      topLotus.position.y = 2.74;
      court.add(topLotus);
    }

    const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 8), bronzeM);
    nozzle.position.y = 3.04;
    court.add(nozzle);

    // Animated 2-layer pressurized crown geyser (inner crystal column + outer frothy sheath)
    const plumeCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.2, 1.05, 10, 1, true),
      fountainJetCoreMat
    );
    plumeCore.position.y = 3.64;
    markDynamicSubtree(plumeCore);
    court.add(plumeCore);

    const plumeSheath = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.15, 0.96, 12, 1, true),
      fountainJetCoreMat
    );
    plumeSheath.position.y = 3.56;
    markDynamicSubtree(plumeSheath);
    court.add(plumeSheath);

    // 8 Upper Parabolic Water Arcs (top lotus -> outer basin) + 8 Lower Rim Arcs (mid bowl -> outer basin)
    // Split into 2 independent dynamic groups so upper & lower tiers breathe out-of-phase in a choreographed water dance!
    const upperArcsGrp = new THREE.Group();
    upperArcsGrp.position.y = 0.76;
    const lowerArcsGrp = new THREE.Group();
    lowerArcsGrp.position.y = 0.76;
    const fChoreoPh = side > 0 ? 0 : 2.15;

    for (let ai = 0; ai < 8; ai++) {
      const ang = (ai / 8) * Math.PI * 2 + Math.PI / 8;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(Math.cos(ang) * 0.22, 2.12, Math.sin(ang) * 0.22),
        new THREE.Vector3(Math.cos(ang) * 1.16, 2.48, Math.sin(ang) * 1.16),
        new THREE.Vector3(Math.cos(ang) * 1.76, 0.0, Math.sin(ang) * 1.76)
      );
      const jetTube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 14, 0.042, 6, false),
        fountainArcMat
      );
      upperArcsGrp.add(jetTube);

      // Localized splash ripple ring right where each upper arc impacts the lower basin
      const hitX = Math.cos(ang) * 1.76;
      const hitZ = Math.sin(ang) * 1.76;
      const hitRing = new THREE.Mesh(
        new THREE.RingGeometry(0.14, 0.23, 14),
        new THREE.MeshBasicMaterial({
          color: 0xe6ffff,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      hitRing.rotation.x = -Math.PI / 2;
      hitRing.position.set(hitX, 0.775, hitZ);
      markDynamicSubtree(hitRing);
      court.add(hitRing);
      fountainRings.push({
        mesh: hitRing,
        ph: fPhase + ai * 0.19,
        speed: 1.18,
        minScale: 0.52,
        maxScale: 2.45,
        baseOpacity: 0.54,
      });

      // Mid-bowl rim cascading spouts rotated 22.5° from upper arcs for a woven 16-stream water crown
      const lowAng = ang + Math.PI / 8;
      const lowCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(Math.cos(lowAng) * 1.1, 1.14, Math.sin(lowAng) * 1.1),
        new THREE.Vector3(Math.cos(lowAng) * 1.58, 1.18, Math.sin(lowAng) * 1.58),
        new THREE.Vector3(Math.cos(lowAng) * 1.9, 0.0, Math.sin(lowAng) * 1.9)
      );
      const lowTube = new THREE.Mesh(
        new THREE.TubeGeometry(lowCurve, 10, 0.032, 5, false),
        fountainArcMat
      );
      lowerArcsGrp.add(lowTube);

      // Register arc landing splash droplets (6 droplets bursting at each impact point -> 48 per fountain)
      for (let d = 0; d < 6; d++) {
        const da = (d / 6) * Math.PI * 2 + ai * 0.7 + side;
        fountainDroplets.push({
          ox: fx + hitX,
          oy: fy + 0.78,
          oz: fz + hitZ,
          vx: Math.cos(da) * (0.48 + (d % 3) * 0.24),
          vy: 1.48 + (d % 4) * 0.36,
          vz: Math.sin(da) * (0.48 + (d % 3) * 0.24),
          life: 0.52 + (d % 3) * 0.12,
          ph: (ai * 0.13 + d * 0.17 + (side > 0 ? 0 : 0.41)) % 1,
          size: 0.044 + (d % 3) * 0.014,
          isSplash: true,
          choreoPh: fChoreoPh,
        });
      }
    }
    markDynamicSubtree(upperArcsGrp);
    markDynamicSubtree(lowerArcsGrp);
    addDetail(court, upperArcsGrp);
    addDetail(court, lowerArcsGrp);

    // Register 96 choreographed ballistic crown & mid-tier spray streaks launching from the lotus nozzle
    for (let d = 0; d < 96; d++) {
      const da = d * 2.39996 + (side > 0 ? 0.3 : 1.9);
      const tier = d % 3;
      const radialSpd = tier === 0 ? 1.02 + (d % 5) * 0.15 : tier === 1 ? 0.56 + (d % 4) * 0.12 : 0.22 + (d % 4) * 0.09;
      const upSpd = tier === 0 ? 3.25 + (d % 5) * 0.26 : tier === 1 ? 3.65 + (d % 4) * 0.28 : 4.2 + (d % 4) * 0.32;
      fountainDroplets.push({
        ox: fx,
        oy: fy + 3.12,
        oz: fz,
        vx: Math.cos(da) * radialSpd,
        vy: upSpd,
        vz: Math.sin(da) * radialSpd,
        life: tier === 0 ? 1.15 : tier === 1 ? 1.05 : 0.96,
        ph: (d / 96 + (side > 0 ? 0 : 0.37)) % 1,
        size: 0.042 + (d % 4) * 0.013,
        isSplash: false,
        choreoPh: fChoreoPh,
      });
    }

    // 4 Drifting Sunlit Fountain Mist Plumes hovering softly around the mid-bowl overflow veil
    const mistSprites: THREE.Sprite[] = [];
    for (let mi = 0; mi < 4; mi++) {
      const ma = (mi / 4) * Math.PI * 2;
      const ms = glow(court, Math.cos(ma) * 1.28, 1.06, Math.sin(ma) * 1.28, 1.9, gWht, true);
      markDynamicSubtree(ms);
      mistSprites.push(ms);
    }

    // Dynamic underwater cyan-gold reflection & crown mist sprites
    const basinGlow = glow(court, 0, 1.0, 0, 4.6, gCyan, false);
    const crownGlow = glow(court, 0, 3.35, 0, 3.1, gWht, true);
    markDynamicSubtree(basinGlow);
    markDynamicSubtree(crownGlow);
    fountainJets.push({
      core: plumeCore,
      sheath: plumeSheath,
      upperArcs: upperArcsGrp,
      lowerArcs: lowerArcsGrp,
      overflowCurtain,
      mistSprites,
      baseY: 3.62,
      ph: fChoreoPh,
      crownGlow,
      basinGlow,
    });

    // 4 Surrounding Curved Low Adobe Stone Planters + Manicured Hedges + Blooms
    for (let qi = 0; qi < 4; qi++) {
      const qa = (qi / 4) * Math.PI * 2 + Math.PI / 4;
      const px = Math.cos(qa) * 3.85;
      const pz = Math.sin(qa) * 3.85;
      const planter = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.44, 0.85), adobeM);
      planter.position.set(px, 0.34, pz);
      planter.rotation.y = -qa + Math.PI / 2;
      planter.receiveShadow = true;
      court.add(planter);

      const capRim = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.08, 0.96), stoneM);
      capRim.position.set(px, 0.58, pz);
      capRim.rotation.y = -qa + Math.PI / 2;
      court.add(capRim);

      // Register manicured hedge & blooming tropical flowers on top of each planter
      hedgeCollectors.push({
        x: fx + px,
        y: fy + 0.74,
        z: fz + pz,
        sx: 1.55,
        sy: 0.48,
        sz: 0.68,
        ry: -qa + Math.PI / 2,
      });
      addFloralCluster(fx + px, fy + 0.92, fz + pz, 0.65, 6, qi + side * 3);
      collisionWorld?.addOrientedBox(fx + px, fy + 0.55, fz + pz, 2.0, 1.1, 0.92, -qa + Math.PI / 2, true);
    }
    collisionWorld?.addCylinder(fx, fz, 2.78, fy, fy + 3.2, true);

    // 2 Small Heritage Garden Bollard Lamps beside each fountain facing Main Avenue
    for (const bz of [-2.9, 2.9]) {
      const bx = -side * 3.55;
      const bol = new THREE.Group();
      bol.position.set(bx, 0.14, bz);
      const bPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.92, 6), darkTimberM);
      bPost.position.y = 0.46;
      bol.add(bPost);
      const bLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.28, 6), capizGlowM);
      bLantern.position.y = 1.04;
      bol.add(bLantern);
      const bRoof = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 6), goldM);
      bRoof.position.y = 1.24;
      bol.add(bRoof);
      glow(bol, 0, 1.04, 0, 1.85, gGold, true);
      court.add(bol);
    }

    root.add(court);
  }

  /* =====================================================================
     2. LAKESIDE TIMBER VIEWING BOARDWALK, OVER-WATER GAZEBO PIER, LILIES & REEDS
     ===================================================================== */
  {
    const pier = new THREE.Group();
    const deckY = 0.56;
    // Pier runs from east shore (-17.5, 15.6) out over Twilight Lake to gazebo center (-26.0, 16.4)
    const pStart = new THREE.Vector3(-17.4, deckY, 15.5);
    const pEnd = new THREE.Vector3(-25.8, deckY, 16.3);
    const pierVec = pEnd.clone().sub(pStart);
    const pierLen = pierVec.length();
    const pierYaw = Math.atan2(pierVec.x, pierVec.z);

    // 3 Flush Adobe Threshold Stepping Stones bridging the Lakeside Cobblestone Landing (-16.2, 15.5) onto the boardwalk ramp
    for (let si = 0; si < 3; si++) {
      const sx = THREE.MathUtils.lerp(-16.1, -17.15, si / 2);
      const sz = THREE.MathUtils.lerp(15.5, 15.5, si / 2);
      const step = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.12, 7), stoneM);
      step.position.set(sx, Math.max(0.02, groundY(sx, sz)) + 0.05, sz);
      step.receiveShadow = true;
      pier.add(step);
    }

    // Timber entry ramp steps onto boardwalk
    const ramp = new THREE.Group();
    ramp.position.copy(pStart);
    ramp.rotation.y = pierYaw;
    for (let st = 0; st < 3; st++) {
      const tread = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.14, 0.34), narraM);
      tread.position.set(0, -0.44 + st * 0.17, -0.68 + st * 0.32);
      tread.receiveShadow = true;
      ramp.add(tread);
    }
    pier.add(ramp);

    // Main Planked Boardwalk Deck + Timber Pilings + Balustrade Railings
    const bridge = new THREE.Group();
    bridge.position.copy(pStart).lerp(pEnd, 0.5);
    bridge.rotation.y = pierYaw;

    const stringerDeck = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.18, pierLen), darkTimberM);
    stringerDeck.position.y = -0.09;
    stringerDeck.castShadow = true;
    stringerDeck.receiveShadow = true;
    bridge.add(stringerDeck);

    // Individual weathered narra cross-planks (detail group)
    const plankCount = 16;
    const planksGrp = new THREE.Group();
    for (let pi = 0; pi < plankCount; pi++) {
      const pz = THREE.MathUtils.lerp(-pierLen * 0.48, pierLen * 0.48, pi / (plankCount - 1));
      const plank = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.06, 0.38), narraM);
      plank.position.set(0, 0.03, pz);
      plank.receiveShadow = true;
      planksGrp.add(plank);
    }
    addDetail(bridge, planksGrp);

    // Support Pilings & Side Railings + Lantern Posts
    const postPositions = [-pierLen * 0.46, -pierLen * 0.16, pierLen * 0.16, pierLen * 0.44];
    for (const sx of [-1.08, 1.08]) {
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, pierLen * 0.92), narraM);
      topRail.position.set(sx, 0.96, 0);
      bridge.add(topRail);
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, pierLen * 0.92), darkTimberM);
      midRail.position.set(sx, 0.52, 0);
      bridge.add(midRail);

      postPositions.forEach((pz, idx) => {
        // Driven underwater piling
        const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 2.2, 7), darkTimberM);
        pile.position.set(sx, -1.1, pz);
        bridge.add(pile);
        // Railing post
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 0.14), darkTimberM);
        post.position.set(sx, 0.56, pz);
        bridge.add(post);
        // Pier Lantern Posts on alternate posts
        if (idx === 0 || idx === 2) {
          const tallPost = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.25, 0.13), darkTimberM);
          tallPost.position.set(sx, 1.72, pz);
          bridge.add(tallPost);
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.07, 0.07), goldM);
          arm.position.set(sx - Math.sign(sx) * 0.22, 2.28, pz);
          bridge.add(arm);
          addHangingCapizLantern(bridge, sx - Math.sign(sx) * 0.38, 2.26, pz, 0.72, idx + sx);
        }
      });
    }
    pier.add(bridge);

    // Octagonal Over-Water Bahay Kubo Lookout Gazebo at Pier Head (-26.8, 16.4)
    const head = new THREE.Group();
    head.position.set(-27.2, deckY, 16.45);
    head.rotation.y = pierYaw;

    const headDeck = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 2.95, 0.22, 8), narraM);
    headDeck.position.y = -0.06;
    headDeck.castShadow = true;
    headDeck.receiveShadow = true;
    head.add(headDeck);

    // 8 Over-water support pilings & perimeter pillars
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(a) * 2.45;
      const pz = Math.sin(a) * 2.45;
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.4, 7), darkTimberM);
      piling.position.set(px, -1.25, pz);
      head.add(piling);

      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.95, 7), darkTimberM);
      col.position.set(px, 1.5, pz);
      head.add(col);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.14, 7), goldM);
      collar.position.set(px, 2.84, pz);
      head.add(collar);

      // Perimeter safety railing except on the entry side facing the boardwalk (-Z in local space)
      const nextA = ((i + 1) / 8) * Math.PI * 2 + Math.PI / 8;
      const midA = (a + nextA) * 0.5;
      const isEntry = Math.sin(midA) < -0.75;
      if (!isEntry) {
        const mx = Math.cos(midA) * 2.38;
        const mz = Math.sin(midA) * 2.38;
        const rRail = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.1, 0.1), narraM);
        rRail.position.set(mx, 0.92, mz);
        rRail.rotation.y = -midA + Math.PI / 2;
        head.add(rRail);
        const lowRail = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.34, 0.08), darkTimberM);
        lowRail.position.set(mx, 0.42, mz);
        lowRail.rotation.y = -midA + Math.PI / 2;
        head.add(lowRail);
      }
    }

    // Twin Lakeside Timber Benches seated flush on the pier deck
    for (const bx of [-1.45, 1.45]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.42, 1.55), narraM);
      bench.position.set(bx, 0.26, 0.35);
      head.add(bench);
    }

    // Single-Tier Octagonal Royal Burgundy Clay-Tile Roof + Hanging Capiz Chandelier
    const eavesRing = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.11, 6, 8), darkTimberM);
    eavesRing.rotation.x = Math.PI / 2;
    eavesRing.rotation.z = Math.PI / 8;
    eavesRing.position.y = 2.98;
    head.add(eavesRing);

    const pierRoof = new THREE.Mesh(new THREE.ConeGeometry(3.48, 1.85, 8), roofM);
    pierRoof.rotation.y = Math.PI / 8;
    pierRoof.position.y = 2.98 + 0.925;
    pierRoof.castShadow = true;
    head.add(pierRoof);

    addRoofFinial(head, 0, 4.82, 0, 0.85);
    addHangingCapizLantern(head, 0, 3.05, 0, 1.08, 3.1);

    // Warm golden pier floor light pool + chandelier aura (flickers softly with hanging Capiz sway)
    const pierPoolMat = new THREE.MeshBasicMaterial({
      color: 0xffcb6d,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pierPool = new THREE.Mesh(new THREE.CircleGeometry(2.55, 16), pierPoolMat);
    pierPool.rotation.x = -Math.PI / 2;
    pierPool.position.y = 0.11;
    markDynamicSubtree(pierPool);
    head.add(pierPool);
    floorPoolShimmers.push({ mat: pierPoolMat, baseOp: 0.24, ph: 0.7 });
    glow(head, 0, 2.25, 0, 5.2, gGold, false);

    pier.add(head);
    root.add(pier);

    // Water Lilies & Glowing Lotus Blooms floating organically around Twilight Lake
    const lilyPadMat = new THREE.MeshStandardMaterial({
      color: 0x1e6b3a,
      roughness: 0.65,
      side: THREE.DoubleSide,
    });
    const lotusPetalMat = new THREE.MeshStandardMaterial({
      color: 0xffb3d6,
      emissive: 0xff6da8,
      emissiveIntensity: 0.65,
      roughness: 0.4,
    });
    const lotusCenterMat = new THREE.MeshBasicMaterial({ color: 0xffe478 });

    const lilySeeds: [number, number, number, boolean][] = [
      [-28.8, 12.2, 0.72, true],
      [-29.6, 12.9, 0.52, false],
      [-27.8, 12.6, 0.46, false],
      [-31.2, 21.8, 0.78, true],
      [-30.2, 22.4, 0.56, false],
      [-32.4, 22.2, 0.48, true],
      [-26.5, 20.2, 0.68, true],
      [-25.7, 19.6, 0.52, false],
      [-37.5, 11.4, 0.82, true],
      [-38.6, 11.9, 0.58, false],
      [-43.2, 16.5, 0.76, true],
      [-42.1, 17.6, 0.54, false],
      [-39.8, 24.4, 0.74, true],
      [-38.8, 23.8, 0.5, false],
      [-34.0, 14.5, 0.66, true],
      [-33.1, 15.1, 0.48, false],
      [-24.2, 13.8, 0.62, true],
      [-29.4, 19.2, 0.56, false],
    ];
    const padGeo = new THREE.CircleGeometry(1, 12, 0.28, Math.PI * 2 - 0.56);
    padGeo.rotateX(-Math.PI / 2);

    lilySeeds.forEach(([lx, lz, ls, hasLotus], idx) => {
      const lg = new THREE.Group();
      lg.position.set(lx, -0.02, lz);
      lg.rotation.y = idx * 1.15;
      const pad = new THREE.Mesh(padGeo, lilyPadMat);
      pad.scale.setScalar(ls);
      lg.add(pad);
      if (hasLotus) {
        for (let p = 0; p < 6; p++) {
          const pa = (p / 6) * Math.PI * 2;
          const pet = new THREE.Mesh(new THREE.ConeGeometry(0.11 * ls, 0.28 * ls, 4), lotusPetalMat);
          pet.position.set(Math.cos(pa) * 0.11 * ls, 0.12 * ls, Math.sin(pa) * 0.11 * ls);
          pet.rotation.z = -Math.cos(pa) * 0.55;
          pet.rotation.x = Math.sin(pa) * 0.55;
          lg.add(pet);
        }
        const heart = new THREE.Mesh(new THREE.SphereGeometry(0.09 * ls, 6, 5), lotusCenterMat);
        heart.position.y = 0.12 * ls;
        lg.add(heart);
      }
      let lilyRing: THREE.Mesh | undefined;
      if (hasLotus && idx % 2 === 0) {
        lilyRing = new THREE.Mesh(
          new THREE.RingGeometry(ls * 0.92, ls * 1.04, 16),
          new THREE.MeshBasicMaterial({
            color: 0x9ef0ff,
            transparent: true,
            opacity: 0.26,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        );
        lilyRing.rotation.x = -Math.PI / 2;
        lilyRing.position.y = 0.015;
        markDynamicSubtree(lilyRing);
        lg.add(lilyRing);
      }
      markLocalBatchRoot(lg);
      root.add(lg);
      lilyNodes.push({
        obj: lg,
        baseX: lx,
        baseY: -0.02,
        baseZ: lz,
        baseYaw: idx * 1.15,
        ph: idx * 0.85,
        ring: lilyRing,
      });
    });

    // Instanced Shoreline Cattail Reeds bordering Twilight Lake
    const reedAngles = [
      0.38, 0.52, 0.72, 1.05, 1.28, 1.68, 2.08, 2.38, 2.74, 3.12, 3.55, 3.92, 4.28, 4.65, 5.02,
      5.42, 5.72,
    ];
    const reedTransforms: { x: number; y: number; z: number; h: number; rx: number; rz: number }[] = [];
    reedAngles.forEach((ang, ci) => {
      const cx = -36 + Math.cos(ang) * 14.3;
      const cz = 18 + Math.sin(ang) * 9.3;
      for (let k = 0; k < 5; k++) {
        const jx = cx + Math.cos(k * 1.7 + ci) * 0.65;
        const jz = cz + Math.sin(k * 2.1 + ci) * 0.65;
        reedTransforms.push({
          x: jx,
          y: groundY(jx, jz) - 0.1,
          z: jz,
          h: 1.05 + ((k + ci) % 4) * 0.26,
          rx: ((k % 3) - 1) * 0.14,
          rz: (((k + ci) % 3) - 1) * 0.14,
        });
      }
    });

    const stalkGeo = new THREE.CylinderGeometry(0.024, 0.042, 1.0, 5);
    stalkGeo.translate(0, 0.5, 0);
    const reedStalkMat = new THREE.MeshStandardMaterial({ color: 0x265c2e, roughness: 0.8 });
    applyTreeWindShader(reedStalkMat, windUniforms, {
      baseY: 0,
      heightSpan: 1.05,
      swayAmp: 0.28,
      flutterAmp: 0.045,
      tag: 'lake-reed-stalk',
    });
    const reedStalkI = new THREE.InstancedMesh(stalkGeo, reedStalkMat, reedTransforms.length);

    const tipGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.28, 6);
    tipGeo.translate(0, 0.92, 0);
    const reedTipMat = new THREE.MeshStandardMaterial({ color: 0x5c3621, roughness: 0.88 });
    applyTreeWindShader(reedTipMat, windUniforms, {
      baseY: 0,
      heightSpan: 1.05,
      swayAmp: 0.28,
      flutterAmp: 0.045,
      tag: 'lake-reed-tip',
    });
    const reedTipI = new THREE.InstancedMesh(tipGeo, reedTipMat, reedTransforms.length);
    const dummy = new THREE.Object3D();
    reedTransforms.forEach((rt, idx) => {
      dummy.position.set(rt.x, rt.y, rt.z);
      dummy.rotation.set(rt.rx, idx * 0.9, rt.rz);
      dummy.scale.set(1, rt.h, 1);
      dummy.updateMatrix();
      reedStalkI.setMatrixAt(idx, dummy.matrix);
      reedTipI.setMatrixAt(idx, dummy.matrix);
    });
    reedStalkI.instanceMatrix.needsUpdate = true;
    reedTipI.instanceMatrix.needsUpdate = true;
    root.add(reedStalkI, reedTipI);
  }

  /* =====================================================================
     3. HUB-SIDE FIESTA FOOD CARTS / KIOSKO STALLS & MYTHICAL SCULPTURES
     ===================================================================== */
  const buildFiestaCart = (
    x: number,
    z: number,
    yaw: number,
    title: string,
    stripeHex1: string,
    stripeHex2: string,
    ph: number,
    cartModel?: THREE.Object3D | null
  ) => {
    const cart = new THREE.Group();
    const gy = groundY(x, z);
    cart.position.set(x, gy, z);
    cart.rotation.y = yaw;

    if (cartModel) {
      cart.add(cloneStaticVillageAsset(cartModel));
    } else {
      // Compact cobblestone base apron
      const pad = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.12, 2.6), adobeM);
      pad.position.y = 0.06;
      pad.receiveShadow = true;
      cart.add(pad);

      // Carved wooden cart body & tiled counter
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.45, 1.05, 1.32), narraM);
      body.position.y = 0.88;
      body.castShadow = true;
      body.receiveShadow = true;
      cart.add(body);

      const trimPanel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.65, 1.38), maroonM);
      trimPanel.position.y = 0.88;
      cart.add(trimPanel);

      const counter = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.12, 1.56), stoneM);
      counter.position.y = 1.45;
      cart.add(counter);

      // Grounded spoked heritage cart wheels (resting flush on pad top y = 0.12) + axle & support legs
      const wheelAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.66, 8), darkTimberM);
      wheelAxle.rotation.z = Math.PI / 2;
      wheelAxle.position.set(0, 0.635, 0);
      cart.add(wheelAxle);

      for (const lx of [-1.06, 1.06]) {
        for (const lz of [-0.54, 0.54]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.1), darkTimberM);
          leg.position.set(lx, 0.26, lz);
          cart.add(leg);
        }
      }

      for (const sx of [-1.28, 1.28]) {
        const wheel = new THREE.Group();
        wheel.position.set(sx, 0.635, 0);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.055, 6, 14), darkTimberM);
        rim.rotation.y = Math.PI / 2;
        wheel.add(rim);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.14, 8), goldM);
        hub.rotation.z = Math.PI / 2;
        wheel.add(hub);
        for (let sp = 0; sp < 4; sp++) {
          const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.88, 5), darkTimberM);
          spoke.rotation.x = (sp / 4) * Math.PI;
          wheel.add(spoke);
        }
        cart.add(wheel);
      }

      // 4 Corner Canopy Posts + Perimeter Header Frame + Striped Scalloped Fiesta Awning
      for (const px of [-1.18, 1.18]) {
        for (const pz of [-0.62, 0.62]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.52, 6), darkTimberM);
          post.position.set(px, 2.2, pz);
          cart.add(post);
        }
      }
      const frontHeader = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.1, 0.1), darkTimberM);
      frontHeader.position.set(0, 2.94, 0.62);
      cart.add(frontHeader);

      const stripeMat = new THREE.MeshStandardMaterial({
        map: createCanopyStripeTex(stripeHex1, stripeHex2),
        roughness: 0.72,
      });
      const canopyGeo = new THREE.ConeGeometry(Math.SQRT1_2, 0.78, 4);
      canopyGeo.rotateY(Math.PI / 4);
      const canopy = new THREE.Mesh(canopyGeo, stripeMat);
      canopy.scale.set(2.86, 1, 1.72);
      canopy.position.y = 3.33;
      canopy.castShadow = true;
      cart.add(canopy);
      addRoofFinial(cart, 0, 3.71, 0, 0.55);
    }

    // Illuminated Signage Fascia Plaque mounted cleanly onto the front canopy header frame
    const signTex = tex.sign(title, stripeHex1, '#FFE8A6', null, 2.1 / 0.46);
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.62,
      roughness: 0.44,
    });
    const plaqueBack = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.52, 0.08), darkTimberM);
    plaqueBack.position.set(0, 2.66, 0.68);
    cart.add(plaqueBack);
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.46), signMat);
    plaque.position.set(0, 2.66, 0.73);
    cart.add(plaque);

    if (!cartModel) {
      // Warm Countertop Display Jars / Glow & Under-Canopy Capiz Lantern
      for (const jx of [-0.65, 0, 0.65]) {
        const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.28, 7), capizGlowM);
        jar.position.set(jx, 1.64, 0.28);
        cart.add(jar);
      }
    }
    addHangingCapizLantern(cart, 0, 2.95, 0.42, 0.62, ph);

    // Aromatic rising steam / grill smoke / frosty sorbetes vapor wisps drifting in the park breeze
    const isGrill = title.includes('INIHAW');
    const isCold = title.includes('SORBETES');
    const steamColor = isGrill ? 0xffe4c4 : isCold ? 0xd2f7ff : 0xfff6e2;
    const steamCount = isGrill ? 14 : 10;
    for (let si = 0; si < steamCount; si++) {
      const localX = ((si % 5) - 2) * 0.36;
      const localZ = ((si % 3) - 1) * 0.2;
      const wx = x + Math.cos(yaw) * localX + Math.sin(yaw) * localZ;
      const wz = z - Math.sin(yaw) * localX + Math.cos(yaw) * localZ;
      cartSteams.push({
        ox: wx,
        oy: gy + 1.66,
        oz: wz,
        riseH: isGrill ? 2.15 : isCold ? 0.95 : 1.45,
        speed: isGrill ? 0.48 + (si % 4) * 0.08 : isCold ? 0.34 + (si % 3) * 0.06 : 0.4 + (si % 4) * 0.06,
        ph: (ph * 0.37 + si / steamCount) % 1,
        size: isGrill ? 0.14 + (si % 3) * 0.04 : 0.1 + (si % 3) * 0.03,
        colHex: steamColor,
      });
    }
    if (isGrill) {
      const ember = glow(cart, 0, 1.68, 0.1, 2.2, gGold, false);
      markDynamicSubtree(ember);
      animatedEmberGlows.push({ sp: ember, baseScale: 2.2, ph });
    }

    // Side flower accents softening cart corners
    addFloralCluster(x + Math.cos(yaw) * 1.9, gy + 0.14, z - Math.sin(yaw) * 1.9, 0.55, 4, ph);
    addFloralCluster(x - Math.cos(yaw) * 1.9, gy + 0.14, z + Math.sin(yaw) * 1.9, 0.55, 4, ph + 2);

    root.add(cart);
    collisionWorld?.addOrientedBox(x, gy + 1.4, z, 2.85, 2.8, 1.68, yaw, true);
  };

  // 3 Distinct Filipino Fiesta Food Carts in Open Hub-Side Lawns
  buildFiestaCart(
    -7.5,
    -16.8,
    Math.PI * 0.22,
    'SORBETES & HALO-HALO',
    '#7A1C2D',
    '#F7E7CA',
    1.1,
    villageAssets?.cartSorbetes
  );
  buildFiestaCart(
    13.8,
    -14.2,
    -Math.PI * 0.28,
    'KAKANIN & BIBINGKA',
    '#1F5C44',
    '#F7E7CA',
    2.4,
    villageAssets?.cartKakanin
  );
  buildFiestaCart(
    -15.8,
    8.6,
    Math.PI * 0.32,
    'FIESTA INIHAW GRILL',
    '#8A2B18',
    '#FFE2A8',
    3.7,
    villageAssets?.cartInihawGrill
  );

  // Instagrammable Photo-Op Setups: West Golden Tandang Selfie Arch + East Sampaguita Moon Selfie Arch + Lakeside Floral Pier Arch
  if (villageAssets?.tandangPhotoArch) {
    const photoGrp = new THREE.Group();
    photoGrp.position.set(-8.6, groundY(-8.6, 18.8), 18.8);
    photoGrp.rotation.y = Math.PI * 0.28;
    photoGrp.add(cloneStaticVillageAsset(villageAssets.tandangPhotoArch));
    root.add(photoGrp);
  }
  if (villageAssets?.sampaguitaMoonPhotoArch) {
    const eastPhotoGrp = new THREE.Group();
    const epx = 8.6;
    const epz = 18.8;
    const epy = groundY(epx, epz);
    eastPhotoGrp.position.set(epx, epy, epz);
    eastPhotoGrp.rotation.y = -Math.PI * 0.28; // Symmetric East mirror welcoming guests off Main Entrance Avenue!
    eastPhotoGrp.add(cloneStaticVillageAsset(villageAssets.sampaguitaMoonPhotoArch));
    // Warm Capiz & Sampaguita lunar glow sprites framing the East Fountain photo stage
    glow(eastPhotoGrp, 0.0, 3.88, -1.25, 3.8, gWht, true);
    glow(eastPhotoGrp, -1.18, 2.78, -1.20, 2.4, gGold, true);
    glow(eastPhotoGrp, 1.18, 2.78, -1.20, 2.4, gGold, true);
    glow(eastPhotoGrp, -2.18, 1.38, -0.95, 2.1, gGold, true);
    glow(eastPhotoGrp, 2.18, 1.38, -0.95, 2.1, gGold, true);
    root.add(eastPhotoGrp);
    collisionWorld?.addCylinder(epx, epz - 0.65, 1.15, epy, epy + 3.6, true);
  }
  if (villageAssets?.lakesideSelfieArch) {
    const lakeArchGrp = new THREE.Group();
    lakeArchGrp.position.set(-16.2, groundY(-16.2, 15.5), 15.5);
    lakeArchGrp.rotation.y = Math.PI * 0.5;
    lakeArchGrp.add(cloneStaticVillageAsset(villageAssets.lakesideSelfieArch));
    root.add(lakeArchGrp);
  }

  // Mythical Sculpture 1: San Pedro Sampaguita Blossom Monument on Open West-NW Lawn (-23.5, -11.5)
  // Celebrates San Pedro, Laguna as the Sampaguita Capital of the Philippines (clear of all walkways & lamps)
  {
    const sx = PARK_MONUMENT_SPECS[0].x;
    const sz = PARK_MONUMENT_SPECS[0].z;
    const sy = groundY(sx, sz);
    const mon = new THREE.Group();
    mon.name = PARK_MONUMENT_SPECS[0].id;
    mon.position.set(sx, sy, sz);

    if (villageAssets?.sampaguitaMonumentBase) {
      mon.add(cloneStaticVillageAsset(villageAssets.sampaguitaMonumentBase));
    } else {
      const flowerRing = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 0.34, 16), adobeM);
      flowerRing.position.y = 0.17;
      flowerRing.receiveShadow = true;
      mon.add(flowerRing);

      const soil = new THREE.Mesh(
        new THREE.CylinderGeometry(2.38, 2.38, 0.36, 16),
        new THREE.MeshStandardMaterial({ color: 0x26381e, roughness: 0.95 })
      );
      soil.position.y = 0.19;
      mon.add(soil);

      // Stepped Octagonal Limestone Plinth & Turned Heritage Stone-and-Maroon Urn Pedestal
      const ped1 = new THREE.Mesh(new THREE.CylinderGeometry(1.16, 1.36, 0.48, 8), stoneM);
      ped1.position.y = 0.6;
      ped1.castShadow = true;
      ped1.receiveShadow = true;
      mon.add(ped1);

      const urnProfile: THREE.Vector2[] = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.96, 0.0),
        new THREE.Vector2(0.92, 0.12),
        new THREE.Vector2(0.72, 0.28),
        new THREE.Vector2(0.62, 0.56),
        new THREE.Vector2(0.68, 0.84),
        new THREE.Vector2(0.88, 1.02),
        new THREE.Vector2(0.96, 1.12),
        new THREE.Vector2(0.84, 1.14),
        new THREE.Vector2(0.0, 1.14),
      ];
      const pedUrn = new THREE.Mesh(new THREE.LatheGeometry(urnProfile, 16), maroonM);
      pedUrn.position.y = 0.84;
      pedUrn.castShadow = true;
      pedUrn.receiveShadow = true;
      mon.add(pedUrn);

      const pedWaistRing = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.042, 8, 24), goldM);
      pedWaistRing.rotation.x = Math.PI / 2;
      pedWaistRing.position.y = 1.4;
      mon.add(pedWaistRing);

      const pedGoldRim = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 0.94, 0.16, 16), goldM);
      pedGoldRim.position.y = 2.04;
      pedGoldRim.castShadow = true;
      mon.add(pedGoldRim);
    }

    // Sculpted Botanical Materials (Varied PBR Roughness & Metalness for Ceramic-Pearl, Jade Leaf & Satin Gold)
    const sampLeafMat = new THREE.MeshStandardMaterial({
      color: 0x1d5b3d,
      emissive: 0x071f13,
      emissiveIntensity: 0.2,
      roughness: 0.44,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
    const sampPetalMat = new THREE.MeshStandardMaterial({
      color: 0xfffcf2,
      emissive: 0x524228,
      emissiveIntensity: 0.24,
      roughness: 0.3,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    const sampBudMat = new THREE.MeshStandardMaterial({
      color: 0xf7f2e3,
      emissive: 0x3b311e,
      emissiveIntensity: 0.2,
      roughness: 0.36,
      metalness: 0.05,
    });
    const nectarPearlMat = new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffc852,
      emissiveIntensity: 1.45,
      roughness: 0.18,
      metalness: 0.22,
    });

    // Helper: Custom Cupped Sampaguita Petal / Ovate Leaf BufferGeometry (base at origin, extends along +Y)
    const createBotanicalBladeGeo = (
      length: number,
      maxHalfW: number,
      cupDepth: number,
      archZ: number,
      tipPinch: number
    ): THREE.BufferGeometry => {
      const segL = 10;
      const segW = 6;
      const pos: number[] = [];
      const uvs: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= segL; i++) {
        const v = i / segL;
        // Organic Sampaguita petal / jasmine leaf silhouette
        const widthEnv = Math.sin(Math.pow(v, 0.72) * Math.PI) * (1.0 - Math.pow(v, 3.2) * tipPinch);
        const halfW = Math.max(0.008, maxHalfW * widthEnv);
        const y = v * length;
        const spineZ = archZ * Math.sin(v * Math.PI * 0.85) - archZ * 0.32 * v * v;
        for (let j = 0; j <= segW; j++) {
          const u = j / segW;
          const s = u * 2 - 1; // -1..+1
          const x = s * halfW;
          const cup = cupDepth * (1 - s * s) * Math.sin(v * Math.PI);
          pos.push(x, y, spineZ - cup);
          uvs.push(u, v);
        }
      }
      const stride = segW + 1;
      for (let i = 0; i < segL; i++) {
        for (let j = 0; j < segW; j++) {
          const a = i * stride + j;
          const b = (i + 1) * stride + j;
          const c = (i + 1) * stride + (j + 1);
          const d = i * stride + (j + 1);
          idx.push(a, d, b);
          idx.push(b, d, c);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      return geo;
    };

    // Sculpted Jade-Green Calyx Bowl grounding the blossom cleanly on top of the gold rim
    const calyxCup = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.72, 0.22, 14), sampLeafMat);
    calyxCup.position.y = 2.21;
    calyxCup.castShadow = true;
    mon.add(calyxCup);

    // 5 Arching Jade-Emerald Sampaguita Leaves radiating cleanly around the calyx collar
    const leafGeo = createBotanicalBladeGeo(1.18, 0.38, -0.07, 0.24, 0.15);
    for (let li = 0; li < 5; li++) {
      const la = (li / 5) * Math.PI * 2 + 0.22;
      const leafHolder = new THREE.Group();
      leafHolder.position.set(Math.sin(la) * 0.42, 2.22, Math.cos(la) * 0.42);
      leafHolder.rotation.y = la;
      const leafMesh = new THREE.Mesh(leafGeo, sampLeafMat);
      leafMesh.rotation.x = 1.18;
      leafMesh.castShadow = true;
      leafHolder.add(leafMesh);
      mon.add(leafHolder);
    }

    // 3 Graceful Side Sampaguita Buds on Curved Antique-Gold Stems (tucked between the leaves)
    const budProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.11, 0.05),
      new THREE.Vector2(0.16, 0.18),
      new THREE.Vector2(0.13, 0.32),
      new THREE.Vector2(0.05, 0.44),
      new THREE.Vector2(0.0, 0.5),
    ];
    const budGeo = new THREE.LatheGeometry(budProfile, 12);
    const budDetailGrp = new THREE.Group();
    for (let bi = 0; bi < 3; bi++) {
      const ba = (bi / 3) * Math.PI * 2 + 0.62;
      const budArm = new THREE.Group();
      budArm.rotation.y = ba;
      const stemCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 2.2, 0.34),
        new THREE.Vector3(0, 2.46, 0.68),
        new THREE.Vector3(0, 2.74, 0.88),
      ]);
      const stem = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 8, 0.032, 6, false), goldM);
      budArm.add(stem);

      const budCalyx = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.18, 6), sampLeafMat);
      budCalyx.position.set(0, 2.72, 0.88);
      budCalyx.rotation.x = Math.PI + 0.34;
      budArm.add(budCalyx);

      const bud = new THREE.Mesh(budGeo, sampBudMat);
      bud.position.set(0, 2.75, 0.89);
      bud.rotation.x = 0.34;
      bud.castShadow = true;
      budArm.add(bud);
      budDetailGrp.add(budArm);
    }
    addDetail(mon, budDetailGrp);

    // Outer Tier: 7 Broad Sculpted Pearl-White Sampaguita Star-Petals
    const outerPetalGeo = createBotanicalBladeGeo(1.06, 0.36, 0.09, -0.14, 0.08);
    for (let pi = 0; pi < 7; pi++) {
      const pa = (pi / 7) * Math.PI * 2;
      const pHolder = new THREE.Group();
      pHolder.position.set(Math.sin(pa) * 0.24, 2.29, Math.cos(pa) * 0.24);
      pHolder.rotation.y = pa;
      const pMesh = new THREE.Mesh(outerPetalGeo, sampPetalMat);
      pMesh.rotation.x = 0.86;
      pMesh.castShadow = true;
      pHolder.add(pMesh);
      mon.add(pHolder);
    }

    // Inner Tier: 7 Upright Cupped Pearl-White Petals (Gently Breathing Night-Bloom Animation)
    const innerPetalGeo = createBotanicalBladeGeo(0.84, 0.29, 0.08, -0.1, 0.06);
    const innerPetals: { pivot: THREE.Group; baseTilt: number; ph: number }[] = [];
    for (let pi = 0; pi < 7; pi++) {
      const pa = ((pi + 0.5) / 7) * Math.PI * 2;
      const pHolder = new THREE.Group();
      pHolder.position.set(Math.sin(pa) * 0.16, 2.34, Math.cos(pa) * 0.16);
      pHolder.rotation.y = pa;
      const pivot = new THREE.Group();
      const baseTilt = 0.42;
      pivot.rotation.x = baseTilt;
      const pMesh = new THREE.Mesh(innerPetalGeo, sampPetalMat);
      pMesh.castShadow = true;
      pivot.add(pMesh);
      markDynamicSubtree(pivot);
      pHolder.add(pivot);
      mon.add(pHolder);
      innerPetals.push({ pivot, baseTilt, ph: pi * 0.55 });
    }

    // Central Sculpted Golden Receptacle Cup, 7 Stamen Filaments & Luminous Golden Dew Pearl
    const receptacle = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.16, 12), goldM);
    receptacle.position.y = 2.38;
    mon.add(receptacle);

    const stamenDetail = new THREE.Group();
    for (let si = 0; si < 7; si++) {
      const sa = (si / 7) * Math.PI * 2;
      const stHolder = new THREE.Group();
      stHolder.position.set(Math.sin(sa) * 0.12, 2.44, Math.cos(sa) * 0.12);
      stHolder.rotation.y = sa;
      const filament = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.42, 6), goldM);
      filament.position.set(0, 0.2, 0.06);
      filament.rotation.x = 0.28;
      stHolder.add(filament);
      const anther = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), nectarPearlMat);
      anther.position.set(0, 0.41, 0.12);
      stHolder.add(anther);
      stamenDetail.add(stHolder);
    }
    addDetail(mon, stamenDetail);

    const dewOrb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 14), nectarPearlMat);
    dewOrb.position.y = 2.58;
    mon.add(dewOrb);

    const sampGlow = glow(mon, 0, 2.74, 0, 3.4, gGold, false);
    markDynamicSubtree(sampGlow);
    sampaguitaMonumentAnim.push({
      innerPetals,
      glow: sampGlow,
      ph: 0.4,
    });

    // Warm golden twilight pollen motes spiraling gently above the Sampaguita Blossom Monument
    for (let mi = 0; mi < 12; mi++) {
      monumentMotes.push({
        cx: sx,
        cy: sy + 1.5,
        cz: sz,
        rad: 1.45 + (mi % 3) * 0.3,
        height: 2.8,
        speed: 0.3 + (mi % 4) * 0.06,
        ph: mi / 12,
        colHex: mi % 2 === 0 ? 0xfff2b8 : 0xffe07a,
      });
    }
    addFloralCluster(sx, sy + 0.38, sz, 2.05, 16, 4.2);
    root.add(mon);
    collisionWorld?.addCylinder(sx, sz, 2.72, sy, sy + 3.4, true);
  }

  // Mythical Sculpture 2: Grounded Diwata Lotus Water-Basin & Frosted Capiz Garden Lantern (19.2, -20.0)
  // Physically built carved-stone reflecting pool, bronze lotus cradle & wrought-bronze Capiz lantern (clear of all paths)
  {
    const tx = PARK_MONUMENT_SPECS[1].x;
    const tz = PARK_MONUMENT_SPECS[1].z;
    const ty = groundY(tx, tz);
    const totem = new THREE.Group();
    totem.name = PARK_MONUMENT_SPECS[1].id;
    totem.position.set(tx, ty, tz);

    // 1. Octagonal Adobe Garden Planter Curb + Recessed Dark-Basalt Lotus Reflecting Pool
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.26, 2.48, 0.34, 16), adobeM);
    base.position.y = 0.17;
    base.receiveShadow = true;
    totem.add(base);

    const poolRim = new THREE.Mesh(new THREE.CylinderGeometry(1.58, 1.72, 0.24, 16), stoneM);
    poolRim.position.y = 0.44;
    poolRim.castShadow = true;
    poolRim.receiveShadow = true;
    totem.add(poolRim);

    const poolWallDark = new THREE.Mesh(
      new THREE.CylinderGeometry(1.42, 1.42, 0.26, 16),
      new THREE.MeshStandardMaterial({ color: 0x16292d, roughness: 0.85, metalness: 0.06 })
    );
    poolWallDark.position.y = 0.42;
    totem.add(poolWallDark);

    // Animated shimmering reflecting water surface nestled inside the stone pool curb
    const poolWater = new THREE.Mesh(new THREE.CircleGeometry(1.4, 24), fountainWaterMat);
    poolWater.rotation.x = -Math.PI / 2;
    poolWater.position.y = 0.54;
    totem.add(poolWater);

    // 5 Sculpted Floating Lotus Lily Pads resting naturally on the water surface
    const padMat = new THREE.MeshStandardMaterial({
      color: 0x1f5c3e,
      roughness: 0.56,
      metalness: 0.06,
    });
    for (let li = 0; li < 5; li++) {
      const la = (li / 5) * Math.PI * 2 + 0.4;
      const lr = 0.96 + (li % 2) * 0.16;
      const pad = new THREE.Mesh(new THREE.CircleGeometry(0.24, 12, 0.22, Math.PI * 1.86), padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.rotation.z = la;
      pad.position.set(Math.cos(la) * lr, 0.555, Math.sin(la) * lr);
      totem.add(pad);
    }

    // 2. Sculpted Turned Manila Limestone & Patinated-Bronze Pedestal Column rising from the pool
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0x5c4628,
      emissive: 0x1d1306,
      emissiveIntensity: 0.14,
      roughness: 0.36,
      metalness: 0.82,
    });
    const celadonJadeMat = new THREE.MeshStandardMaterial({
      color: 0x2c7d6e,
      emissive: 0x0a2923,
      emissiveIntensity: 0.18,
      roughness: 0.38,
      metalness: 0.26,
      side: THREE.DoubleSide,
    });
    const frostedCapizMat = new THREE.MeshStandardMaterial({
      color: 0xeaf8f2,
      emissive: 0x4fdac4,
      emissiveIntensity: 0.72,
      roughness: 0.28,
      metalness: 0.06,
    });

    const colProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.76, 0.0),
      new THREE.Vector2(0.72, 0.16),
      new THREE.Vector2(0.56, 0.34),
      new THREE.Vector2(0.46, 0.76),
      new THREE.Vector2(0.52, 1.12),
      new THREE.Vector2(0.74, 1.34),
      new THREE.Vector2(0.8, 1.44),
      new THREE.Vector2(0.0, 1.44),
    ];
    const plinth = new THREE.Mesh(new THREE.LatheGeometry(colProfile, 16), stoneM);
    plinth.position.y = 0.52;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    totem.add(plinth);

    const waistBand = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.036, 8, 22), bronzeMat);
    waistBand.rotation.x = Math.PI / 2;
    waistBand.position.y = 1.28;
    totem.add(waistBand);

    const capitalBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.74, 0.16, 16), bronzeMat);
    capitalBowl.position.y = 2.0;
    capitalBowl.castShadow = true;
    totem.add(capitalBowl);

    // 3. Sculpted 2-Tier Carved Celadon-Jade & Antique-Bronze Lotus Blossom Cradle (physically supports lantern!)
    const createLotusPetalGeo = (len: number, halfW: number, cup: number, curveZ: number): THREE.BufferGeometry => {
      const segL = 10;
      const segW = 6;
      const pos: number[] = [];
      const uvs: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= segL; i++) {
        const v = i / segL;
        const wEnv = Math.sin(Math.pow(v, 0.68) * Math.PI) * (1 - Math.pow(v, 4) * 0.18);
        const hw = Math.max(0.008, halfW * wEnv);
        const y = v * len;
        const sz = curveZ * Math.sin(v * Math.PI * 0.85);
        for (let j = 0; j <= segW; j++) {
          const u = j / segW;
          const s = u * 2 - 1;
          const c = cup * (1 - s * s) * Math.sin(v * Math.PI);
          pos.push(s * hw, y, sz - c);
          uvs.push(u, v);
        }
      }
      const st = segW + 1;
      for (let i = 0; i < segL; i++) {
        for (let j = 0; j < segW; j++) {
          const a = i * st + j;
          const b = (i + 1) * st + j;
          const c = (i + 1) * st + (j + 1);
          const d = i * st + (j + 1);
          idx.push(a, d, b);
          idx.push(b, d, c);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      return geo;
    };

    const outerLotusGeo = createLotusPetalGeo(0.92, 0.29, 0.085, 0.12);
    const innerLotusGeo = createLotusPetalGeo(0.74, 0.22, 0.07, -0.06);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const outerHolder = new THREE.Group();
      outerHolder.position.set(Math.sin(a) * 0.42, 2.02, Math.cos(a) * 0.42);
      outerHolder.rotation.y = a;
      const outerPetal = new THREE.Mesh(outerLotusGeo, celadonJadeMat);
      outerPetal.rotation.x = 0.82;
      outerPetal.castShadow = true;
      outerHolder.add(outerPetal);
      totem.add(outerHolder);

      const ia = a + Math.PI / 8;
      const innerHolder = new THREE.Group();
      innerHolder.position.set(Math.sin(ia) * 0.3, 2.06, Math.cos(ia) * 0.3);
      innerHolder.rotation.y = ia;
      const innerPetal = new THREE.Mesh(innerLotusGeo, goldM);
      innerPetal.rotation.x = 0.42;
      innerPetal.castShadow = true;
      innerHolder.add(innerPetal);
      totem.add(innerHolder);
    }

    // 4. Physically Mounted Wrought-Bronze & Frosted Capiz-Glass Diwata Lantern (y = 2.08 .. 3.86m)
    // Solid bronze pedestal stem & lower gallery cup anchoring the lantern directly into the lotus heart
    const lanternStem = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.3, 12), bronzeMat);
    lanternStem.position.y = 2.18;
    totem.add(lanternStem);

    const lanternBaseCup = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.22, 0.16, 16), goldM);
    lanternBaseCup.position.y = 2.38;
    lanternBaseCup.castShadow = true;
    totem.add(lanternBaseCup);

    // Sculpted frosted pearlescent Capiz-glass lantern shade (LatheGeometry, anchored cleanly at y = 2.42..3.34m)
    const globeProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.28, 0.0),
      new THREE.Vector2(0.38, 0.16),
      new THREE.Vector2(0.45, 0.42),
      new THREE.Vector2(0.42, 0.68),
      new THREE.Vector2(0.3, 0.86),
      new THREE.Vector2(0.22, 0.94),
    ];
    const lanternGlass = new THREE.Mesh(new THREE.LatheGeometry(globeProfile, 16), frostedCapizMat);
    lanternGlass.position.y = 2.42;
    totem.add(lanternGlass);

    // 6 Curved Wrought-Bronze Structural Cage Ribs + Riveted Equatorial Brass Band holding the glass
    const lanternCage = new THREE.Group();
    for (let ri = 0; ri < 6; ri++) {
      const ra = (ri / 6) * Math.PI * 2;
      const ribCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.sin(ra) * 0.32, 2.4, Math.cos(ra) * 0.32),
        new THREE.Vector3(Math.sin(ra) * 0.48, 2.84, Math.cos(ra) * 0.48),
        new THREE.Vector3(Math.sin(ra) * 0.44, 3.14, Math.cos(ra) * 0.44),
        new THREE.Vector3(Math.sin(ra) * 0.26, 3.36, Math.cos(ra) * 0.26),
      ]);
      const rib = new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 10, 0.024, 6, false), bronzeMat);
      rib.castShadow = true;
      lanternCage.add(rib);
    }
    const eqBand = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.022, 6, 24), goldM);
    eqBand.rotation.x = Math.PI / 2;
    eqBand.position.y = 2.86;
    lanternCage.add(eqBand);
    addDetail(totem, lanternCage);

    // Weatherproof Scalloped Bronze Pagoda-Lotus Lantern Roof Cap & Bud Finial (y = 3.34 .. 3.92m)
    const roofProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.62, 0.0),
      new THREE.Vector2(0.54, 0.06),
      new THREE.Vector2(0.36, 0.16),
      new THREE.Vector2(0.2, 0.32),
      new THREE.Vector2(0.08, 0.44),
      new THREE.Vector2(0.0, 0.48),
    ];
    const lanternRoof = new THREE.Mesh(new THREE.LatheGeometry(roofProfile, 12), bronzeMat);
    lanternRoof.position.y = 3.34;
    lanternRoof.castShadow = true;
    totem.add(lanternRoof);

    const roofTrim = new THREE.Mesh(new THREE.TorusGeometry(0.59, 0.024, 6, 24), goldM);
    roofTrim.rotation.x = Math.PI / 2;
    roofTrim.position.y = 3.35;
    totem.add(roofTrim);

    const roofFinial = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), goldM);
    roofFinial.scale.set(0.85, 1.35, 0.85);
    roofFinial.position.y = 3.88;
    totem.add(roofFinial);

    // Subtle realistic twilight lantern halo (soft candlelight shimmer, no neon sci-fi glare)
    const lanternHalo = glow(totem, 0, 2.88, 0, 2.9, gCyan, false);
    markDynamicSubtree(lanternHalo);
    diwataLanternAnim.push({ glassMat: frostedCapizMat, glow: lanternHalo, ph: 1.2 });

    addFloralCluster(tx, ty + 0.36, tz, 1.98, 14, 7.5);
    root.add(totem);
    collisionWorld?.addCylinder(tx, tz, 2.42, ty, ty + 3.9, true);
  }

  /* =====================================================================
     4. EAST LAWNS: TWIN SHADED BAHAY KUBO REST GAZEBOS
     ===================================================================== */
  const buildRestGazebo = (x: number, z: number, yaw: number, ph: number) => {
    const gz = new THREE.Group();
    const gy = groundY(x, z);
    gz.position.set(x, gy, z);
    gz.rotation.y = yaw;

    if (villageAssets?.gazeboBahayKubo) {
      gz.add(cloneStaticVillageAsset(villageAssets.gazeboBahayKubo));
    } else {
      // Raised 2-tier octagonal adobe & stone floor platform
      const stepBase = new THREE.Mesh(new THREE.CylinderGeometry(3.48, 3.68, 0.22, 8), adobeM);
      stepBase.position.y = 0.11;
      stepBase.receiveShadow = true;
      gz.add(stepBase);

      const floor = new THREE.Mesh(new THREE.CylinderGeometry(3.12, 3.24, 0.22, 8), stoneM);
      floor.position.y = 0.32;
      floor.receiveShadow = true;
      gz.add(floor);

      // 8 Carved Timber Columns with Stone Plinths & Ventanilla Balustrades (open on front +Z & back -Z)
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const cx = Math.cos(a) * 2.74;
        const cz = Math.sin(a) * 2.74;

        const cFoot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.32), stoneM);
        cFoot.position.set(cx, 0.62, cz);
        gz.add(cFoot);

        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.72, 7), darkTimberM);
        post.position.set(cx, 2.15, cz);
        gz.add(post);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.28), goldM);
        cap.position.set(cx, 3.48, cz);
        gz.add(cap);

        const nextA = ((i + 1) / 8) * Math.PI * 2 + Math.PI / 8;
        const midA = (a + nextA) * 0.5;
        const isOpen = Math.abs(Math.sin(midA)) > 0.78;
        if (!isOpen) {
          const mx = Math.cos(midA) * 2.62;
          const mz = Math.sin(midA) * 2.62;
          const ry = -midA + Math.PI / 2;

          // Bahay-na-bato balustrade railing & built-in interior wooden rest bench
          const topBar = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.1, 0.12), narraM);
          topBar.position.set(mx, 1.24, mz);
          topBar.rotation.y = ry;
          gz.add(topBar);

          const panel = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.56, 0.08), stuccoCreamM);
          panel.position.set(mx, 0.78, mz);
          panel.rotation.y = ry;
          gz.add(panel);

          const benchGrp = new THREE.Group();
          benchGrp.position.set(Math.cos(midA) * 2.34, 0, Math.sin(midA) * 2.34);
          benchGrp.rotation.y = ry;
          const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.1, 0.46), narraM);
          benchSeat.position.y = 0.86;
          benchGrp.add(benchSeat);
          for (const blx of [-0.66, 0.66]) {
            const benchLeg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 0.36), darkTimberM);
            benchLeg.position.set(blx, 0.62, 0);
            benchGrp.add(benchLeg);
          }
          gz.add(benchGrp);
        }
      }

      // Ring Eaves Beam + Single-Tier Filipino Heritage Octagonal Tiled Roof
      const beamRing = new THREE.Mesh(new THREE.TorusGeometry(2.74, 0.13, 6, 8), darkTimberM);
      beamRing.rotation.x = Math.PI / 2;
      beamRing.rotation.z = Math.PI / 8;
      beamRing.position.y = 3.55;
      gz.add(beamRing);

      const goldRing = new THREE.Mesh(new THREE.TorusGeometry(2.82, 0.055, 6, 8), goldM);
      goldRing.rotation.x = Math.PI / 2;
      goldRing.rotation.z = Math.PI / 8;
      goldRing.position.y = 3.68;
      gz.add(goldRing);

      const gazeboRoof = new THREE.Mesh(new THREE.ConeGeometry(3.98, 1.88, 8), roofM);
      gazeboRoof.rotation.y = Math.PI / 8;
      gazeboRoof.position.y = 3.6 + 0.94;
      gazeboRoof.castShadow = true;
      gz.add(gazeboRoof);

      addRoofFinial(gz, 0, 5.46, 0, 0.92);
    }
    addHangingCapizLantern(gz, 0, 3.62, 0, 1.15, ph);

    // Warm golden pavilion floor glow pool + interior lantern aura (gentle candlelight shimmer)
    const gzPoolMat = new THREE.MeshBasicMaterial({
      color: 0xffcb6d,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const gzPool = new THREE.Mesh(new THREE.CircleGeometry(2.85, 16), gzPoolMat);
    gzPool.rotation.x = -Math.PI / 2;
    gzPool.position.y = 0.46;
    markDynamicSubtree(gzPool);
    gz.add(gzPool);
    floorPoolShimmers.push({ mat: gzPoolMat, baseOp: 0.24, ph });
    glow(gz, 0, 2.75, 0, 5.4, gGold, false);

    // Surrounding floral pockets & hedges hugging non-entry sides
    for (let fi = 0; fi < 4; fi++) {
      const fa = yaw + (fi * Math.PI) / 2 + Math.PI / 4;
      const fx = x + Math.cos(fa) * 3.85;
      const fz = z + Math.sin(fa) * 3.85;
      hedgeCollectors.push({ x: fx, y: groundY(fx, fz) + 0.35, z: fz, sx: 1.15, sy: 0.62, sz: 0.95, ry: fa });
      addFloralCluster(fx, groundY(fx, fz) + 0.62, fz, 0.72, 5, ph + fi);
    }

    root.add(gz);
    // Solid gazebo perimeter pillars & built-in rest benches
    collisionWorld?.addCylinder(x, z, 3.25, gy, gy + 4.8, true);
  };

  buildRestGazebo(19.6, -2.2, -Math.PI * 0.35, 0.8); // Diwata Breeze Gazebo
  buildRestGazebo(25.2, 23.6, -Math.PI * 0.65, 2.6); // Carousel Garden Gazebo

  /* =====================================================================
     5. HERITAGE DIRECTIONAL WAYFINDING SIGNPOSTS & FIESTA BANDERITAS
     ===================================================================== */
  const buildWayfinder = (
    x: number,
    z: number,
    blades: { label: string; target: [number, number] }[]
  ) => {
    const wf = new THREE.Group();
    const gy = groundY(x, z);
    wf.position.set(x, gy, z);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 0.42, 6), adobeM);
    base.position.y = 0.21;
    wf.add(base);

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 3.15, 7), darkTimberM);
    post.position.y = 1.85;
    wf.add(post);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.12, 7), goldM);
    collar.position.y = 3.36;
    wf.add(collar);

    addRoofFinial(wf, 0, 3.42, 0, 0.62);

    blades.forEach((b, idx) => {
      const { angle, right } = computeWayfinderBlade(x, z, b.target[0], b.target[1]);
      const bg = new THREE.Group();
      bg.position.y = 2.95 - idx * 0.44;
      bg.rotation.y = angle;

      // Board inner edge sockets cleanly into the r=0.095 post (0.84 - 0.76 = 0.08m),
      // while the 1.46m text plane starts at 0.86 - 0.73 = 0.13m (100% outside the timber post!)
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.34, 0.08), darkTimberM);
      board.position.x = right ? 0.84 : -0.84;
      bg.add(board);

      // Front face (+Z) arrow matches `right`; back face (-Z, rotated PI) matches `!right`
      // so both sides point along the exact physical blade tip toward the real landmark.
      const frontTex = createWayfinderBladeTex(b.label, right);
      const backTex = createWayfinderBladeTex(b.label, !right);
      for (const fz of [0.046, -0.046]) {
        const faceTex = fz > 0 ? frontTex : backTex;
        const faceMat = new THREE.MeshStandardMaterial({
          map: faceTex,
          emissiveMap: faceTex,
          emissive: 0xffffff,
          emissiveIntensity: 0.52,
          roughness: 0.48,
        });
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 0.3), faceMat);
        pl.position.set(right ? 0.86 : -0.86, 0, fz);
        if (fz < 0) pl.rotation.y = Math.PI;
        bg.add(pl);
      }
      wf.add(bg);
    });

    // Small glowing lantern crown accent & base blooms
    glow(wf, 0, 3.65, 0, 1.5, gGold, true);
    addFloralCluster(x, gy + 0.14, z, 0.68, 4, x + z);
    root.add(wf);
    collisionWorld?.addCylinder(x, z, 0.44, gy, gy + 3.4, true);
  };

  for (const spec of WAYFINDER_POST_SPECS) {
    buildWayfinder(spec.x, spec.z, spec.blades);
  }

  const _d = new THREE.Object3D();
  const tmpCol = new THREE.Color();

  /* =====================================================================
     6. PARK-WIDE TROPICAL PALMS, MANICURED HEDGES, FLOWERS & FIREFLIES
     ===================================================================== */
  // Helper verifying palm coordinates respect all expanded paths, rides, queues, buildings & sightlines
  const isPalmClear = (x: number, z: number): boolean => {
    if (
      Math.hypot(x, z) < 17.5 ||
      (Math.abs(x) < 6.2 && z > 13 && z < 56) ||
      (Math.abs(x) < 7.2 && z < -11 && z > -29) ||
      Math.hypot(x + 36, z - 18) < 13.8 ||
      (x > -62 && x < -26 && z > -24 && z < 13) ||
      (x > 32 && x < 65 && z > -36 && z < 4) ||
      Math.hypot(x - 41, z - 18) < 11.5 ||
      Math.hypot(x - 23, z + 38.5) < 9.5 ||
      Math.hypot(x + 28, z - 33) < 7.4 ||
      Math.hypot(x - 28, z - 33) < 7.4 ||
      Math.hypot(x + 23.2, z - 35.6) < 6.2 ||
      Math.hypot(x - 23.2, z - 35.6) < 6.2 ||
      Math.hypot(x - 17.2, z - 3.4) < 4.5 ||
      Math.hypot(x + 18.2, z - 2.2) < 4.5 ||
      Math.hypot(x - 51.6, z - 24.5) < 5.0
    ) {
      return false;
    }
    for (let i = 0; i < INFILL_EXCLUSIONS.length; i++) {
      const [ex, ez, er] = INFILL_EXCLUSIONS[i];
      if (Math.hypot(x - ex, z - ez) < er - 0.35) return false;
    }
    for (let s = 0; s < spokes.length; s++) {
      const [x1, z1, x2, z2, w] = spokes[s];
      if (distToSegment(x, z, x1, z1, x2, z2) < w * 0.5 + 2.4) return false;
    }
    return true;
  };

  // Lightly curated accent palms (trimmed interior trees for wide-open, sunlit ride plazas!)
  const palmCandidates: [number, number, number, number][] = [
    // South Welcome Arch Flanking Palms
    [-12.6, 43.8, 1.1, 1.8],
    [12.6, 43.8, 1.12, 4.6],
    // Lakeside Shoreline Framing Palms (around Twilight Lake south rim)
    [-25.8, 28.2, 1.05, 0.9],
    [-35.5, 29.2, 1.14, 3.1],
    [-46.2, 26.2, 1.1, 5.2],
    [-51.8, 18.6, 1.04, 1.1],
    // Subtle outer lawn accent palms clear of all expanded ride vistas
    [-15.2, 32.8, 0.96, 1.4],
    [15.2, 32.8, 0.96, 4.1],
    [33.5, 31.0, 1.04, 5.1],
    [54.0, 10.5, 1.06, 2.3],
  ];

  const validPalms = palmCandidates.filter(([x, z]) => isPalmClear(x, z));

  // Build Realistic Ringed Curved Tropical Coconut Palm Trunk + Feathered Arching Fronds
  const infillBarkTex = getTreeBarkTextures(4);
  const infillFoliageTex = getTreeFoliageTextures(4);
  const { trunkGeo: palmTrunkGeo, crownGeo: palmCrownGeo } = createRealisticPalmGeometries(5.6, 0.82);

  const palmTrunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: infillBarkTex.palmMap,
    bumpMap: infillBarkTex.palmBump,
    bumpScale: 0.16,
    roughness: 0.9,
  });
  applyTreeWindShader(palmTrunkMat, windUniforms, {
    baseY: 0,
    heightSpan: 5.6,
    swayAmp: 0.34,
    flutterAmp: 0.018,
    tag: 'infill-palm-trunk',
  });
  const palmCrownMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: infillFoliageTex.palmFrondMap,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.72,
  });
  applyTreeWindShader(palmCrownMat, windUniforms, {
    baseY: 0,
    heightSpan: 5.6,
    swayAmp: 0.38,
    flutterAmp: 0.15,
    tag: 'infill-palm-crown',
  });

  const palmTrunkI = new THREE.InstancedMesh(
    palmTrunkGeo,
    palmTrunkMat,
    Math.max(1, validPalms.length)
  );
  const palmCrownI = new THREE.InstancedMesh(
    palmCrownGeo,
    palmCrownMat,
    Math.max(1, validPalms.length)
  );
  palmTrunkI.castShadow = true;
  palmTrunkI.receiveShadow = true;
  palmCrownI.castShadow = true;
  palmCrownI.receiveShadow = true;

  validPalms.forEach(([px, pz, ps, rot], idx) => {
    _d.position.set(px, groundY(px, pz) - 0.05, pz);
    _d.rotation.set(0, rot, 0);
    _d.scale.setScalar(ps);
    _d.updateMatrix();
    palmTrunkI.setMatrixAt(idx, _d.matrix);
    palmCrownI.setMatrixAt(idx, _d.matrix);
    const shade = 0.84 + (idx % 4) * 0.075;
    tmpCol.setRGB(0.2 * shade, 0.54 * shade, 0.23 * shade);
    palmCrownI.setColorAt(idx, tmpCol);
    collisionWorld?.addCylinder(px, pz, 0.34, groundY(px, pz), groundY(px, pz) + 5.0 * ps, true);
  });
  palmTrunkI.instanceMatrix.needsUpdate = true;
  palmTrunkI.computeBoundingSphere();
  palmCrownI.instanceMatrix.needsUpdate = true;
  if (palmCrownI.instanceColor) palmCrownI.instanceColor.needsUpdate = true;
  palmCrownI.computeBoundingSphere();
  root.add(palmTrunkI, palmCrownI);

  // Additional Decorative Plaza Rim Hedges & Tropical Flowerbeds framing open edges (strictly clear of curbs & lamps)
  const plazaAccentSpots: [number, number, number][] = [
    [-15.6, 4.8, 0.5],
    [-15.2, -7.2, 1.2],
    [20.2, 4.4, 2.0],
    [16.2, 11.4, 2.8],
    [-7.2, 15.6, 3.6],
    [7.2, 15.6, 4.4],
    [-11.2, -17.6, 5.1],
    [6.8, -15.4, 5.9],
    [-19.2, 19.6, 1.5],
    [-19.2, 12.6, 2.3],
    [21.4, 22.0, 3.2],
    [18.8, 17.5, 4.0],
    [-9.8, 19.8, 4.8],
    [12.4, -10.8, 5.4],
  ];
  plazaAccentSpots.forEach(([hx, hz, seed]) => {
    const hy = groundY(hx, hz);
    hedgeCollectors.push({ x: hx, y: hy + 0.34, z: hz, sx: 1.35, sy: 0.62, sz: 0.95, ry: seed });
    addFloralCluster(hx, hy + 0.56, hz, 0.85, 6, seed);
  });

  // Instanced Organic Multi-Lobe Tropical Foliage Shrubs (sculpted clusters + leaf PBR texture & wind rustle)
  const shrubLobes: THREE.BufferGeometry[] = [];
  const lobeSpecs: [number, number, number, number, number, number][] = [
    [0.0, 0.06, 0.0, 0.64, 0.56, 0.62],
    [-0.38, -0.04, 0.14, 0.44, 0.42, 0.46],
    [0.36, -0.02, -0.12, 0.46, 0.44, 0.44],
    [0.12, 0.24, 0.22, 0.42, 0.38, 0.4],
    [-0.18, 0.18, -0.24, 0.4, 0.36, 0.42],
  ];
  for (let li = 0; li < lobeSpecs.length; li++) {
    const [lx, ly, lz, sx, sy, sz] = lobeSpecs[li];
    const g = new THREE.SphereGeometry(1, 10, 8);
    const pAttr = g.attributes.position;
    for (let vi = 0; vi < pAttr.count; vi++) {
      const vx = pAttr.getX(vi);
      const vy = pAttr.getY(vi);
      const vz = pAttr.getZ(vi);
      const n =
        1 +
        0.14 * Math.sin(vx * 5.2 + li * 1.7) * Math.cos(vy * 4.8 - li) +
        0.09 * Math.sin(vz * 6.4 + vy * 5.1);
      pAttr.setXYZ(vi, vx * sx * n + lx, vy * sy * n + ly, vz * sz * n + lz);
    }
    g.computeVertexNormals();
    shrubLobes.push(g);
  }
  const hedgeGeo = mergeGeometries(shrubLobes, false) || new THREE.SphereGeometry(0.66, 10, 8);
  shrubLobes.forEach((g) => g.dispose());

  const shrubLeafTex = getTreeFoliageTextures(4);
  const hedgeMat = new THREE.MeshStandardMaterial({
    map: shrubLeafTex.leafVolumeMap,
    bumpMap: shrubLeafTex.leafVolumeBump,
    bumpScale: 0.06,
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.02,
  });
  applyTreeWindShader(hedgeMat, windUniforms, {
    baseY: -0.5,
    heightSpan: 1.25,
    swayAmp: 0.09,
    flutterAmp: 0.042,
    tag: 'infill-hedge',
  });
  const hedgeMesh = new THREE.InstancedMesh(
    hedgeGeo,
    hedgeMat,
    Math.max(1, hedgeCollectors.length)
  );
  hedgeMesh.castShadow = false;
  hedgeMesh.receiveShadow = true;
  hedgeCollectors.forEach((h, idx) => {
    _d.position.set(h.x, h.y, h.z);
    _d.rotation.set(0, h.ry, 0);
    _d.scale.set(h.sx, h.sy, h.sz);
    _d.updateMatrix();
    hedgeMesh.setMatrixAt(idx, _d.matrix);
    const v = 0.86 + (idx % 5) * 0.06;
    tmpCol.setRGB(0.28 * v, 0.64 * v, 0.34 * v);
    hedgeMesh.setColorAt(idx, tmpCol);
  });
  hedgeMesh.instanceMatrix.needsUpdate = true;
  if (hedgeMesh.instanceColor) hedgeMesh.instanceColor.needsUpdate = true;
  hedgeMesh.computeBoundingSphere();
  root.add(hedgeMesh);

  // Instanced Tropical Flower Clusters with matching wind sway (moves cohesively with planter shrubs!)
  const flowerGeo = new THREE.DodecahedronGeometry(0.55, 0);
  const flowerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x3a1820,
    emissiveIntensity: 0.24,
    roughness: 0.68,
    flatShading: true,
  });
  applyTreeWindShader(flowerMat, windUniforms, {
    baseY: -0.45,
    heightSpan: 1.2,
    swayAmp: 0.095,
    flutterAmp: 0.048,
    tag: 'infill-flowers',
  });
  const flowerMesh = new THREE.InstancedMesh(
    flowerGeo,
    flowerMat,
    Math.max(1, flowerCollectors.length)
  );
  flowerCollectors.forEach((fl, idx) => {
    _d.position.set(fl.x, fl.y, fl.z);
    _d.rotation.set(idx * 0.4, idx * 0.9, 0);
    _d.scale.setScalar(fl.s);
    _d.updateMatrix();
    flowerMesh.setMatrixAt(idx, _d.matrix);
    tmpCol.setHex(fl.col);
    flowerMesh.setColorAt(idx, tmpCol);
  });
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  flowerMesh.computeBoundingSphere();
  root.add(flowerMesh);

  /* =====================================================================
     7. ANIMATED GLOWING FIREFLY SWARMS (LAKESIDE, FOUNTAINS, GAZEBOS & GARDENS)
     ===================================================================== */
  const fireflyZones: [number, number, number, number][] = [
    [-28.5, 16.5, 9.0, 26], // Twilight Lake & Boardwalk
    [-39.0, 19.5, 8.5, 22], // Outer Twilight Lake Reeds
    [-10.0, 27.0, 5.2, 14], // West Entrance Fountain Court
    [10.0, 27.0, 5.2, 14], // East Entrance Fountain Court
    [19.6, -2.2, 4.8, 12], // Diwata Breeze Gazebo
    [26.0, 26.2, 5.0, 12], // Carousel Garden Gazebo
    [PARK_MONUMENT_SPECS[0].x, PARK_MONUMENT_SPECS[0].z, 4.2, 10], // San Pedro Sampaguita Blossom Monument
    [PARK_MONUMENT_SPECS[1].x, PARK_MONUMENT_SPECS[1].z, 4.2, 10], // Diwata Lotus Water-Basin & Capiz Lantern Monument
  ];

  const fireflies: {
    bx: number;
    by: number;
    bz: number;
    rx: number;
    rz: number;
    sp: number;
    ph: number;
  }[] = [];

  fireflyZones.forEach(([zx, zz, zr, cnt], zi) => {
    for (let i = 0; i < cnt; i++) {
      const a = (i / cnt) * Math.PI * 2 + zi * 1.1;
      const dist = zr * (0.25 + ((i * 29 + zi * 13) % 10) * 0.075);
      const bx = zx + Math.cos(a) * dist;
      const bz = zz + Math.sin(a) * dist;
      const by = Math.max(0.15, groundY(bx, bz)) + 0.75 + ((i * 17) % 10) * 0.24;
      fireflies.push({
        bx,
        by,
        bz,
        rx: 0.45 + (i % 4) * 0.22,
        rz: 0.45 + ((i + 2) % 4) * 0.22,
        sp: 0.55 + (i % 5) * 0.16,
        ph: zi * 2.1 + i * 0.93,
      });
    }
  });

  const ffGeo = new THREE.SphereGeometry(0.085, 5, 4);
  const ffMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fireflyMesh = new THREE.InstancedMesh(ffGeo, ffMat, fireflies.length);
  fireflyMesh.frustumCulled = false;
  markDynamicSubtree(fireflyMesh);
  root.add(fireflyMesh);

  // Instanced Ballistic Fountain Water Droplets & Splash Mist (zero per-frame allocations)
  const dropGeo = new THREE.SphereGeometry(1, 5, 4);
  const dropMat = new THREE.MeshBasicMaterial({
    color: 0xe4fdff,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fountainDropMesh = new THREE.InstancedMesh(
    dropGeo,
    dropMat,
    Math.max(1, fountainDroplets.length)
  );
  fountainDropMesh.frustumCulled = false;
  markDynamicSubtree(fountainDropMesh);
  root.add(fountainDropMesh);

  // Instanced Fiesta Food Cart Aromatic Steam / Grill Smoke / Cold Sorbetes Vapor
  const steamGeo = new THREE.SphereGeometry(1, 6, 5);
  const steamMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const cartSteamMesh = new THREE.InstancedMesh(
    steamGeo,
    steamMat,
    Math.max(1, cartSteams.length)
  );
  // Pre-seed constant per-instance steam colors once (avoids redundant per-frame GPU color uploads)
  for (let i = 0; i < cartSteams.length; i++) {
    tmpCol.setHex(cartSteams[i].colHex);
    cartSteamMesh.setColorAt(i, tmpCol);
  }
  if (cartSteamMesh.instanceColor) cartSteamMesh.instanceColor.needsUpdate = true;
  cartSteamMesh.frustumCulled = false;
  markDynamicSubtree(cartSteamMesh);
  root.add(cartSteamMesh);

  // Instanced Spiraling Golden/Cyan Mythical Monument Motes
  const moteGeo = new THREE.OctahedronGeometry(0.075, 0);
  const moteMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.86,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const monumentMoteMesh = new THREE.InstancedMesh(
    moteGeo,
    moteMat,
    Math.max(1, monumentMotes.length)
  );
  // Pre-seed constant per-instance mote colors once (avoids redundant per-frame GPU color uploads)
  for (let i = 0; i < monumentMotes.length; i++) {
    tmpCol.setHex(monumentMotes[i].colHex);
    monumentMoteMesh.setColorAt(i, tmpCol);
  }
  if (monumentMoteMesh.instanceColor) monumentMoteMesh.instanceColor.needsUpdate = true;
  monumentMoteMesh.frustumCulled = false;
  markDynamicSubtree(monumentMoteMesh);
  root.add(monumentMoteMesh);

  // Also add soft floating emerald-gold ambient wisps over Twilight Lake reeds (optional in Eco)
  glow(root, -24.5, 1.8, 14.5, 3.8, gEmer, true);
  glow(root, -31.8, 1.6, 21.8, 4.2, gEmer, true);
  glow(root, -38.5, 1.8, 12.2, 4.0, gEmer, true);

  let isEcoMode = false;

  const setEco = (eco: boolean) => {
    isEcoMode = eco;
    fireflyMesh.visible = !eco;
    cartSteamMesh.visible = !eco;
    monumentMoteMesh.visible = !eco;
    // Halve droplet & flower cluster density cleanly in Eco Mode while keeping fountains lively
    fountainDropMesh.count = eco ? Math.ceil(fountainDroplets.length * 0.45) : fountainDroplets.length;
    flowerMesh.count = eco ? Math.ceil(flowerCollectors.length * 0.5) : flowerCollectors.length;
  };

  const _hlOff = new THREE.Vector3();
  const _hlWq = new THREE.Quaternion();
  const _wDir = new THREE.Vector2(1, 0);
  const _upAxis = new THREE.Vector3(0, 1, 0);
  const _velVec = new THREE.Vector3();
  let ambientTick = 0;

  const update = (t: number, _dt: number, eco: boolean) => {
    ambientTick++;
    const wStr = windUniforms.uWindStrength.value;
    const wTime = windUniforms.uWindTime.value;
    if (windUniforms.uWindDir?.value) {
      _wDir.copy(windUniforms.uWindDir.value);
    }

    // 1. Twin Entrance Fountains: 14s choreographed musical water dance, breathing 16-stream arcs, mist & velocity-aligned streaks
    for (let i = 0; i < fountainJets.length; i++) {
      const fj = fountainJets[i];
      // Multi-phase musical choreography (~14s cycle: calm shimmer -> rim fan -> 8-arc crown -> dramatic high spire surge!)
      const dance = t * 0.45 + fj.ph;
      const slowWave = 0.5 + 0.5 * Math.sin(dance);
      const peakPulse = Math.pow(0.5 + 0.5 * Math.sin(dance * 2.0 - 0.65), 2.2);
      const microRipple = 0.055 * Math.sin(t * 11.5 + fj.ph * 2.3);

      // Central geyser column dramatically surges from gentle bubbling (0.72x) up to a tall glistening spire (1.88x)!
      const coreScaleY = 0.72 + slowWave * 0.52 + peakPulse * 0.64 + microRipple;
      const sheathScaleY = 0.68 + slowWave * 0.44 + peakPulse * 0.56 - microRipple * 0.6;
      fj.core.scale.set(0.88 + peakPulse * 0.26, coreScaleY, 0.88 + peakPulse * 0.26);
      fj.core.position.y = fj.baseY + (coreScaleY - 1.0) * 0.48;
      fj.core.rotation.y = t * 2.1 + fj.ph;

      fj.sheath.scale.set(0.84 + slowWave * 0.22 + peakPulse * 0.24, sheathScaleY, 0.84 + slowWave * 0.22 + peakPulse * 0.24);
      fj.sheath.position.y = fj.baseY - 0.06 + (sheathScaleY - 1.0) * 0.42;
      fj.sheath.rotation.y = -t * 1.45 + fj.ph;

      // 8 Upper Parabolic Streams & 8 Lower Mid-Bowl Streams physically swell, breathe & softly counter-swirl!
      const upperFan = 0.5 + 0.5 * Math.sin(dance * 1.5 + 0.55);
      const lowerFan = 0.5 + 0.5 * Math.sin(dance * 1.5 + 2.1);
      const uScaleY = 0.78 + upperFan * 0.34 + peakPulse * 0.14;
      const uScaleXZ = 0.88 + upperFan * 0.16;
      fj.upperArcs.scale.set(uScaleXZ, uScaleY, uScaleXZ);
      fj.upperArcs.rotation.y = Math.sin(dance * 0.75) * 0.16;

      const lScaleY = 0.82 + lowerFan * 0.26;
      const lScaleXZ = 0.90 + lowerFan * 0.13;
      fj.lowerArcs.scale.set(lScaleXZ, lScaleY, lScaleXZ);
      fj.lowerArcs.rotation.y = -Math.sin(dance * 0.75) * 0.12;

      // 360° Mid-Bowl Overflow Curtain shimmers & gently breathes radially
      const cPulse = 1.0 + 0.045 * Math.sin(t * 3.4 + fj.ph);
      fj.overflowCurtain.scale.set(cPulse, 1.0, cPulse);
      fj.overflowCurtain.rotation.y = t * 0.38 + fj.ph;

      // Soft sunlit mist plumes drifting & pulsing around the overflow splash ring
      for (let mi = 0; mi < fj.mistSprites.length; mi++) {
        const ms = fj.mistSprites[mi];
        const ma = (mi / fj.mistSprites.length) * Math.PI * 2 + t * 0.24 + fj.ph;
        const mr = 1.24 + 0.22 * Math.sin(t * 1.3 + mi * 1.7);
        const mScale = 1.45 + slowWave * 0.65 + 0.35 * Math.sin(t * 2.4 + mi * 1.4);
        ms.position.set(Math.cos(ma) * mr, 1.02 + 0.22 * Math.sin(t * 1.7 + mi), Math.sin(ma) * mr);
        ms.scale.set(mScale, mScale * 0.72, 1);
      }

      const cg = 2.6 + slowWave * 1.2 + peakPulse * 1.35;
      fj.crownGlow.scale.set(cg, cg, 1);
      fj.crownGlow.position.y = 3.32 + (coreScaleY - 1.0) * 0.52;
      const bg = 4.35 + slowWave * 0.85 + 0.45 * Math.sin(t * 3.2 + fj.ph);
      fj.basinGlow.scale.set(bg, bg, 1);
    }

    for (let i = 0; i < fountainRings.length; i++) {
      const fr = fountainRings[i];
      const c = (t * fr.speed + fr.ph) % 1;
      const easeOut = 1 - (1 - c) * (1 - c);
      const sc = fr.minScale + easeOut * (fr.maxScale - fr.minScale);
      fr.mesh.scale.set(sc, sc, 1);
      const fadeIn = Math.min(1, c * 5.0);
      (fr.mesh.material as THREE.MeshBasicMaterial).opacity = fadeIn * (1 - c) * fr.baseOpacity;
    }

    // Choreographed velocity-aligned parabolic water streaks & basin impact splashes (30Hz staggered GPU uploads)
    if (ambientTick <= 2 || (ambientTick & 1) === 1) {
      const activeDrops = fountainDropMesh.count;
      const gravity = 8.8;
      const windPushX = _wDir.x * wStr * 0.24;
      const windPushZ = _wDir.y * wStr * 0.24;
      for (let i = 0; i < activeDrops; i++) {
        const fd = fountainDroplets[i];
        const u = ((t / fd.life) + fd.ph) % 1;
        const age = u * fd.life;
        // Modulate crown launch velocity smoothly with the fountain's live musical choreography!
        const surge = fd.isSplash ? 1.0 : 0.74 + 0.42 * (0.5 + 0.5 * Math.sin(t * 0.45 + fd.choreoPh)) + 0.24 * Math.pow(0.5 + 0.5 * Math.sin((t * 0.45 + fd.choreoPh) * 2.0 - 0.65), 2.2);
        const vx0 = fd.vx * (fd.isSplash ? 1.0 : 0.86 + 0.22 * surge);
        const vy0 = fd.vy * surge;
        const vz0 = fd.vz * (fd.isSplash ? 1.0 : 0.86 + 0.22 * surge);

        const dx = fd.ox + (vx0 + windPushX * age) * age;
        const dy = fd.oy + vy0 * age - 0.5 * gravity * age * age;
        const dz = fd.oz + (vz0 + windPushZ * age) * age;
        // Hide cleanly below basin surface (y = 0.74)
        const fade = Math.sin(u * Math.PI);
        const sc = dy > 0.74 ? fd.size * (0.42 + 0.78 * fade) : 0.0001;

        // Orient droplet along true instantaneous 3D velocity tangent for crisp arcing liquid streaks!
        const vxNow = vx0 + 2.0 * windPushX * age;
        const vyNow = vy0 - gravity * age;
        const vzNow = vz0 + 2.0 * windPushZ * age;
        const spd = Math.hypot(vxNow, vyNow, vzNow);
        if (spd > 1e-3 && sc > 0.001) {
          _velVec.set(vxNow / spd, vyNow / spd, vzNow / spd);
          _d.quaternion.setFromUnitVectors(_upAxis, _velVec);
        } else {
          _d.quaternion.identity();
        }
        const streakStretch = 1.25 + Math.min(2.6, spd * 0.42);
        _d.position.set(dx, Math.max(0.74, dy), dz);
        _d.scale.set(sc * 0.78, sc * streakStretch, sc * 0.78);
        _d.updateMatrix();
        fountainDropMesh.setMatrixAt(i, _d.matrix);
      }
      fountainDropMesh.instanceMatrix.needsUpdate = true;

      // 2. Mythical Sculptures: San Pedro Sampaguita Blossom & Diwata Lotus Capiz Lantern warm shimmer
      for (let i = 0; i < sampaguitaMonumentAnim.length; i++) {
        const sm = sampaguitaMonumentAnim[i];
        const breath = Math.sin(t * 1.15 + sm.ph) * 0.045;
        for (let p = 0; p < sm.innerPetals.length; p++) {
          const pt = sm.innerPetals[p];
          pt.pivot.rotation.x = pt.baseTilt + breath + Math.sin(t * 1.7 + pt.ph) * 0.018;
        }
        const gs = 3.25 + 0.32 * Math.sin(t * 1.9 + sm.ph);
        sm.glow.scale.set(gs, gs, 1);
      }

      for (let i = 0; i < diwataLanternAnim.length; i++) {
        const dl = diwataLanternAnim[i];
        const shimmer = 0.5 + 0.5 * Math.sin(t * 2.1 + dl.ph) * 0.65 + 0.35 * Math.sin(t * 4.7 + dl.ph * 2.1);
        dl.glassMat.emissiveIntensity = 0.64 + shimmer * 0.18;
        const gs = 2.75 + shimmer * 0.32;
        dl.glow.scale.set(gs, gs, 1);
      }

      // 3. Natural 2-axis lake swell bobbing, gentle drift & water shimmer on Twilight Lake lilies
      for (let i = 0; i < lilyNodes.length; i++) {
        const ln = lilyNodes[i];
        const swellA = Math.sin(t * 1.45 + ln.ph);
        const swellB = Math.cos(t * 1.05 + ln.ph * 1.3);
        ln.obj.position.set(
          ln.baseX + swellB * 0.045,
          ln.baseY + swellA * 0.036,
          ln.baseZ + swellA * 0.035
        );
        ln.obj.rotation.set(swellB * 0.045, ln.baseYaw + Math.sin(t * 0.42 + ln.ph) * 0.09, swellA * 0.048);
        if (ln.ring) {
          const rc = (t * 0.34 + ln.ph * 0.21) % 1;
          const rsc = 0.96 + rc * 0.52;
          ln.ring.scale.set(rsc, rsc, 1);
          (ln.ring.material as THREE.MeshBasicMaterial).opacity = (1 - rc) * 0.24;
        }
      }

      // 4. Warm lantern candlelight shimmer on Gazebo & Pier floor pools
      for (let i = 0; i < floorPoolShimmers.length; i++) {
        const fp = floorPoolShimmers[i];
        fp.mat.opacity = fp.baseOp + Math.sin(t * 3.1 + fp.ph) * 0.035 + Math.sin(t * 6.7 + fp.ph * 2.0) * 0.018;
      }
    }

    if (eco || isEcoMode) return;
    // Pace secondary ambient motes/steam/fireflies/lantern-halo sync at 30Hz (full rate on frame 1) to cut per-frame CPU uploads in half
    if (ambientTick > 2 && (ambientTick & 1) === 1) return;

    // 5. Sync gazebo/pier/cart Capiz lantern halo sprites to GPU vertex-shader pendulum sway
    for (let i = 0; i < hangingLanterns.length; i++) {
      const hl = hangingLanterns[i];
      if (!hl.init) {
        hl.grp.updateWorldMatrix(true, false);
        hl.grp.getWorldPosition(hl.wp);
        hl.grp.getWorldQuaternion(_hlWq);
        hl.invQuat.copy(_hlWq).invert();
        hl.init = true;
      }
      sampleLanternOffset(hl.wp.x, hl.wp.z, 0.58 * hl.scale, _hlOff, 0.9);
      _hlOff.applyQuaternion(hl.invQuat).divideScalar(hl.scale);
      hl.halo.position.set(_hlOff.x, -0.58 + _hlOff.y, _hlOff.z);
    }

    // 6. Fiesta Carts: curling wind-drifted steam/grill smoke & ember flicker
    for (let i = 0; i < animatedEmberGlows.length; i++) {
      const eg = animatedEmberGlows[i];
      const flk = eg.baseScale * (0.86 + 0.16 * Math.sin(t * 7.8 + eg.ph) + 0.1 * Math.sin(t * 15.3 + eg.ph));
      eg.sp.scale.set(flk, flk, 1);
    }
    for (let i = 0; i < cartSteams.length; i++) {
      const cs = cartSteams[i];
      const u = (t * cs.speed + cs.ph) % 1;
      const sway = Math.sin(t * 2.2 + cs.ph * 9.0 + u * 4.0) * 0.12 * u;
      const drift = u * u * (0.35 + wStr * 0.55);
      const puff = Math.sin(u * Math.PI);
      const sc = cs.size * (0.65 + u * 1.65) * puff;
      _d.position.set(
        cs.ox + _wDir.x * drift + sway,
        cs.oy + u * cs.riseH,
        cs.oz + _wDir.y * drift - sway * 0.7
      );
      _d.rotation.set(0, u * 2.4, 0);
      _d.scale.set(sc, sc * 0.82, sc);
      _d.updateMatrix();
      cartSteamMesh.setMatrixAt(i, _d.matrix);
    }
    cartSteamMesh.instanceMatrix.needsUpdate = true;

    // 7. Spiraling Golden & Spirit Motes ascending around Tandang Monument & Diwata Totem
    for (let i = 0; i < monumentMotes.length; i++) {
      const mm = monumentMotes[i];
      const u = (t * mm.speed + mm.ph) % 1;
      const ang = u * Math.PI * 3.2 + mm.ph * Math.PI * 2;
      const r = mm.rad * (1.0 - u * 0.35);
      const pulse = Math.sin(u * Math.PI);
      _d.position.set(mm.cx + Math.cos(ang) * r, mm.cy + u * mm.height, mm.cz + Math.sin(ang) * r);
      _d.rotation.set(t * 2.0 + i, t * 2.6, 0);
      _d.scale.setScalar(0.45 + pulse * 0.95);
      _d.updateMatrix();
      monumentMoteMesh.setMatrixAt(i, _d.matrix);
    }
    monumentMoteMesh.instanceMatrix.needsUpdate = true;

    // 8. Bioluminescent Fireflies: organic 3D Lissajous hover + realistic flash-linger-coast blink cycle
    for (let i = 0; i < fireflies.length; i++) {
      const ff = fireflies[i];
      const fx =
        ff.bx +
        Math.sin(t * ff.sp + ff.ph) * ff.rx +
        Math.sin(t * ff.sp * 1.9 + ff.ph * 0.6) * (ff.rx * 0.28);
      const fy =
        ff.by +
        Math.sin(t * ff.sp * 1.45 + ff.ph * 1.7) * 0.42 +
        Math.cos(t * ff.sp * 2.8 + ff.ph) * 0.12;
      const fz =
        ff.bz +
        Math.cos(t * ff.sp * 0.88 + ff.ph) * ff.rz +
        Math.cos(t * ff.sp * 1.7 + ff.ph * 1.2) * (ff.rz * 0.25);
      // Natural firefly flash envelope: bright pulse followed by calm dim glide
      const blinkWave = 0.5 + 0.5 * Math.sin(t * 2.15 + ff.ph * 2.3);
      const flash = Math.pow(blinkWave, 3.2);
      const sc = 0.35 + flash * 1.15;
      _d.position.set(fx, fy, fz);
      _d.rotation.set(0, 0, 0);
      _d.scale.setScalar(sc);
      _d.updateMatrix();
      fireflyMesh.setMatrixAt(i, _d.matrix);
      tmpCol.setRGB(0.9 * flash + 0.12, 0.98 * flash + 0.1, 0.32 * flash + 0.04);
      fireflyMesh.setColorAt(i, tmpCol);
    }
    fireflyMesh.instanceMatrix.needsUpdate = true;
    if (fireflyMesh.instanceColor) fireflyMesh.instanceColor.needsUpdate = true;
  };

  // Prime initial transforms & instance colors before frame-0 render
  update(0, 0, false);

  return { update, setEco };
}
