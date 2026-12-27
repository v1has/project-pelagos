// Past events (event-data.js, event-models.js, event.js) against pelagos/events.py; and an invented one of quite another sort,
// which has to run in the same player without a line changed.
import { validateEvent, readEvent, loadEvent, hourOf } from "../src/event-data.js";
import { ENGINES, specksOf, scatter, evenOdd } from "../src/event-models.js";
import { DRAW, seenAt } from "../src/event-draw.js";
import { Event } from "../src/event.js";
import { loadCoast, cells, corner, landIn } from "../src/coast.js";
import { latLonToXyz, xyzToLatLon } from "../src/geo.js";

export function registerEventTests(test, { assert, close, fx }) {
  const refused = (d) => { try { validateEvent(d); } catch { return true; } return false; }, set = (d, path, v) => { const c = structuredClone(d); let x = c; for (const k of path.slice(0, -1)) x = x[k]; x[path.at(-1)] = v; return c; };
  const bin = Uint8Array.from(atob(fx.bin), (c) => c.charCodeAt(0)); let dwh = null; const get = () => (dwh ||= loadEvent("dwh-2010", "../data/events"));

  test("event: that of 2010 is read; whatever does not say what it is is refused", async () => {
    const e = await get(), head = await (await fetch("../data/events/dwh-2010/event.json")).json(), y = e.layers; assert(y.images.items.length === 229 && y.images.items.every((x) => x.rings.length === x.count), "images"); assert(y.coast.marks.length > 1400, "surveys");
    let n = 0; for (const [path, v] of fx.bad) { assert(refused(set(head, path, v)), `${path.join(".")} was taken`); n++; } let bad = null; const z = new Uint8Array(await (await fetch("../data/events/dwh-2010/event.bin.gz")).arrayBuffer()); z[5000] ^= 1; try { await readEvent(head, z.buffer); } catch (x) { bad = x; } assert(bad, "a damaged file");
    let name = null; try { loadEvent("../x"); } catch (x) { name = x; } assert(name, "a name that is a path"); return `${n} of ${n} refused`;
  });
  test("event: the well lies in the oil that was seen, and a place far away does not", async () => {
    const e = await get(), y = e.layers.images, a = seenAt(y, e.source.lat, e.source.lon, evenOdd), b = seenAt(y, 26, -94.9, evenOdd); assert(a.n > 60 && a.n < 229 && a.first < a.last, `seen at the well ${a.n}`); assert(b.n === 0, "far away"); return `at the well in ${a.n} of ${a.of} images`;
  });
  test("event: our model starts evenly in the outline, lands on the drawn coast, and moves when it is told to", async () => {
    const e = await get(), c = e.scenes[1].cases[0], x = e.layers.images.items[c.begin[1]], [la, lo] = scatter(x.rings, 800); let out = 0; la.forEach((v, i) => { if (!evenOdd(x.rings, v, lo[i])) out++; }); assert(out < 160, `${out} of 800 began outside`);
    const w = cells(await (await loadCoast("../data/shore")).shapes(), ...corner(e.at.lat, e.at.lon)), land = landIn(w), t = performance.now(), o = { begin: x.rings, from: e.source, t0: hourOf(c.start), hours: 72, current: e.layers[c.current].film, wind: e.layers[c.wind].film, land, n: 3000 }, a = ENGINES.drift(o), ms = performance.now() - t, b = ENGINES.drift({ ...o, noWind: true }), s = ENGINES.drift({ ...o, noWind: true, noCurrent: true });
    const n = a.q.length, end = (q) => { let x = 0, y = 0, m = 0; for (let i = 0; i < 3000; i++) { const j = 3 * (72 * n + i); if (q.pos[j] || q.pos[j + 1]) { const p = xyzToLatLon(q.pos[j], q.pos[j + 1], q.pos[j + 2]); x += p[0]; y += p[1]; m++; } } return [x / m, y / m]; }, p = end(a), q = end(b), r = end(s); assert(Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.03, "the wind matters"); assert(Math.hypot(r[0] - la.reduce((x, y) => x + y, 0) / 800, r[1] - lo.reduce((x, y) => x + y, 0) / 800) < 0.03, "nothing moves it: it stays");
    for (let i = 0; i < n; i++) if (a.r.fate[i] === 1) assert(land(a.r.lat[72 * n + i], a.r.lon[72 * n + i]), "ashore is on land"); else if (a.r.fate[i] === 0 && a.r.when[i] > 72) assert(!land(a.r.lat[72 * n + i], a.r.lon[72 * n + i]), "afloat is on water"); return `${Math.round(ms)} ms`;
  });
  test("event: the ready computed models are on the globe, begin and end when they should", async () => { const e = await get(); for (const id of ["gnome-0", "openoil-1"]) { const y = e.layers[id], s = specksOf(y, 72); let k = 0, l = 0; for (let i = 0; i < y.n; i++) { if (s.pos[3 * i] || s.pos[3 * i + 1]) k++; const j = 3 * (72 * y.n + i); if (s.pos[j]) l++; } assert(k > 990 && k < y.n && l > k, `${id}: ${k} then ${l} of ${y.n}`); close(Math.hypot(s.pos[0], s.pos[1], s.pos[2]), 1, 1e-5, "unit"); } });

  test("event: an invented one of another sort, a wave and gauges, runs in the same player", async () => {
    const e = await readEvent(fx.head, bin.buffer); assert(e.layers.gauges.items.length === 2 && e.layers.flow.film.u.length === 3, "read"); const seen = [], pen = { dot: (la, lo, o) => { seen.push([la, o.fill]); return [0, 0]; }, text() {}, measure: () => 50, w: 400, locate: () => [0, 0], shape() {}, path() {}, arrowAt() {} };
    DRAW.stations(pen, e.layers.gauges, { t: 101.45, start: 100 }); assert(seen.length === 2 && seen[0][1] === "#04060a", "not yet"); DRAW.stations(pen, e.layers.gauges, { t: 101.6, start: 100 }); assert(seen[2][1] !== "#04060a", "arrived");
    const shown = [], core = { S: { playing: false }, still: false, mobile: false, touch: false, gl: null, locate: () => [0, 0], untilt() {}, flyTo() {}, coastAt: async () => null, kmBetween: () => 999 }, stage = { show: (o) => shown.push(o), fact() {} }, run = new Event(core, stage, { about: { steps: [["day", "the day"]], at: [0, 0] } }); run.e = e; run.go("day"); const s = run.scene; assert(shown.at(-1).ask === "How far did it reach?", "the scene is shown");
    for (let i = 0; i < 400 && s.playing; i++) { run.frame(0.05); run.ink(pen); } assert(!s.playing && s.t >= s.b, "it runs to its end"); run.tap([31, 141]); assert(typeof shown.at(-1).now === "string", "a place can be pressed"); run.end(); void latLonToXyz;
  });
}
