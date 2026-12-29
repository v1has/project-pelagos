// The controls stand on the edge of the Earth: an arc that follows the globe's own outline, moves with
// it and flattens like a horizon as one comes closer. It is divided into the kinds of choices of
// categories.js. One of them is open and shows all it has; the others are folded and say what they
// are set to. Opening one folds the rest, and the spot that was pressed stays inside what it opened.
//
// Rows are laid out by height, so that they keep their distance and size however the arc is bent.
import { el, setChildren } from "./ui.js";
import { YOURS } from "./hand.js";
import { rampColor } from "./colormap.js";
import { setText } from "./parts.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const FOLDED = 48, HEAD = 30, FOOT = 12;
const JAG = [0, 3, 1, 5, 2, -3, -6, -2, 1, 4, 0];
// How far a piece of the outline bends outward at x of its length: the shape it stands for.
const BEND = { ball: () => 0, hills: (x) => 3.2 * Math.sin(x * 12.6), floor: (x) => { const k = x * 10, i = Math.min(9, Math.floor(k)); return JAG[i] + (JAG[i + 1] - JAG[i]) * (k - i); }, level: (x) => 6 * Math.sin(x * Math.PI) ** 2 - 2 };
const LANES = { wind: [["#ffcf9a", 0.42, 0.22, 0]], current: [["#58d5c9", 0.2, 0.4, 0]], both: [["#ffcf9a", 0.42, 0.2, -2.6], ["#58d5c9", 0.2, 0.36, 2.2]] };

// Draw one choice as a piece of the Earth's edge. pt(x, out) -> screen, x 0..1 along it, out in px.
export function drawPiece(g, pt, item, { on = false, alpha = 1, t = 0 } = {}) {
  g.globalAlpha = alpha; g.lineCap = "butt"; g.setLineDash([]);
  if (item.place || item.mark) {
    const p = pt(0.5, 0);
    if (item.place) { g.beginPath(); g.arc(p[0], p[1], on ? 4.5 : 2.6, 0, 7); g.fillStyle = on ? "#f2559b" : "#f3f6f7"; g.fill(); }
    else { g.strokeStyle = "#f3f6f7"; g.lineWidth = 1.4; g.strokeRect(p[0] - 3.5, p[1] - 3.5, 7, 7); }
  } else if (item.moves) {            // marks that run along the edge
    for (const [c, v, len, out] of LANES[item.moves]) for (const k of [0, 0.5]) {
      const a = (t * v + k) % 1, b = Math.min(1, a + len); g.strokeStyle = c; g.lineWidth = on ? 3 : 2; g.globalAlpha = alpha * Math.min(1, 5 * a, 5 * (1 - a));
      g.beginPath(); for (let i = 0; i <= 4; i++) { const p = pt(a + ((b - a) * i) / 4, out); i ? g.lineTo(...p) : g.moveTo(...p); } g.stroke();
    }
  } else {
    const bend = BEND[item.shape] || BEND.ball, n = bend === BEND.ball ? 8 : 24; g.lineWidth = on ? 6 : 3.5;
    for (let i = 0; i < n; i++) {
      const a = i / n, b = Math.min(1, (i + 1) / n + 0.02); g.strokeStyle = item.ramp ? `rgb(${rampColor(item.ramp, 0.06 + 0.9 * (1 - a))})` : on ? "#f3f6f7" : "#8f99a4";
      g.beginPath(); g.moveTo(...pt(a, bend(a))); g.lineTo(...pt(b, bend(b))); g.stroke();
    }
  }
  g.globalAlpha = 1;
}

// The ring under a hand: what lies there grows, its neighbours give way, and beyond `reach` nothing moves. k: how much, 0 to 1. The point at
// `at` stays where it is, so that what one points at does not slip away. Returns where a height goes to; lo, hi: the ends of the ring.
export function swell(at, row, k, lo, hi) {
  if (!(k > 0.001) || at < lo || at > hi) return (h) => h;
  const s = 0.4 * row, a = 1.7 * k, up = Math.min(3.4 * row, at - lo), down = Math.min(3.4 * row, hi - at), I = (u) => u + a * s * Math.tanh(u / s);
  return (h) => { const u = Math.abs(h - at), r = h < at ? up : down; return u >= r || r < 1 ? h : at + Math.sign(h - at) * r * (I(u) / I(r)); };
}

