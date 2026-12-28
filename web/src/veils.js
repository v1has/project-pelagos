// What lies over the globe and is drawn by the graphics card alone: the lights of the night, outlines that grow from one day into the next,
// marks that light up on their day, and pillars that stand on the ground. Nothing here is worked out again from frame to frame on the page's
// side: a day is one number, handed to the card. (The oil of 2010 used to be drawn outline by outline on a flat canvas: it stood still and
// then leapt, forty times as much in one frame as in the usual one. docs/design/world-2026-12.md, "Why it jerked".)
import { HEADER, QUAD_VS, COMMON, PROJECT, define } from "./shaders.js";
import { program, programLater, bindTex } from "./gl.js";
import { setView, shaped } from "./projection-view.js";
import { latLonToXyz } from "./geo.js";

const BALL = `
uniform mat4 uInv; uniform vec3 uEye; uniform vec2 uView; uniform float uShow; out vec4 o;
// Where this pixel looks at the ball: latitude, longitude, and how steeply. z < 0: past it.
vec3 place() {
  vec2 c = 2.0 * gl_FragCoord.xy / uView - 1.0; vec4 a = uInv * vec4(c, -1.0, 1.0), b = uInv * vec4(c, 1.0, 1.0); vec3 d = normalize(b.xyz / b.w - a.xyz / a.w);
  float k = dot(uEye, d), q = k * k - dot(uEye, uEye) + 1.0; if (q <= 0.0) return vec3(0.0, 0.0, -1.0);
  vec3 n = uEye + d * (-k - sqrt(q)); return vec3(degrees(asin(clamp(n.y, -1.0, 1.0))), degrees(atan(-n.z, n.x)), -dot(n, d));
}`;

// A layer over the whole window, asked pixel by pixel where on the ball it is.
class Veil {
  constructor(gl, body) { this.gl = gl; this.vao = gl.createVertexArray(); this.p = program(gl, QUAD_VS, HEADER + BALL + body); }
  begin(view, show) {
    const { gl } = this, { p, u } = this.p; gl.useProgram(p); gl.bindVertexArray(this.vao);
    gl.uniformMatrix4fv(u.uInv, false, view.inv); gl.uniform3fv(u.uEye, view.eye); gl.uniform2f(u.uView, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform1f(u.uShow, show);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); return u;
  }
  end() { const { gl } = this; gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(null); }
}

// ------------------------------------------------------------------ the lights of the night (NASA Black Marble, 2016)
export class Lights extends Veil {
  constructor(gl) {
    super(gl, `
uniform sampler2D uTex; uniform float uNear;
void main() {
  vec3 q = place(); if (q.z < 0.0) discard; vec2 at = vec2((q.y + 180.0) / 360.0, (90.0 - q.x) / 180.0);
  float v = textureLod(uTex, at, 0.0).r, halo = textureLod(uTex, at, 2.2).r; v = pow(v, 1.25) + 0.35 * halo;
  o = vec4(vec3(1.0, 0.80, 0.52) * v * smoothstep(0.0, 0.25, q.z) * uShow, 0.0);
}`); this.tex = null;
  }
  async load(url = "assets/night.jpg") {
    if (this.tex) return true; const { gl } = this, im = new Image(); im.src = url; try { await im.decode(); } catch { return false; }
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); this.tex = t; return true;
  }
  dispose() { const { gl } = this; if (this.tex) gl.deleteTexture(this.tex); this.tex = null; gl.deleteProgram(this.p.p); }
  draw(view, show) { if (!this.tex || show <= 0.01 || view.flat) return; const u = this.begin(view, show); this.gl.uniform1i(u.uTex, bindTex(this.gl, 0, this.tex)); this.end(); }
}

