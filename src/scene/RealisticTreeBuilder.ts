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

  // 1. Furrowed Tropical Narra / Acacia Bark (Albedo + Bump)
  const bw = 256;
  const bh = 256;
  const barkC = document.createElement('canvas');
  barkC.width = bw;
  barkC.height = bh;
  const bCtx = barkC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = bw;
  bumpC.height = bh;
  const bpCtx = bumpC.getContext('2d')!;

  bCtx.fillStyle = '#473324';
  bCtx.fillRect(0, 0, bw, bh);
  bpCtx.fillStyle = '#707070';
  bpCtx.fillRect(0, 0, bw, bh);

  // Organic vertical bark ridges & deep fissures
  for (let i = 0; i < 95; i++) {
    const rx = hash2(i, 1.3) * bw;
    const rw = 2 + hash2(i, 2.7) * 7.5;
    const isFissure = i % 3 === 0;
    const tone = Math.floor(hash2(i, 4.1) * 26);

    bCtx.strokeStyle = isFissure
      ? `rgb(${28 + tone * 0.4}, ${19 + tone * 0.3}, ${14 + tone * 0.2})`
      : `rgb(${78 + tone}, ${57 + Math.floor(tone * 0.72)}, ${40 + Math.floor(tone * 0.5)})`;
    bCtx.lineWidth = rw;
    bCtx.lineCap = 'round';

    bpCtx.strokeStyle = isFissure ? 'rgb(28,28,28)' : `rgb(${155 + tone * 2},${155 + tone * 2},${155 + tone * 2})`;
    bpCtx.lineWidth = rw;
    bpCtx.lineCap = 'round';

    const drawRidge = (ctx: CanvasRenderingContext2D, ox: number) => {
      ctx.beginPath();
      ctx.moveTo(rx + ox, 0);
      for (let y = 16; y <= bh; y += 24) {
        const wobble = Math.sin(y * 0.045 + i * 1.9) * 5.2 + (hash2(i, y) - 0.5) * 3.0;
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

  // Subtle tropical moss & lichen flecks
  for (let m = 0; m < 65; m++) {
    const mx = hash2(m, 9.1) * bw;
    const my = hash2(m, 11.4) * bh;
    const mr = 2.5 + hash2(m, 13.7) * 5.5;
    bCtx.fillStyle = m % 2 === 0 ? 'rgba(46, 76, 40, 0.34)' : 'rgba(110, 96, 78, 0.22)';
    bCtx.beginPath();
    bCtx.ellipse(mx, my, mr * 0.7, mr * 1.4, 0, 0, Math.PI * 2);
    bCtx.fill();
  }

  const broadleafMap = new THREE.CanvasTexture(barkC);
  broadleafMap.wrapS = broadleafMap.wrapT = THREE.RepeatWrapping;
  broadleafMap.repeat.set(2, 3);
  broadleafMap.colorSpace = THREE.SRGBColorSpace;
  broadleafMap.anisotropy = Math.min(4, maxAniso);

  const broadleafBump = new THREE.CanvasTexture(bumpC);
  broadleafBump.wrapS = broadleafBump.wrapT = THREE.RepeatWrapping;
  broadleafBump.repeat.set(2, 3);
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

  // 1. Seamless Botanical Leaf-Mass Texture + Bump (replaces flat low-poly facets on crowns!)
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

  // Deep shaded canopy interior base (neutral-tinted so instanceColor controls exact foliage hue)
  vCtx.fillStyle = '#3b4a3c';
  vCtx.fillRect(0, 0, lw, lh);
  vbCtx.fillStyle = '#282828';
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
    ctx.quadraticCurveTo(0, -ry * 1.15, rx, 0);
    ctx.quadraticCurveTo(0, ry * 1.15, -rx, 0);
    ctx.closePath();
    ctx.fill();
    if (veinColor) {
      ctx.strokeStyle = veinColor;
      ctx.lineWidth = Math.max(0.8, ry * 0.14);
      ctx.beginPath();
      ctx.moveTo(-rx * 0.8, 0);
      ctx.lineTo(rx * 0.78, 0);
      ctx.stroke();
    }
    ctx.restore();
  };

  // Paint 440 layered overlapping leaves in 3 depth tiers (shadow -> mid -> bright top tips)
  // Using bright neutral-green luminance values (130..245) so instanceColor tints them cleanly!
  for (let tier = 0; tier < 3; tier++) {
    const count = tier === 0 ? 150 : tier === 1 ? 160 : 130;
    for (let i = 0; i < count; i++) {
      const seed = tier * 500 + i;
      const x = hash2(seed, 1.7) * lw;
      const y = hash2(seed, 2.9) * lh;
      const rx = (11 + hash2(seed, 3.5) * 14) * (1.08 - tier * 0.12);
      const ry = rx * (0.42 + hash2(seed, 4.8) * 0.18);
      const rot = hash2(seed, 5.4) * Math.PI * 2;
      const jitter = hash2(seed, 6.2);

      const baseLum = tier === 0 ? 115 + jitter * 35 : tier === 1 ? 168 + jitter * 42 : 212 + jitter * 38;
      const r = Math.min(255, Math.round(baseLum * (0.88 + jitter * 0.12)));
      const g = Math.min(255, Math.round(baseLum * 1.04));
      const b = Math.min(255, Math.round(baseLum * 0.86));
      const fill = `rgb(${r},${g},${b})`;
      const vein = tier === 2 ? `rgba(255,255,230,0.28)` : undefined;

      const bumpVal = Math.min(255, Math.round(70 + tier * 72 + jitter * 45));
      const bFill = `rgb(${bumpVal},${bumpVal},${bumpVal})`;

      // Tile cleanly across edges for seamless wrapping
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
  leafVolumeMap.repeat.set(2.4, 2.4);
  leafVolumeMap.colorSpace = THREE.SRGBColorSpace;
  leafVolumeMap.anisotropy = Math.min(4, maxAniso);

  const leafVolumeBump = new THREE.CanvasTexture(volB);
  leafVolumeBump.wrapS = leafVolumeBump.wrapT = THREE.RepeatWrapping;
  leafVolumeBump.repeat.set(2.4, 2.4);
  leafVolumeBump.anisotropy = Math.min(4, maxAniso);

  // 2. Alpha-Tested Outer Leaf-Sprig Card Texture (512x512) for Crisp Leafy Silhouette Edges
  const spC = document.createElement('canvas');
  spC.width = 512;
  spC.height = 512;
  const sCtx = spC.getContext('2d')!;
  sCtx.clearRect(0, 0, 512, 512);

  // Subtle dark woody central twig
  sCtx.strokeStyle = '#5c4632';
  sCtx.lineWidth = 7;
  sCtx.lineCap = 'round';
  sCtx.beginPath();
  sCtx.moveTo(256, 470);
  sCtx.quadraticCurveTo(250, 310, 258, 120);
  sCtx.stroke();
  // Lateral twiglets
  sCtx.lineWidth = 4.5;
  const twigBranches: [number, number, number, number][] = [
    [255, 370, 145, 290],
    [255, 355, 368, 275],
    [254, 260, 130, 180],
    [256, 248, 385, 175],
    [256, 175, 175, 100],
    [257, 170, 342, 95],
  ];
  twigBranches.forEach(([x0, y0, x1, y1]) => {
    sCtx.beginPath();
    sCtx.moveTo(x0, y0);
    sCtx.lineTo(x1, y1);
    sCtx.stroke();
  });

  // 42 crisp individual radiating tropical leaves forming an airy natural bouquet silhouette
  const sprigLeaves: [number, number, number, number, number, number][] = [];
  // Inner dense leaf cluster
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + hash2(i, 21.1) * 0.25;
    const rad = 36 + hash2(i, 22.3) * 95;
    const lx = 256 + Math.cos(a) * rad * 1.05;
    const ly = 248 + Math.sin(a) * rad * 1.02;
    const rx = 44 + hash2(i, 23.7) * 24;
    const ry = rx * 0.48;
    const lum = 155 + hash2(i, 24.9) * 55;
    sprigLeaves.push([lx, ly, rx, ry, a + (hash2(i, 25.4) - 0.5) * 0.55, lum]);
  }
  // Outer silhouette-breaking serrated leaves
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + 0.14;
    const rad = 115 + hash2(i, 31.1) * 68;
    const lx = 256 + Math.cos(a) * rad * 1.04;
    const ly = 244 + Math.sin(a) * rad * 1.06;
    const rx = 38 + hash2(i, 32.5) * 24;
    const ry = rx * 0.44;
    const lum = 195 + hash2(i, 33.8) * 52;
    sprigLeaves.push([lx, ly, rx, ry, a + (hash2(i, 34.2) - 0.5) * 0.42, lum]);
  }
  // Top crown center filler leaves
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const lx = 256 + Math.cos(a) * 28;
    const ly = 235 + Math.sin(a) * 32;
    sprigLeaves.push([lx, ly, 46, 23, a + 0.3, 218 + (i % 3) * 12]);
  }

  sprigLeaves.forEach(([lx, ly, rx, ry, rot, lum]) => {
    const r = Math.min(255, Math.round(lum * 0.9));
    const g = Math.min(255, Math.round(lum * 1.05));
    const b = Math.min(255, Math.round(lum * 0.85));
    drawSingleLeaf(sCtx, lx, ly, rx, ry, rot, `rgb(${r},${g},${b})`, 'rgba(248,255,220,0.34)');
  });

  const leafSprigMap = new THREE.CanvasTexture(spC);
  leafSprigMap.colorSpace = THREE.SRGBColorSpace;
  leafSprigMap.anisotropy = Math.min(4, maxAniso);

  // 3. Feathered Pinnate Tropical Palm Frond Texture (512x512, alpha-tested)
  // U runs width across leaflets (0..1), V runs base (0) to frond tip (1)
  const pfC = document.createElement('canvas');
  pfC.width = 512;
  pfC.height = 512;
  const fCtx = pfC.getContext('2d')!;
  fCtx.clearRect(0, 0, 512, 512);

  // Central arching woody-green rachis spine (bottom y=506 -> tip y=14)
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

  // 34 pairs of slender, curved pinnate palm leaflets along both sides of the rachis
  const pairs = 34;
  for (let p = 0; p < pairs; p++) {
    const t = p / (pairs - 1); // 0 = base, 1 = tip
    const py = 486 - t * 458;
    // Envelope width: narrow at petiole base, widest in mid-frond, graceful pointed taper at tip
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

      // Subtle central leaflet highlight rib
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
function buildOrganicBranchSegment(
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

    // Natural root flare near bottom if base is near y=0
    const rootFlare = P.y < 0.75 ? Math.pow(Math.max(0, 1 - P.y / 0.75), 2.0) * 0.42 : 0;
    const baseR = THREE.MathUtils.lerp(rBottom, rTop, Math.pow(t, 0.82)) * (1 + rootFlare);

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      // Buttress flute ridges near root collar + gentle bark irregularity
      const rootFlute = rootFlare > 0.01 ? Math.sin(theta * 4 + wobbleSeed) * rootFlare * 0.24 : 0;
      const gnarl = 1 + rootFlute + Math.sin(theta * 3 + t * 5 + wobbleSeed) * 0.055;
      const rad = baseR * gnarl;

      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      positions[vi++] = P.x + rad * (cosT * N.x + sinT * B.x);
      positions[vi++] = P.y + rad * (cosT * N.y + sinT * B.y);
      positions[vi++] = P.z + rad * (cosT * N.z + sinT * B.z);

      uvs[ui++] = u;
      uvs[ui++] = t * 1.6;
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

/** Builds an organically sculpted foliage lobe with multi-frequency vertex noise & baked AO vertex colors */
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
  const g = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);

    // Multi-frequency organic botanical billow displacement (zero spherical look!)
    const n1 = Math.sin(nx * 3.1 + seed) * Math.cos(ny * 2.7 - seed * 0.7) * Math.sin(nz * 3.3 + seed * 1.3);
    const n2 = Math.sin((nx + nz) * 5.4 + seed * 2.1) * Math.cos(ny * 4.8 + seed);
    // Flatten underside slightly like real tropical umbrella boughs
    const undersideFlat = ny < -0.15 ? 0.84 : 1.0;
    const disp = 1.0 + n1 * 0.2 + n2 * 0.09;

    const vx = cx + nx * rx * disp;
    const vy = cy + ny * ry * disp * undersideFlat;
    const vz = cz + nz * rz * disp;
    pos.setXYZ(i, vx, vy, vz);

    // Baked Canopy Ambient Occlusion + Moonlight/Twilight Top-Rim Gradient
    const localHeightT = THREE.MathUtils.clamp((vy - (crownCenterY - crownHalfH)) / (crownHalfH * 2), 0, 1);
    const radialDist = Math.hypot(vx, vz);
    const outerBoost = THREE.MathUtils.clamp(radialDist * 0.08, 0, 0.2);
    const lobeBottomShade = THREE.MathUtils.clamp(ny * 0.45 + 0.55, 0, 1);
    const ao = 0.42 + localHeightT * 0.48 + lobeBottomShade * 0.24 + outerBoost;

    // Slight cool-deep shade underneath, warm luminous emerald-olive on upper leaf tips
    colors[i * 3 + 0] = THREE.MathUtils.clamp(ao * (0.86 + localHeightT * 0.22), 0.28, 1.24);
    colors[i * 3 + 1] = THREE.MathUtils.clamp(ao * (0.98 + localHeightT * 0.14), 0.36, 1.28);
    colors[i * 3 + 2] = THREE.MathUtils.clamp(ao * (0.94 - localHeightT * 0.08), 0.34, 1.12);
  }

  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/** Builds an angled curved outer leaf-sprig card with baked crown AO vertex colors */
function buildLeafSprigCard(
  x: number,
  y: number,
  z: number,
  size: number,
  yaw: number,
  pitch: number,
  roll: number,
  crownCenterY: number,
  crownHalfH: number
): THREE.BufferGeometry {
  // 2x2 subdivided gently cupped leaf bouquet quad (4 triangles) for volumetric curvature
  const g = new THREE.PlaneGeometry(size, size, 2, 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const dist = Math.hypot(px, py) / (size * 0.72);
    pos.setZ(i, -dist * dist * size * 0.14);
  }

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);

  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const vy = pos.getY(i);
    const hT = THREE.MathUtils.clamp((vy - (crownCenterY - crownHalfH)) / (crownHalfH * 2), 0, 1);
    const ao = 0.62 + hT * 0.56;
    colors[i * 3 + 0] = THREE.MathUtils.clamp(ao * (0.9 + hT * 0.18), 0.45, 1.26);
    colors[i * 3 + 1] = THREE.MathUtils.clamp(ao * 1.05, 0.55, 1.3);
    colors[i * 3 + 2] = THREE.MathUtils.clamp(ao * (0.92 - hT * 0.08), 0.45, 1.1);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/* ----------------------------------------------------------------------------
 *  SPECIES A: SPREADING TROPICAL ACACIA / RAIN TREE (NARRA)
 *  Wide natural boughs, flared roots, multi-lobe sculpted canopy + leafy edge sprigs
 * -------------------------------------------------------------------------- */

export function createAcaciaTreeGeometries(): BroadleafTreeGeometries {
  const trunkParts: THREE.BufferGeometry[] = [];

  // Organic slightly S-curved main trunk grounded slightly below y=0 (-0.15) with buttress root flare
  trunkParts.push(
    buildOrganicBranchSegment(
      [
        new THREE.Vector3(0, -0.15, 0),
        new THREE.Vector3(0.08, 0.95, -0.05),
        new THREE.Vector3(-0.06, 2.05, 0.08),
        new THREE.Vector3(0.05, 3.05, 0.02),
      ],
      0.42,
      0.24,
      7,
      8,
      1.2
    )
  );

  // 4 Primary spreading boughs reaching out into the asymmetric tropical umbrella crown
  const boughs: [number, number, number, number][] = [
    // [azimuth, reach, topY, startY]
    [0.35, 1.75, 4.45, 2.45],
    [1.92, 1.55, 4.3, 2.55],
    [3.55, 1.85, 4.5, 2.35],
    [5.05, 1.48, 4.2, 2.6],
  ];
  boughs.forEach(([az, reach, topY, startY], bi) => {
    const cx = Math.cos(az);
    const cz = Math.sin(az);
    trunkParts.push(
      buildOrganicBranchSegment(
        [
          new THREE.Vector3(cx * 0.06, startY, cz * 0.06),
          new THREE.Vector3(cx * reach * 0.55, (startY + topY) * 0.52, cz * reach * 0.55),
          new THREE.Vector3(cx * reach, topY, cz * reach),
        ],
        0.18,
        0.065,
        4,
        6,
        3.7 + bi * 1.9
      )
    );
    // Secondary upward fork twig
    const subAz = az + (bi % 2 === 0 ? 0.58 : -0.58);
    trunkParts.push(
      buildOrganicBranchSegment(
        [
          new THREE.Vector3(cx * reach * 0.52, (startY + topY) * 0.5, cz * reach * 0.52),
          new THREE.Vector3(
            cx * reach * 0.68 + Math.cos(subAz) * 0.72,
            topY + 0.35,
            cz * reach * 0.68 + Math.sin(subAz) * 0.72
          ),
        ],
        0.1,
        0.045,
        2,
        5,
        7.1 + bi
      )
    );
  });

  // 3 Grounded surface root spurs gripping the earth
  for (let r = 0; r < 3; r++) {
    const ra = r * 2.12 + 0.45;
    trunkParts.push(
      buildOrganicBranchSegment(
        [
          new THREE.Vector3(Math.cos(ra) * 0.16, 0.55, Math.sin(ra) * 0.16),
          new THREE.Vector3(Math.cos(ra) * 0.52, 0.12, Math.sin(ra) * 0.52),
          new THREE.Vector3(Math.cos(ra) * 0.82, -0.14, Math.sin(ra) * 0.82),
        ],
        0.16,
        0.055,
        3,
        5,
        12.4 + r
      )
    );
  }

  const trunkGeo = safeMergeGeometries(trunkParts);

  // Sculpted 7-lobe asymmetric umbrella foliage canopy
  const crownCenterY = 4.65;
  const crownHalfH = 1.65;
  const lobeSpecs: [number, number, number, number, number, number, number][] = [
    // [x, y, z, rx, ry, rz, seed]
    [0.05, 4.95, -0.05, 1.95, 1.28, 1.85, 1.1], // Central high crown
    [1.62, 4.35, 0.58, 1.52, 0.96, 1.42, 2.3],  // East spreading bough
    [-0.55, 4.42, 1.48, 1.46, 0.94, 1.38, 3.7], // South spreading bough
    [-1.68, 4.48, -0.62, 1.56, 0.98, 1.44, 4.9],// West spreading bough
    [0.52, 4.28, -1.45, 1.42, 0.92, 1.36, 6.1], // North spreading bough
    [0.72, 5.55, -0.42, 1.28, 0.88, 1.22, 7.4], // Upper sunlit tuft A
    [-0.78, 5.42, 0.48, 1.18, 0.82, 1.16, 8.8], // Upper sunlit tuft B
  ];
  const canopyParts = lobeSpecs.map(([x, y, z, rx, ry, rz, seed]) =>
    buildSculptedFoliageLobe(x, y, z, rx, ry, rz, seed, crownCenterY, crownHalfH)
  );
  const canopyGeo = safeMergeGeometries(canopyParts);

  // 14 Outer alpha-tested leaf-sprig cards breaking the crown silhouette into real leaves
  const sprigParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.18;
    const rad = 2.35 + (i % 3) * 0.28;
    const sy = 4.15 + (i % 2) * 0.62;
    const sx = Math.cos(a) * rad;
    const sz = Math.sin(a) * rad;
    const cardSize = 1.75 + (i % 3) * 0.24;
    // Outward-facing leafy fringe card + subtle pitch tilt
    sprigParts.push(
      buildLeafSprigCard(sx, sy, sz, cardSize, -a + Math.PI * 0.5, -0.25 + (i % 3) * 0.16, (i % 2 ? 0.2 : -0.2), crownCenterY, crownHalfH)
    );
  }
  // 4 Upper crown-crest leafy tufts breaking the top skyline
  for (let t = 0; t < 4; t++) {
    const a = (t / 4) * Math.PI * 2 + 0.5;
    sprigParts.push(
      buildLeafSprigCard(
        Math.cos(a) * 1.1,
        5.85 + (t % 2) * 0.25,
        Math.sin(a) * 1.1,
        1.7,
        a,
        -0.55,
        0.25,
        crownCenterY,
        crownHalfH
      )
    );
  }
  const sprigGeo = safeMergeGeometries(sprigParts);

  return { trunkGeo, canopyGeo, sprigGeo };
}

