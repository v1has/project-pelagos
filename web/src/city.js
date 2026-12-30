// A city at night, small enough to stand over: its ground from radar and laser satellites, its streets as lines of light, and a level of
// water that can be set anywhere. The files are made by scripts/build_cities.py, which says what the ground is worth: right within a metre
// nine times out of ten, so what is shown is metres. A coloured cell means "lower than the level", never "flooded": whether water can get
// there, and what holds it back, is not in the ground.
import { HEADER, QUAD_VS } from "./shaders.js";
import { program, bindTex } from "./gl.js";
import { fetchLimited } from "./chunk.js";
import { gunzipLimited } from "./artifact.js";
import { perspective, lookAt, multiply, invert, transformPoint } from "./mat4.js";
import { FOV } from "./camera.js";
import { mean } from "./veils.js";

const D = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), MESH = 256;
const GROUND = `
uniform sampler2D uG; uniform vec2 uMap; uniform float uTall, uKm;      // uMap: metres in one count, metres of count 0
// Height in metres and share of land. Water has no height; at its edge the ground stands as it is.
vec2 ground(vec2 at) { vec2 g = texture(uG, at).rg; return vec2(g.g > 0.01 ? g.r / g.g * 255.0 * uMap.x + uMap.y : 0.0, g.g); }
// The same ground, calmed: only for how it stands and how the light falls on it. What is lower than a level is asked of ground().
uniform sampler2D uS; float stand(vec2 at) { return texture(uS, at).r; }`;
const LAND_VS = HEADER + GROUND + `
layout(location = 0) in vec2 aAt; uniform mat4 uM; out vec2 vAt; out vec3 vP;
void main() { vAt = aAt; vP = vec3((aAt - 0.5) * uKm, stand(aAt) * uTall); vP.y = -vP.y; gl_Position = uM * vec4(vP, 1.0); }`;
const LAND_FS = HEADER + GROUND + `
in vec2 vAt; in vec3 vP; uniform vec3 uEye, uLow, uEdge; uniform float uLevel, uMark, uShow, uDim, uPx, uFloor, uGlow; out vec4 o;
void main() {
  vec2 g = ground(vAt); float d = 1.0 / 640.0, land = smoothstep(0.45, 0.55, g.y);
  float e = stand(vAt + vec2(d, 0.0)) - stand(vAt - vec2(d, 0.0)), n = stand(vAt - vec2(0.0, d)) - stand(vAt + vec2(0.0, d)), high = stand(vAt);
  float light = clamp(0.62 + (0.8 * n - 0.8 * e) * 0.30, 0.25, 1.25), up = clamp((high - uFloor) / 14.0, 0.0, 1.0);
  vec3 dry = mix(vec3(0.050, 0.058, 0.070), vec3(0.20, 0.205, 0.21), sqrt(up)) * light, sea = vec3(0.010, 0.034, 0.058);
  float edge = uLevel - 0.5 * uMap.x;      // between two counts: ground exactly as high as the level is not lower than it
  float under = uMark * smoothstep(0.05, -0.05, (g.x - edge) / max(1.0, fwidth(g.x) * 16.0)), deep = clamp((uLevel - g.x) / 5.0, 0.0, 1.0);
  vec3 wet = mix(uLow * 0.62, uLow * 0.20, deep) * (0.7 + 0.4 * light); vec3 c = mix(dry, wet, under);
  float w = max(fwidth(g.x), 0.05), cells = max(length(dFdx(vAt)), length(dFdy(vAt))) * 640.0, line = (1.0 - smoothstep(0.0, 1.5 * uPx, abs(g.x - edge) / w)) * uMark * (1.0 - smoothstep(0.8, 2.6, cells)); c += uEdge * line * 0.75;
  c = mix(sea + uLow * 0.10 * uMark * clamp(uLevel * 0.2 + 0.4, 0.0, 1.0), c, land);
  c = mix(c + vec3(0.10, 0.42, 0.62) * uGlow * 0.9, c + vec3(0.04, 0.12, 0.17) * uGlow, land);
  float shore = 1.0 - smoothstep(0.0, 0.32, abs(g.y - 0.5)); c += vec3(0.16, 0.30, 0.36) * shore * 0.55;
  vec2 q = abs(vAt - 0.5) * 2.0; float rim = 1.0 - smoothstep(0.62, 1.0, length(q)); float far = exp(-0.018 * distance(uEye, vP) * 24.0 / uKm);
  o = vec4(mix(vec3(0.016, 0.024, 0.039), c, mix(0.45, 1.0, far)) * uDim, uShow * rim);      // towards its edge it lets the Earth through, so that no square is seen from above
}`;
const ROAD_VS = HEADER + GROUND + `
layout(location = 0) in vec3 aAt; uniform mat4 uM; uniform vec3 uEye; uniform float uLevel, uMark, uGrow; uniform vec2 uFrom; out vec4 vC;
void main() {
  vec2 at = vec2(aAt.x, 1.0 - aAt.y); vec2 g = ground(at); vec3 p = vec3((aAt.xy - 0.5) * uKm, 0.0); p.z = stand(at) * uTall + 0.004 * uKm / 24.0; gl_Position = uM * vec4(p, 1.0);
  float under = uMark * smoothstep(0.1, -0.4, g.x - uLevel) * step(0.3, g.y), big = aAt.z; vec3 lamp = mix(vec3(1.0, 0.60, 0.28), vec3(1.0, 0.84, 0.60), big);
  float r = distance(aAt.xy, uFrom), lit = smoothstep(0.0, 0.10, uGrow * 1.5 - r); vec2 q = (aAt.xy - 0.5) * 2.0; float rim = 1.0 - smoothstep(0.60, 0.98, length(q)), far = exp(-0.012 * distance(uEye, p) * 24.0 / uKm);
  vC = vec4(mix(lamp, vec3(0.25, 0.66, 1.0), under), mix(0.16, 0.85, big) * lit * rim * far * mix(1.0, 0.75, under));
}`;
const ROAD_FS = HEADER + `in vec4 vC; uniform float uShow; out vec4 o; void main() { o = vec4(vC.rgb * vC.a * uShow, 0.0); }`;
const VEIL_FS = HEADER + `uniform float uShow; out vec4 o; void main() { o = vec4(vec3(0.016, 0.024, 0.039), uShow); }`;
// The sheet: a level that stands over the ground, seen from above, from the side and from below.
const SHEET_VS = HEADER + `layout(location = 0) in vec2 aAt; uniform mat4 uM; uniform float uKm, uZ; out vec2 vAt; out vec3 vP; void main() { vAt = aAt; vP = vec3((aAt - 0.5) * uKm, uZ); vP.y = -vP.y; gl_Position = uM * vec4(vP, 1.0); }`;
const SHEET_FS = HEADER + GROUND + `
in vec2 vAt; in vec3 vP; uniform vec3 uEye, uLow, uEdge; uniform float uLevel, uShow, uTime; out vec4 o;
float ripple(vec2 p, float t) { return sin(p.x * 3.1 + t) * sin(p.y * 2.7 - 0.8 * t) + 0.6 * sin(dot(p, vec2(4.3, -3.7)) + 1.3 * t) + 0.4 * sin(dot(p, vec2(-7.1, 6.3)) - 1.7 * t); }
void main() {
  vec2 g = ground(vAt); float over = uLevel - stand(vAt); if (g.y > 0.5 && over < 0.0) discard; vec3 v = normalize(uEye - vP); float lean = pow(1.0 - abs(v.z), 3.0); vec2 q = (vAt - 0.5) * 2.0; float rim = 1.0 - smoothstep(0.55, 0.92, length(q));
  float s = smoothstep(1.1, 1.9, ripple(vP.xy * 24.0 / uKm, uTime * 0.7)); vec3 c = uLow * (0.30 + 0.5 * lean) + uEdge * (0.10 * s + 0.35 * lean); float a = (0.13 + 0.40 * lean + 0.06 * s) * rim * uShow; o = vec4(c * a * 1.5, a * 0.55);
}`;

