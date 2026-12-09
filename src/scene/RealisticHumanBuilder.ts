import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface CrowdHumanGeometrySet {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  hairShort: THREE.BufferGeometry;
  hairFull: THREE.BufferGeometry;
  cap: THREE.BufferGeometry;
  sunhat: THREE.BufferGeometry;
  backpack: THREE.BufferGeometry;
  arm: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
  seatedLeg: THREE.BufferGeometry;
  shadowDisc: THREE.BufferGeometry;
}

export interface SeatedRiderGeometrySet {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  hairShort: THREE.BufferGeometry;
  hairFull: THREE.BufferGeometry;
  cap: THREE.BufferGeometry;
  armLeft: THREE.BufferGeometry;
  armRight: THREE.BufferGeometry;
  seatedLeg: THREE.BufferGeometry;
  straddleLegLeft: THREE.BufferGeometry;
  straddleLegRight: THREE.BufferGeometry;
}

export interface DetailedHumanGeometrySet {
  pelvis: THREE.BufferGeometry;
  torso: THREE.BufferGeometry;
  collar: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  hairShort: THREE.BufferGeometry;
  hairFull: THREE.BufferGeometry;
  capCrown: THREE.BufferGeometry;
  capVisor: THREE.BufferGeometry;
  upperArm: THREE.BufferGeometry;
  forearm: THREE.BufferGeometry;
  hand: THREE.BufferGeometry;
  thigh: THREE.BufferGeometry;
  calf: THREE.BufferGeometry;
  shoe: THREE.BufferGeometry;
  backpack: THREE.BufferGeometry;
  shadowDisc: THREE.BufferGeometry;
}

export interface GeometryHealthReport {
  vertexCount: number;
  triangleCount: number;
  hasNaN: boolean;
  hasNormals: boolean;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  depth: number;
}

/**
 * Pure geometry normalizer so mergeGeometries always succeeds with matching
 * non-indexed position, normal, and uv attributes.
 */
function normalizeForMerge(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  const pos = g.getAttribute('position');
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  if (!g.getAttribute('uv') && pos) {
    const uvs = new Float32Array(pos.count * 2);
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  // Remove extraneous attributes (like color/tangent) that could cause merge mismatch
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') {
      g.deleteAttribute(name);
    }
  }
  return g;
}

