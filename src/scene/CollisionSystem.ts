import * as THREE from 'three';
import { DIWATA_CLIFF_COLLIDERS } from './DiwataRapidsBuilder';
import {
  getSunriseHubBalustradeSegments,
  getSunriseHubColumnPositions,
  SUNRISE_HUB_SPEC,
} from './SunriseHubBuilder';
import { FEAST_HALL_SPEC } from './FeastHallBuilder';
import { SARIMANOK_MASCOT_SPEC } from './SarimanokMascotBuilder';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  pedestrianSolid: boolean;
}

export interface OrientedBoxCollider {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  cosY: number;
  sinY: number;
  minY: number;
  maxY: number;
  pedestrianSolid: boolean;
}

export interface CylinderCollider {
  x: number;
  z: number;
  radius: number;
  minY: number;
  maxY: number;
  pedestrianSolid: boolean;
}

export interface SphereCollider {
  x: number;
  y: number;
  z: number;
  radius: number;
  active: boolean;
}

export interface DynamicCylinderCollider {
  x: number;
  y: number; // vertical center
  z: number;
  radius: number;
  halfHeight: number;
  active: boolean;
}

export interface DynamicOrientedBoxCollider {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  cosY: number;
  sinY: number;
  minY: number;
  maxY: number;
  active: boolean;
  pedestrianSolid: boolean;
  playerOnly: boolean;
}

export interface ParkBenchDef {
  x: number;
  z: number;
  yaw: number; // Direction bench faces (+Z in local bench space)
  seats: number;
}

export interface DiningStoolPos {
  x: number;
  z: number;
  tableX: number;
  tableZ: number;
}

/** Shared source of truth for the 8 Spaced Dap-ay Courtyard Dining Tables inside the U-Shape Food Court. */
export const DAP_AY_TABLES: [number, number][] = [
  [-3.45, -0.95],
  [3.45, -0.95],
  [-3.45, 2.05],
  [3.45, 2.05],
  [-3.45, 5.05],
  [3.45, 5.05],
  [-3.45, 8.05],
  [3.45, 8.05],
];

/** Shared source of truth for the 8 Grounded Park Benches (exact mesh + collider sync). */
export const PARK_BENCHES: ParkBenchDef[] = [
  // Main Entrance Avenue flanking benches (facing inward)
  { x: -3.05, z: 25.5, yaw: Math.PI / 2, seats: 2 },
  { x: 3.05, z: 25.5, yaw: -Math.PI / 2, seats: 2 },
  { x: -3.05, z: 34.8, yaw: Math.PI / 2, seats: 2 },
  { x: 3.05, z: 34.8, yaw: -Math.PI / 2, seats: 2 },
  // Central Plaza rim benches (facing inward toward plaza, cleanly outside outer promenade ring)
  { x: -12.6, z: 5.2, yaw: Math.atan2(12.6, -3.2), seats: 2 },
  { x: 13.2, z: -1.4, yaw: Math.atan2(-13.2, 1.4), seats: 2 },
  { x: -11.4, z: -7.6, yaw: Math.atan2(11.4, 7.6), seats: 1 },
  // Sunrise Hub promenade bench
  { x: -3.1, z: -17.4, yaw: Math.PI / 2, seats: 1 },
];

/** Computes exact world positions for all 16 Dap-ay dining chairs (4 per table, synced 1:1 with meshes & eating diners). */
export function getDapAyStools(): DiningStoolPos[] {
  const out: DiningStoolPos[] = [];
  DAP_AY_TABLES.forEach(([tx, tz]) => {
    // Diagonal 45/135/225/315 placement keeps the wide 4.5m central promenade & stall lanes unobstructed
    const baseAngle = Math.PI / 4;
    for (let s = 0; s < 4; s++) {
      const a = baseAngle + s * (Math.PI / 2);
      out.push({
        x: tx + Math.cos(a) * 1.18,
        z: tz + Math.sin(a) * 1.18,
        tableX: tx,
        tableZ: tz,
      });
    }
  });
  return out;
}

/**
 * ParkCollisionWorld
 * Zero-GC analytical solid-body collision world enforcing non-interpenetration
 * across buildings, terrain/lake floor, canyon cliffs, street furniture (benches,
 * chairs/stools, tables, stanchions, fences), moving ride vehicles, walking guests,
 * wildlife, the Walk Mode player, and the Explore camera.
 */
export class ParkCollisionWorld {
  private staticBoxes: BoxCollider[] = [];
  private staticOrientedBoxes: OrientedBoxCollider[] = [];
  private staticCylinders: CylinderCollider[] = [];
  private staticSpheres: SphereCollider[] = [];

  private dynSpheres: SphereCollider[] = [];
  private dynCylinders: DynamicCylinderCollider[] = [];
  private dynOrientedBoxes: DynamicOrientedBoxCollider[] = [];

  constructor() {
    this.registerParkStaticColliders();
  }

  public addBox(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    pedestrianSolid = true
  ) {
    this.staticBoxes.push({
      minX: cx - sx * 0.5,
      maxX: cx + sx * 0.5,
      minY: cy - sy * 0.5,
      maxY: cy + sy * 0.5,
      minZ: cz - sz * 0.5,
      maxZ: cz + sz * 0.5,
      pedestrianSolid,
    });
  }

