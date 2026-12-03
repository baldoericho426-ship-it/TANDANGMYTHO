import * as THREE from 'three';

export type CarouselMountKind = 'creature' | 'carriage';

export type CarouselCreatureId =
  | 'tandang'
  | 'tikbalang'
  | 'bakunawa'
  | 'sarimanok'
  | 'adarna'
  | 'carriage';

export interface CarouselMountRecord {
  m: THREE.Group;
  by: number;
  ph: number;
  kind: CarouselMountKind;
  creatureId: CarouselCreatureId;
  saddleX: number;
  saddleY: number;
  saddleZ: number;
  riderScale: number;
}

interface MenageriePalette {
  goldBody: THREE.MeshStandardMaterial;
  bronzeAccent: THREE.MeshStandardMaterial;
  ivoryGold: THREE.MeshStandardMaterial;
  maroonVelvet: THREE.MeshStandardMaterial;
  brassHardware: THREE.MeshStandardMaterial;
  obsidianEye: THREE.MeshStandardMaterial;
  jewelRuby: THREE.MeshStandardMaterial;
  jewelEmerald: THREE.MeshStandardMaterial;
  jewelSapphire: THREE.MeshStandardMaterial;
  jewelPearl: THREE.MeshStandardMaterial;
}

let cachedPalette: MenageriePalette | null = null;

function createCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  isColor = true
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getMenageriePalette(): MenageriePalette {
  if (cachedPalette) return cachedPalette;

  // 1. Hand-carved 24K Antique Gold Lacquer albedo & fine chiseled grain bump
  const goldMap = createCanvasTexture(256, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#f4d36e');
    grad.addColorStop(0.5, '#dfab3b');
    grad.addColorStop(1, '#c48d24');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255, 245, 200, 0.22)';
    ctx.lineWidth = 1.5;
    for (let y = 6; y < h; y += 12) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 16) {
        const wy = y + Math.sin(x * 0.08 + y * 0.1) * 2.2;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
  });

  const goldBump = createCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 8) {
        ctx.fillStyle = y % 16 === 0 ? '#9a9a9a' : '#6c6c6c';
        ctx.fillRect(0, y, w, 3);
      }
    },
    false
  );

  // 2. Royal Maroon Velvet & Embossed 24K Gold Okir Saddle Caparison
  const saddleMap = createCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#681325';
    ctx.fillRect(0, 0, w, h);

    // Subtle plush velvet weave shading
    for (let i = 0; i < 600; i++) {
      const px = (i * 73) % w;
      const py = (i * 137) % h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 28, 48, 0.24)' : 'rgba(54, 8, 18, 0.22)';
      ctx.fillRect(px, py, 3, 3);
    }

    // Gold Okir border ribbons along both caparison hems
    ctx.fillStyle = '#d9b043';
    ctx.fillRect(0, 12, w, 10);
    ctx.fillRect(0, h - 22, w, 10);
    ctx.fillStyle = '#f6dc84';
    ctx.fillRect(0, 26, w, 4);
    ctx.fillRect(0, h - 30, w, 4);

    // Repeating Filipino diamond & okir scroll motifs across the royal saddlecloth
    ctx.strokeStyle = '#e8c258';
    ctx.lineWidth = 3;
    for (let x = 24; x < w; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, h * 0.5 - 26);
      ctx.lineTo(x + 18, h * 0.5);
      ctx.lineTo(x, h * 0.5 + 26);
      ctx.lineTo(x - 18, h * 0.5);
      ctx.closePath();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x, h * 0.5, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#f2d06b';
      ctx.fill();
    }
  });

  cachedPalette = {
    goldBody: new THREE.MeshStandardMaterial({
      map: goldMap,
      bumpMap: goldBump,
      bumpScale: 0.025,
      color: 0xf4cf64,
      emissive: 0x7c5310,
      emissiveIntensity: 0.34,
      metalness: 0.78,
      roughness: 0.26,
    }),
    bronzeAccent: new THREE.MeshStandardMaterial({
      map: goldMap,
      bumpMap: goldBump,
      bumpScale: 0.032,
      color: 0xc28a2c,
      emissive: 0x5c3908,
      emissiveIntensity: 0.26,
      metalness: 0.82,
      roughness: 0.34,
    }),
    ivoryGold: new THREE.MeshStandardMaterial({
      color: 0xf6e6c2,
      emissive: 0x6b5324,
      emissiveIntensity: 0.16,
      metalness: 0.22,
      roughness: 0.38,
    }),
    maroonVelvet: new THREE.MeshStandardMaterial({
      map: saddleMap,
      color: 0xffffff,
      emissive: 0x26050c,
      emissiveIntensity: 0.28,
      roughness: 0.86,
      metalness: 0.06,
      side: THREE.DoubleSide,
    }),
    brassHardware: new THREE.MeshStandardMaterial({
      color: 0xf7d66d,
      emissive: 0x996d14,
      emissiveIntensity: 0.45,
      metalness: 0.88,
      roughness: 0.2,
    }),
    obsidianEye: new THREE.MeshStandardMaterial({
      color: 0x110c10,
      roughness: 0.1,
      metalness: 0.3,
    }),
    jewelRuby: new THREE.MeshStandardMaterial({
      color: 0xd9264b,
      emissive: 0x9c102e,
      emissiveIntensity: 0.85,
      roughness: 0.14,
      metalness: 0.24,
    }),
    jewelEmerald: new THREE.MeshStandardMaterial({
      color: 0x1bb87a,
      emissive: 0x0b7a4c,
      emissiveIntensity: 0.8,
      roughness: 0.14,
      metalness: 0.22,
    }),
    jewelSapphire: new THREE.MeshStandardMaterial({
      color: 0x2a86e8,
      emissive: 0x104c9c,
      emissiveIntensity: 0.8,
      roughness: 0.14,
      metalness: 0.24,
    }),
    jewelPearl: new THREE.MeshStandardMaterial({
      color: 0xfffaf0,
      emissive: 0xc2f2ff,
      emissiveIntensity: 1.15,
      roughness: 0.16,
      metalness: 0.12,
    }),
  };

  return cachedPalette;
}

