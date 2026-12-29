// What becomes of oil: the runs as they are read, how many specks stand where, and the North Sea of 10 June 2015.
import { readFate, partsAt, placeOf, AIR, TOP, DEEP, LOST, SPECKS, TWO, WINDS, BELOW, TRY, along, seenBy, sightOf, Column } from "../src/fate.js";
import { Blocks, wave, WIDE, DEPTH, SKY } from "../src/block.js";
import { createContext } from "../src/gl.js";

export function registerFateTests(test, { assert, close }) {
  const load = async () => readFate(await (await fetch("../data/shores/fate.json")).json()), count = (p) => { const n = [0, 0, 0, 0]; for (let i = 0; i < SPECKS; i++) n[placeOf(i, p)]++; return n; };

  test("fate: every speck stands where the model has it", async () => {
    const d = await load();
    for (const oil of ["light", "bunker"]) for (const m of TWO) for (const w of WINDS) for (const [i, h] of [24, 48, 72].entries()) {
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
    for (const b of BELOW) assert(WINDS.includes(b.wind) && good.ageing.oils[b.oil], b.id); assert(BELOW.reduce((a, b) => a + b.sec, 0) < 60 && TRY.reduce((a, b) => a + b.sec, 0) < 35, "it takes too long");
  });
  test("fate: both blocks look equally large, and stay in their room", () => {
    const gl = createContext(document.createElement("canvas")), b = new Blocks(gl), r = { x: 400, y: 80, w: 900, h: 600 }; for (const t of [0, 6.8, 20.5]) { b.place(r, t); const wide = [0, 1].map((k) => { const P = [-0.5, 0.5].flatMap((x) => [-DEPTH, 0, 0.7 * SKY].flatMap((y) => [-WIDE / 2, WIDE / 2].map((z) => b.project(k, [x, y, z])))); for (const [x, y] of P) assert(x > r.x - 2 && x < r.x + r.w + 2 && y > r.y - 2 && y < r.y + r.h + 2, `out of the room: ${x}, ${y}`); return Math.max(...P.map((p) => p[0])) - Math.min(...P.map((p) => p[0])); }); close(wide[0] / wide[1], 1, 0.06, "neither is larger"); } b.dispose();
  });
  test("fate: the leaning chart keeps north up and lines straight", () => {
    const s = sightOf({ x: 0, y: 0, w: 900, h: 600 }, 1, 1, 0), p = [[0, 0], [0, 2000], [0, 4000]].map(s.to); assert(p[0][1] > p[1][1] && p[1][1] > p[2][1], "north is up"); assert(p[0][1] - p[1][1] > p[1][1] - p[2][1] && p[2][2] > p[0][2], "further away is smaller"); const [a, m, b] = [[-3000, -2000], [0, 0], [3000, 2000]].map(s.to); close((m[0] - a[0]) * (b[1] - a[1]) - (m[1] - a[1]) * (b[0] - a[0]), 0, 0.5, "straight");
    const flat = sightOf({ x: 0, y: 0, w: 900, h: 600 }, 1, 0, 0); close(flat.to([1000, 0])[0] - flat.to([0, 0])[0], 1000 * flat.s, 1e-6, "a map before it leans");
  });
  test("fate: the picture draws, and is put away", async () => {
    const d = await load(), gl = createContext(Object.assign(document.createElement("canvas"), { width: 300, height: 200 })), c = new Column(gl), p = TWO.map((m) => partsAt(d.ageing.oils.light[m][8], 72)); c.step(0.02, p, 8, true); for (const sight of [null, sightOf(c.room(), 1.5, 1, 3)]) c.draw(1, sight); assert(gl.getError() === 0, "an error on the card");
    let up = 0, down = 0; for (let i = 0; i < 2 * SPECKS; i++) { if (c.at[5 * i + 3] < 0.01) continue; const [x, y, z, , big] = c.at.subarray(5 * i, 5 * i + 5); assert(Math.abs(x) < 0.5 && Math.abs(z) < WIDE / 2 && y > -DEPTH && y < 1.05 * SKY, `outside its block: ${x}, ${y}, ${z}`); if (big > 1.13) { up++; assert(y > 0.02, `vapour at ${y}`); } else if (big < 1) { down++; assert(y < wave(x, z, c.amp, c.t) - 0.02, `mixed in at ${y}`); } } close(up / 1000, p[0].air + p[1].air, 0.01, "in the air"); close(down / 1000, p[0].deep + p[1].deep, 0.02, "in the water"); c.dispose(); assert(gl.getError() === 0, "an error when it was put away");
  });
}
