// Dot-matrix artwork engine, shared by
//   scripts/render-assets.mjs  (Node: writes the GIF/PNG files)
//   docs/playground.html       (browser: live, tweakable preview; built by build-playground.mjs)
// Dependency-free and free of Node/DOM APIs so both can run the exact same code.
//
// How a frame is made:
//   1. A fixed grid of dots. Each dot asks "what do I show?":
//        marks  (model logos): an orthographic ray is cast through the dot into the logo, which is
//               extruded into a rounded 3D slab and wobbles in 3D. The hit is lit (diffuse, rim,
//               specular) and the light level becomes the dot's size: a halftone of a 3D object.
//        badges (phase icons): a flat 2D field f(u, v, t) ∈ [0, 1].
//   2. A mood (the agent's phase) adds motion on top: a sweep of light (typing rows, a scanline,
//      a shockwave, sparks), an invisible wandering cursor that pushes and lights dots, and a
//      flow field. Dots are springs: they chase those offsets and overshoot back into place.
//   3. Dots are drawn as anti-aliased discs, bright ones are blurred into a soft glow.
// Everything is periodic in t ∈ [0, 2π), and springs are warmed up for whole loops before
// recording, so the GIFs loop seamlessly.

export const TAU = Math.PI * 2;

// ── math kit ──────────────────────────────────────────────────────────────
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const frac = (x) => x - Math.floor(x);
/** Soft inside-ness from a signed distance (negative inside). */
export const fill = (d, w = 0.06) => 1 - smooth(-w, w, d);
export const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mixRgb = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const rot = (u, v, a) => [u * Math.cos(a) - v * Math.sin(a), u * Math.sin(a) + v * Math.cos(a)];
const hash = (i, j) => frac(Math.sin(i * 127.1 + j * 311.7) * 43758.5453);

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
    const vix = pts[i][0], viy = pts[i][1], vjx = pts[j][0], vjy = pts[j][1];
    const ex = vjx - vix, ey = vjy - viy, wx = px - vix, wy = py - viy;
    const h = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey));
    d = Math.min(d, (wx - ex * h) ** 2 + (wy - ey * h) ** 2);
    const c1 = py >= viy, c2 = py < vjy, c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
}

const union = Math.min;

/** Rounded extrusion of a 2D distance into a slab of half-thickness h. */
function extrude(d2, z, h, r = 0.05) {
  const wx = d2 + r, wy = Math.abs(z) - h + r;
  return Math.min(Math.max(wx, wy), 0) + Math.hypot(Math.max(wx, 0), Math.max(wy, 0)) - r;
}

export const BG = hex("#0d0f15");
export const DIM = hex("#272c3b");
const WHITE = [255, 255, 255];

// ── model marks: 2D signed distance fields, u, v ∈ [-1, 1], v up ────────────
// `lip` scales the distance down where it is not a true Euclidean distance, so ray
// marching never steps through the surface.

export const marks = {
  t3code: {
    label: "T3 Code",
    accent: hex("#8b96ff"),
    lip: 1,
    sdf(u, v) {
      const r = 0.13;
      const T = union(sdCapsule(u, v, -0.8, 0.44, -0.12, 0.44, r), sdCapsule(u, v, -0.46, 0.44, -0.46, -0.5, r));
      const three = union(
        union(sdCapsule(u, v, 0.12, 0.44, 0.74, 0.44, r), sdCapsule(u, v, 0.32, -0.03, 0.74, -0.03, r)),
        union(sdCapsule(u, v, 0.12, -0.5, 0.74, -0.5, r), sdCapsule(u, v, 0.74, 0.44, 0.74, -0.5, r)),
      );
      return union(T, three);
    },
  },

  claude: {
    label: "Claude",
    accent: hex("#f0936b"),
    lip: 0.6,
    sdf(u, v, t) {
      // Sunburst, 12 alternating rays, turning one ray-pair per loop.
      const rho = Math.hypot(u, v);
      const th = Math.atan2(v, u) + t / 6;
      const spike = Math.pow(0.5 + 0.5 * Math.cos(12 * th), 3);
      return rho - (0.3 + spike * (0.52 + 0.14 * Math.cos(6 * th)));
    },
  },

  openai: {
    label: "OpenAI",
    accent: hex("#22d3a6"),
    lip: 0.7,
    sdf(u, v, t) {
      // Blossom knot: six outlined petals swirling around a hexagonal eye, turning slowly.
      const [x, y] = rot(u, v, t / 6);
      const rho = Math.hypot(x, y);
      const seg = TAU / 6;
      const th = Math.atan2(y, x) + 2 * rho; // the twist makes the cuts spiral
      const g = Math.abs((((th % seg) + seg) % seg) - seg / 2);
      const qx = Math.abs(x), qy = Math.abs(y);
      const eye = Math.max(qy * 0.866025 + qx * 0.5, qx);
      const solid = Math.max(Math.max(rho - 0.86, 0.2 - eye), 0.075 - (seg / 2 - g) * rho);
      return Math.abs(solid + 0.12) - 0.068; // keep only a band along the outline
    },
  },

  gemini: {
    label: "Gemini",
    accent: hex("#7c8cff"),
    colorAt: (u, v, t) => mixRgb(hex("#4f9bff"), hex("#b580f2"), clamp(0.5 + 0.5 * Math.sin((u + v) * 1.4 + t))),
    lip: 0.45,
    sdf(u, v) {
      // Four-point star: a superellipse with exponent < 1.
      const k = 0.72;
      return Math.pow(Math.pow(Math.abs(u), k) + Math.pow(Math.abs(v), k), 1 / k) - 0.9;
    },
  },

  cursor: {
    label: "Cursor",
    accent: hex("#e7e9ee"),
    lip: 1,
    sdf(u, v) {
      return sdPolygon(u, v, CURSOR_ARROW);
    },
  },

  opencode: {
    label: "OpenCode",
    accent: hex("#a5b4cb"),
    lip: 1,
    sdf(u, v) {
      const r = 0.13;
      const left = union(sdCapsule(u, v, -0.3, 0.52, -0.76, 0, r), sdCapsule(u, v, -0.76, 0, -0.3, -0.52, r));
      const right = union(sdCapsule(u, v, 0.3, 0.52, 0.76, 0, r), sdCapsule(u, v, 0.76, 0, 0.3, -0.52, r));
      return union(union(left, right), sdCapsule(u, v, 0.15, 0.64, -0.15, -0.64, r));
    },
  },
};