function safeMerge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((p) => normalizeForMerge(p));
  const merged = mergeGeometries(normalized, false);
  for (const n of normalized) n.dispose();
  if (!merged) {
    throw new Error('RealisticHumanBuilder: mergeGeometries returned null');
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Sculpted anatomical human torso:
 * - Pivot y = 0 at pelvis/hip line, rising to y = 0.56 (top of neck base).
 * - Oval X/Z cross-section with nipped waist, broad chest/shoulders, collar ridge,
 *   subtle pectoral fullness in front (+Z) and shoulder-blade contour in back (-Z).
 */
export function createSculptedTorsoGeometry(radialSegments = 12): THREE.BufferGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.145, 0.015), // lower pelvis
    new THREE.Vector2(0.168, 0.075), // hips
    new THREE.Vector2(0.152, 0.165), // natural waist taper
    new THREE.Vector2(0.168, 0.275), // lower ribcage
    new THREE.Vector2(0.198, 0.395), // chest / lat breadth
    new THREE.Vector2(0.206, 0.465), // rounded deltoid shoulder line
    new THREE.Vector2(0.155, 0.505), // trapezius slope
    new THREE.Vector2(0.076, 0.525), // shirt collar base
    new THREE.Vector2(0.056, 0.558), // lower neck stub
    new THREE.Vector2(0.01, 0.562),
  ];

  const geo = new THREE.LatheGeometry(profile, radialSegments);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);

    // Human torso is wider left-to-right (X) than front-to-back (Z)
    const depthScale = y > 0.50 ? 0.86 : 0.62;
    z *= depthScale;

    // Subtle anatomical posture: chest gently projects forward (+Z), back rounds softly (-Z),
    // and waist pulls slightly inward in front/back for an authentic tailored look.
    if (y > 0.12 && y < 0.48) {
      const chestFactor = Math.sin(((y - 0.12) / 0.36) * Math.PI);
      if (z > 0) {
        z += chestFactor * 0.014;
      } else {
        z -= chestFactor * 0.008;
      }
      // Slight lumbar S-curve along spine
      const spineShift = Math.sin(((y - 0.05) / 0.45) * Math.PI * 1.4) * 0.008;
      z += spineShift;
    }

    // Slight broad shoulder accent
    if (y > 0.36 && y < 0.49) {
      x *= 1.04;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Sculpted anatomical human head + neck + nose bridge + ears.
 * - Pivot at center of head (y = 0), neck extends down to y = -0.175 so it nests cleanly into torso collar.
 * - Faces +Z.
 */
export function createSculptedHeadGeometry(detail: 'crowd' | 'hero' = 'crowd'): THREE.BufferGeometry {
  const segW = detail === 'hero' ? 16 : 12;
  const segH = detail === 'hero' ? 12 : 9;

  // 1. Cranium + tapered jaw + subtle cheekbones & chin
  const cranium = new THREE.SphereGeometry(0.112, segW, segH);
  const pos = cranium.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Vertical human head proportions
    x *= 0.86;
    y *= 1.13;
    z *= 0.96;

    // Taper lower jaw & project chin subtly forward (+Z)
    if (y < -0.01) {
      const jawT = Math.min(1, (-y - 0.01) / 0.12);
      x *= 1.0 - jawT * 0.34;
      if (z > 0) {
        z *= 1.0 - jawT * 0.12;
        // Chin contour
        if (Math.abs(x) < 0.045) {
          z += jawT * 0.012;
        }
      } else {
        // Under-occiput neck transition at back of skull
        z *= 1.0 - jawT * 0.28;
      }
    }

    // Subtle brow & cheek plane on front face (+Z)
    if (z > 0.05 && y > -0.02 && y < 0.045) {
      // Slight eye-socket recess around y = 0.012
      const eyeDip = Math.exp(-Math.pow((y - 0.012) / 0.022, 2)) * 0.008;
      z -= eyeDip;
    }

    pos.setXYZ(i, x, y, z);
  }
  cranium.computeVertexNormals();

  // 2. Anatomical neck
  const neck = new THREE.CylinderGeometry(0.043, 0.053, 0.105, detail === 'hero' ? 10 : 8);
  neck.translate(0, -0.125, -0.008);

  // 3. Subtle nose bridge & tip
  const nose = new THREE.ConeGeometry(0.017, 0.042, 6);
  nose.rotateX(Math.PI * 0.34);
  nose.scale(0.82, 1.0, 0.9);
  nose.translate(0, -0.004, 0.105);

  // 4. Left & right ears
  const earL = new THREE.SphereGeometry(0.022, 6, 5);
  earL.scale(0.45, 1.15, 0.72);
  earL.translate(-0.094, -0.006, -0.008);

  const earR = new THREE.SphereGeometry(0.022, 6, 5);
  earR.scale(0.45, 1.15, 0.72);
  earR.translate(0.094, -0.006, -0.008);

  const merged = safeMerge([cranium, neck, nose, earL, earR]);
  cranium.dispose();
  neck.dispose();
  nose.dispose();
  earL.dispose();
  earR.dispose();
  return merged;
}

/**
 * Layered sculpted hairstyle (short or medium-full) wrapping crown, temples, and nape.
 */
