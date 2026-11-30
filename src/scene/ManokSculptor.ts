import * as THREE from 'three';

/**
 * Procedural 3D Manok & Sarimanok Sculptor (Refined Pearl-White & Champagne-Gold Edition)
 *
 * Crafts serene, museum-grade pure pearl-white rooster sculptures for the Entrance Arch Twin
 * Guardians, Golden Carousel Mounts, and flying Lipad ng Sarimanok sky-gliders:
 *   - Seamless parametric S-curve body-to-neck loft with graceful avian proportions
 *   - Calm classic round dark-bead eyes with gentle eyelid ring (zero angry brow ridges)
 *   - Pure pearl-white & satin alabaster-ivory plumage across body, wings & all sickle tail plumes
 *   - Subtle warm champagne-gold accents (beak, slender scaled legs, breast filigree, fine quills)
 *   - Crimson red strictly restricted to head features (serrated comb, earlobes & twin wattles)
 */

interface FeatherBladeOpts {
  points: THREE.Vector3[];
  segments?: number;
  maxWidth?: number;
  thickness?: number;
  camber?: number;
  asymmetry?: number;
  bankAngle?: number;
  tipTwist?: number;
  upHint?: THREE.Vector3;
  baseWidthFrac?: number;
  tipSharpness?: number;
}

/**
 * Sweeps a solid 6-vertex diamond-cambered feather cross-section (raised central rachis spine +
 * beveled feathered vanes + graceful tapered tip) along a 3D CatmullRomCurve3 using parallel
 * transport so sweeping sickle plumes never twist or flip near vertical tangents.
 */
export function createFeatherBladeGeometry(opts: FeatherBladeOpts): THREE.BufferGeometry {
  const {
    points,
    segments = 16,
    maxWidth = 0.16,
    thickness = 0.03,
    camber = 0.015,
    asymmetry = 0.1,
    bankAngle = 0,
    tipTwist = 0,
    upHint = new THREE.Vector3(0, 0, 1),
    baseWidthFrac = 0.24,
    tipSharpness = 1.55,
  } = opts;

  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
  const ringVerts = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const prevT = new THREE.Vector3();
  const currT = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const qStep = new THREE.Quaternion();
  const qTwist = new THREE.Quaternion();

  const baseN = new THREE.Vector3();
  const baseB = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const P = new THREE.Vector3();
  const v = new THREE.Vector3();

  curve.getTangentAt(0, prevT).normalize();
  baseB.crossVectors(upHint, prevT);
  if (baseB.lengthSq() < 1e-5) {
    baseB.crossVectors(new THREE.Vector3(0, 1, 0), prevT);
    if (baseB.lengthSq() < 1e-5) {
      baseB.crossVectors(new THREE.Vector3(1, 0, 0), prevT);
    }
  }
  baseB.normalize();
  baseN.crossVectors(prevT, baseB).normalize();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, P);
    curve.getTangentAt(t, currT).normalize();

    if (i > 0) {
      const dot = THREE.MathUtils.clamp(prevT.dot(currT), -1, 1);
      if (dot < 0.99999) {
        axis.crossVectors(prevT, currT);
        if (axis.lengthSq() > 1e-10) {
          axis.normalize();
          qStep.setFromAxisAngle(axis, Math.acos(dot));
          baseB.applyQuaternion(qStep).normalize();
          baseN.crossVectors(currT, baseB).normalize();
        }
      }
      prevT.copy(currT);
    }

    const twist = bankAngle + tipTwist * t;
    if (Math.abs(twist) > 1e-4) {
      qTwist.setFromAxisAngle(currT, twist);
      B.copy(baseB).applyQuaternion(qTwist).normalize();
      N.copy(baseN).applyQuaternion(qTwist).normalize();
    } else {
      B.copy(baseB);
      N.copy(baseN);
    }

    const rootGrow = Math.min(1, baseWidthFrac + (1 - baseWidthFrac) * Math.pow(Math.min(1, t / 0.22), 0.7));
    const tipFade = Math.pow(Math.max(0, 1 - Math.max(0, (t - 0.32) / 0.68)), tipSharpness);
    const widthScale = Math.max(0.005, rootGrow * (0.2 + 0.8 * tipFade) * (1 - Math.pow(t, 6) * 0.985));

    const wL = maxWidth * widthScale * (0.5 - asymmetry * 0.5);
    const wR = maxWidth * widthScale * (0.5 + asymmetry * 0.5);
    const h = Math.max(0.0022, thickness * (1 - 0.78 * t));
    const c = camber * widthScale;

    const ringOffsets: [number, number, number][] = [
      [-wL, -c, 0.0],
      [-wL * 0.44, h * 0.44, 0.28],
      [0, h, 0.5],
      [wR * 0.44, h * 0.44, 0.72],
      [wR, -c, 1.0],
      [0, -h * 0.62, 0.5],
    ];

    for (let k = 0; k < ringVerts; k++) {
      const [ob, on, uCoord] = ringOffsets[k];
      v.copy(P).addScaledVector(B, ob).addScaledVector(N, on);
      positions.push(v.x, v.y, v.z);
      uvs.push(uCoord, t);
    }
  }

  for (let i = 0; i < segments; i++) {
    const r0 = i * ringVerts;
    const r1 = (i + 1) * ringVerts;
    for (let k = 0; k < ringVerts; k++) {
      const kNext = (k + 1) % ringVerts;
      const a = r0 + k;
      const b = r0 + kNext;
      const c = r1 + k;
      const d = r1 + kNext;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const baseCenterIdx = positions.length / 3;
  curve.getPointAt(0, P);
  positions.push(P.x, P.y, P.z);
  uvs.push(0.5, 0);
  for (let k = 0; k < ringVerts; k++) {
    const kNext = (k + 1) % ringVerts;
    indices.push(baseCenterIdx, k, kNext);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sweeps a smooth circular cross-section along a 3D spline with radius taper.
 */
export function createTaperedCurveGeometry(
  points: THREE.Vector3[],
  rStart: number,
  rEnd: number,
  segments = 10,
  radialSegs = 8,
  scaleZ = 1.0
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const prevT = new THREE.Vector3();
  const currT = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const qStep = new THREE.Quaternion();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const P = new THREE.Vector3();
  const v = new THREE.Vector3();

  curve.getTangentAt(0, prevT).normalize();
  B.crossVectors(new THREE.Vector3(0, 0, 1), prevT);
  if (B.lengthSq() < 1e-5) B.crossVectors(new THREE.Vector3(0, 1, 0), prevT);
  B.normalize();
  N.crossVectors(prevT, B).normalize();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, P);
    curve.getTangentAt(t, currT).normalize();

    if (i > 0) {
      const dot = THREE.MathUtils.clamp(prevT.dot(currT), -1, 1);
      if (dot < 0.99999) {
        axis.crossVectors(prevT, currT);
        if (axis.lengthSq() > 1e-10) {
          axis.normalize();
          qStep.setFromAxisAngle(axis, Math.acos(dot));
          B.applyQuaternion(qStep).normalize();
          N.crossVectors(currT, B).normalize();
        }
      }
      prevT.copy(currT);
    }

    const r = Math.max(0.0014, THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.85)));
    for (let k = 0; k < radialSegs; k++) {
      const a = (k / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a) * r;
      const sa = Math.sin(a) * r * scaleZ;
      v.copy(P).addScaledVector(B, ca).addScaledVector(N, sa);
      positions.push(v.x, v.y, v.z);
      uvs.push(k / radialSegs, t);
    }
  }

  for (let i = 0; i < segments; i++) {
    const r0 = i * radialSegs;
    const r1 = (i + 1) * radialSegs;
    for (let k = 0; k < radialSegs; k++) {
      const kNext = (k + 1) % radialSegs;
      const a = r0 + k;
      const b = r0 + kNext;
      const c = r1 + k;
      const d = r1 + kNext;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Seamless parametric S-curve avian torso-to-neck loft.
 * Flows in one unbroken organic form from the sleek tapered rump, across a softly contoured
 * back and proud rounded breast keel, upward into a graceful swan-arched rooster neck that
 * blends effortlessly into the cranium with zero pinched sphere seams.
 */
let cachedRoosterBodyGeo: THREE.BufferGeometry | null = null;

function getSculptedRoosterBodyGeometry(): THREE.BufferGeometry {
  if (cachedRoosterBodyGeo) return cachedRoosterBodyGeo;

  // Spine path from tail root (-X) -> hearty rounded belly -> proud puffed chest -> sturdy upright neck -> head base
  const spineCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-1.02, 1.58, 0),
      new THREE.Vector3(-0.68, 1.48, 0),
      new THREE.Vector3(-0.18, 1.4, 0),
      new THREE.Vector3(0.36, 1.46, 0),
      new THREE.Vector3(0.68, 1.78, 0),
      new THREE.Vector3(0.82, 2.2, 0),
      new THREE.Vector3(0.88, 2.6, 0),
      new THREE.Vector3(0.92, 2.82, 0),
    ],
    false,
    'catmullrom',
    0.5
  );

  // Smooth plump anatomical profile curves: [s, dorsalRadius, ventralRadius, lateralWidth]
  // Dorsal saddle stays anchored at y~1.98 for Carousel rider seating & POV clearance while belly, chest & flanks bloom fuller!
  const profileKeys: [number, number, number, number][] = [
    [0.0, 0.04, 0.04, 0.04],     // Sleek tail-root rump apex
    [0.09, 0.33, 0.38, 0.35],    // Plump rounded rump flare
    [0.22, 0.54, 0.68, 0.63],    // Hearty rear hip & rounded lower belly
    [0.38, 0.58, 0.76, 0.74],    // Full rounded chicken belly & broad flanks (dorsal top stays at y~1.98!)
    [0.54, 0.56, 0.84, 0.75],    // Proud puffed-out rooster breast keel
    [0.68, 0.46, 0.68, 0.6],     // Broad shoulder-to-chest swell
    [0.8, 0.34, 0.44, 0.39],     // Sturdy muscular lower rooster neck
    [0.91, 0.25, 0.28, 0.26],    // Proud upright upper neck
    [0.98, 0.2, 0.21, 0.2],      // Seamless cranium collar
    [1.0, 0.06, 0.06, 0.06],     // Smooth closed crown tip inside head
  ];

  const sampleProfile = (s: number): [number, number, number] => {
    for (let i = 0; i < profileKeys.length - 1; i++) {
      const a = profileKeys[i];
      const b = profileKeys[i + 1];
      if (s >= a[0] && s <= b[0]) {
        const u = (s - a[0]) / Math.max(1e-5, b[0] - a[0]);
        // Smoothstep interpolation for silky organic silhouette transitions
        const sm = u * u * (3 - 2 * u);
        return [
          a[1] + (b[1] - a[1]) * sm,
          a[2] + (b[2] - a[2]) * sm,
          a[3] + (b[3] - a[3]) * sm,
        ];
      }
    }
    const last = profileKeys[profileKeys.length - 1];
    return [last[1], last[2], last[3]];
  };

  const segs = 32;
  const radSegs = 22;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const P = new THREE.Vector3();
  const T = new THREE.Vector3();
  const U = new THREE.Vector3();

  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    spineCurve.getPointAt(s, P);
    spineCurve.getTangentAt(s, T).normalize();
    // Dorsal normal perpendicular to XY spine tangent: (-T.y, T.x, 0)
    U.set(-T.y, T.x, 0).normalize();
    const [rDorsal, rVentral, rLat] = sampleProfile(s);
    // Soft avian belly keel fullness along the mid-body underside (ca < 0 is ventral/breast side)
    const bellyFactor = Math.sin(THREE.MathUtils.clamp((s - 0.08) / 0.68, 0, 1) * Math.PI);

    for (let k = 0; k < radSegs; k++) {
      const a = (k / radSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const keelBump = ca < 0 ? 0.036 * bellyFactor * ca * ca : 0;
      // Asymmetric dorsal/ventral ellipse gives authentic plump breast keel & balanced saddle back
      const rV = (ca >= 0 ? rDorsal : rVentral) + keelBump;
      const vx = P.x + U.x * (ca * rV);
      const vy = P.y + U.y * (ca * rV);
      const vz = sa * rLat;
      positions.push(vx, vy, vz);
      uvs.push(k / radSegs, s * 2.0);
    }
  }

  for (let i = 0; i < segs; i++) {
    const r0 = i * radSegs;
    const r1 = (i + 1) * radSegs;
    for (let k = 0; k < radSegs; k++) {
      const kNext = (k + 1) % radSegs;
      const a = r0 + k;
      const b = r0 + kNext;
      const c = r1 + k;
      const d = r1 + kNext;
      // Verified outward normals for right-handed (U, +Z, T) basis
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  cachedRoosterBodyGeo = geo;
  return geo;
}

// =========================================================================
// PROCEDURAL PEARL-WHITE PLUMAGE, SATIN SILK & CHAMPAGNE-GOLD TEXTURES
// =========================================================================

interface ManokTextureSet {
  featherBarbBump: THREE.CanvasTexture | null;
  featherScallopNormal: THREE.CanvasTexture | null;
  featherBarbNormal: THREE.CanvasTexture | null;
  pearlWhitePlumage: THREE.CanvasTexture | null;
  alabasterCovert: THREE.CanvasTexture | null;
  pureWhiteSickle: THREE.CanvasTexture | null;
  royalMaroonPlumage: THREE.CanvasTexture | null;
  maroonGoldCovert: THREE.CanvasTexture | null;
  goldenPlumage: THREE.CanvasTexture | null;
  antiqueGoldCovert: THREE.CanvasTexture | null;
  sunGoldSickle: THREE.CanvasTexture | null;
  legScale: THREE.CanvasTexture | null;
  legScaleBump: THREE.CanvasTexture | null;
  ivoryGoldSaddle: THREE.CanvasTexture | null;
  royalVelvetGoldSaddle: THREE.CanvasTexture | null;
}

let cachedManokTex: ManokTextureSet | null = null;

export function resetManokSculptorCaches(): void {
  cachedRoosterBodyGeo = null;
  cachedManokTex = null;
  cachedSarimanokBodyGeo = null;
}

/**
 * Bakes a seamless tileable floating-point heightfield [0..1] into a linear RGB
 * tangent-space normal map via a toroidal 3x3 Sobel gradient kernel.
 */
function bakeNormalMapFromHeightfield(
  w: number,
  h: number,
  heights: Float32Array,
  strength: number
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(w, h);
  const data = img.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return heights[wy * w + wx];
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const tc = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const ml = sample(x - 1, y);
      const mr = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const bc = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const gx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * 0.25;
      const gy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * 0.25;

      // Three.js CanvasTexture uses flipY = true: +X canvas = +U, +Y canvas = -V
      let nx = -gx * strength;
      let ny = gy * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a 512x512 seamless imbricated overlapping avian feather-scallop normal map.
 * Upper rows (+V, closer to head/chest) overlap naturally down over lower rows (-V, toward tail),
 * with soft domed vane curvature, delicate central rachis spines, and diagonal micro-barbules.
 */
function createOverlappingFeatherNormalMap(): THREE.CanvasTexture | null {
  const w = 512;
  const h = 512;
  const heights = new Float32Array(w * h);

  const cols = 12;
  const rows = 14;
  const colW = w / cols;
  const rowH = h / rows;
  const featherHalfW = colW * 0.6;
  const featherLen = rowH * 1.48;

  // Painter's order from tail (+y bottom) up toward head (-y top) so upper rows overlap lower rows cleanly!
  // Extra wrap rows (-2 .. rows + 1) guarantee seamless toroidal tiling across top/bottom edges.
  for (let row = rows + 1; row >= -2; row--) {
    const rowMod = ((row % rows) + rows) % rows;
    const xOffset = (rowMod % 2) * (colW * 0.5);
    const yRoot = row * rowH;

    for (let col = -1; col <= cols + 1; col++) {
      const colMod = ((col % cols) + cols) % cols;
      // Subtle deterministic organic variation per individual feather
      const hash = Math.sin(colMod * 127.1 + rowMod * 311.7) * 43758.5453;
      const jitter = (hash - Math.floor(hash) - 0.5) * 0.05;
      const cx = col * colW + xOffset + colW * 0.5;

      const minY = Math.floor(yRoot);
      const maxY = Math.ceil(yRoot + featherLen);
      const minX = Math.floor(cx - featherHalfW);
      const maxX = Math.ceil(cx + featherHalfW);

      for (let py = minY; py <= maxY; py++) {
        const ly = (py - yRoot) / featherLen; // 0 = tucked root (head-side), 1 = rounded scallop tip (tail-side)
        if (ly < 0 || ly > 1) continue;
        const wy = ((py % h) + h) % h;

        // Width gently swells across middle of feather then rounds smoothly into an avian scallop arc
        const archW = ly < 0.5 ? 0.84 + 0.16 * Math.sin((ly / 0.5) * Math.PI * 0.5) : 1.0;

        for (let px = minX; px <= maxX; px++) {
          const lx = (px - cx) / (featherHalfW * archW);
          if (Math.abs(lx) > 1.0) continue;

          // Rounded ovate scallop boundary at the lower free rim
          const tipDy = ly > 0.46 ? (ly - 0.46) / 0.54 : 0;
          const rEdge = Math.hypot(lx, tipDy);
          if (rEdge >= 1.0) continue;

          const wx = ((px % w) + w) % w;

          // Soft beveled overlap rim so each feather lifts gracefully off the layer beneath
          const rimBevel =
            rEdge > 0.72
              ? Math.cos(((rEdge - 0.72) / 0.28) * Math.PI * 0.5)
              : 1.0;
          // Imbricated slope: tucked gently at root, subtly raised toward exposed lower vane
          const imbricate = 0.28 + 0.56 * Math.pow(ly, 0.78);
          // Soft cross-vane pillowing
          const pillow = Math.pow(Math.max(0, Math.cos(lx * Math.PI * 0.5)), 0.65);
          // Delicate central rachis quill spine fading near scallop edge
          const rachis = 0.13 * Math.exp(-(lx * lx) / 0.011) * (1.0 - ly * 0.58);
          // Fine diagonal chevron barbules radiating cleanly away from central quill
          const barbFade = Math.min(1.0, Math.abs(lx) * 5.0) * rimBevel;
          const barbs =
            0.042 * Math.sin((Math.abs(lx) * 11.5 - ly * 8.5) * Math.PI) * barbFade;

          const fH = THREE.MathUtils.clamp(
            (imbricate * (0.62 + 0.38 * pillow) + rachis + barbs + jitter) * rimBevel,
            0.0,
            1.0
          );

          // Blend smoothly across the outer 12% rim so overlapping layers feel satin-soft
          const alpha = rEdge > 0.88 ? (1.0 - rEdge) / 0.12 : 1.0;
          const idx = wy * w + wx;
          heights[idx] = heights[idx] * (1.0 - alpha) + fH * alpha;
        }
      }
    }
  }

  return bakeNormalMapFromHeightfield(w, h, heights, 2.75);
}

/**
 * Generates a 256x256 seamless diagonal chevron barb & rachis quill tangent-space normal map
 * for sculpted wing coverts, neck hackles, and sickle tail blades.
 */
function createFeatherBarbNormalMap(): THREE.CanvasTexture | null {
  const w = 256;
  const h = 256;
  const heights = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const distCenter = Math.abs(u - 0.5) * 2.0; // 0 at rachis, 1 at outer vane edge
      const rachis = 0.42 * Math.exp(-(distCenter * distCenter) / 0.008);
      const camber = 0.34 * Math.cos(distCenter * Math.PI * 0.5);
      // Diagonal chevron barbs sweeping outward from the central shaft
      const phase = (distCenter * 24.0 - v * 14.0) * Math.PI * 2.0;
      const fineBarbs = 0.14 * Math.sin(phase) + 0.05 * Math.sin(phase * 2.0 + 0.7);
      const vaneFade = Math.min(1.0, distCenter * 8.0);
      heights[y * w + x] = THREE.MathUtils.clamp(
        0.2 + camber + rachis + fineBarbs * vaneFade,
        0.0,
        1.0
      );
    }
  }

  return bakeNormalMapFromHeightfield(w, h, heights, 2.2);
}

