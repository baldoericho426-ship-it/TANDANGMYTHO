import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CoasterFrames, mkTex, sampleFrame } from './texturesAndShaders';
import { markDynamicSubtree } from './SceneOptimizer';
import { ParkCollisionWorld } from './CollisionSystem';

export interface BakunawaBuildContext {
  parent: THREE.Group;
  frames: CoasterFrames;
  railHalfW: number;
  spineDrop: number;
  uStart: number;
  uEnd: number;
  groundY: (x: number, z: number) => number;
  addGlow: (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    s: number,
    mat?: THREE.SpriteMaterial,
    opt?: boolean
  ) => THREE.Sprite;
  addDetail: (parent: THREE.Object3D, child: THREE.Object3D) => void;
  gFire: THREE.SpriteMaterial;
  gGold: THREE.SpriteMaterial;
  scaleMat: THREE.MeshStandardMaterial;
  hornMat: THREE.MeshStandardMaterial;
  basaltMat: THREE.MeshStandardMaterial;
  lavaMat: THREE.MeshStandardMaterial;
  spineMat: THREE.MeshStandardMaterial;
  supportMat: THREE.MeshStandardMaterial;
  footingMat: THREE.MeshStandardMaterial;
  timberMat: THREE.MeshStandardMaterial;
  roofMat: THREE.MeshStandardMaterial;
  collisionWorld: ParkCollisionWorld;
}

export interface BakunawaEnhancementRuntime {
  cars: THREE.Group[];
  update: (t: number, dt: number, speedNorm: number) => void;
}

