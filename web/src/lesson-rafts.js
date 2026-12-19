// Which raft will be torn apart? One puts rafts of eight floats on the model's sea, says which will be
// drawn out furthest, and lets three days go by. Then the same three days again with a wider raft, or
// with the raft a little to one side: that small change is the whole point. The map of parting water
// comes last, when one has something to check it against.
//
// The floats are carried by the model's hourly-interpolated currents (release.js, the same integration as
// pelagos/release.py). They are no real floats, and the page says so.
import { el } from "./ui.js";
import { n0 } from "./stops.js";
import { hoursOf } from "./artifacts.js";
import { HUE, Widths, Around } from "./diagram.js";
import { slider } from "./stage.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), D = Math.PI / 180, LETTER = "ABCD", FLOATS = 8, MOST = 4;
const THREE = [[38, -68], [34.2, -62], [39, -60]], HOURS = 72;      // in the fastest water, in a still patch, beside a bend
const km = (x) => (x < 10 ? `${x.toFixed(1)} km` : `${n0(x)} km`);
const button = (text, fn, props = null) => { const b = el("button", props, text); b.addEventListener("click", fn); return b; };

export class Rafts {
  static STEPS = [["where", "the sea"], ["place", "your rafts"], ["float", "three days"], ["map", "the map"], ["hunt", "anywhere"]];
  constructor(core, stage, handle) { Object.assign(this, { core, stage, handle, step: null, rafts: [], wide: 20, bet: null, sel: 0, undo: [], log: [], best: 0, playing: false, at: 0, idle: 0, t: 0, turn: 0, goals: {} }); }
  async begin() {
    const { core } = this; this.release = await import("./release.js");
    core.setScene({ current: true }, { fresh: true }); core.flyTo(24, -52, core.fitted);
    this.stage.show({ step: "where", kind: "model", ask: "Does a raft stay a raft?", say: "Fetching the currents…", tool: [], facts: [], acts: [] });
    await core.loadLayers(["stretch"]); if (this.over) return;
    const w = core.layers?.entries?.find((l) => l.name === "stretch")?.valid.map(hoursOf);
    if (!w || !core.layers.get("stretch") || !core.src.ocean?.covers(w[0])) throw new Error("It needs the currents and the map of parting water, and they did not arrive.");
    this.win = w; this.at = w[0]; core.S.t = w[0]; core.jump(); this.ready = true; this.go("where");
  }

  go(step) {
    if (!this.ready || this.over) return;
    const { core, stage } = this, was = this.step, press = core.touch ? "Tap" : "Press"; this.step = step; this.idle = 0; this.hover = null;
    if (step !== "float") this._stand(step === "map" ? this.win[1] : this.win[0]);
    if (step === "where") {
      core.untilt(); core.setScene({ surface: "none", current: true }); core.S.trail = 1; core.flyTo(24, -52, core.fitted);
      stage.show({ step, kind: "model", ask: "Does a raft stay a raft?", say: ["Floats let go side by side may still lie side by side three days later. Or they may be strung out over hundreds of kilometres.", "The ring marks the sea off America where you can try it."], tool: [], facts: [], acts: [["go there", () => this.go("place"), true]] });
    } else if (step === "place") {
      core.setScene({ surface: "none", current: true }); core.S.trail = 0.75; if (!["place", "float", "map"].includes(was)) core.flyTo(36.5, -62, core.mobile ? 1.5 : 1.36);
      stage.show({ step, kind: "model", ask: "Which raft will be torn apart?", say: [`${press} the sea to put a raft there. It is a ring of ${FLOATS} floats. Drag a raft to move it.`] }); this._placing();
    } else if (step === "float") { if (!["place", "map"].includes(was)) core.flyTo(37.5, -62, core.mobile ? 1.5 : 1.36); core.setScene({ surface: "none", current: true }); core.S.trail = 0.6; if (!this.rafts.length) this.rafts = THREE.map((ll) => this._raft(ll)); this._floating(); this._run(); }
    else if (step === "map") this._map();
    else if (step === "hunt") {
      core.untilt(); core.setScene({ surface: "stretch", current: true }); core.S.trail = 0.35; core.flyTo(20, -48, Math.min(core.fitted, 2.5)); this.rafts = []; this.sel = 0; this.bet = null;
      const goals = [["torn", `Draw a raft out to more than ${km(this._goal())}.`], ["whole", "Find moving water where a raft stays whole."]]; this.list = el("ul", { class: "l-goals" }, goals.map(([id, t]) => { const n = el("li", null, t); n.dataset.id = id; n.classList.toggle("done", !!this.goals[id]); return n; }));
      this._chart(); stage.show({ step, kind: "model", ask: "Now anywhere on Earth", say: [`You have the map now: bright water pulls neighbours apart. ${press} any sea, and a raft drifts there for three days.`], tool: [this._size(), this.list, this.widths.cv], facts: [], acts: [["back to the globe", () => this.handle.leave(), true]] });
    }
  }
  _goal() { return (this.goal ||= Math.max(100, Math.round(this.best / 10) * 10)); }
  _stand(t) { this.playing = false; this.at = t; this.core.S.t = t; this.core.jump(); }

