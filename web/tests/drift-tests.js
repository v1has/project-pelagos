// The drift engine and the shore in the browser against pelagos/drift.py and pelagos/shore.py (drift-fixtures.json).
import { uniform, fill, Film, drift, disc, crowd, THINGS, DOUBT, DEG_M } from "../src/drift-engine.js";
import { loadShore, validateShore } from "../src/shore.js";
import { ashore } from "../src/drift-engine.js";
import { loadCoast, cells, corner, landIn, validateCoast, readCoast } from "../src/coast.js";
import { sha256Hex } from "../src/artifact.js";
import { Globe } from "../src/globe.js";
import { setEarth } from "../src/projection-view.js";

export function registerDriftTests(test, { fx, assert, close }) {
  const g = fx.grid, D = Math.PI / 180, num = (a) => Float64Array.from(a, (x) => (x === null ? NaN : x));
  const fields = () => {
    const u = [], v = [], wu = [], wv = [], n = g.nlat * g.nlon;
    for (let k = 0; k < 6; k++) {
      const a = new Float64Array(n), b = new Float64Array(n), c = new Float64Array(n), d = new Float64Array(n);
      for (let r = 0; r < g.nlat; r++) for (let q = 0; q < g.nlon; q++) {
        const i = r * g.nlon + q, la = g.lat0 + r * g.dlat, lo = q * 0.5 - 10, gap = r >= 11 && r < 14 && q >= 18 && q < 24;
        a[i] = gap ? NaN : 0.6 * Math.sin(0.7 * la + 0.05 * k) + 0.02 * lo; b[i] = gap ? NaN : 0.5 * Math.cos(0.6 * lo - 0.1 * k); c[i] = 9 * Math.cos(0.3 * lo + 0.2 * k); d[i] = 6 * Math.sin(0.4 * la - 0.1 * k);
      }
      fill(a, b, g.nlat, g.nlon, 2); u.push(a); v.push(b); wu.push(c); wv.push(d);
    }
    return [new Film(fx.hours, g, u, v), new Film(fx.hours, g, wu, wv)];
  };
  test("regional film accepts roundoff and excludes water outside both edges", () => {
    const grid = {lat0: 0, dlat: 1, nlat: 2, lon0: 179, dlon: 1, nlon: 3};
    const rows = [Float64Array.of(0, 1, 2, 3, 4, 5)];
    const film = new Film([0], grid, rows, rows);
    for (const [lon, value] of [[179-1e-12, 0], [-179+1e-12, 2], [178.99, NaN], [-178.99, NaN]]) {
      assert(film.covers(0, lon) === Number.isFinite(value), "coverage");
      assert(Object.is(film.near(0, lon)[0], value), "sample");
    }
  });
  const [cur, wind] = fields(), [a0, a1, o0, o1] = fx.land, land = (la, lo) => la >= a0 && la <= a1 && lo >= o0 && lo <= o1;

  test("drift: noise, constants and the filled edge of the data are those of pelagos.drift", () => {
    fx.noise.uniform.forEach((x, i) => close(uniform(7, i, 3, 1), x, 0, `uniform ${i}`));
    for (const [name, t] of Object.entries(fx.things)) for (const [k, v] of Object.entries(t)) [v].flat().forEach((x, i) => close([THINGS[name][k]].flat()[i], x, 0, `${name}.${k}`));
    assert(Object.keys(THINGS).join() === Object.keys(fx.things).join(), "the same things"); close(DOUBT.still, fx.doubt.still, 0, "still"); close(DOUBT.share, fx.doubt.share, 0, "share"); close(DOUBT.memory, fx.doubt.memory_h, 0, "memory");
    num(fx.filled.u).forEach((x, i) => close(cur.u[2][i], x, 1e-12, `u ${i}`)); num(fx.filled.v).forEach((x, i) => close(cur.v[2][i], x, 1e-12, `v ${i}`));
  });
  for (const c of fx.cases) test(`drift: ${c.name}`, () => {
    const [la, lo] = disc(...(c.at || [35.6, -2.2]), 60, c.n), r = drift(la, lo, c.t0, c.hours, c.current === false ? null : cur, c.wind === false ? null : wind, THINGS[c.thing], { doubt: c.doubt ? DOUBT : null, land: c.land ? land : null, frozen: !!c.frozen,
      delay: c.delay ? Float64Array.from(la, (_, i) => 0.4 * i) : null, seed: c.seed, windage: c.windage ?? null, back: !!c.back }); let worst = 0;
    const far = (k, la1, lo1) => { for (let i = 0; i < c.n; i++) worst = Math.max(worst, Math.hypot(r.lat[k * c.n + i] - la1[i], (r.lon[k * c.n + i] - lo1[i]) * Math.cos(la1[i] * D)) * DEG_M); };
    far(c.hours, c.lat, c.lon); far(c.hours / 2, ...c.mid); c.fate.forEach((x, i) => { assert(r.fate[i] === x, `fate of ${i}: ${r.fate[i]}, expected ${x}`); if (x) assert(r.when[i] === c.when[i], `hour of ${i}`); });
    assert(worst < 1e-3, `worst difference ${worst} m`); return `worst difference ${worst === 0 ? "none" : `${worst.toExponential(1)} m`}, ${c.fate.filter((x) => x === 1).length} ashore, ${c.fate.filter((x) => x === 2).length} lost`;
  });
  test("drift: the area that holds a share of a crowd", () => {
    const { lat, lon, at, rank } = fx.crowd, q = crowd(lat, lon); at.forEach((p, i) => close(q.rank(...p), rank[i], 1e-9, `rank at ${p}`));
    const o = q.outline(0.9), big = o.lines.flat().length, inside = (la, lo) => o.lines.reduce((s, l) => { for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i][0] > la !== l[j][0] > la && lo < ((l[j][1] - l[i][1]) * (la - l[i][0])) / (l[j][0] - l[i][0]) + l[i][1]) s = !s; return s; }, false);
    const rankShare = lat.filter((x, i) => q.rank(x, lon[i]) < 0.9).length / lat.length;
    const share = lat.filter((x, i) => inside(x, lon[i])).length / lat.length;
    assert(big > 20 && Math.abs(share - rankShare) < 0.025 && share >= 0.87 && share <= 0.96, `the outline holds ${share} (rank ${rankShare})`);
    for (const l of o.lines) assert(Math.hypot(l[0][0] - l.at(-1)[0], l[0][1] - l.at(-1)[1]) < 1e-9, "outlines are closed"); return `${(100 * share).toFixed(0)} of 100 inside, ${o.km2.toFixed(0)} km2`;
  });
  test("shore: mask, names and towns are those of pelagos.shore", async () => {
    const began = performance.now(), s = await loadShore("../data/shore"), ms = performance.now() - began;
    for (const p of fx.shore.places) { assert(s.land(...p.at) === p.land, `land at ${p.at}`); assert(s.name(...p.at) === p.name, `name at ${p.at}: ${s.name(...p.at)}, expected ${p.name}`); }
    let n = 0; for (const b of s.bits) for (let x = b; x; x &= x - 1) n++; assert(n === fx.shore.land, "land cells"); assert(s.region.filter((x) => x).length === fx.shore.coast, "named coast cells");
    assert(s.near(37.8, -122.4, 60).some((t) => t[0] === "San Francisco"), "towns"); let bad = 0; try { validateShore({ ...s.head, sha256: "x" }); } catch { bad = 1; } assert(bad, "a wrong checksum is refused"); return `${Math.round(ms)} ms to fetch and read`;
  });
  let coarse = null, shapes = null;
  for (const c of fx.coasts) test(`coast: ${c.name}, every cell and every landing as in Python`, async () => {
    coarse ||= await loadShore("../data/shore"); const file = await loadCoast("../data/shore"); shapes ||= await file.shapes(); const began = performance.now(), w = cells(shapes, ...corner(...c.at)), ms = performance.now() - began;
    assert(w.r0 === c.corner[0] && w.c0 === c.corner[1], "the same window"); assert(w.a.reduce((s, x) => s + x, 0) === c.land, "cells of land"); const bits = new Uint8Array(Math.ceil(w.a.length / 8)); w.a.forEach((x, i) => { bits[i >> 3] |= x << (i & 7); });
    assert((await sha256Hex(bits.buffer)) === c.sha256, "every cell"); assert(file.near(...c.at), "said to have a coast"); const land = landIn(w, coarse.land); let n = 0;
    c.ways.forEach((x, i) => { assert(land(x[0], x[1]) === !c.wet[i], `beginning ${i}`); const p = ashore(land, ...x), q = c.end[i]; assert(!!p === c.hit[i], `landing ${i}`); if (p) { n++; assert(Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9, `place of landing ${i}`); } });
    return `${c.land} cells, ${n} of ${c.ways.length} ways land, ${Math.round(ms)} ms`;
  });
  test("coast: its picture lies on a texture unit no other layer uses, or the trails over a raised sea are not drawn at all", () => {
    const units = {}, gl = new Proxy({}, { get: (_, k) => (k === "uniform1i" ? (name, v) => (units[name] = v) : /^[A-Z]/.test(k) ? 1 : () => {}) }), u = new Proxy({}, { get: (_, k) => k }), layer = { tex: {}, gridVec: [0, 0, 1, 1], dims: [1, 1], scales: [1, 0] };
    setEarth(gl, u, { earth: { ground: layer, height: layer, disp: [0, 0, 0], relief: [0, 0, 0], sea: 0, step: 1, cut: null } }); Globe.prototype.bindNear.call({ gl, nearTex: {}, box: [0, 0, 1] }, u);
    assert(units.uNear > 10 && units.uNear < 16 && new Set([units.uNear, units.uGround, units.uHeight]).size === 3, JSON.stringify(units)); return `unit ${units.uNear}`;
  });
  test("coast: the open ocean has none, and a damaged file is refused", async () => {
    const f = await loadCoast("../data/shore"); assert(!f.near(-40, -120) && !f.near(25, -50), "open ocean"); let bad = 0;
    for (const x of [{ sha256: "x" }, { tiles: "00" }, { points: -1 }, { bytes: 9e9 }, { cell: 0.02 }, { raw_bytes: 5 }]) try { validateCoast({ ...f.head, ...x }); } catch { bad++; } assert(bad === 6, `${bad} of 6 refused`);
    try { readCoast({ rings: 1, points: 2 }, new Uint8Array(15)); bad = 0; } catch { bad = 1; } assert(bad, "rings that do not add up");
  });
}
