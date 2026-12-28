// Where things that float at the surface go: oil, a person, a raft, a buoy. The same scheme, number by
// number, as pelagos/drift.py, which says what is modelled and what is not; checked against its fixtures.
//
//     dx/dt = u + a |W| along the wind + c |W| across it + u'     and a random walk
//
// Two crowds are followed: the best guess (u' = 0) and the doubt (u' a random flight). No DOM, no network.
import { EARTH_RADIUS_M } from "./geo.js";

const D = Math.PI / 180;
export const DEG_M = D * EARTH_RADIUS_M, AFLOAT = 0, ASHORE = 1, LEFT = 2;

// ------------------------------------------------------------------ noise: a hash, not a stream
function mix(h) { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return h ^ (h >>> 16); }
export function uniform(seed, i, k, c) {
  const h = mix((Math.imul(i, 0x9e3779b1) + seed) | 0);
  return ((mix(h ^ ((Math.imul(k, 0x85ebca77) + Math.imul(c, 0xc2b2ae3d)) | 0)) >>> 0) + 0.5) / 4294967296;
}
const Z = [0, 0];
function normals(seed, i, k, c) { const r = Math.sqrt(-2 * Math.log(uniform(seed, i, k, 2 * c))), a = 2 * Math.PI * uniform(seed, i, k, 2 * c + 1); Z[0] = r * Math.cos(a); Z[1] = r * Math.sin(a); return Z; }

// ------------------------------------------------------------------ fields
// Carry the values at the edge of the data `cells` cells further, each the mean of its known neighbours.
export function fill(u, v, nlat, nlon, cells = 3) {
  for (let pass = 0; pass < cells; pass++) {
    const add = [];
    for (let r = 0; r < nlat; r++) for (let c = 0; c < nlon; c++) {
      const i = r * nlon + c; if (u[i] === u[i] && v[i] === v[i]) continue;
      let n = 0, a = 0, b = 0;
      for (let dr = -1; dr < 2; dr++) for (let dc = -1; dc < 2; dc++) {
        const y = r + dr, x = c + dc, j = y * nlon + x; if (y < 0 || x < 0 || y >= nlat || x >= nlon || !(u[j] === u[j] && v[j] === v[j])) continue;
        n++; a += u[j]; b += v[j];
      }
      if (n) add.push([i, a / n, b / n]);
    }
    if (!add.length) return;
    for (const [i, a, b] of add) { u[i] = a; v[i] = b; }
  }
}
// A vector field in time on a regular grid that does not wrap: hours increasing, u and v one array per hour.
function column(g, lon) {
  const span = 360 / g.dlon;
  const c = ((((lon - g.lon0) % 360) + 360) % 360) / g.dlon;
  if (Math.abs(g.nlon - span) < 1e-6) return c % g.nlon;
  if (c > span - 1e-6) return 0;
  return c <= g.nlon - 1 + 1e-6 ? Math.min(c, g.nlon - 1) : NaN;
}
export class Film {
  constructor(hours, grid, u, v) { Object.assign(this, { hours, grid, u, v, held: new Map() }); }
  // The field at hour t, blended once for all particles.
  at(t) {
    const h = this.hours; t = Math.min(Math.max(t, h[0]), h.at(-1));
    const had = this.held.get(t); if (had) return had;
    let i1 = 0; while (i1 < h.length && h[i1] <= t) i1++; i1 = Math.min(h.length - 1, i1);
    const i0 = Math.max(0, i1 - 1), w = i1 === i0 ? 0 : (t - h[i0]) / (h[i1] - h[i0]);
    const one = (f) => { if (w === 0) return f[i0]; const a = f[i0], b = f[i1], o = new Float64Array(a.length); for (let i = 0; i < o.length; i++) o[i] = a[i] * (1 - w) + b[i] * w; return o; };
    const got = { u: one(this.u), v: one(this.v) };
    if (this.held.size * got.u.length > 1.6e6) this.held.clear(); this.held.set(t, got); return got;
  }
  near(lat, lon) { return [...sample(this.grid, { u: this.u[0], v: this.v[0] }, lat, lon)]; }      // the first hour, at a place
  covers(lat, lon) { const g = this.grid, r = (lat - g.lat0) / g.dlat, c = column(g, lon); return r >= -1e-6 && r <= g.nlat - 1 + 1e-6 && Number.isFinite(c); }
}
const V = [0, 0];
function sample(g, f, lat, lon) {
  const row = (lat - g.lat0) / g.dlat, c = column(g, lon);
  if (!(row >= -1e-6 && row <= g.nlat - 1 + 1e-6 && Number.isFinite(c))) { V[0] = V[1] = NaN; return V; }
  const r = Math.max(0, Math.min(g.nlat - 1, row)), r0 = Math.min(Math.floor(r), g.nlat - 2);
  const c0 = Math.abs(g.nlon * g.dlon - 360) < 1e-6 ? Math.floor(c) : Math.min(Math.floor(c), g.nlon - 2), c1 = (c0 + 1) % g.nlon, fr = r - r0, fc = c - c0;
  const base = r0 * g.nlon, i = base + c0, j = base + c1, n = g.nlon;
  const {u, v} = f;
  V[0] = (u[i]*(1-fc) + u[j]*fc)*(1-fr) + (u[i+n]*(1-fc) + u[j+n]*fc)*fr;
  V[1] = (v[i]*(1-fc) + v[j]*fc)*(1-fr) + (v[i+n]*(1-fc) + v[j+n]*fc)*fr;
  return V;
}

