// The cut: pull a thread across the globe, let go, and the Earth opens along it.
//
// A notch is taken out of the near side (EARTH_SHAPE, inCut) and closed with a wall on which the
// water, the seafloor and the rock under it are drawn from the elevation layer, and earthquakes
// near the plane. The wall stands in the real plane through both ends and the Earth's centre.
// Heights on it are drawn `scale` times too tall: at first as much as fits, at most down to 1,
// where the ocean is a film and the earthquakes are at their true depth.
import { programLater, floatTexture, bindTex } from "./gl.js";
import { latLonToXyz, xyzToLatLon, tangents, EARTH_RADIUS_M } from "./geo.js";
import { HEADER } from "./shaders.js";

const R = EARTH_RADIUS_M, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
export const CUT_KM = [300, 11000];       // shortest and longest cut
export const QUAKE_KM = 200;              // earthquakes this close to the plane are shown on it
const COLS = 1024;

// The frame of a cut between two places, or null when it is too short. m: middle; t: along it, to
// the right as seen; s: towards the viewer; half: half its angle; depth, width: of the notch.
// West is on the left; on a cut that runs north-south, south is.
export function cutFrame([lat0, lon0], [lat1, lon1]) {
  const a = latLonToXyz(lat0, lon0), b = latLonToXyz(lat1, lon1), angle = Math.acos(clamp(dot(a, b), -1, 1));
  if (angle * R / 1000 < CUT_KM[0] || angle > 3.0) return null;
  const m = unit(a.map((v, i) => v + b[i])), [east, north] = tangents(m);
  let t = unit(b.map((v, i) => v - a[i]));
  const e = dot(t, east);
  if (Math.abs(e) > 0.12 ? e < 0 : dot(t, north) < 0) t = t.map((v) => -v);
  const half = Math.min(angle, CUT_KM[1] * 1000 / R) / 2, depth = clamp(0.9 * half, 0.02, 0.2);
  return { m, t, s: cross(t, m), half, depth, width: Math.min(0.9, 1.9 * depth), km: (2 * half * R) / 1000 };
}
export const alongCut = (f, phi) => f.m.map((v, i) => v * Math.cos(phi) + f.t[i] * Math.sin(phi));

// Elevation (m) and whatever else `read(lat, lon)` gives, at n places along the cut.
export function cutProfile(f, read, n = COLS) {
  return Array.from({ length: n }, (_, i) => {
    const [lat, lon] = xyzToLatLon(...alongCut(f, (2 * i / (n - 1) - 1) * f.half));
    return { km: (i / (n - 1)) * f.km, lat, lon, ...read(lat, lon) };
  });
}

// Earthquakes within QUAKE_KM of the plane and between its ends: [phi, depth km, magnitude].
export function quakesNear(f, events) {
  const out = [], far = Math.sin((QUAKE_KM * 1000) / R);
  for (const [lat, lon, km, mag] of events) {
    const p = latLonToXyz(lat, lon), phi = Math.atan2(dot(p, f.t), dot(p, f.m));
    if (Math.abs(dot(p, f.s)) < far && Math.abs(phi) < f.half) out.push([phi, km, mag]);
  }
  return out;
}

// The same cut, deep enough for its earthquakes as long as it does not become a shaft.
export function reachDown(f, quakes) {
  const need = (1.06 * Math.max(0, ...quakes.map((q) => q[1])) * 1000) / R, depth = Math.max(f.depth, Math.min(need, 0.2, 1.4 * f.half));
  return { ...f, depth, width: Math.min(0.9, 1.9 * depth) };
}
export const onWall = (f, quakes) => quakes.filter((q) => q[1] * 1000 < f.depth * R);

