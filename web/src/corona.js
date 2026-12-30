// Beside the left edge of the Earth: the mean of what is shown along each circle of latitude, standing
// on the globe's outline exactly where that latitude reaches it. So the figure needs no axis.
import { SURFACES, keyOf, formatValue } from "./scene.js";
import { rampColor } from "./colormap.js";

const D = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), LONG = 46;
// Height on the outline (sine, +1 at the top) at which a latitude reaches the horizon of an eye above
// lat0 at a distance of dist globe radii; beyond ±1 it never does.
export const limbSine = (lat, lat0, dist) => (Math.sin(lat * D) - Math.sin(lat0 * D) / dist) / (Math.sqrt(1 - 1 / (dist * dist)) * Math.cos(lat0 * D));
let show = 0;
// The spin of the water is measured against the Earth's own turning, which is nothing at the equator.
// So it has no value there (shaders.js, pelagos/diagnostics.py). Where it ends is drawn as what it is, a limit:
// a fade would pass for water that does not turn.
export function equator(core, ink, walls = []) {
  const { cam } = core; if (core.S.scene.surface !== "rossby" || cam.map || core.cut?.active) return;
  const row = (lat) => { const p = []; for (let d = -88; d <= 88; d += 4) p.push([lat, cam.lon + d]); return p; };
  for (const lat of [-5, 5]) ink.path(row(lat), { color: "rgba(214,220,226,0.5)", width: 1 });
  const a = core.locate(5, cam.lon), b = core.locate(-5, cam.lon), m = core.locate(0, cam.lon); if (!a || !b || !m || b[1] - a[1] < 26) return;
  const size = 13, t = "within 5° of the equator: not defined", w = ink.measure(t, size) / 2; if (m[0] - w > 8 && m[0] + w < innerWidth - 8 && !walls.some((q) => m[0] + w > q[0] && m[0] - w < q[2] && m[1] + 10 > q[1] && m[1] - 10 < q[3])) ink.text(t, m[0], m[1], { size, align: "center", color: "#c3ccd1" });
}
// walls: boxes of text the figure's number must not touch; it is left out there, the bars remain.
export function corona(core, ink, dt, wanted, walls = []) {
  const { cam } = core, limb = cam.limb(), key = keyOf(core.S.scene), whole = limb && core.fitted / cam.dist < 1.12, d = key && wanted && whole ? core.zonal(key.id) : null;
  show += ((d ? 1 : 0) - show) * (1 - Math.exp(-dt * 6)); if (!d || show < 0.02) return;
  const f = SURFACES[key.id], ramp = core.ramp(key.id), most = Math.max(...d.map((x) => (Number.isFinite(x[1]) ? Math.abs(x[1]) : 0))) || 1, g = ink._on(), here = core.S.hover; let top = null;
  g.setLineDash([]); g.lineCap = "butt";
  for (const [lat, m] of d) {
    const s = limbSine(lat, cam.lat, cam.dist); if (Math.abs(s) > 0.66 || !Number.isFinite(m)) continue;
    const c = Math.sqrt(1 - s * s), at = (r) => [limb.x - c * (limb.r + r), limb.y - s * (limb.r + r)], long = 2 + (LONG * Math.abs(m)) / most, lit = here && Math.abs(here[0] - lat) < 1.5;
    g.globalAlpha = show * (lit ? 1 : 0.62) * Math.min(1, (0.66 - Math.abs(s)) * 9); g.strokeStyle = `rgb(${rampColor(ramp, key.pos(clamp((m - key.lo) / (key.hi - key.lo), 0, 1)))})`; g.lineWidth = lit ? 5 : 2.5;
    g.beginPath(); g.moveTo(...at(9)); g.lineTo(...at(9 + long)); g.stroke(); if (!top || Math.abs(m) > Math.abs(top.m)) top = { m, p: at(15 + long), lat };
    if (lit) ink.text(`${formatValue(key.id, m)}`, ...at(16 + long), { size: 13, align: "right", color: "#fff" });
  }
  g.globalAlpha = show; if (top && !here) {
    const t = `${formatValue(key.id, top.m)} ${f.unit}`, [x, y] = top.p, w = ink.measure(t, 13);
    if (!walls.some((q) => x > q[0] && x - w < q[2] + 4 && y + 9 > q[1] && y - 9 < q[3])) ink.text(t, x, y, { slope: 14, size: 13, align: "right", color: "#c3ccd1" });
  }
  for (const lat of [60, 30, 0, -30, -60]) { const s = limbSine(lat, cam.lat, cam.dist); if (Math.abs(s) > 0.66) continue; const c = Math.sqrt(1 - s * s); ink.text(lat ? `${Math.abs(lat)}°` : "0°", limb.x - c * (limb.r - 6), limb.y - s * (limb.r - 6), { size: 11, align: "left", color: "rgba(214,220,226,0.75)" }); }
  g.globalAlpha = 1;
}

