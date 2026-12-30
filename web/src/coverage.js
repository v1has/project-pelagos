// An empty sea can mean four things: calm water, land in the model, data still on the way, or water
// the model does not contain. This module tells them apart in words (stateAt) and draws the last one
// as a fine hatching, the way charts mark unsurveyed water. Data: the layer "coverage"
// (pelagos/coverage.py); findings: docs/experiments/coverage.md.
import { programLater, bindTex } from "./gl.js";
import { HEADER, COMMON, NEAR, EARTH_SHAPE, UNROLL, define } from "./shaders.js";
import { setView, shaped } from "./projection-view.js";
import { sphereMesh } from "./globe.js";

const VS = HEADER + COMMON + EARTH_SHAPE + UNROLL + `
layout(location = 0) in vec3 aPos;
uniform mat4 uMVP; uniform int uProj; uniform vec4 uView; uniform mat3 uBasis;
out vec3 vPos; out vec3 vAt;
void main() {
  vPos = aPos;
  float r = 1.0008;
#ifdef SHAPED
  r = 1.0016 + lift(aPos);
#endif
  vAt = aPos * r;
  gl_Position = uProj == 0 ? uMVP * vec4(vAt, 1.0) : uProj == 2 ? halfway(aPos, 0.005, uMVP, uBasis, uView) : vec4((aPos.x - uView.x) * uView.z / uView.w, (aPos.y - uView.y) * uView.z, 0.8, 1.0);
}
`;
const FS = HEADER + COMMON + NEAR + EARTH_SHAPE + `
in vec3 vPos; in vec3 vAt;
uniform vec3 uEye; uniform int uProj; uniform mat3 uBasis;
uniform highp isampler2D uGap; uniform sampler2D uLand;
uniform vec4 uGrid; uniform ivec2 uDims;
uniform float uPx, uShow;
out vec4 frag;
float gapAt(ivec2 ij) { return float(texelFetch(uGap, ivec2((ij.x + uDims.y) % uDims.y, clamp(ij.y, 0, uDims.x - 1)), 0).x > 50); }
void main() {
  vec3 n = normalize(vPos);
  float r2 = dot(vPos.xy, vPos.xy);
  if (uProj == 1) { if (r2 > 4.0) discard; n = uBasis * vec3(sqrt(max(0.0, 1.0 - 0.25 * r2)) * vPos.xy, 1.0 - 0.5 * r2); }
#ifdef SHAPED
  if (inCut(n)) discard;
#endif
  vec2 ll = xyzToLatLon(n), at = vec2(mod(ll.y - uGrid.z, 360.0) / uGrid.w, (ll.x - uGrid.x) / uGrid.y), f = fract(at);
  if (at.y < 0.0) discard;
  ivec2 c = ivec2(floor(at));
  float g = mix(mix(gapAt(c), gapAt(c + ivec2(1, 0)), f.x), mix(gapAt(c + ivec2(0, 1)), gapAt(c + ivec2(1, 1)), f.x), f.y);
  vec2 near = nearLand(ll);
  g = smoothstep(0.35, 0.6, g) * (1.0 - mix(texture(uLand, vec2((ll.y + 180.0) / 360.0, (90.0 - ll.x) / 180.0)).r, near.x, near.y));
  if (g < 0.01) discard;
  // Lines of constant width and spacing on the screen: marks on the chart, not something in the sea.
  float d = abs(fract((gl_FragCoord.x + gl_FragCoord.y) / (7.0 * uPx)) - 0.5) * 7.0 * uPx / 1.4142;
  float line = 1.0 - smoothstep(0.35 * uPx, 0.35 * uPx + 1.0, d);
  float facing = uProj != 0 ? 1.0 : smoothstep(0.0, 0.3, dot(n, normalize(uEye - vAt)));
  frag = vec4(vec3(0.62, 0.60, 0.54), g * uShow * facing * (0.10 + 0.55 * line));
}
`;
export const COVERAGE_SOURCES = [VS, FS];

export class Coverage {
  constructor(gl, globe) { Object.assign(this, { gl, globe }); this.progs = {}; }

  // layer: layers.get("coverage"). show: 0..1.
  draw(view, layer, show, px = 1) {
    if (!layer || show < 0.01) return;
    const gl = this.gl, form = shaped(view), prog = (this.progs[form] ||= programLater(gl, ...(form ? COVERAGE_SOURCES.map((s) => define(s, form)) : COVERAGE_SOURCES)))();
    if (!prog) return;
    const { p, u } = prog;
    if (form && !this.vao) this._mesh();
    gl.useProgram(p);
    setView(gl, u, view);
    gl.uniform1i(u.uGap, bindTex(gl, 2, layer.tex)); gl.uniform1i(u.uLand, bindTex(gl, 0, this.globe.landTex)); this.globe.bindNear(u);
    gl.uniform4fv(u.uGrid, layer.gridVec); gl.uniform2i(u.uDims, ...layer.dims);
    gl.uniform1f(u.uPx, px); gl.uniform1f(u.uShow, show);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    const part = view.open !== null && view.open !== undefined;
    if (!part) gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
    if (view.flat && !part) { gl.bindVertexArray(this.globe.discVAO); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    else { gl.bindVertexArray(form ? this.vao : this.globe.vao); gl.drawElements(gl.TRIANGLES, form ? this.nIdx : this.globe.nIdx, gl.UNSIGNED_INT, 0); }
    gl.bindVertexArray(null);
    gl.disable(gl.CULL_FACE); gl.depthMask(true); gl.disable(gl.BLEND);
  }
  _mesh() {
    const gl = this.gl, m = sphereMesh(360, 180);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, m.pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.nIdx = m.idx.length;
  }
}

// The name of a gap, where it is certain.
export function gapName(lat, lon) {
  if (lat > 36 && lat < 47.6 && lon > 46 && lon < 55.5) return "the Caspian Sea";
  if (lat < -60) return "the sea under and beside the Antarctic ice shelves";
  return null;
}
// Why there is or is not a value here. value: a number, NaN (missing), or null (not loaded yet).
// gap: the coverage layer's first channel there (null: not loaded). land: the map shows land.
// calm: below this the water counts as calm.
export function stateAt({ value, gap, land, lat, lon, calm = 0.01 }) {
  if (value === null || value === undefined) return { state: "loading", text: "loading" };
  if (Number.isFinite(value)) return Math.abs(value) < calm ? { state: "calm", text: "calm: the model has water here, and it hardly moves" } : { state: "data", text: "" };
  if (land) return { state: "land", text: "land" };
  if (gap > 0.5) {
    const name = gapName(lat, lon);
    return { state: "gap", text: name ? `no data: the ocean model does not contain ${name}` : "no data: this water is not in the ocean model" };
  }
  return { state: "edge", text: "no data: the model's coast is here, a little off the map's" };
}
