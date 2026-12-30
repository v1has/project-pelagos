// Where would the oil go? One lets something go on the sea of January 2022, sees where three days carry it and which
// coasts it touches, and then changes one thing at a time: no wind, no current, another day, a person in place of the
// oil. The outcome before the change stays as a thin line, so that what is seen is the difference.
// Then the same model has to stand up to things that were measured: buoys (adrift-proof.js). The oil of 2010 is an event of its own (event.js).
//
// Physics: drift-engine.js, as pelagos/drift.py. Outcomes: adrift-run.js. How good it is: docs/experiments/adrift-results.md.
import { el } from "./ui.js";
import { n0 } from "./stops.js";
import { HUE } from "./diagram.js";
import { slider } from "./stage.js";
import { Dye } from "./dye.js";
import { Forcing } from "./drift-data.js";
import { loadShore } from "./shore.js";
import { follow, Outcome, PLAIN, HOURS } from "./adrift-run.js";
import { THINGS } from "./drift-engine.js";
import { Landfall, HIT, PALE, button, dateOf } from "./adrift-draw.js";
import { Buoys } from "./adrift-proof.js";
import { around, Even } from "./even.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), km = (x) => `${n0(x < 95 ? Math.round(x) : Math.round(x / 10) * 10)}\u00a0km`, ROSE = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
const of100 = (x) => { const n = Math.round(100 * x); return x > 0 && n < 1 ? "fewer than 1" : `${n}`; }, short = (name) => name.replace("United States of America", "USA").replace("United Kingdom", "UK");
const MODEL = ["model", "Currents (HYCOM) and wind (ERA5) of January 2022. An experiment, not a forecast."];
// Places to begin with, for whom does not want to look for one.
const SEAS = [["off South Africa", [-34, 26.5], 96], ["off Cornwall", [49.6, -7], 0], ["off Vancouver Island", [48.5, -126.5], 0], ["off Mauritius", [-20.9, 57.9], 48]];      // [name, place, hours after the data begin]
const NAMES = { oil: "oil", person: "a person", raft: "a life raft" };

