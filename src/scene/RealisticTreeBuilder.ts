import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface BarkTextureSet {
  broadleafMap: THREE.CanvasTexture;
  broadleafBump: THREE.CanvasTexture;
  palmMap: THREE.CanvasTexture;
  palmBump: THREE.CanvasTexture;
}

export interface FoliageTextureSet {
  leafVolumeMap: THREE.CanvasTexture;
  leafVolumeBump: THREE.CanvasTexture;
  leafSprigMap: THREE.CanvasTexture;
  palmFrondMap: THREE.CanvasTexture;
}

export interface BroadleafTreeGeometries {
  trunkGeo: THREE.BufferGeometry;
  canopyGeo: THREE.BufferGeometry;
  sprigGeo: THREE.BufferGeometry;
}

export interface PalmTreeGeometries {
  trunkGeo: THREE.BufferGeometry;
  crownGeo: THREE.BufferGeometry;
  crownHeight: number;
}

/* ----------------------------------------------------------------------------
 *  DETERMINISTIC PSEUDO-RANDOM & SAFE GEOMETRY MERGE HELPERS
 * -------------------------------------------------------------------------- */

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function safeMergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    return g;
  });
  const merged = mergeGeometries(normalized, false);
  normalized.forEach((g) => g.dispose());
  parts.forEach((g) => g.dispose());
  if (!merged) {
    throw new Error('RealisticTreeBuilder: failed to merge procedural tree geometries');
  }
  return merged;
}

/* ----------------------------------------------------------------------------
 *  CACHED PROCEDURAL PBR TEXTURES (BARK, LEAF MASS, LEAF SPRIGS, PALM FRONDS)
 * -------------------------------------------------------------------------- */

let cachedBark: BarkTextureSet | null = null;
let cachedFoliage: FoliageTextureSet | null = null;

export function resetTreeTextureCaches(): void {
  cachedBark = null;
  cachedFoliage = null;
}

export function getTreeBarkTextures(maxAniso = 4): BarkTextureSet {
  if (cachedBark) return cachedBark;

  // 1. High-Detail 512x512 Furrowed Tropical Narra / Acacia Bark (Albedo + Bump)
  const bw = 512;
  const bh = 512;
  const barkC = document.createElement('canvas');
  barkC.width = bw;
  barkC.height = bh;
  const bCtx = barkC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = bw;
  bumpC.height = bh;
  const bpCtx = bumpC.getContext('2d')!;

  bCtx.fillStyle = '#4c3a2c';
  bCtx.fillRect(0, 0, bw, bh);
  bpCtx.fillStyle = '#6c6c6c';
  bpCtx.fillRect(0, 0, bw, bh);

  // Interlacing vertical tropical bark plates & deep weathered fissures
  for (let i = 0; i < 190; i++) {
    const rx = hash2(i, 1.3) * bw;
    const rw = 2.5 + hash2(i, 2.7) * 9.5;
    const isFissure = i % 3 === 0;
    const tone = Math.floor(hash2(i, 4.1) * 34);

    bCtx.strokeStyle = isFissure
      ? `rgb(${26 + Math.floor(tone * 0.35)}, ${19 + Math.floor(tone * 0.28)}, ${15 + Math.floor(tone * 0.22)})`
      : `rgb(${84 + tone}, ${66 + Math.floor(tone * 0.78)}, ${50 + Math.floor(tone * 0.62)})`;
    bCtx.lineWidth = rw;
    bCtx.lineCap = 'round';

    bpCtx.strokeStyle = isFissure ? 'rgb(20,20,20)' : `rgb(${155 + tone * 2},${155 + tone * 2},${155 + tone * 2})`;
    bpCtx.lineWidth = rw;
    bpCtx.lineCap = 'round';

    const drawRidge = (ctx: CanvasRenderingContext2D, ox: number) => {
      ctx.beginPath();
      ctx.moveTo(rx + ox, 0);
      for (let y = 24; y <= bh; y += 32) {
        const wobble = Math.sin(y * 0.028 + i * 1.9) * 7.5 + (hash2(i, y) - 0.5) * 4.5;
        ctx.lineTo(rx + ox + wobble, y);
      }
      ctx.stroke();
    };
    drawRidge(bCtx, 0);
    drawRidge(bCtx, -bw);
    drawRidge(bCtx, bw);
    drawRidge(bpCtx, 0);
    drawRidge(bpCtx, -bw);
    drawRidge(bpCtx, bw);
  }

  // Fine horizontal bark lenticel cracks & tropical moss/lichen dapples
  for (let m = 0; m < 150; m++) {
    const mx = hash2(m, 9.1) * bw;
    const my = hash2(m, 11.4) * bh;
    if (m < 80) {
      bCtx.fillStyle = m % 2 === 0 ? 'rgba(50, 78, 42, 0.28)' : 'rgba(128, 118, 98, 0.22)';
      const mr = 3 + hash2(m, 13.7) * 7;
      bCtx.beginPath();
      bCtx.ellipse(mx, my, mr * 0.7, mr * 1.5, 0, 0, Math.PI * 2);
      bCtx.fill();
    } else {
      bCtx.fillStyle = 'rgba(24, 17, 12, 0.36)';
      bCtx.fillRect(mx, my, 8 + hash2(m, 15.1) * 14, 1.8);
      bpCtx.fillStyle = 'rgba(22, 22, 22, 0.45)';
      bpCtx.fillRect(mx, my, 8 + hash2(m, 15.1) * 14, 2.0);
    }
  }

  const broadleafMap = new THREE.CanvasTexture(barkC);
  broadleafMap.wrapS = broadleafMap.wrapT = THREE.RepeatWrapping;
  broadleafMap.repeat.set(2, 3.2);
  broadleafMap.colorSpace = THREE.SRGBColorSpace;
  broadleafMap.anisotropy = Math.min(4, maxAniso);

  const broadleafBump = new THREE.CanvasTexture(bumpC);
  broadleafBump.wrapS = broadleafBump.wrapT = THREE.RepeatWrapping;
  broadleafBump.repeat.set(2, 3.2);
  broadleafBump.anisotropy = Math.min(4, maxAniso);

  // 2. Ringed Coconut Palm Bark (Albedo + Bump)
  const pBarkC = document.createElement('canvas');
  pBarkC.width = 256;
  pBarkC.height = 256;
  const pCtx = pBarkC.getContext('2d')!;

  const pBumpC = document.createElement('canvas');
  pBumpC.width = 256;
  pBumpC.height = 256;
  const pbpCtx = pBumpC.getContext('2d')!;

  pCtx.fillStyle = '#6b5848';
  pCtx.fillRect(0, 0, 256, 256);
  pbpCtx.fillStyle = '#808080';
  pbpCtx.fillRect(0, 0, 256, 256);

  // Subtle vertical palm fibers
  for (let x = 0; x < 256; x += 3) {
    const v = Math.floor(hash2(x, 3.1) * 20 - 10);
    pCtx.fillStyle = `rgba(${84 + v}, ${68 + v}, ${54 + v}, 0.45)`;
    pCtx.fillRect(x, 0, 2, 256);
  }
  // Horizontal leaf-scar growth rings
  for (let y = 6; y < 256; y += 16) {
    const jitter = (hash2(y, 5.2) - 0.5) * 2.5;
    pCtx.fillStyle = 'rgba(42, 31, 24, 0.72)';
    pCtx.fillRect(0, y + jitter, 256, 4.5);
    pCtx.fillStyle = 'rgba(146, 128, 108, 0.52)';
    pCtx.fillRect(0, y + jitter + 4.5, 256, 3.2);

    pbpCtx.fillStyle = 'rgb(30,30,30)';
    pbpCtx.fillRect(0, y + jitter, 256, 4.5);
    pbpCtx.fillStyle = 'rgb(215,215,215)';
    pbpCtx.fillRect(0, y + jitter + 4.5, 256, 3.5);
  }

  const palmMap = new THREE.CanvasTexture(pBarkC);
  palmMap.wrapS = palmMap.wrapT = THREE.RepeatWrapping;
  palmMap.repeat.set(1.5, 4.5);
  palmMap.colorSpace = THREE.SRGBColorSpace;
  palmMap.anisotropy = Math.min(4, maxAniso);

  const palmBump = new THREE.CanvasTexture(pBumpC);
  palmBump.wrapS = palmBump.wrapT = THREE.RepeatWrapping;
  palmBump.repeat.set(1.5, 4.5);
  palmBump.anisotropy = Math.min(4, maxAniso);

  cachedBark = { broadleafMap, broadleafBump, palmMap, palmBump };
  return cachedBark;
}

