import * as THREE from 'three';

/**
 * Hand-crafted Filipino mythical carousel mounts for the Capiz-Parol & Clockwork
 * Carousel Pavilion ("Karwahe ng Kambal na Tandang").
 *
 * All 6 bespoke mount builders share a single cached procedural CanvasTexture and
 * MeshPhysicalMaterial clearcoat/iridescent lacquer library so every creature
 * showcases a distinct, museum-grade hand-painted Filipino polychrome palette:
 *   - Kambal na Tandang: 24K gold-ivory plumage, glossy crimson comb/wattles & emerald-gold sickle tail
 *   - Noble Tikbalang: Glossy dappled mahogany-chestnut wood enamel, ivory-gold flame mane & braided reins
 *   - Baby Bakunawa: Glossy crimson-scarlet overlapping dragon scales, glowing volcanic-amber fin sails & moon pearl
 *   - Jeweled Sarimanok: Pearl-ivory & gold breast with polychrome crimson/emerald/sapphire peacock-eye plumes
 *   - Radiant Ibong Adarna: Opalescent iridescent pearl-rose body & 7-song rainbow metallic ribbon tail
 *   - Royal Kalesa Carriage: Curved C-scroll maroon & cream Filipino coach, real 10-spoked wheels & Capiz lamps
 *
 * Local Coordinate Conventions (preserved for RidePassengersSystem, RidePhysicsSystem & Walk Mode):
 *   - Creature mounts face local `+X`, vertical brass pole passes through `(0, *, 0)`,
 *     saddle seat sits at `y ≈ 1.50..1.55`, head/crest stays below `y = 2.68`.
 *   - Royal Kalesa faces local `+Z` (bench riders sit at `x = ±0.26, y = 0.78, z = -0.14` facing `+Z`),
 *     wheel bottoms kiss `y = -0.02` so `mountBy = 0.10` sits cleanly on the parquet deck (`y = 0.07`).
 */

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
  textures: THREE.Texture[];
  materials: THREE.Material[];
  // Metals & trims
  goldLeaf: THREE.MeshStandardMaterial;
  goldAntique: THREE.MeshStandardMaterial;
  silverChrome: THREE.MeshStandardMaterial;
  hoofBronze: THREE.MeshStandardMaterial;
  leatherDark: THREE.MeshStandardMaterial;
  // Fabrics & carriage lacquers
  velvetMaroon: THREE.MeshStandardMaterial;
  okirPanel: THREE.MeshStandardMaterial;
  pearlCoach: THREE.MeshStandardMaterial;
  narraCoach: THREE.MeshStandardMaterial;
  capizLampGlow: THREE.MeshStandardMaterial;
  // Creature-specific hand-painted lacquers
  chestnutCoat: THREE.MeshStandardMaterial;
  ivoryMane: THREE.MeshStandardMaterial;
  bakunawaScale: THREE.MeshStandardMaterial;
  bakunawaBelly: THREE.MeshStandardMaterial;
  bakunawaFin: THREE.MeshStandardMaterial;
  moonPearl: THREE.MeshStandardMaterial;
  sarimanokIvory: THREE.MeshStandardMaterial;
  tandangGold: THREE.MeshStandardMaterial;
  crimsonComb: THREE.MeshStandardMaterial;
  adarnaOpalescent: THREE.MeshStandardMaterial;
  // Polychrome feather enamel lacquers
  lacquerCrimson: THREE.MeshStandardMaterial;
  lacquerEmerald: THREE.MeshStandardMaterial;
  lacquerSapphire: THREE.MeshStandardMaterial;
  lacquerTurquoise: THREE.MeshStandardMaterial;
  lacquerAmethyst: THREE.MeshStandardMaterial;
  lacquerCoralRose: THREE.MeshStandardMaterial;
  lacquerAmberGold: THREE.MeshStandardMaterial;
  // Eyes & jewels
  eyeObsidian: THREE.MeshStandardMaterial;
  eyeCatchlight: THREE.MeshBasicMaterial;
  eyeAmber: THREE.MeshStandardMaterial;
  eyeEmerald: THREE.MeshStandardMaterial;
  eyeSapphire: THREE.MeshStandardMaterial;
  jewelRuby: THREE.MeshStandardMaterial;
  jewelSapphire: THREE.MeshStandardMaterial;
  jewelEmerald: THREE.MeshStandardMaterial;
  jewelPearl: THREE.MeshStandardMaterial;
}

let cachedPalette: MenageriePalette | null = null;

function createCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  srgb: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getPalette(): MenageriePalette {
  if (cachedPalette) return cachedPalette;

  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const regTex = (t: THREE.CanvasTexture) => {
    textures.push(t);
    return t;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. Dappled Burnished Chestnut-Mahogany Wood-Enamel Texture (Tikbalang)
  const dappledChestnutMap = regTex(
    createCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#5a2410');
        bg.addColorStop(0.5, '#7f3718');
        bg.addColorStop(1, '#4d1e0d');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Fine hand-carved wood lacquer grain streaks
        for (let i = 0; i < 120; i++) {
          ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,196,120,0.06)' : 'rgba(30,8,2,0.09)';
          ctx.lineWidth = 1 + (i % 3);
          ctx.beginPath();
          const y = (i / 120) * h;
          ctx.moveTo(0, y);
          ctx.bezierCurveTo(w * 0.33, y + Math.sin(i) * 5, w * 0.66, y - Math.cos(i) * 5, w, y);
          ctx.stroke();
        }

        // Warm golden-bay dappling rosettes
        for (let i = 0; i < 42; i++) {
          const x = ((i * 67 + 19) % 240) + 8;
          const y = ((i * 53 + 31) % 236) + 10;
          const r = 9 + (i % 4) * 4;
          const g = ctx.createRadialGradient(x, y, 1, x, y, r);
          g.addColorStop(0, 'rgba(222,148,76,0.34)');
          g.addColorStop(0.65, 'rgba(176,92,38,0.16)');
          g.addColorStop(1, 'rgba(90,36,16,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      true,
      2,
      2
    )
  );

  // 2. Overlapping Crimson-Scarlet & Magma-Gold Dragon Scales + Bump (Baby Bakunawa — matches Bakunawa Coaster!)
  const drawScales = (ctx: CanvasRenderingContext2D, w: number, h: number, isBump: boolean) => {
    ctx.fillStyle = isBump ? '#383838' : '#3a060b';
    ctx.fillRect(0, 0, w, h);
    const cols = 8;
    const rows = 8;
    const cw = w / cols;
    const ch = h / rows;

    for (let r = -1; r <= rows; r++) {
      for (let c = -1; c <= cols; c++) {
        const cx = (c + (r % 2 === 0 ? 0.5 : 0)) * cw;
        const cy = r * ch + ch * 0.5;
        const rad = cw * 0.58;

        const g = ctx.createRadialGradient(cx, cy - rad * 0.18, rad * 0.1, cx, cy, rad);
        if (isBump) {
          g.addColorStop(0, '#f5f5f5');
          g.addColorStop(0.7, '#999999');
          g.addColorStop(1, '#1a1a1a');
        } else {
          const alt = (r + c) % 3 === 0;
          g.addColorStop(0, alt ? '#f23d3d' : '#d6242c');
          g.addColorStop(0.55, alt ? '#a8141e' : '#8f0f19');
          g.addColorStop(0.88, '#54060d');
          g.addColorStop(1, '#2b0306');
        }

        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();

        // Crisp scale rim highlight (glowing magma-gold sheen on albedo, ridge on bump)
        ctx.strokeStyle = isBump ? 'rgba(255,255,255,0.45)' : 'rgba(255,198,92,0.52)';
        ctx.lineWidth = isBump ? 1.5 : 1.7;
        ctx.beginPath();
        ctx.arc(cx, cy, rad - 1.5, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
      }
    }
  };
  const dragonScaleMap = regTex(createCanvasTex(256, 256, (ctx, w, h) => drawScales(ctx, w, h, false), true, 3, 2));
  const dragonScaleBump = regTex(createCanvasTex(256, 256, (ctx, w, h) => drawScales(ctx, w, h, true), false, 3, 2));

  // 3. Layered Sculpted Plumage & Feather Barbules + Bump (Tintable neutral-white albedo)
  const drawFeathers = (ctx: CanvasRenderingContext2D, w: number, h: number, isBump: boolean) => {
    ctx.fillStyle = isBump ? '#505050' : '#d8d4cc';
    ctx.fillRect(0, 0, w, h);
    const cols = 6;
    const rows = 8;
    const cw = w / cols;
    const ch = h / rows;

    for (let r = -1; r <= rows; r++) {
      for (let c = -1; c <= cols; c++) {
        const cx = (c + (r % 2 === 0 ? 0.5 : 0)) * cw;
        const cy = r * ch + ch * 0.45;
        const rx = cw * 0.54;
        const ry = ch * 0.72;

        const g = ctx.createLinearGradient(cx, cy - ry, cx, cy + ry);
        if (isBump) {
          g.addColorStop(0, '#c8c8c8');
          g.addColorStop(0.6, '#ececec');
          g.addColorStop(1, '#323232');
        } else {
          g.addColorStop(0, '#ffffff');
          g.addColorStop(0.55, '#ece8de');
          g.addColorStop(0.88, '#c6bfb2');
          g.addColorStop(1, '#a99f90');
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        // Central rachis quill & delicate angled barb strokes
        ctx.strokeStyle = isBump ? 'rgba(255,255,255,0.65)' : 'rgba(255,250,235,0.72)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx, cy - ry * 0.75);
        ctx.lineTo(cx, cy + ry * 0.75);
        ctx.stroke();

        ctx.strokeStyle = isBump ? 'rgba(90,90,90,0.45)' : 'rgba(120,104,88,0.22)';
        ctx.lineWidth = 1;
        for (let b = -3; b <= 3; b++) {
          const by = cy + b * (ry * 0.2);
          ctx.beginPath();
          ctx.moveTo(cx, by);
          ctx.lineTo(cx - rx * 0.78, by + ry * 0.22);
          ctx.moveTo(cx, by);
          ctx.lineTo(cx + rx * 0.78, by + ry * 0.22);
          ctx.stroke();
        }
      }
    }
  };
  const featherPlumeMap = regTex(
    createCanvasTex(256, 256, (ctx, w, h) => drawFeathers(ctx, w, h, false), true, 2, 2)
  );
  const featherBump = regTex(
    createCanvasTex(256, 256, (ctx, w, h) => drawFeathers(ctx, w, h, true), false, 2, 2)
  );

  // 4. Diamond-Tufted Royal Maroon Velvet Texture (Saddles & Kalesa Bench)
  const velvetSaddleMap = regTex(
    createCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#6c0f24';
        ctx.fillRect(0, 0, w, h);
        const step = 32;
        for (let y = 0; y <= h; y += step) {
          for (let x = 0; x <= w; x += step) {
            const g = ctx.createRadialGradient(x + step * 0.5, y + step * 0.5, 2, x + step * 0.5, y + step * 0.5, step * 0.7);
            g.addColorStop(0, '#961936');
            g.addColorStop(0.72, '#690f22');
            g.addColorStop(1, '#3d0613');
            ctx.fillStyle = g;
            ctx.fillRect(x, y, step, step);
          }
        }
        // Quilted diagonal seams
        ctx.strokeStyle = 'rgba(42,4,12,0.72)';
        ctx.lineWidth = 2;
        for (let i = -h; i <= w + h; i += step) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i + h, h);
          ctx.moveTo(i, 0);
          ctx.lineTo(i - h, h);
          ctx.stroke();
        }
        // Tiny gilded brass tuft buttons at diamond intersections
        ctx.fillStyle = '#f2c95c';
        for (let y = 0; y <= h; y += step) {
          for (let x = 0; x <= w; x += step) {
            ctx.beginPath();
            ctx.arc(x, y, 2.6, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      },
      true,
      2,
      2
    )
  );

  // 5. Hand-Painted Filipino Okir Maroon & Gold Lacquer Coach Panel Texture (Kalesa & Saddle Flaps)
  const okirLacquerMap = regTex(
    createCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#781327');
        bg.addColorStop(0.5, '#5b0c1d');
        bg.addColorStop(1, '#3f0713');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Double gold pinstripe frame
        ctx.strokeStyle = '#f2cc63';
        ctx.lineWidth = 5;
        ctx.strokeRect(14, 14, w - 28, h - 28);
        ctx.strokeStyle = '#c89228';
        ctx.lineWidth = 2;
        ctx.strokeRect(24, 24, w - 48, h - 48);

        // Central gilded Okir floral vine medallion
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.strokeStyle = '#f5d26e';
        ctx.lineWidth = 3.2;
        for (let k = 0; k < 8; k++) {
          ctx.rotate(Math.PI / 4);
          ctx.beginPath();
          ctx.moveTo(14, 0);
          ctx.bezierCurveTo(38, -28, 72, -16, 78, 0);
          ctx.bezierCurveTo(72, 16, 38, 28, 14, 0);
          ctx.stroke();
        }
        ctx.fillStyle = '#f5d26e';
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#b91c34';
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      },
      true,
      1,
      1
    )
  );

  // --- Shared PBR & Clearcoat Physical Materials ---
  const goldLeaf = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4cc58,
      roughness: 0.18,
      metalness: 0.9,
    })
  );
  const goldAntique = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xc99632,
      roughness: 0.34,
      metalness: 0.82,
    })
  );
  const silverChrome = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xdce4ee,
      roughness: 0.18,
      metalness: 0.92,
    })
  );
  const hoofBronze = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b2c22,
      roughness: 0.32,
      metalness: 0.62,
    })
  );
  const leatherDark = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x3a180d,
      roughness: 0.62,
      metalness: 0.08,
    })
  );

  const velvetMaroon = regMat(
    new THREE.MeshStandardMaterial({
      map: velvetSaddleMap,
      color: 0xffffff,
      roughness: 0.74,
      metalness: 0.06,
    })
  );
  const okirPanel = regMat(
    new THREE.MeshStandardMaterial({
      map: okirLacquerMap,
      color: 0xffffff,
      roughness: 0.2,
      metalness: 0.18,
    })
  );
  const pearlCoach = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xfbf2df,
      roughness: 0.18,
      metalness: 0.12,
    })
  );
  const narraCoach = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b1d12,
      roughness: 0.24,
      metalness: 0.14,
    })
  );
  const capizLampGlow = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff4d6,
      emissive: 0xffc864,
      emissiveIntensity: 0.82,
      roughness: 0.26,
      metalness: 0.04,
    })
  );

  // Creature signature finishes
  const chestnutCoat = regMat(
    new THREE.MeshStandardMaterial({
      map: dappledChestnutMap,
      color: 0xffffff,
      roughness: 0.22,
      metalness: 0.1,
    })
  );
  const ivoryMane = regMat(
    new THREE.MeshStandardMaterial({
      map: featherPlumeMap,
      bumpMap: featherBump,
      bumpScale: 0.018,
      color: 0xfef0cb,
      roughness: 0.24,
      metalness: 0.18,
    })
  );

  const bakunawaScale = regMat(
    new THREE.MeshStandardMaterial({
      map: dragonScaleMap,
      bumpMap: dragonScaleBump,
      bumpScale: 0.032,
      color: 0xffffff,
      roughness: 0.18,
      metalness: 0.28,
    })
  );
  const bakunawaBelly = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xfbe5be,
      roughness: 0.2,
      metalness: 0.24,
    })
  );
  const bakunawaFin = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffa834,
      emissive: 0xc94208,
      emissiveIntensity: 0.44,
      roughness: 0.16,
      metalness: 0.22,
      side: THREE.DoubleSide,
    })
  );
  const moonPearl = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xfffbf0,
      emissive: 0xffe8a6,
      emissiveIntensity: 0.55,
      roughness: 0.12,
      metalness: 0.14,
    })
  );

  const sarimanokIvory = regMat(
    new THREE.MeshStandardMaterial({
      map: featherPlumeMap,
      bumpMap: featherBump,
      bumpScale: 0.022,
      color: 0xfff1cf,
      roughness: 0.2,
      metalness: 0.24,
    })
  );
  const tandangGold = regMat(
    new THREE.MeshStandardMaterial({
      map: featherPlumeMap,
      bumpMap: featherBump,
      bumpScale: 0.024,
      color: 0xf7c94a,
      roughness: 0.18,
      metalness: 0.72,
    })
  );
  const crimsonComb = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xd91834,
      roughness: 0.18,
      metalness: 0.12,
    })
  );
  const adarnaOpalescent = regMat(
    new THREE.MeshStandardMaterial({
      map: featherPlumeMap,
      bumpMap: featherBump,
      bumpScale: 0.02,
      color: 0xffeef6,
      emissive: 0x3b2240,
      emissiveIntensity: 0.18,
      roughness: 0.14,
      metalness: 0.34,
    })
  );

  // Polychrome hand-painted feather enamel lacquers
  const mkFeatherLacquer = (hex: number, metalness = 0.24) =>
    regMat(
      new THREE.MeshStandardMaterial({
        map: featherPlumeMap,
        bumpMap: featherBump,
        bumpScale: 0.02,
        color: hex,
        roughness: 0.2,
        metalness,
        side: THREE.DoubleSide,
      })
    );

  const lacquerCrimson = mkFeatherLacquer(0xd61e3c, 0.24);
  const lacquerEmerald = mkFeatherLacquer(0x119c6f, 0.24);
  const lacquerSapphire = mkFeatherLacquer(0x1b59c9, 0.24);
  const lacquerTurquoise = mkFeatherLacquer(0x15b8c4, 0.24);
  const lacquerAmethyst = mkFeatherLacquer(0x9a42d6, 0.24);
  const lacquerCoralRose = mkFeatherLacquer(0xf45f8c, 0.24);
  const lacquerAmberGold = mkFeatherLacquer(0xf5b935, 0.62);

  // Eyes & jeweled medallions
  const eyeObsidian = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x090b10,
      roughness: 0.04,
      metalness: 0.18,
    })
  );
  const eyeCatchlight = regMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const eyeAmber = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xf7b731,
      emissive: 0x7c4a04,
      emissiveIntensity: 0.35,
      roughness: 0.18,
      metalness: 0.2,
    })
  );
  const eyeEmerald = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x3bf0b2,
      emissive: 0x0c7a56,
      emissiveIntensity: 0.42,
      roughness: 0.14,
      metalness: 0.2,
    })
  );
  const eyeSapphire = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x62b8ff,
      emissive: 0x164a9a,
      emissiveIntensity: 0.36,
      roughness: 0.14,
      metalness: 0.2,
    })
  );
  const jewelRuby = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xe61c42,
      emissive: 0x540614,
      emissiveIntensity: 0.34,
      roughness: 0.1,
      metalness: 0.28,
    })
  );
  const jewelSapphire = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x1f6bff,
      emissive: 0x082369,
      emissiveIntensity: 0.34,
      roughness: 0.1,
      metalness: 0.28,
    })
  );
  const jewelEmerald = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x16c784,
      emissive: 0x064f32,
      emissiveIntensity: 0.34,
      roughness: 0.1,
      metalness: 0.28,
    })
  );
  const jewelPearl = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff8ec,
      emissive: 0x3a3226,
      emissiveIntensity: 0.18,
      roughness: 0.12,
      metalness: 0.22,
    })
  );

  cachedPalette = {
    textures,
    materials,
    goldLeaf,
    goldAntique,
    silverChrome,
    hoofBronze,
    leatherDark,
    velvetMaroon,
    okirPanel,
    pearlCoach,
    narraCoach,
    capizLampGlow,
    chestnutCoat,
    ivoryMane,
    bakunawaScale,
    bakunawaBelly,
    bakunawaFin,
    moonPearl,
    sarimanokIvory,
    tandangGold,
    crimsonComb,
    adarnaOpalescent,
    lacquerCrimson,
    lacquerEmerald,
    lacquerSapphire,
    lacquerTurquoise,
    lacquerAmethyst,
    lacquerCoralRose,
    lacquerAmberGold,
    eyeObsidian,
    eyeCatchlight,
    eyeAmber,
    eyeEmerald,
    eyeSapphire,
    jewelRuby,
    jewelSapphire,
    jewelEmerald,
    jewelPearl,
  };
  return cachedPalette;
}

export function resetCarouselMenagerieCaches(): void {
  if (!cachedPalette) return;
  for (const t of cachedPalette.textures) t.dispose();
  for (const m of cachedPalette.materials) m.dispose();
  cachedPalette = null;
}

/* ---------------------------------------------------------------------------
 * SHARED CAROUSEL CRAFTSMANSHIP HELPERS
 * --------------------------------------------------------------------------- */

/** Sculpted carousel eye with gilded brow rim, luminous iris, obsidian pupil & crisp white catchlight. */
function addCarouselEye(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sideSign: 1 | -1,
  scale: number,
  irisMat: THREE.Material,
  pal: MenageriePalette
): void {
  const eyeGrp = new THREE.Group();
  eyeGrp.position.set(x, y, z);

  // Gilded eyelid socket rim
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.052 * scale, 0.011 * scale, 6, 12),
    pal.goldLeaf
  );
  rim.rotation.y = sideSign > 0 ? 0.12 : -0.12;
  eyeGrp.add(rim);

  // Colored luminous iris
  const iris = new THREE.Mesh(new THREE.SphereGeometry(0.044 * scale, 10, 8), irisMat);
  iris.scale.set(1.0, 1.0, 0.55);
  iris.position.z = sideSign * 0.008 * scale;
  eyeGrp.add(iris);

  // Glossy jet-black pupil
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.028 * scale, 8, 8), pal.eyeObsidian);
  pupil.position.set(0.005 * scale, 0, sideSign * 0.024 * scale);
  eyeGrp.add(pupil);

  // Bright pure-white specular catchlight bead (brings carved figures to life!)
  const catchlight = new THREE.Mesh(
    new THREE.SphereGeometry(0.011 * scale, 6, 5),
    pal.eyeCatchlight
  );
  catchlight.position.set(0.016 * scale, 0.016 * scale, sideSign * 0.044 * scale);
  eyeGrp.add(catchlight);

  parent.add(eyeGrp);
}

