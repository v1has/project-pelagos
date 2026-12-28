// A past event one can walk into: see what was seen, see what models make of it, then change something. The event itself is data
// (event-data.js, docs/events.md); here are the three sorts of scene, which are the same for every event:
//     observe      time runs through what was looked at. Press a place: how often was it seen there?
//     reconstruct  three days between two things seen. What was forecast then, what models say now, and what came.
//     experiment   the same start, with something changed by the visitor. This did not happen, and it says so.
// Colours and voices: event-draw.js. Models that run here: event-models.js.
import { el } from "./ui.js";
import { n0 } from "./stops.js";
import { slider } from "./stage.js";
import { figure } from "./diagram.js";
import { Dye, patch } from "./dye.js";
import { loadEvent, hourOf } from "./event-data.js";
import { ENGINES, specksOf, evenOdd } from "./event-models.js";
import { DRAW, ASK, INK, dayOf, stamp } from "./event-draw.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), button = (text, fn, props = null) => { const b = el("button", props, text); b.addEventListener("click", fn); return b; };
const km = (x) => `${n0(x < 95 ? Math.round(x) : Math.round(x / 10) * 10)}\u00a0km`;
// The only links the page takes from data: a plain https address, opened apart. Its text stays text (ui.js).
const link = (name, url) => { const a = el("a", { target: "_blank", rel: "noopener noreferrer" }, name), u = new URL(url); if (u.protocol === "https:") a.href = u.href; return a; };
const sources = (list) => { const seen = new Map(list.map((x) => [x.url, x.source])); return el("details", { class: "l-src" }, el("summary", null, "where this comes from"), el("ul", null, [...seen].map(([u, s]) => el("li", null, link(s, u))))); };
const picks = (list, on, set, label) => { const all = list.map(([k, name]) => { const b = button(name, () => { set(k); all.forEach((x) => x.setAttribute("aria-pressed", `${on(x.k)}`)); }); b.k = k; b.setAttribute("aria-pressed", `${on(k)}`); return b; }); return el("div", { class: "seg", role: "group", "aria-label": label }, all); };

export class Event {
  constructor(core, stage, handle) { Object.assign(this, { core, stage, handle, scene: null, dyes: {} }); }
  async begin() {
    const { core, stage } = this, [lat, lon] = this.handle.about.at; core.setScene({ surface: "none", current: false, wind: false }); core.home(lat, lon); stage.show({ step: this.handle.about.steps[0][0], kind: "seen", ask: this.handle.about.ask, say: "Fetching the records…", tool: [], facts: [], acts: [] });
    try { this.e = await loadEvent(this.handle.about.event); } catch (e) { console.warn(e); if (!this.over) stage.show({ say: "The records of this event could not be loaded, or are damaged. Nothing is shown in their place.", acts: [["try again", () => this.begin(), true], ["back to the globe", () => this.handle.leave()]] }); return; }
    if (this.over) return; this._near(); this.land = await core.coastAt(this.e.at.lat, this.e.at.lon); if (!this.over) this.go(this.handle.about.steps[0][0]);
  }
  _near() { const { at } = this.e, { core } = this; core.flyTo(at.lat, at.lon, 1 + at.far * (core.mobile ? 0.9 : 1), 2.4); }
  get coastPlace() { return this.e ? [this.e.at.lat, this.e.at.lon] : null; }
  go(id) { if (!this.e || this.over) return; const s = this.e.scenes.find((x) => x.id === id); if (!s) return; this.scene?.end(); this.clear(); this.core.untilt(); this.scene = new SCENE[s.type](this, s); this.scene.begin(); }
  layer(id) { return this.e.layers[id]; }
  dye(id, specks, ink) { (this.dyes[id] ||= new Dye(this.core.gl)).show({ ...specks, space: 2.4, ink }); }
  clear() { for (const d of Object.values(this.dyes)) d.clear(); }
  toggle() { this.scene?.toggle(); }
  tap(ll, x, y) { if (ll) this.scene?.tap(ll, x, y); return true; }
  frame(dt) { if (this.core.S.playing) this.core.setPlaying(false); this.scene?.frame(dt); }
  draw(view, scale, px) { this.scene?.draw?.(view, scale, px); }
  ink(pen) { if (!this.scene) return; this.scene.ink(pen); const s = this.e.source, p = s && pen.dot(s.lat, s.lon, { r: 4, fill: "#04060a", ring: "#fff", width: 1.6 }); if (p) pen.text(s.name, p[0] + 9, p[1] + 12, { size: 13 }); }
  // The date, large, over the sea it belongs to.
  date(pen, text) { const { core } = this, p = core.locate(this.e.at.lat + 2.1 * (core.mobile ? 0.8 : 1), this.e.at.lon + 0.4); if (!p) return; const size = core.mobile ? 17 : 21, room = pen.w - pen.measure(text, size) - 12; pen.text(text, Math.max(8, Math.min(room, p[0])), Math.max(size + 6, p[1]), { size, color: "#f3f6f7" }); }
  end() { this.scene?.end(); this.clear(); }
}