  // ---------------------------------------------------------------- rafts
  _raft(at) { const r = { at, tracks: null, end: null, name: "" }; r.ring = this.release.ring(...at, this.wide / 2, FLOATS); return r; }
  _wet(ll) { const v = this.core.value("cspeed", ...ll, false); return Number.isFinite(v); }
  _keep() { this.undo.push(this.rafts.map((r) => r.at)); if (this.undo.length > 20) this.undo.shift(); }
  _back() { const was = this.undo.pop(); if (!was) return; this.rafts = was.map((at) => this._raft(at)); this.bet = null; this.sel = 0; this._placing(); }
  _size() { return slider("Each raft is", { min: 10, max: 200, step: 10, value: this.wide, say: (x) => `${x} km across`, set: (x) => { this.wide = x; this.rafts = this.rafts.map((r) => this._raft(r.at)); if (this.step === "float") this._run(); else if (this.step === "hunt" && this.rafts.length) this._hunt(this.rafts[0].at); } }); }
  _placing() {
    const n = this.rafts.length, names = this.rafts.map((r, i) => { const b = button(`raft ${LETTER[i]}`, () => { this.bet = this.bet === i ? null : i; this._placing(); }, { "aria-pressed": `${this.bet === i}` }); b.style.setProperty("--c", HUE.rafts[i]); return b; });
    if (!this.sizer) this.sizer = this._size(); this.sizer.put(this.wide);
    this.stage.show({ tool: [this.sizer, n > 1 && el("div", { class: "l-bet" }, el("span", null, "Which one will be drawn out furthest?"), el("div", { class: "l-picks" }, names))].filter(Boolean), facts: [],
      acts: [n && ["let three days go by", () => this.go("float"), true], n < 3 && ["put three for me", () => { this._keep(); this.rafts = THREE.map((ll) => this._raft(ll)); this.bet = null; this._placing(); }, !n], this.undo.length && ["undo", () => this._back()]],
      now: n > 1 && this.bet !== null ? `You say raft ${LETTER[this.bet]}.` : n === 1 ? "One raft is out. Put another somewhere that looks different." : "" });
  }
  _put(ll) {
    if (!this._wet(ll)) { const s = this.core.stateOf(NaN, ...ll).text; this.stage.show({ now: s ? `${s[0].toUpperCase()}${s.slice(1)}. Try the water.` : "No water here. Try the sea." }); return; }
    if (this.rafts.length >= MOST) { this.stage.show({ now: "Four rafts are enough to watch. Drag one, or undo." }); return; }
    this._keep(); this.rafts.push(this._raft(ll)); this._placing();
  }

