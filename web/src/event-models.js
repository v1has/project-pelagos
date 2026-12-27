// Models that can be run in the page for an event, by the name an event gives them ("engine"). Each takes the case, what the
// visitor has changed, and returns specks for the globe. Another sort of event brings its own; none is asked to do what it was
// not made for. What cannot run here comes ready computed as a layer of kind "paths" (PyGNOME, OpenOil).
import { drift, disc, uniform, THINGS, ASHORE, LEFT, DEG_M } from "./drift-engine.js";
import { latLonToXyz } from "./geo.js";

const D = Math.PI / 180, STEP = 0.05;
export const evenOdd = (rings, la, lo) => { let on = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][0] > la !== r[j][0] > la && lo < ((r[j][1] - r[i][1]) * (la - r[i][0])) / (r[j][0] - r[i][0]) + r[i][1]) on = !on; return on; };
// n places spread evenly over an outline: cells of 0.05 degrees whose middle lies in it, by their area.
export function scatter(rings, n) {
  let a = 90, b = -90, c = 360, d = -360; for (const r of rings) for (const [la, lo] of r) { a = Math.min(a, la); b = Math.max(b, la); c = Math.min(c, lo); d = Math.max(d, lo); }
  const at = [], sum = []; let s = 0; for (let la = (Math.floor(a / STEP) + 0.5) * STEP; la < b; la += STEP) for (let lo = (Math.floor(c / STEP) + 0.5) * STEP; lo < d; lo += STEP) if (evenOdd(rings, la, lo)) { at.push([la, lo]); sum.push((s += ((STEP * DEG_M) / 1000) ** 2 * Math.cos(la * D))); }
  const la = new Float64Array(n), lo = new Float64Array(n); let k = 0; if (!at.length) return [la.fill(NaN), lo.fill(NaN)]; for (let i = 0; i < n; i++) { const want = ((i + 0.5) / n) * s; while (k < at.length - 1 && sum[k] < want) k++; la[i] = at[k][0] + STEP * (uniform(5, i, 0, 0) - 0.5); lo[i] = at[k][1] + STEP * (uniform(5, i, 0, 1) - 0.5); } return [la, lo];
}
export const ENGINES = {
  // Oil on the surface: the drift engine of the page. begin: rings of an outline, or {at, km} for a patch of one's own.
  // from: the place it comes out of; goes on leaking for the three days, three tenths of the first patch (check_drift_oil.py).
  drift({ begin, from, t0, hours, current, wind, land, share = 0.03, noWind = false, noCurrent = false, n = 3000 }) {
    const own = !Array.isArray(begin), m = own || !from ? 0 : Math.round(0.3 * n), [a, b] = own ? disc(...begin.at, begin.km, n) : scatter(begin, n), la = new Float64Array(n + m), lo = new Float64Array(n + m), delay = new Float64Array(n + m); la.set(a); lo.set(b); if (m) { la.fill(from.lat, n); lo.fill(from.lon, n); } for (let i = 0; i < m; i++) delay[n + i] = (hours * (i + 0.5)) / m;
    const r = drift(la, lo, t0, hours, noCurrent ? null : current, noWind ? null : wind, THINGS.oil, { windage: share, land, delay, seed: 5 }), N = n + m, pos = new Float32Array(3 * N * (hours + 1)); let ashore = 0;
    for (let h = 0; h <= hours; h++) for (let i = 0; i < N; i++) if (delay[i] <= h && !(r.fate[i] === LEFT && r.when[i] <= h)) pos.set(latLonToXyz(r.lat[h * N + i], r.lon[h * N + i]), 3 * (h * N + i)); for (let i = 0; i < N; i++) if (r.fate[i] === ASHORE && r.when[i] > delay[i]) ashore++;
    return { pos, q: new Float32Array(N).fill(0.7), hours, r, ashore: ashore / N };
  },
};
// Specks of a ready computed layer, hour by hour between its steps.
export function specksOf(y, hours) {
  const { n } = y, pos = new Float32Array(3 * n * (hours + 1));
  for (let h = 0; h <= hours; h++) { const k = Math.min(y.steps - 1, Math.floor(h / y.step_h)), w = h / y.step_h - k; for (let i = 0; i < n; i++) { const a = y.at(k, i), b = w > 0 ? y.at(Math.min(y.steps - 1, k + 1), i) : a; if (a && b) pos.set(latLonToXyz(a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w), 3 * (h * n + i)); } }
  return { pos, q: new Float32Array(n).fill(0.7), hours };
}