// ------------------------------------------------------------------ outlines that grow into each other
// frames: [{t, rings}], rings of [lat, lon], inside box [south, north, west, east]. Each becomes a small blurred picture; between two of
// them the card blends, and the edge is where the blend is one half. So an outline moves from one day to the next instead of jumping. What
// is between two images nobody saw: the longer the gap, the paler it is drawn (uSure), and the page says that edges are blended.
export class Outlines extends Veil {
  constructor(gl, box, { w = 384, h = 256 } = {}) {
    super(gl, `
uniform sampler2DArray uDays; uniform sampler2D uFirst; uniform vec4 uBox; uniform float uA, uB, uW, uSure, uNow, uStain, uKind, uPx; uniform vec3 uIn, uOut;
// The day of the first oil is a number per cell, so not the days but what follows from them is blended between the four nearest cells.
float by(ivec2 c) { float d = texelFetch(uFirst, clamp(c, ivec2(0), textureSize(uFirst, 0) - 1), 0).r * 255.0; return d < 254.5 ? smoothstep(0.0, 1.5, uNow - d) : 0.0; }
float stained(vec2 at) { vec2 p = at * vec2(textureSize(uFirst, 0)) - 0.5, f = fract(p); ivec2 c = ivec2(floor(p)); return mix(mix(by(c), by(c + ivec2(1, 0)), f.x), mix(by(c + ivec2(0, 1)), by(c + 1), f.x), f.y); }
void main() {
  vec3 q = place(); if (q.z < 0.0) discard; vec2 at = vec2((q.y - uBox.z) / (uBox.w - uBox.z), (uBox.y - q.x) / (uBox.y - uBox.x)); if (any(lessThan(at, vec2(0.0))) || any(greaterThan(at, vec2(1.0)))) discard;
  vec2 m = mix(texture(uDays, vec3(at, uA)).rg, texture(uDays, vec3(at, uB)).rg, uW); float e = max(fwidth(m.r), 0.02), body = smoothstep(0.5 - e, 0.5 + e, m.r), rim = 1.0 - smoothstep(0.0, 1.6 * uPx * e, abs(m.r - 0.5) - e);
  vec4 c;
  if (uKind < 0.5) {               // oil: a lit rim, darker towards the middle, and the faint stain of everywhere it has ever been seen
    float stain = smoothstep(0.2, 0.8, stained(at)); vec3 oil = mix(uOut, uIn, smoothstep(0.55, 1.0, m.g));
    float a = body * (0.50 + 0.26 * uSure); c = vec4(oil * a, a); c += vec4(uOut * 1.25, 0.6) * rim * 0.55 * uSure; float g = smoothstep(0.12, 0.5, m.g) * (1.0 - body); c += vec4(uOut * 0.22 * g, 0.0); c = c + vec4(uOut * 0.13, 0.13) * stain * uStain * (1.0 - c.a);
  } else {                         // a closed water: darkened, ruled with fine lines, and an edge
    float s = fract((gl_FragCoord.x + gl_FragCoord.y) / (11.0 * uPx)), rule = 1.0 - smoothstep(0.06, 0.14, abs(s - 0.5)); float a = body * (0.16 + 0.16 * rule); c = vec4(uOut * a, a) + vec4(uOut, 1.0) * rim * 0.8;
  }
  o = c * uShow * smoothstep(0.0, 0.2, q.z);
}`); Object.assign(this, { box, w, h, days: [], area: [], covered: [] }); this.tex = gl.createTexture(); this.first = gl.createTexture();
  }
  // Drawn small and blurred here, a few per frame, so that nothing halts meanwhile. keep: days for which an image goes on speaking. A
  // satellite sees a strip; on some days it missed nearly all of the oil, and the slick went out and came back.
  async load(frames, { gap = 1.5, keep = 0, stop = () => false } = {}) {
    const { gl, w, h, box: [s, n, a, b] } = this, cv = document.createElement("canvas"); cv.width = w; cv.height = h; const g = cv.getContext("2d", { willReadFrequently: true }), F = frames.length; this.gap = gap;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RG8, w, h, F); const first = new Uint8Array(w * h).fill(255), cell = new Float32Array(h).map((_, r) => ((((b - a) / w) * 111.195) * ((n - s) / h) * 111.195 * Math.cos(((n - ((r + 0.5) * (n - s)) / h) * Math.PI) / 180)));
    let all = 0, began = performance.now(); const late = [];
    for (let k = 0; k < F; k++) {
      g.fillStyle = "#000"; g.fillRect(0, 0, w, h); g.fillStyle = "#fff"; g.beginPath(); for (const r of frames[k].rings) { r.forEach(([la, lo], i) => { const x = ((lo - a) / (b - a)) * w, y = ((n - la) / (n - s)) * h; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); } g.fill(frames[k].rule || "nonzero");
      const px = g.getImageData(0, 0, w, h).data, m = new Uint8Array(w * h); let km2 = 0; for (let i = 0; i < m.length; i++) { m[i] = px[4 * i]; if (m[i] > 127) { const c = cell[(i / w) | 0]; km2 += c; if (first[i] === 255) { first[i] = Math.max(0, Math.min(254, Math.floor(frames[k].t))); all += c; } } } this.area.push(km2); this.covered.push(all); if (keep) { late.push([frames[k].t, m.slice()]); while (frames[k].t - late[0][0] >= keep) late.shift(); for (const [, o] of late) for (let i = 0; i < m.length; i++) if (o[i] > m[i]) m[i] = o[i]; km2 = 0; for (let i = 0; i < m.length; i++) if (m[i] > 127) km2 += cell[(i / w) | 0]; this.area[k] = km2; }
      const soft = blur(m, w, h, 1), wide = blur(soft, w, h, 5), out = new Uint8Array(2 * w * h); for (let i = 0; i < m.length; i++) { out[2 * i] = soft[i]; out[2 * i + 1] = wide[i]; }
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, w, h, 1, gl.RG, gl.UNSIGNED_BYTE, out); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      if (performance.now() - began > 9) { await new Promise((ok) => setTimeout(ok, 0)); if (stop()) return false; began = performance.now(); }
    }
    gl.bindTexture(gl.TEXTURE_2D, this.first); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, first); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const [T, t, f] of [[gl.TEXTURE_2D_ARRAY, this.tex, gl.LINEAR], [gl.TEXTURE_2D, this.first, gl.NEAREST]]) { gl.bindTexture(T, t); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(T, k, f); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(T, k, gl.CLAMP_TO_EDGE); }
    this.days = frames.map((f) => f.t); return true;
  }
  // Between which two pictures a day lies, how far, and how sure one can be.
  at(t) { const { days } = this, F = days.length; let k = 0; while (k < F - 2 && days[k + 1] <= t) k++; const a = days[k], b = days[Math.min(F - 1, k + 1)], x = b > a ? Math.min(1, Math.max(0, (t - a) / (b - a))) : 0, near = Math.min(Math.abs(t - a), Math.abs(b - t)); return { a: k, b: Math.min(F - 1, k + 1), w: x, sure: Math.max(0.25, 1 - Math.max(0, near - this.gap / 2) / 3), before: t < days[0] ? Math.max(0, 1 - (days[0] - t) / 1.2) : 1 }; }
  covers(t) { let v = 0; for (let k = 0; k < this.days.length && this.days[k] <= t; k++) v = this.covered[k]; return v; }
  draw(view, t, { show = 1, kind = 0, stain = 1, px = 1, inner = [0.32, 0.10, 0.03], outer = [1, 0.54, 0.24] } = {}) {
    if (!this.days.length || show <= 0.01 || view.flat) return; const { gl } = this, q = this.at(t), u = this.begin(view, show * (kind ? 1 : q.before)); gl.uniform1i(u.uDays, 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex); gl.uniform1i(u.uFirst, bindTex(gl, 1, this.first));
    gl.uniform4f(u.uBox, ...this.box); gl.uniform1f(u.uA, q.a); gl.uniform1f(u.uB, q.b); gl.uniform1f(u.uW, q.w); gl.uniform1f(u.uSure, kind ? 1 : q.sure); gl.uniform1f(u.uNow, t); gl.uniform1f(u.uStain, stain); gl.uniform1f(u.uKind, kind); gl.uniform1f(u.uPx, px); gl.uniform3fv(u.uIn, inner); gl.uniform3fv(u.uOut, outer); this.end(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  }
  dispose() { const { gl } = this; gl.deleteTexture(this.tex); gl.deleteTexture(this.first); gl.deleteProgram(this.p.p); }
}
// Three passes of a running mean are nearly a bell. r: cells to each side.
export function blur(a, w, h, r) { return Uint8Array.from(mean(a, w, h, r), (v) => Math.round(v)); }
export function mean(a, w, h, r) {
  let p = Float32Array.from(a), q = new Float32Array(a.length); const n = 2 * r + 1;
  for (let k = 0; k < 2; k++) for (const [len, lines, step, next] of [[w, h, 1, w], [h, w, w, 1]]) { for (let l = 0; l < lines; l++) { const o = l * next; let s = 0; for (let i = -r; i <= r; i++) s += p[o + Math.min(len - 1, Math.max(0, i)) * step]; for (let i = 0; i < len; i++) { q[o + i * step] = s / n; s += p[o + Math.min(len - 1, i + r + 1) * step] - p[o + Math.max(0, i - r) * step]; } } [p, q] = [q, p]; }
  return p;
}

