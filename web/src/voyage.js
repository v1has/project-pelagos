// The voyage: eight stations around the Earth. At each one there is something to find, to guess or to
// do, with the observatory's own instruments; nothing is explained before one has tried it. A station
// counts as seen through what happened on the globe, not through a button, so it does not matter
// whether one uses the card or the ordinary controls. One can leave at any time, look around, and come
// back to the same station later.
import { el, setChildren } from "./ui.js";
import { DIM, YOURS } from "./hand.js";
import { FLOOR, STEPS } from "./route.js";
import { button, setText, hint } from "./parts.js";
import { DRAINED, clockOf } from "./scene.js";
import { n0 } from "./stops.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ASK = "#f3f6f7", km = (x) => `${n0(Math.round(x / 10) * 10)} km`, ms = (v) => `${v.toFixed(1)} m/s`;
// Progress stands in the address, as #voyage=124.5: stations 1, 2 and 4 seen, now at 5. So it survives a
// reload and can be kept as a bookmark, and the page stores nothing in the browser (tests/test_security.py).
export function readProgress(hash) { const m = /^#voyage=([1-8]{0,8})\.([1-8])$/.exec(hash); return m ? { done: [...new Set(m[1])].map((d) => STATIONS[d - 1].id), at: m[2] - 1 } : { done: [], at: 0 }; }
export const writeProgress = ({ done, at }) => `#voyage=${STATIONS.map((s, i) => (done.includes(s.id) ? i + 1 : "")).join("")}.${at + 1}`;
// The largest value of a quantity in a box of the Earth, at the moment shown: {v, at} or null while data are missing.
export function largest(value, [la0, la1, lo0, lo1], step = 0.5, sign = 1) {
  let best = null; for (let la = la0; la <= la1; la += step) for (let lo = lo0; lo <= lo1; lo += step) { const v = value(la, lo); if (v === null) return null; if (Number.isFinite(v) && (!best || sign * v > sign * best.v)) best = { v, at: [la, lo] }; }
  return best;
}

// Each station: enter(v) goes there and says what to do; the other hooks are optional. v is the voyage.
export const STATIONS = [
  { id: "fast", name: "Gulf Stream", ask: "Where does the sea run fastest?",
    enter(v) {
      const { core } = v; core.setScene({ current: true }, { fresh: true }); core.travel([33, -64], { dist: 1.75 }); v.probes = [];
      v.show({ say: `${v.press} the water and read its speed. Can you find some that goes faster than 1.5 metres a second, a brisk walk?`, acts: [["show me", () => { const b = this.best(v); if (b) this.tap(v, b.at, true); }]] });
    },
    best: (v) => largest((a, b) => v.core.value("cspeed", a, b, false), [26, 42, -80, -50]),
    tap(v, ll, shown = false) {
      const x = v.core.value("cspeed", ...ll, false); if (!Number.isFinite(x)) { v.show({ now: "No water here. Try the sea." }); return; }
      v.probes = [...v.probes, { at: ll, text: ms(x) }].slice(-6);
      if (x > 1.5) v.seen(shown ? `Here: ${ms(x)}. A narrow stream along the edge of warm and cold water, and almost nothing beside it.` : `${ms(x)}. That is the Gulf Stream. Try a little to either side: it is hardly a hundred kilometres wide.`);
      else v.show({ now: x > 0.8 ? `${ms(x)}. Close. Follow the bright trails.` : x > 0.25 ? `${ms(x)}. A slow walk at most.` : `${ms(x)}. Most of the sea is like this.` });
    } },
  { id: "hill", name: "The hill in the sea", ask: "What keeps the water up there?", lesson: "balance", at: [37.84, -68.88], far: 1.6, scene: { surface: "height", shape: "hills", current: true }, steps: ["try", "sea", "buoys"],
    say: "One side of the Gulf Stream stands about a metre higher than the other. Water ought to run down. Let a float go, then change how fast the Earth turns." },
  { id: "rafts", name: "Torn apart", ask: "Do neighbours stay neighbours?", lesson: "rafts", at: [36.5, -62], far: 1.6, scene: { current: true }, steps: ["float", "map", "hunt"],
    say: "Put rafts on the model's sea, say which will be torn apart, and let three days go by." },
  { id: "storm", name: "North Atlantic", ask: "Where did the forecast go wrong?",
    enter(v) {
      const { core } = v; v.probes = []; v.worst = null; v.told = false;
      if (!core.src.ref || !core.src.pred) { v.show({ say: "The wind could not be loaded, so this station has to wait. The others work without it.", acts: [] }); return; }
      core.setScene({ wind: true }, { fresh: true }); core.setWind("both"); v.clock ||= { t: core.S.t, playing: core.S.playing }; core.go(core.src.pred.times[0] + 168); core.travel([50, -35], { dist: 1.95 });
      v.show({ say: `Left of the line: the wind as it was forecast a week ahead. Right of it: the reference, worked out afterwards with the observations. Drag the line across the storms, then ${v.press.toLowerCase()} where you think the two differ most.`, acts: [["show the differences", () => this.reveal(v)]] });
    },
    box: [32, 66, -70, 0], err: (v) => (a, b) => v.core.value("werror", a, b, false),
    tap(v, ll) {
      const x = this.err(v)(...ll), w = this.find(v); if (x === null || !w) { v.show({ now: "The wind of this hour is still on its way. Try again in a moment." }); return; }
      v.probes = [...v.probes, { at: ll, text: ms(x) }].slice(-6); v.tries = (v.tries || 0) + 1;
      if (x > 0.7 * w.v) { this.reveal(v); return; }
      v.show({ now: `They differ by ${ms(x)} here. ${x > 0.4 * w.v ? "A good deal, but there is worse." : "Not much."} Try another place, or look at the differences.` });
    },
    find(v) { return (v.worst ||= largest(this.err(v), this.box, 2)); },
    reveal(v) {
      const { core } = v, w = this.find(v); if (!w) { v.show({ now: "The wind of this hour is still on its way. Try again in a moment." }); return; }
      core.setWind("pred"); core.setScene({ surface: "werror" }); v.told = true; const p = core.uv("pred", ...w.at, false), r = core.uv("ref", ...w.at, false), a = p && Math.hypot(...p), b = r && Math.hypot(...r);
      v.seen(`Bright is where they differ. In the ring the forecast has ${ms(a)} and the reference ${ms(b)}. ${Math.abs(a - b) < 0.5 * w.v ? "So the strength is nearly right and the direction is not." : "So the strength itself is wrong there."} Let the days run from the beginning and see how the error grows.`, [["from the beginning", () => { core.S.t = core.src.pred.times[0]; core.jump(); core.setPlaying(true); }]]);
    },
    ink(v, pen) { if (v.told && v.worst) v.ring(pen, v.worst.at); } },
  { id: "ridge", name: "Mid-Atlantic Ridge", ask: "What lies under the Atlantic?",
    enter(v) {
      const { core } = v; v.crest = null; core.setScene({ surface: "floor", shape: "floor", sea: 0 }, { fresh: true }); core.travel([2, -27], { look: { toward: 25, lean: 50, far: core.mobile ? 1.05 : 0.78 } });
      const out = el("b", null, "as it is"), i = el("input", { type: "range", min: "0", max: "1000", "aria-label": "sea level" }); i.value = "0"; i.addEventListener("input", () => core.setScene({ shape: "floor", sea: DRAINED * (i.value / 1000) ** (1 / 0.6) })); v.level = { i, out };
      v.show({ say: "Let the water out, slowly. What comes up first, and how far must the sea fall before the mountains in the middle of the ocean stand dry?", tool: [el("label", { class: "l-slide" }, el("span", null, "sea level ", out), i)], acts: [["drain it for me", () => { v.drain = true; }]] });
    },
    // Along the crest from Iceland's south to 50°S: the shallowest floor in each row. Islands count like any other ground.
    line(v) {
      const { core } = v; if (v.crest || !core.layers?.get("ground")) return v.crest;
      const way = [[50, -29], [40, -29], [30, -42], [15, -46], [2, -30], [-5, -12], [-20, -12], [-35, -15], [-50, -8]], rows = [];
      for (let i = 1; i < way.length; i++) for (let k = 0; k < 6; k++) { const w = k / 6, la = way[i - 1][0] + (way[i][0] - way[i - 1][0]) * w, lo = way[i - 1][1] + (way[i][1] - way[i - 1][1]) * w; let top = -1e9; for (let d = -7; d <= 7; d += 0.25) top = Math.max(top, core.value("floor", la, lo + d, false) ?? -1e9); rows.push(top); }
      const all = []; for (let la = -79; la < 80; la += 2) for (let lo = -179; lo < 180; lo += 2) { const z = core.value("floor", la, lo, false); if (z < 0) all.push([z, Math.cos((la * Math.PI) / 180)]); }
      return (v.crest = { rows: rows.sort((a, b) => a - b), all, sum: all.reduce((s, x) => s + x[1], 0) });
    },
    frame(v, dt) {
      const { core } = v, s = core.S.scene, c = this.line(v); if (!c || s.shape !== "floor") return;
      if (v.drain) { const to = Math.max(-4200, s.sea - dt * 900); core.setScene({ shape: "floor", sea: to }); if (to <= -4200) v.drain = false; }
      if (s.sea === v.was) return; v.was = s.sea; if (document.activeElement !== v.level.i || v.drain) v.level.i.value = String(1000 * (s.sea / DRAINED) ** 0.6);
      setText(v.level.out, s.sea > -1 ? "as it is" : s.sea <= DRAINED ? "no water left" : `${n0(-s.sea)} m lower`); if (s.sea > -1) { v.show({ now: "" }); return; }
      const dry = c.all.reduce((t, x) => t + (x[0] > s.sea ? x[1] : 0), 0) / c.sum, up = c.rows.filter((z) => z > s.sea).length / c.rows.length, share = `${Math.round(100 * dry)} % of the sea floor is dry`;
      const t = up >= 0.5 ? `${share}, and more than half of the ridge stands out of the water: a mountain range from one end of the ocean to the other. The floor is made along it and moves away to both sides.` : -s.sea < 250 ? `${share}. The shelves come first, the flat rims of the continents.` : `${share}. Down here the slopes are steep, and little ground is gained.`;
      if (up >= 0.5) v.seen(t); else v.show({ now: t });
    } },
  { id: "dye", name: "Agulhas Current", ask: "Where will this water be in three days?",
    enter(v) {
      const { core } = v; v.start = v.guess = null; v.went = null; core.setScene({ current: true }, { fresh: true }); core.travel([-37.5, 22], { dist: 1.42 });
      v.show({ say: `The ring marks fast water south of Africa. ${v.press} the sea where you think it will have gone three days from now.`, acts: [] });
    },
    frame(v) {
      const { core } = v; if (!v.start) { const b = largest((a, o) => core.value("cspeed", a, o, false), [-40, -35, 16, 28], 0.5); if (b) v.start = b.at; return; }
      const d = v.went && core.dyeFacts(); if (!d || d.error || v.told) return;
      const off = core.kmBetween(v.guess, [d.lat, d.lon]);
      if (d.hours >= 70) { v.told = true; v.seen(`It drifted ${km(d.moved)} and is ${km(d.long)} long now. Your mark is ${km(off)} from its middle.${off < 120 ? " Well judged." : d.moved < core.kmBetween(v.start, v.guess) * 0.6 ? " Even fast water covers less ground than one thinks." : " The stream bends, and the water bends with it."} Pour dye anywhere you like: hold the sea.`, [["another guess", () => { v.told = false; core.washDye(); v.enter(); }]]); }
      else v.show({ now: `Hour ${Math.round(d.hours)}. The dye has drifted ${km(d.moved)}.` });
    },
    tap(v, ll) {
      if (!v.start) return; if (!Number.isFinite(v.core.value("cspeed", ...ll, false))) { v.show({ now: "That is land, or water without data. Choose a place in the sea." }); return; }
      v.guess = ll; v.show({ now: "", acts: [["pour the dye", () => { if (v.went) return; v.went = true; v.free(); v.show({ acts: [] }); v.core.pour(...v.start, 60); }, true], ["no, somewhere else", () => { v.guess = null; v.show({ acts: [] }); }]] });
    },
    ink(v, pen) { if (v.start && !v.went) v.ring(pen, v.start); if (v.guess) { pen.path([v.start, v.guess], { color: "rgba(242,85,155,0.7)", width: 1.3, dash: [4, 5] }); pen.dot(...v.guess, { r: 6, fill: null, ring: "#ffb28a", width: 2 }); const p = v.core.locate(...v.guess); if (p) pen.text("your guess", p[0] + 12, p[1], { slope: 14, size: 15, color: "#ffb28a" }); } } },
  { id: "low", name: "Indian Ocean low", ask: "A hundred metres down. Does the sea flow in?",
    enter(v) {
      const { core } = v; v.said = null; v.probes = []; core.setScene({ surface: "geoid", shape: "level" }, { fresh: true }); core.travel([0, 77], { dist: 2.3 });
      const pick = (id) => () => { v.said = id; this.answer(v); };
      v.show({ say: "Weaker gravity south of India lets level itself sag here, and the sea with it. It is drawn far too tall. What does the water do?", tool: [el("div", { class: "l-picks" }, button("it flows in", pick("in")), button("it circles round it", pick("round")), button("nothing special", pick("no")))], acts: [] });
    },
    answer(v) {
      const { core } = v; core.setScene({ current: true }); const a = largest((x, y) => core.value("geoid", x, y, false), [-10, 15, 68, 92], 0.5, -1); v.lowest = a?.at;
      const c = a && core.value("cspeed", ...a.at, false), deep = a ? `${n0(-a.v)} m` : "a hundred metres";
      v.seen(`${v.said === "no" ? "Right. " : v.said === "in" ? "It would, if this were a hole. " : "Not because of the sag. "}The lowest place lies ${deep} below an even ellipsoid${Number.isFinite(c) ? `, and the current there makes ${ms(c)}` : ""}. Level means: no way is down. A ship crosses the sag and never climbs. ${v.press} the sea to read level and current anywhere.`);
    },
    tap(v, ll) { const g = v.core.value("geoid", ...ll, false), c = v.said && v.core.value("cspeed", ...ll, false); if (!Number.isFinite(g)) return; v.probes = [...v.probes, { at: ll, text: `${g < 0 ? "−" : "+"}${Math.abs(g).toFixed(0)} m${Number.isFinite(c) ? `, ${ms(c)}` : ""}` }].slice(-5); },
    ink(v, pen) { if (v.lowest) v.ring(pen, v.lowest); } },
  { id: "deep", name: "Mariana Trench", ask: "How deep does it go?",
    enter(v) {
      const { core } = v; core.setScene({ surface: "floor", shape: "floor", sea: DRAINED }, { fresh: true }); core.travel([11.35, 142.3], { look: { toward: 300, lean: 52, far: core.mobile ? 0.65 : 0.45 } });
      v.show({ say: "Without its water the trench is a slot in the floor. Lay a section across it and lead the line down to the deepest point.", acts: [["open the section", () => { v.page.startSection({ id: "mariana" }); hint("Lead the line along the chart, to the deepest place in the seafloor."); }, true]] });
    },
    frame(v) {
      const s = v.page.section; if (v.out && !s) hint(null); v.out = !!s; if (!s?.track.d.floor || s.now?.id !== "mariana" || v.told) return; const f = s.track.d.floor, z = f[s.track.index()], low = Math.min(...f.filter(Number.isFinite));
      if (z < 0.97 * low) { v.told = true; const t = `${n0(-z)} m on this map, which averages over 22 km. The real slot goes down to about 10 900 m.`; hint(t, [["back to the voyage", () => { hint(null); v.page.section?.leave(); }]]); v.seen(t); }
    } },
];

// The way so far: the seafloor along the route (route.js), and at every station a line let down from the
// surface. The lead goes to the bottom when the station has been seen.
class Way {
  constructor(marks, seen, still) {
    Object.assign(this, { marks, seen, still, depth: marks.map((_, i) => (seen(i) ? 1 : 0)), drawn: "" });
    this.cv = el("canvas", { "aria-hidden": "true" }); this.box = el("nav", { class: "v-way", "aria-label": "stations" }, this.cv, marks);
  }
  frame(dt, now) {
    const d = this.depth; d.forEach((x, i) => { const to = this.seen(i) ? 1 : i === now ? 0.3 : 0; d[i] = this.still ? to : to + (x - to) * Math.exp(-dt * 2.6); if (Math.abs(d[i] - to) < 0.004) d[i] = to; });
    const c = this.cv, w = c.clientWidth, h = c.clientHeight, key = `${w}|${h}|${now}|${d.map((x) => x.toFixed(3))}`; if (!w || key === this.drawn) return; this.drawn = key;
    const k = Math.min(2, devicePixelRatio || 1), g = c.getContext("2d"), n = this.marks.length, top = h - 46, Y = (z) => top - (z / 9600) * 42, X = (j) => ((j / STEPS + 0.5) / n) * w, last = FLOOR.length - 1;
    if (c.width !== Math.round(w * k)) c.width = Math.round(w * k); if (c.height !== Math.round(h * k)) c.height = Math.round(h * k);
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h);
    const floor = () => { g.lineTo(0, Y(FLOOR[0])); FLOOR.forEach((z, j) => g.lineTo(X(j), Y(z))); g.lineTo(w, Y(FLOOR[last])); };
    g.beginPath(); g.moveTo(0, top); floor(); g.lineTo(w, top); g.closePath(); g.fillStyle = "rgba(62,128,178,0.26)"; g.fill();
    g.beginPath(); floor(); g.strokeStyle = "#b9ab8c"; g.lineWidth = 1.2; g.stroke(); g.fillStyle = "rgba(140,205,240,0.7)"; g.fillRect(0, top - 0.5, w, 1);
    d.forEach((x, i) => {
      const at = Math.round(X(i * STEPS)), y = top + (Y(FLOOR[i * STEPS]) - top) * x, me = i === now; g.fillStyle = me ? "#fff" : x ? YOURS : DIM; g.fillRect(at - 0.5, top - 5, 1, 5 + (x ? y - top : 0));
      if (me) { g.beginPath(); g.moveTo(at - 1, y - 7); g.lineTo(at + 1, y - 7); g.lineTo(at + 3.5, y + 1); g.lineTo(at + 2, y + 3); g.lineTo(at - 2, y + 3); g.lineTo(at - 3.5, y + 1); g.fill(); } else if (x) g.fillRect(at - 2, y - 2, 4, 4);
    });
  }
}

