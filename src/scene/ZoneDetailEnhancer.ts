import * as THREE from 'three';
import { createTextures, mkTex } from './texturesAndShaders';
import { ParkCollisionWorld } from './CollisionSystem';
import { minPathClearance } from './parkPathLayout';
import { WorldLodManager } from './WorldLodManager';

export interface ZoneDetailContext {
  scene: THREE.Scene;
  lodManager: WorldLodManager;
  collisionWorld: ParkCollisionWorld;
  tex: ReturnType<typeof createTextures>;
  groundY: (x: number, z: number) => number;
  regBump: (mat: THREE.MeshStandardMaterial, base: number) => THREE.MeshStandardMaterial;
}

function makeWayfinderSignTex(lines: readonly string[]): THREE.CanvasTexture {
  return mkTex(256, 128, (ctx) => {
    ctx.fillStyle = '#3b1c12';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, 246, 118);
    ctx.fillStyle = '#fff3d6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (lines.length === 1) {
      ctx.font = 'bold 30px Georgia, serif';
      ctx.fillText(lines[0], 128, 66);
    } else {
      ctx.font = 'bold 24px Georgia, serif';
      ctx.fillText(lines[0], 128, 44);
      ctx.fillStyle = '#ffd275';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(lines[1], 128, 86);
    }
  });
}

/**
 * ZoneDetailEnhancer
 * Populates 7 spatial park zones with rich AAA street-level storytelling & environmental
 * micro-details (tropical flower urns, layered bougainvillea/hibiscus beds, curved Narra &
 * cast-iron park benches, brass waste bins, heritage wayfinding signposts, and warm ground
 * garden uplights).
 *
 * Every zone is wrapped in a batched 3-tier `THREE.LOD`:
 *  - LOD 0 (0 - 58m):   Full intricate close-up geometry (merged into local batches!)
 *  - LOD 1 (58 - 122m): Lean mid-distance architectural silhouettes (~78% fewer triangles)
 *  - LOD 2 (122m+):     Culled completely behind our far-distance atmospheric fog (0 draw calls)
 */
