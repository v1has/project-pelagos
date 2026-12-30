// The solid Earth under the moving layers: a globe whose surface can take the shape of the sea's
// hills, the seafloor or the geoid, whose water can be let out, and which can be cut open.
// globe.js stays the cheap default; this module and its shader load when first needed.
//
// One program blends between neighbouring stops of the sounding line, so moving along the line
// is continuous. Heights are metres in the data; `disp` holds how much of each is drawn, as globe
// radii per metre (exaggeration / Earth's radius).
import { programLater, bindTex, int16Texture } from "./gl.js";
import { sphereMesh } from "./globe.js";
import { EARTH_RAMPS, rampTexels } from "./colormap.js";
export { EARTH_RAMPS };
import { HEADER, COMMON, NEAR, EARTH_SHAPE, define, int16Fields } from "./shaders.js";
import { setEarth } from "./projection-view.js";
import { xyzToLatLon } from "./geo.js";

export const RANGE = { touch: 40, parting: [0.08, 0.42], hills: [-1.4, 1.2], floor: [-7000, 0], level: 100 };
const ORDER = ["touch", "parting", "hills", "floor", "level"];

const EARTH_VS = HEADER + COMMON + EARTH_SHAPE + `
layout(location = 0) in vec3 aPos;
uniform mat4 uMVP;
out vec3 vN; out vec3 vP;
uniform vec2 uAim;                   // the place in the middle of the view
// The net is drawn together there: four times as fine, and wider on the far side. A slope 200 000 times too steep would else cut through the lines on it.
float drawn(float x, float c, float lo, float hi) { float d = x - c, r = d < 0.0 ? c - lo : hi - c, k = clamp(abs(d) / max(r, 1e-3), 0.0, 1.0); return c + d * (0.25 + 0.75 * k * k); }
void main() {
  vec2 at = xyzToLatLon(aPos); float e = mod(at.y - uAim.y + 540.0, 360.0) - 180.0;
  at = vec2(drawn(at.x, uAim.x, -90.0, 90.0), uAim.y + drawn(e, 0.0, -180.0, 180.0)) * D2R;
  vec3 n = vec3(cos(at.x) * cos(at.y), sin(at.x), -cos(at.x) * sin(at.y));
  vN = n;
  vP = n * (1.0 + lift(n));
  gl_Position = uMVP * vec4(vP, 1.0);
}
`;

