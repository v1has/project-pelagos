// One story runs through this world, and one may leave it at any moment. Its one rule: do nothing, and it goes on; touch the Earth, and it is
// yours. Whoever wanders off is not lost: the story keeps its place, a light on the water runs towards it from time to time, and after a
// while without a hand it goes on by itself. Paused by the visitor, it waits for ever.
//
// This file knows the order of the scenes, how long each may stand when it has said what it has to say, and what lies on the Earth to be
// found. What a scene does is its own business (quiet.js, gulf.js, tsunami.js, rising.js, climb.js); it tells this file through ready().
// Why it is built this way: docs/design/world-2026-12.md.
import { el, setChildren } from "./ui.js";
import { button } from "./parts.js";
import { arc, angleBetween } from "./geo.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// In the order of the story. span: how long the thing itself took; wide: its share of the line.
export const SCORE = [
  { id: "water", name: "a drop of dye", span: "5 days", wide: 1.1 },
  { id: "oil", name: "oil", span: "87 days", wide: 1.7 },
  { id: "wave", name: "a wave", span: "24 hours", wide: 1.2 },
  { id: "sea", name: "the sea itself", span: "170 years", wide: 1 },
  { id: "land", name: "six cities", span: "today", wide: 2.4 },
  { id: "roof", name: "the highest land", span: "3 650 m up", wide: 0.8 },
  { id: "level", name: "any height of the sea", span: "a thought", wide: 1.2 },
];
// What lies on the Earth. Each belongs to a scene and can be entered from anywhere, before the story comes to it or after.
export const LANDMARKS = [
  { id: "gulf", name: "the summer of 2010", at: [28.74, -88.37], go: ["oil"] },
  { id: "japan", name: "11 March 2011", at: [38.3, 142.4], go: ["wave"] },
  { id: "amsterdam", name: "Amsterdam", at: [52.37, 4.9], go: ["land", "amsterdam"] },
  { id: "jakarta", name: "Jakarta", at: [-6.15, 106.83], go: ["land", "jakarta"] },
  { id: "shanghai", name: "Shanghai", at: [31.23, 121.48], go: ["land", "shanghai"] },
  { id: "venice", name: "Venice", at: [45.44, 12.33], go: ["land", "venice"] },
  { id: "mumbai", name: "Mumbai", at: [18.95, 72.84], go: ["land", "mumbai"] },
  { id: "new-york", name: "New York", at: [40.71, -74.0], go: ["land", "new-york"] },
  { id: "lhasa", name: "Lhasa", at: [29.65, 91.13], go: ["roof"] },
];
export const WANDER = 26, FIRST_WAIT = 15;       // seconds without a hand until the story goes on; until the first dye falls by itself

// The next scene that has not been seen, after one; the first unseen if none is left behind it; null when all have been.
export function after(id, seen, order = SCORE.map((s) => s.id)) { const i = order.indexOf(id), rest = [...order.slice(i + 1), ...order.slice(0, Math.max(0, i))]; return rest.find((x) => !seen.has(x)) ?? null; }

export class World {
  constructor(quiet) {
    Object.assign(this, { quiet, core: quiet.core, seen: new Set(), at: "water", paused: false, wait: null, idle: 0, comet: 0, over: false, last: performance.now() });
    this.hold = button("", () => this.pause(!this.paused), { id: "hold", "aria-label": "pause the story" }); this.hold.append(el("i", { "aria-hidden": "true" }));
    this.parts = SCORE.map((s) => { const b = button("", (e) => this.jump(s.id, e), { class: "part", title: `${s.name}, ${s.span}` }); b.style.setProperty("--wide", `${s.wide}`); setChildren(b, el("span", { class: "name" }, s.name), el("span", { class: "span" }, s.span), el("i", { "aria-hidden": "true" })); return [s.id, b, b.lastChild]; });
    this.line = el("nav", { id: "line", "aria-label": "The story: press a part to go there", hidden: "" }, this.hold, el("div", { class: "film" }, this.parts.map((p) => p[1])));
    this.marks = LANDMARKS.map((m) => ({ ...m, b: button(m.name, () => this.go(...m.go), { class: "town off" }) })); this.sky = el("nav", { id: "marks", "aria-label": "Places on the Earth" }, this.marks.map((m) => m.b));
    // Any hand anywhere is a hand: the story waits for it. A mouse that only moves is nobody's wish.
    const touch = () => this.touch(); for (const e of ["pointerdown", "wheel", "keydown"]) addEventListener(e, touch, { capture: true, passive: true });
  }
  start() { this.on = true; this.idle = 0; this.over = false; }
  stop() { this.on = false; this.wait = null; }
  come() { if (!this.line.hidden) return; this.line.hidden = false; document.body.classList.add("lined"); this.show(); this.quiet.page.layout(); }
  get act() { return this.quiet.act; }

