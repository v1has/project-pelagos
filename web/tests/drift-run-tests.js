// Something lost at sea: what is said about a run (drift-run.js), and the lab that lets it go (lab-afloat.js, lab.js).
import { Film, DEG_M } from "../src/drift-engine.js";
import { follow, PLAIN, HOURS } from "../src/drift-run.js";
import { landSaid, THING, TRY } from "../src/lab-afloat.js";
import { parseLink } from "../src/lab.js";
import { loadShore } from "../src/shore.js";

export function registerDriftRunTests(test, { assert, close }) {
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

  test("lost at sea: what is said of the land is in the run, and the address names the thing", async () => {
    const at = [50.1, -6.4], o = follow(at, steady(at, 1, 0), how({ noWind: true }), await loadShore(), { n: [200, 200] }), said = landSaid(o); assert(said.startsWith(`${Math.round(100 * o.ashore)} of 100, the first after ${Math.round(o.first)} hours`), said);
    const sea = [0, -30]; assert(landSaid(follow(sea, steady(sea, 0.5, 0), how(), await loadShore(), { n: [50, 50] })) === "none in three days", "the open sea");
    const l = parseLink("?lab=afloat&at=49.6,-7&t=2022-01-03T12&thing=raft"); assert(l.mode === "afloat" && l.thing === "raft" && l.at[0] === 49.6, JSON.stringify(l)); assert(parseLink("?lab=afloat&thing=constructor").thing === undefined, "an invented thing");
    const sh = await loadShore(); for (const [name, la, lo] of TRY) assert(!sh.land(la, lo), `${name} is on land`); assert(Object.keys(THING).join() === "oil,person,raft");
  });
}
