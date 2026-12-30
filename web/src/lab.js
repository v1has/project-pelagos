// Release lab: let go of a particle and watch what different futures do with it.
//
// Four modes, four different quantities, never mixed (pelagos/release.py, pelagos/drift.py):
//   afloat    something the wind pushes against the water it began in, and the land it reaches
//   ocean     separation of two model tracks: changing against frozen currents
//   wind      separation of forecast and reanalysis tracks
//   drifters  observed error: model tracks against real buoys
// Neighbour spread is sensitivity to the start position, not an uncertainty estimate.
import { latLonToXyz, fmtLat, fmtLon } from "./geo.js";
import { el, setChildren, chartFont } from "./ui.js";
import { TrackLayer } from "./tracks.js";
import { releaseTracks, fieldSource, ring, positionAt, separationAt, meanSpreadAt, distanceKm } from "./release.js";
import { loadDrifters } from "./drifters.js";
import { Lost, THING, TRY, LASTS, landSaid } from "./lab-afloat.js";

const HOURS = 72, NEIGHBOURS = 8;
// Checked for colour-vision separation on the dark background; every track is also labelled
// and the second one is dashed. White is always what the model is compared with.
const C = { evolving: "#1fa89d", frozen: "#d08a3a", forecast: "#8c86e6", truth: "#ece6d8", dim: "#6b7682" };
const rgba = (hex, a = 1) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a]; };
const km = (x) => (x === null || !Number.isFinite(x) ? "—" : `${x < 100 ? x.toFixed(1) : x.toFixed(0)} km`);

const MODES = {
  afloat: {
    label: "lost at sea", ask: "Does it stay with its water? Let something go. The wind pushes it, and beside it goes the water it began in.",
    a: { name: "what was let go", color: "#f2559b" }, b: { name: "its water", color: "#ff8f73", dashed: true },
    measure: "apart",
    note: "Computed, not a forecast: HYCOM currents, ERA5 wind, January 2022. The dashed line holds 90 of 100 computed ends. Against real buoys of that month it held 179 of 213; oil, people and rafts have no such check here. Oil also ages and mixes in: left out.",
  },
  ocean: {
    label: "water", ringKm: 10,
    ask: "Does it matter that the sea keeps changing? One particle rides the changing currents, the other the currents of its first hour.",
    a: { name: "changing currents", color: C.evolving }, b: { name: "frozen currents", color: C.frozen, dashed: true },
    measure: "separation",
    note: "Both tracks come from the model, so this is how much the changing ocean matters here, not an error. 0 m currents; no waves or wind slip.",
  },
  wind: {
    label: "wind", ringKm: 50,
    ask: "How far does a forecast lead astray? One particle rides the GraphCast forecast, the other the wind as ERA5 worked it out afterwards.",
    a: { name: "GraphCast forecast", color: C.forecast }, b: { name: "ERA5 reanalysis", color: C.truth, dashed: true },
    measure: "separation",
    note: "Tracers of the 10 m wind, not paths of air parcels. ERA5 is a reanalysis, not a direct observation.",
  },
  drifters: {
    label: "real buoys", ask: "Is the model right? Real drifting buoys against two model particles, all starting together and followed for ten days.",
    measure: "distance from the buoy",
  },
};
// Start points from the Two Drifts prototype (Sol), chosen there to show a range of separations.
const EXAMPLES = [["Gulf Stream", 36.14, -69.38], ["northern flank", 38.82, -65.18], ["recirculation", 34.76, -65.4]];

// "?lab=ocean&at=36.14,-69.38&t=2022-01-03T12" -> a release to repeat, or null. Link
// parameters are untrusted: anything outside these shapes is ignored.
export function parseLink(search) {
  const q = new URLSearchParams(search), mode = q.get("lab");
  if (!Object.hasOwn(MODES, mode ?? "")) return null;
  const out = { mode, at: null, tH: null };
  const at = /^(-?\d{1,2}(?:\.\d{1,4})?),(-?\d{1,3}(?:\.\d{1,4})?)$/.exec(q.get("at") ?? "");
  if (at && Math.abs(+at[1]) <= 90 && Math.abs(+at[2]) <= 180) out.at = [+at[1], +at[2]];
  const t = /^\d{4}-\d\d-\d\dT\d\d$/.test(q.get("t") ?? "") ? Date.parse(`${q.get("t")}:00:00Z`) / 3.6e6 : NaN;
  if (Number.isFinite(t)) out.tH = t;
  if (mode === "afloat" && Object.hasOwn(THING, q.get("thing") ?? "")) out.thing = q.get("thing");
  return out;
}