const EARTH_FS = HEADER + COMMON + NEAR + EARTH_SHAPE + `
in vec3 vN; in vec3 vP;
uniform vec3 uEye; uniform vec3 uLight;
uniform sampler2D uLand; uniform sampler2D uRamps;
uniform highp isampler2D uTouch, uParting;
uniform vec4 uGridT, uGridP; uniform ivec2 uDimsT, uDimsP; uniform vec2 uSoT, uSoP;
uniform float uW[5];                 // how much of touch, parting, hills, floor, level is shown
uniform float uBack;                 // parting: 0 forward, 1 backward
uniform float uDiff;                 // touch: 0 the power, 1 what the moving water takes from it
uniform float uRangeT; uniform vec2 uRangeP, uRangeH, uRangeF; uniform float uRangeL;
uniform float uPx;                   // line width, device pixels
uniform float uClear;                // floor: 0 the water hides it with depth, 1 one sees through
uniform float uShade;                // light on the shape, whatever its colour
#ifdef LIVE
// A moving field as colour, so that any field can be seen on any shape: as globe.js.
uniform sampler2D uRampL;
uniform FIELD uA0; uniform FIELD uA1; uniform FIELD uB0; uniform FIELD uB1;
uniform vec2 uSOA, uSOB; uniform float uMix, uMaxL, uLive; uniform vec4 uGridL; uniform ivec2 uDimsL; uniform int uMode; uniform float uOnLand;
#endif
out vec4 frag;
vec3 ramp(int k, float x) { return texture(uRamps, vec2(clamp(x, 0.0, 1.0) * (255.0 / 256.0) + 0.5 / 256.0, (float(k) + 0.5) / 5.0)).rgb; }
// A line of constant width where v crosses multiples of s; it fades where lines would crowd.
float contour(float v, float s) {
  float f = v / s, w = fwidth(f);
  return (1.0 - smoothstep(0.5 * uPx, 0.5 * uPx + 1.0, abs(fract(f - 0.5) - 0.5) / max(w, 1e-6))) * (1.0 - smoothstep(0.12, 0.4, w));
}
void main() {
  vec3 n = normalize(vN);
  if (inCut(n)) discard;
  vec2 ll = xyzToLatLon(n);
  float land = texture(uLand, vec2((ll.y + 180.0) / 360.0, (90.0 - ll.x) / 180.0)).r;
  vec2 near = nearLand(ll); land = mix(land, near.x, near.y);      // close in, the fine coast
  land = clamp((land - 0.5) / max(fwidth(land), 0.004) + 0.5, 0.0, 1.0);      // a clean edge, however near
  vec3 col = mix(vec3(0.012, 0.020, 0.031), vec3(0.066, 0.071, 0.077), land);
  float shadeK = 0.0;                // how much the light matters; 0 is the flat look of globe.js
  if (uW[0] > 0.0) {
    vec4 t = pairAt(uTouch, uGridT, uDimsT, uSoT, ll);
    col = mix(col, ramp(0, 0.5 + 0.5 * mix(t.x, t.y, uDiff) / uRangeT), uW[0] * smoothstep(0.4, 0.7, mix(t.z, t.w, uDiff)) * (1.0 - land));
  }
  if (uW[1] > 0.0) {
    vec4 t = pairAt(uParting, uGridP, uDimsP, uSoP, ll);
    col = mix(col, ramp(1, (mix(t.x, t.y, uBack) - uRangeP.x) / (uRangeP.y - uRangeP.x)), uW[1] * smoothstep(0.4, 0.7, mix(t.z, t.w, uBack)) * (1.0 - land));
  }
  if (uW[2] > 0.0) {
    vec4 t = pairAt(uHeight, uGridH, uDimsH, uSoH, ll);
    float ok = smoothstep(0.4, 0.7, t.z) * (1.0 - land);
    vec3 c = ramp(2, (t.x - uRangeH.x) / (uRangeH.y - uRangeH.x));
    c = mix(c * 0.82, vec3(1.0), 0.34 * contour(t.x, 0.2) * (1.0 - smoothstep(0.0010, 0.0022, length(fwidth(n)))));      // only close in: from afar they are noise
    col = mix(col, c, uW[2] * ok);
    shadeK = max(shadeK, uW[2] * ok);
    if (land > 0.0 && uSoG.x > 1.0) {      // the land beside it: its own mountains, as light and shadow. How it is raised: ashore() in layers.js
      vec4 g = pairAt(uGround, uGridG, uDimsG, uSoG, ll); float h = max(g.x, 0.0), d = uGridG.y, k = max(0.2, cos(ll.x * D2R));
      float w = 1.5 * uGridH.y;      // one step east and one north: that of the mountains, and that of the rise from the shore
      vec2 s = (max(vec2(pairAt(uGround, uGridG, uDimsG, uSoG, ll + vec2(0.0, d / k)).x, pairAt(uGround, uGridG, uDimsG, uSoG, ll + vec2(d, 0.0)).x), 0.0) - h) / (d * 111000.0) * 45.0
             + (vec2(pairAt(uHeight, uGridH, uDimsH, uSoH, ll + vec2(0.0, w / k)).y, pairAt(uHeight, uGridH, uDimsH, uSoH, ll + vec2(w, 0.0)).y) - t.y) * uDisp.z / (w * D2R);
      vec2 a = sinCosP(ll.y * D2R); vec3 e = vec3(-a.x, 0.0, -a.y); vec3 m = normalize(n - e * s.x - cross(n, e) * s.y);
      vec3 rock = mix(vec3(0.150, 0.152, 0.152), vec3(0.40, 0.395, 0.375), sqrt(clamp(h / 4500.0, 0.0, 1.0))) * (0.62 + 0.70 * max(dot(m, uLight), 0.0));
      col = mix(col, rock, uW[2] * land * smoothstep(0.4, 0.7, g.z));
    }
  }
  if (uW[3] > 0.0) {
    vec4 t = pairAt(uGround, uGridG, uDimsG, uSoG, ll);
    float h = t.x, dry = h - uSea, edge = max(fwidth(h), 1.0);
    vec3 bed = ramp(3, (h - uRangeF.x) / (uRangeF.y - uRangeF.x));
    // Dry land keeps to greys, so that it never looks like more seafloor. Coast from the land mask.
    vec3 c = mix(bed, mix(vec3(0.10, 0.105, 0.11), vec3(0.42, 0.41, 0.39), sqrt(clamp(h / 5500.0, 0.0, 1.0))), smoothstep(-0.5, 0.5, h / edge));
    bed = mix(bed, vec3(0.16, 0.34, 0.40), smoothstep(0.0, 200.0, h));      // land under a sea higher than today's
    // Water left standing: clear near its edge, dark with depth.
    float deep = 1.0 - exp(min(0.0, dry) / 900.0);
    vec3 water = mix(vec3(0.05, 0.20, 0.26), vec3(0.010, 0.026, 0.045), deep);
    float wet = 1.0 - smoothstep(-0.5, 0.5, dry / edge);
    water = mix(water, bed * vec3(0.25, 0.5, 0.6), 0.35 * (1.0 - deep));
    // With the sea where it stands today, the coast is that of the fine mask, not of the coarse heights.
    float now = (1.0 - uClear) * (1.0 - smoothstep(0.0, 12.0, abs(uSea))) * land; wet *= 1.0 - now; c = mix(c, mix(vec3(0.10, 0.105, 0.11), vec3(0.42, 0.41, 0.39), sqrt(clamp(h / 5500.0, 0.0, 1.0))), now);
    c = mix(c, mix(water, bed * vec3(0.50, 0.66, 0.80) + vec3(0.0, 0.010, 0.022), uClear), wet);
    c += vec3(0.30, 0.55, 0.58) * (1.0 - smoothstep(0.6 * uPx, 1.6 * uPx, abs(dry) / edge)) * smoothstep(0.0, 60.0, abs(uSea)) * 0.8;
    col = mix(col, c, uW[3]);
    shadeK = max(shadeK, uW[3] * mix(1.0, uClear, wet));
  }
  if (uW[4] > 0.0) {
    vec4 t = pairAt(uGround, uGridG, uDimsG, uSoG, ll);
    vec3 c = ramp(4, 0.5 + 0.5 * t.y / uRangeL);
    c = mix(c, vec3(1.0), 0.25 * contour(t.y, 10.0));
    c = mix(c, c * 0.8 + 0.02, land);
    col = mix(col, c, uW[4]);
    shadeK = max(shadeK, uW[4]);
  }
#ifdef LIVE
  {
    vec2 z = vec2(0.0);              // position on the ramp, validity
#ifdef VORTICITY
    z = rossby(uA0, uA1, uMix, uGridL, uDimsL, ll, uSOA); if (land < 0.99) z = rossbyToShore(z, uA0, uA1, uMix, uGridL, uDimsL, ll, uSOA);
    z.x = 0.5 + 0.5 * clamp(z.x / uMaxL, -1.0, 1.0); z.y *= 1.0 - land;
#else
    vec3 a = sampleBlend(uA0, uA1, uMix, uGridL, uDimsL, ll, uSOA);
    if (uMode == 1 && uOnLand == 0.0 && land < 0.99) a = toShore(a, uA0, uA1, uMix, uGridL, uDimsL, ll, uSOA);
    if (uMode == 2) { vec3 b = sampleBlend(uB0, uB1, uMix, uGridL, uDimsL, ll, uSOB); z = vec2(length(a.xy - b.xy), a.z * b.z); }
    else z = vec2(length(a.xy), a.z);
    z.x = clamp(z.x / uMaxL, 0.0, 1.0); z.y *= mix(1.0, uOnLand, land);
#endif
    col = mix(col, texture(uRampL, vec2(z.x, 0.5)).rgb * 0.85, uLive * z.y);
  }
#endif
  shadeK = max(shadeK, uShade);
  vec3 V = normalize(uEye - vP), N = n;
  if (shadeK > 0.0) {                // the drawn slope, by differences along east and north
    vec2 sl = sinCosP(ll.y * D2R);
    vec3 e = vec3(-sl.x, 0.0, -sl.y), no = cross(n, e);
    float d = uStep;                 // radians; the steps are taken in degrees, which spares the way back from a direction to a place
    vec2 N1 = vec2(clamp(89.99 - abs(ll.x), 0.01, d / D2R), 0.0), E1 = vec2(0.0, atan(d, max(length(n.xz), 1e-3)) / D2R);
    N = normalize(n - e * (slopeH(ll + E1) - slopeH(ll - E1)) / (2.0 * d) - no * (slopeH(ll + N1) - slopeH(ll - N1)) / (2.0 * N1.x * D2R));
    col *= mix(1.0, 0.40 + 0.95 * max(dot(N, uLight), 0.0), shadeK);
  }
  float mu = max(dot(n, V), 0.0);    // limb, as globe.js
  col *= 0.55 + 0.45 * pow(mu, 0.35);
  col += vec3(0.05, 0.08, 0.11) * pow(1.0 - mu, 6.0);
  frag = vec4(col, 1.0);
}
`;
// Sources for the test that compiles every shader.
export const EARTH_SOURCES = [EARTH_VS, EARTH_FS].map((s) => define(s, "SHAPED"));
// The same with a moving field as colour: LIVE for speeds and errors, VORTICITY for the spin.
export const liveSources = (kind) => [EARTH_SOURCES[0], int16Fields(define(kind === "VORTICITY" ? define(EARTH_SOURCES[1], "LIVE") : EARTH_SOURCES[1], kind))];

