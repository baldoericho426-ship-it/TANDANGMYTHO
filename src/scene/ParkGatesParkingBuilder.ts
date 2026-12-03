import * as THREE from 'three';
import {
  StaticVehiclePlacement,
  VEHICLE_DIMENSIONS,
  VehicleDesignKind,
  buildBakedStaticVehicleGroup,
} from './RealisticVehicleBuilder';
import { markDynamicSubtree } from './SceneOptimizer';
import { ParkCollisionWorld } from './CollisionSystem';
import { applyTreeWindShader, WindUniforms } from './WindWeatherSystem';
import {
  createAcaciaTreeGeometries,
  getTreeBarkTextures,
  getTreeFoliageTextures,
} from './RealisticTreeBuilder';
import { getRealisticMaterialLibrary } from './RealisticMaterials';
import { getDetailedHumanGeometries, getHumanContactShadowMaterial } from './RealisticHumanBuilder';
import { dampValue, evaluateStaffDutyPulse } from './HumanAnimationKinematics';

/* ============================================================================
 *  THEME PARK PATHWAY ENHANCEMENTS, OFFICIAL SECURITY GATES & PARKING LOTS
 * ============================================================================
 *  1. Upgraded Pathways:
 *     - Central Plaza Sunburst Compass Mosaic Medallion & radial brass inlays
 *     - Inlaid antique-gold & maroon walkway runner accents + 180+ warm solar
 *       LED pathway edge marker studs along every thoroughfare & loop
 *     - Illuminated Bahay-na-Bato directional wayfinding signpost totems
 *  2. Official Security Gates & 8 Uniformed Animated Security Guards:
 *     - Main Pedestrian Security & Bag-Check Checkpoint (z = 65.2) with 4
 *       walk-through metal detectors, bag inspection tables, guardhouse, and
 *       ornamental wrought-iron spear-tip perimeter security fence
 *     - Parkway Vehicle Entry Security Toll & Boom-Barrier Gate (z = 82.8)
 *     - South Exit Gate Security Sentry Booth & one-way exit barrier (x=-22, z=42)
 *  3. Dual Theme Park Parking Lots (Lot A West + Lot B East):
 *     - Lot A (Cars, SUVs, Vans, Pickups, PWD Priority Bays & Security Patrol SUV)
 *     - Lot B (Cars, Covered Motorcycle Bay w/ 10 Bikes, 5 Jeepneys, 4 Tour Buses,
 *       Shuttle Vans & Shaded Bus Drop-Off Shelter)
 *     - Landscaped shade-tree parking islands & warm twin-head lot floodlights
 * ========================================================================== */

export interface ParkGatesParkingOptions {
  scene: THREE.Scene;
  spokes: [number, number, number, number, number][];
  collisionWorld: ParkCollisionWorld;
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
  gEmer: THREE.SpriteMaterial;
  gCyan: THREE.SpriteMaterial;
  gFire: THREE.SpriteMaterial;
  gWht: THREE.SpriteMaterial;
  windUniforms: WindUniforms;
  maxAniso: number;
}

export interface ParkGatesParkingRuntime {
  update: (t: number, dt: number, eco: boolean) => void;
  markDynamic: () => void;
}

type GuardDuty = 'wand' | 'wave' | 'traffic' | 'exit';

interface GuardAnimState {
  group: THREE.Group;
  upperBody: THREE.Group;
  head: THREE.Object3D;
  rightArm: THREE.Object3D;
  rightElbow: THREE.Object3D;
  leftArm: THREE.Object3D;
  leftElbow: THREE.Object3D;
  duty: GuardDuty;
  baseYaw: number;
  phase: number;
}

/* ----------------------------------------------------------------------------
 *  PROCEDURAL CANVAS TEXTURES
 * -------------------------------------------------------------------------- */

