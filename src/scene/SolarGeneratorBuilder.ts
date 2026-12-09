import * as THREE from 'three';
import { ParkCollisionWorld } from './CollisionSystem';
import { markDynamicSubtree } from './SceneOptimizer';

/* ============================================================================
 *  TANDANG MYTHOS SOLAR BACKUP POWER & MICROGRID INFRASTRUCTURE BUILDER
 * ============================================================================
 *  Wisely placed across 3 synergistic, non-intrusive theme-park locations so
 *  blackouts never halt safety lighting, Klinika medical power, or ride evac:
 *
 *  1. Main Back-of-House Solar Microgrid & BESS Compound (SE Service Yard: x=52, z=41.5)
 *     - Tucked behind Klinika ng Babaylan & the East Perimeter Fence, right above
 *       Lot B service access — zero obstruction of mythical guest sightlines,
 *       full southern sun exposure (15° tilt tuned for San Pedro, Laguna ~14.35°N).
 *     - 2 rows of ground-mounted bifacial monocrystalline solar tracking tables,
 *       2 containerized LiFePO4 Battery Energy Storage System (BESS) units,
 *       central Hybrid Inverter + Step-Up Transformer + Automatic Transfer Switch,
 *       and an acoustic-canopy standby backup generator for multi-day typhoons.
 *
 *  2. Dual-Purpose Solar Parking Canopies (Lot A South & Lot B South Car Rows)
 *     - Converts sun-baked asphalt parking rows into clean power generators while
 *       shading guest vehicles, without consuming a single m² of park greenery.
 *     - Columns sit cleanly behind wheel stops outside driving aisles; 3.15m clear
 *       headroom keeps SUVs, vans, and pickups completely unobstructed.
 *
 *  3. West Thrill Zone Standby Solar UPS Station (NW Back-of-House: x=-56.5, z=-34.0)
 *     - Localized solar-charged emergency ride-evacuation & brake-release battery
 *       substation tucked behind the Bakunawa backdrop ridge.
 * ========================================================================== */

export interface SolarGeneratorBuildOptions {
  scene: THREE.Scene;
  collisionWorld: ParkCollisionWorld;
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
  maxAniso: number;
}

export interface SolarGeneratorRuntime {
  update: (t: number, dt: number, eco: boolean) => void;
  markDynamic: () => void;
}

/** Exclusions exported so perimeter forest trees never grow inside or shade solar compounds. */
export const SOLAR_EXCLUSIONS: [number, number, number][] = [
  [52.0, 41.5, 14.5], // Main SE Back-of-House Solar Microgrid & BESS Compound
  [-56.5, -34.0, 9.5], // NW Back-of-House Thrill Zone Emergency Solar UPS Station
];

interface SolarMaterialPalette {
  solarCellMat: THREE.MeshPhysicalMaterial;
  solarBackMat: THREE.MeshStandardMaterial;
  aluFrameMat: THREE.MeshStandardMaterial;
  galvSteelMat: THREE.MeshStandardMaterial;
  darkSteelMat: THREE.MeshStandardMaterial;
  concreteMat: THREE.MeshStandardMaterial;
  gravelMat: THREE.MeshStandardMaterial;
  bessBodyMat: THREE.MeshStandardMaterial;
  bessMaroonMat: THREE.MeshStandardMaterial;
  bessGoldMat: THREE.MeshStandardMaterial;
  hazardMat: THREE.MeshStandardMaterial;
  copperBusMat: THREE.MeshStandardMaterial;
  conduitOrangeMat: THREE.MeshStandardMaterial;
  ledGreenMat: THREE.MeshStandardMaterial;
  ledAmberMat: THREE.MeshStandardMaterial;
  underCanopyLedMat: THREE.MeshStandardMaterial;
  fenceMeshMat: THREE.MeshStandardMaterial;
}

let cachedSolarPalette: SolarMaterialPalette | null = null;

