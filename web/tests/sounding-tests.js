// The sounding line and what it brings: layers, the shaped Earth, dye, cuts, journeys, gestures.
import { createContext, program, floatTexture, framebuffer } from "../src/gl.js";
import { validateLayers, samplePair, Layers, loadQuakes } from "../src/layers.js";
import { decodeChunk } from "../src/chunk.js";
import { Earth, EARTH_SOURCES } from "../src/earth.js";
import { STOPS, LAST, lookAt, credit, waterLevel, indexOf, DRY } from "../src/stops.js";
import { draining, settle, glide, SoundingLine } from "../src/line.js";
import { Dye, disc, patch, DYE_SOURCES } from "../src/dye.js";
import { cutFrame, alongCut, cutProfile, quakesNear, reachDown, onWall, CUT_SOURCES, CUT_KM } from "../src/cut.js";
import { validateJourney, loadJourney, Journey } from "../src/journey.js";
import { setEarth } from "../src/projection-view.js";
import { HEADER, COMMON, EARTH_SHAPE, QUAD_VS, LINE_VS, LINE_FS, TRAIL_VS, TRAIL_FS, define } from "../src/shaders.js";
import { latLonToXyz, xyzToLatLon, angleBetween, offset, arc, circle, EARTH_RADIUS_M } from "../src/geo.js";
import { distanceKm } from "../src/release.js";
import { StreamedField } from "../src/stream.js";
import { Camera } from "../src/camera.js";

const TALL = { hills: 100000, seafloor: 12, level: 12000 };
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

