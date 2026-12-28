// Oil, in days. First what happened: the Gulf of Mexico in the summer of 2010, day by day, only from records. Oil as satellites saw it, shore on
// which people found it, waters closed to fishing, and every bird, turtle and dolphin that somebody found, each on its day and place
// (web/data/events/dwh-2010, web/data/shores/life.json). Then the question that remains: where would it go, from here, within 72 hours?
// That is an experiment in the sea of January 2022, in the visitor's magenta, and it is asked fifteen times, because one answer is luck.
//
// What it may say was fixed beforehand: docs/experiments/arrivals-plan.md, O and L. "Found" never means "killed by oil". A coast that the
// specks touch is not a forecast, and over nine real spills this model came no closer than saying "it stays where it is" (arrivals-results.md).
import { el } from "./ui.js";
import { km } from "./parts.js";
import { fetchLimited } from "./chunk.js";
import { loadEvent } from "./event-data.js";
import { DRAW, INK, dayOf, seenAt } from "./event-draw.js";
import { drift, disc, THINGS, DOUBT, ASHORE, LEFT } from "./drift-engine.js";
import { Forcing } from "./drift-data.js";
import { loadShore } from "./shore.js";
import { Dye } from "./dye.js";
import { angleBetween, latLonToXyz, xyzToLatLon, EARTH_RADIUS_M } from "./geo.js";

const R_KM = EARTH_RADIUS_M / 1000, D = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), MINE = "#f2559b", num = (x, a, b) => typeof x === "number" && Number.isFinite(x) && x >= a && x <= b, txt = (x, n) => typeof x === "string" && x.length <= n;
export const HOURS = 72, STARTS = 15, EVERY = 12, WIDE = 5;                     // hours followed; how many starts, how far apart; km across at first
const DAY0 = Date.UTC(2010, 3, 20) / 3.6e6, END = 108, OIL = INK.found, n0 = (x) => Math.round(x).toLocaleString("en-GB").replace(/,/g, "\u202f");
const KIND = ["birds", "turtles", "dolphins and whales"];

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

export class GulfStory {
  constructor(quiet) { Object.assign(this, { quiet, core: quiet.core, on: false, phase: "", day: 0, t: 0, told: -1, seen: 0, pulses: [], runs: null, hits: [], turn: 0, cache: {}, from: null }); this.cv = el("canvas", { class: "trace dots", width: "640", height: "270", role: "img" }); }
  name = "oil";
  get credit() { return ["anywhere", "loading", "running", "landed", "month"].includes(this.phase) ? "Currents: HYCOM. Wind: ERA5. Drift: 1 to 4 % of the wind, doubt fitted on drifting buoys. An experiment, not a forecast." : "Records only, no model. Satellite outlines, shoreline surveys, closures, turtles and dolphins: NOAA. Birds: US Fish and Wildlife Service."; }
  say(...a) { this.quiet.say(...a); }