export function buildLodZoneDetails(ctx: ZoneDetailContext): void {
  const { scene, lodManager, collisionWorld, tex, groundY, regBump } = ctx;

  // Shared PBR material palette (dedupes & merges cleanly per LOD level in SceneOptimizer Pass 3!)
  const limestoneM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.adobePlinth(),
      bumpMap: tex.adobePlinthBump(),
      color: 0xe3d3b8,
      roughness: 0.8,
    }),
    0.06
  );
  const woodM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.narraWood(),
      bumpMap: tex.narraWoodBump(),
      color: 0x9c5a2e,
      roughness: 0.66,
    }),
    0.05
  );
  const ironM = new THREE.MeshStandardMaterial({
    color: 0x242830,
    metalness: 0.78,
    roughness: 0.38,
  });
  const brassM = new THREE.MeshStandardMaterial({
    color: 0xe4ba58,
    metalness: 0.85,
    roughness: 0.24,
  });
  const maroonM = new THREE.MeshStandardMaterial({
    color: 0x561626,
    metalness: 0.35,
    roughness: 0.45,
  });
  const soilM = new THREE.MeshStandardMaterial({
    color: 0x3b281c,
    roughness: 0.94,
  });
  const leafDarkM = new THREE.MeshStandardMaterial({
    color: 0x215226,
    roughness: 0.74,
  });
  const leafBrightM = new THREE.MeshStandardMaterial({
    color: 0x367532,
    roughness: 0.68,
  });
  const bloomMats = [
    new THREE.MeshStandardMaterial({ color: 0xef3e6c, emissive: 0x3b0a18, emissiveIntensity: 0.22, roughness: 0.52 }), // Bougainvillea magenta
    new THREE.MeshStandardMaterial({ color: 0xff8a2b, emissive: 0x451a05, emissiveIntensity: 0.2, roughness: 0.5 }),   // Tropical gumamela orange
    new THREE.MeshStandardMaterial({ color: 0xffd24c, emissive: 0x443208, emissiveIntensity: 0.22, roughness: 0.48 }), // Golden sampaguita / yellow bell
    new THREE.MeshStandardMaterial({ color: 0xf7639a, emissive: 0x3a1020, emissiveIntensity: 0.18, roughness: 0.54 }), // Coral hibiscus pink
  ];
  const warmLensM = new THREE.MeshStandardMaterial({
    color: 0xfff0c2,
    emissive: 0xffbf58,
    emissiveIntensity: 2.1,
    roughness: 0.18,
  });

  // Reusable shared unit geometries for crisp LOD 0 vs lean LOD 1
  const urnFootGeo = new THREE.CylinderGeometry(0.42, 0.5, 0.18, 8);
  const urnBodyGeo = new THREE.CylinderGeometry(0.54, 0.36, 0.56, 10);
  const urnRimGeo = new THREE.TorusGeometry(0.54, 0.06, 6, 12);
  const urnMidGeo = new THREE.CylinderGeometry(0.52, 0.4, 0.72, 6);
  const frondGeo = new THREE.ConeGeometry(0.24, 0.72, 5);
  const bushGeo = new THREE.DodecahedronGeometry(0.46, 0);
  const blossomGeo = new THREE.DodecahedronGeometry(0.11, 0);
  const bollardShaftGeo = new THREE.CylinderGeometry(0.065, 0.085, 0.52, 8);
  const bollardLensGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.14, 8);
  const bollardCapGeo = new THREE.ConeGeometry(0.11, 0.12, 8);

  // Create 7 spatial Zone THREE.LOD containers
  const zones = {
    entrance: lodManager.createBatchedZoneLod(scene, 'EntranceAvenue', 0, 0, 31, 56, 122),
    hub: lodManager.createBatchedZoneLod(scene, 'SunriseHub', 0, 0, 0, 58, 125),
    feast: lodManager.createBatchedZoneLod(scene, 'FeastHall', 0, 0, -24, 56, 122),
    bakunawa: lodManager.createBatchedZoneLod(scene, 'Bakunawa', -32, 0, -4, 58, 125),
    sarimanok: lodManager.createBatchedZoneLod(scene, 'Sarimanok', -30, 0, -27, 58, 125),
    tower: lodManager.createBatchedZoneLod(scene, 'GintongSusi', 20, 0, -32, 58, 125),
    east: lodManager.createBatchedZoneLod(scene, 'CarouselDiwata', 32, 0, 4, 58, 125),
  };

  type ZoneKey = keyof typeof zones;

  // Deterministic pseudo-random helper so garden blooms look organic yet repeatable
  const hash = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };

  const toLocal = (zoneKey: ZoneKey, wx: number, wy: number, wz: number): [number, number, number] => {
    const pos = zones[zoneKey].lod.position;
    return [wx - pos.x, wy - pos.y, wz - pos.z];
  };

  // --- PROP 1: Sculpted Heritage Limestone & Gold Tropical Planter Urn ---
  const addPlanterUrn = (
    zoneKey: ZoneKey,
    wx: number,
    wz: number,
    bloomIdx: number,
    scale = 1.0,
    allowTightPath = false
  ) => {
    const clearance = minPathClearance(wx, wz);
    if (!allowTightPath && clearance.minMargin < 0.42) return;
    const gy = groundY(wx, wz);
    const [lx, ly, lz] = toLocal(zoneKey, wx, gy, wz);
    const z = zones[zoneKey];

    // LOD 0 (Near: full tiered planter + gold collar + foliage fronds + 7 vibrant blossoms!)
    const g0 = new THREE.Group();
    g0.position.set(lx, ly, lz);
    g0.scale.setScalar(scale);

    const foot = new THREE.Mesh(urnFootGeo, limestoneM);
    foot.position.y = 0.09;
    g0.add(foot);
    const body = new THREE.Mesh(urnBodyGeo, limestoneM);
    body.position.y = 0.45;
    body.castShadow = true;
    g0.add(body);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.46, 0.08, 10), brassM);
    collar.position.y = 0.56;
    g0.add(collar);
    const rim = new THREE.Mesh(urnRimGeo, limestoneM);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.72;
    g0.add(rim);
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.06, 8), soilM);
    soil.position.y = 0.71;
    g0.add(soil);

    // Layered tropical foliage crown + arching palm-like fronds
    const bush = new THREE.Mesh(bushGeo, leafDarkM);
    bush.scale.set(1.05, 0.78, 1.05);
    bush.position.y = 0.94;
    bush.castShadow = true;
    g0.add(bush);
    for (let f = 0; f < 5; f++) {
      const a = (f / 5) * Math.PI * 2 + hash(wx, f) * 0.4;
      const frond = new THREE.Mesh(frondGeo, f % 2 === 0 ? leafBrightM : leafDarkM);
      frond.position.set(Math.cos(a) * 0.24, 1.12, Math.sin(a) * 0.24);
      frond.rotation.set(Math.sin(a) * 0.65, 0, -Math.cos(a) * 0.65);
      g0.add(frond);
    }
    const bMat = bloomMats[bloomIdx % bloomMats.length];
    for (let b = 0; b < 7; b++) {
      const a = (b / 7) * Math.PI * 2 + hash(wz, b);
      const r = 0.16 + hash(b, wx) * 0.26;
      const flower = new THREE.Mesh(blossomGeo, bMat);
      flower.position.set(Math.cos(a) * r, 0.98 + hash(wx + b, wz) * 0.26, Math.sin(a) * r);
      g0.add(flower);
    }
    z.nearGroup.add(g0);

    // LOD 1 (Mid: ultra-lean 2-mesh silhouette)
    const g1 = new THREE.Group();
    g1.position.set(lx, ly, lz);
    g1.scale.setScalar(scale);
    const mBody = new THREE.Mesh(urnMidGeo, limestoneM);
    mBody.position.y = 0.36;
    g1.add(mBody);
    const mCrown = new THREE.Mesh(bushGeo, leafDarkM);
    mCrown.scale.set(1.15, 0.82, 1.15);
    mCrown.position.y = 0.96;
    g1.add(mCrown);
    z.midGroup.add(g1);

    collisionWorld.addCylinder(wx, wz, 0.56 * scale, gy, gy + 1.4, true);
  };

  // --- PROP 2: Heritage Narra & Wrought-Iron Curved Park Bench + Warm Garden Uplight ---
  const addParkBench = (zoneKey: ZoneKey, wx: number, wz: number, yaw: number) => {
    const clearance = minPathClearance(wx, wz);
    if (clearance.minMargin < 0.45) return;
    const gy = groundY(wx, wz);
    const [lx, ly, lz] = toLocal(zoneKey, wx, gy, wz);
    const z = zones[zoneKey];

    // LOD 0 (Near: multi-slat Narra timber bench + cast-iron legs & curved armrests + brass trim)
    const b0 = new THREE.Group();
    b0.position.set(lx, ly, lz);
    b0.rotation.y = yaw;

    for (const sx of [-0.72, 0.72]) {
      const legF = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.08), ironM);
      legF.position.set(sx, 0.23, 0.22);
      b0.add(legF);
      const legB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.88, 0.08), ironM);
      legB.position.set(sx, 0.44, -0.22);
      b0.add(legB);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.52), ironM);
      brace.position.set(sx, 0.44, 0);
      b0.add(brace);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.48), brassM);
      arm.position.set(sx, 0.66, 0.02);
      b0.add(arm);
      const armPost = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.06), ironM);
      armPost.position.set(sx, 0.55, 0.22);
      b0.add(armPost);
    }
    // 3 contoured seat slats + 2 backrest slats
    for (let s = 0; s < 3; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.055, 0.13), woodM);
      slat.position.set(0, 0.47, -0.14 + s * 0.16);
      slat.castShadow = true;
      b0.add(slat);
    }
    for (let s = 0; s < 2; s++) {
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.14, 0.05), woodM);
      back.position.set(0, 0.66 + s * 0.18, -0.22);
      back.rotation.x = -0.14;
      back.castShadow = true;
      b0.add(back);
    }
    const brassCrest = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.07), brassM);
    brassCrest.position.set(0, 0.94, -0.24);
    b0.add(brassCrest);
    z.nearGroup.add(b0);

    // LOD 1 (Mid: clean 2-box bench silhouette)
    const b1 = new THREE.Group();
    b1.position.set(lx, ly, lz);
    b1.rotation.y = yaw;
    const seatSimp = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.12, 0.48), woodM);
    seatSimp.position.set(0, 0.44, 0);
    b1.add(seatSimp);
    const backSimp = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.36, 0.08), woodM);
    backSimp.position.set(0, 0.72, -0.22);
    b1.add(backSimp);
    z.midGroup.add(b1);

    collisionWorld.addCylinder(wx, wz, 0.72, gy, gy + 1.0, true);
  };

  // --- PROP 3: Warm Brass Garden Uplight Bollard (cinematic low-level lighting rhythm!) ---
  const addGardenBollard = (zoneKey: ZoneKey, wx: number, wz: number) => {
    const clearance = minPathClearance(wx, wz);
    if (clearance.minMargin < 0.28) return;
    const gy = groundY(wx, wz);
    const [lx, ly, lz] = toLocal(zoneKey, wx, gy, wz);
    const z = zones[zoneKey];

    const g0 = new THREE.Group();
    g0.position.set(lx, ly, lz);
    const shaft = new THREE.Mesh(bollardShaftGeo, ironM);
    shaft.position.y = 0.26;
    g0.add(shaft);
    const lens = new THREE.Mesh(bollardLensGeo, warmLensM);
    lens.position.y = 0.56;
    g0.add(lens);
    const cap = new THREE.Mesh(bollardCapGeo, brassM);
    cap.position.y = 0.68;
    g0.add(cap);
    z.nearGroup.add(g0);

    // LOD 1: single glowing warm pin accent
    const g1 = new THREE.Mesh(bollardLensGeo, warmLensM);
    g1.position.set(lx, ly + 0.52, lz);
    z.midGroup.add(g1);
  };

  // --- PROP 4: Ornate Heritage Trash / Recycling Bin ---
  const addHeritageBin = (zoneKey: ZoneKey, wx: number, wz: number) => {
    const clearance = minPathClearance(wx, wz);
    if (clearance.minMargin < 0.42) return;
    const gy = groundY(wx, wz);
    const [lx, ly, lz] = toLocal(zoneKey, wx, gy, wz);
    const z = zones[zoneKey];

    const g0 = new THREE.Group();
    g0.position.set(lx, ly, lz);
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.74, 8), maroonM);
    can.position.y = 0.37;
    g0.add(can);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.07, 8), brassM);
    band.position.y = 0.62;
    g0.add(band);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), ironM);
    dome.position.y = 0.74;
    g0.add(dome);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), brassM);
    finial.position.y = 1.01;
    g0.add(finial);
    z.nearGroup.add(g0);
  };

  // --- PROP 5: Layered Tropical Flower Garden Bed (hibiscus & bougainvillea island!) ---
  const addFlowerBed = (zoneKey: ZoneKey, wx: number, wz: number, radius: number, bloomIdx: number) => {
    const clearance = minPathClearance(wx, wz);
    if (clearance.minMargin < radius * 0.65) return;
    const gy = groundY(wx, wz);
    const [lx, ly, lz] = toLocal(zoneKey, wx, gy, wz);
    const z = zones[zoneKey];

    const g0 = new THREE.Group();
    g0.position.set(lx, ly, lz);

    const curb = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.14, 6, 14), limestoneM);
    curb.rotation.x = Math.PI / 2;
    curb.position.y = 0.12;
    g0.add(curb);
    const mound = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.88, radius * 0.96, 0.22, 12), soilM);
    mound.position.y = 0.11;
    g0.add(mound);

    // Rich shrub clusters + colorful flowers inside the curved stone border
    const shrubCount = 5;
    for (let s = 0; s < shrubCount; s++) {
      const a = (s / shrubCount) * Math.PI * 2 + hash(wx, s);
      const sr = s === 0 ? 0 : radius * 0.45;
      const sh = new THREE.Mesh(bushGeo, s % 2 === 0 ? leafDarkM : leafBrightM);
      const sc = s === 0 ? 1.15 : 0.78 + hash(wz, s) * 0.25;
      sh.scale.set(sc, sc * 0.68, sc);
      sh.position.set(Math.cos(a) * sr, 0.34 + (s === 0 ? 0.14 : 0), Math.sin(a) * sr);
      sh.castShadow = true;
      g0.add(sh);
    }
    const bMatA = bloomMats[bloomIdx % bloomMats.length];
    const bMatB = bloomMats[(bloomIdx + 1) % bloomMats.length];
    for (let b = 0; b < 11; b++) {
      const a = (b / 11) * Math.PI * 2 + hash(b, wx);
      const br = radius * (0.18 + hash(wx + b, wz) * 0.56);
      const fl = new THREE.Mesh(blossomGeo, b % 3 === 0 ? bMatB : bMatA);
      fl.position.set(Math.cos(a) * br, 0.48 + hash(wz + b, wx) * 0.28, Math.sin(a) * br);
      g0.add(fl);
    }
    z.nearGroup.add(g0);

    // LOD 1: single clean green mound + ring
    const g1 = new THREE.Group();
    g1.position.set(lx, ly, lz);
    const mCurb = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 0.08, 0.2, 8), limestoneM);
    mCurb.position.y = 0.1;
    g1.add(mCurb);
    const mBush = new THREE.Mesh(bushGeo, leafDarkM);
    mBush.scale.set(radius * 1.4, 0.85, radius * 1.4);
    mBush.position.y = 0.42;
    g1.add(mBush);
    z.midGroup.add(g1);
  };

  // --- PROP 6: Heritage Maranao Directional Wayfinding Signpost ---
  const addWayfindingPost = (
    zoneKey: ZoneKey,
    wx: number,
    wz: number,
    blades: readonly { label: readonly string[]; yaw: number }[]
  ) => {
    const clearance = minPathClearance(wx, wz);
    if (clearance.minMargin < 0.38) return;
    const gy = groundY(wx, wz);
    const [lx, ly, lz] = toLocal(zoneKey, wx, gy, wz);
    const z = zones[zoneKey];

    const g0 = new THREE.Group();
    g0.position.set(lx, ly, lz);

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.32, 8), limestoneM);
    plinth.position.y = 0.16;
    g0.add(plinth);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.95, 8), ironM);
    post.position.y = 1.62;
    post.castShadow = true;
    g0.add(post);
    const topOrb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), brassM);
    topOrb.position.y = 3.16;
    g0.add(topOrb);

    blades.forEach((bl, idx) => {
      const signM = new THREE.MeshStandardMaterial({
        map: makeWayfinderSignTex(bl.label),
        roughness: 0.42,
      });
      const bGrp = new THREE.Group();
      bGrp.position.y = 2.66 - idx * 0.42;
      bGrp.rotation.y = bl.yaw;
      const plate = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.32, 0.06), signM);
      plate.position.x = 0.52;
      bGrp.add(plate);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.24, 4), brassM);
      tip.rotation.z = -Math.PI / 2;
      tip.position.x = 1.2;
      bGrp.add(tip);
      g0.add(bGrp);
    });
    z.nearGroup.add(g0);

    // LOD 1: lean post silhouette
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 3.0, 6), ironM);
    p1.position.set(lx, ly + 1.5, lz);
    z.midGroup.add(p1);

    collisionWorld.addCylinder(wx, wz, 0.38, gy, gy + 3.2, true);
  };

  // =========================================================================
  // POPULATE ALL 7 PARK ZONES WITH CURATED CLOSE-UP ENVIRONMENTAL STORYTELLING
  // =========================================================================

  // 1. ENTRANCE AVENUE (flanking floral urns, benches, garden bollards, welcome wayfinder)
  for (let i = 0; i < 4; i++) {
    const ez = 18.5 + i * 6.4;
    addPlanterUrn('entrance', -4.7, ez, i, 1.05);
    addPlanterUrn('entrance', 4.7, ez, i + 2, 1.05);
    addGardenBollard('entrance', -4.15, ez + 2.8);
    addGardenBollard('entrance', 4.15, ez + 2.8);
  }
  addParkBench('entrance', -5.4, 24.8, Math.PI / 2);
  addParkBench('entrance', 5.4, 24.8, -Math.PI / 2);
  addHeritageBin('entrance', -5.1, 21.8);
  addHeritageBin('entrance', 5.1, 21.8);
  addWayfindingPost('entrance', 4.65, 16.2, [
    { label: ['BAKUNAWA', '← WEST THRILLS'], yaw: 0.4 },
    { label: ['GINTONG SUSI', 'NE DROP TOWER →'], yaw: -0.5 },
    { label: ['GRAND CAROUSEL', 'EAST PLAZA →'], yaw: -0.1 },
  ]);

  // 2. SUNRISE HUB PERIMETER (radial tropical flower beds, benches, urns & uplights)
  const hubAngles = [0.42, 1.15, 2.02, 2.74, 3.55, 4.28, 5.12, 5.88];
  hubAngles.forEach((a, i) => {
    const bx = Math.cos(a) * 16.1;
    const bz = Math.sin(a) * 16.1;
    if (i % 2 === 0) {
      addFlowerBed('hub', bx, bz, 1.65, i);
      addGardenBollard('hub', Math.cos(a) * 15.1, Math.sin(a) * 15.1);
    } else {
      addParkBench('hub', bx, bz, Math.atan2(-bx, -bz));
      addPlanterUrn('hub', Math.cos(a + 0.16) * 15.8, Math.sin(a + 0.16) * 15.8, i + 1, 0.92);
    }
  });
  addHeritageBin('hub', -15.6, 5.4);
  addHeritageBin('hub', 15.6, -2.0);

  // 3. FEAST HALL TERRACE & NORTH APPROACH
  for (const sx of [-4.2, 4.2]) {
    addPlanterUrn('feast', sx, -15.4, sx < 0 ? 1 : 2, 1.0);
    addGardenBollard('feast', sx * 0.92, -17.2);
  }
  addFlowerBed('feast', -7.8, -17.6, 1.45, 0);
  addFlowerBed('feast', 7.8, -17.6, 1.45, 2);
  addParkBench('feast', -6.8, -14.8, 0.45);
  addParkBench('feast', 6.8, -14.8, -0.45);

  // 4. BAKUNAWA DISTRICT (West Spoke verges & viewing benches)
  for (const bx of [-21.5, -28.0]) {
    addPlanterUrn('bakunawa', bx, -6.4, 1, 1.0);
    addGardenBollard('bakunawa', bx + 2.0, -6.0);
    addGardenBollard('bakunawa', bx + 2.0, -0.4);
  }
  addParkBench('bakunawa', -24.5, -6.8, 0.12);
  addHeritageBin('bakunawa', -26.5, -6.4);
  addWayfindingPost('bakunawa', -16.8, -6.2, [
    { label: ['BAKUNAWA', 'DRAGON COASTER →'], yaw: Math.PI },
    { label: ['LIPAD NG', 'SARIMANOK ↑'], yaw: 2.35 },
  ]);

  // 5. LIPAD NG SARIMANOK DISTRICT (NW Spoke + viewing terrace facing open-sky bays)
  addFlowerBed('sarimanok', -17.5, -21.2, 1.5, 0);
  addPlanterUrn('sarimanok', -23.4, -24.8, 0, 1.05);
  addPlanterUrn('sarimanok', -28.8, -21.2, 3, 1.05);
  addParkBench('sarimanok', -26.0, -20.5, Math.PI * 0.92);
  addGardenBollard('sarimanok', -21.5, -23.0);
  addGardenBollard('sarimanok', -25.0, -25.4);
  addHeritageBin('sarimanok', -24.0, -21.0);

  // 6. TORE NG GINTONG SUSI DISTRICT (NE Drop Tower Spoke)
  addFlowerBed('tower', 12.2, -24.5, 1.5, 2);
  addPlanterUrn('tower', 16.4, -25.0, 2, 1.0);
  addPlanterUrn('tower', 13.4, -29.2, 1, 1.0);
  addParkBench('tower', 14.5, -28.0, -0.55);
  addGardenBollard('tower', 11.4, -21.4);
  addGardenBollard('tower', 15.8, -28.8);
  addHeritageBin('tower', 16.4, -29.8);

  // 7. GRAND CAROUSEL & AGOS NG DIWATA EAST DISTRICT
  addFlowerBed('east', 23.2, 7.6, 1.55, 3);
  addFlowerBed('east', 29.8, 16.5, 1.5, 1);
  addPlanterUrn('east', 20.4, 11.2, 0, 1.0);
  addPlanterUrn('east', 27.6, 8.2, 2, 1.0);
  addParkBench('east', 25.0, 13.8, -0.4);
  addParkBench('east', 22.8, -9.2, 0.65);
  addGardenBollard('east', 19.6, 10.2);
  addGardenBollard('east', 26.5, 12.2);
  addGardenBollard('east', 19.8, -11.4);
  addHeritageBin('east', 27.2, 14.8);
  addWayfindingPost('east', 19.2, 4.4, [
    { label: ['AGOS NG DIWATA', 'RAPIDS ↑'], yaw: -0.65 },
    { label: ['GRAND CAROUSEL', 'EAST PLAZA →'], yaw: 0.25 },
  ]);
}
