import * as THREE from 'three';

/* ============================================================================
 *  PURE 2D SIMPLEX NOISE + MULTI-OCTAVE fBM TERRAIN ENGINE
 *  Deterministic, zero-allocation height & biome evaluation for the 256x256
 *  Tandang Mythos terrain mesh while preserving flat park plazas, walkways,
 *  Takilya forecourt, parking zones, and SLEX highway corridors.
 * ============================================================================ */

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;

const GRAD2: ReadonlyArray<readonly [number, number]> = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

// Deterministic permutation table (seeded for San Pedro, Laguna terrain)
const PERM = new Uint8Array(512);
const PERM_MOD8 = new Uint8Array(512);
(function initPermutation() {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  let seed = 133791;
  for (let i = 255; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  for (let i = 0; i < 512; i++) {
    PERM[i] = p[i & 255];
    PERM_MOD8[i] = PERM[i] & 7;
  }
})();

/**
 * Deterministic 2D Simplex noise returning values in approximately [-1, 1].
 */
export function simplex2D(xin: number, yin: number): number {
  const s = (xin + yin) * F2;
  const i = Math.floor(xin + s);
  const j = Math.floor(yin + s);
  const t = (i + j) * G2;
  const X0 = i - t;
  const Y0 = j - t;
  const x0 = xin - X0;
  const y0 = yin - Y0;

  let i1 = 0;
  let j1 = 1;
  if (x0 > y0) {
    i1 = 1;
    j1 = 0;
  }

  const x1 = x0 - i1 + G2;
  const y1 = y0 - j1 + G2;
  const x2 = x0 - 1 + 2 * G2;
  const y2 = y0 - 1 + 2 * G2;

  const ii = i & 255;
  const jj = j & 255;

  let n0 = 0;
  let t0 = 0.5 - x0 * x0 - y0 * y0;
  if (t0 >= 0) {
    const g0 = GRAD2[PERM_MOD8[ii + PERM[jj]]];
    t0 *= t0;
    n0 = t0 * t0 * (g0[0] * x0 + g0[1] * y0);
  }

  let n1 = 0;
  let t1 = 0.5 - x1 * x1 - y1 * y1;
  if (t1 >= 0) {
    const g1 = GRAD2[PERM_MOD8[ii + i1 + PERM[jj + j1]]];
    t1 *= t1;
    n1 = t1 * t1 * (g1[0] * x1 + g1[1] * y1);
  }

  let n2 = 0;
  let t2 = 0.5 - x2 * x2 - y2 * y2;
  if (t2 >= 0) {
    const g2 = GRAD2[PERM_MOD8[ii + 1 + PERM[jj + 1]]];
    t2 *= t2;
    n2 = t2 * t2 * (g2[0] * x2 + g2[1] * y2);
  }

  // Scaled to roughly [-1, 1]
  return Math.max(-1, Math.min(1, 70 * (n0 + n1 + n2)));
}

/**
 * Multi-octave fractional Brownian motion built on 2D Simplex noise.
 * Returns normalized values in [-1, 1].
 */
export function fbm2D(
  x: number,
  y: number,
  octaves = 4,
  persistence = 0.5,
  lacunarity = 2.02
): number {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += simplex2D(x * freq, y * freq) * amp;
    norm += amp;
    amp *= persistence;
    freq *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}

/**
 * Ridged multifractal noise for distant Sierra Madre / Laguna volcanic ridges.
 */
export function ridgedFbm2D(x: number, y: number, octaves = 3): number {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const n = 1 - Math.abs(simplex2D(x * freq, y * freq));
    sum += n * n * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.05;
  }
  return norm > 0 ? sum / norm : 0;
}