/** Graceful symmetric braided leather-and-gold carousel reins looping from cheek bit to saddle pommel. */
function addBridleReins(
  parent: THREE.Object3D,
  bitX: number,
  bitY: number,
  bitZ: number,
  pommelX: number,
  pommelY: number,
  pommelZ: number,
  pal: MenageriePalette
): void {
  for (const s of [-1, 1] as const) {
    // Ornate gilded brass cheek bit rosette
    const rosette = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.016, 10), pal.goldLeaf);
    rosette.rotation.x = Math.PI / 2;
    rosette.position.set(bitX, bitY, s * bitZ);
    parent.add(rosette);

    const gem = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), pal.jewelRuby);
    gem.position.set(bitX, bitY, s * (bitZ + 0.01));
    parent.add(gem);

    // Sweeping catenary braided rein
    const reinCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(bitX, bitY, s * bitZ),
      new THREE.Vector3(
        THREE.MathUtils.lerp(bitX, pommelX, 0.36),
        Math.min(bitY, pommelY) - 0.14,
        s * (bitZ + 0.11)
      ),
      new THREE.Vector3(
        THREE.MathUtils.lerp(bitX, pommelX, 0.72),
        Math.min(bitY, pommelY) - 0.18,
        s * Math.max(pommelZ + 0.09, bitZ + 0.06)
      ),
      new THREE.Vector3(pommelX, pommelY, s * pommelZ),
    ]);
    const rein = new THREE.Mesh(new THREE.TubeGeometry(reinCurve, 14, 0.014, 6, false), pal.leatherDark);
    parent.add(rein);

    // Delicate gold bead trim clips along the rein
    for (const u of [0.28, 0.58]) {
      const p = reinCurve.getPoint(u);
      const clasp = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), pal.goldLeaf);
      clasp.position.copy(p);
      parent.add(clasp);
    }
  }
}

/** Heirloom Royal Maroon Velvet & 24K Gold Okir carousel saddle, stirrups, pole collar & gold tassels. */
function addRoyalCarouselSaddle(
  parent: THREE.Object3D,
  saddleX: number,
  saddleY: number,
  widthHalf: number,
  pal: MenageriePalette
): void {
  const sGrp = new THREE.Group();

  // Scalloped Okir-embroidered maroon saddle-blanket draped gracefully over both flanks
  for (const s of [-1, 1] as const) {
    const flapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(saddleX, saddleY - 0.03, s * (widthHalf * 0.42)),
      new THREE.Vector3(saddleX, saddleY - 0.13, s * (widthHalf * 0.94)),
      new THREE.Vector3(saddleX, saddleY - 0.36, s * (widthHalf * 1.04)),
    ]);
    const flapPts = flapCurve.getPoints(8);
    const flapShape = new THREE.Shape();
    flapShape.moveTo(-0.34, 0);
    flapShape.quadraticCurveTo(-0.36, -0.26, -0.22, -0.34);
    flapShape.quadraticCurveTo(0, -0.39, 0.22, -0.34);
    flapShape.quadraticCurveTo(0.36, -0.26, 0.34, 0);
    flapShape.closePath();

    const flapGeo = new THREE.ExtrudeGeometry(flapShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    });
    const flap = new THREE.Mesh(flapGeo, pal.okirPanel);
    flap.position.set(saddleX, saddleY - 0.06, s * (widthHalf + 0.01));
    flap.rotation.x = s * -0.14;
    sGrp.add(flap);

    // Gilded brass bottom fringe trim & 3 swinging gold tassels
    for (const tx of [-0.2, 0, 0.2]) {
      const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.075, 6), pal.goldLeaf);
      tassel.position.set(saddleX + tx, saddleY - 0.43, s * (widthHalf + 0.075));
      tassel.rotation.z = Math.PI;
      sGrp.add(tassel);
    }

    // Fine leather strap + arched golden stirrup
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.34, 0.012), pal.leatherDark);
    strap.position.set(saddleX + 0.07, saddleY - 0.3, s * (widthHalf + 0.085));
    sGrp.add(strap);

    const stirrup = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.014, 6, 12), pal.goldLeaf);
    stirrup.position.set(saddleX + 0.07, saddleY - 0.51, s * (widthHalf + 0.09));
    stirrup.rotation.y = Math.PI / 2;
    sGrp.add(stirrup);

    // Keep unused variable check clean via midpoint reference
    void flapPts;
  }

  // Plush quilted diamond-tufted velvet seat cushion
  const cushion = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10), pal.velvetMaroon);
  cushion.scale.set(1.12, 0.24, widthHalf / 0.32);
  cushion.position.set(saddleX, saddleY - 0.03, 0);
  sGrp.add(cushion);

  // Scrolled gilded front pommel with ruby cabochon
  const pommel = new THREE.Mesh(
    new THREE.TorusGeometry(widthHalf * 0.64, 0.044, 8, 16, Math.PI),
    pal.goldLeaf
  );
  pommel.position.set(saddleX + 0.32, saddleY - 0.02, 0);
  pommel.rotation.y = Math.PI / 2;
  sGrp.add(pommel);

  const pommelGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.038, 0), pal.jewelRuby);
  pommelGem.position.set(saddleX + 0.35, saddleY + widthHalf * 0.64 - 0.02, 0);
  sGrp.add(pommelGem);

  // High curved gilded cantle backrest with velvet bolster
  const cantle = new THREE.Mesh(
    new THREE.TorusGeometry(widthHalf * 0.72, 0.052, 8, 16, Math.PI),
    pal.goldLeaf
  );
  cantle.position.set(saddleX - 0.32, saddleY + 0.03, 0);
  cantle.rotation.y = Math.PI / 2;
  cantle.rotation.z = -0.22;
  sGrp.add(cantle);

  const cantlePad = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), pal.velvetMaroon);
  cantlePad.scale.set(0.45, 0.72, widthHalf / 0.28);
  cantlePad.position.set(saddleX - 0.3, saddleY + 0.09, 0);
  sGrp.add(cantlePad);

  // Vertical brass carousel pole bushing collar cleanly gripping the jumper pole at (0, saddleY, 0)
  const poleCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.115, 0.15, 12),
    pal.goldAntique
  );
  poleCollar.position.set(0, saddleY + 0.02, 0);
  sGrp.add(poleCollar);

  const poleRing = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.022, 6, 14), pal.goldLeaf);
  poleRing.rotation.x = Math.PI / 2;
  poleRing.position.set(0, saddleY + 0.095, 0);
  sGrp.add(poleRing);

  parent.add(sGrp);
}

/** Curved sculpted feather blade with tapered tip (useful for Sarimanok, Adarna & Kambal Tandang). */
function createPlumeGeometry(length: number, width: number, archY: number, droopY: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(length * 0.28, width * 0.56, length * 0.72, width * 0.48, length, 0);
  shape.bezierCurveTo(length * 0.72, -width * 0.48, length * 0.28, -width * 0.56, 0, 0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.center();

  // Gently bend the feather lengthwise into an organic sculptural S-arch
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const u = THREE.MathUtils.clamp((x + length * 0.5) / length, 0, 1);
    const bend = Math.sin(u * Math.PI) * archY - u * u * droopY;
    pos.setZ(i, pos.getZ(i) + bend);
  }
  geo.computeVertexNormals();
  return geo;
}

/* ---------------------------------------------------------------------------
 * 1. KAMBAL NA TANDANG — Royal Hand-Carved Golden Festival Rooster (Slots 0 & 4)
 * --------------------------------------------------------------------------- */
