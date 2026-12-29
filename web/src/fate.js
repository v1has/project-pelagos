// What becomes of oil. Two pictures that the summer of 2010 leads to, and both come out of runs of models that others built and use:
// PyGNOME (NOAA) and OpenOil (Norway's weather service), run by branch research/oil-transport-investigation, packed by scripts/build_fate.py.
//
// Column: two blocks cut out of the sea (block.js draws them). Of 1 000 cubic metres every speck is one, and each stands where a model has it: in the air, on the water, mixed
// into it. The two stand side by side, as two answers. They are not the two ends of a range: nobody has shown that the truth lies between them.
// How many specks are where is the models' word, after 24, 48 and 72 hours, and drawn evenly in between. How deep a speck hangs and how high
// the waves go is drawing: the runs did not keep it, and the page says so.
//
// Tried: the North Sea on 10 June 2015 (north.js), when oil was let out on purpose and a radar watched it for eight hours. It is told as the summer
// of 2010 is (gulf.js): on the same Earth, seen from straight above, with the date as the title. Orange is what was seen, turquoise what the two
// models make of the wind and the currents of that day. Both miss by more than the oil moved, and that is the point.
//
// Words stand still for as long as it takes to read them (reading() in parts.js, and a test for every beat); what runs is the picture and the
// line of the day below it.
import { Blocks, room, wave, WIDE, DEPTH, SKY, PITCH, ABOVE } from "./block.js";
import { North, chartOf, eyeFor, dayLine, TWO, TITLE, FIRST_H, LAST_H } from "./north.js";
import { INK } from "./event-draw.js";
import { el } from "./ui.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, num = (x, a, b) => typeof x === "number" && Number.isFinite(x) && x >= a && x <= b, TAU = 2 * Math.PI;
export const SPECKS = 1000, WINDS = [0, 4, 8, 12];
export const OILS = ["light", "medium", "heavy", "bunker"], OIL_NAMES = { light: "light oil", medium: "medium", heavy: "heavy", bunker: "ship's fuel" };
export const BLOWS = { 0: "no wind", 4: "a gentle breeze", 8: "a fresh breeze", 12: "a strong breeze" };

export function readFate(d) {
  const bad = (m) => { throw new Error(`fate.json: ${m}`); }, a = d?.ageing, n = d?.norse; if (d?.format !== "pelagos-fate" || d.version !== 1) bad("unknown format");
  if (!a?.oils || String(a.winds) !== String(WINDS) || String(a.hours) !== "24,48,72") bad("the oils");
  for (const o of OILS) for (const m of TWO) for (const w of WINDS) { const r = a.oils[o]?.[m]?.[w]; if (!Array.isArray(r) || r.length !== 3 || !r.every((q) => q.length === 4 && q.every((x) => num(x, 0, 1)) && q[0] + q[1] + q[2] < 1.01)) bad(`${o}, ${m}, ${w}`); }
  const spot = (p) => Array.isArray(p) && p.length === 2 && p.every((x) => num(x, -1e5, 1e5)); if (!n?.slicks || !["PO", "E40", "E60", "E80"].every((o) => Array.isArray(n.slicks[o]) && n.slicks[o].length > 1 && n.slicks[o].every((s) => num(s.h, 0, 24) && spot(s.mid) && s.rings.every((r) => r.length < 1000 && r.every(spot))))) bad("the slicks");
  if (!TWO.every((m) => { const t = n.tracks?.[m]; return t && t.h.length === t.mid.length && t.h.length === t.specks.length && t.h.every((h) => num(h, 0, 24)) && t.mid.every(spot) && t.specks.every((s) => s.every(spot)); })) bad("the tracks");
  if (!["PO", "E40", "E60", "E80"].every((o) => num(n.score?.[o]?.moved, 0, 100) && TWO.every((m) => num(n.score[o][m]?.off, 0, 100)))) bad("the scores"); return d;
}
// The parts of the oil after `h` hours: { air, top, deep, water, lost }. lost: what a model's own account no longer holds.
export function partsAt(table, h) {
  const x = clamp(h, 0, 72) / 24, i = Math.min(2, Math.floor(x)), a = i ? table[i - 1] : [1, 0, 0, 0], b = table[i], v = a.map((q, k) => q + (b[k] - q) * (x - i)); return { top: v[0], air: v[1], deep: v[2], water: v[3], lost: Math.max(0, 1 - v[0] - v[1] - v[2]) };
}
export const AIR = 0, TOP = 1, DEEP = 2, LOST = 3;
// Where speck number `rank` of SPECKS is. The first to go into the air are always the same ones, and so are the first to go down.
export function placeOf(rank, p) { const u = (rank + 0.5) / SPECKS; return u < p.air ? AIR : u >= 1 - p.deep ? DEEP : u >= 1 - p.deep - p.lost ? LOST : TOP; }