// ------------------------------------------------------------------ what floats (pelagos/drift.py: THINGS)
const thing = (o) => ({ along: [0, 0], across: 0, drift: [0, 0], scatter: [0, 0], walk: 10, ...o });
export const THINGS = {
  oil: thing({ along: [0.01, 0.04] }),
  buoy: thing({ along: [0.01, 0.01], walk: 0 }),
  person: thing({ along: [0.0096, 0.0096], across: 0.0054, scatter: [0.12, 0.094] }),
  raft: thing({ along: [0.0375, 0.0375], across: 0.0078, drift: [-0.023, -0.036], scatter: [0.044, 0.036] }),
};
// Spread of the unknown velocity, fitted on drifting buoys of January 2022: docs/experiments/adrift-results.md.
export const DOUBT = { still: 0.1, share: 0.45, memory: 24 };

const wrap = (l) => ((((l + 540) % 360) + 360) % 360) - 180;
// The first place on land on the way from one place to the next, or null. land.step: the size of its cells in degrees; the way
// is looked at that finely, so that nothing hops over a narrow island within the hour. Without it only the end counts.
export function ashore(land, la0, lo0, la1, lo1) {
  const dla = la1 - la0, dlo = ((((lo1 - lo0 + 540) % 360) + 360) % 360) - 180, n = land.step ? Math.max(1, Math.ceil(Math.max(Math.abs(dla), Math.abs(dlo)) / land.step)) : 1;
  for (let j = 1; j < n; j++) { const la = la0 + (dla * j) / n, lo = wrap(lo0 + (dlo * j) / n); if (land(la, lo)) return [la, lo]; }
  return land(la1, lo1) ? [la1, lo1] : null;
}

