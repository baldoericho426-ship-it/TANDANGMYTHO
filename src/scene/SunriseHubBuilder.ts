import * as THREE from 'three';
import type { LightingMood } from '../utils/uiState';
import { markDynamicSubtree, markEcoDetail } from './SceneOptimizer';

/**
 * Shared architectural specification for the redesigned Sunrise Hub Pavilion
 * (Open-Air Filipino Heritage Neoclassical Rotunda).
 * Used as a single source of truth by the 3D builder, CollisionSystem,
 * Walk Mode elevation sampler, and automated unit tests.
 */
export const SUNRISE_HUB_SPEC = {
  centerX: 0,
  centerZ: -24,
  terraceY: 0.66,
  stepRadii: [7.9, 7.52, 7.14] as readonly [number, number, number],
  stairOuterRadius: 8.02,
  walkRampOuterRadius: 8.1,
  columnRingRadius: 6.56,
  columnCount: 8,
  columnCollisionRadius: 0.42,
  columnTopY: 4.95,
  balustradeRadius: 6.54,
  balustradeHeight: 1.48,
  balustradeThickness: 0.68,
  // 8 sturdy Narra & adobe columns placed at (i + 0.5) * 45° create 4 wide open cardinal portals:
  // Bay 1 = East (90°), Bay 3 = North (180°), Bay 5 = West (270°), Bay 7 = South (0°)
  openBayIndices: [1, 3, 5, 7] as readonly number[],
  balustradeBayIndices: [0, 2, 4, 6] as readonly number[],
  southCheekHalfSpanX: 2.18,
  southCheekLocalZ: 7.64,
  southCheekWidth: 0.4,
  southCheekDepth: 0.84,
  apexY: 14.65,
} as const;

export interface SunriseHubColumnSpec {
  index: number;
  ang: number;
  x: number;
  z: number;
}

export interface SunriseHubBalustradeSpec {
  bayIndex: number;
  midAng: number;
  cx: number;
  cz: number;
  width: number;
  depth: number;
  height: number;
  yaw: number;
}

/**
 * Returns exact world-space positions for all 12 neoclassical peristyle columns.
 */
export function getSunriseHubColumnPositions(): SunriseHubColumnSpec[] {
  const { centerX, centerZ, columnRingRadius, columnCount } = SUNRISE_HUB_SPEC;
  const cols: SunriseHubColumnSpec[] = [];
  for (let i = 0; i < columnCount; i++) {
    const ang = ((i + 0.5) / columnCount) * Math.PI * 2;
    cols.push({
      index: i,
      ang,
      x: centerX + Math.sin(ang) * columnRingRadius,
      z: centerZ + Math.cos(ang) * columnRingRadius,
    });
  }
  return cols;
}

/**
 * Returns exact world-space oriented-box specs for the 8 non-entrance carved stone balustrades.
 * All 4 cardinal entrance portals (South, East, North, West) remain completely unobstructed.
 */
export function getSunriseHubBalustradeSegments(): SunriseHubBalustradeSpec[] {
  const {
    centerX,
    centerZ,
    columnCount,
    balustradeRadius,
    balustradeHeight,
    balustradeThickness,
    balustradeBayIndices,
  } = SUNRISE_HUB_SPEC;
  const stepAng = (Math.PI * 2) / columnCount;
  // Chord between adjacent columns minus adobe pedestal clearance
  const chordSpan = 2 * balustradeRadius * Math.sin(stepAng * 0.5) - 0.8;
  const segments: SunriseHubBalustradeSpec[] = [];

  for (const bayIndex of balustradeBayIndices) {
    const midAng = ((bayIndex + 1) / columnCount) * Math.PI * 2;
    // Chord midpoint shifted slightly inward (-0.16m) to cleanly bound both barandillas & built-in Narra bench
    const chordR = balustradeRadius * Math.cos(stepAng * 0.5) - 0.16;
    segments.push({
      bayIndex,
      midAng,
      cx: centerX + Math.sin(midAng) * chordR,
      cz: centerZ + Math.cos(midAng) * chordR,
      width: chordSpan,
      depth: balustradeThickness,
      height: balustradeHeight,
      yaw: midAng,
    });
  }
  return segments;
}

/**
 * Samples walkable floor elevation across the Sunrise Hub Pavilion's stepped travertine
 * stylobate, 4 cardinal staircases, and inlaid compass terrace (0.0m → 0.66m).
 * Keeps raw terrain height unchanged for foliage, plaza tiles, and benches.
 */
export function sampleSunriseHubWalkY(x: number, z: number, baseTerrainY: number): number {
  const dx = x - SUNRISE_HUB_SPEC.centerX;
  const dz = z - SUNRISE_HUB_SPEC.centerZ;
  const r = Math.hypot(dx, dz);
  const outerR = SUNRISE_HUB_SPEC.walkRampOuterRadius;
  if (r >= outerR) return baseTerrainY;

  const terraceR = SUNRISE_HUB_SPEC.stepRadii[2]; // 5.36m
  if (r <= terraceR) {
    return Math.max(baseTerrainY, SUNRISE_HUB_SPEC.terraceY);
  }

  // Smooth continuous ramp across the 3 travertine steps so Walk Mode climbs effortlessly
  const t = Math.max(0, Math.min(1, (outerR - r) / (outerR - terraceR)));
  const smoothT = t * 0.72 + t * t * (3 - 2 * t) * 0.28;
  return Math.max(baseTerrainY, SUNRISE_HUB_SPEC.terraceY * smoothT);
}

// ---------------------------------------------------------------------------
// Cached Procedural PBR Texture Generators (100% Procedural, Zero External 404s)
// ---------------------------------------------------------------------------

interface CompassFloorTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

interface FlutedStoneTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

let cachedCompassSet: CompassFloorTextureSet | null = null;
let cachedFlutedStone: FlutedStoneTextureSet | null = null;
let cachedFriezePlaque: THREE.CanvasTexture | null = null;
let cachedUplightWash: THREE.CanvasTexture | null = null;

export function resetSunriseHubCaches() {
  if (cachedCompassSet) {
    cachedCompassSet.map.dispose();
    cachedCompassSet.roughnessMap.dispose();
    cachedCompassSet.bumpMap.dispose();
    cachedCompassSet = null;
  }
  if (cachedFlutedStone) {
    cachedFlutedStone.map.dispose();
    cachedFlutedStone.bumpMap.dispose();
    cachedFlutedStone = null;
  }
  if (cachedFriezePlaque) {
    cachedFriezePlaque.dispose();
    cachedFriezePlaque = null;
  }
  if (cachedUplightWash) {
    cachedUplightWash.dispose();
    cachedUplightWash = null;
  }
}

