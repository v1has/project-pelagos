// The quiet page: what the dye did is read from its specks (finds.js), and what lies beneath it moves by three forces (beneath.js).
import { Watch, findOf, apart } from "../src/finds.js";
import { Slopes, Specks, placesOf } from "../src/beneath.js";
import { KINDS, STORY } from "../src/quiet.js";
import { disc } from "../src/dye.js";
import { latLonToXyz, angleBetween } from "../src/geo.js";

export function registerQuietTests(test, { assert, close }) {
  const KM = 6371.0088 * Math.PI / 180, H = 120, N = 200;
  // Dye that moves by a rule: way(x, y, hour) gives kilometres east and north of the place, or null once it is gone.
  function dye(way, lat = 35, lon = -50) {
    const pos = new Float32Array(3 * N * (H + 1)), at = disc(lat, lon, 50, N).map(([a, b]) => [(b - lon) * KM * Math.cos(lat * Math.PI / 180), (a - lat) * KM]);
    for (let h = 0; h <= H; h++) at.forEach(([x, y], i) => { const p = way(x, y, h); if (p) pos.set(latLonToXyz(lat + p[1] / KM, lon + p[0] / (KM * Math.cos(lat * Math.PI / 180))), 3 * (h * N + i)); });
    return pos;
  }
  const end = (pos) => new Watch(N).take(pos, H), turn = (a, cx = 0) => (x, y, h) => { const t = 2 * Math.PI * a * h / H, c = Math.cos(t), s = Math.sin(t); return [cx + (x - cx) * c - y * s, (x - cx) * s + y * c]; };

  test("finds: each of the six things is told from the specks alone", () => {
    const what = { ring: turn(-2), river: (x, y, h) => [x + 3 * h, y], thread: (x, y, h) => [x * (1 + 3.5 * h / H), y / (1 + 3.5 * h / H)], parted: (x, y, h) => [x + (x > 0 ? 1.4 : -1.4) * h, y], shore: (x, y, h) => (x > 10 && h > 30 ? null : [x, y]), still: (x, y, h) => [x + 0.1 * h, y], drift: (x, y, h) => [x + h, y] };
    for (const [k, way] of Object.entries(what)) { const got = findOf(end(dye(way))); assert(got === k, `${k} was taken for ${got}`); }
    assert(KINDS.length === 6 && KINDS.every((k) => k in what), "a kind is not tested"); assert(STORY.hours === H, "another length of story");
  });
  test("finds: turns are counted, with their sign, in both hemispheres and across the date line", () => {
    for (const [lat, lon] of [[35, -50], [-40, 20], [30, 179.9]]) for (const a of [-2, 0.8, 1.5]) close(end(dye(turn(a), lat, lon)).turns, a, 0.06, `${a} turns at ${lat}, ${lon}`);
    // Going to and fro bends as much to the left as to the right.
    const o = end(dye((x, y, h) => [x + 60 * Math.sin(h / 6), y + 25 * Math.cos(h / 3)])); assert(Math.abs(o.turns) < 0.7 || findOf(o) !== "ring" || o.run > 60, "a swing is a turn");
    assert(findOf(end(dye((x, y, h) => [x + 6 * Math.sin(h / 2), y]))) !== "ring", "a swing on a line was taken for a wheel");
  });
  test("finds: a wheel that tears its water to a thread is not called a wheel", () => {
    const w = turn(1), o = end(dye((x, y, h) => { const [a, b] = w(x, y, h), s = 1 + 3 * h / H; return [a * s, b / s]; })); assert(o.grown > 2.4 && findOf(o) !== "ring", `grown ${o.grown}, ${findOf(o)}`);
  });
  test("finds: hour by hour or all at once is the same; nothing is said about nothing", () => {
    const pos = dye(turn(1.3)), a = new Watch(N, 3), b = new Watch(N, 3); for (let h = 1; h <= H; h++) a.take(pos, h); const x = a.at[H], y = b.take(pos, H); for (const k of ["turns", "run", "moved", "long", "score"]) close(x[k], y[k], 1e-12, k);
    assert(findOf(null) === null, "null"); assert(apart([0, 0.1, 0.2, 9, 9.1, 9.2]).score > 10 && apart(Array.from({ length: 60 }, (_, i) => i)).score < 2, "a gap, and none");
  });

  // A round hill of 25 cm, 120 km wide, at 31 degrees north and at 31 south.
  const hill = (lat0, tall = 0.25) => (lat, lon) => { const x = lon * KM * Math.cos(lat0 * Math.PI / 180), y = (lat - lat0) * KM; return tall * Math.exp(-(x * x + y * y) / (2 * 60 * 60)); };
  const run = (lat0, spin, hours, tall) => { const z = hill(lat0, tall), s = new Specks(new Slopes(z, lat0, 0), [[lat0, 0.5], [lat0 + 0.4, 0], [lat0 - 0.3, -0.3]]), z0 = [0, 1, 2].map((i) => z(s.lat[i], s.lon[i])); let turned = 0; for (let t = 0; t < hours; t += 0.5) { const a = Math.atan2(s.lat[0] - lat0, s.lon[0]); s.step(0.5, spin); let d = Math.atan2(s.lat[0] - lat0, s.lon[0]) - a; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); turned += d; } return { fell: z0.map((v, i) => v - z(s.lat[i], s.lon[i])), turned }; };
  test("beneath: on the turning Earth the specks go round the hill, the right way, and hardly come down", () => {
    for (const lat of [31, -31]) { const o = run(lat, 1, 48); assert(o.fell.every((v) => v > -0.005 && v < 0.05), `fell ${o.fell}`); 
      // The speed the slope and the turning Earth give on this hill, g/f dz/dr, over the 48 hours; friction and a grid of a quarter of a degree take a little of it.
      const r = 0.5 * KM * Math.cos(lat * Math.PI / 180), v = (9.81 / (1.4584e-4 * Math.sin(31 * Math.PI / 180))) * (0.25 * r / (60 * 60) * Math.exp(-(r * r) / 7200) / 1000), due = (v / (1000 * r)) * 48 * 3600;
      assert(Math.sign(o.turned) === (lat > 0 ? -1 : 1), "the wrong way round"); assert(Math.abs(o.turned) < due && Math.abs(o.turned) > 0.7 * due, `turned ${o.turned}, due ${due}`); }
    assert(run(31, 1, 48, -0.25).turned > 0.7, "around a hollow the other way");
  });
  test("beneath: with the Earth held still they run straight down, wherever they are", () => {
    for (const lat of [31, -31, 55]) { const o = run(lat, 0, 24); assert(o.fell.every((v) => v > 0.1), `fell ${o.fell}`); assert(Math.abs(o.turned) < 0.25, `turned aside by ${o.turned}`); }      // no more than the way they already had when it stopped
  });
  test("beneath: the specks are the visitor's own dye, picked by lot, and none begins where there is no height", () => {
    const pos = dye((x, y) => [x, y]), p = placesOf({ pos, hours: H }, 10, 3); assert(p.length > 40 && p.length < 95, `${p.length} of ${N}`); assert(p.every((q) => angleBetween(q, [35, -50]) * 6371 < 51), "outside the dye"); assert(JSON.stringify(p) === JSON.stringify(placesOf({ pos, hours: H }, 10, 3)), "another lot");
    const s = new Specks(new Slopes(() => NaN, 31, 0), [[31, 0]]); s.step(1, 1); assert(!s.live[0] && s.lat[0] === 31, "it moved without a slope");
  });
}
