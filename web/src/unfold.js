// The instruments are folded up in one point of the Earth: a short line where its equator leaves the picture. They unfold from there in a
// circle, over the globe and to all sides, and when the story takes over they go back into it. So there are not two pages, one with
// instruments and one without, but one Earth that is open or closed; and the way back is always the line they went into.
import { limbSine } from "./corona.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), SLOW = 1.7, FAST = 0.75;      // seconds: to unfold, to fold
export const PIECES = ["side", "foot", "tools", "try", "arcs", "names", "dial", "tabs"];
// Where the equator leaves the picture at the right: a point of the window, or null when it is not on the outline (from near, or in a slanting view).
export function seedOf(core) {
  const { cam } = core, l = cam.map || cam.pose || core.guest?.solo?.() ? null : cam.limb(); if (!l) return null;
  const s = limbSine(0, cam.lat, cam.dist); return Math.abs(s) < 0.85 ? [l.x + Math.sqrt(1 - s * s) * l.r, l.y - s * l.r] : null;
}
// How far the circle has come, of the way to the furthest corner: it starts slowly, runs, and settles.
export const reach = (u) => { const x = clamp(u, 0, 1); return x * x * x * (x * (6 * x - 15) + 10); };
// The line itself: a piece of the equator, bright where it leaves the globe, and a little of it beyond.
export function seedLine(core, ink, p, { out = 26, show = 1 } = {}) {
  const { cam } = core, row = []; for (let d = 40; d <= 90; d += 2) row.push([0, cam.lon + d]);
  const g = ink._on(); g.save(); g.globalAlpha = 0.55 * show; ink.path(row, { color: "rgba(243,246,247,0.7)", width: 1.2 }); g.globalAlpha = show; g.setLineDash([]); g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.moveTo(p[0] - 7, p[1]); g.lineTo(p[0] + out, p[1]); g.stroke(); g.restore();
}

export class Unfold {
  constructor(core) { Object.assign(this, { core, u: 1, to: 1, then: null, boxes: null, cut: false }); }
  get still() { return this.u === this.to; }
  // The point it all comes out of. Out of sight, it is the right edge of the window at half height.
  _seed() { const W = innerWidth, H = innerHeight, p = seedOf(this.core); return p ? [clamp(p[0], 0, W - 2), clamp(p[1], 40, H - 40)] : [W - 2, H / 2]; }
  shut() { this.u = this.to = 0; this._cover(); }
  open(then = null) { this._go(1, then); }
  close(then) { this._go(0, then); }
  _go(to, then) { this.to = to; this.then = then; this.boxes = null; document.body.classList.toggle("folding", to === 0); if (this.core.still) this.u = to; this._cover(); if (this.u === to) this._end(); }
  _end() { const f = this.then; this.then = null; if (this.to === 1 || f) { document.body.classList.remove("folding"); } f?.(); if (this.to === 1) this._bare(); }
  _bare() { for (const id of PIECES) document.getElementById(id)?.style.removeProperty("clip-path"); this.boxes = null; }
  // Everything beyond the circle is cut away. The pieces keep their places, so nothing has to be laid out again.
  _cover() {
    if (this.u >= 1) return; const p = (this.at = this._seed()), W = innerWidth, H = innerHeight, far = Math.hypot(Math.max(p[0], W - p[0]), Math.max(p[1], H - p[1])); this.r = reach(this.u) * (far + 40);
    this.boxes ||= PIECES.map((id) => { const n = document.getElementById(id), b = n?.getBoundingClientRect(); return n && [n, b.left, b.top]; }).filter(Boolean);
    for (const [n, x, y] of this.boxes) n.style.setProperty("clip-path", `circle(${this.r.toFixed(1)}px at ${(p[0] - x).toFixed(1)}px ${(p[1] - y).toFixed(1)}px)`);
  }
  // Before anything is drawn over the globe in a frame, and after: what the instruments draw there stays inside the circle too.
  before(dt, ink) {
    if (this.u !== this.to) { const d = Math.min(dt, 0.05) / (this.to ? SLOW : FAST); this.u = this.to > this.u ? Math.min(this.to, this.u + d) : Math.max(this.to, this.u - d); this._cover(); if (this.u === this.to) this._end(); } else if (this.u < 1) this._cover();
    this.cut = this.u < 1; if (!this.cut) return; const g = ink._on(); g.save(); g.beginPath(); g.arc(this.at[0], this.at[1], Math.max(0, this.r), 0, 7); g.clip();
  }
  after(ink) {
    if (!this.cut) return; const g = ink._on(), p = this.at, { u } = this; g.restore(); this.cut = false; if (seedOf(this.core)) seedLine(this.core, ink, p, { show: 1 - reach(u) });
    if (!this.r) return; g.save(); g.setLineDash([]); g.strokeStyle = "#fff"; for (const [back, a, w] of [[0, 0.8, 1.6], [16, 0.3, 1], [42, 0.14, 1]]) if (this.r > back) { g.globalAlpha = a * (1 - 0.75 * u); g.lineWidth = w; g.beginPath(); g.arc(p[0], p[1], this.r - back, 0, 7); g.stroke(); } g.restore();
  }
}