function makeCanvasTex(
  w: number,
  h: number,
  maxAniso: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

/** Intricate Sunburst Compass Mosaic Medallion inlaid on Central Sunrise Plaza. */
function makePlazaMedallionTexture(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTex(512, 512, maxAniso, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.clearRect(0, 0, w, h);

    // Outer warm terracotta-sandstone decorative ring
    const grad = ctx.createRadialGradient(cx, cy, 24, cx, cy, 250);
    grad.addColorStop(0, 'rgba(218, 174, 82, 0.42)');
    grad.addColorStop(0.28, 'rgba(130, 32, 46, 0.34)');
    grad.addColorStop(0.55, 'rgba(232, 206, 152, 0.18)');
    grad.addColorStop(0.86, 'rgba(124, 30, 44, 0.28)');
    grad.addColorStop(1, 'rgba(212, 175, 55, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 250, 0, Math.PI * 2);
    ctx.fill();

    // Concentric antique-gold inlaid brass rings
    const rings = [64, 128, 198, 236, 244];
    rings.forEach((r, idx) => {
      ctx.strokeStyle = idx % 2 === 0 ? 'rgba(232, 194, 96, 0.72)' : 'rgba(148, 36, 52, 0.55)';
      ctx.lineWidth = idx === 3 ? 6 : 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    // 16-ray Philippine sunburst compass inlay pointing along park spokes
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const major = i % 2 === 0;
      const rIn = 58;
      const rOut = major ? 234 : 186;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.fillStyle = major ? 'rgba(235, 196, 98, 0.52)' : 'rgba(156, 44, 58, 0.38)';
      ctx.beginPath();
      ctx.moveTo(rIn, -5);
      ctx.lineTo(rOut, 0);
      ctx.lineTo(rIn, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Alternating scalloped border tiles around outer ring
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(244, 212, 126, 0.65)' : 'rgba(104, 24, 38, 0.55)';
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 218, cy + Math.sin(a) * 218, 5.2, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function makeOfficialSignTexture(
  title: string,
  subtitle: string,
  bgTop: string,
  bgBot: string,
  accent: string,
  maxAniso: number
): THREE.CanvasTexture {
  return makeCanvasTex(768, 160, maxAniso, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, bgTop);
    g.addColorStop(1, bgBot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = '#fff6de';
    ctx.font = 'bold 48px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, w * 0.5, 58, w - 64);

    ctx.fillStyle = accent;
    ctx.font = '600 26px sans-serif';
    ctx.fillText(subtitle, w * 0.5, 116, w - 64);
  });
}

function makeWayfindingBoardTexture(lines: string[], maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTex(256, 256, maxAniso, (ctx, w, h) => {
    ctx.fillStyle = '#2a0b14';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d8b454';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    ctx.fillStyle = '#f5d47a';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PARK DIRECTORY', w * 0.5, 36);
    ctx.fillRect(28, 48, w - 56, 2);

    ctx.textAlign = 'left';
    ctx.font = '600 17px sans-serif';
    lines.forEach((ln, idx) => {
      const y = 78 + idx * 34;
      ctx.fillStyle = idx % 2 === 0 ? '#fff5dd' : '#ffd784';
      ctx.fillText(ln, 24, y);
    });
  });
}

function makeParkingAsphaltTexture(
  rows: number,
  stallsPerRow: number,
  hasPwdCol: boolean,
  isBusLot: boolean,
  maxAniso: number
): THREE.CanvasTexture {
  return makeCanvasTex(512, 512, maxAniso, (ctx, w, h) => {
    // Deep crisp parking lot asphalt
    ctx.fillStyle = '#232832';
    ctx.fillRect(0, 0, w, h);

    // Subtle aggregate grain
    for (let i = 0; i < 2800; i++) {
      const x = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
      const y = Math.abs(Math.sin(i * 78.233) * 23421.631) % 1;
      const v = 30 + ((i * 17) % 22);
      ctx.fillStyle = `rgba(${v},${v + 4},${v + 9},0.42)`;
      ctx.fillRect(x * w, y * h, 2, 2);
    }

    // Perimeter safety stripe
    ctx.strokeStyle = '#e2b846';
    ctx.lineWidth = 5;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    // Painted driving aisle directional arrows & stall stripes
    const bandH = (h - 32) / rows;
    for (let r = 0; r < rows; r++) {
      const y0 = 16 + r * bandH;
      const stallH = bandH * 0.48;
      // Top bank of stalls along this band
      ctx.strokeStyle = '#e5ebf4';
      ctx.lineWidth = 3;
      const padX = 24;
      const usableW = w - padX * 2;
      const sw = usableW / stallsPerRow;

      // Baseline curb line
      ctx.beginPath();
      ctx.moveTo(padX, y0 + 2);
      ctx.lineTo(w - padX, y0 + 2);
      ctx.stroke();

      for (let s = 0; s <= stallsPerRow; s++) {
        const sx = padX + s * sw;
        ctx.beginPath();
        ctx.moveTo(sx, y0 + 2);
        ctx.lineTo(sx, y0 + stallH);
        ctx.stroke();

        // Blue PWD Priority bay highlight on right-most bays nearest the entrance crosswalk
        if (hasPwdCol && r === 0 && s >= stallsPerRow - 2 && s < stallsPerRow) {
          ctx.fillStyle = 'rgba(28, 104, 212, 0.45)';
          ctx.fillRect(sx + 3, y0 + 5, sw - 6, stallH - 8);
          ctx.fillStyle = '#e8f4ff';
          ctx.font = 'bold 16px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('PWD', sx + sw * 0.5, y0 + stallH * 0.55);
        }
      }

      // Driving aisle subtle dashed centerline
      const aisleY = y0 + stallH + (bandH - stallH) * 0.52;
      ctx.fillStyle = isBusLot ? 'rgba(242, 184, 48, 0.52)' : 'rgba(230, 238, 248, 0.34)';
      for (let ax = 36; ax < w - 44; ax += 48) {
        ctx.fillRect(ax, aisleY - 2, 24, 4);
      }
    }
  });
}

function makeLightPoolTex(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTex(128, 128, maxAniso, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 2, w * 0.5, h * 0.5, w * 0.5);
    g.addColorStop(0, 'rgba(255, 224, 152, 0.65)');
    g.addColorStop(0.45, 'rgba(255, 184, 84, 0.25)');
    g.addColorStop(1, 'rgba(255, 150, 48, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function makeCrosswalkTexturePair(
  style: 'municipal' | 'park-heritage',
  maxAniso: number
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const draw = (isEmissive: boolean) =>
    makeCanvasTex(512, 256, maxAniso, (ctx, w, h) => {
      if (style === 'municipal') {
        // High-contrast anti-skid charcoal asphalt base
        ctx.fillStyle = isEmissive ? '#000000' : '#1b2029';
        ctx.fillRect(0, 0, w, h);

        if (!isEmissive) {
          for (let i = 0; i < 1800; i++) {
            const rx = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
            const ry = Math.abs(Math.sin(i * 78.233) * 23421.631) % 1;
            const v = 24 + ((i * 13) % 18);
            ctx.fillStyle = `rgba(${v},${v + 4},${v + 9},0.45)`;
            ctx.fillRect(rx * w, ry * h, 2, 2);
          }
        }

        // Bold top & bottom horizontal thermoplastic stop/ladder border rails
        ctx.fillStyle = isEmissive ? '#8894a8' : '#f1f5f9';
        ctx.fillRect(30, 8, w - 60, 12);
        ctx.fillRect(30, h - 20, w - 60, 12);

        // High-visibility continental zebra bars spanning across roadway width
        const bars = 9;
        const innerL = 42;
        const innerW = w - innerL * 2;
        const pitch = innerW / bars;
        const barW = pitch * 0.56;
        for (let b = 0; b < bars; b++) {
          const bx = innerL + b * pitch + (pitch - barW) * 0.5;
          ctx.fillStyle = isEmissive ? '#d8e2f0' : '#f8fafc';
          ctx.fillRect(bx, 28, barW, h - 56);
          if (!isEmissive) {
            // Subtle realistic rubber tire wear tracks across white paint
            ctx.fillStyle = 'rgba(30, 36, 46, 0.14)';
            ctx.fillRect(bx, h * 0.36, barW, 18);
            ctx.fillRect(bx, h * 0.62, barW, 16);
          }
        }

        // High-visibility ADA yellow tactile blister mats along left & right curb ramps
        for (const tx of [4, w - 28]) {
          ctx.fillStyle = isEmissive ? '#c2921e' : '#f5c22c';
          ctx.fillRect(tx, 10, 24, h - 20);
          if (!isEmissive) {
            ctx.fillStyle = 'rgba(130, 82, 8, 0.52)';
            for (let dy = 18; dy < h - 16; dy += 14) {
              for (let dx = tx + 5; dx < tx + 21; dx += 8) {
                ctx.beginPath();
                ctx.arc(dx, dy, 2.2, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        }
      } else {
        // Tandang Mythos Heritage Theme Park Crosswalk:
        // Deep slate-basalt stone pad + antique-gold inlay frame + crisp warm-ivory stone zebra bars
        ctx.fillStyle = isEmissive ? '#000000' : '#252a35';
        ctx.fillRect(0, 0, w, h);

        if (!isEmissive) {
          // Subtle cut basalt stone paver texture
          ctx.strokeStyle = 'rgba(12, 15, 22, 0.42)';
          ctx.lineWidth = 2;
          for (let y = 32; y < h; y += 32) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
          }
        }

        // Inlaid antique-gold outer frame rails guiding pedestrians cleanly
        ctx.fillStyle = isEmissive ? '#c29434' : '#e6be56';
        ctx.fillRect(0, 6, w, 12);
        ctx.fillRect(0, h - 18, w, 12);

        // Crisp high-visibility warm-ivory heritage crosswalk bars
        const bars = 7;
        const innerL = 32;
        const innerW = w - innerL * 2;
        const pitch = innerW / bars;
        const barW = pitch * 0.54;
        for (let b = 0; b < bars; b++) {
          const bx = innerL + b * pitch + (pitch - barW) * 0.5;
          ctx.fillStyle = isEmissive ? '#d8ceb8' : '#fbf6ea';
          ctx.fillRect(bx, 28, barW, h - 56);
          if (!isEmissive) {
            // Stone masonry seam lines inside each ivory bar
            ctx.strokeStyle = 'rgba(148, 132, 108, 0.34)';
            ctx.lineWidth = 2;
            ctx.strokeRect(bx + 1, 29, barW - 2, h - 58);
            ctx.beginPath();
            ctx.moveTo(bx, h * 0.5);
            ctx.lineTo(bx + barW, h * 0.5);
            ctx.stroke();
          }
        }

        // Tactile amber-gold safety blister strips flanking left & right curb thresholds
        for (const tx of [4, w - 22]) {
          ctx.fillStyle = isEmissive ? '#cc9424' : '#f2bd38';
          ctx.fillRect(tx, 20, 18, h - 40);
          if (!isEmissive) {
            ctx.fillStyle = 'rgba(110, 64, 8, 0.55)';
            for (let dy = 28; dy < h - 24; dy += 15) {
              ctx.beginPath();
              ctx.arc(tx + 9, dy, 2.4, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }
    });

  return { map: draw(false), emissiveMap: draw(true) };
}

function makePedXingSignTexture(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTex(192, 192, maxAniso, (ctx, w, h) => {
    // High-visibility fluorescent safety yellow diamond sign face
    ctx.fillStyle = '#f6cc24';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#181a1f';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    // Classic stylized walking pedestrian pictogram centered on diamond
    ctx.fillStyle = '#14171c';
    ctx.strokeStyle = '#14171c';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Head
    ctx.beginPath();
    ctx.arc(98, 46, 13, 0, Math.PI * 2);
    ctx.fill();

    // Torso
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(95, 65);
    ctx.lineTo(88, 108);
    ctx.stroke();

    // Striding legs
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(88, 106);
    ctx.lineTo(116, 148);
    ctx.moveTo(88, 106);
    ctx.lineTo(66, 148);
    ctx.stroke();

    // Swinging arms
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(94, 74);
    ctx.lineTo(122, 98);
    ctx.moveTo(94, 74);
    ctx.lineTo(64, 96);
    ctx.stroke();

    // Crosswalk dashed lines beneath feet
    ctx.fillRect(42, 158, 22, 9);
    ctx.fillRect(74, 158, 22, 9);
    ctx.fillRect(106, 158, 22, 9);
    ctx.fillRect(138, 158, 14, 9);
  });
}

/* ----------------------------------------------------------------------------
 *  ARTICULATED UNIFORMED SECURITY GUARD BUILDER
 * -------------------------------------------------------------------------- */

function buildSecurityGuard(
  mats: {
    shirt: THREE.MeshStandardMaterial;
    navy: THREE.MeshStandardMaterial;
    skin: THREE.MeshStandardMaterial;
    dark: THREE.MeshStandardMaterial;
    gold: THREE.MeshStandardMaterial;
    wandGlow: THREE.MeshBasicMaterial;
    batonGlow: THREE.MeshBasicMaterial;
  },
  duty: GuardDuty,
  x: number,
  z: number,
  yaw: number,
  phase: number
): GuardAnimState {
  const geo = getDetailedHumanGeometries();
  const g = new THREE.Group();
  g.position.set(x, 0.12, z);
  g.rotation.y = yaw;

  // Grounded soft contact shadow under boots
  const shadow = new THREE.Mesh(geo.shadowDisc, getHumanContactShadowMaterial());
  shadow.scale.set(1.12, 1, 1.12);
  g.add(shadow);

  // Sculpted Anatomical Legs (Thigh + Calf + Contoured Tactical Leather Boots)
  for (const sx of [-0.105, 0.105]) {
    const hip = new THREE.Group();
    hip.position.set(sx, 0.805, 0);
    const thigh = new THREE.Mesh(geo.thigh, mats.navy);
    thigh.castShadow = true;
    hip.add(thigh);
    const calf = new THREE.Mesh(geo.calf, mats.navy);
    calf.position.y = -0.405;
    calf.castShadow = true;
    hip.add(calf);
    const boot = new THREE.Mesh(geo.shoe, mats.dark);
    boot.position.set(0, -0.77, 0.032);
    hip.add(boot);
    g.add(hip);
  }

  // Sculpted Pelvis & Contoured Tactical Utility Belt + Gold Buckle + Radio
  const pelvis = new THREE.Mesh(geo.pelvis, mats.navy);
  pelvis.position.set(0, 0.82, 0);
  g.add(pelvis);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.03, 6, 14), mats.dark);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.0, 0.68, 1.0);
  belt.position.set(0, 0.9, 0.005);
  g.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.048, 0.028), mats.gold);
  buckle.position.set(0, 0.9, 0.128);
  g.add(buckle);

  const radio = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.055), mats.dark);
  radio.position.set(-0.185, 0.93, 0.015);
  g.add(radio);

  // Articulated Upper-Body Spine Pivot (y = 0.82) for breathing, weight shift & torso follow-through
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.82, 0);
  g.add(upperBody);

  // Tailored Sculpted White Security Uniform Shirt Torso + Collar + Navy Tie + Badge + Epaulets
  const torso = new THREE.Mesh(geo.torso, mats.shirt);
  torso.position.set(0, 0, 0);
  torso.castShadow = true;
  upperBody.add(torso);

  const collar = new THREE.Mesh(geo.collar, mats.shirt);
  collar.position.set(0, 0.535, 0.002);
  upperBody.add(collar);

  const tie = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.34, 4), mats.navy);
  tie.rotation.z = Math.PI;
  tie.scale.set(1.0, 1.0, 0.35);
  tie.position.set(0, 0.36, 0.125);
  upperBody.add(tie);

  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.014, 6), mats.gold);
  badge.rotation.x = Math.PI / 2;
  badge.position.set(0.095, 0.42, 0.125);
  upperBody.add(badge);

  for (const sx of [-0.155, 0.155]) {
    const ep = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.022, 0.085), mats.navy);
    ep.position.set(sx, 0.505, -0.004);
    ep.rotation.z = -Math.sign(sx) * 0.24;
    upperBody.add(ep);
  }

  // Articulated Sculpted Head + Eyes + Hair + Peaked Navy Security Cap with Gold Emblem
  const head = new THREE.Group();
  head.position.set(0, 0.715, 0.006);

  const skull = new THREE.Mesh(geo.head, mats.skin);
  skull.castShadow = true;
  head.add(skull);

  const hair = new THREE.Mesh(geo.hairShort, mats.dark);
  head.add(hair);

  const eyeGeo = new THREE.SphereGeometry(0.013, 6, 5);
  for (const sx of [-0.036, 0.036]) {
    const eye = new THREE.Mesh(eyeGeo, mats.dark);
    eye.position.set(sx, 0.014, 0.098);
    head.add(eye);
  }

  const capCrown = new THREE.Mesh(geo.capCrown, mats.navy);
  capCrown.position.set(0, 0.018, -0.004);
  capCrown.scale.set(1.02, 1.04, 1.02);
  head.add(capCrown);

  const capBand = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.013, 5, 14), mats.gold);
  capBand.rotation.x = Math.PI / 2;
  capBand.scale.set(0.92, 1.04, 1.0);
  capBand.position.set(0, 0.032, -0.004);
  head.add(capBand);

  const capBrim = new THREE.Mesh(geo.capVisor, mats.dark);
  capBrim.position.set(0, 0.022, 0.066);
  head.add(capBrim);

  const capCrest = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.013, 6), mats.gold);
  capCrest.rotation.x = Math.PI / 2;
  capCrest.position.set(0, 0.076, 0.112);
  head.add(capCrest);
  upperBody.add(head);

  // Articulated Sculpted 2-Segment Right & Left Arms (White Short Sleeve + Skin Forearm + Hand)
  const makeArm = (sx: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.196, 0.465, 0);

    const sleeve = new THREE.Mesh(geo.upperArm, mats.shirt);
    sleeve.castShadow = true;
    pivot.add(sleeve);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.268, 0);
    elbow.rotation.x = -0.24;

    const forearm = new THREE.Mesh(geo.forearm, mats.skin);
    elbow.add(forearm);

    const hand = new THREE.Mesh(geo.hand, mats.skin);
    hand.position.set(0, -0.275, 0.008);
    elbow.add(hand);

    pivot.add(elbow);
    upperBody.add(pivot);
    return { pivot, elbow };
  };

  const rightArmRig = makeArm(1);
  const leftArmRig = makeArm(-1);
  const rightArm = rightArmRig.pivot;
  const leftArm = leftArmRig.pivot;

  // Equip Official Duty Gear naturally in the sculpted hand (Wand, Baton, or Clipboard)
  if (duty === 'wand') {
    const wandHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.14, 6), mats.dark);
    wandHandle.rotation.x = Math.PI / 2;
    wandHandle.position.set(0, -0.275, 0.075);
    rightArmRig.elbow.add(wandHandle);

    const wandPaddle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.22), mats.dark);
    wandPaddle.position.set(0, -0.275, 0.23);
    rightArmRig.elbow.add(wandPaddle);

    const wandLed = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.024, 0.038), mats.wandGlow);
    wandLed.position.set(0, -0.27, 0.17);
    rightArmRig.elbow.add(wandLed);
  } else if (duty === 'traffic') {
    const batonGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.021, 0.14, 6), mats.dark);
    batonGrip.rotation.x = Math.PI / 2;
    batonGrip.position.set(0, -0.275, 0.075);
    rightArmRig.elbow.add(batonGrip);

    const batonTube = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.38, 7), mats.batonGlow);
    batonTube.rotation.x = Math.PI / 2;
    batonTube.position.set(0, -0.275, 0.31);
    rightArmRig.elbow.add(batonTube);
  } else {
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.018), mats.dark);
    board.position.set(0, -0.24, 0.11);
    board.rotation.x = -0.62;
    leftArmRig.elbow.add(board);
  }

  return {
    group: g,
    upperBody,
    head,
    rightArm,
    rightElbow: rightArmRig.elbow,
    leftArm,
    leftElbow: leftArmRig.elbow,
    duty,
    baseYaw: yaw,
    phase,
  };
}

/* ----------------------------------------------------------------------------
 *  MAIN BUILDER ENTRYPOINT
 * -------------------------------------------------------------------------- */