function makeCanvasTex(
  w: number,
  h: number,
  maxAniso: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  isColor = true
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function getSolarPalette(maxAniso: number): SolarMaterialPalette {
  if (cachedSolarPalette) return cachedSolarPalette;

  // 1. Monocrystalline Photovoltaic Solar Cell Grid (Deep Indigo-Cobalt Silicon + Silver Busbars)
  const cellAlbedo = makeCanvasTex(512, 512, maxAniso, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#0a1d3d');
    grad.addColorStop(0.5, '#102c58');
    grad.addColorStop(1, '#081834');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const cols = 6;
    const rows = 10;
    const cw = w / cols;
    const rh = h / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x0 = c * cw;
        const y0 = r * rh;
        const shade = ((r * 7 + c * 13) % 5) * 3;
        ctx.fillStyle = `rgb(${11 + shade}, ${34 + shade * 2}, ${74 + shade * 3})`;
        ctx.fillRect(x0 + 2, y0 + 2, cw - 4, rh - 4);

        // Chamfered monocrystalline wafer corners (signature white diamond grid dots)
        ctx.fillStyle = '#c8d6e8';
        const ch = 4.5;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + ch, y0);
        ctx.lineTo(x0, y0 + ch);
        ctx.closePath();
        ctx.fill();

        // Fine silver micro-fingers across cell
        ctx.strokeStyle = 'rgba(182, 206, 236, 0.22)';
        ctx.lineWidth = 1;
        for (let fy = y0 + 7; fy < y0 + rh - 4; fy += 8) {
          ctx.beginPath();
          ctx.moveTo(x0 + 3, fy);
          ctx.lineTo(x0 + cw - 3, fy);
          ctx.stroke();
        }

        // Twin vertical silver busbars per wafer
        ctx.fillStyle = 'rgba(204, 220, 240, 0.56)';
        ctx.fillRect(x0 + cw * 0.31, y0 + 2, 1.5, rh - 4);
        ctx.fillRect(x0 + cw * 0.69, y0 + 2, 1.5, rh - 4);
      }
    }

    // Crisp aluminum module divider lines
    ctx.strokeStyle = '#9aa8b8';
    ctx.lineWidth = 5;
    ctx.strokeRect(2.5, 2.5, w - 5, h - 5);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 0);
    ctx.lineTo(w * 0.5, h);
    ctx.stroke();
  });

  const cellBump = makeCanvasTex(
    256,
    256,
    maxAniso,
    (ctx, w, h) => {
      ctx.fillStyle = '#868686';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#484848';
      ctx.lineWidth = 2;
      const cols = 6;
      const rows = 10;
      for (let c = 0; c <= cols; c++) {
        ctx.beginPath();
        ctx.moveTo((c / cols) * w, 0);
        ctx.lineTo((c / cols) * w, h);
        ctx.stroke();
      }
      for (let r = 0; r <= rows; r++) {
        ctx.beginPath();
        ctx.moveTo(0, (r / rows) * h);
        ctx.lineTo(w, (r / rows) * h);
        ctx.stroke();
      }
    },
    false
  );

  // 2. Industrial Yellow-Black Hazard Stripe Texture
  const hazardTex = makeCanvasTex(256, 64, maxAniso, (ctx, w, h) => {
    ctx.fillStyle = '#e8b620';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1b1d22';
    for (let x = -h; x < w + h; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 18, h);
      ctx.lineTo(x + 18 + h * 0.6, 0);
      ctx.lineTo(x + h * 0.6, 0);
      ctx.closePath();
      ctx.fill();
    }
  });
  hazardTex.repeat.set(4, 1);

  // 3. Crushed Gravel Yard Pad Texture
  const gravelTex = makeCanvasTex(256, 256, maxAniso, (ctx, w, h) => {
    ctx.fillStyle = '#4b5058';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3200; i++) {
      const rx = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
      const ry = Math.abs(Math.sin(i * 78.233) * 23421.631) % 1;
      const shade = 54 + ((i * 29) % 48);
      ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 4})`;
      ctx.fillRect(rx * w, ry * h, 3, 2);
    }
  });
  gravelTex.repeat.set(6, 5);

  // 4. Chain-link Diamond Security Fence Alpha/Color Pattern
  const fenceTex = makeCanvasTex(128, 128, maxAniso, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#7e8a98';
    ctx.lineWidth = 3.2;
    const step = 24;
    for (let i = -h; i < w + h; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + h, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
    }
  });
  fenceTex.repeat.set(8, 2);

  // 5. Brushed Concrete Pad Texture
  const concreteTex = makeCanvasTex(256, 256, maxAniso, (ctx, w, h) => {
    ctx.fillStyle = '#8b9096';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(58,62,68,0.34)';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    for (let i = 0; i < 1600; i++) {
      const rx = Math.abs(Math.sin(i * 45.123) * 19283.1) % 1;
      const ry = Math.abs(Math.sin(i * 91.771) * 81723.7) % 1;
      const v = 122 + ((i * 19) % 28);
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 3},0.35)`;
      ctx.fillRect(rx * w, ry * h, 2, 2);
    }
  });
  concreteTex.repeat.set(3, 3);

  cachedSolarPalette = {
    solarCellMat: new THREE.MeshPhysicalMaterial({
      map: cellAlbedo,
      bumpMap: cellBump,
      bumpScale: 0.015,
      color: 0xffffff,
      roughness: 0.16,
      metalness: 0.34,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.25,
    }),
    solarBackMat: new THREE.MeshStandardMaterial({
      color: 0xd8dde4,
      roughness: 0.72,
      metalness: 0.12,
    }),
    aluFrameMat: new THREE.MeshStandardMaterial({
      color: 0xc2ccd6,
      roughness: 0.34,
      metalness: 0.82,
    }),
    galvSteelMat: new THREE.MeshStandardMaterial({
      color: 0x6f7b88,
      roughness: 0.44,
      metalness: 0.76,
    }),
    darkSteelMat: new THREE.MeshStandardMaterial({
      color: 0x2a313c,
      roughness: 0.48,
      metalness: 0.7,
    }),
    concreteMat: new THREE.MeshStandardMaterial({
      map: concreteTex,
      color: 0xc8ccd0,
      roughness: 0.9,
      metalness: 0.04,
    }),
    gravelMat: new THREE.MeshStandardMaterial({
      map: gravelTex,
      color: 0x9aa0a8,
      roughness: 0.95,
      metalness: 0.02,
    }),
    bessBodyMat: new THREE.MeshStandardMaterial({
      color: 0xe7eaee,
      roughness: 0.56,
      metalness: 0.22,
    }),
    bessMaroonMat: new THREE.MeshStandardMaterial({
      color: 0x6c1828,
      roughness: 0.5,
      metalness: 0.24,
    }),
    bessGoldMat: new THREE.MeshStandardMaterial({
      color: 0xd4ad42,
      roughness: 0.3,
      metalness: 0.85,
    }),
    hazardMat: new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.45,
      metalness: 0.14,
    }),
    copperBusMat: new THREE.MeshStandardMaterial({
      color: 0xc5753d,
      roughness: 0.28,
      metalness: 0.9,
    }),
    conduitOrangeMat: new THREE.MeshStandardMaterial({
      color: 0xd96b1f,
      roughness: 0.42,
      metalness: 0.2,
    }),
    ledGreenMat: new THREE.MeshStandardMaterial({
      color: 0x22e88a,
      emissive: 0x16c770,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    }),
    ledAmberMat: new THREE.MeshStandardMaterial({
      color: 0xffc648,
      emissive: 0xe69f1a,
      emissiveIntensity: 1.2,
      roughness: 0.25,
    }),
    underCanopyLedMat: new THREE.MeshStandardMaterial({
      color: 0xfff3d4,
      emissive: 0xffe4a8,
      emissiveIntensity: 1.35,
      roughness: 0.2,
    }),
    fenceMeshMat: new THREE.MeshStandardMaterial({
      map: fenceTex,
      transparent: true,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
      roughness: 0.5,
      metalness: 0.72,
    }),
  };

  return cachedSolarPalette;
}

