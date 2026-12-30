// Plastic, on the same sea as the dye and the oil. It begins off Cornwall, where the first great tanker broke in 1967 and a ship lost its containers
// thirty years later: five things go in at one place, and what they are made of decides where they end. Then where it comes from, how it
// turns with the monsoon, where three models gather it, where anybody has looked, what hangs beneath, and what would change it.
//
// All numbers come out of web/data/shores/plastic.json (scripts/build_plastic.py), results of branch research/marine-plastic-pollution. What may be
// said was fixed beforehand: docs/experiments/journey-plan.md, P. White beads are plastic, orange is where nets were pulled, turquoise is computed, magenta is what the visitor lets happen.
// Everything follows from the second one is at, so it can be halted, run again, and entered anywhere.
import { el } from "./ui.js";
import { km, reading } from "./parts.js";
import { fetchLimited } from "./chunk.js";
import { Motes } from "./veils.js";
import { Dye } from "./dye.js";
import { Mixed, caught } from "./mixed.js";
import { drawPieces, handful } from "./pieces.js";
import { room } from "./block.js";
import { eyeFor, dayLine } from "./north.js";
import { INK } from "./event-draw.js";
import { Week, Stack, RANGE, YEAR, EVEREST, SHARE, towers, TOWER, people, crowdOf } from "./weigh.js";
import { drift, disc, THINGS, ASHORE, LEFT } from "./drift-engine.js";
import { Forcing } from "./drift-data.js";
import { loadShore } from "./shore.js";
import { angleBetween, latLonToXyz, xyzToLatLon, EARTH_RADIUS_M } from "./geo.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, num = (x, a, b) => typeof x === "number" && Number.isFinite(x) && x >= a && x <= b, R_KM = EARTH_RADIUS_M / 1000, MINE = "#f2559b", n0 = (x) => Math.round(x).toLocaleString("en-GB").replace(/,/g, "\u202f");
// part: what follows when somebody does not want to wait (NEXT). run: from which hour, day or model to which.
export const BEATS = [
  { id: "lego", part: "things", sec: 8.8 }, { id: "five", part: "things", sec: 10.6, run: [0, 144], goes: true }, { id: "matter", part: "things", sec: 12.6, run: [144, 240], went: true },
  { id: "mouths", part: "from", sec: 11.6 }, { id: "week", part: "from", sec: 10.4, run: [0, 7] }, { id: "stack", part: "from", sec: 13.6, run: [0, 1] }, { id: "january", part: "from", sec: 11.5, run: [0, 234] }, { id: "july", part: "from", sec: 11.5, run: [0, 234] },
  { id: "gather", part: "where", sec: 16.2, run: [0, 2] }, { id: "nets", part: "where", sec: 13 },
  { id: "calm", part: "beneath", sec: 12 }, { id: "wind", part: "beneath", sec: 10 }, { id: "grown", part: "beneath", sec: 15.4, run: [20, 62] },
  { id: "asnow", part: "source", sec: 11.2, run: [2020, 2050] }, { id: "sea", part: "source", sec: 7.2 }, { id: "less", part: "source", sec: 10.4, run: [2020, 2050] }, { id: "bags", part: "source", sec: 14 },
];
const WEIGHED = ["week", "stack"];      // drawn at one scale, in place of the globe (weigh.js)
export const NEXT = { things: "where does it come from?", from: "where does it go?", where: "and beneath?", beneath: "what would change it?" };
export const LONG = BEATS.reduce((a, b) => a + b.sec, 0);
export const begins = (id) => { let a = 0; for (const b of BEATS) { if (b.id === id) return a; a += b.sec; } return LONG; };
// Which beat, how far through it (x), since how many seconds, and the hour, day or year that belongs to it. The first moment stands, the last sixth too; but
// what goes on into the next beat does not stop between them, so that something moves while the words are read.
export function at(s) { let i = 0, a = 0; while (i < BEATS.length - 1 && s >= a + BEATS[i].sec) a += BEATS[i++].sec; const b = BEATS[i], x = clamp((s - a) / b.sec, 0, 1), w = b.went ? 0 : 0.8, y = clamp((s - a - w) / ((b.goes ? 1 : 0.84) * b.sec - w), 0, 1); return { i, b, x, since: s - a, run: b.run ? b.run[0] + (b.run[1] - b.run[0]) * y : null }; }

export const KINDS = { deep: ["water, 15 m down", "#7f9bd6"], water: ["water", "#ff8f73"], oil: ["oil", "#f0a83a"], bottle: ["plastic", "#ffffff"], foam: ["foam", "#bfe9ff"] };
// The coasts off which the six go in. Names stand here, on the land, and a dotted line leads out to where the pieces were let go.
export const COAST = { Indus: [24, 67.45], Mumbai: [18.95, 72.82], Kochi: [9.97, 76.24], "Sri Lanka": [5.95, 80.55], Godavari: [16.4, 81.95], Ganges: [21.8, 89.5] };
export const PATHS = { bau: "if it goes on as now", sea: "cleaning the open sea alone", mouths: "half held back at 1 000 rivers", source: "far less made, used and lost" };

