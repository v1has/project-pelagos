// Release experiments in the browser: the same RK4 integration as pelagos/release.py
// (unit vectors, bilinear in space, linear in time), checked against its fixtures.
//
// Fields are streamed one time step at a time, so a 72 h release holds two native slices
// in memory, not the whole window.
import { EARTH_RADIUS_M, latLonToXyz, xyzToLatLon } from "./geo.js";
import { timeWeights } from "./sample.js";

const D2R = Math.PI / 180;

export function distanceKm(lat1, lon1, lat2, lon2) {
  const p1 = lat1 * D2R, p2 = lat2 * D2R;
  const a = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(((lon2 - lon1) * D2R) / 2) ** 2;
  return (2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))))) / 1000;
}

// n points at radiusKm from a centre, clockwise from north.
export function ring(lat, lon, radiusKm, n = 8) {
  const a = (radiusKm * 1000) / EARTH_RADIUS_M, phi = lat * D2R, out = [];
  for (let k = 0; k < n; k++) {
    const b = (2 * Math.PI * k) / n;
    const la = Math.asin(Math.sin(phi) * Math.cos(a) + Math.cos(phi) * Math.sin(a) * Math.cos(b));
    const lo = lon * D2R + Math.atan2(Math.sin(b) * Math.sin(a) * Math.cos(phi), Math.cos(a) - Math.sin(phi) * Math.sin(la));
    out.push([la / D2R, ((((lo / D2R + 180) % 360) + 360) % 360) - 180]);
  }
  return out;
}

// dp/dt on the unit sphere (1/s) for velocity uv(lat, lon) -> [u, v] in m/s; NaN where missing.
function rhs(uv, p) {
  const n = Math.hypot(p[0], p[1], p[2]), q = [p[0] / n, p[1] / n, p[2] / n];
  const [lat, lon] = xyzToLatLon(q[0], q[1], q[2]);
  const [u, v] = uv(lat, lon);
  const sp = Math.sin(lat * D2R), cp = Math.cos(lat * D2R), sl = Math.sin(lon * D2R), cl = Math.cos(lon * D2R);
  const U = u / EARTH_RADIUS_M, V = v / EARTH_RADIUS_M;
  return [-U * sl - V * sp * cl, V * cp, -U * cl + V * sp * sl];
}
const axpy = (p, k, s) => [p[0] + k[0] * s, p[1] + k[1] * s, p[2] + k[2] * s];
const unit = (p) => { const n = Math.hypot(p[0], p[1], p[2]); return [p[0] / n, p[1] / n, p[2] / n]; };

// One RK4 step of dtS seconds from tH (hours). uvAt(tH) returns a uv(lat, lon) sampler.
export function rk4(uvAt, p, tH, dtS) {
  const h = dtS / 3600, f0 = uvAt(tH), fm = uvAt(tH + h / 2), f1 = uvAt(tH + h);
  const a = rhs(f0, p), b = rhs(fm, axpy(p, a, dtS / 2)), c = rhs(fm, axpy(p, b, dtS / 2)), d = rhs(f1, axpy(p, c, dtS));
  return unit(axpy(p, [a[0] + 2 * b[0] + 2 * c[0] + d[0], a[1] + 2 * b[1] + 2 * c[1] + d[1], a[2] + 2 * b[2] + 2 * c[2] + d[2]], dtS / 6));
}