  // ---------------------------------------------------------------- three days
  // Work out the drift of the rafts that have none yet. true when it is this call that finished it.
  async _drift(list) {
    const todo = list.filter((r) => !r.tracks), turn = ++this.turn, { releaseTracks, fieldSource, positionAt, distanceKm } = this.release, [a, b] = this.win; let began = performance.now();
    if (todo.length) {
      const tracks = await releaseTracks(fieldSource(this.core.src.ocean), todo.flatMap((r) => r.ring), a, b, { dtS: 1800, onHour: (_, k) => { if (performance.now() - began < 7) return undefined; return new Promise((ok) => requestAnimationFrame(() => { began = performance.now(); if (turn === this.turn && !this.over) this.stage.show({ now: `Working out the drift: hour ${k} of ${HOURS}.` }); ok(); })); } });
      if (turn !== this.turn || this.over) return false;
      todo.forEach((r, i) => {
        r.tracks = tracks.slice(FLOATS * i, FLOATS * (i + 1));
        r.seen = (t) => r.tracks.map((tr) => positionAt(tr, t));            // null for a float that met land or left the data
        r.width = (t) => { const p = r.seen(t).filter(Boolean); let most = 0; for (let j = 0; j < p.length; j++) for (let k = 0; k < j; k++) most = Math.max(most, distanceKm(...p[j], ...p[k])); return { most, n: p.length, p }; };
        r.points = []; for (let h = 0; h <= b - a; h += 2) { const w = r.width(a + h); if (w.n < FLOATS) break; r.points.push([h, w.most]); }       // once floats are lost, the width means something else
        r.end = r.width(b); r.gone = r.end.p[0] ? distanceKm(...r.at, ...r.end.p[0]) : 0; r.rate = this.core.layers.sample("stretch", ...r.at)?.[0] ?? NaN;
      });
    }
    this.stage.show({ now: "" }); return turn === this.turn && !this.over;
  }
  _chart() {
    if (this.widths) return;
    this.widths = new Widths(); this.around = new Around(); this.widths.on((x) => { if (!this.rafts.some((r) => r.tracks)) return; this._stand(this.win[0] + x * HOURS); this._told(); });
  }
  _floating() {
    this._chart(); this.told = null;
    this.playB = button("pause", () => this.toggle()); if (!this.sizer) this.sizer = this._size(); this.sizer.put(this.wide);
    this.stage.show({ step: "float", kind: "model", ask: "Three days in the model's sea", say: [`Floats carried by the model's currents. Lead the line in the figure back and forth in time. ${this.core.touch ? "Tap" : "Press"} a raft to see how the water around it moves.`], tool: [this.widths.cv, el("div", { class: "l-pair" }, this.around.cv, el("div", null, this.sizer, this.playB))], facts: [], now: "" }); this._acts();
  }
  _acts() { this.stage.show({ acts: [["what does the map say?", () => this.go("map"), true], ["move the rafts", () => this.go("place")], this.undo.length && this.step === "float" && ["undo", () => { const was = this.undo.pop(); if (!was) return; this.rafts = was.map((at) => this._raft(at)); this._run(); this._acts(); }]] }); }
  async _run() {
    this._stand(this.win[0]); this.told = null; this.done = false;
    try { if (!(await this._drift(this.rafts)) || this.step !== "float") return; } catch (e) { console.warn(e); this.stage.show({ now: "The currents of these days could not be loaded. Try again, or leave." }); return; }
    if (this.core.still) this._stand(this.win[1]); else { this.playing = true; this.core.S.speed = 9; }
    this._told();
  }
  toggle() { if (!["float", "hunt"].includes(this.step) || !this.rafts.some((r) => r.tracks)) return; if (this.playing) this.playing = false; else { if (this.at >= this.win[1] - 0.5) { this.at = this.core.S.t = this.win[0]; this.core.jump(); } this.playing = true; this.core.S.speed = 9; } }
  _order() { return this.rafts.map((r, i) => ({ i, most: r.end?.most ?? 0, n: r.end?.n ?? 0, rate: r.rate, gone: r.gone })).filter((x) => x.n === FLOATS).sort((a, b) => b.most - a.most); }
  // What can be said once the three days are over.
  _told() {
    const ended = this.at >= this.win[1] - 0.5 && this.rafts.every((r) => r.end); if (ended === this.told) return; this.told = ended; if (!ended || this.step !== "float") return;
    this.done = true; const o = this._order(), w = o[0], lost = this.rafts.filter((r) => r.end.n < FLOATS).length; this.best = Math.max(this.best, w?.most || 0);
    if (!w) { this.stage.show({ ask: "They ran into land", now: "Floats that met land, or water the model does not have, stopped there. Put the rafts further out." }); return; }
    const calm = o.at(-1), bet = this.bet, tie = o.length > 1 && w.most - o[1].most < 0.05 * w.most ? o[1] : null, won = w.i === bet || tie?.i === bet, far = [...o].sort((a, b) => b.gone - a.gone)[0], name = tie ? `Rafts ${LETTER[w.i]} and ${LETTER[tie.i]}` : `Raft ${LETTER[w.i]}`;
    this.stage.show({ ask: o.length < 2 ? `${this.wide} km became ${km(w.most)}` : bet === null ? `${name} ${tie ? "are" : "is"} drawn out most` : won ? `${name}, as you said` : `${name}, not ${LETTER[bet]}`,
      say: [o.length > 1 ? `Raft ${LETTER[w.i]} is ${km(w.most)} long now, raft ${LETTER[calm.i]} ${km(calm.most)}. ${w.most < 1.5 * calm.most ? "They hardly differ." : far.i !== w.i && far.gone > 100 && far.most < 0.5 * w.most ? `Yet it was raft ${LETTER[far.i]} that travelled furthest, ${km(far.gone)}${far.i === calm.i ? "" : `, and it is only ${km(far.most)} across`}.` : "Both drifted through the same sea."}` : "A single raft tells little. Put another one beside it.",
        "A strong current carries a raft along whole. What tears it is a difference: fast water beside slow. Drag a raft a little to one side, or make the rafts wider, and the days run again."],
      now: lost ? `${lost} ${lost === 1 ? "raft" : "rafts"} lost floats to land or to the edge of the data, and ${lost === 1 ? "is" : "are"} not counted.` : "" }); this._acts();
  }