  /**
   * Registers a Y-axis rotated solid rectangular box (OBB) matching Three.js `rotation.y = yaw`
   * convention (local X = (cosY, -sinY), local Z = (sinY, cosY)).
   */
  public addOrientedBox(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    yaw: number,
    pedestrianSolid = true
  ) {
    this.staticOrientedBoxes.push({
      cx,
      cz,
      halfW: sx * 0.5,
      halfD: sz * 0.5,
      cosY: Math.cos(yaw),
      sinY: Math.sin(yaw),
      minY: cy - sy * 0.5,
      maxY: cy + sy * 0.5,
      pedestrianSolid,
    });
  }

  public addCylinder(
    x: number,
    z: number,
    radius: number,
    minY: number,
    maxY: number,
    pedestrianSolid = true
  ) {
    this.staticCylinders.push({ x, z, radius, minY, maxY, pedestrianSolid });
  }

  public addSphere(x: number, y: number, z: number, radius: number) {
    this.staticSpheres.push({ x, y, z, radius, active: true });
  }

  public allocDynamicSphere(radius: number): number {
    const idx = this.dynSpheres.length;
    this.dynSpheres.push({ x: 0, y: -100, z: 0, radius, active: true });
    return idx;
  }

  public updateDynamicSphere(idx: number, x: number, y: number, z: number) {
    const s = this.dynSpheres[idx];
    if (!s) return;
    s.x = x;
    s.y = y;
    s.z = z;
  }

  public allocDynamicCylinder(radius: number, halfHeight: number): number {
    const idx = this.dynCylinders.length;
    this.dynCylinders.push({ x: 0, y: -100, z: 0, radius, halfHeight, active: true });
    return idx;
  }

  public updateDynamicCylinder(idx: number, x: number, y: number, z: number) {
    const c = this.dynCylinders[idx];
    if (!c) return;
    c.x = x;
    c.y = y;
    c.z = z;
  }

  public allocDynamicOrientedBox(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    yaw: number,
    pedestrianSolid = true,
    playerOnly = false
  ): number {
    const idx = this.dynOrientedBoxes.length;
    this.dynOrientedBoxes.push({
      cx,
      cz,
      halfW: sx * 0.5,
      halfD: sz * 0.5,
      cosY: Math.cos(yaw),
      sinY: Math.sin(yaw),
      minY: cy - sy * 0.5,
      maxY: cy + sy * 0.5,
      active: true,
      pedestrianSolid,
      playerOnly,
    });
    return idx;
  }

  public updateDynamicOrientedBox(
    idx: number,
    cx: number,
    cz: number,
    yaw: number,
    active = true
  ) {
    const ob = this.dynOrientedBoxes[idx];
    if (!ob) return;
    ob.cx = cx;
    ob.cz = cz;
    ob.cosY = Math.cos(yaw);
    ob.sinY = Math.sin(yaw);
    ob.active = active;
  }