// ------------------------------------------------------------------ the picture
const HALF = 0.5, FIVE = 5;      // numbers for each speck: x, y, z, light, size

export class Column {
  constructor(gl) {
    this.gl = gl; this.blocks = new Blocks(gl); const n = SPECKS * TWO.length; this.at = new Float32Array(FIVE * n); this.lot = new Float32Array(4 * n); this.rank = new Uint16Array(n);
    let s = 20150610; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
    for (let k = 0; k < TWO.length; k++) { const r = Array.from({ length: SPECKS }, (_, i) => i); for (let i = SPECKS - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } for (let i = 0; i < SPECKS; i++) { this.rank[k * SPECKS + i] = r[i]; this.lot.set([(i + rnd()) / SPECKS, rnd(), rnd(), rnd()], 4 * (k * SPECKS + i)); } }
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.at.byteLength, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12); gl.bindVertexArray(null);
    this.t = 0; this.amp = 0.006; this.fresh = true;
  }
  room() { return room(); }
  // parts: one { air, top, deep, water, lost } for each model. now: without a way there.
  // lit: one of the three places only (AIR, TOP, DEEP), or all of them.
  step(dt, parts, wind, now = false, lit = null) {
    const r = (this.r = this.room()); this.t += dt; this.amp += (0.006 + 0.0036 * wind - this.amp) * (now ? 1 : 1 - Math.exp(-1.1 * dt)); const { at, lot, rank, t, amp } = this, head = r.w < 460 ? 22 : 50; this.blocks.place({ ...r, y: r.y + head, h: r.h - head - 30 }, t); now ||= this.fresh; this.fresh = false; this.parts = parts;
    for (let k = 0; k < TWO.length; k++) {
      const p = parts[k], thick = 0.006 + 0.03 * p.water;
      for (let i = k * SPECKS; i < (k + 1) * SPECKS; i++) {
        const j = FIVE * i, l = 4 * i, b = lot[l + 1], c = lot[l + 2], q = placeOf(rank[i], p), sway = t * (0.25 + 0.5 * c) + 9 * b, far = Math.sqrt(lot[l]), way = TAU * lot[l + 3]; let x = 0.44 * far * Math.cos(way), z = 0.43 * WIDE * far * Math.sin(way), y, light, size = 1;
        if (q === AIR) { const e = Math.pow(b, 1.25); x = x * (1 - 0.12 * e) + (0.02 + 0.035 * e) * Math.sin(0.7 * sway); z = z * (1 - 0.12 * e) + 0.03 * e * Math.cos(0.6 * sway); y = 0.05 + amp + (SKY - 0.05) * (0.9 + 0.1 * c) * e + 0.012 * Math.sin(1.3 * sway); light = 0.62 * (1 - 0.7 * e); size = 1.15 + 0.7 * e; }
        else if (q === DEEP) { x = clamp(1.08 * x + 0.03 * Math.sin(sway) * (0.4 + wind / 12), -0.475, 0.475); z = clamp(1.08 * z + 0.02 * Math.cos(0.8 * sway), -0.475 * WIDE, 0.475 * WIDE); y = -(0.06 + amp + (DEPTH - 0.11 - amp) * Math.pow(b, 1.7)) + 0.012 * Math.cos(sway * 1.2); light = 0.95 - 0.35 * b; size = 0.9; }
        else { x += 0.008 * Math.sin(sway); y = wave(x, z, amp, t) + thick * (b - 0.2); light = q === LOST ? 0 : 1; size = 1.12; }
        if (lit !== null && q !== lit) light *= 0.2; const f = now ? 1 : 1 - Math.exp(-dt * (0.7 + 1.5 * c)), g = q === TOP && Math.abs(at[j + 1] - y) < 0.07 ? 1 - Math.exp(-dt * 14) : f, e = now ? 1 : 1 - Math.exp(-dt * 3); at[j] += (x - at[j]) * e; at[j + 1] += (y - at[j + 1]) * g; at[j + 2] += (z - at[j + 2]) * e; at[j + 3] += (light - at[j + 3]) * f; at[j + 4] += (size - at[j + 4]) * f;
      }
    }
  }
  draw(px) {
    const { gl } = this; this.blocks.backdrop(this.r ?? room(), px); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    if (this.r) { gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.at); this.blocks.draw(px, this.amp, this.t, (k) => { gl.bindVertexArray(this.vao); gl.drawArrays(gl.POINTS, k * SPECKS, SPECKS); }); }
    gl.bindVertexArray(null); gl.enable(gl.DEPTH_TEST);
  }
  // Who says it, and how many of 100 parts are where.
  ink(ink, show = 1, lit = null) {
    if (!this.r || !this.parts) return; const beside = clamp(1 - (this.blocks.pitch - PITCH) / 0.35, 0, 1); const g = ink._on(), { r, blocks: B, amp } = this, small = r.w < 460, size = small ? 12.5 : 15, big = small ? 19 : 32; g.save(); g.setLineDash([]); g.globalAlpha = show;
    TWO.forEach((m, k) => {
      g.globalAlpha = show; const p = this.parts[k], n = (v) => Math.round(100 * v), corner = (y) => B.project(k, [-HALF, y, -WIDE / 2]), x = corner(0)[0], over = Math.max(r.y + 6, corner(SKY)[1] - (small ? 14 : 62)); B.edges(g, k, amp, this.t); ink.text(TITLE[m][0], x, over, { size: small ? 15 : 19, color: INK.computed }); if (!small) ink.text(TITLE[m][1], x, over + 21, { size: 13, color: "#cfd8dc" });
      for (const [v, t, y, dx] of [[p.air, "in the air", corner(0.62 * SKY)[1], 0], [p.top, "afloat", corner(amp)[1] - (small ? 15 : 24), 0], [p.deep, "mixed in", corner(-0.42 * DEPTH)[1], small ? 6 : 12]]) if (n(v) > 0) { const s = `${n(v)}`, here = WHOM.findIndex((w) => w[0] === t); g.globalAlpha = show * beside * (lit === null || lit === here ? 1 : 0.25); if (lit === here && !small) { ink.text(WHOM[here][1], x + dx, y, { size: 19, weight: 520, color: "#fff" }); continue; } ink.text(s, x + dx, y, { size: big, color: "#fff" }); ink.text(t, x + dx + 5 + s.length * big * 0.56, y + big * 0.1, { size, color: "#e6ebee" }); }
    }); g.restore();
  }
  dispose() { const { gl } = this; gl.deleteBuffer(this.buf); this.blocks.dispose(); gl.deleteVertexArray(this.vao); }
}

