// Is it true? The model of "adrift" against things that were measured. Two scenes of lesson-adrift.js.
//   Buoys: 852 real drifters of the same days. The model is told where one begins; the buoy says where it went.
//   Spill: the oil of the Deepwater Horizon as NOAA drew it from satellite images, with the sea and wind of June 2010.
// Data: web/data/adrift/ (scripts/build_adrift.py). The checks proper: scripts/check_drift_buoys.py and check_drift_oil.py.
import { ArtifactError, gunzipLimited, sha256Hex } from "./artifact.js";
import { fetchLimited } from "./chunk.js";
import { HUE } from "./diagram.js";
import { n0 } from "./stops.js";
import { slider } from "./stage.js";
import { Dye } from "./dye.js";
import { latLonToXyz } from "./geo.js";
import { drift, uniform, crowd, Film, THINGS, DOUBT, DEG_M, AFLOAT } from "./drift-engine.js";
import { HIT, PALE, TRUE, button, dateOf } from "./adrift-draw.js";

const BASE = "data/adrift", HOURS = 72, D = Math.PI / 180, fail = (m) => { throw new ArtifactError(m); };
async function json(name, most) { const b = await fetchLimited(`${BASE}/${name}`, most); try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(b)); } catch { return fail(`${name}: not valid JSON`); } }
const once = (load) => { let p = null; return () => (p ||= load().catch((e) => { p = null; throw e; })); };

// ------------------------------------------------------------------ files
export function readBuoys(d) {
  if (d?.format !== "pelagos-buoys" || d.format_version !== 1 || d.step_hours !== 6 || d.unit_deg !== 0.01 || !Array.isArray(d.buoys) || d.buoys.length > 5000 || !(d.steps > 13 && d.steps < 200)) fail("buoys: unsupported format");
  const t0 = Date.parse(d.start) / 3.6e6; if (!Number.isFinite(t0)) fail("buoys: invalid start");
  return { t0, buoys: d.buoys.map((b) => { if (b?.length !== 2 || !b.every((x) => Array.isArray(x) && x.length === d.steps && x.every(Number.isInteger))) fail("buoys: invalid track"); const [la, lo] = b.map((x) => { let s = 0; return x.map((v) => (s += v) / 100); }); return la.map((x, i) => [x, ((((lo[i] + 180) % 360) + 360) % 360) - 180]); }) };
}
const loadBuoys = once(async () => readBuoys(await json("buoys.json", 1e6)));

export async function readSpill(d, z) {
  if (d?.format !== "pelagos-spill" || d.format_version !== 1 || d.steps !== 13 || d.step_hours !== 6 || !(d.raw_bytes < 2e7) || !Array.isArray(d.cases) || d.cases.length > 9) fail("spill: unsupported format");
  if (z.byteLength !== d.bytes || (await sha256Hex(z)) !== d.sha256) fail("spill: checksum mismatch"); const raw = new Uint8Array(await gunzipLimited(z, d.raw_bytes, "spill.bin.gz")); if (raw.byteLength !== d.raw_bytes) fail("spill: wrong size"); let at = 0;
  const film = (g) => { const n = g.nlat * g.nlon, m = 2 * d.steps * n, u = [], v = [], one = (k) => { const a = new Float64Array(n); for (let i = 0; i < n; i++) { const j = at + k * n + i, q = (raw[j] | (raw[m + j] << 8)) << 16 >> 16; a[i] = q === d.missing ? NaN : q * d.scale; } return a; }; if (!(n > 3 && at + 2 * m <= raw.byteLength)) fail("spill: wrong size"); for (let k = 0; k < d.steps; k++) { u.push(one(2 * k)); v.push(one(2 * k + 1)); } at += 2 * m; return new Film(u.map((_, k) => 6 * k), g, u, v); };
  return { ...d, cases: d.cases.map((c) => ({ ...c, t0: Date.parse(c.start) / 3.6e6, films: [film(c.current), film(c.wind)], outlines: Object.fromEntries(Object.entries(c.outlines).map(([h, list]) => [h, list.map((r) => r.map(([a, b]) => [a / 100, b / 100]))])) })) };
}
const loadSpill = once(async () => { const d = await json("spill.json", 2e6); if (!(d?.bytes < 5e6)) fail("spill: too large"); return readSpill(d, await fetchLimited(`${BASE}/spill.bin.gz`, d.bytes)); });

