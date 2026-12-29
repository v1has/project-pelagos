// The journey: eight places around the Earth, one after the other. At each there is something to find, to guess or to do with the model's own
// sea; and whoever does nothing is shown. It works like the rest of the story (world.js): the one button says what comes next and does it by
// itself after a while, and the words stand beside the Earth. A place counts as seen through what happened on the globe, not through a button.
// One can leave at any time and travel on later from the same place; what has been seen is remembered as long as the page is open.
import { el } from "./ui.js";
import { DIM, YOURS } from "./hand.js";
import { FLOOR, STEPS } from "./route.js";
import { button, setText, creditText } from "./parts.js";
import { DRAINED } from "./scene.js";
import { HUE } from "./diagram.js";
import { hoursOf } from "./artifacts.js";
import { n0 } from "./stops.js";
import { STORY } from "./quiet.js";
import { FREE } from "./world.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), km = (x) => `${n0(x < 30 ? Math.round(x) : Math.round(x / 10) * 10)} km`, ms = (v) => `${v.toFixed(1)} m/s`, LETTER = "ABCD";
// The largest value of a quantity in a box of the Earth, at the moment shown: {v, at} or null while data are missing.
export function largest(value, [la0, la1, lo0, lo1], step = 0.5, sign = 1) {
  let best = null; for (let la = la0; la <= la1; la += step) for (let lo = lo0; lo <= lo1; lo += step) { const v = value(la, lo); if (v === null) return null; if (Number.isFinite(v) && (!best || sign * v > sign * best.v)) best = { v, at: [la, lo] }; }
  return best;
}
// A disc of places around one, evenly filled.
const disc = (core, [lat, lon], r, n) => Array.from({ length: n }, (_, i) => { const d = r * Math.sqrt((i + 0.5) / n), a = 2.399963 * i; return core.offset(lat, lon, d * Math.sin(a), d * Math.cos(a)); });
const WAITING = "The data of this hour are still on their way. Try again in a moment.";