function makeSolarSignTexture(
  title: string,
  subtitle: string,
  accent: string,
  maxAniso: number,
  aspect = 4.4
): THREE.CanvasTexture {
  const clampedAspect = Math.max(3.5, Math.min(7.5, aspect));
  const ch = 224;
  const cw = Math.round(ch * clampedAspect);
  return makeCanvasTex(cw, ch, maxAniso, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#3a0e1a');
    grad.addColorStop(1, '#1d0912');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 9;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    // Sunburst emblem left & right
    for (const cx of [66, w - 66]) {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(cx, h * 0.5, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3.5;
      for (let r = 0; r < 8; r++) {
        const a = (r / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 23, h * 0.5 + Math.sin(a) * 23);
        ctx.lineTo(cx + Math.cos(a) * 34, h * 0.5 + Math.sin(a) * 34);
        ctx.stroke();
      }
    }

    const availW = w - 224;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    let titleSize = 58;
    while (titleSize > 34) {
      ctx.font = `bold ${titleSize}px sans-serif`;
      if (ctx.measureText(title).width <= availW) break;
      titleSize -= 2;
    }
    ctx.fillStyle = '#fff5dc';
    ctx.fillText(title, w * 0.5, h * 0.37, availW);

    let subSize = 31;
    while (subSize > 20) {
      ctx.font = `600 ${subSize}px sans-serif`;
      if (ctx.measureText(subtitle).width <= availW) break;
      subSize -= 2;
    }
    ctx.fillStyle = accent;
    ctx.fillText(subtitle, w * 0.5, h * 0.72, availW);
  });
}

/**
 * Builds a ground-mounted dual-row photovoltaic solar array table tilted south (+Z) at 15°.
 * Composite 7-part industrial assembly: concrete piers, galvanized H-piles, torque tube,
 * support purlins, aluminum panel frame, tempered monocrystalline glass cells, & junction box.
 */
function buildGroundSolarTable(
  pal: SolarMaterialPalette,
  panelCountX: number,
  tableDepth = 2.45
): THREE.Group {
  const g = new THREE.Group();
  const panelW = 1.18;
  const gap = 0.06;
  const totalW = panelCountX * panelW + (panelCountX - 1) * gap;
  const tilt = (15 * Math.PI) / 180; // Optimal 15° south tilt for San Pedro, Laguna (~14.35°N)
  const pivotY = 1.48;

  // Support steel H-piles + concrete footings
  const postCount = Math.max(2, Math.ceil(panelCountX / 2));
  for (let i = 0; i < postCount; i++) {
    const px =
      postCount === 1
        ? 0
        : -totalW * 0.38 + (i / (postCount - 1)) * totalW * 0.76;

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.42), pal.concreteMat);
    foot.position.set(px, 0.12, 0);
    foot.receiveShadow = true;
    g.add(foot);

    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, pivotY, 0.14), pal.galvSteelMat);
    post.position.set(px, pivotY * 0.5, 0);
    post.castShadow = true;
    g.add(post);

    // Angled knee strut linking post shaft cleanly to underside of forward solar rail
    const railZ = tableDepth * 0.32 * Math.cos(tilt);
    const railY = pivotY + 0.08 - 0.05 * Math.cos(tilt) - tableDepth * 0.32 * Math.sin(tilt);
    const bStart = new THREE.Vector3(px, Math.max(0.32, pivotY - 0.62), 0);
    const bEnd = new THREE.Vector3(px, railY, railZ);
    const bDir = new THREE.Vector3().subVectors(bEnd, bStart);
    const brace = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, bDir.length(), 0.08),
      pal.galvSteelMat
    );
    brace.position.lerpVectors(bStart, bEnd, 0.5);
    brace.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), bDir.normalize());
    g.add(brace);
  }

  // Horizontal galvanized steel torque tube
  const torque = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.065, totalW + 0.22, 8),
    pal.galvSteelMat
  );
  torque.rotation.z = Math.PI / 2;
  torque.position.set(0, pivotY, 0);
  g.add(torque);

  // Tilted PV Array Deck
  const tiltGrp = new THREE.Group();
  tiltGrp.position.set(0, pivotY + 0.08, 0);
  tiltGrp.rotation.x = tilt; // Faces South (+Z) and upward (+Y)

  // Under-frame rails
  for (const rz of [-tableDepth * 0.32, tableDepth * 0.32]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(totalW + 0.12, 0.07, 0.08), pal.aluFrameMat);
    rail.position.set(0, -0.05, rz);
    tiltGrp.add(rail);
  }

  // Individual framed solar modules
  for (let p = 0; p < panelCountX; p++) {
    const mx = -totalW * 0.5 + panelW * 0.5 + p * (panelW + gap);
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(panelW, 0.055, tableDepth),
      pal.aluFrameMat
    );
    frame.position.set(mx, 0, 0);
    frame.castShadow = true;
    frame.receiveShadow = true;
    tiltGrp.add(frame);

    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(panelW - 0.06, tableDepth - 0.06),
      pal.solarCellMat
    );
    glass.rotation.x = -Math.PI / 2;
    glass.position.set(mx, 0.031, 0);
    tiltGrp.add(glass);

    // White backsheet underside
    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(panelW - 0.08, tableDepth - 0.08),
      pal.solarBackMat
    );
    back.rotation.x = Math.PI / 2;
    back.position.set(mx, -0.031, 0);
    tiltGrp.add(back);
  }

  // Rear DC combiner junction box
  const jBox = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 0.2), pal.bessBodyMat);
  jBox.position.set(0, -0.22, -0.35);
  tiltGrp.add(jBox);

  g.add(tiltGrp);
  return g;
}