const FRAME = `
uniform mat4 uMVP;
uniform vec3 uM, uT, uS;
uniform float uHalf, uOpen, uDepth, uWidth, uScale;
vec3 at(float phi) { return uM * cos(phi) + uT * sin(phi); }
`;
const WALL_VS = HEADER + FRAME + `
uniform int uPart;                 // 0 the wall, 1 the slope in front of it, 2 and 3 its ends
out vec2 vX;                       // share of the length; radius
out float vDark;
void main() {
  float i = float(gl_VertexID / 2) / 128.0, low = float(gl_VertexID & 1), h = uHalf * uOpen;
  vec3 p;
  vDark = 0.0; vX = vec2(0.0);
  if (uPart < 2) {
    float phi = (2.0 * i - 1.0) * h;
    vec3 u = at(phi);
    if (uPart == 0) { float r = mix(1.16, 1.0 - uDepth, low); p = u * r; vX = vec2(0.5 + 0.5 * phi / uHalf, r); }
    else { p = low > 0.5 ? u * (1.0 - uDepth) : u * sqrt(1.0 - uWidth * uWidth) + uS * uWidth; vDark = low; }
  } else {
    vec3 u = at(uPart == 2 ? -h : h), edge = u * sqrt(1.0 - uWidth * uWidth) + uS * uWidth;
    float a = i * asin(uWidth);
    p = low > 0.5 ? mix(u * (1.0 - uDepth), edge, i) : u * cos(a) + uS * sin(a);
    vDark = 0.6 * low;
  }
  gl_Position = uMVP * vec4(p, 1.0);
}
`;
const WALL_FS = HEADER + `
in vec2 vX; in float vDark;
uniform int uPart;
uniform sampler2D uProfile;
uniform float uScale, uRule, uPx, uProbe;
out vec4 frag;
float line(float d, float w) { return 1.0 - smoothstep(0.5 * w * uPx, 0.5 * w * uPx + 1.0, abs(d)); }
void main() {
  if (uPart > 0) { frag = vec4(mix(vec3(0.070, 0.064, 0.060), vec3(0.022, 0.021, 0.022), vDark), 1.0); return; }
  float c = clamp(vX.x, 0.0, 1.0) * ${(COLS - 1).toFixed(1)}, i = min(floor(c), ${(COLS - 2).toFixed(1)});
  float ground = mix(texelFetch(uProfile, ivec2(int(i), 0), 0).r, texelFetch(uProfile, ivec2(int(i) + 1, 0), 0).r, c - i);
  float z = (vX.y - 1.0) * ${R.toFixed(1)} / uScale, px = max(fwidth(z), 1e-3), slope = max(1.0, length(vec2(dFdx(ground), dFdy(ground))) / px);
  float over = (z - max(ground, 0.0)) / px;
  if (over > 1.5) discard;
  bool wet = z < 0.0 && z > ground;
  float d = -z;
  vec3 rock = mix(vec3(0.205, 0.165, 0.135), vec3(0.085, 0.072, 0.068), 1.0 - exp(-max(0.0, ground - z) * uScale / ${(0.06 * R).toFixed(1)}));
  vec3 water = mix(vec3(0.10, 0.36, 0.44), vec3(0.018, 0.060, 0.115), 1.0 - exp(-d / 2200.0));
  vec3 col = mix(rock, water, smoothstep(-0.5, 0.5, (z - ground) / px / slope) * step(z, 0.0));
  // Depth, every uRule metres, so that the wall can be read without an axis.
  float k = d / uRule;
  if (d > 0.5 * uRule) col += vec3(0.5, 0.6, 0.7) * 0.16 * line((fract(k - 0.5) - 0.5) * uRule / px, 1.0);
  col = mix(col, vec3(0.95, 0.86, 0.66), line((z - ground) / px / slope, 1.4) * 0.95);
  if (ground < 0.0) col = mix(col, vec3(0.60, 0.84, 0.88), line(z / px, 1.0) * 0.8);
  if (uProbe >= 0.0) col = mix(col, vec3(1.0), 0.6 * line((vX.x - uProbe) / max(fwidth(vX.x), 1e-7), 1.0));
  frag = vec4(col, 1.0 - smoothstep(0.0, 1.5, over));
}
`;
const QUAKE_VS = HEADER + FRAME + `
layout(location = 0) in vec3 aQ;   // phi, depth km, magnitude
uniform float uSize;
out float vShow;
void main() {
  float r = 1.0 - aQ.y * 1000.0 * uScale / ${R.toFixed(1)};
  vShow = step(1.0 - uDepth, r) * step(abs(aQ.x), uHalf * uOpen);
  gl_Position = uMVP * vec4(at(aQ.x) * r + uS * 0.0012, 1.0);
  gl_PointSize = uSize * (5.0 + 6.0 * max(0.0, aQ.z - 4.0));
}
`;
const QUAKE_FS = HEADER + `
in float vShow;
out vec4 frag;
void main() {
  float d = length(gl_PointCoord * 2.0 - 1.0), a = vShow * (0.30 * step(d, 0.95) + 0.7 * smoothstep(0.62, 0.78, d) * (1.0 - smoothstep(0.9, 1.0, d)));
  if (a < 0.02) discard;
  frag = vec4(1.0, 0.55, 0.30, a);
}
`;
export const CUT_SOURCES = [[WALL_VS, WALL_FS], [QUAKE_VS, QUAKE_FS]];

