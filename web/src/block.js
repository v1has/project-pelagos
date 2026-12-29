// Two blocks of the sea, cut out and seen from a corner: the picture of fate.js (oil) and mixed.js (plastic) in space. Each block belongs to one
// answer or one weather, both have the same size and are turned the same way, and the eye stands before the middle between them, so that neither looks larger than the other.
// Block coordinates: x along the front, z towards the viewer, y up, the still surface at 0; the front is 1 long.
import { HEADER, QUAD_VS } from "./shaders.js";
import { program } from "./gl.js";

export const WIDE = 0.76, DEPTH = 0.74, SKY = 0.56, APART = 1.42;      // of the front: how far it goes back, down, up; from block to block
export const PITCH = 0.33, ABOVE = 1.42;                        // how steeply one looks down on them: from beside, and as a satellite does
const YAW = 0.62, DRIFT = 0.07, EYE = 5.4, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// One wave for the shader and for the specks that ride on it: [share of the height, along x, along z, speed, begin].
const WAVES = [[0.50, 9.0, 3.1, 1.05, 0], [0.26, 14.5, -8.2, 1.72, 1.3], [0.15, 5.2, 19.0, 2.1, 2.2], [0.09, 37, 14, 2.9, 0.4]];
export function wave(x, z, amp, t) { let y = 0; for (const [a, p, q, s, b] of WAVES) y += a * Math.sin(p * x + q * z - s * t + b); return amp * y; }
const f = (v) => v.toFixed(3), GLSL = `uniform float uAmp, uT;
float wave(vec2 p) { return uAmp * (${WAVES.map(([a, p, q, s, b]) => `${f(a)} * sin(${f(p)} * p.x + ${f(q)} * p.y - ${f(s)} * uT + ${f(b)})`).join(" + ")}); }
vec2 lean(vec2 p) { return uAmp * (${WAVES.map(([a, p, q, s, b]) => `${f(a)} * cos(${f(p)} * p.x + ${f(q)} * p.y - ${f(s)} * uT + ${f(b)}) * vec2(${f(p)}, ${f(q)})`).join(" + ")}); }`;
// aP: x, how far down from the surface to the floor (0 to 1), z.
const VS = `${HEADER}${GLSL}
layout(location = 0) in vec3 aP; uniform mat4 uM; out vec3 vP; out float vDown;
void main() { vec3 p = vec3(aP.x, mix(wave(aP.xz), -${f(DEPTH)}, aP.y), aP.z); vP = p; vDown = aP.y; gl_Position = uM * vec4(p, 1.0); }`;
const FS = `${HEADER}${GLSL}
in vec3 vP; in float vDown; uniform int uPart; uniform vec3 uEye; out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float deep = clamp(-vP.y / ${f(DEPTH)}, 0.0, 1.0), along = vP.x - vP.z;
  if (uPart == 0) {          // the far walls and the floor, seen through the water
    float ray = noise(vec2(7.0 * (along + 0.5 * vP.y), 0.10 * uT)) * noise(vec2(19.0 * (along + 0.5 * vP.y), 0.17 * uT + 4.0));
    vec3 c = mix(vec3(0.022, 0.205, 0.250), vec3(0.004, 0.026, 0.052), pow(deep, 0.6)) + vec3(0.06, 0.19, 0.20) * ray * exp(-3.4 * deep); o = vec4(c, 1.0);
  } else if (uPart == 1) {   // the two cut faces towards the viewer: clear water, a little lighter where the light comes in
    float edge = -vP.y + wave(vP.xz); vec3 c = mix(vec3(0.05, 0.27, 0.31), vec3(0.01, 0.05, 0.09), pow(deep, 0.7)); float a = mix(0.30, 0.42, deep);
    float rim = exp(-abs(edge) / 0.0035); o = vec4(c * a + vec3(0.42, 0.66, 0.68) * rim * 0.8, min(1.0, a + 0.5 * rim));
  } else {                   // the surface
    vec2 g = lean(vP.xz); float t = uT; for (int i = 0; i < 3; i++) { float k = 46.0 + 31.0 * float(i), r = 0.7 * float(i) - 0.5; vec2 d = vec2(cos(r), sin(r)); g += 0.045 * (0.35 + 14.0 * uAmp) * d * cos(k * dot(vP.xz, d) - (2.6 + float(i)) * t + 5.0 * noise(vP.xz * 9.0 + float(i))); }
    vec3 n = normalize(vec3(-g.x, 1.0, -g.y)), v = normalize(uEye - vP), l = normalize(vec3(-0.5, 0.62, -0.72)); float fr = pow(1.0 - max(0.0, dot(n, v)), 3.0), s = pow(max(0.0, dot(reflect(-l, n), v)), 38.0);
    float foam = smoothstep(0.018, 0.05, uAmp) * smoothstep(0.35, 0.95, wave(vP.xz) / max(uAmp, 1e-4)) * noise(vP.xz * 60.0 - 1.3 * t);
    vec3 c = mix(vec3(0.020, 0.150, 0.185), vec3(0.42, 0.60, 0.66), clamp(fr * 1.5, 0.0, 1.0)); float a = clamp(0.42 + 0.9 * fr, 0.0, 0.92); o = vec4(c * a + vec3(0.9, 0.97, 1.0) * (0.55 * s + 0.75 * foam), clamp(a + 0.6 * s + 0.7 * foam, 0.0, 1.0));
  }
}`;
const DOT_VS = `${HEADER}${GLSL}
layout(location = 0) in vec3 aAt; layout(location = 1) in vec2 aLook; uniform mat4 uM; uniform float uSize, uVeil; uniform int uUnder; out float vA, vUp, vDeep;
void main() { bool under = aAt.y < wave(aAt.xz) - 0.03; if (under != (uUnder == 1)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
  gl_Position = uM * vec4(aAt, 1.0); gl_PointSize = uSize * aLook.y / gl_Position.w; vA = aLook.x * (under || aAt.y > 0.1 ? 1.0 - uVeil : 1.0); vUp = smoothstep(0.02, 0.22, aAt.y); vDeep = clamp(-aAt.y / ${f(DEPTH)}, 0.0, 1.0); }`;