export function startVoyage(page, host, at) {
  if (page.voyage) { page.voyage.go(Number.isInteger(at) ? at : page.voyage.i); return page.voyage; }
  const { core } = page, kept = readProgress(location.hash), done = new Set(kept.done), body = document.body; let guest = null, age = 0;
  if (page.section) page.section.leave(false); core.lesson?.leave(false); page.leaveAll(); const turn = core.S.turn; core.S.turn = false; core.turning();      // a station stays where it is while one reads
  const title = el("h2"), name = el("span"), say = el("p", { class: "v-say" }), tool = el("div", { class: "l-tool" }), now = el("p", { class: "l-now", role: "status" }), acts = el("div", { class: "l-acts" });
  const marks = STATIONS.map((s, i) => button(`${i + 1}`, () => v.go(i), { title: s.name, "aria-label": `station ${i + 1}: ${s.name}` }));
  const way = new Way(marks, (i) => done.has(STATIONS[i].id), core.still);
  const again = button("start over", () => v.go(v.i), { class: "l-back" }), next = button("skip", () => { const k = STATIONS.findIndex((s, j) => j > v.i && !done.has(s.id)); if (k < 0) v.finish(); else v.go(k); }, { class: "l-skip" });
  // The next station not seen yet, onwards from i and then from the beginning; -1 when all are.
  const open = (i) => { for (let k = 1; k < STATIONS.length; k++) { const j = (i + k) % STATIONS.length; if (!done.has(STATIONS[j].id)) return j; } return -1; };
  setChildren(host, el("div", { class: "l-head" }, name, button("look around freely", () => v.leave(), { class: "l-leave" })), way.box, title, say, tool, now, el("div", { class: "l-foot" }, acts, again, next));
  const v = {
    page, core, i: 0, probes: [], press: core.touch ? "Tap" : "Press", get station() { return STATIONS[v.i]; },
    show({ say: s, tool: t, now: n, acts: a }) { if (s !== undefined) setText(say, s); if (t !== undefined) setChildren(tool, t); if (n !== undefined) setText(now, n); if (a !== undefined) setChildren(acts, a.map(([label, fn, main]) => button(label, fn, main ? { class: "main" } : null))); },
    // The station has shown what it has to show. One may stay as long as one likes.
    seen(text, more = []) { done.add(v.station.id); keep(); const k = open(v.i); v.show({ now: text, acts: [[k < 0 ? "arrive" : `sail on: ${STATIONS[k].name}`, () => (k < 0 ? v.finish() : v.go(k)), true], ...more] }); next.hidden = true; },
    ring(pen, ll) { const t = (age / 1.6) % 1; pen.dot(...ll, { r: 11, fill: null, ring: ASK, width: 1.8 }); pen.dot(...ll, { r: 11 + 16 * t, fill: null, ring: `rgba(243,246,247,${0.7 * (1 - t)})` }); },
    free() { if (guest && core.guest === guest) core.setGuest(null); guest = null; },          // the globe answers as usual again
    // A station that stops the clock gives it back: the sea must not stand still at the next one.
    resume(back) { const c = v.clock; v.clock = null; if (!c) return; if (clockOf(core.S.scene) !== "play") { if (!back) return; core.setScene({ current: true }, { fresh: true }); } if (back) { core.S.t = c.t; core.jump(); } core.setPlaying(c.playing); },
    enter() {
      const s = v.station; v.free(); v.resume(true); Object.assign(v, { probes: [], told: false, worst: null, lowest: null, start: null, guess: null, went: null, was: null, drain: false });
      v.show({ say: "", tool: [], now: "", acts: [] }); document.body.dataset.station = s.id; setText(title, s.ask); setText(name, `Station ${v.i + 1}: ${s.name}`); marks.forEach((b, i) => { b.setAttribute("aria-current", i === v.i ? "step" : "false"); b.classList.toggle("done", done.has(STATIONS[i].id)); });
      next.hidden = again.hidden = false; setText(next, "skip this one"); page.here = null; core.setPicked(null); core.washDye(); if (core.S.windSrc !== "pred") core.setWind("pred"); page.leaveAll();
      if (s.lesson) { core.setScene(s.scene, { fresh: true }); core.travel(s.at, { dist: s.far }); v.show({ say: s.say, acts: [["begin the experiment", () => page.begin(s.lesson), true]] }); }
      else { if (s.tap) core.setGuest((guest = { tap: (ll) => { if (ll) s.tap(v, ll); return true; } })); s.enter(v); }
      page.say();
    },
    go(i) { v.i = clamp(i, 0, STATIONS.length - 1); if (page.section) page.section.leave(false); core.lesson?.leave(false); keep(); v.enter(); },
    finish() {
      v.free(); v.resume(true); hint(null); const all = done.size === STATIONS.length; setText(name, "Arrived"); setText(title, all ? "Once around the Earth" : "The end of the line"); marks.forEach((b, i) => { b.setAttribute("aria-current", "false"); b.classList.toggle("done", done.has(STATIONS[i].id)); }); next.hidden = again.hidden = true; v.over = true;
      core.setScene({ current: true }, { fresh: true }); core.untilt(); core.home();
      v.show({ say: `${all ? "You have used every instrument there is here." : `${done.size} of ${STATIONS.length} stations seen; the others stay open.`} What you did at each station works at any other place on Earth: colour, shape and movement can be mixed, and any line can be a section.`, tool: [], now: "", acts: [!all && [`go to ${STATIONS[open(v.i)]?.name ?? v.station.name}`, () => v.go(Math.max(open(v.i), 0)), true], ["now freely", () => v.leave(), all], ["begin again", () => { done.clear(); v.go(0); }]].filter(Boolean) });
    },
    leave() { v.free(); v.resume(false); core.S.turn = turn; core.turning(); hint(null); keep(); page.voyage = null; host.hidden = true; body.classList.remove("sailing"); delete body.dataset.station; if (core.S.windSrc === "both") core.setWind("pred"); page.layout(); page.say(); },
  };
  const keep = () => { history.replaceState(null, "", location.pathname + location.search + writeProgress({ done: [...done], at: v.i })); page.nameVoyage(done.size); marks.forEach((b, i) => b.classList.toggle("done", done.has(STATIONS[i].id))); };
  const mine = () => page.voyage === v;
  if (!page.sails) {                      // listeners once per page, whichever voyage is under way
    page.sails = true;
    core.on("frame", (dt, pen) => page.voyage?.frame(dt, pen));
  }
  v.frame = (dt, pen) => {
    if (!mine()) return; if (v.over) { way.frame(dt, -1, done); return; }
    age += dt; const s = v.station; way.frame(dt, v.i, done);
    if (s.lesson) { if (core.lesson?.id === s.lesson && s.steps.includes(core.lesson.run?.step) && !v.told) { v.told = true; v.seen("The experiment is always open: it stays under “try it” on the globe."); } return; }
    if (core.lesson) return; s.frame?.(v, dt); if (page.section) return; s.ink?.(v, pen);
    for (const p of v.probes) { const q = pen.dot(...p.at, { r: 3.5, fill: YOURS, ring: "#04060a", width: 1.2 }); if (q) pen.text(p.text, q[0] + 9, q[1] - 9, { size: 14, color: "#ffd3e6" }); }
  };
  const enter = v.enter; v.enter = () => { v.over = false; enter(); };
  page.voyage = v; host.hidden = false; body.classList.add("sailing");
  const all = done.size === STATIONS.length; if (all) done.clear();      // on from where one was, not from the first gap
  v.go(Number.isInteger(at) ? at : all ? 0 : done.has(STATIONS[kept.at].id) ? open(kept.at) : kept.at); page.layout();
  return v;
}
