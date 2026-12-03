import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createTextures, createWaterShader, makeRooster, mkTex } from './texturesAndShaders';
import { applyLanternWindShader, applyTreeWindShader, WindUniforms } from './WindWeatherSystem';
import { markDynamicSubtree } from './SceneOptimizer';
import {
  createRealisticPalmGeometries,
  getTreeBarkTextures,
  getTreeFoliageTextures,
} from './RealisticTreeBuilder';
import { ParkCollisionWorld } from './CollisionSystem';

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
}

export interface ParkInfillRuntime {
  update: (t: number, dt: number, eco: boolean) => void;
  setEco: (eco: boolean) => void;
}

// Exclusions exported so perimeter tree placement never collides with new infill landmarks
export const INFILL_EXCLUSIONS: [number, number, number][] = [
  [-10.0, 27.0, 5.8], // West Entrance Fountain Court
  [10.0, 27.0, 5.8], // East Entrance Fountain Court
  [-22.0, 16.0, 7.6], // Lakeside Boardwalk & Over-Water Pier
  [-7.5, -16.8, 3.6], // NW Fiesta Sorbetes Cart
  [13.8, -14.2, 3.8], // NE Fiesta Kakanin Stall
  [-15.8, 8.6, 3.6], // SW Fiesta Grill Cart
  [-16.0, -10.5, 4.0], // Mythical Tandang Sculpture Island
  [17.6, -18.2, 3.8], // Celestial Diwata Lotus Totem
  [19.6, -2.2, 4.8], // Diwata Breeze Bahay Kubo Gazebo
  [26.0, 26.2, 5.0], // Carousel Garden Bahay Kubo Gazebo
  [-4.9, 34.0, 2.2], // West Arrival Signpost
  [4.9, 34.0, 2.2], // East Arrival Signpost
  [-11.4, -12.8, 2.2], // NW Hub Signpost
  [13.0, 11.4, 2.2], // SE Hub Signpost
];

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
  return mkTex(512, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#5A311D');
    g.addColorStop(0.5, '#3E2012');
    g.addColorStop(1, '#2B140A');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#E0B850';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = '#FFE8A6';
    ctx.font = '700 42px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const txt = arrowRight ? `${label}  ▸` : `◂  ${label}`;
    ctx.fillText(txt, w / 2, h / 2 + 2);
  });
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
  } = ctx;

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
  const tandangHaloSpinners: { grp: THREE.Group; glow: THREE.Sprite; ph: number }[] = [];
  const diwataLotusAnim: {
    petals: { pivot: THREE.Group; basePitch: number; ph: number }[];
    ringA: THREE.Mesh;
    ringB: THREE.Mesh;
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
  const totemOrbs: { mesh: THREE.Mesh; halo: THREE.Sprite; baseY: number; ph: number }[] = [];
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

    const stem2 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 0.92, 8), bronzeM);
    stem2.position.y = 2.28;
    court.add(stem2);

    const topLotus = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.18, 0.34, 8), goldM);
    topLotus.position.y = 2.74;
    court.add(topLotus);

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

    // 4 Upper Parabolic Water Arcs (top lotus -> outer basin) + 4 Lower Rim Arcs (mid bowl -> outer basin)
    const arcsGrp = new THREE.Group();
    for (let ai = 0; ai < 4; ai++) {
      const ang = (ai / 4) * Math.PI * 2 + Math.PI / 4;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(Math.cos(ang) * 0.22, 2.88, Math.sin(ang) * 0.22),
        new THREE.Vector3(Math.cos(ang) * 1.18, 3.05, Math.sin(ang) * 1.18),
        new THREE.Vector3(Math.cos(ang) * 1.74, 0.76, Math.sin(ang) * 1.74)
      );
      const jetTube = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.046, 6, false), fountainArcMat);
      arcsGrp.add(jetTube);

      // Localized splash ripple ring right where each upper arc impacts the lower basin
      const hitX = Math.cos(ang) * 1.74;
      const hitZ = Math.sin(ang) * 1.74;
      const hitRing = new THREE.Mesh(
        new THREE.RingGeometry(0.14, 0.22, 14),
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
        ph: fPhase + ai * 0.27,
        speed: 1.05,
        minScale: 0.55,
        maxScale: 2.35,
        baseOpacity: 0.52,
      });

      // Mid-bowl rim cascading spouts rotated 45° from upper arcs for an intricate woven water crown
      const lowAng = ang + Math.PI / 4;
      const lowCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(Math.cos(lowAng) * 1.08, 1.9, Math.sin(lowAng) * 1.08),
        new THREE.Vector3(Math.cos(lowAng) * 1.56, 1.84, Math.sin(lowAng) * 1.56),
        new THREE.Vector3(Math.cos(lowAng) * 1.86, 0.76, Math.sin(lowAng) * 1.86)
      );
      const lowTube = new THREE.Mesh(new THREE.TubeGeometry(lowCurve, 10, 0.036, 5, false), fountainArcMat);
      arcsGrp.add(lowTube);

      // Register arc landing splash droplets (6 droplets bursting at each impact point)
      for (let d = 0; d < 6; d++) {
        const da = (d / 6) * Math.PI * 2 + ai * 0.7 + side;
        fountainDroplets.push({
          ox: fx + hitX,
          oy: fy + 0.78,
          oz: fz + hitZ,
          vx: Math.cos(da) * (0.45 + (d % 3) * 0.22),
          vy: 1.35 + (d % 4) * 0.34,
          vz: Math.sin(da) * (0.45 + (d % 3) * 0.22),
          life: 0.52 + (d % 3) * 0.12,
          ph: (ai * 0.23 + d * 0.17 + (side > 0 ? 0 : 0.41)) % 1,
          size: 0.048 + (d % 3) * 0.015,
          isSplash: true,
        });
      }
    }
    markDynamicSubtree(arcsGrp);
    addDetail(court, arcsGrp);

    // Register 56 ballistic crown spray droplets launching from the top bronze nozzle in gravity arcs
    for (let d = 0; d < 56; d++) {
      const da = d * 2.39996 + (side > 0 ? 0.3 : 1.9);
      const tierOuter = d % 3 === 0;
      const radialSpd = tierOuter ? 0.88 + (d % 5) * 0.14 : 0.32 + (d % 4) * 0.13;
      const upSpd = tierOuter ? 2.85 + (d % 5) * 0.22 : 2.35 + (d % 4) * 0.26;
      fountainDroplets.push({
        ox: fx,
        oy: fy + 3.16,
        oz: fz,
        vx: Math.cos(da) * radialSpd,
        vy: upSpd,
        vz: Math.sin(da) * radialSpd,
        life: tierOuter ? 1.08 : 0.82,
        ph: (d / 56 + (side > 0 ? 0 : 0.37)) % 1,
        size: 0.046 + (d % 4) * 0.014,
        isSplash: false,
      });
    }

    // Dynamic underwater cyan-gold reflection & crown mist sprites
    const basinGlow = glow(court, 0, 1.0, 0, 4.4, gCyan, false);
    const crownGlow = glow(court, 0, 3.28, 0, 2.9, gWht, true);
    markDynamicSubtree(basinGlow);
    markDynamicSubtree(crownGlow);
    fountainJets.push({
      core: plumeCore,
      sheath: plumeSheath,
      baseY: 3.58,
      ph: side > 0 ? 0 : 2.3,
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

    // Twin Lakeside Timber Benches inside Pier Lookout
    for (const bx of [-1.45, 1.45]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.42, 1.55), narraM);
      bench.position.set(bx, 0.28, 0.35);
      head.add(bench);
    }

    // Stepped Octagonal Nipa-Thatch & Clay-Trimmed Roof + Hanging Capiz Chandelier
    const eavesRing = new THREE.Mesh(new THREE.TorusGeometry(2.58, 0.11, 6, 8), darkTimberM);
    eavesRing.rotation.x = Math.PI / 2;
    eavesRing.rotation.z = Math.PI / 8;
    eavesRing.position.y = 2.98;
    head.add(eavesRing);

    const roofLow = new THREE.Mesh(new THREE.ConeGeometry(3.45, 1.45, 8), nipaM);
    roofLow.rotation.y = Math.PI / 8;
    roofLow.position.y = 3.66;
    roofLow.castShadow = true;
    head.add(roofLow);

    const roofTop = new THREE.Mesh(new THREE.ConeGeometry(1.65, 0.85, 8), roofM);
    roofTop.rotation.y = Math.PI / 8;
    roofTop.position.y = 4.48;
    head.add(roofTop);

    addRoofFinial(head, 0, 4.9, 0, 0.85);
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
        lg.add(lilyRing);
      }
      markDynamicSubtree(lg);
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
    ph: number
  ) => {
    const cart = new THREE.Group();
    const gy = groundY(x, z);
    cart.position.set(x, gy, z);
    cart.rotation.y = yaw;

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

    // Decorative spoked heritage cart wheels on both sides
    for (const sx of [-1.28, 1.28]) {
      const wheel = new THREE.Group();
      wheel.position.set(sx, 0.56, 0);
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

    // 4 Corner Canopy Posts + Striped Scalloped Fiesta Awning
    for (const px of [-1.18, 1.18]) {
      for (const pz of [-0.62, 0.62]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.52, 6), darkTimberM);
        post.position.set(px, 2.2, pz);
        cart.add(post);
      }
    }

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

    // Illuminated Signage Fascia Plaque facing front (+Z)
    const signTex = tex.sign(title, stripeHex1, '#FFE8A6');
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: 0xffd98a,
      emissiveIntensity: 0.65,
    });
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.48), signMat);
    plaque.position.set(0, 2.74, 0.84);
    cart.add(plaque);

    // Warm Countertop Display Jars / Glow & Under-Canopy Capiz Lantern
    for (const jx of [-0.65, 0, 0.65]) {
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.28, 7), capizGlowM);
      jar.position.set(jx, 1.64, 0.28);
      cart.add(jar);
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
  buildFiestaCart(-7.5, -16.8, Math.PI * 0.22, 'SORBETES & HALO-HALO', '#7A1C2D', '#F7E7CA', 1.1);
  buildFiestaCart(13.8, -14.2, -Math.PI * 0.28, 'KAKANIN & BIBINGKA', '#1F5C44', '#F7E7CA', 2.4);
  buildFiestaCart(-15.8, 8.6, Math.PI * 0.32, 'FIESTA INIHAW GRILL', '#8A2B18', '#FFE2A8', 3.7);

  // Mythical Sculpture 1: Gilded Tandang Monument on Floral Island (-16.0, -10.5)
  {
    const sx = -16.0;
    const sz = -10.5;
    const sy = groundY(sx, sz);
    const mon = new THREE.Group();
    mon.position.set(sx, sy, sz);

    const flowerRing = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 0.34, 12), adobeM);
    flowerRing.position.y = 0.17;
    flowerRing.receiveShadow = true;
    mon.add(flowerRing);

    const soil = new THREE.Mesh(
      new THREE.CylinderGeometry(2.38, 2.38, 0.36, 12),
      new THREE.MeshStandardMaterial({ color: 0x26381e, roughness: 0.95 })
    );
    soil.position.y = 0.19;
    mon.add(soil);

    // Stepped Heraldic Pedestal
    const ped1 = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.38, 0.55, 8), stoneM);
    ped1.position.y = 0.62;
    ped1.castShadow = true;
    mon.add(ped1);

    const ped2 = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.04, 1.15, 8), maroonM);
    ped2.position.y = 1.46;
    ped2.castShadow = true;
    mon.add(ped2);

    const pedGold = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.02, 0.18, 8), goldM);
    pedGold.position.y = 2.1;
    mon.add(pedGold);

    // Heroic Golden Tandang Sculpture facing the Central Plaza
    const tandang = makeRooster(1.18, false);
    tandang.position.set(0, 2.22, 0);
    tandang.rotation.y = Math.atan2(16.0, 10.5) - Math.PI * 0.5;
    mon.add(tandang);

    // Rotating Radiant Golden Sunburst Halo Wheel framing the sculpture
    const haloMount = new THREE.Group();
    haloMount.position.set(0, 3.05, 0);
    haloMount.rotation.y = Math.atan2(16.0, 10.5);
    const haloSpin = new THREE.Group();
    const haloArch = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.06, 7, 24), goldM);
    haloSpin.add(haloArch);
    for (let ri = 0; ri < 12; ri++) {
      const ra = (ri / 12) * Math.PI * 2;
      const rayLen = ri % 2 === 0 ? 0.44 : 0.28;
      const ray = new THREE.Mesh(new THREE.ConeGeometry(0.06, rayLen, 4), goldM);
      ray.position.set(Math.cos(ra) * (1.42 + rayLen * 0.48), Math.sin(ra) * (1.42 + rayLen * 0.48), 0);
      ray.rotation.z = ra - Math.PI / 2;
      haloSpin.add(ray);
    }
    markDynamicSubtree(haloSpin);
    haloMount.add(haloSpin);
    addDetail(mon, haloMount);

    const tandangGlow = glow(mon, 0, 3.1, 0, 4.4, gGold, false);
    markDynamicSubtree(tandangGlow);
    tandangHaloSpinners.push({ grp: haloSpin, glow: tandangGlow, ph: 0.4 });
    // Golden dawn sparkle motes spiraling up around the Gilded Tandang Monument
    for (let mi = 0; mi < 12; mi++) {
      monumentMotes.push({
        cx: sx,
        cy: sy + 1.4,
        cz: sz,
        rad: 1.55 + (mi % 3) * 0.35,
        height: 3.1,
        speed: 0.32 + (mi % 4) * 0.06,
        ph: mi / 12,
        colHex: 0xffe07a,
      });
    }
    addFloralCluster(sx, sy + 0.38, sz, 2.05, 16, 4.2);
    root.add(mon);
    collisionWorld?.addCylinder(sx, sz, 2.72, sy, sy + 3.6, true);
  }

  // Mythical Sculpture 2: Celestial Diwata Lotus Lantern Totem (17.6, -18.2)
  {
    const tx = 17.6;
    const tz = -18.2;
    const ty = groundY(tx, tz);
    const totem = new THREE.Group();
    totem.position.set(tx, ty, tz);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.48, 0.32, 10), adobeM);
    base.position.y = 0.16;
    base.receiveShadow = true;
    totem.add(base);

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 1.08, 1.35, 8), stoneM);
    plinth.position.y = 0.96;
    plinth.castShadow = true;
    totem.add(plinth);

    // Sculpted breathing lotus cradle petals in hammered gold & jade (pivoted at base hinge!)
    const lotusMat = new THREE.MeshStandardMaterial({
      color: 0x39b89c,
      emissive: 0x125e50,
      emissiveIntensity: 0.42,
      roughness: 0.36,
      metalness: 0.35,
    });
    const lotusPetals: { pivot: THREE.Group; basePitch: number; ph: number }[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const yawHolder = new THREE.Group();
      yawHolder.position.set(Math.cos(a) * 0.42, 1.62, Math.sin(a) * 0.42);
      yawHolder.rotation.y = -a;
      const pivot = new THREE.Group();
      const basePitch = 0.56;
      pivot.rotation.z = -basePitch;
      const petal = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.05, 5), i % 2 === 0 ? lotusMat : goldM);
      petal.position.y = 0.52;
      pivot.add(petal);
      markDynamicSubtree(pivot);
      yawHolder.add(pivot);
      totem.add(yawHolder);
      lotusPetals.push({ pivot, basePitch, ph: i * 0.45 });
    }

    // Floating Luminous Diwata Pearl Orb + Twin Counter-Rotating Celestial Astrolabe Rings
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.46, 2),
      new THREE.MeshStandardMaterial({
        color: 0xdffeff,
        emissive: 0x45f2e6,
        emissiveIntensity: 1.8,
        roughness: 0.15,
      })
    );
    orb.position.y = 2.95;
    markDynamicSubtree(orb);
    totem.add(orb);

    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.028, 6, 24), goldM);
    ringA.position.y = 2.95;
    markDynamicSubtree(ringA);
    totem.add(ringA);

    const ringB = new THREE.Mesh(
      new THREE.TorusGeometry(0.94, 0.022, 6, 24),
      new THREE.MeshBasicMaterial({ color: 0x6cf6ff, transparent: true, opacity: 0.72 })
    );
    ringB.position.y = 2.95;
    markDynamicSubtree(ringB);
    totem.add(ringB);

    diwataLotusAnim.push({ petals: lotusPetals, ringA, ringB });

    const orbHalo = glow(totem, 0, 2.95, 0, 4.2, gCyan, false);
    markDynamicSubtree(orbHalo);
    totemOrbs.push({ mesh: orb, halo: orbHalo, baseY: 2.95, ph: 1.2 });

    // Spiraling cyan-emerald spirit motes ascending around the Diwata Lotus Totem
    for (let mi = 0; mi < 12; mi++) {
      monumentMotes.push({
        cx: tx,
        cy: ty + 1.5,
        cz: tz,
        rad: 1.35 + (mi % 3) * 0.3,
        height: 2.8,
        speed: 0.36 + (mi % 4) * 0.07,
        ph: (mi / 12 + 0.5) % 1,
        colHex: mi % 2 === 0 ? 0x5ef7ff : 0x52ffb8,
      });
    }

    addFloralCluster(tx, ty + 0.36, tz, 1.85, 14, 7.5);
    root.add(totem);
    collisionWorld?.addCylinder(tx, tz, 2.42, ty, ty + 3.5, true);
  }

  /* =====================================================================
     4. EAST LAWNS: TWIN SHADED BAHAY KUBO REST GAZEBOS
     ===================================================================== */
  const buildRestGazebo = (x: number, z: number, yaw: number, ph: number) => {
    const gz = new THREE.Group();
    const gy = groundY(x, z);
    gz.position.set(x, gy, z);
    gz.rotation.y = yaw;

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

        const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.1, 0.46), narraM);
        benchSeat.position.set(Math.cos(midA) * 2.25, 0.86, Math.sin(midA) * 2.25);
        benchSeat.rotation.y = ry;
        gz.add(benchSeat);
      }
    }

    // Ring Eaves Beam + Double-Tiered Filipino Heritage Tiled Roof with Ventilated Clerestory
    const beamRing = new THREE.Mesh(new THREE.TorusGeometry(2.78, 0.13, 6, 8), darkTimberM);
    beamRing.rotation.x = Math.PI / 2;
    beamRing.rotation.z = Math.PI / 8;
    beamRing.position.y = 3.55;
    gz.add(beamRing);

    const goldRing = new THREE.Mesh(new THREE.TorusGeometry(2.86, 0.055, 6, 8), goldM);
    goldRing.rotation.x = Math.PI / 2;
    goldRing.rotation.z = Math.PI / 8;
    goldRing.position.y = 3.68;
    gz.add(goldRing);

    const lowerRoof = new THREE.Mesh(new THREE.ConeGeometry(3.98, 1.55, 8), roofM);
    lowerRoof.rotation.y = Math.PI / 8;
    lowerRoof.position.y = 4.35;
    lowerRoof.castShadow = true;
    gz.add(lowerRoof);

    // Glowing Capiz Clerestory Drum + Upper Crown Roof
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.28, 0.42, 8), capizGlowM);
    drum.position.y = 5.05;
    addDetail(gz, drum);

    const upperRoof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 0.85, 8), roofM);
    upperRoof.rotation.y = Math.PI / 8;
    upperRoof.position.y = 5.58;
    gz.add(upperRoof);

    addRoofFinial(gz, 0, 6.0, 0, 0.92);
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
  buildRestGazebo(26.0, 26.2, -Math.PI * 0.65, 2.6); // Carousel Garden Gazebo

  /* =====================================================================
     5. HERITAGE DIRECTIONAL WAYFINDING SIGNPOSTS & FIESTA BANDERITAS
     ===================================================================== */
  const buildWayfinder = (
    x: number,
    z: number,
    yaw: number,
    blades: { label: string; angle: number; right: boolean }[]
  ) => {
    const wf = new THREE.Group();
    const gy = groundY(x, z);
    wf.position.set(x, gy, z);
    wf.rotation.y = yaw;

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
      const bg = new THREE.Group();
      bg.position.y = 2.95 - idx * 0.44;
      bg.rotation.y = b.angle;

      const board = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.34, 0.08), darkTimberM);
      board.position.x = b.right ? 0.66 : -0.66;
      bg.add(board);

      const faceTex = createWayfinderBladeTex(b.label, b.right);
      const faceMat = new THREE.MeshStandardMaterial({
        map: faceTex,
        emissiveMap: faceTex,
        emissive: 0xffd585,
        emissiveIntensity: 0.42,
        roughness: 0.55,
      });
      for (const fz of [0.045, -0.045]) {
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 0.3), faceMat);
        pl.position.set(b.right ? 0.66 : -0.66, 0, fz);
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

  buildWayfinder(-4.9, 34.0, 0, [
    { label: 'AGIMAT SHOP', angle: 0.05, right: false },
    { label: 'BAKUNAWA', angle: -0.45, right: false },
    { label: 'FEAST HALL', angle: 1.52, right: false },
  ]);
  buildWayfinder(4.9, 34.0, 0, [
    { label: 'KLINIKA', angle: -0.05, right: true },
    { label: 'CAROUSEL', angle: 0.52, right: true },
    { label: 'SUNRISE HUB', angle: -1.52, right: true },
  ]);
  buildWayfinder(-9.2, -14.8, 0.4, [
    { label: 'SARIMANOK', angle: 0.35, right: false },
    { label: 'SUNRISE HUB', angle: 0.15, right: true },
    { label: 'BAKUNAWA', angle: -1.1, right: false },
  ]);
  buildWayfinder(13.0, 11.4, -0.3, [
    { label: 'CAROUSEL', angle: -0.25, right: true },
    { label: 'DIWATA RAPIDS', angle: 1.2, right: true },
    { label: 'FEAST HALL', angle: -0.7, right: false },
  ]);

  // Overhead Fiesta Banderitas (Pennant Garlands) framing Garden Courts & Festival Pockets
  const banderitaSpans: [number, number, number, number][] = [
    // West Entrance Garden Court
    [-5.4, 21.8, -13.2, 22.8],
    [-13.2, 22.8, -14.2, 31.8],
    [-14.2, 31.8, -5.6, 32.4],
    // East Entrance Garden Court
    [5.4, 21.8, 13.2, 22.8],
    [13.2, 22.8, 14.2, 31.8],
    [14.2, 31.8, 5.6, 32.4],
    // NE Fiesta Stall & SE Carousel Gazebo festive framing
    [10.8, -15.8, 16.8, -12.4],
    [23.1, 24.4, 30.2, 24.4],
  ];

  // Collect unique timber fiesta posts at span endpoints
  const fiestaPostKeys = new Set<string>();
  const fiestaPostCoords: [number, number][] = [];
  banderitaSpans.forEach(([x1, z1, x2, z2]) => {
    for (const [px, pz] of [
      [x1, z1],
      [x2, z2],
    ]) {
      const k = `${px.toFixed(1)},${pz.toFixed(1)}`;
      if (!fiestaPostKeys.has(k)) {
        fiestaPostKeys.add(k);
        fiestaPostCoords.push([px, pz]);
      }
    }
  });

  // Build Instanced Fiesta Posts
  const fpShaft = new THREE.CylinderGeometry(0.065, 0.095, 3.9, 6);
  fpShaft.translate(0, 1.95, 0);
  const fpCap = new THREE.SphereGeometry(0.12, 6, 5);
  fpCap.translate(0, 3.98, 0);
  const fpGeo = mergeGeometries([fpShaft, fpCap], false) || fpShaft;
  fpShaft.dispose();
  fpCap.dispose();
  const fpMesh = new THREE.InstancedMesh(fpGeo, darkTimberM, fiestaPostCoords.length);
  const _d = new THREE.Object3D();
  fiestaPostCoords.forEach(([px, pz], idx) => {
    _d.position.set(px, groundY(px, pz), pz);
    _d.rotation.set(0, 0, 0);
    _d.scale.set(1, 1, 1);
    _d.updateMatrix();
    fpMesh.setMatrixAt(idx, _d.matrix);
  });
  fpMesh.instanceMatrix.needsUpdate = true;
  root.add(fpMesh);

  // Build Catenary String Geometry + Instanced Colorful Fiesta Pennant Triangles
  const wireVerts: number[] = [];
  const pennantData: { x: number; y: number; z: number; yaw: number; col: number; ph: number }[] = [];
  const fiestaColors = [0xffc83b, 0xe83b4c, 0x2ec4e6, 0xff7b29, 0x35cc7a, 0xc75ce8];

  banderitaSpans.forEach(([x1, z1, x2, z2], sIdx) => {
    const a = new THREE.Vector3(x1, groundY(x1, z1) + 3.85, z1);
    const b = new THREE.Vector3(x2, groundY(x2, z2) + 3.85, z2);
    const m = a.clone().lerp(b, 0.5);
    m.y -= 0.55;
    const curve = new THREE.QuadraticBezierCurve3(a, m, b);
    const pts = curve.getPoints(10);
    for (let i = 0; i < pts.length - 1; i++) {
      wireVerts.push(pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);
    }
    const spanYaw = Math.atan2(x2 - x1, z2 - z1);
    const flags = Math.max(8, Math.round(a.distanceTo(b) * 1.45));
    for (let f = 1; f < flags; f++) {
      const pt = curve.getPoint(f / flags);
      pennantData.push({
        x: pt.x,
        y: pt.y,
        z: pt.z,
        yaw: spanYaw + Math.PI / 2,
        col: fiestaColors[(f + sIdx * 2) % fiestaColors.length],
        ph: sIdx * 1.3 + f * 0.42,
      });
    }
  });

  const bandWireGeo = new THREE.BufferGeometry();
  bandWireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
  root.add(
    new THREE.LineSegments(
      bandWireGeo,
      new THREE.LineBasicMaterial({ color: 0xb8965c, transparent: true, opacity: 0.5 })
    )
  );

  // Scalloped Triangular Pennant Flag Geometry (origin at top rope attachment)
  const flagShape = new THREE.Shape();
  flagShape.moveTo(-0.18, 0);
  flagShape.lineTo(0.18, 0);
  flagShape.lineTo(0, -0.38);
  flagShape.closePath();
  const flagGeo = new THREE.ShapeGeometry(flagShape);
  const pennantMesh = new THREE.InstancedMesh(
    flagGeo,
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.65,
      side: THREE.DoubleSide,
    }),
    pennantData.length
  );
  const tmpCol = new THREE.Color();
  pennantData.forEach((pd, idx) => {
    _d.position.set(pd.x, pd.y, pd.z);
    _d.rotation.set(0, pd.yaw, 0);
    _d.scale.set(1, 1, 1);
    _d.updateMatrix();
    pennantMesh.setMatrixAt(idx, _d.matrix);
    tmpCol.setHex(pd.col);
    pennantMesh.setColorAt(idx, tmpCol);
  });
  pennantMesh.instanceMatrix.needsUpdate = true;
  if (pennantMesh.instanceColor) pennantMesh.instanceColor.needsUpdate = true;
  pennantMesh.frustumCulled = false;
  markDynamicSubtree(pennantMesh);
  root.add(pennantMesh);

  /* =====================================================================
     6. PARK-WIDE TROPICAL PALMS, MANICURED HEDGES, FLOWERS & FIREFLIES
     ===================================================================== */
  // Helper verifying palm coordinates respect all paths, rides, queues, buildings & sightlines
  const isPalmClear = (x: number, z: number): boolean => {
    if (
      Math.hypot(x, z) < 16.5 ||
      (Math.abs(x) < 6.2 && z > 13 && z < 56) ||
      (Math.abs(x) < 7.2 && z < -11 && z > -29) ||
      Math.hypot(x + 36, z - 18) < 13.8 ||
      (x > -52 && x < -18 && z > -25 && z < 10) ||
      (x > 21.8 && x < 52 && z > -26 && z < 8) ||
      Math.hypot(x - 26, z - 14) < 10.6 ||
      Math.hypot(x - 16, z + 34) < 8.8 ||
      Math.hypot(x + 28, z - 33) < 7.4 ||
      Math.hypot(x - 28, z - 33) < 7.4 ||
      Math.hypot(x + 23.2, z - 35.6) < 6.2 ||
      Math.hypot(x - 23.2, z - 35.6) < 6.2 ||
      Math.hypot(x - 17.2, z - 3.4) < 4.5 ||
      Math.hypot(x + 18.2, z - 2.2) < 4.5
    ) {
      return false;
    }
    for (let i = 0; i < INFILL_EXCLUSIONS.length; i++) {
      const [ex, ez, er] = INFILL_EXCLUSIONS[i];
      if (Math.hypot(x - ex, z - ez) < er - 0.35) return false;
    }
    for (let s = 0; s < spokes.length; s++) {
      const [x1, z1, x2, z2, w] = spokes[s];
      if (distToSegment(x, z, x1, z1, x2, z2) < w * 0.5 + 2.1) return false;
    }
    return true;
  };

  // Curated Framing Palm Clusters (Balanced density with clear ride sightlines)
  const palmCandidates: [number, number, number, number][] = [
    // Flanking Entrance Avenue outer lawn corners
    [-14.6, 20.6, 1.05, 0.5],
    [-15.4, 32.8, 0.96, 1.4],
    [-6.6, 19.6, 0.88, 2.2],
    [14.6, 20.6, 1.08, 3.6],
    [15.4, 32.8, 0.94, 4.1],
    [6.6, 19.6, 0.86, 5.2],
    // Lakeside Shoreline Framing Palms (around Twilight Lake)
    [-22.8, 26.2, 1.12, 0.9],
    [-26.2, 28.0, 0.95, 2.4],
    [-33.5, 28.8, 1.15, 3.1],
    [-41.8, 27.6, 1.08, 4.7],
    [-47.8, 24.4, 1.14, 5.5],
    [-51.4, 18.2, 1.04, 1.1],
    [-49.5, 11.4, 1.08, 2.8],
    [-21.4, 10.6, 0.92, 0.2],
    // Hub-side Pocket Framing Palms
    [-11.8, -19.2, 0.95, 1.6],
    [-5.8, -21.8, 0.88, 3.8],
    [6.8, -22.2, 0.92, 4.9],
    [12.4, -19.2, 1.04, 0.7],
    [19.2, -14.2, 0.96, 2.1],
    [-16.2, 12.6, 0.92, 5.8],
    // East Lawns Framing Gazebos, Carousel & Klinika
    [17.6, -5.8, 0.94, 1.3],
    [20.4, 2.6, 0.98, 2.9],
    [21.6, 22.8, 0.92, 4.4],
    [31.2, 25.8, 1.08, 5.1],
    [31.8, 28.8, 0.96, 0.4],
    [18.8, 29.8, 0.94, 2.3],
    // South Welcome Arch Framing Clusters
    [-12.2, 43.4, 1.1, 1.8],
    [-14.8, 45.6, 0.96, 3.3],
    [12.2, 43.4, 1.12, 4.6],
    [14.8, 45.6, 0.94, 0.9],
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

  // Additional Decorative Plaza Rim Hedges & Tropical Flowerbeds framing open edges
  const plazaAccentSpots: [number, number, number][] = [
    [-15.2, 4.8, 0.5],
    [-14.6, -7.2, 1.2],
    [14.8, -4.4, 2.0],
    [13.4, 9.2, 2.8],
    [-6.6, 14.8, 3.6],
    [6.6, 14.8, 4.4],
    [-5.2, -14.8, 5.1],
    [5.2, -14.8, 5.9],
    [-17.2, 18.8, 1.5],
    [-18.8, 13.0, 2.3],
    [22.4, 29.6, 3.2],
    [16.2, 18.2, 4.0],
    [-13.8, 16.5, 4.8],
    [15.4, -9.8, 5.4],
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
    [-16.0, -10.5, 4.2, 10], // Mythical Tandang Sculpture
    [17.6, -18.2, 4.2, 10], // Celestial Diwata Totem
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

  const update = (t: number, _dt: number, eco: boolean) => {
    const wStr = windUniforms.uWindStrength.value;
    const wTime = windUniforms.uWindTime.value;
    if (windUniforms.uWindDir?.value) {
      _wDir.copy(windUniforms.uWindDir.value);
    }

    // 1. Twin Entrance Fountains: musical crown surge, layered splash ripples & ballistic droplets
    for (let i = 0; i < fountainJets.length; i++) {
      const fj = fountainJets[i];
      // Multi-harmonic pressure surge so the twin fountains breathe organically out of phase
      const choreo = 0.94 + 0.18 * Math.sin(t * 1.45 + fj.ph) + 0.08 * Math.sin(t * 6.8 + fj.ph * 2.1);
      const jitter = 0.04 * Math.sin(t * 14.5 + fj.ph);
      const coreScaleY = choreo + jitter;
      const sheathScaleY = 0.88 + (choreo - 0.94) * 1.25;
      fj.core.scale.set(0.92 + choreo * 0.1, coreScaleY, 0.92 + choreo * 0.1);
      fj.core.position.y = fj.baseY + (coreScaleY - 1) * 0.34;
      fj.core.rotation.y = t * 1.6 + fj.ph;

      fj.sheath.scale.set(0.88 + choreo * 0.18, sheathScaleY, 0.88 + choreo * 0.18);
      fj.sheath.position.y = fj.baseY - 0.04 + (sheathScaleY - 1) * 0.26;
      fj.sheath.rotation.y = -t * 1.15 + fj.ph;

      const cg = 2.65 + (choreo - 0.9) * 1.4;
      fj.crownGlow.scale.set(cg, cg, 1);
      fj.crownGlow.position.y = 3.24 + (choreo - 1) * 0.32;
      const bg = 4.2 + 0.45 * Math.sin(t * 3.2 + fj.ph);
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

    // Ballistic parabolic fountain droplets & basin impact splashes (wind-deflected!)
    const activeDrops = fountainDropMesh.count;
    const gravity = 8.4;
    const windPushX = _wDir.x * wStr * 0.22;
    const windPushZ = _wDir.y * wStr * 0.22;
    for (let i = 0; i < activeDrops; i++) {
      const fd = fountainDroplets[i];
      const u = ((t / fd.life) + fd.ph) % 1;
      const age = u * fd.life;
      const dx = fd.ox + (fd.vx + windPushX * age) * age;
      const dy = fd.oy + fd.vy * age - 0.5 * gravity * age * age;
      const dz = fd.oz + (fd.vz + windPushZ * age) * age;
      // Hide cleanly below basin surface (y = 0.74)
      const fade = Math.sin(u * Math.PI);
      const sc = dy > 0.74 ? fd.size * (0.45 + 0.75 * fade) : 0.0001;
      // Stretch vertically slightly with instantaneous fall speed for crisp liquid motion read
      const vyNow = Math.abs(fd.vy - gravity * age);
      const stretchY = 1.0 + Math.min(1.6, vyNow * 0.26);
      _d.position.set(dx, Math.max(0.74, dy), dz);
      _d.rotation.set(0, 0, 0);
      _d.scale.set(sc, sc * stretchY, sc);
      _d.updateMatrix();
      fountainDropMesh.setMatrixAt(i, _d.matrix);
    }
    fountainDropMesh.instanceMatrix.needsUpdate = true;

    // 2. Mythical Sculptures: Gilded Tandang rotating sunburst & Diwata Lotus breathing bloom + astrolabe rings
    for (let i = 0; i < tandangHaloSpinners.length; i++) {
      const th = tandangHaloSpinners[i];
      th.grp.rotation.z = t * 0.34;
      const gs = 4.2 + 0.55 * Math.sin(t * 2.1 + th.ph);
      th.glow.scale.set(gs, gs, 1);
    }

    for (let i = 0; i < totemOrbs.length; i++) {
      const ob = totemOrbs[i];
      const y = ob.baseY + Math.sin(t * 1.85 + ob.ph) * 0.22;
      ob.mesh.position.y = y;
      ob.mesh.rotation.y = t * 0.85;
      ob.mesh.rotation.x = Math.sin(t * 0.95 + ob.ph) * 0.28;
      ob.halo.position.y = y;
      const hs = 3.85 + Math.sin(t * 2.6 + ob.ph) * 0.62;
      ob.halo.scale.set(hs, hs, 1);
    }

    for (let i = 0; i < diwataLotusAnim.length; i++) {
      const dl = diwataLotusAnim[i];
      const bloom = Math.sin(t * 1.25) * 0.14;
      for (let p = 0; p < dl.petals.length; p++) {
        const pt = dl.petals[p];
        pt.pivot.rotation.z = -(pt.basePitch + bloom + Math.sin(t * 1.9 + pt.ph) * 0.045);
      }
      const orbY = 2.95 + Math.sin(t * 1.85 + 1.2) * 0.22;
      dl.ringA.position.y = orbY;
      dl.ringA.rotation.x = 0.68 + Math.sin(t * 0.7) * 0.22;
      dl.ringA.rotation.y = t * 1.15;
      dl.ringB.position.y = orbY;
      dl.ringB.rotation.x = -0.82 + Math.cos(t * 0.62) * 0.24;
      dl.ringB.rotation.y = -t * 0.88;
      dl.ringB.rotation.z = t * 0.42;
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

    if (eco || isEcoMode) return;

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
      tmpCol.setHex(cs.colHex);
      cartSteamMesh.setColorAt(i, tmpCol);
    }
    cartSteamMesh.instanceMatrix.needsUpdate = true;
    if (cartSteamMesh.instanceColor) cartSteamMesh.instanceColor.needsUpdate = true;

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
      tmpCol.setHex(mm.colHex);
      monumentMoteMesh.setColorAt(i, tmpCol);
    }
    monumentMoteMesh.instanceMatrix.needsUpdate = true;
    if (monumentMoteMesh.instanceColor) monumentMoteMesh.instanceColor.needsUpdate = true;

    // 8. Traveling wind-gust wave on Fiesta Banderitas pennant garlands (primary billow + crisp fabric snap)
    const flutterAmp = 0.14 + wStr * 0.32;
    const snapAmp = 0.05 + wStr * 0.14;
    const rollAmp = 0.06 + wStr * 0.15;
    const windLean = 0.08 + wStr * 0.18;
    for (let i = 0; i < pennantData.length; i++) {
      const pd = pennantData[i];
      const wave1 = Math.sin(wTime * 4.4 - pd.ph * 1.15);
      const wave2 = Math.sin(wTime * 9.6 - pd.ph * 2.35);
      const flutter = windLean + wave1 * flutterAmp + wave2 * snapAmp;
      const roll = Math.cos(wTime * 3.1 - pd.ph) * rollAmp;
      _d.position.set(pd.x, pd.y, pd.z);
      _d.rotation.set(flutter, pd.yaw, roll);
      _d.scale.set(1, 1, 1);
      _d.updateMatrix();
      pennantMesh.setMatrixAt(i, _d.matrix);
    }
    pennantMesh.instanceMatrix.needsUpdate = true;

    // 9. Bioluminescent Fireflies: organic 3D Lissajous hover + realistic flash-linger-coast blink cycle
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
