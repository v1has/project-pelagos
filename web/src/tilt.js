// A slanting view: standing over a place and looking across it, as one looks over a landscape. From
// straight above, hills of the sea are only shading; from the side they are hills. The camera
// takes this as its pose (camera.js), so drags and pinches still work: they walk around the place.
import { latLonToXyz, tangents } from "./geo.js";

const D = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Tilt {
  // toward: compass direction one looks, degrees. lean: degrees from straight down. far: distance, globe radii.
  // lift(): how far the surface is raised at the place.
  constructor(cam, lat, lon, { toward = 60, lean = 52, far = 0.5, lift = () => 0 } = {}) {
    Object.assign(this, { cam, lat, lon, toward, lean, far, lift, x: 0, goal: 1 });
    this.pose = { eye: [0, 0, 0], target: [0, 0, 0], up: [0, 1, 0], mix: 0, cap: null,
      turn: (dx, dy) => { this.toward -= dx * 0.25; this.lean = clamp(this.lean + dy * 0.2, 8, 74); }, zoom: (k) => { this.far = clamp(this.far * k, 0.12, 1.6); } };
    cam.pose = this.pose;
  }
  leave() { this.goal = 0; }
  get done() { return this.goal === 0 && this.x <= 0; }
  update(dt, still) {
    this.x = still ? this.goal : clamp(this.x + Math.sign(this.goal - this.x) * Math.min(Math.abs(this.goal - this.x), dt / 1.8), 0, 1);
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
