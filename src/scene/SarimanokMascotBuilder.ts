import * as THREE from 'three';
import { createFeatherBladeGeometry } from './ManokSculptor';
import type { LightingMood } from '../utils/uiState';

/**
 * Shared world placement & spec for "Sari", the cute young Sarimanok official park mascot.
 * Positioned in the sunlit NE quadrant of the Tarangkahan ng San Pedro Welcome Arch Court —
 * warmly greeting guests right as they step through the main entrance arch, completely clear
 * of Dap-ay Feast Hall, the central processional carpet, and all street lamps & arch pillars.
 */
export const SARIMANOK_MASCOT_SPEC = {
  id: 'sari',
  name: 'Sari · Little Sarimanok Mascot',
  x: 5.9,
  y: 0.124, // Flush on top of the Entrance Arch Court cobblestone surface (top = 0.124m)
  z: 39.6,
  baseYaw: -1.16, // Faces West-Southwest toward guests stepping through Tarangkahan ng San Pedro
  medallionRadius: 1.05,
  collisionRadius: 0.62,
  signOffsetX: 1.42,
  signOffsetZ: -0.22,
  signCollisionRadius: 0.24,
} as const;

export interface SarimanokMascotRuntime {
  group: THREE.Group;
  clickTargets: THREE.Object3D[];
  setHovered: (hovered: boolean) => void;
  setMood: (mood: LightingMood) => void;
  setEco: (eco: boolean) => void;
  triggerGreet: () => void;
  notifySelfiePose: (guestX: number, guestZ: number, flashFired: boolean) => void;
  update: (t: number, dt: number, focusPos?: THREE.Vector3 | null) => void;
}

interface MascotTextures {
  headFaceMap: THREE.CanvasTexture | null;
  eyeIrisMap: THREE.CanvasTexture | null;
  beakGradientMap: THREE.CanvasTexture | null;
  plushFleeceBump: THREE.CanvasTexture | null;
  plushCrimsonMap: THREE.CanvasTexture | null;
  bellyCreamMap: THREE.CanvasTexture | null;
  vestOkirMap: THREE.CanvasTexture | null;
  scarfOkirMap: THREE.CanvasTexture | null;
  medallionFloor: THREE.CanvasTexture | null;
  signBoard: THREE.CanvasTexture | null;
}

let cachedMascotTex: MascotTextures | null = null;

export function resetSarimanokMascotCaches(): void {
  cachedMascotTex = null;
}

