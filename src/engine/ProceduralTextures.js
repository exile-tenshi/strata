// Fast deterministic procedural noise, material patterns, brush alphas, and mask generators

function hash2(x, y, seed = 1337) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function tileableValueNoise(u, v, period, seed = 1337) {
  const x = ((u % 1) + 1) % 1 * period;
  const y = ((v % 1) + 1) % 1 * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);

  const x0 = ix % period;
  const y0 = iy % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;

  const v00 = hash2(x0, y0, seed);
  const v10 = hash2(x1, y0, seed);
  const v01 = hash2(x0, y1, seed);
  const v11 = hash2(x1, y1, seed);

  return lerp(lerp(v00, v10, fx), lerp(v01, v11, fx), fy);
}

export function tileableFBM(u, v, basePeriod = 6, octaves = 4, seed = 1337) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = Math.max(2, Math.round(basePeriod));
  for (let i = 0; i < octaves; i++) {
    sum += tileableValueNoise(u, v, p, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

export function tileableVoronoi(u, v, cells = 8, seed = 42) {
  const x = ((u % 1) + 1) % 1 * cells;
  const y = ((v % 1) + 1) % 1 * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let minDist = 10;
  let secondDist = 10;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = (ix + dx + cells) % cells;
      const cy = (iy + dy + cells) % cells;
      const px = ix + dx + hash2(cx, cy, seed);
      const py = iy + dy + hash2(cx, cy, seed + 511);
      const dist = Math.hypot(px - x, py - y);
      if (dist < minDist) {
        secondDist = minDist;
        minDist = dist;
      } else if (dist < secondDist) {
        secondDist = dist;
      }
    }
  }
  return { f1: Math.min(1, minDist), edge: Math.min(1, secondDist - minDist) };
}

