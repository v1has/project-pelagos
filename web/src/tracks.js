// Draws release tracks and markers on the globe: screen-space ribbons of constant pixel
// width, bright up to the current time and faint after it. A dashed track has one dash per
// 3 hours, so dash length shows speed.
import { program } from "./gl.js";
import { HEADER, COMMON, PROJECT, define } from "./shaders.js";
import { setView, shaped } from "./projection-view.js";

const TRACK_VS = HEADER + COMMON + PROJECT + `
layout(location = 0) in vec3 aA; layout(location = 1) in vec3 aB;      // unit vectors of the segment's ends
layout(location = 2) in vec2 aT;                  // their times, hours
layout(location = 3) in vec4 aColor;
layout(location = 4) in vec2 aStyle;              // width in pixels, dashed (0 or 1)
uniform vec2 uViewport; uniform float uPx;   // device pixels per unit of width
out float vT; out float vFade; out vec4 vColor; out float vDash; out float vSide;
void main() {
  float fa, fb;
  vec4 ca = project(aA, 1.004, fa), cb = project(aB, 1.004, fb);
  vec2 sa = ca.xy / ca.w * uViewport, sb = cb.xy / cb.w * uViewport;
  vec2 d = sb - sa;
  d = length(d) > 1e-4 ? normalize(d) : vec2(1.0, 0.0);
  float end = float(gl_VertexID & 1), side = float(gl_VertexID >> 1) * 2.0 - 1.0;
  vec4 c = end < 0.5 ? ca : cb;
  c.xy += vec2(-d.y, d.x) * side * (aStyle.x + 1.0) * uPx / uViewport * c.w;
  gl_Position = splitAcross(aA, aB) ? vec4(2.0, 2.0, 2.0, 1.0) : c;
  vT = end < 0.5 ? aT.x : aT.y; vFade = end < 0.5 ? fa : fb;
  vColor = aColor; vDash = aStyle.y; vSide = side * (aStyle.x + 1.0);
}
`;
const TRACK_FS = HEADER + `
in float vT; in float vFade; in vec4 vColor; in float vDash; in float vSide;
uniform float uTime; uniform float uT0;
out vec4 frag;
void main() {
  float a = vColor.a * smoothstep(0.0, 0.15, vFade);
  a *= vT <= uTime ? 1.0 : 0.28;
  if (vDash > 0.5 && fract((vT - uT0) / 6.0) > 0.5) discard;
  if (a < 0.004) discard;
  frag = vec4(vColor.rgb, a);
}
`;
const MARK_VS = HEADER + COMMON + PROJECT + `
layout(location = 0) in vec3 aP; layout(location = 1) in vec4 aColor; layout(location = 2) in vec2 aStyle;   // diameter in pixels, ring (1) or disc (0)
uniform float uPx;
out vec4 vColor; out float vRing; out float vFade; out float vSize;
void main() {
  gl_Position = project(aP, 1.005, vFade);
  gl_PointSize = aStyle.x * uPx; vSize = aStyle.x; vRing = aStyle.y; vColor = aColor;
}
`;
const MARK_FS = HEADER + `
in vec4 vColor; in float vRing; in float vFade; in float vSize;
out vec4 frag;
void main() {
  float r = length(gl_PointCoord - 0.5) * vSize, R = vSize * 0.5;
  float a = smoothstep(R, R - 1.0, r);
  // A dark rim keeps a marker readable over bright particles and over another marker.
  vec3 c = mix(vColor.rgb, vec3(0.016, 0.024, 0.039), smoothstep(R - 2.6, R - 1.8, r));
  if (vRing > 0.5) a *= smoothstep(R - 4.6, R - 3.8, r);
  a *= vColor.a * smoothstep(0.0, 0.1, vFade);
  if (a < 0.01) discard;
  frag = vec4(c, a);
}
`;
const STRIDE = 14 * 4;   // aA, aB, aT, aColor, aStyle as floats

export class TrackLayer {
  constructor(gl) {
    this.gl = gl;
    this.track = program(gl, TRACK_VS, TRACK_FS);
    this.mark = program(gl, MARK_VS, MARK_FS);
    this.px = 1;      // device pixels per unit of track width and marker size
    this.nSeg = 0;
    this.nMark = 0;
    const attrs = (prog, buf, stride, list, divisor) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      let o = 0;
      for (const [name, n] of list) {
        const loc = gl.getAttribLocation(prog.p, name);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride, o);
        if (divisor) gl.vertexAttribDivisor(loc, 1);
        o += 4 * n;
      }
      gl.bindVertexArray(null);
      return vao;
    };
    this.segBuf = gl.createBuffer();
    this.markBuf = gl.createBuffer();
    this.segVAO = attrs(this.track, this.segBuf, STRIDE, [["aA", 3], ["aB", 3], ["aT", 2], ["aColor", 4], ["aStyle", 2]], true);
    this.markVAO = attrs(this.mark, this.markBuf, 36, [["aP", 3], ["aColor", 4], ["aStyle", 2]], false);
  }

  // tracks: [{points: [{tH, xyz}], color: [r, g, b, a], width, dashed}]
  setTracks(tracks) {
    const gl = this.gl, out = [];
    for (const t of tracks)
      for (let i = 1; i < t.points.length; i++) {
        const a = t.points[i - 1], b = t.points[i];
        out.push(...a.xyz, ...b.xyz, a.tH, b.tH, ...t.color, t.width ?? 2, t.dashed ? 1 : 0);
      }
    this.nSeg = out.length / 14;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.segBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.DYNAMIC_DRAW);
  }

  // marks: [{xyz, color, size, ring}]
  setMarks(marks) {
    const gl = this.gl, out = [];
    for (const m of marks) out.push(...m.xyz, ...m.color, m.size, m.ring ? 1 : 0);
    this.nMark = marks.length;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.markBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.DYNAMIC_DRAW);
  }

  // view: {mvp, eye, flat} as Camera.matrices returns it
  draw(view, tH, t0H, width, height) {
    const gl = this.gl;
    if (!this.nSeg && !this.nMark) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    const form = shaped(view);
    const common = ({ p, u }) => {
      gl.useProgram(p);
      setView(gl, u, view);
      gl.uniform1f(u.uPx, this.px);
    };
    if (this.nSeg) {
      const track = form ? (this.trackS ||= program(gl, define(TRACK_VS, form), TRACK_FS)) : this.track;
      common(track);
      gl.uniform2f(track.u.uViewport, width, height);
      gl.uniform1f(track.u.uTime, tH);
      gl.uniform1f(track.u.uT0, t0H);
      gl.bindVertexArray(this.segVAO);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.nSeg);
    }
    if (this.nMark) {
      common(form ? (this.markS ||= program(gl, define(MARK_VS, form), MARK_FS)) : this.mark);
      gl.bindVertexArray(this.markVAO);
      gl.drawArrays(gl.POINTS, 0, this.nMark);
    }
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