/**
 * Builds a containerized LiFePO4 Battery Energy Storage System (BESS) unit
 * with HVAC vents, heritage-matched maroon/gold accent stripe, static charge bar,
 * and spinning cooling fan rotor.
 */
function buildBessContainer(
  pal: SolarMaterialPalette,
  fanRotors: THREE.Object3D[],
  scaleW = 4.6,
  scaleD = 1.95
): THREE.Group {
  const g = new THREE.Group();
  const h = 2.45;

  // Concrete equipment plinth
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(scaleW + 0.35, 0.22, scaleD + 0.35),
    pal.concreteMat
  );
  plinth.position.y = 0.11;
  plinth.receiveShadow = true;
  g.add(plinth);

  // Main insulated white-steel battery enclosure
  const body = new THREE.Mesh(new THREE.BoxGeometry(scaleW, h, scaleD), pal.bessBodyMat);
  body.position.y = 0.22 + h * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Tandang Mythos maroon + gold upper architectural band (ties utility hardware to park palette)
  const maroonBand = new THREE.Mesh(
    new THREE.BoxGeometry(scaleW + 0.03, 0.32, scaleD + 0.03),
    pal.bessMaroonMat
  );
  maroonBand.position.y = 0.22 + h - 0.24;
  g.add(maroonBand);

  const goldTrim = new THREE.Mesh(
    new THREE.BoxGeometry(scaleW + 0.05, 0.07, scaleD + 0.05),
    pal.bessGoldMat
  );
  goldTrim.position.y = 0.22 + h - 0.43;
  g.add(goldTrim);

  // Double maintenance door seams & chrome handles along front (+Z)
  const doorCount = Math.max(2, Math.round(scaleW / 1.4));
  for (let i = 0; i < doorCount; i++) {
    const dx = -scaleW * 0.34 + (i / Math.max(1, doorCount - 1)) * (scaleW * 0.68);
    const recess = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.55, 0.05), pal.galvSteelMat);
    recess.position.set(dx, 1.15, scaleD * 0.5 + 0.01);
    g.add(recess);

    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.46, 0.05), pal.bessBodyMat);
    doorPanel.position.set(dx, 1.15, scaleD * 0.5 + 0.03);
    g.add(doorPanel);

    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.08), pal.darkSteelMat);
    handle.position.set(dx + 0.3, 1.15, scaleD * 0.5 + 0.06);
    g.add(handle);
  }

  // Static 4-segment green/gold charge-state status bar (no blinking clutter)
  for (let s = 0; s < 4; s++) {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.09, 0.05),
      s < 3 ? pal.ledGreenMat : pal.ledAmberMat
    );
    bar.position.set(-scaleW * 0.34 + s * 0.24, 2.04, scaleD * 0.5 + 0.04);
    g.add(bar);
  }

  // Roof HVAC chiller hood + animated cooling fan
  const hood = new THREE.Mesh(
    new THREE.BoxGeometry(scaleW * 0.42, 0.38, scaleD * 0.68),
    pal.galvSteelMat
  );
  hood.position.set(scaleW * 0.16, 0.22 + h + 0.19, 0);
  hood.castShadow = true;
  g.add(hood);

  const shroud = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.44, 0.14, 14),
    pal.darkSteelMat
  );
  shroud.position.set(scaleW * 0.16, 0.22 + h + 0.42, 0);
  g.add(shroud);

  const rotor = new THREE.Group();
  rotor.position.set(scaleW * 0.16, 0.22 + h + 0.46, 0);
  for (let b = 0; b < 4; b++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.03, 0.13), pal.aluFrameMat);
    blade.rotation.y = (b / 4) * Math.PI;
    blade.rotation.x = 0.22;
    rotor.add(blade);
  }
  g.add(rotor);
  fanRotors.push(rotor);

  // Armored orange DC feeder conduit exiting side into underground trench
  const conduitCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-scaleW * 0.5, 0.62, 0),
    new THREE.Vector3(-scaleW * 0.5 - 0.35, 0.56, 0),
    new THREE.Vector3(-scaleW * 0.5 - 0.42, 0.08, 0),
  ]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(conduitCurve, 10, 0.055, 8, false), pal.conduitOrangeMat));

  return g;
}

/**
 * Builds the Hybrid Solar Inverter, Step-Up Transformer & Automatic Transfer Switch (ATS) Skid.
 */
function buildInverterTransformerSkid(pal: SolarMaterialPalette): THREE.Group {
  const g = new THREE.Group();

  // Raised concrete pad with yellow-black safety curb
  const pad = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.22, 2.2), pal.concreteMat);
  pad.position.y = 0.11;
  pad.receiveShadow = true;
  g.add(pad);

  const curb = new THREE.Mesh(new THREE.BoxGeometry(4.32, 0.09, 2.32), pal.hazardMat);
  curb.position.y = 0.05;
  g.add(curb);

  // Left: Hybrid Bidirectional Solar Inverter Cabinet
  const inv = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.88, 1.15), pal.bessBodyMat);
  inv.position.set(-1.12, 1.16, 0);
  inv.castShadow = true;
  g.add(inv);

  const invScreen = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.04), pal.darkSteelMat);
  invScreen.position.set(-1.12, 1.54, 0.58);
  g.add(invScreen);

  const invGlow = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.02), pal.ledGreenMat);
  invGlow.position.set(-1.12, 1.54, 0.6);
  g.add(invGlow);

  // Center: Automatic Transfer Switch (ATS) Breaker Cabinet (auto-switches on grid blackout)
  const ats = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.72, 1.0), pal.bessMaroonMat);
  ats.position.set(0.18, 1.08, 0);
  ats.castShadow = true;
  g.add(ats);

  const atsTrim = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 1.04), pal.bessGoldMat);
  atsTrim.position.set(0.18, 1.84, 0);
  g.add(atsTrim);

  // Right: Oil-Cooled Step-Up Transformer with ribbed cooling radiator fins & ceramic HV bushings
  const xfrm = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.48, 1.1), pal.galvSteelMat);
  xfrm.position.set(1.36, 0.96, 0);
  xfrm.castShadow = true;
  g.add(xfrm);

  for (let f = -3; f <= 3; f++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.16, 1.32), pal.darkSteelMat);
    fin.position.set(1.36 + f * 0.14, 0.96, 0);
    g.add(fin);
  }

  for (let b = -1; b <= 1; b++) {
    const bushing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.07, 0.44, 8),
      pal.copperBusMat
    );
    bushing.position.set(1.36 + b * 0.28, 1.9, 0);
    g.add(bushing);
  }

  // Overhead armored busway + vertical ATS riser conduit linking Inverter -> ATS -> Transformer
  const busway = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.12, 0.16), pal.conduitOrangeMat);
  busway.position.set(0.12, 2.08, 0);
  g.add(busway);
  const atsRiser = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.14), pal.conduitOrangeMat);
  atsRiser.position.set(0.02, 1.98, 0);
  g.add(atsRiser);

  return g;
}

