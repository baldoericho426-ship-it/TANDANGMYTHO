import * as THREE from 'three';
import { ParkCollisionWorld } from './CollisionSystem';
import { mkTex } from './texturesAndShaders';
import { markDynamicSubtree } from './SceneOptimizer';

export interface FeastHallFoodContext {
  scene: THREE.Scene;
  tables: [number, number][];
  collisionWorld: ParkCollisionWorld;
  addGlow: (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    s: number,
    mat?: THREE.SpriteMaterial,
    opt?: boolean
  ) => THREE.Sprite;
  gFire: THREE.SpriteMaterial;
  gGold: THREE.SpriteMaterial;
  timberMat: THREE.MeshStandardMaterial;
  goldMat: THREE.MeshStandardMaterial;
  maxAniso: number;
}

export interface FeastHallFoodRuntime {
  update: (t: number, dt: number) => void;
}

interface SteamWisp {
  sprite: THREE.Sprite;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  speed: number;
  riseHeight: number;
  baseScale: number;
  driftAmp: number;
}

function createBananaLeafTexture(maxAniso: number): THREE.CanvasTexture {
  const tex = mkTex(256, 128, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#1f4d22');
    grad.addColorStop(0.45, '#2f6d2e');
    grad.addColorStop(0.5, '#4b8a3b');
    grad.addColorStop(0.55, '#2b662b');
    grad.addColorStop(1, '#1c441e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Central leaf midrib
    ctx.fillStyle = '#5da145';
    ctx.fillRect(0, h * 0.48, w, h * 0.04);

    // Parallel diagonal leaf veins
    ctx.strokeStyle = 'rgba(130, 196, 92, 0.28)';
    ctx.lineWidth = 1.5;
    for (let x = 0; x < w; x += 9) {
      ctx.beginPath();
      ctx.moveTo(x, h * 0.5);
      ctx.lineTo(x + 14, 2);
      ctx.moveTo(x, h * 0.5);
      ctx.lineTo(x + 14, h - 2);
      ctx.stroke();
    }
  });
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

function createBilaoWeaveTexture(maxAniso: number): THREE.CanvasTexture {
  const tex = mkTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#b98b4e';
    ctx.fillRect(0, 0, w, h);
    const step = 16;
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const alt = ((x + y) / step) % 2 === 0;
        ctx.fillStyle = alt ? '#d5aa6a' : '#9c6e38';
        ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
        ctx.fillStyle = alt ? 'rgba(255,235,190,0.22)' : 'rgba(65,38,14,0.22)';
        ctx.fillRect(x + 2, y + 2, step - 4, 3);
      }
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

function createEmberBedTexture(maxAniso: number): THREE.CanvasTexture {
  const tex = mkTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#181110';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      const x = ((i * 73) % w) + 4;
      const y = ((i * 41) % h) + 4;
      const r = 4 + (i % 7);
      const hot = i % 3 !== 0;
      const grad = ctx.createRadialGradient(x, y, 0.5, x, y, r);
      if (hot) {
        grad.addColorStop(0, '#fff099');
        grad.addColorStop(0.35, '#ff6814');
        grad.addColorStop(0.75, '#991b06');
        grad.addColorStop(1, 'rgba(24,17,16,0)');
      } else {
        grad.addColorStop(0, '#3a2c29');
        grad.addColorStop(1, 'rgba(20,14,13,0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  tex.anisotropy = Math.min(4, maxAniso);
  return tex;
}

function createSteamSpriteTexture(): THREE.CanvasTexture {
  return mkTex(128, 128, (ctx, w, h) => {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 4, w * 0.5, h * 0.5, w * 0.48);
    grad.addColorStop(0, 'rgba(255, 248, 236, 0.52)');
    grad.addColorStop(0.45, 'rgba(245, 236, 224, 0.24)');
    grad.addColorStop(1, 'rgba(245, 236, 224, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  });
}

function createMenuBoardTexture(
  title: string,
  subtitle: string,
  rows: [string, string][],
  maxAniso: number
): THREE.CanvasTexture {
  const tex = mkTex(512, 384, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#2a0d14');
    bg.addColorStop(1, '#16070b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Hammered gold border frame
    ctx.strokeStyle = '#e5b94c';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.strokeStyle = 'rgba(255, 222, 138, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(26, 26, w - 52, h - 52);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd978';
    ctx.font = 'bold 34px Georgia, serif';
    ctx.fillText(title, w / 2, 76);

    ctx.fillStyle = '#f4d9a6';
    ctx.font = '600 18px sans-serif';
    ctx.fillText(subtitle, w / 2, 108);

    ctx.strokeStyle = 'rgba(229, 185, 76, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(64, 126);
    ctx.lineTo(w - 64, 126);
    ctx.stroke();

    let y = 172;
    for (const [dish, price] of rows) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff5df';
      ctx.font = 'bold 23px sans-serif';
      ctx.fillText(dish, 48, y);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffd56b';
      ctx.font = 'bold 23px monospace';
      ctx.fillText(price, w - 48, y);

      ctx.strokeStyle = 'rgba(255, 226, 154, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(48, y + 14);
      ctx.lineTo(w - 48, y + 14);
      ctx.stroke();
      y += 46;
    }
  });
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

function createStallHeaderTexture(title: string, maxAniso: number): THREE.CanvasTexture {
  const tex = mkTex(512, 96, (ctx, w, h) => {
    ctx.fillStyle = '#3d0c16';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e5b94c';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe08a';
    ctx.font = 'bold 34px Georgia, serif';
    ctx.fillText(title, w / 2, h / 2 + 2);
  });
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

/**
 * Builds authentic sculpted Filipino culinary spreads across:
 * 1. Two front-veranda feast stalls flanking Dap-ay Feast Hall entrance (West Ihawan & East Buffet)
 * 2. All 11 umbrella-shaded courtyard dining tables (pole-safe radial spreads)
 * 3. Animated zero-GC rising steam wisps, pulsing charcoal embers & slow-rotating Lechon spit
 */
export function buildFeastHallFood(ctx: FeastHallFoodContext): FeastHallFoodRuntime {
  const { scene, tables, collisionWorld, addGlow, gFire, gGold, timberMat, goldMat, maxAniso } = ctx;

  const root = new THREE.Group();
  root.name = 'DapAyFeastFoods';
  scene.add(root);

  // =========================================================================
  // SHARED PROCEDURAL TEXTURES & HIGH-CONTRAST PBR FOOD MATERIALS
  // =========================================================================
  const bananaLeafTex = createBananaLeafTexture(maxAniso);
  const bilaoTex = createBilaoWeaveTexture(maxAniso);
  const emberTex = createEmberBedTexture(maxAniso);
  const steamTex = createSteamSpriteTexture();

  const bananaLeafM = new THREE.MeshStandardMaterial({
    map: bananaLeafTex,
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const bilaoM = new THREE.MeshStandardMaterial({
    map: bilaoTex,
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.0,
  });
  const lechonSkinM = new THREE.MeshPhysicalMaterial({
    color: 0xa83b0e,
    emissive: 0x3b1102,
    emissiveIntensity: 0.25,
    roughness: 0.24,
    metalness: 0.08,
    clearcoat: 0.92,
    clearcoatRoughness: 0.16,
  });
  const lechonMeatM = new THREE.MeshStandardMaterial({
    color: 0xe6c4a4,
    roughness: 0.62,
  });
  const inasalM = new THREE.MeshPhysicalMaterial({
    color: 0xd95e16,
    emissive: 0x3d1403,
    emissiveIntensity: 0.22,
    roughness: 0.3,
    clearcoat: 0.65,
    clearcoatRoughness: 0.25,
  });
  const pancitM = new THREE.MeshStandardMaterial({
    color: 0xe29f3b,
    roughness: 0.44,
    metalness: 0.04,
  });
  const lumpiaM = new THREE.MeshStandardMaterial({
    color: 0xc97b24,
    roughness: 0.36,
    metalness: 0.05,
  });
  const terracottaM = new THREE.MeshStandardMaterial({
    color: 0x9c4529,
    roughness: 0.84,
    metalness: 0.04,
  });
  const adoboSauceM = new THREE.MeshPhysicalMaterial({
    color: 0x3b1c0c,
    roughness: 0.2,
    clearcoat: 0.8,
    clearcoatRoughness: 0.14,
  });
  const sinigangBrothM = new THREE.MeshPhysicalMaterial({
    color: 0xc47b2c,
    emissive: 0x3d1f05,
    emissiveIntensity: 0.24,
    roughness: 0.16,
    clearcoat: 0.72,
  });
  const riceM = new THREE.MeshStandardMaterial({
    color: 0xfaf4e8,
    roughness: 0.82,
  });
  const ubeM = new THREE.MeshStandardMaterial({
    color: 0x7a38a8,
    emissive: 0x2a0f40,
    emissiveIntensity: 0.25,
    roughness: 0.56,
  });
  const lecheFlanM = new THREE.MeshPhysicalMaterial({
    color: 0xf4b63d,
    emissive: 0x4a2903,
    emissiveIntensity: 0.2,
    roughness: 0.22,
    clearcoat: 0.78,
    clearcoatRoughness: 0.15,
  });
  const shavedIceM = new THREE.MeshStandardMaterial({
    color: 0xf2f7ff,
    roughness: 0.46,
  });
  const glassParfaitM = new THREE.MeshStandardMaterial({
    color: 0xdff2ff,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const bibingkaM = new THREE.MeshStandardMaterial({
    color: 0xe6ad4c,
    roughness: 0.72,
  });
  const kutsintaM = new THREE.MeshStandardMaterial({
    color: 0xb85214,
    roughness: 0.28,
  });
  const ceramicWhiteM = new THREE.MeshStandardMaterial({
    color: 0xf4ecdc,
    roughness: 0.28,
  });
  const chiliSauceM = new THREE.MeshStandardMaterial({
    color: 0xc82218,
    emissive: 0x3a0502,
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });
  const calamansiM = new THREE.MeshStandardMaterial({
    color: 0x5aa82c,
    roughness: 0.52,
  });
  const tomatoM = new THREE.MeshStandardMaterial({
    color: 0xd93025,
    roughness: 0.36,
  });
  const shrimpM = new THREE.MeshStandardMaterial({
    color: 0xf26b4e,
    roughness: 0.35,
  });
  const saltedEggYolkM = new THREE.MeshStandardMaterial({
    color: 0xff8c1a,
    roughness: 0.42,
  });
  const ironGrillM = new THREE.MeshStandardMaterial({
    color: 0x262225,
    metalness: 0.82,
    roughness: 0.44,
  });
  const brickPitM = new THREE.MeshStandardMaterial({
    color: 0x6b2f24,
    roughness: 0.9,
  });
  const bambooM = new THREE.MeshStandardMaterial({
    color: 0xc8a462,
    roughness: 0.72,
  });
  const emberBedM = new THREE.MeshStandardMaterial({
    map: emberTex,
    emissiveMap: emberTex,
    emissive: new THREE.Color(0xff5a12),
    emissiveIntensity: 1.55,
    roughness: 0.88,
  });
  const sawaliM = new THREE.MeshStandardMaterial({
    map: bilaoTex,
    color: 0xb0844c,
    roughness: 0.86,
  });

  // Shared Lathe Geometry for authentic curved terracotta Palayok clay pot
  const palayokPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.085, 0.0),
    new THREE.Vector2(0.145, 0.045),
    new THREE.Vector2(0.155, 0.105),
    new THREE.Vector2(0.12, 0.145),
    new THREE.Vector2(0.138, 0.165),
    new THREE.Vector2(0.118, 0.168),
    new THREE.Vector2(0.105, 0.14),
  ];
  const palayokGeo = new THREE.LatheGeometry(palayokPts, 14);

  // Shared Steam Wisp Pool (zero-GC per-frame animation)
  const steamWisps: SteamWisp[] = [];
  const spawnSteamColumn = (
    x: number,
    y: number,
    z: number,
    count: number,
    riseHeight: number,
    baseScale: number
  ) => {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: steamTex,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(x, y, z);
      sp.scale.set(baseScale, baseScale, 1);
      markDynamicSubtree(sp);
      root.add(sp);
      steamWisps.push({
        sprite: sp,
        baseX: x + (Math.sin(i * 2.4 + x) * 0.06),
        baseY: y,
        baseZ: z + (Math.cos(i * 1.9 + z) * 0.06),
        phase: (i / count) + (Math.abs(x * 0.17 + z * 0.11) % 1),
        speed: 0.24 + (i % 3) * 0.05,
        riseHeight,
        baseScale,
        driftAmp: 0.06 + (i % 2) * 0.03,
      });
    }
  };

  // =========================================================================
  // COMPOSITE FILIPINO DISH BUILDERS (3–12 DISTINCT SUB-PARTS EACH)
  // =========================================================================

  /** 1. Whole Roasted Crispy Lechon on Bamboo Spit */
  const buildWholeLechon = (scale = 1): THREE.Group => {
    const g = new THREE.Group();
    // Main roasted mahogany torso
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), lechonSkinM);
    body.scale.set(1.75, 0.88, 0.92);
    g.add(body);

    // Sculpted head & snout
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), lechonSkinM);
    head.scale.set(1.15, 0.92, 0.92);
    head.position.set(0.42, 0.04, 0);
    g.add(head);

    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.068, 0.11, 8), lechonSkinM);
    snout.rotation.z = -Math.PI / 2;
    snout.position.set(0.56, 0.02, 0);
    g.add(snout);

    // Crispy glazed ears
    for (const sz of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.12, 5), lechonSkinM);
      ear.position.set(0.37, 0.14, sz * 0.085);
      ear.rotation.set(sz * 0.35, 0, -0.45);
      g.add(ear);
    }

    // Glossy red fiesta apple garnish in mouth
    const apple = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), tomatoM);
    apple.position.set(0.57, -0.025, 0);
    g.add(apple);

    // Tucked roasted legs & curly tail
    for (const lx of [-0.26, 0.22]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.22, 6), lechonSkinM);
        leg.position.set(lx, -0.15, sz * 0.12);
        leg.rotation.set(sz * 0.28, 0, lx > 0 ? 0.38 : -0.38);
        g.add(leg);
      }
    }
    const tail = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.014, 5, 8, Math.PI * 1.4), lechonSkinM);
    tail.position.set(-0.43, 0.05, 0);
    g.add(tail);

    // Bamboo roasting pole running through the lechon
    const spitPole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.56, 7), bambooM);
    spitPole.rotation.z = Math.PI / 2;
    g.add(spitPole);

    g.scale.setScalar(scale);
    return g;
  };

  /** 2. Charcoal-Grilled Annatto Chicken Inasal Skewer */
  const buildChickenInasal = (scale = 1): THREE.Group => {
    const g = new THREE.Group();
    const skewer = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 5), bambooM);
    skewer.rotation.z = Math.PI / 2;
    g.add(skewer);
    const thigh = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 7), inasalM);
    thigh.scale.set(1.45, 0.68, 0.92);
    thigh.position.set(-0.02, 0.01, 0);
    g.add(thigh);
    const drum = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.14, 7), inasalM);
    drum.rotation.z = -Math.PI / 2 + 0.18;
    drum.position.set(0.09, 0.015, 0.01);
    g.add(drum);
    // Subtle char grill marks
    for (const cx of [-0.05, 0.0, 0.05]) {
      const charMark = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.085), ironGrillM);
      charMark.position.set(cx, 0.048, 0);
      g.add(charMark);
    }
    g.scale.setScalar(scale);
    return g;
  };

  /** 3. Woven Bamboo Pancit Bilao with Swirling Noodles & Calamansi */
  const buildPancitBilao = (radius = 0.25): THREE.Group => {
    const g = new THREE.Group();
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.9, 0.032, 14), bilaoM);
    tray.position.y = 0.016;
    g.add(tray);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.016, 6, 18), bambooM);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.032;
    g.add(rim);

    // Banana leaf liner
    const liner = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.92, 14), bananaLeafM);
    liner.rotation.x = -Math.PI / 2;
    liner.position.y = 0.034;
    g.add(liner);

    // Mounded wok-tossed golden pancit noodles
    const mound = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 0.78, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      pancitM
    );
    mound.scale.set(1, 0.34, 1);
    mound.position.y = 0.032;
    g.add(mound);

    // Sculpted noodle swirl rings
    for (let k = 0; k < 2; k++) {
      const swirl = new THREE.Mesh(
        new THREE.TorusGeometry(radius * (0.42 + k * 0.18), 0.016, 5, 14),
        pancitM
      );
      swirl.rotation.x = Math.PI / 2 + (k === 0 ? 0.1 : -0.08);
      swirl.position.y = 0.068 - k * 0.012;
      g.add(swirl);
    }

    // Garnish: carrot cubes, shrimp curls, scallion greens & calamansi halves around rim
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const cal = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 5), calamansiM);
      cal.scale.set(1, 0.62, 1);
      cal.position.set(Math.cos(a) * radius * 0.74, 0.052, Math.sin(a) * radius * 0.74);
      g.add(cal);

      if (i % 2 === 0) {
        const sh = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.01, 5, 8, Math.PI * 1.3), shrimpM);
        sh.rotation.x = Math.PI / 2;
        sh.rotation.z = a;
        sh.position.set(Math.cos(a + 0.4) * radius * 0.36, 0.085, Math.sin(a + 0.4) * radius * 0.36);
        g.add(sh);
      } else {
        const egg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.01, 7), ceramicWhiteM);
        egg.position.set(Math.cos(a + 0.3) * radius * 0.34, 0.086, Math.sin(a + 0.3) * radius * 0.34);
        g.add(egg);
        const yolk = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.012, 6), saltedEggYolkM);
        yolk.position.set(Math.cos(a + 0.3) * radius * 0.34, 0.088, Math.sin(a + 0.3) * radius * 0.34);
        g.add(yolk);
      }
    }
    return g;
  };

  /** 4. Golden Crispy Lumpiang Shanghai Platter + Sweet-Chili Dip */
  const buildLumpiaPlatter = (scale = 1): THREE.Group => {
    const g = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.022, 12), ceramicWhiteM);
    plate.position.y = 0.011;
    g.add(plate);

    const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.145, 10), bananaLeafM);
    leaf.rotation.x = -Math.PI / 2;
    leaf.position.y = 0.024;
    g.add(leaf);

    // Stacked crispy golden spring rolls
    const rollGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.145, 6);
    rollGeo.rotateZ(Math.PI / 2);
    const rollSpecs: [number, number, number, number][] = [
      [-0.03, 0.038, -0.045, 0.18],
      [-0.02, 0.038, -0.005, 0.06],
      [-0.03, 0.038, 0.035, -0.1],
      [-0.02, 0.064, -0.025, 0.25],
      [-0.02, 0.064, 0.018, -0.18],
      [-0.02, 0.088, -0.002, 0.04],
    ];
    for (const [rx, ry, rz, rotY] of rollSpecs) {
      const roll = new THREE.Mesh(rollGeo, lumpiaM);
      roll.position.set(rx, ry, rz);
      roll.rotation.y = rotY;
      g.add(roll);
    }

    // Sweet-chili dipping sauce ramekin
    const dipCup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.034, 8), ceramicWhiteM);
    dipCup.position.set(0.088, 0.038, 0.03);
    g.add(dipCup);
    const dipSauce = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.01, 8), chiliSauceM);
    dipSauce.position.set(0.088, 0.053, 0.03);
    g.add(dipSauce);

    g.scale.setScalar(scale);
    return g;
  };

  /** 5. Earthen Terracotta Palayok (Sinigang or Adobo) with Ladle */
  const buildPalayok = (dish: 'sinigang' | 'adobo', scale = 1): THREE.Group => {
    const g = new THREE.Group();
    const pot = new THREE.Mesh(palayokGeo, terracottaM);
    g.add(pot);

    // Broth / braised sauce surface
    const liquid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.112, 0.112, 0.016, 12),
      dish === 'sinigang' ? sinigangBrothM : adoboSauceM
    );
    liquid.position.y = 0.138;
    g.add(liquid);

    if (dish === 'sinigang') {
      // Pink curled shrimp, kangkong greens & tomato wedges
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1;
        const sh = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.011, 5, 8, Math.PI * 1.35), shrimpM);
        sh.rotation.x = Math.PI / 2;
        sh.rotation.z = a;
        sh.position.set(Math.cos(a) * 0.052, 0.148, Math.sin(a) * 0.052);
        g.add(sh);
      }
      const green1 = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.01, 0.038), bananaLeafM);
      green1.position.set(-0.02, 0.15, 0.02);
      green1.rotation.y = 0.6;
      g.add(green1);
      const tom = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 5), tomatoM);
      tom.scale.set(1, 0.55, 1);
      tom.position.set(0.032, 0.15, -0.028);
      g.add(tom);
    } else {
      // Glossy braised pork/chicken chunks, halved boiled egg & bay leaf
      for (let i = 0; i < 4; i++) {
        const a = i * 1.55 + 0.3;
        const chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.028, 0), lechonSkinM);
        chunk.scale.set(1.15, 0.72, 0.95);
        chunk.position.set(Math.cos(a) * 0.048, 0.15, Math.sin(a) * 0.048);
        g.add(chunk);
      }
      const eggHalf = new THREE.Mesh(new THREE.SphereGeometry(0.026, 7, 6), ceramicWhiteM);
      eggHalf.scale.set(1.1, 0.55, 0.85);
      eggHalf.position.set(0.01, 0.154, -0.01);
      g.add(eggHalf);
      const yolk = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 5), saltedEggYolkM);
      yolk.position.set(0.01, 0.164, -0.01);
      g.add(yolk);
    }

    // Resting wooden serving ladle handle
    const ladle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.22, 5), timberMat);
    ladle.position.set(0.09, 0.2, 0.04);
    ladle.rotation.z = -0.58;
    ladle.rotation.x = 0.2;
    g.add(ladle);

    g.scale.setScalar(scale);
    return g;
  };

  /** 6. Tall Layered Filipino Halo-Halo Parfait Glass */
  const buildHaloHalo = (scale = 1): THREE.Group => {
    const g = new THREE.Group();
    // Footed glass pedestal
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.048, 0.018, 10), glassParfaitM);
    foot.position.y = 0.009;
    g.add(foot);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.036, 8), glassParfaitM);
    stem.position.y = 0.034;
    g.add(stem);

    // Colorful layered sweet toppings inside glass (red gulaman, amber beans, shaved ice)
    const layer1 = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.032, 0.045, 9), chiliSauceM);
    layer1.position.y = 0.078;
    g.add(layer1);
    const layer2 = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, 0.042, 9), kutsintaM);
    layer2.position.y = 0.12;
    g.add(layer2);
    const iceCone = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.052, 0.068, 10), shavedIceM);
    iceCone.position.y = 0.172;
    g.add(iceCone);
    const iceDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.058, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      shavedIceM
    );
    iceDome.position.y = 0.204;
    g.add(iceDome);

    // Crown: vibrant violet Ube ice cream scoop + golden caramel Leche Flan wedge + brass spoon
    const ubeScoop = new THREE.Mesh(new THREE.SphereGeometry(0.034, 9, 8), ubeM);
    ubeScoop.position.set(-0.018, 0.252, 0.01);
    g.add(ubeScoop);
    const flan = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.024, 0.032), lecheFlanM);
    flan.position.set(0.022, 0.244, -0.01);
    flan.rotation.y = 0.45;
    flan.rotation.z = -0.22;
    g.add(flan);
    const spoon = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.005, 0.14, 5), goldMat);
    spoon.position.set(0.042, 0.245, 0.02);
    spoon.rotation.z = -0.34;
    g.add(spoon);

    // Outer translucent crystal glass tulip cup
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.036, 0.168, 12, 1, true), glassParfaitM);
    cup.position.y = 0.132;
    cup.renderOrder = 3;
    g.add(cup);

    g.scale.setScalar(scale);
    return g;
  };

  /** 7. Clay-Baked Laguna Bibingka & Kakanin Banana-Leaf Tray */
  const buildBibingkaKakanin = (scale = 1): THREE.Group => {
    const g = new THREE.Group();
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.022, 12), bilaoM);
    tray.position.y = 0.011;
    g.add(tray);

    const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), bananaLeafM);
    leaf.rotation.x = -Math.PI / 2;
    leaf.position.y = 0.024;
    g.add(leaf);

    // Golden toasted Bibingka cake
    const cake = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.084, 0.036, 12), bibingkaM);
    cake.position.set(-0.035, 0.042, 0.01);
    g.add(cake);
    // Melted butter sheen & salted egg slices on top
    const butter = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.006, 10), lecheFlanM);
    butter.position.set(-0.035, 0.062, 0.01);
    g.add(butter);
    for (const [ex, ez] of [
      [-0.06, 0.025],
      [-0.012, -0.01],
    ]) {
      const slice = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.008, 7), saltedEggYolkM);
      slice.position.set(ex, 0.067, ez);
      g.add(slice);
    }

    // Two violet Puto Bumbong rolls & two amber Kutsinta discs beside Bibingka
    for (let p = 0; p < 2; p++) {
      const pb = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.095, 7), ubeM);
      pb.rotation.z = Math.PI / 2;
      pb.rotation.y = 0.35;
      pb.position.set(0.075, 0.038, -0.045 + p * 0.038);
      g.add(pb);
    }
    for (let k = 0; k < 2; k++) {
      const kut = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.018, 8), kutsintaM);
      kut.position.set(0.068 + k * 0.036, 0.033, 0.052 - k * 0.018);
      g.add(kut);
      const coconut = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 5), riceM);
      coconut.scale.set(1.2, 0.5, 1.2);
      coconut.position.set(0.068 + k * 0.036, 0.045, 0.052 - k * 0.018);
      g.add(coconut);
    }

    g.scale.setScalar(scale);
    return g;
  };

  /** Small ceramic steamed rice bowl + sawsawan dipping saucer */
  const buildRiceBowl = (): THREE.Group => {
    const g = new THREE.Group();
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.048, 0.052, 9), ceramicWhiteM);
    bowl.position.y = 0.026;
    g.add(bowl);
    const rice = new THREE.Mesh(
      new THREE.SphereGeometry(0.066, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.5),
      riceM
    );
    rice.scale.set(1, 0.58, 1);
    rice.position.y = 0.048;
    g.add(rice);
    return g;
  };

  /** Shared Heritage Veranda Counter Base + Overhead Signboard + Diegetic Wooden Menu Stand */
  const buildVerandaStallFrame = (
    cx: number,
    cz: number,
    signTitle: string,
    menuTitle: string,
    menuSub: string,
    menuRows: [string, string][],
    menuSide: -1 | 1
  ): THREE.Group => {
    const stall = new THREE.Group();
    stall.position.set(cx, 0, cz);

    const w = 3.68;
    const h = 0.88;
    const d = 0.84;

    // Grounded stone plinth skirt & carved timber cabinet
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), brickPitM);
    base.position.y = 0.06;
    base.receiveShadow = true;
    stall.add(base);

    const body = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, h - 0.14, d - 0.08), timberMat);
    body.position.y = 0.12 + (h - 0.14) * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    stall.add(body);

    // Woven bamboo sawali front inset panels with antique gold molding
    for (const px of [-1.05, 0, 1.05]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.54, 0.04), sawaliM);
      panel.position.set(px, 0.46, d * 0.5 - 0.03);
      stall.add(panel);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.04, 0.06), goldMat);
      frame.position.set(px, 0.74, d * 0.5 - 0.02);
      stall.add(frame);
    }

    // Thick lacquered narra tabletop counter with brass lip
    const counter = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.075, d + 0.12), timberMat);
    counter.position.y = h + 0.02;
    counter.castShadow = true;
    counter.receiveShadow = true;
    stall.add(counter);

    const brassRim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.15, 0.028, d + 0.15), goldMat);
    brassRim.position.y = h + 0.045;
    stall.add(brassRim);

    // Twin slim vertical bamboo/timber canopy posts supporting a warm hanging station signboard
    for (const sx of [-1.62, 1.62]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.052, 1.55, 7), timberMat);
      post.position.set(sx, h + 0.78, -d * 0.34);
      stall.add(post);
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.065, 7, 6), goldMat);
      finial.position.set(sx, h + 1.58, -d * 0.34);
      stall.add(finial);
    }
    const headerTex = createStallHeaderTexture(signTitle, maxAniso);
    const headerBoard = new THREE.Mesh(
      new THREE.BoxGeometry(3.15, 0.46, 0.07),
      new THREE.MeshStandardMaterial({
        map: headerTex,
        emissiveMap: headerTex,
        emissive: 0xffd780,
        emissiveIntensity: 0.45,
        roughness: 0.42,
      })
    );
    headerBoard.position.set(0, h + 1.38, -d * 0.34);
    stall.add(headerBoard);

    // Diegetic Angled Wooden Menu Board Stand flanking the counter inner edge
    const menuStand = new THREE.Group();
    menuStand.position.set(menuSide * 1.44, h + 0.06, 0.16);
    menuStand.rotation.y = -menuSide * 0.24;

    const standFoot = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.04, 0.22), timberMat);
    standFoot.position.y = 0.02;
    menuStand.add(standFoot);

    const menuTex = createMenuBoardTexture(menuTitle, menuSub, menuRows, maxAniso);
    const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.52, 0.045), timberMat);
    boardFrame.position.set(0, 0.28, 0);
    boardFrame.rotation.x = -0.22;
    menuStand.add(boardFrame);

    const boardFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.46),
      new THREE.MeshStandardMaterial({
        map: menuTex,
        emissiveMap: menuTex,
        emissive: 0xffe49c,
        emissiveIntensity: 0.42,
        roughness: 0.38,
      })
    );
    boardFace.position.set(0, 0.283, 0.025);
    boardFace.rotation.x = -0.22;
    menuStand.add(boardFace);

    stall.add(menuStand);

    // Register solid collision box so walking guests & camera never clip through the veranda stall
    collisionWorld.addBox(cx, 1.15, cz, w + 0.22, 2.3, d + 0.22, true);
    root.add(stall);
    return stall;
  };

  // =========================================================================
  // 1. WEST FRONT-VERANDA STALL: LECHON ROASTING PIT & CHICKEN INASAL IHAWAN
  //    World center (-4.45, 0, 2.08) — clear of entrance lane & front tables!
  // =========================================================================
  const westX = -4.45;
  const stallZ = 2.08;
  const counterTopY = 0.94;
  const westStall = buildVerandaStallFrame(
    westX,
    stallZ,
    'IHAWAN & LECHON',
    'IHAWAN & LECHON',
    'Charcoal-Roasted Pinoy Favorites',
    [
      ['Lechon Baboy Platter', 'P540'],
      ['Chicken Inasal Meal', 'P235'],
      ['Kamayan Boodle Fight', 'P1,290'],
      ['Garlic Rice & Sarsa', 'P75'],
    ],
    1 // Menu stand faces toward central entrance aisle
  );

  // Brick-lined Lechon Roasting Pit with glowing charcoal bed
  const lechonPit = new THREE.Group();
  lechonPit.position.set(0.08, counterTopY, -0.02);

  const pitWallF = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.2, 0.08), brickPitM);
  pitWallF.position.set(0, 0.1, 0.28);
  const pitWallB = pitWallF.clone();
  pitWallB.position.z = -0.28;
  const pitWallL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.56), brickPitM);
  pitWallL.position.set(-0.67, 0.1, 0);
  const pitWallR = pitWallL.clone();
  pitWallR.position.x = 0.67;
  lechonPit.add(pitWallF, pitWallB, pitWallL, pitWallR);

  const lechonEmbers = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.09, 0.48), emberBedM);
  lechonEmbers.position.y = 0.065;
  lechonPit.add(lechonEmbers);

  // Twin forged iron Y-cradles holding the rotating Lechon spit
  for (const sx of [-0.66, 0.66]) {
    const stanchion = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.52, 6), ironGrillM);
    stanchion.position.set(sx, 0.36, 0);
    lechonPit.add(stanchion);
    const fork = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.014, 5, 8, Math.PI), ironGrillM);
    fork.rotation.z = Math.PI;
    fork.rotation.y = Math.PI / 2;
    fork.position.set(sx, 0.61, 0);
    lechonPit.add(fork);
  }

  // Slow-rotating Hero Whole Crispy Lechon
  const lechonSpit = buildWholeLechon(1.0);
  lechonSpit.position.set(0, 0.58, 0);
  markDynamicSubtree(lechonSpit);
  lechonPit.add(lechonSpit);
  westStall.add(lechonPit);

  // Side Carving Board with sliced golden-skin lechon & liver sarsa bowl
  const carveBoard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.035, 0.34), timberMat);
  carveBoard.position.set(0.92, counterTopY + 0.018, 0.14);
  westStall.add(carveBoard);
  for (let s = 0; s < 4; s++) {
    const sliceMeat = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.038, 0.14), lechonMeatM);
    sliceMeat.position.set(0.78 + s * 0.068, counterTopY + 0.052, 0.15);
    sliceMeat.rotation.y = 0.15;
    westStall.add(sliceMeat);
    const sliceCrust = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.014, 0.142), lechonSkinM);
    sliceCrust.position.set(0.78 + s * 0.068, counterTopY + 0.074, 0.15);
    sliceCrust.rotation.y = 0.15;
    westStall.add(sliceCrust);
  }
  const sarsaBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.044, 0.045, 8), ceramicWhiteM);
  sarsaBowl.position.set(1.08, counterTopY + 0.055, 0.04);
  westStall.add(sarsaBowl);
  const sarsaFill = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.01, 8), adoboSauceM);
  sarsaFill.position.set(1.08, counterTopY + 0.075, 0.04);
  westStall.add(sarsaFill);

  // Charcoal Chicken Inasal Grill Station on West Wing of the Ihawan Counter
  const grillGroup = new THREE.Group();
  grillGroup.position.set(-1.18, counterTopY, 0.02);
  const grillBox = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.17, 0.54), ironGrillM);
  grillBox.position.y = 0.085;
  grillGroup.add(grillBox);
  const grillEmbers = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.06, 0.46), emberBedM);
  grillEmbers.position.y = 0.155;
  grillGroup.add(grillEmbers);

  // Slotted iron grill bars
  for (let b = -3; b <= 3; b++) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.86, 5), ironGrillM);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.2, b * 0.065);
    grillGroup.add(bar);
  }
  // 4 glossy annatto Chicken Inasal skewers sizzling over the grate
  for (let q = 0; q < 4; q++) {
    const inasal = buildChickenInasal(1.02);
    inasal.position.set(-0.28 + q * 0.19, 0.24, (q % 2 === 0 ? -0.05 : 0.06));
    inasal.rotation.y = Math.PI / 2 + (q % 2 === 0 ? 0.08 : -0.08);
    grillGroup.add(inasal);
  }
  westStall.add(grillGroup);

  const westEmberGlow = addGlow(westStall, -0.35, counterTopY + 0.42, 0.05, 3.2, gFire, true);
  markDynamicSubtree(westEmberGlow);

  // Rising grill smoke & roast steam columns at West Stall
  spawnSteamColumn(westX + 0.08, counterTopY + 0.72, stallZ, 6, 1.35, 0.42);
  spawnSteamColumn(westX - 1.18, counterTopY + 0.36, stallZ + 0.02, 5, 1.15, 0.36);

  // =========================================================================
  // 2. EAST FRONT-VERANDA STALL: PALAYOK, BILAO, LUMPIA, HALO-HALO & KAKANIN
  //    World center (+4.45, 0, 2.08) — symmetrical counterpart on East terrace
  // =========================================================================
  const eastX = 4.45;
  const eastStall = buildVerandaStallFrame(
    eastX,
    stallZ,
    'PALAYOK & HALO-HALO',
    'HAPAG PINOY MENU',
    'Classic Fiesta Dishes & Merienda',
    [
      ['Pancit Bilao Fiesta', 'P460'],
      ['Lumpiang Shanghai', 'P265'],
      ['Sinigang / Adobo Pot', 'P390'],
      ['Halo-Halo & Bibingka', 'P195'],
    ],
    -1 // Menu stand faces toward central entrance aisle
  );

  // Twin bubbling Clay Palayok Pots over clay kalan charcoal stoves (Inner West side of East Stall)
  for (const [px, dish] of [
    [-0.78, 'sinigang'],
    [-0.36, 'adobo'],
  ] as [number, 'sinigang' | 'adobo'][]) {
    const kalan = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.11, 10), brickPitM);
    kalan.position.set(px, counterTopY + 0.055, -0.06);
    eastStall.add(kalan);
    const stoveCoal = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 8), emberBedM);
    stoveCoal.position.set(px, counterTopY + 0.105, -0.06);
    eastStall.add(stoveCoal);

    const pot = buildPalayok(dish, 1.18);
    pot.position.set(px, counterTopY + 0.105, -0.06);
    eastStall.add(pot);
  }

  // Center Fiesta Platter Display: Hero Pancit Bilao + Crispy Lumpiang Shanghai
  const heroBilao = buildPancitBilao(0.28);
  heroBilao.position.set(0.24, counterTopY + 0.005, 0.02);
  eastStall.add(heroBilao);

  const heroLumpia = buildLumpiaPlatter(1.06);
  heroLumpia.position.set(0.76, counterTopY + 0.005, 0.1);
  eastStall.add(heroLumpia);

  // East Merienda & Halo-Halo Bar: Tall Parfaits + Bibingka/Kakanin Tray + Sweet Toppings Jars
  const bibingkaTray = buildBibingkaKakanin(1.12);
  bibingkaTray.position.set(1.24, counterTopY + 0.005, 0.12);
  eastStall.add(bibingkaTray);

  for (let h = 0; h < 2; h++) {
    const halo = buildHaloHalo(1.18);
    halo.position.set(1.12 + h * 0.24, counterTopY + 0.005, -0.2);
    eastStall.add(halo);
  }
  // 3 colorful Halo-Halo topping jars along the back rail (ube, macapuno, sweet red beans)
  const jarMats = [ubeM, lecheFlanM, chiliSauceM];
  for (let j = 0; j < 3; j++) {
    const jx = 0.56 + j * 0.16;
    const jarFill = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.11, 8), jarMats[j]);
    jarFill.position.set(jx, counterTopY + 0.065, -0.26);
    eastStall.add(jarFill);
    const jarGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.135, 9), glassParfaitM);
    jarGlass.position.set(jx, counterTopY + 0.072, -0.26);
    eastStall.add(jarGlass);
    const jarLid = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.016, 9), goldMat);
    jarLid.position.set(jx, counterTopY + 0.145, -0.26);
    eastStall.add(jarLid);
  }

  addGlow(eastStall, 0.2, counterTopY + 0.55, 0.0, 2.8, gGold, true);

  // Rising aromatic steam above the simmering Sinigang & Adobo palayok pots
  spawnSteamColumn(eastX - 0.78, counterTopY + 0.34, stallZ - 0.06, 5, 1.05, 0.32);
  spawnSteamColumn(eastX - 0.36, counterTopY + 0.34, stallZ - 0.06, 4, 0.95, 0.28);

  // =========================================================================
  // 3. ALL 11 UMBRELLA COURTYARD TABLES — POLE-SAFE CURATED FILIPINO SPREADS
  //    Tabletop at y = 0.95m, radius = 0.84m, central umbrella pole r = 0.08m
  //    Every dish is placed cleanly at r = 0.28..0.60m so NOTHING hits the pole!
  // =========================================================================
  const tableTopY = 0.952;

  tables.forEach(([tx, tz], tIdx) => {
    const tbl = new THREE.Group();
    tbl.position.set(tx, tableTopY, tz);
    // Slight deterministic per-table rotation aligned with seated diners
    const rotY = (tIdx * 1.17) % (Math.PI * 2);
    tbl.rotation.y = rotY;

    const theme = tIdx % 4;

    if (theme === 0) {
      // --- KAMAYAN BANANA-LEAF BOODLE FIGHT SPREAD (Tables 0, 4, 8) ---
      // 3 overlapping emerald banana-leaf mats framing the umbrella pole cleanly
      for (let l = 0; l < 3; l++) {
        const a = (l / 3) * Math.PI * 2 + 0.35;
        const leafMatMesh = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.008, 0.34), bananaLeafM);
        leafMatMesh.position.set(Math.cos(a) * 0.42, 0.005 + l * 0.001, Math.sin(a) * 0.42);
        leafMatMesh.rotation.y = -a + Math.PI / 2;
        tbl.add(leafMatMesh);
      }

      // Steamed white rice mounds along the banana leaves
      for (let r = 0; r < 3; r++) {
        const a = (r / 3) * Math.PI * 2 + 0.35;
        const riceMound = new THREE.Mesh(
          new THREE.SphereGeometry(0.115, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.5),
          riceMoundMat(riceM)
        );
        riceMound.scale.set(1.25, 0.58, 0.85);
        riceMound.position.set(Math.cos(a) * 0.43, 0.01, Math.sin(a) * 0.43);
        riceMound.rotation.y = -a + Math.PI / 2;
        tbl.add(riceMound);
      }

      // Sliced Crispy Lechon cluster on North-East banana leaf
      for (let s = 0; s < 4; s++) {
        const lx = 0.34 + (s - 1.5) * 0.055;
        const lz = -0.28 + (s % 2) * 0.04;
        const meat = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.032, 0.095), lechonMeatM);
        meat.position.set(lx, 0.025, lz);
        meat.rotation.y = 0.4;
        tbl.add(meat);
        const skin = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.012, 0.098), lechonSkinM);
        skin.position.set(lx, 0.044, lz);
        skin.rotation.y = 0.4;
        tbl.add(skin);
      }

      // Two charcoal-grilled Chicken Inasal skewers on South-West leaf
      for (let q = 0; q < 2; q++) {
        const inasal = buildChickenInasal(0.86);
        inasal.position.set(-0.36 + q * 0.08, 0.042, 0.28 + q * 0.1);
        inasal.rotation.y = 0.8;
        tbl.add(inasal);
      }

      // Tomatoes, salted eggs & vinegar sawsawan dipping saucers
      for (let g = 0; g < 4; g++) {
        const a = g * 1.55 + 0.9;
        const tom = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), tomatoM);
        tom.scale.set(1, 0.65, 1);
        tom.position.set(Math.cos(a) * 0.46, 0.024, Math.sin(a) * 0.46);
        tbl.add(tom);
      }
      const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.038, 0.026, 8), ceramicWhiteM);
      saucer.position.set(-0.32, 0.022, -0.26);
      tbl.add(saucer);
      const vinegar = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.008, 8), adoboSauceM);
      vinegar.position.set(-0.32, 0.034, -0.26);
      tbl.add(vinegar);

      spawnSteamColumn(tx, tableTopY + 0.14, tz, 2, 0.65, 0.24);
    } else if (theme === 1) {
      // --- FIESTA PANCIT BILAO & LUMPIANG SHANGHAI TABLE (Tables 1, 5, 9) ---
      const bilao = buildPancitBilao(0.24);
      bilao.position.set(0.38, 0, 0.06);
      tbl.add(bilao);

      const lumpia = buildLumpiaPlatter(0.92);
      lumpia.position.set(-0.38, 0, -0.06);
      tbl.add(lumpia);

      // Two individual rice bowls & side dipping saucers for the seated diners
      const bowl1 = buildRiceBowl();
      bowl1.position.set(0.04, 0, 0.44);
      const bowl2 = buildRiceBowl();
      bowl2.position.set(-0.04, 0, -0.44);
      tbl.add(bowl1, bowl2);

      // Accompanying Halo-Halo refresher cup
      const halo = buildHaloHalo(0.88);
      halo.position.set(-0.34, 0, 0.32);
      tbl.add(halo);
    } else if (theme === 2) {
      // --- CLAY-POT SINIGANG & PORK ADOBO COMFORT TABLE (Tables 2, 6, 10) ---
      const sinigangPot = buildPalayok('sinigang', 1.05);
      sinigangPot.position.set(0.34, 0, 0.12);
      tbl.add(sinigangPot);

      const adoboPot = buildPalayok('adobo', 0.96);
      adoboPot.position.set(-0.34, 0, -0.1);
      tbl.add(adoboPot);

      const bowl1 = buildRiceBowl();
      bowl1.position.set(-0.18, 0, 0.42);
      const bowl2 = buildRiceBowl();
      bowl2.position.set(0.22, 0, -0.4);
      tbl.add(bowl1, bowl2);

      const inasalSide = buildChickenInasal(0.78);
      inasalSide.position.set(0.42, 0.035, -0.26);
      inasalSide.rotation.y = 0.5;
      tbl.add(inasalSide);

      // World-space steam over the hot Sinigang clay pot
      const sinWorldX = tx + Math.cos(rotY) * 0.34 + Math.sin(rotY) * 0.12;
      const sinWorldZ = tz - Math.sin(rotY) * 0.34 + Math.cos(rotY) * 0.12;
      spawnSteamColumn(sinWorldX, tableTopY + 0.22, sinWorldZ, 3, 0.72, 0.24);
    } else {
      // --- MERIENDA HALO-HALO & BIBINGKA / KAKANIN TABLE (Tables 3, 7) ---
      const bibingka = buildBibingkaKakanin(1.08);
      bibingka.position.set(0.36, 0, 0.05);
      tbl.add(bibingka);

      const halo1 = buildHaloHalo(1.04);
      halo1.position.set(-0.36, 0, 0.16);
      const halo2 = buildHaloHalo(0.98);
      halo2.position.set(-0.32, 0, -0.24);
      tbl.add(halo1, halo2);

      const lumpiaSnack = buildLumpiaPlatter(0.84);
      lumpiaSnack.position.set(0.18, 0, -0.38);
      tbl.add(lumpiaSnack);
    }

    root.add(tbl);
  });

  // =========================================================================
  // ZERO-GC PER-FRAME ANIMATION RUNTIME
  // =========================================================================
  const update = (t: number, dt: number) => {
    // 1. Slow continuous spit rotation of the whole Crispy Lechon
    lechonSpit.rotation.x += dt * 0.42;

    // 2. Organic pulsing glow on charcoal roasting embers & grill aura
    const emberPulse = 1.35 + 0.35 * Math.sin(t * 2.8) + 0.15 * Math.sin(t * 6.3);
    emberBedM.emissiveIntensity = emberPulse;
    const glowScale = 3.0 + 0.35 * Math.sin(t * 3.1);
    westEmberGlow.scale.set(glowScale, glowScale, 1);

    // 3. Rising translucent steam wisps above hot grills, palayok pots & boodle tables
    for (let i = 0; i < steamWisps.length; i++) {
      const w = steamWisps[i];
      const life = (t * w.speed + w.phase) % 1;
      const fade = Math.sin(life * Math.PI);
      w.sprite.position.set(
        w.baseX + Math.sin(t * 1.4 + w.phase * 6.28) * w.driftAmp * (0.4 + life),
        w.baseY + life * w.riseHeight,
        w.baseZ + Math.cos(t * 1.1 + w.phase * 4.7) * w.driftAmp * (0.4 + life)
      );
      const sc = w.baseScale * (0.55 + life * 1.25);
      w.sprite.scale.set(sc, sc, 1);
      (w.sprite.material as THREE.SpriteMaterial).opacity = fade * 0.34;
    }
  };

  return { update };
}

function riceMoundMat(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  return mat;
}
