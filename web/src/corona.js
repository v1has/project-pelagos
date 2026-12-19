// Beside the left edge of the Earth: the mean of what is shown along each circle of latitude, standing
// on the globe's outline exactly where that latitude reaches it. So the figure needs no axis.
import { SURFACES, keyOf, formatValue } from "./scene.js";
import { rampColor } from "./colormap.js";

const D = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), LONG = 46;
// Height on the outline (sine, +1 at the top) at which a latitude reaches the horizon of an eye above
// lat0 at a distance of dist globe radii; beyond ±1 it never does.
export const limbSine = (lat, lat0, dist) => (Math.sin(lat * D) - Math.sin(lat0 * D) / dist) / (Math.sqrt(1 - 1 / (dist * dist)) * Math.cos(lat0 * D));
let show = 0;
export function corona(core, ink, dt, wanted) {
  const { cam } = core, limb = cam.limb(), key = keyOf(core.S.scene), whole = limb && core.fitted / cam.dist < 1.12, d = key && wanted && whole ? core.zonal(key.id) : null;
  show += ((d ? 1 : 0) - show) * (1 - Math.exp(-dt * 6)); if (!d || show < 0.02) return;
  const f = SURFACES[key.id], ramp = core.ramp(key.id), most = Math.max(...d.map((x) => (Number.isFinite(x[1]) ? Math.abs(x[1]) : 0))) || 1, g = ink._on(), here = core.S.hover; let top = null;
  g.setLineDash([]); g.lineCap = "butt";
  for (const [lat, m] of d) {
    const s = limbSine(lat, cam.lat, cam.dist); if (Math.abs(s) > 0.66 || !Number.isFinite(m)) continue;
    const c = Math.sqrt(1 - s * s), at = (r) => [limb.x - c * (limb.r + r), limb.y - s * (limb.r + r)], long = 2 + (LONG * Math.abs(m)) / most, lit = here && Math.abs(here[0] - lat) < 1.5;
    g.globalAlpha = show * (lit ? 1 : 0.62) * Math.min(1, (0.66 - Math.abs(s)) * 9); g.strokeStyle = `rgb(${rampColor(ramp, key.pos(clamp((m - key.lo) / (key.hi - key.lo), 0, 1)))})`; g.lineWidth = lit ? 5 : 2.5;
    g.beginPath(); g.moveTo(...at(9)); g.lineTo(...at(9 + long)); g.stroke(); if (!top || Math.abs(m) > Math.abs(top.m)) top = { m, p: at(15 + long), lat };
    if (lit) ink.text(`${formatValue(key.id, m)}`, ...at(16 + long), { face: "voice", size: 13, align: "right", color: "#fff" });
  }
  g.globalAlpha = show; if (top && !here) { ink.text(`${formatValue(key.id, top.m)} ${f.unit}`, ...top.p, { face: "voice", italic: true, size: 13, align: "right", color: "#c9c4b6" }); }
  for (const lat of [60, 30, 0, -30, -60]) { const s = limbSine(lat, cam.lat, cam.dist); if (Math.abs(s) > 0.66) continue; const c = Math.sqrt(1 - s * s); ink.text(lat ? `${Math.abs(lat)}°` : "0°", limb.x - c * (limb.r - 6), limb.y - s * (limb.r - 6), { face: "voice", size: 11, align: "left", color: "rgba(214,220,226,0.75)" }); }
  g.globalAlpha = 1;
}