export function readPlastic(d) {
  const bad = (m) => { throw new Error(`plastic.json: ${m}`); }, place = (p) => Array.isArray(p) && num(p[0], -90, 90) && num(p[1], -360, 360), way = (w) => Array.isArray(w) && w.length > 1 && w.length < 200 && w.every(place); if (d?.format !== "pelagos-plastic" || d.version !== 1) bad("unknown format");
  if (!place(d.things?.at) || !Object.keys(KINDS).every((k) => { const t = d.things.ways[k]; return way(t?.way) && num(t.km, 0, 5000) && num(t.ashore, 0, 100) && num(t.three, 0, 100); })) bad("the five things");
  if (!Array.isArray(d.monsoon) || !d.monsoon.length || !d.monsoon.every((m) => typeof m.name === "string" && place(m.at) && num(m.turn, 0, 180) && way(m.jan.way) && way(m.jul.way) && num(m.jan.ashore, 0, 100) && num(m.jul.ashore, 0, 100))) bad("the monsoon");
  if (!Array.isArray(d.mouths?.at) || d.mouths.at.length > 5000 || !d.mouths.at.every((m) => place(m) && num(m[2], 0, 1))) bad("the mouths");
  const n = d.models?.specks?.[0]?.length, g = d.models?.grid; if (!(n > 100 && n < 20000) || d.models.specks.length !== 3 || !d.models.specks.every((s) => s.length === n && s.every(place)) || !Array.isArray(g) || g.length !== 6 || typeof d.models.value !== "string") bad("the models");
  const v = Uint8Array.from(atob(d.models.value), (c) => c.charCodeAt(0)); if (v.length !== 3 * g[2] * g[5]) bad("the models' values"); d.models.v = v; if (!num(d.nets?.blank, 0, 1) || !d.nets.at.every((q) => place(q) && num(q[2], 1, 1e5) && num(q[3], 0, 1e6))) bad("the nets");
  const k = d.deep; if (!k || k.winds.length !== k.mix.length || !k.mix.every((x) => num(x, 0, 1)) || !["one", "ten"].every((s) => k.sink[s].length === k.days.length && k.sink[s].every((x) => num(x, 0, 6000)))) bad("the depths");
  if (!Object.keys(PATHS).every((s) => ["p05", "p50", "p95"].every((q) => d.futures?.runs?.[s]?.[q]?.length === 31 && d.futures.runs[s][q].every((x) => num(x, 0, 1e6))))) bad("the futures"); return d;
}
// What is known of a place: how many nets were pulled there, what they caught, and what the three models say, pieces per km2.
export function askedAt(d, lat, lon) {
  const [la0, dla, nla, lo0, dlo, nlo] = d.models.grid, r = clamp(Math.round((lat - la0) / dla), 0, nla - 1), c = ((Math.round((lon - lo0) / dlo) % nlo) + nlo) % nlo, at = [la0 + r * dla, lo0 + c * dlo], net = d.nets.at.find((q) => q[0] === at[0] && q[1] === at[1]), says = [0, 1, 2].map((k) => { const v = d.models.v[k * nla * nlo + r * nlo + c]; return v ? 10 ** (v / 20) : 0; }); return { at, nets: net?.[2] ?? 0, caught: net?.[3] ?? null, says };
}
// Along a way of [lat, lon] with equal steps: the part walked so far, and where one is.
export function walked(way, x) { const q = clamp(x, 0, 1) * (way.length - 1), i = Math.min(way.length - 2, Math.floor(q)), f = q - i, p = [0, 1].map((k) => way[i][k] + (way[i + 1][k] - way[i][k]) * f); return [...way.slice(0, i + 1), p]; }
// A way through the same points without corners: between two of them it bends as those before and after ask (Catmull and Rom).
export function bent(way, k = 5) { const out = []; for (let i = 0; i < way.length - 1; i++) { const [a, b, c, d] = [way[Math.max(0, i - 1)], way[i], way[i + 1], way[Math.min(way.length - 1, i + 2)]]; for (let j = 0; j < k; j++) { const t = j / k; out.push([0, 1].map((q) => b[q] + 0.5 * t * (c[q] - a[q] + t * (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q] + t * (3 * (b[q] - c[q]) + d[q] - a[q]))))); } } out.push(way.at(-1)); return out; }
const pc = (v) => Math.round(v), tenth = (v) => (v / 1000).toFixed(v < 9950 ? 1 : 0);

// The futures, counted out in beads on the globe: so many for the thousand tonnes of a year. They lie where one model has the plastic of today; only their number changes.
export const EACH = 20, BEAD = `A bead: ${EACH}\u202f000 tonnes, placed as one model has them.`;
export function beads(b, x, runs) { const end = (k) => runs[k].p50.at(-1), y = ease((x - 0.04) / 0.3), z = ease((x - 0.4) / 0.32), v = b.id === "asnow" ? runs.bau.p50[Math.min(30, Math.round(30 * clamp((x - 0.12) / 0.62, 0, 1)))] : b.id === "sea" ? end("sea") : b.id === "less" ? end("sea") + (end("mouths") - end("sea")) * y + (end("source") - end("mouths")) * z : end("source"); return v / EACH; }
export const LEGO = ["13 February 1997.", "A wave sweeps 62 containers off a ship. In one: nearly five million pieces of Lego.", ""];
export function said(b, d) {
  if (b.id === "lego") return LEGO;
  const w = d.things.ways, f = d.futures.runs, end = (k) => `${tenth(f[k].p50.at(-1))}`, model = "Computed, not measured.";
  return {
    five: ["The same water, 2022.", "Five things go in at one place, in the same hour. Ten days pass.", `${model} Currents: HYCOM. Wind and waves: ERA5.`],
    matter: ["What it is made of decides.", `Nearly all foam, and ${pc(w.bottle.ashore)} of 100 pieces floating like a bottle reach land in three days. The water never does.`, model],
    mouths: ["Oil is an accident. This comes every day.", "Every light is a river that brings plastic: together about a million tonnes a year.", "A modelled estimate: 0.8 to 2.7 million."],
    week: ["One week of it.", "It weighs more than two and a half Eiffel Towers of iron.", "By weight, not size. A bead: 10 tonnes."],
    stack: ["Stack them.", `A year of plastic, weighed in towers, stands ${tall(YEAR)} kilometres high: ${["", "", "", "", "four", "five", "six"][Math.round((1000 * tall(YEAR)) / EVEREST)]} times Mount Everest.`, `By weight, not size. The same estimate allows ${tall(RANGE[0])} to ${tall(RANGE[1])} kilometres.`],
    january: ["January.", "Small pieces go in off six coasts. The winter monsoon blows from the land, and they are mostly carried out.", `${model} Ten days in 2022.`],
    july: ["July.", "The monsoon has turned. At four of the six places the plastic goes the other way now.", `${model} Ten days in 2022, not a climate.`],
    gather: ["Where does it stay?", "Three models agree on the great slow wheels of the ocean, and on little else. There is no island: most pieces are smaller than a grain of rice.", "One after the other. Twice as thick: four times as many."],
    nets: ["And who has looked?", `Orange: where somebody has pulled a net and it is on record. In ${pc(100 * d.nets.blank)} of 100 parts of the sea nobody has.`, "NOAA's collection. Dark does not mean clean."],
    calm: ["A net takes the top of the sea.", "The uppermost 15 centimetres. On a calm day that is nearly all that floats.", "Pieces of 2 mm, by a formula. Waves are drawn."],
    wind: ["Then comes the wind.", "It stirs them under, and the same net misses nine of ten.", "Pieces of 2 mm, by a formula. Waves are drawn."],
    grown: ["And then the sea grows on it.", "After about a month small pieces are heavy with algae, and sink. Hundreds of metres down, in the dark, they lose them and rise again.", "One model. Nobody has watched it happen."],
    asnow: ["If it goes on as now.", `About three million tonnes drift or lie on coasts today. By 2050: ${end("bau")}.`, BEAD],
    sea: ["Clean only the open sea?", `${end("sea")} million. The rivers go on.`, BEAD],
    less: ["Turn it down where it begins.", `Half held back at a thousand rivers: ${end("mouths")} million. Far less made, used and lost: ${end("source")}.`, BEAD],
    bags: ["It has begun.", "Where American towns stopped handing out plastic bags, they are a quarter to a half less of what is picked up on the shore.", ""],
  }[b.id];
}

