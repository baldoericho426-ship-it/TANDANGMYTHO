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
  const d = Math.hypot(x / 64, (z - 2) / 56);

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

  // Sculpted Backdrop Hill behind Bakunawa (-32, -26) with natural Simplex rock relief
  const bkd = Math.hypot((x + 32) / 18, (z + 26) / 15);
  if (bkd < 1.25) {
    const crag = 1 + fbm2D(x * 0.075, z * 0.075, 3, 0.5, 2.0) * 0.24;
    h += Math.max(0, 1 - bkd * bkd * 0.7) * 2.55 * crag * urbanFactor;
  }

  // Sculpted Mystic Canyon Hills behind Diwata Rapids (36, -32)
  const canyonD = Math.hypot((x - 36) / 17, (z + 32) / 15);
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
 * Generates high-resolution procedural Canvas PBR textures (albedo, bump, roughness)
 * designed to work with per-vertex biome colors on the 256x256 terrain mesh.
 */
export function createTerrainPbrTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;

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

  // Neutral-bright organic base so vertex colors tint smoothly into lush grass, earth, rock, or asphalt
  aCtx.fillStyle = '#DCDFD4';
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#DCDCDC'; // ~0.86 roughness default
  rCtx.fillRect(0, 0, size, size);

  let s = 481516;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  // Layer 1: Broad organic turf/soil mottling (tiled across edges)
  for (let i = 0; i < 190; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const rad = 8 + rnd() * 18;
    const shade = Math.floor(196 + (rnd() - 0.5) * 44);
    const warm = Math.floor((rnd() - 0.5) * 14);
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + rad < 0 || x + ox - rad > size || y + oy + rad < 0 || y + oy - rad > size) {
          continue;
        }
        const g = aCtx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
        g.addColorStop(0, `rgba(${shade + warm},${shade + 4},${shade - 6},0.22)`);
        g.addColorStop(1, 'rgba(200,200,200,0)');
        aCtx.fillStyle = g;
        aCtx.beginPath();
        aCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        aCtx.fill();

        const bVal = Math.floor(128 + (rnd() - 0.5) * 56);
        const bg = bCtx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad * 0.85);
        bg.addColorStop(0, `rgba(${bVal},${bVal},${bVal},0.32)`);
        bg.addColorStop(1, 'rgba(128,128,128,0)');
        bCtx.fillStyle = bg;
        bCtx.beginPath();
        bCtx.arc(x + ox, y + oy, rad * 0.85, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  // Layer 2: Crisp grass blades, root fibers & subtle soil grit
  for (let i = 0; i < 2000; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const len = 2 + rnd() * 4;
    const ang = -Math.PI * 0.5 + (rnd() - 0.5) * 0.85;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    const bright = rnd() > 0.45;

    aCtx.strokeStyle = bright ? 'rgba(244,250,232,0.34)' : 'rgba(122,130,114,0.32)';
    aCtx.lineWidth = 0.7 + rnd() * 0.8;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x2, y2);
    aCtx.stroke();

    bCtx.strokeStyle = bright ? 'rgba(218,218,218,0.45)' : 'rgba(62,62,62,0.4)';
    bCtx.lineWidth = 0.9;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x2, y2);
    bCtx.stroke();

    const rShade = bright ? 196 : 242;
    rCtx.fillStyle = `rgba(${rShade},${rShade},${rShade},0.35)`;
    rCtx.fillRect(x, y, 1.5, 1.5);
  }

  // Layer 3: Mineral pebbles & aggregate specks (reads realistically on dirt paths & asphalt edges)
  for (let i = 0; i < 700; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 0.5 + rnd() * 1.2;
    const v = Math.floor(155 + rnd() * 85);
    aCtx.fillStyle = `rgba(${v},${v - 3},${v - 8},0.36)`;
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();

    const bv = Math.floor(160 + rnd() * 88);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.5)`;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();

    // Mineral pebbles slightly lower roughness for realistic sunlight micro-sparkle
    rCtx.fillStyle = 'rgba(165,165,165,0.45)';
    rCtx.fillRect(x, y, r * 1.4, r * 1.4);
  }

  const configure = (
    canvas: HTMLCanvasElement,
    isColor: boolean
  ): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(42, 42);
    t.anisotropy = maxAnisotropy;
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };

  return {
    map: configure(albedoCanvas, true),
    bumpMap: configure(bumpCanvas, false),
    roughnessMap: configure(roughCanvas, false),
  };
}