export function getTreeFoliageTextures(maxAniso = 4): FoliageTextureSet {
  if (cachedFoliage) return cachedFoliage;

  // 1. Deep-Canopy Shadow Core Leaf-Mass Texture + Bump (compact interior shadow volume)
  const lw = 512;
  const lh = 512;
  const volC = document.createElement('canvas');
  volC.width = lw;
  volC.height = lh;
  const vCtx = volC.getContext('2d')!;

  const volB = document.createElement('canvas');
  volB.width = lw;
  volB.height = lh;
  const vbCtx = volB.getContext('2d')!;

  vCtx.fillStyle = '#28362a';
  vCtx.fillRect(0, 0, lw, lh);
  vbCtx.fillStyle = '#242424';
  vbCtx.fillRect(0, 0, lw, lh);

  const drawSingleLeaf = (
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rot: number,
    fill: string,
    veinColor?: string
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(-rx, 0);
    ctx.quadraticCurveTo(-rx * 0.15, -ry * 1.18, rx, 0);
    ctx.quadraticCurveTo(-rx * 0.15, ry * 1.18, -rx, 0);
    ctx.closePath();
    ctx.fill();
    if (veinColor) {
      ctx.strokeStyle = veinColor;
      ctx.lineWidth = Math.max(0.7, ry * 0.12);
      ctx.beginPath();
      ctx.moveTo(-rx * 0.82, 0);
      ctx.lineTo(rx * 0.78, 0);
      ctx.stroke();
    }
    ctx.restore();
  };

  for (let tier = 0; tier < 3; tier++) {
    const count = tier === 0 ? 180 : tier === 1 ? 190 : 160;
    for (let i = 0; i < count; i++) {
      const seed = tier * 500 + i;
      const x = hash2(seed, 1.7) * lw;
      const y = hash2(seed, 2.9) * lh;
      const rx = (9 + hash2(seed, 3.5) * 11) * (1.06 - tier * 0.1);
      const ry = rx * (0.38 + hash2(seed, 4.8) * 0.16);
      const rot = hash2(seed, 5.4) * Math.PI * 2;
      const jitter = hash2(seed, 6.2);

      const baseLum = tier === 0 ? 85 + jitter * 30 : tier === 1 ? 132 + jitter * 38 : 178 + jitter * 36;
      const r = Math.min(255, Math.round(baseLum * (0.86 + jitter * 0.12)));
      const g = Math.min(255, Math.round(baseLum * 1.04));
      const b = Math.min(255, Math.round(baseLum * 0.84));
      const fill = `rgb(${r},${g},${b})`;
      const vein = tier === 2 ? `rgba(248,255,220,0.24)` : undefined;

      const bumpVal = Math.min(255, Math.round(64 + tier * 72 + jitter * 45));
      const bFill = `rgb(${bumpVal},${bumpVal},${bumpVal})`;

      for (const ox of [-lw, 0, lw]) {
        if (x + ox < -rx * 1.5 || x + ox > lw + rx * 1.5) continue;
        for (const oy of [-lh, 0, lh]) {
          if (y + oy < -rx * 1.5 || y + oy > lh + rx * 1.5) continue;
          drawSingleLeaf(vCtx, x + ox, y + oy, rx, ry, rot, fill, vein);
          drawSingleLeaf(vbCtx, x + ox, y + oy, rx, ry, rot, bFill);
        }
      }
    }
  }

  const leafVolumeMap = new THREE.CanvasTexture(volC);
  leafVolumeMap.wrapS = leafVolumeMap.wrapT = THREE.RepeatWrapping;
  leafVolumeMap.repeat.set(2.8, 2.8);
  leafVolumeMap.colorSpace = THREE.SRGBColorSpace;
  leafVolumeMap.anisotropy = Math.min(4, maxAniso);

  const leafVolumeBump = new THREE.CanvasTexture(volB);
  leafVolumeBump.wrapS = leafVolumeBump.wrapT = THREE.RepeatWrapping;
  leafVolumeBump.repeat.set(2.8, 2.8);
  leafVolumeBump.anisotropy = Math.min(4, maxAniso);

  // 2. Airy Feathery Compound Tropical Leaf-Bough Card Texture (512x512, alpha-tested)
  //    Draws delicate forked branches fanning into 160+ fine compound leaflets with natural sky gaps
  //    so tree crowns look genuinely botanical, lacy, and volumetric (never solid blobby spheres!).
  const spC = document.createElement('canvas');
  spC.width = 512;
  spC.height = 512;
  const sCtx = spC.getContext('2d')!;
  sCtx.clearRect(0, 0, 512, 512);

  // Delicate forked woody central stem & lateral leaf-shoot twigs
  const drawTwig = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, w: number) => {
    sCtx.strokeStyle = '#5a4936';
    sCtx.lineWidth = w;
    sCtx.lineCap = 'round';
    sCtx.beginPath();
    sCtx.moveTo(x0, y0);
    sCtx.quadraticCurveTo(cx, cy, x1, y1);
    sCtx.stroke();
  };
  drawTwig(256, 488, 250, 320, 260, 82, 6.5);
  const subStems: [number, number, number, number, number, number][] = [
    [254, 412, 185, 368, 92, 304],
    [256, 396, 330, 355, 424, 294],
    [253, 316, 170, 260, 68, 198],
    [257, 304, 344, 252, 446, 188],
    [255, 224, 184, 158, 114, 96],
    [258, 216, 332, 154, 404, 92],
    [258, 152, 232, 92, 196, 46],
    [258, 148, 292, 90, 326, 44],
  ];
  subStems.forEach(([x0, y0, cx, cy, x1, y1]) => drawTwig(x0, y0, cx, cy, x1, y1, 3.6));

  // Paint delicate pinnate compound leaflet sprays along every branch shoot
  const paintCompoundSpray = (
    x0: number,
    y0: number,
    cx: number,
    cy: number,
    x1: number,
    y1: number,
    pairs: number,
    seedBase: number,
    baseLum: number
  ) => {
    for (let p = 0; p < pairs; p++) {
      const t = 0.18 + (p / Math.max(1, pairs - 1)) * 0.84;
      const omt = 1 - t;
      const bx = omt * omt * x0 + 2 * omt * t * cx + t * t * x1;
      const by = omt * omt * y0 + 2 * omt * t * cy + t * t * y1;
      const dx = 2 * omt * (cx - x0) + 2 * t * (x1 - cx);
      const dy = 2 * omt * (cy - y0) + 2 * t * (y1 - cy);
      const stemAng = Math.atan2(dy, dx);

      const env = Math.sin(Math.min(1, t) * Math.PI * 0.88) * 0.72 + 0.35;
      for (const side of [-1, 1]) {
        const sIdx = seedBase + p * 7 + (side > 0 ? 1 : 0);
        const leafAng = stemAng + side * (0.68 + (hash2(sIdx, 1.9) - 0.5) * 0.36);
        const rx = (17 + hash2(sIdx, 2.7) * 14) * env;
        const ry = rx * (0.36 + hash2(sIdx, 3.5) * 0.14);
        const lx = bx + Math.cos(leafAng) * rx * 0.86;
        const ly = by + Math.sin(leafAng) * rx * 0.86;

        const lum = Math.min(252, baseLum + t * 56 + (hash2(sIdx, 4.3) - 0.3) * 44);
        const warm = hash2(sIdx, 5.1) * 0.12;
        const r = Math.min(255, Math.round(lum * (0.86 + warm)));
        const g = Math.min(255, Math.round(lum * 1.06));
        const b = Math.min(255, Math.round(lum * (0.80 - warm * 0.4)));

        drawSingleLeaf(
          sCtx,
          lx,
          ly,
          rx,
          ry,
          leafAng,
          `rgb(${r},${g},${b})`,
          lum > 185 ? 'rgba(250,255,220,0.32)' : undefined
        );
      }
    }
    // Terminal tip leaflet
    const tipAng = Math.atan2(y1 - cy, x1 - cx);
    const tipLum = Math.min(254, baseLum + 68);
    drawSingleLeaf(
      sCtx,
      x1 + Math.cos(tipAng) * 10,
      y1 + Math.sin(tipAng) * 10,
      20,
      8.5,
      tipAng,
      `rgb(${Math.round(tipLum * 0.92)},${Math.round(tipLum * 1.06)},${Math.round(tipLum * 0.78)})`,
      'rgba(252,255,224,0.38)'
    );
  };

  // Shaded inner backdrop leaflet sprays first (depth), then crisp sunlit outer sprays on top
  subStems.forEach(([x0, y0, cx, cy, x1, y1], idx) => {
    paintCompoundSpray(x0, y0, cx, cy, x1, y1, 7, idx * 41, 138);
  });
  paintCompoundSpray(256, 450, 252, 260, 260, 62, 10, 420, 162);

  // Fine sunlit top-canopy accent leaflet clusters with natural airy gaps around perimeter
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2 + hash2(i, 61.1) * 0.25;
    const rad = 52 + hash2(i, 62.7) * 145;
    const lx = 256 + Math.cos(a) * rad;
    const ly = 248 + Math.sin(a) * rad * 0.96;
    const rx = 18 + hash2(i, 63.4) * 14;
    const ry = rx * 0.42;
    const lum = 192 + hash2(i, 64.9) * 56;
    drawSingleLeaf(
      sCtx,
      lx,
      ly,
      rx,
      ry,
      a + (hash2(i, 65.2) - 0.5) * 0.65,
      `rgb(${Math.min(255, Math.round(lum * 0.92))},${Math.min(255, Math.round(lum * 1.06))},${Math.min(255, Math.round(lum * 0.78))})`,
      'rgba(250,255,220,0.34)'
    );
  }

  const leafSprigMap = new THREE.CanvasTexture(spC);
  leafSprigMap.colorSpace = THREE.SRGBColorSpace;
  leafSprigMap.anisotropy = Math.min(4, maxAniso);

  // 3. Feathered Pinnate Tropical Palm Frond Texture (512x512, alpha-tested)
  const pfC = document.createElement('canvas');
  pfC.width = 512;
  pfC.height = 512;
  const fCtx = pfC.getContext('2d')!;
  fCtx.clearRect(0, 0, 512, 512);

  const rachisGrad = fCtx.createLinearGradient(256, 510, 256, 12);
  rachisGrad.addColorStop(0, '#a8b068');
  rachisGrad.addColorStop(0.45, '#b8cf7a');
  rachisGrad.addColorStop(1, '#cde08c');
  fCtx.strokeStyle = rachisGrad;
  fCtx.lineWidth = 11;
  fCtx.lineCap = 'round';
  fCtx.beginPath();
  fCtx.moveTo(256, 504);
  fCtx.lineTo(256, 18);
  fCtx.stroke();

  const pairs = 34;
  for (let p = 0; p < pairs; p++) {
    const t = p / (pairs - 1);
    const py = 486 - t * 458;
    const env = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const bladeLen = 42 + env * 198;
    const bladeW = 7.5 + env * 5.2;
    const sweepUp = 26 + t * 54;

    for (const side of [-1, 1]) {
      const jitter = (hash2(p * 3 + side, 7.1) - 0.5) * 10;
      const tipX = 256 + side * (bladeLen + jitter);
      const tipY = py - sweepUp + (hash2(p, side * 9.3) - 0.5) * 8;
      const midX = 256 + side * (bladeLen * 0.56);
      const midY = py - sweepUp * 0.34;

      const shade = 168 + t * 58 + (p % 3) * 10;
      const r = Math.min(255, Math.round(shade * 0.86));
      const g = Math.min(255, Math.round(shade * 1.06));
      const b = Math.min(255, Math.round(shade * 0.78));

      fCtx.fillStyle = `rgb(${r},${g},${b})`;
      fCtx.beginPath();
      fCtx.moveTo(256, py + bladeW * 0.45);
      fCtx.quadraticCurveTo(midX, midY + bladeW * 0.65, tipX, tipY);
      fCtx.quadraticCurveTo(midX, midY - bladeW * 0.55, 256, py - bladeW * 0.45);
      fCtx.closePath();
      fCtx.fill();

      fCtx.strokeStyle = 'rgba(245, 255, 210, 0.26)';
      fCtx.lineWidth = 1.2;
      fCtx.beginPath();
      fCtx.moveTo(256 + side * 4, py);
      fCtx.quadraticCurveTo(midX, midY, tipX, tipY);
      fCtx.stroke();
    }
  }

  const palmFrondMap = new THREE.CanvasTexture(pfC);
  palmFrondMap.colorSpace = THREE.SRGBColorSpace;
  palmFrondMap.anisotropy = Math.min(4, maxAniso);

  cachedFoliage = { leafVolumeMap, leafVolumeBump, leafSprigMap, palmFrondMap };
  return cachedFoliage;
}