export function buildCarouselKambalTandang(): THREE.Group {
  const pal = getPalette();
  const g = new THREE.Group();

  // Proud barrel-chested carved golden-feather torso (local +X forward)
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 14), pal.tandangGold);
  torso.scale.set(1.52, 0.96, 0.78);
  torso.position.set(0.0, 1.15, 0);
  torso.castShadow = true;
  g.add(torso);

  // Gleaming puffed pearl-gold breastplate medallion & layered chest hackles
  const breast = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12), pal.sarimanokIvory);
  breast.scale.set(1.06, 1.14, 0.86);
  breast.position.set(0.46, 1.24, 0);
  g.add(breast);

  // Ornate Royal Maroon & 24K Gold chest harness with ruby sunburst medallion
  const harness = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.036, 8, 18), pal.goldLeaf);
  harness.position.set(0.56, 1.28, 0);
  harness.rotation.y = Math.PI / 2;
  harness.rotation.x = 0.34;
  g.add(harness);

  const breastRuby = new THREE.Mesh(new THREE.OctahedronGeometry(0.068, 0), pal.jewelRuby);
  breastRuby.position.set(0.84, 1.24, 0);
  g.add(breastRuby);

  // Proud sweeping S-curved rooster neck with gilded layered hackle feathers
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.42, 1.32, 0),
    new THREE.Vector3(0.66, 1.62, 0),
    new THREE.Vector3(0.76, 1.94, 0),
    new THREE.Vector3(0.84, 2.16, 0),
  ]);
  const neck = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 14, 0.16, 10, false), pal.tandangGold);
  neck.castShadow = true;
  g.add(neck);

  // Flowing golden & crimson hackle feather collar cascading around the neck base
  for (let h = 0; h < 10; h++) {
    const a = (h / 10) * Math.PI * 2;
    const hackle = new THREE.Mesh(
      new THREE.ConeGeometry(0.064, 0.34, 6),
      h % 3 === 0 ? pal.lacquerCrimson : pal.goldLeaf
    );
    hackle.position.set(
      0.56 + Math.cos(a) * 0.17,
      1.62 - Math.abs(Math.cos(a)) * 0.05,
      Math.sin(a) * 0.17
    );
    hackle.rotation.z = Math.PI + Math.cos(a) * 0.42;
    hackle.rotation.x = -Math.sin(a) * 0.42;
    g.add(hackle);
  }

  // Sculpted proud rooster head (stays below y = 2.66 for unobstructed Ride POV!)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 14, 12), pal.tandangGold);
  head.scale.set(1.18, 1.0, 0.88);
  head.position.set(0.88, 2.22, 0);
  g.add(head);

  // Glossy Crimson-Ruby 5-point carved Filipino rooster comb (high-contrast crown silhouette!)
  const combSpikes: [number, number, number][] = [
    [0.74, 2.38, 0.12],
    [0.82, 2.45, 0.16],
    [0.9, 2.48, 0.17],
    [0.98, 2.43, 0.14],
    [1.04, 2.35, 0.1],
  ];
  for (const [cx, cy, ch] of combSpikes) {
    const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), pal.crimsonComb);
    lobe.scale.set(0.85, ch / 0.06, 0.42);
    lobe.position.set(cx, cy, 0);
    lobe.rotation.z = -0.18;
    g.add(lobe);
  }

  // Glossy crimson wattles hanging beneath the golden beak + white earlobes
  for (const s of [-1, 1] as const) {
    const wattle = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), pal.crimsonComb);
    wattle.scale.set(0.82, 1.55, 0.48);
    wattle.position.set(1.01, 2.04, s * 0.048);
    wattle.rotation.z = 0.22;
    g.add(wattle);

    const earLobe = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), pal.pearlCoach);
    earLobe.scale.set(1.1, 0.8, 0.4);
    earLobe.position.set(0.84, 2.16, s * 0.145);
    g.add(earLobe);

    // Expressive golden-amber rooster eyes with crisp white catchlights
    addCarouselEye(g, 0.94, 2.25, s * 0.14, s, 0.92, pal.eyeAmber, pal);
  }

  // Curved gleaming gilded upper & lower beak
  const upperBeak = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.26, 8), pal.goldLeaf);
  upperBeak.rotation.z = -Math.PI * 0.56;
  upperBeak.position.set(1.14, 2.2, 0);
  g.add(upperBeak);

  const lowerBeak = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.17, 7), pal.goldAntique);
  lowerBeak.rotation.z = -Math.PI * 0.44;
  lowerBeak.position.set(1.1, 2.13, 0);
  g.add(lowerBeak);

  // Braided reins from cheek rosette back to the saddle pommel
  addBridleReins(g, 0.95, 2.11, 0.15, 0.28, 1.62, 0.18, pal);

  // Layered Polychrome Folded Wings (gold, crimson & emerald feather tiers hugging flanks cleanly)
  const wingPlumeGeo = createPlumeGeometry(0.62, 0.24, 0.04, 0.02);
  for (const s of [-1, 1] as const) {
    const wingGrp = new THREE.Group();
    wingGrp.position.set(0.08, 1.18, s * 0.34);
    wingGrp.rotation.y = s * -0.14;
    wingGrp.rotation.z = -0.14;

    const wingTiers: { mat: THREE.Material; dx: number; dy: number; dz: number; sc: number; rz: number }[] = [
      { mat: pal.goldLeaf, dx: 0.06, dy: 0.09, dz: s * 0.03, sc: 1.05, rz: 0.08 },
      { mat: pal.lacquerCrimson, dx: -0.02, dy: 0.01, dz: s * 0.015, sc: 1.0, rz: -0.04 },
      { mat: pal.lacquerEmerald, dx: -0.1, dy: -0.08, dz: 0, sc: 0.92, rz: -0.14 },
    ];
    for (const tier of wingTiers) {
      const feather = new THREE.Mesh(wingPlumeGeo, tier.mat);
      feather.scale.setScalar(tier.sc);
      feather.position.set(tier.dx, tier.dy, tier.dz);
      feather.rotation.z = tier.rz;
      wingGrp.add(feather);
    }
    g.add(wingGrp);
  }

  // Grand Sweeping Cascading Festival Sickle Tail Plumes (Iridescent Emerald, Crimson, Sapphire & 24K Gold!)
  const tailMats = [
    pal.lacquerEmerald,
    pal.goldLeaf,
    pal.lacquerCrimson,
    pal.lacquerEmerald,
    pal.goldLeaf,
    pal.lacquerSapphire,
    pal.lacquerEmerald,
  ];
  for (let i = 0; i < 7; i++) {
    const spread = (i - 3) * 0.14;
    const heightBoost = 0.26 - Math.abs(i - 3) * 0.055;
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.56, 1.24, spread * 0.45),
      new THREE.Vector3(-0.92, 1.72 + heightBoost, spread * 1.15),
      new THREE.Vector3(-1.32, 1.94 + heightBoost * 0.9, spread * 1.65),
      new THREE.Vector3(-1.56, 1.48 + heightBoost * 0.4, spread * 1.95),
    ]);
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(tailCurve, 18, 0.054 - Math.abs(i - 3) * 0.004, 7, false),
      tailMats[i]
    );
    tube.scale.set(1.0, 1.15, 0.55);
    tube.castShadow = true;
    g.add(tube);

    // Gilded feather-tip finial droplet
    const tipPos = tailCurve.getPoint(1);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 6), pal.goldLeaf);
    tip.scale.set(1.3, 0.7, 0.45);
    tip.position.copy(tipPos);
    g.add(tip);
  }

  // Muscular feathered thighs, golden-spurred legs & articulated prancing claws
  for (const [s, strideX, liftY] of [
    [-1, 0.12, 0.06],
    [1, -0.1, 0.0],
  ] as [1 | -1, number, number][]) {
    const thigh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), pal.tandangGold);
    thigh.scale.set(0.9, 1.25, 0.75);
    thigh.position.set(strideX, 0.82 + liftY * 0.5, s * 0.24);
    g.add(thigh);

    const shinCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(strideX, 0.74 + liftY * 0.5, s * 0.24),
      new THREE.Vector3(strideX - 0.08, 0.52 + liftY, s * 0.24),
      new THREE.Vector3(strideX + 0.06, 0.34 + liftY, s * 0.24),
    ]);
    const shin = new THREE.Mesh(new THREE.TubeGeometry(shinCurve, 10, 0.042, 7, false), pal.goldAntique);
    g.add(shin);

    // Iconic fighting-rooster golden spur!
    const spur = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.12, 6), pal.goldLeaf);
    spur.position.set(strideX - 0.09, 0.46 + liftY, s * 0.24);
    spur.rotation.z = 1.15;
    g.add(spur);

    // Three articulated front toes + rear claw
    for (const tz of [-0.07, 0, 0.07]) {
      const toe = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.15, 5), pal.goldAntique);
      toe.rotation.z = -Math.PI * 0.46;
      toe.rotation.y = -tz * 3.5;
      toe.position.set(strideX + 0.14, 0.31 + liftY, s * 0.24 + tz);
      g.add(toe);
    }
  }

  // Royal Maroon Velvet & 24K Gold Okir carousel saddle (y = 1.55)
  addRoyalCarouselSaddle(g, -0.06, 1.55, 0.36, pal);
  return g;
}

/* ---------------------------------------------------------------------------
 * 2. NOBLE TIKBALANG — Glossy Dappled Chestnut Carousel Steed (Slot 1)
 * --------------------------------------------------------------------------- */
export function buildCarouselTikbalang(): THREE.Group {
  const pal = getPalette();
  const g = new THREE.Group();

  // Sculpted glossy dappled-chestnut equine barrel, proud chest & muscular haunches
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.41, 16, 14), pal.chestnutCoat);
  chest.scale.set(1.16, 1.04, 0.84);
  chest.position.set(0.34, 1.18, 0);
  chest.castShadow = true;
  g.add(chest);

  const mid = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.36, 0.72, 14), pal.chestnutCoat);
  mid.rotation.z = Math.PI / 2;
  mid.scale.set(1, 1, 0.84);
  mid.position.set(-0.04, 1.17, 0);
  mid.castShadow = true;
  g.add(mid);

  const croup = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 14), pal.chestnutCoat);
  croup.scale.set(1.18, 1.02, 0.85);
  croup.position.set(-0.44, 1.19, 0);
  croup.castShadow = true;
  g.add(croup);

  // Jeweled Royal Maroon & 24K Gold Breast Collar with Emerald Sunburst Medallion
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.042, 8, 20), pal.goldLeaf);
  collar.position.set(0.56, 1.26, 0);
  collar.rotation.y = Math.PI / 2;
  collar.rotation.x = 0.42;
  g.add(collar);

  const medallionRing = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 12), pal.goldLeaf);
  medallionRing.rotation.z = Math.PI / 2;
  medallionRing.position.set(0.82, 1.19, 0);
  g.add(medallionRing);

  const chestGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.058, 0), pal.jewelEmerald);
  chestGem.position.set(0.84, 1.19, 0);
  g.add(chestGem);

  // Arched Regal Stallion Neck
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.46, 1.32, 0),
    new THREE.Vector3(0.7, 1.68, 0),
    new THREE.Vector3(0.84, 2.02, 0),
    new THREE.Vector3(0.95, 2.18, 0),
  ]);
  const neck = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 14, 0.18, 10, false), pal.chestnutCoat);
  neck.castShadow = true;
  g.add(neck);

  // Chiseled Equine Head, Cheekbones, White Forehead Blaze, Tapered Muzzle & Flared Nostrils
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.195, 14, 12), pal.chestnutCoat);
  skull.scale.set(1.22, 0.96, 0.84);
  skull.position.set(1.01, 2.2, 0);
  g.add(skull);

  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.135, 0.4, 12), pal.chestnutCoat);
  muzzle.rotation.z = -Math.PI * 0.65;
  muzzle.position.set(1.26, 2.04, 0);
  g.add(muzzle);

  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.092, 10, 8), pal.leatherDark);
  noseTip.scale.set(1.05, 0.9, 0.92);
  noseTip.position.set(1.42, 1.94, 0);
  g.add(noseTip);

  // Characteristic pearl-white forehead blaze stripe down the nasal bridge
  const blaze = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.055), pal.pearlCoach);
  blaze.position.set(1.22, 2.16, 0);
  blaze.rotation.z = -0.46;
  g.add(blaze);

  // Sculpted jaw cheeks, flared dark nostrils, expressive amber eyes & tall alerted Tikbalang ears
  for (const s of [-1, 1] as const) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), pal.chestnutCoat);
    cheek.position.set(0.96, 2.09, s * 0.11);
    g.add(cheek);

    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), pal.eyeObsidian);
    nostril.position.set(1.43, 1.98, s * 0.058);
    g.add(nostril);

    addCarouselEye(g, 1.07, 2.23, s * 0.135, s, 0.96, pal.eyeAmber, pal);

    // Tall pointed mythic Tikbalang ears with maroon velvet inner ear
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.056, 0.3, 8), pal.chestnutCoat);
    ear.position.set(0.92, 2.48, s * 0.105);
    ear.rotation.z = 0.18;
    ear.rotation.x = s * 0.14;
    g.add(ear);

    const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.2, 6), pal.velvetMaroon);
    innerEar.position.set(0.94, 2.46, s * 0.105);
    innerEar.rotation.z = 0.16;
    innerEar.rotation.x = s * 0.14;
    g.add(innerEar);
  }

  // Jeweled Gilded Bridal Headstall + Curved Braided Reins back to Pommel
  const noseband = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.017, 6, 16), pal.goldLeaf);
  noseband.position.set(1.28, 2.03, 0);
  noseband.rotation.y = Math.PI / 2;
  noseband.rotation.x = 0.45;
  g.add(noseband);

  const browband = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.018, 6, 16), pal.goldLeaf);
  browband.position.set(1.04, 2.31, 0);
  browband.rotation.x = Math.PI / 2;
  browband.rotation.y = 0.25;
  g.add(browband);

  const browRuby = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), pal.jewelRuby);
  browRuby.position.set(1.16, 2.31, 0);
  g.add(browRuby);

  addBridleReins(g, 1.24, 1.98, 0.11, 0.24, 1.62, 0.19, pal);

  // Iconic Blazing Cream-Ivory & 24K Gold Sculpted Flame Mane cascading along the neck crest
  for (let i = 0; i < 9; i++) {
    const u = i / 8;
    const p = neckCurve.getPoint(u);
    const lock = new THREE.Mesh(
      new THREE.ConeGeometry(0.072 - u * 0.016, 0.34 - u * 0.06, 7),
      i % 2 === 0 ? pal.ivoryMane : pal.goldLeaf
    );
    lock.position.set(p.x - 0.15, p.y + 0.09, (i % 2 === 0 ? 1 : -1) * 0.055);
    lock.rotation.z = 1.08 + u * 0.22;
    lock.rotation.x = (i % 2 === 0 ? 1 : -1) * 0.24;
    g.add(lock);
  }

  // Sweeping Multi-Tier Ivory-Cream & Gold Flowing Tail Plumes
  for (const [dz, dy, mat] of [
    [0, 0, pal.ivoryMane],
    [0.09, -0.04, pal.goldLeaf],
    [-0.09, -0.04, pal.goldLeaf],
    [0.05, 0.08, pal.ivoryMane],
    [-0.05, 0.08, pal.ivoryMane],
  ] as [number, number, THREE.Material][]) {
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.82, 1.32 + dy * 0.4, dz * 0.4),
      new THREE.Vector3(-1.12, 1.44 + dy, dz * 1.05),
      new THREE.Vector3(-1.38, 1.12 + dy, dz * 1.45),
      new THREE.Vector3(-1.46, 0.62 + dy * 0.6, dz * 1.65),
    ]);
    const tailStrand = new THREE.Mesh(
      new THREE.TubeGeometry(tailCurve, 14, 0.064, 7, false),
      mat
    );
    g.add(tailStrand);
  }

  // Dynamic Prancing Gallop Legs with Feathered Ivory Fetlocks & Burnished Bronze Hooves
  const buildLeg = (pts: THREE.Vector3[], radius: number) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const leg = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, radius, 8, false), pal.chestnutCoat);
    leg.castShadow = true;
    g.add(leg);

    const end = pts[pts.length - 1];
    // Sculpted ivory feathered fetlock tuft
    const fetlock = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.42, 0.16, 8), pal.ivoryMane);
    fetlock.position.set(end.x - 0.02, end.y + 0.08, end.z);
    fetlock.rotation.z = Math.PI;
    g.add(fetlock);

    // Gilded ankle band + burnished bronze hoof
    const band = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.06, 0.015, 6, 10), pal.goldLeaf);
    band.rotation.x = Math.PI / 2;
    band.position.set(end.x, end.y + 0.075, end.z);
    g.add(band);

    const hoof = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.96, radius * 1.24, 0.1, 10),
      pal.hoofBronze
    );
    hoof.position.set(end.x, end.y - 0.02, end.z);
    g.add(hoof);
  };

  // Front legs (high noble prance!)
  buildLeg(
    [
      new THREE.Vector3(0.46, 1.04, 0.24),
      new THREE.Vector3(0.76, 0.84, 0.26),
      new THREE.Vector3(1.06, 0.56, 0.25),
    ],
    0.064
  );
  buildLeg(
    [
      new THREE.Vector3(0.42, 1.04, -0.24),
      new THREE.Vector3(0.7, 0.98, -0.26),
      new THREE.Vector3(0.92, 0.72, -0.25),
    ],
    0.064
  );
  // Hind legs (powerful leaping drive)
  buildLeg(
    [
      new THREE.Vector3(-0.56, 1.06, 0.24),
      new THREE.Vector3(-0.78, 0.74, 0.25),
      new THREE.Vector3(-0.98, 0.36, 0.24),
    ],
    0.068
  );
  buildLeg(
    [
      new THREE.Vector3(-0.52, 1.06, -0.24),
      new THREE.Vector3(-0.7, 0.76, -0.25),
      new THREE.Vector3(-0.84, 0.42, -0.24),
    ],
    0.068
  );

  // Royal Maroon Velvet & 24K Gold Okir carousel saddle (y = 1.54)
  addRoyalCarouselSaddle(g, -0.08, 1.54, 0.36, pal);
  return g;
}

