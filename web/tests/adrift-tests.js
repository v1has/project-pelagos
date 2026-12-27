// The experiment "adrift": what is said about a run, and the two proofs (adrift-run.js, adrift-proof.js).
import { Film, DEG_M } from "../src/drift-engine.js";
import { follow, PLAIN, HOURS } from "../src/adrift-run.js";
import { readBuoys, readSpill, cellsOf, overlap, footprint, scatter, follow2010 } from "../src/adrift-proof.js";
import { loadShore } from "../src/shore.js";
import { ArtifactError } from "../src/artifact.js";

export function registerAdriftTests(test, { assert, close }) {
  const flat = (u, v, lat, lon) => { const g = { lat0: lat - 8, dlat: 0.5, nlat: 33, lon0: lon - 8, dlon: 0.5, nlon: 33 }, n = 33 * 33, a = (x) => new Float64Array(n).fill(x); return new Film([0, 100], g, [a(u), a(u)], [a(v), a(v)]); };
  const steady = (at, u, v, wu = 0, wv = 0) => [flat(u, v, ...at), flat(wu, wv, ...at)], how = (o = {}) => ({ ...PLAIN, t0: 0, ...o });

  test("adrift: in a steady current the middle goes as far as it should", async () => {
    const at = [0, -30], o = follow(at, steady(at, 0.5, 0), how({ noWind: true }), await loadShore(), { n: [300, 100] }), want = (0.5 * 3600 * HOURS) / DEG_M;
    close(o.path.at(-1)[1] - at[1], want, 0.02, "east, degrees"); close(o.path.at(-1)[0], 0, 0.02, "north"); assert(o.ashore === 0 && !o.coasts.length && o.count[HOURS] === 0, "no land in the middle of the Atlantic"); assert(o.outline(72).km2 > o.outline(24).km2, "it spreads"); close(o.wet(72) / o.outline(72).km2, 1, 0.02, "all of it is water");
  });
  test("adrift: driven onto Cornwall, every path is counted once, named, and stays", async () => {
    const at = [50.1, -6.4], o = follow(at, steady(at, 1, 0), how({ noWind: true }), await loadShore(), { n: [200, 200] }); assert(o.ashore > 0.5, `ashore ${o.ashore}`); assert(o.coasts.some((c) => c.name.includes("Cornwall")), o.coasts.map((c) => c.name).join());
    close(o.coasts.reduce((s, c) => s + c.share, 0), o.ashore, 1e-12, "shares"); close(o.count[HOURS], o.ashore, 1e-12, "count"); assert(o.count.every((x, h) => !h || x >= o.count[h - 1]), "never less"); assert(o.wet(72) < 0.95 * o.outline(72).km2, "land is not searched"); close(o.cells.reduce((s, c) => s + c.hours.length, 0), o.ashore * 200, 1e-9, "cells"); assert(o.first === Math.min(...o.coasts.map((c) => c.first)), "first");
  });
  test("adrift: no wind and no current change what they say; a share of the wind is used", async () => {
    const at = [0, -30], f = steady(at, 0.3, 0, 0, 10), sh = await loadShore(), go = (o) => follow(at, f, how(o), sh, { n: [200, 50] }).path.at(-1), d = (3600 * HOURS) / DEG_M;
    const a = go({ wind: 0.03 }), b = go({ noWind: true }), c = go({ noCurrent: true, wind: 0.03 }); close(a[1] + 30, 0.3 * d, 0.03, "current"); close(a[0], 0.3 * d, 0.03, "wind"); close(b[0], 0, 0.03, "no wind"); close(c[1] + 30, 0, 0.03, "no current"); close(c[0], 0.3 * d, 0.03, "wind alone");
  });
  test("adrift: specks are on the unit sphere, or gone", async () => { const at = [0, -30], s = follow(at, steady(at, 0.5, 0), how(), await loadShore(), { n: [50, 20] }).specks(); for (let i = 0; i < s.pos.length; i += 3) { const r = Math.hypot(s.pos[i], s.pos[i + 1], s.pos[i + 2]); assert(r === 0 || Math.abs(r - 1) < 1e-5, `${r}`); } });

  const square = [[[27, -90], [27, -89], [28, -89], [28, -90]]], area = (m) => overlap(m, m);
  test("spill: cells of an outline, overlap, and a footprint of the same size", () => {
    const m = cellsOf(square); assert(m.reduce((a, b) => a + b, 0) === 400, "20 by 20 cells"); close(area(m), 1, 0, "itself"); close(overlap(m, new Uint8Array(m.length)), 0, 0, "nothing"); const hole = cellsOf([...square, [[27.25, -89.75], [27.25, -89.25], [27.75, -89.25], [27.75, -89.75]]]); assert(hole.reduce((a, b) => a + b, 0) === 300, "a hole stays empty");
    const half = cellsOf([[[27, -90], [27, -89.5], [28, -89.5], [28, -90]]]); close(overlap(m, half), 0.5, 1e-9, "half"); const [la, lo] = scatter(m, 4000), km2 = 400 * (0.05 * DEG_M / 1000) ** 2 * Math.cos((27.5 * Math.PI) / 180), f = footprint(la, lo, km2); assert(overlap(m, f) > 0.98, `spread evenly: ${overlap(m, f)}`);
  });
  test("spill: the shipped days are read, and the model scores as in Python", async () => {
    const [d, z] = await Promise.all([fetch("../data/adrift/spill.json").then((r) => r.json()), fetch("../data/adrift/spill.bin.gz").then((r) => r.arrayBuffer())]), s = await readSpill(d, z), sh = await loadShore(); assert(s.cases.length === 3, "three days");
    for (const c of s.cases) { const q = follow2010(s, c, { n: 4000, share: 0.03, land: sh.land }).score[72]; close(q.stay, c.python.stay, 0.02, `${c.name}: standing still`); close(q.model, c.python.overlap, 0.04, `${c.name}: model`); }
    const bad = new Uint8Array(z.slice(0)); bad[1000] ^= 1; let e = null; try { await readSpill(d, bad.buffer); } catch (x) { e = x; } assert(e instanceof ArtifactError, "a damaged file is refused");
  });
  test("buoys: tracks are whole and make sense; a damaged file is refused", async () => {
    const d = await (await fetch("../data/adrift/buoys.json")).json(), { buoys } = readBuoys(d); assert(buoys.length === 852, "852"); for (const b of buoys) { assert(b.length === 41, "41"); assert(b.every(([a, o]) => Math.abs(a) <= 90 && o >= -180 && o < 180), "on Earth"); }
    for (const f of [(x) => (x.format = "x"), (x) => x.buoys[0][0].pop(), (x) => (x.buoys[3][1][2] = 0.5)]) { const x = structuredClone(d); f(x); let e = null; try { readBuoys(x); } catch (y) { e = y; } assert(e instanceof ArtifactError, "refused"); }
  });
}
