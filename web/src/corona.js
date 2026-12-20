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
export function equator(core, ink) {
  const { cam } = core; if (core.S.scene.surface !== "rossby" || cam.map || core.cut?.active) return;
  const row = (lat) => { const p = []; for (let d = -88; d <= 88; d += 4) p.push([lat, cam.lon + d]); return p; };
  for (const lat of [-5, 5]) ink.path(row(lat), { color: "rgba(214,220,226,0.5)", width: 1 });
  const a = core.locate(5, cam.lon), b = core.locate(-5, cam.lon), m = core.locate(0, cam.lon); if (!a || !b || !m || b[1] - a[1] < 26) return;
  const size = 13, t = "within 5° of the equator: not defined", w = ink.measure(t, size) / 2; if (m[0] - w > 8 && m[0] + w < innerWidth - 8) ink.text(t, m[0], m[1], { size, align: "center", color: "#c3ccd1" });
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