let list = null;
export async function cities(url = "data/cities/index.json") {
  if (list) return list; const d = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await fetchLimited(url, 1e5)));
  if (d?.format !== "pelagos-cities" || d.version !== 1 || d.n !== 640 || !Array.isArray(d.cities) || d.cities.length > 40 || !d.cities.every((c) => /^[a-z-]{2,30}$/.test(c.id) && c.at?.length === 2 && c.box?.length === 4 && c.km > 1 && c.km < 100 && Number.isInteger(c.roads))) throw new Error("cities: unknown format"); return (list = d);
}
// Ground (640 x 640 counts, 255 where there is none) and streets as line segments [x, y, how big] from 0 to 1.
export function unpack(raw, n, roads, unit) {
  if (raw.length !== n * n + 2 * roads) throw new Error("cities: wrong size"); const q = new Uint8Array(n * n); for (let r = 0; r < n; r++) { let v = 0; for (let c = 0; c < n; c++) q[r * n + c] = v = (v + raw[r * n + c]) & 255; }
  const a = new Int16Array(raw.slice(n * n).buffer), seg = []; let k = 0; while (k < a.length) { const w = a[k], m = a[k + 1]; let x = a[k + 2], y = a[k + 3]; k += 4; if (m < 2 || k + 2 * (m - 1) > a.length) throw new Error("cities: a street"); for (let i = 1; i < m; i++) { const X = x + a[k++], Y = y + a[k++]; seg.push(x / unit, y / unit, w / 3, X / unit, Y / unit, w / 3); x = X; y = Y; } }
  return { q, seg: new Float32Array(seg) };
}

