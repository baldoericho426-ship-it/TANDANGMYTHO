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
  hasBlenderPathways?: boolean;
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
  isLaneOpen: (laneIndex: number) => boolean;
  update: (t: number, dt: number, playerPos?: THREE.Vector3 | null) => void;
  setEco: (eco: boolean) => void;
}

export const SPEED_GATE_WING_SPEC = {
  turnstileZ: 53.0,
  pivotOffsetZ: -0.02,
  pivotOffsetX: 0.207, // wingMount (0.185) + wingPivot (0.022)
  wingLength: 0.605, // exact hinge spine -> glass -> LED tip span
  wingThickness: 0.036, // exact glass + trim thickness
  colliderCenterY: 1.475, // spans y = 0..2.95m (seals ground to overhead gantry soffit so nobody can jump over)
  colliderHeight: 2.95,
  openAngleRad: 1.55, // ~88.8° forward swing flush along cabinet walls (1.238m unobstructed corridor)
  housingXs: [-3.4, -1.7, 0.0, 1.7, 3.4] as const,
  cabinetWidth: 0.4,
  cabinetDepth: 1.4,
  cabinetHeight: 2.9,
};

/** Exact world-space OBB transform of a motorized speed-gate glass wing at any swing angle. */
export function computeSpeedGateWingOBB(
  cabinetX: number,
  sideDir: 1 | -1,
  openAngle: number
): { cx: number; cz: number; yaw: number; sx: number; sy: number; sz: number; cy: number } {
  const pivotX = cabinetX + sideDir * SPEED_GATE_WING_SPEC.pivotOffsetX;
  const pivotZ = SPEED_GATE_WING_SPEC.turnstileZ + SPEED_GATE_WING_SPEC.pivotOffsetZ;
  const halfLen = SPEED_GATE_WING_SPEC.wingLength * 0.5;
  const cx = pivotX + sideDir * halfLen * Math.cos(openAngle);
  const cz = pivotZ - halfLen * Math.sin(openAngle);
  return {
    cx,
    cz,
    yaw: sideDir * openAngle,
    sx: SPEED_GATE_WING_SPEC.wingLength,
    sy: SPEED_GATE_WING_SPEC.colliderHeight,
    sz: SPEED_GATE_WING_SPEC.wingThickness,
    cy: SPEED_GATE_WING_SPEC.colliderCenterY,
  };
}

export const TICKET_GANTRY_SIGN_SPEC = {
  planeWidth: 6.72,
  planeHeight: 0.72,
  canvasWidth: 1920,
  canvasHeight: 206,
  beamCenterY: 3.74,
  clearHeadroomY: 2.94,
  frontTitle: 'TICKET ENTRY  ·  SCAN PASS',
  frontSubtitle: 'SCAN QR OR RFID PASS ON RIGHT  ·  ENTER ON GREEN',
  backTitle: 'WELCOME TO TANDANG MYTHOS',
  backSubtitle: 'ONE-WAY ENTRY GATES  ·  EXIT VIA SOUTH GATE',
  laneCentersX: [-2.55, -0.85, 0.85, 2.55] as const,
  scannerHousingXs: [-1.7, 0.0, 1.7, 3.4] as const,
};

type ScannerScreenState = 'ready' | 'scanning' | 'valid';

interface TurnstileLaneState {
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  leftWingColIdx: number;
  rightWingColIdx: number;
  leftCabinetX: number;
  rightCabinetX: number;
  laneCenterX: number;
  openAngle: number;
  openVel: number;
  targetOpenAngle: number;
  wingLedMat: THREE.MeshStandardMaterial;
  lampMat: THREE.MeshStandardMaterial;
  lampHalo: THREE.Sprite;
  lampHaloMat: THREE.SpriteMaterial;
  frontLedMat: THREE.MeshStandardMaterial;
  scannerRingMat: THREE.MeshStandardMaterial;
  lockRingMat: THREE.MeshStandardMaterial;
  nfcLedMat: THREE.MeshStandardMaterial;
  scanBeam: THREE.Mesh;
  scanBeamMat: THREE.MeshBasicMaterial;
  scanPulseRing: THREE.Mesh;
  scanPulseMat: THREE.MeshBasicMaterial;
  lcdMat: THREE.MeshStandardMaterial;
  lcdTextures: Record<ScannerScreenState, THREE.CanvasTexture | null>;
  lcdState: ScannerScreenState;
  gantryArrow: THREE.Mesh;
  gantryArrowMat: THREE.MeshStandardMaterial;
  gantryArrowBaseY: number;
  scanTimer: number;
  scanDuration: number;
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
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createKioskSignTexture(windowLabel: string): THREE.CanvasTexture | null {
  // 1024 x 176 (~5.82:1) matches the 2.9m x 0.48m (~6.04:1) overhead signboard cleanly with zero stretch
  return makeCanvasTexture(1024, 176, (ctx, w, h) => {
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

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 58px Cinzel, Georgia, serif';
    ctx.fillText('TAKILYA · TICKETS', w / 2, 68, w - 84);

    ctx.fillStyle = '#f3d072';
    ctx.font = '600 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`${windowLabel}  ·  PAY TO ENTER`, w / 2, 128, w - 84);
  });
}

function createRateBoardTexture(): THREE.CanvasTexture | null {
  // High-res 640 x 840 (0.76:1) matching the 1.04m x 1.36m easel poster for razor-sharp readability
  return makeCanvasTexture(640, 840, (ctx, w, h) => {
    ctx.fillStyle = '#250911';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 16;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.strokeStyle = 'rgba(255,228,150,0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(34, 34, w - 68, h - 68);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe6a3';
    ctx.font = 'bold 52px Cinzel, Georgia, serif';
    ctx.fillText('PARK PASSES', w / 2, 108, w - 96);

    ctx.fillStyle = '#d4af37';
    ctx.fillRect(76, 152, w - 152, 4);

    const rows: [string, string, string][] = [
      ['DAY PASS', '₱450', 'All 5 Mythical Rides'],
      ['BARKADA 4-PACK', '₱1,550', 'Group of 4 + Agimat'],
      ['VIP GINTONG SUSI', '₱850', 'Express Boarding'],
    ];
    rows.forEach(([title, price, sub], idx) => {
      const y = 248 + idx * 164;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff5dc';
      ctx.font = 'bold 34px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(title, 62, y, 360);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffd275';
      ctx.font = 'bold 42px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(price, w - 62, y, 165);

      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,235,195,0.85)';
      ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(sub, 62, y + 48, w - 124);

      if (idx < rows.length - 1) {
        ctx.fillStyle = 'rgba(212,175,55,0.3)';
        ctx.fillRect(62, y + 88, w - 124, 2);
      }
    });

    ctx.textAlign = 'center';
    ctx.fillStyle = '#9ef5d2';
    ctx.font = 'bold 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('CASH · GCASH · MAYA · CARD', w / 2, 756, w - 96);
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

function createScannerOpticalGlassTexture(): THREE.CanvasTexture | null {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 16, w * 0.5, h * 0.5, w * 0.68);
    bg.addColorStop(0, '#0a2d3d');
    bg.addColorStop(0.6, '#061924');
    bg.addColorStop(1, '#030b12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle optical sensor grid
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.14)';
    ctx.lineWidth = 1.5;
    for (let g = 32; g < w; g += 32) {
      ctx.beginPath();
      ctx.moveTo(g, 16);
      ctx.lineTo(g, h - 16);
      ctx.moveTo(16, g);
      ctx.lineTo(w - 16, g);
      ctx.stroke();
    }

    // Bright cyan optical QR framing corner brackets
    ctx.strokeStyle = '#53f3ff';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    const m = 28;
    const L = 44;
    const corners: [number, number, number, number][] = [
      [m, m, 1, 1],
      [w - m, m, -1, 1],
      [m, h - m, 1, -1],
      [w - m, h - m, -1, -1],
    ];
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + sy * L);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + sx * L, cy);
      ctx.stroke();
    }

    // Center glowing QR finder icon + contactless ring
    ctx.strokeStyle = 'rgba(130, 248, 255, 0.88)';
    ctx.lineWidth = 5;
    ctx.strokeRect(80, 74, 34, 34);
    ctx.fillStyle = '#7bf5ff';
    ctx.fillRect(90, 84, 14, 14);

    ctx.strokeRect(142, 74, 34, 34);
    ctx.fillRect(152, 84, 14, 14);

    ctx.strokeRect(80, 136, 34, 34);
    ctx.fillRect(90, 146, 14, 14);

    // Mini QR code data dots in bottom-right quadrant
    const dots = [
      [142, 136],
      [158, 136],
      [172, 136],
      [142, 152],
      [164, 152],
      [150, 166],
      [170, 166],
    ];
    for (const [dx, dy] of dots) {
      ctx.fillRect(dx, dy, 10, 10);
    }

    // Bottom crisp caption inside optical window
    ctx.fillStyle = '#b9fbff';
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('QR · RFID', w * 0.5, h - 22, w - 40);
  });
}