const tall = (t) => Math.round((towers(t) * TOWER.high) / 1000);
let data = null;
export function warm() { data ||= fetchLimited("data/shores/plastic.json", 1e6).then((b) => readPlastic(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(b)))); data.catch(() => { data = null; }); return data; }

export const HOURS = 120;
export class PlasticStory {
  constructor(quiet) { Object.assign(this, { quiet, core: quiet.core, on: false, phase: "", s: 0, told: "", solo: false, mine: null, light: { mouths: 0, specks: 0, nets: 0 }, turn: 0, flow: 0, look: null }); this.cv = el("canvas", { class: "trace dots", width: "640", height: "310", role: "img" }); }
  name = "plastic";
  get near() { return this.phase === "story" && ["things"].includes(at(this.s).b.part) && this.s > 3; }
  get credit() { const p = this.phase === "yours" ? "yours" : at(this.s).b.part; return { things: "Currents: HYCOM, the moving lines too, those of 1 to 11 January 2022. Wind, waves: ERA5. Computed, no forecast.", yours: "Currents: HYCOM. Wind: ERA5, 3 % of it, as for a bottle. Pieces drawn far too large. Not a forecast.", from: WEIGHED.includes(at(this.s).b.id) ? "Rivers: Meijer et al. 2021, a model. The tower, 7\u202f300 tonnes of iron: toureiffel.paris." : "Rivers: Meijer et al. 2021, a model; the 1\u202f500 largest. Ways: HYCOM, ERA5, 2022.", where: at(this.s).b.id === "nets" ? "Nets on record: NOAA NCEI." : "Models of van Sebille, Maximenko and Lebreton (van Sebille et al. 2015).", beneath: "Mixing: Kukulka et al. 2012. Growth: Kooi et al. 2017. Formulas, no measurement.", source: at(this.s).b.id === "bags" ? "A share, from 45\u202f067 clean-ups. Papp and Oremus, Science, 2025." : "Middle of 100 runs, the band holds 90. Scenarios after Kaandorp 2023, Meijer 2021 and Lau 2020, not a forecast." }[p]; }
  say(...a) { this.quiet.say(...a); }

  async open() {
    const { core } = this; this.on = true; this.phase = "coming"; this.trail ??= core.S.trail; this._sea(0); core.setPlaying(false); const from = angleBetween([core.cam.lat, core.cam.lon], [49.6, -7]); this.say(LEGO[0], LEGO[1]); core.flyTo(...this._start(), core.still ? 0.01 : from > 0.3 ? 2.8 : 1.8);
    try { this.d = await warm(); } catch (x) { console.warn(x); if (!this.on) return false; this.phase = "broken"; this.say("It cannot be shown here.", "The results could not be loaded.", []); this.quiet.world.ready(8); return false; } if (!this.on) return false; this.bent ??= new Map([...Object.values(this.d.things.ways), ...this.d.monsoon.flatMap((m) => [m.jan, m.jul])].map((w) => [w, bent(w.way)]));
    const { gl } = core, top = this.d.mouths.at.length * (1000 / 1500), mote = (m, i) => ({ at: [m[0], m[1]], day: 0.8 * ((i * 0.618) % 1), size: 0.55 + 2.2 * m[2], ink: 0, light: 0.5 + 0.5 * m[2] }); this.mouths = [new Motes(gl, this.d.mouths.at.slice(0, top).map(mote)), new Motes(gl, this.d.mouths.at.slice(top).map(mote))];      // the thousand largest can be held back, the others not
    this.nets = new Motes(gl, this.d.nets.at.map(([la, lo, n]) => ({ at: [la, lo], day: 0.9 * ((la * 0.37 + lo * 0.113) % 1 + 1) / 2, size: 0.6 + 0.35 * Math.log10(n), ink: 0, light: 0.95 })));
    const { specks } = this.d.models, n = specks[0].length, pos = new Float32Array(9 * n); specks.forEach((p, k) => p.forEach((q, i) => pos.set(latLonToXyz(...q), 3 * (k * n + i)))); this.dye = new Dye(gl, { n, pieces: true }); this.dye.show({ pos, q: new Float32Array(n).map((_, i) => ((i * 0.618) % 1)), hours: 2, space: 42, t0: 0, ink: "computed" });
    core.setGuest({ tap: (ll, x, y) => this.press(ll, x, y), frame: (dt) => this.step(dt), draw: (view, scale, px) => this.draw(view, scale, px), solo: () => this.solo }); this.phase = "story"; this.quiet.follow(() => this._view(), 0); return true;
  }
  close() { const { core } = this; this.on = false; this.turn++; this.quiet.follow(null); for (const x of [...(this.mouths ?? []), this.nets]) x?.dispose?.(); this.core.S.trail = this.trail; this.core.S.stride = 1; this.dye?.clear(); this.crowds?.forEach((c) => c.clear()); this.mixed?.dispose(); this.mixed = null; this.solo = false; if (core.guest) core.setGuest(null); }
  enter() { this._back(0); }

