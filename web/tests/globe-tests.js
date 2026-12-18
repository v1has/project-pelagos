// Globe rendering regression tests (2026-12-18 winding-order bug).
//
// The globe is rendered with an asymmetric synthetic field in the unshaded diagnostic
// overlay mode, and pixel values are decoded back to (lat, lon). The decoded position
// must match the coordinate inspector's ray-sphere pick at the same pixel. Coastlines and
// particles are checked against the same pick. All synthetic fields are test data only.
import { createContext, floatTexture, rgbaTexture, program, framebuffer } from "../src/gl.js";
import { COMMON } from "../src/shaders.js";
import { Globe, sphereMesh } from "../src/globe.js";
import { ParticleLayer } from "../src/particles.js";
import { Camera } from "../src/camera.js";
import { latLonToXyz } from "../src/geo.js";
import { RAMPS, rampTexels } from "../src/colormap.js";

const SIZE = 192;
const D2R = Math.PI / 180;
const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

function emptyBasemap(lines = []) {
  // lines: [[[lon, lat], [lon, lat], ...], ...] in degrees
  const off = [0], xy = [];
  for (const l of lines) { for (const [lo, la] of l) xy.push(Math.round(lo * 100), Math.round(la * 100)); off.push(xy.length / 2); }
  return { lineOff: Uint32Array.from(off), lineXY: Int16Array.from(xy), ringOff: Uint32Array.from([0]), ringXY: new Int16Array(0) };
}