function createScannerScreenTexture(
  laneNumber: number,
  state: ScannerScreenState
): THREE.CanvasTexture | null {
  return makeCanvasTexture(320, 192, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    if (state === 'valid') {
      bg.addColorStop(0, '#073b27');
      bg.addColorStop(1, '#042217');
    } else if (state === 'scanning') {
      bg.addColorStop(0, '#09384a');
      bg.addColorStop(1, '#051f2c');
    } else {
      bg.addColorStop(0, '#0a1826');
      bg.addColorStop(1, '#060e18');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const accent = state === 'valid' ? '#34d399' : state === 'scanning' ? '#5ef5ff' : '#38bdf8';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    // Top lane header bar
    ctx.fillStyle = state === 'valid' ? 'rgba(16,185,129,0.28)' : 'rgba(56,189,248,0.18)';
    ctx.fillRect(10, 10, w - 20, 42);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffe6a3';
    ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`LANE ${laneNumber}`, 22, 32);

    ctx.textAlign = 'right';
    ctx.fillStyle = accent;
    ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      state === 'valid' ? 'UNLOCKED' : state === 'scanning' ? 'READING' : 'READY',
      w - 22,
      32
    );

    ctx.textAlign = 'center';
    if (state === 'valid') {
      ctx.fillStyle = '#6ee7b7';
      ctx.font = '800 36px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('✓ PASS VALID', w * 0.5, 98, w - 32);
      ctx.fillStyle = '#e6fff5';
      ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('← PLEASE ENTER', w * 0.5, 148, w - 32);
    } else if (state === 'scanning') {
      ctx.fillStyle = '#99faff';
      ctx.font = '800 30px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('SCANNING PASS...', w * 0.5, 94, w - 32);
      // Glowing cyan scan progress bar
      ctx.fillStyle = 'rgba(56, 232, 255, 0.22)';
      ctx.fillRect(42, 134, w - 84, 18);
      ctx.fillStyle = '#5ef5ff';
      ctx.fillRect(42, 134, (w - 84) * 0.72, 18);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 34px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('SCAN PASS', w * 0.5, 96, w - 32);
      ctx.fillStyle = '#93e6ff';
      ctx.font = '600 21px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('HOLD QR OR TAP RFID', w * 0.5, 146, w - 32);
    }
  });
}

function createNfcBadgeTexture(): THREE.CanvasTexture | null {
  return makeCanvasTexture(192, 128, (ctx, w, h) => {
    ctx.fillStyle = '#111923';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, w - 10, h - 10);

    // Contactless RFID wave arcs
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    const cx = w * 0.36;
    const cy = h * 0.52;
    for (const r of [14, 26, 38]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, -0.65, 0.65);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffe599';
    ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('TAP', w * 0.56, h * 0.4);
    ctx.fillStyle = '#99f6ff';
    ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('RFID', w * 0.56, h * 0.66);
  });
}

function createWestEndPlaqueTexture(): THREE.CanvasTexture | null {
  return makeCanvasTexture(256, 160, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#3e0c18');
    bg.addColorStop(1, '#21050d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e5c15d';
    ctx.lineWidth = 8;
    ctx.strokeRect(7, 7, w - 14, h - 14);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe8a3';
    ctx.font = '800 26px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('SCAN PASS', w * 0.5, 52, w - 32);
    ctx.fillStyle = '#7ef7ff';
    ctx.font = '800 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('ON RIGHT  →', w * 0.5, 96, w - 32);
    ctx.fillStyle = 'rgba(255,232,170,0.8)';
    ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('ENTRY LANES 1–4', w * 0.5, 132, w - 32);
  });
}

function createGantryHeaderTexture(
  title: string,
  subtitle: string,
  subtitleColor: string
): THREE.CanvasTexture | null {
  const { canvasWidth, canvasHeight } = TICKET_GANTRY_SIGN_SPEC;
  return makeCanvasTexture(canvasWidth, canvasHeight, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#521020');
    g.addColorStop(0.5, '#340814');
    g.addColorStop(1, '#1e040c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Double heritage gold border frame
    ctx.strokeStyle = '#ebc867';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = 'rgba(255, 232, 165, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(22, 22, w - 44, h - 44);

    // Subtle decorative corner diamond medallions on left & right flanks
    ctx.fillStyle = '#e8c362';
    for (const dx of [64, w - 64]) {
      ctx.beginPath();
      ctx.moveTo(dx, h * 0.5 - 22);
      ctx.lineTo(dx + 18, h * 0.5);
      ctx.lineTo(dx, h * 0.5 + 22);
      ctx.lineTo(dx - 18, h * 0.5);
      ctx.closePath();
      ctx.fill();
    }

    // Razor-sharp centered header + subtitle with generous horizontal padding and maxWidth guard
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;

    ctx.fillStyle = '#fff2c2';
    ctx.font = 'bold 68px Cinzel, Georgia, serif';
    ctx.fillText(title, w * 0.5, h * 0.38, w - 210);

    ctx.shadowBlur = 4;
    ctx.fillStyle = subtitleColor;
    ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(subtitle, w * 0.5, h * 0.76, w - 210);
  });
}

function createLaneNumberBadgeTexture(laneNumber: number): THREE.CanvasTexture | null {
  return makeCanvasTexture(256, 96, (ctx, w, h) => {
    ctx.fillStyle = '#0e1722';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '800 42px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`LANE ${laneNumber}`, w * 0.5, h * 0.52, w - 28);
  });
}

