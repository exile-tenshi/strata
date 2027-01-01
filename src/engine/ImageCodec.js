import * as THREE from 'three';
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';
import { TIFFLoader } from 'three/examples/jsm/loaders/TIFFLoader.js';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EXRExporter } from 'three/examples/jsm/exporters/EXRExporter.js';
import { encodeCanvasToGIF } from './GifEncoder.js';

/**
 * Universal Image & HDRI Decoder (supports PNG, JPG, WEBP, BMP, SVG, TGA, TIF/TIFF, EXR, HDR)
 * Returns { canvas, width, height, hdrTexture? }
 */
export async function decodeImageFile(name, ext, arrayBuffer) {
  const lower = ext.toLowerCase();

  // Helper: convert THREE DataTexture (Float/HalfFloat/Uint8) to a tone-mapped 2D Canvas
  const dataTextureToCanvas = (tex, isHDR = false) => {
    const { width, height, data } = tex.image;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(width, height);
    const out = img.data;
    const flipY = tex.flipY;

    const isFloat = data instanceof Float32Array;
    const isUint16 = data instanceof Uint16Array;

    const halfToFloat = (h) => {
      const s = (h & 0x8000) >> 15;
      const e = (h & 0x7c00) >> 10;
      const f = h & 0x03ff;
      if (e === 0) return (s ? -1 : 1) * Math.pow(2, -14) * (f / 1024);
      if (e === 31) return f ? NaN : (s ? -Infinity : Infinity);
      return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + f / 1024);
    };

    const toneMap = (v) => {
      if (!isHDR) return Math.max(0, Math.min(255, Math.round(v * 255)));
      // Reinhard + gamma 2.2 preview for HDR/EXR
      const mapped = v / (1 + Math.max(0, v));
      return Math.max(0, Math.min(255, Math.round(Math.pow(Math.max(0, mapped), 1 / 2.2) * 255)));
    };

    const channels = Math.round(data.length / (width * height));

    for (let y = 0; y < height; y++) {
      const srcY = flipY ? height - 1 - y : y;
      for (let x = 0; x < width; x++) {
        const dstIdx = (y * width + x) * 4;
        const srcIdx = (srcY * width + x) * channels;
        if (isFloat) {
          out[dstIdx] = toneMap(data[srcIdx]);
          out[dstIdx + 1] = toneMap(channels > 1 ? data[srcIdx + 1] : data[srcIdx]);
          out[dstIdx + 2] = toneMap(channels > 2 ? data[srcIdx + 2] : data[srcIdx]);
          out[dstIdx + 3] = channels > 3 ? Math.max(0, Math.min(255, Math.round(data[srcIdx + 3] * 255))) : 255;
        } else if (isUint16) {
          const r = halfToFloat(data[srcIdx]);
          const g = channels > 1 ? halfToFloat(data[srcIdx + 1]) : r;
          const b = channels > 2 ? halfToFloat(data[srcIdx + 2]) : r;
          const a = channels > 3 ? halfToFloat(data[srcIdx + 3]) : 1;
          out[dstIdx] = toneMap(r);
          out[dstIdx + 1] = toneMap(g);
          out[dstIdx + 2] = toneMap(b);
          out[dstIdx + 3] = Math.max(0, Math.min(255, Math.round(a * 255)));
        } else {
          out[dstIdx] = data[srcIdx];
          out[dstIdx + 1] = channels > 1 ? data[srcIdx + 1] : data[srcIdx];
          out[dstIdx + 2] = channels > 2 ? data[srcIdx + 2] : data[srcIdx];
          out[dstIdx + 3] = channels > 3 ? data[srcIdx + 3] : 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  };

  if (lower === '.tga') {
    const loader = new TGALoader();
    const parsed = loader.parse(arrayBuffer);
    const tex = new THREE.DataTexture(parsed.data, parsed.width, parsed.height, THREE.RGBAFormat);
    tex.flipY = true;
    const canvas = dataTextureToCanvas(tex, false);
    return { name, canvas, width: canvas.width, height: canvas.height, hdrTexture: null };
  }

  if (lower === '.tif' || lower === '.tiff') {
    const loader = new TIFFLoader();
    const parsed = loader.parse(arrayBuffer);
    const tex = new THREE.DataTexture(parsed.data, parsed.width, parsed.height, THREE.RGBAFormat);
    tex.flipY = false;
    const canvas = dataTextureToCanvas(tex, false);
    return { name, canvas, width: canvas.width, height: canvas.height, hdrTexture: null };
  }

  if (lower === '.exr') {
    const loader = new EXRLoader();
    loader.setDataType(THREE.FloatType);
    const parsed = loader.parse(arrayBuffer);
    const tex = new THREE.DataTexture(
      parsed.data,
      parsed.width,
      parsed.height,
      parsed.format || THREE.RGBAFormat,
      parsed.type || THREE.FloatType
    );
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.needsUpdate = true;
    const canvas = dataTextureToCanvas(tex, true);
    return { name, canvas, width: canvas.width, height: canvas.height, hdrTexture: tex };
  }

  if (lower === '.hdr') {
    const loader = new RGBELoader();
    loader.setDataType(THREE.FloatType);
    const parsed = loader.parse(arrayBuffer);
    const tex = new THREE.DataTexture(
      parsed.data,
      parsed.width,
      parsed.height,
      THREE.RGBAFormat,
      THREE.FloatType
    );
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.needsUpdate = true;
    const canvas = dataTextureToCanvas(tex, true);
    return { name, canvas, width: canvas.width, height: canvas.height, hdrTexture: tex };
  }

  // Standard web raster / animated / vector formats: PNG, JPG, JPEG, WEBP, BMP, GIF, SVG
  const mimeMap = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml'
  };
  const mime = mimeMap[lower] || 'image/png';

  // Extract frame count & frames if animated GIF using WebCodecs ImageDecoder when available
  let gifFrames = null;
  if (lower === '.gif' && typeof window !== 'undefined' && typeof window.ImageDecoder === 'function') {
    try {
      const decoder = new window.ImageDecoder({ data: arrayBuffer.slice(0), type: 'image/gif' });
      await decoder.tracks.ready;
      const track = decoder.tracks.selectedTrack;
      const frameCount = track ? track.frameCount : 1;
      if (frameCount > 1) {
        const cap = Math.min(frameCount, 64);
        gifFrames = [];
        for (let i = 0; i < cap; i++) {
          const { image } = await decoder.decode({ frameIndex: i });
          const fc = document.createElement('canvas');
          fc.width = image.displayWidth;
          fc.height = image.displayHeight;
          fc.getContext('2d').drawImage(image, 0, 0);
          image.close();
          gifFrames.push(fc);
        }
        decoder.close();
        return {
          name,
          canvas: gifFrames[0],
          width: gifFrames[0].width,
          height: gifFrames[0].height,
          hdrTexture: null,
          frames: gifFrames,
          frameCount
        };
      }
      decoder.close();
    } catch {
      // Fallback gracefully to standard Image decode below
    }
  }

  const blob = new Blob([arrayBuffer], { type: mime });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Failed to decode image "${name}"`));
      el.src = url;
    });
    const w = img.naturalWidth || 512;
    const h = img.naturalHeight || 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    return { name, canvas, width: w, height: h, hdrTexture: null, frames: gifFrames, frameCount: 1 };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Resizes a canvas cleanly to targetSize x targetSize if needed
 */
export function resizeCanvasTo(srcCanvas, targetSize) {
  if (srcCanvas.width === targetSize && srcCanvas.height === targetSize) {
    return srcCanvas;
  }
  const c = document.createElement('canvas');
  c.width = targetSize;
  c.height = targetSize;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(srcCanvas, 0, 0, targetSize, targetSize);
  return c;
}

/**
 * Encodes Canvas ImageData into spec-compliant 32-bit uncompressed Truevision TGA (.tga)
 */
export function encodeTGA(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  const rgba = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const header = new Uint8Array(18);
  header[2] = 2; // Uncompressed True-Color image
  header[12] = w & 0xff;
  header[13] = (w >> 8) & 0xff;
  header[14] = h & 0xff;
  header[15] = (h >> 8) & 0xff;
  header[16] = 32; // 32 bpp (BGRA)
  header[17] = 0x28; // top-left origin (bit 5) + 8 alpha bits

  const body = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    body[p] = rgba[p + 2];     // B
    body[p + 1] = rgba[p + 1]; // G
    body[p + 2] = rgba[p];     // R
    body[p + 3] = rgba[p + 3]; // A
  }

  const out = new Uint8Array(header.length + body.length);
  out.set(header, 0);
  out.set(body, header.length);
  return out;
}

/**
 * Encodes Canvas ImageData into spec-compliant 24-bit Windows BMP (.bmp)
 */
export function encodeBMP(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  const rgba = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const rowStride = (w * 3 + 3) & ~3;
  const pixelSize = rowStride * h;
  const fileSize = 54 + pixelSize;
  const buf = new ArrayBuffer(fileSize);
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);

  // BITMAPFILEHEADER
  u8[0] = 0x42; // 'B'
  u8[1] = 0x4d; // 'M'
  dv.setUint32(2, fileSize, true);
  dv.setUint32(10, 54, true);

  // BITMAPINFOHEADER
  dv.setUint32(14, 40, true);
  dv.setInt32(18, w, true);
  dv.setInt32(22, h, true); // positive = bottom-up
  dv.setUint16(26, 1, true);
  dv.setUint16(28, 24, true);
  dv.setUint32(34, pixelSize, true);

  let offset = 54;
  for (let y = h - 1; y >= 0; y--) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      u8[offset++] = rgba[idx + 2]; // B
      u8[offset++] = rgba[idx + 1]; // G
      u8[offset++] = rgba[idx];     // R
    }
    while ((offset - 54) % rowStride !== 0) {
      u8[offset++] = 0;
    }
  }
  return u8;
}

/**
 * Encodes Canvas ImageData into spec-compliant uncompressed baseline 24-bit RGB TIFF (.tif)
 */
export function encodeTIFF(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  const rgba = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const pixelBytes = w * h * 3;
  const numTags = 11;
  const ifdOffset = 8;
  const ifdSize = 2 + numTags * 12 + 4;
  const extraOffset = ifdOffset + ifdSize; // BitsPerSample (6 bytes) + XRes (8) + YRes (8) = 22 bytes
  const pixelOffset = extraOffset + 24;
  const totalSize = pixelOffset + pixelBytes;

  const buf = new ArrayBuffer(totalSize);
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);

  // Little-endian TIFF header "II", magic 42
  u8[0] = 0x49;
  u8[1] = 0x49;
  dv.setUint16(2, 42, true);
  dv.setUint32(4, ifdOffset, true);

  let pos = ifdOffset;
  dv.setUint16(pos, numTags, true);
  pos += 2;

  const writeTag = (tag, type, count, value) => {
    dv.setUint16(pos, tag, true);
    dv.setUint16(pos + 2, type, true);
    dv.setUint32(pos + 4, count, true);
    dv.setUint32(pos + 8, value, true);
    pos += 12;
  };

  // Extra data layout
  const bpsOffset = extraOffset;
  dv.setUint16(bpsOffset, 8, true);
  dv.setUint16(bpsOffset + 2, 8, true);
  dv.setUint16(bpsOffset + 4, 8, true);

  const xResOffset = extraOffset + 8;
  dv.setUint32(xResOffset, 72, true);
  dv.setUint32(xResOffset + 4, 1, true);

  const yResOffset = extraOffset + 16;
  dv.setUint32(yResOffset, 72, true);
  dv.setUint32(yResOffset + 4, 1, true);

  writeTag(256, 4, 1, w);              // ImageWidth
  writeTag(257, 4, 1, h);              // ImageLength
  writeTag(258, 3, 3, bpsOffset);      // BitsPerSample (8, 8, 8)
  writeTag(259, 3, 1, 1);              // Compression = None
  writeTag(262, 3, 1, 2);              // PhotometricInterpretation = RGB
  writeTag(273, 4, 1, pixelOffset);    // StripOffsets
  writeTag(277, 3, 1, 3);              // SamplesPerPixel = 3
  writeTag(278, 4, 1, h);              // RowsPerStrip
  writeTag(279, 4, 1, pixelBytes);     // StripByteCounts
  writeTag(282, 5, 1, xResOffset);     // XResolution
  writeTag(283, 5, 1, yResOffset);     // YResolution
  dv.setUint32(pos, 0, true);          // Next IFD = 0

  let dst = pixelOffset;
  for (let i = 0; i < w * h; i++) {
    const s = i * 4;
    u8[dst++] = rgba[s];
    u8[dst++] = rgba[s + 1];
    u8[dst++] = rgba[s + 2];
  }
  return u8;
}

/**
 * Encodes Canvas into OpenEXR (.exr) using Three.js EXRExporter
 */
export async function encodeEXR(canvas, isLinear = true) {
  const w = canvas.width;
  const h = canvas.height;
  const rgba = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const floats = new Float32Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    // OpenEXR expects bottom-up scanlines in Three's DataTexture
    const srcRow = (h - 1 - y) * w;
    const dstRow = y * w;
    for (let x = 0; x < w; x++) {
      const s = (srcRow + x) * 4;
      const d = (dstRow + x) * 4;
      const r = rgba[s] / 255;
      const g = rgba[s + 1] / 255;
      const b = rgba[s + 2] / 255;
      const a = rgba[s + 3] / 255;
      // Convert sRGB color channels to linear float for EXR if not already linear
      floats[d] = isLinear ? r : Math.pow(r, 2.2);
      floats[d + 1] = isLinear ? g : Math.pow(g, 2.2);
      floats[d + 2] = isLinear ? b : Math.pow(b, 2.2);
      floats[d + 3] = a;
    }
  }

  const dataTex = new THREE.DataTexture(floats, w, h, THREE.RGBAFormat, THREE.FloatType);
  const exporter = new EXRExporter();
  const result = await exporter.parse(dataTex, { type: THREE.FloatType });
  dataTex.dispose();
  return result instanceof Uint8Array ? result : new Uint8Array(result);
}

/**
 * Convert Uint8Array cleanly to base64 without call-stack overflow
 */
export function uint8ToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Encodes any Canvas into the requested format: 'png' | 'jpg' | 'webp' | 'tga' | 'bmp' | 'tif' | 'exr'
 * Returns { ext, base64, mime }
 */
export async function encodeCanvasToFormat(canvas, format = 'png', isLinear = false) {
  const fmt = format.toLowerCase();

  if (fmt === 'png') {
    const dataUrl = canvas.toDataURL('image/png');
    return { ext: 'png', base64: dataUrl.split(',')[1], mime: 'image/png' };
  }
  if (fmt === 'jpg' || fmt === 'jpeg') {
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    return { ext: 'jpg', base64: dataUrl.split(',')[1], mime: 'image/jpeg' };
  }
  if (fmt === 'webp') {
    const dataUrl = canvas.toDataURL('image/webp', 0.95);
    return { ext: 'webp', base64: dataUrl.split(',')[1], mime: 'image/webp' };
  }
  if (fmt === 'tga') {
    const bytes = encodeTGA(canvas);
    return { ext: 'tga', base64: uint8ToBase64(bytes), mime: 'image/x-tga' };
  }
  if (fmt === 'bmp') {
    const bytes = encodeBMP(canvas);
    return { ext: 'bmp', base64: uint8ToBase64(bytes), mime: 'image/bmp' };
  }
  if (fmt === 'tif' || fmt === 'tiff') {
    const bytes = encodeTIFF(canvas);
    return { ext: 'tif', base64: uint8ToBase64(bytes), mime: 'image/tiff' };
  }
  if (fmt === 'exr') {
    const bytes = await encodeEXR(canvas, isLinear);
    return { ext: 'exr', base64: uint8ToBase64(bytes), mime: 'image/x-exr' };
  }
  if (fmt === 'gif') {
    const bytes = encodeCanvasToGIF(canvas);
    return { ext: 'gif', base64: uint8ToBase64(bytes), mime: 'image/gif' };
  }

  const fallback = canvas.toDataURL('image/png');
  return { ext: 'png', base64: fallback.split(',')[1], mime: 'image/png' };
}