// Follow particles for `hours` hours from t0. wind may be null, current too. Returns {n, hours, lat, lon, fate, when}:
// lat and lon hold one row of n per hour; the last place is kept once a particle is ashore or lost.
export function drift(lat0, lon0, t0, hours, current, wind, what, { doubt = null, land = null, frozen = false, delay = null, seed = 1, windage = null, back = false } = {}) {
  const n = lat0.length, dt = 3600, sign = back ? -1 : 1, lat = Float64Array.from(lat0), lon = Float64Array.from(lon0), outLat = new Float64Array(n * (hours + 1)), outLon = new Float64Array(n * (hours + 1));
  const fate = new Uint8Array(n), when = new Float64Array(n).fill(Infinity), [lo, hi] = windage === null ? what.along : [windage, windage], walk = Math.sqrt(2 * what.walk * dt);
  const along = new Float64Array(n), along0 = new Float64Array(n), across = new Float64Array(n), across0 = new Float64Array(n), zu = new Float64Array(n), zv = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    normals(seed, i, 0, 0); zu[i] = Z[0]; zv[i] = Z[1];
    along[i] = lo + (hi - lo) * uniform(seed, i, 0, 2); const side = uniform(seed, i, 0, 3) < 0.5 ? -1 : 1; normals(seed, i, 0, 2);
    along0[i] = what.drift[0] + what.scatter[0] * Z[0]; across[i] = side * what.across; across0[i] = side * what.drift[1] + what.scatter[1] * Z[1];
  }
  const leeway = !!wind && (lo !== 0 || hi !== 0 || what.across !== 0 || what.drift.some(Boolean) || what.scatter.some(Boolean)), keep = doubt ? Math.exp(-1 / doubt.memory) : 0, rest = Math.sqrt(1 - keep * keep);
  let cf = null, wf = null; const at = (t) => { t = frozen ? t0 : t; cf = current && current.at(t); wf = leeway ? wind.at(t) : null; };
  const amplitude = doubt ? new Float64Array(n).fill(NaN) : null;
  let U = 0, W = 0;
  const velocity = (i, la, lo_, releasing = false) => {
    let u = 0, v = 0; if (cf) { sample(current.grid, cf, la, lo_); u = V[0]; v = V[1]; }
    if (doubt && releasing && Number.isNaN(amplitude[i])) amplitude[i] = Math.hypot(doubt.still, doubt.share * Math.hypot(u, v));
    if (wf) { sample(wind.grid, wf, la, lo_); const s = Math.hypot(V[0], V[1]), q = s > 1e-6 ? 1 / s : 0, fade = Math.min(1, s), d = along[i] * s + along0[i] * fade, x = across[i] * s + across0[i] * fade; u += (d * V[0] - x * V[1]) * q; v += (d * V[1] + x * V[0]) * q; }
    if (doubt && Number.isFinite(amplitude[i])) { const k = amplitude[i]; u += k * zu[i]; v += k * zv[i]; }
    U = u; W = v;
  };
  at(t0);
  for (let i = 0; i < n; i++) { if (land && land(lat[i], lon[i])) { fate[i] = ASHORE; when[i] = 0; continue; } velocity(i, lat[i], lon[i]); if (!Number.isFinite(U)) { fate[i] = LEFT; when[i] = 0; } }
  outLat.set(lat); outLon.set(lon);
  const mLat = new Float64Array(n), mLon = new Float64Array(n), half = (sign * dt) / 2;
  for (let k = 1; k <= hours; k++) {
    const t = t0 + sign * (k - 1); at(t);
    for (let i = 0; i < n; i++) { if (fate[i] || (delay && delay[i] > k - 1 + 1e-9)) continue; velocity(i, lat[i], lon[i], true); mLat[i] = lat[i] + (W * half) / DEG_M; mLon[i] = lon[i] + (U * half) / (DEG_M * Math.cos(lat[i] * D)); }
    at(t + sign * 0.5);
    for (let i = 0; i < n; i++) {
      if (!fate[i] && !(delay && delay[i] > k - 1 + 1e-9)) {
        velocity(i, mLat[i], mLon[i]); normals(seed, i, k, 1);
        const la = lat[i] + (sign * W * dt + walk * Z[1]) / DEG_M, l = lon[i] + (sign * U * dt + walk * Z[0]) / (DEG_M * Math.cos(0.5 * (lat[i] + la) * D));
        if (!(Number.isFinite(la) && Number.isFinite(l) && Math.abs(la) < 88)) { fate[i] = LEFT; when[i] = k; }
        else { const to = wrap(l), hit = land && ashore(land, lat[i], lon[i], la, to); if (hit) { fate[i] = ASHORE; when[i] = k; } lat[i] = hit ? hit[0] : la; lon[i] = hit ? hit[1] : to; }
      }
      if (doubt) { normals(seed, i, k, 0); zu[i] = keep * zu[i] + rest * Z[0]; zv[i] = keep * zv[i] + rest * Z[1]; }
    }
    outLat.set(lat, n * k); outLon.set(lon, n * k);
  }
  return { n, hours, lat: outLat, lon: outLon, fate, when };
}

// n places spread evenly over a disc of radius km (a sunflower).
export function disc(lat, lon, km, n) {
  const la = new Float64Array(n), lo = new Float64Array(n);
  for (let i = 0; i < n; i++) { const r = Math.sqrt((i + 0.5) / n) * km * 1000, b = i * Math.PI * (3 - Math.sqrt(5)); la[i] = lat + (r * Math.cos(b)) / DEG_M; lo[i] = lon + (r * Math.sin(b)) / (DEG_M * Math.cos(lat * D)); }
  return [la, lo];
}