const CURSOR_ARROW = [
  [-0.4, 0.74],
  [-0.4, -0.44],
  [-0.1, -0.17],
  [0.1, -0.64],
  [0.31, -0.55],
  [0.11, -0.09],
  [0.48, -0.09],
];

// ── phase badges: flat fields in [0, 1], drawn small and round ─────────────

export const badges = {
  "phase-thinking": {
    label: "Thinking",
    accent: hex("#b79cff"),
    field(u, v, t) {
      // Three orbs pulsing in sequence.
      let f = 0;
      for (let i = 0; i < 3; i++) {
        const p = 0.5 + 0.5 * Math.sin(t - (i * TAU) / 3);
        f = Math.max(f, fill(Math.hypot(u - (i - 1) * 0.58, v) - (0.17 + 0.11 * p), 0.07) * (0.5 + 0.5 * p));
      }
      return f;
    },
  },
  "phase-working": {
    label: "Working",
    accent: hex("#6aa8ff"),
    field(u, v, t) {
      // Lightning bolt with a bright band running down it.
      const bolt = [
        [0.14, 0.86],
        [-0.52, -0.06],
        [-0.04, -0.06],
        [-0.16, -0.86],
        [0.54, 0.1],
        [0.05, 0.1],
      ];
      const band = 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(v * 3.2 + t), 3);
      return fill(sdPolygon(u, v, bolt), 0.08) * band;
    },
  },
  "phase-editing": {
    label: "Editing",
    accent: hex("#5fe08f"),
    still: 0.62,
    field(u, v, t) {
      // Three lines being typed, left to right, staggered.
      let f = 0;
      const rows = [0.44, 0, -0.44];
      const widths = [1.15, 0.8, 1.0];
      rows.forEach((y, i) => {
        const p = clamp(((t / TAU) * 1.6 - i * 0.22) % 1.3);
        const len = widths[i] * smooth(0, 1, p);
        if (len > 0.02) f = Math.max(f, fill(sdCapsule(u, v, -0.58, y, -0.58 + len, y, 0.12), 0.07));
      });
      return f;
    },
  },
  "phase-command": {
    label: "Command",
    accent: hex("#e2e8f0"),
    field(u, v, t) {
      // Prompt chevron and a blinking caret.
      const r = 0.13;
      const chevron = union(sdCapsule(u, v, -0.58, 0.42, -0.12, 0, r), sdCapsule(u, v, -0.12, 0, -0.58, -0.42, r));
      const blink = Math.sin(t * 2) > 0 ? 1 : 0.2;
      return Math.max(fill(chevron, 0.07), fill(sdCapsule(u, v, 0.14, -0.42, 0.6, -0.42, r), 0.07) * blink);
    },
  },
  "phase-waiting": {
    label: "Waiting",
    accent: hex("#ffc53d"),
    field(u, v, t) {
      // Breathing core with one ring expanding outwards.
      const rho = Math.hypot(u, v);
      const p = t / TAU;
      const core = fill(rho - (0.26 + 0.07 * Math.sin(t)), 0.07);
      const ring = fill(Math.abs(rho - (0.3 + p * 0.62)) - 0.09, 0.06) * (1 - p);
      return Math.max(core, ring);
    },
  },
  "phase-idle": {
    label: "Idle",
    accent: hex("#a3abb8"),
    field(u, v, t) {
      // Crescent moon, gently rocking.
      const [x, y] = rot(u, v, 0.12 * Math.sin(t));
      const moon = Math.max(Math.hypot(x, y) - 0.66, -(Math.hypot(x - 0.32, y - 0.28) - 0.52));
      return fill(moon, 0.07) * (0.8 + 0.2 * Math.sin(t));
    },
  },
};

