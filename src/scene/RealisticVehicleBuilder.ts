import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/* ============================================================================
 *  REALISTIC PROCEDURAL VEHICLE DESIGN LIBRARY (12 DISTINCT DESIGNS)
 * ============================================================================
 *  Multi-part sculpted geometries for every vehicle type on Laguna streets &
 *  Tandang Mythos parking lots:
 *    Cars & Passenger:
 *      - sedan, hatchback, sports, suv, pickup, van
 *    Motorcycles (with optional helmeted rider for moving street traffic):
 *      - scooter, sportbike, cruiser
 *    Philippine Transit & Commercial:
 *      - jeepney, bus, truck
 *
 *  Coordinate Convention (local space):
 *    +Z = Front (headlights / nose)
 *    -Z = Rear (taillights / trunk)
 *    +Y = Up, with y = 0 flush at the bottom of the tires
 *    +X / -X = Symmetric vehicle width
 *
 *  Each prototype splits cleanly into 6 material channels (body paint, tinted
 *  glass, dark rubber/trim, brushed chrome/alloy, headlights, taillights) so
 *  dozens of live animated vehicles render in minimal instanced draw calls.
 * ========================================================================== */

export type VehicleDesignKind =
  | 'sedan'
  | 'hatchback'
  | 'sports'
  | 'suv'
  | 'pickup'
  | 'van'
  | 'jeepney'
  | 'bus'
  | 'truck'
  | 'scooter'
  | 'sportbike'
  | 'cruiser';

export const ALL_VEHICLE_KINDS: readonly VehicleDesignKind[] = [
  'sedan',
  'hatchback',
  'sports',
  'suv',
  'pickup',
  'van',
  'jeepney',
  'bus',
  'truck',
  'scooter',
  'sportbike',
  'cruiser',
] as const;

export interface VehicleDimensions {
  len: number;
  wid: number;
  height: number;
  frontZ: number;
  isMoto: boolean;
  beamWidth: number;
  beamLen: number;
}

export interface VehiclePrototype {
  kind: VehicleDesignKind;
  dims: VehicleDimensions;
  bodyGeo: THREE.BufferGeometry;
  glassGeo: THREE.BufferGeometry;
  trimGeo: THREE.BufferGeometry;
  chromeGeo: THREE.BufferGeometry;
  headlightGeo: THREE.BufferGeometry;
  taillightGeo: THREE.BufferGeometry;
}

export interface VehicleMaterialSet {
  bodyMat: THREE.MeshPhysicalMaterial;
  glassMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
  chromeMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshBasicMaterial;
  taillightMat: THREE.MeshBasicMaterial;
  lightsMat: THREE.MeshBasicMaterial;
}

export const VEHICLE_DIMENSIONS: Record<VehicleDesignKind, VehicleDimensions> = {
  sedan: { len: 4.46, wid: 1.84, height: 1.44, frontZ: 2.23, isMoto: false, beamWidth: 2.15, beamLen: 6.4 },
  hatchback: { len: 3.84, wid: 1.76, height: 1.48, frontZ: 1.92, isMoto: false, beamWidth: 2.0, beamLen: 5.8 },
  sports: { len: 4.52, wid: 1.96, height: 1.24, frontZ: 2.26, isMoto: false, beamWidth: 2.3, beamLen: 7.2 },
  suv: { len: 4.78, wid: 2.02, height: 1.8, frontZ: 2.39, isMoto: false, beamWidth: 2.35, beamLen: 6.8 },
  pickup: { len: 5.22, wid: 2.04, height: 1.84, frontZ: 2.61, isMoto: false, beamWidth: 2.4, beamLen: 6.8 },
  van: { len: 5.02, wid: 1.98, height: 2.0, frontZ: 2.51, isMoto: false, beamWidth: 2.28, beamLen: 6.4 },
  jeepney: { len: 5.56, wid: 1.96, height: 2.18, frontZ: 2.78, isMoto: false, beamWidth: 2.24, beamLen: 6.0 },
  bus: { len: 10.2, wid: 2.52, height: 3.16, frontZ: 5.1, isMoto: false, beamWidth: 2.95, beamLen: 8.2 },
  truck: { len: 7.42, wid: 2.38, height: 2.96, frontZ: 3.71, isMoto: false, beamWidth: 2.75, beamLen: 7.4 },
  scooter: { len: 1.96, wid: 0.76, height: 1.24, frontZ: 0.98, isMoto: true, beamWidth: 1.05, beamLen: 4.6 },
  sportbike: { len: 2.12, wid: 0.78, height: 1.18, frontZ: 1.06, isMoto: true, beamWidth: 1.15, beamLen: 5.4 },
  cruiser: { len: 2.34, wid: 0.88, height: 1.24, frontZ: 1.17, isMoto: true, beamWidth: 1.2, beamLen: 5.2 },
};

/* ----------------------------------------------------------------------------
 *  GEOMETRY BUILDER HELPERS
 * -------------------------------------------------------------------------- */

interface PartBuckets {
  body: THREE.BufferGeometry[];
  glass: THREE.BufferGeometry[];
  trim: THREE.BufferGeometry[];
  chrome: THREE.BufferGeometry[];
  headlight: THREE.BufferGeometry[];
  taillight: THREE.BufferGeometry[];
}

function createEmptyBuckets(): PartBuckets {
  return { body: [], glass: [], trim: [], chrome: [], headlight: [], taillight: [] };
}

