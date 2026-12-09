import * as THREE from 'three';
import { createTextures, createWaterShader, mkTex } from './texturesAndShaders';
import { ParkCollisionWorld } from './CollisionSystem';
import { markDynamicSubtree, markLocalBatchRoot } from './SceneOptimizer';

/**
 * Exclusions exported so perimeter forest trees, palms & fauna never overlap any Instagrammable Tambayan.
 */
export const TAMBAYAN_EXCLUSIONS: readonly [number, number, number][] = [
  [-23.5, 6.2, 6.2], // 1. Silong ng Buwan — Crescent Moon & Boho Hammock Deck (West)
  [-35.5, 43.2, 6.4], // 2. Pakpak ng Sarimanok — Iridescent Wings & Barako Kape Terrace (SW Garden, clear of Bakunawa Dragon Head!)
  [2.5, -37.5, 7.2], // 3. Hardin ng Parol — Bougainvillea Star-Parol Tunnel & Fire-Bowl Circle (North)
  [29.8, 1.8, 6.4], // 4. Sampaguita Cabana — Reflection Pool & Peacock Throne Oasis (East)
  [-46.5, 34.5, 7.2], // 5. Dalampasigan — Lakeside Boho Beanbag & Acoustic Sunset Lounge (SW)
  [21.5, 44.0, 6.2], // 6. Duyan at Ilaw — Hanging Bubble-Chair & Floral Arch Garden (SE Arrival)
];

export interface TambayanBuilderContext {
  scene: THREE.Scene;
  collisionWorld: ParkCollisionWorld;
  tex: ReturnType<typeof createTextures>;
  groundY: (x: number, z: number) => number;
  glow: (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    s: number,
    mat?: THREE.SpriteMaterial,
    opt?: boolean
  ) => THREE.Sprite;
  gGold: THREE.SpriteMaterial;
  gCyan: THREE.SpriteMaterial;
  gEmer: THREE.SpriteMaterial;
  gPurp: THREE.SpriteMaterial;
  gFire: THREE.SpriteMaterial;
  uTimes: { value: number }[];
  regBump: (mat: THREE.MeshStandardMaterial, base: number) => THREE.MeshStandardMaterial;
}

export interface TambayanRuntime {
  update: (t: number, dt: number, eco: boolean) => void;
  markDynamic: () => void;
}

function makeNeonSignTex(
  title: string,
  subtitle: string,
  bgHex: string,
  borderHex: string,
  titleHex: string,
  subHex: string
): THREE.CanvasTexture {
  return mkTex(512, 160, (ctx, w, h) => {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = titleHex;
    ctx.font = '700 40px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, w / 2, h * 0.4);
    ctx.fillStyle = subHex;
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillText(subtitle, w / 2, h * 0.74);
  });
}

function makeAwningStripeTex(c1: string, c2: string): THREE.CanvasTexture {
  return mkTex(256, 256, (ctx, w, h) => {
    const n = 8;
    const bw = w / n;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = i % 2 === 0 ? c1 : c2;
      ctx.fillRect(i * bw, 0, bw + 1, h);
    }
    ctx.fillStyle = '#E5B84B';
    ctx.fillRect(0, h - 18, w, 12);
  });
}

function makePolaroidBannerTex(line1: string, line2: string): THREE.CanvasTexture {
  return mkTex(512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#FFF9EE';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#5E1020';
    ctx.font = '700 36px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(line1, w / 2, 54);
    ctx.fillStyle = '#B87C22';
    ctx.font = '600 24px system-ui, sans-serif';
    ctx.fillText(line2, w / 2, 96);
  });
}

