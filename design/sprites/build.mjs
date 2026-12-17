// Draws every sprite sheet and GIF from art.mjs. No dependencies. Run: node build.mjs
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import * as A from './art.mjs';

const W = 48, H = 56, GROUND = 54, SCALE = 4;
const out = (name, data) => {
  writeFileSync(new URL(name, import.meta.url), data);
  console.log(`${String(data.length).padStart(6)} B  ${name}`);
};

/* ---------- drawing ---------- */
const blank = (w = W, h = H) => Array.from({ length: h }, () => Array(w).fill('.'));
const flip = (g) => {
  const w = Math.max(...g.map((r) => r.length));
  return g.map((r) => [...r.padEnd(w, '.')].reverse().join(''));
};
function stamp(canvas, grid, x, y) {
  grid.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch !== '.' && canvas[y + j]?.[x + i] !== undefined) canvas[y + j][x + i] = ch;
  }));
}
// Left part plus its mirror image inside a box that is `width` wide.
function pair(canvas, grid, x, y, boxX, width, right = flip(grid)) {
  const w = Math.max(...grid.map((r) => r.length));
  stamp(canvas, grid, boxX + x, y);
  stamp(canvas, right, boxX + width - x - w, y);
}

/*
 * One frame. All numbers are pixels, positive is down.
 * lift: whole animal off the ground, sit: body lowered, nod: head lowered,
 * tilt: head moved sideways, hop: hat bounce, legs: feet pulled up while in the air.
 */
function draw(kind, f) {
  const p = { eyes: 'open', mouth: 'calm', arms: 'down', ears: 'up', lift: 0, sit: 0, nod: 0, tilt: 0, hop: 0, legs: 0, swing: 0, ...f };
  const c = blank();
  const bodyY = GROUND - 14 - p.lift + p.sit;
  const headX = 8 + p.tilt;
  const headY = GROUND - 36 - p.lift + p.sit + p.nod;

  const tail = A.tails[kind];
  if (tail) stamp(c, tail.frames[p.swing], tail.at[0], bodyY + tail.at[1]);
  pair(c, A.feet[kind], kind === 'penguin' ? 1 : 2, GROUND - 4 - p.lift - p.legs, 13, 22);
  stamp(c, A.bodies[kind], 13, bodyY);
  if (p.arms === 'down') pair(c, A.arms[kind].down, -2, bodyY + 2, 13, 22);
  stamp(c, A.scarf, 11, headY + 21 - Math.min(p.nod, 1));
  stamp(c, A.scarfEnd[p.swing], 14, headY + 25 - Math.min(p.nod, 2));
  if (kind === 'reindeer') pair(c, A.antler.left, A.antler.at[0], headY + A.antler.at[1], headX, 32);
  stamp(c, A.heads[kind], headX, headY);
  const ear = A.ears[kind]?.[p.ears], earsOnTop = A.ears[kind]?.onTop;
  const drawEars = () => ear && pair(c, ear.left, ear.at[0], headY + ear.at[1], headX, 32);
  if (!earsOnTop) drawEars();

  const blushAt = kind === 'reindeer' ? 4 : 2;
  pair(c, A.blush, blushAt, headY + 16, headX, 32);
  const eyeIn = 5;
  if (p.eyes === 'sad') pair(c, A.eyes.sadLeft, eyeIn, headY + 7, headX, 32, A.eyes.sadRight);
  else pair(c, A.eyes[p.eyes], eyeIn, headY + 10, headX, 32, A.eyes[p.eyes]);
  const m = A.mouths[kind];
  stamp(c, m[p.mouth], headX + m.at[0], headY + m.at[1]);

  const hat = A.hats[kind];
  stamp(c, hat.art, headX + hat.at[0], headY + hat.at[1] - p.hop);
  if (earsOnTop) drawEars();
  if (p.arms !== 'down') {
    pair(c, A.arms[kind][p.arms], p.arms === 'up' ? -9 : -8, bodyY + (p.arms === 'up' ? -6 : 0), 13, 22);
  }
  for (const [x, y] of p.tears ?? []) stamp(c, A.tear, headX + x, headY + y);
  for (const [size, x, y] of p.zeds ?? []) stamp(c, A.zed[size], x, y);
  for (const [x, y] of p.sparks ?? []) stamp(c, A.spark, x, y);
  return c;
}