/**
 * Builds a smooth, tapered organic tube along a 3D CatmullRomCurve3 with independent X/Z elliptical cross-section
 * so necks, serpentine dragon torsos, limbs, and flowing plumes read like hand-carved heirloom woodwork.
 */
function createTaperedTubeGeometry(
  curve: THREE.CatmullRomCurve3,
  tubularSegments: number,
  radialSegments: number,
  radiusFn: (t: number) => [number, number],
  capEnds = true
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, p);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const [rx, ry] = radiusFn(t);

    for (let j = 0; j <= radialSegments; j++) {
      const a = (j / radialSegments) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      v.copy(p)
        .addScaledVector(N, cosA * rx)
        .addScaledVector(B, sinA * ry);
      positions.push(v.x, v.y, v.z);
      uvs.push(j / radialSegments, t);
    }
  }

  const row = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * row + j;
      const b = (i + 1) * row + j;
      const c = (i + 1) * row + (j + 1);
      const d = i * row + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  if (capEnds) {
    // Start cap
    const p0 = curve.getPointAt(0);
    const startCenter = positions.length / 3;
    positions.push(p0.x, p0.y, p0.z);
    uvs.push(0.5, 0);
    for (let j = 0; j < radialSegments; j++) {
      indices.push(startCenter, j + 1, j);
    }
    // End cap
    const p1 = curve.getPointAt(1);
    const endCenter = positions.length / 3;
    const lastRing = tubularSegments * row;
    positions.push(p1.x, p1.y, p1.z);
    uvs.push(0.5, 1);
    for (let j = 0; j < radialSegments; j++) {
      indices.push(endCenter, lastRing + j, lastRing + j + 1);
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
 * Creates a sculpted sweeping feather/mane/tail plume blade in local +X/+Y space.
 */
function createPlumeBladeGeometry(
  length: number,
  maxWidth: number,
  curveDrop: number,
  thickness = 0.022,
  segs = 10
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = t * length;
    const y = Math.sin(t * Math.PI * 0.72) * curveDrop * 0.35 - t * t * curveDrop;
    const w = Math.sin(Math.pow(t, 0.75) * Math.PI) * maxWidth;
    const th = thickness * (1 - t * 0.65);

    // 4-point diamond cross-section: top spine, right edge, bottom spine, left edge
    positions.push(x, y + th, 0);
    uvs.push(0.5, t);
    positions.push(x, y, w * 0.5);
    uvs.push(1.0, t);
    positions.push(x, y - th * 0.6, 0);
    uvs.push(0.5, t);
    positions.push(x, y, -w * 0.5);
    uvs.push(0.0, t);
  }

  for (let i = 0; i < segs; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      indices.push(a + k, b + k, a + k2, b + k, b + k2, a + k2);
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
 * Adds a unified Royal Maroon Velvet & 24K Gold Okir carousel saddle caparison,
 * gilded pommel & cantle arches, brass mounting collar (around pole x=0, z=0), and hanging stirrups.
 */
function addRoyalCarouselSaddle(
  parent: THREE.Group,
  pal: MenageriePalette,
  opts: {
    x: number;
    y: number;
    radius: number;
    length: number;
    clothScaleZ?: number;
    stirrupDrop?: number;
    gemMat?: THREE.MeshStandardMaterial;
  }
) {
  const { x, y, radius, length, clothScaleZ = 0.84, stirrupDrop = 0.56, gemMat = pal.jewelRuby } = opts;
  const sg = new THREE.Group();

  // Contoured Royal Maroon Velvet saddle blanket hugging the flanks
  const cloth = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 1.03, length, 18, 1, true, -Math.PI * 0.36, Math.PI * 0.72),
    pal.maroonVelvet
  );
  cloth.rotation.z = Math.PI / 2;
  cloth.rotation.x = -Math.PI / 2;
  cloth.position.set(x, y - radius * 0.62, 0);
  cloth.scale.set(1.0, 1.0, clothScaleZ);
  sg.add(cloth);

  // Plush seat cushion pad right beneath the rider
  const cushion = new THREE.Mesh(new THREE.BoxGeometry(length * 0.72, 0.085, radius * clothScaleZ * 1.1), pal.maroonVelvet);
  cushion.position.set(x, y - 0.02, 0);
  sg.add(cushion);

  // Carved 24K gold pommel & cantle saddle arches
  const pommel = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.44, 0.032, 6, 16, Math.PI), pal.brassHardware);
  pommel.position.set(x + length * 0.4, y - 0.04, 0);
  pommel.rotation.y = Math.PI / 2;
  pommel.rotation.x = -0.25;
  sg.add(pommel);

  const cantle = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.48, 0.036, 6, 16, Math.PI), pal.brassHardware);
  cantle.position.set(x - length * 0.42, y - 0.03, 0);
  cantle.rotation.y = Math.PI / 2;
  cantle.rotation.x = 0.28;
  sg.add(cantle);

  // Brass pole collar locking the creature cleanly onto the carousel pole at local (0, *, 0)
  const poleCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.14, 12), pal.brassHardware);
  poleCollar.position.set(0, y + 0.05, 0);
  sg.add(poleCollar);
  const poleRing = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.022, 6, 14), pal.goldBody);
  poleRing.rotation.x = Math.PI / 2;
  poleRing.position.set(0, y + 0.12, 0);
  sg.add(poleRing);

  // Twin side jeweled saddle bosses & gilded stirrup straps
  for (const s of [-1, 1]) {
    const boss = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), gemMat);
    boss.scale.set(1.1, 1.1, 0.45);
    boss.position.set(x, y - radius * 0.42, s * (radius * clothScaleZ + 0.03));
    sg.add(boss);

    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, stirrupDrop, 5), pal.bronzeAccent);
    strap.position.set(x + 0.04, y - 0.18 - stirrupDrop * 0.5, s * (radius * clothScaleZ + 0.05));
    sg.add(strap);

    const stirrup = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.016, 5, 10), pal.brassHardware);
    stirrup.position.set(x + 0.04, y - 0.18 - stirrupDrop, s * (radius * clothScaleZ + 0.05));
    stirrup.rotation.y = Math.PI / 2;
    sg.add(stirrup);
  }

  parent.add(sg);
}