// ── moods: how the agent's phase moves the artwork ──────────────────────────
// tint      rim light / sweep colour (null: the mark's own colour)
// energy    overall brightness
// wobble    [yaw, pitch] amplitude in radians, `spin` whole loops of the wobble per GIF
// light     turns of the key light around the mark per loop
// breathe   scale pulse amplitude
// flow      flow-field drift, in grid cells
// cursor    invisible pointer: path, push (u units), glow, radius
// sweep     light passing over the grid: kind, speed (loops), gain, width, push
// glow      bloom strength

export const moods = {
  default: {
    label: "Default",
    tint: null,
    energy: 1,
    wobble: [0.42, 0.2],
    spin: 1,
    light: 1,
    breathe: 0.02,
    flow: 0.35,
    cursor: { path: "lissajous", push: 0.08, glow: 0.35, radius: 0.34 },
    sweep: { kind: "diag", speed: 1, gain: 0.28 },
    glow: 0.55,
  },
  thinking: {
    label: "Thinking",
    tint: hex("#b79cff"),
    energy: 0.95,
    wobble: [0.32, 0.22],
    spin: 1,
    light: 1,
    breathe: 0.045,
    flow: 0.55,
    cursor: { path: "orbit", push: 0.08, glow: 0.45, radius: 0.32 },
    sweep: { kind: "spark", speed: 1, gain: 0.55 },
    glow: 0.7,
  },
  working: {
    label: "Working",
    tint: hex("#6aa8ff"),
    energy: 1,
    wobble: [0.55, 0.22],
    spin: 1,
    light: 2,
    breathe: 0.02,
    flow: 0.4,
    cursor: { path: "lissajous", push: 0.11, glow: 0.55, radius: 0.34 },
    sweep: { kind: "diag", speed: 2, gain: 0.42 },
    glow: 0.7,
  },
  editing: {
    label: "Editing",
    tint: hex("#5fe08f"),
    energy: 1,
    wobble: [0.24, 0.1],
    spin: 1,
    light: 1,
    breathe: 0.015,
    flow: 0.25,
    cursor: { path: "type", push: 0.09, glow: 0.7, radius: 0.22 },
    sweep: { kind: "rows", speed: 1, gain: 0.6 },
    glow: 0.6,
  },
  command: {
    label: "Command",
    tint: hex("#e2e8f0"),
    energy: 0.95,
    wobble: [0.2, 0.1],
    spin: 1,
    light: 1,
    breathe: 0,
    flow: 0.18,
    cursor: null,
    sweep: { kind: "scan", speed: 2, gain: 0.55, width: 0.13 },
    glow: 0.6,
  },
  waiting: {
    label: "Waiting",
    tint: hex("#ffc53d"),
    energy: 1,
    wobble: [0.12, 0.06],
    spin: 1,
    light: 1,
    breathe: 0.05,
    flow: 0.2,
    cursor: null,
    sweep: { kind: "ring", speed: 1, gain: 0.6, push: 0.04 },
    glow: 0.8,
  },
  idle: {
    label: "Idle",
    tint: hex("#a3abb8"),
    energy: 0.62,
    wobble: [0.16, 0.08],
    spin: 1,
    light: 0,
    breathe: 0.025,
    flow: 0.18,
    cursor: null,
    sweep: { kind: "pulse", speed: 1, gain: 0.12 },
    glow: 0.3,
  },
};

/** Two marks talking: a packet of light goes one way, then back, and the receiver lights up. */
const LINK_MOOD = {
  tint: hex("#e4e9ff"),
  energy: 1,
  wobble: [0.2, 0.1],
  spin: 1,
  light: 1,
  breathe: 0.012,
  flow: 0.25,
  cursor: null,
  glow: 0.7,
};
moods.parallel = { ...LINK_MOOD, label: "Parallel", sweep: { kind: "link", speed: 1, gain: 1, push: 0.05 } };
moods.subagent = { ...LINK_MOOD, label: "Subagent", sweep: { kind: "link", speed: 1, gain: 1, push: 0.05 } };

export const MOOD_KEYS = ["thinking", "working", "editing", "command", "waiting", "idle"];

/** Size-related settings. The playground's sliders edit these; the renderer uses them as-is. */
export const PRESETS = {
  large: { grid: 20, dotMin: 0.1, dotMax: 0.47, depth: 0.17, glow: 0.85, flow: 0.6, cursor: 0.65, wobble: 0.85, circle: false },
  duo: { grid: 26, dotMin: 0.1, dotMax: 0.5, depth: 0.1, glow: 0.85, flow: 0.6, cursor: 0, wobble: 0.85, circle: false },
  small: { grid: 11, dotMin: 0.12, dotMax: 0.5, depth: 0.17, glow: 0.5, flow: 0.35, cursor: 0, wobble: 1, circle: true },
};