// ------------------------------------------------------------------ buoys
const START = 13;                       // the step at which the model is told where the buoys are: 78 h into the ten days
export class Buoys {
  constructor(run) { Object.assign(this, { run, core: run.core, stage: run.stage, h: 0, sel: -1, playing: false, tried: 0, held: 0, list: [], job: 0 }); }
  async begin() {
    const { core, stage, run } = this; core.setScene({ surface: "none", current: true, wind: false }); core.S.trail = 0.35; core.home(28, -40);
    stage.show({ step: "buoys", kind: ["measured", "Drifting buoys (NOAA), 4 to 7 January 2022. The dashed line is the model's."], ask: "Is it true?", say: "Fetching the buoys…", tool: [], facts: [], acts: [], now: "" });
    const turn = run.turn; try { const d = await loadBuoys(); this.t0 = d.t0 + 6 * START; await run.force.load(this.t0, this.t0 + HOURS, (x) => { if (turn === run.turn && x < 0.98) stage.show({ now: `Fetching the sea of these days: ${Math.round(100 * x)} %` }); }); if (turn !== run.turn || run.over) return; this.list = d.buoys.map((b) => ({ way: b.slice(START, START + 13), in: null })); }
    catch (e) { console.warn(e); if (turn === run.turn) stage.show({ say: "", now: "The buoys could not be loaded. Try again, or leave." }); return; }
    core.S.t = this.t0; core.jump(); this._idle();
  }
  _idle() {
    const n = this.list.length; this.stage.show({ ask: "Is it true?", now: "", say: [`${n0(n)} real buoys drifted at the surface in these same days. ${this.core.touch ? "Tap" : "Press"} one. The model is told where it begins, nothing more. Then the buoy shows where it really went.`], facts: this._score(), acts: this._acts() });
  }
  _acts() { return [[this.sel >= 0 || this.tried ? "another one" : "any one", () => this.any(), this.sel >= 0 || !this.tested], !this.tested && [`test all ${n0(this.list.length)}`, () => this.all()], ["against real oil", () => this.run.go("spill"), !!this.tested]]; }
  _score() { return this.tested ? [[TRUE, "ended inside the line", `${n0(this.tested.held)} of ${n0(this.tested.n)}`], [null, "that is", `${Math.round((100 * this.tested.held) / this.tested.n)} of 100`]] : this.tried ? [[TRUE, "inside, of those you tried", `${this.held} of ${this.tried}`]] : []; }
  any() { const n = this.list.length; if (!n) return; let i = Math.floor(uniform(77, this.tried + 1, 0, 0) * n); for (let k = 0; k < n && this.list[i].seen; k++) i = (i + 1) % n; this.choose(i); }
  // One buoy: a crowd of the model from where it was.
  _model(i, n, reach) { const at = this.list[i].way[0], { run } = this, films = run.force.films(...at, this.t0, this.t0 + HOURS, reach); if (!films[0]) return null; return drift(new Float64Array(n).fill(at[0]), new Float64Array(n).fill(at[1]), this.t0, HOURS, films[0], films[1], THINGS.buoy, { doubt: DOUBT, seed: i + 1 }); }
  _crowd(r, h) { const la = [], lo = []; for (let j = 0; j < r.n; j++) if (r.fate[j] === AFLOAT) { la.push(r.lat[h * r.n + j]); lo.push(r.lon[h * r.n + j]); } return crowd(la, lo); }
  choose(i) {
    this.job++; const b = this.list[i], r = this._model(i, 300), q = r && this._crowd(r, HOURS); if (!q) { this.stage.show({ now: "The model has no water there. Try another." }); return; }
    if (!b.seen) { b.seen = true; b.in = q.rank(...b.way.at(-1)) < 0.9; this.tried++; this.held += b.in ? 1 : 0; b.fresh = true; } this.sel = i; this.r = r; this.lines = new Map(); this.told = false; this.core.flyTo(...b.way[0], this.core.mobile ? 1.16 : 1.11, 1.6);
    this.stage.show({ ask: "Three days pass", say: "Dashed, magenta: where the model allows it to be. White: where it is.", acts: [] , facts: [], now: "" }); this.h = 0; this.playing = !this.core.still; if (this.core.still) this.h = HOURS;
  }
  outline(h) { const k = Math.min(HOURS, Math.max(3, 3 * Math.round(h / 3))); if (!this.lines.has(k)) this.lines.set(k, this._crowd(this.r, k)?.outline(0.9).lines || []); return this.lines.get(k); }
  // Every buoy, a few in each frame, in the visitor's own browser.
  async all() {
    const job = ++this.job, { run, core } = this; this.sel = -1; core.home(28, core.cam.lon); let n = 0, held = 0; for (const b of this.list) b.test = undefined; this.stage.show({ ask: `Testing all ${n0(this.list.length)}`, say: "Each buoy gets a hundred paths of the model, worked out here and now. White: it ended inside the line. Orange: outside.", acts: [["stop", () => { this.job++; this._idle(); }]], facts: [], now: "" });
    let room = 16; for (let i = 0, began = performance.now(); i < this.list.length; i++) {
      const r = this._model(i, 100, 6), q = r && this._crowd(r, HOURS); if (q) { const b = this.list[i]; b.test = q.rank(...b.way.at(-1)) < 0.9; n++; held += b.test ? 1 : 0; }
      if (performance.now() - began > room) { this.stage.show({ facts: [[TRUE, "ended inside the line", `${n0(held)} of ${n0(n)}`]] }); const left = performance.now(); await new Promise((ok) => requestAnimationFrame(ok)); if (job !== this.job || run.over) return; began = performance.now(); room = Math.min(120, Math.max(16, began - left)); }          // on a slow screen, work as long as a picture takes
    }
    this.tested = { n, held }; this.stage.show({ ask: `${Math.round((100 * held) / n)} of 100 ended inside`, facts: this._score(), acts: this._acts(),
      say: ["The line is meant to hold 90. Its width was fitted on these very buoys, so this alone proves little.", "The test was on 825 others, in July 2022, which nothing had been fitted on: 85 of 100. A little too sure of itself, and we say so."] });
  }
  toggle() { if (this.sel < 0) return; if (this.playing) this.playing = false; else { if (this.h >= HOURS) this.h = 0; this.playing = true; } }
  _under(x, y, reach) { let best = -1, d = reach; this.list.forEach((b, i) => { const p = this.core.locate(...b.way[0]), l = p ? Math.hypot(p[0] - x, p[1] - y) : 1e9; if (l < d) { d = l; best = i; } }); return best; }
  grip(x, y) { return this.list.length > 0 && this._under(x, y, 14) >= 0; }
  tap(ll, x, y) { const i = this._under(x, y, 34); if (i >= 0) this.choose(i); }
  frame(dt) {
    const { core } = this, S = core.S; if (S.playing) core.setPlaying(false); if (!this.list.length) return; if (this.playing) { this.h = Math.min(HOURS, this.h + 12 * dt); if (this.h >= HOURS) this.playing = false; } S.t = this.t0 + (this.sel < 0 ? 0 : this.h);
    if (this.sel >= 0 && this.h >= HOURS && !this.told) { this.told = true; const b = this.list[this.sel], p = this._middle(HOURS), off = core.kmBetween(p, b.way.at(-1)), far = core.kmBetween(b.way[0], b.way.at(-1)); this.stage.show({ ask: b.in ? "Inside the line" : "Outside the line", say: `The buoy went ${n0(far)}\u00a0km. The middle of the model ended ${n0(off)}\u00a0km away from it.${b.in ? "" : " About one in seven does this."}`, facts: this._score(), acts: this._acts() }); }
  }
  _middle(h) { const { r } = this; let a = 0, b = 0, n = 0; const l0 = r.lon[0]; for (let j = 0; j < r.n; j++) if (r.fate[j] === AFLOAT) { a += r.lat[h * r.n + j]; b += ((r.lon[h * r.n + j] - l0 + 540) % 360) - 180; n++; } return [a / n, l0 + b / n]; }
  ink(pen) {
    this.list.forEach((b, i) => { if (i === this.sel) return; const on = b.test ?? (b.seen ? b.in : null); pen.dot(...b.way[0], { r: this.sel < 0 ? 2.3 : 2.6, fill: on === false ? HIT : TRUE, ring: on === null ? "#04060a" : null, width: 1 }); });
    if (this.sel < 0 || !this.r) return; const { h } = this, b = this.list[this.sel], k = Math.min(12, Math.floor(h / 6)), w = h / 6 - k, p = b.way[k], q = b.way[Math.min(12, k + 1)], here = [p[0] + (q[0] - p[0]) * w, p[1] + (((q[1] - p[1] + 540) % 360) - 180) * w];
    if (h > 1) for (const l of this.outline(h)) pen.path(l, { color: HUE.you, width: 1.6, dash: [6, 5] });
    pen.dot(...b.way[0], { r: 5, fill: "#04060a", ring: TRUE, width: 1.6 }); pen.path([...b.way.slice(0, k + 1), here], { color: TRUE, width: 2 }); const s = pen.dot(...here, { r: 4.5, fill: TRUE, ring: "#04060a", width: 1.5 }); if (s) pen.text(h >= HOURS ? "the buoy" : `${Math.round(h)} h`, s[0] + 10, s[1] - 10, { size: 13 });
  }
  end() { this.job++; this.list = []; }
}

