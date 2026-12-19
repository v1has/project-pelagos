// Small figures beside the globe that show the same thing with everything else left out. They are fed
// with the very numbers the globe is drawn with, and where that helps they can be taken by the hand.
import { el } from "./ui.js";
import { YOURS, letters } from "./hand.js";

export const HUE = { you: YOURS, push: "#ffd166", turn: "#b9a3ff", drag: "#8f9ba8", water: "#ffffff", balance: "#b9a3ff", model: "#4fe0d2", buoy: "#f4efe2", rafts: ["#ffb28a", "#4fe0d2", "#b9a3ff", "#ffd166"] };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export function figure(w, h, label, cls = "l-fig") {
  const c = el("canvas", { class: cls, role: "img", "aria-label": label }), k = Math.min(2, devicePixelRatio || 1);
  c.width = w * k; c.height = h * k; c.style.setProperty("aspect-ratio", `${w} / ${h}`); c.W = w; c.H = h;
  c.pen = () => { const g = c.getContext("2d"); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); g.font = letters(12); return g; };
  c.where = (e) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h]; };
  return c;
}
export function arrow(g, x, y, dx, dy, color, { width = 2.4, head = 8, dash = [] } = {}) {
  const l = Math.hypot(dx, dy); if (l < 2) return; const ux = dx / l, uy = dy / l, k = Math.min(head, l * 0.7);
  g.strokeStyle = g.fillStyle = color; g.lineWidth = width; g.setLineDash(dash); g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx - ux * k * 0.8, y + dy - uy * k * 0.8); g.stroke(); g.setLineDash([]);
  g.beginPath(); g.moveTo(x + dx, y + dy); g.lineTo(x + dx - ux * k - uy * k * 0.45, y + dy - uy * k + ux * k * 0.45); g.lineTo(x + dx - ux * k + uy * k * 0.45, y + dy - uy * k - ux * k * 0.45); g.closePath(); g.fill();
}

// What acts on the float, seen from above with the high side at the top. Feed it with show(): push (how
// hard the slope pushes, m/s²), f (Coriolis parameter, 1/s, signed), drag (1/s), v = [along, up] in m/s,
// along = to the right with the high side up. The white arrow can be taken: what if it went that way?
export class Forces {
  constructor(size = 168) {
    this.cv = figure(size, size, "Forces on the float, from above: the push down the slope, the pull of the turning Earth, friction, and the way it moves", "l-fig l-forces"); this.mine = null; this.s = null;
    const c = this.cv, take = (e) => { const [x, y] = c.where(e), m = size / 2, v = [(x - m) / this.kv, -(y - m) / this.kv], l = Math.hypot(...v), most = (0.46 * size) / this.kv; this.mine = l > most ? v.map((q) => (q * most) / l) : v; this.draw(); };
    c.addEventListener("pointerdown", (e) => { e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch { /* synthetic */ } take(e); }); c.addEventListener("pointermove", (e) => { if (e.buttons) take(e); });
    for (const k of ["pointerup", "pointercancel"]) c.addEventListener(k, () => { this.mine = null; this.draw(); });
  }
  show(s) { this.s = s; if (!this.mine) this.draw(); }
  draw() {
    if (!this.s) return;
    const { push, f, drag } = this.s, v = this.mine || this.s.v, c = this.cv, g = c.pen(), m = c.W / 2, steady = push / Math.hypot(1.03e-4, 1e-9), kv = (this.kv = (0.4 * c.W) / Math.max(1.6, 1.5 * steady, Math.hypot(...this.s.v))), ka = (0.34 * c.W) / Math.max(1.5e-5, push);
    g.lineWidth = 1; g.textAlign = "left"; g.textBaseline = "alphabetic";
    for (let i = 0; i < 7; i++) { const y = 14 + (i * (c.H - 28)) / 6; g.strokeStyle = `rgba(150,205,210,${0.42 - 0.05 * i})`; g.beginPath(); g.moveTo(0, y); g.lineTo(c.W, y); g.stroke(); }
    g.fillStyle = "#a9c9c8"; g.fillText("high", 3, 11); g.fillText("low", 3, c.H - 3);
    const turn = [f * v[1], -f * v[0]], slow = [-drag * v[0], -drag * v[1]], net = [turn[0] + slow[0], turn[1] + slow[1] - push];       // f > 0: to the right of the way it moves
    arrow(g, m, m, 0, push * ka, HUE.push); arrow(g, m, m, turn[0] * ka, -turn[1] * ka, HUE.turn); arrow(g, m, m, slow[0] * ka, -slow[1] * ka, HUE.drag, { width: 1.8 });
    arrow(g, m, m, v[0] * kv, -v[1] * kv, "#fff", { width: 1.8, dash: [4, 3] });
    g.fillStyle = "#fff"; g.beginPath(); g.arc(m, m, 5, 0, 7); g.fill();
    const still = Math.hypot(...v) < 0.02, held = !still && Math.hypot(...net) < 0.12 * push; g.textAlign = "right"; g.fillStyle = held ? "#fff" : "#a6afb8"; g.fillText(this.mine ? (held ? "in balance" : "what if") : held ? "in balance" : still ? "at rest" : "still changing", c.W - 3, c.H - 3);
  }
}

