#!/usr/bin/env node
/**
 * Generates every app icon / splash asset from one vector description, with
 * no dependencies (Node's zlib for PNG encoding, 4x4 supersampled shapes).
 *
 *   node scripts/generate-icons.mjs
 *
 * Mark: a teal load trace ending in the live dot, on IEMAS graphite. Flat, no
 * gradients or glow, readable at 29 px.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets', 'images');

const GRAPHITE = [0x16, 0x16, 0x18];
const TEAL = [0x34, 0xd3, 0x99];
const WHITE = [0xff, 0xff, 0xff];

// Trace in a 0..1 box: idle night load, morning shift, lunch dip, afternoon, now.
const TRACE = [
  [0.0, 0.78],
  [0.2, 0.78],
  [0.3, 0.3],
  [0.48, 0.3],
  [0.55, 0.52],
  [0.62, 0.52],
  [0.7, 0.22],
  [0.86, 0.22],
];
const DOT = [0.86, 0.22];

function crc32(buf) {
  let c;
  const table = (crc32.t ??= Array.from({ length: 256 }, (_, n) => {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  }));
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function png(size, rgba) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * @param size   output px
 * @param box    [x, y, w] of the mark inside the canvas, as fractions
 * @param bg     background colour or null for transparent
 * @param ink    colour of the mark
 */
function render(size, { box, bg, ink, stroke = 0.075, ring = true }) {
  const [bx, by, bw] = box;
  const pts = TRACE.map(([x, y]) => [bx + x * bw, by + y * bw]);
  const dot = [bx + DOT[0] * bw, by + DOT[1] * bw];
  const half = (stroke * bw) / 2;
  const rCore = 0.085 * bw;
  const rRing = 0.15 * bw;
  const S = 4;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let inkCov = 0;
      let ringCov = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const px = (x + (sx + 0.5) / S) / size;
          const py = (y + (sy + 0.5) / S) / size;
          const dDot = Math.hypot(px - dot[0], py - dot[1]);
          let onInk = dDot <= rCore;
          if (!onInk) {
            for (let i = 0; i < pts.length - 1 && !onInk; i++)
              onInk = distToSegment(px, py, pts[i], pts[i + 1]) <= half;
          }
          if (onInk) inkCov++;
          else if (ring && dDot <= rRing) ringCov++;
        }
      }
      const n = S * S;
      const a = inkCov / n;
      const r = (ringCov / n) * 0.28; // faint ring, as LiveDot in the app
      const o = (y * size + x) * 4;
      const base = bg ?? [0, 0, 0];
      const baseA = bg ? 1 : 0;
      // composite: base, then ring (ink at 28%), then ink
      let cr = base[0],
        cg = base[1],
        cb = base[2],
        ca = baseA;
      for (const [alpha] of [[r], [a]]) {
        if (!alpha) continue;
        const outA = alpha + ca * (1 - alpha);
        cr = (ink[0] * alpha + cr * ca * (1 - alpha)) / outA;
        cg = (ink[1] * alpha + cg * ca * (1 - alpha)) / outA;
        cb = (ink[2] * alpha + cb * ca * (1 - alpha)) / outA;
        ca = outA;
      }
      buf[o] = Math.round(cr);
      buf[o + 1] = Math.round(cg);
      buf[o + 2] = Math.round(cb);
      buf[o + 3] = Math.round(ca * 255);
    }
  }
  return png(size, buf);
}

function solid(size, rgb) {
  const buf = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) buf.set([...rgb, 255], i * 4);
  return png(size, buf);
}

mkdirSync(OUT, { recursive: true });
const write = (name, data) => {
  writeFileSync(join(OUT, name), data);
  console.log(`wrote assets/images/${name} (${(data.length / 1024).toFixed(1)} KB)`);
};

// iOS / store icon: full bleed graphite; the OS applies the corner mask.
write('icon.png', render(1024, { box: [0.17, 0.2, 0.66], bg: GRAPHITE, ink: TEAL }));
// Android adaptive: the mark must sit inside the central 66% safe zone.
write('android-icon-foreground.png', render(512, { box: [0.27, 0.29, 0.46], bg: null, ink: TEAL }));
write('android-icon-background.png', solid(512, GRAPHITE));
write('android-icon-monochrome.png', render(512, { box: [0.27, 0.29, 0.46], bg: null, ink: WHITE, ring: false }));
// Splash: mark on transparent; splash background colour is set in app.config.
write('splash-icon.png', render(512, { box: [0.1, 0.12, 0.8], bg: null, ink: TEAL }));
write('favicon.png', render(48, { box: [0.12, 0.16, 0.76], bg: GRAPHITE, ink: TEAL, stroke: 0.1, ring: false }));
