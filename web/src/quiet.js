// The quiet page: an Earth, and one thing to do. Press the sea and dye goes in; it goes where the water goes. The page watches
// that dye (finds.js) and says what has happened to it when it has happened, beside it, on the water. What a visitor finds is
// kept as a small picture of their own dye. Nothing is explained beforehand; the names come last. There is one way on, always at the same place (world.js, way).
// It is also the stage of the one story that runs through this world (world.js): each scene of it is an act here, on the same Earth.
// The instruments of the observatory are folded up in the coloured scale at the edge of the Earth (unfold.js), and one word brings them back: explore.
import { el, setChildren } from "./ui.js";
import { $, button, km, setText, creditText, reading } from "./parts.js";
import { write } from "./hand.js";
import { angleBetween, xyzToLatLon, EARTH_RADIUS_M } from "./geo.js";
import { TAN } from "./camera.js";
import { PLACES } from "./places.js";
import { Watch, findOf } from "./finds.js";
import { World } from "./world.js";
import { Point } from "./point.js";
import { foldOf, folded, foldedSmall } from "./corona.js";

const R_KM = EARTH_RADIUS_M / 1000, PATCH = 50, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// Every story is the same five days, so that two of them can be compared, and the moment of the sea heights (5 January, 12 UTC) lies in it.
export const STORY = { begin: Date.UTC(2022, 0, 3, 12) / 3.6e6, hours: 120 }, HEIGHTS = Date.UTC(2022, 0, 5, 12) / 3.6e6;
// Where the ring on the water invites the first press: a wheel of water off Georgia, beside the Gulf Stream. Of 140 places tried between
// 24 and 52 degrees north it is the plainest: 2.7 times round in five days, and its water stays together (docs/design/press-2026-12.md).
export const FIRST = [31, -77.5];
const DROP = "let it fall for me", OILY = "what if it were oil?";      // what the way on says beside the dye
// Hours in a second while the dye runs in the story: slow at first, so that one sees the drop become a shape, and then a little faster.
export const flow = (h) => clamp(2.6 + 0.09 * h, 2.6, 6);
export const KINDS = ["ring", "river", "thread", "parted", "shore", "still"];
const NAME = { ring: "a wheel", river: "a river", thread: "a thread", parted: "a parting", shore: "a landing", still: "still water" };
// What one might try next: a way of reading the bright lines on the water, never a place.
const CLUE = {
  ring: "Somewhere the bright lines close into circles. Try the middle of one.", river: "Some of the water shines white all along. Try it.", thread: "Try the edge between bright water and dark.",
  parted: "Try the gap between two circles.", shore: "Try close to a coast.", still: "Try where nothing shines.",
};
const pace = (v) => (v > 1.7 ? "faster than you walk" : v > 1.0 ? "as fast as you walk" : v > 0.55 ? "at a stroll" : "slower than a stroll");
const times = (x) => { const a = Math.abs(x); return a < 0.8 ? "more than half way round" : a < 1.2 ? "once round" : a < 1.8 ? "about one and a half times round" : a < 2.3 ? "about twice round" : a < 2.8 ? "more than two and a half times round" : `about ${Math.round(a)} times round`; };

// The code of a scene. Called a little early by the story (world.js), so that nobody waits at a door.
export const bring = (name) => (name === "wave" ? import("./tsunami.js") : name === "sea" ? import("./rising.js") : name === "oil" ? import("./gulf.js") : name === "plastic" ? import("./plastic.js") : name === "last" ? import("./last.js") : name === "travel" ? import("./travel.js") : import("./climb.js"));

// What is left of words when the numbers that run in them are taken out.
const plain = (t) => t.replace(/[\d\s.,]+/g, " ").trim();
export class Quiet {
  constructor(page) {
    Object.assign(this, { page, core: page.core, on: false, kept: [], tale: null, at: null, side: 1, beneath: null, talk: "", act: null, anchor: null, view: null, been: new Set() });
    const { core } = this;
    this.title = el("h2"); this.text = el("p"); this.small = el("p", { class: "fine" }); this.acts = el("div", { class: "acts" });
    this.box = el("section", { id: "said", "aria-label": "What the sea did", "aria-live": "polite" }, this.title, this.text, this.acts, this.small);
    this.shelf = el("nav", { id: "shelf", "aria-label": "What you have found", hidden: "" }); this.slots = KINDS.map((k) => { const cv = el("canvas", { width: "96", height: "96", "aria-hidden": "true" }), name = el("span"), b = button("", () => this.back(k), { class: "slot", disabled: "", "aria-label": "not found yet" }); setChildren(b, cv, name); return { k, b, cv, name }; }); setChildren(this.shelf, this.slots.map((s) => s.b));
    this.seed = button("explore", () => this.away(), { id: "seed", title: "Unfold the instruments: every view, every place, on your own" });
    this.point = new Point(this); this.world = new World(this); this.root = el("div", { id: "quiet", hidden: "" }, this.world.sky, this.box, this.point.box, this.shelf, this.world.line, this.seed, this.src = el("p", { id: "from" }));
    document.body.append(this.root, this.world.lead);
    core.on("dye", () => this.on && !this.act && this._dye()); core.on("tick", () => this.on && this._tick()); core.on("stir", () => this.on && this.world.touch()); core.on("frame", (dt, ink) => this.on && this._frame(dt, ink));
  }

