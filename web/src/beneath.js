// What is under the dye: the sea there is a hill, a hollow or a slope, and the water goes round it instead of down. Why?
// Hold the Earth still and see. The specks of the visitor's own dye are let go on the model's sea surface, which stands still,
// with three forces: the slope, the turning of the Earth and a little friction (balance.js, the same as in "Does water run
// downhill?"). A thought experiment: with the Earth at rest the hill itself could not stay. The page says so.
import { G, DRAG, coriolis, slopeAt } from "./balance.js";
import { EARTH_RADIUS_M, latLonToXyz, xyzToLatLon } from "./geo.js";
import { Dye } from "./dye.js";

const D = Math.PI / 180, M = D * EARTH_RADIUS_M, STEP = 0.24, REACH = 7, PACE = 8, TALL = 200000, LOW = 20000, SECONDS = 4.2;      // TALL: how many times too tall; SECONDS: the way there. PACE: hours of the experiment in one second
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// The slope of the sea around a place, once and for all, so that a thousand specks can ask for it in every frame.
export class Slopes {
  constructor(height, lat, lon, reach = REACH) {
    const wide = Math.min(40, reach / Math.max(0.3, Math.cos(lat * D))); Object.assign(this, { lat0: lat - reach, lon0: lon - wide, nr: Math.round((2 * reach) / STEP) + 1, nc: Math.round((2 * wide) / STEP) + 1 });
    this.x = new Float32Array(this.nr * this.nc).fill(NaN); this.y = this.x.slice();
    for (let r = 0; r < this.nr; r++) for (let c = 0; c < this.nc; c++) { const s = slopeAt(height, this.lat0 + r * STEP, this.lon0 + c * STEP); if (s) { this.x[r * this.nc + c] = s[0]; this.y[r * this.nc + c] = s[1]; } }
    this.out = [NaN, NaN];
  }
  at(lat, lon) {
    const r = (lat - this.lat0) / STEP, c = (((lon - this.lon0) % 360) + 360) % 360 / STEP, r0 = Math.floor(r), c0 = Math.floor(c), o = this.out; o[0] = o[1] = NaN; if (!(r0 >= 0 && c0 >= 0 && r0 < this.nr - 1 && c0 < this.nc - 1)) return o;
    const a = r - r0, b = c - c0, i = r0 * this.nc + c0, f = (v) => (v[i] * (1 - b) + v[i + 1] * b) * (1 - a) + (v[i + this.nc] * (1 - b) + v[i + this.nc + 1] * b) * a; o[0] = f(this.x); o[1] = f(this.y); return o;
  }
}

// Specks on that surface. spin: the turning of the Earth, 1 as it is, 0 at rest. Each step is solved exactly for a constant slope, as dropParcel of balance.js.
export class Specks {
  constructor(slopes, places) {
    const n = places.length; Object.assign(this, { slopes, n, lat: new Float64Array(n), lon: new Float64Array(n), u: new Float64Array(n), v: new Float64Array(n), live: new Uint8Array(n).fill(1) });
    places.forEach(([la, lo], i) => { this.lat[i] = la; this.lon[i] = lo; const w = this._steady(la, lo, 1); if (w) { this.u[i] = w[0]; this.v[i] = w[1]; } else this.live[i] = 0; });
  }
  _steady(la, lo, spin, drag = DRAG) { const s = this.slopes.at(la, lo); if (!Number.isFinite(s[0])) return null; const f = coriolis(la, spin), q = drag * drag + f * f, ax = -G * s[0], ay = -G * s[1]; return [(ax * drag + ay * f) / q, (ay * drag - ax * f) / q]; }
  step(hours, spin) {
    for (let left = hours; left > 1e-6; left -= 0.25) {
      const dt = Math.min(0.25, left) * 3600, k = Math.exp(-DRAG * dt);
      for (let i = 0; i < this.n; i++) {
        if (!this.live[i]) continue; const la = this.lat[i], w = this._steady(la, this.lon[i], spin); if (!w) { this.live[i] = 0; continue; }
        const f = coriolis(la, spin), c = Math.cos(f * dt), s = Math.sin(f * dt), du = this.u[i] - w[0], dv = this.v[i] - w[1], u = w[0] + k * (du * c + dv * s), v = w[1] + k * (dv * c - du * s);
        this.lat[i] = la + ((this.v[i] + v) / 2) * dt / M; this.lon[i] += ((this.u[i] + u) / 2) * dt / (M * Math.cos(la * D)); this.u[i] = u; this.v[i] = v;
      }
    }
  }
}

