// Renders the card artwork as dot-matrix animations.
//
//   assets/anim/<key>.gif  looping animations (served via `assetBaseUrl`, Discord plays them)
//   assets/<key>.png       512×512 still of the same artwork (for Discord "Art Assets" upload)
//
// Every image is a grid of dots. Each dot's size and colour come from a field function
// f(u, v, t) ∈ [0, 1]: a shape (the model family's mark, or the phase motif) modulated by
// travelling waves. t runs over one full period, so every animation loops seamlessly.
// Pure JavaScript: no browser, canvas or native modules needed.
//
//   node scripts/render-assets.mjs

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import gifenc from "gifenc";

const { GIFEncoder, quantize, applyPalette } = gifenc;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const animDir = path.join(root, "assets", "anim");
const stillDir = path.join(root, "assets");

const TAU = Math.PI * 2;
const FRAMES = 48;
const FRAME_MS = 50; // 2.4 s loop

// ── tiny math kit ──────────────────────────────────────────────────────────
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
/** Soft inside-ness from a signed distance (negative inside). */
const fill = (d, w = 0.06) => 1 - smooth(-w, w, d);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mixRgb = (a, b, t) => a.map((c, i) => mix(c, b[i], t));
const rot = (u, v, a) => [u * Math.cos(a) - v * Math.sin(a), u * Math.sin(a) + v * Math.cos(a)];
const hash = (i, j) => {
  const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Distance to a segment minus half its width (a capsule). */
function sdCapsule(px, py, ax, ay, bx, by, r) {
  const pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay));
  return Math.hypot(pax - bax * h, pay - bay * h) - r;
}

/** Signed distance to a polygon (Inigo Quilez). */
function sdPolygon(px, py, pts) {
  let d = (px - pts[0][0]) ** 2 + (py - pts[0][1]) ** 2;
  let s = 1;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [vix, viy] = pts[i], [vjx, vjy] = pts[j];
    const ex = vjx - vix, ey = vjy - viy, wx = px - vix, wy = py - viy;
    const h = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey));
    d = Math.min(d, (wx - ex * h) ** 2 + (wy - ey * h) ** 2);
    const c1 = py >= viy, c2 = py < vjy, c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
}

const union = (...ds) => Math.min(...ds);

/** A diagonal sheen that sweeps across the grid once per loop. */
const sheen = (u, v, t, k = 1.6) => 0.72 + 0.28 * Math.sin(k * (u - v) * 1.9 - t);

/** Faint, twinkling background dots so the grid reads as a grid. */
const ambient = (i, j, t, base = 0.07) => base + 0.06 * (0.5 + 0.5 * Math.sin(hash(i, j) * TAU + t));

// ── artwork definitions ────────────────────────────────────────────────────
// u, v ∈ [-1, 1], v points up. Return { f, color? } or a number.

const BG = hex("#0d0f15");
const DIM = hex("#262b39");