/**
 * Extends a MeshStandardMaterial with a lightweight feather-grain micro-normal and
 * subtle self-tinted directional satin feather sheen (Kajiya-Kay inspired along the feather
 * grain tangent) while keeping the material's exact original diffuse color, emissive,
 * metalness, roughness, and PBR lighting intact.
 */
function applyFeatherNormalShader(
  mat: THREE.MeshStandardMaterial,
  opts: { microStrength: number; sheenStrength: number; freqX: number; freqY: number }
): THREE.MeshStandardMaterial {
  const { microStrength, sheenStrength, freqX, freqY } = opts;
  mat.customProgramCacheKey = () => 'tandang-feather-normal-sheen-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFeatherMicro = { value: microStrength };
    shader.uniforms.uFeatherSheen = { value: sheenStrength };
    shader.uniforms.uFeatherFreq = { value: new THREE.Vector2(freqX, freqY) };

    shader.fragmentShader =
      `uniform float uFeatherMicro;\nuniform float uFeatherSheen;\nuniform vec2 uFeatherFreq;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      #ifdef USE_NORMALMAP_TANGENTSPACE
        vec2 fBarbUv = vNormalMapUv * uFeatherFreq;
        float fBarbPhase = abs( fract( fBarbUv.x ) - 0.5 ) * 16.0 - fBarbUv.y * 5.0;
        vec2 fMicroN = vec2( cos( fBarbPhase ), sin( fBarbPhase ) * 0.45 ) * uFeatherMicro;
        normal = normalize( normal + tbn[ 0 ] * fMicroN.x + tbn[ 1 ] * fMicroN.y );
      #endif`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      #ifdef USE_NORMALMAP_TANGENTSPACE
        vec3 fGrainT = normalize( tbn[ 1 ] );
        vec3 fHalfV = normalize( geometryViewDir + vec3( 0.18, 0.72, 0.67 ) );
        float fTdotH = dot( fGrainT, fHalfV );
        float fSinTH = sqrt( max( 0.0, 1.0 - fTdotH * fTdotH ) );
        float fAniso = pow( fSinTH, 7.0 );
        float fFresnel = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 2.6 );
        float fSkyBias = 0.58 + 0.42 * saturate( geometryNormal.y * 0.5 + 0.5 );
        float fSheen = ( fAniso * 0.62 + fFresnel * 0.46 ) * fSkyBias * uFeatherSheen;
        // Strictly self-tinted from diffuseColor so original Royal Maroon, Gold & Pearl-White never shift hue
        vec3 fSheenTint = mix( diffuseColor.rgb, diffuseColor.rgb * 1.16 + vec3( 0.03 ), 0.32 );
        reflectedLight.indirectSpecular += fSheenTint * fSheen;
      #endif`
    );
  };
  return mat;
}