/* ---------------------------------------------------------------------------
 * 3. CARVED BABY BAKUNAWA — Moonlit-Teal & Jade Sea-Dragon (Slot 3)
 * --------------------------------------------------------------------------- */
export function buildCarouselBabyBakunawa(): THREE.Group {
  const pal = getPalette();
  const g = new THREE.Group();

  // Sinuous Dragon Spine with Overlapping Jade-Emerald & Moonlit-Teal Scale Lacquer
  const spinePts = [
    new THREE.Vector3(-1.14, 1.44, 0),
    new THREE.Vector3(-0.78, 1.24, 0),
    new THREE.Vector3(-0.34, 1.13, 0),
    new THREE.Vector3(0.16, 1.18, 0),
    new THREE.Vector3(0.58, 1.44, 0),
    new THREE.Vector3(0.84, 1.84, 0),
    new THREE.Vector3(1.02, 2.02, 0),
  ];
  const spineCurve = new THREE.CatmullRomCurve3(spinePts);

  // Tapered organic body segments along the spine (wider belly, sleeker neck & tail)
  const segCount = 20;
  for (let i = 0; i <= segCount; i++) {
    const u = i / segCount;
    const p = spineCurve.getPoint(u);
    const radius =
      u < 0.22
        ? THREE.MathUtils.lerp(0.11, 0.28, u / 0.22)
        : u < 0.65
          ? 0.28 + Math.sin(((u - 0.22) / 0.43) * Math.PI) * 0.1
          : THREE.MathUtils.lerp(0.28, 0.17, (u - 0.65) / 0.35);

    const seg = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 10), pal.bakunawaScale);
    seg.scale.set(1.18, 0.94, 0.88);
    seg.position.copy(p);
    seg.castShadow = true;
    g.add(seg);

    // Mother-of-pearl ribbed belly scute plate underneath torso & chest
    if (u > 0.14 && u < 0.82 && i % 2 === 0) {
      const scute = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 0.82, 10, 8),
        pal.bakunawaBelly
      );
      scute.scale.set(1.02, 0.42, 0.84);
      scute.position.set(p.x, p.y - radius * 0.64, 0);
      g.add(scute);
    }
  }

  // Translucent Glowing Aquamarine Dorsal Fin Sails + Gilded Fin-Spines along neck & tail!
  const finSpineSpots = [0.06, 0.13, 0.2, 0.66, 0.74, 0.82, 0.9];
  for (const u of finSpineSpots) {
    const p = spineCurve.getPoint(u);
    const t = spineCurve.getTangent(u);
    const finH = u > 0.5 ? 0.32 : 0.28;

    const spineRay = new THREE.Mesh(new THREE.ConeGeometry(0.022, finH, 6), pal.goldLeaf);
    spineRay.position.set(p.x - t.y * 0.22, p.y + t.x * 0.22, 0);
    spineRay.rotation.z = Math.atan2(t.y, t.x) + 0.36;
    g.add(spineRay);

    // Glowing translucent sail web behind each dorsal ray
    const sail = new THREE.Mesh(new THREE.CircleGeometry(finH * 0.56, 8, 0, Math.PI), pal.bakunawaFin);
    sail.position.set(p.x - t.y * 0.18, p.y + t.x * 0.18, 0);
    sail.rotation.z = Math.atan2(t.y, t.x) - 0.15;
    g.add(sail);
  }

  // Friendly Sculpted Baby Dragon Head (rounded snout, golden brow ridges, cheek frills & bright emerald eyes!)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), pal.bakunawaScale);
  head.scale.set(1.24, 0.92, 0.94);
  head.position.set(1.12, 2.04, 0);
  g.add(head);

  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 10), pal.bakunawaScale);
  snout.scale.set(1.28, 0.74, 0.88);
  snout.position.set(1.36, 1.98, 0);
  g.add(snout);

  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), pal.bakunawaBelly);
  chin.scale.set(1.25, 0.45, 0.8);
  chin.position.set(1.32, 1.88, 0);
  g.add(chin);

  // Pair of Iconic Golden Crescent-Moon Horns, Glowing Volcanic-Amber Cheek Frills & Curling Barbels
  for (const s of [-1, 1] as const) {
    // Expressive glowing golden-amber dragon eyes with white catchlights (matches coaster Bakunawa!)
    addCarouselEye(g, 1.2, 2.1, s * 0.175, s, 1.12, pal.eyeAmber, pal);

    // Flared nostril ridge
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 6), pal.goldAntique);
    nostril.position.set(1.48, 2.02, s * 0.068);
    g.add(nostril);

    // Sweeping golden crescent-moon horns
    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.04, 2.2, s * 0.11),
      new THREE.Vector3(0.9, 2.4, s * 0.18),
      new THREE.Vector3(0.72, 2.48, s * 0.22),
    ]);
    const horn = new THREE.Mesh(new THREE.TubeGeometry(hornCurve, 10, 0.036, 7, false), pal.goldLeaf);
    g.add(horn);

    // Glowing aqua fan cheek frills with brass struts
    for (const [ang, len] of [
      [-0.35, 0.26],
      [0.05, 0.3],
      [0.45, 0.24],
    ] as [number, number][]) {
      const frillWeb = new THREE.Mesh(new THREE.ConeGeometry(0.065, len, 4), pal.bakunawaFin);
      frillWeb.scale.set(1.0, 1.0, 0.28);
      frillWeb.position.set(0.92, 2.02 + ang * 0.26, s * 0.23);
      frillWeb.rotation.z = Math.PI * 0.58 + ang;
      frillWeb.rotation.y = s * -0.45;
      g.add(frillWeb);
    }

    // Playful curling golden sea-dragon whiskers (barbels)
    const barbelCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.44, 1.94, s * 0.09),
      new THREE.Vector3(1.52, 1.78, s * 0.24),
      new THREE.Vector3(1.36, 1.66, s * 0.3),
      new THREE.Vector3(1.22, 1.72, s * 0.22),
    ]);
    const barbel = new THREE.Mesh(new THREE.TubeGeometry(barbelCurve, 12, 0.017, 6, false), pal.goldLeaf);
    g.add(barbel);
  }

  // Braided reins looping from the golden neck collar to the saddle pommel
  addBridleReins(g, 1.12, 1.92, 0.18, 0.24, 1.56, 0.18, pal);

  // Four Paddling Sea-Dragon Paws with Glowing Webbed Fin Fans & Pearl Claws
  const pawDefs: [number, number, number, number][] = [
    [0.42, 0.84, 0.32, 0.32],
    [0.36, 0.9, -0.32, 0.18],
    [-0.48, 0.82, 0.3, -0.28],
    [-0.44, 0.86, -0.3, -0.18],
  ];
  for (const [px, py, pz, tilt] of pawDefs) {
    const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.22, 6, 8), pal.bakunawaScale);
    limb.position.set(px, py, pz);
    limb.rotation.z = tilt;
    g.add(limb);

    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.088, 8, 6), pal.bakunawaScale);
    paw.scale.set(1.25, 0.52, 1.1);
    paw.position.set(px + Math.sin(tilt) * 0.12, py - 0.15, pz);
    g.add(paw);

    // Three pearl claws
    for (const cz of [-0.045, 0, 0.045]) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.07, 5), pal.jewelPearl);
      claw.rotation.z = -Math.PI * 0.45;
      claw.position.set(px + Math.sin(tilt) * 0.12 + 0.1, py - 0.16, pz + cz);
      g.add(claw);
    }
  }

  // Iconic Curled Bakunawa Tail cradling a Luminous Full Moon Pearl framed in a Golden Eclipse Halo!
  const tailLoop = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.12, 1.44, 0),
    new THREE.Vector3(-1.46, 1.66, 0),
    new THREE.Vector3(-1.62, 1.98, 0),
    new THREE.Vector3(-1.38, 2.22, 0),
    new THREE.Vector3(-1.08, 2.08, 0),
  ]);
  const tailTube = new THREE.Mesh(new THREE.TubeGeometry(tailLoop, 20, 0.082, 8, false), pal.bakunawaScale);
  g.add(tailTube);

  // Glowing aqua-and-gold tail fan paddle
  const tailFan = new THREE.Mesh(new THREE.CircleGeometry(0.22, 10, -0.6, Math.PI * 1.1), pal.bakunawaFin);
  tailFan.position.set(-1.06, 2.08, 0);
  tailFan.rotation.z = 2.4;
  g.add(tailFan);

  // Luminous Full Moon Pearl + Gilded Sun-Eclipse Ring cradled at the tail loop center
  const moonPearl = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), pal.moonPearl);
  moonPearl.position.set(-1.34, 1.9, 0);
  g.add(moonPearl);

  const eclipseRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.02, 8, 20), pal.goldLeaf);
  eclipseRing.position.set(-1.34, 1.9, 0);
  eclipseRing.rotation.y = 0.25;
  g.add(eclipseRing);

  // Royal Maroon Velvet & 24K Gold Okir carousel saddle (y = 1.50)
  addRoyalCarouselSaddle(g, -0.06, 1.5, 0.36, pal);
  return g;
}