/** Normalize attribute layout (position + normal, non-indexed) and merge cleanly. */
function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 0) {
    // Degenerate zero-size fallback triangle so InstancedMesh always binds valid buffers
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    return g;
  }

  const normalized: THREE.BufferGeometry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const src = parts[i];
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    // Strip optional uv/tangent attributes so ExtrudeGeometry, BoxGeometry & CylinderGeometry merge identically
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal') {
        g.deleteAttribute(key);
      }
    }
    normalized.push(g);
    src.dispose();
  }

  const merged = mergeGeometries(normalized, false);
  normalized.forEach((g) => g.dispose());
  if (!merged) {
    throw new Error('RealisticVehicleBuilder: mergeGeometries failed');
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Extrude a side-view silhouette defined as [z, y] pairs (+Z = front, +Y = up)
 * symmetrically across width along X, with optional beveled edges.
 */
function extrudeSideProfile(
  pts: [number, number][],
  totalWidth: number,
  bevelSize = 0.05,
  bevelThickness = 0.05,
  bevelSegments = 1
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const innerDepth = Math.max(0.04, totalWidth - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: bevelSize > 0 && bevelThickness > 0,
    bevelSize,
    bevelThickness,
    bevelSegments,
    curveSegments: 4,
  });
  // Center extrusion around Z = 0, then rotate -90° around Y so:
  //   shape X -> +Z (front), shape Y -> +Y (up), extrusion Z -> symmetric X (width)
  geo.translate(0, 0, -innerDepth * 0.5);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

function addBox(
  bucket: THREE.BufferGeometry[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0
) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  g.translate(x, y, z);
  bucket.push(g);
}

function addCyl(
  bucket: THREE.BufferGeometry[],
  rTop: number,
  rBot: number,
  len: number,
  radialSegs: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0
) {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, radialSegs);
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  g.translate(x, y, z);
  bucket.push(g);
}

function addSphere(
  bucket: THREE.BufferGeometry[],
  r: number,
  wSeg: number,
  hSeg: number,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1
) {
  const g = new THREE.SphereGeometry(r, wSeg, hSeg);
  if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
  g.translate(x, y, z);
  bucket.push(g);
}

/** Add a pair of grounded rubber tires + alloy rims on an axle at z = axleZ. */
function addCarAxle(
  b: PartBuckets,
  axleZ: number,
  trackHalfW: number,
  radius: number,
  tireW: number,
  rimScale = 0.6
) {
  for (const side of [-1, 1]) {
    const wx = side * trackHalfW;
    // Rubber tire touching y = 0 at its bottom edge
    addCyl(b.trim, radius, radius, tireW, 12, wx, radius, axleZ, 0, 0, Math.PI / 2);
    // Brushed metallic alloy wheel rim face
    addCyl(
      b.chrome,
      radius * rimScale,
      radius * rimScale,
      tireW + 0.024,
      10,
      wx,
      radius,
      axleZ,
      0,
      0,
      Math.PI / 2
    );
    // Center lug cap
    addCyl(
      b.trim,
      radius * 0.19,
      radius * 0.19,
      tireW + 0.036,
      6,
      wx,
      radius,
      axleZ,
      0,
      0,
      Math.PI / 2
    );
  }
}

/** Add a pair of aerodynamic side mirrors flanking the A-pillars. */
function addSideMirrors(b: PartBuckets, xOut: number, y: number, z: number) {
  for (const s of [-1, 1]) {
    addBox(b.trim, 0.14, 0.09, 0.12, s * xOut, y, z);
  }
}

/** Add front & rear paired lamps symmetrically across X. */
function addCarLamps(
  b: PartBuckets,
  frontZ: number,
  rearZ: number,
  headX: number,
  headY: number,
  headW: number,
  headH: number,
  tailX: number,
  tailY: number,
  tailW: number,
  tailH: number
) {
  for (const s of [-1, 1]) {
    addBox(b.headlight, headW, headH, 0.09, s * headX, headY, frontZ);
    addBox(b.taillight, tailW, tailH, 0.09, s * tailX, tailY, rearZ);
  }
}

/** Add a sculpted single motorcycle wheel (rubber tire + metallic rim + brake hub). */
function addMotoWheel(b: PartBuckets, axleZ: number, radius: number, tireW: number) {
  addCyl(b.trim, radius, radius, tireW, 14, 0, radius, axleZ, 0, 0, Math.PI / 2);
  addCyl(b.chrome, radius * 0.64, radius * 0.64, tireW + 0.018, 10, 0, radius, axleZ, 0, 0, Math.PI / 2);
  addCyl(b.trim, radius * 0.34, radius * 0.34, tireW + 0.028, 8, 0, radius, axleZ, 0, 0, Math.PI / 2);
}

/**
 * Add a stylized helmeted motorcycle rider matching the bike's posture
 * ('upright' for scooters, 'tucked' for sportbikes, 'laidback' for cruisers).
 */
function addMotoRider(
  b: PartBuckets,
  posture: 'upright' | 'tucked' | 'laidback',
  seatY: number,
  seatZ: number,
  barY: number,
  barZ: number,
  barHalfW: number
) {
  const leanRad = posture === 'tucked' ? 0.58 : posture === 'laidback' ? -0.1 : 0.14;
  const torsoLen = 0.48;
  const hipY = seatY + 0.09;
  const hipZ = seatZ;

  // Pelvis / rider seat base
  addBox(b.trim, 0.34, 0.14, 0.24, 0, hipY, hipZ);

  // Rider jacket torso leaning forward/upright
  const shY = hipY + Math.cos(leanRad) * torsoLen;
  const shZ = hipZ + Math.sin(leanRad) * torsoLen;
  const midY = (hipY + shY) * 0.5;
  const midZ = (hipZ + shZ) * 0.5;
  addBox(b.trim, 0.38, torsoLen, 0.22, 0, midY, midZ, leanRad, 0, 0);

  // Safety helmet (painted shell matching/accenting bike + dark reflective visor)
  const headY = shY + 0.16;
  const headZ = shZ + (posture === 'tucked' ? 0.09 : 0.02);
  addSphere(b.body, 0.135, 10, 8, 0, headY, headZ, 0.94, 1.0, 1.12);
  addBox(b.glass, 0.2, 0.09, 0.11, 0, headY + 0.01, headZ + 0.095, 0.12, 0, 0);

  // Arms reaching smoothly from shoulders to handlebar grips
  for (const s of [-1, 1]) {
    const sx = s * 0.2;
    const gx = s * barHalfW;
    const dx = gx - sx;
    const dy = barY - (shY - 0.05);
    const dz = barZ - shZ;
    const armLen = Math.hypot(dx, dy, dz);
    const armG = new THREE.CylinderGeometry(0.042, 0.036, armLen, 6);
    const dir = new THREE.Vector3(dx, dy, dz).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    armG.applyQuaternion(q);
    armG.translate((sx + gx) * 0.5, (shY - 0.05 + barY) * 0.5, (shZ + barZ) * 0.5);
    b.trim.push(armG);

    // Legs bent down toward footpegs / footboard
    const kneeZ = posture === 'laidback' ? hipZ + 0.34 : posture === 'tucked' ? hipZ + 0.18 : hipZ + 0.26;
    const kneeY = hipY - 0.16;
    const footZ = posture === 'laidback' ? hipZ + 0.52 : posture === 'tucked' ? hipZ - 0.06 : hipZ + 0.24;
    const footY = 0.28;

    // Thigh
    const tDir = new THREE.Vector3(s * 0.04, kneeY - hipY, kneeZ - hipZ);
    const tLen = tDir.length();
    const thigh = new THREE.CylinderGeometry(0.062, 0.052, tLen, 6);
    thigh.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tDir.normalize()));
    thigh.translate(s * 0.17, (hipY + kneeY) * 0.5, (hipZ + kneeZ) * 0.5);
    b.trim.push(thigh);

    // Shin + boot
    const sDir = new THREE.Vector3(0, footY - kneeY, footZ - kneeZ);
    const sLen = sDir.length();
    const shin = new THREE.CylinderGeometry(0.05, 0.042, sLen, 6);
    shin.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), sDir.normalize()));
    shin.translate(s * 0.18, (kneeY + footY) * 0.5, (kneeZ + footZ) * 0.5);
    b.trim.push(shin);
  }
}

