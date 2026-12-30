import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function configureTex(tex, repeatX = 1, repeatY = 1, isColor = true, aniso = 8, markUpdate = true) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = aniso;
  if (markUpdate) tex.needsUpdate = true;
  return tex;
}

function createFlatHeightTex() {
  const data = new Uint8Array([128, 128, 128, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function loadTex(loader, url, repeatX = 1, repeatY = 1, isColor = true, aniso = 8, maxDim = 0) {
  const tex = loader.load(url, (loadedTex) => {
    if (!maxDim || !loadedTex || !loadedTex.image) return;
    const img = loadedTex.image;
    const w = img.width || 0;
    const h = img.height || 0;
    if (w > maxDim || h > maxDim) {
      const scale = maxDim / Math.max(w, h);
      const nw = Math.max(64, Math.round(w * scale));
      const nh = Math.max(64, Math.round(h * scale));
      const c = makeCanvas(nw, nh);
      c.getContext('2d').drawImage(img, 0, 0, nw, nh);
      loadedTex.image = c;
      loadedTex.needsUpdate = true;
    }
  });
  return configureTex(tex, repeatX, repeatY, isColor, aniso, false);
}

// Procedural Metallic Flake Normal Map for clearcoat car paint shader
export function createFlakeNormalTexture(size = 256) {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const rand = mulberry32(4242);

  for (let i = 0; i < size * size; i++) {
    // Random micro-flake normal tilts
    const theta = rand() * Math.PI * 2;
    const tilt = Math.pow(rand(), 1.5) * 0.62;
    const nx = Math.cos(theta) * tilt;
    const ny = Math.sin(theta) * tilt;
    const nz = Math.sqrt(Math.max(0.05, 1.0 - nx * nx - ny * ny));
    const idx = i * 4;
    img.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
    img.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
    img.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    img.data[idx + 3] = Math.round(rand() * 255); // Sparkle phase in alpha
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  return configureTex(tex, 1, 1, false, 4);
}

// Procedural Racing Kerb Albedo + Height maps (transverse alternating motorsport rumble strips along track length V)
export function createKerbTextures() {
  const w = 256, h = 512;
  const colCanvas = makeCanvas(w, h);
  const cCtx = colCanvas.getContext('2d');
  const hCanvas = makeCanvas(w, h);
  const hCtx = hCanvas.getContext('2d');

  const stripes = 4;
  const sh = h / stripes;
  for (let i = 0; i < stripes; i++) {
    const isRed = i % 2 === 0;
    cCtx.fillStyle = isRed ? '#d12c24' : '#f0e9db';
    cCtx.fillRect(0, i * sh, w, sh);

    // Subtle rubber scuff wear along the racing edge across width U
    const grad = cCtx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(18,18,22,0.38)');
    grad.addColorStop(0.28, 'rgba(18,18,22,0.06)');
    grad.addColorStop(0.85, 'rgba(18,18,22,0.08)');
    grad.addColorStop(1, 'rgba(18,18,22,0.28)');
    cCtx.fillStyle = grad;
    cCtx.fillRect(0, i * sh, w, sh);

    // Clean seam groove between rumble slabs
    cCtx.fillStyle = 'rgba(15,15,18,0.48)';
    cCtx.fillRect(0, i * sh, w, 4);

    // Rumble strip sawtooth height ridges running along track length V
    const hg = hCtx.createLinearGradient(0, i * sh, 0, (i + 1) * sh);
    hg.addColorStop(0.0, '#141414');
    hg.addColorStop(0.16, '#ebebeb');
    hg.addColorStop(0.55, '#ffffff');
    hg.addColorStop(0.86, '#929292');
    hg.addColorStop(1.0, '#101010');
    hCtx.fillStyle = hg;
    hCtx.fillRect(0, i * sh, w, sh);
  }

  // Painted grit noise
  const rand = mulberry32(1337);
  cCtx.globalAlpha = 0.08;
  for (let i = 0; i < 6500; i++) {
    const x = rand() * w;
    const y = rand() * h;
    cCtx.fillStyle = rand() > 0.5 ? '#ffffff' : '#111111';
    cCtx.fillRect(x, y, 2, 2);
  }
  cCtx.globalAlpha = 1.0;

  return {
    map: configureTex(new THREE.CanvasTexture(colCanvas), 1, 1, true, 8),
    heightMap: configureTex(new THREE.CanvasTexture(hCanvas), 1, 1, false, 4),
  };
}

// Soft layered volumetric puff texture for tire smoke
export function createSmokeTexture(size = 256) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const rand = mulberry32(9901);

  ctx.clearRect(0, 0, size, size);
  // Layered soft blobs for organic billow silhouette
  for (let i = 0; i < 24; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = Math.pow(rand(), 0.7) * size * 0.22;
    const bx = cx + Math.cos(ang) * dist;
    const by = cy + Math.sin(ang) * dist;
    const r = size * (0.16 + rand() * 0.16);
    const grad = ctx.createRadialGradient(bx, by, 0, bx, by, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.28)');
    grad.addColorStop(0.55, 'rgba(245,245,248,0.12)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Rich multi-toned botanical leaf cluster alpha+albedo texture for realistic Mediterranean trees
export function createLeafClusterTexture(size = 256) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rand = mulberry32(7712);
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  // Fine dark inner twigs anchoring the foliage spray
  ctx.strokeStyle = 'rgba(42, 34, 24, 0.90)';
  ctx.lineWidth = 3.0;
  for (let b = 0; b < 9; b++) {
    const ba = (b / 9) * Math.PI * 2 + (rand() - 0.5) * 0.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ba) * size * 0.36, cy + Math.sin(ba) * size * 0.36);
    ctx.stroke();
  }

  // Dense layered deep-shadow -> sunlit-tip organic leaves (authentic olive/pine tones)
  for (let layer = 0; layer < 3; layer++) {
    const count = layer === 0 ? 110 : (layer === 1 ? 95 : 65);
    for (let i = 0; i < count; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.pow(rand(), 0.62) * size * (layer === 0 ? 0.40 : (layer === 1 ? 0.34 : 0.27));
      const lx = cx + Math.cos(ang) * dist;
      const ly = cy + Math.sin(ang) * dist;
      const rw = size * (0.026 + rand() * 0.026);
      const rh = size * (0.068 + rand() * 0.050);

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(ang + (rand() - 0.5) * 1.25);

      const baseBoost = layer === 0 ? -12 : (layer === 1 ? 14 : 38);
      const r = Math.max(38, Math.min(185, 86 + baseBoost + Math.floor(rand() * 34)));
      const g = Math.max(54, Math.min(205, 114 + baseBoost + Math.floor(rand() * 38)));
      const b = Math.max(34, Math.min(130, 66 + Math.floor(baseBoost * 0.45) + Math.floor(rand() * 22)));
      ctx.fillStyle = `rgba(${r},${g},${b},1.0)`;
      ctx.beginPath();
      ctx.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle leaf midrib sheen
      ctx.strokeStyle = `rgba(${Math.min(255, r + 22)},${Math.min(255, g + 26)},${Math.min(255, b + 14)},0.40)`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(0, -rh * 0.7);
      ctx.lineTo(0, rh * 0.7);
      ctx.stroke();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Start/Finish checkered line texture + subtle motorsport gantry banners
export function createBannerTexture(text, bg, fg, accent) {
  const c = makeCanvas(1024, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 256);

  // Diagonal motorsport slashes
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(130, 0);
  ctx.lineTo(60, 256);
  ctx.lineTo(0, 256);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(964, 0);
  ctx.lineTo(1024, 0);
  ctx.lineTo(1024, 256);
  ctx.lineTo(894, 256);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = fg;
  ctx.font = '900 104px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 512, 134);

  return configureTex(new THREE.CanvasTexture(c), 1, 1, true, 8);
}

// Woven twill carbon-fiber albedo/roughness texture for wings, splitters, diffusers
export function createCarbonFiberTexture(size = 128) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const phase = ((x / cell) + (y / cell)) % 2;
      const g = ctx.createLinearGradient(x, y, x + cell, y + cell);
      if (phase === 0) {
        g.addColorStop(0, '#14171c');
        g.addColorStop(0.5, '#2b313c');
        g.addColorStop(1, '#12151a');
      } else {
        g.addColorStop(0, '#222730');
        g.addColorStop(0.5, '#111419');
        g.addColorStop(1, '#2d3340');
      }
      ctx.fillStyle = g;
      ctx.fillRect(x, y, cell, cell);
    }
  }
  return configureTex(new THREE.CanvasTexture(c), 8, 8, true, 4);
}

// Stylized grandstand crowd texture for lively race-day atmosphere
export function createCrowdTexture(w = 512, h = 64) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const rand = mulberry32(5521);
  ctx.fillStyle = '#202633';
  ctx.fillRect(0, 0, w, h);
  const shirts = ['#d63a2f', '#e8e4da', '#1f6ec2', '#f2b705', '#2a9d8f', '#262b36', '#d97236', '#7b8aa1'];
  for (let i = 0; i < 420; i++) {
    const x = rand() * w;
    const y = 8 + rand() * (h - 14);
    ctx.fillStyle = shirts[Math.floor(rand() * shirts.length)];
    ctx.beginPath();
    ctx.roundRect(x - 4, y + 4, 8, 12, 2);
    ctx.fill();
    ctx.fillStyle = rand() > 0.35 ? '#e0b898' : '#8d5b3e';
    ctx.beginPath();
    ctx.arc(x, y, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  return configureTex(new THREE.CanvasTexture(c), 2, 1, true, 4);
}

// Crisp motorsport braking distance marker board (150, 100, 50)
export function createBrakeBoardTexture(label) {
  const c = makeCanvas(256, 160);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f5f2ea';
  ctx.fillRect(0, 0, 256, 160);
  ctx.strokeStyle = '#c8261e';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 242, 146);
  ctx.fillStyle = '#14171d';
  ctx.font = '900 96px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 86);
  return configureTex(new THREE.CanvasTexture(c), 1, 1, true, 4);
}

// Race car door/hood number roundel decal
export function createNumberPlateTexture(num, accent) {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = '#f6f3ec';
  ctx.beginPath();
  ctx.roundRect(14, 34, 228, 188, 28);
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = accent;
  ctx.stroke();
  ctx.fillStyle = '#12161d';
  ctx.font = '900 132px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(num, 128, 134);
  return configureTex(new THREE.CanvasTexture(c), 1, 1, true, 4);
}

// Subtle darkened rubber racing groove texture
export function createRubberGrooveTexture() {
  const c = makeCanvas(256, 64);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 64);
  for (const cx of [78, 178]) {
    const g = ctx.createLinearGradient(cx - 32, 0, cx + 32, 0);
    g.addColorStop(0, 'rgba(10,11,14,0)');
    g.addColorStop(0.5, 'rgba(10,11,14,0.34)');
    g.addColorStop(1, 'rgba(10,11,14,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 32, 0, 64, 64);
  }
  return configureTex(new THREE.CanvasTexture(c), 1, 1, true, 4);
}

// Painted starting grid U-box texture
export function createGridBoxTexture() {
  const c = makeCanvas(256, 512);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 512);
  ctx.strokeStyle = 'rgba(244, 240, 230, 0.88)';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(22, 165);
  ctx.lineTo(22, 22);
  ctx.lineTo(234, 22);
  ctx.lineTo(234, 165);
  ctx.stroke();
  return configureTex(new THREE.CanvasTexture(c), 1, 1, true, 4);
}

// Photorealistic modern architectural glass curtain-wall façade (fine mullions, sky-gradient reflections, restrained office lighting)
export function createGlassTowerTexture(variant = 0) {
  const w = 512, h = 512;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const rand = mulberry32(variant === 0 ? 9012 : 4418);

  // Base vertical atmospheric sky-to-horizon reflection wash across the whole glass facade
  const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
  if (variant === 0) {
    baseGrad.addColorStop(0.0, '#6a8fb3');
    baseGrad.addColorStop(0.32, '#446582');
    baseGrad.addColorStop(0.62, '#283d50');
    baseGrad.addColorStop(1.0, '#182430');
  } else {
    baseGrad.addColorStop(0.0, '#5a6b7d');
    baseGrad.addColorStop(0.34, '#3d4a57');
    baseGrad.addColorStop(0.68, '#262e36');
    baseGrad.addColorStop(1.0, '#171c22');
  }
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle soft diagonal cloud reflection streak across curtain glass
  ctx.save();
  const sheen = ctx.createLinearGradient(0, 0, w, h * 0.85);
  sheen.addColorStop(0.0, 'rgba(210,232,250,0.0)');
  sheen.addColorStop(0.28, 'rgba(210,232,250,0.16)');
  sheen.addColorStop(0.46, 'rgba(255,245,230,0.05)');
  sheen.addColorStop(0.70, 'rgba(180,210,238,0.12)');
  sheen.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  const cols = variant === 0 ? 16 : 12;
  const rows = 30;
  const cw = w / cols;
  const rh = h / rows;

  // Prepare an emissive-only canvas mask? Keep main diffuse clean, crisp & photo-realistic!
  for (let r = 0; r < rows; r++) {
    const isMechBand = r === 9 || r === 20;
    const fy = r * rh;

    if (isMechBand) {
      // Dark architectural mechanical louver floor band
      ctx.fillStyle = variant === 0 ? '#1b2633' : '#1f2329';
      ctx.fillRect(0, fy, w, rh);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      for (let ly = fy + 2; ly < fy + rh; ly += 3) {
        ctx.fillRect(0, ly, w, 1);
      }
      continue;
    }

    // Subtle per-floor glass reflection shift
    const floorShift = (rand() - 0.5) * 14;
    const floorOfficeLit = rand() > 0.72;
    for (let col = 0; col < cols; col++) {
      const fx = col * cw;
      const paneRand = rand();
      const tint = (paneRand - 0.5) * 18 + floorShift;
      const alpha = Math.abs(tint) / 255;
      ctx.fillStyle = tint >= 0 ? `rgba(215,235,255,${alpha.toFixed(3)})` : `rgba(12,20,30,${alpha.toFixed(3)})`;
      ctx.fillRect(fx + 1, fy + 1, cw - 2, rh - 3);

      // Realistic partial venetian blinds pulled down in scattered offices
      if (paneRand > 0.62 && paneRand < 0.85) {
        const blindH = (rh - 4) * (0.28 + rand() * 0.44);
        ctx.fillStyle = 'rgba(185,195,205,0.16)';
        ctx.fillRect(fx + 1.5, fy + 1.5, cw - 3, blindH);
      }

      // Very subtle restrained office interior light (never harsh yellow squares!)
      if (floorOfficeLit && paneRand > 0.52) {
        ctx.fillStyle = variant === 0 ? 'rgba(248,236,214,0.28)' : 'rgba(230,240,252,0.24)';
        ctx.fillRect(fx + 2, fy + rh * 0.45, cw - 4, rh * 0.42);
      }
    }

    // Thin dark structural spandrel band + crisp hairline metallic mullion cap
    ctx.fillStyle = variant === 0 ? 'rgba(18,28,39,0.78)' : 'rgba(20,23,28,0.82)';
    ctx.fillRect(0, fy, w, 3.2);
    ctx.fillStyle = variant === 0 ? 'rgba(185,205,224,0.24)' : 'rgba(190,185,175,0.20)';
    ctx.fillRect(0, fy + 3.0, w, 1.0);
  }

  // Fine vertical anodized aluminum curtain-wall mullions
  for (let col = 0; col <= cols; col++) {
    const mx = Math.round(col * cw);
    ctx.fillStyle = variant === 0 ? 'rgba(20,30,42,0.68)' : 'rgba(22,25,30,0.72)';
    ctx.fillRect(mx - 1, 0, 2, h);
    ctx.fillStyle = 'rgba(220,232,245,0.14)';
    ctx.fillRect(mx + 1, 0, 0.8, h);
  }

  // Darker grounded lobby glazing at bottom 2 floors
  const lobbyY = h - rh * 2.2;
  ctx.fillStyle = 'rgba(12,18,24,0.58)';
  ctx.fillRect(0, lobbyY, w, h - lobbyY);
  ctx.fillStyle = 'rgba(255,228,184,0.18)';
  for (let col = 0; col < cols; col += 2) {
    ctx.fillRect(col * cw + 3, lobbyY + 4, cw * 1.4, h - lobbyY - 6);
  }

  return configureTex(new THREE.CanvasTexture(c), 1, 1, true, 8);
}

// Separate emissive night window map (so daytime towers stay crisp reflective glass & night glows warmly!)
export function createGlassTowerEmissiveTexture(variant = 0) {
  const w = 512, h = 512;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const rand = mulberry32(variant === 0 ? 9012 : 4418);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);

  const cols = variant === 0 ? 16 : 12;
  const rows = 30;
  const cw = w / cols;
  const rh = h / rows;

  for (let r = 0; r < rows; r++) {
    if (r === 9 || r === 20) continue;
    const fy = r * rh;
    const floorLit = rand() > 0.62;
    for (let col = 0; col < cols; col++) {
      const fx = col * cw;
      const p = rand();
      if ((floorLit && p > 0.36) || p > 0.86) {
        const warm = rand() > 0.32;
        const bright = 0.45 + rand() * 0.55;
        const cr = Math.round((warm ? 255 : 196) * bright);
        const cg = Math.round((warm ? 214 : 226) * bright);
        const cb = Math.round((warm ? 148 : 255) * bright);
        ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
        ctx.fillRect(fx + 3, fy + 5, cw - 6, rh - 9);
      }
    }
  }
  return configureTex(new THREE.CanvasTexture(c), 1, 1, true, 4);
}

// Photorealistic European/modern stone & precast concrete mid-rise façade with subtle weathering & recessed glazing
export function createCityFacadeTexture(baseHex = '#dfd3bf', trimHex = '#b8a58c') {
  const w = 512, h = 512;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const rand = mulberry32(baseHex.charCodeAt(1) * 97 + baseHex.charCodeAt(2) * 13);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle architectural stone / plaster micro-weathering grain
  for (let i = 0; i < 6500; i++) {
    const gx = rand() * w;
    const gy = rand() * h;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(25,22,18,0.045)';
    ctx.fillRect(gx, gy, 2 + rand() * 3, 2);
  }
  // Subtle lower street-level grime gradient
  const grime = ctx.createLinearGradient(0, h * 0.72, 0, h);
  grime.addColorStop(0, 'rgba(30,26,20,0.0)');
  grime.addColorStop(1, 'rgba(30,26,20,0.16)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, h * 0.72, w, h * 0.28);

  const cols = 6;
  const rows = 6;
  const cw = w / cols;
  const rh = (h - 76) / rows;

  for (let r = 0; r < rows; r++) {
    const fy = r * rh;
    // Cornice ledge + crisp contact AO shadow underneath
    ctx.fillStyle = trimHex;
    ctx.fillRect(0, fy, w, 6);
    const ao = ctx.createLinearGradient(0, fy + 6, 0, fy + 16);
    ao.addColorStop(0, 'rgba(0,0,0,0.18)');
    ao.addColorStop(1, 'rgba(0,0,0,0.0)');
    ctx.fillStyle = ao;
    ctx.fillRect(0, fy + 6, w, 10);

    for (let col = 0; col < cols; col++) {
      const wx = col * cw + 16;
      const wy = fy + 16;
      const ww = cw - 32;
      const wh = rh - 24;

      // Recessed window reveal shadow
      ctx.fillStyle = 'rgba(20,18,16,0.34)';
      ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

      // Realistic sky-reflecting dark glazing (no flat bright yellow blocks!)
      const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      if (rand() > 0.78) {
        g.addColorStop(0, '#6a7985');
        g.addColorStop(0.55, '#3b4a56');
        g.addColorStop(1, '#5f5242');
      } else {
        g.addColorStop(0, '#4f6478');
        g.addColorStop(0.5, '#253240');
        g.addColorStop(1, '#18212b');
      }
      ctx.fillStyle = g;
      ctx.fillRect(wx, wy, ww, wh);

      // Slim dark frame & center mullion
      ctx.strokeStyle = '#333840';
      ctx.lineWidth = 2;
      ctx.strokeRect(wx, wy, ww, wh);
      ctx.fillStyle = '#3a3f46';
      ctx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      ctx.fillRect(wx, wy + wh * 0.42, ww, 1.5);

      // Stone sill + delicate iron Juliet railing
      ctx.fillStyle = trimHex;
      ctx.fillRect(wx - 5, wy + wh + 1, ww + 10, 4);
      if (r < rows - 1 && r > 0) {
        ctx.fillStyle = 'rgba(24,26,30,0.85)';
        ctx.fillRect(wx - 4, wy + wh - 11, ww + 8, 1.6);
        for (let rx = wx - 2; rx <= wx + ww + 2; rx += 7) {
          ctx.fillRect(rx, wy + wh - 11, 1.2, 12);
        }
      }
    }
  }

  // Ground-floor modern colonnade storefronts
  ctx.fillStyle = '#25262a';
  ctx.fillRect(0, h - 76, w, 76);
  ctx.fillStyle = trimHex;
  ctx.fillRect(0, h - 80, w, 6);
  for (let col = 0; col < 4; col++) {
    const sx = col * 128 + 14;
    const sg = ctx.createLinearGradient(sx, h - 66, sx, h - 10);
    sg.addColorStop(0, '#364452');
    sg.addColorStop(1, '#1e2228');
    ctx.fillStyle = sg;
    ctx.fillRect(sx, h - 64, 100, 56);
    ctx.fillStyle = 'rgba(255,220,165,0.22)';
    ctx.fillRect(sx + 8, h - 48, 84, 34);
  }
  return configureTex(new THREE.CanvasTexture(c), 1, 1, true, 8);
}

// Iridescent glossy oil slick puddle texture for road hazard
export function createOilSlickTexture(size = 256) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const cx = size / 2;
  const cy = size / 2;
  const rand = mulberry32(31415);

  for (let i = 0; i < 8; i++) {
    const ox = (rand() - 0.5) * size * 0.28;
    const oy = (rand() - 0.5) * size * 0.28;
    const rad = size * (0.24 + rand() * 0.16);
    const g = ctx.createRadialGradient(cx + ox, cy + oy, 4, cx + ox, cy + oy, rad);
    g.addColorStop(0, 'rgba(18, 12, 28, 0.92)');
    g.addColorStop(0.45, 'rgba(92, 34, 128, 0.72)');
    g.addColorStop(0.68, 'rgba(26, 130, 148, 0.58)');
    g.addColorStop(0.84, 'rgba(196, 162, 42, 0.35)');
    g.addColorStop(1, 'rgba(10, 10, 14, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx + ox, cy + oy, rad, rad * 0.72, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  return configureTex(new THREE.CanvasTexture(c), 1, 1, true, 4);
}

// Electric cyan speed-boost chevron road pad texture
export function createBoostPadTexture() {
  const w = 256, h = 256;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(0, 28, 48, 0.82)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#00f0ff';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  for (let i = 0; i < 3; i++) {
    const y = 44 + i * 72;
    ctx.strokeStyle = i === 0 ? '#ffffff' : '#00eaff';
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(48, y + 48);
    ctx.lineTo(128, y);
    ctx.lineTo(208, y + 48);
    ctx.stroke();
  }
  return configureTex(new THREE.CanvasTexture(c), 1, 1, true, 4);
}

// Glowing emerald-green Recovery Booster / Repair Pad texture
export function createRepairPadTexture() {
  const w = 256, h = 256;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(6, 38, 22, 0.86)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#28ff88';
  ctx.lineWidth = 12;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  // Bold white/emerald repair cross
  ctx.fillStyle = '#38ff94';
  ctx.fillRect(102, 42, 52, 172);
  ctx.fillRect(42, 102, 172, 52);
  ctx.fillStyle = '#e8fff2';
  ctx.fillRect(114, 54, 28, 148);
  ctx.fillRect(54, 114, 148, 28);
  return configureTex(new THREE.CanvasTexture(c), 1, 1, true, 4);
}

// Cross-drilled carbon-ceramic brake rotor texture
export function createBrakeRotorTexture(size = 256) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const cx = size / 2;
  ctx.fillStyle = '#383d46';
  ctx.beginPath();
  ctx.arc(cx, cx, cx * 0.96, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#68707d';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cx, cx * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  // Cross-drilled cooling vents
  ctx.fillStyle = '#14171d';
  for (let a = 0; a < 12; a++) {
    const ang = (a / 12) * Math.PI * 2;
    for (const r of [0.58, 0.74, 0.86]) {
      ctx.beginPath();
      ctx.arc(cx + Math.cos(ang + r * 0.3) * cx * r, cx + Math.sin(ang + r * 0.3) * cx * r, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return configureTex(new THREE.CanvasTexture(c), 1, 1, true, 4);
}

export function createStartLineTexture() {
  const c = makeCanvas(512, 256);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 256);
  const cols = 16;
  const rows = 4;
  const cw = 512 / cols;
  const ch = 128 / rows;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? 'rgba(242,240,234,0.92)' : 'rgba(22,22,25,0.88)';
      ctx.fillRect(x * cw, 64 + y * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createTireTreadTexture() {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1d1f23';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#0d0e11';
  // Longitudinal slick-intermediate racing grooves
  for (const x of [36, 92, 164, 220]) {
    ctx.fillRect(x - 6, 0, 12, 256);
  }
  // Subtle sipes
  ctx.strokeStyle = '#101216';
  ctx.lineWidth = 4;
  for (let y = 0; y < 256; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y + 14);
    ctx.stroke();
  }
  return configureTex(new THREE.CanvasTexture(c), 1, 2, true, 4);
}

// Fine hexagonal honeycomb grille mesh texture for front/rear intakes
export function createGrilleMeshTexture(size = 128) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#07080a';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#2c313b';
  ctx.lineWidth = 2.6;
  const r = 10;
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);
  for (let row = -1; row < size / dy + 2; row++) {
    for (let col = -1; col < size / dx + 2; col++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 === 0 ? 0 : dy * 0.5);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = cx + Math.cos(a) * (r * 0.86);
        const py = cy + Math.sin(a) * (r * 0.86);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  return configureTex(new THREE.CanvasTexture(c), 4, 2, true, 4);
}

// Radial tire sidewall texture with concentric rubber mold lines and satin lettering arcs
export function createTireSidewallTexture(size = 256) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const cx = size / 2;
  ctx.fillStyle = '#191b1f';
  ctx.fillRect(0, 0, size, size);

  // Subtle concentric molded shading
  const rg = ctx.createRadialGradient(cx, cx, cx * 0.55, cx, cx, cx);
  rg.addColorStop(0.0, '#101216');
  rg.addColorStop(0.62, '#1d2026');
  rg.addColorStop(0.84, '#24272e');
  rg.addColorStop(0.95, '#17191d');
  rg.addColorStop(1.0, '#0f1014');
  ctx.fillStyle = rg;
  ctx.beginPath();
  ctx.arc(cx, cx, cx, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cx, cx * 0.80, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cx, cx * 0.72, 0, Math.PI * 2);
  ctx.stroke();

  // Satin embossed lettering bands (subtle, realistic)
  ctx.strokeStyle = 'rgba(210, 215, 224, 0.22)';
  ctx.lineWidth = 6;
  ctx.setLineDash([8, 5, 12, 4, 6, 6]);
  ctx.beginPath();
  ctx.arc(cx, cx, cx * 0.76, -0.5, 0.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cx, cx * 0.76, Math.PI - 0.5, Math.PI + 0.5);
  ctx.stroke();
  ctx.setLineDash([]);

  return configureTex(new THREE.CanvasTexture(c), 1, 1, true, 4);
}

// Dark micro-speckled architectural polished concrete texture for the showroom floor
export function createStudioFloorTexture(size = 512) {
  const colCanvas = makeCanvas(size, size);
  const ctx = colCanvas.getContext('2d');
  const roughCanvas = makeCanvas(size, size);
  const rCtx = roughCanvas.getContext('2d');
  const rand = mulberry32(2026);

  ctx.fillStyle = '#1b1f26';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#484848';
  rCtx.fillRect(0, 0, size, size);

  // Soft cloudy trowel variation
  for (let i = 0; i < 42; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 40 + rand() * 90;
    const v = 22 + Math.floor(rand() * 18);
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, `rgba(${v},${v + 3},${v + 8},0.28)`);
    g.addColorStop(1, 'rgba(24,28,34,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    const rv = 48 + Math.floor(rand() * 44);
    const rg = rCtx.createRadialGradient(x, y, 2, x, y, rad);
    rg.addColorStop(0, `rgba(${rv},${rv},${rv},0.28)`);
    rg.addColorStop(1, 'rgba(72,72,72,0)');
    rCtx.fillStyle = rg;
    rCtx.fillRect(0, 0, size, size);
  }

  // Fine mineral aggregate micro-specks
  for (let i = 0; i < 3200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 1 + rand() * 1.4;
    const alpha = 0.04 + rand() * 0.08;
    ctx.fillStyle = rand() > 0.45 ? `rgba(180,192,210,${alpha})` : `rgba(8,10,14,${alpha * 1.6})`;
    ctx.fillRect(x, y, s, s);
  }

  // Subtle architectural expansion joint lines
  ctx.strokeStyle = 'rgba(8, 10, 14, 0.36)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, size, size);
  rCtx.strokeStyle = 'rgba(140, 140, 140, 0.45)';
  rCtx.lineWidth = 2;
  rCtx.strokeRect(0, 0, size, size);

  return {
    map: configureTex(new THREE.CanvasTexture(colCanvas), 10, 10, true, 8),
    roughnessMap: configureTex(new THREE.CanvasTexture(roughCanvas), 10, 10, false, 4),
  };
}

// Authentic Euro/motorsport rear license plates
export function createLicensePlateTexture(text = '911 S', regionColor = '#1b4a9c') {
  const w = 512, h = 116;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  // Slight satin off-white aluminum backing
  ctx.fillStyle = '#eceef2';
  ctx.fillRect(0, 0, w, h);

  // Dark slim frame border
  ctx.strokeStyle = '#181b20';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  // Left region strip
  ctx.fillStyle = regionColor;
  ctx.fillRect(8, 8, 56, h - 16);
  ctx.fillStyle = '#f5d742';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(36 + Math.cos(a) * 14, 40 + Math.sin(a) * 14, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 20px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GT', 36, 84);

  // Crisp stamped plate letters
  ctx.fillStyle = '#14171c';
  ctx.font = '900 66px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w * 0.56, h * 0.54);

  return configureTex(new THREE.CanvasTexture(c), 1, 1, true, 4);
}

export function loadAllTextures(maxAniso = 8, opts = {}) {
  const loader = new THREE.TextureLoader();
  const base = './assets/textures';
  const maxTexSize = opts.maxTexSize || 0;
  const skipDisplacement = !!opts.skipDisplacement;
  const flatHeight = skipDisplacement ? createFlatHeightTex() : null;
  const loadHeight = (name) => (
    skipDisplacement ? flatHeight : loadTex(loader, `${base}/${name}`, 1, 1, false, 4, maxTexSize)
  );

  return {
    asphalt: {
      map: loadTex(loader, `${base}/asphalt_diffuse.jpg`, 1, 1, true, maxAniso, maxTexSize),
      normalMap: loadTex(loader, `${base}/asphalt_nor_gl.jpg`, 1, 1, false, maxAniso, maxTexSize),
      roughnessMap: loadTex(loader, `${base}/asphalt_rough.jpg`, 1, 1, false, maxAniso, maxTexSize),
      heightMap: loadHeight('asphalt_displacement.jpg'),
    },
    stone: {
      map: loadTex(loader, `${base}/stone_diffuse.jpg`, 1, 1, true, maxAniso, maxTexSize),
      normalMap: loadTex(loader, `${base}/stone_nor_gl.jpg`, 1, 1, false, maxAniso, maxTexSize),
      roughnessMap: loadTex(loader, `${base}/stone_rough.jpg`, 1, 1, false, maxAniso, maxTexSize),
      heightMap: loadHeight('stone_displacement.jpg'),
    },
    grass: {
      map: loadTex(loader, `${base}/grass_diffuse.jpg`, 1, 1, true, maxAniso, maxTexSize),
      normalMap: loadTex(loader, `${base}/grass_nor_gl.jpg`, 1, 1, false, maxAniso, maxTexSize),
      roughnessMap: loadTex(loader, `${base}/grass_rough.jpg`, 1, 1, false, maxAniso, maxTexSize),
      heightMap: loadHeight('grass_displacement.jpg'),
    },
    concrete: {
      map: loadTex(loader, `${base}/concrete_diffuse.jpg`, 1, 1, true, maxAniso, maxTexSize),
      normalMap: loadTex(loader, `${base}/concrete_nor_gl.jpg`, 1, 1, false, maxAniso, maxTexSize),
      roughnessMap: loadTex(loader, `${base}/concrete_rough.jpg`, 1, 1, false, maxAniso, maxTexSize),
      heightMap: loadHeight('concrete_displacement.jpg'),
    },
    rock: {
      map: loadTex(loader, `${base}/rock_diffuse.jpg`, 1, 1, true, maxAniso, maxTexSize),
      normalMap: loadTex(loader, `${base}/rock_nor_gl.jpg`, 1, 1, false, maxAniso, maxTexSize),
      roughnessMap: loadTex(loader, `${base}/rock_rough.jpg`, 1, 1, false, maxAniso, maxTexSize),
      heightMap: loadHeight('rock_displacement.jpg'),
    },
    bark: {
      map: loadTex(loader, `${base}/bark_diffuse.jpg`, 1, 1, true, maxAniso, maxTexSize),
      normalMap: loadTex(loader, `${base}/bark_nor_gl.jpg`, 1, 1, false, maxAniso, maxTexSize),
      roughnessMap: loadTex(loader, `${base}/bark_rough.jpg`, 1, 1, false, maxAniso, maxTexSize),
      heightMap: loadHeight('bark_displacement.jpg'),
    },
    plaster: {
      map: loadTex(loader, `${base}/plaster_diffuse.jpg`, 1, 1, true, maxAniso, maxTexSize),
      normalMap: loadTex(loader, `${base}/plaster_nor_gl.jpg`, 1, 1, false, maxAniso, maxTexSize),
      roughnessMap: loadTex(loader, `${base}/plaster_rough.jpg`, 1, 1, false, maxAniso, maxTexSize),
      heightMap: loadHeight('plaster_displacement.jpg'),
    },
    kerb: createKerbTextures(),
    flakeNormal: createFlakeNormalTexture(256),
    smoke: createSmokeTexture(256),
    leaf: createLeafClusterTexture(256),
    startLine: createStartLineTexture(),
    tireTread: createTireTreadTexture(),
    bannerMain: createBannerTexture('TURBO RIVALS', '#161a22', '#f7f4ec', '#d93829'),
    bannerSponsor1: createBannerTexture('VERONA TYRES', '#0d1b2a', '#ffffff', '#ffbe0b'),
    bannerSponsor2: createBannerTexture('AURELIA OIL', '#241914', '#ffe5a3', '#e04f26'),
    bannerSponsor3: createBannerTexture('VELOCE AERO', '#112a3d', '#dff5ff', '#25a8f0'),
    carbon: createCarbonFiberTexture(128),
    crowd: createCrowdTexture(512, 64),
    brake150: createBrakeBoardTexture('150'),
    brake100: createBrakeBoardTexture('100'),
    brake50: createBrakeBoardTexture('50'),
    rubberGroove: createRubberGrooveTexture(),
    gridBox: createGridBoxTexture(),
    brakeRotor: createBrakeRotorTexture(256),
    plate07: createNumberPlateTexture('07', '#ff3b30'),
    plate24: createNumberPlateTexture('24', '#00a2ff'),
    glassTowerA: createGlassTowerTexture(0),
    glassTowerB: createGlassTowerTexture(1),
    glassTowerEmissiveA: createGlassTowerEmissiveTexture(0),
    glassTowerEmissiveB: createGlassTowerEmissiveTexture(1),
    cityLimestone: createCityFacadeTexture('#d8cfc0', '#aea18e'),
    cityTerracotta: createCityFacadeTexture('#c99f86', '#9e765e'),
    citySlate: createCityFacadeTexture('#8e97a3', '#626c78'),
    oilSlick: createOilSlickTexture(256),
    boostPad: createBoostPadTexture(),
    repairPad: createRepairPadTexture(),
    grilleMesh: createGrilleMeshTexture(128),
    tireSidewall: createTireSidewallTexture(256),
    studioFloor: createStudioFloorTexture(512),
    licensePlates: {
      f40: createLicensePlateTexture('F40 · 89', '#1b5e32'),
      huracan: createLicensePlateTexture('LP 640-4', '#17428c'),
      porsche911: createLicensePlateTexture('911 · 992', '#17428c'),
      gtr35: createLicensePlateTexture('GT-R 35', '#b81822'),
      bmw_m5: createLicensePlateTexture('M5 · CS', '#17428c'),
      chiron: createLicensePlateTexture('W16 · SS', '#1444a8'),
      amg_gt: createLicensePlateTexture('AMG · GT', '#1c2028'),
      audi_r8: createLicensePlateTexture('R8 · V10', '#17428c'),
      mclaren_p1: createLicensePlateTexture('P1 · GTR', '#b84a0c'),
    },
  };
}