// One sentence for (error frozen − error changing): a winner is named only when the 95%
// interval excludes zero, as fixed in docs/experiments/drifters-plan.md.
export function verdict({ median, ci95: [lo, hi] }, other = "frozen currents") {
  const span = `(median gain ${median.toFixed(1)} km, 95% interval ${lo.toFixed(1)} to ${hi.toFixed(1)})`;
  if (lo > 0) return `Changing currents beat ${other} ${span}.`;
  if (hi < 0) return `Changing currents do worse than ${other} ${span}.`;
  return `Changing currents are not clearly better or worse than ${other} ${span}.`;
}

export class Lab {
  // ctx: {gl, src, S, cam, canvas, onChange}
  constructor(ctx) {
    Object.assign(this, ctx);
    this.active = false;
    this.px ??= 1;             // device pixels per unit of track width
    this.verb = matchMedia("(pointer: coarse)").matches ? "Tap" : "Click";
    this.thing = "oil"; this.still = false;      // what is let go, and whether the sea is held still under it
    this.mode = this.available("afloat") ? "afloat" : this.src.ocean ? "ocean" : "wind";
    this.box = document.getElementById("lab");
    this.run = null;           // {a, b, ring, t0, t1, lat, lon, progress, error}
    this.data = null;          // drifter file
    this.pick = null;          // selected drifter index
    this._build();
  }

  available(mode) {
    if (mode === "afloat") return !!(this.src.ocean && this.src.ref) && this.src.ocean.times.length > 1 && this.src.ref.times.length > 1;
    if (mode === "ocean") return !!this.src.ocean && this.src.ocean.times.length > 1;
    if (mode === "wind") return !!(this.src.pred && this.src.ref) && this.src.pred.times.length > 1;
    return true;
  }

  _build() {
    const $ = (id) => document.getElementById(id);
    this.openBtn = $("lab-open");
    this.openBtn.addEventListener("click", () => (this.active ? this.close() : this.open()));
    $("lab-close").addEventListener("click", () => this.close());
    this.tabs = Object.entries(MODES).map(([k, m]) => {
      const b = el("button", { "aria-pressed": "false" }, m.label);
      b.disabled = !this.available(k);
      b.addEventListener("click", () => this.setMode(k));
      return [k, b];
    });
    setChildren($("lab-modes"), this.tabs.map(([, b]) => b));
    this.ask = $("lab-ask"); this.body = $("lab-body"); this.chart = $("lab-chart"); this.note = $("lab-note"); this.eg = $("lab-examples");
    const scrub = (e) => {
      if (e.type === "pointermove" && !e.buttons) return;
      const w = this.window();
      if (!w) return;
      const r = this.chart.getBoundingClientRect();
      this.S.t = w[0] + (w[1] - w[0]) * Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      this.onChange("time");
    };
    this.chart.addEventListener("pointerdown", scrub);
    this.chart.addEventListener("pointermove", scrub);
    addEventListener("keydown", (e) => { if (e.key === "Escape" && this.active) this.close(); });
  }

  open(mode = this.mode, from = null) {
    if (!this.available(mode)) mode = Object.keys(MODES).find((k) => this.available(k));
    this.layer ||= new TrackLayer(this.gl);   // its shaders compile only when the lab is first opened
    this.active = true;
    this.box.hidden = false;
    this.openBtn.setAttribute("aria-expanded", "true");
    this.openBtn.textContent = "close lab";
    if (from && mode === "afloat") this.thing = Object.hasOwn(THING, from.thing) ? from.thing : "oil";
    this.setMode(mode);
    if (from && mode === "afloat") { this.still = !!from.still; this.S.t = from.t0; this.releaseAt(...from.at); }
  }

