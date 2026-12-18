// Browser regressions for the 2026-12-18 independent audit (pelagos tests:
// tests/test_audit_regressions.py). Fixtures come from scripts/make_js_fixtures.py.
import { createContext, floatTexture, rgbaTexture, program, framebuffer } from "../src/gl.js";
import { COMMON } from "../src/shaders.js";
import { bilinear, sampleUVAt } from "../src/sample.js";
import { validateManifest, gunzipLimited, ArtifactError } from "../src/artifact.js";
import { ParticleLayer } from "../src/particles.js";
import { el, setChildren, oceanStepLabel } from "../src/ui.js";
import { sha256Hex } from "../src/artifact.js";
import { windFromDeg, currentTowardDeg, fmtBearing } from "../src/geo.js";
import { Camera } from "../src/camera.js";

const D2R = Math.PI / 180;
const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const nanOf = (x) => (x === null ? NaN : x);

function ctx(w = 8, h = 1) {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  return createContext(canvas);
}

function fieldTexture(gl, g, values /* row-major nlat*nlon or null */, fn) {
  const a = new Float32Array(g.nlat * g.nlon * 4);
  for (let r = 0; r < g.nlat; r++) for (let c = 0; c < g.nlon; c++) {
    const i = r * g.nlon + c;
    const [u, v] = fn ? fn(g.lat0 + r * g.dlat, g.lon0 + c * g.dlon) : [nanOf(values[i]), 0];
    const ok = Number.isFinite(u) && Number.isFinite(v);
    a.set([ok ? u : 0, ok ? v : 0, ok ? 1 : 0, 0], 4 * i);
  }
  return floatTexture(gl, g.nlon, g.nlat, a);
}

// Evaluate sampleBlend on the GPU at a list of points: returns [u, v, valid] per point.
function gpuSample(gl, g, t0, t1, w, pts) {
  const N = pts.length;
  const P = program(gl, `#version 300 es
    in vec2 aP; void main(){ gl_Position = vec4(aP, 0.0, 1.0); }`, `#version 300 es
    precision highp float; precision highp int;
    ${COMMON}
    uniform sampler2D uA; uniform sampler2D uB; uniform float uW; uniform vec4 uGrid; uniform ivec2 uDims;
    uniform vec2 uPts[${N}];
    out vec4 f;
    void main(){ f = vec4(sampleBlend(uA, uB, uW, uGrid, uDims, uPts[int(gl_FragCoord.x)], vec2(1.0, 0.0)), 1.0); }`);
  const out = floatTexture(gl, N, 1), fb = framebuffer(gl, out);
  const vao = gl.createVertexArray(), b = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(P.p, "aP"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(P.p);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t0); gl.uniform1i(P.u.uA, 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t1); gl.uniform1i(P.u.uB, 1);
  gl.uniform1f(P.u.uW, w);
  gl.uniform4fv(P.u.uGrid, new Float32Array([g.lat0, g.dlat, g.lon0, g.dlon]));
  gl.uniform2i(P.u.uDims, g.nlat, g.nlon);
  gl.uniform2fv(gl.getUniformLocation(P.p, "uPts"), new Float32Array(pts.flat()));
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, N, 1); gl.disable(gl.DEPTH_TEST);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const px = new Float32Array(4 * N); gl.readPixels(0, 0, N, 1, gl.RGBA, gl.FLOAT, px);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null);
  return pts.map((_, i) => [px[4 * i], px[4 * i + 1], px[4 * i + 2]]);
}

function runParticles(gl, g, fn, lat0, lon0, dt, n, side) {
  const tex = fieldTexture(gl, g, null, fn);
  const layer = new ParticleLayer(gl, { side, trail: 2, radius: 1, dt, lifetime: 1e7, drop: 0,
    speedMax: 1, ramp: rgbaTexture(gl, new Uint8Array(256 * 4)), floor: 0, seed: 0 });
  const init = new Float32Array(side * side * 4);
  lat0.forEach((lat, i) => init.set([lat, lon0[i], 1, 0], 4 * i));
  for (let i = lat0.length; i < side * side; i++) init.set([0, 0, 1e9, -1], 4 * i);
  gl.bindTexture(gl.TEXTURE_2D, layer.state[layer.cur]);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, side, side, gl.RGBA, gl.FLOAT, init);
  const field = { f0: tex, f1: tex, w: 0, grid: new Float32Array([g.lat0, g.dlat, g.lon0, g.dlon]), dims: [g.nlat, g.nlon] };
  return { layer, field, run: (k) => { for (let i = 0; i < k; i++) layer.step(field, 1); return layer.readState(); } };
}