/**
 * Builds an acoustic-canopy auxiliary backup generator unit paired with the solar BESS
 * (provides multi-day typhoon blackout redundancy for safety lighting & ride recovery).
 */
function buildAcousticBackupGenerator(
  pal: SolarMaterialPalette,
  fanRotors: THREE.Object3D[]
): THREE.Group {
  const g = new THREE.Group();

  // Spill-containment steel bund base
  const bund = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.28, 1.68), pal.darkSteelMat);
  bund.position.y = 0.14;
  bund.receiveShadow = true;
  g.add(bund);

  // Sound-attenuated weatherproof generator housing (park maroon + slate roof)
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.35, 1.62, 1.46), pal.bessMaroonMat);
  canopy.position.y = 0.28 + 0.81;
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  g.add(canopy);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.14, 1.56), pal.galvSteelMat);
  roof.position.y = 1.96;
  g.add(roof);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.39, 0.1, 1.5), pal.bessGoldMat);
  stripe.position.y = 1.72;
  g.add(stripe);

  // Front radiator intake grille + spinning fan behind slats
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.05, 1.02), pal.darkSteelMat);
  grille.position.set(1.69, 1.08, 0);
  g.add(grille);

  const fan = new THREE.Group();
  fan.position.set(1.74, 1.08, 0);
  fan.rotation.z = Math.PI / 2;
  for (let b = 0; b < 3; b++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.03, 0.11), pal.aluFrameMat);
    blade.rotation.y = (b / 3) * Math.PI;
    fan.add(blade);
  }
  g.add(fan);
  fanRotors.push(fan);

  // Stainless steel vertical muffler & angled rain cap
  const muffler = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.92, 10),
    pal.aluFrameMat
  );
  muffler.position.set(-0.9, 2.44, 0.25);
  muffler.castShadow = true;
  g.add(muffler);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.05, 10), pal.darkSteelMat);
  cap.position.set(-0.9, 2.93, 0.25);
  cap.rotation.z = 0.24;
  g.add(cap);

  return g;
}

/**
 * Builds a perimeter security chain-link fence around a back-of-house utility compound,
 * leaving a service gate opening on the south (+Z) or east edge, plus safety bollards.
 */
function buildCompoundFence(
  parent: THREE.Group,
  pal: SolarMaterialPalette,
  halfW: number,
  halfD: number,
  gateWidth = 3.2
): void {
  const fenceH = 2.25;
  const addWall = (x1: number, z1: number, x2: number, z2: number) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) return;
    const yaw = Math.atan2(dx, dz);

    const seg = new THREE.Group();
    seg.position.set((x1 + x2) * 0.5, 0, (z1 + z2) * 0.5);
    seg.rotation.y = yaw;

    // Low concrete security kick-wall
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, len), pal.concreteMat);
    base.position.y = 0.14;
    seg.add(base);

    // Chain-link mesh panel
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(len, fenceH - 0.34), pal.fenceMeshMat);
    mesh.rotation.y = Math.PI / 2;
    mesh.position.y = 0.28 + (fenceH - 0.34) * 0.5;
    seg.add(mesh);

    // Top & mid galvanized rail
    for (const ry of [fenceH, fenceH * 0.52]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, len), pal.galvSteelMat);
      rail.position.y = ry;
      seg.add(rail);
    }

    // Steel fence posts every ~3.2m
    const posts = Math.max(2, Math.round(len / 3.2));
    for (let i = 0; i <= posts; i++) {
      const pz = -len * 0.5 + (i / posts) * len;
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.05, fenceH + 0.08, 6),
        pal.galvSteelMat
      );
      post.position.set(0, (fenceH + 0.08) * 0.5, pz);
      seg.add(post);
    }
    parent.add(seg);
  };

  // North, West, East full walls
  addWall(-halfW, -halfD, halfW, -halfD);
  addWall(-halfW, -halfD, -halfW, halfD);
  addWall(halfW, -halfD, halfW, halfD);

  // South wall split around double maintenance gate
  addWall(-halfW, halfD, -gateWidth * 0.5, halfD);
  addWall(gateWidth * 0.5, halfD, halfW, halfD);

  // Yellow safety bollards guarding gate pillars
  for (const sx of [-gateWidth * 0.5 - 0.35, gateWidth * 0.5 + 0.35]) {
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.95, 8), pal.hazardMat);
    bollard.position.set(sx, 0.48, halfD + 0.42);
    parent.add(bollard);
  }
}

/**
 * Builds an elevated dual-purpose Solar Parking Carport Canopy spanning guest parking stalls.
 * Cantilever steel columns sit cleanly at the rear curb edge (z = +depth*0.44) outside driving
 * aisles, providing 3.15m vehicle headroom while generating clean solar power and cooling shade.
 */
