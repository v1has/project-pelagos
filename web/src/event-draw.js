// How each kind of layer of an event is drawn, and in which colour each voice speaks. What was seen is white and filled; what
// was forecast at the time is violet; what was computed afterwards is green-blue; what a visitor changed is magenta. Shore on
// which people found oil is orange, and nothing computed ever is.
import { HUE } from "./diagram.js";
export const HIT = "#ff8a5c", PALE = "#aab6be", TRUE = "#f4efe2";          // coast that is reached, how it was before, what was measured

export const INK = { seen: TRUE, forecast: HUE.balance, computed: HUE.model, whatif: HUE.you, found: HIT, pale: PALE };
const clock = (h) => { const d = new Date(h * 3.6e6); return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; };
export const dayOf = (h, year = false) => new Date(h * 3.6e6).toLocaleString("en-GB", { day: "numeric", month: "long", timeZone: "UTC", ...(year ? { year: "numeric" } : {}) });
export const stamp = (h) => `${dayOf(h)}, ${clock(h)} UTC`;
export const LEVEL = [null, "rgba(255,138,92,0.45)", "#ff8a5c", "#ff6b3d", "#ff3f1f"];
const rgba = (hex, a) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")},${a})`;

export const DRAW = {
  // The images of the last day and a half, the newest brightest: {t}. Or one of them alone: {item, ink, empty}.
  shapes(pen, y, { t = 0, item = null, color = INK[y.voice], fill = 0.2, width = 1.5, last = 36 }) {
    if (item) { pen.shape(item.rings, { fill: rgba(color, fill), color, width }); return null; }
    let newest = null; for (const x of y.items) { const age = t - x.h; if (age < 0 || age > last || !x.rings.length) continue; const a = (1 - age / last) ** 1.3; pen.shape(x.rings, { fill: rgba(color, 0.05 + 0.27 * a), color: rgba(color, 0.12 + 0.75 * a), width: 1.1 }); newest = x; } return newest;
  },
  marks(pen, y, { t }) {
    const p = pen.locate(...y.marks[0].at), q = pen.locate(y.marks[0].at[0] + 0.02, y.marks[0].at[1]), r = Math.max(1.3, Math.min(6, p && q ? 0.75 * Math.hypot(p[0] - q[0], p[1] - q[1]) : 1.3)); let walked = 0, found = 0;
    for (const m of y.marks) { if (m.h[0] > t) continue; walked++; let k = 0; for (let j = 1; j < m.h.length; j++) if (m.h[j] <= t) k = j; if (k) found++; pen.dot(...m.at, k ? { r: r * (0.75 + 0.12 * k), fill: LEVEL[k] || LEVEL.at(-1) } : { r: r * 0.6, fill: "rgba(170,182,190,0.55)" }); } return { walked, found };
  },
  // Where something was measured, and how much later or sooner the model had it: a ring that fills when it arrives.
  stations(pen, y, { t, start }) { for (const s of y.items) { const h = t - start, p = pen.dot(s.lat, s.lon, { r: 5, fill: s.seen !== null && h >= s.seen ? INK.seen : "#04060a", ring: s.computed !== null && h >= s.computed ? INK.computed : INK.pale, width: 2 }); if (p) pen.text(s.name, p[0] + 9, p[1], { size: 13 }); } },
};
// Is a place in what is seen of a layer, how often, and when first and last?
export function seenAt(y, la, lo, inside) { const hit = y.items.filter((x) => x.rings.length && inside(x.rings, la, lo)); return { n: hit.length, of: y.items.length, first: hit[0]?.h, last: hit.at(-1)?.h }; }
// What each kind of layer has to say about a place that is pressed: a sentence, or null if the place is none of its business.
// y.what: what was looked for ("oil"). near(place): km from the place pressed. o: {land, inside}.
const nearest = (list, place, near, most) => { let best = null, d = most; for (const x of list) { const k = near(place(x)); if (k < d) { d = k; best = x; } } return best; };
export const ASK = {
  marks(y, ll, near, { land, t = Infinity }) {
    const m = nearest(y.marks, (x) => x.at, near, 6); if (!m || m.h[0] > t) return land ? "No survey within 6 km of here in our records. That does not mean there was nothing." : null; let k = 0; m.h.forEach((h, j) => { if (Number.isFinite(h) && h <= t && j) k = j; });
    return k ? `This shore: first walked ${dayOf(m.h[0])}. ${y.what || "It"} found from ${dayOf(m.h[1])}, at worst “${y.levels[k]}”.` : `This shore was walked from ${dayOf(m.h[0])}. Nothing had been recorded here by this date.`;
  },
  shapes(y, ll, near, { inside, land }) { if (land) return null; const s = seenAt(y, ...ll, inside), what = y.what || "It"; return s.n ? `${what} was seen here in ${s.n} of ${s.of} images: first ${stamp(s.first)}${s.n > 1 ? `, last ${stamp(s.last)}` : ""}.` : `${what} was seen here in none of the ${s.of} images. Not every image looked here, and which did is not recorded.`; },
  stations(y, ll, near) { const s = nearest(y.items, (x) => [x.lat, x.lon], near, 150), h = (x) => (x === null ? "not recorded" : `after ${x.toFixed(1)} hours`); return s ? `${s.name}: seen ${h(s.seen)}, computed ${h(s.computed)}.` : null; },
};