export class Arcs {
  constructor(core, box, cats) {
    Object.assign(this, { core, box, cats, focus: cats[0].id, last: cats[0].id, range: [100, 700], wide: 180, o: 0, show: 0, t: 0, hover: null, shut: 0, visible: true, pressed: null });
    this.parts = cats.map((c) => {
      const value = el("b"), head = el("button", { class: "a-head", "aria-expanded": "false" }, el("span", null, c.label), value);
      const items = c.items.map((it) => { const b = el("button", { class: "a-item", "aria-pressed": "false" }, it.label); b.addEventListener("click", () => this._choose(c, it)); b.addEventListener("pointerenter", () => (this.hover = it)); b.addEventListener("pointerleave", () => { if (this.hover === it) this.hover = null; }); return b; });
      head.addEventListener("click", (e) => this.open(c.id, e.detail ? e.clientY : null));
      const n = el("div", { class: "a-cat", role: "group", "aria-label": c.label }, head, items);
      return { c, n, head, value, items, size: FOLDED, at: 0 };
    });
    this.hand = { at: 0, k: 0, y: null }; for (const e of ["pointermove", "pointerdown"]) box.addEventListener(e, (e) => { if (e.pointerType !== "touch") this.hand.y = e.clientY; }); box.addEventListener("pointerleave", () => (this.hand.y = null));
    box.addEventListener("keydown", (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d) return; const all = [...box.querySelectorAll("button")].filter((b) => b.tabIndex === 0), i = all.indexOf(document.activeElement); all[i + d]?.focus(); e.preventDefault(); e.stopPropagation(); });
    setChildren(box, this.parts.map((p) => p.n));
    core.on("frame", (dt, ink) => this.frame(dt, ink));
    this._aim(); this.update();
  }
  _choose(c, it) { if (performance.now() < this.shut) return; this.kept = this.core.cam.hands; c.choose(it.id); }
  // y: where it was pressed; the opened part will lie there. For a moment nothing else can be pressed.
  open(id, y = null) {
    if (performance.now() < this.shut) return;
    const same = this.focus === id; this.focus = same ? null : id; if (!same) this.last = id;
    this.kept = this.core.cam.hands; this.away = false; this.pressed = y; this.shut = performance.now() + 260; this._aim();
  }
  update() {
    for (const p of this.parts) {
      const now = p.c.current(), it = p.c.items.find((i) => i.id === now); setText(p.value, it ? it.label : (p.c.none?.() ?? ""));
      p.items.forEach((b, i) => b.setAttribute("aria-pressed", `${p.c.items[i].id === now}`));
    }
  }
  // range: heights the arc may use. wide: room for words beside it. visible: false while something else has the page.
  layout(range, wide, visible) { if (`${[range, wide, visible]}` === this.laid) return; this.laid = `${[range, wide, visible]}`; Object.assign(this, { range, wide, visible }); this.pressed = null; this._aim(); }
  _aim() {
    const H = this.range[1] - this.range[0], f = this.parts.find((p) => p.c.id === this.focus), rest = (this.parts.length - 1) * FOLDED;
    this.row = f ? clamp((H - rest - HEAD - FOOT) / f.items.length, 21, 34) : 30;
    let y = 0; for (const p of this.parts) { p.goal = p === f ? HEAD + FOOT + p.items.length * this.row : FOLDED; p.at = y; y += p.goal; }
    const lo = Math.min(0, H - y), hi = Math.max(0, H - y); let o = (H - y) / 2;
    if (f) { o = H / 2 - (f.at + f.goal / 2); o = clamp(o, lo, hi); if (this.pressed !== null) { const q = this.pressed - this.range[0]; o = clamp(o, q - f.at - f.goal + 20, q - f.at - 20); } }
    this.goalO = this.range[0] + clamp(o, lo, hi);
  }
  frame(dt, ink) {
    const { core } = this, { cam } = core, k = core.still ? 1 : 1 - Math.exp(-dt * 9), limb = cam.limb(), want = this.visible ? 1 : 0;
    this.show += (want - this.show) * k; if (Math.abs(want - this.show) < 0.01) this.show = want;
    if (this.show !== this.shown) { this.shown = this.show; this.box.style.setProperty("--show", this.show.toFixed(3)); this.box.classList.toggle("off", this.show < 0.5); }
    if (!this.show) return;
    // Close up, the arc folds together; it opens again when the whole Earth is back.
    const near = !limb || core.fitted / cam.dist > 1.3;
    if (near && this.focus && this.kept !== cam.hands) { this.focus = null; this._aim(); this.away = true; }
    else if (!near && this.away) { this.away = false; if (!this.focus) { this.focus = this.last; this.pressed = null; this._aim(); } }
    // Where the edge of the Earth is or, if it is out of sight, where it left the page.
    const most = innerWidth - this.wide, to = limb ? { x: Math.min(limb.x + limb.r, most), y: limb.y, r: clamp(limb.r, 200, 2600) } : { x: most, y: (this.range[0] + this.range[1]) / 2, r: 2600 };
    const e = core.still ? 1 : 1 - Math.exp(-dt * 11), G = (this.G ||= { ...to }); G.x += (to.x - G.x) * e; G.y += (to.y - G.y) * e; G.r = 1 / (1 / G.r + (1 / to.r - 1 / G.r) * e);
    const dock = (limb ? clamp((limb.x + limb.r - most) / 160, 0, 1) : 1).toFixed(2); if (dock !== this.dock) { this.dock = dock; this.box.style.setProperty("--dock", dock); }
    this.o = this.o ? this.o + (this.goalO - this.o) * k : this.goalO; this.t += dt;
    const R = G.r + 11, cx = G.x - G.r, X = (h) => cx + Math.sqrt(Math.max(1, R * R - (h - G.y) ** 2));
    const pt = (h, out) => { const dy = h - G.y, x = X(h) - cx, l = Math.hypot(x, dy); return [cx + (x * (l + out)) / l, G.y + (dy * (l + out)) / l]; };
    for (const p of this.parts) { p.size += (p.goal - p.size) * k; if (Math.abs(p.goal - p.size) < 0.3) p.size = p.goal; }
    // Where the hand is, or the key that has the focus; and how far the ring has given way to it.
    const hand = this.hand, end = this.parts.reduce((n, p) => n + p.size, this.o), b = document.activeElement, f = hand.y === null && b?.closest?.("#arcs") && b.matches(":focus-visible") ? b.mid : null, ask = hand.y ?? f ?? null, inside = this.visible && ask !== null && ask !== undefined && ask > this.o && ask < end;
    if (inside) { const go = core.still || hand.k < 0.02 ? 1 : 1 - Math.exp(-dt * 24); hand.at += (ask - hand.at) * go; } hand.k += ((inside ? 1 : 0) - hand.k) * (core.still ? 1 : 1 - Math.exp(-dt * 12)); if (hand.k < 0.002) hand.k = 0;
    const open = this.parts.find((p) => p.c.id === this.focus), from = open ? this.o + this.parts.slice(0, this.parts.indexOf(open)).reduce((n, p) => n + p.size, 0) : 0, among = open && hand.at > from + HEAD && hand.at < from + open.size - FOOT, unit = (hand.unit = (hand.unit ?? 30) + ((among ? this.row : FOLDED) - (hand.unit ?? 30)) * k), S = swell(hand.at, unit, hand.k, this.o, end);
    const c = ink._on(), key = `${hand.k ? `${hand.at.toFixed(1)}/${hand.k.toFixed(3)}/${unit.toFixed(1)}` : ""}|${G.x.toFixed(1)}|${G.y.toFixed(1)}|${G.r.toFixed(0)}|${this.o.toFixed(1)}|${this.row}|${this.parts.map((p) => p.size.toFixed(1))}`, moved = key !== this.key, t = core.still ? 0.3 : this.t; this.key = key;
    const line = (a, b, out, color) => { c.strokeStyle = color; c.beginPath(); for (let h = a; h < b + 12; h += 12) { const p = pt(Math.min(h, b), out); h === a ? c.moveTo(...p) : c.lineTo(...p); } c.stroke(); };
    c.lineWidth = 1; c.setLineDash([]); c.globalAlpha = this.show; line(this.o - 26, end + 26, 6, "rgba(190,200,210,0.16)");
    c.strokeStyle = "rgba(200,208,216,0.3)"; c.beginPath(); for (let h = Math.ceil((this.o - 26) / 8) * 8; h < end + 26; h += 8) { const w = S(h); c.moveTo(...pt(w, 6)); c.lineTo(...pt(w, h % 40 ? 9 : 12)); } c.stroke();
    let y = this.o;
    for (const p of this.parts) {
      const on = p.c.id === this.focus, now = p.c.current(), y0 = y, n = p.items.length, full = clamp((p.size - FOLDED) / Math.max(1, HEAD + FOOT + n * this.row - FOLDED), 0, 1), row = Math.max(0, (p.size - HEAD - FOOT) / n);
      if (moved || p.on !== on) {
        p.on = on; p.head.setAttribute("aria-expanded", `${on}`); p.n.classList.toggle("open", on); p.n.style.setProperty("--full", full.toFixed(3));
        // Each word takes the room its stretch of the ring has, and its size from that.
        const lay = (b, a, z, tall) => { const h0 = S(a), h1 = S(z), h = (h0 + h1) / 2, big = Math.min(clamp(((h1 - h0) / (z - a)) ** 0.8, 0.8, 1.45), Math.max(0.8, (innerWidth - 21 - X(h)) / ((b.w ||= b.offsetWidth || 90) + 9))), high = Math.max(tall, z - a > 1 ? (h1 - h0) / big : 0); b.mid = (a + z) / 2; b.style.setProperty("transform", `translate(${(X(h) + 22 + 9 * (big - 1)).toFixed(1)}px, ${(h - high / 2).toFixed(1)}px) scale(${big.toFixed(3)})`); b.style.setProperty("height", `${high.toFixed(1)}px`); };
        if (on) lay(p.head, y0, y0 + HEAD, HEAD); else lay(p.head, y0, y0 + FOLDED, FOLDED);
        p.items.forEach((b, i) => { const a = y0 + HEAD + i * row; if (row > 1) lay(b, a, a + row, 0); b.classList.toggle("gone", full < 0.03); b.tabIndex = full < 0.5 ? -1 : 0; });
      }
      if (full < 0.97) drawPiece(c, (x, out) => pt(S(y0 + 13 + x * 22), out), p.c.items.find((i) => i.id === now) || { shape: "ball" }, { on: true, alpha: this.show * (1 - full), t });
      if (full > 0.03 && row > 4) p.c.items.forEach((it, i) => { const h = y0 + HEAD + i * row, lit = it.id === now || it === this.hover; if (lit) { c.globalAlpha = this.show * full * (it.id === now ? 1 : 0.55); c.lineWidth = 5; line(S(h + 2), S(h + row - 2), 9, YOURS); } drawPiece(c, (x, out) => pt(S(h + (0.14 + 0.72 * x) * row), out), it, { on: lit, alpha: this.show * full * (lit ? 1 : 0.8), t }); });
      c.lineWidth = 1; c.globalAlpha = this.show; line(S(y0 + 4), S(y0 + p.size - 5), 12, on ? "rgba(243,246,247,0.85)" : "rgba(200,208,216,0.38)");
      y += p.size;
    }
    c.globalAlpha = 1;
    if (this.hover?.place) ink.dot(...this.hover.place.at, { r: 9, fill: null, ring: "#f3f6f7", width: 1.4 });
  }
}