// ------------------------------------------------------------------ the oil of 2010
const STEP = 0.05, LAT0 = 24, LON0 = -96, ROWS = 142, COLS = 280, AREA = Array.from({ length: ROWS }, (_, r) => ((STEP * DEG_M) / 1000) ** 2 * Math.cos((LAT0 + STEP * (r + 0.5)) * D));
// Cells whose middle lies in an outline (even-odd over its rings).
export function cellsOf(rings) {
  const out = new Uint8Array(ROWS * COLS);
  for (let r = 0; r < ROWS; r++) { const y = LAT0 + STEP * (r + 0.5); const x = []; for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ya, xa] = ring[i], [yb, xb] = ring[j]; if (ya > y !== yb > y) x.push(xa + ((xb - xa) * (y - ya)) / (yb - ya)); } x.sort((a, b) => a - b); for (let k = 0; k + 1 < x.length; k += 2) for (let c = Math.max(0, Math.ceil((x[k] - LON0) / STEP - 0.5)); c < COLS && LON0 + STEP * (c + 0.5) <= x[k + 1]; c++) out[r * COLS + c] = 1; }
  return out;
}
const areaOf = (m) => { let a = 0; for (let i = 0; i < m.length; i++) if (m[i]) a += AREA[Math.floor(i / COLS)]; return a; };
export function overlap(a, b) { let both = 0, any = 0; for (let i = 0; i < a.length; i++) if (a[i] || b[i]) { const s = AREA[Math.floor(i / COLS)]; any += s; if (a[i] && b[i]) both += s; } return any ? both / any : 0; }
// The cells with the most specks, as many as cover `area` km2.
export function footprint(lat, lon, area) {
  const n = new Float64Array(ROWS * COLS); for (let i = 0; i < lat.length; i++) { const r = Math.floor((lat[i] - LAT0) / STEP), c = Math.floor((lon[i] - LON0) / STEP); if (r >= 0 && r < ROWS && c >= 0 && c < COLS) n[r * COLS + c] += 1 / AREA[r]; }
  const order = []; for (let i = 0; i < n.length; i++) if (n[i]) order.push(i); order.sort((a, b) => n[b] - n[a] || uniform(3, a, 0, 0) - uniform(3, b, 0, 0)); const out = new Uint8Array(n.length); let s = 0; for (const i of order) { s += AREA[Math.floor(i / COLS)]; if (s > area) break; out[i] = 1; } return out;
}
// n places spread evenly over the cells of an outline.
export function scatter(mask, n) { const at = [], sum = []; let s = 0; for (let i = 0; i < mask.length; i++) if (mask[i]) { at.push(i); sum.push((s += AREA[Math.floor(i / COLS)])); } const la = new Float64Array(n), lo = new Float64Array(n); let k = 0; for (let i = 0; i < n; i++) { const want = ((i + 0.5) / n) * s; while (sum[k] < want) k++; la[i] = LAT0 + STEP * (Math.floor(at[k] / COLS) + uniform(5, i, 0, 0)); lo[i] = LON0 + STEP * ((at[k] % COLS) + uniform(5, i, 0, 1)); } return [la, lo]; }
// The model's three days: n specks of oil, and more from the well, which goes on leaking.
export function follow2010(d, c, { n = 4000, share = 0.03, land = null, seed = 5 } = {}) {
  const was = cellsOf(c.outlines["0"]), [a, b] = scatter(was, n), m = Math.round(d.leak * n), la = new Float64Array(n + m), lo = new Float64Array(n + m), delay = new Float64Array(n + m); la.set(a); lo.set(b); la.fill(d.well[0], n); lo.fill(d.well[1], n); for (let i = 0; i < m; i++) delay[n + i] = (72 * (i + 0.5)) / m;
  const r = drift(la, lo, 0, HOURS, ...c.films, THINGS.oil, { windage: share, land, delay, seed }), size = areaOf(was), score = {};
  for (const h of [24, 48, 72]) { if (!c.outlines[h]) continue; const x = [], y = []; for (let i = 0; i < r.n; i++) if (delay[i] <= h && r.when[i] > h) { x.push(r.lat[h * r.n + i]); y.push(r.lon[h * r.n + i]); } const then = cellsOf(c.outlines[h]); score[h] = { model: overlap(footprint(x, y, size), then), stay: overlap(was, then) }; }
  return { r, delay, score };
}

