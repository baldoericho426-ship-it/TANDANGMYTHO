import * as THREE from 'three';
import { DIWATA_CLIFF_COLLIDERS } from './DiwataRapidsBuilder';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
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

/**
 * ParkCollisionWorld
 * Zero-GC analytical solid-body collision world enforcing non-interpenetration
 * across buildings, terrain/lake floor, canyon cliffs, street furniture,
 * moving ride vehicles, walking guests, wildlife, and the Explore camera.
 */
export class ParkCollisionWorld {
  private staticBoxes: BoxCollider[] = [];
  private staticCylinders: CylinderCollider[] = [];
  private staticSpheres: SphereCollider[] = [];

  private dynSpheres: SphereCollider[] = [];
  private dynCylinders: DynamicCylinderCollider[] = [];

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

  private registerParkStaticColliders() {
    // 1. Welcome Arch (Tarangkahan ng San Pedro, z = 44): twin stone pillars + overhead arch bridge
    // Central walkway between x = -3.3 and x = +3.3 remains cleanly open below y = 7.2m
    this.addBox(-5.05, 5.2, 44, 3.2, 10.4, 3.2, true);
    this.addBox(5.05, 5.2, 44, 3.2, 10.4, 3.2, true);
    this.addBox(0, 9.6, 44, 13.4, 4.4, 3.4, false);

    // Ticketing scanner podiums flanking the arch entrance lane
    this.addCylinder(-2.5, 44.2, 0.56, 0, 1.35, true);
    this.addCylinder(2.5, 44.2, 0.56, 0, 1.35, true);

    // 2. Dap-ay Feast Hall (Central Plaza, (0, 0, -2))
    this.addBox(0, 3.8, -2.4, 10.4, 7.6, 6.6, true);

    // 11 Dap-ay Courtyard Dining Tables (sized to protect table core while keeping seated diners at r = 1.12m clear)
    const tables: [number, number][] = [
      [-6.5, 4.0],
      [-3.2, 4.3],
      [3.2, 4.3],
      [6.5, 4.0],
      [-7.2, 7.2],
      [-3.8, 7.6],
      [3.8, 7.6],
      [7.2, 7.2],
      [-4.5, 10.2],
      [0, 10.5],
      [4.5, 10.2],
    ];
    for (const [tx, tz] of tables) {
      this.addCylinder(tx, tz, 0.72, 0, 2.75, true);
    }

    // 3. Sunrise Hub Monumental Pavilion (0, 0, -24)
    this.addCylinder(0, -24, 5.5, 0, 13.8, true);

    // 4. Tindahan ng Agimat (Souvenir Shop, (-28, 0, 33)) & Klinika ng Babaylan (First Aid, (28, 0, 33))
    this.addBox(-28.4, 3.2, 33.0, 7.4, 6.4, 6.4, true);
    this.addBox(28.4, 3.2, 33.0, 7.4, 6.4, 6.4, true);

    // 5. Three Restroom Pavilions (Central Plaza, Left Wing, Right Wing)
    this.addBox(17.2, 2.0, 3.4, 4.0, 4.0, 3.8, true);
    this.addBox(-18.2, 2.0, 2.2, 4.0, 4.0, 3.8, true);
    this.addBox(36.6, 2.0, 20.5, 4.0, 4.0, 3.8, true);

    // 6. South Exit Gate Pillars (-22, 0, 42) — leaving gate opening clear
    this.addCylinder(-24.4, 42.0, 0.85, 0, 5.4, true);
    this.addCylinder(-19.6, 42.0, 0.85, 0, 5.4, true);
    this.addBox(-22.0, 4.8, 42.0, 6.2, 1.4, 1.4, false);

    // 7. Grounded Park Benches (8 benches)
    const benches: [number, number][] = [
      [-3.05, 25.5],
      [3.05, 25.5],
      [-3.05, 34.8],
      [3.05, 34.8],
      [-12.6, 5.2],
      [12.2, -1.4],
      [-11.4, -7.6],
      [-3.1, -17.4],
    ];
    for (const [bx, bz] of benches) {
      this.addCylinder(bx, bz, 0.82, 0, 1.15, false);
    }

    // 8. Tore ng Gintong Susi Drop Tower (16, 0, -34)
    this.addCylinder(16, -34, 4.6, 0, 3.2, true); // Boarding base plinth
    this.addCylinder(16, -34, 2.55, 0, 36.8, true); // Central filigree shaft
    this.addBox(16, 38.0, -34, 13.5, 5.8, 4.8, false); // Summit Golden Key crown

    // 9. Karwahe ng Kambal na Tandang Grand Carousel (26, 0, 14)
    this.addCylinder(26, 14, 7.55, 0, 10.6, true); // Full carousel stage + marquee canopy

    // 10. Agos ng Diwata Canyon Cliffs & Caves (Right Wing outer mountain massif — strictly clear of river!)
    for (const [x, y, z, r] of DIWATA_CLIFF_COLLIDERS) {
      this.addSphere(x, y, z, r);
      this.addCylinder(x, z, r * 0.86, 0, y + r * 0.6, true);
    }

    // 11. Bakunawa Cavern Mountain & Station Boarding Pavilion
    this.addBox(-29.2, 2.6, -4.6, 4.8, 5.2, 5.6, true); // Station structure
    this.addSphere(-34.0, 4.6, -15.0, 5.2); // Bakunawa cavern rock crest

    // 12. Lake Surface Basin (prevent ground pedestrians/rats from walking into deep lake water at (-36, 18))
    this.addCylinder(-36, 18, 12.2, -2, 0.35, true);
  }

  /**
   * Resolves a 3D sphere against ground plane, static structures/cliffs,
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
            // Inside AABB: push out along nearest face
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
          // If near the top cap, lift cleanly over the roof instead of snapping sideways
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
      }
    }

    return hitAny;
  }

  /**
   * Fast horizontal (X, Z) solid-body projection for walking park guests
   * and scurrying ground wildlife so they never pass through solid buildings,
   * arch pillars, dining tables, ride foundations, or the deep lake.
   */
  public resolveAgent2D(pos: { x: number; z: number }, radius: number): boolean {
    let hit = false;

    for (let i = 0; i < this.staticBoxes.length; i++) {
      const b = this.staticBoxes[i];
      if (!b.pedestrianSolid) continue;
      if (b.minY > 1.6 || b.maxY < 0.2) continue;

      const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
      const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < radius * radius) {
        hit = true;
        if (dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const push = (radius - d) / d;
          pos.x += dx * push;
          pos.z += dz * push;
        } else {
          const penL = pos.x - b.minX;
          const penR = b.maxX - pos.x;
          const penN = pos.z - b.minZ;
          const penF = b.maxZ - pos.z;
          const m = Math.min(penL, penR, penN, penF);
          if (m === penL) pos.x = b.minX - radius;
          else if (m === penR) pos.x = b.maxX + radius;
          else if (m === penN) pos.z = b.minZ - radius;
          else pos.z = b.maxZ + radius;
        }
      }
    }

    for (let i = 0; i < this.staticCylinders.length; i++) {
      const c = this.staticCylinders[i];
      if (!c.pedestrianSolid) continue;
      if (c.minY > 1.6 || c.maxY < 0.2) continue;
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      const dSq = dx * dx + dz * dz;
      const minD = c.radius + radius;
      if (dSq < minD * minD) {
        hit = true;
        const d = Math.sqrt(dSq) || 1e-4;
        const push = (minD - d) / d;
        pos.x += dx * push;
        pos.z += dz * push;
      }
    }

    return hit;
  }
}
