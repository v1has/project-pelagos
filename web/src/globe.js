// Sphere, land tint, graticule and coastlines.
import { program, programLater, rgbaTexture, bindTex } from "./gl.js";
import { setView, shaped, NEAR_UNIT } from "./projection-view.js";
import { GLOBE_VS, globeFS, LINE_VS, LINE_FS, int16Fields, define } from "./shaders.js";

// Unit sphere, rows from the south pole northward, columns eastward from 180°W.
export function sphereMesh(nLon = 192, nLat = 96) {
  const pos = [], idx = [];
  for (let i = 0; i <= nLat; i++) {
    const lat = -90 + (180 * i) / nLat, p = (lat * Math.PI) / 180;
    for (let j = 0; j <= nLon; j++) {
      const l = ((-180 + (360 * j) / nLon) * Math.PI) / 180;
      pos.push(Math.cos(p) * Math.cos(l), Math.sin(p), -Math.cos(p) * Math.sin(l));
    }
  }
  for (let i = 0; i < nLat; i++)
    for (let j = 0; j < nLon; j++) {
      const a = i * (nLon + 1) + j, b = a + nLon + 1;
      // Counter-clockwise seen from outside (east × north = outward), so back-face
      // culling removes the far half and keeps the near surface.
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}

export async function loadBasemap(url) {
  const buf = await (await fetch(url)).arrayBuffer();
  const magic = new TextDecoder().decode(new Uint8Array(buf, 0, 4));
  if (magic !== "PBM1") throw new Error("bad basemap");
  const [nLines, nLinePts, nRings, nRingPts] = new Uint32Array(buf, 4, 4);
  let o = 20;
  const lineOff = new Uint32Array(buf, o, nLines + 1); o += 4 * (nLines + 1);
  const lineXY = new Int16Array(buf, o, nLinePts * 2); o += 4 * nLinePts;
  const ringOff = new Uint32Array(buf, o, nRings + 1); o += 4 * (nRings + 1);
  const ringXY = new Int16Array(buf, o, nRingPts * 2);
  return { lineOff, lineXY, ringOff, ringXY };
}

// Rasterise land polygons into an equirectangular mask (red channel = land).
function landCanvas(bm, w, h) {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const g = cv.getContext("2d");
  g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
  g.fillStyle = "#fff";
  g.beginPath();
  for (let r = 0; r < bm.ringOff.length - 1; r++) {
    for (let k = bm.ringOff[r]; k < bm.ringOff[r + 1]; k++) {
      const x = ((bm.ringXY[2 * k] / 100 + 180) / 360) * w, y = ((90 - bm.ringXY[2 * k + 1] / 100) / 180) * h;
      k === bm.ringOff[r] ? g.moveTo(x, y) : g.lineTo(x, y);
    }
    g.closePath();
  }
  g.fill("evenodd");
  return cv;
}

function graticule(step = 30, res = 2) {
  const out = [];
  for (let lon = -180; lon < 180; lon += step)
    for (let lat = -90; lat < 90; lat += res) out.push(lat, lon, lat + res, lon);
  for (let lat = -60; lat <= 60; lat += step)
    for (let lon = -180; lon < 180; lon += res) out.push(lat, lon, lat, lon + res);
  return new Float32Array(out);
}

function coastSegments(bm) {
  const out = [];
  for (let l = 0; l < bm.lineOff.length - 1; l++)
    for (let k = bm.lineOff[l]; k < bm.lineOff[l + 1] - 1; k++)
      // the source cuts the land at the date line: that edge is no coast
      if (!(bm.lineXY[2 * k] === bm.lineXY[2 * k + 2] && Math.abs(bm.lineXY[2 * k]) === 18000)) out.push(bm.lineXY[2 * k + 1] / 100, bm.lineXY[2 * k] / 100,
               bm.lineXY[2 * k + 3] / 100, bm.lineXY[2 * k + 2] / 100);
  return new Float32Array(out);
}

export class Globe {
  constructor(gl, basemap, { landSize = [4096, 2048], int16 = false } = {}) {
    this.gl = gl;
    this.progs = {};          // compiled when first drawn, see globeFS
    this.prog = (kind) => (this.progs[kind] ||= program(gl, GLOBE_VS, int16 ? int16Fields(globeFS(kind)) : globeFS(kind)));
    this.prog("PLAIN");
    this.int16 = int16;
    this.lineProg = program(gl, LINE_VS, LINE_FS);
    const m = sphereMesh();
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, m.pos, gl.STATIC_DRAW);
    const loc = 0   /* layout(location = 0) in GLOBE_VS */;
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
    this.nIdx = m.idx.length;
    gl.bindVertexArray(null);
    this.discVAO = gl.createVertexArray();     // square holding the radius-2 disc, counter-clockwise
    gl.bindVertexArray(this.discVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-2.01, -2.01, 0, 2.01, -2.01, 0, -2.01, 2.01, 0, 2.01, 2.01, 0]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.landTex = rgbaTexture(gl, landCanvas(basemap, ...landSize), { repeatS: true, red: true });
    this.grat = this._lineVAO(graticule());
    this.wide = coastSegments(basemap);
    this.coast = this._lineVAO(this.wide);
    this.nearTex = gl.createTexture();                       // the fine coast around one place (coast.js)
    this._nearTexture(new Uint8Array(1), 1);
    this.box = [999, 999, 1];                                // its west, south and size in degrees: none yet
  }

  _nearTexture(px, n) {
    const gl = this.gl; bindTex(gl, NEAR_UNIT, this.nearTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, px);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  }
  // w: a window of cells (coast.js). Inside it the land and the lines are its own; outside they stay as they are.
  setNear(w) {
    const px = new Uint8Array(w.n * w.n); for (let i = 0; i < px.length; i++) px[i] = w.a[i] ? 255 : 0;
    this._nearTexture(px, w.n); this.box = [w.lon0, w.lat0, w.size];
    const f = this.wide, out = [], within = (la, lo) => { const x = (((lo - w.lon0) % 360) + 360) % 360; return la > w.lat0 && la < w.lat0 + w.size && x < w.size; };
    for (let i = 0; i < f.length; i += 4) if (!within(f[i], f[i + 1])) out.push(f[i], f[i + 1], f[i + 2], f[i + 3]);
    const all = new Float32Array(out.length + w.lines.length); all.set(out); all.set(w.lines, out.length);
    const old = this.coast; this.coast = this._lineVAO(all); this.gl.deleteBuffer(old.buf); this.gl.deleteVertexArray(old.vao);
  }
  // Give a program the fine coast, on a unit nothing else uses.
  bindNear(u) { const gl = this.gl; gl.uniform1i(u.uNear, bindTex(gl, NEAR_UNIT, this.nearTex)); gl.uniform3fv(u.uBox, this.box); }

  _lineVAO(data) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const loc = 0   /* layout(location = 0) in LINE_VS */;
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return { vao, buf: b, n: data.length / 2 };
  }

  // The line program for this view; null while the one for a shaped Earth compiles.
  _lines(view) { return shaped(view) ? (this.shapedLines ||= programLater(this.gl, define(LINE_VS, "SHAPED"), LINE_FS))() : this.lineProg; }

  // A one-pixel path through points given as lat, lon, lat, lon, ... (the thread of the cut).
  drawPath(view, latlon, color, radius = 1.002) {
    const gl = this.gl, prog = this._lines(view);
    if (!prog || latlon.length < 4) return;
    this.path ||= this._lineVAO(new Float32Array(0));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.path.buf);
    gl.bufferData(gl.ARRAY_BUFFER, latlon, gl.DYNAMIC_DRAW);
    gl.useProgram(prog.p);
    setView(gl, prog.u, view);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(prog.u.uRadius, radius);
    gl.uniform4f(prog.u.uColor, ...color);
    gl.bindVertexArray(this.path.vao);
    gl.drawArrays(gl.LINE_STRIP, 0, latlon.length / 2);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  }

  // overlay: {mode, a0, a1, b0, b1, w, grid, dims, ramp, max, alpha}
  // mode 3 is a diagnostic: unshaded grey = |A| / max, used by the rendering tests.
  // view: Camera.matrices(); with view.flat set the ocean map's disc is drawn instead.
  draw(view, overlay) {
    // Without an overlay the program has no field samplers at all: WebGL refuses a draw when
    // a sampler, even an unread one, is left on a unit holding another type of texture.
    const gl = this.gl, { p, u } = this.prog(!overlay ? "PLAIN" : overlay.mode === 4 ? "VORTICITY" : "FIELD_MODES");
    gl.useProgram(p);
    setView(gl, u, view);
    gl.uniform1i(u.uLand, bindTex(gl, 0, this.landTex));
    this.bindNear(u);
    const o = overlay;
    if (o) {
      gl.uniform1i(u.uMode, o.mode);
      if (this.int16) { gl.uniform2fv(u.uSOA, o.soA); gl.uniform2fv(u.uSOB, o.soB || o.soA); }
      gl.uniform1i(u.uRamp, bindTex(gl, 1, o.ramp));
      gl.uniform1i(u.uA0, bindTex(gl, 2, o.a0));
      gl.uniform1i(u.uA1, bindTex(gl, 3, o.a1));
      gl.uniform1i(u.uB0, bindTex(gl, 4, o.b0 || o.a0));
      gl.uniform1i(u.uB1, bindTex(gl, 5, o.b1 || o.a1));
      gl.uniform1f(u.uW, o.w);
      gl.uniform4fv(u.uGrid, o.grid);
      gl.uniform2i(u.uDims, o.dims[0], o.dims[1]);
      gl.uniform1f(u.uRangeMax, o.max);
      gl.uniform1f(u.uOverlayAlpha, o.alpha);
      gl.uniform1f(u.uOnLand, o.sea ? 0 : 0.8);              // a field of the sea has nothing to say on land
    }
    // The globe owns its culling state: only front (outward-facing) triangles are drawn,
    // so the near surface is what the depth buffer keeps.
    gl.enable(gl.DEPTH_TEST);
    const part = view.open !== null && view.open !== undefined;        // being unrolled: both sides may show
    if (!part) gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    if (view.flat && !part) { gl.bindVertexArray(this.discVAO); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    else { gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_INT, 0); }
    gl.bindVertexArray(null);
    gl.disable(gl.CULL_FACE);
  }

  drawLines(view, { graticule = 0.06, coast = 0.5 } = {}) {
    const gl = this.gl, prog = this._lines(view);
    if (!prog) return;
    const { p, u } = prog;
    gl.useProgram(p);
    setView(gl, u, view);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const [geom, alpha, r, color] of [[this.grat, graticule, 1.0006, [0.55, 0.65, 0.75]],
                                            [this.coast, coast, 1.0009, [0.78, 0.82, 0.86]]]) {
      gl.uniform1f(u.uRadius, r);
      gl.uniform4f(u.uColor, color[0], color[1], color[2], alpha);
      gl.bindVertexArray(geom.vao);
      gl.drawArrays(gl.LINES, 0, geom.n);
    }
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
