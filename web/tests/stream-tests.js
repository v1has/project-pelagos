// Streaming (web/src/stream.js, webindex.js, chunk.js) and int16 field textures.
import { createContext, floatTexture, int16Texture, program, framebuffer, rgbaTexture } from "../src/gl.js";
import { COMMON, HEADER, GLOBE_VS, globeFS, QUAD_VS, ADVECT_FS, int16Fields } from "../src/shaders.js";
import { ParticleLayer } from "../src/particles.js";
import { StreamedField } from "../src/stream.js";
import { validateWebIndex } from "../src/webindex.js";
import { decodeChunk } from "../src/chunk.js";
import { DecodePool } from "../src/decode-pool.js";
import { ArtifactError, sha256Hex } from "../src/artifact.js";
import { sampleUVAt } from "../src/sample.js";

const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const ctx = () => createContext(document.createElement("canvas"));
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(cond, what, ms = 4000) {
  for (let t = 0; t < ms; t += 10) { if (cond()) return; await tick(10); }
  throw new Error(`timed out waiting for ${what}`);
}

// Deterministic pseudo-random int16 field with missing cells, as both texture formats.
function twoFormats(gl, g, scale) {
  const n = g.nlat * g.nlon, q = new Int16Array(2 * n), f = new Float32Array(4 * n);
  let s = 12345;
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0; const a = ((s >>> 8) % 60001) - 30000;
    s = (Math.imul(s, 1103515245) + 12345) >>> 0; const b = ((s >>> 8) % 60001) - 30000;
    const miss = (s >>> 4) % 29 === 0;
    q[2 * i] = miss ? -32768 : a; q[2 * i + 1] = miss ? -32768 : b;
    f.set(miss ? [0, 0, 0, 0] : [a * scale, b * scale, 1, 0], 4 * i);
  }
  return { i16: int16Texture(gl, g.nlon, g.nlat, q), f32: floatTexture(gl, g.nlon, g.nlat, f) };
}

// sampleField at N pseudo-random points, in either format.
function sampleGPU(gl, g, tex, so, int16, N) {
  const fs = HEADER + COMMON + `
    uniform FIELD uT; uniform vec4 uGrid; uniform ivec2 uDims; uniform vec2 uSO; out vec4 f;
    void main(){ float i = gl_FragCoord.x - 0.5;
      vec2 ll = vec2(-89.0 + 178.0 * fract(i * 0.61803398875), -180.0 + 360.0 * fract(i * 0.75487766625));
      f = vec4(sampleField(uT, uGrid, uDims, ll, uSO), 1.0); }`;
  const P = program(gl, "#version 300 es\nin vec2 aP; void main(){ gl_Position = vec4(aP, 0.0, 1.0); }", int16 ? int16Fields(fs) : fs);
  const fb = framebuffer(gl, floatTexture(gl, N, 1));
  const vao = gl.createVertexArray(), b = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(P.p, "aP"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(P.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(P.u.uT, 0);
  gl.uniform4fv(P.u.uGrid, [g.lat0, g.dlat, g.lon0, g.dlon]); gl.uniform2i(P.u.uDims, g.nlat, g.nlon);
  if (P.u.uSO) gl.uniform2fv(P.u.uSO, so);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, N, 1); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const px = new Float32Array(4 * N); gl.readPixels(0, 0, N, 1, gl.RGBA, gl.FLOAT, px);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null);
  const e = gl.getError(); if (e) throw new Error(`GL error ${e}`);
  return px;
}

const entry = { name: "current_surface", role: "external", scale: 0.001, offset: 0, missing: -32768 };
const G = { lat0: -80, dlat: 4, nlat: 40, lon0: 0, dlon: 4, nlon: 90 };
const G2 = { lat0: -78, dlat: 8, nlat: 20, lon0: 2, dlon: 8, nlon: 45 };

// Provider whose loads resolve when told; value of every cell in step t is t * 100.
class FakeProvider {
  constructor() { this.calls = []; this.waiting = new Map(); this.auto = true; this.fail = () => null; }
  load(level, t, signal) {
    const k = `${level.factor}:${t}`; this.calls.push(k);
    return new Promise((resolve, reject) => {
      signal?.addEventListener("abort", () => { const e = new Error("aborted"); e.name = "AbortError"; reject(e); });
      const go = () => { const e = this.fail(k); if (e) reject(e); else resolve(new Int16Array(level.grid.nlat * level.grid.nlon * 2).fill(t * 100)); };
      if (this.auto) go(); else this.waiting.set(k, go);
    });
  }
  release(pred = () => true) { for (const [k, go] of [...this.waiting]) if (pred(k)) { this.waiting.delete(k); go(); } }
}
const field = (gl, provider, o = {}) => new StreamedField(gl, { provider, entry, grid: G, times: Array.from({ length: 12 }, (_, i) => 6 * i),
  levels: [{ factor: 2, grid: G2 }, { factor: 1, grid: G }], cpuBudget: 5 * 40 * 90 * 4, gpuBudget: 3 * 40 * 90 * 4, ...o });

