// Orbit camera around the globe: drag to rotate, wheel/pinch to zoom, inertia, idle auto-rotate.
import { perspective, lookAt, multiply, invert } from "./mat4.js";
import { latLonToXyz, xyzToLatLon } from "./geo.js";

const FOV = (30 * Math.PI) / 180;

export class Camera {
  constructor(canvas) {
    this.canvas = canvas;
    this.lat = 28; this.lon = -40; this.dist = this.fitDistance(0.82);
    this.vLat = 0; this.vLon = 0;
    this.autoRotate = true; this.autoSpeed = 2.0;   // degrees per second
    this.lastInput = -1e9;
    this.lastMove = -1e9;
    this.held = false;   // a pointer is down: the globe follows it, nothing else moves it
    this.fly = null;
    this._bind();
  }

  _bind() {
    const c = this.canvas, ptrs = new Map();
    let pinch0 = 0, dist0 = 0;
    c.addEventListener("pointerdown", (e) => {
      try { c.setPointerCapture(e.pointerId); } catch { /* synthetic or already released */ }
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      this.held = true; this.vLon = 0; this.vLat = 0;
      this.downAt = [e.clientX, e.clientY]; this.moved = 0;
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); dist0 = this.dist;
      }
      this._touch();
    });
    c.addEventListener("pointermove", (e) => {
      if (!ptrs.has(e.pointerId)) return;
      const prev = ptrs.get(e.pointerId);
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch0 > 0) this.dist = Math.min(12, Math.max(1.35, dist0 * pinch0 / d));
        return;
      }
      const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
      this.moved += Math.abs(dx) + Math.abs(dy);
      const k = (0.18 * (this.dist - 1)) / Math.max(1, c.clientHeight / 700);
      this.vLon = -dx * k; this.vLat = dy * k;
      this.lon -= dx * k; this.lat = Math.max(-85, Math.min(85, this.lat + dy * k));
      this.lastMove = performance.now();
      this._touch();
    });
    const up = (e) => {
      if (!ptrs.delete(e.pointerId)) return;
      pinch0 = 0;
      this.held = ptrs.size > 0;
      // Fling only if the pointer was still moving at release; a pause means "stop here".
      if (performance.now() - this.lastMove > 80) { this.vLon = 0; this.vLat = 0; }
      this._touch();
    };
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    c.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.dist = Math.min(12, Math.max(1.35, 1 + (this.dist - 1) * Math.exp(e.deltaY * 0.0012)));
      this._touch();
    }, { passive: false });
  }

  // Distance at which the globe fills `fill` of the smaller viewport dimension.
  fitDistance(fill) {
    const aspect = (this.canvas.clientWidth || 1) / (this.canvas.clientHeight || 1);
    const half = Math.atan(Math.tan(FOV / 2) * Math.min(1, aspect));
    return 1 / Math.sin(half * fill);
  }

  _touch() { this.lastInput = performance.now(); this.fly = null; }

  flyTo(lat, lon, dist = this.dist, seconds = 1.2) {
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
    if (this.held) return;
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
    const mvp = multiply(proj, view);
    return { eye, mvp, inv: invert(mvp), flat: null };
  }

  // Screen point (CSS px) -> [lat, lon] on the unit sphere, or null.
  pick(x, y, inv, eye) {
    const r = this.canvas.getBoundingClientRect();
    const nx = (2 * (x - r.left)) / r.width - 1, ny = 1 - (2 * (y - r.top)) / r.height;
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
}