function makeCanvasTex(
  w: number,
  h: number,
  isColor: boolean,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function getManokTextures(): ManokTextureSet {
  if (cachedManokTex) return cachedManokTex;

  // 1. Delicate diagonal chevron feather-barb bump map (crisp micro-relief on pure white feathers)
  const featherBarbBump = makeCanvasTex(256, 256, false, (ctx, w, h) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);

    for (let y = -h; y < h * 1.4; y += 3) {
      const shade = 112 + ((y * 13) % 36);
      ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(0, y + 66);
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(w, y + 66);
      ctx.stroke();
    }

    for (let y = 18; y < h; y += 36) {
      ctx.strokeStyle = 'rgba(235,235,235,0.24)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, y);
      ctx.quadraticCurveTo(w * 0.25, y + 20, 0, y + 46);
      ctx.moveTo(w * 0.5, y);
      ctx.quadraticCurveTo(w * 0.75, y + 20, w, y + 46);
      ctx.stroke();
    }

    // Subtle central rachis quill ridge
    const qg = ctx.createLinearGradient(w * 0.45, 0, w * 0.55, 0);
    qg.addColorStop(0, 'rgba(130,130,130,0)');
    qg.addColorStop(0.5, 'rgba(252,252,252,0.92)');
    qg.addColorStop(1, 'rgba(130,130,130,0)');
    ctx.fillStyle = qg;
    ctx.fillRect(w * 0.45, 0, w * 0.1, h);
  });

  // 2. Pure Luminous Pearl-White Body & Primary Feather Albedo
  const pearlWhitePlumage = makeCanvasTex(256, 256, true, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#f7f4ee');
    bg.addColorStop(0.45, '#fcfbf8');
    bg.addColorStop(1, '#ffffff');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Whisper-soft warm pearl barb shading so feather texture reads crisply without adding color clutter
    for (let y = -h; y < h * 1.4; y += 4) {
      ctx.strokeStyle = y % 8 === 0 ? 'rgba(218,210,196,0.22)' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(0, y + 64);
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(w, y + 64);
      ctx.stroke();
    }
    const rg = ctx.createLinearGradient(w * 0.46, 0, w * 0.54, 0);
    rg.addColorStop(0, 'rgba(245,236,214,0)');
    rg.addColorStop(0.5, 'rgba(255,250,238,0.82)');
    rg.addColorStop(1, 'rgba(245,236,214,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(w * 0.46, 0, w * 0.08, h);
  });

  // 3. Soft Warm Alabaster-Ivory Secondary Covert Albedo (subtle light/shadow separation on overlapping layers)
  const alabasterCovert = makeCanvasTex(256, 256, true, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#ebe5d8');
    bg.addColorStop(0.55, '#f5f1e8');
    bg.addColorStop(1, '#fdfbf7');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    for (let y = -h; y < h * 1.4; y += 3.5) {
      ctx.strokeStyle = y % 7 < 3.5 ? 'rgba(202,190,168,0.22)' : 'rgba(255,253,248,0.42)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(0, y + 64);
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(w, y + 64);
      ctx.stroke();
    }
    const rg = ctx.createLinearGradient(w * 0.46, 0, w * 0.54, 0);
    rg.addColorStop(0, 'rgba(235,218,176,0)');
    rg.addColorStop(0.5, 'rgba(246,232,194,0.68)');
    rg.addColorStop(1, 'rgba(235,218,176,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(w * 0.46, 0, w * 0.08, h);
  });

  // 4. Pure Snow-White Silky Sickle Tail Plume Albedo (ZERO black, crisp pearl sheen & delicate ivory-gold quill)
  const pureWhiteSickle = makeCanvasTex(256, 256, true, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0.0, '#f1ede4');
    bg.addColorStop(0.28, '#faf8f4');
    bg.addColorStop(0.75, '#ffffff');
    bg.addColorStop(1.0, '#fffdf7');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    for (let y = -h; y < h * 1.4; y += 3) {
      ctx.strokeStyle =
        y % 9 === 0
          ? 'rgba(216,208,194,0.24)'
          : y % 6 === 0
            ? 'rgba(244,232,202,0.22)'
            : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(0, y + 68);
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(w, y + 68);
      ctx.stroke();
    }

    // Subtle champagne-pearl central quill gleam
    const rg = ctx.createLinearGradient(w * 0.46, 0, w * 0.54, 0);
    rg.addColorStop(0, 'rgba(240,224,180,0)');
    rg.addColorStop(0.5, 'rgba(245,230,192,0.72)');
    rg.addColorStop(1, 'rgba(240,224,180,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(w * 0.46, 0, w * 0.08, h);
  });

  // 5. Refined Champagne-Gold Scutellate Leg Scale Albedo + Bump
  const legScale = makeCanvasTex(128, 128, true, (ctx, w, h) => {
    ctx.fillStyle = '#d4aa52';
    ctx.fillRect(0, 0, w, h);
    const rows = 10;
    const cols = 6;
    const rh = h / rows;
    const cw = w / cols;
    for (let r = 0; r <= rows; r++) {
      const ox = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols + 1; c++) {
        const cx = c * cw + ox;
        const cy = r * rh;
        const g = ctx.createRadialGradient(cx, cy - rh * 0.14, 1, cx, cy, cw * 0.65);
        g.addColorStop(0, '#f7df99');
        g.addColorStop(0.75, '#d8af56');
        g.addColorStop(1, '#9b7426');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cx, cy, cw * 0.52, rh * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(116,84,26,0.42)';
        ctx.lineWidth = 1.0;
        ctx.stroke();
      }
    }
  });

  const legScaleBump = makeCanvasTex(128, 128, false, (ctx, w, h) => {
    ctx.fillStyle = '#484848';
    ctx.fillRect(0, 0, w, h);
    const rows = 10;
    const cols = 6;
    const rh = h / rows;
    const cw = w / cols;
    for (let r = 0; r <= rows; r++) {
      const ox = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols + 1; c++) {
        const cx = c * cw + ox;
        const cy = r * rh;
        const g = ctx.createRadialGradient(cx, cy - rh * 0.12, 1, cx, cy, cw * 0.58);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.72, '#a8a8a8');
        g.addColorStop(1, '#303030');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cx, cy, cw * 0.5, rh * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });

  // 6. Refined Ivory-Silk & Champagne-Gold Okir Saddle Caparison (ZERO red below the head!)
  const ivoryGoldSaddle = makeCanvasTex(256, 256, true, (ctx, w, h) => {
    ctx.fillStyle = '#f4efe2';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#dfb85c';
    ctx.lineWidth = 14;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = '#f2d98d';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, w - 48, h - 48);

    ctx.strokeStyle = 'rgba(214,174,78,0.82)';
    ctx.lineWidth = 3.5;
    for (let i = 0; i < 4; i++) {
      const cx = w * 0.5 + (i % 2 === 0 ? -44 : 44);
      const cy = h * 0.5 + (i < 2 ? -44 : 44);
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, Math.PI * 1.65);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 9, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(232,196,104,0.78)';
      ctx.fill();
    }
    ctx.fillStyle = '#e4be64';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, 16, 0, Math.PI * 2);
    ctx.fill();
  });

  // 7. Rich 24K Burnished Sovereign-Gold Plumage (Karwahe ng Kambal na Tandang Carousel)
  const goldenPlumage = makeCanvasTex(256, 256, true, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0.0, '#d89a1e');
    bg.addColorStop(0.45, '#f6c948');
    bg.addColorStop(0.85, '#ffe378');
    bg.addColorStop(1.0, '#fff0a4');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    for (let y = -h; y < h * 1.4; y += 3.5) {
      ctx.strokeStyle =
        y % 7 < 3.5 ? 'rgba(155,96,12,0.28)' : 'rgba(255,248,205,0.52)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(0, y + 64);
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(w, y + 64);
      ctx.stroke();
    }
    const rg = ctx.createLinearGradient(w * 0.45, 0, w * 0.55, 0);
    rg.addColorStop(0, 'rgba(255,235,148,0)');
    rg.addColorStop(0.5, 'rgba(255,250,214,0.88)');
    rg.addColorStop(1, 'rgba(255,235,148,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(w * 0.45, 0, w * 0.1, h);
  });

  // 8. Hammered Antique Amber-Gold Secondary Coverts (sculpted layer depth on golden carousel mounts)
  const antiqueGoldCovert = makeCanvasTex(256, 256, true, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0.0, '#b97b14');
    bg.addColorStop(0.5, '#dfa42c');
    bg.addColorStop(1.0, '#f8d062');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    for (let y = -h; y < h * 1.4; y += 3.5) {
      ctx.strokeStyle =
        y % 7 < 3.5 ? 'rgba(128,74,8,0.32)' : 'rgba(255,236,162,0.44)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(0, y + 64);
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(w, y + 64);
      ctx.stroke();
    }
    const rg = ctx.createLinearGradient(w * 0.46, 0, w * 0.54, 0);
    rg.addColorStop(0, 'rgba(248,214,116,0)');
    rg.addColorStop(0.5, 'rgba(255,240,178,0.78)');
    rg.addColorStop(1, 'rgba(248,214,116,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(w * 0.46, 0, w * 0.08, h);
  });

  // 9. Radiant Sun-Gold Sickle Tail Plumes (mirror-bright cascading golden tail blades)
  const sunGoldSickle = makeCanvasTex(256, 256, true, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0.0, '#d89a1c');
    bg.addColorStop(0.32, '#f9cf52');
    bg.addColorStop(0.75, '#ffea8e');
    bg.addColorStop(1.0, '#fff6c2');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    for (let y = -h; y < h * 1.4; y += 3) {
      ctx.strokeStyle =
        y % 9 === 0
          ? 'rgba(164,104,12,0.28)'
          : y % 6 === 0
            ? 'rgba(255,236,154,0.38)'
            : 'rgba(255,252,224,0.54)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(0, y + 68);
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(w, y + 68);
      ctx.stroke();
    }

    const rg = ctx.createLinearGradient(w * 0.45, 0, w * 0.55, 0);
    rg.addColorStop(0, 'rgba(255,236,162,0)');
    rg.addColorStop(0.5, 'rgba(255,252,226,0.9)');
    rg.addColorStop(1, 'rgba(255,236,162,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(w * 0.45, 0, w * 0.1, h);
  });

  // 10. Royal Maroon Velvet & Embossed 24K Gold Okir Saddle Caparison (Golden Carousel Mounts)
  const royalVelvetGoldSaddle = makeCanvasTex(256, 256, true, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#6e1125');
    bg.addColorStop(0.5, '#580b1c');
    bg.addColorStop(1, '#460816');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#f2c856';
    ctx.lineWidth = 14;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = '#ffe590';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(24, 24, w - 48, h - 48);

    ctx.strokeStyle = 'rgba(246,204,92,0.9)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      const cx = w * 0.5 + (i % 2 === 0 ? -44 : 44);
      const cy = h * 0.5 + (i < 2 ? -44 : 44);
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, Math.PI * 1.65);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 9, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,222,120,0.88)';
      ctx.fill();
    }
    ctx.fillStyle = '#f8cf60';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, 17, 0, Math.PI * 2);
    ctx.fill();
  });

  // 11. Royal Maroon & Fine Gold-Laced Plumage (matches Lipad ng Sarimanok coaster spine & Maranao heritage)
  const royalMaroonPlumage = makeCanvasTex(256, 256, true, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0.0, '#4c0b1b');
    bg.addColorStop(0.45, '#6e1429');
    bg.addColorStop(0.82, '#8b1c36');
    bg.addColorStop(1.0, '#a62643');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    for (let y = -h; y < h * 1.4; y += 3.5) {
      ctx.strokeStyle =
        y % 7 < 3.5 ? 'rgba(42,4,12,0.34)' : 'rgba(242,196,92,0.28)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(0, y + 64);
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(w, y + 64);
      ctx.stroke();
    }
    const rg = ctx.createLinearGradient(w * 0.45, 0, w * 0.55, 0);
    rg.addColorStop(0, 'rgba(244,200,96,0)');
    rg.addColorStop(0.5, 'rgba(255,224,132,0.72)');
    rg.addColorStop(1, 'rgba(244,200,96,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(w * 0.45, 0, w * 0.1, h);
  });

  // 12. Burnished Crimson-Maroon & Gold-Tipped Covert Plumage (sculpted contrast on Sarimanok wings & flanks)
  const maroonGoldCovert = makeCanvasTex(256, 256, true, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0.0, '#5a0e20');
    bg.addColorStop(0.58, '#841932');
    bg.addColorStop(0.86, '#c77c26');
    bg.addColorStop(1.0, '#f4cb62');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    for (let y = -h; y < h * 1.4; y += 3.5) {
      ctx.strokeStyle =
        y % 7 < 3.5 ? 'rgba(54,6,18,0.3)' : 'rgba(255,218,120,0.34)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(0, y + 64);
      ctx.moveTo(w * 0.5, y);
      ctx.lineTo(w, y + 64);
      ctx.stroke();
    }
    const rg = ctx.createLinearGradient(w * 0.46, 0, w * 0.54, 0);
    rg.addColorStop(0, 'rgba(248,210,112,0)');
    rg.addColorStop(0.5, 'rgba(255,234,158,0.82)');
    rg.addColorStop(1, 'rgba(248,210,112,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(w * 0.46, 0, w * 0.08, h);
  });

  const featherScallopNormal = createOverlappingFeatherNormalMap();
  const featherBarbNormal = createFeatherBarbNormalMap();

  cachedManokTex = {
    featherBarbBump,
    featherScallopNormal,
    featherBarbNormal,
    pearlWhitePlumage,
    alabasterCovert,
    pureWhiteSickle,
    royalMaroonPlumage,
    maroonGoldCovert,
    goldenPlumage,
    antiqueGoldCovert,
    sunGoldSickle,
    legScale,
    legScaleBump,
    ivoryGoldSaddle,
    royalVelvetGoldSaddle,
  };
  return cachedManokTex;
}

// =========================================================================
// CACHED PEARL-WHITE & CHAMPAGNE-GOLD MATERIAL PALETTES
// =========================================================================

interface RoosterPalette {
  body: THREE.MeshStandardMaterial;
  covert: THREE.MeshStandardMaterial;
  sickle: THREE.MeshStandardMaterial;
  sickleSoft: THREE.MeshStandardMaterial;
  comb: THREE.MeshStandardMaterial;
  beak: THREE.MeshStandardMaterial;
  goldTrim: THREE.MeshStandardMaterial;
  quill: THREE.MeshStandardMaterial;
  leg: THREE.MeshStandardMaterial;
  claw: THREE.MeshStandardMaterial;
  eyeLid: THREE.MeshStandardMaterial;
  eyeBead: THREE.MeshStandardMaterial;
  eyeGlint: THREE.MeshBasicMaterial;
  saddle: THREE.MeshStandardMaterial;
}

type RoosterPaletteVariant = 'arch' | 'sarimanok' | 'carouselGold';

let archPalette: RoosterPalette | null = null;
let sarimanokPalette: RoosterPalette | null = null;
let carouselGoldPalette: RoosterPalette | null = null;

