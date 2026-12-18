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
export function windFromDeg(u, v) {
  if (!Number.isFinite(u) || !Number.isFinite(v) || Math.hypot(u, v) < 1e-6) return NaN;
  return (Math.atan2(-u, -v) / D2R + 360) % 360;
}

// Oceanographic convention: direction the current flows TOWARD.
export function currentTowardDeg(u, v) {
  if (!Number.isFinite(u) || !Number.isFinite(v) || Math.hypot(u, v) < 1e-6) return NaN;
  return (Math.atan2(u, v) / D2R + 360) % 360;
}

export function fmtDeg(deg) {
  if (!Number.isFinite(deg)) return "—";
  const d = ((Math.round(deg) % 360) + 360) % 360;
  return `${String(d).padStart(3, "0")}°`;
}

export function fmtLat(lat) {
  return `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? "N" : "S"}`;
}

export function fmtLon(lon) {
  const w = wrapLon(lon);
  return `${Math.abs(w).toFixed(2)}°${w >= 0 ? "E" : "W"}`;
}
