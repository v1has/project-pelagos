// Oil, in days. First what happened: the Gulf of Mexico in the summer of 2010, day by day, only from records. Oil as satellites saw it, shore on
// which people found it, waters closed to fishing, and every bird, turtle and dolphin that somebody found, each on its day and place
// (web/data/events/dwh-2010, web/data/shores/life.json). Then the question that remains: where would it go, from here, within 72 hours?
// Between the two stands what becomes of oil, and how well anybody knows it (fate.js; docs/experiments/fate-plan.md).
// The 72 hours are an experiment in the sea of January 2022, in the visitor's magenta, and it is asked fifteen times, because one answer is luck.
//
// What it may say was fixed beforehand: docs/experiments/arrivals-plan.md, O and L. "Found" never means "killed by oil". A coast that the
// specks touch is not a forecast, and over nine real spills this model came no closer than saying "it stays where it is" (arrivals-results.md).
import { letters } from "./hand.js";
import { block, OIL as OIL_ALL } from "./weigh.js";
import { el } from "./ui.js";
import { km } from "./parts.js";
import { fetchLimited } from "./chunk.js";
import { loadEvent } from "./event-data.js";
import { INK, dayOf, seenAt } from "./event-draw.js";
import { Outlines, Motes } from "./veils.js";
import { drift, disc, THINGS, DOUBT, ASHORE, LEFT } from "./drift-engine.js";
import { Forcing } from "./drift-data.js";
import { loadShore } from "./shore.js";
import { Dye } from "./dye.js";
import { Fate, readFate, NEXT, BELOW, LEAD } from "./fate.js";
import { angleBetween, latLonToXyz, xyzToLatLon, EARTH_RADIUS_M } from "./geo.js";

const R_KM = EARTH_RADIUS_M / 1000, D = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), MINE = "#f2559b", num = (x, a, b) => typeof x === "number" && Number.isFinite(x) && x >= a && x <= b, txt = (x, n) => typeof x === "string" && x.length <= n;
export const HOURS = 72, STARTS = 15, EVERY = 12, WIDE = 5;                     // hours followed; how many starts, how far apart; km across at first
const DAY0 = Date.UTC(2010, 3, 20) / 3.6e6, END = 108, OIL = INK.found, n0 = (x) => Math.round(x).toLocaleString("en-GB").replace(/,/g, "\u202f");
const KIND = ["birds", "turtles", "dolphins and whales"], BOX = [24.5, 31, -98, -81];
// The summer, told in beats: how many seconds, up to which day, from where one looks (latitude, longitude, height), and which of the four
// records stands in front: oil on the water, waters closed, shore, animals. One at a time; the others step back. Everything on the screen
// follows from the second one is at, so it can be halted, run again, and entered anywhere.
export const BEATS = [
  { id: "rig", sec: 9.5, to: 0, view: [28.1, -88.6, 0.2], light: [0, 0, 0, 0] },
  { id: "well", sec: 7, to: 12, view: [28.65, -88.4, 0.13], light: [1, 0, 0, 0] },
  { id: "oil", sec: 18, rush: 0.6, to: 34, view: [28.1, -88.1, 0.21], light: [1, 0, 0.12, 0] },
  { id: "shut", sec: 11.6, to: 45, view: [27.2, -87.6, 0.29], light: [0.6, 1, 0.12, 0] },
  { id: "shore", sec: 12, to: 62, view: [29.45, -89.6, 0.1], light: [0.5, 0, 1, 0] },
  { id: "life", sec: 14, to: 86, view: [29.75, -88.4, 0.14], light: [0.3, 0, 0.35, 1] },
  { id: "end", sec: 11.5, to: 112, view: [28.4, -88.9, 0.22], light: [0.9, 0.25, 0.6, 0.55] },
];
export const LONG = BEATS.reduce((a, b) => a + b.sec, 0);
export function beatAt(s) { let i = 0, a = 0; while (i < BEATS.length - 1 && s >= a + BEATS[i].sec) a += BEATS[i++].sec; const b = BEATS[i], x = clamp((s - a) / b.sec, 0, 1), from = i ? BEATS[i - 1].to : -3; return { i, b, x, day: from + (b.to - from) * x * (1 + (b.rush || 0) * (1 - x)) }; }

export function readLife(d) {
  const bad = (m) => { throw new Error(`life.json: ${m}`); }, r = d?.found?.rows; if (d?.format !== "pelagos-life" || d.version !== 1 || !Array.isArray(d.names) || d.names.length > 1000 || !d.names.every((x) => txt(x, 80)) || !Array.isArray(r) || r.length > 20000) bad("unknown format");
  if (!r.every((x) => x.length === 7 && num(x[0], 0, 800) && num(x[1], -90000, 90000) && num(x[2], -180000, 180000) && [0, 1, 2].includes(x[3]) && d.names[x[4]] !== undefined && [-1, 0, 1].includes(x[5]) && [-1, 0, 1].includes(x[6]))) bad("a record");
  if (!Array.isArray(d.shut) || d.shut.length > 200 || !d.shut.every((s) => num(s.day, 0, 800) && Array.isArray(s.rings) && s.rings.every((q) => q.length < 2000 && q.every((p) => num(p[0], -90, 90) && num(p[1], -180, 180))))) bad("a closure");
  return { found: r.map((x) => ({ day: x[0], at: [x[1] / 1000, x[2] / 1000], kind: x[3], name: d.names[x[4]], oil: x[5], alive: x[6] })).sort((a, b) => a.day - b.day), shut: d.shut, counts: d.counts };
}
export function readPast(d) { if (d?.format !== "pelagos-past" || d.version !== 1 || !Array.isArray(d.spills) || d.spills.length > 100 || !d.spills.every((s) => txt(s.name, 60) && num(s.year, 1900, 2100) && txt(s.where, 80) && num(s.at?.[0], -90, 90) && num(s.at?.[1], -180, 180) && (s.tonnes === null || num(s.tonnes, 1, 1e7)))) throw new Error("past.json"); return d.spills; }
// km2 inside a ring of places, on the sphere.
export function area(ring) { let s = 0; for (let i = 0; i < ring.length; i++) { const [a, b] = ring[i], [c, d] = ring[(i + 1) % ring.length]; s += (d - b) * D * (2 + Math.sin(a * D) + Math.sin(c * D)); } return Math.abs((s * R_KM * R_KM) / 2); }
const inside = (rings, la, lo) => { let hit = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][0] > la !== r[j][0] > la && lo < ((r[j][1] - r[i][1]) * (la - r[i][0])) / (r[j][0] - r[i][0]) + r[i][1]) hit = !hit; return hit; };

