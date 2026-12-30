// Plastic and the end of the story: what is said is in the data, stands long enough to be read, and the pictures draw what they claim.
import { BEATS, LONG, begins, at, readPlastic, askedAt, walked, said, KINDS, PATHS, bent, COAST } from "../src/plastic.js";
import { Mixed, depthOf, caught, sunk, PIECES, ALL, NET } from "../src/mixed.js";
import * as last from "../src/last.js";
import { pitchAt, BELOW } from "../src/fate.js";
import { Blocks, PITCH, ABOVE } from "../src/block.js";
import { drawPieces, handful } from "../src/pieces.js";
import { rowsOf } from "../src/point.js";
import { reading } from "../src/parts.js";
import { angleBetween, EARTH_RADIUS_M } from "../src/geo.js";
import { createContext } from "../src/gl.js";

export function registerPlasticTests(test, { assert, close }) {
  const raw = async () => (await fetch("../data/shores/plastic.json")).json(), load = async () => readPlastic(await raw()), beat = (id) => BEATS.find((b) => b.id === id), KM = EARTH_RADIUS_M / 1000;

  test("plastic: every word stands long enough to be read", async () => {
    const d = await load(); for (const [i, b] of BEATS.entries()) { const [title, text, small] = said(b, d), known = i && said(BEATS[i - 1], d)[2] === small, need = reading(title, text, known ? "" : small); assert(title && text, b.id); assert(b.sec > need - 0.4, `${b.id}: ${b.sec} s for words that take ${need.toFixed(1)}`); }
    assert(LONG < 190, `${LONG} s`); assert(at(0).b.id === "lego" && at(LONG).b.id === "bags" && at(begins("july") + 0.01).b.id === "july", "the order");
  });
  test("plastic: what the page says of five things is in the runs", async () => {
    const { ways } = (await load()).things; assert(ways.foam.three > 99, `foam on land within three days: ${ways.foam.three}`); assert(said(beat("matter"), await load())[1].includes(`${Math.round(ways.bottle.three)} of 100 pieces`), "bottles"); assert(ways.water.ashore === 0 && ways.deep.ashore === 0, "the water never gets there"); assert(Object.keys(KINDS).every((k) => ways[k].way.length === 41), "ten days in steps of six hours");
  });
  test("plastic: at four of six places the monsoon turns the way round, off Mumbai all of it lands", async () => {
    const { monsoon } = await load(); assert(monsoon.length === 6 && monsoon.filter((m) => m.turn > 150).length === 4 && monsoon.filter((m) => m.turn < 45).length === 2, monsoon.map((m) => m.turn).join()); assert(monsoon.find((m) => m.name === "Mumbai").jul.ashore > 99.5, "Mumbai in July"); assert(monsoon.filter((m) => m.jan.ashore < 1).length >= 5, "mostly carried out in January");
  });
  test("plastic: the futures are said with their middle, and turning it down at the source is outside the band of going on as now", async () => {
    const d = await load(), f = d.futures.runs, end = (k, q = "p50") => f[k][q][30]; assert(end("source", "p95") < end("bau", "p05"), "the bands overlap"); assert(end("sea") > 0.9 * end("bau") && end("mouths") < end("sea") && end("source") < 0.5 * end("bau"), "the order"); for (const k in PATHS) for (let i = 0; i <= 30; i++) assert(f[k].p05[i] <= f[k].p50[i] && f[k].p50[i] <= f[k].p95[i], `${k}, year ${i}`);
    assert(said(beat("less"), d)[1].includes((end("source") / 1000).toFixed(1)), said(beat("less"), d)[1]);
  });
  test("plastic: a place without a net says so, and three models answer for themselves", async () => {
    const d = await load(), q = d.nets.at[0], a = askedAt(d, q[0] + 0.3, q[1] - 0.4); assert(a.nets === q[2] && a.says.length === 3, `${a.nets}`); const b = askedAt(d, -57, -130 + 0.2); assert(b.says.every((v) => v >= 0) && Number.isFinite(b.at[0]), "far south"); assert(d.nets.blank > 0.8 && d.nets.blank < 0.82, `${d.nets.blank}`);
    const w = walked([[0, 0], [0, 10], [0, 20]], 0.75); close(w.at(-1)[1], 15, 1e-9); assert(w.length === 3, "as far as one has come");
  });
  test("plastic: a way drawn as a curve goes through every computed place, and every start stands off a coast that has a name", async () => {
    const d = await load(), way = d.things.ways.bottle.way, c = bent(way); for (const p of way) assert(c.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6), `${p} is left out`); assert(c.length > 2 * way.length, "no curve");
    for (const m of d.monsoon) { const at = COAST[m.name]; assert(at && KM * angleBetween(at, m.jan.way[0]) < 200, `${m.name}: too far from its coast`); }
  });
  test("plastic: it is drawn as separate white beads, never one blot, and the same each time", () => {
    const list = Array.from({ length: 36 }, (_, i) => ({ at: [30 + 45 * (i % 6), 30 + 45 * Math.floor(i / 6)], seed: (i * 0.618034) % 1 })), make = (t) => { const cv = Object.assign(document.createElement("canvas"), { width: 300, height: 300 }), g = cv.getContext("2d"); drawPieces({ _on: () => g, locate: (x, y) => [x, y] }, list, t); return g.getImageData(0, 0, 300, 300).data; };
    const a = make(1); let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i + 3] > 200 && a[i] > 200) { n++; assert(Math.max(a[i], a[i + 1], a[i + 2]) - Math.min(a[i], a[i + 1], a[i + 2]) < 24, "not white"); } assert(n > 36 * 9 && n < 36 * 45, `${n} pixels`); assert(make(1).every((v, i) => v === a[i]), "not the same again");
    const h = handful([1, 2], 7, 5); assert(h.length === 7 && h.every((p) => p.at[0] === 1 && Math.hypot(...p.off) < 14) && new Set(h.map((p) => p.off.join())).size === 7, "a handful");
  });
  test("a pressed place: what has a number is said, a gap is not, and land is called land", () => {
    const row = (id, value, unit, more, state = "") => ({ id, value, unit, more, state }), sea = rowsOf([row("ocean", "0.28", "m s\u207b\u00b9", "toward the north"), row("ref", "", "m s\u207b\u00b9", "", "loading"), row("floor", "\u22124\u202f904", "m", "")]);
    assert(sea.length === 3 && sea[0].join() === "current,0.28 m/s,toward the north" && sea[1][1] === "\u2026" && sea[2].join() === "sea floor,4\u202f904 m,down", JSON.stringify(sea)); const land = rowsOf([row("ocean", "", "", "", "land"), row("floor", "43", "m", "")]); assert(land.length === 1 && land[0].join() === "land,43 m,above the sea", JSON.stringify(land));
  });
  test("plastic: spoiled data are refused", async () => {
    const good = await raw(); for (const spoil of [(d) => { d.version = 2; }, (d) => { d.things.ways.foam.way[3] = [NaN, 1]; }, (d) => { d.monsoon[2].turn = "x"; }, (d) => { d.models.specks.pop(); }, (d) => { d.models.value = d.models.value.slice(8); }, (d) => { d.deep.sink.one.pop(); }, (d) => { d.futures.runs.source.p50.pop(); }]) { const d = structuredClone(good); spoil(d); let no = false; try { readPlastic(d); } catch { no = true; } assert(no, `accepted: ${spoil}`); }
  });
  test("plastic under the wind: the net takes what the formula leaves it, and small pieces sink while large ones stay", async () => {
    const { deep } = await load(), A = deep.mix[deep.winds.indexOf(8)], w = deep.rise.two; close(caught(A, w), 0.1, 0.03, "one of ten"); let up = 0; const n = 20000; for (let i = 0; i < n; i++) { const z = depthOf((i + 0.5) / n, A, w); assert(z >= 0 && z <= ALL); if (z < NET) up++; } close(up / n, caught(A, w), 0.002, "the specks stand as the formula says"); assert(caught(deep.mix[0], w) > 0.99, "without wind all of it");
    assert(sunk(deep, "one", 20) < 5 && Math.max(...deep.sink.one) > 100 && Math.max(...deep.sink.ten.slice(0, 32)) < 5, "a millimetre and a centimetre");
    const gl = createContext(Object.assign(document.createElement("canvas"), { width: 300, height: 200 })), m = new Mixed(gl, deep); m.step(0.02, [0, 8], null, true); m.draw(1); m.step(0.02, [2, 2], 40, true); m.draw(1); assert(gl.getError() === 0 && PIECES > 100, "an error on the card"); m.dispose(); assert(gl.getError() === 0, "an error when it was put away");
  });

  test("the cut sea: one looks from above first, then from beside, and never jumps", () => {
    for (const b of BELOW) { let was = pitchAt(b.id, 0, b.sec); for (let s = 0; s <= b.sec; s += 1 / 60) { const p = pitchAt(b.id, s, b.sec); assert(p >= PITCH - 1e-9 && p <= ABOVE + 1e-9 && Math.abs(p - was) < 0.03, `${b.id} at ${s}: ${p}`); was = p; } close(was, PITCH, 0.01, `${b.id} ends beside it`); } close(pitchAt("above", 0, 10), ABOVE, 1e-9);
    const b = new Blocks(createContext(document.createElement("canvas"))), r = { x: 400, y: 80, w: 900, h: 600 }; for (const p of [PITCH, 0.9, ABOVE]) { b.pitch = p; b.place(r, 3); for (const k of [0, 1]) for (const x of [-0.5, 0.5]) for (const z of [-0.38, 0.38]) { const q = b.project(k, [x, 0, z]); assert(q[0] > r.x - 4 && q[0] < r.x + r.w + 4 && q[1] > r.y - 4 && q[1] < r.y + r.h + 4, `out of the room at ${p}: ${q}`); } } b.dispose();
  });

  test("the end: every word stands long enough to be read, and the view turns without a jump", () => {
    const n = { drift: 171, wave: 780, gauges: 492, nets: 1876 }; for (const b of last.BEATS) { const [title, text, small] = last.said(b, n), need = reading(title, text, small); assert(b.sec > need - 0.4, `${b.id}: ${b.sec} s for words that take ${need.toFixed(1)}`); } assert(last.LONG < 100, `${last.LONG} s`);
    let was = last.viewAt(0); for (let s = 0; s <= last.LONG; s += 1 / 60) { const v = last.viewAt(s); assert(Math.abs(v[0] - was[0]) < 0.4 && Math.abs(v[1] - was[1]) < 0.15 && Math.abs(v[0]) < 80, `at ${s}: ${v}`); was = v; }
  });
  test("the end: what is counted is what the page has, and what could not be loaded is not named", async () => {
    const get = async (p) => (await fetch(`../data/${p}`)).json(), [a, w, g, d] = await Promise.all([get("drifters.json"), get("shores/wave.json"), get("shores/gauges.json"), load()]), n = { drift: a.drifters.length, wave: w.buoys.length + w.coast.length, gauges: g.gauges.length, nets: d.nets.at.length }, b = last.BEATS.find((q) => q.id === "points"), text = last.said(b, n)[1];
    for (const v of Object.values(n)) assert(text.replace(/\u202f/g, "").includes(`${v}`), `${v} in ${text}`); assert(!last.said(b, { gauges: 3 })[1].includes("undefined") && !/buoy|net/.test(last.said(b, { gauges: 3 })[1]), "what is missing");
  });
  test("the end: the square is as large as all that was seen, and the satellite keeps to its orbit", () => {
    close(last.SQUARE.km ** 2, 3823, 40, "square kilometres"); let top = 0; for (let m = 0; m < 337; m++) { const p = last.track(m), q = last.track(m + 1); top = Math.max(top, Math.abs(p[0])); const v = (KM * angleBetween(p, q)) / 60; assert(v > 5 && v < 6.8 && Math.abs(p[1]) <= 180, `${v} km a second over the ground`); } close(top, 66, 0.1, "as far as 66 degrees");
  });
}