// ------------------------------------------------------------------ the area that holds a share of a crowd
// The smallest area holding a share of a crowd, from a sum of Gaussians with the crowd's own covariance (Scott's
// rule), as rank_in of pelagos/drift.py. lat, lon: the members. Returns null for a crowd too small to say.
export function crowd(lat, lon) {
  const at = []; for (let i = 0; i < lat.length; i++) if (Number.isFinite(lat[i]) && Number.isFinite(lon[i])) at.push(i); const n = at.length; if (n < 8) return null;
  let mid = 0; for (const i of at) mid += lat[i] / n; const l0 = lon[at[0]], kx = (Math.cos(mid * D) * DEG_M) / 1000, ky = DEG_M / 1000;
  const px = at.map((i) => (((lon[i] - l0 + 540) % 360) - 180) * kx), py = at.map((i) => (lat[i] - mid) * ky), mx = px.reduce((a, b) => a + b, 0) / n, my = py.reduce((a, b) => a + b, 0) / n;
  let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { a += (px[i] - mx) ** 2; b += (px[i] - mx) * (py[i] - my); c += (py[i] - my) ** 2; }
  const q = n ** (-1 / 3) / (n - 1); a = a * q + 0.25; b *= q; c = c * q + 0.25;
  const l11 = Math.sqrt(a), l21 = b / l11, l22 = Math.sqrt(c - l21 * l21), wx = new Float64Array(n), wy = new Float64Array(n); for (let i = 0; i < n; i++) { wx[i] = px[i] / l11; wy[i] = (py[i] - l21 * wx[i]) / l22; }
  const density = (x, y) => { const u = x / l11, v = (y - l21 * u) / l22; let s = 0; for (let i = 0; i < n; i++) { const e = (wx[i] - u) ** 2 + (wy[i] - v) ** 2; if (e < 50) s += Math.exp(-0.5 * e); } return s / n; };
  const own = new Float64Array(n); for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) { const e = Math.exp(-0.5 * ((wx[i] - wx[j]) ** 2 + (wy[i] - wy[j]) ** 2)); own[i] += e; own[j] += e; }
  for (let i = 0; i < n; i++) own[i] /= n - 1; own.sort();
  const plane = (la, lo) => [(((lo - l0 + 540) % 360) - 180) * kx, (la - mid) * ky], back = (x, y) => [y / ky + mid, ((x / kx + l0 + 540) % 360) - 180];
  return {
    n, middle: back(mx, my), rank: (la, lo) => { const here = density(...plane(la, lo)); let k = 0; for (const o of own) if (o > here) k++; return k / n; },
    // Outline of the area holding `share` of the crowd: {lines: [[[lat, lon], ...], ...], km2}.
    outline(share, m = 44) {
      const level = own[Math.min(n - 1, Math.max(0, Math.round((1 - share) * n) - 1))], x0 = Math.min(...px) - 3 * l11, x1 = Math.max(...px) + 3 * l11, sy = Math.hypot(l21, l22), y0 = Math.min(...py) - 3 * sy, y1 = Math.max(...py) + 3 * sy, dx = (x1 - x0) / m, dy = (y1 - y0) / m;
      const f = new Float64Array((m + 1) ** 2); for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) f[j * (m + 1) + i] = density(x0 + i * dx, y0 + j * dy) - level;
      return contour(f, m, (x, y) => back(x0 + x * dx, y0 + y * dy), (dx * dy));
    } };
}
// Marching squares on an (m + 1) x (m + 1) grid of values; the lines run where they are zero.
function contour(f, m, place, cell) {
  const to = new Map(), w = m + 1; let area = 0; const key = (h, i, j) => (h ? 1 : 0) + 2 * (j * w + i), pt = new Map();
  const cross = (h, i, j) => { const k = key(h, i, j); if (!pt.has(k)) { const a = f[j * w + i], b = h ? f[j * w + i + 1] : f[(j + 1) * w + i], s = a / (a - b); pt.set(k, h ? [i + s, j] : [i, j + s]); } return k; };
  const link = (a, b) => { for (const [p, q] of [[a, b], [b, a]]) { if (!to.has(p)) to.set(p, []); to.get(p).push(q); } };
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const v = [f[j * w + i], f[j * w + i + 1], f[(j + 1) * w + i + 1], f[(j + 1) * w + i]], on = v.map((x) => x > 0), sum = on.filter(Boolean).length; area += sum / 4; if (sum === 0 || sum === 4) continue;
    const e = []; if (on[0] !== on[1]) e.push(cross(true, i, j)); if (on[1] !== on[2]) e.push(cross(false, i + 1, j)); if (on[2] !== on[3]) e.push(cross(true, i, j + 1)); if (on[3] !== on[0]) e.push(cross(false, i, j));
    if (e.length === 2) link(e[0], e[1]); else if ((v[0] + v[1] + v[2] + v[3] > 0) === on[0]) { link(e[0], e[1]); link(e[2], e[3]); } else { link(e[0], e[3]); link(e[1], e[2]); }
  }
  const lines = []; while (to.size) { const first = to.keys().next().value, line = [first]; let at = first; for (;;) { const next = to.get(at)?.pop(); if (next === undefined) { to.delete(at); break; } const r = to.get(next); if (r) { const i = r.indexOf(at); if (i >= 0) r.splice(i, 1); } if (!to.get(at).length) to.delete(at); line.push(next); at = next; } if (line.length > 3) lines.push(line.map((k) => place(...pt.get(k)))); }
  return { lines, km2: area * cell };
}
