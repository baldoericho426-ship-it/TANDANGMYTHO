import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { markDynamicSubtree } from './SceneOptimizer';
import { applyTreeWindShader, WindUniforms } from './WindWeatherSystem';
import {
  createAcaciaTreeGeometries,
  createMahoganyTreeGeometries,
  createRealisticPalmGeometries,
  getTreeBarkTextures,
  getTreeFoliageTextures,
} from './RealisticTreeBuilder';
import { getRealisticMaterialLibrary } from './RealisticMaterials';
import {
  ALL_VEHICLE_KINDS,
  VEHICLE_DIMENSIONS,
  VehicleDesignKind,
  buildCombinedLightsGeometry,
  createVehicleMaterials,
  getVehiclePrototype,
} from './RealisticVehicleBuilder';

/* ============================================================================
 *  LAGUNA / SLEX SUBURBAN HORIZON, EXPRESSWAY, OVERPASS & GREENBELT BUILDER
 * ============================================================================
 *  Surrounds Tandang Mythos with an authentic Philippine twilight suburban
 *  landscape (San Pedro / Laguna / SLEX feel):
 *    - 6-lane divided SLEX-style South Expressway with overhead green gantries,
 *      Jersey barriers, cobra-head sodium streetlamps & Parkway Access Avenue
 *    - West-to-South Elevated Concrete Viaduct Overpass with fluted T-piers
 *    - North & East suburban perimeter boulevards
 *    - Composite multi-part Laguna lifestyle malls, mid-rise condos, BPO office
 *      blocks, Filipino townhouses/shophouses & distant Alabang horizon towers
 *    - Live 120+ vehicle instanced traffic across 12 sculpted designs (sedans,
 *      hatchbacks, sports coupes, SUVs, pickups, vans, jeepneys, buses, trucks,
 *      commuter scooters, sportbikes & cruisers with riders) and zero per-frame GC
 *    - 250+ extra wind-swayed roadside broadleaf trees & tropical palms
 * ========================================================================== */

export const SLEX_Z = 98;
export const SLEX_HALF_W = 12.2;
export const OVERPASS_X = -92;
export const OVERPASS_HALF_W = 7.6;
export const NORTH_BLVD_Z = -92;
export const NORTH_BLVD_HALF_W = 6.6;
export const EAST_BLVD_X = 104;
export const EAST_BLVD_HALF_W = 6.6;

/** Smooth cosine-bell vertical deck profile for the West-to-South elevated viaduct overpass. */
export function overpassElevationAt(z: number): number {
  const dz = Math.abs(z - SLEX_Z);
  if (dz <= 22) return 8.35;
  if (dz >= 64) return 0.24;
  const u = (dz - 22) / (64 - 22); // 0 at crest edge -> 1 at grade
  const smooth = 0.5 * (1 + Math.cos(u * Math.PI));
  return 0.24 + smooth * (8.35 - 0.24);
}

/** Vertical slope dy/dz of the elevated viaduct deck (for smooth vehicle pitch). */
function overpassSlopeAt(z: number): number {
  const eps = 0.4;
  return (overpassElevationAt(z + eps) - overpassElevationAt(z - eps)) / (2 * eps);
}

type BuildingKind = 'mall' | 'condo' | 'office' | 'townhouse' | 'shophouse' | 'horizon';

interface BuildingPlot {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rotY: number;
  kind: BuildingKind;
  variant: number;
  signText?: string;
}

/** Deterministic curated suburban building plots around the Laguna / SLEX perimeter. */
const BUILDING_PLOTS: BuildingPlot[] = [
  // ---- 1. South-Central & South-East Lifestyle Malls (Across SLEX) ----
  { x: 46, z: 136, w: 38, d: 22, h: 10.5, rotY: 0, kind: 'mall', variant: 0, signText: 'LAGUNA TOWN CENTER' },
  { x: -42, z: 138, w: 34, d: 20, h: 9.8, rotY: 0.04, kind: 'mall', variant: 1, signText: 'PLAZA SAN PEDRO' },
  { x: 146, z: 138, w: 32, d: 20, h: 9.5, rotY: -0.05, kind: 'mall', variant: 2, signText: 'SOUTHWAY COMMERCIAL' },
  { x: 146, z: 46, w: 28, d: 18, h: 9.0, rotY: -Math.PI / 2, kind: 'mall', variant: 0, signText: 'SAN PEDRO ARCADE' },

  // ---- 2. Suburban Mid-Rise Condominiums (6-13 stories, Laguna / Alabang style) ----
  { x: 8, z: 148, w: 16, d: 14, h: 27, rotY: 0.02, kind: 'condo', variant: 0 },
  { x: 26, z: 168, w: 18, d: 14, h: 33, rotY: -0.06, kind: 'condo', variant: 1 },
  { x: -16, z: 162, w: 15, d: 13, h: 24, rotY: 0.05, kind: 'condo', variant: 2 },
  { x: 76, z: 148, w: 16, d: 15, h: 29, rotY: 0.08, kind: 'condo', variant: 0 },
  { x: 82, z: 176, w: 18, d: 14, h: 35, rotY: -0.04, kind: 'condo', variant: 1 },
  { x: -124, z: 132, w: 16, d: 14, h: 28, rotY: 0.1, kind: 'condo', variant: 2 },
  { x: -146, z: 156, w: 19, d: 15, h: 34, rotY: -0.06, kind: 'condo', variant: 0 },
  { x: -126, z: 62, w: 16, d: 14, h: 26, rotY: 0.04, kind: 'condo', variant: 1 },
  { x: -132, z: 22, w: 17, d: 14, h: 31, rotY: -0.08, kind: 'condo', variant: 0 },
  { x: -126, z: -26, w: 16, d: 13, h: 25, rotY: 0.06, kind: 'condo', variant: 2 },
  { x: -134, z: -70, w: 17, d: 14, h: 30, rotY: -0.05, kind: 'condo', variant: 1 },
  { x: -56, z: -122, w: 17, d: 14, h: 28, rotY: 0.04, kind: 'condo', variant: 0 },
  { x: -14, z: -126, w: 16, d: 14, h: 32, rotY: -0.03, kind: 'condo', variant: 1 },
  { x: 34, z: -124, w: 17, d: 14, h: 27, rotY: 0.05, kind: 'condo', variant: 2 },
  { x: 78, z: -126, w: 16, d: 14, h: 24, rotY: -0.07, kind: 'condo', variant: 0 },
  { x: 138, z: -36, w: 17, d: 14, h: 29, rotY: 0.03, kind: 'condo', variant: 1 },
  { x: 142, z: 6, w: 16, d: 14, h: 26, rotY: -0.05, kind: 'condo', variant: 2 },
  { x: 136, z: 74, w: 16, d: 13, h: 22, rotY: 0.06, kind: 'condo', variant: 0 },

  // ---- 3. Laguna Tech-Park / BPO Glass Office Buildings ----
  { x: -68, z: 128, w: 22, d: 15, h: 19, rotY: 0, kind: 'office', variant: 0 },
  { x: 82, z: 124, w: 20, d: 14, h: 17, rotY: 0.02, kind: 'office', variant: 1 },
  { x: -124, z: -2, w: 22, d: 16, h: 21, rotY: Math.PI / 2, kind: 'office', variant: 0 },
  { x: -158, z: 42, w: 24, d: 16, h: 24, rotY: Math.PI / 2, kind: 'office', variant: 1 },
  { x: -154, z: -48, w: 22, d: 15, h: 22, rotY: 0.12, kind: 'office', variant: 0 },
  { x: -34, z: -116, w: 22, d: 14, h: 18, rotY: 0, kind: 'office', variant: 1 },
  { x: 12, z: -118, w: 21, d: 14, h: 20, rotY: 0.03, kind: 'office', variant: 0 },
  { x: 136, z: -72, w: 22, d: 15, h: 19, rotY: -0.08, kind: 'office', variant: 1 },
  { x: 172, z: 24, w: 24, d: 16, h: 23, rotY: Math.PI / 2, kind: 'office', variant: 0 },
  { x: 168, z: 108, w: 22, d: 15, h: 18, rotY: -0.04, kind: 'office', variant: 1 },

  // ---- 4. Corner Shophouses & Commercial Row Buildings ----
  { x: -24, z: 122, w: 12, d: 8.5, h: 7.4, rotY: 0, kind: 'shophouse', variant: 0 },
  { x: -48, z: 122, w: 13, d: 8.5, h: 7.8, rotY: 0.02, kind: 'shophouse', variant: 1 },
  { x: 26, z: 122, w: 13, d: 8.5, h: 7.6, rotY: 0, kind: 'shophouse', variant: 2 },
  { x: 64, z: 122, w: 14, d: 8.5, h: 8.2, rotY: -0.02, kind: 'shophouse', variant: 0 },
  { x: 84, z: 76, w: 13, d: 8.5, h: 7.4, rotY: 0.03, kind: 'shophouse', variant: 1 },
  { x: 120, z: 24, w: 11, d: 13, h: 7.5, rotY: -Math.PI / 2, kind: 'shophouse', variant: 2 },
  { x: 120, z: -14, w: 11, d: 13, h: 7.8, rotY: -Math.PI / 2, kind: 'shophouse', variant: 0 },
  { x: 120, z: 60, w: 11, d: 12, h: 7.2, rotY: -Math.PI / 2, kind: 'shophouse', variant: 1 },
  { x: -112, z: 42, w: 11, d: 13, h: 7.6, rotY: Math.PI / 2, kind: 'shophouse', variant: 0 },
  { x: -112, z: 82, w: 12, d: 13, h: 8.0, rotY: Math.PI / 2, kind: 'shophouse', variant: 2 },
  { x: 56, z: -110, w: 14, d: 9, h: 7.6, rotY: 0, kind: 'shophouse', variant: 1 },
  { x: -72, z: -110, w: 14, d: 9, h: 7.4, rotY: 0, kind: 'shophouse', variant: 0 },

  // ---- 5. Filipino Subdivision Townhouses (2-3 story terracotta/corrugated roofs) ----
  { x: -74, z: 76, w: 10.5, d: 8.0, h: 6.2, rotY: 0.04, kind: 'townhouse', variant: 0 },
  { x: -74, z: 62, w: 9.5, d: 7.5, h: 5.8, rotY: -0.08, kind: 'townhouse', variant: 1 },
  { x: -72, z: 48, w: 9.5, d: 7.5, h: 6.0, rotY: 0.12, kind: 'townhouse', variant: 2 },
  { x: 82, z: 62, w: 10.0, d: 8.0, h: 6.0, rotY: -0.05, kind: 'townhouse', variant: 0 },
  { x: 78, z: 48, w: 9.5, d: 7.5, h: 5.8, rotY: 0.06, kind: 'townhouse', variant: 1 },
  { x: 84, z: 32, w: 9.5, d: 7.5, h: 6.2, rotY: -0.04, kind: 'townhouse', variant: 2 },
  { x: 84, z: 14, w: 9.5, d: 7.5, h: 5.8, rotY: 0.08, kind: 'townhouse', variant: 0 },
  { x: 84, z: -56, w: 10.0, d: 7.8, h: 6.0, rotY: -0.06, kind: 'townhouse', variant: 1 },
  { x: 122, z: -50, w: 10.5, d: 8.0, h: 6.2, rotY: 0.04, kind: 'townhouse', variant: 2 },
  { x: 124, z: -2, w: 10.0, d: 8.0, h: 6.0, rotY: -0.04, kind: 'townhouse', variant: 0 },
  { x: 124, z: 124, w: 10.5, d: 8.0, h: 6.2, rotY: 0.06, kind: 'townhouse', variant: 1 },
  { x: 124, z: 158, w: 11.0, d: 8.2, h: 6.4, rotY: -0.05, kind: 'townhouse', variant: 2 },
  { x: -114, z: 114, w: 10.5, d: 8.0, h: 6.0, rotY: 0.05, kind: 'townhouse', variant: 0 },
  { x: -116, z: 152, w: 11.0, d: 8.2, h: 6.2, rotY: -0.06, kind: 'townhouse', variant: 1 },
  { x: -68, z: 156, w: 11.0, d: 8.2, h: 6.4, rotY: 0.04, kind: 'townhouse', variant: 2 },
  { x: -46, z: 164, w: 11.0, d: 8.2, h: 6.0, rotY: -0.04, kind: 'townhouse', variant: 0 },
  { x: 52, z: 166, w: 11.5, d: 8.2, h: 6.4, rotY: 0.03, kind: 'townhouse', variant: 1 },
  { x: -116, z: -48, w: 10.0, d: 8.0, h: 6.0, rotY: 0.07, kind: 'townhouse', variant: 2 },
  { x: -116, z: -12, w: 10.0, d: 8.0, h: 6.2, rotY: -0.05, kind: 'townhouse', variant: 0 },
  { x: -116, z: 16, w: 10.0, d: 8.0, h: 5.9, rotY: 0.04, kind: 'townhouse', variant: 1 },
  { x: -92, z: -114, w: 11.0, d: 8.0, h: 6.2, rotY: 0.05, kind: 'townhouse', variant: 2 },
  { x: -4, z: -112, w: 10.5, d: 8.0, h: 6.0, rotY: -0.03, kind: 'townhouse', variant: 0 },
  { x: 96, z: -114, w: 10.5, d: 8.0, h: 6.1, rotY: 0.06, kind: 'townhouse', variant: 1 },
  { x: 156, z: -16, w: 11.0, d: 8.2, h: 6.4, rotY: -0.05, kind: 'townhouse', variant: 2 },
  { x: 156, z: 80, w: 11.0, d: 8.2, h: 6.0, rotY: 0.04, kind: 'townhouse', variant: 0 },
  { x: -152, z: 82, w: 11.0, d: 8.2, h: 6.2, rotY: -0.04, kind: 'townhouse', variant: 1 },
  { x: -154, z: 118, w: 11.0, d: 8.2, h: 6.4, rotY: 0.05, kind: 'townhouse', variant: 2 },
  { x: -150, z: -84, w: 11.0, d: 8.2, h: 6.0, rotY: -0.06, kind: 'townhouse', variant: 0 },

  // ---- 6. Distant South-Metro / Alabang Horizon High-Rise Silhouettes ----
  { x: -188, z: 136, w: 20, d: 17, h: 46, rotY: 0.12, kind: 'horizon', variant: 0 },
  { x: -196, z: 74, w: 22, d: 18, h: 52, rotY: -0.08, kind: 'horizon', variant: 1 },
  { x: -192, z: 14, w: 19, d: 16, h: 44, rotY: 0.05, kind: 'horizon', variant: 0 },
  { x: -190, z: -56, w: 21, d: 17, h: 48, rotY: -0.1, kind: 'horizon', variant: 1 },
  { x: -162, z: -134, w: 20, d: 16, h: 42, rotY: 0.08, kind: 'horizon', variant: 0 },
  { x: -96, z: -168, w: 22, d: 17, h: 45, rotY: -0.04, kind: 'horizon', variant: 1 },
  { x: -24, z: -174, w: 20, d: 16, h: 40, rotY: 0.06, kind: 'horizon', variant: 0 },
  { x: 48, z: -172, w: 19, d: 16, h: 38, rotY: -0.05, kind: 'horizon', variant: 1 },
  { x: 186, z: -98, w: 20, d: 16, h: 39, rotY: 0.09, kind: 'horizon', variant: 0 },
  { x: 196, z: -26, w: 21, d: 17, h: 44, rotY: -0.06, kind: 'horizon', variant: 1 },
  { x: 194, z: 62, w: 22, d: 17, h: 47, rotY: 0.04, kind: 'horizon', variant: 0 },
  { x: 188, z: 152, w: 21, d: 17, h: 43, rotY: -0.07, kind: 'horizon', variant: 1 },
  { x: 118, z: 194, w: 22, d: 18, h: 49, rotY: 0.05, kind: 'horizon', variant: 0 },
  { x: -4, z: 198, w: 23, d: 18, h: 54, rotY: -0.03, kind: 'horizon', variant: 1 },
  { x: -116, z: 192, w: 21, d: 17, h: 46, rotY: 0.07, kind: 'horizon', variant: 0 },
];