export interface DiwataCorridorSample {
  dist: number;
  width: number;
  floorY: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes realistic Simplex/Perlin-displaced terrain height at world (x, z)
 * while keeping all park plazas, ride pads, Takilya forecourt, parking lots,
 * and SLEX highway corridors level so no layout or collision boundaries shift.
 */
export function computeTerrainHeight(
  x: number,
  z: number,
  urbanFactor: number,
  diwataSample: DiwataCorridorSample | null
): number {
  let h = 0;
  const d = Math.hypot(x / 70, (z - 2) / 58);

  // Smooth rolling Laguna hills outside the park footprint (Simplex fBM + ridged peaks)
  if (d > 0.92 && urbanFactor > 0.001) {
    const edgeBlend = smoothstep(0.92, 1.38, d);
    const broadHills = fbm2D(x * 0.0115 + 3.1, z * 0.0115 - 1.7, 4, 0.52, 2.04);
    const medUndulation = fbm2D(x * 0.032 - 5.4, z * 0.032 + 2.8, 3, 0.48, 2.1);
    const farRidge = ridgedFbm2D(x * 0.0075 + 9.2, z * 0.0075 + 4.3, 3);
    const distScale = Math.min(1.65, (d - 0.92) * 1.15);

    h +=
      edgeBlend *
      (broadHills * 3.8 + medUndulation * 1.05 + farRidge * 2.4 * distScale) *
      urbanFactor;

    // Gentle upward rise in far north/west hills framing the San Pedro skyline
    if (d > 1.35 && z < 35) {
      const northBackdrop = smoothstep(1.35, 2.25, d) * smoothstep(35, -80, z);
      h += northBackdrop * (5.5 + farRidge * 6.5) * urbanFactor;
    }
  }

  // Keep the Takilya Forecourt & Entry Boulevard level for clean arrival stairs & crowds
  if (z > 44 && z < 72 && Math.abs(x) < 20) {
    const tfx = Math.min(1, Math.max(0, (Math.abs(x) - 13) / 7));
    const tfz = Math.min(1, Math.max(0, Math.abs(z - 58) - 8) / 6);
    h *= Math.max(tfx, tfz);
  }

  // Carve Twilight Lake basin (-36, 18)
  const ld = Math.hypot((x + 36) / 14, (z - 18) / 9);
  if (ld < 1.25) {
    const lakeBedNoise = simplex2D(x * 0.14, z * 0.14) * 0.14;
    h = Math.min(h, -1.9 * Math.max(0, 1 - ld * ld * 0.72) + lakeBedNoise * Math.max(0, 1 - ld));
  }

  // Sculpted Backdrop Hill behind Bakunawa (-41.5, -24.5) with natural Simplex rock relief
  const bkd = Math.hypot((x + 41.5) / 18, (z + 24.5) / 15);
  if (bkd < 1.25) {
    const crag = 1 + fbm2D(x * 0.075, z * 0.075, 3, 0.5, 2.0) * 0.24;
    h += Math.max(0, 1 - bkd * bkd * 0.7) * 2.55 * crag * urbanFactor;
  }

  // Sculpted Mystic Canyon Hills behind Diwata Rapids (39.2, -38)
  const canyonD = Math.hypot((x - 39.2) / 15, (z + 38) / 15);
  if (canyonD < 1.28) {
    const crag = 1 + fbm2D(x * 0.08 + 11.4, z * 0.08 - 6.2, 3, 0.5, 2.0) * 0.28;
    h += Math.max(0, 1 - canyonD * canyonD * 0.65) * 4.4 * crag * urbanFactor;
  }

  // Carve the continuous Agos ng Diwata river channel & lagoon bed
  if (diwataSample) {
    const halfBank = diwataSample.width * 0.52;
    const bankOuter = halfBank + 3.4;
    if (diwataSample.dist < bankOuter) {
      const bankT = Math.max(0, Math.min(1, (diwataSample.dist - halfBank) / 3.4));
      const smoothBank = bankT * bankT * (3 - 2 * bankT);
      const targetY = diwataSample.floorY + (h - diwataSample.floorY) * smoothBank;
      h = Math.min(h, targetY);
    }
  }

  return h;
}

export interface TerrainBiomeWeights {
  grass: number;
  dirt: number;
  asphalt: number;
  rock: number;
}

function distToSegment2D(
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

/**
 * Evaluates realistic surface material blend weights (grass, dirt, asphalt, rock)
 * at world (x, z, y) with surface slope for smooth procedural terrain texturing.
 */
export function computeTerrainBiomeWeights(
  x: number,
  z: number,
  y: number,
  slope: number,
  spokes: ReadonlyArray<readonly [number, number, number, number, number]>
): TerrainBiomeWeights {
  const macroNoise = fbm2D(x * 0.045, z * 0.045, 3, 0.5, 2.0);
  const detailNoise = simplex2D(x * 0.14 + 4.7, z * 0.14 - 2.3);

  let asphalt = 0;
  let dirt = 0;
  let rock = 0;

  // 1. Asphalt roads, parking lots, SLEX highway & South Arrival Parkway corridors
  // Main SLEX expressway corridor (z around 132..166)
  if (z > 122 && z < 176) {
    const roadDist = Math.abs(z - 148);
    asphalt = Math.max(asphalt, 1 - smoothstep(14, 24, roadDist));
  }
  // Park Entry Parkway & Parking Lots (z in 65..124)
  if (z > 62 && z < 128 && Math.abs(x) < 76) {
    const lotX = 1 - smoothstep(54, 74, Math.abs(x));
    const lotZ = smoothstep(62, 69, z) * (1 - smoothstep(116, 128, z));
    asphalt = Math.max(asphalt, lotX * lotZ * 0.92);
  }
  // North-South & East-West suburban feeder avenues outside park fence
  const rRadial = Math.hypot(x, z - 2);
  if (rRadial > 70 && rRadial < 220) {
    const onRing = 1 - smoothstep(4.5, 11, Math.abs(rRadial - 92));
    asphalt = Math.max(asphalt, onRing * 0.72);
    if (Math.abs(x) < 12 && z > 58) {
      asphalt = Math.max(asphalt, 1 - smoothstep(6.5, 11.5, Math.abs(x)));
    }
  }

  // 2. Dirt paths, walkway verges, lake & riverbanks, and natural soil clearings
  // Hub & spoke shoulders (gives realistic earthy transitions right beside paved avenues)
  const hubDist = Math.hypot(x, z);
  if (hubDist > 12.2 && hubDist < 17.5) {
    const ringEdge = 1 - Math.abs(hubDist - 14.5) / 2.8;
    dirt = Math.max(dirt, Math.max(0, ringEdge) * 0.7);
  }
  for (let i = 0; i < spokes.length; i++) {
    const sp = spokes[i];
    const sd = distToSegment2D(x, z, sp[0], sp[1], sp[2], sp[3]);
    const halfW = sp[4] * 0.5;
    if (sd < halfW + 3.2) {
      const shoulder = 1 - smoothstep(halfW * 0.6, halfW + 3.2, sd);
      dirt = Math.max(dirt, shoulder * (0.68 + detailNoise * 0.16));
    }
  }
  // Soft earthy verge blending along the 4 winding outer garden flagstone trails
  const gardenTrailSegs: ReadonlyArray<readonly [number, number, number, number]> = [
    [33.6, 12.6, 26.6, 3.2],
    [26.6, 3.2, 25.6, -2.4],
    [25.6, -2.4, 22.4, -11.4],
    [24.8, -16.8, 25.6, -21.2],
    [25.6, -21.2, 21.2, -31.2],
    [-32.6, -5.0, -29.4, -15.4],
    [-29.4, -15.4, -26.8, -23.6],
    [25.8, 33.6, 33.4, 27.4],
    [33.4, 27.4, 35.8, 23.6],
  ];
  for (let i = 0; i < gardenTrailSegs.length; i++) {
    const seg = gardenTrailSegs[i];
    const td = distToSegment2D(x, z, seg[0], seg[1], seg[2], seg[3]);
    if (td < 2.2) {
      const trailVerge = 1 - smoothstep(0.65, 2.2, td);
      dirt = Math.max(dirt, trailVerge * (0.52 + detailNoise * 0.14));
    }
  }
  // Lake & river sandy/muddy banks (y near or below water)
  if (y < 0.22) {
    const bankWeight = smoothstep(0.22, -0.45, y);
    dirt = Math.max(dirt, bankWeight * 0.88);
  }
  // Organic dirt trails & worn patches on outer lawns
  if (rRadial > 38 && rRadial < 90 && macroNoise > 0.28) {
    dirt = Math.max(dirt, smoothstep(0.28, 0.62, macroNoise) * 0.55);
  }

  // 3. Exposed mossy volcanic rock on steep slopes & high canyon/hill crests
  if (slope > 0.22 || y > 2.1) {
    const slopeRock = smoothstep(0.22, 0.56, slope);
    const elevRock = smoothstep(2.1, 6.2, y) * 0.65;
    rock = Math.max(slopeRock, elevRock) * (0.82 + detailNoise * 0.18);
  }

  // Normalize weights so grass fills the remainder and sum === 1.0
  asphalt = Math.max(0, Math.min(1, asphalt));
  rock = Math.max(0, Math.min(1, rock * (1 - asphalt * 0.85)));
  dirt = Math.max(0, Math.min(1, dirt * (1 - asphalt * 0.8) * (1 - rock * 0.45)));
  const nonGrass = asphalt + rock + dirt;
  let grass = Math.max(0, 1 - nonGrass);

  const total = grass + dirt + asphalt + rock;
  if (total > 1e-6) {
    grass /= total;
    dirt /= total;
    asphalt /= total;
    rock /= total;
  } else {
    grass = 1;
    dirt = 0;
    asphalt = 0;
    rock = 0;
  }

  return { grass, dirt, asphalt, rock };
}

/**
 * Generates high-resolution 512x512 procedural Canvas PBR textures (albedo, tangent-space normal,
 * bump, roughness) with layered tropical grass blades, dark thatch under-soil, tiny clover leaves,
 * and mineral grit designed to work with per-vertex biome colors on the terrain mesh.
 */
export function createTerrainPbrTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  // Rich neutral-organic soil/thatch undertone so vertex colors tint smoothly into deep turf, earth, rock, or asphalt
  aCtx.fillStyle = '#C9CFC0';
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#727272';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#EAEAEA'; // ~0.92 base rough matte turf
  rCtx.fillRect(0, 0, size, size);

  let s = 481516;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  // Layer 1: Broad organic turf clumps, damp root shadows & warm sunlit patches (seamlessly wrapped across edges)
  for (let i = 0; i < 320; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const rad = 11 + rnd() * 28;
    const isDarkPocket = rnd() < 0.42;
    const shade = isDarkPocket ? Math.floor(126 + rnd() * 36) : Math.floor(194 + rnd() * 44);
    const warm = Math.floor((rnd() - 0.45) * 18);
    const bVal = isDarkPocket ? Math.floor(48 + rnd() * 34) : Math.floor(152 + rnd() * 58);

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + rad < 0 || x + ox - rad > size || y + oy + rad < 0 || y + oy - rad > size) {
          continue;
        }
        const g = aCtx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
        g.addColorStop(0, `rgba(${shade + warm},${shade + 7},${shade - 9},0.32)`);
        g.addColorStop(1, 'rgba(190,196,184,0)');
        aCtx.fillStyle = g;
        aCtx.beginPath();
        aCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        aCtx.fill();

        const bg = bCtx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad * 0.85);
        bg.addColorStop(0, `rgba(${bVal},${bVal},${bVal},0.42)`);
        bg.addColorStop(1, 'rgba(120,120,120,0)');
        bCtx.fillStyle = bg;
        bCtx.beginPath();
        bCtx.arc(x + ox, y + oy, rad * 0.85, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  // Layer 2: Coarse interwoven thatch fibers & deep dark soil root pits (creates tactile rough ground grain)
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const len = 3 + rnd() * 6.5;
    const ang = rnd() * Math.PI * 2;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    const dryStraw = rnd() < 0.26;

    aCtx.strokeStyle = dryStraw ? 'rgba(192,180,142,0.34)' : 'rgba(72,80,64,0.44)';
    aCtx.lineWidth = 0.85 + rnd() * 0.9;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x2, y2);
    aCtx.stroke();

