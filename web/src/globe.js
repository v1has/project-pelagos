// Sphere, land tint, graticule and coastlines.
import { program, rgbaTexture, int16Texture, bindTex } from "./gl.js";
import { setView } from "./projection-view.js";
import { GLOBE_VS, GLOBE_FS, LINE_VS, LINE_FS, int16Fields } from "./shaders.js";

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
      out.push(bm.lineXY[2 * k + 1] / 100, bm.lineXY[2 * k] / 100,
               bm.lineXY[2 * k + 3] / 100, bm.lineXY[2 * k + 2] / 100);
  return new Float32Array(out);
}

export class Globe {
  constructor(gl, basemap, { landSize = [4096, 2048], int16 = false } = {}) {
    this.gl = gl;
    this.prog = program(gl, GLOBE_VS, int16 ? int16Fields(GLOBE_FS) : GLOBE_FS);
    // Samplers must point at a texture of their own type even when no overlay is drawn.
    this.noField = int16 ? int16Texture(gl, 1, 1, new Int16Array([-32768, -32768])) : null;
    this.lineProg = program(gl, LINE_VS, LINE_FS);
    const m = sphereMesh();
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, m.pos, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.prog.p, "aPos");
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
    this.coast = this._lineVAO(coastSegments(basemap));
  }

  _lineVAO(data) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.lineProg.p, "aLatLon");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return { vao, n: data.length / 2 };
  }

  // overlay: {mode, a0, a1, b0, b1, w, grid, dims, ramp, max, alpha}
  // mode 3 is a diagnostic: unshaded grey = |A| / max, used by the rendering tests.
  // view: Camera.matrices(); with view.flat set the ocean map's disc is drawn instead.
  draw(view, overlay) {
    const gl = this.gl, { p, u } = this.prog;
    gl.useProgram(p);
    setView(gl, u, view);
    gl.uniform1i(u.uLand, bindTex(gl, 0, this.landTex));
    const o = overlay;
    gl.uniform1i(u.uMode, o ? o.mode : 0);
    if (!o) {
      // Unread in mode 0, but every sampler must still point at a texture of its own type:
      // WebGL refuses the whole draw if, say, uRamp's unit holds an integer field.
      gl.uniform1i(u.uRamp, bindTex(gl, 1, this.landTex));
      for (const [k, unit] of [["uA0", 2], ["uA1", 3], ["uB0", 4], ["uB1", 5]]) gl.uniform1i(u[k], bindTex(gl, unit, this.noField || this.landTex));
    }
    if (o) {
      if (this.noField) { gl.uniform2fv(u.uSOA, o.soA); gl.uniform2fv(u.uSOB, o.soB || o.soA); }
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
    }
    // The globe owns its culling state: only front (outward-facing) triangles are drawn,
    // so the near surface is what the depth buffer keeps.
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    if (view.flat) { gl.bindVertexArray(this.discVAO); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    else { gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_INT, 0); }
    gl.bindVertexArray(null);
    gl.disable(gl.CULL_FACE);
  }

  drawLines(view, { graticule = 0.06, coast = 0.5 } = {}) {
    const gl = this.gl, { p, u } = this.lineProg;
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
