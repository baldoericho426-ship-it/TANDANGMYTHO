import * as THREE from 'three';
import { buildDetailedRooster } from './ManokSculptor';

export interface CoasterFrames {
  pts: THREE.Vector3[];
  tans: THREE.Vector3[];
  ups: THREE.Vector3[];
  rights: THREE.Vector3[];
  n: number;
}

export function mkTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  rx = 1,
  ry = 1,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAnisotropy;
  if (rx > 1 || ry > 1) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
  }
  return t;
}

export function mkDataTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  rx = 1,
  ry = 1,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  // Linear space (NoColorSpace) for bump, roughness, and height maps
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = maxAnisotropy;
  if (rx > 1 || ry > 1) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
  }
  return t;
}

export function createTextures(maxAnisotropy = 4) {
  const cache = new Map<string, THREE.CanvasTexture>();
  const memo = (key: string, build: () => THREE.CanvasTexture): THREE.CanvasTexture => {
    let t = cache.get(key);
    if (!t) {
      t = build();
      cache.set(key, t);
    }
    return t;
  };

  return {
    glow: (c0: string, c1: string) =>
      memo(`glow:${c0}:${c1}`, () =>
        mkTex(
        128,
        128,
        (ctx) => {
          const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
          g.addColorStop(0, c0);
          g.addColorStop(0.38, c1);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 128, 128);
        },
        1,
        1,
        maxAnisotropy
      )),
    mist: () =>
      memo('mist', () =>
        mkTex(
        256,
        256,
        (ctx) => {
          const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
          g.addColorStop(0, 'rgba(182,212,248,0.34)');
          g.addColorStop(0.55, 'rgba(120,160,210,0.12)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 256, 256);
        },
        1,
        1,
        maxAnisotropy
      )),
    arch: () =>
      memo('arch', () =>
        mkTex(
        1024,
        256,
        (ctx) => {
          const g = ctx.createLinearGradient(0, 0, 0, 256);
          g.addColorStop(0, '#FFF9E6');
          g.addColorStop(0.5, '#FBE5B0');
          g.addColorStop(1, '#D8AE5C');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 1024, 256);
          // Subtle warm limestone parchment grain
          for (let i = 0; i < 650; i++) {
            ctx.fillStyle = i % 2 === 0 ? 'rgba(130,90,32,0.05)' : 'rgba(255,252,240,0.08)';
            ctx.fillRect((i * 157) % 1024, (i * 89) % 256, 5, 2);
          }
          // Outer Royal Maroon & double Antique Gold heritage frame
          ctx.strokeStyle = '#5E1020';
          ctx.lineWidth = 14;
          ctx.strokeRect(10, 10, 1004, 236);
          ctx.strokeStyle = '#D4AF37';
          ctx.lineWidth = 5;
          ctx.strokeRect(24, 24, 976, 208);
          ctx.strokeStyle = 'rgba(107,20,38,0.45)';
          ctx.lineWidth = 2;
          ctx.strokeRect(34, 34, 956, 188);
          // Corner heraldic rosette medallions
          for (const [cx, cy] of [
            [56, 56],
            [968, 56],
            [56, 200],
            [968, 200],
          ]) {
            ctx.fillStyle = '#6B1426';
            ctx.beginPath();
            ctx.arc(cx, cy, 14, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#FFD275';
            ctx.lineWidth = 2.5;
            ctx.stroke();
            ctx.fillStyle = '#FFE599';
            ctx.beginPath();
            ctx.arc(cx, cy, 5, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#8E1D35';
          ctx.font = '700 28px Georgia, serif';
          ctx.fillText('W E L C O M E   T O', 512, 66);
          // Embossed drop-shadow lettering
          ctx.font = '800 76px Georgia, serif';
          ctx.fillStyle = 'rgba(255,244,200,0.6)';
          ctx.fillText('TANDANG MYTHOS', 514, 165, 850);
          ctx.fillStyle = '#4A0E1C';
          ctx.fillText('TANDANG MYTHOS', 512, 162, 850);
        },
        1,
        1,
        maxAnisotropy
      )),
    sign: (
      txt: string,
      bg = '#6B1426',
      fg = '#FFD275',
      badge: 'cross' | 'wc' | null = null,
      aspect = 4
    ) => {
      const clampedAspect = Math.max(2.5, Math.min(8.0, aspect));
      const ch = 256;
      const cw = Math.round(ch * clampedAspect);
      return memo(`sign:${txt}:${bg}:${fg}:${badge ?? ''}:${cw}`, () =>
        mkTex(
          cw,
          ch,
          (ctx, w, h) => {
            const g = ctx.createLinearGradient(0, 0, 0, h);
            g.addColorStop(0, bg);
            g.addColorStop(1, '#1C060B');
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, w, h);
            ctx.fillStyle = g;
            ctx.globalAlpha = 0.28;
            ctx.fillRect(0, 0, w, h);
            ctx.globalAlpha = 1;
            // Subtle horizontal carved wood/plaque grain
            for (let y = 0; y < h; y += 6) {
              ctx.fillStyle = y % 12 === 0 ? 'rgba(255,230,170,0.035)' : 'rgba(0,0,0,0.05)';
              ctx.fillRect(0, y, w, 2);
            }
            // Double antique-gold molded border + corner rivets
            ctx.strokeStyle = '#D4AF37';
            ctx.lineWidth = 12;
            ctx.strokeRect(10, 10, w - 20, h - 20);
            ctx.strokeStyle = 'rgba(255,232,160,0.55)';
            ctx.lineWidth = 3;
            ctx.strokeRect(26, 26, w - 52, h - 52);
            for (const [rx, ry] of [
              [42, 42],
              [w - 42, 42],
              [42, h - 42],
              [w - 42, h - 42],
            ]) {
              ctx.fillStyle = '#FFE08A';
              ctx.beginPath();
              ctx.arc(rx, ry, 7, 0, Math.PI * 2);
              ctx.fill();
            }
            if (badge === 'cross') {
              ctx.fillStyle = '#FFF';
              ctx.beginPath();
              ctx.arc(122, h * 0.5, 62, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = '#D4AF37';
              ctx.lineWidth = 5;
              ctx.stroke();
              ctx.fillStyle = '#E0283A';
              ctx.fillRect(104, h * 0.5 - 40, 36, 80);
              ctx.fillRect(82, h * 0.5 - 18, 80, 36);
            } else if (badge === 'wc') {
              ctx.fillStyle = '#1E5A88';
              ctx.fillRect(60, 56, 128, 144);
              ctx.strokeStyle = '#D4AF37';
              ctx.lineWidth = 5;
              ctx.strokeRect(60, 56, 128, 144);
              ctx.fillStyle = '#FFF';
              ctx.font = '700 58px sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText('WC', 124, h * 0.5 + 3);
            }
            // Dynamically size title to fit cleanly inside safe margins without clipping or overlapping badge
            const leftPad = badge ? 216 : 64;
            const rightPad = 64;
            const availW = Math.max(240, w - leftPad - rightPad);
            let fontSize = 86;
            while (fontSize > 42) {
              ctx.font = `700 ${fontSize}px Georgia, serif`;
              if (ctx.measureText(txt).width <= availW) break;
              fontSize -= 4;
            }
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const tx = leftPad + availW * 0.5;
            ctx.fillStyle = 'rgba(0,0,0,0.52)';
            ctx.fillText(txt, tx + 3, h * 0.5 + 4, availW);
            ctx.fillStyle = fg;
            ctx.fillText(txt, tx, h * 0.5 + 1, availW);
          },
          1,
          1,
          maxAnisotropy
        )
      );
    },
    filigree: () =>
      memo('filigree', () =>
        mkTex(
        512,
        1024,
        (ctx) => {
          ctx.fillStyle = '#2B0912';
          ctx.fillRect(0, 0, 512, 1024);
          // Fine recessed bronze background hatch
          ctx.strokeStyle = 'rgba(212,175,55,0.12)';
          ctx.lineWidth = 2;
          for (let y = 0; y < 1024; y += 16) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(512, y);
            ctx.stroke();
          }
          // Heavy outer & inner brass vertical moldings
          ctx.strokeStyle = '#FFD275';
          ctx.lineWidth = 18;
          ctx.strokeRect(18, 12, 476, 1000);
          ctx.strokeStyle = '#A8791E';
          ctx.lineWidth = 6;
          ctx.strokeRect(36, 26, 440, 972);
          for (let i = 0; i < 4; i++) {
            const y0 = i * 256;
            const ym = y0 + 128;
            // Crossed brass structural lattice
            ctx.strokeStyle = '#C99B2B';
            ctx.lineWidth = 12;
            ctx.beginPath();
            ctx.moveTo(42, y0 + 18);
            ctx.lineTo(470, y0 + 238);
            ctx.moveTo(470, y0 + 18);
            ctx.lineTo(42, y0 + 238);
            ctx.stroke();
            // Concentric illuminated heritage diamond medallions
            ctx.strokeStyle = '#FFE89E';
            ctx.lineWidth = 9;
            ctx.beginPath();
            ctx.moveTo(256, y0 + 24);
            ctx.lineTo(442, ym);
            ctx.lineTo(256, y0 + 232);
            ctx.lineTo(70, ym);
            ctx.closePath();
            ctx.stroke();
            ctx.strokeStyle = '#D4AF37';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(256, y0 + 54);
            ctx.lineTo(392, ym);
            ctx.lineTo(256, y0 + 202);
            ctx.lineTo(120, ym);
            ctx.closePath();
            ctx.stroke();
            // 8-ray golden key-sunburst core
            const rg = ctx.createRadialGradient(256, ym, 8, 256, ym, 54);
            rg.addColorStop(0, '#FFFBE0');
            rg.addColorStop(0.48, '#FFC44D');
            rg.addColorStop(1, 'rgba(91,16,34,0)');
            ctx.fillStyle = rg;
            ctx.beginPath();
            ctx.arc(256, ym, 54, 0, Math.PI * 2);
            ctx.fill();
            // Corner brass rivets
            for (const [rx, ry] of [
              [62, y0 + 36],
              [450, y0 + 36],
              [62, y0 + 220],
              [450, y0 + 220],
            ]) {
              ctx.fillStyle = '#FFE494';
              ctx.beginPath();
              ctx.arc(rx, ry, 8, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        },
        1,
        3,
        maxAnisotropy
      )),
    filigreeBump: () =>
      memo('filigreeBump', () =>
        mkDataTex(
        512,
        1024,
        (ctx) => {
          ctx.fillStyle = '#282828';
          ctx.fillRect(0, 0, 512, 1024);
          ctx.strokeStyle = '#F0F0F0';
          ctx.lineWidth = 18;
          ctx.strokeRect(18, 12, 476, 1000);
          for (let i = 0; i < 4; i++) {
            const y0 = i * 256;
            const ym = y0 + 128;
            ctx.strokeStyle = '#B8B8B8';
            ctx.lineWidth = 12;
            ctx.beginPath();
            ctx.moveTo(42, y0 + 18);
            ctx.lineTo(470, y0 + 238);
            ctx.moveTo(470, y0 + 18);
            ctx.lineTo(42, y0 + 238);
            ctx.stroke();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 10;
            ctx.beginPath();
            ctx.moveTo(256, y0 + 24);
            ctx.lineTo(442, ym);
            ctx.lineTo(256, y0 + 232);
            ctx.lineTo(70, ym);
            ctx.closePath();
            ctx.stroke();
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(256, ym, 34, 0, Math.PI * 2);
            ctx.fill();
          }
        },
        1,
        3,
        maxAnisotropy
      )),
    stripes: () =>
      memo('stripes', () =>
        mkTex(
        1024,
        256,
        (ctx) => {
          for (let i = 0; i < 16; i++) {
            const x = i * 64;
            const isMar = i % 2 === 0;
            const g = ctx.createLinearGradient(x, 0, x + 64, 0);
            if (isMar) {
              g.addColorStop(0, '#580E1E');
              g.addColorStop(0.5, '#76182C');
              g.addColorStop(1, '#4C0C1A');
            } else {
              g.addColorStop(0, '#E3CEA1');
              g.addColorStop(0.5, '#F7E9C8');
              g.addColorStop(1, '#DCC494');
            }
            ctx.fillStyle = g;
            ctx.fillRect(x, 0, 64, 256);
            // Gold braided piping along seams
            ctx.fillStyle = '#D4AF37';
            ctx.fillRect(x, 0, 4, 256);
            ctx.fillStyle = 'rgba(255,244,200,0.45)';
            ctx.fillRect(x + 4, 0, 2, 256);
          }
          // Subtle woven canvas twill texture
          for (let y = 0; y < 256; y += 4) {
            ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
            ctx.fillRect(0, y, 1024, 2);
          }
          // Ornate gold & maroon brocade valance border at lower edge
          ctx.fillStyle = '#4A0C19';
          ctx.fillRect(0, 214, 1024, 42);
          ctx.fillStyle = '#D4AF37';
          ctx.fillRect(0, 212, 1024, 8);
          ctx.fillRect(0, 246, 1024, 10);
          for (let i = 0; i < 32; i++) {
            ctx.fillStyle = '#FFE18A';
            ctx.beginPath();
            ctx.arc(i * 32 + 16, 233, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        },
        1,
        1,
        maxAnisotropy
      )),
    stripesBump: () =>
      memo('stripesBump', () =>
        mkDataTex(
        512,
        128,
        (ctx) => {
          ctx.fillStyle = '#707070';
          ctx.fillRect(0, 0, 512, 128);
          for (let i = 0; i < 16; i++) {
            const x = i * 32;
            const g = ctx.createLinearGradient(x, 0, x + 32, 0);
            g.addColorStop(0, '#444444');
            g.addColorStop(0.5, '#D8D8D8');
            g.addColorStop(1, '#444444');
            ctx.fillStyle = g;
            ctx.fillRect(x, 0, 32, 128);
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 106, 512, 6);
        },
        1,
        1,
        maxAnisotropy
      )),
    cobble: () =>
      memo('cobble', () =>
        mkTex(
        512,
        512,
        (ctx) => {
          // Deep recessed warm mortar bed
          ctx.fillStyle = '#6C5942';
          ctx.fillRect(0, 0, 512, 512);
          const rows = 16;
          const cols = 10;
          const rh = 512 / rows;
          const cw = 512 / cols;
          for (let r = 0; r < rows; r++) {
            const off = (r % 2) * (cw * 0.5);
            for (let c = -1; c <= cols; c++) {
              const x = c * cw + off;
              const y = r * rh;
              const seed = Math.sin(r * 13.7 + c * 9.3);
              const v = 176 + Math.floor(seed * 20);
              const warm = Math.floor(Math.cos(r * 5.1 - c * 11.2) * 10);
              const g = ctx.createLinearGradient(x, y, x + cw, y + rh);
              g.addColorStop(0, `rgb(${v + 26 + warm},${v + 12},${v - 14})`);
              g.addColorStop(0.65, `rgb(${v + 12 + warm},${v - 2},${v - 26})`);
              g.addColorStop(1, `rgb(${v - 10},${v - 20},${v - 38})`);
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.roundRect(x + 2.5, y + 2.5, cw - 5, rh - 5, 5);
              ctx.fill();
              // Top-left stone bevel specular catch
              ctx.strokeStyle = 'rgba(255,244,218,0.22)';
              ctx.lineWidth = 1.5;
              ctx.stroke();
            }
          }
          // Fine mineral speckle across pavers
          for (let i = 0; i < 1400; i++) {
            ctx.fillStyle = i % 2 === 0 ? 'rgba(40,28,16,0.12)' : 'rgba(255,245,220,0.1)';
            ctx.fillRect((i * 97) % 512, (i * 193) % 512, 2, 2);
          }
        },
        6,
        6,
        maxAnisotropy
      )),
    cobbleBump: () =>
      memo('cobbleBump', () =>
        mkDataTex(
          512,
          512,
          (ctx) => {
            ctx.fillStyle = '#181818';
            ctx.fillRect(0, 0, 512, 512);
            const rows = 16;
            const cols = 10;
            const rh = 512 / rows;
            const cw = 512 / cols;
            for (let r = 0; r < rows; r++) {
              const off = (r % 2) * (cw * 0.5);
              for (let c = -1; c <= cols; c++) {
                const x = c * cw + off;
                const y = r * rh;
                const h = 195 + Math.floor(Math.sin(r * 13.7 + c * 9.3) * 35);
                ctx.fillStyle = `rgb(${h},${h},${h})`;
                ctx.beginPath();
                ctx.roundRect(x + 3, y + 3, cw - 6, rh - 6, 5);
                ctx.fill();
              }
            }
          },
          6,
          6,
          maxAnisotropy
        )
      ),
    cobbleRoughness: () =>
      memo('cobbleRoughness', () =>
        mkDataTex(
          512,
          512,
          (ctx) => {
            // Matte mortar grooves; satin-polished cobblestone crowns catch cinematic twilight lamp reflections
            ctx.fillStyle = '#E8E8E8';
            ctx.fillRect(0, 0, 512, 512);
            const rows = 16;
            const cols = 10;
            const rh = 512 / rows;
            const cw = 512 / cols;
            for (let r = 0; r < rows; r++) {
              const off = (r % 2) * (cw * 0.5);
              for (let c = -1; c <= cols; c++) {
                const x = c * cw + off;
                const y = r * rh;
                const v = 148 + Math.floor(Math.sin(r * 13.7 + c * 9.3) * 28);
                ctx.fillStyle = `rgb(${v},${v},${v})`;
                ctx.beginPath();
                ctx.roundRect(x + 3, y + 3, cw - 6, rh - 6, 5);
                ctx.fill();
              }
            }
          },
          6,
          6,
          maxAnisotropy
        )
      ),
    lawn: () =>
      memo('lawn', () =>
        mkTex(
          512,
          512,
          (ctx) => {
            ctx.fillStyle = '#143321';
            ctx.fillRect(0, 0, 512, 512);
            // Soft organic turf mottling patches
            for (let p = 0; p < 36; p++) {
              const px = (p * 149) % 512;
              const py = (p * 233) % 512;
              const pr = 34 + (p % 4) * 18;
              const g = ctx.createRadialGradient(px, py, 2, px, py, pr);
              g.addColorStop(0, p % 2 === 0 ? 'rgba(34, 86, 46, 0.36)' : 'rgba(10, 32, 20, 0.34)');
              g.addColorStop(1, 'rgba(20, 51, 33, 0)');
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.arc(px, py, pr, 0, Math.PI * 2);
              ctx.fill();
            }
            // Layered fine grass blades & tropical dew flecks
            for (let i = 0; i < 4200; i++) {
              const x = (i * 131 + (i % 7) * 13) % 512;
              const y = (i * 251 + (i % 5) * 19) % 512;
              const gCol = 42 + (i % 44);
              const rCol = 14 + (i % 20);
              const bCol = 18 + (i % 18);
              ctx.fillStyle = `rgba(${rCol},${gCol},${bCol},0.42)`;
              ctx.fillRect(x, y, 2, 5 + (i % 4));
            }
          },
          18,
          18,
          maxAnisotropy
        )
      ),
    lawnBump: () =>
      memo('lawnBump', () =>
        mkDataTex(
          256,
          256,
          (ctx) => {
            ctx.fillStyle = '#787878';
            ctx.fillRect(0, 0, 256, 256);
            for (let i = 0; i < 2400; i++) {
              const v = i % 2 === 0 ? 185 + (i % 55) : 45 + (i % 40);
              ctx.fillStyle = `rgb(${v},${v},${v})`;
              ctx.fillRect((i * 89) % 256, (i * 157) % 256, 2, 4);
            }
          },
          18,
          18,
          maxAnisotropy
        )
      ),
    capizWindow: () =>
      memo('capizWindow', () =>
        mkTex(
        512,
        512,
        (ctx) => {
          // Warm backlit translucent Capiz shell panes inside carved dark hardwood Bahay-na-Bato lattice
          ctx.fillStyle = '#33190D';
          ctx.fillRect(0, 0, 512, 512);
          const cols = 4;
          const rows = 4;
          const pad = 18;
          const cellW = (512 - pad * 2) / cols;
          const cellH = (512 - pad * 2) / rows;
          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              const x = pad + c * cellW + 7;
              const y = pad + r * cellH + 7;
              const pw = cellW - 14;
              const ph = cellH - 14;
              const grad = ctx.createLinearGradient(x, y, x + pw, y + ph);
              const tint = (r * 3 + c * 5) % 3;
              grad.addColorStop(0, tint === 0 ? '#FFF9E2' : tint === 1 ? '#FFEEBF' : '#FFF4D0');
              grad.addColorStop(0.55, '#FFD982');
              grad.addColorStop(1, '#ECAD3E');
              ctx.fillStyle = grad;
              ctx.fillRect(x, y, pw, ph);
              // Subtle concentric pearlescent oyster-shell sheen rings
              ctx.strokeStyle = 'rgba(255,252,238,0.34)';
              ctx.lineWidth = 2;
              for (let rad = 24; rad <= pw * 0.9; rad += 20) {
                ctx.beginPath();
                ctx.arc(x + pw * 0.18, y + ph * 0.18, rad, 0, Math.PI * 0.55);
                ctx.stroke();
              }
              // Diagonal pearl luster facet
              ctx.fillStyle = 'rgba(255,255,248,0.22)';
              ctx.beginPath();
              ctx.moveTo(x + 3, y + 3);
              ctx.lineTo(x + pw * 0.68, y + 3);
              ctx.lineTo(x + 3, y + ph * 0.68);
              ctx.closePath();
              ctx.fill();
              // Recessed dark-timber pane bevel shadow
              ctx.strokeStyle = 'rgba(54,24,10,0.45)';
              ctx.lineWidth = 3;
              ctx.strokeRect(x + 1, y + 1, pw - 2, ph - 2);
            }
          }
          // Decorative gold inner fillet & central hardwood cross stile with brass studs
          ctx.strokeStyle = '#D4AF37';
          ctx.lineWidth = 5;
          ctx.strokeRect(9, 9, 494, 494);
          ctx.fillStyle = '#291208';
          ctx.fillRect(0, 244, 512, 24);
          ctx.fillRect(244, 0, 24, 512);
          ctx.fillStyle = '#E5BE56';
          ctx.beginPath();
          ctx.arc(256, 256, 9, 0, Math.PI * 2);
          ctx.fill();
        },
        1,
        1,
        maxAnisotropy
      )),
    capizBump: () =>
      memo('capizBump', () =>
        mkDataTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#EAEAEA';
          ctx.fillRect(0, 0, 512, 512);
          const cols = 4;
          const rows = 4;
          const pad = 18;
          const cellW = (512 - pad * 2) / cols;
          const cellH = (512 - pad * 2) / rows;
          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              const x = pad + c * cellW + 7;
              const y = pad + r * cellH + 7;
              ctx.fillStyle = '#606060';
              ctx.fillRect(x, y, cellW - 14, cellH - 14);
            }
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 244, 512, 24);
          ctx.fillRect(244, 0, 24, 512);
        },
        1,
        1,
        maxAnisotropy
      )),
    roofTile: () =>
      memo('roofTile', () =>
        mkTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#380C14';
          ctx.fillRect(0, 0, 512, 512);
          const rows = 10;
          const cols = 10;
          const rh = 512 / rows;
          const cw = 512 / cols;
          for (let r = 0; r < rows; r++) {
            const off = (r % 2) * (cw * 0.5);
            for (let c = -1; c <= cols; c++) {
              const x = c * cw + off;
              const y = r * rh;
              const shade = Math.sin(r * 9.1 + c * 6.3) * 10;
              // Curved clay barrel tile shading (horizontal cylinder highlight + vertical overlap shadow)
              const g = ctx.createLinearGradient(x, y, x, y + rh);
              g.addColorStop(0, `rgb(${114 + shade},${30 + shade * 0.3},${44 + shade * 0.4})`);
              g.addColorStop(0.55, `rgb(${84 + shade * 0.6},${20},${31})`);
              g.addColorStop(1, '#26070D');
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.moveTo(x + 2, y);
              ctx.lineTo(x + cw - 2, y);
              ctx.lineTo(x + cw - 2, y + rh - 10);
              ctx.quadraticCurveTo(x + cw * 0.5, y + rh + 5, x + 2, y + rh - 10);
              ctx.closePath();
              ctx.fill();
              // Central convex barrel highlight ridge
              const hg = ctx.createLinearGradient(x, y, x + cw, y);
              hg.addColorStop(0, 'rgba(0,0,0,0.28)');
              hg.addColorStop(0.45, 'rgba(255,196,156,0.16)');
              hg.addColorStop(1, 'rgba(0,0,0,0.3)');
              ctx.fillStyle = hg;
              ctx.fill();
              // Subtle warm antique-gold twilight rim catch along tile lip
              ctx.strokeStyle = 'rgba(232,190,88,0.18)';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.arc(x + cw * 0.5, y + rh - 10, cw * 0.42, 0.15, Math.PI - 0.15);
              ctx.stroke();
            }
          }
        },
        4,
        3,
        maxAnisotropy
      )),
    roofTileBump: () =>
      memo('roofTileBump', () =>
        mkDataTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#1A1A1A';
          ctx.fillRect(0, 0, 512, 512);
          const rows = 10;
          const cols = 10;
          const rh = 512 / rows;
          const cw = 512 / cols;
          for (let r = 0; r < rows; r++) {
            const off = (r % 2) * (cw * 0.5);
            for (let c = -1; c <= cols; c++) {
              const x = c * cw + off;
              const y = r * rh;
              const g = ctx.createLinearGradient(x, y, x + cw, y);
              g.addColorStop(0, '#383838');
              g.addColorStop(0.5, '#F2F2F2');
              g.addColorStop(1, '#383838');
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.moveTo(x + 2, y + 2);
              ctx.lineTo(x + cw - 2, y + 2);
              ctx.lineTo(x + cw - 2, y + rh - 10);
              ctx.quadraticCurveTo(x + cw * 0.5, y + rh + 4, x + 2, y + rh - 10);
              ctx.closePath();
              ctx.fill();
            }
          }
        },
        4,
        3,
        maxAnisotropy
      )),
    roofTileRoughness: () =>
      memo('roofTileRoughness', () =>
        mkDataTex(
          256,
          256,
          (ctx) => {
            // Subtle satin clay-tile sheen on convex barrel crests, matte overlap seams
            ctx.fillStyle = '#E4E4E4';
            ctx.fillRect(0, 0, 256, 256);
            const rows = 10;
            const cols = 10;
            const rh = 256 / rows;
            const cw = 256 / cols;
            for (let r = 0; r < rows; r++) {
              const off = (r % 2) * (cw * 0.5);
              for (let c = -1; c <= cols; c++) {
                const x = c * cw + off;
                const y = r * rh;
                const g = ctx.createLinearGradient(x, y, x + cw, y);
                g.addColorStop(0, '#D4D4D4');
                g.addColorStop(0.5, '#868686');
                g.addColorStop(1, '#D4D4D4');
                ctx.fillStyle = g;
                ctx.fillRect(x + 1, y + 1, cw - 2, rh - 3);
              }
            }
          },
          4,
          3,
          maxAnisotropy
        )
      ),
    ashlarStone: () =>
      memo('ashlarStone', () =>
        mkTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#B8A689';
          ctx.fillRect(0, 0, 512, 512);
          const rows = 8;
          const cols = 4;
          const rh = 512 / rows;
          const cw = 512 / cols;
          for (let r = 0; r < rows; r++) {
            const off = (r % 2) * (cw * 0.5);
            for (let c = -1; c <= cols; c++) {
              const x = c * cw + off;
              const y = r * rh;
              const v = 232 + Math.floor(Math.sin(r * 7.3 + c * 11.9) * 10);
              const g = ctx.createLinearGradient(x, y, x, y + rh);
              g.addColorStop(0, `rgb(${v + 12},${v + 4},${v - 14})`);
              g.addColorStop(1, `rgb(${v - 4},${v - 12},${v - 30})`);
              ctx.fillStyle = g;
              ctx.fillRect(x + 2, y + 2, cw - 4, rh - 4);
              ctx.strokeStyle = 'rgba(255,252,240,0.28)';
              ctx.lineWidth = 1.5;
              ctx.strokeRect(x + 3, y + 3, cw - 6, rh - 6);
            }
          }
          // Fine porous limestone grain
          for (let i = 0; i < 1600; i++) {
            ctx.fillStyle = i % 3 === 0 ? 'rgba(92,72,46,0.08)' : 'rgba(255,250,238,0.09)';
            ctx.fillRect((i * 173) % 512, (i * 83) % 512, 3, 2);
          }
        },
        2,
        2,
        maxAnisotropy
      )),
    ashlarStoneBump: () =>
      memo('ashlarStoneBump', () =>
        mkDataTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#242424';
          ctx.fillRect(0, 0, 512, 512);
          const rows = 8;
          const cols = 4;
          const rh = 512 / rows;
          const cw = 512 / cols;
          for (let r = 0; r < rows; r++) {
            const off = (r % 2) * (cw * 0.5);
            for (let c = -1; c <= cols; c++) {
              const x = c * cw + off;
              const y = r * rh;
              const h = 210 + Math.floor(Math.sin(r * 7.3 + c * 11.9) * 20);
              ctx.fillStyle = `rgb(${h},${h},${h})`;
              ctx.fillRect(x + 3, y + 3, cw - 6, rh - 6);
            }
          }
          for (let i = 0; i < 1200; i++) {
            ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.1)';
            ctx.fillRect((i * 149) % 512, (i * 211) % 512, 3, 3);
          }
        },
        2,
        2,
        maxAnisotropy
      )),
    adobePlinth: () =>
      memo('adobePlinth', () =>
        mkTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#705D47';
          ctx.fillRect(0, 0, 512, 512);
          const rows = 8;
          const cols = 5;
          const rh = 512 / rows;
          const cw = 512 / cols;
          for (let r = 0; r < rows; r++) {
            const off = (r % 2) * (cw * 0.45);
            for (let c = -1; c <= cols; c++) {
              const x = c * cw + off;
              const y = r * rh;
              const v = 186 + Math.floor(Math.sin(r * 11.4 + c * 5.7) * 18);
              const g = ctx.createLinearGradient(x, y, x + cw * 0.3, y + rh);
              g.addColorStop(0, `rgb(${v + 24},${v + 8},${v - 16})`);
              g.addColorStop(1, `rgb(${v - 6},${v - 18},${v - 38})`);
              ctx.fillStyle = g;
              ctx.fillRect(x + 3, y + 3, cw - 6, rh - 6);
            }
          }
          for (let i = 0; i < 2400; i++) {
            ctx.fillStyle = i % 2 === 0 ? 'rgba(36,24,14,0.16)' : 'rgba(245,228,195,0.12)';
            ctx.fillRect((i * 197) % 512, (i * 107) % 512, 4, 3);
          }
        },
        3,
        1,
        maxAnisotropy
      )),
    adobePlinthBump: () =>
      memo('adobePlinthBump', () =>
        mkDataTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#181818';
          ctx.fillRect(0, 0, 512, 512);
          const rows = 8;
          const cols = 5;
          const rh = 512 / rows;
          const cw = 512 / cols;
          for (let r = 0; r < rows; r++) {
            const off = (r % 2) * (cw * 0.45);
            for (let c = -1; c <= cols; c++) {
              const x = c * cw + off;
              const y = r * rh;
              const h = 195 + Math.floor(Math.sin(r * 11.4 + c * 5.7) * 32);
              ctx.fillStyle = `rgb(${h},${h},${h})`;
              ctx.fillRect(x + 4, y + 4, cw - 8, rh - 8);
            }
          }
          for (let i = 0; i < 2000; i++) {
            ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.15)';
            ctx.fillRect((i * 163) % 512, (i * 229) % 512, 4, 3);
          }
        },
        3,
        1,
        maxAnisotropy
      )),
    stucco: () =>
      memo('stucco', () =>
        mkTex(
        512,
        512,
        (ctx) => {
          const g = ctx.createLinearGradient(0, 0, 0, 512);
          g.addColorStop(0, '#F0DCB4');
          g.addColorStop(0.7, '#E8CFA2');
          g.addColorStop(1, '#D7BA8B');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 512, 512);
          // Hand-troweled lime plaster sweeps & mineral grain
          for (let i = 0; i < 180; i++) {
            const x = (i * 137) % 512;
            const y = (i * 241) % 512;
            ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,250,235,0.14)' : 'rgba(130,96,52,0.08)';
            ctx.lineWidth = 10 + (i % 8);
            ctx.beginPath();
            ctx.arc(x, y, 28 + (i % 24), 0.2, 1.9);
            ctx.stroke();
          }
          for (let i = 0; i < 1800; i++) {
            ctx.fillStyle = i % 2 === 0 ? 'rgba(110,80,44,0.07)' : 'rgba(255,248,232,0.08)';
            ctx.fillRect((i * 109) % 512, (i * 199) % 512, 2, 2);
          }
        },
        2,
        1,
        maxAnisotropy
      )),
    stuccoBump: () =>
      memo('stuccoBump', () =>
        mkDataTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#808080';
          ctx.fillRect(0, 0, 512, 512);
          for (let i = 0; i < 220; i++) {
            ctx.strokeStyle = i % 2 === 0 ? 'rgba(220,220,220,0.22)' : 'rgba(40,40,40,0.22)';
            ctx.lineWidth = 8 + (i % 8);
            ctx.beginPath();
            ctx.arc((i * 137) % 512, (i * 241) % 512, 24 + (i % 22), 0.2, 1.9);
            ctx.stroke();
          }
          for (let i = 0; i < 1500; i++) {
            ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.14)';
            ctx.fillRect((i * 109) % 512, (i * 199) % 512, 2, 2);
          }
        },
        2,
        1,
        maxAnisotropy
      )),
    narraWood: () =>
      memo('narraWood', () =>
        mkTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#562E18';
          ctx.fillRect(0, 0, 512, 512);
          const planks = 8;
          const pw = 512 / planks;
          for (let p = 0; p < planks; p++) {
            const x0 = p * pw;
            const shade = Math.sin(p * 3.7) * 14;
            ctx.fillStyle = `rgb(${88 + shade},${48 + shade * 0.5},${26 + shade * 0.3})`;
            ctx.fillRect(x0 + 1, 0, pw - 2, 512);
            // Flowing vertical hardwood grain fibers
            for (let g = 0; g < 18; g++) {
              const gx = x0 + 3 + ((g * 17 + p * 7) % (pw - 6));
              ctx.strokeStyle = g % 2 === 0 ? 'rgba(32,14,6,0.26)' : 'rgba(168,108,58,0.16)';
              ctx.lineWidth = 1.4 + (g % 3) * 0.5;
              ctx.beginPath();
              ctx.moveTo(gx, 0);
              ctx.bezierCurveTo(
                gx + Math.sin(g + p) * 4,
                170,
                gx - Math.cos(g + p) * 4,
                340,
                gx,
                512
              );
              ctx.stroke();
            }
            // Plank seam groove
            ctx.fillStyle = '#241006';
            ctx.fillRect(x0, 0, 2.5, 512);
          }
        },
        2,
        2,
        maxAnisotropy
      )),
    narraWoodBump: () =>
      memo('narraWoodBump', () =>
        mkDataTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#A8A8A8';
          ctx.fillRect(0, 0, 512, 512);
          const planks = 8;
          const pw = 512 / planks;
          for (let p = 0; p < planks; p++) {
            const x0 = p * pw;
            for (let g = 0; g < 22; g++) {
              const gx = x0 + 3 + ((g * 17 + p * 7) % (pw - 6));
              ctx.strokeStyle = g % 2 === 0 ? 'rgba(40,40,40,0.4)' : 'rgba(235,235,235,0.3)';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.moveTo(gx, 0);
              ctx.lineTo(gx, 512);
              ctx.stroke();
            }
            ctx.fillStyle = '#141414';
            ctx.fillRect(x0, 0, 3, 512);
          }
        },
        2,
        2,
        maxAnisotropy
      )),
    narraWoodRoughness: () =>
      memo('narraWoodRoughness', () =>
        mkDataTex(
          256,
          256,
          (ctx) => {
            ctx.fillStyle = '#9E9E9E';
            ctx.fillRect(0, 0, 256, 256);
            const planks = 8;
            const pw = 256 / planks;
            for (let p = 0; p < planks; p++) {
              const x0 = p * pw;
              const v = 132 + Math.floor(Math.sin(p * 3.7) * 18);
              ctx.fillStyle = `rgb(${v},${v},${v})`;
              ctx.fillRect(x0 + 2, 0, pw - 3, 256);
              ctx.fillStyle = '#EAEAEA';
              ctx.fillRect(x0, 0, 2, 256);
            }
          },
          2,
          2,
          maxAnisotropy
        )
      ),
    hammeredGold: () =>
      memo('hammeredGold', () =>
        mkTex(
        512,
        512,
        (ctx) => {
          const g = ctx.createLinearGradient(0, 0, 512, 512);
          g.addColorStop(0, '#E7C55A');
          g.addColorStop(0.5, '#D4AF37');
          g.addColorStop(1, '#BC8F24');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 512, 512);
          // Hand-hammered brass dimples & warm brushed shimmer
          for (let i = 0; i < 420; i++) {
            const cx = (i * 127) % 512;
            const cy = (i * 223) % 512;
            const r = 7 + (i % 9);
            const dg = ctx.createRadialGradient(cx - 2, cy - 2, 1, cx, cy, r);
            dg.addColorStop(0, 'rgba(255,244,190,0.22)');
            dg.addColorStop(1, 'rgba(110,72,12,0.12)');
            ctx.fillStyle = dg;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fill();
          }
        },
        2,
        2,
        maxAnisotropy
      )),
    hammeredGoldBump: () =>
      memo('hammeredGoldBump', () =>
        mkDataTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#888888';
          ctx.fillRect(0, 0, 512, 512);
          for (let i = 0; i < 480; i++) {
            const cx = (i * 127) % 512;
            const cy = (i * 223) % 512;
            const r = 7 + (i % 9);
            const dg = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
            dg.addColorStop(0, '#444444');
            dg.addColorStop(0.7, '#B0B0B0');
            dg.addColorStop(1, '#D8D8D8');
            ctx.fillStyle = dg;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fill();
          }
        },
        2,
        2,
        maxAnisotropy
      )),
    basaltRock: () =>
      memo('basaltRock', () =>
        mkTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#1A222C';
          ctx.fillRect(0, 0, 512, 512);
          // Jagged volcanic strata bands & mineral fractures
          for (let i = 0; i < 65; i++) {
            const y = (i * 19) % 512;
            ctx.strokeStyle = i % 3 === 0 ? 'rgba(62,78,94,0.34)' : 'rgba(8,10,14,0.48)';
            ctx.lineWidth = 4 + (i % 7);
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(170, y + Math.sin(i) * 14);
            ctx.lineTo(340, y - Math.cos(i) * 12);
            ctx.lineTo(512, y);
            ctx.stroke();
          }
          for (let i = 0; i < 1200; i++) {
            ctx.fillStyle = i % 4 === 0 ? 'rgba(90,110,126,0.14)' : 'rgba(6,8,12,0.22)';
            ctx.fillRect((i * 151) % 512, (i * 97) % 512, 5, 3);
          }
        },
        3,
        3,
        maxAnisotropy
      )),
    basaltRockBump: () =>
      memo('basaltRockBump', () =>
        mkDataTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#787878';
          ctx.fillRect(0, 0, 512, 512);
          for (let i = 0; i < 75; i++) {
            const y = (i * 19) % 512;
            ctx.strokeStyle = i % 2 === 0 ? '#D8D8D8' : '#1E1E1E';
            ctx.lineWidth = 5 + (i % 8);
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(180, y + Math.sin(i) * 16);
            ctx.lineTo(360, y - Math.cos(i) * 14);
            ctx.lineTo(512, y);
            ctx.stroke();
          }
        },
        3,
        3,
        maxAnisotropy
      )),
    dragonScales: () =>
      memo('dragonScales', () =>
        mkTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#14262C';
          ctx.fillRect(0, 0, 512, 512);
          const rows = 12;
          const cols = 10;
          const rh = 512 / rows;
          const cw = 512 / cols;
          for (let r = 0; r <= rows; r++) {
            const off = (r % 2) * (cw * 0.5);
            for (let c = -1; c <= cols; c++) {
              const x = c * cw + off;
              const y = r * rh;
              const g = ctx.createRadialGradient(x + cw * 0.5, y + rh * 0.35, 3, x + cw * 0.5, y + rh * 0.5, cw * 0.65);
              g.addColorStop(0, '#36646E');
              g.addColorStop(0.65, '#1B363E');
              g.addColorStop(1, '#0C181C');
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.arc(x + cw * 0.5, y + rh * 0.4, cw * 0.52, 0, Math.PI);
              ctx.closePath();
              ctx.fill();
              ctx.strokeStyle = 'rgba(220,178,78,0.24)';
              ctx.lineWidth = 1.6;
              ctx.stroke();
            }
          }
        },
        3,
        3,
        maxAnisotropy
      )),
    dragonScalesBump: () =>
      memo('dragonScalesBump', () =>
        mkDataTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#1E1E1E';
          ctx.fillRect(0, 0, 512, 512);
          const rows = 12;
          const cols = 10;
          const rh = 512 / rows;
          const cw = 512 / cols;
          for (let r = 0; r <= rows; r++) {
            const off = (r % 2) * (cw * 0.5);
            for (let c = -1; c <= cols; c++) {
              const x = c * cw + off;
              const y = r * rh;
              const g = ctx.createRadialGradient(x + cw * 0.5, y + rh * 0.35, 2, x + cw * 0.5, y + rh * 0.5, cw * 0.58);
              g.addColorStop(0, '#F5F5F5');
              g.addColorStop(0.75, '#787878');
              g.addColorStop(1, '#202020');
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.arc(x + cw * 0.5, y + rh * 0.4, cw * 0.52, 0, Math.PI);
              ctx.closePath();
              ctx.fill();
            }
          }
        },
        3,
        3,
        maxAnisotropy
      )),
    crimsonDragonScales: () =>
      memo('crimsonDragonScales', () =>
        mkTex(
        512,
        512,
        (ctx) => {
          // Dark volcanic obsidian-crimson recessed hide underneath the overlapping scales
          ctx.fillStyle = '#180406';
          ctx.fillRect(0, 0, 512, 512);

          // Glowing sub-scale magma seam traces visible in narrow crevices
          ctx.strokeStyle = 'rgba(255, 84, 22, 0.55)';
          ctx.lineWidth = 3.2;
          for (let v = 0; v < 7; v++) {
            ctx.beginPath();
            let vx = (v * 83) % 512;
            let vy = 0;
            ctx.moveTo(vx, vy);
            for (let step = 1; step <= 10; step++) {
              vx += Math.sin(step * 1.9 + v * 2.3) * 28;
              vy = (step / 10) * 512;
              ctx.lineTo(vx, vy);
            }
            ctx.stroke();
          }

          // Overlapping sculpted pointed diamond/shield dragon scales in deep crimson
          const rows = 12;
          const cols = 10;
          const rh = 512 / rows;
          const cw = 512 / cols;
          for (let r = -1; r <= rows + 1; r++) {
            const off = (((r % 2) + 2) % 2) * (cw * 0.5);
            for (let c = -1; c <= cols + 1; c++) {
              const cx = c * cw + off + cw * 0.5;
              const ty = r * rh;
              const hw = cw * 0.53;
              const sh = rh * 1.28;

              // Subtle per-scale crimson hue/brightness variation for organic dragon hide
              const h = Math.abs(Math.sin(r * 12.9898 + c * 78.233) * 43758.5453) % 1;
              const topCol = h > 0.65 ? '#C62828' : h > 0.3 ? '#AA1E22' : '#90171C';
              const midCol = h > 0.5 ? '#751017' : '#610C13';
              const rimCol = '#250407';

              const g = ctx.createRadialGradient(cx, ty + sh * 0.34, 2, cx, ty + sh * 0.48, hw * 1.15);
              g.addColorStop(0, topCol);
              g.addColorStop(0.58, midCol);
              g.addColorStop(1, rimCol);

              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.moveTo(cx, ty);
              ctx.quadraticCurveTo(cx + hw * 1.05, ty + sh * 0.28, cx + hw * 0.72, ty + sh * 0.76);
              ctx.lineTo(cx, ty + sh);
              ctx.lineTo(cx - hw * 0.72, ty + sh * 0.76);
              ctx.quadraticCurveTo(cx - hw * 1.05, ty + sh * 0.28, cx, ty);
              ctx.closePath();
              ctx.fill();

              // Crisp dark scale shadow edge
              ctx.strokeStyle = 'rgba(20, 3, 5, 0.85)';
              ctx.lineWidth = 2.0;
              ctx.stroke();

              // Raised central dragon scale keel highlight catching warm volcanic light
              ctx.strokeStyle = 'rgba(255, 138, 92, 0.34)';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.moveTo(cx, ty + sh * 0.16);
              ctx.lineTo(cx, ty + sh * 0.88);
              ctx.stroke();
            }
          }
        },
        3,
        3,
        maxAnisotropy
      )),
    crimsonDragonScalesBump: () =>
      memo('crimsonDragonScalesBump', () =>
        mkDataTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#121212';
          ctx.fillRect(0, 0, 512, 512);
          const rows = 12;
          const cols = 10;
          const rh = 512 / rows;
          const cw = 512 / cols;
          for (let r = -1; r <= rows + 1; r++) {
            const off = (((r % 2) + 2) % 2) * (cw * 0.5);
            for (let c = -1; c <= cols + 1; c++) {
              const cx = c * cw + off + cw * 0.5;
              const ty = r * rh;
              const hw = cw * 0.52;
              const sh = rh * 1.26;

              const g = ctx.createRadialGradient(cx, ty + sh * 0.38, 2, cx, ty + sh * 0.5, hw * 1.1);
              g.addColorStop(0, '#F6F6F6');
              g.addColorStop(0.68, '#848484');
              g.addColorStop(1, '#1A1A1A');
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.moveTo(cx, ty);
              ctx.quadraticCurveTo(cx + hw * 1.02, ty + sh * 0.28, cx + hw * 0.7, ty + sh * 0.76);
              ctx.lineTo(cx, ty + sh);
              ctx.lineTo(cx - hw * 0.7, ty + sh * 0.76);
              ctx.quadraticCurveTo(cx - hw * 1.02, ty + sh * 0.28, cx, ty);
              ctx.closePath();
              ctx.fill();

              // Embossed central scale spine ridge
              ctx.strokeStyle = '#FFFFFF';
              ctx.lineWidth = 2.4;
              ctx.beginPath();
              ctx.moveTo(cx, ty + sh * 0.14);
              ctx.lineTo(cx, ty + sh * 0.9);
              ctx.stroke();

              // Deep carved crevice outline
              ctx.strokeStyle = '#0D0D0D';
              ctx.lineWidth = 2.2;
              ctx.stroke();
            }
          }
        },
        3,
        3,
        maxAnisotropy
      )),
    crimsonDragonScalesEmissive: () =>
      memo('crimsonDragonScalesEmissive', () =>
        mkTex(
        512,
        512,
        (ctx) => {
          // Pure black on dragon scale faces; molten volcanic glow strictly along recessed cracks
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, 512, 512);

          const rows = 12;
          const cols = 10;
          const rh = 512 / rows;
          const cw = 512 / cols;

          // Subtle fiery glow outlining select scale seams so lava appears to pulse beneath the armor
          for (let r = -1; r <= rows + 1; r++) {
            const off = (((r % 2) + 2) % 2) * (cw * 0.5);
            for (let c = -1; c <= cols + 1; c++) {
              const cx = c * cw + off + cw * 0.5;
              const ty = r * rh;
              const hw = cw * 0.53;
              const sh = rh * 1.28;
              const veinStrength = Math.abs(Math.sin(r * 1.7 + c * 2.9));
              if (veinStrength < 0.38) continue;

              ctx.strokeStyle =
                veinStrength > 0.78 ? 'rgba(255, 132, 34, 0.92)' : 'rgba(210, 48, 12, 0.52)';
              ctx.lineWidth = veinStrength > 0.78 ? 3.0 : 1.7;
              ctx.beginPath();
              ctx.moveTo(cx + hw * 0.72, ty + sh * 0.76);
              ctx.lineTo(cx, ty + sh);
              ctx.lineTo(cx - hw * 0.72, ty + sh * 0.76);
              ctx.stroke();
            }
          }

          // Primary jagged volcanic magma veins threading diagonally across the hide
          for (let v = 0; v < 5; v++) {
            ctx.strokeStyle = 'rgba(255, 92, 18, 0.78)';
            ctx.lineWidth = 4.2;
            ctx.beginPath();
            let vx = (v * 107 + 24) % 512;
            ctx.moveTo(vx, 0);
            for (let step = 1; step <= 12; step++) {
              vx += Math.sin(step * 2.2 + v * 1.7) * 24;
              ctx.lineTo(vx, (step / 12) * 512);
            }
            ctx.stroke();

            ctx.strokeStyle = 'rgba(255, 206, 92, 0.85)';
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
        },
        3,
        3,
        maxAnisotropy
      )),
    mossyCanyonRock: () =>
      memo('mossyCanyonRock', () =>
        mkTex(
        512,
        512,
        (ctx) => {
          // Layered river-carved volcanic slate rock with lush damp emerald moss seams
          ctx.fillStyle = '#24302c';
          ctx.fillRect(0, 0, 512, 512);
          for (let row = 0; row < 14; row++) {
            const y0 = (row / 14) * 512;
            const h = 512 / 14 + 4;
            const shade = 34 + Math.floor(Math.sin(row * 2.1) * 10);
            const g = ctx.createLinearGradient(0, y0, 0, y0 + h);
            g.addColorStop(0, `rgb(${shade + 12},${shade + 22},${shade + 18})`);
            g.addColorStop(0.55, `rgb(${shade},${shade + 8},${shade + 7})`);
            g.addColorStop(1, `rgb(${shade - 10},${shade - 4},${shade - 6})`);
            ctx.fillStyle = g;
            ctx.fillRect(0, y0, 512, h);

            // Organic horizontal stone fracture seams with verdant canyon moss
            ctx.strokeStyle = row % 3 === 0 ? 'rgba(34, 96, 54, 0.72)' : 'rgba(12, 18, 16, 0.78)';
            ctx.lineWidth = row % 3 === 0 ? 5.5 : 2.6;
            ctx.beginPath();
            ctx.moveTo(0, y0);
            for (let x = 0; x <= 512; x += 32) {
              ctx.lineTo(x, y0 + Math.sin(x * 0.04 + row * 1.9) * 6);
            }
            ctx.stroke();
          }
          // Damp emerald moss patches clinging to rock shelves
          for (let m = 0; m < 42; m++) {
            const mx = (m * 131 + 29) % 512;
            const my = (m * 197 + 43) % 512;
            const mr = 18 + (m % 5) * 9;
            const mg = ctx.createRadialGradient(mx, my, 2, mx, my, mr);
            mg.addColorStop(0, 'rgba(38, 112, 58, 0.74)');
            mg.addColorStop(0.6, 'rgba(26, 78, 44, 0.45)');
            mg.addColorStop(1, 'rgba(22, 54, 34, 0)');
            ctx.fillStyle = mg;
            ctx.beginPath();
            ctx.arc(mx, my, mr, 0, Math.PI * 2);
            ctx.fill();
          }
          // Fine wet mineral speckle
          for (let i = 0; i < 2400; i++) {
            ctx.fillStyle = i % 3 === 0 ? 'rgba(180,210,198,0.11)' : 'rgba(8,14,12,0.18)';
            ctx.fillRect((i * 157) % 512, (i * 223) % 512, 3, 2);
          }
        },
        4,
        2,
        maxAnisotropy
      )),
    mossyCanyonRockBump: () =>
      memo('mossyCanyonRockBump', () =>
        mkDataTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#787878';
          ctx.fillRect(0, 0, 512, 512);
          for (let row = 0; row < 14; row++) {
            const y0 = (row / 14) * 512;
            const h = 512 / 14;
            const v = 148 + Math.floor(Math.sin(row * 2.1) * 32);
            ctx.fillStyle = `rgb(${v},${v},${v})`;
            ctx.fillRect(0, y0 + 2, 512, h - 4);
            ctx.strokeStyle = '#181818';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(0, y0);
            for (let x = 0; x <= 512; x += 32) {
              ctx.lineTo(x, y0 + Math.sin(x * 0.04 + row * 1.9) * 6);
            }
            ctx.stroke();
          }
          for (let i = 0; i < 2000; i++) {
            ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.22)';
            ctx.fillRect((i * 173) % 512, (i * 239) % 512, 4, 3);
          }
        },
        4,
        2,
        maxAnisotropy
      )),
    wovenBamboo: () =>
      memo('wovenBamboo', () =>
        mkTex(
        512,
        512,
        (ctx) => {
          // Authentic golden-tan Filipino sawali / woven rattan crosshatch pattern
          ctx.fillStyle = '#754e28';
          ctx.fillRect(0, 0, 512, 512);
          const step = 32;
          for (let r = 0; r < 16; r++) {
            for (let c = 0; c < 16; c++) {
              const x = c * step;
              const y = r * step;
              const over = (r + c) % 2 === 0;
              const g = over
                ? ctx.createLinearGradient(x, y, x + step, y)
                : ctx.createLinearGradient(x, y, x, y + step);
              g.addColorStop(0, '#6a4522');
              g.addColorStop(0.5, over ? '#caa05c' : '#b88b48');
              g.addColorStop(1, '#5e3c1c');
              ctx.fillStyle = g;
              ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
              // Subtle bamboo fiber striations
              ctx.strokeStyle = 'rgba(72, 44, 18, 0.25)';
              ctx.lineWidth = 1;
              for (let f = 6; f < step; f += 7) {
                ctx.beginPath();
                if (over) {
                  ctx.moveTo(x + 2, y + f);
                  ctx.lineTo(x + step - 2, y + f);
                } else {
                  ctx.moveTo(x + f, y + 2);
                  ctx.lineTo(x + f, y + step - 2);
                }
                ctx.stroke();
              }
            }
          }
        },
        2,
        2,
        maxAnisotropy
      )),
    wovenBambooBump: () =>
      memo('wovenBambooBump', () =>
        mkDataTex(
        512,
        512,
        (ctx) => {
          ctx.fillStyle = '#303030';
          ctx.fillRect(0, 0, 512, 512);
          const step = 32;
          for (let r = 0; r < 16; r++) {
            for (let c = 0; c < 16; c++) {
              const x = c * step;
              const y = r * step;
              const over = (r + c) % 2 === 0;
              const g = over
                ? ctx.createLinearGradient(x, y, x + step, y)
                : ctx.createLinearGradient(x, y, x, y + step);
              g.addColorStop(0, '#555555');
              g.addColorStop(0.5, '#ebebeb');
              g.addColorStop(1, '#555555');
              ctx.fillStyle = g;
              ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
            }
          }
        },
        2,
        2,
        maxAnisotropy
      )),
  };
}