  // ---------------------------------------------------------------- the line
  show() { for (const [id, b] of this.parts) { b.classList.toggle("now", id === this.at); b.classList.toggle("seen", this.seen.has(id)); b.setAttribute("aria-current", id === this.at ? "step" : "false"); } }
  fill(x) { const p = this.parts.find((q) => q[0] === this.at); if (p) p[2].style.setProperty("--x", `${clamp(x, 0, 1).toFixed(3)}`); }
  // A press on the part one is in goes to that moment of it, if the scene can; else the part begins.
  jump(id, e) { this.pause(false); const b = this.parts.find((p) => p[0] === id)[1], r = b.getBoundingClientRect(), x = e.clientX ? (e.clientX - r.left) / r.width : 0; if (id === this.at && this.act?.seek && e.clientX) { this.wait = null; this.act.seek(clamp(x, 0, 1)); return; } this.go(id); }

  // ---------------------------------------------------------------- going on
  // A scene has said what it has to say. It may stand so many seconds more, then something follows: its own next words, or the next scene.
  ready(seconds, then = null) { this.wait = { left: seconds, all: seconds, then: then || (() => this.next()) }; const id = after(this.at, this.seen); if (id && id !== "water") this.quiet.early(id); }
  touch() { this.idle = 0; if (this.wait) this.wait.left = Math.max(this.wait.left, Math.min(this.wait.all, 9) + 5); }
  next() { const id = after(this.at, this.seen); this.wait = null; if (id) this.go(id); else this.end(); }
  go(id, arg = null) { this.wait = null; this.idle = 0; this.over = false; this.at = id; this.come(); this.show(); if (id === "water") { this.quiet.water(); return Promise.resolve(); } return this.quiet.enter(id, arg); }
  // Left by the visitor: the part counts as seen once it has been entered, so that the story does not drag them back into it.
  left() { this.wait = null; this.seen.add(this.at); this.show(); }
  end() { this.over = true; this.quiet.finale(); }
  pause(on) { if (on === this.paused) return; this.paused = on; document.body.classList.toggle("paused", on); this.hold.setAttribute("aria-label", on ? "go on with the story" : "pause the story"); this.hold.setAttribute("aria-pressed", `${on}`); const { core } = this; if (on) { this.ran = core.S.playing; core.setPlaying(false); } else if (this.ran) core.setPlaying(true); this.idle = 0; }

  key(k) {
    if (this.line.hidden) return false;
    if (k === " ") { this.pause(!this.paused); return true; } if (k === "n" || k === "PageDown") { this.pause(false); this.wait ? this.wait.then() : this.next(); return true; }
    if (k === "p" || k === "PageUp") { this.pause(false); const i = SCORE.findIndex((s) => s.id === this.at), early = (this.act?.progress ?? 0) < 0.12; this.go(SCORE[Math.max(0, i - (early ? 1 : 0))].id); return true; } return false;
  }

  tick(dt) {
    if (!this.on || this.paused || document.hidden) return; const { quiet, core } = this, still = core.still; this.idle += dt; if (core.cam.held) this.idle = 0;
    if (!quiet.tried) { if (this.idle > FIRST_WAIT && !still && !quiet.act) quiet.first(); return; }
    this.fill(this.act?.progress ?? quiet.told_ ?? 0); if (this.act?.progress >= 1 || this.wait) this.seen.add(this.at);
    if (this.wait) { if (still) { this._offer(); return; } this.wait.left -= dt; const w = this.wait; if (w.left <= 0) { this.wait = null; w.then(); } return; }
    // Nobody in a scene, nothing in the water, and no hand for a while: on with the story.
    if (!this.act && !this.over && !quiet.busy && this.seen.size && this.idle > WANDER && !still) this.next();
    // Drawn back until the whole Earth is in the window, a scene lets go.
    if (this.act?.near && core.cam.dist > 0.93 * core.fitted && !core.cam.fly && this.idle < 1.5 && core.cam.hands !== this.hands0) { this.hands0 = core.cam.hands; quiet.away(); }
  }
  // Where nothing may move by itself, a word does what waiting would.
  _offer() { if (this.quiet.on_?.isConnected) return; const w = this.wait; this.quiet.on_ = button("go on", () => { this.wait = null; w.then(); }, { class: "main" }); this.quiet.acts.append(this.quiet.on_); }