export class Adrift {
  static STEPS = [["where", "the sea"], ["drift", "three days"], ["buoys", "real buoys"]];
  // from: {at, t0, thing, still} when one comes from the dye and asks how sure this is.
  constructor(core, stage, handle, from = null) { Object.assign(this, { core, stage, handle, from, step: null, how: { ...PLAIN }, start: 0, h: 0, playing: false, turn: 0, t: 0, idle: 0, mine: null, pin: null, at: null }); }
  async begin() {
    const { core } = this; core.setScene({ current: true }, { fresh: true }); core.S.trail = 0.6; core.home(24, -28);
    this.stage.show({ step: "where", kind: MODEL, ask: "Where would the oil go?", say: "Fetching the coasts…", tool: [], facts: [], acts: [] });
    if (!core.src.ocean || !core.src.ref) throw new Error("It needs the currents and the reference wind, and they are not here.");
    const [shore] = await Promise.all([loadShore(), core.loadLayers(["reach"])]); if (this.over) return;
    this.shore = shore; this.force = new Forcing(core.src.ocean, core.src.ref); this.first = this.force.first; this.latest = this.force.last - HOURS - this.first;
    const n = core.mobile ? 700 : 1500; this.n = [n, core.mobile ? 260 : 400]; this.specks = new Dye(core.gl, { n }); this._glow(); this.ready = true;
    const { from } = this; if (from) { this.at = from.at; this.start = clamp(6 * Math.round((from.t0 - this.first) / 6), 0, this.latest); this.how = { ...PLAIN, thing: from.thing, still: !!from.still }; } this.go(from ? "drift" : "where");
  }
  // The sea from which land is within three days' reach: one speck per half degree, brighter where more paths touch land.
  _glow() {
    const l = this.core.layers?.get("reach"); if (!l) return; const { d, grid: g, scales } = l, pos = [], q = [];
    for (let r = 0; r < g.nlat; r++) for (let c = 0; c < g.nlon; c++) { const i = 2 * (r * g.nlon + c), x = d[i] === -32768 ? 0 : d[i] * scales[0]; if (x < 3) continue; const la = ((g.lat0 + r * g.dlat) * Math.PI) / 180, lo = ((g.lon0 + c * g.dlon) * Math.PI) / 180; if (Math.abs(la) > 1.2 && c % 3) continue; if (Math.abs(la) > 0.9 && c % 2) continue; pos.push(Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo)); q.push(Math.min(1, 0.12 + x / 80)); }
    this.glow = new Dye(this.core.gl); this.glow.show({ pos: new Float32Array(pos), q: new Float32Array(q), hours: 0, space: 46, ink: "reach" });
  }

  go(step) {
    if (!this.ready || this.over) return; const { core, stage } = this, was = this.step; this.step = step; this.idle = 0; this.turn++; this.playing = false; this.proof?.end(); this.proof = null; core.untilt();
    if (step === "where") {
      core.setScene({ surface: "none", current: true, wind: false }); core.S.trail = 0.6; core.S.t = this.first + this.start; core.jump(); if (was) core.home(core.cam.lat, core.cam.lon);
      stage.show({ step, kind: MODEL, ask: "Where would the oil go?", say: ["Bright release cells had more model paths touch land across eight January 2022 trials (0.5° grid, January winds only; not a risk map).", `${core.touch ? "Tap" : "Press"} any sea to let oil go there.`], facts: [], now: "",
        tool: [el("div", { class: "l-places" }, SEAS.map(([name, at, start]) => button(name, () => { this.start = start; this.release(at); })))], acts: [] });
    } else if (step === "drift") { core.setScene({ surface: "none", current: true, wind: false }); core.S.trail = 0.85; if (!this.at) [, this.at, this.start] = SEAS[0]; this._room(); this._near(); this._run(true); }
    else { this.proof = new Buoys(this); this.proof.begin(); }
  }
  // The coast on which things land: the fine one that is drawn, else the coarse one.
  async _coast() { const at = this.at, land = await this.core.coastAt(...at, this.shore.land); if (!this.over) this.land = land || this.shore.land; }
  get coastPlace() { return this.step === "drift" ? this.at : null; }
  _near() { const { core } = this, d = core.mobile ? 1.115 : 1.14; core.flyTo(...this.at, d, 1.8); }
  _wet(ll) { return !this._dry(...ll) && Number.isFinite(this.core.value("cspeed", ...ll, false) ?? 0); }
  _dry(lat, lon) { const { near } = this.core; return near?.holds(lat, lon) ? !!near.w.a[Math.floor(lat * 100 - near.w.r0) * near.w.n + Math.floor((((lon * 100 - near.w.c0) % 36000) + 36000) % 36000)] : this.shore.land(lat, lon); }
  release(ll) { if (!this._wet(ll)) { const s = this.core.stateOf(NaN, ...ll).text; this.stage.show({ now: this._dry(...ll) ? "That is land. Try the water." : `${s ? `${s[0].toUpperCase()}${s.slice(1)}. ` : ""}Try the open water.` }); return; } this.at = ll; this.pin = this.mine = null; if (this.step === "drift") this._run(true); else this.go("drift"); }

  // ---------------------------------------------------------------- the experiment
  _room() {
    const pick = (list, on, set) => list.map(([k, name]) => { const b = button(name, () => { set(k); this._changed(); }); b.on = () => on(k); return b; }), { how } = this;
    this.things = pick(Object.entries(NAMES), (k) => this.how.thing === k, (k) => { this.how = { ...this.how, thing: k }; });
    this.ifs = pick([["noWind", "no wind"], ["noCurrent", "no current"], ["still", "a sea held still"]], (k) => this.how[k], (k) => { this.how = { ...this.how, [k]: !this.how[k] }; if (this.how.noWind && this.how.noCurrent) this.how[k === "noWind" ? "noCurrent" : "noWind"] = false; });
    this.day = slider("Let go on", { min: 0, max: this.latest, step: 6, value: this.start, say: (x) => dateOf(this.first + x), set: (x) => { this.start = x; clearTimeout(this.wait); this.wait = setTimeout(() => this._changed(), 60); } });
    this.share = slider("Windage (range midpoint 2.5%)", { min: 0, max: 0.06, step: 0.0025, value: how.wind ?? 0.025, real: 0.025, say: (x) => (this.how.wind === null ? "1 to 4 %, usual for oil" : `${(100 * x).toFixed(2).replace(/\.?0+$/, "")} %`), set: (x) => { this.how = { ...this.how, wind: x, noWind: false }; this._changed(); } });
    this.chart = new Landfall((h) => { this.playing = false; this._stand(h); });
    this.stage.show({ step: "drift", kind: MODEL, ask: "Three days at sea", say: "", facts: [], now: "", acts: [["is this true?", () => this.go("buoys"), true]],
      tool: [el("div", { class: "seg", role: "group", "aria-label": "what is adrift" }, this.things), el("div", { class: "l-if" }, el("span", null, "What if there were"), el("div", { class: "l-picks" }, this.ifs)), this.chart.cv, this.day, this.share] }); this._marks();
  }
  _marks() { for (const b of [...this.things, ...this.ifs]) b.setAttribute("aria-pressed", `${b.on()}`); this.share.hidden = this.how.thing !== "oil" || this.how.noWind; }
  _settings() { return { ...this.how, t0: this.first + this.start }; }
  _changed() { this._marks(); this._run(!this.mine || this.h < 1); }
  // Work out what was set. again: from the first hour; otherwise the clock stays and the picture changes under it.
  async _run(again) {
    const { core } = this, turn = ++this.turn, how = this._settings(); const fresh = again;
    try { let said = false; await this.force.load(how.t0, how.t0 + HOURS, (x) => { if (turn !== this.turn || this.over || x > 0.98) return; said = true; this.stage.show({ now: `Fetching the sea of these days: ${Math.round(100 * x)} %` }); }, this.at); await this._coast(); if (turn !== this.turn || this.over) return; if (said) this.stage.show({ now: "" }); }
    catch (e) { console.warn(e); if (turn === this.turn && !this.over) this.stage.show({ now: "The currents of these days could not be loaded. Try again, or leave." }); return; }
    const films = this.force.films(...this.at, how.t0, how.t0 + HOURS); if (!films[0] || !films[1]) { this.stage.show({ now: "There is no data here. Try another sea." }); return; }
    this.films = films; this.mine = follow(this.at, films, how, this.shore, { n: this.n, land: this.land }); this.specks.show({ ...this.mine.specks(), ink: "yours" });
    if (!this.pin) this.pin = this.mine;
    if (this.mine.lost > 0.95 && this.mine.best.when.every((w) => w < 1)) { this.stage.show({ now: "The model has no water here. Try a little further out." }); }
    core.S.loop = null; if (fresh) { if (core.still) this._stand(HOURS); else { this._stand(0); this.playing = true; core.S.speed = 9; } } else this._stand(this.h || HOURS);
    this.told = null; this._told();
  }
  _stand(h) { this.h = h; this.core.S.t = (this.mine?.how.t0 ?? this.first + this.start) + h; this.core.jump(); this.told = null; }
  toggle() { if (this.proof) return this.proof.toggle?.(); if (this.step !== "drift" || !this.mine) return undefined; if (this.playing) this.playing = false; else { if (this.h >= HOURS - 0.5) this._stand(0); this.playing = true; this.core.S.speed = 9; } return undefined; }
  changed() { return this.pin && this.mine && this.pin !== this.mine && ["thing", "wind", "noWind", "noCurrent", "still", "t0"].some((k) => this.pin.how[k] !== this.mine.how[k]); }
  _told() {
    const m = this.mine; if (!m || this.step !== "drift") return; const end = this.h >= HOURS - 0.01, key = `${end}|${this.turn}`; if (key === this.told) return; this.told = key;
    const o = m.outline(HOURS), top = m.coasts[0], person = m.how.thing !== "oil", it = person ? NAMES[m.how.thing] : "the oil", p = m.path.at(-1), way = p ? ROSE[Math.round((((Math.atan2((((p[1] - this.at[1] + 540) % 360) - 180) * Math.cos((this.at[0] * Math.PI) / 180), p[0] - this.at[0]) * 180) / Math.PI + 360) % 360) / 45) % 8] : "";
    const ask = person ? `Model spread of ${n0(Math.round(m.wet(HOURS) / 100) * 100)} km² after three days` : top?.share >= 0.5 ? `Most paths reached ${short(top.name)}` : m.ashore >= 0.5 ? `Most paths reached land, including ${short(top.name)}` : m.ashore >= 0.05 ? `It may reach ${short(top.name)}` : m.ashore > 0 ? "Most paths stayed at sea" : "Still at sea after three days";
    const other = this.changed() && this.pin, b = other && other.path.at(-1), gap = b && p ? this.core.kmBetween(p, b) : 0;
    this.stage.show({ ask,
      say: [other ? `The thin line is how it was before your change. The middle now ends ${km(gap)} from there${Math.round(100 * m.ashore) === Math.round(100 * other.ashore) ? "" : `, and ${of100(m.ashore)} of 100 paths reach land, not ${of100(other.ashore)}`}.` : `The middle of ${it} moves ${km(m.moved)} ${way}. Drag the starting point, and the three days are worked out anew.`,
        "The dashed line encloses 90% of simulated positions. In a January check, it held 179 of 213 buoy endpoints. Oil, people and rafts have no calibration here."],
      facts: [...m.coasts.filter((c) => c.share >= 0.02).slice(0, 3).map((c) => [HIT, short(c.name), `${of100(c.share)} of 100, from hour ${c.first}`]), !m.ashore && [null, "paths that touch land", "none"], m.lost > 0.03 && [null, "left the data", `${Math.round(100 * m.lost)} %`]].filter(Boolean),
      acts: [["is this true?", () => this.go("buoys"), true], other && ["compare with this instead", () => { this.pin = this.mine; this.told = null; this._told(); }], other && ["as it was", () => { const { t0, ...h } = other.how; this.how = { ...h }; this.start = t0 - this.first; this.day.put(this.start); this.share.put(this.how.wind ?? 0.025); this._changed(); }]] });
  }

  // ---------------------------------------------------------------- hands
  _on(x, y, reach) { if (!this.at || this.step !== "drift") return false; for (const ll of [this.at, this.mine?.middle(this.h)]) { const p = ll && this.core.locate(...ll); if (p && Math.hypot(p[0] - x, p[1] - y) < reach) return true; } return false; }
  grip(x, y) { return this.proof ? !!this.proof.grip?.(x, y) : this._on(x, y, 20); }
  press(x, y, finger) {
    if (this.proof) return this.proof.press?.(x, y, finger) || null; if (!this.ready || !this._on(x, y, finger ? 36 : 20)) return null; let moved = false, was = this.at, films = this.films, home = this.at;
    return {
      move: (a, b) => {
        const ll = this.core.pickAt(a, b); if (!ll) return; if (!moved) { moved = true; this.turn++; this.playing = false; this.stage.show({ now: "" }); if (this.h < 6) this._stand(HOURS); }
        if (this._dry(...ll)) return; this.at = ll; this.pin = null; const how = this._settings();
        if (Math.abs(ll[0] - home[0]) > 2.5 || Math.abs(((ll[1] - home[1] + 540) % 360) - 180) * Math.cos((ll[0] * Math.PI) / 180) > 2.5) { try { films = this.force.films(...ll, how.t0, how.t0 + HOURS); home = ll; } catch { return; } }
        if (!films?.[0] || !films[1]) return; this.films = films; this.mine = follow(ll, films, how, this.shore, { n: this.core.mobile ? [260, 60] : [600, 120], land: this.land }); this.specks.show({ ...this.mine.specks(), ink: "yours" });       // a quick draft under the hand
      },
      end: () => { if (!moved) return; if (this.mine?.best.when.every((w) => w < 1)) this.at = was; this.pin = null; this._run(true); },
    };
  }
  tap(ll, x, y) { if (!this.ready || !ll) return true; if (this.proof) { this.proof.tap?.(ll, x, y); return true; } if (this.step === "drift" && this._on(x, y, 16)) this.toggle(); else this.release(ll); return true; }

  frame(dt) {
    this.t += dt; if (!this.ready) return; this.idle += dt; const { core } = this, S = core.S;
    if (this.proof) { this.proof.frame(dt); return; }
    if (this.step === "where") {
      if (S.playing) core.setPlaying(false); const ll = S.hover, r = ll && core.layers?.sample("reach", ...ll), text = !ll || !r ? "" : r[0] < 1 ? "Fewer than one in 100 model paths touched land here." : `From here ${of100(r[0] / 100)} of 100 paths touch land${r[1] ? `, half of those by hour ${Math.round(r[1])}` : ""}.`; if (!core.touch && text !== this.hint) { this.hint = text; this.stage.show({ now: text }); } return;
    }
    const m = this.mine; if (!m) { if (S.playing) core.setPlaying(false); return; } S.loop = [m.how.t0, m.how.t0 + HOURS + 4];
    if (this.playing) { if (!S.playing) core.setPlaying(true); this.h = S.t - m.how.t0; if (this.h >= HOURS) { this.playing = false; this._stand(HOURS); } } else { if (S.playing) core.setPlaying(false); S.t = m.how.t0 + this.h; }
    this._told(); this.chart.show(m, this.changed() ? this.pin : null, this.h, this.playing);
  }
  draw(view, scale, px) { if (!this.ready) return; if (this.proof) this.proof.draw?.(view, scale, px); else if (this.step === "where") this.glow?.draw(view, 0, scale, px); else if (this.mine) this.specks.draw(view, this.h, scale, px); }

  ink(pen) {
    if (!this.ready) return; if (this.proof) { this.proof.ink(pen); return; } const m = this.mine, { core } = this, { h } = this;
    if (this.step === "where") { const ll = core.touch ? null : core.S.hover; if (ll && !this._dry(...ll)) pen.dot(...ll, { r: 7, fill: null, ring: HUE.you, width: 1.6 }); return; }
    if (!m) return; const other = this.changed() ? this.pin : null;
    if (other) { if (h > 1) for (const l of other.between(h || 3).lines) pen.path(l, { color: PALE, width: 1.1 }); }
    if (h > 1) for (const l of m.between(h).lines) pen.path(l, { color: HUE.you, width: 1.5, dash: [6, 5] });
    const q = [0, 0.05].map((d) => core.locate(this.at[0] + d, this.at[1])), big = q[0] && q[1] ? clamp(0.55 * Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]), 1.4, 9) : 2;
    if (this.isles?.at !== this.at) this.isles = { at: this.at, list: this.playing || !this.isles || core.kmBetween(this.at, this.isles.from) > 150 ? this.shore.islets(...this.at, 4) : this.isles.list, from: this.at };
    if (!core.near?.holds(...this.at)) for (const ll of this.isles.list) pen.dot(...ll, { r: big * 0.8, fill: "#3a3f45" });
    for (const c of m.cells) { let k = 0; while (k < c.hours.length && c.hours[k] <= h) k++; if (k) pen.dot(...c.at, { r: big * (0.55 + 0.9 * Math.min(1, Math.sqrt(k / (0.02 * m.doubt.n)))), fill: HIT }); }
    const way = m.path.slice(0, Math.floor(h) + 1), here = m.middle(h); if (here) { pen.path([...way, here], { color: HUE.you, width: 1.4, fade: true }); }
    pen.dot(...this.at, { r: 6, fill: "#04060a", ring: HUE.you, width: 2 });
    let last = core.locate(...this.at);
    for (const d of [24, 48]) if (h > d + 2 && m.path[d]) { const p = pen.dot(...m.path[d], { r: 2.6, fill: HUE.you }), clear = p && last && Math.hypot(p[0] - last[0], p[1] - last[1]) > 34; if (clear) last = p; if (clear) pen.text(`${d} h`, p[0] + 7, p[1] - 9, { size: 12, color: "#f6c1dc" }); }
    const sea = h > 0.5 && m.afloat(h); if (sea) this._pushes(pen, sea, h); this._towns(pen, h);
  }
  // What carries it at this moment, at the middle: the current, and the wind's share.
  _pushes(pen, here, h) {
    const m = this.mine, t = m.how.still ? m.how.t0 : m.how.t0 + h, [cur, wind] = this.films, what = THINGS[m.how.thing], a = m.how.thing === "oil" && m.how.wind !== null ? m.how.wind : (what.along[0] + what.along[1]) / 2, p = this.core.locate(...here); if (!p) return;
    const { still } = this.core, even = (this.even ||= new Even()), read = (f, key) => { const v = around(f, t, here); return Number.isFinite(v[0]) ? even.to(key, v, still) : [0, 0]; }; let was = null;
    for (const [on, v, k, color, name] of [[!m.how.noCurrent, read(cur, "current"), 1, "#ffffff", "current"], [!m.how.noWind && a > 0, read(wind, "wind"), a, HUE.push, "wind"]]) { const s = Math.hypot(...v) * k; if (!on || !(s > 0.02)) continue; const l = clamp(170 * s, 14, 95), u = pen.heading(...here, v), tip = u && [u[0] * (l + 9), u[1] * (l + 9)];
      const near = was && tip && Math.abs(tip[0] - was[0]) < 62 && Math.abs(tip[1] - was[1]) < 16, [drop] = even.to("drop", [near ? (tip[1] >= was[1] ? 1 : -1) * 16 - (tip[1] - was[1]) : 0], still);      // wind and current the same way: the two words stand below each other
      pen.arrowAt(...here, v, l, { color, width: 2, label: name, size: 13, drop }); was = tip; }
  }
  _towns(pen, h) {
    const m = this.mine; if (!m.coasts.length) return; if (m !== this.townsOf) { this.townsOf = m; this.towns = []; for (const c of m.coasts.filter((x) => x.share >= 0.05).slice(0, 4)) { const t = this.shore.near(c.lat, c.lon, 45)[0]; if (t && !this.towns.some((x) => x.t === t)) this.towns.push({ t, first: c.first }); } }
    for (const { t, first } of this.towns) if (h >= first) { const p = pen.dot(t[1], t[2], { r: 2.2, fill: "#f3f6f7" }); if (p) pen.text(t[0], p[0] + 7, p[1], { size: 13, color: "#f3f6f7" }); }
  }
  end() { this.turn++; this.proof?.end(); clearTimeout(this.wait); this.specks?.clear(); this.glow?.clear(); this.core.S.loop = null; this.core.S.speed = 6; }
}
export { Outcome };