/**
 * Returns 0 inside road corridors & urban development zones (forcing flat suburban grade)
 * and smoothly rises toward 1 only in the far northeastern/northwestern Laguna foothill backdrop.
 */
export function computeUrbanTerrainFactor(x: number, z: number): number {
  const r = Math.hypot(x, z);
  // Keep all road corridors dead-flat
  if (Math.abs(z - SLEX_Z) < SLEX_HALF_W + 14) return 0;
  if (Math.abs(x - OVERPASS_X) < OVERPASS_HALF_W + 14 && z > -195 && z < 235) return 0;
  if (Math.abs(z - NORTH_BLVD_Z) < NORTH_BLVD_HALF_W + 12 && x > -95 && x < 225) return 0;
  if (Math.abs(x - EAST_BLVD_X) < EAST_BLVD_HALF_W + 12 && z > -105 && z < 225) return 0;
  if (Math.abs(x) < 18 && z > 44 && z < 112) return 0;
  // Keep Theme Park Guest Parking Lots A & B dead-flat at y = 0
  if (Math.abs(x) < 72 && z > 46 && z < 92) return 0;

  // Keep the main suburban city basin (r < 192) gently graded flat so buildings & streets sit cleanly
  const outerHillStart = THREE.MathUtils.smoothstep(r, 185, 238);
  // Concentrate gentle Laguna foothills (Mt. Makiling / Sierra Madre silhouette) on the far N-E & N rim
  const northEastMask = THREE.MathUtils.smoothstep(-z, 40, 155) * 0.85 + THREE.MathUtils.smoothstep(x, 95, 195) * 0.45;
  return THREE.MathUtils.clamp(outerHillStart * Math.min(1, northEastMask), 0, 1);
}

/**
 * Single source of truth for road/overpass/building/parking clearance.
 * Returns true if (x, z) is clear of all highways, ramps, parking lots, sidewalks & building plots.
 */
export function isUrbanFootprintClear(x: number, z: number, pad = 2.6): boolean {
  // 1. Main SLEX 6-Lane Expressway
  if (Math.abs(z - SLEX_Z) < SLEX_HALF_W + pad + 1.8) return false;
  // 2. West Elevated Viaduct Overpass & Approach Ramps
  if (Math.abs(x - OVERPASS_X) < OVERPASS_HALF_W + pad + 1.8 && z > -192 && z < 232) return false;
  // 3. Parkway Entrance Avenue (Takilya Plaza -> SLEX Frontage) & Main Security Plaza
  if (Math.abs(x) < 12.0 + pad && z > 58 && z < SLEX_Z + 4) return false;
  // 3B. Theme Park Guest Parking Lot A (West) & Lot B (East) + Security Perimeter Apron
  if (x > -59.5 - pad && x < -11.0 + pad && z > 53.0 - pad && z < 84.5 + pad) return false;
  if (x > 11.0 - pad && x < 65.5 + pad && z > 53.0 - pad && z < 84.5 + pad) return false;
  // 3C. Back-of-House Solar Microgrid Compound (SE) & Thrill Zone Solar UPS (NW)
  if (x > 42.0 - pad && x < 62.0 + pad && z > 34.0 - pad && z < 49.0 + pad) return false;
  if (x > -63.0 - pad && x < -50.0 + pad && z > -39.5 - pad && z < -28.5 + pad) return false;
  // 4. North Suburban Boulevard (East of West Viaduct)
  if (Math.abs(z - NORTH_BLVD_Z) < NORTH_BLVD_HALF_W + pad + 1.2 && x > OVERPASS_X - 4 && x < 222) {
    return false;
  }
  // 5. East Suburban Boulevard (North & South segments)
  if (Math.abs(x - EAST_BLVD_X) < EAST_BLVD_HALF_W + pad + 1.2 && z > NORTH_BLVD_Z - 6 && z < 222) {
    return false;
  }
  // 6. All suburban building plots (axis-aligned bounding envelope with generous sidewalk margin)
  for (let i = 0; i < BUILDING_PLOTS.length; i++) {
    const b = BUILDING_PLOTS[i];
    const hw = Math.max(b.w, b.d) * 0.5 + pad + 2.4;
    if (Math.abs(x - b.x) < hw && Math.abs(z - b.z) < hw) {
      return false;
    }
  }
  return true;
}

/* ----------------------------------------------------------------------------
 *  PROCEDURAL TEXTURES (Asphalt, SLEX Green Gantry Signs, Twilight Windows)
 * -------------------------------------------------------------------------- */

