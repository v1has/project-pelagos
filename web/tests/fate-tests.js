// What becomes of oil: the runs as they are read, how many specks stand where, and the North Sea of 10 June 2015.
import { readFate, partsAt, placeOf, AIR, TOP, DEEP, LOST, SPECKS, WINDS, BELOW, TRY, LEAD, at, saidBelow, saidTried, Column } from "../src/fate.js";
import { along, chartOf, eyeFor, seenBy, North, TWO, FIRST_H, LAST_H } from "../src/north.js";
import { Camera } from "../src/camera.js";
import { EARTH_RADIUS_M } from "../src/geo.js";
import { reading } from "../src/parts.js";
import { Blocks, wave, WIDE, DEPTH, SKY } from "../src/block.js";
import { createContext } from "../src/gl.js";

export function registerFateTests(test, { assert, close }) {
  const load = async () => readFate(await (await fetch("../data/shores/fate.json")).json()), count = (p) => { const n = [0, 0, 0, 0]; for (let i = 0; i < SPECKS; i++) n[placeOf(i, p)]++; return n; };

  test("fate: every speck stands where the model has it", async () => {
    const d = await load();
    for (const oil of ["light", "medium", "heavy", "bunker"]) for (const m of TWO) for (const w of WINDS) for (const [i, h] of [24, 48, 72].entries()) {
      const p = partsAt(d.ageing.oils[oil][m][w], h), n = count(p), r = d.ageing.oils[oil][m][w][i]; close(p.top, r[0], 1e-9, "afloat"); close(n[AIR], 1000 * r[1], 1.01, `${oil} ${m} ${w} ${h} air`); close(n[TOP], 1000 * r[0], 1.01, "afloat"); close(n[DEEP], 1000 * r[2], 1.01, "mixed in"); assert(n[LOST] <= 1000 * p.lost + 1, "lost");
    }
    const p = partsAt(d.ageing.oils.light.gnome[8], 0); assert(count(p)[TOP] === SPECKS, "at first all of it floats"); close(partsAt(d.ageing.oils.light.openoil[8], 12).top, (1 + d.ageing.oils.light.openoil[8][0][0]) / 2, 1e-9, "evenly between two times");
  });
  test("fate: what the page says of the runs is in the runs", async () => {
    const { ageing: { oils }, norse } = await load(), end = (o, m, w) => partsAt(oils[o][m][w], 72);
    assert(Math.abs(end("light", "gnome", 0).top - end("light", "openoil", 0).top) < 0.12, "without wind they are close"); for (const o of ["light", "bunker"]) assert(end(o, "gnome", 8).top - end(o, "openoil", 8).top > 0.5, `${o}: with wind they part`);
    for (const m of TWO) { assert(end("bunker", m, 8).air < 0.2, "little of the fuel turns into vapour"); assert(end("bunker", m, 8).water === 0, "the fuel takes up no water"); close(end("light", m, 8).water, 0.9, 0.001, "nine parts of ten"); }
    for (const o of Object.keys(norse.score)) for (const m of TWO) assert(norse.score[o][m].off > 3 * norse.score[o].moved, `${o}, ${m}: staying put would have been closer`);
    assert(Math.abs(norse.score.E80.gnome.off - norse.score.E80.openoil.off) < 0.5 && Math.abs(norse.score.E60.gnome.off - norse.score.E60.openoil.off) < 0.5, "for the two heaviest the waves make no difference");
    for (const o of ["PO", "E40", "E60", "E80"]) { const s = norse.slicks[o], low = Math.min(...s.map((x) => x.mid[1])); assert(s[0].mid[1] - low > 700 && s.at(-1).mid[1] - low > 700, `${o}: south, and back`); assert(!s.some((x) => x.h > 8.95 && x.h < 11.79), "almost three hours without a picture"); }
  });
  test("fate: the way of a model ends where its score says", async () => {
    const { norse: n } = await load(), oil = n.slicks.PO.at(-1).mid; for (const m of TWO) { const e = along(n.tracks[m], 24).at; close(Math.hypot(e[0] - oil[0], e[1] - oil[1]) / 1000, n.score.PO[m].off, 0.15, m); assert(along(n.tracks[m], 0).at.join() === n.tracks[m].mid[0].join(), "it begins at the beginning"); }
    assert(seenBy(n.slicks.PO, 5) === null && seenBy(n.slicks.PO, 13.4) === n.slicks.PO.at(-1), "the last picture taken");
  });
  test("fate: spoiled data are refused, and the story keeps to the winds there are", async () => {
    const good = await (await fetch("../data/shores/fate.json")).json(); for (const spoil of [(d) => { d.version = 2; }, (d) => { d.ageing.oils.light.gnome["8"][1][0] = 1.4; }, (d) => { d.ageing.oils.bunker.openoil["0"].pop(); }, (d) => { d.norse.slicks.E60[3].mid = [NaN, 0]; }, (d) => { d.norse.tracks.gnome.h.pop(); }]) { const d = structuredClone(good); spoil(d); let no = false; try { readFate(d); } catch { no = true; } assert(no, `accepted: ${spoil}`); }
    for (const b of BELOW) assert(WINDS.includes(b.wind) && good.ageing.oils[b.oil], b.id); assert(BELOW.reduce((a, b) => a + b.sec, 0) < 95 && TRY.reduce((a, b) => a + b.sec, 0) < 80, "it takes too long");
  });
  test("fate: every word stands long enough to be read, and does not change while it is read", async () => {
    const d = await load(); for (const [beats, said] of [[BELOW, saidBelow], [TRY, saidTried]]) for (const [i, b] of beats.entries()) {
      const [title, text, small] = said(b, d), known = i && said(beats[i - 1], d)[2] === small, need = reading(title, text, known ? "" : small); assert(title && text && (small || beats === BELOW), b.id); assert(i === beats.length - 1 || b.sec + (b.id === "above" ? LEAD.below : 0) > need - 0.4, `${b.id}: ${b.sec} s for words that take ${need.toFixed(1)}`); assert(!/\d+ hours|\d\d:\d\d/.test((beats === TRY ? "" : title) + text), `${b.id}: a clock in the words`); if (beats === TRY) assert(saidTried(b, d, b.h[1])[1] === text, `${b.id}: the words change with the hour`);
    } assert(LEAD.below > 4 && LEAD.tried > 4, "the first words");
    let was = -1; for (let s = 0; s < 62; s += 0.25) { const q = at(TRY, s); if (q.b.id === "models" && was > 13) was = 0; assert(q.h >= was - 1e-9 && q.h >= FIRST_H && q.h <= LAST_H, `the day runs back at ${s}`); was = q.h; } const blow = BELOW[0].sec + BELOW[1].sec + 1.5; assert(at(BELOW, blow).h === 0 && at(BELOW, blow).b.id === "blow" && at(BELOW, blow + 1).h > 0, "the wind waits until it has been said");
  });
  test("fate: both blocks look equally large, and stay in their room", () => {
    const gl = createContext(document.createElement("canvas")), b = new Blocks(gl), r = { x: 400, y: 80, w: 900, h: 600 }; for (const t of [0, 6.8, 20.5]) { b.place(r, t); const wide = [0, 1].map((k) => { const P = [-0.5, 0.5].flatMap((x) => [-DEPTH, 0, 0.7 * SKY].flatMap((y) => [-WIDE / 2, WIDE / 2].map((z) => b.project(k, [x, y, z])))); for (const [x, y] of P) assert(x > r.x - 2 && x < r.x + r.w + 2 && y > r.y - 2 && y < r.y + r.h + 2, `out of the room: ${x}, ${y}`); return Math.max(...P.map((p) => p[0])) - Math.min(...P.map((p) => p[0])); }); close(wide[0] / wide[1], 1, 0.06, "neither is larger"); } b.dispose();
  });
  test("fate: over the North Sea the chart lies where the globe has the sea, and the camera stands where it is wanted", () => {
    const from = [60.02755, 2.3837], W = 1200, H = 700, r = { x: 400, y: 80, w: 760, h: 500 }, shift = [0.17, 0.04], [lat, lon, dist] = eyeFor(r, W, H, shift, from, [700, 800], [7000, 7500]), c = chartOf({ lat, lon, dist, shift }, W, H, from);
    const m = c.to([700, 800]); close(m[0], r.x + r.w / 2, 0.01, "in the middle of the room"); close(m[1], r.y + r.h / 2, 0.01, "in the middle of the room"); close(7500 / c.mpp, r.h, 0.01, "it just fits"); assert(7000 / c.mpp <= r.w, "it fits across");
    for (const p of [[0, 0], [2500, -1800], [-1200, 3900]]) { const q = c.from(c.to(p)); close(q[0], p[0], 1e-6, "there and back"); close(q[1], p[1], 1e-6, "there and back"); } const n = c.to([0, 1000]), e = c.to([1000, 0]), o = c.to([0, 0]); assert(n[1] < o[1] && Math.abs(n[0] - o[0]) < 1e-9 && e[0] > o[0], "north is up, east is right");
    const canvas = document.createElement("canvas"); canvas.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px`; document.body.append(canvas); const cam = new Camera(canvas); Object.assign(cam, { lat, lon, dist, shift }); const g = cam.locate(from[0] + 2000 / ((EARTH_RADIUS_M * Math.PI) / 180), from[1], cam.matrices(W / H)), q = c.to([0, 2000]); canvas.remove(); assert(g, "the ground is in sight, near as it is"); close(g[0], q[0], 2, "as on the globe"); close(g[1], q[1], 2, "as on the globe");
  });
  test("fate: the picture draws, and is put away", async () => {
    const d = await load(), gl = createContext(Object.assign(document.createElement("canvas"), { width: 300, height: 200 })), c = new Column(gl), p = TWO.map((m) => partsAt(d.ageing.oils.light[m][8], 72)); c.step(0.02, p, 8, true); c.draw(1); assert(gl.getError() === 0, "an error on the card");
    let up = 0, down = 0; for (let i = 0; i < 2 * SPECKS; i++) { if (c.at[5 * i + 3] < 0.01) continue; const [x, y, z, , big] = c.at.subarray(5 * i, 5 * i + 5); assert(Math.abs(x) < 0.5 && Math.abs(z) < WIDE / 2 && y > -DEPTH && y < 1.05 * SKY, `outside its block: ${x}, ${y}, ${z}`); if (big > 1.13) { up++; assert(y > 0.02, `vapour at ${y}`); } else if (big < 1) { down++; assert(y < wave(x, z, c.amp, c.t) - 0.02, `mixed in at ${y}`); } } close(up / 1000, p[0].air + p[1].air, 0.01, "in the air"); close(down / 1000, p[0].deep + p[1].deep, 0.02, "in the water"); c.dispose(); assert(gl.getError() === 0, "an error when it was put away");
  });
  test("fate: the North Sea shows the oil where it was seen, and nothing where nobody looked", async () => {
    const d = await load(), canvas = Object.assign(document.createElement("canvas"), { width: 300, height: 200 }), gl = createContext(canvas), n = new North(gl, d.norse), c = { mpp: 45, mid: [150, 100], at: [600, 800] }, X = ([e, v]) => [150 + (e - 600) / 45, 100 - (v - 800) / 45];
    const look = (h, models = 0, at = n.state(d.norse.slicks.E60, h).mid) => { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); n.draw(1, c, h, models); const [x, y] = X(at), px = new Uint8Array(4 * 25); gl.readPixels(Math.round(x) - 2, 200 - Math.round(y) - 3, 5, 5, gl.RGBA, gl.UNSIGNED_BYTE, px); const sum = [0, 0, 0]; for (let i = 0; i < 100; i += 4) for (const k of [0, 1, 2]) sum[k] += px[i + k] / 25; return sum; };
    const seen = look(8.6), gone = look(10.4), sea = look(8.6, 0, [-1500, 3800]), other = look(8.6, 1); assert(gl.getError() === 0, "an error on the card"); assert(seen[0] > 40 && seen[0] > 2 * seen[2] && sea[0] < 3, `orange where the oil is: ${seen}, water ${sea}`); assert(gone[0] < 0.92 * seen[0] && gone[0] > 10, `paler where nobody looked: ${gone}`); assert(other[0] < 0.25 * seen[0], `with the models only the one they were asked about: ${other}`);
    assert(n.hours.length === 22, `22 pictures: ${n.hours.length}`); assert(n.state(d.norse.slicks.PO, 10.4).blind === 1 && n.state(d.norse.slicks.PO, 8).blind === 0, "blind"); n.dispose();
  });
}
