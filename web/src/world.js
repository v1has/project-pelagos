// The Earth belongs to the visitor, and one story runs through it. When the page opens, the instruments unfold around the Earth (unfold.js),
// then the light goes down once and one button stands in it: the way into the story. Whoever takes it is led: the instruments fold up, and if
// one does nothing, it goes on. Whoever does not, or leaves it later, has the open Earth: nothing happens by itself there, every light on it
// can be entered and left, and the way back into the story stays where the button went.
//
// Nobody has to look for that way. It is one button, at one place. In the story it says what comes, and when a scene has said what it has to
// say it lights up and fills, and then it presses itself. Everything else that can be pressed is a side road.
//
// This file knows the order of the scenes, how long each may stand when it has said what it has to say, and what lies on the Earth to be
// found. What a scene does is its own business (quiet.js, gulf.js, tsunami.js, plastic.js, rising.js, climb.js, last.js); it tells this file through ready().
// Why it is built this way: docs/design/world-2026-12.md.
import { el, setChildren } from "./ui.js";
import { button } from "./parts.js";
import { arc, angleBetween } from "./geo.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// In the order of the story. span: how long the thing itself took; wide: its share of the line.
export const SCORE = [
  { id: "water", name: "a drop of dye", span: "5 days", wide: 1.1 },
  { id: "oil", name: "an oil spill", span: "87 days", wide: 1.7 },
  { id: "plastic", name: "what does not go away", span: "decades", wide: 1.8 },
  { id: "wave", name: "a wave", span: "24 hours", wide: 1.2 },
  { id: "sea", name: "the sea itself", span: "170 years", wide: 1 },
  { id: "land", name: "cities by the sea", span: "today", wide: 1.7 },
  { id: "roof", name: "the highest land", span: "3 650 m up", wide: 0.8 },
  { id: "level", name: "any height of the sea", span: "a thought", wide: 1 },
  { id: "last", name: "what do we know?", span: "so far", wide: 1.2 },
];
// What lies on the Earth. Each belongs to a scene and can be entered from anywhere, before the story comes to it or after.
// kind: what one finds there, for the names on the open Earth (hotspots.js).
export const LANDMARKS = [
  { id: "summer", name: "the summer of 2010", at: [28.74, -88.37], go: ["oil"], kind: "an oil spill" },
  { id: "lego", name: "13 February 1997", at: [49.6, -7], go: ["plastic"], kind: "what does not go away" },
  { id: "japan", name: "11 March 2011", at: [38.3, 142.4], go: ["wave"], kind: "a wave" },
  { id: "amsterdam", name: "Amsterdam", at: [52.37, 4.9], go: ["land", "amsterdam"] },
  { id: "jakarta", name: "Jakarta", at: [-6.15, 106.83], go: ["land", "jakarta"] },
  { id: "shanghai", name: "Shanghai", at: [31.23, 121.48], go: ["land", "shanghai"] },
  { id: "venice", name: "Venice", at: [45.44, 12.33], go: ["land", "venice"] },
  { id: "mumbai", name: "Mumbai", at: [18.95, 72.84], go: ["land", "mumbai"] },
  { id: "new-york", name: "New York", at: [40.71, -74.0], go: ["land", "new-york"] },
  { id: "lhasa", name: "Lhasa", at: [29.65, 91.13], go: ["roof"], kind: "the highest land" },
];
export const WANDER = 26, SOON = 10, LATE = 20, ASK = 14;       // seconds: in the story, without a hand and without a scene, until it goes on; how long before that one sees it coming; until a scene is late; how long the light stays down
export const BEGIN = "begin the story", BACK = "back to the story", OUT = "back to the Earth", FREE = "explore the Earth";

// The next scene that has not been seen, after one; the first unseen if none is left behind it; null when all have been, and after the last: it ends there.
export function after(id, seen, order = SCORE.map((s) => s.id)) { const i = order.indexOf(id), rest = [...order.slice(i + 1), ...order.slice(0, Math.max(0, i))]; if (id === order.at(-1)) return null; return rest.find((x) => !seen.has(x)) ?? null; }