// ------------------------------------------------------------------ both, told
// Everything follows from the second one is at. h: from which hour to which; still: for so many seconds it does not run yet. The words of a beat
// stay as they are until the next one. The last beat stays, and there the wind is the visitor's.
// look: "above" is how a satellite sees it; whom: which of the three places is lit, one after the other.
const calm = { wind: 0, oil: "light" }, blown = { wind: 8, oil: "light" }, fuel = { wind: 8, oil: "bunker" };
export const BELOW = [
  { id: "above", sec: 10, h: [0, 0], ...calm }, { id: "calm", sec: 11.5, h: [0, 72], ...calm }, { id: "blow", sec: 7, still: 2, h: [0, 72], ...blown }, { id: "two", sec: 9.6, h: [72, 72], ...blown },
  { id: "why", sec: 9.8, h: [72, 72], ...blown }, { id: "fuel", sec: 9, still: 0.5, h: [0, 72], ...fuel }, { id: "whom", sec: 9.8, h: [72, 72], ...blown }, { id: "choose", sec: 10, h: [72, 72], ...blown },
];
export function pitchAt(id, since, sec) { return PITCH + (ABOVE - PITCH) * (id === "above" ? 1 - ease((since - sec + 2.8) / 2.8) : id === "two" ? ease((since - 1.2) / 2) * (1 - ease((since - sec + 2.6) / 2.4)) : 0); }
export const WHOM = [["in the air", "who works beside it"], ["afloat", "birds, turtles, coasts"], ["mixed in", "eggs, larvae, the sea floor"]];
// The way of the oil once; then the same hours again, with the models. see: what lies in the middle, metres, and how much sea fits into the picture.
const NEAR = { at: [600, 1150], box: [5200, 4600] }, ALL = { at: [700, 620], box: [7000, 7500] }, FAR = { at: [3400, -1500], box: [14600, 9600] };
export const TRY = [{ id: "pour", sec: 13, still: 3.4, h: [FIRST_H, 5.6], see: NEAR }, { id: "south", sec: 12, h: [5.6, 8.92], see: ALL }, { id: "dark", sec: 6.5, h: [8.92, 11.75], see: ALL }, { id: "back", sec: 7, h: [11.75, LAST_H], see: ALL }, { id: "models", sec: 15, still: 1.5, h: [FIRST_H, LAST_H], see: FAR }, { id: "miss", sec: 9, h: [LAST_H, LAST_H], see: FAR }];
export const LEAD = { below: 5.5, tried: 5 };      // seconds for the first words, while the globe is still there
export const at = (beats, s) => { let i = 0, a = 0; while (i < beats.length - 1 && s >= a + beats[i].sec) a += beats[i++].sec; const b = beats[i], w = b.still || 0, x = clamp((s - a) / b.sec, 0, 1), y = clamp((s - a - w) / (b.sec - w), 0, 1); return { b, i, x, since: s - a, h: b.h[0] + (b.h[1] - b.h[0]) * y }; };
const total = (b) => b.reduce((a, x) => a + x.sec, 0), pc = (v) => Math.round(100 * v);
// What is said at each beat: [title, text, small]. d: the runs (readFate).
export function saidBelow(b, d) {
  const [g, o] = TWO.map((k) => partsAt(d.ageing.oils[b.oil][k][b.wind], 72)), made = "Computed. How deep it hangs is drawn.";
  return {
    above: ["What a satellite sees.", "A patch on the water: a thousand cubic metres of light oil, just run out. Each speck is one of them.", "Not the oil of 2010, but of its kind."],
    calm: ["Cut the sea open.", "Three days without wind: part of it turns into vapour. The two blocks are two models that are used when real oil is loose. They nearly agree.", made],
    blow: ["The same, with wind.", "A fresh breeze. Waves break the oil into drops and press them under.", made],
    two: ["Now they part.", `From above, the second sea looks almost clean. ${pc(o.deep)} of 100 parts of its oil are in the water, where no satellite sees them.`, made],
    why: ["Which of them is right?", "These runs cannot say. Same oil, same sea, same wind. They differ in how hard a breaking wave beats oil into the water.", made],
    fuel: ["Another oil, another answer.", `The fuel of big ships. Little of it turns into vapour. Afloat after three days: ${pc(g.top)} of 100 parts, or ${pc(o.top)}.`, made],
    whom: ["Whom does it meet?", "In the air, those who work beside it. On the water, birds, turtles, coasts. Below, eggs, larvae, and what lives on the floor.", ""],
    choose: ["So one has to choose.", "In 2010 chemicals were poured on it to make it sink into the water. That spares birds and coasts, and burdens those below.", "Weighed case by case, says NOAA."],
  }[b.id];
}
// h: the hour. As in 2010 the title is the date, to ten minutes, and what is said under it stands still.
export function saidTried(b, d, h = b.h[0]) {
  const k = d.norse.score.PO, km = (v) => v.toFixed(1), m = Math.round((h * 60) / 10) * 10, now = `10 June 2015, ${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}.`, seen = "Orange: outlines drawn by hand on 22 radar pictures, one going over into the next. Brown: where it has been.", made = "Turquoise: computed. Currents: HYCOM, without tides. Wind: ERA5.";
  return {
    pour: [now, "In the North Sea four patches of oil are let out on purpose, for science. None is larger than half a cubic metre.", "NORSE2015: University of Troms\u00f8, JPL, the weather service of Norway."],
    south: [now, "An aeroplane looks with radar, again and again. The oil drifts south.", seen],
    dark: [now, "For almost three hours there is no picture.", seen],
    back: [now, "In the meantime the oil has turned round. The tide does that there.", seen],
    models: [now, "The same hours once more, for one of the four. PyGNOME lets wind and currents carry the oil. OpenOil also lets waves press it under.", made],
    miss: ["The oil turns back. The models go on.", `They end ${km(k.gnome.off)} and ${km(k.openoil.off)} km away from it. The oil itself had come ${km(k.moved)} km. \u201cIt stays where it is\u201d would have been closer.`, "The currents they were given have no tide; a tide added afterwards did not help. One day and four patches, no more than that."],
  }[b.id];
}
export const NEXT = { below: "does it have to be so?", tried: "where would it go now?" };