export function createSculptedHairGeometry(
  style: 'short' | 'full',
  detail: 'crowd' | 'hero' = 'crowd'
): THREE.BufferGeometry {
  const segW = detail === 'hero' ? 14 : 10;
  const segH = detail === 'hero' ? 10 : 8;
  const dome = new THREE.SphereGeometry(
    style === 'full' ? 0.124 : 0.119,
    segW,
    segH,
    0,
    Math.PI * 2,
    0,
    style === 'full' ? Math.PI * 0.72 : Math.PI * 0.56
  );

  const pos = dome.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    x *= 0.89;
    y *= 1.12;
    z *= 0.99;

    // Pull hairline higher in front (+Z) so forehead & face stay clear, fuller down back (-Z)
    if (z > 0.025 && y < 0.055) {
      y += (z / 0.12) * 0.042;
    } else if (z < -0.01) {
      // Back hair drapes lower naturally
      y -= style === 'full' ? 0.055 * Math.min(1, -z / 0.11) : 0.022 * Math.min(1, -z / 0.11);
      if (style === 'full') {
        z *= 1.08;
        x *= 1.06;
      }
    }

    // Subtle organic sculpted waves (not uniform plastic dome)
    const angle = Math.atan2(x, z);
    const wave = Math.sin(angle * 5.0 + y * 18.0) * 0.004;
    x += Math.sin(angle) * wave;
    z += Math.cos(angle) * wave;

    pos.setXYZ(i, x, y + 0.006, z - 0.006);
  }
  dome.computeVertexNormals();

  if (style === 'full') {
    // Soft sculpted back hair lock draping to upper shoulders
    const backCascade = new THREE.SphereGeometry(0.105, 10, 7);
    backCascade.scale(0.95, 1.05, 0.55);
    backCascade.translate(0, -0.068, -0.064);
    const merged = safeMerge([dome, backCascade]);
    dome.dispose();
    backCascade.dispose();
    return merged;
  }

  dome.computeBoundingBox();
  dome.computeBoundingSphere();
  return dome;
}

/**
 * Curved baseball / explorer cap with rounded crown and arched visor brim.
 */
