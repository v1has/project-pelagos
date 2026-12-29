// The instruments are folded up in one point of the Earth: a short line where its equator leaves the picture. From there an unseen hand
// goes once around the middle of the globe, clockwise, and whatever it passes comes out, away from the planet: words, keys, instruments,
// names. When the story takes over, the hand goes back and they return. So there are not two pages, one with instruments and one without,
// but one Earth that is open or closed; and the way back is always the line they went into.
//
// Nobody waits for it. The globe can be turned from the first moment; a press or a wheel hurries the hand, and any key lets everything
// stand at once, so that Tab finds all of it. With less motion wished for, everything simply stands there.
import { limbSine } from "./corona.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), TAU = 2 * Math.PI;
const SLOW = 1.5, FAST = 0.7, HURRY = 4, OUT = 460, IN = 170;      // seconds to go around, there and back; how much faster for a hand; ms for one piece to come and to go
// What comes out piece by piece. ONCE: what stays when the story takes over, and so comes only when the page opens.
const PARTS = "#head > *, #panel > *, #foot > *, #tools > button, #try > button, #arcs button, #dial .d-item, #tabs > button", ONCE = ", #mast, #on";
// Where the equator leaves the picture at the right: a point of the window, or null when it is not on the outline (from near, or in a slanting view).
export function seedOf(core) {
  const { cam } = core, l = cam.map || cam.pose || core.guest?.solo?.() ? null : cam.limb(); if (!l) return null;
  const s = limbSine(0, cam.lat, cam.dist); return Math.abs(s) < 0.85 ? [l.x + Math.sqrt(1 - s * s) * l.r, l.y - s * l.r] : null;
}
// How far around the hand is at u, of a whole turn: nearly even, with a soft beginning and end.
export const swept = (u) => { const x = clamp(u, 0, 1); return 0.55 * x + 0.45 * x * x * (3 - 2 * x); };
// Where a point lies on that way, 0..1: clockwise from the direction `from` (radians on the screen, y downward), seen from the middle.
export const turnOf = (p, middle, from = 0) => { const a = (Math.atan2(p[1] - middle[1], p[0] - middle[0]) - from) / TAU; return a - Math.floor(a); };
// The hand lingers where much is to come out and hurries where nothing is: a knot for every piece, half its place in the circle and half its
// place in the row. On an upright phone nearly everything lies below the Earth.
export const paced = (at) => { const t = [...at].sort((a, b) => a - b), n = t.length + 1; return [[0, 0], ...t.map((a, i) => [0.5 * a + (0.5 * (i + 1)) / n, a]), [1, 1]]; };
export const along = (knots, x) => { let i = 1; while (i < knots.length - 1 && knots[i][0] < x) i++; const [a, b] = [knots[i - 1], knots[i]], w = b[0] - a[0]; return w > 0 ? a[1] + (b[1] - a[1]) * clamp((x - a[0]) / w, 0, 1) : b[1]; };
// The line itself: a piece of the equator, bright where it leaves the globe, and a little of it beyond.
export function seedLine(core, ink, p, { out = 26, show = 1 } = {}) {
  const { cam } = core, row = []; for (let d = 40; d <= 90; d += 2) row.push([0, cam.lon + d]);
  const g = ink._on(); g.save(); g.globalAlpha = 0.55 * show; ink.path(row, { color: "rgba(243,246,247,0.7)", width: 1.2 }); g.globalAlpha = show; g.setLineDash([]); g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.moveTo(p[0] - 7, p[1]); g.lineTo(p[0] + out, p[1]); g.stroke(); g.restore();
}

