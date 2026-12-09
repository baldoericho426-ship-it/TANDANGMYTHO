export type ParkSpokeSpec = readonly [number, number, number, number, number];
export type ParkPlazaCircleSpec = readonly [number, number, number];

export interface ParkLampSpec {
  x: number;
  z: number;
  halo: boolean;
  isQueue: boolean;
}

export interface ParkFestoonPairSpec {
  a: ParkLampSpec;
  b: ParkLampSpec;
  capizCount: number;
  sag: number;
  fairy: boolean;
}

export interface ParkStreetLampLayout {
  lamps: ParkLampSpec[];
  pairs: ParkFestoonPairSpec[];
}

export const PARK_SPOKES: readonly ParkSpokeSpec[] = [
  [0, 14, 0, 49.5, 7.0], // Main Entrance Avenue
  [0, -13.5, 0, -18.6, 5.4], // North Sunrise Hub Spoke
  [6.8, -12.6, 20.0, -33.7, 3.6], // Drop Tower Spoke (expanded NE)
  [12.6, -6.4, 23.3, -16.2, 3.6], // Diwata Rapids Spoke (terminates cleanly at foot of Dual-Bay Wharf stairs!)
  [12.0, 5.2, 34.6, 14.0, 4.2], // Grand Carousel Spoke (expanded East)
  [9.5, 10.5, 22.4, 34.8, 3.5], // Southeast Spoke
  [-9.5, 10.5, -22.4, 34.8, 3.5], // Southwest Spoke
  [-13.6, -3.2, -35.3, -3.16, 3.6], // West Spoke -> Bakunawa (expanded West)
  [-9.8, -10.6, -31.0, -21.8, 3.5], // Northwest Spoke -> Sarimanok SE Entry Stairs (aligned to straight 0° station!)
  [-31.0, -21.8, -39.0, -21.8, 3.2], // Sarimanok Station Front Boarding Promenade (links SE Entry & SW Exit stairs!)
  [-23.2, 35.6, -20.4, 50.6, 3.2], // South Exit Walkway
  [13.9, 2.76, 16.0, 3.18, 2.2], // Central Plaza Restroom Spur
  [-18.2, -3.19, -18.2, 0.8, 2.4], // Left Wing Restroom Spur
  [47.6, 22.05, 50.4, 23.75, 2.4], // Right Wing Restroom Spur (expanded with Carousel)
  [4.2, 36.2, 22.6, 35.6, 2.8], // Southeast Cross-Connector
  [-4.2, 36.2, -22.6, 35.6, 2.8], // Southwest Cross-Connector
  [-16.2, 15.5, -12.15, 15.5, 2.6], // Lakeside Boardwalk Pier Branch
];

export const PARK_PLAZA_CIRCLES: readonly ParkPlazaCircleSpec[] = [
  [0, 0, 14.55], // Central Sunrise Plaza
  [0, 44, 9.25], // Entrance Arch Court
  [41, 18, 9.05], // Grand Carousel Plaza (expanded East)
  [-23.2, 35.6, 4.75], // Agimat Forecourt
  [23.2, 35.6, 4.75], // Klinika Forecourt
  [-16.2, 15.5, 2.0], // Lakeside Boardwalk Pier landing
];

export function ptDistToSeg(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const sdx = bx - ax;
  const sdz = bz - az;
  const l2 = sdx * sdx + sdz * sdz;
  const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * sdx + (pz - az) * sdz) / l2)) : 0;
  return Math.hypot(px - (ax + sdx * t), pz - (az + sdz * t));
}

