// GLSL sources. The field sampling and advection here are the GPU versions of
// pelagos/interp.py and pelagos/advect.py (same grid convention, same great-circle RK2
// scheme with a parallel-transported midpoint velocity, same "missing if any corner
// is missing" rule, same no-data outside a regional grid's coverage).

export const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArray;
`;

// Compile a field-sampling shader for int16 fields: RG16I textures holding quantized
// (u, v), decoded in the shader as value = stored * so.x + so.y, missing = -32768.
// Without it, fields are RGBA32F (u, v, valid, -), used by the numerical tests.
export const int16Fields = (src) => src.replace("#version 300 es\n", "#version 300 es\n#define FIELD_I16\nprecision highp isampler2D;\n");

export const COMMON = `
#ifdef FIELD_I16
#define FIELD isampler2D
vec4 fieldTexel(isampler2D t, ivec2 ij, vec2 so) {
  ivec2 q = texelFetch(t, ij, 0).xy;
  if (q.x == -32768 || q.y == -32768) return vec4(0.0);
  return vec4(vec2(q) * so.x + so.y, 1.0, 0.0);
}
#else
#define FIELD sampler2D
vec4 fieldTexel(sampler2D t, ivec2 ij, vec2 so) { return texelFetch(t, ij, 0); }
#endif
const float PI = 3.141592653589793;
const float D2R = PI / 180.0;
const float EARTH_R = 6371000.0;

// sin and cos to ~1e-7 for |x| <= a few pi (Cody-Waite reduction by pi/2, Cephes sinf/cosf
// polynomials). Built-in sin/cos are not accurate enough on every GPU for advection, which
// converts lat/lon <-> xyz every step: SwiftShader's err by ~1e-5 at runtime (~6e-4 degree
// per step). Constant-folded tests do not show this; runtime inputs do.
vec2 sinCosP(float x) {
  float j = floor(x * 0.63661977236758 + 0.5);          // nearest multiple of pi/2
  float r = (x - j * 1.5707963705062866) + j * 4.37113900018624e-8;
  float z = r * r;
  float sr = r + r * z * (-1.6666654611e-1 + z * (8.3321608736e-3 + z * (-1.9515295891e-4)));
  float cr = 1.0 - 0.5 * z + z * z * (4.166664568298827e-2 + z * (-1.388731625493765e-3 + z * 2.443315711809948e-5));
  int q = int(j - 4.0 * floor(j * 0.25));                // j mod 4, also for negative j
  if (q == 0) return vec2(sr, cr);
  if (q == 1) return vec2(cr, -sr);
  if (q == 2) return vec2(-sr, -cr);
  return vec2(-cr, sr);
}
vec3 latLonToXyz(float lat, float lon) {
  vec2 sp = sinCosP(lat * D2R), sl = sinCosP(lon * D2R);
  return vec3(sp.y * sl.y, sp.x, -sp.y * sl.x);
}
// atan on [-1, 1] to ~1e-7 rad (Cephes atanf: one range reduction + odd polynomial).
// The built-in inverse trig functions are not accurate enough for particle advection on
// every GPU: measured on Intel/ANGLE, asin errs by ~5e-5 rad and atan by ~5e-6 rad, which
// became a 0.003 degree error per step once positions round-trip through xyz.
float atanUnit(float x) {
  float ax = abs(x), base = 0.0;
  if (ax > 0.41421356) { base = 0.78539816; ax = (ax - 1.0) / (ax + 1.0); }
  float z = ax * ax;
  float r = base + ((((8.05374449538e-2 * z - 1.38776856032e-1) * z + 1.99777106478e-1) * z
                     - 3.33329491539e-1) * z * ax + ax);
  return x < 0.0 ? -r : r;
}
// atan(y, x) with the quadrant chosen by comparisons, which treat -0.0 as 0.0. Some GLSL
// implementations (SwiftShader) return the built-in atan(-0.0, x) off by 180°; mesh edges
// on the 0° and 180° meridians produce exactly -0.0, which drew a one-pixel seam there.
float atan2s(float y, float x) {
  if (x == 0.0 && y == 0.0) return 0.0;
  if (abs(x) >= abs(y)) {
    float a = atanUnit(y / x);
    return x > 0.0 ? a : (y < 0.0 ? a - PI : a + PI);
  }
  return (y > 0.0 ? 0.5 * PI : -0.5 * PI) - atanUnit(x / y);
}
// Latitude as atan2(y, |xz|): well conditioned everywhere, unlike asin near the poles.
vec2 xyzToLatLon(vec3 q) {
  return vec2(atan2s(q.y, length(q.xz)) / D2R, atan2s(-q.z, q.x) / D2R);
}
float wrapLon(float lon) { return mod(lon + 180.0, 360.0) - 180.0; }

