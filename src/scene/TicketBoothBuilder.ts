import * as THREE from 'three';
import { markDynamicSubtree } from './SceneOptimizer';
import { ParkCollisionWorld } from './CollisionSystem';
import { getDetailedHumanGeometries } from './RealisticHumanBuilder';

export interface TicketBoothMaterials {
  stM: THREE.MeshStandardMaterial;
  plinthM: THREE.MeshStandardMaterial;
  timberM: THREE.MeshStandardMaterial;
  marM: THREE.MeshStandardMaterial;
  gdM: THREE.MeshStandardMaterial;
  obM: THREE.MeshStandardMaterial;
  wlM: THREE.MeshStandardMaterial;
  cobbleM: THREE.MeshStandardMaterial;
  curbM: THREE.MeshStandardMaterial;
  gGold: THREE.SpriteMaterial;
  gEmer: THREE.SpriteMaterial;
  addRoofFinial: (parent: THREE.Object3D, x: number, y: number, z: number, scale?: number) => void;
  addGlow: (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    scale: number,
    mat?: THREE.SpriteMaterial,
    optional?: boolean
  ) => THREE.Sprite;
}

export interface TicketBoothRuntime {
  group: THREE.Group;
  clickTargets: THREE.Object3D[];
  setHovered: (kioskIndex: -1 | 0 | 1) => void;
  triggerTurnstile: (laneIndex: number, isPlayer?: boolean) => void;
  triggerCashierPay: (kioskIndex: 0 | 1) => void;
  triggerPlayerGateUnlock: () => void;
  update: (t: number, dt: number) => void;
  setEco: (eco: boolean) => void;
}

interface TurnstileLaneState {
  rotor: THREE.Group;
  angle: number;
  targetAngle: number;
  lampMat: THREE.MeshStandardMaterial;
  lampHalo: THREE.Sprite;
  lampHaloMat: THREE.SpriteMaterial;
  flashTimer: number;
}

interface CashierAnimState {
  group: THREE.Group;
  upperBody: THREE.Group;
  head: THREE.Object3D;
  rightArm: THREE.Object3D;
  rightElbow: THREE.Object3D;
  leftArm: THREE.Object3D;
  leftElbow: THREE.Object3D;
  ticketProp: THREE.Mesh;
  baseYaw: number;
  payTimer: number;
  phase: number;
}

function makeCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createKioskSignTexture(windowLabel: string): THREE.CanvasTexture | null {
  return makeCanvasTexture(512, 160, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#5a1021');
    bg.addColorStop(0.5, '#3d0915');
    bg.addColorStop(1, '#26050d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#e6c25b';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.strokeStyle = 'rgba(255,232,165,0.65)';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 48px Cinzel, Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TAKILYA · TICKETS', w / 2, 66);

    ctx.fillStyle = '#f3d072';
    ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`${windowLabel}  ·  PAY TO ENTER`, w / 2, 118);
  });
}

function createRateBoardTexture(): THREE.CanvasTexture | null {
  return makeCanvasTexture(320, 420, (ctx, w, h) => {
    ctx.fillStyle = '#250911';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.strokeStyle = 'rgba(255,228,150,0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, w - 40, h - 40);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe6a3';
    ctx.font = 'bold 26px Cinzel, Georgia, serif';
    ctx.fillText('PARK PASSES', w / 2, 58);

    ctx.fillStyle = '#d4af37';
    ctx.fillRect(46, 78, w - 92, 2);

    const rows: [string, string, string][] = [
      ['DAY PASS', '₱450', 'All 5 Mythical Rides'],
      ['BARKADA 4-PACK', '₱1,550', 'Group of 4 + Agimat'],
      ['VIP GINTONG SUSI', '₱850', 'Express Boarding'],
    ];
    rows.forEach(([title, price, sub], idx) => {
      const y = 128 + idx * 82;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff5dc';
      ctx.font = 'bold 18px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(title, 36, y);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffd275';
      ctx.font = 'bold 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(price, w - 36, y);

      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,235,195,0.72)';
      ctx.font = '500 13px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(sub, 36, y + 23);

      if (idx < rows.length - 1) {
        ctx.fillStyle = 'rgba(212,175,55,0.25)';
        ctx.fillRect(36, y + 42, w - 72, 1);
      }
    });

    ctx.textAlign = 'center';
    ctx.fillStyle = '#9ef5d2';
    ctx.font = 'bold 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('CASH · GCASH · MAYA · CARD', w / 2, 378);
  });
}

