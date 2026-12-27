// What the drift engine needs from the fields of the page: currents and wind around one place, for the days asked
// for, cut out of the streamed files. The currents are the full 0.24 degrees, the very files the dye is carried by, so that
// what differs between dye and oil is the wind and not the sea (until December 2026 it was 0.48: up to 20 km apart). On
// drifting buoys neither was better (docs/experiments/adrift-results.md). Files once fetched are kept for as long as their
// days are in use, so that a new place or another assumption costs no network; around one place only a belt of them.
import { Film, fill } from "./drift-engine.js";

const REACH = 8, BELT = 14;                                                  // degrees of latitude to each side: 890 km; kept: 1560 km
// The rows and columns of a grid around a place, reach degrees of latitude to each side and as far to east and west.
function around(g, lat, lon, reach) {
  const wide = Math.min(170, reach / Math.max(0.12, Math.cos((lat * Math.PI) / 180))), r0 = Math.max(0, Math.floor((lat - reach - g.lat0) / g.dlat)), r1 = Math.min(g.nlat - 1, Math.ceil((lat + reach - g.lat0) / g.dlat)), c0 = Math.floor((lon - wide - g.lon0) / g.dlon), nlon = Math.min(g.nlon, Math.ceil((2 * wide) / g.dlon) + 2), nlat = r1 - r0 + 1;
  return { r0, c0, nlat, nlon, grid: { lat0: g.lat0 + r0 * g.dlat, dlat: g.dlat, nlat, lon0: g.lon0 + c0 * g.dlon, dlon: g.dlon, nlon } };
}
// Those cells of one step in m/s; d begins at row `from`. filled: the sea's edge carried three cells on, for the last way to the coast.
function cut(s, d, from, { r0, c0, nlat, nlon }, filled) {
  const g = s.native.grid, { scale, missing } = s.entry, off = s.entry.offset || 0, u = new Float64Array(nlat * nlon), v = new Float64Array(nlat * nlon);
  for (let r = 0; r < nlat; r++) for (let c = 0; c < nlon; c++) { const i = 2 * ((r0 - from + r) * g.nlon + ((((c0 + c) % g.nlon) + g.nlon) % g.nlon)), x = d[i], y = d[i + 1], j = r * nlon + c; u[j] = x === missing ? NaN : x * scale + off; v[j] = y === missing ? NaN : y * scale + off; }
  if (filled) fill(u, v, nlat, nlon, 3); return { u, v };
}
// The field of the dye near a coast. The model has no water in the last 10 to 25 km before most coasts; there the dye is carried by
// the same continuation as all that floats, or the difference between the two would be one of data and not of wind.
export function toTheCoast(sf, lat, lon, source) {
  const box = around(sf.native.grid, lat, lon, REACH), had = new Map();
  const film = (d) => { let f = had.get(d); if (!f) { if (had.size > 2) had.clear(); const { u, v } = cut(sf, d, 0, box, true); had.set(d, (f = new Film([0], box.grid, [u], [v]))); } return f; };
  return { times: sf.times, async slices(i0, i1) {
    const s = await source.slices(i0, i1), [a, b] = (await sf.ensureNative([i0, i1])).map(film);
    return (la, lo, w) => { const x = s(la, lo, w); if (Number.isFinite(x[0])) return x; if (w <= 0) return a.near(la, lo); const q = b.near(la, lo); if (w >= 1) return q; const p = a.near(la, lo); return [p[0] * (1 - w) + q[0] * w, p[1] * (1 - w) + q[1] * w]; };
  } };
}
export class Forcing {
  constructor(ocean, wind) {
    this.sets = [ocean, wind].map((s) => s && { s, level: s.native, kept: new Map() });
  }
  get last() { return Math.min(...this.sets.filter(Boolean).map((x) => x.s.times.at(-1))); }
  get first() { return Math.max(...this.sets.filter(Boolean).map((x) => x.s.times[0])); }
  _steps(set, t0, t1) { const T = set.s.times; let a = 0, b = T.length - 1; while (a < T.length - 1 && T[a + 1] <= t0) a++; while (b > 0 && T[b - 1] >= t1) b--; return [a, b]; }
  // Fetch the days from t0 to t1. onPart(share) while it goes on. A step that fails is asked for once more.
  // at: [lat, lon] if only one place matters; then a belt of latitude around it is kept, a fifth of the memory.
  async load(t0, t1, onPart = () => {}, at = null) {
    const jobs = []; let done = 0;
    for (const set of this.sets) {
      if (!set) continue; const { s, level, kept } = set, g = level.grid, [a, b] = this._steps(set, t0, t1); for (const k of [...kept.keys()]) if (k < a - 4 || k > b + 4) kept.delete(k);
      const row = (la) => Math.min(g.nlat, Math.max(0, Math.round((la - g.lat0) / g.dlat))), need = at ? [row(at[0] - REACH - 1), row(at[0] + REACH + 1)] : [0, g.nlat], keep = at ? [row(at[0] - BELT), row(at[0] + BELT)] : [0, g.nlat];
      for (let k = a; k <= b; k++) {
        const old = kept.get(k); if (!old || old.r0 > need[0] || old.r1 < need[1]) {
          const get = async () => s.cpu.get(s.key(level, k)) || s.provider.load(level, k), one = { r0: keep[0], r1: keep[1], d: null };
          one.p = get().catch((e) => { if (e.transient === false) throw e; return get(); }).then((d) => { one.d = at ? d.slice(2 * g.nlon * one.r0, 2 * g.nlon * one.r1) : d; }); one.p.catch(() => { if (kept.get(k) === one) kept.delete(k); }); kept.set(k, one);
        }
        jobs.push(kept.get(k).p);
      }
    }
    await Promise.all(jobs.map((p) => p.then(() => onPart(++done / jobs.length))));
  }
  // Films [currents, wind] of what has been loaded, around a place.
  films(lat, lon, t0, t1, reach = REACH) {
    return this.sets.map((set, which) => {
      if (!set) return null; const g = set.level.grid, [a, b] = this._steps(set, t0, t1), box = around(g, lat, lon, reach), hours = [], U = [], V = []; if (box.nlat < 2) return null;
      for (let k = a; k <= b; k++) {
        const one = set.kept.get(k); if (!one?.d || one.r0 > box.r0 || one.r1 < box.r0 + box.nlat) throw new Error("not loaded");
        const { u, v } = cut(set.s, one.d, one.r0, box, which === 0); hours.push(set.s.times[k]); U.push(u); V.push(v);
      }
      return new Film(hours, box.grid, U, V);
    });
  }
}