// Each place: enter(t) goes there and asks; tap, frame, ink and out are optional. t is the journey (TravelStory).
export const STATIONS = [
  { id: "fast", name: "Gulf Stream", ask: "Where does the sea run fastest?",
    enter(t) {
      t.core.setScene({ current: true }, { fresh: true }); t.core.travel([33, -64], { dist: 1.75 });
      t.ask(`${t.press} the water and read its speed. Can you find some that is faster than you walk?`, "show me", () => { const b = largest((a, o) => t.core.value("cspeed", a, o, false), [26, 42, -80, -50]); if (b) this.tap(t, b.at, true); else t.found("The Gulf Stream.", WAITING); });
    },
    tap(t, ll, shown = false) {
      const x = t.core.value("cspeed", ...ll, false); if (!Number.isFinite(x)) { t.note("No water here. Try the sea."); return; } t.probe(ll, ms(x)); if (t.told) return;
      if (x > 1.5) t.found(`${x.toFixed(1)} metres a second.`, `${shown ? "Here, at the edge of the warm water off America." : "That is the Gulf Stream."} You would have to run to keep up. It is hardly a hundred kilometres wide, and beside it the sea almost stands.`, [], `${t.press} to either side and compare.`);
      else t.note(x > 0.8 ? `${ms(x)}. Close. Follow the bright trails.` : x > 0.25 ? `${ms(x)}. A slow walk at most.` : `${ms(x)}. Most of the sea is like this.`);
    } },
  { id: "hill", name: "The hill in the sea", ask: "What keeps the water up there?", at: [37.84, -68.88],
    async enter(t) {
      const { core, quiet } = t, turn = t.turn; t.phase = "coming"; core.setScene({ surface: "height", current: true }, { fresh: true }); core.travel(this.at, { dist: 1.6 }); t.tell("The sea is not flat.", "Fetching the height of the water.");
      const B = await core.toLoad(() => import("./beneath.js")); if (turn !== t.turn) return; if (B) quiet.beneath ||= new B.Beneath(core); const ok = B && await quiet.beneath.open(disc(core, this.at, 90, core.mobile ? 500 : 900), this.at, 300); if (turn !== t.turn) { if (ok) quiet.beneath.close(); return; } if (!ok) { t.missing(); return; }
      t.phase = "ask"; quiet.hold ||= quiet._holder(); t.tell(this.ask, `One side of the Gulf Stream stands ${quiet.beneath.relief(this.at).across.toFixed(1)} metres higher than the other. Water ought to run down. It runs along the slope instead.`, [quiet.hold], "Drawn 200 000 times too tall. Heights from the same model, 5 January 2022.");
      t.wait(13, "show me", () => { const b = quiet.beneath; b.again(); b.held = true; quiet._held(true); t.later = [5, () => { b.held = false; }]; });
    },
    frame(t) {
      const b = t.quiet.beneath; if (!b?.on) return; if (b.hours > (b.held ? 60 : 90)) b.again(); if (b.held && !this.was) { t.quiet.world.wait = null; t.phase = "held"; }
      if (!b.held && this.was) { b.again(); t.quiet._held(false); t.seen(); t.wait(12); } this.was = b.held;
    },
    out(t) { this.was = false; if (t.quiet.beneath?.on) { t.quiet.beneath.held = false; t.quiet.beneath.close(); } } },
  { id: "rafts", name: "The rafts", ask: "Do neighbours stay neighbours?", at: [36.5, -62],
    async enter(t) {
      const { core } = t, turn = t.turn; t.phase = "coming"; core.setScene({ current: true }, { fresh: true }); core.S.trail = 0.7; core.travel(this.at, { dist: core.mobile ? 1.5 : 1.36 }); t.tell(this.ask, "Fetching the currents.");
      const got = await core.toLoad(() => Promise.all([import("./lesson-rafts.js"), import("./release.js"), core.loadLayers(["stretch"])])); if (turn !== t.turn) return;
      const win = core.layers?.entries?.find((l) => l.name === "stretch")?.valid.map((x) => hoursOf(x)); if (!got || !win || !core.src.ocean?.covers(win[0])) { t.missing(); return; }
      const r = (t.rafts = new got[0].Rafts(core, { show() {}, fact() {} }, {})); Object.assign(r, { release: got[1], win, ready: true, step: "float" }); r.rafts = got[0].THREE.map((ll) => r._raft(ll)); this.stand(t, win[0]); t.phase = "ask";
      const picks = r.rafts.map((_, i) => { const b = button(`raft ${LETTER[i]}`, () => this.run(t, i)); b.style.setProperty("color", HUE.rafts[i]); return b; });
      t.tell("Which raft will be torn apart?", `Three rafts, each a ring of eight floats, 20 km across. ${t.press} the one that you think the sea will pull apart.`, picks); t.wait(15, "let three days go by", () => this.run(t, null));
    },
    stand(t, at) { const { core, rafts: r } = t; r._stand(at); core.setPlaying(false); t.run_ = false; },
    async run(t, bet) {
      const { core, rafts: r } = t, turn = t.turn; if (t.phase === "running") return; t.phase = "running"; t.quiet.world.wait = null; if (bet !== undefined) r.bet = bet; core.setScene({ current: true }); core.S.trail = 0.6; this.stand(t, r.win[0]); t.tell("Three days at sea.", "Working out where the water takes them.");
      let ok = false; try { ok = await r._drift(r.rafts); } catch (e) { console.warn(e); if (turn === t.turn) t.missing(); return; } if (!ok || turn !== t.turn) return;
      if (core.still) this.told(t); else { core.S.speed = 9; core.setPlaying(true); t.run_ = true; }
    },
    frame(t) {
      const { core, rafts: r } = t; if (!r) return; const { S } = core; S.loop = [r.win[0], r.win[1] + 4]; r.t += t.dt; if (!t.run_) { if (S.playing) core.setPlaying(false); S.t = r.at; return; }
      r.at = S.t; if (S.t >= r.win[1]) { this.told(t); return; } t.clock(`Day ${Math.floor((S.t - r.win[0]) / 24) + 1}`, `How far each has been drawn out: ${r.rafts.map((x, i) => { const w = x.width(S.t); return `${LETTER[i]} ${w.n < 8 ? "aground" : km(w.most)}`; }).join(", ")}.`);
    },
    told(t) {
      const { rafts: r } = t; this.stand(t, r.win[1]); t.phase = "told"; const o = r._order(), w = o[0], calm = o.at(-1), more = `${t.press} the sea, and one more raft goes in there.`; if (!w) { t.tell("They ran into land.", "Floats that meet a coast stay there.", [], more); t.wait(12); return; } r.sel = w.i; r.best = w.most;
      const name = `Raft ${LETTER[w.i]}`; t.seen(); t.tell(r.bet === null ? `${name} is torn apart.` : r.bet === w.i ? `${name}, as you said.` : `${name}, not ${LETTER[r.bet]}.`, `${km(r.wide)} have become ${km(w.most)}. ${o.length > 1 ? `Raft ${LETTER[calm.i]} is ${km(calm.most)} across, after the same three days. ` : ""}What tears a raft is not speed. It is fast water beside slow.`, [], `Floats carried by the model's currents, not real ones. ${more}`);
      t.wait(14, "could one have known?", () => this.map(t));
    },
    map(t) {
      const { core, rafts: r } = t, o = r._order(), by = o.filter((x) => Number.isFinite(x.rate)).sort((a, b) => b.rate - a.rate), k = r.rank(by[0]?.rate); t.phase = "map"; core.setScene({ surface: "stretch", current: true }); core.S.trail = 0.3;
      t.tell("Could one have known?", `Bright water is where neighbours part. ${by.length && by[0].i === o[0].i ? `Raft ${LETTER[by[0].i]} began on such a thread${k === null ? "" : `: ${k > 0.985 ? "hardly anywhere does water part faster" : `water parts faster there than in ${Math.round(100 * k)} % of the sea`}`}.` : "This time it would have named the wrong raft: the threads are narrower than a raft."}`, [], "Worked out from the same three days: a map made afterwards, no forecast."); t.wait(13);
    },
    tap(t, ll, x, y) {
      const { rafts: r } = t; if (!r || t.phase === "running" || t.phase === "coming") return; if (t.phase === "ask") { const i = r._under(x, y, 44); if (i >= 0) this.run(t, i); else t.note("Press one of the three rafts."); return; }
      if (!r._wet(ll)) { t.note("No water here. Try the sea."); return; } r.rafts = [...r.rafts.slice(0, 3), r._raft(ll)]; this.run(t, null);
    },
    ink(t, pen) { t.rafts?.ink(pen); },
    out(t) { const { core } = t; if (t.rafts) { t.rafts.turn++; t.rafts.over = true; t.rafts = null; } core.S.loop = null; core.S.speed = 8; core.S.trail = 1; core.setPlaying(true); } },
  { id: "storm", name: "North Atlantic", ask: "Where did the forecast go wrong?",
    enter(t) {
      const { core } = t; if (!core.src.ref || !core.src.pred) { t.missing(); return; } this.kept = { t: core.S.t, playing: core.S.playing }; this.worst = null;
      core.setScene({ wind: true }, { fresh: true }); core.setWind("both"); core.go(core.src.pred.times[0] + 168); core.travel([50, -35], { dist: 1.95 });
      t.ask(`Left of the line: the wind as a computer foretold it a week before. Right of it: the same hour as it turned out. Drag the line across the storms, and ${t.press.toLowerCase()} where they differ most.`, "show the differences", () => this.reveal(t), 17);
    },
    find(t) { return (this.worst ||= largest((a, b) => t.core.value("werror", a, b, false), [32, 66, -70, 0], 2)); },
    tap(t, ll) { const x = t.core.value("werror", ...ll, false), w = this.find(t); if (!Number.isFinite(x) || !w) { t.note(WAITING); return; } t.probe(ll, ms(x)); if (t.told) return; if (x > 0.7 * w.v) { this.reveal(t); return; } t.note(`They differ by ${ms(x)} here. ${x > 0.4 * w.v ? "A good deal, but there is worse." : "Not much."}`); },
    reveal(t) {
      const { core } = t, w = this.find(t); core.setWind("pred"); core.setScene({ surface: "werror" }); if (!w) { t.found("Bright is where they differ.", WAITING); return; }
      const len = (k) => { const q = core.uv(k, ...w.at, false); return q ? Math.hypot(...q) : NaN; }, a = len("pred"), b = len("ref"); t.mark = w.at; core.travel(w.at, { dist: 1.95 });
      t.found("Bright is where they differ.", `In the ring the forecast had ${ms(a)} and it became ${ms(b)}. ${Math.abs(a - b) < 0.5 * w.v ? "The strength is nearly right, the direction is not." : "The strength itself was wrong."}`, [], "Forecast: GraphCast, a week ahead. What became of it: ERA5, worked out afterwards with the measurements.");
    },
    out(t) { const { core } = t, k = this.kept; this.kept = null; if (core.S.windSrc !== "pred") core.setWind("pred"); core.setScene({ current: true }, { fresh: true }); if (k) { core.S.t = k.t; core.jump(); core.setPlaying(k.playing); } } },
  { id: "ridge", name: "Mid-Atlantic Ridge", ask: "What lies under the Atlantic?",
    enter(t) {
      const { core } = t; Object.assign(this, { crest: null, was: null, drain: false }); core.setScene({ surface: "floor", shape: "floor", sea: 0 }, { fresh: true }); core.travel([2, -27], { look: { toward: 25, lean: 50, far: core.mobile ? 1.05 : 0.78 } });
      const out = el("output", null, "as it is"), i = el("input", { type: "range", min: "0", max: "1000", value: "0", "aria-label": "sea level" }); i.addEventListener("input", () => { this.drain = false; t.quiet.world.touch(); if (!t.told) t.quiet.world.wait = null; core.setScene({ shape: "floor", sea: DRAINED * (i.value / 1000) ** (1 / 0.6) }); }); this.level = { i, out, acts: [el("label", { class: "blow" }, out, i)] };
      t.clock(this.ask, "Let the water out, slowly, and see what comes up.", this.level.acts); t.wait(8, "let the water out", () => { this.drain = true; });
    },
    // Along the crest from Iceland's south to 50 S: the shallowest floor in each row. Islands count like any other ground.
    line({ core }) {
      if (this.crest || !core.layers?.get("ground")) return this.crest; const way = [[50, -29], [40, -29], [30, -42], [15, -46], [2, -30], [-5, -12], [-20, -12], [-35, -15], [-50, -8]], rows = [], all = [];
      for (let i = 1; i < way.length; i++) for (let k = 0; k < 6; k++) { const w = k / 6, la = way[i - 1][0] + (way[i][0] - way[i - 1][0]) * w, lo = way[i - 1][1] + (way[i][1] - way[i - 1][1]) * w; let top = -1e9; for (let d = -7; d <= 7; d += 0.25) top = Math.max(top, core.value("floor", la, lo + d, false) ?? -1e9); rows.push(top); }
      for (let la = -79; la < 80; la += 2) for (let lo = -179; lo < 180; lo += 2) { const z = core.value("floor", la, lo, false); if (z < 0) all.push([z, Math.cos((la * Math.PI) / 180)]); } return (this.crest = { rows, all, sum: all.reduce((s, x) => s + x[1], 0) });
    },
    frame(t) {
      const { core } = t, s = core.S.scene, c = this.line(t); if (!c || s.shape !== "floor") return; if (this.drain) { const to = Math.max(-4200, s.sea - t.dt * (300 + 0.32 * -s.sea)); core.setScene({ shape: "floor", sea: core.still ? -4200 : to }); if (to <= -4200) this.drain = false; }
      const { sea } = core.S.scene; if (sea === this.was) return; this.was = sea; if (document.activeElement !== this.level.i || this.drain) this.level.i.value = String(1000 * (sea / DRAINED) ** 0.6); setText(this.level.out, sea > -1 ? "as it is" : sea <= DRAINED ? "no water left" : `${n0(-sea)} m lower`); if (sea > -1) return;
      const dry = c.all.reduce((q, x) => q + (x[0] > sea ? x[1] : 0), 0) / c.sum, up = c.rows.filter((z) => z > sea).length / c.rows.length, share = `${Math.round(100 * dry)} % of the sea floor is dry.`;
      if (up >= 0.5) { t.clock("A mountain range.", `${share} From one end of the ocean to the other it stands in the middle. New floor is made along it and moves away to both sides, as fast as fingernails grow.`, this.level.acts); if (!t.told) { t.told = true; t.seen(); t.wait(14); } }
      else { t.clock(-sea < 250 ? "First the shelves." : "Then the slopes.", `${share} ${-sea < 250 ? "The flat rims of the continents lie only just under water." : "Down here it is steep, and little ground is gained."}`, this.level.acts); if (!this.drain && !t.told && !t.quiet.world.wait) t.wait(12, "let out more", () => { this.drain = true; }); }
    } },
  { id: "dye", name: "Agulhas Current", ask: "Where will this water be in three days?",
    enter(t) {
      const { core } = t; this.start = this.guess = null; core.setScene({ current: true }, { fresh: true }); core.S.t = STORY.begin; core.jump(); core.travel([-37.5, 22], { dist: 1.42 });
      t.ask(`The ring marks fast water south of Africa. ${t.press} the sea where you think it will have gone.`, "let it go", () => this.pour(t));
    },
    pour(t) { const { core } = t; if (!this.start) { t.wait(4, "let it go", () => this.pour(t)); return; } t.phase = "running"; t.told = false; t.quiet.world.wait = null; core.washDye(); t.tell("Dye.", "It goes where the water goes."); core.pour(...this.start, 60); },
    frame(t) {
      const { core } = t; if (!this.start) { this.start = largest((a, o) => core.value("cspeed", a, o, false), [-40, -35, 16, 28])?.at ?? null; return; } if (t.phase !== "running") return; const d = core.dyeFacts(); if (!d || t.told) return; if (d.error) { t.missing(); return; }
      if (d.hours < 71) { t.clock(`Hour ${Math.round(d.hours)}`, `The dye has drifted ${km(d.moved)}.`); return; } core.setPlaying(false); t.phase = "told"; const off = this.guess && core.kmBetween(this.guess, [d.lat, d.lon]);
      t.found(`${km(d.moved)} away.`, off === null ? `And it is drawn out to ${km(d.long)}. The stream bends back on itself south of Africa, and the water bends with it.` : `Your mark lies ${km(off)} from its middle.${off < 120 ? " Well judged." : d.moved < 0.6 * core.kmBetween(this.start, this.guess) ? " Even fast water covers less ground than one thinks." : " The stream bends, and the water bends with it."}`, [], `${t.press} again, and guess once more.`);
    },
    tap(t, ll) { if (!this.start || t.phase === "running") return; if (!Number.isFinite(t.core.value("cspeed", ...ll, false))) { t.note("That is land. Choose a place in the sea."); return; } this.guess = ll; this.pour(t); },
    ink(t, pen) { if (this.start && t.phase !== "running" && !t.told) t.ring(pen, this.start); const g = this.guess; if (!g) return; pen.path([this.start, g], { color: "rgba(242,85,155,0.7)", width: 1.3, dash: [4, 5] }); pen.dot(...g, { r: 6, fill: null, ring: YOURS, width: 2 }); const p = t.core.locate(...g); if (p) pen.text("your guess", p[0] + 12, p[1], { slope: 14, size: 15, color: "#ffd3e6" }); },
    out(t) { t.core.washDye(); t.core.setPlaying(true); } },
  { id: "low", name: "Indian Ocean low", ask: "A hundred metres down. Does the sea flow in?",
    enter(t) {
      this.lowest = null; t.core.setScene({ surface: "geoid", shape: "level" }, { fresh: true }); t.core.travel([0, 77], { dist: 2.3 });
      t.ask("South of India gravity is weaker, and level itself sags there, and the sea with it. What does the water do?", "what does it do?", () => this.answer(t, null), 15, [["it flows in", () => this.answer(t, "in")], ["it circles round", () => this.answer(t, "round")], ["nothing special", () => this.answer(t, "no")]], "Drawn far too tall.");
    },
    answer(t, said) {
      const { core } = t; core.setScene({ current: true }); const a = largest((x, y) => core.value("geoid", x, y, false), [-10, 15, 68, 92], 0.5, -1), c = a && core.value("cspeed", ...a.at, false); this.lowest = a?.at; t.mark = a?.at;
      t.found(said === "no" ? "Nothing special. Right." : "It takes no notice.", `${said === "in" ? "It would flow in if this were a hole. " : ""}The lowest place lies ${a ? n0(-a.v) : "a hundred"} metres below the even curve of the Earth${Number.isFinite(c) ? `, and the water there makes ${ms(c)}` : ""}. Level means that no way is down. A ship crosses it and never climbs.`, [], `${t.press} the sea: height of level, and speed.`);
    },
    tap(t, ll) { const g = t.core.value("geoid", ...ll, false), c = t.told && t.core.value("cspeed", ...ll, false); if (Number.isFinite(g)) t.probe(ll, `${g < 0 ? "\u2212" : "+"}${Math.abs(g).toFixed(0)} m${Number.isFinite(c) ? `, ${ms(c)}` : ""}`); } },
  { id: "deep", name: "Mariana Trench", ask: "How deep does it go?",
    enter(t) {
      const { core } = t; this.lead = -1; this.low = null; core.setScene({ surface: "floor", shape: "floor", sea: DRAINED }, { fresh: true }); core.travel([11.35, 142.3], { look: { toward: 300, lean: 52, far: core.mobile ? 0.65 : 0.45 } });
      t.ask(`The deepest place of the sea, without its water. ${t.press} the floor and read how deep it lies.`, "let a line down", () => this.reveal(t));
    },
    find(t) { return (this.low ||= largest((a, b) => t.core.value("floor", a, b, false), [10, 13, 140, 144.5], 0.125, -1)); },
    tap(t, ll) { const z = t.core.value("floor", ...ll, false), w = this.find(t); if (!Number.isFinite(z) || !w) return; t.probe(ll, z < 0 ? `${n0(-z)} m` : "land"); if (t.told) return; if (z < 0.93 * w.v) this.reveal(t); else t.note(z < -5000 ? `${n0(-z)} m. There is deeper.` : `${n0(Math.max(0, -z))} m. Go down into the slot.`); },
    reveal(t) { const w = this.find(t); if (!w) { t.found("Eleven kilometres.", WAITING); return; } t.mark = w.at; this.lead = 0; t.phase = "running"; },
    frame(t) {
      if (this.lead < 0 || this.lead >= 1) return; this.lead = t.core.still ? 1 : Math.min(1, this.lead + t.dt / 11); const z = 10900 * this.lead; if (this.lead < 1) { t.clock(`${n0(Math.round(z / 10) * 10)} m`, [...MARKS].reverse().find((m) => z >= m[0])?.[2] ?? "The line runs out."); return; }
      t.found("About 10\u00a0900 metres.", `The map of this page averages over ${n0(Math.round(111.2 * t.core.layers.get("ground").grid.dlat))} km and has ${n0(-this.low.v)} metres here. The slot itself is narrower than that, and deeper. The Pacific floor bends down into it, under its neighbour.`);
    },
    ink(t, pen) { if (this.lead >= 0) lead(pen, this.lead, t.quiet.page.phone()); } },
];
// What the line passes on its way down: metres, a word on the scale, a sentence.
const MARKS = [[0, "the surface", "The line runs out."], [200, "sunlight ends", "Below here almost no sunlight comes."], [3700, "average depth", "Below the average depth of the sea."], [8849, "Everest, upside down", "Mount Everest would be covered by now."], [10900, "the bottom", ""]];
function lead(pen, x, phone) {
  const W = innerWidth, H = innerHeight, tall = phone && H > W, X = W - (phone ? 26 : 64), y0 = tall ? 96 : phone ? 70 : 130, y1 = tall ? 0.5 * H : H - (phone ? 90 : 150), Y = (z) => y0 + ((y1 - y0) * z) / 10900, g = pen._on(), y = Y(10900 * x); g.save(); g.setLineDash([]); g.lineWidth = 1; g.strokeStyle = "rgba(243,246,247,0.3)"; g.beginPath(); g.moveTo(X, y0); g.lineTo(X, y1); g.stroke();
  for (const [z, name] of MARKS) { const on = 10900 * x >= z; g.strokeStyle = on ? "#fff" : "rgba(243,246,247,0.4)"; g.beginPath(); g.moveTo(X - 7, Y(z)); g.lineTo(X + 7, Y(z)); g.stroke(); g.globalAlpha = on ? 1 : 0.5; pen.text(phone || !z ? name : `${name}, ${z === 3700 || z === 10900 ? "about " : ""}${n0(z)} m`, X - 14, Y(z) + (z === 0 ? -6 : z === 200 ? 8 : 0), { size: phone ? 12 : 14, color: "#fff", align: "right" }); g.globalAlpha = 1; }
  g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.moveTo(X, y0); g.lineTo(X, y); g.stroke(); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(X - 1.5, y - 4); g.lineTo(X + 1.5, y - 4); g.lineTo(X + 5, y + 9); g.lineTo(X - 5, y + 9); g.fill(); g.restore();
}