function makeAsphaltTexture(lanesPerSide: number, divided: boolean, maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Weathered dark Philippine asphalt base
  ctx.fillStyle = '#1e232c';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle asphalt aggregate noise & tire wear tracks
  for (let i = 0; i < 4200; i++) {
    const rx = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const ry = (Math.sin(i * 78.233) * 23421.631) % 1;
    const x = Math.abs(rx) * 512;
    const y = Math.abs(ry) * 512;
    const v = 26 + ((i * 19) % 24);
    ctx.fillStyle = `rgba(${v},${v + 4},${v + 10},0.45)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Outer solid white shoulder edge lines
  ctx.fillStyle = '#e8ecf2';
  ctx.fillRect(20, 0, 7, 512);
  ctx.fillRect(485, 0, 7, 512);

  if (divided) {
    // Center concrete median apron + inner golden-yellow expressway shoulder lines
    ctx.fillStyle = '#2d333d';
    ctx.fillRect(240, 0, 32, 512);
    ctx.fillStyle = '#f2b830';
    ctx.fillRect(233, 0, 6, 512);
    ctx.fillRect(273, 0, 6, 512);

    // Dashed lane dividers on each carriageway
    const leftSpan = 233 - 27;
    const rightSpan = 485 - 279;
    ctx.fillStyle = '#e5ebf4';
    for (let l = 1; l < lanesPerSide; l++) {
      const lx = 27 + (leftSpan * l) / lanesPerSide;
      const rx = 279 + (rightSpan * l) / lanesPerSide;
      for (let y = 14; y < 512; y += 64) {
        ctx.fillRect(lx - 2.5, y, 5, 32);
        ctx.fillRect(rx - 2.5, y, 5, 32);
      }
    }
  } else {
    // Double yellow center stripe for arterial boulevards
    ctx.fillStyle = '#f0b630';
    ctx.fillRect(250, 0, 5, 512);
    ctx.fillRect(259, 0, 5, 512);

    if (lanesPerSide > 1) {
      ctx.fillStyle = '#e2e8f0';
      for (let y = 16; y < 512; y += 64) {
        ctx.fillRect(138, y, 4, 30);
        ctx.fillRect(370, y, 4, 30);
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function makeWindowFacadePair(
  style: 'condo' | 'office' | 'townhouse' | 'horizon',
  seed: number,
  maxAniso: number
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 256;
  const h = 512;
  const cAlb = document.createElement('canvas');
  cAlb.width = w;
  cAlb.height = h;
  const ctxA = cAlb.getContext('2d')!;

  const cEm = document.createElement('canvas');
  cEm.width = w;
  cEm.height = h;
  const ctxE = cEm.getContext('2d')!;

  const wallColors: Record<typeof style, string[]> = {
    condo: ['#c9c0b0', '#b7bcc2', '#cfc5b4'],
    office: ['#455464', '#394a59', '#52606e'],
    townhouse: ['#d6c3a5', '#c8b292', '#c3c7be'],
    horizon: ['#243149', '#2b3852', '#1f2b42'],
  };
  ctxA.fillStyle = wallColors[style][seed % wallColors[style].length];
  ctxA.fillRect(0, 0, w, h);

  ctxE.fillStyle = '#000000';
  ctxE.fillRect(0, 0, w, h);

  const cols = style === 'office' ? 8 : style === 'townhouse' ? 4 : style === 'horizon' ? 8 : 6;
  const rows = style === 'townhouse' ? 6 : style === 'horizon' ? 22 : style === 'office' ? 14 : 16;
  const cw = w / cols;
  const rh = h / rows;

  // Horizontal slab / balcony bands for architectural depth
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    if (style === 'condo') {
      ctxA.fillStyle = 'rgba(72, 66, 60, 0.34)';
      ctxA.fillRect(0, y + rh - 5, w, 5);
      ctxA.fillStyle = 'rgba(248, 242, 232, 0.28)';
      ctxA.fillRect(0, y + rh - 7, w, 2);
    } else if (style === 'office') {
      ctxA.fillStyle = 'rgba(18, 28, 42, 0.55)';
      ctxA.fillRect(0, y + rh * 0.14, w, rh * 0.64);
    }
  }

  // Deterministic pseudo-random helper
  const hash = (i: number) => {
    const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c + seed * 97;
      const rnd = hash(idx);
      const padX = style === 'office' ? 2 : style === 'townhouse' ? 10 : 5;
      const padY = style === 'office' ? 5 : style === 'townhouse' ? 14 : 6;
      const wx = c * cw + padX;
      const wy = r * rh + padY;
      const ww = Math.max(4, cw - padX * 2);
      const wh = Math.max(4, rh - padY * 2);

      // Dark reflective glass base
      ctxA.fillStyle = style === 'office' ? '#172838' : '#1b2636';
      ctxA.fillRect(wx, wy, ww, wh);

      // Realistic twilight occupancy ratio (42%-62% lit rooms)
      const litChance = style === 'office' ? 0.56 : style === 'horizon' ? 0.38 : style === 'townhouse' ? 0.52 : 0.46;
      if (rnd < litChance) {
        const tone = hash(idx + 503);
        let winCol = '#ffd996'; // warm Filipino residential tungsten
        if (style === 'office') {
          winCol = tone < 0.55 ? '#bfe4ff' : tone < 0.85 ? '#ffe7bc' : '#9ed4f5';
        } else if (style === 'horizon') {
          winCol = tone < 0.65 ? '#ffcf82' : '#c6e2ff';
        } else {
          winCol = tone < 0.68 ? '#ffcf7d' : tone < 0.9 ? '#fff0cf' : '#c9e4ff';
        }
        const bright = 0.68 + 0.32 * hash(idx + 911);
        ctxA.globalAlpha = bright;
        ctxA.fillStyle = winCol;
        ctxA.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
        ctxA.globalAlpha = 1;

        ctxE.globalAlpha = bright;
        ctxE.fillStyle = winCol;
        ctxE.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
        ctxE.globalAlpha = 1;
      }
    }
  }

  const map = new THREE.CanvasTexture(cAlb);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;
  map.needsUpdate = true;

  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.anisotropy = maxAniso;
  emissiveMap.needsUpdate = true;

  return { map, emissiveMap };
}

function makeHighwaySignTexture(topLine: string, subLine: string, maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 224;
  const ctx = c.getContext('2d')!;

  // Iconic reflective Philippine SLEX emerald green
  ctx.fillStyle = '#0d6e3a';
  ctx.fillRect(0, 0, 1024, 224);

  // Crisp white reflective border
  ctx.strokeStyle = '#f4f8f5';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 1000, 200);

  // Header highway shield badge
  ctx.fillStyle = '#f4c430';
  ctx.fillRect(38, 34, 134, 58);
  ctx.fillStyle = '#0e1a12';
  ctx.font = 'bold 36px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SLEX', 105, 64);

  // Main destination copy — auto-fitted so long highway names never clip off the right border
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const topAvailW = 1024 - 198 - 44;
  let topSize = 56;
  while (topSize > 34) {
    ctx.font = `bold ${topSize}px sans-serif`;
    if (ctx.measureText(topLine).width <= topAvailW) break;
    topSize -= 2;
  }
  ctx.fillText(topLine, 198, 66, topAvailW);

  ctx.fillStyle = '#e4f7ea';
  const subAvailW = 1024 - 44 - 44;
  let subSize = 40;
  while (subSize > 24) {
    ctx.font = `600 ${subSize}px sans-serif`;
    if (ctx.measureText(subLine).width <= subAvailW) break;
    subSize -= 2;
  }
  ctx.fillText(subLine, 44, 156, subAvailW);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function makeMallSignTexture(title: string, accentHex: string, maxAniso: number): THREE.CanvasTexture {
  // 1024 x 176 (5.82:1) matches the 12.8m x 2.2m (5.82:1) commercial fascia signboard 1:1
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 176;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 1024, 176);
  ctx.strokeStyle = '#f6d47e';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 1004, 156);

  const availW = 940;
  let fontSize = 68;
  while (fontSize > 38) {
    ctx.font = `bold ${fontSize}px sans-serif`;
    if (ctx.measureText(title).width <= availW) break;
    fontSize -= 2;
  }
  ctx.fillStyle = '#fff9eb';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 512, 90, availW);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

/** Smooth radial warm sodium-amber light pool projected onto asphalt & overpass decks. */
function makeLightPoolTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 126);
  g.addColorStop(0.0, 'rgba(255, 232, 168, 0.82)');
  g.addColorStop(0.24, 'rgba(255, 198, 102, 0.56)');
  g.addColorStop(0.55, 'rgba(248, 152, 48, 0.24)');
  g.addColorStop(0.82, 'rgba(215, 112, 26, 0.07)');
  g.addColorStop(1.0, 'rgba(180, 88, 16, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

/** Soft atmospheric volumetric light-shaft gradient descending from cobra-head luminaires. */
function makeLightConeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, 'rgba(255, 224, 150, 0.72)');
  g.addColorStop(0.22, 'rgba(255, 192, 92, 0.36)');
  g.addColorStop(0.62, 'rgba(245, 150, 48, 0.11)');
  g.addColorStop(1.0, 'rgba(220, 118, 28, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Chains onto an existing tree wind-sway material to cast warm golden-sodium streetlamp
 * light directionally onto the road-facing leaves, fronds, and trunks of roadside trees.
 * Reads per-instance `aLampWarmth` = vec4(dirToLampX, dirToLampY, dirToLampZ, intensity).
 */
function applyStreetlampTreeBounceShader(
  mat: THREE.MeshStandardMaterial,
  tag: string,
  spillStrength: number
) {
  const prevCompile = mat.onBeforeCompile;
  mat.customProgramCacheKey = () => `tandang-tree-wind-lamp-${tag}`;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) {
      prevCompile.call(mat, shader, renderer);
    }
    shader.uniforms.uLampSpillStrength = { value: spillStrength };

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
attribute vec4 aLampWarmth;
varying vec3 vLampDirView;
varying float vLampIntensity;`
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vec3 lampViewDir = ( viewMatrix * vec4( aLampWarmth.xyz, 0.0 ) ).xyz;
float lampLen = length( lampViewDir );
vLampDirView = lampLen > 0.0001 ? lampViewDir / lampLen : vec3( 0.0, 1.0, 0.0 );
vLampIntensity = aLampWarmth.w;`
    );

    shader.fragmentShader =
      `uniform float uLampSpillStrength;\nvarying vec3 vLampDirView;\nvarying float vLampIntensity;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
if ( vLampIntensity > 0.001 ) {
  float lampFacing = clamp( dot( normal, normalize( vLampDirView ) ) * 0.65 + 0.35, 0.0, 1.0 );
  float lampWrap = 0.22 + 0.78 * lampFacing;
  vec3 sodiumColor = vec3( 1.0, 0.66, 0.24 );
  reflectedLight.directDiffuse += diffuseColor.rgb * sodiumColor * ( vLampIntensity * lampWrap * uLampSpillStrength * 1.55 );
  reflectedLight.indirectDiffuse += vec3( 0.34, 0.17, 0.035 ) * ( vLampIntensity * lampFacing * uLampSpillStrength );
}`
    );
  };
  mat.needsUpdate = true;
}

/* ----------------------------------------------------------------------------
 *  LIVE TRAFFIC DESCRIPTOR & RUNTIME INTERFACE
 * -------------------------------------------------------------------------- */

type LaneAxis = 'x' | 'z';

interface TrafficLane {
  axis: LaneAxis;
  fixedCoord: number; // z if axis==='x', x if axis==='z'
  minPos: number;
  maxPos: number;
  dir: 1 | -1;
  baseSpeed: number;
  isOverpass: boolean;
}

interface VehicleAgent {
  laneIdx: number;
  pos: number;
  speed: number;
  kind: VehicleDesignKind;
  lateralOffset: number;
  phase: number;
  colorHex: number;
}

export interface SuburbanHorizonRuntime {
  update: (t: number, dt: number, eco: boolean) => void;
  markDynamic: () => void;
}

export interface SuburbanHorizonOptions {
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
  gFire: THREE.SpriteMaterial;
  windUniforms: WindUniforms;
  maxAniso: number;
}

/* ----------------------------------------------------------------------------
 *  MAIN BUILDER ENTRYPOINT
 * -------------------------------------------------------------------------- */

export function buildSuburbanHorizon(opts: SuburbanHorizonOptions): SuburbanHorizonRuntime {
  const { scene, groundY, glow, gGold, gWht, gFire, windUniforms, maxAniso } = opts;

  const root = new THREE.Group();
  root.name = 'LagunaSuburbanHorizon';
  scene.add(root);

  // ---- Shared Pooled PBR Materials (Auto-Batched by SceneOptimizer) ----
  const pbrLib = getRealisticMaterialLibrary(maxAniso);

  const slexAsphaltTex = makeAsphaltTexture(3, true, maxAniso);
  slexAsphaltTex.repeat.set(1, 26);
  const slexAsphaltMat = new THREE.MeshStandardMaterial({
    map: slexAsphaltTex,
    normalMap: pbrLib.asphaltPbr.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: pbrLib.asphaltPbr.roughnessMap,
    roughness: 0.88,
    metalness: 0.05,
  });

  const overpassAsphaltTex = makeAsphaltTexture(2, true, maxAniso);
  overpassAsphaltTex.repeat.set(1, 22);
  const overpassAsphaltMat = new THREE.MeshStandardMaterial({
    map: overpassAsphaltTex,
    normalMap: pbrLib.asphaltPbr.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: pbrLib.asphaltPbr.roughnessMap,
    roughness: 0.86,
    metalness: 0.05,
  });

  const blvdAsphaltTex = makeAsphaltTexture(2, false, maxAniso);
  blvdAsphaltTex.repeat.set(1, 18);
  const blvdAsphaltMat = new THREE.MeshStandardMaterial({
    map: blvdAsphaltTex,
    normalMap: pbrLib.asphaltPbr.normalMap,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughnessMap: pbrLib.asphaltPbr.roughnessMap,
    roughness: 0.88,
    metalness: 0.04,
  });

  const parkwayAsphaltTex = makeAsphaltTexture(1, false, maxAniso);
  parkwayAsphaltTex.repeat.set(1, 2.2);
  const parkwayAsphaltMat = new THREE.MeshStandardMaterial({
    map: parkwayAsphaltTex,
    normalMap: pbrLib.asphaltPbr.normalMap,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughnessMap: pbrLib.asphaltPbr.roughnessMap,
    roughness: 0.86,
    metalness: 0.04,
  });

  const concreteMat = new THREE.MeshStandardMaterial({
    map: pbrLib.concrete.map,
    normalMap: pbrLib.concrete.normalMap,
    normalScale: new THREE.Vector2(0.58, 0.58),
    roughnessMap: pbrLib.concrete.roughnessMap,
    color: 0x9aa0a8,
    roughness: 0.9,
    metalness: 0.04,
  });
  const concreteDarkMat = new THREE.MeshStandardMaterial({
    map: pbrLib.concrete.map,
    normalMap: pbrLib.concrete.normalMap,
    normalScale: new THREE.Vector2(0.62, 0.62),
    roughnessMap: pbrLib.concrete.roughnessMap,
    color: 0x626872,
    roughness: 0.92,
    metalness: 0.06,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: pbrLib.concrete.map,
    normalMap: pbrLib.concrete.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: pbrLib.concrete.roughnessMap,
    color: 0xb2b6bc,
    roughness: 0.88,
    metalness: 0.03,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b2,
    roughness: 0.3,
    metalness: 0.78,
    envMapIntensity: 1.35,
  });
  const poleDarkMat = new THREE.MeshStandardMaterial({
    color: 0x3b424d,
    roughness: 0.4,
    metalness: 0.72,
  });

  const brickWarmMat = new THREE.MeshStandardMaterial({
    map: pbrLib.brick.map,
    normalMap: pbrLib.brick.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: pbrLib.brick.roughnessMap,
    color: 0xe6c9b8,
    roughness: 0.88,
  });
  const brickTerracottaMat = new THREE.MeshStandardMaterial({
    map: pbrLib.brick.map,
    normalMap: pbrLib.brick.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: pbrLib.brick.roughnessMap,
    color: 0xc99c84,
    roughness: 0.88,
  });
  const stuccoWarmMat = new THREE.MeshStandardMaterial({
    map: pbrLib.concrete.map,
    normalMap: pbrLib.concrete.normalMap,
    normalScale: new THREE.Vector2(0.52, 0.52),
    roughnessMap: pbrLib.concrete.roughnessMap,
    color: 0xe6d7be,
    roughness: 0.88,
  });
  const stuccoCreamMat = new THREE.MeshStandardMaterial({
    map: pbrLib.concrete.map,
    normalMap: pbrLib.concrete.normalMap,
    normalScale: new THREE.Vector2(0.48, 0.48),
    roughnessMap: pbrLib.concrete.roughnessMap,
    color: 0xf2e8d5,
    roughness: 0.86,
  });
  const stuccoStoneMat = new THREE.MeshStandardMaterial({
    map: pbrLib.concrete.map,
    normalMap: pbrLib.concrete.normalMap,
    normalScale: new THREE.Vector2(0.62, 0.62),
    roughnessMap: pbrLib.concrete.roughnessMap,
    color: 0xb2b8c2,
    roughness: 0.88,
  });
  const trimTimberMat = new THREE.MeshStandardMaterial({
    color: 0x4b2e1e,
    roughness: 0.72,
  });
  const recessDarkMat = new THREE.MeshStandardMaterial({
    color: 0x151a22,
    roughness: 0.9,
  });
  const mallGlassMat = new THREE.MeshStandardMaterial({
    color: 0x1e364f,
    emissive: 0xffc670,
    emissiveIntensity: 0.42,
    roughness: 0.08,
    metalness: 0.28,
    envMapIntensity: 1.9,
  });
  const reflectiveWinGlassMat = new THREE.MeshStandardMaterial({
    color: 0x223d58,
    emissive: 0xffbe63,
    emissiveIntensity: 0.28,
    roughness: 0.08,
    metalness: 0.26,
    envMapIntensity: 1.85,
  });
  const awningMaroonMat = new THREE.MeshStandardMaterial({
    map: pbrLib.roofShingle.map,
    normalMap: pbrLib.roofShingle.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: 0x8e272e,
    roughness: 0.65,
  });
  const awningTealMat = new THREE.MeshStandardMaterial({
    map: pbrLib.roofShingle.map,
    normalMap: pbrLib.roofShingle.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: 0x1f696e,
    roughness: 0.65,
  });
  const awningAmberMat = new THREE.MeshStandardMaterial({
    map: pbrLib.roofShingle.map,
    normalMap: pbrLib.roofShingle.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: 0xb06a24,
    roughness: 0.65,
  });
  const storefrontGlowMat = new THREE.MeshStandardMaterial({
    color: 0x453b2c,
    emissive: 0xffc26b,
    emissiveIntensity: 0.72,
    roughness: 0.1,
    metalness: 0.22,
    envMapIntensity: 1.65,
  });
  const roofTerracottaMat = new THREE.MeshStandardMaterial({
    map: pbrLib.roofShingle.map,
    normalMap: pbrLib.roofShingle.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: pbrLib.roofShingle.roughnessMap,
    color: 0xa84b36,
    roughness: 0.76,
  });
  const roofSlateMat = new THREE.MeshStandardMaterial({
    map: pbrLib.roofShingle.map,
    normalMap: pbrLib.roofShingle.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: pbrLib.roofShingle.roughnessMap,
    color: 0x465b70,
    roughness: 0.62,
    metalness: 0.24,
  });
  const roofGreenMat = new THREE.MeshStandardMaterial({
    map: pbrLib.roofShingle.map,
    normalMap: pbrLib.roofShingle.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: pbrLib.roofShingle.roughnessMap,
    color: 0x356950,
    roughness: 0.68,
    metalness: 0.18,
  });
  const waterTankMat = new THREE.MeshStandardMaterial({
    color: 0xb7c2cc,
    roughness: 0.28,
    metalness: 0.8,
    envMapIntensity: 1.4,
  });

  // Procedural twilight window facade material pairs with concrete normal relief & reflective glazing response
  const condoMats = [0, 1, 2].map((seed) => {
    const p = makeWindowFacadePair('condo', seed, maxAniso);
    return new THREE.MeshStandardMaterial({
      map: p.map,
      normalMap: pbrLib.concrete.normalMap,
      normalScale: new THREE.Vector2(0.38, 0.38),
      emissive: 0xffffff,
      emissiveMap: p.emissiveMap,
      emissiveIntensity: 0.88,
      roughness: 0.42,
      metalness: 0.18,
      envMapIntensity: 1.25,
    });
  });
  const officeMats = [0, 1].map((seed) => {
    const p = makeWindowFacadePair('office', seed, maxAniso);
    return new THREE.MeshStandardMaterial({
      map: p.map,
      emissive: 0xffffff,
      emissiveMap: p.emissiveMap,
      emissiveIntensity: 0.92,
      roughness: 0.14,
      metalness: 0.58,
      envMapIntensity: 1.85,
    });
  });
  const townhouseMats = [0, 1, 2].map((seed) => {
    const p = makeWindowFacadePair('townhouse', seed, maxAniso);
    return new THREE.MeshStandardMaterial({
      map: p.map,
      normalMap: pbrLib.concrete.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      emissive: 0xffffff,
      emissiveMap: p.emissiveMap,
      emissiveIntensity: 0.8,
      roughness: 0.68,
      metalness: 0.08,
      envMapIntensity: 1.1,
    });
  });
  const horizonMats = [0, 1].map((seed) => {
    const p = makeWindowFacadePair('horizon', seed, maxAniso);
    return new THREE.MeshStandardMaterial({
      map: p.map,
      emissive: 0xffffff,
      emissiveMap: p.emissiveMap,
      emissiveIntensity: 0.88,
      roughness: 0.42,
      metalness: 0.35,
    });
  });

  /* ==========================================================================
   *  1. SLEX 6-LANE SOUTH EXPRESSWAY + PARKWAY CONNECTOR + BOULEVARDS
   * ========================================================================== */

  // 1A. Main SLEX 6-Lane Expressway (East-West at z = 98, x in [-248, 248])
  const slexLen = 496;
  const slexDeck = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.34, slexLen), slexAsphaltMat);
  slexDeck.rotation.y = Math.PI / 2;
  slexDeck.position.set(0, 0.08, SLEX_Z);
  slexDeck.receiveShadow = true;
  root.add(slexDeck);

  // Outer concrete curbs & galvanized guardrails along both sides of SLEX
  for (const side of [-1, 1]) {
    const zCurb = SLEX_Z + side * 11.75;
    const curb = new THREE.Mesh(new THREE.BoxGeometry(slexLen, 0.44, 1.1), concreteMat);
    curb.position.set(0, 0.22, zCurb);
    root.add(curb);

    // Leave an entrance gap on the North shoulder right at x = 0 for the Parkway Access Avenue
    if (side === -1) {
      const railL = new THREE.Mesh(new THREE.BoxGeometry(238, 0.24, 0.16), steelMat);
      railL.position.set(-129, 0.78, zCurb);
      root.add(railL);
      const railR = new THREE.Mesh(new THREE.BoxGeometry(238, 0.24, 0.16), steelMat);
      railR.position.set(129, 0.78, zCurb);
      root.add(railR);
    } else {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(slexLen, 0.24, 0.16), steelMat);
      rail.position.set(0, 0.78, zCurb);
      root.add(rail);
    }
  }

  // Center Concrete Jersey Median Barrier along SLEX
  const jersey = new THREE.Mesh(new THREE.BoxGeometry(slexLen, 1.05, 0.85), concreteMat);
  jersey.position.set(0, 0.56, SLEX_Z);
  root.add(jersey);

  // SLEX Overhead Reflective Green Highway Gantries (3 iconic portals)
  // +X face is read by Westbound (-X) drivers (Parkway north -Z is on their RIGHT ↗);
  // -X face is read by Eastbound (+X) drivers (Parkway north -Z is on their LEFT ↖).
  const gantrySpecs: {
    x: number;
    eastFaceTop: string;
    eastFaceSub: string;
    westFaceTop: string;
    westFaceSub: string;
  }[] = [
    {
      x: -34,
      eastFaceTop: 'SLEX NORTHBOUND',
      eastFaceSub: 'ALABANG  •  MUNTINLUPA  •  MANILA  ↑',
      westFaceTop: 'SAN PEDRO EXIT 500M',
      westFaceSub: '↖  TANDANG MYTHOS PARKWAY   |   STA. ROSA  ↑',
    },
    {
      x: 34,
      eastFaceTop: 'SAN PEDRO EXIT 500M',
      eastFaceSub: 'TANDANG MYTHOS PARKWAY  ↗   |   ALABANG  ↑',
      westFaceTop: 'SLEX SOUTHBOUND',
      westFaceSub: 'STA. ROSA  •  BIÑAN  •  CALAMBA  ↑',
    },
    {
      x: 132,
      eastFaceTop: 'TANDANG MYTHOS AHEAD',
      eastFaceSub: 'PARK ENTRANCE  ↗   |   SAN PEDRO TOWN CENTER',
      westFaceTop: 'SLEX SOUTHBOUND',
      westFaceSub: 'BIÑAN  •  STA. ROSA  •  CALAMBA  ↑',
    },
  ];
  for (const gs of gantrySpecs) {
    const gGrp = new THREE.Group();
    gGrp.position.set(gs.x, 0, SLEX_Z);

    // Twin vertical lattice columns + overhead horizontal truss beam
    for (const sz of [-12.2, 12.2]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 8.2, 8), steelMat);
      col.position.set(0, 4.1, sz);
      gGrp.add(col);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 1.1), concreteMat);
      foot.position.set(0, 0.35, sz);
      gGrp.add(foot);
    }
    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 25.0), steelMat);
    topBeam.position.set(0, 7.9, 0);
    gGrp.add(topBeam);
    const botBeam = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.38, 24.6), steelMat);
    botBeam.position.set(0, 6.85, 0);
    gGrp.add(botBeam);

    // Backlit double-sided green reflective SLEX highway sign board (0.68m deep so both faces sit cleanly OUTSIDE the 0.55m truss beams!)
    const eastSignTex = makeHighwaySignTexture(gs.eastFaceTop, gs.eastFaceSub, maxAniso);
    const westSignTex = makeHighwaySignTexture(gs.westFaceTop, gs.westFaceSub, maxAniso);
    const eastSignMat = new THREE.MeshStandardMaterial({
      map: eastSignTex,
      emissive: 0xffffff,
      emissiveMap: eastSignTex,
      emissiveIntensity: 0.42,
      roughness: 0.42,
      metalness: 0.12,
    });
    const westSignMat = new THREE.MeshStandardMaterial({
      map: westSignTex,
      emissive: 0xffffff,
      emissiveMap: westSignTex,
      emissiveIntensity: 0.42,
      roughness: 0.42,
      metalness: 0.12,
    });
    const signBox = new THREE.Mesh(new THREE.BoxGeometry(0.68, 2.35, 11.4), [
      eastSignMat,
      westSignMat,
      steelMat,
      steelMat,
      steelMat,
      steelMat,
    ]);
    signBox.position.set(0, 7.2, 0);
    gGrp.add(signBox);
    root.add(gGrp);
  }

  // 1B. Tandang Mythos Parkway Access Avenue (Connects Security Forecourt curb z=69.4 -> SLEX z=88.6)
  const pkwyDeck = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.28, 19.2), parkwayAsphaltMat);
  pkwyDeck.position.set(0, 0.0, 79.0);
  pkwyDeck.receiveShadow = true;
  root.add(pkwyDeck);

  // Center vehicle gatehouse island median (z = 81.2..86.6), leaving Lot A/B turning lanes & drop-off zone open
  const pkwyMedian = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.3, 5.4), concreteMat);
  pkwyMedian.position.set(0, 0.11, 83.9);
  root.add(pkwyMedian);

  // Raised pedestrian sidewalks flanking Parkway Access, breaking cleanly at the Lot A & Lot B driveway openings (z = 74.4..82.0)
  for (const sx of [-6.6, 6.6]) {
    const swNorth = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.24, 5.2), sidewalkMat);
    swNorth.position.set(sx, 0.06, 71.8);
    swNorth.receiveShadow = true;
    root.add(swNorth);

    const swSouth = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.24, 6.2), sidewalkMat);
    swSouth.position.set(sx, 0.06, 85.1);
    swSouth.receiveShadow = true;
    root.add(swSouth);
  }

  // 1C. North Suburban Boulevard (z = -92, x in [-86, 218])
  const nBlvdLen = 304;
  const nBlvdCx = (-86 + 218) * 0.5;
  const nBlvdDeck = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.3, nBlvdLen), blvdAsphaltMat);
  nBlvdDeck.rotation.y = Math.PI / 2;
  nBlvdDeck.position.set(nBlvdCx, 0.08, NORTH_BLVD_Z);
  root.add(nBlvdDeck);
  for (const sz of [-6.8, 6.8]) {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(nBlvdLen, 0.34, 1.5), sidewalkMat);
    sw.position.set(nBlvdCx, 0.16, NORTH_BLVD_Z + sz);
    root.add(sw);
  }

  // 1D. East Suburban Boulevard (x = 104, North Segment z in [-86, 86.5] + South Segment z in [109.5, 218])
  const eSegs: [number, number][] = [
    [-86, 86.5],
    [109.5, 218],
  ];
  for (const [z0, z1] of eSegs) {
    const len = z1 - z0;
    const cz = (z0 + z1) * 0.5;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.3, len), blvdAsphaltMat);
    deck.position.set(EAST_BLVD_X, 0.08, cz);
    root.add(deck);
    for (const sx of [-6.8, 6.8]) {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.34, len), sidewalkMat);
      sw.position.set(EAST_BLVD_X + sx, 0.16, cz);
      root.add(sw);
    }
  }

  /* ==========================================================================
   *  2. WEST-TO-SOUTH ELEVATED CONCRETE VIADUCT OVERPASS (x = -92)
   * ========================================================================== */

  const ovZMin = -188;
  const ovZMax = 228;
  const ovSegs = 68;
  const ovHalfW = 7.2;

  // Custom curved viaduct road deck & box-girder underside Ribbon Geometry
  const ovDeckPos: number[] = [];
  const ovDeckUv: number[] = [];
  const ovDeckIdx: number[] = [];

  const ovGirderPos: number[] = [];
  const ovGirderUv: number[] = [];
  const ovGirderIdx: number[] = [];

  for (let i = 0; i <= ovSegs; i++) {
    const u = i / ovSegs;
    const z = THREE.MathUtils.lerp(ovZMin, ovZMax, u);
    const y = overpassElevationAt(z);
    const vCoord = u * 24;

    // Top road deck vertices (left, right)
    ovDeckPos.push(OVERPASS_X - ovHalfW, y, z, OVERPASS_X + ovHalfW, y, z);
    ovDeckUv.push(0, vCoord, 1, vCoord);

    // Side concrete parapet + underside box-girder profile (6 vertices per ring)
    const girderBot = y - 1.15;
    const parapetTop = y + 0.92;
    ovGirderPos.push(
      OVERPASS_X - ovHalfW - 0.45,
      parapetTop,
      z,
      OVERPASS_X - ovHalfW - 0.45,
      girderBot,
      z,
      OVERPASS_X - ovHalfW * 0.72,
      girderBot - 0.35,
      z,
      OVERPASS_X + ovHalfW * 0.72,
      girderBot - 0.35,
      z,
      OVERPASS_X + ovHalfW + 0.45,
      girderBot,
      z,
      OVERPASS_X + ovHalfW + 0.45,
      parapetTop,
      z
    );
    for (let k = 0; k < 6; k++) ovGirderUv.push(k / 5, vCoord);

    if (i < ovSegs) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      ovDeckIdx.push(a, c, b, b, c, d);

      const g0 = i * 6;
      const g1 = g0 + 6;
      for (let k = 0; k < 5; k++) {
        ovGirderIdx.push(g0 + k, g0 + k + 1, g1 + k, g0 + k + 1, g1 + k + 1, g1 + k);
      }
    }
  }

  const ovDeckGeo = new THREE.BufferGeometry();
  ovDeckGeo.setAttribute('position', new THREE.Float32BufferAttribute(ovDeckPos, 3));
  ovDeckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ovDeckUv, 2));
  ovDeckGeo.setIndex(ovDeckIdx);
  ovDeckGeo.computeVertexNormals();
  const ovDeckMesh = new THREE.Mesh(ovDeckGeo, overpassAsphaltMat);
  ovDeckMesh.receiveShadow = true;
  root.add(ovDeckMesh);

  const ovGirderGeo = new THREE.BufferGeometry();
  ovGirderGeo.setAttribute('position', new THREE.Float32BufferAttribute(ovGirderPos, 3));
  ovGirderGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ovGirderUv, 2));
  ovGirderGeo.setIndex(ovGirderIdx);
  ovGirderGeo.computeVertexNormals();
  const ovGirderMesh = new THREE.Mesh(ovGirderGeo, concreteMat);
  root.add(ovGirderMesh);

  // Sculpted Fluted Concrete T-Piers supporting the elevated viaduct (skipping SLEX roadway z in [84, 112])
  const pierZList = [44, 60, 78, 118, 136, 152];
  for (const pz of pierZList) {
    const deckY = overpassElevationAt(pz);
    const ground = groundY(OVERPASS_X, pz);
    const pierH = Math.max(1.5, deckY - 1.35 - (ground - 1.5));

    // Flared pier cap beam
    const cap = new THREE.Mesh(new THREE.BoxGeometry(13.6, 1.15, 1.9), concreteMat);
    cap.position.set(OVERPASS_X, deckY - 1.45, pz);
    root.add(cap);

    // Twin chamfered pier columns rooted solidly into ground
    for (const sx of [-4.2, 4.2]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.92, pierH, 8), concreteDarkMat);
      col.position.set(OVERPASS_X + sx, deckY - 1.45 - pierH * 0.5, pz);
      root.add(col);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.1, 2.3), concreteMat);
      plinth.position.set(OVERPASS_X + sx, ground + 0.1, pz);
      root.add(plinth);
    }
  }

  /* ==========================================================================
   *  3. SCULPTED GLOWING HIGHWAY & OVERPASS STREETLAMPS (Cobra-Head Masts,
   *     Volumetric Light Cones, Warm Road Light Pools & Sodium PBR PointLights)
   * ========================================================================== */

  interface LampPlacement {
    x: number;
    y: number;
    z: number;
    yaw: number;
    scaleY: number;
    roadY: number;
    roadPitch: number;
    isOverpass: boolean;
    halo: boolean;
  }

  interface LampHeadInfo {
    x: number;
    y: number;
    z: number;
    roadY: number;
    roadPitch: number;
    poolW: number;
    poolL: number;
    coneR: number;
    halo: boolean;
  }

  const twinLampSpots: LampPlacement[] = [];
  const singleLampSpots: LampPlacement[] = [];
  const lampHeads: LampHeadInfo[] = [];

  // 3A. SLEX 6-Lane Expressway: dense twin-arm median masts every 18m + outer shoulder lamps near park trees
  for (let x = -234; x <= 234; x += 18) {
    if (Math.abs(x - OVERPASS_X) < 10.5) continue; // Keep clear directly underneath the viaduct crossing
    twinLampSpots.push({
      x,
      y: 0.95,
      z: SLEX_Z,
      yaw: 0,
      scaleY: 1.0,
      roadY: 0.25,
      roadPitch: 0,
      isOverpass: false,
      halo: Math.abs(x) < 190,
    });
  }
  // Outer shoulder cantilevered lamps along SLEX tree-lined verges (directly opposite symmetric pairs)
  for (let x = -162; x <= 162; x += 36) {
    if (Math.abs(x) < 15 || Math.abs(x - OVERPASS_X) < 14) continue;
    singleLampSpots.push({
      x,
      y: 0.35,
      z: SLEX_Z - 12.15,
      yaw: 0, // reaches +Z over Westbound outer lane & bathes North shoulder trees
      scaleY: 0.96,
      roadY: 0.25,
      roadPitch: 0,
      isOverpass: false,
      halo: Math.abs(x) < 140,
    });
    singleLampSpots.push({
      x,
      y: 0.35,
      z: SLEX_Z + 12.15,
      yaw: Math.PI, // reaches -Z over Eastbound outer lane & bathes South shoulder trees
      scaleY: 0.96,
      roadY: 0.25,
      roadPitch: 0,
      isOverpass: false,
      halo: Math.abs(x) < 140,
    });
  }

  // 3B. West Elevated Concrete Viaduct Overpass: twin-arm median masts every 18m + hero bridge parapet lamps
  for (let z = -172; z <= 212; z += 18) {
    const deckY = overpassElevationAt(z);
    const pitch = -Math.atan(overpassSlopeAt(z));
    twinLampSpots.push({
      x: OVERPASS_X,
      y: deckY,
      z,
      yaw: Math.PI / 2,
      scaleY: 0.94,
      roadY: deckY,
      roadPitch: pitch,
      isOverpass: true,
      halo: z > -145 && z < 190,
    });
  }
  // Elevated viaduct outer parapet accent lamps across the iconic flyover arch (opposite symmetric pairs)
  for (let z = 44; z <= 152; z += 27) {
    const deckY = overpassElevationAt(z);
    const pitch = -Math.atan(overpassSlopeAt(z));
    singleLampSpots.push({
      x: OVERPASS_X + 7.45,
      y: deckY + 0.82,
      z,
      yaw: -Math.PI / 2, // reaches -X over Northbound overpass deck
      scaleY: 0.84,
      roadY: deckY,
      roadPitch: pitch,
      isOverpass: true,
      halo: true,
    });
    singleLampSpots.push({
      x: OVERPASS_X - 7.45,
      y: deckY + 0.82,
      z,
      yaw: Math.PI / 2, // reaches +X over Southbound overpass deck
      scaleY: 0.84,
      roadY: deckY,
      roadPitch: pitch,
      isOverpass: true,
      halo: true,
    });
  }

  // 3C. Tandang Mythos Parkway Access Avenue (cleanly on outer grass verges — 100% clear of sidewalks, Lot A/B driveways, crosswalks & toll columns)
  for (const z of [72.75, 86.4]) {
    singleLampSpots.push({
      x: -7.75,
      y: 0.28,
      z,
      yaw: Math.PI / 2,
      scaleY: 0.86,
      roadY: 0.2,
      roadPitch: 0,
      isOverpass: false,
      halo: true,
    });
    singleLampSpots.push({
      x: 7.75,
      y: 0.28,
      z,
      yaw: -Math.PI / 2,
      scaleY: 0.86,
      roadY: 0.2,
      roadPitch: 0,
      isOverpass: false,
      halo: true,
    });
  }

  // 3D. East & North Suburban Perimeter Boulevards (directly opposite symmetric pairs at outer curb ±7.60m)
  for (let z = -80; z <= 78; z += 20) {
    singleLampSpots.push({
      x: EAST_BLVD_X - 7.6,
      y: 0.28,
      z,
      yaw: Math.PI / 2,
      scaleY: 0.92,
      roadY: 0.23,
      roadPitch: 0,
      isOverpass: false,
      halo: true,
    });
    singleLampSpots.push({
      x: EAST_BLVD_X + 7.6,
      y: 0.28,
      z,
      yaw: -Math.PI / 2,
      scaleY: 0.92,
      roadY: 0.23,
      roadPitch: 0,
      isOverpass: false,
      halo: true,
    });
  }
  for (let z = 118; z <= 202; z += 22) {
    singleLampSpots.push({
      x: EAST_BLVD_X - 7.6,
      y: 0.28,
      z,
      yaw: Math.PI / 2,
      scaleY: 0.92,
      roadY: 0.23,
      roadPitch: 0,
      isOverpass: false,
      halo: z < 175,
    });
    singleLampSpots.push({
      x: EAST_BLVD_X + 7.6,
      y: 0.28,
      z,
      yaw: -Math.PI / 2,
      scaleY: 0.92,
      roadY: 0.23,
      roadPitch: 0,
      isOverpass: false,
      halo: z < 175,
    });
  }
  for (let x = -74; x <= 194; x += 22) {
    singleLampSpots.push({
      x,
      y: 0.28,
      z: NORTH_BLVD_Z + 7.6,
      yaw: Math.PI,
      scaleY: 0.92,
      roadY: 0.23,
      roadPitch: 0,
      isOverpass: false,
      halo: Math.abs(x) < 145,
    });
    singleLampSpots.push({
      x,
      y: 0.28,
      z: NORTH_BLVD_Z - 7.6,
      yaw: 0,
      scaleY: 0.92,
      roadY: 0.23,
      roadPitch: 0,
      isOverpass: false,
      halo: Math.abs(x) < 145,
    });
  }

  // ---- Build Sculpted Multi-Part Cobra-Head Luminaire Geometries ----
  const buildCobraArmParts = (sideSign: 1 | -1, shaftTopY: number, reach: number) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, shaftTopY - 0.35, 0),
      new THREE.Vector3(0, shaftTopY + 0.52, sideSign * reach * 0.42),
      new THREE.Vector3(0, shaftTopY + 0.82, sideSign * reach * 0.8),
      new THREE.Vector3(0, shaftTopY + 0.72, sideSign * reach),
    ]);
    const arm = new THREE.TubeGeometry(curve, 9, 0.068, 6, false);

    // Aerodynamic die-cast aluminum cobra-head luminaire hood
    const hood = new THREE.BoxGeometry(0.46, 0.19, 1.04);
    hood.rotateX(sideSign * 0.1);
    hood.translate(0, shaftTopY + 0.72, sideSign * (reach + 0.28));

    const hoodCap = new THREE.CylinderGeometry(0.16, 0.24, 0.14, 6);
    hoodCap.scale(1.0, 1.0, 1.9);
    hoodCap.translate(0, shaftTopY + 0.84, sideSign * (reach + 0.26));

    // Recessed glowing warm-amber optical glass lens on underside of cobra head
    const lens = new THREE.BoxGeometry(0.36, 0.09, 0.78);
    lens.rotateX(sideSign * 0.1);
    lens.translate(0, shaftTopY + 0.61, sideSign * (reach + 0.3));

    return { arm, hood, hoodCap, lens };
  };

  // Twin-Arm Median Mast Geometry (anchor plinth + tapered octagonal shaft + twin curved davit arms)
  const twinBase = new THREE.CylinderGeometry(0.24, 0.32, 0.65, 8);
  twinBase.translate(0, 0.325, 0);
  const twinCollar = new THREE.CylinderGeometry(0.21, 0.25, 0.28, 8);
  twinCollar.translate(0, 0.74, 0);
  const twinShaft = new THREE.CylinderGeometry(0.105, 0.195, 7.65, 8);
  twinShaft.translate(0, 4.65, 0);
  const twinFinial = new THREE.ConeGeometry(0.11, 0.28, 8);
  twinFinial.translate(0, 8.62, 0);

  const armPos = buildCobraArmParts(1, 8.1, 2.45);
  const armNeg = buildCobraArmParts(-1, 8.1, 2.45);

  const twinPoleGeo =
    mergeGeometries([twinBase, twinCollar, twinShaft, twinFinial, armPos.arm, armNeg.arm], false) ||
    twinShaft;
  const twinHoodGeo =
    mergeGeometries([armPos.hood, armPos.hoodCap, armNeg.hood, armNeg.hoodCap], false) || armPos.hood;
  const twinLensGeo = mergeGeometries([armPos.lens, armNeg.lens], false) || armPos.lens;

  [
    twinBase,
    twinCollar,
    twinShaft,
    twinFinial,
    armPos.arm,
    armNeg.arm,
    armPos.hood,
    armPos.hoodCap,
    armNeg.hood,
    armNeg.hoodCap,
    armPos.lens,
    armNeg.lens,
  ].forEach((g) => g.dispose());

  // Single-Arm Cantilevered Shoulder / Boulevard / Overpass-Parapet Mast Geometry
  const sBase = new THREE.CylinderGeometry(0.22, 0.29, 0.58, 8);
  sBase.translate(0, 0.29, 0);
  const sShaft = new THREE.CylinderGeometry(0.095, 0.175, 7.15, 8);
  sShaft.translate(0, 4.1, 0);
  const sFinial = new THREE.ConeGeometry(0.1, 0.24, 8);
  sFinial.translate(0, 7.78, 0);
  const sArm = buildCobraArmParts(1, 7.35, 2.25);

  const singlePoleGeo =
    mergeGeometries([sBase, sShaft, sFinial, sArm.arm], false) || sShaft;
  const singleHoodGeo = mergeGeometries([sArm.hood, sArm.hoodCap], false) || sArm.hood;
  const singleLensGeo = sArm.lens;
  [sBase, sShaft, sFinial, sArm.arm, sArm.hood, sArm.hoodCap].forEach((g) => g.dispose());

  // Refined Street Lamp Materials (Galvanized Steel Mast, Aluminum Cobra Hood, Glowing Warm Sodium Lens)
  const lampHoodMat = new THREE.MeshStandardMaterial({
    color: 0xb7c0cc,
    roughness: 0.34,
    metalness: 0.78,
  });
  const sodiumLensMat = new THREE.MeshBasicMaterial({
    color: 0xffe6a6,
  });
  const warmSodiumHaloMat = gGold.clone();
  warmSodiumHaloMat.color.setHex(0xffc966);
  warmSodiumHaloMat.opacity = 0.84;

  const dummy = new THREE.Object3D();

  // Instantiate Twin-Arm Median Masts
  const twinPoleInst = new THREE.InstancedMesh(twinPoleGeo, poleDarkMat, Math.max(1, twinLampSpots.length));
  const twinHoodInst = new THREE.InstancedMesh(twinHoodGeo, lampHoodMat, Math.max(1, twinLampSpots.length));
  const twinLensInst = new THREE.InstancedMesh(twinLensGeo, sodiumLensMat, Math.max(1, twinLampSpots.length));

  twinLampSpots.forEach((ls, i) => {
    dummy.position.set(ls.x, ls.y, ls.z);
    dummy.rotation.set(0, ls.yaw, 0);
    dummy.scale.set(1, ls.scaleY, 1);
    dummy.updateMatrix();
    twinPoleInst.setMatrixAt(i, dummy.matrix);
    twinHoodInst.setMatrixAt(i, dummy.matrix);
    twinLensInst.setMatrixAt(i, dummy.matrix);

    const headY = ls.y + 8.7 * ls.scaleY;
    const sinY = Math.sin(ls.yaw);
    const cosY = Math.cos(ls.yaw);
    const reach = 2.75;
    for (const side of [-1, 1]) {
      const hx = ls.x + sinY * reach * side;
      const hz = ls.z + cosY * reach * side;
      lampHeads.push({
        x: hx,
        y: headY,
        z: hz,
        roadY: ls.roadY,
        roadPitch: ls.roadPitch,
        poolW: ls.isOverpass ? 10.5 : 13.5,
        poolL: ls.isOverpass ? 15.5 : 17.5,
        coneR: ls.isOverpass ? 4.4 : 5.4,
        halo: ls.halo,
      });
      if (ls.halo) {
        glow(root, hx, headY - 0.08, hz, ls.isOverpass ? 5.6 : 6.4, warmSodiumHaloMat, true);
      }
    }
  });
  twinPoleInst.instanceMatrix.needsUpdate = true;
  twinPoleInst.computeBoundingSphere();
  twinHoodInst.instanceMatrix.needsUpdate = true;
  twinHoodInst.computeBoundingSphere();
  twinLensInst.instanceMatrix.needsUpdate = true;
  twinLensInst.computeBoundingSphere();
  root.add(twinPoleInst, twinHoodInst, twinLensInst);

  // Instantiate Single-Arm Cantilevered Masts
  const singlePoleInst = new THREE.InstancedMesh(singlePoleGeo, poleDarkMat, Math.max(1, singleLampSpots.length));
  const singleHoodInst = new THREE.InstancedMesh(singleHoodGeo, lampHoodMat, Math.max(1, singleLampSpots.length));
  const singleLensInst = new THREE.InstancedMesh(singleLensGeo, sodiumLensMat, Math.max(1, singleLampSpots.length));

  singleLampSpots.forEach((ls, i) => {
    dummy.position.set(ls.x, ls.y, ls.z);
    dummy.rotation.set(0, ls.yaw, 0);
    dummy.scale.set(1, ls.scaleY, 1);
    dummy.updateMatrix();
    singlePoleInst.setMatrixAt(i, dummy.matrix);
    singleHoodInst.setMatrixAt(i, dummy.matrix);
    singleLensInst.setMatrixAt(i, dummy.matrix);

    const headY = ls.y + 7.95 * ls.scaleY;
    const reach = 2.55;
    const hx = ls.x + Math.sin(ls.yaw) * reach;
    const hz = ls.z + Math.cos(ls.yaw) * reach;
    lampHeads.push({
      x: hx,
      y: headY,
      z: hz,
      roadY: ls.roadY,
      roadPitch: ls.roadPitch,
      poolW: ls.isOverpass ? 9.5 : 13.0,
      poolL: ls.isOverpass ? 14.0 : 16.5,
      coneR: ls.isOverpass ? 4.1 : 5.1,
      halo: ls.halo,
    });
    if (ls.halo) {
      glow(root, hx, headY - 0.08, hz, 5.4, warmSodiumHaloMat, true);
    }
  });
  singlePoleInst.instanceMatrix.needsUpdate = true;
  singlePoleInst.computeBoundingSphere();
  singleHoodInst.instanceMatrix.needsUpdate = true;
  singleHoodInst.computeBoundingSphere();
  singleLensInst.instanceMatrix.needsUpdate = true;
  singleLensInst.computeBoundingSphere();
  root.add(singlePoleInst, singleHoodInst, singleLensInst);

  // ---- Volumetric Downward Night-Haze Light Cones & Warm Asphalt Road Light Pools ----
  const lightConeTex = makeLightConeTexture();
  const lightPoolTex = makeLightPoolTexture(maxAniso);

  const unitConeGeo = new THREE.CylinderGeometry(0.18, 1.0, 1.0, 14, 1, true);
  unitConeGeo.translate(0, -0.5, 0); // Pivot at top luminaire lens, extends downward to y = -1

  const lightConeMat = new THREE.MeshBasicMaterial({
    map: lightConeTex,
    color: 0xffc666,
    transparent: true,
    opacity: 0.15,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const unitPoolGeo = new THREE.PlaneGeometry(1.0, 1.0);
  unitPoolGeo.rotateX(-Math.PI / 2);

  const roadPoolMat = new THREE.MeshBasicMaterial({
    map: lightPoolTex,
    color: 0xffc262,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const headCount = Math.max(1, lampHeads.length);
  const lightConeInst = new THREE.InstancedMesh(unitConeGeo, lightConeMat, headCount);
  const roadPoolInst = new THREE.InstancedMesh(unitPoolGeo, roadPoolMat, headCount);

  lampHeads.forEach((hd, i) => {
    const coneH = Math.max(3.5, hd.y - hd.roadY - 0.15);
    dummy.position.set(hd.x, hd.y - 0.1, hd.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(hd.coneR, coneH, hd.coneR);
    dummy.updateMatrix();
    lightConeInst.setMatrixAt(i, dummy.matrix);

    // Flush warm elliptical light pool on asphalt (tilted cleanly to match overpass slope)
    dummy.position.set(hd.x, hd.roadY + 0.055, hd.z);
    dummy.rotation.set(hd.roadPitch, 0, 0);
    dummy.scale.set(hd.poolW, 1, hd.poolL);
    dummy.updateMatrix();
    roadPoolInst.setMatrixAt(i, dummy.matrix);
  });
  lightConeInst.instanceMatrix.needsUpdate = true;
  lightConeInst.computeBoundingSphere();
  roadPoolInst.instanceMatrix.needsUpdate = true;
  roadPoolInst.computeBoundingSphere();
  root.add(lightConeInst, roadPoolInst);

  // ---- 6 Strategic Real PBR Warm Sodium PointLights (physically illuminating asphalt, cars, piers & trees) ----
  const highwayPointSpecs: [number, number, number, number, number][] = [
    [-26, 8.6, SLEX_Z, 26, 52],          // SLEX West-Center + Parkway trees & gantry
    [30, 8.6, SLEX_Z, 26, 52],           // SLEX East-Center + Parkway palms & greenbelt
    [84, 8.6, SLEX_Z, 24, 50],           // SLEX East Commercial approach & shoulder trees
    [OVERPASS_X, 16.4, SLEX_Z, 28, 56],  // Elevated Viaduct Overpass Hero Crossing over SLEX
    [OVERPASS_X, 10.6, 48, 22, 46],      // Elevated Viaduct North Ramp & flanking tree grove
    [EAST_BLVD_X - 2, 8.2, 22, 20, 44],  // East Boulevard & eastern park greenbelt trees
  ];
  const highwayLights: THREE.PointLight[] = [];
  for (const [lx, ly, lz, inten, dist] of highwayPointSpecs) {
    const pl = new THREE.PointLight(0xffb852, inten, dist, 0.68);
    pl.position.set(lx, ly, lz);
    root.add(pl);
    highwayLights.push(pl);
  }

  /* ==========================================================================
   *  4. PHILIPPINE SUBURBAN ARCHITECTURE (LAGUNA / SLEX DISTRICTS)
   * ========================================================================== */

  const aviationBeacons: { sp: THREE.Sprite; ph: number }[] = [];

  // Shared Architectural Detail Helpers: Recessed Reflective Windows & Framed Doorways
  const addRecessedWindow = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotY: number,
    glassMat: THREE.Material = reflectiveWinGlassMat
  ) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.y = rotY;
    // Recessed dark frame surround
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.26, h + 0.24, 0.22), trimTimberMat);
    frame.position.z = 0.06;
    wg.add(frame);
    // Recessed sky-reflective glass pane inset inside frame
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassMat);
    pane.position.z = 0.175;
    wg.add(pane);
    // Mullion crosshair
    const vMul = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, 0.05), poleDarkMat);
    vMul.position.z = 0.185;
    wg.add(vMul);
    const hMul = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, 0.05), poleDarkMat);
    hMul.position.set(0, h * 0.12, 0.185);
    wg.add(hMul);
    // Projecting beveled stone sill & lintel
    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.42, 0.14, 0.34), stuccoCreamMat);
    sill.position.set(0, -h * 0.5 - 0.1, 0.12);
    wg.add(sill);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(w + 0.38, 0.15, 0.3), stuccoCreamMat);
    lintel.position.set(0, h * 0.5 + 0.1, 0.1);
    wg.add(lintel);
    parent.add(wg);
  };

  const addRecessedDoorway = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotY: number
  ) => {
    const dg = new THREE.Group();
    dg.position.set(x, y, z);
    dg.rotation.y = rotY;
    // Deep masonry surround & recessed dark alcove
    const surround = new THREE.Mesh(new THREE.BoxGeometry(w + 0.44, h + 0.28, 0.32), stuccoCreamMat);
    surround.position.set(0, h * 0.5 + 0.08, 0.08);
    dg.add(surround);
    const cavity = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), recessDarkMat);
    cavity.position.set(0, h * 0.5, 0.21);
    dg.add(cavity);
    // Recessed double glazed door panels with transom
    const glassDoor = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.88, h * 0.88), mallGlassMat);
    glassDoor.position.set(0, h * 0.5, 0.26);
    dg.add(glassDoor);
    const centerBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.08), steelMat);
    centerBar.position.set(0, h * 0.5, 0.27);
    dg.add(centerBar);
    // Stone entry step
    const step = new THREE.Mesh(new THREE.BoxGeometry(w + 0.72, 0.22, 0.68), concreteMat);
    step.position.set(0, 0.11, 0.36);
    dg.add(step);
    parent.add(dg);
  };

  // Shared unit 1x1x1 axis-aligned 4-sided hip roof geometry (pre-rotated by PI/4 before any non-uniform scale)
  const unitHipRoofGeo = new THREE.ConeGeometry(Math.SQRT1_2, 1.0, 4);
  unitHipRoofGeo.rotateY(Math.PI / 4);

  for (let i = 0; i < BUILDING_PLOTS.length; i++) {
    const p = BUILDING_PLOTS[i];
    const gy = groundY(p.x, p.z);
    const bGrp = new THREE.Group();
    bGrp.position.set(p.x, gy, p.z);
    bGrp.rotation.y = p.rotY;
    const nearPark = Math.hypot(p.x, p.z) < 108;

    // Deep grounded concrete foundation plinth prevents any floating edges on subtle terrain transitions
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(p.w + 1.2, 2.6, p.d + 1.2),
      concreteDarkMat
    );
    plinth.position.y = -1.0;
    plinth.receiveShadow = nearPark;
    bGrp.add(plinth);

    if (p.kind === 'mall') {
      // Composite Laguna Lifestyle Mall: textured brick/concrete body, beveled cornice, recessed reflective glass atrium, pitched skylight & doorway
      const baseClad = new THREE.Mesh(
        new THREE.BoxGeometry(p.w + 0.25, 3.6, p.d + 0.25),
        p.variant === 0 ? brickWarmMat : concreteMat
      );
      baseClad.position.y = 1.8;
      baseClad.castShadow = nearPark;
      baseClad.receiveShadow = nearPark;
      bGrp.add(baseClad);

      const mainBody = new THREE.Mesh(
        new THREE.BoxGeometry(p.w, p.h - 3.2, p.d),
        p.variant === 0 ? stuccoWarmMat : stuccoCreamMat
      );
      mainBody.position.y = 3.2 + (p.h - 3.2) * 0.5;
      mainBody.castShadow = nearPark;
      mainBody.receiveShadow = nearPark;
      bGrp.add(mainBody);

      // Projecting belt cornice & stepped beveled roof parapet crown
      const belt = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.65, 0.34, p.d + 0.65), stuccoStoneMat);
      belt.position.y = 3.65;
      bGrp.add(belt);
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.9, 0.42, p.d + 0.9), stuccoCreamMat);
      cornice.position.y = p.h + 0.1;
      bGrp.add(cornice);
      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(p.w * 0.95, 1.35, p.d * 0.95),
        p.variant === 1 ? awningTealMat : awningMaroonMat
      );
      crown.position.y = p.h + 0.82;
      crown.castShadow = nearPark;
      bGrp.add(crown);

      // Pitched glazed skylight atrium ridge on roof (pre-rotated unit hip geometry prevents 45° skew)
      const skylight = new THREE.Mesh(unitHipRoofGeo, mallGlassMat);
      skylight.scale.set(p.w * 0.46, 2.2, p.d * 0.36);
      skylight.position.set(0, p.h + 2.45, -p.d * 0.08);
      bGrp.add(skylight);

      // Recessed reflective glass entrance atrium with structural steel mullions & framed lobby doorway
      const atriumFrame = new THREE.Mesh(
        new THREE.BoxGeometry(p.w * 0.5, p.h * 0.74, 0.9),
        stuccoStoneMat
      );
      atriumFrame.position.set(0, p.h * 0.37, -p.d * 0.5 - 0.12);
      bGrp.add(atriumFrame);
      const atrium = new THREE.Mesh(
        new THREE.BoxGeometry(p.w * 0.45, p.h * 0.68, 0.95),
        mallGlassMat
      );
      atrium.position.set(0, p.h * 0.37, -p.d * 0.5 - 0.22);
      bGrp.add(atrium);
      for (let m = -2; m <= 2; m++) {
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.16, p.h * 0.7, 0.22), steelMat);
        mullion.position.set(m * (p.w * 0.095), p.h * 0.37, -p.d * 0.5 - 0.68);
        bGrp.add(mullion);
      }
      addRecessedDoorway(bGrp, 0, 0.1, -p.d * 0.5 - 0.52, 4.4, 3.1, Math.PI);
      glow(bGrp, 0, p.h * 0.45, -p.d * 0.5 - 1.1, 9.5, gWht, true);

      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(p.w * 0.56, 0.42, 3.8),
        p.variant === 2 ? awningAmberMat : awningMaroonMat
      );
      canopy.position.set(0, 3.7, -p.d * 0.5 - 1.7);
      canopy.castShadow = nearPark;
      bGrp.add(canopy);
      for (const cx of [-p.w * 0.23, p.w * 0.23]) {
        const cCol = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 3.6, 8), concreteMat);
        cCol.position.set(cx, 1.8, -p.d * 0.5 - 3.2);
        bGrp.add(cCol);
      }

      // Recessed ground-floor retail display windows & upper windows flanking the atrium
      for (const sx of [-1, 1]) {
        addRecessedWindow(bGrp, sx * p.w * 0.36, 2.0, -p.d * 0.5 - 0.06, p.w * 0.19, 2.35, Math.PI, storefrontGlowMat);
        addRecessedWindow(bGrp, sx * p.w * 0.36, p.h * 0.66, -p.d * 0.5 - 0.04, p.w * 0.18, 2.1, Math.PI, reflectiveWinGlassMat);
      }

      // Rooftop mechanical HVAC housings
      for (const rx of [-p.w * 0.28, p.w * 0.28]) {
        const hvac = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.65, 3.2), stuccoStoneMat);
        hvac.position.set(rx, p.h + 1.9, 2.0);
        bGrp.add(hvac);
      }

      // Illuminated commercial mall fascia sign facing the theme park / SLEX
      if (p.signText) {
        const sAccent = p.variant === 0 ? '#6e1920' : p.variant === 1 ? '#124e52' : '#7b4312';
        const sTex = makeMallSignTexture(p.signText, sAccent, maxAniso);
        const sMat = new THREE.MeshStandardMaterial({
          map: sTex,
          emissive: 0xffffff,
          emissiveMap: sTex,
          emissiveIntensity: 0.7,
          roughness: 0.42,
        });
        const signBoard = new THREE.Mesh(new THREE.BoxGeometry(12.8, 2.2, 0.35), [
          steelMat,
          steelMat,
          steelMat,
          steelMat,
          sMat,
          sMat,
        ]);
        signBoard.position.set(0, p.h + 0.82, -p.d * 0.5 - 0.25);
        bGrp.add(signBoard);
      }
    } else if (p.kind === 'condo') {
      // Composite Laguna Mid-Rise Condo: brick/concrete podium + recessed lobby + architectural cornice tower + pitched penthouse
      const podH = 5.4;
      const podium = new THREE.Mesh(
        new THREE.BoxGeometry(p.w + 2.2, podH, p.d + 2.2),
        p.variant % 2 === 0 ? brickWarmMat : stuccoWarmMat
      );
      podium.position.y = podH * 0.5;
      podium.castShadow = nearPark;
      podium.receiveShadow = nearPark;
      bGrp.add(podium);

      const podCornice = new THREE.Mesh(new THREE.BoxGeometry(p.w + 2.75, 0.38, p.d + 2.75), stuccoCreamMat);
      podCornice.position.y = podH + 0.14;
      bGrp.add(podCornice);

      // Recessed reflective glass ground-floor lobby + entrance canopy & doorway
      const lobby = new THREE.Mesh(
        new THREE.BoxGeometry(p.w * 0.68, 2.8, p.d + 2.38),
        mallGlassMat
      );
      lobby.position.y = 1.65;
      bGrp.add(lobby);
      addRecessedDoorway(bGrp, 0, 0.1, -(p.d + 2.2) * 0.5 - 0.04, 3.2, 2.7, Math.PI);
      const podCanopy = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.28, 2.2), steelMat);
      podCanopy.position.set(0, 3.3, -(p.d + 2.2) * 0.5 - 1.05);
      bGrp.add(podCanopy);

      const towerH = p.h - podH;
      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(p.w, towerH, p.d),
        condoMats[p.variant % condoMats.length]
      );
      tower.position.y = podH + towerH * 0.5;
      tower.castShadow = nearPark;
      tower.receiveShadow = nearPark;
      bGrp.add(tower);

      // Structural corner pilasters & horizontal balcony slab bands creating realistic depth
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const pil = new THREE.Mesh(new THREE.BoxGeometry(1.15, towerH + 0.8, 1.15), stuccoCreamMat);
          pil.position.set(sx * (p.w * 0.5 - 0.08), podH + towerH * 0.5, sz * (p.d * 0.5 - 0.08));
          bGrp.add(pil);
        }
      }
      const bandSteps = Math.max(2, Math.floor(towerH / 5.5));
      for (let b = 1; b < bandSteps; b++) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.78, 0.36, p.d + 0.78), stuccoCreamMat);
        band.position.y = podH + (towerH * b) / bandSteps;
        bGrp.add(band);
      }

      // Stepped beveled roof cornice + overhanging architectural crown + elevator core penthouse with pitched hip cap
      const parapet = new THREE.Mesh(
        new THREE.BoxGeometry(p.w + 1.25, 1.2, p.d + 1.25),
        stuccoCreamMat
      );
      parapet.position.y = p.h + 0.55;
      bGrp.add(parapet);
      const upperEave = new THREE.Mesh(
        new THREE.BoxGeometry(p.w + 1.75, 0.38, p.d + 1.75),
        stuccoStoneMat
      );
      upperEave.position.y = p.h + 1.25;
      bGrp.add(upperEave);

      const penthouse = new THREE.Mesh(
        new THREE.BoxGeometry(p.w * 0.54, 3.6, p.d * 0.54),
        stuccoWarmMat
      );
      penthouse.position.set(-p.w * 0.08, p.h + 2.8, 0);
      bGrp.add(penthouse);
      const pentRoof = new THREE.Mesh(
        unitHipRoofGeo,
        p.variant % 2 === 0 ? roofTerracottaMat : roofSlateMat
      );
      pentRoof.scale.set(p.w * 0.62, 2.2, p.d * 0.62);
      pentRoof.position.set(-p.w * 0.08, p.h + 5.7, 0);
      bGrp.add(pentRoof);

      const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 2.8, 10), waterTankMat);
      tank.position.set(p.w * 0.28, p.h + 2.5, p.d * 0.18);
      bGrp.add(tank);

      // Subtle pulsing red aviation beacon on taller condos (height >= 28m)
      if (p.h >= 28) {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 3.4, 5), steelMat);
        mast.position.set(-p.w * 0.12, p.h + 6.4, 0);
        bGrp.add(mast);
        const beacon = glow(bGrp, -p.w * 0.12, p.h + 8.15, 0, 2.8, gFire, false);
        aviationBeacons.push({ sp: beacon, ph: i * 0.91 });
      }
    } else if (p.kind === 'office') {
      // Composite Laguna Tech-Park / BPO Office Block: reflective curtain wall + projecting concrete sun fins + recessed lobby
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(p.w, p.h, p.d),
        officeMats[p.variant % officeMats.length]
      );
      body.position.y = p.h * 0.5;
      body.castShadow = nearPark;
      body.receiveShadow = nearPark;
      bGrp.add(body);

      // Projecting vertical architectural concrete fins creating recessed glazed bays
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const pier = new THREE.Mesh(new THREE.BoxGeometry(1.15, p.h + 0.9, 1.15), stuccoStoneMat);
          pier.position.set(sx * (p.w * 0.5 - 0.15), (p.h + 0.9) * 0.5, sz * (p.d * 0.5 - 0.15));
          bGrp.add(pier);
        }
      }
      for (const fx of [-p.w * 0.2, p.w * 0.2]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.45, p.h, p.d + 0.65), concreteMat);
        fin.position.set(fx, p.h * 0.5, 0);
        bGrp.add(fin);
      }
      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(p.w + 1.25, 1.35, p.d + 1.25),
        stuccoCreamMat
      );
      crown.position.y = p.h + 0.62;
      bGrp.add(crown);
      const crownTrim = new THREE.Mesh(
        new THREE.BoxGeometry(p.w + 1.75, 0.4, p.d + 1.75),
        stuccoStoneMat
      );
      crownTrim.position.y = p.h + 1.42;
      bGrp.add(crownTrim);
      const roofCap = new THREE.Mesh(unitHipRoofGeo, roofSlateMat);
      roofCap.scale.set(p.w * 0.66, 2.0, p.d * 0.66);
      roofCap.position.y = p.h + 2.62;
      bGrp.add(roofCap);

      // Recessed reflective glass lobby entrance + cantilevered steel canopy
      addRecessedDoorway(bGrp, 0, 0.1, -p.d * 0.5 - 0.04, 3.6, 3.0, Math.PI);
      const lobbyCanopy = new THREE.Mesh(new THREE.BoxGeometry(p.w * 0.5, 0.35, 3.1), steelMat);
      lobbyCanopy.position.set(0, 3.45, -p.d * 0.5 - 1.35);
      bGrp.add(lobbyCanopy);
    } else if (p.kind === 'shophouse') {
      // 2-3 Story Corner Shophouse: brick ground floor, stucco upper floor, recessed retail/windows, framed doorway & pitched overhanging roof
      const groundH = 3.2;
      const lowerBox = new THREE.Mesh(
        new THREE.BoxGeometry(p.w + 0.12, groundH, p.d + 0.12),
        p.variant === 0 ? brickWarmMat : brickTerracottaMat
      );
      lowerBox.position.y = groundH * 0.5;
      lowerBox.castShadow = nearPark;
      lowerBox.receiveShadow = nearPark;
      bGrp.add(lowerBox);

      const upperH = Math.max(2.6, p.h - groundH);
      const upperBox = new THREE.Mesh(
        new THREE.BoxGeometry(p.w, upperH, p.d),
        townhouseMats[p.variant % townhouseMats.length]
      );
      upperBox.position.y = groundH + upperH * 0.5;
      upperBox.castShadow = nearPark;
      upperBox.receiveShadow = nearPark;
      bGrp.add(upperBox);

      // Recessed ground-floor doorway + flanking glowing reflective storefront windows
      addRecessedDoorway(bGrp, -p.w * 0.24, 0.08, -p.d * 0.5 - 0.05, 1.55, 2.35, Math.PI);
      addRecessedWindow(bGrp, p.w * 0.18, 1.55, -p.d * 0.5 - 0.05, p.w * 0.36, 1.9, Math.PI, storefrontGlowMat);
      // Recessed upper-floor reflective windows
      for (const wx of [-p.w * 0.24, p.w * 0.24]) {
        addRecessedWindow(bGrp, wx, groundH + upperH * 0.5, -p.d * 0.5 - 0.02, 1.55, 1.45, Math.PI, reflectiveWinGlassMat);
      }

      const awnMat = p.variant === 0 ? awningMaroonMat : p.variant === 1 ? awningTealMat : awningAmberMat;
      const awning = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.5, 0.24, 2.0), awnMat);
      awning.position.set(0, 3.12, -p.d * 0.5 - 0.92);
      awning.castShadow = nearPark;
      bGrp.add(awning);

      // Overhanging soffit + pitched tiled hip roof (axis-aligned, zero 45° diamond skew)
      const soffit = new THREE.Mesh(new THREE.BoxGeometry(p.w + 1.1, 0.24, p.d + 1.1), trimTimberMat);
      soffit.position.y = p.h + 0.12;
      bGrp.add(soffit);
      const shRoofMat = p.variant === 0 ? roofTerracottaMat : p.variant === 1 ? roofSlateMat : roofGreenMat;
      const shRoof = new THREE.Mesh(unitHipRoofGeo, shRoofMat);
      shRoof.scale.set(p.w + 1.4, 2.15, p.d + 1.4);
      shRoof.position.y = p.h + 0.24 + 1.075;
      shRoof.castShadow = nearPark;
      bGrp.add(shRoof);
    } else if (p.kind === 'townhouse') {
      // Filipino Subdivision 2-Story Townhouse: textured brick base + stucco upper + pitched tiled hip roof + recessed windows & front porch doorway
      const groundH = p.h * 0.48;
      const baseWall = new THREE.Mesh(
        new THREE.BoxGeometry(p.w + 0.1, groundH, p.d + 0.1),
        p.variant === 1 ? brickTerracottaMat : brickWarmMat
      );
      baseWall.position.y = groundH * 0.5;
      baseWall.castShadow = nearPark;
      baseWall.receiveShadow = nearPark;
      bGrp.add(baseWall);

      const upperWall = new THREE.Mesh(
        new THREE.BoxGeometry(p.w, p.h - groundH, p.d),
        p.variant === 0 ? stuccoWarmMat : stuccoCreamMat
      );
      upperWall.position.y = groundH + (p.h - groundH) * 0.5;
      upperWall.castShadow = nearPark;
      upperWall.receiveShadow = nearPark;
      bGrp.add(upperWall);

      // Belt cornice dividing ground & second story
      const belt = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.36, 0.2, p.d + 0.36), stuccoCreamMat);
      belt.position.y = groundH;
      bGrp.add(belt);

      // Recessed doorway + ground & second-story recessed reflective windows
      addRecessedDoorway(bGrp, -p.w * 0.18, 0.08, -p.d * 0.5 - 0.04, 1.35, 2.25, Math.PI);
      addRecessedWindow(bGrp, p.w * 0.22, 1.55, -p.d * 0.5 - 0.04, 1.45, 1.35, Math.PI, reflectiveWinGlassMat);
      for (const wx of [-p.w * 0.22, p.w * 0.22]) {
        addRecessedWindow(bGrp, wx, groundH + (p.h - groundH) * 0.54, -p.d * 0.5 - 0.02, 1.4, 1.35, Math.PI, reflectiveWinGlassMat);
      }

      // Overhanging timber soffit eaves + 4-sided pitched tiled hip roof + ridge cap
      const soffit = new THREE.Mesh(new THREE.BoxGeometry(p.w + 1.25, 0.22, p.d + 1.25), trimTimberMat);
      soffit.position.y = p.h + 0.1;
      bGrp.add(soffit);
      const roofMat = p.variant === 0 ? roofTerracottaMat : p.variant === 1 ? roofSlateMat : roofGreenMat;
      const roof = new THREE.Mesh(unitHipRoofGeo, roofMat);
      roof.scale.set(p.w + 1.65, 2.75, p.d + 1.65);
      roof.position.y = p.h + 0.21 + 1.375;
      roof.castShadow = nearPark;
      roof.receiveShadow = nearPark;
      bGrp.add(roof);

      // Level front porch canopy with twin columns
      const porch = new THREE.Mesh(new THREE.BoxGeometry(p.w * 0.52, 0.22, 1.65), roofMat);
      porch.position.set(-p.w * 0.14, 2.78, -p.d * 0.5 - 0.78);
      bGrp.add(porch);
      for (const px of [-p.w * 0.36, p.w * 0.08]) {
        const pCol = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.7, 0.18), stuccoCreamMat);
        pCol.position.set(px, 1.35, -p.d * 0.5 - 1.42);
        bGrp.add(pCol);
      }
    } else {
      // Distant South-Metro / Alabang Horizon High-Rise Silhouette with beveled cornice crown
      const shaft = new THREE.Mesh(
        new THREE.BoxGeometry(p.w, p.h, p.d),
        horizonMats[p.variant % horizonMats.length]
      );
      shaft.position.y = p.h * 0.5;
      bGrp.add(shaft);

      const collar = new THREE.Mesh(new THREE.BoxGeometry(p.w + 1.3, 0.9, p.d + 1.3), stuccoStoneMat);
      collar.position.y = p.h + 0.3;
      bGrp.add(collar);

      const setback = new THREE.Mesh(
        new THREE.BoxGeometry(p.w * 0.68, 5.6, p.d * 0.68),
        horizonMats[(p.variant + 1) % horizonMats.length]
      );
      setback.position.y = p.h + 2.8;
      bGrp.add(setback);

      const spireCap = new THREE.Mesh(unitHipRoofGeo, roofSlateMat);
      spireCap.scale.set(p.w * 0.68, 3.2, p.d * 0.68);
      spireCap.position.y = p.h + 7.2;
      bGrp.add(spireCap);

      if (p.h >= 44) {
        const beacon = glow(bGrp, 0, p.h + 8.95, 0, 3.2, gFire, true);
        aviationBeacons.push({ sp: beacon, ph: i * 1.37 });
      }
    }

    root.add(bGrp);
  }

  /* ==========================================================================
   *  5. LUSH GREENBELT, ROADSIDE TREES & TROPICAL PALM AVENUES (260+ TREES)
   * ========================================================================== */

  const broadleafList: { x: number; y: number; z: number; s: number }[] = [];
  const palmList: { x: number; y: number; z: number; s: number; yaw: number }[] = [];

  const pushBroadleaf = (x: number, z: number, s: number) => {
    if (!isUrbanFootprintClear(x, z, 1.4)) return;
    broadleafList.push({ x, y: groundY(x, z), z, s });
  };

  // 5A. Structured tree-lined shoulders along both sides of SLEX Expressway
  for (let x = -224; x <= 224; x += 11.5) {
    if (Math.abs(x) < 12) continue; // Keep Parkway entrance clear
    const jitter = Math.sin(x * 0.37) * 1.4;
    pushBroadleaf(x, SLEX_Z - 16.5 + jitter, 1.15 + (Math.abs(Math.sin(x)) * 0.38));
    pushBroadleaf(x + 4.5, SLEX_Z + 16.5 - jitter, 1.1 + (Math.abs(Math.cos(x)) * 0.4));
  }

  // 5B. Tree-lined East & North Suburban Boulevards + West Viaduct green verge
  for (let z = -82; z <= 80; z += 13) {
    pushBroadleaf(EAST_BLVD_X - 11.5, z, 1.1 + Math.abs(Math.sin(z * 0.2)) * 0.35);
    pushBroadleaf(EAST_BLVD_X + 11.5, z + 5, 1.05 + Math.abs(Math.cos(z * 0.2)) * 0.35);
    pushBroadleaf(OVERPASS_X + 13.0, z, 1.18 + Math.abs(Math.sin(z * 0.3)) * 0.32);
    pushBroadleaf(OVERPASS_X - 13.0, z + 4, 1.12 + Math.abs(Math.cos(z * 0.3)) * 0.35);
  }
  for (let x = -78; x <= 192; x += 13) {
    pushBroadleaf(x, NORTH_BLVD_Z - 11.2, 1.18 + Math.abs(Math.sin(x * 0.25)) * 0.38);
    pushBroadleaf(x + 5, NORTH_BLVD_Z + 11.2, 1.12 + Math.abs(Math.cos(x * 0.25)) * 0.34);
  }

  // 5C. Dense Lush Greenbelt Pocket Groves woven between suburban blocks & around park perimeter
  for (let i = 0; i < 260 && broadleafList.length < 230; i++) {
    const a = (i * 2.399963) % (Math.PI * 2);
    const r = 74 + ((i * 37) % 118);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.hypot(x / 66, (z - 2) / 58) < 1.05) continue;
    pushBroadleaf(x, z, 1.05 + (i % 6) * 0.16);
  }

  // 5D. Tall Tropical Roadside Palms lining the outer curbs of Parkway Access Avenue (keeping driveways, crosswalks & Vehicle Gate clear)
  for (const pz of [71.2, 84.4]) {
    palmList.push({ x: -9.4, y: groundY(-9.4, pz), z: pz, s: 1.08, yaw: pz * 0.7 });
    palmList.push({ x: 9.4, y: groundY(9.4, pz), z: pz, s: 1.08, yaw: -pz * 0.7 });
  }
  // Accent tropical palms along SLEX frontage, mall entries & East/West boulevards
  for (let i = 0; i < 64; i++) {
    const a = (i * 2.399963 + 0.5) % (Math.PI * 2);
    const r = 70 + ((i * 29) % 92);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.hypot(x / 64, (z - 2) / 56) < 1.02) continue;
    if (!isUrbanFootprintClear(x, z, 1.8)) continue;
    palmList.push({ x, y: groundY(x, z), z, s: 1.0 + (i % 5) * 0.14, yaw: i * 1.3 });
  }

  // Helper: compute directional warm sodium streetlamp spill onto any roadside tree/palm canopy
  const computeLampSpillForTree = (tx: number, ty: number, tz: number, maxRange = 30): [number, number, number, number] => {
    let accX = 0;
    let accY = 0;
    let accZ = 0;
    let totalW = 0;
    for (let j = 0; j < lampHeads.length; j++) {
      const hd = lampHeads[j];
      const dx = hd.x - tx;
      const dy = hd.y - ty;
      const dz = hd.z - tz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < maxRange * maxRange && dSq > 0.25) {
        const d = Math.sqrt(dSq);
        const w = Math.pow(1 - d / maxRange, 1.55);
        accX += (dx / d) * w;
        accY += (dy / d) * w;
        accZ += (dz / d) * w;
        totalW += w;
      }
    }
    if (totalW < 0.001) return [0, 1, 0, 0];
    const mag = Math.hypot(accX, accY, accZ) || 1;
    return [accX / mag, accY / mag, accZ / mag, Math.min(1.0, totalW * 0.92)];
  };

  // Instanced Wind-Swayed Realistic Broadleaf Greenbelt & Roadside Trees (with directional warm streetlamp spill!)
  const subBarkTex = getTreeBarkTextures(maxAniso);
  const subFoliageTex = getTreeFoliageTextures(maxAniso);

  const roadTrunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: subBarkTex.broadleafMap,
    bumpMap: subBarkTex.broadleafBump,
    bumpScale: 0.14,
    roughness: 0.92,
  });
  applyTreeWindShader(roadTrunkMat, windUniforms, {
    baseY: 0,
    heightSpan: 6.0,
    swayAmp: 0.34,
    flutterAmp: 0.015,
    tag: 'suburban-tree-trunk',
  });
  applyStreetlampTreeBounceShader(roadTrunkMat, 'suburban-tree-trunk', 0.85);

  const roadCanopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: subFoliageTex.leafVolumeMap,
    bumpMap: subFoliageTex.leafVolumeBump,
    bumpScale: 0.16,
    vertexColors: true,
    roughness: 0.78,
  });
  applyTreeWindShader(roadCanopyMat, windUniforms, {
    baseY: 0,
    heightSpan: 6.0,
    swayAmp: 0.38,
    flutterAmp: 0.095,
    tag: 'suburban-tree-canopy',
  });
  applyStreetlampTreeBounceShader(roadCanopyMat, 'suburban-tree-canopy', 1.25);

  const roadSprigMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: subFoliageTex.leafSprigMap,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.76,
  });
  applyTreeWindShader(roadSprigMat, windUniforms, {
    baseY: 0,
    heightSpan: 6.8,
    swayAmp: 0.41,
    flutterAmp: 0.14,
    tag: 'suburban-tree-sprig',
  });
  applyStreetlampTreeBounceShader(roadSprigMat, 'suburban-tree-sprig', 1.35);

  const subAcaciaList = broadleafList.filter((_, i) => i % 5 !== 0 && i % 5 !== 3);
  const subMahoganyList = broadleafList.filter((_, i) => i % 5 === 0 || i % 5 === 3);
  const colScratch = new THREE.Color();

  const mountSuburbanSpecies = (
    list: { x: number; y: number; z: number; s: number }[],
    geoSet: ReturnType<typeof createAcaciaTreeGeometries>,
    seedOffset: number,
    hueShift: number
  ) => {
    if (list.length === 0) return;
    const count = list.length;
    const lampAttrData = new Float32Array(count * 4);
    const trInst = new THREE.InstancedMesh(geoSet.trunkGeo, roadTrunkMat, count);
    const caInst = new THREE.InstancedMesh(geoSet.canopyGeo, roadCanopyMat, count);
    const spInst = new THREE.InstancedMesh(geoSet.sprigGeo, roadSprigMat, count);

    list.forEach((tr, i) => {
      const idx = i + seedOffset;
      const leanX = (((idx * 29) % 11) - 5) * 0.01;
      const leanZ = (((idx * 43) % 11) - 5) * 0.01;
      const wScale = tr.s * (0.86 + ((idx * 19) % 5) * 0.05);
      const hScale = tr.s * (1.02 + ((idx * 31) % 5) * 0.055);

      dummy.position.set(tr.x, tr.y, tr.z);
      dummy.rotation.set(leanX, idx * 0.83, leanZ);
      dummy.scale.set(wScale, hScale, wScale);
      dummy.updateMatrix();
      trInst.setMatrixAt(i, dummy.matrix);
      caInst.setMatrixAt(i, dummy.matrix);
      spInst.setMatrixAt(i, dummy.matrix);

      const [lx, ly, lz, lw] = computeLampSpillForTree(tr.x, tr.y + 4.4 * tr.s, tr.z, 32);
      lampAttrData[i * 4 + 0] = lx;
      lampAttrData[i * 4 + 1] = ly;
      lampAttrData[i * 4 + 2] = lz;
      lampAttrData[i * 4 + 3] = lw;

      // Slight warm olive-amber tint boost on road-edge foliage illuminated by sodium lamps
      const v = 0.8 + (idx % 6) * 0.075;
      colScratch.setRGB(
        (0.16 + hueShift + lw * 0.09) * v,
        (0.43 + hueShift * 0.4 + lw * 0.065) * v,
        (0.2 - hueShift * 0.2 - lw * 0.025) * v
      );
      caInst.setColorAt(i, colScratch);
      spInst.setColorAt(i, colScratch);
    });

    const lampAttr = new THREE.InstancedBufferAttribute(lampAttrData, 4);
    geoSet.trunkGeo.setAttribute('aLampWarmth', lampAttr);
    geoSet.canopyGeo.setAttribute('aLampWarmth', lampAttr);
    geoSet.sprigGeo.setAttribute('aLampWarmth', lampAttr);

    trInst.instanceMatrix.needsUpdate = true;
    trInst.computeBoundingSphere();
    caInst.instanceMatrix.needsUpdate = true;
    if (caInst.instanceColor) caInst.instanceColor.needsUpdate = true;
    caInst.computeBoundingSphere();
    spInst.instanceMatrix.needsUpdate = true;
    if (spInst.instanceColor) spInst.instanceColor.needsUpdate = true;
    spInst.computeBoundingSphere();
    root.add(trInst, caInst, spInst);
  };

  mountSuburbanSpecies(subAcaciaList, createAcaciaTreeGeometries(), 0, 0.015);
  mountSuburbanSpecies(subMahoganyList, createMahoganyTreeGeometries(), 2000, -0.01);

  // Instanced Wind-Swayed Realistic Tropical Coconut Palms (with ringed curved bark, coconuts & feathered fronds!)
  const { trunkGeo: palmTrunkGeo, crownGeo: palmCrownGeo } = createRealisticPalmGeometries(6.8, 0.48);

  const palmTrunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: subBarkTex.palmMap,
    bumpMap: subBarkTex.palmBump,
    bumpScale: 0.16,
    roughness: 0.9,
  });
  applyTreeWindShader(palmTrunkMat, windUniforms, {
    baseY: 0,
    heightSpan: 6.8,
    swayAmp: 0.34,
    flutterAmp: 0.018,
    tag: 'suburban-palm-trunk',
  });
  applyStreetlampTreeBounceShader(palmTrunkMat, 'suburban-palm-trunk', 0.9);

  const palmFrondMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: subFoliageTex.palmFrondMap,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.72,
  });
  applyTreeWindShader(palmFrondMat, windUniforms, {
    baseY: 0,
    heightSpan: 6.8,
    swayAmp: 0.36,
    flutterAmp: 0.15,
    tag: 'suburban-palm-crown',
  });
  applyStreetlampTreeBounceShader(palmFrondMat, 'suburban-palm-crown', 1.35);

  const pCount = Math.max(1, palmList.length);
  const pLampAttrData = new Float32Array(pCount * 4);
  const pTrunkInst = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, pCount);
  const pCrownInst = new THREE.InstancedMesh(palmCrownGeo, palmFrondMat, pCount);
  palmList.forEach((pm, i) => {
    dummy.position.set(pm.x, pm.y, pm.z);
    dummy.rotation.set(0, pm.yaw, 0);
    dummy.scale.setScalar(pm.s);
    dummy.updateMatrix();
    pTrunkInst.setMatrixAt(i, dummy.matrix);
    pCrownInst.setMatrixAt(i, dummy.matrix);

    const [lx, ly, lz, lw] = computeLampSpillForTree(pm.x, pm.y + 6.5 * pm.s, pm.z, 30);
    pLampAttrData[i * 4 + 0] = lx;
    pLampAttrData[i * 4 + 1] = ly;
    pLampAttrData[i * 4 + 2] = lz;
    pLampAttrData[i * 4 + 3] = lw;

    const v = 0.84 + (i % 4) * 0.08;
    colScratch.setRGB(
      (0.2 + lw * 0.1) * v,
      (0.52 + lw * 0.07) * v,
      (0.22 - lw * 0.025) * v
    );
    pCrownInst.setColorAt(i, colScratch);
  });
  const pLampAttr = new THREE.InstancedBufferAttribute(pLampAttrData, 4);
  palmTrunkGeo.setAttribute('aLampWarmth', pLampAttr);
  palmCrownGeo.setAttribute('aLampWarmth', pLampAttr);
  pTrunkInst.instanceMatrix.needsUpdate = true;
  pTrunkInst.computeBoundingSphere();
  pCrownInst.instanceMatrix.needsUpdate = true;
  if (pCrownInst.instanceColor) pCrownInst.instanceColor.needsUpdate = true;
  pCrownInst.computeBoundingSphere();
  root.add(pTrunkInst, pCrownInst);

  /* ==========================================================================
   *  6. LIVE MULTI-DESIGN STREET & EXPRESSWAY TRAFFIC
   *     (Cars: Sedan, Hatchback, Sports, SUV, Pickup, Van |
   *      Motorcycles w/ Riders: Scooter, Sportbike, Cruiser |
   *      Transit & Freight: Jeepney, Tour Bus, Delivery Truck)
   * ========================================================================== */

  const lanes: TrafficLane[] = [
    // SLEX 3 Eastbound lanes (fast inner -> steady middle -> outer)
    { axis: 'x', fixedCoord: SLEX_Z + 2.6, minPos: -242, maxPos: 242, dir: 1, baseSpeed: 28, isOverpass: false },
    { axis: 'x', fixedCoord: SLEX_Z + 5.7, minPos: -242, maxPos: 242, dir: 1, baseSpeed: 22.5, isOverpass: false },
    { axis: 'x', fixedCoord: SLEX_Z + 8.8, minPos: -242, maxPos: 242, dir: 1, baseSpeed: 17.5, isOverpass: false },
    // SLEX 3 Westbound lanes
    { axis: 'x', fixedCoord: SLEX_Z - 2.6, minPos: -242, maxPos: 242, dir: -1, baseSpeed: 27, isOverpass: false },
    { axis: 'x', fixedCoord: SLEX_Z - 5.7, minPos: -242, maxPos: 242, dir: -1, baseSpeed: 21.5, isOverpass: false },
    { axis: 'x', fixedCoord: SLEX_Z - 8.8, minPos: -242, maxPos: 242, dir: -1, baseSpeed: 17, isOverpass: false },
    // West Elevated Viaduct Overpass (2 Northbound, 2 Southbound)
    { axis: 'z', fixedCoord: OVERPASS_X + 2.1, minPos: -182, maxPos: 220, dir: -1, baseSpeed: 19, isOverpass: true },
    { axis: 'z', fixedCoord: OVERPASS_X + 4.9, minPos: -182, maxPos: 220, dir: -1, baseSpeed: 15.2, isOverpass: true },
    { axis: 'z', fixedCoord: OVERPASS_X - 2.1, minPos: -182, maxPos: 220, dir: 1, baseSpeed: 18.5, isOverpass: true },
    { axis: 'z', fixedCoord: OVERPASS_X - 4.9, minPos: -182, maxPos: 220, dir: 1, baseSpeed: 14.8, isOverpass: true },
    // North Suburban Boulevard (2 local city lanes)
    { axis: 'x', fixedCoord: NORTH_BLVD_Z - 2.6, minPos: -80, maxPos: 210, dir: -1, baseSpeed: 13.8, isOverpass: false },
    { axis: 'x', fixedCoord: NORTH_BLVD_Z + 2.6, minPos: -80, maxPos: 210, dir: 1, baseSpeed: 13.2, isOverpass: false },
    // East Suburban Boulevard (North & South local city segments)
    { axis: 'z', fixedCoord: EAST_BLVD_X - 2.5, minPos: -82, maxPos: 82, dir: 1, baseSpeed: 12.6, isOverpass: false },
    { axis: 'z', fixedCoord: EAST_BLVD_X + 2.5, minPos: -82, maxPos: 82, dir: -1, baseSpeed: 13.0, isOverpass: false },
    { axis: 'z', fixedCoord: EAST_BLVD_X - 2.5, minPos: 114, maxPos: 212, dir: 1, baseSpeed: 12.2, isOverpass: false },
    { axis: 'z', fixedCoord: EAST_BLVD_X + 2.5, minPos: 114, maxPos: 212, dir: -1, baseSpeed: 12.6, isOverpass: false },
  ];

  const carColors = [
    0xf2f4f7, // Pearl White
    0xa9b3c0, // Metallic Silver
    0x27364c, // Midnight Navy
    0xa9232c, // Crimson Red
    0x333942, // Graphite Gray
    0xcfb373, // Champagne Gold
    0x205d88, // Ocean Blue
    0x285a43, // Forest Metallic
    0x5d2534, // Royal Maroon
    0xdce3ec, // Ice Silver
  ];
  const sportsColors = [0xd6242b, 0xf2b718, 0x1678c2, 0xe85d1a, 0xf4f6f9, 0x229972];
  const motoColors = [0xd92626, 0x1e60b5, 0xf2b705, 0x222730, 0x26a67e, 0xe8ecf2, 0xe85a1c];
  const jeepColors = [0xff4b3e, 0x1ea8d8, 0xf7b924, 0x2ec474, 0xd83b92];
  const busColors = [0x1c5aa6, 0x9c1e28, 0x1e6f48, 0xe8b52c];
  const truckCabColors = [0xe8edf2, 0x28568a, 0xb8302c, 0x2d6b4c];

  // Curated lane vehicle mixes: expressway fast lanes get sports cars & big-bike cruisers/sportbikes,
  // outer lanes get jeepneys, buses & trucks, and suburban boulevards bustle with scooters, motorcycles & city cars!
  const slexFastMix: VehicleDesignKind[] = [
    'sedan', 'sports', 'suv', 'sportbike', 'sedan', 'hatchback', 'cruiser', 'suv', 'pickup', 'sports',
  ];
  const slexMidMix: VehicleDesignKind[] = [
    'suv', 'sedan', 'van', 'hatchback', 'pickup', 'sportbike', 'sedan', 'suv', 'cruiser', 'van',
  ];
  const slexOuterMix: VehicleDesignKind[] = [
    'bus', 'pickup', 'jeepney', 'truck', 'van', 'cruiser', 'suv', 'sedan', 'jeepney',
  ];
  const overpassInnerMix: VehicleDesignKind[] = [
    'sedan', 'sportbike', 'hatchback', 'suv', 'sports', 'van', 'cruiser', 'pickup',
  ];
  const overpassOuterMix: VehicleDesignKind[] = [
    'scooter', 'jeepney', 'pickup', 'bus', 'scooter', 'truck', 'van',
  ];
  const boulevardMix: VehicleDesignKind[] = [
    'scooter', 'hatchback', 'sedan', 'sportbike', 'jeepney', 'suv', 'scooter', 'pickup', 'cruiser', 'van', 'truck', 'sports',
  ];

  const vehicles: VehicleAgent[] = [];
  const perLaneCounts = [10, 10, 9, 10, 10, 9, 8, 7, 8, 7, 7, 7, 6, 6, 4, 4];

  lanes.forEach((lane, laneIdx) => {
    const count = perLaneCounts[laneIdx] ?? 5;
    const span = lane.maxPos - lane.minPos;

    let mix: VehicleDesignKind[];
    if (laneIdx === 0 || laneIdx === 3) mix = slexFastMix;
    else if (laneIdx === 1 || laneIdx === 4) mix = slexMidMix;
    else if (laneIdx === 2 || laneIdx === 5) mix = slexOuterMix;
    else if (laneIdx === 6 || laneIdx === 8) mix = overpassInnerMix;
    else if (laneIdx === 7 || laneIdx === 9) mix = overpassOuterMix;
    else mix = boulevardMix;

    for (let k = 0; k < count; k++) {
      // Even slot spacing with small deterministic jitter; uniform lane speed prevents any rear-end clipping
      const slot = (k + 0.22 + ((laneIdx * 3 + k * 7) % 5) * 0.09) / count;
      const pos = lane.minPos + slot * span;
      const kind = mix[(k + laneIdx * 3) % mix.length];
      const dims = VEHICLE_DIMENSIONS[kind];

      let colorHex = carColors[(laneIdx * 5 + k * 3) % carColors.length];
      if (kind === 'sports') colorHex = sportsColors[(laneIdx + k) % sportsColors.length];
      else if (dims.isMoto) colorHex = motoColors[(laneIdx * 2 + k * 3) % motoColors.length];
      else if (kind === 'jeepney') colorHex = jeepColors[(laneIdx + k) % jeepColors.length];
      else if (kind === 'bus') colorHex = busColors[(laneIdx + k) % busColors.length];
      else if (kind === 'truck') colorHex = truckCabColors[(laneIdx + k) % truckCabColors.length];

      // Motorcycles ride in a natural staggered left/right lane tire track
      const lateralOffset = dims.isMoto ? ((k + laneIdx) % 2 === 0 ? 0.38 : -0.38) : 0;

      vehicles.push({
        laneIdx,
        pos,
        speed: lane.baseSpeed,
        kind,
        lateralOffset,
        phase: laneIdx * 1.7 + k * 2.3,
        colorHex,
      });
    }
  });

  const vCount = vehicles.length;
  const trafficGroup = new THREE.Group();
  trafficGroup.name = 'LagunaHighwayTraffic';

  // Shared PBR automotive material set (clearcoat car paint, tinted glass, matte rubber, alloy chrome, live lamps)
  const vMats = createVehicleMaterials({ lightsOn: true });

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffe9aa,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beamGeo = new THREE.PlaneGeometry(1.0, 1.0);
  beamGeo.rotateX(-Math.PI / 2);
  beamGeo.translate(0, 0.05, 0.5);
  const beamInst = new THREE.InstancedMesh(beamGeo, beamMat, vCount);
  beamInst.frustumCulled = false;
  beamInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  trafficGroup.add(beamInst);

  // Collapse all 12 vehicle designs (72 InstancedMeshes) into 5 THREE.BatchedMeshes
  // (body w/ clearcoat paint color, glass, trim, chrome, combined lights) — 93% fewer draw calls, ZERO detail loss!
  const protoByKind = new Map<VehicleDesignKind, ReturnType<typeof getVehiclePrototype>>();
  const lightsGeoByKind = new Map<VehicleDesignKind, THREE.BufferGeometry>();
  let bodyVerts = 0;
  let glassVerts = 0;
  let trimVerts = 0;
  let chromeVerts = 0;
  let lightsVerts = 0;

  for (const kind of ALL_VEHICLE_KINDS) {
    const proto = getVehiclePrototype(kind, { includeRider: true });
    const lGeo = buildCombinedLightsGeometry(proto, true);
    protoByKind.set(kind, proto);
    lightsGeoByKind.set(kind, lGeo);
    bodyVerts += proto.bodyGeo.getAttribute('position').count;
    glassVerts += proto.glassGeo.getAttribute('position').count;
    trimVerts += proto.trimGeo.getAttribute('position').count;
    chromeVerts += proto.chromeGeo.getAttribute('position').count;
    lightsVerts += lGeo.getAttribute('position').count;
  }

  const bodyBatch = new THREE.BatchedMesh(vCount, bodyVerts, 0, vMats.bodyMat);
  const glassBatch = new THREE.BatchedMesh(vCount, glassVerts, 0, vMats.glassMat);
  const trimBatch = new THREE.BatchedMesh(vCount, trimVerts, 0, vMats.trimMat);
  const chromeBatch = new THREE.BatchedMesh(vCount, chromeVerts, 0, vMats.chromeMat);
  const lightsBatch = new THREE.BatchedMesh(vCount, lightsVerts, 0, vMats.lightsMat);

  const geoIds = new Map<
    VehicleDesignKind,
    { body: number; glass: number; trim: number; chrome: number; lights: number }
  >();
  for (const kind of ALL_VEHICLE_KINDS) {
    const proto = protoByKind.get(kind)!;
    const lGeo = lightsGeoByKind.get(kind)!;
    geoIds.set(kind, {
      body: bodyBatch.addGeometry(proto.bodyGeo),
      glass: glassBatch.addGeometry(proto.glassGeo),
      trim: trimBatch.addGeometry(proto.trimGeo),
      chrome: chromeBatch.addGeometry(proto.chromeGeo),
      lights: lightsBatch.addGeometry(lGeo),
    });
    lGeo.dispose();
  }

  const instIds: number[] = new Array(vCount);
  for (let i = 0; i < vCount; i++) {
    const v = vehicles[i];
    const gids = geoIds.get(v.kind)!;
    const bId = bodyBatch.addInstance(gids.body);
    glassBatch.addInstance(gids.glass);
    trimBatch.addInstance(gids.trim);
    chromeBatch.addInstance(gids.chrome);
    lightsBatch.addInstance(gids.lights);
    colScratch.setHex(v.colorHex);
    bodyBatch.setColorAt(bId, colScratch);
    instIds[i] = bId;
  }

  [bodyBatch, glassBatch, trimBatch, chromeBatch, lightsBatch].forEach((bm) => {
    bm.frustumCulled = false;
    bm.perObjectFrustumCulled = false;
    bm.sortObjects = false;
    trafficGroup.add(bm);
  });

  root.add(trafficGroup);

  // Zero-GC reusable scratch helper for per-frame traffic transforms
  const scratch = new THREE.Object3D();

  const updateTrafficMatrices = (t: number, dt: number) => {
    for (let i = 0; i < vCount; i++) {
      const v = vehicles[i];
      const lane = lanes[v.laneIdx];
      const span = lane.maxPos - lane.minPos;

      v.pos += lane.dir * v.speed * dt;
      if (lane.dir === 1 && v.pos > lane.maxPos) v.pos -= span;
      else if (lane.dir === -1 && v.pos < lane.minPos) v.pos += span;

      const dims = VEHICLE_DIMENSIONS[v.kind];
      let wx: number;
      let wz: number;
      let wy = 0.25;
      let yaw: number;
      let pitch = 0;

      if (lane.axis === 'x') {
        wx = v.pos;
        wz = lane.fixedCoord + v.lateralOffset;
        yaw = lane.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        wx = lane.fixedCoord + v.lateralOffset;
        wz = v.pos;
        yaw = lane.dir === 1 ? 0 : Math.PI;
        if (lane.isOverpass) {
          wy = overpassElevationAt(wz);
          const slope = overpassSlopeAt(wz) * lane.dir;
          pitch = -Math.atan(slope);
        }
      }

      // Subtle realistic lean sway for moving motorcycles
      const roll = dims.isMoto ? Math.sin(t * 1.55 + v.phase) * 0.045 : 0;

      scratch.position.set(wx, wy, wz);
      scratch.rotation.set(pitch, yaw, roll, 'YXZ');
      scratch.scale.set(1, 1, 1);
      scratch.updateMatrix();

      const id = instIds[i];
      bodyBatch.setMatrixAt(id, scratch.matrix);
      glassBatch.setMatrixAt(id, scratch.matrix);
      trimBatch.setMatrixAt(id, scratch.matrix);
      chromeBatch.setMatrixAt(id, scratch.matrix);
      lightsBatch.setMatrixAt(id, scratch.matrix);

      // Soft warm ground headlight pool projected ahead of front bumper
      const fwdX = Math.sin(yaw);
      const fwdZ = Math.cos(yaw);
      scratch.position.set(wx + fwdX * dims.frontZ, wy + 0.04, wz + fwdZ * dims.frontZ);
      scratch.rotation.set(pitch, yaw, 0, 'YXZ');
      scratch.scale.set(dims.beamWidth, 1.0, dims.beamLen);
      scratch.updateMatrix();
      beamInst.setMatrixAt(i, scratch.matrix);
    }

    beamInst.instanceMatrix.needsUpdate = true;
  };

  // Seed initial positions immediately
  updateTrafficMatrices(0, 0);

  return {
    markDynamic: () => {
      markDynamicSubtree(trafficGroup);
      markDynamicSubtree(lightConeInst);
      markDynamicSubtree(roadPoolInst);
      aviationBeacons.forEach((b) => markDynamicSubtree(b.sp));
    },
    update: (t: number, dt: number, eco: boolean) => {
      updateTrafficMatrices(t, dt);
      beamInst.visible = !eco;
      lightConeInst.visible = !eco;

      // Subtle atmospheric sodium-vapor warmth breathing across highway pools & hero lights
      const sodiumBreath = 0.96 + 0.04 * Math.sin(t * 1.65);
      roadPoolMat.opacity = 0.42 * sodiumBreath;
      lightConeMat.opacity = 0.15 * sodiumBreath;
      for (let i = 0; i < highwayLights.length; i++) {
        highwayLights[i].intensity = highwayPointSpecs[i][3] * (0.97 + 0.03 * Math.sin(t * 1.9 + i * 1.1));
      }

      // Gentle aviation warning beacon blink on taller condos & horizon towers
      for (let i = 0; i < aviationBeacons.length; i++) {
        const b = aviationBeacons[i];
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + b.ph);
        const s = 1.6 + pulse * 2.2;
        b.sp.scale.set(s, s, 1);
      }
    },
  };
}
