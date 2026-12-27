// Prototype: one gesture for everything that drifts. The real page runs untouched in a frame; this adds to it from outside.
// Hold the sea and dye goes in, as now. Then, at the same place and hour, one may also let go oil, a person or a raft: the same
// currents, and what differs is what the wind does to them. One at a time beside the dye: three together hid each other. Not published. ?coast=0 leaves the coast of the page as it is.
//
//   dye          a passive tracer: the water itself. release.js, as the page does it
//   oil, person, raft   drift-engine.js, the engine of Adrift: the water and a share of the wind; ends where it meets land
//   ageing of oil, and the crowd of doubts: not here, and said so
import { drift, disc, THINGS, ASHORE, LEFT } from "../src/drift-engine.js";
import { Forcing } from "../src/drift-data.js";
import { loadShore } from "../src/shore.js";
import { Dye, INKS } from "../src/dye.js";
import { distanceKm } from "../src/release.js";
import { latLonToXyz } from "../src/geo.js";
import { loadCoast, Detail, landIn } from "./coast.js";

Object.assign(INKS, { oil: [[0.98, 0.72, 0.26], [0.80, 0.42, 0.10]], person: [[1, 1, 1], [0.78, 0.86, 1]], raft: [[0.62, 1, 0.76], [0.20, 0.74, 0.48]] });
const NAMES = { oil: "oil", person: "a person", raft: "a raft" }, frame = document.getElementById("page"), q = new URLSearchParams(location.search);
frame.src = `../index.html${location.search.replace(/[?&]coast=0/, "") || "?autorot=0"}`;
const core = await new Promise((ok) => { const t = setInterval(() => { const c = frame.contentWindow?.__pelagos; if (c?.src) { clearInterval(t); ok(c); } }, 60); }), doc = frame.contentDocument;
const shore = loadShore("../data/shore"), detail = q.get("coast") === "0" ? null : await loadCoast().then(async (c) => { const d = new Detail(frame.contentWindow, core, c); await d.begin(); return d; });
let force = null, going = new Map(), busy = "", run = null, asked = 0;

// Everything is drawn where the page draws its dye, on the same clock.
function hook() { const d = core.dye; if (!d || d.hooked) return; d.hooked = true; const own = d.draw; d.draw = function (...a) { own.apply(this, a); for (const x of going.values()) x.dye.draw(...a); }; }
const clear = () => { going.clear(); asked++; busy = ""; };
export async function letGo(thing) {
  const r = core.dye?.run; if (!r || r.ink !== "water" || r.error) return null; const turn = asked, had = going.get(thing); if (had) { going.delete(thing); draw(); return null; }
  busy = thing; draw(); force ||= new Forcing(core.src.ocean, core.src.ref);
  const [land] = await Promise.all([shore, force.load(r.t0, r.t0 + r.hours)]); if (turn !== asked || core.dye.run !== r) return null;
  const n = core.mobile ? 700 : 1500, t = performance.now(), w = detail?.look(r.lat, r.lon), [la, lo] = disc(r.lat, r.lon, r.km, n), [cur, wind] = force.films(r.lat, r.lon, r.t0, r.t0 + r.hours);
  const o = drift(la, lo, r.t0, r.hours, cur, wind, THINGS[thing], { land: w ? landIn(w, land.land) : land.land, frozen: r.frozen }), pos = new Float32Array(3 * n * (r.hours + 1)), share = new Float32Array(n).map((_, i) => Math.sqrt((i + 0.5) / n));
  for (let h = 0; h <= r.hours; h++) for (let i = 0; i < n; i++) if (!(o.fate[i] === LEFT && o.when[i] <= h) && !(o.fate[i] === ASHORE && o.when[i] === 0)) pos.set(latLonToXyz(o.lat[h * n + i], o.lon[h * n + i]), 3 * (h * n + i));
  const dye = new Dye(core.gl, { n }); dye.show({ pos, q: share, hours: r.hours, lat: r.lat, lon: r.lon, km: r.km, t0: r.t0, ink: thing }); going.clear(); going.set(thing, { dye, o, ms: performance.now() - t }); busy = ""; draw(); return o;
}
// The one row that is added, in the page's own box for the dye.
let row = null;
function draw() {
  const box = doc.getElementById("dye"), r = core.dye?.run; if (!box || !r || r.ink !== "water") return;
  if (!row || !box.contains(row)) { row = doc.createElement("div"); row.className = "acts"; const say = doc.createElement("p"); box.append(say, row); row.say = say; for (const k of Object.keys(NAMES)) { const b = doc.createElement("button"); b.dataset.k = k; b.onclick = () => letGo(k); row.append(b); } }
  for (const b of row.children) { const k = b.dataset.k; b.textContent = busy === k ? "…" : NAMES[k]; b.setAttribute("aria-pressed", `${going.has(k)}`); b.style.color = going.has(k) ? `rgb(${INKS[k][0].map((x) => Math.round(255 * x))})` : ""; }
  const at = core.dyeFacts(), t = core.S.t, say = [...going].map(([k, x]) => { const s = x.dye.stats(t), ash = x.o.fate.reduce((a, f, i) => a + (f === ASHORE && x.o.when[i] <= t - r.t0), 0) / x.o.n; return !s || !at?.long ? "" : `${NAMES[k][0].toUpperCase()}${NAMES[k].slice(1)}: ${Math.round(distanceKm(...s.at, at.lat, at.lon))} km from the dye${ash > 0.005 ? `, ${Math.round(100 * ash)} of 100 on land` : ""}.`; }).join(" ");
  row.say.textContent = say || "What if it were not water?";
}
setInterval(() => { hook(); if (core.dye?.run !== run) { clear(); run = core.dye?.run; if (run && detail) detail.look(run.lat, run.lon); } if (run) draw(); else if (detail && core.cam.dist < 1.35) detail.look(core.cam.lat, core.cam.lon); }, 200);
window.__proto = { core, letGo, detail, shore, going, draw, Forcing, drift, THINGS, disc, landIn };