const families = {
  t3code: {
    accent: hex("#8b96ff"),
    field(u, v, t) {
      // Blocky "T3", dot-matrix style.
      const r = 0.11;
      const T = union(sdCapsule(u, v, -0.78, 0.42, -0.12, 0.42, r), sdCapsule(u, v, -0.45, 0.42, -0.45, -0.46, r));
      const three = union(
        sdCapsule(u, v, 0.12, 0.42, 0.72, 0.42, r),
        sdCapsule(u, v, 0.3, -0.02, 0.72, -0.02, r),
        sdCapsule(u, v, 0.12, -0.46, 0.72, -0.46, r),
        sdCapsule(u, v, 0.72, 0.42, 0.72, -0.46, r),
      );
      const underline = sdCapsule(u, v, -0.78 + 0.08 * Math.sin(t), -0.74, 0.72 + 0.08 * Math.sin(t), -0.74, 0.035);
      return fill(union(T, three, underline), 0.07) * sheen(u, v, t);
    },
  },

  claude: {
    accent: hex("#f0936b"),
    field(u, v, t) {
      // Sunburst with 12 alternating rays, turning one ray-pair per loop and breathing.
      const breathe = 1 + 0.05 * Math.sin(t);
      const rho = Math.hypot(u, v) / breathe;
      const th = Math.atan2(v, u) + t / 6;
      const spike = Math.pow(0.5 + 0.5 * Math.cos(12 * th), 4);
      const R = 0.27 + spike * (0.56 + 0.14 * Math.cos(6 * th));
      return fill(rho - R, 0.07) * sheen(u, v, t);
    },
  },

  openai: {
    accent: hex("#22d3a6"),
    field(u, v, t) {
      // Two counter-rotating hexagonal rings.
      const hexDist = (x, y) => {
        const qx = Math.abs(x), qy = Math.abs(y);
        return Math.max(qx * 0.866025 + qy * 0.5, qy);
      };
      const [a1, b1] = rot(u, v, t / 6);
      const [a2, b2] = rot(u, v, -t / 6 + Math.PI / 6);
      const outer = Math.abs(hexDist(a1, b1) - 0.6) - 0.12;
      const inner = Math.abs(hexDist(a2, b2) - 0.27) - 0.075;
      return fill(union(outer, inner), 0.07) * sheen(u, v, t);
    },
  },

  gemini: {
    accent: null, // gradient, see colorAt
    colorAt: (u, v, t) => mixRgb(hex("#5b9cff"), hex("#b07cf0"), clamp(0.5 + 0.5 * Math.sin((u + v) * 1.4 + t))),
    field(u, v, t) {
      // Four-point star, swaying and breathing.
      const [x, y] = rot(u, v, 0.14 * Math.sin(t));
      const k = 0.78;
      const R = 0.88 * (1 + 0.05 * Math.sin(t));
      const val = Math.pow(Math.abs(x), k) + Math.pow(Math.abs(y), k) - Math.pow(R, k);
      return fill(val * 0.9, 0.07) * sheen(u, v, t, 1.2);
    },
  },

  cursor: {
    accent: hex("#e7e9ee"),
    field(u, v, t) {
      // Pointer that taps, with a ripple from its tip.
      const tap = Math.max(0, Math.sin(t)) * 0.05;
      const arrow = [
        [-0.42, 0.7],
        [-0.42, -0.42],
        [-0.12, -0.16],
        [0.08, -0.62],
        [0.27, -0.53],
        [0.08, -0.08],
        [0.44, -0.08],
      ].map(([x, y]) => [x - tap, y + tap]);
      const ring = Math.abs(Math.hypot(u + 0.42 + tap, v - 0.7 - tap) - ((t / TAU) * 0.9 + 0.1)) - 0.045;
      const ripple = fill(ring, 0.05) * (1 - t / TAU) * 0.8;
      return Math.max(fill(sdPolygon(u, v, arrow), 0.06), ripple) * sheen(u, v, t);
    },
  },

  opencode: {
    accent: hex("#a5b4cb"),
    field(u, v, t) {
      const r = 0.11;
      const left = union(sdCapsule(u, v, -0.28, 0.5, -0.74, 0, r), sdCapsule(u, v, -0.74, 0, -0.28, -0.5, r));
      const right = union(sdCapsule(u, v, 0.28, 0.5, 0.74, 0, r), sdCapsule(u, v, 0.74, 0, 0.28, -0.5, r));
      const slash = sdCapsule(u, v, 0.14, 0.62, -0.14, -0.62, r);
      const pulse = 0.6 + 0.4 * (0.5 + 0.5 * Math.sin(t * 2));
      return Math.max(fill(union(left, right), 0.07), fill(slash, 0.07) * pulse) * sheen(u, v, t);
    },
  },
};

