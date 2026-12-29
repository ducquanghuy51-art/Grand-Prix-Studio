import * as THREE from 'three';
import { TIRE_COMPOUNDS, TireCompound } from '../core/tireAndThermal';
import { WeatherAtmosphere } from '../themes/liveryAndWeather';

export interface ProceduralTexturePack {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  curbMap: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
  carbonBump: THREE.CanvasTexture;
  tireTreadMap: THREE.CanvasTexture;
  tireTreadBump: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  tireSidewallMaps: Record<TireCompound, THREE.CanvasTexture>;
  maxAniso: number;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function createAsphaltTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bumpCtx] = makeCanvas(size, size);

  const img = ctx.createImageData(size, size);
  const bImg = bumpCtx.createImageData(size, size);
  const data = img.data;
  const bData = bImg.data;

  let seed = 1337;
  for (let i = 0; i < size * size; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const n = (seed >>> 24) & 255;
    const v = 34 + (n & 23);
    const idx = i * 4;
    data[idx] = v;
    data[idx + 1] = v + 1;
    data[idx + 2] = v + 4;
    data[idx + 3] = 255;

    const bv = 96 + (n & 63);
    bData[idx] = bv;
    bData[idx + 1] = bv;
    bData[idx + 2] = bv;
    bData[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  bumpCtx.putImageData(bImg, 0, 0);

  const grooveGrad = ctx.createLinearGradient(0, 0, size, 0);
  grooveGrad.addColorStop(0.0, 'rgba(10,11,14,0)');
  grooveGrad.addColorStop(0.28, 'rgba(10,11,14,0.22)');
  grooveGrad.addColorStop(0.42, 'rgba(8,9,12,0.34)');
  grooveGrad.addColorStop(0.5, 'rgba(14,15,18,0.12)');
  grooveGrad.addColorStop(0.58, 'rgba(8,9,12,0.34)');
  grooveGrad.addColorStop(0.72, 'rgba(10,11,14,0.22)');
  grooveGrad.addColorStop(1.0, 'rgba(10,11,14,0)');
  ctx.fillStyle = grooveGrad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(7,8,10,0.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 28; i++) {
    const rx = size * (0.24 + ((i * 37) % 100) / 190);
    ctx.beginPath();
    ctx.moveTo(rx, 0);
    ctx.lineTo(rx + ((i % 5) - 2) * 3, size);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(242, 244, 248, 0.94)';
  ctx.fillRect(14, 0, 9, size);
  ctx.fillRect(size - 23, 0, 9, size);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.ClampToEdgeWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = maxAniso;

  return { map, bump };
}

function createCurbTexture(maxAniso: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);
  const stripes = 4;
  const h = 512 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#d91616' : '#f1f3f5';
    ctx.fillRect(0, i * h, 256, h);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, i * h, 256, 5);
  }
  ctx.fillStyle = 'rgba(18, 20, 24, 0.22)';
  for (let i = 0; i < 18; i++) {
    ctx.fillRect(40 + ((i * 19) % 160), (i * 37) % 512, 54, 7);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createCarbonTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const [canvas, ctx] = makeCanvas(256, 256);
  const [bCanvas, bCtx] = makeCanvas(256, 256);

  ctx.fillStyle = '#111318';
  ctx.fillRect(0, 0, 256, 256);
  bCtx.fillStyle = '#555555';
  bCtx.fillRect(0, 0, 256, 256);

  // Authentic 2x2 diagonal twill weave (Formula 1 autoclave carbon fiber)
  const cell = 8;
  for (let y = 0; y < 256; y += cell) {
    for (let x = 0; x < 256; x += cell) {
      const phase = ((x + y) / cell) % 4;
      const bright = phase === 0 || phase === 1;
      ctx.fillStyle = bright ? '#262c38' : '#0f1116';
      ctx.fillRect(x, y, cell - 1, cell - 1);
      ctx.fillStyle = bright ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.36)';
      ctx.fillRect(x, y, cell, 2);

      bCtx.fillStyle = bright ? '#dcdcdc' : '#383838';
      bCtx.fillRect(x, y, cell - 1, cell - 1);
      bCtx.fillStyle = '#181818';
      bCtx.fillRect(x, y + cell - 1, cell, 1);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(16, 16);
  map.anisotropy = maxAniso;

  const bump = new THREE.CanvasTexture(bCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(16, 16);
  bump.anisotropy = maxAniso;

  return { map, bump };
}

/**
 * Procedural Pirelli Formula 1 rubber tire tread (micro-graining, thermal sheen & mold seam).
 */
function createTireTreadTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bCanvas, bCtx] = makeCanvas(size, size);

  const img = ctx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const d = img.data;
  const bd = bImg.data;

  let seed = 7742;
  for (let y = 0; y < size; y++) {
    // Subtle circumferential rubber scrubbing & central mold line across tire width (v)
    const band = Math.sin((y / size) * Math.PI * 6) * 4;
    const isCenterSeam = Math.abs(y - size * 0.5) < 2;
    const isWearBand = y > size * 0.22 && y < size * 0.78;
    for (let x = 0; x < size; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const grain = ((seed >>> 24) & 15) - 7;
      const base = isCenterSeam ? 17 : isWearBand ? 28 + band : 22;
      const v = Math.max(12, Math.min(48, Math.round(base + grain * 0.7)));
      const idx = (y * size + x) * 4;
      d[idx] = v;
      d[idx + 1] = v + 1;
      d[idx + 2] = v + 3;
      d[idx + 3] = 255;

      const bv = Math.max(30, Math.min(220, Math.round((isCenterSeam ? 190 : 115) + grain * 4.5)));
      bd[idx] = bv;
      bd[idx + 1] = bv;
      bd[idx + 2] = bv;
      bd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1);
  map.anisotropy = maxAniso;

  const bump = new THREE.CanvasTexture(bCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(3, 1);
  bump.anisotropy = maxAniso;

  return { map, bump };
}

function createGrassTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  let seed = 9001;
  for (let y = 0; y < size; y++) {
    const stripe = ((y >> 5) & 1) === 0 ? 5 : -4;
    for (let x = 0; x < size; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n = ((seed >>> 24) & 31) - 15;
      const g = Math.max(36, Math.min(120, 74 + stripe + n));
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(g * 0.62);
      data[idx + 1] = g;
      data[idx + 2] = Math.round(g * 0.44);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(60, 60);
  tex.anisotropy = maxAniso;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);
  ctx.clearRect(0, 0, 256, 512);

  ctx.save();
  ctx.translate(128, 256);
  ctx.scale(1.0, 2.0);
  const grad = ctx.createRadialGradient(0, 0, 22, 0, 0, 120);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.58)');
  grad.addColorStop(0.82, 'rgba(0, 0, 0, 0.20)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * High-resolution 512x512 FIA 18-Inch Pirelli P-Zero Sidewall & Sculpted Wheel Cover Dish.
 */
function createTireSidewallTexture(compound: TireCompound, maxAniso: number): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const spec = TIRE_COMPOUNDS[compound];
  const cx = 256;
  const cy = 256;

  // Deep satin rubber sidewall with realistic sidewall bulge shading
  const rubberGrad = ctx.createRadialGradient(cx, cy, 138, cx, cy, 254);
  rubberGrad.addColorStop(0, '#101216');
  rubberGrad.addColorStop(0.52, '#1d2026');
  rubberGrad.addColorStop(0.88, '#14161b');
  rubberGrad.addColorStop(1, '#0b0c0f');
  ctx.fillStyle = rubberGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 254, 0, Math.PI * 2);
  ctx.fill();

  // Outer sidewall tread shoulder & mold ridge ring
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 234, 0, Math.PI * 2);
  ctx.stroke();

  // Iconic FIA 18-inch Pirelli twin color compound arcs + checkered end-brackets
  ctx.strokeStyle = spec.colorHex;
  ctx.lineWidth = 15;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.arc(cx, cy, 206, 0.25, Math.PI - 0.25);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 206, Math.PI + 0.25, Math.PI * 2 - 0.25);
  ctx.stroke();

  // Inner compound pinstripe accent
  ctx.strokeStyle = spec.colorHex;
  ctx.globalAlpha = 0.52;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 187, 0.30, Math.PI - 0.30);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 187, Math.PI + 0.30, Math.PI * 2 - 0.30);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Authentic Pirelli P ZERO stencil typography in top & bottom arc openings
  ctx.save();
  ctx.fillStyle = spec.colorHex;
  ctx.font = '900 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('P ZERO', cx, cy - 205);
  ctx.save();
  ctx.translate(cx, cy + 205);
  ctx.rotate(Math.PI);
  ctx.fillText('PIRELLI', 0, 0);
  ctx.restore();
  ctx.restore();

  // 18-Inch FIA Carbon Aero Wheel Cover Dish (exact 457/720 = 63.5% ratio -> r = 162px)
  const coverGrad = ctx.createRadialGradient(cx - 26, cy - 26, 16, cx, cy, 162);
  coverGrad.addColorStop(0, '#2e3340');
  coverGrad.addColorStop(0.55, '#161a22');
  coverGrad.addColorStop(0.92, '#0c0e13');
  coverGrad.addColorStop(1, '#07080c');
  ctx.fillStyle = coverGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 162, 0, Math.PI * 2);
  ctx.fill();

  // 10 sculpted radial carbon aero wheel-cover flutes + brake heat vents
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 10; i++) {
    ctx.rotate((Math.PI * 2) / 10);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(52, -4, 96, 6);
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.fillRect(52, 2, 96, 5);
    // Subtle titanium fastener rivet near outer cover ring
    ctx.fillStyle = '#9ca3af';
    ctx.beginPath();
    ctx.arc(146, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Machined metallic outer 18-inch rim bead lip
  ctx.strokeStyle = '#525a6b';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 160, 0, Math.PI * 2);
  ctx.stroke();

  // Deep recessed hub well
  ctx.fillStyle = '#08090d';
  ctx.beginPath();
  ctx.arc(cx, cy, 48, 0, Math.PI * 2);
  ctx.fill();

  // Anodized CNC Center-Lock Wheel Nut with hexagonal locking teeth
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(cx, cy, 31, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#fca5a5';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 21, 0, Math.PI * 2);
  ctx.stroke();

  // Hexagonal socket center
  ctx.fillStyle = '#14161c';
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    const px = cx + Math.cos(a) * 13;
    const py = cy + Math.sin(a) * 13;
    if (k === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Procedural 512x256 Multi-Tone F1 Racing Helmet Livery Texture (Bell HP77 / Schuberth SF4 style).
 */
export function createHelmetLiveryTexture(
  baseColor: string,
  accentColor: string,
  driverNumber: number,
  maxAniso: number
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);

  // Base metallic helmet shell fill
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 512, 256);

  // Top autoclave carbon crown panel + twin intake vents
  ctx.fillStyle = '#11141a';
  ctx.fillRect(0, 0, 512, 54);

  // Dynamic diagonal F1 geometric livery chevrons wrapping sides & rear
  ctx.fillStyle = '#0c0f15';
  ctx.beginPath();
  ctx.moveTo(0, 140);
  ctx.lineTo(140, 86);
  ctx.lineTo(256, 118);
  ctx.lineTo(372, 86);
  ctx.lineTo(512, 140);
  ctx.lineTo(512, 188);
  ctx.lineTo(372, 136);
  ctx.lineTo(256, 166);
  ctx.lineTo(140, 136);
  ctx.lineTo(0, 188);
  ctx.closePath();
  ctx.fill();

  // Championship accent metallic pinstripes framing the chevrons
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(0, 136);
  ctx.lineTo(140, 82);
  ctx.lineTo(256, 114);
  ctx.lineTo(372, 82);
  ctx.lineTo(512, 136);
  ctx.stroke();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 194);
  ctx.lineTo(140, 142);
  ctx.lineTo(256, 172);
  ctx.lineTo(372, 142);
  ctx.lineTo(512, 194);
  ctx.stroke();

  // Driver number & subtle crest on left & right cheek flanks
  ctx.fillStyle = '#ffffff';
  ctx.font = 'italic 900 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(driverNumber), 128, 114);
  ctx.fillText(String(driverNumber), 384, 114);

  // Lower chin bar carbon trim & air vent slots
  ctx.fillStyle = '#12151c';
  ctx.fillRect(0, 214, 512, 42);
  ctx.fillStyle = accentColor;
  ctx.fillRect(216, 224, 80, 7);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Procedural 1024x512 Transparent Constructor Livery Decal Atlas (4 UV quadrants):
 *   Q0 (top-left  u:0..0.5, v:0.5..1): Nose Cone Racing Number + Constructor Crest + Carbon Access Seams
 *   Q1 (top-right u:0.5..1, v:0.5..1): Sidepod Constructor Wordmark + Aero Speed Slash
 *   Q2 (bot-left  u:0..0.5, v:0..0.5): Rear Wing Bold Sponsor/Constructor Wordmark
 *   Q3 (bot-right u:0.5..1, v:0..0.5): Dorsal Shark Fin Number + Racing Tricolor Stripe
 */
export function createCarDecalAtlas(
  teamName: string,
  driverNumber: number,
  accentColor: string,
  maxAniso: number
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 512);
  ctx.clearRect(0, 0, 1024, 512);

  const shortBrand = (teamName || 'APEX WORKS').toUpperCase().slice(0, 12);
  const numStr = String(driverNumber);

  // --- Q0 (0..512, 0..256): NOSE CONE NUMBER, CREST & PANEL ACCESS SEAMS ---
  ctx.save();
  // Subtle carbon nose access panel seam border
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.lineWidth = 3;
  ctx.strokeRect(110, 18, 292, 220);

  // Constructor Shield Crest near nose tip
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.moveTo(256, 30);
  ctx.lineTo(286, 42);
  ctx.lineTo(280, 78);
  ctx.lineTo(256, 94);
  ctx.lineTo(232, 78);
  ctx.lineTo(226, 42);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#090b10';
  ctx.font = '900 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('A', 256, 61);

  // Crisp White/Outlined FIA Nose Racing Number (italic racing typography)
  ctx.font = 'italic 900 108px sans-serif';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#0b0d12';
  ctx.strokeText(numStr, 256, 174);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(numStr, 256, 174);

  // Subtle corner titanium Dzus fastener dots
  ctx.fillStyle = '#d4d4d8';
  for (const [fx, fy] of [
    [124, 32],
    [388, 32],
    [124, 224],
    [388, 224],
  ]) {
    ctx.beginPath();
    ctx.arc(fx, fy, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // --- Q1 (512..1024, 0..256): SIDEPOD CONSTRUCTOR WORDMARK & SPEED SLASH ---
  ctx.save();
  ctx.translate(512, 0);
  // Crisp carbon backing chevron & accent speed bar
  ctx.fillStyle = 'rgba(10, 12, 18, 0.86)';
  ctx.beginPath();
  ctx.moveTo(36, 76);
  ctx.lineTo(486, 76);
  ctx.lineTo(462, 162);
  ctx.lineTo(14, 162);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.moveTo(14, 162);
  ctx.lineTo(462, 162);
  ctx.lineTo(454, 176);
  ctx.lineTo(6, 176);
  ctx.closePath();
  ctx.fill();

  // Bold Constructor Wordmark
  ctx.fillStyle = '#ffffff';
  ctx.font = 'italic 900 54px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(shortBrand, 252, 121);

  // Micro technical spec line underneath
  ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
  ctx.font = '700 18px monospace';
  ctx.fillText('V6 HYBRID · CARBON MONOCOQUE', 248, 204);
  ctx.restore();

  // --- Q2 (0..512, 256..512): REAR WING BOLD BRANDING ---
  ctx.save();
  ctx.translate(0, 256);
  ctx.fillStyle = '#090b10';
  ctx.fillRect(18, 52, 476, 152);
  ctx.fillStyle = accentColor;
  ctx.fillRect(18, 52, 476, 14);
  ctx.fillRect(18, 190, 476, 14);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'italic 900 84px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('APEX F1', 256, 131);
  ctx.restore();

  // --- Q3 (512..1024, 256..512): SHARK FIN NUMBER & RACING FLAG STRIPE ---
  ctx.save();
  ctx.translate(512, 256);
  // Dynamic tricolor/accent speed bars
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.moveTo(40, 46);
  ctx.lineTo(474, 46);
  ctx.lineTo(454, 72);
  ctx.lineTo(20, 72);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(28, 78);
  ctx.lineTo(462, 78);
  ctx.lineTo(450, 92);
  ctx.lineTo(16, 92);
  ctx.closePath();
  ctx.fill();

  ctx.font = 'italic 900 112px sans-serif';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#090b10';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeText(numStr, 256, 174);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(numStr, 256, 174);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createSkyDomeTexture(atmo: WeatherAtmosphere): THREE.CanvasTexture {
  const w = 2048;
  const h = 1024;
  const [canvas, ctx] = makeCanvas(w, h);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, atmo.skyTopHex);
  grad.addColorStop(0.55, atmo.skyHorizonHex);
  grad.addColorStop(1.0, atmo.fogHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (atmo.id === 'NIGHT') {
    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 420; i++) {
      const x = rand() * w;
      const y = rand() * (h * 0.44);
      const r = 0.55 + rand() * 0.85;
      const a = 0.22 + rand() * 0.65;
      ctx.fillStyle = `rgba(220,235,255,${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (atmo.id === 'SUNNY' || atmo.id === 'SUNSET') {
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.52, 40, w * 0.5, h * 0.52, 560);
    glow.addColorStop(0, atmo.id === 'SUNSET' ? 'rgba(255,190,115,0.55)' : 'rgba(255,250,230,0.35)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Upgraded 512x256 High-Definition Carbon Cockpit OLED Telemetry Screen.
 */
export class OledSteeringWheelDisplay {
  public readonly canvas: HTMLCanvasElement;
  public readonly ctx: CanvasRenderingContext2D;
  public readonly texture: THREE.CanvasTexture;
  private lastDrawMs = 0;

  constructor() {
    const [canvas, ctx] = makeCanvas(512, 256);
    this.canvas = canvas;
    this.ctx = ctx;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.update(1, 0, 4800, 100, false, 0, 0);
  }

  public update(
    gear: number,
    speedKmh: number,
    rpm: number,
    ersPct: number,
    drsActive: boolean,
    deltaSec: number,
    nowMs: number
  ): void {
    if (nowMs - this.lastDrawMs < 55) return;
    this.lastDrawMs = nowMs;

    const ctx = this.ctx;
    ctx.fillStyle = '#06080c';
    ctx.fillRect(0, 0, 512, 256);

    // Subtle carbon-tech bezel border & grid divider lines
    ctx.strokeStyle = '#1f2633';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 504, 248);
    ctx.beginPath();
    ctx.moveTo(16, 46);
    ctx.lineTo(496, 46);
    ctx.moveTo(170, 54);
    ctx.lineTo(170, 184);
    ctx.moveTo(342, 54);
    ctx.lineTo(342, 184);
    ctx.stroke();

    // 15 Authentic F1 Shift LEDs (5 Green -> 5 Red -> 5 Blue Strobe)
    const rpmNorm = Math.max(0, Math.min(1, (rpm - 7000) / 7600));
    const litCount = Math.round(rpmNorm * 15);
    const flashOn = Math.floor(nowMs / 75) % 2 === 0;
    for (let i = 0; i < 15; i++) {
      const x = 32 + i * 32;
      const isLit = i < litCount;
      let col = '#181c26';
      if (isLit && !(litCount >= 14 && !flashOn)) {
        col = i < 5 ? '#22c55e' : i < 10 ? '#ef4444' : '#38bdf8';
      }
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, 25, 9.5, 0, Math.PI * 2);
      ctx.fill();
      if (isLit && col !== '#181c26') {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.arc(x - 2, 22, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Center Gear Indicator Box
    ctx.fillStyle = '#10141d';
    ctx.fillRect(190, 58, 132, 118);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(190, 58, 132, 118);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 96px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(gear), 256, 120);

    // Left Telemetry: Speed + RPM
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('KM/H', 24, 80);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 52px monospace';
    ctx.fillText(String(Math.round(speedKmh)), 24, 134);
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 18px monospace';
    ctx.fillText(`RPM ${Math.round(rpm)}`, 24, 168);

    // Right Telemetry: DRS Status + Live Sector Delta
    ctx.textAlign = 'right';
    ctx.fillStyle = drsActive ? '#22c55e' : '#64748b';
    ctx.font = 'bold 24px monospace';
    ctx.fillText(drsActive ? 'DRS OPEN' : 'DRS --', 488, 84);

    const deltaSign = deltaSec <= 0 ? '' : '+';
    ctx.fillStyle = deltaSec <= 0 ? '#22c55e' : '#ef4444';
    ctx.font = 'bold 34px monospace';
    ctx.fillText(`${deltaSign}${deltaSec.toFixed(2)}`, 488, 132);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('BBAL 56%', 488, 168);

    // Bottom ERS Hybrid Deployment Gauge
    ctx.fillStyle = '#181e29';
    ctx.fillRect(24, 198, 464, 36);
    ctx.fillStyle = ersPct > 20 ? '#eab308' : '#ef4444';
    ctx.fillRect(24, 198, Math.round((464 * ersPct) / 100), 36);

    ctx.fillStyle = '#090b10';
    ctx.font = 'bold 22px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`ERS DEPLOY · ${Math.round(ersPct)}%`, 256, 217);

    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}

export function createProceduralTexturePack(maxAniso: number): ProceduralTexturePack {
  const asphalt = createAsphaltTextures(maxAniso);
  const curbMap = createCurbTexture(maxAniso);
  const carbon = createCarbonTextures(maxAniso);
  const tireTread = createTireTreadTextures(maxAniso);
  const grassMap = createGrassTexture(maxAniso);
  const contactShadowMap = createContactShadowTexture();

  const tireSidewallMaps: Record<TireCompound, THREE.CanvasTexture> = {
    SOFT: createTireSidewallTexture('SOFT', maxAniso),
    MEDIUM: createTireSidewallTexture('MEDIUM', maxAniso),
    HARD: createTireSidewallTexture('HARD', maxAniso),
    INTER: createTireSidewallTexture('INTER', maxAniso),
    WET: createTireSidewallTexture('WET', maxAniso),
  };

  return {
    asphaltMap: asphalt.map,
    asphaltBump: asphalt.bump,
    curbMap,
    carbonMap: carbon.map,
    carbonBump: carbon.bump,
    tireTreadMap: tireTread.map,
    tireTreadBump: tireTread.bump,
    grassMap,
    contactShadowMap,
    tireSidewallMaps,
    maxAniso,
    dispose: () => {
      asphalt.map.dispose();
      asphalt.bump.dispose();
      curbMap.dispose();
      carbon.map.dispose();
      carbon.bump.dispose();
      tireTread.map.dispose();
      tireTread.bump.dispose();
      grassMap.dispose();
      contactShadowMap.dispose();
      Object.values(tireSidewallMaps).forEach((t) => t.dispose());
    },
  };
}
