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

  // Spine path from tail root (-X) -> broad torso -> proud chest -> graceful arched neck -> head base
  const spineCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-0.98, 1.56, 0),
      new THREE.Vector3(-0.66, 1.48, 0),
      new THREE.Vector3(-0.18, 1.42, 0),
      new THREE.Vector3(0.32, 1.48, 0),
      new THREE.Vector3(0.64, 1.78, 0),
      new THREE.Vector3(0.79, 2.22, 0),
      new THREE.Vector3(0.87, 2.62, 0),
      new THREE.Vector3(0.92, 2.82, 0),
    ],
    false,
    'catmullrom',
    0.5
  );

  // Smooth anatomical profile curves: [s, dorsalRadius, ventralRadius, lateralWidth]
  const profileKeys: [number, number, number, number][] = [
    [0.0, 0.03, 0.03, 0.03],     // Sleek tail-root rump apex
    [0.08, 0.28, 0.28, 0.25],    // Upper rump flare
    [0.2, 0.50, 0.56, 0.48],     // Rear hip & lower back
    [0.36, 0.56, 0.68, 0.60],    // Broad saddle back & full keel belly (dorsal top sits neatly at y~1.98 for Carousel rider!)
    [0.52, 0.54, 0.72, 0.60],    // Proud puffed breast keel
    [0.66, 0.44, 0.56, 0.48],    // Graceful shoulder-to-chest transition
    [0.78, 0.30, 0.36, 0.32],    // Lower arched neck
    [0.9, 0.22, 0.24, 0.22],     // Slender upper neck
    [0.98, 0.19, 0.20, 0.19],    // Cranium collar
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

  const segs = 30;
  const radSegs = 20;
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

    for (let k = 0; k < radSegs; k++) {
      const a = (k / radSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      // Asymmetric dorsal/ventral ellipse gives authentic proud breast keel & sleek saddle back
      const rV = ca >= 0 ? rDorsal : rVentral;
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
  pearlWhitePlumage: THREE.CanvasTexture | null;
  alabasterCovert: THREE.CanvasTexture | null;
  pureWhiteSickle: THREE.CanvasTexture | null;
  legScale: THREE.CanvasTexture | null;
  legScaleBump: THREE.CanvasTexture | null;
  ivoryGoldSaddle: THREE.CanvasTexture | null;
}

let cachedManokTex: ManokTextureSet | null = null;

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

  cachedManokTex = {
    featherBarbBump,
    pearlWhitePlumage,
    alabasterCovert,
    pureWhiteSickle,
    legScale,
    legScaleBump,
    ivoryGoldSaddle,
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

let archPalette: RoosterPalette | null = null;
let carouselPalette: RoosterPalette | null = null;

function getRoosterPalette(isCarousel: boolean): RoosterPalette {
  if (isCarousel && carouselPalette) return carouselPalette;
  if (!isCarousel && archPalette) return archPalette;

  const tex = getManokTextures();

  // Unified pure pearl-white plumage with subtle warm champagne-gold trim;
  // Carousel mounts get slightly warmer pearl-satin luster & ivory-gold saddle caparison
  const pal: RoosterPalette = {
    body: new THREE.MeshStandardMaterial({
      map: tex.pearlWhitePlumage,
      bumpMap: tex.featherBarbBump,
      bumpScale: 0.03,
      color: isCarousel ? 0xfffcf5 : 0xffffff,
      emissive: isCarousel ? 0x453b28 : 0x2e2c28,
      emissiveIntensity: isCarousel ? 0.24 : 0.16,
      roughness: isCarousel ? 0.32 : 0.38,
      metalness: isCarousel ? 0.12 : 0.04,
    }),
    covert: new THREE.MeshStandardMaterial({
      map: tex.alabasterCovert,
      bumpMap: tex.featherBarbBump,
      bumpScale: 0.036,
      color: isCarousel ? 0xf8f0df : 0xf4efe6,
      emissive: isCarousel ? 0x3d3220 : 0x292622,
      emissiveIntensity: isCarousel ? 0.2 : 0.13,
      roughness: isCarousel ? 0.36 : 0.44,
      metalness: isCarousel ? 0.16 : 0.05,
    }),
    sickle: new THREE.MeshStandardMaterial({
      map: tex.pureWhiteSickle,
      bumpMap: tex.featherBarbBump,
      bumpScale: 0.04,
      color: 0xffffff,
      emissive: isCarousel ? 0x463e30 : 0x343330,
      emissiveIntensity: isCarousel ? 0.24 : 0.18,
      roughness: 0.28,
      metalness: isCarousel ? 0.14 : 0.06,
    }),
    sickleSoft: new THREE.MeshStandardMaterial({
      map: tex.pureWhiteSickle,
      bumpMap: tex.featherBarbBump,
      bumpScale: 0.04,
      color: 0xf7f3ea,
      emissive: isCarousel ? 0x3f3728 : 0x2e2c28,
      emissiveIntensity: isCarousel ? 0.2 : 0.15,
      roughness: 0.34,
      metalness: isCarousel ? 0.12 : 0.05,
    }),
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

  if (isCarousel) carouselPalette = pal;
  else archPalette = pal;
  return pal;
}

/** Shared pure pearl-white plumage material for unified Sarimanok hull & wing styling. */
export function getPearlWhitePlumageMaterial(): THREE.MeshStandardMaterial {
  return getRoosterPalette(true).body;
}

/** Shared soft warm champagne-gold material for restrained Sarimanok accents. */
export function getChampagneGoldMaterial(): THREE.MeshStandardMaterial {
  return getRoosterPalette(true).goldTrim;
}

// =========================================================================
// 1. REFINED PEARL-WHITE ROOSTER (ARCH GUARDIANS & CAROUSEL MOUNTS)
//    Seamless S-curve body-to-neck loft, calm classic round eyes,
//    pure white 19-blade sickle tail, strictly head-only crimson red!
// =========================================================================

export function buildDetailedRooster(scale: number, isCarousel: boolean): THREE.Group {
  const g = new THREE.Group();
  const pal = getRoosterPalette(isCarousel);

  // -----------------------------------------------------------------------
  // A. SEAMLESS LOFTED BODY-TO-NECK HULL & CONTOUR-HUGGING BREAST PLUMAGE
  // -----------------------------------------------------------------------
  const bodyMesh = new THREE.Mesh(getSculptedRoosterBodyGeometry(), pal.body);
  g.add(bodyMesh);

  // Subtle contour-hugging breast feather scallops following the proud keel chest
  const chestBladeGeo = createFeatherBladeGeometry({
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.05, -0.18, 0),
      new THREE.Vector3(-0.02, -0.38, 0),
    ],
    segments: 8,
    maxWidth: 0.22,
    thickness: 0.026,
    camber: 0.018,
    upHint: new THREE.Vector3(0, 0, 1),
  });
  for (let row = 0; row < 2; row++) {
    const count = row === 0 ? 5 : 4;
    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
      const ang = frac * 1.12;
      const plume = new THREE.Mesh(chestBladeGeo, row === 0 ? pal.covert : pal.body);
      plume.position.set(
        0.78 + Math.cos(ang) * 0.16 - row * 0.07,
        1.78 - row * 0.24,
        Math.sin(ang) * 0.4
      );
      plume.rotation.y = -ang;
      plume.rotation.z = -0.24 - row * 0.12;
      g.add(plume);
    }
  }

  // Delicate Champagne-Gold Filipino Collar Filigree & Sun Medallion
  const collarArc = new THREE.Mesh(
    new THREE.TorusGeometry(0.41, 0.032, 7, 20, Math.PI * 1.12),
    pal.goldTrim
  );
  collarArc.position.set(0.68, 1.76, 0);
  collarArc.rotation.set(Math.PI / 2, 0.36, -Math.PI * 0.56);
  g.add(collarArc);

  const chestMedallion = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 0), pal.goldTrim);
  chestMedallion.scale.set(0.42, 1.18, 0.95);
  chestMedallion.position.set(1.03, 1.61, 0);
  g.add(chestMedallion);

  // Carousel Mount Exclusive: Refined Ivory-Silk & Champagne-Gold Okir Saddle Caparison (ZERO red!)
  if (isCarousel) {
    const saddleCloth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.66, 0.82, 16, 1, true, -Math.PI * 0.33, Math.PI * 0.66),
      pal.saddle
    );
    saddleCloth.rotation.z = Math.PI / 2;
    saddleCloth.rotation.x = Math.PI / 2;
    saddleCloth.position.set(-0.08, 1.44, 0);
    saddleCloth.scale.set(1.0, 1.0, 0.96);
    g.add(saddleCloth);

    const pommel = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.034, 6, 14, Math.PI), pal.goldTrim);
    pommel.position.set(0.32, 1.88, 0);
    pommel.rotation.y = Math.PI / 2;
    pommel.rotation.x = -0.24;
    g.add(pommel);

    const cantle = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.038, 6, 14, Math.PI), pal.goldTrim);
    cantle.position.set(-0.48, 1.86, 0);
    cantle.rotation.y = Math.PI / 2;
    cantle.rotation.x = 0.26;
    g.add(cantle);
  }

  // -----------------------------------------------------------------------
  // B. CONTOUR-HUGGING 2-TIER PEARL-WHITE NECK HACKLE CAPE
  //    Tapered lanceolate blades flowing smoothly along the graceful S-neck
  // -----------------------------------------------------------------------
  const hackleGeo = createFeatherBladeGeometry({
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.035, -0.24, 0.012),
      new THREE.Vector3(0.095, -0.52, 0),
    ],
    segments: 10,
    maxWidth: 0.15,
    thickness: 0.022,
    camber: 0.012,
    tipSharpness: 1.8,
    upHint: new THREE.Vector3(0, 0, 1),
  });

  const hackleRings: { y: number; x: number; rad: number; n: number; sc: number; flare: number }[] = [
    { y: 2.52, x: 0.85, rad: 0.21, n: 10, sc: 0.82, flare: 0.14 },
    { y: 2.18, x: 0.76, rad: 0.3, n: 12, sc: 1.02, flare: 0.26 },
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
  // D. 3-ROW SCALLOPED PURE PEARL-WHITE FOLDED WINGS (ZERO DARK/RED COLORS)
  // -----------------------------------------------------------------------
  const wingCovertGeo = createFeatherBladeGeometry({
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.22, -0.05, 0.03),
      new THREE.Vector3(-0.45, -0.07, 0.015),
    ],
    segments: 8,
    maxWidth: 0.21,
    thickness: 0.026,
    camber: 0.016,
    tipSharpness: 1.15,
    upHint: new THREE.Vector3(0, 1, 0),
  });

  const wingPrimaryGeo = createFeatherBladeGeometry({
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.34, -0.02, 0.025),
      new THREE.Vector3(-0.74, 0.08, -0.04),
      new THREE.Vector3(-1.02, 0.22, -0.09),
    ],
    segments: 12,
    maxWidth: 0.2,
    thickness: 0.025,
    camber: 0.016,
    tipSharpness: 1.7,
    upHint: new THREE.Vector3(0, 1, 0),
  });

  for (const s of [-1, 1]) {
    // Sleek sculpted shoulder bow hugging the lofted torso flank
    const wingBow = new THREE.Mesh(new THREE.SphereGeometry(0.49, 12, 10), pal.body);
    wingBow.scale.set(1.22, 0.66, 0.26);
    wingBow.position.set(0.06, 1.54, s * 0.56);
    wingBow.rotation.set(s * 0.14, -s * 0.14, -0.14);
    g.add(wingBow);

    // Row 1: 5 Upper Pearl-White Shoulder Coverts
    for (let k = 0; k < 5; k++) {
      const f = new THREE.Mesh(wingCovertGeo, pal.body);
      f.position.set(0.42 - k * 0.17, 1.64 - k * 0.048, s * (0.63 - k * 0.015));
      f.rotation.set(s * 0.16, -s * 0.12, -0.24 - k * 0.05);
      f.scale.set(0.84, 0.85, s);
      g.add(f);
    }

    // Row 2: 6 Scalloped Alabaster-Ivory Median Secondary Coverts
    for (let k = 0; k < 6; k++) {
      const f = new THREE.Mesh(wingCovertGeo, pal.covert);
      f.position.set(0.32 - k * 0.18, 1.45 - k * 0.038, s * (0.67 - k * 0.018));
      f.rotation.set(s * 0.12, -s * 0.15, -0.16 - k * 0.05);
      f.scale.set(1.04, 0.94, s);
      g.add(f);
    }

    // Row 3: 5 Sweeping Pure-White Primary Flight Feathers tucking smoothly toward the tail base
    for (let k = 0; k < 5; k++) {
      const f = new THREE.Mesh(
        wingPrimaryGeo,
        k % 2 === 0 ? pal.sickle : pal.covert
      );
      f.position.set(-0.1 - k * 0.1, 1.32 + k * 0.045, s * (0.64 - k * 0.032));
      f.rotation.set(s * 0.1, -s * (0.14 + k * 0.03), -0.05 + k * 0.07);
      f.scale.set(0.95 - k * 0.04, 0.9, s);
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

  // Tier 3 — 8 Contour-Hugging Pearl-White Saddle Hackles & Rump Covert Plumes
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const frac = k / 3;
      const sx = -0.52 - frac * 0.26;
      const sy = 1.78 - frac * 0.07;
      const sz = s * (0.19 + frac * 0.2);
      const pts = [
        new THREE.Vector3(sx, sy, sz),
        new THREE.Vector3(sx - 0.34, sy + 0.06 - frac * 0.13, sz + s * 0.14),
        new THREE.Vector3(sx - 0.64, sy - 0.34 - frac * 0.15, sz + s * 0.22),
      ];
      const drape = new THREE.Mesh(
        createFeatherBladeGeometry({
          points: pts,
          segments: 12,
          maxWidth: 0.2 - frac * 0.022,
          thickness: 0.024,
          camber: 0.014,
          bankAngle: s * (0.42 + frac * 0.2),
          tipTwist: s * 0.22,
          tipSharpness: 1.8,
          upHint: new THREE.Vector3(0, 1, 0),
        }),
        k % 2 === 0 ? pal.body : pal.covert
      );
      g.add(drape);
    }
  }

  // -----------------------------------------------------------------------
  // F. FEATHERED DRUMSTICKS, SLENDER SCALED LEGS, SPURS & GRIPPING TALONS
  //    Grounded flush at y = 0.0 with warm horn/gold talons (zero harsh black)
  // -----------------------------------------------------------------------
  for (const sz of [-0.24, 0.24]) {
    const sgn = sz < 0 ? -1 : 1;

    const thigh = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.5, 10), pal.body);
    thigh.rotation.x = Math.PI;
    thigh.rotation.z = -0.06;
    thigh.position.set(0.05, 0.89, sz);
    g.add(thigh);

    const hockCollar = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.042, 6, 10), pal.covert);
    hockCollar.rotation.x = Math.PI / 2;
    hockCollar.position.set(0.02, 0.72, sz);
    g.add(hockCollar);

    const shankGeo = createTaperedCurveGeometry(
      [
        new THREE.Vector3(0.03, 0.72, sz),
        new THREE.Vector3(-0.02, 0.42, sz),
        new THREE.Vector3(0.04, 0.072, sz),
      ],
      0.072,
      0.052,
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

export function attachSarimanokHeadAndTalons(
  sw: THREE.Group,
  mats: SarimanokGliderMaterials
): void {
  const pal = getRoosterPalette(true);

  // 1. Graceful Curved Pearl-White Neck + 10-Plume Pearl-White & Alabaster Hackle Ruff (zero red on neck!)
  const neckGeo = createTaperedCurveGeometry(
    [
      new THREE.Vector3(0, -1.84, 0.82),
      new THREE.Vector3(0, -1.68, 1.14),
      new THREE.Vector3(0, -1.55, 1.44),
    ],
    0.34,
    0.19,
    12,
    12
  );
  sw.add(new THREE.Mesh(neckGeo, pal.body));

  const ruffBladeGeo = createFeatherBladeGeometry({
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.035, -0.2),
      new THREE.Vector3(0, 0.01, -0.44),
    ],
    segments: 8,
    maxWidth: 0.14,
    thickness: 0.022,
    camber: 0.012,
    tipSharpness: 1.75,
    upHint: new THREE.Vector3(0, 1, 0),
  });
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const ruff = new THREE.Mesh(ruffBladeGeo, k % 2 === 0 ? pal.body : pal.covert);
    ruff.position.set(Math.cos(a) * 0.26, -1.69 + Math.sin(a) * 0.22, 1.06);
    ruff.rotation.z = a - Math.PI / 2;
    ruff.rotation.x = 0.2;
    sw.add(ruff);
  }

  // Subtle champagne-gold neck collar ring
  const neckCollar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.026, 6, 16), pal.goldTrim);
  neckCollar.position.set(0, -1.67, 1.12);
  neckCollar.rotation.x = 0.45;
  sw.add(neckCollar);

  // 2. Smooth Pearl-White Head + Calm Classic Round Dark-Bead Eyes + Head-Only Red Wattles
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.255, 14, 12), pal.body);
  head.scale.set(0.92, 0.96, 1.26);
  head.position.set(0, -1.54, 1.46);
  sw.add(head);

  for (const sx of [-1, 1]) {
    // Gentle pearl-gold eyelid rim + calm round dark-bead eye (NO angry brow ridge!)
    const eyeLid = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.013, 6, 12), pal.eyeLid);
    eyeLid.position.set(sx * 0.21, -1.5, 1.545);
    eyeLid.rotation.y = sx * (Math.PI / 2 - 0.24);
    sw.add(eyeLid);

    const eyeBead = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), pal.eyeBead);
    eyeBead.position.set(sx * 0.205, -1.5, 1.545);
    sw.add(eyeBead);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.01, 5, 4), pal.eyeGlint);
    glint.position.set(sx * 0.244, -1.48, 1.57);
    sw.add(glint);

    // Small sculpted crimson wattles (head-only red)
    const wattle = new THREE.Mesh(
      createTaperedCurveGeometry(
        [
          new THREE.Vector3(sx * 0.1, -1.65, 1.56),
          new THREE.Vector3(sx * 0.13, -1.75, 1.58),
          new THREE.Vector3(sx * 0.11, -1.84, 1.55),
        ],
        0.044,
        0.062,
        6,
        6,
        0.5
      ),
      pal.comb
    );
    sw.add(wattle);
  }

  // 3. Curved Champagne-Gold Two-Part Beak
  const upperBeak = new THREE.Mesh(
    createTaperedCurveGeometry(
      [
        new THREE.Vector3(0, -1.53, 1.67),
        new THREE.Vector3(0, -1.55, 1.87),
        new THREE.Vector3(0, -1.615, 2.03),
        new THREE.Vector3(0, -1.7, 2.1),
      ],
      0.108,
      0.013,
      10,
      8,
      0.84
    ),
    pal.beak
  );
  sw.add(upperBeak);

  const lowerBeak = new THREE.Mesh(
    createTaperedCurveGeometry(
      [
        new THREE.Vector3(0, -1.635, 1.66),
        new THREE.Vector3(0, -1.665, 1.82),
        new THREE.Vector3(0, -1.685, 1.95),
      ],
      0.072,
      0.015,
      7,
      6,
      0.8
    ),
    pal.beak
  );
  sw.add(lowerBeak);

  // 4. Sculpted Luminous Champagne-Gold Fish (Isda) clutched gently in the beak
  const fish = new THREE.Group();
  fish.position.set(0, -1.72, 2.01);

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

  // 5. Sleek 5-Plume Curved Head Crest (Crimson center comb-crest + pure pearl-white flanking plumes; stays below POV y=-1.16!)
  const crestSpecs: [number, number, number, number][] = [
    [1.48, -1.35, 0.98, 0.115],
    [1.36, -1.36, 0.86, 0.095],
    [1.24, -1.39, 0.72, 0.082],
  ];
  crestSpecs.forEach(([z0, y0, zEnd, w], ci) => {
    const cPts = [
      new THREE.Vector3(0, y0, z0),
      new THREE.Vector3(0, y0 + 0.095 - ci * 0.02, (z0 + zEnd) * 0.52),
      new THREE.Vector3(0, y0 + 0.03 - ci * 0.025, zEnd),
    ];
    const cPlume = new THREE.Mesh(
      createFeatherBladeGeometry({
        points: cPts,
        segments: 10,
        maxWidth: w,
        thickness: 0.022,
        camber: 0.01,
        tipSharpness: 1.65,
        upHint: new THREE.Vector3(1, 0, 0),
      }),
      pal.comb
    );
    sw.add(cPlume);
  });
  for (const sx of [-1, 1]) {
    const sidePts = [
      new THREE.Vector3(sx * 0.15, -1.4, 1.38),
      new THREE.Vector3(sx * 0.28, -1.35, 1.18),
      new THREE.Vector3(sx * 0.33, -1.42, 0.96),
    ];
    sw.add(
      new THREE.Mesh(
        createFeatherBladeGeometry({
          points: sidePts,
          segments: 9,
          maxWidth: 0.08,
          thickness: 0.018,
          bankAngle: sx * 0.42,
          upHint: new THREE.Vector3(0, 1, 0),
        }),
        pal.sickle
      )
    );
  }

  // 6. Articulated Tucked Ventral Pearl-White Thighs & Champagne-Gold Scaled Talons
  for (const sx of [-1, 1]) {
    const thigh = new THREE.Mesh(new THREE.SphereGeometry(0.145, 8, 6), pal.body);
    thigh.scale.set(0.85, 0.75, 1.25);
    thigh.position.set(sx * 0.26, -2.18, -0.1);
    sw.add(thigh);

    const shank = new THREE.Mesh(
      createTaperedCurveGeometry(
        [
          new THREE.Vector3(sx * 0.26, -2.22, -0.14),
          new THREE.Vector3(sx * 0.27, -2.33, -0.32),
          new THREE.Vector3(sx * 0.26, -2.35, -0.45),
        ],
        0.052,
        0.034,
        6,
        7
      ),
      pal.leg
    );
    sw.add(shank);

    const spur = new THREE.Mesh(
      createTaperedCurveGeometry(
        [
          new THREE.Vector3(sx * 0.24, -2.3, -0.26),
          new THREE.Vector3(sx * 0.17, -2.37, -0.34),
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
            new THREE.Vector3(sx * 0.26, -2.35, -0.45),
            new THREE.Vector3(sx * 0.26 + spread, -2.39, -0.57),
            new THREE.Vector3(sx * 0.26 + spread * 1.1, -2.46, -0.62),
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
 * Refined Pearl-White & Champagne-Gold Sarimanok Wing (strictly zero red or dark colors;
 * total wingtip reach <= 3.10m for full Sky-Gate portal clearance).
 */
export function buildSarimanokWing(
  side: -1 | 1,
  mats: SarimanokGliderMaterials,
  addDetail: <T extends THREE.Object3D>(parent: THREE.Object3D, obj: T) => T
): THREE.Group {
  const pal = getRoosterPalette(true);
  const wg = new THREE.Group();
  wg.position.set(side * 0.44, -1.66, 0.28);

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

  // 5 Swept Curved Tapered Pure Pearl-White Primary Flight Blades with Champagne-Gold Quills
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

    // Delicate warm pearl-gold tip accent gem
    const tipGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.092, 0), mats.orb);
    tipGem.scale.set(1.42, 0.38, 0.68);
    tipGem.position.set(side * (reach * 0.88), liftY * 0.94 + 0.02, sweepZ * 0.86);
    tipGem.rotation.y = side * (0.18 + frac * 0.25);
    wg.add(tipGem);
  }

  // 5 Overlapping Scalloped Pearl-White & Alabaster Wing Covert Feathers (zero red/green/magenta)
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
 * Refined 9-Plume Two-Tier Pure Pearl-White Sarimanok Curved Sickle Tail Fan
 * with fine champagne-gold quills and luminous pearl-gold ocellus medallions (ZERO black or red!).
 */
export function buildSarimanokTail(mats: SarimanokGliderMaterials): THREE.Group {
  const pal = getRoosterPalette(true);
  const tail = new THREE.Group();
  tail.position.set(0, -1.78, -0.96);

  // Upper Tier: 5 Long Sweeping Pure-White Curved Sickle Plumes
  for (let ti = -2; ti <= 2; ti++) {
    const absI = Math.abs(ti);
    const tLen = 2.08 - absI * 0.24;
    const tYaw = ti * 0.23;
    const sinY = Math.sin(tYaw);
    const cosY = Math.cos(tYaw);

    const pts = [
      new THREE.Vector3(sinY * 0.06, 0.02, 0.0),
      new THREE.Vector3(sinY * (tLen * 0.44), 0.28 - absI * 0.05, -cosY * (tLen * 0.44)),
      new THREE.Vector3(sinY * (tLen * 0.82), 0.36 - absI * 0.07, -cosY * (tLen * 0.82)),
      new THREE.Vector3(sinY * tLen, 0.14 - absI * 0.08, -cosY * tLen),
    ];

    const plume = new THREE.Mesh(
      createFeatherBladeGeometry({
        points: pts,
        segments: 18,
        maxWidth: 0.29 - absI * 0.025,
        thickness: 0.032,
        camber: 0.018,
        bankAngle: ti * 0.16,
        tipTwist: ti * 0.18,
        tipSharpness: 1.55,
        upHint: new THREE.Vector3(0, 1, 0),
      }),
      absI % 2 === 0 ? pal.sickle : pal.sickleSoft
    );
    tail.add(plume);

    tail.add(new THREE.Mesh(createTaperedCurveGeometry(pts, 0.017, 0.004, 12, 5), pal.quill));

    // Delicate champagne-gold & luminous pearl-gold ocellus medallion near tip
    const ocellusX = sinY * (tLen * 0.84);
    const ocellusY = 0.35 - absI * 0.07;
    const ocellusZ = -cosY * (tLen * 0.84);

    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.02, 6, 12), pal.goldTrim);
    bezel.position.set(ocellusX, ocellusY + 0.016, ocellusZ);
    bezel.rotation.x = Math.PI / 2 - 0.16;
    bezel.rotation.z = tYaw;
    bezel.scale.set(0.85, 1.32, 1);
    tail.add(bezel);

    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.086, 0), mats.orb);
    gem.position.set(ocellusX, ocellusY + 0.022, ocellusZ);
    gem.rotation.y = -tYaw;
    gem.scale.set(0.74, 0.4, 1.2);
    tail.add(gem);
  }

  // Lower Tier: 4 Flowing Pearl-White & Alabaster Lesser Sickle Covert Plumes (ZERO red!)
  for (let li = 0; li < 4; li++) {
    const s = li < 2 ? -1 : 1;
    const rank = li % 2;
    const yaw = s * (0.14 + rank * 0.24);
    const len = 1.32 - rank * 0.18;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);

    const pts = [
      new THREE.Vector3(sinY * 0.08, -0.05, 0.02),
      new THREE.Vector3(sinY * (len * 0.54), 0.08 - rank * 0.04, -cosY * (len * 0.54)),
      new THREE.Vector3(sinY * len, -0.16 - rank * 0.05, -cosY * len),
    ];
    const covert = new THREE.Mesh(
      createFeatherBladeGeometry({
        points: pts,
        segments: 12,
        maxWidth: 0.22,
        thickness: 0.026,
        camber: 0.015,
        bankAngle: s * (0.24 + rank * 0.16),
        tipSharpness: 1.6,
        upHint: new THREE.Vector3(0, 1, 0),
      }),
      rank === 0 ? pal.body : pal.covert
    );
    tail.add(covert);
  }

  return tail;
}