/** Badges move gently; their meaning is in the icon. */
const BADGE_MOOD = { ...moods.default, tint: null, cursor: null, sweep: null, flow: 0.35, glow: 0.6 };

// ── two marks in one picture ────────────────────────────────────────────────

/**
 * Places several marks in one field. Each part is { art, x, y, s }: centre and scale.
 * The first two parts are the ends of the "link" the packet travels along.
 */
export function compose(parts, label) {
  const local = (p, u, v) => [(u - p.x) / p.s, (v - p.y) / p.s];
  const nearest = (u, v, t) => {
    let best = parts[0], bd = Infinity;
    for (const p of parts) {
      const [x, y] = local(p, u, v);
      const d = p.art.sdf(x, y, t) * p.s * p.art.lip;
      if (d < bd) (bd = d), (best = p);
    }
    return [best, bd];
  };
  return {
    label,
    accent: parts[0].art.accent,
    lip: 1,
    link: [
      [parts[0].x, parts[0].y, parts[0].s],
      [parts[1].x, parts[1].y, parts[1].s],
    ],
    sdf: (u, v, t) => nearest(u, v, t)[1],
    colorAt(u, v, t) {
      const [p] = nearest(u, v, t);
      if (!p.art.colorAt) return p.art.accent;
      const [x, y] = local(p, u, v);
      return p.art.colorAt(x, y, t);
    },
  };
}

// Discord overlays the status badge on the bottom-right corner of the large image, so
// nothing important may sit there: pairs use the other diagonal.

/** Two threads working side by side: marks on a diagonal, same size. */
export const duoArt = (a, b) =>
  compose(
    [
      { art: a, x: 0.44, y: 0.46, s: 0.46 },
      { art: b, x: -0.46, y: -0.44, s: 0.46 },
    ],
    `${a.label} + ${b.label}`,
  );

/** A thread and its subagent: the parent large, the subagent small below-left of it. */
export const subArt = (parent, child) =>
  compose(
    [
      { art: parent, x: 0.14, y: 0.22, s: 0.6 },
      { art: child, x: -0.6, y: -0.62, s: 0.35 },
    ],
    `${parent.label} → ${child.label}`,
  );

/**
 * Where the message packet is at loop time t: first half of the loop it travels from the
 * first mark to the second, second half it comes back. Returns position and progress.
 */
function packetAt(art, t, speed = 1) {
  const [A, B] = art.link;
  const half = frac((speed * t) / TAU) * 2;
  const leg = Math.floor(half);
  const p = half - leg;
  const from = leg ? B : A, to = leg ? A : B;
  const e = smooth(0, 1, p);
  // A gentle arc, so it reads as something sent rather than a straight scan.
  const dx = to[0] - from[0], dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const bow = Math.sin(Math.PI * e) * 0.1 * (leg ? -1 : 1);
  return {
    x: from[0] + dx * e - (dy / len) * bow,
    y: from[1] + dy * e + (dx / len) * bow,
    p,
    from,
    to,
    A,
    B,
  };
}

/** Distance from (u, v) to segment a-b. */
function segDist(u, v, a, b) {
  const bx = b[0] - a[0], by = b[1] - a[1];
  const h = clamp(((u - a[0]) * bx + (v - a[1]) * by) / (bx * bx + by * by));
  return Math.hypot(u - a[0] - bx * h, v - a[1] - by * h);
}

// ── motion helpers ──────────────────────────────────────────────────────────

/** Cursor position for a path at loop time t, or null. */
function cursorAt(path, t) {
  switch (path) {
    case "orbit":
      return [0.6 * Math.cos(t), 0.6 * Math.sin(t)];
    case "lissajous":
      return [0.72 * Math.sin(t), 0.6 * Math.sin(2 * t + 0.7)];
    case "type": {
      // Follows the "rows" sweep's write head: four lines, left to right, top to bottom.
      const p = frac(t / TAU) * 4;
      const line = Math.floor(p);
      return [-0.92 + 1.84 * (p - line), 0.7 - (line * 1.4) / 3];
    }
    default:
      return null;
  }
}

/** Divergence-free drift: the curl of a few periodic waves (integer time frequencies loop). */
const WAVES = [
  [2.1, 1.3, 1, 0.3, 0.22],
  [-1.4, 2.6, 2, 1.7, 0.13],
  [3.3, -0.9, -1, 4.1, 0.1],
];
function flowAt(u, v, t) {
  let du = 0, dv = 0;
  for (const [kx, ky, n, ph, a] of WAVES) {
    const c = Math.cos(kx * u + ky * v + n * t + ph) * a;
    du += ky * c;
    dv -= kx * c;
  }
  return [du, dv];
}

