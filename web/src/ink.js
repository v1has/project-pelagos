// A thin drawing layer over the globe for marks that belong to places: pins, arrows with names,
// paths, the numbers beside a cut. Positions are given as latitude and longitude and follow the
// drawn surface; what lies behind the Earth is not drawn. Redrawn every frame, no state.
import { letters } from "./hand.js";

export class Ink {
  // locate(lat, lon) -> [x, y] in CSS pixels, or null where it cannot be seen
  constructor(canvas, locate) { Object.assign(this, { canvas, locate, g: canvas.getContext("2d"), used: true }); this.em = 11; }

  begin() {
    const c = this.canvas, dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; this.used = true; }
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.used) this.g.clearRect(0, 0, c.clientWidth, c.clientHeight);
    this.used = false;
    this.w = c.clientWidth; this.h = c.clientHeight;
  }
  _on() { this.used = true; return this.g; }

  // Direction on the screen, as a unit vector, of [east, north] at a place.
  heading(lat, lon, [e, n]) {
    const l = Math.hypot(e, n), p = this.locate(lat, lon), k = 0.05;
    if (!p || !(l > 0)) return null;
    const q = this.locate(lat + (k * n) / l, lon + (k * e) / l / Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
    if (!q) return null;
    const dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy);
    return d > 1e-6 ? [dx / d, dy / d] : null;
  }

  // The other way round: the direction [east, north] at a place that points along v on the screen.
  bearingOf(lat, lon, v) {
    let best = null, most = -2;
    for (let d = 0; d < 360; d += 3) { const t = (d * Math.PI) / 180, u = [Math.sin(t), Math.cos(t)], h = this.heading(lat, lon, u); if (!h) continue; const c = (h[0] * v[0] + h[1] * v[1]) / Math.hypot(...v); if (c > most) { most = c; best = u; } }
    return best;
  }

  dot(lat, lon, { r = 4, fill = "#fff", ring = null, width = 1.2 } = {}) {
    const p = this.locate(lat, lon); if (!p) return null;
    const g = this._on();
    g.beginPath(); g.arc(p[0], p[1], r, 0, 7);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (ring) { g.strokeStyle = ring; g.lineWidth = width; g.stroke(); }
    return p;
  }

  // points: [[lat, lon], ...]. fade: the beginning is faint, the end full, in ten steps: a stroke for every piece would cost thousands a frame.
  path(points, { color = "#fff", width = 1.4, dash = [], fade = false, halo = true } = {}) {
    if (halo) this.path(points, { color: "rgba(4,6,10,0.6)", width: width + 2, halo: false });       // so that it reads on any colour
    const g = this._on(), n = points.length;
    g.lineWidth = width; g.setLineDash(dash); g.lineJoin = g.lineCap = "round"; g.strokeStyle = color;
    let was = null, open = false, step = 0; const ten = (i) => Math.floor((10 * i) / n), tone = (k) => { g.globalAlpha = 0.12 + 0.088 * (k + 0.5); };
    g.beginPath(); if (fade) tone(0);
    for (let i = 0; i < n; i++) {
      if (fade && ten(i) !== step) { g.stroke(); g.beginPath(); open = false; step = ten(i); tone(step); }
      const p = this.locate(points[i][0], points[i][1]);
      if (p && was) {
        if (!open) g.moveTo(...was); g.lineTo(...p); open = true;
      } else open = false;
      was = p;
    }
    g.stroke();
    g.globalAlpha = 1; g.setLineDash([]);
  }

  // An area of rings, even-odd. A ring that goes behind the Earth is left out of the filling but not of its edge.
  shape(rings, { fill = null, color = null, width = 1.4 } = {}) {
    const g = this._on(); g.setLineDash([]); g.lineJoin = "round"; g.beginPath(); const back = [];
    for (const r of rings) { const p = r.map((x) => this.locate(x[0], x[1])); if (p.some((x) => !x)) { back.push(r); continue; } p.forEach((x, i) => (i ? g.lineTo(x[0], x[1]) : g.moveTo(x[0], x[1]))); g.closePath(); }
    if (fill) { g.fillStyle = fill; g.fill("evenodd"); } if (color) { g.strokeStyle = color; g.lineWidth = width; g.stroke(); for (const r of back) this.path([...r, r[0]], { color, width, halo: false }); }
  }

  // An arrow on the screen from p by v pixels.
  arrow(p, v, { color = "#fff", width = 2, head = 8, label = null, dash = [], size, drop = 0 } = {}) {
    const l = Math.hypot(...v); if (!p || l < 1) return;
    const g = this._on(), q = [p[0] + v[0], p[1] + v[1]], u = [v[0] / l, v[1] / l], k = Math.min(head, l * 0.7);
    const body = (w, c) => {
      g.strokeStyle = g.fillStyle = c; g.lineWidth = w; g.lineCap = "butt"; g.lineJoin = "miter"; g.setLineDash(dash);
      g.beginPath(); g.moveTo(...p); g.lineTo(q[0] - u[0] * k * 0.8, q[1] - u[1] * k * 0.8); g.stroke(); g.setLineDash([]);
      g.beginPath(); g.moveTo(...q); g.lineTo(q[0] - u[0] * k - u[1] * k * 0.45, q[1] - u[1] * k + u[0] * k * 0.45); g.lineTo(q[0] - u[0] * k + u[1] * k * 0.45, q[1] - u[1] * k - u[0] * k * 0.45); g.closePath(); g.fill();
    };
    if (!dash.length) body(width + 2.5, "rgba(4,6,10,0.7)");        // dark edge, so that it reads on any colour
    body(width, color);
    if (label) this.text(label, q[0] + u[0] * 9, q[1] + u[1] * 9 + drop, { color, size, align: u[0] > 0.3 ? "left" : u[0] < -0.3 ? "right" : "center", base: u[1] > 0.5 ? "top" : u[1] < -0.5 ? "bottom" : "middle" });
  }
  // The same at a place, along [east, north], `length` pixels long.
  arrowAt(lat, lon, dir, length, o) { const p = this.locate(lat, lon), u = this.heading(lat, lon, dir); if (p && u) this.arrow(p, [u[0] * length, u[1] * length], o); }

  text(t, x, y, { color = "#dfe5e8", size = this.em, slope = 0, weight = 400, align = "left", base = "middle", halo = true, spacing = 0 } = {}) {
    const g = this._on();
    g.font = letters(size, { slope, weight }); g.textAlign = align; g.textBaseline = base;
    if ("letterSpacing" in g) g.letterSpacing = `${spacing}px`;
    if (halo) { g.strokeStyle = "rgba(4,6,10,0.85)"; g.lineWidth = 3.5; g.lineJoin = "round"; g.strokeText(t, x, y); }
    g.fillStyle = color; g.fillText(t, x, y);
  }
  measure(t, size = this.em) { this.g.font = letters(size); return this.g.measureText(t).width; }
}
