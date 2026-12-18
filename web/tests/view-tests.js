// The flat ocean map, the vorticity overlay and the paired layers of the compare mode.
import { scene, encodingTextures, checkPlacement, renderDiagnostic, SIZE } from "./globe-tests.js";
import { program, floatTexture, framebuffer, rgbaTexture } from "../src/gl.js";
import { HEADER, COMMON, PROJECT, QUAD_VS } from "../src/shaders.js";
import { ParticleLayer } from "../src/particles.js";
import { setView } from "../src/projection-view.js";
import { BASIS, CENTRE, basis, forward, inverse, stretch } from "../src/projection.js";
import { RAMPS, rampTexels } from "../src/colormap.js";

const D2R = Math.PI / 180;

export function registerViewTests(test, { fx, assert, close }) {
  test("ocean map: centre, rim, round trip", () => {
    const c = forward(...CENTRE);
    close(Math.hypot(...c), 0, 1e-7, "the centre maps to the origin");
    const n = forward(CENTRE[0] + 1, CENTRE[1]);
    assert(Math.abs(n[0]) < 1e-9 && n[1] > 0, "north is up at the centre");
    const e = forward(CENTRE[0], CENTRE[1] + 1);
    assert(e[0] > 0, "east is right at the centre (not mirrored)");
    const far = forward(-CENTRE[0] + 0.01, CENTRE[1] - 180);
    close(Math.hypot(...far), 2, 1e-4, "the opposite point lies on the rim, radius 2");
    let worst = 0;
    for (let la = -88; la <= 88; la += 8) for (let lo = -180; lo < 180; lo += 10) {
      const p = inverse(...forward(la, lo));
      worst = Math.max(worst, Math.abs(p[0] - la), Math.abs(((p[1] - lo + 540) % 360) - 180) * Math.cos(la * D2R));
    }
    assert(worst < 1e-6, `round trip ${worst}`);
    assert(inverse(1.5, 1.5) === null, "outside the disc");
    const t = basis(CENTRE, 30);
    close(Math.hypot(...forward(10, 20, t)), Math.hypot(...forward(10, 20)), 1e-12, "turning keeps radii");
  });

  test("ocean map: areas are true and shapes stretch by the stated ratio", () => {
    const h = 1e-3;
    let worstA = 0, worstS = 0;
    for (const [la, lo] of [[0, 0], [-30, 80], [35, 142], [36, -70], [-58, -65], [60, 10], [20, -150]]) {
      const c = Math.cos(la * D2R) * h * D2R, d = h * D2R;
      const [e1, e0, n1, n0] = [forward(la, lo + h / 2), forward(la, lo - h / 2), forward(la + h / 2, lo), forward(la - h / 2, lo)];
      const ex = (e1[0] - e0[0]) / c, ey = (e1[1] - e0[1]) / c, nx = (n1[0] - n0[0]) / d, ny = (n1[1] - n0[1]) / d;
      const det = ex * ny - ey * nx, tr = ex * ex + ey * ey + nx * nx + ny * ny;
      const big = Math.sqrt((tr + Math.sqrt(Math.max(0, tr * tr - 4 * det * det))) / 2);   // larger singular value
      worstA = Math.max(worstA, Math.abs(det - 1));
      worstS = Math.max(worstS, Math.abs(big * big / det / stretch(la, lo) - 1));
    }
    assert(worstA < 1e-5, `area error ${worstA}`); assert(worstS < 1e-4, `stretch error ${worstS}`);
    return `area within ${worstA.toExponential(1)}; stretch off Japan ${stretch(35, 142).toFixed(1)}, Gulf Stream ${stretch(36, -70).toFixed(1)}`;
  });

  test("ocean map: the only tear is on land", () => {
    const a = inverse(1.9999, 0), b = inverse(-1.2, 1.5999);
    for (const p of [a, b]) assert(p[0] > 45 && p[0] < 54 && p[1] > -119 && p[1] < -107, `rim at ${p}`);
  });

  test("ocean map: drawn field sits where the pointer says, panned and zoomed", () => {
    const S = scene(), enc = encodingTextures(S.gl);
    try {
      const out = [];
      for (const [x, y, zoom] of [[0, 0, 1], [0.6, -0.3, 2], [-0.9, 0.9, 4]]) {
        S.cam.setFlat(true); Object.assign(S.cam.map, { x, y, zoom });
        const v = [enc.cos, enc.sin, enc.lat].map((t) => renderDiagnostic(S, enc, t).px);
        let n = 0, worst = 0;
        for (let py = 6; py < SIZE; py += 12) for (let px = 6; px < SIZE; px += 12) {
          const p = S.cam.pick(px + 0.5, py + 0.5, null, null);
          if (!p || Math.abs(p[0]) > 75 || stretch(...p) > 6) continue;
          const at = (k) => v[k][4 * ((SIZE - 1 - py) * SIZE + px)] / 255;
          const la = ((at(2) - 0.05) / 0.9) * 180 - 90, lo = Math.atan2(at(1) - 0.5, at(0) - 0.5) / D2R;
          worst = Math.max(worst, Math.abs(la - p[0]), Math.abs(((lo - p[1] + 540) % 360) - 180)); n++;
        }
        assert(n > 60 && worst < 2, `view ${x},${y} ×${zoom}: off by ${worst.toFixed(2)}° over ${n} px`);
        out.push(worst.toFixed(2));
      }
      S.cam.setFlat(false);
      checkPlacement(S, enc, "globe after the map");
      return `worst ${out.join(", ")}°`;
    } finally { S.dispose(); }
  });

  test("ocean map: lines, trails and tracks use the same projection as the pointer", () => {
    const S = scene();
    try {
      const { gl, cam } = S, pts = [[0, 0], [-30, 80], [35, 142], [36, -70], [-58, -65]];
      const P = program(gl, HEADER + COMMON + PROJECT + "in vec2 aLL; out vec3 vOut; void main(){ float f; vec4 c = project(latLonToXyz(aLL.x, aLL.y), 1.0, f); vOut = vec3(c.xy / c.w, f); gl_Position = c; gl_PointSize = 4.0; }",
        HEADER + "in vec3 vOut; out vec4 o; void main(){ o = vec4(vOut, 1.0); }");
      cam.setFlat(true); Object.assign(cam.map, { x: 0.2, y: -0.1, zoom: 1 });
      const m = cam.matrices(1);
      const t = floatTexture(gl, 1, 1, null), fb = framebuffer(gl, t);
      let worst = 0;
      for (const p of pts) {
        // Draw the vertex as one point into a 1x1 float target by moving the viewport onto it.
        const f = forward(...p), s = m.flat[2], nx = (f[0] - 0.2) * s, ny = (f[1] + 0.1) * s;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.clearColor(9, 9, 9, 9); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.viewport(Math.round(0.5 - (nx + 1) * 500), Math.round(0.5 - (ny + 1) * 500), 1000, 1000);
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(P.p); setView(gl, P.u, m);
        gl.bindVertexArray(null); gl.disableVertexAttribArray(gl.getAttribLocation(P.p, "aLL"));
        gl.vertexAttrib2f(gl.getAttribLocation(P.p, "aLL"), ...p); gl.drawArrays(gl.POINTS, 0, 1);
        const px = new Float32Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px);
        worst = Math.max(worst, Math.abs(px[0] - nx), Math.abs(px[1] - ny));
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      assert(worst < 1e-4, `shader and JavaScript differ by ${worst}`);
      assert(gl.getError() === 0, "GL error");
      return `worst ${worst.toExponential(1)} of the view`;
    } finally { S.dispose(); }
  });

  test("vorticity / f in the shader matches pelagos.diagnostics, masked alike", () => {
    const S = scene();
    try {
      const { gl } = S, f = fx.rossby, g = f.grid, n = f.lat.length;
      const a = new Float32Array(g.nlat * g.nlon * 4);
      f.u.forEach((u, i) => { if (u !== null) { a[4 * i] = u; a[4 * i + 1] = f.v[i]; a[4 * i + 2] = 1; } });
      const tex = floatTexture(gl, g.nlon, g.nlat, a);
      const q = new Float32Array(n * 4); for (let i = 0; i < n; i++) { q[4 * i] = f.lat[i]; q[4 * i + 1] = ((f.lon[i] + 540) % 360) - 180; }
      const P = program(gl, QUAD_VS, HEADER + COMMON + `uniform sampler2D uQ; uniform FIELD uF; uniform vec4 uGrid; uniform ivec2 uDims; out vec4 o;
        void main(){ vec2 ll = texelFetch(uQ, ivec2(gl_FragCoord.xy), 0).xy; o = vec4(rossby(uF, uF, 0.0, uGrid, uDims, ll, vec2(1.0, 0.0)), 0.0, 1.0); }`);
      const out = floatTexture(gl, n, 1, null), fb = framebuffer(gl, out);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, n, 1); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.useProgram(P.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, floatTexture(gl, n, 1, q)); gl.uniform1i(P.u.uQ, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(P.u.uF, 1);
      gl.uniform4f(P.u.uGrid, g.lat0, g.dlat, g.lon0, g.dlon); gl.uniform2i(P.u.uDims, g.nlat, g.nlon);
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
      const r = new Float32Array(4 * n); gl.readPixels(0, 0, n, 1, gl.RGBA, gl.FLOAT, r);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0);
      let worst = 0, masked = 0;
      for (let i = 0; i < n; i++) {
        const e = f.expected[i];
        assert((e === null) === (r[4 * i + 1] < 0.5), `point ${i} (${f.lat[i]}, ${f.lon[i]}): expected ${e}, shader ${r[4 * i]} ok ${r[4 * i + 1]}`);
        if (e === null) masked++; else worst = Math.max(worst, Math.abs(r[4 * i] - e));
      }
      assert(masked >= 5 && n - masked > 40, "coverage"); assert(worst < 1e-4, `worst ${worst}`);
      return `${n - masked} points within ${worst.toExponential(1)}, ${masked} masked`;
    } finally { S.dispose(); }
  });

  test("compare: layers reset together stay identical in the same field and part only where fields differ", () => {
    const S = scene();
    try {
      const { gl } = S, g = { lat0: -90, dlat: 1, nlat: 181, lon0: 0, dlon: 1, nlon: 360 };
      const make = (du) => { const a = new Float32Array(g.nlat * g.nlon * 4); for (let i = 0; i < g.nlat * g.nlon; i++) { a[4 * i] = 8 + du; a[4 * i + 2] = 1; } return floatTexture(gl, g.nlon, g.nlat, a); };
      const F = (t) => ({ f0: t, f1: t, w: 0, grid: new Float32Array([g.lat0, g.dlat, g.lon0, g.dlon]), dims: [g.nlat, g.nlon] });
      const o = { side: 16, trail: 4, radius: 1.004, dt: 1800, lifetime: 40, drop: 0.01, speedMax: 18, ramp: rgbaTexture(gl, rampTexels(RAMPS.wind)), floor: 0.2, seed: 1.7 };
      const A = new ParticleLayer(gl, o), same = F(make(0)), other = F(make(3));
      for (let k = 0; k < 9; k++) A.step(same, 1);       // one layer already running
      const B = new ParticleLayer(gl, o);
      A.reset(); B.reset();
      const diff = () => { const a = A.readState(), b = B.readState(); let d = 0; for (let i = 0; i < a.length; i += 4) d = Math.max(d, Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1])); return d; };
      for (let k = 0; k < 60; k++) { A.step(same, 1); B.step(same, 1); }
      assert(diff() === 0, `same field, different particles (${diff()}°)`);
      A.reset(); B.reset();
      for (let k = 0; k < 5; k++) { A.step(same, 1); B.step(other, 1); }
      assert(diff() > 0.01, "different fields give different tracks");
      assert(gl.getError() === 0, "GL error");
    } finally { S.dispose(); }
  });

  test("the globe still draws after a field overlay is switched off", () => {
    const S = scene(), enc = encodingTextures(S.gl), gl = S.gl;
    try {
      const { m } = renderDiagnostic(S, enc, enc.lat);
      // What a particle layer leaves behind: integer field textures on the low units.
      const it = gl.createTexture();
      for (const unit of [0, 1, 2]) {
        gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, it);
        if (!unit) { gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG16I, 1, 1); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); }
      }
      while (gl.getError()) ;
      S.globe.draw(m, null);
      const e = gl.getError();
      assert(e === 0, `draw refused with GL error ${e}`);
    } finally { S.dispose(); }
  });
}