function getRoosterPalette(variant: RoosterPaletteVariant): RoosterPalette {
  if (variant === 'arch' && archPalette) return archPalette;
  if (variant === 'sarimanok' && sarimanokPalette) return sarimanokPalette;
  if (variant === 'carouselGold' && carouselGoldPalette) return carouselGoldPalette;

  const tex = getManokTextures();

  if (variant === 'carouselGold') {
    // Rich 24K carved metallic gold rooster for Karwahe ng Kambal na Tandang Carousel
    const goldPal: RoosterPalette = {
      body: applyFeatherNormalShader(
        new THREE.MeshStandardMaterial({
          map: tex.goldenPlumage,
          normalMap: tex.featherScallopNormal,
          normalMapType: THREE.TangentSpaceNormalMap,
          normalScale: new THREE.Vector2(0.4, 0.4),
          color: 0xffdf78,
          emissive: 0x8f5b0c,
          emissiveIntensity: 0.28,
          roughness: 0.25,
          metalness: 0.8,
        }),
        { microStrength: 0.055, sheenStrength: 0.14, freqX: 24, freqY: 20 }
      ),
      covert: applyFeatherNormalShader(
        new THREE.MeshStandardMaterial({
          map: tex.antiqueGoldCovert,
          normalMap: tex.featherBarbNormal,
          normalMapType: THREE.TangentSpaceNormalMap,
          normalScale: new THREE.Vector2(0.38, 0.38),
          color: 0xf0b840,
          emissive: 0x734408,
          emissiveIntensity: 0.24,
          roughness: 0.3,
          metalness: 0.84,
        }),
        { microStrength: 0.06, sheenStrength: 0.12, freqX: 16, freqY: 14 }
      ),
      sickle: applyFeatherNormalShader(
        new THREE.MeshStandardMaterial({
          map: tex.sunGoldSickle,
          normalMap: tex.featherBarbNormal,
          normalMapType: THREE.TangentSpaceNormalMap,
          normalScale: new THREE.Vector2(0.4, 0.4),
          color: 0xffe88c,
          emissive: 0x9c6810,
          emissiveIntensity: 0.32,
          roughness: 0.2,
          metalness: 0.86,
        }),
        { microStrength: 0.06, sheenStrength: 0.14, freqX: 16, freqY: 14 }
      ),
      sickleSoft: applyFeatherNormalShader(
        new THREE.MeshStandardMaterial({
          map: tex.sunGoldSickle,
          normalMap: tex.featherBarbNormal,
          normalMapType: THREE.TangentSpaceNormalMap,
          normalScale: new THREE.Vector2(0.38, 0.38),
          color: 0xf5c452,
          emissive: 0x82510a,
          emissiveIntensity: 0.26,
          roughness: 0.25,
          metalness: 0.82,
        }),
        { microStrength: 0.055, sheenStrength: 0.12, freqX: 16, freqY: 14 }
      ),
      comb: new THREE.MeshStandardMaterial({
        color: 0xd81c28,
        emissive: 0x6c0b14,
        emissiveIntensity: 0.36,
        roughness: 0.3,
        metalness: 0.12,
      }),
      beak: new THREE.MeshStandardMaterial({
        color: 0xde9c26,
        emissive: 0x6b4208,
        emissiveIntensity: 0.22,
        metalness: 0.78,
        roughness: 0.22,
      }),
      goldTrim: new THREE.MeshStandardMaterial({
        color: 0xfff0a4,
        emissive: 0xa67418,
        emissiveIntensity: 0.36,
        metalness: 0.9,
        roughness: 0.16,
      }),
      quill: new THREE.MeshStandardMaterial({
        color: 0xfff3bc,
        emissive: 0xa0731c,
        emissiveIntensity: 0.34,
        metalness: 0.88,
        roughness: 0.18,
      }),
      leg: new THREE.MeshStandardMaterial({
        map: tex.legScale,
        bumpMap: tex.legScaleBump,
        bumpScale: 0.048,
        color: 0xf4c248,
        emissive: 0x754a0c,
        emissiveIntensity: 0.22,
        metalness: 0.78,
        roughness: 0.28,
      }),
      claw: new THREE.MeshStandardMaterial({
        color: 0xb87c1e,
        roughness: 0.28,
        metalness: 0.74,
      }),
      eyeLid: new THREE.MeshStandardMaterial({
        color: 0xd99f28,
        roughness: 0.24,
        metalness: 0.8,
      }),
      eyeBead: new THREE.MeshStandardMaterial({
        color: 0x0d0f14,
        roughness: 0.06,
        metalness: 0.25,
      }),
      eyeGlint: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      saddle: new THREE.MeshStandardMaterial({
        map: tex.royalVelvetGoldSaddle,
        color: 0xffffff,
        emissive: 0x2a060e,
        emissiveIntensity: 0.18,
        roughness: 0.48,
        metalness: 0.24,
      }),
    };
    carouselGoldPalette = goldPal;
    return goldPal;
  }

  if (variant === 'sarimanok') {
    // Rich Royal Maroon & Hammered Gold plumage harmonized with the Lipad ng Sarimanok coaster track & sky-gates
    const sariPal: RoosterPalette = {
      body: applyFeatherNormalShader(
        new THREE.MeshStandardMaterial({
          map: tex.royalMaroonPlumage,
          normalMap: tex.featherScallopNormal,
          normalMapType: THREE.TangentSpaceNormalMap,
          normalScale: new THREE.Vector2(0.44, 0.44),
          color: 0xa6223e,
          emissive: 0x420a18,
          emissiveIntensity: 0.34,
          roughness: 0.34,
          metalness: 0.28,
        }),
        { microStrength: 0.065, sheenStrength: 0.15, freqX: 24, freqY: 20 }
      ),
      covert: applyFeatherNormalShader(
        new THREE.MeshStandardMaterial({
          map: tex.maroonGoldCovert,
          normalMap: tex.featherBarbNormal,
          normalMapType: THREE.TangentSpaceNormalMap,
          normalScale: new THREE.Vector2(0.4, 0.4),
          color: 0xdc9a46,
          emissive: 0x5c2c0e,
          emissiveIntensity: 0.28,
          roughness: 0.32,
          metalness: 0.48,
        }),
        { microStrength: 0.06, sheenStrength: 0.13, freqX: 16, freqY: 14 }
      ),
      sickle: applyFeatherNormalShader(
        new THREE.MeshStandardMaterial({
          map: tex.sunGoldSickle,
          normalMap: tex.featherBarbNormal,
          normalMapType: THREE.TangentSpaceNormalMap,
          normalScale: new THREE.Vector2(0.4, 0.4),
          color: 0xf9d874,
          emissive: 0x8f5f12,
          emissiveIntensity: 0.32,
          roughness: 0.24,
          metalness: 0.78,
        }),
        { microStrength: 0.06, sheenStrength: 0.14, freqX: 16, freqY: 14 }
      ),
      sickleSoft: applyFeatherNormalShader(
        new THREE.MeshStandardMaterial({
          map: tex.maroonGoldCovert,
          normalMap: tex.featherBarbNormal,
          normalMapType: THREE.TangentSpaceNormalMap,
          normalScale: new THREE.Vector2(0.4, 0.4),
          color: 0xb02844,
          emissive: 0x4c0c1c,
          emissiveIntensity: 0.32,
          roughness: 0.32,
          metalness: 0.34,
        }),
        { microStrength: 0.06, sheenStrength: 0.14, freqX: 16, freqY: 14 }
      ),
      // Bright luminous scarlet-crimson crest & wattles for crisp rooster silhouette contrast over royal maroon
      comb: new THREE.MeshStandardMaterial({
        color: 0xf4243a,
        emissive: 0x8e0e1e,
        emissiveIntensity: 0.48,
        roughness: 0.28,
        metalness: 0.08,
      }),
      beak: new THREE.MeshStandardMaterial({
        color: 0xf4c856,
        emissive: 0x7c5310,
        emissiveIntensity: 0.28,
        metalness: 0.72,
        roughness: 0.22,
      }),
      goldTrim: new THREE.MeshStandardMaterial({
        color: 0xf8dc88,
        emissive: 0x9c701c,
        emissiveIntensity: 0.38,
        metalness: 0.84,
        roughness: 0.2,
      }),
      quill: new THREE.MeshStandardMaterial({
        color: 0xffeaa2,
        emissive: 0x9c721e,
        emissiveIntensity: 0.36,
        metalness: 0.84,
        roughness: 0.2,
      }),
      leg: new THREE.MeshStandardMaterial({
        map: tex.legScale,
        bumpMap: tex.legScaleBump,
        bumpScale: 0.046,
        color: 0xf0be4a,
        emissive: 0x6e470c,
        emissiveIntensity: 0.24,
        metalness: 0.68,
        roughness: 0.3,
      }),
      claw: new THREE.MeshStandardMaterial({
        color: 0xc28624,
        roughness: 0.28,
        metalness: 0.62,
      }),
      eyeLid: new THREE.MeshStandardMaterial({
        color: 0xf0c252,
        roughness: 0.26,
        metalness: 0.72,
      }),
      eyeBead: new THREE.MeshStandardMaterial({
        color: 0x0d0f14,
        roughness: 0.06,
        metalness: 0.25,
      }),
      eyeGlint: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      saddle: new THREE.MeshStandardMaterial({
        map: tex.royalVelvetGoldSaddle,
        color: 0xffffff,
        roughness: 0.48,
        metalness: 0.24,
      }),
    };
    sarimanokPalette = sariPal;
    return sariPal;
  }

  // Pure pearl-white plumage with warm champagne-gold trim for Entrance Arch Twin Guardians & Plaza Monument
  const pal: RoosterPalette = {
    body: applyFeatherNormalShader(
      new THREE.MeshStandardMaterial({
        map: tex.pearlWhitePlumage,
        normalMap: tex.featherScallopNormal,
        normalMapType: THREE.TangentSpaceNormalMap,
        normalScale: new THREE.Vector2(0.36, 0.36),
        color: 0xffffff,
        emissive: 0x2e2c28,
        emissiveIntensity: 0.16,
        roughness: 0.38,
        metalness: 0.04,
      }),
      { microStrength: 0.05, sheenStrength: 0.1, freqX: 24, freqY: 20 }
    ),
    covert: applyFeatherNormalShader(
      new THREE.MeshStandardMaterial({
        map: tex.alabasterCovert,
        normalMap: tex.featherBarbNormal,
        normalMapType: THREE.TangentSpaceNormalMap,
        normalScale: new THREE.Vector2(0.34, 0.34),
        color: 0xf4efe6,
        emissive: 0x292622,
        emissiveIntensity: 0.13,
        roughness: 0.44,
        metalness: 0.05,
      }),
      { microStrength: 0.05, sheenStrength: 0.09, freqX: 16, freqY: 14 }
    ),
    sickle: applyFeatherNormalShader(
      new THREE.MeshStandardMaterial({
        map: tex.pureWhiteSickle,
        normalMap: tex.featherBarbNormal,
        normalMapType: THREE.TangentSpaceNormalMap,
        normalScale: new THREE.Vector2(0.36, 0.36),
        color: 0xffffff,
        emissive: 0x343330,
        emissiveIntensity: 0.18,
        roughness: 0.28,
        metalness: 0.06,
      }),
      { microStrength: 0.05, sheenStrength: 0.1, freqX: 16, freqY: 14 }
    ),
    sickleSoft: applyFeatherNormalShader(
      new THREE.MeshStandardMaterial({
        map: tex.pureWhiteSickle,
        normalMap: tex.featherBarbNormal,
        normalMapType: THREE.TangentSpaceNormalMap,
        normalScale: new THREE.Vector2(0.34, 0.34),
        color: 0xf7f3ea,
        emissive: 0x2e2c28,
        emissiveIntensity: 0.15,
        roughness: 0.34,
        metalness: 0.05,
      }),
      { microStrength: 0.05, sheenStrength: 0.09, freqX: 16, freqY: 14 }
    ),
    // Crimson red STRICTLY restricted to head comb, earlobes & wattles
    comb: new THREE.MeshStandardMaterial({
      color: 0xd01c28,
      emissive: 0x620b12,
      emissiveIntensity: 0.32,
      roughness: 0.36,
      metalness: 0.04,
    }),
    // Soft warm champagne-gold beak & legs
    beak: new THREE.MeshStandardMaterial({
      color: 0xe6be63,
      emissive: 0x5c4212,
      emissiveIntensity: 0.2,
      metalness: 0.46,
      roughness: 0.28,
    }),
    goldTrim: new THREE.MeshStandardMaterial({
      color: 0xecd07c,
      emissive: 0x8a671e,
      emissiveIntensity: 0.3,
      metalness: 0.78,
      roughness: 0.24,
    }),
    quill: new THREE.MeshStandardMaterial({
      color: 0xf8f0dc,
      emissive: 0x5c4e32,
      emissiveIntensity: 0.22,
      metalness: 0.42,
      roughness: 0.26,
    }),
    leg: new THREE.MeshStandardMaterial({
      map: tex.legScale,
      bumpMap: tex.legScaleBump,
      bumpScale: 0.044,
      color: 0xe8c268,
      emissive: 0x523b10,
      emissiveIntensity: 0.16,
      metalness: 0.34,
      roughness: 0.4,
    }),
    claw: new THREE.MeshStandardMaterial({
      color: 0xc9a86a,
      roughness: 0.34,
      metalness: 0.28,
    }),
    eyeLid: new THREE.MeshStandardMaterial({
      color: 0xe8d9b8,
      roughness: 0.34,
      metalness: 0.24,
    }),
    eyeBead: new THREE.MeshStandardMaterial({
      color: 0x101216,
      roughness: 0.08,
      metalness: 0.25,
    }),
    eyeGlint: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    saddle: new THREE.MeshStandardMaterial({
      map: tex.ivoryGoldSaddle,
      color: 0xffffff,
      roughness: 0.56,
      metalness: 0.16,
    }),
  };

  archPalette = pal;
  return pal;
}

/** Shared Royal Maroon plumage material harmonized with the Lipad ng Sarimanok coaster spine. */
export function getPearlWhitePlumageMaterial(): THREE.MeshStandardMaterial {
  return getRoosterPalette('sarimanok').body;
}

/** Shared Hammered Antique Gold material harmonized with the Lipad ng Sarimanok coaster rail. */
export function getChampagneGoldMaterial(): THREE.MeshStandardMaterial {
  return getRoosterPalette('sarimanok').goldTrim;
}

// =========================================================================
// 1. SCULPTED ROOSTER (PEARL-WHITE ARCH GUARDIANS & GOLDEN CAROUSEL MOUNTS)
//    Seamless S-curve body-to-neck loft, calm classic round eyes,
//    19-blade sickle tail, crimson comb/earlobes/wattles!
// =========================================================================