const DOT_FS = `${HEADER}in float vA, vUp, vDeep; uniform vec3 uInk; out vec4 o;
void main() { float r = length(gl_PointCoord * 2.0 - 1.0), a = (smoothstep(0.66, 0.40, r) + 0.30 * exp(-3.6 * r * r) * step(r, 1.0)) * vA; if (a < 0.01) discard; vec3 c = mix(mix(uInk, vec3(0.80, 0.83, 0.82), 0.85 * vUp), vec3(0.46, 0.56, 0.44), 0.45 * vDeep); o = vec4(c * a, a * 0.94); }`;

// The dark in which the blocks stand, with a little light behind them. uMid: its middle on the window, uFar: how far it goes.
const DARK_FS = `${HEADER}
uniform vec2 uView, uMid; uniform float uPx, uFar; out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
void main() {
  vec2 q = vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y) / uPx, d = (q - uMid) / vec2(0.62 * uFar, 0.5 * uFar); vec3 c = vec3(0.016, 0.024, 0.039) + vec3(0.010, 0.034, 0.042) * exp(-2.2 * dot(d, d));
  o = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;
// The room such a picture has: beside the words, or above them.
export function room() { const W = innerWidth, H = innerHeight, phone = document.body.classList.contains("phone"), wide = W > H; return phone && !wide ? { x: 8, w: W - 16, y: 111, h: Math.max(230, H - 443), up: true } : phone ? { x: 0.5 * W, w: 0.49 * W, y: 40, h: H - 100 } : { x: Math.max(400, 0.33 * W), w: W - Math.max(400, 0.33 * W) - 28, y: 64, h: H - 176 }; }

// The faces as triangles: [first, count] of each part in one buffer.
function faces() {
  const v = [], parts = {}, X = 0.5, Z = WIDE / 2, sheet = (n, m, at) => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = at(i / n, j / m), b = at((i + 1) / n, j / m), c = at(i / n, (j + 1) / m), d = at((i + 1) / n, (j + 1) / m); v.push(...a, ...b, ...c, ...b, ...d, ...c); } }, part = (name, fn) => { const from = v.length / 3; fn(); parts[name] = [from, v.length / 3 - from]; };
  part("back", () => { sheet(40, 6, (s, t) => [2 * X * s - X, t, -Z]); sheet(32, 6, (s, t) => [X, t, 2 * Z * s - Z]); sheet(1, 1, (s, t) => [2 * X * s - X, 1, 2 * Z * t - Z]); });
  part("front", () => { sheet(40, 6, (s, t) => [2 * X * s - X, t, Z]); sheet(32, 6, (s, t) => [-X, t, 2 * Z * s - Z]); }); part("top", () => sheet(56, 44, (s, t) => [2 * X * s - X, 0, 2 * Z * t - Z])); return { data: new Float32Array(v), parts };
}

export class Blocks {
  constructor(gl) {
    const F = faces(); Object.assign(this, { gl, parts: F.parts, t: 0, key: "" }); this.mesh = program(gl, VS, FS); this.dots = program(gl, DOT_VS, DOT_FS); this.dark = program(gl, QUAD_VS, DARK_FS); this.empty = gl.createVertexArray(); this.pitch = PITCH; this.color = [1, 0.74, 0.38]; this.vao = gl.createVertexArray(); this.buf = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, F.data, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
  }
  // A place in block k as the eye has it: to the right, up, and away.
  eye(k, [x, y, z], turn = this.turn, pitch = this.pitch) { const c = Math.cos(turn), s = Math.sin(turn), X = c * x + s * z + (k - 0.5) * APART, Z = -s * x + c * z, cp = Math.cos(pitch), sp = Math.sin(pitch); return [X, cp * y - sp * Z, EYE - sp * y - cp * Z]; }
  // r: the room there is on the page. The blocks are made as large as fits, whichever way they are turned just now.
  place(r, t) {
    this.turn = YAW + DRIFT * Math.sin(0.23 * t); const key = `${r.x}|${r.y}|${r.w}|${r.h}`; if (key === this.key) return; this.key = key; let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const turn of [YAW - DRIFT, YAW, YAW + DRIFT]) for (const k of [0, 1]) for (const x of [-0.5, 0.5]) for (const y of [-DEPTH, 0.72 * SKY]) for (const z of [-WIDE / 2, WIDE / 2]) { const [a, b, w] = this.eye(k, [x, y, z], turn, PITCH); x0 = Math.min(x0, a / w); x1 = Math.max(x1, a / w); y0 = Math.min(y0, b / w); y1 = Math.max(y1, b / w); }
    this.s = Math.min(r.w / (x1 - x0), r.h / (y1 - y0)); this.cx = r.x + r.w / 2 - (this.s * (x0 + x1)) / 2; this.cy = r.y + r.h / 2 + (this.s * (y0 + y1)) / 2;
  }
  project(k, p) { const [a, b, w] = this.eye(k, p); return [this.cx + (this.s * a) / w, this.cy - (this.s * b) / w]; }
  _matrix(k) {
    const W = innerWidth, H = innerHeight, o = this.eye(k, [0, 0, 0]), col = (p) => { const e = this.eye(k, p); return e.map((v, i) => v - o[i]); }, sx = (2 * this.s) / W, sy = (2 * this.s) / H, tx = (2 * this.cx) / W - 1, ty = 1 - (2 * this.cy) / H, to = ([a, b, w]) => [sx * a + tx * w, sy * b + ty * w, 0, w]; return new Float32Array([...to(col([1, 0, 0])), ...to(col([0, 1, 0])), ...to(col([0, 0, 1])), ...to(o)]);
  }
  // Where the eye is, seen from block k.
  _from(k) { const c = Math.cos(this.turn), s = Math.sin(this.turn), X = -(k - 0.5) * APART, Y = Math.sin(this.pitch) * EYE, Z = Math.cos(this.pitch) * EYE; return [c * X - s * Z, Y, s * X + c * Z]; }
  backdrop(r, px) {
    const { gl } = this, { p, u } = this.dark; gl.useProgram(p); gl.bindVertexArray(this.empty); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.uniform2f(u.uView, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform2f(u.uMid, r.x + r.w / 2, r.y + 0.6 * r.h); gl.uniform1f(u.uPx, px); gl.uniform1f(u.uFar, Math.max(r.w, 1.2 * r.h)); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); gl.enable(gl.DEPTH_TEST);
  }
  // amp: how high the waves go, for both or for each. From above, what is in the water is hardly seen.
  // lay(k): the caller draws the specks of block k. Far walls first, then what is in the water, then the water before it.
  draw(px, amps, t, lay) {
    const { gl, parts } = this, veil = 0.93 * clamp((this.pitch - 0.7) / 0.6, 0, 1), { mesh, dots } = this; gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const k of [0, 1]) {
      const amp = amps[k] ?? amps, M = this._matrix(k), face = (name, i) => { gl.useProgram(mesh.p); gl.bindVertexArray(this.vao); gl.uniform1i(mesh.u.uPart, i); gl.drawArrays(gl.TRIANGLES, ...parts[name]); }, specks = (under) => { gl.useProgram(dots.p); gl.uniform1i(dots.u.uUnder, under); lay(k); }; gl.useProgram(mesh.p); gl.uniformMatrix4fv(mesh.u.uM, false, M); gl.uniform1f(mesh.u.uAmp, amp); gl.uniform1f(mesh.u.uT, t); gl.uniform3f(mesh.u.uEye, ...this._from(k));
      gl.useProgram(dots.p); gl.uniformMatrix4fv(dots.u.uM, false, M); gl.uniform1f(dots.u.uAmp, amp); gl.uniform1f(dots.u.uT, t); gl.uniform1f(dots.u.uSize, clamp(this.s / 5.4 / 34, 3.2, 8) * EYE * px * (this.s / 5.4 < 200 ? 1 : 0.92)); gl.uniform3f(dots.u.uInk, ...this.color); gl.uniform1f(dots.u.uVeil, veil);
      face("back", 0); specks(1); face("front", 1); face("top", 2); specks(0);
    }
    gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.enable(gl.DEPTH_TEST);
  }
  // The edges of the block, thin: the rim follows the waves.
  edges(g, k, amp, t) {
    const X = 0.5, Z = WIDE / 2, C = [[-X, Z], [X, Z], [X, -Z], [-X, -Z]], P = (x, y, z) => this.project(k, [x, y, z]), stroke = (pts, a, w) => { g.strokeStyle = `rgba(214,238,242,${a})`; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); };
    for (let i = 0; i < 4; i++) { const [a, b] = [C[i], C[(i + 1) % 4]], row = []; for (let j = 0; j <= 18; j++) { const x = a[0] + ((b[0] - a[0]) * j) / 18, z = a[1] + ((b[1] - a[1]) * j) / 18; row.push(P(x, wave(x, z, amp, t), z)); } stroke(row, i === 0 || i === 3 ? 0.8 : 0.35, 1.2); }
    for (const i of [0, 1, 3]) stroke([P(C[i][0], wave(...C[i], amp, t), C[i][1]), P(C[i][0], -DEPTH, C[i][1])], 0.34, 1); stroke([P(...[C[3][0], -DEPTH, C[3][1]]), P(C[0][0], -DEPTH, C[0][1]), P(C[1][0], -DEPTH, C[1][1])], 0.34, 1);
  }
  dispose() { const { gl } = this; gl.deleteBuffer(this.buf); for (const v of [this.vao, this.empty]) gl.deleteVertexArray(v); for (const q of [this.mesh, this.dots, this.dark]) gl.deleteProgram(q.p); }
}
