// Interactive Lagrangian drifter & twin-forecast trajectory divergence experiment.
// Integrates real artifact fields using Pelagos's RK2 scheme (pelagos/advect.py).

import { EARTH_RADIUS_M, wrapLon, latLonToXyz } from "./geo.js";
import { program } from "./gl.js";
import { SPILHAUS_GLSL } from "./projection.js";
import { HEADER, COMMON } from "./shaders.js";

const D2R = Math.PI / 180;
const MAX_ABS_LAT = 89.5;

export function greatCircleKm(lat1, lon1, lat2, lon2) {
  const p1 = lat1 * D2R, p2 = lat2 * D2R;
  const dp = p2 - p1, dl = (lon2 - lon1) * D2R;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return (2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))))) / 1000;
}

function displace(lat, lon, u, v, dtSec) {
  const dlat = (v * dtSec) / EARTH_RADIUS_M / D2R;
  const coslat = Math.max(Math.cos(lat * D2R), Math.cos(MAX_ABS_LAT * D2R));
  const dlon = (u * dtSec) / (EARTH_RADIUS_M * coslat) / D2R;
  return [Math.max(-MAX_ABS_LAT, Math.min(MAX_ABS_LAT, lat + dlat)), wrapLon(lon + dlon)];
}

// RK2 midpoint advection in time-varying velocity field from tStartH to tEndH.
export function advectTrack(fieldSrc, lat0, lon0, tStartH, tEndH, dtHours = 1.0) {
  const pts = [];
  let lat = lat0, lon = lon0, tH = tStartH;
  const uv0 = fieldSrc.sample(tH, lat, lon);
  if (!Number.isFinite(uv0[0]) || !Number.isFinite(uv0[1])) return pts;
  pts.push({ tH, lat, lon, u: uv0[0], v: uv0[1] });
  const dtSec = dtHours * 3600;
  const nSteps = Math.max(1, Math.floor((tEndH - tStartH) / dtHours + 1e-6));
  for (let k = 0; k < nSteps; k++) {
    const tNext = Math.min(tEndH, tStartH + (k + 1) * dtHours);
    const stepH = tNext - tH;
    const stepSec = stepH * 3600;
    const uv1 = fieldSrc.sample(tH, lat, lon);
    if (!Number.isFinite(uv1[0]) || !Number.isFinite(uv1[1])) break;
    const [mlat, mlon] = displace(lat, lon, uv1[0], uv1[1], 0.5 * stepSec);
    const uv2 = fieldSrc.sample(tH + 0.5 * stepH, mlat, mlon);
    const [u, v] = (Number.isFinite(uv2[0]) && Number.isFinite(uv2[1])) ? uv2 : uv1;
    [lat, lon] = displace(lat, lon, u, v, stepSec);
    const uvEnd = fieldSrc.sample(tNext, lat, lon);
    if (!Number.isFinite(uvEnd[0]) || !Number.isFinite(uvEnd[1])) break;
    tH = tNext;
    pts.push({ tH, lat, lon, u: uvEnd[0], v: uvEnd[1] });
  }
  return pts;
}

export function interpolateTrack(pts, tH) {
  if (!pts.length) return null;
  if (tH <= pts[0].tH) return pts[0];
  if (tH >= pts[pts.length - 1].tH) return pts[pts.length - 1];
  let i = 1;
  while (i < pts.length - 1 && pts[i].tH < tH) i++;
  const a = pts[i - 1], b = pts[i];
  const w = b.tH > a.tH ? (tH - a.tH) / (b.tH - a.tH) : 0;
  let dlon = ((b.lon - a.lon + 540) % 360) - 180;
  return { tH, lat: a.lat + (b.lat - a.lat) * w, lon: wrapLon(a.lon + dlon * w) };
}

export function computeExperiment(src, lat0, lon0, tStartH, tEndH) {
  const predTrack = src.pred ? advectTrack(src.pred, lat0, lon0, tStartH, tEndH, 1.0) : [];
  const refTrack = src.ref ? advectTrack(src.ref, lat0, lon0, tStartH, tEndH, 1.0) : [];
  const oceanTracks = [];
  if (src.ocean) {
    const center = advectTrack(src.ocean, lat0, lon0, tStartH, tEndH, 2.0);
    if (center.length) oceanTracks.push(center);
    const nRing = 12, rDeg = 0.55;
    const cosL = Math.max(0.2, Math.cos(lat0 * D2R));
    for (let i = 0; i < nRing; i++) {
      const a = (2 * Math.PI * i) / nRing;
      const la = Math.max(-85, Math.min(85, lat0 + rDeg * Math.sin(a)));
      const lo = wrapLon(lon0 + (rDeg * Math.cos(a)) / cosL);
      const tr = advectTrack(src.ocean, la, lo, tStartH, tEndH, 2.0);
      if (tr.length > 1) oceanTracks.push(tr);
    }
  }
  return {
    lat0, lon0, tStartH, tEndH, predTrack, refTrack, oceanTracks,
    separationAt(tH) {
      const p = interpolateTrack(predTrack, tH), r = interpolateTrack(refTrack, tH);
      return p && r ? greatCircleKm(p.lat, p.lon, r.lat, r.lon) : null;
    },
    oceanSpreadAt(tH) {
      const pts = oceanTracks.map((tr) => interpolateTrack(tr, tH)).filter(Boolean);
      if (pts.length < 2) return null;
      let mx = 0;
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++)
        mx = Math.max(mx, greatCircleKm(pts[i].lat, pts[i].lon, pts[j].lat, pts[j].lon));
      return mx;
    },
  };
}