export function buildDetailedRooster(scale: number, isCarousel: boolean): THREE.Group {
  const g = new THREE.Group();
  const pal = getRoosterPalette(isCarousel ? 'carouselGold' : 'arch');

  // -----------------------------------------------------------------------
  // A. SEAMLESS LOFTED BODY-TO-NECK HULL & CONTOUR-HUGGING BREAST PLUMAGE
  // -----------------------------------------------------------------------
  const bodyMesh = new THREE.Mesh(getSculptedRoosterBodyGeometry(), pal.body);
  g.add(bodyMesh);

  // Full contour-hugging breast & rounded belly feather scallops following the proud puffed keel
  const chestBladeGeo = createFeatherBladeGeometry({
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.06, -0.2, 0),
      new THREE.Vector3(-0.02, -0.42, 0),
    ],
    segments: 8,
    maxWidth: 0.26,
    thickness: 0.028,
    camber: 0.02,
    upHint: new THREE.Vector3(0, 0, 1),
  });
  for (let row = 0; row < 2; row++) {
    const count = row === 0 ? 5 : 4;
    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
      const ang = frac * 1.18;
      const plume = new THREE.Mesh(chestBladeGeo, row === 0 ? pal.covert : pal.body);
      plume.position.set(
        0.92 + Math.cos(ang) * 0.21 - row * 0.08,
        1.8 - row * 0.28,
        Math.sin(ang) * 0.5
      );
      plume.rotation.y = -ang;
      plume.rotation.z = -0.26 - row * 0.14;
      g.add(plume);
    }
  }

  // Soft rounded underbelly keel scallop plumage for crisp low-angle fullness on pedestals & carousel
  const bellyBladeGeo = createFeatherBladeGeometry({
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.24, -0.04, 0),
      new THREE.Vector3(-0.48, 0.04, 0),
    ],
    segments: 8,
    maxWidth: 0.24,
    thickness: 0.024,
    camber: 0.016,
    upHint: new THREE.Vector3(0, 0, 1),
  });
  for (let bi = -1; bi <= 1; bi++) {
    const bp = new THREE.Mesh(bellyBladeGeo, bi === 0 ? pal.body : pal.covert);
    bp.position.set(0.32 - Math.abs(bi) * 0.12, 0.67 + Math.abs(bi) * 0.09, bi * 0.24);
    bp.rotation.x = bi * 0.34;
    bp.rotation.z = 0.08;
    g.add(bp);
  }

  // Delicate Filipino Collar Filigree & Sun Medallion fitted around the fuller puffed chest
  const collarArc = new THREE.Mesh(
    new THREE.TorusGeometry(0.49, 0.034, 7, 22, Math.PI * 1.14),
    pal.goldTrim
  );
  collarArc.position.set(0.75, 1.78, 0);
  collarArc.rotation.set(Math.PI / 2, 0.36, -Math.PI * 0.57);
  g.add(collarArc);

  const chestMedallion = new THREE.Mesh(new THREE.OctahedronGeometry(0.105, 0), pal.goldTrim);
  chestMedallion.scale.set(0.42, 1.2, 0.96);
  chestMedallion.position.set(1.18, 1.62, 0);
  g.add(chestMedallion);

  // Carousel Mount Exclusive: Contoured Royal Velvet & Gold Okir Saddle Caparison draped over the wider flanks
  if (isCarousel) {
    const saddleCloth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.78, 0.86, 18, 1, true, -Math.PI * 0.34, Math.PI * 0.68),
      pal.saddle
    );
    saddleCloth.rotation.z = Math.PI / 2;
    saddleCloth.rotation.x = -Math.PI / 2;
    saddleCloth.position.set(-0.08, 1.4, 0);
    saddleCloth.scale.set(1.01, 1.0, 0.8);
    g.add(saddleCloth);

    const pommel = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.036, 6, 16, Math.PI), pal.goldTrim);
    pommel.position.set(0.34, 1.9, 0);
    pommel.rotation.y = Math.PI / 2;
    pommel.rotation.x = -0.24;
    g.add(pommel);

    const cantle = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.04, 6, 16, Math.PI), pal.goldTrim);
    cantle.position.set(-0.48, 1.88, 0);
    cantle.rotation.y = Math.PI / 2;
    cantle.rotation.x = 0.26;
    g.add(cantle);
  }

  // -----------------------------------------------------------------------
  // B. CONTOUR-HUGGING 2-TIER NECK HACKLE CAPE
  //    Full tapered lanceolate blades flowing smoothly along the sturdy rooster neck
  // -----------------------------------------------------------------------
  const hackleGeo = createFeatherBladeGeometry({
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.04, -0.25, 0.012),
      new THREE.Vector3(0.11, -0.54, 0),
    ],
    segments: 10,
    maxWidth: 0.175,
    thickness: 0.024,
    camber: 0.014,
    tipSharpness: 1.75,
    upHint: new THREE.Vector3(0, 0, 1),
  });

  const hackleRings: { y: number; x: number; rad: number; n: number; sc: number; flare: number }[] = [
    { y: 2.52, x: 0.86, rad: 0.24, n: 10, sc: 0.88, flare: 0.15 },
    { y: 2.16, x: 0.78, rad: 0.36, n: 12, sc: 1.12, flare: 0.28 },
  ];
  hackleRings.forEach((ring, rIdx) => {
    for (let i = 0; i < ring.n; i++) {
      const a = ((i + rIdx * 0.5) / ring.n) * Math.PI * 2;
      const hk = new THREE.Mesh(
        hackleGeo,
        (i + rIdx) % 2 === 0 ? pal.body : pal.covert
      );
      hk.position.set(ring.x + Math.cos(a) * ring.rad, ring.y, Math.sin(a) * ring.rad);
      hk.rotation.y = -a;
      hk.rotation.z = ring.flare + Math.cos(a) * 0.08;
      hk.scale.setScalar(ring.sc);
      g.add(hk);
    }
  });

  // -----------------------------------------------------------------------
  // C. SERENE REFINED HEAD, CLASSIC ROUND DARK-BEAD EYES & HEAD-ONLY RED
  //    NO angry brow ridges, NO fiery iris, NO red cheek patches!
  // -----------------------------------------------------------------------
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.325, 16, 14), pal.body);
  head.scale.set(1.12, 0.98, 0.86);
  head.position.set(0.96, 2.84, 0);
  g.add(head);

  for (const s of [-1, 1]) {
    // Gentle neutral pearl-gold eyelid rim (zero angry slant or overhanging brow!)
    const eyeLid = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.014, 6, 14), pal.eyeLid);
    eyeLid.position.set(1.06, 2.885, s * 0.258);
    eyeLid.rotation.y = s * 0.34;
    g.add(eyeLid);

    // Classic calm round glossy dark-bead bird eye + subtle specular catchlight
    const eyeBead = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), pal.eyeBead);
    eyeBead.position.set(1.065, 2.885, s * 0.252);
    g.add(eyeBead);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.011, 5, 4), pal.eyeGlint);
    glint.position.set(1.095, 2.908, s * 0.292);
    g.add(glint);

    // Small sculpted crimson earlobe (head-only red)
    const earLobe = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), pal.comb);
    earLobe.scale.set(0.95, 1.12, 0.4);
    earLobe.position.set(0.91, 2.75, s * 0.268);
    g.add(earLobe);
  }

  // Graceful Curved Champagne-Gold Two-Part Beak
  const upperBeakGeo = createTaperedCurveGeometry(
    [
      new THREE.Vector3(1.18, 2.86, 0),
      new THREE.Vector3(1.37, 2.85, 0),
      new THREE.Vector3(1.52, 2.8, 0),
      new THREE.Vector3(1.6, 2.725, 0),
    ],
    0.108,
    0.012,
    10,
    8,
    0.82
  );
  g.add(new THREE.Mesh(upperBeakGeo, pal.beak));

  const lowerBeakGeo = createTaperedCurveGeometry(
    [
      new THREE.Vector3(1.18, 2.75, 0),
      new THREE.Vector3(1.33, 2.735, 0),
      new THREE.Vector3(1.45, 2.725, 0),
    ],
    0.074,
    0.013,
    8,
    7,
    0.78
  );
  g.add(new THREE.Mesh(lowerBeakGeo, pal.beak));

  const cere = new THREE.Mesh(new THREE.SphereGeometry(0.082, 8, 6), pal.beak);
  cere.scale.set(1.06, 0.74, 0.88);
  cere.position.set(1.22, 2.89, 0);
  g.add(cere);

  // 7-Point Sculpted Serrated Crimson Comb (head-only red)
  const combBaseGeo = createTaperedCurveGeometry(
    [
      new THREE.Vector3(1.21, 2.98, 0),
      new THREE.Vector3(1.02, 3.12, 0),
      new THREE.Vector3(0.76, 3.13, 0),
      new THREE.Vector3(0.52, 3.04, 0),
    ],
    0.07,
    0.056,
    10,
    7,
    0.55
  );
  g.add(new THREE.Mesh(combBaseGeo, pal.comb));

  const combTeeth: [number, number, number, number, number][] = [
    [1.18, 3.08, 0.078, 1.3, -0.24],
    [1.08, 3.19, 0.088, 1.6, -0.12],
    [0.97, 3.26, 0.096, 1.8, -0.02],
    [0.85, 3.27, 0.1, 1.88, 0.08],
    [0.73, 3.22, 0.092, 1.74, 0.2],
    [0.62, 3.15, 0.084, 1.54, 0.32],
    [0.52, 3.07, 0.076, 1.34, 0.46],
  ];
  combTeeth.forEach(([cx, cy, rad, sy, rz]) => {
    const tooth = new THREE.Mesh(new THREE.SphereGeometry(rad, 8, 6), pal.comb);
    tooth.scale.set(0.72, sy, 0.34);
    tooth.position.set(cx, cy, 0);
    tooth.rotation.z = rz;
    g.add(tooth);
  });

  // Sculpted Twin Hanging Crimson Wattles (head-only red)
  for (const s of [-1, 1]) {
    const wattle = new THREE.Mesh(
      createTaperedCurveGeometry(
        [
          new THREE.Vector3(1.15, 2.69, s * 0.078),
          new THREE.Vector3(1.17, 2.54, s * 0.108),
          new THREE.Vector3(1.12, 2.41, s * 0.095),
        ],
        0.054,
        0.08,
        7,
        7,
        0.46
      ),
      pal.comb
    );
    g.add(wattle);
  }

  // -----------------------------------------------------------------------
  // D. FULLER 3-ROW SCALLOPED FOLDED WINGS HUGGING THE PLUMPER FLANKS
  // -----------------------------------------------------------------------
  const wingCovertGeo = createFeatherBladeGeometry({
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.24, -0.055, 0.04),
      new THREE.Vector3(-0.5, -0.08, 0.02),
    ],
    segments: 8,
    maxWidth: 0.26,
    thickness: 0.032,
    camber: 0.022,
    tipSharpness: 1.15,
    upHint: new THREE.Vector3(0, 1, 0),
  });

  const wingPrimaryGeo = createFeatherBladeGeometry({
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.36, -0.025, 0.035),
      new THREE.Vector3(-0.78, 0.075, -0.045),
      new THREE.Vector3(-1.08, 0.22, -0.12),
    ],
    segments: 12,
    maxWidth: 0.24,
    thickness: 0.03,
    camber: 0.02,
    tipSharpness: 1.65,
    upHint: new THREE.Vector3(0, 1, 0),
  });

  for (const s of [-1, 1]) {
    // Full sculpted shoulder bow hugging the wider plump torso flank
    const wingBow = new THREE.Mesh(new THREE.SphereGeometry(0.56, 14, 10), pal.body);
    wingBow.scale.set(1.26, 0.76, 0.34);
    wingBow.position.set(0.06, 1.5, s * 0.67);
    wingBow.rotation.set(s * 0.16, -s * 0.14, -0.14);
    g.add(wingBow);

    // Row 1: 5 Full Upper Shoulder Coverts
    for (let k = 0; k < 5; k++) {
      const f = new THREE.Mesh(wingCovertGeo, pal.body);
      f.position.set(0.45 - k * 0.18, 1.62 - k * 0.05, s * (0.76 - k * 0.018));
      f.rotation.set(s * 0.18, -s * 0.12, -0.24 - k * 0.05);
      f.scale.set(0.92, 0.94, s);
      g.add(f);
    }

    // Row 2: 6 Lush Scalloped Median Secondary Coverts
    for (let k = 0; k < 6; k++) {
      const f = new THREE.Mesh(wingCovertGeo, pal.covert);
      f.position.set(0.36 - k * 0.19, 1.4 - k * 0.04, s * (0.81 - k * 0.022));
      f.rotation.set(s * 0.14, -s * 0.16, -0.16 - k * 0.05);
      f.scale.set(1.12, 1.04, s);
      g.add(f);
    }

    // Row 3: 5 Broad Sweeping Primary Flight Feathers tucking gracefully toward the tail base
    for (let k = 0; k < 5; k++) {
      const f = new THREE.Mesh(
        wingPrimaryGeo,
        k % 2 === 0 ? pal.sickle : pal.covert
      );
      f.position.set(-0.08 - k * 0.1, 1.24 + k * 0.048, s * (0.76 - k * 0.036));
      f.rotation.set(s * 0.12, -s * (0.15 + k * 0.03), -0.05 + k * 0.07);
      f.scale.set(1.02 - k * 0.04, 0.98, s);
      g.add(f);
    }
  }

  // -----------------------------------------------------------------------
  // E. HERO 3-TIER PURE PEARL-WHITE SWEEPING SICKLE TAIL (19 SILKY BLADES)
  //    ZERO black or dark colors — pure snow-white & pearl-ivory plumes
  //    with subtle champagne-gold quills and graceful cascading taper!
  // -----------------------------------------------------------------------
  const primarySickleSpecs: {
    zPeak: number;
    yPeak: number;
    xPeak: number;
    xTip: number;
    yTip: number;
    zTip: number;
    w: number;
    twist: number;
    soft: boolean;
  }[] = [
    { zPeak: 0.0, yPeak: 3.64, xPeak: -1.66, xTip: -2.48, yTip: 2.02, zTip: 0.0, w: 0.34, twist: 0.0, soft: false },
    { zPeak: 0.18, yPeak: 3.44, xPeak: -1.6, xTip: -2.35, yTip: 1.98, zTip: 0.3, w: 0.3, twist: 0.24, soft: true },
    { zPeak: -0.18, yPeak: 3.44, xPeak: -1.6, xTip: -2.35, yTip: 1.98, zTip: -0.3, w: 0.3, twist: -0.24, soft: true },
    { zPeak: 0.36, yPeak: 3.12, xPeak: -1.5, xTip: -2.16, yTip: 1.88, zTip: 0.52, w: 0.27, twist: 0.4, soft: false },
    { zPeak: -0.36, yPeak: 3.12, xPeak: -1.5, xTip: -2.16, yTip: 1.88, zTip: -0.52, w: 0.27, twist: -0.4, soft: false },
  ];

  primarySickleSpecs.forEach((sp) => {
    const pts = [
      new THREE.Vector3(-0.68, 1.56, sp.zPeak * 0.2),
      new THREE.Vector3(-1.02, 2.42, sp.zPeak * 0.54),
      new THREE.Vector3(sp.xPeak, sp.yPeak, sp.zPeak),
      new THREE.Vector3((sp.xPeak + sp.xTip) * 0.52, sp.yPeak - 0.5, (sp.zPeak + sp.zTip) * 0.54),
      new THREE.Vector3(sp.xTip, sp.yTip, sp.zTip),
    ];
    const blade = new THREE.Mesh(
      createFeatherBladeGeometry({
        points: pts,
        segments: 22,
        maxWidth: sp.w,
        thickness: 0.038,
        camber: 0.024,
        asymmetry: 0.12,
        bankAngle: sp.twist * 0.42,
        tipTwist: sp.twist * 0.62,
        tipSharpness: 1.65,
        upHint: new THREE.Vector3(0, 0, 1),
      }),
      sp.soft ? pal.sickleSoft : pal.sickle
    );
    g.add(blade);

    // Delicate pearlescent pearl-ivory rachis quill along the sweeping white tail ridge
    const quill = new THREE.Mesh(
      createTaperedCurveGeometry(pts, 0.017, 0.004, 16, 5),
      pal.quill
    );
    g.add(quill);
  });

  // Tier 2 — 6 Silky Pure-White Lesser Sickle Plumes nested smoothly underneath
  const lesserSickleSpecs: {
    zPeak: number;
    yPeak: number;
    xPeak: number;
    xTip: number;
    yTip: number;
    zTip: number;
    w: number;
    twist: number;
    soft: boolean;
  }[] = [
    { zPeak: 0.11, yPeak: 2.9, xPeak: -1.48, xTip: -2.08, yTip: 1.72, zTip: 0.2, w: 0.26, twist: 0.18, soft: false },
    { zPeak: -0.11, yPeak: 2.9, xPeak: -1.48, xTip: -2.08, yTip: 1.72, zTip: -0.2, w: 0.26, twist: -0.18, soft: false },
    { zPeak: 0.29, yPeak: 2.68, xPeak: -1.4, xTip: -1.96, yTip: 1.62, zTip: 0.44, w: 0.24, twist: 0.34, soft: true },
    { zPeak: -0.29, yPeak: 2.68, xPeak: -1.4, xTip: -1.96, yTip: 1.62, zTip: -0.44, w: 0.24, twist: -0.34, soft: true },
    { zPeak: 0.46, yPeak: 2.4, xPeak: -1.32, xTip: -1.8, yTip: 1.5, zTip: 0.64, w: 0.22, twist: 0.46, soft: false },
    { zPeak: -0.46, yPeak: 2.4, xPeak: -1.32, xTip: -1.8, yTip: 1.5, zTip: -0.64, w: 0.22, twist: -0.46, soft: false },
  ];

  lesserSickleSpecs.forEach((sp) => {
    const pts = [
      new THREE.Vector3(-0.7, 1.5, sp.zPeak * 0.22),
      new THREE.Vector3(-1.04, 2.1, sp.zPeak * 0.6),
      new THREE.Vector3(sp.xPeak, sp.yPeak, sp.zPeak),
      new THREE.Vector3(sp.xTip, sp.yTip, sp.zTip),
    ];
    const blade = new THREE.Mesh(
      createFeatherBladeGeometry({
        points: pts,
        segments: 16,
        maxWidth: sp.w,
        thickness: 0.032,
        camber: 0.02,
        bankAngle: sp.twist * 0.38,
        tipTwist: sp.twist * 0.48,
        tipSharpness: 1.55,
        upHint: new THREE.Vector3(0, 0, 1),
      }),
      sp.soft ? pal.covert : pal.sickle
    );
    g.add(blade);
  });

  // Tier 3 — 8 Contour-Hugging Saddle Hackles & Rump Covert Plumes draped over the fuller hips
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const frac = k / 3;
      const sx = -0.54 - frac * 0.26;
      const sy = 1.78 - frac * 0.07;
      const sz = s * (0.26 + frac * 0.22);
      const pts = [
        new THREE.Vector3(sx, sy, sz),
        new THREE.Vector3(sx - 0.34, sy + 0.06 - frac * 0.13, sz + s * 0.16),
        new THREE.Vector3(sx - 0.64, sy - 0.36 - frac * 0.15, sz + s * 0.24),
      ];
      const drape = new THREE.Mesh(
        createFeatherBladeGeometry({
          points: pts,
          segments: 12,
          maxWidth: 0.22 - frac * 0.022,
          thickness: 0.026,
          camber: 0.015,
          bankAngle: s * (0.42 + frac * 0.2),
          tipTwist: s * 0.22,
          tipSharpness: 1.75,
          upHint: new THREE.Vector3(0, 1, 0),
        }),
        k % 2 === 0 ? pal.body : pal.covert
      );
      g.add(drape);
    }
  }

  // -----------------------------------------------------------------------
  // F. PLUMP FEATHERED DRUMSTICKS, STURDY SCALED LEGS, SPURS & GRIPPING TALONS
  //    Grounded flush at y = 0.0 with fuller feathered chicken thighs
  // -----------------------------------------------------------------------
  const thighFluffGeo = createFeatherBladeGeometry({
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.02, -0.18, 0.04),
      new THREE.Vector3(-0.05, -0.34, 0.01),
    ],
    segments: 7,
    maxWidth: 0.2,
    thickness: 0.024,
    camber: 0.016,
    upHint: new THREE.Vector3(1, 0, 0),
  });

  for (const sz of [-0.3, 0.3]) {
    const sgn = sz < 0 ? -1 : 1;

    // Plump sculpted feathered drumstick upper thigh seamlessly merging into the fuller flank
    const upperThigh = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), pal.body);
    upperThigh.scale.set(1.18, 1.16, 0.94);
    upperThigh.position.set(0.04, 1.04, sz + sgn * 0.03);
    g.add(upperThigh);

    const lowerThigh = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.36, 10), pal.body);
    lowerThigh.rotation.x = Math.PI;
    lowerThigh.rotation.z = -0.05;
    lowerThigh.position.set(0.03, 0.82, sz);
    g.add(lowerThigh);

    // 3 soft overlapping drumstick fluff plumes accentuating the plump chicken leg silhouette
    for (let ti = -1; ti <= 1; ti++) {
      const tuft = new THREE.Mesh(thighFluffGeo, ti === 0 ? pal.covert : pal.body);
      tuft.position.set(0.05 + ti * 0.14, 1.02, sz + sgn * (0.24 - Math.abs(ti) * 0.04));
      tuft.rotation.y = sgn * (ti * 0.45);
      tuft.rotation.x = sgn * 0.14;
      tuft.scale.set(1, 1, sgn);
      g.add(tuft);
    }

    const hockCollar = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.048, 6, 10), pal.covert);
    hockCollar.rotation.x = Math.PI / 2;
    hockCollar.position.set(0.02, 0.7, sz);
    g.add(hockCollar);

    const shankGeo = createTaperedCurveGeometry(
      [
        new THREE.Vector3(0.03, 0.7, sz),
        new THREE.Vector3(-0.02, 0.42, sz),
        new THREE.Vector3(0.04, 0.072, sz),
      ],
      0.076,
      0.054,
      8,
      9
    );
    g.add(new THREE.Mesh(shankGeo, pal.leg));

    const spurGeo = createTaperedCurveGeometry(
      [
        new THREE.Vector3(-0.02, 0.28, sz - sgn * 0.02),
        new THREE.Vector3(-0.13, 0.31, sz - sgn * 0.05),
        new THREE.Vector3(-0.22, 0.37, sz - sgn * 0.07),
      ],
      0.036,
      0.005,
      8,
      6
    );
    g.add(new THREE.Mesh(spurGeo, pal.claw));

    const ankle = new THREE.Mesh(new THREE.SphereGeometry(0.058, 8, 6), pal.leg);
    ankle.position.set(0.04, 0.066, sz);
    g.add(ankle);

    const toeSpecs: { ang: number; len: number }[] = [
      { ang: -0.46, len: 0.34 },
      { ang: 0.0, len: 0.41 },
      { ang: 0.46, len: 0.34 },
    ];
    toeSpecs.forEach(({ ang, len }) => {
      const dx = Math.cos(ang);
      const dz = -Math.sin(ang);
      const toeGeo = createTaperedCurveGeometry(
        [
          new THREE.Vector3(0.04, 0.052, sz),
          new THREE.Vector3(0.04 + dx * (len * 0.55), 0.042, sz + dz * (len * 0.55)),
          new THREE.Vector3(0.04 + dx * len, 0.032, sz + dz * len),
        ],
        0.031,
        0.02,
        6,
        6
      );
      g.add(new THREE.Mesh(toeGeo, pal.leg));

      const clawGeo = createTaperedCurveGeometry(
        [
          new THREE.Vector3(0.04 + dx * len, 0.032, sz + dz * len),
          new THREE.Vector3(0.04 + dx * (len + 0.065), 0.026, sz + dz * (len + 0.065)),
          new THREE.Vector3(0.04 + dx * (len + 0.1), 0.004, sz + dz * (len + 0.1)),
        ],
        0.02,
        0.004,
        6,
        5
      );
      g.add(new THREE.Mesh(clawGeo, pal.claw));
    });

    const backToeGeo = createTaperedCurveGeometry(
      [
        new THREE.Vector3(0.02, 0.052, sz),
        new THREE.Vector3(-0.13, 0.034, sz),
      ],
      0.028,
      0.018,
      5,
      6
    );
    g.add(new THREE.Mesh(backToeGeo, pal.leg));

    const backClawGeo = createTaperedCurveGeometry(
      [
        new THREE.Vector3(-0.13, 0.034, sz),
        new THREE.Vector3(-0.19, 0.022, sz),
        new THREE.Vector3(-0.22, 0.004, sz),
      ],
      0.018,
      0.004,
      5,
      5
    );
    g.add(new THREE.Mesh(backClawGeo, pal.claw));
  }

  g.scale.setScalar(scale);
  return g;
}

