import * as THREE from 'three';

export interface CircuitTexturePack {
  barrierSponsorMap: THREE.CanvasTexture;
  catchFenceMap: THREE.CanvasTexture;
  startFinishMap: THREE.CanvasTexture;
  crowdMap: THREE.CanvasTexture;
  monacoFacadeMap: THREE.CanvasTexture;
  singaporeTowerMap: THREE.CanvasTexture;
  singaporeTowerEmissive: THREE.CanvasTexture;
  pitGarageMap: THREE.CanvasTexture;
  gantryBannerMap: THREE.CanvasTexture;
  spaCurbMap: THREE.CanvasTexture;
  gravelMap: THREE.CanvasTexture;
  brakeBoardMaps: Record<150 | 100 | 50, THREE.CanvasTexture>;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function createBarrierSponsorTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 128);
  // Base steel Armco / Tecpro dark frame
  ctx.fillStyle = '#181c24';
  ctx.fillRect(0, 0, 1024, 128);

  // Subtle horizontal corrugated rail shading
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(0, 10, 1024, 6);
  ctx.fillRect(0, 112, 1024, 6);

  const panels = [
    { bg: '#e10600', fg: '#ffffff', text: 'APEX F1', sub: 'GRAND PRIX' },
    { bg: '#facc15', fg: '#111827', text: 'PIRELLI', sub: 'P ZERO' },
    { bg: '#0f172a', fg: '#38bdf8', text: 'AERO TECH', sub: 'HYBRID V6' },
    { bg: '#047857', fg: '#f8fafc', text: 'ARAMCO', sub: 'ENERGY' },
    { bg: '#ffffff', fg: '#dc2626', text: 'ROLEX', sub: 'OFFICIAL TIME' },
    { bg: '#1e1b4b', fg: '#fbbf24', text: 'DHL', sub: 'FASTEST LAP' },
  ];

  const pw = 1024 / panels.length;
  panels.forEach((p, idx) => {
    const x = idx * pw;
    ctx.fillStyle = p.bg;
    ctx.fillRect(x + 3, 18, pw - 6, 92);

    // Top/bottom metallic trim bars
    ctx.fillStyle = '#090b10';
    ctx.fillRect(x + 3, 18, pw - 6, 6);
    ctx.fillRect(x + 3, 104, pw - 6, 6);

    ctx.fillStyle = p.fg;
    ctx.font = 'italic 900 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.text, x + pw * 0.5, 58);

    ctx.font = '700 12px monospace';
    ctx.globalAlpha = 0.85;
    ctx.fillText(p.sub, x + pw * 0.5, 86);
    ctx.globalAlpha = 1;
  });

  // Lower tire scuff grime along trackside base
  const grime = ctx.createLinearGradient(0, 88, 0, 128);
  grime.addColorStop(0, 'rgba(0,0,0,0)');
  grime.addColorStop(1, 'rgba(0,0,0,0.52)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 88, 1024, 40);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createCatchFenceTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  // Fine steel diamond chain-link wire mesh
  ctx.strokeStyle = 'rgba(210, 220, 232, 0.72)';
  ctx.lineWidth = 2;
  const step = 16;
  for (let i = -256; i < 512; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, 256);
    ctx.lineTo(i + 256, 0);
    ctx.stroke();
  }

  // Heavy FIA horizontal steel arrestor cables
  ctx.fillStyle = 'rgba(235, 240, 248, 0.92)';
  for (const y of [24, 88, 152, 216]) {
    ctx.fillRect(0, y, 256, 5);
  }
  // Top structural rail
  ctx.fillStyle = 'rgba(180, 192, 206, 0.95)';
  ctx.fillRect(0, 0, 256, 9);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createStartFinishTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = '#1a1d22';
  ctx.fillRect(0, 0, 512, 128);

  const cols = 16;
  const rows = 4;
  const cw = 512 / cols;
  const ch = 128 / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = (r + col) % 2 === 0 ? '#f4f6f9' : '#15181e';
      ctx.fillRect(col * cw, r * ch, cw, ch);
    }
  }

  // Subtle rubber wear across racing grooves
  ctx.fillStyle = 'rgba(18,20,24,0.22)';
  ctx.fillRect(110, 0, 75, 128);
  ctx.fillRect(320, 0, 75, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createCrowdTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#232833';
  ctx.fillRect(0, 0, 512, 256);

  const colors = [
    '#dc2626', '#ef4444', '#f97316', '#facc15', '#38bdf8',
    '#1d4ed8', '#10b981', '#f8fafc', '#cbd5e1', '#18181b', '#e11d48',
  ];

  let seed = 7713;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 16 stepped stadium seating tiers
  const rows = 16;
  const rowH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    // Concrete step shadow
    ctx.fillStyle = r % 2 === 0 ? '#2b313e' : '#212631';
    ctx.fillRect(0, y, 512, rowH);
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(0, y, 512, 3);

    // Spectators along tier
    for (let x = 4; x < 508; x += 9) {
      // Staircase aisle gaps
      if ((x > 116 && x < 134) || (x > 374 && x < 392)) continue;
      if (rand() < 0.14) continue; // Occasional empty seat
      const shirt = colors[Math.floor(rand() * colors.length)];
      ctx.fillStyle = shirt;
      ctx.fillRect(x, y + 6, 7, rowH - 7);
      // Head / cap dot
      ctx.fillStyle = rand() < 0.35 ? shirt : '#d6b49c';
      ctx.beginPath();
      ctx.arc(x + 3.5, y + 4.5, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Painted yellow concrete stair walkways
  ctx.fillStyle = '#475569';
  ctx.fillRect(118, 0, 14, 256);
  ctx.fillRect(376, 0, 14, 256);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(118, 0, 2, 256);
  ctx.fillRect(130, 0, 2, 256);
  ctx.fillRect(376, 0, 2, 256);
  ctx.fillRect(388, 0, 2, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createMonacoFacadeTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  // Warm Mediterranean Riviera limestone/cream stucco
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#efe6d5');
  grad.addColorStop(0.65, '#e5d6bd');
  grad.addColorStop(1, '#d3c1a5');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle cornice ledges per floor
  const floors = 8;
  const fh = 512 / floors;
  const cols = 6;
  const cw = 512 / cols;

  let seed = 1929;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let f = 0; f < floors; f++) {
    const y = f * fh;
    // Floor cornice molding
    ctx.fillStyle = '#c8b496';
    ctx.fillRect(0, y, 512, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(0, y + 5, 512, 2);

    for (let col = 0; col < cols; col++) {
      const x = col * cw + 14;
      const w = cw - 28;
      const h = fh - 22;
      const wy = y + 12;

      // Window shutters (Riviera sage / dusty blue / terracotta)
      ctx.fillStyle = f % 2 === 0 ? '#5c7c89' : '#6c8070';
      ctx.fillRect(x - 6, wy, 6, h);
      ctx.fillRect(x + w, wy, 6, h);

      // Recessed glass window (warm interior glow on some)
      const lit = rand() < 0.28;
      ctx.fillStyle = lit ? '#fde68a' : '#243447';
      ctx.fillRect(x, wy, w, h);

      // Mullion frame
      ctx.strokeStyle = '#f8f5ef';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, wy, w, h);
      ctx.beginPath();
      ctx.moveTo(x + w * 0.5, wy);
      ctx.lineTo(x + w * 0.5, wy + h);
      ctx.stroke();

      // Wrought-iron balcony railing
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(x - 5, wy + h - 10, w + 10, 3);
      for (let rx = x - 4; rx <= x + w + 4; rx += 6) {
        ctx.fillRect(rx, wy + h - 10, 1.5, 11);
      }
    }
  }

  // Ground-floor luxury boutique arches
  ctx.fillStyle = '#8b7355';
  ctx.fillRect(0, 448, 512, 64);
  for (let col = 0; col < 4; col++) {
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(col * 128 + 18, 460, 92, 46);
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(col * 128 + 14, 456, 100, 10);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createSingaporeTowerTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
} {
  const [c, ctx] = makeCanvas(512, 512);
  const [ec, ectx] = makeCanvas(512, 512);

  // Dark sleek steel & curtain-wall glass base
  ctx.fillStyle = '#0e1726';
  ctx.fillRect(0, 0, 512, 512);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 512, 512);

  const floors = 20;
  const cols = 12;
  const fh = 512 / floors;
  const cw = 512 / cols;

  let seed = 2008;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let f = 0; f < floors; f++) {
    const floorBandLit = rand() < 0.55;
    for (let col = 0; col < cols; col++) {
      const x = col * cw + 3;
      const y = f * fh + 4;
      const w = cw - 6;
      const h = fh - 8;

      ctx.fillStyle = '#182840';
      ctx.fillRect(x, y, w, h);

      const isLit = floorBandLit ? rand() < 0.72 : rand() < 0.22;
      if (isLit) {
        const tone = rand();
        const colHex =
          tone < 0.52 ? '#fef08a' : tone < 0.82 ? '#bae6fd' : '#fed7aa';
        ctx.fillStyle = colHex;
        ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
        ectx.fillStyle = colHex;
        ectx.fillRect(x + 1, y + 1, w - 2, h - 2);
      }
    }
    // Architectural LED sky-floor accent every 6 floors
    if (f % 6 === 0) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, f * fh, 512, 3);
      ectx.fillStyle = '#38bdf8';
      ectx.fillRect(0, f * fh, 512, 3);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const emissive = new THREE.CanvasTexture(ec);
  emissive.colorSpace = THREE.SRGBColorSpace;
  emissive.wrapS = THREE.RepeatWrapping;
  emissive.wrapT = THREE.RepeatWrapping;
  emissive.anisotropy = maxAniso;

  return { map, emissive };
}

function createPitGarageTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 256);
  // Modern carbon-grey architectural facade
  ctx.fillStyle = '#1b202b';
  ctx.fillRect(0, 0, 1024, 256);

  // Upper Floor: Tinted Paddock Club VIP Glass Suites
  ctx.fillStyle = '#101b2d';
  ctx.fillRect(0, 22, 1024, 88);
  for (let x = 0; x < 1024; x += 32) {
    ctx.fillStyle = 'rgba(148, 197, 255, 0.14)';
    ctx.fillRect(x + 2, 26, 26, 80);
    ctx.fillStyle = '#090d14';
    ctx.fillRect(x, 22, 3, 88);
  }
  // Glowing interior suite lights
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = 'rgba(254, 243, 199, 0.25)';
    ctx.fillRect(i * 128 + 14, 34, 96, 62);
  }

  // Red F1 structural fascia beam separating floors (4 crisp non-overlapping bay headers)
  ctx.fillStyle = '#e10600';
  ctx.fillRect(0, 114, 1024, 15);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'italic 800 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 4; i++) {
    ctx.fillText('F1 PADDOCK CLUB  ·  FIA GARAGES', i * 256 + 128, 121.5);
  }

  // Ground Floor: 8 Illuminated Team Garage Bays
  const teamAccents = ['#dc2626', '#1d4ed8', '#f97316', '#06b6d4', '#10b981', '#e11d48', '#2563eb', '#eab308'];
  for (let i = 0; i < 8; i++) {
    const gx = i * 128 + 10;
    // Bright lit garage interior
    const gGrad = ctx.createLinearGradient(0, 142, 0, 256);
    gGrad.addColorStop(0, '#f1f5f9');
    gGrad.addColorStop(0.35, '#94a3b8');
    gGrad.addColorStop(1, '#334155');
    ctx.fillStyle = gGrad;
    ctx.fillRect(gx, 142, 108, 114);

    // Team header stripe above bay
    ctx.fillStyle = teamAccents[i];
    ctx.fillRect(gx, 134, 108, 10);

    // Garage overhead LED bar
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(gx + 10, 148, 88, 6);

    // Bay number
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(`0${i + 1}`, gx + 54, 184);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createGantryBannerTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 128);
  ctx.fillStyle = '#0c0f16';
  ctx.fillRect(0, 0, 1024, 128);

  // Red FIA racing speed bars
  ctx.fillStyle = '#e10600';
  ctx.fillRect(0, 0, 1024, 14);
  ctx.fillRect(0, 114, 1024, 14);

  // Diagonal dynamic chevrons on sides
  ctx.fillStyle = '#facc15';
  for (const sx of [38, 72, 916, 950]) {
    ctx.beginPath();
    ctx.moveTo(sx, 24);
    ctx.lineTo(sx + 20, 24);
    ctx.lineTo(sx + 6, 104);
    ctx.lineTo(sx - 14, 104);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = 'italic 900 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('APEX GRAND PRIX · FORMULA 1', 512, 66);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createSpaCurbTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  // Iconic Spa-Francorchamps Red & Yellow Belgian curbs
  for (let y = 0; y < 256; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? '#dc2626' : '#facc15';
    ctx.fillRect(0, y, 256, 64);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, y + 58, 256, 6);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createGravelTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 5531;
  for (let y = 0; y < size; y++) {
    // Raked gravel grooves parallel to corner exit
    const groove = Math.sin(y * 0.45) * 10;
    for (let x = 0; x < size; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const grain = ((seed >>> 24) & 31) - 15;
      const base = Math.max(90, Math.min(200, 152 + groove + grain));
      const i = (y * size + x) * 4;
      data[i] = Math.round(base * 1.03);
      data[i + 1] = Math.round(base * 0.96);
      data[i + 2] = Math.round(base * 0.84);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 26);
  tex.anisotropy = maxAniso;
  return tex;
}

function createBrakeBoardTexture(meters: 150 | 100 | 50, maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#090b10';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 118);

  // Red FIA accent bar
  ctx.fillStyle = '#e10600';
  ctx.fillRect(10, 10, 236, 18);

  ctx.fillStyle = '#090b10';
  ctx.font = '900 72px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(meters), 128, 76);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createCircuitTexturePack(maxAniso: number): CircuitTexturePack {
  const barrierSponsorMap = createBarrierSponsorTexture(maxAniso);
  const catchFenceMap = createCatchFenceTexture(maxAniso);
  const startFinishMap = createStartFinishTexture(maxAniso);
  const crowdMap = createCrowdTexture(maxAniso);
  const monacoFacadeMap = createMonacoFacadeTexture(maxAniso);
  const singapore = createSingaporeTowerTextures(maxAniso);
  const pitGarageMap = createPitGarageTexture(maxAniso);
  const gantryBannerMap = createGantryBannerTexture(maxAniso);
  const spaCurbMap = createSpaCurbTexture(maxAniso);
  const gravelMap = createGravelTexture(maxAniso);
  const brakeBoardMaps: Record<150 | 100 | 50, THREE.CanvasTexture> = {
    150: createBrakeBoardTexture(150, maxAniso),
    100: createBrakeBoardTexture(100, maxAniso),
    50: createBrakeBoardTexture(50, maxAniso),
  };

  return {
    barrierSponsorMap,
    catchFenceMap,
    startFinishMap,
    crowdMap,
    monacoFacadeMap,
    singaporeTowerMap: singapore.map,
    singaporeTowerEmissive: singapore.emissive,
    pitGarageMap,
    gantryBannerMap,
    spaCurbMap,
    gravelMap,
    brakeBoardMaps,
    dispose: () => {
      barrierSponsorMap.dispose();
      catchFenceMap.dispose();
      startFinishMap.dispose();
      crowdMap.dispose();
      monacoFacadeMap.dispose();
      singapore.map.dispose();
      singapore.emissive.dispose();
      pitGarageMap.dispose();
      gantryBannerMap.dispose();
      spaCurbMap.dispose();
      gravelMap.dispose();
      brakeBoardMaps[150].dispose();
      brakeBoardMaps[100].dispose();
      brakeBoardMaps[50].dispose();
    },
  };
}