function createWindowGlassTexture(): THREE.CanvasTexture | null {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(255,244,210,0.42)');
    grad.addColorStop(0.55, 'rgba(255,236,184,0.16)');
    grad.addColorStop(1, 'rgba(255,245,215,0.34)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle brass transom muntin bars at top of teller glass
    ctx.strokeStyle = 'rgba(212,175,55,0.75)';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.beginPath();
    ctx.moveTo(0, h * 0.28);
    ctx.lineTo(w, h * 0.28);
    ctx.moveTo(w * 0.33, 0);
    ctx.lineTo(w * 0.33, h * 0.28);
    ctx.moveTo(w * 0.67, 0);
    ctx.lineTo(w * 0.67, h * 0.28);
    ctx.stroke();

    // Small semicircular speak-through acoustic grille cutout mark
    ctx.strokeStyle = 'rgba(235,200,104,0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.62, 24, 0, Math.PI * 2);
    ctx.stroke();
  });
}

/**
 * Builds the Twin Bahay-na-Bato Ticket Booth Plaza (Takilya ng San Pedro)
 * positioned at z = 54.5 directly before the Tarangkahan ng San Pedro Welcome Arch (z = 44).
 * Includes twin illuminated kiosks, uniformed cashiers, 4 spinning brass turnstiles,
 * velvet-rope stanchion queue lanes, rate boards, and raycastable click hitboxes.
 */
