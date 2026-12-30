// The end of the story: how much do we really know about Earth? The view draws back until the whole Earth is in it, and it turns. First the lights
// of those who ask; then what was learned by looking from outside; then everything that this page has computed is taken away, and what stays
// are the places where somebody has measured; then the floor of the sea, which hardly anybody has seen; and one such place that changed something.
//
// What may be said, and from where: docs/experiments/journey-plan.md, E. White is measured. Everything follows from the second one is at.
import { fetchLimited } from "./chunk.js";
import { Motes, Lights } from "./veils.js";
import { warm as plastic } from "./plastic.js";
import { latLonToXyz, xyzToLatLon } from "./geo.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, D = Math.PI / 180, n0 = (x) => Math.round(x).toLocaleString("en-GB").replace(/,/g, "\u202f");
// scene: what of the page's own Earth is shown under it.
export const BEATS = [
  { id: "ask", sec: 9, scene: {} }, { id: "seen", sec: 11.5, scene: {} }, { id: "watched", sec: 13.8, scene: { surface: "height" } }, { id: "moves", sec: 13, scene: { current: true } },
  { id: "points", sec: 14.4, scene: {} }, { id: "deep", sec: 15.4, scene: { surface: "floor" } }, { id: "one", sec: 17.2, scene: {} },
];
export const BRISK = 1.15;      // how much faster than its own seconds it runs: whoever has come this far reads quickly
export const LONG = BEATS.reduce((a, b) => a + b.sec, 0), begins = (id) => { let s = 0; for (const b of BEATS) { if (b.id === id) return s; s += b.sec; } return LONG; };
export function at(s) { let from = 0; for (const b of BEATS) { if (s < from + b.sec || b === BEATS.at(-1)) return { b, since: s - from, x: clamp((s - from) / b.sec, 0, 1) }; from += b.sec; } }
export const HALLEY = [-75.6, -26.2], SQUARE = { at: [4, -134], km: 62 };      // 3 823 square kilometres are a square of 62 by 62
// [second, latitude, longitude, distance as a share of the whole Earth]. It turns the way it does: what is in the west comes into view.
const VIEW = [[0, 16, 82, 1.12], [10.7, 6, 58, 1.12], [14, -20, 42, 1], [22.1, -18, 32, 1], [36.2, 8, 2, 1], [49.1, 18, -28, 1], [65.8, 16, -112, 1], [75.3, 6, -140, 1], [81.3, -62, -112, 0.96], [98.9, -72, -84, 0.92]];
export function viewAt(s) { let i = 1; while (i < VIEW.length - 1 && VIEW[i][0] < s) i++; const a = VIEW[i - 1], b = VIEW[i], x = clamp((s - a[0]) / (b[0] - a[0]), 0, 1); return a.slice(1).map((v, k) => v + (b[k + 1] - v) * x); }
// Under a satellite that measures the height of the sea (Jason and its followers: 66 degrees, once round in 112 minutes): where it is after so many minutes.
export function track(min, lon0 = 12) { const u = (2 * Math.PI * min) / 112.4, i = 66 * D; return [Math.asin(Math.sin(i) * Math.sin(u)) / D, ((((lon0 + Math.atan2(Math.cos(i) * Math.sin(u), Math.cos(u)) / D - min / 4) + 540) % 360) + 360) % 360 - 180]; }

export function said(b, n = {}) {
  return {
    ask: ["How much do we really know about Earth?", "", ""],
    seen: ["7 December 1972.", "On the way to the Moon, people photograph the whole Earth. This is the side they saw.", "Apollo 17, some 29\u202f000 kilometres away."],
    watched: ["Since then it has been watched.", "Satellites measure how high the sea stands, almost everywhere. In some thirty years it has come up by ten centimetres.", "NASA, since 1993. The line: one such satellite in five hours."],
    moves: ["Most of what moved here was computed.", "A few measurements, and the laws of water, fill in the whole ocean. Now take away what was filled in.", "Currents: a HYCOM analysis."],
    points: ["These are the measurements.", [n.drift && `${n.drift} buoys adrift.`, n.wave && `${n0(n.wave)} readings of one great wave.`, n.gauges && `${n.gauges} tide gauges.`, n.nets && `${n0(n.nets)} squares where somebody pulled a net.`].filter(Boolean).join(" "), "Those of this story, drawn far too large. Satellites see the surface, and hardly anything beneath it."],
    deep: ["And beneath?", "Not a third of the sea floor has been mapped closely. All that anybody has ever seen of the deep floor would fit into this square.", "28.7 % (GEBCO, 2026). 3\u202f823 km\u00b2 (Bell and others, 2025). The rest is mostly inferred."],
    one: ["What a single point can do.", "At Halley people had measured the air since 1957. In 1985 they found its ozone going. Two years later the world agreed to cut back the gases that destroy it.", "The hole should be closed by about 2066. WMO."],
  }[b.id];
}