export class World {
  constructor(quiet) {
    Object.assign(this, { quiet, core: quiet.core, seen: new Set(), at: "water", paused: false, wait: null, idle: 0, comet: 0, over: false, free: true, begun: false, invited: false, last: performance.now() });
    this.hold = button("", () => this.pause(!this.paused), { id: "hold", "aria-label": "pause the story" }); this.hold.append(el("i", { "aria-hidden": "true" }));
    this.parts = SCORE.map((s) => { const b = button("", (e) => this.jump(s.id, e), { class: "part", title: `${s.name}, ${s.span}` }); b.style.setProperty("--wide", `${s.wide}`); setChildren(b, el("span", { class: "name" }, s.name), el("span", { class: "span" }, s.span), el("i", { "aria-hidden": "true" })); return [s.id, b, b.lastChild]; });
    this.line = el("nav", { id: "line", "aria-label": "The story: press a part to go there", hidden: "" }, this.hold, el("div", { class: "film" }, this.parts.map((p) => p[1])));
    this.on_ = button("", () => (this.on ? this.forward() : this.quiet.page.toStory()), { id: "on" });
    this.marks = LANDMARKS.map((m) => ({ ...m, b: button(m.name, () => this.visit(...m.go), { class: "town off" }) })); this.sky = el("nav", { id: "marks", "aria-label": "Places on the Earth" }, this.marks.map((m) => m.b));
    this.veil = el("div", { id: "veil", "aria-hidden": "true" }); this.ask = el("div", { id: "ask" }, el("p", null, "From a drop of dye to the whole Earth. About a quarter of an hour."), button("look around first", () => this.lift()));
    this.lead = el("div", { id: "lead" }, this.veil, this.ask, this.on_);      // over the open Earth and over the closed one
    // Any hand anywhere is a hand: the story waits for it. A mouse that only moves is nobody's wish.
    const touch = (e) => { if (this.invited && !this.on_.contains(e.target) && !(e.type === "keydown" && ["Tab", "Shift", "Enter", " "].includes(e.key))) this.lift(); this.touch(); }; for (const e of ["pointerdown", "wheel", "keydown"]) addEventListener(e, touch, { capture: true, passive: true });
    addEventListener("pointerdown", () => { this.held = true; }, { capture: true, passive: true }); for (const e of ["pointerup", "pointercancel", "blur"]) addEventListener(e, () => { this.held = false; }, { capture: true, passive: true });      // as long as a finger is down, nothing goes on under it
  }
  start() { this.on = true; this.idle = 0; this.over = false; document.body.classList.add("lined"); }
  // The light goes down, and one button stands in it. It is the same button that waits in the corner afterwards: one sees it go there.
  // greet: what is said when it has been declined.
  invite(greet = "") {
    if (this.on || this.begun || this.invited || this.quiet.page.open || this.quiet.page.section || this.core.guest) return; this.greet = greet; const b = this.on_, w = innerWidth, h = innerHeight; this._guide(); b.style.setProperty("transition", "none"); const r = b.getBoundingClientRect(), k = Math.min(1.7, (0.8 * w) / Math.max(1, r.width));
    b.style.setProperty("--dx", `${(w / 2 - r.left - r.width / 2).toFixed(1)}px`); b.style.setProperty("--dy", `${(0.44 * h - r.top - r.height / 2).toFixed(1)}px`); b.style.setProperty("--k", k.toFixed(2)); this.ask.style.setProperty("top", `${(0.44 * h + (r.height * k) / 2 + 22).toFixed(1)}px`);
    this.invited = true; this.idle = 0; document.body.classList.add("invited"); b.offsetWidth; b.style.removeProperty("transition");
  }
  lift() { if (!this.invited) return; this.invited = false; this.idle = 0; document.body.classList.remove("invited"); if (!this.on && this.greet) setTimeout(() => { if (!this.on) this.quiet.page.greet(this.greet); }, 900); }
  // The open Earth: the button stands there too, and the light comes back by itself.
  outside(dt) { this._guide(); if (!this.invited) return; this.idle += Math.min(dt, 0.1); if (this.idle > ASK && !this.core.still) this.lift(); }
  // Taken away from the middle of a scene, to the instruments: it is where one comes back to.
  stop() { if (this.act && !this.seen.has(this.at) && !this.thread) { const c = this.act.place; this.cut = { id: this.at, arg: c?.id ?? null, label: `back to ${c?.name ?? this._name(this.at)}` }; } this._rejoin(); this.on = false; this.free = true; this.lift(); this.hush(); this.wait = null; this.held = false; }
  come() { if (!this.line.hidden) return; this.line.hidden = false; this.show(); this.quiet.page.layout(); }
  // Where no story has begun, its line is not there either.
  hush() { if (this.begun || this.line.hidden) return; this.line.hidden = true; }
  get act() { return this.quiet.act; }

