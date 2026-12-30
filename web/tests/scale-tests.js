// How much is that: the towers, the stack and the block are drawn from the numbers the page says (weigh.js), and the ground under the raised sea has no steps (layers.js).
import { TOWER, BEAD, YEAR, RANGE, OIL, BURJ, EVEREST, SHARE, week, towers, high, places, half, people, Week, Stack } from "../src/weigh.js";
import { underLand } from "../src/layers.js";
import { BEATS, said } from "../src/plastic.js";

export function registerScaleTests(test, { assert, close }) {
  test("scale: a week of plastic is what the page says, and there is a bead for every ten tonnes", () => {
    const n = towers(week()); assert(n > 2.5 && n < 2.75, `${n} towers`); const w = new Week(); assert(w.many === 3 && w.n === Math.round(week() / BEAD) && w.one.at.length === w.per && w.per * BEAD === TOWER.iron, `${w.many}, ${w.n}, ${w.one.at.length} of ${w.per}`);
    for (const [x, h] of w.one.at) assert(h > 0 && h < TOWER.high && Math.abs(x) < half(h), "a bead outside its tower"); const p = places(50); assert(p.at.length === 50 && p.d > 1, "places");
  });
  test("scale: a year of towers stands 45 km high, five Everests; the range is said with it", () => {
    const top = high(365.25 / 7); close(top, (YEAR / TOWER.iron) * TOWER.high, 1); assert(Math.round(top / 1000) === 45 && Math.round(top / EVEREST) === 5 && high(1) > BURJ, `${top} m`);
    const [, text, small] = said(BEATS.find((b) => b.id === "stack"), { things: { ways: { bottle: {} } }, futures: { runs: new Proxy({}, { get: () => ({ p50: [1] }) }) }, nets: {} }); assert(text.includes("45 kilometres") && text.includes("five times Mount Everest"), text); for (const t of RANGE) assert(small.includes(`${Math.round((towers(t) * TOWER.high) / 1000)}`), small);
  });
  test("scale: one more person every two seconds, and the oil of 2010 in a block of 80 m", () => { close(SHARE, 31.9, 0.1); assert(people(0) === 0 && people(22) === 10, `${people(22)}`); assert(Math.round(OIL.edge) === 80 && Math.round(OIL.m3 / OIL.pool) === 203, `${OIL.edge} m, ${OIL.m3 / OIL.pool} pools`); });
  test("scale: the stack is drawn from the first week to the last without a gap", () => {
    const cv = Object.assign(document.createElement("canvas"), { width: 900, height: 600 }), g = cv.getContext("2d", { willReadFrequently: true }), ink = { _on: () => g, text() {} }, r = { x: 0, y: 0, w: 900, h: 600 }, s = new Stack(); let was = 0;
    for (const x of [0, 0.3, 0.6, 1]) { g.clearRect(0, 0, 900, 600); s.draw(ink, r, x); const a = g.getImageData(318, 0, 13, 600).data, white = (y) => { for (let i = 0; i < 13; i++) if (a[4 * (13 * y + i)] > 150 && a[4 * (13 * y + i) + 3] > 150) return true; return false; }; let top = 0, end = 599; while (top < 599 && !white(top)) top++; while (end > top && !white(end)) end--; let gap = 0, most = 0; for (let y = top; y <= end; y++) { gap = white(y) ? 0 : gap + 1; most = Math.max(most, gap); } const n = end - top; assert(most < 30, `a gap of ${most}`); assert(n > 250 && n < 560, `${x}: ${n} pixels high`); assert(n > was - 30, "it shrinks"); was = n; }
  });
  test("raised sea: under the land the height goes on without a step, and at sea nothing changes", () => {
    const nlat = 24, nlon = 48, grid = { nlat, nlon, lat0: -46, dlat: 4, lon0: -180, dlon: 7.5 }, NONE = -32768, d = new Int16Array(2 * nlat * nlon).fill(500); for (let r = 0; r < nlat; r++) for (let c = 30; c < 48; c++) d[2 * (r * nlon + c)] = -200; for (let r = 8; r < 14; r++) for (let c = 10; c < 36; c++) d[2 * (r * nlon + c)] = NONE;
    const f = underLand(d, grid); for (let i = 0; i < nlat * nlon; i++) { assert(f[2 * i] === d[2 * i], "the heights themselves were changed"); if (d[2 * i] !== NONE) assert(f[2 * i + 1] === d[2 * i], "the sea stands elsewhere than its height"); else assert(f[2 * i + 1] >= -200 && f[2 * i + 1] <= 500, `${f[2 * i + 1]} under the land`); }
    for (let c = 11; c < 35; c++) assert(Math.abs(f[2 * (10 * nlon + c) + 1] - f[2 * (10 * nlon + c - 1) + 1]) < 260, `a step at ${c}`);
  });
}
