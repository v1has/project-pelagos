// One experiment with something adrift, from what was set to what can be said about it: the two crowds, when and where
// they touch land, how far they went. Arithmetic only; lesson-adrift.js draws it and asks for it.
import { drift, disc, crowd, THINGS, DOUBT, ASHORE, LEFT, AFLOAT } from "./drift-engine.js";
import { latLonToXyz } from "./geo.js";
import { distanceKm } from "./release.js";

export const HOURS = 72, SLICK_KM = 5;
// What a visitor can set. wind: null for the usual share of this thing, else a share 0..0.06.
export const PLAIN = { thing: "oil", wind: null, noWind: false, noCurrent: false, still: false };

// films: [currents, wind] around the place. how: as PLAIN, with t0 in hours. n: members of the best guess and of the doubt.
export function follow(at, films, how, shore, { n = [1200, 400], hours = HOURS, seed = 1 } = {}) {
  const [cur, wind] = films, what = THINGS[how.thing], o = { land: shore?.land ?? null, frozen: how.still, windage: how.thing === "oil" ? how.wind : null, seed }, wet = how.noCurrent ? null : cur, air = how.noWind ? null : wind;
  const go = (m, doubt) => { const [la, lo] = disc(...at, SLICK_KM, m); return drift(la, lo, how.t0, hours, wet, air, what, { ...o, doubt }); };
  const best = n[0] ? go(n[0], null) : null, doubt = n[1] ? go(n[1], DOUBT) : null;
  return new Outcome(at, how, hours, best, doubt, shore);
}

export class Outcome {
  constructor(at, how, hours, best, doubt, shore) {
    Object.assign(this, { at, how, hours, best, doubt, shore, held: new Map() }); const r = best || doubt; this.path = [];
    for (let h = 0; h <= hours; h++) { let x = 0, y = 0, z = 0, k = 0; for (let i = 0; i < r.n; i++) { if (r.fate[i] === LEFT && r.when[i] <= h) continue; const p = latLonToXyz(r.lat[h * r.n + i], r.lon[h * r.n + i]); x += p[0]; y += p[1]; z += p[2]; k++; } if (!k) break; const l = Math.hypot(x, y, z); this.path.push([(Math.asin(y / l) * 180) / Math.PI, (Math.atan2(-z, x) * 180) / Math.PI]); }
    this.moved = this.path.length ? distanceKm(...at, ...this.path.at(-1)) : 0;
    this.lost = r.fate.reduce((s, f) => s + (f === LEFT), 0) / r.n;
    if (doubt) this._land();
  }
  // Paths of the doubt that touch land: per coast cell, per region, and their number hour by hour.
  _land() {
    const d = this.doubt, N = this.hours * d.n, by = new Map(), cells = new Map(); this.count = new Float64Array(this.hours + 1); this.first = Infinity; let all = 0;
    for (let i = 0; i < d.n; i++) {
      if (d.fate[i] !== ASHORE) continue; const la = d.lat[N + i], lo = d.lon[N + i], h = d.when[i], id = this.shore.regionAt(la, lo), [r, c] = this.shore.cell(la, lo), k = r * this.shore.nlon + c; all++; this.first = Math.min(this.first, h); this.count[h]++;
      const q = by.get(id) || { id, name: this.shore.names[id] || "a coast without a name", n: 0, hours: [], lat: 0, lon: lo, dl: 0 }; q.n++; q.hours.push(h); q.lat += la; q.dl += ((lo - q.lon + 540) % 360) - 180; by.set(id, q);
      const e = cells.get(k) || { at: this.shore.middle(k), hours: [] }; e.hours.push(h); cells.set(k, e);
    }
    for (let h = 1; h <= this.hours; h++) this.count[h] += this.count[h - 1]; for (let h = 0; h <= this.hours; h++) this.count[h] /= d.n;
    this.ashore = all / d.n; this.cells = [...cells.values()]; for (const e of this.cells) e.hours.sort((a, b) => a - b);
    this.coasts = [...by.values()].map((q) => ({ ...q, share: q.n / d.n, first: Math.min(...q.hours), lat: q.lat / q.n, lon: q.lon + q.dl / q.n })).sort((a, b) => b.n - a.n);
  }
  // Outline of the area that holds 90 % of the doubt at hour h, worked out every three hours.
  outline(h) {
    const k = Math.min(this.hours, Math.max(3, 3 * Math.round(h / 3))); if (!this.doubt) return null;
    if (!this.held.has(k)) { const d = this.doubt, la = [], lo = []; for (let i = 0; i < d.n; i++) if (!(d.fate[i] === LEFT && d.when[i] <= k)) { la.push(d.lat[k * d.n + i]); lo.push(d.lon[k * d.n + i]); } this.held.set(k, crowd(la, lo)?.outline(0.9) || { lines: [], km2: 0 }); }
    return this.held.get(k);
  }
  middle(h) { const p = this.path; if (!p.length) return null; const k = Math.min(p.length - 1, Math.floor(h)), a = p[k], b = p[Math.min(p.length - 1, k + 1)], w = h - Math.floor(h); return [a[0] + (b[0] - a[0]) * w, a[1] + (((b[1] - a[1] + 540) % 360) - 180) * w]; }
  // Middle of the best guess that is still afloat at hour h, or null when hardly any is.
  afloat(h) { const r = this.best, k = Math.min(this.hours, Math.round(h)); let la = 0, lo = 0, n = 0, l0 = this.at[1]; for (let i = 0; i < r.n; i++) if (r.when[i] > k) { la += r.lat[k * r.n + i]; lo += ((r.lon[k * r.n + i] - l0 + 540) % 360) - 180; n++; } return n > 0.04 * r.n ? [la / n, l0 + lo / n] : null; }
  // For the specks: unit vectors hour by hour (Dye.show), and the share of the first radius.
  specks() { const r = this.best, pos = new Float32Array(3 * r.n * (this.hours + 1)), q = new Float32Array(r.n); for (let i = 0; i < r.n; i++) q[i] = Math.sqrt((i + 0.5) / r.n); for (let h = 0; h <= this.hours; h++) for (let i = 0; i < r.n; i++) if (!(r.fate[i] === LEFT && r.when[i] <= h)) pos.set(latLonToXyz(r.lat[h * r.n + i], r.lon[h * r.n + i]), 3 * (h * r.n + i)); return { pos, q, hours: this.hours, lat: this.at[0], lon: this.at[1], km: SLICK_KM * 4 }; }
}
export { AFLOAT, ASHORE, LEFT, THINGS };