/* ----------------------------------------------------------------------------
 *  12 INDIVIDUAL SCULPTED VEHICLE CONSTRUCTORS
 * -------------------------------------------------------------------------- */

function buildSedan(b: PartBuckets) {
  // Sculpted 3-box executive sedan silhouette (hood, cabin, trunk)
  b.body.push(
    extrudeSideProfile(
      [
        [-2.18, 0.3],
        [2.18, 0.3],
        [2.21, 0.62],
        [2.05, 0.84],
        [1.08, 0.92],
        [0.48, 1.4],
        [-0.74, 1.41],
        [-1.46, 0.96],
        [-2.12, 0.91],
        [-2.2, 0.62],
      ],
      1.78,
      0.045,
      0.045,
      1
    )
  );
  // Tinted greenhouse wrap (slightly narrower & proud along windshield/side glass)
  b.glass.push(
    extrudeSideProfile(
      [
        [1.0, 0.93],
        [0.44, 1.37],
        [-0.7, 1.38],
        [-1.38, 0.96],
      ],
      1.82,
      0.015,
      0.015,
      1
    )
  );
  // Roof cap slightly above glass to frame window pillars cleanly
  addBox(b.body, 1.42, 0.07, 1.24, 0, 1.4, -0.14);
  // Front & rear dark bumpers + radiator grille
  addBox(b.trim, 1.82, 0.19, 0.16, 0, 0.34, 2.16);
  addBox(b.trim, 1.82, 0.19, 0.16, 0, 0.34, -2.15);
  addBox(b.trim, 0.92, 0.24, 0.08, 0, 0.6, 2.19);
  addBox(b.chrome, 0.96, 0.06, 0.09, 0, 0.66, 2.2);
  addBox(b.chrome, 0.88, 0.04, 0.06, 0, 0.84, -2.17);
  addSideMirrors(b, 0.97, 0.99, 0.62);
  addCarAxle(b, 1.36, 0.86, 0.33, 0.22);
  addCarAxle(b, -1.34, 0.86, 0.33, 0.22);
  addCarLamps(b, 2.19, -2.18, 0.65, 0.68, 0.34, 0.14, 0.64, 0.78, 0.36, 0.14);
}

function buildHatchback(b: PartBuckets) {
  // Compact urban hatchback with steep rear liftgate & roof spoiler
  b.body.push(
    extrudeSideProfile(
      [
        [-1.88, 0.29],
        [1.86, 0.29],
        [1.9, 0.58],
        [1.76, 0.84],
        [0.96, 0.93],
        [0.44, 1.45],
        [-1.24, 1.44],
        [-1.78, 0.98],
        [-1.9, 0.58],
      ],
      1.7,
      0.045,
      0.045,
      1
    )
  );
  b.glass.push(
    extrudeSideProfile(
      [
        [0.88, 0.94],
        [0.4, 1.41],
        [-1.18, 1.4],
        [-1.7, 0.98],
      ],
      1.74,
      0.015,
      0.015,
      1
    )
  );
  addBox(b.body, 1.36, 0.07, 1.62, 0, 1.44, -0.4);
  // Compact sporty rear hatch spoiler
  addBox(b.trim, 1.44, 0.06, 0.24, 0, 1.45, -1.36, 0.12, 0, 0);
  addBox(b.trim, 1.74, 0.18, 0.16, 0, 0.33, 1.84);
  addBox(b.trim, 1.74, 0.18, 0.16, 0, 0.33, -1.84);
  addBox(b.trim, 0.84, 0.22, 0.08, 0, 0.56, 1.88);
  addBox(b.chrome, 0.78, 0.05, 0.08, 0, 0.64, 1.89);
  addSideMirrors(b, 0.93, 1.0, 0.52);
  addCarAxle(b, 1.2, 0.82, 0.31, 0.2);
  addCarAxle(b, -1.2, 0.82, 0.31, 0.2);
  addCarLamps(b, 1.88, -1.87, 0.6, 0.68, 0.32, 0.15, 0.62, 0.86, 0.26, 0.24);
}