export function createSculptedCapGeometry(): THREE.BufferGeometry {
  const crown = new THREE.SphereGeometry(0.122, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
  crown.scale(0.9, 1.02, 1.02);
  crown.translate(0, 0.02, -0.004);

  // Arched curved visor brim (cylinder slice sculpted forward +Z)
  const visor = new THREE.CylinderGeometry(0.112, 0.116, 0.014, 10, 1, false, -Math.PI * 0.38, Math.PI * 0.76);
  visor.scale(0.94, 1.0, 1.18);
  visor.rotateX(0.14);
  visor.translate(0, 0.024, 0.062);

  const merged = safeMerge([crown, visor]);
  crown.dispose();
  visor.dispose();
  return merged;
}

/**
 * Woven tropical sunhat / salakot silhouette with curved brim.
 */
export function createSculptedSunhatGeometry(): THREE.BufferGeometry {
  // Ordered outer-rim-to-crown-peak (increasing Y) so top surface normals face outward toward the sky!
  const profile = [
    new THREE.Vector2(0.122, 0.01),
    new THREE.Vector2(0.235, -0.022),
    new THREE.Vector2(0.258, -0.018),
    new THREE.Vector2(0.245, -0.005),
    new THREE.Vector2(0.145, 0.022),
    new THREE.Vector2(0.115, 0.055),
    new THREE.Vector2(0.065, 0.112),
    new THREE.Vector2(0.005, 0.125),
  ];
  const hat = new THREE.LatheGeometry(profile, 14);
  hat.translate(0, 0.048, -0.005);
  hat.computeVertexNormals();
  hat.computeBoundingBox();
  hat.computeBoundingSphere();
  return hat;
}

/**
 * Contoured rounded daypack (no sharp box edges).
 */
export function createSculptedBackpackGeometry(): THREE.BufferGeometry {
  const mainPack = new THREE.SphereGeometry(0.175, 10, 8);
  mainPack.scale(0.86, 1.18, 0.58);
  mainPack.translate(0, 0.0, 0);

  const frontPocket = new THREE.SphereGeometry(0.115, 8, 6);
  frontPocket.scale(0.95, 0.85, 0.45);
  frontPocket.translate(0, -0.055, -0.072);

  const merged = safeMerge([mainPack, frontPocket]);
  mainPack.dispose();
  frontPocket.dispose();
  return merged;
}

/**
 * Sculpted anatomical single-piece arm for instanced park guests:
 * - Pivot at shoulder (y = 0) down to fingertips (y = -0.60).
 * - Rounded deltoid shoulder cap + sculpted upper arm + slight natural elbow bend (+Z)
 *   + tapered forearm + rounded hand silhouette.
 */
export function createSculptedArmGeometry(options?: {
  elbowBendRad?: number;
  side?: 'left' | 'right' | 'neutral';
}): THREE.BufferGeometry {
  const elbowBend = options?.elbowBendRad ?? 0.2;
  const sideSign = options?.side === 'left' ? -1 : options?.side === 'right' ? 1 : 0;

  // Smooth anatomical deltoid cap (blends cleanly into torso shoulder without bulging)
  const shoulder = new THREE.SphereGeometry(0.049, 9, 7);
  shoulder.scale(0.92, 1.04, 0.96);
  shoulder.translate(0, -0.01, 0);

  // Sculpted upper arm — bottom-to-top (increasing Y) so LatheGeometry normals face outward!
  const upperProfile = [
    new THREE.Vector2(0.039, -0.27),
    new THREE.Vector2(0.044, -0.18),
    new THREE.Vector2(0.049, -0.08),
    new THREE.Vector2(0.048, 0.0),
  ];
  const upper = new THREE.LatheGeometry(upperProfile, 9);

  // Smooth elbow joint cap
  const elbow = new THREE.SphereGeometry(0.039, 8, 6);
  elbow.translate(0, -0.268, 0);

  // Sculpted forearm — bottom-to-top (increasing Y) for outward normals, gently bent forward (+Z)
  const foreProfile = [
    new THREE.Vector2(0.027, -0.245),
    new THREE.Vector2(0.034, -0.17),
    new THREE.Vector2(0.041, -0.07),
    new THREE.Vector2(0.039, 0.0),
  ];
  const forearm = new THREE.LatheGeometry(foreProfile, 9);
  forearm.rotateX(-elbowBend);
  if (sideSign !== 0) {
    forearm.rotateZ(sideSign * 0.06);
  }
  forearm.translate(0, -0.265, 0);

  // Rounded hand positioned at wrist end
  const wristY = -0.265 - Math.cos(elbowBend) * 0.25;
  const wristZ = Math.sin(elbowBend) * 0.25;
  const wristX = sideSign !== 0 ? Math.sin(sideSign * 0.06) * 0.24 : 0;
  const hand = new THREE.SphereGeometry(0.035, 7, 6);
  hand.scale(0.68, 1.24, 0.96);
  hand.rotateX(-elbowBend);
  hand.translate(wristX, wristY - 0.025, wristZ + Math.sin(elbowBend) * 0.022);

  const merged = safeMerge([shoulder, upper, elbow, forearm, hand]);
  shoulder.dispose();
  upper.dispose();
  elbow.dispose();
  forearm.dispose();
  hand.dispose();
  return merged;
}

/**
 * Sculpted anatomical single-piece leg for instanced park guests:
 * - Pivot at hip (y = 0) down to sole of sneaker (y = -0.82).
 * - Rounded hip joint + sculpted thigh + knee + calf muscle contour + ankle + rounded sneaker shoe.
 */
export function createSculptedLegGeometry(): THREE.BufferGeometry {
  const hip = new THREE.SphereGeometry(0.068, 9, 7);
  hip.scale(0.96, 0.92, 0.98);
  hip.translate(0, -0.01, 0);

  // Bottom-to-top (increasing Y) so LatheGeometry normals face outward!
  const legProfile = [
    new THREE.Vector2(0.038, -0.745), // ankle
    new THREE.Vector2(0.047, -0.64), // lower calf
    new THREE.Vector2(0.056, -0.52), // upper calf swell
    new THREE.Vector2(0.051, -0.41), // knee joint
    new THREE.Vector2(0.056, -0.34), // above knee
    new THREE.Vector2(0.068, -0.14), // mid thigh
    new THREE.Vector2(0.071, 0.0), // upper thigh
  ];
  const limb = new THREE.LatheGeometry(legProfile, 10);

  // Slight calf fullness backward (-Z) and knee contour
  const pos = limb.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    if (y < -0.44 && y > -0.68 && z < 0) {
      z -= Math.sin(((y + 0.68) / 0.24) * Math.PI) * 0.012;
    }
    pos.setXYZ(i, x, y, z);
  }
  limb.computeVertexNormals();

  // Contoured sneaker / shoe at bottom of ankle (grounded at y = -0.82)
  const shoe = createSculptedShoeGeometry();
  shoe.translate(0, -0.785, 0.032);

  const merged = safeMerge([hip, limb, shoe]);
  hip.dispose();
  limb.dispose();
  shoe.dispose();
  return merged;
}