/* ---------------------------------------------------------------------------
 * 4. JEWELED SARIMANOK — Polychrome Maranao Royal Bird (Slot 5)
 * --------------------------------------------------------------------------- */
export function buildCarouselSarimanok(): THREE.Group {
  const pal = getPalette();
  const g = new THREE.Group();

  // Sculpted Pearl-Ivory & Gold Feather Torso (high contrast so polychrome Maranao plumes dazzle!)
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 14), pal.sarimanokIvory);
  body.scale.set(1.5, 0.94, 0.78);
  body.position.set(0.0, 1.15, 0);
  body.castShadow = true;
  g.add(body);

  // Embroidered Maroon & 24K Gold Okir Breast Collar with Sapphire Medallion
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.04, 8, 18), pal.goldLeaf);
  collar.position.set(0.54, 1.26, 0);
  collar.rotation.y = Math.PI / 2;
  collar.rotation.x = 0.34;
  g.add(collar);

  const breastSapphire = new THREE.Mesh(new THREE.OctahedronGeometry(0.066, 0), pal.jewelSapphire);
  breastSapphire.position.set(0.82, 1.23, 0);
  g.add(breastSapphire);

  // Proud S-Curved Sarimanok Neck
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.42, 1.32, 0),
    new THREE.Vector3(0.66, 1.68, 0),
    new THREE.Vector3(0.78, 2.02, 0),
    new THREE.Vector3(0.86, 2.22, 0),
  ]);
  const neck = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 14, 0.145, 10, false), pal.sarimanokIvory);
  neck.castShadow = true;
  g.add(neck);

  // Polychrome Maranao Neck Ruff (alternating Crimson, Emerald, Sapphire & Gold feathers)
  const ruffMats = [pal.lacquerCrimson, pal.goldLeaf, pal.lacquerEmerald, pal.lacquerSapphire];
  for (let r = 0; r < 12; r++) {
    const a = (r / 12) * Math.PI * 2;
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.056, 0.3, 6), ruffMats[r % ruffMats.length]);
    f.position.set(0.58 + Math.cos(a) * 0.16, 1.62, Math.sin(a) * 0.16);
    f.rotation.z = Math.PI + Math.cos(a) * 0.4;
    f.rotation.x = -Math.sin(a) * 0.4;
    g.add(f);
  }

  // Sculpted Royal Bird Head + Elaborate Maranao Okir Crimson & Gold Crown Crest
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 14, 12), pal.sarimanokIvory);
  head.scale.set(1.18, 0.98, 0.88);
  head.position.set(0.9, 2.26, 0);
  g.add(head);

  // Scrolled Maranao Okir Crest plumes fanning majestically upward & back
  const crestConfigs: { pts: THREE.Vector3[]; mat: THREE.Material; gem: THREE.Material }[] = [
    {
      pts: [
        new THREE.Vector3(0.94, 2.38, 0),
        new THREE.Vector3(0.9, 2.6, 0),
        new THREE.Vector3(0.72, 2.66, 0),
      ],
      mat: pal.lacquerCrimson,
      gem: pal.jewelRuby,
    },
    {
      pts: [
        new THREE.Vector3(0.86, 2.38, 0),
        new THREE.Vector3(0.76, 2.58, 0),
        new THREE.Vector3(0.56, 2.58, 0),
      ],
      mat: pal.goldLeaf,
      gem: pal.jewelEmerald,
    },
    {
      pts: [
        new THREE.Vector3(0.78, 2.34, 0),
        new THREE.Vector3(0.64, 2.48, 0),
        new THREE.Vector3(0.46, 2.42, 0),
      ],
      mat: pal.lacquerTurquoise,
      gem: pal.jewelSapphire,
    },
  ];
  for (const cfg of crestConfigs) {
    const c = new THREE.CatmullRomCurve3(cfg.pts);
    const crestTube = new THREE.Mesh(new THREE.TubeGeometry(c, 12, 0.036, 7, false), cfg.mat);
    g.add(crestTube);
    const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.044, 0), cfg.gem);
    tip.position.copy(cfg.pts[2]);
    g.add(tip);
  }

  // Jeweled Golden Eyes with Sapphire Irises & White Catchlights
  for (const s of [-1, 1] as const) {
    addCarouselEye(g, 0.96, 2.29, s * 0.135, s, 0.96, pal.eyeSapphire, pal);
  }

  // Curved Gilded Beak + Beaded Brass Chain + Carved Ruby-and-Gold Ceremonial Fish!
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.32, 8), pal.goldLeaf);
  beak.rotation.z = -Math.PI * 0.56;
  beak.position.set(1.18, 2.23, 0);
  g.add(beak);

  // Fine beaded gold chain dangling from beak tip
  for (let b = 0; b < 5; b++) {
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), pal.goldLeaf);
    bead.position.set(1.33, 2.15 - b * 0.055, 0);
    g.add(bead);
  }

  // Iconic Carved Ruby-Lacquer & Gold Ceremonial Sarimanok Fish
  const fishGrp = new THREE.Group();
  fishGrp.position.set(1.33, 1.84, 0);
  fishGrp.rotation.z = 0.22;
  const fishBody = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), pal.lacquerCrimson);
  fishBody.scale.set(1.65, 0.72, 0.42);
  fishGrp.add(fishBody);

  const fishBand = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.015, 6, 12), pal.goldLeaf);
  fishBand.rotation.y = Math.PI / 2;
  fishGrp.add(fishBand);

  const fishTail = new THREE.Mesh(new THREE.ConeGeometry(0.088, 0.16, 4), pal.goldLeaf);
  fishTail.rotation.z = -Math.PI / 2;
  fishTail.scale.set(1.0, 1.0, 0.35);
  fishTail.position.set(-0.2, 0, 0);
  fishGrp.add(fishTail);

  const fishDorsal = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.11, 4), pal.lacquerTurquoise);
  fishDorsal.scale.set(1.4, 1.0, 0.3);
  fishDorsal.position.set(0.02, 0.1, 0);
  fishGrp.add(fishDorsal);

  for (const s of [-1, 1] as const) {
    const fEye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 5), pal.eyeObsidian);
    fEye.position.set(0.1, 0.025, s * 0.042);
    fishGrp.add(fEye);
  }
  g.add(fishGrp);

  addBridleReins(g, 0.98, 2.15, 0.14, 0.24, 1.62, 0.18, pal);

  // Polychrome Maranao Layered Wings (Crimson, Emerald, Sapphire & Gold feathers)
  const wingPlumeGeo = createPlumeGeometry(0.68, 0.24, 0.05, 0.02);
  const wingMats = [pal.goldLeaf, pal.lacquerCrimson, pal.lacquerEmerald, pal.lacquerSapphire];
  for (const s of [-1, 1] as const) {
    const wGrp = new THREE.Group();
    wGrp.position.set(0.08, 1.18, s * 0.34);
    wGrp.rotation.y = s * -0.16;
    for (let k = 0; k < 4; k++) {
      const f = new THREE.Mesh(wingPlumeGeo, wingMats[k]);
      f.scale.setScalar(1.04 - k * 0.07);
      f.position.set(0.08 - k * 0.08, 0.1 - k * 0.075, s * (0.04 - k * 0.012));
      f.rotation.z = 0.14 - k * 0.1;
      wGrp.add(f);
    }
    g.add(wGrp);
  }

  // Grand Cascading Polychrome Peacock-Eye Tail Plumes (7 vibrant lacquered plumes with jeweled ocelli!)
  const tailPalette: { mat: THREE.Material; gem: THREE.Material }[] = [
    { mat: pal.lacquerSapphire, gem: pal.jewelEmerald },
    { mat: pal.lacquerEmerald, gem: pal.jewelRuby },
    { mat: pal.lacquerCrimson, gem: pal.jewelSapphire },
    { mat: pal.goldLeaf, gem: pal.jewelRuby },
    { mat: pal.lacquerCrimson, gem: pal.jewelSapphire },
    { mat: pal.lacquerEmerald, gem: pal.jewelRuby },
    { mat: pal.lacquerTurquoise, gem: pal.jewelEmerald },
  ];
  for (let i = 0; i < 7; i++) {
    const spread = (i - 3) * 0.16;
    const archH = 0.32 - Math.abs(i - 3) * 0.06;
    const tCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.56, 1.24, spread * 0.4),
      new THREE.Vector3(-0.96, 1.72 + archH, spread * 1.15),
      new THREE.Vector3(-1.38, 1.98 + archH * 0.9, spread * 1.75),
      new THREE.Vector3(-1.62, 1.56 + archH * 0.45, spread * 2.05),
    ]);
    const plume = new THREE.Mesh(
      new THREE.TubeGeometry(tCurve, 18, 0.052 - Math.abs(i - 3) * 0.003, 7, false),
      tailPalette[i].mat
    );
    plume.scale.set(1.0, 1.18, 0.52);
    plume.castShadow = true;
    g.add(plume);

    // Iridescent Peacock Eye-Ocellus Medallion at each plume tip!
    const tipPt = tCurve.getPoint(1);
    const ocellusOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.022, 12),
      pal.goldLeaf
    );
    ocellusOuter.rotation.x = Math.PI / 2;
    ocellusOuter.rotation.z = spread * 0.5;
    ocellusOuter.position.copy(tipPt);
    g.add(ocellusOuter);

    const ocellusMid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.074, 0.074, 0.028, 10),
      pal.lacquerTurquoise
    );
    ocellusMid.rotation.x = Math.PI / 2;
    ocellusMid.position.copy(tipPt);
    g.add(ocellusMid);

    const ocellusGem = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 6), tailPalette[i].gem);
    ocellusGem.position.copy(tipPt);
    g.add(ocellusGem);
  }

  // Gilded Bird Legs & Grasping Talons
  for (const [s, dx, dy] of [
    [-1, 0.1, 0.05],
    [1, -0.08, 0.0],
  ] as [1 | -1, number, number][]) {
    const legCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dx, 0.84 + dy * 0.4, s * 0.24),
      new THREE.Vector3(dx - 0.07, 0.54 + dy, s * 0.24),
      new THREE.Vector3(dx + 0.05, 0.34 + dy, s * 0.24),
    ]);
    const leg = new THREE.Mesh(new THREE.TubeGeometry(legCurve, 10, 0.042, 7, false), pal.goldLeaf);
    g.add(leg);

    for (const tz of [-0.065, 0, 0.065]) {
      const talon = new THREE.Mesh(new THREE.ConeGeometry(0.019, 0.14, 5), pal.goldAntique);
      talon.rotation.z = -Math.PI * 0.46;
      talon.rotation.y = -tz * 3.5;
      talon.position.set(dx + 0.13, 0.31 + dy, s * 0.24 + tz);
      g.add(talon);
    }
  }

  // Royal Maroon Velvet & 24K Gold Okir carousel saddle (y = 1.54)
  addRoyalCarouselSaddle(g, -0.08, 1.54, 0.36, pal);
  return g;
}

