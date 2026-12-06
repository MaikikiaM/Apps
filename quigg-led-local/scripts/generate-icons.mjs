// scripts/generate-icons.mjs
// Genera iconos RGBIC PNG y SVG válidos sin dependencias externas.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, '../public');

if (!fs.existsSync(publicDir)) {
  fs.mkdirSync(publicDir, { recursive: true });
}

const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#050811"/>
    </linearGradient>
    <linearGradient id="rgbic" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#06b6d4"/>
      <stop offset="35%" stop-color="#3b82f6"/>
      <stop offset="70%" stop-color="#a855f7"/>
      <stop offset="100%" stop-color="#ec4899"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#bg)"/>
  <rect x="28" y="28" width="456" height="456" rx="92" fill="none" stroke="url(#rgbic)" stroke-width="10" opacity="0.55"/>
  <rect x="76" y="226" width="360" height="60" rx="30" fill="url(#rgbic)"/>
  <path d="M256 108 L340 144 V212 C340 282 302 342 256 368 C210 342 172 282 172 212 V144 Z" fill="rgba(16,185,129,0.2)" stroke="#10b981" stroke-width="12"/>
</svg>`;

fs.writeFileSync(path.join(publicDir, 'favicon.svg'), svgContent.trim());

function makeCrcTable() {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  return table;
}
const crcTable = makeCrcTable();

function crc32(buf) {
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
}

function createChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const toCrc = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(toCrc), 0);
  return Buffer.concat([lenBuf, toCrc, crcBuf]);
}

function generatePngBuffer(width, height) {
  const rowLength = width * 4 + 1;
  const rawData = Buffer.alloc(rowLength * height);
  const cx = width / 2;
  const cy = height / 2;
  const rMax = width * 0.45;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowLength;
    rawData[rowOffset] = 0;
    for (let x = 0; x < width; x++) {
      const px = rowOffset + 1 + x * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      let r = 7, g = 11, b = 20;

      if (dist >= rMax - width * 0.05 && dist <= rMax) {
        const t = x / width;
        r = Math.round(6 * (1 - t) + 236 * t);
        g = Math.round(182 * (1 - t) + 72 * t);
        b = Math.round(212 * (1 - t) + 153 * t);
      }

      // Barra LED RGBIC horizontal central
      if (x >= width * 0.18 && x <= width * 0.82 && y >= height * 0.44 && y <= height * 0.56) {
        const t = (x - width * 0.18) / (width * 0.64);
        r = Math.round(6 * (1 - t) + 168 * t);
        g = Math.round(182 * (1 - t) + 85 * t);
        b = Math.round(212 * (1 - t) + 247 * t);
      }

      // Escudo verde inferior de privacidad
      if (Math.abs(dx) <= width * 0.12 && y >= height * 0.62 && y <= height * 0.78) {
        r = 16; g = 185; b = 129;
      }

      rawData[px] = r;
      rawData[px + 1] = g;
      rawData[px + 2] = b;
      rawData[px + 3] = 255;
    }
  }

  const compressed = zlib.deflateSync(rawData);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    sig,
    createChunk('IHDR', ihdr),
    createChunk('IDAT', compressed),
    createChunk('IEND', Buffer.alloc(0))
  ]);
}

fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), generatePngBuffer(192, 192));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), generatePngBuffer(512, 512));
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), generatePngBuffer(180, 180));
console.log('✓ Iconos PWA/Android generados en public/');