export function registerSoundingTests(test, { fx, assert, close }) {
  const F = fx.layers;
  // Layers from the fixture's files, through the real checks, without a network.
  function layers(gl, coarse = false) {
    const pool = { load: (url, meta, nlat, nlon) => decodeChunk(bytes(F.files[meta.file]), meta, nlat, nlon) };
    const l = new Layers(gl, pool, { coarse });
    l._index = Promise.resolve(validateLayers(F.index)); l.entries = F.index.layers;
    return l;
  }

  test("layers: the browser accepts and rejects the same indexes as pelagos.layers", () => {
    validateLayers(F.index);
    const wrong = F.cases.filter((c) => throws(() => validateLayers(c.index)) === c.ok).map((c) => c.label);
    assert(!wrong.length, `disagrees on ${wrong.join("; ")}`);
    return `${F.cases.length} cases`;
  });

  test("layers: files decode to the values written; coarse first, fine after; gaps are gaps", async () => {
    const gl = createContext(document.createElement("canvas")), l = layers(gl);
    await l.load("ground");
    const it = l.get("ground"), g = it.grid;
    assert(g.dlat === F.index.layers[0].levels.find((v) => v.factor === 1).grid.dlat, "the fine level should replace the coarse one");
    F.ground_row_20.forEach((row, ch) => row.forEach((want, c) => {
      const got = samplePair(it.d, g, it.scales, g.lat0 + 20 * g.dlat, g.lon0 + c * g.dlon);
      if (want === null) assert(got === null, `column ${c}: a gap was filled`); else close(got[ch], want, 1e-9, `channel ${ch} column ${c}`);
    }));
    const c = layers(gl, true); await c.load("ground");
    assert(c.get("ground").grid.dlat > g.dlat, "phones should stay on the coarse level");
    const d = new Int16Array([10, 1, -32768, 0, 20, 2, -32768, 0]), G = { lat0: 0, dlat: 1, nlat: 2, lon0: 0, dlon: 180, nlon: 2 };
    assert(samplePair(d, G, [1, 1], 0, 135) === null && Math.abs(samplePair(d, G, [1, 1], 0.5, 45)[0] - 15) < 1e-9, "mostly missing cells have no value, others the mean of what is there");
  });

  test("layers: a damaged file is refused and may be asked for again", async () => {
    const gl = createContext(document.createElement("canvas")), l = layers(gl), load = l.pool.load;
    l.pool.load = (u, meta, a, b) => { const raw = bytes(F.files[meta.file]); raw[raw.length >> 1] ^= 1; return decodeChunk(raw, meta, a, b); };
    let failed = false;
    try { await l.load("height"); } catch { failed = true; }
    assert(failed && l.errors.has("height") && !l.get("height"), "damaged data was accepted");
    l.pool.load = load;
    await l.load("height");
    assert(l.get("height") && !l.errors.has("height"), "a second try should work");
  });

  test("layers: the published index, earthquakes and journey are valid", async () => {
    const ix = validateLayers(await (await fetch("../data/layers/index.json")).json());
    for (const s of STOPS) for (const n of s.needs) assert(ix.layers.some((l) => l.name === n), `${s.id} needs ${n}`);
    const stats = Object.fromEntries(ix.layers.map((l) => [l.name, l.stats]));
    for (const s of STOPS) { const t = [s.text(stats, { hold: "Hold", tap: "Tap" })].flat().join(""); assert(!/undefined|NaN/.test(t), `${s.id}: ${t}`); }
    const qk = await loadQuakes("../data/layers/quakes.json"), j = await loadJourney("descent", "../data/journeys");
    return `${qk.events.length} earthquakes, ${j.steps.length} steps`;
  });

  // ------------------------------------------------------------------ the shaped Earth
  test("earth, cut, dye and the shaped lines and trails compile and link", () => {
    const gl = createContext(document.createElement("canvas")), S = (s) => define(s, "SHAPED");
    for (const [v, f] of [EARTH_SOURCES, ...CUT_SOURCES, DYE_SOURCES, [S(DYE_SOURCES[0]), DYE_SOURCES[1]], [S(LINE_VS), LINE_FS], [S(TRAIL_VS), TRAIL_FS]]) program(gl, v, f);
  });

  test("earth: the CPU raises a place as far as the shader does, so marks sit on the surface", async () => {
    const N = 48, c = document.createElement("canvas"), gl = createContext(c), L = layers(gl);
    await Promise.all([L.load("ground"), L.load("height")]);
    const earth = Object.assign(Object.create(Earth.prototype), { gl, layers: L });
    const fs = define(HEADER + COMMON + EARTH_SHAPE + `
      uniform float uN; out vec4 o;
      void main() { vec2 q = gl_FragCoord.xy / uN; vec2 ll = radians(vec2(q.y * 170.0 - 85.0, q.x * 360.0 - 180.0));
        o = vec4(lift(vec3(cos(ll.x) * cos(ll.y), sin(ll.x), -cos(ll.x) * sin(ll.y))), 0.0, 0.0, 1.0); }`, "SHAPED");
    const { p, u } = program(gl, QUAD_VS, fs), tex = floatTexture(gl, N, N), fb = framebuffer(gl, tex), vao = gl.createVertexArray(), px = new Float32Array(4 * N * N);
    let worst = 0;
    for (const s of [indexOf("hills"), indexOf("hills") + 0.03, indexOf("hills") + 0.3, indexOf("seafloor"), LAST]) {
      const look = lookAt(s, TALL), shape = earth.shape(look);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, N, N); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      gl.useProgram(p); setEarth(gl, u, { earth: shape }); gl.uniform1f(u.uN, N);
      gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, N, N, gl.RGBA, gl.FLOAT, px);
      let top = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const lat = ((y + 0.5) / N) * 170 - 85, lon = ((x + 0.5) / N) * 360 - 180;
        const h = look.disp[2] ? L.sample("height", lat, lon) : 1, g = L.sample("ground", lat, lon);
        if (!h || !g) continue;      // at the edge of the data the shader goes further than the numbers
        const want = earth.lift(lat, lon, shape); top = Math.max(top, Math.abs(want));
        worst = Math.max(worst, Math.abs(px[4 * (y * N + x)] - want));
      }
      assert(top > 1e-4, `nothing is raised at ${s}`);
    }
    assert(gl.getError() === 0, "GL error");
    assert(worst < 2e-5, `worst difference ${worst} globe radii`);
    return `${(worst * EARTH_RADIUS_M / 1000).toFixed(3)} km at the drawn scale`;
  });

  test("earth: the dry share grows from nothing to everything as the water falls", async () => {
    const gl = createContext(document.createElement("canvas")), L = layers(gl); await L.load("ground");
    const earth = Object.assign(Object.create(Earth.prototype), { gl, layers: L });
    let last = -1;
    for (let z = 0; z >= DRY; z -= 100) { const d = earth.dry(z); assert(d >= last && d >= 0 && d <= 1, `${z} m: ${d} after ${last}`); last = d; }
    assert(earth.dry(0) === 0 && last > 0.9999, `${earth.dry(0)} at the surface, ${last} at the bottom`);
  });

  // ------------------------------------------------------------------ the line
  test("line: every picture follows from the one before, and the stops show what they name", () => {
    let was = null, jump = 0;
    for (let k = 0; k <= 6000; k++) {
      const s = k / 1000, l = lookAt(s, TALL), v = [...Object.values(l.weights), l.wind, l.ocean, ...l.disp.map((d, i) => (d * EARTH_RADIUS_M) / [TALL.seafloor, TALL.level, TALL.hills][i])];
      assert(v.every((x) => Number.isFinite(x) && x >= -1e-9), `s=${s}`);
      // past the hills and the seafloor one picture is fully hidden by the next, which may change at once
      if (was && Math.abs(s - 5) > 0.002) jump = Math.max(jump, ...v.map((x, i) => Math.abs(x - was[i])));
      was = v;
    }
    assert(jump < 0.06, `a jump of ${jump} within a thousandth of a step`);
    const full = { touch: "touch", parting: "parting", hills: "hills", seafloor: "floor", level: "level" };
    for (const [id, w] of Object.entries(full)) assert(lookAt(indexOf(id), TALL).weights[w] === 1, id);
    assert(!lookAt(0, TALL).body && !lookAt(2, TALL).body, "wind and currents use the plain globe");
  });

  test("line: the source named is the source drawn, at every position", () => {
    const have = { wind: ["M wind"], ocean: "O", month: "January 2022" }, at = (s, more) => credit(lookAt(s, TALL), { ...have, ...more });
    const say = (s, more) => at(s, more).flat().join(" · ");
    for (let k = 0; k <= 600; k++) {
      const s = k / 100, l = lookAt(s, TALL), t = say(s);
      assert(at(s)[0].length > 0, `nothing named at ${s}`);
      assert(t.includes("M wind") === l.wind > 0.02 && t.includes("O currents") === l.ocean > 0.02, `${s}: ${t}`);
      assert(t.includes("SRTM15+") === (s > 4.01 && s < 5.9) || Math.abs(s - 4) < 0.02 || Math.abs(s - 5.9) < 0.1, `${s}: ${t}`);
      assert(t.includes("not live"), `${s}: ${t}`);
    }
    assert(!say(indexOf("seafloor")).includes("2022") && !say(LAST).includes("2022"), "a map has no month");
    assert(say(LAST).includes("EGM2008") && !say(LAST).includes("SRTM15+"), say(LAST));
    assert(say(2, { cut: true, quakes: "November 2026" }).includes("SRTM15+") && say(2, { cut: true, quakes: "November 2026" }).includes("USGS earthquakes, November 2026"), "cut");
    assert(at(0, { live: true })[1] === "live" && at(1, { live: true })[1] !== "live", "only a live wind alone is live");
    assert(credit({ ...lookAt(2, TALL), weights: {} }, { wind: [], ocean: null, month: "" }).flat().join("") === "", "nothing loaded, nothing claimed");
  });

  test("line: the lead is the water level between the hills and the seafloor, and stays where it is left", () => {
    const h = indexOf("hills");
    assert(waterLevel(h) === 0 && waterLevel(h + 1) === DRY && waterLevel(0) === 0, "full above, dry below");
    let last = 1;
    for (let f = 0; f <= 1; f += 0.01) { const z = waterLevel(h + f); assert(z < last, "must fall"); last = z; }
    assert(settle(h + 0.5) === h + 0.5 && settle(1.4) === 1 && settle(h + 0.001) === h && settle(h + 0.99) === h + 1, "where it comes to rest");
    for (const [a, b] of [[2, 5], [6, 0], [4, 4.06]]) {
      let s = a, n = 0;
      while (s !== b && n++ < 2000) { const q = glide(s, b, 1 / 60); assert(Math.abs(q - b) <= Math.abs(s - b) && Math.abs(q - s) < 0.05, "towards the goal, without leaps"); s = q; }
      assert(s === b && n < 900, `from ${a} to ${b} in ${n} frames`);
    }
  });

  test("line: keys and dragging move it, and a screen reader hears the water level", () => {
    const box = document.createElement("nav"); box.style.cssText = "position:fixed;left:0;top:0;width:10px;height:600px;opacity:0"; document.body.append(box);
    try {
      const seen = [], line = new SoundingLine(box, { s: 2, onReach: (i) => seen.push(i), still: true }), press = (key, shiftKey = false) => { line.key({ key, shiftKey }); line.update(0.1); };
      press("ArrowDown"); press("ArrowDown"); assert(line.s === 4 && seen.join() === "3,4", `at ${line.s}, reached ${seen}`);
      press("ArrowDown", true); assert(draining(line.s) && /−\d+ m/.test(line.lead.getAttribute("aria-valuetext")), line.lead.getAttribute("aria-valuetext"));
      press("ArrowUp"); assert(line.s === 4, "up to the stop above"); press("End"); assert(line.s === 6, "end"); press("Home"); assert(line.s === 0, "home");
      const ev = (t, y) => line.lead.dispatchEvent(new PointerEvent(t, { pointerId: 1, clientX: 5, clientY: y, bubbles: true }));
      ev("pointerdown", 0); ev("pointermove", 450); line.update(0.1); assert(line.s === 4.5, `dragged to ${line.s}`); ev("pointerup", 450); line.update(0.1);
      assert(line.s === 4.5, "a water level stays"); ev("pointerdown", 450); ev("pointermove", 260); ev("pointerup", 260); line.update(0.1); assert(line.s === 3, "elsewhere it settles");
    } finally { box.remove(); }
  });

  // ------------------------------------------------------------------ places
  test("places: offset, arc and circle agree with distances on the sphere", () => {
    for (const [la, lo] of [[0, 0], [52, -30], [-70, 179.9], [89, 10]]) {
      for (const [x, y] of [[300, 0], [0, -1200], [-800, 500]]) close(distanceKm(la, lo, ...offset(la, lo, x, y)), Math.hypot(x, y), 1e-3, `offset from ${la},${lo}`);
      const c = circle(la, lo, 250); for (let i = 0; i < c.length; i += 2) close(distanceKm(la, lo, c[i], c[i + 1]), 250, 0.2, "circle");
    }
    assert(offset(0, 0, 100, 0)[1] > 0 && offset(0, 0, 0, 100)[0] > 0, "x is east, y is north");
    const p = [40, 170], q = [-10, -120], a = arc(p, q, 50); let len = 0;
    for (let i = 2; i < a.length; i += 2) len += distanceKm(a[i - 2], a[i - 1], a[i], a[i + 1]);
    close(len, (angleBetween(p, q) * EARTH_RADIUS_M) / 1000, 0.5, "length of the arc");
  });

  // ------------------------------------------------------------------ dye
  const uniform = (uv) => {           // a steady field everywhere the same, in degrees-friendly units
    const g = { lat0: -80, dlat: 2, nlat: 81, lon0: 0, dlon: 2, nlon: 180 }, d = new Int16Array(2 * 81 * 180);
    for (let r = 0; r < 81; r++) for (let c = 0; c < 180; c++) { const i = 2 * (r * 180 + c), w = uv(g.lat0 + r * g.dlat, g.lon0 + c * g.dlon); d[i] = w ? Math.round(w[0] * 1000) : -32768; d[i + 1] = w ? Math.round(w[1] * 1000) : -32768; }
    return new StreamedField(createContext(document.createElement("canvas")), { provider: { load: async () => d }, entry: { scale: 0.001, offset: 0, missing: -32768 }, grid: g, levels: [{ factor: 1, grid: g }], times: [0, 24, 48], cpuBudget: 1e9 });
  };

  test("dye: a fresh patch is as wide as it was poured, anywhere", () => {
    for (const [la, lo, km] of [[0, 0, 80], [60, 179.95, 30], [-75, 20, 300]]) {
      const d = disc(la, lo, km, 2000), p = new Float32Array(d.flatMap(([a, b]) => latLonToXyz(a, b))), s = patch(p);
      close(s.long / (2 * km), 1, 0.02, "long"); close(s.wide / (2 * km), 1, 0.02, "wide"); assert(distanceKm(la, lo, ...s.at) < 0.03 * km, "centre");
      assert(d.every(([a, b]) => distanceKm(la, lo, a, b) <= km * 1.0001), "inside the circle");
    }
    assert(patch(new Float32Array(30)) === null, "nothing left has no size");
  });

  test("dye: an even current carries it without changing it, shear draws it out, land ends it", async () => {
    const gl = createContext(document.createElement("canvas")), dye = new Dye(gl, { n: 300 });
    let run = await dye.pour({ field: uniform(() => [1, 0]), lat: 0, lon: 30, km: 100, t0: 0, hours: 24 });
    let s = dye.stats(24);
    assert(!run.error && run.done === 24, `${run.error}`); close(s.moved, 86.4, 0.5, "1 m/s for a day"); close(s.long / s.wide, 1, 0.05, "still round"); assert(s.at[1] > 30, "east");
    await dye.pour({ field: uniform((la) => [la * 0.5, 0]), lat: 0, lon: 30, km: 100, t0: 0, hours: 24 });
    s = dye.stats(24); assert(s.long / s.wide > 1.2, `shear: ${s.long} by ${s.wide}`);
    const a = dye.stats(6.5), b = dye.stats(7); assert(a.hours === 6.5 && a.long < b.long, "between two hours it is between their shapes");
    run = await dye.pour({ field: uniform(() => null), lat: 0, lon: 30, km: 100, t0: 0, hours: 5 });
    assert(run.error === "land" && dye.stats(1) === null, "on land there is nothing");
    const first = dye.pour({ field: uniform(() => [1, 0]), lat: 0, lon: 0, km: 50, t0: 0, hours: 48 }); dye.clear(); await first;
    assert(dye.run === null, "washed away while still being computed");
  });

  // ------------------------------------------------------------------ the cut
  test("cut: runs through both places, west on the left, and refuses what it cannot show", () => {
    for (const [p, q] of [[[39.5, -73.5], [27, -20]], [[-21, -165], [-19, 170]], [[60, 10], [10, 10]], [[0, 179], [0, -170]]]) {
      const f = cutFrame(p, q), ends = [-f.half, f.half].map((x) => xyzToLatLon(...alongCut(f, x)));
      for (const e of [p, q]) assert(Math.min(...ends.map((x) => distanceKm(...x, ...e))) < 0.01, `misses ${e}`);
      close(f.km, distanceKm(...p, ...q), 0.01, "length");
      const dlon = ((ends[1][1] - ends[0][1] + 540) % 360) - 180; assert(Math.abs(dlon) < 1e-6 ? ends[1][0] > ends[0][0] : dlon > 0, "west, or south, is on the left");
      const g = cutFrame(q, p); assert(g.t.every((v, i) => Math.abs(v - f.t[i]) < 1e-9), "the same cut from either end");
      for (const v of [f.m, f.t, f.s]) close(Math.hypot(...v), 1, 1e-12, "unit"); close(f.m[0] * f.t[0] + f.m[1] * f.t[1] + f.m[2] * f.t[2], 0, 1e-12, "square");
    }
    assert(cutFrame([0, 0], [0, 1]) === null && cutFrame([0, 0], [0, 0]) === null && cutFrame([10, 0], [-10, 180]) === null, "too short, or no single way");
    assert(cutFrame([0, -80], [0, 80]).km <= CUT_KM[1] + 1e-6, "never longer than it can be drawn");
  });

  test("cut: the profile reads the ground under it; earthquakes near it are at their place and depth", () => {
    const f = cutFrame([0, 0], [0, 40]), prof = cutProfile(f, (la, lo) => ({ ground: lo }), 201);
    prof.forEach((p, i) => { close(p.ground, i * 0.2, 1e-9, "east along the equator"); close(p.km, (i / 200) * f.km, 1e-9, "distance"); });
    const short = cutFrame([-22, -178], [-20, -168]), deepest = [[0, 494, 5]], g = reachDown(short, deepest);
    assert(onWall(short, deepest).length === 0 && onWall(g, deepest).length === 1, "the wall reaches down to its earthquakes");
    assert(reachDown(short, []).depth === short.depth && reachDown(short, [[0, 10, 5]]).depth === short.depth, "and is as before without deep ones");
    const tiny = cutFrame([0, 0], [0, 3]); assert(reachDown(tiny, [[0, 600, 5]]).depth <= 1.4 * tiny.half + 1e-12, "but never becomes a shaft");
    const q = quakesNear(f, [[0, 10, 300, 6], [1.5, 20, 50, 5], [2.5, 20, 10, 5], [0, 50, 10, 5], [0, -170, 10, 5]]);
    assert(q.length === 2 && q[0][1] === 300 && q[1][2] === 5, `${JSON.stringify(q)}`); close(q[0][0], (-10 * Math.PI) / 180, 1e-9, "where along it"); close(q[1][0], 0, 1e-9, "the middle");
  });

  // ------------------------------------------------------------------ journeys
  test("journeys: only what a visitor could do, nothing else", async () => {
    const good = await loadJourney("descent", "../data/journeys"), copy = () => JSON.parse(JSON.stringify(good));
    const bad = {
      "an unknown key": (d) => (d.steps[0].html = "<b>"), "a script": (d) => (d.onload = "x"), "no title": (d) => delete d.steps[1].title, "an unknown stop": (d) => (d.steps[0].stop = "core"),
      "a place off the Earth": (d) => (d.steps[0].look = [91, 0, 2]), "inside the Earth": (d) => (d.steps[0].look = [0, 0, 0.5]), "a number as text": (d) => (d.steps[0].look = ["0", 0, 2]),
      "too much dye": (d) => (d.steps[2].pour.km = 5000), "a cut too short": (d) => (d.steps[6].cut = [[0, 0], [0, 1]]), "a bad time": (d) => (d.steps[0].t = "yesterday"), "a scale without a cut": (d) => (d.steps[0].scale = "true"),
      "two depths": (d) => (d.steps[0].line = 2), "no sources": (d) => (d.sources = []), "a long speech": (d) => (d.steps[0].say = "x".repeat(601)), "too many steps": (d) => (d.steps = Array(25).fill(d.steps[0])),
      "an inherited name": (d) => (d.steps[0].constructor = 1),
    };
    for (const [what, edit] of Object.entries(bad)) { const d = copy(); edit(d); assert(throws(() => validateJourney(d)), `accepted ${what}`); }
    let refused = false; try { await loadJourney("../layers/index"); } catch { refused = true; } assert(refused, "left its folder");
  });

  test("journeys: going on and back, each step finds the stage it needs", async () => {
    const log = [], g = Object.fromEntries(["line", "look", "time", "pour", "cut", "scale", "clear", "say"].map((k) => [k, (...a) => { log.push(k + (k === "scale" || k === "line" ? a[0] : "")); }]));
    const j = new Journey(await loadJourney("descent", "../data/journeys"), g), n = j.doc.steps.length, go = async (i) => { log.length = 0; await j.go(i); return log.join(); };
    for (let i = 0; i < n - 1; i++) assert((await go(i)).startsWith("clear"), `step ${i} starts clean`);
    assert((await go(n - 1)).includes("scaletrue") && !log.includes("cut") && !log.includes("clear"), `the last step only changes the scale: ${log}`);
    assert((await go(n - 2)).includes("cut"), "back: the cut again"); await go(0);
    assert((await go(n - 1)).includes("cut") && log.indexOf("cut") < log.indexOf("scaletrue"), "arriving from elsewhere it opens the cut first"); assert(j.last, "last");
  });

  // ------------------------------------------------------------------ hands
  test("hands: tap asks, holding still pours, moving turns, a second finger calls it off", async () => {
    const W = 400, H = 600, c = document.createElement("canvas"); c.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px;opacity:0`; document.body.append(c);
    try {
      const cam = new Camera(c), log = [], ev = (t, id, x, y) => c.dispatchEvent(new PointerEvent(t, { pointerId: id, pointerType: "touch", clientX: x, clientY: y, bubbles: true })), rest = () => new Promise((ok) => setTimeout(ok, 480));
      cam.autoRotate = false;
      cam.onTap = () => log.push("tap"); cam.onHold = () => { log.push("hold"); return { move: () => log.push("move"), end: (x, y, off) => log.push(off ? "off" : "end") }; };
      ev("pointerdown", 1, 200, 300); ev("pointerup", 1, 200, 300); assert(log.join() === "tap", `tap: ${log}`); log.length = 0;
      const lon = cam.lon; ev("pointerdown", 1, 200, 300); await rest(); ev("pointermove", 1, 230, 310); assert(cam.lon === lon, "the globe moved while pouring"); ev("pointerup", 1, 230, 310); assert(log.join() === "hold,move,end", `hold: ${log}`); log.length = 0;
      ev("pointerdown", 1, 200, 300); for (let k = 1; k < 8; k++) ev("pointermove", 1, 200 + 8 * k, 300); await rest(); ev("pointerup", 1, 256, 300); assert(!log.length && cam.lon !== lon, `turning: ${log}`); log.length = 0;
      ev("pointerdown", 1, 200, 300); await rest(); ev("pointerdown", 2, 100, 200); ev("pointerup", 2, 100, 200); ev("pointerup", 1, 200, 300); assert(log.join() === "hold,off", `second finger: ${log}`); log.length = 0;
      cam.onPress = () => ({ move: () => log.push("pull"), end: () => log.push("cut") }); ev("pointerdown", 1, 200, 300); ev("pointermove", 1, 260, 300); ev("pointerup", 1, 260, 300); assert(log.join() === "pull,cut", `press: ${log}`);
    } finally { c.remove(); }
  });

  test("hands: on a raised surface the place picked is the place drawn", () => {
    const c = document.createElement("canvas"); c.style.cssText = "position:fixed;left:0;top:0;width:600px;height:500px;opacity:0"; document.body.append(c);
    try {
      const cam = new Camera(c); Object.assign(cam, { lat: 20, lon: 60, dist: 2.4, autoRotate: false });
      const lift = (la, lo) => 0.05 * Math.sin(la / 9) * Math.cos(lo / 11), m = cam.matrices(600 / 500);
      let worst = 0;
      for (const [la, lo] of [[20, 60], [35, 75], [0, 45], [40, 40], [-5, 70]]) {
        const p = cam.locate(la, lo, m, 1 + lift(la, lo)), got = cam.pick(p[0], p[1], m.inv, m.eye, lift);
        worst = Math.max(worst, distanceKm(la, lo, ...got));
      }
      assert(worst < 25, `${worst} km off`);
      return `${worst.toFixed(1)} km at worst with a surface raised by 320 km`;
    } finally { c.remove(); }
  });
}