// grid = (lat0, dlat, lon0, dlon); dims = (nlat, nlon)
// Assumes a longitude-periodic grid (true for every Pelagos artifact so far).
vec3 sampleField(FIELD tex, vec4 grid, ivec2 dims, vec2 latlon, vec2 so) {
  float rawRow = (latlon.x - grid.x) / grid.y;
  float inside = (rawRow >= -1e-4 && rawRow <= float(dims.x - 1) + 1e-4) ? 1.0 : 0.0;
  float row = clamp(rawRow, 0.0, float(dims.x - 1));
  int r0 = clamp(int(floor(row)), 0, dims.x - 2);
  float fr = row - float(r0);
  float col = mod(latlon.y - grid.z, 360.0) / grid.w;
  bool periodic = abs(grid.w * float(dims.y) - 360.0) < 1e-3;
  if (!periodic) {  // regional grid: no data outside its longitude span
    float span = 360.0 / grid.w;
    if (col > span - 1e-4) col -= span;
    if (col < -1e-4 || col > float(dims.y - 1) + 1e-4) inside = 0.0;
    col = clamp(col, 0.0, float(dims.y - 1));
  }
  int c0 = int(floor(col));
  float fc = col - float(c0);
  int c1;
  if (periodic) {
    c0 = ((c0 % dims.y) + dims.y) % dims.y;
    c1 = (c0 + 1) % dims.y;
  } else {
    c0 = clamp(c0, 0, dims.y - 2);
    fc = clamp(col - float(c0), 0.0, 1.0);
    c1 = c0 + 1;
  }
  vec4 a = fieldTexel(tex, ivec2(c0, r0), so), b = fieldTexel(tex, ivec2(c1, r0), so);
  vec4 c = fieldTexel(tex, ivec2(c0, r0 + 1), so), d = fieldTexel(tex, ivec2(c1, r0 + 1), so);
  vec2 uv = mix(mix(a.xy, b.xy, fc), mix(c.xy, d.xy, fc), fr);
  float valid = a.z * b.z * c.z * d.z * inside;
  return vec3(uv, valid);
}
// For the picture only: what the nearest water with values shows, up to three cells away. The coast of a model is a stair of
// its own cells; the colour goes on to the coast that is drawn. Numbers and drifting things keep to sampleField.
vec3 nearbyField(FIELD tex, vec4 grid, ivec2 dims, vec2 ll, vec2 so) {
  float row = (ll.x - grid.x) / grid.y, col = mod(ll.y - grid.z, 360.0) / grid.w; vec2 c = floor(vec2(col, row)), f = vec2(col, row) - c; vec3 s = vec3(0.0);
  for (int j = -2; j <= 3; j++) for (int i = -2; i <= 3; i++) {
    ivec2 q = ivec2(c) + ivec2(i, j); if (q.y < 0 || q.y >= dims.x) continue;
    vec4 t = fieldTexel(tex, ivec2((q.x % dims.y + dims.y) % dims.y, q.y), so); vec2 d = vec2(i, j) - f; float r = dot(d, d);
    if (r < 9.0) s += vec3(t.xy, 1.0) * t.z / ((r + 0.02) * (r + 0.02));
  }
  return s.z > 0.0 ? vec3(s.xy / s.z, 1.0) : vec3(0.0);
}
vec3 toShore(vec3 a, FIELD t0, FIELD t1, float w, vec4 grid, ivec2 dims, vec2 ll, vec2 so) {
  if (a.z > 0.5 || abs(grid.w * float(dims.y) - 360.0) > 1e-3) return a;
  vec3 p = nearbyField(t0, grid, dims, ll, so); if (w <= 0.0) return p; vec3 q = nearbyField(t1, grid, dims, ll, so); return vec3(mix(p.xy, q.xy, w), p.z * q.z);
}
// A zero-weight step neither contributes nor masks (exact step times), as
// pelagos.interp.lerp_in_time; strictly between steps both ends must be valid.
vec3 sampleBlend(FIELD t0, FIELD t1, float w, vec4 grid, ivec2 dims, vec2 latlon, vec2 so) {
  vec3 a = sampleField(t0, grid, dims, latlon, so);
  if (w <= 0.0) return a;
  vec3 b = sampleField(t1, grid, dims, latlon, so);
  if (w >= 1.0) return b;
  return vec3(mix(a.xy, b.xy, w), a.z * b.z);
}
// Relative vorticity over the planetary vorticity, zeta / f (the local Rossby number), by
// centred differences over two grid cells, as pelagos/diagnostics.py. f keeps its sign, so
// positive is cyclonic in both hemispheres. y = 1 where it is defined: not within 5 degrees
// of the equator, and not where any of the five samples is missing.
vec2 rossby(FIELD t0, FIELD t1, float w, vec4 grid, ivec2 dims, vec2 ll, vec2 so) {
  if (abs(ll.x) < 5.0 || abs(ll.x) + abs(grid.y) > 89.5) return vec2(0.0);
  vec3 c = sampleBlend(t0, t1, w, grid, dims, ll, so);
  vec3 e = sampleBlend(t0, t1, w, grid, dims, ll + vec2(0.0, grid.w), so), o = sampleBlend(t0, t1, w, grid, dims, ll - vec2(0.0, grid.w), so);
  vec3 n = sampleBlend(t0, t1, w, grid, dims, ll + vec2(grid.y, 0.0), so), s = sampleBlend(t0, t1, w, grid, dims, ll - vec2(grid.y, 0.0), so);
  vec2 sc = sinCosP(ll.x * D2R);
  float dx = 2.0 * EARTH_R * sc.y * grid.w * D2R, dy = 2.0 * EARTH_R * grid.y * D2R;
  float zeta = (e.y - o.y) / dx - (n.x - s.x) / dy + c.x * sc.x / sc.y / EARTH_R;
  return vec2(zeta / (2.0 * 7.2921159e-5 * sc.x), c.z * e.z * o.z * n.z * s.z);
}
// The same for the picture, beside a coast: from the grid's own points where it is defined, the nearer the more, up to three
// cells away. Never within 5 degrees of the equator.
vec2 spinAt(FIELD t, vec4 grid, ivec2 dims, ivec2 q, vec2 so) {
  if (q.y < 1 || q.y >= dims.x - 1) return vec2(0.0);
  int c = (q.x % dims.y + dims.y) % dims.y; float la = grid.x + float(q.y) * grid.y; if (abs(la) < 5.0 || abs(la) > 89.0) return vec2(0.0);
  vec4 m = fieldTexel(t, ivec2(c, q.y), so), e = fieldTexel(t, ivec2((c + 1) % dims.y, q.y), so), o = fieldTexel(t, ivec2((c + dims.y - 1) % dims.y, q.y), so), n = fieldTexel(t, ivec2(c, q.y + 1), so), s = fieldTexel(t, ivec2(c, q.y - 1), so);
  vec2 sc = sinCosP(la * D2R); float k = 2.0 * EARTH_R * D2R;
  return vec2(((e.y - o.y) / (k * grid.w * sc.y) - (n.x - s.x) / (k * grid.y) + m.x * sc.x / sc.y / EARTH_R) / (2.0 * 7.2921159e-5 * sc.x), m.z * e.z * o.z * n.z * s.z);
}
vec2 rossbyToShore(vec2 z, FIELD t0, FIELD t1, float w, vec4 grid, ivec2 dims, vec2 ll, vec2 so) {
  if (z.y > 0.5 || abs(ll.x) < 5.0 || abs(grid.w * float(dims.y) - 360.0) > 1e-3) return z;
  vec2 at = vec2(mod(ll.y - grid.z, 360.0) / grid.w, (ll.x - grid.x) / grid.y), c = floor(at), f = at - c; vec2 s = vec2(0.0);
  for (int j = -3; j <= 4; j++) for (int i = -3; i <= 4; i++) {
    vec2 d = vec2(i, j) - f; float r = dot(d, d); if (r > 12.0) continue; ivec2 q = ivec2(c) + ivec2(i, j);
    vec2 v = w < 1.0 ? spinAt(t0, grid, dims, q, so) : spinAt(t1, grid, dims, q, so); if (w > 0.0 && w < 1.0 && v.y > 0.5) { vec2 b = spinAt(t1, grid, dims, q, so); v = vec2(mix(v.x, b.x, w), v.y * b.y); } s += vec2(v.x, 1.0) * v.y / ((r + 0.05) * (r + 0.05));
  }
  return s.y > 0.0 ? vec2(s.x / s.y, 1.0) : z;
}
float hash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
`;

// The shape of the Earth's surface when it is not a smooth ball (earth.js): how far a place is
// raised, in globe radii, and whether it has been cut away. Only programs built with SHAPED
// contain it; the plain globe and its trails compile and run as before.
export const EARTH_SHAPE = `
#ifdef SHAPED
uniform highp isampler2D uGround, uHeight;      // elevation and geoid; sea height
uniform vec4 uGridG, uGridH; uniform ivec2 uDimsG, uDimsH; uniform vec2 uSoG, uSoH;
uniform vec3 uDisp;          // globe radii per metre of elevation, geoid, sea height
uniform float uSea;          // water level, m: ground below it is drawn at it
uniform vec3 uRelief;        // as uDisp, for the light only: gives slopes too small to draw a shadow
uniform float uStep;         // radians between the samples of a slope
uniform vec4 uCutS, uCutT;   // cut: towards the viewer and width; along and half length (0: none)
uniform vec3 uCutM;          // middle of the cut
// Two int16 channels, bilinear over the corners that have data; z is their share of the weight.
vec4 weightedPair(ivec2 q, float weight) {
  vec2 valid = vec2(notEqual(q, ivec2(-32768)));
  return vec4(vec2(q) * valid, valid) * weight;
}
vec4 pairAt(highp isampler2D t, vec4 grid, ivec2 dims, vec2 so, vec2 ll) {
  float row = clamp((ll.x - grid.x) / grid.y, 0.0, float(dims.x - 1)), col = mod(ll.y - grid.z, 360.0) / grid.w;
  int r0 = min(int(row), dims.x - 2), c0 = int(col) % dims.y, c1 = (c0 + 1) % dims.y;
  float fr = row - float(r0), fc = fract(col);
  vec4 s = weightedPair(texelFetch(t, ivec2(c0, r0), 0).xy, (1.0-fr)*(1.0-fc))
         + weightedPair(texelFetch(t, ivec2(c1, r0), 0).xy, (1.0-fr)*fc)
         + weightedPair(texelFetch(t, ivec2(c0, r0+1), 0).xy, fr*(1.0-fc))
         + weightedPair(texelFetch(t, ivec2(c1, r0+1), 0).xy, fr*fc);
  return vec4(s.xy / max(s.zw, vec2(1e-12)) * so, s.zw);
}
float raisedAt(vec2 ll, vec3 k) {
  float r = 0.0;
  if (k.x != 0.0 || k.y != 0.0) { vec4 g = pairAt(uGround, uGridG, uDimsG, uSoG, ll); r += max(g.x, uSea) * k.x + g.y * k.y; }
  if (k.z != 0.0) r += pairAt(uHeight, uGridH, uDimsH, uSoH, ll).y * k.z;      // the second: carried on beneath the land (layers.js)
  return r;
}
float raised(vec3 n, vec3 k) { return raisedAt(xyzToLatLon(n), k); }
float lift(vec3 n) { return raised(n, uDisp); }
float slopeH(vec2 ll) { return raisedAt(ll, uRelief); }
bool inCut(vec3 n) {
  float s = dot(n, uCutS.xyz);
  return uCutT.w > 0.0 && s > 0.0 && s < uCutS.w && abs(atan2s(dot(n, uCutT.xyz), dot(n, uCutM))) < uCutT.w;
}
#endif
`;

// Between the globe and the flat map (uProj 2) the Earth is unrolled from the point opposite the
// map's centre: the surface is laid on an ever larger ball, s from 1 to 1/2, on which it covers an ever
// smaller part. At s = 1 that is the globe; at s = 1/2, seen from above, exactly the equal-area map.
export const UNROLL = `
uniform float uOpen;
vec3 unrolled(vec3 q) {               // q: unit vector in the frame of the map
  float c = atan(length(q.xy), q.z), s = 1.0 - 0.5 * uOpen;
  vec2 d = length(q.xy) > 1e-6 ? normalize(q.xy) : vec2(0.0);
  return vec3(d * sin(c * s) / s, (cos(c * s) - 1.0) / s + 1.0);
}
vec4 halfway(vec3 n, float over, mat4 mvp, mat3 b, vec4 view) {
  vec3 p = unrolled(n * b);
  vec4 a = mvp * vec4(b * p, 1.0);
  float e = smoothstep(0.0, 1.0, uOpen);
  vec2 flatAt = vec2((p.x - view.x) * view.z / view.w, (p.y - view.y) * view.z);
  return vec4(mix(a.xy / a.w, flatAt, e), -0.2 * p.z - over, 1.0);
}
float nearRim(vec3 n, mat3 b) { vec3 q = n * b; float s = 1.0 - 0.5 * uOpen; return min(smoothstep(-0.9990, -0.9975, q.z), smoothstep(0.0, 0.25, cos(atan(length(q.xy), q.z) * s) + 0.6 * uOpen)); }
`;

// Unit vector -> clip space, for the globe (perspective, uProj 0) or the flat ocean map
// (uProj 1: oblique Lambert azimuthal equal-area, see projection.js). `fade` is 0 where a
// point should not be seen: beyond the globe's limb, or at the flat map's torn edge.
export const PROJECT = EARTH_SHAPE + UNROLL + `
uniform mat4 uMVP;
uniform vec3 uEye;
uniform int uProj;
uniform vec4 uView;          // flat map: centre x, centre y, scale, aspect
uniform mat3 uBasis;         // flat map: columns right, up, centre
vec4 project(vec3 n, float radius, out float fade) {
  if (uProj == 0) {
    // Layers float a little above the surface. Close in that gap shrinks with the height of the
    // eye, or trails and markers would slide against the coast.
    float over = (radius - 1.0) * min(1.0, (length(uEye) - 1.0) / 0.35);
#ifdef SHAPED
    over = over * 2.0 + lift(n);
#endif
    vec3 p = n * (1.0 + over);
    fade = dot(n, normalize(uEye - p));
#ifdef SHAPED
    if (inCut(n)) fade = -1.0;
#endif
    return uMVP * vec4(p, 1.0);
  }
  if (uProj == 2) { fade = nearRim(n, uBasis); return halfway(n, 0.01, uMVP, uBasis, uView); }
  vec3 q = n * uBasis;
  fade = 1.2 * smoothstep(-0.9990, -0.9975, q.z) - 0.2;
  vec2 xy = q.xy * sqrt(2.0 / max(1.0 + q.z, 1e-6));
  return vec4((xy.x - uView.x) * uView.z / uView.w, (xy.y - uView.y) * uView.z, 0.0, 1.0);
}
// On the flat map a segment passing the edge would be drawn straight across the disc.
bool splitAcross(vec3 a, vec3 b) {
  if (uProj == 0) return false;
  vec3 p = a * uBasis, q = b * uBasis;
  return distance(p.xy * sqrt(2.0 / max(1.0 + p.z, 1e-6)), q.xy * sqrt(2.0 / max(1.0 + q.z, 1e-6))) > 1.0;
}
`;

// ---------------------------------------------------------------- globe
export const GLOBE_VS = HEADER + UNROLL + `
layout(location = 0) in vec3 aPos;   // same slot in every globe program. globe: unit vector; flat map: position on the disc (z = 0)
uniform mat4 uMVP;
uniform int uProj;
uniform vec4 uView;
uniform mat3 uBasis;
out vec3 vPos;
void main() {
  vPos = aPos;
  gl_Position = uProj == 0 ? uMVP * vec4(aPos, 1.0) : uProj == 2 ? halfway(aPos, 0.0, uMVP, uBasis, uView)
    : vec4((aPos.x - uView.x) * uView.z / uView.w, (aPos.y - uView.y) * uView.z, 0.9, 1.0);
}
`;

// The globe's fragment shader is built per use, because compiling the overlay code takes a
// few hundred milliseconds that a visitor who never opens an overlay should not wait for.
// kind: "PLAIN" (no field), "FIELD_MODES" (modes 1-3) or "VORTICITY" (mode 4).
export const globeFS = (kind) => GLOBE_FS.replace(HEADER, () => HEADER + `#define ${kind}\n`);
// The fine coast around one place (coast.js): 1 on land, 0 on water, -1 outside the window, soft across its edge.
export const NEAR = `
uniform sampler2D uNear; uniform vec3 uBox;      // west, south, size in degrees
vec2 nearLand(vec2 ll) {
  vec2 w = vec2(mod(ll.y - uBox.x, 360.0), ll.x - uBox.y) / uBox.z, e = min(w, 1.0 - w);
  return vec2(texture(uNear, w).r, uBox.x > 900.0 ? 0.0 : smoothstep(0.0, 0.01, min(e.x, e.y)));
}
`;
const GLOBE_FS = HEADER + COMMON + NEAR + `
in vec3 vPos;
uniform vec3 uEye;
uniform int uProj;
uniform mat3 uBasis;
uniform sampler2D uLand;
#ifndef PLAIN
uniform float uOnLand;      // how strongly the field shows over land
uniform sampler2D uRamp;
uniform FIELD uA0; uniform FIELD uA1;   // primary field (t0, t1)
uniform FIELD uB0; uniform FIELD uB1;   // reference field for error mode
uniform vec2 uSOA; uniform vec2 uSOB;   // scale, offset (int16 fields)
uniform float uW;
uniform vec4 uGrid; uniform ivec2 uDims;
uniform int uMode;          // 0 none, 1 speed of A, 2 |A - B| vector error, 3 diagnostic (unshaded |A|), 4 zeta / f of A
uniform float uRangeMax;
uniform float uOverlayAlpha;
#endif
out vec4 frag;
void main() {
  vec3 n;
  float r2 = dot(vPos.xy, vPos.xy);
  if (uProj != 1) n = normalize(vPos);
  else {                     // inverse of the equal-area map, see projection.js
    if (r2 > 4.0) discard;
    n = uBasis * vec3(sqrt(max(0.0, 1.0 - 0.25 * r2)) * vPos.xy, 1.0 - 0.5 * r2);
  }
  vec2 ll = xyzToLatLon(n);
  float land = texture(uLand, vec2((ll.y + 180.0) / 360.0, (90.0 - ll.x) / 180.0)).r;
  vec2 near = nearLand(ll);
  land = mix(land, near.x, near.y);
  vec3 ocean = vec3(0.012, 0.020, 0.031);
  vec3 ground = vec3(0.066, 0.071, 0.077);
  vec3 col = mix(ocean, ground, land);
#ifdef FIELD_MODES
  if (uMode == 3) {
    vec3 a = sampleBlend(uA0, uA1, uW, uGrid, uDims, ll, uSOA);
    float g = clamp(length(a.xy) / uRangeMax, 0.0, 1.0) * a.z;
    frag = vec4(g, g, g, 1.0);
    return;
  }
#endif
#ifdef VORTICITY
  {
    vec2 z = rossby(uA0, uA1, uW, uGrid, uDims, ll, uSOA); if (land < 0.99) z = rossbyToShore(z, uA0, uA1, uW, uGrid, uDims, ll, uSOA);
    vec3 c = texture(uRamp, vec2(0.5 + 0.5 * clamp(z.x / uRangeMax, -1.0, 1.0), 0.5)).rgb;
    col = mix(col, c, uOverlayAlpha * z.y * (1.0 - land));
  }
#endif
#ifdef FIELD_MODES
  {
    vec3 a = sampleBlend(uA0, uA1, uW, uGrid, uDims, ll, uSOA);
    if (uMode == 1 && uOnLand == 0.0 && land < 0.99) a = toShore(a, uA0, uA1, uW, uGrid, uDims, ll, uSOA);
    float v = 0.0, ok = a.z;
    if (uMode == 1) v = length(a.xy);
    else { vec3 b = sampleBlend(uB0, uB1, uW, uGrid, uDims, ll, uSOB); v = length(a.xy - b.xy); ok *= b.z; }
    float x = clamp(v / uRangeMax, 0.0, 1.0);
    vec3 c = texture(uRamp, vec2(x, 0.5)).rgb;
    // One encoding only: colour carries the value (the ramp's low end is near the
    // background), opacity is constant, slightly lower over land so land stays legible.
    float alpha = uOverlayAlpha * ok * mix(1.0, uOnLand, land);
    col = mix(col, c * 0.8, alpha);
  }
#endif
  if (uProj == 1) {
    frag = vec4(col + vec3(0.10, 0.13, 0.17) * smoothstep(3.97, 4.0, r2), 1.0);
    return;
  }
  if (uProj == 2) { frag = vec4(col, 1.0); return; }
  // Gentle limb darkening and a hairline atmosphere at the edge.
  vec3 view = normalize(uEye - vPos);
  float mu = max(dot(n, view), 0.0);
  col *= 0.55 + 0.45 * pow(mu, 0.35);
  col += vec3(0.05, 0.08, 0.11) * pow(1.0 - mu, 6.0);
  frag = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------- lines (graticule, coast)
export const LINE_VS = HEADER + COMMON + PROJECT + `
layout(location = 0) in vec2 aLatLon;
uniform float uRadius;
out float vFacing;
void main() { gl_Position = project(latLonToXyz(aLatLon.x, aLatLon.y), uRadius, vFacing); }
`;

export const LINE_FS = HEADER + `
in float vFacing;
uniform vec4 uColor;
out vec4 frag;
void main() { frag = vec4(uColor.rgb, uColor.a * smoothstep(-0.02, 0.25, vFacing)); }
`;

// ---------------------------------------------------------------- particles
export const QUAD_VS = HEADER + `
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