export class Unfold {
  // middle(): the middle of the whole globe on the screen.
  // parts: piece -> {at: where on the way it lies, null before it is known; out: the hand has passed; side: how it leans towards the planet; a: its motion}
  constructor(core, middle) {
    Object.assign(this, { core, middle, u: 1, to: 1, then: null, from: 0, rest: 0, frames: 0, rate: 1, extra: "", cut: false, knots: paced([]), parts: new Map() });
    for (const e of ["pointerdown", "wheel"]) addEventListener(e, () => this.hurry(), { capture: true, passive: true });
    addEventListener("keydown", () => this.finish(), { capture: true });      // before the key does what it does
  }
  // The hand has passed this point of the window: what lies there may be seen.
  passed(p) { return this.u >= 1 || (this.u > 0 && turnOf(p, this.middle(), this.from) <= this._way()); }
  _way() { return along(this.knots, this.to ? swept(this.u) : swept((this.u - 0.2) / 0.8)); }      // on the way back it is home a little earlier, so that the last piece is gone in time
  // Folded up, at once. first: the page has just opened, and not even its name stands there.
  shut(first = false) { this._clear(); this.extra = first ? ONCE : ""; this.u = this.to = 0; document.body.classList.add("closed"); if (!this.core.still) this._hide(); }
  // rest: for so many seconds there is the Earth alone.
  open(then = null, rest = 0) {
    Object.assign(this, { to: 1, then, rest, frames: 2, rate: 1 }); if (this.core.still) { this.finish(); return; }
    this.late = setTimeout(() => this.finish(), 1000 * rest + 3000 * SLOW);      // should no picture be drawn, the controls are there all the same
  }
  close(then) {
    Object.assign(this, { to: 0, then, extra: "" }); clearTimeout(this.late); document.body.classList.add("folding"); if (this.core.still) { this.u = 0; this._end(); return; }
    this._from(); for (const n of this._all()) if (!this.parts.has(n)) { const q = this._place(n); if (q) this.parts.set(n, { ...q, out: true, a: null }); }
    this._pace();
  }
  _pace() { this.knots = paced([...this.parts.values()].filter((q) => q.at !== null).map((q) => q.at)); }
  hurry() { if (this.to && this.u < 1) { this.rest = 0; this.rate = HURRY; } }
  finish() { if (this.to && this.u < 1) { this.u = 1; this._clear(); this._end(); } }
  _end() { const f = this.then; this.then = null; clearTimeout(this.late); document.body.classList.remove("folding", "closed"); if (this.to) { for (const q of this.parts.values()) if (!q.out) q.a?.cancel(); this.parts.clear(); } f?.(); }      // what is still on its way out arrives by itself; what had no place, being empty, is free
  _clear() { for (const q of this.parts.values()) q.a?.cancel(); this.parts.clear(); }
  _all() { return document.querySelectorAll(PARTS + this.extra); }
  // Where the line is seen: at the edge of the Earth, or on the equator at the edge of the window, when the Earth is wider than that.
  _line() { let p = seedOf(this.core); for (let d = 88; p && p[0] > innerWidth - 14 && d > 0; d -= 2) p = this.core.locate(0, this.core.cam.lon + d) || p; return p; }
  // The hand starts in its direction, or straight to the right when there is none.
  _from() { const p = this._line(), m = this.middle(); this.from = p ? Math.atan2(p[1] - m[1], p[0] - m[0]) : 0; }
  _place(n) {
    const r = n.getBoundingClientRect(); if (!r.width) return null; const m = this.middle(), p = [r.left + r.width / 2, r.top + r.height / 2], x = m[0] - p[0], y = m[1] - p[1], l = Math.hypot(x, y) || 1, k = Math.min(innerWidth < 821 || innerHeight < 521 ? 14 : 26, 0.2 * l) / l;
    return { at: turnOf(p, m, this.from), side: { translate: `${(x * k).toFixed(1)}px ${(y * k).toFixed(1)}px` } };
  }
  _held(n, side = {}) { const a = n.animate([{ opacity: 0, visibility: "hidden", ...side }, {}], { duration: OUT, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)", fill: "backwards" }); a.pause(); return a; }
  // Nothing is to be seen yet, also not what is only being made in this moment.
  _hide() { for (const n of this._all()) if (!this.parts.has(n)) this.parts.set(n, { at: null, out: false, a: this._held(n) }); }
  // The pieces take their places on the way of the hand. What is made behind it simply stands there.
  _places() {
    for (const n of this._all()) {
      const was = this.parts.get(n); if (was && was.at !== null) continue; const q = this._place(n); if (!q) continue; was?.a.cancel();
      this.parts.set(n, !was && q.at <= this._way() ? { ...q, out: true, a: null } : { ...q, out: false, a: this._held(n, q.side) });
    }
  }
  _go() {
    const way = this._way();
    for (const [n, q] of this.parts) {
      if (q.at === null) continue;
      if (this.to && !q.out && q.at <= way) { q.out = true; q.a.playbackRate = this.rate > 1 ? 2 : 1; q.a.play(); }
      else if (!this.to && q.out && q.at >= way) { q.out = false; q.a?.cancel(); q.a = n.animate([{}, { opacity: 0, visibility: "hidden", ...q.side }], { duration: IN, easing: "ease-in", fill: "forwards" }); }
    }
  }
  // Before anything is drawn over the globe in a frame, and after: what the instruments draw there comes with the hand too.
  before(dt, ink) {
    if (this.to && this.u < 1) {
      this.rest -= dt; this.frames--;
      if (this.rest > 0 || this.frames >= 0) this._hide();      // two frames at least, until everything has found its place
      else { if (!this.u) { this._from(); this.knots = paced([]); this._places(); this._pace(); document.body.classList.remove("closed"); } this.u = Math.min(1, this.u + (this.rate * dt) / SLOW); this._places(); this._go(); if (this.u === 1) this._end(); }
    } else if (!this.to && this.u > 0) { this.u = Math.max(0, this.u - dt / FAST); this._go(); if (!this.u) this._end(); }
    this.cut = this.u < 1; if (!this.cut) return; const g = ink._on(), m = this.middle(); g.save(); g.beginPath(); g.moveTo(...m); g.arc(m[0], m[1], innerWidth + innerHeight, this.from, this.from + TAU * this._way()); g.closePath(); g.clip();
  }
  after(ink) { if (!this.cut) return; this.cut = false; ink._on().restore(); const p = this._line(), show = 1 - clamp(this.u / 0.4, 0, 1); if (p && show) seedLine(this.core, ink, p, { show }); }
}