/* ---------------------------------------------------------------------------
 * 5. RADIANT IBONG ADARNA — Opalescent 7-Song Enchanted Bird (Slot 7)
 * --------------------------------------------------------------------------- */
export function buildCarouselIbongAdarna(): THREE.Group {
  const pal = getPalette();
  const g = new THREE.Group();

  // Graceful Opalescent Pearl-Rose Iridescent Songbird Torso
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 14), pal.adarnaOpalescent);
  body.scale.set(1.52, 0.92, 0.76);
  body.position.set(0.0, 1.14, 0);
  body.castShadow = true;
  g.add(body);

  // Shimmering Amethyst & Rose-Gold Breast Inlay Medallion
  const chestPlume = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), pal.lacquerCoralRose);
  chestPlume.scale.set(1.02, 1.06, 0.78);
  chestPlume.position.set(0.44, 1.21, 0);
  g.add(chestPlume);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 8, 18), pal.goldLeaf);
  collar.position.set(0.55, 1.28, 0);
  collar.rotation.y = Math.PI / 2;
  collar.rotation.x = 0.36;
  g.add(collar);

  const chestPearl = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), pal.moonPearl);
  chestPearl.position.set(0.8, 1.24, 0);
  g.add(chestPearl);

  // Slender Swan-Like Enchanted S-Curved Neck
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.42, 1.32, 0),
    new THREE.Vector3(0.68, 1.72, 0),
    new THREE.Vector3(0.76, 2.08, 0),
    new THREE.Vector3(0.88, 2.28, 0),
  ]);
  const neck = new THREE.Mesh(
    new THREE.TubeGeometry(neckCurve, 16, 0.125, 10, false),
    pal.adarnaOpalescent
  );
  neck.castShadow = true;
  g.add(neck);

  // Delicate Sculpted Songbird Head + Jeweled Pearl-and-Ruby Song Tiara!
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), pal.adarnaOpalescent);
  head.scale.set(1.22, 0.96, 0.86);
  head.position.set(0.92, 2.31, 0);
  g.add(head);

  // Graceful gilded tiara arch with 5 glowing teardrop song-pearls
  const tiara = new THREE.Mesh(
    new THREE.TorusGeometry(0.14, 0.018, 6, 16, Math.PI * 1.15),
    pal.goldLeaf
  );
  tiara.position.set(0.9, 2.38, 0);
  tiara.rotation.y = Math.PI / 2;
  tiara.rotation.z = -0.25;
  g.add(tiara);

  const tiaraSpikes: [number, number, THREE.Material][] = [
    [0.98, 2.54, pal.jewelRuby],
    [0.88, 2.6, pal.moonPearl],
    [0.77, 2.55, pal.jewelSapphire],
    [0.66, 2.47, pal.jewelEmerald],
  ];
  for (const [tx, ty, gemMat] of tiaraSpikes) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.16, 6), pal.goldLeaf);
    stem.position.set(tx, ty - 0.07, 0);
    stem.rotation.z = (0.92 - tx) * 1.3;
    g.add(stem);

    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), gemMat);
    bead.position.set(tx, ty + 0.02, 0);
    g.add(bead);
  }

  // Expressive Sapphire-Violet Songbird Eyes with Crisp White Catchlights + Graceful Beak
  for (const s of [-1, 1] as const) {
    addCarouselEye(g, 0.98, 2.34, s * 0.125, s, 0.92, pal.eyeSapphire, pal);
  }

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.28, 8), pal.goldLeaf);
  beak.rotation.z = -Math.PI * 0.52;
  beak.position.set(1.18, 2.29, 0);
  g.add(beak);

  addBridleReins(g, 0.96, 2.2, 0.13, 0.24, 1.6, 0.18, pal);

  // Sweeping Multi-Layered Iridescent Wings (Opalescent Rose, Amethyst, Turquoise & Gold)
  const wingPlumeGeo = createPlumeGeometry(0.76, 0.24, 0.06, 0.02);
  const wingLayers = [
    pal.adarnaOpalescent,
    pal.lacquerCoralRose,
    pal.lacquerAmethyst,
    pal.lacquerTurquoise,
  ];
  for (const s of [-1, 1] as const) {
    const wGrp = new THREE.Group();
    wGrp.position.set(0.06, 1.18, s * 0.34);
    wGrp.rotation.y = s * -0.18;
    for (let k = 0; k < 4; k++) {
      const f = new THREE.Mesh(wingPlumeGeo, wingLayers[k]);
      f.scale.setScalar(1.06 - k * 0.07);
      f.position.set(0.06 - k * 0.09, 0.11 - k * 0.075, s * (0.045 - k * 0.012));
      f.rotation.z = 0.18 - k * 0.1;
      wGrp.add(f);
    }
    g.add(wGrp);
  }

  // ICONIC 7 UNDULATING RIBBON TAIL PLUMES — Representing the Ibong Adarna's 7 Magical Songs!
  const sevenSongs: { mat: THREE.Material; gem: THREE.Material }[] = [
    { mat: pal.lacquerAmberGold, gem: pal.jewelRuby },
    { mat: pal.lacquerCoralRose, gem: pal.moonPearl },
    { mat: pal.lacquerAmethyst, gem: pal.jewelSapphire },
    { mat: pal.adarnaOpalescent, gem: pal.moonPearl },
    { mat: pal.lacquerSapphire, gem: pal.jewelEmerald },
    { mat: pal.lacquerTurquoise, gem: pal.moonPearl },
    { mat: pal.lacquerEmerald, gem: pal.jewelRuby },
  ];
  for (let i = 0; i < 7; i++) {
    const spread = (i - 3) * 0.17;
    const wave = (i % 2 === 0 ? 1 : -1) * 0.12;
    const rCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.54, 1.24, spread * 0.35),
      new THREE.Vector3(-0.98, 1.62 + wave, spread * 1.15),
      new THREE.Vector3(-1.44, 1.46 - wave * 0.8, spread * 1.75),
      new THREE.Vector3(-1.76, 1.82 + wave * 0.6, spread * 2.15),
    ]);
    const ribbon = new THREE.Mesh(
      new THREE.TubeGeometry(rCurve, 22, 0.04, 7, false),
      sevenSongs[i].mat
    );
    ribbon.scale.set(1.0, 1.25, 0.42);
    ribbon.castShadow = true;
    g.add(ribbon);

    // Glowing musical-star song-gem & gilded halo at each ribbon tip
    const tip = rCurve.getPoint(1);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.014, 6, 12), pal.goldLeaf);
    halo.position.copy(tip);
    halo.rotation.y = Math.PI / 2 + spread * 0.4;
    g.add(halo);

    const songGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.046, 0), sevenSongs[i].gem);
    songGem.position.copy(tip);
    g.add(songGem);
  }

  // Graceful Tucked Flight Legs with Gilded Talons
  for (const [s, dx, dy] of [
    [-1, 0.08, 0.08],
    [1, -0.06, 0.0],
  ] as [1 | -1, number, number][]) {
    const legCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dx, 0.84 + dy * 0.4, s * 0.22),
      new THREE.Vector3(dx - 0.06, 0.56 + dy, s * 0.22),
      new THREE.Vector3(dx + 0.04, 0.38 + dy, s * 0.22),
    ]);
    const leg = new THREE.Mesh(new THREE.TubeGeometry(legCurve, 10, 0.036, 7, false), pal.goldLeaf);
    g.add(leg);

    for (const tz of [-0.055, 0, 0.055]) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.12, 5), pal.goldAntique);
      claw.rotation.z = -Math.PI * 0.45;
      claw.position.set(dx + 0.11, 0.35 + dy, s * 0.22 + tz);
      g.add(claw);
    }
  }

  // Royal Maroon Velvet & 24K Gold Okir carousel saddle (y = 1.52)
  addRoyalCarouselSaddle(g, -0.08, 1.52, 0.35, pal);
  return g;
}

/* ---------------------------------------------------------------------------
 * 6. ROYAL KALESA CARRIAGE — Handcrafted Filipino Coach (Slots 2 & 6)
 * --------------------------------------------------------------------------- */
