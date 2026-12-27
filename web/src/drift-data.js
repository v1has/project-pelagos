// What the drift engine needs from the fields of the page: currents and wind around one place, for the days asked
// for, cut out of the streamed files. The currents are taken at 0.48 degrees: on drifting buoys that was no worse than
// the full 0.24, for a quarter of the bytes (docs/experiments/adrift-results.md). Files once fetched are kept for as
// long as their days are in use, so that a new place or another assumption costs no network at all.
import { Film, fill } from "./drift-engine.js";

const REACH = 8;                                                             // degrees of latitude to each side: 890 km
export class Forcing {
  constructor(ocean, wind) {
    this.sets = [ocean, wind].map((s) => s && { s, level: s.levels.find((l) => l.factor === 2) || s.native, kept: new Map() });
    this.sets[1] && (this.sets[1].level = this.sets[1].s.native);
  }
  get last() { return Math.min(...this.sets.filter(Boolean).map((x) => x.s.times.at(-1))); }
  get first() { return Math.max(...this.sets.filter(Boolean).map((x) => x.s.times[0])); }
  _steps(set, t0, t1) { const T = set.s.times; let a = 0, b = T.length - 1; while (a < T.length - 1 && T[a + 1] <= t0) a++; while (b > 0 && T[b - 1] >= t1) b--; return [a, b]; }
  // Fetch the days from t0 to t1. onPart(share) while it goes on. A step that fails is asked for once more.
  async load(t0, t1, onPart = () => {}) {
    const jobs = []; let done = 0;
    for (const set of this.sets) { if (!set) continue; const [a, b] = this._steps(set, t0, t1); for (const k of [...set.kept.keys()]) if (k < a - 4 || k > b + 4) set.kept.delete(k);
      for (let k = a; k <= b; k++) { if (!set.kept.has(k)) { const get = () => { const had = set.s.cpu.get(set.s.key(set.level, k)); return had ? Promise.resolve(had) : set.s.provider.load(set.level, k); }; const p = get().catch((e) => { if (e.transient === false) throw e; return get(); }); p.catch(() => set.kept.delete(k)); set.kept.set(k, p); } jobs.push(set.kept.get(k)); } }
    await Promise.all(jobs.map((p) => Promise.resolve(p).then(() => onPart(++done / jobs.length)))); for (const set of this.sets) if (set) for (const [k, p] of set.kept) if (p.then) set.kept.set(k, await p);
  }
  // Films [currents, wind] of what has been loaded, around a place.
  films(lat, lon, t0, t1, reach = REACH) {
    return this.sets.map((set, which) => {
      if (!set) return null; const g = set.level.grid, [a, b] = this._steps(set, t0, t1), { scale, missing } = set.s.entry, off = set.s.entry.offset || 0, wide = Math.min(170, reach / Math.max(0.12, Math.cos((lat * Math.PI) / 180)));
      const r0 = Math.max(0, Math.floor((lat - reach - g.lat0) / g.dlat)), r1 = Math.min(g.nlat - 1, Math.ceil((lat + reach - g.lat0) / g.dlat)), c0 = Math.floor((lon - wide - g.lon0) / g.dlon), nlon = Math.min(g.nlon, Math.ceil((2 * wide) / g.dlon) + 2), nlat = r1 - r0 + 1, hours = [], U = [], V = [];
      if (nlat < 2) return null;
      for (let k = a; k <= b; k++) {
        const d = set.kept.get(k); if (!d || d.then) throw new Error("not loaded"); const u = new Float64Array(nlat * nlon), v = new Float64Array(nlat * nlon);
        for (let r = 0; r < nlat; r++) for (let c = 0; c < nlon; c++) { const i = 2 * ((r0 + r) * g.nlon + ((((c0 + c) % g.nlon) + g.nlon) % g.nlon)), x = d[i], y = d[i + 1], j = r * nlon + c; u[j] = x === missing ? NaN : x * scale + off; v[j] = y === missing ? NaN : y * scale + off; }
        if (which === 0) fill(u, v, nlat, nlon, 3); hours.push(set.s.times[k]); U.push(u); V.push(v);
      }
      return new Film(hours, { lat0: g.lat0 + r0 * g.dlat, dlat: g.dlat, nlat, lon0: g.lon0 + c0 * g.dlon, dlon: g.dlon, nlon }, U, V);
    });
  }
}
