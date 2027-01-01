// Spec-compliant pure-JS GIF89a Encoder (supports single-frame textures AND looping animated 360° turntable GIFs)
// Features fast Median-Cut 256-color quantization, O(1) RGB555 lookup table, and clean variable-width LZW compression.

/**
 * Builds an adaptive 256-color palette using Median-Cut over sampled RGBA pixels
 * Returns { palette: Uint8Array(768), lut: Uint8Array(32768) }
 */
function buildAdaptivePalette(rgbaList) {
  // Histogram in 5-bit per channel RGB555 space (32 * 32 * 32 = 32768 buckets)
  const hist = new Uint32Array(32768);
  const sumR = new Float64Array(32768);
  const sumG = new Float64Array(32768);
  const sumB = new Float64Array(32768);

  for (const rgba of rgbaList) {
    const pixelCount = rgba.length >> 2;
    const stride = pixelCount > 250000 ? 4 : pixelCount > 80000 ? 2 : 1;
    for (let i = 0; i < pixelCount; i += stride) {
      const p = i << 2;
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      hist[key]++;
      sumR[key] += r;
      sumG[key] += g;
      sumB[key] += b;
    }
  }

  // Collect occupied color buckets
  const buckets = [];
  for (let key = 0; key < 32768; key++) {
    const count = hist[key];
    if (count > 0) {
      buckets.push({
        key,
        count,
        r: sumR[key] / count,
        g: sumG[key] / count,
        b: sumB[key] / count
      });
    }
  }

  if (buckets.length === 0) {
    buckets.push({ key: 0, count: 1, r: 0, g: 0, b: 0 });
  }

  const makeBox = (items) => {
    let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, bMax = 0;
    let total = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.r < rMin) rMin = it.r;
      if (it.r > rMax) rMax = it.r;
      if (it.g < gMin) gMin = it.g;
      if (it.g > gMax) gMax = it.g;
      if (it.b < bMin) bMin = it.b;
      if (it.b > bMax) bMax = it.b;
      total += it.count;
    }
    const rRange = rMax - rMin;
    const gRange = gMax - gMin;
    const bRange = bMax - bMin;
    const maxRange = Math.max(rRange, gRange, bRange);
    const axis = rRange >= gRange && rRange >= bRange ? 'r' : gRange >= bRange ? 'g' : 'b';
    return { items, total, maxRange, axis, priority: maxRange * Math.sqrt(total) };
  };

  const boxes = [makeBox(buckets)];
  while (boxes.length < 256) {
    let bestIdx = -1;
    let bestScore = -1;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].items.length > 1 && boxes[i].priority > bestScore) {
        bestScore = boxes[i].priority;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;

    const box = boxes[bestIdx];
    const axis = box.axis;
    box.items.sort((a, b) => a[axis] - b[axis]);

    const half = box.total / 2;
    let acc = 0;
    let split = 1;
    for (let i = 0; i < box.items.length - 1; i++) {
      acc += box.items[i].count;
      if (acc >= half) {
        split = i + 1;
        break;
      }
    }

    const left = box.items.slice(0, split);
    const right = box.items.slice(split);
    boxes.splice(bestIdx, 1, makeBox(left), makeBox(right));
  }

  const palette = new Uint8Array(256 * 3);
  const palR = new Float32Array(boxes.length);
  const palG = new Float32Array(boxes.length);
  const palB = new Float32Array(boxes.length);

  for (let i = 0; i < boxes.length; i++) {
    let sr = 0, sg = 0, sb = 0, tot = 0;
    for (const it of boxes[i].items) {
      sr += it.r * it.count;
      sg += it.g * it.count;
      sb += it.b * it.count;
      tot += it.count;
    }
    const r = Math.round(sr / (tot || 1));
    const g = Math.round(sg / (tot || 1));
    const b = Math.round(sb / (tot || 1));
    palette[i * 3] = r;
    palette[i * 3 + 1] = g;
    palette[i * 3 + 2] = b;
    palR[i] = r;
    palG[i] = g;
    palB[i] = b;
  }

  // Build O(1) RGB555 lookup table for all occupied buckets (and lazy fill any missed buckets)
  const lut = new Uint8Array(32768);
  const lutFilled = new Uint8Array(32768);
  const palLen = boxes.length;

  const findNearest = (r, g, b) => {
    let best = 0;
    let bestDist = 1e12;
    for (let i = 0; i < palLen; i++) {
      const dr = r - palR[i];
      const dg = g - palG[i];
      const db = b - palB[i];
      const d = dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114;
      if (d < bestDist) {
        bestDist = d;
        best = i;
        if (d === 0) break;
      }
    }
    return best;
  };

  for (let key = 0; key < 32768; key++) {
    if (hist[key] > 0) {
      const r = ((key >> 10) & 31) * 8 + 4;
      const g = ((key >> 5) & 31) * 8 + 4;
      const b = (key & 31) * 8 + 4;
      lut[key] = findNearest(r, g, b);
      lutFilled[key] = 1;
    }
  }

  return { palette, lut, lutFilled, findNearest };
}