function getCompassFloorTextures(maxAniso: number): CompassFloorTextureSet {
  if (cachedCompassSet) return cachedCompassSet;

  const size = 1024;
  const cx = size / 2;
  const cy = size / 2;
  const R = size * 0.49;

  // 1. Albedo Color Map (SRGB)
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const ctx = colCanvas.getContext('2d')!;

  // 2. Roughness Map (Linear: darker = glossier marble/brass, lighter = honed stone)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  // 3. Bump Map (Linear: mortar seams recessed dark, brass inlays slightly proud)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  // Base honed limestone field
  ctx.fillStyle = '#E5DAC5';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#B8B8B8'; // ~0.72 honed stone roughness
  rctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Subtle organic travertine grain & stone mottling
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 2 + rand() * 14;
    const tone = rand() > 0.5 ? 'rgba(255,248,234,0.065)' : 'rgba(138,118,92,0.055)';
    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();

    const bt = rand() > 0.5 ? 'rgba(148,148,148,0.08)' : 'rgba(108,108,108,0.08)';
    bctx.fillStyle = bt;
    bctx.beginPath();
    bctx.arc(x, y, rad * 0.7, 0, Math.PI * 2);
    bctx.fill();
  }

  // Outer honed dark basalt perimeter band (0.87R .. 1.00R)
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = '#4B443E';
  ctx.fill();
  rctx.beginPath();
  rctx.arc(cx, cy, R, 0, Math.PI * 2);
  rctx.fillStyle = '#C8C8C8';
  rctx.fill();

  // Outer promenade travertine ashlar ring (0.56R .. 0.87R)
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.875, 0, Math.PI * 2);
  ctx.fillStyle = '#E4D8C1';
  ctx.fill();
  rctx.beginPath();
  rctx.arc(cx, cy, R * 0.875, 0, Math.PI * 2);
  rctx.fillStyle = '#A8A8A8';
  rctx.fill();

  // Alternating radial limestone slab tonal warmth & mortar joints
  const slabRings = [
    { r0: 0.69, r1: 0.875, count: 24 },
    { r0: 0.56, r1: 0.69, count: 24 },
  ];
  for (const ring of slabRings) {
    for (let i = 0; i < ring.count; i++) {
      const a0 = (i / ring.count) * Math.PI * 2;
      const a1 = ((i + 1) / ring.count) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, R * ring.r1, a0, a1);
      ctx.arc(cx, cy, R * ring.r0, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,250,238,0.14)' : 'rgba(160,138,108,0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(110,96,78,0.48)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      bctx.beginPath();
      bctx.arc(cx, cy, R * ring.r1, a0, a1);
      bctx.arc(cx, cy, R * ring.r0, a1, a0, true);
      bctx.closePath();
      bctx.strokeStyle = '#383838';
      bctx.lineWidth = 3.2;
      bctx.stroke();
    }
  }

  // Royal Maroon heritage marble inlay ring (0.48R .. 0.56R)
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.56, 0, Math.PI * 2);
  ctx.fillStyle = '#631726';
  ctx.fill();
  rctx.beginPath();
  rctx.arc(cx, cy, R * 0.56, 0, Math.PI * 2);
  rctx.fillStyle = '#6B6B6B'; // polished heritage marble
  rctx.fill();

  // Subtle brass degree ticks around the Royal Maroon compass track
  for (let t = 0; t < 72; t++) {
    const a = (t / 72) * Math.PI * 2;
    const isMajor = t % 6 === 0;
    const inner = R * (isMajor ? 0.495 : 0.512);
    const outer = R * 0.548;
    ctx.strokeStyle = isMajor ? '#DFBC5D' : 'rgba(218,180,92,0.52)';
    ctx.lineWidth = isMajor ? 3.2 : 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
    ctx.stroke();
  }

  // Central polished cream-ivory marble sanctuary disc (0.0 .. 0.48R)
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.48, 0, Math.PI * 2);
  const discGrad = ctx.createRadialGradient(cx, cy, R * 0.04, cx, cy, R * 0.48);
  discGrad.addColorStop(0, '#F5EDDA');
  discGrad.addColorStop(0.75, '#EAE0C9');
  discGrad.addColorStop(1, '#DDD0B4');
  ctx.fillStyle = discGrad;
  ctx.fill();
  rctx.beginPath();
  rctx.arc(cx, cy, R * 0.48, 0, Math.PI * 2);
  rctx.fillStyle = '#7A7A7A';
  rctx.fill();

  // Brushed Antique Brass Concentric Divider Rings
  const brassRings = [
    { rad: R * 0.875, w: 6.5 },
    { rad: R * 0.562, w: 5.5 },
    { rad: R * 0.48, w: 5.5 },
    { rad: R * 0.285, w: 4.0 },
    { rad: R * 0.13, w: 4.5 },
  ];
  for (const br of brassRings) {
    ctx.beginPath();
    ctx.arc(cx, cy, br.rad, 0, Math.PI * 2);
    ctx.strokeStyle = '#CEAA4E';
    ctx.lineWidth = br.w;
    ctx.stroke();

    rctx.beginPath();
    rctx.arc(cx, cy, br.rad, 0, Math.PI * 2);
    rctx.strokeStyle = '#3C3C3C'; // glossy brushed brass
    rctx.lineWidth = br.w + 1;
    rctx.stroke();

    bctx.beginPath();
    bctx.arc(cx, cy, br.rad, 0, Math.PI * 2);
    bctx.strokeStyle = '#C4C4C4'; // slightly proud brass inlay
    bctx.lineWidth = br.w;
    bctx.stroke();
  }

  // 8-Point Neoclassical Compass Rose (Cardinal + Intercardinal Star Points)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const isCardinal = i % 2 === 0;
    const tipR = R * (isCardinal ? 0.465 : 0.36);
    const wingR = R * (isCardinal ? 0.145 : 0.115);
    const wingSpread = isCardinal ? 0.22 : 0.18;

    // Two-tone beveled stone & bronze star halves
    const drawHalf = (sign: number, fill: string) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * tipR, cy + Math.sin(a) * tipR);
      ctx.lineTo(
        cx + Math.cos(a + sign * wingSpread) * wingR,
        cy + Math.sin(a + sign * wingSpread) * wingR
      );
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = '#C8A348';
      ctx.lineWidth = 2.0;
      ctx.stroke();
    };
    drawHalf(-1, isCardinal ? '#6D1A2B' : '#967A52');
    drawHalf(1, isCardinal ? '#C9A44B' : '#D9C398');

    // Glossy brass/marble reflection mask on compass star
    rctx.beginPath();
    rctx.moveTo(cx, cy);
    rctx.lineTo(cx + Math.cos(a - wingSpread) * wingR, cy + Math.sin(a - wingSpread) * wingR);
    rctx.lineTo(cx + Math.cos(a) * tipR, cy + Math.sin(a) * tipR);
    rctx.lineTo(cx + Math.cos(a + wingSpread) * wingR, cy + Math.sin(a + wingSpread) * wingR);
    rctx.closePath();
    rctx.fillStyle = isCardinal ? '#484848' : '#646464';
    rctx.fill();
  }

  // Iconic 9-Ray Brushed-Brass Sunrise Inlay radiating from the center medallion
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 - Math.PI / 2;
    const rayOuter = R * 0.272;
    const rayBase = R * 0.132;
    const halfSpread = 0.085;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a - halfSpread) * rayBase, cy + Math.sin(a - halfSpread) * rayBase);
    ctx.lineTo(cx + Math.cos(a) * rayOuter, cy + Math.sin(a) * rayOuter);
    ctx.lineTo(cx + Math.cos(a + halfSpread) * rayBase, cy + Math.sin(a + halfSpread) * rayBase);
    ctx.closePath();
    ctx.fillStyle = '#D9B654';
    ctx.fill();
    ctx.strokeStyle = '#8C6A24';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    rctx.beginPath();
    rctx.moveTo(cx + Math.cos(a - halfSpread) * rayBase, cy + Math.sin(a - halfSpread) * rayBase);
    rctx.lineTo(cx + Math.cos(a) * rayOuter, cy + Math.sin(a) * rayOuter);
    rctx.lineTo(cx + Math.cos(a + halfSpread) * rayBase, cy + Math.sin(a + halfSpread) * rayBase);
    rctx.closePath();
    rctx.fillStyle = '#3A3A3A';
    rctx.fill();

    bctx.beginPath();
    bctx.moveTo(cx + Math.cos(a - halfSpread) * rayBase, cy + Math.sin(a - halfSpread) * rayBase);
    bctx.lineTo(cx + Math.cos(a) * rayOuter, cy + Math.sin(a) * rayOuter);
    bctx.lineTo(cx + Math.cos(a + halfSpread) * rayBase, cy + Math.sin(a + halfSpread) * rayBase);
    bctx.closePath();
    bctx.fillStyle = '#C2C2C2';
    bctx.fill();
  }

  // Central Solar Medallion Boss (Royal Maroon & Brushed Brass)
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.125, 0, Math.PI * 2);
  ctx.fillStyle = '#5E1524';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.088, 0, Math.PI * 2);
  ctx.fillStyle = '#DFBC5D';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.042, 0, Math.PI * 2);
  ctx.fillStyle = '#F6E8BE';
  ctx.fill();

  // Cardinal Brass Portal Inlay Bars & Letters aligned to N (-Z), S (+Z), E (+X), W (-X)
  // Note: CircleGeometry rotated -PI/2 around X maps canvas +Y to +Z (South), -Y to -Z (North), +X to +X (East)
  const cardinals: { label: string; ang: number }[] = [
    { label: 'N', ang: -Math.PI / 2 },
    { label: 'E', ang: 0 },
    { label: 'S', ang: Math.PI / 2 },
    { label: 'W', ang: Math.PI },
  ];
  for (const c of cardinals) {
    const px = cx + Math.cos(c.ang) * (R * 0.78);
    const py = cy + Math.sin(c.ang) * (R * 0.78);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(c.ang + Math.PI / 2);
    // Recessed maroon diamond plaque with brass border
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(26, 0);
    ctx.lineTo(0, 26);
    ctx.lineTo(-26, 0);
    ctx.closePath();
    ctx.fillStyle = '#631726';
    ctx.fill();
    ctx.strokeStyle = '#D8B352';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    ctx.fillStyle = '#F2D78B';
    ctx.font = 'bold 26px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(c.label, 0, 1);
    ctx.restore();
  }

  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAniso;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = maxAniso;

  cachedCompassSet = { map, roughnessMap, bumpMap };
  return cachedCompassSet;
}

