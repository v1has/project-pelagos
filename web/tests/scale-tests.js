// How much is that: the towers, the stack and the block are drawn from the numbers the page says (weigh.js), and the ground under the raised sea has no steps (layers.js).
import { TOWER, BEAD, YEAR, RANGE, OIL, BURJ, EVEREST, SHARE, week, towers, high, places, half, people, Week, Stack } from "../src/weigh.js";
import { YEARLY, COVERED, LOST, OTHER, TALLEST, thick, slab, eye, SETTLED } from "../src/ice.js";
import { AREA, ISLAND } from "../src/manhattan.js";
import { iceWords } from "../src/rising.js";
import { holder, reading } from "../src/parts.js";
import { underLand, ashore } from "../src/layers.js";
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
  test("scale: a year of ice on Manhattan is as high as the page says, on the island that is drawn", () => {
    let a = 0; for (let i = 0; i < ISLAND.length; i += 2) { const j = (i + 2) % ISLAND.length; a += (ISLAND[i] * ISLAND[j + 1] - ISLAND[j] * ISLAND[i + 1]) / 2e4; } close(Math.abs(a), AREA, 1); close(YEARLY, 399 / 0.917 / AREA, 1e-9); assert(YEARLY > 7.5 && YEARLY < 8 && Math.round(COVERED) === 25, `${YEARLY} km, ${COVERED} days`); close((COVERED / 365.25) * YEARLY * 1000, TALLEST.m, 1e-6);
    const [title, text, , small] = iceWords; assert(text.includes("almost eight kilometres") && text.includes("25 days") && small.includes(`${LOST[0] + LOST[1]} billion`) && small.includes("seven to nine"), text + small); assert(Math.round(thick(OTHER[0])) === 7 && Math.round(thick(OTHER[1])) === 9, "the range"); assert(reading(title, text, small) < 18, "too much to read");
    const cv = Object.assign(document.createElement("canvas"), { width: 900, height: 600 }), g = cv.getContext("2d", { willReadFrequently: true }), says = [], ink = { _on: () => g, text: (t, x, y) => { says.push(t); assert(x > 0 && x < 900 && y > 0 && y < 600, `${t} at ${x}, ${y}`); } }, ice = () => { const d = g.getImageData(0, 0, 900, 600).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 2] > 110 && d[i + 2] > d[i]) n++; return n; }; let was = -1; for (const x of [0, 0.3, 1]) { g.clearRect(0, 0, 900, 600); slab(ink, { x: 0, y: 0, w: 900, h: 600 }, x, 12 * x); const n = ice(); assert(n > was + 200 || !x, `${x}: ${n}, before ${was}`); was = n; } assert(says.includes("7.9 km") && says.includes("one year") && says.includes("the tallest tower, 541 m"), says.join());
  });
  test("scale: the ice is seen from above and then from the side, its words stay in the window and its ruler never jumps", () => {
    const g = document.createElement("canvas").getContext("2d"), r = { x: 0, y: 0, w: 620, h: 560 }; let was = null, most = 0, says; const ink = { _on: () => g, text: (t, x, y, o) => { const w = o.align === "center" ? 0 : 62; assert(x > 0 && x + w < 620 && y > 0 && y < 560, `${t} at ${x}, ${y}`); says.push([t, x, y]); } };
    for (let t = 1; t <= 13; t++) assert(eye(t) < eye(t - 1), `it does not come down at ${t}`); assert(eye(0) === 80 && Math.abs(eye(60) - 20) < 1e-9 && eye(SETTLED) < 21.5, "from where to where"); for (let f = 0; f <= 2600; f++) { const t = f < 1000 ? f / 60 : 16.7 + (f - 1000) / 6; says = []; slab(ink, r, 1, t); const k = says.find((s) => s[0] === "7.9 km"); if (was) most = Math.max(most, Math.hypot(k[1] - was[1], k[2] - was[2])); was = k; } assert(most > 0.5 && most < 5, `${most} pixels in a frame`);
  });
  test("raised sea: under the land the height goes on without a step, and at sea nothing changes", () => {
    const nlat = 24, nlon = 48, grid = { nlat, nlon, lat0: -46, dlat: 4, lon0: -180, dlon: 7.5 }, NONE = -32768, d = new Int16Array(2 * nlat * nlon).fill(500); for (let r = 0; r < nlat; r++) for (let c = 30; c < 48; c++) d[2 * (r * nlon + c)] = -200; for (let r = 8; r < 14; r++) for (let c = 10; c < 36; c++) d[2 * (r * nlon + c)] = NONE;
    const f = underLand(d, grid); for (let i = 0; i < nlat * nlon; i++) { assert(f[2 * i] === d[2 * i], "the heights themselves were changed"); if (d[2 * i] !== NONE) assert(f[2 * i + 1] === d[2 * i], "the sea stands elsewhere than its height"); else assert(f[2 * i + 1] >= -200 && f[2 * i + 1] <= 500, `${f[2 * i + 1]} under the land`); }
    for (let c = 11; c < 35; c++) assert(Math.abs(f[2 * (10 * nlon + c) + 1] - f[2 * (10 * nlon + c - 1) + 1]) < 260, `a step at ${c}`);
  });
  test("raised sea: the land climbs from its shore to stand above the water, and the sea is not touched", () => {
    const nlat = 60, nlon = 120, NONE = -32768, scale = 0.002, grid = { nlat, nlon, lat0: 0, dlat: 0.24, lon0: 0, dlon: 0.24 }, d = new Int16Array(2 * nlat * nlon).fill(100); for (let r = 0; r < nlat; r++) for (let c = 40; c < 90; c++) d[2 * (r * nlon + c)] = NONE;
    const was = underLand(d, grid), f = ashore(d, was.slice(), grid, scale), up = (c) => (f[2 * (30 * nlon + c) + 1] - was[2 * (30 * nlon + c) + 1]) * scale;
    for (let c = 0; c < 40; c++) assert(up(c) === 0, `the sea was raised at ${c}`); for (let c = 41; c < 65; c++) { assert(up(c) >= up(c - 1) - 0.003, `it falls at ${c}`); assert(up(c) - up(c - 1) < 0.2, `a cliff at ${c}`); }
    assert(up(40) < 0.02, "a step at the shore"); assert(up(64) > 0.9, `only ${up(64)} m`); assert(Math.abs(up(45) - up(84)) < 0.01, "the two shores differ");
  });
  test("a button that is held: down and up, one word when it was too short, and by the keyboard", () => {
    const seen = [], b = holder("hold it", (v) => seen.push(v)), go = (type, props = {}) => b.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props)); document.body.append(b);
    assert(b.textContent === "hold itpress and hold", b.textContent); go("pointerdown", { button: 0, pointerId: 1 }); assert(b.getAttribute("aria-pressed") === "true" && b.classList.contains("on"), "not held"); go("pointerup"); go("lostpointercapture");
    assert(b.textContent.includes("keep it pressed"), "nobody says it was too short"); go("keydown", { key: " " }); go("keydown", { key: " ", repeat: true }); go("keyup"); assert(seen.join() === "true,false,true,false", seen.join()); b.remove();
  });
}
