// The flat ocean map: an oblique Lambert azimuthal equal-area projection.
//
// Its centre is the point in the southern Indian Ocean used for the Spilhaus World Ocean
// map, whose opposite point lies inland in Alberta, so the one place where the map is torn
// is on land and the ocean stays in one piece. Only the centre is borrowed: the Spilhaus
// map itself is a different projection (a conformal square, Adams World in a Square II).
//
// Areas are true everywhere. Shapes are not: at angle c from the centre, distances along
// the rim direction are stretched by 1 / cos²(c/2) relative to the radial direction,
// about 3 at Japan and 12 at the Gulf Stream.
import { latLonToXyz, xyzToLatLon } from "./geo.js";

export const CENTRE = [-49.5637, 66.9497];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const D2R = Math.PI / 180;

// Orthonormal right / up / centre vectors; north is up at the centre, then turned by
// `turn` degrees clockwise.
export function basis([lat, lon] = CENTRE, turn = 0) {
  const p = lat * D2R, l = lon * D2R, c = latLonToXyz(lat, lon), t = turn * D2R;
  const e = [-Math.sin(l), 0, -Math.cos(l)], n = [-Math.sin(p) * Math.cos(l), Math.cos(p), Math.sin(p) * Math.sin(l)];
  const mix = (a, b, s, q) => a.map((x, i) => s * x + q * b[i]);
  return { right: mix(e, n, Math.cos(t), Math.sin(t)), up: mix(n, e, Math.cos(t), -Math.sin(t)), centre: c };
}

export const BASIS = basis();
// Column-major mat3 whose columns are right, up, centre; GLSL `n * uBasis` gives the
// coordinates of n in that frame.
export const basisMatrix = (b = BASIS) => new Float32Array([...b.right, ...b.up, ...b.centre]);

// (lat, lon) -> [x, y] on a disc of radius 2, or null at the opposite point.
export function forward(lat, lon, b = BASIS) {
  const n = latLonToXyz(lat, lon), z = dot(n, b.centre);
  if (1 + z < 1e-9) return null;
  const k = Math.sqrt(2 / (1 + z));
  return [k * dot(n, b.right), k * dot(n, b.up)];
}

// [x, y] -> [lat, lon], or null outside the disc.
export function inverse(x, y, b = BASIS) {
  const r2 = x * x + y * y;
  if (r2 > 4) return null;
  const z = 1 - r2 / 2, s = Math.sqrt(1 - r2 / 4);
  return xyzToLatLon(...[0, 1, 2].map((i) => s * (x * b.right[i] + y * b.up[i]) + z * b.centre[i]));
}

// How much longer shapes become along the rim than toward it, at a point.
export function stretch(lat, lon, b = BASIS) {
  return 2 / (1 + dot(latLonToXyz(lat, lon), b.centre));
}