/* ----------------------------------------------------------------------------
 *  SPECIES B: TALL LAYERED TROPICAL MAHOGANY / FOREST TREE
 *  Taller stately trunk, ascending multi-tier canopy for natural forest diversity
 * -------------------------------------------------------------------------- */

export function createMahoganyTreeGeometries(): BroadleafTreeGeometries {
  const trunkParts: THREE.BufferGeometry[] = [];

  trunkParts.push(
    buildOrganicBranchSegment(
      [
        new THREE.Vector3(0, -0.15, 0),
        new THREE.Vector3(-0.06, 1.35, 0.05),
        new THREE.Vector3(0.05, 2.85, -0.04),
        new THREE.Vector3(-0.02, 4.35, 0.02),
      ],
      0.38,
      0.16,
      8,
      8,
      15.4
    )
  );

  // 5 Ascending tiered branches
  const limbs: [number, number, number, number][] = [
    [0.2, 1.35, 4.25, 2.65],
    [1.55, 1.3, 4.55, 2.95],
    [2.85, 1.4, 4.4, 2.8],
    [4.15, 1.25, 4.9, 3.25],
    [5.4, 1.15, 5.2, 3.55],
  ];
  limbs.forEach(([az, reach, topY, startY], li) => {
    const cx = Math.cos(az);
    const cz = Math.sin(az);
    trunkParts.push(
      buildOrganicBranchSegment(
        [
          new THREE.Vector3(cx * 0.05, startY, cz * 0.05),
          new THREE.Vector3(cx * reach * 0.55, (startY + topY) * 0.5, cz * reach * 0.55),
          new THREE.Vector3(cx * reach, topY, cz * reach),
        ],
        0.15,
        0.055,
        3,
        6,
        20.2 + li * 1.7
      )
    );
  });

  // 3 Flared root spurs
  for (let r = 0; r < 3; r++) {
    const ra = r * 2.09 + 1.05;
    trunkParts.push(
      buildOrganicBranchSegment(
        [
          new THREE.Vector3(Math.cos(ra) * 0.14, 0.52, Math.sin(ra) * 0.14),
          new THREE.Vector3(Math.cos(ra) * 0.48, 0.1, Math.sin(ra) * 0.48),
          new THREE.Vector3(Math.cos(ra) * 0.74, -0.14, Math.sin(ra) * 0.74),
        ],
        0.14,
        0.05,
        3,
        5,
        28.1 + r
      )
    );
  }

  const trunkGeo = safeMergeGeometries(trunkParts);

  const crownCenterY = 5.45;
  const crownHalfH = 2.05;
  const lobeSpecs: [number, number, number, number, number, number, number][] = [
    [0.0, 5.1, 0.0, 1.75, 1.35, 1.72, 11.2],   // Lower-mid core
    [1.35, 4.55, 0.42, 1.28, 0.92, 1.25, 12.5], // Lower tier E
    [-1.25, 4.65, 0.65, 1.32, 0.94, 1.26, 13.8],// Lower tier SW
    [-0.25, 4.62, -1.32, 1.26, 0.92, 1.24, 15.1],// Lower tier N
    [0.78, 5.85, -0.58, 1.22, 0.95, 1.18, 16.4],// Mid-upper NE
    [-0.72, 5.95, 0.48, 1.24, 0.96, 1.2, 17.7], // Mid-upper SW
    [0.08, 6.82, -0.06, 1.18, 1.02, 1.14, 19.0],// High apical spire crown
  ];
  const canopyParts = lobeSpecs.map(([x, y, z, rx, ry, rz, seed]) =>
    buildSculptedFoliageLobe(x, y, z, rx, ry, rz, seed, crownCenterY, crownHalfH)
  );
  const canopyGeo = safeMergeGeometries(canopyParts);

  const sprigParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    const tierUp = i % 3;
    const rad = 1.98 - tierUp * 0.34;
    const sy = 4.45 + tierUp * 1.05;
    sprigParts.push(
      buildLeafSprigCard(
        Math.cos(a) * rad,
        sy,
        Math.sin(a) * rad,
        1.65,
        -a + Math.PI * 0.5,
        -0.32,
        i % 2 ? 0.18 : -0.18,
        crownCenterY,
        crownHalfH
      )
    );
  }
  for (let t = 0; t < 3; t++) {
    const a = (t / 3) * Math.PI * 2 + 0.7;
    sprigParts.push(
      buildLeafSprigCard(
        Math.cos(a) * 0.65,
        7.25,
        Math.sin(a) * 0.65,
        1.5,
        a,
        -0.45,
        0.2,
        crownCenterY,
        crownHalfH
      )
    );
  }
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