    bCtx.strokeStyle = dryStraw ? 'rgba(176,176,176,0.48)' : 'rgba(26,26,26,0.58)';
    bCtx.lineWidth = 1.1;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x2, y2);
    bCtx.stroke();
  }

  // Layer 3: Dense short rough cut grass bristles (7,800 crisp curved blades with high heightfield relief!)
  const drawWrappedBlade = (
    x: number,
    y: number,
    cx: number,
    cy: number,
    x2: number,
    y2: number,
    aColor: string,
    bColor: string,
    lw: number
  ) => {
    const offsetsX = x < 10 || x2 < 10 ? [0, size] : x > size - 10 || x2 > size - 10 ? [-size, 0] : [0];
    const offsetsY = y < 10 || y2 < 10 ? [0, size] : y > size - 10 || y2 > size - 10 ? [-size, 0] : [0];
    aCtx.strokeStyle = aColor;
    aCtx.lineWidth = lw;
    bCtx.strokeStyle = bColor;
    bCtx.lineWidth = lw + 0.35;
    for (const ox of offsetsX) {
      for (const oy of offsetsY) {
        aCtx.beginPath();
        aCtx.moveTo(x + ox, y + oy);
        aCtx.quadraticCurveTo(cx + ox, cy + oy, x2 + ox, y2 + oy);
        aCtx.stroke();

        bCtx.beginPath();
        bCtx.moveTo(x + ox, y + oy);
        bCtx.quadraticCurveTo(cx + ox, cy + oy, x2 + ox, y2 + oy);
        bCtx.stroke();
      }
    }
  };

  for (let i = 0; i < 7800; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const len = 2.2 + rnd() * 5.6; // Crisp short mowed turf blades
    const ang = rnd() * Math.PI * 2;
    const bend = (rnd() - 0.5) * 2.4;
    const nx = -Math.sin(ang);
    const ny = Math.cos(ang);
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    const cx = (x + x2) * 0.5 + nx * bend;
    const cy = (y + y2) * 0.5 + ny * bend;

    const toneRoll = rnd();
    let aColor: string;
    let bColor: string;
    let rShade: number;
    if (toneRoll > 0.66) {
      // Sun-catching rough blade crown
      aColor = 'rgba(248,254,224,0.52)';
      bColor = 'rgba(252,252,252,0.68)';
      rShade = 214; // Matte-rough blade tip
    } else if (toneRoll > 0.30) {
      // Mid-tuft carabao grass blade
      aColor = 'rgba(188,208,166,0.48)';
      bColor = 'rgba(182,182,182,0.56)';
      rShade = 232;
    } else {
      // Deep shadowed grass root crevice
      aColor = 'rgba(84,98,74,0.52)';
      bColor = 'rgba(34,34,34,0.64)';
      rShade = 250;
    }

    drawWrappedBlade(x, y, cx, cy, x2, y2, aColor, bColor, 0.7 + rnd() * 0.85);
    rCtx.fillStyle = `rgba(${rShade},${rShade},${rShade},0.48)`;
    rCtx.fillRect(x, y, 2.0, 2.0);
  }

  // Layer 4: Vertical short-cut grass tip stipple + clover & coarse soil grit (1,800 micro-tuft bumps)
  for (let i = 0; i < 1800; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    if (i < 1400) {
      // Vertical cut grass blade crown stipple (gives unmistakable rough turf texture from above & walk view)
      const r = 0.65 + rnd() * 1.15;
      const bright = rnd() > 0.44;
      aCtx.fillStyle = bright ? 'rgba(238,248,210,0.44)' : 'rgba(74,88,64,0.48)';
      aCtx.beginPath();
      aCtx.arc(x, y, r, 0, Math.PI * 2);
      aCtx.fill();

      bCtx.fillStyle = bright ? 'rgba(248,248,248,0.66)' : 'rgba(22,22,22,0.66)';
      bCtx.beginPath();
      bCtx.arc(x, y, r, 0, Math.PI * 2);
      bCtx.fill();
    } else if (i < 1560) {
      // Subtle 3-leaflet clover cluster
      const r = 1.4 + rnd() * 1.2;
      const baseA = rnd() * Math.PI * 2;
      aCtx.fillStyle = 'rgba(214,234,188,0.38)';
      bCtx.fillStyle = 'rgba(222,222,222,0.52)';
      for (let l = 0; l < 3; l++) {
        const la = baseA + (l * Math.PI * 2) / 3;
        const lx = x + Math.cos(la) * r * 0.9;
        const ly = y + Math.sin(la) * r * 0.9;
        aCtx.beginPath();
        aCtx.arc(lx, ly, r * 0.7, 0, Math.PI * 2);
        aCtx.fill();
        bCtx.beginPath();
        bCtx.arc(lx, ly, r * 0.7, 0, Math.PI * 2);
        bCtx.fill();
      }
    } else {
      // Coarse mineral soil grit
      const r = 0.75 + rnd() * 1.25;
      const v = Math.floor(148 + rnd() * 76);
      aCtx.fillStyle = `rgba(${v},${v - 4},${v - 10},0.36)`;
      aCtx.beginPath();
      aCtx.arc(x, y, r, 0, Math.PI * 2);
      aCtx.fill();

      const bv = Math.floor(170 + rnd() * 82);
      bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.56)`;
      bCtx.beginPath();
      bCtx.arc(x, y, r, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  // Layer 5: Derive crisp high-relief Sobel tangent-space Normal Map directly from the wrapped heightmap!
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d')!;
  const bumpImg = bCtx.getImageData(0, 0, size, size).data;
  const normImg = nCtx.createImageData(size, size);
  const nd = normImg.data;
  const strength = 5.4; // Crisp tactile rough-grass normal relief

  const sampleH = (px: number, py: number): number => {
    const wx = ((px % size) + size) % size;
    const wy = ((py % size) + size) % size;
    return bumpImg[(wy * size + wx) * 4] / 255;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);
      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      nd[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nd[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nd[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nd[idx + 3] = 255;
    }
  }
  nCtx.putImageData(normImg, 0, 0);

  const configure = (
    canvas: HTMLCanvasElement,
    isColor: boolean
  ): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(116, 116); // ~4.48m per crisp 512px tile (~8.7mm/px rough grass detail!)
    t.anisotropy = maxAnisotropy;
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };

  return {
    map: configure(albedoCanvas, true),
    normalMap: configure(normalCanvas, false),
    bumpMap: configure(bumpCanvas, false),
    roughnessMap: configure(roughCanvas, false),
  };
}

/**
 * Extends the terrain MeshStandardMaterial via onBeforeCompile to create a genuinely rough,
 * fibrous, short-cut grass landscape with zero visible tiling, multi-scale world-space grass
 * grain & micro-blade normal relief, matte turf roughness, and subtle grazing velvet sheen.
 */
export function applyTerrainGrassDetailShader(mat: THREE.MeshStandardMaterial) {
  mat.customProgramCacheKey = () => 'tandang-terrain-rough-grass-v2';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vTerrainWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vTerrainWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vTerrainWorldPos;

float terrainHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float terrainNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = terrainHash21(i);
  float b = terrainHash21(i + vec2(1.0, 0.0));
  float c = terrainHash21(i + vec2(0.0, 1.0));
  float d = terrainHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float terrainRoughTurfGrain(vec2 xz) {
  float g1 = terrainNoise2D(xz * 2.4 + vec2(3.1, 7.4));
  float g2 = terrainNoise2D(xz * 8.6 - vec2(5.7, 2.3));
  float g3 = terrainNoise2D(xz * 21.0 + vec2(11.2, 17.8));
  return g1 * 0.42 + g2 * 0.36 + g3 * 0.22;
}`
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  // Dual-scale rotated anti-tiling sample eliminates repeating grid patterns across wide lawns
  mat2 rot37 = mat2(0.7986, -0.6018, 0.6018, 0.7986);
  vec2 macroUv = rot37 * (vMapUv * 0.33) + vec2(1.73, 4.19);
  vec4 macroSample = texture2D( map, macroUv );
  float macroMix = 0.28 + 0.24 * terrainNoise2D(vTerrainWorldPos.xz * 0.085);
  sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, macroSample.rgb, macroMix);
  diffuseColor *= sampledDiffuseColor;