// =========================================================================
// 2. REFINED PEARL-WHITE & CHAMPAGNE-GOLD LIPAD NG SARIMANOK UPGRADE KIT
//    Serene round dark-bead eyes (zero angry brows!), pure pearl-white body,
//    wings & 9-plume sickle tail, subtle warm champagne-gold accents,
//    crimson red STRICTLY on the head crest & tiny throat wattles!
// =========================================================================

export interface SarimanokGliderMaterials {
  gold: THREE.MeshStandardMaterial;
  crimson: THREE.MeshStandardMaterial;
  emerald: THREE.MeshStandardMaterial;
  magenta: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  orb: THREE.MeshStandardMaterial;
  maroon: THREE.MeshStandardMaterial;
}

let cachedSarimanokBodyGeo: THREE.BufferGeometry | null = null;

/**
 * Continuous seamless parametric lofted avian rooster body for the Lipad ng Sarimanok
 * glider (local sw coords: +Z forward, +Y up).
 * Flows in one unbroken organic form from the upswept tail-root rump, beneath a full
 * plumply curved chicken belly & rounded breastbone keel (zero flat bottom!), up into
 * a boldly puffed upright rooster chest and short muscular neck.
 */
function getSarimanokBodyHullGeometry(): THREE.BufferGeometry {
  if (cachedSarimanokBodyGeo) return cachedSarimanokBodyGeo;

  const spineCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0, -1.78, -1.04), // Tail-root rump apex (curves up smoothly into tail)
      new THREE.Vector3(0, -1.84, -0.68), // Upswept lower rump
      new THREE.Vector3(0, -1.94, -0.22), // Plump rounded chicken belly beneath cockpit
      new THREE.Vector3(0, -2.0, 0.28),   // Deepest curved rooster breastbone keel
      new THREE.Vector3(0, -1.94, 0.72),  // Sweeping lower-breast curve
      new THREE.Vector3(0, -1.82, 0.98),  // Proud puffed upright rooster chest
      new THREE.Vector3(0, -1.64, 1.07),  // Short thick muscular upright neck
      new THREE.Vector3(0, -1.48, 1.11),  // Upper neck collar
      new THREE.Vector3(0, -1.42, 1.13),  // Smoothly tucked inside cranium
    ],
    false,
    'catmullrom',
    0.5
  );

  // [s, ventralFrontRadius, dorsalBackRadius, lateralWidth]
  // Notice the pronounced avian belly/keel arch from s=0.12 (0.28) -> s=0.48 (0.52) -> s=0.80 (0.44)!
  const profileKeys: [number, number, number, number][] = [
    [0.0, 0.06, 0.06, 0.06],   // Sleek tapered tail-root rump apex
    [0.12, 0.28, 0.24, 0.34],  // Upswept under-rump taper
    [0.28, 0.44, 0.32, 0.54],  // Plump rounded flanks & thigh pocket
    [0.48, 0.52, 0.36, 0.62],  // Deepest lushly curved chicken belly & rounded keel
    [0.66, 0.48, 0.36, 0.56],  // Forward-curving breastbone keel sweep
    [0.80, 0.44, 0.31, 0.46],  // Proud puffed upright rooster chest swell
    [0.90, 0.28, 0.24, 0.30],  // Short muscular rooster lower neck
    [0.96, 0.21, 0.21, 0.22],  // Compact upper neck collar under head
    [1.0, 0.08, 0.08, 0.08],   // Closed crown tip inside skull
  ];

  const sampleProfile = (s: number): [number, number, number] => {
    for (let i = 0; i < profileKeys.length - 1; i++) {
      const a = profileKeys[i];
      const b = profileKeys[i + 1];
      if (s >= a[0] && s <= b[0]) {
        const u = (s - a[0]) / Math.max(1e-5, b[0] - a[0]);
        const sm = u * u * (3 - 2 * u);
        return [
          a[1] + (b[1] - a[1]) * sm,
          a[2] + (b[2] - a[2]) * sm,
          a[3] + (b[3] - a[3]) * sm,
        ];
      }
    }
    const last = profileKeys[profileKeys.length - 1];
    return [last[1], last[2], last[3]];
  };

  const segs = 34;
  const radSegs = 22;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const P = new THREE.Vector3();
  const T = new THREE.Vector3();
  const N = new THREE.Vector3();

  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    spineCurve.getPointAt(s, P);
    spineCurve.getTangentAt(s, T).normalize();
    // Ventral/forward normal in YZ plane: (0, -T.z, T.y)
    // Points straight DOWN along the belly keel and smoothly rotates FORWARD along the puffed chest!
    N.set(0, -T.z, T.y).normalize();
    const [rFront, rBack, rLat] = sampleProfile(s);
    // Gentle avian teardrop keel fullness along the mid-belly so underside is organically rounded
    const keelFactor = Math.sin(THREE.MathUtils.clamp((s - 0.08) / 0.74, 0, 1) * Math.PI);

    for (let k = 0; k < radSegs; k++) {
      const a = (k / radSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const keelBump = ca > 0 ? 0.045 * keelFactor * ca * ca : 0;
      const rV = (ca >= 0 ? rFront : rBack) + keelBump;
      const vx = sa * rLat;
      const vy = P.y + N.y * (ca * rV);
      const vz = P.z + N.z * (ca * rV);
      positions.push(vx, vy, vz);
      uvs.push(k / radSegs, s * 2.4);
    }
  }

  for (let i = 0; i < segs; i++) {
    const r0 = i * radSegs;
    const r1 = (i + 1) * radSegs;
    for (let k = 0; k < radSegs; k++) {
      const kNext = (k + 1) % radSegs;
      const a = r0 + k;
      const b = r0 + kNext;
      const c = r1 + k;
      const d = r1 + kNext;
      // Verified outward normals for right-handed (N, +X, T) basis
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  cachedSarimanokBodyGeo = geo;
  return geo;
}

export function attachSarimanokHeadAndTalons(
  sw: THREE.Group,
  mats: SarimanokGliderMaterials
): void {
  const pal = getRoosterPalette('sarimanok');

  // 1. Continuous Organically Curved Rooster Body (Upswept Rump -> Curved Plump Belly/Keel -> Puffed Chest -> Short Upright Neck)
  sw.add(new THREE.Mesh(getSarimanokBodyHullGeometry(), pal.body));

  // Sweeping Curved Hammered-Gold Breastbone Keel Filigree hugging the rounded rooster belly & chest
  const curvedKeelGeo = createTaperedCurveGeometry(
    [
      new THREE.Vector3(0, -1.96, -0.82),
      new THREE.Vector3(0, -2.28, -0.42),
      new THREE.Vector3(0, -2.54, 0.08),
      new THREE.Vector3(0, -2.47, 0.56),
      new THREE.Vector3(0, -2.18, 1.02),
      new THREE.Vector3(0, -1.94, 1.32),
    ],
    0.03,
    0.056,
    18,
    8,
    0.72
  );
  sw.add(new THREE.Mesh(curvedKeelGeo, pal.goldTrim));

  // Curved Side Okir Gold Ribbons & Celestial Coaster-Accent Glow Strips following the rounded rooster flanks
  for (const sx of [-1, 1]) {
    const flankGoldPts = [
      new THREE.Vector3(sx * 0.34, -1.78, -0.74),
      new THREE.Vector3(sx * 0.54, -1.86, -0.26),
      new THREE.Vector3(sx * 0.62, -1.92, 0.16),
      new THREE.Vector3(sx * 0.56, -1.9, 0.62),
      new THREE.Vector3(sx * 0.42, -1.82, 0.94),
    ];
    sw.add(new THREE.Mesh(createTaperedCurveGeometry(flankGoldPts, 0.024, 0.032, 14, 6), pal.goldTrim));

    const flankGlowPts = [
      new THREE.Vector3(sx * 0.3, -1.92, -0.68),
      new THREE.Vector3(sx * 0.5, -2.04, -0.22),
      new THREE.Vector3(sx * 0.58, -2.1, 0.16),
      new THREE.Vector3(sx * 0.52, -2.06, 0.58),
      new THREE.Vector3(sx * 0.38, -1.96, 0.88),
    ];
    sw.add(new THREE.Mesh(createTaperedCurveGeometry(flankGlowPts, 0.016, 0.022, 14, 6), mats.accent));
  }

  // Layered Ventral Belly Contour Feathers wrapping cleanly along the curved underside of the chicken
  const bellyPlumeGeo = createFeatherBladeGeometry({
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.04, -0.24),
      new THREE.Vector3(0, 0.03, -0.48),
    ],
    segments: 8,
    maxWidth: 0.22,
    thickness: 0.024,
    camber: 0.016,
    upHint: new THREE.Vector3(1, 0, 0),
  });
  for (let row = 0; row < 2; row++) {
    const zBase = row === 0 ? 0.54 : 0.1;
    const yBase = row === 0 ? -2.44 : -2.5;
    for (let bi = -1; bi <= 1; bi++) {
      const bPlume = new THREE.Mesh(
        bellyPlumeGeo,
        (bi + row) % 2 === 0 ? pal.covert : pal.body
      );
      bPlume.position.set(bi * 0.2, yBase + Math.abs(bi) * 0.07, zBase - Math.abs(bi) * 0.08);
      bPlume.rotation.x = row === 0 ? -0.14 : 0.12;
      bPlume.rotation.z = bi * 0.38;
      sw.add(bPlume);
    }
  }

  // Layered contour-hugging Royal Maroon & Antique-Gold scalloped breast plumes accentuating the puffed rooster keel
  const chestPlumeGeo = createFeatherBladeGeometry({
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.17, 0.045),
      new THREE.Vector3(0, -0.35, -0.02),
    ],
    segments: 8,
    maxWidth: 0.21,
    thickness: 0.025,
    camber: 0.018,
    upHint: new THREE.Vector3(1, 0, 0),
  });
  for (let row = 0; row < 2; row++) {
    const count = row === 0 ? 5 : 4;
    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
      const ang = frac * 1.18;
      const plume = new THREE.Mesh(chestPlumeGeo, row === 0 ? pal.covert : pal.body);
      plume.position.set(
        Math.sin(ang) * (0.42 - row * 0.04),
        -1.76 - row * 0.21,
        1.1 + Math.cos(ang) * 0.24 - row * 0.04
      );
      plume.rotation.y = ang;
      plume.rotation.x = 0.24 + row * 0.14;
      sw.add(plume);
    }
  }

  // Regal Hammered-Gold Filipino Collar Arc & Celestial Jewel Medallion atop the puffed rooster breast
  const chestCollar = new THREE.Mesh(
    new THREE.TorusGeometry(0.36, 0.028, 7, 18, Math.PI * 1.08),
    pal.goldTrim
  );
  chestCollar.position.set(0, -1.78, 1.02);
  chestCollar.rotation.set(Math.PI / 2 - 0.34, 0, -Math.PI * 0.04);
  sw.add(chestCollar);

  const chestMedallion = new THREE.Mesh(new THREE.OctahedronGeometry(0.105, 0), mats.accent);
  chestMedallion.scale.set(0.95, 1.18, 0.44);
  chestMedallion.position.set(0, -1.91, 1.37);
  sw.add(chestMedallion);

  // 2-Tier Flared Hammered-Gold & Crimson-Gold Rooster Neck Hackle Cape cascading over the short upright neck
  const hackleGeo = createFeatherBladeGeometry({
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.18, 0.04),
      new THREE.Vector3(0, -0.4, 0.11),
    ],
    segments: 8,
    maxWidth: 0.135,
    thickness: 0.02,
    camber: 0.012,
    tipSharpness: 1.8,
    upHint: new THREE.Vector3(1, 0, 0),
  });
  const hackleTiers: { y: number; z: number; rx: number; rz: number; n: number; sc: number }[] = [
    { y: -1.52, z: 1.1, rx: 0.23, rz: 0.23, n: 10, sc: 0.78 },
    { y: -1.68, z: 1.05, rx: 0.32, rz: 0.31, n: 12, sc: 1.0 },
  ];
  hackleTiers.forEach((tier, tIdx) => {
    for (let k = 0; k < tier.n; k++) {
      const a = ((k + tIdx * 0.5) / tier.n) * Math.PI * 2;
      const hk = new THREE.Mesh(hackleGeo, (k + tIdx) % 2 === 0 ? pal.sickle : pal.covert);
      hk.position.set(Math.sin(a) * tier.rx, tier.y, tier.z + Math.cos(a) * tier.rz);
      hk.rotation.y = a;
      hk.rotation.x = 0.16 + tIdx * 0.1;
      hk.scale.setScalar(tier.sc);
      sw.add(hk);
    }
  });

  // 2. Compact Proud Rooster Head, Classic Round Dark-Bead Eyes, Crimson Earlobes & Prominent Twin Wattles
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.255, 16, 14), pal.body);
  head.scale.set(0.9, 1.0, 1.08);
  head.position.set(0, -1.42, 1.16);
  sw.add(head);

  for (const sx of [-1, 1]) {
    // Calm round glossy dark-bead bird eye + warm pearl-gold eyelid ring
    const eyeLid = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.013, 6, 12), pal.eyeLid);
    eyeLid.position.set(sx * 0.21, -1.39, 1.24);
    eyeLid.rotation.y = sx * (Math.PI / 2 - 0.26);
    sw.add(eyeLid);

    const eyeBead = new THREE.Mesh(new THREE.SphereGeometry(0.051, 10, 8), pal.eyeBead);
    eyeBead.position.set(sx * 0.205, -1.39, 1.24);
    sw.add(eyeBead);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.01, 5, 4), pal.eyeGlint);
    glint.position.set(sx * 0.242, -1.37, 1.265);
    sw.add(glint);

    // Sculpted crimson earlobe (head-only red)
    const earLobe = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 6), pal.comb);
    earLobe.scale.set(0.42, 1.12, 0.92);
    earLobe.position.set(sx * 0.215, -1.5, 1.11);
    sw.add(earLobe);

    // Prominent Sculpted Twin Hanging Crimson Rooster Wattles (head-only red)
    const wattle = new THREE.Mesh(
      createTaperedCurveGeometry(
        [
          new THREE.Vector3(sx * 0.095, -1.53, 1.32),
          new THREE.Vector3(sx * 0.125, -1.68, 1.36),
          new THREE.Vector3(sx * 0.105, -1.84, 1.32),
        ],
        0.048,
        0.082,
        7,
        7,
        0.48
      ),
      pal.comb
    );
    sw.add(wattle);
  }

  // 3. Sharp Hooked Champagne-Gold Two-Part Rooster Beak + Cere
  const cere = new THREE.Mesh(new THREE.SphereGeometry(0.078, 8, 6), pal.beak);
  cere.scale.set(0.92, 0.78, 1.05);
  cere.position.set(0, -1.38, 1.38);
  sw.add(cere);

  const upperBeak = new THREE.Mesh(
    createTaperedCurveGeometry(
      [
        new THREE.Vector3(0, -1.41, 1.36),
        new THREE.Vector3(0, -1.42, 1.51),
        new THREE.Vector3(0, -1.48, 1.62),
        new THREE.Vector3(0, -1.56, 1.66),
      ],
      0.104,
      0.011,
      10,
      8,
      0.82
    ),
    pal.beak
  );
  sw.add(upperBeak);

  const lowerBeak = new THREE.Mesh(
    createTaperedCurveGeometry(
      [
        new THREE.Vector3(0, -1.51, 1.35),
        new THREE.Vector3(0, -1.53, 1.48),
        new THREE.Vector3(0, -1.545, 1.57),
      ],
      0.068,
      0.012,
      7,
      6,
      0.78
    ),
    pal.beak
  );
  sw.add(lowerBeak);

  // 4. Refined Champagne-Gold Fish (Isda) charm suspended cleanly below the hooked beak tip
  const fish = new THREE.Group();
  fish.position.set(0, -1.63, 1.6);
  fish.scale.setScalar(0.76);

  const fishBody = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), mats.orb);
  fishBody.scale.set(1.75, 0.76, 0.5);
  fish.add(fishBody);

  const dorsalFin = new THREE.Mesh(
    createFeatherBladeGeometry({
      points: [
        new THREE.Vector3(0.06, 0.06, 0),
        new THREE.Vector3(-0.04, 0.135, 0),
        new THREE.Vector3(-0.14, 0.115, 0),
      ],
      segments: 6,
      maxWidth: 0.056,
      thickness: 0.013,
      upHint: new THREE.Vector3(0, 0, 1),
    }),
    pal.goldTrim
  );
  fish.add(dorsalFin);

  for (const fy of [-1, 1]) {
    const tailLobe = new THREE.Mesh(
      createFeatherBladeGeometry({
        points: [
          new THREE.Vector3(-0.16, 0, 0),
          new THREE.Vector3(-0.27, fy * 0.068, 0),
          new THREE.Vector3(-0.36, fy * 0.115, 0),
        ],
        segments: 7,
        maxWidth: 0.08,
        thickness: 0.014,
        upHint: new THREE.Vector3(0, 0, 1),
      }),
      pal.goldTrim
    );
    fish.add(tailLobe);
  }
  for (const fz of [-1, 1]) {
    const pec = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.11, 4), pal.goldTrim);
    pec.position.set(0.05, -0.04, fz * 0.055);
    pec.rotation.set(fz * 0.6, 0, 0.85);
    fish.add(pec);

    const fEye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 5, 5), pal.eyeBead);
    fEye.position.set(0.115, 0.02, fz * 0.042);
    fish.add(fEye);
  }
  sw.add(fish);

  // 5. TALL 7-POINT SERRATED CRIMSON ROOSTER COMB (bold upright sawtooth crest — head-only red!)
  const combBaseGeo = createTaperedCurveGeometry(
    [
      new THREE.Vector3(0, -1.27, 1.36),
      new THREE.Vector3(0, -1.18, 1.2),
      new THREE.Vector3(0, -1.18, 0.98),
      new THREE.Vector3(0, -1.26, 0.78),
    ],
    0.068,
    0.056,
    10,
    7,
    0.52
  );
  sw.add(new THREE.Mesh(combBaseGeo, pal.comb));

  // 7 upright serrated comb teeth crowning the rooster skull (peaks at y ~ -0.92 for bold silhouette)
  const combTeeth: [number, number, number, number, number][] = [
    [1.33, -1.19, 0.07, 1.5, 0.22],
    [1.24, -1.11, 0.082, 1.85, 0.1],
    [1.14, -1.07, 0.09, 2.05, 0.0],
    [1.04, -1.07, 0.092, 2.08, -0.08],
    [0.94, -1.11, 0.086, 1.9, -0.18],
    [0.85, -1.16, 0.078, 1.7, -0.3],
    [0.76, -1.23, 0.072, 1.48, -0.44],
  ];
  combTeeth.forEach(([cz, cy, rad, sy, rx]) => {
    const tooth = new THREE.Mesh(new THREE.SphereGeometry(rad, 8, 6), pal.comb);
    tooth.scale.set(0.36, sy, 0.76);
    tooth.position.set(0, cy, cz);
    tooth.rotation.x = rx;
    sw.add(tooth);
  });

  // 6. Articulated Tucked Ventral Royal-Maroon Thighs & Hammered-Gold Scaled Talons emerging below the curved belly
  for (const sx of [-1, 1]) {
    const thigh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), pal.body);
    thigh.scale.set(0.88, 0.78, 1.3);
    thigh.position.set(sx * 0.28, -2.32, -0.14);
    sw.add(thigh);

    const shank = new THREE.Mesh(
      createTaperedCurveGeometry(
        [
          new THREE.Vector3(sx * 0.28, -2.36, -0.18),
          new THREE.Vector3(sx * 0.29, -2.48, -0.36),
          new THREE.Vector3(sx * 0.28, -2.51, -0.5),
        ],
        0.054,
        0.036,
        6,
        7
      ),
      pal.leg
    );
    sw.add(shank);

    const spur = new THREE.Mesh(
      createTaperedCurveGeometry(
        [
          new THREE.Vector3(sx * 0.26, -2.45, -0.3),
          new THREE.Vector3(sx * 0.19, -2.53, -0.38),
        ],
        0.022,
        0.005,
        5,
        5
      ),
      pal.claw
    );
    sw.add(spur);

    for (const spread of [-0.072, 0, 0.072]) {
      const claw = new THREE.Mesh(
        createTaperedCurveGeometry(
          [
            new THREE.Vector3(sx * 0.28, -2.51, -0.5),
            new THREE.Vector3(sx * 0.28 + spread, -2.55, -0.62),
            new THREE.Vector3(sx * 0.28 + spread * 1.1, -2.62, -0.67),
          ],
          0.02,
          0.004,
          6,
          5
        ),
        pal.claw
      );
      sw.add(claw);
    }
  }
}

