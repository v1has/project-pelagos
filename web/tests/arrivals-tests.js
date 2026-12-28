// What reaches a shore: the wave's solver against theory, the records as they are read, and the words that are made of them.
import { Wave } from "../src/wave.js";
import { readWave, lifter, ring, spell } from "../src/tsunami.js";
import { readLife, readPast, area, touched, named, called } from "../src/gulf.js";
import { readGauges, saying, TOWNS } from "../src/rising.js";
import { placeOn, THINGS } from "../src/shores.js";
import { ASHORE } from "../src/drift-engine.js";
import { angleBetween } from "../src/geo.js";
import { createContext } from "../src/gl.js";

export function registerArrivalsTests(test, { assert, close }) {
  const json = async (f) => (await fetch(`../data/shores/${f}.json`)).json(), refuses = (read, good, spoils) => { for (const s of spoils) { const d = structuredClone(good); s(d); let no = false; try { read(d); } catch { no = true; } assert(no, `not refused: ${s}`); } };
  // An ocean 4 km deep all around, in cells of one degree; a wide hump on the equator.
  const G = 9.81, flat = (deep = 4000) => { const nlat = 151, nlon = 360, d = new Int16Array(2 * nlat * nlon); for (let i = 0; i < nlat * nlon; i++) d[2 * i] = -deep; return { d, scales: [1], grid: { lat0: -75, dlat: 1, nlat, lon0: -180, dlon: 1, nlon } }; };
  const sum = (w) => { const f = w.read(); let s = 0, top = 0; for (let r = 0; r < w.rows; r++) for (let c = 0; c < w.n; c++) { const v = f[4 * (r * w.n + c)]; s += v * Math.cos((w.lat(r) * Math.PI) / 180); top = Math.max(top, Math.abs(v)); } return [s, top]; };
  const gl = () => createContext(Object.assign(document.createElement("canvas"), { width: 8, height: 8 }));

  test("wave: still water stays still, and no water is lost", () => {
    const w = new Wave(gl(), flat()); assert(w.ok, "the card cannot do it"); w.lift(() => 0, [-20, 20, -20, 20]); w.run(60); assert(sum(w)[1] === 0, "it moved by itself");
    w.lift((la, lo) => Math.exp(-(la * la + lo * lo) / 40), [-20, 20, -20, 20]); const a = sum(w); w.run(Math.round((3 * 3600) / w.dt)); const b = sum(w); close(b[0] / a[0], 1, 2e-3, "volume"); assert(b[1] < a[1], "it grew"); w.dispose();
  });
  test("wave: over an even floor it runs with the square root of g times the depth", () => {
    for (const deep of [4000, 1000]) {
      const w = new Wave(gl(), flat(deep)); w.watch([[0, 25], [0, 45]], 1); w.lift((la, lo) => Math.exp(-(la * la + lo * lo) / 12), [-20, 20, -20, 20]); const want = (20 * 111195) / Math.sqrt(G * deep), end = (60 * 111195) / Math.sqrt(G * deep); while (w.t < end) { w.run(20); w.collect(true); }
      w.collect(true); const at = w.probes.map((p) => p.h.indexOf(Math.max(...p.h)) * w.each); // pelagos/wave.py on the same cells of one degree: 1.022; on cells of half a degree: 1.0095.
      close((at[1] - at[0]) / want, 1.01, 0.015, `${deep} m deep`); w.dispose();
    }
  });
  test("wave: the lift keeps its shape and its volume when it is carried to another latitude", async () => {
    const d = readWave(await json("wave")), here = lifter(d.lift), there = lifter(d.lift, [-10, -100]), vol = (l) => { let s = 0; const [a, b, c, e] = l.box; for (let la = a; la <= b; la += 0.2) for (let lo = c; lo <= e; lo += 0.2) s += l.up(la, lo) * Math.cos((la * Math.PI) / 180); return s; };
    close(vol(there) / vol(here), 1, 0.03, "volume"); let top = 0; for (let la = 34; la < 42; la += 0.1) for (let lo = 139; lo < 147; lo += 0.1) top = Math.max(top, here.up(la, lo)); assert(top > 5 && top < 12, `highest ${top} m`);
    assert(d.buoys.length === 33 && d.stats["buoys used"] === 33 && d.stats.W1 && d.stats.W3 && d.stats.W2 === false, "what the tests said"); assert(Math.max(...d.coast.map((c) => c[2])) < 41, "higher than anybody measured");
    refuses(readWave, d, [(x) => x.lift.values.pop(), (x) => (x.buoys[0].at[0] = 95), (x) => (x.coast[0][2] = 1000), (x) => (x.version = 2)]);
  });
  test("wave: rings and hours", () => { for (const p of ring([38, 142], 5000)) close(angleBetween(p, [38, 142]) * 6371.0088, 5000, 1, "distance"); assert(spell(36) === "36 minutes" && spell(81) === "1 h 21 min" && spell(600) === "10 h", "words"); });

  test("oil: the records of 2010 are whole, and nobody is called what they are not", async () => {
    const d = await json("life"), l = readLife(d), n = [0, 0, 0]; for (const f of l.found) n[f.kind]++; assert(n[0] + 24 === l.counts.birds && n[1] === l.counts.Turtles && n[2] === l.counts.Marine_Mammals && l.found.length === 6951, `${n}`);
    const oiled = l.found.filter((f) => f.kind === 0 && f.oil === 1).length; assert(oiled <= l.counts["birds, oil 1"] && oiled > l.counts["birds, oil 1"] - 24, `oil on ${oiled} birds`); assert(l.found.every((f, i, a) => !i || a[i - 1].day <= f.day), "out of order");
    assert(called("Brown Pelican") === "A brown pelican." && called("Unidentified gull") === "A gull." && called("Forster's Tern") === "A Forster's tern." && called("American Coot") === "An American coot." && called("Bird, kind unknown") === "A bird." && called("Osprey") === "An osprey." && called("Eurasian Collared-Dove") === "A Eurasian collared-dove.", "names");
    refuses(readLife, d, [(x) => (x.found.rows[0][1] = 91000), (x) => (x.found.rows[0][4] = 9999), (x) => (x.shut[0].rings[0][0] = [0]), (x) => (x.format = "x")]);
  });
  test("oil: the area of closed waters, and of a square degree", async () => {
    close(area([[0, 0], [0, 1], [1, 1], [1, 0]]), 12363, 15, "a square degree"); const l = readLife(await json("life")), most = Math.max(...l.shut.map((s) => s.rings.reduce((a, r) => a + area(r), 0)));
    close(most / 229270, 1, 0.03, "NOAA: 88 522 square miles at the most, on 2 June");
  });
  test("oil: the coast that is touched is counted as it was touched", () => {
    const n = 4, hours = 2, lat = new Float64Array(12).fill(29), lon = new Float64Array(12).fill(-90); lon[11] = -88; const r = { n, hours, lat, lon, fate: [ASHORE, ASHORE, 0, ASHORE], when: [2, 1, 3, 2] }, t = touched(r, (la, lo) => (lo < -89 ? "Louisiana, United States" : "Florida, United States"));
    close(t.share, 0.75, 1e-12, "share"); assert(t.first === 1 && t.places.length === 2 && t.places[0].n === 2 && named(t.places)[0] === "Louisiana, United States", JSON.stringify(t));
  });
  test("oil: twelve spills, each where it happened", async () => { const d = await json("past"), p = readPast(d); assert(p.length === 12 && p.every((s) => s.year > 1960 && /^https:\/\/incidentnews\.noaa\.gov\//.test(s.url)), "past"); refuses(readPast, d, [(x) => (x.spills[0].at = [100, 0]), (x) => (x.spills[1].tonnes = "many")]); });

  test("sea: gauges say what they measured, and no more than they can", async () => {
    const d = await json("gauges"), g = readGauges(d), at = (n) => g.find((q) => q.name.startsWith(n)); assert(g.length === 492 && g.every((q) => q.pm <= 1 && q.to >= 2015), `${g.length}`);
    close(at("New York").mm, 2.94, 0.2, "New York"); close(at("Grand Isle").mm, 9.05, 0.4, "Grand Isle"); assert(at("Vaasa").mm < -7, "Vaasa"); assert(saying(at("New York"))[1] === 1 && saying(at("Vaasa"))[1] === -1 && saying({ mm: 0.3, pm: 0.2, from: 1950, to: 2020 })[1] === 0, "up, down, hardly");
    assert(saying({ mm: 2, pm: 0.1, from: 1900, to: 2000 })[0].includes("20 cm from 1900 to 2000"), "sum"); refuses(readGauges, d, [(x) => (x.gauges[0][0] = 91), (x) => (x.gauges[1][3] = 2), (x) => x.gauges[2].pop()]);
  });
  test("sea: the five towns on the globe are the five of the room", async () => { const p = (await (await fetch("../sea-level/places.json")).json()).places; assert(p.length === TOWNS.length, "another number"); for (const t of TOWNS) { const q = p.find((x) => x.id === t.id); assert(q && angleBetween(q.at, t.at) * 6371 < 12, t.id); } });
  test("shores: on the scale each tenfold time has the same length, and the three come in order", () => { close(placeOn(100) - placeOn(10), placeOn(10000) - placeOn(1000), 1e-12, "a decade"); const m = THINGS.map((t) => placeOn(t.span[0])); assert(m[0] < m[1] && m[1] < m[2] && THINGS.every((t) => placeOn(t.span[0]) >= 0 && placeOn(t.span[1]) <= 1), `${m}`); });
}