// ------------------------------------------------------------------ marks that light up on their day
const MOTES_VS = HEADER + COMMON + PROJECT + `
layout(location = 0) in vec3 aAt; layout(location = 1) in vec4 aHow;      // how: day, size, colour, brightness
uniform float uNow, uSize, uFlash, uCalm; uniform vec3 uInk[4]; out vec4 vC;
void main() {
  float fade, age = uNow - aHow.x; if (age < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vC = vec4(0.0); return; }
  gl_Position = project(aAt, 1.0012, fade); float hot = exp(-age * uFlash); gl_PointSize = uSize * aHow.y * (1.0 + 2.6 * hot);
  vC = vec4(mix(uInk[int(aHow.z)], vec3(1.0), 0.55 * hot), aHow.w * mix(uCalm, 1.0, hot) * smoothstep(0.0, 0.15, fade));
}`, MOTES_FS = HEADER + `
in vec4 vC; uniform float uShow; out vec4 o;
void main() { float r = length(gl_PointCoord * 2.0 - 1.0), a = (smoothstep(0.62, 0.42, r) + 0.28 * exp(-4.0 * r * r) * step(r, 1.0)) * vC.a * uShow; if (a < 0.01) discard; o = vec4(vC.rgb * a, a * 0.75); }`;
export class Motes {
  // list: [{at: [lat, lon], day, size, ink, light}]; ink: a number, which of the four colours.
  constructor(gl, list) {
    this.gl = gl; this.n = list.length; const d = new Float32Array(7 * this.n); list.forEach((m, i) => d.set([...latLonToXyz(...m.at), m.day, m.size ?? 1, m.ink ?? 0, m.light ?? 1], 7 * i));
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    for (const [l, k, o] of [[0, 3, 0], [1, 4, 12]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, 28, o); } gl.bindVertexArray(null); this.progs = {};
  }
  draw(view, now, { size = 6, show = 1, flash = 1.2, calm = 0.8, inks = [[1, 1, 1]] } = {}) {
    if (show <= 0.01 || !this.n) return; const { gl } = this, k = shaped(view), prog = (this.progs[k] ||= programLater(gl, k ? define(MOTES_VS, k) : MOTES_VS, MOTES_FS))(); if (!prog) return; const { p, u } = prog; gl.useProgram(p); setView(gl, u, view);
    gl.uniform1f(u.uNow, now); gl.uniform1f(u.uSize, size); gl.uniform1f(u.uShow, show); gl.uniform1f(u.uFlash, flash); gl.uniform1f(u.uCalm, calm); gl.uniform3fv(u.uInk, Array.from({ length: 4 }, (_, i) => inks[i] || inks[0]).flat());
    gl.bindVertexArray(this.vao); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.POINTS, 0, this.n); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(null);
  }
  dispose() { this.gl.deleteBuffer(this.buf); this.gl.deleteVertexArray(this.vao); }
}

