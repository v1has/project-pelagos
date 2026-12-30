// The sea itself, in decades. Every tide gauge in the world with a long record, on the Earth at night: a pillar begins in the year somebody
// began to read it and grows by what the sea has risen there since, or goes into the ground where it has fallen (PSMSL, web/data/shores/
// gauges.json). Only what was measured, and measured against the ground: where the ground rises faster than the sea, the sea falls.
import { fetchLimited } from "./chunk.js";
import { Pillars, Lights } from "./veils.js";
import { slab, SETTLED, LOST, OTHER, YEARLY, COVERED, thick } from "./ice.js";
import { room } from "./block.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), num = (x, a, b) => typeof x === "number" && Number.isFinite(x) && x >= a && x <= b, txt = (x, n) => typeof x === "string" && !!x && x.length <= n;
export const TOWNS = [{ id: "norfolk", name: "Norfolk", at: [36.91, -76.29], off: [12, 5] }, { id: "new-orleans", name: "New Orleans", at: [29.97, -90.06], off: [-96, 0] }, { id: "miami", name: "Miami", at: [25.79, -80.16] }, { id: "honolulu", name: "Honolulu", at: [21.31, -157.86] }, { id: "new-york", name: "New York", at: [40.71, -73.99], off: [12, -5] }];
const FROM = 1850, TO = 2024, SECONDS = 26, TALL = 0.00052;       // seconds for all the years; Earth radii for a millimetre

export function readGauges(d) {
  if (d?.format !== "pelagos-gauges" || d.version !== 1 || !txt(d.source, 300) || !Array.isArray(d.gauges) || !d.gauges.length || d.gauges.length > 3000) throw new Error("gauges.json: unknown format");
  return d.gauges.map((r) => { if (r.length !== 9 || !num(r[0], -90, 90) || !num(r[1], -180, 180) || !num(r[2], -60, 60) || !num(r[3], 0, 1) || !num(r[4], 1700, 2100) || !num(r[5], r[4], 2100) || !num(r[6], 1, 400) || !txt(r[7], 80) || !txt(r[8], 60)) throw new Error("gauges.json: a gauge"); return { at: [r[0], r[1]], mm: r[2], pm: r[3], from: r[4], to: r[5], name: r[7], land: r[8] }; });
}
// What a gauge says, in words. Closer to nothing than twice its standard error is "hardly".
export function saying(q) {
  const way = Math.abs(q.mm) < 2 * q.pm ? 0 : Math.sign(q.mm), cm = Math.round((Math.abs(q.mm) * (q.to - q.from)) / 10), pace = `${Math.abs(q.mm).toFixed(1)} mm a year`;
  return [way > 0 ? `The sea rises here by ${pace}: ${cm} cm from ${q.from} to ${q.to}.` : way < 0 ? `The sea falls here by ${pace}: ${cm} cm from ${q.from} to ${q.to}. Most likely the ground rises faster than the sea.` : `Since ${q.from} the sea has hardly changed here.`, way];
}

const FIRST = "A wave is gone in a day. This stays: how high the sea stands. Somewhere people begin to read it off a post, day after day.";
const NUMBER = ["", "", "", "", "four", "five", "six", "seven", "eight", "nine", "ten"];
export const iceWords = ["One year of that ice.", `What Greenland and Antarctica lose in a year, stood on Manhattan: ${YEARLY < Math.round(YEARLY) ? "almost" : "over"} ${NUMBER[Math.round(YEARLY)]} kilometres high. The tallest tower is buried after ${Math.round(COVERED)} days.`, [], `${LOST[0] + LOST[1]} billion tonnes, the mean since 2002: NASA. By other counts ${NUMBER[Math.round(thick(OTHER[0]))]} to ${NUMBER[Math.round(thick(OTHER[1]))]} kilometres.`];
export function warm() { return fetch("data/shores/gauges.json").then((r) => r.arrayBuffer()); }
// Years in a second. Across the open ocean, where nobody reads, they go faster.
export function pace(y) { const fast = (a, b) => clamp((y - a) / 4, 0, 1) * clamp((b - y) / 4, 0, 1); return ((TO - FROM) / SECONDS) * (1 + 0.9 * Math.max(fast(1909, 1932), fast(1957, 1974))); }
// Where one looks from while the years go by, low over the coasts where gauges are, high over the oceans between them, so that
// one coast is still in sight when the next one comes: [year, latitude, longitude, looking towards, lean, distance].
const WAY = [[1850, 55, 8, -62, 52, 0.62], [1888, 57, 21, -88, 55, 0.46], [1906, 54, 8, -90, 48, 0.62], [1922, 47, -34, -82, 30, 1.18], [1938, 40, -80, -70, 46, 0.72], [1950, 43, -104, -58, 42, 0.86], [1962, 52, -168, -88, 30, 1.18], [1974, 42, 158, -84, 36, 1.0], [1988, 35, 136, -30, 50, 0.6], [2004, 23, 117, 4, 42, 0.86], [2024, 34, 131, 6, 34, 1.02], [2050, 30, 134, 2, 18, 1.22]];

