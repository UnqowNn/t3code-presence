// Renders the card artwork as dot-matrix animations, using the shared engine in dotfield.mjs.
//
//   assets/anim/<family>.gif          model mark, neutral motion (fallback large image)
//   assets/anim/<family>-<mood>.gif   model mark moving the way the current phase feels (large image)
//   assets/anim/phase-<mood>.gif      phase badge (small image)
//   assets/anim/duo-<a>-<b>.gif       two threads working in parallel (a, b sorted by name)
//   assets/anim/sub-<parent>-<child>.gif  a thread talking to its subagent
//   assets/<key>.png                  512×512 stills, for Discord "Art Assets" uploads
//   docs/artwork.png                  every still on one sheet (README)
//   docs/moods.png                    every family × mood at Discord size (review)
//
// Pure JavaScript: no browser, canvas or native modules needed.
//
//   node scripts/render-assets.mjs                 everything
//   node scripts/render-assets.mjs --only claude   one family (plus sheets)
//   node scripts/render-assets.mjs --sheet         review sheets only

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import gifenc from "gifenc";
import { BG, DotScene, MOOD_KEYS, PRESETS, badges, duoArt, marks, moods, renderLoop, renderStill, subArt } from "./dotfield.mjs";

const { GIFEncoder, quantize, applyPalette } = gifenc;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const animDir = path.join(root, "assets", "anim");
const stillDir = path.join(root, "assets");

const FRAMES = 40;
const FRAME_MS = 60; // 2.4 s loop
const LOOP_S = (FRAMES * FRAME_MS) / 1000;

/** Discord shows the large image at ~80 px and the badge at ~28 px; render at 2× for HiDPI. */
const LARGE_PX = 160;
const SMALL_PX = 96;
const STILL_PX = 512;