// ------------------------------------------------------------------ pillars on the ball
// Each stands on its place and grows from the year it began, as fast as its number says; a number below nothing grows into the ground.
const PILLAR_VS = HEADER + `
layout(location = 0) in vec3 aAt; layout(location = 1) in vec4 aHow; layout(location = 2) in vec2 aC;     // how: from, to, rate per year, chosen
uniform mat4 uMVP; uniform vec3 uEye; uniform vec2 uView; uniform float uYear, uTall, uWide; out vec2 vC; out float vRate, vFade, vPick;
void main() {
  float years = max(0.0, min(uYear, aHow.y) - aHow.x), h = aHow.z * years * uTall, born = smoothstep(0.0, 6.0, uYear - aHow.x); h = sign(aHow.z) * max(abs(h), 0.004 * born);
  vec4 a = uMVP * vec4(aAt, 1.0), b = uMVP * vec4(aAt * (1.0 + h), 1.0); vec2 d = b.xy / b.w - a.xy / a.w; d.x *= uView.x / uView.y; vec2 s = length(d) > 1e-5 ? normalize(vec2(-d.y, d.x)) : vec2(1.0, 0.0); s.x *= uView.y / uView.x;
  vec4 q = mix(a, b, aC.y); q.xy += s * aC.x * uWide * (1.0 + 1.4 * aHow.w) * mix(1.0, 0.55, aC.y) / uView.y * q.w; gl_Position = q; vC = aC; vRate = aHow.z; vPick = aHow.w; vFade = born * smoothstep(-0.02, 0.10, dot(aAt, normalize(uEye - aAt)));
}`, PILLAR_FS = HEADER + `
in vec2 vC; in float vRate, vFade, vPick; uniform float uShow; uniform vec3 uUp, uTop, uDown; out vec4 o;
void main() {
  float side = 1.0 - smoothstep(0.35, 1.0, abs(vC.x)), y = vC.y; vec3 c = vRate > 0.0 ? mix(uUp, uTop, y * y) : uDown; float a = vRate > 0.0 ? mix(0.30, 1.0, y) : mix(0.75, 0.12, y);
  c = mix(c, vec3(1.0), 0.7 * smoothstep(0.93, 1.0, y) * step(0.0, vRate)); a *= side * vFade * uShow * mix(1.0, 1.4, vPick); if (a < 0.004) discard; o = vec4(c * a, a * 0.55);
}`;
export class Pillars {
  constructor(gl, list) {
    this.gl = gl; this.n = list.length; this.p = program(gl, PILLAR_VS, PILLAR_FS); this.d = new Float32Array(7 * this.n); list.forEach((m, i) => this.d.set([...latLonToXyz(...m.at), m.from, m.to, m.rate, 0], 7 * i));
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.d, gl.DYNAMIC_DRAW); for (const [l, k, o] of [[0, 3, 0], [1, 4, 12]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, 28, o); gl.vertexAttribDivisor(l, 1); }
    this.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 8, 0); gl.bindVertexArray(null);
  }
  choose(i) { for (let k = 0; k < this.n; k++) this.d[7 * k + 6] = k === i ? 1 : 0; const { gl } = this; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.d); }
  // tall: globe radii for one unit of rate times a year.
  draw(view, year, { tall, wide = 3, show = 1, up = [0.10, 0.42, 0.78], top = [0.66, 0.95, 1.0], down = [0.60, 0.50, 0.86] }) {
    if (show <= 0.01 || view.flat) return; const { gl } = this, { p, u } = this.p; gl.useProgram(p); gl.uniformMatrix4fv(u.uMVP, false, view.mvp); gl.uniform3fv(u.uEye, view.eye); gl.uniform2f(u.uView, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform1f(u.uYear, year); gl.uniform1f(u.uTall, tall); gl.uniform1f(u.uWide, wide); gl.uniform1f(u.uShow, show);
    gl.uniform3fv(u.uUp, up); gl.uniform3fv(u.uTop, top); gl.uniform3fv(u.uDown, down); gl.bindVertexArray(this.vao); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(null);
  }
  dispose() { const { gl } = this; gl.deleteBuffer(this.buf); gl.deleteBuffer(this.quad); gl.deleteVertexArray(this.vao); gl.deleteProgram(this.p.p); }
}
