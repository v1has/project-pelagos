// Dye: hold the water and a patch of specks is let go there, then carried by the currents.
//
// The specks follow the same RK4 integration as the release lab (release.js, pelagos/release.py)
// in the full-resolution field, one hour at a time, off the frame. Positions are kept as one
// buffer per hour; the vertex shader moves between two hours, so drawing costs nothing per speck.
// They show where the model's surface water goes: no mixing, no waves, no sinking, no wind slip.
import { programLater } from "./gl.js";
import { latLonToXyz, xyzToLatLon, tangents, EARTH_RADIUS_M } from "./geo.js";
import { releaseTracks, fieldSource } from "./release.js";
import { HEADER, COMMON, PROJECT, define } from "./shaders.js";
import { setView, shaped } from "./projection-view.js";
import { ashore } from "./drift-engine.js";
import { toTheCoast } from "./drift-data.js";

const R_KM = EARTH_RADIUS_M / 1000;

// n places spread evenly over a disc of radius km around a place: [[lat, lon, share of radius]].
export function disc(lat, lon, km, n) {
  const c = latLonToXyz(lat, lon), [e, no] = tangents(c), out = [];
  for (let i = 0; i < n; i++) {
    const q = Math.sqrt((i + 0.5) / n), a = (q * km) / R_KM, b = i * Math.PI * (3 - Math.sqrt(5));
    const s = Math.sin(a), x = Math.sin(b) * s, y = Math.cos(b) * s, z = Math.cos(a);
    out.push([...xyzToLatLon(...c.map((v, k) => v * z + e[k] * x + no[k] * y)), q]);
  }
  return out;
}

// Size and place of a patch of unit vectors (xyzxyz..., 0 0 0 = gone): its middle, and length and
// width as four standard deviations along its axes, which for a fresh disc is its diameter.
export function patch(p) {
  const m = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < p.length; i += 3) if (p[i] || p[i + 1] || p[i + 2]) { m[0] += p[i]; m[1] += p[i + 1]; m[2] += p[i + 2]; n++; }
  if (!n) return null;
  const l = Math.hypot(...m), c = m.map((v) => v / l), [e, no] = tangents(c);
  let xx = 0, xy = 0, yy = 0;
  for (let i = 0; i < p.length; i += 3) {
    if (!p[i] && !p[i + 1] && !p[i + 2]) continue;
    const z = p[i] * c[0] + p[i + 1] * c[1] + p[i + 2] * c[2], k = Math.acos(Math.min(1, z)) / Math.max(1e-9, Math.sqrt(1 - Math.min(1, z * z)));
    const x = k * (p[i] * e[0] + p[i + 1] * e[1] + p[i + 2] * e[2]), y = k * (p[i] * no[0] + p[i + 1] * no[1] + p[i + 2] * no[2]);
    xx += x * x; xy += x * y; yy += y * y;
  }
  xx /= n; xy /= n; yy /= n;
  const h = (xx + yy) / 2, d = Math.hypot((xx - yy) / 2, xy);
  return { n, at: xyzToLatLon(...c), long: 4 * R_KM * Math.sqrt(h + d), wide: 4 * R_KM * Math.sqrt(Math.max(0, h - d)) };
}