/**
 * Quantizes an RGBA Uint8ClampedArray to 8-bit palette indices using the O(1) LUT
 */
function quantizeFrame(rgba, quant) {
  const count = rgba.length >> 2;
  const indices = new Uint8Array(count);
  const { lut, lutFilled, findNearest } = quant;

  for (let i = 0; i < count; i++) {
    const p = i << 2;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    if (!lutFilled[key]) {
      lut[key] = findNearest(r, g, b);
      lutFilled[key] = 1;
    }
    indices[i] = lut[key];
  }
  return indices;
}

/**
 * Spec-compliant GIF89a LZW compressor (minCodeSize = 8)
 * Returns Uint8Array of sub-blocked LZW stream ending with 0x00 block terminator
 */
function lzwCompress(indices) {
  const minCodeSize = 8;
  const clearCode = 256;
  const eoiCode = 257;
  const hashSize = 8192; // prime-ish power of 2 mask for open addressing
  const hashMask = hashSize - 1;

  const hashKeys = new Int32Array(hashSize).fill(-1);
  const hashVals = new Int32Array(hashSize);

  const outBytes = [];
  let subBlock = new Uint8Array(256);
  let subLen = 0;

  const flushSubBlock = () => {
    if (subLen > 0) {
      outBytes.push(subLen);
      for (let i = 0; i < subLen; i++) outBytes.push(subBlock[i]);
      subLen = 0;
    }
  };

  let bitBuf = 0;
  let bitCount = 0;

  const writeCode = (code, size) => {
    bitBuf |= code << bitCount;
    bitCount += size;
    while (bitCount >= 8) {
      subBlock[subLen++] = bitBuf & 0xff;
      if (subLen === 255) flushSubBlock();
      bitBuf >>>= 8;
      bitCount -= 8;
    }
  };

  let nextCode = 258;
  let codeSize = 9;
  let maxCodeForSize = 512;

  const resetTable = () => {
    hashKeys.fill(-1);
    nextCode = 258;
    codeSize = 9;
    maxCodeForSize = 512;
  };

  // Emit initial clear code
  writeCode(clearCode, codeSize);

  if (indices.length > 0) {
    let prefix = indices[0];

    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const combined = (prefix << 8) | k;
      let slot = ((combined * 2654435761) >>> 19) & hashMask;
      let found = -1;

      while (true) {
        const hk = hashKeys[slot];
        if (hk === combined) {
          found = hashVals[slot];
          break;
        }
        if (hk === -1) break;
        slot = (slot + 1) & hashMask;
      }

      if (found !== -1) {
        prefix = found;
      } else {
        writeCode(prefix, codeSize);

        if (nextCode < 4096) {
          hashKeys[slot] = combined;
          hashVals[slot] = nextCode;
          if (nextCode === maxCodeForSize && codeSize < 12) {
            codeSize++;
            maxCodeForSize <<= 1;
          }
          nextCode++;
        } else {
          writeCode(clearCode, codeSize);
          resetTable();
        }
        prefix = k;
      }
    }

    writeCode(prefix, codeSize);
  }

  writeCode(eoiCode, codeSize);
  if (bitCount > 0) {
    subBlock[subLen++] = bitBuf & 0xff;
    if (subLen === 255) flushSubBlock();
  }
  flushSubBlock();
  outBytes.push(0x00); // LZW block terminator

  const result = new Uint8Array(1 + outBytes.length);
  result[0] = minCodeSize;
  result.set(outBytes, 1);
  return result;
}