export function buildCarouselRoyalKalesa(): THREE.Group {
  const pal = getPalette();
  const g = new THREE.Group();

  // --- A. CARRIAGE CHASSIS, LEAF SPRINGS & 4 REAL 10-SPOKED BRASS-RIMMED WHEELS ---
  // Undercarriage chassis frame (local +Z is carriage FRONT, local -Z is BACK)
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.08, 1.38), pal.narraCoach);
  chassis.position.set(0, 0.32, 0.04);
  g.add(chassis);

  // Sculpted C-scroll steel/gold leaf-spring brackets & front/rear axles
  for (const [az, wheelR, axleY] of [
    [0.52, 0.36, 0.34],
    [-0.48, 0.44, 0.42],
  ] as [number, number, number][]) {
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 1.62, 8), pal.goldAntique);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, axleY, az);
    g.add(axle);

    for (const s of [-1, 1] as const) {
      // Curved C-scroll suspension leaf spring
      const spring = new THREE.Mesh(
        new THREE.TorusGeometry(0.14, 0.022, 6, 12, Math.PI),
        pal.goldAntique
      );
      spring.rotation.y = Math.PI / 2;
      spring.rotation.x = Math.PI;
      spring.position.set(s * 0.56, axleY + 0.1, az);
      g.add(spring);

      // Real 10-Spoked Heritage Kalesa Wheel (wheel bottom sits cleanly at y = -0.02!)
      const wheelGrp = new THREE.Group();
      wheelGrp.position.set(s * 0.78, axleY, az);

      // Outer gilded iron tire & carved narra felloe rim
      const outerTire = new THREE.Mesh(
        new THREE.TorusGeometry(wheelR, 0.034, 8, 24),
        pal.goldLeaf
      );
      outerTire.rotation.y = Math.PI / 2;
      wheelGrp.add(outerTire);

      const innerRim = new THREE.Mesh(
        new THREE.TorusGeometry(wheelR - 0.036, 0.024, 6, 20),
        pal.narraCoach
      );
      innerRim.rotation.y = Math.PI / 2;
      wheelGrp.add(innerRim);

      // Turned brass central hub & hubcap
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.078, 0.13, 10), pal.goldLeaf);
      hub.rotation.z = Math.PI / 2;
      wheelGrp.add(hub);

      const hubCap = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 6), pal.goldAntique);
      hubCap.position.x = s * 0.068;
      wheelGrp.add(hubCap);

      // 10 radial spokes
      const spokeLen = wheelR - 0.04;
      for (let sp = 0; sp < 10; sp++) {
        const ang = (sp / 10) * Math.PI * 2;
        const spoke = new THREE.Mesh(
          new THREE.CylinderGeometry(0.013, 0.017, spokeLen, 5),
          pal.goldAntique
        );
        spoke.position.set(0, Math.cos(ang) * (spokeLen * 0.5), Math.sin(ang) * (spokeLen * 0.5));
        spoke.rotation.x = ang;
        wheelGrp.add(spoke);
      }
      g.add(wheelGrp);
    }
  }

  // --- B. CURVED C-SCROLL FILIPINO KALESA COACH BODY (MAROON OKIR & PEARL-CREAM) ---
  // Carpeted interior footwell floor (y = 0.38)
  const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.06, 1.32), pal.velvetMaroon);
  floorDeck.position.set(0, 0.38, 0.04);
  g.add(floorDeck);

  // Sculpted curved C-scroll beveled coach side-walls (ExtrudeGeometry — zero boxy slabs!)
  const sideProfile = new THREE.Shape();
  // Shape coordinates: X = carriage local Z (back -0.62 to front +0.72), Y = height from floor (0..0.95)
  sideProfile.moveTo(-0.62, 0.0);
  sideProfile.lineTo(0.68, 0.0);
  sideProfile.quadraticCurveTo(0.76, 0.24, 0.64, 0.54); // Curved front dashboard prow
  sideProfile.quadraticCurveTo(0.46, 0.42, 0.26, 0.36); // Low graceful boarding step cutout!
  sideProfile.quadraticCurveTo(0.04, 0.42, -0.06, 0.66); // Rising scalloped armrest scroll
  sideProfile.quadraticCurveTo(-0.32, 0.94, -0.62, 0.88); // High royal curved backrest side-cheek
  sideProfile.closePath();

  const sideGeo = new THREE.ExtrudeGeometry(sideProfile, {
    depth: 0.07,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.018,
    bevelSegments: 2,
    curveSegments: 12,
  });

  for (const s of [-1, 1] as const) {
    const sideWall = new THREE.Mesh(sideGeo, pal.okirPanel);
    sideWall.rotation.y = -Math.PI / 2; // Maps shape +X to local +Z!
    sideWall.position.set(s * 0.62 + (s > 0 ? 0.035 : -0.035), 0.36, 0);
    sideWall.castShadow = true;
    g.add(sideWall);

    // Pearl-cream & gold decorative inset panel on outer flank
    const trimBand = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.12, 1.04), pal.pearlCoach);
    trimBand.position.set(s * 0.67, 0.56, -0.04);
    g.add(trimBand);

    const goldMolding = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.036, 1.12), pal.goldLeaf);
    goldMolding.position.set(s * 0.675, 0.46, -0.02);
    g.add(goldMolding);

    // Rolled gilded brass armrest rail
    const armrest = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.56, 8), pal.goldLeaf);
    armrest.rotation.x = Math.PI / 2;
    armrest.position.set(s * 0.58, 1.06, -0.28);
    g.add(armrest);

    // Low gilded boarding step plate outside doorway
    const stepPlate = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.34), pal.goldAntique);
    stepPlate.position.set(s * 0.72, 0.24, 0.24);
    g.add(stepPlate);
  }

  // Curved Front Dashboard Apron (z = +0.68) with Gold Scroll Crest
  const frontDash = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.54, 0.08), pal.okirPanel);
  frontDash.position.set(0, 0.64, 0.68);
  frontDash.rotation.x = 0.16;
  g.add(frontDash);

  const dashCap = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 1.28, 8), pal.goldLeaf);
  dashCap.rotation.z = Math.PI / 2;
  dashCap.position.set(0, 0.91, 0.72);
  g.add(dashCap);

  // Scalloped Rear Coach Back Wall (z = -0.60) with Pearl Medallion & Gilded Sunburst Crest
  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.96, 0.09), pal.okirPanel);
  rearWall.position.set(0, 0.86, -0.6);
  rearWall.castShadow = true;
  g.add(rearWall);

  const rearMedallion = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 16), pal.pearlCoach);
  rearMedallion.rotation.x = Math.PI / 2;
  rearMedallion.position.set(0, 0.92, -0.66);
  g.add(rearMedallion);

  const rearRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.028, 6, 18), pal.goldLeaf);
  rearRing.position.set(0, 0.92, -0.67);
  g.add(rearRing);

  const rearGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), pal.jewelRuby);
  rearGem.position.set(0, 0.92, -0.69);
  g.add(rearGem);

  // --- C. PLUSH TUFTED ROYAL MAROON VELVET BENCH (Exact fit for 2 bench riders at y = 0.78, z = -0.14!) ---
  // Carved bench base pedestal
  const benchBase = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.34, 0.56), pal.narraCoach);
  benchBase.position.set(0, 0.54, -0.24);
  g.add(benchBase);

  // Tufted maroon velvet seat cushion (top at y = 0.77, perfectly supporting riders at y = 0.78)
  const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.14, 0.56), pal.velvetMaroon);
  seatCushion.position.set(0, 0.71, -0.2);
  g.add(seatCushion);

  // Rolled front knee bolster along the bench edge
  const kneeRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 1.14, 10), pal.velvetMaroon);
  kneeRoll.rotation.z = Math.PI / 2;
  kneeRoll.position.set(0, 0.71, 0.08);
  g.add(kneeRoll);

  // High plush quilted backrest pad (z = -0.49, comfortably behind riders at z = -0.14)
  const backPad = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.58, 0.14), pal.velvetMaroon);
  backPad.position.set(0, 1.06, -0.49);
  backPad.rotation.x = -0.1;
  g.add(backPad);

  const backCrown = new THREE.Mesh(
    new THREE.TorusGeometry(0.56, 0.044, 8, 18, Math.PI),
    pal.goldLeaf
  );
  backCrown.scale.set(1.0, 0.38, 1.0);
  backCrown.position.set(0, 1.32, -0.54);
  g.add(backCrown);

  // --- D. 4 FLUTED BRASS CANOPY POSTS, GLOWING CAPIZ COACH LAMPS & SCALLOPED BAHAY-NA-BATO ROOF ---
  const postCoords: [number, number][] = [
    [-0.58, 0.64],
    [0.58, 0.64],
    [-0.58, -0.56],
    [0.58, -0.56],
  ];
  for (const [px, pz] of postCoords) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 1.56, 8), pal.goldLeaf);
    post.position.set(px, 1.62, pz);
    g.add(post);

    // Decorative turned brass collars at base & capital
    for (const cy of [0.92, 2.34]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.018, 6, 10), pal.goldAntique);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(px, cy, pz);
      g.add(ring);
    }
  }

  // Twin Glowing Capiz-Shell Heritage Coach Headlamps flanking the front posts!
  for (const s of [-1, 1] as const) {
    const lampGrp = new THREE.Group();
    lampGrp.position.set(s * 0.68, 1.54, 0.68);

    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.028, 0.028), pal.goldAntique);
    bracket.position.x = -s * 0.06;
    lampGrp.add(bracket);

    const lampBody = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.058, 0.16, 6), pal.capizLampGlow);
    lampGrp.add(lampBody);

    const lampCap = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.09, 6), pal.goldLeaf);
    lampCap.position.y = 0.12;
    lampGrp.add(lampCap);

    const lampBase = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.07, 6), pal.goldAntique);
    lampBase.rotation.z = Math.PI;
    lampBase.position.y = -0.11;
    lampGrp.add(lampBase);

    g.add(lampGrp);
  }

  // Scalloped Vaulted Bahay-na-Bato Canopy Roof (LatheGeometry pagoda cupola scaled to oval coach plan)
  const roofPts = [
    new THREE.Vector2(0.86, 0.0),
    new THREE.Vector2(0.74, 0.12),
    new THREE.Vector2(0.52, 0.34),
    new THREE.Vector2(0.24, 0.48),
    new THREE.Vector2(0.0, 0.54),
  ];
  const roofGeo = new THREE.LatheGeometry(roofPts, 16);
  const canopyRoof = new THREE.Mesh(roofGeo, pal.okirPanel);
  canopyRoof.scale.set(0.95, 1.0, 1.06);
  canopyRoof.position.set(0, 2.38, 0.04);
  canopyRoof.castShadow = true;
  g.add(canopyRoof);

  // Pearl-cream inner canopy ceiling soffit (beautiful when passengers look up!)
  const innerSoffit = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 1.28), pal.pearlCoach);
  innerSoffit.rotation.x = Math.PI / 2;
  innerSoffit.position.set(0, 2.37, 0.04);
  g.add(innerSoffit);

  // Scalloped gilded valance border & corner tassels framing the canopy eave
  const eaveTrim = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.04, 8, 24), pal.goldLeaf);
  eaveTrim.rotation.x = Math.PI / 2;
  eaveTrim.scale.set(0.95, 1.06, 1.0);
  eaveTrim.position.set(0, 2.38, 0.04);
  g.add(eaveTrim);

  // Golden Sampaguita Roof Finial crowning the Royal Kalesa
  const finialBase = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.12, 8), pal.goldLeaf);
  finialBase.position.set(0, 2.94, 0.04);
  g.add(finialBase);
  const finialOrb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), pal.goldLeaf);
  finialOrb.position.set(0, 3.06, 0.04);
  g.add(finialOrb);
  const finialSpire = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.16, 6), pal.goldLeaf);
  finialSpire.position.set(0, 3.19, 0.04);
  g.add(finialSpire);

  return g;
}