/**
 * Harmonized Royal-Maroon, Hammered-Gold & Celestial-Jewel Sarimanok Wing
 * (matches the Lipad ng Sarimanok coaster spine, gold rail & sky-gate accents;
 * total wingtip reach <= 3.10m for full Sky-Gate portal clearance).
 */
export function buildSarimanokWing(
  side: -1 | 1,
  mats: SarimanokGliderMaterials,
  addDetail: <T extends THREE.Object3D>(parent: THREE.Object3D, obj: T) => T
): THREE.Group {
  const pal = getRoosterPalette('sarimanok');
  const wg = new THREE.Group();
  wg.position.set(side * 0.46, -1.66, 0.24);

  const leadingSpar = new THREE.Mesh(
    createTaperedCurveGeometry(
      [
        new THREE.Vector3(0, 0.02, 0.1),
        new THREE.Vector3(side * 0.65, 0.1, 0.04),
        new THREE.Vector3(side * 1.38, 0.14, -0.14),
      ],
      0.105,
      0.042,
      10,
      7,
      0.65
    ),
    pal.goldTrim
  );
  wg.add(leadingSpar);

  // 5 Swept Curved Tapered Sun-Gold & Royal-Maroon Primary Flight Blades with Celestial Jewel Tip Gems
  for (let fi = 0; fi < 5; fi++) {
    const frac = fi / 4;
    const reach = 2.48 - frac * 0.68;
    const sweepZ = -0.34 - frac * 0.88;
    const liftY = 0.2 - frac * 0.14;
    const pts = [
      new THREE.Vector3(side * 0.18, 0.03 - frac * 0.02, 0.04 - frac * 0.16),
      new THREE.Vector3(side * (reach * 0.52), liftY * 0.65, sweepZ * 0.36 - frac * 0.1),
      new THREE.Vector3(side * reach, liftY, sweepZ),
    ];

    const blade = new THREE.Mesh(
      createFeatherBladeGeometry({
        points: pts,
        segments: 14,
        maxWidth: 0.32 - frac * 0.04,
        thickness: 0.034,
        camber: 0.018,
        bankAngle: side * (-0.12 - frac * 0.06),
        tipTwist: side * 0.18,
        tipSharpness: 1.5,
        upHint: new THREE.Vector3(0, 1, 0),
      }),
      fi % 2 === 0 ? pal.sickle : pal.sickleSoft
    );
    wg.add(blade);

    wg.add(new THREE.Mesh(createTaperedCurveGeometry(pts, 0.02, 0.005, 10, 5), pal.goldTrim));

    // Coaster-matched celestial accent jewel (Cyan / Magenta / Emerald) & warm gold tip gem
    const tipGem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.095, 0),
      fi % 2 === 0 ? mats.accent : mats.orb
    );
    tipGem.scale.set(1.42, 0.38, 0.68);
    tipGem.position.set(side * (reach * 0.88), liftY * 0.94 + 0.02, sweepZ * 0.86);
    tipGem.rotation.y = side * (0.18 + frac * 0.25);
    wg.add(tipGem);
  }

  // 5 Overlapping Scalloped Royal-Maroon & Gold-Tipped Wing Covert Feathers
  const wingDetail = new THREE.Group();
  for (let ci = 0; ci < 5; ci++) {
    const frac = ci / 4;
    const cReach = 1.24 - frac * 0.28;
    const cPts = [
      new THREE.Vector3(side * 0.14, 0.09 - frac * 0.02, 0.06 - frac * 0.26),
      new THREE.Vector3(side * (cReach * 0.56), 0.14 - frac * 0.03, -0.08 - frac * 0.42),
      new THREE.Vector3(side * cReach, 0.11 - frac * 0.05, -0.32 - frac * 0.58),
    ];
    const cov = new THREE.Mesh(
      createFeatherBladeGeometry({
        points: cPts,
        segments: 10,
        maxWidth: 0.25 - frac * 0.02,
        thickness: 0.026,
        camber: 0.015,
        tipSharpness: 1.25,
        upHint: new THREE.Vector3(0, 1, 0),
      }),
      ci % 2 === 0 ? pal.body : pal.covert
    );
    wingDetail.add(cov);
  }
  addDetail(wg, wingDetail);

  return wg;
}

