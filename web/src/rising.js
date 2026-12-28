// The sea itself, in decades. First every tide gauge in the world with a long record, appearing in the year somebody began to read it; its
// bar is as long as the sea rises there in a year, or falls (PSMSL, web/data/shores/gauges.json). Then five towns, and a street in each
// (sea-level/). Only what was measured, and measured against the ground: where the ground rises faster than the sea, the sea falls.
import { fetchLimited } from "./chunk.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), num = (x, a, b) => typeof x === "number" && Number.isFinite(x) && x >= a && x <= b, txt = (x, n) => typeof x === "string" && !!x && x.length <= n;
export const TOWNS = [{ id: "norfolk", name: "Norfolk", at: [36.91, -76.29], off: [12, 5] }, { id: "new-orleans", name: "New Orleans", at: [29.97, -90.06], off: [-96, 0] }, { id: "miami", name: "Miami", at: [25.79, -80.16] }, { id: "honolulu", name: "Honolulu", at: [21.31, -157.86] }, { id: "new-york", name: "New York", at: [40.71, -73.99], off: [12, -5] }];
const FROM = 1850, TO = 2024, SECONDS = 9;

export function readGauges(d) {
  if (d?.format !== "pelagos-gauges" || d.version !== 1 || !txt(d.source, 300) || !Array.isArray(d.gauges) || !d.gauges.length || d.gauges.length > 3000) throw new Error("gauges.json: unknown format");
  return d.gauges.map((r) => { if (r.length !== 9 || !num(r[0], -90, 90) || !num(r[1], -180, 180) || !num(r[2], -60, 60) || !num(r[3], 0, 1) || !num(r[4], 1700, 2100) || !num(r[5], r[4], 2100) || !num(r[6], 1, 400) || !txt(r[7], 80) || !txt(r[8], 60)) throw new Error("gauges.json: a gauge"); return { at: [r[0], r[1]], mm: r[2], pm: r[3], from: r[4], to: r[5], name: r[7], land: r[8] }; });
}
// What a gauge says, in words. Closer to nothing than twice its standard error is "hardly".
export function saying(q) {
  const way = Math.abs(q.mm) < 2 * q.pm ? 0 : Math.sign(q.mm), cm = Math.round((Math.abs(q.mm) * (q.to - q.from)) / 10), pace = `${Math.abs(q.mm).toFixed(1)} mm a year`;
  return [way > 0 ? `The sea rises here by ${pace}: ${cm} cm from ${q.from} to ${q.to}.` : way < 0 ? `The sea falls here by ${pace}: ${cm} cm from ${q.from} to ${q.to}. Most likely the ground rises faster than the sea.` : `Since ${q.from} the sea has hardly changed here.`, way];
}

export class RisingStory {
  constructor(quiet) { Object.assign(this, { quiet, core: quiet.core, on: false, phase: "", year: FROM, wait: 0 }); }
  name = "sea";
  get credit() { return "Measured, no model. Tide gauges: Permanent Service for Mean Sea Level, trends relative to the ground. Not for planning."; }
  say(...a) { this.quiet.say(...a); }
  far(x) { return this.core.fitted * x; }