export class RisingStory {
  constructor(quiet) { Object.assign(this, { quiet, core: quiet.core, on: false, phase: "", year: FROM, night: 0 }); }
  name = "sea";
  get credit() { return this.phase === "ice" ? "Ice: NASA, GRACE and GRACE-FO, 2002 to 2025. Shores: DeltaDTM. The tower: CTBUH." : this.core.mobile ? "Measured, no model. Tide gauges: PSMSL, relative to the ground. Night lights: NASA. Not for planning." : "Measured, no model. Tide gauges: Permanent Service for Mean Sea Level, trends relative to the ground. Night lights: NASA. Not for planning."; }
  say(...a) { this.quiet.say(...a); }

  async open() {
    const { core } = this; this.on = true; this.phase = "coming"; this.hands = core.cam.hands; this.say("1850", FIRST); core.setPlaying(false); core.setScene({}, { fresh: true }); this.lights = new Lights(core.gl); this.lights.load(); this._fly(FROM, 2.6); const begun = performance.now();
    try { const d = readGauges(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await fetchLimited("data/shores/gauges.json", 5e5)))); if (!this.on) return false; this.d = d; this.pillars = new Pillars(core.gl, d.map((q) => ({ at: q.at, from: q.from, to: q.to, rate: q.mm }))); }
    catch (e) { console.warn(e); this.phase = "broken"; this.say("The gauges did not come.", "The records could not be loaded."); this.quiet.world.ready(4); return false; }
    core.setGuest({ tap: (ll, x, y) => this.press(ll, x, y), frame: (dt) => this.step(dt), draw: (view, scale, px) => this.draw(view, px), solo: () => this.phase === "ice" }); const wait = 2600 - (performance.now() - begun); if (wait > 0 && !core.still) await new Promise((ok) => setTimeout(ok, wait)); if (this.on) this.years(); return true;
  }
  close() { this.on = false; this.core.untilt(); this.pillars?.dispose(); this.lights?.dispose(); this.pillars = null; if (this.core.guest) this.core.setGuest(null); }
  _view(y) { let i = 1; while (i < WAY.length - 1 && WAY[i][0] < y) i++; const a = WAY[i - 1], b = WAY[i], x = clamp((y - a[0]) / (b[0] - a[0]), 0, 1), e = 0.5 * x + 0.5 * x * x * (3 - 2 * x), at = a.map((v, k) => v + (k === 2 || k === 3 ? ((b[k] - v + 540) % 360) - 180 : b[k] - v) * e); return [at[1], at[2], at[3], at[4], at[5] * (innerWidth < innerHeight ? 1.45 : 1)]; }
  _fly(y, seconds) { const [lat, lon, toward, lean, far] = this._view(y); this.core.travel([lat, ((((lon + 180) % 360) + 360) % 360) - 180], { look: { toward, lean, far }, seconds: this.core.still ? 0.01 : seconds }); }
  way() { return this.phase === "years" ? ["to today", () => { this.year = TO - 0.01; }] : null; }
  get progress() { return this.phase === "years" ? (0.98 * (this.year - FROM)) / (TO - FROM) : this.d ? 1 : 0; }
  seek(x) { if (!this.d) return; this.quiet.world.wait = null; this.years(FROM + clamp(x, 0, 0.98) * (TO - FROM)); }

  // The first gauges stood in the Baltic; from there the view goes west as they are joined by others.
  years(from = FROM) { Object.assign(this, { phase: "years", year: from, after: 0 }); this.quiet.anchor = null; this.pillars.choose(-1); if (!this.core.tilt) this._fly(from, 1.6); }
  step(dt) {
    if (!this.on) return; if (this.phase === "ice") { if (!this.quiet.paused) this.cold += dt; return; } this.night = Math.min(1, this.night + dt * 0.7); if (["years", "all"].includes(this.phase) && this.core.tilt?.x > 0.9) { if (this.phase === "all" && !this.quiet.paused && !this.core.still) this.after = Math.min(26, (this.after || 0) + 1.6 * dt); this.quiet.glide(this._view(this.year + (this.phase === "all" ? this.after : 0)), dt); } if (this.phase !== "years" || this.quiet.paused || !(this.core.tilt?.x > 0.9 || this.core.still || this.core.cam.hands !== this.hands)) return; this.year = Math.min(TO, this.year + dt * (this.core.still ? TO - FROM : pace(this.year))); const y = Math.floor(this.year), n = this.d.filter((q) => q.from <= y).length;
    this.quiet.clock(`${y}`, y < 1894 ? FIRST : y < 1940 ? "A pillar grows as the sea rises at that place." : y < 1984 ? "Where the ground itself rises, freed of old ice, the sea falls: those go down." : "More and more people read, on every coast.", [], `${n} gauge${n === 1 ? "" : "s"}`); if (this.year >= TO) this.all();
  }
  all() {
    this.phase = "all"; this.quiet.anchor = null; this.pillars.choose(-1); const up = this.d.filter((q) => q.mm > 0).length, n = this.d.length; this.quiet.world.ready(11, this.iced ? null : () => this.ice(), this.iced ? "" : "how much ice is that?");
    this.say("It is coming up.", `At ${up} of ${n} gauges the sea has risen, typically by a hand's length in a lifetime. We have warmed the Earth: water takes more room, ice runs off the land.`, [["stand in a street", () => this.towns()]], "Drawn some 3 000 000 times too tall. Press one.");
  }
  // How much ice that is: one year of it, as a block on an island one knows (ice.js). Shown once, and then the story goes on.
  ice() { const { core } = this; if (!core.still) core.melt(1.2); Object.assign(this, { phase: "ice", iced: true, cold: 0 }); this.quiet.anchor = null; this.say(...iceWords); this.quiet.world.ready(12); }
  towns() { const { core } = this; this.phase = "towns"; this.quiet.anchor = null; core.untilt(); this.quiet.world.ready(25); this.say("Five streets.", "Choose one, and pull the sea up there.", [...TOWNS.map((t) => [t.name, () => this.go(t)]), ["all gauges", () => { this._fly(TO, 2); this.all(); }]]); core.flyTo(30, -108, 1 + (core.fitted - 1) * (core.mobile ? 1 : 0.86), core.still ? 0.01 : 2); }
  go(t) { this.phase = "going"; this.quiet.toTown(t); }

  press(ll, x, y) {
    if (!this.d || !["all", "towns", "one", "years"].includes(this.phase)) return true; const near = (list, d, f) => { let best = null; for (const q of list) { const p = this.core.locate(...q.at); if (!p) continue; const e = f ? f(q, p) : Math.hypot(p[0] - x, p[1] - y); if (e < d) { d = e; best = q; } } return best; };
    if (this.phase === "towns") { const t = near(TOWNS, 34); if (t) { this.go(t); return true; } } const q = near(this.d, 26); if (!q) { if (this.phase === "one") { this.all(); return true; } return false; }
    this.quiet.point?.hide();
    this.phase = "one"; this.year = TO; this.one = q; this.quiet.world.ready(14); this.pillars.choose(this.d.indexOf(q)); this.quiet.anchor = { at: q.at, rad: 10 }; this.say(`${q.name}, ${q.land}.`, saying(q)[0], [["all gauges", () => this.all()]], `A straight line through the record, give or take ${q.pm.toFixed(1)} mm a year.`); return true;
  }
  key(k) { if (k === "Escape") { this.quiet.leave(); return true; } return false; }

  draw(view, px) { if (this.phase === "ice") return; const dim = ["towns", "going"].includes(this.phase) ? 0.35 : 1; this.lights?.draw(view, 0.55 * this.night); this.pillars?.draw(view, this.phase === "coming" ? FROM - 1 : this.year, { tall: TALL, wide: 5.2 * px * clamp(1.4 / (this.core.cam.dist - 0.4), 0.7, 1.6), show: dim }); }
  ink(ink) {
    if (this.phase === "ice") { const s = this.core.still ? 60 : this.cold; slab(ink, room(), Math.min(1, Math.max(0, (s - 3.2) / 8.6)), this.core.still ? SETTLED : s); return; }
    if (!["towns", "going"].includes(this.phase)) return; const { core } = this, g = ink._on(); g.setLineDash([]);
    for (const t of TOWNS) { const p = core.locate(...t.at); if (!p) continue; g.fillStyle = "#fff"; g.beginPath(); g.arc(p[0], p[1], 4, 0, 7); g.fill(); ink.text(t.name, p[0] + (t.off?.[0] ?? 12), p[1] + (t.off?.[1] ?? 0), { size: 15, color: "#fff" }); }
  }
}