class Scene {
  constructor(run, s) { Object.assign(this, { run, s, core: run.core, stage: run.stage, e: run.e, playing: false }); }
  toggle() { this.playing = !this.playing; } tap() {} frame() {} ink() {} end() { clearTimeout(this.wait); this.over = true; }
  next() { const l = this.e.scenes, i = l.indexOf(this.s); return l[i + 1]; }
}

class Observe extends Scene {
  begin() {
    const { s, e, core } = this; this.a = hourOf(s.from); this.b = hourOf(s.to); this.t = this.a; this.layers = s.layers.map((id) => e.layers[id]); this.words = s.words.map((w) => ({ h: hourOf(w.t), say: w.say })); this.spot = null; this.done = false;
    this.date = slider("Date", { min: 0, max: this.b - this.a, step: 3, value: 0, say: (x) => dayOf(this.a + x, true), set: (x) => { this.playing = false; this.done = false; this._stand(this.a + x); } });
    this.stage.show({ step: s.id, kind: "seen", ask: s.ask, say: this.words[0].say, facts: [], now: "", acts: [], tool: [el("div", { class: "l-when" }, this._ticks(), this.date), sources([...this.layers, ...(e.harm || [])])] }); this.playing = !core.still; this._told = null;
  }
  // When somebody looked: a line for every image, as long as what it showed.
  _ticks() {
    const l = this.layers.find((y) => y.kind === "shapes");
    if (!l) return null;
    const c = figure(336, 26, "Each tick marks one satellite acquisition", "l-fig l-ticks"), g = c.pen();
    for (const x of l.items) { const at = 1 + ((x.h - this.a) / (this.b - this.a)) * (c.W - 2), h = 17; g.fillStyle = "rgba(244,239,226,0.55)"; g.fillRect(at, c.H - h, 1, h); } return c;
  }
  _stand(t) { this.t = clamp(t, this.a, this.b); this.date.put(Math.round((this.t - this.a) / 3) * 3); }
  toggle() { if (this.t >= this.b) { this._stand(this.a); this.done = false; } this.playing = !this.playing; }
  frame(dt) { if (this.playing) { this._stand(this.t + dt * 24 * this.s.days_per_second); if (this.t >= this.b) this.playing = false; } this._say(); }
  _say() {
    const end = this.t >= this.b, w = this.words.filter((x) => x.h <= this.t).at(-1), key = `${end}|${w?.h}`; if (key !== this._told) {
      this._told = key; const more = this.next(), on = more && [more.name, () => this.run.go(more.id), true];
      if (end) this.stage.show({ ask: this.s.end || this.s.ask, say: [this.s.after, `${this.core.touch ? "Tap" : "Press"} ${this.s.press}`], acts: [["watch again", () => this.toggle()], on].filter(Boolean), facts: (this.e.harm || []).map((h) => [null, h.what, h.value]) });
      else this.stage.show({ ask: this.s.ask, say: w?.say, acts: this.core.still || !this.playing ? [["let it run", () => { this.playing = true; this._told = null; }]] : [] });
    }
    if (!end) this.stage.fact(this.facts || []);
  }
  tap(ll) {
    this.spot = ll; this.playing = false; this._told = null; const o = { t: this.t, inside: evenOdd, land: !!this.run.land?.(...ll) }, near = (at) => this.core.kmBetween(ll, at); let says = null;
    for (const y of [...this.layers].reverse()) if ((says = ASK[y.kind]?.(y, ll, near, o))) break; this.stage.show({ now: says || "Nothing in our records about this place." });
  }
  ink(pen) {
    let last = null, m = null; for (const y of this.layers) { const r = DRAW[y.kind]?.(pen, y, { t: this.t, start: this.a }); if (y.kind === "shapes") last = r; if (y.kind === "marks") m = r && { ...r, y }; }
    this.facts = [last && [INK.seen, "newest image", `${stamp(last.h)}${last.by ? `, ${last.by}` : ", sensor unrecorded"}`], m?.walked && [INK.found, m.y.found, `${n0(m.found)} of ${n0(m.walked)} places walked`]].filter(Boolean);
    this.run.date(pen, dayOf(this.t, true)); if (this.spot) pen.dot(...this.spot, { r: 7, fill: null, ring: INK.whatif, width: 1.6 });
  }
}