// The way so far: the seafloor along the route (route.js), and at every place a line let down from the surface. The lead goes to the bottom
// when the place has been seen. It stands where the line of the story stands otherwise.
class Way {
  constructor(marks, seen, still) { Object.assign(this, { marks, seen, still, depth: marks.map((_, i) => (seen(i) ? 1 : 0)), drawn: "" }); this.cv = el("canvas", { "aria-hidden": "true" }); this.box = el("nav", { id: "trip", "aria-label": "The journey: eight places" }, this.cv, marks); }
  frame(dt, now) {
    const d = this.depth; d.forEach((x, i) => { const to = this.seen(i) ? 1 : i === now ? 0.3 : 0; d[i] = this.still ? to : to + (x - to) * Math.exp(-dt * 2.6); if (Math.abs(d[i] - to) < 0.004) d[i] = to; });
    const c = this.cv, w = c.clientWidth, h = c.clientHeight, key = `${w}|${h}|${now}|${d.map((x) => x.toFixed(3))}`; if (!w || key === this.drawn) return; this.drawn = key;
    const k = Math.min(2, devicePixelRatio || 1), g = c.getContext("2d"), n = this.marks.length, top = 9, Y = (z) => top - (z / 9600) * (h - 14), X = (j) => ((j / STEPS + 0.5) / n) * w, last = FLOOR.length - 1; if (c.width !== Math.round(w * k)) c.width = Math.round(w * k); if (c.height !== Math.round(h * k)) c.height = Math.round(h * k); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h);
    const floor = () => { g.lineTo(0, Y(FLOOR[0])); FLOOR.forEach((z, j) => g.lineTo(X(j), Y(z))); g.lineTo(w, Y(FLOOR[last])); }; g.beginPath(); g.moveTo(0, top); floor(); g.lineTo(w, top); g.closePath(); g.fillStyle = "rgba(62,128,178,0.3)"; g.fill(); g.beginPath(); floor(); g.strokeStyle = "#b9ab8c"; g.lineWidth = 1.2; g.stroke(); g.fillStyle = "rgba(140,205,240,0.8)"; g.fillRect(0, top - 0.5, w, 1);
    d.forEach((x, i) => { const at = Math.round(X(i * STEPS)), y = top + (Y(FLOOR[i * STEPS]) - top) * x, me = i === now; g.fillStyle = me ? "#fff" : x ? YOURS : DIM; g.fillRect(at - 0.5, top - 5, 1, 5 + (x ? y - top : 0)); if (me) { g.beginPath(); g.moveTo(at - 1, y - 7); g.lineTo(at + 1, y - 7); g.lineTo(at + 3.5, y + 1); g.lineTo(at + 2, y + 3); g.lineTo(at - 2, y + 3); g.lineTo(at - 3.5, y + 1); g.fill(); } else if (x) g.fillRect(at - 2, y - 2, 4, 4); });
  }
}

