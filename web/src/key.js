// The map key: the colours with their numbers, above them how much of the Earth has each value, and a
// needle at the value under the hand.
import { SURFACES, keyOf, formatValue } from "./scene.js";
import { rampColor } from "./colormap.js";
import { spread, valueAt } from "./parts.js";
import { letters } from "./hand.js";

export function drawKey(core, cv) {
  const key = keyOf(core.S.scene); cv.hidden = !key; if (!key) return;
  const { id, lo, hi, pos } = key, f = SURFACES[id], ramp = core.ramp(id);
  const w = cv.clientWidth, h = cv.clientHeight, k = Math.min(2, devicePixelRatio || 1), g = cv.getContext("2d"), X = (v) => ((v - lo) / (hi - lo)) * w, base = h - 30;
  if (!w) return;
  if (cv.width !== Math.round(w * k)) cv.width = Math.round(w * k); if (cv.height !== Math.round(h * k)) cv.height = Math.round(h * k);
  g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); g.font = letters(12); g.textBaseline = "alphabetic";
  const bars = spread(core, id, hi), v = valueAt(core, id), ok = Number.isFinite(v), here = ok ? Math.min(w - 1, Math.max(1, X(v))) : 0;
  if (bars) bars.forEach((x, i) => { const t = (base - 18) * Math.sqrt(x); g.fillStyle = `rgb(${rampColor(ramp, pos((i + 0.5) / bars.length))})`; g.globalAlpha = 0.75; g.fillRect((i * w) / bars.length, base - 3 - t, w / bars.length - 1, t); });
  g.globalAlpha = 1;
  for (let i = 0; i < 96; i++) { g.fillStyle = `rgb(${rampColor(ramp, pos((i + 0.5) / 96))})`; g.fillRect((i * w) / 96, base, w / 96 + 0.6, 9); }
  for (const [x, al] of [[lo, "left"], [(lo + hi) / 2, "center"], [hi, "right"]]) { g.textAlign = al; g.fillStyle = "#a9b4bb"; g.fillText(`${formatValue(id, x)}${al === "right" ? ` ${f.unit}` : ""}`, X(x), h - 5); }
  g.textAlign = "left"; g.fillStyle = "#a9b4bb"; const t = ok ? `${formatValue(id, v)} ${f.unit}` : "", room = w - (t ? g.measureText(t).width + 10 : 0), name = key.trails ? `Colour of the trails: ${f.label}` : f.title;
  g.fillText(g.measureText(name).width > room ? f.label : name, 0, 11);
  if (ok) {
    g.fillStyle = "#fff"; g.fillRect(here - 0.75, 18, 1.5, base - 9);
    g.textAlign = "right"; g.fillText(t, w, 11);
  }
}