  async open() {
    const { core } = this; this.on = true; this.phase = "coming"; this.say("The sea itself.", "Fetching the tide gauges of the world."); core.setPlaying(false); core.setScene({}, { fresh: true }); core.flyTo(56, 16, this.far(0.86), core.still ? 0.01 : 1.6);
    try { const d = readGauges(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await fetchLimited("data/shores/gauges.json", 5e5)))); if (!this.on) return false; this.d = d; }
    catch (e) { console.warn(e); this.phase = "broken"; this.say("The gauges did not come.", "The streets are still there.", TOWNS.map((t) => [t.name, () => this.quiet.toTown(t)])); return false; }
    core.setGuest({ tap: (ll, x, y) => this.press(ll, x, y), frame: (dt) => this.step(dt) }); this.years(); return true;
  }
  close() { this.on = false; if (this.core.guest) this.core.setGuest(null); }

  // The first gauges stood in the Baltic; from there the view goes west as they are joined by others.
  years() { Object.assign(this, { phase: "years", year: FROM, wait: this.core.still ? 0 : 1.8 }); this.quiet.anchor = null; }
  step(dt) {
    if (!this.on || this.phase !== "years") return; if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0 && !this.core.cam.held) this.core.flyTo(40, -42, this.far(1), SECONDS); return; } const n = this.d.filter((q) => q.from <= this.year).length; this.year = Math.min(TO, this.year + (dt * (TO - FROM)) / (this.core.still ? 1 : SECONDS));
    this.quiet.clock(`${Math.floor(this.year)}`, "Somewhere people begin to read, day after day, how high the sea stands at a post.", [["to the end", () => { this.year = TO; }]], `${n} gauge${n === 1 ? "" : "s"}`); if (this.year >= TO) this.all();
  }
  all() {
    this.phase = "all"; this.quiet.anchor = null; const up = this.d.filter((q) => q.mm > 0).length, n = this.d.length;
    this.say("It is coming up.", `At ${up} of ${n} gauges the sea has risen. At ${n - up} it falls, mostly because the ground there rises faster: around the Baltic and in Alaska ice once pressed it down. Press a mark.`, [["stand in a street", () => this.towns(), true]], "A bar up: the sea rises, the longer the faster. A bar down: it falls. Straight lines through 30 years and more.");
  }
  towns() { const { core } = this; this.phase = "towns"; this.quiet.anchor = null; this.say("Five towns, five reasons.", "Choose one, and pull the sea up there.", TOWNS.map((t) => [t.name, () => this.go(t)])); core.flyTo(30, -108, this.far(core.mobile ? 1 : 0.92), core.still ? 0.01 : 2); }
  go(t) { this.phase = "going"; this.quiet.toTown(t); }

  press(ll, x, y) {
    if (!["all", "towns", "one"].includes(this.phase)) return true; const near = (list, d) => { let best = null; for (const q of list) { const p = this.core.locate(...q.at); if (!p) continue; const e = Math.hypot(p[0] - x, p[1] - y); if (e < d) { d = e; best = q; } } return best; };
    if (this.phase === "towns") { const t = near(TOWNS, 34); if (t) { this.go(t); return true; } } const q = near(this.d, 22); if (!q) { if (this.phase === "one") this.all(); return true; }
    this.phase = "one"; this.one = q; this.quiet.anchor = { at: q.at, rad: 10 }; this.say(`${q.name}, ${q.land}.`, saying(q)[0], [["all gauges", () => this.all()], ["stand in a street", () => this.towns(), true]], `A straight line through the record, give or take ${q.pm.toFixed(1)} mm a year.`); return true;
  }
  key(k) { if (k === "Escape") { this.quiet.leave(); return true; } return false; }

  ink(ink) {
    if (!this.d) return; const { core } = this, g = ink._on(), k = 6.5 * clamp(1.6 / (core.cam.dist - 0.6), 0.6, 2.4), dim = this.phase === "towns" || this.phase === "going"; g.setLineDash([]); g.lineCap = "butt"; g.globalAlpha = dim ? 0.4 : 1;
    const bars = [[], []]; for (const q of this.d) { if (q.from > this.year) break; const p = core.locate(...q.at); if (!p) continue; const age = this.phase === "years" ? clamp((this.year - q.from) / 14, 0, 1) : 1; bars[q.mm < 0 ? 1 : 0].push([p[0], p[1], q.mm * k * age]); }
    g.lineWidth = 2.2; g.strokeStyle = "rgba(255,255,255,0.92)"; g.beginPath(); for (const [x, y, h] of bars[0]) { g.moveTo(x, y); g.lineTo(x, y - Math.max(1.5, h)); } g.stroke(); g.strokeStyle = "rgba(150,166,176,0.95)"; g.beginPath(); for (const [x, y, h] of bars[1]) { g.moveTo(x, y); g.lineTo(x, y + Math.max(1.5, -h)); } g.stroke();
    g.globalAlpha = 1; if (this.phase === "one") ink.dot(...this.one.at, { r: 6, fill: null, ring: "#fff", width: 1.8 });
    if (dim) for (const t of TOWNS) { const p = core.locate(...t.at); if (!p) continue; g.fillStyle = "#04060a"; g.fillRect(p[0] - 6, p[1] - 6, 12, 12); g.fillStyle = "#fff"; g.fillRect(p[0] - 4, p[1] - 4, 8, 8); ink.text(t.name, p[0] + (t.off?.[0] ?? 12), p[1] + (t.off?.[1] ?? 0), { size: 15, color: "#fff" }); }
  }
}