  // ---------------------------------------------------------------- where one looks from
  _start() { const { cam } = this.core, W = innerWidth, H = innerHeight, r = room(); return eyeFor({ ...r, h: r.h - 20 }, W, H, cam.shift, [49.6, -7], [78e3, 20e3], [250e3, 190e3]); }
  _frame(at, wide, high) { const r = room(); return eyeFor({ ...r, h: r.h - 20 }, innerWidth, innerHeight, this.core.cam.shift, at, [0, 0], [wide, high]); }
  // One of the six places, near enough to see the coast, where the pieces go in, and both ways they take.
  _near(m) { const p = [COAST[m.name] ?? m.at, m.at, ...m.jan.way, ...m.jul.way], la = p.map((q) => q[0]), lo = p.map((q) => q[1]), a = Math.min(...la), b = Math.max(...la), c = Math.min(...lo), d = Math.max(...lo); return this._frame([(a + b) / 2, (c + d) / 2], Math.max(300e3, 1.5 * (d - c) * 111e3 * Math.cos((a * Math.PI) / 180)), Math.max(240e3, 1.5 * (b - a) * 111e3)); }
  _view() {
    const { core } = this, whole = core.fitted, { b, x } = this._now(), turning = (id, lat, from, to) => [lat, from + (to - from) * x, whole];
    switch (b.id) {
      case "lego": { const [la, lo, far] = this._start(); return [la, lo, 1 + (far - 1) * (core.still ? 1 : 1.5 - 0.5 * ease(x))]; }      // it draws nearer all the while, so that nothing stands still and nothing jumps when the five go in
      case "five": case "matter": return this._start();
      case "mouths": return turning("mouths", 14, 30, 86);
      case "week": case "stack": case "january": case "july": return this.look ? this._near(this.look) : this._frame([13.4, 78.8], 2750e3, 2750e3);
      case "gather": return x < 0.12 ? [10, 92, whole] : [12, 92 + 128 * ease((x - 0.1) / 0.9), whole];
      case "nets": return turning("nets", 14, 220, 318);
      case "bags": return [12 + 14 * ease(2.2 * x), 116.5 + 146 * ease(2.2 * x), whole];      // over to where it was counted
      default: return b.part === "source" ? [12, 72 + (core.still ? 20 : 1.5 * (this.s - begins("asnow"))), whole] : [14, 318, whole];
    }
  }

  // ---------------------------------------------------------------- the story
  get progress() { return this.phase === "yours" ? 1 : clamp(this.s / LONG, 0, 1); }
  seek(x) { if (this.d) this._back(clamp(x, 0, 0.995) * LONG); }
  // To the moment at which a part begins, or any other.
  _back(s) { if (!this.d) return; const { core } = this; this.turn++; core.melt(0.9); this.crowds?.forEach((c) => c.clear()); Object.assign(this, { phase: "story", s, told: "", mine: null, from: null, asked: 0, look: null, over: false, come: false }); this.quiet.world.wait = null; this.quiet.anchor = null; this._sea(this.flow, core.S.stride); core.setPlaying(false); this.quiet.follow(() => this._view(), 1.6); }
  way() { if (this.phase !== "story" || !this.d) return null; const { b } = at(this.s), k = BEATS.findIndex((q, i) => i > BEATS.indexOf(b) && q.part !== b.part); return k > 0 ? [NEXT[b.part], () => this._back(begins(BEATS[k].id))] : null; }
  // For eyes that want no motion every picture stands as it will be in the end, as long as its words do; the three models come one after the other.
  _now() { const T = at(this.s), { b, run } = T; return this.core.still ? { ...T, x: 0.9, run: run === null ? null : b.id === "gather" ? Math.min(2, Math.floor(1.5 * run)) : b.run[1] } : T; }
  // The currents under the five things: how strongly they show, 0 to 1. They are those of the hour the picture is at, as far as they reach.
  _sea(x, stride = 1) { const { core } = this; core.S.stride = stride; const on = x > 0.02; if (on !== !!core.S.scene.current || !this.flowing) { this.flowing = true; core.setScene(on ? { current: true } : {}, { fresh: true }); } this.flow = x; core.S.trail = this.trail * x; }
  _hour(h) { const { S, src } = this.core, t = src.ocean?.times; if (t?.length) S.t = Math.min(t[0] + h, t.at(-1) - 0.5); }      // at the very last hour nothing moves any more
  step(dt) {
    if (!this.on || !this.d) return; const { core, quiet } = this, still = core.still; this.clock = (this.clock || 0) + (still || quiet.paused ? 0 : dt); if (this.phase === "yours") { this._hour(this.hours ?? 0); if (!quiet.paused && this.hours !== undefined && this.hours < HOURS) { this.hours = Math.min(HOURS, this.hours + dt * (still ? 200 : 12)); this._tell(); } return; }
    const run = !quiet.paused && dt > 0; if (this.asked > 0) { if (run) this.asked -= dt; if (this.asked <= 0) { if (this.come) { this.come = false; core.melt(0.9); } this.told = ""; quiet.anchor = null; if (this.look) { this.look = null; if (core.cam.hands === quiet.hands) quiet.follow(() => this._view(), 1.4); } } }
    else if (run && !this.mine) { const was = this.s; this.s = Math.min(LONG, this.s + dt); const a = at(was).b.part, b = at(this.s).b.part; if (a !== b && (a === "beneath" || b === "beneath")) core.melt(1.2); const p = at(was).b.id, q = at(this.s).b.id; if (p !== q && (WEIGHED.includes(p) || WEIGHED.includes(q))) core.melt(1.2); }
    const T = this._now(), { b, run: hour } = T, k = still ? 1 : 1 - Math.exp(-dt * 1.7), want = { mouths: b.id === "mouths" ? 1 : b.part === "from" ? 0.5 : b.part === "source" ? 1 : 0, specks: b.id === "gather" || b.part === "source" ? 1 : 0, nets: b.id === "nets" ? 1 : 0 }; for (const q in want) this.light[q] += (want[q] - this.light[q]) * k;
    const sea = b.part === "things" ? 1.3 : 0; if (sea !== this.flow) this._sea(still || Math.abs(sea - this.flow) < 0.01 ? sea : this.flow + (sea - this.flow) * (1 - Math.exp(-dt * 2.4)), sea ? 3 : 1);      // weak water off Cornwall: drawn stronger, or nobody sees it
    if (sea) this._hour(b.id === "lego" ? 0 : ["five", "matter"].includes(b.id) ? hour ?? 0 : 240);
    this.solo = b.part === "beneath" || WEIGHED.includes(b.id); if (b.part === "beneath" || b.id === "nets") this.mixed ||= new Mixed(core.gl, this.d.deep); if (b.part === "beneath") this._stir(dt, T, still);
    if (this.asked > 0 || this.mine) return; if (this.told !== b.id) { this.told = b.id; this.over = false; } const [title, text, small] = said(b, this.d), chart = b.part === "source" && b.id !== "bags"; if (chart) this._chart(T); quiet.clock(title, text, chart ? [this.cv] : this.over ? this._more() : WEIGHED.includes(b.id) ? this._since() : [], small);
    if (this.s >= LONG && !this.over) { this.over = true; quiet.talk = ""; quiet.clock(title, text, this._more(), small); quiet.world.ready(2.6, null, "", true); }
  }
  // The same amount told by one's own time: what has come since this page was opened, counted on while one looks.
  _since() { return (this.since_ ||= [["and since I came here?", () => { const { core, quiet } = this, n = people(performance.now() / 1000); core.melt(0.9); quiet.world.wait = null; this.come = true; const w = ["Since you came here.", `The rivers have brought plastic as heavy as ${n0(n)} people. One more every ${Math.round(70 / SHARE)} seconds.`, [], "People of 70 kg. A modelled mean of the year."]; this.asked = reading(w[0], w[1], w[3]) + 5; this.say(...w); }]]); }
  _more() { return (this.more ||= [["another wind", () => this._wind()], ["let plastic go yourself", () => this._pick()]]); }
  _stir(dt, { b, run }, still) { const m = this.mine; this.mixed.step(dt, m ? [0, m.wind] : [b.id === "wind" ? 0 : 2, b.id === "wind" ? 8 : 2], !m && b.id === "grown" ? run : null, still); }