const phases = {
  "phase-thinking": {
    accent: hex("#b79cff"),
    field(u, v, t) {
      // Three orbs pulsing in sequence.
      let f = 0;
      for (let i = 0; i < 3; i++) {
        const p = 0.5 + 0.5 * Math.sin(t - (i * TAU) / 3);
        f = Math.max(f, fill(Math.hypot(u - (i - 1) * 0.6, v) - (0.17 + 0.1 * p), 0.06) * (0.45 + 0.55 * p));
      }
      return f;
    },
  },
  "phase-working": {
    accent: hex("#6aa8ff"),
    field(u, v, t) {
      // Lightning bolt with a bright band running down it.
      const bolt = [
        [0.12, 0.82],
        [-0.48, -0.06],
        [-0.04, -0.06],
        [-0.14, -0.82],
        [0.5, 0.1],
        [0.04, 0.1],
      ];
      const band = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(v * 3.2 + t), 3);
      return fill(sdPolygon(u, v, bolt), 0.06) * band;
    },
  },
  "phase-editing": {
    accent: hex("#5fe08f"),
    still: 0.62,
    field(u, v, t) {
      // Three lines being typed, left to right, staggered.
      let f = 0;
      const rows = [0.42, 0, -0.42];
      const widths = [1.1, 0.8, 0.95];
      rows.forEach((y, i) => {
        const p = clamp(((t / TAU) * 1.6 - i * 0.22) % 1.3);
        const len = widths[i] * smooth(0, 1, p);
        if (len > 0.02) f = Math.max(f, fill(sdCapsule(u, v, -0.55, y, -0.55 + len, y, 0.09), 0.06));
        const caretX = -0.55 + len + 0.12;
        if (p > 0 && p < 1) f = Math.max(f, fill(sdCapsule(u, v, caretX, y + 0.13, caretX, y - 0.13, 0.04), 0.05));
      });
      return f;
    },
  },
  "phase-command": {
    accent: hex("#e2e8f0"),
    field(u, v, t) {
      // Prompt chevron and a blinking caret.
      const r = 0.1;
      const chevron = union(sdCapsule(u, v, -0.55, 0.4, -0.12, 0, r), sdCapsule(u, v, -0.12, 0, -0.55, -0.4, r));
      const blink = Math.sin(t * 2) > 0 ? 1 : 0.15;
      return Math.max(fill(chevron, 0.06), fill(sdCapsule(u, v, 0.12, -0.4, 0.58, -0.4, r), 0.06) * blink);
    },
  },
  "phase-waiting": {
    accent: hex("#ffc53d"),
    field(u, v, t) {
      // Breathing core with one ring expanding outwards.
      const rho = Math.hypot(u, v);
      const p = t / TAU;
      const core = fill(rho - (0.24 + 0.06 * Math.sin(t)), 0.06);
      const ring = fill(Math.abs(rho - (0.3 + p * 0.6)) - 0.07, 0.05) * (1 - p);
      return Math.max(core, ring);
    },
  },
  "phase-idle": {
    accent: hex("#a3abb8"),
    field(u, v, t) {
      // Crescent moon, gently rocking.
      const [x, y] = rot(u, v, 0.12 * Math.sin(t));
      const moon = Math.max(Math.hypot(x, y) - 0.62, -(Math.hypot(x - 0.3, y - 0.26) - 0.5));
      return fill(moon, 0.06) * (0.8 + 0.2 * Math.sin(t));
    },
  },
};

// ── renderer ───────────────────────────────────────────────────────────────

function renderFrame(art, size, grid, t, { circle = false } = {}) {
  const buf = new Float32Array(size * size * 3);
  const bg = circle ? mixRgb(BG, art.accent ?? hex("#7c8cff"), 0.1) : BG;
  for (let p = 0; p < size * size; p++) buf.set(bg, p * 3);

  const step = size / grid;
  for (let j = 0; j < grid; j++) {
    for (let i = 0; i < grid; i++) {
      const cx = (i + 0.5) * step;
      const cy = (j + 0.5) * step;
      const u = (cx / size) * 2 - 1;
      const v = 1 - (cy / size) * 2;
      if (circle && Math.hypot(u, v) > 1.02) continue;
      const shape = clamp(art.field(u, v, t));
      const f = Math.max(shape, ambient(i, j, t));
      const accent = art.colorAt ? art.colorAt(u, v, t) : art.accent;
      const color = mixRgb(DIM, accent, smooth(0.05, 0.9, f));
      const radius = step * (0.1 + 0.36 * f);
      // Analytic anti-aliased disc.
      const x0 = Math.max(0, Math.floor(cx - radius - 1)), x1 = Math.min(size - 1, Math.ceil(cx + radius + 1));
      const y0 = Math.max(0, Math.floor(cy - radius - 1)), y1 = Math.min(size - 1, Math.ceil(cy + radius + 1));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const cov = clamp(radius - Math.hypot(x + 0.5 - cx, y + 0.5 - cy) + 0.5);
          if (cov <= 0) continue;
          const k = (y * size + x) * 3;
          for (let c = 0; c < 3; c++) buf[k + c] = mix(buf[k + c], color[c], cov);
        }
      }
    }
  }
  const rgba = new Uint8Array(size * size * 4);
  for (let p = 0; p < size * size; p++) {
    rgba[p * 4] = Math.round(buf[p * 3]);
    rgba[p * 4 + 1] = Math.round(buf[p * 3 + 1]);
    rgba[p * 4 + 2] = Math.round(buf[p * 3 + 2]);
    rgba[p * 4 + 3] = 255;
  }
  return rgba;
}

