/**
 * Generates the Windows application icon (build/icon.ico + build/icon.png)
 * without any external image tooling, so the installer can be built from a
 * clean checkout on a machine with nothing but Node.js installed.
 *
 * The artwork is drawn procedurally: a deep-blue gradient plate with a white
 * truck silhouette - the same mark the sidebar uses.
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = join(root, 'build');
mkdirSync(buildDir, { recursive: true });

const SIZES = [16, 24, 32, 48, 64, 128, 256];

/* ------------------------------------------------------------ PNG encoder */

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

/** RGBA pixel buffer -> PNG file bytes. */
function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

/* --------------------------------------------------------------- drawing */

function drawIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const s = (value) => (value * size) / 256;

  const put = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    const alpha = a / 255;
    rgba[i] = Math.round(rgba[i] * (1 - alpha) + r * alpha);
    rgba[i + 1] = Math.round(rgba[i + 1] * (1 - alpha) + g * alpha);
    rgba[i + 2] = Math.round(rgba[i + 2] * (1 - alpha) + b * alpha);
    rgba[i + 3] = Math.max(rgba[i + 3], a);
  };

  const rect = (x, y, w, h, r, g, b, a = 255) => {
    for (let yy = Math.round(y); yy < Math.round(y + h); yy += 1) {
      for (let xx = Math.round(x); xx < Math.round(x + w); xx += 1) put(xx, yy, r, g, b, a);
    }
  };

  const disc = (cx, cy, radius, r, g, b, a = 255) => {
    for (let yy = Math.floor(cy - radius); yy <= Math.ceil(cy + radius); yy += 1) {
      for (let xx = Math.floor(cx - radius); xx <= Math.ceil(cx + radius); xx += 1) {
        const distance = Math.hypot(xx - cx, yy - cy);
        if (distance <= radius - 0.5) put(xx, yy, r, g, b, a);
        else if (distance <= radius + 0.5) put(xx, yy, r, g, b, Math.round(a * (radius + 0.5 - distance)));
      }
    }
  };

  // Rounded background plate with a vertical gradient (#0b2545 -> #2563eb).
  const radius = s(52);
  for (let y = 0; y < size; y += 1) {
    const t = y / (size - 1);
    const r = Math.round(11 + (37 - 11) * t);
    const g = Math.round(37 + (99 - 37) * t);
    const b = Math.round(69 + (235 - 69) * t);
    for (let x = 0; x < size; x += 1) {
      const dx = Math.min(x, size - 1 - x);
      const dy = Math.min(y, size - 1 - y);
      let alpha = 255;
      if (dx < radius && dy < radius) {
        const distance = Math.hypot(radius - dx, radius - dy);
        if (distance > radius + 0.5) alpha = 0;
        else if (distance > radius - 0.5) alpha = Math.round(255 * (radius + 0.5 - distance));
      }
      if (alpha > 0) put(x, y, r, g, b, alpha);
    }
  }

  // Truck silhouette in white.
  const W = 255;
  rect(s(46), s(96), s(104), s(64), W, W, W); // cargo box
  rect(s(150), s(118), s(34), s(42), W, W, W); // cabin
  rect(s(156), s(124), s(22), s(18), 37, 99, 235); // windscreen
  rect(s(46), s(160), s(148), s(10), W, W, W); // chassis
  disc(s(80), s(178), s(17), W, W, W); // rear wheel
  disc(s(80), s(178), s(7), 15, 42, 74);
  disc(s(166), s(178), s(17), W, W, W); // front wheel
  disc(s(166), s(178), s(7), 15, 42, 74);
  rect(s(60), s(110), s(76), s(7), 37, 99, 235); // box detail lines
  rect(s(60), s(126), s(76), s(7), 37, 99, 235);

  return encodePng(size, size, rgba);
}

/* ------------------------------------------------------------------- ICO */

function buildIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(entries.length, 4);

  const directory = Buffer.alloc(16 * entries.length);
  let offset = header.length + directory.length;

  entries.forEach((entry, index) => {
    const base = index * 16;
    directory[base] = entry.size >= 256 ? 0 : entry.size;
    directory[base + 1] = entry.size >= 256 ? 0 : entry.size;
    directory[base + 2] = 0;
    directory[base + 3] = 0;
    directory.writeUInt16LE(1, base + 4); // colour planes
    directory.writeUInt16LE(32, base + 6); // bits per pixel
    directory.writeUInt32BE(0, base + 8);
    directory.writeUInt32LE(entry.data.length, base + 8);
    directory.writeUInt32LE(offset, base + 12);
    offset += entry.data.length;
  });

  return Buffer.concat([header, directory, ...entries.map((entry) => entry.data)]);
}

const entries = SIZES.map((size) => ({ size, data: drawIcon(size) }));
writeFileSync(join(buildDir, 'icon.ico'), buildIco(entries));
writeFileSync(join(buildDir, 'icon.png'), entries[entries.length - 1].data);

console.log(`build/icon.ico written (${SIZES.join(', ')} px)`);
console.log('build/icon.png written (256 px)');
