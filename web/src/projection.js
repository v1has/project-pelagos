// Oblique Lambert Azimuthal Equal-Area projection centered on the Spilhaus World Ocean pole
// (-49.5637°S, +66.9497°E in the southern Indian Ocean). Its antipode (+49.56°N, -113.05°W)
// falls inland in southern Alberta, leaving the entire global ocean continuous in one disc.

import { latLonToXyz, xyzToLatLon } from "./geo.js";

const POLE_LAT = -49.5637;
const POLE_LON = 66.9497;
const ROT_DEG = 90.0;

function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

const ePole = latLonToXyz(POLE_LAT, POLE_LON);
const ref = latLonToXyz(0, 180);
const rawR = norm(cross(ref, ePole));
const rawU = norm(cross(ePole, rawR));
const th = (ROT_DEG * Math.PI) / 180;
const eRight = [0, 1, 2].map((i) => Math.cos(th) * rawR[i] + Math.sin(th) * rawU[i]);
const eUp = [0, 1, 2].map((i) => -Math.sin(th) * rawR[i] + Math.cos(th) * rawU[i]);

export const SPILHAUS_BASIS = { ePole, eRight, eUp };

export function spilhausForwardXyz(p) {
  const denom = 1 + dot(p, ePole);
  if (denom <= 1e-6) return null;
  const k = Math.sqrt(2 / denom);
  return [k * dot(p, eRight), k * dot(p, eUp)];
}

export function spilhausForward(lat, lon) {
  return spilhausForwardXyz(latLonToXyz(lat, lon));
}

export function spilhausInverse(x, y) {
  const r2 = x * x + y * y;
  if (r2 > 4.0) return null;
  const z = 1.0 - 0.5 * r2;
  const s = Math.sqrt(Math.max(0.0, 1.0 - 0.25 * r2));
  const p = [0, 1, 2].map((i) => z * ePole[i] + s * (x * eRight[i] + y * eUp[i]));
  return xyzToLatLon(p[0], p[1], p[2]);
}

const vec3Lit = (v) => `vec3(${v.map((x) => x.toFixed(10)).join(", ")})`;

export const SPILHAUS_GLSL = `
const vec3 SP_POLE = ${vec3Lit(ePole)};
const vec3 SP_RIGHT = ${vec3Lit(eRight)};
const vec3 SP_UP = ${vec3Lit(eUp)};

vec2 spilhausForward(vec3 p) {
  float denom = 1.0 + dot(p, SP_POLE);
  float k = sqrt(2.0 / max(denom, 1e-5));
  return vec2(k * dot(p, SP_RIGHT), k * dot(p, SP_UP));
}

vec3 spilhausInverse(vec2 xy) {
  float r2 = dot(xy, xy);
  float z = 1.0 - 0.5 * r2;
  float s = sqrt(max(0.0, 1.0 - 0.25 * r2));
  return normalize(z * SP_POLE + s * (xy.x * SP_RIGHT + xy.y * SP_UP));
}

vec4 spilhausClip(vec3 p, vec4 view) {
  vec2 xy = spilhausForward(p);
  vec2 ndc = (xy - view.xy) * view.z;
  return vec4(ndc.x / view.w, ndc.y, 0.0, 1.0);
}
`;