export function buildInstagramTambayans(ctx: TambayanBuilderContext): TambayanRuntime {
  const { scene, collisionWorld, tex, groundY, glow, gGold, gCyan, gEmer, gPurp, gFire, uTimes, regBump } = ctx;
  const root = new THREE.Group();
  root.name = 'InstagramTambayansRoot';
  scene.add(root);

  // Shared PBR Materials
  const cedarM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.narraWood(),
      bumpMap: tex.narraWoodBump(),
      color: 0xc88d55,
      roughness: 0.7,
    }),
    0.05
  );
  const darkWoodM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.narraWood(),
      bumpMap: tex.narraWoodBump(),
      color: 0x5c361e,
      roughness: 0.74,
    }),
    0.05
  );
  const bambooM = new THREE.MeshStandardMaterial({
    color: 0xcab06a,
    roughness: 0.56,
    metalness: 0.05,
  });
  const rattanM = new THREE.MeshStandardMaterial({
    color: 0xd9b37c,
    roughness: 0.78,
  });
  const stoneM = regBump(
    new THREE.MeshStandardMaterial({
      map: tex.ashlarStone(),
      bumpMap: tex.ashlarStoneBump(),
      color: 0xefe3cb,
      roughness: 0.74,
    }),
    0.055
  );
  const ironM = new THREE.MeshStandardMaterial({
    color: 0x26282e,
    metalness: 0.76,
    roughness: 0.36,
  });
  const goldM = new THREE.MeshStandardMaterial({
    color: 0xf0c75e,
    emissive: 0x6e4f0e,
    emissiveIntensity: 0.25,
    metalness: 0.86,
    roughness: 0.22,
  });
  const neonGoldM = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffc845,
    emissiveIntensity: 1.9,
    roughness: 0.18,
  });
  const capizM = new THREE.MeshStandardMaterial({
    color: 0xfff7e2,
    emissive: 0xffd275,
    emissiveIntensity: 1.35,
    roughness: 0.28,
    metalness: 0.1,
  });
  const velvetMaroonM = new THREE.MeshStandardMaterial({ color: 0x8b1e36, roughness: 0.85 });
  const cushionTealM = new THREE.MeshStandardMaterial({ color: 0x1d8a8a, roughness: 0.86 });
  const cushionCoralM = new THREE.MeshStandardMaterial({ color: 0xe66a4c, roughness: 0.86 });
  const cushionCreamM = new THREE.MeshStandardMaterial({ color: 0xf7ebd4, roughness: 0.88 });
  const cushionGoldM = new THREE.MeshStandardMaterial({ color: 0xe6b446, roughness: 0.84 });
  const leafM = new THREE.MeshStandardMaterial({ color: 0x2f7d42, roughness: 0.68 });
  const bougMagM = new THREE.MeshStandardMaterial({
    color: 0xe82d7d,
    emissive: 0x5c0c30,
    emissiveIntensity: 0.22,
    roughness: 0.52,
  });
  const bougCoralM = new THREE.MeshStandardMaterial({
    color: 0xff7052,
    emissive: 0x661f10,
    emissiveIntensity: 0.18,
    roughness: 0.54,
  });
  const sampaguitaM = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xdff8ff,
    emissiveIntensity: 0.65,
    roughness: 0.34,
  });
  const glassOrbM = new THREE.MeshPhysicalMaterial({
    color: 0xfff4da,
    roughness: 0.14,
    metalness: 0.1,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });

  // Animated handles (zero per-frame GC!)
  const swayObjects: { obj: THREE.Object3D; baseRotZ: number; amp: number; speed: number; ph: number }[] = [];
  const bobObjects: { obj: THREE.Object3D; baseY: number; amp: number; speed: number; ph: number }[] = [];
  const fireSprites: { sp: THREE.Sprite; baseScale: number; ph: number }[] = [];

  // Helper: Edison warm festoon cable + glowing bulbs between two local points
  const addFestoonSpan = (parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, bulbs: number, sag = 0.38) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10;
      const p = new THREE.Vector3().lerpVectors(a, b, u);
      p.y -= Math.sin(u * Math.PI) * sag;
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    parent.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.018, 5, false), ironM));
    const bGeo = new THREE.SphereGeometry(0.065, 6, 5);
    for (let i = 1; i <= bulbs; i++) {
      const u = i / (bulbs + 1);
      const p = curve.getPointAt(u);
      const bulb = new THREE.Mesh(bGeo, neonGoldM);
      bulb.position.set(p.x, p.y - 0.07, p.z);
      parent.add(bulb);
    }
  };

  // Helper: Potted tropical monstera/palm accent planter
  const addPlanter = (parent: THREE.Object3D, x: number, y: number, z: number, scale = 1.0) => {
    const p = new THREE.Group();
    p.position.set(x, y, z);
    p.scale.setScalar(scale);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.46, 10), stoneM);
    pot.position.y = 0.23;
    p.add(pot);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.035, 6, 12), goldM);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.45;
    p.add(rim);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.72, 5), leafM);
      frond.position.set(Math.cos(ang) * 0.22, 0.68, Math.sin(ang) * 0.22);
      frond.rotation.z = -Math.cos(ang) * 0.58;
      frond.rotation.x = Math.sin(ang) * 0.58;
      p.add(frond);
    }
    parent.add(p);
  };

  // Helper: 5-Point Glowing Capiz Parol Star Lantern
  const addCapizParol = (parent: THREE.Object3D, x: number, y: number, z: number, radius = 0.42, ph = 0) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 5), goldM);
    cord.position.y = -0.18;
    pivot.add(cord);

    const starGrp = new THREE.Group();
    starGrp.position.y = -0.36 - radius * 0.65;
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.032, 6, 16), goldM);
    starGrp.add(outerRing);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(radius * 0.48, 0), capizM);
    starGrp.add(core);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const ray = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.22, radius * 0.78, 4), capizM);
      ray.position.set(Math.sin(a) * radius * 0.52, Math.cos(a) * radius * 0.52, 0);
      ray.rotation.z = -a;
      starGrp.add(ray);
    }
    pivot.add(starGrp);
    parent.add(pivot);
    swayObjects.push({ obj: pivot, baseRotZ: 0, amp: 0.08, speed: 1.55, ph });
  };

  // =========================================================================
  // TAMBAYAN 1: "SILONG NG BUWAN" — Crescent Moon & Boho Hammock Deck ([-23.5, 6.2])
  // =========================================================================
  {
    const [tx, tz] = [-23.5, 6.2];
    const gy = groundY(tx, tz);
    const g = new THREE.Group();
    g.position.set(tx, gy, tz);
    g.rotation.y = 0.65;
    root.add(g);

    // Warm circular raised cedar deck + glowing step rim
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(4.45, 4.65, 0.26, 24), cedarM);
    deck.position.y = 0.13;
    deck.receiveShadow = true;
    g.add(deck);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(4.52, 0.055, 6, 32), neonGoldM);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.26;
    g.add(rim);

    // HERO IG PROP: Giant 3.4m Illuminated Golden Crescent Moon Selfie Bench
    const moonGrp = new THREE.Group();
    moonGrp.position.set(0, 0.26, -1.75);
    const moonPedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.75, 0.22, 16), stoneM);
    moonPedestal.position.y = 0.11;
    moonGrp.add(moonPedestal);

    // Sculpted C-shaped Golden Crescent made of tapered curved gold segments
    const moonSegs = 18;
    for (let i = 0; i < moonSegs; i++) {
      const u = i / (moonSegs - 1);
      const a = -0.68 * Math.PI + u * 1.48 * Math.PI;
      const thickness = 0.14 + Math.sin(u * Math.PI) * 0.24;
      const seg = new THREE.Mesh(new THREE.SphereGeometry(thickness, 8, 7), i % 3 === 0 ? neonGoldM : goldM);
      seg.scale.set(1.0, 1.25, 0.72);
      seg.position.set(Math.cos(a) * 1.62, 1.88 + Math.sin(a) * 1.62, 0);
      seg.castShadow = true;
      moonGrp.add(seg);
    }
    // Velvet selfie cushion tucked inside the lower crescent arc
    const moonSeat = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.22, 0.68), velvetMaroonM);
    moonSeat.position.set(0.1, 0.64, 0.04);
    moonGrp.add(moonSeat);
    const moonPillow = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), cushionGoldM);
    moonPillow.scale.set(1.2, 0.7, 0.9);
    moonPillow.position.set(-0.38, 0.84, 0.02);
    moonGrp.add(moonPillow);
    // Hanging mini star lantern dangling from the upper crescent tip
    addCapizParol(moonGrp, 0.92, 3.15, 0.05, 0.26, 0.4);
    glow(moonGrp, 0, 2.0, 0.25, 4.8, gGold);
    g.add(moonGrp);
    collisionWorld.addCylinder(tx, tz, 1.15, gy, gy + 3.6, true);

    // Twin A-Frame Woven Rattan Swinging Daybed Hammocks flanking the deck
    for (const side of [-1, 1]) {
      const ham = new THREE.Group();
      ham.position.set(side * 2.55, 0.26, 1.15);
      ham.rotation.y = -side * 0.42;
      for (const endX of [-1.05, 1.05]) {
        for (const legZ of [-0.52, 0.52]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 2.1, 7), bambooM);
          leg.position.set(endX, 0.98, legZ * 0.6);
          leg.rotation.x = legZ > 0 ? -0.26 : 0.26;
          leg.castShadow = true;
          ham.add(leg);
        }
      }
      const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.35, 8), darkWoodM);
      topBar.rotation.z = Math.PI / 2;
      topBar.position.y = 1.98;
      ham.add(topBar);

      const swingPivot = new THREE.Group();
      swingPivot.position.y = 1.98;
      for (const rx of [-0.72, 0.72]) {
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.28, 5), rattanM);
        rope.position.set(rx, -0.64, 0);
        swingPivot.add(rope);
      }
      const sling = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.14, 0.88), rattanM);
      sling.position.y = -1.28;
      swingPivot.add(sling);
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(1.44, 0.14, 0.78),
        side < 0 ? cushionTealM : cushionCoralM
      );
      pad.position.y = -1.16;
      swingPivot.add(pad);
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.55), cushionCreamM);
      pil.position.set(-0.52, -1.02, 0);
      pil.rotation.z = 0.35;
      swingPivot.add(pil);
      ham.add(swingPivot);
      g.add(ham);
      swayObjects.push({ obj: swingPivot, baseRotZ: 0, amp: 0.065, speed: 1.3 + side * 0.2, ph: side * 1.4 });
    }

    // Center palochina low coffee table + warm glowing hurricane lantern
    const lowTable = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.34, 0.82), cedarM);
    lowTable.position.set(0, 0.43, 1.35);
    g.add(lowTable);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.28, 8), neonGoldM);
    lantern.position.set(0, 0.74, 1.35);
    g.add(lantern);

    // 4 Bamboo String-Light Corner Poles + Warm Edison Festoon Canopy
    const poleCoords: [number, number][] = [
      [-3.5, -2.1],
      [3.5, -2.1],
      [3.5, 2.5],
      [-3.5, 2.5],
    ];
    for (const [px, pz] of poleCoords) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.35, 7), bambooM);
      pole.position.set(px, 1.9, pz);
      g.add(pole);
      addPlanter(g, px * 0.88, 0.26, pz * 0.88, 0.82);
    }
    addFestoonSpan(g, new THREE.Vector3(-3.5, 3.45, -2.1), new THREE.Vector3(3.5, 3.45, 2.5), 7, 0.45);
    addFestoonSpan(g, new THREE.Vector3(3.5, 3.45, -2.1), new THREE.Vector3(-3.5, 3.45, 2.5), 7, 0.45);
  }

  // =========================================================================
  // TAMBAYAN 2: "PAKPAK NG SARIMANOK" — Iridescent Wings & Barako Kape Terrace ([-35.5, 43.2])
  // =========================================================================
  {
    const [tx, tz] = [-35.5, 43.2];
    const gy = groundY(tx, tz);
    const g = new THREE.Group();
    g.position.set(tx, gy, tz);
    g.rotation.y = 0.55;
    root.add(g);

    // Flagstone terrace pad
    const terrace = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.05, 0.22, 20), stoneM);
    terrace.position.y = 0.11;
    terrace.receiveShadow = true;
    g.add(terrace);

    // HERO IG PROP: Giant 3.6m Sculpted Iridescent Sarimanok Angel Wings Photo Wall
    const wallGrp = new THREE.Group();
    wallGrp.position.set(-1.35, 0.22, -1.75);
    wallGrp.rotation.y = 0.25;
    const wallFrame = new THREE.Mesh(new THREE.BoxGeometry(4.6, 3.55, 0.34), darkWoodM);
    wallFrame.position.y = 1.78;
    wallFrame.castShadow = true;
    wallGrp.add(wallFrame);
    const wallTrim = new THREE.Mesh(new THREE.BoxGeometry(4.76, 0.18, 0.44), goldM);
    wallTrim.position.y = 3.58;
    wallGrp.add(wallTrim);

    const wingColors = [
      new THREE.MeshStandardMaterial({ color: 0x2df3ff, emissive: 0x0ea5e9, emissiveIntensity: 0.72, roughness: 0.26 }),
      new THREE.MeshStandardMaterial({ color: 0x3ef09a, emissive: 0x10b981, emissiveIntensity: 0.65, roughness: 0.26 }),
      new THREE.MeshStandardMaterial({ color: 0xff4f9a, emissive: 0xdb2777, emissiveIntensity: 0.68, roughness: 0.28 }),
      goldM,
    ];
    for (const side of [-1, 1]) {
      for (let f = 0; f < 9; f++) {
        const u = f / 8;
        const fLen = 1.95 - u * 0.92;
        const feather = new THREE.Mesh(new THREE.ConeGeometry(0.18, fLen, 5), wingColors[f % wingColors.length]);
        feather.scale.set(1.0, 1.0, 0.35);
        const ang = 0.28 + u * 1.18;
        feather.position.set(
          side * (0.45 + Math.sin(ang) * fLen * 0.56),
          1.78 + Math.cos(ang) * fLen * 0.48 - u * 0.35,
          0.24 + (f % 2) * 0.06
        );
        feather.rotation.z = -side * ang;
        wallGrp.add(feather);
      }
    }
    // Glowing golden halo ring right at head height between the wings!
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.04, 6, 20), neonGoldM);
    haloRing.position.set(0, 2.38, 0.26);
    wallGrp.add(haloRing);
    // Brass floor photo spot marker
    const photoSpot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.04, 16), goldM);
    photoSpot.position.set(0, 0.02, 0.85);
    wallGrp.add(photoSpot);
    glow(wallGrp, 0, 2.1, 0.45, 5.2, gCyan);
    g.add(wallGrp);
    collisionWorld.addBox(tx - 1.35, gy + 1.8, tz - 1.75, 4.7, 3.6, 0.9, true);

    // Artisanal "KAPE AT KWENTO" Barako Coffee Tambayan Kiosk + Bar Stools
    const kape = new THREE.Group();
    kape.position.set(2.35, 0.22, 0.25);
    kape.rotation.y = -0.52;
    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.06, 1.05), cedarM);
    counter.position.y = 0.53;
    counter.castShadow = true;
    kape.add(counter);
    const counterTop = new THREE.Mesh(new THREE.BoxGeometry(2.82, 0.1, 1.24), darkWoodM);
    counterTop.position.y = 1.08;
    kape.add(counterTop);
    // Espresso machine & glass pastry dome on the counter
    const espresso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.44, 0.38), ironM);
    espresso.position.set(-0.65, 1.35, -0.1);
    kape.add(espresso);
    const pastryDome = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), glassOrbM);
    pastryDome.position.set(0.55, 1.13, 0.04);
    kape.add(pastryDome);
    // Awning posts + striped canopy + neon coffee sign
    for (const px of [-1.22, 1.22]) {
      for (const pz of [-0.46, 0.46]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.55, 7), darkWoodM);
        post.position.set(px, 1.28, pz);
        kape.add(post);
      }
    }
    const awningM = new THREE.MeshStandardMaterial({
      map: makeAwningStripeTex('#9E2B25', '#FFF5E1'),
      roughness: 0.72,
    });
    const awning = new THREE.Mesh(new THREE.BoxGeometry(3.05, 0.12, 1.85), awningM);
    awning.position.set(0, 2.58, 0.08);
    awning.rotation.x = 0.18;
    awning.castShadow = true;
    kape.add(awning);
    const kapeSignM = new THREE.MeshStandardMaterial({
      map: makeNeonSignTex('KAPE AT KWENTO', 'BARAKO · MERIENDA · TAMBAYAN', '#2C140C', '#F2C96B', '#FFE8A6', '#F8C67D'),
      emissive: 0x5c3610,
      emissiveIntensity: 0.45,
      roughness: 0.4,
    });
    const kapeSign = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.58, 0.08), kapeSignM);
    kapeSign.position.set(0, 2.98, 0.48);
    kape.add(kapeSign);
    // 3 Bar Stools facing the coffee counter
    for (const bx of [-0.82, 0, 0.82]) {
      const sLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.14, 0.68, 7), ironM);
      sLeg.position.set(bx, 0.34, 0.96);
      kape.add(sLeg);
      const sTop = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.09, 10), rattanM);
      sTop.position.set(bx, 0.72, 0.96);
      kape.add(sTop);
    }
    glow(kape, 0, 2.35, 0.2, 3.8, gGold);
    g.add(kape);
    collisionWorld.addBox(tx + 2.35, gy + 1.2, tz + 0.25, 2.8, 2.6, 1.5, true);

    // Cozy cushioned Banig bench on the front-left terrace edge
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.46, 0.72), cedarM);
    bench.position.set(-1.35, 0.45, 2.35);
    g.add(bench);
    const bCush = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.12, 0.64), cushionCoralM);
    bCush.position.set(-1.35, 0.74, 2.35);
    g.add(bCush);
    addPlanter(g, -3.5, 0.22, 1.8, 0.95);
    addPlanter(g, 3.4, 0.22, -2.2, 0.95);
  }

  // =========================================================================
  // TAMBAYAN 3: "HARDIN NG PAROL" — Bougainvillea Star-Parol Tunnel & Fire-Bowl Circle ([2.5, -37.5])
  // =========================================================================
  {
    const [tx, tz] = [2.5, -37.5];
    const gy = groundY(tx, tz);
    const g = new THREE.Group();
    g.position.set(tx, gy, tz);
    root.add(g);

    // Flagstone tunnel walkway leading East into the Starlight Fire-Bowl Circle
    const tunnelWalk = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.16, 3.1), stoneM);
    tunnelWalk.position.set(-2.4, 0.08, 0);
    tunnelWalk.receiveShadow = true;
    g.add(tunnelWalk);

    // 4 Illuminated Bougainvillea & Capiz Star-Parol Arches
    for (let aIdx = 0; aIdx < 4; aIdx++) {
      const ax = -5.2 + aIdx * 1.95;
      const arch = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.075, 7, 22, Math.PI), ironM);
      arch.position.set(ax, 1.68, 0);
      arch.rotation.y = Math.PI / 2;
      arch.castShadow = true;
      g.add(arch);
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 1.7, 7), ironM);
        leg.position.set(ax, 0.85, side * 1.65);
        g.add(leg);
        // Lush Magenta & Coral Bougainvillea flower clusters climbing the arch
        for (let b = 0; b < 4; b++) {
          const ang = (b / 3) * (Math.PI * 0.45);
          const blos = new THREE.Mesh(
            new THREE.DodecahedronGeometry(0.28 + (b % 2) * 0.07, 0),
            (aIdx + b) % 2 === 0 ? bougMagM : bougCoralM
          );
          blos.position.set(ax + (b % 2 - 0.5) * 0.18, 1.7 + Math.sin(ang) * 1.62, side * Math.cos(ang) * 1.62);
          g.add(blos);
        }
      }
      // Hanging glowing 5-point Capiz Parol right at the crown of every arch!
      addCapizParol(g, ax, 3.28, 0, 0.34, aIdx * 1.1);
    }
    glow(g, -2.4, 2.8, 0, 6.2, gGold);

    // Starlight Fire-Bowl Kape Circle at the east end of the tunnel
    const circlePad = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.8, 0.2, 24), stoneM);
    circlePad.position.set(2.8, 0.1, 0);
    circlePad.receiveShadow = true;
    g.add(circlePad);

    // Central Safe Crystal Fire-Bowl
    const bowlBase = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.92, 0.48, 14), stoneM);
    bowlBase.position.set(2.8, 0.44, 0);
    g.add(bowlBase);
    const emberCore = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), neonGoldM);
    emberCore.position.set(2.8, 0.74, 0);
    g.add(emberCore);
    const fSp = glow(g, 2.8, 1.05, 0, 3.4, gFire);
    fireSprites.push({ sp: fSp, baseScale: 3.4, ph: 0.7 });
    collisionWorld.addCylinder(tx + 2.8, tz, 0.95, gy, gy + 1.4, true);

    // 3 Curved Communal Barkada Stone-and-Cushion Benches surrounding the fire bowl
    for (let bi = 0; bi < 3; bi++) {
      const ang = -0.7 + bi * 1.55;
      const bGrp = new THREE.Group();
      bGrp.position.set(2.8 + Math.cos(ang) * 2.25, 0.2, Math.sin(ang) * 2.25);
      bGrp.rotation.y = -ang + Math.PI / 2;
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.42, 0.66), stoneM);
      base.position.y = 0.21;
      bGrp.add(base);
      const cush = new THREE.Mesh(
        new THREE.BoxGeometry(1.86, 0.12, 0.6),
        bi === 0 ? cushionTealM : bi === 1 ? velvetMaroonM : cushionGoldM
      );
      cush.position.y = 0.48;
      bGrp.add(cush);
      g.add(bGrp);
    }

    // HERO IG PROP: Giant Gilded Polaroid Photo Frame angled toward the Golden Key Drop Tower!
    const frameGrp = new THREE.Group();
    frameGrp.position.set(5.45, 0.2, -1.65);
    frameGrp.rotation.y = -0.45;
    const fLeft = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.65, 0.18), goldM);
    fLeft.position.set(-1.15, 1.32, 0);
    frameGrp.add(fLeft);
    const fRight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.65, 0.18), goldM);
    fRight.position.set(1.15, 1.32, 0);
    frameGrp.add(fRight);
    const fTop = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.22, 0.18), goldM);
    fTop.position.set(0, 2.55, 0);
    frameGrp.add(fTop);
    const fBot = new THREE.Mesh(
      new THREE.BoxGeometry(2.52, 0.62, 0.2),
      new THREE.MeshStandardMaterial({
        map: makePolaroidBannerTex('#TandangMythos', 'SAN PEDRO · HARDIN NG PAROL'),
        roughness: 0.45,
      })
    );
    fBot.position.set(0, 0.31, 0);
    frameGrp.add(fBot);
    g.add(frameGrp);
  }

  // =========================================================================
  // TAMBAYAN 4: "SAMPAGUITA CABANA" — Reflection Pool & Peacock Throne Oasis ([29.8, 1.8])
  // =========================================================================
  {
    const [tx, tz] = [29.8, 1.8];
    const gy = groundY(tx, tz);
    const g = new THREE.Group();
    g.position.set(tx, gy, tz);
    g.rotation.y = -0.55;
    root.add(g);

    // Shallow Glowing Sampaguita Reflection Pool + Stone Curb
    const poolCurb = new THREE.Mesh(new THREE.CylinderGeometry(4.35, 4.55, 0.24, 24), stoneM);
    poolCurb.position.y = 0.12;
    g.add(poolCurb);
    const waterShader = createWaterShader(false);
    uTimes.push(waterShader.uniforms.uTime);
    const poolWater = new THREE.Mesh(new THREE.CircleGeometry(3.98, 24), waterShader);
    poolWater.rotation.x = -Math.PI / 2;
    poolWater.position.y = 0.25;
    g.add(poolWater);

    // Cantilevered Bamboo Teahouse Deck over the southern half of the pool
    const cabanaDeck = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.24, 3.6), cedarM);
    cabanaDeck.position.set(0, 0.34, 1.15);
    cabanaDeck.receiveShadow = true;
    g.add(cabanaDeck);

    // Bamboo Pergola Posts + Slatted Roof + Hanging Rattan Pendants
    for (const px of [-2.65, 2.65]) {
      for (const pz of [-0.45, 2.75]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 3.05, 8), bambooM);
        col.position.set(px, 1.86, pz);
        col.castShadow = true;
        g.add(col);
      }
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 3.6, 8), bambooM);
      beam.rotation.x = Math.PI / 2;
      beam.position.set(px, 3.35, 1.15);
      g.add(beam);
    }
    for (let s = 0; s < 8; s++) {
      const slat = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 5.7, 6), bambooM);
      slat.rotation.z = Math.PI / 2;
      slat.position.set(0, 3.44, -0.4 + s * 0.44);
      g.add(slat);
    }
    addFestoonSpan(g, new THREE.Vector3(-2.6, 3.3, -0.4), new THREE.Vector3(2.6, 3.3, 2.7), 6, 0.32);
    addFestoonSpan(g, new THREE.Vector3(2.6, 3.3, -0.4), new THREE.Vector3(-2.6, 3.3, 2.7), 6, 0.32);

    // HERO IG PROP: Giant Rattan "Peacock Throne" Chair framed by Pearl-White Sampaguita Arch!
    const throne = new THREE.Group();
    throne.position.set(0, 0.46, -0.15);
    const fanBack = new THREE.Mesh(new THREE.CircleGeometry(1.18, 18), rattanM);
    fanBack.position.set(0, 1.38, -0.32);
    throne.add(fanBack);
    const fanRing = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.065, 6, 20), goldM);
    fanRing.position.set(0, 1.38, -0.32);
    throne.add(fanRing);
    const seatBase = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.62, 0.44, 12), rattanM);
    seatBase.position.y = 0.22;
    throne.add(seatBase);
    const seatPad = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.14, 12), cushionCreamM);
    seatPad.position.y = 0.5;
    throne.add(seatPad);
    // Pearl-White Giant Sampaguita Blossoms crowning the Peacock Throne arch
    for (let p = 0; p < 7; p++) {
      const a = -0.35 * Math.PI + (p / 6) * 0.7 * Math.PI;
      const flower = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), sampaguitaM);
      flower.position.set(Math.sin(a) * 1.24, 1.38 + Math.cos(a) * 1.24, -0.26);
      throne.add(flower);
    }
    g.add(throne);
    glow(g, 0, 2.0, -0.2, 4.4, gCyan);
    collisionWorld.addCylinder(tx, tz, 1.05, gy, gy + 2.8, true);

    // 2 Low Boho Picnic Pallet Tables + Inabel Throw Cushions on deck wings
    for (const side of [-1, 1]) {
      const pal = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.24, 0.85), cedarM);
      pal.position.set(side * 1.75, 0.58, 1.65);
      g.add(pal);
      const pill = new THREE.Mesh(
        new THREE.BoxGeometry(0.58, 0.16, 0.58),
        side < 0 ? cushionTealM : cushionCoralM
      );
      pill.position.set(side * 1.75, 0.54, 2.38);
      g.add(pill);
    }

    // Floating luminous Sampaguita Blossoms gently bobbing on the reflection pool
    for (let f = 0; f < 6; f++) {
      const a = 0.25 + (f / 5) * (Math.PI - 0.5);
      const r = 1.6 + (f % 2) * 1.15;
      const fl = new THREE.Group();
      fl.position.set(Math.cos(a) * r, 0.29, -Math.sin(a) * r);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.03, 10), leafM);
      fl.add(pad);
      const bloom = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), sampaguitaM);
      bloom.position.y = 0.09;
      fl.add(bloom);
      g.add(fl);
      bobObjects.push({ obj: fl, baseY: 0.29, amp: 0.028, speed: 1.8, ph: f * 1.1 });
    }
  }

  // =========================================================================
  // TAMBAYAN 5: "DALAMPASIGAN" — Boho Beanbag, Parasol & Acoustic Sunset Lounge ([-46.5, 34.5])
  // =========================================================================
  {
    const [tx, tz] = [-46.5, 34.5];
    const gy = groundY(tx, tz);
    const g = new THREE.Group();
    g.position.set(tx, gy, tz);
    g.rotation.y = 0.72;
    root.add(g);

    // Spacious timber acoustic & picnic deck
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.45, 0.24, 24), cedarM);
    deck.position.y = 0.12;
    deck.receiveShadow = true;
    g.add(deck);

    // HERO IG PROP: Glowing "SAN PEDRO · SUNSET TAMBAYAN" Arch + Twin-Post Vine Treehouse Swing
    const swingArch = new THREE.Group();
    swingArch.position.set(0, 0.24, -2.55);
    for (const sx of [-1.85, 1.85]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.35, 8), darkWoodM);
      post.position.set(sx, 1.68, 0);
      post.castShadow = true;
      swingArch.add(post);
      addPlanter(swingArch, sx * 1.25, 0, 0.1, 0.9);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.22, 0.22), darkWoodM);
    beam.position.y = 3.32;
    swingArch.add(beam);
    const neonArchSign = new THREE.Mesh(
      new THREE.BoxGeometry(3.25, 0.72, 0.1),
      new THREE.MeshStandardMaterial({
        map: makeNeonSignTex('SUNSET TAMBAYAN', 'SAN PEDRO · ACOUSTIC LAWN', '#260E18', '#FFD275', '#FFE8A6', '#7CEEFF'),
        emissive: 0x6b3f12,
        emissiveIntensity: 0.55,
        roughness: 0.35,
      })
    );
    neonArchSign.position.set(0, 3.78, 0);
    swingArch.add(neonArchSign);

    const swingSeatGrp = new THREE.Group();
    swingSeatGrp.position.y = 3.22;
    for (const rx of [-0.75, 0.75]) {
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.38, 6), rattanM);
      rope.position.set(rx, -1.19, 0);
      swingSeatGrp.add(rope);
    }
    const seatPlank = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 0.64), cedarM);
    seatPlank.position.y = -2.38;
    swingSeatGrp.add(seatPlank);
    const seatCush = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.12, 0.56), cushionGoldM);
    seatCush.position.y = -2.26;
    swingSeatGrp.add(seatCush);
    swingArch.add(swingSeatGrp);
    swayObjects.push({ obj: swingSeatGrp, baseRotZ: 0, amp: 0.07, speed: 1.2, ph: 2.2 });
    glow(swingArch, 0, 3.55, 0.2, 5.2, gGold);
    g.add(swingArch);
    collisionWorld.addBox(tx, gy + 1.8, tz - 2.1, 3.8, 3.6, 0.9, true);

    // 2 Striped Boho Beach Parasols + Colorful Giant Beanbags + Rattan Pouf Tables
    const parasolMat = new THREE.MeshStandardMaterial({
      map: makeAwningStripeTex('#E66A4C', '#FFF7E6'),
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    const beanMats = [cushionCoralM, cushionTealM, velvetMaroonM, cushionGoldM];
    for (const side of [-1, 1]) {
      const px = side * 2.55;
      const pz = 1.45;
      const pPole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.65, 8), bambooM);
      pPole.position.set(px, 1.56, pz);
      g.add(pPole);
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.58, 12, 1, true), parasolMat);
      canopy.position.set(px, 2.75, pz);
      canopy.castShadow = true;
      g.add(canopy);
      const pouf = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.48, 0.36, 12), rattanM);
      pouf.position.set(px, 0.42, pz + 0.55);
      g.add(pouf);

      for (let bi = 0; bi < 2; bi++) {
        const bx = px + (bi === 0 ? -0.82 : 0.82);
        const bz = pz + 0.65 + (bi === 0 ? 0.25 : -0.25);
        const bean = new THREE.Mesh(new THREE.SphereGeometry(0.54, 12, 10), beanMats[(side > 0 ? 2 : 0) + bi]);
        bean.scale.set(1.15, 0.68, 1.15);
        bean.position.set(bx, 0.52, bz);
        bean.castShadow = true;
        g.add(bean);
      }
    }
    addFestoonSpan(g, new THREE.Vector3(-1.85, 3.3, -2.55), new THREE.Vector3(-2.55, 2.75, 1.45), 5, 0.32);
    addFestoonSpan(g, new THREE.Vector3(1.85, 3.3, -2.55), new THREE.Vector3(2.55, 2.75, 1.45), 5, 0.32);
  }

  // =========================================================================
  // TAMBAYAN 6: "DUYAN AT ILAW" — Hanging Bubble-Chairs & Floral Arch Garden ([21.5, 44.0])
  // =========================================================================
  {
    const [tx, tz] = [21.5, 44.0];
    const gy = groundY(tx, tz);
    const g = new THREE.Group();
    g.position.set(tx, gy, tz);
    g.rotation.y = -0.78;
    root.add(g);

    // Circular garden stone court
    const court = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.42, 0.2, 22), stoneM);
    court.position.y = 0.1;
    court.receiveShadow = true;
    g.add(court);

    // HERO IG PROP: Luminous Floral Heart-Curve Fairy Arch
    const archLoop = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.085, 8, 28, Math.PI * 1.12), goldM);
    archLoop.position.set(0, 1.85, -1.65);
    archLoop.rotation.z = -0.06 * Math.PI;
    g.add(archLoop);
    for (let f = 0; f < 10; f++) {
      const a = (f / 9) * Math.PI;
      const blos = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.26, 0),
        f % 3 === 0 ? sampaguitaM : f % 3 === 1 ? bougMagM : bougCoralM
      );
      blos.position.set(Math.cos(a) * 1.88, 1.85 + Math.sin(a) * 1.88, -1.62);
      g.add(blos);
    }
    glow(g, 0, 2.6, -1.6, 4.6, gPurp);

    // Twin Suspended Translucent Brass-and-Glass Hanging Egg Bubble Chairs!
    for (const side of [-1, 1]) {
      const st = new THREE.Group();
      st.position.set(side * 2.15, 0.2, 0.85);
      st.rotation.y = -side * 0.55;
      const foot = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.055, 6, 16), ironM);
      foot.rotation.x = Math.PI / 2;
      foot.position.y = 0.06;
      st.add(foot);
      const cArc = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.055, 6, 18, Math.PI * 0.9), ironM);
      cArc.position.set(0, 1.24, -0.2);
      cArc.rotation.y = Math.PI / 2;
      cArc.rotation.z = -0.45 * Math.PI;
      st.add(cArc);

      const podPivot = new THREE.Group();
      podPivot.position.set(0, 2.28, 0.28);
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.45, 5), goldM);
      chain.position.y = -0.22;
      podPivot.add(chain);
      const eggShell = new THREE.Mesh(
        new THREE.SphereGeometry(0.68, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.82),
        glassOrbM
      );
      eggShell.rotation.x = Math.PI * 0.42;
      eggShell.position.y = -0.98;
      podPivot.add(eggShell);
      const eggRim = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.045, 6, 18), goldM);
      eggRim.position.set(0, -0.96, 0.22);
      podPivot.add(eggRim);
      const eggCush = new THREE.Mesh(
        new THREE.SphereGeometry(0.46, 10, 8),
        side < 0 ? cushionCoralM : cushionTealM
      );
      eggCush.scale.set(1.1, 0.42, 1.0);
      eggCush.position.set(0, -1.32, 0.05);
      podPivot.add(eggCush);
      st.add(podPivot);
      g.add(st);
      swayObjects.push({ obj: podPivot, baseRotZ: 0, amp: 0.06, speed: 1.45, ph: side * 0.9 + 3.1 });
    }

    // Glowing Capiz Globe Floor Lanterns & Planters framing the garden entrance
    for (const side of [-1, 1]) {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), capizM);
      orb.position.set(side * 1.45, 0.46, 2.45);
      g.add(orb);
      addPlanter(g, side * 2.95, 0.2, -1.45, 0.92);
    }
    collisionWorld.addCylinder(tx, tz, 0.95, gy, gy + 2.8, true);
  }

  const update = (t: number, _dt: number, eco: boolean) => {
    for (let i = 0; i < swayObjects.length; i++) {
      const s = swayObjects[i];
      s.obj.rotation.z = s.baseRotZ + Math.sin(t * s.speed + s.ph) * s.amp;
    }
    if (eco) return;
    for (let i = 0; i < bobObjects.length; i++) {
      const b = bobObjects[i];
      b.obj.position.y = b.baseY + Math.sin(t * b.speed + b.ph) * b.amp;
    }
    for (let i = 0; i < fireSprites.length; i++) {
      const f = fireSprites[i];
      const sc = f.baseScale * (0.9 + 0.14 * Math.sin(t * 7.2 + f.ph) + 0.08 * Math.sin(t * 14.1 + f.ph));
      f.sp.scale.set(sc, sc, 1);
    }
  };

  const markDynamic = () => {
    for (let i = 0; i < swayObjects.length; i++) markLocalBatchRoot(swayObjects[i].obj);
    for (let i = 0; i < bobObjects.length; i++) markLocalBatchRoot(bobObjects[i].obj);
    for (let i = 0; i < fireSprites.length; i++) markDynamicSubtree(fireSprites[i].sp);
  };

  return { update, markDynamic };
}
