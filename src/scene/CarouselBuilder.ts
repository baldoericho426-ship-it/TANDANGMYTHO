import * as THREE from 'three';
import {
  buildCarouselBabyBakunawa,
  buildCarouselIbongAdarna,
  buildCarouselKambalTandang,
  buildCarouselRoyalKalesa,
  buildCarouselSarimanok,
  buildCarouselTikbalang,
  CarouselMountRecord,
} from './CarouselMenagerieBuilder';
import { markDynamicSubtree, markLocalBatchRoot } from './SceneOptimizer';
import { instantiateCarouselMountFromModel } from './SarimanokModelLoader';
import { mkTex } from './texturesAndShaders';

export interface CarouselPavilionRuntime {
  group: THREE.Group;
  /** Main outer rotating turntable holding the 8 mythical mounts */
  tt: THREE.Group;
  /** Registered mythical creature & carriage mounts (indices 0..7 preserved for passengers, queue & POV) */
  riders: CarouselMountRecord[];
  /** Syncs clockwork gears, counter-rotating astrolabe & celestial rings, overhead cam rockers, organ & chasing bulbs */
  update: (
    t: number,
    cAngle: number,
    cCamPhase: number,
    spinNorm: number,
    isStopped: boolean
  ) => void;
}

export interface CarouselBuildOptions {
  maxAniso: number;
  ashlarMap: THREE.Texture;
  ashlarBump: THREE.Texture;
  narraMap: THREE.Texture;
  narraBump: THREE.Texture;
  addGlow?: (parent: THREE.Object3D, x: number, y: number, z: number, size: number) => void;
  addDetail?: <T extends THREE.Object3D>(parent: THREE.Object3D, obj: T) => T;
  pavilionModel?: THREE.Object3D | null;
  tandangModel?: THREE.Object3D | null;
  sarimanokModel?: THREE.Object3D | null;
  kalesaModel?: THREE.Object3D | null;
  tikbalangModel?: THREE.Object3D | null;
  bakunawaModel?: THREE.Object3D | null;
  adarnaModel?: THREE.Object3D | null;
}

/* ============================================================================
 *  PROCEDURAL HIGH-RES HERITAGE & CLOCKWORK TEXTURES (100% ZERO-404)
 * ============================================================================ */