// Track points released at t0H in `field`, hour by hour. field: {times, slices(i0, i1) ->
// Promise<sampler pair>}; see fieldSource. Calls onHour(track) after each hour so tracks can
// be drawn as they grow; if it returns a promise the next hour waits for it. Tracks are arrays of {tH, lat, lon}; a track that meets missing data
// simply ends. Returns the tracks.
export async function releaseTracks(field, points, t0H, t1H, { frozen = false, dtS = 900, signal = null, onHour = null } = {}) {
  const perHour = Math.round(3600 / dtS), hours = Math.round(t1H - t0H);
  const state = points.map(([lat, lon]) => latLonToXyz(lat, lon));
  const tracks = points.map(([lat, lon]) => [{ tH: t0H, lat, lon }]);
  const alive = points.map(() => true);
  let held = null;
  const samplerFor = async (tH) => {
    const [i0, i1, w] = timeWeights(field.times, tH);
    const need = w === 0 ? [i0, i0] : [i0, i1];
    if (!held || held.i0 !== need[0] || held.i1 !== need[1]) held = { i0: need[0], i1: need[1], s: await field.slices(need[0], need[1]) };
    return held;
  };
  // Interval containing (tH, tH + 1]: both ends of every hour lie within one pair of steps,
  // because steps are whole hours apart.
  for (let k = 0; k < hours; k++) {
    if (signal?.aborted) return tracks;
    const tH = t0H + k, mid = await samplerFor(frozen ? t0H : tH + 0.5);
    const { s, i0, i1 } = mid, T0 = field.times[i0], T1 = field.times[i1];
    const at = (t) => {
      const w = i0 === i1 ? 0 : Math.min(1, Math.max(0, ((frozen ? t0H : t) - T0) / (T1 - T0)));
      return (lat, lon) => s(lat, lon, w);
    };
    if (k === 0) points.forEach(([lat, lon], j) => { if (!Number.isFinite(at(t0H)(lat, lon)[0])) { alive[j] = false; tracks[j].length = 0; } });
    for (let j = 0; j < state.length; j++) {
      if (!alive[j]) continue;
      let p = state[j];
      for (let i = 0; i < perHour && Number.isFinite(p[0]); i++) p = rk4(at, p, tH + (i * dtS) / 3600, dtS);
      if (!Number.isFinite(p[0])) { alive[j] = false; continue; }
      state[j] = p;
      const [lat, lon] = xyzToLatLon(p[0], p[1], p[2]);
      tracks[j].push({ tH: tH + 1, lat, lon });
    }
    const pause = onHour?.(tracks, k + 1, hours);
    if (pause) await pause;
    if (!alive.some(Boolean)) break;
  }
  return tracks;
}

// Native-grid slices of a StreamedField as a blended sampler s(lat, lon, w).
// A zero-weight step neither contributes nor masks.
export function fieldSource(sf) {
  return {
    times: sf.times,
    async slices(i0, i1) {
      const [a, b] = await sf.ensureNative([i0, i1]);
      return (lat, lon, w) => {
        if (w <= 0) return sf._at(a, sf.native, lat, lon);
        const y = sf._at(b, sf.native, lat, lon);
        if (w >= 1) return y;
        const x = sf._at(a, sf.native, lat, lon);
        return [x[0] * (1 - w) + y[0] * w, x[1] * (1 - w) + y[1] * w];
      };
    },
  };
}

// Position at tH, along the great circle between hourly points; null outside the track.
export function positionAt(track, tH) {
  const n = track.length;
  if (!n || tH < track[0].tH - 1e-9 || tH > track[n - 1].tH + 1e-9) return null;
  if (n === 1) return [track[0].lat, track[0].lon];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (track[m].tH <= tH) lo = m; else hi = m; }
  const a = track[lo], b = track[hi], w = Math.min(1, Math.max(0, (tH - a.tH) / (b.tH - a.tH)));
  const p = latLonToXyz(a.lat, a.lon), q = latLonToXyz(b.lat, b.lon);
  return xyzToLatLon(p[0] + (q[0] - p[0]) * w, p[1] + (q[1] - p[1]) * w, p[2] + (q[2] - p[2]) * w);
}

// Distance between two tracks at tH in km, or null unless both exist then.
export function separationAt(a, b, tH) {
  const p = positionAt(a, tH), q = positionAt(b, tH);
  return p && q ? distanceKm(p[0], p[1], q[0], q[1]) : null;
}

// Mean distance of the surviving neighbours from the centre track at tH, or null.
export function meanSpreadAt(centre, ringTracks, tH) {
  const d = ringTracks.map((r) => separationAt(centre, r, tH)).filter((x) => x !== null);
  return d.length ? d.reduce((s, x) => s + x, 0) / d.length : null;
}