function buildSportsCar(b: PartBuckets) {
  // Low-slung fastback coupe with aggressive wedge nose & rear aero wing
  b.body.push(
    extrudeSideProfile(
      [
        [-2.2, 0.24],
        [2.2, 0.24],
        [2.25, 0.48],
        [1.98, 0.7],
        [0.92, 0.78],
        [0.24, 1.18],
        [-0.78, 1.19],
        [-1.82, 0.84],
        [-2.22, 0.78],
        [-2.24, 0.44],
      ],
      1.92,
      0.045,
      0.045,
      1
    )
  );
  b.glass.push(
    extrudeSideProfile(
      [
        [0.84, 0.79],
        [0.2, 1.16],
        [-0.74, 1.16],
        [-1.68, 0.84],
      ],
      1.86,
      0.015,
      0.015,
      1
    )
  );
  addBox(b.body, 1.38, 0.06, 1.08, 0, 1.19, -0.28);
  // Front carbon splitter & rear diffuser
  addBox(b.trim, 1.94, 0.08, 0.28, 0, 0.22, 2.16);
  addBox(b.trim, 1.9, 0.18, 0.2, 0, 0.28, -2.18);
  // Elevated rear wing spoiler on twin struts
  addBox(b.trim, 1.84, 0.06, 0.28, 0, 1.06, -2.06, 0.14, 0, 0);
  for (const s of [-0.56, 0.56]) {
    addBox(b.trim, 0.06, 0.26, 0.14, s, 0.92, -2.04);
    // Dual chrome exhaust tips
    addCyl(b.chrome, 0.055, 0.055, 0.22, 8, s * 0.9, 0.29, -2.24, Math.PI / 2, 0, 0);
  }
  addSideMirrors(b, 1.02, 0.84, 0.42);
  addCarAxle(b, 1.38, 0.92, 0.33, 0.25, 0.66);
  addCarAxle(b, -1.36, 0.94, 0.34, 0.27, 0.66);
  // Sleek razor LED headlamps + full-width ruby rear light bar
  for (const s of [-1, 1]) {
    addBox(b.headlight, 0.42, 0.09, 0.08, s * 0.66, 0.58, 2.22);
  }
  addBox(b.taillight, 1.66, 0.1, 0.08, 0, 0.72, -2.22);
}

function buildSUV(b: PartBuckets) {
  // Commanding 7-seater SUV (Montero / Fortuner style) with roof rails & high clearance
  b.body.push(
    extrudeSideProfile(
      [
        [-2.34, 0.4],
        [2.34, 0.4],
        [2.38, 0.82],
        [2.24, 1.08],
        [1.18, 1.14],
        [0.64, 1.72],
        [-1.88, 1.72],
        [-2.28, 1.14],
        [-2.36, 0.76],
      ],
      1.96,
      0.05,
      0.05,
      1
    )
  );
  b.glass.push(
    extrudeSideProfile(
      [
        [1.12, 1.15],
        [0.6, 1.68],
        [-1.84, 1.68],
        [-2.22, 1.15],
      ],
      2.0,
      0.015,
      0.015,
      1
    )
  );
  addBox(b.body, 1.64, 0.08, 2.52, 0, 1.73, -0.62);
  // Roof luggage rails + bold chrome front grille + skid plates
  for (const s of [-0.72, 0.72]) {
    addBox(b.chrome, 0.07, 0.08, 2.1, s, 1.8, -0.65);
  }
  addBox(b.trim, 2.0, 0.24, 0.2, 0, 0.46, 2.31);
  addBox(b.trim, 2.0, 0.24, 0.2, 0, 0.46, -2.31);
  addBox(b.chrome, 1.14, 0.28, 0.08, 0, 0.86, 2.36);
  addBox(b.trim, 1.06, 0.2, 0.06, 0, 0.86, 2.38);
  // Running boards along side sills
  for (const s of [-0.98, 0.98]) {
    addBox(b.trim, 0.14, 0.08, 2.1, s, 0.36, 0);
  }
  addSideMirrors(b, 1.08, 1.24, 0.78);
  addCarAxle(b, 1.48, 0.94, 0.38, 0.26);
  addCarAxle(b, -1.46, 0.94, 0.38, 0.26);
  addCarLamps(b, 2.37, -2.35, 0.72, 0.9, 0.36, 0.18, 0.74, 1.04, 0.3, 0.26);
}

function buildPickup(b: PartBuckets) {
  // Double-Cab 4x4 Pickup Truck with open cargo bed, matte bed liner & chrome roll-bar
  // Lower body running full length + tall front hood + double-cab greenhouse
  b.body.push(
    extrudeSideProfile(
      [
        [-2.58, 0.42],
        [2.56, 0.42],
        [2.6, 0.86],
        [2.48, 1.12],
        [1.42, 1.16],
        [0.92, 1.76],
        [-0.46, 1.76],
        [-0.56, 1.14],
        [-2.58, 1.14],
      ],
      1.98,
      0.05,
      0.05,
      1
    )
  );
  // Double-cab glass band
  b.glass.push(
    extrudeSideProfile(
      [
        [1.36, 1.17],
        [0.88, 1.72],
        [-0.42, 1.72],
        [-0.5, 1.17],
      ],
      2.02,
      0.015,
      0.015,
      1
    )
  );
  addBox(b.body, 1.66, 0.08, 1.4, 0, 1.77, 0.22);

  // Recessed matte dark cargo bed liner + tailgate cap
  addBox(b.trim, 1.72, 0.09, 1.9, 0, 1.13, -1.56);
  // Chrome tubular sports roll-bar mounted behind rear cab window
  for (const s of [-0.78, 0.78]) {
    addCyl(b.chrome, 0.045, 0.045, 0.62, 8, s, 1.46, -0.68);
    addCyl(b.chrome, 0.042, 0.042, 0.78, 8, s, 1.4, -1.04, -0.78, 0, 0);
  }
  addCyl(b.chrome, 0.045, 0.045, 1.6, 8, 0, 1.76, -0.68, 0, 0, Math.PI / 2);

  // Bold chrome front bullbar & bumper
  addBox(b.trim, 2.02, 0.24, 0.22, 0, 0.48, 2.52);
  addBox(b.trim, 2.02, 0.22, 0.18, 0, 0.48, -2.54);
  addCyl(b.chrome, 0.045, 0.045, 1.48, 8, 0, 0.88, 2.62, 0, 0, Math.PI / 2);
  addCyl(b.chrome, 0.045, 0.045, 1.48, 8, 0, 0.58, 2.62, 0, 0, Math.PI / 2);
  for (const s of [-0.46, 0.46]) {
    addCyl(b.chrome, 0.042, 0.042, 0.46, 8, s, 0.72, 2.62);
  }
  addSideMirrors(b, 1.1, 1.28, 1.06);
  addCarAxle(b, 1.68, 0.96, 0.4, 0.27);
  addCarAxle(b, -1.52, 0.96, 0.4, 0.27);
  addCarLamps(b, 2.59, -2.58, 0.74, 0.94, 0.34, 0.18, 0.84, 0.94, 0.2, 0.34);
}