export class TravelStory {
  constructor(quiet, name) {
    const trip = (quiet.trip ||= { done: new Set(), at: 0 }); Object.assign(this, { quiet, core: quiet.core, name, trip, done: trip.done, phase: "coming", i: -1, turn: 0, age: 0, dt: 0, last: performance.now(), probes: [], mark: null, told: false, later: null, whole: false, progress: 0, press: quiet.core.touch ? "Tap" : "Press" });
    this.marks = STATIONS.map((s, i) => { const b = button("", () => this.go(i), { "aria-label": `place ${i + 1}: ${s.name}` }); b.append(el("span", null, s.name)); return b; }); this.way_ = new Way(this.marks, (i) => this.done.has(STATIONS[i].id), this.core.still);
  }
  get station() { return STATIONS[this.i]; }
  // what: the number of a place, from 1, or its name; without it, on from where one was.
  async open(what = null) {
    const { core, quiet, trip, done } = this, i = STATIONS.findIndex((s, k) => s.id === what || `${k + 1}` === `${what}`); document.body.classList.add("sailing"); quiet.root.append(this.way_.box); this.turned = core.S.turn; core.S.turn = false; core.turning(); if (done.size === STATIONS.length) { done.clear(); trip.at = 0; }
    this.go(i >= 0 ? i : done.has(STATIONS[trip.at].id) ? this._open(trip.at) : trip.at);
  }
  enter(what) { this.go(Math.max(0, STATIONS.findIndex((s, k) => s.id === what || `${k + 1}` === `${what}`))); }
  close() { this._out(); const { core } = this; if (core.guest) core.setGuest(null); core.S.turn = this.turned; core.turning(); this.way_.box.remove(); document.body.classList.remove("sailing"); }
  // The next place not seen yet, onwards from i and then from the beginning; -1 when all are.
  _open(i) { for (let k = 1; k <= STATIONS.length; k++) { const j = (i + k) % STATIONS.length; if (!this.done.has(STATIONS[j].id) && j !== i) return j; } return -1; }
  _out() { this.turn++; this.later = null; if (this.station) this.station.out?.(this); }
  go(i) {
    const { core, quiet } = this; if (this.i >= 0) core.melt(); this._out(); quiet.world.wait = null; quiet.world.idle = 0; quiet.talk = ""; Object.assign(this, { i, phase: "ask", age: 0, probes: [], mark: null, told: false }); this.trip.at = i; core.washDye(); core.setPicked(null);
    this.marks.forEach((b, k) => b.setAttribute("aria-current", k === i ? "step" : "false")); core.setGuest({ tap: (ll, x, y) => { if (ll) this.station?.tap?.(this, ll, x, y); return true; } }); this.station.enter(this);
  }
  next() { const k = this._open(this.i); if (k < 0) this.arrive(); else this.go(k); }
  arrive() {
    const { core, quiet } = this; core.melt(); this._out(); this.i = -1; this.phase = "arrived"; this.probes = []; this.mark = null; this.marks.forEach((b) => b.setAttribute("aria-current", "false")); core.setScene({ current: true }, { fresh: true }); core.untilt(); core.home();
    quiet.say("Once around the Earth.", "What you did at each place works at any other: read a speed, let dye go, drain the sea, cut it open."); quiet.world.ready(14, () => quiet.away(), FREE);
  }
  way() { const k = this._open(this.i); return this.phase === "arrived" ? [FREE, () => this.quiet.away()] : [k < 0 ? "arrive" : `next: ${STATIONS[k].name.replace(/^The /, "the ")}`, () => this.next()]; }