export class Cut {
  constructor(gl, cam) {
    Object.assign(this, { gl, cam });
    this.wall = programLater(gl, WALL_VS, WALL_FS);
    this.dots = programLater(gl, QUAKE_VS, QUAKE_FS);
    this.vao = gl.createVertexArray();
    this.f = null;
    this.probe = null;                    // share of the length
  }
  get ready() { return !!(this.wall() && this.dots()); }
  get active() { return !!this.f; }

  // frame: cutFrame; profile: cutProfile, with `ground` in metres; quakes: [[phi, km, mag]].
  // share: how much of the screen's width the cut may take.
  open(frame, profile, quakes, { share = 0.74 } = {}) {
    this.shut(true);
    const gl = this.gl;
    Object.assign(this, { f: frame, profile, quakes, closing: false, t: 0, probe: null, share });
    const z = profile.map((p) => p.ground), low = Math.min(...z, -200);
    this.most = clamp((0.93 * frame.depth * R) / Math.max(1200, -low), 1, 400);     // tallest drawing that fits
    this.scale = this.goal = this.most;
    const a = new Float32Array(4 * COLS);
    z.forEach((v, i) => (a[4 * i] = v));
    this.tex = floatTexture(gl, COLS, 1, a);
    this.qVAO = gl.createVertexArray(); this.qBuf = gl.createBuffer();
    gl.bindVertexArray(this.qVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.qBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(quakes.flat()), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.view = { az: 0, el: 0.46, zoom: 1 };
    this.cam.pose = { mix: 0, up: frame.m, turn: (dx, dy) => { this.view.az = clamp(this.view.az - dx * 0.004, -0.9, 0.9); this.view.el = clamp(this.view.el + dy * 0.004, 0.12, 1.35); },
      zoom: (k) => { this.view.zoom = clamp(this.view.zoom * k, 0.35, 2.2); } };
    this._aim();
  }

  // Close it: the wall shuts and the camera goes back to its orbit.
  shut(now = false) {
    if (!this.f) return;
    this.closing = true; this.goal = this.most;
    if (now) this._end();
  }
  _end() {
    const gl = this.gl;
    gl.deleteTexture(this.tex); gl.deleteBuffer(this.qBuf); gl.deleteVertexArray(this.qVAO);
    this.f = null; this.cam.pose = null; this.onEnd?.();
  }

  toScale(x) { this.goal = clamp(x, 1, this.most); }

  _aim() {
    const { f, view: v } = this, c = this.cam.canvas, aspect = (c.clientWidth || 1) / (c.clientHeight || 1), tan = Math.tan(Math.PI / 12);
    const dist = v.zoom * Math.max(Math.sin(f.half) / (tan * aspect * this.share), (1.1 * f.depth + 0.5 * (1 - Math.cos(f.half))) / (tan * 0.62));
    const target = f.m.map((x) => x * (1 - 0.42 * f.depth - 0.35 * (1 - Math.cos(f.half))));
    const side = f.s.map((x, i) => x * Math.cos(v.az) + f.t[i] * Math.sin(v.az));
    Object.assign(this.cam.pose, { target, eye: target.map((x, i) => x + dist * (Math.cos(v.el) * side[i] + Math.sin(v.el) * f.m[i])) });
  }

  // Advance the animation. still: no motion, for visitors who asked for less.
  update(dt, still = false) {
    if (!this.f) return;
    this.t = clamp(this.t + ((this.closing ? -1 : 1) * dt) / (still ? 0.01 : 1.5), 0, 1);
    if (this.closing && this.t === 0) { this._end(); return; }
    const k = still ? 1 : 1 - Math.exp(-dt * 2.6);
    this.scale = Math.exp(Math.log(this.scale) + (Math.log(this.goal) - Math.log(this.scale)) * k);
    if (Math.abs(Math.log(this.scale / this.goal)) < 0.004) this.scale = this.goal;
    this.cam.pose.mix = ease(this.t / 0.75);
    this._aim();
  }
  get opened() { return ease((this.t - 0.35) / 0.65); }

  // How far the surface around it has been smoothed: heights drawn on it would stand off the wall.
  get flat() { return this.f ? ease(this.t / 0.5) : 0; }

  // For EARTH_SHAPE (projection-view.js, setEarth).
  get notch() { const f = this.f, o = this.opened; return f && o > 0 ? { m: f.m, t: f.t, s: f.s, half: f.half * o, width: f.width } : null; }

  // Metres between the depth lines: a round number, four to nine lines on the wall.
  get rule() {
    const span = (this.f.depth * R) / this.scale, e = 10 ** Math.floor(Math.log10(span / 4));
    return e * (span / 4 / e >= 5 ? 5 : span / 4 / e >= 2 ? 2 : 1);
  }

  draw(view, px) {
    const f = this.f, o = this.opened, wall = this.wall(), dots = this.dots();
    if (!f || o <= 0 || !wall || !dots) return;
    const gl = this.gl;
    const common = ({ p, u }) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uMVP, false, view.mvp);
      gl.uniform3fv(u.uM, f.m); gl.uniform3fv(u.uT, f.t); gl.uniform3fv(u.uS, f.s);
      gl.uniform1f(u.uHalf, f.half); gl.uniform1f(u.uOpen, o); gl.uniform1f(u.uDepth, f.depth); gl.uniform1f(u.uWidth, f.width); gl.uniform1f(u.uScale, this.scale);
    };
    common(wall);
    const { u } = wall;
    gl.uniform1i(u.uProfile, bindTex(gl, 0, this.tex));
    gl.uniform1f(u.uRule, this.rule); gl.uniform1f(u.uPx, px); gl.uniform1f(u.uProbe, this.probe ?? -1);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.vao);
    for (const part of [1, 2, 3, 0]) { gl.uniform1i(u.uPart, part); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 258); }
    if (this.quakes.length) {
      common(dots);
      gl.uniform1f(dots.u.uSize, px);
      gl.depthMask(false);
      gl.bindVertexArray(this.qVAO);
      gl.drawArrays(gl.POINTS, 0, this.quakes.length);
      gl.depthMask(true);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  }

  // Screen point -> {x: share of the length, z: metres above sea level} on the wall, or null.
  locate(px, py, { inv, eye }) {
    const f = this.f, r = this.cam.canvas.getBoundingClientRect();
    if (!f) return null;
    const nx = (2 * (px - r.left)) / r.width - 1, ny = 1 - (2 * (py - r.top)) / r.height;
    const w = [0, 1, 2, 3].map((i) => inv[i] * nx + inv[4 + i] * ny + inv[8 + i] + inv[12 + i]), d = [0, 1, 2].map((i) => w[i] / w[3] - eye[i]);
    const k = -dot(eye, f.s) / dot(d, f.s);
    if (!(k > 0)) return null;
    const p = eye.map((v, i) => v + k * d[i]), phi = Math.atan2(dot(p, f.t), dot(p, f.m)), rad = Math.hypot(...p), x = 0.5 + (0.5 * phi) / f.half;
    return x < 0 || x > 1 || rad < 1 - f.depth || rad > 1.16 ? null : { x, z: ((rad - 1) * R) / this.scale };
  }

  // Place on the wall -> screen point, for labels.
  project(x, z, { mvp }) {
    const r = this.cam.canvas.getBoundingClientRect(), p = alongCut(this.f, (2 * x - 1) * this.f.half).map((v) => v * (1 + (z * this.scale) / R));
    const at = (i) => mvp[i] * p[0] + mvp[4 + i] * p[1] + mvp[8 + i] * p[2] + mvp[12 + i];
    return [r.left + ((at(0) / at(3) + 1) / 2) * r.width, r.top + ((1 - at(1) / at(3)) / 2) * r.height];
  }

  // The profile as comma-separated values, for use elsewhere.
  csv() {
    const keys = Object.keys(this.profile[0]);
    return [keys.join(","), ...this.profile.map((p) => keys.map((k) => (Number.isFinite(p[k]) ? +p[k].toFixed(4) : "")).join(","))].join("\n");
  }
}