function createParquetTurntableTexture(maxAniso: number): THREE.CanvasTexture {
  const tex = mkTex(1024, 1024, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = '#531922';
    ctx.fillRect(0, 0, w, h);

    // 24 radial sunburst narra & mahogany hardwood parquet wedges
    const wedges = 24;
    for (let i = 0; i < wedges; i++) {
      const a0 = (i / wedges) * Math.PI * 2;
      const a1 = ((i + 1) / wedges) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, w * 0.49, a0, a1);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? '#742834' : '#5B1E28';
      ctx.fill();

      // Subtle parquet plank seams
      ctx.strokeStyle = 'rgba(218, 178, 92, 0.28)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Concentric brass inlay rings marking the mount track (R=4.6 / 6.35 -> ~72% radius)
    const drawRing = (rFrac: number, color: string, lw: number, dashed = false) => {
      ctx.save();
      ctx.beginPath();
      if (dashed) ctx.setLineDash([14, 10]);
      ctx.arc(cx, cy, w * rFrac, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.stroke();
      ctx.restore();
    };

    drawRing(0.478, '#E4BE62', 12);
    drawRing(0.456, '#3A1017', 6);
    drawRing(0.365, '#D4AF37', 8);
    drawRing(0.352, '#F7DC91', 2, true);
    drawRing(0.245, '#D4AF37', 10);

    // 8 Compass Starburst Medallions directly beneath each mythical mount slot!
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const mx = cx + Math.cos(a) * w * 0.362;
      const my = cy + Math.sin(a) * w * 0.362;
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.arc(0, 0, 42, 0, Math.PI * 2);
      ctx.fillStyle = '#381018';
      ctx.fill();
      ctx.strokeStyle = '#E5BE5C';
      ctx.lineWidth = 5;
      ctx.stroke();

      // 8-point Sampaguita / Parol brass star inlay
      ctx.fillStyle = '#F2CE74';
      ctx.beginPath();
      for (let p = 0; p < 16; p++) {
        const pa = (p / 16) * Math.PI * 2;
        const pr = p % 2 === 0 ? 31 : 13;
        if (p === 0) ctx.moveTo(Math.cos(pa) * pr, Math.sin(pa) * pr);
        else ctx.lineTo(Math.cos(pa) * pr, Math.sin(pa) * pr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

function createAstrolabeRingTexture(maxAniso: number): THREE.CanvasTexture {
  const tex = mkTex(1024, 1024, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = '#241418';
    ctx.fillRect(0, 0, w, h);

    // Burnished bronze compass disc with engraved astronomical degree ticks & Filipino sun-rays
    const grad = ctx.createRadialGradient(cx, cy, w * 0.24, cx, cy, w * 0.49);
    grad.addColorStop(0, '#3C2318');
    grad.addColorStop(0.55, '#593420');
    grad.addColorStop(1, '#2B1712');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.49, 0, Math.PI * 2);
    ctx.fill();

    // Engraved degree ticks
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const major = i % 9 === 0;
      const rIn = major ? w * 0.34 : w * 0.42;
      const rOut = w * 0.48;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
      ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
      ctx.strokeStyle = major ? '#F5D37B' : 'rgba(229, 190, 92, 0.55)';
      ctx.lineWidth = major ? 5 : 2;
      ctx.stroke();
    }

    // Concentric engraved brass bands
    for (const [r, lw, col] of [
      [0.482, 8, '#E6C060'],
      [0.415, 3, '#C79B3B'],
      [0.34, 6, '#F2CF73'],
    ] as [number, number, string][]) {
      ctx.beginPath();
      ctx.arc(cx, cy, w * r, 0, Math.PI * 2);
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.stroke();
    }

    // 8 Sunburst & Moon-Phase medallions along the counter-rotating astrolabe track
    const labels = ['ARAW', 'BUWAN', 'TALA', 'HANGIN', 'ULAP', 'DAGAT', 'GUBAT', 'LIWANAG'];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * w * 0.38, cy + Math.sin(a) * w * 0.38);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = '#F7DF9C';
      ctx.font = 'bold 26px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labels[i], 0, 0);
      ctx.restore();
    }
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

function createCapizWindowTexture(maxAniso: number): THREE.CanvasTexture {
  const tex = mkTex(512, 256, (ctx, w, h) => {
    // Translucent mother-of-pearl Capiz-shell lattice panes with warm amber & gold floral medallions
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#FFF5D6');
    bg.addColorStop(0.5, '#F9E1A3');
    bg.addColorStop(1, '#EBC475');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const cols = 12;
    const rows = 5;
    const cw = w / cols;
    const ch = h / rows;

    // Subtle iridescent shell-grain variation in every capiz pane
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const shade = ((r * 7 + c * 13) % 5) * 0.03;
        ctx.fillStyle =
          (r + c) % 4 === 0
            ? `rgba(255, 248, 224, ${0.42 + shade})`
            : `rgba(244, 198, 114, ${0.24 + shade})`;
        ctx.fillRect(c * cw + 3, r * ch + 3, cw - 6, ch - 6);
      }
    }

    // Center diamond stained-capiz rosette motif
    for (let k = 0; k < 2; k++) {
      const mx = (k + 0.5) * (w / 2);
      const my = h / 2;
      ctx.save();
      ctx.translate(mx, my);
      ctx.fillStyle = 'rgba(138, 24, 46, 0.35)';
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.34);
      ctx.lineTo(w * 0.14, 0);
      ctx.lineTo(0, h * 0.34);
      ctx.lineTo(-w * 0.14, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#7A1628';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Golden 8-ray Filipino sun in the heart of each capiz panel
      ctx.fillStyle = '#F7C948';
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Dark narra timber mullions
    ctx.strokeStyle = '#4A1F16';
    ctx.lineWidth = 5;
    for (let c = 0; c <= cols; c++) {
      ctx.beginPath();
      ctx.moveTo(c * cw, 0);
      ctx.lineTo(c * cw, h);
      ctx.stroke();
    }
    for (let r = 0; r <= rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * ch);
      ctx.lineTo(w, r * ch);
      ctx.stroke();
    }
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

function createRoundingBoardTexture(maxAniso: number): THREE.CanvasTexture {
  const tex = mkTex(1024, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#5A1021');
    grad.addColorStop(0.5, '#7A152B');
    grad.addColorStop(1, '#3D0916');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Top & bottom antique-gold cornice bands
    ctx.fillStyle = '#DFB654';
    ctx.fillRect(0, 0, w, 18);
    ctx.fillRect(0, h - 18, w, 18);

    // Repeating ornate Okir / Sampaguita cartouche panels (4 per texture repeat x 2 repeats = 8 bays)
    const panels = 4;
    const pw = w / panels;
    const titles = [
      'KARWAHE NG KAMBAL NA TANDANG',
      'ORAS NG ALAMAT · SAN PEDRO',
      'PAROL AT GINTONG TANDANG',
      'TANDANG MYTHOS HERITAGE',
    ];
    for (let i = 0; i < panels; i++) {
      const x0 = i * pw;
      const cx = x0 + pw / 2;

      // Painted gilded oval cartouche frame
      ctx.strokeStyle = '#EBC668';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.roundRect(x0 + 14, 30, pw - 28, h - 60, 26);
      ctx.stroke();

      // Inner dark velvet oval backing
      ctx.fillStyle = 'rgba(26, 5, 11, 0.72)';
      ctx.beginPath();
      ctx.roundRect(x0 + 22, 38, pw - 44, h - 76, 20);
      ctx.fill();

      // Decorative brass star rivets left & right
      for (const sx of [x0 + 46, x0 + pw - 46]) {
        ctx.fillStyle = '#F7DA88';
        ctx.beginPath();
        ctx.arc(sx, h / 2, 10, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp heritage typography
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FAF0D6';
      ctx.font = 'bold 17px Georgia, serif';
      ctx.fillText(titles[i], cx, h / 2 - 12);
      ctx.fillStyle = '#E8BE5A';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillText('✦  CAPIZ PAROL & CLOCKWORK PAVILION  ✦', cx, h / 2 + 20);
    }
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

function createHeritageRoofTileTexture(maxAniso: number): THREE.CanvasTexture {
  const tex = mkTex(512, 512, (ctx, w, h) => {
    // Rich glazed royal maroon Spanish-Filipino scalloped clay roof tiles with cream & gold ribs
    ctx.fillStyle = '#6A1426';
    ctx.fillRect(0, 0, w, h);

    const cols = 16;
    const rows = 14;
    const cw = w / cols;
    const rh = h / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw;
        const y = r * rh;
        const alt = c % 4 === 0;
        const g = ctx.createLinearGradient(x, y, x, y + rh);
        if (alt) {
          g.addColorStop(0, '#F1DFBA');
          g.addColorStop(1, '#CBB07C');
        } else {
          g.addColorStop(0, '#8A1A32');
          g.addColorStop(1, '#530D1C');
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x + cw / 2, y + rh * 0.72, cw * 0.52, 0, Math.PI);
        ctx.lineTo(x, y);
        ctx.lineTo(x + cw, y);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = 'rgba(26, 6, 12, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

/* ============================================================================
 *  PROCEDURAL BRASS SPUR GEAR & PAROL STAR GEOMETRY HELPERS
 * ============================================================================ */

function buildBrassSpurGear(
  outerR: number,
  innerR: number,
  teeth: number,
  thickness: number,
  brassMat: THREE.Material,
  darkMat: THREE.Material
): THREE.Group {
  const grp = new THREE.Group();

  // Extruded toothed outer rim
  const shape = new THREE.Shape();
  const rootR = outerR - 0.14;
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.28) / teeth) * Math.PI * 2;
    const a2 = ((i + 0.52) / teeth) * Math.PI * 2;
    const a3 = ((i + 0.8) / teeth) * Math.PI * 2;
    if (i === 0) shape.moveTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    else shape.lineTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    shape.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
    shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    shape.lineTo(Math.cos(a3) * rootR, Math.sin(a3) * rootR);
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, Math.max(0.2, innerR), 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const gearGeo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  gearGeo.rotateX(Math.PI / 2);
  gearGeo.translate(0, thickness * 0.5, 0);

  const gearMesh = new THREE.Mesh(gearGeo, brassMat);
  grp.add(gearMesh);

  // 6 Structural radial spokes + center boss
  for (let s = 0; s < 6; s++) {
    const a = (s / 6) * Math.PI * 2;
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(innerR * 1.92, thickness * 0.65, 0.12),
      darkMat
    );
    spoke.rotation.y = a;
    grp.add(spoke);
  }
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.32, thickness * 1.45, 12),
    brassMat
  );
  grp.add(hub);

  return grp;
}

function buildParolStarGeometry(outerR: number, innerR: number, depth: number, points = 8): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const a = (i / total) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.35,
    bevelSize: depth * 0.25,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

/* ============================================================================
 *  MAIN BESPOKE PAVILION BUILDER — "KARWAHE NG KAMBAL NA TANDANG"
 *  Capiz Parol Pagoda Canopy, Glass Clockwork Drive Core, Dual Counter-Rotating
 *  Celestial Rings, Overhead Cam Rockers & Filipino Kulintang Pipe Band Organ
 * ============================================================================ */

export function buildGrandCarouselPavilion(opts: CarouselBuildOptions): CarouselPavilionRuntime {
  const cg = new THREE.Group();
  cg.name = 'KarwaheNgKambalNaTandangPavilion';
  cg.position.set(41, 0, 18);

  // Shared PBR material palette (distinct roughness/metalness contrast across stone, timber, brass, glass & capiz)
  const stoneMat = new THREE.MeshStandardMaterial({
    map: opts.ashlarMap,
    bumpMap: opts.ashlarBump,
    bumpScale: 0.055,
    color: 0xf1e3c7,
    roughness: 0.72,
    metalness: 0.03,
  });
  const royalMaroonMat = new THREE.MeshStandardMaterial({
    color: 0x6f1125,
    roughness: 0.44,
    metalness: 0.14,
  });
  const narraDarkMat = new THREE.MeshStandardMaterial({
    map: opts.narraMap,
    bumpMap: opts.narraBump,
    bumpScale: 0.045,
    color: 0x5c2618,
    roughness: 0.52,
    metalness: 0.08,
  });
  const polishedBrassMat = new THREE.MeshStandardMaterial({
    color: 0xe6bf5d,
    roughness: 0.22,
    metalness: 0.88,
  });
  const antiqueBronzeMat = new THREE.MeshStandardMaterial({
    color: 0x8b6228,
    roughness: 0.38,
    metalness: 0.78,
  });
  const creamCarveMat = new THREE.MeshStandardMaterial({
    color: 0xf6ead0,
    roughness: 0.56,
    metalness: 0.08,
  });
  const clockGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xfff8e6,
    roughness: 0.08,
    metalness: 0.05,
    transparent: true,
    opacity: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    depthWrite: false,
  });
  const capizTex = createCapizWindowTexture(opts.maxAniso);
  const capizGlowMat = new THREE.MeshStandardMaterial({
    map: capizTex,
    emissiveMap: capizTex,
    emissive: 0xffd27a,
    emissiveIntensity: 0.78,
    roughness: 0.32,
    metalness: 0.05,
  });
  const capizLanternMat = new THREE.MeshStandardMaterial({
    color: 0xfff0c2,
    emissive: 0xffbe4f,
    emissiveIntensity: 1.35,
    roughness: 0.25,
    metalness: 0.1,
  });
  const roundingTex = createRoundingBoardTexture(opts.maxAniso);
  const roundingMat = new THREE.MeshStandardMaterial({
    map: roundingTex,
    emissiveMap: roundingTex,
    emissive: 0xffd480,
    emissiveIntensity: 0.24,
    roughness: 0.38,
    metalness: 0.18,
    side: THREE.DoubleSide,
  });
  const roofTileTex = createHeritageRoofTileTexture(opts.maxAniso);
  const roofTileMat = new THREE.MeshStandardMaterial({
    map: roofTileTex,
    roughness: 0.42,
    metalness: 0.14,
  });
  const warmLedStripMat = new THREE.MeshBasicMaterial({ color: 0xffdf94 });
  const detailGrp = new THREE.Group();

  let lowerGear: THREE.Object3D;
  let midGear: THREE.Object3D;
  let upperCrownGear: THREE.Object3D;
  const sidePinions: THREE.Object3D[] = [];
  let astrolabeRingGrp: THREE.Object3D;
  let celestialRingGrp: THREE.Object3D;
  let roofCrownGrp: THREE.Object3D;
  let rimBulbs: THREE.InstancedMesh;
  const bulbCol = new THREE.Color();
  const organMallets: THREE.Group[] = [];

  if (opts.pavilionModel) {
    /* -----------------------------------------------------------------------
     * BLENDER 5.3 HERITAGE CAROUSEL PAVILION (carousel_pavilion.glb)
     * ----------------------------------------------------------------------- */
    const pavClone = opts.pavilionModel.clone(true);
    pavClone.position.set(0, 0, 0);
    pavClone.rotation.set(0, 0, 0);
    pavClone.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const isGlow =
          obj.name.includes('CapizGlow') ||
          obj.name.includes('ParolCore') ||
          obj.name.includes('LedStrip');
        obj.castShadow = !isGlow;
        obj.receiveShadow = !isGlow;
      }
    });
    cg.add(pavClone);

    lowerGear = pavClone.getObjectByName('Carousel_Gear_Lower') ?? new THREE.Group();
    midGear = pavClone.getObjectByName('Carousel_Gear_Mid') ?? new THREE.Group();
    upperCrownGear = pavClone.getObjectByName('Carousel_Gear_Upper') ?? new THREE.Group();
    astrolabeRingGrp = pavClone.getObjectByName('Carousel_AstrolabeFloor') ?? new THREE.Group();
    celestialRingGrp = pavClone.getObjectByName('Carousel_CelestialRing') ?? new THREE.Group();
    roofCrownGrp = pavClone.getObjectByName('Carousel_ParolCrown') ?? new THREE.Group();

    for (const animNode of [
      lowerGear,
      midGear,
      upperCrownGear,
      astrolabeRingGrp,
      celestialRingGrp,
      roofCrownGrp,
    ]) {
      animNode.matrixAutoUpdate = true;
      markDynamicSubtree(animNode);
    }

    // 48 Chasing Cabochon Warm Tungsten Rim Bulbs hugging the Blender 3D rounding-board moldings
    const bulbGeo = new THREE.SphereGeometry(0.095, 7, 6);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    rimBulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, 48);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * 7.46, 6.56, Math.sin(a) * 7.46);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      rimBulbs.setMatrixAt(i, dummy.matrix);

      dummy.position.set(Math.cos(a) * 6.97, 5.56, Math.sin(a) * 6.97);
      dummy.updateMatrix();
      rimBulbs.setMatrixAt(i + 24, dummy.matrix);
    }
    rimBulbs.instanceMatrix.needsUpdate = true;
    rimBulbs.frustumCulled = false;
    markDynamicSubtree(rimBulbs);
    cg.add(rimBulbs);

    // 2 Animated Kulintang Band Organ Striker Mallets poised directly above the Blender brass gongs
    const boardAngle = -2.55;
    const organMalletAnchor = new THREE.Group();
    organMalletAnchor.position.set(
      Math.cos(boardAngle) * 2.14,
      2.12,
      Math.sin(boardAngle) * 2.14
    );
    organMalletAnchor.rotation.y = Math.atan2(Math.cos(boardAngle), Math.sin(boardAngle));
    for (const mx of [-0.34, 0.34]) {
      const malletPivot = new THREE.Group();
      malletPivot.position.set(mx, 0, 0);
      const handle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.015, 0.015, 0.28, 6),
        creamCarveMat
      );
      handle.rotation.x = Math.PI / 2;
      handle.position.z = 0.12;
      malletPivot.add(handle);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 5), royalMaroonMat);
      tip.position.z = 0.25;
      malletPivot.add(tip);
      markDynamicSubtree(malletPivot);
      organMalletAnchor.add(malletPivot);
      organMallets.push(malletPivot);
    }
    cg.add(organMalletAnchor);
  } else {
  /* -------------------------------------------------------------------------
   * 1. STEPPED PIEDRA CHINA OCTAGONAL-CHAMFERED PLINTH & BOARDING ACCESS RAMP
   * ------------------------------------------------------------------------- */
  const plinth1 = new THREE.Mesh(new THREE.CylinderGeometry(7.32, 7.56, 0.36, 32), stoneMat);
  plinth1.position.y = 0.18;
  plinth1.receiveShadow = true;
  cg.add(plinth1);

  // Recessed warm brass step-wash LED strip under Step 2 lip
  const stepGlow = new THREE.Mesh(new THREE.TorusGeometry(7.04, 0.032, 6, 48), warmLedStripMat);
  stepGlow.rotation.x = Math.PI / 2;
  stepGlow.position.y = 0.37;
  cg.add(stepGlow);

  const plinth2 = new THREE.Mesh(new THREE.CylinderGeometry(6.82, 7.06, 0.38, 32), royalMaroonMat);
  plinth2.position.y = 0.55;
  plinth2.receiveShadow = true;
  cg.add(plinth2);

  // Brass stair nosing rim crowning the upper deck lip
  const deckLip = new THREE.Mesh(new THREE.TorusGeometry(6.84, 0.06, 8, 48), polishedBrassMat);
  deckLip.rotation.x = Math.PI / 2;
  deckLip.position.y = 0.74;
  cg.add(deckLip);

  // Flush gently-sloped wooden boarding ramp aligned directly with Walk Mode Queue Entry (-2.55 rad)
  const boardAngle = -2.55;
  const rampGrp = new THREE.Group();
  rampGrp.rotation.y = -boardAngle;
  const rampSlab = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.16, 2.35), narraDarkMat);
  rampSlab.position.set(7.1, 0.34, 0);
  rampSlab.rotation.z = -0.34;
  rampGrp.add(rampSlab);
  for (const rz of [-1.18, 1.18]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.24, 0.1), polishedBrassMat);
    cheek.position.set(7.1, 0.42, rz);
    cheek.rotation.z = -0.34;
    rampGrp.add(cheek);
  }
  cg.add(rampGrp);

  /* -------------------------------------------------------------------------
   * 2. PERIMETER CARVED NARRA & BRASS PAVILION COLUMNS + SCALLOPED VALANCE
   * ------------------------------------------------------------------------- */
  // 8 Grand perimeter pavilion columns supporting the flared Capiz-Pagoda roof
  // (rotated by +PI/8 so the wide boarding opening at -2.55 rad sits squarely between two columns!)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const cx = Math.cos(a) * 6.7;
    const cz = Math.sin(a) * 6.7;

    const colGrp = new THREE.Group();
    colGrp.position.set(cx, 0.74, cz);
    colGrp.rotation.y = -a;

    // Stone pedestal base + turned narra timber shaft + brass capital rings
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.29, 0.56, 8), stoneMat);
    base.position.y = 0.28;
    colGrp.add(base);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.175, 4.45, 10), narraDarkMat);
    shaft.position.y = 2.74;
    shaft.castShadow = true;
    colGrp.add(shaft);

    for (const ry of [0.62, 2.5, 4.78]) {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 6, 12), polishedBrassMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = ry;
      colGrp.add(collar);
    }

    // Carved Filipino Bahay-na-Bato scrolled eave bracket bracing the roof fascia
    const bracket = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.055, 6, 10, Math.PI * 0.55),
      polishedBrassMat
    );
    bracket.position.set(-0.36, 4.82, 0);
    bracket.rotation.z = -Math.PI * 0.5;
    colGrp.add(bracket);

    // Warm heritage brass coach sconce lamp mounted inward/outward on each pavilion post
    const sconceArm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.045), antiqueBronzeMat);
    sconceArm.position.set(0.24, 3.38, 0);
    colGrp.add(sconceArm);
    const sconceGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), capizLanternMat);
    sconceGlobe.position.set(0.38, 3.52, 0);
    colGrp.add(sconceGlobe);

    cg.add(colGrp);
  }

  // Perimeter ornate brass safety railing segments (leaving wide open boarding entrance & exit bays)
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const diffBoard = Math.abs(Math.atan2(Math.sin(a - boardAngle), Math.cos(a - boardAngle)));
    const diffExit = Math.abs(Math.atan2(Math.sin(a - -2.85), Math.cos(a - -2.85)));
    if (diffBoard < 0.36 || diffExit < 0.16) continue;
    const px = Math.cos(a) * 6.72;
    const pz = Math.sin(a) * 6.72;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.92, 6), antiqueBronzeMat);
    post.position.set(px, 1.2, pz);
    detailGrp.add(post);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 6), polishedBrassMat);
    finial.position.set(px, 1.7, pz);
    detailGrp.add(finial);
  }
  // Curved brass handrail spanning the closed perimeter arc, leaving a wide open bay at the boarding ramp
  const railArcStart = boardAngle + 0.38;
  const railArcLen = Math.PI * 2 - 0.76;
  const topRail = new THREE.Mesh(
    new THREE.TorusGeometry(6.72, 0.045, 6, 42, railArcLen),
    polishedBrassMat
  );
  topRail.rotation.x = Math.PI / 2;
  topRail.rotation.z = railArcStart;
  topRail.position.y = 1.62;
  detailGrp.add(topRail);

  /* -------------------------------------------------------------------------
   * 3. TWO-TIERED FILIPINO CAPIZ-PAROL PAGODA DOME & SPINNING STARBURST CROWN
   * ------------------------------------------------------------------------- */
  // Painted Mythical Rounding-Board Frieze ("Banda ng Alamat")
  const fascia = new THREE.Mesh(new THREE.CylinderGeometry(6.88, 6.84, 1.06, 32, 1, true), roundingMat);
  fascia.position.y = 6.24;
  cg.add(fascia);

  // Cream coffered under-ceiling soffit ring so looking UP while riding looks architectural!
  const soffit = new THREE.Mesh(new THREE.RingGeometry(1.72, 6.84, 32), creamCarveMat);
  soffit.rotation.x = Math.PI / 2;
  soffit.position.y = 5.74;
  cg.add(soffit);

  // Molded antique-gold lower & upper cornice rings
  for (const [ry, rr] of [
    [5.72, 6.9],
    [6.76, 6.94],
  ] as [number, number][]) {
    const molding = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.11, 8, 48), polishedBrassMat);
    molding.rotation.x = Math.PI / 2;
    molding.position.y = ry;
    cg.add(molding);
  }

  // Concave Flared Spanish-Filipino Pagoda Lower Roof Tier (LatheGeometry — zero generic cone!)
  const lowerRoofPts = [
    new THREE.Vector2(7.42, 0.0),
    new THREE.Vector2(6.95, 0.32),
    new THREE.Vector2(6.05, 0.92),
    new THREE.Vector2(4.95, 1.62),
    new THREE.Vector2(3.88, 2.22),
    new THREE.Vector2(3.62, 2.32),
  ];
  const lowerRoofGeo = new THREE.LatheGeometry(lowerRoofPts, 32);
  const lowerRoof = new THREE.Mesh(lowerRoofGeo, roofTileMat);
  lowerRoof.position.y = 6.72;
  lowerRoof.castShadow = true;
  cg.add(lowerRoof);

  // 8 Sculpted Curved Brass Hip-Ribs sweeping up the pagoda eave with upturned Filipino salakot tips
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const ribCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 7.55, 6.88, Math.sin(a) * 7.55),
      new THREE.Vector3(Math.cos(a) * 6.85, 7.05, Math.sin(a) * 6.85),
      new THREE.Vector3(Math.cos(a) * 5.4, 8.05, Math.sin(a) * 5.4),
      new THREE.Vector3(Math.cos(a) * 3.7, 9.04, Math.sin(a) * 3.7),
    ]);
    const ribMesh = new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 12, 0.09, 6, false), polishedBrassMat);
    detailGrp.add(ribMesh);

    // Upturned gilded eave scroll finial
    const scrollTip = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), polishedBrassMat);
    scrollTip.position.set(Math.cos(a) * 7.58, 6.94, Math.sin(a) * 7.58);
    detailGrp.add(scrollTip);
  }

  // Illuminated Backlit Capiz-Shell Clerestory Lantern Drum (between lower eave & upper cupola!)
  const clerestory = new THREE.Mesh(
    new THREE.CylinderGeometry(3.64, 3.68, 1.28, 16, 1, true),
    capizGlowMat
  );
  clerestory.position.y = 9.66;
  cg.add(clerestory);

  for (const cy of [9.04, 10.3]) {
    const drumRing = new THREE.Mesh(new THREE.TorusGeometry(3.72, 0.1, 8, 32), polishedBrassMat);
    drumRing.rotation.x = Math.PI / 2;
    drumRing.position.y = cy;
    cg.add(drumRing);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const mullion = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.32, 6), narraDarkMat);
    mullion.position.set(Math.cos(a) * 3.68, 9.66, Math.sin(a) * 3.68);
    detailGrp.add(mullion);
  }

  // Upper Flared Bahay-na-Bato Bell Cupola Roof (LatheGeometry)
  const upperCupolaPts = [
    new THREE.Vector2(4.02, 0.0),
    new THREE.Vector2(3.45, 0.36),
    new THREE.Vector2(2.35, 0.96),
    new THREE.Vector2(1.22, 1.56),
    new THREE.Vector2(0.42, 1.98),
    new THREE.Vector2(0.0, 2.15),
  ];
  const upperCupola = new THREE.Mesh(new THREE.LatheGeometry(upperCupolaPts, 24), roofTileMat);
  upperCupola.position.y = 10.28;
  upperCupola.castShadow = true;
  cg.add(upperCupola);

  // Slowly Rotating Parol Starburst & Twin Rooster Weathervane Finial at the Peak (y ~ 12.6m)
  roofCrownGrp = new THREE.Group();
  roofCrownGrp.position.y = 12.42;
  const finialPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.38, 0.48, 12), polishedBrassMat);
  roofCrownGrp.add(finialPedestal);

  // Intersecting twin 8-pointed glowing Capiz Parol Stars crowning the pavilion
  const parolStarGeo = buildParolStarGeometry(1.12, 0.44, 0.14, 8);
  const parolA = new THREE.Mesh(parolStarGeo, capizLanternMat);
  parolA.position.y = 1.05;
  roofCrownGrp.add(parolA);
  const parolB = new THREE.Mesh(parolStarGeo, polishedBrassMat);
  parolB.position.y = 1.05;
  parolB.rotation.y = Math.PI / 2;
  parolB.scale.set(0.92, 0.92, 0.85);
  roofCrownGrp.add(parolB);

  const parolHalo = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.055, 8, 28), polishedBrassMat);
  parolHalo.position.y = 1.05;
  roofCrownGrp.add(parolHalo);
  const parolHalo2 = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.055, 8, 28), polishedBrassMat);
  parolHalo2.position.y = 1.05;
  parolHalo2.rotation.y = Math.PI / 2;
  roofCrownGrp.add(parolHalo2);

  markLocalBatchRoot(roofCrownGrp);
  cg.add(roofCrownGrp);

  /* -------------------------------------------------------------------------
   * 4. HANGING CAPIZ PAROL EAVE LANTERNS & CHASING WARM RIM BULBS (INSTANCED)
   * ------------------------------------------------------------------------- */
  const miniParolGeo = buildParolStarGeometry(0.24, 0.1, 0.06, 5);
  const hangingParols = new THREE.InstancedMesh(miniParolGeo, capizLanternMat, 16);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const lx = Math.cos(a) * 6.96;
    const lz = Math.sin(a) * 6.96;
    // Short brass suspension rod
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.46, 5), polishedBrassMat);
    rod.position.set(lx, 5.54, lz);
    detailGrp.add(rod);

    dummy.position.set(lx, 5.26, lz);
    dummy.rotation.set(0, -a + Math.PI / 2, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    hangingParols.setMatrixAt(i, dummy.matrix);
  }
  hangingParols.instanceMatrix.needsUpdate = true;
  hangingParols.computeBoundingSphere();
  cg.add(hangingParols);

  // 48 Chasing Cabochon Warm Tungsten Rim Bulbs (24 upper fascia + 24 lower valance) via InstancedMesh
  const bulbGeo = new THREE.SphereGeometry(0.095, 7, 6);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  rimBulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, 48);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 6.96, 6.66, Math.sin(a) * 6.96);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    rimBulbs.setMatrixAt(i, dummy.matrix);

    dummy.position.set(Math.cos(a) * 6.92, 5.82, Math.sin(a) * 6.92);
    dummy.updateMatrix();
    rimBulbs.setMatrixAt(i + 24, dummy.matrix);
  }
  rimBulbs.instanceMatrix.needsUpdate = true;
  rimBulbs.frustumCulled = false;
  markDynamicSubtree(rimBulbs);
  cg.add(rimBulbs);

  /* -------------------------------------------------------------------------
   * 5. EXPOSED GLASS-CASED BRASS CLOCKWORK CORE ("ORAS NG TANDANG")
   * ------------------------------------------------------------------------- */
  const coreGrp = new THREE.Group();
  coreGrp.position.y = 0.74;

  // Lower carved narra & brass octagonal plinth collar
  const coreBase = new THREE.Mesh(new THREE.CylinderGeometry(1.76, 1.92, 0.85, 8), narraDarkMat);
  coreBase.position.y = 0.425;
  coreGrp.add(coreBase);
  const coreBaseTrim = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.08, 8, 24), polishedBrassMat);
  coreBaseTrim.rotation.x = Math.PI / 2;
  coreBaseTrim.position.y = 0.86;
  coreGrp.add(coreBaseTrim);

  // Upper mechanical gear housing capital collar
  const coreCap = new THREE.Mesh(new THREE.CylinderGeometry(1.88, 1.72, 0.72, 8), royalMaroonMat);
  coreCap.position.y = 4.66;
  coreGrp.add(coreCap);
  const coreCapTrim = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.08, 8, 24), polishedBrassMat);
  coreCapTrim.rotation.x = Math.PI / 2;
  coreCapTrim.position.y = 4.3;
  coreGrp.add(coreCapTrim);

  // Central machined steel & brass drive spindle inside the glass drum
  const centralAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.9, 12), antiqueBronzeMat);
  centralAxle.position.y = 2.5;
  coreGrp.add(centralAxle);

  // 8 Fluted brass corner mullions framing 4 transparent clockwork inspection windows + 4 glowing Capiz panels
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const mullion = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 3.56, 8), polishedBrassMat);
    mullion.position.set(Math.cos(a) * 1.66, 2.6, Math.sin(a) * 1.66);
    coreGrp.add(mullion);

    // Every alternating panel is a backlit Capiz-shell heritage panel; the other 4 are clear glass showcasing the gears!
    const pa = a + Math.PI / 8;
    const panelW = 1.24;
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(panelW, 3.28),
      i % 2 === 0 ? clockGlassMat : capizGlowMat
    );
    panel.position.set(Math.cos(pa) * 1.56, 2.58, Math.sin(pa) * 1.56);
    panel.rotation.y = -pa + Math.PI / 2;
    if (i % 2 === 0) panel.renderOrder = 2;
    coreGrp.add(panel);
  }

  // Real Exposed Counter-Rotating Brass Spur Gears & Flywheel visible inside the glass core!
  lowerGear = buildBrassSpurGear(1.24, 0.88, 20, 0.16, polishedBrassMat, antiqueBronzeMat);
  lowerGear.position.y = 1.62;
  markLocalBatchRoot(lowerGear);
  coreGrp.add(lowerGear);

  midGear = buildBrassSpurGear(1.06, 0.72, 16, 0.16, antiqueBronzeMat, polishedBrassMat);
  midGear.position.y = 2.62;
  markLocalBatchRoot(midGear);
  coreGrp.add(midGear);

  upperCrownGear = buildBrassSpurGear(1.32, 0.96, 22, 0.18, polishedBrassMat, antiqueBronzeMat);
  upperCrownGear.position.y = 3.64;
  markLocalBatchRoot(upperCrownGear);
  coreGrp.add(upperCrownGear);

  // Two vertical bevel pinion gears flanking the main shaft inside the glass showcase
  for (let s = 0; s < 2; s++) {
    const sign = s === 0 ? 1 : -1;
    const pin = buildBrassSpurGear(0.56, 0.34, 12, 0.12, polishedBrassMat, antiqueBronzeMat);
    pin.rotation.z = Math.PI / 2;
    pin.position.set(sign * 0.96, 2.62, 0);
    markLocalBatchRoot(pin);
    coreGrp.add(pin);
    sidePinions.push(pin);
  }

  cg.add(coreGrp);

  /* -------------------------------------------------------------------------
   * 6. UNIQUE SIGNATURE DUAL-RACE COUNTER-ROTATING CELESTIAL RINGS
   *    A) Inner Baybayin Brass Astrolabe Floor Ring (R=1.95..2.98m) with 4 Pedestal Lamps
   *    B) Overhead Sunburst & Crescent Moon Mobile Ring (y=5.32m) drifting above riders
   * ------------------------------------------------------------------------- */
  astrolabeRingGrp = new THREE.Group();
  astrolabeRingGrp.position.y = 0.83;

  const astrolabeTex = createAstrolabeRingTexture(opts.maxAniso);
  const astrolabeDiscMat = new THREE.MeshStandardMaterial({
    map: astrolabeTex,
    roughness: 0.34,
    metalness: 0.74,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const astrolabeFloor = new THREE.Mesh(new THREE.RingGeometry(1.88, 3.02, 48), astrolabeDiscMat);
  astrolabeFloor.rotation.x = -Math.PI / 2;
  astrolabeFloor.position.y = 0.025;
  astrolabeRingGrp.add(astrolabeFloor);

  const astrolabeOuterTrim = new THREE.Mesh(new THREE.TorusGeometry(3.02, 0.045, 6, 48), polishedBrassMat);
  astrolabeOuterTrim.rotation.x = Math.PI / 2;
  astrolabeOuterTrim.position.y = 0.03;
  astrolabeRingGrp.add(astrolabeOuterTrim);

  // 4 Sculpted Brass Sampaguita Pedestal Lamps riding the counter-rotating inner astrolabe ring
  // (R=2.55m — safely 2.05m inside the 4.6m mythical creature track!)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const lampGrp = new THREE.Group();
    lampGrp.position.set(Math.cos(a) * 2.55, 0, Math.sin(a) * 2.55);

    const lBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.3, 8), antiqueBronzeMat);
    lBase.position.y = 0.15;
    lampGrp.add(lBase);
    const lStem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 1.85, 8), polishedBrassMat);
    lStem.position.y = 1.18;
    lampGrp.add(lStem);
    const lCup = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.09, 0.16, 8), polishedBrassMat);
    lCup.position.y = 2.12;
    lampGrp.add(lCup);
    const lGlobe = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 1), capizLanternMat);
    lGlobe.position.y = 2.34;
    lampGrp.add(lGlobe);
    const lCap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.22, 8), polishedBrassMat);
    lCap.position.y = 2.58;
    lampGrp.add(lCap);

    astrolabeRingGrp.add(lampGrp);
  }
  markLocalBatchRoot(astrolabeRingGrp);
  cg.add(astrolabeRingGrp);

  // Overhead Counter-Rotating Celestial Sunburst & Crescent Moon Mobile Ring (y = 5.36m)
  celestialRingGrp = new THREE.Group();
  celestialRingGrp.position.y = 5.36;
  const celestialTrack = new THREE.Mesh(new THREE.TorusGeometry(3.25, 0.055, 6, 40), polishedBrassMat);
  celestialTrack.rotation.x = Math.PI / 2;
  celestialRingGrp.add(celestialTrack);

  const miniSunGeo = buildParolStarGeometry(0.32, 0.15, 0.05, 8);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const cx = Math.cos(a) * 3.25;
    const cz = Math.sin(a) * 3.25;
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.38, 5), polishedBrassMat);
    strut.position.set(cx, 0.2, cz);
    celestialRingGrp.add(strut);

    if (i % 2 === 0) {
      // Glowing Golden Filipino Sunburst ornament
      const sun = new THREE.Mesh(miniSunGeo, capizLanternMat);
      sun.position.set(cx, -0.22, cz);
      sun.rotation.y = -a;
      celestialRingGrp.add(sun);
    } else {
      // Sculpted Brass Crescent Moon ornament
      const moon = new THREE.Mesh(
        new THREE.TorusGeometry(0.22, 0.055, 6, 14, Math.PI * 1.25),
        polishedBrassMat
      );
      moon.position.set(cx, -0.22, cz);
      moon.rotation.y = -a + Math.PI / 2;
      moon.rotation.z = 0.5;
      celestialRingGrp.add(moon);
    }
  }
  markLocalBatchRoot(celestialRingGrp);
  cg.add(celestialRingGrp);

  /* -------------------------------------------------------------------------
   * 7. FILIPINO KULINTANG & BRASS PIPE BAND ORGAN ("ORGANO NG SAMPAGUITA")
   *    Stationed at the rear-facing bay (+0.58 rad) visible across the turntable!
   * ------------------------------------------------------------------------- */
  const organAngle = 0.58;
  const organGrp = new THREE.Group();
  organGrp.position.set(Math.cos(organAngle) * 6.38, 0.74, Math.sin(organAngle) * 6.38);
  organGrp.rotation.y = -organAngle - Math.PI / 2; // Faces directly inward toward the riders & entry arch!

  const organCabinet = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.35, 0.68), narraDarkMat);
  organCabinet.position.y = 1.175;
  organGrp.add(organCabinet);

  const organProscenium = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.22, 0.78), polishedBrassMat);
  organProscenium.position.y = 2.42;
  organGrp.add(organProscenium);

  const organPediment = new THREE.Mesh(
    new THREE.TorusGeometry(0.75, 0.08, 6, 14, Math.PI),
    polishedBrassMat
  );
  organPediment.position.set(0, 2.46, 0.34);
  organGrp.add(organPediment);

  // 9 Graduated Gilded Brass Fairground Organ Pipes
  for (let p = 0; p < 9; p++) {
    const norm = (p - 4) / 4;
    const pipeH = 1.52 - Math.abs(norm) * 0.52;
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.05, pipeH, 8),
      p % 2 === 0 ? polishedBrassMat : creamCarveMat
    );
    pipe.position.set(norm * 0.82, 1.38 + (pipeH - 1.52) * 0.12, 0.28);
    organGrp.add(pipe);
  }

  // Row of 6 Brass Kulintang Gong Kettles resting on a carved front shelf with 2 animated striker mallets!
  const kulintangShelf = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.16, 0.36), royalMaroonMat);
  kulintangShelf.position.set(0, 0.86, 0.44);
  organGrp.add(kulintangShelf);

  for (let k = 0; k < 6; k++) {
    const kx = (k - 2.5) * 0.26;
    const gong = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075 - k * 0.004, 0.095 - k * 0.004, 0.1, 8),
      polishedBrassMat
    );
    gong.position.set(kx, 0.99, 0.45);
    organGrp.add(gong);
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), polishedBrassMat);
    boss.position.set(kx, 1.05, 0.45);
    organGrp.add(boss);
  }

  for (const mx of [-0.36, 0.36]) {
    const malletPivot = new THREE.Group();
    malletPivot.position.set(mx, 1.24, 0.34);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.28, 6), creamCarveMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = 0.12;
    malletPivot.add(handle);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 5), royalMaroonMat);
    tip.position.z = 0.25;
    malletPivot.add(tip);
    markDynamicSubtree(malletPivot);
    organGrp.add(malletPivot);
    organMallets.push(malletPivot);
  }
  cg.add(organGrp);
  }

  /* -------------------------------------------------------------------------
   * 8. MAIN ROTATING PARQUET TURNTABLE, OVERHEAD CAM ROCKERS & 8 MYTHICAL MOUNTS
   * ------------------------------------------------------------------------- */
  const tt = new THREE.Group();
  tt.position.y = 0.74;

  const parquetTex = createParquetTurntableTexture(opts.maxAniso);
  const parquetMat = new THREE.MeshStandardMaterial({
    map: parquetTex,
    bumpMap: opts.narraBump,
    bumpScale: 0.035,
    roughness: 0.46,
    metalness: 0.1,
  });
  const deckCylinder = new THREE.Mesh(
    new THREE.CylinderGeometry(6.35, 6.35, 0.14, 36),
    [antiqueBronzeMat, parquetMat, antiqueBronzeMat]
  );
  deckCylinder.receiveShadow = true;
  tt.add(deckCylinder);

  const riders: CarouselMountRecord[] = [];
  const overheadRockers: { pivot: THREE.Group; ph: number }[] = [];

  const menagerieSlots: {
    creatureId: CarouselMountRecord['creatureId'];
    kind: CarouselMountRecord['kind'];
    build: () => THREE.Group;
    saddleX: number;
    saddleY: number;
    saddleZ: number;
    riderScale: number;
  }[] = [
    {
      // Slot 0 (0°): Kambal na Tandang #1 — Lead Hero & Walk Mode / Ride POV mount
      creatureId: 'tandang',
      kind: 'creature',
      build: () =>
        opts.tandangModel
          ? instantiateCarouselMountFromModel(opts.tandangModel)
          : buildCarouselKambalTandang(),
      saddleX: -0.06,
      saddleY: 1.55,
      saddleZ: 0,
      riderScale: 0.92,
    },
    {
      // Slot 1 (45°): Noble Tikbalang Steed
      creatureId: 'tikbalang',
      kind: 'creature',
      build: () =>
        opts.tikbalangModel
          ? instantiateCarouselMountFromModel(opts.tikbalangModel)
          : buildCarouselTikbalang(),
      saddleX: -0.08,
      saddleY: 1.54,
      saddleZ: 0,
      riderScale: 0.92,
    },
    {
      // Slot 2 (90°): Royal Kalesa Carriage #1 (2-seat family & senior bench)
      creatureId: 'carriage',
      kind: 'carriage',
      build: () =>
        opts.kalesaModel
          ? instantiateCarouselMountFromModel(opts.kalesaModel)
          : buildCarouselRoyalKalesa(),
      saddleX: 0,
      saddleY: 0.78,
      saddleZ: -0.14,
      riderScale: 0.9,
    },
    {
      // Slot 3 (135°): Carved Baby Bakunawa Dragon
      creatureId: 'bakunawa',
      kind: 'creature',
      build: () =>
        opts.bakunawaModel
          ? instantiateCarouselMountFromModel(opts.bakunawaModel)
          : buildCarouselBabyBakunawa(),
      saddleX: -0.06,
      saddleY: 1.5,
      saddleZ: 0,
      riderScale: 0.92,
    },
    {
      // Slot 4 (180°): Kambal na Tandang #2 — Mirror Twin
      creatureId: 'tandang',
      kind: 'creature',
      build: () =>
        opts.tandangModel
          ? instantiateCarouselMountFromModel(opts.tandangModel)
          : buildCarouselKambalTandang(),
      saddleX: -0.06,
      saddleY: 1.55,
      saddleZ: 0,
      riderScale: 0.92,
    },
    {
      // Slot 5 (225°): Jeweled Sarimanok Bird
      creatureId: 'sarimanok',
      kind: 'creature',
      build: () =>
        opts.sarimanokModel
          ? instantiateCarouselMountFromModel(opts.sarimanokModel)
          : buildCarouselSarimanok(),
      saddleX: -0.08,
      saddleY: 1.54,
      saddleZ: 0,
      riderScale: 0.92,
    },
    {
      // Slot 6 (270°): Royal Kalesa Carriage #2 (2-seat family & senior bench)
      creatureId: 'carriage',
      kind: 'carriage',
      build: () =>
        opts.kalesaModel
          ? instantiateCarouselMountFromModel(opts.kalesaModel)
          : buildCarouselRoyalKalesa(),
      saddleX: 0,
      saddleY: 0.78,
      saddleZ: -0.14,
      riderScale: 0.9,
    },
    {
      // Slot 7 (315°): Radiant Ibong Adarna Bird
      creatureId: 'adarna',
      kind: 'creature',
      build: () =>
        opts.adarnaModel
          ? instantiateCarouselMountFromModel(opts.adarnaModel)
          : buildCarouselIbongAdarna(),
      saddleX: -0.08,
      saddleY: 1.52,
      saddleZ: 0,
      riderScale: 0.92,
    },
  ];

  // Shared helical brass wrap tube around jumper poles for authentic twisted-brass craftsmanship
  const spiralPts: THREE.Vector3[] = [];
  for (let s = 0; s <= 28; s++) {
    const f = s / 28;
    const sa = f * Math.PI * 10;
    spiralPts.push(new THREE.Vector3(Math.cos(sa) * 0.072, f * 4.85, Math.sin(sa) * 0.072));
  }
  const spiralPoleGeo = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(spiralPts),
    36,
    0.015,
    5,
    false
  );

  for (let i = 0; i < menagerieSlots.length; i++) {
    const slot = menagerieSlots[i];
    const a = (i / menagerieSlots.length) * Math.PI * 2;
    const rx = Math.cos(a) * 4.6;
    const rz = Math.sin(a) * 4.6;
    const ph = i * (Math.PI / 2);

    if (slot.kind === 'creature') {
      // Spiral-fluted solid brass jumper pole with deck floor flange & top brass bushing!
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 4.96, 8), polishedBrassMat);
      pole.position.set(rx, 2.52, rz);
      tt.add(pole);

      const spiral = new THREE.Mesh(spiralPoleGeo, antiqueBronzeMat);
      spiral.position.set(rx, 0.08, rz);
      tt.add(spiral);

      const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.09, 10), polishedBrassMat);
      flange.position.set(rx, 0.1, rz);
      tt.add(flange);

      // Real Exposed Overhead Mechanical Brass Rocker Arm radiating from center core to this pole!
      const rockerPivot = new THREE.Group();
      rockerPivot.position.set(Math.cos(a) * 1.85, 4.78, Math.sin(a) * 1.85);
      rockerPivot.rotation.y = -a;
      const armBeam = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.09, 0.09), antiqueBronzeMat);
      armBeam.position.set(1.4, 0, 0);
      rockerPivot.add(armBeam);
      const camJoint = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.16, 8), polishedBrassMat);
      camJoint.rotation.x = Math.PI / 2;
      camJoint.position.set(2.75, 0, 0);
      rockerPivot.add(camJoint);
      markLocalBatchRoot(rockerPivot);
      tt.add(rockerPivot);
      overheadRockers.push({ pivot: rockerPivot, ph });
    }

    const mountBy = slot.kind === 'carriage' ? 0.1 : 0.72;
    const obj = slot.build();
    obj.rotation.y = slot.kind === 'creature' ? -a + Math.PI / 2 : -a;
    obj.position.set(rx, mountBy, rz);
    markLocalBatchRoot(obj);
    tt.add(obj);

    riders.push({
      m: obj,
      by: mountBy,
      ph,
      kind: slot.kind,
      creatureId: slot.creatureId,
      saddleX: slot.saddleX,
      saddleY: slot.saddleY,
      saddleZ: slot.saddleZ,
      riderScale: slot.riderScale,
    });
  }

  markLocalBatchRoot(tt);
  cg.add(tt);

  if (opts.addDetail) {
    opts.addDetail(cg, detailGrp);
  } else {
    cg.add(detailGrp);
  }

  // Warm Pavilion Lighting & Twilight Glows
  opts.addGlow?.(cg, 0, 13.4, 0, 5.4);
  opts.addGlow?.(cg, 0, 9.7, 0, 7.6);
  opts.addGlow?.(cg, 0, 3.6, 0, 11.2);

  const pavLight = new THREE.PointLight(0xffcf7a, 28.0, 30, 0.52);
  pavLight.position.set(0, 4.65, 0);
  cg.add(pavLight);

  // Twin warm under-canopy rim showcase lights bathing all 8 outer mounts in rich golden gallery light
  for (const [lx, lz] of [
    [4.4, 2.2],
    [-4.4, -2.2],
  ] as const) {
    const rimLight = new THREE.PointLight(0xffe4b0, 11.5, 16, 0.75);
    rimLight.position.set(lx, 3.55, lz);
    cg.add(rimLight);
  }

  return {
    group: cg,
    tt,
    riders,
    update(t, cAngle, cCamPhase, spinNorm, isStopped) {
      // 1. Exposed Clockwork Spur Gears turn in exact mechanical ratio to turntable rotation!
      lowerGear.rotation.y = cAngle * 2.4;
      midGear.rotation.y = -cAngle * 1.75;
      upperCrownGear.rotation.y = cAngle * 3.0;
      if (sidePinions.length >= 2) {
        sidePinions[0].rotation.x = cAngle * 4.2;
        sidePinions[1].rotation.x = -cAngle * 4.2;
      }

      // 2. Counter-Rotating Baybayin Brass Astrolabe Floor Ring & Overhead Celestial Sun/Moon Ring
      astrolabeRingGrp.rotation.y = -cAngle * 0.38;
      celestialRingGrp.rotation.y = -cAngle * 0.55;

      // 3. Peak Capiz Parol Starburst Crown gently revolves even during boarding (wind-vane breeze)
      roofCrownGrp.rotation.y = t * 0.22 + cAngle * 0.18;

      // 4. Overhead Brass Rocker Arms pump up and down in exact sync with each creature's jumper pole!
      const ampScale = isStopped ? 0.02 : THREE.MathUtils.clamp(spinNorm, 0.06, 1.0);
      for (let i = 0; i < overheadRockers.length; i++) {
        const rk = overheadRockers[i];
        rk.pivot.rotation.z = Math.sin(cCamPhase + rk.ph) * 0.11 * ampScale;
      }

      // 5. Kulintang Band Organ striker mallets play lively rhythmic beats when running, rest calmly when stopped!
      const playAmt = THREE.MathUtils.clamp((spinNorm - 0.08) / 0.35, 0, 1);
      organMallets[0].rotation.x = -0.15 + Math.abs(Math.sin(t * 7.5)) * 0.42 * playAmt;
      organMallets[1].rotation.x = -0.15 + Math.abs(Math.cos(t * 7.5 + 0.9)) * 0.42 * playAmt;

      // 6. Chasing Warm Cabochon Rim Bulbs: gentle golden marquee chase while running, steady bright boarding illumination when stopped!
      for (let i = 0; i < 48; i++) {
        if (isStopped) {
          // Warm bright steady boarding light (slight golden shimmer)
          const shimmer = 0.92 + 0.08 * Math.sin(t * 3.0 + i * 0.4);
          bulbCol.setRGB(1.0 * shimmer, 0.93 * shimmer, 0.72 * shimmer);
        } else {
          const wave = 0.5 + 0.5 * Math.sin(i * 0.8 - t * (3.5 + spinNorm * 5.0));
          const b = 0.55 + 0.45 * wave;
          bulbCol.setRGB(1.0 * b, (0.78 + 0.18 * wave) * b, (0.42 + 0.34 * wave) * b);
        }
        rimBulbs.setColorAt(i, bulbCol);
      }
      if (rimBulbs.instanceColor) {
        rimBulbs.instanceColor.needsUpdate = true;
      }
    },
  };
}