/* ----------------------------------------------------------------------------
 *  ORGANIC BRANCH & CROWN GEOMETRY BUILDERS
 * -------------------------------------------------------------------------- */

/** Builds a curved tapered wooden limb along a CatmullRomCurve3 with clean UVs & organic bark wobble */
export function buildOrganicBranchSegment(
  pts: THREE.Vector3[],
  rBottom: number,
  rTop: number,
  tubularSegs: number,
  radialSegs: number,
  wobbleSeed: number
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts);
  const frames = curve.computeFrenetFrames(tubularSegs, false);

  const vertCount = (tubularSegs + 1) * (radialSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();

  let vi = 0;
  let ui = 0;
  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, P);
    N.copy(frames.normals[i]);
    B.copy(frames.binormals[i]);

    // Natural graceful root flare near bottom (slender & organic, never bulbous!)
    const rootFlare = P.y < 0.85 ? Math.pow(Math.max(0, 1 - P.y / 0.85), 2.1) * 0.28 : 0;
    const baseR = THREE.MathUtils.lerp(rBottom, rTop, Math.pow(t, 0.78)) * (1 + rootFlare);

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const rootFlute = rootFlare > 0.01 ? Math.sin(theta * 5 + wobbleSeed) * rootFlare * 0.24 : 0;
      const gnarl = 1 + rootFlute + Math.sin(theta * 3 + t * 5.2 + wobbleSeed) * 0.048;
      const rad = baseR * gnarl;

      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      positions[vi++] = P.x + rad * (cosT * N.x + sinT * B.x);
      positions[vi++] = P.y + rad * (cosT * N.y + sinT * B.y);
      positions[vi++] = P.z + rad * (cosT * N.z + sinT * B.z);

      uvs[ui++] = u;
      uvs[ui++] = t * 1.8;
    }
  }

  const row = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * row + j;
      const b = (i + 1) * row + j;
      const c = (i + 1) * row + (j + 1);
      const d = i * row + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a compact, flattened inner canopy shadow core (tucked inside leaf-card tiers for rich depth) */