  // ---------------------------------------------------------------- the line
  show() { for (const [id, b] of this.parts) { b.classList.toggle("now", id === this.at); b.classList.toggle("seen", this.seen.has(id)); b.setAttribute("aria-current", id === this.at ? "step" : "false"); } }
  fill(x) { const p = this.parts.find((q) => q[0] === this.at); if (p) p[2].style.setProperty("--x", `${clamp(x, 0, 1).toFixed(3)}`); }
  // A press on the part one is in goes to that moment of it, if the scene can; else the part begins.
  jump(id, e) { this.pause(false); const b = this.parts.find((p) => p[0] === id)[1], r = b.getBoundingClientRect(), x = e.clientX ? (e.clientX - r.left) / r.width : 0; if (id === this.at && this.act?.seek && e.clientX) { this.wait = null; this.act.seek(clamp(x, 0, 1)); return; } this.go(id); }

  // ---------------------------------------------------------------- going on
  // A scene has said what it has to say. It may stand so many seconds more, then something follows: its own next words, or the next scene.
  // label: what that is, in words for the button; without one it is the next scene.
  // Out on the free Earth nothing follows by itself.
  // read: the words have stood already, only something to press has come to them.
  ready(seconds, then = null, label = "", read = false) { if (this.free && !this.act && !this.thread) return; this.wait = { left: seconds, all: seconds, base: seconds, then: then || (() => this.next()), label, fit: read }; const id = this._to()?.id; if (id && id !== "water") this.quiet.early(id); }
  touch() { this.idle = 0; const w = this.wait, to = w ? Math.min(w.base, 9) + 5 : 0; if (w && w.left < to) w.left = w.all = to; }
  // Where the way on leads at this moment: { label, go, x: how full the button is, lit }.
  way() {
    const { wait: w, act } = this, still = this.core.still; if (w) return { label: w.label || this._next(), go: w.then, x: still ? 1 : 1 - w.left / w.all, lit: true };
    const own = act?.way?.(); if (own) return { label: own[0], go: own[1], x: 0, lit: false };
    if (!act && this.over) return { label: "from the beginning", go: () => this.again(), x: 0, lit: false };
    if (this.free && !act && !this.thread) return { label: this.begun && this._to() ? BACK : this.begun ? "from the beginning" : BEGIN, go: () => { if (this.begun && this._to()) this.next(); else this.again(); }, x: 1, lit: true };
    const go = () => { if (act && this._whole) this.seen.add(this.at); this.next(); }; if (act || this.quiet.busy) return { label: this._next(), go, x: 0, lit: false };
    return { label: this._next(), go, x: still ? 1 : clamp((this.idle - WANDER + SOON) / SOON, 0, 1), lit: true };
  }
  _name(id) { return SCORE.find((s) => s.id === id).name; }
  // Where the story stands and what comes after it: { id, arg, label }, or null at the end. From a detour it goes on where it was left.
  _to() {
    const { thread: t, act } = this, cut = act ? t?.cut : this.cut; if (cut) return cut; const seen = act && this._whole ? new Set([...this.seen, this.at]) : this.seen, id = after(t?.at ?? this.at, seen); return id ? { id, arg: null, label: `next: ${this._name(id)}` } : null;
  }
  _next() { return this.thread ? OUT : this._to()?.label ?? "to the end"; }
  // One city is not all of them: such a scene is seen only when its last part is.
  get _whole() { return this.act?.whole !== false; }
  // A place pressed on the globe is a visit: afterwards one is back on the free Earth, and the story keeps its thread.
  visit(id, arg = null) { const thread = this.thread ?? { at: this.at, cut: this.cut }, { begun } = this; const p = this.go(id, arg); Object.assign(this, { thread, begun, free: true }); return p; }
  _rejoin() { const { thread: t } = this; if (t) { this.at = t.at; this.cut = t.cut; this.thread = null; } }
  // A press on it. Twice in a row by accident is once.
  forward() { const now = performance.now(); if (now - (this.went || -1e4) < 450) return; this.went = now; const w = this.way(); this.pause(false); this.wait = null; this.idle = 0; w.go(); this._guide(); }
  _guide() { const w = this.way(), b = this.on_; if (b.textContent !== w.label) b.textContent = w.label; b.classList.toggle("lit", w.lit); b.style.setProperty("--x", `${(100 * w.x).toFixed(1)}%`); }
  again() { this.lift(); this.seen.clear(); this.over = false; this.go("water"); }
  // To a page of its own and back (sea-level/): the place in the story goes along.
  keep() { let to = this._to(); if (!this.begun) to = { id: "water", arg: null, label: OUT }; else if (this.free && to) to = { ...to, label: BACK }; if (this._whole) this.seen.add(this.at); try { sessionStorage.setItem("pelagos-story", JSON.stringify({ at: this.thread?.at ?? this.at, cut: (this.thread ?? this).cut ?? null, seen: [...this.seen], been: [...this.quiet.been], begun: this.begun, next: to })); } catch { /* no storage: then it begins anew */ } }
  recall() {
    let d = null; try { d = JSON.parse(sessionStorage.getItem("pelagos-story")); } catch { /* nothing kept */ } const ok = (x) => SCORE.some((s) => s.id === x); if (!d || !ok(d.at) || !Array.isArray(d.seen) || !d.seen.every(ok)) return false;
    this.at = d.at; this.seen = new Set(d.seen); if (d.cut && ok(d.cut.id) && typeof d.cut.label === "string") this.cut = { id: d.cut.id, arg: typeof d.cut.arg === "string" ? d.cut.arg : null, label: d.cut.label }; this.quiet.been = new Set((Array.isArray(d.been) ? d.been : []).filter((x) => LANDMARKS.some((m) => m.go[1] === x))); this.quiet.tried = true; this.begun = d.begun !== false; if (this.begun) this.come(); return true;
  }
  next() {
    if (this.thread) { this.quiet.away(); return; } const to = this._to(); this.wait = null; if (!to) { this.end(); return; }
    const p = this.go(to.id, to.arg); if (to.x > 0.1) p.then(() => { if (this.at === to.id && !this.free && this.act?.phase !== "broken") this.act?.seek?.(to.x); });      // left in the middle: from the middle
  }
  go(id, arg = null) { this.lift(); this.begun = true; this.free = false; this.wait = this.cut = this.thread = null; this.late = 0; this.idle = 0; this.over = false; this.at = id; this.come(); this.show(); if (id === "water") { this.quiet.water(); return Promise.resolve(); } return this.quiet.enter(id, arg); }
  // Left by the visitor. Back in the story it goes on where it was: in the same scene, or with the next city.
  left() {
    const x = this.act?.progress ?? 1, early = !this.thread && !this.wait && x < 0.85 && !this.seen.has(this.at); this.wait = null;
    if (!this._whole) { if (!this.thread) this.cut = this.act.rest(); } else if (early) this.cut = { id: this.at, arg: null, label: BACK, x }; else this.seen.add(this.at);
    this._rejoin(); this.free = true; this.hush(); this.show();
  }
  // The last words; then everything unfolds, and the Earth is the visitor's.
  end() { this.over = this.free = true; this.thread = this.cut = null; this.quiet.finale(); this.wait = { left: 14, all: 14, base: 14, then: () => this.quiet.away(), label: FREE }; }
  pause(on) { if (on === this.paused) return; this.paused = on; document.body.classList.toggle("paused", on); this.hold.setAttribute("aria-label", on ? "go on with the story" : "pause the story"); this.hold.setAttribute("aria-pressed", `${on}`); const { core } = this; if (on) { this.ran = core.S.playing; core.setPlaying(false); } else if (this.ran) core.setPlaying(true); this.idle = 0; }