export class Fate {
  constructor(quiet, data) { Object.assign(this, { quiet, core: quiet.core, data, part: "", s: 0, solo: false, mine: null }); this.sea = new Column(quiet.core.gl); this.north = new North(quiet.core.gl, data.norse); }
  // done(): what follows. The globe is still there while one flies; then the blocks take the window. The North Sea stays on the globe.
  below(done) { this._open("below", BELOW, -LEAD.below, done); this.quiet.follow(() => [28.74, -88.37, 1.06], LEAD.below + 0.4); this.quiet.say("And the oil?", "The satellites lost sight of it. That does not mean that it was gone."); }
  tried(done) { this._open("tried", TRY, -LEAD.tried, done); this.quiet.follow(() => this._view(), LEAD.tried - 0.6); this.quiet.say("Somebody has tried it.", "Not in the Gulf of Mexico: in the North Sea, on 10 June 2015."); }
  // Where the camera of the globe wants to be over the North Sea: first so high that its coasts are there, then down to the patches, and out again
  // as far as the oil and the models go.
  _view() {
    const { cam } = this.core, W = innerWidth, H = innerHeight, r = this.sea.room(), eye = (v) => eyeFor({ ...r, h: r.h - 20 }, W, H, cam.shift, this.data.norse.origin, v.at, v.box), high = [59.6, 1.4, 1 + 0.15 * (W < H ? 1.5 : 1)], go = (a, b, x) => { const e = ease(x); return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, 1 + Math.exp(Math.log(a[2] - 1) * (1 - e) + Math.log(b[2] - 1) * e)]; };
    if (this.s < 3.4) return go(high, eye(NEAR), (this.s + 0.6) / 4); const { b, i, since } = at(TRY, this.s), was = TRY[Math.max(0, i - 1)].see; return b.see === was ? eye(b.see) : go(eye(was), eye(b.see), since / 4.5);
  }
  _open(part, beats, s, done) { if (this.solo) this.core.melt(1.2); Object.assign(this, { part, beats, s, done, long: total(beats), solo: false, over: false, mine: null }); this.quiet.anchor = null; if (this.quiet.world) this.quiet.world.wait = null; }
  skip() { this.done(); }
  // To a second of it, from wherever one is.
  seek(s) { Object.assign(this, { s, over: false, mine: null }); if (this.quiet.world) this.quiet.world.wait = null; }
  step(dt) {
    const { core } = this; this.s = Math.min(this.long, this.s + dt); if (this.part === "below" && !this.solo && this.s >= 0) { core.melt(1.3); this.quiet.follow(null); this.solo = true; this.sea.fresh = true; } this.t = (this.t || 0) + dt; if (this.s < 0) return;
    const { b, x, h, since } = this._now();
    if (this.part === "below") { const m = this.mine, w = m ? m.wind : b.wind, o = m ? m.oil : b.oil; this.sea.blocks.pitch = m ? PITCH : core.still ? (b.id === "above" ? ABOVE : PITCH) : pitchAt(b.id, since, b.sec); this.lit = !m && b.id === "whom" ? Math.min(2, Math.floor(3 * x)) : null; this.sea.step(dt, TWO.map((k) => partsAt(this.data.ageing.oils[o][k][w], m ? 72 : h)), w, core.still, this.lit); }
    if (this.over) return; const [title, text, small] = this.part === "below" ? saidBelow(b, this.data) : saidTried(b, this.data, h); this.quiet.clock(title, text, [], small);
    if (this.s >= this.long) { this.over = true; if (this.part === "below") this._yours(title, text, small); this.quiet.world.ready(this.part === "below" ? 2.5 : 9, this.done, NEXT[this.part], this.part === "below"); }
  }
  // The end of the first picture: the wind and the oil are the visitor's, as far as there are runs for them.
  _yours(title, text, small) {
    const { quiet } = this, last = this.beats.at(-1); const mine = { wind: last.wind, oil: last.oil }; const range = el("input", { type: "range", min: "0", max: "3", step: "1", value: "2", "aria-label": "the wind" }), out = el("output"), oils = OILS.map((id) => [id, OIL_NAMES[id]]).map(([id, name]) => { const b = el("button", { type: "button" }, name); b.addEventListener("click", () => { mine.oil = id; tell(); quiet.world.touch(); }); return [id, b]; });
    const tell = () => { const m = (this.mine = mine), [g, o] = TWO.map((k) => partsAt(this.data.ageing.oils[m.oil][k][m.wind], 72)); for (const [id, b] of oils) b.setAttribute("aria-pressed", `${id === m.oil}`); out.textContent = m.wind ? `${BLOWS[m.wind]}, ${m.wind} m/s` : BLOWS[0]; range.setAttribute("aria-valuetext", out.textContent); quiet.clock("Another wind?", `After three days ${pc(g.top)} of 100 parts are afloat in the one, ${pc(o.top)} in the other.`, this.hand, `${g.lost > 0.01 ? `${pc(g.lost)} of 100 parts are missing from PyGNOME's own account. ` : ""}Above 12 m/s the runs cannot be used. Depth is drawn.`); };
    range.addEventListener("input", () => { mine.wind = WINDS[+range.value]; tell(); quiet.world.touch(); }); this.hand = [el("label", { class: "blow" }, out, range), ...oils.map((q) => q[1])]; out.textContent = `${BLOWS[mine.wind]}, ${mine.wind} m/s`; for (const [id, b] of oils) b.setAttribute("aria-pressed", `${id === mine.oil}`); quiet.clock(title, text, this.hand, small);
  }
  _chart() { const { cam } = this.core; return chartOf(cam, innerWidth, innerHeight, this.data.norse.origin); }
  // From so high that a patch is smaller than a pixel nothing of it is drawn; it comes with the way down.
  _seen(chart) { return clamp((60 - chart.mpp) / 25, 0, 1); }
  // Where nothing is to move, each picture stands as it ends.
  _now() { const T = at(this.beats, this.s); return this.core.still ? { ...T, h: T.b.h[1] } : T; }
  draw(px) { if (this.solo) { this.sea.draw(px); return; } if (this.part !== "tried" || this.s < 0) return; const t = this._now(), c = this._chart(); this.north.draw(px, c, t.h, this._models(t), this._seen(c)); }
  _models({ b, x }) { return b.id === "miss" ? 1 : b.id === "models" ? ease(5 * x) : 0; }
  ink(ink) {
    const T = this._now(), { b, x, h } = T, r = this.sea.room();
    if (this.solo) { const pad = r.w < 460 ? 14 : 34, now = this.mine ? 72 : h; this.sea.ink(ink, ease(this.s / 1.5 - 0.2), this.lit); if (this.sea.r) dayLine(ink, r.x + pad, r.x + r.w - pad, r.y + r.h - 18, { from: 0, to: 72, now, names: [[0, "the oil runs out"], [24, "1 day"], [48, "2 days"], [72, "3 days"]], label: `${Math.floor(now)} hours` }); return; }
    if (this.part !== "tried" || this.s < -2.5) return; const g = ink._on(), c = this._chart(), show = this._seen(c), high = clamp((this.s + 2.5) / 1.2, 0, 1) * clamp((c.mpp - 220) / 500, 0, 1);
    if (high > 0.01) { g.save(); g.globalAlpha = high; for (const [name, la, lo] of [["Norway", 60.9, 7.4], ["Shetland", 60.35, -2.1], ["Scotland", 57.2, -4.2]]) { const p = this.core.locate(la, lo); if (p) ink.text(name, ...p, { size: 14, color: "#aeb8bd", align: "center" }); } const p = c.to([0, 1000]), q = this.core.still ? 0.4 : (this.t / 1.9) % 1; g.globalAlpha = 0.8 * high * (1 - q); g.strokeStyle = "#fff"; g.lineWidth = 1.4; g.beginPath(); g.arc(...p, 4 + 15 * q, 0, TAU); g.stroke(); g.globalAlpha = high; g.fillStyle = "#fff"; g.beginPath(); g.arc(...p, 3, 0, TAU); g.fill(); g.restore(); }
    if (this.s < 0) return; const named = b.id === "pour" ? 1 : b.id === "south" ? 1 - ease(4 * x) : 0; this.north.ink(ink, r, c, h, this._models(T), { named, show, far: b.id === "miss" ? (this.core.still ? 1 : x * 1.5) : 0, t: this.core.still ? 0.8 : this.t });
  }
  close() { this.solo = false; this.sea.dispose(); this.north.dispose(); }
}