// =========================================================================
// 1. NOBLE TIKBALANG STEED (Slot 1 · 45°)
//    Regal prancing heirloom guardian horse with tall expressive ears,
//    flowing gilded mane/tail plumes, ruby breastplate & royal maroon saddle.
// =========================================================================
export function buildCarouselTikbalang(): THREE.Group {
  const g = new THREE.Group();
  const pal = getMenageriePalette();

  // 1. Sculpted Muscular Equine Barrel Torso + Chest & Haunch Bosses
  const torsoCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.66, 1.24, 0),
    new THREE.Vector3(-0.22, 1.16, 0),
    new THREE.Vector3(0.24, 1.2, 0),
    new THREE.Vector3(0.62, 1.36, 0),
  ]);
  const torsoGeo = createTaperedTubeGeometry(
    torsoCurve,
    18,
    14,
    (t) => {
      const rH = 0.34 + Math.sin(t * Math.PI) * 0.09;
      const rW = 0.29 + Math.sin(t * Math.PI) * 0.07;
      return [rH, rW];
    },
    true
  );
  const torso = new THREE.Mesh(torsoGeo, pal.goldBody);
  torso.castShadow = true;
  g.add(torso);

  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.37, 12, 10), pal.goldBody);
  chest.scale.set(1.12, 1.05, 0.9);
  chest.position.set(0.56, 1.36, 0);
  g.add(chest);

  const haunch = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), pal.goldBody);
  haunch.scale.set(1.16, 1.04, 0.92);
  haunch.position.set(-0.56, 1.28, 0);
  g.add(haunch);

  // 2. Arched Stallion Neck & Chiseled Noble Tikbalang Head
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.54, 1.44, 0),
    new THREE.Vector3(0.76, 1.78, 0),
    new THREE.Vector3(0.84, 2.1, 0),
    new THREE.Vector3(0.96, 2.26, 0),
  ]);
  const neckGeo = createTaperedTubeGeometry(
    neckCurve,
    14,
    12,
    (t) => [THREE.MathUtils.lerp(0.27, 0.145, t), THREE.MathUtils.lerp(0.21, 0.125, t)],
    true
  );
  const neck = new THREE.Mesh(neckGeo, pal.goldBody);
  neck.castShadow = true;
  g.add(neck);

  // Head assembly
  const head = new THREE.Group();
  head.position.set(0.95, 2.26, 0);
  head.rotation.z = -0.44;

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), pal.goldBody);
  cranium.scale.set(1.25, 0.95, 0.85);
  head.add(cranium);

  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.145, 0.44, 10), pal.goldBody);
  muzzle.rotation.z = -Math.PI / 2;
  muzzle.position.set(0.27, -0.04, 0);
  head.add(muzzle);

  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 8), pal.ivoryGold);
  noseTip.scale.set(1.05, 0.9, 1.0);
  noseTip.position.set(0.48, -0.04, 0);
  head.add(noseTip);

  // Iconic tall upright expressive Tikbalang ears + glossy eyes + gilded bridle
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.34, 6), pal.goldBody);
    ear.position.set(-0.04, 0.25, s * 0.11);
    ear.rotation.set(s * 0.18, 0, 0.12);
    head.add(ear);
    const earInner = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.24, 5), pal.maroonVelvet);
    earInner.position.set(-0.02, 0.23, s * 0.115);
    earInner.rotation.set(s * 0.18, 0, 0.12);
    head.add(earInner);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 7, 6), pal.obsidianEye);
    eye.position.set(0.11, 0.04, s * 0.13);
    head.add(eye);
  }

  // Golden bridle noseband, browband & ruby forehead crest gem
  const noseBand = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.018, 6, 12), pal.brassHardware);
  noseBand.rotation.y = Math.PI / 2;
  noseBand.position.set(0.34, -0.04, 0);
  head.add(noseBand);

  const browBand = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.018, 6, 12), pal.brassHardware);
  browBand.rotation.y = Math.PI / 2;
  browBand.position.set(0.06, 0.03, 0);
  head.add(browBand);

  const foreheadGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), pal.jewelRuby);
  foreheadGem.position.set(0.16, 0.12, 0);
  head.add(foreheadGem);

  g.add(head);

  // 3. Sweeping Layered Gilded Mane Crest & Gilded Forelock
  const maneBladeGeo = createPlumeBladeGeometry(0.36, 0.11, 0.14, 0.024, 8);
  for (let m = 0; m < 7; m++) {
    const t = m / 6;
    const mp = neckCurve.getPointAt(0.1 + t * 0.85);
    const blade = new THREE.Mesh(maneBladeGeo, m % 2 === 0 ? pal.bronzeAccent : pal.ivoryGold);
    blade.position.set(mp.x - 0.16, mp.y + 0.09, (m % 2 === 0 ? 1 : -1) * 0.035);
    blade.rotation.set(0, Math.PI, -0.35 - t * 0.35);
    blade.scale.setScalar(0.85 + Math.sin(t * Math.PI) * 0.35);
    g.add(blade);
  }

  // 4. Ornate Golden Breastplate Collar with Glowing Ruby Medallion
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.03, 7, 18, Math.PI * 1.15), pal.brassHardware);
  collar.position.set(0.58, 1.38, 0);
  collar.rotation.set(Math.PI / 2, 0.45, -Math.PI * 0.58);
  g.add(collar);

  const breastGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), pal.jewelRuby);
  breastGem.scale.set(0.45, 1.25, 0.9);
  breastGem.position.set(0.95, 1.34, 0);
  g.add(breastGem);

  // 5. Four Dynamic Prancing Carousel Legs (multi-segment thighs, joints, cannons & bronze hooves)
  const buildLeg = (pts: THREE.Vector3[], rTop: number, rBot: number) => {
    const legCurve = new THREE.CatmullRomCurve3(pts);
    const legGeo = createTaperedTubeGeometry(
      legCurve,
      12,
      8,
      (t) => {
        const rad = THREE.MathUtils.lerp(rTop, rBot, t);
        return [rad, rad * 0.92];
      },
      true
    );
    const legMesh = new THREE.Mesh(legGeo, pal.goldBody);
    legMesh.castShadow = true;
    g.add(legMesh);

    const endPt = pts[pts.length - 1];
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(rBot * 0.95, rBot * 1.35, 0.12, 8), pal.bronzeAccent);
    hoof.position.set(endPt.x, endPt.y - 0.04, endPt.z);
    g.add(hoof);

    // Gilded fetlock feather ring just above the hoof
    const fetlock = new THREE.Mesh(new THREE.TorusGeometry(rBot * 1.05, 0.022, 5, 10), pal.ivoryGold);
    fetlock.rotation.x = Math.PI / 2;
    fetlock.position.set(endPt.x, endPt.y + 0.05, endPt.z);
    g.add(fetlock);
  };

  // Front-Right lifted high in noble gallop, Front-Left extended forward
  buildLeg(
    [
      new THREE.Vector3(0.56, 1.18, 0.2),
      new THREE.Vector3(0.76, 0.92, 0.23),
      new THREE.Vector3(0.98, 0.72, 0.22),
      new THREE.Vector3(0.86, 0.44, 0.22),
    ],
    0.135,
    0.058
  );
  buildLeg(
    [
      new THREE.Vector3(0.54, 1.18, -0.2),
      new THREE.Vector3(0.84, 0.9, -0.22),
      new THREE.Vector3(1.1, 0.64, -0.22),
      new THREE.Vector3(1.18, 0.36, -0.22),
    ],
    0.135,
    0.058
  );
  // Hind legs driving gracefully behind (all hooves >= y=0.14 for solid deck clearance!)
  buildLeg(
    [
      new THREE.Vector3(-0.58, 1.14, 0.22),
      new THREE.Vector3(-0.78, 0.78, 0.24),
      new THREE.Vector3(-0.68, 0.46, 0.22),
      new THREE.Vector3(-0.84, 0.16, 0.22),
    ],
    0.155,
    0.06
  );
  buildLeg(
    [
      new THREE.Vector3(-0.58, 1.14, -0.22),
      new THREE.Vector3(-0.86, 0.82, -0.24),
      new THREE.Vector3(-0.96, 0.48, -0.22),
      new THREE.Vector3(-1.14, 0.22, -0.22),
    ],
    0.155,
    0.06
  );

  // 6. Flowing Gilded Plume Tail
  const tailPlumeGeo = createPlumeBladeGeometry(0.76, 0.18, 0.44, 0.028, 10);
  for (let i = -2; i <= 2; i++) {
    const tp = new THREE.Mesh(tailPlumeGeo, i % 2 === 0 ? pal.bronzeAccent : pal.ivoryGold);
    tp.position.set(-0.86, 1.38 - Math.abs(i) * 0.04, i * 0.05);
    tp.rotation.set(i * 0.14, Math.PI + i * 0.12, -0.24 - Math.abs(i) * 0.08);
    g.add(tp);
  }

  // 7. Unified Royal Maroon Velvet & Gold Okir Saddle Caparison
  addRoyalCarouselSaddle(g, pal, {
    x: -0.06,
    y: 1.54,
    radius: 0.42,
    length: 0.76,
    clothScaleZ: 0.86,
    stirrupDrop: 0.56,
    gemMat: pal.jewelRuby,
  });

  return g;
}