  private registerParkStaticColliders() {
    // 1. Welcome Arch (Tarangkahan ng San Pedro, z = 44): twin Art-Deco pylons, front rooster pedestals & curved bridge
    // Central walkway between x = -3.45 and x = +3.45 remains cleanly open below y = 6.55m
    this.addBox(-5.1, 5.2, 44, 3.2, 10.4, 3.2, true);
    this.addBox(5.1, 5.2, 44, 3.2, 10.4, 3.2, true);
    this.addBox(-5.1, 3.2, 46.6, 3.25, 6.4, 2.75, true);
    this.addBox(5.1, 3.2, 46.6, 3.25, 6.4, 2.75, true);
    this.addBox(0, 9.6, 44, 13.4, 4.8, 3.4, false);

    // Ticketing scanner podiums flanking the arch entrance lane
    this.addCylinder(-2.5, 44.2, 0.56, 0, 1.35, true);
    this.addCylinder(2.5, 44.2, 0.56, 0, 1.35, true);

    // 2. Dap-ay Feast Hall ("Sunrise Crest") — Two-Tier U-Shaped Open-Air Festival Market
    //    Ground level (0..2.92m): 4 unified seam-free ground U-wing enclosures covering all 6 open-front
    //    palengke stall bays + 2 NW/NE corner prep alcoves, leaving the 4.50m central fiesta portal
    //    (x in [-2.25, +2.25]) and 10.56m courtyard wide open!
    //    Mezzanine level (3.10..4.18m): height-aware U-shaped balcony railings, Sunset Bar, canopy posts & high-tops.
    const groundWingBoxes: [number, number, number, number][] = [
      [-8.72, -2.55, -7.08, -3.2], // NW corner pantry + Ihawan & Lechon bay
      [2.55, 8.72, -7.08, -3.2], // NE corner pantry + Palayok & Halo-Halo bay
      [-8.72, -6.4, -3.2, 7.55], // West wing: Sisig & Bulalo + Seafood Paluto bays
      [6.4, 8.72, -3.2, 7.55], // East wing: Kwek-Kwek & Grill + Samalamig & Kakanin bays
    ];
    for (const [minX, maxX, minZ, maxZ] of groundWingBoxes) {
      this.addBox(
        (minX + maxX) * 0.5,
        3.05 * 0.5,
        (minZ + maxZ) * 0.5,
        maxX - minX,
        3.05,
        maxZ - minZ,
        true
      );
    }

    // Camera-only 3D guards for the expanded U-Mezzanine deck slab, completed two-tier roof & front Sunrise Crest Crown
    const mez = FEAST_HALL_SPEC.mezzanine;
    const st = FEAST_HALL_SPEC.rooftopStair;
    this.addBox(0, mez.floorY - 0.14, (mez.outerMinZ + mez.innerMinZ) * 0.5, mez.outerMaxX - mez.outerMinX, 0.28, mez.innerMinZ - mez.outerMinZ, false);
    this.addBox((mez.outerMinX + mez.innerMinX) * 0.5, mez.floorY - 0.14, (mez.innerMinZ + mez.outerMaxZ) * 0.5, mez.innerMinX - mez.outerMinX, 0.28, mez.outerMaxZ - mez.innerMinZ, false);
    this.addBox((mez.innerMaxX + mez.outerMaxX) * 0.5, mez.floorY - 0.14, (mez.innerMinZ + mez.outerMaxZ) * 0.5, mez.outerMaxX - mez.innerMaxX, 0.28, mez.outerMaxZ - mez.innerMinZ, false);
    this.addBox(0, 7.95, 0.28, 19.2, 3.4, 16.2, false);
    this.addBox(0, 10.2, 8.35, 10.8, 5.2, 2.2, false);

    // U-Shaped Mezzanine Safety Railings (minY = 3.10, maxY = 4.18 -> solid ONLY to mezzanine walkers!)
    const railMinY = mez.floorY;
    const railMaxY = mez.floorY + mez.railHeight + 0.06;
    const railCy = (railMinY + railMaxY) * 0.5;
    const railH = railMaxY - railMinY;
    const rT = mez.railThickness;
    const oMinX = mez.outerMinX + 0.07;
    const oMaxX = mez.outerMaxX - 0.07;
    const oMinZ = mez.outerMinZ + 0.07;
    const oMaxZ = mez.outerMaxZ - 0.07;
    const iMinX = mez.innerMinX + 0.07;
    const iMaxX = mez.innerMaxX - 0.07;
    const iMinZ = mez.innerMinZ - 0.07;

    // Outer U-perimeter mezzanine safety rails (leaving mid-NW stair landing portal z in [-4.55, -3.10] wide open!)
    this.addBox(0, railCy, oMinZ, oMaxX - oMinX + rT, railH, rT, true); // North outer rail
    this.addBox(oMaxX, railCy, (oMinZ + oMaxZ) * 0.5, rT, railH, oMaxZ - oMinZ + rT, true); // East outer rail
    this.addBox(oMinX, railCy, (oMinZ + mez.stairPortalMinZ) * 0.5, rT, railH, mez.stairPortalMinZ - oMinZ + rT, true); // West outer rail (north of stair portal)
    this.addBox(oMinX, railCy, (mez.stairPortalMaxZ + oMaxZ) * 0.5, rT, railH, oMaxZ - mez.stairPortalMaxZ + rT, true); // West outer rail (south of stair portal)
    this.addBox((oMinX + iMinX) * 0.5, railCy, oMaxZ, iMinX - oMinX + rT, railH, rT, true); // SW end-cap rail
    this.addBox((iMaxX + oMaxX) * 0.5, railCy, oMaxZ, oMaxX - iMaxX + rT, railH, rT, true); // SE end-cap rail

    // Inner U-shaped courtyard viewing balcony rails
    this.addBox(iMinX, railCy, (iMinZ + oMaxZ) * 0.5, rT, railH, oMaxZ - iMinZ + rT, true); // West inner balcony rail
    this.addBox(0, railCy, iMinZ, iMaxX - iMinX + rT, railH, rT, true); // North center balcony rail
    this.addBox(iMaxX, railCy, (iMinZ + oMaxZ) * 0.5, rT, railH, oMaxZ - iMinZ + rT, true); // East inner balcony rail

    // Upper Mezzanine Canopy Columns, North Roof Columns, Sunset Bar & 8 High-Top Bistro Tables (solid at mezzanine height!)
    for (const [px, pz] of mez.canopyPosts) {
      this.addCylinder(px, pz, mez.canopyPostRadius, mez.floorY, 6.72, true);
    }
    for (const nx of [-2.55, 2.55]) {
      this.addCylinder(nx, -7.0, 0.12, mez.floorY, 6.72, true);
    }
    this.addBox(
      mez.sunsetBar.cx,
      mez.floorY + mez.sunsetBar.height * 0.5,
      mez.sunsetBar.cz,
      mez.sunsetBar.width + 0.16,
      mez.sunsetBar.height + 0.1,
      mez.sunsetBar.depth + 0.16,
      true
    );
    for (const [hx, hz] of mez.highTopTables) {
      this.addCylinder(hx, hz, mez.highTopRadius, mez.floorY, mez.floorY + mez.highTopHeight + 0.15, true);
      if (hz <= -4.5) {
        this.addCylinder(hx - 0.76, hz, 0.24, mez.floorY, mez.floorY + 1.0, true);
        this.addCylinder(hx + 0.76, hz, 0.24, mez.floorY, mez.floorY + 1.0, true);
      } else {
        this.addCylinder(hx, hz - 0.76, 0.24, mez.floorY, mez.floorY + 1.0, true);
        this.addCylinder(hx, hz + 0.76, 0.24, mez.floorY, mez.floorY + 1.0, true);
      }
    }

    // NW Exterior Timber-and-Stone Staircase Outer Cheek Wall & North Top-Landing Parapet (solid ground-to-rail!)
    const stairWallH = st.topY + 1.1;
    const stairWallW = st.minX - st.wallOuterX;
    const stairWallCx = (st.wallOuterX + st.minX) * 0.5;
    const stairWallLen = st.startZ - st.landingMinZ + 0.16;
    this.addBox(
      stairWallCx,
      stairWallH * 0.5,
      (st.landingMinZ - 0.08 + st.startZ + 0.08) * 0.5,
      stairWallW,
      stairWallH,
      stairWallLen,
      true
    );
    const northParapetW = st.maxX - st.wallOuterX + 0.08;
    this.addBox(
      (st.wallOuterX + st.maxX) * 0.5 + 0.04,
      stairWallH * 0.5,
      st.landingMinZ - 0.04,
      northParapetW,
      stairWallH,
      0.16,
      true
    );

    // 2 Front Tropical Palm Planters (and any configured heritage lamp posts)
    for (const [lx, lz] of FEAST_HALL_SPEC.heritageLamps) {
      this.addCylinder(lx, lz, FEAST_HALL_SPEC.lampPostRadius, 0, 3.7, true);
    }
    for (const [px, pz] of FEAST_HALL_SPEC.frontPalms) {
      this.addCylinder(px, pz, FEAST_HALL_SPEC.palmPlanterRadius, 0, 5.2, true);
    }

    // 8 Grand Dap-ay Courtyard Banquet Dining Tables (1.88m dia) + 32 Solihiya Dining Chairs (solid!)
    for (const [tx, tz] of DAP_AY_TABLES) {
      this.addCylinder(tx, tz, FEAST_HALL_SPEC.tableRadius, 0, FEAST_HALL_SPEC.tableTopY + 0.08, true);
    }
    const stools = getDapAyStools();
    for (let i = 0; i < stools.length; i++) {
      this.addCylinder(stools[i].x, stools[i].z, 0.33, 0, 1.45, true);
    }

    // 2A-bis. Standalone Faceted Cast-Gold Tandang Corinthian Monument Pedestal (-8.6, 18.8)
    this.addCylinder(-8.6, 18.8, 1.28, 0, 4.8, true);

    // 2B. Official Park Mascot ("Sari" the Little Sarimanok) & adjacent welcome plaque post
    this.addCylinder(
      SARIMANOK_MASCOT_SPEC.x,
      SARIMANOK_MASCOT_SPEC.z,
      SARIMANOK_MASCOT_SPEC.collisionRadius,
      0,
      2.15,
      true
    );
    const cosMascot = Math.cos(SARIMANOK_MASCOT_SPEC.baseYaw);
    const sinMascot = Math.sin(SARIMANOK_MASCOT_SPEC.baseYaw);
    const mascotSignX =
      SARIMANOK_MASCOT_SPEC.x +
      SARIMANOK_MASCOT_SPEC.signOffsetX * cosMascot +
      SARIMANOK_MASCOT_SPEC.signOffsetZ * sinMascot;
    const mascotSignZ =
      SARIMANOK_MASCOT_SPEC.z -
      SARIMANOK_MASCOT_SPEC.signOffsetX * sinMascot +
      SARIMANOK_MASCOT_SPEC.signOffsetZ * cosMascot;
    this.addCylinder(mascotSignX, mascotSignZ, SARIMANOK_MASCOT_SPEC.signCollisionRadius, 0, 1.78, true);

    // 3. Sunrise Hub Pavilion (0, 0, -24) — Walkable Open-Air Filipino Heritage Neoclassical Rotunda
    //    12 solid peristyle columns + 8 non-entrance carved balustrades + 2 South stair cheek curbs,
    //    leaving all 4 cardinal entrance portals (S/E/N/W) and the central inlaid compass floor wide open!
    const shCols = getSunriseHubColumnPositions();
    for (let i = 0; i < shCols.length; i++) {
      this.addCylinder(
        shCols[i].x,
        shCols[i].z,
        SUNRISE_HUB_SPEC.columnCollisionRadius,
        0,
        SUNRISE_HUB_SPEC.columnTopY + 0.15,
        true
      );
    }
    const shBals = getSunriseHubBalustradeSegments();
    for (let i = 0; i < shBals.length; i++) {
      const b = shBals[i];
      this.addOrientedBox(
        b.cx,
        SUNRISE_HUB_SPEC.terraceY + b.height * 0.5,
        b.cz,
        b.width,
        b.height,
        b.depth,
        b.yaw,
        true
      );
    }
    for (const side of [-1, 1]) {
      this.addBox(
        SUNRISE_HUB_SPEC.centerX + side * SUNRISE_HUB_SPEC.southCheekHalfSpanX,
        0.3,
        SUNRISE_HUB_SPEC.centerZ + SUNRISE_HUB_SPEC.southCheekLocalZ,
        SUNRISE_HUB_SPEC.southCheekWidth,
        0.6,
        SUNRISE_HUB_SPEC.southCheekDepth,
        true
      );
    }
    // Overhead two-tier Pinoy Glorieta roof, Capiz clerestory & armillary spire (camera-only 3D guard)
    this.addCylinder(
      SUNRISE_HUB_SPEC.centerX,
      SUNRISE_HUB_SPEC.centerZ,
      8.65,
      SUNRISE_HUB_SPEC.columnTopY,
      8.25,
      false
    );
    this.addCylinder(
      SUNRISE_HUB_SPEC.centerX,
      SUNRISE_HUB_SPEC.centerZ,
      5.45,
      8.25,
      12.65,
      false
    );
    this.addCylinder(
      SUNRISE_HUB_SPEC.centerX,
      SUNRISE_HUB_SPEC.centerZ,
      1.15,
      12.65,
      SUNRISE_HUB_SPEC.apexY,
      false
    );

    // 4. Tindahan ng Agimat (Souvenir Shop, (-28, 0, 33)) & Klinika ng Babaylan (First Aid, (28, 0, 33))
    this.addBox(-28.4, 3.2, 33.0, 7.4, 6.4, 6.4, true);
    this.addBox(28.4, 3.2, 33.0, 7.4, 6.4, 6.4, true);

    // 5. Three Restroom Pavilions (Central Plaza, Left Wing, Right Wing)
    this.addBox(17.2, 2.0, 3.4, 4.0, 4.0, 3.8, true);
    this.addBox(-18.2, 2.0, 2.2, 4.0, 4.0, 3.8, true);
    this.addBox(51.6, 2.0, 24.5, 4.0, 4.0, 3.8, true);

    // 6. South Exit Gate Pillars (-22, 0, 42) — leaving gate opening clear
    this.addCylinder(-24.4, 42.0, 0.85, 0, 5.4, true);
    this.addCylinder(-19.6, 42.0, 0.85, 0, 5.4, true);
    this.addBox(-22.0, 4.8, 42.0, 6.2, 1.4, 1.4, false);

    // 7. Grounded Park Benches (8 solid oriented timber benches + seated guest leg clearance!)
    //    Bench mesh is 1.75m wide (local X) x 0.52m deep (local Z); seated knees project ~0.26m forward (+Z)
    for (let i = 0; i < PARK_BENCHES.length; i++) {
      const b = PARK_BENCHES[i];
      const fwdShift = 0.08;
      this.addOrientedBox(
        b.x + Math.sin(b.yaw) * fwdShift,
        0.65,
        b.z + Math.cos(b.yaw) * fwdShift,
        1.86,
        1.3,
        0.78,
        b.yaw,
        true
      );
    }

    // 8. Tore ng Gintong Susi Gyro-Drop Tower (23, 0, -38.5)
    this.addCylinder(23, -38.5, 4.82, 0, 3.65, true); // Grounded stone-and-steel loading pavilion & fence
    this.addCylinder(27.55, -41.05, 1.65, 0, 2.75, true); // Rear-east operator control booth & VFD cabinet
    this.addCylinder(23, -38.5, 1.98, 0, 34.8, true); // Tubular steel mast, guide rails & copper brake fins
    this.addCylinder(23, -38.5, 2.78, 34.4, 43.8, false); // Sheave house catwalk & vertical Golden Key spire

    // 9. Karwahe ng Kambal na Tandang Grand Carousel (41, 0, 18)
    this.addCylinder(41, 18, 7.55, 0, 10.6, true); // Full carousel stage + marquee canopy

    // 10. Agos ng Diwata Canyon Cliffs & Caves (Right Wing outer mountain massif — strictly clear of river!)
    for (const [x, y, z, r] of DIWATA_CLIFF_COLLIDERS) {
      this.addSphere(x, y, z, r);
      this.addCylinder(x, z, r * 0.86, 0, y + r * 0.6, true);
    }

    // 11. Bakunawa Cavern Mountain & Station Boarding Pavilion
    this.addBox(-38.7, 2.6, -3.1, 4.8, 5.2, 5.6, true); // Station structure
    this.addSphere(-43.5, 4.6, -13.5, 5.2); // Bakunawa cavern rock crest

    // 12. Lake Surface Basin (prevent ground pedestrians/rats from walking into deep lake water at (-36, 18))
    this.addCylinder(-36, 18, 12.2, -2, 0.35, true);
  }