  // ---------------------------------------------------------------- the map of parting water
  rank(rate) { const d = this.core.distribution("stretch"); if (!d || !Number.isFinite(rate)) return null; const n = d.bins.length, at = ((rate - d.lo) / (d.hi - d.lo)) * n; let below = 0, all = 0; d.bins.forEach((v, i) => { all += v; below += v * clamp(at - i, 0, 1); }); return below / all; }
  async _map() {
    const { core, stage } = this; core.setScene({ surface: "stretch", current: true }); core.S.trail = 0.3; if (core.cam.dist > 1.8) core.flyTo(37.5, -62, core.mobile ? 1.5 : 1.36);
    stage.show({ step: "map", kind: "model", ask: "Could one have known?", say: "", tool: [], facts: [], acts: [["try it anywhere on Earth", () => this.go("hunt"), true]] });
    if (!this.rafts.length) this.rafts = THREE.map((ll) => this._raft(ll));
    try { if (!(await this._drift(this.rafts)) || this.step !== "map") return; } catch (e) { console.warn(e); stage.show({ now: "The currents of these days could not be loaded." }); return; }
    const o = this._order(), by = [...o].filter((x) => Number.isFinite(x.rate)).sort((a, b) => b.rate - a.rate), agree = by.length > 1 && by[0].i === o[0].i; this.best = Math.max(this.best, o[0]?.most || 0);
    const r = this.rank(by[0]?.rate);
    stage.show({ say: ["The colour is worked out from the same three days: how fast neighbours part, at every point of the sea. It is a derived map, not a forecast and not a measurement.",
      by.length < 2 ? "" : agree ? `It names the right one: raft ${LETTER[by[0].i]} started on the water that parts fastest.` : `It would have named raft ${LETTER[by[0].i]}, and raft ${LETTER[o[0].i]} went further. The map speaks of points, and a raft is ${this.wide} km wide. The bright threads are narrower than that.`,
      r === null ? "" : `Where raft ${LETTER[by[0].i]} began, water parts faster than in ${Math.round(100 * r)} % of the sea.`] });
    stage.fact(this.rafts.map((x, i) => [HUE.rafts[i], `raft ${LETTER[i]}`, `${x.end.n < FLOATS ? "lost floats" : `${this.wide} km → ${km(x.end.most)}`}, map ${Number.isFinite(x.rate) ? `× ${Math.exp(3 * x.rate).toFixed(1)}` : "no data"}`]));
  }

  // ---------------------------------------------------------------- anywhere
  async _hunt(ll) {
    if (!this._wet(ll)) { const s = this.core.stateOf(NaN, ...ll).text; this.stage.show({ now: s ? `${s[0].toUpperCase()}${s.slice(1)}. Try the water.` : "No water here." }); return; }
    const r = this._raft(ll); this.rafts = [r]; this.told = null; this._stand(this.win[0]);
    try { if (!(await this._drift([r])) || this.step !== "hunt") return; } catch (e) { console.warn(e); this.stage.show({ now: "The currents of these days could not be loaded." }); return; }
    if (this.core.still) { this._stand(this.win[1]); this._hunted(); } else { this.playing = true; this.core.S.speed = 18; }
  }
  _hunted() {
    const r = this.rafts[0]; if (this.told || !r?.end) return; this.told = true;
    const m = r.end.most, rank = this.rank(r.rate), v = this.core.value("cspeed", ...r.at, false), p = this.release.positionAt(r.tracks[0], this.win[1]), gone = p ? this.core.kmBetween(r.ring[0], p) : 0, part = rank === null ? "" : ` Water there parts faster than in ${Math.round(100 * rank)} % of the sea.`;
    if (r.end.n < FLOATS) { this.stage.show({ now: `${FLOATS - r.end.n} of ${FLOATS} floats met land or left the data.` }); return; }
    const torn = m > this._goal(), whole = m < 1.5 * this.wide && gone > 60, record = m > this.best; this.best = Math.max(this.best, m);
    for (const [id, ok] of [["torn", torn], ["whole", whole]]) if (ok && !this.goals[id]) { this.goals[id] = true; [...this.list.children].find((n) => n.dataset.id === id)?.classList.add("done"); }
    this.log = [[HUE.rafts[0], `${Math.abs(r.at[0]).toFixed(0)}°${r.at[0] < 0 ? "S" : "N"} ${Math.abs(r.at[1]).toFixed(0)}°${r.at[1] < 0 ? "W" : "E"}`, `${this.wide} → ${km(m)}`], ...this.log].slice(0, 4); this.stage.fact(this.log);
    this.stage.show({ now: whole ? `It moved ${km(gone)} and stayed a raft.${part}` : record ? `${km(m)}: your longest so far.${part}` : m < 1.5 * this.wide ? `${km(m)}. It hardly changed${v < 0.1 ? ", but the water hardly moves here" : ""}.${part}` : `${km(m)}.${part}` });
  }

