// Orbit camera around the globe: drag to rotate, wheel/pinch to zoom, inertia, idle auto-rotate.
//
// Touch and mouse differ. A finger holds the point it touched: that point stays under it, and a
// pinch keeps the point between two fingers there while the distance changes. North stays up, so
// turning two fingers does not roll the globe. The mouse keeps its faster, fixed-rate drag.
import { perspective, lookAt, multiply, invert } from "./mat4.js";
import { latLonToXyz, xyzToLatLon } from "./geo.js";
import { forward, inverse } from "./projection.js";

const FOV = (30 * Math.PI) / 180, TAN = Math.tan(FOV / 2), D = Math.PI / 180;
const EDGE = Math.sin(75 * D);   // beyond 75° from the view axis a finger drags as if at 75°: the limb is too steep to hold
const MIN_DIST = 1.35;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Camera {
  constructor(canvas) {
    this.canvas = canvas;
    this.shift = [0, 0];   // where the globe's centre sits on screen, in clip units (panels cover part of it)
    this.maxDist = 12;
    this.onTap = null;     // (x, y): a click or a short, still, one-finger touch
    this.lat = 28; this.lon = -40; this.dist = this.fitDistance(0.82);
    this.vLat = 0; this.vLon = 0;
    this.autoRotate = true; this.autoSpeed = 2.0;   // degrees per second
    this.lastInput = -1e9;
    this.lastMove = -1e9;
    this.held = false;   // a pointer is down: the globe follows it, nothing else moves it
    this.fly = null;
    this.map = null;     // {x, y, zoom} while the flat ocean map is shown (projection.js)
    this._bind();
  }

  _bind() {
    const c = this.canvas, ptrs = new Map();
    let tap = null, hold = null;
    // What the fingers now on the globe hold on to. Taken again whenever one lands or lifts,
    // so nothing jumps between one finger and two.
    const take = () => {
      this.vLon = this.vLat = 0;
      const [a, b] = [...ptrs.values()];
      const x = b ? (a[0] + b[0]) / 2 : a[0], y = b ? (a[1] + b[1]) / 2 : a[1];
      hold = { at: this._grab(x, y), span: b ? Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])) : 0, dist: this.dist, zoom: this.map?.zoom };
    };
    const drag = (now) => {
      const [a, b] = [...ptrs.values()];
      const x = b ? (a[0] + b[0]) / 2 : a[0], y = b ? (a[1] + b[1]) / 2 : a[1];
      if (b) {
        const s = Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])) / hold.span;
        if (this.map) this._zoomMap(hold.zoom * s);
        else this.dist = clamp(1 + (hold.dist - 1) / s, MIN_DIST, this.maxDist);   // height above the surface sets the scale
      }
      const lon = this.lon, lat = this.lat;
      this._drop(hold.at, x, y);
      const dt = Math.max(4, now - this.lastMove), k = 1 - Math.exp(-dt / 40);
      if (!b && !this.map && dt < 80) {   // degrees per 1/60 s, averaged over the last few moves
        const dLon = ((this.lon - lon + 540) % 360) - 180;
        this.vLon += (clamp(dLon * 16.7 / dt, -4, 4) - this.vLon) * k;
        this.vLat += (clamp((this.lat - lat) * 16.7 / dt, -4, 4) - this.vLat) * k;
      }
      this.lastMove = now;
      this._touch();
    };
    // Without this Chrome takes a quick swipe for a fling and swallows the next tap, wherever it lands.
    c.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });
    c.addEventListener("pointerdown", (e) => {
      try { c.setPointerCapture(e.pointerId); } catch { /* synthetic or already released */ }
      const touch = e.pointerType === "touch";
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      this.held = true; this.vLon = 0; this.vLat = 0;
      tap = ptrs.size === 1 ? { x: e.clientX, y: e.clientY, at: performance.now(), far: 0, touch } : null;   // two fingers are never a tap
      if (touch) take();
      this._touch();
    });
    c.addEventListener("pointermove", (e) => {
      if (!ptrs.has(e.pointerId)) return;
      const prev = ptrs.get(e.pointerId);
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (tap) tap.far = Math.max(tap.far, Math.hypot(e.clientX - tap.x, e.clientY - tap.y));
      if (e.pointerType === "touch") { drag(performance.now()); return; }
      const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
      if (this.map) {
        const k = 2 / (c.clientHeight * this._mapScale());
        this._panMap(this.map.x - dx * k, this.map.y + dy * k);
        this._touch();
        return;
      }
      const k = (0.18 * (this.dist - 1)) / Math.max(1, c.clientHeight / 700);
      this.vLon = -dx * k; this.vLat = dy * k;
      this.lon -= dx * k; this.lat = Math.max(-85, Math.min(85, this.lat + dy * k));
      this.lastMove = performance.now();
      this._touch();
    });
    const up = (e) => {
      if (!ptrs.delete(e.pointerId)) return;
      this.held = ptrs.size > 0;
      if (this.held && e.pointerType === "touch") take();
      if (tap && e.type === "pointerup") {
        const still = tap.touch ? tap.far < 10 && performance.now() - tap.at < 600 : Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 4;
        if (still) this.onTap?.(e.clientX, e.clientY);
      }
      tap = null;
      // Fling only if the pointer was still moving at release; a pause means "stop here".
      if (performance.now() - this.lastMove > 80) { this.vLon = 0; this.vLat = 0; }
      this._touch();
    };
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    c.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (this.map) { this._zoomMap(this.map.zoom * Math.exp(-e.deltaY * 0.0012)); this._touch(); return; }
      this.dist = clamp(1 + (this.dist - 1) * Math.exp(e.deltaY * 0.0012), MIN_DIST, this.maxDist);
      this._touch();
    }, { passive: false });
  }

  _ndc(x, y) {
    const r = this.canvas.getBoundingClientRect();
    return [(2 * (x - r.left)) / r.width - 1 - this.shift[0], 1 - (2 * (y - r.top)) / r.height - this.shift[1], r.width / r.height];
  }

  // Unit vector [right, up, towards the eye] of the surface point under a screen point. Off the
  // globe it is the nearest point of the limb, and never more than EDGE from the view axis.
  _ray(x, y) {
    const [nx, ny, aspect] = this._ndc(x, y);
    let d = [nx * aspect * TAN, ny * TAN, -1];
    const l = Math.hypot(...d); d = d.map((v) => v / l);
    const b = this.dist * d[2], disc = b * b - this.dist * this.dist + 1, t = -b - Math.sqrt(Math.max(0, disc));
    const q = [t * d[0], t * d[1], this.dist + t * d[2]], m = Math.hypot(...q), side = Math.hypot(q[0], q[1]) / m;
    if (side <= EDGE && q[2] > 0) return q.map((v) => v / m);
    const s = EDGE / (side * m);
    return [q[0] * s, q[1] * s, Math.sqrt(1 - EDGE * EDGE)];
  }

  // The place under a screen point, and the inverse: turn the globe (or slide the map) so that
  // this place is under another screen point. Exact, except where the latitude limit stops it.
  _grab(x, y) {
    if (this.map) {
      const [nx, ny, aspect] = this._ndc(x, y), s = this._mapScale();
      return { x: this.map.x + (nx * aspect) / s, y: this.map.y + ny / s };
    }
    const [r, u, t] = this._ray(x, y), c = Math.cos(this.lat * D), s = Math.sin(this.lat * D);
    const dLon = Math.atan2(r, t * c - u * s);
    return { lat: Math.asin(clamp(u * c + t * s, -1, 1)), lon: this.lon + dLon / D, over: Math.abs(dLon) > Math.PI / 2 };
  }
  _drop(g, x, y) {
    if (this.map) {
      const [nx, ny, aspect] = this._ndc(x, y), s = this._mapScale();
      this._panMap(g.x - (nx * aspect) / s, g.y - ny / s);
      return;
    }
    const [r, u, t] = this._ray(x, y), c = Math.cos(g.lat);
    let dLon = Math.asin(clamp(r / Math.max(c, 1e-6), -1, 1));
    if (g.over) dLon = Math.PI - dLon;      // a point beyond the pole
    this.lon = g.lon - dLon / D;
    const lat = (Math.atan2(Math.sin(g.lat), c * Math.cos(dLon)) - Math.atan2(u, t)) / D;
    this.lat = clamp(((lat + 540) % 360) - 180, -85, 85);
  }

  // Clip units per map unit: at zoom 1 the whole disc (radius 2) fits the smaller side.
  _mapScale() { return 0.47 * Math.min(1, (this.canvas.clientWidth || 1) / (this.canvas.clientHeight || 1)) * this.map.zoom; }
  _zoomMap(z) { this.map.zoom = Math.min(24, Math.max(0.8, z)); }
  _panMap(x, y) { const r = Math.hypot(x, y), s = r > 2 ? 2 / r : 1; this.map.x = x * s; this.map.y = y * s; }

  // Switch between the globe (false) and the flat ocean map (true).
  setFlat(on) { this.map = on ? { x: 0, y: 0, zoom: 1 } : null; this.fly = null; this.vLat = this.vLon = 0; }

  // Distance at which the globe fills `fill` of the smaller viewport dimension, or of `size`
  // (a share of the viewport height).
  fitDistance(fill, size = Math.min(1, (this.canvas.clientWidth || 1) / (this.canvas.clientHeight || 1))) {
    const half = Math.atan(TAN * size);
    return 1 / Math.sin(half * fill);
  }

  _touch() { this.lastInput = performance.now(); this.fly = null; }

  flyTo(lat, lon, dist = this.dist, seconds = 1.2) {
    if (this.map) {          // zoom so that the view spans about as much sea as on the globe
      const p = forward(lat, lon);
      if (p) { this._panMap(...p); this._zoomMap(Math.max(this.map.zoom, 2 / (dist - 1))); }
      this.lastInput = performance.now();
      return;
    }
    this.fly = { from: [this.lat, this.lon, this.dist], to: [lat, lon, dist], t: 0, T: seconds };
    this.lastInput = performance.now();
  }

  update(dt, now) {
    if (this.fly) {
      const f = this.fly; f.t += dt;
      const x = Math.min(1, f.t / f.T), e = x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
      let dLon = ((f.to[1] - f.from[1] + 540) % 360) - 180;
      this.lat = f.from[0] + (f.to[0] - f.from[0]) * e;
      this.lon = f.from[1] + dLon * e;
      this.dist = f.from[2] + (f.to[2] - f.from[2]) * e;
      if (x >= 1) this.fly = null;
      return;
    }
    if (this.held || this.map) return;
    const idle = now - this.lastInput;
    if (idle > 60) {  // inertia after release
      const decay = Math.exp(-dt * 3.5);
      this.lon += this.vLon * decay * dt * 60; this.lat = Math.max(-85, Math.min(85, this.lat + this.vLat * decay * dt * 60));
      this.vLon *= decay; this.vLat *= decay;
    }
    if (this.autoRotate && idle > 4000) this.lon += this.autoSpeed * dt;
  }

  matrices(aspect) {
    const eye = latLonToXyz(this.lat, this.lon).map((v) => v * this.dist);
    const view = lookAt(eye, [0, 0, 0], [0, 1, 0]);
    const proj = perspective(FOV, aspect, 0.01, 50);
    const mvp = multiply(proj, view), [sx, sy] = this.shift;
    if (sx || sy) for (let k = 0; k < 16; k += 4) { mvp[k] += sx * mvp[k + 3]; mvp[k + 1] += sy * mvp[k + 3]; }
    const s = this.map && this._mapScale();
    const flat = this.map ? new Float32Array([this.map.x - (sx * aspect) / s, this.map.y - sy / s, s, aspect]) : null;
    return { eye, mvp, inv: invert(mvp), flat };
  }

  // Screen point (CSS px) -> [lat, lon], or null off the globe or the map.
  pick(x, y, inv, eye) {
    const r = this.canvas.getBoundingClientRect();
    const nx = (2 * (x - r.left)) / r.width - 1, ny = 1 - (2 * (y - r.top)) / r.height;
    if (this.map) { const g = this._grab(x, y); return inverse(g.x, g.y); }
    const far = [0, 1, 2, 3].map((i) => inv[i] * nx + inv[4 + i] * ny + inv[8 + i] * 1 + inv[12 + i]);
    const p = [far[0] / far[3], far[1] / far[3], far[2] / far[3]];
    const d = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
    const l = Math.hypot(...d); d.forEach((_, i) => (d[i] /= l));
    const b = eye[0] * d[0] + eye[1] * d[1] + eye[2] * d[2];
    const c = eye[0] ** 2 + eye[1] ** 2 + eye[2] ** 2 - 1;
    const disc = b * b - c;
    if (disc < 0) return null;
    const t = -b - Math.sqrt(disc);
    return xyzToLatLon(eye[0] + t * d[0], eye[1] + t * d[1], eye[2] + t * d[2]);
  }

  // [lat, lon] -> screen point (CSS px), or null where it is hidden. mats: from matrices().
  locate(lat, lon, { mvp, eye, flat }) {
    const r = this.canvas.getBoundingClientRect();
    let nx, ny;
    if (flat) {
      const p = forward(lat, lon);
      if (!p) return null;
      nx = ((p[0] - flat[0]) * flat[2]) / flat[3]; ny = (p[1] - flat[1]) * flat[2];
    } else {
      const p = latLonToXyz(lat, lon), at = (i) => mvp[i] * p[0] + mvp[4 + i] * p[1] + mvp[8 + i] * p[2] + mvp[12 + i];
      if (p[0] * eye[0] + p[1] * eye[1] + p[2] * eye[2] < 1) return null;   // behind the limb
      nx = at(0) / at(3); ny = at(1) / at(3);
    }
    return [r.left + ((nx + 1) / 2) * r.width, r.top + ((1 - ny) / 2) * r.height];
  }

  // The part of the sphere on screen, with a margin: [x, y, z, cos(radius)], or null when that
  // is about a hemisphere or more. Particles are started there (particles.js, `near`).
  visibleCap() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, m = this.matrices(w / h), b = this.canvas.getBoundingClientRect();
    const at = (x, y) => this.pick(b.left + x, b.top + y, m.inv, m.eye);
    const mid = this.map ? inverse(this.map.x, this.map.y) : [this.lat, this.lon];
    if (!mid) return null;
    const c = latLonToXyz(...mid), limb = this.map ? Math.PI : Math.acos(1 / this.dist);
    let far = 0;
    for (const p of [at(0, 0), at(w, 0), at(0, h), at(w, h)]) {
      const q = p && latLonToXyz(...p);
      far = Math.max(far, q ? Math.acos(clamp(c[0] * q[0] + c[1] * q[1] + c[2] * q[2], -1, 1)) : limb);
    }
    far = Math.max(20 * D, far * 1.15 + 5 * D);      // never so small that trails cover the sea
    return far > 1.75 ? null : [...c, Math.cos(far)];
  }
}