  /**
   * Resolves a 3D sphere against ground plane, static structures/cliffs/benches,
   * and (optionally) moving dynamic ride vehicles so the camera or objects
   * slide smoothly along solid surfaces and never pass through them like ghosts.
   */
  public resolveSphere3D(
    pos: THREE.Vector3,
    radius: number,
    includeDynamic = true,
    minGroundY = 0.72
  ): boolean {
    let hitAny = false;

    // 2 projection passes guarantee clean separation inside corners
    for (let iter = 0; iter < 2; iter++) {
      // A. Solid ground & water floor clamp
      if (pos.y < minGroundY + radius * 0.5) {
        pos.y = minGroundY + radius * 0.5;
        hitAny = true;
      }

      // B. Static AABBs
      for (let i = 0; i < this.staticBoxes.length; i++) {
        const b = this.staticBoxes[i];
        const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
        const cy = Math.max(b.minY, Math.min(pos.y, b.maxY));
        const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));

        const dx = pos.x - cx;
        const dy = pos.y - cy;
        const dz = pos.z - cz;
        const dSq = dx * dx + dy * dy + dz * dz;

        if (dSq < radius * radius) {
          hitAny = true;
          if (dSq > 1e-6) {
            const d = Math.sqrt(dSq);
            const push = radius - d;
            pos.x += (dx / d) * push;
            pos.y += (dy / d) * push;
            pos.z += (dz / d) * push;
          } else {
            const penL = pos.x - b.minX;
            const penR = b.maxX - pos.x;
            const penB = pos.y - b.minY;
            const penT = b.maxY - pos.y;
            const penN = pos.z - b.minZ;
            const penF = b.maxZ - pos.z;
            const m = Math.min(penL, penR, penB, penT, penN, penF);
            if (m === penT) pos.y = b.maxY + radius;
            else if (m === penL) pos.x = b.minX - radius;
            else if (m === penR) pos.x = b.maxX + radius;
            else if (m === penN) pos.z = b.minZ - radius;
            else if (m === penF) pos.z = b.maxZ + radius;
            else pos.y = b.minY - radius;
          }
        }
      }