function getFlutedLimestoneTextures(maxAniso: number): FlutedStoneTextureSet {
  if (cachedFlutedStone) return cachedFlutedStone;

  const w = 512;
  const h = 512;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = w;
  colCanvas.height = h;
  const ctx = colCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bctx = bumpCanvas.getContext('2d')!;

  // 20 classical Doric/Ionic vertical flutes wrapping cleanly around cylinder UVs
  const flutes = 20;
  for (let x = 0; x < w; x++) {
    const phase = ((x / w) * flutes) % 1;
    // Flat fillet ridge on edges (0..0.12 & 0.88..1.0), smooth concave flute groove in middle
    let groove = 1.0;
    if (phase > 0.11 && phase < 0.89) {
      const u = (phase - 0.11) / 0.78; // 0..1
      groove = 1.0 - Math.sin(u * Math.PI) * 0.72;
    }
    const shade = Math.round(212 + groove * 24); // warm Manila limestone
    ctx.fillStyle = `rgb(${shade}, ${Math.round(shade * 0.945)}, ${Math.round(shade * 0.855)})`;
    ctx.fillRect(x, 0, 1, h);

    const bVal = Math.round(62 + groove * 170);
    bctx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bctx.fillRect(x, 0, 1, h);
  }

  // Subtle horizontal stone drum ashlar courses + limestone speckles
  let seed = 8813;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let r = 1; r <= 4; r++) {
    const y = Math.round((r / 5) * h);
    ctx.fillStyle = 'rgba(116,98,76,0.22)';
    ctx.fillRect(0, y, w, 2);
    bctx.fillStyle = 'rgba(42,42,42,0.55)';
    bctx.fillRect(0, y, w, 2);
  }
  for (let i = 0; i < 900; i++) {
    const x = rand() * w;
    const y = rand() * h;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,250,238,0.08)' : 'rgba(122,102,80,0.07)';
    ctx.fillRect(x, y, 2 + rand() * 5, 2 + rand() * 4);
  }

  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAniso;

  cachedFlutedStone = { map, bumpMap };
  return cachedFlutedStone;
}

function getFriezePlaqueTexture(maxAniso: number): THREE.CanvasTexture {
  if (cachedFriezePlaque) return cachedFriezePlaque;

  // 1536 x 144 (10.67:1) matches the curved 4.50m x 0.42m (10.71:1) South frieze arc with zero stretching
  const w = 1536;
  const h = 144;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Deep Royal Maroon engraved architectural bronze-and-stone tablet
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#4A0E1B');
  grad.addColorStop(0.5, '#5E1424');
  grad.addColorStop(1, '#430C18');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Clean double antique-brass hairline rule
  ctx.strokeStyle = '#D5B052';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 10, w - 24, h - 20);
  ctx.strokeStyle = 'rgba(213,176,82,0.45)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(22, 18, w - 44, h - 36);

  // Subtle heritage corner rosettes
  for (const [rx, ry] of [
    [54, h / 2],
    [w - 54, h / 2],
  ] as [number, number][]) {
    ctx.fillStyle = '#DFBE62';
    ctx.beginPath();
    ctx.moveTo(rx, ry - 12);
    ctx.lineTo(rx + 12, ry);
    ctx.lineTo(rx, ry + 12);
    ctx.lineTo(rx - 12, ry);
    ctx.closePath();
    ctx.fill();
  }

  // Engraved classical serif title
  ctx.save();
  ctx.fillStyle = '#F7DF94';
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  ctx.font = '700 68px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SUNRISE HUB PAVILION', w / 2, h / 2 + 2, w - 180);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  cachedFriezePlaque = tex;
  return tex;
}

function getUplightWashTexture(): THREE.CanvasTexture {
  if (cachedUplightWash) return cachedUplightWash;

  const w = 64;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Smooth vertical light attenuation: bright warm amber near the floor bezel, soft zero fade upward
  const grad = ctx.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0.0, 'rgba(255,214,132,0.0)');
  grad.addColorStop(0.08, 'rgba(255,218,142,0.72)');
  grad.addColorStop(0.28, 'rgba(255,204,116,0.44)');
  grad.addColorStop(0.62, 'rgba(255,186,92,0.14)');
  grad.addColorStop(1.0, 'rgba(255,176,82,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedUplightWash = tex;
  return tex;
}

// ---------------------------------------------------------------------------
// Builder Interface & Implementation
// ---------------------------------------------------------------------------

export interface SunriseHubBuildOptions {
  maxAniso: number;
  stuccoTex: THREE.Texture;
  stuccoBump: THREE.Texture;
  capizWinMat: THREE.Material;
  glowGoldMat: THREE.SpriteMaterial;
  addDetail: <T extends THREE.Object3D>(parent: THREE.Object3D, obj: T) => T;
  addOptionalGlow: (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    scale: number,
    mat: THREE.SpriteMaterial,
    optional: boolean
  ) => THREE.Sprite;
  registerBumpMat: (mat: THREE.MeshStandardMaterial, scale: number) => THREE.MeshStandardMaterial;
  blenderAsset?: THREE.Object3D | null;
}

export interface SunriseHubHandle {
  group: THREE.Group;
  sunriseSolarRing: THREE.Group;
  setMood: (mood: LightingMood) => void;
  setGlowsVisible: (visible: boolean, eco: boolean) => void;
  update?: (t: number) => void;
}

/**
 * Builds the redesigned Sunrise Hub Pavilion:
 * - Multi-tiered walkable travertine stylobate + 4 cardinal staircases
 * - Inlaid marble, basalt, Royal Maroon & brushed-brass 9-ray compass floor
 * - Open 12-column fluted entasis neoclassical peristyle + 8 carved stone balustrades
 * - Coffered Narra mahogany interior ceiling + wrought-bronze & capiz chandelier
 * - Recessed warm column base uplighting (zero giant front glare blob)
 * - Clean circular classical entablature with curved engraved frieze plaque
 * - Louvered capiz clerestory drum, standing-seam patinated dome, 8-column cupola
 * - Sculpted cast-bronze & gilded 9-ray sunrise crest crowning the cupola apex
 */