function createEclipseMoonTexture(): THREE.CanvasTexture {
  return mkTex(256, 256, (ctx, w, h) => {
    const grad = ctx.createRadialGradient(w * 0.42, h * 0.38, w * 0.08, w * 0.5, h * 0.5, w * 0.55);
    grad.addColorStop(0, '#3a3c58');
    grad.addColorStop(0.55, '#1f2136');
    grad.addColorStop(1, '#10111f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle lunar craters and ancient maria basins
    const craters: [number, number, number, number][] = [
      [0.28, 0.34, 0.14, 0.32],
      [0.64, 0.28, 0.11, 0.28],
      [0.54, 0.62, 0.18, 0.35],
      [0.24, 0.68, 0.09, 0.25],
      [0.74, 0.66, 0.1, 0.24],
      [0.44, 0.44, 0.07, 0.2],
      [0.36, 0.2, 0.06, 0.22],
      [0.78, 0.42, 0.08, 0.26],
    ];
    for (const [cx, cy, r, a] of craters) {
      ctx.beginPath();
      ctx.arc(cx * w, cy * h, r * w, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(9, 10, 22, ${a})`;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(130, 138, 184, 0.22)';
      ctx.stroke();
    }

    // Subtle carved golden lunar glyphs around equator
    ctx.strokeStyle = 'rgba(255, 198, 92, 0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.stroke();
  });
}

/**
 * Builds all 4 enhancement pillars for Tilaok Laban sa Bakunawa:
 * 1. Sculpted Golden Rooster (Gintong Tandang) war-chariot train + wheel bogies + OTSR harnesses
 * 2. Track engineering hardware: lift catwalk & handrails, chain trough, magnetic brake fins, drive tires & A-frame trusses
 * 3. Glowing Eclipse Moon centerpiece framed inside the vertical loop + coiled Bakunawa sea-serpent body & tail
 * 4. Trackside loading platform with air-gates & operator booth + volcanic magma lakefront & flame braziers
 */
export function buildBakunawaEnhancements(ctx: BakunawaBuildContext): BakunawaEnhancementRuntime {
  const {
    parent,
    frames,
    railHalfW,
    spineDrop,
    uStart,
    uEnd,
    groundY,
    addGlow,
    addDetail,
    gFire,
    gGold,
    scaleMat,
    hornMat,
    basaltMat,
    lavaMat,
    spineMat,
    supportMat,
    footingMat,
    timberMat,
    roofMat,
    collisionWorld,
  } = ctx;

  // Shared high-contrast PBR materials (roughness delta >= 0.25 between lacquer, gold, matte leather, and iron)
  const crimsonLacquerM = new THREE.MeshPhysicalMaterial({
    color: 0x7d1022,
    emissive: 0x26040a,
    emissiveIntensity: 0.35,
    metalness: 0.32,
    roughness: 0.26,
    clearcoat: 0.9,
    clearcoatRoughness: 0.14,
  });
  const brushedGoldM = new THREE.MeshStandardMaterial({
    color: 0xf4c34f,
    emissive: 0x5c3606,
    emissiveIntensity: 0.32,
    metalness: 0.86,
    roughness: 0.22,
  });
  const brightGoldM = new THREE.MeshStandardMaterial({
    color: 0xffe28a,
    emissive: 0xff9a1f,
    emissiveIntensity: 0.58,
    metalness: 0.82,
    roughness: 0.2,
  });
  const darkIronM = new THREE.MeshStandardMaterial({
    color: 0x27242a,
    metalness: 0.78,
    roughness: 0.42,
  });
  const galvanizedM = new THREE.MeshStandardMaterial({
    color: 0x868a94,
    metalness: 0.58,
    roughness: 0.52,
  });
  const leatherSeatM = new THREE.MeshStandardMaterial({
    color: 0x241c20,
    metalness: 0.04,
    roughness: 0.84,
  });
  const copperFinM = new THREE.MeshStandardMaterial({
    color: 0xd97d3a,
    emissive: 0x521d06,
    emissiveIntensity: 0.35,
    metalness: 0.86,
    roughness: 0.24,
  });
  const headlampM = new THREE.MeshStandardMaterial({
    color: 0xfff8d6,
    emissive: 0xffd166,
    emissiveIntensity: 2.6,
    roughness: 0.15,
  });
  const rubyEmberM = new THREE.MeshStandardMaterial({
    color: 0xff4c1a,
    emissive: 0xff2c05,
    emissiveIntensity: 2.2,
    roughness: 0.22,
  });
  const rubberTireM = new THREE.MeshStandardMaterial({
    color: 0x1a1a1f,
    metalness: 0.08,
    roughness: 0.92,
  });

  // =========================================================================
  // PILLAR 1: SCULPTED GOLDEN ROOSTER (GINTONG TANDANG) WAR-CHARIOT TRAIN
  // =========================================================================
  const cars: THREE.Group[] = [];

  // Shared car sub-geometries (reused across all 5 cars)
  const floorGeo = new THREE.BoxGeometry(0.92, 0.14, 1.54);
  const sideWallGeo = new THREE.BoxGeometry(0.11, 0.42, 1.5);
  const frontCowlGeo = new THREE.BoxGeometry(0.9, 0.46, 0.36);
  const rearBulkGeo = new THREE.BoxGeometry(0.92, 0.48, 0.22);
  const seatPanGeo = new THREE.BoxGeometry(0.36, 0.1, 0.42);
  const seatBackGeo = new THREE.BoxGeometry(0.36, 0.54, 0.1);
  const headrestGeo = new THREE.BoxGeometry(0.28, 0.18, 0.12);
  const otsrBarGeo = new THREE.TorusGeometry(0.16, 0.032, 6, 12, Math.PI);
  const otsrLegGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.38, 6);
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.lineTo(0.76, 0.14);
  wingShape.lineTo(0.96, 0.34);
  wingShape.lineTo(0.68, 0.28);
  wingShape.lineTo(0.84, 0.46);
  wingShape.lineTo(0.32, 0.36);
  wingShape.lineTo(-0.58, 0.16);
  wingShape.lineTo(-0.62, -0.02);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  wingGeo.rotateY(Math.PI / 2);

  // Wheel bogie geometry (merged steel axle + road/up-stop/guide wheels gripping rails at x = ±0.46)
  const bogieParts: THREE.BufferGeometry[] = [];
  const axle = new THREE.BoxGeometry(railHalfW * 2 + 0.16, 0.09, 0.16);
  axle.translate(0, 0.12, 0);
  bogieParts.push(axle);
  for (const sx of [-1, 1]) {
    const carrier = new THREE.BoxGeometry(0.12, 0.24, 0.32);
    carrier.translate(sx * railHalfW, 0.04, 0);
    bogieParts.push(carrier);
    const roadWheel = new THREE.CylinderGeometry(0.085, 0.085, 0.08, 10);
    roadWheel.rotateZ(Math.PI / 2);
    roadWheel.translate(sx * railHalfW, 0.11, 0);
    bogieParts.push(roadWheel);
    const upStopWheel = new THREE.CylinderGeometry(0.062, 0.062, 0.07, 8);
    upStopWheel.rotateZ(Math.PI / 2);
    upStopWheel.translate(sx * railHalfW, -0.11, 0);
    bogieParts.push(upStopWheel);
    const guideWheel = new THREE.CylinderGeometry(0.055, 0.055, 0.065, 8);
    guideWheel.translate(sx * (railHalfW - 0.12), 0.0, 0);
    bogieParts.push(guideWheel);
  }
  const bogieGeo = mergeGeometries(bogieParts, false);
  bogieParts.forEach((g) => g.dispose());

  const couplerGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.68, 7);
  couplerGeo.rotateX(Math.PI / 2);

  for (let c = 0; c < 5; c++) {
    const car = new THREE.Group();

    // Primary chassis tub (passengers sit cleanly inside at x = ±0.21, y = 0.68, z = -0.14)
    const floor = new THREE.Mesh(floorGeo, darkIronM);
    floor.position.set(0, 0.26, 0);
    car.add(floor);

    for (const sx of [-1, 1]) {
      const wall = new THREE.Mesh(sideWallGeo, crimsonLacquerM);
      wall.position.set(sx * 0.43, 0.48, 0);
      wall.castShadow = true;
      car.add(wall);

      // Brushed-gold upper gunwale trim rail
      const gunwale = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.06, 1.54), brushedGoldM);
      gunwale.position.set(sx * 0.43, 0.7, 0);
      car.add(gunwale);

      // Swept Golden Rooster wing fairings hugging outer flanks (stays within ±0.64m clearance)
      const wing = new THREE.Mesh(wingGeo, brushedGoldM);
      wing.position.set(sx * 0.49, 0.34, -0.08);
      wing.rotation.z = -sx * 0.16;
      wing.scale.set(sx, 0.92, 0.92);
      car.add(wing);

      const wingInlay = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 1.05), crimsonLacquerM);
      wingInlay.position.set(sx * 0.535, 0.5, -0.05);
      wingInlay.rotation.z = -sx * 0.16;
      car.add(wingInlay);
    }

    const frontCowl = new THREE.Mesh(frontCowlGeo, crimsonLacquerM);
    frontCowl.position.set(0, 0.5, 0.62);
    car.add(frontCowl);

    const cowlCrest = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.07, 0.38), brushedGoldM);
    cowlCrest.position.set(0, 0.74, 0.62);
    car.add(cowlCrest);

    const rearBulk = new THREE.Mesh(rearBulkGeo, crimsonLacquerM);
    rearBulk.position.set(0, 0.52, -0.68);
    car.add(rearBulk);

    // Twin contoured bucket seats + Over-the-Shoulder Safety Restraints (aligned to ±0.21, y=0.68, z=-0.14)
    for (const sx of [-0.21, 0.21]) {
      const seatPan = new THREE.Mesh(seatPanGeo, leatherSeatM);
      seatPan.position.set(sx, 0.42, -0.08);
      car.add(seatPan);

      const seatBack = new THREE.Mesh(seatBackGeo, leatherSeatM);
      seatBack.position.set(sx, 0.72, -0.36);
      seatBack.rotation.x = -0.14;
      car.add(seatBack);

      const headrest = new THREE.Mesh(headrestGeo, brushedGoldM);
      headrest.position.set(sx, 1.02, -0.4);
      car.add(headrest);

      // OTSR U-bar harness arching cleanly over shoulders
      const otsr = new THREE.Mesh(otsrBarGeo, brushedGoldM);
      otsr.position.set(sx, 0.95, -0.2);
      otsr.rotation.x = 0.42;
      car.add(otsr);

      for (const side of [-0.14, 0.14]) {
        const leg = new THREE.Mesh(otsrLegGeo, darkIronM);
        leg.position.set(sx + side, 0.78, -0.1);
        leg.rotation.x = -0.22;
        car.add(leg);
      }
    }

    // Under-chassis front & rear 3-axis wheel bogies gripping the running rails
    if (bogieGeo) {
      for (const bz of [-0.48, 0.48]) {
        const bogie = new THREE.Mesh(bogieGeo, darkIronM);
        bogie.position.set(0, 0.0, bz);
        car.add(bogie);
      }
    }

    // Articulated steel coupler bar connecting to trailing car
    if (c < 4) {
      const coupler = new THREE.Mesh(couplerGeo, darkIronM);
      coupler.position.set(0, 0.24, -1.06);
      car.add(coupler);
      const hitchPin = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 8), brushedGoldM);
      hitchPin.position.set(0, 0.24, -1.14);
      car.add(hitchPin);
    }

    // HERO LEAD CAR (Car 0): Sculpted Golden Rooster War-Chariot Prow (stays below y=0.92 for clear Ride POV!)
    if (c === 0) {
      const prowGroup = new THREE.Group();
      prowGroup.position.set(0, 0.46, 0.8);

      // Sculpted armored rooster chest & tapered head shield
      const chest = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.76, 6), crimsonLacquerM);
      chest.rotation.x = Math.PI / 2;
      chest.scale.set(1.02, 1.0, 0.66);
      chest.position.set(0, 0.02, 0.28);
      prowGroup.add(chest);

      const helm = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), brushedGoldM);
      helm.scale.set(0.95, 0.82, 1.35);
      helm.position.set(0, 0.18, 0.48);
      prowGroup.add(helm);

      // Curved golden rooster beak (upper & lower mandible)
      const upperBeak = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.48, 6), brightGoldM);
      upperBeak.rotation.x = Math.PI / 2 + 0.16;
      upperBeak.position.set(0, 0.14, 0.9);
      prowGroup.add(upperBeak);

      const lowerBeak = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.32, 6), brushedGoldM);
      lowerBeak.rotation.x = Math.PI / 2 - 0.1;
      lowerBeak.position.set(0, 0.04, 0.82);
      prowGroup.add(lowerBeak);

      // Crimson rooster wattle tucked under beak
      for (const sx of [-0.07, 0.07]) {
        const wattle = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), rubyEmberM);
        wattle.scale.set(0.65, 1.35, 0.9);
        wattle.position.set(sx, -0.06, 0.72);
        prowGroup.add(wattle);
      }

      // 3-blade serrated crimson & gold rooster comb (low aerodynamic profile clear of POV)
      const combSpecs: [number, number, number][] = [
        [0.44, 0.34, 0.18],
        [0.32, 0.38, 0.22],
        [0.16, 0.33, 0.18],
      ];
      for (const [cz, cy, ch] of combSpecs) {
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.065, ch, 5), rubyEmberM);
        blade.scale.set(0.45, 1, 1.4);
        blade.position.set(0, cy, cz);
        blade.rotation.x = -0.28;
        prowGroup.add(blade);
      }

      // Fierce glowing golden eyes & twin forward chariot headlamps
      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), headlampM);
        eye.position.set(sx * 0.2, 0.22, 0.62);
        prowGroup.add(eye);

        const lampRing = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.12, 8), brushedGoldM);
        lampRing.rotation.x = Math.PI / 2;
        lampRing.position.set(sx * 0.34, 0.06, 0.22);
        prowGroup.add(lampRing);

        const lampLens = new THREE.Mesh(new THREE.CircleGeometry(0.068, 8), headlampM);
        lampLens.position.set(sx * 0.34, 0.06, 0.285);
        prowGroup.add(lampLens);
      }

      car.add(prowGroup);
      addGlow(car, 0, 0.56, 1.65, 3.8, gGold);
    }

    // HERO TAIL CAR (Car 4): Flared Gilded Rooster Tail-Plume Spoiler & Ember Bar
    if (c === 4) {
      for (let f = -1; f <= 1; f++) {
        const plume = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.72, 5), f === 0 ? brightGoldM : brushedGoldM);
        plume.scale.set(0.45, 1, 1.2);
        plume.position.set(f * 0.2, 0.86 - Math.abs(f) * 0.06, -0.96);
        plume.rotation.x = -0.78;
        plume.rotation.z = -f * 0.26;
        car.add(plume);
      }
      const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.08, 0.08), rubyEmberM);
      tailLight.position.set(0, 0.58, -0.81);
      car.add(tailLight);
      addGlow(car, 0, 0.58, -0.95, 2.2, gFire);
    }

    markDynamicSubtree(car);
    parent.add(car);
    cars.push(car);
  }

  // =========================================================================
  // PILLAR 2: TRACK ENGINEERING HARDWARE (CATWALK, BRAKES, TIRES, A-FRAMES)
  // =========================================================================
  const basisM = new THREE.Matrix4();
  const instM = new THREE.Matrix4();
  const pTmp = new THREE.Vector3();
  const tTmp = new THREE.Vector3();
  const uTmp = new THREE.Vector3();
  const rTmp = new THREE.Vector3();

  // 2A. Lift Hill Evacuation Catwalk & Safety Handrails (outer west flank, u in [0.022, 0.165])
  const catSteps = 54;
  const catSide = 1; // +right on northbound->southbound lift points WEST (clear of station & wings!)
  // Check actual sign of right vector on lift hill (u = 0.08):
  sampleFrame(frames, 0.08, pTmp, tTmp, uTmp, rTmp);
  // At u = 0.08, tTmp is roughly (0, +0.55, +0.83). right = up x tan = (+1, 0, 0) (East), so -right is West!
  const catSign = rTmp.x > 0 ? -1 : 1;
  const catOffset = catSign * 1.18; // center of 0.78m wide walkway -> inner edge at 0.79m (clears ±0.64m wings!)

  const treadGeo = new THREE.BoxGeometry(0.76, 0.07, 0.44);
  const treadInst = new THREE.InstancedMesh(treadGeo, galvanizedM, catSteps);
  const bracketGeo = new THREE.BoxGeometry(1.12, 0.08, 0.09);
  const bracketInst = new THREE.InstancedMesh(bracketGeo, supportMat, Math.ceil(catSteps / 3));
  const postGeo = new THREE.CylinderGeometry(0.028, 0.028, 1.05, 6);
  const postInst = new THREE.InstancedMesh(postGeo, brushedGoldM, Math.ceil(catSteps / 2));

  const railTopPts: THREE.Vector3[] = [];
  const railMidPts: THREE.Vector3[] = [];
  const stringerPts: THREE.Vector3[] = [];
  let bIdx = 0;
  let pIdx = 0;

  for (let i = 0; i < catSteps; i++) {
    const f = i / (catSteps - 1);
    const u = THREE.MathUtils.lerp(0.022, 0.162, f);
    sampleFrame(frames, u, pTmp, tTmp, uTmp, rTmp);

    // Walkway center point
    const cx = pTmp.x + rTmp.x * catOffset - uTmp.x * 0.12;
    const cy = pTmp.y + rTmp.y * catOffset - uTmp.y * 0.12;
    const cz = pTmp.z + rTmp.z * catOffset - uTmp.z * 0.12;

    // Horizontal-leveled step orientation aligned with lift yaw
    const flatFwd = new THREE.Vector3(tTmp.x, 0, tTmp.z).normalize();
    const flatUp = new THREE.Vector3(0, 1, 0);
    const flatRt = new THREE.Vector3().crossVectors(flatUp, flatFwd).normalize();
    basisM.makeBasis(flatRt, flatUp, flatFwd);
    instM.copy(basisM).setPosition(cx, cy, cz);
    treadInst.setMatrixAt(i, instM);

    // Outer handrail path points
    const outOff = catOffset + catSign * 0.36;
    const rx = pTmp.x + rTmp.x * outOff;
    const ry = pTmp.y + rTmp.y * outOff;
    const rz = pTmp.z + rTmp.z * outOff;
    railTopPts.push(new THREE.Vector3(rx, ry + 0.92, rz));
    railMidPts.push(new THREE.Vector3(rx, ry + 0.46, rz));
    stringerPts.push(new THREE.Vector3(cx, cy - 0.08, cz));

    if (i % 3 === 0 && bIdx < bracketInst.count) {
      basisM.makeBasis(rTmp, uTmp, tTmp);
      instM.copy(basisM).setPosition(
        pTmp.x + rTmp.x * (catOffset * 0.52) - uTmp.x * 0.28,
        pTmp.y + rTmp.y * (catOffset * 0.52) - uTmp.y * 0.28,
        pTmp.z + rTmp.z * (catOffset * 0.52) - uTmp.z * 0.28
      );
      bracketInst.setMatrixAt(bIdx++, instM);
    }

    if (i % 2 === 0 && pIdx < postInst.count) {
      instM.makeTranslation(rx, ry + 0.42, rz);
      postInst.setMatrixAt(pIdx++, instM);
    }
  }
  treadInst.instanceMatrix.needsUpdate = true;
  treadInst.computeBoundingSphere();
  bracketInst.count = bIdx;
  bracketInst.instanceMatrix.needsUpdate = true;
  bracketInst.computeBoundingSphere();
  postInst.count = pIdx;
  postInst.instanceMatrix.needsUpdate = true;
  postInst.computeBoundingSphere();
  parent.add(treadInst, bracketInst, postInst);

  // Continuous lift handrails & catwalk stringer beam
  parent.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railTopPts), 48, 0.032, 6, false),
      brushedGoldM
    ),
    new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railMidPts), 48, 0.024, 5, false),
      galvanizedM
    ),
    new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(stringerPts), 48, 0.075, 6, false),
      supportMat
    )
  );

  // 2B. Center Lift Chain Trough & Anti-Rollback Ratchet Rack (u in [0.012, 0.168])
  const chainPts: THREE.Vector3[] = [];
  const teethCount = 46;
  const toothInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.06, 0.12), darkIronM, teethCount);
  for (let i = 0; i < teethCount; i++) {
    const u = THREE.MathUtils.lerp(0.012, 0.168, i / (teethCount - 1));
    sampleFrame(frames, u, pTmp, tTmp, uTmp, rTmp);
    const cp = pTmp.clone().addScaledVector(uTmp, -0.05);
    chainPts.push(cp);
    basisM.makeBasis(rTmp, uTmp, tTmp);
    instM.copy(basisM).setPosition(cp.x, cp.y, cp.z);
    toothInst.setMatrixAt(i, instM);
  }
  toothInst.instanceMatrix.needsUpdate = true;
  toothInst.computeBoundingSphere();
  parent.add(
    toothInst,
    new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(chainPts), 48, 0.065, 6, false),
      galvanizedM
    )
  );

  // 2C. Copper-Bronze Magnetic Eddy-Current Brake Fins (u in [0.935, 0.970], right outside Volcanic Exit Portal)
  const brakeCount = 26;
  const finParts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.14, 0.14]) {
    const blade = new THREE.BoxGeometry(0.038, 0.19, 0.24);
    blade.translate(sx, -0.02, 0);
    finParts.push(blade);
  }
  const finBase = new THREE.BoxGeometry(0.42, 0.06, 0.24);
  finBase.translate(0, -0.13, 0);
  finParts.push(finBase);
  const finGeo = mergeGeometries(finParts, false);
  finParts.forEach((g) => g.dispose());
  if (finGeo) {
    const brakeInst = new THREE.InstancedMesh(finGeo, copperFinM, brakeCount);
    for (let i = 0; i < brakeCount; i++) {
      const u = THREE.MathUtils.lerp(0.935, 0.97, i / (brakeCount - 1));
      sampleFrame(frames, u, pTmp, tTmp, uTmp, rTmp);
      basisM.makeBasis(rTmp, uTmp, tTmp);
      instM.copy(basisM).setPosition(pTmp.x, pTmp.y, pTmp.z);
      brakeInst.setMatrixAt(i, instM);
    }
    brakeInst.instanceMatrix.needsUpdate = true;
    brakeInst.computeBoundingSphere();
    parent.add(brakeInst);
  }

  // 2D. Station Pinch-Tire Kicker Wheels (u in [0.972, 0.996]) — animated rotating tires
  const driveTires: THREE.Mesh[] = [];
  const tireGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.1, 10);
  for (let i = 0; i < 6; i++) {
    const u = THREE.MathUtils.lerp(0.974, 0.996, i / 5);
    sampleFrame(frames, u, pTmp, tTmp, uTmp, rTmp);
    const tire = new THREE.Mesh(tireGeo, rubberTireM);
    tire.position.set(pTmp.x, pTmp.y - 0.04, pTmp.z);
    markDynamicSubtree(tire);
    parent.add(tire);
    driveTires.push(tire);
  }

  // 2E. Heavy Structural A-Frame Steel Trusses anchoring Vertical Loop & High-G Valleys
  const addAFrameSupport = (
    u: number,
    splayWidth: number,
    outShift = 0,
    explicitFeet?: [[number, number], [number, number]]
  ) => {
    sampleFrame(frames, u, pTmp, tTmp, uTmp, rTmp);
    // Outward horizontal normal perpendicular to track
    const lat = new THREE.Vector3(rTmp.x, 0, rTmp.z);
    if (lat.lengthSq() < 1e-4) lat.set(0, 0, 1);
    lat.normalize();
    const topPos = pTmp.clone().addScaledVector(uTmp, -spineDrop);
    const gx = topPos.x + lat.x * outShift;
    const gz = topPos.z + lat.z * outShift;

    // Collar clamp on spine
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.42, 8), spineMat);
    collar.position.copy(topPos);
    parent.add(collar);

    const footCoords: [number, number][] = explicitFeet
      ? [explicitFeet[0], explicitFeet[1]]
      : [
          [gx - lat.x * splayWidth, gz - lat.z * splayWidth],
          [gx + lat.x * splayWidth, gz + lat.z * splayWidth],
        ];

    const legBottoms: THREE.Vector3[] = [];
    for (const [bx, bz] of footCoords) {
      const by = groundY(bx, bz);
      const bot = new THREE.Vector3(bx, by, bz);
      legBottoms.push(bot);

      const dir = new THREE.Vector3().subVectors(topPos, bot);
      const len = dir.length();
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, len, 8), supportMat);
      leg.position.lerpVectors(bot, topPos, 0.5);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      leg.castShadow = true;
      parent.add(leg);

      // Anchored concrete pier footing
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.58, 0.65, 8), footingMat);
      foot.position.set(bx, by + 0.28, bz);
      parent.add(foot);
      collisionWorld.addCylinder(bx, bz, 0.65, by, by + 3.2);
    }

    // Horizontal steel tie-beam connecting the two A-frame legs at 48% height
    const midL = new THREE.Vector3().lerpVectors(legBottoms[0], topPos, 0.48);
    const midR = new THREE.Vector3().lerpVectors(legBottoms[1], topPos, 0.48);
    const tieDir = new THREE.Vector3().subVectors(midR, midL);
    const tieBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, tieDir.length(), 7),
      supportMat
    );
    tieBeam.position.lerpVectors(midL, midR, 0.5);
    tieBeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tieDir.normalize());
    parent.add(tieBeam);
  };

  const BAKUNAWA_SHIFT_X = -9.5;
  const BAKUNAWA_SHIFT_Z = 1.5;

  // Place A-frame supports at high-G pullouts & loop flanks (strictly audited clear of all crossing rails!)
  addAFrameSupport(0.185, 2.4, 0.3); // Lift hill crest
  addAFrameSupport(0.285, 1.85, 0.0); // First drop pullout
  // Loop East entry shoulder anchored strictly North of the loop exit climb (>1.87m track clearance) & clear of station/walkway
  addAFrameSupport(0.358, 0, 0, [
    [-24.6 + BAKUNAWA_SHIFT_X, -1.15 + BAKUNAWA_SHIFT_Z],
    [-22.6 + BAKUNAWA_SHIFT_X, -1.15 + BAKUNAWA_SHIFT_Z],
  ]);
  addAFrameSupport(0.535, 2.1, 0.6); // Loop West descending shoulder (angled South-West clear of entry rail)
  addAFrameSupport(0.625, 2.0, 0.0); // Loop exit climb

  // =========================================================================
  // PILLAR 3A: GLOWING ECLIPSE MOON CENTERPIECE INSIDE VERTICAL LOOP
  // =========================================================================
  // Compute exact geometric center of the clothoid vertical loop (u in [0.36, 0.58])
  let minLX = Infinity,
    maxLX = -Infinity,
    minLY = Infinity,
    maxLY = -Infinity;
  for (let i = 0; i < frames.n; i++) {
    const u = i / frames.n;
    if (u >= 0.36 && u <= 0.58) {
      const p = frames.pts[i];
      if (p.x < minLX) minLX = p.x;
      if (p.x > maxLX) maxLX = p.x;
      if (p.y < minLY) minLY = p.y;
      if (p.y > maxLY) maxLY = p.y;
    }
  }
  // Centered at z = 2.04 + shift (balanced midpoint between entry rail and banked exit rider envelope)
  const moonCenter = new THREE.Vector3(
    (minLX + maxLX) * 0.5,
    (minLY + maxLY) * 0.5 + 0.15,
    2.04 + BAKUNAWA_SHIFT_Z
  );

  const eclipseGroup = new THREE.Group();
  eclipseGroup.position.copy(moonCenter);

  // Cratered dark basalt-indigo Eclipse Moon core (radius 1.42m -> cleanly framed inside vertical loop)
  const moonTex = createEclipseMoonTexture();
  const moonCoreM = new THREE.MeshStandardMaterial({
    map: moonTex,
    bumpMap: moonTex,
    bumpScale: 0.08,
    color: 0xb8bee0,
    emissive: 0x16142c,
    emissiveIntensity: 0.45,
    roughness: 0.88,
    metalness: 0.12,
  });
  const moonCore = new THREE.Mesh(new THREE.SphereGeometry(1.42, 24, 20), moonCoreM);
  eclipseGroup.add(moonCore);

  // Radiant golden-amber solar eclipse corona halo hugging the dark moon rim
  const coronaMat = new THREE.MeshStandardMaterial({
    color: 0xffe49e,
    emissive: 0xff8c1a,
    emissiveIntensity: 2.3,
    roughness: 0.2,
    metalness: 0.35,
  });
  const coronaRing = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.11, 10, 42), coronaMat);
  eclipseGroup.add(coronaRing);

  // Concentric rotating ceremonial brass astrolabe rings with Filipino sun-ray spires
  const eclipseOuterRing = new THREE.Group();
  const outerBand = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.085, 8, 44), brushedGoldM);
  eclipseOuterRing.add(outerBand);
  for (let r = 0; r < 12; r++) {
    const ang = (r / 12) * Math.PI * 2;
    const isMajor = r % 3 === 0;
    const rayLen = isMajor ? 0.62 : 0.34;
    const ray = new THREE.Mesh(
      new THREE.ConeGeometry(isMajor ? 0.11 : 0.065, rayLen, 4),
      isMajor ? brightGoldM : brushedGoldM
    );
    const rad = 2.08 + rayLen * 0.42;
    ray.position.set(Math.cos(ang) * rad, Math.sin(ang) * rad, 0);
    ray.rotation.z = ang - Math.PI / 2;
    eclipseOuterRing.add(ray);
  }
  markDynamicSubtree(eclipseOuterRing);
  eclipseGroup.add(eclipseOuterRing);

  const eclipseInnerRing = new THREE.Group();
  const innerBand = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.055, 8, 36), brightGoldM);
  eclipseInnerRing.add(innerBand);
  const innerDetail = new THREE.Group();
  for (let r = 0; r < 8; r++) {
    const ang = (r / 8) * Math.PI * 2;
    const stud = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 0), rubyEmberM);
    stud.position.set(Math.cos(ang) * 1.78, Math.sin(ang) * 1.78, 0);
    innerDetail.add(stud);
  }
  addDetail(eclipseInnerRing, innerDetail);
  eclipseInnerRing.rotation.y = 0.35;
  markDynamicSubtree(eclipseInnerRing);
  eclipseGroup.add(eclipseInnerRing);

  const eclipseHalo = addGlow(eclipseGroup, 0, 0, 0, 11.5, gGold, false);
  markDynamicSubtree(eclipseHalo);
  parent.add(eclipseGroup);

  // Grounded Ceremonial Sun-Altar Pylon rising cleanly through the center gap between loop entry & exit rails
  const altarGy = groundY(moonCenter.x, moonCenter.z);
  const pylonTopY = moonCenter.y - 2.02;
  const pylonH = Math.max(1.2, pylonTopY - altarGy);
  const altarPylon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.22, pylonH, 8),
    darkIronM
  );
  altarPylon.position.set(moonCenter.x, altarGy + pylonH * 0.5, moonCenter.z);
  altarPylon.castShadow = true;
  parent.add(altarPylon);

  const altarBase = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.82, 0.78, 8), basaltMat);
  altarBase.position.set(moonCenter.x, altarGy + 0.38, moonCenter.z);
  parent.add(altarBase);
  const altarCollar = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.07, 6, 12), brushedGoldM);
  altarCollar.rotation.x = Math.PI / 2;
  altarCollar.position.set(moonCenter.x, altarGy + 0.82, moonCenter.z);
  parent.add(altarCollar);
  // Twin curved golden cradle arms holding the outer astrolabe ring
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 1.35, 6), brushedGoldM);
    arm.position.set(moonCenter.x + sx * 0.42, pylonTopY + 0.25, moonCenter.z);
    arm.rotation.z = -sx * 0.55;
    parent.add(arm);
  }
  collisionWorld.addCylinder(moonCenter.x, moonCenter.z, 0.84, altarGy, altarGy + pylonH);

  // Western tunnel exits cleanly through a volcanic basalt cave mouth (no rear tail assembly)
  void scaleMat;
  void hornMat;

  // =========================================================================
  // PILLAR 4: TRACKSIDE BOARDING PLATFORM & VOLCANIC LAKEFRONT SCENERY
  // =========================================================================
  // 4A. Elevated Coaster Loading Platform on the East side of the straight Station run (x = -47.6, z = -9.6..-3.6)
  const platGroup = new THREE.Group();
  const platX = -44.95 + BAKUNAWA_SHIFT_X; // inner edge clears ±0.64m chariot wings cleanly!
  const platZ = -6.5 + BAKUNAWA_SHIFT_Z;
  const platY = 4.18;
  const platW = 2.4;
  const platL = 8.4;
  const platGy = groundY(platX, platZ);

  // Main timber boarding deck & steel fascia frame
  const deckSlab = new THREE.Mesh(new THREE.BoxGeometry(platW, 0.24, platL), timberMat);
  deckSlab.position.set(platX, platY, platZ);
  deckSlab.receiveShadow = true;
  platGroup.add(deckSlab);

  const deckTrim = new THREE.Mesh(new THREE.BoxGeometry(platW + 0.14, 0.14, platL + 0.14), darkIronM);
  deckTrim.position.set(platX, platY - 0.14, platZ);
  platGroup.add(deckTrim);

  // Grounded platform support piers
  for (const sx of [-0.95, 0.95]) {
    for (const sz of [-3.6, 0, 3.6]) {
      const px = platX + sx;
      const pz = platZ + sz;
      const gy = groundY(px, pz);
      const h = Math.max(0.5, platY - 0.15 - gy);
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, h, 7), supportMat);
      pier.position.set(px, gy + h * 0.5, pz);
      pier.castShadow = true;
      platGroup.add(pier);
      const pFoot = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.34, 0.52), footingMat);
      pFoot.position.set(px, gy + 0.16, pz);
      platGroup.add(pFoot);
    }
  }
  const platH = platY + 3.2 - platGy;
  collisionWorld.addBox(platX, platGy + platH * 0.5, platZ, platW * 1.1, platH, platL * 1.04);

  // 5 Safety Air-Gates along trackside edge (x = platX - 1.12) aligned with the 5 coaster cars
  for (let g = 0; g < 5; g++) {
    const gz = platZ - 3.0 + g * 1.5;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.05, 6), brushedGoldM);
    post.position.set(platX - 1.12, platY + 0.62, gz - 0.68);
    platGroup.add(post);
    const gatePanel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, 1.16), crimsonLacquerM);
    gatePanel.position.set(platX - 1.12, platY + 0.62, gz);
    platGroup.add(gatePanel);
    const gateTop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 1.2), brushedGoldM);
    gateTop.position.set(platX - 1.12, platY + 1.0, gz);
    platGroup.add(gateTop);
  }
  // End safety rail on outer/East side of loading platform
  const eastRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.96, platL - 0.3), darkIronM);
  eastRail.position.set(platX + 1.14, platY + 0.58, platZ);
  platGroup.add(eastRail);

  // Ride Operator Control Console Booth at the dispatch end (south end of platform)
  const booth = new THREE.Group();
  booth.position.set(platX + 0.3, platY + 0.12, platZ + 3.15);
  const consoleBase = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.02, 1.25), darkIronM);
  consoleBase.position.y = 0.51;
  booth.add(consoleBase);
  const consolePanel = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.12, 0.96), brushedGoldM);
  consolePanel.position.set(-0.08, 1.05, 0);
  consolePanel.rotation.z = 0.24;
  booth.add(consolePanel);
  const dispatchLamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.45), headlampM);
  dispatchLamp.position.set(-0.14, 1.12, 0);
  dispatchLamp.rotation.z = 0.24;
  booth.add(dispatchLamp);
  platGroup.add(booth);

  // Overhead Maroon & Gold Dispatch Canopy sheltering the boarding platform (clears track completely)
  for (const sx of [-0.95, 0.95]) {
    for (const sz of [-3.5, 3.5]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.15, 0.22), darkIronM);
      col.position.set(platX + sx, platY + 1.65, platZ + sz);
      platGroup.add(col);
    }
  }
  const canopyRoof = new THREE.Mesh(new THREE.BoxGeometry(platW + 0.65, 0.22, platL + 0.7), roofMat);
  canopyRoof.position.set(platX, platY + 3.3, platZ);
  canopyRoof.castShadow = true;
  platGroup.add(canopyRoof);
  const canopyTrim = new THREE.Mesh(new THREE.BoxGeometry(platW + 0.72, 0.1, platL + 0.76), brushedGoldM);
  canopyTrim.position.set(platX, platY + 3.16, platZ);
  platGroup.add(canopyTrim);

  // Sloped Heritage Timber Stairway descending East from Loading Platform toward Bakunawa Station Pavilion
  const stairSteps = 10;
  const stairTopX = platX + 1.3;
  const stairBotX = platX + 5.6;
  const stairTopY = platY - 0.1;
  const stairBotY = groundY(stairBotX, platZ) + 0.14;
  for (let s = 0; s < stairSteps; s++) {
    const sf = s / (stairSteps - 1);
    const sx = THREE.MathUtils.lerp(stairTopX, stairBotX, sf);
    const sy = THREE.MathUtils.lerp(stairTopY, stairBotY, sf);
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 1.85), timberMat);
    step.position.set(sx, sy, platZ);
    platGroup.add(step);
  }
  for (const sz of [-0.95, 0.95]) {
    // Structural sloped steel stringer beam supporting all stair treads solidly to ground
    const strTop = new THREE.Vector3(stairTopX - 0.1, stairTopY - 0.12, platZ + sz * 0.92);
    const strBot = new THREE.Vector3(stairBotX + 0.15, stairBotY - 0.22, platZ + sz * 0.92);
    const strDir = new THREE.Vector3().subVectors(strBot, strTop);
    const stringer = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, strDir.length(), 0.22),
      darkIronM
    );
    stringer.position.lerpVectors(strTop, strBot, 0.5);
    stringer.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), strDir.clone().normalize());
    platGroup.add(stringer);

    const sTop = new THREE.Vector3(platX + 1.2, platY + 0.9, platZ + sz);
    const sBot = new THREE.Vector3(platX + 5.7, groundY(platX + 5.7, platZ) + 1.0, platZ + sz);
    const sDir = new THREE.Vector3().subVectors(sBot, sTop);
    const handrail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, sDir.length(), 6),
      brushedGoldM
    );
    handrail.position.lerpVectors(sTop, sBot, 0.5);
    handrail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sDir.normalize());
    platGroup.add(handrail);

    // 4 Vertical stanchion posts anchoring each handrail down onto the sloped stringer
    for (let k = 0; k < 4; k++) {
      const f = k / 3;
      const topPt = new THREE.Vector3().lerpVectors(sTop, sBot, f);
      const botPt = new THREE.Vector3().lerpVectors(strTop, strBot, f);
      const postH = Math.max(0.5, topPt.y - botPt.y);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, postH, 6), darkIronM);
      post.position.set(topPt.x, botPt.y + postH * 0.5, platZ + sz);
      platGroup.add(post);
    }
  }
  addGlow(platGroup, platX, platY + 2.75, platZ, 6.2, gFire, true);
  parent.add(platGroup);

  // 4B. Volcanic Magma Lakefront Basalt Crags, Glowing Lava Fissures & Ceremonial Flame Braziers
  const shoreCrags: [number, number, number, number][] = (
    [
      [-44.5, 9.6, 2.2, 1.8],
      [-39.2, 8.8, 1.9, 1.5],
      [-33.8, 7.6, 2.3, 1.7],
      [-27.8, 7.2, 2.4, 2.0],
      [-22.6, 6.6, 2.0, 1.6],
      [-48.6, 4.8, 2.1, 1.9],
    ] as [number, number, number, number][]
  ).map(([cx, cz, sx, sy]) => [cx + BAKUNAWA_SHIFT_X, cz + BAKUNAWA_SHIFT_Z, sx, sy]);
  for (let i = 0; i < shoreCrags.length; i++) {
    const [cx, cz, sx, sy] = shoreCrags[i];
    const gy = groundY(cx, cz);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.0, 0), basaltMat);
    rock.scale.set(sx, sy, sx * 0.85);
    rock.position.set(cx, gy + sy * 0.42, cz);
    rock.rotation.set(0.15 * i, i * 1.1, -0.1 * i);
    rock.castShadow = true;
    rock.receiveShadow = true;
    parent.add(rock);

    // Molten magma fissure vein hugging rock cluster
    const fissure = new THREE.Mesh(new THREE.BoxGeometry(sx * 1.35, 0.14, 0.24), lavaMat);
    fissure.position.set(cx, gy + 0.18, cz + sx * 0.38);
    fissure.rotation.y = i * 0.65;
    parent.add(fissure);
    collisionWorld.addCylinder(cx, cz, sx * 0.72, gy, gy + sy * 1.1);
  }

  // 4 Ceremonial Iron & Gold Flame Braziers flanking the Vertical Loop Lakefront
  const brazierCoords: [number, number][] = (
    [
      [-34.6, 6.2],
      [-29.8, 6.4],
      [-24.6, 6.2],
      [-42.2, 9.2],
    ] as [number, number][]
  ).map(([bx, bz]) => [bx + BAKUNAWA_SHIFT_X, bz + BAKUNAWA_SHIFT_Z]);
  const brazierFlames: { inner: THREE.Mesh; outer: THREE.Mesh; halo: THREE.Sprite; ph: number }[] = [];
  const flameOuterM = new THREE.MeshBasicMaterial({
    color: 0xff6b1a,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const flameInnerM = new THREE.MeshBasicMaterial({
    color: 0xffe680,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  brazierCoords.forEach(([bx, bz], bi) => {
    const gy = groundY(bx, bz);
    const br = new THREE.Group();
    br.position.set(bx, gy, bz);

    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 1.35, 6), basaltMat);
    ped.position.y = 0.67;
    ped.castShadow = true;
    br.add(ped);

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.34, 0.48, 8), darkIronM);
    bowl.position.y = 1.56;
    br.add(bowl);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.065, 6, 12), brushedGoldM);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 1.8;
    br.add(rim);

    const coals = new THREE.Mesh(new THREE.SphereGeometry(0.48, 8, 6), lavaMat);
    coals.scale.set(1, 0.4, 1);
    coals.position.y = 1.76;
    br.add(coals);

    const outerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.38, 7), flameOuterM);
    outerFlame.position.y = 2.42;
    markDynamicSubtree(outerFlame);
    br.add(outerFlame);

    const innerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.92, 6), flameInnerM);
    innerFlame.position.y = 2.24;
    markDynamicSubtree(innerFlame);
    br.add(innerFlame);

    const halo = addGlow(br, 0, 2.45, 0, 4.8, gFire, true);
    markDynamicSubtree(halo);

    brazierFlames.push({ inner: innerFlame, outer: outerFlame, halo, ph: bi * 1.75 });
    parent.add(br);
    collisionWorld.addCylinder(bx, bz, 0.68, gy, gy + 2.2);
  });

  // Ensure uStart/uEnd references are preserved (for any future portal hooks)
  void uStart;
  void uEnd;
  void catSide;

  // =========================================================================
  // ZERO-GC PER-FRAME ANIMATION UPDATE
  // =========================================================================
  const update = (t: number, dt: number, speedNorm: number) => {
    // Ceremonial Eclipse Moon Astrolabe slow celestial counter-rotation & corona pulse
    eclipseOuterRing.rotation.z = t * 0.22;
    eclipseInnerRing.rotation.z = -t * 0.36;
    eclipseInnerRing.rotation.x = Math.sin(t * 0.45) * 0.26;
    const pulse = 1.0 + Math.sin(t * 2.2) * 0.06;
    coronaMat.emissiveIntensity = 2.15 + Math.sin(t * 2.6) * 0.45;
    eclipseHalo.scale.set(11.5 * pulse, 11.5 * pulse, 1);

    // Station drive-tire kicker wheels spin cleanly
    const tireSpin = (2.8 + speedNorm * 4.5) * dt;
    for (let i = 0; i < driveTires.length; i++) {
      driveTires[i].rotation.y += tireSpin;
    }

    // Lakefront flame braziers dance organically
    for (let i = 0; i < brazierFlames.length; i++) {
      const bf = brazierFlames[i];
      const f1 = Math.sin(t * 7.8 + bf.ph);
      const f2 = Math.cos(t * 11.4 + bf.ph * 1.4);
      const sy = 0.88 + f1 * 0.16 + f2 * 0.08;
      const sx = 0.94 - f1 * 0.07;
      bf.outer.scale.set(sx, sy, sx);
      bf.outer.rotation.z = f2 * 0.09;
      bf.inner.scale.set(sx * 0.95, 0.86 + f2 * 0.18, sx * 0.95);
      const hs = 4.6 + f1 * 0.55;
      bf.halo.scale.set(hs, hs, 1);
    }
  };

  return { cars, update };
}