      // B2. Static Y-Rotated Oriented Boxes (benches, fences, carts, parked vehicles)
      for (let i = 0; i < this.staticOrientedBoxes.length; i++) {
        const ob = this.staticOrientedBoxes[i];
        if (pos.y + radius <= ob.minY || pos.y - radius >= ob.maxY) continue;
        const rx = pos.x - ob.cx;
        const rz = pos.z - ob.cz;
        // Transform into box local frame (Three.js Ry(yaw)^T)
        const lx = rx * ob.cosY - rz * ob.sinY;
        const lz = rx * ob.sinY + rz * ob.cosY;
        const clx = Math.max(-ob.halfW, Math.min(lx, ob.halfW));
        const clz = Math.max(-ob.halfD, Math.min(lz, ob.halfD));
        const cy = Math.max(ob.minY, Math.min(pos.y, ob.maxY));

        const dlx = lx - clx;
        const dy = pos.y - cy;
        const dlz = lz - clz;
        const dSq = dlx * dlx + dy * dy + dlz * dlz;
        if (dSq < radius * radius) {
          hitAny = true;
          let pushLx = 0;
          let pushLy = 0;
          let pushLz = 0;
          if (dSq > 1e-6) {
            const d = Math.sqrt(dSq);
            const k = (radius - d) / d;
            pushLx = dlx * k;
            pushLy = dy * k;
            pushLz = dlz * k;
          } else {
            const penX = ob.halfW - Math.abs(lx);
            const penZ = ob.halfD - Math.abs(lz);
            const penT = ob.maxY - pos.y;
            if (penT <= penX && penT <= penZ) {
              pushLy = penT + radius;
            } else if (penX <= penZ) {
              pushLx = (lx >= 0 ? 1 : -1) * (penX + radius);
            } else {
              pushLz = (lz >= 0 ? 1 : -1) * (penZ + radius);
            }
          }
          // Rotate local push back to world XZ (Three.js Ry(yaw))
          pos.x += pushLx * ob.cosY + pushLz * ob.sinY;
          pos.y += pushLy;
          pos.z += -pushLx * ob.sinY + pushLz * ob.cosY;
        }
      }