export class Beneath {
  constructor(core) { Object.assign(this, { core, spin: 1, held: false, hours: 0, on: false }); this.dye = new Dye(core.gl, { n: 8 }); }
  height = (lat, lon) => this.core.layers?.sample("height", lat, lon)?.[0] ?? NaN;
  // The height of the sea in the middle against the rim `km` away: metres. And the steepest way across: how much higher one side stands than the other.
  relief([lat, lon], km = 120) {
    const { core } = this, mean = (r, n) => { let s = 0, k = 0; for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n, v = this.height(...core.offset(lat, lon, r * Math.sin(a), r * Math.cos(a))); if (Number.isFinite(v)) { s += v; k++; } } return k > 0.7 * n ? s / k : NaN; };
    let across = 0; for (let a = 0; a < 180; a += 15) { const e = 80 * Math.sin(a * D), n = 80 * Math.cos(a * D), d = Math.abs(this.height(...core.offset(lat, lon, e, n)) - this.height(...core.offset(lat, lon, -e, -n))); if (d > across) across = d; }
    const inner = (this.height(lat, lon) + mean(30, 8)) / 2; return { over: inner - mean(km, 24), across };
  }
  // places: where the specks are now, [[lat, lon], ...]; mid: what one looks at. false if the heights did not come.
  async open(places, mid, km) {
    const { core } = this; core.loadLayers(["ground"]); await core.loadLayers(["height"]); if (!core.layers?.get("height")) return false;
    this.slopes = new Slopes(this.height, ...mid); this.from = places; this.mid = mid; this.again(); if (!this.specks.live.some(Boolean)) return false;
    this.was = { tall: core.S.tall.hills, trail: core.S.trail }; this.on = true; this.held = false; this.spin = 1;
    this.rise = core.still ? 1 : 0; core.S.tall.hills = this.rise ? TALL : LOW; core.setScene({ surface: "height", shape: "hills", current: true }, { fresh: true }); core.S.trail = 0.3; if (core.dye) core.dye.hidden = true;
    const n = this.specks.n; this.pos = new Float32Array(6 * n); this._place(); this.dye.show({ pos: this.pos, q: new Float32Array(n).map((_, i) => Math.sqrt((i + 0.5) / n)), hours: 1, lat: mid[0], lon: mid[1], space: clamp(km / 26, 2.4, 5) });
    core.setGuest({ tap: (ll, x, y) => core.tapped?.(ll, x, y) ?? false, frame: (dt) => this._frame(dt), draw: (view, scale, px) => this.dye.draw(view, 0, scale, px) });
    this.toward = this._from(mid); core.travel(mid, { look: { toward: this.toward, lean: 46, far: clamp(km / 900, core.mobile ? 0.3 : 0.2, 0.5), delay: 0.5, time: SECONDS }, seconds: SECONDS }); return true;
  }
  // From which side one looks: up the slope the dye lies on, so that it is turned towards the eye; not over land that would hide it, and rather with the north ahead, as on maps.
  _from([lat, lon]) {
    const { core } = this, at = (a, r) => this.height(...core.offset(lat, lon, r * Math.sin(a * D), r * Math.cos(a * D))); const mid = this.height(lat, lon); let x = 0, y = 0; for (let a = 0; a < 360; a += 15) for (const r of [60, 120]) { const v = at(a, r) - mid; if (Number.isFinite(v)) { x += v * Math.sin(a * D); y += v * Math.cos(a * D); } }
    const l = Math.hypot(x, y), up = Math.atan2(x, y) / D, steep = Math.min(1, l / 3); let best = 20, most = -9; for (let a = 0; a < 360; a += 20) {
      let land = 0; for (const b of [-35, 0, 35]) for (const r of [150, 280, 420]) land += !Number.isFinite(at(a + 180 + b, r)); const s = steep * Math.cos((a - up) * D) + 0.15 * Math.cos((a - (lat < 0 ? 200 : 20)) * D) - 0.45 * land / 9; if (s > most) { most = s; best = a; } }
    return best;
  }
  // On which side of the view there is more land, 1 right, -1 left: words stand well on it.
  landward([lat, lon], toward) { const { core } = this, n = (side) => { let k = 0; for (const b of [50, 80, 110]) for (const r of [200, 350, 500]) k += !Number.isFinite(this.height(...core.offset(lat, lon, r * Math.sin((toward + side * b) * D), r * Math.cos((toward + side * b) * D)))); return k; }; return n(1) >= n(-1) ? 1 : -1; }
  again() { this.specks = new Specks(this.slopes, this.from); this.hours = 0; }
  _place() { const { specks: s, pos } = this, n = s.n; for (let i = 0; i < n; i++) { const p = s.live[i] ? latLonToXyz(s.lat[i], s.lon[i]) : [0, 0, 0]; pos.set(p, 3 * i); pos.set(p, 3 * (n + i)); } }
  _frame(dt) {
    if (!this.on) return; dt = Math.min(dt, 0.1); if (this.rise < 1) { this.rise = Math.min(1, this.rise + dt / (SECONDS + 0.5)); const x = this.rise; this.core.S.tall.hills = LOW + (TALL - LOW) * x * x * (3 - 2 * x); }      // the sea rises while one leans over
    this.spin += ((this.held ? 0 : 1) - this.spin) * (1 - Math.exp(-dt * 7)); if (this.held && this.spin < 0.004) this.spin = 0;
    this.specks.step(PACE * dt, this.spin); this.hours += PACE * dt; this._place(); const gl = this.core.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.dye.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pos);
  }
  // How far down the hill the specks have come since they were let go, metres: the median.
  fallen() { const s = this.specks, d = []; this.from.forEach(([la, lo], i) => { if (!s.live[i]) return; const v = this.height(la, lo) - this.height(s.lat[i], s.lon[i]); if (Number.isFinite(v)) d.push(v); }); d.sort((a, b) => a - b); return d.length ? d[d.length >> 1] : NaN; }
  close() { if (!this.on) return; const { core } = this; this.on = false; this.dye.clear(); core.setGuest(null); core.S.tall.hills = this.was.tall; core.S.trail = this.was.trail; if (core.dye) core.dye.hidden = false; core.untilt(); }
}
// One speck in `stride`, drawn by lot (always the same lot): a regular pick out of the regular disc would show stripes that are not in the water.
export const placesOf = (run, hour, stride) => { const out = [], n = run.pos.length / 3 / (run.hours + 1); for (let i = 0, lot = 7; i < n; i++) { lot = (lot * 16807) % 2147483647; if (lot % stride) continue; const j = 3 * (n * hour + i), p = [run.pos[j], run.pos[j + 1], run.pos[j + 2]]; if (p[0] || p[1] || p[2]) out.push(xyzToLatLon(...p)); } return out; };