export function hexToRgb(hex) {
  const clean = (hex || '#ffffff').replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map(c => c + c).join('')
    : clean.padEnd(6, '0');
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHex(r, g, b) {
  const toHex = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Generates procedural PBR pattern canvases for a Fill Layer
 */
export function renderFillLayerCanvases(layer, size) {
  const colorCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  const metalCanvas = document.createElement('canvas');
  const heightCanvas = document.createElement('canvas');
  colorCanvas.width = roughCanvas.width = metalCanvas.width = heightCanvas.width = size;
  colorCanvas.height = roughCanvas.height = metalCanvas.height = heightCanvas.height = size;

  const cCtx = colorCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  const mCtx = metalCanvas.getContext('2d');
  const hCtx = heightCanvas.getContext('2d');

  const pattern = layer.fillPattern || 'solid';
  const [br, bg, bb] = hexToRgb(layer.baseColor || '#cccccc');
  const [sr, sg, sb] = hexToRgb(layer.secondaryColor || '#444444');
  const baseRough = layer.roughness ?? 0.5;
  const baseMetal = layer.metallic ?? 0.0;
  const baseHeight = layer.height ?? 0.5;

  if (pattern === 'solid') {
    cCtx.fillStyle = `rgb(${br},${bg},${bb})`;
    cCtx.fillRect(0, 0, size, size);

    const rv = Math.round(baseRough * 255);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, 0, size, size);

    const mv = Math.round(baseMetal * 255);
    mCtx.fillStyle = `rgb(${mv},${mv},${mv})`;
    mCtx.fillRect(0, 0, size, size);

    const hv = Math.round(baseHeight * 255);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(0, 0, size, size);

    return { colorCanvas, roughCanvas, metalCanvas, heightCanvas };
  }

  // Procedural patterns rendered at up to 512px internal resolution then scaled cleanly for speed
  const procSize = Math.min(size, 512);
  const cImg = new ImageData(procSize, procSize);
  const rImg = new ImageData(procSize, procSize);
  const mImg = new ImageData(procSize, procSize);
  const hImg = new ImageData(procSize, procSize);

  const scale = Math.max(0.5, layer.uvScale ?? 4);
  const angle = ((layer.uvRotation ?? 0) * Math.PI) / 180;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const seed = layer.seed ?? 101;
  const relief = layer.patternIntensity ?? 0.6;

  for (let py = 0; py < procSize; py++) {
    const nv = py / procSize;
    for (let px = 0; px < procSize; px++) {
      const nu = px / procSize;
      const ru = nu * cosA - nv * sinA;
      const rvRot = nu * sinA + nv * cosA;
      const idx = (py * procSize + px) * 4;

      let blend = 0;
      let hMod = 0;
      let rMod = 0;
      let mMod = 0;

      if (pattern === 'brushed') {
        const streak = tileableFBM(ru * 0.5, rvRot * 8, Math.max(4, Math.round(scale * 2)), 3, seed);
        const micro = tileableValueNoise(ru, rvRot * 12, Math.max(8, Math.round(scale * 8)), seed + 17);
        const v = streak * 0.7 + micro * 0.3;
        blend = (v - 0.5) * 0.45 * relief;
        hMod = (v - 0.5) * 0.35 * relief;
        rMod = (0.5 - v) * 0.25 * relief;
      } else if (pattern === 'carbon') {
        const uCell = ((ru * scale * 8) % 1 + 1) % 1;
        const vCell = ((rvRot * scale * 8) % 1 + 1) % 1;
        const ix = Math.floor(ru * scale * 8);
        const iy = Math.floor(rvRot * scale * 8);
        const diag = ((ix + iy) % 2 + 2) % 2;
        const wave = diag === 0
          ? Math.sin(uCell * Math.PI)
          : Math.sin(vCell * Math.PI);
        blend = (diag === 0 ? 0.15 : 0.75) * (0.4 + 0.6 * wave);
        hMod = (wave - 0.5) * 0.55 * relief;
        rMod = (diag === 0 ? -0.1 : 0.12) * relief;
      } else if (pattern === 'wood') {
        const warp = tileableFBM(ru, rvRot, Math.max(3, Math.round(scale)), 3, seed) * 0.28;
        const rings = Math.sin(((ru * scale * 3 + warp * 8) % 1) * Math.PI * 2) * 0.5 + 0.5;
        const grain = tileableFBM(ru * 2, rvRot * 0.35, Math.max(6, Math.round(scale * 2)), 3, seed + 29);
        const v = rings * 0.65 + grain * 0.35;
        blend = v;
        hMod = (v - 0.5) * 0.42 * relief;
        rMod = (v - 0.5) * 0.25 * relief;
      } else if (pattern === 'concrete') {
        const fbm = tileableFBM(ru, rvRot, Math.max(4, Math.round(scale * 2)), 4, seed);
        const pits = tileableVoronoi(ru, rvRot, Math.max(4, Math.round(scale * 3)), seed + 7);
        const pitMask = pits.f1 < 0.18 ? (0.18 - pits.f1) / 0.18 : 0;
        blend = Math.min(1, fbm * 0.8 + pitMask * 0.5);
        hMod = ((fbm - 0.5) * 0.4 - pitMask * 0.45) * relief;
        rMod = (0.15 * fbm + pitMask * 0.2) * relief;
      } else if (pattern === 'rust') {
        const n1 = tileableFBM(ru, rvRot, Math.max(4, Math.round(scale * 2)), 4, seed);
        const n2 = tileableFBM(ru + 0.3, rvRot - 0.2, Math.max(8, Math.round(scale * 4)), 3, seed + 53);
        const patch = Math.max(0, Math.min(1, (n1 * 0.7 + n2 * 0.3 - 0.22) * 1.8));
        blend = patch;
        hMod = (patch - 0.5) * 0.5 * relief;
        rMod = patch * 0.45 * relief;
        mMod = -patch * 0.75;
      } else if (pattern === 'checker') {
        const cx = Math.floor(((ru * scale * 2) % 2 + 2) % 2);
        const cy = Math.floor(((rvRot * scale * 2) % 2 + 2) % 2);
        const isAlt = (cx + cy) % 2 === 1;
        blend = isAlt ? 1 : 0;
        hMod = (isAlt ? 0.25 : -0.25) * relief;
        rMod = (isAlt ? 0.15 : -0.1) * relief;
      } else if (pattern === 'hex') {
        const s = scale * 3;
        const hx = ru * s;
        const hy = rvRot * s * 1.1547;
        const q = hx - hy * 0.5;
        const r = hy;
        const fq = q - Math.floor(q) - 0.5;
        const fr = r - Math.floor(r) - 0.5;
        const d = Math.max(Math.abs(fq), Math.abs(fr), Math.abs(fq + fr));
        const grout = d > 0.43 ? 1 : 0;
        const bevel = Math.max(0, Math.min(1, (0.43 - d) * 12));
        blend = grout;
        hMod = (grout ? -0.45 : (bevel - 0.3) * 0.35) * relief;
        rMod = grout ? 0.35 * relief : 0;
      } else if (pattern === 'hammered') {
        const v = tileableVoronoi(ru, rvRot, Math.max(5, Math.round(scale * 3)), seed);
        const dimple = Math.pow(v.f1, 1.4);
        blend = dimple * 0.45;
        hMod = (dimple - 0.45) * 0.65 * relief;
        rMod = (0.3 - dimple * 0.25) * relief;
      } else if (pattern === 'leather') {
        const v = tileableVoronoi(ru, rvRot, Math.max(8, Math.round(scale * 5)), seed);
        const crease = Math.min(1, v.edge * 4.5);
        const micro = tileableFBM(ru, rvRot, Math.max(6, Math.round(scale * 3)), 3, seed + 13);
        blend = (1 - crease) * 0.6 + micro * 0.25;
        hMod = (crease - 0.5) * 0.5 * relief;
        rMod = ((1 - crease) * 0.3 + (micro - 0.5) * 0.15) * relief;
      } else if (pattern === 'tiles') {
        const tu = ((ru * scale * 2) % 1 + 1) % 1;
        const tv = ((rvRot * scale * 2) % 1 + 1) % 1;
        const edge = Math.min(tu, 1 - tu, tv, 1 - tv);
        const grout = edge < 0.04 ? 1 : 0;
        const bevel = Math.min(1, (edge - 0.04) / 0.05);
        blend = grout;
        hMod = (grout ? -0.48 : bevel * 0.35) * relief;
        rMod = grout ? 0.4 * relief : -0.1 * relief;
      } else if (pattern === 'scratches') {
        const n1 = tileableFBM(ru * 6, rvRot * 0.4, Math.max(4, Math.round(scale * 2)), 3, seed);
        const n2 = tileableFBM(ru * 0.4, rvRot * 6, Math.max(4, Math.round(scale * 2)), 3, seed + 71);
        const s1 = n1 > 0.72 ? (n1 - 0.72) / 0.28 : 0;
        const s2 = n2 > 0.74 ? (n2 - 0.74) / 0.26 : 0;
        const sc = Math.min(1, s1 + s2);
        blend = sc;
        hMod = -sc * 0.5 * relief;
        rMod = -sc * 0.35 * relief;
        mMod = sc * 0.5;
      } else {
        // default noise
        const fbm = tileableFBM(ru, rvRot, Math.max(4, Math.round(scale * 2)), 4, seed);
        blend = fbm;
        hMod = (fbm - 0.5) * 0.45 * relief;
        rMod = (fbm - 0.5) * 0.3 * relief;
      }

      const t = Math.max(0, Math.min(1, blend));
      cImg.data[idx] = Math.max(0, Math.min(255, Math.round(lerp(br, sr, t))));
      cImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(lerp(bg, sg, t))));
      cImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(lerp(bb, sb, t))));
      cImg.data[idx + 3] = 255;

      const rVal = Math.max(0, Math.min(255, Math.round((baseRough + rMod) * 255)));
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;

      const mVal = Math.max(0, Math.min(255, Math.round((baseMetal + mMod) * 255)));
      mImg.data[idx] = mImg.data[idx + 1] = mImg.data[idx + 2] = mVal;
      mImg.data[idx + 3] = 255;

      const hVal = Math.max(0, Math.min(255, Math.round((baseHeight + hMod) * 255)));
      hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hVal;
      hImg.data[idx + 3] = 255;
    }
  }

  const blit = (imgData, targetCtx) => {
    const tmp = document.createElement('canvas');
    tmp.width = procSize;
    tmp.height = procSize;
    tmp.getContext('2d').putImageData(imgData, 0, 0);
    targetCtx.imageSmoothingEnabled = true;
    targetCtx.drawImage(tmp, 0, 0, size, size);
  };

  blit(cImg, cCtx);
  blit(rImg, rCtx);
  blit(mImg, mCtx);
  blit(hImg, hCtx);

  return { colorCanvas, roughCanvas, metalCanvas, heightCanvas };
}