  // ---------------------------------------------------------------- what lies on the Earth
  frame(dt, ink) {
    const { core, quiet } = this, open = this.on && !this.act && !quiet.beneath?.on && !quiet.leaving && (this.seen.size > 0 || quiet.kept.length > 0) && !core.cam.map && core.cam.dist > 1.25, l = open ? core.cam.limb() : null, free = [], now = performance.now() / 1000, follow = quiet.tale && !quiet.tale.told; let i = 0;
    for (const m of this.marks) {
      const p = open && !follow ? core.locate(...m.at) : null, far = p && l ? Math.hypot(p[0] - l.x, p[1] - l.y) / l.r : 2, ok = p && far < 0.95, w = (m.w ||= m.b.offsetWidth || 90), h = (m.h ||= m.b.offsetHeight || 26) / 2, left = p && p[0] < innerWidth / 2, box = p && [left ? p[0] - w - 12 : p[0] + 12, p[1] - h, left ? p[0] - 12 : p[0] + w + 12, p[1] + h], room = ok && far < 0.9 && box[0] > 6 && box[2] < innerWidth - 6 && box[1] > 6 && box[3] < innerHeight - 6 && !free.some((f) => f[0] < box[2] && f[2] > box[0] && f[1] < box[3] && f[3] > box[1]) && !this._words(box);
      m.b.classList.toggle("off", !room); m.b.tabIndex = room ? 0 : -1; i++; if (!ok) continue; const been = this.seen.has(m.go[0]) && (!m.go[1] || quiet.been?.has(m.go[1])), g = ink._on(), k = core.still ? 0.6 : 0.5 + 0.5 * Math.sin(now * 1.5 + 1.7 * i);
      g.fillStyle = been ? "rgba(255,255,255,0.5)" : `rgba(255,255,255,${0.65 + 0.35 * k})`; g.beginPath(); g.arc(p[0], p[1], been ? 2 : 2.8, 0, 7); g.fill(); if (!been) { g.strokeStyle = `rgba(255,255,255,${0.32 * (1 - k)})`; g.lineWidth = 1; g.beginPath(); g.arc(p[0], p[1], 4 + 7 * k, 0, 7); g.stroke(); }
      if (room) { free.push(box); m.b.style.setProperty("transform", `translate(${box[0].toFixed(1)}px, ${box[1].toFixed(1)}px)`); m.b.classList.toggle("been", !!been); }
    }
    if (open && !follow && !this.over && !core.still && this.idle > 3) this._comet(dt, ink); else this.comet = 0;
  }
  _words(b) { const r = (this.box ||= this.quiet.box).getBoundingClientRect(); return b[0] < r.right + 6 && b[2] > r.left - 6 && b[1] < r.bottom + 4 && b[3] > r.top - 4; }
  // The guide: no arrow and no marker, but a run of light over the water towards where the story goes on, now and then, from the middle of the view.
  _comet(dt, ink) {
    const id = after(this.at, this.seen), to = id && LANDMARKS.find((m) => m.go[0] === id)?.at, { cam } = this.core; if (!to) return; const T = 7, L = 3.2; this.comet += dt; const t = this.comet % T; if (t < dt || !this.way) { const from = [cam.lat, cam.lon]; this.way = angleBetween(from, to) > 0.05 ? arc(from, to, 90) : null; } if (!this.way || t > L) return;
    const n = this.way.length / 2, x = (t / L) * 1.3, g = ink._on(); let was = null; g.lineCap = "round"; g.setLineDash([]); for (let i = 0; i < n; i++) { const s = i / (n - 1), a = s <= x ? Math.exp(-(x - s) * 7) * Math.min(1, s * 6) : 0, p = a > 0.02 ? this.core.locate(this.way[2 * i], this.way[2 * i + 1]) : null; if (p && was) { g.strokeStyle = `rgba(214,242,255,${(0.8 * a).toFixed(3)})`; g.lineWidth = 0.6 + 2 * a; g.beginPath(); g.moveTo(...was); g.lineTo(...p); g.stroke(); } was = p; }
  }
}