function buildVan(b: PartBuckets) {
  // Philippine UV Express / HiAce Commuter High-Roof Minivan
  b.body.push(
    extrudeSideProfile(
      [
        [-2.46, 0.34],
        [2.44, 0.34],
        [2.5, 0.78],
        [2.38, 1.12],
        [1.82, 1.94],
        [-2.28, 1.94],
        [-2.48, 1.18],
        [-2.48, 0.64],
      ],
      1.92,
      0.05,
      0.05,
      1
    )
  );
  // Long wrap-around panoramic commuter windows
  b.glass.push(
    extrudeSideProfile(
      [
        [2.34, 1.13],
        [1.8, 1.86],
        [-2.22, 1.86],
        [-2.42, 1.14],
      ],
      1.96,
      0.015,
      0.015,
      1
    )
  );
  addBox(b.body, 1.68, 0.08, 4.14, 0, 1.95, -0.24);
  // Bumpers + chrome horizontal grille slats
  addBox(b.trim, 1.96, 0.22, 0.18, 0, 0.4, 2.44);
  addBox(b.trim, 1.96, 0.22, 0.18, 0, 0.4, -2.44);
  addBox(b.chrome, 1.18, 0.24, 0.08, 0, 0.78, 2.48);
  addBox(b.trim, 1.1, 0.14, 0.06, 0, 0.78, 2.5);
  addSideMirrors(b, 1.07, 1.32, 1.94);
  addCarAxle(b, 1.56, 0.91, 0.35, 0.23);
  addCarAxle(b, -1.48, 0.91, 0.35, 0.23);
  addCarLamps(b, 2.49, -2.48, 0.72, 0.84, 0.34, 0.18, 0.8, 1.02, 0.22, 0.38);
}

function buildJeepney(b: PartBuckets) {
  // Iconic Philippine Jeepney: colorful side hull, stainless-steel nose, bright white/chrome roof canopy & roof rail!
  // Painted lower rear passenger hull
  b.body.push(
    extrudeSideProfile(
      [
        [-2.74, 0.4],
        [1.26, 0.4],
        [1.26, 1.24],
        [-2.74, 1.24],
      ],
      1.9,
      0.04,
      0.04,
      1
    )
  );
  // Iconic stainless-steel front engine hood & sloped cowling
  b.chrome.push(
    extrudeSideProfile(
      [
        [1.2, 0.42],
        [2.72, 0.42],
        [2.74, 1.12],
        [2.46, 1.26],
        [1.2, 1.3],
      ],
      1.66,
      0.04,
      0.04,
      1
    )
  );
  // Iconic raised white/silver passenger roof canopy + forward visor brow
  b.chrome.push(
    extrudeSideProfile(
      [
        [-2.76, 1.94],
        [1.58, 1.94],
        [1.42, 2.12],
        [-2.68, 2.12],
      ],
      1.92,
      0.03,
      0.03,
      1
    )
  );
  // Dark interior / open-sided passenger window band + angled split front windshield
  addBox(b.glass, 1.84, 0.72, 3.86, 0, 1.6, -0.72);
  addBox(b.glass, 1.64, 0.66, 0.12, 0, 1.62, 1.26, -0.18, 0, 0);
  // Corner roof support pillars
  for (const s of [-0.88, 0.88]) {
    for (const pz of [1.14, -0.72, -2.66]) {
      addBox(b.body, 0.1, 0.78, 0.1, s, 1.6, pz);
    }
    // Roof luggage rails
    addCyl(b.chrome, 0.028, 0.028, 3.8, 6, s * 0.86, 2.18, -0.68, Math.PI / 2, 0, 0);
  }
  // Heavy twin chrome front bumper bars + grille + iconic hood ornament!
  addBox(b.chrome, 1.98, 0.14, 0.18, 0, 0.48, 2.76);
  addBox(b.chrome, 1.76, 0.1, 0.12, 0, 0.7, 2.77);
  addBox(b.trim, 0.96, 0.42, 0.08, 0, 0.88, 2.72);
  addBox(b.chrome, 0.1, 0.24, 0.26, 0, 1.36, 2.48); // Hood ornament
  // Rear boarding bumper step
  addBox(b.trim, 1.56, 0.12, 0.26, 0, 0.36, -2.76);
  addCarAxle(b, 1.76, 0.9, 0.37, 0.24);
  addCarAxle(b, -1.66, 0.9, 0.37, 0.24);
  // Classic round front headlights + twin rear ruby taillights
  for (const s of [-0.62, 0.62]) {
    addCyl(b.headlight, 0.12, 0.12, 0.08, 10, s, 0.92, 2.75, Math.PI / 2, 0, 0);
    addBox(b.taillight, 0.24, 0.14, 0.08, s * 1.28, 0.88, -2.76);
  }
}

function buildBus(b: PartBuckets) {
  // Full-size Philippine Provincial Aircon Tour Bus (JAC Liner / DLTB Coach)
  b.body.push(
    extrudeSideProfile(
      [
        [-5.02, 0.44],
        [4.96, 0.44],
        [5.08, 0.92],
        [5.02, 2.66],
        [4.74, 3.04],
        [-4.88, 3.04],
        [-5.06, 2.76],
        [-5.06, 0.88],
      ],
      2.46,
      0.06,
      0.06,
      1
    )
  );
  // Tall panoramic tinted coach window belt + tall front destination windshield
  addBox(b.glass, 2.51, 1.18, 9.56, 0, 2.16, 0.04);
  addBox(b.glass, 2.26, 1.56, 0.16, 0, 2.02, 5.02, -0.06, 0, 0);
  // Roof A/C condenser pod
  addBox(b.chrome, 1.56, 0.22, 3.2, 0, 3.12, -0.2);
  // Front & rear bumpers + side luggage bay trim line
  addBox(b.trim, 2.5, 0.32, 0.22, 0, 0.56, 5.04);
  addBox(b.trim, 2.5, 0.32, 0.22, 0, 0.56, -5.02);
  addBox(b.chrome, 1.42, 0.18, 0.08, 0, 0.92, 5.08);
  // Long bus rabbit-ear side mirrors
  for (const s of [-1, 1]) {
    addBox(b.trim, 0.14, 0.34, 0.12, s * 1.36, 2.15, 5.02);
  }
  // 6 wheels: single front axle + tandem rear axle
  addCarAxle(b, 3.25, 1.18, 0.46, 0.28, 0.62);
  addCarAxle(b, -2.35, 1.18, 0.46, 0.28, 0.62);
  addCarAxle(b, -3.55, 1.18, 0.46, 0.28, 0.62);
  addCarLamps(b, 5.08, -5.06, 0.94, 0.88, 0.42, 0.18, 0.96, 1.12, 0.26, 0.46);
  // Upper front destination glow & rear high clearance markers
  addBox(b.headlight, 1.5, 0.18, 0.08, 0, 2.86, 5.0);
  for (const s of [-0.95, 0.95]) {
    addBox(b.taillight, 0.18, 0.12, 0.08, s, 2.92, -5.04);
  }
}