export function buildTicketBoothPlaza(
  mats: TicketBoothMaterials,
  collisionWorld: ParkCollisionWorld
): TicketBoothRuntime {
  const root = new THREE.Group();
  root.name = 'TakilyaTicketPlaza';

  const clickTargets: THREE.Object3D[] = [];
  const turnstiles: TurnstileLaneState[] = [];
  const cashiers: CashierAnimState[] = [];
  const windowGlowMats: THREE.MeshStandardMaterial[] = [];
  const ecoDecor: THREE.Object3D[] = [];

  // -------------------------------------------------------------------------
  // 1. EXPANDED COBBLESTONE TICKET FORECOURT & INLAID GOLD ENTRY AISLES
  // -------------------------------------------------------------------------
  const plazaBase = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.14, 15.6), mats.cobbleM);
  plazaBase.position.set(0, 0.05, 56.2);
  plazaBase.receiveShadow = true;
  root.add(plazaBase);

  // Decorative stone curbs framing the west, east, and south forecourt borders
  for (const sx of [-1, 1]) {
    const sideCurb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 15.8), mats.curbM);
    sideCurb.position.set(sx * 9.7, 0.09, 56.2);
    root.add(sideCurb);
  }
  const southCurbLeft = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.22, 0.28), mats.curbM);
  southCurbLeft.position.set(-6.9, 0.09, 64.05);
  root.add(southCurbLeft);
  const southCurbRight = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.22, 0.28), mats.curbM);
  southCurbRight.position.set(6.9, 0.09, 64.05);
  root.add(southCurbRight);

  // Subtle inlaid antique-gold entry aisle strips marking the 4 turnstile walkways
  const laneXs = [-2.55, -0.85, 0.85, 2.55];
  const aisleStripMat = new THREE.MeshStandardMaterial({
    color: 0xd9b552,
    emissive: 0x5c4212,
    emissiveIntensity: 0.22,
    roughness: 0.42,
    metalness: 0.55,
  });
  laneXs.forEach((lx) => {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.025, 4.4), aisleStripMat);
    strip.position.set(lx, 0.125, 53.0);
    strip.receiveShadow = true;
    root.add(strip);
  });

  // -------------------------------------------------------------------------
  // 2. TWIN BAHAY-NA-BATO TICKET KIOSKS (WEST x=-5.6, EAST x=+5.6, z=55.2)
  // -------------------------------------------------------------------------
  const rateTex = createRateBoardTexture();
  const rateMat = new THREE.MeshStandardMaterial({
    map: rateTex,
    emissiveMap: rateTex,
    emissive: 0xffe4aa,
    emissiveIntensity: 0.52,
    roughness: 0.38,
  });

  const glassTex = createWindowGlassTexture();
  const glassMat = new THREE.MeshPhysicalMaterial({
    map: glassTex,
    color: 0xfff5db,
    emissive: 0xffd57c,
    emissiveIntensity: 0.3,
    transparent: true,
    opacity: 0.56,
    roughness: 0.07,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    reflectivity: 0.96,
    envMapIntensity: 1.85,
    depthWrite: false,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xe6c15a,
    emissive: 0x6b4d12,
    emissiveIntensity: 0.26,
    metalness: 0.82,
    roughness: 0.24,
  });

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xdca57c, roughness: 0.65 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0x6b1426, roughness: 0.48 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1b1512, roughness: 0.82 });
  const goldenTicketMat = new THREE.MeshStandardMaterial({
    color: 0xffe07d,
    emissive: 0xffb830,
    emissiveIntensity: 0.85,
    roughness: 0.28,
    metalness: 0.45,
  });

  const kioskXs = [-5.6, 5.6];
  const kioskZ = 55.2;

  kioskXs.forEach((kx, kIdx) => {
    const side = kx < 0 ? -1 : 1;
    const kg = new THREE.Group();
    kg.position.set(kx, 0.12, kioskZ);

    // Register solid-body collision box for booth footprint so camera/agents never clip inside
    collisionWorld.addBox(kx, 2.6, kioskZ, 3.56, 5.2, 3.36, true);

    // Stepped adobe stone foundation plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.75, 0.32, 3.25), mats.plinthM);
    plinth.position.y = 0.16;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    kg.add(plinth);

    // Lower Bahay-na-Bato masonry counter base (wainscot)
    const baseWall = new THREE.Mesh(new THREE.BoxGeometry(3.32, 1.06, 2.86), mats.stM);
    baseWall.position.y = 0.85;
    baseWall.castShadow = true;
    baseWall.receiveShadow = true;
    kg.add(baseWall);

    // Royal Maroon & Gold recessed front/side heritage wainscot panels
    const frontPanel = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.66, 0.08), mats.marM);
    frontPanel.position.set(0, 0.84, 1.44);
    kg.add(frontPanel);
    const frontTrim = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.08, 0.12), mats.gdM);
    frontTrim.position.set(0, 1.2, 1.44);
    kg.add(frontTrim);

    // Dark narra wood projecting teller counter ledges (South main window + Inner turnstile-side window)
    const southCounter = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.11, 0.54), mats.timberM);
    southCounter.position.set(0, 1.38, 1.56);
    southCounter.castShadow = true;
    kg.add(southCounter);

    const dealTray = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.03, 0.28), brassMat);
    dealTray.position.set(0, 1.45, 1.62);
    kg.add(dealTray);

    const sideCounter = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 2.05), mats.timberM);
    sideCounter.position.set(-side * 1.76, 1.38, 0);
    kg.add(sideCounter);

    const sideDealTray = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.56), brassMat);
    sideDealTray.position.set(-side * 1.82, 1.45, 0);
    kg.add(sideDealTray);

    // 4 Corner stucco & timber pilasters framing open illuminated teller windows
    for (const px of [-1.46, 1.46]) {
      for (const pz of [-1.24, 1.24]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.66, 0.36), mats.wlM);
        pil.position.set(px, 2.2, pz);
        pil.castShadow = true;
        kg.add(pil);

        const pilBand = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.42), mats.gdM);
        pilBand.position.set(px, 2.94, pz);
        kg.add(pilBand);
      }
    }

    // Solid rear & outer stucco walls leaving South & Inner sides wide open with glass windows
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(2.85, 1.66, 0.22), mats.wlM);
    backWall.position.set(0, 2.2, -1.24);
    kg.add(backWall);

    const outerWall = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.66, 2.38), mats.wlM);
    outerWall.position.set(side * 1.46, 2.2, 0);
    kg.add(outerWall);

    // Warm backlit interior glow ceiling & soft interior lamp
    const winGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfff5d6,
      emissive: 0xffcf70,
      emissiveIntensity: 1.05,
      roughness: 0.35,
    });
    windowGlowMats.push(winGlowMat);

    const ceilingGlow = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 2.15), winGlowMat);
    ceilingGlow.rotation.x = Math.PI / 2;
    ceilingGlow.position.set(0, 2.94, 0);
    kg.add(ceilingGlow);

    const interiorBackGlow = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 1.35), winGlowMat);
    interiorBackGlow.position.set(0, 2.18, -1.11);
    kg.add(interiorBackGlow);

    // Small brass cash register & golden ticket dispenser on interior desk
    const regBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.34), brassMat);
    regBox.position.set(side * 0.62, 1.52, 0.72);
    kg.add(regBox);

    // Glass teller window panes (South front + Inner side)
    const southGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.54, 1.46), glassMat);
    southGlass.position.set(0, 2.18, 1.34);
    kg.add(southGlass);

    const sideGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.12, 1.46), glassMat);
    sideGlass.rotation.y = -side * (Math.PI / 2);
    sideGlass.position.set(-side * 1.58, 2.18, 0);
    kg.add(sideGlass);

    // Upper dark timber frieze & gilded eaves cornice
    const frieze = new THREE.Mesh(new THREE.BoxGeometry(3.66, 0.36, 3.16), mats.timberM);
    frieze.position.y = 3.18;
    kg.add(frieze);

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(3.86, 0.12, 3.36), mats.gdM);
    cornice.position.y = 3.4;
    kg.add(cornice);

    // Sculpted 2-tier Hipped Royal-Maroon Bahay-na-Bato Pagoda Roof + Gold Roof Finial
    const lowerRoofGeo = new THREE.ConeGeometry(Math.SQRT1_2, 0.92, 4);
    lowerRoofGeo.rotateY(Math.PI / 4);
    const lowerRoof = new THREE.Mesh(lowerRoofGeo, mats.marM);
    lowerRoof.scale.set(4.12, 1.0, 3.62);
    lowerRoof.position.y = 3.46 + 0.46;
    lowerRoof.castShadow = true;
    kg.add(lowerRoof);

    const roofCollar = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.12, 1.36), mats.gdM);
    roofCollar.position.y = 4.38;
    kg.add(roofCollar);

    const upperRoofGeo = new THREE.ConeGeometry(Math.SQRT1_2, 0.62, 4);
    upperRoofGeo.rotateY(Math.PI / 4);
    const upperRoof = new THREE.Mesh(upperRoofGeo, mats.marM);
    upperRoof.scale.set(1.68, 1.0, 1.48);
    upperRoof.position.y = 4.44 + 0.31;
    kg.add(upperRoof);

    mats.addRoofFinial(kg, 0, 5.05, 0, 0.78);

    // Illuminated Overhead "TAKILYA · TICKETS" Signboard facing South approaching crowd
    const signTex = createKioskSignTexture(kIdx === 0 ? 'WINDOW 1' : 'WINDOW 2');
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: 0xffe4a0,
      emissiveIntensity: 0.78,
      roughness: 0.35,
    });
    const signBack = new THREE.Mesh(new THREE.BoxGeometry(3.16, 0.88, 0.14), mats.timberM);
    signBack.position.set(0, 3.55, 1.72);
    kg.add(signBack);

    const signFace = new THREE.Mesh(new THREE.PlaneGeometry(3.02, 0.78), signMat);
    signFace.position.set(0, 3.55, 1.8);
    kg.add(signFace);

    // Hanging Warm Capiz Corner Lanterns beneath South Eaves
    for (const lx of [-1.52, 1.52]) {
      const lan = new THREE.Group();
      lan.position.set(lx, 3.16, 1.62);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.28, 5), brassMat);
      cord.position.y = -0.14;
      lan.add(cord);
      const globe = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 1), mats.obM);
      globe.position.y = -0.34;
      lan.add(globe);
      const halo = mats.addGlow(lan, 0, -0.34, 0, 1.8, mats.gGold, true);
      ecoDecor.push(halo);
      kg.add(lan);
    }

    // Standing Philippine Peso Rate Board Easel beside outer south corner of kiosk
    const easel = new THREE.Group();
    easel.position.set(side * 2.38, 0, 1.48);
    easel.rotation.y = -side * 0.22;

    const ePost = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.14, 1.9, 7), mats.timberM);
    ePost.position.y = 0.95;
    easel.add(ePost);
    const eFrame = new THREE.Mesh(new THREE.BoxGeometry(1.16, 1.48, 0.1), mats.gdM);
    eFrame.position.set(0, 1.48, 0.04);
    easel.add(eFrame);
    const eFace = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 1.36), rateMat);
    eFace.position.set(0, 1.48, 0.1);
    easel.add(eFace);
    kg.add(easel);
    collisionWorld.addCylinder(kx + side * 2.38, kioskZ + 1.48, 0.56, 0, 2.1, true);

    // -----------------------------------------------------------------------
    // 2B. ANIMATED UNIFORMED PARK CASHIER INSIDE EACH BOOTH (SCULPTED 3D RIG)
    // -----------------------------------------------------------------------
    const hGeo = getDetailedHumanGeometries();
    const cGroup = new THREE.Group();
    cGroup.position.set(0, 0.44, 0.18);
    const baseYaw = -side * 0.28; // Gently angled toward South & Inner teller windows
    cGroup.rotation.y = baseYaw;

    // Articulated upperBody spine pivot so cashier breathes and leans gently toward teller window
    const cUpperBody = new THREE.Group();
    cUpperBody.position.set(0, 0.56, 0);
    cGroup.add(cUpperBody);

    const cTorso = new THREE.Mesh(hGeo.torso, vestMat);
    cTorso.position.y = 0;
    cUpperBody.add(cTorso);

    const cCollar = new THREE.Mesh(hGeo.collar, brassMat);
    cCollar.position.set(0, 0.535, 0.002);
    cUpperBody.add(cCollar);

    // Antique-gold ceremonial sash across cashier vest
    const cSash = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.022, 6, 14), brassMat);
    cSash.rotation.x = Math.PI / 2;
    cSash.rotation.y = 0.52;
    cSash.scale.set(1.05, 0.72, 1.0);
    cSash.position.set(0, 0.32, 0.01);
    cUpperBody.add(cSash);

    const cHead = new THREE.Group();
    cHead.position.set(0, 0.715, 0.006);
    const headBall = new THREE.Mesh(hGeo.head, skinMat);
    cHead.add(headBall);
    const hairCap = new THREE.Mesh(kIdx % 2 === 0 ? hGeo.hairFull : hGeo.hairShort, hairMat);
    cHead.add(hairCap);
    // Subtle eyes
    const eyeGeo = new THREE.SphereGeometry(0.013, 6, 5);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x161218 });
    for (const sx of [-0.036, 0.036]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(sx, 0.014, 0.098);
      cHead.add(eye);
    }
    // Uniform royal-maroon pillbox attendant cap with gold trim
    const hatBase = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.124, 0.085, 12), vestMat);
    hatBase.position.set(0, 0.13, -0.006);
    cHead.add(hatBase);
    const hatTrim = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.014, 6, 14), brassMat);
    hatTrim.rotation.x = Math.PI / 2;
    hatTrim.position.set(0, 0.102, -0.006);
    cHead.add(hatTrim);
    cUpperBody.add(cHead);

    const makeCashierArm = (ax: number) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(ax * 0.196, 0.465, 0.01);
      const upper = new THREE.Mesh(hGeo.upperArm, vestMat);
      shoulder.add(upper);
      const elbow = new THREE.Group();
      elbow.position.set(0, -0.268, 0);
      elbow.rotation.x = -0.38;
      const fore = new THREE.Mesh(hGeo.forearm, skinMat);
      elbow.add(fore);
      const hand = new THREE.Mesh(hGeo.hand, skinMat);
      hand.position.set(0, -0.275, 0.008);
      elbow.add(hand);
      shoulder.add(elbow);
      cUpperBody.add(shoulder);
      return { shoulder, elbow };
    };

    const rightRig = makeCashierArm(-1);
    const rightArm = rightRig.shoulder;
    const heldTicket = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.09), goldenTicketMat);
    heldTicket.position.set(0, -0.275, 0.075);
    heldTicket.visible = false;
    rightRig.elbow.add(heldTicket);

    const leftRig = makeCashierArm(1);
    const leftArm = leftRig.shoulder;

    markDynamicSubtree(cGroup);
    kg.add(cGroup);
    cashiers.push({
      group: cGroup,
      upperBody: cUpperBody,
      head: cHead,
      rightArm,
      rightElbow: rightRig.elbow,
      leftArm,
      leftElbow: leftRig.elbow,
      ticketProp: heldTicket,
      baseYaw,
      payTimer: 0,
      phase: kIdx * 2.1,
    });

    // Warm PointLight softly illuminating booth counter & queuing guests (1 light per booth)
    const boothLight = new THREE.PointLight(0xffcf70, 8.5, 16, 0.75);
    boothLight.position.set(0, 2.65, 1.35);
    kg.add(boothLight);

    // Lightweight invisible raycast hitbox wrapping the entire kiosk for zero-overhead clicking
    const hitbox = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 5.1, 3.8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitbox.position.set(0, 2.55, 0.1);
    hitbox.userData.kioskIndex = kIdx;
    hitbox.userData.interactiveType = 'ticketBooth';
    markDynamicSubtree(hitbox);
    kg.add(hitbox);
    clickTargets.push(hitbox);

    root.add(kg);
  });

  // -------------------------------------------------------------------------
  // 3. 4 MECHANICAL BRASS TRIPOD TURNSTILE GATES (z = 53.0, 5 housings)
  //    Lane centers: x = -2.55, -0.85, +0.85, +2.55 (each 1.7m wide)
  // -------------------------------------------------------------------------
  const turnstileZ = 53.0;
  const housingXs = [-3.4, -1.7, 0.0, 1.7, 3.4];

  const scannerPadMat = new THREE.MeshStandardMaterial({
    color: 0x7ef7ff,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.25,
    roughness: 0.22,
  });

  housingXs.forEach((hx, hIdx) => {
    const hg = new THREE.Group();
    hg.position.set(hx, 0.12, turnstileZ);

    // Solid brass & maroon turnstile housing pedestal (leaving 1.28m open lane between housings)
    collisionWorld.addBox(hx, 0.65, turnstileZ, 0.42, 1.3, 1.32, true);
    const hFoot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 1.34), brassMat);
    hFoot.position.y = 0.06;
    hg.add(hFoot);

    const hBody = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.94, 1.18), mats.marM);
    hBody.position.y = 0.59;
    hBody.castShadow = true;
    hg.add(hBody);

    const hCap = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 1.26), brassMat);
    hCap.position.y = 1.1;
    hg.add(hCap);

    // Glowing pass tap scanner on south end of housing top
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.035, 0.28), scannerPadMat);
    pad.position.set(0, 1.155, 0.36);
    pad.rotation.x = 0.16;
    hg.add(pad);

    // For housings 0..3, attach a spinning 3-arm brass tripod rotor extending into the lane to its right (+X)
    if (hIdx < 4) {
      const lampMat = new THREE.MeshStandardMaterial({
        color: 0xffd275,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.2,
        roughness: 0.2,
      });
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), lampMat);
      lamp.position.set(0.18, 1.22, -0.34);
      hg.add(lamp);

      const lampHaloMat = mats.gEmer.clone();
      lampHaloMat.opacity = 0.25;
      const lampHalo = new THREE.Sprite(lampHaloMat);
      lampHalo.position.set(0.18, 1.22, -0.34);
      lampHalo.scale.set(0.75, 0.75, 1);
      hg.add(lampHalo);

      // Tripod rotor mounted on the +X face of housing, arms spanning cleanly into lane
      const rotorPivot = new THREE.Group();
      rotorPivot.position.set(0.19, 0.84, 0.0);
      // Slight downward mechanical tilt (typical real tripod turnstile hub)
      rotorPivot.rotation.z = -0.38;

      const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.12, 10), brassMat);
      hubCap.rotation.z = Math.PI / 2;
      rotorPivot.add(hubCap);

      const rotorSpin = new THREE.Group();
      for (let a = 0; a < 3; a++) {
        const ang = (a / 3) * Math.PI * 2;
        const armWrap = new THREE.Group();
        armWrap.rotation.x = ang;
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.86, 7), brassMat);
        bar.rotation.z = -Math.PI / 2;
        bar.position.set(0.45, 0, 0);
        armWrap.add(bar);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 5), brassMat);
        tip.position.set(0.88, 0, 0);
        armWrap.add(tip);
        rotorSpin.add(armWrap);
      }
      rotorPivot.add(rotorSpin);
      markDynamicSubtree(rotorPivot);
      markDynamicSubtree(lamp);
      markDynamicSubtree(lampHalo);
      hg.add(rotorPivot);

      turnstiles.push({
        rotor: rotorSpin,
        angle: 0,
        targetAngle: 0,
        lampMat,
        lampHalo,
        lampHaloMat,
        flashTimer: 0,
      });
    }

    root.add(hg);
  });

  // Low ornamental heritage balustrade wing dividers connecting outer turnstile housings (x=±3.4)
  // to the twin booths (x=±4.05, z=53.8) so guests channel cleanly through the 4 turnstile gates
  for (const s of [-1, 1]) {
    const railGroup = new THREE.Group();
    const pStart = new THREE.Vector3(s * 3.55, 0.12, 53.0);
    const pEnd = new THREE.Vector3(s * 4.35, 0.12, 53.85);
    const mid = pStart.clone().lerp(pEnd, 0.5);
    const len = pStart.distanceTo(pEnd);
    const yaw = Math.atan2(pEnd.x - pStart.x, pEnd.z - pStart.z);

    railGroup.position.copy(mid);
    railGroup.rotation.y = yaw;
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, len), brassMat);
    topBar.position.y = 0.96;
    railGroup.add(topBar);
    const midBar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, len), mats.marM);
    midBar.position.y = 0.56;
    railGroup.add(midBar);
    root.add(railGroup);
    collisionWorld.addOrientedBox(mid.x, 0.56, mid.z, 0.2, 1.1, len, yaw, true);
  }

  // -------------------------------------------------------------------------
  // 4. ROYAL MAROON & BRASS VELVET-ROPE STANCHION QUEUE LANES (z=57.2..62.4)
  //    Flanking West & East ticket window queues (leaving inner transfer clear!)
  // -------------------------------------------------------------------------
  const ropeMat = new THREE.MeshStandardMaterial({
    color: 0x8e1d35,
    emissive: 0x450b18,
    emissiveIntensity: 0.35,
    roughness: 0.62,
  });

  const addStanchionPost = (x: number, z: number) => {
    const pg = new THREE.Group();
    pg.position.set(x, 0.12, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.15, 0.9, 8), brassMat);
    base.position.y = 0.45;
    pg.add(base);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.078, 7, 6), brassMat);
    orb.position.y = 0.94;
    pg.add(orb);
    root.add(pg);
  };

  const addVelvetRope = (x1: number, z1: number, x2: number, z2: number) => {
    const p0 = new THREE.Vector3(x1, 1.0, z1);
    const p2 = new THREE.Vector3(x2, 1.0, z2);
    const p1 = p0.clone().lerp(p2, 0.5);
    p1.y -= 0.18;
    const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
    const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.028, 6, false), ropeMat);
    root.add(rope);
  };

  // West & East queue stanchion rails guiding guests neatly up to Window 1 & Window 2
  const queueZs = [57.2, 59.0, 60.8, 62.4];
  for (const s of [-1, 1]) {
    const outerX = s * 6.55;
    const innerX = s * 4.45;
    queueZs.forEach((qz, qi) => {
      addStanchionPost(outerX, qz);
      addStanchionPost(innerX, qz);
      if (qi > 0) {
        addVelvetRope(outerX, queueZs[qi - 1], outerX, qz);
        addVelvetRope(innerX, queueZs[qi - 1], innerX, qz);
      }
    });
    // Solid velvet-rope lane borders so passing guests & player never walk sideways through the ticket queues
    collisionWorld.addBox(outerX, 0.55, 59.8, 0.24, 1.1, 5.4, true);
    collisionWorld.addBox(innerX, 0.55, 59.8, 0.24, 1.1, 5.4, true);
  }

  // Reusable colors for zero-GC animation updates
  const _colAmber = new THREE.Color(0xffd275);
  const _colAmberEm = new THREE.Color(0xf59e0b);
  const _colEmer = new THREE.Color(0x6ee7b7);
  const _colEmerEm = new THREE.Color(0x10b981);

  let hoveredKiosk: -1 | 0 | 1 = -1;

  const triggerTurnstile = (laneIndex: number, isPlayer = false) => {
    const idx = Math.max(0, Math.min(turnstiles.length - 1, laneIndex));
    const ts = turnstiles[idx];
    if (!ts) return;
    ts.targetAngle += (Math.PI * 2) / 3;
    ts.flashTimer = isPlayer ? 2.4 : 1.25;
  };

  const triggerCashierPay = (kioskIndex: 0 | 1) => {
    const c = cashiers[kioskIndex];
    if (!c) return;
    c.payTimer = 2.0;
  };

  const triggerPlayerGateUnlock = () => {
    // Unlock and spin both center brass turnstiles and pulse all 4 lamps emerald
    turnstiles.forEach((ts, idx) => {
      ts.flashTimer = 3.2;
      if (idx === 1 || idx === 2) {
        ts.targetAngle += (Math.PI * 2) / 3;
      }
    });
    cashiers.forEach((c) => {
      c.payTimer = 2.6;
    });
  };

  const setHovered = (kioskIndex: -1 | 0 | 1) => {
    hoveredKiosk = kioskIndex;
  };

  const setEco = (eco: boolean) => {
    for (let i = 0; i < ecoDecor.length; i++) {
      ecoDecor[i].visible = !eco;
    }
  };

  const update = (t: number, dt: number) => {
    // 1. Smoothly damp rotating 3-arm brass turnstiles & emerald acceptance lamps
    for (let i = 0; i < turnstiles.length; i++) {
      const ts = turnstiles[i];
      ts.angle = THREE.MathUtils.damp(ts.angle, ts.targetAngle, 7.5, dt);
      ts.rotor.rotation.x = ts.angle;

      if (ts.flashTimer > 0) {
        ts.flashTimer = Math.max(0, ts.flashTimer - dt);
        const k = THREE.MathUtils.clamp(ts.flashTimer / 0.55, 0, 1);
        ts.lampMat.color.lerpColors(_colAmber, _colEmer, k);
        ts.lampMat.emissive.lerpColors(_colAmberEm, _colEmerEm, k);
        ts.lampMat.emissiveIntensity = 1.2 + k * 1.4;
        ts.lampHaloMat.opacity = 0.22 + k * 0.65;
        const sc = 0.72 + k * 0.58;
        ts.lampHalo.scale.set(sc, sc, 1);
      } else {
        ts.lampMat.color.copy(_colAmber);
        ts.lampMat.emissive.copy(_colAmberEm);
        ts.lampMat.emissiveIntensity = 1.15 + Math.sin(t * 2.2 + i) * 0.15;
        ts.lampHaloMat.opacity = 0.18;
        ts.lampHalo.scale.set(0.68, 0.68, 1);
      }
    }

    // 2. Natural everyday cashier breathing, counter posture & articulated ticket hand-off
    for (let i = 0; i < cashiers.length; i++) {
      const c = cashiers[i];
      const breath = Math.sin(t * 2.0 + c.phase);
      const shift = Math.sin(t * 0.72 + c.phase);

      if (c.payTimer > 0) {
        c.payTimer = Math.max(0, c.payTimer - dt);
        const u = THREE.MathUtils.clamp(1 - c.payTimer / 2.2, 0, 1);
        // Smooth bell curve: reach forward -> extend golden pass -> retract smoothly
        const reach = Math.sin(u * Math.PI);
        const nod = Math.sin(Math.min(1, u * 1.4) * Math.PI) * 0.14;

        c.upperBody.rotation.x = THREE.MathUtils.damp(c.upperBody.rotation.x, 0.09 * reach + breath * 0.012, 7.5, dt);
        c.upperBody.rotation.y = THREE.MathUtils.damp(c.upperBody.rotation.y, 0.08 * reach, 7.0, dt);
        c.upperBody.rotation.z = THREE.MathUtils.damp(c.upperBody.rotation.z, 0, 7.0, dt);

        c.rightArm.rotation.x = THREE.MathUtils.damp(c.rightArm.rotation.x, -0.22 - 0.88 * reach, 8.5, dt);
        c.rightArm.rotation.z = THREE.MathUtils.damp(c.rightArm.rotation.z, -0.1 * reach, 8.0, dt);
        c.rightElbow.rotation.x = THREE.MathUtils.damp(c.rightElbow.rotation.x, -0.82 + 0.42 * reach, 9.0, dt);

        c.leftArm.rotation.x = THREE.MathUtils.damp(c.leftArm.rotation.x, -0.24 - 0.34 * reach, 7.5, dt);
        c.leftElbow.rotation.x = THREE.MathUtils.damp(c.leftElbow.rotation.x, -0.68 - 0.18 * reach, 8.0, dt);

        c.head.rotation.x = THREE.MathUtils.damp(c.head.rotation.x, nod, 8.0, dt);
        c.head.rotation.y = THREE.MathUtils.damp(c.head.rotation.y, -0.06 * reach, 8.0, dt);
        c.ticketProp.visible = c.payTimer > 0.3;
      } else {
        c.upperBody.rotation.x = THREE.MathUtils.damp(c.upperBody.rotation.x, 0.02 + breath * 0.016, 5.5, dt);
        c.upperBody.rotation.y = THREE.MathUtils.damp(c.upperBody.rotation.y, shift * 0.07, 4.5, dt);
        c.upperBody.rotation.z = THREE.MathUtils.damp(c.upperBody.rotation.z, shift * 0.02, 4.5, dt);

        c.rightArm.rotation.x = THREE.MathUtils.damp(
          c.rightArm.rotation.x,
          -0.22 + Math.sin(t * 1.15 + c.phase) * 0.06,
          5.5,
          dt
        );
        c.rightArm.rotation.z = THREE.MathUtils.damp(c.rightArm.rotation.z, -0.04, 5.5, dt);
        c.rightElbow.rotation.x = THREE.MathUtils.damp(
          c.rightElbow.rotation.x,
          -0.62 + Math.sin(t * 1.15 + c.phase) * 0.08,
          6.0,
          dt
        );

        c.leftArm.rotation.x = THREE.MathUtils.damp(
          c.leftArm.rotation.x,
          -0.24 + Math.cos(t * 1.05 + c.phase) * 0.05,
          5.5,
          dt
        );
        c.leftElbow.rotation.x = THREE.MathUtils.damp(
          c.leftElbow.rotation.x,
          -0.66 + Math.cos(t * 1.05 + c.phase) * 0.07,
          6.0,
          dt
        );

        c.head.rotation.x = THREE.MathUtils.damp(c.head.rotation.x, 0.02 + breath * 0.02, 5.0, dt);
        c.head.rotation.y = THREE.MathUtils.damp(
          c.head.rotation.y,
          Math.sin(t * 0.62 + c.phase) * 0.24,
          4.5,
          dt
        );
        c.ticketProp.visible = false;
      }
    }

    // 3. Subtle warm teller window highlight when hovered by pointer
    for (let i = 0; i < windowGlowMats.length; i++) {
      const targetIntensity = hoveredKiosk === i ? 1.55 : 1.02 + Math.sin(t * 1.8 + i) * 0.06;
      windowGlowMats[i].emissiveIntensity = THREE.MathUtils.damp(
        windowGlowMats[i].emissiveIntensity,
        targetIntensity,
        8,
        dt
      );
    }
  };

  return {
    group: root,
    clickTargets,
    setHovered,
    triggerTurnstile,
    triggerCashierPay,
    triggerPlayerGateUnlock,
    update,
    setEco,
  };
}