/**
 * Generates a procedural mask canvas using baked mesh maps (curvature/AO) + noise
 */
export function generateProceduralMask(type, options, size, bakedMaps = {}) {
  const procSize = Math.min(size, 512);
  const img = new ImageData(procSize, procSize);
  const balance = options.balance ?? 0.5;
  const contrast = options.contrast ?? 0.6;
  const scale = options.scale ?? 4;
  const invert = !!options.invert;
  const seed = options.seed ?? 303;

  // Prepare baked map pixel access if available
  const sampleBaked = (canvas) => {
    if (!canvas) return null;
    const tmp = document.createElement('canvas');
    tmp.width = procSize;
    tmp.height = procSize;
    const tctx = tmp.getContext('2d');
    tctx.drawImage(canvas, 0, 0, procSize, procSize);
    return tctx.getImageData(0, 0, procSize, procSize).data;
  };

  const curvData = type === 'edgeWear' ? sampleBaked(bakedMaps.curvature) : null;
  const aoData = type === 'cavityDirt' ? sampleBaked(bakedMaps.ao) : null;

  for (let py = 0; py < procSize; py++) {
    const v = py / procSize;
    for (let px = 0; px < procSize; px++) {
      const u = px / procSize;
      const idx = (py * procSize + px) * 4;
      let val = 0.5;

      if (type === 'grunge') {
        const n1 = tileableFBM(u, v, Math.max(3, Math.round(scale * 2)), 4, seed);
        const n2 = tileableFBM(u * 2 + 0.13, v * 2 - 0.27, Math.max(5, Math.round(scale * 3)), 3, seed + 41);
        val = n1 * 0.65 + n2 * 0.35;
      } else if (type === 'edgeWear') {
        const c = curvData ? curvData[idx] / 255 : 0.5;
        const breakup = tileableFBM(u, v, Math.max(4, Math.round(scale * 3)), 4, seed);
        // High curvature > 0.52 = convex edges
        const edgeSignal = Math.max(0, (c - 0.48) * 2.4);
        val = Math.min(1, edgeSignal * (0.45 + breakup * 1.1));
      } else if (type === 'cavityDirt') {
        const ao = aoData ? aoData[idx] / 255 : 0.5;
        const breakup = tileableFBM(u, v, Math.max(4, Math.round(scale * 2)), 4, seed + 19);
        const cavity = 1 - ao;
        val = Math.min(1, cavity * 0.85 + breakup * 0.35);
      } else if (type === 'verticalGradient') {
        const breakup = tileableFBM(u, v, Math.max(4, Math.round(scale * 2)), 3, seed);
        val = Math.max(0, Math.min(1, (1 - v) * 0.85 + (breakup - 0.5) * 0.3));
      } else if (type === 'drips') {
        const streak = tileableFBM(u * 6, v * 0.6, Math.max(6, Math.round(scale * 2)), 4, seed);
        const topBias = Math.pow(1 - v, 0.7);
        val = Math.max(0, Math.min(1, streak * 0.85 + topBias * 0.35 - 0.15));
      } else if (type === 'noise') {
        val = tileableFBM(u, v, Math.max(3, Math.round(scale * 2)), 4, seed);
      }

      // Apply balance & contrast
      const gain = 1 + contrast * 6;
      let out = (val - (1 - balance)) * gain + 0.5;
      out = Math.max(0, Math.min(1, out));
      if (invert) out = 1 - out;

      const byte = Math.round(out * 255);
      img.data[idx] = img.data[idx + 1] = img.data[idx + 2] = byte;
      img.data[idx + 3] = 255;
    }
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = size;
  outCanvas.height = size;
  const tmp = document.createElement('canvas');
  tmp.width = procSize;
  tmp.height = procSize;
  tmp.getContext('2d').putImageData(img, 0, 0);
  const ctx = outCanvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(tmp, 0, 0, size, size);
  return outCanvas;
}

// Cache brush alpha stamp canvases & custom imported brush alphas
const alphaCache = new Map();
const customAlphas = new Map();

export function registerCustomBrushAlpha(id, srcCanvas) {
  const sz = 128;
  const canvas = document.createElement('canvas');
  canvas.width = sz;
  canvas.height = sz;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(srcCanvas, 0, 0, sz, sz);
  const img = ctx.getImageData(0, 0, sz, sz);
  const d = img.data;
  // Detect whether image uses transparency or grayscale luminance as its alpha mask
  let hasTransparency = false;
  for (let i = 3; i < d.length; i += 4) {
    if (d[i] < 245) {
      hasTransparency = true;
      break;
    }
  }
  for (let i = 0; i < d.length; i += 4) {
    const lum = Math.round(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114);
    const alpha = hasTransparency ? d[i + 3] : lum;
    d[i] = 255;
    d[i + 1] = 255;
    d[i + 2] = 255;
    d[i + 3] = alpha;
  }
  ctx.putImageData(img, 0, 0);
  customAlphas.set(id, canvas);
  return canvas.toDataURL('image/png');
}

export function getBrushAlphaCanvas(alphaType = 'softRound', hardness = 0.65) {
  if (customAlphas.has(alphaType)) return customAlphas.get(alphaType);
  const hBucket = Math.round(hardness * 20);
  const key = `${alphaType}_${hBucket}`;
  if (alphaCache.has(key)) return alphaCache.get(key);

  const sz = 128;
  const canvas = document.createElement('canvas');
  canvas.width = sz;
  canvas.height = sz;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(sz, sz);
  const half = sz / 2;

  for (let y = 0; y < sz; y++) {
    for (let x = 0; x < sz; x++) {
      const dx = (x - half + 0.5) / half;
      const dy = (y - half + 0.5) / half;
      const r = Math.hypot(dx, dy);
      const idx = (y * sz + x) * 4;
      let a = 0;

      if (alphaType === 'softRound' || alphaType === 'hardRound') {
        const effHard = alphaType === 'hardRound' ? 0.94 : hardness;
        if (r < 1) {
          if (r <= effHard) {
            a = 1;
          } else {
            const t = (r - effHard) / Math.max(0.001, 1 - effHard);
            a = 1 - smoothstep(t);
          }
        }
      } else if (alphaType === 'square') {
        const m = Math.max(Math.abs(dx), Math.abs(dy));
        if (m < 0.9) {
          const edge = Math.max(0.05, 1 - hardness);
          a = m < 0.9 - edge * 0.4 ? 1 : Math.max(0, (0.9 - m) / (edge * 0.4));
        }
      } else if (alphaType === 'grunge') {
        if (r < 1) {
          const falloff = 1 - smoothstep(r);
          const n = tileableFBM(x / sz, y / sz, 6, 4, 881);
          const speck = hash2(x, y, 19);
          a = Math.max(0, Math.min(1, (n * 1.45 - 0.35 + speck * 0.15) * falloff * 1.35));
        }
      } else if (alphaType === 'splatter') {
        const v = tileableVoronoi(x / sz, y / sz, 7, 505);
        if (r < 0.98) {
          const drop = v.f1 < (0.28 * (1 - r * 0.55)) ? 1 : 0;
          a = drop * (1 - r * 0.4);
        }
      } else if (alphaType === 'bristle') {
        if (r < 1) {
          const falloff = 1 - smoothstep(r);
          const stripes = Math.sin(dx * 28 + tileableValueNoise(x / sz, y / sz, 10, 77) * 4) * 0.5 + 0.5;
          a = Math.pow(stripes, 1.5) * falloff;
        }
      } else if (alphaType === 'scratches') {
        if (r < 0.95) {
          const line1 = Math.abs(dy - dx * 0.25 + 0.15) < 0.055 ? 1 : 0;
          const line2 = Math.abs(dy + dx * 0.15 - 0.2) < 0.04 ? 1 : 0;
          const line3 = Math.abs(dy - 0.02) < 0.035 && Math.abs(dx) < 0.7 ? 1 : 0;
          a = Math.min(1, line1 + line2 + line3) * (1 - r * 0.5);
        }
      } else if (alphaType === 'rivet') {
        if (r < 0.85) {
          const dome = Math.sqrt(Math.max(0, 1 - (r / 0.85) ** 2));
          const ring = r > 0.72 ? 0.3 : 1;
          a = dome * ring;
        }
      } else if (alphaType === 'hexStamp') {
        const ax = Math.abs(dx);
        const ay = Math.abs(dy);
        const hexDist = Math.max(ax * 0.866025 + ay * 0.5, ay);
        if (hexDist < 0.82) {
          a = hexDist < 0.72 ? 1 : (0.82 - hexDist) / 0.1;
        }
      }

      img.data[idx] = 255;
      img.data[idx + 1] = 255;
      img.data[idx + 2] = 255;
      img.data[idx + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  alphaCache.set(key, canvas);
  return canvas;
}