function buildSolarParkingCarport(
  pal: SolarMaterialPalette,
  collisionWorld: ParkCollisionWorld,
  cx: number,
  cz: number,
  width: number,
  depth: number,
  maxAniso: number
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);

  const clearH = 3.22;
  const tilt = (9 * Math.PI) / 180; // Gentle 9° south slope for rain runoff & optimal sun harvest
  const colZ = depth * 0.49; // Columns tucked cleanly behind all car/pickup bumpers along rear curb
  const bayCount = Math.max(3, Math.round(width / 6.0));
  const rafterYAtCol = clearH + 0.14 - colZ * Math.tan(tilt);
  const colTopY = rafterYAtCol - 0.04;
  const colH = colTopY - 0.15;

  for (let i = 0; i <= bayCount; i++) {
    const px = -width * 0.46 + (i / bayCount) * (width * 0.92);

    // Concrete protective pier base + yellow bumper band
    const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.72, 10), pal.concreteMat);
    pier.position.set(px, 0.36, colZ);
    pier.castShadow = true;
    g.add(pier);

    const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.24, 10), pal.hazardMat);
    guard.position.set(px, 0.58, colZ);
    g.add(guard);

    // Heavy galvanized H-column terminating cleanly into the underside of the sloped cantilever rafter
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.22, colH, 0.26), pal.darkSteelMat);
    col.position.set(px, 0.15 + colH * 0.5, colZ);
    col.castShadow = true;
    g.add(col);

    // Swept cantilever steel rafter beam spanning over parked cars
    const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, depth + 0.4), pal.galvSteelMat);
    rafter.position.set(px, clearH + 0.14, 0);
    rafter.rotation.x = tilt;
    rafter.castShadow = true;
    g.add(rafter);

    // Exact diagonal knee brace anchored from column shaft up to rafter underside (zero floating or roof poke)
    const braceStart = new THREE.Vector3(px, colTopY - 1.05, colZ);
    const braceEndZ = colZ - 1.35;
    const braceEnd = new THREE.Vector3(px, clearH + 0.06 - braceEndZ * Math.tan(tilt), braceEndZ);
    const braceVec = new THREE.Vector3().subVectors(braceEnd, braceStart);
    const brace = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, braceVec.length(), 0.12),
      pal.galvSteelMat
    );
    brace.position.lerpVectors(braceStart, braceEnd, 0.5);
    brace.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), braceVec.normalize());
    g.add(brace);

    // Solid column collision so walking players smoothly step around support columns
    collisionWorld.addCylinder(cx + px, cz + colZ, 0.34, 0, colTopY, true);
  }

  // Tilted continuous solar roof assembly
  const roofGrp = new THREE.Group();
  roofGrp.position.set(0, clearH + 0.28, 0);
  roofGrp.rotation.x = tilt;

  // Longitudinal steel purlins
  for (const pz of [-depth * 0.38, 0, depth * 0.38]) {
    const purlin = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 0.1, 0.12), pal.aluFrameMat);
    purlin.position.set(0, -0.05, pz);
    roofGrp.add(purlin);
  }

  // Brushed aluminum perimeter fascia + heritage gold trim strip
  const deckFrame = new THREE.Mesh(new THREE.BoxGeometry(width + 0.4, 0.09, depth + 0.4), pal.aluFrameMat);
  deckFrame.castShadow = true;
  deckFrame.receiveShadow = true;
  roofGrp.add(deckFrame);

  const goldFascia = new THREE.Mesh(new THREE.BoxGeometry(width + 0.44, 0.08, 0.08), pal.bessGoldMat);
  goldFascia.position.set(0, 0, -depth * 0.5 - 0.21);
  roofGrp.add(goldFascia);

  // Tiled monocrystalline solar panel array across the canopy roof
  const panelMatCloned = pal.solarCellMat.clone();
  if (panelMatCloned.map) {
    panelMatCloned.map = panelMatCloned.map.clone();
    panelMatCloned.map.repeat.set(Math.max(4, Math.round(width / 3.0)), 2);
    panelMatCloned.map.needsUpdate = true;
  }
  const solarTop = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.1, depth + 0.1), panelMatCloned);
  solarTop.rotation.x = -Math.PI / 2;
  solarTop.position.y = 0.052;
  roofGrp.add(solarTop);

  // Clean underside white soffit + warm LED strip lighting over guest parking stalls
  const soffit = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), pal.solarBackMat);
  soffit.rotation.x = Math.PI / 2;
  soffit.position.y = -0.052;
  roofGrp.add(soffit);

  const stripCount = Math.max(3, Math.floor(width / 6.5));
  for (let s = 0; s < stripCount; s++) {
    const sx = -width * 0.38 + (s / Math.max(1, stripCount - 1)) * (width * 0.76);
    const led = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.04, 0.14), pal.underCanopyLedMat);
    led.position.set(sx, -0.08, -0.35);
    roofGrp.add(led);
  }

  g.add(roofGrp);

  // Compact column-mounted Solar String Inverter & Grid-Tie Metering Box on east-end column
  const invX = width * 0.46;
  const invBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.74, 0.28), pal.bessBodyMat);
  invBox.position.set(invX, 1.65, colZ + 0.24);
  g.add(invBox);
  const invLed = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.03), pal.ledGreenMat);
  invLed.position.set(invX, 1.88, colZ + 0.39);
  g.add(invLed);

  // Clean architectural double-sided fascia plaque mounted onto the front roof edge with aluminum backing & struts
  const plaqueTex = makeSolarSignTexture(
    'SOLAR SHADE CANOPY',
    'CLEAN MICROGRID · BACKUP POWER ARRAY',
    '#f2cc66',
    maxAniso,
    4.6 / 0.7
  );
  const frontEdgeY = clearH + 0.28 + (depth * 0.5 + 0.2) * Math.sin(tilt);
  const frontEdgeZ = -(depth * 0.5 + 0.2) * Math.cos(tilt);
  const plaqueBack = new THREE.Mesh(new THREE.BoxGeometry(4.72, 0.78, 0.1), pal.darkSteelMat);
  plaqueBack.position.set(0, frontEdgeY + 0.42, frontEdgeZ - 0.04);
  g.add(plaqueBack);
  for (const bx of [-1.8, 1.8]) {
    const brk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.14), pal.aluFrameMat);
    brk.position.set(bx, frontEdgeY + 0.04, frontEdgeZ - 0.01);
    g.add(brk);
  }
  const plaqueMat = new THREE.MeshStandardMaterial({
    map: plaqueTex,
    emissive: 0xffffff,
    emissiveMap: plaqueTex,
    emissiveIntensity: 0.52,
    roughness: 0.42,
  });
  for (const side of [-1, 1]) {
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.7), plaqueMat);
    if (side < 0) plaque.rotation.y = Math.PI;
    plaque.position.set(0, frontEdgeY + 0.42, frontEdgeZ - 0.04 + side * 0.056);
    g.add(plaque);
  }

  return g;
}