/* ---------- animations: one sheet row each, up to 8 frames ---------- */
const moods = {
  idle: { ms: 220, frames: [
    {}, {}, { nod: 1 }, { nod: 1, swing: 1 }, { nod: 1, swing: 1, eyes: 'shut' }, { swing: 1 }, { eyes: 'left' }, { eyes: 'right' }] },
  excited: { ms: 100, frames: [
    { eyes: 'happy', mouth: 'open', arms: 'up', sparks: [[1, 12], [42, 8]] },
    { eyes: 'happy', mouth: 'open', arms: 'out', nod: 2, sit: 1 },
    { eyes: 'happy', mouth: 'open', arms: 'out', lift: 2, hop: 0, swing: 1 },
    { eyes: 'happy', mouth: 'open', arms: 'up', lift: 5, hop: 1, legs: 1, swing: 1, sparks: [[0, 18], [43, 14]] },
    { eyes: 'happy', mouth: 'open', arms: 'up', lift: 6, hop: 1, legs: 1, swing: 1, sparks: [[0, 15], [43, 11]] },
    { eyes: 'happy', mouth: 'open', arms: 'up', lift: 4, hop: 2, swing: 1 },
    { eyes: 'happy', mouth: 'open', arms: 'out', lift: 1, hop: 1 },
    { eyes: 'happy', mouth: 'open', arms: 'out', nod: 2, sit: 1 }] },
  sleepy: { ms: 420, frames: [
    { eyes: 'shut', mouth: 'small', nod: 2, zeds: [[0, 41, 14]] },
    { eyes: 'shut', mouth: 'small', nod: 3, zeds: [[0, 41, 12], [1, 40, 2]] },
    { eyes: 'shut', mouth: 'small', nod: 4, zeds: [[1, 39, 2]] },
    { eyes: 'shut', mouth: 'small', nod: 4, zeds: [[1, 40, 0]] },
    { eyes: 'shut', mouth: 'small', nod: 3 },
    { eyes: 'half', mouth: 'small', nod: 2 }] },
  sad: { ms: 320, frames: [
    { eyes: 'sad', mouth: 'sad', ears: 'down', nod: 2 },
    { eyes: 'sad', mouth: 'sad', ears: 'down', nod: 2, tears: [[6, 15]] },
    { eyes: 'sad', mouth: 'sad', ears: 'down', nod: 3, tears: [[6, 17]] },
    { eyes: 'sad', mouth: 'sad', ears: 'down', nod: 3, tears: [[5, 19]] },
    { eyes: 'shut', mouth: 'sad', ears: 'down', nod: 3 },
    { eyes: 'sad', mouth: 'sad', ears: 'down', nod: 2 }] },
};