function buildSculptedFoliageLobe(
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
  seed: number,
  crownCenterY: number,
  crownHalfH: number
): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1.0, 1);
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);

    const n1 = Math.sin(nx * 3.1 + seed) * Math.cos(ny * 2.7 - seed * 0.7) * Math.sin(nz * 3.3 + seed * 1.3);
    const undersideFlat = ny < -0.1 ? 0.68 : 1.0;
    const disp = 1.0 + n1 * 0.22;

    const vx = cx + nx * rx * disp;
    const vy = cy + ny * ry * disp * undersideFlat;
    const vz = cz + nz * rz * disp;
    pos.setXYZ(i, vx, vy, vz);

    // Deep interior shadow occlusion so the outer airy leaf-cards pop vibrantly in front of the core
    const localHeightT = THREE.MathUtils.clamp((vy - (crownCenterY - crownHalfH)) / (crownHalfH * 2), 0, 1);
    const lobeBottomShade = THREE.MathUtils.clamp(ny * 0.45 + 0.52, 0, 1);
    const ao = 0.34 + localHeightT * 0.36 + lobeBottomShade * 0.20;

    colors[i * 3 + 0] = THREE.MathUtils.clamp(ao * (0.84 + localHeightT * 0.18), 0.24, 1.02);
    colors[i * 3 + 1] = THREE.MathUtils.clamp(ao * (0.96 + localHeightT * 0.12), 0.30, 1.08);
    colors[i * 3 + 2] = THREE.MathUtils.clamp(ao * (0.92 - localHeightT * 0.06), 0.28, 0.96);
  }

  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Builds an angled, gently cupped botanical leaf-bough card with SPHERICAL CROWN NORMALS
 * (computed radially outward & upward from the crown center) so crossed alpha-tested cards
 * shade seamlessly like lush 3D sunlit foliage instead of harsh flat billboards!
 */