  key(k) {
    if (k === "n") { this.forward(); return true; } if (this.line.hidden) return false;
    if (k === " ") { this.pause(!this.paused); return true; } if (k === "PageDown") { this.forward(); return true; }
    if (k === "p" || k === "PageUp") { this.pause(false); const i = SCORE.findIndex((s) => s.id === this.at), early = (this.act?.progress ?? 0) < 0.12; this.go(SCORE[Math.max(0, i - (early ? 1 : 0))].id); return true; } return false;
  }

  // A scene that does not come: something hangs on the way here. After a while the story offers to go on without it; if it comes after all, that is taken back.
  _late(dt) {
    if (this.quiet.leaving_ || ["coming", "flying"].includes(this.act?.phase)) { this.late = (this.late ?? 0) + dt; if (this.late > LATE && !this.wait) { this.ready(8); this.slow = this.wait; } return; }
    if (this.slow && this.wait === this.slow) this.wait = null; this.slow = null; this.late = 0;
  }

  tick(dt) {
    if (this.on) this._guide(); if (!this.on || this.paused || document.hidden) return; const { quiet, core } = this, still = core.still; this.idle += dt; if (core.cam.held || this.held) this.idle = 0;
    if (this.free && !this.act && !this.thread && !this.over) return; this.fill(this.act?.progress ?? quiet.told_ ?? 0); if ((this.act?.progress >= 1 || this.wait) && this._whole) this.seen.add(this.at);
    if (this.over && this.wait && !still && !core.cam.fly && core.cam.hands === quiet.spun) core.cam.goal = [14, (quiet.spin -= 1.8 * dt), core.fitted];      // the last words stand over an Earth that turns
    this._late(dt);
    if (this.wait) { if (still || this.held) return; if (!this.wait.fit) { const w = this.wait, s = quiet.left() + 1; w.fit = true; if (w.left < s) w.left = w.all = w.base = s; }      // never before the words can have been read
      this.wait.left -= dt; const w = this.wait; if (w.left <= 0) { this.wait = null; w.then(); } return; }
    // In the story, but in no scene, with nothing in the water, and no hand for a while: on.
    if (!this.free && !this.act && !this.over && !quiet.busy && this.idle > WANDER && !still) this.next();
    // Drawn back until the whole Earth is in the window, a scene lets go.
    if (this.act?.near && core.cam.dist > 0.93 * core.fitted && !core.cam.fly && this.idle < 1.5 && core.cam.hands !== this.hands0) { this.hands0 = core.cam.hands; quiet.away(); }
  }