/* ---------- PNG, indexed colour ---------- */
const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc = (buf) => (buf.reduce((c, b) => crcTable[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const end = Buffer.alloc(8);
  end.writeUInt32BE(crc(body), 0);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  return Buffer.concat([len, body, end.subarray(0, 4)]);
};
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// Colour 0 is transparent. Only the colours in use are kept.
function indexed(canvases, palette) {
  const keys = [...new Set(canvases.flat(2))].filter((k) => k !== '.').sort();
  const missing = keys.filter((k) => !palette[k]);
  if (missing.length) throw new Error(`No colour for: ${missing.join(' ')}`);
  const index = new Map([['.', 0], ...keys.map((k, i) => [k, i + 1])]);
  return { colours: [[0, 0, 0], ...keys.map((k) => hex(palette[k]))], pixels: canvases.map((c) => c.map((r) => r.map((k) => index.get(k)))) };
}
function png(canvas, palette) {
  const { colours, pixels: [rows] } = indexed([canvas], palette);
  const bits = colours.length > 16 ? 8 : 4;
  const head = Buffer.alloc(13);
  head.writeUInt32BE(canvas[0].length, 0);
  head.writeUInt32BE(canvas.length, 4);
  head.set([bits, 3, 0, 0, 0], 8);
  const pack = (r) => (bits === 8 ? r : Array.from({ length: Math.ceil(r.length / 2) }, (_, i) => (r[2 * i] << 4) | (r[2 * i + 1] ?? 0)));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('PLTE', Buffer.from(colours.flat())),
    chunk('tRNS', Buffer.from([0])), chunk('IDAT', deflateSync(Buffer.from(rows.flatMap((r) => [0, ...pack(r)])), { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---------- GIF ---------- */
function lzw(pixels, size) {
  const bytes = [size], clear = 1 << size, end = clear + 1;
  let data = [], acc = 0, n = 0, width = size + 1, next = end + 1, table = new Map();
  const put = (code) => {
    acc |= code << n; n += width;
    while (n >= 8) { data.push(acc & 255); acc >>= 8; n -= 8; }
  };
  put(clear);
  let prev = pixels[0];
  for (const k of pixels.slice(1)) {
    const key = prev * 4096 + k;
    if (table.has(key)) { prev = table.get(key); continue; }
    put(prev);
    if (next < 4096) {
      table.set(key, next);
      if (next++ === 1 << width && width < 12) width++;
    } else {
      put(clear); table = new Map(); next = end + 1; width = size + 1;
    }
    prev = k;
  }
  put(prev); put(end);
  if (n) data.push(acc & 255);
  for (let i = 0; i < data.length; i += 255) bytes.push(Math.min(255, data.length - i), ...data.slice(i, i + 255));
  return [...bytes, 0];
}
const u16 = (n) => [n & 255, n >> 8];
function gif(canvases, palette, ms) {
  const { colours, pixels } = indexed(canvases, palette);
  const size = Math.max(2, Math.ceil(Math.log2(colours.length)));
  while (colours.length < 1 << size) colours.push([0, 0, 0]);
  const w = canvases[0][0].length * SCALE, h = canvases[0].length * SCALE;
  const bytes = [...Buffer.from('GIF89a'), ...u16(w), ...u16(h), 0xf0 | (size - 1), 0, 0, ...colours.flat(),
    0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0];
  for (const rows of pixels) {
    const big = rows.flatMap((r) => Array(SCALE).fill(r.flatMap((v) => Array(SCALE).fill(v))).flat());
    bytes.push(0x21, 0xf9, 4, 0x09, ...u16(Math.round(ms / 10)), 0, 0, 0x2c, 0, 0, 0, 0, ...u16(w), ...u16(h), 0, ...lzw(big, size));
  }
  return Buffer.from([...bytes, 0x3b]);
}

/* ---------- write files ---------- */
const COLS = 8;
for (const kind of Object.keys(A.heads)) {
  const sheet = blank(W * COLS, H * Object.keys(moods).length);
  Object.entries(moods).forEach(([mood, { ms, frames }], row) => {
    const drawn = frames.map((f) => draw(kind, f));
    drawn.forEach((c, i) => stamp(sheet, c.map((r) => r.join('')), i * W, row * H));
    out(`${kind}-${mood}.gif`, gif(drawn, A.palettes[kind], ms));
  });
  out(`${kind}.png`, png(sheet, A.palettes[kind]));
}
const props = blank(24 * Object.keys(A.props).length, 24);
Object.values(A.props).forEach((g, i) => stamp(props, g, i * 24, 24 - g.length));
out('props.png', png(props, A.propPalette));
const tile = blank(A.ground[0].length, A.ground.length);
stamp(tile, A.ground, 0, 0);
out('ground.png', png(tile, A.propPalette));
const snow = blank(64, 64);
for (const [x, y, size] of A.flakes) stamp(snow, Array(size).fill('w'.repeat(size)), x, y);
out('flakes.png', png(snow, A.propPalette));