// Lines over time: width of each raft. show([{color, points: [[h, km]], name}], at, {top})
export class Widths {
  constructor(w = 336, h = 118) { this.cv = figure(w, h, "Width of each raft over the three days", "l-fig l-widths"); }
  on(seek) { const c = this.cv, f = (e) => seek(clamp((c.where(e)[0] - 34) / (c.W - 44), 0, 1)); c.classList.add("live"); c.addEventListener("pointerdown", (e) => { e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch { /* synthetic */ } f(e); }); c.addEventListener("pointermove", (e) => { if (e.buttons) f(e); }); }
  show(lines, at, hours = 72) {
    const c = this.cv, g = c.pen(), top = Math.max(60, ...lines.flatMap((l) => l.points.map((p) => p[1]))) * 1.08, X = (h) => 34 + (h / hours) * (c.W - 44), Y = (k) => c.H - 18 - (k / top) * (c.H - 30), rule = [20, 50, 100, 200, 500].find((r) => top / r < 4.5) || 1000;
    g.font = letters(11); g.textBaseline = "middle"; g.lineWidth = 1;
    for (let k = 0; k <= top; k += rule) { g.fillStyle = "rgba(150,170,190,0.18)"; g.fillRect(34, Math.round(Y(k)), c.W - 44, 1); g.fillStyle = "#93a0a8"; g.textAlign = "right"; g.fillText(`${k}`, 29, Y(k)); }
    g.textAlign = "center"; for (const d of [0, 24, 48, 72]) { g.fillStyle = "#93a0a8"; g.fillText(d ? `${d} h` : "0 h", clamp(X(d), 40, c.W - 18), c.H - 7); } g.textAlign = "left"; g.fillText("km across", 38, 7); const names = [];
    for (const l of lines) { g.strokeStyle = l.color; for (const [dim, pts] of [[0.28, l.points], [1, l.points.filter((p) => p[0] <= at + 0.01)]]) { g.globalAlpha = dim; g.lineWidth = dim === 1 ? 2 : 1.2; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.stroke(); } g.globalAlpha = 1; const p = l.points.filter((q) => q[0] <= at + 0.01).at(-1); if (p) { g.fillStyle = l.color; g.beginPath(); g.arc(X(p[0]), Y(p[1]), 3.2, 0, 7); g.fill(); names.push({ l, x: Math.min(c.W - 12, X(p[0]) + 6), y: Y(p[1]) - 7 }); } }
    g.font = letters(13); let below = c.H - 20; for (const q of names.sort((a, b) => b.y - a.y)) { q.y = Math.min(q.y, below); below = q.y - 13; g.fillStyle = q.l.color; g.fillText(q.l.name, q.x, q.y); }      // rafts of one width: their names stand above one another
    g.fillStyle = "rgba(255,255,255,0.6)"; g.fillRect(X(at), 14, 1, c.H - 32);
  }
}

// How the water around one raft moves, with the raft's own drift taken away: what is left only
// stretches, squeezes and turns it. show({color, ring: [[x, y] km], rel: [[u, v] m/s]})
export class Around {
  constructor(size = 132) { this.cv = figure(size, size, "Movement of the water around the raft, relative to the raft", "l-fig l-around"); }
  show(s) {
    const c = this.cv, g = c.pen(), m = c.W / 2; g.textAlign = "left"; g.fillStyle = "#a6afb8"; g.fillText("around it", 2, 11); if (!s) return;
    const far = Math.max(12, ...s.ring.map((p) => Math.hypot(...p))), k = (0.3 * c.W) / far, most = Math.max(0.08, ...s.rel.map((v) => Math.hypot(...v))), q = (0.17 * c.W) / most;
    g.strokeStyle = s.color; g.lineWidth = 1.2; g.setLineDash([2, 3]); g.beginPath(); s.ring.forEach((p, i) => (i ? g.lineTo(m + p[0] * k, m - p[1] * k) : g.moveTo(m + p[0] * k, m - p[1] * k))); g.closePath(); g.stroke(); g.setLineDash([]);
    s.ring.forEach((p, i) => { const x = m + p[0] * k, y = m - p[1] * k; if (s.rel[i]) arrow(g, x, y, s.rel[i][0] * q, -s.rel[i][1] * q, "#fff", { width: 1.5, head: 6 }); g.fillStyle = s.color; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); });
    g.fillStyle = "#a6afb8"; g.textAlign = "right"; g.fillText(`${most.toFixed(2)} m/s`, c.W - 2, c.H - 4);
  }
}