function buildTruck(b: PartBuckets) {
  // Cab-over-Engine Box Freight Delivery Truck (Painted forward cab + bright cargo box)
  // Forward painted cab
  b.body.push(
    extrudeSideProfile(
      [
        [1.58, 0.48],
        [3.64, 0.48],
        [3.7, 1.24],
        [3.48, 2.28],
        [1.64, 2.34],
      ],
      2.18,
      0.05,
      0.05,
      1
    )
  );
  // Cab windshield & side door windows
  addBox(b.glass, 1.98, 0.78, 0.14, 0, 1.82, 3.6, -0.14, 0, 0);
  addBox(b.glass, 2.22, 0.72, 1.12, 0, 1.82, 2.68);
  // Heavy chassis rail linking cab to cargo box
  addBox(b.trim, 1.68, 0.28, 6.2, 0, 0.62, -0.1);
  // Tall clean light-metallic corrugated cargo box
  addBox(b.chrome, 2.36, 2.1, 5.05, 0, 1.88, -1.12);
  // Cargo box roof & corner framing trim
  addBox(b.trim, 2.4, 0.1, 5.1, 0, 0.86, -1.12);
  // Front chrome bumper, grille & rear steel underride guard
  addBox(b.chrome, 2.26, 0.28, 0.2, 0, 0.56, 3.64);
  addBox(b.trim, 1.32, 0.36, 0.08, 0, 1.06, 3.68);
  addBox(b.trim, 2.12, 0.16, 0.16, 0, 0.54, -3.66);
  addSideMirrors(b, 1.24, 1.78, 3.42);
  addCarAxle(b, 2.52, 1.06, 0.44, 0.28);
  addCarAxle(b, -2.05, 1.1, 0.44, 0.3);
  addCarLamps(b, 3.69, -3.68, 0.84, 0.88, 0.34, 0.18, 0.88, 0.84, 0.38, 0.16);
  for (const s of [-1.02, 1.02]) {
    addBox(b.taillight, 0.16, 0.12, 0.08, s, 2.86, -3.65);
  }
}

function buildScooter(b: PartBuckets, includeRider: boolean) {
  // Philippine Commuter Scooter / Underbone (NMAX / Honda Click silhouette)
  // Compact 14" front & rear wheels
  addMotoWheel(b, 0.66, 0.27, 0.13);
  addMotoWheel(b, -0.66, 0.27, 0.15);

  // Sculpted front leg-shield fairing & rear side bodywork (painted!)
  b.body.push(
    extrudeSideProfile(
      [
        [-0.86, 0.52],
        [0.12, 0.32],
        [0.54, 0.34],
        [0.72, 0.92],
        [0.44, 1.06],
        [0.32, 0.48],
        [-0.12, 0.48],
        [-0.24, 0.72],
        [-0.88, 0.74],
      ],
      0.48,
      0.03,
      0.03,
      1
    )
  );
  // Front fender & steering cowl
  addBox(b.body, 0.22, 0.12, 0.38, 0, 0.54, 0.68, -0.25, 0, 0);
  addBox(b.body, 0.38, 0.2, 0.24, 0, 1.08, 0.52, -0.2, 0, 0);
  // Smoked mini windscreen
  addBox(b.glass, 0.32, 0.22, 0.05, 0, 1.2, 0.58, -0.35, 0, 0);
  // Step-through footboard, twin saddle, handlebars & rear top-box rack
  addBox(b.trim, 0.46, 0.07, 0.52, 0, 0.36, 0.12);
  addBox(b.trim, 0.36, 0.13, 0.76, 0, 0.78, -0.34);
  addCyl(b.trim, 0.025, 0.025, 0.74, 6, 0, 1.08, 0.44, 0, 0, Math.PI / 2);
  // Compact commuter top-box / delivery tail case mounted behind saddle
  addBox(b.trim, 0.38, 0.28, 0.36, 0, 0.96, -0.82);
  // Front forks & right-side chrome muffler
  for (const s of [-0.09, 0.09]) {
    addCyl(b.chrome, 0.022, 0.022, 0.52, 6, s, 0.52, 0.6, 0.28, 0, 0);
  }
  addCyl(b.chrome, 0.052, 0.044, 0.58, 8, -0.18, 0.36, -0.5, Math.PI / 2 - 0.18, 0, 0);
  // Single crisp LED headlight + rear ruby taillight
  addBox(b.headlight, 0.22, 0.14, 0.08, 0, 0.94, 0.72);
  addBox(b.taillight, 0.2, 0.11, 0.07, 0, 0.74, -0.92);

  if (includeRider) {
    addMotoRider(b, 'upright', 0.84, -0.24, 1.08, 0.44, 0.32);
  }
}