      // C. Static Vertical Cylinders
      for (let i = 0; i < this.staticCylinders.length; i++) {
        const c = this.staticCylinders[i];
        if (pos.y + radius <= c.minY || pos.y - radius >= c.maxY) continue;
        const dx = pos.x - c.x;
        const dz = pos.z - c.z;
        const distSq = dx * dx + dz * dz;
        const minD = c.radius + radius;
        if (distSq < minD * minD) {
          hitAny = true;
          const topPen = c.maxY + radius - pos.y;
          const dist = Math.sqrt(distSq);
          const radPen = minD - dist;
          if (topPen > 0 && topPen < radPen * 0.85 && pos.y > c.maxY - 1.2) {
            pos.y = c.maxY + radius;
          } else if (dist > 1e-5) {
            const push = radPen / dist;
            pos.x += dx * push;
            pos.z += dz * push;
          } else {
            pos.x += minD;
          }
        }
      }

      // D. Static Spheres (canyon boulders / cavern crests)
      for (let i = 0; i < this.staticSpheres.length; i++) {
        const s = this.staticSpheres[i];
        if (!s.active) continue;
        const dx = pos.x - s.x;
        const dy = pos.y - s.y;
        const dz = pos.z - s.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        const minD = s.radius + radius;
        if (dSq < minD * minD) {
          hitAny = true;
          const d = Math.sqrt(dSq) || 1e-4;
          const push = (minD - d) / d;
          pos.x += dx * push;
          pos.y += dy * push;
          pos.z += dz * push;
        }
      }

