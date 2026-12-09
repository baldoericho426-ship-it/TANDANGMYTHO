import * as THREE from 'three';
import type { createTextures } from './texturesAndShaders';
import type { GintongSusiBlenderAssets } from './SarimanokModelLoader';

export interface GintongSusiBuildDeps {
  scene: THREE.Scene;
  tex: ReturnType<typeof createTextures>;
  rideGold: THREE.Texture;
  rideGoldBump: THREE.Texture;
  sMar: THREE.MeshStandardMaterial;
  regBump: (mat: THREE.MeshStandardMaterial, baseScale: number) => THREE.MeshStandardMaterial;
  addDetail: (parent: THREE.Object3D, obj: THREE.Object3D) => void;
  glow: (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    scale: number,
    mat?: THREE.SpriteMaterial,
    opt?: boolean
  ) => THREE.Sprite;
  gGold: THREE.SpriteMaterial;
  gCyan: THREE.SpriteMaterial;
  gWht: THREE.SpriteMaterial;
  blenderAssets?: GintongSusiBlenderAssets | null;
}

export interface GintongSusiBuildResult {
  root: THREE.Group;
  gond: THREE.Group;
  innerCarriage: THREE.Group;
  catchCar: THREE.Group;
  cables: THREE.Mesh[];
  sheaves: THREE.Mesh[];
  beacons: THREE.Sprite[];
  sheaveY: number;
  catchCarOffset: number;
}

export const GINTONG_SUSI_POS = new THREE.Vector3(23, 0, -38.5);
export const GINTONG_SUSI_SHEAVE_Y = 35.15;
export const GINTONG_SUSI_CATCH_OFFSET = 1.08;
export const GINTONG_SUSI_BOARD_Y = 2.05;

/**
 * Builds the redesigned, typhoon-feasible 38m tubular steel Gyro-Drop tower
 * "Tore ng Gintong Susi" at world (23, 0, -38.5):
 * - Grounded octagonal concrete-and-adobe seismic loading pavilion with 16 anchor gussets,
 *   perimeter stainless safety fencing, rear-east operator control booth & hydraulic buffers
 * - Bolted-flange cylindrical tubular steel mast with 4 cardinal twin steel guide tracks,
 *   4 intercardinal copper eddy-current magnetic brake fin arrays (4.6m..13.2m), & rear access ladder
 * - Split two-part gyro-drop gondola: non-rotating inner guide-bogie/brake-caliper carriage
 *   + rotating 12-seat panoramic outer ring on a slewing bearing (preserving exact seat & POV math)
 * - Animated steel hoist catch-car + 4 dynamically scaled wire-rope hoist cables + 4 rotating sheave wheels
 * - Louvered cylindrical hoist machinery house, railed service catwalk & symmetrical axial
 *   vertical openwork Golden Key spire crowned with a sunburst bow & lightning arrestor finial
 */