function buildSportbike(b: PartBuckets, includeRider: boolean) {
  // Aerodynamic Full-Fairing Sport Motorcycle (R3 / Ninja style)
  addMotoWheel(b, 0.72, 0.31, 0.14);
  addMotoWheel(b, -0.72, 0.32, 0.2);

  // Full sculpted aerodynamic fairing, muscular tank & upswept sharp tail
  b.body.push(
    extrudeSideProfile(
      [
        [-0.98, 0.82],
        [-0.44, 0.68],
        [-0.22, 0.42],
        [0.44, 0.38],
        [0.98, 0.78],
        [0.64, 1.02],
        [0.24, 0.98],
        [-0.12, 0.78],
        [-0.56, 0.84],
        [-1.02, 0.96],
      ],
      0.46,
      0.03,
      0.03,
      1
    )
  );
  // Aerodynamic tinted bubble windscreen
  addBox(b.glass, 0.34, 0.28, 0.34, 0, 1.06, 0.66, -0.68, 0, 0);
  // Inverted gold/chrome front forks, clip-on bars, engine & upswept chrome exhaust
  for (const s of [-0.1, 0.1]) {
    addCyl(b.chrome, 0.026, 0.024, 0.64, 6, s, 0.58, 0.6, 0.38, 0, 0);
  }
  addBox(b.trim, 0.32, 0.32, 0.48, 0, 0.48, 0.04);
  addBox(b.trim, 0.3, 0.08, 0.46, 0, 0.8, -0.28);
  addCyl(b.trim, 0.022, 0.022, 0.68, 6, 0, 0.96, 0.48, 0, 0, Math.PI / 2);
  addCyl(b.chrome, 0.056, 0.042, 0.64, 8, -0.2, 0.48, -0.58, Math.PI / 2 - 0.36, 0, 0);
  // Dual aggressive twin-eye LED headlights + razor tail lamp
  for (const s of [-0.1, 0.1]) {
    addBox(b.headlight, 0.14, 0.08, 0.08, s, 0.82, 0.98);
  }
  addBox(b.taillight, 0.18, 0.07, 0.08, 0, 0.9, -1.03);

  if (includeRider) {
    addMotoRider(b, 'tucked', 0.84, -0.32, 0.96, 0.48, 0.31);
  }
}

function buildCruiser(b: PartBuckets, includeRider: boolean) {
  // Classic Touring / Expressway Big-Bike Cruiser (longer raked stance, twin chrome pipes, saddlebags)
  addMotoWheel(b, 0.82, 0.33, 0.15);
  addMotoWheel(b, -0.78, 0.32, 0.21);

  // Teardrop painted fuel tank + deep front & rear fenders
  b.body.push(
    extrudeSideProfile(
      [
        [-0.08, 0.74],
        [0.48, 0.86],
        [0.36, 1.02],
        [-0.04, 0.94],
      ],
      0.42,
      0.04,
      0.04,
      1
    )
  );
  addBox(b.body, 0.24, 0.14, 0.56, 0, 0.6, 0.82, -0.22, 0, 0);
  addBox(b.body, 0.3, 0.18, 0.68, 0, 0.62, -0.78, 0.24, 0, 0);

  // Exposed dark V-twin engine block + low contoured bucket saddle + twin touring saddlebags
  addBox(b.trim, 0.36, 0.38, 0.54, 0, 0.48, 0.08);
  addBox(b.trim, 0.38, 0.14, 0.62, 0, 0.72, -0.34);
  for (const s of [-0.3, 0.3]) {
    addBox(b.trim, 0.2, 0.32, 0.48, s, 0.58, -0.74);
  }

  // Long raked chrome front forks + wide swept chrome handlebars + twin chrome exhaust pipes
  for (const s of [-0.11, 0.11]) {
    addCyl(b.chrome, 0.026, 0.026, 0.82, 6, s, 0.66, 0.66, 0.46, 0, 0);
    addCyl(b.chrome, 0.048, 0.048, 1.05, 8, s * 2.1, 0.32, -0.38, Math.PI / 2, 0, 0);
  }
  addCyl(b.chrome, 0.024, 0.024, 0.86, 6, 0, 1.12, 0.42, 0, 0, Math.PI / 2);
  // Classic clear touring flyscreen
  addBox(b.glass, 0.42, 0.3, 0.05, 0, 1.16, 0.62, -0.22, 0, 0);
  // Classic round chrome-bezel headlight + ruby fender taillight
  addCyl(b.chrome, 0.13, 0.12, 0.14, 10, 0, 0.94, 0.76, Math.PI / 2, 0, 0);
  addCyl(b.headlight, 0.11, 0.11, 0.06, 10, 0, 0.94, 0.83, Math.PI / 2, 0, 0);
  addBox(b.taillight, 0.16, 0.12, 0.08, 0, 0.66, -1.12);

  if (includeRider) {
    addMotoRider(b, 'laidback', 0.78, -0.34, 1.12, 0.42, 0.38);
  }
}

/* ----------------------------------------------------------------------------
 *  PUBLIC FACTORY & SHARED PBR MATERIAL SET
 * -------------------------------------------------------------------------- */

const prototypeCache = new Map<string, VehiclePrototype>();

/**
 * Returns a cached multi-channel sculpted BufferGeometry prototype for any of the
 * 12 vehicle designs. Pass `includeRider: true` for moving street motorcycles
 * and `includeRider: false` for parked motorcycles.
 */
export function getVehiclePrototype(
  kind: VehicleDesignKind,
  options: { includeRider?: boolean } = {}
): VehiclePrototype {
  const includeRider = Boolean(options.includeRider) && VEHICLE_DIMENSIONS[kind].isMoto;
  const cacheKey = `${kind}:${includeRider ? 'rider' : 'empty'}`;
  const cached = prototypeCache.get(cacheKey);
  if (cached) return cached;

  const b = createEmptyBuckets();

  switch (kind) {
    case 'sedan':
      buildSedan(b);
      break;
    case 'hatchback':
      buildHatchback(b);
      break;
    case 'sports':
      buildSportsCar(b);
      break;
    case 'suv':
      buildSUV(b);
      break;
    case 'pickup':
      buildPickup(b);
      break;
    case 'van':
      buildVan(b);
      break;
    case 'jeepney':
      buildJeepney(b);
      break;
    case 'bus':
      buildBus(b);
      break;
    case 'truck':
      buildTruck(b);
      break;
    case 'scooter':
      buildScooter(b, includeRider);
      break;
    case 'sportbike':
      buildSportbike(b, includeRider);
      break;
    case 'cruiser':
      buildCruiser(b, includeRider);
      break;
  }

  const proto: VehiclePrototype = {
    kind,
    dims: VEHICLE_DIMENSIONS[kind],
    bodyGeo: mergeParts(b.body),
    glassGeo: mergeParts(b.glass),
    trimGeo: mergeParts(b.trim),
    chromeGeo: mergeParts(b.chrome),
    headlightGeo: mergeParts(b.headlight),
    taillightGeo: mergeParts(b.taillight),
  };
  prototypeCache.set(cacheKey, proto);
  return proto;
}