function encodeGif(frames, size) {
  // One shared palette, sampled from every 4th frame, keeps colours stable across the loop.
  const sample = frames.filter((_, i) => i % 4 === 0);
  const joined = new Uint8Array(sample.reduce((n, f) => n + f.length, 0));
  let o = 0;
  for (const f of sample) {
    joined.set(f, o);
    o += f.length;
  }
  // 128 colours: smaller files, and the eye cannot tell at 80 px.
  const palette = quantize(joined, 128);
  const gif = GIFEncoder();
  frames.forEach((rgba, i) => {
    gif.writeFrame(applyPalette(rgba, palette), size, size, i === 0 ? { palette, delay: FRAME_MS, repeat: 0 } : { delay: FRAME_MS });
  });
  gif.finish();
  return gif.bytes();
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function encodePngRect(rgba, w, h) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function writeGif(name, scene, size) {
  const frames = renderLoop(scene, size, FRAMES, LOOP_S);
  const file = path.join(animDir, `${name}.gif`);
  fs.writeFileSync(file, encodeGif(frames, size));
  return Math.round(fs.statSync(file).size / 1024);
}

function writeStill(name, scene, at) {
  fs.writeFileSync(path.join(stillDir, `${name}.png`), encodePngRect(renderStill(scene, STILL_PX, at), STILL_PX, STILL_PX));
}

const markScene = (art, mood, opts) => new DotScene({ kind: "mark", art, mood, opts });
/** Stills are calm: no cursor, light drift, so a frozen frame reads cleanly. */
const CALM = { cursor: 0, flow: 0.3 };
const badgeScene = (art) => new DotScene({ kind: "badge", art });

function buildFamily(key) {
  const art = marks[key];
  const sizes = [`base ${writeGif(key, markScene(art, moods.default), LARGE_PX)}`];
  writeStill(key, markScene(art, moods.default, CALM), 0);
  for (const mood of MOOD_KEYS) sizes.push(`${mood} ${writeGif(`${key}-${mood}`, markScene(art, moods[mood]), LARGE_PX)}`);
  console.log(`  ${key.padEnd(10)} ${sizes.join(" · ")} KB`);
}

function buildBadge(key) {
  const art = badges[key];
  const kb = writeGif(key, badgeScene(art), SMALL_PX);
  writeStill(key, badgeScene(art), art.still ?? 0.15);
  console.log(`  ${key.padEnd(16)} ${kb} KB`);
}

const linkScene = (art, mood) => new DotScene({ kind: "mark", art, mood, opts: PRESETS.duo });

/** Parallel pairs (unordered, so 21) and subagent pairs (ordered, so 36). */
function buildPairs() {
  const keys = Object.keys(marks);
  let n = 0, kb = 0;
  for (let i = 0; i < keys.length; i++) {
    for (let j = i; j < keys.length; j++) {
      const [a, b] = [keys[i], keys[j]].sort();
      kb += writeGif(`duo-${a}-${b}`, linkScene(duoArt(marks[a], marks[b]), moods.parallel), LARGE_PX);
      n++;
    }
  }
  for (const parent of keys) {
    for (const child of keys) {
      kb += writeGif(`sub-${parent}-${child}`, linkScene(subArt(marks[parent], marks[child]), moods.subagent), LARGE_PX);
      n++;
    }
  }
  console.log(`  pairs      ${n} gifs, ${(kb / 1024).toFixed(1)} MB`);
}

/** Lays square RGBA tiles out on a sheet. */
function sheet(tiles, cols, cell, pad) {
  const rows = Math.ceil(tiles.length / cols);
  const w = cols * cell + (cols + 1) * pad;
  const h = rows * cell + (rows + 1) * pad;
  const img = new Uint8Array(w * h * 4);
  for (let p = 0; p < w * h; p++) img.set([...BG, 255], p * 4);
  tiles.forEach((tile, n) => {
    if (!tile) return;
    const ox = pad + (n % cols) * (cell + pad);
    const oy = pad + Math.floor(n / cols) * (cell + pad);
    for (let y = 0; y < cell; y++) img.set(tile.subarray(y * cell * 4, (y + 1) * cell * 4), ((oy + y) * w + ox) * 4);
  });
  return encodePngRect(img, w, h);
}

function sheets() {
  fs.mkdirSync(path.join(root, "docs"), { recursive: true });
  const cell = 256;
  const tiles = [
    ...Object.values(marks).map((a) => renderStill(markScene(a, moods.default, CALM), cell, 0)),
    ...Object.values(badges).map((a) => renderStill(badgeScene(a), cell, a.still ?? 0.15)),
  ];
  fs.writeFileSync(path.join(root, "docs", "artwork.png"), sheet(tiles, 6, cell, 16));
  console.log("  docs/artwork.png");

  // Real Discord size: rows are families, columns are moods (two moments each).
  const small = 80;
  const grid = [];
  for (const art of Object.values(marks)) {
    for (const mood of ["default", ...MOOD_KEYS]) grid.push(renderStill(markScene(art, moods[mood]), small, 0.3));
  }
  for (const art of Object.values(badges)) grid.push(renderStill(badgeScene(art), 28, art.still ?? 0.15));
  // Badges are 28 px; pad them into 80 px tiles.
  const fixed = grid.map((t) => (t.length === small * small * 4 ? t : padTile(t, 28, small)));
  fs.writeFileSync(path.join(root, "docs", "moods.png"), sheet(fixed, 7, small, 10));
  console.log("  docs/moods.png");
}

function padTile(tile, from, to) {
  const out = new Uint8ClampedArray(to * to * 4);
  for (let p = 0; p < to * to; p++) out.set([...BG, 255], p * 4);
  const o = Math.floor((to - from) / 2);
  for (let y = 0; y < from; y++) out.set(tile.subarray(y * from * 4, (y + 1) * from * 4), ((o + y) * to + o) * 4);
  return out;
}

fs.mkdirSync(animDir, { recursive: true });
const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const started = Date.now();
if (!args.includes("--sheet")) {
  for (const key of Object.keys(marks)) if (!only || only === key) buildFamily(key);
  if (!only) for (const key of Object.keys(badges)) buildBadge(key);
  if (!only || only === "pairs") buildPairs();
}
sheets();
console.log(`  done in ${((Date.now() - started) / 1000).toFixed(1)} s`);
