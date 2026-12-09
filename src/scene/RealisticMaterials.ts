import * as THREE from 'three';
import { type LightingMood } from '../utils/uiState';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface RealisticMaterialLibrary {
  brick: PbrTextureSet;
  concrete: PbrTextureSet;
  roofShingle: PbrTextureSet;
  asphaltPbr: {
    bumpMap: THREE.CanvasTexture;
    normalMap: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
  };
  createReflectiveGlass: (opts?: {
    tint?: number;
    emissive?: number;
    emissiveIntensity?: number;
    opacity?: number;
    transparent?: boolean;
  }) => THREE.MeshPhysicalMaterial;
}

let cachedMaxAniso = 4;
let cachedLib: RealisticMaterialLibrary | null = null;

export function resetRealisticMaterialLibraryCache(): void {
  cachedLib = null;
}

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  maxAniso: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a tileable grayscale height canvas into a crisp tangent-space RGB normal map
 * using a seamless 3x3 Sobel filter. Tangent-space normal maps provide sharper directional
 * lighting relief at grazing angles and avoid screen-space derivative artifacts of bump maps.
 */
function buildNormalMapFromHeightCanvas(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  repeatX: number,
  repeatY: number,
  maxAniso: number
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const nC = document.createElement('canvas');
  nC.width = w;
  nC.height = h;
  const nCtx = nC.getContext('2d')!;
  const outImg = nCtx.createImageData(w, h);
  const out = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = (x + w) % w;
    const wy = (y + h) % h;
    return srcData[(wy * w + wx) * 4] * (1 / 255);
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;

      let nx = -dX;
      let ny = dY;
      let nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  nCtx.putImageData(outImg, 0, 0);
  return finalizeTex(nC, repeatX, repeatY, false, maxAniso);
}

function buildBrickTextures(maxAniso: number): PbrTextureSet {
  const w = 256;
  const h = 256;
  const aC = document.createElement('canvas');
  const bC = document.createElement('canvas');
  const rC = document.createElement('canvas');
  aC.width = bC.width = rC.width = w;
  aC.height = bC.height = rC.height = h;
  const aCtx = aC.getContext('2d')!;
  const bCtx = bC.getContext('2d')!;
  const rCtx = rC.getContext('2d')!;
  const rnd = makeSeededRng(918273);

  // Mortar bed base
  aCtx.fillStyle = '#B8AD9E';
  aCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#383838'; // recessed mortar
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#F0F0F0'; // rough matte mortar
  rCtx.fillRect(0, 0, w, h);

  const rows = 12;
  const cols = 6;
  const rh = h / rows;
  const cw = w / cols;
  const mortar = 2;

  for (let row = 0; row < rows; row++) {
    const offset = row % 2 === 1 ? cw * 0.5 : 0;
    for (let col = -1; col <= cols; col++) {
      const bx = col * cw + offset + mortar * 0.5;
      const by = row * rh + mortar * 0.5;
      const bw = cw - mortar;
      const bh = rh - mortar;

      // Subtle warm brick color variation (terracotta, burnt sienna, heritage adobe-brick)
      const baseR = 166 + Math.floor((rnd() - 0.5) * 34);
      const baseG = 96 + Math.floor((rnd() - 0.5) * 24);
      const baseB = 72 + Math.floor((rnd() - 0.5) * 20);

      const grad = aCtx.createLinearGradient(bx, by, bx, by + bh);
      grad.addColorStop(0, `rgb(${baseR + 12},${baseG + 8},${baseB + 6})`);
      grad.addColorStop(0.55, `rgb(${baseR},${baseG},${baseB})`);
      grad.addColorStop(1, `rgb(${Math.max(40, baseR - 18)},${Math.max(28, baseG - 14)},${Math.max(20, baseB - 10)})`);
      aCtx.fillStyle = grad;
      aCtx.fillRect(bx, by, bw, bh);

      // Subtle weathered specks & fired clay grain
      for (let sp = 0; sp < 8; sp++) {
        const sx = bx + rnd() * bw;
        const sy = by + rnd() * bh;
        const dark = rnd() > 0.45;
        aCtx.fillStyle = dark ? 'rgba(54,28,20,0.18)' : 'rgba(235,210,185,0.14)';
        aCtx.fillRect(sx, sy, 1 + rnd() * 2.5, 1 + rnd() * 1.5);
      }

      // Raised brick face in bump map with slight bevel highlight
      const bVal = 175 + Math.floor(rnd() * 48);
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.fillRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
      bCtx.strokeStyle = 'rgba(235,235,235,0.45)';
      bCtx.lineWidth = 1;
      bCtx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);

      // Slightly smoother fired clay face than mortar
      const rVal = 192 + Math.floor(rnd() * 34);
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.fillRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
    }
  }

  return {
    map: finalizeTex(aC, 2, 2, true, maxAniso),
    bumpMap: finalizeTex(bC, 2, 2, false, maxAniso),
    normalMap: buildNormalMapFromHeightCanvas(bC, 2.6, 2, 2, maxAniso),
    roughnessMap: finalizeTex(rC, 2, 2, false, maxAniso),
  };
}