export class Spill {
  constructor(run) { Object.assign(this, { run, core: run.core, stage: run.stage, h: 0, playing: false, share: 0.03, at: 1 }); }
  async begin() {
    const { core, stage, run } = this, turn = run.turn; core.setScene({ surface: "none", current: false, wind: false }); core.flyTo(28.9, -87.2, core.mobile ? 1.15 : 1.17, 2.2);
    stage.show({ step: "spill", kind: ["measured", "Oil of the Deepwater Horizon, June 2010, as NOAA drew it from satellite images. The specks are the model's."], ask: "The oil of 2010", say: "Fetching the summer of 2010…", tool: [], facts: [], acts: [], now: "" });
    try { this.d = await loadSpill(); } catch (e) { console.warn(e); if (turn === run.turn) stage.show({ say: "", now: "The spill could not be loaded. Try again, or leave." }); return; } if (turn !== run.turn || run.over) return;
    this.dye = new Dye(core.gl);     this.wind = slider("Share of the wind", { min: 0, max: 0.06, step: 0.005, value: this.share, real: 0.03, say: (x) => `${(100 * x).toFixed(1)} %`, set: (x) => { this.share = x; clearTimeout(this.wait); this.wait = setTimeout(() => this._work(false), 30); } });
    stage.show({ tool: [this.wind], acts: this._acts() }); this._work(true);
  }
  _acts() { return [["watch again", () => { this.h = 0; this.told = null; this.playing = true; }, true], ...this.d.cases.map((c, i) => i !== this.at && [c.name, () => { this.at = i; this._work(true); }]).filter(Boolean)]; }
  _work(again) {
    if (this.run.over) return; const c = (this.c = this.d.cases[this.at]), o = (this.o = follow2010(this.d, c, { n: this.core.mobile ? 2500 : 4000, share: this.share, land: this.run.shore.land })), { r, delay } = o, every = this.core.mobile ? 2 : 1, n = Math.floor(r.n / every), pos = new Float32Array(3 * n * (HOURS + 1)), q = new Float32Array(n).fill(0.75);
    for (let h = 0; h <= HOURS; h++) for (let i = 0; i < n; i++) { const j = i * every; if (delay[j] <= h && !(r.fate[j] === 2 && r.when[j] <= h)) pos.set(latLonToXyz(r.lat[h * r.n + j], r.lon[h * r.n + j]), 3 * (h * n + i)); }
    this.dye.show({ pos, q, hours: HOURS, space: 2.2, ink: "yours" }); if (again) { this.h = this.core.still ? HOURS : 0; this.playing = !this.core.still; } this.told = null;
  }
  toggle() { if (this.playing) this.playing = false; else { if (this.h >= HOURS) this.h = 0; this.playing = true; } }
  frame(dt) {
    if (this.core.S.playing) this.core.setPlaying(false); if (!this.o) return; if (this.playing) { this.h = Math.min(HOURS, this.h + 12 * dt); if (this.h >= HOURS) this.playing = false; }
    const day = Math.floor(this.h / 24) * 24, key = `${day}|${this.at}|${this.share}|${!!this.o}`; if (key === this.told) return; this.told = key; const s = this.o.score[day], pct = (x) => `${Math.round(100 * x)} %`, d = this.d, won = day === 72 && s && s.model > s.stay;
    this.stage.show({ ask: day < 72 ? `The oil of 2010, ${this.c.name}` : won ? "Better than standing still, this time" : "Standing still would have been closer", acts: this._acts(),
      say: day < 72 ? ["White: the oil that day. Magenta: the model. It is told the first outline and the leaking well, nothing more."] : [`Over ${d.days} days of that summer the model beat a slick that simply stays on only ${d.days_model_better}. The outlines depend on clouds and on the satellites of the day, and crews burned, skimmed and dispersed the oil. The model knows none of that.`, "Try another share of the wind. Then remember this when a map shows you a coast in danger."],
      facts: s ? [[HUE.you, `overlap after ${day} h, the model`, pct(s.model)], [PALE, "if the oil had not moved", pct(s.stay)]] : [] });
  }
  draw(view, scale, px) { if (this.o) this.dye.draw(view, this.h, scale, px); }
  ink(pen) {
    if (!this.o) return; const { h, c } = this, day = Math.floor(h / 24) * 24, now = c.outlines[day] ? day : 0; if (now) for (const l of c.outlines["0"]) pen.path([...l, l[0]], { color: PALE, width: 0.9, halo: false });
    for (const l of c.outlines[now]) pen.path([...l, l[0]], { color: TRUE, width: 1.7 }); const p = pen.dot(...this.d.well, { r: 4, fill: "#04060a", ring: TRUE, width: 1.6 }); if (p) pen.text("the well", p[0] + 9, p[1] + 12, { size: 13 });
    const at = this.core.locate(31.4, -88.2); if (at) pen.text(dateOf(c.t0 + h).replace(/, .*/, " 2010"), at[0], at[1], { size: 17, color: "#f3f6f7" });
    const f = c.films[0].at(h), g = c.films[0].grid; for (let r = 3; r < g.nlat; r += 8) for (let q = 3; q < g.nlon; q += 8) { const i = r * g.nlon + q, u = f.u[i], v = f.v[i], s = Math.hypot(u, v); if (s > 0.08) pen.arrowAt(g.lat0 + r * g.dlat, g.lon0 + q * g.dlon, [u, v], Math.min(30, 8 + 22 * s), { color: "rgba(79,224,210,0.55)", width: 1, head: 4 }); }
  }
  end() { clearTimeout(this.wait); this.dye?.clear(); this.o = null; }
}