/** Extra light a sweep adds to a dot (0..~1), and its radial push for shockwaves. */
function sweepAt(sw, u, v, t, h, art, packet) {
  if (!sw) return 0;
  const g = sw.gain;
  switch (sw.kind) {
    case "diag":
      return g * Math.pow(0.5 + 0.5 * Math.sin((u - v) * 1.7 - sw.speed * t), 6);
    case "scan": {
      const y0 = 1.25 - 2.5 * frac((sw.speed * t) / TAU);
      const flicker = 0.9 + 0.1 * Math.sin(13 * t);
      return g * flicker * Math.exp(-(((v - y0) / (sw.width ?? 0.13)) ** 2));
    }
    case "rows": {
      // Text being typed: four lines fill in, a bright write head leads.
      const head = frac(t / TAU);
      const line = clamp(Math.floor(((0.98 - v) / 1.96) * 4), 0, 3);
      const g0 = (line + clamp((u + 0.98) / 1.96)) / 4;
      const d = head - g0;
      if (d < 0) return 0;
      return g * (0.22 * Math.exp(-d * 2.5) + Math.exp(-((d / 0.022) ** 2)));
    }
    case "ring": {
      const k = frac((sw.speed * t) / TAU);
      return g * ringWave(Math.hypot(u, v), k);
    }
    case "spark": {
      const n = 1 + Math.floor(h * 3);
      return g * Math.pow(0.5 + 0.5 * Math.sin(n * sw.speed * t + h * 97), 60);
    }
    case "pulse":
      return g * (0.5 + 0.5 * Math.sin(sw.speed * t));
    case "link": {
      if (!packet) return 0;
      const { x, y, p, from, to, A, B } = packet;
      // Faint dotted channel between the two marks, kept clear of the marks themselves.
      const away = Math.min(Math.hypot(u - A[0], v - A[1]) - A[2] * 0.8, Math.hypot(u - B[0], v - B[1]) - B[2] * 0.8);
      const channel = away > 0 ? 0.22 * Math.exp(-((segDist(u, v, A, B) / 0.05) ** 2)) : 0;
      // The packet, fading in as it leaves and out as it lands.
      const fade = Math.sin(Math.PI * clamp(p * 1.15));
      const pkt = 1.2 * Math.exp(-((Math.hypot(u - x, v - y) / 0.13) ** 2)) * fade;
      // Sender glows as it sends, receiver flashes as it lands.
      const send = (1 - smooth(0, 0.25, p)) * Math.exp(-((Math.hypot(u - from[0], v - from[1]) / (from[2] * 1.1)) ** 2));
      const land = smooth(0.75, 1, p) * Math.exp(-((Math.hypot(u - to[0], v - to[1]) / (to[2] * 1.1)) ** 2));
      return g * (channel + pkt + 0.45 * (send + land));
    }
    default:
      return 0;
  }
}
const ringWave = (rho, k) => Math.exp(-(((rho - (0.12 + k * 1.5)) / 0.15) ** 2)) * Math.pow(1 - k, 0.7);

// ── scene ───────────────────────────────────────────────────────────────────

const SPRING_K = 190; // natural period ≈ 0.45 s
const SPRING_C = 2 * 0.36 * Math.sqrt(SPRING_K); // damping ratio 0.36: a little overshoot

export class DotScene {
  /**
   * @param {{kind: "mark" | "badge", art: object, mood?: object, opts?: object}} cfg
   */
  constructor({ kind, art, mood, opts }) {
    this.kind = kind;
    this.art = art;
    this.mood = kind === "badge" ? BADGE_MOOD : mood ?? moods.default;
    this.opts = { ...(kind === "badge" ? PRESETS.small : PRESETS.large), ...opts };
    /** Set to [u, v] to drive the cursor by hand (playground); null follows the mood's path. */
    this.pointer = null;
    this.build();
  }

