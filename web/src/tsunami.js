// The wave of 11 March 2011, told on the quiet Earth. The floor of the sea moves as soon as one is there, and
// the wave runs; while it does one may say where it will be after ten hours. It is computed here while one looks (wave.js). White is what buoys, gauges and people on the coast recorded (web/data/shores/
// wave.json); the moving picture is computed and has not seen them. Afterwards one may ask any place, look at the floor that steered it, and
// let the same jolt happen elsewhere, in magenta: that did not happen.
//
// What it may say was fixed before the numbers were known: docs/experiments/arrivals-plan.md, W. Never how high water stands on a coast,
// except where somebody measured it.
import { el } from "./ui.js";
import { km } from "./parts.js";
import { angleBetween, latLonToXyz, xyzToLatLon, EARTH_RADIUS_M } from "./geo.js";
import { fetchLimited } from "./chunk.js";
import { Wave, prepare } from "./wave.js";

const R_KM = EARTH_RADIUS_M / 1000, D = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), EPI = [38.3, 142.4], MINE = "#f2559b", SEEN = "#fff", MODEL = "#4fe0d2";
const HOURS = 24, ASKED = 10, num = (x, lo, hi) => typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi, txt = (x, n) => typeof x === "string" && x.length <= n;
export const spell = (min) => { const m = Math.round(min), h = Math.floor(m / 60); return h ? `${h} h${h < 10 && m % 60 ? ` ${m % 60} min` : ""}` : `${m} minutes`; };
const tall = (m) => (m >= 0.995 ? `${m < 10 ? m.toFixed(1) : Math.round(m)} m` : `${Math.max(1, Math.round(100 * m))} cm`);

export function readWave(d) {
  const bad = (m) => { throw new Error(`wave.json: ${m}`); }, L = d?.lift;
  if (d?.format !== "pelagos-wave" || d.version !== 1 || !L || !Array.isArray(L.values) || L.values.length !== L.rows * L.cols || L.values.length > 40000 || !L.values.every((v) => num(v, -20000, 20000))) bad("the lift");
  if (!Array.isArray(d.buoys) || d.buoys.length > 80 || !d.buoys.every((b) => txt(b.id, 8) && num(b.at?.[0], -90, 90) && num(b.at?.[1], -180, 180) && num(b.came, 0, 3000) && Array.isArray(b.cm) && b.cm.length < 400 && b.cm.every((v) => num(v, -1000, 1000)))) bad("the buoys");
  if (!Array.isArray(d.coast) || d.coast.length > 6000 || !d.coast.every((c) => num(c[0], -90, 90) && num(c[1], -180, 180) && num(c[2], 0, 100) && (c[3] === null || num(c[3], 0, 5000)) && txt(c[4], 120) && txt(c[5], 60))) bad("the coasts");
  return d;
}
// Metres of lift at a place, for the lift as it was or carried to another place: the same shape, the same way round.
export function lifter({ lat0, lon0, step, rows, cols, scale, values }, to = null) {
  const mid = [lat0 + (step * (rows - 1)) / 2, lon0 + (step * (cols - 1)) / 2], at = to || mid, k = Math.cos(mid[0] * D), half = [(step * (rows - 1)) / 2, (step * (cols - 1) * k) / 2];
  const up = (lat, lon) => {
    const dn = lat - at[0], de = ((((lon - at[1] + 540) % 360) + 360) % 360 - 180) * (to ? Math.cos(lat * D) / Math.cos((mid[0] + dn) * D) : 1), r = (rows - 1) / 2 + dn / step, c = (cols - 1) / 2 + de / step, i = Math.floor(r), j = Math.floor(c); if (i < 0 || j < 0 || i >= rows - 1 || j >= cols - 1) return 0;
    const a = r - i, b = c - j, v = (y, x) => values[y * cols + x] * scale; return (v(i, j) * (1 - b) + v(i, j + 1) * b) * (1 - a) + (v(i + 1, j) * (1 - b) + v(i + 1, j + 1) * b) * a;
  };
  const w = half[1] / Math.max(0.25, Math.cos((Math.abs(at[0]) + half[0]) * D)); return { up, step, box: [at[0] - half[0], at[0] + half[0], at[1] - w, at[1] + w], at };
}
// Places at one distance from a place, all around.
export function ring([lat, lon], far, n = 120) { const c = latLonToXyz(lat, lon), a = far / R_KM, e = [-Math.sin(lon * D), 0, -Math.cos(lon * D)], no = [-Math.sin(lat * D) * Math.cos(lon * D), Math.cos(lat * D), Math.sin(lat * D) * Math.sin(lon * D)]; return Array.from({ length: n + 1 }, (_, i) => { const t = (2 * Math.PI * i) / n; return xyzToLatLon(...c.map((v, k) => v * Math.cos(a) + (e[k] * Math.sin(t) + no[k] * Math.cos(t)) * Math.sin(a))); }); }
const between = (a, b, f) => { const p = latLonToXyz(...a), q = latLonToXyz(...b), w = angleBetween(a, b); return w < 1e-6 ? a : xyzToLatLon(...p.map((v, k) => (v * Math.sin((1 - f) * w) + q[k] * Math.sin(f * w)) / Math.sin(w))); };
// Where the view is while the wave of 2011 runs: hour, place, distance of the eye in whole-Earth views (1 is the whole Earth).
const WAY = [[0, 38, 144, 0.36], [0.7, 38, 146, 0.42], [2, 36, 156, 0.75], [4.5, 30, 172, 1], [9, 22, -165, 1], [14, 5, -140, 1], [21, -14, -112, 1], [24, 0, -150, 1]];

