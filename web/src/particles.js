// GPU particle advection with geometric trails (docs/visualization.md).
import { program, programLater, floatTexture, framebuffer, bindTex } from "./gl.js";
import { setView, shaped } from "./projection-view.js";
import { QUAD_VS, ADVECT_FS, COPY_FS, TRAIL_VS, TRAIL_FS, int16Fields, define } from "./shaders.js";

export class ParticleLayer {
  // opts: {side, trail, radius, dt, lifetime, drop, speedMax, ramp, floor, gamma, seed, int16}
  // width: trail width in device pixels, or 0 for one-pixel lines. near: the cap of the sphere
  // new particles start in (Camera.visibleCap), or null for all of it. Both may change any time;
  // each form is compiled when first needed, `near` in the background while the other runs on.
  constructor(gl, opts) {
    this.gl = gl;
    Object.assign(this, opts);
    this.n = this.side * this.side;
    this.advect = program(gl, QUAD_VS, this.int16 ? int16Fields(ADVECT_FS) : ADVECT_FS);
    this.copy = program(gl, QUAD_VS, COPY_FS);
    this._draw = {};                                     // lines and quads, compiled when first drawn
    this.width ??= 0; this.near ??= null;
    // Initial state: far past lifetime so every particle respawns on the first frame
    // at a random position, with staggered ages afterwards via the drop rate.
    const init = new Float32Array(this.n * 4);
    for (let i = 0; i < this.n; i++) init[4 * i + 2] = 1e9;
    this.init = init;
    this.state = [floatTexture(gl, this.side, this.side, init), floatTexture(gl, this.side, this.side)];
    this.fbs = this.state.map((t) => framebuffer(gl, t));
    this.hist = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.hist);
    // History starts as "no particle" (speed -1), never as zeros: a zero texel reads as a
    // particle at (0 N, 0 E) and drew segments from there on the first frames.
    const empty = new Float32Array(this.n * 4 * this.trail);
    for (let i = 0; i < this.n * this.trail; i++) { empty[4 * i + 2] = 1e9; empty[4 * i + 3] = -1; }
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA32F, this.side, this.side, this.trail, 0, gl.RGBA, gl.FLOAT, empty);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, gl.NEAREST);
    this.histFbs = Array.from({ length: this.trail }, (_, k) => framebuffer(gl, this.hist, k));
    this.cur = 0;
    this.head = 0;
    this.frame = 0;
    this.emptyVAO = gl.createVertexArray();
  }

  // Seconds of drift a frame at 60 frames/s; below 1 when close in (set by main.js).
  get drift() { return this.dt * (this.slow ?? 1); }

  // field: {f0, f1, w, grid: vec4, dims: [nlat, nlon]}; dtScale multiplies dt (frame-rate compensation)
  step(field, dtScale = 1) {
    const gl = this.gl;
    gl.viewport(0, 0, this.side, this.side);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.emptyVAO);
    // 1. advect: state[cur] -> state[1 - cur]
    if (this.near) this._near ||= programLater(gl, QUAD_VS, define(this.int16 ? int16Fields(ADVECT_FS) : ADVECT_FS, "NEAR"));
    const { p, u } = (this.near && this._near()) || this.advect;
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbs[1 - this.cur]);
    gl.uniform1i(u.uState, bindTex(gl, 0, this.state[this.cur]));
    gl.uniform1i(u.uF0, bindTex(gl, 1, field.f0));
    gl.uniform1i(u.uF1, bindTex(gl, 2, field.f1));
    gl.uniform1f(u.uW, field.w);
    if (this.int16) gl.uniform2fv(u.uSO, field.so);
    gl.uniform4fv(u.uGrid, field.grid);
    gl.uniform2i(u.uDims, field.dims[0], field.dims[1]);
    gl.uniform1f(u.uDt, this.drift * dtScale);
    gl.uniform1f(u.uLifetime, this.lifetime);
    gl.uniform1f(u.uDrop, this.drop);
    gl.uniform1f(u.uFrame, this.frame);
    gl.uniform1f(u.uSeed, this.seed);
    if (p !== this.advect.p) gl.uniform4fv(u.uCap, this.near);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.cur = 1 - this.cur;
    // 2. copy the new state into the history ring
    this.head = (this.head + 1) % this.trail;
    gl.useProgram(this.copy.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.histFbs[this.head]);
    gl.uniform1i(this.copy.u.uSrc, bindTex(gl, 0, this.state[this.cur]));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    this.frame++;
  }

  // Forget every trail (keep particle positions). Call on discontinuities in the field
  // clock or source: a scrub, a loop back to the start, a source switch. Otherwise the
  // ring joins positions advected through unrelated fields into one "trail".
  clearTrails() {
    const gl = this.gl;
    for (const fb of this.histFbs) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 1e9, -1]);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // Start over. Two layers with the same options that are reset together spawn the same
  // particles, so any difference between them comes from their fields.
  reset() {
    const gl = this.gl;
    for (const t of this.state) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.side, this.side, gl.RGBA, gl.FLOAT, this.init);
    }
    this.cur = 0; this.head = 0; this.frame = 0;
    this.clearTrails();
  }

  draw(view, opacity) {
    if (opacity <= 0) return;
    const gl = this.gl, quads = this.width > 0;
    const form = shaped(view), dress = (s) => { const t = this.shore ? define(s, "SHORE") : s; return form ? define(t, form) : t; };       // shore: the globe whose fine coast ends the trails
    const make = form ? programLater : (...a) => { const made = program(...a); return () => made; };
    const ready = (this._draw[`${quads}${form}${!!this.shore}`] ||= make(gl, dress(quads ? define(TRAIL_VS, "WIDE") : TRAIL_VS), quads ? define(TRAIL_FS, "WIDE") : TRAIL_FS))();
    if (!ready) return;                                  // over a shaped Earth: compiling in the background
    const { p, u } = ready;
    gl.useProgram(p);
    gl.uniform1i(u.uHist, bindTex(gl, 0, this.hist, gl.TEXTURE_2D_ARRAY));
    gl.uniform1i(u.uRamp, bindTex(gl, 1, this.ramp));
    gl.uniform1i(u.uSide, this.side);
    gl.uniform1i(u.uK, this.trail);
    gl.uniform1i(u.uHead, this.head);
    setView(gl, u, view); this.shore?.bindNear(u);
    gl.uniform1f(u.uRadius, this.radius);
    gl.uniform1f(u.uSpeedMax, this.speedMax);
    gl.uniform1f(u.uOpacity, opacity);
    gl.uniform1f(u.uFloor, this.floor);
    gl.uniform1f(u.uGamma, this.gamma ?? 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.bindVertexArray(this.emptyVAO);
    if (quads) {
      gl.uniform2f(u.uViewport, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform1f(u.uWidth, this.width);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n * (this.trail - 1));
    } else gl.drawArrays(gl.LINES, 0, this.n * (this.trail - 1) * 2);
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  // Read back particle state (for tests): Float32Array of n*4.
  readState() {
    const gl = this.gl, out = new Float32Array(this.n * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbs[this.cur]);
    gl.readPixels(0, 0, this.side, this.side, gl.RGBA, gl.FLOAT, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out;
  }
}