  // ---------------------------------------------------------------- what lies on the Earth
  frame(dt, ink) {
    const { core, quiet } = this, open = this.on && !this.act && !quiet.beneath?.on && !quiet.leaving && !core.cam.map && core.cam.dist > 1.25, l = open ? core.cam.limb() : null, free = [], now = performance.now() / 1000, follow = quiet.tale && (!this.free || !quiet.tale.told);      // beside the dye of the story no other light pulses
     let i = 0;
    for (const m of this.marks) {
      const p = open && !follow ? core.locate(...m.at) : null, far = p && l ? Math.hypot(p[0] - l.x, p[1] - l.y) / l.r : 2, ok = p && far < 0.95, w = (m.w ||= m.b.offsetWidth || 90), h = (m.h ||= m.b.offsetHeight || 26) / 2, left = p && p[0] < innerWidth / 2, box = p && [left ? p[0] - w - 12 : p[0] + 12, p[1] - h, left ? p[0] - 12 : p[0] + w + 12, p[1] + h], room = ok && far < 0.9 && box[0] > 6 && box[2] < innerWidth - 6 && box[1] > 6 && box[3] < innerHeight - 6 && !free.some((f) => f[0] < box[2] && f[2] > box[0] && f[1] < box[3] && f[3] > box[1]) && !this._words(box);
      m.b.classList.toggle("off", !room); m.b.tabIndex = room ? 0 : -1; i++; if (!ok) continue; const been = m.go[1] ? quiet.been.has(m.go[1]) : this.seen.has(m.go[0]), g = ink._on(), k = core.still ? 0.6 : 0.5 + 0.5 * Math.sin(now * 1.5 + 1.7 * i);
      g.fillStyle = been ? "rgba(255,255,255,0.5)" : `rgba(255,255,255,${0.65 + 0.35 * k})`; g.beginPath(); g.arc(p[0], p[1], been ? 2 : 2.8, 0, 7); g.fill(); if (!been) { g.strokeStyle = `rgba(255,255,255,${0.32 * (1 - k)})`; g.lineWidth = 1; g.beginPath(); g.arc(p[0], p[1], 4 + 7 * k, 0, 7); g.stroke(); }
      if (room) { free.push(box); m.b.style.setProperty("transform", `translate(${box[0].toFixed(1)}px, ${box[1].toFixed(1)}px)`); m.b.classList.toggle("been", !!been); }
    }
    if (open && !follow && this.begun && !this.over && !core.still && this.idle > 3 && core.cam.dist > 0.8 * core.fitted) this._comet(dt, ink); else this.comet = 0;
  }
  _words(b) { return [this.quiet.box, this.on_, this.quiet.seed].some((e) => { const r = e.getBoundingClientRect(); return b[0] < r.right + 6 && b[2] > r.left - 6 && b[1] < r.bottom + 4 && b[3] > r.top - 4; }); }
  // The guide: no arrow and no marker, but a run of light over the water towards where the story goes on, now and then, from the middle of the view. Only over the whole Earth: close by it would be a scratch on the water.
  _comet(dt, ink) {
    const go = this._to(), to = go && LANDMARKS.find((m) => m.go[0] === go.id && (!go.arg || m.go[1] === go.arg))?.at, { cam } = this.core; if (!to) return; const T = 7, L = 3.2; this.comet += dt; const t = this.comet % T; if (t < dt || !this.route) { const from = [cam.lat, cam.lon]; this.route = angleBetween(from, to) > 0.05 ? arc(from, to, 90) : null; } if (!this.route || t > L) return;
    const n = this.route.length / 2, x = (t / L) * 1.3, g = ink._on(); let was = null; g.lineCap = "round"; g.setLineDash([]); for (let i = 0; i < n; i++) { const s = i / (n - 1), a = s <= x ? Math.exp(-(x - s) * 7) * Math.min(1, s * 6) : 0, p = a > 0.02 ? this.core.locate(this.route[2 * i], this.route[2 * i + 1]) : null; if (p && was) { g.strokeStyle = `rgba(214,242,255,${(0.8 * a).toFixed(3)})`; g.lineWidth = 0.6 + 2 * a; g.beginPath(); g.moveTo(...was); g.lineTo(...p); g.stroke(); } was = p; }
  }
}