function buildConcreteTextures(maxAniso: number): PbrTextureSet {
  const w = 256;
  const h = 256;
  const aC = document.createElement('canvas');
  const bC = document.createElement('canvas');
  const rC = document.createElement('canvas');
  aC.width = bC.width = rC.width = w;
  aC.height = bC.height = rC.height = h;
  const aCtx = aC.getContext('2d')!;
  const bCtx = bC.getContext('2d')!;
  const rCtx = rC.getContext('2d')!;
  const rnd = makeSeededRng(334455);

  aCtx.fillStyle = '#D8D4CC';
  aCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#D4D4D4';
  rCtx.fillRect(0, 0, w, h);

  // Subtle architectural formwork panel seams
  const panelH = h / 4;
  const panelW = w / 2;
  for (let r = 0; r < 4; r++) {
    const py = r * panelH;
    const tone = Math.floor((rnd() - 0.5) * 14);
    aCtx.fillStyle = `rgba(${210 + tone},${206 + tone},${198 + tone},0.45)`;
    aCtx.fillRect(0, py, w, panelH);

    // Subtle horizontal seam
    aCtx.fillStyle = 'rgba(92,88,82,0.28)';
    aCtx.fillRect(0, py, w, 1.5);
    bCtx.fillStyle = 'rgba(42,42,42,0.75)';
    bCtx.fillRect(0, py, w, 2);
    rCtx.fillStyle = 'rgba(242,242,242,0.75)';
    rCtx.fillRect(0, py, w, 2);

    // Subtle rain staining near top of panel
    const streak = aCtx.createLinearGradient(0, py, 0, py + 15);
    streak.addColorStop(0, 'rgba(84,82,76,0.16)');
    streak.addColorStop(1, 'rgba(84,82,76,0)');
    aCtx.fillStyle = streak;
    aCtx.fillRect(0, py + 1, w, 14);

    // Vertical panel joint & tie-rod dimples
    for (let c = 0; c < 2; c++) {
      const px = c * panelW;
      aCtx.fillStyle = 'rgba(95,90,85,0.22)';
      aCtx.fillRect(px, py, 1.5, panelH);
      bCtx.fillStyle = 'rgba(50,50,50,0.65)';
      bCtx.fillRect(px, py, 1.5, panelH);

      for (const tx of [px + 21, px + panelW - 21]) {
        aCtx.fillStyle = 'rgba(105,100,94,0.34)';
        aCtx.beginPath();
        aCtx.arc(tx, py + panelH * 0.5, 1.8, 0, Math.PI * 2);
        aCtx.fill();
        bCtx.fillStyle = '#3A3A3A';
        bCtx.beginPath();
        bCtx.arc(tx, py + panelH * 0.5, 2, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  // Fine mineral trowel aggregate & plaster pore relief
  for (let i = 0; i < 1400; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const rad = 0.6 + rnd() * 1.6;
    const light = rnd() > 0.5;
    aCtx.fillStyle = light ? 'rgba(255,252,246,0.16)' : 'rgba(95,90,84,0.14)';
    aCtx.fillRect(x, y, rad, rad);

    const bv = light ? 158 + Math.floor(rnd() * 44) : 82 + Math.floor(rnd() * 38);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    bCtx.fillRect(x, y, rad, rad);

    const rv = light ? 182 : 235;
    rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.28)`;
    rCtx.fillRect(x, y, rad * 1.3, rad * 1.3);
  }

  return {
    map: finalizeTex(aC, 1, 1, true, maxAniso),
    bumpMap: finalizeTex(bC, 1, 1, false, maxAniso),
    normalMap: buildNormalMapFromHeightCanvas(bC, 1.85, 1, 1, maxAniso),
    roughnessMap: finalizeTex(rC, 1, 1, false, maxAniso),
  };
}

function buildRoofShingleTextures(maxAniso: number): PbrTextureSet {
  const w = 256;
  const h = 256;
  const aC = document.createElement('canvas');
  const bC = document.createElement('canvas');
  const rC = document.createElement('canvas');
  aC.width = bC.width = rC.width = w;
  aC.height = bC.height = rC.height = h;
  const aCtx = aC.getContext('2d')!;
  const bCtx = bC.getContext('2d')!;
  const rCtx = rC.getContext('2d')!;
  const rnd = makeSeededRng(772299);

  // Neutral-warm shingle map so material.color can tint into terracotta, slate blue, or heritage emerald
  aCtx.fillStyle = '#C8C4BE';
  aCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#B8B8B8';
  rCtx.fillRect(0, 0, w, h);

  const courses = 10;
  const cols = 12;
  const ch = h / courses;
  const cw = w / cols;

  for (let row = 0; row < courses; row++) {
    const y = row * ch;
    for (let col = 0; col < cols; col++) {
      const x = col * cw;
      const v = 192 + Math.floor((rnd() - 0.5) * 34);
      // Curved barrel/shingle horizontal shading
      const g = aCtx.createLinearGradient(x, y, x + cw, y);
      g.addColorStop(0, `rgb(${v - 30},${v - 32},${v - 32})`);
      g.addColorStop(0.42, `rgb(${Math.min(250, v + 22)},${Math.min(250, v + 20)},${Math.min(250, v + 18)})`);
      g.addColorStop(0.82, `rgb(${v - 8},${v - 10},${v - 10})`);
      g.addColorStop(1, `rgb(${v - 42},${v - 44},${v - 44})`);
      aCtx.fillStyle = g;
      aCtx.fillRect(x, y, cw, ch - 1.5);

      // Overlap drop shadow at bottom of course
      aCtx.fillStyle = 'rgba(32,26,22,0.42)';
      aCtx.fillRect(x, y + ch - 2, cw, 2);

      // Matching curved bump ridge
      const bg = bCtx.createLinearGradient(x, y, x + cw, y);
      bg.addColorStop(0, '#444444');
      bg.addColorStop(0.45, '#E4E4E4');
      bg.addColorStop(1, '#363636');
      bCtx.fillStyle = bg;
      bCtx.fillRect(x, y, cw, ch - 2);
      bCtx.fillStyle = '#202020';
      bCtx.fillRect(x, y + ch - 2, cw, 2);

      // Subtle weathered glaze roughness
      const rv = 155 + Math.floor(rnd() * 48);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, cw, ch - 1.5);
    }
  }

  return {
    map: finalizeTex(aC, 2, 2, true, maxAniso),
    bumpMap: finalizeTex(bC, 2, 2, false, maxAniso),
    normalMap: buildNormalMapFromHeightCanvas(bC, 2.4, 2, 2, maxAniso),
    roughnessMap: finalizeTex(rC, 2, 2, false, maxAniso),
  };
}

function buildAsphaltDetailTextures(maxAniso: number): {
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const bC = document.createElement('canvas');
  const rC = document.createElement('canvas');
  bC.width = rC.width = size;
  bC.height = rC.height = size;
  const bCtx = bC.getContext('2d')!;
  const rCtx = rC.getContext('2d')!;
  const rnd = makeSeededRng(551109);

  bCtx.fillStyle = '#7E7E7E';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#D0D0D0';
  rCtx.fillRect(0, 0, size, size);

  // Subtle tar patches (slightly glossier)
  for (let i = 0; i < 36; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const rad = 12 + rnd() * 26;
    const g = rCtx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, 'rgba(130,130,130,0.45)');
    g.addColorStop(1, 'rgba(208,208,208,0)');
    rCtx.fillStyle = g;
    rCtx.beginPath();
    rCtx.arc(x, y, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Crushed mineral aggregate grit
  for (let i = 0; i < 2200; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const v = 50 + Math.floor(rnd() * 175);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(x, y, 1.5, 1.5);
    const rv = 155 + Math.floor(rnd() * 80);
    rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.55)`;
    rCtx.fillRect(x, y, 2, 2);
  }

  return {
    bumpMap: finalizeTex(bC, 8, 8, false, maxAniso),
    normalMap: buildNormalMapFromHeightCanvas(bC, 1.55, 8, 8, maxAniso),
    roughnessMap: finalizeTex(rC, 8, 8, false, maxAniso),
  };
}

/**
 * Returns the cached procedural PBR library (brick, concrete, roof shingles,
 * asphalt micro-relief, and reflective architectural glass factory).
 */
export function getRealisticMaterialLibrary(maxAniso = 4): RealisticMaterialLibrary {
  if (cachedLib && cachedMaxAniso === maxAniso) {
    return cachedLib;
  }
  cachedMaxAniso = maxAniso;

  const brick = buildBrickTextures(maxAniso);
  const concrete = buildConcreteTextures(maxAniso);
  const roofShingle = buildRoofShingleTextures(maxAniso);
  const asphaltPbr = buildAsphaltDetailTextures(maxAniso);

  cachedLib = {
    brick,
    concrete,
    roofShingle,
    asphaltPbr,
    createReflectiveGlass: (opts = {}) =>
      new THREE.MeshPhysicalMaterial({
        color: opts.tint ?? 0x243b57,
        emissive: opts.emissive ?? 0xffb85c,
        emissiveIntensity: opts.emissiveIntensity ?? 0.22,
        roughness: 0.08,
        metalness: 0.22,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        reflectivity: 0.96,
        envMapIntensity: 1.95,
        transparent: opts.transparent ?? false,
        opacity: opts.opacity ?? 1.0,
      }),
  };

  return cachedLib;
}

/**
 * Generates an outdoor procedural sky-dome PMREM environment map for crisp,
 * physically plausible sky, warm sun, and ground reflections on recessed glass,
 * brass finials, pitched roofs, and water surfaces.
 */
export function createSkyPmremEnvironment(
  renderer: THREE.WebGLRenderer,
  mood: LightingMood
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();

  const palette =
    mood === 'golden'
      ? {
          zenith: new THREE.Color(0x223b70),
          mid: new THREE.Color(0x7c4666),
          horizon: new THREE.Color(0xff9b4e),
          ground: new THREE.Color(0x272a1c),
          sunColor: new THREE.Color(0xffe4aa),
          sunPos: new THREE.Vector3(-42, 15, 36),
          sunIntensity: 6.2,
        }
      : mood === 'starlight'
        ? {
            zenith: new THREE.Color(0x050918),
            mid: new THREE.Color(0x102042),
            horizon: new THREE.Color(0x2d4372),
            ground: new THREE.Color(0x0b1210),
            sunColor: new THREE.Color(0xc2dcff),
            sunPos: new THREE.Vector3(-28, 38, 22),
            sunIntensity: 3.4,
          }
        : {
            // Rich twilight golden-blue contrast for crisp metallic, glass & architectural reflections
            zenith: new THREE.Color(0x152b5c),
            mid: new THREE.Color(0x454678),
            horizon: new THREE.Color(0xf89b56),
            ground: new THREE.Color(0x1f2a1d),
            sunColor: new THREE.Color(0xffda98),
            sunPos: new THREE.Vector3(-40, 21, 34),
            sunIntensity: 5.6,
          };

  const domeGeo = new THREE.SphereGeometry(80, 32, 20);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: palette.zenith },
      uMid: { value: palette.mid },
      uHorizon: { value: palette.horizon },
      uGround: { value: palette.ground },
      uSunDir: { value: palette.sunPos.clone().normalize() },
      uSunColor: { value: palette.sunColor },
      uSunIntensity: { value: palette.sunIntensity },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunIntensity;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;
        vec3 col;
        if (y >= 0.0) {
          vec3 low = mix(uHorizon, uMid, smoothstep(0.0, 0.26, y));
          col = mix(low, uZenith, smoothstep(0.2, 0.84, y));
          // Subtle sunlit cloud-band luminance for lively metallic & clearcoat reflections
          float az = atan(d.z, d.x);
          float cloudBand = smoothstep(0.05, 0.22, y) * (1.0 - smoothstep(0.28, 0.56, y));
          float wisps = 0.5 + 0.5 * sin(az * 4.0 + y * 14.0) * cos(az * 7.0 - y * 9.0);
          col += mix(uHorizon, uSunColor, 0.45) * cloudBand * smoothstep(0.45, 0.92, wisps) * 0.28;
        } else {
          col = mix(uHorizon * 0.58, uGround, smoothstep(0.0, -0.34, y));
        }
        // Bright solar glow + reflection disc for crisp specular glass/metal highlights
        float sDot = max(dot(d, uSunDir), 0.0);
        col += uSunColor * (pow(sDot, 8.0) * 0.58 + pow(sDot, 110.0) * uSunIntensity);
        // Subtle warm park lantern horizon bounce ring
        float rimGlow = exp(-abs(y - 0.03) * 18.0);
        col += uHorizon * rimGlow * 0.22;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const domeMesh = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(domeMesh);

  // Warm plaza lantern-belt bounce panels on the lower rim so windows, brass & car paint show lively park reflections
  const glowPanelGeo = new THREE.PlaneGeometry(16, 5.5);
  const glowPanelMat = new THREE.MeshBasicMaterial({
    color: mood === 'starlight' ? 0xffe2a2 : 0xffd286,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.35;
    const panel = new THREE.Mesh(glowPanelGeo, glowPanelMat);
    panel.position.set(Math.cos(a) * 44, 2.8 + (i % 2) * 1.4, Math.sin(a) * 44);
    panel.lookAt(0, 2.5, 0);
    envScene.add(panel);
  }

  const rt = pmrem.fromScene(envScene, 0.03);

  domeGeo.dispose();
  domeMat.dispose();
  glowPanelGeo.dispose();
  glowPanelMat.dispose();
  pmrem.dispose();

  return rt.texture;
}
