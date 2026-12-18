// GLSL sources. The field sampling and advection here are the GPU versions of
// pelagos/interp.py and pelagos/advect.py (same grid convention, same RK2 scheme,
// same "missing if any corner is missing" rule, same pole clamp).
import { SPILHAUS_GLSL } from "./projection.js";

export const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArray;
`;

export const COMMON = `
const float PI = 3.141592653589793;
const float D2R = PI / 180.0;
const float EARTH_R = 6371000.0;
const float MAX_ABS_LAT = 89.5;

vec3 latLonToXyz(float lat, float lon) {
  float p = lat * D2R, l = lon * D2R, c = cos(p);
  return vec3(c * cos(l), sin(p), -c * sin(l));
}
// atan(y, x) with the quadrant chosen by comparisons, which treat -0.0 as 0.0. Some GLSL
// implementations (SwiftShader) return the built-in atan(-0.0, x) off by 180°; mesh edges
// on the 0° and 180° meridians produce exactly -0.0, which drew a one-pixel seam there.
float atan2s(float y, float x) {
  const float PI = 3.14159265358979;
  if (x == 0.0 && y == 0.0) return 0.0;
  if (abs(x) >= abs(y)) {
    float a = atan(y / x);
    return x > 0.0 ? a : (y < 0.0 ? a - PI : a + PI);
  }
  return (y > 0.0 ? 0.5 * PI : -0.5 * PI) - atan(x / y);
}
vec2 xyzToLatLon(vec3 q) {
  vec3 n = normalize(q);
  return vec2(asin(clamp(n.y, -1.0, 1.0)) / D2R, atan2s(-n.z, n.x) / D2R);
}
float wrapLon(float lon) { return mod(lon + 180.0, 360.0) - 180.0; }