      // E. Dynamic Moving Ride Vehicles (Coaster cars, Sarimanok chariots, Tower gondola, Diwata rafts)
      if (includeDynamic) {
        for (let i = 0; i < this.dynSpheres.length; i++) {
          const s = this.dynSpheres[i];
          if (!s.active) continue;
          const dx = pos.x - s.x;
          const dy = pos.y - s.y;
          const dz = pos.z - s.z;
          const dSq = dx * dx + dy * dy + dz * dz;
          const minD = s.radius + radius;
          if (dSq < minD * minD) {
            hitAny = true;
            const d = Math.sqrt(dSq) || 1e-4;
            const push = (minD - d) / d;
            pos.x += dx * push;
            pos.y += dy * push;
            pos.z += dz * push;
          }
        }

        for (let i = 0; i < this.dynCylinders.length; i++) {
          const c = this.dynCylinders[i];
          if (!c.active) continue;
          const minY = c.y - c.halfHeight;
          const maxY = c.y + c.halfHeight;
          if (pos.y + radius <= minY || pos.y - radius >= maxY) continue;
          const dx = pos.x - c.x;
          const dz = pos.z - c.z;
          const distSq = dx * dx + dz * dz;
          const minD = c.radius + radius;
          if (distSq < minD * minD) {
            hitAny = true;
            const d = Math.sqrt(distSq) || 1e-4;
            const push = (minD - d) / d;
            pos.x += dx * push;
            pos.z += dz * push;
          }
        }

        // E3. Dynamic Y-Rotated Oriented Boxes (motorized speed-gate glass wings)
        for (let i = 0; i < this.dynOrientedBoxes.length; i++) {
          const ob = this.dynOrientedBoxes[i];
          if (!ob.active) continue;
          if (pos.y + radius <= ob.minY || pos.y - radius >= ob.maxY) continue;
          const rx = pos.x - ob.cx;
          const rz = pos.z - ob.cz;
          const lx = rx * ob.cosY - rz * ob.sinY;
          const lz = rx * ob.sinY + rz * ob.cosY;
          const clx = Math.max(-ob.halfW, Math.min(lx, ob.halfW));
          const clz = Math.max(-ob.halfD, Math.min(lz, ob.halfD));
          const cy = Math.max(ob.minY, Math.min(pos.y, ob.maxY));
          const dlx = lx - clx;
          const dy = pos.y - cy;
          const dlz = lz - clz;
          const dSq = dlx * dlx + dy * dy + dlz * dlz;
          if (dSq < radius * radius) {
            hitAny = true;
            let pushLx = 0;
            let pushLy = 0;
            let pushLz = 0;
            if (dSq > 1e-6) {
              const d = Math.sqrt(dSq);
              const k = (radius - d) / d;
              pushLx = dlx * k;
              pushLy = dy * k;
              pushLz = dlz * k;
            } else {
              const penX = ob.halfW - Math.abs(lx);
              const penZ = ob.halfD - Math.abs(lz);
              if (penX <= penZ) pushLx = (lx >= 0 ? 1 : -1) * (penX + radius);
              else pushLz = (lz >= 0 ? 1 : -1) * (penZ + radius);
            }
            pos.x += pushLx * ob.cosY + pushLz * ob.sinY;
            pos.y += pushLy;
            pos.z += -pushLx * ob.sinY + pushLz * ob.cosY;
          }
        }
      }
    }

    return hitAny;
  }

  /**
   * Fast 2-pass horizontal (X, Z) solid-body projection for walking park guests,
   * the Walk Mode player, and ground wildlife so they never pass through solid
   * buildings, benches, dining tables, wooden stools, ticket booths, fences,
   * vehicles, arch pillars, ride foundations, rooftop railings, or the deep lake.
   * Height-aware via `agentY` so ground walkers clear overhead rooftop railings
   * while rooftop walkers clear ground-floor stone wings underneath them!
   */
  public resolveAgent2D(
    pos: { x: number; z: number },
    radius: number,
    agentY = 0,
    isPlayer = false
  ): boolean {
    let hitAny = false;
    const rSq = radius * radius;
    const minBodyY = agentY + 0.2;
    const maxBodyY = agentY + 1.65;

    for (let pass = 0; pass < 3; pass++) {
      let hitPass = false;

      // 1. Axis-aligned static boxes
      for (let i = 0; i < this.staticBoxes.length; i++) {
        const b = this.staticBoxes[i];
        if (!b.pedestrianSolid) continue;
        if (b.minY > maxBodyY || b.maxY < minBodyY) continue;

        const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
        const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq < rSq) {
          hitPass = true;
          hitAny = true;
          const skin = 1e-5;
          if (dSq > 1e-6) {
            const d = Math.sqrt(dSq);
            const push = (radius + skin - d) / d;
            pos.x += dx * push;
            pos.z += dz * push;
          } else {
            const penL = pos.x - b.minX;
            const penR = b.maxX - pos.x;
            const penN = pos.z - b.minZ;
            const penF = b.maxZ - pos.z;
            const m = Math.min(penL, penR, penN, penF);
            if (m === penL) pos.x = b.minX - radius - skin;
            else if (m === penR) pos.x = b.maxX + radius + skin;
            else if (m === penN) pos.z = b.minZ - radius - skin;
            else pos.z = b.maxZ + radius + skin;
          }
        }
      }

      // 2. Y-rotated oriented static boxes (benches, fences, food carts, parked vehicles)
      for (let i = 0; i < this.staticOrientedBoxes.length; i++) {
        const ob = this.staticOrientedBoxes[i];
        if (!ob.pedestrianSolid) continue;
        if (ob.minY > maxBodyY || ob.maxY < minBodyY) continue;

        const rx = pos.x - ob.cx;
        const rz = pos.z - ob.cz;
        // Fast bounding-radius reject before trig transform
        const maxExtent = ob.halfW + ob.halfD + radius;
        if (rx > maxExtent || rx < -maxExtent || rz > maxExtent || rz < -maxExtent) continue;

        const lx = rx * ob.cosY - rz * ob.sinY;
        const lz = rx * ob.sinY + rz * ob.cosY;
        const clx = Math.max(-ob.halfW, Math.min(lx, ob.halfW));
        const clz = Math.max(-ob.halfD, Math.min(lz, ob.halfD));
        const dlx = lx - clx;
        const dlz = lz - clz;
        const dSq = dlx * dlx + dlz * dlz;
        if (dSq < rSq) {
          hitPass = true;
          hitAny = true;
          let pushLx = 0;
          let pushLz = 0;
          const skin = 1e-5;
          if (dSq > 1e-6) {
            const d = Math.sqrt(dSq);
            const k = (radius + skin - d) / d;
            pushLx = dlx * k;
            pushLz = dlz * k;
          } else {
            const penX = ob.halfW - Math.abs(lx);
            const penZ = ob.halfD - Math.abs(lz);
            if (penX <= penZ) {
              pushLx = (lx >= 0 ? 1 : -1) * (penX + radius + skin);
            } else {
              pushLz = (lz >= 0 ? 1 : -1) * (penZ + radius + skin);
            }
          }
          pos.x += pushLx * ob.cosY + pushLz * ob.sinY;
          pos.z += -pushLx * ob.sinY + pushLz * ob.cosY;
        }
      }

      // 2B. Dynamic Y-rotated oriented boxes (exact rotating glass speed-gate wings)
      for (let i = 0; i < this.dynOrientedBoxes.length; i++) {
        const ob = this.dynOrientedBoxes[i];
        if (!ob.active || !ob.pedestrianSolid) continue;
        if (ob.playerOnly && !isPlayer) continue;
        if (ob.minY > maxBodyY || ob.maxY < minBodyY) continue;

        const rx = pos.x - ob.cx;
        const rz = pos.z - ob.cz;
        const maxExtent = ob.halfW + ob.halfD + radius;
        if (rx > maxExtent || rx < -maxExtent || rz > maxExtent || rz < -maxExtent) continue;

        const lx = rx * ob.cosY - rz * ob.sinY;
        const lz = rx * ob.sinY + rz * ob.cosY;
        const clx = Math.max(-ob.halfW, Math.min(lx, ob.halfW));
        const clz = Math.max(-ob.halfD, Math.min(lz, ob.halfD));
        const dlx = lx - clx;
        const dlz = lz - clz;
        const dSq = dlx * dlx + dlz * dlz;
        if (dSq < rSq) {
          hitPass = true;
          hitAny = true;
          let pushLx = 0;
          let pushLz = 0;
          const skin = 1e-5;
          if (dSq > 1e-6) {
            const d = Math.sqrt(dSq);
            const k = (radius + skin - d) / d;
            pushLx = dlx * k;
            pushLz = dlz * k;
          } else {
            const penX = ob.halfW - Math.abs(lx);
            const penZ = ob.halfD - Math.abs(lz);
            if (penX <= penZ) {
              pushLx = (lx >= 0 ? 1 : -1) * (penX + radius + skin);
            } else {
              pushLz = (lz >= 0 ? 1 : -1) * (penZ + radius + skin);
            }
          }
          pos.x += pushLx * ob.cosY + pushLz * ob.sinY;
          pos.z += -pushLx * ob.sinY + pushLz * ob.cosY;
        }
      }

      // 3. Static vertical cylinders (tables, dining stools, pillars, trees, fountains, rides)
      for (let i = 0; i < this.staticCylinders.length; i++) {
        const c = this.staticCylinders[i];
        if (!c.pedestrianSolid) continue;
        if (c.minY > maxBodyY || c.maxY < minBodyY) continue;
        const dx = pos.x - c.x;
        const minD = c.radius + radius;
        if (dx > minD || dx < -minD) continue;
        const dz = pos.z - c.z;
        if (dz > minD || dz < -minD) continue;
        const dSq = dx * dx + dz * dz;
        if (dSq < minD * minD) {
          hitPass = true;
          hitAny = true;
          const skin = 1e-5;
          const d = Math.sqrt(dSq);
          if (d > 1e-5) {
            const push = (minD + skin - d) / d;
            pos.x += dx * push;
            pos.z += dz * push;
          } else {
            pos.x += minD + skin;
          }
        }
      }

      if (!hitPass) break;
    }

    return hitAny;
  }
}