export function warm(core) { prepare(core.gl); return Promise.all([fetch("data/shores/wave.json").then((r) => r.arrayBuffer()), core.loadLayers(["ground"])]); }
export const LIFTED = "nine";       // metres at the most, rounded (web/tests/arrivals-tests.js)
export class WaveStory {
  constructor(quiet) { Object.assign(this, { quiet, core: quiet.core, on: false, phase: "", t: 0, show: 0, peak: 0, floor: 0, guess: null, done: new Set(), pulses: [], jolt: null, told: 0, lag: 0 }); this.cv = el("canvas", { class: "trace", width: "640", height: "210", role: "img" }); }
  name = "wave";
  get credit() { return this.jolt ? "Computed here. A thought experiment." : this.core.mobile ? "White: measured (NOAA). The wave: computed here from the earthquake (USGS). Open ocean only, not a warning." : "White: buoys, tide gauges and people, collected by NOAA. The moving wave: computed here from the earthquake (USGS), open ocean only, not a warning."; }
  say(...a) { this.quiet.say(...a); }

  async open() {
    const { core } = this; this.on = true; this.phase = "coming"; core.setScene({}, { fresh: true }); const begun = performance.now(); this.say("Not all of it is our doing.", `11 March 2011, 14:46 in Japan: the floor of the sea jumps up, by as much as ${LIFTED} metres.`); core.flyTo(...this._view(0), core.still ? 0.01 : 2.4); this.hands = core.cam.hands;
    try {
      const [d] = await Promise.all([fetchLimited("data/shores/wave.json", 2e6).then((b) => readWave(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(b)))), core.loadLayers(["ground"])]); if (!this.on) return false; const g = core.layers?.get("ground"); if (!g) throw new Error("no sea floor");
      this.d = d; this.wave = new Wave(core.gl, g, { factor: g.grid.dlon > 0.5 || !core.mobile ? 1 : 2 }); if (!this.wave.ok) throw new Error("this graphics card cannot hold the sea");
    } catch (e) { console.warn(e); this.say("It cannot be shown here.", "The sea floor or the records could not be loaded.", []); this.phase = "broken"; this.quiet.world.ready(8); return false; }
    this.coast = this.d.coast.map((c) => ({ at: [c[0], c[1]], h: c[2], came: c[3], name: c[4], land: c[5] })); this.buoys = this.d.buoys; this.wave.watch(this.buoys.map((b) => b.at), 2);
    core.setGuest({ tap: (ll, x, y) => this.press(ll, x, y), draw: (view) => this.draw(view), frame: (dt) => this.step(dt) }); const wait = 1700 - (performance.now() - begun); if (wait > 0 && !core.still) await new Promise((ok) => setTimeout(ok, wait)); if (!this.on) return false; if (this.phase === "coming") { this.jolt = this.guess = null; this._start(lifter(this.d.lift), EPI, false); } return true;
  }
  close() { const { core } = this; this.on = false; if (this.wave) { this.wave.dispose(); this.wave = null; } if (core.guest) core.setGuest(null); this.floor = 0; }

  // ---------------------------------------------------------------- the question, while it runs
  get open_() { return !this.jolt && ["lifting", "running"].includes(this.phase) && this.t < 8; }
  press(ll) {
    if (!ll) return false; const { core } = this;
    if (this.open_) { const far = R_KM * angleBetween(EPI, ll); if (far < 200) return true; this.guess = { at: ll, far }; this.held = performance.now() + 4200; this.say(`${km(far)} in ten hours.`, far / ASKED > 1100 ? "That is faster than sound." : far / ASKED > 700 ? "That is an airliner." : far / ASKED > 200 ? "That is faster than any train." : far / ASKED > 60 ? "That is a car on a motorway." : "That is slower than a car.", []); return true; }
    if (this.phase === "elsewhere") { if (!core.onLand(...ll) && this.wave.depth(...ll) > 0) this.shake(ll); else this.say("That is land, or too shallow.", "Press the open sea."); return true; }
    if (this.phase === "after" || this.phase === "asked") { this.inquire(ll); return true; } return false;
  }

  // ---------------------------------------------------------------- the wave runs
  go() {
    this.quiet.world.wait = null; const L = lifter(this.d.lift); this.jolt = null; this._start(L, EPI); this.quiet.anchor = null; this.say("The floor moves.", "It lifts the sea above it, all of it at once, from the bottom to the top."); }
  // fresh: not the first time, the view has to come back.
  _start(L, from, fresh = true) {
    if (fresh) { this.core.melt(1.2); this.core.setScene({}, { fresh: true }); }
    this.wave.lift(L.up, L.box, L.step); Object.assign(this, { from, phase: "lifting", t: 0, wait: 0, show: 0, peak: 0, floor: 0, lag: 0, told: 0, pulses: [], heard: [], stopped: false, field: null, line: -1, held: 0 }); this.done.clear(); this.hands = this.core.cam.hands;
    if (fresh) this.core.flyTo(...this._view(0), this.core.still ? 0.01 : 2.2);
  }
  _view(t) {
    const { cam, fitted } = this.core; let p;
    if (this.jolt) { const k = clamp(t / 5, 0, 1); p = [clamp(this.jolt[0] * (1 - 0.5 * k), -60, 60), this.jolt[1], 0.5 + 0.5 * k]; } else { let i = 1; while (i < WAY.length - 1 && WAY[i][0] < t) i++; const [a, b] = [WAY[i - 1], WAY[i]], k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1), q = between([a[1], a[2]], [b[1], b[2]], k); p = [...q, a[3] + (b[3] - a[3]) * k]; }
    const far = 1 + (fitted - 1) * p[2]; return [p[0], p[1], Math.max(far, cam.nearest ?? 1.05)];
  }
  // Hours of the wave in one second: slowly near the coast that it reaches first, then across the ocean.
  pace() { return this.t < 0.42 ? 0.065 : this.t < 0.8 ? 0.1 : this.t < 2.2 ? 0.26 : this.t < ASKED ? 0.6 : 1.35; }
  step(dt) {
    const { core, wave } = this; if (!wave || !this.on || this.quiet.paused) return; const { cam } = core, ease = (v, to, k) => (core.still ? to : v + (to - v) * (1 - Math.exp(-dt * k)));
    this.peak = ease(this.peak, ["after", "asked", "elsewhere"].includes(this.phase) ? 1 : 0, 1.6); this.floorShown = ease(this.floorShown || 0, this.floor, 6);
    if (this.phase === "lifting") { this.wait += dt; this.show = clamp((this.wait - (core.still ? 0 : 0.5)) / 1.1, 0, 1); if (this.wait > (core.still ? 0.3 : 2.2)) this.phase = "running"; return; }
    if (this.phase !== "running") return; this.show = 1;
    // A slow card gets a slower wave, not a broken one: never more than a fair share of a frame.
    this.lag = clamp(this.lag + (dt * this.pace() * 3600) / wave.dt, 0, dt > 0.05 ? 6 : 14); const n = Math.floor(this.lag); this.lag -= n; if (n) wave.run(n); wave.collect(); const was = this.t; this.t = wave.t / 3600;
    if (cam.hands !== this.hands && this.quiet.world.idle > 7 && !core.still) this.hands = cam.hands; if (cam.hands === this.hands && !cam.fly && !cam.held) cam.goal = this._view(this.t);
    for (const b of this.jolt ? [] : this.buoys) if (b.came / 60 > was && b.came / 60 <= this.t) this.pulses.push({ at: b.at, born: performance.now() });
    if (!this.jolt) for (const c of this.coast) if (c.came !== null && c.came / 60 > Math.max(was, 0.45) && c.came / 60 <= this.t && c.h >= 0.25) this.heard.push({ c, born: performance.now() });
    if (!this.jolt && this.guess && was < ASKED && this.t >= ASKED) { this._judge(); return; } if (this.t >= HOURS) { this._end(); return; } this._words();
  }
  _words() {
    if (this.t < this.told || performance.now() < this.held) return; this.told = this.t + (this.t < 2 ? 0.05 : 0.12); const { quiet } = this, clock = spell(60 * this.t), read = quiet.left() <= 0 || this.core.still; if (this.line < 0 && !read) return;
    if (this.jolt) { this.line = 0; quiet.clock(clock, "The same jolt, here. It did not happen.", [], "A thought experiment."); return; }
    // One line after the other, each until it has been read: the wave does not wait for them, and none is left out.
    const lines = [[0.42, `It has reached Japan. The highest mark that people later measured was ${Math.round(Math.max(...this.coast.map((c) => c.h)))} metres up. About 18 400 people died or were never found.`],
      [1.7, this.guess ? "The ring is where you expect it after ten hours." : "How far will it be after ten hours? Put a finger there."],      // the whole ocean is in sight by then
      [2.4, "Where it comes into a harbour, a number says by how much the gauge there rose."], [4, "Far out it is lower than a door, and as fast as an airliner."], [ASKED, "Chile, on the other side of the ocean, feels it after almost a day."]];
    const next = lines[this.line + 1]; if (read && next && this.t >= next[0]) this.line++; if (this.line < 0) return; const text = lines[this.line][1], felt = this.buoys.filter((b) => b.came / 60 <= this.t).length;
    quiet.clock(clock, text, [], this.line < 2 ? "" : `${felt} of ${this.buoys.length} buoys at the bottom of the sea have felt it.`);
  }
  // Ten hours: the ring of the guess against the front, looked for in the direction of the finger.
  _judge() {
    this.phase = "judged"; const f = (this.field ||= this.wave.read()); this.field = null; let best = 0; const { wave } = this, to = this.guess.at, a = angleBetween(EPI, to), step = 40;
    for (const turn of [-25, -12, 0, 12, 25]) { const p = turned(EPI, to, turn, a); let far = 0; for (let s = step; s < 16000; s += step) { const q = along(EPI, p, s / R_KM), r = Math.round((q[0] - wave.lat0) / wave.step), c = ((Math.round((q[1] - wave.lon0) / wave.step) % wave.n) + wave.n) % wave.n; if (r < 0 || r >= wave.rows) break; const h = f[4 * (r * wave.n + c) + 2]; if (h >= 0) far = s; else if (s - far > 1500) break; } best = Math.max(best, far); }
    this.came = best; const g = this.guess.far, k = best / g, v = Math.round(best / ASKED / 10) * 10;
    this.say(k > 0.88 && k < 1.14 ? "You have a feeling for this." : `${km(best)}.`, `${k > 0.88 && k < 1.14 ? `${km(best)} in ten hours.` : k > 1 ? `Your ring is at ${km(g)}. The wave is ${k > 1.6 ? `${k.toFixed(1)} times as far` : "further"}.` : `Your ring is at ${km(g)}. The wave is not there yet.`} ${v} km in an hour, because the ocean is deep: the deeper the water, the faster the wave.`, []); this.quiet.world.ready(8, () => { this.phase = "running"; this.told = 0; }, "go on");
  }
  _end() {
    this.phase = "after"; this._floor(0); this.quiet.anchor = null; this.wave.collect(true); this.field = this.wave.read(); const { cam } = this.core; if (cam.hands === this.hands) this.core.flyTo(...(this.jolt ? [this.jolt[0] * 0.4, this.jolt[1], this.core.fitted] : [12, 178, this.core.fitted]), this.core.still ? 0.01 : 2.2);
    const s = this.d.stats, hold = (this.hold ||= this._holder());
    if (this.jolt) this.say("It would have come this way.", "Bright: where the wave was highest. Press the sea to ask when it would have come and how high it would have been.", [hold, ["shake another place", () => this.elsewhere()], ["back to 2011", () => this.back()]], "A thought experiment. The same jolt as in 2011, moved here. Nothing is said about coasts.");
    else this.say("It did not go everywhere alike.", "Bright: where the wave was highest, all day long. What drew these beams?", [hold, ["shake the floor somewhere else", () => this.elsewhere()]], "Press a white mark to see what a buoy felt.");
    if (this.jolt) this.quiet.world.ready(17); else this.quiet.world.ready(7, () => this._beams(), "what drew them?");
  }
  // The answer, by itself: the floor comes up under the beams.
  _beams() {
    const s = this.d.stats, { cam } = this.core; this._floor(0.55); this.quiet.world.ready(12); if (cam.hands === this.hands && !this.core.still) this.core.flyTo(8, -166, this.core.fitted, 9);
    this.say("The floor of the sea.", "Ridges and shallows slow the wave on one side and bend it, as a lens bends light. The beams follow them.", [["shake the floor somewhere else", () => this.elsewhere()]], `Computed. At ${s["buoys used"]} buoys its height is off by a factor of ${s["W1 median factor"].toFixed(1)}, typically. A plain ring fitted to them does about as well (${s["ring, median factor"].toFixed(1)}): too few buoys to prove the beams.`);
  }
  // How much of the floor shows: all of it under the hand, half of it while it is told.
  _floor(v) { if (this.floor === v) return; const was = this.floor > 0; this.floor = v; if (was !== v > 0) { this.core.melt(1); this.core.setScene(v ? { surface: "floor" } : {}, { fresh: true }); } }
  // As long as the hand is on it, the floor of the sea shows through.
  _holder() {
    const b = el("button", { class: "hold" }, "look at the floor"), set = (v) => { if (this.floor === v || (!v && this.floor < 1)) return; this._floor(v); b.classList.toggle("on", !!v); b.setAttribute("aria-pressed", `${!!v}`); this.quiet.whisper(v ? "Ridges and shallows slow the wave on one side and bend it, as a lens bends light. The beams follow them." : ""); };
    b.addEventListener("pointerdown", (e) => { try { b.setPointerCapture(e.pointerId); } catch { /* synthetic */ } set(1); }); for (const n of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) b.addEventListener(n, () => set(0)); b.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (!e.repeat) set(1); } }); b.addEventListener("keyup", () => set(0)); b.addEventListener("contextmenu", (e) => e.preventDefault()); return b;
  }

  // ---------------------------------------------------------------- questions afterwards
  elsewhere() { this._floor(0); this.phase = "elsewhere"; this.quiet.anchor = null; this.say("Where else?", "Press the sea, and the floor jumps there just as it did off Japan.", this.jolt ? [] : [["back to 2011", () => this._end()]], "A thought experiment: whether the floor can do that there is another question. It does where one plate dives under another."); this.quiet.world.ready(24); }
  shake(ll) { this.quiet.world.wait = null; this.jolt = ll; this.guess = null; this.quiet.anchor = null; const L = lifter(this.d.lift, ll); this._start(L, ll); this.say("What if it were here?", "The floor moves.", [], "A thought experiment."); }
  back() { this.jolt = null; this.guess = null; this.go(); }
  inquire(ll) {
    const near = this.jolt ? null : this.buoys.map((b, i) => [this.core.kmBetween(b.at, ll), b, i]).sort((a, b) => a[0] - b[0])[0], reach = clamp(260 * (this.core.cam.dist - 1), 60, 420); this.phase = "asked"; this._floor(0); this.quiet.world.ready(15); const more = [["the whole wave", () => this._end()]];
    if (near && near[0] < reach) { const [, b, i] = near; this.quiet.anchor = { at: b.at, rad: 14 }; this.trace(b, this.wave.probes[i].h); this.say(`A buoy, ${km(R_KM * angleBetween(EPI, b.at))} away.`, `It lies ${(b.depth / 1000).toFixed(1)} km down and felt the crest after ${spell(b.came)}: ${tall(b.crest / 100)} of extra water on top of it. Computed: ${tall(b.computed / 100)}.`, [this.cv, ...more], "White: what it recorded. Green: computed from the earthquake alone."); return; }
    const w = this.wave, r = Math.round((ll[0] - w.lat0) / w.step), c = ((Math.round((ll[1] - w.lon0) / w.step) % w.n) + w.n) % w.n, q = r >= 0 && r < w.rows ? this.field.subarray(4 * (r * w.n + c), 4 * (r * w.n + c) + 4) : null; this.quiet.anchor = { at: ll, rad: 14 };
    if (!q || q[3] < 0.5) { const p = this.jolt ? null : this.coast.map((k) => [this.core.kmBetween(k.at, ll), k]).filter((k) => k[0] < reach).sort((a, b) => b[1].h - a[1].h)[0]?.[1]; if (p) this.say(`${p.name}, ${p.land}.`, `The water came up ${tall(p.h)} here${p.came !== null ? `, ${spell(p.came)} after the earthquake` : ""}. Somebody measured that.`, more); else this.say("No water here.", "This wave is computed for the open sea only.", more); return; }
    if (q[2] < 0) { this.say("Not within a day.", "The wave had not come here after 24 hours.", more); return; }
    this.say(`After ${spell(60 * q[2])}.`, `${this.jolt ? "It would have been" : "At its highest it was"} about ${tall(q[1])} here, spread over hundreds of kilometres. ${q[1] < 0.6 ? "On a ship you would not notice." : ""}`, more, "Computed, for open water. Close to a coast a wave grows, and this says nothing about how much.");
  }
  // What the buoy wrote, and what was computed for the same place.
  trace(b, h) {
    const g = this.cv.getContext("2d"), W = 640, H = 210, t0 = b.t0, t1 = b.t0 + 2 * (b.cm.length - 1), each = this.wave.each / 60, mine = h.map((v, i) => [i * each, 100 * v]).filter((p) => p[0] >= t0 && p[0] <= t1), top = Math.max(...b.cm.map(Math.abs), ...mine.map((p) => Math.abs(p[1]))) * 1.12 || 1, x = (t) => ((t - t0) / (t1 - t0)) * W, y = (v) => H / 2 - (v / top) * (H / 2 - 8);
    g.clearRect(0, 0, W, H); g.strokeStyle = "rgba(243,246,247,0.25)"; g.lineWidth = 2; g.beginPath(); g.moveTo(0, y(0)); g.lineTo(W, y(0)); g.stroke(); for (const [pts, c, dash] of [[mine, MODEL, [10, 7]], [b.cm.map((v, i) => [t0 + 2 * i, v]), SEEN, []]]) { g.strokeStyle = c; g.setLineDash(dash); g.lineWidth = 4.4; g.lineJoin = "round"; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(x(p[0]), y(p[1])) : g.moveTo(x(p[0]), y(p[1])))); g.stroke(); } g.setLineDash([]);
    this.cv.setAttribute("aria-label", `Four hours at buoy ${b.id}: recorded crest ${b.crest} cm, computed ${b.computed} cm.`);
  }
  get progress() { return ["running", "lifting", "judged"].includes(this.phase) ? 0.05 + (0.9 * this.t) / HOURS : ["after", "asked", "elsewhere"].includes(this.phase) ? 1 : 0; }
  key(k) { if (k === "Escape") { this.quiet.leave(); return true; } if (k === "Enter" && this.open_ && !/^(BUTTON|A)$/.test(document.activeElement?.tagName)) { const { cam } = this.core; this.press([cam.lat, cam.lon]); return true; } return false; }

  // ---------------------------------------------------------------- pictures
  draw(view) { if (!this.wave || !this.show) return; const full = this.t < 1 ? 5 : 5 * Math.max(0.09, (this.t + 0.4) ** -1.3); this.wave.draw(view, { full: this.peak > 0.5 ? 0.9 : full, show: this.show * (1 - 0.72 * (this.floorShown || 0)), peak: this.peak, lines: this.phase === "lifting" ? 0 : 1 }); }
  ink(ink) {
    if (!this.d) return; const { core, t } = this, now = performance.now(), ran = this.phase !== "coming", after = ["after", "asked", "elsewhere"].includes(this.phase);
    if (this.phase === "coming" || (this.phase === "lifting" && !this.jolt)) { const g = ink._on(), k = core.still ? 0.4 : (now / 2600) % 1; g.globalAlpha = 1 - k; ink.dot(...EPI, { r: 6 + 30 * k, fill: null, ring: SEEN, width: 2 }); g.globalAlpha = 1; ink.dot(...EPI, { r: 4, fill: SEEN }); }
    if (this.guess && !after) { ink.path(ring(EPI, this.guess.far), { color: MINE, width: 2 }); ink.dot(...this.guess.at, { r: 5, fill: MINE }); }
    if (this.jolt) { ink.dot(...this.jolt, { r: 9, fill: null, ring: MINE, width: 2.4 }); ink.dot(...this.jolt, { r: 2.6, fill: MINE }); return; }
    if (!ran || this.floor === 1) return; const T = after ? HOURS : t;
    // Coasts: a bar as tall as the water came up there, as somebody measured it, once the wave has been there.
    if (t > 0.45) { const g = ink._on(), grow = clamp((t - 0.45) / 0.35, 0, 1), k = 1.7 * clamp(1.5 / (core.cam.dist - 0.6), 0.6, 2.2); g.setLineDash([]); g.lineCap = "butt"; g.strokeStyle = "rgba(255,255,255,0.8)"; g.lineWidth = 1.3; g.beginPath(); for (const c of this.coast) { const near = c.at[1] > 128 && c.at[1] < 147 && c.at[0] > 30; if (c.came === null ? !near && T < HOURS - 0.5 : c.came / 60 > T) continue; const p = core.locate(...c.at); if (!p) continue; g.moveTo(p[0], p[1]); g.lineTo(p[0], p[1] - Math.max(2.5, c.h * k * (near ? grow : 1))); } g.stroke(); }
    // Not on the words at the edges of the window.
    const free = (at) => { const p = core.locate(...at), H = innerHeight, W = innerWidth; return !!p && !(p[1] < 100 && (p[0] > W - 140 || p[0] < 160)) && p[1] < H - 62; };
    for (const b of this.buoys) { if (!free(b.at)) continue; const came = b.came / 60 <= T; ink.dot(...b.at, { r: came ? 3.6 : 3, fill: came ? SEEN : "#04060a", ring: came ? "#04060a" : "rgba(255,255,255,0.75)", width: 1.3 }); }
    this.pulses = this.pulses.filter((p) => now - p.born < 1600); const g = ink._on(); for (const p of this.pulses) { if (!free(p.at)) continue; const k = (now - p.born) / 1600; g.globalAlpha = 1 - k; ink.dot(...p.at, { r: 4 + 26 * k, fill: null, ring: SEEN, width: 2 }); } g.globalAlpha = 1;
    // Where a harbour feels it, its name and how much the water rose there, at the place itself, for as long as it takes to read. The words beside it stay.
    const STAY = 3800, box = this.quiet.box.getBoundingClientRect(), taken = [[box.left - 10, box.top - 10, box.right + 10, box.bottom + 10]], wide = core.mobile ? 1 : 0; this.heard = this.heard.filter((x) => now - x.born < STAY); if (after) this.heard = [];
    for (const x of this.heard.sort((a, b) => (b.box ? 1 : 0) - (a.box ? 1 : 0) || b.c.h - a.c.h)) {
      const p = free(x.c.at) && core.locate(...x.c.at); if (!p) { x.box = null; continue; } const size = wide ? 12.5 : 14, name = x.c.name.split(",")[0], much = tall(x.c.h), w1 = ink.measure(name, size), w = w1 + 7 + ink.measure(much, size + 1), left = p[0] + w + 16 > innerWidth - 90, bx = left ? p[0] - w - 10 : p[0] + 10, y = p[1] - 4, b = [bx - 6, y - 10, bx + w + 6, y + 10]; if (bx < 8 || taken.some((q) => q[0] < b[2] && q[2] > b[0] && q[1] < b[3] && q[3] > b[1])) { x.box = null; continue; } taken.push(b); if (!x.box) { if (now - x.born > 900) continue; x.box = true; }
      const a = (now - x.born) / STAY; g.globalAlpha = clamp(Math.min(8 * a, 6 * (1 - a)), 0, 1); ink.text(name, bx, y, { size, color: "#e6ebee" }); ink.text(much, bx + w1 + 7, y, { size: size + 1, color: SEEN }); } g.globalAlpha = 1;
  }
}
// A place `a` (an angle) from o along the great circle through p; and p turned around o by some degrees.
export const along = (o, p, a) => { const u = latLonToXyz(...o), v = latLonToXyz(...p), c = u[0] * v[0] + u[1] * v[1] + u[2] * v[2], w = v.map((x, i) => x - c * u[i]), n = Math.hypot(...w) || 1; return xyzToLatLon(...u.map((x, i) => x * Math.cos(a) + (w[i] / n) * Math.sin(a))); };
const turned = (o, p, deg, a) => { const u = latLonToXyz(...o), v = latLonToXyz(...p), t = deg * D, x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], k = u[0] * v[0] + u[1] * v[1] + u[2] * v[2]; return along(o, xyzToLatLon(...v.map((q, i) => q * Math.cos(t) + x[i] * Math.sin(t) + u[i] * k * (1 - Math.cos(t)))), a); };
