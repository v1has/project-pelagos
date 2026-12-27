// A coast that is the same thing to the eye and to what drifts: shapes of 1:10m, turned into cells of 0.01 degrees around
// one place. The cells are the texture the globe shows and the land on which a path ends. Prototype; see docs/research/geography.md.
const STEP = 10;                                    // thousandths of a degree
export async function loadCoast(url = "coast.bin.gz") {
  const r = await fetch(url); if (!r.ok) throw new Error("coast.bin.gz is missing: python research/geography/pack_coast.py");
  const d = new Int32Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()), m = d[0];
  return { m, off: d.subarray(2, 3 + m), box: d.subarray(3 + m, 3 + 5 * m), xy: d.subarray(3 + 5 * m) };
}
// The same rule as cells() of research/geography/pack_coast.py, checked cell by cell. lat0, lon0: the corner in whole cells.
export function cells({ m, off, box, xy }, lat0, lon0, n) {
  const a = new Uint8Array(n * n), X0 = lon0 * STEP, Y0 = lat0 * STEP, X1 = X0 + n * STEP, Y1 = Y0 + n * STEP, tiny = [], lines = [];
  for (let i = 0; i < m; i++) {
    const b = 4 * i; if (box[b + 2] < X0 || box[b + 3] < Y0 || box[b] > X1 || box[b + 1] > Y1) continue;
    if (box[b + 2] - box[b] < 2 * STEP && box[b + 3] - box[b + 1] < 2 * STEP) tiny.push(off[i]);
    for (let k = off[i]; k < off[i + 1] - 1; k++) {
      const x1 = xy[2 * k], y1 = xy[2 * k + 1], x2 = xy[2 * k + 2], y2 = xy[2 * k + 3];
      if (Math.max(x1, x2) >= X0 && Math.min(x1, x2) <= X1 && Math.max(y1, y2) >= Y0 && Math.min(y1, y2) <= Y1) lines.push(y1 / 1000, x1 / 1000, y2 / 1000, x2 / 1000);
      if (y1 === y2) continue;
      const lo = Math.min(y1, y2), hi = Math.max(y1, y2), r1 = Math.min(n - 1, -Math.floor((Y0 + STEP / 2 - hi) / STEP) - 1);
      for (let r = Math.max(0, -Math.floor((Y0 + STEP / 2 - lo) / STEP)); r <= r1; r++) {
        const x = x1 + ((Y0 + (r + 0.5) * STEP - y1) * (x2 - x1)) / (y2 - y1), c = Math.max(0, Math.ceil((x - X0) / STEP - 0.5)); if (c < n) a[r * n + c] ^= 1;
      }
    }
  }
  for (let r = 0; r < n; r++) for (let c = 1, i = r * n + 1; c < n; c++, i++) a[i] ^= a[i - 1];
  for (const k of tiny) { const r = Math.floor((xy[2 * k + 1] - Y0) / STEP), c = Math.floor((xy[2 * k] - X0) / STEP); if (r >= 0 && c >= 0 && r < n && c < n) a[r * n + c] = 1; }
  return { a, n, lat0: lat0 / 100, lon0: lon0 / 100, size: n / 100, lines: new Float32Array(lines) };
}
export const landIn = (w, else_) => (lat, lon) => { const r = Math.floor((lat - w.lat0) * 100), c = Math.floor((lon - w.lon0) * 100); return r >= 0 && c >= 0 && r < w.n && c < w.n ? w.a[r * w.n + c] === 1 : else_(lat, lon); };

// Lay the window over the globe of the real page: one more texture in its shader, and finer lines inside it.
export class Detail {
  constructor(win, core, coast) { Object.assign(this, { win, core, coast, w: null, ms: [] }); this.wide = { ...core.globe.coast }; }
  async begin() {
    const { core, win } = this, { gl, globe } = core, base = win.location.pathname.replace(/[^/]*$/, ""), [{ GLOBE_VS, globeFS, int16Fields }, { program }, { loadBasemap }] = await Promise.all([import(`${base}src/shaders.js`), import(`${base}src/gl.js`), import(`${base}src/globe.js`)]);
    const line = /float land = texture\(uLand, (.*)\)\.r;/, src = (kind) => { const s = globeFS(kind); if (!line.test(s)) throw new Error("the globe's shader has changed"); return int16Fields(s.replace("uniform sampler2D uLand;", "uniform sampler2D uLand;\nuniform sampler2D uNear; uniform vec3 uBox;").replace(line, (all) => `${all}\n  vec2 w = (ll.yx - uBox.xy) / uBox.z, e = min(w, 1.0 - w);\n  land = mix(land, texture(uNear, w).r, smoothstep(0.0, 0.01, min(e.x, e.y)));`)); };
    this.tex = gl.createTexture(); const progs = {}, self = this;
    globe.prog = (kind) => { const g = (progs[kind] ||= program(gl, GLOBE_VS, src(kind))), w = self.w; gl.useProgram(g.p); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, self.tex); gl.uniform1i(g.u.uNear, 7); gl.uniform3f(g.u.uBox, ...(w ? [w.lon0, w.lat0, w.size] : [999, 999, 1])); return g; };
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new win.Uint8Array(1));
    const bm = await loadBasemap(`${base}assets/basemap.bin`), out = []; for (let l = 0; l < bm.lineOff.length - 1; l++) for (let k = bm.lineOff[l]; k < bm.lineOff[l + 1] - 1; k++) out.push(bm.lineXY[2 * k + 1] / 100, bm.lineXY[2 * k] / 100, bm.lineXY[2 * k + 3] / 100, bm.lineXY[2 * k + 2] / 100); this.far = out;
  }
  // Around a place, if the one there is does not hold it well inside.
  look(lat, lon, n = 1200) {
    const { w, core } = this, { gl, globe } = core; if (w && Math.abs(lat - w.lat0 - w.size / 2) < w.size / 5 && Math.abs(lon - w.lon0 - w.size / 2) < w.size / 5) return w;
    const t = performance.now(), v = (this.w = cells(this.coast, Math.round(lat * 100) - n / 2, Math.round(lon * 100) - n / 2, n)), px = new this.win.Uint8Array(n * n); for (let i = 0; i < px.length; i++) px[i] = v.a[i] ? 255 : 0;
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, px); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
    const f = this.far, seg = [], ins = (la, lo) => la > v.lat0 && lo > v.lon0 && la < v.lat0 + v.size && lo < v.lon0 + v.size; for (let i = 0; i < f.length; i += 4) if (!ins(f[i], f[i + 1])) seg.push(f[i], f[i + 1], f[i + 2], f[i + 3]);
    const all = new this.win.Float32Array(seg.length + v.lines.length); all.set(seg); all.set(v.lines, seg.length); this.lines && gl.deleteBuffer(this.lines.buf); globe.coast = this.lines = globe._lineVAO(all); this.ms.push(performance.now() - t); return v;
  }
  off() { this.w = null; this.core.globe.coast = this.wide; }
}