// =========================================================================
// 2. CARVED BABY BAKUNAWA DRAGON (Slot 3 · 135°)
//    Friendly sculpted young Lunar Sea-Serpent with overlapping gold scales,
//    crescent-moon horns, playful whiskers, curled tail holding a Moon Pearl.
// =========================================================================
export function buildCarouselBabyBakunawa(): THREE.Group {
  const g = new THREE.Group();
  const pal = getMenageriePalette();

  // 1. Buoyant S-Curved Serpentine Dragon Body (proud raised chest -> saddle dip -> curled tail)
  const spineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.92, 1.98, 0), // Neck top / skull base
    new THREE.Vector3(0.7, 1.62, 0), // Proud chest arch
    new THREE.Vector3(0.32, 1.24, 0), // Front torso
    new THREE.Vector3(-0.08, 1.14, 0), // Cushioned saddle hollow
    new THREE.Vector3(-0.56, 1.18, 0), // Hind quarters
    new THREE.Vector3(-0.98, 1.44, 0.08), // Tail sweep up
    new THREE.Vector3(-1.14, 1.92, 0.12), // High curled tail crest
    new THREE.Vector3(-0.92, 2.18, 0.06), // Tail tip curling forward around lunar pearl
  ]);
  const bodyGeo = createTaperedTubeGeometry(
    spineCurve,
    28,
    14,
    (t) => {
      let r: number;
      if (t < 0.22) {
        r = THREE.MathUtils.lerp(0.18, 0.34, t / 0.22);
      } else if (t < 0.56) {
        r = 0.35 + Math.sin(((t - 0.22) / 0.34) * Math.PI) * 0.05;
      } else {
        r = THREE.MathUtils.lerp(0.34, 0.085, (t - 0.56) / 0.44);
      }
      return [r, r * 0.9];
    },
    true
  );
  const body = new THREE.Mesh(bodyGeo, pal.goldBody);
  body.castShadow = true;
  g.add(body);

  // 2. Sculpted Overlapping Dorsal Dragon Ridge Plates + Ribbed Bronze Belly Scutes
  const dorsalPlateGeo = new THREE.ConeGeometry(0.082, 0.22, 5);
  for (let i = 0; i < 15; i++) {
    const t = 0.06 + (i / 14) * 0.86;
    // Leave saddle seating zone clear on top (t ~ 0.28..0.52) so rider sits flush!
    if (t > 0.28 && t < 0.52) continue;
    const pt = spineCurve.getPointAt(t);
    const tan = spineCurve.getTangentAt(t).normalize();
    const plate = new THREE.Mesh(dorsalPlateGeo, i % 2 === 0 ? pal.bronzeAccent : pal.brassHardware);
    plate.position.set(pt.x - tan.y * 0.22, pt.y + tan.x * 0.22 + 0.04, pt.z);
    plate.rotation.z = Math.atan2(tan.y, tan.x) - Math.PI * 0.22;
    plate.scale.set(0.85, 0.72 + (1 - Math.abs(t - 0.45)) * 0.48, 0.55);
    g.add(plate);
  }

  // Ribbed antique-ivory/bronze belly plates along the lower torso arc
  for (let i = 0; i < 8; i++) {
    const t = 0.14 + (i / 7) * 0.52;
    const pt = spineCurve.getPointAt(t);
    const scute = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 6, 12, Math.PI), pal.ivoryGold);
    scute.position.set(pt.x, pt.y - 0.09, pt.z);
    scute.rotation.y = Math.PI / 2;
    scute.rotation.x = Math.PI;
    g.add(scute);
  }

  // 3. Friendly Expressive Baby Bakunawa Head + Crescent Moon Horns + Sea-Dragon Barbels
  const head = new THREE.Group();
  head.position.set(0.95, 2.02, 0);
  head.rotation.z = -0.18;

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), pal.goldBody);
  skull.scale.set(1.22, 0.96, 1.05);
  head.add(skull);

  const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.185, 0.36, 10), pal.goldBody);
  snout.rotation.z = -Math.PI / 2;
  snout.position.set(0.24, -0.02, 0);
  head.add(snout);

  const snoutTip = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), pal.goldBody);
  snoutTip.scale.set(1.0, 0.82, 1.06);
  snoutTip.position.set(0.41, -0.02, 0);
  head.add(snoutTip);

  // Cute friendly lower jaw smile
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.2), pal.ivoryGold);
  jaw.position.set(0.22, -0.13, 0);
  jaw.rotation.z = 0.08;
  head.add(jaw);

  // Twin sweeping golden crescent-moon horns + glowing ruby/gold eyes + curled dragon barbels
  for (const s of [-1, 1]) {
    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.02, 0.18, s * 0.12),
      new THREE.Vector3(-0.18, 0.38, s * 0.2),
      new THREE.Vector3(-0.08, 0.54, s * 0.22),
    ]);
    head.add(new THREE.Mesh(new THREE.TubeGeometry(hornCurve, 10, 0.036, 6, false), pal.ivoryGold));

    // Flared aquatic bronze-gold cheek fins
    const cheekFin = new THREE.Mesh(createPlumeBladeGeometry(0.28, 0.12, 0.05, 0.016, 6), pal.bronzeAccent);
    cheekFin.position.set(-0.06, 0.02, s * 0.2);
    cheekFin.rotation.set(s * 0.35, Math.PI + s * 0.45, 0.15);
    head.add(cheekFin);

    // Friendly curled sea-dragon whisker barbels
    const whiskCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.34, -0.03, s * 0.11),
      new THREE.Vector3(0.42, -0.14, s * 0.26),
      new THREE.Vector3(0.26, -0.26, s * 0.3),
    ]);
    head.add(new THREE.Mesh(new THREE.TubeGeometry(whiskCurve, 8, 0.016, 5, false), pal.brassHardware));

    // Bright expressive eyes with ruby jewel brow ridge
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), pal.obsidianEye);
    eye.position.set(0.14, 0.07, s * 0.17);
    head.add(eye);
    const browGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), pal.jewelEmerald);
    browGem.position.set(0.1, 0.15, s * 0.16);
    head.add(browGem);
  }

  // Forehead miniature golden crescent crest
  const lunarCrest = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.022, 6, 12, Math.PI * 1.3), pal.brassHardware);
  lunarCrest.position.set(0.14, 0.23, 0);
  lunarCrest.rotation.set(0, Math.PI / 2, Math.PI * 0.65);
  head.add(lunarCrest);

  g.add(head);

  // 4. Four Playful Finned Dragon Limbs (grounded comfortably above deck y >= 0.42)
  const buildDragonLimb = (pts: THREE.Vector3[], side: number) => {
    const lc = new THREE.CatmullRomCurve3(pts);
    const lg = createTaperedTubeGeometry(lc, 10, 8, (t) => [THREE.MathUtils.lerp(0.115, 0.068, t), THREE.MathUtils.lerp(0.1, 0.062, t)], true);
    g.add(new THREE.Mesh(lg, pal.goldBody));
    const end = pts[pts.length - 1];
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 6), pal.bronzeAccent);
    paw.scale.set(1.25, 0.65, 1.05);
    paw.position.copy(end);
    g.add(paw);
    // Webbed aquatic forearm fin
    const mid = pts[1];
    const fin = new THREE.Mesh(createPlumeBladeGeometry(0.24, 0.1, 0.06, 0.014, 6), pal.bronzeAccent);
    fin.position.set(mid.x - 0.04, mid.y, mid.z + side * 0.05);
    fin.rotation.set(side * 0.25, Math.PI, -0.35);
    g.add(fin);
  };
  for (const s of [-1, 1]) {
    buildDragonLimb(
      [
        new THREE.Vector3(0.46, 1.04, s * 0.26),
        new THREE.Vector3(0.62, 0.78, s * 0.32),
        new THREE.Vector3(0.74, 0.56, s * 0.28),
      ],
      s
    );
    buildDragonLimb(
      [
        new THREE.Vector3(-0.46, 1.02, s * 0.26),
        new THREE.Vector3(-0.62, 0.72, s * 0.32),
        new THREE.Vector3(-0.54, 0.48, s * 0.28),
      ],
      s
    );
  }

  // 5. Tail-Tip Fan Fin & Luminous Lunar Pearl cradled inside the curled tail!
  const tailFanGeo = createPlumeBladeGeometry(0.42, 0.16, 0.12, 0.018, 8);
  for (let f = -1; f <= 1; f++) {
    const tf = new THREE.Mesh(tailFanGeo, f === 0 ? pal.brassHardware : pal.bronzeAccent);
    tf.position.set(-0.92, 2.18, 0.06 + f * 0.03);
    tf.rotation.set(f * 0.25, f * 0.2, 0.55 + f * 0.15);
    g.add(tf);
  }
  const moonPearl = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), pal.jewelPearl);
  moonPearl.position.set(-0.84, 1.98, 0.06);
  g.add(moonPearl);
  const pearlCradle = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.024, 6, 14, Math.PI * 1.25), pal.brassHardware);
  pearlCradle.position.set(-0.84, 1.98, 0.06);
  pearlCradle.rotation.z = -Math.PI * 0.6;
  g.add(pearlCradle);

  // 6. Unified Royal Maroon Velvet & Gold Okir Saddle nestled neatly in the dragon's mid-back dip
  addRoyalCarouselSaddle(g, pal, {
    x: -0.06,
    y: 1.5,
    radius: 0.41,
    length: 0.74,
    clothScaleZ: 0.88,
    stirrupDrop: 0.52,
    gemMat: pal.jewelEmerald,
  });

  return g;
}