function encodeGif(frames, size) {
  // One shared palette, sampled from every 4th frame, keeps colours stable across the loop.
  const sample = frames.filter((_, i) => i % 4 === 0);
  const joined = new Uint8Array(sample.reduce((n, f) => n + f.length, 0));
  let o = 0;
  for (const f of sample) {
    joined.set(f, o);
    o += f.length;
  }
  const palette = quantize(joined, 256);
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
function encodePng(rgba, size) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function build(name, art, { gifSize, grid, circle }) {
  const frames = [];
  for (let i = 0; i < FRAMES; i++) frames.push(renderFrame(art, gifSize, grid, (i / FRAMES) * TAU, { circle }));
  fs.writeFileSync(path.join(animDir, `${name}.gif`), encodeGif(frames, gifSize));
  const still = renderFrame(art, 512, grid, stillAt(art), { circle });
  fs.writeFileSync(path.join(stillDir, `${name}.png`), encodePng(still, 512));
  const kb = Math.round(fs.statSync(path.join(animDir, `${name}.gif`)).size / 1024);
  console.log(`  ${name.padEnd(16)} gif ${kb} KB`);
}

const LARGE = { gifSize: 256, grid: 30, circle: false };
const SMALL = { gifSize: 160, grid: 16, circle: true };

/** Moment of the loop used for the still image (0..1); defaults to 0.15. */
const stillAt = (art) => TAU * (art.still ?? 0.15);

/** docs/artwork.png: every still on one sheet, for the README and for review. */
function contactSheet() {
  const cell = 256;
  const items = [
    ...Object.entries(families).map(([, a]) => [a, LARGE]),
    ...Object.entries(phases).map(([, a]) => [a, SMALL]),
  ];
  const cols = 6;
  const rows = Math.ceil(items.length / cols);
  const pad = 16;
  const w = cols * cell + (cols + 1) * pad;
  const h = rows * cell + (rows + 1) * pad;
  const sheet = new Uint8Array(w * h * 4);
  for (let p = 0; p < w * h; p++) sheet.set([...BG, 255], p * 4);
  items.forEach(([art, opts], n) => {
    const img = renderFrame(art, cell, opts.grid, stillAt(art), { circle: opts.circle });
    const ox = pad + (n % cols) * (cell + pad);
    const oy = pad + Math.floor(n / cols) * (cell + pad);
    for (let y = 0; y < cell; y++) sheet.set(img.subarray(y * cell * 4, (y + 1) * cell * 4), ((oy + y) * w + ox) * 4);
  });
  // encodePng expects a square image; write a non-square one inline.
  fs.mkdirSync(path.join(root, "docs"), { recursive: true });
  fs.writeFileSync(path.join(root, "docs", "artwork.png"), encodePngRect(sheet, w, h));
  console.log("  docs/artwork.png");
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

fs.mkdirSync(animDir, { recursive: true });
const args = process.argv.slice(2);
if (args.includes("--sheet")) {
  contactSheet();
} else {
  for (const [name, art] of Object.entries(families)) build(name, art, LARGE);
  for (const [name, art] of Object.entries(phases)) build(name, art, SMALL);
  contactSheet();
}