export class Earth {
  constructor(gl, globe, layers, { fine = true } = {}) {
    Object.assign(this, { gl, globe, layers, land: globe.landTex, fine });
    this._ready = programLater(gl, ...EARTH_SOURCES);
    this._live = {};
    const tex = new Uint8Array(256 * 4 * ORDER.length);
    ORDER.forEach((k, i) => tex.set(rampTexels(EARTH_RAMPS[k]), i * 1024));
    this.ramps = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.ramps);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, ORDER.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const t = int16Texture(gl, 2, 2, new Int16Array(8).fill(-32768));       // stands in for a layer that has not arrived
    this.none = { tex: t, gridVec: new Float32Array([-90, 180, -180, 180]), dims: [2, 2], scales: [1, 1] };
  }

  get ready() { return !!this._ready(); }
  layer(name) { return this.layers.get(name) || this.none; }

  // view.earth of projection-view.js for a look (stops.js, lookAt). cut: the open notch (cut.js);
  // flat: how far, 0 to 1, the surface has gone back to its true, smooth shape with the sea in it.
  shape(look, cut = null, flat = 0) {
    const ground = this.layer("ground");
    return { ground, height: this.layer("height"), disp: look.disp.map((v) => v * (1 - flat)), relief: look.relief, sea: look.sea * (1 - flat), step: (0.8 * ground.gridVec[1] * Math.PI) / 180, cut };
  }

  // How far the surface is raised at a place, in globe radii: lift() of EARTH_SHAPE.
  lift(lat, lon, { disp, sea }) {
    const g = disp[0] || disp[1] ? this.layers.sample("ground", lat, lon) : null;
    return (g ? Math.max(g[0], sea) * disp[0] + g[1] * disp[1] : 0) + (disp[2] ? this.layers.shape(lat, lon) * disp[2] : 0);
  }

  // Share of today's seafloor that is dry when the water stands at `level` (m, negative).
  dry(level) {
    const l = this.layers.get("ground");
    if (!l) return NaN;
    if (this._dryOf !== l) {            // area of sea cells by depth, in steps of 10 m
      const bins = new Float64Array(1200), g = l.grid;
      let all = 0;
      for (let r = 0; r < g.nlat; r++) {
        const a = Math.cos(((g.lat0 + r * g.dlat) * Math.PI) / 180);
        for (let c = 0; c < g.nlon; c++) { const z = l.d[2 * (r * g.nlon + c)] * l.scales[0]; if (z < 0) { bins[Math.min(1199, Math.floor(-z / 10))] += a; all += a; } }
      }
      let sum = 0;
      this._dry = bins.map((b) => { const at = sum; sum += b; return at / all; });
      this._dryOf = l;
    }
    return this._dry[Math.min(1199, Math.max(0, Math.round(-level / 10)))];
  }

  _mesh() {
    const gl = this.gl, m = this.fine ? sphereMesh(480, 240) : sphereMesh(360, 180);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, m.pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.nIdx = m.idx.length;
  }

  // view: Camera.matrices() with view.earth = shape() below, so that lines and trails drawn with
  // the same view follow the same surface. weights: {touch, parting, hills, floor, level}, 0..1.
  // live: {mode, a0, a1, b0, b1, w, grid, dims, soA, soB, ramp, max, alpha}, as globe.js draws it; until
  // its program is compiled the shape is drawn without it.
  draw(view, weights, { back = 0, diff = 0, px = 1, clear = 0, shade = 0, live = null } = {}) {
    const gl = this.gl, kind = live && (live.mode === 4 ? "VORTICITY" : "LIVE"), withLive = live && (this._live[kind] ||= programLater(gl, ...liveSources(kind)))();
    const { p, u } = withLive || this._ready();
    if (!this.vao) this._mesh();
    gl.useProgram(p);
    gl.uniformMatrix4fv(u.uMVP, false, view.mvp);
    gl.uniform3fv(u.uEye, view.eye); gl.uniform2f(u.uAim, ...aim(view));
    setEarth(gl, u, view);
    // Light from the upper left of the screen, where map readers expect it.
    const m = view.mvp, r = unit([m[0], m[4], m[8]]), up = unit([m[1], m[5], m[9]]), e = unit(view.eye);
    gl.uniform3fv(u.uLight, unit(e.map((v, i) => 0.62 * v + 0.62 * up[i] - 0.55 * r[i])));
    gl.uniform1i(u.uLand, bindTex(gl, 0, this.land)); this.globe.bindNear(u);
    gl.uniform1i(u.uRamps, bindTex(gl, 1, this.ramps));
    for (const [name, unitNo, k] of [["push", 2, "T"], ["stretch", 3, "P"]]) {
      const l = this.layer(name);
      gl.uniform1i(u[k === "T" ? "uTouch" : "uParting"], bindTex(gl, unitNo, l.tex));
      gl.uniform4fv(u[`uGrid${k}`], l.gridVec); gl.uniform2i(u[`uDims${k}`], ...l.dims); gl.uniform2f(u[`uSo${k}`], ...l.scales);
    }
    if (withLive) {
      const o = live;
      for (const [n, unitNo, t] of [["uA0", 4, o.a0], ["uA1", 5, o.a1], ["uB0", 8, o.b0 || o.a0], ["uB1", 9, o.b1 || o.a1], ["uRampL", 10, o.ramp]]) gl.uniform1i(u[n], bindTex(gl, unitNo, t));
      gl.uniform2fv(u.uSOA, o.soA); gl.uniform2fv(u.uSOB, o.soB || o.soA); gl.uniform1f(u.uMix, o.w); gl.uniform1f(u.uMaxL, o.max); gl.uniform1f(u.uLive, o.alpha);
      gl.uniform4fv(u.uGridL, o.grid); gl.uniform2i(u.uDimsL, ...o.dims); gl.uniform1i(u.uMode, o.mode); gl.uniform1f(u.uOnLand, o.sea ? 0 : 0.8);
    }
    gl.uniform1f(u.uClear, clear); gl.uniform1f(u.uShade, shade);
    gl.uniform1fv(u.uW, ORDER.map((k) => weights[k] || 0));
    gl.uniform1f(u.uBack, back); gl.uniform1f(u.uDiff, diff); gl.uniform1f(u.uPx, px);
    gl.uniform1f(u.uRangeT, RANGE.touch); gl.uniform2f(u.uRangeP, ...RANGE.parting); gl.uniform2f(u.uRangeH, ...RANGE.hills);
    gl.uniform2f(u.uRangeF, ...RANGE.floor); gl.uniform1f(u.uRangeL, RANGE.level);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
    gl.disable(gl.CULL_FACE);
  }
}

// The place in the middle of the view, or on the edge of the globe next to it.
export function aim({ eye, inv }) {
  const p = [8, 9, 10, 11].map((i) => inv[i] + inv[i + 4]), d = unit([0, 1, 2].map((i) => p[i] / p[3] - eye[i])), b = eye[0] * d[0] + eye[1] * d[1] + eye[2] * d[2], q = b * b - (eye[0] ** 2 + eye[1] ** 2 + eye[2] ** 2 - 1), t = -b - Math.sqrt(Math.max(0, q));
  return xyzToLatLon(...unit(eye.map((v, i) => v + t * d[i])));
}

const unit = (v) => { const n = Math.hypot(...v) || 1; return v.map((x) => x / n); };