const VS = HEADER + COMMON + PROJECT + `
layout(location = 0) in vec3 aA; layout(location = 1) in vec3 aB; layout(location = 2) in float aQ;
uniform float uMix, uSize, uInk;
out vec4 vColor;
uniform vec3 uIn, uOut;
void main() {
  float fade;
  bool gone = dot(aA, aA) < 0.5 || dot(aB, aB) < 0.5;
  vec3 n = gone ? vec3(0.0, 1.0, 0.0) : normalize(mix(aA, aB, uMix));
  gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : project(n, 1.0025, fade);
  gl_PointSize = uSize;
  vColor = gone ? vec4(0.0) : vec4(mix(uIn, uOut, aQ * aQ), uInk * smoothstep(0.0, 0.2, fade));
}
`;
const FS = HEADER + `
in vec4 vColor;
out vec4 frag;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float a = vColor.a * (exp(-3.2 * dot(q, q)) - 0.04);
  if (a < 0.01) discard;
  frag = vec4(vColor.rgb, a);
}
`;
// Plastic does not blur into its neighbours: a point of it is a white bead, the same as in the cut sea (block.js).
const PIECE_FS = HEADER + `
in vec4 vColor; out vec4 frag;
void main() { float r = length(gl_PointCoord * 2.0 - 1.0), a = (smoothstep(0.66, 0.40, r) + 0.30 * exp(-3.6 * r * r) * step(r, 1.0)) * vColor.a; if (a < 0.01) discard; frag = vec4(0.95, 0.96, 0.94, min(a, 1.0)); }
`;
export const DYE_SOURCES = [VS, FS], PIECE_SOURCES = [VS, PIECE_FS];
export const INKS = { water: [[1.0, 0.93, 0.78], [1.0, 0.36, 0.30]], air: [[1, 1, 1], [0.62, 0.66, 0.98]],
  yours: [[1.0, 0.82, 0.92], [0.95, 0.33, 0.61]], reach: [[0.36, 0.2, 0.22], [1.0, 0.56, 0.4]], plain: [[0.96, 0.94, 0.88], [0.96, 0.94, 0.88]],
  oil: [[1.0, 0.78, 0.28], [0.80, 0.42, 0.06]], person: [[1, 1, 1], [0.72, 0.82, 1]], raft: [[0.62, 1, 0.76], [0.20, 0.74, 0.48]], computed: [[0.7, 1, 0.95], [0.2, 0.8, 0.74]] };

export class Dye {
  constructor(gl, { n = 1500, pieces = false } = {}) {
    Object.assign(this, { gl, n, pieces });      // pieces: plastic, not ink
    this.progs = {};
    this.vao = gl.createVertexArray();
    this.buf = gl.createBuffer(); this.qBuf = gl.createBuffer();
    this.run = null;                    // {lat, lon, km, t0, hours, done, pos, ink, frozen, error}
  }

  _prog(form) { return (this.progs[form] ||= programLater(this.gl, form ? define(VS, form) : VS, this.pieces ? PIECE_FS : FS))(); }