/** Shared automotive PBR materials with clearcoat car paint, tinted glass, matte rubber, and bright alloy chrome. */
export function createVehicleMaterials(opts: { lightsOn: boolean }): VehicleMaterialSet {
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.28,
    metalness: 0.48,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.35,
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x162434,
    emissive: 0x22384f,
    emissiveIntensity: opts.lightsOn ? 0.14 : 0.04,
    roughness: 0.08,
    metalness: 0.35,
    envMapIntensity: 1.85,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1d212a,
    roughness: 0.84,
    metalness: 0.1,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd8e0ea,
    roughness: 0.2,
    metalness: 0.86,
    envMapIntensity: 1.5,
  });

  const headlightMat = new THREE.MeshBasicMaterial({
    color: opts.lightsOn ? 0xfff5d1 : 0xd4dbe4,
  });

  const taillightMat = new THREE.MeshBasicMaterial({
    color: opts.lightsOn ? 0xff2626 : 0x7a1a1e,
  });

  const lightsMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
  });

  return { bodyMat, glassMat, trimMat, chromeMat, headlightMat, taillightMat, lightsMat };
}

/**
 * Merges a prototype's headlightGeo and taillightGeo into a single vertex-colored
 * BufferGeometry so both lamp channels render in 1 combined draw call (zero visual loss).
 */
export function buildCombinedLightsGeometry(
  proto: VehiclePrototype,
  lightsOn: boolean
): THREE.BufferGeometry {
  const headCol = new THREE.Color(lightsOn ? 0xfff5d1 : 0xd4dbe4);
  const tailCol = new THREE.Color(lightsOn ? 0xff2626 : 0x7a1a1e);

  const stampColor = (src: THREE.BufferGeometry, col: THREE.Color): THREE.BufferGeometry => {
    const g = src.index ? src.toNonIndexed() : src.clone();
    const count = g.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  };

  const h = stampColor(proto.headlightGeo, headCol);
  const t = stampColor(proto.taillightGeo, tailCol);
  const merged = mergeGeometries([h, t], false);
  h.dispose();
  t.dispose();
  if (!merged) {
    throw new Error(`RealisticVehicleBuilder: failed to merge lights for ${proto.kind}`);
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

export interface StaticVehiclePlacement {
  kind: VehicleDesignKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  roll?: number;
  colorHex: number;
}

/**
 * Bakes any number of static parked vehicles (cars, SUVs, jeepneys, buses, trucks,
 * and motorcycles) across all 12 designs into 5 world-space merged THREE.Meshes
 * (body w/ per-vertex clearcoat paint color, glass, trim, chrome, combined lights).
 * Slashes 72+ InstancedMesh draw calls down to 5 with 100% identical geometry & PBR materials.
 */
export function buildBakedStaticVehicleGroup(
  placements: StaticVehiclePlacement[],
  opts: { lightsOn: boolean; includeRider?: boolean } = { lightsOn: false, includeRider: false }
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'BakedStaticVehicles';
  if (placements.length === 0) return group;

  const mats = createVehicleMaterials({ lightsOn: opts.lightsOn });
  mats.bodyMat.vertexColors = true;

  const bodyParts: THREE.BufferGeometry[] = [];
  const glassParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];
  const chromeParts: THREE.BufferGeometry[] = [];
  const lightParts: THREE.BufferGeometry[] = [];

  const lightsCache = new Map<VehicleDesignKind, THREE.BufferGeometry>();
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    const proto = getVehiclePrototype(p.kind, { includeRider: Boolean(opts.includeRider) });
    let combinedLights = lightsCache.get(p.kind);
    if (!combinedLights) {
      combinedLights = buildCombinedLightsGeometry(proto, opts.lightsOn);
      lightsCache.set(p.kind, combinedLights);
    }

    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.yaw, p.roll ?? 0, 'YXZ');
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    const m = dummy.matrix;

    // Body with baked per-vertex linear paint color
    const bg = proto.bodyGeo.clone();
    bg.applyMatrix4(m);
    const vCount = bg.getAttribute('position').count;
    col.setHex(p.colorHex);
    const cArr = new Float32Array(vCount * 3);
    for (let v = 0; v < vCount; v++) {
      cArr[v * 3] = col.r;
      cArr[v * 3 + 1] = col.g;
      cArr[v * 3 + 2] = col.b;
    }
    bg.setAttribute('color', new THREE.BufferAttribute(cArr, 3));
    bodyParts.push(bg);

    const gg = proto.glassGeo.clone();
    gg.applyMatrix4(m);
    glassParts.push(gg);

    const tg = proto.trimGeo.clone();
    tg.applyMatrix4(m);
    trimParts.push(tg);

    const cg = proto.chromeGeo.clone();
    cg.applyMatrix4(m);
    chromeParts.push(cg);

    const lg = combinedLights.clone();
    lg.applyMatrix4(m);
    lightParts.push(lg);
  }

  lightsCache.forEach((g) => g.dispose());

  const finalize = (parts: THREE.BufferGeometry[], mat: THREE.Material, name: string) => {
    if (parts.length === 0) return;
    const merged = mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    if (!merged) return;
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    group.add(mesh);
  };

  finalize(bodyParts, mats.bodyMat, 'ParkedVehicles_Body');
  finalize(glassParts, mats.glassMat, 'ParkedVehicles_Glass');
  finalize(trimParts, mats.trimMat, 'ParkedVehicles_Trim');
  finalize(chromeParts, mats.chromeMat, 'ParkedVehicles_Chrome');
  finalize(lightParts, mats.lightsMat, 'ParkedVehicles_Lights');

  return group;
}