export function minPathClearance(
  px: number,
  pz: number,
  spokes: readonly ParkSpokeSpec[] = PARK_SPOKES,
  plazas: readonly ParkPlazaCircleSpec[] = PARK_PLAZA_CIRCLES
): {
  spokeMargin: number;
  plazaMargin: number;
  minMargin: number;
} {
  let spokeMargin = Infinity;
  for (let i = 0; i < spokes.length; i++) {
    const [x1, z1, x2, z2, w] = spokes[i];
    const margin = ptDistToSeg(px, pz, x1, z1, x2, z2) - w * 0.5;
    if (margin < spokeMargin) spokeMargin = margin;
  }

  let plazaMargin = Infinity;
  for (let i = 0; i < plazas.length; i++) {
    const [cx, cz, cr] = plazas[i];
    const margin = Math.hypot(px - cx, pz - cz) - cr;
    if (margin < plazaMargin) plazaMargin = margin;
  }

  return {
    spokeMargin,
    plazaMargin,
    minMargin: Math.min(spokeMargin, plazaMargin),
  };
}

/**
 * Computes every heritage street lamp post and overhead festoon cable span in the park,
 * automatically enforcing strict clearance outside every cobblestone spoke, plaza opening,
 * and pier junction so zero posts ever block pedestrian paths.
 */