  // ---------------------------------------------------------------- hands
  _places() { return this.rafts.map((r) => { if (!r.tracks) return r.at; const p = r.seen(this.core.S.t).filter(Boolean); return p.length ? p[0] : r.at; }); }
  _under(x, y, reach) {                      // index of the raft under a finger: any of its floats, or where it started
    let best = -1, d = reach;
    this.rafts.forEach((r, i) => { for (const ll of [r.at, ...(r.tracks ? r.seen(this.core.S.t) : r.ring)]) { const p = ll && this.core.locate(...ll), l = p ? Math.hypot(p[0] - x, p[1] - y) : 1e9; if (l < d) { d = l; best = i; } } });
    return best;
  }
  press(x, y, finger) {
    if (!this.ready || !["place", "float", "hunt"].includes(this.step)) return null;
    const i = this._under(x, y, finger ? 34 : 18); if (i < 0) return null;
    const was = this.rafts[i].at; let moved = false;
    return {
      move: (a, b) => { const ll = this.core.pickAt(a, b); if (!ll) return; if (!moved) { moved = true; this._keep(); this.turn++; this._stand(this.win[0]); } if (this._wet(ll)) { this.rafts[i] = this._raft(ll); this.lost = false; } else this.lost = true; },
      end: () => { if (!moved) { this._chosen(i); return; } if (this.lost) { this.lost = false; this.stage.show({ now: "That is land, or water without data. The raft stays at the last place in the water." }); } if (this.step === "place") this._placing(); else if (this.step === "float") { this._run(); this._acts(); } else this._hunt(this.rafts[i]?.at || was); },
    };
  }
  _chosen(i) { this.sel = i; if (this.step === "place" && this.rafts.length > 1) { this.bet = i; this._placing(); } }
  grip(x, y) { return ["place", "float", "hunt"].includes(this.step) && this._under(x, y, 18) >= 0; }
  tap(ll, x, y) {
    if (!this.ready || !ll) return true;
    if (this.step === "where") this.go("place"); else if (this.step === "place") this._put(ll); else if (this.step === "hunt") this._hunt(ll);
    else if (this.step === "float") { const i = this._under(x, y, 40); if (i >= 0) this.sel = i; else this.stage.show({ now: "The rafts are adrift. Drag one to start it elsewhere, or choose “move the rafts” to put another." }); }
    return true;
  }

