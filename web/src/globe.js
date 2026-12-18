// Sphere, land tint, graticule and coastlines.
import { program, rgbaTexture, bindTex } from "./gl.js";
import { GLOBE_VS, GLOBE_FS, LINE_VS, LINE_FS } from "./shaders.js";
import { SPILHAUS_BASIS, spilhausForwardXyz } from "./projection.js";
import { latLonToXyz } from "./geo.js";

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

// Filter line segments so none cross the Spilhaus antipode singularity.
function filterSpilhausSegments(segs) {
  const out = [];
  const p = SPILHAUS_BASIS.ePole;
  for (let i = 0; i < segs.length; i += 4) {
    const a = latLonToXyz(segs[i], segs[i + 1]), b = latLonToXyz(segs[i + 2], segs[i + 3]);
    if (a[0] * p[0] + a[1] * p[1] + a[2] * p[2] < -0.92) continue;
    if (b[0] * p[0] + b[1] * p[1] + b[2] * p[2] < -0.92) continue;
    const pa = spilhausForwardXyz(a), pb = spilhausForwardXyz(b);
    if (!pa || !pb || Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) > 0.4) continue;
    out.push(segs[i], segs[i + 1], segs[i + 2], segs[i + 3]);
  }
  return new Float32Array(out);
}

export class Globe {
  constructor(gl, basemap, { landSize = [4096, 2048] } = {}) {
    this.gl = gl;
    this.prog = program(gl, GLOBE_VS, GLOBE_FS);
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
    this.landTex = rgbaTexture(gl, landCanvas(basemap, ...landSize), { repeatS: true });
    const gSegs = graticule(), cSegs = coastSegments(basemap);
    this.grat = this._lineVAO(gSegs);
    this.coast = this._lineVAO(cSegs);
    this.oceanGrat = this._lineVAO(filterSpilhausSegments(gSegs));
    this.oceanCoast = this._lineVAO(filterSpilhausSegments(cSegs));

    // Full-screen quad for flat projection (uProj === 1).
    this.quadVao = gl.createVertexArray();
    gl.bindVertexArray(this.quadVao);
    const qb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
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

  // overlay: {mode, a0, a1, b0, b1, w, wB, grid, dims, gridB, dimsB, ramp, max, alpha}
  // mode 3 is a diagnostic: unshaded grey = |A| / max, used by the rendering tests.
  draw(mvp, eye, overlay, proj = 0, oceanView = [0, 0, 1, 1]) {
    const gl = this.gl, { p, u } = this.prog;
    gl.useProgram(p);
    gl.uniformMatrix4fv(u.uMVP, false, mvp);
    gl.uniform3fv(u.uEye, eye);
    gl.uniform1i(u.uProj, proj);
    gl.uniform4fv(u.uOceanView, oceanView);
    gl.uniform1i(u.uLand, bindTex(gl, 0, this.landTex));
    const o = overlay;
    gl.uniform1i(u.uMode, o ? o.mode : 0);
    if (o) {
      gl.uniform1i(u.uRamp, bindTex(gl, 1, o.ramp));
      gl.uniform1i(u.uA0, bindTex(gl, 2, o.a0));
      gl.uniform1i(u.uA1, bindTex(gl, 3, o.a1));
      gl.uniform1i(u.uB0, bindTex(gl, 4, o.b0 || o.a0));
      gl.uniform1i(u.uB1, bindTex(gl, 5, o.b1 || o.a1));
      gl.uniform1f(u.uW, o.w);
      gl.uniform1f(u.uWB, o.wB ?? o.w);
      gl.uniform4fv(u.uGrid, o.grid);
      gl.uniform2i(u.uDims, o.dims[0], o.dims[1]);
      gl.uniform4fv(u.uGridB, o.gridB || o.grid);
      gl.uniform2i(u.uDimsB, (o.dimsB || o.dims)[0], (o.dimsB || o.dims)[1]);
      gl.uniform1f(u.uRangeMax, o.max);
      gl.uniform1f(u.uOverlayAlpha, o.alpha);
    }
    if (proj === 1) {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(this.quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
      return;
    }
    // The globe owns its culling state: only front (outward-facing) triangles are drawn,
    // so the near surface is what the depth buffer keeps.
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
    gl.disable(gl.CULL_FACE);
  }

  drawLines(mvp, eye, { graticule = 0.06, coast = 0.5 } = {}, proj = 0, oceanView = [0, 0, 1, 1]) {
    const gl = this.gl, { p, u } = this.lineProg;
    gl.useProgram(p);
    gl.uniformMatrix4fv(u.uMVP, false, mvp);
    gl.uniform3fv(u.uEye, eye);
    gl.uniform1i(u.uProj, proj);
    gl.uniform4fv(u.uOceanView, oceanView);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    const sets = proj === 1
      ? [[this.oceanGrat, graticule, 1.0006, [0.55, 0.65, 0.75]], [this.oceanCoast, coast, 1.0009, [0.78, 0.82, 0.86]]]
      : [[this.grat, graticule, 1.0006, [0.55, 0.65, 0.75]], [this.coast, coast, 1.0009, [0.78, 0.82, 0.86]]];
    for (const [geom, alpha, r, color] of sets) {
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