/* ============================================================================
 *  MAIN BUILDER ENTRY POINT
 * ========================================================================== */

export function buildSolarGenerators(opts: SolarGeneratorBuildOptions): SolarGeneratorRuntime {
  const { scene, collisionWorld, groundY, glow, gGold, gEmer, maxAniso } = opts;
  const pal = getSolarPalette(maxAniso);
  const root = new THREE.Group();
  root.name = 'TandangSolarMicrogridInfrastructure';
  const fanRotors: THREE.Object3D[] = [];

  /* --------------------------------------------------------------------------
   *  1. MAIN BACK-OF-HOUSE SOLAR MICROGRID & BATTERY STORAGE COMPOUND
   *     Southeast Service Yard (x = 52.0, z = 41.5), clear of all rides & paths
   *     Directly behind Klinika ng Babaylan & north of Lot B service apron
   * ------------------------------------------------------------------------ */
  const mainX = 52.0;
  const mainZ = 41.5;
  const mainY = groundY(mainX, mainZ);
  const mainW = 18.0;
  const mainD = 13.0;

  const mainYard = new THREE.Group();
  mainYard.position.set(mainX, mainY, mainZ);

  // Deeply skirted gravel drainage pad so edges never float over sloped perimeter terrain
  const mainPad = new THREE.Mesh(new THREE.BoxGeometry(mainW, 1.36, mainD), pal.gravelMat);
  mainPad.position.y = -0.52;
  mainPad.receiveShadow = true;
  mainYard.add(mainPad);

  // Concrete service walkway strip along central equipment corridor
  const serviceWalk = new THREE.Mesh(new THREE.BoxGeometry(mainW - 1.2, 0.18, 2.2), pal.concreteMat);
  serviceWalk.position.set(0, 0.09, 0.6);
  serviceWalk.receiveShadow = true;
  mainYard.add(serviceWalk);

  // 2 High-Yield Ground-Mounted Solar Tracking Arrays along the sunlit south half (z = +3.35)
  const arrayLeft = buildGroundSolarTable(pal, 5, 2.5);
  arrayLeft.position.set(-4.35, 0.16, 3.35);
  mainYard.add(arrayLeft);

  const arrayRight = buildGroundSolarTable(pal, 5, 2.5);
  arrayRight.position.set(4.35, 0.16, 3.35);
  mainYard.add(arrayRight);

  // 2 Containerized LiFePO4 Battery Energy Storage Systems (BESS) along the north half (z = -3.85)
  const bess1 = buildBessContainer(pal, fanRotors, 4.8, 2.0);
  bess1.position.set(-5.4, 0.16, -3.85);
  mainYard.add(bess1);

  const bess2 = buildBessContainer(pal, fanRotors, 4.8, 2.0);
  bess2.position.set(0.0, 0.16, -3.85);
  mainYard.add(bess2);

  // Acoustic-Canopy Standby Backup Generator (typhoon/multi-day blackout redundancy) at NE corner
  const genSet = buildAcousticBackupGenerator(pal, fanRotors);
  genSet.position.set(5.85, 0.16, -3.85);
  mainYard.add(genSet);

  // Central Hybrid Inverter, ATS & Step-Up Transformer Skid (middle west-center bay)
  const inverterSkid = buildInverterTransformerSkid(pal);
  inverterSkid.position.set(-4.8, 0.16, -0.55);
  mainYard.add(inverterSkid);

  // Underground feeder concrete cable trench connecting Inverter Skid toward Klinika & Park Grid (-X)
  const trench = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.19, 0.56), pal.darkSteelMat);
  trench.position.set(-6.9, 0.095, 0.6);
  mainYard.add(trench);

  // Perimeter Security Chain-Link Fence + Double Maintenance Gate + Safety Bollards
  buildCompoundFence(mainYard, pal, mainW * 0.5 - 0.15, mainD * 0.5 - 0.15, 3.4);

  // Official Heritage-Matched Microgrid Signboard above the south service gate
  const mainSignTex = makeSolarSignTexture(
    'SOLAR BACKUP MICROGRID',
    'BESS BATTERY BANK · BLACKOUT RESERVE POWER',
    '#f2cc66',
    maxAniso,
    4.6 / 1.05
  );
  const signGantry = new THREE.Group();
  signGantry.position.set(0, 0, mainD * 0.5 - 0.15);
  for (const sx of [-1.85, 1.85]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.86, 8), pal.darkSteelMat);
    post.position.set(sx, 1.43, 0);
    signGantry.add(post);
  }
  const mainSignFaceMat = new THREE.MeshStandardMaterial({
    map: mainSignTex,
    emissive: 0xffffff,
    emissiveMap: mainSignTex,
    emissiveIntensity: 0.56,
    roughness: 0.42,
  });
  const mainSign = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.05, 0.22), [
    pal.darkSteelMat,
    pal.darkSteelMat,
    pal.darkSteelMat,
    pal.darkSteelMat,
    mainSignFaceMat,
    mainSignFaceMat,
  ]);
  mainSign.position.set(0, 3.35, 0);
  signGantry.add(mainSign);
  mainYard.add(signGantry);

  // Twin perimeter safety security lamps (warm architectural floodlights for night technicians)
  for (const [lx, lz] of [
    [-mainW * 0.44, -mainD * 0.44],
    [mainW * 0.44, mainD * 0.44],
  ]) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 5.2, 7), pal.darkSteelMat);
    mast.position.set(lx, 2.6, lz);
    mainYard.add(mast);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.28), pal.underCanopyLedMat);
    head.position.set(lx, 5.2, lz);
    mainYard.add(head);
    glow(mainYard, lx, 5.15, lz, 4.2, gGold, true);
  }
  glow(mainYard, -4.8, 2.4, -0.55, 2.2, gEmer, true);

  root.add(mainYard);
  // Register solid collision perimeter for the fenced high-voltage compound
  collisionWorld.addBox(mainX, mainY + 1.4, mainZ, mainW, 2.8, mainD, true);

  /* --------------------------------------------------------------------------
   *  2. DUAL-PURPOSE SOLAR PARKING CANOPIES (LOT A SOUTH & LOT B SOUTH)
   *     Verified 100% clear of all tree islands, floodlights, aisles & buses
   * ------------------------------------------------------------------------ */
  const lotACanopy = buildSolarParkingCarport(pal, collisionWorld, -36.6, 79.2, 35.6, 5.4, maxAniso);
  root.add(lotACanopy);

  const lotBCanopy = buildSolarParkingCarport(pal, collisionWorld, 29.0, 79.2, 23.6, 5.4, maxAniso);
  root.add(lotBCanopy);

  /* --------------------------------------------------------------------------
   *  3. WEST THRILL ZONE STANDBY SOLAR UPS STATION (NW BACK-OF-HOUSE)
   *     Tucked behind Bakunawa backdrop ridge (x = -56.5, z = -34.0)
   *     Provides instant battery ride-evacuation & brake power during outages
   * ------------------------------------------------------------------------ */
  const nwX = -56.5;
  const nwZ = -34.0;
  const nwY = groundY(nwX, nwZ);
  const nwW = 10.4;
  const nwD = 8.2;

  const nwYard = new THREE.Group();
  nwYard.position.set(nwX, nwY, nwZ);

  const nwPad = new THREE.Mesh(new THREE.BoxGeometry(nwW, 1.36, nwD), pal.gravelMat);
  nwPad.position.y = -0.52;
  nwPad.receiveShadow = true;
  nwYard.add(nwPad);

  // Twin south-facing solar tables
  const nwSolar = buildGroundSolarTable(pal, 6, 2.25);
  nwSolar.position.set(0, 0.16, 1.75);
  nwYard.add(nwSolar);

  // Compact Thrill-Zone Ride Evacuation BESS + ATS UPS cabinet
  const nwBess = buildBessContainer(pal, fanRotors, 3.6, 1.75);
  nwBess.position.set(-2.15, 0.16, -2.05);
  nwYard.add(nwBess);

  const nwInverter = buildInverterTransformerSkid(pal);
  nwInverter.scale.set(0.84, 0.9, 0.84);
  nwInverter.position.set(2.25, 0.16, -2.05);
  nwYard.add(nwInverter);

  buildCompoundFence(nwYard, pal, nwW * 0.5 - 0.15, nwD * 0.5 - 0.15, 2.6);

  // Compact signage mounted solidly on twin steel gantry posts framing the service gate
  for (const sx of [-1.48, 1.48]) {
    const gPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.38, 6), pal.darkSteelMat);
    gPost.position.set(sx, 1.19, nwD * 0.5 - 0.15);
    nwYard.add(gPost);
  }
  const nwSignTex = makeSolarSignTexture(
    'THRILL ZONE SOLAR UPS',
    'EMERGENCY RIDE EVAC & BACKUP POWER',
    '#74e8c4',
    maxAniso,
    3.6 / 0.82
  );
  const nwSignFaceMat = new THREE.MeshStandardMaterial({
    map: nwSignTex,
    emissive: 0xffffff,
    emissiveMap: nwSignTex,
    emissiveIntensity: 0.54,
    roughness: 0.42,
  });
  const nwSign = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.82, 0.18), [
    pal.darkSteelMat,
    pal.darkSteelMat,
    pal.darkSteelMat,
    pal.darkSteelMat,
    nwSignFaceMat,
    nwSignFaceMat,
  ]);
  nwSign.position.set(0, 2.75, nwD * 0.5 - 0.15);
  nwYard.add(nwSign);

  const nwLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 4.6, 7), pal.darkSteelMat);
  nwLamp.position.set(nwW * 0.42, 2.3, -nwD * 0.42);
  nwYard.add(nwLamp);
  glow(nwYard, nwW * 0.42, 4.6, -nwD * 0.42, 3.6, gGold, true);
  glow(nwYard, 2.25, 2.1, -2.05, 1.8, gEmer, true);

  root.add(nwYard);
  collisionWorld.addBox(nwX, nwY + 1.4, nwZ, nwW, 2.8, nwD, true);

  scene.add(root);

  return {
    markDynamic: () => {
      fanRotors.forEach((f) => markDynamicSubtree(f));
    },
    update: (_t: number, dt: number, eco: boolean) => {
      if (eco) return;
      const step = Math.min(Math.max(dt, 0.001), 0.05) * 4.2;
      for (let i = 0; i < fanRotors.length; i++) {
        fanRotors[i].rotation.y += step * (i % 2 === 0 ? 1 : -1.15);
      }
    },
  };
}

export function resetSolarGeneratorCaches(): void {
  cachedSolarPalette = null;
}
