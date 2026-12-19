// What water does on a sloping sea. Two things: the balance a current settles into (geostrophy, as
// pelagos/diagnostics.py), and a parcel let go at rest on the slope of a given height field, on an
// Earth that turns as fast as one likes. The parcel is an idealised experiment: one column of water,
// the slope held still, a drag that stops it within about a day, nothing else.
import { EARTH_RADIUS_M } from "./geo.js";

export const G = 9.81, OMEGA = 7.2921159e-5, DRAG = 1 / 86400;
const D = Math.PI / 180;
export const coriolis = (lat, spin = 1) => 2 * OMEGA * spin * Math.sin(lat * D);

// Slope of the sea [towards east, towards north], metres per metre, from heights d degrees away on
// each side. height(lat, lon) -> m or NaN. null where a neighbour is missing.
export function slopeAt(height, lat, lon, d = 0.24) {
  const e = height(lat, lon + d), w = height(lat, lon - d), n = height(lat + d, lon), s = height(lat - d, lon), m = 2 * d * D * EARTH_RADIUS_M;
  const out = [(e - w) / (m * Math.cos(lat * D)), (n - s) / m];
  return Number.isFinite(out[0] + out[1]) ? out : null;
}
// The steady current that the Earth's turning holds on this slope.
export function balanceFlow([sx, sy], lat) { const f = coriolis(lat); return [(-G / f) * sy, (G / f) * sx]; }

// Let a parcel go at rest: [{h, lat, lon, u, v, sx, sy}], one entry every `stepH` hours. Over each
// step the slope is constant and the motion is solved exactly: a circle around the steady flow, dying away.
export function dropParcel(height, lat, lon, { spin = 1, hours = 96, stepH = 1 / 6, drag = DRAG } = {}) {
  const out = [], dt = stepH * 3600, n = Math.round(hours / stepH);
  let u = 0, v = 0;
  for (let i = 0; i <= n; i++) {
    const s = slopeAt(height, lat, lon);
    if (!s || Math.abs(lat) > 85) return out;
    out.push({ h: i * stepH, lat, lon, u, v, sx: s[0], sy: s[1] });
    const f = coriolis(lat, spin), ax = -G * s[0], ay = -G * s[1], q = drag * drag + f * f;      // U' = a - (r + i f) U, U = u + i v
    const us = (ax * drag + ay * f) / q, vs = (ay * drag - ax * f) / q, k = Math.exp(-drag * dt), c = Math.cos(f * dt), sn = Math.sin(f * dt);
    const du = u - us, dv = v - vs, u1 = us + k * (du * c + dv * sn), v1 = vs + k * (dv * c - du * sn);
    const la = lat + ((v + v1) / 2) * dt / EARTH_RADIUS_M / D;
    lon += ((u + u1) / 2) * dt / (EARTH_RADIUS_M * Math.cos(((lat + la) / 2) * D)) / D; lat = la; u = u1; v = v1;
  }
  return out;
}

// Angle from a to b, degrees, -180..180, positive clockwise (to the right) seen from above. Vectors [east, north].
export function turnBetween(a, b) {
  const x = (Math.atan2(b[0], b[1]) - Math.atan2(a[0], a[1])) / D;
  return ((x + 540) % 360) - 180;
}