// The ground as it is drawn. Heights are drawn fifty times too tall, so a single cell that a laser took for ground and was a roof, or a pit
// cut off at the edge of the counts, stood there as a needle. Each cell is held near the mean of those around it, then all are averaged over
// about 200 metres. Small water inside land lies as high as that land; at the open sea the ground goes down to 0 instead of breaking off.
const step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export async function relief(q, n, unit, low, pause = async () => {}) {
  const N = n * n, on = Float32Array.from(q, (v) => (v === 255 ? 0 : 1)), h = Float32Array.from(q, (v) => (v === 255 ? 0 : v * unit + low)), soft = async (a, r) => { await pause(); return mean(a, n, n, r); };
  const wide = await soft(on, 6), some = await soft(on, 3), m = await soft(h, 3); for (let i = 0; i < N; i++) if (on[i]) { const c = m[i] / some[i]; h[i] = clamp(h[i], c - 1.5, c + 1.5); }
  const near = await soft(on, 2), a = await soft(h, 2), b = await soft(h, 6), out = new Float32Array(N); for (let i = 0; i < N; i++) { const far = wide[i] > 1e-3 ? b[i] / wide[i] : 0, k = step(0, 0.4, near[i]); out[i] = (near[i] > 1e-3 ? far + (a[i] / near[i] - far) * k : far) * step(0.15, 0.75, Math.max(near[i], wide[i])); }
  return soft(out, 2);
}