  // ---------------------------------------------------------------- the visitor's hand
  // Another wind over the net.
  _wind() {
    const { quiet, core, d } = this; core.melt(1.2); this.s = begins("wind") + 1; this.solo = true; this.mine = { wind: 8 }; quiet.world.wait = null; const winds = d.deep.winds.filter((w) => w > 0), range = el("input", { type: "range", min: "0", max: `${winds.length - 1}`, step: "1", value: `${winds.indexOf(8)}`, "aria-label": "the wind" }), out = el("output");
    const acts = [el("label", { class: "blow" }, out, range), this._more()[1]], tell = () => { const w = (this.mine.wind = winds[+range.value]), n = Math.round(100 * caught(d.deep.mix[d.deep.winds.indexOf(w)], d.deep.rise.two)); out.textContent = `${w} m/s`; range.setAttribute("aria-valuetext", out.textContent); quiet.clock("How much does the net see?", `${n} of 100 pieces that float within five metres.`, acts, "Pieces of 2 mm, by a formula (Kukulka 2012). Waves are drawn."); };
    range.addEventListener("input", () => { tell(); quiet.world.touch(); }); tell(); quiet.world.ready(14);
  }
  _pick() { this._back(0); this.phase = "yours"; this.hours = undefined; this.from = null; const { core, quiet } = this; quiet.follow(null); this._sea(0.55); core.setPlaying(true); core.flyTo(24, -40, core.fitted, core.still ? 0.01 : 2.2); this.say("From where?", `${core.touch ? "Touch" : "Press"} the sea. A hundred pieces of plastic go in there, and as much water.`, [], "An experiment in the sea and the wind of January 2022."); quiet.world.ready(24); }
  // What nobody here has an answer for goes back to the stage: it says what is known of the place (point.js).
  press(ll, x, y) {
    if (!this.d || !ll || !["story", "yours"].includes(this.phase)) return true; if (this.phase === "yours") { this.pour(ll); return true; } const { quiet, d } = this, { b } = at(this.s); if (this.solo) return true; quiet.point?.hide();
    const aside = (title, text, small = "", at_ = ll) => { this.asked = reading(title, text, small) + 1; quiet.anchor = { at: at_, rad: 9 }; if (this.over) quiet.world.ready(9); this.say(title, text, [], small); };
    if (b.part === "things") { if (this.s <= 3 || this.core.onLand(...ll)) return false; this.pour(ll); return true; }
    if (b.part === "from") {
      let best = null, far = 34; if (b.id !== "mouths") for (const m of d.monsoon) for (const at_ of [m.at, COAST[m.name], m.jan.way.at(-1), m.jul.way.at(-1)]) { const p = this.core.locate(...at_), e = p ? Math.hypot(p[0] - x, p[1] - y) : 1e9; if (e < far) { far = e; best = m; } } if (!best) return false;
      const { jan, jul } = best, land = (q) => (q.ashore > 0.5 ? `, and ${pc(q.ashore)} of 100 pieces reach a coast` : ""); this.look = best; aside(`${best.name}.`, `They go in ${km(R_KM * angleBetween(COAST[best.name], best.at))} off the coast. Ten days of January move them ${km(jan.km)}${land(jan)}; ten days of July ${km(jul.km)}${land(jul)}.`, "Computed, 2022. The middle of each patch.", best.at); quiet.follow(() => this._view(), 1.4); return true;
    }
    if (b.part === "where" && !this.core.onLand(...ll)) { const q = askedAt(d, ...ll), s = q.says.filter((v) => v > 1), lo = Math.min(...s), hi = Math.max(...s), nets = q.nets ? `${n0(q.nets)} net${q.nets > 1 ? "s" : ""} on record here${q.caught === 0 ? ", and more than half of them came up empty" : ""}.` : "Nobody has pulled a net here that is on record."; aside(q.nets ? "Somebody has looked." : "Nobody has looked.", `${nets} ${s.length < 2 ? "The models say next to nothing about it." : `The most the models say is ${hi / lo < 1.5 ? "about the same as" : `${n0(hi / lo > 30 ? Math.round(hi / lo / 10) * 10 : hi / lo)} times`} the least.`}`, "A square of two degrees, some 200 km wide.", q.at); return true; }
    return false;
  }
  key(k) { if (k === "Escape") { this.quiet.leave(); return true; } if (k === "Enter" && this.phase === "yours" && !/^(BUTTON|A)$/.test(document.activeElement?.tagName)) { const { cam } = this.core; this.pour([cam.lat, cam.lon]); return true; } return false; }
  // Water and plastic at one place, in the same hour, with the very engine that carries the oil of this page. The plastic takes 3 parts of 100 of the wind:
  // that is a thing which stands out of the water like a bottle. Small pieces take next to none, and it says so in the end.
  async pour(ll) {
    const { core, quiet } = this; if (this.loading) return; if (core.onLand(...ll)) { this.say("That is land.", "Press the sea."); return; } const turn = ++this.turn; this.loading = true; quiet.world.wait = null; quiet.follow(null); Object.assign(this, { phase: "yours", hours: undefined, from: ll, solo: false }); this.crowds?.forEach((c) => c.clear()); quiet.anchor = { at: ll, rad: 14 }; this._sea(0.55); core.setPlaying(false); this.say("Plastic, and as much water.", "Fetching five days of currents and wind."); core.flyTo(ll[0], ll[1], 1.06, core.still ? 0.01 : 1.8);
    try {
      this.force ||= new Forcing(core.src.ocean, core.src.ref); const t0 = this.force.first, [shore] = await Promise.all([loadShore(), this.force.load(t0, t0 + HOURS, undefined, ll)]); if (turn !== this.turn) return; const land = (await core.coastAt(ll[0], ll[1], shore.land)) || shore.land; if (turn !== this.turn) return;
      const [cur, air] = this.force.films(ll[0], ll[1], t0, t0 + HOURS), n = 400, go = (windage) => { const [la, lo] = disc(ll[0], ll[1], 5, n); return drift(la, lo, t0, HOURS, cur, air, THINGS.oil, { land, windage, seed: 1 }); }, runs = [go(0), go(0.03)], wet = runs[0].when.some((w) => w > 0); if (!wet) { this.say("No data here.", "The model leaves this water out. Press the open sea."); quiet.world.ready(20); return; }
      this.crowds ||= [new Dye(core.gl, { n }), new Dye(core.gl, { n })]; this.runs = runs.map((r, k) => { const pos = new Float32Array(3 * n * (HOURS + 1)), mid = []; for (let h = 0; h <= HOURS; h++) { const c = [0, 0, 0]; for (let i = 0; i < n; i++) { if (r.when[i] === 0 || (r.fate[i] === LEFT && r.when[i] <= h)) continue; const p = latLonToXyz(r.lat[h * n + i], r.lon[h * n + i]); pos.set(p, 3 * (h * n + i)); p.forEach((v, j) => (c[j] += v)); } const l = Math.hypot(...c) || 1; mid.push(xyzToLatLon(...c.map((v) => v / l))); } this.crowds[k].show({ pos, q: new Float32Array(n).map((_, i) => Math.sqrt((i + 0.5) / n)), hours: HOURS, lat: ll[0], lon: ll[1], km: 26, t0: 0, ink: k ? "yours" : "water" }); let first = Infinity, dry = 0; for (let i = 0; i < n; i++) if (r.fate[i] === ASHORE && r.when[i] > 0) { dry++; first = Math.min(first, r.when[i]); } return { mid, dry: dry / n, first, run: { ...r, n } }; });
      // One view for all five days: the place, both ways, and the middle of them in the middle.
      const all = [ll, ...this.runs.flatMap((r) => [24, 48, 72, 96, HOURS].map((h) => r.mid[h]))], m = [0, 0, 0]; for (const p of all) latLonToXyz(...p).forEach((v, j) => (m[j] += v)); const c = xyzToLatLon(...m.map((v) => v / Math.hypot(...m))), far = 22 + Math.max(...all.map((p) => R_KM * angleBetween(c, p))); core.flyTo(c[0], c[1], 1 + clamp((3.2 * far) / R_KM, 0.03, 0.7), core.still ? 0.01 : 1.4); this.hours = 0;
    } catch (e) { console.warn(e); if (turn === this.turn) { this.say("It did not come.", "The sea and the wind of these days could not be loaded. Press again."); quiet.world.ready(20); } } finally { this.loading = false; }
  }
  _tell() { const h = this.hours, [w, b] = this.runs, apart = R_KM * angleBetween(w.mid[Math.floor(h)], b.mid[Math.floor(h)]), done = h >= HOURS, land = (r) => (r.dry > 0.005 ? `${Math.max(1, Math.round(100 * r.dry))} of 100` : "none"), drop = () => { this.quiet.anchor = null; }; drop(); if (!done) { this.quiet.clock(`Day ${Math.floor(h / 24) + 1}.`, "The plastic, and in orange the water it began in.", []); return; } this.say(apart < 8 ? "Side by side." : "They have parted.", `After five days the plastic is ${km(apart)} from its water. On a coast: ${land(b)} of the plastic, and ${land(w)} of the water.`, [["somewhere else", () => this._pick()], this._more()[0]], "The wind takes it as it takes a bottle. Small pieces stay nearer their water. One January, not a forecast."); this.quiet.world.ready(13); }