const DRIFTER_VS = HEADER + COMMON + SPILHAUS_GLSL + `
in vec3 aPos;
in vec3 aOther;
uniform mat4 uMVP;
uniform float uRadius;
uniform vec3 uEye;
uniform int uProj;
uniform vec4 uOceanView;
uniform float uPointSize;
out float vFade;
void main() {
  if (uProj == 1) {
    if (dot(aPos, SP_POLE) < -0.92 || dot(aOther, SP_POLE) < -0.92) {
      vFade = 0.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return;
    }
    vec2 xy0 = spilhausForward(aPos), xy1 = spilhausForward(aOther);
    if (length(xy0 - xy1) > 0.35) {
      vFade = 0.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return;
    }
    vFade = 1.0;
    gl_Position = spilhausClip(aPos, uOceanView);
    gl_PointSize = uPointSize;
    return;
  }
  vec3 p = aPos * uRadius;
  float facing = dot(aPos, normalize(uEye - p));
  vFade = smoothstep(-0.02, 0.18, facing);
  gl_Position = uMVP * vec4(p, 1.0);
  gl_PointSize = uPointSize;
}
`;

const DRIFTER_FS = HEADER + `
in float vFade;
uniform vec4 uColor;
out vec4 frag;
void main() {
  if (vFade <= 0.001) discard;
  frag = vec4(uColor.rgb, uColor.a * vFade);
}
`;

function trackSegments(pts, maxT) {
  const past = [], future = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const pa = latLonToXyz(a.lat, a.lon), pb = latLonToXyz(b.lat, b.lon);
    const dst = b.tH <= maxT ? past : future;
    dst.push(...pa, ...pb, ...pb, ...pa);
  }
  return { past, future };
}

export class DrifterLayer {
  constructor(gl) {
    this.gl = gl;
    this.prog = program(gl, DRIFTER_VS, DRIFTER_FS);
    this.vao = gl.createVertexArray();
    this.buf = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    const l0 = gl.getAttribLocation(this.prog.p, "aPos");
    const l1 = gl.getAttribLocation(this.prog.p, "aOther");
    gl.enableVertexAttribArray(l0);
    gl.vertexAttribPointer(l0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(l1);
    gl.vertexAttribPointer(l1, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);
  }

  _draw(arr, mode, color, radius, mvp, eye, proj, oceanView, pointSize = 5) {
    if (!arr.length) return;
    const gl = this.gl, { p, u } = this.prog;
    gl.useProgram(p);
    gl.uniformMatrix4fv(u.uMVP, false, mvp);
    gl.uniform1f(u.uRadius, radius);
    gl.uniform3fv(u.uEye, eye);
    gl.uniform1i(u.uProj, proj);
    gl.uniform4fv(u.uOceanView, oceanView);
    gl.uniform4fv(u.uColor, color);
    gl.uniform1f(u.uPointSize, pointSize);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.DYNAMIC_DRAW);
    gl.drawArrays(mode, 0, arr.length / 6);
    gl.bindVertexArray(null);
  }

  draw(exp, tH, mvp, eye, proj = 0, oceanView = [0, 0, 1, 1]) {
    if (!exp) return;
    const gl = this.gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    // Ocean drifter patch
    const ocPast = [], ocPts = [];
    for (const tr of exp.oceanTracks) {
      const { past } = trackSegments(tr, tH);
      ocPast.push(...past);
      const cur = interpolateTrack(tr, tH);
      if (cur) { const xyz = latLonToXyz(cur.lat, cur.lon); ocPts.push(...xyz, ...xyz); }
    }
    this._draw(ocPast, gl.LINES, [0.49, 0.93, 0.88, 0.72], 1.003, mvp, eye, proj, oceanView);
    this._draw(ocPts, gl.POINTS, [0.89, 1.0, 0.98, 0.95], 1.0035, mvp, eye, proj, oceanView, 4.0);

    // Reference ERA5 wind trajectory (ice blue) + GraphCast prediction wind trajectory (gold)
    const refSeg = trackSegments(exp.refTrack, tH);
    const predSeg = trackSegments(exp.predTrack, tH);
    this._draw(refSeg.future, gl.LINES, [0.55, 0.69, 0.77, 0.25], 1.006, mvp, eye, proj, oceanView);
    this._draw(predSeg.future, gl.LINES, [0.95, 0.77, 0.42, 0.25], 1.006, mvp, eye, proj, oceanView);
    this._draw(refSeg.past, gl.LINES, [0.55, 0.75, 0.88, 0.95], 1.006, mvp, eye, proj, oceanView);
    this._draw(predSeg.past, gl.LINES, [0.95, 0.77, 0.42, 0.95], 1.006, mvp, eye, proj, oceanView);

    const pCur = interpolateTrack(exp.predTrack, tH);
    const rCur = interpolateTrack(exp.refTrack, tH);
    if (pCur && rCur) {
      const pa = latLonToXyz(pCur.lat, pCur.lon), rb = latLonToXyz(rCur.lat, rCur.lon);
      // Connect twin parcels with a crisp separation chord
      this._draw([...pa, ...rb, ...rb, ...pa], gl.LINES, [0.98, 0.48, 0.38, 0.85], 1.0065, mvp, eye, proj, oceanView);
      this._draw([...rb, ...rb], gl.POINTS, [0.55, 0.75, 0.88, 1.0], 1.007, mvp, eye, proj, oceanView, 7.0);
      this._draw([...pa, ...pa], gl.POINTS, [0.95, 0.77, 0.42, 1.0], 1.007, mvp, eye, proj, oceanView, 7.0);
    }
    const origin = latLonToXyz(exp.lat0, exp.lon0);
    this._draw([...origin, ...origin], gl.POINTS, [1.0, 1.0, 1.0, 0.9], 1.007, mvp, eye, proj, oceanView, 5.5);

    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