export function buildLeafSprigCard(
  x: number,
  y: number,
  z: number,
  size: number,
  yaw: number,
  pitch: number,
  roll: number,
  crownCenterY: number,
  crownHalfH: number,
  crownCenterX = 0,
  crownCenterZ = 0
): THREE.BufferGeometry {
  // Gently cupped 2x2 botanical foliage card (gives organic 3D curvature from every viewing angle)
  const g = new THREE.PlaneGeometry(size, size, 2, 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const dist = Math.hypot(px, py) / (size * 0.72);
    pos.setZ(i, -dist * dist * size * 0.16);
  }

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);

  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);

    // Spherical dome-biased normal from crown center -> seamless soft sunlit-to-shaded 3D volume!
    const dx = vx - crownCenterX;
    const dy = (vy - crownCenterY) * 1.15 + crownHalfH * 0.48;
    const dz = vz - crownCenterZ;
    const invL = 1 / Math.max(0.001, Math.hypot(dx, dy, dz));
    normals[i * 3 + 0] = dx * invL;
    normals[i * 3 + 1] = dy * invL;
    normals[i * 3 + 2] = dz * invL;

    // Rich vertical & radial crown ambient occlusion gradient
    const hT = THREE.MathUtils.clamp((vy - (crownCenterY - crownHalfH)) / (crownHalfH * 2), 0, 1);
    const rad = Math.hypot(dx, dz);
    const outerRim = THREE.MathUtils.clamp(rad * 0.09, 0, 0.24);
    const ao = 0.54 + hT * 0.56 + outerRim;

    colors[i * 3 + 0] = THREE.MathUtils.clamp(ao * (0.88 + hT * 0.22), 0.40, 1.32);
    colors[i * 3 + 1] = THREE.MathUtils.clamp(ao * (1.02 + hT * 0.10), 0.48, 1.36);
    colors[i * 3 + 2] = THREE.MathUtils.clamp(ao * (0.86 - hT * 0.10), 0.36, 1.12);
  }

  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** Adds a pair of crossed angled botanical leaf cards at a branch tip for rich 3D fullness from all angles */
function pushCrossedFoliageBouquet(
  out: THREE.BufferGeometry[],
  x: number,
  y: number,
  z: number,
  size: number,
  seed: number,
  crownCenterY: number,
  crownHalfH: number,
  crownCenterX = 0,
  crownCenterZ = 0
) {
  const baseYaw = Math.atan2(x - crownCenterX, z - crownCenterZ) + (hash2(seed, 1.1) - 0.5) * 0.65;
  const tiltA = -0.58 + (hash2(seed, 2.3) - 0.5) * 0.34; // Gently sloped umbrella leaf fan
  const tiltB = -0.18 + (hash2(seed, 3.7) - 0.5) * 0.32; // Slightly steeper cross-card for side volume
  out.push(
    buildLeafSprigCard(
      x,
      y,
      z,
      size,
      baseYaw,
      tiltA,
      (hash2(seed, 4.1) - 0.5) * 0.45,
      crownCenterY,
      crownHalfH,
      crownCenterX,
      crownCenterZ
    ),
    buildLeafSprigCard(
      x + (hash2(seed, 5.2) - 0.5) * 0.24,
      y + 0.12,
      z + (hash2(seed, 6.4) - 0.5) * 0.24,
      size * 0.92,
      baseYaw + Math.PI * 0.52,
      tiltB,
      (hash2(seed, 7.3) - 0.5) * 0.45,
      crownCenterY,
      crownHalfH,
      crownCenterX,
      crownCenterZ
    )
  );
}

/* ----------------------------------------------------------------------------
 *  SPECIES A: GRACEFUL SPREADING PHILIPPINE ACACIA / RAIN TREE (SAMANEA SAMAN)
 *  Slender sculpted trunk, visible spreading umbrella boughs & airy layered leaf canopy
 * -------------------------------------------------------------------------- */