  close() {
    this.active = false;
    this._cancel(); this.lost?.clear();
    this.run = null; this.pick = null; this.S.loop = null;
    this.box.hidden = true;
    this.openBtn.setAttribute("aria-expanded", "false");
    this.openBtn.textContent = "release a particle";
    this._link({});
    this.onChange("close");
  }

  // Keep the address bar pointing at what is on screen, so a release can be shared.
  _link(params) {
    const u = new URL(location.href);
    for (const k of ["lab", "at", "t", "thing"]) { if (params[k]) u.searchParams.set(k, params[k]); else u.searchParams.delete(k); }
    history.replaceState(null, "", u.href.replaceAll("%2C", ",").replaceAll("%3A", ":").replace(/=(?=&|#|$)/g, ""));
  }

  openLink() {
    const l = parseLink(location.search);
    if (!l || !this.available(l.mode)) return;
    if (l.thing) this.thing = l.thing;
    this.open(l.mode);
    if (l.tH !== null) this.S.t = l.tH;
    if (l.at && l.mode !== "drifters") this.releaseAt(l.at[0], l.at[1]);
  }

  _cancel() { this.ctrl?.abort(); this.ctrl = null; }

  setMode(mode) {
    this._cancel(); this.lost?.clear(); this.still = false;
    this.mode = mode; this.run = null; this.pick = null; this.S.loop = null;
    for (const [k, b] of this.tabs) { b.classList.toggle("on", k === mode); b.setAttribute("aria-pressed", k === mode); }
    this.ask.textContent = MODES[mode].ask;
    this.note.textContent = MODES[mode].note || "";
    this._examples();
    if (mode === "drifters") this._openDrifters();
    this._geometry();
    this.onChange("mode");
    this.render();
  }

  _examples() {
    const items = [];
    if (this.mode === "afloat") {
      const things = Object.entries(THING).map(([k, name]) => { const b = el("button", { "aria-pressed": `${k === this.thing}` }, name); b.addEventListener("click", () => { this.thing = k; this._examples(); if (this.run) { this.S.t = this.run.t0; this.releaseAt(this.run.lat, this.run.lon); } else this.render(); }); return b; });
      const places = this.run ? [] : TRY.map(([name, lat, lon, h]) => { const b = el("button", null, name); b.addEventListener("click", () => { this.S.t = this.src.ocean.times[0] + h; this.releaseAt(lat, lon); }); return b; });
      setChildren(this.eg, el("div", null, el("span", { class: "dim" }, "let go "), things), places.length ? el("div", null, el("span", { class: "dim" }, "try "), places) : null); return;
    }
    if (this.mode === "ocean") {
      for (const [name, lat, lon] of EXAMPLES) {
        const b = el("button", null, name);
        b.addEventListener("click", () => { this.S.t = Date.parse("2022-01-03T12:00:00Z") / 3.6e6; this.releaseAt(lat, lon); });
        items.push(b);
      }
    }
    setChildren(this.eg, items.length ? [el("span", { class: "dim" }, "try "), items] : []);
  }

  // [t0, t1] the timeline loops over while a release is shown.
  window() {
    if (this.mode === "drifters") return this.data && this.pick !== null ? [this.data.t0, this.data.t1] : null;
    return this.run ? [this.run.t0, this.run.t1] : null;
  }

  // Globe click while the lab is open.
  click(lat, lon) {
    if (this.mode !== "drifters") return this.releaseAt(lat, lon);
    if (!this.data) return undefined;
    let best = null, d0 = 400;        // km; a click far from every buoy selects nothing
    this.data.drifters.forEach((d, i) => {
      const p = positionAt(d.observed, Math.min(Math.max(this.S.t, this.data.t0), this.data.t1));
      const x = p ? distanceKm(lat, lon, p[0], p[1]) : Infinity;
      if (x < d0) { d0 = x; best = i; }
    });
    if (best !== null) this.select(best);
    return undefined;
  }

  // Show the whole movement: fly to the start, then widen or tighten the view as the tracks
  // grow, unless the visitor has taken over since.
  _show(tracks, { first = false, least = 1.06 } = {}) {
    const points = tracks.flatMap((tr) => tr.map((p) => [p.lat, p.lon]));
    if (!points.length || (!first && this.hands !== this.cam.hands)) return;
    this.hands = this.cam.hands;
    this.cam.frame(points, this.share?.() ?? 0.6, { soft: !first, least });
  }

  // Something afloat: worked out at once for all three days, when the days are here.
  async _letGo(lat, lon) {
    const { src } = this, first = Math.max(src.ocean.times[0], src.ref.times[0]), last = Math.min(src.ocean.times.at(-1), src.ref.times.at(-1)), t0 = Math.max(first, Math.min(Math.round(this.S.t), last - LASTS)), t1 = Math.min(last, t0 + LASTS);
    const run = (this.run = { a: [], b: [], ring: [], t0, t1, lat, lon, done: 0, total: t1 - t0, part: 0, error: null }); this.S.t = t0; this.S.loop = [t0, t1];
    this._link({ lab: "afloat", at: `${lat.toFixed(2)},${lon.toFixed(2)}`, t: new Date(t0 * 3.6e6).toISOString().slice(0, 13), thing: this.thing }); this.onChange("release"); this._examples(); this._geometry(); this.render();
    this._show([[{ lat, lon }]], { first: true, least: 1.1 }); this.lost ||= new Lost(this);
    try {
      const o = await this.lost.go(lat, lon, t0, this.thing, this.still, (x) => { run.part = x; }); if (this.run !== run || !o) return;
      if (o.error) run.error = o.error; else { Object.assign(run, { a: o.a, b: o.b, m: o.m, done: run.total }); this._show([[{ lat, lon }], o.a, o.b, o.round], { least: 1.04 }); this.S.t = t0; this.onChange("release"); }
    } catch (e) { if (this.run !== run) return; console.warn(e); run.error = "The sea and the wind of these days could not be loaded. Try again."; }
    this._geometry(); this.render();
  }

  async releaseAt(lat, lon) {
    this._cancel();
    if (this.mode === "afloat") return this._letGo(lat, lon);
    const m = MODES[this.mode], ocean = this.mode === "ocean";
    const fa = ocean ? this.src.ocean : this.src.pred, fb = ocean ? this.src.ocean : this.src.ref;
    const first = Math.max(fa.times[0], fb.times[0]), last = Math.min(fa.times.at(-1), fb.times.at(-1));
    // Whole hours, and late enough in the data to follow for at least a day.
    const t0 = Math.max(first, Math.min(Math.round(this.S.t), last - Math.min(24, last - first))), t1 = Math.min(t0 + HOURS, last);
    const ctrl = (this.ctrl = new AbortController());
    const run = (this.run = { a: [], b: [], ring: [], t0, t1, lat, lon, done: 0, total: t1 - t0, error: null });
    this.S.t = t0; this.S.loop = [t0, t1];
    this._link({ lab: this.mode, at: `${lat.toFixed(2)},${lon.toFixed(2)}`, t: new Date(t0 * 3.6e6).toISOString().slice(0, 13) });
    this.onChange("release");
    const least = ocean ? 1.2 : 1.8;         // until the tracks are complete
    this._show([[{ lat, lon }]], { first: true, least });
    const grow = (k) => { if (k % 12 === 0 && k < run.total) this._show([[{ lat, lon }], run.a, run.b], { least }); };
    this.render();
    const here = () => this.run === run && !ctrl.signal.aborted;
    try {
      const A = releaseTracks(fieldSource(fa), [[lat, lon], ...ring(lat, lon, m.ringKm, NEIGHBOURS)], t0, t1, {
        signal: ctrl.signal,
        onHour: (tr, k) => { if (!here()) return; run.a = tr[0]; run.ring = tr.slice(1); run.done = k; if (k % 6 === 0 || k === run.total) this._geometry(); grow(k); },
      });
      const B = releaseTracks(fieldSource(fb), [[lat, lon]], t0, t1, {
        signal: ctrl.signal, frozen: ocean, onHour: (tr, k) => { if (here()) { run.b = tr[0]; if (k % 6 === 0) this._geometry(); } } });
      const [a, b] = await Promise.all([A, B]);
      if (!here()) return;
      run.a = a[0]; run.ring = a.slice(1); run.b = b[0]; run.done = run.total;
      if (run.a.length > 1) this._show([[{ lat, lon }], run.a, run.b]);     // on land there is nothing to go closer for
      if (!run.a.length) run.error = ocean ? "No current here: land, or outside the data." : "No wind data here.";
    } catch (e) {
      if (!here()) return;
      ctrl.abort();
      run.error = `The release stopped: ${e.message}`;
    }
    this._geometry();
    this.render();
  }

  async _openDrifters() {
    if (this.data) return;
    try {
      this.data = await loadDrifters("data/drifters.json");
    } catch (e) {
      this.dataError = e.message;
    }
    if (this.active && this.mode === "drifters") { this._geometry(); this.render(); this.onChange("mode"); }
  }

  select(i) {
    this.pick = i;
    const d = this.data.drifters[i];
    this.S.loop = [this.data.t0, this.data.t1];
    this.S.t = this.data.t0;
    this.onChange("release");
    this._show([d.observed, d.evolving, d.frozen], { first: true });
    this._geometry();
    this.render();
  }

  _line(points, color, width, dashed = false, alpha = 1) {
    return { points: points.map((p) => ({ tH: p.tH, xyz: latLonToXyz(p.lat, p.lon) })), color: rgba(color, alpha), width, dashed };
  }

  _geometry() {
    const out = [];
    if (this.active && this.mode === "drifters" && this.data) {
      this.data.drifters.forEach((d, i) => { if (i !== this.pick) out.push(this._line(d.observed, C.truth, 1, false, 0.5)); });
      if (this.pick !== null) {
        const d = this.data.drifters[this.pick];
        out.push(this._line(d.frozen, C.frozen, 2, true), this._line(d.evolving, C.evolving, 2.4), this._line(d.observed, C.truth, 2.4));
      }
    } else if (this.active && this.run) {
      const m = MODES[this.mode];
      for (const r of this.run.ring) out.push(this._line(r, m.a.color, 1, false, 0.4));
      out.push(this._line(this.run.b, m.b.color, 2.2, true), this._line(this.run.a, m.a.color, 2.6));
    }
    this.layer.setTracks(out);
  }

  ink(pen) { if (this.active && this.mode === "afloat" && this.run?.m) this.lost.ink(pen, this.S.t); }

  draw(view, width, height, scale, px = 1) {
    if (!this.active) return;
    if (this.mode === "afloat" && this.run?.m) this.lost.draw(view, this.S.t, scale, px);
    const marks = [], t = this.S.t;
    const add = (track, color, size, isRing = false, alpha = 1) => {
      const p = positionAt(track, t);
      if (p) marks.push({ xyz: latLonToXyz(p[0], p[1]), color: rgba(color, alpha), size, ring: isRing });
    };
    let t0 = 0;
    if (this.mode === "drifters" && this.data) {
      t0 = this.data.t0;
      this.data.drifters.forEach((d, i) => { if (i !== this.pick) add(d.observed, C.truth, 7, false, 0.75); });
      if (this.pick !== null) {
        const d = this.data.drifters[this.pick];
        add(d.frozen, C.frozen, 11); add(d.evolving, C.evolving, 11); add(d.observed, C.truth, 12);
      }
    } else if (this.run) {
      const m = MODES[this.mode];
      t0 = this.run.t0;
      marks.push({ xyz: latLonToXyz(this.run.lat, this.run.lon), color: rgba(C.truth, 0.9), size: 13, ring: true });
      for (const r of this.run.ring) add(r, m.a.color, 5, false, 0.7);
      add(this.run.b, m.b.color, 11); add(this.run.a, m.a.color, 11);
    }
    this.layer.setMarks(marks);
    this.layer.px = this.px;
    this.layer.draw(view, t, t0, width, height);
  }

  // ---------------------------------------------------------------- panel
  _row(name, value, color = null, dashed = false) {
    const sw = color ? el("i", { class: dashed ? "sw dash" : "sw", style: { "--c": color } }) : null;
    return [el("span", null, sw, name), el("span", null, value)];
  }

  render() {
    if (!this.active) return;
    const t = this.S.t, w = this.window();
    this.chart.hidden = !w || !!this.run?.error;
    this.box.classList.toggle("ran", !!w);        // phones then leave out the introduction
    if (this.mode === "drifters") return this._renderDrifters(t);
    const r = this.run, m = MODES[this.mode];
    if (!r) { setChildren(this.body, el("div", { class: "ask" }, this.mode === "afloat" ? `${this.verb} the sea, wherever you like.` : `${this.verb} the globe to release.`)); return undefined; }
    if (r.error) { setChildren(this.body, el("div", { class: "warn" }, r.error)); return undefined; }
    const lead = Math.max(0, Math.min(r.t1 - r.t0, t - r.t0));
    const ended = (tr) => (tr.length && r.done >= r.total && tr.at(-1).tH < r.t1 - 0.5 ? ` · stopped at +${Math.round(tr.at(-1).tH - r.t0)} h (land or edge of data)` : "");
    const it = this.mode === "afloat" && THING[this.thing], m_ = r.m;
    if (it && !m_) { setChildren(this.body, el("div", { class: "note" }, `fetching the sea and the wind of these days: ${Math.round(100 * r.part)} %`)); return undefined; }
    const rows = it ? [
      this._row("let go", `${fmtLat(r.lat)} ${fmtLon(r.lon)}`),
      this._row(it, `+${lead.toFixed(0)} h`, m.a.color),
      this._row(m.b.name, this.still ? "held still" : `+${lead.toFixed(0)} h`, m.b.color, true),
      this._row(m.measure, el("b", null, km(separationAt(r.a, r.b, t)))),
      this._row("reach land", landSaid(m_)),
    ] : [
      this._row("released", `${fmtLat(r.lat)} ${fmtLon(r.lon)}`),
      this._row(m.a.name, `+${lead.toFixed(0)} h${ended(r.a)}`, m.a.color),
      this._row(m.b.name, `+${lead.toFixed(0)} h${ended(r.b)}`, m.b.color, true),
      this._row(m.measure, el("b", null, km(separationAt(r.a, r.b, t)))),
      this._row("neighbours", `${m.ringKm} km away at release, now ${km(meanSpreadAt(r.a, r.ring, t))} on average`),
    ];
    setChildren(this.body, el("div", { class: "kv" }, rows),
      r.done < r.total ? el("div", { class: "note" }, `computing +${r.done} of ${r.total} h from the full-resolution field`) : null);
    const hours = Array.from({ length: r.total + 1 }, (_, k) => r.t0 + k);
    this._plot(w, [
      ...(it ? [] : [{ name: "neighbours", color: C.dim, dash: [2, 3], y: hours.map((h) => meanSpreadAt(r.a, r.ring, h)) }]),
      { name: m.measure, color: "#c9d1d9", dash: [], y: hours.map((h) => separationAt(r.a, r.b, h)) },
    ], hours);
    return undefined;
  }

  _renderDrifters(t) {
    const d = this.data;
    if (!d) { setChildren(this.body, el("div", { class: this.dataError ? "warn" : "ask" }, this.dataError ? `Buoy data unavailable: ${this.dataError}` : "loading buoys…")); return; }
    const s = d.summary.leads["72"];
    const depth = `Tracks use ${d.depth_m} m currents, the depth of the buoys' drogues; the moving background is the 0 m current.`;
    this.note.textContent = `All ${d.drifters.length} buoys, ${s.cases} three-day releases. Median distance from the buoy after 72 h: changing ${km(s.median_km.evolving)}, ` +
      `frozen ${km(s.median_km.frozen)}, staying put ${km(s.median_km.stay)}. ${verdict(s.frozen_minus_evolving_km)} ${verdict(s.stay_minus_evolving_km, "assuming the buoy stays put")} ${depth} NOAA Global Drifter Program, HYCOM.`;
    if (this.pick === null) { setChildren(this.body, el("div", { class: "ask" }, `${this.verb} a buoy.`)); return; }
    const b = d.drifters[this.pick];
    const stay = (h) => { const p = positionAt(b.observed, h), q = b.observed[0]; return p ? distanceKm(p[0], p[1], q.lat, q.lon) : null; };
    setChildren(this.body, el("div", { class: "kv" }, [
      this._row(`buoy ${b.id}`, `+${Math.max(0, t - d.t0).toFixed(0)} h`, C.truth),
      this._row("changing currents", el("b", null, km(separationAt(b.observed, b.evolving, t))), C.evolving),
      this._row("frozen currents", el("b", null, km(separationAt(b.observed, b.frozen, t))), C.frozen, true),
      this._row("staying put", km(stay(t))),
    ]), el("div", { class: "note" }, "Distances from the real buoy. One buoy proves little; the summary below uses all of them."));
    const hours = b.observed.map((p) => p.tH);
    this._plot([d.t0, d.t1], [
      { name: "staying put", color: C.dim, dash: [1, 3], y: hours.map(stay) },
      { name: "frozen", color: C.frozen, dash: [4, 3], y: hours.map((h) => separationAt(b.observed, b.frozen, h)) },
      { name: "changing", color: C.evolving, dash: [], y: hours.map((h) => separationAt(b.observed, b.evolving, h)) },
    ], hours);
  }

  _plot([t0, t1], series, hours) {
    const c = this.chart, dpr = devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
    if (!W) return;
    c.width = W * dpr; c.height = H * dpr;
    const { px, font } = chartFont(), g = c.getContext("2d"), top = px + 4, bottom = H - px - 4;
    g.scale(dpr, dpr); g.clearRect(0, 0, W, H);
    const max = Math.max(1, ...series.flatMap((s) => s.y.filter((v) => v !== null)));
    const x = (t) => 1 + ((t - t0) / (t1 - t0)) * (W - 2), y = (v) => bottom - (v / max) * (bottom - top);
    g.font = font;
    g.strokeStyle = "rgba(150,170,190,0.18)"; g.lineWidth = 1;
    for (const yy of [bottom + 0.5, top + 0.5]) { g.beginPath(); g.moveTo(0, yy); g.lineTo(W, yy); g.stroke(); }
    for (const s of series) {
      g.strokeStyle = s.color; g.setLineDash(s.dash); g.lineWidth = 1.5; g.beginPath();
      let pen = false;
      s.y.forEach((v, i) => { if (v === null) { pen = false; return; } if (pen) g.lineTo(x(hours[i]), y(v)); else g.moveTo(x(hours[i]), y(v)); pen = true; });
      g.stroke();
    }
    g.setLineDash([]);
    g.fillStyle = "#8a95a1";
    g.fillText(`${max < 10 ? max.toFixed(1) : max.toFixed(0)} km`, 2, top - 4);
    g.textAlign = "right"; g.fillText(`+${Math.round(t1 - t0)} h`, W - 2, H - 3); g.textAlign = "left"; g.fillText("release", 2, H - 3);
    // Names, right-aligned at the line ends, spread so they never overlap.
    const ends = series.map((s) => { let i = s.y.length - 1; while (i >= 0 && s.y[i] === null) i--; return i < 0 ? null : { s, yy: y(s.y[i]) }; }).filter(Boolean).sort((a, b) => a.yy - b.yy);
    g.textAlign = "right";
    g.strokeStyle = "#04060a"; g.lineWidth = 4; g.lineJoin = "round";   // knocks the line out behind a name
    let prev = top - 4;
    // Below a high line end and above a low one, clear of the line itself.
    for (const e of ends) { const yy = Math.max(prev + px + 1, Math.min(bottom - 3, e.yy + (e.yy < (top + bottom) / 2 ? px + 3 : -5))); g.strokeText(e.s.name, W - 2, yy); g.fillText(e.s.name, W - 2, yy); prev = yy; }
    g.textAlign = "left";
    g.strokeStyle = "rgba(243,246,247,0.9)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x(this.S.t), top); g.lineTo(x(this.S.t), bottom); g.stroke();
    c.setAttribute("aria-label", `${MODES[this.mode].measure} over ${Math.round(t1 - t0)} hours, up to ${max.toFixed(0)} km; values at the current time are listed above`);
  }
}