function createGlassWingStripeTexture(): THREE.CanvasTexture | null {
  return makeCanvasTexture(256, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // Frosted translucent heritage safety band across center of tempered glass gate leaf
    ctx.fillStyle = 'rgba(230, 246, 255, 0.24)';
    ctx.fillRect(0, 26, w, h - 52);
    ctx.fillStyle = 'rgba(235, 200, 102, 0.78)';
    ctx.fillRect(0, 22, w, 5);
    ctx.fillRect(0, h - 27, w, 5);
    // Subtle diamond heritage motif at center of frosted safety strip
    ctx.strokeStyle = 'rgba(255, 236, 178, 0.82)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 36);
    ctx.lineTo(w * 0.5 + 22, h * 0.5);
    ctx.lineTo(w * 0.5, h - 36);
    ctx.lineTo(w * 0.5 - 22, h * 0.5);
    ctx.closePath();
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
  //    (Skipped when unified smooth-union Blender park_pathways.glb is loaded!)
  // -------------------------------------------------------------------------
  if (!mats.hasBlenderPathways) {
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
  }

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
    strip.position.set(lx, mats.hasBlenderPathways ? 0.132 : 0.125, 53.0);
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
    emissive: 0xffffff,
    emissiveIntensity: 0.56,
    roughness: 0.44,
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

    // Single-Tier Hipped Royal-Maroon Bahay-na-Bato Roof + Gold Roof Finial
    const roofGeo = new THREE.ConeGeometry(Math.SQRT1_2, 1.28, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofGeo, mats.marM);
    roof.scale.set(4.12, 1.0, 3.62);
    roof.position.y = 3.46 + 0.64;
    roof.castShadow = true;
    kg.add(roof);

    mats.addRoofFinial(kg, 0, 4.74, 0, 0.78);

    // Illuminated Overhead "TAKILYA · TICKETS" Signboard seated cleanly on front frieze below gold cornice
    const signTex = createKioskSignTexture(kIdx === 0 ? 'WINDOW 1' : 'WINDOW 2');
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.68,
      roughness: 0.44,
    });
    const signBack = new THREE.Mesh(new THREE.BoxGeometry(3.04, 0.54, 0.14), mats.timberM);
    signBack.position.set(0, 3.07, 1.68);
    kg.add(signBack);

    const signFace = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.48), signMat);
    signFace.position.set(0, 3.07, 1.76);
    kg.add(signFace);

    // Hanging Warm Capiz Corner Lanterns anchored directly into the South cornice underside (y = 3.34)
    for (const lx of [-1.52, 1.52]) {
      const lan = new THREE.Group();
      lan.position.set(lx, 3.34, 1.56);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.36, 5), brassMat);
      cord.position.y = -0.18;
      lan.add(cord);
      const globe = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 1), mats.obM);
      globe.position.y = -0.42;
      lan.add(globe);
      const halo = mats.addGlow(lan, 0, -0.42, 0, 1.8, mats.gGold, true);
      ecoDecor.push(halo);
      kg.add(lan);
    }

    // Standing Double-Sided Philippine Peso Rate Board Easel beside outer south corner of kiosk
    const easel = new THREE.Group();
    easel.position.set(side * 2.38, 0, 1.48);
    easel.rotation.y = -side * 0.22;

    const ePost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.78, 7), mats.timberM);
    ePost.position.y = 0.39;
    easel.add(ePost);
    const eCollar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.16), mats.gdM);
    eCollar.position.set(0, 0.74, 0);
    easel.add(eCollar);
    const eFrame = new THREE.Mesh(new THREE.BoxGeometry(1.16, 1.48, 0.1), mats.gdM);
    eFrame.position.set(0, 1.48, 0);
    easel.add(eFrame);
    for (const ez of [0.058, -0.058]) {
      const eFace = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 1.36), rateMat);
      eFace.position.set(0, 1.48, ez);
      if (ez < 0) eFace.rotation.y = Math.PI;
      easel.add(eFace);
    }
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
  // 3. 4 BI-PARTING TEMPERED-GLASS SPEED-GATE LANES & OPTICAL QR/RFID SCANNERS
  //    (z = 53.0, 5 housings: x = -3.4, -1.7, 0.0, 1.7, 3.4)
  //    Housings 1..4 are the ergonomic right-hand pass scanner control units
  //    for Lanes 0..3 (x = -2.55, -0.85, +0.85, +2.55).
  // -------------------------------------------------------------------------
  const turnstileZ = 53.0;
  const housingXs = [-3.4, -1.7, 0.0, 1.7, 3.4];

  const ironSecurityMat = new THREE.MeshStandardMaterial({
    color: 0x1b2029,
    roughness: 0.34,
    metalness: 0.84,
  });
  const brushedSteelMat = new THREE.MeshStandardMaterial({
    color: 0x9aa6b5,
    roughness: 0.28,
    metalness: 0.88,
  });
  const securityGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd8f0ff,
    transparent: true,
    opacity: 0.36,
    roughness: 0.08,
    metalness: 0.14,
    clearcoat: 1.0,
    depthWrite: false,
  });
  const cctvRedMat = new THREE.MeshBasicMaterial({ color: 0xff2a3c });

  const opticalGlassTex = createScannerOpticalGlassTexture();
  const opticalGlassMat = new THREE.MeshStandardMaterial({
    map: opticalGlassTex,
    emissiveMap: opticalGlassTex,
    emissive: 0x8ef7ff,
    emissiveIntensity: 0.9,
    roughness: 0.12,
    metalness: 0.15,
  });
  const nfcBadgeTex = createNfcBadgeTexture();
  const nfcBadgeMat = new THREE.MeshStandardMaterial({
    map: nfcBadgeTex,
    emissiveMap: nfcBadgeTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.52,
    roughness: 0.35,
  });
  const westPlaqueTex = createWestEndPlaqueTexture();
  const westPlaqueMat = new THREE.MeshStandardMaterial({
    map: westPlaqueTex,
    emissiveMap: westPlaqueTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.58,
    roughness: 0.38,
  });

  // -------------------------------------------------------------------------
  // 3A. OVERHEAD ARCHITECTURAL "TICKET ENTRY · SCAN PASS" ARCH GANTRY
  //     Built first so per-lane animated overhead LED arrows bind directly
  //     into TurnstileLaneState below.
  // -------------------------------------------------------------------------
  const gantry = new THREE.Group();
  gantry.position.set(0, 0.12, turnstileZ);
  const gantryZ = -0.36;
  const beamY = TICKET_GANTRY_SIGN_SPEC.beamCenterY;

  // Twin wrought-iron gantry columns anchored at outer turnstile housings (x = ±3.4)
  for (const sx of [-3.4, 3.4]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.48, 0.26), ironSecurityMat);
    col.position.set(sx, 1.74, gantryZ);
    col.castShadow = true;
    gantry.add(col);

    const colCollar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.34), brassMat);
    colCollar.position.set(sx, 3.26, gantryZ);
    gantry.add(colCollar);

    // Angled ornamental wrought-iron & brass corner gusset bracket supporting arch beam
    const s = Math.sign(sx);
    const gusset = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.09, 0.12), brassMat);
    gusset.position.set(sx - s * 0.28, 3.12, gantryZ);
    gusset.rotation.z = -s * 0.72;
    gantry.add(gusset);
  }

  // Primary royal-maroon heritage fascia beam with stepped brass cornice moldings
  const gantryBeam = new THREE.Mesh(new THREE.BoxGeometry(7.38, 0.88, 0.48), mats.marM);
  gantryBeam.position.set(0, beamY, gantryZ);
  gantryBeam.castShadow = true;
  gantry.add(gantryBeam);

  for (const ty of [beamY - 0.46, beamY + 0.46]) {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(7.52, 0.08, 0.54), brassMat);
    trim.position.set(0, ty, gantryZ);
    gantry.add(trim);
  }

  // Subtle decorative central arched pediment crest crowning the gantry arch
  const crestBase = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.24, 0.36), mats.marM);
  crestBase.position.set(0, beamY + 0.58, gantryZ);
  gantry.add(crestBase);
  const crestTrim = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.06, 0.42), brassMat);
  crestTrim.position.set(0, beamY + 0.72, gantryZ);
  gantry.add(crestTrim);
  const crestMedallion = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 16), brassMat);
  crestMedallion.rotation.x = Math.PI / 2;
  crestMedallion.position.set(0, beamY + 0.62, gantryZ + 0.19);
  gantry.add(crestMedallion);

  // 1:1 Aspect-Matched Double-Sided Arch Marquee Signs (6.72m x 0.72m <-> 1920x206px: zero stretch, zero clip)
  const gantryFrontTex = createGantryHeaderTexture(
    TICKET_GANTRY_SIGN_SPEC.frontTitle,
    TICKET_GANTRY_SIGN_SPEC.frontSubtitle,
    '#93f5ff'
  );
  const gantryBackTex = createGantryHeaderTexture(
    TICKET_GANTRY_SIGN_SPEC.backTitle,
    TICKET_GANTRY_SIGN_SPEC.backSubtitle,
    '#f6d884'
  );
  const gantryFrontMat = new THREE.MeshStandardMaterial({
    map: gantryFrontTex,
    emissive: 0xffffff,
    emissiveMap: gantryFrontTex,
    emissiveIntensity: 0.74,
    roughness: 0.36,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const gantryBackMat = new THREE.MeshStandardMaterial({
    map: gantryBackTex,
    emissive: 0xffffff,
    emissiveMap: gantryBackTex,
    emissiveIntensity: 0.66,
    roughness: 0.36,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  for (const sz of [0.258, -0.258]) {
    const sPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(
        TICKET_GANTRY_SIGN_SPEC.planeWidth,
        TICKET_GANTRY_SIGN_SPEC.planeHeight
      ),
      sz > 0 ? gantryFrontMat : gantryBackMat
    );
    sPlane.position.set(0, beamY, gantryZ + sz);
    if (sz < 0) sPlane.rotation.y = Math.PI;
    gantry.add(sPlane);
  }

  // 4 Per-Lane Illuminated Overhead Lane Indicator Modules ("LANE 1..4" + Animated Entry Arrow)
  const gantryArrows: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; baseY: number }[] = [];
  laneXs.forEach((lx, laneIdx) => {
    const boxY = 3.06;
    const modHanger = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.12), ironSecurityMat);
    modHanger.position.set(lx, 3.24, gantryZ);
    gantry.add(modHanger);

    const arrowBox = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.38, 0.18), ironSecurityMat);
    arrowBox.position.set(lx, boxY, gantryZ);
    gantry.add(arrowBox);

    const laneBadgeTex = createLaneNumberBadgeTexture(laneIdx + 1);
    const laneBadgeMat = new THREE.MeshStandardMaterial({
      map: laneBadgeTex,
      emissiveMap: laneBadgeTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.62,
      roughness: 0.38,
    });
    const badgeFace = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.165), laneBadgeMat);
    badgeFace.position.set(lx, boxY + 0.085, gantryZ + 0.098);
    gantry.add(badgeFace);

    const arrowMat = new THREE.MeshStandardMaterial({
      color: 0x52ffb8,
      emissive: 0x10b981,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });
    const arrowBaseY = boxY - 0.09;
    const arrowLed = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.13, 3), arrowMat);
    arrowLed.rotation.z = Math.PI;
    arrowLed.position.set(lx, arrowBaseY, gantryZ + 0.105);
    markDynamicSubtree(arrowLed);
    gantry.add(arrowLed);
    gantryArrows.push({ mesh: arrowLed, mat: arrowMat, baseY: arrowBaseY });
  });

  // Dual Animated Panning CCTV Security Dome Cameras monitoring all 4 turnstile scanner lanes
  const cctvHeads: { head: THREE.Group; recLed: THREE.Mesh; phase: number }[] = [];
  [-1.7, 1.7].forEach((cx, cIdx) => {
    const camMount = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.16, 8), ironSecurityMat);
    camMount.position.set(cx, 3.2, gantryZ + 0.24);
    gantry.add(camMount);

    const camHead = new THREE.Group();
    camHead.position.set(cx, 3.12, gantryZ + 0.24);
    const camDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 10, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
      ironSecurityMat
    );
    camHead.add(camDome);
    const camLens = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.04, 8), brushedSteelMat);
    camLens.rotation.x = Math.PI * 0.34;
    camLens.position.set(0, -0.055, 0.072);
    camHead.add(camLens);
    const recLed = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), cctvRedMat);
    recLed.position.set(0.058, -0.028, 0.078);
    camHead.add(recLed);
    markDynamicSubtree(camHead);
    gantry.add(camHead);
    cctvHeads.push({ head: camHead, recLed, phase: cIdx * 2.4 });
  });
  root.add(gantry);

  // -------------------------------------------------------------------------
  // 3B. 5 SPEED-GATE CABINETS (WEST END-CAP + 4 RIGHT-HAND PASS SCANNER UNITS)
  //     Paired with Motorized Bi-Parting Tempered-Glass Swing Wings (zero
  //     low tripping sticks — wings glide flush along cabinets when open!)
  // -------------------------------------------------------------------------
  let westEndLedMat: THREE.MeshStandardMaterial | null = null;
  const housingGroups: THREE.Group[] = [];

  const wingGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd6f2ff,
    transparent: true,
    opacity: 0.44,
    roughness: 0.06,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    depthWrite: false,
  });
  const wingStripeTex = createGlassWingStripeTexture();
  const wingStripeMat = new THREE.MeshStandardMaterial({
    map: wingStripeTex,
    transparent: true,
    opacity: 0.92,
    roughness: 0.35,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const buildSpeedGateWing = (
    parentCabinet: THREE.Group,
    sideDir: 1 | -1,
    wingLedMat: THREE.MeshStandardMaterial,
    lockRingMat: THREE.MeshStandardMaterial
  ): THREE.Group => {
    const wingMount = new THREE.Group();
    // Centered at y = 0.70 (leaf spans y = 0.27..1.13 above plaza — zero ankle/shin hazards!)
    wingMount.position.set(sideDir * 0.185, 0.7, -0.02);

    // Stationary bolted servo hinge housing & motorized brass spindle on cabinet wall
    const flange = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.92, 0.11), ironSecurityMat);
    flange.position.x = -sideDir * 0.008;
    wingMount.add(flange);

    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.9, 12), brassMat);
    spindle.position.x = sideDir * 0.018;
    wingMount.add(spindle);

    // Glowing electromagnetic lock status collar at top of servo hinge column
    const lockRing = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.011, 8, 16), lockRingMat);
    lockRing.rotation.x = Math.PI / 2;
    lockRing.position.set(sideDir * 0.018, 0.445, 0);
    wingMount.add(lockRing);

    // Pivoting speed-gate tempered-glass wing (swings smoothly forward into -Z flush with cabinet!)
    const wingPivot = new THREE.Group();
    wingPivot.position.set(sideDir * 0.022, 0, 0);

    // Brushed-steel vertical hinge spine gripping the glass leaf
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.84, 0.044), brushedSteelMat);
    spine.position.x = sideDir * 0.018;
    wingPivot.add(spine);

    // Top & bottom brushed-brass clamp rails
    for (const ry of [-0.405, 0.405]) {
      const clampRail = new THREE.Mesh(new THREE.BoxGeometry(0.57, 0.038, 0.04), brassMat);
      clampRail.position.set(sideDir * 0.305, ry, 0);
      wingPivot.add(clampRail);
    }

    // Tempered security glass leaf (0.56m wide x 0.78m tall)
    const glassPane = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.78, 0.024), wingGlassMat);
    glassPane.position.set(sideDir * 0.305, 0, 0);
    wingPivot.add(glassPane);

    // Double-sided frosted heritage safety band on the glass so the barrier is unmistakably visible
    for (const sz of [0.014, -0.014]) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.24), wingStripeMat);
      stripe.position.set(sideDir * 0.305, 0.04, sz);
      if (sz < 0) stripe.rotation.y = Math.PI;
      wingPivot.add(stripe);
    }

    // Full-height glowing vertical LED safety edge light-bar along the leading inner tip of the glass wing
    const edgeLed = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.82, 0.034), wingLedMat);
    edgeLed.position.set(sideDir * 0.592, 0, 0);
    wingPivot.add(edgeLed);

    wingMount.add(wingPivot);
    markDynamicSubtree(wingMount);
    parentCabinet.add(wingMount);
    return wingPivot;
  };

  housingXs.forEach((hx, hIdx) => {
    const hg = new THREE.Group();
    hg.position.set(hx, 0.12, turnstileZ);
    housingGroups.push(hg);

    // Exact-footprint brass & maroon speed-gate cabinet collider (0.40m x 1.40m, full 2.90m anti-vault height)
    collisionWorld.addBox(
      hx,
      SPEED_GATE_WING_SPEC.cabinetHeight * 0.5,
      turnstileZ,
      SPEED_GATE_WING_SPEC.cabinetWidth,
      SPEED_GATE_WING_SPEC.cabinetHeight,
      SPEED_GATE_WING_SPEC.cabinetDepth,
      true
    );

    const hFoot = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.11, 1.44), brassMat);
    hFoot.position.y = 0.055;
    hg.add(hFoot);

    const kickPlate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 1.38), ironSecurityMat);
    kickPlate.position.y = 0.2;
    hg.add(kickPlate);

    const hBody = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.84, 1.32), mats.marM);
    hBody.position.y = 0.66;
    hBody.castShadow = true;
    hg.add(hBody);

    // Brushed stainless side inspection trim panels & antique-gold horizontal accent stripes
    for (const sideX of [-0.174, 0.174]) {
      const sidePanel = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.56, 0.84), brushedSteelMat);
      sidePanel.position.set(sideX, 0.64, 0);
      hg.add(sidePanel);
      const goldStripe = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.032, 1.24), brassMat);
      goldStripe.position.set(sideX, 0.99, 0);
      hg.add(goldStripe);
    }

    const hCap = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 1.38), brassMat);
    hCap.position.y = 1.12;
    hg.add(hCap);

    // Tempered security glass privacy baffle behind the scanner/OLED zone so guests never reach over
    const glassFin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.56, 0.66), securityGlassMat);
    glassFin.position.set(0, 1.44, -0.26);
    hg.add(glassFin);
    const glassFrameTop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.7), brassMat);
    glassFrameTop.position.set(0, 1.73, -0.26);
    hg.add(glassFrameTop);
    for (const cz of [-0.52, -0.02]) {
      const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.09, 0.07), brushedSteelMat);
      clamp.position.set(0, 1.21, cz);
      hg.add(clamp);
    }

    // Illuminated vertical LED status bar inset into the South arrival nose of every cabinet
    const frontLedMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.15,
      roughness: 0.22,
    });
    const frontLedBar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.54, 0.03), frontLedMat);
    frontLedBar.position.set(0, 0.52, 0.665);
    markDynamicSubtree(frontLedBar);
    hg.add(frontLedBar);

    if (hIdx === 0) {
      // West End-Cap Cabinet: courtesy plaque directing guests to scan pass on the right-hand unit
      westEndLedMat = frontLedMat;
      const plaqueStand = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.24), ironSecurityMat);
      plaqueStand.position.set(0, 1.21, 0.42);
      plaqueStand.rotation.x = 0.34;
      hg.add(plaqueStand);
      const plaqueFace = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.15), westPlaqueMat);
      plaqueFace.position.set(0, 1.275, 0.44);
      plaqueFace.rotation.x = -Math.PI / 2 + 0.34;
      hg.add(plaqueFace);
    } else {
      // Housings 1..4 -> Right-Hand Pass-Scanning Control Units for Lanes 0..3
      const laneIdx = hIdx - 1;
      const laneNumber = laneIdx + 1;

      // --- 1. COMPOSITE OPTICAL QR / RFID PASS SCANNER CONSOLE ---
      const scannerConsole = new THREE.Group();
      scannerConsole.position.set(-0.02, 1.16, 0.44);

      // Tilted ergonomic reader deck facing approaching South guests (+Z)
      const readerDeck = new THREE.Group();
      readerDeck.rotation.x = 0.28;
      scannerConsole.add(readerDeck);

      const deckChassis = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.1, 0.34), ironSecurityMat);
      deckChassis.castShadow = true;
      readerDeck.add(deckChassis);

      // Anti-glare optical hood / visor framing the recessed QR reader bay
      const hoodBack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.095, 0.04), ironSecurityMat);
      hoodBack.position.set(0, 0.09, -0.145);
      readerDeck.add(hoodBack);
      const hoodRoof = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.022, 0.11), ironSecurityMat);
      hoodRoof.position.set(0, 0.135, -0.105);
      readerDeck.add(hoodRoof);
      for (const sx of [-0.14, 0.14]) {
        const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.072, 0.24), ironSecurityMat);
        cheek.position.set(sx, 0.075, -0.02);
        readerDeck.add(cheek);
      }

      // Recessed Optical QR/RFID Glass Window
      const opticalWindow = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.22), opticalGlassMat);
      opticalWindow.rotation.x = -Math.PI / 2;
      opticalWindow.position.set(0, 0.054, 0.015);
      readerDeck.add(opticalWindow);

      // Glowing Perimeter Halo Frame around the optical window (cyan -> white-cyan -> emerald)
      const scannerRingMat = new THREE.MeshStandardMaterial({
        color: 0x67e8f9,
        emissive: 0x22d3ee,
        emissiveIntensity: 1.35,
        roughness: 0.2,
      });
      const ringFront = new THREE.Mesh(new THREE.BoxGeometry(0.235, 0.012, 0.014), scannerRingMat);
      ringFront.position.set(0, 0.058, 0.13);
      readerDeck.add(ringFront);
      const ringBack = new THREE.Mesh(new THREE.BoxGeometry(0.235, 0.012, 0.014), scannerRingMat);
      ringBack.position.set(0, 0.058, -0.1);
      readerDeck.add(ringBack);
      for (const rx of [-0.112, 0.112]) {
        const ringSide = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.012, 0.23), scannerRingMat);
        ringSide.position.set(rx, 0.058, 0.015);
        readerDeck.add(ringSide);
      }

      // Sweeping Optical Laser Scan Beam gliding smoothly across the QR window
      const scanBeamMat = new THREE.MeshBasicMaterial({
        color: 0x5ef8ff,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const scanBeam = new THREE.Mesh(new THREE.BoxGeometry(0.195, 0.008, 0.014), scanBeamMat);
      scanBeam.position.set(0, 0.068, 0.015);
      readerDeck.add(scanBeam);

      // Rising Holographic Verification Pulse Ring emitted off the scanner bay when a pass is read
      const scanPulseMat = new THREE.MeshBasicMaterial({
        color: 0x5ef8ff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const scanPulseRing = new THREE.Mesh(new THREE.RingGeometry(0.065, 0.092, 24), scanPulseMat);
      scanPulseRing.rotation.x = -Math.PI / 2;
      scanPulseRing.position.set(0, 0.072, 0.015);
      scanPulseRing.visible = false;
      readerDeck.add(scanPulseRing);

      // Elevated High-Contrast Angled OLED Status Display ("SCAN PASS" -> "SCANNING..." -> "✓ PASS VALID")
      const lcdRiser = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.16, 8), brushedSteelMat);
      lcdRiser.position.set(0, 0.11, -0.22);
      scannerConsole.add(lcdRiser);

      const lcdGroup = new THREE.Group();
      lcdGroup.position.set(0, 0.24, -0.22);
      lcdGroup.rotation.x = -0.26; // Angled gently upward toward approaching guest's eye line
      const lcdBezel = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.195, 0.044), ironSecurityMat);
      lcdGroup.add(lcdBezel);
      const lcdTrim = new THREE.Mesh(new THREE.BoxGeometry(0.324, 0.016, 0.05), brassMat);
      lcdTrim.position.y = 0.1;
      lcdGroup.add(lcdTrim);

      const lcdTextures: Record<ScannerScreenState, THREE.CanvasTexture | null> = {
        ready: createScannerScreenTexture(laneNumber, 'ready'),
        scanning: createScannerScreenTexture(laneNumber, 'scanning'),
        valid: createScannerScreenTexture(laneNumber, 'valid'),
      };
      const lcdMat = new THREE.MeshStandardMaterial({
        map: lcdTextures.ready,
        emissiveMap: lcdTextures.ready,
        emissive: 0xffffff,
        emissiveIntensity: 0.92,
        roughness: 0.18,
      });
      const lcdScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.275, 0.165), lcdMat);
      lcdScreen.position.set(0, 0, 0.025);
      lcdGroup.add(lcdScreen);
      scannerConsole.add(lcdGroup);

      markDynamicSubtree(scannerConsole);
      hg.add(scannerConsole);

      // Dedicated Front RFID Contactless Tap Badge & Status LED on upper cabinet nose
      const nfcBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.12), nfcBadgeMat);
      nfcBadge.position.set(0, 0.91, 0.668);
      hg.add(nfcBadge);
      const nfcLedMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      });
      const nfcLed = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), nfcLedMat);
      nfcLed.position.set(0.095, 0.96, 0.668);
      markDynamicSubtree(nfcLed);
      hg.add(nfcLed);

      // --- 2. RAISED EXIT STATUS BEACON DOME (NORTH DECK EDGE) ---
      const lampCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.105, 0.06, 12), brassMat);
      lampCollar.position.set(-0.1, 1.18, -0.52);
      hg.add(lampCollar);

      const lampMat = new THREE.MeshStandardMaterial({
        color: 0xffd275,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.2,
        roughness: 0.18,
      });
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 8), lampMat);
      lamp.position.set(-0.1, 1.245, -0.52);
      hg.add(lamp);

      const lampHaloMat = mats.gEmer.clone();
      lampHaloMat.opacity = 0.24;
      const lampHalo = new THREE.Sprite(lampHaloMat);
      lampHalo.position.set(-0.1, 1.245, -0.52);
      lampHalo.scale.set(0.74, 0.74, 1);
      hg.add(lampHalo);

      markDynamicSubtree(lamp);
      markDynamicSubtree(lampHalo);

      // --- 3. MOTORIZED BI-PARTING TEMPERED-GLASS SPEED-GATE WINGS (ZERO TRIPPING STICKS!) ---
      // Paired glass leaves mounted cleanly to left cabinet (hIdx - 1) & right cabinet (hIdx)
      const lockRingMat = new THREE.MeshStandardMaterial({
        color: 0xffc857,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.15,
        roughness: 0.22,
      });
      const wingLedMat = new THREE.MeshStandardMaterial({
        color: 0xffc857,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.2,
        roughness: 0.2,
      });
      const leftCabinet = housingGroups[hIdx - 1];
      const leftCabinetX = housingXs[hIdx - 1];
      const rightCabinetX = hx;
      const laneCenterX = (leftCabinetX + rightCabinetX) * 0.5;
      const leftWing = buildSpeedGateWing(leftCabinet, 1, wingLedMat, lockRingMat);
      const rightWing = buildSpeedGateWing(hg, -1, wingLedMat, lockRingMat);

      // Register exact dynamic Y-rotated OBB colliders for both tempered-glass leaves (playerOnly=true so NPCs keep steady flow)
      const leftObb0 = computeSpeedGateWingOBB(leftCabinetX, 1, 0);
      const rightObb0 = computeSpeedGateWingOBB(rightCabinetX, -1, 0);
      const leftWingColIdx = collisionWorld.allocDynamicOrientedBox(
        leftObb0.cx,
        leftObb0.cy,
        leftObb0.cz,
        leftObb0.sx,
        leftObb0.sy,
        leftObb0.sz,
        leftObb0.yaw,
        true,
        true
      );
      const rightWingColIdx = collisionWorld.allocDynamicOrientedBox(
        rightObb0.cx,
        rightObb0.cy,
        rightObb0.cz,
        rightObb0.sx,
        rightObb0.sy,
        rightObb0.sz,
        rightObb0.yaw,
        true,
        true
      );

      const gArrow = gantryArrows[laneIdx];
      turnstiles.push({
        leftWing,
        rightWing,
        leftWingColIdx,
        rightWingColIdx,
        leftCabinetX,
        rightCabinetX,
        laneCenterX,
        openAngle: 0,
        openVel: 0,
        targetOpenAngle: 0,
        wingLedMat,
        lampMat,
        lampHalo,
        lampHaloMat,
        frontLedMat,
        scannerRingMat,
        lockRingMat,
        nfcLedMat,
        scanBeam,
        scanBeamMat,
        scanPulseRing,
        scanPulseMat,
        lcdMat,
        lcdTextures,
        lcdState: 'ready',
        gantryArrow: gArrow.mesh,
        gantryArrowMat: gArrow.mat,
        gantryArrowBaseY: gArrow.baseY,
        scanTimer: 0,
        scanDuration: 2.1,
        flashTimer: 0,
      });
    }

    root.add(hg);
  });

  // Full-height 2.65m anti-jump wrought-iron & tempered-glass security screens sealing BOTH gaps
  // between outer turnstile housings (x=±3.4) and the twin kiosks (x=±4.35, z=53.85) so nobody can vault in
  for (const s of [-1, 1]) {
    const railGroup = new THREE.Group();
    const pStart = new THREE.Vector3(s * 3.45, 0.12, 53.0);
    const pEnd = new THREE.Vector3(s * 4.42, 0.12, 53.95);
    const mid = pStart.clone().lerp(pEnd, 0.5);
    const len = pStart.distanceTo(pEnd);
    const yaw = Math.atan2(pEnd.x - pStart.x, pEnd.z - pStart.z);

    railGroup.position.copy(mid);
    railGroup.rotation.y = yaw;
    // Lower stone/maroon security kick-wall
    const lowerWall = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.78, len), mats.marM);
    lowerWall.position.y = 0.39;
    railGroup.add(lowerWall);
    // Tempered security glass upper barrier screen
    const glassScreen = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.72, len - 0.12), securityGlassMat);
    glassScreen.position.y = 1.68;
    railGroup.add(glassScreen);
    // Wrought-iron top/mid rails & spear-tipped vertical bars
    for (const ry of [0.82, 1.72, 2.58]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, len), ironSecurityMat);
      bar.position.y = ry;
      railGroup.add(bar);
    }
    const barCount = Math.max(4, Math.round(len / 0.24));
    for (let bi = 0; bi <= barCount; bi++) {
      const bz = -len * 0.5 + (bi / barCount) * len;
      const picket = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.92, 0.04), ironSecurityMat);
      picket.position.set(0, 1.72, bz);
      railGroup.add(picket);
      const finial = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.14, 4), brassMat);
      finial.position.set(0, 2.72, bz);
      railGroup.add(finial);
    }
    root.add(railGroup);
    collisionWorld.addOrientedBox(mid.x, 1.38, mid.z, 0.32, 2.76, len + 0.15, yaw, true);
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
  const _colCyan = new THREE.Color(0x67e8f9);
  const _colCyanEm = new THREE.Color(0x06b6d4);
  const _colBrightCyan = new THREE.Color(0xc8fcff);
  const _colEmer = new THREE.Color(0x6ee7b7);
  const _colEmerEm = new THREE.Color(0x10b981);

  let hoveredKiosk: -1 | 0 | 1 = -1;

  const setLcdState = (ts: TurnstileLaneState, nextState: ScannerScreenState) => {
    if (ts.lcdState === nextState) return;
    ts.lcdState = nextState;
    const tex = ts.lcdTextures[nextState];
    if (tex) {
      ts.lcdMat.map = tex;
      ts.lcdMat.emissiveMap = tex;
      ts.lcdMat.needsUpdate = true;
    }
  };

  const WING_OPEN_RAD = SPEED_GATE_WING_SPEC.openAngleRad;

  const triggerTurnstile = (laneIndex: number, isPlayer = false) => {
    const idx = Math.max(0, Math.min(turnstiles.length - 1, laneIndex));
    const ts = turnstiles[idx];
    if (!ts) return;
    ts.scanDuration = isPlayer ? 3.6 : 2.15;
    ts.scanTimer = ts.scanDuration;
    ts.flashTimer = ts.scanDuration;
  };

  const triggerCashierPay = (kioskIndex: 0 | 1) => {
    const c = cashiers[kioskIndex];
    if (!c) return;
    c.payTimer = 2.0;
  };

  const triggerPlayerGateUnlock = () => {
    // Run full scan verification & glide all 4 bi-parting speed-gate glass wings wide open
    turnstiles.forEach((ts) => {
      ts.scanDuration = 4.2;
      ts.scanTimer = 4.2;
      ts.flashTimer = 4.2;
    });
    cashiers.forEach((c) => {
      c.payTimer = 2.6;
    });
  };

  const isLaneOpen = (laneIndex: number): boolean => {
    const ts = turnstiles[laneIndex];
    if (!ts) return false;
    return ts.scanTimer > 0.35 || ts.openAngle > 0.95;
  };

  const setHovered = (kioskIndex: -1 | 0 | 1) => {
    hoveredKiosk = kioskIndex;
  };

  const setEco = (eco: boolean) => {
    for (let i = 0; i < ecoDecor.length; i++) {
      ecoDecor[i].visible = !eco;
    }
  };

  const update = (t: number, dt: number, playerPos?: THREE.Vector3 | null) => {
    const clampedDt = Math.min(dt, 0.05);
    const gateZ = SPEED_GATE_WING_SPEC.turnstileZ + SPEED_GATE_WING_SPEC.pivotOffsetZ;

    // 1. Multi-stage Optical QR/RFID Pass Scanner Animation + Bi-Parting Glass Speed-Gate Servo Wings
    for (let i = 0; i < turnstiles.length; i++) {
      const ts = turnstiles[i];

      // Infrared (IR) presence safety beam: never slam glass wings onto a player currently walking through an open lane
      const playerInsideOpenLane =
        !!playerPos &&
        ts.openAngle > 0.6 &&
        Math.abs(playerPos.x - ts.laneCenterX) < 0.74 &&
        Math.abs(playerPos.z - gateZ) < 0.92;
      if (playerInsideOpenLane) {
        ts.scanTimer = Math.max(ts.scanTimer, 0.72);
        ts.flashTimer = Math.max(ts.flashTimer, 0.72);
      }

      if (ts.scanTimer > 0) {
        ts.scanTimer = Math.max(0, ts.scanTimer - dt);
        ts.flashTimer = ts.scanTimer;
        const elapsed = ts.scanDuration - ts.scanTimer;
        const readingWindow = 0.28; // Snappy 0.28s optical QR read before swinging wings wide open

        if (elapsed < readingWindow) {
          // STAGE 1: ACTIVE READING — rapid laser sweep + bright white-cyan pulse + "SCANNING PASS..."
          const u = elapsed / readingWindow;
          setLcdState(ts, 'scanning');
          ts.targetOpenAngle = 0;

          ts.scanBeam.position.z = 0.015 + Math.sin(u * Math.PI * 4) * 0.088;
          ts.scanBeam.scale.set(1.04, 1.8, 1.9);
          ts.scanBeamMat.color.copy(_colBrightCyan);
          ts.scanBeamMat.opacity = 0.96;

          ts.scanPulseRing.visible = true;
          ts.scanPulseRing.position.y = 0.072 + u * 0.085;
          const rScale = 0.65 + u * 0.52;
          ts.scanPulseRing.scale.set(rScale, rScale, 1);
          ts.scanPulseMat.color.copy(_colBrightCyan);
          ts.scanPulseMat.opacity = 0.85 * (1 - u * 0.25);

          ts.scannerRingMat.color.copy(_colBrightCyan);
          ts.scannerRingMat.emissive.copy(_colCyanEm);
          ts.scannerRingMat.emissiveIntensity = 2.6 + Math.sin(u * Math.PI * 6) * 0.6;

          ts.frontLedMat.color.copy(_colBrightCyan);
          ts.frontLedMat.emissive.copy(_colCyanEm);
          ts.frontLedMat.emissiveIntensity = 2.4;

          ts.nfcLedMat.color.copy(_colBrightCyan);
          ts.nfcLedMat.emissive.copy(_colCyanEm);
          ts.nfcLedMat.emissiveIntensity = 2.8;

          ts.lockRingMat.color.copy(_colCyan);
          ts.lockRingMat.emissive.copy(_colCyanEm);
          ts.lockRingMat.emissiveIntensity = 2.0;

          ts.wingLedMat.color.copy(_colBrightCyan);
          ts.wingLedMat.emissive.copy(_colCyanEm);
          ts.wingLedMat.emissiveIntensity = 2.4;

          ts.lampMat.color.copy(_colBrightCyan);
          ts.lampMat.emissive.copy(_colCyanEm);
          ts.lampMat.emissiveIntensity = 2.2;
        } else {
          // STAGE 2: PASS VERIFIED / GATES WIDE OPEN — wings glide flush along cabinets + emerald glow
          const validElapsed = elapsed - readingWindow;
          const fadeOut = THREE.MathUtils.clamp(ts.scanTimer / 0.45, 0, 1);
          setLcdState(ts, 'valid');
          // Keep both glass wings wide open until the final 0.32s, then glide smoothly closed behind guest
          ts.targetOpenAngle = ts.scanTimer > 0.32 ? WING_OPEN_RAD : 0;

          // Rising holographic verification ring completes smoothly over the first 0.55s of verified phase
          const ringU = THREE.MathUtils.clamp(validElapsed / 0.55, 0, 1);
          if (ringU < 1) {
            ts.scanPulseRing.visible = true;
            ts.scanPulseRing.position.y = 0.155 + ringU * 0.14;
            const rScale = 1.15 + ringU * 0.55;
            ts.scanPulseRing.scale.set(rScale, rScale, 1);
            ts.scanPulseMat.color.copy(_colEmer);
            ts.scanPulseMat.opacity = (1 - ringU) * 0.9;
          } else {
            ts.scanPulseRing.visible = false;
          }

          ts.scanBeam.position.z = 0.015 + Math.sin(t * 2.4 + i) * 0.03;
          ts.scanBeam.scale.set(1.0, 1.35, 1.4);
          ts.scanBeamMat.color.lerpColors(_colCyan, _colEmer, fadeOut);
          ts.scanBeamMat.opacity = 0.65 + fadeOut * 0.3;

          ts.scannerRingMat.color.lerpColors(_colCyan, _colEmer, fadeOut);
          ts.scannerRingMat.emissive.lerpColors(_colCyanEm, _colEmerEm, fadeOut);
          ts.scannerRingMat.emissiveIntensity = 1.3 + fadeOut * 1.45;

          ts.frontLedMat.color.lerpColors(_colCyan, _colEmer, fadeOut);
          ts.frontLedMat.emissive.lerpColors(_colCyanEm, _colEmerEm, fadeOut);
          ts.frontLedMat.emissiveIntensity = 1.15 + fadeOut * 1.55;

          ts.nfcLedMat.color.lerpColors(_colCyan, _colEmer, fadeOut);
          ts.nfcLedMat.emissive.lerpColors(_colCyanEm, _colEmerEm, fadeOut);
          ts.nfcLedMat.emissiveIntensity = 1.4 + fadeOut * 1.6;

          ts.lockRingMat.color.lerpColors(_colAmber, _colEmer, fadeOut);
          ts.lockRingMat.emissive.lerpColors(_colAmberEm, _colEmerEm, fadeOut);
          ts.lockRingMat.emissiveIntensity = 1.15 + fadeOut * 1.85;

          ts.wingLedMat.color.lerpColors(_colAmber, _colEmer, fadeOut);
          ts.wingLedMat.emissive.lerpColors(_colAmberEm, _colEmerEm, fadeOut);
          ts.wingLedMat.emissiveIntensity = 1.2 + fadeOut * 1.75;

          ts.lampMat.color.lerpColors(_colAmber, _colEmer, fadeOut);
          ts.lampMat.emissive.lerpColors(_colAmberEm, _colEmerEm, fadeOut);
          ts.lampMat.emissiveIntensity = 1.2 + fadeOut * 1.65;

          ts.lampHaloMat.opacity = 0.22 + fadeOut * 0.68;
          const sc = 0.72 + fadeOut * 0.62;
          ts.lampHalo.scale.set(sc, sc, 1);

          // Overhead gantry lane arrow pulses bright emerald & bobs gently downward to invite guest through
          ts.gantryArrowMat.emissiveIntensity = 1.3 + fadeOut * 1.9 + Math.sin(t * 14) * 0.35 * fadeOut;
          ts.gantryArrow.position.y = ts.gantryArrowBaseY - Math.abs(Math.sin(t * 7.5)) * 0.032 * fadeOut;
          const aSc = 1.0 + fadeOut * 0.18;
          ts.gantryArrow.scale.set(aSc, aSc, aSc);
        }
      } else {
        // STAGE 0: READY STANDBY — glass wings closed neatly at waist-chest height + alive sweeping cyan laser
        setLcdState(ts, 'ready');
        ts.targetOpenAngle = 0;
        const sweep = Math.sin(t * 2.35 + i * 1.35);
        const breath = 0.5 + 0.5 * Math.sin(t * 2.1 + i * 1.1);

        ts.scanBeam.position.z = 0.015 + sweep * 0.082;
        ts.scanBeam.scale.set(1, 1, 1);
        ts.scanBeamMat.color.copy(_colCyan);
        ts.scanBeamMat.opacity = 0.58 + (1 - Math.abs(sweep)) * 0.28;

        ts.scanPulseRing.visible = false;

        ts.scannerRingMat.color.copy(_colCyan);
        ts.scannerRingMat.emissive.copy(_colCyanEm);
        ts.scannerRingMat.emissiveIntensity = 1.05 + breath * 0.45;

        ts.frontLedMat.color.copy(_colCyan);
        ts.frontLedMat.emissive.copy(_colCyanEm);
        ts.frontLedMat.emissiveIntensity = 0.95 + breath * 0.35;

        ts.nfcLedMat.color.copy(_colCyan);
        ts.nfcLedMat.emissive.copy(_colCyanEm);
        ts.nfcLedMat.emissiveIntensity = 1.1 + breath * 0.4;

        ts.lockRingMat.color.copy(_colAmber);
        ts.lockRingMat.emissive.copy(_colAmberEm);
        ts.lockRingMat.emissiveIntensity = 1.05 + breath * 0.25;

        ts.wingLedMat.color.copy(_colAmber);
        ts.wingLedMat.emissive.copy(_colAmberEm);
        ts.wingLedMat.emissiveIntensity = 1.05 + breath * 0.25;

        ts.lampMat.color.copy(_colAmber);
        ts.lampMat.emissive.copy(_colAmberEm);
        ts.lampMat.emissiveIntensity = 1.15 + Math.sin(t * 2.2 + i) * 0.15;
        ts.lampHaloMat.opacity = 0.18;
        ts.lampHalo.scale.set(0.68, 0.68, 1);

        // Gentle inviting breath on overhead lane-open arrow
        ts.gantryArrowMat.emissiveIntensity = 1.15 + Math.sin(t * 2.4 + i * 0.8) * 0.22;
        ts.gantryArrow.position.y = ts.gantryArrowBaseY;
        ts.gantryArrow.scale.set(1, 1, 1);
      }

      // Smooth critically-damped servo swing physics for both tempered-glass speed-gate wings
      const opening = ts.targetOpenAngle > ts.openAngle;
      const springK = opening ? 64.0 : 34.0;
      const springDamp = opening ? 14.5 : 11.2;
      const accel = (ts.targetOpenAngle - ts.openAngle) * springK - ts.openVel * springDamp;
      ts.openVel += accel * clampedDt;
      ts.openAngle = THREE.MathUtils.clamp(ts.openAngle + ts.openVel * clampedDt, 0, WING_OPEN_RAD + 0.02);
      // Left wing swings +Y (forward into -Z), right wing swings -Y (forward into -Z)
      ts.leftWing.rotation.y = ts.openAngle;
      ts.rightWing.rotation.y = -ts.openAngle;

      // Keep both dynamic glass-wing OBB colliders in exact 1:1 geometric lockstep with the visual leaves
      const leftObb = computeSpeedGateWingOBB(ts.leftCabinetX, 1, ts.openAngle);
      const rightObb = computeSpeedGateWingOBB(ts.rightCabinetX, -1, ts.openAngle);
      collisionWorld.updateDynamicOrientedBox(ts.leftWingColIdx, leftObb.cx, leftObb.cz, leftObb.yaw, true);
      collisionWorld.updateDynamicOrientedBox(ts.rightWingColIdx, rightObb.cx, rightObb.cz, rightObb.yaw, true);
    }

    // Sync West end-cap front LED bar cleanly with Lane 0
    if (westEndLedMat && turnstiles[0]) {
      westEndLedMat.color.copy(turnstiles[0].frontLedMat.color);
      westEndLedMat.emissive.copy(turnstiles[0].frontLedMat.emissive);
      westEndLedMat.emissiveIntensity = turnstiles[0].frontLedMat.emissiveIntensity;
    }

    // 1B. Smooth surveillance pan & subtle REC LED pulse on dual overhead gantry CCTV domes
    for (let i = 0; i < cctvHeads.length; i++) {
      const cam = cctvHeads[i];
      cam.head.rotation.y = Math.sin(t * 0.55 + cam.phase) * 0.48;
      cam.recLed.visible = Math.sin(t * 3.4 + cam.phase) > -0.35;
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
    isLaneOpen,
    update,
    setEco,
  };
}
