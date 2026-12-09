// Builds docs/playground.html: the artwork engine (dotfield.mjs) running live in the browser,
// with sliders and previews at the size Discord really shows them. Self-contained, open the
// file directly, no server needed. Move the mouse over the big preview to drive the cursor.
//
//   node scripts/build-playground.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Inline the engine as plain script: strip `export` so it works from file:// (no module fetch).
const engine = fs.readFileSync(path.join(root, "scripts", "dotfield.mjs"), "utf8").replace(/^export /gm, "");

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Presence Playground</title>
<style>
  :root {
    --bg: #0b0c10; --panel: #13151b; --line: #22262f; --text: #e6e8ee; --muted: #8a90a0;
    --accent: #8b96ff; --card: #232428; --card-text: #dbdee1; --card-muted: #b5bac1;
    color-scheme: dark;
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 13px/1.45 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { display: grid; grid-template-columns: 300px 1fr; gap: 20px; padding: 20px; max-width: 1200px; margin: 0 auto; }
  @media (max-width: 820px) { main { grid-template-columns: 1fr; padding: 16px; } }
  h1 { font-size: 15px; margin: 0 0 2px; letter-spacing: .01em; }
  .sub { color: var(--muted); margin: 0 0 16px; }
  .panel { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 14px; }
  .group + .group { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--line); }
  .group h2 { font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); margin: 0 0 8px; font-weight: 600; }
  label.row { display: grid; grid-template-columns: 84px 1fr 38px; align-items: center; gap: 8px; margin: 6px 0; }
  label.row span:last-child { text-align: right; color: var(--muted); font-variant-numeric: tabular-nums; }
  input[type=range] { width: 100%; accent-color: var(--accent); }
  select, button { width: 100%; background: #1b1e26; color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 7px 9px; font: inherit; }
  button { cursor: pointer; margin-top: 8px; }
  button:hover { border-color: var(--accent); }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .stage { display: grid; grid-template-columns: auto 1fr; gap: 20px; align-items: start; }
  @media (max-width: 820px) { .stage { grid-template-columns: 1fr; } }
  canvas { display: block; image-rendering: auto; }
  #big { width: 320px; height: 320px; border-radius: 16px; cursor: crosshair; max-width: 100%; }
  .hint { color: var(--muted); font-size: 12px; margin-top: 8px; max-width: 320px; }
  .discord { background: var(--card); border-radius: 8px; padding: 12px; width: 300px; max-width: 100%; color: var(--card-text); }
  .discord .label { font-size: 12px; font-weight: 600; color: var(--card-muted); margin-bottom: 8px; }
  .discord .body { display: flex; gap: 12px; align-items: center; }
  .discord .art { position: relative; width: 80px; height: 80px; flex: none; }
  .discord .art canvas.large { width: 80px; height: 80px; border-radius: 8px; }
  .discord .art canvas.small { position: absolute; right: -4px; bottom: -4px; width: 28px; height: 28px; border-radius: 50%; border: 3px solid var(--card); box-sizing: content-box; }
  .discord .title { font-weight: 700; font-size: 14px; color: #fff; }
  .discord .line { font-size: 13px; }
  .strip { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 18px; }
  .strip figure { margin: 0; text-align: center; }
  .strip canvas { width: 80px; height: 80px; border-radius: 8px; }
  .strip figcaption { color: var(--muted); font-size: 11px; margin-top: 4px; }
  .strip figure.on canvas { outline: 2px solid var(--accent); outline-offset: 2px; }
  .muted { color: var(--muted); }
  textarea { width: 100%; height: 90px; margin-top: 8px; background: #0f1116; color: var(--muted); border: 1px solid var(--line); border-radius: 8px; font: 11px ui-monospace, monospace; padding: 8px; display: none; }
</style>
</head>
<body>
<main>
  <aside class="panel">
    <h1>Presence Playground</h1>
    <p class="sub">The same engine that renders the GIFs, live.</p>
    <div class="group">
      <h2>Artwork</h2>
      <div class="pair">
        <select id="family"></select>
        <select id="mood"></select>
      </div>
      <label class="row" style="grid-template-columns: 84px 1fr"><span>Companion</span><select id="partner"></select></label>
    </div>
    <div class="group" id="large-controls"><h2>Large image</h2></div>
    <div class="group" id="small-controls"><h2>Badge</h2></div>
    <div class="group">
      <h2>Time</h2>
      <label class="row"><span>Loop (s)</span><input type="range" id="loop" min="1" max="6" step="0.1" value="2.4"><span id="loop-v">2.4</span></label>
      <button id="copy">Copy settings as JSON</button>
      <textarea id="out" readonly></textarea>
    </div>
  </aside>
  <section>
    <div class="stage">
      <div>
        <canvas id="big" width="320" height="320"></canvas>
        <p class="hint">Move the mouse over the preview to drive the cursor yourself. Releasing it hands control back to the phase's own path.</p>
      </div>
      <div>
        <div class="discord">
          <div class="label">Playing</div>
          <div class="body">
            <div class="art"><canvas class="large" id="card-large" width="160" height="160"></canvas><canvas class="small" id="card-small" width="96" height="96"></canvas></div>
            <div>
              <div class="title">T3 Code</div>
              <div class="line" id="card-phase">Thinking</div>
              <div class="line" id="card-model">Claude Opus 5.5</div>
              <div class="line muted">00:16 elapsed</div>
            </div>
          </div>
        </div>
        <p class="hint">Actual Discord size: 80 px image, 28 px badge.</p>
      </div>
    </div>
    <div class="strip" id="strip"></div>
  </section>
</main>
<script>
${engine}

// ── playground UI ──────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
const MODELS = { t3code: "GPT-6 Luna", claude: "Claude Opus 5.5", openai: "GPT-5.5 Codex", gemini: "Gemini 3 Pro", cursor: "Cursor Agent", opencode: "OpenCode" };
const BADGE_FOR = { default: "phase-working", thinking: "phase-thinking", working: "phase-working", editing: "phase-editing", command: "phase-command", waiting: "phase-waiting", idle: "phase-idle" };
const MOOD_LIST = ["default", ...MOOD_KEYS, "parallel", "subagent"];
BADGE_FOR.parallel = "phase-working";
BADGE_FOR.subagent = "phase-working";
const large = { ...PRESETS.large }, small = { ...PRESETS.small };
const duo = { ...PRESETS.duo };
let family = "claude", partner = "openai", mood = "thinking", loopS = 2.4;
/** Art and settings for a mood: the two-mark moods draw the companion too. */
const sceneFor = (m) =>
  m === "parallel"
    ? new DotScene({ kind: "mark", art: duoArt(marks[family], marks[partner]), mood: moods[m], opts: duo })
    : m === "subagent"
      ? new DotScene({ kind: "mark", art: subArt(marks[family], marks[partner]), mood: moods[m], opts: duo })
      : new DotScene({ kind: "mark", art: marks[family], mood: moods[m], opts: large });

const SLIDERS = [
  ["grid", "Grid", 8, 36, 1],
  ["dotMin", "Dot min", 0, 0.4, 0.01],
  ["dotMax", "Dot max", 0.2, 0.7, 0.01],
  ["depth", "Depth", 0.04, 0.4, 0.01],
  ["wobble", "Wobble", 0, 2, 0.05],
  ["flow", "Flow", 0, 3, 0.05],
  ["cursor", "Cursor", 0, 2, 0.05],
  ["glow", "Glow", 0, 2, 0.05],
];
function controls(host, target, skip, onChange) {
  for (const [key, label, min, max, step] of SLIDERS) {
    if (skip.includes(key)) continue;
    const row = document.createElement("label");
    row.className = "row";
    row.innerHTML = '<span>' + label + '</span><input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + target[key] + '"><span>' + target[key] + '</span>';
    const input = row.querySelector("input"), out = row.lastChild;
    input.addEventListener("input", () => {
      target[key] = Number(input.value);
      out.textContent = input.value;
      onChange(key);
    });
    host.appendChild(row);
  }
}

for (const k of Object.keys(marks)) $("family").add(new Option(marks[k].label, k));
for (const k of MOOD_LIST) $("mood").add(new Option(moods[k].label, k));
for (const k of Object.keys(marks)) $("partner").add(new Option(marks[k].label, k));
$("partner").value = partner;
$("partner").onchange = (e) => { partner = e.target.value; build(); };
$("family").value = family;
$("mood").value = mood;

let main, badge, strip = [];
function build() {
  main = sceneFor(mood);
  badge = new DotScene({ kind: "badge", art: badges[BADGE_FOR[mood]], opts: small });
  const host = $("strip");
  host.innerHTML = "";
  strip = MOOD_LIST.map((m) => {
    const fig = document.createElement("figure");
    const c = document.createElement("canvas");
    c.width = c.height = 160;
    fig.append(c, Object.assign(document.createElement("figcaption"), { textContent: moods[m].label }));
    fig.className = m === mood ? "on" : "";
    fig.onclick = () => { mood = m; $("mood").value = m; build(); };
    host.appendChild(fig);
    return { scene: sceneFor(m), canvas: c };
  });
  $("card-phase").textContent = mood === "subagent" ? "Delegating to subagents" : mood === "parallel" ? "Working · +1 more running" : moods[mood === "default" ? "working" : mood].label;
  $("card-model").textContent = MODELS[family];
}
function retune(scenes, opts, key) {
  for (const s of scenes) {
    s.opts[key] = opts[key];
    if (key === "grid") s.build();
  }
}
// Two-mark scenes keep their own (finer) preset.
controls($("large-controls"), large, [], (key) => retune([main, ...strip.map((x) => x.scene)].filter((s) => !s.art.link), large, key));
controls($("small-controls"), small, ["depth", "wobble", "cursor"], (key) => retune([badge], small, key));
$("family").onchange = (e) => { family = e.target.value; build(); };
$("mood").onchange = (e) => { mood = e.target.value; build(); };
$("loop").oninput = (e) => { loopS = Number(e.target.value); $("loop-v").textContent = e.target.value; };
$("copy").onclick = async () => {
  const json = JSON.stringify({ large, small }, null, 2);
  const out = $("out");
  out.style.display = "block";
  out.value = json;
  out.select();
  try { await navigator.clipboard.writeText(json); $("copy").textContent = "Copied"; } catch { $("copy").textContent = "Select and copy below"; }
  setTimeout(() => ($("copy").textContent = "Copy settings as JSON"), 1500);
};

const big = $("big");
big.addEventListener("pointermove", (e) => {
  const r = big.getBoundingClientRect();
  main.pointer = [((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2];
});
big.addEventListener("pointerleave", () => (main.pointer = null));

function paint(canvas, rgba, size) {
  const ctx = canvas.getContext("2d");
  if (canvas.width !== size) canvas.width = canvas.height = size;
  ctx.putImageData(new ImageData(rgba, size, size), 0, 0);
}

build();
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = (((now / 1000) / loopS) % 1) * TAU;
  main.step(t, dt);
  const img = main.render(320);
  paint(big, img, 320);
  paint($("card-large"), main.render(160), 160);
  badge.step(t, dt);
  paint($("card-small"), badge.render(96), 96);
  for (const s of strip) {
    s.scene.step(t, dt);
    paint(s.canvas, s.scene.render(160), 160);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
</script>
</body>
</html>
`;

fs.mkdirSync(path.join(root, "docs"), { recursive: true });
fs.writeFileSync(path.join(root, "docs", "playground.html"), html);
console.log("  docs/playground.html");