  build() {
    const G = (this.G = Math.round(this.opts.grid));
    const n = (this.n = G * G);
    this.rest = new Float32Array(n * 2);
    this.pos = new Float32Array(n * 2);
    this.vel = new Float32Array(n * 2);
    this.h1 = new Float32Array(n);
    this.live = new Uint8Array(n);
    this.f = new Float32Array(n);
    this.col = new Float32Array(n * 3);
    this.hit = new Uint8Array(n);
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G; i++) {
        const k = j * G + i;
        const u = ((i + 0.5) / G) * 2 - 1;
        const v = 1 - ((j + 0.5) / G) * 2;
        this.rest[k * 2] = u;
        this.rest[k * 2 + 1] = v;
        this.h1[k] = hash(i, j);
        this.live[k] = !this.opts.circle || Math.hypot(u, v) <= 1.02 ? 1 : 0;
      }
    }
    this.reset();
  }

  reset() {
    this.pos.set(this.rest);
    this.vel.fill(0);
  }

  /** Advance to loop time t (radians), integrating the springs over dt seconds. */
  step(t, dt) {
    this.t = t;
    this.shade(t);
    const m = this.mood, o = this.opts;
    const cell = 2 / this.G;
    const flowAmp = m.flow * o.flow * cell;
    const cur = this.cursor;
    const push = this.pointer ? Math.max(m.cursor?.push ?? 0, 0.16) * Math.max(o.cursor, 0.5) : (m.cursor?.push ?? 0) * o.cursor;
    const R = m.cursor?.radius ?? 0.34;
    const ringPush = m.sweep?.kind === "ring" ? (m.sweep.push ?? 0) : 0;
    const ringK = ringPush ? frac((m.sweep.speed * t) / TAU) : 0;
    const sub = 4, h = Math.min(dt, 0.1) / sub;

    for (let k = 0; k < this.n; k++) {
      if (!this.live[k]) continue;
      const u = this.rest[k * 2], v = this.rest[k * 2 + 1];
      let tx = u, ty = v;
      if (flowAmp) {
        const [du, dv] = flowAt(u, v, t);
        const s = flowAmp * (this.hit[k] ? 0.3 : 1);
        tx += du * s;
        ty += dv * s;
      }
      if (cur && push) {
        const dx = u - cur[0], dy = v - cur[1];
        const r = Math.hypot(dx, dy) + 1e-4;
        const w = Math.exp(-((r / R) ** 2)) * push;
        tx += (dx / r) * w;
        ty += (dy / r) * w;
      }
      if (this.packet && m.sweep.push) {
        // The packet nudges dots aside as it passes.
        const dx = u - this.packet.x, dy = v - this.packet.y;
        const r = Math.hypot(dx, dy) + 1e-4;
        const w = Math.exp(-((r / 0.16) ** 2)) * m.sweep.push * Math.sin(Math.PI * this.packet.p);
        tx += (dx / r) * w;
        ty += (dy / r) * w;
      }
      if (ringPush) {
        const r = Math.hypot(u, v) + 1e-4;
        const w = ringWave(r, ringK) * ringPush;
        tx += (u / r) * w;
        ty += (v / r) * w;
      }
      let x = this.pos[k * 2], y = this.pos[k * 2 + 1], vx = this.vel[k * 2], vy = this.vel[k * 2 + 1];
      for (let s = 0; s < sub; s++) {
        vx += (SPRING_K * (tx - x) - SPRING_C * vx) * h;
        vy += (SPRING_K * (ty - y) - SPRING_C * vy) * h;
        x += vx * h;
        y += vy * h;
      }
      this.pos[k * 2] = x;
      this.pos[k * 2 + 1] = y;
      this.vel[k * 2] = vx;
      this.vel[k * 2 + 1] = vy;
    }
  }

  /** Computes every dot's size (f) and colour for loop time t. */
  shade(t) {
    const m = this.mood, o = this.opts;
    const art = this.art;
    const base = art.accent;
    const tint = m.tint ?? base;
    const cur = (this.cursor = this.pointer ?? (m.cursor && o.cursor > 0 ? cursorAt(m.cursor.path, t) : null));
    const curGlow = (m.cursor?.glow ?? (this.pointer ? 0.45 : 0)) * Math.max(o.cursor, this.pointer ? 0.5 : 0);
    const curR = m.cursor?.radius ?? 0.34;
    const energy = m.energy;
    const isMark = this.kind === "mark";
    const cam = isMark ? this.camera(t) : null;
    const packet = (this.packet = art.link && m.sweep?.kind === "link" ? packetAt(art, t, m.sweep.speed) : null);

    for (let k = 0; k < this.n; k++) {
      if (!this.live[k]) continue;
      const u = this.rest[k * 2], v = this.rest[k * 2 + 1];
      let f, r, g, b, hit;

      if (isMark) {
        const s = this.trace(u, v, t, cam);
        hit = s.hit;
        if (hit) {
          const c = art.colorAt ? art.colorAt(u, v, t) : base;
          const lum = 0.16 + 0.84 * s.diff;
          r = c[0] * lum + tint[0] * s.rim * 0.75 + 255 * s.spec * 0.55;
          g = c[1] * lum + tint[1] * s.rim * 0.75 + 255 * s.spec * 0.55;
          b = c[2] * lum + tint[2] * s.rim * 0.75 + 255 * s.spec * 0.55;
          f = mix(0.4, 1, clamp(0.15 + 0.75 * s.diff + s.spec * 0.6 + s.rim * 0.3));
        } else {
          // Near misses become small dots: soft, anti-aliased silhouettes.
          const edge = 1 - smooth(0, 1.1 / this.G, s.near);
          f = 0.07 + 0.3 * edge;
          [r, g, b] = mixRgb(DIM, art.colorAt ? art.colorAt(u, v, t) : base, edge * 0.55);
        }
      } else {
        const shape = clamp(art.field(u, v, t));
        hit = shape > 0.5;
        f = shape;
        [r, g, b] = mixRgb(DIM, base, smooth(0.05, 0.9, shape));
      }

      // Ambient twinkle so the grid reads as a grid.
      const amb = 0.07 + 0.05 * (0.5 + 0.5 * Math.sin(this.h1[k] * TAU + t));
      if (f < amb) f = amb;

      // Mood light: sweeps and the cursor.
      let boost = sweepAt(m.sweep, u, v, t, this.h1[k], art, packet);
      if (cur && curGlow) boost += curGlow * Math.exp(-((Math.hypot(u - cur[0], v - cur[1]) / curR) ** 2));
      if (boost > 0) {
        const lit = mixRgb(tint, WHITE, hit ? 0.55 : 0.2);
        const w = clamp(boost * (hit ? 0.5 : 0.9));
        r = mix(r, lit[0], w);
        g = mix(g, lit[1], w);
        b = mix(b, lit[2], w);
        f = Math.min(1, f + boost * (hit ? 0.18 : 0.55));
      }

      const e = mix(0.55, 1, energy);
      this.f[k] = f * mix(0.85, 1, energy);
      this.col[k * 3] = Math.min(255, r * e);
      this.col[k * 3 + 1] = Math.min(255, g * e);
      this.col[k * 3 + 2] = Math.min(255, b * e);
      this.hit[k] = hit ? 1 : 0;
    }
  }

  /** Object rotation and light for loop time t. */
  camera(t) {
    const m = this.mood, o = this.opts;
    const yaw = m.wobble[0] * o.wobble * Math.sin(m.spin * t);
    const pitch = m.wobble[1] * o.wobble * Math.sin(m.spin * t + 1.3);
    const ca = Math.cos(yaw), sa = Math.sin(yaw), cb = Math.cos(pitch), sb = Math.sin(pitch);
    const la = m.light * t + 2.3;
    let L = [0.6 * Math.cos(la), 0.45 + 0.25 * Math.sin(la), 0.85];
    const ll = Math.hypot(...L);
    L = L.map((x) => x / ll);
    const H = [L[0], L[1], L[2] + 1];
    const hl = Math.hypot(...H);
    return { ca, sa, cb, sb, L, H: H.map((x) => x / hl), scale: 1 + m.breathe * Math.sin(t) };
  }

  /** Signed distance to the extruded, scaled mark in object space. */
  sdf3(x, y, z, t, s) {
    return extrude(this.art.sdf(x / s, y / s, t) * s * this.art.lip, z, this.opts.depth);
  }

  /** Orthographic ray through (u, v) into the rotated mark. */
  trace(u, v, t, c) {
    const { ca, sa, cb, sb, scale } = c;
    // World -> object is Mᵀ, with M = Ry(yaw)·Rx(pitch).
    const wz = 2;
    const ox = ca * u - sa * wz;
    const oy = sa * sb * u + cb * v + ca * sb * wz;
    const oz = sa * cb * u - sb * v + ca * cb * wz;
    const dx = sa, dy = -ca * sb, dz = -ca * cb;
    let tt = 0, near = Infinity;
    for (let i = 0; i < 72; i++) {
      const px = ox + dx * tt, py = oy + dy * tt, pz = oz + dz * tt;
      const d = this.sdf3(px, py, pz, t, scale);
      if (d < near) near = d;
      if (d < 0.003) {
        // Normal by central differences (tetrahedron), then back to world space.
        const e = 0.012;
        const a = this.sdf3(px + e, py - e, pz - e, t, scale);
        const b2 = this.sdf3(px - e, py - e, pz + e, t, scale);
        const c2 = this.sdf3(px - e, py + e, pz - e, t, scale);
        const d2 = this.sdf3(px + e, py + e, pz + e, t, scale);
        let nx = a - b2 - c2 + d2, ny = -a - b2 + c2 + d2, nz = -a + b2 - c2 + d2;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl;
        ny /= nl;
        nz /= nl;
        const wx = ca * nx + sa * sb * ny + sa * cb * nz;
        const wy = cb * ny - sb * nz;
        const wz2 = -sa * nx + ca * sb * ny + ca * cb * nz;
        const L = c.L, H = c.H;
        const diff = Math.max(0, wx * L[0] + wy * L[1] + wz2 * L[2]);
        const spec = Math.pow(Math.max(0, wx * H[0] + wy * H[1] + wz2 * H[2]), 28);
        const rim = Math.pow(1 - Math.max(0, wz2), 2.2);
        return { hit: true, diff, spec, rim, near: 0 };
      }
      tt += Math.max(d * 0.9, 0.002);
      if (tt > 4) break;
    }
    return { hit: false, near };
  }

  /** Draws the current state as size×size RGBA. */
  render(size) {
    const o = this.opts, m = this.mood;
    const N = size * size;
    const buf = new Float32Array(N * 3);
    const tint = m.tint ?? this.art.accent;
    const circle = o.circle;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = ((x + 0.5) / size) * 2 - 1, v = 1 - ((y + 0.5) / size) * 2;
        const vig = clamp(1 - Math.hypot(u, v) * 0.75) * (circle ? 0.12 : 0.07);
        const p = (y * size + x) * 3;
        buf[p] = mix(BG[0], tint[0], vig);
        buf[p + 1] = mix(BG[1], tint[1], vig);
        buf[p + 2] = mix(BG[2], tint[2], vig);
      }
    }
    const glowAmt = o.glow * m.glow;
    const glow = glowAmt > 0 ? new Float32Array(N * 3) : null;
    const step = size / this.G;
    for (let k = 0; k < this.n; k++) {
      if (!this.live[k]) continue;
      const cx = ((this.pos[k * 2] + 1) / 2) * size;
      const cy = ((1 - this.pos[k * 2 + 1]) / 2) * size;
      const f = this.f[k];
      const rad = step * (o.dotMin + (o.dotMax - o.dotMin) * f);
      const r = this.col[k * 3], g = this.col[k * 3 + 1], b = this.col[k * 3 + 2];
      disc(buf, size, cx, cy, rad, r, g, b, 1);
      if (glow) {
        const gw = smooth(0.45, 1, f);
        if (gw > 0) disc(glow, size, cx, cy, rad * 1.25, r * gw, g * gw, b * gw, 0);
      }
    }
    if (glow) {
      const tmp = new Float32Array(N * 3);
      const br = Math.max(1, Math.round(step * 0.75));
      for (let pass = 0; pass < 3; pass++) {
        blurPass(glow, tmp, size, br, true);
        blurPass(tmp, glow, size, br, false);
      }
      const gain = glowAmt * 1.7;
      for (let p = 0; p < N * 3; p++) buf[p] += glow[p] * gain;
    }
    const rgba = new Uint8ClampedArray(N * 4);
    for (let p = 0; p < N; p++) {
      rgba[p * 4] = buf[p * 3];
      rgba[p * 4 + 1] = buf[p * 3 + 1];
      rgba[p * 4 + 2] = buf[p * 3 + 2];
      rgba[p * 4 + 3] = 255;
    }
    return rgba;
  }
}

