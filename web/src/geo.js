// Coordinate conventions shared with pelagos/geo.py (tested there and in web/tests):
// unit sphere, +y through the north pole, +x through (0N, 0E), +z through (0N, 90W).

export const EARTH_RADIUS_M = 6371000;
const D2R = Math.PI / 180;

export function wrapLon(lon) {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

export function latLonToXyz(lat, lon) {
  const p = lat * D2R, l = lon * D2R, c = Math.cos(p);
  return [c * Math.cos(l), Math.sin(p), -c * Math.sin(l)];
}

export function xyzToLatLon(x, y, z) {
  const r = Math.hypot(x, y, z);
  const lat = Math.asin(Math.max(-1, Math.min(1, y / r))) / D2R;
  const lon = Math.atan2(-z, x) / D2R;
  return [lat, wrapLon(lon)];
}

// Meteorological convention: direction the wind blows FROM, degrees clockwise from north.
// Calm (|V| below CALM m/s) has no direction: NaN, shown as "calm".
export const CALM = 1e-3;
export function windFromDeg(u, v) {
  if (!(Math.hypot(u, v) >= CALM)) return NaN;
  return (Math.atan2(-u, -v) / D2R + 360) % 360;
}

// Oceanographic convention: direction the current flows TOWARD.
export function currentTowardDeg(u, v) {
  if (!(Math.hypot(u, v) >= CALM)) return NaN;
  return (Math.atan2(u, v) / D2R + 360) % 360;
}

// Whole-degree bearing, 000-359 (359.6 rounds to 000, not 360); NaN -> "calm".
export function fmtBearing(deg) {
  if (!Number.isFinite(deg)) return "calm";
  return `${String(((Math.round(deg) % 360) + 360) % 360).padStart(3, "0")}°`;
}

export function fmtLat(lat) {
  return `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? "N" : "S"}`;
}

export function fmtLon(lon) {
  const w = wrapLon(lon);
  return `${Math.abs(w).toFixed(2)}°${w >= 0 ? "E" : "W"}`;
}

// ---- on the sphere, [lat, lon] in degrees
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp1 = (x) => Math.min(1, Math.max(-1, x));

// East and north at a unit vector.
export function tangents(c) {
  const lon = Math.atan2(-c[2], c[0]), e = [-Math.sin(lon), 0, -Math.cos(lon)];
  return [e, [c[1] * e[2] - c[2] * e[1], c[2] * e[0] - c[0] * e[2], c[0] * e[1] - c[1] * e[0]]];
}

export const angleBetween = (p, q) => Math.acos(clamp1(dot(latLonToXyz(...p), latLonToXyz(...q))));

// The place x km to the east and y km to the north, along one great circle.
export function offset(lat, lon, xKm, yKm) {
  const c = latLonToXyz(lat, lon), [e, n] = tangents(c), d = Math.hypot(xKm, yKm), a = (d * 1000) / EARTH_RADIUS_M;
  return d ? xyzToLatLon(...c.map((v, k) => v * Math.cos(a) + ((e[k] * xKm + n[k] * yKm) / d) * Math.sin(a))) : [lat, lon];
}

// Great circle between two places, and a circle around one, as lat, lon, lat, lon, ...
export function arc(p, q, n = 96) {
  const a = latLonToXyz(...p), b = latLonToXyz(...q), w = Math.acos(clamp1(dot(a, b))), out = new Float32Array(2 * n + 2);
  for (let i = 0; i <= n; i++) out.set(w < 1e-6 ? p : xyzToLatLon(...a.map((v, j) => (v * Math.sin((1 - i / n) * w) + b[j] * Math.sin((i / n) * w)) / Math.sin(w))), 2 * i);
  return out;
}
export function circle(lat, lon, km, n = 64) {
  const out = new Float32Array(2 * n + 2);
  for (let i = 0; i <= n; i++) { const b = (2 * Math.PI * i) / n; out.set(offset(lat, lon, km * Math.sin(b), km * Math.cos(b)), 2 * i); }
  return out;
}