// State texel: (lat, lon, age in frames, speed m/s; speed < 0 marks an invalid cell).
export const ADVECT_FS = HEADER + COMMON + `
uniform sampler2D uState;
uniform FIELD uF0; uniform FIELD uF1; uniform vec2 uSO;
uniform float uW;
uniform vec4 uGrid; uniform ivec2 uDims;
uniform float uDt;          // seconds of drift per frame
uniform float uLifetime;    // frames
uniform float uDrop;        // random respawn probability per frame
uniform float uFrame;
uniform float uSeed;
#ifdef NEAR
uniform vec4 uCap;          // start particles only in this cap: centre, cos(radius)
#endif
out vec4 frag;

// Great-circle stepping on the unit sphere, as pelagos/advect.py: no latitude clamp,
// no 1/cos(lat) metric, valid across the poles.
vec3 eastAt(vec2 ll) { vec2 sl = sinCosP(ll.y * D2R); return vec3(-sl.x, 0.0, -sl.y); }
vec3 northAt(vec2 ll) {
  vec2 sp = sinCosP(ll.x * D2R), sl = sinCosP(ll.y * D2R);
  return vec3(-sp.x * sl.y, sp.y, sp.x * sl.x);
}
// 3D tangent velocity (m/s) at unit vector p; w = validity.
vec4 vel3(vec3 p) {
  vec2 ll = xyzToLatLon(p);
  vec3 f = sampleBlend(uF0, uF1, uW, uGrid, uDims, ll, uSO);
  return vec4(f.x * eastAt(ll) + f.y * northAt(ll), f.z);
}
vec3 moveGC(vec3 p, vec3 v, float dt) {
  float s = length(v);
  if (s < 1e-9) return p;
  float a = s * dt / EARTH_R;
  // Steps are tiny arcs (< 0.05 rad); a Taylor series is exact to float32 there, while
  // some GPUs' sin/cos are not (SwiftShader: 1 - cos(0.0037) off by 2.4x).
  float a2 = a * a;
  vec2 sc = sinCosP(a);
  float sa = a < 0.05 ? a * (1.0 - a2 / 6.0 * (1.0 - a2 / 20.0)) : sc.x;
  float ca = a < 0.05 ? 1.0 - a2 / 2.0 * (1.0 - a2 / 12.0) : sc.y;
  return normalize(ca * p + sa * (v / s));
}
// Parallel transport of tangent vector v from a to b along the great circle (Rodrigues).
vec3 transport(vec3 v, vec3 a, vec3 b) {
  vec3 k = cross(a, b);
  float c = dot(a, b);
  return c * v + cross(k, v) + dot(k, v) * k / (1.0 + c);
}

void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(uState, ij, 0);
  float age = s.z + 1.0;
  vec3 r = vec3(vec2(ij), uFrame + uSeed);
  vec3 p = latLonToXyz(s.x, s.y);
  vec4 v1 = vel3(p);
#ifdef NEAR
  // Particles outside the cap are out of sight: hand them over to it within a few frames.
  float drop = dot(p, uCap.xyz) < uCap.w ? 0.08 : uDrop;
#else
  float drop = uDrop;
#endif
  bool respawn = age > uLifetime || v1.w < 0.5 || hash(r) < drop;
  if (!respawn) {
    // RK2 midpoint, as pelagos/advect.py step_rk2. A particle whose midpoint or end
    // samples as missing (land, outside coverage) is respawned rather than drawn into it.
    vec3 pm = moveGC(p, v1.xyz, 0.5 * uDt);
    vec4 v2 = vel3(pm);
    if (v2.w > 0.5) {
      vec3 q = moveGC(p, transport(v2.xyz, pm, p), uDt);
      if (vel3(q).w > 0.5) {
        frag = vec4(xyzToLatLon(q), age, length(v1.xyz));
        return;
      }
    }
  }
  // Respawn: uniform on the sphere; up to 4 candidates, keeping the first with data.
  vec2 cand = vec2(0.0);
#ifdef NEAR
  vec3 capE = normalize(cross(abs(uCap.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), uCap.xyz)), capN = cross(uCap.xyz, capE);
#endif
  float spd = -1.0;
  for (int k = 0; k < 4; k++) {
    vec3 rk = r + float(k) * 101.0;
#ifdef NEAR
    float z = mix(uCap.w, 1.0, hash(rk + 17.0));
    vec2 a = sinCosP(6.28318530718 * hash(rk + 41.0) - 3.14159265359) * sqrt(max(0.0, 1.0 - z * z));
    cand = xyzToLatLon(normalize(z * uCap.xyz + a.x * capE + a.y * capN));
#else
    cand = vec2(asin(2.0 * hash(rk + 17.0) - 1.0) / D2R, 360.0 * hash(rk + 41.0) - 180.0);
#endif
    vec3 f = sampleBlend(uF0, uF1, uW, uGrid, uDims, cand, uSO);
    if (f.z > 0.5) { spd = length(f.xy); break; }
  }
  // First spawn gets a random age so lifetimes are staggered from the start. A particle
  // with no valid candidate stays hidden (speed -1) and retries next frame.
  float startAge = s.z > 1e8 ? floor(hash(r + 7.0) * uLifetime) : 0.0;
  frag = vec4(cand, spd < 0.0 ? uLifetime : startAge, spd);
}
`;