// Where the specks of one start came ashore: for each stretch of coast (0.1 degrees) how many and when first.
export function touched(r, name = () => "") {
  const out = new Map(); let wet = 0, ashore = 0, first = Infinity;
  for (let i = 0; i < r.n; i++) { if (r.when[i] === 0) continue; wet++; if (r.fate[i] !== ASHORE) continue; ashore++; const at = [r.lat[r.hours * r.n + i], r.lon[r.hours * r.n + i]], k = `${Math.round(at[0] * 10)}/${Math.round(at[1] * 10)}`, q = out.get(k) || { at, n: 0, first: Infinity, name: name(...at) || "" }; q.n++; if (r.when[i] < q.first) { q.first = r.when[i]; q.at = at; } first = Math.min(first, r.when[i]); out.set(k, q); }
  return { wet, share: wet ? ashore / wet : 0, first: ashore ? first : null, places: [...out.values()] };
}
// "Brown Pelican" -> "A brown pelican."; proper names keep their capital, and a bird nobody could name is "A gull.".
export function called(name) {
  const bare = name.replace(/^Unidentified /, "").replace(/, kind unknown$/, "").replace(/^Dolphin, genus Stenella$/, "Dolphin of the genus Stenella"), low = bare.split(" ").map((w) => (/^(American|Audubon's|Baltimore|Canada|Caspian|Cory's|Eurasian|European|Forster's|Kemp's|Manx|Stenella|Virginia|Wilson's)$/.test(w) ? w : w.toLowerCase())).join(" ");
  return `${/^([aeio]|un)/i.test(low) && !/^(eur)/i.test(low) ? "An" : "A"} ${low}.`;
}
// Coasts by name, the most touched first.
export function named(places) { const m = new Map(); for (const p of places) if (p.name) m.set(p.name, (m.get(p.name) || 0) + p.n); return [...m].sort((a, b) => b[1] - a[1]).map(([n]) => n); }

// The records of 2010, read once. The story asks for them while the scene before still stands (quiet.early): reading takes a tenth of a second
// or two, and that should not fall into a flight.
let records = null;
export function warm() {
  const json = async (f, max) => JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await fetchLimited(f, max)));
  records ||= Promise.all([loadEvent("dwh-2010"), json("data/shores/life.json", 2e6).then(readLife), json("data/shores/past.json", 1e5).then(readPast)]); records.catch(() => { records = null; }); return records;
}

const LESS = 15, DEEP = LEAD.below + BELOW.reduce((a, b) => a + b.sec, 0), WHERE_TO = "where did the oil go?";
export class GulfStory {
  constructor(quiet) { Object.assign(this, { quiet, core: quiet.core, on: false, phase: "", day: 0, t: 0, told: -1, runs: null, hits: [], turn: 0, cache: {}, from: null }); this.cv = el("canvas", { class: "trace dots", width: "640", height: "270", role: "img" }); }
  name = "oil";
  // Near: a scene one leaves by drawing back from it (world.js).
  get near() { return !["", "coming", "anywhere", "broken", "below", "tried", "less"].includes(this.phase); }
  get credit() { return this.phase === "less" ? "Tankers: ITOPF, Oil Tanker Spill Statistics 2025. Places: NOAA IncidentNews." : this.phase === "below" ? "Runs of PyGNOME 1.1.23 (NOAA) and OpenOil 1.14.13 (MET Norway) with generic oils. No measurement." : this.phase === "tried" ? "Outlines: NORSE2015, UAVSAR, doi.org/10.18710/OXBB8M. Turquoise: PyGNOME 1.1.23 and OpenOil 1.14.13." : ["anywhere", "loading", "running", "landed", "again", "month"].includes(this.phase) ? "Currents: HYCOM. Wind: ERA5. Drift: 1 to 4 % of the wind, doubt fitted on drifting buoys. An experiment, not a forecast." : this.core.mobile ? "Records, no model. Satellite outlines of three days at a time, blended, and surveys: NOAA. Birds: US Fish and Wildlife." : "Records, no model. Satellite outlines of three days at a time, blended, shore surveys, closures, turtles, dolphins: NOAA. Birds: US Fish and Wildlife."; }
  say(...a) { this.quiet.say(...a); }

  async open() {
    const { core } = this; this.on = true; this.phase = "coming"; this.was = core.S.t; const way = !core.still && angleBetween([core.cam.lat, core.cam.lon], [31, -77.5]) < 0.2;
    // The dye went in beside the Gulf Stream. Its water comes around Florida, out of the Gulf of Mexico: one goes there against the current.
    if (way) { this.say("Follow the water back.", "Upstream, around Florida, into the Gulf of Mexico."); core.setScene({ current: true }, { fresh: true }); core.flyTo(24.4, -81.6, this.far(0.3), 5); } else { this.say("The Gulf of Mexico.", ""); core.flyTo(...this._start(), 2.6); }
    try { const [e, life, past] = await warm(); if (!this.on) return false; Object.assign(this, { e, life, past, images: e.layers.images, coast: e.layers.coast }); }
    catch (x) { console.warn(x); this.say("It cannot be shown here.", "The records could not be loaded.", []); this.phase = "broken"; this.quiet.world?.ready(8); return false; }
    for (const s of this.life.shut) s.km2 = s.rings.reduce((a, r) => a + area(r), 0);
    core.setGuest({ tap: (ll, x, y) => this.press(ll, x, y), draw: (view, scale, px) => this.draw(view, scale, px), frame: (dt) => this.step(dt), solo: () => !!this.deep?.solo, ...(this.coastPlace ? { coastPlace: this.coastPlace } : {}) }); this._paint().catch((x) => console.warn(x)); await this.quiet.read(); if (!this.on) return false; if (this.phase === "coming") this.summer(); return true;
  }
  close() { const { core } = this; this.on = false; this.turn++; core.S.trail = 1; this.dye?.clear(); this._up(); this.spare?.close(); this.spare = null; if (core.guest) core.setGuest(null); if (this.was !== undefined) core.S.t = this.was; for (const x of [this.slick, this.closed, this.shoreDots, this.lifeDots]) x?.dispose(); this.slick = this.closed = this.shoreDots = this.lifeDots = null; }
  _start() { const v = BEATS[0].view; return [v[0], v[1], this.far(v[2])]; }
  far(x) { return 1 + x * (this.core.mobile || innerWidth < innerHeight ? 1.35 : 1); }

  // ---------------------------------------------------------------- the summer of 2010
  async _paint() {          // what the card needs, made while the first words stand
    const { gl } = this.core, by = new Map(), day = (h) => (h - DAY0) / 24, stop = () => !this.on; for (const x of this.images.items) { if (!x.rings.length) continue; const d = Math.floor(day(x.h)); by.set(d, [...(by.get(d) || []), ...x.rings]); }
    this.slick = new Outlines(gl, BOX, this.core.mobile ? { w: 256, h: 96 } : { w: 512, h: 208 }); this.closed = new Outlines(gl, [23.5, 31, -98, -81], { w: 256, h: 120 });      // the closed waters reached further south than the oil
    this.shoreDots = new Motes(gl, this.coast.marks.map((m) => { let k = 0; m.h.forEach((h, j) => { if (j && Number.isFinite(h)) k = j; }); const first = Math.min(...m.h.slice(1)); return k ? { at: m.at, day: day(first), size: 0.75 + 0.12 * k, ink: 0, light: 0.55 + 0.11 * k } : { at: m.at, day: day(m.h[0]), size: 0.5, ink: 1, light: 0.28 }; }));
    this.lifeDots = new Motes(gl, this.life.found.map((f) => ({ at: f.at, day: f.day, size: f.kind ? 1.35 : 1, ink: f.oil === 1 ? 0 : 1, light: f.oil === 1 ? 1 : 0.85 })));
    await this.slick.load([...by].sort((p, q) => p[0] - q[0]).map(([d, rings]) => ({ t: d + 0.5, rings })), { stop, keep: 3 }); if (this.on) await this.closed.load(this.life.shut.map((x) => ({ t: x.day, rings: x.rings, rule: "evenodd" })), { stop });
  }
  summer(from = 0) {
    const { core } = this; core.melt(1.2); Object.assign(this, { phase: "summer", s: from, told: "", runs: null, light: this.light || [0, 0, 0, 0], asked: 0 }); this.dye?.clear(); core.setScene({}, { fresh: true }); core.setPlaying(false); this.quiet.anchor = null;
    this.quiet.follow(() => this._view(), 2.6); this._words();
  }
  // Where the camera wants to be: from the view of one beat into that of the next, without a stop.
  _view() { const { i, b, x } = beatAt(this.s), n = BEATS[Math.min(BEATS.length - 1, i + 1)], e = clamp((x - 0.45) / 0.55, 0, 1), k = 0.5 * e * e * (3 - 2 * e), p = i && x < 0.45 ? BEATS[i - 1] : null, w = p ? 0.5 * (1 - clamp(x / 0.45, 0, 1)) ** 2 * (1 + 2 * clamp(x / 0.45, 0, 1)) : 0, v = [0, 1, 2].map((j) => b.view[j] + (n.view[j] - b.view[j]) * k + (p ? (p.view[j] - b.view[j]) * w : 0)); return [this.core.mobile && innerWidth < innerHeight ? v[0] - 9 * v[2] : v[0], v[1], this.far(v[2])]; }
  // The four parts of it on the line, in seconds: the summer, what was found, where the oil went, what has changed. A side road is behind them all.
  get parts() { return [LONG, 17, DEEP, LESS]; }
  seek(x) {
    if (!this.images || ["", "coming", "broken"].includes(this.phase)) return; const [a, b, c, d] = this.parts, s = clamp(x, 0, 0.999) * (a + b + c + d); if (this.quiet.world) this.quiet.world.wait = null;
    if (this.phase !== "summer") { if (this.deep) { this.core.melt(); this._up(); } this.summer(0); } if (s < a) { this.s = s; this.told = ""; this.asked = 0; this.quiet.anchor = null; } else if (s < a + b) this.count(); else if (s < a + b + c) this.below(s - a - b); else this.less();
  }
  // What the way on does while a scene is still running (world.js): to the end of this part of it.
  way() { if (["below", "tried"].includes(this.phase)) return [NEXT[this.phase], () => this.deep.skip()]; return this.phase === "summer" ? ["what was found", () => { this.asked = 0; this.quiet.anchor = null; this.s = LONG; }] : this.phase === "running" ? ["after 72 hours", () => { this.t = HOURS; this.spoken = true; }] : this.phase === "again" ? ["how often?", () => { this.hurry = true; }] : null; }
  get progress() {
    const [a, b, c, d] = this.parts, w = this.quiet.world?.wait, all = a + b + c + d; return this.phase === "summer" ? this.s / all : this.phase === "counted" ? (a + (w ? b * (1 - w.left / w.all) : 0)) / all : this.phase === "below" ? (a + b + Math.min(c, (this.deep?.s ?? 0) + LEAD.below)) / all : this.phase === "less" ? (a + b + c + d * clamp(this.years / LESS, 0, 1)) / all : ["", "coming", "broken"].includes(this.phase) ? 0 : 1;
  }
  step(dt) {
    if (!this.on || this.quiet.paused) return; const { core } = this; if (["below", "tried"].includes(this.phase)) { this.deep?.step(dt); return; }
    if (["summer", "counted"].includes(this.phase)) {
      const goal = this.phase === "counted" ? [0, 0.12, 0.8, 1] : beatAt(this.s).b.light, k = core.still ? 1 : 1 - Math.exp(-dt * 1.5); this.light = this.light.map((v, i) => v + (goal[i] - v) * k); if (this.phase === "counted") return;
      if (this.asked > 0) { this.asked -= dt; if (this.asked <= 0) { this.quiet.anchor = null; this.told = ""; } return; }
      if (this.s < BEATS[0].sec && !this.slick?.days.length && this.s > BEATS[0].sec - 0.3) return;      // the pictures of the first days are not ready yet
      this.s = Math.min(LONG, this.s + dt); this.day = beatAt(this.s).day; this._words(); if (this.s >= LONG) this.count(); return;
    }
    if (this.phase === "less") { this.years += dt * (core.still ? 20 : 1); return; } if (this.phase === "running") { this.t = Math.min(HOURS, this.t + dt * (core.still ? 60 : 5.5)); core.S.t = this.t0 + this.t; this._clock(); if (this.t >= HOURS) this._landed(); return; }
    if (this.phase === "again") { const was = Math.floor(this.ran); this.ran = Math.min(this.runs.length, this.ran + dt / 0.72); const k = Math.min(this.runs.length - 1, Math.floor(this.ran)); if (k >= 0 && k !== was) { const r = this.runs[k]; this.quiet.whisper(`Start ${k + 1} of ${this.runs.length}: ${r.land ? `land after ${Math.max(1, r.first)} hours` : "it stays at sea"}.`); } }
  }
  _words() {
    const { b, day } = beatAt(this.s), d = Math.max(0, Math.floor(day)), key = `${b.id}${d}`; if (key === this.told) return; this.told = key; const { quiet, life } = this, date = b.id === "rig" ? "20 April 2010." : `${dayOf(DAY0 + 24 * d + 12, true)}.`, thousand = (x) => `${n0(x / 1000)} thousand km²`; let text = "", small = "";
    if (b.id === "rig") text = "A drilling rig explodes in the Gulf of Mexico. Eleven people die.";
    else if (b.id === "well") text = "1 500 metres down, oil runs into the sea.";
    else if (b.id === "oil") { const c = this.slick?.covers(day) || 0; text = c > 132e3 ? "On more water by now than Greece has land." : c > 41300 ? "On more water by now than Switzerland has land." : "Orange: where satellites saw oil within the last three days."; small = c > 1500 ? `Seen so far on ${thousand(c)}.` : ""; }
    else if (b.id === "shut") { const s = this._shut(day); text = "Fishing is forbidden, further and further out. In the end more than a third of the American Gulf is closed."; small = s ? `Closed: ${thousand(s.km2)} of sea.` : ""; }
    else if (b.id === "shore") { let n = 0; for (const m of this.coast.marks) if (Math.min(...m.h.slice(1)) <= DAY0 + 24 * day) n++; text = "It reaches the land. Each spark is a piece of shore where people walking it found oil."; small = `${n0(n)} places so far.`; }
    else if (b.id === "life") { const k = [0, 0, 0]; for (const f of life.found) { if (f.day > day) break; k[f.kind]++; } text = "And each light is an animal that somebody found. Orange, if there was oil on it."; small = `${k.map((x, i) => `${n0(x)} ${KIND[i]}`).join(", ")}.`; }
    else { text = day < 86 ? "" : "On 15 July the well is closed, after 87 days."; const km = this.e.harm.find((h) => h.what === "shore found oiled")?.value.match(/[\d,]+/)?.[0]; small = day < 86 || !km ? "" : `Oil was found on at least ${km.replace(",", "\u202f")} km of shore.`; }
    quiet.clock(date, text, [], small);
  }
  _shut(day) { return this.life.shut.filter((s) => s.day <= day).at(-1); }

  // What it left. First what was found, then what those who assessed it think it was.
  count(kind = 0) {
    this.phase = "counted"; this.day = 500; this.quiet.anchor = null; this.quiet.world?.ready(kind ? 12 : 10, () => this.below(), WHERE_TO); this.fates().then((d) => { if (this.phase === "counted") this._spare(d); }); const c = this.life.counts, birds = c.birds, oiled = c["birds, oil 1"], tu = c.Turtles, dead = c["Turtles, alive 0"], E = (what) => this.e.harm.find((h) => h.what === what)?.value.replace(/(\d),(?=\d{3})/g, "$1\u202f");
    const acts = [this.cv, ...[["birds", 0], ["and the turtles?", 1], ["how much oil was it?", 2]].filter(([, k]) => k !== kind).map(([name, k]) => [name, () => this.count(k)])];
    if (kind === 2) { block(this.cv, letters(22)); this.cv.setAttribute("aria-label", "The oil as one block of 80 metres, beside the Eiffel Tower and a person."); this.say("As one block.", `The oil that ran into the sea would make a block ${Math.round(OIL_ALL.edge)} metres high, wide and deep: about ${Math.round(OIL_ALL.m3 / OIL_ALL.pool / 10) * 10} Olympic pools.`, acts, "3.19 million barrels, as a court found in 2015. All at one scale. Nobody knows it exactly."); return; }
    if (kind) { this._dots(tu, 0, 59900, 167600, "turtles"); this.say(`${n0(tu)} turtles were found.`, `${n0(dead)} of them dead. Those who assessed the spill estimate that it killed ${E("young sea turtles killed")} young ones and ${E("grown sea turtles killed")} grown ones. Nearly all were never seen.`, acts, "One mark is 100 turtles. Full: found, alive or dead. Rings: estimated, from the lowest to the highest number."); return; }
    this._dots(birds, oiled, 51600, 84500, "birds"); this.say(`${n0(birds)} dead birds were found.`, `Oil was seen on ${n0(oiled)}. Some would have died in any summer, but most are never found: the estimate is ${E("birds killed")}.`, acts, "A mark: 100 birds. Full: found. Orange: with oil. Rings: estimated, lowest to highest.");
  }
  _dots(found, oiled, low, high, what) {
    const g = this.cv.getContext("2d"), W = 640, H = 270, per = 100, n = Math.round(high / per), a = Math.round(found / per), o = Math.round(oiled / per), l = Math.round(low / per), s = Math.sqrt((W * H) / n) * 0.985, cols = Math.floor(W / s), r = s * 0.33; g.clearRect(0, 0, W, H);
    for (let i = 0; i < n; i++) { const x = ((i % cols) + 0.5) * s, y = (Math.floor(i / cols) + 0.5) * s; g.beginPath(); g.arc(x, y, r, 0, 7); if (i < a) { g.fillStyle = i < o ? OIL : "#fff"; g.fill(); } else { g.strokeStyle = i < l ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.3)"; g.lineWidth = 1.5; g.stroke(); } }
    this.cv.setAttribute("aria-label", `${n0(found)} ${what} found against an estimate of ${n0(low)} to ${n0(high)}.`);
  }

  // ---------------------------------------------------------------- where the oil went (fate.js)
  // Without those data the story goes on to the 72 hours, as it did before.
  fates() { this.fate_ ||= fetchLimited("data/shores/fate.json", 1e6).then((b) => readFate(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(b)))).catch((x) => { console.warn(x); this.fate_ = null; return null; }); return this.fate_; }
  async below(from = 0) {
    const turn = ++this.turn, d = await this.fates(); if (!this.on || turn !== this.turn) return; if (!d) { this.here(); return; } this.core.melt(); this.phase = "below"; this.runs = null; this._up(); this._spare(d); this.deep = this.spare; this.spare = null;
    this.deep.below(() => this.less()); if (from > LEAD.below) this.deep.seek(from - LEAD.below);
  }
  // What has changed since: the spills of half a century, in their order, and how much less it has become. The way on goes to where the first of them was.
  less() {
    this.core.melt(1.2); this._up(); this.turn++; Object.assign(this, { phase: "less", years: 0 }); this.quiet.anchor = null; if (this.quiet.world) this.quiet.world.wait = null; this.quiet.follow(() => [30, -62 + 34 * clamp(this.years / LESS, 0, 1), this.core.fitted], 2.4);
    const cv = (this.drops ||= el("canvas", { class: "trace", width: "640", height: "176", role: "img" })), g = cv.getContext("2d"), r = 80, k = r * Math.sqrt(0.05); g.clearRect(0, 0, 640, 176); g.fillStyle = OIL; for (const [x, q] of [[r + 4, r], [330, k]]) { g.beginPath(); g.arc(x, 88, q, 0, 7); g.fill(); } g.fillStyle = "#f3f6f7"; g.font = "30px Pelagos, Geologica, sans-serif"; g.textBaseline = "middle"; g.fillText("1970s", 2 * r + 18, 88); g.fillText("2010s", 330 + k + 14, 88); cv.setAttribute("aria-label", "Oil lost by tankers: in the 2010s one twentieth of that in the 1970s.");
    this.say("It does not have to be so.", "In the 1970s tankers lost about twenty times as much oil as in the 2010s. The ships were changed, and the rules.", [cv, ["has anybody tried a spill?", () => this.trial()], ["from anywhere else", () => this.anywhere()]], "Tankers only. The oil of 2010 came from a well."); this.quiet.world?.ready(LESS);
  }
  // An experiment that was made: a side road, and from it on to the 72 hours.
  async trial() { const turn = ++this.turn, d = await this.fates(); if (!this.on || turn !== this.turn || !d) return; this._up(); this._spare(d); this.deep = this.spare; this.spare = null; this.phase = "tried"; this.deep.tried(() => { this.core.melt(1.2); this._up(); this.here(); }); }
  // Made ready while the birds are counted: the card needs a tenth of a second for it, and that should not fall into the way there.
  _spare(d) { if (d && this.on) this.spare ||= new Fate(this.quiet, d); }
  _up() { this.deep?.close(); this.deep = null; }

  // ---------------------------------------------------------------- a finger
  press(ll, x, y) {
    if (["anywhere", "landed", "month"].includes(this.phase)) { const s = this.past.map((p) => [p, this.core.locate(...p.at)]).filter((q) => q[1]).map(([p, q]) => [Math.hypot(q[0] - x, q[1] - y), p]).sort((a, b) => a[0] - b[0])[0]; const hit = this.phase === "anywhere" && s && s[0] < 22 ? s[1] : null; if (hit || ll) this.pour(hit ? hit.at : ll, hit); return true; }
    if (["coming", "less"].includes(this.phase)) return false; if (!["counted", "summer"].includes(this.phase) || !ll) return true; this.quiet.point?.hide(); const run = this.phase === "summer", more = run ? [] : [["what was found", () => this.count()]]; let best = null, d = 14; if (run) this.asked = 6; else this.quiet.world?.ready(12, () => this.below(), WHERE_TO);
    for (const f of run && this.light[3] < 0.3 ? [] : this.life.found) { if (f.day > this.day) break; const p = this.core.locate(...f.at); if (!p) continue; const q = Math.hypot(p[0] - x, p[1] - y); if (q < d) { d = q; best = f; } }
    if (best) { this.quiet.anchor = { at: best.at, rad: 9 }; const h = DAY0 + 24 * best.day + 12; this.say(called(best.name), `Found ${dayOf(h, true)}${best.kind ? (best.alive === 1 ? ", alive" : best.alive === 0 ? ", dead" : "") : ", dead"}. ${best.oil === 1 ? "Oil was seen on it." : best.oil === 0 ? "No oil was seen on it." : "The record does not say whether there was oil on it."}`, more, best.kind ? "NOAA, animals found until October 2010." : "US Fish and Wildlife Service, birds collected in 2010 and 2011."); return true; }
    if (this.core.onLand(...ll)) { this.say("Land.", "Press the water, or a light.", more); return true; } const s = seenAt(run ? { items: this.images.items.filter((x) => (x.h - DAY0) / 24 <= this.day) } : this.images, ...ll, inside); this.quiet.anchor = { at: ll, rad: 10 };
    this.say(s.n ? `Oil, in ${s.n} image${s.n > 1 ? "s" : ""}.` : "No oil in any image.", s.n ? `First seen here on ${dayOf(s.first)}, last on ${dayOf(s.last)}.` : "That does not mean there was none: an image shows only the strip it crossed.", more, `${s.of} outlines drawn by NOAA from single satellite images.`); return true;
  }
  key(k) { if (k === "Escape") { this.quiet.leave(); return true; } if (k === "Enter" && ["anywhere", "landed", "month"].includes(this.phase) && !/^(BUTTON|A)$/.test(document.activeElement?.tagName)) { const { cam } = this.core; this.pour([cam.lat, cam.lon]); return true; } return false; }

  // ---------------------------------------------------------------- 72 hours, from here and from anywhere
  // The same well, in the sea and the wind this page has: the question the summer leaves behind.
  async here() { this.runs = null; await this.pour([this.e.source.lat, this.e.source.lon], { well: true, name: "And from here?", at: [this.e.source.lat, this.e.source.lon] }); }
  anywhere() {
    const { core } = this; core.melt(); this.turn++; this.dye?.clear(); core.S.trail = 1; Object.assign(this, { phase: "anywhere", runs: null, hits: [], towns: [], from: null }); this.quiet.anchor = null; core.setScene({ current: true }, { fresh: true }); core.S.t = this.was; core.setPlaying(true); core.flyTo(24, -40, core.fitted, core.still ? 0.01 : 2.6);
    this.say("From where?", "Press the sea, and oil runs into it there. White rings: places where that has happened.", [], "An experiment in the sea and the wind of January 2022."); this.quiet.follow(null); this.quiet.world?.ready(30);
  }
  async pour(ll, past = null) {
    const { core } = this; if (!past && core.onLand(...ll)) { if (this.phase === "anywhere") this.say("That is land.", "Press the sea.", [], "An experiment in the sea and the wind of January 2022."); return; } if (["running", "loading", "again"].includes(this.phase)) return;
    if (this.quiet.world) this.quiet.world.wait = null; const turn = ++this.turn; core.melt(1.2); Object.assign(this, { phase: "loading", from: ll, spill: past, runs: null, hits: [], towns: [], t: 0 }); this.dye?.clear(); this.quiet.follow(null); this.seen = null; core.S.trail = 1; this.quiet.anchor = { at: ll, rad: 16 }; if (!core.S.scene?.current) core.setScene({ current: true }, { fresh: true }); core.setPlaying(false);
    this.say(past?.well ? past.name : past ? `${past.name}, ${past.year}.` : "Oil runs into the sea.", past?.well ? "Let it go here again, in the sea of January 2022, and follow it for 72 hours." : past ? `${past.tonnes ? `${n0(past.tonnes)} tonnes of oil were lost ${past.where}.` : `Oil ran into the sea ${past.where}.`} What if it happened in January 2022?` : "Fetching three days of currents and wind.", [], past && !past.well ? "Place: NOAA IncidentNews. Tonnes: ITOPF, with what burned or stayed in the wreck." : ""); core.flyTo(ll[0], ll[1], this.far(0.13), core.still ? 0.01 : 2.4);
    try {
      this.force ||= new Forcing(core.src.ocean, core.src.ref); this.t0 = this.force.first; const T = this.t0 + HOURS, [shore] = await Promise.all([loadShore(), this.force.load(this.t0, T, undefined, ll)]); if (turn !== this.turn) return; this.shore = shore; this.landAt = (await core.coastAt(ll[0], ll[1], shore.land)) || shore.land; if (turn !== this.turn) return;
      const n = 1000,      // as many on a phone: the same question gets the same answer
         r = this._reckon(ll, this.t0, n, 1), hit = touched(r, (la, lo) => shore.name(la, lo)); if (!hit.wet) { this.phase = "anywhere"; this.say("No data here.", "The model leaves this water out. Press the open sea.", [], ""); this.quiet.world?.ready(20); return; }
      while (core.cam.fly && !core.still && turn === this.turn) await new Promise((ok) => setTimeout(ok, 60)); if (turn !== this.turn) return;      // it begins when one is there, and the words go on standing over it
      this.r = r; this.hit = hit; this.hits = hit.places.map((p) => ({ ...p, starts: 0 })); this._show(r, ll); this.phase = "running"; this.t = 0; this.told = -1; this.spoken = false; this._look(this._frames(r, ll, hit.places));
    } catch (e) { console.warn(e); if (turn === this.turn) { this.phase = "anywhere"; this.say("It did not come.", "The sea and the wind of these days could not be loaded. Press again."); this.quiet.world?.ready(20); } }
  }
  _reckon(ll, t0, n, seed) { const [cur, air] = this.force.films(ll[0], ll[1], t0, t0 + HOURS), [la, lo] = disc(ll[0], ll[1], WIDE, n); return drift(la, lo, t0, HOURS, cur, air, THINGS.oil, { land: this.landAt, doubt: DOUBT, seed }); }
  _show(r, ll) {
    const { n } = r, pos = new Float32Array(3 * n * (HOURS + 1)); for (let i = 0; i < n; i++) { if (r.when[i] === 0) continue; for (let h = 0; h <= HOURS; h++) if (!(r.fate[i] === LEFT && r.when[i] <= h)) pos.set(latLonToXyz(r.lat[h * n + i], r.lon[h * n + i]), 3 * (h * n + i)); }
    this.dye ||= new Dye(this.core.gl, { n }); this.dye.show({ pos, q: new Float32Array(n).map((_, i) => Math.sqrt((i + 0.5) / n)), hours: HOURS, lat: ll[0], lon: ll[1], km: 26, t0: 0, ink: "yours" });
  }
  // Where one has to look from to see the place, the cloud of that hour and the coasts it has reached, for every sixth hour. It never closes in again.
  _frames(r, ll, places) {
    const out = []; let wide = 0; for (let h = 0; h <= HOURS; h += 6) { const c = [0, 0, 0]; for (let i = 0; i < r.n; i++) if (r.when[i] !== 0) latLonToXyz(r.lat[h * r.n + i], r.lon[h * r.n + i]).forEach((v, k) => (c[k] += v)); const l = Math.hypot(...c) || 1, o = latLonToXyz(...ll), m = c.map((v, k) => v / l + o[k]), at = xyzToLatLon(...m.map((v) => v / Math.hypot(...m))), d = [angleBetween(at, ll)]; for (let i = 0; i < r.n; i += 3) if (r.when[i] !== 0) d.push(angleBetween(at, [r.lat[h * r.n + i], r.lon[h * r.n + i]])); for (const p of places) if (p.first <= h) d.push(angleBetween(at, p.at)); d.sort((a, b) => a - b); wide = Math.max(wide, d[Math.floor(0.97 * (d.length - 1))], d[0], angleBetween(at, ll)); out.push([...at, wide]); }
    return out;
  }
  _box(all) { const m = [0, 0, 0]; for (const p of all) latLonToXyz(...p).forEach((v, k) => (m[k] += v)); const at = xyzToLatLon(...m.map((v) => v / (Math.hypot(...m) || 1))); return [[...at, Math.max(...all.map((p) => angleBetween(at, p)))]]; }
  // The camera goes along with it (quiet.js, follow), a little ahead.
  _look(frames) {
    const { core } = this; this.seen = frames; this.quiet.follow(() => {
      const f = this.seen, x = clamp((this.t + 9) / 6, 0, f.length - 1), i = Math.min(f.length - 1, Math.floor(x)), a = f[i], b = f[Math.min(f.length - 1, i + 1)], k = x - i, r = core.room, H = document.getElementById("globe").clientHeight || innerHeight, fit = r ? Math.max(1, (0.86 * H) / Math.min(r.w, r.h)) : 1, turn = ((((b[1] - a[1] + 540) % 360) + 360) % 360) - 180;
      return [a[0] + (b[0] - a[0]) * k, a[1] + turn * k, 1 + (this.far(clamp(3.3 * (a[2] + (b[2] - a[2]) * k), 0.09, 0.9)) - 1) * fit];
    });
  }
  _clock() { if (!this.spoken) { if (this.quiet.left() > 0 && !this.core.still && this.t < HOURS) return; this.spoken = true; } const h = Math.floor(this.t); if (h === this.told) return; this.told = h; const s = this.hit.first, near = this.hits.filter((p) => p.first <= h); this.quiet.clock(`${h} hours`, "Current and wind take it along. The cloud is as wide as our doubt, not as the oil.", [], s === null || h < s ? "" : `Land after ${s} hours: ${near.sort((a, b) => a.first - b.first)[0]?.name || "a coast"}.`); }
  _landed() {
    this.phase = "landed"; const { hit, r } = this, names = named(hit.places), near = (this.towns = this._towns(hit.places)), mid = this._middle(r), far = R_KM * angleBetween(this.from, mid), acts = [["from anywhere else", () => this.anywhere()]], doubt = "One possible way, not a forecast. Tried on nine real spills, this model came no closer than saying that oil stays where it is."; this.quiet.world?.ready(9, () => this.month(), "was that luck?");
    if (hit.first === null) this.say("It stays at sea.", `After three days it is ${far < 15 ? "hardly anywhere else" : `${km(far)} away`}, spread over ${km(this._spread(r, mid))}.`, acts, doubt); else this.say(hit.first <= 1 ? "Land, almost at once." : `Land after ${hit.first} hours.`, `Within three days ${Math.max(1, Math.round(100 * hit.share))} of 100 specks touch a coast: ${names.slice(0, 3).join("; ") || "one without a name in our data"}.${near.length ? ` People live there: ${near.map((t) => t[0]).join(", ")}.` : ""}`, acts, doubt);
  }
  _middle(r) { const c = [0, 0, 0]; for (let i = 0; i < r.n; i++) if (r.when[i] !== 0) latLonToXyz(r.lat[HOURS * r.n + i], r.lon[HOURS * r.n + i]).forEach((v, k) => (c[k] += v)); const l = Math.hypot(...c) || 1; return xyzToLatLon(...c.map((v) => v / l)); }
  _spread(r, mid) { const d = []; for (let i = 0; i < r.n; i++) if (r.when[i] !== 0) d.push(R_KM * angleBetween(mid, [r.lat[HOURS * r.n + i], r.lon[HOURS * r.n + i]])); d.sort((a, b) => a - b); return 2 * (d[Math.floor(0.9 * d.length)] || 0); }

  starts() { const { force } = this; return Math.max(1, Math.min(STARTS, Math.floor((force.last - HOURS - force.first) / EVERY) + 1)); }
  // The largest towns within 15 km of a coast it touched, the largest first.
  _towns(places, most = 2) { const m = new Map(); for (const p of places.slice(0, 300)) for (const t of this.shore.near(p.at[0], p.at[1], 15)) m.set(t[0], t); return [...m.values()].sort((a, b) => b[3] - a[3]).slice(0, most); }
  // The same place, a start every twelve hours for a week: how much of the answer was the weather of one day?
  async month() {
    const { core, force, from } = this, turn = ++this.turn; this.phase = "loading"; const n = this.starts(), last = force.first + EVERY * (n - 1) + HOURS; this.dye?.clear(); this.hits = []; this.towns = []; core.S.trail = 0.45; this.say("Was that luck?", "Three days have one weather. So the oil goes in here again, every twelve hours for a week. Where does it end each time?");
    try {
      await force.load(force.first, last, (s) => { if (turn === this.turn) this.quiet.whisper(`Fetching: ${Math.round(100 * s)}%`); }, from); if (turn !== this.turn) return; const runs = [], all = new Map();
      for (let k = 0; k < n; k++) {
        const r = this._reckon(from, force.first + EVERY * k, 240, 100 + k), h = touched(r, (la, lo) => this.shore.name(la, lo)), way = Array.from({ length: 13 }, (_, j) => { const c = [0, 0, 0]; for (let i = 0; i < r.n; i++) if (r.when[i] !== 0) latLonToXyz(r.lat[6 * j * r.n + i], r.lon[6 * j * r.n + i]).forEach((v, q) => (c[q] += v)); const l = Math.hypot(...c) || 1; return xyzToLatLon(...c.map((v) => v / l)); });
        const few = 0.01 * h.wet; runs.push({ way, share: h.share, first: h.first, land: h.share > 0.01 }); for (const p of h.places) { if (p.n < few && h.share <= 0.01) continue; const key = `${Math.round(p.at[0] * 10)}/${Math.round(p.at[1] * 10)}`, q = all.get(key) || { ...p, n: 0, starts: 0, since: k }; q.starts++; q.n += p.n; q.first = Math.min(q.first, p.first); all.set(key, q); }
        await new Promise(requestAnimationFrame); if (turn !== this.turn) return;
      }
      // First the view that holds them all, then one after the other (step), and the count when the last has come and the words are read.
      this.runs = runs; this.hits = [...all.values()]; this._look(this._box([from, ...runs.flatMap((r) => [r.way[6], r.way.at(-1)]), ...this.hits.map((p) => p.at)])); this.ran = core.still ? n : -1.2; this.phase = "again"; this.quiet.whisper(`${n} starts, one after the other.`);
      while (this.ran < n || (this.quiet.left() > 0 && !core.still)) { await new Promise((ok) => setTimeout(ok, 80)); if (turn !== this.turn) return; if (this.hurry) break; } this.hurry = false; this.ran = n;
      this.quiet.whisper(""); this.phase = "month"; this.towns = this._towns(this.hits); const land = runs.filter((r) => r.land).length, by = new Map(); for (const [k] of all) { const p = all.get(k); if (p.name) by.set(p.name, Math.max(by.get(p.name) || 0, p.starts)); } const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 3);
      this.quiet.world?.ready(12); const acts = [["from anywhere else", () => this.anywhere()]], fine = `${n} starts, twelve hours apart, in one January. Another season has other winds. An experiment, not a map of danger.`;
      this.say(land === 0 ? "Never a coast." : land === n ? "Every time a coast." : `${land} times out of ${n}.`, land === 0 ? `${n} times it stays at sea for three days.` : `${land === n ? "Whenever it had begun, some of it touches land within three days" : "So often some of it touches land within three days; the other times it stays at sea"}. ${land < n ? "One run would not have told you. " : ""}Most often: ${top.map(([a, b]) => `${a} (${b})`).join("; ") || "coasts without a name in our data"}.`, acts, fine);
    } catch (e) { console.warn(e); if (turn === this.turn) { this.phase = "landed"; this.say("It did not come.", "Ten days of sea and wind could not be loaded.", [["from anywhere else", () => this.anywhere()]]); this.quiet.world?.ready(12); } }
  }

  // ---------------------------------------------------------------- pictures
  draw(view, scale, px) {
    if (this.deep) { this.deep.draw(px); return; }
    if (["summer", "counted"].includes(this.phase)) {
      const { light } = this, day = this.phase === "counted" ? 500 : this.day, near = clamp(0.2 / (this.core.cam.dist - 1), 0.7, 2.1) * px; if (this.closed?.days.length) this.closed.draw(view, Math.min(day, 60), { show: light[1], kind: 1, px, outer: [0.80, 0.88, 0.92] }); this.slick?.draw(view, Math.min(day, 111), { show: light[0], px, stain: 1 });
      const dots = { flash: 0.9, inks: [[1, 0.50, 0.30], [0.92, 0.95, 0.97]] }; this.shoreDots?.draw(view, day, { ...dots, size: 6.4 * near, show: light[2], calm: 0.72 }); this.lifeDots?.draw(view, day, { ...dots, size: 6.6 * near, show: light[3], calm: 0.62 }); return;
    }
    if (this.dye?.run && ["running", "landed", "loading"].includes(this.phase)) this.dye.draw(view, this.t, scale, px);
  }
  ink(ink) {
    const { core } = this, now = performance.now(), g = ink._on(); if (this.deep) { this.deep.ink(ink); return; } if (!this.e) return; const { lat, lon } = this.e.source;
    if (this.phase === "summer" || this.phase === "counted") {      // the well: a fire at first, then a point that beats as long as it runs
      const run = this.phase === "summer" && this.day < 86, k = core.still ? 0.4 : (now / 1900) % 1, p = core.locate(lat, lon); if (!p) return; if (this.phase === "summer" && this.day < 1) { const f = core.still ? 1 : 0.8 + 0.12 * Math.sin(now / 90) + 0.08 * Math.sin(now / 37), a = g.createRadialGradient(...p, 0, ...p, 46 * f); a.addColorStop(0, "rgba(255,220,170,0.95)"); a.addColorStop(0.18, "rgba(255,140,70,0.6)"); a.addColorStop(1, "rgba(255,90,40,0)"); g.fillStyle = a; g.beginPath(); g.arc(...p, 46 * f, 0, 7); g.fill(); return; }
      if (run) { g.globalAlpha = 0.8 * (1 - k); ink.dot(lat, lon, { r: 4 + 15 * k, fill: null, ring: "#fff", width: 1.4 }); g.globalAlpha = 1; } ink.dot(lat, lon, { r: 3, fill: "#fff", ring: "#04060a" }); return;
    }
    if (this.phase === "anywhere") { const free = []; for (const p of this.past) { const q = ink.dot(...p.at, { r: 5, fill: "rgba(4,6,10,0.6)", ring: "#fff", width: 1.8 }); if (q && !core.mobile && !free.some((f) => Math.abs(f[1] - q[1]) < 17 && Math.abs(f[0] - q[0]) < 150) && free.push(q)) ink.text(`${p.name} ${p.year}`, q[0] + 10, q[1], { size: 12.5, color: "#dfe5e8" }); } return; }
    if (this.phase === "less") {      // each spill in its year: a ring as large as its oil; the first of them, off Cornwall, stays lit
      const year = 1964 + (60 * this.years) / (0.6 * LESS); const taken = []; for (const p of [...this.past].sort((a, b) => (b.year === 1967) - (a.year === 1967))) { const a = year - p.year; if (a < 0) continue; const k = Math.exp(-a / 5), r = 4 + 0.045 * Math.sqrt(p.tonnes ?? 2000), first = p.year === 1967, q = ink.dot(...p.at, { r: r * (1 + 0.7 * k), fill: `rgba(240,138,60,${0.14 + 0.5 * k})`, ring: OIL, width: 1.4 }); if (q && (first || k > 0.25) && !taken.some((f) => Math.abs(f[1] - q[1]) < 18 && Math.abs(f[0] - q[0]) < 170)) { taken.push(q); g.globalAlpha = first ? 1 : clamp(2 * k, 0, 1); const t = `${p.name} ${p.year}`, left = q[0] + r + 9 + ink.measure(t, 13.5) > innerWidth - 8; ink.text(t, q[0] + (left ? -r - 9 : r + 9), q[1], { size: 13.5, color: "#fff", align: left ? "right" : "left" }); g.globalAlpha = 1; } } return;
    }
    if (!this.from) return; const all = this.runs ? this.runs.length : 0;
    // Coasts it touched: what a visitor let happen is magenta; the more of the starts, the heavier.
    for (const p of this.hits) { if (this.runs ? this.ran < p.since + 0.9 : p.first > this.t) continue; const s = this.runs ? p.starts / all : clamp(p.n / this.hit.wet / 0.05, 0.2, 1); ink.dot(...p.at, { r: 2.4 + 4.4 * Math.sqrt(s), fill: `rgba(242,85,155,${0.45 + 0.5 * s})`, ring: "#04060a", width: 0.8 }); }
    if (this.runs) for (const [k, r] of this.runs.entries()) {      // the one that is on its way in white, the others behind it
      const f = clamp(this.ran - k, 0, 1); if (f <= 0) continue; const x = f * (r.way.length - 1), i = Math.floor(x), a = r.way[i], b = r.way[Math.min(r.way.length - 1, i + 1)], turn = ((((b[1] - a[1] + 540) % 360) + 360) % 360) - 180, end = [a[0] + (b[0] - a[0]) * (x - i), a[1] + turn * (x - i)], now = f < 1; ink.path([...r.way.slice(0, i + 1), end], { color: now ? "#fff" : `rgba(242,85,155,${r.land ? 0.9 : 0.5})`, width: now ? 2.2 : 1.5, halo: false }); ink.dot(...end, { r: now ? 4 : 3, fill: now ? "#fff" : r.land ? MINE : "#04060a", ring: now ? "#04060a" : MINE, width: 1.4 });
    }
    if (["landed", "month"].includes(this.phase)) for (const t of this.towns) { const q = core.locate(t[1], t[2]); if (q) { ink.dot(t[1], t[2], { r: 2.4, fill: "#fff" }); ink.text(t[0], q[0] + 8, q[1], { size: 13, color: "#fff" }); } }
    ink.dot(...this.from, { r: 6, fill: "#04060a", ring: this.spill ? "#fff" : MINE, width: 2 });
  }
}