/**
 * Proud High-Arching 9-Plume Two-Tier Sun-Gold & Royal-Maroon Rooster Sickle Tail Fan
 * with hammered-gold quills and glowing celestial jewel ocelli matching the coaster sky-gates!
 * Arches boldly upward like a regal rooster tail while clearing the overhead monorail spine by >0.75m.
 */
export function buildSarimanokTail(mats: SarimanokGliderMaterials): THREE.Group {
  const pal = getRoosterPalette('sarimanok');
  const tail = new THREE.Group();
  tail.position.set(0, -1.78, -0.94);

  // Upper Tier: 5 Tall High-Arching Sun-Gold & Royal-Maroon Rooster Sickle Plumes
  for (let ti = -2; ti <= 2; ti++) {
    const absI = Math.abs(ti);
    const tLen = 2.04 - absI * 0.22;
    const tYaw = ti * 0.21;
    const sinY = Math.sin(tYaw);
    const cosY = Math.cos(tYaw);

    // Proud upward rooster tail sweep peaking at y = +1.12 (sw.y = -0.66, cleanly below monorail!)
    const peakY = 1.12 - absI * 0.18;
    const tipY = 0.36 - absI * 0.14;
    const pts = [
      new THREE.Vector3(sinY * 0.05, 0.04, 0.0),
      new THREE.Vector3(sinY * (tLen * 0.28), peakY * 0.72, -cosY * (tLen * 0.32)),
      new THREE.Vector3(sinY * (tLen * 0.68), peakY, -cosY * (tLen * 0.72)),
      new THREE.Vector3(sinY * tLen, tipY, -cosY * tLen),
    ];

    const plume = new THREE.Mesh(
      createFeatherBladeGeometry({
        points: pts,
        segments: 18,
        maxWidth: 0.3 - absI * 0.025,
        thickness: 0.034,
        camber: 0.02,
        bankAngle: ti * 0.2,
        tipTwist: ti * 0.22,
        tipSharpness: 1.55,
        upHint: new THREE.Vector3(0, 1, 0),
      }),
      absI % 2 === 0 ? pal.sickle : pal.sickleSoft
    );
    tail.add(plume);

    tail.add(new THREE.Mesh(createTaperedCurveGeometry(pts, 0.017, 0.004, 12, 5), pal.quill));

    // Hammered-gold bezel & celestial coaster-matched ocellus jewel near the arch crest
    const ocellusX = sinY * (tLen * 0.72);
    const ocellusY = peakY - 0.02;
    const ocellusZ = -cosY * (tLen * 0.72);

    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.02, 6, 12), pal.goldTrim);
    bezel.position.set(ocellusX, ocellusY + 0.016, ocellusZ);
    bezel.rotation.x = Math.PI / 2 - 0.22;
    bezel.rotation.z = tYaw;
    bezel.scale.set(0.85, 1.32, 1);
    tail.add(bezel);

    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.088, 0),
      absI === 0 ? mats.accent : mats.orb
    );
    gem.position.set(ocellusX, ocellusY + 0.022, ocellusZ);
    gem.rotation.y = -tYaw;
    gem.scale.set(0.74, 0.4, 1.2);
    tail.add(gem);
  }

  // Lower Tier: 4 Flowing Royal-Maroon & Gold-Tipped Lesser Rooster Sickle Coverts
  for (let li = 0; li < 4; li++) {
    const s = li < 2 ? -1 : 1;
    const rank = li % 2;
    const yaw = s * (0.14 + rank * 0.22);
    const len = 1.34 - rank * 0.16;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);

    const pts = [
      new THREE.Vector3(sinY * 0.07, -0.02, 0.02),
      new THREE.Vector3(sinY * (len * 0.48), 0.48 - rank * 0.12, -cosY * (len * 0.48)),
      new THREE.Vector3(sinY * len, 0.04 - rank * 0.12, -cosY * len),
    ];
    const covert = new THREE.Mesh(
      createFeatherBladeGeometry({
        points: pts,
        segments: 12,
        maxWidth: 0.23,
        thickness: 0.026,
        camber: 0.016,
        bankAngle: s * (0.28 + rank * 0.16),
        tipSharpness: 1.6,
        upHint: new THREE.Vector3(0, 1, 0),
      }),
      rank === 0 ? pal.body : pal.covert
    );
    tail.add(covert);
  }

  return tail;
}