export function buildSunriseHubPavilion(opts: SunriseHubBuildOptions): SunriseHubHandle {
  const { maxAniso, stuccoTex, stuccoBump, capizWinMat, glowGoldMat, addDetail, addOptionalGlow, registerBumpMat } =
    opts;

  const sh = new THREE.Group();
  sh.name = 'SunriseHubPavilion';
  sh.position.set(SUNRISE_HUB_SPEC.centerX, 0, SUNRISE_HUB_SPEC.centerZ);

  // -------------------------------------------------------------------------
  // 0. Blender 5.3 Celestial Dawn Observatory Rotunda Fast-Path (`sunrise_hub.glb`)
  // -------------------------------------------------------------------------
  if (opts.blenderAsset) {
    const model = opts.blenderAsset.clone(true);
    const capizMats: THREE.MeshStandardMaterial[] = [];
    const sunCoreMats: THREE.MeshStandardMaterial[] = [];
    const moonPearlMats: THREE.MeshStandardMaterial[] = [];
    const starGlowMats: THREE.MeshStandardMaterial[] = [];

    model.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const matName = mats[0]?.name ?? '';
      const isEmissiveAccent =
        matName === 'Mat_Hub_CapizGlow' ||
        matName === 'Mat_Hub_SunCore' ||
        matName === 'Mat_Hub_MoonPearl' ||
        matName === 'Mat_Hub_StarGlow';
      obj.castShadow = !isEmissiveAccent;
      obj.receiveShadow = true;

      for (const m of mats) {
        if (!(m instanceof THREE.MeshStandardMaterial)) continue;
        if (m.name === 'Mat_Hub_CapizGlow') {
          m.toneMapped = true;
          capizMats.push(m);
        } else if (m.name === 'Mat_Hub_SunCore') {
          m.toneMapped = true;
          sunCoreMats.push(m);
        } else if (m.name === 'Mat_Hub_MoonPearl') {
          m.toneMapped = true;
          moonPearlMats.push(m);
        } else if (m.name === 'Mat_Hub_StarGlow') {
          m.toneMapped = true;
          starGlowMats.push(m);
        }
      }
    });
    sh.add(model);

    // Bind animated astronomical subtrees & prevent static batching from freezing them
    const armillaryNode = model.getObjectByName('SunriseHub_ArmillaryRings') ?? null;
    const orreryOuterNode = model.getObjectByName('SunriseHub_Orrery_Outer') ?? null;
    const orreryMoonNode = model.getObjectByName('SunriseHub_Orrery_Moon') ?? null;
    if (armillaryNode) markDynamicSubtree(armillaryNode);
    if (orreryOuterNode) markDynamicSubtree(orreryOuterNode);
    if (orreryMoonNode) markDynamicSubtree(orreryMoonNode);

    // Balanced warm interior illumination from the suspended Sun-and-Moon Orrery & glowing Capiz clerestory
    const orreryLight = new THREE.PointLight(0xffc96d, 18.0, 26.0, 1.35);
    orreryLight.position.set(0, 4.1, 0);
    sh.add(orreryLight);

    const vaultLight = new THREE.PointLight(0xffb858, 9.5, 16.5, 1.45);
    vaultLight.position.set(0, 8.75, 0);
    sh.add(vaultLight);

    // Subtle soft atmospheric halos on the Orrery Sun Core & Dawn Armillary Spire
    addOptionalGlow(sh, 0, 4.1, 0, 2.6, glowGoldMat, true);
    addOptionalGlow(sh, 0, 13.55, 0, 2.8, glowGoldMat, true);

    // Restrained warm architectural uplight washes along the 8 Narra & adobe columns
    const washTex = getUplightWashTexture();
    const uplightWashMat = new THREE.MeshBasicMaterial({
      map: washTex,
      color: 0xffcf7e,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const uplightCones: THREE.Mesh[] = [];
    const uplightConeGeo = new THREE.ConeGeometry(0.52, 2.4, 12, 1, true);
    for (let i = 0; i < SUNRISE_HUB_SPEC.columnCount; i++) {
      const ang = ((i + 0.5) / SUNRISE_HUB_SPEC.columnCount) * Math.PI * 2;
      const ux = Math.sin(ang) * (SUNRISE_HUB_SPEC.columnRingRadius - 0.48);
      const uz = Math.cos(ang) * (SUNRISE_HUB_SPEC.columnRingRadius - 0.48);
      const cone = new THREE.Mesh(uplightConeGeo, uplightWashMat);
      cone.position.set(ux, SUNRISE_HUB_SPEC.terraceY + 1.25, uz);
      cone.rotation.x = Math.PI;
      sh.add(cone);
      uplightCones.push(cone);
    }

    let glowsEnabled = true;
    let isEco = false;
    const applyUplightVisibility = () => {
      const showCones = glowsEnabled && !isEco;
      for (let i = 0; i < uplightCones.length; i++) {
        uplightCones[i].visible = showCones;
      }
    };

    const setMood = (mood: LightingMood) => {
      const cfg =
        mood === 'golden'
          ? { capiz: 0.62, sun: 1.05, moon: 0.65, star: 0.78, wash: 0.18, orrery: 11.0, vault: 5.5 }
          : mood === 'starlight'
          ? { capiz: 1.38, sun: 1.85, moon: 1.35, star: 1.55, wash: 0.46, orrery: 20.5, vault: 11.5 }
          : { capiz: 1.05, sun: 1.45, moon: 1.02, star: 1.22, wash: 0.32, orrery: 16.0, vault: 8.5 };

      for (const m of capizMats) m.emissiveIntensity = cfg.capiz;
      for (const m of sunCoreMats) m.emissiveIntensity = cfg.sun;
      for (const m of moonPearlMats) m.emissiveIntensity = cfg.moon;
      for (const m of starGlowMats) m.emissiveIntensity = cfg.star;
      uplightWashMat.opacity = cfg.wash;
      orreryLight.intensity = cfg.orrery;
      vaultLight.intensity = cfg.vault;
    };

    const setGlowsVisible = (visible: boolean, eco: boolean) => {
      glowsEnabled = visible;
      isEco = eco;
      applyUplightVisibility();
    };

    const update = (t: number) => {
      if (armillaryNode) {
        armillaryNode.rotation.y = t * 0.24;
        armillaryNode.rotation.z = Math.sin(t * 0.18) * 0.12;
      }
      if (orreryOuterNode) {
        orreryOuterNode.rotation.y = t * 0.26;
        orreryOuterNode.rotation.x = Math.sin(t * 0.21) * 0.055;
      }
      if (orreryMoonNode) {
        orreryMoonNode.rotation.y = -t * 0.42;
        orreryMoonNode.rotation.z = Math.cos(t * 0.28) * 0.07;
      }
    };

    const dummySolarRing = new THREE.Group();
    sh.add(dummySolarRing);

    return {
      group: sh,
      sunriseSolarRing: dummySolarRing,
      setMood,
      setGlowsVisible,
      update,
    };
  }

  // -------------------------------------------------------------------------
  // 1. Curated Heritage Neoclassical Material Palette
  // -------------------------------------------------------------------------
  const flutedTex = getFlutedLimestoneTextures(maxAniso);
  const compassTex = getCompassFloorTextures(maxAniso);
  const plaqueTex = getFriezePlaqueTexture(maxAniso);
  const washTex = getUplightWashTexture();

  const limestoneMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: stuccoTex,
      bumpMap: stuccoBump,
      color: 0xe6dcc8, // warm Manila limestone
      roughness: 0.78,
      metalness: 0.04,
    }),
    0.04
  );

  const travertinePlinthMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: stuccoTex,
      bumpMap: stuccoBump,
      color: 0xcabca4, // weathered travertine steps
      roughness: 0.82,
      metalness: 0.04,
    }),
    0.05
  );

  const carvedTrimStoneMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: stuccoTex,
      bumpMap: stuccoBump,
      color: 0xede5d4, // crisp lighter carved stone capitals & cornices
      roughness: 0.72,
      metalness: 0.05,
    }),
    0.035
  );

  const flutedColMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: flutedTex.map,
      bumpMap: flutedTex.bumpMap,
      color: 0xf0e7d6,
      roughness: 0.72,
      metalness: 0.05,
    }),
    0.09
  );

  const royalMaroonFriezeMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: stuccoTex,
      bumpMap: stuccoBump,
      color: 0x5d1525, // deep heritage Royal Maroon
      roughness: 0.56,
      metalness: 0.1,
    }),
    0.035
  );

  const domePatinaMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: stuccoTex,
      bumpMap: stuccoBump,
      color: 0x5c222b, // dignified patinated heritage maroon-bronze dome
      roughness: 0.44,
      metalness: 0.34,
    }),
    0.035
  );

  const narraTimberMat = new THREE.MeshStandardMaterial({
    color: 0x3c2216, // deep polished Narra mahogany coffered ceiling
    roughness: 0.58,
    metalness: 0.08,
  });

  const antiqueBronzeMat = new THREE.MeshStandardMaterial({
    color: 0x5a4327, // patinated wrought/cast bronze hardware & dome ribs
    roughness: 0.38,
    metalness: 0.78,
  });

  const burnishedGoldMat = new THREE.MeshStandardMaterial({
    color: 0xdcb854, // museum-grade gilded bronze-gold for sun crest & fine fillets
    emissive: 0x6b4710,
    emissiveIntensity: 0.22,
    roughness: 0.26,
    metalness: 0.84,
  });

  const sunCrestCoreMat = new THREE.MeshStandardMaterial({
    color: 0xffeba8,
    emissive: 0xffbd42,
    emissiveIntensity: 0.72,
    roughness: 0.24,
    metalness: 0.55,
  });

  const capizLanternMat = new THREE.MeshStandardMaterial({
    color: 0xfff4da,
    emissive: 0xffca72,
    emissiveIntensity: 1.05,
    roughness: 0.32,
    metalness: 0.06,
  });

  const uplightLensMat = new THREE.MeshStandardMaterial({
    color: 0xfff5dc,
    emissive: 0xffce74,
    emissiveIntensity: 1.35,
    roughness: 0.2,
    metalness: 0.1,
  });

  const uplightWashMat = new THREE.MeshBasicMaterial({
    map: washTex,
    color: 0xffd185,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const friezePlaqueMat = new THREE.MeshStandardMaterial({
    map: plaqueTex,
    emissiveMap: plaqueTex,
    emissive: 0xffda8a,
    emissiveIntensity: 0.36,
    roughness: 0.42,
    metalness: 0.22,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // -------------------------------------------------------------------------
  // 2. Tier 1: 3-Step Travertine Stylobate & 4 Walkable Cardinal Staircases
  // -------------------------------------------------------------------------
  const [rStep1, rStep2, rStep3] = SUNRISE_HUB_SPEC.stepRadii;
  const stepSpecs = [
    { rTop: rStep1, rBot: rStep1 + 0.08, y: 0.11, h: 0.22, mat: travertinePlinthMat },
    { rTop: rStep2, rBot: rStep2 + 0.06, y: 0.33, h: 0.22, mat: travertinePlinthMat },
    { rTop: rStep3, rBot: rStep3 + 0.06, y: 0.55, h: 0.22, mat: limestoneMat },
  ];
  const stylobateDetail = new THREE.Group();
  for (const s of stepSpecs) {
    const tier = new THREE.Mesh(new THREE.CylinderGeometry(s.rTop, s.rBot, s.h, 48), s.mat);
    tier.position.y = s.y;
    tier.receiveShadow = true;
    sh.add(tier);

    // Subtle brushed-bronze step nosing fillet (Eco detail)
    const nosing = new THREE.Mesh(
      new THREE.TorusGeometry(s.rTop - 0.01, 0.018, 6, 48),
      antiqueBronzeMat
    );
    nosing.rotation.x = Math.PI / 2;
    nosing.position.y = s.y + s.h * 0.5;
    stylobateDetail.add(nosing);
  }
  addDetail(sh, stylobateDetail);

  // 4 Cardinal Ceremonial Approach Staircases (South Grand + East/North/West Secondary)
  const cardinalStairs = [
    { ang: 0, width: 2.78, grand: true }, // South (faces North Sunrise Spoke promenade)
    { ang: Math.PI / 2, width: 2.28, grand: false }, // East
    { ang: Math.PI, width: 2.28, grand: false }, // North
    { ang: (Math.PI * 3) / 2, width: 2.28, grand: false }, // West
  ];
  for (const cs of cardinalStairs) {
    const stairGrp = new THREE.Group();
    stairGrp.rotation.y = cs.ang;
    for (let st = 0; st < 3; st++) {
      const treadW = cs.width - st * 0.14;
      const treadZ = 6.08 - st * 0.34;
      const treadH = 0.22;
      const tread = new THREE.Mesh(
        new THREE.BoxGeometry(treadW, treadH, 0.38),
        st === 2 ? limestoneMat : travertinePlinthMat
      );
      tread.position.set(0, 0.11 + st * 0.22, treadZ);
      tread.receiveShadow = true;
      stairGrp.add(tread);

      // Subtle inset bronze safety nosing strip
      const strip = new THREE.Mesh(new THREE.BoxGeometry(treadW - 0.08, 0.018, 0.035), antiqueBronzeMat);
      strip.position.set(0, 0.224 + st * 0.22, treadZ + 0.175);
      addDetail(stairGrp, strip);
    }

    // Low sculpted travertine cheek curbs flanking only the grand South approach staircase
    if (cs.grand) {
      for (const side of [-1, 1]) {
        const cx = side * SUNRISE_HUB_SPEC.southCheekHalfSpanX;
        const cheek = new THREE.Mesh(
          new THREE.BoxGeometry(
            SUNRISE_HUB_SPEC.southCheekWidth,
            0.52,
            SUNRISE_HUB_SPEC.southCheekDepth
          ),
          travertinePlinthMat
        );
        cheek.position.set(cx, 0.26, SUNRISE_HUB_SPEC.southCheekLocalZ);
        cheek.castShadow = true;
        cheek.receiveShadow = true;
        stairGrp.add(cheek);

        const cheekCap = new THREE.Mesh(
          new THREE.BoxGeometry(
            SUNRISE_HUB_SPEC.southCheekWidth + 0.06,
            0.07,
            SUNRISE_HUB_SPEC.southCheekDepth + 0.06
          ),
          carvedTrimStoneMat
        );
        cheekCap.position.set(cx, 0.555, SUNRISE_HUB_SPEC.southCheekLocalZ);
        stairGrp.add(cheekCap);

        // Low recessed bronze step-guide lantern bezel inset into each South cheek curb
        const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.04), antiqueBronzeMat);
        bezel.position.set(cx, 0.34, SUNRISE_HUB_SPEC.southCheekLocalZ + 0.36);
        stairGrp.add(bezel);
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.055, 0.046), uplightLensMat);
        lens.position.set(cx, 0.34, SUNRISE_HUB_SPEC.southCheekLocalZ + 0.365);
        stairGrp.add(lens);
      }
    }
    sh.add(stairGrp);
  }

  // -------------------------------------------------------------------------
  // 3. Tier 2: Inlaid Marble, Basalt & Brushed-Brass 9-Ray Sunrise Compass Floor
  // -------------------------------------------------------------------------
  const compassFloorMat = registerBumpMat(
    new THREE.MeshStandardMaterial({
      map: compassTex.map,
      roughnessMap: compassTex.roughnessMap,
      bumpMap: compassTex.bumpMap,
      roughness: 0.88, // modulated cleanly by roughnessMap (stone ~0.68, brass ~0.24)
      metalness: 0.16,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    0.025
  );
  const compassDisc = new THREE.Mesh(new THREE.CircleGeometry(5.26, 64), compassFloorMat);
  compassDisc.rotation.x = -Math.PI / 2;
  compassDisc.position.y = SUNRISE_HUB_SPEC.terraceY + 0.012;
  compassDisc.receiveShadow = true;
  sh.add(compassDisc);

  // -------------------------------------------------------------------------
  // 4. Tier 3: Open 12-Column Fluted Neoclassical Peristyle + Recessed Uplighting
  // -------------------------------------------------------------------------
  // Smooth LatheGeometry classical column profile (Attic base -> entasis shaft -> astragal -> echinus capital)
  // Sits cleanly on the 0.20m square plinth (local y = 0.0 .. 4.06m, meeting square abacus at 4.06..4.20m)
  const colProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.285, 0.0), // lower Attic torus base
    new THREE.Vector2(0.295, 0.05),
    new THREE.Vector2(0.268, 0.1),
    new THREE.Vector2(0.242, 0.15), // scotia concave waist
    new THREE.Vector2(0.262, 0.21), // upper Attic torus
    new THREE.Vector2(0.232, 0.26), // apophyge fillet
    new THREE.Vector2(0.226, 0.42), // lower shaft
    new THREE.Vector2(0.228, 1.35), // subtle classical entasis swell at 1/3 height
    new THREE.Vector2(0.212, 2.55), // gentle taper
    new THREE.Vector2(0.194, 3.62), // upper shaft neck
    new THREE.Vector2(0.214, 3.68), // astragal necking ring
    new THREE.Vector2(0.196, 3.74),
    new THREE.Vector2(0.232, 3.88), // flared echinus bell capital
    new THREE.Vector2(0.285, 4.01),
    new THREE.Vector2(0.292, 4.06),
  ];
  const colLatheGeo = new THREE.LatheGeometry(colProfile, 24);
  const colPlinthGeo = new THREE.BoxGeometry(0.62, 0.2, 0.62);
  const colAbacusGeo = new THREE.BoxGeometry(0.64, 0.14, 0.64);
  const uplightBezelGeo = new THREE.CylinderGeometry(0.11, 0.125, 0.055, 14);
  const uplightLensGeo = new THREE.CylinderGeometry(0.082, 0.082, 0.06, 14);
  const uplightConeGeo = new THREE.CylinderGeometry(0.36, 0.12, 2.25, 14, 1, true);
  uplightConeGeo.translate(0, 1.125, 0);

  const uplightCones: THREE.Mesh[] = [];
  const baseY = SUNRISE_HUB_SPEC.terraceY;
  const colRingR = SUNRISE_HUB_SPEC.columnRingRadius;
  const colCount = SUNRISE_HUB_SPEC.columnCount;

  for (let i = 0; i < colCount; i++) {
    const ang = ((i + 0.5) / colCount) * Math.PI * 2;
    const cx = Math.sin(ang) * colRingR;
    const cz = Math.cos(ang) * colRingR;

    const colGrp = new THREE.Group();
    colGrp.position.set(cx, baseY, cz);
    colGrp.rotation.y = ang;

    const plinth = new THREE.Mesh(colPlinthGeo, travertinePlinthMat);
    plinth.position.y = 0.1;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    colGrp.add(plinth);

    const shaft = new THREE.Mesh(colLatheGeo, flutedColMat);
    shaft.position.y = 0.2;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    colGrp.add(shaft);

    const abacus = new THREE.Mesh(colAbacusGeo, carvedTrimStoneMat);
    abacus.position.y = 4.33; // 0.20 + 4.06 + 0.07 -> top at 4.40m (world y = 5.06m)
    abacus.castShadow = true;
    colGrp.add(abacus);

    // Recessed architectural bronze floor uplight fixture at the inner foot of every column
    const bezel = new THREE.Mesh(uplightBezelGeo, antiqueBronzeMat);
    bezel.position.set(0, 0.028, -0.44);
    colGrp.add(bezel);
    const lens = new THREE.Mesh(uplightLensGeo, uplightLensMat);
    lens.position.set(0, 0.032, -0.44);
    colGrp.add(lens);

    // Subtle soft warm amber column-wash light cone angling gently across the fluted stone shaft
    const cone = new THREE.Mesh(uplightConeGeo, uplightWashMat);
    cone.position.set(0, 0.06, -0.42);
    cone.rotation.x = 0.13; // tilts gently toward the fluted limestone shaft
    markDynamicSubtree(cone);
    colGrp.add(cone);
    uplightCones.push(cone);

    sh.add(colGrp);
  }

  // -------------------------------------------------------------------------
  // 5. Low Carved Stone Balustrades on ONLY the 8 Non-Entrance Bays
  //    (4 Cardinal Bays at South/East/North/West Remain Wide Open!)
  // -------------------------------------------------------------------------
  const balusterProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.052, 0.0),
    new THREE.Vector2(0.056, 0.06),
    new THREE.Vector2(0.034, 0.14),
    new THREE.Vector2(0.058, 0.26), // classical vase belly
    new THREE.Vector2(0.048, 0.38),
    new THREE.Vector2(0.032, 0.48), // tapered neck
    new THREE.Vector2(0.052, 0.56),
    new THREE.Vector2(0.052, 0.6),
  ];
  const balusterGeo = new THREE.LatheGeometry(balusterProfile, 10);
  const stepAng = (Math.PI * 2) / colCount;
  const balDetailGrp = new THREE.Group();

  for (const bayIdx of SUNRISE_HUB_SPEC.balustradeBayIndices) {
    const startAng = ((bayIdx + 0.5) / colCount) * Math.PI * 2 + 0.065;
    const endAng = ((bayIdx + 1.5) / colCount) * Math.PI * 2 - 0.065;
    const midAng = (startAng + endAng) * 0.5;
    const arcR = SUNRISE_HUB_SPEC.balustradeRadius;

    // Sample smooth 3-point curve along the rotunda perimeter between adjacent column plinths
    const makeArcCurve = (yOffset: number) => {
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 8; s++) {
        const a = THREE.MathUtils.lerp(startAng, endAng, s / 8);
        pts.push(new THREE.Vector3(Math.sin(a) * arcR, baseY + yOffset, Math.cos(a) * arcR));
      }
      return new THREE.CatmullRomCurve3(pts);
    };

    // Lower stone balustrade curb (y = 0.66 .. 0.82)
    const curb = new THREE.Mesh(
      new THREE.TubeGeometry(makeArcCurve(0.09), 10, 0.1, 8, false),
      travertinePlinthMat
    );
    curb.scale.set(1, 0.9, 1);
    curb.receiveShadow = true;
    sh.add(curb);

    // Upper molded limestone coping rail (y = 1.46)
    const coping = new THREE.Mesh(
      new THREE.TubeGeometry(makeArcCurve(0.8), 10, 0.095, 8, false),
      carvedTrimStoneMat
    );
    coping.castShadow = true;
    sh.add(coping);

    // Slim patinated antique-bronze top handrail crowning the stone coping (y = 1.56)
    const rail = new THREE.Mesh(
      new THREE.TubeGeometry(makeArcCurve(0.895), 10, 0.032, 6, false),
      antiqueBronzeMat
    );
    balDetailGrp.add(rail);

    // 5 classical vase-profile stone balusters per bay (Eco-cullable fine detail)
    for (let b = 0; b < 5; b++) {
      const ba = THREE.MathUtils.lerp(startAng + 0.05, endAng - 0.05, b / 4);
      const bal = new THREE.Mesh(balusterGeo, limestoneMat);
      bal.position.set(Math.sin(ba) * arcR, baseY + 0.16, Math.cos(ba) * arcR);
      bal.rotation.y = midAng;
      balDetailGrp.add(bal);
    }
  }
  addDetail(sh, balDetailGrp);

  // -------------------------------------------------------------------------
  // 6. Tier 4: Peristyle Arched Spandrels, Classical Entablature & Curved Frieze Plaque
  // -------------------------------------------------------------------------
  const entabBaseY = SUNRISE_HUB_SPEC.columnTopY; // 5.06m
  const bayChord = 2 * colRingR * Math.sin(stepAng * 0.5); // ~2.547m
  const archRadius = bayChord * 0.5 - 0.18; // ~1.09m clear semi-circular archivolt span
  const archGeo = new THREE.TorusGeometry(archRadius, 0.095, 8, 18, Math.PI);
  const keystoneGeo = new THREE.BoxGeometry(0.22, 0.28, 0.24);
  const openBaySet = new Set<number>(SUNRISE_HUB_SPEC.openBayIndices);

  for (let bayIdx = 0; bayIdx < colCount; bayIdx++) {
    const midAng = ((bayIdx + 1) / colCount) * Math.PI * 2;
    const chordR = colRingR * Math.cos(stepAng * 0.5);
    const archGrp = new THREE.Group();
    archGrp.position.set(Math.sin(midAng) * chordR, entabBaseY - archRadius - 0.02, Math.cos(midAng) * chordR);
    archGrp.rotation.y = midAng;

    const arch = new THREE.Mesh(archGeo, carvedTrimStoneMat);
    archGrp.add(arch);

    // Sculpted limestone keystone crowning each of the 4 open cardinal entrance arches
    if (openBaySet.has(bayIdx)) {
      const ks = new THREE.Mesh(keystoneGeo, carvedTrimStoneMat);
      ks.position.set(0, archRadius + 0.04, 0.05);
      archGrp.add(ks);
    }
    sh.add(archGrp);
  }

  // Stepped Circular Classical Architrave (y = 5.06 .. 5.36)
  const architraveProfile: THREE.Vector2[] = [
    new THREE.Vector2(4.62, 5.06),
    new THREE.Vector2(5.12, 5.06),
    new THREE.Vector2(5.12, 5.18),
    new THREE.Vector2(5.18, 5.22),
    new THREE.Vector2(5.18, 5.36),
    new THREE.Vector2(4.62, 5.36),
  ];
  const architraveMesh = new THREE.Mesh(new THREE.LatheGeometry(architraveProfile, 48), carvedTrimStoneMat);
  architraveMesh.castShadow = true;
  architraveMesh.receiveShadow = true;
  sh.add(architraveMesh);

  // Circular Royal Maroon Heritage Frieze Drum (y = 5.36 .. 5.84)
  const friezeMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(5.06, 5.06, 0.48, 48),
    royalMaroonFriezeMat
  );
  friezeMesh.position.y = 5.6;
  friezeMesh.castShadow = true;
  sh.add(friezeMesh);

  // Subtle slim antique-brass astragal moldings framing top & bottom of the maroon frieze
  for (const fy of [5.365, 5.835]) {
    const bead = new THREE.Mesh(new THREE.TorusGeometry(5.08, 0.028, 6, 48), burnishedGoldMat);
    bead.rotation.x = Math.PI / 2;
    bead.position.y = fy;
    sh.add(bead);
  }

  // Curved Engraved "SUNRISE HUB PAVILION" Bronze-and-Maroon Plaque integrated cleanly into South Frieze
  // CylinderGeometry thetaStart=0 faces +Z (South); radius 5.125 sits crisply proud of frieze & astragal beads
  const plaqueArcGeo = new THREE.CylinderGeometry(5.125, 5.125, 0.42, 24, 1, true, -0.44, 0.88);
  const plaqueMesh = new THREE.Mesh(plaqueArcGeo, friezePlaqueMat);
  plaqueMesh.position.y = 5.6;
  sh.add(plaqueMesh);

  // Projecting Stepped Classical Cornice (y = 5.84 .. 6.18)
  const corniceProfile: THREE.Vector2[] = [
    new THREE.Vector2(4.56, 5.84),
    new THREE.Vector2(5.1, 5.84),
    new THREE.Vector2(5.22, 5.92),
    new THREE.Vector2(5.48, 6.02),
    new THREE.Vector2(5.54, 6.14),
    new THREE.Vector2(5.48, 6.18),
    new THREE.Vector2(4.06, 6.18),
  ];
  const corniceMesh = new THREE.Mesh(new THREE.LatheGeometry(corniceProfile, 48), carvedTrimStoneMat);
  corniceMesh.castShadow = true;
  corniceMesh.receiveShadow = true;
  sh.add(corniceMesh);

  // 48 Carved Classical Dentil Blocks nestled beneath the cornice soffit (Eco detail)
  const dentilGrp = new THREE.Group();
  const dentilGeo = new THREE.BoxGeometry(0.14, 0.1, 0.14);
  for (let d = 0; d < 48; d++) {
    const da = (d / 48) * Math.PI * 2;
    const dentil = new THREE.Mesh(dentilGeo, carvedTrimStoneMat);
    dentil.position.set(Math.sin(da) * 5.2, 5.89, Math.cos(da) * 5.2);
    dentil.rotation.y = da;
    dentilGrp.add(dentil);
  }
  addDetail(sh, dentilGrp);

  // -------------------------------------------------------------------------
  // 7. Tier 5: Coffered Narra Mahogany Interior Ceiling & Wrought-Bronze Capiz Chandelier
  // -------------------------------------------------------------------------
  // Solid interior soffit ring + recessed dome ceiling so Walk Mode views looking upward look rich and authentic
  const outerSoffit = new THREE.Mesh(
    new THREE.RingGeometry(1.62, 4.78, 36),
    narraTimberMat
  );
  outerSoffit.rotation.x = Math.PI / 2; // faces downward toward the compass floor
  outerSoffit.position.y = 5.22;
  sh.add(outerSoffit);

  // Recessed warm ivory-gold central oculus ceiling dome cap
  const oculusCeiling = new THREE.Mesh(
    new THREE.CircleGeometry(1.66, 32),
    new THREE.MeshStandardMaterial({
      color: 0x4d2a1b,
      roughness: 0.62,
      metalness: 0.08,
    })
  );
  oculusCeiling.rotation.x = Math.PI / 2;
  oculusCeiling.position.y = 5.62;
  sh.add(oculusCeiling);

  // Inner cylindrical coffer drum wall bridging y=5.22 up to y=5.62
  const oculusWall = new THREE.Mesh(
    new THREE.CylinderGeometry(1.64, 1.64, 0.42, 32, 1, true),
    narraTimberMat
  );
  oculusWall.material.side = THREE.BackSide;
  oculusWall.position.y = 5.42;
  sh.add(oculusWall);

  // 12 Radial Narra Mahogany Ceiling Ribs + Intermediate Coffer Ring + Antique-Bronze Oculus Collar
  const ribGeo = new THREE.BoxGeometry(0.18, 0.18, 3.06);
  for (let i = 0; i < colCount; i++) {
    const ang = ((i + 0.5) / colCount) * Math.PI * 2;
    const rib = new THREE.Mesh(ribGeo, narraTimberMat);
    rib.position.set(Math.sin(ang) * 3.16, 5.14, Math.cos(ang) * 3.16);
    rib.rotation.y = ang;
    sh.add(rib);
  }
  const midCofferRing = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.08, 6, 36), narraTimberMat);
  midCofferRing.rotation.x = Math.PI / 2;
  midCofferRing.position.y = 5.15;
  sh.add(midCofferRing);

  const oculusBronzeRing = new THREE.Mesh(new THREE.TorusGeometry(1.64, 0.065, 8, 32), antiqueBronzeMat);
  oculusBronzeRing.rotation.x = Math.PI / 2;
  oculusBronzeRing.position.y = 5.21;
  sh.add(oculusBronzeRing);

  // Suspended Wrought-Bronze & Capiz-Shell Heritage Chandelier (hangs cleanly at y = 3.55 .. 5.60)
  const chand = new THREE.Group();
  chand.position.set(0, 5.6, 0);

  const canopyRosette = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 0.14, 16), antiqueBronzeMat);
  canopyRosette.position.y = -0.07;
  chand.add(canopyRosette);

  const stemRod = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.88, 8), antiqueBronzeMat);
  stemRod.position.y = -1.0;
  chand.add(stemRod);

  // Lower wrought-bronze ring (8 warm capiz lanterns) + upper ring (4 capiz lanterns)
  const lowerRing = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.038, 8, 28), antiqueBronzeMat);
  lowerRing.rotation.x = Math.PI / 2;
  lowerRing.position.y = -1.78;
  chand.add(lowerRing);

  const upperRing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.03, 8, 20), antiqueBronzeMat);
  upperRing.rotation.x = Math.PI / 2;
  upperRing.position.y = -1.26;
  chand.add(upperRing);

  const lanternShadeGeo = new THREE.CylinderGeometry(0.095, 0.082, 0.24, 10);
  const lanternCapGeo = new THREE.ConeGeometry(0.115, 0.06, 10);
  const spokeGeo = new THREE.CylinderGeometry(0.018, 0.018, 1.12, 6);

  for (let k = 0; k < 8; k++) {
    const ka = (k / 8) * Math.PI * 2;
    const lx = Math.cos(ka) * 1.12;
    const lz = Math.sin(ka) * 1.12;

    const shade = new THREE.Mesh(lanternShadeGeo, capizLanternMat);
    shade.position.set(lx, -1.66, lz);
    chand.add(shade);

    const cap = new THREE.Mesh(lanternCapGeo, antiqueBronzeMat);
    cap.position.set(lx, -1.52, lz);
    chand.add(cap);

    if (k % 2 === 0) {
      const spoke = new THREE.Mesh(spokeGeo, antiqueBronzeMat);
      spoke.position.set(lx * 0.5, -1.78, lz * 0.5);
      spoke.rotation.z = Math.PI / 2;
      spoke.rotation.y = -ka;
      chand.add(spoke);

      // Upper tier spoke & lantern anchored solidly to central stemRod
      const ua = ka + Math.PI / 4;
      const ux = Math.cos(ua) * 0.56;
      const uz = Math.sin(ua) * 0.56;
      const uSpoke = new THREE.Mesh(spokeGeo, antiqueBronzeMat);
      uSpoke.scale.set(0.85, 0.5, 0.85);
      uSpoke.position.set(ux * 0.5, -1.26, uz * 0.5);
      uSpoke.rotation.z = Math.PI / 2;
      uSpoke.rotation.y = -ua;
      chand.add(uSpoke);

      const uShade = new THREE.Mesh(lanternShadeGeo, capizLanternMat);
      uShade.scale.setScalar(0.84);
      uShade.position.set(ux, -1.16, uz);
      chand.add(uShade);
    }
  }

  // Central translucent capiz pendant globe + finial drop
  const centerGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), capizLanternMat);
  centerGlobe.position.y = -1.96;
  chand.add(centerGlobe);
  const centerFinial = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 8), antiqueBronzeMat);
  centerFinial.rotation.x = Math.PI;
  centerFinial.position.y = -2.22;
  chand.add(centerFinial);
  sh.add(chand);

  // Warm interior chandelier PointLight (managed automatically by DynamicPointLightPool)
  const interiorLight = new THREE.PointLight(0xffcf82, 16.0, 20, 1.25);
  interiorLight.position.set(0, 3.85, 0);
  sh.add(interiorLight);

  // -------------------------------------------------------------------------
  // 8. Tier 6: Sloped Transition Apron & Louvered Capiz Clerestory Drum (y = 6.18 .. 7.56)
  // -------------------------------------------------------------------------
  const apronProfile: THREE.Vector2[] = [
    new THREE.Vector2(5.42, 6.16),
    new THREE.Vector2(4.2, 6.52),
    new THREE.Vector2(4.12, 6.58),
    new THREE.Vector2(3.92, 6.58),
  ];
  const roofApron = new THREE.Mesh(new THREE.LatheGeometry(apronProfile, 48), domePatinaMat);
  roofApron.castShadow = true;
  roofApron.receiveShadow = true;
  sh.add(roofApron);

  // Recessed backlit capiz clerestory cylinder + 12 carved limestone pilasters & timber louvers
  const clereCore = new THREE.Mesh(
    new THREE.CylinderGeometry(3.92, 3.92, 0.86, 36),
    capizWinMat
  );
  clereCore.position.y = 6.96;
  sh.add(clereCore);

  const clerePilasterGeo = new THREE.BoxGeometry(0.32, 0.9, 0.24);
  const clereLouverGeo = new THREE.BoxGeometry(1.74, 0.045, 0.08);
  const clereDetail = new THREE.Group();
  for (let c = 0; c < 12; c++) {
    const ca = ((c + 0.5) / 12) * Math.PI * 2;
    const pil = new THREE.Mesh(clerePilasterGeo, limestoneMat);
    pil.position.set(Math.sin(ca) * 3.98, 6.96, Math.cos(ca) * 3.98);
    pil.rotation.y = ca;
    sh.add(pil);

    // Subtle horizontal louver transoms across each clerestory bay (Eco detail)
    const bayAng = (c / 12) * Math.PI * 2;
    for (const ly of [6.78, 7.12]) {
      const louv = new THREE.Mesh(clereLouverGeo, narraTimberMat);
      louv.position.set(Math.sin(bayAng) * 3.96, ly, Math.cos(bayAng) * 3.96);
      louv.rotation.y = bayAng;
      clereDetail.add(louv);
    }
  }
  addDetail(sh, clereDetail);

  // Circular Clerestory Drum Cornice (y = 7.36 .. 7.58)
  const drumCorniceProfile: THREE.Vector2[] = [
    new THREE.Vector2(3.86, 7.36),
    new THREE.Vector2(4.14, 7.42),
    new THREE.Vector2(4.24, 7.52),
    new THREE.Vector2(4.2, 7.58),
    new THREE.Vector2(3.88, 7.58),
  ];
  const drumCornice = new THREE.Mesh(
    new THREE.LatheGeometry(drumCorniceProfile, 48),
    carvedTrimStoneMat
  );
  drumCornice.castShadow = true;
  sh.add(drumCornice);

  // -------------------------------------------------------------------------
  // 9. Tier 7: Single Continuous Classical Standing-Seam Heritage Dome (y = 7.56 .. 11.48)
  //    (No stacked second cupola roof — single clean closed dome crowned directly by the Sunrise Crest)
  // -------------------------------------------------------------------------
  const domePts: THREE.Vector2[] = [];
  const domeBaseY = 7.56;
  const domeHeight = 3.92;
  const domeBaseR = 4.02;
  const domeTopR = 0.24;
  const domeSteps = 22;
  for (let s = 0; s <= domeSteps; s++) {
    const t = s / domeSteps;
    // Graceful neoclassical hemispherical-ogee dome closing cleanly to the bronze finial collar
    const theta = t * (Math.PI * 0.5);
    const r = THREE.MathUtils.lerp(domeBaseR, domeTopR, Math.pow(Math.sin(theta), 1.42));
    const y = domeBaseY + Math.sin(t * Math.PI * 0.5) * domeHeight;
    domePts.push(new THREE.Vector2(r, y));
  }
  const domeMesh = new THREE.Mesh(new THREE.LatheGeometry(domePts, 48), domePatinaMat);
  domeMesh.castShadow = true;
  domeMesh.receiveShadow = true;
  sh.add(domeMesh);

  // 12 Delicate Curved Patinated-Bronze Standing-Seam Meridian Ribs hugging the dome profile
  const domeRibGrp = new THREE.Group();
  for (let ri = 0; ri < 12; ri++) {
    const ra = ((ri + 0.5) / 12) * Math.PI * 2;
    const ribPts = domePts.map(
      (p) => new THREE.Vector3(Math.sin(ra) * (p.x + 0.03), p.y, Math.cos(ra) * (p.x + 0.03))
    );
    const ribCurve = new THREE.CatmullRomCurve3(ribPts);
    const ribMesh = new THREE.Mesh(
      new THREE.TubeGeometry(ribCurve, 16, 0.038, 6, false),
      antiqueBronzeMat
    );
    domeRibGrp.add(ribMesh);
  }
  addDetail(sh, domeRibGrp);

  // Turned cast-bronze finial pedestal collar seated directly on the single dome apex (y = 11.42 .. 12.22)
  const finialBasePts: THREE.Vector2[] = [
    new THREE.Vector2(0.62, 11.38),
    new THREE.Vector2(0.52, 11.54),
    new THREE.Vector2(0.32, 11.72),
    new THREE.Vector2(0.36, 11.9),
    new THREE.Vector2(0.22, 12.16),
  ];
  const finialPedestal = new THREE.Mesh(
    new THREE.LatheGeometry(finialBasePts, 20),
    antiqueBronzeMat
  );
  sh.add(finialPedestal);

  // -------------------------------------------------------------------------
  // 10. Tier 8: Sculpted Cast-Bronze & Gilded 9-Ray Sunrise Crest Atop the Dome
  //     Clean, museum-grade 360° skyline centerpiece — zero facade clipping!
  // -------------------------------------------------------------------------
  const sunCrest = new THREE.Group();
  sunCrest.position.set(0, 13.06, 0);

  // Architectural cast-bronze crescent cradle anchoring the sun medallion onto the finial pedestal
  const cradleArc = new THREE.Mesh(
    new THREE.TorusGeometry(0.98, 0.075, 8, 24, Math.PI * 0.64),
    antiqueBronzeMat
  );
  cradleArc.rotation.z = Math.PI + (Math.PI - Math.PI * 0.64) * 0.5;
  sunCrest.add(cradleArc);

  const cradleNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.42, 12), antiqueBronzeMat);
  cradleNeck.position.y = -0.96;
  sunCrest.add(cradleNeck);

  // Sculpted double-sided medallion ring & glowing warm antique-gold solar disc
  const bronzeRim = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.085, 10, 32), antiqueBronzeMat);
  sunCrest.add(bronzeRim);
  const goldInnerRim = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.045, 8, 28), burnishedGoldMat);
  sunCrest.add(goldInnerRim);

  const coreDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.16, 28), sunCrestCoreMat);
  coreDisc.rotation.x = Math.PI / 2;
  sunCrest.add(coreDisc);

  // Gently rotating double-sided gilded filigree sun medallion (animated via sunriseSolarRing.rotation.z)
  const innerFiligree = new THREE.Group();
  const boss = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), burnishedGoldMat);
  boss.scale.set(1, 1, 0.55);
  innerFiligree.add(boss);

  const filigreeSpokeGeo = new THREE.ConeGeometry(0.052, 0.44, 4);
  for (let si = 0; si < 12; si++) {
    const sa = (si / 12) * Math.PI * 2;
    const spoke = new THREE.Mesh(filigreeSpokeGeo, burnishedGoldMat);
    spoke.position.set(Math.cos(sa) * 0.42, Math.sin(sa) * 0.42, 0);
    spoke.rotation.z = sa - Math.PI / 2;
    spoke.scale.set(1, 1, 0.6);
    innerFiligree.add(spoke);
  }
  markDynamicSubtree(innerFiligree);
  sunCrest.add(innerFiligree);

  // 9 Sculpted Faceted Cast-Bronze & Burnished-Gold Sun Rays fanning cleanly across the upper skyline arc
  const rayCount = 9;
  for (let i = 0; i < rayCount; i++) {
    const a = THREE.MathUtils.lerp(-Math.PI * 0.42, Math.PI * 0.42, i / (rayCount - 1));
    const isMajor = i % 2 === 0;
    const len = isMajor ? 1.82 : 1.28;
    const baseW = isMajor ? 0.21 : 0.15;

    const rayGrp = new THREE.Group();
    rayGrp.position.set(Math.sin(a) * (0.92 + len * 0.46), Math.cos(a) * (0.92 + len * 0.46), 0);
    rayGrp.rotation.z = -a;

    // Sculpted cast-bronze structural backing diamond
    const bronzeBody = new THREE.Mesh(
      new THREE.ConeGeometry(baseW, len, 4),
      antiqueBronzeMat
    );
    bronzeBody.scale.set(1, 1, 0.42);
    rayGrp.add(bronzeBody);

    // Burnished antique-gold raised crest ridge on BOTH front & back so the crest gleams 360°
    const goldCrest = new THREE.Mesh(
      new THREE.ConeGeometry(baseW * 0.56, len * 0.9, 4),
      burnishedGoldMat
    );
    goldCrest.scale.set(1, 1, 0.62);
    rayGrp.add(goldCrest);

    sunCrest.add(rayGrp);

    // Delicate cast-bronze intermediate needle rays (Eco detail)
    if (i < rayCount - 1) {
      const na = a + (Math.PI * 0.84) / ((rayCount - 1) * 2);
      const needle = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.78, 4), burnishedGoldMat);
      needle.position.set(Math.sin(na) * 1.32, Math.cos(na) * 1.32, 0);
      needle.rotation.z = -na;
      needle.scale.set(1, 1, 0.45);
      addDetail(sunCrest, needle);
    }
  }
  sh.add(sunCrest);

  // Restrained warm architectural crown halo at the cupola lantern/crest (replaces old 15.5 washout blob!)
  addOptionalGlow(sh, 0, 12.85, 0, 4.8, glowGoldMat, true);

  // -------------------------------------------------------------------------
  // 12. Lighting Mood & Glow Visibility Synchronization
  // -------------------------------------------------------------------------
  let glowsEnabled = true;
  let isEco = false;

  const applyUplightVisibility = () => {
    const showCones = glowsEnabled && !isEco;
    for (let i = 0; i < uplightCones.length; i++) {
      uplightCones[i].visible = showCones;
    }
  };

  const setMood = (mood: LightingMood) => {
    if (mood === 'golden') {
      // Warm Golden Hour sunlight: restrained architectural uplighting, natural limestone & gleaming bronze-gold
      uplightWashMat.opacity = 0.24;
      uplightLensMat.emissiveIntensity = 0.72;
      capizLanternMat.emissiveIntensity = 0.65;
      sunCrestCoreMat.emissiveIntensity = 0.48;
      burnishedGoldMat.emissiveIntensity = 0.14;
      friezePlaqueMat.emissiveIntensity = 0.22;
      interiorLight.intensity = 10.5;
    } else if (mood === 'starlight') {
      // Rich moonlit starlight night: warm golden architectural uplighting & inviting glowing colonnade interior
      uplightWashMat.opacity = 0.56;
      uplightLensMat.emissiveIntensity = 1.65;
      capizLanternMat.emissiveIntensity = 1.35;
      sunCrestCoreMat.emissiveIntensity = 0.95;
      burnishedGoldMat.emissiveIntensity = 0.3;
      friezePlaqueMat.emissiveIntensity = 0.52;
      interiorLight.intensity = 20.0;
    } else {
      // Golden twilight (default): balanced warm heritage museum glow
      uplightWashMat.opacity = 0.42;
      uplightLensMat.emissiveIntensity = 1.35;
      capizLanternMat.emissiveIntensity = 1.05;
      sunCrestCoreMat.emissiveIntensity = 0.72;
      burnishedGoldMat.emissiveIntensity = 0.22;
      friezePlaqueMat.emissiveIntensity = 0.36;
      interiorLight.intensity = 16.0;
    }
  };

  const setGlowsVisible = (visible: boolean, eco: boolean) => {
    glowsEnabled = visible;
    isEco = eco;
    applyUplightVisibility();
  };

  // Tag Eco detail groups cleanly for static optimization compatibility
  markEcoDetail(stylobateDetail);
  markEcoDetail(balDetailGrp);
  markEcoDetail(dentilGrp);
  markEcoDetail(clereDetail);
  markEcoDetail(domeRibGrp);

  return {
    group: sh,
    sunriseSolarRing: innerFiligree,
    setMood,
    setGlowsVisible,
  };
}
