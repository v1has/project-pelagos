// The same choices under the thumb (categories.js): one kind at a time, on a ring around the globe's
// lower edge, or its right edge when the phone lies on its side. Turn the ring and the choice that
// comes to rest in the middle is taken; a tap takes any other. Kinds that start something instead of
// choosing (act) wait for the tap.
import { el, setChildren } from "./ui.js";
import { drawPiece } from "./arcs.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export class Dial {
  constructor(core, box, tabs, cats, { onTab = () => {} } = {}) {
    Object.assign(this, { core, box, tabs, cats, onTab, side: "bottom", p: 0, goal: 0, v: 0, t: 0, held: false, cat: null, visible: false, wait: null, gap: 110 });
    this.buttons = cats.map((c) => { const b = el("button", { role: "tab", "aria-selected": "false" }, c.label); b.addEventListener("click", () => this.turnTo(c.id)); return b; });
    setChildren(tabs, this.buttons); this._hands();
    core.on("frame", (dt, ink) => this.frame(dt, ink));
    this.turnTo(cats[0].id);
  }
  turnTo(id) {
    const c = this.cats.find((x) => x.id === id); if (this.cat === c) return;
    this.cat = c; this.buttons.forEach((b, i) => b.setAttribute("aria-selected", `${this.cats[i] === c}`));
    this.items = c.items.map((it, i) => { const b = el("button", { class: "d-item" }, it.label); b.addEventListener("click", (e) => { if (!e.detail) this.take(i); }); return b; });      // fingers are read in _hands
    setChildren(this.box, this.items); this.box.classList.toggle("act", !!c.act);
    this.p = this.goal = Math.max(0, c.items.findIndex((i) => i.id === c.current())); this.v = 0; this.wait = null; this.update(); this.onTab(c);
  }
  update() {
    const now = this.cat.current(), i = this.cat.items.findIndex((x) => x.id === now);
    this.items.forEach((b, k) => b.setAttribute("aria-pressed", `${k === i}`));
    if (i >= 0 && !this.held && this.wait === null && i !== Math.round(this.goal)) this.goal = i;
  }
  take(i) { this.goal = i = clamp(i, 0, this.items.length - 1); this.wait = null; navigator.vibrate?.(8); const it = this.cat.items[i]; if (this.cat.act || it.id !== this.cat.current()) this.cat.choose(it.id); }
  _hands() {
    const at = (e) => (this.side === "bottom" ? e.clientX : e.clientY), last = () => this.items.length - 1; let from = 0, p0 = 0, moved = 0, x0 = 0, when = 0;
    this.box.addEventListener("pointerdown", (e) => { if (e.button) return; e.preventDefault(); try { this.box.setPointerCapture(e.pointerId); } catch { /* synthetic */ } this.held = true; from = x0 = at(e); p0 = this.p; moved = 0; this.v = 0; when = performance.now(); });
    this.box.addEventListener("pointermove", (e) => {
      if (!this.held) return;
      const x = at(e), now = performance.now(); moved = Math.max(moved, Math.abs(x - from));
      if (moved > 6) { const was = Math.round(this.p); this.p = clamp(p0 - (x - from) / this.gap, -0.4, last() + 0.4); if (Math.round(this.p) !== was) navigator.vibrate?.(3); this.v = 0.7 * this.v + 0.3 * (-(x - x0) / this.gap / Math.max(0.004, (now - when) / 1000)); }
      x0 = x; when = now;
    });
    const end = (e) => {
      if (!this.held) return;
      this.held = false;
      if (e.type === "pointercancel") { this.goal = clamp(Math.round(this.p), 0, last()); this.update(); return; }
      if (moved <= 6) { const i = this._near(e.clientX, e.clientY); if (i >= 0) this.take(i); return; }
      if (performance.now() - when > 90) this.v = 0;
      this.wait = this.goal = clamp(Math.round(this.p + clamp(this.v, -12, 12) * 0.16), 0, last());
    };
    this.box.addEventListener("pointerup", end); this.box.addEventListener("pointercancel", end);
  }
  _near(x, y) { let best = -1, d = 70; this.at?.forEach((q, i) => { if (!q) return; const l = Math.hypot(q[0] - x, (q[1] - y) * (this.side === "bottom" ? 0.7 : 1.3)); if (l < d) { d = l; best = i; } }); return best; }
  // centre, radius: of the whole globe on the screen. edge: its lowest (or rightmost) point, where the ring stays.
  layout({ side, centre, edge, radius, visible }) { Object.assign(this, { side, centre, edge, radius, visible }); this.gap = side === "bottom" ? clamp(innerWidth * 0.285, 92, 150) : 50; }
  frame(dt, ink) {
    this.box.classList.toggle("off", !this.visible); if (!this.visible || !this.centre) return;
    const { core } = this, k = core.still ? 1 : 1 - Math.exp(-dt * 10); this.t += dt;
    if (!this.held) { this.p += (this.goal - this.p) * k; if (this.wait !== null && Math.abs(this.p - this.goal) < 0.03) { const i = this.wait; this.wait = null; if (!this.cat.act) this.take(i); } }
    const limb = core.cam.limb(), want = 1 / clamp(limb ? limb.r : 2400, this.radius * 0.9, 2400); this.bend = this.bend ? this.bend + (want - this.bend) * (1 - Math.exp(-dt * 9)) : want;
    const r = 1 / this.bend, down = this.side === "bottom", c = down ? [this.centre[0], this.edge - r] : [this.edge - r, this.centre[1]], R = r + 14;
    const pt = (u, out) => { const a = u / R; return down ? [c[0] + (R + out) * Math.sin(a), c[1] + (R + out) * Math.cos(a)] : [c[0] + (R + out) * Math.cos(a), c[1] + (R + out) * Math.sin(a)]; };
    const g = ink._on(), W = innerWidth, H = innerHeight, most = Math.min(((down ? W : H) / 2 + 40) * 1.15, R * 1.45), run = (out) => { for (let i = 0; i <= 48; i++) { const p = pt(-most + (2 * most * i) / 48, out); i ? g.lineTo(...p) : g.moveTo(...p); } };
    // Outside the ring the page is dark, so that words can be read when the Earth fills the screen.
    g.setLineDash([]); g.lineWidth = 1; g.beginPath(); run(-8); if (down) { g.lineTo(W + 40, H + 40); g.lineTo(-40, H + 40); } else { g.lineTo(W + 40, H + 40); g.lineTo(W + 40, -40); } g.closePath(); g.fillStyle = "rgba(4,6,10,0.84)"; g.fill();
    g.strokeStyle = "rgba(200,208,216,0.2)"; g.beginPath(); run(7); g.stroke();
    g.strokeStyle = "rgba(200,208,216,0.34)"; g.beginPath(); for (let u = -most - ((((this.p * this.gap) % 12) + 12) % 12); u < most; u += 12) { g.moveTo(...pt(u, 7)); g.lineTo(...pt(u, 10)); } g.stroke();
    const m = pt(0, 15); g.fillStyle = "#f2559b"; g.beginPath(); (down ? [[0, -5], [-4, 2], [4, 2]] : [[-5, 0], [2, -4], [2, 4]]).forEach((q, i) => (i ? g.lineTo(m[0] + q[0], m[1] + q[1]) : g.moveTo(m[0] + q[0], m[1] + q[1]))); g.fill();
    const now = this.cat.current(), half = this.gap * (down ? 0.36 : 0.32), t = core.still ? 0.3 : this.t;
    this.at = this.items.map((b, i) => {
      const u = (i - this.p) * this.gap, see = Math.abs(u) / R < 1.25 && Math.abs(u) < most, mid = Math.abs(i - this.p) < 0.5, x = this.cat.items[i];
      b.classList.toggle("gone", !see); b.classList.toggle("mid", mid); b.tabIndex = see ? 0 : -1; if (!see) return null;
      const p = pt(u, down ? 24 : 22), dim = clamp(1.25 - Math.abs(i - this.p) * 0.28, 0.35, 1);
      b.style.setProperty("opacity", dim.toFixed(2)); b.style.setProperty("transform", `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) ${down ? "translateX(-50%)" : "translateY(-50%)"}`);
      drawPiece(g, (s, out) => pt(u - half + 2 * half * s, out), x, { on: x.id === now || mid, alpha: dim, t });
      return [p[0] + (down ? 0 : 40), p[1] + (down ? 14 : 0)];
    });
  }
}