export function createAcaciaTreeGeometries(): BroadleafTreeGeometries {
  const trunkParts: THREE.BufferGeometry[] = [];

  // Slender, dignified S-curved main trunk (grounded at -0.15, graceful 0.27 -> 0.15 taper!)
  trunkParts.push(
    buildOrganicBranchSegment(
      [
        new THREE.Vector3(0, -0.15, 0),
        new THREE.Vector3(0.06, 1.15, -0.04),
        new THREE.Vector3(-0.05, 2.35, 0.06),
        new THREE.Vector3(0.03, 3.55, 0.01),
      ],
      0.27,
      0.15,
      8,
      8,
      1.2
    )
  );

  // 5 Gracefully arching primary umbrella limbs reaching high & wide so dark structure peeks beneath leaves
  const boughs: [number, number, number, number][] = [
    // [azimuth, reach, topY, startY]
    [0.25, 2.45, 5.10, 2.75],
    [1.52, 2.25, 4.95, 2.95],
    [2.78, 2.55, 5.18, 2.68],
    [4.05, 2.30, 4.92, 2.90],
    [5.35, 2.15, 5.05, 3.05],
  ];

  const sprigParts: THREE.BufferGeometry[] = [];
  const crownCenterY = 5.35;
  const crownHalfH = 1.45;

  boughs.forEach(([az, reach, topY, startY], bi) => {
    const cx = Math.cos(az);
    const cz = Math.sin(az);
    const midX = cx * reach * 0.54;
    const midY = (startY + topY) * 0.54;
    const midZ = cz * reach * 0.54;
    const tipX = cx * reach;
    const tipZ = cz * reach;

    trunkParts.push(
      buildOrganicBranchSegment(
        [
          new THREE.Vector3(cx * 0.05, startY, cz * 0.05),
          new THREE.Vector3(midX, midY, midZ),
          new THREE.Vector3(tipX, topY, tipZ),
        ],
        0.115,
        0.038,
        5,
        6,
        3.7 + bi * 1.9
      )
    );

    // Two slender upward/outward secondary twigs fanning off each primary limb
    for (const side of [-1, 1]) {
      const subAz = az + side * 0.52;
      const sx = midX + Math.cos(subAz) * (0.95 + (bi % 2) * 0.22);
      const sy = topY + (side > 0 ? 0.55 : 0.22);
      const sz = midZ + Math.sin(subAz) * (0.95 + (bi % 2) * 0.22);
      trunkParts.push(
        buildOrganicBranchSegment(
          [
            new THREE.Vector3(midX, midY, midZ),
            new THREE.Vector3((midX + sx) * 0.52, (midY + sy) * 0.52, (midZ + sz) * 0.52),
            new THREE.Vector3(sx, sy, sz),
          ],
          0.062,
          0.024,
          3,
          5,
          7.1 + bi * 2 + side
        )
      );

      // Layered leafy bouquet seated cleanly at each secondary twig crown
      pushCrossedFoliageBouquet(
        sprigParts,
        sx * 1.06,
        sy + 0.18,
        sz * 1.06,
        1.95 + (bi % 2) * 0.22,
        100 + bi * 13 + side * 5,
        crownCenterY,
        crownHalfH
      );
    }

    // Outer sweeping umbrella leaf bouquet at each primary limb tip
    pushCrossedFoliageBouquet(
      sprigParts,
      tipX * 1.08,
      topY + 0.15,
      tipZ * 1.08,
      2.15 + (bi % 3) * 0.18,
      20 + bi * 17,
      crownCenterY,
      crownHalfH
    );
  });

  // 4 Grounded slender surface root spurs gripping the earth naturally
  for (let r = 0; r < 4; r++) {
    const ra = r * (Math.PI * 0.5) + 0.42 + (r % 2) * 0.18;
    trunkParts.push(
      buildOrganicBranchSegment(
        [
          new THREE.Vector3(Math.cos(ra) * 0.11, 0.55, Math.sin(ra) * 0.11),
          new THREE.Vector3(Math.cos(ra) * 0.38, 0.12, Math.sin(ra) * 0.38),
          new THREE.Vector3(Math.cos(ra) * 0.64, -0.14, Math.sin(ra) * 0.64),
        ],
        0.10,
        0.032,
        3,
        5,
        12.4 + r
      )
    );
  }

  const trunkGeo = safeMergeGeometries(trunkParts);

  // Compact flattened inner shadow pads tucked deep inside branch forks (zero fat-potato silhouette!)
  const lobeSpecs: [number, number, number, number, number, number, number][] = [
    [0.05, 5.45, -0.04, 1.32, 0.56, 1.26, 1.1],
    [1.35, 5.02, 0.42, 0.98, 0.44, 0.92, 2.3],
    [-1.32, 5.08, -0.45, 1.02, 0.46, 0.94, 4.9],
    [-0.38, 5.05, 1.24, 0.94, 0.44, 0.90, 3.7],
    [0.42, 4.98, -1.20, 0.92, 0.42, 0.88, 6.1],
  ];
  const canopyParts = lobeSpecs.map(([x, y, z, rx, ry, rz, seed]) =>
    buildSculptedFoliageLobe(x, y, z, rx, ry, rz, seed, crownCenterY, crownHalfH)
  );
  const canopyGeo = safeMergeGeometries(canopyParts);

  // Upper sunlit umbrella crown crest bouquets (6 crossed pairs = 12 cards) completing an airy dome skyline
  const crestPoints: [number, number, number, number][] = [
    [0.08, 6.28, -0.05, 2.25],
    [1.08, 6.05, 0.52, 2.02],
    [-1.12, 6.02, 0.48, 1.98],
    [0.45, 5.98, -1.10, 1.95],
    [-0.58, 6.08, -0.98, 1.92],
    [0.02, 5.75, 1.05, 1.88],
  ];
  crestPoints.forEach(([cx, cy, cz, sz], ci) => {
    pushCrossedFoliageBouquet(sprigParts, cx, cy, cz, sz, 240 + ci * 19, crownCenterY, crownHalfH);
  });

  // Total ~42 crossed cupped botanical leaf cards (with spherical dome normals!)
  const sprigGeo = safeMergeGeometries(sprigParts);

  return { trunkGeo, canopyGeo, sprigGeo };
}