  async open() {
    const { core } = this; this.on = true; this.phase = "coming"; this.say("Oil, in days.", "Fetching the records of the summer of 2010."); core.setPlaying(false); this.was = core.S.t; core.setScene({}, { fresh: true }); core.flyTo(core.mobile && innerWidth < innerHeight ? 25.8 : 28.3, core.mobile && innerWidth < innerHeight ? -88.7 : -89.6, this.far(core.mobile ? 0.2 : 0.23), core.still ? 0.01 : 2.6);
    const json = async (f, max) => JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await fetchLimited(f, max)));
    try { const [e, life, past] = await Promise.all([loadEvent("dwh-2010"), json("data/shores/life.json", 2e6).then(readLife), json("data/shores/past.json", 1e5).then(readPast)]); if (!this.on) return false; Object.assign(this, { e, life, past, images: e.layers.images, coast: e.layers.coast }); }
    catch (x) { console.warn(x); this.say("It cannot be shown here.", "The records could not be loaded.", [["back to the sea", () => this.quiet.leave(), true]]); this.phase = "broken"; return false; }
    for (const s of this.life.shut) s.km2 = s.rings.reduce((a, r) => a + area(r), 0);
    core.setGuest({ tap: (ll, x, y) => this.press(ll, x, y), draw: (view, scale, px) => this.draw(view, scale, px), frame: (dt) => this.step(dt), ...(this.coastPlace ? { coastPlace: this.coastPlace } : {}) }); this.summer(); return true;
  }
  close() { const { core } = this; this.on = false; this.turn++; this.dye?.clear(); if (core.guest) core.setGuest(null); if (this.was !== undefined) core.S.t = this.was; }
  far(x) { return 1 + x * (this.core.mobile || innerWidth < innerHeight ? 1.35 : 1); }

  // ---------------------------------------------------------------- the summer of 2010
  summer() { const { core } = this; Object.assign(this, { phase: "summer", day: 0, told: -1, seen: 0, pulses: [], wait: 0, runs: null }); this.dye?.clear(); this.quiet.anchor = { at: [this.e.source.lat, this.e.source.lon], rad: 14 }; core.setScene({}, { fresh: true }); core.flyTo(core.mobile && innerWidth < innerHeight ? 25.8 : 28.3, core.mobile && innerWidth < innerHeight ? -88.7 : -89.6, this.far(core.mobile ? 0.2 : 0.23), core.still ? 0.01 : 1.8); this._words(); }
  step(dt) {
    if (!this.on) return; const { core } = this;
    if (this.phase === "summer") {
      this.wait += dt; if (this.wait < (core.still ? 0.5 : 5)) return; const pace = this.day < 12 ? 6 : 3; this.day = Math.min(END, this.day + dt * pace); const { found } = this.life, now = performance.now();
      while (this.seen < found.length && found[this.seen].day <= this.day) { if (this.pulses.length < 40 && this.seen % 3 === 0) this.pulses.push({ at: found[this.seen].at, born: now }); this.seen++; }
      this._words(); if (this.day >= END) this.count(); return;
    }
    if (this.phase === "running") { this.t = Math.min(HOURS, this.t + dt * (core.still ? 60 : 6.5)); core.S.t = this.t0 + this.t; this._clock(); if (this.t >= HOURS) this._landed(); }
  }
  _words() {
    const d = Math.floor(this.day); if (d === this.told) return; this.told = d; const h = DAY0 + 24 * d + 12, { quiet, life } = this, shut = this._shut(this.day);
    const text = d < 9 ? "A drilling rig has exploded in the Gulf of Mexico. Eleven people are dead. From the broken well, 1 500 metres down, oil runs into the sea." : d < 24 ? "White: oil on the water, as satellites saw it. Where none looked, nothing is known." : d < 42 ? `The thin line: waters closed to fishing, ${n0(shut?.km2 / 1000)} thousand square kilometres by now.` : d < 60 ? "Orange: shore on which people walking it found oil." : d < 86 ? "Every small mark is an animal that somebody found. Orange if oil was seen on it." : "On 15 July the well is closed, after 87 days.";
    if (d > 9) quiet.anchor = null; const k = [0, 0, 0]; for (let i = 0; i < this.seen; i++) k[life.found[i].kind]++;
    quiet.clock(dayOf(h, true), text, [["to the end", () => { this.day = END; this.seen = life.found.filter((x) => x.day <= END).length; this.count(); }]], d < 17 ? "" : `Found so far: ${k.map((x, i) => (x ? `${n0(x)} ${KIND[i]}` : "")).filter(Boolean).join(", ") || "none"}.`);
  }
  _shut(day) { return this.life.shut.filter((s) => s.day <= day).at(-1); }

  // What it left. First what was found, then what those who assessed it think it was.
  count(kind = 0) {
    this.phase = "counted"; this.day = 500; this.seen = this.life.found.length; this.quiet.anchor = null; const c = this.life.counts, birds = c.birds, oiled = c["birds, oil 1"], tu = c.Turtles, dead = c["Turtles, alive 0"], E = (what) => this.e.harm.find((h) => h.what === what)?.value.replace(/(\d),(?=\d{3})/g, "$1\u202f");
    const acts = [this.cv, ["72 hours from anywhere", () => this.anywhere(), true], kind ? ["birds", () => this.count(0)] : ["turtles", () => this.count(1)], ["the summer again", () => this.summer()]];
    if (kind) { this._dots(tu, 0, 59900, 167600, "turtles"); this.say(`${n0(tu)} turtles were found.`, `${n0(dead)} of them dead. Those who assessed the spill estimate that it killed ${E("young sea turtles killed")} young ones and ${E("grown sea turtles killed")} grown ones. Nearly all were never seen.`, acts, "One mark is 100 turtles. Full: found, alive or dead. Rings: the estimate, from its lowest to its highest. Press a mark on the map."); return; }
    this._dots(birds, oiled, 51600, 84500, "birds"); this.say(`${n0(birds)} dead birds were found.`, `Oil was seen on ${n0(oiled)} of them; some of the others would have died in any summer. But most are never found: those who assessed the spill estimate ${E("birds killed")}.`, acts, "One mark is 100 birds. Full: found; orange: with oil. Rings: the estimate, from its lowest to its highest. Press a mark on the map.");
  }
  _dots(found, oiled, low, high, what) {
    const g = this.cv.getContext("2d"), W = 640, H = 270, per = 100, n = Math.round(high / per), a = Math.round(found / per), o = Math.round(oiled / per), l = Math.round(low / per), s = Math.sqrt((W * H) / n) * 0.985, cols = Math.floor(W / s), r = s * 0.33; g.clearRect(0, 0, W, H);
    for (let i = 0; i < n; i++) { const x = ((i % cols) + 0.5) * s, y = (Math.floor(i / cols) + 0.5) * s; g.beginPath(); g.arc(x, y, r, 0, 7); if (i < a) { g.fillStyle = i < o ? OIL : "#fff"; g.fill(); } else { g.strokeStyle = i < l ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.3)"; g.lineWidth = 1.5; g.stroke(); } }
    this.cv.setAttribute("aria-label", `${n0(found)} ${what} found against an estimate of ${n0(low)} to ${n0(high)}.`);
  }

  // ---------------------------------------------------------------- a finger
  press(ll, x, y) {
    if (["anywhere", "landed", "month"].includes(this.phase)) { const s = this.past.map((p) => [p, this.core.locate(...p.at)]).filter((q) => q[1]).map(([p, q]) => [Math.hypot(q[0] - x, q[1] - y), p]).sort((a, b) => a[0] - b[0])[0]; const hit = this.phase === "anywhere" && s && s[0] < 22 ? s[1] : null; if (hit || ll) this.pour(hit ? hit.at : ll, hit); return true; }
    if (this.phase !== "counted" || !ll) return true; const more = [["what was found", () => this.count(), true], ["72 hours from anywhere", () => this.anywhere()]]; let best = null, d = 14;
    for (const f of this.life.found) { const p = this.core.locate(...f.at); if (!p) continue; const q = Math.hypot(p[0] - x, p[1] - y); if (q < d) { d = q; best = f; } }
    if (best) { this.quiet.anchor = { at: best.at, rad: 9 }; const h = DAY0 + 24 * best.day + 12; this.say(called(best.name), `Found ${dayOf(h, true)}${best.kind ? (best.alive === 1 ? ", alive" : best.alive === 0 ? ", dead" : "") : ", dead"}. ${best.oil === 1 ? "Oil was seen on it." : best.oil === 0 ? "No oil was seen on it." : "The record does not say whether there was oil on it."}`, more, best.kind ? "NOAA, animals found until October 2010." : "US Fish and Wildlife Service, birds collected in 2010 and 2011."); return true; }
    if (this.core.onLand(...ll)) { this.say("Land.", "Press the water or a mark.", more); return true; } const s = seenAt(this.images, ...ll, inside); this.quiet.anchor = { at: ll, rad: 10 };
    this.say(s.n ? `Oil, in ${s.n} image${s.n > 1 ? "s" : ""}.` : "No oil in any image.", s.n ? `First seen here on ${dayOf(s.first)}, last on ${dayOf(s.last)}.` : "That does not mean there was none: an image shows only the strip it crossed.", more, `${s.of} outlines drawn by NOAA from single satellite images.`); return true;
  }
  key(k) { if (k === "Escape") { this.quiet.leave(); return true; } if (k === "Enter" && ["anywhere", "landed", "month"].includes(this.phase) && !/^(BUTTON|A)$/.test(document.activeElement?.tagName)) { const { cam } = this.core; this.pour([cam.lat, cam.lon]); return true; } return false; }

  // ---------------------------------------------------------------- 72 hours, anywhere
  anywhere() {
    const { core } = this; this.turn++; this.dye?.clear(); Object.assign(this, { phase: "anywhere", runs: null, hits: [], towns: [], from: null }); this.quiet.anchor = null; core.setScene({ current: true }, { fresh: true }); core.S.t = this.was; core.setPlaying(true); core.flyTo(24, -40, core.fitted, core.still ? 0.01 : 2.6);
    this.say("From where?", "Press the sea, and oil runs into it there. White rings: places where that happened.", [["back to 2010", () => { core.setPlaying(false); this.count(); core.setScene({}, { fresh: true }); core.flyTo(core.mobile && innerWidth < innerHeight ? 25.8 : 28.3, core.mobile && innerWidth < innerHeight ? -88.7 : -89.6, this.far(core.mobile ? 0.2 : 0.23), core.still ? 0.01 : 1.8); }]], "An experiment in the sea and the wind of January 2022.");
  }
  async pour(ll, past = null) {
    const { core } = this; if (!past && core.onLand(...ll)) { if (this.phase === "anywhere") this.say("That is land.", "Press the sea.", [], "An experiment in the sea and the wind of January 2022."); return; } if (this.phase === "running" || this.phase === "loading") return;
    const turn = ++this.turn, first = !this.force; Object.assign(this, { phase: "loading", from: ll, spill: past, runs: null, hits: [], towns: [], t: 0 }); this.dye?.clear(); this.quiet.anchor = { at: ll, rad: 16 }; core.setPlaying(false);
    this.say(past ? `${past.name}, ${past.year}.` : "Oil runs into the sea.", past ? `${past.tonnes ? `${n0(past.tonnes)} tonnes of oil were lost ${past.where}.` : `Oil ran into the sea ${past.where}.`} What if it happened in January 2022?` : "Fetching three days of currents and wind.", [], past ? "Place: NOAA IncidentNews. Tonnes: ITOPF, with what burned or stayed in the wreck." : ""); core.flyTo(ll[0], ll[1], this.far(0.13), core.still ? 0.01 : 2.4);
    try {
      this.force ||= new Forcing(core.src.ocean, core.src.ref); this.t0 = this.force.first; const T = this.t0 + HOURS, began = performance.now(), [shore] = await Promise.all([loadShore(), this.force.load(this.t0, T, undefined, ll)]); if (turn !== this.turn) return; this.shore = shore; this.landAt = (await core.coastAt(ll[0], ll[1], shore.land)) || shore.land; if (turn !== this.turn) return;
      const n = core.mobile ? 700 : 1500, r = this._reckon(ll, this.t0, n, 1), hit = touched(r, (la, lo) => shore.name(la, lo)); if (!hit.wet) { this.phase = "anywhere"; this.say("No data here.", "The model leaves this water out. Press the open sea.", [], ""); return; }
      const wait = (first || past ? 2600 : 900) - (performance.now() - began); if (wait > 0 && !core.still) await new Promise((ok) => setTimeout(ok, wait)); if (turn !== this.turn) return;
      this.r = r; this.hit = hit; this.hits = hit.places.map((p) => ({ ...p, starts: 0 })); this._show(r, ll); this.phase = "running"; this.t = 0; this.told = -1;
    } catch (e) { console.warn(e); if (turn === this.turn) { this.phase = "anywhere"; this.say("It did not come.", "The sea and the wind of these days could not be loaded. Press again."); } }
  }
  _reckon(ll, t0, n, seed) { const [cur, air] = this.force.films(ll[0], ll[1], t0, t0 + HOURS), [la, lo] = disc(ll[0], ll[1], WIDE, n); return drift(la, lo, t0, HOURS, cur, air, THINGS.oil, { land: this.landAt, doubt: DOUBT, seed }); }
  _show(r, ll) {
    const { n } = r, pos = new Float32Array(3 * n * (HOURS + 1)); for (let i = 0; i < n; i++) { if (r.when[i] === 0) continue; for (let h = 0; h <= HOURS; h++) if (!(r.fate[i] === LEFT && r.when[i] <= h)) pos.set(latLonToXyz(r.lat[h * n + i], r.lon[h * n + i]), 3 * (h * n + i)); }
    this.dye ||= new Dye(this.core.gl, { n }); this.dye.show({ pos, q: new Float32Array(n).map((_, i) => Math.sqrt((i + 0.5) / n)), hours: HOURS, lat: ll[0], lon: ll[1], km: 26, t0: 0, ink: "yours" });
  }
  _clock() { const h = Math.floor(this.t); if (h === this.told) return; this.told = h; const s = this.hit.first, near = this.hits.filter((p) => p.first <= h); this.quiet.clock(`${h} hours`, near.length ? `The first specks touch land: ${near.sort((a, b) => a.first - b.first)[0].name || "a coast"}.` : "Current and wind take it along. The cloud is as wide as our doubt, not as the oil.", [], s === null || h < s ? "" : `${Math.round((100 * near.reduce((a, p) => a + p.n, 0)) / this.hit.wet)} of 100 specks belong to coasts it has reached.`); }
  _landed() {
    this.phase = "landed"; const { hit, r } = this, names = named(hit.places), near = (this.towns = this._towns(hit.places)), mid = this._middle(r), far = R_KM * angleBetween(this.from, mid), acts = [[`was that luck? ask ${this.starts()} times`, () => this.month(), true], ["somewhere else", () => this.anywhere()]], doubt = "One possible way, not a forecast and no map of danger. Tried on nine real spills, this model came no closer than saying that oil stays where it is. It also takes nothing away: of a light oil, two established models have 64 and 41 of 100 parts left after three days.";
    if (hit.first === null) this.say("It stays at sea.", `After three days it is ${far < 15 ? "hardly anywhere else" : `${km(far)} away`}, spread over ${km(this._spread(r, mid))}.`, acts, doubt); else this.say(hit.first <= 1 ? "Land, almost at once." : `Land after ${hit.first} hours.`, `Within three days ${Math.max(1, Math.round(100 * hit.share))} of 100 specks touch a coast: ${names.slice(0, 3).join("; ") || "one without a name in our data"}.${near.length ? ` People live there: ${near.map((t) => t[0]).join(", ")}.` : ""}`, acts, doubt);
    this._frameAll([this.from, mid, ...hit.places.map((p) => p.at)]);
  }
  _middle(r) { const c = [0, 0, 0]; for (let i = 0; i < r.n; i++) if (r.when[i] !== 0) latLonToXyz(r.lat[HOURS * r.n + i], r.lon[HOURS * r.n + i]).forEach((v, k) => (c[k] += v)); const l = Math.hypot(...c) || 1; return xyzToLatLon(...c.map((v) => v / l)); }
  _spread(r, mid) { const d = []; for (let i = 0; i < r.n; i++) if (r.when[i] !== 0) d.push(R_KM * angleBetween(mid, [r.lat[HOURS * r.n + i], r.lon[HOURS * r.n + i]])); d.sort((a, b) => a - b); return 2 * (d[Math.floor(0.9 * d.length)] || 0); }
  _frameAll(all) { const far = Math.max(40, ...all.map((p) => R_KM * angleBetween(this.from, p))); if (this.core.still || this.core.cam.fly) return; this.core.flyTo(this.from[0], this.from[1], this.far(clamp((2.9 * far) / R_KM, 0.1, 0.9)), 1.6); }

  starts() { const { force } = this; return Math.max(1, Math.min(STARTS, Math.floor((force.last - HOURS - force.first) / EVERY) + 1)); }
  // The largest towns within 15 km of a coast it touched, the largest first.
  _towns(places, most = 2) { const m = new Map(); for (const p of places.slice(0, 300)) for (const t of this.shore.near(p.at[0], p.at[1], 15)) m.set(t[0], t); return [...m.values()].sort((a, b) => b[3] - a[3]).slice(0, most); }
  // The same place, a start every twelve hours for a week: how much of the answer was the weather of one day?
  async month() {
    const { core, force, from } = this, turn = ++this.turn; this.phase = "loading"; const n = this.starts(), last = force.first + EVERY * (n - 1) + HOURS; this.say("Again, twelve hours later.", "Fetching ten days of sea and wind."); 
    try {
      await force.load(force.first, last, (s) => { if (turn === this.turn) this.quiet.still(`Ten days: ${Math.round(100 * s)}%`); }, from); if (turn !== this.turn) return; const runs = [], all = new Map();
      for (let k = 0; k < n; k++) {
        const r = this._reckon(from, force.first + EVERY * k, core.mobile ? 120 : 240, 100 + k), h = touched(r, (la, lo) => this.shore.name(la, lo)), way = Array.from({ length: 13 }, (_, j) => { const c = [0, 0, 0]; for (let i = 0; i < r.n; i++) if (r.when[i] !== 0) latLonToXyz(r.lat[6 * j * r.n + i], r.lon[6 * j * r.n + i]).forEach((v, q) => (c[q] += v)); const l = Math.hypot(...c) || 1; return xyzToLatLon(...c.map((v) => v / l)); });
        const few = 0.01 * h.wet; runs.push({ way, share: h.share, first: h.first, land: h.share > 0.01 }); for (const p of h.places) { if (p.n < few && h.share <= 0.01) continue; const key = `${Math.round(p.at[0] * 10)}/${Math.round(p.at[1] * 10)}`, q = all.get(key) || { ...p, n: 0, starts: 0 }; q.starts++; q.n += p.n; q.first = Math.min(q.first, p.first); all.set(key, q); }
        this.runs = runs; this.hits = [...all.values()]; this.quiet.still(`Start ${k + 1} of ${n}`); await new Promise((ok) => requestAnimationFrame(ok)); if (turn !== this.turn) return;
      }
      this.phase = "month"; this.towns = this._towns(this.hits); this.dye?.clear(); const land = runs.filter((r) => r.land).length, by = new Map(); for (const [k] of all) { const p = all.get(k); if (p.name) by.set(p.name, Math.max(by.get(p.name) || 0, p.starts)); } const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 3);
      const acts = [["somewhere else", () => this.anywhere(), true], ["the first one again", () => this.pour(from, this.spill)]], fine = `${n} starts, twelve hours apart, in one January. Another season has other winds. An experiment, not a map of danger.`;
      this.say(land === 0 ? "Never a coast." : land === n ? "Every time a coast." : `${land} times out of ${n}.`, land === 0 ? `${n} times it stays at sea for three days.` : `${land === n ? "Whenever it had begun, some of it touches land within three days" : "So often some of it touches land within three days; the other times it stays at sea"}. Most often: ${top.map(([a, b]) => `${a} (${b})`).join("; ") || "coasts without a name in our data"}.`, acts, fine); this._frameAll([...runs.map((r) => r.way.at(-1)), ...this.hits.map((p) => p.at)]);
    } catch (e) { console.warn(e); if (turn === this.turn) { this.phase = "landed"; this.say("It did not come.", "Ten days of sea and wind could not be loaded.", [["again", () => this.month(), true], ["somewhere else", () => this.anywhere()]]); } }
  }

  // ---------------------------------------------------------------- pictures
  draw(view, scale, px) { if (this.dye?.run && ["running", "landed", "loading"].includes(this.phase)) this.dye.draw(view, this.t, scale, px); }
  ink(ink) {
    const { core } = this, now = performance.now(), g = ink._on(); if (!this.e) return;
    if (this.phase === "summer" || this.phase === "counted") {
      const h = DAY0 + 24 * this.day, over = this.phase === "counted", shut = this._shut(over ? 60 : this.day); if (shut && (over || this.day > 17)) for (const r of shut.rings) ink.path([...r, r[0]], { color: over ? "rgba(243,246,247,0.22)" : "rgba(243,246,247,0.7)", width: 1.2, halo: false });
      if (!over) DRAW.shapes(ink, this.images, { t: h, last: 60 }); DRAW.marks(ink, this.coast, { t: over ? Infinity : h }); if (!over && this.day < 88) { const k = core.still ? 0.4 : (now / 1700) % 1; g.globalAlpha = 1 - k; ink.dot(this.e.source.lat, this.e.source.lon, { r: 5 + 16 * k, fill: null, ring: "#fff", width: 1.6 }); g.globalAlpha = 1; } ink.dot(this.e.source.lat, this.e.source.lon, { r: 3.4, fill: "#fff", ring: "#04060a" });
      this._animals(g, over ? Infinity : this.day); this.pulses = this.pulses.filter((p) => now - p.born < 700); for (const p of this.pulses) { const k = (now - p.born) / 700; g.globalAlpha = 1 - k; ink.dot(...p.at, { r: 2 + 9 * k, fill: null, ring: "#fff", width: 1.2 }); } g.globalAlpha = 1; return;
    }
    if (this.phase === "anywhere") { const free = []; for (const p of this.past) { const q = ink.dot(...p.at, { r: 5, fill: "rgba(4,6,10,0.6)", ring: "#fff", width: 1.8 }); if (q && !core.mobile && !free.some((f) => Math.abs(f[1] - q[1]) < 17 && Math.abs(f[0] - q[0]) < 150) && free.push(q)) ink.text(`${p.name} ${p.year}`, q[0] + 10, q[1], { size: 12.5, color: "#dfe5e8" }); } return; }
    if (!this.from) return; const all = this.runs ? this.runs.length : 0;
    // Coasts it touched: what a visitor let happen is magenta; the more of the starts, the heavier.
    for (const p of this.hits) { if (!this.runs && p.first > this.t) continue; const s = this.runs ? p.starts / all : clamp(p.n / this.hit.wet / 0.05, 0.2, 1); ink.dot(...p.at, { r: 2.4 + 4.4 * Math.sqrt(s), fill: `rgba(242,85,155,${0.45 + 0.5 * s})`, ring: "#04060a", width: 0.8 }); }
    if (this.runs) for (const r of this.runs) { ink.path(r.way, { color: `rgba(242,85,155,${r.land ? 0.9 : 0.5})`, width: 1.5, halo: false }); ink.dot(...r.way.at(-1), { r: 3, fill: r.land ? MINE : "#04060a", ring: MINE, width: 1.4 }); }
    if (["landed", "month"].includes(this.phase)) for (const t of this.towns) { const q = core.locate(t[1], t[2]); if (q) { ink.dot(t[1], t[2], { r: 2.4, fill: "#fff" }); ink.text(t[0], q[0] + 8, q[1], { size: 13, color: "#fff" }); } }
    ink.dot(...this.from, { r: 6, fill: "#04060a", ring: this.spill ? "#fff" : MINE, width: 2 });
  }
  // Seven thousand marks: their places on the screen are worked out again only when the view has moved.
  _animals(g, day) {
    const { cam } = this.core, key = `${cam.lat.toFixed(4)}/${cam.lon.toFixed(4)}/${cam.dist.toFixed(5)}/${innerWidth}/${innerHeight}/${this.core.fitted}`, { found } = this.life; if (this.cache.key !== key || cam.fly) this.cache = { key, at: found.map((f) => this.core.locate(...f.at)) }; const s = clamp(0.34 / (cam.dist - 1), 1.1, 4);
    for (const oil of [false, true]) { g.fillStyle = oil ? OIL : "rgba(255,255,255,0.85)"; g.beginPath(); for (let i = 0; i < found.length && found[i].day <= day; i++) { const p = this.cache.at[i]; if (!p || (found[i].oil === 1) !== oil) continue; g.moveTo(p[0] + s, p[1]); g.arc(p[0], p[1], found[i].kind ? s * 1.5 : s, 0, 7); } g.fill(); }
  }
}