export function buildGintongSusiTower(deps: GintongSusiBuildDeps): GintongSusiBuildResult {
  const { scene, tex, rideGold, rideGoldBump, sMar, regBump, addDetail, glow, gGold, gCyan, gWht } =
    deps;

  const tw = new THREE.Group();
  tw.name = 'ToreNgGintongSusi';
  tw.position.copy(GINTONG_SUSI_POS);

  // --- Architectural & Structural Materials ---
  const adobeStone = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.adobePlinth(),
      bumpMap: tex.adobePlinthBump(),
      color: 0x6f3542,
      roughness: 0.72,
      metalness: 0.08,
    }),
    0.07
  );

  const concreteMat = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.ashlarStone(),
      bumpMap: tex.ashlarStoneBump(),
      color: 0xa8a49c,
      roughness: 0.84,
      metalness: 0.06,
    }),
    0.045
  );

  const maroonSteel = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.filigree(),
      bumpMap: tex.filigreeBump(),
      color: 0x5c1f2e,
      emissive: 0x24070e,
      emissiveIntensity: 0.25,
      metalness: 0.56,
      roughness: 0.4,
    }),
    0.032
  );

  // Illuminated heritage maroon-steel for the main tubular mast with radiant glowing filigree seams
  const mastSteel = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.filigree(),
      emissiveMap: tex.filigree(),
      bumpMap: tex.filigreeBump(),
      color: 0x7c2d3f,
      emissive: 0xffcb63,
      emissiveIntensity: 1.25,
      metalness: 0.48,
      roughness: 0.34,
    }),
    0.04
  );

  // Bright warm-gold architectural LED strip material for the illuminated tower body channels & rings
  const mastLedMat = new THREE.MeshStandardMaterial({
    color: 0xfffce8,
    emissive: 0xffd878,
    emissiveIntensity: 3.0,
    metalness: 0.1,
    roughness: 0.14,
  });

  const gunmetalSteel = new THREE.MeshStandardMaterial({
    color: 0x353c46,
    metalness: 0.78,
    roughness: 0.36,
  });

  const darkMachinery = new THREE.MeshStandardMaterial({
    color: 0x22272f,
    metalness: 0.72,
    roughness: 0.44,
  });

  const galvSteel = new THREE.MeshStandardMaterial({
    color: 0xcfd8e0,
    metalness: 0.86,
    roughness: 0.25,
  });

  const brushedBrass = regBump(
    new THREE.MeshStandardMaterial({
      map: rideGold,
      bumpMap: rideGoldBump,
      color: 0xf4cf76,
      emissive: 0x8f5d14,
      emissiveIntensity: 0.28,
      metalness: 0.82,
      roughness: 0.26,
    }),
    0.025
  );

  const spireGold = regBump(
    new THREE.MeshStandardMaterial({
      map: rideGold,
      bumpMap: rideGoldBump,
      color: 0xfff0b8,
      emissive: 0xffca63,
      emissiveIntensity: 1.05,
      metalness: 0.76,
      roughness: 0.22,
    }),
    0.03
  );

  const copperBrakeMat = new THREE.MeshStandardMaterial({
    color: 0xd87c3a,
    emissive: 0x5a2508,
    emissiveIntensity: 0.28,
    metalness: 0.86,
    roughness: 0.26,
  });

  const cableSteelMat = new THREE.MeshStandardMaterial({
    color: 0xaab4be,
    metalness: 0.84,
    roughness: 0.32,
  });

  const glassBoothMat = new THREE.MeshStandardMaterial({
    color: 0x88bfd4,
    emissive: 0x1e4a5c,
    emissiveIntensity: 0.35,
    metalness: 0.3,
    roughness: 0.14,
    transparent: true,
    opacity: 0.72,
  });

  const beaconRedMat = new THREE.MeshStandardMaterial({
    color: 0xff5a36,
    emissive: 0xff3b1f,
    emissiveIntensity: 1.6,
    roughness: 0.2,
    metalness: 0.2,
  });

  const twDetail = new THREE.Group();

  // =========================================================================
  // BLENDER 5.3 SCULPTED TORE NG GINTONG SUSI FAST-PATH (Preserves 100% live physics!)
  // =========================================================================
  const bAssets = deps.blenderAssets;
  if (bAssets?.tower && bAssets?.outerGondola && bAssets?.innerCarriage && bAssets?.catchCar) {
    const towerClone = bAssets.tower.clone(true);
    towerClone.position.set(0, 0, 0);
    towerClone.rotation.set(0, 0, 0);
    towerClone.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            if (m.metalness > 0.6) m.envMapIntensity = 1.45;
            if (m.name.includes('WarmLed') || m.name.includes('CapizGlow')) {
              m.emissiveIntensity = Math.max(m.emissiveIntensity, 1.85);
            }
            m.needsUpdate = true;
          }
        }
      }
    });
    tw.add(towerClone);

    // Warm 360° architectural shaft & summit wash lights + glow halos
    const lowerShaftLight = new THREE.PointLight(0xffcf6e, 24.0, 34, 0.6);
    lowerShaftLight.position.set(0, 12.0, 4.2);
    tw.add(lowerShaftLight);
    const upperShaftLight = new THREE.PointLight(0xffcf6e, 24.0, 34, 0.6);
    upperShaftLight.position.set(0, 24.5, 4.2);
    tw.add(upperShaftLight);
    const rearShaftLight = new THREE.PointLight(0xffcf6e, 20.0, 34, 0.6);
    rearShaftLight.position.set(0, 18.0, -4.2);
    tw.add(rearShaftLight);
    const summitLight = new THREE.PointLight(0xffd275, 26.0, 48, 0.55);
    summitLight.position.set(0, 41.2, 3.2);
    tw.add(summitLight);
    for (const gy of [7.5, 13.5, 19.5, 25.5, 31.5]) {
      glow(tw, 0, gy, 0, 9.6, gGold);
    }

    // 4 Dynamic Rotating Overhead Cable Sheave Pulleys (aligned cleanly inside Blender brackets at r = 2.26m)
    const sheaves: THREE.Mesh[] = [];
    const sheaveGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.16, 16);
    sheaveGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const shHousing = new THREE.Group();
      shHousing.rotation.y = a;
      const wheel = new THREE.Mesh(sheaveGeo, galvSteel);
      wheel.position.set(2.26, GINTONG_SUSI_SHEAVE_Y, 0);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 10), brushedBrass);
      hub.rotation.x = Math.PI / 2;
      wheel.add(hub);
      shHousing.add(wheel);
      sheaves.push(wheel);
      tw.add(shHousing);
    }

    // Pulsed Golden Key Crown Beacons (aligned with -0.32 rad Baroque Golden Key orientation)
    const beaconGrp = new THREE.Group();
    beaconGrp.rotation.y = -0.32;
    const beacons: THREE.Sprite[] = [
      glow(beaconGrp, 0, 42.34, 0.36, 10.5, gGold),
      glow(beaconGrp, 1.1, 38.85, 0.34, 7.8, gGold),
      glow(beaconGrp, 0, 40.35, 0.34, 6.6, gGold),
    ];
    tw.add(beaconGrp);

    // Animated Split 3-Part Gyro-Drop Assemblies (Outer 12-Seat Gondola, Inner Carriage, Catch Car)
    const innerCarriage = new THREE.Group();
    innerCarriage.name = 'GintongSusiInnerCarriage';
    innerCarriage.position.y = GINTONG_SUSI_BOARD_Y;
    const innerClone = bAssets.innerCarriage.clone(true);
    innerClone.position.set(0, 0, 0);
    innerCarriage.add(innerClone);
    tw.add(innerCarriage);

    const gond = new THREE.Group();
    gond.name = 'GintongSusiGondola';
    gond.position.y = GINTONG_SUSI_BOARD_Y;
    const gondClone = bAssets.outerGondola.clone(true);
    gondClone.position.set(0, 0, 0);
    gond.add(gondClone);
    glow(gond, 0, -0.25, 0, 7.6, gGold);
    tw.add(gond);

    const catchCar = new THREE.Group();
    catchCar.name = 'GintongSusiCatchCar';
    catchCar.position.y = GINTONG_SUSI_BOARD_Y + GINTONG_SUSI_CATCH_OFFSET;
    const ccClone = bAssets.catchCar.clone(true);
    ccClone.position.set(0, 0, 0);
    catchCar.add(ccClone);
    glow(catchCar, 0, 0.15, 0, 3.8, gCyan, true);
    tw.add(catchCar);

    // 4 Dynamically Scaled Wire-Rope Steel Hoist Cables (r = 1.88m)
    const cables: THREE.Mesh[] = [];
    const unitCableGeo = new THREE.CylinderGeometry(0.042, 0.042, 1.0, 6);
    const initBotY = catchCar.position.y + 0.32;
    const initLen = Math.max(0.2, GINTONG_SUSI_SHEAVE_Y - initBotY);
    for (let qi = 0; qi < 4; qi++) {
      const qa = (qi / 4) * Math.PI * 2;
      const cable = new THREE.Mesh(unitCableGeo, cableSteelMat);
      cable.position.set(Math.cos(qa) * 1.88, (GINTONG_SUSI_SHEAVE_Y + initBotY) * 0.5, -Math.sin(qa) * 1.88);
      cable.scale.set(1, initLen, 1);
      tw.add(cable);
      cables.push(cable);
    }

    scene.add(tw);
    return {
      root: tw,
      gond,
      innerCarriage,
      catchCar,
      cables,
      sheaves,
      beacons,
      sheaveY: GINTONG_SUSI_SHEAVE_Y,
      catchCarOffset: GINTONG_SUSI_CATCH_OFFSET,
    };
  }

  /* =========================================================================
     1. GROUNDED STONE-AND-STEEL LOADING PAVILION BASE (y = -0.25..4.10m)
     Respects the 5.33m Southwest Boarding Arch clearance at local (-2.1, 0, +4.9)
     ========================================================================= */
  // Octagonal paved boarding deck grounded cleanly beneath y = 0
  const plazaDeck = new THREE.Mesh(new THREE.CylinderGeometry(4.78, 4.95, 0.5, 16), concreteMat);
  plazaDeck.position.y = 0.03;
  plazaDeck.receiveShadow = true;
  tw.add(plazaDeck);

  const plazaBrassCurb = new THREE.Mesh(new THREE.TorusGeometry(4.76, 0.06, 6, 32), brushedBrass);
  plazaBrassCurb.rotation.x = Math.PI / 2;
  plazaBrassCurb.position.y = 0.28;
  tw.add(plazaBrassCurb);

  // Inner stepped seismic adobe & reinforced concrete foundation pedestal
  const innerPedestal = new THREE.Mesh(new THREE.CylinderGeometry(3.38, 3.82, 1.12, 8), adobeStone);
  innerPedestal.position.y = 0.84;
  innerPedestal.castShadow = true;
  innerPedestal.receiveShadow = true;
  tw.add(innerPedestal);

  const pedCap = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.42, 0.22, 8), concreteMat);
  pedCap.position.y = 1.5;
  tw.add(pedCap);

  // Heavy circular steel base anchor flange ring + 16 hex anchor bolts
  const baseFlange = new THREE.Mesh(new THREE.CylinderGeometry(2.58, 2.72, 0.28, 24), gunmetalSteel);
  baseFlange.position.y = 1.72;
  baseFlange.castShadow = true;
  tw.add(baseFlange);

  const boltGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.16, 6);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const bolt = new THREE.Mesh(boltGeo, galvSteel);
    bolt.position.set(Math.cos(a) * 2.38, 1.9, Math.sin(a) * 2.38);
    twDetail.add(bolt);
  }

  // 8 Radial structural steel gusset fins anchoring the tubular mast into the base flange
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const gusset = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.75, 0.92), gunmetalSteel);
    gusset.position.set(Math.cos(a) * 1.92, 2.48, Math.sin(a) * 1.92);
    gusset.rotation.y = -a + Math.PI / 2;
    gusset.rotation.x = 0.24;
    gusset.castShadow = true;
    tw.add(gusset);
  }

  // Lower steel hydraulic catch-bumper platform (y = 3.44m, cleanly below gondola boarding stop yL = 4.4m)
  const catchDeck = new THREE.Mesh(new THREE.CylinderGeometry(3.52, 3.7, 0.26, 24), gunmetalSteel);
  catchDeck.position.y = 3.46;
  catchDeck.castShadow = true;
  catchDeck.receiveShadow = true;
  tw.add(catchDeck);

  const catchRim = new THREE.Mesh(new THREE.TorusGeometry(3.54, 0.075, 6, 28), brushedBrass);
  catchRim.rotation.x = Math.PI / 2;
  catchRim.position.y = 3.58;
  tw.add(catchRim);

  // 8 Angled steel support legs bracing the catch-bumper deck down onto the octagonal plinth
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 2.25, 8), gunmetalSteel);
    leg.position.set(Math.cos(a) * 3.18, 2.38, Math.sin(a) * 3.18);
    leg.rotation.y = -a;
    leg.rotation.z = -0.14;
    leg.castShadow = true;
    tw.add(leg);
  }

  // 4 Radial Hydraulic Shock-Absorber Buffers directly beneath the gondola's structural ring (r = 3.04m)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const bx = Math.cos(a) * 3.04;
    const bz = Math.sin(a) * 3.04;
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.34, 10), darkMachinery);
    housing.position.set(bx, 3.72, bz);
    tw.add(housing);
    const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.24, 10), galvSteel);
    piston.position.set(bx, 3.94, bz);
    tw.add(piston);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.08, 10), brushedBrass);
    pad.position.set(bx, 4.06, bz);
    tw.add(pad);
  }

  // Perimeter Stainless Safety Fencing around the loading deck with wide SW entry opening for Boarding Arch
  // Boarding arch local direction is (-2.1, +4.9) => angle = atan2(4.9, -2.1) ≈ 1.976 rad
  const entryAngle = Math.atan2(4.9, -2.1);
  const fenceCount = 20;
  const fenceR = 4.62;
  const fenceOpenHalf = 0.34; // ~3.1m clear boarding gate opening aligned with the arch
  const postGeo = new THREE.CylinderGeometry(0.045, 0.055, 1.08, 6);

  const isInGateOpening = (ang: number) => {
    let diff = ang - entryAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return Math.abs(diff) < fenceOpenHalf;
  };

  for (let i = 0; i < fenceCount; i++) {
    const a0 = (i / fenceCount) * Math.PI * 2;
    const a1 = ((i + 1) / fenceCount) * Math.PI * 2;
    const midA = (a0 + a1) * 0.5;
    if (isInGateOpening(midA)) continue;

    if (!isInGateOpening(a0)) {
      const post = new THREE.Mesh(postGeo, galvSteel);
      post.position.set(Math.cos(a0) * fenceR, 0.82, Math.sin(a0) * fenceR);
      twDetail.add(post);
    }

    const x0 = Math.cos(a0) * fenceR;
    const z0 = Math.sin(a0) * fenceR;
    const x1 = Math.cos(a1) * fenceR;
    const z1 = Math.sin(a1) * fenceR;
    const segLen = Math.hypot(x1 - x0, z1 - z0);
    const segYaw = Math.atan2(x1 - x0, z1 - z0);
    for (const ry of [0.68, 1.24]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, segLen), galvSteel);
      rail.position.set((x0 + x1) * 0.5, ry, (z0 + z1) * 0.5);
      rail.rotation.y = segYaw;
      twDetail.add(rail);
    }
  }

  // Pneumatic brass-trimmed boarding gate pillars flanking the SW entry opening
  for (const side of [-1, 1]) {
    const ga = entryAngle + side * fenceOpenHalf;
    const gp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.38, 0.24), maroonSteel);
    gp.position.set(Math.cos(ga) * fenceR, 0.96, Math.sin(ga) * fenceR);
    gp.rotation.y = -ga;
    tw.add(gp);
    const gCap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.3), brushedBrass);
    gCap.position.set(Math.cos(ga) * fenceR, 1.68, Math.sin(ga) * fenceR);
    gCap.rotation.y = -ga;
    tw.add(gCap);
  }

  // Curved Steel-and-Brass Gondola Boarding Stairway & Elevated Loading Catwalk (r = 4.28m, clears 3.63m gondola sweep!)
  // Climbs smoothly from SW Boarding Arch opening (angle = 2.02, y = 0.28m) around the South rim to y = 3.55m
  const stairR = 4.26;
  const stairSteps = 12;
  const stairStartA = 2.02;
  const stairEndA = 0.96;
  const stairY0 = 0.32;
  const stairY1 = 3.54;
  for (let s = 0; s < stairSteps; s++) {
    const u = s / (stairSteps - 1);
    const a = THREE.MathUtils.lerp(stairStartA, stairEndA, u);
    const sy = THREE.MathUtils.lerp(stairY0, stairY1, u);
    const tread = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.12, 0.44), gunmetalSteel);
    tread.position.set(Math.cos(a) * stairR, sy, Math.sin(a) * stairR);
    tread.rotation.y = -a;
    tread.castShadow = true;
    tread.receiveShadow = true;
    tw.add(tread);

    // Outer brass safety baluster & handrail segment
    if (s % 2 === 0 || s === stairSteps - 1) {
      const postH = sy - 0.16;
      const sup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, Math.max(0.25, postH), 6), gunmetalSteel);
      sup.position.set(Math.cos(a) * (stairR + 0.36), 0.16 + postH * 0.5, Math.sin(a) * (stairR + 0.36));
      tw.add(sup);
      const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.035, 0.96, 6), brushedBrass);
      bal.position.set(Math.cos(a) * (stairR + 0.36), sy + 0.52, Math.sin(a) * (stairR + 0.36));
      tw.add(bal);
    }
  }
  // Curved outer handrail bar following stair incline
  for (let s = 0; s < stairSteps - 1; s++) {
    const u0 = s / (stairSteps - 1);
    const u1 = (s + 1) / (stairSteps - 1);
    const a0 = THREE.MathUtils.lerp(stairStartA, stairEndA, u0);
    const a1 = THREE.MathUtils.lerp(stairStartA, stairEndA, u1);
    const p0 = new THREE.Vector3(Math.cos(a0) * (stairR + 0.36), THREE.MathUtils.lerp(stairY0, stairY1, u0) + 0.98, Math.sin(a0) * (stairR + 0.36));
    const p1 = new THREE.Vector3(Math.cos(a1) * (stairR + 0.36), THREE.MathUtils.lerp(stairY0, stairY1, u1) + 0.98, Math.sin(a1) * (stairR + 0.36));
    const dir = new THREE.Vector3().subVectors(p1, p0);
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, dir.length() + 0.04, 6), brushedBrass);
    rail.position.lerpVectors(p0, p1, 0.5);
    rail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    tw.add(rail);
  }
  // Elevated Gondola Boarding Catwalk Landing (angle = 0.96 -> 0.52 at y = 3.55m, level with catchDeck)
  for (let l = 0; l < 4; l++) {
    const a = THREE.MathUtils.lerp(0.92, 0.54, l / 3);
    const deckSeg = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.62), gunmetalSteel);
    deckSeg.position.set(Math.cos(a) * stairR, stairY1, Math.sin(a) * stairR);
    deckSeg.rotation.y = -a;
    deckSeg.receiveShadow = true;
    tw.add(deckSeg);
    if (l === 0 || l === 3) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, stairY1 - 0.16, 7), gunmetalSteel);
      col.position.set(Math.cos(a) * (stairR + 0.34), 0.16 + (stairY1 - 0.16) * 0.5, Math.sin(a) * (stairR + 0.34));
      tw.add(col);
      const railPost = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.035, 0.96, 6), brushedBrass);
      railPost.position.set(Math.cos(a) * (stairR + 0.34), stairY1 + 0.52, Math.sin(a) * (stairR + 0.34));
      tw.add(railPost);
    }
  }

  // Rear-East Ride Operator Control Booth & Electrical/Hydraulic Cabinet (cleanly clear of gondola sweep & SW queue)
  const opsGroup = new THREE.Group();
  opsGroup.position.set(4.55, 0, -2.55);
  opsGroup.rotation.y = Math.atan2(-4.55, 2.55); // Faces inward toward the drop tower

  const opsPad = new THREE.Mesh(new THREE.BoxGeometry(3.62, 0.46, 2.0), concreteMat);
  opsPad.position.set(0.52, 0.08, 0);
  opsPad.receiveShadow = true;
  opsGroup.add(opsPad);

  const opsLower = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.08, 1.55), maroonSteel);
  opsLower.position.set(0, 0.85, 0);
  opsLower.castShadow = true;
  opsGroup.add(opsLower);

  const opsGlass = new THREE.Mesh(new THREE.BoxGeometry(1.92, 1.05, 1.42), glassBoothMat);
  opsGlass.position.set(0, 1.9, 0);
  opsGroup.add(opsGlass);

  // Corner window mullions
  for (const mx of [-0.94, 0.94]) {
    for (const mz of [-0.68, 0.68]) {
      const mul = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.12, 0.12), gunmetalSteel);
      mul.position.set(mx, 1.9, mz);
      opsGroup.add(mul);
    }
  }

  // Interior operator console desk with subtle illuminated control panel
  const consoleDesk = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.34, 0.52), darkMachinery);
  consoleDesk.position.set(0, 1.42, 0.32);
  opsGroup.add(consoleDesk);
  const consoleGlow = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.08, 0.24),
    new THREE.MeshBasicMaterial({ color: 0x62f5b4 })
  );
  consoleGlow.position.set(0, 1.61, 0.34);
  opsGroup.add(consoleGlow);

  // Level cantilevered steel awning roof (zero tilt!)
  const opsRoof = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.22, 2.02), gunmetalSteel);
  opsRoof.position.set(0, 2.54, 0.08);
  opsRoof.castShadow = true;
  opsGroup.add(opsRoof);
  const opsTrim = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.08, 2.08), brushedBrass);
  opsTrim.position.set(0, 2.66, 0.08);
  opsGroup.add(opsTrim);

  // Adjacent hydraulic/VFD power drive cabinet
  const vfdCab = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.72, 0.9), gunmetalSteel);
  vfdCab.position.set(1.62, 1.14, -0.2);
  vfdCab.castShadow = true;
  opsGroup.add(vfdCab);
  const vfdCap = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.1, 0.96), darkMachinery);
  vfdCap.position.set(1.62, 2.02, -0.2);
  opsGroup.add(vfdCap);
  tw.add(opsGroup);

  /* =========================================================================
     2. TUBULAR STEEL GYRO-DROP MAST, INTEGRATED LED LIGHTING, GUIDE TRACKS & BRAKE FINS
     ========================================================================= */
  // Tapered heavy steel base transition cone (y = 1.8..4.4m)
  const mastBaseCone = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.72, 2.65, 24), mastSteel);
  mastBaseCone.position.y = 3.12;
  mastBaseCone.castShadow = true;
  tw.add(mastBaseCone);

  // Main cylindrical tubular steel mast (y = 4.4..34.75m, r = 1.38m) with illuminated filigree seams
  const mastTube = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.38, 30.35, 24), mastSteel);
  mastTube.position.y = 19.575;
  mastTube.castShadow = true;
  mastTube.receiveShadow = true;
  tw.add(mastTube);

  // 7 Bolted Structural Drum Flange Rings + Glowing Warm-Gold LED Accent Bands (every 4.5m)
  const flangeBoltGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.14, 5);
  for (let fi = 0; fi < 7; fi++) {
    const fy = 5.2 + fi * 4.5;
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(1.47, 1.47, 0.2, 24), gunmetalSteel);
    flange.position.y = fy;
    tw.add(flange);
    const brassRing = new THREE.Mesh(new THREE.TorusGeometry(1.47, 0.034, 6, 24), brushedBrass);
    brassRing.rotation.x = Math.PI / 2;
    brassRing.position.y = fy + 0.07;
    tw.add(brassRing);
    // Bold warm-gold LED light band ringing each structural drum joint
    const ledRing = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.062, 8, 28), mastLedMat);
    ledRing.rotation.x = Math.PI / 2;
    ledRing.position.y = fy - 0.04;
    tw.add(ledRing);

    // Flange perimeter bolts (Eco LOD)
    for (let bi = 0; bi < 12; bi++) {
      const ba = (bi / 12) * Math.PI * 2 + 0.13;
      const fb = new THREE.Mesh(flangeBoltGeo, galvSteel);
      fb.position.set(Math.cos(ba) * 1.44, fy + 0.12, Math.sin(ba) * 1.44);
      twDetail.add(fb);
    }
  }

  // Lower catch-deck glowing under-rim LED ring
  const catchLedRing = new THREE.Mesh(new THREE.TorusGeometry(3.55, 0.055, 6, 28), mastLedMat);
  catchLedRing.rotation.x = Math.PI / 2;
  catchLedRing.position.y = 3.42;
  tw.add(catchLedRing);

  // 4 Bold Intercardinal Vertical Warm-Gold Architectural LED Light Channels up the tubular steel body
  for (let li = 0; li < 4; li++) {
    const la = (li / 4) * Math.PI * 2 + Math.PI / 4;
    const ledGroup = new THREE.Group();
    ledGroup.rotation.y = la;

    // Upper shaft wide vertical LED light bar (y = 13.7..34.4m, cleanly above copper brake fins)
    const upperHousing = new THREE.Mesh(new THREE.BoxGeometry(0.07, 20.7, 0.3), darkMachinery);
    upperHousing.position.set(1.39, 24.05, 0);
    ledGroup.add(upperHousing);
    const upperStrip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 20.6, 0.21), mastLedMat);
    upperStrip.position.set(1.435, 24.05, 0);
    ledGroup.add(upperStrip);

    // Lower brake-zone twin flanking LED light bars hugging either side of the brake backing spine
    for (const lz of [-0.25, 0.25]) {
      const lowerStrip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 8.9, 0.11), mastLedMat);
      lowerStrip.position.set(1.42, 9.0, lz);
      ledGroup.add(lowerStrip);
    }

    tw.add(ledGroup);
  }

  // 8 Full-Height Vertical Warm-Gold Accent LED Strips flanking all 4 cardinal guide rails (360° visibility)
  for (let qi = 0; qi < 4; qi++) {
    const qa = (qi / 4) * Math.PI * 2;
    const railLedGroup = new THREE.Group();
    railLedGroup.rotation.y = qa;
    for (const rz of [-0.35, 0.35]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 29.8, 0.08), mastLedMat);
      strip.position.set(1.41, 19.5, rz);
      railLedGroup.add(strip);
    }
    tw.add(railLedGroup);
  }

  // 360° warm architectural shaft wash lights & atmospheric glow halos along the entire body
  const lowerShaftLight = new THREE.PointLight(0xffcf6e, 24.0, 34, 0.6);
  lowerShaftLight.position.set(0, 12.0, 4.2);
  tw.add(lowerShaftLight);

  const upperShaftLight = new THREE.PointLight(0xffcf6e, 24.0, 34, 0.6);
  upperShaftLight.position.set(0, 24.5, 4.2);
  tw.add(upperShaftLight);

  const rearShaftLight = new THREE.PointLight(0xffcf6e, 20.0, 34, 0.6);
  rearShaftLight.position.set(0, 18.0, -4.2);
  tw.add(rearShaftLight);

  for (const gy of [7.5, 13.5, 19.5, 25.5, 31.5]) {
    glow(tw, 0, gy, 0, 9.8, gGold);
  }

  // 4 Cardinal Twin Vertical Steel Guide Tracks (y = 3.6..34.5m, max radius = 1.62m)
  const railHeight = 30.9;
  const railCenterY = 3.6 + railHeight * 0.5;
  for (let qi = 0; qi < 4; qi++) {
    const qa = (qi / 4) * Math.PI * 2;
    const qGroup = new THREE.Group();
    qGroup.rotation.y = qa;

    // Central steel I-beam spine
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.18, railHeight, 0.16), gunmetalSteel);
    spine.position.set(1.45, railCenterY, 0);
    qGroup.add(spine);

    // Twin precision galvanized running rails
    for (const tz of [-0.2, 0.2]) {
      const trackRail = new THREE.Mesh(new THREE.BoxGeometry(0.11, railHeight, 0.09), galvSteel);
      trackRail.position.set(1.56, railCenterY, tz);
      qGroup.add(trackRail);
    }

    // Standoff mounting brackets every 2.6m (Eco LOD)
    for (let by = 4.8; by <= 33.6; by += 2.6) {
      const brk = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.52), gunmetalSteel);
      brk.position.set(Math.cos(qa) * 1.46, by, -Math.sin(qa) * 1.46);
      brk.rotation.y = qa;
      twDetail.add(brk);
    }

    tw.add(qGroup);
  }

  // 4 Intercardinal Copper Eddy-Current Magnetic Brake Fin Arrays (y = 4.6..13.2m)
  const brakeH = 8.6;
  const brakeCenterY = 4.6 + brakeH * 0.5;
  for (let bi = 0; bi < 4; bi++) {
    const ba = (bi / 4) * Math.PI * 2 + Math.PI / 4;
    const bGroup = new THREE.Group();
    bGroup.rotation.y = ba;

    // Steel backing spine
    const bSpine = new THREE.Mesh(new THREE.BoxGeometry(0.16, brakeH + 0.3, 0.34), gunmetalSteel);
    bSpine.position.set(1.46, brakeCenterY, 0);
    bGroup.add(bSpine);

    // Twin closely-spaced vertical copper eddy-current brake blades projecting to r = 1.92m
    for (const bz of [-0.075, 0.075]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.42, brakeH, 0.042), copperBrakeMat);
      fin.position.set(1.72, brakeCenterY, bz);
      fin.castShadow = true;
      bGroup.add(fin);

      // Chamfered upper entry taper on each brake blade (y = 13.2..13.55m)
      const taper = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.38, 0.04), copperBrakeMat);
      taper.position.set(1.64, 13.36, bz);
      taper.rotation.z = 0.38;
      bGroup.add(taper);
    }

    // Horizontal clamp collars along brake array (Eco LOD)
    const clampDetail = new THREE.Group();
    clampDetail.rotation.y = ba;
    for (let cy = 5.2; cy <= 12.8; cy += 1.5) {
      const cl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.42), darkMachinery);
      cl.position.set(1.48, cy, 0);
      clampDetail.add(cl);
    }
    twDetail.add(clampDetail);

    tw.add(bGroup);
  }

  // Recessed Rear Maintenance Access Ladder (Eco LOD, flush against mast at r = 1.48m, clear of inner carriage r = 1.78m)
  const ladderAngle = -Math.PI / 2 + 0.34;
  const ladderGroup = new THREE.Group();
  ladderGroup.rotation.y = ladderAngle;
  for (const lz of [-0.18, 0.18]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 30.8, 5), galvSteel);
    rail.position.set(1.48, 19.2, lz);
    ladderGroup.add(rail);
  }
  const rungGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.36, 4);
  rungGeo.rotateX(Math.PI / 2);
  for (let ry = 4.2; ry <= 34.4; ry += 0.55) {
    const rung = new THREE.Mesh(rungGeo, galvSteel);
    rung.position.set(1.48, ry, 0);
    ladderGroup.add(rung);
  }
  twDetail.add(ladderGroup);

  /* =========================================================================
     3. MACHINERY SHEAVE HOUSE, SERVICE CATWALK & VERTICAL GOLDEN KEY SPIRE
     ========================================================================= */
  // Circular Cantilevered Steel Maintenance Catwalk (y = 34.65m, safely above summit catchCar 33.88m)
  const catwalkY = 34.65;
  const catwalkDeck = new THREE.Mesh(new THREE.CylinderGeometry(2.74, 2.66, 0.24, 24), gunmetalSteel);
  catwalkDeck.position.y = catwalkY;
  catwalkDeck.castShadow = true;
  tw.add(catwalkDeck);

  const catwalkTrim = new THREE.Mesh(new THREE.TorusGeometry(2.74, 0.06, 6, 28), brushedBrass);
  catwalkTrim.rotation.x = Math.PI / 2;
  catwalkTrim.position.y = catwalkY + 0.11;
  tw.add(catwalkTrim);

  // Glowing LED rim beneath the service catwalk
  const catwalkLed = new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.05, 6, 28), mastLedMat);
  catwalkLed.rotation.x = Math.PI / 2;
  catwalkLed.position.y = catwalkY - 0.06;
  tw.add(catwalkLed);

  // Compact under-catwalk radial structural brackets (y = 34.26..34.60m, cleanly clear of catchCar)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 1.15), gunmetalSteel);
    br.position.set(Math.cos(a) * 1.98, catwalkY - 0.2, Math.sin(a) * 1.98);
    br.rotation.y = -a + Math.PI / 2;
    tw.add(br);
  }

  // Perimeter service catwalk safety railing (Eco LOD)
  const catRailR = 2.68;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 1.02, 5), galvSteel);
    p.position.set(Math.cos(a) * catRailR, catwalkY + 0.62, Math.sin(a) * catRailR);
    twDetail.add(p);
  }
  for (const ry of [catwalkY + 0.64, catwalkY + 1.1]) {
    const ringRail = new THREE.Mesh(new THREE.TorusGeometry(catRailR, 0.036, 5, 24), galvSteel);
    ringRail.rotation.x = Math.PI / 2;
    ringRail.position.y = ry;
    twDetail.add(ringRail);
  }

  // Cylindrical Hoist Machinery Drum House (y = 34.77..36.68m) — illuminated to match the mast body
  const motorHouse = new THREE.Mesh(new THREE.CylinderGeometry(1.94, 2.02, 1.9, 24), mastSteel);
  motorHouse.position.y = 35.72;
  motorHouse.castShadow = true;
  tw.add(motorHouse);

  const motorBaseBand = new THREE.Mesh(new THREE.TorusGeometry(2.04, 0.075, 6, 24), brushedBrass);
  motorBaseBand.rotation.x = Math.PI / 2;
  motorBaseBand.position.y = 34.86;
  tw.add(motorBaseBand);

  const motorCornice = new THREE.Mesh(new THREE.CylinderGeometry(2.14, 2.0, 0.24, 24), brushedBrass);
  motorCornice.position.y = 36.64;
  tw.add(motorCornice);

  const motorTopLed = new THREE.Mesh(new THREE.TorusGeometry(2.06, 0.055, 6, 28), mastLedMat);
  motorTopLed.rotation.x = Math.PI / 2;
  motorTopLed.position.y = 36.48;
  tw.add(motorTopLed);

  // Louvered motor ventilation panels around machinery drum (Eco LOD)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const louver = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.12, 0.92), darkMachinery);
    louver.position.set(Math.cos(a) * 1.98, 35.75, Math.sin(a) * 1.98);
    louver.rotation.y = -a;
    twDetail.add(louver);
  }

  // 4 Visible Overhead Cable Sheave Wheels (Pulleys) aligned with the 4 cardinal hoist cables (r = 1.88m)
  const sheaves: THREE.Mesh[] = [];
  const sheaveGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.16, 16);
  sheaveGeo.rotateX(Math.PI / 2); // Wheel axle along local Z so rotation.z spins wheel in XY radial plane
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const shHousing = new THREE.Group();
    shHousing.rotation.y = a;

    // Steel clevis hood projecting over the cable line
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.56, 0.42), gunmetalSteel);
    hood.position.set(1.98, GINTONG_SUSI_SHEAVE_Y + 0.34, 0);
    shHousing.add(hood);

    // Grooved pulley wheel (centered at r = 1.88m + 0.38m = 2.26m so inner tangent drops straight down at r = 1.88m!)
    const wheel = new THREE.Mesh(sheaveGeo, galvSteel);
    wheel.position.set(2.26, GINTONG_SUSI_SHEAVE_Y, 0);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 10), brushedBrass);
    hub.rotation.x = Math.PI / 2;
    wheel.add(hub);
    shHousing.add(wheel);
    sheaves.push(wheel);

    tw.add(shHousing);
  }

  // --- SINGLE UPRIGHT GOLDEN SKELETON KEY CROWN ("GINTONG SUSI", y = 36.70..44.45m) ---
  // One bold, unmistakable classic antique skeleton key anchored axially into the steel masthead:
  // ornate openwork clover bow on top, clean bare golden cylindrical barrel, and classic one-sided
  // stepped & notched skeleton-key teeth braced cleanly onto the machinery house pedestal.
  const spire = new THREE.Group();
  // Orient key profile to face cleanly down the main park axis toward Sunrise Hub & Welcome Arch
  spire.rotation.y = -0.32;

  // Stepped octagonal masthead pedestal & socket collar grounding the key barrel onto the machinery roof
  const spBase = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.54, 0.48, 8), maroonSteel);
  spBase.position.y = 36.98;
  spBase.castShadow = true;
  spire.add(spBase);

  const spLedRing = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.04, 6, 24), mastLedMat);
  spLedRing.rotation.x = Math.PI / 2;
  spLedRing.position.y = 37.0;
  spire.add(spLedRing);

  const spCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.98, 0.3, 8), brushedBrass);
  spCollar.position.y = 37.36;
  spire.add(spCollar);

  // 1. Clean Bare Cylindrical Golden Key Barrel (y = 37.45..41.38m)
  const keyBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 3.94, 14), spireGold);
  keyBarrel.position.y = 39.42;
  keyBarrel.castShadow = true;
  spire.add(keyBarrel);

  // Classic turned-brass collar rings framing the key base, bit transition, and bow neck
  for (const [ry, rr] of [
    [37.68, 0.35],
    [39.92, 0.32],
    [41.06, 0.34],
  ]) {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.075, 8, 18), spireGold);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = ry;
    spire.add(collar);
  }

  // 2. Classic One-Sided Stepped & Notched Skeleton-Key Bit / Teeth (projecting cleanly to +X, y = 38.05..39.62m)
  // Upper stepped horizontal tooth bar
  const topToothBar = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.28, 0.26), spireGold);
  topToothBar.position.set(0.96, 39.48, 0);
  topToothBar.castShadow = true;
  spire.add(topToothBar);

  // Lower stepped horizontal tooth bar
  const botToothBar = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.26, 0.26), spireGold);
  botToothBar.position.set(0.88, 38.18, 0);
  botToothBar.castShadow = true;
  spire.add(botToothBar);

  // Interior vertical ward bridge (creates crisp open rectangular keyhole slot beside the shaft)
  const wardBridge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.3, 0.24), spireGold);
  wardBridge.position.set(0.9, 38.83, 0);
  spire.add(wardBridge);

  // Outer stepped upper & lower prongs (leaving classic open central notch cutout between them)
  const upperProng = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.52, 0.26), spireGold);
  upperProng.position.set(1.6, 39.22, 0);
  spire.add(upperProng);

  const lowerProng = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.44, 0.26), spireGold);
  lowerProng.position.set(1.44, 38.4, 0);
  spire.add(lowerProng);

  // Discreet structural brass gusset strut bracing the key bit cleanly down onto the pedestal collar
  const bitBrace = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 1.12, 6), brushedBrass);
  bitBrace.position.set(1.06, 37.62, 0);
  bitBrace.rotation.z = -0.68;
  spire.add(bitBrace);

  // 3. Ornate Antique Clover / Trefoil Openwork Key Bow (Handle) crowning the top (y = 41.22..43.86m)
  const bowCenterY = 42.32;
  const mainBow = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.18, 12, 28), spireGold);
  mainBow.position.set(0, bowCenterY, 0);
  mainBow.castShadow = true;
  spire.add(mainBow);

  for (const lx of [-0.86, 0.86]) {
    const sideLobe = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.13, 10, 20), spireGold);
    sideLobe.position.set(lx, bowCenterY + 0.26, 0);
    spire.add(sideLobe);
  }
  const topLobe = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.13, 10, 20), spireGold);
  topLobe.position.set(0, bowCenterY + 0.94, 0);
  spire.add(topLobe);

  // Discreet slender lightning arrestor tip & aviation obstruction beacon at the very apex
  const lightningRod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.048, 0.62, 8), galvSteel);
  lightningRod.position.set(0, 44.14, 0);
  spire.add(lightningRod);

  const aviationBulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), beaconRedMat);
  aviationBulb.position.set(0, 44.48, 0);
  spire.add(aviationBulb);

  tw.add(spire);
  addDetail(tw, twDetail);

  // Calibrated beacons framing the single Golden Key bow, teeth, and neck (pulsed by RidePhysicsSystem)
  const beacons: THREE.Sprite[] = [
    glow(spire, 0, bowCenterY, 0.34, 10.0, gGold),
    glow(spire, 1.1, 38.85, 0.32, 7.6, gGold),
    glow(spire, 0, 40.35, 0.32, 6.4, gGold),
  ];

  const summitLight = new THREE.PointLight(0xffd275, 24.0, 46, 0.55);
  summitLight.position.set(0, 41.2, 3.2);
  tw.add(summitLight);

  /* =========================================================================
     4. SPLIT TWO-PART GYRO-DROP GONDOLA (Non-rotating Inner Carriage + Rotating 12-Seat Ring)
     ========================================================================= */
  // A. Non-Rotating Inner Guide Carriage (rides the 4 cardinal steel guide rails & copper brake fins)
  const innerCarriage = new THREE.Group();
  innerCarriage.name = 'GintongSusiInnerCarriage';
  innerCarriage.position.y = GINTONG_SUSI_BOARD_Y;

  // Inner cylindrical gunmetal hub sleeve surrounding the tubular mast (r = 1.76..2.22m)
  const innerSleeve = new THREE.Mesh(new THREE.CylinderGeometry(2.24, 2.24, 0.92, 24, 1, true), gunmetalSteel);
  innerCarriage.add(innerSleeve);
  const innerTopRim = new THREE.Mesh(new THREE.TorusGeometry(2.04, 0.16, 8, 24), gunmetalSteel);
  innerTopRim.rotation.x = Math.PI / 2;
  innerTopRim.position.y = 0.44;
  innerCarriage.add(innerTopRim);
  const innerBotRim = new THREE.Mesh(new THREE.TorusGeometry(2.04, 0.16, 8, 24), gunmetalSteel);
  innerBotRim.rotation.x = Math.PI / 2;
  innerBotRim.position.y = -0.44;
  innerCarriage.add(innerBotRim);

  // Brushed-steel slewing bearing ring interfacing with the rotating outer seat chassis
  const slewBearing = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.11, 8, 28), galvSteel);
  slewBearing.rotation.x = Math.PI / 2;
  innerCarriage.add(slewBearing);

  // 4 Cardinal Guide-Bogie Roller Arms gripping the 4 vertical steel guide tracks
  for (let qi = 0; qi < 4; qi++) {
    const qa = (qi / 4) * Math.PI * 2;
    const bogie = new THREE.Group();
    bogie.rotation.y = qa;

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.88, 0.34), darkMachinery);
    arm.position.set(1.82, 0, 0);
    bogie.add(arm);

    for (const ry of [-0.34, 0.34]) {
      for (const rz of [-0.2, 0.2]) {
        const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10), brushedBrass);
        roller.rotation.x = Math.PI / 2;
        roller.position.set(1.61, ry, rz);
        bogie.add(roller);
      }
    }
    innerCarriage.add(bogie);
  }

  // 4 Intercardinal Magnetic Brake Caliper Housings aligned directly with the 4 copper brake fin blades
  for (let bi = 0; bi < 4; bi++) {
    const ba = (bi / 4) * Math.PI * 2 + Math.PI / 4;
    const caliper = new THREE.Group();
    caliper.rotation.y = ba;

    // U-shaped permanent-magnet caliper cheeks straddling the twin copper fins at r = 1.72..1.98m
    for (const cz of [-0.19, 0.19]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.86, 0.09), darkMachinery);
      cheek.position.set(1.86, -0.06, cz);
      caliper.add(cheek);
    }
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.88, 0.46), gunmetalSteel);
    yoke.position.set(2.08, -0.06, 0);
    caliper.add(yoke);
    innerCarriage.add(caliper);
  }

  tw.add(innerCarriage);

  // B. Rotating Outer 12-Seat Panoramic Ring (preserves exact seat radius 3.32m & POV camera local (0, 0.26, 3.78))
  const gond = new THREE.Group();
  gond.name = 'GintongSusiGondola';
  gond.position.y = GINTONG_SUSI_BOARD_Y;

  // Inner rotating slewing ring collar (r = 2.38m)
  const gInnerCollar = new THREE.Mesh(new THREE.TorusGeometry(2.38, 0.12, 8, 24), brushedBrass);
  gInnerCollar.rotation.x = Math.PI / 2;
  gond.add(gInnerCollar);

  // Main structural maroon-steel circular frame ring (r = 3.08m)
  const gMainRing = new THREE.Mesh(new THREE.TorusGeometry(3.08, 0.3, 10, 28), sMar);
  gMainRing.rotation.x = Math.PI / 2;
  gMainRing.castShadow = true;
  gond.add(gMainRing);

  // Outer brushed-gold structural bumper rail (r = 3.44m)
  const gOuterRail = new THREE.Mesh(new THREE.TorusGeometry(3.44, 0.1, 6, 28), brushedBrass);
  gOuterRail.rotation.x = Math.PI / 2;
  gOuterRail.position.y = -0.14;
  gond.add(gOuterRail);

  // 12 Radial steel outrigger arms + sculpted seats + brushed-steel OTSR harnesses
  const gondSeats = new THREE.Group();
  for (let si = 0; si < 12; si++) {
    const sa = (si / 12) * Math.PI * 2;

    // Radial structural steel outrigger connecting slewing collar (2.38m) to main ring (3.10m)
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.22, 0.16), gunmetalSteel);
    arm.position.set(Math.cos(sa) * 2.74, -0.06, Math.sin(sa) * 2.74);
    arm.rotation.y = -sa;
    gond.add(arm);

    const seat = new THREE.Group();
    seat.position.set(Math.cos(sa) * 3.32, -0.08, Math.sin(sa) * 3.32);
    seat.rotation.y = -sa + Math.PI / 2;

    // Fiberglass contoured bucket seat back & headrest
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.84, 0.14), sMar);
    back.position.set(0, 0.26, -0.14);
    seat.add(back);

    const headRest = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.16), darkMachinery);
    headRest.position.set(0, 0.62, -0.1);
    seat.add(headRest);

    // Seat cushion pan + side bolsters
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.46), sMar);
    cushion.position.set(0, -0.12, 0.08);
    seat.add(cushion);

    // Brushed-steel Over-The-Shoulder Hydraulic Restraint Harness (OTSR)
    const harnessArch = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 6, 12, Math.PI), galvSteel);
    harnessArch.position.set(0, 0.48, 0.05);
    harnessArch.rotation.x = 0.56;
    seat.add(harnessArch);

    for (const hx of [-0.22, 0.22]) {
      const shoulderPad = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.34, 6), brushedBrass);
      shoulderPad.position.set(hx, 0.28, 0.13);
      shoulderPad.rotation.x = 0.28;
      seat.add(shoulderPad);
    }

    gondSeats.add(seat);
  }
  addDetail(gond, gondSeats);
  glow(gond, 0, -0.25, 0, 7.6, gGold);
  tw.add(gond);

  /* =========================================================================
     5. ANIMATED STEEL HOIST CATCH-CAR & 4 DYNAMIC HOIST CABLES
     ========================================================================= */
  const catchCar = new THREE.Group();
  catchCar.name = 'GintongSusiCatchCar';
  catchCar.position.y = GINTONG_SUSI_BOARD_Y + GINTONG_SUSI_CATCH_OFFSET;

  // Main structural catch-car steel yoke ring (r = 1.82..2.22m, height 0.52m)
  const ccBody = new THREE.Mesh(new THREE.TorusGeometry(2.02, 0.22, 8, 24), gunmetalSteel);
  ccBody.rotation.x = Math.PI / 2;
  ccBody.castShadow = true;
  catchCar.add(ccBody);

  const ccTrim = new THREE.Mesh(new THREE.TorusGeometry(2.24, 0.06, 6, 24), brushedBrass);
  ccTrim.rotation.x = Math.PI / 2;
  catchCar.add(ccTrim);

  // 4 Cardinal guide shoes, bottom mechanical latch hooks, and top cable clevis shackles
  for (let qi = 0; qi < 4; qi++) {
    const qa = (qi / 4) * Math.PI * 2;
    const cArm = new THREE.Group();
    cArm.rotation.y = qa;

    // Guide shoe riding the cardinal track
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.54, 0.34), darkMachinery);
    shoe.position.set(1.76, 0, 0);
    cArm.add(shoe);

    // Top cable clevis shackle aligned precisely at r = 1.88m
    const clevis = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 0.18), galvSteel);
    clevis.position.set(1.88, 0.3, 0);
    cArm.add(clevis);

    // Bottom pneumatic release latch hook engaging innerCarriage
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 0.2), brushedBrass);
    latch.position.set(2.04, -0.32, 0);
    cArm.add(latch);

    catchCar.add(cArm);
  }
  glow(catchCar, 0, 0.15, 0, 3.8, gCyan, true);
  tw.add(catchCar);

  // 4 Dynamically Scaled Wire-Rope Steel Hoist Cables (unit-height cylinders scaled cleanly every frame)
  const cables: THREE.Mesh[] = [];
  const unitCableGeo = new THREE.CylinderGeometry(0.042, 0.042, 1.0, 6);
  const initBotY = catchCar.position.y + 0.32;
  const initLen = Math.max(0.2, GINTONG_SUSI_SHEAVE_Y - initBotY);
  for (let qi = 0; qi < 4; qi++) {
    const qa = (qi / 4) * Math.PI * 2;
    const cable = new THREE.Mesh(unitCableGeo, cableSteelMat);
    cable.position.set(Math.cos(qa) * 1.88, (GINTONG_SUSI_SHEAVE_Y + initBotY) * 0.5, -Math.sin(qa) * 1.88);
    cable.scale.set(1, initLen, 1);
    tw.add(cable);
    cables.push(cable);
  }

  scene.add(tw);

  return {
    root: tw,
    gond,
    innerCarriage,
    catchCar,
    cables,
    sheaves,
    beacons,
    sheaveY: GINTONG_SUSI_SHEAVE_Y,
    catchCarOffset: GINTONG_SUSI_CATCH_OFFSET,
  };
}