export function registerAuditTests(test, assert, fx) {
  // ---- finding 3: regional longitude coverage
  test("audit: CPU bilinear is NaN outside a regional grid's longitude span (matches Python)", () => {
    const c = fx.bilinear_regional, g = c.grid;
    const get = (r, col) => nanOf(c.field[r * g.nlon + col]);
    c.lat.forEach((lat, i) => {
      const got = bilinear(get, g, lat, c.lon[i]), want = nanOf(c.expected[i]);
      assert(Number.isNaN(want) ? Number.isNaN(got) : Math.abs(got - want) < 1e-9, `(${lat}, ${c.lon[i]}): ${got} vs ${want}`);
    });
  });

  test("audit: GPU sampling is invalid outside a regional grid's longitude span (matches Python)", () => {
    const c = fx.bilinear_regional, g = c.grid, gl = ctx();
    const tex = fieldTexture(gl, g, c.field);
    const got = gpuSample(gl, g, tex, tex, 0, c.lat.map((lat, i) => [lat, c.lon[i]]));
    const bad = [];
    got.forEach(([u, , ok], i) => {
      const want = nanOf(c.expected[i]);
      if (Number.isNaN(want) ? ok > 0.5 : !(ok > 0.5 && Math.abs(u - want) < 1e-4)) bad.push(`(${c.lat[i].toFixed(1)}, ${c.lon[i]}) → ${ok > 0.5 ? u.toFixed(4) : "invalid"}, want ${want}`);
    });
    assert(bad.length === 0, bad.join("; "));
    return `${got.length} points`;
  });

  // ---- finding 2: exact timestamps
  test("audit: CPU time blend at an exact step ignores the zero-weight neighbour (matches Python)", () => {
    const c = fx.lerp_exact;
    // Each test cell occupies its own 2x2 block of grid points (columns 2k, 2k+1; rows 0, 1),
    // so the spatial bilinear at (0, 2k) only ever touches that cell's values.
    const g = { lat0: 0, dlat: 1, nlat: 2, lon0: 0, dlon: 1, nlon: 4 };
    const T = c.steps.length, n = 8, data = new Int16Array(T * 2 * n);
    c.steps.forEach((row, t) => row.forEach((v, cell) => {
      for (const r of [0, 1]) for (const dc of [0, 1]) data[t * 2 * n + r * 4 + 2 * cell + dc] = v === null ? -32768 : v;
    }));
    const field = { data, nlat: 2, nlon: 4, entry: { scale: 1, offset: 0, missing: -32768 } };
    for (const k of c.cases) k.expected.forEach((want, cell) => {
      const got = sampleUVAt(field, g, c.times, k.t, 0, 2 * cell)[0];
      assert(want === null ? Number.isNaN(got) : Math.abs(got - want) < 1e-9, `t=${k.t} cell ${cell}: ${got} vs ${want}`);
    });
  });

  test("audit: GPU time blend at an exact step ignores the zero-weight neighbour", () => {
    const gl = ctx(), g = { lat0: -90, dlat: 1, nlat: 181, lon0: 0, dlon: 1, nlon: 360 };
    const valid = fieldTexture(gl, g, null, () => [3, 4]);
    const missing = fieldTexture(gl, g, null, () => [NaN, NaN]);
    const [atStep, between, atMissing] = [
      gpuSample(gl, g, valid, missing, 0, [[10, 20]])[0],
      gpuSample(gl, g, valid, missing, 0.5, [[10, 20]])[0],
      gpuSample(gl, g, missing, valid, 0, [[10, 20]])[0],
    ];
    assert(atStep[2] > 0.5 && Math.abs(atStep[0] - 3) < 1e-6, `w=0 next missing: ${atStep}`);
    assert(between[2] < 0.5, `w=0.5 with a missing end must be invalid: ${between}`);
    assert(atMissing[2] < 0.5, `w=0 on a missing step must be invalid: ${atMissing}`);
  });

  // ---- finding 4: particles
  test("audit: GPU advection over the poles matches pelagos.advect (no latitude clamp)", () => {
    const a = fx.advect_polar, g = a.grid, gl = ctx();
    const fn = (lat, lon) => {
      // u, v of 20 m/s * (z x p) in the local basis, as the fixture's formula.
      const p = lat * D2R, l = lon * D2R;
      const P = [Math.cos(p) * Math.cos(l), Math.sin(p), -Math.cos(p) * Math.sin(l)];
      const V = [-20 * P[1], 20 * P[0], 0];
      const E = [-Math.sin(l), 0, -Math.cos(l)], N = [-Math.sin(p) * Math.cos(l), Math.cos(p), Math.sin(p) * Math.sin(l)];
      return [Math.fround(V[0] * E[0] + V[2] * E[2]), Math.fround(V[0] * N[0] + V[1] * N[1] + V[2] * N[2])];
    };
    const side = 8;
    const { run } = runParticles(gl, g, fn, a.lat0, a.lon0, a.dt, a.n, side);
    const s = run(a.n);
    const gc = (la1, lo1, la2, lo2) => {  // great-circle distance in degrees
      const p1 = la1 * D2R, p2 = la2 * D2R, h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin((lo2 - lo1) * D2R / 2) ** 2;
      return 2 * Math.asin(Math.min(1, Math.sqrt(h))) / D2R;
    };
    let crossed = 0;
    const dev = a.lat_end.map((lat, i) => {
      if (Math.abs(a.lat0[i]) > 70 && Math.sign(Math.cos(a.lon0[i] * D2R)) !== Math.sign(Math.cos(a.lon_end[i] * D2R))) crossed++;
      return gc(s[4 * i], s[4 * i + 1], lat, a.lon_end[i]);
    }).sort((x, y) => x - y);
    const worst = dev[dev.length - 1], median = dev[dev.length >> 1];
    assert(crossed > 5, `only ${crossed} fixture particles cross a pole`);
    // Euler instead of RK2 deviates by 7e-3° (median) / 2.7e-2° (max) on this flow.
    assert(median < 1e-3 && worst < 1e-2, `deviation median ${median.toExponential(2)}°, max ${worst.toExponential(2)}°`);
    return `${a.lat0.length} particles, ${crossed} cross a pole, deviation median ${median.toExponential(2)}°, max ${worst.toExponential(2)}°`;
  });

  test("audit: particles never end a step in a masked cell (land strip, 60 frames)", () => {
    const gl = ctx(), g = { lat0: -90, dlat: 1, nlat: 181, lon0: 0, dlon: 1, nlon: 360 };
    const land = (lat, lon) => { const L = ((lon % 360) + 360) % 360; return L >= 30 && L < 40; };
    const fn = (lat, lon) => (land(lat, lon) ? [NaN, NaN] : [25, 3]);
    const side = 16, n = side * side;
    const lat0 = Array.from({ length: n }, (_, i) => -60 + (120 * i) / n);
    const lon0 = Array.from({ length: n }, (_, i) => 26 + 2.5 * ((i * 7) % 11) / 11);
    const { run } = runParticles(gl, g, fn, lat0, lon0, 4000, 1, side);
    const cpu = (lat, lon) => {
      // "missing if any corner missing", as the shader
      const r = Math.floor(lat + 90), c0 = Math.floor(((lon % 360) + 360) % 360), c1 = (c0 + 1) % 360;
      return ![[r, c0], [r, c1], [r + 1, c0], [r + 1, c1]].some(([rr, cc]) => land(0, cc));
    };
    let checked = 0, inLand = 0, respawned = 0;
    for (let f = 0; f < 60; f++) {
      const s = run(1);
      for (let i = 0; i < n; i++) {
        if (s[4 * i + 3] < 0) continue;  // hidden (no valid respawn candidate yet)
        checked++;
        if (s[4 * i + 2] <= 1) respawned++;
        if (!cpu(s[4 * i], s[4 * i + 1])) inLand++;
      }
    }
    assert(respawned > 0, "no particle reached the coast; the test is not exercising the mask");
    assert(inLand === 0, `${inLand} of ${checked} particle positions are inside the masked strip`);
    return `${checked} positions, ${respawned} coast respawns, 0 in land`;
  });

  test("audit: trail history starts empty (no segments from 0 N 0 E)", () => {
    const gl = ctx(), side = 4;
    const layer = new ParticleLayer(gl, { side, trail: 3, radius: 1, dt: 1, lifetime: 10, drop: 0, speedMax: 1,
      ramp: rgbaTexture(gl, new Uint8Array(256 * 4)), floor: 0, seed: 0 });
    for (let k = 0; k < 3; k++) {
      const fb = layer.histFbs[k], px = new Float32Array(side * side * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.readPixels(0, 0, side, side, gl.RGBA, gl.FLOAT, px);
      for (let i = 0; i < side * side; i++) assert(px[4 * i + 3] < 0, `history layer ${k} texel ${i} looks like a live particle`);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  });

  // ---- finding 1: interpolated HYCOM label
  test("audit: an interpolated HYCOM field is labelled as a blend, not as one step", () => {
    const tau = [18, 0, 6, 12];
    assert(oceanStepLabel(tau, 1, 2, 0, true, "").text === "current analysis", "exact analysis step");
    assert(oceanStepLabel(tau, 2, 3, 0, true, "").text === "current forecast +6 h", "exact +6 h step");
    const mid = oceanStepLabel(tau, 0, 1, 0.6, true, "").text;
    assert(mid.includes("interpolated") && mid.includes("forecast +18 h") && mid.includes("analysis") && mid.includes("60%"), mid);
    const held = oceanStepLabel(tau, 3, 3, 0, false, "2022-01-11 06:00 UTC");
    assert(held.warn && held.text.includes("held"), JSON.stringify(held));
  });

  // ---- finding 5: validation and injection
  test("audit: JS manifest validation agrees with Python on every case", () => {
    const bad = [];
    for (const c of fx.manifest_cases) {
      let ok = true;
      try { validateManifest(structuredClone(c.manifest)); } catch (e) { ok = false; if (!(e instanceof ArtifactError)) bad.push(`${c.label}: threw ${e}`); }
      if (ok !== c.ok) bad.push(`${c.label}: JS ${ok ? "accepts" : "rejects"}, Python ${c.ok ? "accepts" : "rejects"}`);
    }
    assert(bad.length === 0, bad.join("; "));
    return `${fx.manifest_cases.length} cases`;
  });

  test("audit: untrusted strings render as text, never as markup", () => {
    const hostile = `<img src=x onerror="window.__pwned=1"><b>bold</b>`;
    const box = el("div", null, "model ", hostile, el("span", { class: "warn" }, hostile));
    document.body.appendChild(box);
    try {
      assert(box.querySelectorAll("img, b").length === 0, "hostile string created elements");
      assert(box.textContent.includes(hostile), "text was altered");
      setChildren(box, hostile, [hostile]);
      assert(box.children.length === 0 && box.textContent === hostile + hostile, "setChildren parsed markup");
      let threw = false;
      try { el("a", { href: "javascript:alert(1)" }); } catch { threw = true; }
      assert(threw, "el() accepted a URL attribute");
      threw = false;
      try { el("div", { onclick: "alert(1)" }); } catch { threw = true; }
      assert(threw, "el() accepted an event-handler attribute");
      assert(!window.__pwned, "script ran");
    } finally { box.remove(); }
  });

  test("audit: the viewer source has no HTML-string DOM sinks", async () => {
    const sinks = /\.innerHTML\s*[+]?=|insertAdjacentHTML|outerHTML\s*=|document\.write|new Function|\beval\(/;
    const files = ["main.js", "ui.js", "artifact.js", "globe.js", "particles.js", "camera.js", "colormap.js", "geo.js", "gl.js", "sample.js"];
    for (const f of files) {
      const src = await (await fetch(`../src/${f}`)).text();
      const code = src.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
      assert(!sinks.test(code), `${f} contains an HTML sink`);
    }
    const html = await (await fetch("../index.html")).text();
    assert(/Content-Security-Policy/.test(html) && /script-src 'self'/.test(html), "index.html has no CSP");
  });

  test("audit: gzip payloads may not inflate beyond their declared size", async () => {
    const big = new Uint8Array(1 << 20);  // 1 MiB of zeros compresses to ~1 KB
    const gz = new Uint8Array(await new Response(new Blob([big]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
    let threw = false;
    try { await gunzipLimited(gz, 4096, "bomb"); } catch (e) { threw = e instanceof ArtifactError; }
    assert(threw, "an over-inflating payload was accepted");
    const ok = await gunzipLimited(gz, 1 << 20, "exact");
    assert(ok.byteLength === 1 << 20, "exact-size payload rejected");
  });

  // ---------------------------------------------------------------- external audits
  // Sol (codex/pelagos-research-audit) and Gemini (exp/observatory-prototypes).

  test("audit: regional grid across the antimeridian samples inside, NaN outside (CPU)", () => {
    const g = { lat0: 0, dlat: 1, nlat: 5, lon0: 170, dlon: 1, nlon: 21 };
    const get = (r, c) => c;
    const a = bilinear(get, g, 2, -175), b = bilinear(get, g, 2, 180);
    assert(Math.abs(a - 15) < 1e-9 && Math.abs(b - 10) < 1e-9, `inside: ${a}, ${b}`);
    assert(Number.isNaN(bilinear(get, g, 2, 160)) && Number.isNaN(bilinear(get, g, 2, -160)), "outside must be NaN");
  });

  test("audit: checksums are verified without WebCrypto (plain-JS SHA-256 = WebCrypto)", async () => {
    const sizes = [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 1 << 20];
    for (const n of sizes) {
      const b = new Uint8Array(n);
      for (let i = 0; i < n; i++) b[i] = (i * 2654435761) >>> 24;
      const [w, j] = [await sha256Hex(b.buffer), await sha256Hex(b.buffer, { forceJS: true })];
      assert(w === j, `size ${n}: ${w} vs ${j}`);
    }
    const abc = await sha256Hex(new TextEncoder().encode("abc").buffer, { forceJS: true });
    assert(abc === "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", `abc: ${abc}`);
    return `${sizes.length} sizes, FIPS "abc" vector`;
  });

  test("audit: calm vectors have no bearing; bearings round to 000–359", () => {
    assert(Number.isNaN(windFromDeg(0, 0)) && Number.isNaN(currentTowardDeg(0, 0)), "calm must be NaN");
    assert(fmtBearing(NaN) === "calm", fmtBearing(NaN));
    assert(fmtBearing(359.6) === "000°" && fmtBearing(4.4) === "004°" && fmtBearing(270) === "270°",
      `${fmtBearing(359.6)} ${fmtBearing(4.4)} ${fmtBearing(270)}`);
    assert(Math.abs(windFromDeg(-10, 0) - 90) < 1e-9, "easterly");
  });

  test("audit: a held pointer stops the globe; a paused release does not fling", () => {
    const c = document.createElement("canvas");
    c.style.cssText = "position:fixed;left:0;top:0;width:300px;height:300px;opacity:0";
    document.body.appendChild(c);
    try {
      const cam = new Camera(c); cam.autoRotate = true;
      const ev = (type, x) => c.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: x, clientY: 150, bubbles: true }));
      ev("pointerdown", 100); ev("pointermove", 140); ev("pointermove", 180);
      const lon0 = cam.lon, t = performance.now();
      for (let k = 1; k <= 300; k++) cam.update(1 / 60, t + 5000 + k * 16);   // held still for 5 s
      assert(cam.lon === lon0, `globe moved ${cam.lon - lon0}° while held`);
      cam.lastMove = performance.now() - 500;                                 // paused, then released
      ev("pointerup", 180);
      assert(cam.vLon === 0 && cam.vLat === 0, "velocity kept after a paused release");
      // A release while still moving keeps the fling.
      ev("pointerdown", 100); ev("pointermove", 160); ev("pointerup", 160);
      const lon1 = cam.lon;
      cam.update(1 / 60, performance.now() + 200);
      assert(cam.lon !== lon1, "a moving release should fling");
    } finally { c.remove(); }
  });

  test("audit: trails restart after a jump (clearTrails empties the history ring)", () => {
    const gl = createContext(document.createElement("canvas"));
    const g = { lat0: -90, dlat: 1, nlat: 181, lon0: 0, dlon: 1, nlon: 360 };
    const side = 4;
    const { layer, run } = runParticles(gl, g, () => [10, 0], [0, 10, 20, 30], [0, 10, 20, 30], 3600, 1, side);
    run(3);
    const readLayer = (k) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, layer.histFbs[k]);
      const px = new Float32Array(side * side * 4);
      gl.readPixels(0, 0, side, side, gl.RGBA, gl.FLOAT, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return px;
    };
    let live = 0;
    for (let k = 0; k < layer.trail; k++) { const px = readLayer(k); for (let i = 3; i < px.length; i += 4) live += px[i] >= 0; }
    assert(live >= 8, `expected live history before the jump, got ${live}`);
    layer.clearTrails();
    for (let k = 0; k < layer.trail; k++) {
      const px = readLayer(k);
      for (let i = 0; i < px.length; i += 4)
        assert(px[i + 3] === -1 && px[i + 2] === 1e9, `layer ${k} texel ${i / 4} survived: ${px.slice(i, i + 4)}`);
    }
    const st = layer.readState();
    assert(Math.abs(st[1] - 0) > 0.1, "particle positions should be kept");
    return `${live} live history texels cleared`;
  });
}