export function buildParkGatesAndParking(opts: ParkGatesParkingOptions): ParkGatesParkingRuntime {
  const {
    scene,
    spokes,
    collisionWorld,
    glow,
    gGold,
    gEmer,
    gCyan,
    gFire,
    gWht,
    windUniforms,
    maxAniso,
  } = opts;

  const root = new THREE.Group();
  root.name = 'ParkPathwaysSecurityAndParking';
  scene.add(root);

  // ---- Shared PBR Architectural Materials ----
  const pbrLib = getRealisticMaterialLibrary(maxAniso);

  const stoneMat = new THREE.MeshStandardMaterial({
    map: pbrLib.concrete.map,
    bumpMap: pbrLib.concrete.bumpMap,
    bumpScale: 0.055,
    roughnessMap: pbrLib.concrete.roughnessMap,
    color: 0xe6d6b8,
    roughness: 0.84,
  });
  const brickMat = new THREE.MeshStandardMaterial({
    map: pbrLib.brick.map,
    bumpMap: pbrLib.brick.bumpMap,
    bumpScale: 0.085,
    roughnessMap: pbrLib.brick.roughnessMap,
    color: 0xdfb8a2,
    roughness: 0.88,
  });
  const stoneDarkMat = new THREE.MeshStandardMaterial({
    map: pbrLib.concrete.map,
    bumpMap: pbrLib.concrete.bumpMap,
    bumpScale: 0.065,
    roughnessMap: pbrLib.concrete.roughnessMap,
    color: 0x6f6860,
    roughness: 0.9,
  });
  const maroonMat = new THREE.MeshStandardMaterial({
    map: pbrLib.concrete.map,
    bumpMap: pbrLib.concrete.bumpMap,
    bumpScale: 0.035,
    roughnessMap: pbrLib.concrete.roughnessMap,
    color: 0x6f192c,
    roughness: 0.66,
  });
  const maroonRoofMat = new THREE.MeshStandardMaterial({
    map: pbrLib.roofShingle.map,
    bumpMap: pbrLib.roofShingle.bumpMap,
    bumpScale: 0.085,
    roughnessMap: pbrLib.roofShingle.roughnessMap,
    color: 0x73192c,
    roughness: 0.62,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd9b552,
    emissive: 0x5c4010,
    emissiveIntensity: 0.25,
    roughness: 0.28,
    metalness: 0.78,
    envMapIntensity: 1.45,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x1e222a,
    roughness: 0.38,
    metalness: 0.78,
  });
  const timberMat = new THREE.MeshStandardMaterial({ color: 0x522e1c, roughness: 0.74 });
  const concreteMat = new THREE.MeshStandardMaterial({
    map: pbrLib.concrete.map,
    normalMap: pbrLib.concrete.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: pbrLib.concrete.roughnessMap,
    color: 0x9aa0a8,
    roughness: 0.88,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: pbrLib.concrete.map,
    normalMap: pbrLib.concrete.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: pbrLib.concrete.roughnessMap,
    color: 0xd8cbb4,
    roughness: 0.84,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xb8c2ce,
    roughness: 0.26,
    metalness: 0.84,
    envMapIntensity: 1.45,
  });
  const boothGlassMat = pbrLib.createReflectiveGlass({
    tint: 0x1d354d,
    emissive: 0xffd080,
    emissiveIntensity: 0.44,
  });
  const detectorGreenMat = new THREE.MeshBasicMaterial({ color: 0x3ef59e });
  const safetyRedMat = new THREE.MeshStandardMaterial({ color: 0xcc2428, roughness: 0.45 });
  const safetyWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.5 });
  const yellowStripeMat = new THREE.MeshStandardMaterial({
    color: 0xf2bf30,
    emissive: 0x5c4208,
    emissiveIntensity: 0.2,
    roughness: 0.62,
  });
  const zebraMat = new THREE.MeshStandardMaterial({
    color: 0xf0eadc,
    roughness: 0.7,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  /* ==========================================================================
   *  1. IMPROVED THEME PARK PATHWAYS (MOSAIC MEDALLION, RUNNER INLAYS,
   *     SOLAR LED PATH MARKERS, CROSSWALKS & WAYFINDING TOTEMS)
   * ========================================================================== */

  // 1A. Central Sunrise Plaza Inlaid Sunburst Compass Mosaic Medallion
  const medallionTex = makePlazaMedallionTexture(maxAniso);
  const medallionMesh = new THREE.Mesh(
    new THREE.CircleGeometry(14.1, 48),
    new THREE.MeshBasicMaterial({
      map: medallionTex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  medallionMesh.rotation.x = -Math.PI / 2;
  medallionMesh.position.set(0, 0.148, 0);
  root.add(medallionMesh);

  // 1B. Inlaid Antique-Gold & Maroon Center Runner Strips + Instanced Solar LED Path Studs
  //     Cleanly clipped outside all circular plazas, ticket forecourts, and intersecting roads (zero messy overlaps!)
  const studSpots: { x: number; y: number; z: number; yaw: number }[] = [];
  const runnerMat = new THREE.MeshStandardMaterial({
    color: 0x8f2938,
    roughness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const runnerTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd9b355,
    emissive: 0x4e370c,
    emissiveIntensity: 0.2,
    roughness: 0.46,
    metalness: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  interface CrosswalkSpec {
    x: number;
    z: number;
    y: number;
    w: number;
    d: number;
    yaw: number;
    beacons: boolean;
  }

  // Real-Life High-Visibility Municipal Pedestrian Crosswalks — ONLY where pedestrians cross active vehicle lanes!
  // (Zero street zebra crossings inside the car-free cobblestone theme park!)
  const crosswalkSpecs: CrosswalkSpec[] = [
    // Main Parkway Drop-Off Crossing right south of the Main Security Plaza curb (linking West & East Parkway sidewalks)
    { x: 0, z: 71.2, y: 0.146, w: 11.4, d: 2.8, yaw: 0, beacons: true },
    // Lot A & Lot B Driveway Crossings aligned flush with the Parkway North/South pedestrian sidewalks (x = ±6.6)
    { x: -6.8, z: 78.2, y: 0.156, w: 7.4, d: 2.4, yaw: Math.PI / 2, beacons: true },
    { x: 6.8, z: 78.2, y: 0.156, w: 7.4, d: 2.4, yaw: Math.PI / 2, beacons: true },
    // Lot A & Lot B Internal Parking-Aisle Pedestrian Crossings stepping onto the raised Entrance Security walkways
    { x: -22.0, z: 67.6, y: 0.156, w: 3.4, d: 2.2, yaw: Math.PI / 2, beacons: false },
    { x: 22.0, z: 67.6, y: 0.156, w: 3.4, d: 2.2, yaw: Math.PI / 2, beacons: false },
  ];

  // Exact plaza curb boundaries so red-carpet runners meet every plaza rim cleanly with zero jagged gaps.
  // Note: Entrance Arch Court (0, 44) is intentionally omitted here so the Grand Royal Processional Carpet
  // flows continuously from Central Sunrise Plaza straight under the Grand Welcome Arch to Takilya Ticket Plaza!
  const runnerPlazaStops: [number, number, number][] = [
    [0, 0, 14.62], // Central Sunrise Plaza rim
    [26, 14, 9.28], // Grand Carousel Circular Plaza rim
    [-23.2, 35.6, 4.88], // Tindahan ng Agimat Forecourt rim
    [23.2, 35.6, 4.88], // Klinika & Info Forecourt rim
  ];

  // Circular promenade elbow & landing hubs where two red-carpet runner segments meet around a gold-rimmed medallion
  const runnerJointHubs: [number, number, number][] = [];

  const studPlazaZones: [number, number, number][] = [
    [0, 0, 15.1],
    [0, 44, 9.8],
    [26, 14, 9.6],
    [-23.2, 35.6, 5.2],
    [23.2, 35.6, 5.2],
    [-16.2, 15.5, 2.25],
  ];

  const segDist = (
    px: number,
    pz: number,
    ax: number,
    az: number,
    bx: number,
    bz: number
  ) => {
    const sdx = bx - ax;
    const sdz = bz - az;
    const l2 = sdx * sdx + sdz * sdz;
    const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * sdx + (pz - az) * sdz) / l2)) : 0;
    return Math.hypot(px - (ax + sdx * t), pz - (az + sdz * t));
  };

  // Detect whether two spokes meet seamlessly at a shared vertex (e.g. Garden & Lakeside elbow bends)
  const spokesShareEndpoint = (aIdx: number, bIdx: number): boolean => {
    const a = spokes[aIdx];
    const b = spokes[bIdx];
    const ptsA: [number, number][] = [
      [a[0], a[1]],
      [a[2], a[3]],
    ];
    const ptsB: [number, number][] = [
      [b[0], b[1]],
      [b[2], b[3]],
    ];
    for (const [ax, az] of ptsA) {
      for (const [bx, bz] of ptsB) {
        if (Math.hypot(ax - bx, az - bz) < 0.25) return true;
      }
    }
    return false;
  };

  const isRunnerBlocked = (px: number, pz: number, spokeIdx: number, runnerHalfW: number) => {
    for (let c = 0; c < runnerPlazaStops.length; c++) {
      const [cx, cz, cr] = runnerPlazaStops[c];
      if (Math.hypot(px - cx, pz - cz) < cr) return true;
    }
    // Trim cleanly right at circular corner medallions so the runner joins the medallion without z-fighting overlap
    for (let h = 0; h < runnerJointHubs.length; h++) {
      const [hx, hz, hr] = runnerJointHubs[h];
      if (Math.hypot(px - hx, pz - hz) < hr * 0.72) return true;
    }
    // Stop cleanly at the north threshold of Takilya Ticket Plaza (z = 48.35)
    if (Math.abs(px) < 9.6 && pz > 48.35) return true;
    // Never let narrow secondary connectors/restroom spurs (w < 3.0) chop a primary avenue's red carpet!
    // Only avoid genuine crossings with other primary thoroughfares that do NOT share an elbow joint.
    for (let j = 0; j < spokes.length; j++) {
      if (j === spokeIdx) continue;
      const [ox1, oz1, ox2, oz2, ow] = spokes[j];
      if (ow < 3.0) continue;
      if (spokesShareEndpoint(spokeIdx, j)) continue;
      if (segDist(px, pz, ox1, oz1, ox2, oz2) < ow * 0.5 + runnerHalfW + 0.25) return true;
    }
    return false;
  };

  const isStudBlocked = (px: number, pz: number, spokeIdx: number) => {
    for (let c = 0; c < studPlazaZones.length; c++) {
      const [cx, cz, cr] = studPlazaZones[c];
      if (Math.hypot(px - cx, pz - cz) < cr) return true;
    }
    for (let wIdx = 0; wIdx < crosswalkSpecs.length; wIdx++) {
      const cw = crosswalkSpecs[wIdx];
      if (Math.hypot(px - cw.x, pz - cw.z) < Math.max(cw.w, cw.d) * 0.5 + 0.65) return true;
    }
    if (Math.abs(px) < 11.4 && pz > 48.35 && pz < 69.6) return true;
    for (let j = 0; j < spokes.length; j++) {
      if (j === spokeIdx) continue;
      const [ox1, oz1, ox2, oz2, ow] = spokes[j];
      if (segDist(px, pz, ox1, oz1, ox2, oz2) < ow * 0.5 + 0.35) return true;
    }
    return false;
  };

  // Place matching royal-maroon & antique-gold circular corner medallions at promenade bends & Lakeside Landing
  for (const [hx, hz, hr] of runnerJointHubs) {
    const outerGold = new THREE.Mesh(
      new THREE.CylinderGeometry(hr + 0.09, hr + 0.09, 0.014, 20),
      runnerTrimMat
    );
    outerGold.position.set(hx, 0.131, hz);
    root.add(outerGold);

    const innerMaroon = new THREE.Mesh(
      new THREE.CylinderGeometry(hr, hr, 0.016, 20),
      runnerMat
    );
    innerMaroon.position.set(hx, 0.132, hz);
    root.add(innerMaroon);
  }

  for (let s = 0; s < spokes.length; s++) {
    const [x1, z1, x2, z2, w] = spokes[s];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 2.2) continue;
    const yaw = Math.atan2(dx, dz);
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;

    // Continuous Royal Maroon & Antique-Gold center carpet runner on every primary promenade & attraction avenue (w >= 3.2m)
    if (w >= 3.2 && len >= 4.0) {
      const bandW = w * 0.22;
      const pinOff = w * 0.13;
      const step = 0.2;
      const samples = Math.ceil(len / step);
      let runStart = -1;

      const emitRunnerRun = (tStart: number, tEnd: number) => {
        // Minimal crisp end inset so the carpet runs cleanly right up to plazas, hubs, and attraction thresholds
        const s0 = tStart + 0.1;
        const s1 = tEnd - 0.1;
        const stripLen = s1 - s0;
        if (stripLen < 1.4) return;

        const tMid = (s0 + s1) * 0.5;
        const cx = x1 + ux * tMid;
        const cz = z1 + uz * tMid;

        const centerBand = new THREE.Mesh(
          new THREE.BoxGeometry(bandW, 0.012, stripLen),
          runnerMat
        );
        centerBand.position.set(cx, 0.128, cz);
        centerBand.rotation.y = yaw;
        centerBand.receiveShadow = true;
        root.add(centerBand);

        for (const side of [-1, 1]) {
          const goldPin = new THREE.Mesh(
            new THREE.BoxGeometry(0.085, 0.014, stripLen + 0.06),
            runnerTrimMat
          );
          goldPin.position.set(
            cx + nx * side * pinOff,
            0.131,
            cz + nz * side * pinOff
          );
          goldPin.rotation.y = yaw;
          root.add(goldPin);
        }

        // Clean perpendicular gold end-cap bars framing both ends (omitted where segment flows directly into a circular corner medallion)
        for (const endSign of [-1, 1]) {
          const ex = cx + ux * endSign * (stripLen * 0.5);
          const ez = cz + uz * endSign * (stripLen * 0.5);
          let touchesJointHub = false;
          for (let h = 0; h < runnerJointHubs.length; h++) {
            const [hx, hz, hr] = runnerJointHubs[h];
            if (Math.hypot(ex - hx, ez - hz) < hr + 0.25) {
              touchesJointHub = true;
              break;
            }
          }
          if (touchesJointHub) continue;
          const endBar = new THREE.Mesh(
            new THREE.BoxGeometry(pinOff * 2 + 0.085, 0.014, 0.09),
            runnerTrimMat
          );
          endBar.position.set(ex, 0.131, ez);
          endBar.rotation.y = yaw;
          root.add(endBar);
        }
      };

      // Check whether each spoke endpoint terminates at an open attraction/gate threshold vs. a plaza/joint hub
      const isAtHubOrPlaza = (ex: number, ez: number) => {
        for (const [cx, cz, cr] of runnerPlazaStops) {
          if (Math.hypot(ex - cx, ez - cz) < cr + 0.4) return true;
        }
        for (const [hx, hz, hr] of runnerJointHubs) {
          if (Math.hypot(ex - hx, ez - hz) < hr + 0.4) return true;
        }
        return false;
      };
      const startPad = isAtHubOrPlaza(x1, z1) ? 0 : 0.45;
      const endPad = isAtHubOrPlaza(x2, z2) ? 0 : 0.45;

      for (let k = 0; k <= samples; k++) {
        const dist = Math.min(len, k * step);
        const px = x1 + ux * dist;
        const pz = z1 + uz * dist;
        const nearEnd = dist < startPad || dist > len - endPad;
        const blocked = nearEnd || isRunnerBlocked(px, pz, s, pinOff);
        if (!blocked && runStart < 0) {
          runStart = dist;
        } else if (blocked && runStart >= 0) {
          emitRunnerRun(runStart, dist);
          runStart = -1;
        }
      }
      if (runStart >= 0) {
        emitRunnerRun(runStart, len);
      }
    }

    // Recessed warm-amber solar LED path marker studs flanking only real unblocked curb edges
    const step = 4.4;
    const count = Math.floor((len - 2.0) / step);
    const edgeOff = w * 0.5 - 0.16;
    for (let k = 1; k <= count; k++) {
      const u = (k * step) / len;
      const px = x1 + dx * u;
      const pz = z1 + dz * u;

      for (const side of [-1, 1]) {
        const sx = px + nx * side * edgeOff;
        const sz = pz + nz * side * edgeOff;
        if (!isStudBlocked(sx, sz, s)) {
          studSpots.push({ x: sx, y: 0.155, z: sz, yaw });
        }
      }
    }
  }

  // Also ring the Central Plaza curb with 24 recessed solar LED ground markers (omitting spoke openings)
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const sx = Math.cos(a) * 14.7;
    const sz = Math.sin(a) * 14.7;
    let inSpoke = false;
    for (let s = 0; s < spokes.length; s++) {
      const [ox1, oz1, ox2, oz2, ow] = spokes[s];
      if (segDist(sx, sz, ox1, oz1, ox2, oz2) < ow * 0.5 + 0.2) {
        inSpoke = true;
        break;
      }
    }
    if (!inSpoke) {
      studSpots.push({ x: sx, y: 0.175, z: sz, yaw: a });
    }
  }

  const studBaseGeo = new THREE.CylinderGeometry(0.12, 0.15, 0.05, 8);
  const studGlowGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.056, 8);
  const studGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd982 });
  const studBaseInst = new THREE.InstancedMesh(studBaseGeo, ironMat, Math.max(1, studSpots.length));
  const studGlowInst = new THREE.InstancedMesh(studGlowGeo, studGlowMat, Math.max(1, studSpots.length));
  const dummy = new THREE.Object3D();

  studSpots.forEach((st, i) => {
    dummy.position.set(st.x, st.y, st.z);
    dummy.rotation.set(0, st.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    studBaseInst.setMatrixAt(i, dummy.matrix);
    dummy.position.y = st.y + 0.015;
    dummy.updateMatrix();
    studGlowInst.setMatrixAt(i, dummy.matrix);
  });
  studBaseInst.instanceMatrix.needsUpdate = true;
  studBaseInst.computeBoundingSphere();
  studGlowInst.instanceMatrix.needsUpdate = true;
  studGlowInst.computeBoundingSphere();
  root.add(studBaseInst, studGlowInst);

  // 1B-2. Realistic High-Visibility Municipal Pedestrian Crosswalks (ONLY on active Entrance Parkway & Parking Driveways)
  const muniCwPair = makeCrosswalkTexturePair('municipal', maxAniso);
  const pedXingTex = makePedXingSignTexture(maxAniso);

  const muniCwMat = new THREE.MeshStandardMaterial({
    map: muniCwPair.map,
    emissive: 0xffffff,
    emissiveMap: muniCwPair.emissiveMap,
    emissiveIntensity: 0.3,
    roughness: 0.72,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const pedSignMat = new THREE.MeshStandardMaterial({
    map: pedXingTex,
    emissive: 0xffffff,
    emissiveMap: pedXingTex,
    emissiveIntensity: 0.52,
    roughness: 0.36,
  });
  const amberBeaconMat = new THREE.MeshBasicMaterial({ color: 0xffc13b });

  const crosswalkBeaconGlows: THREE.Sprite[] = [];

  for (let ci = 0; ci < crosswalkSpecs.length; ci++) {
    const cw = crosswalkSpecs[ci];
    const cwGroup = new THREE.Group();
    cwGroup.position.set(cw.x, 0, cw.z);
    cwGroup.rotation.y = cw.yaw;

    // High-visibility municipal zebra crosswalk slab flush on asphalt road/driveway
    const cwPlane = new THREE.Mesh(new THREE.PlaneGeometry(cw.w, cw.d), muniCwMat);
    cwPlane.rotation.x = -Math.PI / 2;
    cwPlane.position.y = cw.y;
    cwPlane.receiveShadow = true;
    cwGroup.add(cwPlane);

    if (cw.beacons) {
      // Twin official illuminated PED XING diamond signposts + pulsing amber crossing beacons on flanking curbs
      const postX = cw.w * 0.5 + 0.55;
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.55, 7), steelMat);
        post.position.set(side * postX, 1.32, 0);
        cwGroup.add(post);

        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.16, 8), ironMat);
        base.position.set(side * postX, 0.16, 0);
        cwGroup.add(base);

        // Fluorescent yellow diamond PED XING double-sided sign board
        const signHolder = new THREE.Group();
        signHolder.position.set(side * postX, 2.05, 0);
        const signBacking = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.54, 0.04), ironMat);
        signBacking.rotation.z = Math.PI / 4;
        signHolder.add(signBacking);
        for (const sz of [0.024, -0.024]) {
          const face = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), pedSignMat);
          face.rotation.z = Math.PI / 4;
          face.position.z = sz;
          if (sz < 0) face.rotation.y = Math.PI;
          signHolder.add(face);
        }
        cwGroup.add(signHolder);

        // Pulsing amber LED beacon globe at pole crown
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.12, 8), ironMat);
        cap.position.set(side * postX, 2.58, 0);
        cwGroup.add(cap);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 8), amberBeaconMat);
        bulb.position.set(side * postX, 2.7, 0);
        cwGroup.add(bulb);
        const bGlow = glow(cwGroup, side * postX, 2.7, 0, 1.85, gGold, false);
        crosswalkBeaconGlows.push(bGlow);
      }
    }

    root.add(cwGroup);
  }

  // 1C. Illuminated Bahay-na-Bato Wayfinding Directory Totems on Landscaped Shoulders (100% clear of all cobblestone spokes!)
  const wayfindingSpecs: { x: number; z: number; yaw: number; lines: string[] }[] = [
    {
      x: 8.1,
      z: 61.8,
      yaw: 0.35,
      lines: ['↑ TICKETS & ARCH', '← LOT A (CARS)', '→ LOT B (BUSES)', '↓ SLEX PARKWAY', '★ SECURITY GATE'],
    },
    {
      x: -5.4,
      z: 16.4,
      yaw: -0.45,
      lines: ['← BAKUNAWA RIDE', '↖ SARIMANOK SKY', '↑ SUNRISE HUB', '→ CAROUSEL & RAPIDS', '↓ EXIT & PARKING'],
    },
    {
      x: 14.0,
      z: 25.2,
      yaw: 2.3,
      lines: ['↑ GRAND CAROUSEL', '↖ CENTRAL PLAZA', '↓ KLINIKA & INFO', '→ RESTROOMS', '★ GARDEN LOOP'],
    },
    {
      x: -15.4,
      z: 27.4,
      yaw: -2.2,
      lines: ['↑ LAKESIDE PIER', '↗ CENTRAL PLAZA', '↓ TINDAHAN AGIMAT', '↓ SOUTH EXIT GATE', '★ LAKESIDE LOOP'],
    },
  ];
  for (const wf of wayfindingSpecs) {
    const grp = new THREE.Group();
    grp.position.set(wf.x, 0.05, wf.z);
    grp.rotation.y = wf.yaw;

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.48, 0.56), stoneDarkMat);
    base.position.y = 0.24;
    grp.add(base);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.55, 0.18), timberMat);
    post.position.y = 1.5;
    grp.add(post);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.18, 0.16), maroonMat);
    frame.position.y = 1.85;
    grp.add(frame);

    const dirTex = makeWayfindingBoardTexture(wf.lines, maxAniso);
    const dirMat = new THREE.MeshStandardMaterial({
      map: dirTex,
      emissive: 0xffffff,
      emissiveMap: dirTex,
      emissiveIntensity: 0.65,
      roughness: 0.38,
    });
    for (const sz of [0.088, -0.088]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 1.04), dirMat);
      panel.position.set(0, 1.85, sz);
      if (sz < 0) panel.rotation.y = Math.PI;
      grp.add(panel);
    }

    // Small pagoda hip cap with gold finial
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.42, 4), maroonRoofMat);
    cap.rotation.y = Math.PI / 4;
    cap.position.y = 2.66;
    grp.add(cap);
    const fin = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), goldMat);
    fin.position.y = 2.94;
    grp.add(fin);

    glow(grp, 0, 2.0, 0.2, 2.2, gGold, true);
    root.add(grp);
    collisionWorld.addCylinder(wf.x, wf.z, 0.52, 0, 2.9, true);
  }

  /* ==========================================================================
   *  2. OFFICIAL SECURITY GATES, PERIMETER FENCING & 8 ANIMATED GUARDS
   * ========================================================================== */

  const securityGuards: GuardAnimState[] = [];
  const guardMats = {
    shirt: new THREE.MeshStandardMaterial({ color: 0xf4f6fa, roughness: 0.74 }),
    navy: new THREE.MeshStandardMaterial({ color: 0x162442, roughness: 0.78 }),
    skin: new THREE.MeshStandardMaterial({ color: 0xc9966e, roughness: 0.7 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.65 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xe6be56, roughness: 0.32, metalness: 0.78 }),
    wandGlow: new THREE.MeshBasicMaterial({ color: 0x4dff9e }),
    batonGlow: new THREE.MeshBasicMaterial({ color: 0xff6b26 }),
  };

  // 2A. Main Security & Bag-Check Checkpoint Gate (z = 65.2, directly South of Takilya Plaza)
  const mainSec = new THREE.Group();
  mainSec.position.set(0, 0, 65.2);

  // Raised Main Security Forecourt Plaza (z = 63.2..69.4, flush with Lot A/B walkways & cleanly above Parkway asphalt)
  const secApron = new THREE.Mesh(new THREE.BoxGeometry(26.4, 0.14, 6.2), sidewalkMat);
  secApron.position.set(0, 0.1, 1.1);
  secApron.receiveShadow = true;
  mainSec.add(secApron);

  // Grand Dressed-Stone Official Security Portal Piers + Overhead Illuminated Marquee
  for (const sx of [-5.8, 5.8]) {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.5, 1.35), stoneDarkMat);
    foot.position.set(sx, 0.25, 0);
    mainSec.add(foot);
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.92, 4.1, 0.92), stoneMat);
    pier.position.set(sx, 2.45, 0);
    pier.castShadow = true;
    mainSec.add(pier);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.24, 1.18), goldMat);
    cap.position.set(sx, 4.6, 0);
    mainSec.add(cap);
    const lampBox = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.2, 0.48, 6),
      new THREE.MeshBasicMaterial({ color: 0xffe49e })
    );
    lampBox.position.set(sx, 4.96, 0);
    mainSec.add(lampBox);
    glow(mainSec, sx, 4.96, 0, 3.4, gGold, true);
    collisionWorld.addCylinder(sx, 65.2, 0.85, 0, 5.2, true);
  }

  // Overhead Official Maroon & Gold Security Checkpoint Canopy (Clean flat level soffit & gold cornice trim)
  const secBeam = new THREE.Mesh(new THREE.BoxGeometry(13.2, 1.08, 1.04), maroonMat);
  secBeam.position.set(0, 4.42, 0);
  secBeam.castShadow = true;
  secBeam.receiveShadow = true;
  mainSec.add(secBeam);
  const secSoffit = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.24, 3.1), timberMat);
  secSoffit.position.set(0, 5.02, 0);
  secSoffit.castShadow = true;
  secSoffit.receiveShadow = true;
  mainSec.add(secSoffit);
  const secTrim = new THREE.Mesh(new THREE.BoxGeometry(14.55, 0.12, 3.2), goldMat);
  secTrim.position.set(0, 4.92, 0);
  mainSec.add(secTrim);

  const secSignTex = makeOfficialSignTexture(
    'SECURITY CHECKPOINT',
    'BAG INSPECTION  ·  WELCOME TO TANDANG MYTHOS',
    '#4d0d1d',
    '#24060d',
    '#e8c362',
    maxAniso
  );
  const secSignMat = new THREE.MeshStandardMaterial({
    map: secSignTex,
    emissive: 0xffffff,
    emissiveMap: secSignTex,
    emissiveIntensity: 0.72,
    roughness: 0.35,
  });
  for (const sz of [0.56, -0.56]) {
    const sPlane = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 0.94), secSignMat);
    sPlane.position.set(0, 4.42, sz);
    if (sz < 0) sPlane.rotation.y = Math.PI;
    mainSec.add(sPlane);
  }
  glow(mainSec, 0, 4.4, 0.9, 6.2, gGold, true);

  // 4 Walk-Through Metal Detector Archways + Stainless Bag Inspection Tables
  const detectorXs = [-3.0, -1.0, 1.0, 3.0];
  const detectorLeds: THREE.Mesh[] = [];
  for (const dx of detectorXs) {
    for (const side of [-0.48, 0.48]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.22, 0.62), steelMat);
      panel.position.set(dx + side, 1.18, 0);
      mainSec.add(panel);
      // Slim solid archway side pillar (leaves clean open walkthrough center at dx)
      collisionWorld.addBox(dx + side, 1.18, 65.2, 0.12, 2.36, 0.62, true);
    }
    const topBox = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.24, 0.66), ironMat);
    topBox.position.set(dx, 2.38, 0);
    mainSec.add(topBox);

    const led = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.69), detectorGreenMat);
    led.position.set(dx, 2.38, 0);
    mainSec.add(led);
    glow(mainSec, dx, 2.48, 0, 1.35, gEmer, true);
    detectorLeds.push(led);
  }
  glow(mainSec, -2.2, 4.75, 0, 4.0, gWht, true);
  glow(mainSec, 2.2, 4.75, 0, 4.0, gWht, true);

  // Flanking Stainless-Steel Bag Inspection Tables
  for (const bx of [-4.45, 4.45]) {
    const tblTop = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.1, 1.65), steelMat);
    tblTop.position.set(bx, 0.92, 0.35);
    mainSec.add(tblTop);
    for (const lx of [-0.48, 0.48]) {
      for (const lz of [-0.68, 0.68]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.85, 6), ironMat);
        leg.position.set(bx + lx, 0.46, 0.35 + lz);
        mainSec.add(leg);
      }
    }
    collisionWorld.addBox(bx, 0.55, 65.55, 1.2, 1.1, 1.7, true);
  }

  // Main Brick & Reflective-Glass Security Guardhouse Booth (with recessed windows, doorway & pitched overhanging hip roof)
  const buildSentryBooth = (bx: number, bz: number, yaw: number, label: string) => {
    const b = new THREE.Group();
    b.position.set(bx, 0.06, bz);
    b.rotation.y = yaw;

    // Stepped stone foundation & brick lower walls
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.84, 0.22, 2.64), stoneDarkMat);
    plinth.position.y = 0.11;
    plinth.receiveShadow = true;
    b.add(plinth);
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.64, 1.02, 2.44), brickMat);
    base.position.y = 0.72;
    base.castShadow = true;
    base.receiveShadow = true;
    b.add(base);
    // Projecting beveled stone window sill ledge wrapping all 4 walls
    const sillBand = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.12, 2.6), stoneMat);
    sillBand.position.y = 1.24;
    b.add(sillBand);

    // Recessed reflective glass observation enclosure set back behind timber posts & mullions
    const glass = new THREE.Mesh(new THREE.BoxGeometry(2.28, 1.22, 2.08), boothGlassMat);
    glass.position.y = 1.88;
    b.add(glass);
    // Horizontal & vertical window mullions
    const midBar = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.07, 2.24), ironMat);
    midBar.position.y = 2.18;
    b.add(midBar);
    for (const mx of [-0.45, 0.45]) {
      const mFront = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.22, 2.24), ironMat);
      mFront.position.set(mx, 1.88, 0);
      b.add(mFront);
    }

    // Recessed rear staff doorway with step & timber door
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.96, 2.02, 0.18), timberMat);
    doorFrame.position.set(0, 1.2, -1.2);
    b.add(doorFrame);
    const doorStep = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.16, 0.44), stoneMat);
    doorStep.position.set(0, 0.08, -1.44);
    b.add(doorStep);

    for (const cx of [-1.24, 1.24]) {
      for (const cz of [-1.14, 1.14]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.42, 0.22), stoneMat);
        post.position.set(cx, 1.38, cz);
        post.castShadow = true;
        b.add(post);
      }
    }
    // Overhanging timber soffit + beveled gold eaves + pitched clay-shingle hip roof
    const soffit = new THREE.Mesh(new THREE.BoxGeometry(3.22, 0.16, 3.02), timberMat);
    soffit.position.y = 2.6;
    soffit.castShadow = true;
    b.add(soffit);
    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(3.32, 0.1, 3.12), goldMat);
    roofTrim.position.y = 2.52;
    b.add(roofTrim);
    const guardRoofGeo = new THREE.ConeGeometry(Math.SQRT1_2, 1.08, 4);
    guardRoofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(guardRoofGeo, maroonRoofMat);
    roof.scale.set(3.56, 1, 3.36);
    roof.position.y = 2.68 + 0.54;
    roof.castShadow = true;
    roof.receiveShadow = true;
    b.add(roof);

    const bTex = makeOfficialSignTexture(label, 'TANDANG MYTHOS', '#142648', '#0a1428', '#ffd778', maxAniso);
    const bSign = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.48, 0.12),
      new THREE.MeshStandardMaterial({
        map: bTex,
        emissive: 0xffffff,
        emissiveMap: bTex,
        emissiveIntensity: 0.72,
        roughness: 0.35,
      })
    );
    bSign.position.set(0, 2.74, 1.56);
    b.add(bSign);

    glow(b, 0, 2.2, 0.4, 3.6, gGold, true);
    root.add(b);
    collisionWorld.addBox(bx, 1.6, bz, 2.7, 3.2, 2.5, true);
  };

  buildSentryBooth(-10.2, 65.2, 0.25, 'SECURITY POST');
  root.add(mainSec);

  // 2B. Ornamental Wrought-Iron & Dressed-Stone Official Park Perimeter Security Fence
  const addFenceSpan = (x1: number, z1: number, x2: number, z2: number) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 1.5) return;
    const yaw = Math.atan2(dx, dz);
    const fGrp = new THREE.Group();
    fGrp.position.set((x1 + x2) * 0.5, 0, (z1 + z2) * 0.5);
    fGrp.rotation.y = yaw;

    // Stone dwarf plinth wall
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.65, len), stoneMat);
    wall.position.y = 0.32;
    fGrp.add(wall);

    // Top & bottom wrought-iron horizontal rails
    for (const ry of [0.88, 2.38]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, len), ironMat);
      rail.position.y = ry;
      fGrp.add(rail);
    }

    // Periodic stone intermediate columns & wrought-iron vertical pickets
    const picketCount = Math.floor(len / 0.55);
    const picketGeo = new THREE.BoxGeometry(0.045, 1.88, 0.045);
    const picketInst = new THREE.InstancedMesh(picketGeo, ironMat, Math.max(1, picketCount));
    for (let k = 0; k < picketCount; k++) {
      const pz = -len * 0.5 + (k + 0.5) * (len / picketCount);
      dummy.position.set(0, 1.58, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      picketInst.setMatrixAt(k, dummy.matrix);
    }
    picketInst.instanceMatrix.needsUpdate = true;
    picketInst.computeBoundingSphere();
    fGrp.add(picketInst);

    const pierSteps = Math.max(2, Math.round(len / 6.5));
    for (let p = 0; p <= pierSteps; p++) {
      const pz = -len * 0.5 + (p / pierSteps) * len;
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.62, 2.7, 0.62), stoneMat);
      col.position.set(0, 1.35, pz);
      fGrp.add(col);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.16, 0.76), goldMat);
      cap.position.set(0, 2.75, pz);
      fGrp.add(cap);
    }

    root.add(fGrp);
    collisionWorld.addOrientedBox((x1 + x2) * 0.5, 1.3, (z1 + z2) * 0.5, 0.56, 2.6, len, yaw, true);
  };

  // Official front security perimeter fence flanking the Entrance, Ticket Plaza & South Exit
  addFenceSpan(-12.2, 64.5, -18.2, 54.0); // West Ticket Plaza -> South Exit Walkway edge
  addFenceSpan(-23.2, 51.2, -38.5, 49.5); // West of South Exit Gate
  addFenceSpan(10.8, 64.5, 18.2, 53.5);   // East Ticket Plaza wing
  addFenceSpan(18.2, 53.5, 42.0, 51.5);   // East Perimeter fronting Lot B

  // 2C. South Exit Gate Security Upgrade (x = -22, z = 42 -> official booth & one-way exit gate)
  buildSentryBooth(-25.4, 42.8, 0.45, 'EXIT SECURITY');

  // Official one-way wrought-iron swing gate leaves flanking South Exit
  for (const side of [-1, 1]) {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.65, 0.08), ironMat);
    leaf.position.set(-22 + side * 1.65, 0.92, 42.4);
    leaf.rotation.y = side * 0.48; // Angled welcomingly open for one-way exit
    root.add(leaf);
  }

  // 2D. Parkway Vehicle Entrance Security Gatehouse & Animated Boom Barriers (x = 0, z = 82.8)
  const vehGate = new THREE.Group();
  vehGate.position.set(0, 0, 82.8);

  const tollBase = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.15, 3.1), brickMat);
  tollBase.position.set(0, 0.58, 0);
  tollBase.castShadow = true;
  tollBase.receiveShadow = true;
  vehGate.add(tollBase);
  const tollSill = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.12, 3.25), stoneMat);
  tollSill.position.set(0, 1.2, 0);
  vehGate.add(tollSill);
  const tollGlass = new THREE.Mesh(new THREE.BoxGeometry(1.66, 1.15, 2.76), boothGlassMat);
  tollGlass.position.set(0, 1.84, 0);
  vehGate.add(tollGlass);
  for (const cz of [-1.42, 0, 1.42]) {
    for (const cx of [-0.88, 0.88]) {
      const mPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.32, 0.14), ironMat);
      mPost.position.set(cx, 1.85, cz);
      vehGate.add(mPost);
    }
  }
  const tollCap = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.22, 3.35), stoneMat);
  tollCap.position.set(0, 2.52, 0);
  vehGate.add(tollCap);

  // Wide cantilevered Vehicle Gate Canopy (Clean flat level canopy & gold trim spanning both Parkway lanes)
  const tollCanopy = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.55, 3.6), maroonMat);
  tollCanopy.position.set(0, 4.45, 0);
  tollCanopy.castShadow = true;
  tollCanopy.receiveShadow = true;
  vehGate.add(tollCanopy);
  const tollTrim = new THREE.Mesh(new THREE.BoxGeometry(15.0, 0.14, 3.72), goldMat);
  tollTrim.position.set(0, 4.18, 0);
  vehGate.add(tollTrim);

  for (const px of [-6.6, 6.6]) {
    const colFoot = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.55, 0.82), stoneDarkMat);
    colFoot.position.set(px, 0.28, 0);
    vehGate.add(colFoot);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.2, 8), stoneMat);
    col.position.set(px, 2.1, 0);
    col.castShadow = true;
    vehGate.add(col);
    collisionWorld.addCylinder(px, 82.8, 0.46, 0, 4.3, true);
  }
  collisionWorld.addBox(0, 1.4, 82.8, 2.1, 2.8, 3.35, true);

  const tollSignTex = makeOfficialSignTexture(
    'TANDANG MYTHOS PARKWAY',
    'VEHICLE SECURITY CHECK  ·  LOT A ←   |   → LOT B',
    '#142544',
    '#0a1428',
    '#ffd778',
    maxAniso
  );
  const tollSignMat = new THREE.MeshStandardMaterial({
    map: tollSignTex,
    emissive: 0xffffff,
    emissiveMap: tollSignTex,
    emissiveIntensity: 0.72,
    roughness: 0.35,
  });
  for (const sz of [1.84, -1.84]) {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 0.86), tollSignMat);
    sign.position.set(0, 4.48, sz);
    if (sz < 0) sign.rotation.y = Math.PI;
    vehGate.add(sign);
  }
  glow(vehGate, 0, 4.3, 2.0, 5.5, gGold, true);
  glow(vehGate, -3.8, 4.1, 0, 3.8, gWht, true);
  glow(vehGate, 3.8, 4.1, 0, 3.8, gWht, true);

  // Dual Red-and-White Striped Mechanical Boom Barriers (one gently animates open/closed!)
  const boomPivots: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.12, 0.42), yellowStripeMat);
    box.position.set(side * 1.15, 0.56, 0.65);
    vehGate.add(box);

    const pivot = new THREE.Group();
    pivot.position.set(side * 1.15, 1.02, 0.65);
    for (let seg = 0; seg < 7; seg++) {
      const armSeg = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.09, 0.08),
        seg % 2 === 0 ? safetyRedMat : safetyWhiteMat
      );
      armSeg.position.set(side * (0.38 + seg * 0.62), 0, 0);
      pivot.add(armSeg);
    }
    vehGate.add(pivot);
    boomPivots.push(pivot);
  }

  // Yellow-black safety speed humps across Parkway lanes
  const hump = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.14, 0.55), yellowStripeMat);
  hump.position.set(0, 0.18, 2.4);
  vehGate.add(hump);
  root.add(vehGate);

  // 2E. Spawn 8 Uniformed Animated Security Guards at All 3 Checkpoints
  const guardSpecs: { x: number; z: number; yaw: number; duty: GuardDuty }[] = [
    // Main Pedestrian Security & Bag-Check Checkpoint (4 guards)
    { x: -4.2, z: 66.2, yaw: 0.35, duty: 'wand' },
    { x: -1.95, z: 66.3, yaw: 0.08, duty: 'wave' },
    { x: 1.95, z: 66.3, yaw: -0.08, duty: 'wave' },
    { x: 4.2, z: 66.2, yaw: -0.35, duty: 'wand' },
    // Parkway Vehicle Security Gate (2 traffic/security guards with glowing orange batons)
    { x: -5.4, z: 81.2, yaw: 0.45, duty: 'traffic' },
    { x: 5.4, z: 81.2, yaw: -0.45, duty: 'traffic' },
    // South Exit Gate Security Post (2 attentive guards)
    { x: -23.7, z: 43.3, yaw: 1.1, duty: 'exit' },
    { x: -19.8, z: 43.2, yaw: -1.0, duty: 'exit' },
  ];
  guardSpecs.forEach((gs, i) => {
    const guard = buildSecurityGuard(guardMats, gs.duty, gs.x, gs.z, gs.yaw, i * 1.37);
    root.add(guard.group);
    securityGuards.push(guard);
    collisionWorld.addCylinder(gs.x, gs.z, 0.34, 0, 1.85, true);
  });

  /* ==========================================================================
   *  3. OFFICIAL THEME PARK PARKING LOTS (LOT A WEST + LOT B EAST)
   *     WITH DIVERSE PARKED VEHICLES, LANDSCAPED TREES & LOT FLOODLIGHTS
   * ========================================================================== */

  // 3A. LOT A — West Guest Parking Lot (x in [-57, -12.5], z in [55.5, 82.5])
  const lotAW = 44.5;
  const lotAD = 27.0;
  const lotACx = -34.75;
  const lotACz = 69.0;
  const lotATex = makeParkingAsphaltTexture(2, 10, true, false, maxAniso);
  const lotAMesh = new THREE.Mesh(
    new THREE.BoxGeometry(lotAW, 0.22, lotAD),
    new THREE.MeshStandardMaterial({
      map: lotATex,
      normalMap: pbrLib.asphaltPbr.normalMap,
      normalScale: new THREE.Vector2(0.48, 0.48),
      roughnessMap: pbrLib.asphaltPbr.roughnessMap,
      roughness: 0.88,
      metalness: 0.05,
    })
  );
  lotAMesh.position.set(lotACx, 0.04, lotACz);
  lotAMesh.receiveShadow = true;
  root.add(lotAMesh);

  // 3B. LOT B — East Guest, Motorcycle, Jeepney & Tour Bus Parking Lot (x in [12.5, 63.5], z in [55.5, 82.5])
  const lotBW = 51.0;
  const lotBD = 27.0;
  const lotBCx = 38.0;
  const lotBCz = 69.0;
  const lotBTex = makeParkingAsphaltTexture(2, 11, false, true, maxAniso);
  const lotBMesh = new THREE.Mesh(
    new THREE.BoxGeometry(lotBW, 0.22, lotBD),
    new THREE.MeshStandardMaterial({
      map: lotBTex,
      normalMap: pbrLib.asphaltPbr.normalMap,
      normalScale: new THREE.Vector2(0.48, 0.48),
      roughnessMap: pbrLib.asphaltPbr.roughnessMap,
      roughness: 0.88,
      metalness: 0.05,
    })
  );
  lotBMesh.position.set(lotBCx, 0.04, lotBCz);
  lotBMesh.receiveShadow = true;
  root.add(lotBMesh);

  // Asphalt Vehicle Driveways linking Parkway Access Avenue (x = ±6) into Lot A & Lot B
  const drivewayMat = new THREE.MeshStandardMaterial({ color: 0x242a34, roughness: 0.84 });
  for (const sx of [-1, 1]) {
    const drive = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.22, 7.6), drivewayMat);
    drive.position.set(sx * 9.5, 0.04, 78.2);
    root.add(drive);
  }

  // Dedicated Raised Pedestrian Walkways connecting Lot A & Lot B parking crosswalks directly to Main Security Plaza
  const lotAWalk = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.18, 3.2), sidewalkMat);
  lotAWalk.position.set(-15.8, 0.08, 67.6);
  lotAWalk.receiveShadow = true;
  root.add(lotAWalk);

  const lotBWalk = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.18, 3.2), sidewalkMat);
  lotBWalk.position.set(15.8, 0.08, 67.6);
  lotBWalk.receiveShadow = true;
  root.add(lotBWalk);

  // Connecting South Exit Walkway cleanly into Lot A North Sidewalk (z = 50..56)
  const exitToLotA = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.2, 6.2), sidewalkMat);
  exitToLotA.position.set(-20.4, 0.06, 53.2);
  exitToLotA.receiveShadow = true;
  root.add(exitToLotA);

  // Perimeter Concrete Curbs framing Lot A and Lot B
  const addLotCurbs = (cx: number, cz: number, w: number, d: number) => {
    const north = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.3, 0.45), concreteMat);
    north.position.set(cx, 0.15, cz - d * 0.5 - 0.15);
    root.add(north);
    const south = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.3, 0.45), concreteMat);
    south.position.set(cx, 0.15, cz + d * 0.5 + 0.15);
    root.add(south);
    const outerX = cx < 0 ? cx - w * 0.5 - 0.15 : cx + w * 0.5 + 0.15;
    const outer = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, d + 0.6), concreteMat);
    outer.position.set(outerX, 0.15, cz);
    root.add(outer);
  };
  addLotCurbs(lotACx, lotACz, lotAW, lotAD);
  addLotCurbs(lotBCx, lotBCz, lotBW, lotBD);

  // Official Illuminated Parking Lot Entrance Portals ("LOT A · CARS & SUVs" & "LOT B · BUSES & CARS")
  const buildLotSignArch = (x: number, z: number, title: string, sub: string) => {
    const a = new THREE.Group();
    a.position.set(x, 0, z);
    a.rotation.y = Math.PI / 2;
    for (const sx of [-4.1, 4.1]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 4.2, 8), ironMat);
      p.position.set(sx, 2.1, 0);
      a.add(p);
    }
    const sTex = makeOfficialSignTexture(title, sub, '#12365c', '#0b203a', '#ffd46b', maxAniso);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(8.8, 1.05, 0.24),
      new THREE.MeshStandardMaterial({
        map: sTex,
        emissive: 0xffffff,
        emissiveMap: sTex,
        emissiveIntensity: 0.68,
        roughness: 0.35,
      })
    );
    board.position.y = 4.15;
    a.add(board);
    glow(a, 0, 4.15, 0.4, 4.2, gCyan, true);
    root.add(a);
  };
  buildLotSignArch(-12.2, 78.2, 'PARKING LOT A', 'CARS · SUVs · PWD PRIORITY');
  buildLotSignArch(12.2, 78.2, 'PARKING LOT B', 'CARS · MOTORCYCLES · TOUR BUSES');

  // Covered Philippine Motorcycle Parking Shelter & Shaded Tour-Bus Drop-Off Shelter with Pitched Roof & Concrete Pier Bases
  const buildParkingShelter = (x: number, z: number, w: number, d: number, label: string) => {
    const sh = new THREE.Group();
    sh.position.set(x, 0, z);
    for (const sx of [-w * 0.44, 0, w * 0.44]) {
      for (const sz of [-d * 0.42, d * 0.42]) {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), concreteMat);
        foot.position.set(sx, 0.18, sz);
        sh.add(foot);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.75, 6), ironMat);
        post.position.set(sx, 1.48, sz);
        post.castShadow = true;
        sh.add(post);
      }
      // Roof purlin truss beam
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, d * 0.92), ironMat);
      beam.position.set(sx, 2.8, 0);
      sh.add(beam);
    }
    const soffit = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.12, d + 0.3), timberMat);
    soffit.position.y = 2.86;
    sh.add(soffit);
    const shelterRoofGeo = new THREE.ConeGeometry(Math.SQRT1_2, 0.95, 4);
    shelterRoofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(shelterRoofGeo, maroonRoofMat);
    roof.scale.set(w + 0.65, 1, d + 0.65);
    roof.position.y = 2.92 + 0.475;
    roof.castShadow = true;
    roof.receiveShadow = true;
    sh.add(roof);
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(w + 0.38, 0.12, 0.14), goldMat);
    fascia.position.set(0, 2.78, d * 0.5 + 0.14);
    sh.add(fascia);

    const sTex = makeOfficialSignTexture(label, 'COVERED BAY', '#1d324d', '#0f1c2e', '#f5d276', maxAniso);
    const s = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.min(6.4, w * 0.72), 0.55),
      new THREE.MeshStandardMaterial({
        map: sTex,
        emissive: 0xffffff,
        emissiveMap: sTex,
        emissiveIntensity: 0.6,
        roughness: 0.4,
      })
    );
    s.position.set(0, 2.95, d * 0.5 + 0.28);
    sh.add(s);
    glow(sh, 0, 2.55, 0, 3.6, gGold, true);
    root.add(sh);
  };

  buildParkingShelter(21.5, 58.6, 11.5, 3.8, 'MOTORCYCLE PARKING');
  buildParkingShelter(53.0, 57.6, 13.5, 4.0, 'TOUR BUS & SHUTTLE BAY');

  // 3C. Landscaped Concrete Shade-Tree Islands Inside Both Parking Lots (clear of aisles, walkways & tour buses)
  const islandTrees: { x: number; z: number; s: number }[] = [
    { x: -53.5, z: 65.2, s: 1.04 },
    { x: -35.2, z: 65.2, s: 1.1 },
    { x: -17.0, z: 62.2, s: 1.0 },
    { x: 16.6, z: 62.2, s: 1.02 },
    { x: 34.4, z: 65.2, s: 1.1 },
    { x: 42.8, z: 65.2, s: 1.05 },
  ];
  const islandSoilMat = new THREE.MeshStandardMaterial({ color: 0x1e4028, roughness: 0.92 });
  for (const it of islandTrees) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.34, 2.4), concreteMat);
    curb.position.set(it.x, 0.17, it.z);
    root.add(curb);
    const soil = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.38, 1.9), islandSoilMat);
    soil.position.set(it.x, 0.18, it.z);
    root.add(soil);
    collisionWorld.addBox(it.x, 1.6, it.z, 3.4, 3.2, 2.4, true);
  }

  const lotBarkTex = getTreeBarkTextures(maxAniso);
  const lotFoliageTex = getTreeFoliageTextures(maxAniso);
  const lotAcacia = createAcaciaTreeGeometries();

  const lotTrunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: lotBarkTex.broadleafMap,
    bumpMap: lotBarkTex.broadleafBump,
    bumpScale: 0.14,
    roughness: 0.92,
  });
  applyTreeWindShader(lotTrunkMat, windUniforms, {
    baseY: 0,
    heightSpan: 5.8,
    swayAmp: 0.28,
    flutterAmp: 0.012,
    tag: 'parking-tree-trunk',
  });
  const lotCanopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: lotFoliageTex.leafVolumeMap,
    bumpMap: lotFoliageTex.leafVolumeBump,
    bumpScale: 0.16,
    vertexColors: true,
    roughness: 0.78,
  });
  applyTreeWindShader(lotCanopyMat, windUniforms, {
    baseY: 0,
    heightSpan: 5.8,
    swayAmp: 0.32,
    flutterAmp: 0.085,
    tag: 'parking-tree-canopy',
  });
  const lotSprigMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: lotFoliageTex.leafSprigMap,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.74,
  });
  applyTreeWindShader(lotSprigMat, windUniforms, {
    baseY: 0,
    heightSpan: 5.8,
    swayAmp: 0.35,
    flutterAmp: 0.125,
    tag: 'parking-tree-sprig',
  });

  const lotTrunkInst = new THREE.InstancedMesh(lotAcacia.trunkGeo, lotTrunkMat, islandTrees.length);
  const lotCanInst = new THREE.InstancedMesh(lotAcacia.canopyGeo, lotCanopyMat, islandTrees.length);
  const lotSprigInst = new THREE.InstancedMesh(lotAcacia.sprigGeo, lotSprigMat, islandTrees.length);
  const lotTreeCol = new THREE.Color();
  islandTrees.forEach((it, i) => {
    const s = it.s * 0.86;
    dummy.position.set(it.x, 0.32, it.z);
    dummy.rotation.set(0, i * 1.15, 0);
    dummy.scale.set(s, s * 0.96, s);
    dummy.updateMatrix();
    lotTrunkInst.setMatrixAt(i, dummy.matrix);
    lotCanInst.setMatrixAt(i, dummy.matrix);
    lotSprigInst.setMatrixAt(i, dummy.matrix);

    const v = 0.84 + (i % 3) * 0.08;
    lotTreeCol.setRGB(0.18 * v, 0.48 * v, 0.23 * v);
    lotCanInst.setColorAt(i, lotTreeCol);
    lotSprigInst.setColorAt(i, lotTreeCol);
  });
  lotTrunkInst.instanceMatrix.needsUpdate = true;
  lotTrunkInst.computeBoundingSphere();
  lotCanInst.instanceMatrix.needsUpdate = true;
  if (lotCanInst.instanceColor) lotCanInst.instanceColor.needsUpdate = true;
  lotCanInst.computeBoundingSphere();
  lotSprigInst.instanceMatrix.needsUpdate = true;
  if (lotSprigInst.instanceColor) lotSprigInst.instanceColor.needsUpdate = true;
  lotSprigInst.computeBoundingSphere();
  root.add(lotTrunkInst, lotCanInst, lotSprigInst);

  // 3D. Twin-Head Parking Lot Floodlight Poles & Warm Night Pools
  const lotLampCoords: [number, number][] = [
    [-45.0, 62.6],
    [-25.5, 62.6],
    [25.6, 62.6],
    [42.8, 62.6],
    [-46.0, 56.2],
    [46.0, 56.2],
  ];
  const lotPoolTex = makeLightPoolTex(maxAniso);
  const lotPoolMat = new THREE.MeshBasicMaterial({
    map: lotPoolTex,
    color: 0xffcf78,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const lotPoolGeo = new THREE.PlaneGeometry(18.5, 18.5);
  lotPoolGeo.rotateX(-Math.PI / 2);

  for (const [lx, lz] of lotLampCoords) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 7.6, 7), ironMat);
    mast.position.set(lx, 3.8, lz);
    root.add(mast);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.16, 0.24), steelMat);
    bar.position.set(lx, 7.6, lz);
    root.add(bar);
    for (const sx of [-0.75, 0.75]) {
      const lamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.16, 0.38),
        new THREE.MeshBasicMaterial({ color: 0xffe8b2 })
      );
      lamp.position.set(lx + sx, 7.5, lz);
      root.add(lamp);
    }
    glow(root, lx, 7.5, lz, 6.2, gGold, true);

    const pool = new THREE.Mesh(lotPoolGeo, lotPoolMat);
    pool.position.set(lx, 0.18, lz);
    root.add(pool);
  }

  // Two real warm PBR PointLights bathing Lot A & Lot B parked vehicles and shade trees at night
  const lotALight = new THREE.PointLight(0xffc970, 22, 46, 0.7);
  lotALight.position.set(-34, 9.5, 68);
  root.add(lotALight);
  const lotBLight = new THREE.PointLight(0xffc970, 22, 48, 0.7);
  lotBLight.position.set(36, 9.5, 68);
  root.add(lotBLight);

  /* ==========================================================================
   *  4. DIVERSE PARKED VEHICLES (SCULPTED CARS, SPORTS, SUVs, PICKUPS, VANS,
   *     JEEPNEYS, TOUR BUSES, SECURITY PATROL SUV & MOTORCYCLES)
   * ========================================================================== */

  type ParkedKind =
    | 'sedan'
    | 'hatchback'
    | 'sports'
    | 'suv'
    | 'van'
    | 'pickup'
    | 'jeepney'
    | 'bus'
    | 'truck'
    | 'patrol';

  interface ParkedVehicleSpec {
    x: number;
    z: number;
    yaw: number;
    kind: ParkedKind;
    color: number;
  }

  const parkedList: ParkedVehicleSpec[] = [];
  const carPalette = [
    0xf0f2f5, 0xaab3bf, 0x26354d, 0x9e1f28, 0x2b3038, 0xcab072, 0x1d5b82, 0x285941, 0x5c2c38, 0xdce2e8,
  ];
  const jeepPalette = [0xe83b35, 0x1ca3d4, 0xf2b522, 0x28b86b, 0xcf388c];
  const busPalette = [0x1c5aa6, 0x8f1d28, 0x1c6b47, 0xd49b24];

  // ---- LOT A (West Guest Cars, Sports Coupes, SUVs, Vans, Pickups & PWD Priority Stalls) ----
  const lotANorthXs = [-54.5, -50.2, -46.0, -41.8, -37.5, -33.2, -29.0, -24.8, -16.2];
  const lotAKinds: ParkedKind[] = ['sedan', 'suv', 'hatchback', 'pickup', 'van', 'sports', 'suv', 'hatchback', 'suv'];
  lotANorthXs.forEach((px, idx) => {
    parkedList.push({
      x: px,
      z: 59.0 + (idx % 2) * 0.25,
      yaw: idx % 3 === 0 ? Math.PI : 0,
      kind: lotAKinds[idx % lotAKinds.length],
      color: lotAKinds[idx % lotAKinds.length] === 'sports' ? 0xd6242b : carPalette[(idx * 3) % carPalette.length],
    });
  });

  // Middle North-facing bank of Lot A (z = 65.2, leaving island gaps & open pedestrian crosswalk access at x = -22.0)
  const lotAMidXs = [-49.4, -45.2, -41.0, -30.5, -26.2];
  lotAMidXs.forEach((px, idx) => {
    parkedList.push({
      x: px,
      z: 65.2,
      yaw: 0,
      kind: (['suv', 'sedan', 'van', 'pickup', 'hatchback', 'sedan'] as ParkedKind[])[idx % 6],
      color: carPalette[(idx * 5 + 2) % carPalette.length],
    });
  });

  // South row of Lot A (z = 79.0)
  const lotASouthXs = [-54.2, -49.8, -45.4, -41.0, -36.6, -32.2, -27.8, -23.4, -19.0];
  lotASouthXs.forEach((px, idx) => {
    if (idx === 4) return; // Realistic open empty stall!
    const kind = (['sedan', 'pickup', 'suv', 'hatchback', 'van', 'sports', 'suv', 'hatchback', 'pickup'] as ParkedKind[])[idx];
    parkedList.push({
      x: px,
      z: 79.0 - (idx % 2) * 0.2,
      yaw: Math.PI + (idx % 3 - 1) * 0.04,
      kind,
      color: kind === 'sports' ? 0xf2b718 : carPalette[(idx * 2 + 4) % carPalette.length],
    });
  });

  // Official Tandang Mythos Security Patrol SUV parked prominently near the Main Guardhouse
  parkedList.push({
    x: -15.4,
    z: 72.4,
    yaw: Math.PI * 0.5,
    kind: 'patrol',
    color: 0xf4f7fb,
  });

  // ---- LOT B (East Guest Cars, Vans, 5 Jeepneys, 4 Tour Buses & Utility Truck) ----
  const lotBCarNorthXs = [25.4, 29.6, 38.6];
  lotBCarNorthXs.forEach((px, idx) => {
    parkedList.push({
      x: px,
      z: 65.2,
      yaw: idx % 2 === 0 ? 0 : Math.PI,
      kind: (['suv', 'sedan', 'van', 'pickup', 'hatchback'] as ParkedKind[])[idx % 5],
      color: carPalette[(idx * 4 + 1) % carPalette.length],
    });
  });

  const lotBCarSouthXs = [18.0, 22.4, 26.8, 31.2, 35.6, 40.0];
  lotBCarSouthXs.forEach((px, idx) => {
    if (idx === 2) return; // Realistic open stall
    const kind = (['sedan', 'van', 'suv', 'pickup', 'sports', 'suv'] as ParkedKind[])[idx];
    parkedList.push({
      x: px,
      z: 79.0,
      yaw: Math.PI,
      kind,
      color: kind === 'sports' ? 0x1678c2 : carPalette[(idx * 3 + 6) % carPalette.length],
    });
  });

  // Iconic Colorful Philippine Jeepneys & Tourist Shuttles in Lot B (z = 78.6 east half)
  for (let j = 0; j < 5; j++) {
    parkedList.push({
      x: 45.2 + j * 3.8,
      z: 78.4,
      yaw: Math.PI + 0.14,
      kind: 'jeepney',
      color: jeepPalette[j % jeepPalette.length],
    });
  }

  // 4 Full-Size Provincial Tour Buses parked diagonally in the East Tour Bus Bay (x = 46..60, z = 63.6)
  for (let b = 0; b < 4; b++) {
    parkedList.push({
      x: 46.8 + b * 4.4,
      z: 63.8,
      yaw: -0.22,
      kind: 'bus',
      color: busPalette[b % busPalette.length],
    });
  }

  // Park Utility & Supply Delivery Truck neatly aligned inside its Lot B north service stall
  parkedList.push({
    x: 34.4,
    z: 59.0,
    yaw: 0,
    kind: 'truck',
    color: 0x264b78,
  });

  // Bake all static parked cars, SUVs, jeepneys, buses, trucks, and motorcycles into
  // 5 world-space merged THREE.Meshes (slashing 72 draw calls -> 5 with 100% identical detail!)
  const vCount = parkedList.length;
  const wheelStopGeo = new THREE.BoxGeometry(1.75, 0.14, 0.2);
  const pStopInst = new THREE.InstancedMesh(wheelStopGeo, concreteMat, vCount);

  let patrolPos: THREE.Vector3 | null = null;
  const allParkedPlacements: StaticVehiclePlacement[] = [];

  parkedList.forEach((pv, i) => {
    const designKind: VehicleDesignKind = pv.kind === 'patrol' ? 'suv' : pv.kind;
    const dims = VEHICLE_DIMENSIONS[designKind];
    allParkedPlacements.push({
      kind: designKind,
      x: pv.x,
      y: 0.15,
      z: pv.z,
      yaw: pv.yaw,
      colorHex: pv.color,
    });

    const fwdX = Math.sin(pv.yaw);
    const fwdZ = Math.cos(pv.yaw);

    // Concrete wheel-stop curb ahead of vehicle
    dummy.position.set(pv.x + fwdX * (dims.len * 0.44), 0.21, pv.z + fwdZ * (dims.len * 0.44));
    dummy.rotation.set(0, pv.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pStopInst.setMatrixAt(i, dummy.matrix);

    if (pv.kind === 'patrol') {
      patrolPos = new THREE.Vector3(pv.x, 0.15 + dims.height + 0.08, pv.z);
    }
    collisionWorld.addOrientedBox(
      pv.x,
      0.15 + dims.height * 0.5,
      pv.z,
      dims.wid,
      dims.height,
      dims.len,
      pv.yaw,
      true
    );
  });

  pStopInst.instanceMatrix.needsUpdate = true;
  pStopInst.computeBoundingSphere();
  root.add(pStopInst);

  // Security Patrol SUV Rooftop Alternating Red-and-Blue LED Lightbar
  let patrolRedGlow: THREE.Sprite | null = null;
  let patrolBlueGlow: THREE.Sprite | null = null;
  if (patrolPos) {
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 1.1), ironMat);
    barBase.position.copy(patrolPos);
    root.add(barBase);
    patrolRedGlow = glow(root, patrolPos.x, patrolPos.y + 0.14, patrolPos.z - 0.36, 2.2, gFire, false);
    patrolBlueGlow = glow(root, patrolPos.x, patrolPos.y + 0.14, patrolPos.z + 0.36, 2.2, gCyan, false);
  }

  // 4B. 10 Sculpted Parked Motorcycles (Scooters, Sportbikes & Cruisers) in Covered Lot B Motorcycle Bay
  const motoColors = [0xd62828, 0x1d4e89, 0x22262e, 0xf2b705, 0xe8edf2, 0x2a9d8f, 0xe85a1c];
  const parkedMotoKinds: VehicleDesignKind[] = [
    'scooter',
    'sportbike',
    'scooter',
    'cruiser',
    'sportbike',
    'scooter',
    'cruiser',
    'scooter',
    'sportbike',
    'scooter',
  ];

  parkedMotoKinds.forEach((mk, m) => {
    allParkedPlacements.push({
      kind: mk,
      x: 16.6 + m * 1.08,
      y: 0.15,
      z: 58.6,
      yaw: 0.12 + ((m % 3) - 1) * 0.08,
      roll: 0.11, // Natural parked kickstand tilt
      colorHex: motoColors[m % motoColors.length],
    });
  });

  const bakedParkedGroup = buildBakedStaticVehicleGroup(allParkedPlacements, {
    lightsOn: false,
    includeRider: false,
  });
  root.add(bakedParkedGroup);

  collisionWorld.addBox(21.5, 0.7, 58.6, 10.6, 1.4, 1.9, true);

  return {
    markDynamic: () => {
      securityGuards.forEach((sg) => markDynamicSubtree(sg.group));
      boomPivots.forEach((bp) => markDynamicSubtree(bp));
      detectorLeds.forEach((l) => markDynamicSubtree(l));
      crosswalkBeaconGlows.forEach((g) => markDynamicSubtree(g));
      if (patrolRedGlow) markDynamicSubtree(patrolRedGlow);
      if (patrolBlueGlow) markDynamicSubtree(patrolBlueGlow);
    },
    update: (t: number, dt: number, eco: boolean) => {
      const safeDt = dt > 0.0005 ? Math.min(dt, 0.06) : 0.016;
      // 1. Natural everyday animations for all 8 Uniformed Security Guards
      //    (breathing, subtle weight shifts, elbow-articulated gestures with calm observant pauses)
      for (let i = 0; i < securityGuards.length; i++) {
        const sg = securityGuards[i];
        const ph = t + sg.phase;
        const breath = Math.sin(ph * 1.85);
        const shift = Math.sin(ph * 0.58);

        let targetTorsoX = 0.015 + breath * 0.015;
        let targetTorsoY = shift * 0.06;
        let targetTorsoZ = shift * 0.02;
        let targetHeadY = Math.sin(ph * 0.65) * 0.28 + Math.sin(ph * 0.27) * 0.1;
        let targetHeadX = 0.02 + Math.sin(ph * 0.45) * 0.05;

        let targetRArmX = -0.08 + breath * 0.02;
        let targetRArmZ = 0.07;
        let targetRElbowX = -0.26;

        let targetLArmX = -0.08 - breath * 0.02;
        let targetLArmZ = -0.07;
        let targetLElbowX = -0.24;

        if (sg.duty === 'wand') {
          // Bag-inspection metal-detector wand sweep interleaved with attentive rest pauses
          const active = evaluateStaffDutyPulse(t, sg.phase * 1.4, 7.2, 0.52);
          const sweep = Math.sin(ph * 2.35);
          targetTorsoX += active * 0.09;
          targetTorsoY += active * sweep * 0.12;
          targetHeadX = 0.04 + active * 0.16;
          targetHeadY = (1 - active) * targetHeadY + active * sweep * 0.18;

          targetRArmX = -0.18 - active * (0.58 - Math.cos(ph * 2.35) * 0.08);
          targetRArmZ = 0.08 + active * (0.14 + sweep * 0.28);
          targetRElbowX = -0.34 - active * (0.46 - Math.abs(sweep) * 0.12);

          targetLArmX = -0.16 - active * 0.14;
          targetLElbowX = -0.32 - active * 0.22;
        } else if (sg.duty === 'wave') {
          // Courteous welcoming beckon guiding guests through security lanes, then resting at ready
          const active = evaluateStaffDutyPulse(t, sg.phase * 1.8, 6.8, 0.46);
          const beckon = Math.sin(ph * 2.9);
          targetTorsoY += active * 0.1;
          targetHeadX = -0.02 + active * Math.sin(ph * 2.1) * 0.05;
          targetHeadY = (1 - active) * targetHeadY + active * 0.12;

          targetRArmX = -0.14 - active * (0.52 + beckon * 0.24);
          targetRArmZ = 0.08 + active * (0.16 + beckon * 0.08);
          targetRElbowX = -0.26 - active * (0.72 + beckon * 0.26);

          // Left hand holds clipboard steadily near hip/chest
          targetLArmX = -0.32;
          targetLArmZ = -0.06;
          targetLElbowX = -0.68;
        } else if (sg.duty === 'traffic') {
          // Crisp everyday traffic-baton marshaling cycles toward Lot A & Lot B with observant breaks
          const active = evaluateStaffDutyPulse(t, sg.phase * 1.2, 6.2, 0.62);
          const marshal = Math.sin(ph * 3.0);
          targetTorsoY += active * (0.12 + marshal * 0.08);
          targetTorsoZ += active * marshal * 0.03;

          targetRArmX = -0.24 - active * (0.96 + marshal * 0.44);
          targetRArmZ = 0.1 + active * (0.2 + Math.cos(ph * 3.0) * 0.18);
          targetRElbowX = -0.32 - active * (0.42 - marshal * 0.24);

          targetLArmX = -0.18 - active * 0.28;
          targetLArmZ = -0.08 - active * 0.1;
          targetLElbowX = -0.34 - active * 0.36;
        } else {
          // Attentive South Exit guard consulting clipboard & giving polite nods to departing guests
          const check = evaluateStaffDutyPulse(t, sg.phase * 1.5, 8.0, 0.42);
          targetHeadX = 0.03 + check * 0.22;
          targetHeadY = (1 - check) * targetHeadY - check * 0.14;
          targetTorsoX += check * 0.04;

          targetLArmX = -0.34 - check * 0.28;
          targetLArmZ = -0.06;
          targetLElbowX = -0.66 - check * 0.38;

          targetRArmX = -0.14 - check * (0.36 + Math.sin(ph * 3.2) * 0.08);
          targetRArmZ = 0.08 - check * 0.14;
          targetRElbowX = -0.26 - check * (0.68 + Math.sin(ph * 3.2) * 0.12);
        }

        sg.upperBody.rotation.x = dampValue(sg.upperBody.rotation.x, targetTorsoX, 6.0, safeDt);
        sg.upperBody.rotation.y = dampValue(sg.upperBody.rotation.y, targetTorsoY, 5.5, safeDt);
        sg.upperBody.rotation.z = dampValue(sg.upperBody.rotation.z, targetTorsoZ, 5.5, safeDt);

        sg.head.rotation.y = dampValue(sg.head.rotation.y, targetHeadY, 6.0, safeDt);
        sg.head.rotation.x = dampValue(sg.head.rotation.x, targetHeadX, 6.0, safeDt);

        sg.rightArm.rotation.x = dampValue(sg.rightArm.rotation.x, targetRArmX, 7.5, safeDt);
        sg.rightArm.rotation.z = dampValue(sg.rightArm.rotation.z, targetRArmZ, 7.5, safeDt);
        sg.rightElbow.rotation.x = dampValue(sg.rightElbow.rotation.x, targetRElbowX, 8.0, safeDt);

        sg.leftArm.rotation.x = dampValue(sg.leftArm.rotation.x, targetLArmX, 7.0, safeDt);
        sg.leftArm.rotation.z = dampValue(sg.leftArm.rotation.z, targetLArmZ, 7.0, safeDt);
        sg.leftElbow.rotation.x = dampValue(sg.leftElbow.rotation.x, targetLElbowX, 7.5, safeDt);
      }

      // 2. Smooth periodic open/close cycle on Incoming Parkway Boom Barrier Arm
      if (boomPivots.length >= 2) {
        const cycle = (t * 0.14) % 1;
        // Opens smoothly for 45% of cycle, rests horizontally for 55%
        const lift =
          cycle < 0.12
            ? cycle / 0.12
            : cycle < 0.48
              ? 1
              : cycle < 0.62
                ? 1 - (cycle - 0.48) / 0.14
                : 0;
        const smoothLift = lift * lift * (3 - 2 * lift);
        boomPivots[0].rotation.z = -smoothLift * 1.28; // West incoming lane barrier lifts gracefully
        boomPivots[1].rotation.z = 0.12 + Math.sin(t * 0.3) * 0.04; // East lane mostly down/controlled
      }

      // 3. Subtle alternating Red/Blue LED flash on Security Patrol SUV
      if (patrolRedGlow && patrolBlueGlow) {
        if (eco) {
          patrolRedGlow.scale.set(1.2, 1.2, 1);
          patrolBlueGlow.scale.set(1.2, 1.2, 1);
        } else {
          const alt = Math.sin(t * 6.5) > 0;
          patrolRedGlow.scale.set(alt ? 2.8 : 0.7, alt ? 2.8 : 0.7, 1);
          patrolBlueGlow.scale.set(alt ? 0.7 : 2.8, alt ? 0.7 : 2.8, 1);
        }
      }

      // 4. Gentle alternating amber pulse on Entrance Plaza & Driveway PED XING beacons
      if (crosswalkBeaconGlows.length > 0) {
        for (let i = 0; i < crosswalkBeaconGlows.length; i++) {
          const sp = crosswalkBeaconGlows[i];
          if (eco) {
            sp.scale.set(1.4, 1.4, 1);
          } else {
            const pulse = 1.15 + 0.95 * (0.5 + 0.5 * Math.sin(t * 3.8 + (i % 2) * Math.PI));
            sp.scale.set(pulse, pulse, 1);
          }
        }
      }
    },
  };
}