function scene(lines = []) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${SIZE}px;height:${SIZE}px;opacity:0;pointer-events:none`;
  document.body.appendChild(canvas);
  const gl = createContext(canvas);
  const globe = new Globe(gl, emptyBasemap(lines), { landSize: [64, 32] });
  const cam = new Camera(canvas);
  cam.autoRotate = false;
  return { canvas, gl, globe, cam, dispose: () => canvas.remove() };
}

// Synthetic 1° global fields whose speed encodes position: cos(lon), sin(lon), latitude.
function encodingTextures(gl) {
  const g = { lat0: -90, dlat: 1, nlat: 181, lon0: 0, dlon: 1, nlon: 360 };
  const make = (fn) => {
    const a = new Float32Array(g.nlat * g.nlon * 4);
    for (let r = 0; r < g.nlat; r++) for (let c = 0; c < g.nlon; c++) {
      const i = 4 * (r * g.nlon + c);
      a[i] = fn(g.lat0 + r * g.dlat, g.lon0 + c * g.dlon); a[i + 2] = 1;
    }
    return floatTexture(gl, g.nlon, g.nlat, a);
  };
  return {
    grid: new Float32Array([g.lat0, g.dlat, g.lon0, g.dlon]), dims: [g.nlat, g.nlon],
    cos: make((la, lo) => 0.5 + 0.4 * Math.cos(lo * D2R)),
    sin: make((la, lo) => 0.5 + 0.4 * Math.sin(lo * D2R)),
    lat: make((la) => 0.05 + 0.9 * (la + 90) / 180),
  };
}

function renderDiagnostic(S, enc, tex) {
  const { gl, globe, cam } = S;
  const m = cam.matrices(1);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, SIZE, SIZE);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  globe.draw(m.mvp, m.eye, { mode: 3, a0: tex, a1: tex, w: 0, grid: enc.grid, dims: enc.dims, ramp: tex, max: 1, alpha: 1 });
  const px = new Uint8Array(SIZE * SIZE * 4);
  gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return { px, m };
}

// Decoded (lat, lon) per pixel (x, y in CSS/top-left coordinates), from three renders.
function decodeView(S, enc) {
  const c = renderDiagnostic(S, enc, enc.cos), s = renderDiagnostic(S, enc, enc.sin), l = renderDiagnostic(S, enc, enc.lat);
  const at = (img, x, y) => img.px[4 * ((SIZE - 1 - y) * SIZE + x)] / 255;
  return {
    m: c.m,
    decode(x, y) {
      const lat = ((at(l, x, y) - 0.05) / 0.9) * 180 - 90;
      const lon = Math.atan2(at(s, x, y) - 0.5, at(c, x, y) - 0.5) / D2R;
      return [lat, lon];
    },
    raw: (x, y) => [at(c, x, y), at(s, x, y), at(l, x, y)].map((q) => Math.round(q * 255)),
  };
}

// Compare decoded field position with the inspector's pick at many pixels of the disc.
function checkPlacement(S, enc, label) {
  const v = decodeView(S, enc);
  let n = 0, worstLat = 0, worstLon = 0, where = "";
  const step = 12;
  for (let y = step / 2; y < SIZE; y += step) for (let x = step / 2; x < SIZE; x += step) {
    const pick = S.cam.pick(x + 0.5, y + 0.5, v.m.inv, v.m.eye);
    if (!pick) continue;
    // Skip the outer limb, where one pixel spans many degrees.
    const p = latLonToXyz(pick[0], pick[1]);
    const e = v.m.eye, el = Math.hypot(...e);
    const facing = (p[0] * e[0] + p[1] * e[1] + p[2] * e[2] - 1) / (el - 1);
    if (facing < 0.35) continue;
    const [lat, lon] = v.decode(x, y);
    const eLat = Math.abs(lat - pick[0]), eLon = Math.abs(pick[0]) < 75 ? angDiff(lon, pick[1]) : 0;
    if (Math.max(eLat, eLon) > Math.max(worstLat, worstLon))
      where = ` at px ${x},${y}: inspector ${pick[0].toFixed(1)},${pick[1].toFixed(1)} vs field ${lat.toFixed(1)},${lon.toFixed(1)} (raw cos/sin/lat ${v.raw(x, y)})`;
    worstLat = Math.max(worstLat, eLat); worstLon = Math.max(worstLon, eLon);
    n++;
  }
  if (n < 20) throw new Error(`${label}: only ${n} pixels checked`);
  if (worstLat > 2.5 || worstLon > 3.0)
    throw new Error(`${label}: field misplaced vs inspector by up to ${worstLat.toFixed(1)}° lat / ${worstLon.toFixed(1)}° lon (${n} px)${where}`);
  return { n, worstLat, worstLon };
}

function brightCentroid(px, thresh = 60) {
  let sx = 0, sy = 0, n = 0;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = 4 * ((SIZE - 1 - y) * SIZE + x);
    if (Math.max(px[i], px[i + 1], px[i + 2]) > thresh) { sx += x; sy += y; n++; }
  }
  return n ? [sx / n + 0.5, sy / n + 0.5, n] : null;
}

export function registerGlobeTests(test, assert) {
  test("globe mesh: every non-degenerate triangle faces outward (CCW from outside)", () => {
    const { pos, idx } = sphereMesh();
    let outward = 0, inward = 0, degenerate = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]].map((k) => [pos[3 * k], pos[3 * k + 1], pos[3 * k + 2]]);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      if (Math.hypot(...n) < 1e-12) { degenerate++; continue; }
      const d = n[0] * (a[0] + b[0] + c[0]) + n[1] * (a[1] + b[1] + c[1]) + n[2] * (a[2] + b[2] + c[2]);
      d > 0 ? outward++ : inward++;
    }
    assert(inward === 0, `${inward} inward-facing triangles (${outward} outward, ${degenerate} degenerate)`);
    return `${outward} outward, ${degenerate} degenerate (pole rows), 0 inward`;
  });

  test("GPU field sampling wraps across the 0°/360° grid seam", () => {
    const S = scene(), enc = encodingTextures(S.gl);
    try {
      const { gl } = S;
      const lons = [-1e-3, -1e-6, -0.0, 0, 1e-6, 0.5, 359.5, 359.999, 359.999999, 360, 180, -180, -179.999];
      const N = lons.length;
      const P = program(gl, `#version 300 es
        in vec2 aP; void main(){ gl_Position = vec4(aP, 0.0, 1.0); }`,
        `#version 300 es
        precision highp float; precision highp int;
        ${COMMON}
        uniform sampler2D uT; uniform vec4 uGrid; uniform ivec2 uDims; uniform float uLon[${N}];
        out vec4 f;
        void main(){ int i = int(gl_FragCoord.x); f = vec4(sampleField(uT, uGrid, uDims, vec2(-63.5, uLon[i])), 1.0); }`);
      const out = floatTexture(gl, N, 1), fb = framebuffer(gl, out);
      const vao = gl.createVertexArray(), b = gl.createBuffer();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(P.p, "aP"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.useProgram(P.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, enc.cos); gl.uniform1i(P.u.uT, 0);
      gl.uniform4fv(P.u.uGrid, enc.grid); gl.uniform2i(P.u.uDims, enc.dims[0], enc.dims[1]);
      gl.uniform1fv(gl.getUniformLocation(P.p, "uLon"), new Float32Array(lons));
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, N, 1); gl.disable(gl.DEPTH_TEST);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const px = new Float32Array(4 * N); gl.readPixels(0, 0, N, 1, gl.RGBA, gl.FLOAT, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null);
      const bad = [];
      lons.forEach((lon, i) => {
        // Bilinear of 0.5 + 0.4 cos(lon) on a 1° grid differs from the analytic value by < 1e-4.
        const want = 0.5 + 0.4 * Math.cos(lon * D2R), got = px[4 * i], valid = px[4 * i + 2];
        if (!(Math.abs(got - want) < 2e-3) || valid !== 1) bad.push(`${lon}: ${got.toFixed(4)} (want ${want.toFixed(4)}, valid ${valid})`);
      });
      assert(bad.length === 0, bad.join("; "));
      return `${N} longitudes`;
    } finally { S.dispose(); }
  });

  test("GPU xyzToLatLon at signed-zero z (mesh edge on the 0° and 180° meridians)", () => {
    const S = scene();
    try {
      const { gl } = S;
      const c = Math.cos(-63.5 * D2R), y = Math.sin(-63.5 * D2R);
      const pts = [[c, y, 0], [c, y, -0], [-c, y, 0], [-c, y, -0], [c, y, 1e-9], [c, y, -1e-9], [0, 1, 0], [0, -1, -0]];
      const want = [0, 0, 180, 180, 0, 0, null, null];  // ±180 are the same meridian (angDiff)
      const N = pts.length;
      const P = program(gl, `#version 300 es
        in vec2 aP; void main(){ gl_Position = vec4(aP, 0.0, 1.0); }`,
        `#version 300 es
        precision highp float; precision highp int;
        ${COMMON}
        uniform vec3 uQ[${N}];
        out vec4 f;
        void main(){ int i = int(gl_FragCoord.x); vec2 ll = xyzToLatLon(uQ[i]); f = vec4(ll, isnan(ll.y) ? 1.0 : 0.0, 1.0); }`);
      const out = floatTexture(gl, N, 1), fb = framebuffer(gl, out);
      const vao = gl.createVertexArray(), b = gl.createBuffer();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(P.p, "aP"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.useProgram(P.p);
      gl.uniform3fv(gl.getUniformLocation(P.p, "uQ"), new Float32Array(pts.flat()));
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, N, 1); gl.disable(gl.DEPTH_TEST);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const px = new Float32Array(4 * N); gl.readPixels(0, 0, N, 1, gl.RGBA, gl.FLOAT, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null);
      const bad = [];
      pts.forEach((q, i) => {
        const lon = px[4 * i + 1];
        const ok = Number.isFinite(lon) && (want[i] === null ? Math.abs(lon) <= 180 : angDiff(lon, want[i]) < 1e-3);
        if (!ok) bad.push(`(${q.map((v) => Object.is(v, -0) ? "-0" : v.toFixed(3))}) → lon ${lon}`);
      });
      assert(bad.length === 0, bad.join("; "));
      return `${N} points`;
    } finally { S.dispose(); }
  });

  test("scalar field placement matches the coordinate inspector (asymmetric test field)", () => {
    const S = scene(), enc = encodingTextures(S.gl);
    try {
      const out = [];
      for (const [lat, lon] of [[20, 40], [-35, -120], [55, 150]]) {
        S.cam.lat = lat; S.cam.lon = lon; S.cam.dist = 3.2;
        const r = checkPlacement(S, enc, `camera ${lat},${lon}`);
        out.push(`${r.n}px ≤${Math.max(r.worstLat, r.worstLon).toFixed(1)}°`);
      }
      return out.join(" · ");
    } finally { S.dispose(); }
  });

  test("near side is visible: centre pixel shows the sub-camera point, not its antipode", () => {
    const S = scene(), enc = encodingTextures(S.gl);
    try {
      S.cam.lat = 30; S.cam.lon = 60; S.cam.dist = 3.2;
      const v = decodeView(S, enc);
      const [lat, lon] = v.decode(SIZE / 2, SIZE / 2);
      assert(Math.abs(lat - 30) < 2.5 && angDiff(lon, 60) < 3,
        `centre shows ${lat.toFixed(1)},${lon.toFixed(1)}; expected 30,60 (antipode is -30,-120)`);
    } finally { S.dispose(); }
  });

  test("near surface occludes what is behind it (far side and interior; no facing fade)", () => {
    const S = scene(), enc = encodingTextures(S.gl);
    try {
      const { gl, cam } = S;
      cam.lat = 10; cam.lon = -30; cam.dist = 3.2;
      // Unshaded markers drawn with depth testing: (1) just above the surface at the
      // antipode, (2) just beneath the near surface at the sub-camera point. Only an
      // opaque near surface hides (2); a globe drawing its far half would show it.
      const P = program(gl, `#version 300 es
        in vec3 aP; uniform mat4 uMVP; void main(){ gl_Position = uMVP * vec4(aP, 1.0); gl_PointSize = 24.0; }`,
        `#version 300 es
        precision highp float; out vec4 f; void main(){ f = vec4(1.0, 0.0, 1.0, 1.0); }`);
      const shows = (p) => {
        renderDiagnostic(S, enc, enc.lat);
        const buf = gl.createBuffer(), vao = gl.createVertexArray();
        gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(p), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(P.p, "aP"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
        gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.uMVP, false, cam.matrices(1).mvp);
        gl.enable(gl.DEPTH_TEST); gl.drawArrays(gl.POINTS, 0, 1); gl.bindVertexArray(null);
        const px = new Uint8Array(4);
        gl.readPixels(SIZE / 2, SIZE / 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return px[0] > 200 && px[1] < 60 && px[2] > 200;
      };
      assert(!shows(latLonToXyz(-10, 150).map((x) => x * 1.02)), "a marker beyond the far side shows through the globe");
      assert(!shows(latLonToXyz(10, -30).map((x) => x * 0.97)), "a marker beneath the near surface shows through it (near surface not drawn)");
    } finally { S.dispose(); }
  });

  test("coastlines align with the field and inspector", () => {
    const [LAT, LON] = [10, 30];
    const S = scene([[[LON - 3, LAT], [LON + 3, LAT]], [[LON, LAT - 3], [LON, LAT + 3]]]);
    try {
      const { gl, globe, cam } = S;
      cam.lat = 0; cam.lon = 20; cam.dist = 3.2;
      const m = cam.matrices(1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, SIZE, SIZE); gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      globe.draw(m.mvp, m.eye, null);
      globe.drawLines(m.mvp, m.eye, { graticule: 0, coast: 1 });
      const px = new Uint8Array(SIZE * SIZE * 4);
      gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const c = brightCentroid(px, 90);
      assert(c, "coastline marker not visible");
      const ll = cam.pick(c[0], c[1], m.inv, m.eye);
      assert(ll && Math.abs(ll[0] - LAT) < 1.5 && angDiff(ll[1], LON) < 1.5,
        `coastline marker at ${ll && ll.map((x) => x.toFixed(1))}, expected ${LAT},${LON}`);
      return `marker centroid picks ${ll.map((x) => x.toFixed(2)).join(", ")}`;
    } finally { S.dispose(); }
  });

  test("particles align with the field and inspector, and sit above the near surface", () => {
    const [LAT, LON, U, DT] = [-15, 60, 2, 15000];
    const S = scene();
    try {
      const { gl, globe, cam } = S;
      const g = { lat0: -90, dlat: 1, nlat: 181, lon0: 0, dlon: 1, nlon: 360 };
      const a = new Float32Array(g.nlat * g.nlon * 4);
      for (let i = 0; i < g.nlat * g.nlon; i++) { a[4 * i] = U; a[4 * i + 2] = 1; }  // uniform eastward
      const tex = floatTexture(gl, g.nlon, g.nlat, a);
      const layer = new ParticleLayer(gl, { side: 1, trail: 4, radius: 1.0045, dt: DT, lifetime: 1e7, drop: 0,
        speedMax: U, ramp: rgbaTexture(gl, rampTexels(RAMPS.wind)), floor: 0, gamma: 1, seed: 0 });
      gl.bindTexture(gl.TEXTURE_2D, layer.state[layer.cur]);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1, 1, gl.RGBA, gl.FLOAT, new Float32Array([LAT, LON, 10, U]));
      const field = { f0: tex, f1: tex, w: 0, grid: new Float32Array([g.lat0, g.dlat, g.lon0, g.dlon]), dims: [g.nlat, g.nlon] };
      for (let k = 0; k < 6; k++) layer.step(field, 1);
      const s = layer.readState();
      cam.lat = -10; cam.lon = 50; cam.dist = 2.0;
      const m = cam.matrices(1);
      const render = (withGlobe) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, SIZE, SIZE); gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (withGlobe) globe.draw(m.mvp, m.eye, null);
        gl.enable(gl.DEPTH_TEST);
        layer.draw(m.mvp, m.eye, 1);
        const px = new Uint8Array(SIZE * SIZE * 4);
        gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return px;
      };
      const bare = render(false), onGlobe = render(true);
      const peak = (px) => { let mx = 0; for (let i = 0; i < px.length; i += 4) mx = Math.max(mx, px[i]); return mx; };
      const pb = peak(bare), pg = peak(onGlobe);
      assert(pb > 20, `trail not drawn (peak ${pb})`);
      assert(pg >= pb * 0.9, `near surface hides the trail: peak ${pg} on the globe vs ${pb} alone`);
      const c = brightCentroid(bare, pb * 0.5);
      const ll = cam.pick(c[0], c[1], m.inv, m.eye);
      // The drawn trail spans the last 3 steps; its centroid is ~1.5 steps behind the head.
      const dlon = (U * DT) / (6371000 * Math.cos(s[0] * D2R)) / D2R;
      const mid = s[1] - 1.5 * dlon;
      assert(ll && Math.abs(ll[0] - s[0]) < 0.4 && angDiff(ll[1], mid) < 0.4,
        `trail centroid picks ${ll && ll.map((x) => x.toFixed(2))}, expected ${s[0].toFixed(2)},${mid.toFixed(2)}`);
      return `trail mid ${s[0].toFixed(2)},${mid.toFixed(2)} → picked ${ll.map((x) => x.toFixed(2)).join(", ")}; peak ${pg} on globe vs ${pb} bare`;
    } finally { S.dispose(); }
  });

  test("camera rotation through 360°: placement holds at every 30° (playback not involved)", () => {
    const S = scene(), enc = encodingTextures(S.gl);
    try {
      let worst = 0, views = 0;
      for (const lat of [0, 45, -60]) for (let lon = -180; lon < 180; lon += 30) {
        S.cam.lat = lat; S.cam.lon = lon; S.cam.dist = 3.2;
        const r = checkPlacement(S, enc, `camera ${lat},${lon}`);
        worst = Math.max(worst, r.worstLat, r.worstLon); views++;
      }
      return `${views} views, worst ${worst.toFixed(2)}°`;
    } finally { S.dispose(); }
  });

  test("poles and antimeridian / grid seam", () => {
    const S = scene(), enc = encodingTextures(S.gl);
    try {
      const out = [];
      for (const [lat, lon, what] of [[85, 0, "north pole"], [-85, 0, "south pole"], [0, 180, "antimeridian"],
                                       [0, -179.5, "antimeridian −"], [30, 0, "grid seam 0°"], [-40, 359.7, "seam 359.7°"]]) {
        S.cam.lat = lat; S.cam.lon = lon; S.cam.dist = 3.2;
        const r = checkPlacement(S, enc, what);
        const v = decodeView(S, enc);
        const [clat, clon] = v.decode(SIZE / 2, SIZE / 2);
        assert(Math.abs(clat - lat) < 2.5, `${what}: centre latitude ${clat.toFixed(1)}, expected ${lat}`);
        if (Math.abs(lat) < 75) assert(angDiff(clon, lon) < 3, `${what}: centre longitude ${clon.toFixed(1)}, expected ${lon}`);
        out.push(`${what} ok`);
      }
      return out.join(" · ");
    } finally { S.dispose(); }
  });

  test("Null Island frame-0 streak fix: unpopulated history layers do not connect to (0N,0E)", () => {
    const S = scene();
    try {
      const { gl, cam } = S;
      const g = { lat0: -90, dlat: 1, nlat: 181, lon0: 0, dlon: 1, nlon: 360 };
      const a = new Float32Array(g.nlat * g.nlon * 4);
      // Only Pacific (>150E) has valid flow; (0N,0E) has zero/invalid flow.
      for (let r = 0; r < g.nlat; r++) for (let c = 0; c < g.nlon; c++) {
        const i = 4 * (r * g.nlon + c);
        if (c >= 150 && c <= 210) { a[i] = 10; a[i + 2] = 1; }
      }
      const tex = floatTexture(gl, g.nlon, g.nlat, a);
      const layer = new ParticleLayer(gl, { side: 32, trail: 10, radius: 1.0045, dt: 1500, lifetime: 70, drop: 0,
        speedMax: 10, ramp: rgbaTexture(gl, rampTexels(RAMPS.wind)), floor: 0.5, gamma: 1, seed: 1.7 });
      const field = { f0: tex, f1: tex, w: 0, grid: new Float32Array([g.lat0, g.dlat, g.lon0, g.dlon]), dims: [g.nlat, g.nlon] };
      layer.step(field, 1);
      cam.lat = 0; cam.lon = 0; cam.dist = 3.2;
      const m = cam.matrices(1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, SIZE, SIZE); gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      layer.draw(m.mvp, m.eye, 1);
      const px = new Uint8Array(SIZE * SIZE * 4);
      gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let mx = 0;
      for (let i = 0; i < px.length; i += 4) mx = Math.max(mx, px[i], px[i + 1], px[i + 2]);
      assert(mx === 0, `unexpected Null Island streak on frame 0 (peak pixel ${mx})`);
      return "frame 0 over (0N, 0E) peak pixel 0";
    } finally { S.dispose(); }
  });
}