export class LastStory {
  constructor(quiet) { Object.assign(this, { quiet, core: quiet.core, on: false, phase: "", s: 0, told: "", lamps: 0, light: 0, n: {}, asked: 0, turn: 0 }); }
  name = "last";
  get credit() { return { ask: "Night lights: NASA Black Marble, 2016.", watched: "Colours: height of the sea, a HYCOM analysis that such satellites feed. Rise: NASA.", points: "NOAA drifters, buoys, flood marks and nets; PSMSL gauges.", deep: "Floor: ETOPO 2022 (NOAA)." }[at(this.s).b.id] ?? ""; }
  get progress() { return clamp(this.s / LONG, 0, 1); }

  async open() {
    const { core, quiet } = this; this.on = true; this.phase = "last"; core.setPlaying(false); core.setPicked(null); core.setScene({}, { fresh: true }); this.lamp = new Lights(core.gl); this.lamp.load(); quiet.say("", ""); this.places = [];
    core.setGuest({ tap: (ll, x, y) => this.press(ll, x, y), frame: (dt) => this.step(dt), draw: (view, scale, px) => this.draw(view, px) }); quiet.follow(() => this._view(), 5); core.loadLayers(["height", "ground"]);
    // Each list may fail for itself: then it is not counted, and not named.
    const get = (path, size) => fetchLimited(path, size).then((b) => JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(b))), [adrift, wave, gauges, nets] = (await Promise.allSettled([get("data/drifters.json", 2e6), get("data/shores/wave.json", 2e6), get("data/shores/gauges.json", 1e6), plastic()])).map((r) => r.value); if (!this.on) return false;
    const list = [], put = (rows, at, tell) => { for (const r of rows ?? []) list.push({ at: at(r), tell: () => tell(r) }); return rows?.length ?? 0; };
    this.n.drift = put(adrift?.drifters, (d) => d.observed.at(-1), () => ["A buoy adrift.", "It went where the water went, in January 2022, and called a satellite."]); this.n.wave = put(wave?.buoys, (b) => b.at, (b) => ["A gauge on the sea floor.", `${n0(b.depth)} metres down it felt the wave of 2011 pass above.`]) + put(wave?.coast, (c) => [c[0], c[1]], (c) => [`${c[4]}, ${c[5]}.`, `Somebody measured here how high the wave of 2011 had come: ${c[2]} metres.`]);
    this.n.gauges = put(gauges?.gauges, (g) => [g[0], g[1]], (g) => [`${g[7]}, ${g[8]}.`, `The height of the sea has been read here since ${g[4]}.`]); this.n.nets = put(nets?.nets.at, (q) => [q[0], q[1]], (q) => ["A net was pulled here.", `${n0(q[2])} ${q[2] > 1 ? "times" : "time"} on record, in a square some 200 kilometres wide.`]);
    this.places = list; this.motes = new Motes(core.gl, list.map((p, i) => ({ at: p.at, day: 0.7 * ((i * 0.618) % 1), size: i < this.n.drift + this.n.wave + this.n.gauges ? 1.1 : 0.72, ink: 0, light: 1 }))); this.told = ""; return true;
  }
  close() { const { core } = this; this.on = false; this.turn++; this.quiet.follow(null); this.motes?.dispose(); this.lamp?.dispose(); if (core.guest) core.setGuest(null); }
  enter() { this.seek(0); }
  seek(x) { this.core.melt(0.9); Object.assign(this, { s: clamp(x, 0, 0.99) * LONG, told: "", asked: 0, done: false }); this.quiet.anchor = null; this.quiet.world.wait = null; this.quiet.follow(() => this._view(), 1.6); }
  _view() { const { b } = at(this.s), [la, lo, k] = viewAt(this.core.still ? begins(b.id) + 0.6 * b.sec : this.s); return [la, lo, 1 + (this.core.fitted - 1) * k]; }

  step(dt) {
    if (!this.on) return; const { core, quiet } = this, { still } = core, run = !quiet.paused && dt > 0;
    if (this.asked > 0) { if (run) this.asked -= dt; if (this.asked <= 0) { this.told = ""; quiet.anchor = null; } } else if (run && !core.cam.fly?.old) this.s = Math.min(LONG, this.s + BRISK * dt);
    const { b, since } = at(this.s), k = still ? 1 : 1 - Math.exp(-dt * 1.6); this.lamps += ((b.id === "ask" ? 1 : 0) - this.lamps) * k; this.light += ((b.id === "points" ? 1 : 0) - this.light) * k;
    if (this.shows !== b.id) { if (this.shows && b.scene !== BEATS.find((q) => q.id === this.shows).scene) core.melt(1.6); this.shows = b.id; core.setScene(b.scene, { fresh: true }); core.setPlaying(!!b.scene.current && !quiet.paused); }
    if (this.asked > 0 || (b.id === "ask" && since < 2.2 && this.s < 5)) return; if (this.told !== b.id) { this.told = b.id; quiet.say(said(b, this.n)[0], said(b, this.n)[1], [], said(b, this.n)[2]); }
    if (this.s >= LONG && !this.done) { this.done = true; quiet.world.ready(1); }
  }
  // A place where somebody has measured, asked who it was.
  press(ll, x, y) {
    const { b } = at(this.s); if (b.id !== "points" || !this.places.length) return false; this.quiet.point?.hide(); let best = null, far = 26; for (const p of this.places) { const q = this.core.locate(...p.at); if (!q) continue; const e = Math.hypot(q[0] - x, q[1] - y); if (e < far) { far = e; best = p; } }
    this.asked = 7; if (!best) { this.quiet.say("Not here.", "None of the measurements of this story was made here."); this.quiet.anchor = ll ? { at: ll, rad: 9 } : null; return true; } this.quiet.anchor = { at: best.at, rad: 9 }; this.quiet.say(...best.tell()); return true;
  }
  key(k) { if (k === "Escape") { this.quiet.leave(); return true; } return false; }

  draw(view, px) {
    this.lamp.draw(view, 1.15 * this.lamps); if (!this.motes) return; const { b, since } = at(this.s), near = clamp(1.4 / (this.core.cam.dist - 0.6), 0.55, 1.5) * px;
    this.motes.draw(view, b.id === "points" ? since / 2 : 9, { size: 9 * near, show: this.light, flash: 2, calm: 0.9, inks: [[0.96, 0.98, 1]] });
  }
  ink(ink) {
    const { core } = this, { b, since, x } = at(this.s), g = ink._on();
    if (b.id === "watched") {      // three times round, and the Earth turns beneath it
      const show = ease(since / 1.2) * (1 - ease((x - 0.93) / 0.07)), far = 337 * (core.still ? 1 : ease(since / 11)), way = []; for (let m = 0; m <= far; m += 2) way.push(track(m)); way.push(track(far)); let leg = [way[0]]; g.globalAlpha = 0.85 * show;
      const draw = (w) => { if (w.length > 1) ink.path(w, { color: "#fff", width: 1.3, halo: false }); }; for (let i = 1; i < way.length; i++) { if (Math.abs(way[i][1] - way[i - 1][1]) > 180) { draw(leg); leg = []; } leg.push(way[i]); } draw(leg); ink.dot(...way.at(-1), { r: 4, fill: "#fff", ring: "#04060a", width: 1 }); g.globalAlpha = 1;
    }
    if (b.id === "deep") {
      const show = ease((since - 4) / 1.5) * (1 - ease((x - 0.95) / 0.05)), p = core.locate(...SQUARE.at); if (!p || show < 0.02) return; const h = SQUARE.km / 2 / 111.2, c = [[-h, -h], [-h, h], [h, h], [h, -h]].map(([a, o]) => core.locate(SQUARE.at[0] + a, SQUARE.at[1] + o / Math.cos(SQUARE.at[0] * D))); if (c.some((q) => !q)) return;
      g.globalAlpha = show; g.fillStyle = "#fff"; g.beginPath(); c.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); g.fill(); const r = 15 + 26 * (1 - show); g.strokeStyle = "rgba(255,255,255,0.8)"; g.lineWidth = 1.2; g.setLineDash([]); g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.stroke(); ink.text("62 by 62 kilometres", p[0] + r + 9, p[1], { size: 15, color: "#fff" }); g.globalAlpha = 1;
    }
    if (b.id === "one") { const show = ease((since - 1.5) / 1.5), q = core.still ? 0.4 : (since / 2.6) % 1; g.globalAlpha = show * (1 - q); ink.dot(...HALLEY, { r: 5 + 30 * q, fill: null, ring: "#fff", width: 1.5 }); g.globalAlpha = show; const p = ink.dot(...HALLEY, { r: 4, fill: "#fff" }); if (p) ink.text("Halley", p[0] + 12, p[1], { size: 16, color: "#fff" }); g.globalAlpha = 1; }
  }
}