/* ----------------------------------------------------------------------------
 *  SPECIES B: TALL STATELY PHILIPPINE MAHOGANY / NARRA FOREST TREE
 *  Slender vertical trunk, tiered ascending limbs & feathery layered spire crown
 * -------------------------------------------------------------------------- */

export function createMahoganyTreeGeometries(): BroadleafTreeGeometries {
  const trunkParts: THREE.BufferGeometry[] = [];

  // Tall, slender, subtly sinuous forest trunk (rBottom = 0.24 -> 0.10 over 5.3m)
  trunkParts.push(
    buildOrganicBranchSegment(
      [
        new THREE.Vector3(0, -0.15, 0),
        new THREE.Vector3(-0.05, 1.65, 0.04),
        new THREE.Vector3(0.05, 3.45, -0.03),
        new THREE.Vector3(-0.02, 5.30, 0.02),
      ],
      0.24,
      0.10,
      8,
      8,
      15.4
    )
  );

  // 6 Ascending tiered branches with airy vertical spacing
  const limbs: [number, number, number, number][] = [
    [0.22, 1.75, 4.95, 3.35],
    [1.38, 1.65, 5.35, 3.70],
    [2.52, 1.80, 5.15, 3.50],
    [3.68, 1.55, 5.80, 4.15],
    [4.75, 1.42, 6.25, 4.60],
    [5.72, 1.22, 6.68, 5.05],
  ];

  const sprigParts: THREE.BufferGeometry[] = [];
  const crownCenterY = 6.25;
  const crownHalfH = 2.15;

  limbs.forEach(([az, reach, topY, startY], li) => {
    const cx = Math.cos(az);
    const cz = Math.sin(az);
    const midX = cx * reach * 0.56;
    const midY = (startY + topY) * 0.52;
    const midZ = cz * reach * 0.56;
    const tipX = cx * reach;
    const tipZ = cz * reach;

    trunkParts.push(
      buildOrganicBranchSegment(
        [
          new THREE.Vector3(cx * 0.04, startY, cz * 0.04),
          new THREE.Vector3(midX, midY, midZ),
          new THREE.Vector3(tipX, topY, tipZ),
        ],
        0.10,
        0.032,
        4,
        6,
        20.2 + li * 1.7
      )
    );

    // Secondary ascending twig fork
    const subAz = az + (li % 2 === 0 ? 0.55 : -0.55);
    const sx = midX + Math.cos(subAz) * 0.85;
    const sy = topY + 0.45;
    const sz = midZ + Math.sin(subAz) * 0.85;
    trunkParts.push(
      buildOrganicBranchSegment(
        [
          new THREE.Vector3(midX, midY, midZ),
          new THREE.Vector3(sx, sy, sz),
        ],
        0.055,
        0.022,
        2,
        5,
        31.4 + li
      )
    );

    // Airy leafy bouquets at both primary limb tip & secondary ascending fork
    pushCrossedFoliageBouquet(
      sprigParts,
      tipX * 1.08,
      topY + 0.16,
      tipZ * 1.08,
      2.05 - li * 0.06,
      300 + li * 19,
      crownCenterY,
      crownHalfH
    );
    pushCrossedFoliageBouquet(
      sprigParts,
      sx * 1.06,
      sy + 0.14,
      sz * 1.06,
      1.78 - li * 0.04,
      380 + li * 17,
      crownCenterY,
      crownHalfH
    );
  });

  // 4 Slender flared surface roots
  for (let r = 0; r < 4; r++) {
    const ra = r * (Math.PI * 0.5) + 0.95;
    trunkParts.push(
      buildOrganicBranchSegment(
        [
          new THREE.Vector3(Math.cos(ra) * 0.10, 0.52, Math.sin(ra) * 0.10),
          new THREE.Vector3(Math.cos(ra) * 0.36, 0.10, Math.sin(ra) * 0.36),
          new THREE.Vector3(Math.cos(ra) * 0.58, -0.14, Math.sin(ra) * 0.58),
        ],
        0.09,
        0.028,
        3,
        5,
        28.1 + r
      )
    );
  }

  const trunkGeo = safeMergeGeometries(trunkParts);

  // Compact slender vertical inner shadow core (zero bulky broccoli look!)
  const lobeSpecs: [number, number, number, number, number, number, number][] = [
    [0.0, 5.45, 0.0, 1.08, 0.72, 1.04, 11.2],
    [0.72, 5.92, -0.45, 0.86, 0.58, 0.84, 16.4],
    [-0.68, 6.18, 0.44, 0.88, 0.60, 0.84, 17.7],
    [0.06, 7.12, -0.04, 0.76, 0.66, 0.74, 19.0],
  ];
  const canopyParts = lobeSpecs.map(([x, y, z, rx, ry, rz, seed]) =>
    buildSculptedFoliageLobe(x, y, z, rx, ry, rz, seed, crownCenterY, crownHalfH)
  );
  const canopyGeo = safeMergeGeometries(canopyParts);

  // Apical sunlit spire leaf bouquets (5 crossed pairs = 10 cards) crowning the top cleanly
  const spirePts: [number, number, number, number][] = [
    [0.05, 7.82, -0.04, 1.85],
    [0.72, 7.22, 0.38, 1.78],
    [-0.68, 7.28, -0.35, 1.75],
    [0.28, 6.72, -0.82, 1.82],
    [-0.36, 6.65, 0.78, 1.80],
  ];
  spirePts.forEach(([sx, sy, sz, size], si) => {
    pushCrossedFoliageBouquet(sprigParts, sx, sy, sz, size, 480 + si * 23, crownCenterY, crownHalfH);
  });

  const sprigGeo = safeMergeGeometries(sprigParts);

  return { trunkGeo, canopyGeo, sprigGeo };
}