/**
 * Contoured sneaker / boot geometry (centered near ankle, sole at y = -0.035).
 */
export function createSculptedShoeGeometry(): THREE.BufferGeometry {
  const upper = new THREE.SphereGeometry(0.056, 9, 7);
  upper.scale(0.84, 0.64, 1.88);
  upper.translate(0, 0.0, 0.018);

  const sole = new THREE.CylinderGeometry(0.046, 0.048, 0.022, 9);
  sole.scale(0.95, 1.0, 2.08);
  sole.translate(0, -0.024, 0.018);

  const merged = safeMerge([upper, sole]);
  upper.dispose();
  sole.dispose();
  return merged;
}

/**
 * Seated bent leg (thigh forward + knee + calf down + shoe) in ONE draw call for ride passengers.
 * Pivot at hip (0, 0, 0).
 */
export function createSeatedLegGeometry(straddleYawRad = 0): THREE.BufferGeometry {
  const hip = new THREE.SphereGeometry(0.068, 8, 6);

  const thigh = new THREE.CylinderGeometry(0.066, 0.052, 0.36, 8);
  thigh.rotateX(Math.PI * 0.44);
  thigh.translate(0, -0.02, 0.16);

  const knee = new THREE.SphereGeometry(0.052, 8, 6);
  knee.translate(0, -0.04, 0.33);

  const shin = new THREE.CylinderGeometry(0.052, 0.038, 0.35, 8);
  shin.rotateX(0.08);
  shin.translate(0, -0.21, 0.345);

  const shoe = createSculptedShoeGeometry();
  shoe.scale(0.92, 0.92, 0.92);
  shoe.translate(0, -0.39, 0.375);

  const merged = safeMerge([hip, thigh, knee, shin, shoe]);
  if (straddleYawRad !== 0) {
    merged.rotateY(straddleYawRad);
  }
  hip.dispose();
  thigh.dispose();
  knee.dispose();
  shin.dispose();
  shoe.dispose();
  return merged;
}

/**
 * Grounded soft radial contact shadow texture (cached).
 */
let cachedShadowTex: THREE.CanvasTexture | null = null;

export function resetHumanBuilderCaches(): void {
  cachedShadowTex = null;
  cachedShadowMat = null;
  cachedCrowdSet = null;
  cachedSeatedSet = null;
  cachedDetailedSet = null;
}
export function getHumanContactShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  if (typeof document === 'undefined') {
    const tex = new THREE.CanvasTexture(new Uint8Array([0, 0, 0, 0]) as unknown as HTMLCanvasElement);
    cachedShadowTex = tex;
    return tex;
  }
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0.0, 'rgba(10, 12, 18, 0.48)');
    grad.addColorStop(0.5, 'rgba(10, 12, 18, 0.24)');
    grad.addColorStop(0.82, 'rgba(10, 12, 18, 0.06)');
    grad.addColorStop(1.0, 'rgba(10, 12, 18, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  cachedShadowTex = tex;
  return tex;
}