function makeTex(
  w: number,
  h: number,
  isColor: boolean,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  maxAniso = 4,
  clamp = false
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

function getMascotTextures(maxAniso: number): MascotTextures {
  if (cachedMascotTex) return cachedMascotTex;

  // 1. Fine Velour / Plush Mascot Micro-Fleece Fiber Bump Map (gives genuine huggable costume texture!)
  const plushFleeceBump = makeTex(
    256,
    256,
    false,
    (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      // Soft deterministic plush velour pile grain
      for (let i = 0; i < 4200; i++) {
        const s1 = Math.sin(i * 12.9898) * 43758.5453;
        const s2 = Math.sin(i * 78.233) * 43758.5453;
        const s3 = Math.sin(i * 39.425) * 43758.5453;
        const x = (s1 - Math.floor(s1)) * w;
        const y = (s2 - Math.floor(s2)) * h;
        const v = Math.floor(104 + (s3 - Math.floor(s3)) * 52);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2.2, 2.2);
      }
      // Subtle quilted soft feather-tuft dimples
      ctx.strokeStyle = 'rgba(98, 98, 98, 0.25)';
      ctx.lineWidth = 1.4;
      for (let y = 16; y < h; y += 32) {
        const ox = ((y / 32) % 2) * 16;
        for (let x = -16; x < w + 16; x += 32) {
          ctx.beginPath();
          ctx.arc(x + ox, y, 12, 0.2 * Math.PI, 0.8 * Math.PI);
          ctx.stroke();
        }
      }
    },
    maxAniso
  );

  // 2. Seamless UV-Mapped Plush Head Texture (u=0.5 is Front +Z, v=0 top crown, v=1 bottom chin!)
  //    Warm hibiscus-crimson velvety plush hood with a super-cute scalloped heart-shaped cream face mask,
  //    soft golden-turquoise temple trim, and airbrushed rosy cheek blushes!
  const headFaceMap = makeTex(
    512,
    512,
    true,
    (ctx, w, h) => {
      // Base rich plush hibiscus-crimson hood
      const hoodGrad = ctx.createLinearGradient(0, 0, 0, h);
      hoodGrad.addColorStop(0.0, '#c21a42');
      hoodGrad.addColorStop(0.45, '#df2954');
      hoodGrad.addColorStop(0.85, '#c91f48');
      hoodGrad.addColorStop(1.0, '#a31538');
      ctx.fillStyle = hoodGrad;
      ctx.fillRect(0, 0, w, h);

      // Subtle darker stitched hood paneling on back & sides
      ctx.strokeStyle = 'rgba(116, 12, 36, 0.22)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 0);
      ctx.lineTo(w * 0.5, h * 0.34);
      ctx.stroke();

      // Soft golden-amber feathered halo border around the face mask
      const drawFaceHeart = (scaleX: number, scaleY: number, yShift: number) => {
        const cx = w * 0.5;
        ctx.beginPath();
        // Top cute widow's peak dip between eyes
        ctx.moveTo(cx, h * (0.37 + yShift));
        // Right brow arch -> plush wide right cheek -> soft chin
        ctx.bezierCurveTo(
          cx + w * 0.08 * scaleX,
          h * (0.27 + yShift),
          cx + w * 0.24 * scaleX,
          h * (0.35 + yShift),
          cx + w * 0.23 * scaleX,
          h * (0.56 + yShift * scaleY)
        );
        ctx.bezierCurveTo(
          cx + w * 0.24 * scaleX,
          h * (0.76 + yShift),
          cx + w * 0.11 * scaleX,
          h * (0.87 + yShift),
          cx,
          h * (0.87 + yShift)
        );
        // Chin -> plush wide left cheek -> left brow arch -> widow's peak
        ctx.bezierCurveTo(
          cx - w * 0.11 * scaleX,
          h * (0.87 + yShift),
          cx - w * 0.24 * scaleX,
          h * (0.76 + yShift),
          cx - w * 0.23 * scaleX,
          h * (0.56 + yShift * scaleY)
        );
        ctx.bezierCurveTo(
          cx - w * 0.24 * scaleX,
          h * (0.35 + yShift),
          cx - w * 0.08 * scaleX,
          h * (0.27 + yShift),
          cx,
          h * (0.37 + yShift)
        );
        ctx.closePath();
      };

      // Soft warm golden-peach embroidered border ring framing the face mask
      drawFaceHeart(1.07, 1.04, -0.008);
      ctx.fillStyle = '#f8c456';
      ctx.fill();

      // Main luminous warm cream-ivory plush face mask
      drawFaceHeart(1.0, 1.0, 0.0);
      const faceGrad = ctx.createRadialGradient(w * 0.5, h * 0.55, 18, w * 0.5, h * 0.56, w * 0.25);
      faceGrad.addColorStop(0.0, '#fffdf7');
      faceGrad.addColorStop(0.7, '#fff3de');
      faceGrad.addColorStop(1.0, '#fce0bb');
      ctx.fillStyle = faceGrad;
      ctx.fill();

      // Soft airbrushed coral-peach rosy cheek blushes (symmetrical on plump lower cheeks!)
      for (const side of [-1, 1]) {
        const bx = w * (0.5 + side * 0.135);
        const by = h * 0.625;
        const bg = ctx.createRadialGradient(bx, by, 4, bx, by, 34);
        bg.addColorStop(0.0, 'rgba(255, 118, 146, 0.62)');
        bg.addColorStop(0.55, 'rgba(255, 138, 160, 0.30)');
        bg.addColorStop(1.0, 'rgba(255, 150, 170, 0.0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.ellipse(bx, by, 34, 22, side * 0.12, 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft delicate curved eyebrows painted subtly above the eye sockets for warm, happy expression!
      ctx.strokeStyle = '#9c1c39';
      ctx.lineCap = 'round';
      ctx.lineWidth = 6.5;
      for (const side of [-1, 1]) {
        const ex = w * (0.5 + side * 0.088);
        const ey = h * 0.39;
        ctx.beginPath();
        ctx.moveTo(ex - side * 14, ey + 2);
        ctx.quadraticCurveTo(ex, ey - 10, ex + side * 15, ey + 4);
        ctx.stroke();
      }

      // Fine plush velour fiber speckles across entire head
      for (let i = 0; i < 2400; i++) {
        const s1 = Math.sin(i * 19.31) * 43758.5453;
        const s2 = Math.sin(i * 67.17) * 43758.5453;
        const x = (s1 - Math.floor(s1)) * w;
        const y = (s2 - Math.floor(s2)) * h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(60,10,20,0.04)';
        ctx.fillRect(x, y, 2, 2);
      }
    },
    maxAniso,
    true
  );

  // 3. Expressive High-Craft Theme-Park Mascot Eye Iris Texture (Warm Golden-Chestnut + Dual Sparkle!)
  const eyeIrisMap = makeTex(
    256,
    256,
    true,
    (ctx, w, h) => {
      const cx = w * 0.5;
      const cy = h * 0.5;
      // Clean pearl-white sclera background with subtle soft top shadow under eyelid
      const scGrad = ctx.createLinearGradient(0, 0, 0, h);
      scGrad.addColorStop(0.0, '#dce2ec');
      scGrad.addColorStop(0.24, '#ffffff');
      scGrad.addColorStop(1.0, '#faf6f0');
      ctx.fillStyle = scGrad;
      ctx.fillRect(0, 0, w, h);

      // Large adorable warm honey-chestnut iris (big Disney/Pixar mascot iris-to-sclera ratio!)
      const irisR = w * 0.36;
      const irisGrad = ctx.createRadialGradient(cx, cy + 8, irisR * 0.15, cx, cy, irisR);
      irisGrad.addColorStop(0.0, '#2a1106');
      irisGrad.addColorStop(0.48, '#6e2d0e');
      irisGrad.addColorStop(0.78, '#b85c18');
      irisGrad.addColorStop(0.92, '#4a1b08');
      irisGrad.addColorStop(1.0, '#260d04');
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
      ctx.fill();

      // Warm golden-amber lower iris crescent glow (makes eyes look alive & lovable!)
      const glowG = ctx.createRadialGradient(cx, cy + irisR * 0.48, 4, cx, cy + irisR * 0.48, irisR * 0.56);
      glowG.addColorStop(0.0, 'rgba(255, 206, 84, 0.92)');
      glowG.addColorStop(0.65, 'rgba(244, 152, 42, 0.42)');
      glowG.addColorStop(1.0, 'rgba(244, 152, 42, 0.0)');
      ctx.fillStyle = glowG;
      ctx.beginPath();
      ctx.arc(cx, cy + irisR * 0.38, irisR * 0.52, 0, Math.PI * 2);
      ctx.fill();

      // Deep glossy obsidian central pupil
      ctx.fillStyle = '#0d0912';
      ctx.beginPath();
      ctx.arc(cx, cy - 2, irisR * 0.56, 0, Math.PI * 2);
      ctx.fill();

      // Crisp primary big round specular catchlight + secondary tiny lower-left star sparkle!
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(cx + irisR * 0.32, cy - irisR * 0.32, irisR * 0.22, irisR * 0.18, -0.35, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx - irisR * 0.28, cy + irisR * 0.28, irisR * 0.095, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.beginPath();
      ctx.arc(cx + irisR * 0.44, cy - irisR * 0.08, irisR * 0.055, 0, Math.PI * 2);
      ctx.fill();
    },
    maxAniso,
    true
  );

  // 4. Warm Honey-Marigold Beak Gradient Texture (rich tangerine-amber at root -> sunny butter-gold at tip!)
  const beakGradientMap = makeTex(
    256,
    256,
    true,
    (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0.0, '#f08c18');
      g.addColorStop(0.45, '#ffad26');
      g.addColorStop(0.85, '#ffc848');
      g.addColorStop(1.0, '#ffe082');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // Subtle soft sunlit sheen line down upper bridge
      const ridge = ctx.createLinearGradient(w * 0.35, 0, w * 0.65, 0);
      ridge.addColorStop(0, 'rgba(255,248,215,0)');
      ridge.addColorStop(0.5, 'rgba(255,248,220,0.34)');
      ridge.addColorStop(1, 'rgba(255,248,215,0)');
      ctx.fillStyle = ridge;
      ctx.fillRect(w * 0.35, 0, w * 0.3, h);
    },
    maxAniso,
    true
  );

  // 5. Plush Hibiscus-Crimson Body Velour Albedo
  const plushCrimsonMap = makeTex(
    256,
    256,
    true,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#c61b44');
      grad.addColorStop(0.55, '#df2954');
      grad.addColorStop(1, '#eb3e66');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Soft subtle quilted plush feather scallops
      const rows = 8;
      const cols = 8;
      const rh = h / rows;
      const cw = w / cols;
      for (let r = 0; r <= rows; r++) {
        const ox = (r % 2) * (cw * 0.5);
        for (let c = -1; c <= cols + 1; c++) {
          const cx = c * cw + ox;
          const cy = r * rh;
          ctx.fillStyle = 'rgba(255, 224, 170, 0.08)';
          ctx.beginPath();
          ctx.arc(cx, cy, cw * 0.44, 0, Math.PI);
          ctx.fill();
          ctx.strokeStyle = 'rgba(130, 12, 38, 0.16)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(cx, cy, cw * 0.46, 0.14 * Math.PI, 0.86 * Math.PI);
          ctx.stroke();
        }
      }
    },
    maxAniso
  );

  // 6. Soft Warm Cream-Ivory Downy Belly Plush Albedo
  const bellyCreamMap = makeTex(
    256,
    256,
    true,
    (ctx, w, h) => {
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.42, 16, w * 0.5, h * 0.5, w * 0.62);
      grad.addColorStop(0, '#fffdf6');
      grad.addColorStop(0.68, '#ffefd6');
      grad.addColorStop(1, '#f7d6a8');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(218, 166, 108, 0.22)';
      ctx.lineWidth = 1.8;
      for (let y = 24; y < h; y += 28) {
        const ox = ((y / 28) % 2) * 18;
        for (let x = -16; x < w + 16; x += 36) {
          ctx.beginPath();
          ctx.arc(x + ox, y, 13, 0.2 * Math.PI, 0.8 * Math.PI);
          ctx.stroke();
        }
      }
    },
    maxAniso
  );

  // 7. Tailored Royal-Teal & Gold Embroidered Filipino Fiesta Mascot Vest Brocade!
  const vestOkirMap = makeTex(
    256,
    256,
    true,
    (ctx, w, h) => {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0.0, '#0d6f79');
      bg.addColorStop(0.5, '#118891');
      bg.addColorStop(1.0, '#095962');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Woven subtle brocade okir diamond-and-fern pattern
      ctx.strokeStyle = 'rgba(246, 206, 98, 0.34)';
      ctx.lineWidth = 2.4;
      for (let y = 24; y < h; y += 48) {
        for (let x = 24; x < w; x += 48) {
          ctx.beginPath();
          ctx.moveTo(x, y - 16);
          ctx.lineTo(x + 16, y);
          ctx.lineTo(x, y + 16);
          ctx.lineTo(x - 16, y);
          ctx.closePath();
          ctx.stroke();
          ctx.fillStyle = 'rgba(255, 224, 126, 0.32)';
          ctx.beginPath();
          ctx.arc(x, y, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Rich embroidered gold bottom hem band
      ctx.fillStyle = '#f2c348';
      ctx.fillRect(0, h - 26, w, 18);
      ctx.fillStyle = '#b41a3e';
      ctx.fillRect(0, h - 32, w, 6);
      ctx.fillStyle = '#ffe58c';
      ctx.fillRect(0, h - 18, w, 4);
    },
    maxAniso
  );

  // 8. Woven Maranao Okir Neckerchief Band Texture
  const scarfOkirMap = makeTex(
    256,
    128,
    true,
    (ctx, w, h) => {
      ctx.fillStyle = '#8b1634';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f5c542';
      ctx.fillRect(0, 8, w, 10);
      ctx.fillRect(0, h - 18, w, 10);
      ctx.fillStyle = '#18b5b8';
      ctx.fillRect(0, 22, w, 6);
      ctx.fillRect(0, h - 28, w, 6);
      for (let x = 16; x < w; x += 32) {
        ctx.fillStyle = '#ffdf78';
        ctx.beginPath();
        ctx.moveTo(x, h * 0.5 - 15);
        ctx.lineTo(x + 11, h * 0.5);
        ctx.lineTo(x, h * 0.5 + 15);
        ctx.lineTo(x - 11, h * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#18b5b8';
        ctx.beginPath();
        ctx.arc(x, h * 0.5, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    maxAniso
  );

  // 9. Ceremonial inlaid stone-and-brass circular photo-spot floor medallion
  const medallionFloor = makeTex(
    512,
    512,
    true,
    (ctx, w, h) => {
      const cx = w * 0.5;
      const cy = h * 0.5;
      ctx.fillStyle = '#d6c4a4';
      ctx.fillRect(0, 0, w, h);

      const baseG = ctx.createRadialGradient(cx, cy, 24, cx, cy, w * 0.49);
      baseG.addColorStop(0, '#f7eed9');
      baseG.addColorStop(0.68, '#e3d0ad');
      baseG.addColorStop(1, '#b89f78');
      ctx.fillStyle = baseG;
      ctx.beginPath();
      ctx.arc(cx, cy, w * 0.49, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#7e1730';
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.arc(cx, cy, w * 0.41, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#e8bf55';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(cx, cy, w * 0.45, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, w * 0.37, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(a);
        ctx.fillStyle = i % 2 === 0 ? '#dfb248' : '#12989b';
        ctx.beginPath();
        ctx.moveTo(0, -48);
        ctx.quadraticCurveTo(18, -110, 0, -162);
        ctx.quadraticCurveTo(-18, -110, 0, -48);
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = '#f2cc64';
      ctx.beginPath();
      ctx.arc(cx, cy, 44, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8b1e35';
      ctx.lineWidth = 5;
      ctx.stroke();
    },
    maxAniso,
    true
  );

  // 10. Charming "MEET SARI! · OFFICIAL PARK MASCOT" heritage timber & gold plaque
  const signBoard = makeTex(
    512,
    256,
    true,
    (ctx, w, h) => {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#4f1224');
      bg.addColorStop(0.5, '#68162e');
      bg.addColorStop(1, '#3d0c1a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#f0c85c';
      ctx.lineWidth = 10;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.strokeStyle = '#20b6b8';
      ctx.lineWidth = 3;
      ctx.strokeRect(24, 24, w - 48, h - 48);

      ctx.fillStyle = '#f6d67a';
      ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★  MEET OUR PARK MASCOT  ★', w * 0.5, 68);

      ctx.fillStyle = '#fff9ea';
      ctx.font = '800 58px "Cinzel", Georgia, serif';
      ctx.fillText('SARI', w * 0.5, 134);

      ctx.fillStyle = '#7ce8e4';
      ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Little Sarimanok of San Pedro', w * 0.5, 194);
    },
    maxAniso,
    true
  );

  cachedMascotTex = {
    headFaceMap,
    eyeIrisMap,
    beakGradientMap,
    plushFleeceBump,
    plushCrimsonMap,
    bellyCreamMap,
    vestOkirMap,
    scarfOkirMap,
    medallionFloor,
    signBoard,
  };
  return cachedMascotTex;
}

// =========================================================================
// CUSTOM SCULPTED MASCOT GEOMETRIES (Organic Contours — Zero Primitive Seams!)
// =========================================================================

/**
 * Sculpts ONE seamless plush mascot head with plump lower cheeks, soft rounded forehead,
 * gentle facial contour around the eye sockets, and UV mapping where u = 0.5 faces +Z (front)
 * and v = 0 is the crown (so our painted heart-shaped face mask aligns with zero distortion!).
 */
function buildSculptedMascotHeadGeo(): THREE.BufferGeometry {
  const segU = 36;
  const segV = 26;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = top crown (+Y), 1 = bottom chin (-Y)
    const phi = v * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU; // 0.5 = front (+Z), 0 / 1 = back (-Z)
      const theta = (u - 0.5) * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Base unit sphere direction (front = +Z when u = 0.5 -> theta = 0 -> cosT = 1)
      const nx = sinP * sinT;
      const ny = cosP;
      const nz = sinP * cosT;

      // Soft pear-cheek mascot head proportions: slightly narrower crown, adorable plump lower cheeks!
      let rx = 0.345;
      let ry = 0.335;
      let rz = 0.345;

      // Plump lower cheek fullness (v around 0.52..0.76 -> ny around -0.1..-0.55)
      const cheekBand = Math.exp(-Math.pow((v - 0.62) / 0.18, 2));
      const sideFactor = Math.pow(Math.abs(sinT), 0.75);
      const frontHalf = Math.max(0, cosT);
      rx += cheekBand * (0.056 * sideFactor + 0.02 * frontHalf);
      rz += cheekBand * 0.028 * frontHalf;

      // Slight cute muzzle cushion around beak root (u ~ 0.5, v ~ 0.60)
      const muzzleD = Math.hypot((u - 0.5) * 6.0, (v - 0.6) * 4.5);
      const muzzleLift = Math.exp(-muzzleD * muzzleD) * 0.022;

      // Subtle eye-socket relief so glossy oval mascot eyes nestle organically into the face!
      let socketIndent = 0;
      for (const side of [-1, 1]) {
        const dEye = Math.hypot((u - (0.5 + side * 0.082)) * 12.5, (v - 0.49) * 10.5);
        socketIndent += Math.exp(-dEye * dEye) * 0.016;
      }

      // Soft gently flattened plush chin base so head sits naturally on the neckerchief
      const chinFlatten = v > 0.84 ? (v - 0.84) * 0.18 : 0;

      const px = nx * rx;
      const py = ny * (ry - chinFlatten);
      const pz = nz * (rz + muzzleLift - socketIndent);

      positions.push(px, py, pz);
      uvs.push(u, 1 - v); // flipY = true in CanvasTexture -> uv.y=1 maps to canvas y=0 (top crown)
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = (iv + 1) * stride + iu;
      const c = (iv + 1) * stride + (iu + 1);
      const d = iv * stride + (iu + 1);
      // Outward CCW winding for right-handed (X=sinT, Y=cosP, Z=cosT)
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpts an adorable, smooth, curved smiling upper bird-mascot bill (NO sharp cone!).
 * Flows seamlessly from inside the plush muzzle cushion, widens into cheerful smiling cheek corners,
 * arches softly over the ridge, and rounds off into a blunt cute baby-Sarimanok bill tip!
 */
function buildSculptedUpperBeakGeo(): THREE.BufferGeometry {
  const segLen = 18;
  const segRing = 20;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segLen; i++) {
    const t = i / segLen; // 0 = tucked root inside face, 1 = smooth rounded front tip
    // Forward reach: z = -0.045 .. +0.165 (compact, cute youthful baby-bird proportion!)
    const z = THREE.MathUtils.lerp(-0.045, 0.165, Math.pow(t, 0.92));

    // Smooth elliptical width taper that stays plump & rounded right into the bill tip
    const tipRound = Math.sqrt(Math.max(0.0004, 1 - Math.pow(Math.max(0, (t - 0.18) / 0.82), 2.35)));
    const halfW = 0.128 * (0.94 + 0.12 * Math.sin(t * Math.PI * 0.7)) * tipRound;

    // Soft arched upper bill bridge curving gracefully downward at tip
    const topY = (0.068 * Math.pow(1 - t, 0.72) + 0.018 * Math.sin(t * Math.PI)) * tipRound - 0.018 * t * t;
    // Cheerful smiling bottom lip line: lifts upward near the mouth corners, gentle dip at front tip
    const botCenterY = -0.012 - 0.016 * Math.sin(t * Math.PI * 0.85) - 0.01 * t;
    const cornerSmileLift = 0.022 * Math.pow(1 - t, 1.35);

    for (let j = 0; j <= segRing; j++) {
      const a = (j / segRing) * Math.PI * 2;
      const ca = Math.cos(a); // -1 left .. +1 right
      const sa = Math.sin(a); // +1 top bridge, -1 underside palate

      const px = ca * halfW;
      let py: number;
      if (sa >= 0) {
        // Domed rounded upper bridge with soft ridge highlight
        const arch = Math.pow(sa, 0.78);
        const edgeY = botCenterY + cornerSmileLift * Math.abs(ca);
        py = edgeY + (topY - edgeY) * arch;
      } else {
        // Gently hollowed inner upper palate for a realistic smiling mouth gap!
        const edgeY = botCenterY + cornerSmileLift * Math.abs(ca);
        py = edgeY + sa * 0.008 * tipRound;
      }

      // Gently curve the rounded front lip back slightly at the outer corners
      const pz = z - 0.024 * ca * ca * (1 - t * 0.7);
      positions.push(px, py, pz);
      uvs.push(0.5 + ca * 0.45, 1 - t);
    }
  }

  const stride = segRing + 1;
  for (let i = 0; i < segLen; i++) {
    for (let j = 0; j < segRing; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      // Outward CCW winding as z increases (+Z forward, ring goes +X -> +Y -> -X -> -Y)
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpts a cute matching curved lower smiling bird-mascot bill that tucks smoothly
 * beneath the upper bill and rotates open gracefully when Sari chirps!
 */
function buildSculptedLowerBeakGeo(): THREE.BufferGeometry {
  const segLen = 14;
  const segRing = 16;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segLen; i++) {
    const t = i / segLen;
    const z = THREE.MathUtils.lerp(-0.02, 0.125, Math.pow(t, 0.94));
    const tipRound = Math.sqrt(Math.max(0.0004, 1 - Math.pow(t, 2.25)));
    const halfW = 0.098 * tipRound;
    const topRimY = 0.006 * (1 - t) - 0.008 * t;
    const chinBotY = -0.044 * Math.pow(1 - t, 0.65) * tipRound - 0.008;

    for (let j = 0; j <= segRing; j++) {
      const a = (j / segRing) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);

      const px = ca * halfW;
      const edgeY = topRimY + 0.012 * Math.abs(ca) * (1 - t);
      const py =
        sa >= 0
          ? edgeY - sa * 0.006 * tipRound
          : edgeY + (chinBotY - edgeY) * Math.pow(-sa, 0.78);
      const pz = z - 0.016 * ca * ca * (1 - t * 0.7);
      positions.push(px, py, pz);
      uvs.push(0.5 + ca * 0.45, 1 - t);
    }
  }

  const stride = segRing + 1;
  for (let i = 0; i < segLen; i++) {
    for (let j = 0; j < segRing; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds "Sari", the cute young Sarimanok official mascot of Tandang Mythos: San Pedro Edition.
 * Crafted like a real high-end theme-park walk-around plush mascot:
 *  - Seamless sculpted plush mascot head with velour cloth sheen & heart-shaped cream face mask
 *  - Smooth curved smiling baby-bird beak with happy open mouth interior & cute pink tongue
 *  - Large glossy theme-park eyes with radial honey-amber iris, eyelashes & blinking plush eyelids
 *  - Soft stitched 3-lobe baby comb + 3 sweeping Maranao okir silk-satin head plumes
 *  - Tailored Filipino Fiesta royal-teal & gold embroidered vest + Maranao neckerchief & Golden Key charm
 *  - Two-segment articulated plush waving wing-arms + 7-plume rainbow tail + oversized cushioned mascot feet
 */
export function buildSarimanokMascot(opts: {
  maxAniso?: number;
  glowGoldMat?: THREE.SpriteMaterial;
}): SarimanokMascotRuntime {
  const maxAniso = opts.maxAniso ?? 4;
  const tex = getMascotTextures(maxAniso);

  const root = new THREE.Group();
  root.name = 'SarimanokMascot_Sari';
  root.position.set(SARIMANOK_MASCOT_SPEC.x, SARIMANOK_MASCOT_SPEC.y, SARIMANOK_MASCOT_SPEC.z);
  root.rotation.y = SARIMANOK_MASCOT_SPEC.baseYaw;

  // -------------------------------------------------------------------------
  // 1. REALISTIC PLUSH VELOUR, SATIN PLUME & COSTUME PBR MATERIALS
  // -------------------------------------------------------------------------
  const headVelourMat = new THREE.MeshPhysicalMaterial({
    map: tex.headFaceMap,
    bumpMap: tex.plushFleeceBump,
    bumpScale: 0.009,
    color: 0xffffff,
    emissive: 0x261016,
    emissiveIntensity: 0.14,
    roughness: 0.84,
    metalness: 0.0,
    sheen: 0.82,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(0xffd6de),
  });

  const crimsonPlushMat = new THREE.MeshPhysicalMaterial({
    map: tex.plushCrimsonMap,
    bumpMap: tex.plushFleeceBump,
    bumpScale: 0.011,
    color: 0xff3b64,
    emissive: 0x3b0816,
    emissiveIntensity: 0.14,
    roughness: 0.85,
    metalness: 0.0,
    sheen: 0.85,
    sheenRoughness: 0.62,
    sheenColor: new THREE.Color(0xff9bb0),
  });

  const creamPlushMat = new THREE.MeshPhysicalMaterial({
    map: tex.bellyCreamMap,
    bumpMap: tex.plushFleeceBump,
    bumpScale: 0.01,
    color: 0xfffaf0,
    emissive: 0x302112,
    emissiveIntensity: 0.1,
    roughness: 0.88,
    metalness: 0.0,
    sheen: 0.88,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(0xfff4df),
  });

  const vestBrocadeMat = new THREE.MeshPhysicalMaterial({
    map: tex.vestOkirMap,
    bumpMap: tex.plushFleeceBump,
    bumpScale: 0.008,
    color: 0xffffff,
    emissive: 0x052c30,
    emissiveIntensity: 0.16,
    roughness: 0.66,
    metalness: 0.1,
    sheen: 0.65,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color(0x88f0ec),
    side: THREE.DoubleSide,
  });

  const scarfVelvetMat = new THREE.MeshPhysicalMaterial({
    map: tex.scarfOkirMap,
    bumpMap: tex.plushFleeceBump,
    bumpScale: 0.008,
    color: 0xffffff,
    roughness: 0.74,
    metalness: 0.05,
    sheen: 0.62,
    sheenRoughness: 0.58,
    sheenColor: new THREE.Color(0xffd699),
  });

  const beakMat = new THREE.MeshPhysicalMaterial({
    map: tex.beakGradientMap,
    color: 0xffffff,
    emissive: 0x6b3a06,
    emissiveIntensity: 0.14,
    roughness: 0.3,
    metalness: 0.05,
    clearcoat: 0.55,
    clearcoatRoughness: 0.24,
  });

  const mouthInnerMat = new THREE.MeshStandardMaterial({
    color: 0x6e1828,
    roughness: 0.72,
    metalness: 0.0,
  });

  const tonguePinkMat = new THREE.MeshStandardMaterial({
    color: 0xff7090,
    emissive: 0x521022,
    emissiveIntensity: 0.18,
    roughness: 0.55,
    metalness: 0.0,
  });

  const eyeGlossMat = new THREE.MeshPhysicalMaterial({
    map: tex.eyeIrisMap,
    color: 0xffffff,
    emissive: 0x22160c,
    emissiveIntensity: 0.12,
    roughness: 0.06,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const lashMat = new THREE.MeshStandardMaterial({
    color: 0x241019,
    roughness: 0.45,
    metalness: 0.0,
  });

  const eyelidPlushMat = new THREE.MeshPhysicalMaterial({
    color: 0xf9dcb8,
    roughness: 0.84,
    metalness: 0.0,
    sheen: 0.75,
    sheenColor: new THREE.Color(0xfff2dc),
  });

  const combPlushMat = new THREE.MeshPhysicalMaterial({
    color: 0xff3b54,
    emissive: 0x690d1c,
    emissiveIntensity: 0.18,
    bumpMap: tex.plushFleeceBump,
    bumpScale: 0.008,
    roughness: 0.78,
    metalness: 0.0,
    sheen: 0.8,
    sheenColor: new THREE.Color(0xff9eb0),
  });

  const turquoisePlumeMat = new THREE.MeshPhysicalMaterial({
    color: 0x16c8ca,
    emissive: 0x064f54,
    emissiveIntensity: 0.22,
    roughness: 0.38,
    metalness: 0.18,
    sheen: 0.6,
    sheenColor: new THREE.Color(0xa6fffc),
    clearcoat: 0.32,
  });

  const sunGoldPlumeMat = new THREE.MeshPhysicalMaterial({
    color: 0xffcf40,
    emissive: 0x854e08,
    emissiveIntensity: 0.22,
    roughness: 0.32,
    metalness: 0.36,
    sheen: 0.55,
    sheenColor: new THREE.Color(0xfff2b2),
    clearcoat: 0.36,
  });

  const magentaPlumeMat = new THREE.MeshPhysicalMaterial({
    color: 0xf43b7d,
    emissive: 0x620c2c,
    emissiveIntensity: 0.22,
    roughness: 0.4,
    metalness: 0.16,
    sheen: 0.6,
    sheenColor: new THREE.Color(0xffb5cf),
    clearcoat: 0.3,
  });

  const royalVioletPlumeMat = new THREE.MeshPhysicalMaterial({
    color: 0x9b44ec,
    emissive: 0x3b1069,
    emissiveIntensity: 0.22,
    roughness: 0.4,
    metalness: 0.18,
    sheen: 0.6,
    sheenColor: new THREE.Color(0xdeb8ff),
    clearcoat: 0.3,
  });

  const emeraldPlumeMat = new THREE.MeshPhysicalMaterial({
    color: 0x22c882,
    emissive: 0x084f32,
    emissiveIntensity: 0.2,
    roughness: 0.4,
    metalness: 0.16,
    sheen: 0.58,
    sheenColor: new THREE.Color(0xb0ffd8),
    clearcoat: 0.28,
  });

  const footPlushMat = new THREE.MeshPhysicalMaterial({
    color: 0xf89f28,
    emissive: 0x562c06,
    emissiveIntensity: 0.12,
    bumpMap: tex.plushFleeceBump,
    bumpScale: 0.008,
    roughness: 0.64,
    metalness: 0.02,
    sheen: 0.55,
    sheenColor: new THREE.Color(0xffe0a3),
  });

  const shoeSoleMat = new THREE.MeshStandardMaterial({
    color: 0x2a1c19,
    roughness: 0.88,
    metalness: 0.04,
  });

  const keyGoldMat = new THREE.MeshStandardMaterial({
    color: 0xffe074,
    emissive: 0x9e6e12,
    emissiveIntensity: 0.34,
    roughness: 0.18,
    metalness: 0.88,
  });

  const brassRimMat = new THREE.MeshStandardMaterial({
    color: 0xe6be5c,
    emissive: 0x6b4b0e,
    emissiveIntensity: 0.22,
    roughness: 0.24,
    metalness: 0.86,
  });

  const timberMat = new THREE.MeshStandardMaterial({
    color: 0x6b3e24,
    roughness: 0.68,
    metalness: 0.06,
  });

  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff5d6,
    emissive: 0xffc456,
    emissiveIntensity: 1.05,
    roughness: 0.32,
  });

  // -------------------------------------------------------------------------
  // 2. GROUNDED CEREMONIAL PHOTO-SPOT FLOOR MEDALLION & WELCOME PLAQUE
  // -------------------------------------------------------------------------
  const padGroup = new THREE.Group();
  const medR = SARIMANOK_MASCOT_SPEC.medallionRadius;

  const padDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(medR - 0.04, medR, 0.04, 32),
    new THREE.MeshStandardMaterial({
      map: tex.medallionFloor,
      color: 0xffffff,
      roughness: 0.56,
      metalness: 0.16,
    })
  );
  padDisc.position.y = 0.02;
  padDisc.receiveShadow = true;
  padGroup.add(padDisc);

  const padBrassRing = new THREE.Mesh(new THREE.TorusGeometry(medR - 0.01, 0.032, 8, 36), brassRimMat);
  padBrassRing.rotation.x = Math.PI / 2;
  padBrassRing.position.y = 0.036;
  padGroup.add(padBrassRing);

  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.64, 24),
    new THREE.MeshBasicMaterial({
      color: 0x160a10,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.044;
  padGroup.add(contactShadow);

  // Charming Compact "MEET SARI!" Heritage Standee Sign beside the medallion
  const signGroup = new THREE.Group();
  signGroup.position.set(SARIMANOK_MASCOT_SPEC.signOffsetX, 0, SARIMANOK_MASCOT_SPEC.signOffsetZ);
  signGroup.rotation.y = -0.26;

  const signBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.23, 0.14, 10), brassRimMat);
  signBase.position.y = 0.07;
  signBase.castShadow = true;
  signGroup.add(signBase);

  const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 1.38, 10), timberMat);
  signPost.position.y = 0.78;
  signPost.castShadow = true;
  signGroup.add(signPost);

  const signFrame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.48, 0.065), timberMat);
  signFrame.position.set(0, 1.18, 0);
  signFrame.castShadow = true;
  signGroup.add(signFrame);

  const signTrim = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.52, 0.042), brassRimMat);
  signTrim.position.set(0, 1.18, 0);
  signGroup.add(signTrim);

  const signFaceMat = new THREE.MeshStandardMaterial({
    map: tex.signBoard,
    emissiveMap: tex.signBoard,
    emissive: 0xffe4aa,
    emissiveIntensity: 0.28,
    roughness: 0.36,
  });
  for (const sz of [1, -1]) {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.43), signFaceMat);
    face.position.set(0, 1.18, sz * 0.036);
    if (sz < 0) face.rotation.y = Math.PI;
    signGroup.add(face);
  }

  const signLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.075, 0.19, 8), lanternGlowMat);
  signLantern.position.y = 1.56;
  signGroup.add(signLantern);
  const signCap = new THREE.Mesh(new THREE.ConeGeometry(0.135, 0.11, 8), brassRimMat);
  signCap.position.y = 1.7;
  signGroup.add(signCap);

  padGroup.add(signGroup);
  root.add(padGroup);

  // -------------------------------------------------------------------------
  // 3. REALISTIC THEME-PARK PLUSH MASCOT RIG ("SARI")
  // -------------------------------------------------------------------------
  const mascotActor = new THREE.Group();
  mascotActor.position.y = 0.04; // Grounded cleanly on top of the 0.04m medallion pad!
  root.add(mascotActor);

  // --- 3A. Padded Mascot Legs & Oversized Cushioned 3-Toed Bird Shoes (with Rubber Soles!) ---
  const buildMascotLeg = (side: -1 | 1): THREE.Group => {
    const legGrp = new THREE.Group();
    legGrp.position.set(side * 0.165, 0.4, 0.01);

    // Chubby plush feathered drumstick bloomers
    const thigh = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 12), crimsonPlushMat);
    thigh.scale.set(1.0, 1.08, 1.04);
    thigh.position.set(0, -0.04, 0);
    thigh.castShadow = true;
    legGrp.add(thigh);

    // Embroidered gold-and-teal plush ankle cuff
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.034, 8, 16), sunGoldPlumeMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.145;
    legGrp.add(cuff);

    // Sturdy padded plush orange-gold mascot lower leg
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.074, 0.22, 12), footPlushMat);
    shin.position.y = -0.255;
    shin.castShadow = true;
    legGrp.add(shin);

    // Cushioned plush shoe heel/instep
    const footBody = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), footPlushMat);
    footBody.scale.set(1.16, 0.56, 1.24);
    footBody.position.set(0, -0.34, 0.045);
    footBody.castShadow = true;
    legGrp.add(footBody);

    // 3 Oversized plump cushioned plush toes (rounded cartoon-mascot footwear silhouette!)
    const toeAngles = [-0.4, 0, 0.4];
    const toeLens = [0.13, 0.155, 0.13];
    for (let ti = 0; ti < 3; ti++) {
      const ang = toeAngles[ti];
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), footPlushMat);
      toe.scale.set(0.95, 0.72, 1.48);
      toe.rotation.y = ang;
      toe.position.set(
        Math.sin(ang) * (0.1 + toeLens[ti] * 0.2),
        -0.352,
        0.095 + Math.cos(ang) * toeLens[ti] * 0.65
      );
      toe.castShadow = true;
      legGrp.add(toe);
    }

    // Dark non-slip rubber mascot shoe sole flush at local y = -0.40 (world y = 0.04)
    const sole = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.152, 0.024, 16), shoeSoleMat);
    sole.scale.set(1.06, 1.0, 1.38);
    sole.position.set(0, -0.388, 0.085);
    legGrp.add(sole);

    return legGrp;
  };

  const leftLeg = buildMascotLeg(-1);
  const rightLeg = buildMascotLeg(1);
  mascotActor.add(leftLeg, rightLeg);

  // --- 3B. Huggable Plush Torso + Tailored Filipino Fiesta Bolero Vest + Golden Key Charm ---
  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.39, 0);
  mascotActor.add(bodyGroup);

  // Soft plump pear-shaped plush body (LatheGeometry with smooth continuous curves)
  const torsoProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.24, 0.03),
    new THREE.Vector2(0.39, 0.13),
    new THREE.Vector2(0.435, 0.28),
    new THREE.Vector2(0.405, 0.45),
    new THREE.Vector2(0.335, 0.61),
    new THREE.Vector2(0.245, 0.72),
    new THREE.Vector2(0.185, 0.79),
    new THREE.Vector2(0.0, 0.82),
  ];
  const torsoMesh = new THREE.Mesh(new THREE.LatheGeometry(torsoProfile, 28), crimsonPlushMat);
  torsoMesh.scale.set(1.0, 1.0, 1.04);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  bodyGroup.add(torsoMesh);

  // Soft warm fluffy cream plush tummy panel facing forward (+Z)
  const bellyPatch = new THREE.Mesh(new THREE.SphereGeometry(0.345, 22, 18), creamPlushMat);
  bellyPatch.scale.set(0.88, 1.04, 0.66);
  bellyPatch.position.set(0, 0.34, 0.22);
  bellyPatch.receiveShadow = true;
  bodyGroup.add(bellyPatch);

  // Tailored Open-Front Filipino Fiesta Mascot Vest (wraps back & flanks cleanly, framing the cream tummy!)
  const vestProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.415, 0.14),
    new THREE.Vector2(0.452, 0.29),
    new THREE.Vector2(0.422, 0.46),
    new THREE.Vector2(0.354, 0.62),
    new THREE.Vector2(0.268, 0.72),
  ];
  // Phi arc leaves front chest (+Z, where LatheGeometry phi=0 points) open (-0.68..+0.68 rad) while wrapping sides & back in brocade!
  const vestGeo = new THREE.LatheGeometry(vestProfile, 24, 0.68, Math.PI * 2 - 1.36);
  const vestMesh = new THREE.Mesh(vestGeo, vestBrocadeMat);
  vestMesh.scale.set(1.01, 1.0, 1.045);
  vestMesh.castShadow = true;
  vestMesh.receiveShadow = true;
  bodyGroup.add(vestMesh);

  // Embroidered gold lapel trim & cute polished brass fiesta buttons on both front vest edges
  for (const side of [-1, 1]) {
    const lapelCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.15, 0.71, 0.22),
      new THREE.Vector3(side * 0.24, 0.52, 0.31),
      new THREE.Vector3(side * 0.27, 0.32, 0.35),
      new THREE.Vector3(side * 0.25, 0.15, 0.33),
    ]);
    const lapelTrim = new THREE.Mesh(new THREE.TubeGeometry(lapelCurve, 12, 0.022, 6, false), sunGoldPlumeMat);
    bodyGroup.add(lapelTrim);

    // 2 cute shiny gold fiesta buttons down each lapel
    for (const [by, bz, bx] of [
      [0.48, 0.34, 0.255],
      [0.29, 0.375, 0.278],
    ]) {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), keyGoldMat);
      btn.scale.set(1.0, 1.0, 0.55);
      btn.position.set(side * bx, by, bz);
      bodyGroup.add(btn);
    }

    // Soft padded gold-trimmed shoulder cuff ring framing each articulated wing-arm
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.028, 8, 16), sunGoldPlumeMat);
    cuff.position.set(side * 0.34, 0.55, 0.03);
    cuff.rotation.y = side * Math.PI * 0.45;
    cuff.rotation.x = 0.12;
    bodyGroup.add(cuff);
  }

  // Jaunty Woven Maranao Heritage Neckerchief + Cute Dangling Golden Key of San Pedro Charm!
  const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.064, 12, 26), scarfVelvetMat);
  scarfRing.rotation.x = Math.PI / 2 + 0.14;
  scarfRing.position.set(0, 0.725, 0.025);
  scarfRing.castShadow = true;
  bodyGroup.add(scarfRing);

  // Cute front neckerchief knot + soft draped bandana triangle
  const scarfKnot = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), scarfVelvetMat);
  scarfKnot.scale.set(1.15, 0.85, 0.78);
  scarfKnot.position.set(0, 0.675, 0.265);
  bodyGroup.add(scarfKnot);

  const bandanaShape = new THREE.Shape();
  bandanaShape.moveTo(-0.14, 0.02);
  bandanaShape.lineTo(0.14, 0.02);
  bandanaShape.quadraticCurveTo(0.08, -0.16, 0, -0.22);
  bandanaShape.quadraticCurveTo(-0.08, -0.16, -0.14, 0.02);
  const bandanaGeo = new THREE.ExtrudeGeometry(bandanaShape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  const bandanaMesh = new THREE.Mesh(bandanaGeo, scarfVelvetMat);
  bandanaMesh.position.set(0, 0.66, 0.265);
  bandanaMesh.rotation.x = -0.22;
  bodyGroup.add(bandanaMesh);

  // Gleaming Miniature San Pedro Golden Key Charm dangling cleanly in front of neckerchief!
  const keyCharm = new THREE.Group();
  keyCharm.position.set(0, 0.65, 0.305);
  const keyBow = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.015, 8, 16), keyGoldMat);
  keyBow.position.y = -0.048;
  keyCharm.add(keyBow);
  const keyShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.13, 8), keyGoldMat);
  keyShaft.position.y = -0.14;
  keyCharm.add(keyShaft);
  const keyBit1 = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.02, 0.015), keyGoldMat);
  keyBit1.position.set(0.024, -0.18, 0);
  keyCharm.add(keyBit1);
  const keyBit2 = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.018, 0.015), keyGoldMat);
  keyBit2.position.set(0.018, -0.148, 0);
  keyCharm.add(keyBit2);
  bodyGroup.add(keyCharm);

  // --- 3C. Two-Segment Articulated Theme-Park Mascot Wing-Arms (Shoulder + Elbow/Wing-Hand!) ---
  interface WingRig {
    shoulder: THREE.Group;
    forearm: THREE.Group;
  }

  const buildMascotWingArm = (side: -1 | 1): WingRig => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.36, 0.55, 0.03);

    // Plush crimson upper arm emerging smoothly from vest cuff
    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.16, 8, 12), crimsonPlushMat);
    upperArm.position.set(side * 0.09, -0.1, 0);
    upperArm.rotation.z = side * 0.55;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    // Elbow / feathered wing-hand pivot so Sari waves naturally like a real theme-park mascot!
    const forearm = new THREE.Group();
    forearm.position.set(side * 0.18, -0.19, 0.02);
    shoulder.add(forearm);

    // Plump soft plush mitten-palm of the wing
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), crimsonPlushMat);
    palm.scale.set(0.92, 1.18, 0.62);
    palm.position.set(side * 0.07, -0.07, 0.01);
    palm.rotation.z = side * 0.35;
    palm.castShadow = true;
    forearm.add(palm);

    // Cute soft golden plush "thumb feather" for expressive mascot waving!
    const thumbFeather = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.075, 6, 8), sunGoldPlumeMat);
    thumbFeather.position.set(side * 0.04, 0.01, 0.055);
    thumbFeather.rotation.set(0.45, 0, -side * 0.55);
    forearm.add(thumbFeather);

    // 4 Lush Soft Rounded Scalloped Rainbow Wing-Tip Feathers (turquoise, gold, magenta, emerald)
    const wingMats = [turquoisePlumeMat, sunGoldPlumeMat, magentaPlumeMat, emeraldPlumeMat];
    for (let f = 0; f < 4; f++) {
      const fanAngle = -0.35 + f * 0.28;
      const len = 0.165 - Math.abs(f - 1.5) * 0.02;
      const feather = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), wingMats[f]);
      feather.scale.set(0.88, len / 0.055, 0.42);
      feather.position.set(
        side * (0.115 + Math.cos(fanAngle) * 0.065),
        -0.135 - f * 0.018,
        0.035 - f * 0.028
      );
      feather.rotation.z = side * (0.45 + fanAngle * 0.55);
      feather.rotation.y = side * (0.15 - f * 0.08);
      feather.castShadow = true;
      forearm.add(feather);
    }

    return { shoulder, forearm };
  };

  const leftWing = buildMascotWingArm(-1);
  const rightWing = buildMascotWingArm(1);
  bodyGroup.add(leftWing.shoulder, rightWing.shoulder);

  // --- 3D. Fluffy 7-Plume Baby Sarimanok Rainbow Tail Fan (Bustling Happily Behind Vest!) ---
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.24, -0.35);
  bodyGroup.add(tailPivot);

  // Cute plush crimson tail-root bustle cushion
  const tailBustle = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), crimsonPlushMat);
  tailBustle.scale.set(1.15, 0.9, 0.95);
  tailBustle.position.set(0, 0.04, -0.04);
  tailPivot.add(tailBustle);

  const tailPalette = [
    emeraldPlumeMat,
    turquoisePlumeMat,
    sunGoldPlumeMat,
    magentaPlumeMat,
    sunGoldPlumeMat,
    royalVioletPlumeMat,
    turquoisePlumeMat,
  ];
  for (let i = 0; i < 7; i++) {
    const u = (i - 3) / 3; // -1 .. +1
    const spreadX = u * 0.46;
    const archH = 0.64 - Math.abs(u) * 0.16;
    const backLen = 0.5 - Math.abs(u) * 0.09;

    const plumeGeo = createFeatherBladeGeometry({
      points: [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(spreadX * 0.4, archH * 0.5, -backLen * 0.52),
        new THREE.Vector3(spreadX * 0.84, archH * 0.94, -backLen * 0.88),
        new THREE.Vector3(spreadX * 1.04, archH * 0.78, -backLen * 1.12),
      ],
      segments: 14,
      maxWidth: 0.195,
      thickness: 0.036,
      camber: 0.022,
      bankAngle: u * 0.3,
      upHint: new THREE.Vector3(0, 1, 0),
      baseWidthFrac: 0.42,
      tipSharpness: 0.75, // Softer, rounder cute baby-mascot feather tips!
    });
    const plume = new THREE.Mesh(plumeGeo, tailPalette[i]);
    plume.castShadow = true;
    tailPivot.add(plume);

    // Golden okir drop-bead tip accent on the 5 central plumes
    if (i >= 1 && i <= 5) {
      const tipBead = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), sunGoldPlumeMat);
      tipBead.position.set(spreadX * 1.02, archH * 0.78, -backLen * 1.09);
      tailPivot.add(tipBead);
    }
  }

  // --- 3E. SEAMLESS SCULPTED ADORABLE MASCOT HEAD, GLOSSY EYES & CURVED SMILING BEAK ---
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.79, 0.03);
  bodyGroup.add(headPivot);

  // Seamless custom-sculpted plush mascot head with UV-painted heart face mask & rosy cheeks!
  const headMesh = new THREE.Mesh(buildSculptedMascotHeadGeo(), headVelourMat);
  headMesh.position.set(0, 0.31, 0);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  // Fluffy plush side-cheek feather tufts framing the mascot jawline (3 soft tufts each side!)
  for (const side of [-1, 1]) {
    const tuftSpecs: [number, number, number, number, THREE.Material][] = [
      [0.375, 0.255, 0.04, -1.18, crimsonPlushMat],
      [0.39, 0.205, 0.02, -1.42, turquoisePlumeMat],
      [0.365, 0.16, 0.01, -1.68, sunGoldPlumeMat],
    ];
    for (const [tx, ty, tz, rotZ, mat] of tuftSpecs) {
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), mat);
      tuft.scale.set(0.62, 1.48, 0.58);
      tuft.position.set(side * tx, ty, tz);
      tuft.rotation.z = side * rotZ;
      tuft.rotation.y = -side * 0.24;
      headPivot.add(tuft);
    }
  }

  // LARGE EXPRESSIVE GLOSSY THEME-PARK MASCOT EYES (Nestled Flush + Plush Blinking Eyelids!)
  const eyelidPivots: THREE.Group[] = [];
  const eyeDomeGeo = new THREE.SphereGeometry(0.098, 22, 18, -Math.PI * 0.5, Math.PI, 0, Math.PI);
  // Rotate hemisphere so its textured front pole faces +Z (default SphereGeometry phi=0 is -X..+X)
  eyeDomeGeo.rotateY(Math.PI * 0.5);

  const eyelidHoodGeo = new THREE.SphereGeometry(0.104, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);

  for (const side of [-1, 1]) {
    const eyeSocket = new THREE.Group();
    eyeSocket.position.set(side * 0.145, 0.335, 0.282);
    eyeSocket.rotation.y = side * 0.36;
    eyeSocket.rotation.x = -0.04;

    // Glossy domed oval mascot eye (with high-res honey-amber iris, pupil & dual sparkle!)
    const eyeMesh = new THREE.Mesh(eyeDomeGeo, eyeGlossMat);
    eyeMesh.scale.set(0.86, 1.06, 0.44);
    eyeSocket.add(eyeMesh);

    // Soft curved dark-plush upper lash line + 2 adorable upturned corner eyelashes!
    const lashRim = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.013, 6, 16, Math.PI * 0.88), lashMat);
    lashRim.scale.set(0.95, 1.12, 0.5);
    lashRim.position.set(0, 0.008, 0.036);
    lashRim.rotation.z = Math.PI * 0.06;
    eyeSocket.add(lashRim);

    for (let li = 0; li < 2; li++) {
      const lashTip = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.048, 6), lashMat);
      lashTip.position.set(side * (0.082 + li * 0.012), 0.058 - li * 0.028, 0.034);
      lashTip.rotation.z = -side * (0.68 + li * 0.32);
      eyeSocket.add(lashTip);
    }

    // Soft plush blinking eyelid hood (rotates cleanly from tucked back -Z to covering +Z eye dome!)
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.0, 0.004);
    lidPivot.rotation.x = -Math.PI * 0.44;
    const lidMesh = new THREE.Mesh(eyelidHoodGeo, eyelidPlushMat);
    lidMesh.scale.set(0.88, 1.08, 0.48);
    lidPivot.add(lidMesh);
    eyeSocket.add(lidPivot);
    eyelidPivots.push(lidPivot);

    headPivot.add(eyeSocket);
  }

  // ADORABLE SCULPTED CURVED SMILING BABY-SARIMANOK BEAK (NO CONE!) + HAPPY MOUTH & PINK TONGUE!
  const beakGroup = new THREE.Group();
  beakGroup.position.set(0, 0.232, 0.34);
  headPivot.add(beakGroup);

  const upperBeakMesh = new THREE.Mesh(buildSculptedUpperBeakGeo(), beakMat);
  upperBeakMesh.castShadow = true;
  upperBeakMesh.receiveShadow = true;
  beakGroup.add(upperBeakMesh);

  // Tiny soft cute sculpted nostril dimples on the upper bill bridge
  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), mouthInnerMat);
    nostril.scale.set(0.7, 0.55, 1.35);
    nostril.position.set(side * 0.036, 0.038, 0.036);
    beakGroup.add(nostril);
  }

  // Recessed warm dark-berry smiling mouth interior tucked right under upper palate
  const mouthCavity = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), mouthInnerMat);
  mouthCavity.scale.set(1.05, 0.42, 0.95);
  mouthCavity.position.set(0, -0.022, 0.022);
  beakGroup.add(mouthCavity);

  // Articulated Lower Smiling Beak + Cute Peeking Pink Plush Tongue!
  const lowerBeakPivot = new THREE.Group();
  lowerBeakPivot.position.set(0, -0.02, 0.005);
  lowerBeakPivot.rotation.x = 0.14; // Permanent warm friendly open-smile resting posture!
  beakGroup.add(lowerBeakPivot);

  const lowerBeakMesh = new THREE.Mesh(buildSculptedLowerBeakGeo(), beakMat);
  lowerBeakMesh.castShadow = true;
  lowerBeakPivot.add(lowerBeakMesh);

  const happyTongue = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 10), tonguePinkMat);
  happyTongue.scale.set(1.05, 0.36, 1.15);
  happyTongue.position.set(0, -0.004, 0.044);
  lowerBeakPivot.add(happyTongue);

  // --- 3F. Soft Stitched Plush Baby Comb + Fluffy Forehead Tuft + 3 Sweeping Okir Crown Plumes! ---
  const crestGroup = new THREE.Group();
  crestGroup.position.set(0, 0.625, 0.02);
  headPivot.add(crestGroup);

  // Cute fluffy golden-crimson forehead baby tuft swooping softly over the brow
  const browTuft = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), sunGoldPlumeMat);
  browTuft.scale.set(0.85, 0.68, 1.35);
  browTuft.position.set(0, 0.015, 0.215);
  browTuft.rotation.x = 0.42;
  crestGroup.add(browTuft);

  // Soft plush 3-lobe rounded baby comb (tucked cleanly into crown, zero sharp edges!)
  const combLobes: [number, number, number, number][] = [
    [0, 0.048, 0.115, 0.066],
    [0, 0.088, 0.015, 0.08],
    [0, 0.058, -0.088, 0.066],
  ];
  for (const [cx, cy, cz, cr] of combLobes) {
    const lobe = new THREE.Mesh(new THREE.SphereGeometry(cr, 14, 10), combPlushMat);
    lobe.scale.set(0.68, 1.18, 1.02);
    lobe.position.set(cx, cy, cz);
    lobe.castShadow = true;
    crestGroup.add(lobe);
  }

  // 3 Iconic Sweeping Silk-Satin Baby Sarimanok Okir Crown Plumes (sweeping back like a joyful hair-swoosh!)
  const crownSpecs: { xOff: number; zRot: number; h: number; back: number; mat: THREE.Material }[] = [
    { xOff: -0.058, zRot: 0.26, h: 0.39, back: -0.25, mat: turquoisePlumeMat },
    { xOff: 0.0, zRot: 0.0, h: 0.5, back: -0.3, mat: sunGoldPlumeMat },
    { xOff: 0.058, zRot: -0.26, h: 0.39, back: -0.25, mat: magentaPlumeMat },
  ];
  for (const cs of crownSpecs) {
    const cpGeo = createFeatherBladeGeometry({
      points: [
        new THREE.Vector3(cs.xOff, 0.01, -0.03),
        new THREE.Vector3(cs.xOff * 1.45, cs.h * 0.56, cs.back * 0.38),
        new THREE.Vector3(cs.xOff * 1.75, cs.h, cs.back * 0.85),
        new THREE.Vector3(cs.xOff * 1.95, cs.h * 0.84, cs.back * 1.18),
      ],
      segments: 12,
      maxWidth: 0.115,
      thickness: 0.028,
      camber: 0.016,
      upHint: new THREE.Vector3(0, 0, 1),
      baseWidthFrac: 0.38,
      tipSharpness: 0.78,
    });
    const cpMesh = new THREE.Mesh(cpGeo, cs.mat);
    cpMesh.rotation.z = cs.zRot;
    cpMesh.castShadow = true;
    crestGroup.add(cpMesh);

    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), keyGoldMat);
    orb.position.set(cs.xOff * 1.92, cs.h * 0.84, cs.back * 1.16);
    crestGroup.add(orb);
  }

  // Subtle warm magical aura glow sprite around Sari (eco-respecting!)
  let auraSprite: THREE.Sprite | null = null;
  if (opts.glowGoldMat) {
    auraSprite = new THREE.Sprite(opts.glowGoldMat.clone());
    auraSprite.position.set(0, 1.12, 0.05);
    auraSprite.scale.set(2.3, 2.3, 1);
    (auraSprite.material as THREE.SpriteMaterial).opacity = 0.25;
    root.add(auraSprite);
  }

  // Warm dedicated portrait fill light so Sari's face, velvet plush, and eyes look radiant day & night!
  const mascotLight = new THREE.PointLight(0xffe3ad, 4.4, 10, 1.35);
  mascotLight.position.set(0, 2.1, 1.4);
  root.add(mascotLight);

  // Invisible click/hover raycast proxy cylinder covering Sari for effortless 3D click interaction
  const clickHitbox = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.72, 2.1, 12),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  clickHitbox.position.set(0, 1.05, 0);
  clickHitbox.userData.interactiveType = 'mascot';
  clickHitbox.userData.mascotId = SARIMANOK_MASCOT_SPEC.id;
  root.add(clickHitbox);

  // -------------------------------------------------------------------------
  // 4. ZERO-GC EXPRESSIVE THEME-PARK MASCOT ANIMATION LOOP
  // -------------------------------------------------------------------------
  let greetTimer = 0;
  let selfieActiveTimer = 0;
  let selfieFlashTimer = 0;
  let selfiePoseBlend = 0;
  let selfieSideSign = 0; // -1 = guest on Sari's left, +1 = guest on Sari's right
  let hovered = false;
  let ecoMode = false;
  let blinkTimer = 2.4;
  let blinkElapsed = -1;
  let smoothHeadYaw = 0;
  let smoothHeadPitch = 0;
  let smoothHoverScale = 1.0;

  const _worldPos = new THREE.Vector3();
  const _localFocus = new THREE.Vector3();
  const _selfieCamPos = new THREE.Vector3();

  return {
    group: root,
    clickTargets: [clickHitbox],
    setHovered: (isHov: boolean) => {
      hovered = isHov;
    },
    setMood: (mood: LightingMood) => {
      if (mood === 'starlight') {
        mascotLight.intensity = 6.8;
        lanternGlowMat.emissiveIntensity = 1.65;
        signFaceMat.emissiveIntensity = 0.56;
        if (auraSprite) (auraSprite.material as THREE.SpriteMaterial).opacity = 0.4;
      } else if (mood === 'golden') {
        mascotLight.intensity = 3.2;
        lanternGlowMat.emissiveIntensity = 0.78;
        signFaceMat.emissiveIntensity = 0.22;
        if (auraSprite) (auraSprite.material as THREE.SpriteMaterial).opacity = 0.2;
      } else {
        mascotLight.intensity = 4.6;
        lanternGlowMat.emissiveIntensity = 1.15;
        signFaceMat.emissiveIntensity = 0.34;
        if (auraSprite) (auraSprite.material as THREE.SpriteMaterial).opacity = 0.28;
      }
    },
    setEco: (eco: boolean) => {
      ecoMode = eco;
      if (auraSprite) auraSprite.visible = !eco;
    },
    triggerGreet: () => {
      greetTimer = 2.6;
    },
    notifySelfiePose: (guestX: number, guestZ: number, flashFired: boolean) => {
      selfieActiveTimer = 0.35;
      // Aim Sari's gaze right into the guest's outstretched selfie smartphone lens in front of them!
      const fwdX = Math.sin(SARIMANOK_MASCOT_SPEC.baseYaw);
      const fwdZ = Math.cos(SARIMANOK_MASCOT_SPEC.baseYaw);
      _selfieCamPos.set(guestX + fwdX * 0.82, 1.56, guestZ + fwdZ * 0.82);
      // Determine whether the guest is posing on Sari's left or right side in Sari's local space
      _localFocus.set(guestX, 1.0, guestZ);
      root.worldToLocal(_localFocus);
      selfieSideSign = _localFocus.x < -0.15 ? -1 : _localFocus.x > 0.15 ? 1 : 0;
      if (flashFired) {
        selfieFlashTimer = 0.95;
      }
    },
    update: (t: number, dt: number, focusPos?: THREE.Vector3 | null) => {
      const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);

      if (greetTimer > 0) {
        greetTimer = Math.max(0, greetTimer - clampedDt);
      }
      if (selfieActiveTimer > 0) {
        selfieActiveTimer = Math.max(0, selfieActiveTimer - clampedDt);
      }
      if (selfieFlashTimer > 0) {
        selfieFlashTimer = Math.max(0, selfieFlashTimer - clampedDt);
      }

      const greetActive = greetTimer > 0;
      const greetNorm = greetActive ? Math.min(1, greetTimer / 0.45) : 0;
      selfiePoseBlend = THREE.MathUtils.damp(
        selfiePoseBlend,
        selfieActiveTimer > 0 && !greetActive ? 1 : 0,
        5.5,
        clampedDt
      );
      const selfieFlashNorm = selfieFlashTimer > 0 ? Math.min(1, selfieFlashTimer / 0.35) : 0;

      // 1. Soft bouncy mascot breathing idle + joyful greeting hops + selfie-flash mini-hop!
      const idleBob = Math.sin(t * 2.65) * 0.022;
      const hopPhase = greetActive ? Math.abs(Math.sin(greetTimer * Math.PI * 3.0)) : 0;
      const selfieHop =
        !greetActive && selfieFlashTimer > 0
          ? Math.abs(Math.sin(selfieFlashTimer * Math.PI * 2.1)) * 0.13 * selfieFlashNorm
          : 0;
      mascotActor.position.y = 0.04 + hopPhase * 0.26 * greetNorm + selfieHop;

      const targetScale = hovered ? 1.04 : 1.0;
      smoothHoverScale = THREE.MathUtils.damp(smoothHoverScale, targetScale, 8, clampedDt);
      const stretchY =
        1.0 +
        Math.sin(t * 2.65) * 0.014 +
        (hopPhase > 0.15 ? 0.048 * greetNorm : -0.028 * greetNorm) +
        (selfieHop > 0.02 ? 0.028 * selfieFlashNorm : 0);
      const squashXZ = 1.0 / Math.sqrt(Math.max(0.88, stretchY));
      mascotActor.scale.set(
        smoothHoverScale * squashXZ,
        smoothHoverScale * stretchY,
        smoothHoverScale * squashXZ
      );

      // Gentle friendly mascot hip/body sway + adorable lean toward the selfie guest!
      bodyGroup.position.y = 0.39 + idleBob;
      bodyGroup.rotation.z =
        Math.sin(t * 1.45) * 0.048 * (1 - selfiePoseBlend * 0.6) +
        -selfieSideSign * 0.095 * selfiePoseBlend +
        (greetActive ? Math.sin(t * 12.5) * 0.06 * greetNorm : 0);
      bodyGroup.rotation.y =
        Math.sin(t * 0.92) * 0.075 * (1 - selfiePoseBlend * 0.7) +
        selfieSideSign * 0.11 * selfiePoseBlend;

      // Cute little mid-air foot kicks during happy greeting/flash hops
      const activeHopLeg = Math.max(hopPhase * greetNorm, selfieHop * 4.2);
      leftLeg.rotation.x = activeHopLeg * 0.32;
      rightLeg.rotation.x = -activeHopLeg * 0.24;

      // 2. Expressive Two-Segment Theme-Park Mascot Wing-Arm Waving & Selfie Posing!
      const waveCycle = Math.sin(t * 0.55);
      const isAutoWaving = waveCycle > 0.25 || hovered;
      const waveBlend = greetActive
        ? 1.0
        : Math.max(
            selfiePoseBlend,
            isAutoWaving
              ? Math.max(THREE.MathUtils.smoothstep(waveCycle, 0.25, 0.58), hovered ? 0.9 : 0)
              : hovered
                ? 0.9
                : 0
          );

      if (greetActive) {
        // Excited dual wing-arm cheer wave!
        const cheerFlap = Math.sin(t * 14.5) * 0.42;
        rightWing.shoulder.rotation.set(-0.28, 0, 1.42 + cheerFlap);
        rightWing.forearm.rotation.set(0, 0, 0.58 + Math.sin(t * 14.5 - 0.5) * 0.36);

        leftWing.shoulder.rotation.set(-0.28, 0, -1.42 - cheerFlap);
        leftWing.forearm.rotation.set(0, 0, -0.58 - Math.sin(t * 14.5 - 0.5) * 0.36);
      } else {
        // Right wing lifts shoulder and waves the feathered hand warmly (extra cheery flutter on selfie flash!)
        const waveFreq = selfieFlashTimer > 0 ? 11.5 : 6.8;
        const handWave = Math.sin(t * waveFreq) * (0.36 + 0.14 * selfieFlashNorm);
        rightWing.shoulder.rotation.z = THREE.MathUtils.lerp(0.14 + Math.sin(t * 2.65) * 0.05, 1.54, waveBlend);
        rightWing.shoulder.rotation.x = THREE.MathUtils.lerp(0.06, -0.32, waveBlend);
        rightWing.forearm.rotation.z = THREE.MathUtils.lerp(0.08, 0.46 + handWave, waveBlend);

        // Left wing lifts into a cute pose during selfies (and cheers up on flash!), otherwise rests on hip
        const leftPoseBlend = Math.min(1, selfiePoseBlend * 0.75 + selfieFlashNorm * 0.5);
        leftWing.shoulder.rotation.z = THREE.MathUtils.lerp(
          -0.14 - Math.sin(t * 2.65 + 0.4) * 0.06,
          -1.15 - Math.sin(t * 9.5) * 0.18 * selfieFlashNorm,
          leftPoseBlend
        );
        leftWing.shoulder.rotation.x = THREE.MathUtils.lerp(
          0.06 + Math.sin(t * 1.45) * 0.04,
          -0.26,
          leftPoseBlend
        );
        leftWing.forearm.rotation.z = THREE.MathUtils.lerp(
          -0.1 - Math.sin(t * 1.45) * 0.06,
          -0.42 - Math.sin(t * 9.5) * 0.2 * selfieFlashNorm,
          leftPoseBlend
        );
      }

      // 3. Happy Wagging Rainbow Tail Fan & Swinging Golden Key Charm
      const tailSpeed = greetActive ? 13.5 : selfieFlashTimer > 0 ? 10.5 : selfiePoseBlend > 0.3 ? 5.8 : 3.1;
      const tailAmp = greetActive ? 0.24 : selfieFlashTimer > 0 ? 0.2 : selfiePoseBlend > 0.3 ? 0.16 : 0.12;
      tailPivot.rotation.y = Math.sin(t * tailSpeed) * tailAmp;
      tailPivot.rotation.x = 0.06 + Math.sin(t * 2.65 - 0.5) * 0.06;
      keyCharm.rotation.z = -bodyGroup.rotation.z * 1.5 + Math.sin(t * 3.0) * 0.07;
      keyCharm.rotation.x = 0.06 + Math.abs(Math.sin(t * 2.65)) * 0.07;

      // 4. Smooth Friendly Head Look-At Tracking toward selfie phone camera OR nearby player + endearing head tilt!
      let targetHeadYaw = Math.sin(t * 0.8) * 0.2;
      let targetHeadPitch = Math.sin(t * 1.3) * 0.04;
      root.getWorldPosition(_worldPos);

      let activeFocus: THREE.Vector3 | null = focusPos ?? null;
      if (selfieActiveTimer > 0 && !greetActive) {
        // Look right into the guest's selfie smartphone unless the player is standing even closer (< 3.2m)
        const playerDist = focusPos
          ? Math.hypot(focusPos.x - _worldPos.x, focusPos.z - _worldPos.z)
          : Infinity;
        if (playerDist > 3.2) {
          activeFocus = _selfieCamPos;
        }
      }

      if (activeFocus) {
        const dx = activeFocus.x - _worldPos.x;
        const dz = activeFocus.z - _worldPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.6 && dist < 14.0) {
          _localFocus.copy(activeFocus);
          root.worldToLocal(_localFocus);
          const desiredYaw = Math.atan2(_localFocus.x, _localFocus.z);
          if (Math.abs(desiredYaw) < 1.35) {
            targetHeadYaw = THREE.MathUtils.clamp(desiredYaw, -0.72, 0.72);
            const dy = _localFocus.y - 1.52;
            targetHeadPitch = THREE.MathUtils.clamp(-Math.atan2(dy, Math.max(1.2, dist)), -0.22, 0.2);
          }
        }
      }
      smoothHeadYaw = THREE.MathUtils.damp(smoothHeadYaw, targetHeadYaw, 6.2, clampedDt);
      smoothHeadPitch = THREE.MathUtils.damp(smoothHeadPitch, targetHeadPitch, 6.2, clampedDt);

      headPivot.rotation.y = smoothHeadYaw;
      headPivot.rotation.x =
        smoothHeadPitch +
        (greetActive ? -0.1 + Math.sin(t * 11) * 0.07 : -0.04 * selfiePoseBlend);
      // Cute photo-ready head tilt toward the selfie guest!
      headPivot.rotation.z =
        Math.sin(t * 1.15 + 0.5) * 0.088 * (1 - selfiePoseBlend * 0.65) +
        -selfieSideSign * 0.15 * selfiePoseBlend;

      // Bouncy okir crown plumes lagging playfully behind head sway
      crestGroup.rotation.x =
        -0.04 - headPivot.rotation.x * 0.42 + Math.sin(t * 5.0) * (greetActive || selfieFlashTimer > 0 ? 0.12 : 0.04);
      crestGroup.rotation.z = -headPivot.rotation.z * 0.52;

      // 5. Expressive Smiling Lower Beak Chirp Animation (big beaming selfie smile on flash!)
      const chirpOpen = greetActive
        ? 0.16 + Math.max(0, Math.sin(t * 16.5)) * 0.26 * greetNorm
        : selfieFlashTimer > 0
          ? 0.24 + Math.max(0, Math.sin(t * 12.0)) * 0.16 * selfieFlashNorm
          : 0.14 + selfiePoseBlend * 0.08 + Math.max(0, Math.sin(t * 1.85) - 0.9) * 0.85;
      lowerBeakPivot.rotation.x = chirpOpen;

      // 6. Natural Soft Plush Eyelid Blinking every 2.8 – 4.8 seconds!
      blinkTimer -= clampedDt;
      if (blinkTimer <= 0 && blinkElapsed < 0) {
        blinkElapsed = 0;
        blinkTimer = 2.8 + (Math.sin(t * 12.7) * 0.5 + 0.5) * 2.0;
      }
      let blinkFrac = 0;
      if (blinkElapsed >= 0) {
        blinkElapsed += clampedDt;
        const blinkDur = 0.17;
        if (blinkElapsed >= blinkDur) {
          blinkElapsed = -1;
          blinkFrac = 0;
        } else {
          blinkFrac = Math.sin((blinkElapsed / blinkDur) * Math.PI);
        }
      }
      // Sweep plush eyelid hood smoothly over the +Z glossy eye dome during blink
      const lidAngle = THREE.MathUtils.lerp(-Math.PI * 0.44, Math.PI * 0.48, blinkFrac);
      for (let i = 0; i < eyelidPivots.length; i++) {
        eyelidPivots[i].rotation.x = lidAngle;
      }

      if (auraSprite && !ecoMode) {
        const pulse = 1.0 + Math.sin(t * 2.5) * 0.07 + (greetActive ? 0.2 * greetNorm : 0);
        auraSprite.scale.set(2.25 * pulse, 2.25 * pulse, 1);
      }
    },
  };
}
