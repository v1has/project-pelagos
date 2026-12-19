// A slanting view: standing over a place and looking across it, as one looks over a landscape. From
// straight above, hills of the sea are only shading; from the side they are hills. The camera
// takes this as its pose (camera.js), so drags and pinches still work: they walk around the place.
import { latLonToXyz, tangents } from "./geo.js";

const D = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Tilt {
  // toward: compass direction one looks, degrees. lean: degrees from straight down. far: distance, globe radii.
  // lift(): how far the surface is raised at the place. delay, time: seconds until it begins, and takes.
  // yields: given up when the visitor takes the globe before the view has arrived. drift: degrees per
  // second the view goes on turning until it is touched.
  constructor(cam, lat, lon, { toward = 60, lean = 52, far = 0.5, lift = () => 0, delay = 0, time = 1.8, yields = false, drift = 0 } = {}) {
    Object.assign(this, { cam, lat, lon, toward, lean, far, lift, delay, time, yields, drift, hands: cam.hands, x: 0, goal: 1 });
    this.pose = { eye: [0, 0, 0], target: [0, 0, 0], up: [0, 1, 0], mix: 0, cap: null,
      turn: (dx, dy) => { this.toward -= dx * 0.25; this.lean = clamp(this.lean + dy * 0.2, 8, 74); }, zoom: (k) => { this.far = clamp(this.far * k, 0.12, 1.6); } };
    if (!delay) cam.pose = this.pose;
  }
  leave() { this.goal = 0; this.time = 1.1; }
  get done() { return this.goal === 0 && this.x <= 0; }
  update(dt, still) {
    const touched = this.cam.hands !== this.hands;
    if (this.delay > 0) {
      if (touched || this.goal === 0) { this.delay = this.goal = this.x = 0; return; }
      this.delay = still ? 0 : this.delay - dt;
      if (this.delay > 0) return;
      this.cam.pose = this.pose;
    }
    if (this.yields && touched && this.goal === 1 && this.x < 0.98) this.leave();
    if (this.drift && !touched && !still && this.x >= 1) { this.slow = Math.min(1, (this.slow || 0) + dt / 2); this.toward += this.drift * this.slow * dt; }
    this.x = still ? this.goal : clamp(this.x + Math.sign(this.goal - this.x) * Math.min(Math.abs(this.goal - this.x), dt / this.time), 0, 1);
    const n = latLonToXyz(this.lat, this.lon), [e, no] = tangents(n), a = this.toward * D, b = this.lean * D, p = this.pose;
    const ahead = n.map((_, i) => Math.sin(a) * e[i] + Math.cos(a) * no[i]);
    p.target = n.map((v) => v * (1 + this.lift()));
    p.eye = p.target.map((v, i) => v + this.far * (Math.cos(b) * n[i] - Math.sin(b) * ahead[i]));
    p.up = n.map((v, i) => v * Math.sin(b) + ahead[i] * Math.cos(b));
    p.mix = this.x * this.x * (3 - 2 * this.x);
    p.cap = [...n, Math.cos(Math.min(1.2, 1.3 * this.far))];       // where particles are worth drawing
    if (this.done && this.cam.pose === p) this.cam.pose = null;
  }
}