  frame(dt) {
    this.t += dt; if (!this.ready) return; this.idle += dt; const { core } = this, S = core.S;
    S.loop = [this.win[0], this.win[1] + 4];             // this experiment keeps the clock; nothing else may run it on
    if (this.playing) { if (!S.playing) core.setPlaying(true); this.at = S.t; if (S.t >= this.win[1]) { this._stand(this.win[1]); if (this.step === "hunt") this._hunted(); else this._told(); } }
    else { if (S.playing) core.setPlaying(false); S.t = this.at; }
    if (["float", "hunt"].includes(this.step)) {
      const h = this.at - this.win[0], lines = this.rafts.map((r, i) => r.points && { color: HUE.rafts[i], points: r.points, name: this.rafts.length > 1 ? LETTER[i] : "" }).filter(Boolean), key = `${h.toFixed(2)}|${this.turn}|${lines.length}|${this.sel}`;
      if (key !== this.drew) {
        this.drew = key; this.widths.show(lines, h); const r = this.rafts[this.sel] || this.rafts[0];
        if (this.step === "float") { this.around.show(r?.tracks ? this._relative(r, this.sel) : null); this.stage.fact(this.rafts.map((x, i) => { const w = x.tracks && x.width(this.at); return [HUE.rafts[i], `raft ${LETTER[i]}${i === this.bet ? ", your choice" : ""}`, !w ? "…" : w.n < FLOATS ? `${FLOATS - w.n} floats lost` : km(w.most)]; })); }
      }
      if (this.playB) { const t = this.playing ? "pause" : this.at >= this.win[1] - 0.5 ? "run again" : "go on"; if (this.playB.textContent !== t) this.playB.textContent = t; }
    }
  }
  // Speeds of the floats over the surrounding two hours, with their common drift taken away.
  _relative(r, i) {
    const t = clamp(this.at, this.win[0] + 1, this.win[1] - 1), a = r.seen(t - 1), b = r.seen(t + 1), m = r.seen(t); if ([...a, ...b, ...m].some((p) => !p)) return null;
    const c = [m.reduce((s, p) => s + p[0], 0) / FLOATS, m[0][1]], k = 111.2 * Math.cos(c[0] * D), dl = (x) => ((x + 540) % 360) - 180, xy = m.map((p) => [dl(p[1] - c[1]) * k, (p[0] - c[0]) * 111.2]), mid = [0, 1].map((j) => xy.reduce((s, p) => s + p[j], 0) / FLOATS);
    const v = a.map((p, j) => [(dl(b[j][1] - p[1]) * k) / 7.2, ((b[j][0] - p[0]) * 111.2) / 7.2]), mean = [0, 1].map((j) => v.reduce((s, p) => s + p[j], 0) / FLOATS);          // km in two hours → m/s
    return { color: HUE.rafts[i], ring: xy.map((p) => [p[0] - mid[0], p[1] - mid[1]]), rel: v.map((p) => [p[0] - mean[0], p[1] - mean[1]]) };
  }
  ink(pen) {
    if (!this.ready) return; const t = this.core.S.t, wave = (this.t / 1.6) % 1;
    if (this.step === "where") { const p = this.core.locate(36.5, -62); if (p) { pen.dot(36.5, -62, { r: 26, fill: null, ring: "#f4efe4", width: 1.5 }); pen.dot(36.5, -62, { r: 26 + 20 * wave, fill: null, ring: `rgba(244,239,228,${0.6 * (1 - wave)})` }); } return; }
    if (this.step === "place" && !this.rafts.length && this.idle > 1.2) { const i = Math.floor(this.idle / 1.6) % 3; pen.path([...(this.ghosts ||= THREE.map((ll) => this.release.ring(...ll, 22, 24)))[i], this.ghosts[i][0]], { color: `rgba(255,178,138,${0.75 * (1 - wave)})`, width: 1.6, dash: [4, 4] }); }        // where one could press
    this.rafts.forEach((r, i) => {
      const c = HUE.rafts[i], name = this.rafts.length > 1 ? LETTER[i] : "";
      if (!r.tracks) {
        pen.path([...r.ring, r.ring[0]], { color: c, width: 1.4, dash: [2, 3] }); r.ring.forEach((p) => pen.dot(...p, { r: 2.8, fill: c, ring: "#0a0f16", width: 1 }));
        const p = this.core.locate(...r.at); if (p) { if (this.bet === i) pen.dot(...r.at, { r: 22, fill: null, ring: c, width: 2 }); pen.text(name, p[0] + 15, p[1] - 15, { face: "voice", size: 17, color: c }); } return;
      }
      const now = r.width(t); if (!now.n) return; pen.dot(...r.at, { r: 3.5, fill: null, ring: c, width: 1.2 });
      for (const tr of r.tracks) pen.path(tr.filter((q) => q.tH <= t).map((q) => [q.lat, q.lon]), { color: c, width: 0.9, fade: true });
      if (now.n === FLOATS) pen.path([...now.p, now.p[0]], { color: c, width: i === this.sel && this.rafts.length > 1 ? 1.8 : 1, dash: [2, 3] });
      now.p.forEach((p) => pen.dot(...p, { r: 3.2, fill: c, ring: "#0a0f16", width: 1 }));
      const m = this.core.locate(...now.p[0]); if (m) pen.text(`${name} ${km(now.most)}`.trim(), m[0] + 13, m[1] - 16, { color: c, face: "voice", size: 15 });
    });
  }
  end() { this.turn++; this.core.S.loop = null; this.core.S.speed = 6; }
}