/* ----------------------------------------------------------------------------
 *  SPECIES C: REALISTIC TROPICAL COCONUT PALM
 *  Curved ringed trunk + flared base + crownshaft + coconuts + 13 arched feathered fronds
 * -------------------------------------------------------------------------- */

function buildArchedPalmFrond(
  length: number,
  width: number,
  startPitch: number,
  droopAmount: number,
  yaw: number,
  originX: number,
  originY: number,
  originZ: number
): THREE.BufferGeometry {
  // 5-segment arched V-folded palm frond ribbon (left half + right half along central rachis)
  const segs = 5;
  const cols = 3; // left edge, central rachis, right edge
  const vertCount = (segs + 1) * cols;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  let vi = 0;
  let ui = 0;
  let ci = 0;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs; // 0 = base at crownshaft, 1 = drooping frond tip
    // Natural parabolic palm arch: rises at startPitch, droops gracefully under gravity
    const rDist = t * length;
    const archY = Math.sin(startPitch) * rDist - droopAmount * t * t * length * 0.52;
    const archFwd = Math.cos(startPitch) * rDist * (1.0 - t * 0.08);
    // V-fold width profile: narrow petiole at base, broad center, tapering tip
    const halfW = width * 0.5 * (0.28 + 0.72 * Math.sin(Math.pow(t, 0.75) * Math.PI * 0.94));
    const vDrop = halfW * 0.24; // Subtle natural downward V-fold of leaflets from rachis

    // Baked frond shading: deeper emerald near crownshaft, fresher sunlit green along arch
    const ao = 0.62 + t * 0.44;

    for (let c = 0; c < cols; c++) {
      const side = c - 1; // -1, 0, +1
      const localX = archFwd;
      const localY = archY - Math.abs(side) * vDrop;
      const localZ = side * halfW;

      const wx = originX + localX * cosY - localZ * sinY;
      const wy = originY + localY;
      const wz = originZ + localX * sinY + localZ * cosY;

      positions[vi++] = wx;
      positions[vi++] = wy;
      positions[vi++] = wz;

      // U = 0..1 across leaflets, V = 0 (base) -> 1 (tip) matching palmFrondMap
      uvs[ui++] = c * 0.5;
      uvs[ui++] = t;

      const edgeShade = side === 0 ? 1.04 : 0.94;
      colors[ci++] = THREE.MathUtils.clamp(ao * edgeShade * 0.92, 0.42, 1.2);
      colors[ci++] = THREE.MathUtils.clamp(ao * edgeShade * 1.06, 0.52, 1.26);
      colors[ci++] = THREE.MathUtils.clamp(ao * edgeShade * 0.84, 0.38, 1.05);
    }
  }

  for (let i = 0; i < segs; i++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = i * cols + c;
      const b = (i + 1) * cols + c;
      const d = (i + 1) * cols + (c + 1);
      const e = i * cols + (c + 1);
      indices.push(a, e, b);
      indices.push(b, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createRealisticPalmGeometries(
  height = 6.2,
  leanX = 0.65
): PalmTreeGeometries {
  const trunkParts: THREE.BufferGeometry[] = [];

  // Smoothly curved, subtly ringed coconut palm trunk grounded cleanly into earth (-0.15)
  const curvePts = [
    new THREE.Vector3(0, -0.15, 0),
    new THREE.Vector3(leanX * 0.16, height * 0.25, 0.04),
    new THREE.Vector3(leanX * 0.48, height * 0.55, -0.05),
    new THREE.Vector3(leanX * 0.82, height * 0.82, 0.02),
    new THREE.Vector3(leanX, height, 0),
  ];
  trunkParts.push(buildOrganicBranchSegment(curvePts, 0.28, 0.13, 10, 8, 4.2));

  // Fibrous bulbous crownshaft collar beneath fronds
  const shaft = new THREE.CylinderGeometry(0.19, 0.14, 0.56, 7);
  shaft.translate(leanX, height - 0.12, 0);
  trunkParts.push(shaft);

  // Cluster of 5 tropical coconuts nestled directly beneath the crown fronds
  for (let c = 0; c < 5; c++) {
    const ca = (c / 5) * Math.PI * 2 + 0.4;
    const nut = new THREE.IcosahedronGeometry(0.145, 1);
    nut.scale(0.92, 1.15, 0.92);
    nut.translate(leanX + Math.cos(ca) * 0.22, height - 0.18 - (c % 2) * 0.08, Math.sin(ca) * 0.22);
    trunkParts.push(nut);
  }

  const trunkGeo = safeMergeGeometries(trunkParts);

  // 13 Gracefully arching feathered pinnate palm fronds across 3 natural botanical tiers
  const frondParts: THREE.BufferGeometry[] = [];
  const crownY = height + 0.05;

  // Tier 1: 4 young upright inner fronds catching moonlight
  for (let i = 0; i < 4; i++) {
    const yaw = (i / 4) * Math.PI * 2 + 0.35;
    frondParts.push(buildArchedPalmFrond(2.25, 1.05, 0.92, 0.62, yaw, leanX, crownY + 0.08, 0));
  }
  // Tier 2: 5 grand sweeping mid-canopy fronds
  for (let i = 0; i < 5; i++) {
    const yaw = (i / 5) * Math.PI * 2 + 0.12;
    frondParts.push(buildArchedPalmFrond(3.15, 1.38, 0.46, 0.88, yaw, leanX, crownY, 0));
  }
  // Tier 3: 4 lower drooping mature fronds
  for (let i = 0; i < 4; i++) {
    const yaw = (i / 4) * Math.PI * 2 + 0.78;
    frondParts.push(buildArchedPalmFrond(2.85, 1.28, 0.12, 1.05, yaw, leanX, crownY - 0.08, 0));
  }

  const crownGeo = safeMergeGeometries(frondParts);
  return { trunkGeo, crownGeo, crownHeight: height };
}