  // ---------------------------------------------------------------- pictures
  // How much a river still brings, in the picture: what the beat is about, a share of today.
  _tap({ b, x }) { const y = ease((x - 0.04) / 0.26), z = ease((x - 0.36) / 0.32); return b.id === "less" ? [1 - 0.5 * y - 0.32 * z, 1 - 0.8 * z] : b.id === "bags" ? [0.18, 0.2] : [1, 1]; }
  draw(view, scale, px) {
    if (this.phase === "yours") { this.crowds?.[0].draw(view, this.hours ?? 0, scale, px); return; } if (!this.d) return; if (this.solo) { if (this.mine || !WEIGHED.includes(at(this.s).b.id)) this.mixed?.draw(px); return; } const T = this._now(), { light } = this, near = clamp(1.4 / (this.core.cam.dist - 0.6), 0.55, 1.5) * px, beat = this.core.still ? 0 : 0.12 * Math.sin(performance.now() / 700);
    const tap = this._tap(T); this.mouths.forEach((m, k) => m.draw(view, T.b.id === "mouths" ? 3 * T.x + 0.02 : 9, { size: 13 * near * (0.45 + 0.55 * tap[k]), show: light.mouths * (0.88 + beat) * (0.25 + 0.75 * tap[k]), flash: 2, calm: 0.9, inks: [[0.36, 0.92, 0.86]] }));
    if (light.specks > 0.02) { this.dye.hidden = false; this.dye.fade = light.specks; this.dye.limit = T.b.part === "source" ? beads(T.b, T.x, this.d.futures.runs) : undefined; this.dye.draw(view, T.b.id === "gather" ? this._between(T.run) : 2, scale, px); } this.nets.draw(view, T.b.id === "nets" ? 2.2 * T.x : 9, { size: 9 * near, show: light.nets, flash: 3, calm: 0.85, inks: [[1, 0.54, 0.36]] });      // orange as the line of the net in the next picture: white is plastic
  }
  // Each of the three stands for a while; the way from one to the next is short.
  _between(q) { const k = Math.min(1, Math.floor(q)), f = q - k; return k + ease((f - 0.45) / 0.55); }
  _chart({ b, x }) {
    const g = this.cv.getContext("2d"), W = 640, H = 310, L = 8, R = 200, T = 26, B = 44, top = 26000, f = this.d.futures.runs, X = (i) => L + ((W - L - R) * i) / 30, Y = (v) => T + (H - T - B) * (1 - v / top), order = ["asnow", "sea", "less"], n = order.indexOf(b.id), grow = ease((x - 0.04) / (n === 2 ? 0.26 : 0.45)), z = ease((x - 0.36) / 0.32); g.clearRect(0, 0, W, H); g.font = "24px Pelagos, Geologica, sans-serif"; g.textBaseline = "middle";
    const curve = (k, part, ink, w, band) => { const m = 30 * part, y = (q, i) => { const a = Math.min(29, Math.floor(i)), u = i - a; return Y(f[k][q][a] * (1 - u) + f[k][q][a + 1] * u); }, pts = []; for (let i = 0; i < m; i += 1) pts.push(i); pts.push(Math.max(0.01, m)); if (band) { g.fillStyle = band; g.beginPath(); pts.forEach((i, j) => (j ? g.lineTo(X(i), y("p95", i)) : g.moveTo(X(i), y("p95", i)))); [...pts].reverse().forEach((i) => g.lineTo(X(i), y("p05", i))); g.closePath(); g.fill(); } g.strokeStyle = ink; g.lineWidth = w; g.lineJoin = "round"; g.beginPath(); pts.forEach((i, j) => (j ? g.lineTo(X(i), y("p50", i)) : g.moveTo(X(i), y("p50", i)))); g.stroke(); return [X(pts.at(-1)), y("p50", pts.at(-1))]; };
    const name = (p, t, ink, dy = 0) => { g.fillStyle = ink; t.forEach((s, i) => g.fillText(s, p[0] + 14, p[1] + dy + 26 * (i - (t.length - 1) / 2))); }, white = "#f3f6f7", pale = "rgba(243,246,247,0.55)"; g.strokeStyle = "rgba(243,246,247,0.35)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(L, Y(0)); g.lineTo(W - R, Y(0)); g.stroke(); g.fillStyle = "#aeb8bd"; g.fillText("2020", L, H - 20); g.fillText("2050", W - R - 56, H - 20);
    if (n === 0) { const p = curve("bau", grow, white, 4, "rgba(243,246,247,0.14)"); if (grow > 0.95) name(p, ["as now"], white); }
    if (n === 1) { name(curve("bau", 1, pale, 3), ["as now"], pale, -16); const p = curve("sea", grow, MINE, 4, "rgba(242,85,155,0.16)"); if (grow > 0.95) name(p, ["sea cleaned"], MINE, 14); }
    if (n === 2) { name(curve("bau", 1, pale, 3), ["as now"], pale, -8); const a = curve("mouths", grow, "rgba(242,85,155,0.75)", 3), c = z > 0 ? curve("source", z, MINE, 4.5, "rgba(242,85,155,0.2)") : null; if (grow > 0.95) name(a, ["half held back"], MINE, 10); if (z > 0.95) name(c, ["at the source"], MINE); }
    this.cv.setAttribute("aria-label", `Plastic afloat and on coasts, million tonnes, 2020 to 2050: ${Object.keys(PATHS).map((k) => `${PATHS[k]}, ${tenth(f[k].p50.at(-1))} (${tenth(f[k].p05.at(-1))} to ${tenth(f[k].p95.at(-1))})`).join("; ")}.`);
  }
  // Every fourth of the 400 that were computed, a hundred pieces, where they are at this hour.
  _pieces() {
    const r = this.runs[1].run, n = r.n, h = Math.min(HOURS, this.hours), a = Math.min(HOURS - 1, Math.floor(h)), f = h - a, at_ = (i, q) => [r.lat[q * n + i], r.lon[q * n + i]], out = []; for (let i = 1; i < n; i += 4) { if (r.when[i] === 0 || (r.fate[i] === LEFT && r.when[i] <= h)) continue; const p = at_(i, a), q = at_(i, a + 1), d = ((q[1] - p[1] + 540) % 360) - 180, here = [p[0] + (q[0] - p[0]) * f, p[1] + d * f]; out.push({ at: here, seed: (i * 0.618034) % 1 }); } return out;
  }
  ink(ink) {
    if (!this.d) return; const { core, d } = this, g = ink._on();
    if (this.phase === "yours") { if (!this.from) return; if (this.runs && this.hours !== undefined) this.runs.forEach((r, k) => { ink.path(r.mid.slice(0, Math.floor(this.hours) + 1), { color: k ? MINE : "#ffb7a2", width: 1.5 }); }); if (this.runs && this.hours !== undefined) drawPieces(ink, this._pieces(), this.clock, { size: core.touch ? 5.5 : 6 }); ink.dot(...this.from, { r: 6, fill: "#04060a", ring: MINE, width: 2 }); return; }
    const T = this._now(), { b, x, run } = T; if (WEIGHED.includes(b.id) && !this.mine) { const show = core.still ? 1 : ease(T.since / 0.9); if (this.come) crowdOf(ink, room(), people(performance.now() / 1000)); else if (b.id === "week") (this.weighed ||= new Week()).draw(ink, room(), run, show); else (this.stacked ||= new Stack()).draw(ink, room(), ease(1.0 * run), show); return; } if (this.solo) { this.mixed?.ink(ink, this.mine ? 1 : b.id === "calm" ? ease(4 * x - 0.3) : 1); if (b.id === "grown" && !this.mine) { const r = room(), pad = r.w < 460 ? 14 : 34; dayLine(ink, r.x + pad, r.x + r.w - pad, r.y + r.h - 18, { from: 0, to: 62, now: run, names: [[0, "goes in"], [30, "a month"], [60, "two months"]], label: `day ${Math.floor(run)}` }); } return; }
    if (b.part === "things") {
      const p = core.locate(...d.things.at); if (!p || this.phase === "coming") return; const small = innerWidth < innerHeight; for (const [name, la, lo] of [["Cornwall", 50.42, -4.75], ["Isles of Scilly", 49.98, -6.32]]) { const q = core.locate(la, lo); if (q && (!small || name === "Cornwall")) ink.text(name, q[0], q[1] - (name === "Cornwall" ? 0 : 26), { size: 14, color: "#aeb8bd", align: "center" }); }
      if (b.id !== "lego") for (const [k, [name, color]] of Object.entries(KINDS)) { const t = d.things.ways[k], part = run / 240, w = walked(this.bent.get(t), part), end = w.at(-1), q = core.locate(...end), solid = k === "bottle" || k === "foam"; g.globalAlpha = b.id === "matter" && t.ashore < 50 ? 0.55 : 1; ink.path(w, { color, width: 2, halo: false }); if (solid) drawPieces(ink, handful(end, 7, 5.2, k === "foam" ? 0.4 : 0), this.clock, { color: k === "foam" ? color : undefined }); else ink.dot(...end, { r: 4.5, fill: color, ring: "#04060a", width: 1 }); if (q) { const left = small && k === "foam"; ink.text(name, q[0] + (left ? -14 : solid ? 21 : 10), q[1] + (left ? -13 : k === "oil" ? 13 : k === "water" ? -12 : k === "deep" ? 4 : 0), { size: small ? 13 : 15, color, align: left ? "right" : "left" }); } g.globalAlpha = 1; }
      const q = core.still ? 0.4 : (performance.now() / 1900) % 1; if (b.id === "lego") { g.globalAlpha = 0.8 * (1 - q); ink.dot(...d.things.at, { r: 4 + 15 * q, fill: null, ring: "#fff", width: 1.4 }); g.globalAlpha = 1; } ink.dot(...d.things.at, { r: 3, fill: "#fff", ring: "#04060a" });
      if (b.id !== "lego") { const r = room(); dayLine(ink, r.x + 34, r.x + r.w - 34, r.y + r.h - 18, { from: 0, to: 240, now: run, names: [[0, "1 January"], [120, "day 5"], [240, "day 10"]], label: `day ${Math.floor(run / 24)}` }); } return;
    }
    if (["january", "july"].includes(b.id)) for (const [i, m] of d.monsoon.entries()) {
      const july = b.id === "july", near = this.look === m, coast = COAST[m.name], part = near ? 1 : run / 234, jan = this.bent.get(m.jan), jul = this.bent.get(m.jul), turned = near ? 1 : july ? ease(T.since / 1.2) : 0, dim = this.look && !near ? 0.35 : 1, end = (w) => drawPieces(ink, handful(w.at(-1), 6, 4.4, 0.13 * i), this.clock, { size: 5.2 });
      g.globalAlpha = 0.6 * dim; ink.path([coast, m.at], { color: "#fff", width: 1.2, dash: [1.5, 4], halo: false });
      // January stays behind as dots when July begins, so that one sees what turned.
      if (july || near) { g.globalAlpha = dim * (1 - turned); if (turned < 1) { ink.path(jan, { color: INK.computed, width: 2.6 }); end(jan); } g.globalAlpha = 0.6 * turned * dim; ink.path(jan, { color: "#4fe0d2", width: 1.5, dash: [3, 5], halo: false }); } g.globalAlpha = dim;
      if (july || near) { const w = walked(jul, part); ink.path(w, { color: INK.computed, width: 2.6 }); end(w); } else { const w = walked(jan, part); ink.path(w, { color: INK.computed, width: 2.6 }); end(w); }
      ink.dot(...m.at, { r: 3.5, fill: "#04060a", ring: "#fff", width: 1.3 }); const q = ink.dot(...coast, { r: 2.6, fill: "#fff", ring: "#04060a" }); if (q && core.cam.dist < 1 + 0.7 * (core.fitted - 1)) { const [dx, dy, align] = [[9, -8, "left"], [10, 0, "left"], [10, 0, "left"], [10, -10, "left"], [-9, -9, "right"], [0, -14, "center"]][i]; ink.text(m.name, q[0] + dx, q[1] + dy, { size: 14, color: "#fff", align }); }
      if (near) for (const [w, name] of [[jan, "January"], [jul, "July"]]) { const p = core.locate(...w.at(-1)), o = core.locate(...m.at); if (p && o) { const side = p[0] < o[0] ? -1 : 1; ink.text(name, p[0] + 11 * side, p[1] + 3, { size: 14, color: INK.computed, align: side < 0 ? "right" : "left" }); } } g.globalAlpha = 1;
    }
    if (b.id === "gather") { const k = Math.round(this._between(run)); const l = core.cam.limb?.(); if (l) ink.text(["model of van Sebille", "model of Maximenko", "model of Lebreton"][k], l.x, Math.min(innerHeight - 96, l.y + l.r + 20), { size: 15, color: INK.computed, align: "center" }); }
  }
}