/**
 * Encodes one or more RGBA frames of identical width x height into a complete GIF89a binary Uint8Array
 * @param {Array<Uint8ClampedArray>} rgbaFrames
 * @param {number} width
 * @param {number} height
 * @param {number} delayCentiseconds (e.g. 6 = ~16fps, 5 = 20fps)
 */
export function encodeGIF89a(rgbaFrames, width, height, delayCentiseconds = 6) {
  const isAnimated = rgbaFrames.length > 1;
  const quant = buildAdaptivePalette(rgbaFrames);
  const chunks = [];

  const pushBytes = (arr) => chunks.push(arr instanceof Uint8Array ? arr : new Uint8Array(arr));

  // 1. GIF89a Header
  pushBytes([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]); // "GIF89a"

  // 2. Logical Screen Descriptor (7 bytes)
  // Packed: Global Color Table Flag (1) | Color Res (7 -> 111) | Sort (0) | GCT Size (7 -> 2^(7+1) = 256) = 0xF7
  pushBytes([
    width & 0xff, (width >> 8) & 0xff,
    height & 0xff, (height >> 8) & 0xff,
    0xf7,
    0x00,
    0x00
  ]);

  // 3. Global Color Table (256 * 3 = 768 bytes)
  pushBytes(quant.palette);

  // 4. NETSCAPE2.0 Infinite Loop Application Extension (only for multi-frame animated GIFs)
  if (isAnimated) {
    pushBytes([
      0x21, 0xff, 0x0b,
      0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30, // "NETSCAPE2.0"
      0x03, 0x01,
      0x00, 0x00, // Loop count = 0 (infinite)
      0x00
    ]);
  }

  const delay = Math.max(2, Math.min(65535, Math.round(delayCentiseconds)));

  // 5. Write each frame (Graphic Control Extension + Image Descriptor + LZW Image Data)
  for (let f = 0; f < rgbaFrames.length; f++) {
    if (isAnimated) {
      pushBytes([
        0x21, 0xf9, 0x04,
        0x04, // Disposal method = do not dispose, no transparency
        delay & 0xff, (delay >> 8) & 0xff,
        0x00,
        0x00
      ]);
    }

    // Image Descriptor (10 bytes)
    pushBytes([
      0x2c,
      0x00, 0x00, // left
      0x00, 0x00, // top
      width & 0xff, (width >> 8) & 0xff,
      height & 0xff, (height >> 8) & 0xff,
      0x00 // No local color table, non-interlaced
    ]);

    const indices = quantizeFrame(rgbaFrames[f], quant);
    const lzw = lzwCompress(indices);
    pushBytes(lzw);
  }

  // 6. GIF Trailer
  pushBytes([0x3b]);

  // Concatenate chunks into a single Uint8Array
  let totalLen = 0;
  for (const c of chunks) totalLen += c.length;
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/**
 * Convenience wrapper for encoding a single HTMLCanvasElement into a static .gif Uint8Array
 */
export function encodeCanvasToGIF(canvas) {
  const ctx = canvas.getContext('2d');
  const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  return encodeGIF89a([rgba], canvas.width, canvas.height, 0);
}