// grid = (lat0, dlat, lon0, dlon); dims = (nlat, nlon)
// Supports both longitude-periodic global grids and bounded regional grids.
vec3 sampleField(sampler2D tex, vec4 grid, ivec2 dims, vec2 latlon) {
  float rawRow = (latlon.x - grid.x) / grid.y;
  float inside = (rawRow >= -1e-4 && rawRow <= float(dims.x - 1) + 1e-4) ? 1.0 : 0.0;
  float row = clamp(rawRow, 0.0, float(dims.x - 1));
  int r0 = clamp(int(floor(row)), 0, dims.x - 2);
  float fr = row - float(r0);
  bool isPeriodic = abs(abs(grid.w) * float(dims.y) - 360.0) < 1e-2;
  int c0, c1;
  float fc;
  if (isPeriodic) {
    float col = mod(latlon.y - grid.z, 360.0) / grid.w;
    c0 = int(floor(col));
    fc = col - float(c0);
    c0 = ((c0 % dims.y) + dims.y) % dims.y;
    c1 = (c0 + 1) % dims.y;
  } else {
    float span = abs(grid.w) * float(dims.y - 1);
    float dl = grid.w >= 0.0 ? mod(latlon.y - grid.z, 360.0) : mod(grid.z - latlon.y, 360.0);
    if (dl > 0.5 * (360.0 + span)) dl -= 360.0;
    float rawCol = dl / abs(grid.w);
    if (rawCol < -1e-4 || rawCol > float(dims.y - 1) + 1e-4) inside = 0.0;
    float col = clamp(rawCol, 0.0, float(dims.y - 1));
    c0 = clamp(int(floor(col)), 0, dims.y - 2);
    fc = col - float(c0);
    c1 = c0 + 1;
  }
  vec4 a = texelFetch(tex, ivec2(c0, r0), 0), b = texelFetch(tex, ivec2(c1, r0), 0);
  vec4 c = texelFetch(tex, ivec2(c0, r0 + 1), 0), d = texelFetch(tex, ivec2(c1, r0 + 1), 0);
  vec2 uv = mix(mix(a.xy, b.xy, fc), mix(c.xy, d.xy, fc), fr);
  float valid = a.z * b.z * c.z * d.z * inside;
  return vec3(uv, valid);
}
vec3 sampleBlend(sampler2D t0, sampler2D t1, float w, vec4 grid, ivec2 dims, vec2 latlon) {
  vec3 a = sampleField(t0, grid, dims, latlon), b = sampleField(t1, grid, dims, latlon);
  return vec3(mix(a.xy, b.xy, w), a.z * b.z);
}
float hash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
`;

// ---------------------------------------------------------------- globe
export const GLOBE_VS = HEADER + `
in vec3 aPos;
uniform mat4 uMVP;
uniform int uProj;
out vec3 vPos;
out vec2 vNdc;
void main() {
  vPos = aPos;
  vNdc = aPos.xy;
  gl_Position = uProj == 1 ? vec4(aPos.xy, 0.0, 1.0) : (uMVP * vec4(aPos, 1.0));
}
`;

export const GLOBE_FS = HEADER + COMMON + SPILHAUS_GLSL + `
in vec3 vPos;
in vec2 vNdc;
uniform vec3 uEye;
uniform int uProj;
uniform vec4 uOceanView;    // (panX, panY, zoom, aspect)
uniform sampler2D uLand;
uniform sampler2D uRamp;
uniform sampler2D uA0; uniform sampler2D uA1;   // primary field (t0, t1)
uniform sampler2D uB0; uniform sampler2D uB1;   // secondary field (ref or ocean)
uniform float uW;
uniform float uWB;
uniform vec4 uGrid; uniform ivec2 uDims;
uniform vec4 uGridB; uniform ivec2 uDimsB;
uniform int uMode;          // 0 none, 1 speed, 2 |A-B|, 3 diag, 4 vorticity/f, 5 wind work, 6 Ekman angle
uniform float uRangeMax;
uniform float uOverlayAlpha;
out vec4 frag;
void main() {
  vec3 n;
  float r2 = 0.0;
  if (uProj == 1) {
    vec2 xy = vec2(vNdc.x * uOceanView.w, vNdc.y) / uOceanView.z + uOceanView.xy;
    r2 = dot(xy, xy);
    if (r2 > 4.0) {
      frag = vec4(0.016, 0.024, 0.039, 1.0);
      return;
    }
    n = spilhausInverse(xy);
  } else {
    n = normalize(vPos);
  }
  vec2 ll = xyzToLatLon(n);
  float land = texture(uLand, vec2((ll.y + 180.0) / 360.0, (90.0 - ll.x) / 180.0)).r;
  vec3 ocean = vec3(0.012, 0.020, 0.031);
  vec3 ground = vec3(0.066, 0.071, 0.077);
  vec3 col = mix(ocean, ground, land);
  if (uMode == 3) {
    vec3 a = sampleBlend(uA0, uA1, uW, uGrid, uDims, ll);
    float g = clamp(length(a.xy) / uRangeMax, 0.0, 1.0) * a.z;
    frag = vec4(g, g, g, 1.0);
    return;
  }
  if (uMode == 1 || uMode == 2) {
    vec3 a = sampleBlend(uA0, uA1, uW, uGrid, uDims, ll);
    float v = 0.0, ok = a.z;
    if (uMode == 1) v = length(a.xy);
    else { vec3 b = sampleBlend(uB0, uB1, uW, uGrid, uDims, ll); v = length(a.xy - b.xy); ok *= b.z; }
    float x = clamp(v / uRangeMax, 0.0, 1.0);
    vec3 c = texture(uRamp, vec2(x, 0.5)).rgb;
    float alpha = uOverlayAlpha * ok * mix(1.0, 0.8, land);
    col = mix(col, c * 0.8, alpha);
  } else if (uMode == 4) {
    vec2 llE = vec2(ll.x, wrapLon(ll.y + uGrid.w)), llW = vec2(ll.x, wrapLon(ll.y - uGrid.w));
    vec2 llN = vec2(min(89.5, ll.x + uGrid.y), ll.y), llS = vec2(max(-89.5, ll.x - uGrid.y), ll.y);
    vec3 c0 = sampleBlend(uA0, uA1, uW, uGrid, uDims, ll);
    vec3 cE = sampleBlend(uA0, uA1, uW, uGrid, uDims, llE), cW = sampleBlend(uA0, uA1, uW, uGrid, uDims, llW);
    vec3 cN = sampleBlend(uA0, uA1, uW, uGrid, uDims, llN), cS = sampleBlend(uA0, uA1, uW, uGrid, uDims, llS);
    float ok = c0.z * cE.z * cW.z * cN.z * cS.z * (1.0 - land);
    float cosLat = max(cos(ll.x * D2R), 0.05);
    float dx = EARTH_R * cosLat * 2.0 * abs(uGrid.w) * D2R;
    float dy = EARTH_R * 2.0 * abs(uGrid.y) * D2R;
    float zeta = (cE.y - cW.y) / dx - (cN.x - cS.x) / dy + c0.x * tan(clamp(ll.x, -85.0, 85.0) * D2R) / EARTH_R;
    float fCor = max(abs(2.0 * 7.2921e-5 * sin(ll.x * D2R)), 1e-5);
    float ro = zeta / fCor;
    float eqMask = smoothstep(3.0, 9.0, abs(ll.x));
    float sgn = clamp(ro / uRangeMax, -1.0, 1.0);
    vec3 c = texture(uRamp, vec2(0.5 + 0.5 * sgn, 0.5)).rgb;
    float alpha = uOverlayAlpha * ok * eqMask * smoothstep(0.03, 0.25, abs(sgn));
    col = mix(col, c * 0.95, alpha);
  } else if (uMode == 5) {
    vec3 w = sampleBlend(uA0, uA1, uW, uGrid, uDims, ll);
    vec3 o = sampleBlend(uB0, uB1, uWB, uGridB, uDimsB, ll);
    float ok = w.z * o.z * (1.0 - land);
    vec2 tau = 1.225 * 1.3e-3 * length(w.xy) * w.xy;
    float pw = dot(tau, o.xy);
    float mag = sqrt(min(1.0, abs(pw) / uRangeMax));
    float sgn = pw >= 0.0 ? mag : -mag;
    vec3 c = texture(uRamp, vec2(0.5 + 0.5 * sgn, 0.5)).rgb;
    float alpha = uOverlayAlpha * ok * smoothstep(0.04, 0.32, mag);
    col = mix(col, c * 0.95, alpha);
  } else if (uMode == 6) {
    vec3 w = sampleBlend(uA0, uA1, uW, uGrid, uDims, ll);
    vec3 o = sampleBlend(uB0, uB1, uWB, uGridB, uDimsB, ll);
    float ok = w.z * o.z * (1.0 - land) * smoothstep(3.0, 9.0, length(w.xy)) * smoothstep(0.05, 0.18, length(o.xy));
    float deg = atan2s(w.x * o.y - w.y * o.x, dot(w.xy, o.xy)) / D2R;
    float sgn = clamp(deg / uRangeMax, -1.0, 1.0);
    vec3 c = texture(uRamp, vec2(0.5 + 0.5 * sgn, 0.5)).rgb;
    float alpha = uOverlayAlpha * ok * smoothstep(0.03, 0.22, abs(sgn));
    col = mix(col, c * 0.92, alpha);
  }
  if (uProj == 0) {
    // Gentle limb darkening and a hairline atmosphere at the edge.
    vec3 view = normalize(uEye - vPos);
    float mu = max(dot(n, view), 0.0);
    col *= 0.55 + 0.45 * pow(mu, 0.35);
    col += vec3(0.05, 0.08, 0.11) * pow(1.0 - mu, 6.0);
  } else {
    col += vec3(0.07, 0.10, 0.14) * smoothstep(3.96, 4.0, r2);
  }
  frag = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------- lines (graticule, coast)
export const LINE_VS = HEADER + COMMON + SPILHAUS_GLSL + `
in vec2 aLatLon;
uniform mat4 uMVP;
uniform float uRadius;
uniform vec3 uEye;
uniform int uProj;
uniform vec4 uOceanView;
out float vFacing;
void main() {
  vec3 unit = latLonToXyz(aLatLon.x, aLatLon.y);
  if (uProj == 1) {
    vFacing = 1.0;
    gl_Position = spilhausClip(unit, uOceanView);
    return;
  }
  vec3 p = unit * uRadius;
  vFacing = dot(normalize(p), normalize(uEye - p));
  gl_Position = uMVP * vec4(p, 1.0);
}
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
uniform sampler2D uF0; uniform sampler2D uF1;
uniform float uW;
uniform vec4 uGrid; uniform ivec2 uDims;
uniform float uDt;          // seconds of drift per frame
uniform float uLifetime;    // frames
uniform float uDrop;        // random respawn probability per frame
uniform float uFrame;
uniform float uSeed;
out vec4 frag;

vec2 displace(vec2 ll, vec2 uv, float dt) {
  float dlat = uv.y * dt / EARTH_R / D2R;
  float coslat = max(cos(ll.x * D2R), cos(MAX_ABS_LAT * D2R));
  float dlon = uv.x * dt / (EARTH_R * coslat) / D2R;
  return vec2(clamp(ll.x + dlat, -MAX_ABS_LAT, MAX_ABS_LAT), wrapLon(ll.y + dlon));
}

void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(uState, ij, 0);
  vec2 ll = s.xy;
  float age = s.z + 1.0;
  vec3 r = vec3(vec2(ij), uFrame + uSeed);
  vec3 f1 = sampleBlend(uF0, uF1, uW, uGrid, uDims, ll);
  bool respawn = age > uLifetime || f1.z < 0.5 || hash(r) < uDrop;
  if (respawn) {
    float lat = asin(2.0 * hash(r + 17.0) - 1.0) / D2R;   // uniform on the sphere
    float lon = 360.0 * hash(r + 41.0) - 180.0;
    vec3 f = sampleBlend(uF0, uF1, uW, uGrid, uDims, vec2(lat, lon));
    // First spawn gets a random age so lifetimes are staggered from the start.
    float startAge = s.z > 1e8 ? floor(hash(r + 7.0) * uLifetime) : 0.0;
    frag = vec4(lat, lon, startAge, f.z > 0.5 ? length(f.xy) : -1.0);
    return;
  }
  // RK2 midpoint, as pelagos/advect.py step_rk2
  vec2 mid = displace(ll, f1.xy, 0.5 * uDt);
  vec3 f2 = sampleBlend(uF0, uF1, uW, uGrid, uDims, mid);
  vec2 nll = displace(ll, f2.z > 0.5 ? f2.xy : f1.xy, uDt);
  vec3 fn = sampleBlend(uF0, uF1, uW, uGrid, uDims, nll);
  frag = vec4(nll, age, fn.z > 0.5 ? length(f1.xy) : -1.0);
}
`;

export const COPY_FS = HEADER + `
uniform sampler2D uSrc;
out vec4 frag;
void main() { frag = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0); }
`;

// Trails: one line segment per (particle, history step); history is a ring of K layers.
export const TRAIL_VS = HEADER + COMMON + SPILHAUS_GLSL + `
uniform sampler2DArray uHist;
uniform int uSide;          // particles per texture side
uniform int uK;             // history length
uniform int uHead;          // layer holding the newest state
uniform mat4 uMVP;
uniform float uRadius;
uniform float uSpeedMax;
uniform vec3 uEye;
uniform int uProj;
uniform vec4 uOceanView;
out float vAlpha;
out float vSpeed;
void main() {
  int segs = uK - 1;
  int id = gl_VertexID;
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
  if (!contiguous) {
    vAlpha = 0.0;
    vSpeed = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float fade = 1.0 - float(j) / float(segs);
  float ageIn = clamp(sn.z / 6.0, 0.0, 1.0);
  if (uProj == 1) {
    vec3 pN = latLonToXyz(sn.x, sn.y), pO = latLonToXyz(so.x, so.y);
    if (dot(pN, SP_POLE) < -0.92 || dot(pO, SP_POLE) < -0.92 ||
        length(spilhausForward(pN) - spilhausForward(pO)) > 0.35) {
      vAlpha = 0.0; vSpeed = 0.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return;
    }
    vec3 unit = latLonToXyz(s.x, s.y);
    vAlpha = fade * ageIn;
    vSpeed = sn.w / uSpeedMax;
    gl_Position = spilhausClip(unit, uOceanView);
    return;
  }
  vec3 pos = latLonToXyz(s.x, s.y) * uRadius;
  float facing = dot(normalize(pos), normalize(uEye - pos));
  vAlpha = fade * ageIn * smoothstep(0.0, 0.2, facing);
  vSpeed = sn.w / uSpeedMax;
  gl_Position = uMVP * vec4(pos, 1.0);
}
`;

export const TRAIL_FS = HEADER + `
in float vAlpha;
in float vSpeed;
uniform sampler2D uRamp;
uniform float uOpacity;
uniform float uFloor;       // minimum colour-ramp position so slow flow keeps a hue
uniform float uGamma;       // brightness curve: <1 lifts slow flow (skewed speed distributions)
out vec4 frag;
void main() {
  if (vAlpha <= 0.0) discard;
  float x = clamp(vSpeed, 0.0, 1.0);
  vec3 c = texture(uRamp, vec2(max(x, uFloor), 0.5)).rgb;
  frag = vec4(c, vAlpha * uOpacity * (0.18 + 0.82 * pow(x, uGamma)));
}
`;
