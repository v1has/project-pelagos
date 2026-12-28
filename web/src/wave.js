// A long wave on the whole ocean, computed on the graphics card while one looks: the linear long-wave equations on the turning sphere,
// the same as pelagos/wave.py and checked against it (web/tests/wave-tests.js, docs/experiments/arrivals-results.md). No breaking, no
// flooding, no friction, walls at the coast: true only for the open ocean, and the pages that use it say so.
//
// Two textures take turns: (height, highest so far, hour of arrival, water?) and (flow east, flow north).
import { HEADER, QUAD_VS } from "./shaders.js";
import { program, floatTexture } from "./gl.js";

const G = 9.81, R = 6.371e6, SPIN = 7.292e-5, D = Math.PI / 180, SHALLOW = 10, ROWS = 4096;
export const SOUTH = -75, NORTH = 66;      // beyond it the cells grow too narrow for the step in time; the waves of the Pacific do not need it
export const HEARD = 0.004;                // metres: what counts as arrived in the picture

const FLOW = HEADER + `
uniform sampler2D uZ, uF, uH; uniform ivec2 uSize; out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy); int e = (p.x + 1) % uSize.x, w = (p.x + uSize.x - 1) % uSize.x, n = min(p.y + 1, uSize.y - 1), s = max(p.y - 1, 0);
  vec4 h = texelFetch(uH, p, 0); vec2 f = texelFetch(uF, p, 0).xy; float z = texelFetch(uZ, p, 0).x;
  // the flow across: the mean of the four sides around, as in Python; f at the row, one step in time apart
  float N = f.y + texelFetch(uF, ivec2(e, p.y), 0).y + (p.y > 0 ? texelFetch(uF, ivec2(p.x, s), 0).y + texelFetch(uF, ivec2(e, s), 0).y : 0.0);
  float M = f.x + texelFetch(uF, ivec2(w, p.y), 0).x + (p.y < uSize.y - 1 ? texelFetch(uF, ivec2(p.x, n), 0).x + texelFetch(uF, ivec2(w, n), 0).x : 0.0);
  float m = f.x - h.x * (texelFetch(uZ, ivec2(e, p.y), 0).x - z) + (h.x > 0.0 ? h.w * N : 0.0);
  float v = f.y - h.y * (texelFetch(uZ, ivec2(p.x, n), 0).x - z) - (h.y > 0.0 ? h.w * M : 0.0);
  o = vec4(m, v, 0.0, 0.0);
}`;
const RISE = HEADER + `
uniform sampler2D uZ, uF, uH, uRow; uniform ivec2 uSize; uniform float uHour, uHeard; out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy); vec4 z = texelFetch(uZ, p, 0); if (z.w < 0.5) { o = z; return; }
  vec4 r = texelFetch(uRow, ivec2(p.y, 0), 0); vec2 f = texelFetch(uF, p, 0).xy;      // r: dt/dx, dt/(dy cos), cosine of the upper side, of the lower side
  z.x -= r.x * (f.x - texelFetch(uF, ivec2((p.x + uSize.x - 1) % uSize.x, p.y), 0).x) + r.y * (f.y * r.z - (p.y > 0 ? texelFetch(uF, ivec2(p.x, p.y - 1), 0).y * r.w : 0.0));
  z.y = max(z.y, z.x); if (z.z < 0.0 && abs(z.x) > uHeard) z.z = uHour; o = z;
}`;
const GAUGE = HEADER + `
uniform sampler2D uZ, uAt; uniform ivec2 uSize; out vec4 o;
void main() {
  vec4 a = texelFetch(uAt, ivec2(int(gl_FragCoord.x), 0), 0); ivec2 p = ivec2(floor(a.xy)); vec2 k = a.xy - vec2(p); int e = (p.x + 1) % uSize.x;
  o = vec4(mix(mix(texelFetch(uZ, p, 0).x, texelFetch(uZ, ivec2(e, p.y), 0).x, k.x), mix(texelFetch(uZ, ivec2(p.x, p.y + 1), 0).x, texelFetch(uZ, ivec2(e, p.y + 1), 0).x, k.x), k.y), 0.0, 0.0, 1.0);
}`;
// The wave as light on the water: its slopes catch a light, its height gives the colour. Drawn by looking through every pixel at the sphere.
const DRAW = HEADER + `
uniform sampler2D uZ; uniform ivec2 uSize; uniform mat4 uInv; uniform vec3 uEye; uniform vec2 uView; uniform vec4 uGrid; uniform float uFull, uShow, uPeak, uLines, uNow; out vec4 o;
// Colours of the water by how high it stands: a trough is violet, the first rise cobalt, then turquoise, and the crest white as foam.
vec3 crest(float s) { return s < 0.35 ? mix(vec3(0.03, 0.20, 0.72), vec3(0.02, 0.52, 0.86), s / 0.35) : s < 0.72 ? mix(vec3(0.02, 0.52, 0.86), vec3(0.22, 0.90, 0.88), (s - 0.35) / 0.37) : mix(vec3(0.22, 0.90, 0.88), vec3(0.96, 1.0, 0.98), (s - 0.72) / 0.28); }
vec3 trough(float s) { return mix(vec3(0.10, 0.08, 0.40), vec3(0.42, 0.30, 0.96), s); }
vec3 most(float s) { return s < 0.3 ? mix(vec3(0.07, 0.05, 0.30), vec3(0.10, 0.26, 0.80), s / 0.3) : s < 0.62 ? mix(vec3(0.10, 0.26, 0.80), vec3(0.10, 0.74, 0.86), (s - 0.3) / 0.32) : mix(vec3(0.10, 0.74, 0.86), vec3(1.0, 0.99, 0.94), (s - 0.62) / 0.38); }
vec4 at(vec2 q) {
  ivec2 p = ivec2(floor(q)); vec2 k = q - vec2(p); vec4 s = vec4(0.0); float w = 0.0;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { vec4 z = texelFetch(uZ, ivec2((p.x + i + uSize.x) % uSize.x, clamp(p.y + j, 0, uSize.y - 1)), 0); float a = (i == 0 ? 1.0 - k.x : k.x) * (j == 0 ? 1.0 - k.y : k.y) * z.w; s += z * a; w += a; }
  return vec4(s.xyz / max(w, 1e-6), w);
}
float grown(float z) { return sign(z) * pow(min(abs(z) / uFull, 1.0), 0.5); }
void main() {
  vec2 c = 2.0 * gl_FragCoord.xy / uView - 1.0; vec4 a = uInv * vec4(c, -1.0, 1.0), b = uInv * vec4(c, 1.0, 1.0); vec3 d = normalize(b.xyz / b.w - a.xyz / a.w); float k = dot(uEye, d), q = k * k - dot(uEye, uEye) + 1.0; if (q <= 0.0) discard;
  vec3 n = uEye + d * (-k - sqrt(q)); float lat = degrees(asin(clamp(n.y, -1.0, 1.0))), lon = degrees(atan(-n.z, n.x)); vec2 g = vec2(mod(lon - uGrid.y, 360.0), lat - uGrid.x) / uGrid.z; if (g.y < 0.0 || g.y > float(uSize.y - 1)) discard;
  vec4 z = at(g); if (z.w < 0.35) discard; float rim = smoothstep(0.0, 0.18, -dot(n, d));
  float e = max(1.0, 0.9 * fwidth(g.y)); vec4 zn = at(g + vec2(0.0, e)), zs = at(g - vec2(0.0, e)), ze = at(g + vec2(e, 0.0)), zw = at(g - vec2(e, 0.0));
  // A little calmer than the cells: waves as short as two or three of them are the grid's, not the sea's.
  float v = grown(0.4 * z.x + 0.15 * (zn.x + zs.x + ze.x + zw.x)), gx = grown(ze.x) - grown(zw.x), gy = grown(zn.x) - grown(zs.x), old = z.z < 0.0 ? 0.0 : smoothstep(1.2, 5.0, uNow - z.z);
  float light = clamp((gy - gx) * 1.1 / e, -1.0, 1.0), s = abs(v); vec3 col = (v > 0.0 ? crest(s) : trough(s)) * (0.72 + 0.28 * s) + vec3(0.40, 0.62, 0.66) * max(light, 0.0) * smoothstep(0.02, 0.2, s + abs(light)); float al = clamp(1.15 * s + 0.6 * abs(light), 0.0, 0.94) * (1.0 - uPeak) * (1.0 - 0.72 * old);      // what has passed is dimmed, so that the front stays in sight
  float pk = pow(clamp((0.4 * z.y + 0.15 * (zn.y + zs.y + ze.y + zw.y)) / uFull, 0.0, 1.0), 0.8); col = mix(col, most(pk), uPeak); al = mix(al, clamp(1.5 * pk - 0.06, 0.0, 0.95), uPeak);
  if (z.z > 0.45 && uLines > 0.0) { float h = z.z, w = fwidth(h); if (w < 0.6) { float l = (1.0 - smoothstep(0.6, 1.6, abs(h - round(h)) / max(w, 1e-5))) * (mod(round(h), 5.0) < 0.5 ? 0.75 : 0.3) * uLines; col = mix(col, vec3(0.86, 0.9, 0.92), l); al = max(al, l * 0.8); } }
  o = vec4(col, 1.0) * al * uShow * rim;
}`;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Wave {
  // ground: a layer of layers.js {d, grid, scales}: elevation first. factor: cells of the page's grid in one cell here (1 is 0.2 degrees).
  constructor(gl, ground, { factor = 1, dt = 0 } = {}) {
    const g = ground.grid, n = Math.floor(g.nlon / factor), step = g.dlon * factor, first = Math.ceil((SOUTH - g.lat0) / g.dlat), rows = Math.floor(((NORTH - g.lat0) / g.dlat - first) / factor), k = ground.scales[0];
    Object.assign(this, { gl, n, rows, step, lon0: g.lon0 + ((factor - 1) * g.dlon) / 2, lat0: g.lat0 + (first + (factor - 1) / 2) * g.dlat, t: 0, steps: 0, probes: [], busy: null }); this.lat = (r) => this.lat0 + r * step;
    const h = (this.h = new Float32Array(n * rows));
    for (let r = 0; r < rows; r++) for (let c = 0; c < n; c++) { let s = 0, m = 0; for (let j = 0; j < factor; j++) for (let i = 0; i < factor; i++) { const v = ground.d[2 * ((first + r * factor + j) * g.nlon + c * factor + i)]; if (v !== -32768) { s += v * k; m++; } } const z = m ? s / m : 0; h[r * n + c] = z < -SHALLOW ? -z : 0; }
    const dy = step * D * R; let limit = Infinity; for (let r = 0; r < rows; r++) { const dx = dy * Math.cos(this.lat(r) * D); let deep = 1; for (let c = 0; c < n; c++) deep = Math.max(deep, h[r * n + c]); limit = Math.min(limit, 1 / Math.sqrt(G * deep * (1 / dx ** 2 + 1 / dy ** 2))); }
    const T = (this.dt = dt || 0.8 * limit), H = new Float32Array(4 * n * rows), row = new Float32Array(4 * rows);
    for (let r = 0; r < rows; r++) {
      const la = this.lat(r) * D, c0 = Math.cos(la), dx = dy * c0; row.set([T / dx, T / (dy * c0), r < rows - 1 ? Math.cos(la + (step * D) / 2) : 0, r ? Math.cos(la - (step * D) / 2) : 0], 4 * r);
      for (let c = 0; c < n; c++) { const i = r * n + c, a = h[i], e = h[r * n + ((c + 1) % n)], u = r < rows - 1 ? h[i + n] : 0; H.set([a && e ? (G * T * (a + e)) / 2 / dx : 0, a && u ? (G * T * (a + u)) / 2 / dy : 0, a ? 1 : 0, (2 * SPIN * Math.sin(la) * T) / 4], 4 * i); }
    }
    this.H = floatTexture(gl, n, rows, H); this.row = floatTexture(gl, rows, 1, row); this.Z = [0, 1].map(() => floatTexture(gl, n, rows)); this.F = [0, 1].map(() => floatTexture(gl, n, rows)); this.i = this.j = 0;
    this.fbo = gl.createFramebuffer(); this.vao = gl.createVertexArray(); this.flow = program(gl, QUAD_VS, FLOW); this.rise = program(gl, QUAD_VS, RISE); this.gauge = program(gl, QUAD_VS, GAUGE); this.paint = program(gl, QUAD_VS, DRAW); this.ok = this._works();
  }
  _works() { const { gl } = this; this._to(this.Z[0]); const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null); return ok; }
  _to(tex, w = this.n, h = this.rows) { const { gl } = this; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.viewport(0, 0, w, h); }
  _use(p, tex) { const { gl } = this; gl.useProgram(p.p); Object.entries(tex).forEach(([k, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(p.u[k], i); }); gl.uniform2i(p.u.uSize, this.n, this.rows); }
  depth(lat, lon) { const r = Math.round((lat - this.lat0) / this.step), c = ((Math.round((lon - this.lon0) / this.step) % this.n) + this.n) % this.n; return r < 0 || r >= this.rows ? 0 : this.h[r * this.n + c]; }

  // Lift the sea: up(lat, lon) -> metres, asked only inside box = [south, north, west, east]. The clock begins again.
  // up(lat, lon): metres, known every `fine` degrees. A larger cell gets the mean over itself.
  lift(up, [s, n, w, e], fine = this.step) {
    const parts = this.step > 1.2 * fine ? [-3, -1, 1, 3] : [0];
    const { gl } = this, Z = new Float32Array(4 * this.n * this.rows); let volume = 0; for (let i = 0; i < this.n * this.rows; i++) { Z[4 * i + 2] = -1; Z[4 * i + 3] = this.h[i] ? 1 : 0; }
    for (let r = Math.max(0, Math.floor((s - this.lat0) / this.step)); r < this.rows && this.lat(r) <= n; r++) for (let q = Math.floor((w - this.lon0) / this.step); this.lon0 + q * this.step <= e; q++) { const c = ((q % this.n) + this.n) % this.n, i = r * this.n + c; if (!this.h[i]) continue; const f = this.step / 8; let v = 0; for (const x of parts) for (const y of parts) v += up(this.lat(r) + x * f, this.lon0 + q * this.step + y * f) / parts.length ** 2; if (!v) continue; Z[4 * i] = v; Z[4 * i + 1] = Math.max(0, v); if (Math.abs(v) > HEARD) Z[4 * i + 2] = 0; volume += v * Math.cos(this.lat(r) * D) * (this.step * D * R) ** 2; }
    for (const [t, d] of [[this.Z[0], Z], [this.F[0], new Float32Array(4 * this.n * this.rows)]]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.n, this.rows, gl.RGBA, gl.FLOAT, d); }
    this.i = this.j = 0; this.t = this.steps = 0; this.taken = 0; this.saved = 0; this.volume = volume; for (const p of this.probes) p.h = []; this._drop();
  }
  // Places where the height is written down, every `every` steps: [[lat, lon], ...]. Their curves: probes[i].h, one number for each this.each seconds.
  watch(places, every = 2) {
    const { gl } = this, m = places.length, a = new Float32Array(4 * Math.max(1, m)); places.forEach(([la, lo], i) => { const c = (((lo - this.lon0) / this.step) % this.n + this.n) % this.n; a[4 * i] = c; a[4 * i + 1] = clamp((la - this.lat0) / this.step, 0, this.rows - 1.001); });
    if (this.at) { gl.deleteTexture(this.at); gl.deleteTexture(this.log); } this._drop(); this.probes = places.map((p) => ({ at: p, h: [] })); this.every = every; this.each = every * this.dt; this.taken = this.saved = 0; this.at = floatTexture(gl, Math.max(1, m), 1, a); this.log = floatTexture(gl, Math.max(1, m), ROWS);
  }
  run(steps) {
    const { gl } = this; gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(this.vao);
    for (let s = 0; s < steps; s++) {
      if (this.probes.length && this.steps % this.every === 0 && this.taken < ROWS) { this._to(this.log, this.probes.length, ROWS); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, this.taken, this.probes.length, 1); this._use(this.gauge, { uZ: this.Z[this.i], uAt: this.at }); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST); this.taken++; }
      this._to(this.F[1 - this.j]); this._use(this.flow, { uZ: this.Z[this.i], uF: this.F[this.j], uH: this.H }); gl.drawArrays(gl.TRIANGLES, 0, 3); this.j = 1 - this.j; this.t += this.dt; this.steps++;
      this._to(this.Z[1 - this.i]); this._use(this.rise, { uZ: this.Z[this.i], uF: this.F[this.j], uH: this.H, uRow: this.row }); gl.uniform1f(this.rise.u.uHour, this.t / 3600); gl.uniform1f(this.rise.u.uHeard, HEARD); gl.drawArrays(gl.TRIANGLES, 0, 3); this.i = 1 - this.i;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  // Bring home what the gauges wrote, without waiting for the card: asked for in one frame, fetched in a later one.
  collect(now = false) {
    const { gl } = this, m = this.probes.length; if (!m) return;
    if (!this.busy && this.taken > this.saved) { const from = this.saved, k = this.taken - from; this._to(this.log, m, ROWS); if (!now) { const b = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, 16 * m * k, gl.STREAM_READ); gl.readPixels(0, from, m, k, gl.RGBA, gl.FLOAT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); this.busy = { b, k, from, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) }; gl.flush(); } else { const d = new Float32Array(4 * m * k); gl.readPixels(0, from, m, k, gl.RGBA, gl.FLOAT, d); this._keep(d, k); } gl.bindFramebuffer(gl.FRAMEBUFFER, null); return; }
    if (!this.busy) return; const s = gl.clientWaitSync(this.busy.sync, 0, 0); if (s === gl.TIMEOUT_EXPIRED && !now) return;
    if (now) gl.finish(); const d = new Float32Array(4 * m * this.busy.k); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.busy.b); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); const { k } = this.busy; this._drop(); this._keep(d, k); if (now) this.collect(true);
  }
  _keep(d, k) { const m = this.probes.length; for (let r = 0; r < k; r++) for (let i = 0; i < m; i++) this.probes[i].h.push(d[4 * (r * m + i)]); this.saved += k; }
  _drop() { if (this.busy) { this.gl.deleteSync(this.busy.sync); this.gl.deleteBuffer(this.busy.b); this.busy = null; } }
  // The whole field, for tests: (height, highest, hour, water).
  read() { const { gl } = this, d = new Float32Array(4 * this.n * this.rows); this._to(this.Z[this.i]); gl.readPixels(0, 0, this.n, this.rows, gl.RGBA, gl.FLOAT, d); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return d; }

  // full: metres that give the full colour (the picture grows with the root of the height). peak: 0 the wave now, 1 the highest everywhere so far. lines: one for each hour.
  draw(view, { full = 2, show = 1, peak = 0, lines = 0 } = {}) {
    if (view.flat || show <= 0) return; const { gl } = this, u = this.paint.u; gl.bindVertexArray(this.vao); this._use(this.paint, { uZ: this.Z[this.i] }); gl.uniformMatrix4fv(u.uInv, false, view.inv); gl.uniform3fv(u.uEye, view.eye); gl.uniform2f(u.uView, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform4f(u.uGrid, this.lat0, this.lon0, this.step, 0);
    gl.uniform1f(u.uFull, full); gl.uniform1f(u.uNow, this.t / 3600); gl.uniform1f(u.uShow, show); gl.uniform1f(u.uPeak, peak); gl.uniform1f(u.uLines, lines); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
  }
  dispose() { const { gl } = this; this._drop(); for (const t of [this.H, this.row, ...this.Z, ...this.F, this.at, this.log]) if (t) gl.deleteTexture(t); for (const p of [this.flow, this.rise, this.gauge, this.paint]) gl.deleteProgram(p.p); gl.deleteFramebuffer(this.fbo); gl.deleteVertexArray(this.vao); }
}