// What a case needs, once: outlines, and specks of every model that has been asked for.
class Case {
  constructor(run, c) { const get = ([id, i]) => run.e.layers[id].items[i]; Object.assign(this, { run, c, h: hourOf(c.start), begin: get(c.begin), after: get(c.after), forecast: c.forecast && get(c.forecast), held: {} }); }
  engine(id, change = {}) { const { run, c } = this, l = run.e.layers; return ENGINES[id]({ begin: this.begin.rings, from: run.e.source, t0: this.h, hours: c.hours, current: l[c.current].film, wind: l[c.wind].film, land: run.land, n: run.core.mobile ? 1600 : 3000, ...change }); }
  specks(m) { return (this.held[m.id] ||= m.engine ? this.engine(m.engine) : specksOf(this.run.e.layers[m.layer], this.c.hours)); }
}

class Reconstruct extends Scene {
  begin() { const { s } = this; this.cases = s.cases.map((c) => new Case(this.run, c));  this.who = null; this._case(0, true); this.stage.show({ step: s.id }); }
  _by() { return this.e.layers[this.k.c.forecast[0]].by; }
  _name(m) { return m.engine ? "ours" : this.e.layers[m.layer].model.split(" ")[0]; }
  _case(i, guess) {
    this.i = i; this.k = this.cases[i]; this.models = this.k.c.models; this.h = 0; this.guess = null; this.phase = guess ? "guess" : "run"; this.playing = !guess; this.who ||= "ours"; this._choose(this.who); this._told = null;
    const list = [this.k.forecast && ["theirs", this._by()], ...this.models.map((m) => [m.id, this._name(m)]), ["stay", "unmoved"]].filter(Boolean);
    this.stage.show({ facts: [], now: "", tool: [picks(list, (k) => this.who === k, (k) => { this._choose(k); this._told = null; }, "who says"), sources([this.e.layers[this.k.c.begin[0]], this.k.c.forecast && this.e.layers[this.k.c.forecast[0]], ...this.models.filter((m) => m.layer).map((m) => this.e.layers[m.layer]), this.s.record && { url: this.s.record, source: "How these models were tested, and what came of it" }, ...[this.k.c.current, this.k.c.wind].map((x) => this.e.layers[x])].filter(Boolean))] });
  }
  _choose(who) { this.who = who; const m = this.models.find((x) => x.id === who); if (m) { try { this.run.dye("model", this.k.specks(m), "computed"); } catch (e) { console.warn(e); this.stage.show({ now: "This model could not be shown." }); } } else this.run.dyes.model?.clear(); }
  toggle() { if (this.phase === "guess") { this._start(null); return; } if (this.h >= this.k.c.hours) { this.h = 0; this.phase = "run"; this._told = null; this.playing = true; } else this.playing = !this.playing; }
  _start(guess) { this.guess = guess; this.phase = "run"; this.h = this.core.still ? this.k.c.hours : 0; this.playing = !this.core.still; this._told = null; }
  tap(ll) { if (this.phase === "guess") this._start(ll); else this.toggle(); }
  frame(dt) { if (this.playing && this.phase === "run") { this.h = Math.min(this.k.c.hours, this.h + 12 * dt); } if (this.phase === "run" && this.h >= this.k.c.hours) { this.phase = "end"; this.playing = false; } this._say(); }
  _scores() {
    const summary = this.s.score || [];
    const comparison = this.k.c.comparison;
    if (!comparison) return summary.map(([name, value]) => [null, name, value]);
    const score = comparison.scores[this.who];
    const delta = score.delta_h === undefined ? "" : ` (${score.delta_h >= 0 ? "+" : ""}${score.delta_h.toFixed(1)} h)`;
    const composite = summary.length ? summary.map(([name, value]) => `${name.replace(/^.*:\s*/, "").replace("an outline that stays put", "unmoved").replace("our model", "ours")} ${value}`).join(" · ") : "";
    return [
      [null, "this image · overlap (IoU)", `${(100 * score.iou).toFixed(1)}%`],
      [null, "centre error", `${score.centroid_km.toFixed(1)} km`],
      score.bearing_deg != null && [null, `bearing (obs ${comparison.observed.bearing_deg.toFixed(0)}°)`, `${score.bearing_deg.toFixed(0)}°`],
      score.spread_km != null && [null, "ensemble spread (RMS)", `${score.spread_km.toFixed(1)} km`],
      [null, "footprint / observed", `${n0(score.area_km2)} / ${n0(comparison.observed.area_km2)} km²`],
      [null, this.who === "stay" ? "initial outline" : "valid vs obs", `+${score.hour} h vs +${comparison.observation_hour} h${this.who === "stay" ? "" : delta}`],
      composite && [null, "46-day composite overlap", composite],
    ].filter(Boolean);
  }
  _voice() { const { who, k } = this, l = k.c.forecast && this.e.layers[k.c.forecast[0]]; return who === "theirs" ? ["forecast", `Violet: ${l.title}, made ${stamp(hourOf(k.forecast.made))}, for ${stamp(k.forecast.h)}.`] : who === "stay" ? ["seen", "The first outline, left where it was."] : ["computed", `Green: ${who === "ours" ? "our model" : this.e.layers[this.models.find((m) => m.id === who).layer].title}, worked out in 2026 with what is known of the wind and sea of those days.`]; }
  _say() {
    const key = `${this.phase}|${this.who}|${this.i}`; if (key === this._told) return; this._told = key; const { s, k } = this, more = this.next(), other = this.cases.length > 1 ? (this.i + 1) % this.cases.length : null, start = `White: ${s.thing} on ${stamp(k.begin.h)}${k.begin.by ? ` (${k.begin.by})` : ""}, from one satellite image.`;
    if (this.phase === "guess") this.stage.show({ kind: "seen", ask: s.ask, say: [start, `${this.core.touch ? "Tap" : "Press"} ${s.press}`], acts: [["just show me", () => this._start(null)]] });
    else if (this.phase === "run") this.stage.show({ kind: this._voice(), ask: this.who === "theirs" ? `What ${this._by()} said in ${dayOf(k.h, true).slice(-4)}` : s.ask, say: [start], acts: [], facts: [] });
    else this.stage.show({ kind: this._voice(), ask: "What came", say: [`White: ${s.thing} on ${stamp(k.after.h)}${k.after.by ? ` (${k.after.by})` : ""}. ${k.forecast && this.who !== "theirs" ? ` Violet line: what ${this._by()} forecast then for ${stamp(k.forecast.h)}.` : ""}${this.guess ? " Magenta: your guess." : ""}`, ...s.verdict, ...(k.c.comparison ? ["Case scores use mapped outlines only. Swath coverage and anything outside the image are unknown. Retrospective runs may differ in release assumptions."] : [])], facts: this._scores(), acts: [other !== null && [`start on ${s.cases[other].name}`, () => this._case(other, true)], ["watch again", () => this.toggle()], more && [more.name, () => this.run.go(more.id), true]] });
  }
  draw(view, scale, px) { if (this.phase !== "guess" && this.who !== "theirs" && this.who !== "stay") this.run.dyes.model?.draw(view, this.phase === "end" ? (this.k.c.comparison?.scores[this.who]?.hour ?? this.h) : this.h, scale, px); }
  ink(pen) {
    const { k } = this, end = this.phase === "end", shapes = DRAW.shapes; if (end) { shapes(pen, { voice: "seen" }, { item: k.begin, fill: 0, width: 0.8, color: INK.pale }); shapes(pen, { voice: "seen" }, { item: k.after, fill: this.who === "stay" || this.who === "theirs" ? 0.2 : 0.1, width: 2 }); if (k.forecast && this.who !== "theirs") shapes(pen, { voice: "forecast" }, { item: k.forecast, fill: 0, width: 1.3 }); if (this.who === "stay") shapes(pen, { voice: "seen" }, { item: k.begin, fill: 0.28, width: 1.4, color: INK.pale }); }
    else shapes(pen, { voice: "seen" }, { item: k.begin, fill: this.phase === "guess" ? 0.24 : 0.05, width: 1.4 });
    if (this.who === "theirs" && (end || this.phase === "run")) shapes(pen, { voice: "forecast" }, { item: k.forecast, fill: 0.2, width: 1.6 }); if (this.guess) { const p = pen.dot(...this.guess, { r: 7, fill: null, ring: INK.whatif, width: 2 }); if (p) pen.text("you", p[0] + 11, p[1], { size: 13, color: "#f6c1dc" }); }
    this.run.date(pen, stamp(end ? k.after.h : k.h + this.h));
  }
}