// ---------------------------------------------------------------- the same scale, folded up
// In the story the instruments are away. What stays of them is this figure, short, around the equator at the right edge of the Earth, floating a
// little: how fast the water runs on each circle of latitude, in the colour of its speed. "explore" stands beside it, and unfolds the rest.
const NEARBY = 0.40, STEP = 3, CALM = [0.62, 0.7, 0.78, 0.86, 0.94, 1], lens = new Map(); let last = null;
// Where it lies on the window: s: how high on the edge its middle is, x, y: that point; null where the globe has no edge (from near, or in a slanting view).
export function foldOf(core) {
  const { cam } = core, l = cam.map || cam.pose || core.guest?.solo?.() ? null : cam.limb(); if (!l) return null; const s = clamp(limbSine(0, cam.lat, cam.dist), -0.42, 0.42), c = Math.sqrt(1 - s * s); return { l, s, x: l.x + c * l.r, y: l.y - s * l.r };
}
// The mean speed on each circle, as a share of the largest; even strokes until the currents are there.
function speeds(core, dt) {
  const d = core.zonal("cspeed"); if (d) last = d; const near = (last || []).filter((q) => Math.abs(q[0]) <= 60 && Number.isFinite(q[1])), most = Math.max(1e-6, ...near.map((q) => q[1])), k = 1 - Math.exp(-dt * 5);
  for (let lat = -60; lat <= 60; lat += STEP) { const q = near.find((x) => x[0] === lat), to = q ? q[1] / most : last ? 0.1 : 0.34, was = lens.get(lat) ?? to; lens.set(lat, was + (to - was) * k); } return lens;
}
const inkOf = (core, v) => { const r = core.ramp("cspeed"), rgb = rampColor(r, CALM[Math.min(5, Math.floor(6 * v))]); return `rgb(${rgb})`; };
// lit: 0 to 1, a hand is on it: it opens. room: how many pixels there are to the right of the edge. Returns how far it reaches.
export function folded(core, ink, f, { dt = 0.016, show = 1, lit = 0, t = 0, room = 60 } = {}) {
  const long = Math.min(34, room - 10); if (show <= 0.01 || long < 4) return 0; const { cam } = core, g = ink._on(), reach = NEARBY * (1 + 0.45 * lit); g.save(); g.setLineDash([]); g.lineCap = "round"; g.lineWidth = 2.6 + 0.6 * lit;
  for (const [lat, v] of speeds(core, dt)) {
    const s = limbSine(lat, cam.lat, cam.dist), far = Math.abs(s - f.s) / reach; if (far >= 1 || Math.abs(s) > 0.97) continue; const c = Math.sqrt(1 - s * s), off = 9 + 3 * lit + (core.still ? 0 : 1.8 * Math.sin(1.1 * t - 0.09 * lat)), w = (3 + (long - 3) * v) * (1 - 0.45 * far * far), at = (r) => [f.l.x + c * (f.l.r + r), f.l.y - s * (f.l.r + r)];
    g.globalAlpha = show * Math.min(1, 2.4 * (1 - far)); g.strokeStyle = inkOf(core, v); g.beginPath(); g.moveTo(...at(off)); g.lineTo(...at(off + w)); g.stroke();
  }
  g.restore(); return 12 + long;
}
// Where the globe has no edge: a slice of it, small, with the same scale.
export function foldedSmall(core, ink, x, y, { dt = 0.016, show = 1, lit = 0, t = 0 } = {}) {
  if (show <= 0.01) return; const g = ink._on(), R = 17, X = x - 21, d = speeds(core, dt); g.save(); g.setLineDash([]); g.lineCap = "round"; g.globalAlpha = 0.75 * show; g.strokeStyle = "#f3f6f7"; g.lineWidth = 1.3; g.beginPath(); g.arc(X, y, R, -0.72, 0.72); g.stroke(); g.lineWidth = 2.2;
  for (let i = -3; i <= 3; i++) { const v = d.get(9 * i) ?? 0.4, a = -0.215 * i, r = R + 4 + lit + (core.still ? 0 : 0.6 * Math.sin(1.1 * t - 0.8 * i)), w = 3 + 9 * v * (1 + 0.2 * lit); g.globalAlpha = show; g.strokeStyle = inkOf(core, v); g.beginPath(); g.moveTo(X + r * Math.cos(a), y + r * Math.sin(a)); g.lineTo(X + (r + w) * Math.cos(a), y + (r + w) * Math.sin(a)); g.stroke(); } g.restore();
}
