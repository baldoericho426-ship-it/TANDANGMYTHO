import * as THREE from 'three';
import { ParkCollisionWorld } from './CollisionSystem';
import { FEAST_HALL_SPEC, type SunriseCrestStallSpec } from './FeastHallBuilder';
import { getDetailedHumanGeometries } from './RealisticHumanBuilder';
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
    ctx.fillStyle = '#5da145';
    ctx.fillRect(0, h * 0.48, w, h * 0.04);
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

/**
 * Populates the Option 4: "Sunrise Crest" Dap-ay Feast Hall with:
 * 1. Six integrated open-front palengke stall counters, sculpted Filipino spreads & rising steam
 * 2. Six animated full-body Filipino food sellers (tindero & tindera) cooking inside each bay
 * 3. Four spaced courtyard dining tables with centered shared fiesta spreads & 16 place settings
 * 4. Ten animated Mezzanine Sky-Deck guests (balcony viewers, high-top diners & Sunset Bar guests)
 */
export function buildFeastHallFood(ctx: FeastHallFoodContext): FeastHallFoodRuntime {
  const { scene, tables, addGlow, gFire, gGold, timberMat, goldMat, maxAniso } = ctx;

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
  const lechonMeatM = new THREE.MeshStandardMaterial({ color: 0xe6c4a4, roughness: 0.62 });
  const inasalM = new THREE.MeshPhysicalMaterial({
    color: 0xd95e16,
    emissive: 0x3d1403,
    emissiveIntensity: 0.22,
    roughness: 0.3,
    clearcoat: 0.65,
    clearcoatRoughness: 0.25,
  });
  const pancitM = new THREE.MeshStandardMaterial({ color: 0xe29f3b, roughness: 0.44, metalness: 0.04 });
  const lumpiaM = new THREE.MeshStandardMaterial({ color: 0xc97b24, roughness: 0.36, metalness: 0.05 });
  const terracottaM = new THREE.MeshStandardMaterial({ color: 0x9c4529, roughness: 0.84, metalness: 0.04 });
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
  const riceM = new THREE.MeshStandardMaterial({ color: 0xfaf4e8, roughness: 0.82 });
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
  const shavedIceM = new THREE.MeshStandardMaterial({ color: 0xf2f7ff, roughness: 0.46 });
  const glassParfaitM = new THREE.MeshStandardMaterial({
    color: 0xdff2ff,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const bibingkaM = new THREE.MeshStandardMaterial({ color: 0xe6ad4c, roughness: 0.72 });
  const kutsintaM = new THREE.MeshStandardMaterial({ color: 0xb85214, roughness: 0.28 });
  const ceramicWhiteM = new THREE.MeshStandardMaterial({ color: 0xf4ecdc, roughness: 0.28 });
  const chiliSauceM = new THREE.MeshStandardMaterial({
    color: 0xc82218,
    emissive: 0x3a0502,
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });
  const calamansiM = new THREE.MeshStandardMaterial({ color: 0x5aa82c, roughness: 0.52 });
  const tomatoM = new THREE.MeshStandardMaterial({ color: 0xd93025, roughness: 0.36 });
  const shrimpM = new THREE.MeshStandardMaterial({ color: 0xf26b4e, roughness: 0.35 });
  const saltedEggYolkM = new THREE.MeshStandardMaterial({ color: 0xff8c1a, roughness: 0.42 });
  const ironGrillM = new THREE.MeshStandardMaterial({ color: 0x262225, metalness: 0.82, roughness: 0.44 });
  const brickPitM = new THREE.MeshStandardMaterial({ color: 0x6b2f24, roughness: 0.9 });
  const bambooM = new THREE.MeshStandardMaterial({ color: 0xc8a462, roughness: 0.72 });
  const emberBedM = new THREE.MeshStandardMaterial({
    map: emberTex,
    emissiveMap: emberTex,
    emissive: new THREE.Color(0xff5a12),
    emissiveIntensity: 1.55,
    roughness: 0.88,
  });
  const sawaliM = new THREE.MeshStandardMaterial({ map: bilaoTex, color: 0xb88a4e, roughness: 0.86 });
  const stonePlinthM = new THREE.MeshStandardMaterial({ color: 0xd0c2a8, roughness: 0.84 });
  const stoneLipM = new THREE.MeshStandardMaterial({ color: 0xe5d9c3, roughness: 0.52, metalness: 0.05 });
  const copperShadeM = new THREE.MeshStandardMaterial({
    color: 0x824c24,
    roughness: 0.32,
    metalness: 0.8,
    side: THREE.DoubleSide,
  });
  const warmTaskBulbM = new THREE.MeshStandardMaterial({
    color: 0xfff4d6,
    emissive: 0xffca6a,
    emissiveIntensity: 1.55,
    roughness: 0.2,
  });
  const kwekOrangeM = new THREE.MeshStandardMaterial({ color: 0xf46a18, roughness: 0.42 });
  const cornYellowM = new THREE.MeshStandardMaterial({ color: 0xf2c938, roughness: 0.48 });
  const bukoGreenM = new THREE.MeshStandardMaterial({ color: 0x3f8432, roughness: 0.52 });
  const bukoPandanJuiceM = new THREE.MeshStandardMaterial({
    color: 0x4bc462,
    emissive: 0x164a1f,
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });
  const sagoGulamanJuiceM = new THREE.MeshStandardMaterial({
    color: 0x8a3a14,
    emissive: 0x2b1004,
    emissiveIntensity: 0.22,
    roughness: 0.2,
  });
  const calamansiJuiceM = new THREE.MeshStandardMaterial({
    color: 0xebd147,
    emissive: 0x453a08,
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });
  const fishSilverM = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.34, metalness: 0.48 });
  const squidCreamM = new THREE.MeshStandardMaterial({ color: 0xe8c7b2, roughness: 0.44 });
  const iceBedM = new THREE.MeshStandardMaterial({ color: 0xdff2ff, roughness: 0.35, metalness: 0.08 });
  const waffleConeM = new THREE.MeshStandardMaterial({ color: 0xd49a54, roughness: 0.68 });
  const sorbetesCartBlueM = new THREE.MeshStandardMaterial({ color: 0x1e5c8a, roughness: 0.45 });
  const sorbetesCartRedM = new THREE.MeshStandardMaterial({ color: 0xa62632, roughness: 0.45 });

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
        baseX: x + Math.sin(i * 2.4 + x) * 0.06,
        baseY: y,
        baseZ: z + Math.cos(i * 1.9 + z) * 0.06,
        phase: i / count + (Math.abs(x * 0.17 + z * 0.11) % 1),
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

  const buildWholeLechon = (scale = 1): THREE.Group => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), lechonSkinM);
    body.scale.set(1.75, 0.88, 0.92);
    g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), lechonSkinM);
    head.scale.set(1.15, 0.92, 0.92);
    head.position.set(0.42, 0.04, 0);
    g.add(head);
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.068, 0.11, 8), lechonSkinM);
    snout.rotation.z = -Math.PI / 2;
    snout.position.set(0.56, 0.02, 0);
    g.add(snout);
    for (const sz of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.12, 5), lechonSkinM);
      ear.position.set(0.37, 0.14, sz * 0.085);
      ear.rotation.set(sz * 0.35, 0, -0.45);
      g.add(ear);
    }
    const apple = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), tomatoM);
    apple.position.set(0.57, -0.025, 0);
    g.add(apple);
    for (const lx of [-0.26, 0.22]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.22, 6), lechonSkinM);
        leg.position.set(lx, -0.15, sz * 0.12);
        leg.rotation.set(sz * 0.28, 0, lx > 0 ? 0.38 : -0.38);
        g.add(leg);
      }
    }
    const spitPole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.48, 7), bambooM);
    spitPole.rotation.z = Math.PI / 2;
    g.add(spitPole);
    g.scale.setScalar(scale);
    return g;
  };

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
    g.scale.setScalar(scale);
    return g;
  };

  const buildPancitBilao = (radius = 0.25): THREE.Group => {
    const g = new THREE.Group();
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.9, 0.032, 14), bilaoM);
    tray.position.y = 0.016;
    g.add(tray);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.016, 6, 18), bambooM);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.032;
    g.add(rim);
    const liner = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.92, 14), bananaLeafM);
    liner.rotation.x = -Math.PI / 2;
    liner.position.y = 0.034;
    g.add(liner);
    const mound = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 0.78, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      pancitM
    );
    mound.scale.set(1, 0.34, 1);
    mound.position.y = 0.032;
    g.add(mound);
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
      }
    }
    return g;
  };

  const buildLumpiaPlatter = (scale = 1): THREE.Group => {
    const g = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.022, 12), ceramicWhiteM);
    plate.position.y = 0.011;
    g.add(plate);
    const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.145, 10), bananaLeafM);
    leaf.rotation.x = -Math.PI / 2;
    leaf.position.y = 0.024;
    g.add(leaf);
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
    const dipCup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.034, 8), ceramicWhiteM);
    dipCup.position.set(0.088, 0.038, 0.03);
    g.add(dipCup);
    const dipSauce = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.01, 8), chiliSauceM);
    dipSauce.position.set(0.088, 0.053, 0.03);
    g.add(dipSauce);
    g.scale.setScalar(scale);
    return g;
  };

  const buildPalayok = (dish: 'sinigang' | 'adobo', scale = 1): THREE.Group => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(palayokGeo, terracottaM));
    const liquid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.112, 0.112, 0.016, 12),
      dish === 'sinigang' ? sinigangBrothM : adoboSauceM
    );
    liquid.position.y = 0.138;
    g.add(liquid);
    if (dish === 'sinigang') {
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1;
        const sh = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.011, 5, 8, Math.PI * 1.35), shrimpM);
        sh.rotation.x = Math.PI / 2;
        sh.rotation.z = a;
        sh.position.set(Math.cos(a) * 0.052, 0.148, Math.sin(a) * 0.052);
        g.add(sh);
      }
    } else {
      for (let i = 0; i < 4; i++) {
        const a = i * 1.55 + 0.3;
        const chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.028, 0), lechonSkinM);
        chunk.scale.set(1.15, 0.72, 0.95);
        chunk.position.set(Math.cos(a) * 0.048, 0.15, Math.sin(a) * 0.048);
        g.add(chunk);
      }
    }
    const ladle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.22, 5), timberMat);
    ladle.position.set(0.09, 0.2, 0.04);
    ladle.rotation.z = -0.58;
    ladle.rotation.x = 0.2;
    g.add(ladle);
    g.scale.setScalar(scale);
    return g;
  };

  const buildHaloHalo = (scale = 1): THREE.Group => {
    const g = new THREE.Group();
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.048, 0.018, 10), glassParfaitM);
    foot.position.y = 0.009;
    g.add(foot);
    const layer1 = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.032, 0.045, 9), chiliSauceM);
    layer1.position.y = 0.078;
    g.add(layer1);
    const layer2 = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, 0.042, 9), kutsintaM);
    layer2.position.y = 0.12;
    g.add(layer2);
    const iceCone = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.052, 0.068, 10), shavedIceM);
    iceCone.position.y = 0.172;
    g.add(iceCone);
    const ubeScoop = new THREE.Mesh(new THREE.SphereGeometry(0.034, 9, 8), ubeM);
    ubeScoop.position.set(-0.018, 0.242, 0.01);
    g.add(ubeScoop);
    const flan = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.024, 0.032), lecheFlanM);
    flan.position.set(0.022, 0.236, -0.01);
    flan.rotation.y = 0.45;
    g.add(flan);
    const spoon = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.005, 0.14, 5), goldMat);
    spoon.position.set(0.042, 0.24, 0.02);
    spoon.rotation.z = -0.34;
    g.add(spoon);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.036, 0.168, 12, 1, true), glassParfaitM);
    cup.position.y = 0.132;
    cup.renderOrder = 3;
    g.add(cup);
    g.scale.setScalar(scale);
    return g;
  };

  const buildBibingkaKakanin = (scale = 1): THREE.Group => {
    const g = new THREE.Group();
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.022, 12), bilaoM);
    tray.position.y = 0.011;
    g.add(tray);
    const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), bananaLeafM);
    leaf.rotation.x = -Math.PI / 2;
    leaf.position.y = 0.024;
    g.add(leaf);
    const cake = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.084, 0.036, 12), bibingkaM);
    cake.position.set(-0.035, 0.042, 0.01);
    g.add(cake);
    const butter = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.006, 10), lecheFlanM);
    butter.position.set(-0.035, 0.062, 0.01);
    g.add(butter);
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
    }
    g.scale.setScalar(scale);
    return g;
  };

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

  // =========================================================================
  // 1. SIX INTEGRATED OPEN-FRONT PALENGKE COUNTERS & FILIPINO FOOD SPREADS
  //    Nested directly inside the 6 glowing Sunrise Crest ground bays!
  //    (No redundant outer stall roofs — sheltered by the U-Mezzanine slab!)
  // =========================================================================
  const padY = FEAST_HALL_SPEC.courtyardPad.floorY; // 0.025m
  const bayCeilingY = FEAST_HALL_SPEC.mezzanine.floorY - 0.3; // 2.80m

  const buildIntegratedBayCounter = (
    spec: SunriseCrestStallSpec
  ): { group: THREE.Group; counterY: number; toWorld: (lx: number, ly: number, lz: number) => THREE.Vector3 } => {
    const g = new THREE.Group();
    g.position.set(spec.counterX, padY, spec.counterZ);
    g.rotation.y = spec.yaw;

    const w = spec.counterW;
    const d = spec.counterD;
    const h = 0.86;

    // Grounded stone plinth skirt + dark oiled Narra counter cabinet + woven bamboo sawali front panels
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, d), stonePlinthM);
    base.position.y = 0.09;
    base.receiveShadow = true;
    g.add(base);

    const body = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, h - 0.16, d - 0.06), timberMat);
    body.position.y = 0.16 + (h - 0.16) * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const panelCount = w > 2.4 ? 3 : 2;
    const panelW = (w - 0.32) / panelCount - 0.08;
    for (let i = 0; i < panelCount; i++) {
      const px = -w * 0.5 + 0.18 + (i + 0.5) * ((w - 0.36) / panelCount);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(panelW, 0.46, 0.036), sawaliM);
      panel.position.set(px, 0.48, d * 0.5 - 0.02);
      g.add(panel);
    }

    // Thick limestone lip + butcher-block Narra serving countertop (top at local y = 0.92m -> world 0.945m)
    const lip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.024, d + 0.12), stoneLipM);
    lip.position.y = h - 0.01;
    g.add(lip);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.068, d + 0.1), timberMat);
    top.position.y = h + 0.025;
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);

    // Twin warm copper pendant counter lamps hanging cleanly from the Sunrise Crest bay ceiling!
    const cordLen = bayCeilingY - padY - (h + 1.28);
    const lampOffset = Math.min(0.68, w * 0.28);
    for (const lx of [-lampOffset, lampOffset]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, cordLen, 5), ironGrillM);
      cord.position.set(lx, h + 1.28 + cordLen * 0.5, 0.05);
      g.add(cord);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.1, 10, 1, true), copperShadeM);
      shade.position.set(lx, h + 1.24, 0.05);
      g.add(shade);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.038, 7, 6), warmTaskBulbM);
      bulb.position.set(lx, h + 1.2, 0.05);
      g.add(bulb);
    }

    root.add(g);
    g.updateMatrixWorld(true);
    const toWorld = (lx: number, ly: number, lz: number) =>
      new THREE.Vector3(lx, ly, lz).applyMatrix4(g.matrixWorld);

    return { group: g, counterY: h + 0.06, toWorld };
  };

  let lechonSpit: THREE.Group | null = null;
  let westEmberGlow: THREE.Sprite | null = null;

  for (const spec of FEAST_HALL_SPEC.stalls) {
    const { group: st, counterY: cy, toWorld } = buildIntegratedBayCounter(spec);

    if (spec.id === 'ihawan_lechon') {
      // STALL 1 (NW REAR-LEFT SAFFRON MARQUEE): LECHON ROASTING PIT & CHICKEN INASAL IHAWAN
      const lechonPit = new THREE.Group();
      lechonPit.position.set(0.32, cy, -0.02);

      const pitWallF = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.18, 0.07), brickPitM);
      pitWallF.position.set(0, 0.09, 0.24);
      const pitWallB = pitWallF.clone();
      pitWallB.position.z = -0.24;
      const pitWallL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.18, 0.48), brickPitM);
      pitWallL.position.set(-0.58, 0.09, 0);
      const pitWallR = pitWallL.clone();
      pitWallR.position.x = 0.58;
      lechonPit.add(pitWallF, pitWallB, pitWallL, pitWallR);

      const lechonEmbers = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.42), emberBedM);
      lechonEmbers.position.y = 0.06;
      lechonPit.add(lechonEmbers);

      for (const sx of [-0.57, 0.57]) {
        const stanchion = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.48, 6), ironGrillM);
        stanchion.position.set(sx, 0.32, 0);
        lechonPit.add(stanchion);
      }

      lechonSpit = buildWholeLechon(0.86);
      lechonSpit.position.set(0, 0.52, 0);
      markDynamicSubtree(lechonSpit);
      lechonPit.add(lechonSpit);
      st.add(lechonPit);

      // Charcoal Chicken Inasal Grill Station on Left wing of counter
      const grillGroup = new THREE.Group();
      grillGroup.position.set(-0.78, cy, 0.02);
      const grillBox = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.15, 0.48), ironGrillM);
      grillBox.position.y = 0.075;
      grillGroup.add(grillBox);
      const grillEmbers = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.4), emberBedM);
      grillEmbers.position.y = 0.14;
      grillGroup.add(grillEmbers);
      for (let q = 0; q < 3; q++) {
        const inasal = buildChickenInasal(0.95);
        inasal.position.set(-0.2 + q * 0.2, 0.21, q % 2 === 0 ? -0.04 : 0.05);
        inasal.rotation.y = Math.PI / 2;
        grillGroup.add(inasal);
      }
      st.add(grillGroup);

      westEmberGlow = addGlow(st, 0.0, cy + 0.38, 0.05, 2.8, gFire, true);
      markDynamicSubtree(westEmberGlow);

      const s1 = toWorld(0.32, cy + 0.65, 0);
      const s2 = toWorld(-0.78, cy + 0.34, 0.02);
      spawnSteamColumn(s1.x, s1.y, s1.z, 5, 1.15, 0.38);
      spawnSteamColumn(s2.x, s2.y, s2.z, 4, 0.95, 0.32);
    } else if (spec.id === 'palayok_halohalo') {
      // STALL 2 (NE REAR-RIGHT CREAM-GOLD MARQUEE): PALAYOK, PANCIT BILAO, LUMPIA & HALO-HALO
      for (const [px, dish] of [
        [-0.86, 'sinigang'],
        [-0.44, 'adobo'],
      ] as [number, 'sinigang' | 'adobo'][]) {
        const kalan = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.1, 10), brickPitM);
        kalan.position.set(px, cy + 0.05, -0.04);
        st.add(kalan);
        const coal = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 8), emberBedM);
        coal.position.set(px, cy + 0.095, -0.04);
        st.add(coal);
        const pot = buildPalayok(dish, 1.12);
        pot.position.set(px, cy + 0.095, -0.04);
        st.add(pot);
      }

      const heroBilao = buildPancitBilao(0.26);
      heroBilao.position.set(0.08, cy + 0.004, 0.02);
      st.add(heroBilao);

      const heroLumpia = buildLumpiaPlatter(0.98);
      heroLumpia.position.set(0.56, cy + 0.004, 0.08);
      st.add(heroLumpia);

      const bibingkaTray = buildBibingkaKakanin(1.0);
      bibingkaTray.position.set(0.98, cy + 0.004, 0.08);
      st.add(bibingkaTray);

      for (let h = 0; h < 2; h++) {
        const halo = buildHaloHalo(1.12);
        halo.position.set(0.84 + h * 0.22, cy + 0.004, -0.18);
        st.add(halo);
      }

      addGlow(st, 0.15, cy + 0.45, 0.0, 2.4, gGold, true);
      const p1 = toWorld(-0.86, cy + 0.32, -0.04);
      const p2 = toWorld(-0.44, cy + 0.32, -0.04);
      spawnSteamColumn(p1.x, p1.y, p1.z, 4, 0.95, 0.3);
      spawnSteamColumn(p2.x, p2.y, p2.z, 3, 0.85, 0.26);
    } else if (spec.id === 'sisig_bulalo') {
      // STALL 3 (WEST MID-COURTYARD CRIMSON-GOLD MARQUEE): SIZZLING SISIG & STEAMING BULALO
      const kalan = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.14, 12), brickPitM);
      kalan.position.set(-0.78, cy + 0.07, -0.04);
      st.add(kalan);
      const coal = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.025, 10), emberBedM);
      coal.position.set(-0.78, cy + 0.135, -0.04);
      st.add(coal);
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.22, 14), ironGrillM);
      pot.position.set(-0.78, cy + 0.25, -0.04);
      st.add(pot);
      const broth = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.015, 12), sinigangBrothM);
      broth.position.set(-0.78, cy + 0.34, -0.04);
      st.add(broth);
      for (const [cx, cz] of [
        [-0.84, -0.08],
        [-0.7, 0.01],
      ]) {
        const corn = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.06, 8), cornYellowM);
        corn.rotation.z = 0.45;
        corn.position.set(cx, cy + 0.355, cz);
        st.add(corn);
      }

      for (let p = 0; p < 3; p++) {
        const sx = -0.05 + p * 0.48;
        const sz = p === 1 ? -0.08 : 0.08;
        const trivet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.024, 0.21), timberMat);
        trivet.position.set(sx, cy + 0.012, sz);
        st.add(trivet);
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.125, 0.022, 12), ironGrillM);
        plate.scale.set(1.08, 1, 0.72);
        plate.position.set(sx, cy + 0.032, sz);
        st.add(plate);
        const sisigMound = new THREE.Mesh(new THREE.SphereGeometry(0.095, 9, 6), lechonSkinM);
        sisigMound.scale.set(1.1, 0.34, 0.75);
        sisigMound.position.set(sx, cy + 0.048, sz);
        st.add(sisigMound);
        const eggWhite = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.008, 9), riceM);
        eggWhite.position.set(sx, cy + 0.072, sz);
        st.add(eggWhite);
        const yolk = new THREE.Mesh(new THREE.SphereGeometry(0.02, 7, 6), saltedEggYolkM);
        yolk.scale.set(1, 0.65, 1);
        yolk.position.set(sx, cy + 0.082, sz);
        st.add(yolk);
      }

      const bulaloPt = toWorld(-0.78, cy + 0.42, -0.04);
      const sisigPt = toWorld(0.45, cy + 0.14, 0.02);
      spawnSteamColumn(bulaloPt.x, bulaloPt.y, bulaloPt.z, 4, 0.95, 0.3);
      spawnSteamColumn(sisigPt.x, sisigPt.y, sisigPt.z, 3, 0.72, 0.24);
    } else if (spec.id === 'seafood_paluto') {
      // STALL 4 (SW COURTYARD-FACING TURQUOISE-CYAN MARQUEE): SEAFOOD PALUTO GRILL
      const iceTray = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.07, 0.46), timberMat);
      iceTray.position.set(-0.58, cy + 0.035, 0.02);
      st.add(iceTray);
      const iceBed = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.38), iceBedM);
      iceBed.position.set(-0.58, cy + 0.075, 0.02);
      st.add(iceBed);
      for (let f = 0; f < 2; f++) {
        const fish = new THREE.Mesh(new THREE.SphereGeometry(0.1, 9, 6), fishSilverM);
        fish.scale.set(1.5, 0.32, 0.52);
        fish.position.set(-0.62, cy + 0.11, -0.06 + f * 0.13);
        fish.rotation.y = 0.16;
        st.add(fish);
      }
      for (let p = 0; p < 4; p++) {
        const prawn = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.012, 6, 9, Math.PI * 1.25), shrimpM);
        prawn.rotation.x = Math.PI / 2;
        prawn.position.set(-0.36 + (p % 2) * 0.07, cy + 0.105, -0.08 + Math.floor(p / 2) * 0.1);
        st.add(prawn);
      }

      const seaGrill = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.15, 0.46), ironGrillM);
      seaGrill.position.set(0.56, cy + 0.075, 0.0);
      st.add(seaGrill);
      const seaCoals = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.38), emberBedM);
      seaCoals.position.set(0.56, cy + 0.145, 0.0);
      st.add(seaCoals);
      const bangusLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.012, 0.2), bananaLeafM);
      bangusLeaf.position.set(0.38, cy + 0.185, 0.0);
      st.add(bangusLeaf);
      const bangusBody = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.038, 0.14), lechonMeatM);
      bangusBody.position.set(0.38, cy + 0.208, 0.0);
      st.add(bangusBody);
      for (let sq = 0; sq < 3; sq++) {
        const squid = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.17, 8), squidCreamM);
        squid.rotation.x = Math.PI / 2;
        squid.position.set(0.68 + sq * 0.1, cy + 0.2, 0.0);
        st.add(squid);
      }

      const seaPt = toWorld(0.56, cy + 0.28, 0.0);
      spawnSteamColumn(seaPt.x, seaPt.y, seaPt.z, 4, 0.95, 0.3);
    } else if (spec.id === 'street_grill') {
      // STALL 5 (EAST MID-COURTYARD SUNLIT-AMBER MARQUEE): KWEK-KWEK WOK & BBQ GRILL
      const wokRing = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.11, 12), ironGrillM);
      wokRing.position.set(-0.78, cy + 0.055, -0.02);
      st.add(wokRing);
      const wok = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 12, 8, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45),
        ironGrillM
      );
      wok.position.set(-0.78, cy + 0.25, -0.02);
      st.add(wok);
      const oil = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.012, 12), lecheFlanM);
      oil.position.set(-0.78, cy + 0.145, -0.02);
      st.add(oil);
      for (let k = 0; k < 7; k++) {
        const ka = (k / 7) * Math.PI * 2;
        const kr = k === 0 ? 0 : 0.11;
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.032, 7, 6), kwekOrangeM);
        ball.position.set(-0.78 + Math.cos(ka) * kr, cy + 0.165, -0.02 + Math.sin(ka) * kr);
        st.add(ball);
      }

      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.04, 0.32), bilaoM);
      rack.position.set(0.0, cy + 0.02, 0.06);
      st.add(rack);
      for (let s = 0; s < 5; s++) {
        const skX = -0.18 + s * 0.09;
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.28, 5), bambooM);
        stick.rotation.x = Math.PI / 2;
        stick.position.set(skX, cy + 0.065, 0.06);
        st.add(stick);
        for (let b = 0; b < 3; b++) {
          const item = new THREE.Mesh(
            new THREE.SphereGeometry(0.026, 7, 5),
            s % 2 === 0 ? kwekOrangeM : inasalM
          );
          item.position.set(skX, cy + 0.068, -0.02 + b * 0.065);
          st.add(item);
        }
      }

      const miniGrill = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.13, 0.42), ironGrillM);
      miniGrill.position.set(0.78, cy + 0.065, 0.0);
      st.add(miniGrill);
      const coals = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.04, 0.34), emberBedM);
      coals.position.set(0.78, cy + 0.125, 0.0);
      st.add(coals);
      for (let q = 0; q < 4; q++) {
        const bbq = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.025, 0.24), inasalM);
        bbq.position.set(0.56 + q * 0.14, cy + 0.165, 0.0);
        st.add(bbq);
      }

      const grillPt = toWorld(0.78, cy + 0.25, 0.0);
      spawnSteamColumn(grillPt.x, grillPt.y, grillPt.z, 4, 0.9, 0.28);
    } else if (spec.id === 'merienda_drinks') {
      // STALL 6 (SE COURTYARD-FACING FIERY RED-ORANGE MARQUEE): SAMALAMIG, SORBETES & KAKANIN
      const juiceMats = [sagoGulamanJuiceM, bukoPandanJuiceM];
      for (let d = 0; d < 2; d++) {
        const dx = -0.84 + d * 0.34;
        const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.08, 10), timberMat);
        stand.position.set(dx, cy + 0.04, -0.08);
        st.add(stand);
        const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.28, 12), juiceMats[d]);
        liquid.position.set(dx, cy + 0.22, -0.08);
        st.add(liquid);
        const glassTank = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.34, 12), glassParfaitM);
        glassTank.position.set(dx, cy + 0.25, -0.08);
        st.add(glassTank);
        const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.022, 12), goldMat);
        lid.position.set(dx, cy + 0.43, -0.08);
        st.add(lid);
      }

      const iceBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.34), sorbetesCartBlueM);
      iceBox.position.set(0.04, cy + 0.1, 0.04);
      st.add(iceBox);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.045, 0.36), sorbetesCartRedM);
      stripe.position.set(0.04, cy + 0.1, 0.04);
      st.add(stripe);
      const scoopMats = [ubeM, cornYellowM];
      for (let c = 0; c < 2; c++) {
        const cx = -0.06 + c * 0.2;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.095, 8), waffleConeM);
        cone.rotation.x = Math.PI;
        cone.position.set(cx, cy + 0.072, 0.25);
        st.add(cone);
        const scoop = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 7), scoopMats[c]);
        scoop.position.set(cx, cy + 0.128, 0.25);
        st.add(scoop);
      }

      // Puffing Bamboo Puto Bumbong Steamer + Golden Bibingka & Halo-Halo
      const steamerTank = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.2), ironGrillM);
      steamerTank.position.set(0.04, cy + 0.07, -0.22);
      st.add(steamerTank);
      for (const bx of [-0.08, 0.08]) {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.18, 8), bambooM);
        tube.position.set(0.04 + bx, cy + 0.21, -0.22);
        st.add(tube);
        const ubeTip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.034, 7), ubeM);
        ubeTip.position.set(0.04 + bx, cy + 0.31, -0.22);
        st.add(ubeTip);
      }

      const kak1 = buildBibingkaKakanin(1.05);
      kak1.position.set(0.68, cy + 0.004, 0.06);
      st.add(kak1);
      const haloSample = buildHaloHalo(1.04);
      haloSample.position.set(0.96, cy + 0.004, -0.14);
      st.add(haloSample);

      const bumbongPt = toWorld(0.04, cy + 0.36, -0.22);
      spawnSteamColumn(bumbongPt.x, bumbongPt.y, bumbongPt.z, 4, 0.9, 0.26);
    }
  }

  // =========================================================================
  // 2. ALL 4 POLE-FREE COURTYARD DINING TABLES WITH CENTERED FIESTA SPREADS
  // =========================================================================
  const tableTopY = FEAST_HALL_SPEC.tableTopY + 0.002;

  tables.forEach(([tx, tz], tIdx) => {
    const tbl = new THREE.Group();
    tbl.position.set(tx, tableTopY, tz);

    const drinkMats = [sagoGulamanJuiceM, bukoPandanJuiceM, calamansiJuiceM, ubeM];
    const viandMats = [lechonSkinM, inasalM, lumpiaM, kwekOrangeM];
    for (let s = 0; s < 4; s++) {
      const a = Math.PI / 4 + s * (Math.PI / 2);
      const px = Math.cos(a) * 0.55;
      const pz = Math.sin(a) * 0.55;

      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.09, 0.014, 12), ceramicWhiteM);
      plate.position.set(px, 0.007, pz);
      tbl.add(plate);

      const rice = new THREE.Mesh(
        new THREE.SphereGeometry(0.048, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.5),
        riceM
      );
      rice.scale.set(1, 0.65, 1);
      rice.position.set(px - Math.sin(a) * 0.032, 0.015, pz + Math.cos(a) * 0.032);
      tbl.add(rice);

      const viand = new THREE.Mesh(
        new THREE.BoxGeometry(0.056, 0.022, 0.042),
        viandMats[(tIdx + s) % viandMats.length]
      );
      viand.rotation.y = -a;
      viand.position.set(px + Math.sin(a) * 0.034, 0.024, pz - Math.cos(a) * 0.034);
      tbl.add(viand);

      const cupA = a - 0.31;
      const cx = Math.cos(cupA) * 0.61;
      const cz = Math.sin(cupA) * 0.61;
      const cupFill = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.02, 0.068, 7),
        drinkMats[(tIdx + s) % drinkMats.length]
      );
      cupFill.position.set(cx, 0.035, cz);
      tbl.add(cupFill);
      const cupGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.023, 0.084, 8), glassParfaitM);
      cupGlass.position.set(cx, 0.042, cz);
      tbl.add(cupGlass);
    }

    const theme = tIdx % 4;
    if (theme === 0) {
      const leafMatMesh = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.008, 0.42), bananaLeafM);
      leafMatMesh.position.set(0, 0.005, 0);
      tbl.add(leafMatMesh);
      const riceRidge = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5),
        riceM
      );
      riceRidge.scale.set(1.8, 0.48, 0.68);
      riceRidge.position.set(0, 0.01, 0);
      tbl.add(riceRidge);
      for (let s = 0; s < 4; s++) {
        const lx = -0.105 + s * 0.07;
        const meat = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.032, 0.095), lechonMeatM);
        meat.position.set(lx, 0.025, 0.13);
        tbl.add(meat);
        const skin = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.013, 0.097), lechonSkinM);
        skin.position.set(lx, 0.044, 0.13);
        tbl.add(skin);
      }
      for (let q = 0; q < 2; q++) {
        const inasal = buildChickenInasal(0.84);
        inasal.position.set(-0.09 + q * 0.18, 0.042, -0.13);
        inasal.rotation.y = 0.18;
        tbl.add(inasal);
      }
      spawnSteamColumn(tx, tableTopY + 0.14, tz, 2, 0.68, 0.24);
    } else if (theme === 1) {
      tbl.add(buildPancitBilao(0.25));
      const lumpia = buildLumpiaPlatter(0.8);
      lumpia.position.set(-0.34, 0, 0.02);
      tbl.add(lumpia);
      const halo = buildHaloHalo(0.92);
      halo.position.set(0.32, 0, -0.04);
      tbl.add(halo);
    } else if (theme === 2) {
      const sinigangPot = buildPalayok('sinigang', 1.05);
      sinigangPot.position.set(-0.14, 0, 0.06);
      tbl.add(sinigangPot);
      const adoboPot = buildPalayok('adobo', 0.96);
      adoboPot.position.set(0.16, 0, -0.06);
      tbl.add(adoboPot);
      const riceBowl = buildRiceBowl();
      riceBowl.position.set(0.02, 0, 0.25);
      tbl.add(riceBowl);
      spawnSteamColumn(tx - 0.14, tableTopY + 0.24, tz + 0.06, 3, 0.74, 0.25);
    } else {
      const bibingka = buildBibingkaKakanin(1.12);
      bibingka.position.set(0.06, 0, 0);
      tbl.add(bibingka);
      const halo1 = buildHaloHalo(1.0);
      halo1.position.set(-0.24, 0, 0.14);
      const halo2 = buildHaloHalo(0.96);
      halo2.position.set(-0.24, 0, -0.14);
      tbl.add(halo1, halo2);
    }

    root.add(tbl);
  });

  // =========================================================================
  // 3. SIX ANIMATED FILIPINO FOOD SELLERS INSIDE THE 6 SUNRISE CREST BAYS
  // =========================================================================
  type SellerRole =
    | 'lechonero'
    | 'kusinera'
    | 'sisig_chef'
    | 'seafood_chef'
    | 'grill_vendor'
    | 'samalamig_vendor';

  interface FoodSellerRig {
    role: SellerRole;
    upperBody: THREE.Group;
    head: THREE.Group;
    leftArm: THREE.Group;
    leftElbow: THREE.Group;
    rightArm: THREE.Group;
    rightElbow: THREE.Group;
    phase: number;
  }

  interface MezzanineGuestRig {
    kind: 'seated' | 'balcony' | 'bar';
    upperBody: THREE.Group;
    head: THREE.Group;
    rightArm: THREE.Group;
    rightElbow: THREE.Group;
    leftArm: THREE.Group;
    leftElbow: THREE.Group;
    phase: number;
  }

  const hGeo = getDetailedHumanGeometries();
  const sellerHairMat = new THREE.MeshStandardMaterial({ color: 0x1b1412, roughness: 0.85 });
  const sellerEyeMat = new THREE.MeshBasicMaterial({ color: 0x151218 });
  const sellerShoeMat = new THREE.MeshStandardMaterial({ color: 0x222022, roughness: 0.72 });
  const sellerPantsDarkMat = new THREE.MeshStandardMaterial({ color: 0x232a36, roughness: 0.82 });
  const sellerSteelMat = new THREE.MeshStandardMaterial({ color: 0xd4dae0, roughness: 0.28, metalness: 0.84 });
  const sellerWhiteClothMat = new THREE.MeshStandardMaterial({ color: 0xf6efe2, roughness: 0.76 });
  const eyeGeo = new THREE.SphereGeometry(0.013, 6, 5);

  const buildCulinaryTool = (
    kind: 'basting_brush' | 'tongs' | 'wooden_ladle' | 'spatula' | 'pamaypay_fan' | 'steel_ladle' | 'drink_cup'
  ): THREE.Group => {
    const tool = new THREE.Group();
    if (kind === 'basting_brush') {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.3, 6), bambooM);
      stick.rotation.x = Math.PI / 2;
      stick.position.set(0, 0, 0.14);
      tool.add(stick);
      const bristles = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.08, 7), lecheFlanM);
      bristles.rotation.x = -Math.PI / 2;
      bristles.position.set(0, 0, 0.3);
      tool.add(bristles);
    } else if (kind === 'tongs') {
      for (const sx of [-0.014, 0.014]) {
        const prong = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, 0.34), sellerSteelMat);
        prong.position.set(sx, 0, 0.16);
        prong.rotation.y = sx > 0 ? -0.05 : 0.05;
        tool.add(prong);
      }
    } else if (kind === 'wooden_ladle') {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.36, 6), timberMat);
      shaft.rotation.x = Math.PI / 2 - 0.35;
      shaft.position.set(0, -0.04, 0.16);
      tool.add(shaft);
      const cup = new THREE.Mesh(
        new THREE.SphereGeometry(0.044, 8, 6, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55),
        timberMat
      );
      cup.position.set(0, -0.11, 0.32);
      tool.add(cup);
    } else if (kind === 'spatula') {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.14, 6), timberMat);
      handle.rotation.x = Math.PI / 2;
      handle.position.set(0, 0, 0.06);
      tool.add(handle);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.008, 0.14), sellerSteelMat);
      blade.position.set(0, -0.006, 0.19);
      tool.add(blade);
    } else if (kind === 'pamaypay_fan') {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.01, 0.16, 6), bambooM);
      stem.rotation.x = Math.PI / 2;
      stem.position.set(0, 0, 0.07);
      tool.add(stem);
      const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.014, 0.24), bilaoM);
      paddle.rotation.y = Math.PI / 4;
      paddle.position.set(0, 0, 0.25);
      tool.add(paddle);
    } else if (kind === 'steel_ladle') {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.32, 6), sellerSteelMat);
      shaft.rotation.x = Math.PI / 2 - 0.4;
      shaft.position.set(0, -0.05, 0.14);
      tool.add(shaft);
      const bowl = new THREE.Mesh(
        new THREE.SphereGeometry(0.038, 8, 6, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55),
        sellerSteelMat
      );
      bowl.position.set(0, -0.11, 0.28);
      tool.add(bowl);
    } else {
      const fill = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.022, 0.08, 8), sagoGulamanJuiceM);
      fill.position.set(0, 0.03, 0.03);
      tool.add(fill);
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.026, 0.1, 9), glassParfaitM);
      cup.position.set(0, 0.04, 0.03);
      tool.add(cup);
    }
    return tool;
  };

  interface SellerSpec {
    role: SellerRole;
    x: number;
    z: number;
    yaw: number;
    skinHex: number;
    shirtHex: number;
    apronHex: number;
    headwear: 'chef_cap' | 'kerchief' | 'bandana' | 'visor' | 'cap';
    headwearHex: number;
    longHair: boolean;
    rightTool: 'basting_brush' | 'tongs' | 'wooden_ladle' | 'spatula' | 'pamaypay_fan' | 'steel_ladle';
    leftTool?: 'tongs' | 'spatula' | 'drink_cup';
    phase: number;
  }

  const SELLER_SPECS: SellerSpec[] = [
    // 1. NW Saffron Bay — Master Lechonero (inside bay behind counter z = -3.18, facing South +Z)
    {
      role: 'lechonero',
      x: -3.55,
      z: -3.96,
      yaw: 0,
      skinHex: 0xd49c72,
      shirtHex: 0xf4ecdc,
      apronHex: 0x73192c,
      headwear: 'chef_cap',
      headwearHex: 0xf8f4ea,
      longHair: false,
      rightTool: 'basting_brush',
      leftTool: 'tongs',
      phase: 0.2,
    },
    // 2. NE Cream-Gold Bay — Palayok & Halo-Halo Kusinera (inside bay behind counter z = -3.18, facing South +Z)
    {
      role: 'kusinera',
      x: 3.35,
      z: -3.96,
      yaw: 0,
      skinHex: 0xe0ac84,
      shirtHex: 0xf7efe0,
      apronHex: 0x1e5c4c,
      headwear: 'kerchief',
      headwearHex: 0xd4a437,
      longHair: true,
      rightTool: 'wooden_ladle',
      phase: 1.4,
    },
    // 3. West Mid-Courtyard Crimson Bay — Sisig & Bulalo Chef (inside bay behind counter x = -5.72, facing East +X)
    {
      role: 'sisig_chef',
      x: -6.5,
      z: -0.25,
      yaw: Math.PI / 2,
      skinHex: 0xc98e62,
      shirtHex: 0xf0eadf,
      apronHex: 0x3b2a22,
      headwear: 'bandana',
      headwearHex: 0xb83622,
      longHair: false,
      rightTool: 'spatula',
      leftTool: 'spatula',
      phase: 2.3,
    },
    // 4. SW Turquoise-Cyan Courtyard Bay — Seafood Paluto Grill Master (inside bay behind counter x = -5.72, facing East +X)
    {
      role: 'seafood_chef',
      x: -6.5,
      z: 4.3,
      yaw: Math.PI / 2,
      skinHex: 0xc88f64,
      shirtHex: 0xdce8f0,
      apronHex: 0x136f85,
      headwear: 'cap',
      headwearHex: 0x0f5568,
      longHair: false,
      rightTool: 'tongs',
      leftTool: 'spatula',
      phase: 3.4,
    },
    // 5. East Mid-Courtyard Sunlit-Amber Bay — Kwek-Kwek & Street Grill Vendor (inside bay behind counter x = +5.72, facing West -X)
    {
      role: 'grill_vendor',
      x: 6.5,
      z: -0.25,
      yaw: -Math.PI / 2,
      skinHex: 0xd89f74,
      shirtHex: 0x263f5c,
      apronHex: 0xc9521e,
      headwear: 'visor',
      headwearHex: 0xe2b64e,
      longHair: false,
      rightTool: 'pamaypay_fan',
      leftTool: 'tongs',
      phase: 4.5,
    },
    // 6. SE Fiery Red-Orange Courtyard Bay — Samalamig & Kakanin Vendor (inside bay behind counter x = +5.72, facing West -X)
    {
      role: 'samalamig_vendor',
      x: 6.5,
      z: 4.3,
      yaw: -Math.PI / 2,
      skinHex: 0xe6b48e,
      shirtHex: 0xf4f0e2,
      apronHex: 0xc44b1e,
      headwear: 'kerchief',
      headwearHex: 0xf2b938,
      longHair: true,
      rightTool: 'steel_ladle',
      leftTool: 'drink_cup',
      phase: 5.5,
    },
  ];

  const sellers: FoodSellerRig[] = [];

  for (const spec of SELLER_SPECS) {
    const skinMat = new THREE.MeshStandardMaterial({ color: spec.skinHex, roughness: 0.68 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: spec.shirtHex, roughness: 0.74 });
    const apronMat = new THREE.MeshStandardMaterial({ color: spec.apronHex, roughness: 0.78 });
    const headwearMat = new THREE.MeshStandardMaterial({ color: spec.headwearHex, roughness: 0.7 });

    const sGroup = new THREE.Group();
    sGroup.position.set(spec.x, padY, spec.z);
    sGroup.rotation.y = spec.yaw;

    const pelvis = new THREE.Mesh(hGeo.pelvis, sellerPantsDarkMat);
    pelvis.position.set(0, 0.82, 0);
    sGroup.add(pelvis);

    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.102, 0.805, 0);
      leg.add(new THREE.Mesh(hGeo.thigh, sellerPantsDarkMat));
      const calf = new THREE.Mesh(hGeo.calf, sellerPantsDarkMat);
      calf.position.y = -0.405;
      leg.add(calf);
      const shoe = new THREE.Mesh(hGeo.shoe, sellerShoeMat);
      shoe.position.set(0, -0.77, 0.032);
      leg.add(shoe);
      sGroup.add(leg);
    }

    const apronSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.04), apronMat);
    apronSkirt.position.set(0, 0.65, 0.115);
    sGroup.add(apronSkirt);

    const upperBody = new THREE.Group();
    upperBody.position.set(0, 0.82, 0);
    sGroup.add(upperBody);

    const torso = new THREE.Mesh(hGeo.torso, shirtMat);
    torso.castShadow = true;
    upperBody.add(torso);
    const collar = new THREE.Mesh(hGeo.collar, sellerWhiteClothMat);
    collar.position.set(0, 0.535, 0.002);
    upperBody.add(collar);

    const apronBib = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.36, 0.036), apronMat);
    apronBib.position.set(0, 0.24, 0.112);
    upperBody.add(apronBib);
    const apronPocket = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.095, 0.02), headwearMat);
    apronPocket.position.set(0, 0.14, 0.13);
    upperBody.add(apronPocket);

    const head = new THREE.Group();
    head.position.set(0, 0.715, 0.006);
    upperBody.add(head);
    head.add(new THREE.Mesh(hGeo.head, skinMat));
    head.add(new THREE.Mesh(spec.longHair ? hGeo.hairFull : hGeo.hairShort, sellerHairMat));
    for (const sx of [-0.036, 0.036]) {
      const eye = new THREE.Mesh(eyeGeo, sellerEyeMat);
      eye.position.set(sx, 0.014, 0.098);
      head.add(eye);
    }

    if (spec.headwear === 'chef_cap') {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.114, 0.118, 0.075, 12), headwearMat);
      band.position.set(0, 0.105, -0.004);
      head.add(band);
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.128, 12, 8), headwearMat);
      puff.scale.set(1.05, 0.72, 1.05);
      puff.position.set(0, 0.175, -0.004);
      head.add(puff);
    } else if (spec.headwear === 'kerchief') {
      const scarf = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.122, 0.055, 12), headwearMat);
      scarf.position.set(0, 0.085, -0.006);
      scarf.rotation.x = -0.18;
      head.add(scarf);
    } else if (spec.headwear === 'bandana') {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.022, 6, 14), headwearMat);
      band.rotation.x = Math.PI / 2 - 0.14;
      band.position.set(0, 0.072, -0.004);
      head.add(band);
    } else if (spec.headwear === 'visor') {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.018, 6, 14), headwearMat);
      band.rotation.x = Math.PI / 2 - 0.08;
      band.position.set(0, 0.068, 0);
      head.add(band);
      const brim = new THREE.Mesh(hGeo.capVisor, headwearMat);
      brim.position.set(0, 0.032, 0.068);
      head.add(brim);
    } else {
      const crown = new THREE.Mesh(hGeo.capCrown, headwearMat);
      crown.position.set(0, 0.022, -0.004);
      head.add(crown);
      const visor = new THREE.Mesh(hGeo.capVisor, headwearMat);
      visor.position.set(0, 0.025, 0.064);
      head.add(visor);
    }

    const mkSellerArm = (side: -1 | 1) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.196, 0.465, 0.01);
      shoulder.add(new THREE.Mesh(hGeo.upperArm, shirtMat));
      const elbow = new THREE.Group();
      elbow.position.set(0, -0.268, 0);
      elbow.rotation.x = -0.65;
      elbow.add(new THREE.Mesh(hGeo.forearm, skinMat));
      const hand = new THREE.Mesh(hGeo.hand, skinMat);
      hand.position.set(0, -0.275, 0.008);
      elbow.add(hand);
      shoulder.add(elbow);
      upperBody.add(shoulder);
      return { shoulder, elbow };
    };

    const rightRig = mkSellerArm(-1);
    const leftRig = mkSellerArm(1);

    const rTool = buildCulinaryTool(spec.rightTool);
    rTool.position.set(0, -0.275, 0.02);
    rightRig.elbow.add(rTool);
    if (spec.leftTool) {
      const lTool = buildCulinaryTool(spec.leftTool);
      lTool.position.set(0, -0.275, 0.02);
      leftRig.elbow.add(lTool);
    }

    markDynamicSubtree(sGroup);
    root.add(sGroup);

    sellers.push({
      role: spec.role,
      upperBody,
      head,
      leftArm: leftRig.shoulder,
      leftElbow: leftRig.elbow,
      rightArm: rightRig.shoulder,
      rightElbow: rightRig.elbow,
      phase: spec.phase,
    });
  }

  // =========================================================================
  // 4. SUNRISE CREST MEZZANINE SKY-DECK REFRESHMENTS & 10 LIVELY GUESTS
  //    Captures Option 4's energetic second-tier viewing deck:
  //    - Tropical refreshments on the 4 high-top tables & North Sunset Bar
  //    - 4 seated guests at West/East high-top bar stools
  //    - 4 standing balcony viewers admiring the bustling fiesta court below
  //    - 2 casual guests gathered at the glowing North Sunset Bar!
  // =========================================================================
  const mez = FEAST_HALL_SPEC.mezzanine;
  const mezY = mez.floorY; // 3.10m
  const htTopY = mezY + mez.highTopHeight; // 4.04m

  // Refreshments atop the 4 mezzanine high-top tables
  mez.highTopTables.forEach(([tx, tz], idx) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(tx, htTopY + 0.002, tz);
    const snack = buildBibingkaKakanin(0.68);
    snack.position.set(idx % 2 === 0 ? 0.14 : -0.14, 0, 0.12);
    tGroup.add(snack);
    const halo = buildHaloHalo(0.74);
    halo.position.set(idx % 2 === 0 ? -0.15 : 0.15, 0, -0.1);
    tGroup.add(halo);
    root.add(tGroup);
  });

  // Sunset Bar counter refreshments (chilled green young buko & Halo-Halo parfaits!)
  const barTopY = mezY + mez.sunsetBar.height + 0.04;
  for (const bx of [-0.95, 0.0, 0.95]) {
    const coco = new THREE.Mesh(new THREE.SphereGeometry(0.072, 9, 7), bukoGreenM);
    coco.position.set(bx, barTopY + 0.07, mez.sunsetBar.cz + 0.18);
    root.add(coco);
    const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.12, 5), chiliSauceM);
    straw.rotation.z = 0.22;
    straw.position.set(bx + 0.015, barTopY + 0.17, mez.sunsetBar.cz + 0.18);
    root.add(straw);
  }

  interface MezGuestSpec {
    kind: 'seated' | 'balcony' | 'bar';
    x: number;
    z: number;
    yaw: number;
    shirtHex: number;
    skinHex: number;
    longHair: boolean;
    hasDrink: boolean;
    phase: number;
  }

  const MEZ_GUEST_SPECS: MezGuestSpec[] = [
    // 4 Seated High-Top Guests on West & East Mezzanine Wings (sitting on their bar stools!)
    { kind: 'seated', x: -5.78, z: 0.27, yaw: Math.PI, shirtHex: 0xd94b34, skinHex: 0xe4b48e, longHair: true, hasDrink: true, phase: 0.4 },
    { kind: 'seated', x: -5.78, z: 3.33, yaw: 0, shirtHex: 0x26738c, skinHex: 0xd49c72, longHair: false, hasDrink: true, phase: 1.2 },
    { kind: 'seated', x: 5.78, z: 0.27, yaw: Math.PI, shirtHex: 0x2d7a4f, skinHex: 0xc88d62, longHair: false, hasDrink: true, phase: 2.1 },
    { kind: 'seated', x: 5.78, z: 3.33, yaw: 0, shirtHex: 0xe29a2c, skinHex: 0xf0caa6, longHair: true, hasDrink: true, phase: 3.0 },
    // 4 Balcony Viewers admiring the lengthened courtyard & sunset along the inner U-railings
    { kind: 'balcony', x: -2.6, z: -3.12, yaw: 0, shirtHex: 0xf2e3c6, skinHex: 0xd89f74, longHair: true, hasDrink: true, phase: 0.8 },
    { kind: 'balcony', x: 2.4, z: -3.12, yaw: 0, shirtHex: 0x9e2a42, skinHex: 0xe4b48e, longHair: false, hasDrink: false, phase: 2.6 },
    { kind: 'balcony', x: -5.58, z: 1.85, yaw: Math.PI / 2, shirtHex: 0x285c78, skinHex: 0xc98e62, longHair: false, hasDrink: true, phase: 3.9 },
    { kind: 'balcony', x: 5.58, z: 1.85, yaw: -Math.PI / 2, shirtHex: 0xc9521e, skinHex: 0xe6b48e, longHair: true, hasDrink: false, phase: 4.8 },
    // 2 Sunset Bar Patrons chatting beneath the Rear North Pergola Terrace
    { kind: 'bar', x: -0.78, z: -4.92, yaw: Math.PI, shirtHex: 0x1e6b5c, skinHex: 0xd49c72, longHair: false, hasDrink: true, phase: 1.7 },
    { kind: 'bar', x: 0.78, z: -4.92, yaw: Math.PI, shirtHex: 0xb8386a, skinHex: 0xf0caa6, longHair: true, hasDrink: true, phase: 5.2 },
  ];

  const mezGuests: MezzanineGuestRig[] = [];

  for (const gs of MEZ_GUEST_SPECS) {
    const gSkin = new THREE.MeshStandardMaterial({ color: gs.skinHex, roughness: 0.68 });
    const gShirt = new THREE.MeshStandardMaterial({ color: gs.shirtHex, roughness: 0.72 });

    const gRoot = new THREE.Group();
    gRoot.position.set(gs.x, mezY, gs.z);
    gRoot.rotation.y = gs.yaw;

    const hipY = gs.kind === 'seated' ? 0.66 : 0.82;
    const gPelvis = new THREE.Mesh(hGeo.pelvis, sellerPantsDarkMat);
    gPelvis.position.set(0, hipY, 0.01);
    gRoot.add(gPelvis);

    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.104, hipY, 0.015);
      if (gs.kind === 'seated') {
        hip.rotation.x = -Math.PI / 2 + 0.25;
        hip.add(new THREE.Mesh(hGeo.thigh, sellerPantsDarkMat));
        const knee = new THREE.Group();
        knee.position.set(0, -0.39, 0);
        knee.rotation.x = Math.PI / 2 - 0.22;
        knee.add(new THREE.Mesh(hGeo.calf, sellerPantsDarkMat));
        const shoe = new THREE.Mesh(hGeo.shoe, sellerShoeMat);
        shoe.position.set(0, -0.365, 0.03);
        knee.add(shoe);
        hip.add(knee);
      } else {
        hip.add(new THREE.Mesh(hGeo.thigh, sellerPantsDarkMat));
        const calf = new THREE.Mesh(hGeo.calf, sellerPantsDarkMat);
        calf.position.y = -0.405;
        hip.add(calf);
        const shoe = new THREE.Mesh(hGeo.shoe, sellerShoeMat);
        shoe.position.set(0, -0.77, 0.03);
        hip.add(shoe);
      }
      gRoot.add(hip);
    }

    const gUpper = new THREE.Group();
    gUpper.position.set(0, hipY, -0.01);
    gRoot.add(gUpper);
    const gTorso = new THREE.Mesh(hGeo.torso, gShirt);
    gTorso.castShadow = true;
    gUpper.add(gTorso);

    const gHead = new THREE.Group();
    gHead.position.set(0, 0.715, 0.006);
    gUpper.add(gHead);
    gHead.add(new THREE.Mesh(hGeo.head, gSkin));
    gHead.add(new THREE.Mesh(gs.longHair ? hGeo.hairFull : hGeo.hairShort, sellerHairMat));
    for (const sx of [-0.036, 0.036]) {
      const eye = new THREE.Mesh(eyeGeo, sellerEyeMat);
      eye.position.set(sx, 0.014, 0.098);
      gHead.add(eye);
    }

    const mkGuestArm = (side: -1 | 1) => {
      const sh = new THREE.Group();
      sh.position.set(side * 0.196, 0.465, 0.01);
      sh.add(new THREE.Mesh(hGeo.upperArm, gShirt));
      const el = new THREE.Group();
      el.position.set(0, -0.268, 0);
      el.rotation.x = -0.72;
      el.add(new THREE.Mesh(hGeo.forearm, gSkin));
      const hand = new THREE.Mesh(hGeo.hand, gSkin);
      hand.position.set(0, -0.275, 0.008);
      el.add(hand);
      sh.add(el);
      gUpper.add(sh);
      return { sh, el };
    };
    const rArm = mkGuestArm(-1);
    const lArm = mkGuestArm(1);

    if (gs.hasDrink) {
      const cup = buildCulinaryTool('drink_cup');
      cup.position.set(0, -0.275, 0.02);
      rArm.el.add(cup);
    }

    markDynamicSubtree(gRoot);
    root.add(gRoot);

    mezGuests.push({
      kind: gs.kind,
      upperBody: gUpper,
      head: gHead,
      rightArm: rArm.sh,
      rightElbow: rArm.el,
      leftArm: lArm.sh,
      leftElbow: lArm.el,
      phase: gs.phase,
    });
  }

  // =========================================================================
  // ZERO-GC PER-FRAME ANIMATION RUNTIME
  // =========================================================================
  const update = (t: number, dt: number) => {
    if (lechonSpit) {
      lechonSpit.rotation.x += dt * 0.44;
    }

    const emberPulse = 1.35 + 0.35 * Math.sin(t * 2.8) + 0.15 * Math.sin(t * 6.3);
    emberBedM.emissiveIntensity = emberPulse;
    if (westEmberGlow) {
      const glowScale = 2.7 + 0.32 * Math.sin(t * 3.1);
      westEmberGlow.scale.set(glowScale, glowScale, 1);
    }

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

    // Six Animated Filipino Food Sellers — Unique Grilling, Stirring, Chopping, Fanning & Pouring Loops
    for (let i = 0; i < sellers.length; i++) {
      const s = sellers[i];
      const tp = t + s.phase;

      if (s.role === 'lechonero') {
        const sweep = Math.sin(tp * 2.4);
        s.upperBody.rotation.x = 0.12 + Math.sin(tp * 1.2) * 0.04;
        s.upperBody.rotation.y = sweep * 0.16;
        s.rightArm.rotation.set(-0.72 + Math.sin(tp * 2.4) * 0.22, 0, -0.12 + sweep * 0.24);
        s.rightElbow.rotation.x = -0.58 - Math.cos(tp * 4.8) * 0.16;
        s.leftArm.rotation.set(-0.46 + Math.sin(tp * 1.5) * 0.12, 0, 0.12);
        s.leftElbow.rotation.x = -0.62;
        s.head.rotation.set(0.14 - Math.max(0, Math.sin(tp * 0.7)) * 0.22, Math.sin(tp * 0.9) * 0.24, 0);
      } else if (s.role === 'kusinera') {
        const stir = tp * 2.9;
        const greetPulse = Math.max(0, Math.sin(tp * 0.55) - 0.55) * 2.2;
        s.upperBody.rotation.x = 0.1 + Math.sin(stir) * 0.03;
        s.upperBody.rotation.y = -0.12 + Math.cos(stir) * 0.08 + greetPulse * 0.14;
        s.rightArm.rotation.set(-0.68 + Math.sin(stir) * 0.16, 0, -0.14 + Math.cos(stir) * 0.18);
        s.rightElbow.rotation.x = -0.52 + Math.sin(stir) * 0.12;
        s.leftArm.rotation.set(-0.28 - greetPulse * 0.72, 0, 0.12 + greetPulse * 0.24);
        s.leftElbow.rotation.x = -0.45 - greetPulse * 0.55 + Math.sin(tp * 7.2) * greetPulse * 0.22;
        s.head.rotation.set(0.1 - greetPulse * 0.16, Math.sin(tp * 0.85) * 0.28, 0);
      } else if (s.role === 'sisig_chef') {
        const chopBurst = 0.5 + 0.5 * Math.sin(tp * 0.9);
        const chopL = Math.sin(tp * 7.8) * chopBurst;
        const chopR = Math.sin(tp * 7.8 + Math.PI) * chopBurst;
        s.upperBody.rotation.x = 0.16 + Math.abs(chopL) * 0.04;
        s.upperBody.rotation.y = Math.sin(tp * 1.1) * 0.16;
        s.rightArm.rotation.set(-0.68 + chopR * 0.18, 0, -0.08);
        s.rightElbow.rotation.x = -0.55 + chopR * 0.34;
        s.leftArm.rotation.set(-0.68 + chopL * 0.18, 0, 0.08);
        s.leftElbow.rotation.x = -0.55 + chopL * 0.34;
        s.head.rotation.set(0.22 - (1 - chopBurst) * 0.18, Math.sin(tp * 1.0) * 0.22, 0);
      } else if (s.role === 'grill_vendor') {
        const fanBeat = Math.sin(tp * 9.5);
        s.upperBody.rotation.x = 0.12 + Math.sin(tp * 1.6) * 0.03;
        s.upperBody.rotation.y = 0.14 + Math.sin(tp * 0.9) * 0.14;
        s.rightArm.rotation.set(-0.62 + fanBeat * 0.14, 0, -0.18 + fanBeat * 0.26);
        s.rightElbow.rotation.x = -0.68 + fanBeat * 0.36;
        s.leftArm.rotation.set(-0.56 + Math.sin(tp * 2.1) * 0.18, 0, 0.12);
        s.leftElbow.rotation.x = -0.58 + Math.cos(tp * 2.1) * 0.22;
        s.head.rotation.set(0.14, Math.sin(tp * 0.75) * 0.3, 0);
      } else if (s.role === 'seafood_chef') {
        const flip = Math.sin(tp * 2.2);
        s.upperBody.rotation.x = 0.14 + Math.max(0, flip) * 0.06;
        s.upperBody.rotation.y = flip * 0.2;
        s.rightArm.rotation.set(-0.66 - Math.max(0, flip) * 0.24, 0, -0.1 + flip * 0.16);
        s.rightElbow.rotation.x = -0.5 + Math.sin(tp * 4.4) * 0.24;
        s.leftArm.rotation.set(-0.48 + Math.sin(tp * 1.8) * 0.15, 0, 0.14);
        s.leftElbow.rotation.x = -0.64;
        s.head.rotation.set(0.16 + Math.max(0, flip) * 0.08, -flip * 0.18, 0);
      } else {
        const scoopCycle = Math.sin(tp * 1.75);
        s.upperBody.rotation.x = 0.08 + Math.max(0, -scoopCycle) * 0.06;
        s.upperBody.rotation.y = -0.1 + scoopCycle * 0.18;
        s.rightArm.rotation.set(-0.58 - scoopCycle * 0.26, 0, -0.14 + scoopCycle * 0.12);
        s.rightElbow.rotation.x = -0.55 - scoopCycle * 0.28;
        s.leftArm.rotation.set(-0.64 + Math.max(0, scoopCycle) * 0.14, 0, 0.18);
        s.leftElbow.rotation.x = -0.82;
        s.head.rotation.set(0.06, Math.sin(tp * 0.95) * 0.28, 0);
      }
    }

    // Ten Lively Sunrise Crest Mezzanine Guests (Balcony Viewers, High-Top Diners & Sunset Bar Patrons)
    for (let i = 0; i < mezGuests.length; i++) {
      const g = mezGuests[i];
      const tp = t + g.phase;
      const sip = Math.max(0, Math.sin(tp * 0.62) - 0.65) * 2.85;
      if (g.kind === 'balcony') {
        g.upperBody.rotation.x = 0.12 + Math.sin(tp * 0.8) * 0.025;
        g.upperBody.rotation.y = Math.sin(tp * 0.5) * 0.14;
        g.head.rotation.set(0.14 + Math.sin(tp * 0.45) * 0.06, Math.sin(tp * 0.42) * 0.38, 0);
        g.rightArm.rotation.set(-0.55 - sip * 0.42, 0, -0.06);
        g.rightElbow.rotation.x = -0.68 - sip * 0.48;
        g.leftArm.rotation.set(-0.58, 0, 0.08);
        g.leftElbow.rotation.x = -0.65;
      } else {
        g.upperBody.rotation.x = -0.02 + Math.sin(tp * 1.1) * 0.025;
        g.upperBody.rotation.y = Math.sin(tp * 0.55) * 0.12;
        g.head.rotation.set(-0.02 + Math.sin(tp * 0.6) * 0.06, Math.sin(tp * 0.52) * 0.32, 0);
        g.rightArm.rotation.set(-0.36 - sip * 0.52, 0, -0.08);
        g.rightElbow.rotation.x = -0.78 - sip * 0.56;
        g.leftArm.rotation.set(-0.28 + Math.sin(tp * 0.85) * 0.08, 0, 0.14);
        g.leftElbow.rotation.x = -0.62;
      }
    }
  };

  return { update };
}