export function createSkyShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uHorizonCol: { value: new THREE.Color(0x452866) },
      uMidCol: { value: new THREE.Color(0x132459) },
      uZenithCol: { value: new THREE.Color(0x050c29) },
      uGlowWarm: { value: new THREE.Color(0xff7a42) },
      uGlowGold: { value: new THREE.Color(0xffcc6e) },
      uStarVis: { value: 1.0 },
      uMoonVis: { value: 1.0 },
    },
    vertexShader:
      'varying vec3 vW; void main(){ vW=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }',
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uHorizonCol;
      uniform vec3 uMidCol;
      uniform vec3 uZenithCol;
      uniform vec3 uGlowWarm;
      uniform vec3 uGlowGold;
      uniform float uStarVis;
      uniform float uMoonVis;
      varying vec3 vW;
      float h3(vec3 p){ p=fract(p*0.3183099+0.1)*17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float vnoise(vec2 p){
        vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        float a=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5453);
        float b=fract(sin(dot(i+vec2(1.0,0.0),vec2(127.1,311.7)))*43758.5453);
        float c=fract(sin(dot(i+vec2(0.0,1.0),vec2(127.1,311.7)))*43758.5453);
        float d=fract(sin(dot(i+vec2(1.0,1.0),vec2(127.1,311.7)))*43758.5453);
        return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
      }
      float fbm(vec2 p){
        float v=0.0; float a=0.5;
        for(int i=0;i<3;i++){ v+=a*vnoise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; }
        return v;
      }
      void main(){
        vec3 d=normalize(vW); float h=clamp(d.y,-0.08,1.0);
        // Mood-responsive cinematic sky gradient
        vec3 col=mix(uHorizonCol, uMidCol, smoothstep(-0.02,0.24,h));
        col=mix(col, uZenithCol, smoothstep(0.20,0.78,h));
        // Golden sunset/twilight afterglow ribbon over the mountain ridge
        vec3 sunDir=normalize(vec3(0.26,0.045,-0.96));
        float al=max(dot(d, sunDir), 0.0);
        float b=exp(-abs(d.y-0.044)*8.5);
        col+=uGlowWarm*(pow(al,2.0)*b*0.58 + pow(al,4.5)*b*0.86);
        col+=uGlowGold*pow(al,10.0)*exp(-abs(d.y-0.025)*13.0)*0.88;
        // Subtle horizon atmospheric scattering band
        col+=mix(uHorizonCol, uGlowWarm, 0.35)*exp(-abs(h)*18.0)*0.22;
        // Softly illuminated high-altitude twilight cirrus clouds catching amber afterglow
        if(h>0.03){
          vec2 cuv=d.xz/(h+0.26)*1.35 + vec2(uTime*0.006, -uTime*0.003);
          float cl=fbm(cuv);
          float cloudMask=smoothstep(0.46, 0.76, cl) * smoothstep(0.03, 0.18, h) * (1.0-smoothstep(0.55, 0.88, h));
          vec3 cloudCol=mix(uMidCol*1.65, uGlowGold, pow(al, 1.6)*0.82);
          col=mix(col, cloudCol, cloudMask*0.44);
        }
        // Luminous Harvest Moon + atmospheric silver-blue scattering halo
        vec3 moonDir=normalize(vec3(-0.36, 0.34, -0.87));
        float md=dot(d, moonDir);
        float moonHalo=(pow(max(md, 0.0), 18.0)*0.34 + pow(max(md, 0.0), 140.0)*0.55)*uMoonVis;
        col+=vec3(0.62,0.78,1.0)*moonHalo;
        float moonDisc=smoothstep(0.9986, 0.99915, md)*clamp(uMoonVis, 0.0, 1.0);
        float crater=0.88+0.12*vnoise(d.xy*95.0);
        col=mix(col, vec3(1.0,0.96,0.86)*crater*1.25, moonDisc);
        // Two-tier twinkling starfield
        if(uStarVis>0.02 && h>0.12){
          float s1=h3(floor(d*210.0));
          float s2=h3(floor(d*115.0));
          float starFade=smoothstep(0.12, 0.38, h)*uStarVis;
          if(s1>0.9960) col+=vec3(0.92,0.95,1.0)*(0.45+0.55*sin(uTime*2.4+s1*240.0))*starFade*0.85;
          if(s2>0.9978 && h>0.18) col+=vec3(1.0,0.93,0.78)*(0.65+0.35*sin(uTime*1.7+s2*190.0))*starFade*1.15;
        }
        gl_FragColor=vec4(col,1.0);
      }`,
  });
}

export function createWaterShader(isRapids: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader:
      'varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vW=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }',
    fragmentShader: isRapids
      ? `
      uniform float uTime; varying vec2 vUv; varying vec3 vW;
      void main(){
        float bank=abs(vUv.x-0.5)*2.0;
        float f=sin(vUv.y*34.0-uTime*4.6+sin(vUv.x*9.0)*1.3)*0.5+0.5;
        float caustic=sin(vW.x*2.6+uTime*2.2)*sin(vW.z*2.9-uTime*2.7)*0.5+0.5;
        float sparkle=pow(max(0.0, sin(vW.x*3.4+uTime*3.2)*cos(vW.z*3.1-uTime*4.1)), 5.0);
        vec3 col=mix(vec3(0.03,0.40,0.68), vec3(0.18,0.96,1.0), 0.50+0.35*sin(vUv.y*16.0-uTime*3.0)+caustic*0.18);
        col=mix(col, vec3(0.94,1.0,1.0), smoothstep(0.54,0.94,f)*0.72 + smoothstep(0.64,0.96,bank)*0.58);
        col+=vec3(0.80,1.0,1.0)*sparkle*0.62;
        gl_FragColor=vec4(col, smoothstep(1.0,0.86,bank)*0.95);
      }`
      : `
      uniform float uTime; varying vec2 vUv; varying vec3 vW;
      void main(){
        float r=length((vUv-0.5)*2.0);
        vec3 viewD=normalize(cameraPosition - vW);
        float fresnel=pow(1.0-clamp(abs(viewD.y), 0.0, 1.0), 2.4);
        float w1=sin(vW.x*1.8+uTime*1.4)*cos(vW.z*2.0-uTime*1.1);
        float w2=sin(vW.x*3.7-uTime*2.1+vW.z*2.6)*0.5;
        float w3=cos(vW.x*5.2+vW.z*4.4-uTime*2.6)*0.25;
        float shimmer=pow(max(0.0, w1*0.55+w2*0.30+w3*0.15), 3.0);
        vec3 deepCol=vec3(0.03,0.08,0.22);
        vec3 skyRefl=vec3(0.28,0.44,0.78);
        vec3 col=mix(deepCol, skyRefl, clamp(0.32+fresnel*0.62+w1*0.14, 0.0, 1.0));
        // Warm park lantern & Bakunawa fire shimmer mirrored across the twilight lake
        col=mix(col, vec3(0.96,0.56,0.36), smoothstep(0.55,0.0,abs(vUv.x-0.48))*(0.34+fresnel*0.24));
        col+=vec3(1.0,0.68,0.28)*smoothstep(0.55,0.05,vUv.y)*(0.34+0.34*max(w1+w2*0.5,0.0));
        col+=vec3(0.88,0.94,1.0)*shimmer*(0.52+fresnel*0.38);
        gl_FragColor=vec4(col, smoothstep(1.0,0.82,r)*0.95);
      }`,
  });
}

export function createWaterfallShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float topLock = smoothstep(1.0, 0.84, uv.y);
        float sideFade = smoothstep(0.0, 0.18, uv.x) * smoothstep(1.0, 0.82, uv.x);
        float ripple =
          sin(uv.y * 11.0 + uTime * 6.8 + uv.x * 7.0) * 0.045 +
          cos(uv.y * 19.0 + uTime * 10.5 - uv.x * 11.0) * 0.022;
        pos += normal * ripple * topLock * sideFade;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;

      float wfHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float wfNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(wfHash(i), wfHash(i + vec2(1.0, 0.0)), u.x),
          mix(wfHash(i + vec2(0.0, 1.0)), wfHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float wfFbm(vec2 p) {
        float v = 0.0;
        float a = 0.55;
        for (int i = 0; i < 3; i++) {
          v += a * wfNoise(p);
          p = p * vec2(2.04, 1.92) + vec2(13.7, 7.3);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        // vUv.y = 1.0 at rock spout lip, 0.0 at plunge pool; +uTime scrolls features smoothly downward
        float fall = 1.0 - vUv.y;
        float yFlow = vUv.y * 1.55 - 0.22 * fall * fall;

        // Subtle organic lateral domain warp so vertical chutes weave naturally
        float warp = (wfNoise(vec2(vUv.x * 5.0, yFlow * 1.8 + uTime * 1.65)) - 0.5) * 0.65;

        // Layer 1: Broad rushing turquoise-aqua body streams
        float bodyStream = wfFbm(vec2(vUv.x * 6.5 + warp, yFlow * 1.5 + uTime * 2.25));
        // Layer 2: Faster, narrower vertical whitewater foam cascades
        float foamChutes = wfFbm(vec2(vUv.x * 13.5 - warp * 0.75, yFlow * 2.3 + uTime * 3.9));
        // Layer 3: High-speed fine sparkling aeration filaments
        float fineSpray = wfNoise(vec2(vUv.x * 26.0 + warp * 0.4, yFlow * 4.2 + uTime * 6.1));

        // Natural crest foam spilling over stone lip + churning whitewater boil at plunge pool
        float crestFoam = smoothstep(0.76, 0.96, vUv.y) * (0.45 + 0.55 * foamChutes);
        float plungeBoil = smoothstep(0.32, 0.02, vUv.y) * (0.55 + 0.45 * fineSpray);

        float whitewater = clamp(
          smoothstep(0.46, 0.84, foamChutes) * 0.74 +
          smoothstep(0.58, 0.92, fineSpray) * 0.34 +
          crestFoam * 0.68 +
          plungeBoil * 0.82,
          0.0,
          1.0
        );

        // Subtle grazing-angle shimmer
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalW), viewDir)), 2.2);

        vec3 deepAqua = vec3(0.05, 0.44, 0.66);
        vec3 midTurquoise = vec3(0.18, 0.86, 0.96);
        vec3 foamWhite = vec3(0.95, 0.99, 1.0);

        vec3 col = mix(deepAqua, midTurquoise, clamp(bodyStream * 1.15 + 0.15, 0.0, 1.0));
        col = mix(col, foamWhite, whitewater);
        col += vec3(0.55, 0.95, 1.0) * fresnel * 0.28;

        // Organic noise-modulated feathered silhouette (eliminates hard rectangular plane borders)
        float edgeWave = (wfNoise(vec2(vUv.x * 9.0, yFlow * 2.2 + uTime * 2.6)) - 0.5) * 0.12;
        float leftEdge = smoothstep(0.02 + edgeWave, 0.19 + edgeWave, vUv.x);
        float rightEdge = smoothstep(0.98 + edgeWave, 0.81 + edgeWave, vUv.x);
        float topEdge = smoothstep(1.0, 0.89, vUv.y);
        float bottomEdge = smoothstep(0.0, 0.08, vUv.y);
        float silhouette = leftEdge * rightEdge * topEdge * bottomEdge;

        // Water thickness varies across chutes: thick opaque foam ribbons, translucent glassy gaps
        float alpha = silhouette * clamp(0.54 + bodyStream * 0.24 + whitewater * 0.36 + plungeBoil * 0.15, 0.0, 0.96);
        if (alpha < 0.02) discard;

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Evaluates a closed centripetal Catmull-Rom spline from sculpted waypoints,
 * uniformly arc-length resamples it, applies gentle zero-shrinkage Taubin
 * curvature fairing to remove sudden directional kinks while preserving peak
 * heights and loop geometry, and returns a final closed centripetal CatmullRomCurve3.
 */
export function buildSmoothCatmullRomTrack(
  waypoints: THREE.Vector3[],
  samples = 220
): THREE.CatmullRomCurve3 {
  const base = new THREE.CatmullRomCurve3(waypoints, true, 'centripetal');
  let pts: THREE.Vector3[] = [];
  for (let i = 0; i < samples; i++) {
    pts.push(base.getPointAt(i / samples));
  }

  const stepSmooth = (arr: THREE.Vector3[], w: number): THREE.Vector3[] => {
    const m = arr.length;
    const next: THREE.Vector3[] = new Array(m);
    for (let i = 0; i < m; i++) {
      const p0 = arr[(i - 1 + m) % m];
      const p1 = arr[i];
      const p2 = arr[(i + 1) % m];
      next[i] = new THREE.Vector3(
        p1.x + w * ((p0.x + p2.x) * 0.5 - p1.x),
        p1.y + w * ((p0.y + p2.y) * 0.5 - p1.y),
        p1.z + w * ((p0.z + p2.z) * 0.5 - p1.z)
      );
    }
    return next;
  };

  // Gentle low-pass removes piecewise control-point corners; Taubin passes polish C² curvature without shrinking hills
  for (let it = 0; it < 6; it++) {
    pts = stepSmooth(pts, 0.42);
  }
  for (let it = 0; it < 24; it++) {
    pts = stepSmooth(pts, 0.45);
    pts = stepSmooth(pts, -0.465);
  }

  return new THREE.CatmullRomCurve3(pts, true, 'centripetal');
}

export function buildCoasterFrames(curve: THREE.CatmullRomCurve3, n: number): CoasterFrames {
  const pts: THREE.Vector3[] = [];
  const tans: THREE.Vector3[] = [];
  const q = new THREE.Quaternion();
  const worldUp = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= n; i++) {
    const u = i === n ? 0 : i / n;
    pts.push(curve.getPointAt(u));
    tans.push(curve.getTangentAt(u).normalize());
  }

  // Smoothed horizontal curvature drives natural inward roller-coaster banking
  const totalLen = Math.max(1, curve.getLength());
  const avgDs = totalLen / n;
  const win = Math.max(6, Math.round(n * 0.025));
  const bankTilt: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const tPrev = tans[(i - win + n) % n];
    const tNext = tans[(i + win) % n];
    const dt = new THREE.Vector3().subVectors(tNext, tPrev).divideScalar(2 * win * avgDs);
    dt.y = 0;
    const pitchDamp = 1 - THREE.MathUtils.smoothstep(Math.abs(tans[i].y), 0.45, 0.8);
    dt.multiplyScalar(2.4 * pitchDamp);
    if (dt.length() > 0.44) dt.setLength(0.44); // cap bank around ~24-28 deg
    bankTilt.push(dt);
  }

  const ups: THREE.Vector3[] = new Array(n + 1);
  const rights: THREE.Vector3[] = new Array(n + 1);
  const targetUp = new THREE.Vector3();

  let curRt = new THREE.Vector3().crossVectors(worldUp, tans[0]).normalize();
  let curUp = new THREE.Vector3().crossVectors(tans[0], curRt).normalize();

  // Two-pass transport: pure parallel transport inside vertical loops,
  // smooth upright + inward-bank relaxation on upright track eliminates global holonomy twist
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const prevIdx = (i - 1 + n) % n;
      if (pass > 0 || i > 0) {
        q.setFromUnitVectors(tans[prevIdx], tans[i]);
        curUp = curUp.clone().applyQuaternion(q).normalize();
      }

      const uprightWeight =
        THREE.MathUtils.smoothstep(curUp.y, 0.25, 0.72) *
        (1 - THREE.MathUtils.smoothstep(Math.abs(tans[i].y), 0.58, 0.86));

      if (uprightWeight > 0.001) {
        targetUp.copy(worldUp).add(bankTilt[i]);
        targetUp.addScaledVector(tans[i], -targetUp.dot(tans[i]));
        if (targetUp.lengthSq() > 1e-5) {
          targetUp.normalize();
          curUp.lerp(targetUp, 0.12 * uprightWeight).normalize();
        }
      }

      curRt = new THREE.Vector3().crossVectors(curUp, tans[i]).normalize();
      curUp.crossVectors(tans[i], curRt).normalize();

      if (pass === 1) {
        ups[i] = curUp.clone();
        rights[i] = curRt.clone();
      }
    }
  }

  // Periodic Gaussian roll-filtering removes any residual micro-jerks in banking transitions
  const smoothBuf: THREE.Vector3[] = new Array(n);
  for (let iter = 0; iter < 6; iter++) {
    for (let i = 0; i < n; i++) {
      const uPrev = ups[(i - 1 + n) % n];
      const uCurr = ups[i];
      const uNext = ups[(i + 1) % n];
      const blended = new THREE.Vector3()
        .addScaledVector(uPrev, 0.25)
        .addScaledVector(uCurr, 0.5)
        .addScaledVector(uNext, 0.25);
      // Project perpendicular to tans[i]
      blended.addScaledVector(tans[i], -blended.dot(tans[i]));
      smoothBuf[i] = blended.lengthSq() > 1e-5 ? blended.normalize() : uCurr.clone();
    }
    for (let i = 0; i < n; i++) {
      ups[i].copy(smoothBuf[i]);
      rights[i].crossVectors(ups[i], tans[i]).normalize();
      ups[i].crossVectors(tans[i], rights[i]).normalize();
    }
  }

  ups[n] = ups[0].clone();
  rights[n] = rights[0].clone();

  return { pts, tans, ups, rights, n };
}

export function sampleFrame(
  f: CoasterFrames,
  u: number,
  p: THREE.Vector3,
  t: THREE.Vector3,
  up: THREE.Vector3,
  rt: THREE.Vector3
) {
  const w = ((u % 1) + 1) % 1;
  const x = w * f.n;
  const i0 = Math.floor(x);
  const i1 = (i0 + 1) % f.n;
  const a = x - i0;
  p.lerpVectors(f.pts[i0], f.pts[i1], a);
  t.lerpVectors(f.tans[i0], f.tans[i1], a).normalize();
  up.lerpVectors(f.ups[i0], f.ups[i1], a).normalize();
  rt.crossVectors(up, t).normalize();
  up.crossVectors(t, rt).normalize();
}

export function buildRibbon(
  curve: THREE.CatmullRomCurve3,
  segs: number,
  wFn: (u: number) => number
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const rt = new THREE.Vector3();

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u).normalize();
    rt.crossVectors(up, t).normalize();
    const hw = wFn(u) * 0.5;
    pos.push(p.x - rt.x * hw, p.y, p.z - rt.z * hw, p.x + rt.x * hw, p.y, p.z + rt.z * hw);
    uvs.push(0, u, 1, u);
    if (i < segs) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function makeRooster(scale: number, isGold: boolean): THREE.Group {
  return buildDetailedRooster(scale, isGold);
}

export function makeCarriage(): THREE.Group {
  const g = new THREE.Group();
  const mM = new THREE.MeshStandardMaterial({ color: 0x6b1426, roughness: 0.36 });
  const gM = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    emissive: 0xa87616,
    emissiveIntensity: 0.65,
    metalness: 0.78,
  });

  const tub = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.72, 1.5), mM);
  tub.position.y = 0.58;
  g.add(tub);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.14, 1.58), gM);
  trim.position.y = 0.95;
  g.add(trim);

  for (const sx of [-0.5, 0.5]) {
    for (const sz of [-0.6, 0.6]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 6), gM);
      p.position.set(sx, 1.45, sz);
      g.add(p);
      const w = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.05, 6, 10), gM);
      w.rotation.y = Math.PI / 2;
      w.position.set(sx * 1.16, 0.28, sz * 0.85);
      g.add(w);
    }
  }

  const rf = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.65, 8), gM);
  rf.position.y = 2.22;
  g.add(rf);
  return g;
}