#endif`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
// Detect green grass-dominant biome zones cleanly from vertex color balance
float grassMask = clamp((diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * 4.5, 0.0, 1.0);
float terrainCamDist = length(cameraPosition - vTerrainWorldPos);
float closeGrainFade = 1.0 - smoothstep(26.0, 92.0, terrainCamDist);
float turfGrain = terrainRoughTurfGrain(vTerrainWorldPos.xz);
if (grassMask > 0.01) {
  float nMacro = terrainNoise2D(vTerrainWorldPos.xz * 0.042 - vec2(4.1, 7.3));
  float nMed = terrainNoise2D(vTerrainWorldPos.xz * 0.21);
  float nTuft = terrainNoise2D(vTerrainWorldPos.xz * 1.35 + vec2(9.2, 3.7));
  float nBristle = terrainNoise2D(vTerrainWorldPos.xz * 12.5 - vec2(2.4, 8.9));

  // Rich organic meadow palette shifts: deep damp emerald hollows, carabao green & warm dry-tip tufts
  vec3 meadowTint = mix(vec3(0.82, 0.89, 0.78), vec3(1.16, 1.13, 0.84), nMacro * 0.62 + nMed * 0.38);
  // Crisp rough grass-tuft micro-contrast & root-cavity speckle (sharp even close up in Walk Mode!)
  float roughContrast = mix(0.84, 1.18, nTuft * 0.52 + turfGrain * 0.48);
  float bristleStipple = mix(1.0, 0.78 + nBristle * 0.44, closeGrainFade * 0.68);
  diffuseColor.rgb *= mix(vec3(1.0), meadowTint * roughContrast * bristleStipple, grassMask * 0.84);

  // Subtle matte grazing-angle grass fuzz (softens silhouettes without any shiny plastic look)
  vec3 viewDirW = normalize(cameraPosition - vTerrainWorldPos);
  float grazing = pow(1.0 - clamp(viewDirW.y, 0.0, 1.0), 3.0);
  diffuseColor.rgb += vec3(0.040, 0.064, 0.020) * grazing * grassMask * (0.45 + 0.55 * nTuft);
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
// Keep cut grass landscape authentically matte & rough (zero plastic/glossy ground glare)
roughnessFactor = mix(roughnessFactor, clamp(0.92 + (1.0 - turfGrain) * 0.07, 0.90, 0.99), grassMask);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
// Add distance-faded procedural micro-blade surface roughness to the shading normal on grass lawns
if (grassMask > 0.01 && closeGrainFade > 0.01) {
  float hMicro = terrainRoughTurfGrain(vTerrainWorldPos.xz * 1.45);
  vec3 dPosX = dFdx(vViewPosition);
  vec3 dPosY = dFdy(vViewPosition);
  vec3 surfGrad = cross(dPosY, normal) * dFdx(hMicro) + cross(normal, dPosX) * dFdy(hMicro);
  float gradDet = dot(dPosX, cross(dPosY, normal));
  if (abs(gradDet) > 1e-6) {
    normal = normalize(normal - (surfGrad / gradDet) * (0.042 * grassMask * closeGrainFade));
  }
}`
      );
  };
  mat.needsUpdate = true;
}