let cachedShadowMat: THREE.MeshBasicMaterial | null = null;
export function getHumanContactShadowMaterial(): THREE.MeshBasicMaterial {
  if (cachedShadowMat) return cachedShadowMat;
  cachedShadowMat = new THREE.MeshBasicMaterial({
    map: getHumanContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.78,
  });
  return cachedShadowMat;
}

function createShadowDiscGeometry(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(0.76, 0.76);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.025, 0);
  return g;
}

let cachedCrowdSet: CrowdHumanGeometrySet | null = null;
export function getCrowdHumanGeometries(): CrowdHumanGeometrySet {
  if (cachedCrowdSet) return cachedCrowdSet;
  cachedCrowdSet = {
    torso: createSculptedTorsoGeometry(11),
    head: createSculptedHeadGeometry('crowd'),
    hairShort: createSculptedHairGeometry('short', 'crowd'),
    hairFull: createSculptedHairGeometry('full', 'crowd'),
    cap: createSculptedCapGeometry(),
    sunhat: createSculptedSunhatGeometry(),
    backpack: createSculptedBackpackGeometry(),
    arm: createSculptedArmGeometry({ elbowBendRad: 0.2 }),
    leg: createSculptedLegGeometry(),
    seatedLeg: createSeatedLegGeometry(0),
    shadowDisc: createShadowDiscGeometry(),
  };
  return cachedCrowdSet;
}

let cachedSeatedSet: SeatedRiderGeometrySet | null = null;
export function getSeatedRiderGeometries(): SeatedRiderGeometrySet {
  if (cachedSeatedSet) return cachedSeatedSet;
  const torso = createSculptedTorsoGeometry(10);
  torso.scale(0.86, 0.84, 0.86);

  const head = createSculptedHeadGeometry('crowd');
  head.scale(0.94, 0.94, 0.94);

  const hairShort = createSculptedHairGeometry('short', 'crowd');
  hairShort.scale(0.94, 0.94, 0.94);

  const hairFull = createSculptedHairGeometry('full', 'crowd');
  hairFull.scale(0.94, 0.94, 0.94);

  const cap = createSculptedCapGeometry();
  cap.scale(0.94, 0.94, 0.94);

  const armLeft = createSculptedArmGeometry({ elbowBendRad: 0.58, side: 'left' });
  armLeft.scale(0.88, 0.86, 0.88);

  const armRight = createSculptedArmGeometry({ elbowBendRad: 0.58, side: 'right' });
  armRight.scale(0.88, 0.86, 0.88);

  const seatedLeg = createSeatedLegGeometry(0);
  seatedLeg.scale(0.88, 0.88, 0.88);

  const straddleLegLeft = createSeatedLegGeometry(-0.46);
  straddleLegLeft.scale(0.86, 0.86, 0.86);

  const straddleLegRight = createSeatedLegGeometry(0.46);
  straddleLegRight.scale(0.86, 0.86, 0.86);

  cachedSeatedSet = {
    torso,
    head,
    hairShort,
    hairFull,
    cap,
    armLeft,
    armRight,
    seatedLeg,
    straddleLegLeft,
    straddleLegRight,
  };
  return cachedSeatedSet;
}