export class City {
  constructor(core) { Object.assign(this, { core, gl: core.gl, id: null, show: 0, level: 0, mark: 0, sheet: 0, grow: 0, glow: 0, dim: 1, tall: 0.03, low: [0.16, 0.42, 0.95], edge: [0.75, 0.92, 1], floor: -2, eye: null, m: null, view: { x: 0, y: 0, z: 0, bearing: 0, lean: 40, far: 18 } }); }
  _make() {
    const { gl } = this; this.pl = program(gl, LAND_VS, LAND_FS); this.pr = program(gl, ROAD_VS, ROAD_FS); this.ps = program(gl, SHEET_VS, SHEET_FS); this.pv = program(gl, QUAD_VS, VEIL_FS); this.none = gl.createVertexArray(); this.tex = gl.createTexture(); this.calm = gl.createTexture(); this.vao = gl.createVertexArray(); this.rvao = gl.createVertexArray(); this.rbuf = gl.createBuffer(); const p = [], ix = [], M = MESH;
    for (let r = 0; r <= M; r++) for (let c = 0; c <= M; c++) p.push(c / M, r / M); for (let r = 0; r < M; r++) for (let c = 0; c < M; c++) { const a = r * (M + 1) + c; ix.push(a, a + M + 1, a + 1, a + 1, a + M + 1, a + M + 2); }
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(p), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(ix), gl.STATIC_DRAW); this.nIdx = ix.length;
    gl.bindVertexArray(this.rvao); gl.bindBuffer(gl.ARRAY_BUFFER, this.rbuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
  }
  static async fetch(id) { const d = await cities(), c = d.cities.find((x) => x.id === id); if (!c) throw new Error(`cities: ${id}`); const size = d.n * d.n + 2 * c.roads, rest = () => new Promise((ok) => setTimeout(ok, 0)), raw = new Uint8Array(await gunzipLimited(await fetchLimited(`data/cities/${id}.bin.gz`, 1.5e6), size, `${id}.bin.gz`)); await rest(); const u = unpack(raw, d.n, c.roads, d.unit); return { ...c, ...u, s: await relief(u.q, d.n, d.step, d.low, rest), n: d.n, step: d.step, base: d.low }; }
  put(c) {
    const { gl } = this; if (!this.pl) this._make(); Object.assign(this, { id: c.id, c, show: 0, level: 0, mark: 0, sheet: 0, grow: 0, glow: 0, dim: 1 }); const px = new Uint8Array(2 * c.n * c.n); for (let i = 0; i < c.q.length; i++) if (c.q[i] !== 255) { px[2 * i] = c.q[i]; px[2 * i + 1] = 255; }
    for (const [t, a] of [[this.tex, [gl.RG8, c.n, c.n, 0, gl.RG, gl.UNSIGNED_BYTE, px]], [this.calm, [gl.R16F, c.n, c.n, 0, gl.RED, gl.FLOAT, c.s]]]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, ...a); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); if (t === this.tex) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const x = gl.getExtension("EXT_texture_filter_anisotropic"); if (x) gl.texParameterf(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(x.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); } }      // far off, many cells fall into one pixel: without their mean the picture trembles as soon as it moves
    gl.bindBuffer(gl.ARRAY_BUFFER, this.rbuf); gl.bufferData(gl.ARRAY_BUFFER, c.seg, gl.STATIC_DRAW); this.nSeg = c.seg.length / 3;
  }
  // Metres of ground at a place given in km from the middle, east and north. NaN on water.
  height(x, y) { const { c } = this, i = Math.floor((x / c.km + 0.5) * c.n), j = Math.floor((0.5 - y / c.km) * c.n), v = i >= 0 && j >= 0 && i < c.n && j < c.n ? c.q[j * c.n + i] : 255; return v === 255 ? NaN : v * c.step + c.base; }
  // How high the drawn ground stands there: for what is to stand on it.
  stand(x, y) { const { c } = this, i = clamp(Math.floor((x / c.km + 0.5) * c.n), 0, c.n - 1), j = clamp(Math.floor((0.5 - y / c.km) * c.n), 0, c.n - 1); return c.s[j * c.n + i]; }
  km([lat, lon]) { const { box: [w, s, e, n], km } = this.c; return [((lon - w) / (e - w) - 0.5) * km, ((lat - s) / (n - s) - 0.5) * km]; }
  // Share of the land that lies lower than a level, in this window: from the counts, not from the picture.
  lower(m) { const { c } = this; let n = 0, all = 0; for (const v of c.q) if (v !== 255) { all++; if (v * c.step + c.base < m) n++; } return n / all; }

  // The camera: a place it looks at, from which side, how leaning, how far (km). Whoever shows the city moves it.
  look(v) { Object.assign(this.view, v); }
  frame(aspect, shift = [0, 0]) {
    const v = this.view, a = v.bearing * D, b = v.lean * D, at = [v.x, v.y, v.z * this.tall], eye = [at[0] - Math.sin(a) * Math.sin(b) * v.far, at[1] - Math.cos(a) * Math.sin(b) * v.far, at[2] + Math.cos(b) * v.far], up = [Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b)];
    const p = perspective(FOV, aspect, Math.max(0.02, v.far * 0.01), 8 * this.c.km); p[8] = -shift[0]; p[9] = -shift[1]; this.eye = eye; this.m = multiply(p, lookAt(eye, at, up)); return this.m;
  }
  locate(x, y, z = 0) { const m = this.m; if (!m) return null; const Z = z * this.tall, w = m[3] * x + m[7] * y + m[11] * Z + m[15]; if (w <= 0) return null; return [((m[0] * x + m[4] * y + m[8] * Z + m[12]) / w / 2 + 0.5) * innerWidth, (0.5 - (m[1] * x + m[5] * y + m[9] * Z + m[13]) / w / 2) * innerHeight]; }

  // The place under a point of the screen, in km from the middle: looked for along the ray, on the ground as it stands.
  pick(x, y) {
    if (!this.m) return null; const inv = invert(this.m), at = (z) => { const q = transformPoint(inv, (2 * x) / innerWidth - 1, 1 - (2 * y) / innerHeight, z); return [q[0] / q[3], q[1] / q[3], q[2] / q[3]]; }, a = at(-1), b = at(1), half = this.c.km / 2; let was = null;
    for (const z of [30, 20, 10, 5, 3, 2, 1, 0, -1, -2, -4, -7]) { const Z = z * this.tall, f = (Z - a[2]) / (b[2] - a[2]); if (!(f > 0 && f < 1)) continue; const p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; if (Math.abs(p[0]) > half || Math.abs(p[1]) > half) continue; was = p; if (this.stand(...p) >= z) return p; } return was;
  }
  draw(px, shift) {
    if (!this.c || this.show <= 0.004) return; const { gl, c } = this, M = this.frame(gl.drawingBufferWidth / gl.drawingBufferHeight, shift), set = ({ p, u }) => { gl.useProgram(p); gl.uniformMatrix4fv(u.uM, false, M); gl.uniform1i(u.uG, bindTex(gl, 0, this.tex)); gl.uniform1i(u.uS, bindTex(gl, 1, this.calm)); gl.uniform2f(u.uMap, c.step, c.base); gl.uniform1f(u.uTall, this.tall); gl.uniform1f(u.uKm, c.km); gl.uniform3fv(u.uEye, this.eye); gl.uniform1f(u.uLevel, this.level); gl.uniform1f(u.uMark, this.mark); gl.uniform3fv(u.uLow, this.low); gl.uniform3fv(u.uEdge, this.edge); gl.uniform1f(u.uShow, this.show); return u; };
    gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST); gl.useProgram(this.pv.p); gl.uniform1f(this.pv.u.uShow, this.show); gl.bindVertexArray(this.none); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); let u = set(this.pl); gl.uniform1f(u.uDim, this.dim); gl.uniform1f(u.uPx, px); gl.uniform1f(u.uFloor, this.floor); gl.uniform1f(u.uGlow, this.glow); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(6, 400); gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_INT, 0); gl.disable(gl.POLYGON_OFFSET_FILL);      // streets lie on it, not in it
    gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); u = set(this.pr); gl.uniform1f(u.uGrow, this.core.still ? 1.2 : this.grow); gl.uniform2fv(u.uFrom, this.from || [0.5, 0.5]); gl.bindVertexArray(this.rvao); gl.drawArrays(gl.LINES, 0, this.nSeg);
    if (this.sheet > 0.01) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); u = set(this.ps); gl.uniform1f(u.uShow, this.show * this.sheet); gl.uniform1f(u.uZ, this.level * this.tall + 0.002); gl.uniform1f(u.uTime, this.core.still ? 0 : performance.now() / 1000 % 1000); gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_INT, 0); }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
  dispose() { const { gl } = this; if (!this.pl) return; for (const p of [this.pl, this.pr, this.ps, this.pv]) gl.deleteProgram(p.p); gl.deleteTexture(this.tex); gl.deleteTexture(this.calm); gl.deleteBuffer(this.rbuf); gl.deleteVertexArray(this.vao); gl.deleteVertexArray(this.rvao); this.pl = this.c = null; }
}