  // ---------------------------------------------------------------- what a place says
  tell(title, text, acts = [], fine = "") { this.quiet.say(title, text, acts, fine); }
  clock(title, text, acts = [], fine = "") { this.quiet.clock(title, text, acts, fine); }
  note(text) { setText(this.quiet.text, text); this.quiet.talk = ""; }
  // It asks; after a while without a hand it shows what it asked for. label: what that is, on the button.
  ask(text, label, show, seconds = 14, acts = [], fine = "") { this.tell(this.station.ask, text, acts, fine); this.wait(seconds, label, show); }
  // Without a label it is the next place that follows.
  wait(seconds, label = "", then = null) { const w = this.way(); this.quiet.world.ready(seconds, then ?? w[1], label || w[0]); }
  seen() { this.done.add(this.station.id); }
  found(title, text, acts = [], fine = "") { this.told = true; if (this.phase === "ask") this.phase = "told"; this.seen(); this.tell(title, text, acts, fine); this.wait(13); }
  missing() { this.phase = "broken"; this.tell("It cannot be shown now.", "The data for this place did not arrive. The other places work without them."); this.wait(6); }
  probe(at, text) { this.probes = [...this.probes, { at, text }].slice(-6); }
  ring(pen, ll) { const t = (this.age / 1.6) % 1; pen.dot(...ll, { r: 11, fill: null, ring: "#f3f6f7", width: 1.8 }); pen.dot(...ll, { r: 11 + 16 * t, fill: null, ring: `rgba(243,246,247,${0.7 * (1 - t)})` }); }
  get credit() { const { core } = this; return `${creditText(core)}${core.S.scene.current && !core.S.scene.wind && core.S.scene.surface !== "stretch" ? " A model of the sea's surface, not a forecast." : ""}`; }
  // Enter asks in the middle of the view, as a press there would.
  key(k) { if (k !== "Enter" || /^(BUTTON|A|INPUT)$/.test(document.activeElement?.tagName) || !this.station?.tap) return false; const { x, y, w, h } = this.core.room, at = [x + w / 2, y + h / 2], ll = this.core.pickAt(...at); if (ll) this.station.tap(this, ll, ...at); return true; }
  ink(pen) {
    const now = performance.now(), held = this.quiet.world.paused; this.dt = held ? 0 : Math.min(0.1, (now - this.last) / 1000); this.last = now; this.age += this.dt; this.way_.frame(this.dt, this.i); const s = this.station; if (!s) return;
    if (this.later && (this.later[0] -= this.dt) <= 0) { const f = this.later[1]; this.later = null; f(); } s.frame?.(this); if (s !== this.station) return; if (this.mark) this.ring(pen, this.mark); s.ink?.(this, pen);
    for (const p of this.probes) { const q = pen.dot(...p.at, { r: 3.5, fill: YOURS, ring: "#04060a", width: 1.2 }); if (q) pen.text(p.text, q[0] + 9, q[1] - 9, { size: 14, color: "#ffd3e6" }); }
  }
}