// Switch on an #ifdef part. Works before or after int16Fields.
export const define = (src, name) => src.replace("#version 300 es\n", `#version 300 es\n#define ${name}\n`);

export const COPY_FS = HEADER + `
uniform sampler2D uSrc;
out vec4 frag;
void main() { frag = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0); }
`;

// Trails: one line segment per (particle, history step); history is a ring of K layers.
// Two forms. GL_LINES are one device pixel wide whatever the screen, which on a phone with two
// or three device pixels per CSS pixel is a third as wide as intended. WIDE draws each segment
// as a quad of uWidth device pixels instead: an instance per segment, four corners each.
export const TRAIL_VS = HEADER + COMMON + PROJECT + NEAR + `
uniform sampler2DArray uHist;
uniform int uSide;          // particles per texture side
uniform int uK;             // history length
uniform int uHead;          // layer holding the newest state
uniform float uRadius;
uniform float uSpeedMax;
out float vAlpha;
out float vSpeed;
#ifdef WIDE
uniform vec2 uViewport;      // device pixels
uniform float uWidth;
out float vSide;
#endif
void main() {
  int segs = uK - 1;
#ifdef WIDE
  int id = gl_InstanceID * 2 + (gl_VertexID & 1);
#else
  int id = gl_VertexID;
#endif
  int p = id / (2 * segs);
  int rem = id - p * 2 * segs;
  int seg = rem / 2;
  int j = seg + (rem & 1);                 // 0 = newest
  ivec2 ij = ivec2(p % uSide, p / uSide);
  int layer = (uHead - j + uK) % uK;
  int layerNewer = (uHead - seg + uK) % uK;
  int layerOlder = (uHead - seg - 1 + uK) % uK;
  vec4 s = texelFetch(uHist, ivec3(ij, layer), 0);
  vec4 sn = texelFetch(uHist, ivec3(ij, layerNewer), 0);
  vec4 so = texelFetch(uHist, ivec3(ij, layerOlder), 0);
  // A segment is drawn only if both ends belong to the same particle life.
  bool contiguous = abs(sn.z - so.z - 1.0) < 0.01 && sn.w >= 0.0 && so.w >= 0.0;
#ifdef SHORE
  // Water does not run over the land that is drawn: the model's coast is coarser than it.
  if (contiguous) { vec2 a = nearLand(sn.xy), b = nearLand(so.xy); contiguous = max(a.x * a.y, b.x * b.y) < 0.5; }
#endif
  float facing;
#ifdef WIDE
  vec3 near = latLonToXyz(s.x, s.y), other = j == seg ? latLonToXyz(so.x, so.y) : latLonToXyz(sn.x, sn.y);
  if (contiguous) contiguous = !splitAcross(near, other);
  float f2;
  vec4 a = project(near, uRadius, facing), b = project(other, uRadius, f2);
  vec2 d = (b.xy / b.w - a.xy / a.w) * uViewport * (j == seg ? 1.0 : -1.0);   // the same way at both ends
  d = length(d) > 1e-4 ? normalize(d) : vec2(1.0, 0.0);
  vSide = (float(gl_VertexID >> 1) * 2.0 - 1.0) * 0.5 * (uWidth + 1.0);   // half a pixel of soft edge each side
  a.xy += vec2(-d.y, d.x) * vSide * 2.0 / uViewport * a.w;
  gl_Position = contiguous ? a : vec4(2.0, 2.0, 2.0, 1.0);
#else
  gl_Position = project(latLonToXyz(s.x, s.y), uRadius, facing);
  if (contiguous) contiguous = !splitAcross(latLonToXyz(sn.x, sn.y), latLonToXyz(so.x, so.y));
#endif
  float fade = 1.0 - float(j) / float(segs);
  float ageIn = clamp(sn.z / 6.0, 0.0, 1.0);
  vAlpha = contiguous ? fade * ageIn * smoothstep(0.0, 0.2, facing) : 0.0;
  vSpeed = sn.w / uSpeedMax;
}
`;

export const TRAIL_FS = HEADER + `
in float vAlpha;
in float vSpeed;
uniform sampler2D uRamp;
uniform float uOpacity;
uniform float uFloor;       // minimum colour-ramp position so slow flow keeps a hue
uniform float uGamma;       // brightness curve: <1 lifts slow flow (skewed speed distributions)
#ifdef WIDE
uniform float uWidth;
in float vSide;
#endif
out vec4 frag;
void main() {
  if (vAlpha <= 0.0) discard;
  float x = clamp(vSpeed, 0.0, 1.0);
  vec3 c = texture(uRamp, vec2(max(x, uFloor), 0.5)).rgb;
  frag = vec4(c, vAlpha * uOpacity * (0.18 + 0.82 * pow(x, uGamma)));
#ifdef WIDE
  frag.a *= clamp(0.5 * uWidth + 0.5 - abs(vSide), 0.0, 1.0);
#endif
}
`;
