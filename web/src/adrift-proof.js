// Is it true? The model of "adrift" against real drifting buoys: a scene of lesson-adrift.js.
//   Buoys: 852 real drifters of the same days. The model is told where one begins; the buoy says where it went.
// Data: web/data/adrift/ (scripts/build_adrift.py). The check proper: scripts/check_drift_buoys.py.
import { ArtifactError } from "./artifact.js";
import { fetchLimited } from "./chunk.js";
import { HUE } from "./diagram.js";
import { n0 } from "./stops.js";
import { drift, uniform, crowd, THINGS, DOUBT, AFLOAT } from "./drift-engine.js";
import { HIT, TRUE } from "./adrift-draw.js";

const BASE = "data/adrift", HOURS = 72, fail = (m) => { throw new ArtifactError(m); };
async function json(name, most) { const b = await fetchLimited(`${BASE}/${name}`, most); try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(b)); } catch { return fail(`${name}: not valid JSON`); } }
const once = (load) => { let p = null; return () => (p ||= load().catch((e) => { p = null; throw e; })); };

// ------------------------------------------------------------------ files
export function readBuoys(d) {
  if (d?.format !== "pelagos-buoys" || d.format_version !== 1 || d.step_hours !== 6 || d.unit_deg !== 0.01 || !Array.isArray(d.buoys) || d.buoys.length > 5000 || !(d.steps > 13 && d.steps < 200)) fail("buoys: unsupported format");
  const t0 = Date.parse(d.start) / 3.6e6; if (!Number.isFinite(t0)) fail("buoys: invalid start");
  return { t0, buoys: d.buoys.map((b) => { if (b?.length !== 2 || !b.every((x) => Array.isArray(x) && x.length === d.steps && x.every(Number.isInteger))) fail("buoys: invalid track"); const [la, lo] = b.map((x) => { let s = 0; return x.map((v) => (s += v) / 100); }); return la.map((x, i) => [x, ((((lo[i] + 180) % 360) + 360) % 360) - 180]); }) };
}
const loadBuoys = once(async () => readBuoys(await json("buoys.json", 1e6)));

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
  _acts() { return [[this.sel >= 0 || this.tried ? "another one" : "any one", () => this.any(), this.sel >= 0 || !this.tested], !this.tested && [`test all ${n0(this.list.length)}`, () => this.all()], ["real oil, 2010", () => this.run.handle.to("dwh-2010"), !!this.tested]]; }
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