  // field: StreamedField. frozen: the currents stand still at t0, the dye does not. shore: promise of the land that is drawn
  // there (coast.js), or of null; it is finer than the model's, so the water is carried on to it and a speck ends where it meets it.
  async pour({ field, lat, lon, km, t0, hours = 72, frozen = false, ink = "water", shore = null }) {
    this.clear();
    const ctrl = (this.ctrl = new AbortController()), n = this.n, start = disc(lat, lon, km, n), gl = this.gl;
    const run = (this.run = { lat, lon, km, t0, hours, done: 0, frozen, ink, error: null, land: null, gone: new Uint8Array(n), dry: new Uint8Array(n), pos: new Float32Array(3 * n * (hours + 1)) });
    start.forEach(([la, lo], i) => run.pos.set(latLonToXyz(la, lo), 3 * i));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.qBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(start.map((s) => s[2])), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, run.pos, gl.DYNAMIC_DRAW);
    const put = (k, tracks) => {
      const part = run.pos.subarray(3 * n * k, 3 * n * (k + 1));
      part.fill(0);
      tracks.forEach((tr, i) => { if (tr.length === k + 1) part.set(latLonToXyz(tr[k].lat, tr[k].lon), 3 * i); });
      if (run.land) this._trim(run, k);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 12 * n * k, part);
      run.done = k;
    };
    try {
      run.land = await shore; if (this.run !== run) return run; let source = fieldSource(field); if (run.land) source = toTheCoast(field, lat, lon, source);
      let began = performance.now(); const tracks = await releaseTracks(source, start, t0, t0 + hours, { frozen, dtS: 1800, signal: ctrl.signal, onHour: (tr, k) => {
        if (this.run !== run) return undefined;
        if (k === 1) put(0, tr.map((t) => t.slice(0, 1)));       // specks that began on land are gone
        put(k, tr);
        if (performance.now() - began < 7) return undefined;     // leave the rest of each frame to drawing
        return new Promise((ok) => requestAnimationFrame(() => { began = performance.now(); ok(); }));
      } });
      if (this.run === run && tracks.every((t, i) => !t.length || run.dry[i])) run.error = "land";
    } catch (e) { if (this.run === run) run.error = e.message; }
    return run;
  }

  _trim(run, k) {
    const { pos, gone, land } = run, n = this.n, row = 3 * n * k;
    for (let i = 0; i < n; i++) {
      const j = row + 3 * i; if (!gone[i] && (pos[j] || pos[j + 1] || pos[j + 2])) {
        const [la, lo] = xyzToLatLon(pos[j], pos[j + 1], pos[j + 2]), b = j - 3 * n; if (k ? ashore(land, ...xyzToLatLon(pos[b], pos[b + 1], pos[b + 2]), la, lo) : land(la, lo)) { gone[i] = 1; if (!k) run.dry[i] = 1; }
      }
      if (gone[i]) pos[j] = pos[j + 1] = pos[j + 2] = 0;
    }
  }

  // Specks worked out elsewhere (lesson-adrift.js). pos: one row of unit vectors per hour, 0 0 0 = gone; q: 0..1 for each,
  // its place between the two colours of the ink; km: how large the patch is, for the size of a speck, or space: km between them.
  show({ pos, q, hours, lat = 0, lon = 0, km = 0, space = 0, t0 = 0, ink = "water" }) {
    const gl = this.gl; this.clear(); this.n = q.length;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.qBuf); gl.bufferData(gl.ARRAY_BUFFER, q, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
    return (this.run = { lat, lon, km, space, t0, hours, done: hours, frozen: false, ink, error: null, pos });
  }

  clear() { this.ctrl?.abort(); this.run = null; }

  // Hour and share of the next one at time t, never past what has been computed.
  _when(t) {
    const r = this.run, h = Math.min(Math.max(0, t - r.t0), r.done), k = Math.min(Math.floor(h), Math.max(0, r.done - 1));
    return [k, r.done ? h - k : 0];
  }

  // Size and place of the patch now (patch()), with the hours passed and the distance covered.
  stats(t) {
    const r = this.run;
    if (!r) return null;
    const [k, w] = this._when(t), n = 3 * this.n, a = r.pos.subarray(n * k, n * (k + 1)), b = r.done ? r.pos.subarray(n * (k + 1), n * (k + 2)) : a, p = new Float32Array(n);
    for (let i = 0; i < n; i += 3) {
      if ((a[i] || a[i + 1] || a[i + 2]) && (b[i] || b[i + 1] || b[i + 2])) {
        const x = [0, 1, 2].map((j) => a[i + j] + (b[i + j] - a[i + j]) * w), l = Math.hypot(...x);
        for (let j = 0; j < 3; j++) p[i + j] = x[j] / l;
      }
    }
    const s = patch(p);
    if (!s) return null;
    const c = latLonToXyz(...s.at), o = latLonToXyz(r.lat, r.lon);
    return { ...s, hours: k + w, share: s.n / this.n, moved: R_KM * Math.acos(Math.min(1, c[0] * o[0] + c[1] * o[1] + c[2] * o[2])) };
  }

  // Each speck is drawn as a soft blot a few times wider than the space between specks, so that
  // together they look like ink. pxPerRad: scale of the picture at the surface, device pixels.
  draw(view, t, pxPerRad, px = 1) {
    const r = this.run, prog = r && !this.hidden && this._prog(shaped(view));
    if (!prog) return;
    const gl = this.gl, { p, u } = prog, [k, w] = this._when(t), step = 12 * this.n;
    gl.useProgram(p);
    setView(gl, u, view);
    gl.uniform1f(u.uMix, w); const space = (r.space ? r.space / R_KM : (r.km / R_KM) * Math.sqrt(Math.PI / this.n)) * pxPerRad, size = this.pieces ? Math.min(18, Math.max(8, 3.6 * space / px)) * px : Math.min(64, Math.max(2.5 * px, 4 * space));
    gl.uniform1f(u.uSize, size); gl.uniform1f(u.uInk, (this.fade ?? 1) * (this.pieces ? 1 : Math.min(0.75, Math.max(0.34, (0.5 * space) / px))));      // fade: from 0, not there, to 1
    gl.uniform3fv(u.uIn, INKS[r.ink][0]); gl.uniform3fv(u.uOut, INKS[r.ink][1]);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    for (const [loc, hour] of [[0, k], [1, r.done ? k + 1 : k]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 12, step * hour); }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.qBuf);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 4, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, Math.min(this.n, Math.round(this.limit ?? this.n)));      // limit: only so many of them
    gl.depthMask(true); gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}