// =========================================================================
// 3. JEWELED SARIMANOK BIRD (Slot 5 · 225°)
//    Regal Maranao mythical bird in unified 24K gold & maroon lacquer with
//    sweeping Okir filigree crown crest, flared wings, jeweled tail fan,
//    and the iconic sculpted golden fish hanging from its beak!
// =========================================================================
export function buildCarouselSarimanok(): THREE.Group {
  const g = new THREE.Group();
  const pal = getMenageriePalette();

  // 1. Proud High-Chested Avian Torso + Tapered Royal Neck
  const bodyCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.62, 1.24, 0),
    new THREE.Vector3(-0.14, 1.18, 0),
    new THREE.Vector3(0.34, 1.32, 0),
    new THREE.Vector3(0.68, 1.66, 0),
    new THREE.Vector3(0.84, 2.08, 0),
    new THREE.Vector3(0.92, 2.28, 0),
  ]);
  const bodyGeo = createTaperedTubeGeometry(
    bodyCurve,
    22,
    14,
    (t) => {
      let rx: number;
      let rz: number;
      if (t < 0.45) {
        const u = t / 0.45;
        rx = 0.24 + Math.sin(u * Math.PI * 0.85) * 0.22;
        rz = 0.22 + Math.sin(u * Math.PI * 0.85) * 0.16;
      } else {
        const u = (t - 0.45) / 0.55;
        rx = THREE.MathUtils.lerp(0.42, 0.13, u);
        rz = THREE.MathUtils.lerp(0.35, 0.12, u);
      }
      return [rx, rz];
    },
    true
  );
  const body = new THREE.Mesh(bodyGeo, pal.goldBody);
  body.castShadow = true;
  g.add(body);

  // Sculpted hammered-bronze breast medallion & layered collar scallops
  const breastCollar = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.032, 7, 18, Math.PI * 1.1), pal.brassHardware);
  breastCollar.position.set(0.58, 1.54, 0);
  breastCollar.rotation.set(Math.PI / 2, 0.5, -Math.PI * 0.55);
  g.add(breastCollar);
  const breastJewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.078, 0), pal.jewelSapphire);
  breastJewel.scale.set(0.48, 1.3, 0.92);
  breastJewel.position.set(0.92, 1.5, 0);
  g.add(breastJewel);

  // 2. Sculpted Maranao Head + Sweeping Okir Scroll Crown Crest + Hanging Golden Fish!
  const head = new THREE.Group();
  head.position.set(0.92, 2.28, 0);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.175, 10, 8), pal.goldBody);
  skull.scale.set(1.18, 0.96, 0.92);
  head.add(skull);

  // Curved regal golden beak
  const upperBeak = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.34, 7), pal.brassHardware);
  upperBeak.rotation.z = -Math.PI / 2 - 0.18;
  upperBeak.position.set(0.28, -0.02, 0);
  head.add(upperBeak);

  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.034, 7, 6), pal.obsidianEye);
    eye.position.set(0.08, 0.04, s * 0.13);
    head.add(eye);
    const eyeRing = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.012, 5, 10), pal.ivoryGold);
    eyeRing.position.set(0.08, 0.04, s * 0.145);
    head.add(eyeRing);
  }

  // Sweeping Maranao Okir Filigree Crown Crest with Emerald & Sapphire Jewels
  const crestBladeGeo = createPlumeBladeGeometry(0.46, 0.085, 0.16, 0.02, 8);
  for (let c = 0; c < 5; c++) {
    const frac = c / 4;
    const cb = new THREE.Mesh(crestBladeGeo, c % 2 === 0 ? pal.brassHardware : pal.bronzeAccent);
    cb.position.set(0.04 - frac * 0.12, 0.14 + frac * 0.04, 0);
    cb.rotation.set(0, Math.PI, -0.45 - frac * 0.24);
    cb.scale.setScalar(0.75 + Math.sin(frac * Math.PI) * 0.45);
    head.add(cb);

    if (c === 1 || c === 3) {
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.042, 0),
        c === 1 ? pal.jewelEmerald : pal.jewelSapphire
      );
      gem.position.set(-0.24 - frac * 0.16, 0.34 + frac * 0.08, 0);
      head.add(gem);
    }
  }

  // Iconic Miniature Golden Fish suspended cleanly from the Sarimanok's beak!
  const fishCord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 4), pal.brassHardware);
  fishCord.position.set(0.42, -0.17, 0);
  head.add(fishCord);

  const fishGrp = new THREE.Group();
  fishGrp.position.set(0.42, -0.32, 0);
  fishGrp.rotation.z = 0.22;
  const fishBody = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), pal.brassHardware);
  fishBody.scale.set(1.55, 0.72, 0.42);
  fishGrp.add(fishBody);
  const fishTail = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.14, 4), pal.bronzeAccent);
  fishTail.rotation.z = Math.PI / 2;
  fishTail.position.set(-0.15, 0, 0);
  fishGrp.add(fishTail);
  const fishJewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), pal.jewelEmerald);
  fishJewel.position.set(0.04, 0.01, 0);
  fishGrp.add(fishJewel);
  head.add(fishGrp);

  g.add(head);

  // 3. Flared Multi-Tier Filigree Wings framing both flanks
  const wingBladeGeo = createPlumeBladeGeometry(0.78, 0.16, 0.2, 0.022, 9);
  for (const s of [-1, 1]) {
    const wing = new THREE.Group();
    wing.position.set(0.18, 1.38, s * 0.34);
    wing.rotation.set(s * 0.22, s * -0.28, 0.18);
    for (let f = 0; f < 5; f++) {
      const feather = new THREE.Mesh(wingBladeGeo, f % 2 === 0 ? pal.goldBody : pal.bronzeAccent);
      feather.position.set(-f * 0.05, 0.06 - f * 0.075, s * f * 0.018);
      feather.rotation.set(0, Math.PI, -0.18 - f * 0.12);
      feather.scale.setScalar(1.04 - f * 0.09);
      wing.add(feather);
    }
    const wingGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.058, 0), pal.jewelEmerald);
    wingGem.scale.set(1.1, 0.75, 0.45);
    wingGem.position.set(-0.08, 0.08, s * 0.07);
    wing.add(wingGem);
    g.add(wing);
  }

  // 4. Grand Cascading Jeweled Tail Fan (9 arched filigree plumes with emerald & sapphire eyes)
  const tailGeo = createPlumeBladeGeometry(1.06, 0.16, 0.42, 0.024, 12);
  for (let i = 0; i < 9; i++) {
    const frac = i / 8 - 0.5;
    const plume = new THREE.Mesh(tailGeo, i % 2 === 0 ? pal.goldBody : pal.bronzeAccent);
    plume.position.set(-0.62, 1.38 + (0.25 - Math.abs(frac)) * 0.24, frac * 0.26);
    plume.rotation.set(frac * 0.52, Math.PI + frac * 0.62, -0.62 + Math.abs(frac) * 0.34);
    const sc = 0.88 + (1 - Math.abs(frac) * 1.4) * 0.28;
    plume.scale.setScalar(sc);
    g.add(plume);

    if (i % 2 === 0) {
      const tipGem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.055, 0),
        i % 4 === 0 ? pal.jewelEmerald : pal.jewelSapphire
      );
      tipGem.scale.set(1.15, 0.85, 0.45);
      tipGem.position.set(
        -0.62 - Math.cos(0.45) * 0.88 * sc,
        1.38 + Math.sin(0.55 - Math.abs(frac) * 0.35) * 0.72 * sc,
        frac * 0.72
      );
      g.add(tipGem);
    }
  }

  // 5. Sculpted Golden Avian Legs & Talons tucked cleanly above carousel deck
  for (const s of [-1, 1]) {
    const legCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.04, 0.94, s * 0.18),
      new THREE.Vector3(-0.18, 0.62, s * 0.2),
      new THREE.Vector3(0.08, 0.32, s * 0.18),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(legCurve, 8, 0.055, 6, false), pal.bronzeAccent));
    for (let t = -1; t <= 1; t++) {
      const talon = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.18, 5), pal.brassHardware);
      talon.rotation.z = -Math.PI / 2 + 0.25;
      talon.rotation.y = t * 0.42;
      talon.position.set(0.15, 0.28, s * 0.18 + t * 0.045);
      g.add(talon);
    }
  }

  // 6. Unified Royal Maroon Velvet & Gold Okir Saddle
  addRoyalCarouselSaddle(g, pal, {
    x: -0.08,
    y: 1.54,
    radius: 0.42,
    length: 0.74,
    clothScaleZ: 0.85,
    stirrupDrop: 0.54,
    gemMat: pal.jewelSapphire,
  });

  return g;
}