/** Anti-aliased disc. `blend` 1 mixes over the buffer, 0 adds into it (glow layer). */
function disc(buf, size, cx, cy, rad, r, g, b, blend) {
  const x0 = Math.max(0, Math.floor(cx - rad - 1)), x1 = Math.min(size - 1, Math.ceil(cx + rad + 1));
  const y0 = Math.max(0, Math.floor(cy - rad - 1)), y1 = Math.min(size - 1, Math.ceil(cy + rad + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const cov = clamp(rad - Math.hypot(x + 0.5 - cx, y + 0.5 - cy) + 0.5);
      if (cov <= 0) continue;
      const p = (y * size + x) * 3;
      if (blend) {
        buf[p] = mix(buf[p], r, cov);
        buf[p + 1] = mix(buf[p + 1], g, cov);
        buf[p + 2] = mix(buf[p + 2], b, cov);
      } else {
        buf[p] = Math.max(buf[p], r * cov);
        buf[p + 1] = Math.max(buf[p + 1], g * cov);
        buf[p + 2] = Math.max(buf[p + 2], b * cov);
      }
    }
  }
}

/** One box-blur pass (running sum) along rows or columns of a square RGB float image. */
function blurPass(src, dst, size, r, horizontal) {
  const inv = 1 / (2 * r + 1);
  const item = horizontal ? 3 : size * 3;
  const line = horizontal ? size * 3 : 3;
  for (let l = 0; l < size; l++) {
    const base = l * line;
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let i = 0; i <= r && i < size; i++) sum += src[base + i * item + c];
      for (let i = 0; i < size; i++) {
        dst[base + i * item + c] = sum * inv;
        const add = i + r + 1, rem = i - r;
        if (add < size) sum += src[base + add * item + c];
        if (rem >= 0) sum -= src[base + rem * item + c];
      }
    }
  }
}

/**
 * Renders one seamless loop: springs are warmed up for `warm` whole loops first, so the
 * last frame flows into the first.
 */
export function renderLoop(scene, size, frames, loopSeconds, warm = 2) {
  const dt = loopSeconds / frames;
  scene.reset();
  for (let w = 0; w < warm; w++) for (let i = 0; i < frames; i++) scene.step((i / frames) * TAU, dt);
  const out = [];
  for (let i = 0; i < frames; i++) {
    scene.step((i / frames) * TAU, dt);
    out.push(scene.render(size));
  }
  return out;
}

/** A single settled frame at loop position `at` (0..1). */
export function renderStill(scene, size, at, frames = 40, loopSeconds = 2.4) {
  const dt = loopSeconds / frames;
  scene.reset();
  const stop = Math.round(at * frames);
  for (let i = 0; i < frames * 2 + stop; i++) scene.step(((i % frames) / frames) * TAU, dt);
  scene.step((stop / frames) * TAU, dt);
  return scene.render(size);
}