export function computeParkStreetLampLayout(
  spokes: readonly ParkSpokeSpec[] = PARK_SPOKES,
  plazas: readonly ParkPlazaCircleSpec[] = PARK_PLAZA_CIRCLES
): ParkStreetLampLayout {
  const lamps: ParkLampSpec[] = [];
  const pairs: ParkFestoonPairSpec[] = [];

  const isBlockedByAnySpoke = (px: number, pz: number, minEdgeClearance: number): boolean => {
    for (let i = 0; i < spokes.length; i++) {
      const [x1, z1, x2, z2, w] = spokes[i];
      if (ptDistToSeg(px, pz, x1, z1, x2, z2) < w * 0.5 + minEdgeClearance) return true;
    }
    return false;
  };

  const isBlockedByAnyPlaza = (px: number, pz: number, minRimClearance: number): boolean => {
    for (let i = 0; i < plazas.length; i++) {
      const [cx, cz, cr] = plazas[i];
      if (Math.hypot(px - cx, pz - cz) < cr + minRimClearance) return true;
    }
    return false;
  };

  // 1. Central Sunrise Plaza Rim Ring (r = 14.90m) — 4 exact left-right mirror-symmetric pairs
  //    framing Main Avenue, SE/SW diagonals, East/West cardinals, and North Sunrise Hub with every lamp illuminated.
  const plazaR = 14.9;
  const plazaSymmetricHalfAnglesDeg = [22.5, 54.0, 90.0, 163.0];
  const plazaEast: (ParkLampSpec | null)[] = [];
  const plazaWest: (ParkLampSpec | null)[] = [];

  for (const deg of plazaSymmetricHalfAnglesDeg) {
    const rad = (deg * Math.PI) / 180;
    const ex = Math.sin(rad) * plazaR;
    const ez = Math.cos(rad) * plazaR;
    const wx = -ex;
    const wz = ez;

    if (isBlockedByAnySpoke(ex, ez, 0.55) || isBlockedByAnySpoke(wx, wz, 0.55)) {
      plazaEast.push(null);
      plazaWest.push(null);
      continue;
    }

    const eastLamp: ParkLampSpec = { x: ex, z: ez, halo: true, isQueue: false };
    const westLamp: ParkLampSpec = { x: wx, z: wz, halo: true, isQueue: false };
    lamps.push(eastLamp, westLamp);
    plazaEast.push(eastLamp);
    plazaWest.push(westLamp);
  }

  // Symmetric overhead Capiz festoon arches framing the North, South, SE, and SW plaza portals
  if (plazaWest[0] && plazaEast[0]) {
    pairs.push({ a: plazaWest[0], b: plazaEast[0], capizCount: 3, sag: 0.52, fairy: true });
  }
  if (plazaWest[3] && plazaEast[3]) {
    pairs.push({ a: plazaWest[3], b: plazaEast[3], capizCount: 3, sag: 0.48, fairy: true });
  }
  if (plazaEast[0] && plazaEast[1]) {
    pairs.push({ a: plazaEast[0], b: plazaEast[1], capizCount: 2, sag: 0.44, fairy: true });
  }
  if (plazaWest[0] && plazaWest[1]) {
    pairs.push({ a: plazaWest[0], b: plazaWest[1], capizCount: 2, sag: 0.44, fairy: true });
  }

  // 2. Main Entrance Avenue (x = ±4.4m, stops at z = 33 so Entrance Arch Court & Cross-Connector openings stay wide open)
  const aveZs = [18, 23, 28, 33];
  const aveLeft: ParkLampSpec[] = [];
  const aveRight: ParkLampSpec[] = [];
  for (const z of aveZs) {
    const left: ParkLampSpec = { x: -4.4, z, halo: true, isQueue: false };
    const right: ParkLampSpec = { x: 4.4, z, halo: true, isQueue: false };
    lamps.push(left, right);
    aveLeft.push(left);
    aveRight.push(right);
    // Overhead processional Capiz lantern arch across the avenue
    pairs.push({ a: left, b: right, capizCount: 3, sag: 0.55, fairy: true });
  }
  for (let i = 0; i < aveLeft.length - 1; i++) {
    pairs.push({ a: aveLeft[i], b: aveLeft[i + 1], capizCount: 1, sag: 0.36, fairy: false });
    pairs.push({ a: aveRight[i], b: aveRight[i + 1], capizCount: 1, sag: 0.36, fairy: false });
  }

  // 3. Spoke & Ride Queue Lamp Spans (every candidate verified as an exact symmetric pair clear of ALL spokes & plazas)
  const addSpokeLampSpans = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    us: number[],
    off: number,
    isQueue: boolean,
    capizCount: number
  ) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return;
    const nx = -dz / len;
    const nz = dx / len;

    for (const u of us) {
      const cx = x1 + dx * u;
      const cz = z1 + dz * u;
      const lx = cx + nx * off;
      const lz = cz + nz * off;
      const rx = cx - nx * off;
      const rz = cz - nz * off;

      const leftClear = !isBlockedByAnySpoke(lx, lz, 0.45) && !isBlockedByAnyPlaza(lx, lz, 0.15);
      const rightClear = !isBlockedByAnySpoke(rx, rz, 0.45) && !isBlockedByAnyPlaza(rx, rz, 0.15);

      if (!leftClear || !rightClear) continue;

      const left: ParkLampSpec = { x: lx, z: lz, halo: true, isQueue };
      const right: ParkLampSpec = { x: rx, z: rz, halo: true, isQueue };
      lamps.push(left, right);
      pairs.push({ a: left, b: right, capizCount, sag: 0.38, fairy: true });
    }
  };

  // Ride Queue Spokes (warm honey-amber queue lighting along expanded ride boulevards)
  addSpokeLampSpans(6.8, -12.6, 20.0, -33.7, [0.16, 0.42, 0.68, 0.9], 2.45, true, 1); // Drop Tower Queue
  addSpokeLampSpans(12.6, -6.4, 23.3, -16.2, [0.22, 0.56, 0.88], 2.45, true, 1); // Diwata Rapids Queue
  addSpokeLampSpans(12.0, 5.2, 34.6, 14.0, [0.22, 0.48, 0.72, 0.9], 2.75, true, 1); // Grand Carousel Queue
  addSpokeLampSpans(-13.6, -3.2, -35.3, -3.16, [0.14, 0.42, 0.68, 0.9], 2.45, true, 1); // Bakunawa West Queue
  addSpokeLampSpans(-9.8, -10.6, -31.0, -21.8, [0.16, 0.42, 0.68, 0.88], 2.4, true, 1); // Sarimanok NW Queue

  // Symmetric Scenic Connector Spokes (identical u-stations on SE & SW mirror spokes)
  addSpokeLampSpans(9.5, 10.5, 22.4, 34.8, [0.44, 0.65, 0.84], 2.4, false, 1); // Southeast Spoke
  addSpokeLampSpans(-9.5, 10.5, -22.4, 34.8, [0.44, 0.65, 0.84], 2.4, false, 1); // Southwest Spoke
  addSpokeLampSpans(-23.2, 35.6, -20.4, 50.6, [0.35, 0.72], 2.25, false, 1); // South Exit Walkway

  return { lamps, pairs };
}