let cachedDetailedSet: DetailedHumanGeometrySet | null = null;
export function getDetailedHumanGeometries(): DetailedHumanGeometrySet {
  if (cachedDetailedSet) return cachedDetailedSet;

  const pelvis = new THREE.SphereGeometry(0.155, 12, 8);
  pelvis.scale(1.06, 0.62, 0.68);

  const torso = createSculptedTorsoGeometry(14);

  const collar = new THREE.TorusGeometry(0.068, 0.017, 6, 14);
  collar.rotateX(Math.PI / 2);
  collar.scale(1.06, 1.0, 0.92);

  const head = createSculptedHeadGeometry('hero');
  const hairShort = createSculptedHairGeometry('short', 'hero');
  const hairFull = createSculptedHairGeometry('full', 'hero');

  const capCrown = new THREE.SphereGeometry(0.125, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.52);
  capCrown.scale(0.9, 1.04, 1.04);

  const capVisor = new THREE.CylinderGeometry(0.115, 0.12, 0.015, 12, 1, false, -Math.PI * 0.39, Math.PI * 0.78);
  capVisor.scale(0.95, 1.0, 1.22);
  capVisor.rotateX(0.15);

  // Articulated 2-segment arm for close-up hero/guard/cashier rigs (bottom-to-top Lathe for outward normals!)
  const upperArmShoulder = new THREE.SphereGeometry(0.049, 10, 8);
  upperArmShoulder.scale(0.94, 1.02, 0.96);
  const upperArmShaft = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.041, -0.27),
      new THREE.Vector2(0.045, -0.19),
      new THREE.Vector2(0.05, -0.09),
      new THREE.Vector2(0.049, 0.0),
    ],
    10
  );
  const upperArm = safeMerge([upperArmShoulder, upperArmShaft]);
  upperArmShoulder.dispose();
  upperArmShaft.dispose();

  const elbowCap = new THREE.SphereGeometry(0.04, 8, 6);
  const foreShaft = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.028, -0.255),
      new THREE.Vector2(0.035, -0.18),
      new THREE.Vector2(0.042, -0.07),
      new THREE.Vector2(0.04, 0.0),
    ],
    10
  );
  const forearm = safeMerge([elbowCap, foreShaft]);
  elbowCap.dispose();
  foreShaft.dispose();

  const hand = new THREE.SphereGeometry(0.036, 8, 6);
  hand.scale(0.68, 1.26, 0.98);

  // Articulated 2-segment leg for close-up hero/guard rigs (bottom-to-top Lathe for outward normals!)
  const hipCap = new THREE.SphereGeometry(0.07, 10, 8);
  const thighShaft = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.052, -0.41),
      new THREE.Vector2(0.058, -0.34),
      new THREE.Vector2(0.069, -0.16),
      new THREE.Vector2(0.071, 0.0),
    ],
    10
  );
  const thigh = safeMerge([hipCap, thighShaft]);
  hipCap.dispose();
  thighShaft.dispose();

  const kneeCap = new THREE.SphereGeometry(0.052, 8, 6);
  const calfShaft = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.04, -0.34),
      new THREE.Vector2(0.049, -0.24),
      new THREE.Vector2(0.057, -0.11),
      new THREE.Vector2(0.052, 0.0),
    ],
    10
  );
  const calf = safeMerge([kneeCap, calfShaft]);
  kneeCap.dispose();
  calfShaft.dispose();

  const shoe = createSculptedShoeGeometry();
  const backpack = createSculptedBackpackGeometry();
  const shadowDisc = createShadowDiscGeometry();

  cachedDetailedSet = {
    pelvis,
    torso,
    collar,
    head,
    hairShort,
    hairFull,
    capCrown,
    capVisor,
    upperArm,
    forearm,
    hand,
    thigh,
    calf,
    shoe,
    backpack,
    shadowDisc,
  };
  return cachedDetailedSet;
}

/**
 * Pure diagnostic helper (unit-tested) to validate any sculpted BufferGeometry.
 */
export function inspectGeometryHealth(geo: THREE.BufferGeometry): GeometryHealthReport {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  let hasNaN = false;
  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        hasNaN = true;
        break;
      }
    }
  }
  geo.computeBoundingBox();
  const bb = geo.boundingBox ?? new THREE.Box3();
  const size = new THREE.Vector3();
  bb.getSize(size);
  const triCount = geo.index ? geo.index.count / 3 : pos ? pos.count / 3 : 0;
  return {
    vertexCount: pos ? pos.count : 0,
    triangleCount: Math.floor(triCount),
    hasNaN,
    hasNormals: Boolean(norm && norm.count === pos?.count),
    minY: bb.min.y,
    maxY: bb.max.y,
    width: size.x,
    height: size.y,
    depth: size.z,
  };
}