// =========================================================================
// 4. RADIANT IBONG ADARNA BIRD (Slot 7 · 315°)
//    Graceful mythical songbird with slender swan-like S-neck, multi-tiered
//    gilded crown plume, swept songbird wings, and 3 undulating ribbon tail
//    plumes tipped with luminous pearl-gold & rose-ruby song gems.
// =========================================================================
export function buildCarouselIbongAdarna(): THREE.Group {
  const g = new THREE.Group();
  const pal = getMenageriePalette();

  // 1. Sleek Sculpted Songbird Torso + Graceful Slender S-Curved Neck
  const adarnaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.62, 1.28, 0),
    new THREE.Vector3(-0.14, 1.2, 0),
    new THREE.Vector3(0.32, 1.28, 0),
    new THREE.Vector3(0.64, 1.56, 0),
    new THREE.Vector3(0.7, 1.98, 0),
    new THREE.Vector3(0.88, 2.34, 0),
  ]);
  const bodyGeo = createTaperedTubeGeometry(
    adarnaCurve,
    24,
    14,
    (t) => {
      let rx: number;
      let rz: number;
      if (t < 0.44) {
        const u = t / 0.44;
        rx = 0.2 + Math.sin(u * Math.PI * 0.88) * 0.21;
        rz = 0.19 + Math.sin(u * Math.PI * 0.88) * 0.16;
      } else {
        const u = (t - 0.44) / 0.56;
        rx = THREE.MathUtils.lerp(0.36, 0.105, u);
        rz = THREE.MathUtils.lerp(0.3, 0.1, u);
      }
      return [rx, rz];
    },
    true
  );
  const body = new THREE.Mesh(bodyGeo, pal.goldBody);
  body.castShadow = true;
  g.add(body);

  // Delicate gilded ivory-cream songbird breast inlay
  const breastInlay = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), pal.ivoryGold);
  breastInlay.scale.set(0.95, 1.15, 0.78);
  breastInlay.position.set(0.42, 1.38, 0);
  g.add(breastInlay);

  // 2. Refined Singing Head + 3-Tier Celestial Crown Plumes
  const head = new THREE.Group();
  head.position.set(0.89, 2.35, 0);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 8), pal.goldBody);
  skull.scale.set(1.18, 0.95, 0.92);
  head.add(skull);

  // Delicate parted singing songbird beak
  const beakTop = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.28, 6), pal.brassHardware);
  beakTop.rotation.z = -Math.PI / 2 + 0.12;
  beakTop.position.set(0.24, 0.03, 0);
  head.add(beakTop);

  const beakBot = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.23, 6), pal.bronzeAccent);
  beakBot.rotation.z = -Math.PI / 2 - 0.22;
  beakBot.position.set(0.21, -0.05, 0);
  head.add(beakBot);

  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 7, 6), pal.obsidianEye);
    eye.position.set(0.07, 0.04, s * 0.12);
    head.add(eye);
  }

  // Five delicate arched celestial crown filaments tipped with glowing pearl & ruby gems
  for (let c = 0; c < 5; c++) {
    const frac = c / 4;
    const spread = (frac - 0.5) * 0.45;
    const len = 0.34 + (1 - Math.abs(frac - 0.5) * 1.4) * 0.24;
    const crownCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.02 - frac * 0.06, 0.12, spread * 0.14),
      new THREE.Vector3(-0.12 - frac * 0.08, 0.12 + len * 0.65, spread * 0.26),
      new THREE.Vector3(-0.24 - frac * 0.1, 0.1 + len, spread * 0.34),
    ]);
    head.add(new THREE.Mesh(new THREE.TubeGeometry(crownCurve, 8, 0.015, 5, false), pal.brassHardware));

    const tipPt = crownCurve.getPoint(1);
    const crownGem = new THREE.Mesh(
      new THREE.SphereGeometry(0.038, 7, 6),
      c % 2 === 0 ? pal.jewelPearl : pal.jewelRuby
    );
    crownGem.position.copy(tipPt);
    head.add(crownGem);
  }
  g.add(head);

  // 3. Graceful Swept Songbird Wings with Ivory-Gold Secondary Feathers & Ruby Wing-Bar Trim
  const wingGeo = createPlumeBladeGeometry(0.84, 0.145, 0.18, 0.02, 10);
  for (const s of [-1, 1]) {
    const wing = new THREE.Group();
    wing.position.set(0.16, 1.38, s * 0.32);
    wing.rotation.set(s * 0.18, s * -0.22, 0.26);
    for (let f = 0; f < 5; f++) {
      const mat = f === 0 || f === 2 ? pal.goldBody : f === 1 ? pal.ivoryGold : pal.bronzeAccent;
      const blade = new THREE.Mesh(wingGeo, mat);
      blade.position.set(-f * 0.055, 0.08 - f * 0.07, s * f * 0.016);
      blade.rotation.set(0, Math.PI, -0.14 - f * 0.11);
      blade.scale.setScalar(1.06 - f * 0.08);
      wing.add(blade);
    }
    const wingPin = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 0), pal.jewelRuby);
    wingPin.scale.set(1.2, 0.65, 0.45);
    wingPin.position.set(-0.06, 0.09, s * 0.065);
    wing.add(wingPin);
    g.add(wing);
  }

  // 4. Iconic 3 Long Undulating Ribbon Tail Plumes tipped with Luminous Pearl & Ruby Song Fans!
  const tailFanGeo = createPlumeBladeGeometry(0.42, 0.18, 0.08, 0.018, 8);
  const ribbonSpecs: { zOff: number; lift: number; len: number; gemMat: THREE.MeshStandardMaterial }[] = [
    { zOff: 0, lift: 0.72, len: 1.34, gemMat: pal.jewelPearl },
    { zOff: -0.28, lift: 0.48, len: 1.18, gemMat: pal.jewelRuby },
    { zOff: 0.28, lift: 0.48, len: 1.18, gemMat: pal.jewelRuby },
  ];
  ribbonSpecs.forEach(({ zOff, lift, len, gemMat }) => {
    const rCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.62, 1.34, zOff * 0.32),
      new THREE.Vector3(-0.62 - len * 0.36, 1.34 + lift * 0.62, zOff * 0.85),
      new THREE.Vector3(-0.62 - len * 0.72, 1.34 + lift * 0.22, zOff * 1.15),
      new THREE.Vector3(-0.62 - len, 1.34 + lift * 0.78, zOff * 0.95),
    ]);
    const ribGeo = createTaperedTubeGeometry(
      rCurve,
      16,
      6,
      (t) => [0.022 + Math.sin(t * Math.PI) * 0.014, 0.048 + Math.sin(t * Math.PI) * 0.022],
      true
    );
    g.add(new THREE.Mesh(ribGeo, pal.brassHardware));

    const endPt = rCurve.getPoint(1);
    const fan = new THREE.Mesh(tailFanGeo, pal.ivoryGold);
    fan.position.copy(endPt);
    fan.rotation.set(zOff * 0.5, Math.PI, -0.35);
    g.add(fan);

    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), gemMat);
    gem.scale.set(1.2, 0.88, 0.52);
    gem.position.set(endPt.x - 0.18, endPt.y + 0.06, endPt.z);
    g.add(gem);
  });

  // 5. Delicate Golden Songbird Legs & Perching Talons
  for (const s of [-1, 1]) {
    const legCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.04, 0.96, s * 0.16),
      new THREE.Vector3(-0.16, 0.64, s * 0.18),
      new THREE.Vector3(0.06, 0.36, s * 0.16),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(legCurve, 8, 0.044, 6, false), pal.bronzeAccent));
    for (let t = -1; t <= 1; t++) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.15, 5), pal.brassHardware);
      claw.rotation.z = -Math.PI / 2 + 0.25;
      claw.rotation.y = t * 0.4;
      claw.position.set(0.12, 0.32, s * 0.16 + t * 0.04);
      g.add(claw);
    }
  }

  // 6. Unified Royal Maroon Velvet & Gold Okir Saddle
  addRoyalCarouselSaddle(g, pal, {
    x: -0.08,
    y: 1.52,
    radius: 0.39,
    length: 0.72,
    clothScaleZ: 0.85,
    stirrupDrop: 0.54,
    gemMat: pal.jewelPearl,
  });

  return g;
}

export function resetCarouselMenagerieCaches(): void {
  cachedPalette = null;
}