export function registerStreamTests(test, assert, fx) {
  test("stream: int16 variants of every field shader compile", () => {
    const gl = ctx();
    for (const k of ["PLAIN", "FIELD_MODES", "VORTICITY"]) program(gl, GLOBE_VS, int16Fields(globeFS(k))); program(gl, QUAD_VS, int16Fields(ADVECT_FS));
  });

  test("stream: RG16I sampling equals RGBA32F sampling (same validity, same values)", () => {
    const gl = ctx(), g = { lat0: -90, dlat: 1, nlat: 181, lon0: 0, dlon: 1, nlon: 360 }, N = 2048, scale = 0.001;
    const T = twoFormats(gl, g, scale);
    const a = sampleGPU(gl, g, T.i16, [scale, 0], true, N), b = sampleGPU(gl, g, T.f32, [1, 0], false, N);
    let worst = 0, valid = 0;
    for (let i = 0; i < N; i++) {
      assert((a[4 * i + 2] > 0.5) === (b[4 * i + 2] > 0.5), `point ${i}: validity differs`);
      if (a[4 * i + 2] < 0.5) continue;
      valid++; worst = Math.max(worst, Math.abs(a[4 * i] - b[4 * i]), Math.abs(a[4 * i + 1] - b[4 * i + 1]));
    }
    assert(valid > N / 2 && valid < N, `${valid} valid points is not a useful test`);
    assert(worst < 2e-5, `max difference ${worst} m/s`);
    return `${valid} valid of ${N}, max difference ${worst.toExponential(1)} m/s (quantum ${scale})`;
  });

  test("stream: particles advect identically in RG16I and RGBA32F", () => {
    const gl = ctx(), g = { lat0: -90, dlat: 1, nlat: 181, lon0: 0, dlon: 1, nlon: 360 };
    const n = g.nlat * g.nlon, q = new Int16Array(2 * n), f = new Float32Array(4 * n), side = 8;
    for (let r = 0; r < g.nlat; r++) for (let c = 0; c < g.nlon; c++) {
      const i = r * g.nlon + c, cl = Math.cos((r - 90) * Math.PI / 180);
      q[2 * i] = Math.round(1000 * 12 * cl); q[2 * i + 1] = Math.round(1000 * 5 * Math.sin(c * Math.PI / 60) * cl);
      f.set([q[2 * i] * 0.001, q[2 * i + 1] * 0.001, 1, 0], 4 * i);
    }
    const run = (tex, int16) => {
      const L = new ParticleLayer(gl, { side, trail: 2, radius: 1, dt: 1800, lifetime: 1e7, drop: 0, speedMax: 1,
        ramp: rgbaTexture(gl, new Uint8Array(1024)), floor: 0, seed: 0, int16 });
      const init = new Float32Array(side * side * 4);
      for (let i = 0; i < side * side; i++) init.set([-70 + i * 2.2, -170 + i * 5.1, 1, 0], 4 * i);
      gl.bindTexture(gl.TEXTURE_2D, L.state[L.cur]);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, side, side, gl.RGBA, gl.FLOAT, init);
      for (let k = 0; k < 60; k++) L.step({ f0: tex, f1: tex, w: 0, so: [0.001, 0], grid: new Float32Array([-90, 1, 0, 1]), dims: [181, 360] }, 1);
      return L.readState();
    };
    const a = run(int16Texture(gl, 360, 181, q), true), b = run(floatTexture(gl, 360, 181, f), false);
    let worst = 0;
    for (let i = 0; i < a.length; i += 4) worst = Math.max(worst, Math.abs(a[i] - b[i]), Math.abs(((a[i + 1] - b[i + 1] + 540) % 360) - 180));
    assert(worst < 1e-3, `max deviation ${worst}°`);
    return `max deviation ${worst.toExponential(1)}° over 60 steps`;
  });

  test("stream: JS decodes a Python-written chunk bit-exactly; tampering is rejected", async () => {
    const ix = fx.web.index, lv = ix.fields[0].levels.find((l) => l.factor === 1), c = lv.chunks[0], raw = unb64(fx.web.chunks[c.file]);
    const d = await decodeChunk(raw, c, lv.grid.nlat, lv.grid.nlon);
    assert((await sha256Hex(d.buffer)) === fx.web.native0_sha256, "decoded values differ from Python");
    const bad = raw.slice(); bad[bad.length >> 1] ^= 1;
    for (const [r, m] of [[bad, c], [raw.slice(0, -1), c], [raw, { ...c, sha256: "0".repeat(64) }]]) {
      let e = null; try { await decodeChunk(r, m, lv.grid.nlat, lv.grid.nlon); } catch (x) { e = x; }
      assert(e instanceof ArtifactError, "tampered chunk accepted");
    }
  });

  test("stream: JS and Python agree on every web index case", () => {
    validateWebIndex(structuredClone(fx.web.index));
    const wrong = [];
    for (const c of fx.web.cases) {
      const m = structuredClone(fx.web.index); let o = m;
      for (const k of c.path.slice(0, -1)) o = o[k];
      o[c.path.at(-1)] = c.value;
      let ok = true; try { validateWebIndex(m); } catch (e) { ok = false; assert(e instanceof ArtifactError, `${c.path}: ${e}`); }
      if (ok !== c.ok) wrong.push(`${c.path}: JS ${ok}, Python ${c.ok}`);
    }
    assert(!wrong.length, wrong.join("; "));
    return `${fx.web.cases.length} cases`;
  });

  test("stream: worker and main-thread decoding agree, on real bytes and on failures", async () => {
    const lv = fx.web.index.fields[0].levels.find((l) => l.factor === 1), c = lv.chunks[0];
    const url = URL.createObjectURL(new Blob([unb64(fx.web.chunks[c.file])]));
    const pools = [new DecodePool(1), new DecodePool(1, { useWorkers: false })];
    try {
      for (const p of pools) {
        const d = await p.load(url, c, lv.grid.nlat, lv.grid.nlon);
        assert(d instanceof Int16Array && (await sha256Hex(d.buffer)) === fx.web.native0_sha256, `${p.mode}: wrong bytes`);
        for (const [u, meta, want] of [["fixtures.json", { file: "x", bytes: 100, sha256: "0".repeat(64) }, /larger than 100/],
                                       ["missing.bin", c, /HTTP 404/], [url, { ...c, sha256: "0".repeat(64) }, /checksum/]]) {
          let e = null; try { await p.load(u, meta, lv.grid.nlat, lv.grid.nlon); } catch (x) { e = x; }
          assert(e && want.test(e.message) && e.transient === false, `${p.mode}: ${e && e.message} transient=${e && e.transient}`);
        }
      }
      return `modes ${pools.map((p) => p.mode).join(", ")}`;
    } finally { pools[0].dispose(); URL.revokeObjectURL(url); }
  });

  test("stream: preview first, then native; both ends of a blend come from one level", async () => {
    const P = new FakeProvider(); P.auto = false;
    const F = field(ctx(), P);
    F.update(3); assert(F.bind(3) === null, "nothing loaded yet");
    P.release((k) => k.startsWith("2:")); await tick(5);
    let b = F.bind(3); assert(b && b.factor === 2 && b.w === 0.5, `expected the preview, got ${JSON.stringify(b && b.factor)}`);
    F.update(3); P.release((k) => k === "1:0"); await tick(5);
    b = F.bind(3); assert(b.factor === 2, "one native end must not be blended with a preview end");
    b = F.bind(0); assert(b.factor === 1 && b.w === 0, "an exact step needs only its own slice");
    await until(() => { F.update(3); P.release(); return F.bind(3).factor === 1; }, "native blend");
    F.dispose();
  });

  test("stream: uploads are lazy and both caches stay within budget over a full scrub", async () => {
    const P = new FakeProvider(), F = field(ctx(), P), raw = 40 * 90 * 4, prev = 20 * 45 * 4;
    F.update(0); await until(() => F.stats.loads >= 4, "loads");
    assert(F.stats.uploads === 0, "uploaded before anything was drawn");
    for (let t = 0; t <= 66; t += 3) { F.update(t); await until(() => F.bind(t)?.factor === 1, `native at ${t} h`); }
    assert(F.stats.peakGpu <= 4 * raw, `GPU peak ${F.stats.peakGpu} > budget + one slice`);
    assert(F.stats.peakCpu <= 6 * raw + 12 * prev, `CPU peak ${F.stats.peakCpu}`);
    F.releaseGPU(); assert(F.stats.gpuBytes === 0 && F.gpu.size === 0, "releaseGPU left textures");
    F.dispose();
    return `peak GPU ${(F.stats.peakGpu / raw).toFixed(1)} slices, CPU ${(F.stats.peakCpu / raw).toFixed(1)} slices of 12`;
  });

  test("stream: a failed native slice leaves the preview on screen and is reported; integrity errors are not retried", async () => {
    const P = new FakeProvider(), seen = [];
    P.fail = (k) => { if (k !== "1:1") return null; const e = new Error("checksum mismatch"); e.transient = false; return e; };
    const F = field(ctx(), P, { onError: (e, i) => seen.push(i) });
    F.update(3); await until(() => seen.length, "error report");
    for (let i = 0; i < 20; i++) { F._dirty = true; F.update(3); await tick(5); }
    assert(F.bind(3).factor === 2, "should fall back to the preview");
    assert(P.calls.filter((k) => k === "1:1").length === 1 && seen[0].fatal, "integrity failure was retried");
    F.dispose();
  });

  test("stream: transient failures are retried with backoff", async () => {
    const P = new FakeProvider(); let n = 0;
    P.fail = (k) => (k === "1:0" && n++ < 1 ? Object.assign(new Error("HTTP 503"), { transient: true }) : null);
    const F = field(ctx(), P);
    F.update(0); await until(() => F.bind(0)?.factor === 1, "recovery");
    assert(n >= 2, "never failed"); F.dispose();
  });

  test("stream: samples are native-grid only, null until resident, and match sampleUVAt", async () => {
    const P = new FakeProvider(); P.auto = false;
    const F = field(ctx(), P, { displayFactor: 2 });
    F.update(8); P.release((k) => k.startsWith("2:")); await tick(5);
    assert(F.bind(8).factor === 2 && F.sample(8, 10, 20) === null, "a preview value was reported as a sample");
    P.auto = true; F.update(8); P.release(); await until(() => F.sample(8, 10, 20), "native sample");
    const v = F.sample(8, 10, 20), n = G.nlat * G.nlon, whole = new Int16Array(12 * 2 * n);
    for (let t = 0; t < 12; t++) whole.fill(t * 100, 2 * t * n, 2 * (t + 1) * n);
    const w = sampleUVAt({ data: whole, nlat: G.nlat, nlon: G.nlon, entry }, G, F.times, 8, 10, 20);
    assert(Math.abs(v[0] - w[0]) < 1e-12 && Math.abs(v[1] - w[1]) < 1e-12, `${v} vs ${w}`);
    assert(F.bind(8).factor === 2, "displayFactor must still limit what is drawn"); F.dispose();
  });

  test("stream: the stand-in for a value still loading is coarser, says so, and never claims missing data", async () => {
    const P = new FakeProvider(); P.auto = false;
    const F = field(ctx(), P);
    F.update(8);
    assert(F.sampleCoarser(8, 10, 20) === null, "nothing has arrived");
    assert(F.sampleResident(8, 10, 20) === null, "nothing resident");
    P.release((k) => k === "2:1"); await tick(5);
    assert(F.sampleCoarser(8, 10, 20) === null, "one end of the blend is not enough");
    P.release((k) => k.startsWith("2:")); await tick(5);
    const c = F.sampleCoarser(8, 10, 20);
    assert(F.sample(8, 10, 20) === null && c, "the preview should stand in");
    assert(c.dlat === 8 && !c.failed, `spacing ${c.dlat}, failed ${c.failed}`);
    assert(Math.abs(c.uv[0] - (1 + 1 / 3) * 0.1) < 1e-6, `blend of steps 1 and 2 at 8 h: ${c.uv[0]}`);
    F.cpu.get("2:1").fill(-32768);
    assert(F.sampleCoarser(8, 10, 20) === null, "a missing coarse mean is not evidence of land");
    assert(Number.isNaN(F.sampleResident(8, 10, 20)[0]), "a level that is here but empty there is not 'still loading'");
    F.dispose();
    const Q = new FakeProvider(); Q.fail = (k) => (k === "1:1" ? Object.assign(new Error("checksum mismatch"), { transient: false }) : null);
    const E = field(ctx(), Q);
    E.update(8); await until(() => E.sampleCoarser(8, 10, 20)?.failed, "a lost native slice should be reported");
    E.dispose();
  });

  test("stream: playback that outruns the network aims for a coarser level", () => {
    const F = field(ctx(), new FakeProvider());
    F.rate = 1e9; assert(F.target(true, 24).factor === 1, "fast network");
    F.rate = 20000; assert(F.target(true, 24).factor === 2, "slow network"); assert(F.target(false, 0).factor === 1, "paused");
    F.dispose();
  });
}