  start() {
    document.getElementById("globe").setAttribute("aria-label", "Interactive globe. Drag or use the arrow keys to turn it, press a place or Enter to ask what is known there, hold the sea to let dye go.");
    const { core } = this; this.on = true; this.root.hidden = false; document.body.classList.add("open-sea"); core.S.story = STORY; this.speed = core.S.speed; core.S.speed = 8; core.S.trail = 1; core.tapped = (ll) => this.press(ll);
    core.washDye(); core.setPicked(null); core.setScene({ current: true }, { fresh: true }); if (core.dye) core.dye.hidden = false; this.world.start(); this._rest();
  }
  stop() {
    document.getElementById("globe").setAttribute("aria-label", "Interactive globe. Drag to turn, press a place to ask about it, hold the sea to pour dye.");
    const { core } = this; this.world.pause(false); this.world.stop(); this._drop(); this._up(); this.on = false; this.root.hidden = true; document.body.classList.remove("open-sea"); core.S.story = null; core.tapped = null; core.S.speed = this.speed; core.washDye(); this.tale = null; core.home(); core.setPlaying(true);
  }

  // ---------------------------------------------------------------- words
  say(title, text, acts = [], fine = "") {
    const key = `${title}|${text}|${fine}|${acts.map((a) => a[0] ?? a.textContent)}`; if (key === this.talk) return; const fresh = title !== this.title.textContent; this.talk = key; if (this._new(title + text) && !this.core.still) this._rise(fresh ? 450 : 0, fine && fine !== this.small.textContent);
    setText(this.title, title); setText(this.text, text); setText(this.small, fine); setChildren(this.acts, acts.map((a) => (Array.isArray(a) ? button(a[0], a[1], a[2] ? { class: "main" } : null) : a))); if (fresh) write(this.title, 360, this.core.still);
  }
  // Since when these words have been there; a number that runs in them does not make them new.
  _new(words) { const w = plain(words); if (w === this.words) return false; this.words = w; this.since = performance.now(); return true; }
  // In the story one looks first and reads then: the title, what is said under it, and last the small print. Whoever has just pressed something gets the answer at once.
  _rise(wait, small) { if (this.world.free || this.world.idle < 1.5) return; const up = (e, delay) => e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, delay, easing: "ease-out", fill: "backwards" }); up(this.text, wait); if (small) up(this.small, wait + 900); }
  // How many seconds they still need until somebody has read them; and a wait for just that long, for what would otherwise follow at once.
  left() { return Math.max(0, reading(this.title.textContent, this.text.textContent, this.small.textContent) - (performance.now() - (this.since ?? 0)) / 1000); }
  read() { const s = this.core.still ? 0 : this.left(); return s ? new Promise((ok) => setTimeout(ok, 1000 * s)) : null; }
  // Nothing in the water. The first words are the only instruction there is.
  _rest() {
    const n = this.kept.length, press = this.core.touch ? "Touch" : "Press"; this.box.classList.toggle("first", !n && !this.landed);
    if (!n && !this.tried) this.say(`${press} the sea.`, "Dye goes in, and it goes where the water goes.");
    else if (n < KINDS.length) this.say("Look around.", `${press} a light to go there, or any place to ask what is known of it. Hold the sea to let dye go.`, [], n ? this._clue() : "");
    else this.say(n >= KINDS.length ? "You can read the sea now." : `${press} the sea again.`, this._clue());
  }
  get paused() { return this.world.paused; }
  // Something is still happening in the water, or was asked for by the visitor and is being read.
  get busy() { return (!!this.tale && !this.tale.told) || !!this.adrift; }
  _clue() { const left = KINDS.filter((k) => !this.kept.some((t) => t.k === k)); return left.length ? CLUE[left[0]] : "Bright is fast, a circle is a wheel, a gap between circles pulls things apart. Everything that measures it is behind the next word."; }

  // ---------------------------------------------------------------- a press
  // It asks a place. Dye goes in only where it was asked for: by the first words, by the button beside the numbers, or by holding the sea.
  // In a scene: what the scene itself has no answer for.
  press(ll, dye = !this.tried || this.asking) {
    if (this.act) { if (ll && !["coming", "flying", "broken"].includes(this.act.phase)) this.point.show(ll, this.act.name === "plastic" || this.act.name === "last" ? undefined : ["floor"]); return true; }
    if (!dye) { if (ll) { this.aim = false; this.point.show(ll); } return true; } this.point.hide();
    const { core } = this; if (!ll) return true; this.aim = false;
    if (this.beneath?.on) this._up(); this.world.pause(false); this.world.wait = null; this.presses = (this.presses || 0) + 1; this.asked_ = this.adrift = false;
    if (core.onLand(...ll)) { this._aside("That is land.", "The sea is everywhere else."); this._again(); return true; }
    if (!core.pourable(...ll)) { this._aside("No data here.", "The model leaves this water out. It does not mean that it is still."); this._again(); return true; }
    this.tried = true; this.asking = false; core.pour(...ll, PATCH); return true;
  }
  // The story waits for a drop: whoever does not want to press anything gets one after a while, and everybody can see that coming.
  // Where the drop falls by itself: where it always did, or in the middle of what somebody has gone close to.
  _offered() { const { core } = this, { cam } = core, p = core.locate(...FIRST), at = [cam.lat, ((((cam.lon + 180) % 360) + 360) % 360) - 180]; return p && p[0] > 0 && p[0] < innerWidth && p[1] > 0 && p[1] < innerHeight ? FIRST : core.pourable(...at) && !core.onLand(...at) ? at : FIRST; }
  _again() { if (this.asking) this.world.ready(12, () => this.press(this._offered(), true), DROP); }
  // A word in passing: with dye in the water the story goes on underneath, and is taken up again.
  _aside(title, text) { if (!this.tale) { this.say(title, text); return; } if (this.tale.told || this.beneath?.on) return; this.say(title, text); this.quietly = performance.now() + 2200; }
  _dye() {
    this.point.hide();
    const run = this.core.dye?.run; if (!run) { if (this.tale) { this._up(); this.tale = null; this._rest(); } return; }
    if (this.tale?.run !== run) { this.box.classList.remove("first"); this.tale = { run, watch: new Watch(run.pos.length / 3 / (run.hours + 1), 6), k: null, told: false, hands: this.core.cam.hands, way: [], born: performance.now() }; this.say("Dye.", "It goes where the water goes."); this.core.S.speed = 8; }
    if (run.error === "land") { this.tale = null; this.say("Too close to the land.", "Try a little further out."); this.core.washDye(); }
  }
  // Watch: the end is known as soon as it is computed; it is said when it is seen to happen.
  _tick() {
    const { core, tale } = this; if (tale && !tale.told && !this.act && !this.world.free) core.S.speed = flow(core.S.t - tale.run.t0); setText(this.src, this.act?.credit ?? `${creditText(core)} A model of the sea's surface, not a forecast.`); 
    if (!tale || this.act || this.beneath?.on) return; const { run } = tale; if (core.dye?.run !== run || run.error) return;
    const now = clamp(Math.floor(core.S.t - run.t0), 0, run.done), x = tale.watch.take(run.pos, run.done); if (!x || !tale.watch.at[now]) return;
    if (run.done === run.hours && !tale.k) { tale.k = findOf(x); tale.end = x; tale.since = run.hours; for (let h = run.hours; h > 3 && findOf(tale.watch.at[h]) === tale.k; h--) tale.since = h; }
    const m = tale.watch.at[now]; tale.now = m; if (m.mid) { tale.mid = xyzToLatLon(...m.mid); tale.long = m.long; }
    this._follow(m);
    if (core.S.t >= run.t0 + (run.shown ?? run.hours) - 0.02 && run.done === run.hours) core.setPlaying(false);      // the story ends where it ends
    if (tale.told || now < 1 || performance.now() < (this.quietly || 0)) return;
    if (tale.k && now >= Math.min(tale.since + 2, run.hours) && (this.left() <= 0 || core.still || this.world.free)) { tale.told = true; this._tell(); }
    else this.clock("Dye.", "It goes where the water goes.", [], now < 20 ? "" : `Day ${Math.floor(now / 24) + 1}: ${m.moved < 15 ? "hardly moved" : `${km(m.moved)} from where you let it go`}.`);
  }
  // The view goes with the dye, as long as the visitor does not hold the globe.
  _follow(m) {
    const { cam } = this.core, { tale } = this; if (cam.fly || cam.pose || cam.held || !m.mid) return; if (cam.hands !== tale.hands) { if (this.world.idle > 7 && !this.core.still) tale.hands = cam.hands; return; } tale.base ??= cam.dist;
    const need = 1 + m.long / R_KM / (2 * TAN * (this.page.phone() ? 0.3 : 0.4)), [lat, lon] = tale.mid; cam.goal = [clamp(lat, -80, 80), lon, Math.max(tale.base, need)];
  }

  // ---------------------------------------------------------------- what it was
  _tell() {
    const { tale, core } = this, { k, end: x, run } = tale, days = Math.round(run.hours / 24), new_ = KINDS.includes(k) && !this.kept.some((t) => t.k === k), near = PLACES.filter((p) => p.with.includes("cspeed") && p.id !== "caspian").map((p) => [R_KM * angleBetween(p.at, tale.mid), p]).sort((a, b) => a[0] - b[0])[0];
    if (KINDS.includes(k)) this._keep(tale);
    const name = near && near[0] < 650 && (k === "river" || k === "ring") ? ` On the map, this is ${/rings|storms/.test(near[1].name) ? "" : "near "}the ${near[1].name}.` : "", v = (1000 * x.moved) / (3600 * run.hours), acts = [];
    if (["ring", "river"].includes(k) && Math.abs(tale.mid[0]) > 9) acts.push(["look beneath it", () => this.look()]);
    if ((this.world.free || ["still", "shore", "drift", "thread"].includes(k)) && core.src.ref) acts.push(["what if it were not water?", () => this.other()]);
    const [title, text] = {
      ring: ["It goes round.", `Your dye has gone ${times(x.turns)} in five days, and only ${km(x.moved)} away: a wheel of water.${name}`],
      river: ["It runs.", `${km(x.moved)} in five days, day and night, ${pace(v)}. There is a river here, without banks, in the middle of the sea.${name}`],
      thread: ["It is drawn out.", `It was ${km(2 * PATCH)} across. Now it is ${km(x.long)} long. The two marks went in side by side.`],
      parted: ["It comes apart.", "One patch went in, and there are two. Between them the sea pulls both ways."],
      shore: ["It meets the land.", `${Math.round(100 * x.ashore)} of 100 specks have reached a coast. The model leaves them where they touch it.`],
      still: ["It hardly moves.", `${x.moved < 10 ? "Less than 10 km" : km(x.moved)} in five days. About a quarter of the sea is like this.`],
      drift: ["It drifts.", `${km(x.moved)} in ${days === 5 ? "five" : days} days, and it is losing its shape. ${this._clue()}`],
    }[k] || ["It is gone.", "It has left the data."];
    if (!this.world.free) { this.world.at = "water"; this.world.come(); this.world.show(); } this.told_ = 0.62; this.world.ready(9 + 5 * Math.min(4, (this.presses || 1) - 1), () => this.wonder(), core.src.ref ? OILY : ""); if (k === "thread" || k === "parted") this._pair(); this.say(title, text, acts, this.world.free && new_ && this.kept.length < KINDS.length ? this._clue() : "");
  }
  // Two specks that began next to each other and ended furthest apart.
  _pair() {
    const { tale } = this, { run } = tale, n = run.pos.length / 3 / (run.hours + 1), at = (h, i) => { const j = 3 * (n * h + i); return [run.pos[j], run.pos[j + 1], run.pos[j + 2]]; }, d = (a, b) => R_KM * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); let best = null;
    for (let i = 0; i < n; i += 3) { const a = at(0, i), a1 = at(run.hours, i); if (!(a1[0] || a1[1] || a1[2])) continue; for (let j = i + 1; j < n; j += 7) { const b1 = at(run.hours, j); if (!(b1[0] || b1[1] || b1[2])) continue; const e = d(a1, b1); if (best && e <= best.e) continue; const s = d(a, at(0, j)); if (s < 9 && s > 0) best = { i, j, e, s }; } }
    if (best) tale.pair = best;
  }
  _keep(tale) {
    if (this.kept.some((t) => t.k === tale.k)) return; const { run } = tale; this.kept.push({ k: tale.k, at: [run.lat, run.lon], way: tale.watch.at.filter((x) => x?.mid).map((x) => xyzToLatLon(...x.mid)) });
    const s = this.slots.find((q) => q.k === tale.k); portrait(s.cv, run, tale.end.mid); setText(s.name, NAME[tale.k]); s.b.disabled = false; s.b.setAttribute("aria-label", `${NAME[tale.k]}: see it again`); s.b.classList.add("got"); this.shelf.hidden = this.kept.length < 2;      // one alone is what one is looking at; places for what has not been found would only ask what they are
    s.b.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }
  back(k) { const t = this.kept.find((q) => q.k === k); if (t) { this._up(); this.core.setScene({ current: true }, { fresh: true }); this.core.pour(...t.at, PATCH); } }

  // ---------------------------------------------------------------- what if
  // The story asks it by itself: oil at the same place, in the same hour. Then it goes to where that happened.
  wonder() { const { core } = this; if (!core.src.ref || !core.dye?.run || this.tale?.k === "land") { this.world.next(); return; } this.core.S.speed = 5; this.other(); this.asked_ = true; this.things.at(-1).click(); setText(this.title, "Now the wind."); setText(this.text, "Both began at the same place. The wind pushes only the oil."); }      // the same words as when it comes: nothing flashes by
  other() {
    const { core } = this, { tale } = this; tale.told = true; tale.hands = core.cam.hands; const pick = (id, name) => { const b = button(name, () => { this.world.wait = null; this.adrift = true; this.let_ = id; core.letGo(id, 72).then((o) => { if (o) this._others(); else { this.adrift = false; this.world.ready(12); } }); setText(this.text, "Fetching the wind of these days…"); }, { "aria-pressed": "false" }); b.dataset.id = id; return b; };
    this.things = [pick("raft", "a raft"), pick("person", "a person"), pick("oil", "oil")]; this.say("What if it were not water?", "Let something else go at the same place, in the same hour. The wind pushes it, the dye it cannot reach.", this.things); this.world.ready(25);
  }
  _others() {
    const { core } = this, f = core.afloat?.facts(); if (!f || !this.things?.[0].isConnected) return; for (const b of this.things) b.setAttribute("aria-pressed", `${b.dataset.id === f.thing}`);
    const it = { oil: "The oil", person: "The person", raft: "The raft" }[f.thing], land = f.land > 0.005 ? ` ${f.land < 0.01 ? "Fewer than 1" : Math.round(100 * f.land)} of 100 specks have reached a coast.` : "";
    const soon = f.hours < 44 || f.km === null; setText(this.title, soon ? "Now the wind." : "That is the wind."); setText(this.text, soon ? `Both began at the same place. The wind pushes only ${it.toLowerCase()}.` : `After ${Math.round(f.hours)} hours ${it.toLowerCase()} is ${km(f.km)} from the dye.${land}`);
    this.told_ = 0.62 + (0.38 * f.hours) / 72; if (f.hours > 70 && this.heard !== core.afloat.o) { this.heard = core.afloat.o; this.adrift = false; this.world.ready(this.asked_ ? 4 : 14); } else if (f.hours <= 70 && this.heard !== core.afloat.o) this.world.wait = null;
    if (!this.sure) this.sure = button("how sure is this?", () => { const r = core.dye?.run; if (!r) return; const q = { at: [r.lat, r.lon], t0: r.t0, thing: core.afloat?.thing ?? this.let_ ?? "oil", still: r.frozen };      // pressed while the next thing is still on its way: that one
      this.away(); core.openLab("afloat", q); }); if (!this.sure.isConnected) this.acts.append(this.sure); this.talk = "";
  }

  // ---------------------------------------------------------------- beneath
  async look() {
    const { core, tale } = this, h = clamp(HEIGHTS - tale.run.t0, 0, tale.run.hours), m = tale.watch.at[h], mid = xyzToLatLon(...m.mid); this.say("Beneath it…", "Fetching the height of the sea.");
    const B = await core.toLoad(() => import("./beneath.js")); if (!B || !this.on || this.tale !== tale) return; this.beneath ||= new B.Beneath(core); const ok = await this.beneath.open(B.placesOf(tale.run, h, core.mobile ? 2 : 3), mid, Math.max(120, m.long)); if (this.tale !== tale) { this._up(); return; }
    if (!ok) { this._up(); this.say("It cannot be shown here.", "The heights of the sea are missing."); this.world.ready(8, () => this.wonder(), OILY); return; }
    const { over, across } = this.beneath.relief(mid), cm = (v) => (v >= 0.95 ? `${v.toFixed(1)} m` : `${Math.round((100 * v) / 5) * 5} cm`), ring = tale.k === "ring" && Math.abs(over) >= 0.05;
    this.hold ||= this._holder(); this.side = this.beneath.landward(mid, this.beneath.toward); this.world.ready(24, () => { this.again(); this.wonder(); }, OILY);
    this.say(ring ? (over > 0 ? "There is a hill beneath it." : "There is a hollow beneath it.") : "The sea leans here.", `${ring ? `The water in the middle stands ${cm(Math.abs(over))} ${over > 0 ? "higher" : "lower"} than the water around.` : `One side stands ${cm(across)} higher than the other.`} Why does it not run ${ring && over < 0 ? "in" : "down"}?`, [this.hold, ["back to the dye", () => this.again()]], "Drawn 200 000 times too tall. Heights from the same model, 5 January 2022.");
  }
  // A button that is held, not pressed: as long as the hand is on it, the Earth stands still.
  _holder() {
    const b = el("button", { class: "hold" }, "hold the Earth still"), set = (v) => { const w = this.beneath; if (!w?.on || w.held === v) return; if (v) w.again(); w.held = v; b.classList.toggle("on", v); b.setAttribute("aria-pressed", `${v}`); navigator.vibrate?.(v ? 20 : 8); this._held(v); };
    b.addEventListener("pointerdown", (e) => { try { b.setPointerCapture(e.pointerId); } catch { /* synthetic */ } set(true); }); for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(n, () => set(false));
    b.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter")) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) set(true); } }); b.addEventListener("keyup", () => set(false)); b.addEventListener("blur", () => set(false)); b.addEventListener("contextmenu", (e) => e.preventDefault()); return b;
  }
  // Only the words change; the button under the hand stays where it is.
  _held(v) {
    this.talk = ""; setText(this.title, v ? "The Earth stands still." : "It turns again."); write(this.title, 360, this.core.still);
    setText(this.text, v ? "Nothing turns the water aside now. It runs straight down." : "The water sets off downhill, and the turning Earth turns it aside until it runs along the slope. So it goes round, and the hill stays.");
    setText(this.small, "A thought experiment: a few rules on the model's sea, the hill held in place."); 
  }
  again() { const { tale } = this; this._up(); this.core.setScene({ current: true }, { fresh: true }); this.core.replay(); this.core.travel(tale.mid, { dist: tale.base || 1.3 }); tale.told = false; this.talk = ""; }
  _up() { if (this.beneath?.on) { this.beneath.close(); if (this.on) this.core.setScene({ current: true }, { fresh: true }); } }

  // The sea without a mouse: the arrows turn the Earth under a ring in the middle, Enter presses there.
  key(k) {
    if (this.world.key(k)) return true; if (this.act?.key(k)) return true; if (this.act && k === "Enter") return false;
    const { cam } = this.core, way = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 0], ArrowDown: [-1, 0] }[k], [lat, lon, dist] = cam.goal || [cam.lat, cam.lon, cam.dist];
    if (k === "Escape") { this.away(); return true; }
    if (way && !this.beneath?.on && !cam.fly) { const s = clamp(8 * (dist - 1), 1.5, 10); this.aim = true; if (this.tale) this.tale.hands = NaN; cam.goal = [clamp(lat + s * way[0], -75, 75), lon + (s * way[1]) / Math.max(0.4, Math.cos((lat * Math.PI) / 180)), dist]; return true; }
    if (k === "Enter" && !/^(BUTTON|A)$/.test(document.activeElement?.tagName) && !this.beneath?.on && !cam.fly) { const at = this.aim ? [cam.lat, ((((cam.lon + 180) % 360) + 360) % 360) - 180] : this.tried && !this.asking ? null : FIRST; this.aim = false; if (at) this.press(at); return true; }
    return false;
  }

  // ---------------------------------------------------------------- what reaches a shore: a story of its own on the same Earth
  // It brings open, close, press, key, ink; it speaks through say, points with anchor {at, rad}, and leaves through leave.
  early(name) { bring(name).then((M) => M.warm?.(this.core)).catch(() => { /* asked for again when it is needed */ }); }
  async enter(name, arg = null) {
    const { core } = this; if (!this.on) return; core.melt(); this.point.hide(); if (this.act?.scene === name && this.act.enter) { this.act.enter(arg); return; } const turn = (this.turn_ = (this.turn_ || 0) + 1); this.leaving_ = true; this._drop(); this._up(); core.untilt(); if (name !== "oil") core.washDye(); this.tale = null; this.box.classList.remove("first"); document.body.classList.add("telling");
    const M = await core.toLoad(() => bring(name)); if (turn !== this.turn_) return; this.leaving_ = false; if (!this.on) return; if (!M) { document.body.classList.remove("telling"); this.say("It cannot be shown here.", "This part of the page could not be loaded."); this.world.ready(8); return; } core.washDye(); const act = new (M.WaveStory || M.RisingStory || M.GulfStory || M.PlasticStory || M.LastStory || M.TravelStory || M.ClimbStory)(this, name); act.scene = name; this.act = act; this.world.at = name; this.world.come(); this.world.show(); this.page.layout(); await act.open(arg);
  }
  // The view goes where a scene wants it, as long as no hand is on the globe; some seconds after the last one it goes on. want(): [lat, lon, distance].
  follow(want, seconds = 0) { this.view = want; const { cam } = this.core; this.hands = cam.hands; if (want && seconds) this.core.flyTo(...want(), this.core.still ? 0.01 : seconds); }
  _lead() {
    const { cam } = this.core; if (!this.view || !this.act || this.paused || cam.fly || cam.held || cam.pose) return; if (cam.hands !== this.hands) { if (this.world.idle < 7) return; this.follow(this.view, 1.8); return; } cam.goal = this.view();
  }
  // The same for a slanting view: want is [lat, lon, direction looked in, lean, distance].
  glide(want, dt) {
    const { core } = this, { tilt, cam } = core; if (!tilt || this.paused) return; if (cam.hands !== this.slid) { this.slid = cam.hands; this.loose = !!this.sliding; } this.sliding = true; const idle = this.world.idle; if (this.loose && idle < 7) return;
    const f = core.still ? 1 : 1 - Math.exp(-dt * (this.loose ? 1 : 3)); if (this.loose && idle > 10) this.loose = false; const turn = (a, b) => (((b - a + 540) % 360) + 360) % 360 - 180; tilt.lat += (want[0] - tilt.lat) * f; tilt.lon += turn(tilt.lon, want[1]) * f; tilt.toward += turn(tilt.toward, want[2]) * f; tilt.lean += (want[3] - tilt.lean) * f; tilt.far += (want[4] - tilt.far) * f; tilt.drift = 0;
  }
  _drop() { this.sliding = this.loose = this.adrift = false; this.point.hide(); if (!this.act) return; const a = this.act; this.act = null; this.anchor = this.view = null; a.close(); document.body.classList.remove("telling"); }
  leave() { this.away(); }
  // The title changes with the clock: no handwriting each time. And a word that comes and goes under the hand.
  still(text) { setText(this.title, text); this.title.style.setProperty("--weight", "360"); }
  // Words that run with a clock: the buttons stay the same elements, or a finger would lose the one it is on.
  clock(title, text, acts = [], fine = "") { const key = `clock|${acts.length}|${acts.map((a) => a[0])}`; if (this.talk !== key) { this.say(title, text, acts, fine); this.talk = key; this.words = plain(text); } else if (this._new(text) && !this.core.still) this._rise(plain(title) === plain(this.title.textContent) ? 0 : 450, plain(fine) !== plain(this.small.textContent)); this.still(title); setText(this.text, text); if (!this.was) setText(this.small, fine); }
  whisper(text) { this.was ??= this.small.textContent; setText(this.small, text || this.was); if (!text) this.was = null; }

  // ---------------------------------------------------------------- leaving a place
  // Back to the first scene, with everything that was found; and the end of the story, which is the same place, all of it open.
  // The drop is let fall by whoever is there. The globe stands so near already that nothing travels while it falls.
  water() {
    const { core } = this; this.away(false); this.presses = 0; this.asking = true; core.S.t = STORY.begin; core.S.speed = 0.7; core.flyTo(...FIRST, 1.28, core.still ? 0.01 : 2.6); this.steady = core.cam.hands; this.at = null; this.side = 1;
    this.say("Let a drop of dye fall.", `${core.touch ? "Touch" : "Press"} the sea, wherever you like.`); this._again();
  }
  finale() { this.away(false); this.world.at = "last"; this.world.show(); this.say("Enough to act on. Not enough to stop asking.", "One Earth, most of it hardly looked at. What would you like to know?"); this.core.home(14, -62); this.spun = this.core.cam.hands; this.spin = -62; }
  // Left by the visitor, everything unfolds around the Earth again.
  away(left = true) { const { core } = this; this.asking = false; core.S.speed = 8; this.point.hide(); core.melt(); if (left && (this.act || this.world.thread)) this.world.left(); else if (left) { this.world.free = true; this.world.hush(); } this.turn_ = (this.turn_ || 0) + 1; this.world.wait = null; this.told_ = 0; this.adrift = false; this._drop(); this._up(); core.untilt(); core.washDye(); this.tale = null; core.setScene({ current: true }, { fresh: true }); core.setPlaying(true); this.page.layout(); core.home(); this._rest(); if (left) this.page.explore(); }
  // To the streets where the sea comes up: a page of its own (sea-level/).
  toTown(t) { const { core } = this; if (this.leaving) return; this.leaving = true; this.world.wait = null; this.world.keep(); this._up(); core.washDye(); this.anchor = null; setTimeout(() => { document.body.classList.add("going"); setTimeout(() => (location.href = `sea-level/?at=${t.id}`), core.still ? 0 : 450); }, core.still ? 0 : 200); addEventListener("pageshow", (e) => { if (e.persisted) { this.leaving = false; document.body.classList.remove("going"); this.away(); } }, { once: true }); }

  // ---------------------------------------------------------------- every frame: marks on the water, and the words beside it
  _frame(dt, ink) {
    const { core, tale } = this, { cam } = core, phone = this.page.phone(), t = performance.now() / 1000;
    this.world.tick(dt); if (!this.on) return; this.world.frame(dt, ink); this._seed(dt, ink); if (this.act) { this._lead(); this.act.ink?.(ink); this.point.frame(dt, ink, false); if (!phone) this._stand(dt, ink); else if (this.moved) { this.moved = false; this.box.style.removeProperty("transform"); } return; }
    if (this.asking) cam.autoRotate = false;      // it does not turn away under a hand that aims
    // The sea that is offered stays in view. Whoever goes closer or a little aside is left there; only one who has turned far away is brought back.
    if (this.asking && !cam.fly && !cam.held && (cam.hands === this.steady || (this.world.idle > 7 && (cam.dist > 1.7 || angleBetween([cam.lat, cam.lon], FIRST) > 0.24)))) { this.steady = cam.hands; cam.goal = [...FIRST, 1.28]; }
    if ((!this.tried || this.asking) && !cam.fly) this._offer(ink);
    // The ways of what was found stay on the Earth, in the visitor's ink.
    if (!this.beneath?.on) for (const q of this.kept) if (q.at[0] !== tale?.run.lat || q.at[1] !== tale?.run.lon) { ink.path(q.way, { color: "rgba(242,85,155,0.75)", width: 1.4 }); ink.dot(...q.at, { r: 2.6, fill: "#f2559b" }); }
    if (tale && !this.beneath?.on) {
      const now = core.S.t - tale.run.t0, way = []; for (let h = 0; h <= Math.min(now, tale.watch.h); h += 2) { const x = tale.watch.at[h]; if (x?.mid) way.push(xyzToLatLon(...x.mid)); }
      if (way.length > 1) { if (tale.mid) way.push(tale.mid); ink.path(way, { color: "#f2559b", width: 1.6 }); } ink.dot(tale.run.lat, tale.run.lon, { r: 4, fill: null, ring: "#f2559b", width: 1.6 });
      if (tale.pair && tale.told && !this.things?.[0].isConnected) { const { run, pair } = tale, n = run.pos.length / 3 / (run.hours + 1), h = clamp(Math.floor(now), 0, run.done), p = [pair.i, pair.j].map((i) => xyzToLatLon(...run.pos.subarray(3 * (n * h + i), 3 * (n * h + i) + 3))); ink.path(p, { color: "#fff", width: 1.2, dash: [2, 4] }); for (const q of p) ink.dot(...q, { r: 5, fill: "#fff", ring: "#04060a", width: 1.5 }); }
    }
    const fell = tale && !core.still ? (performance.now() - tale.born) / 1000 : 9; if (fell < 2.2 && !this.beneath?.on) { const g = ink._on(); for (const w of [0, 0.35]) { const q = clamp((fell - w) / 1.7, 0, 1); if (q > 0 && q < 1) { g.globalAlpha = 0.9 * (1 - q) ** 1.5; ink.dot(tale.run.lat, tale.run.lon, { r: 5 + 95 * Math.sqrt(q), fill: null, ring: "#fff", width: 2 - q }); } } g.globalAlpha = 1; }      // where it fell in
    if (this.aim && !this.beneath?.on) { ink.dot(cam.lat, cam.lon, { r: 13, fill: null, ring: "#f2559b", width: 2 }); ink.dot(cam.lat, cam.lon, { r: 2, fill: "#f2559b" }); }
    if (core.afloat?.thing) this._others(); this.point.frame(dt, ink, this.world.free);
    if (!phone) this._stand(dt, ink); else if (this.moved) { this.moved = false; this.box.style.removeProperty("transform"); }
  }
  // Anywhere will do: rings come and go over all the sea in view, as if it had begun to rain, and one goes with the pointer.
  _offer(ink) {
    const { core } = this, g = ink._on(), now = performance.now(), sea = (ll) => ll && core.pourable(...ll) && !core.onLand(...ll), at = core.S.hover, W = innerWidth, H = innerHeight; this.drops = (this.drops || []).filter((d) => now - d.t < 2400);
    if (now - (this.dropped || 0) > (core.still ? 0 : 420) && this.drops.length < (core.still ? 5 : 7)) { const ll = core.pickAt(W * (0.12 + 0.84 * Math.random()), H * (0.1 + 0.74 * Math.random())); if (sea(ll)) { this.dropped = now; this.drops.push({ ll, t: core.still ? Infinity : now }); } }
    for (const d of this.drops) { const q = core.still ? 0.35 : (now - d.t) / 2400; g.globalAlpha = 0.6 * (1 - q) ** 1.4; ink.dot(...d.ll, { r: 3 + 26 * Math.sqrt(q), fill: null, ring: "#fff", width: 1.5 }); }
    g.globalAlpha = 1; if (at && !core.touch && sea(at)) { ink.dot(...at, { r: 15, fill: null, ring: "#fff", width: 2 }); ink.dot(...at, { r: 3.5, fill: "#ff8f73" }); }
  }
  // The way back to the instruments: beside the folded scale at the edge of the Earth where there is room for it, else in the corner, beside a small one.
  // It is a way out, so it must be easy to hit: while the camera travels it does not ride along on the edge, but waits in the corner, and under a finger it stands.
  _seed(dt, ink) {
    const { cam } = this.core, end = cam.fly ? cam.fly.to[2] : cam.goal?.[2] ?? cam.dist, calm = !this.act?.trip && Math.abs(Math.log(end / cam.dist)) < 0.08, now = performance.now(); if (now - (this.sownAt || 0) > 400) this.sown = null; this.sownAt = now;
    const b = this.seed, phone = this.page.phone(), w = (b.w ||= b.offsetWidth || 96), h = (b.h ||= b.offsetHeight || 40), W = innerWidth, still = this.core.still, f = this.act?.name === "level" ? null : foldOf(this.core), fits = calm && f && f.x > 0.3 * W && f.x + 22 + w < W - 12 && f.y > 90 && f.y < innerHeight - 130, to = fits ? [f.x + 22, f.y - h / 2] : [W - (phone ? 10 : 24) - w, phone ? 6 : 14], was = this.sown, k = !was || still ? 1 : b.matches(":active") ? 0 : 1 - Math.exp(-dt * 7);
    this.sown = was ? [was[0] + (to[0] - was[0]) * k, was[1] + (to[1] - was[1]) * k] : to; b.style.setProperty("transform", `translate(${this.sown[0].toFixed(1)}px, ${this.sown[1].toFixed(1)}px)`);
    const near = clamp(1 - Math.hypot(this.sown[0] - to[0], this.sown[1] - to[1]) / 60, 0, 1), e = still ? 1 : 1 - Math.exp(-dt * 9); this.lit = (this.lit || 0) + ((b.matches(":hover, :focus-visible") ? 1 : 0) - (this.lit || 0)) * e; this.onEdge = (this.onEdge ?? (fits ? 1 : 0)) + ((fits ? near : 0) - (this.onEdge ?? 0)) * e;
    const o = { dt, lit: this.lit, t: performance.now() / 1000 }; if (fits) folded(this.core, ink, f, { ...o, show: this.onEdge }); foldedSmall(this.core, ink, this.sown[0] + 13, this.sown[1] + h / 2, { ...o, show: fits ? 0 : 1 - this.onEdge });
  }
  // The words stand on the water next to the dye, on the side where there is room, and a thin line leads to it.
  _stand(dt, ink) {
    if (this.act) { this._beside(dt, ink); return; }
    const { core, tale, box } = this, mid = this.asking ? null : this.beneath?.on ? this.beneath.mid : tale?.mid ?? (tale && [tale.run.lat, tale.run.lon]), W = innerWidth, H = innerHeight, p = mid && (!core.cam.fly || this.beneath?.on) && core.locate(...mid), w = box.offsetWidth || 300, h = box.offsetHeight || 90; let to;
    const gap = core.afloat?.thing ? 175 : 60, rad = this.asking ? 40 : tale && p ? clamp(((tale.long || 100) / 2 / R_KM / (core.cam.pose ? (core.tilt?.far ?? 0.3) : core.cam.dist - 1) / (2 * TAN)) * H, 30, 0.3 * W) : 0;
    // Rather on the side the dye did not come from: its way should stay in sight.
    if (p && tale && !this.beneath?.on) { const o = core.locate(tale.run.lat, tale.run.lon), d = o ? o[0] - p[0] : 0; if (Math.abs(d) > rad + 40) this.side = d > 0 ? -1 : 1; }
    if (p) { if (this.side > 0 ? p[0] + rad + gap + w > W - 28 : p[0] - rad - gap - w < 28) this.side = p[0] + rad + gap + w <= W - 28 ? 1 : -1; to = [this.side > 0 ? p[0] + rad + gap : p[0] - rad - gap - w, clamp(p[1] - h / 2, 70, H - h - 150)]; to[0] = clamp(to[0], 28, W - w - 28); }
    else if (this.asking) to = [Math.max(32, 0.045 * W), clamp(0.4 * H - h / 2, 96, H - h - 150)];      // on the land, so that all the sea is free
    else to = tale ? this.at || [W * 0.62, H * 0.4] : [(W - w) / 2, H - h - (this.shelf.hidden ? (this.world.line.hidden ? 26 : 76) : 168)];
    const k = !this.at || core.still ? 1 : 1 - Math.exp(-dt * 6); this.at = this.at ? [this.at[0] + (to[0] - this.at[0]) * k, this.at[1] + (to[1] - this.at[1]) * k] : to; this.moved = true; box.style.setProperty("transform", `translate(${this.at[0].toFixed(1)}px, ${this.at[1].toFixed(1)}px)`); box.classList.toggle("beside", !!tale || !!this.asking);
    if (p && (tale || this.asking)) { const g = ink._on(), y = this.at[1] + 20, x = this.side > 0 ? this.at[0] - 12 : this.at[0] + w + 12, q = (tale && this._nearest(x, y)) || p, d = Math.hypot(q[0] - x, q[1] - y); if (d > 26) { const f = (d - (this.asking ? 50 : 14)) / d; g.setLineDash([]); g.strokeStyle = "rgba(243,246,247,0.55)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (q[0] - x) * f, y + (q[1] - y) * f); g.stroke(); } }
  }
  // In a story the words stand at the left, beside the Earth, and a line leads to what they speak of.
  _beside(dt, ink) {
    const { box } = this, W = innerWidth, H = innerHeight, w = box.offsetWidth || 320, h = box.offsetHeight || 120, to = [Math.max(32, 0.045 * W), clamp(0.46 * H - h / 2, 96, Math.max(96, H - h - 150))], k = !this.at || this.core.still ? 1 : 1 - Math.exp(-dt * 6);
    this.at = this.at ? [this.at[0] + (to[0] - this.at[0]) * k, this.at[1] + (to[1] - this.at[1]) * k] : to; this.moved = true; box.style.setProperty("transform", `translate(${this.at[0].toFixed(1)}px, ${this.at[1].toFixed(1)}px)`); box.classList.add("beside");
    const a = this.anchor, p = a && (a.xy ? a.xy() : !this.core.cam.fly && this.core.locate(...a.at)); if (!p) return; const x = this.at[0] + w + 12, y = this.at[1] + 20, d = Math.hypot(p[0] - x, p[1] - y), f = (d - a.rad) / d; if (d < a.rad + 20 || p[0] < x) return;
    const g = ink._on(); g.setLineDash([]); g.strokeStyle = "rgba(243,246,247,0.55)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (p[0] - x) * f, y + (p[1] - y) * f); g.stroke();
  }
  // The speck of the dye that is nearest to a place on the screen: the line from the words ends there, not in the empty middle of a curl.
  _nearest(x, y) {
    const { core, tale } = this, b = this.beneath?.on ? this.beneath.specks : null, { run } = tale, n = b ? b.n : run.pos.length / 3 / (run.hours + 1), h = clamp(Math.floor(core.S.t - run.t0), 0, run.done), step = Math.max(1, Math.floor(n / 70)); let best = null, d = Infinity;
    for (let i = 0; i < n; i += step) { let q; if (b) { if (!b.live[i]) continue; q = [b.lat[i], b.lon[i]]; } else { const j = 3 * (n * h + i), v = run.pos.subarray(j, j + 3); if (!(v[0] || v[1] || v[2])) continue; q = xyzToLatLon(...v); } const s = core.locate(...q); if (!s) continue; const e = Math.hypot(s[0] - x, s[1] - y); if (e < d) { d = e; best = s; } }
    return best;
  }
}

// A small picture of the dye as it was in the end, north up, as large as it fits: what is kept is what really happened.
export function portrait(cv, run, mid) {
  const g = cv.getContext("2d"), S = cv.width, n = run.pos.length / 3 / (run.hours + 1), o = mid, s = Math.hypot(o[0], o[2]) || 1e-9, e = [o[2] / s, 0, -o[0] / s], no = [o[1] * e[2] - o[2] * e[1], o[2] * e[0] - o[0] * e[2], o[0] * e[1] - o[1] * e[0]], pts = [];
  for (let i = 0; i < n; i++) for (let h = run.hours; h >= 0; h--) { const j = 3 * (n * h + i), q = [run.pos[j], run.pos[j + 1], run.pos[j + 2]]; if (!(q[0] || q[1] || q[2])) continue; pts.push([q[0] * e[0] + q[1] * e[1] + q[2] * e[2], q[0] * no[0] + q[1] * no[1] + q[2] * no[2], Math.sqrt((i + 0.5) / n)]); break; }
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = (0.84 * S) / Math.max(x1 - x0, y1 - y0, 1e-9); g.clearRect(0, 0, S, S);
  for (const [x, y, q] of pts) { const c = [255, Math.round(237 - 145 * q * q), Math.round(199 - 122 * q * q)]; g.fillStyle = `rgba(${c},0.5)`; g.beginPath(); g.arc(S / 2 + (x - (x0 + x1) / 2) * k, S / 2 - (y - (y0 + y1) / 2) * k, 1.7, 0, 7); g.fill(); }
}
