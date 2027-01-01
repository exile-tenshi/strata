// Generates a crisp 256x256 PNG app icon (assets/icon.png) with zero external dependencies
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const size = 256;
const raw = Buffer.alloc((size * 4 + 1) * size);

for (let y = 0; y < size; y++) {
  const rowStart = y * (size * 4 + 1);
  raw[rowStart] = 0; // filter type 0
  for (let x = 0; x < size; x++) {
    const nx = (x / size) * 2 - 1;
    const ny = (y / size) * 2 - 1;
    const r = Math.hypot(nx, ny);

    // Rounded dark charcoal app tile
    const ax = Math.abs(nx);
    const ay = Math.abs(ny);
    const corner = Math.hypot(Math.max(0, ax - 0.62), Math.max(0, ay - 0.62));
    const insideTile = corner <= 0.34;

    let R = 0, G = 0, B = 0, A = 0;
    if (insideTile) {
      A = 255;
      // Sleek dark metallic gradient background
      const bg = 24 + (1 - ny) * 14;
      R = bg;
      G = bg + 4;
      B = bg + 12;

      // Glowing 3D PBR Material Sphere in center
      if (r < 0.64) {
        const z = Math.sqrt(Math.max(0, 0.64 * 0.64 - r * r)) / 0.64;
        const lx = -0.45, ly = -0.5, lz = 0.74;
        const dot = Math.max(0, (nx / 0.64) * lx + (ny / 0.64) * ly + z * lz);
        const spec = Math.pow(dot, 12);
        const rim = Math.pow(1 - z, 2.5);

        // Split material bands (brushed cyan metal + warm amber paint accent)
        const stripe = Math.sin((nx - ny) * 4.5) > 0.35;
        const baseR = stripe ? 235 : 52;
        const baseG = stripe ? 162 : 168;
        const baseB = stripe ? 38 : 244;

        R = Math.min(255, Math.round(baseR * (0.28 + 0.72 * dot) + spec * 220 + rim * 40));
        G = Math.min(255, Math.round(baseG * (0.28 + 0.72 * dot) + spec * 220 + rim * 95));
        B = Math.min(255, Math.round(baseB * (0.28 + 0.72 * dot) + spec * 230 + rim * 140));
      } else if (r < 0.69) {
        // Subtle outer ring highlight
        R = 66;
        G = 148;
        B = 220;
      }
    }

    const p = rowStart + 1 + x * 4;
    raw[p] = R;
    raw[p + 1] = G;
    raw[p + 2] = B;
    raw[p + 3] = A;
  }
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(size, 0);
ihdr.writeUInt32BE(size, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw)),
  chunk('IEND', Buffer.alloc(0))
]);

const outDir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon.png'), png);
console.log('Generated assets/icon.png');