class Experiment extends Scene {
  begin() {
    const { s, run } = this; this.cases = s.cases.map((c) => new Case(run, c)); this.i = 0; this.h = 0; this.change = {}; this.own = null; const set = (x) => { Object.assign(this.change, x); this._later(); };
    this.share = slider(s.knob.label, { min: s.knob.min, max: s.knob.max, step: s.knob.step, value: s.knob.real, real: s.knob.real, say: (x) => `${(x * s.knob.times).toFixed(s.knob.digits)} ${s.knob.unit}`, set: (x) => set({ share: x, noWind: false }) });
    this.stage.show({ step: s.id, kind: "whatif", ask: s.ask, say: [s.say, `${this.core.touch ? "Tap" : "Press"} ${s.press}`], facts: [], now: "", acts: this._acts(), tool: [picks([["noWind", "no wind"], ["noCurrent", "no current"]], (k) => !!this.change[k], (k) => { const on = !this.change[k]; this.change.noWind = this.change.noCurrent = false; set({ [k]: on }); }, "what if there were"), this.share, sources([...new Set(s.cases.flatMap((c) => [c.current, c.wind]))].map((x) => this.e.layers[x]))] }); this._work(true);
  }
  _acts() { const { s } = this; return [this.own && ["as first seen", () => { this.own = null; this._work(true); }], this.cases.length > 1 && [`start on ${s.cases[(this.i + 1) % this.cases.length].name}`, () => { this.i = (this.i + 1) % this.cases.length; this._work(true); }], ["as it was", () => { this.change = {}; this.own = null; this.run.go(s.id); }]]; }
  changed() { const { share, noWind, noCurrent } = this.change; return !!(noWind || noCurrent || this.own || (share !== undefined && Math.abs(share - this.s.knob.real) > 1e-9)); }
  _later() { clearTimeout(this.wait); this.wait = setTimeout(() => this._work(false), 40); }
  _work(again) {
    if (this.over) return; const k = this.cases[this.i], begin = this.own ? { at: this.own, km: 25 } : k.begin.rings; try { this.was = k.held[`w${this.own}`] ||= k.engine(this.s.engine, { begin, share: this.s.knob.real }); this.is = this.changed() && (!this.own || this.change.noWind || this.change.noCurrent || this.change.share !== undefined) ? k.engine(this.s.engine, { begin, share: this.s.knob.real, ...this.change }) : null; }
    catch (e) { console.warn(e); this.stage.show({ now: "This could not be worked out. Try another change." }); return; }
    this.run.dye("was", this.was, this.own ? "yours" : "computed"); if (this.is) this.run.dye("is", this.is, "yours"); else this.run.dyes.is?.clear(); if (again) { this.h = this.core.still ? k.c.hours : 0; this.playing = !this.core.still; } else if (this.h < 1) this.h = k.c.hours; this.stage.show({ acts: this._acts() }); this._told = null;
  }
  tap(ll) { if (this.run.land?.(...ll)) { this.stage.show({ now: "That is land. Try the water." }); return; } const g = this.e.layers[this.cases[0].c.current].grid; if (ll[0] < g.lat0 + 0.5 || ll[0] > g.lat0 + g.dlat * g.nlat - 0.5 || ll[1] < g.lon0 + 0.5 || ll[1] > g.lon0 + g.dlon * g.nlon - 0.5) { this.stage.show({ now: this.s.outside }); return; } this.own = ll; this.stage.show({ now: "" }); this._work(true); }
  toggle() { const H = this.cases[this.i].c.hours; if (this.h >= H) this.h = 0; this.playing = !this.playing; }
  _middle(o) { const n = o.q.length; return patch(o.pos.subarray(3 * n * o.hours, 3 * n * (o.hours + 1)))?.at; }
  frame(dt) {
    const H = this.cases[this.i].c.hours; if (this.playing) { this.h = Math.min(H, this.h + 12 * dt); if (this.h >= H) this.playing = false; } const end = this.h >= H, key = `${end}|${!!this.is}|${this.i}|${this.own}`; if (key === this._told || !this.was) return; this._told = key;
    const a = this._middle(this.was), b = this.is && this._middle(this.is), of = (x) => (x > 0 && x < 0.005 ? "fewer than 1 of 100" : `${Math.round(100 * x)} of 100`); this.stage.show({ facts: end ? [[this.own ? INK.whatif : INK.computed, this.is ? "unchanged, meets land" : "meets land", of(this.was.ashore)], this.is && [INK.whatif, "with your change", of(this.is.ashore)], a && b && [null, "between their middles", km(this.core.kmBetween(a, b))]].filter(Boolean) : [] });
  }
  draw(view, scale, px) { const { was, is } = this.run.dyes; was?.draw(view, this.h, scale, px); if (this.is) is?.draw(view, this.h, scale, px); }
  ink(pen) {
    const k = this.cases[this.i]; if (!this.own) DRAW.shapes(pen, { voice: "seen" }, { item: k.begin, fill: 0, width: 0.9, color: INK.pale }); else pen.dot(...this.own, { r: 6, fill: "#04060a", ring: INK.whatif, width: 2 });
    const f = (this.change.noCurrent ? null : this.e.layers[k.c.current].film), g = f?.grid, v = f?.at(k.h + this.h), every = this.core.mobile ? 10 : 7; if (f) for (let r = 3; r < g.nlat; r += every) for (let q = 3; q < g.nlon; q += every) { const i = r * g.nlon + q, s = Math.hypot(v.u[i], v.v[i]); if (s > 0.08) pen.arrowAt(g.lat0 + r * g.dlat, g.lon0 + q * g.dlon, [v.u[i], v.v[i]], Math.min(30, 8 + 22 * s), { color: "rgba(79,224,210,0.5)", width: 1, head: 4 }); }
    this.run.date(pen, `${this.is || this.own ? "not " : ""}${dayOf(k.h + this.h, true)}`);
  }
}
export const SCENE = { observe: Observe, reconstruct: Reconstruct, experiment: Experiment };
