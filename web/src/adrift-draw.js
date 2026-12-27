// Small pieces the scenes of "adrift" share: colours, a button, a date, and the figure that says when land is reached.
import { el } from "./ui.js";
import { figure, HUE } from "./diagram.js";
import { letters } from "./hand.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const HIT = "#ff8a5c", PALE = "#aab6be", TRUE = "#f4efe2";          // coast that is reached, how it was before, what was measured
export const button = (text, fn, props = null) => { const b = el("button", props, text); b.addEventListener("click", fn); return b; };
export const dateOf = (t) => { const d = new Date(t * 3.6e6); return `${d.getUTCDate()} ${d.toLocaleString("en-GB", { month: "long", timeZone: "UTC" })}, ${String(d.getUTCHours()).padStart(2, "0")} UTC`; };

// Of 100 paths, how many have touched land by each hour. The line of time can be led by the hand.
export class Landfall {
  constructor(seek, w = 336, h = 104) {
    const c = (this.cv = figure(w, h, "How many of 100 paths have touched land, over the three days", "l-fig l-land")), f = (e) => seek(clamp((c.where(e)[0] - 30) / (c.W - 44), 0, 1) * 72); c.classList.add("live");
    c.addEventListener("pointerdown", (e) => { e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch { /* synthetic */ } f(e); }); c.addEventListener("pointermove", (e) => { if (e.buttons) f(e); });
  }
  show(m, other, h) {
    const key = `${h.toFixed(1)}`; if (key === this.key && m === this.m && other === this.other) return; Object.assign(this, { key, m, other });
    const c = this.cv, g = c.pen(), top = Math.max(0.2, m.ashore, other?.ashore || 0) * 1.12, X = (t) => 30 + (t / 72) * (c.W - 44), Y = (v) => c.H - 18 - (v / top) * (c.H - 34), rule = top > 0.6 ? 0.5 : top > 0.3 ? 0.2 : 0.1;
    g.font = letters(12); g.textBaseline = "middle";
    for (let v = 0; v <= top; v += rule) { g.fillStyle = "rgba(150,170,190,0.18)"; g.fillRect(30, Math.round(Y(v)), c.W - 44, 1); g.fillStyle = "#93a0a8"; g.textAlign = "right"; g.fillText(`${Math.round(100 * v)}`, 25, Y(v)); }
    g.textAlign = "center"; for (const d of [0, 24, 48, 72]) { g.fillStyle = "#93a0a8"; g.fillText(`${d} h`, clamp(X(d), 38, c.W - 20), c.H - 7); }
    g.textAlign = "left"; g.fillText("of 100 paths, have touched land", 34, 7);
    const line = (o, color, w, till) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); for (let t = 0; t <= till; t++) t ? g.lineTo(X(t), Y(o.count[t])) : g.moveTo(X(t), Y(o.count[t])); g.stroke(); };
    if (other) line(other, PALE, 1.1, 72); g.globalAlpha = 0.3; line(m, HIT, 1.2, 72); g.globalAlpha = 1; line(m, HIT, 2.2, Math.floor(h));
    g.fillStyle = "rgba(255,255,255,0.65)"; g.fillRect(X(h), 15, 1, c.H - 33); g.fillStyle = HUE.you; g.beginPath(); g.arc(X(h), c.H - 18, 4, 0, 7); g.fill();
  }
}
