// The engine under every Pelagos page: data, the clock, the scene and its transitions, instruments
// and what a hand on the globe does. It knows nothing of the page around it. A page listens to
// events, sets scenes and says how much of the screen the globe may have (docs/architecture.md).
import { createContext, rgbaTexture, program, bindTex } from "./gl.js";
import { HEADER, QUAD_VS } from "./shaders.js";
import { Globe, loadBasemap } from "./globe.js";
import { ParticleLayer } from "./particles.js";
import { Camera, FOV } from "./camera.js";
import { CENTRE } from "./projection.js";
import { RAMPS, EARTH_RAMPS, rampTexels } from "./colormap.js";
import { openArtifact, pickArtifacts, hoursOf } from "./artifacts.js";
import { DecodePool } from "./decode-pool.js";
import { timeWeights } from "./sample.js";
import { windFromDeg, currentTowardDeg, arc, circle, offset, angleBetween, EARTH_RADIUS_M } from "./geo.js";
import { Ink } from "./ink.js";
import { Tilt } from "./tilt.js";
import { SURFACES, SHAPES, VIEWS, TRAILS, DRAINED, makeScene, sameScene, sceneLook, easeLook, layersOf, needsOcean, clockOf, creditScene, viewOf } from "./scene.js";
import { lookAt, n0, indexOf, waterLevel } from "./stops.js";
import { SoundingLine, draining } from "./line.js";

const H = 3.6e6, MB = 1024 * 1024, DYE_HOURS = 72, R_KM = EARTH_RADIUS_M / 1000, STILL = "2022-01-05T12:00:00Z";
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lazy = (load) => { let p = null; return () => (p ||= load().catch((e) => { p = null; throw e; })); };
// Parts fetched when first needed.
export const PARTS = {
  earth: lazy(() => import("./earth.js")), layers: lazy(() => import("./layers.js")), coverage: lazy(() => import("./coverage.js")), dye: lazy(() => import("./dye.js")),
  cut: lazy(() => import("./cut.js")), lab: lazy(() => import("./lab.js")), coast: lazy(() => import("./coast.js")), afloat: lazy(() => import("./afloat.js")),
};
const ROSE = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
export const rose = (deg) => ROSE[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
export const fmtTime = (h) => new Date(h * H).toISOString().slice(0, 16).replace("T", " ") + " UTC";

// canvas: the globe. inkCanvas: the same size, above it. status(text, isError): while loading.
export async function createCore({ canvas, inkCanvas, status = () => {} }) {
  const listeners = new Map();
  const on = (name, f) => { if (!listeners.has(name)) listeners.set(name, []); listeners.get(name).push(f); };
  const emit = (name, ...a) => { for (const f of listeners.get(name) || []) f(...a); };

  const gl = createContext(canvas);
  let lost = false;
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; canvas.style.setProperty("visibility", "hidden"); status("The browser reset the graphics.\nThe sea is coming back.", true); });
  // It comes back by itself, but only once in a row: where the graphics fail again at once, a page that reloads for ever would be worse than one that says so.
  canvas.addEventListener("webglcontextrestored", () => { if (history.state?.again && performance.now() < 60000) { status("The browser reset the graphics again.\nReload the page to continue, or close other programs first.", true); return; } history.replaceState({ ...history.state, again: 1 }, ""); location.reload(); });      // a browser may paint the dead canvas white
  status("loading basemap");
  const [basemap, cat] = await Promise.all([loadBasemap("assets/basemap.bin"), fetch("artifacts/index.json").then((r) => (r.ok ? r.json() : { artifacts: [] })).catch(() => ({ artifacts: [] }))]);
  const mobile = Math.min(innerWidth, innerHeight) < 600, touch = matchMedia("(pointer: coarse)").matches, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const globe = new Globe(gl, basemap, { int16: true, landSize: mobile ? [2048, 1024] : [4096, 2048] });
  const ramps = Object.fromEntries(Object.entries(RAMPS).map(([k, v]) => [k, rgbaTexture(gl, rampTexels(v))]));

  // ------------------------------------------------------------------ data
  const pick = pickArtifacts(cat), pool = new DecodePool(), errors = new Map();
  const wrong = (what, msg) => { errors.set(what, msg); emit("trouble"); };
  const onError = (f, e, info) => { console.warn(`${f.name}.${f.role} step ${info.step} (1/${info.factor}):`, e.message); if (info.fatal) wrong(`${f.name}.${f.role}`, `some steps failed to load (${e.message})`); };
  // One unreadable artifact must not take the other down with it.
  const open = (item, budget) => openArtifact(gl, item, pool, budget, { onError, onStatus: status }).catch((e) => { console.warn(`${item.id}:`, e.message); errors.set(item.id, `could not be opened (${e.message})`); return null; });
  const [W, O] = await Promise.all([
    pick.wind ? open(pick.wind, { cpuBudget: 12 * MB, gpuBudget: 2 * MB }) : null,
    pick.ocean ? open(pick.ocean, mobile ? { cpuBudget: 14 * MB, gpuBudget: 8 * MB, displayFactor: 2 } : { cpuBudget: 30 * MB, gpuBudget: 18 * MB }) : null,
  ]);
  const src = {};
  if (W) { src.pred = W.sources["wind10m.prediction"]; if (W.sources["wind10m.reference"]) src.ref = W.sources["wind10m.reference"]; }
  if (O) src.ocean = O.sources["current_surface.external"];
  const primary = src.pred || src.ocean, t0 = primary ? primary.times[0] : 0, t1 = primary ? primary.times.at(-1) : 0;

  const windOpts = { side: mobile ? 112 : 176, trail: 10, radius: 1.0045, dt: 1500, lifetime: 70, drop: 0.004, int16: true, speedMax: TRAILS.wind.max, ramp: ramps.wind, floor: TRAILS.wind.floor, seed: 1.7 };
  const windLayer = new ParticleLayer(gl, windOpts);
  let refLayer = null;        // second wind layer, made when forecast and reference are first compared
  const oceanLayer = new ParticleLayer(gl, { side: mobile ? 128 : 240, trail: 16, radius: 1.0015, dt: 26000, lifetime: 110, drop: 0.003, int16: true, speedMax: TRAILS.current.max, ramp: ramps.current, floor: TRAILS.current.floor, gamma: TRAILS.current.gamma, seed: 9.3 });
  let layers = null, earth = null, coverage = null, dye = null, cut = null, lab = null, quakes = null;

  // ------------------------------------------------------------------ state
  const S = {
    t: t0, playing: t1 > t0, speed: 6, loop: null, scene: makeScene({ current: true }), windSrc: "pred",
    tall: { hills: SHAPES.hills.tall[0], floor: SHAPES.floor.tall[0], level: SHAPES.level.tall[0] },      // times too tall
    picked: null, hover: null, trail: 1, turn: true, reading: false, story: null, flood: null,      // trail: how strongly moving particles show; reading: the page keeps asking for values;
                                                                                              // story {begin, hours}: every dye begins then and is followed so long; flood: metres the sea stands at on the shape of the floor, also above today's, whatever the scene says
  };
  const cam = new Camera(canvas); cam.smooth = !still;
  let look = sceneLook(S.scene, S.tall), mats = null, jumped = false, guest = null, sound = null;
  const ink = new Ink(inkCanvas, (lat, lon) => locate(lat, lon));

  async function loadLayers(names) {
    if (!names.length) return;
    try {
      const L = await PARTS.layers();
      layers ||= new L.Layers(gl, pool, { coarse: mobile });
      await Promise.allSettled(names.map((n) => layers.load(n)));
    } catch (e) { console.warn(e.message); errors.set("the layers", e.message); }
    emit("trouble"); emit("loaded");
  }
  async function loadEarth() {
    try {
      const [L, E] = await Promise.all([PARTS.layers(), PARTS.earth()]);
      layers ||= new L.Layers(gl, pool, { coarse: mobile });
      earth ||= new E.Earth(gl, globe, layers, { fine: !mobile });
    } catch (e) { console.warn(e.message); wrong("the shaped Earth", e.message); }
  }
  // Code and layers of a scene. Safe to call often; failures are named, not thrown.
  async function prepare(scene) {
    const names = layersOf(scene), body = names.length > 0;
    if (needsOcean(scene) && src.ocean) {
      names.push("coverage");
      PARTS.coverage().then((C) => (coverage ||= new C.Coverage(gl, globe))).catch((e) => console.warn(e.message));
    }
    await Promise.all([body ? loadEarth() : null, loadLayers(names)]);
    if (clockOf(S.scene) === "window") clock();
  }

  // ------------------------------------------------------------------ the scene
  // part: what changes. fresh: everything else is put away.
  function setScene(part, { fresh = false } = {}) {
    const next = makeScene({ ...(fresh ? {} : S.scene), ...part });
    // A colour of the floor on the shape of the floor is hidden under the sea: take the water out.
    if (next.shape === "floor" && !("sea" in part) && S.scene.shape !== "floor" && next.surface === "floor") next.sea = DRAINED;
    if (sameScene(next, S.scene)) return;
    if (sound && !sound.leading) endSound();
    S.scene = next;
    if (dye?.run && inkFor(dye.run.lat, dye.run.lon) !== dye.run.ink) washDye();
    if (lab?.active && !(next.wind || next.current)) lab.close();
    if (cam.map && (next.shape !== "ball" || SURFACES[next.surface].weight)) setMap(false);
    clock(); prepare(next); emit("scene", next);
  }
  function setView(id, { fly = true } = {}) {
    const v = viewOf(id); if (!v) return;
    if (cut?.active) closeCut();
    setScene(v.scene, { fresh: true });
    if (tilt) untilt();
    if (fly && v.at) flyTo(...v.at); else if (fly && fitted && cam.dist < 0.7 * fitted) home();       // a whole-Earth view is seen whole
    emit("view", v);
  }
  // The clock belongs to the scene: it runs, repeats the days a layer was computed over, or stands
  // at the moment a layer shows. Coming back, it goes on where it was.
  const saved = { t: t0, playing: t1 > t0, mode: "play" };
  function clock() {
    const mode = clockOf(S.scene);
    if (mode === saved.mode && mode !== "window") return;
    if (saved.mode === "play") Object.assign(saved, { t: S.t, playing: S.playing });
    if (mode === "play") { S.loop = null; S.t = saved.t; setPlaying(saved.playing); }
    else if (mode === "window") {
      const win = layers?.entries?.find((l) => l.name === "stretch")?.valid.map(hoursOf);
      if (win?.length !== 2 || !src.ocean?.covers(win[0]) || (S.loop && S.loop[0] === win[0])) return;
      S.loop = win; S.t = clamp(S.t, ...win); setPlaying(true);
    } else { S.loop = null; setPlaying(false); if (mode === "still" && src.ocean?.covers(hoursOf(STILL))) S.t = hoursOf(STILL); }
    saved.mode = mode; jumped = true;
  }
  const span = () => S.loop || [t0, t1];
  const timed = () => (["play", "window"].includes(clockOf(S.scene)) || !!lab?.active) && !cut?.active;
  function setPlaying(p) { S.playing = p && t1 > t0; emit("play", S.playing); }
  const go = (t) => { S.t = clamp(t, ...span()); setPlaying(false); jumped = true; };
  function setWind(k) {
    if (k !== "pred" && !src.ref) return;
    S.windSrc = k;
    if (k === "both") { refLayer ||= new ParticleLayer(gl, windOpts); windLayer.reset(); refLayer.reset(); }
    jumped = true; emit("scene", S.scene);
  }

  // ------------------------------------------------------------------ the sounding line, as an instrument
  // While it hangs, its height is the picture. Put away, the picture stays and is free again.
  const STOP_VIEW = { wind: "wind", touch: "push", currents: "currents", parting: "parting", hills: "hills", seafloor: "floor", level: "level" };
  const ofLine = (s) => makeScene({ ...viewOf(draining(s) ? "floor" : Object.values(STOP_VIEW)[Math.round(s)]).scene, ...(draining(s) ? { sea: waterLevel(s) } : {}) });
  function lineFor(s) {        // where the line hangs when it is taken out
    const like = VIEWS.find((v) => sameScene(makeScene(v.scene), s))?.stop;
    return like ? indexOf(like) : s.shape === "floor" || s.surface === "floor" ? 5 : s.surface === "geoid" ? 6 : s.surface === "height" || s.shape === "hills" ? 4 : s.wind && !s.current ? 0 : 2;
  }
  function startSound(box) {
    if (sound) return sound.line;
    if (cut?.active) closeCut();
    const line = new SoundingLine(box, { s: lineFor(S.scene), still, onGrab: (i) => { for (const k of [i - 1, i, i + 1]) { const id = Object.values(STOP_VIEW)[k]; if (id) prepare(makeScene(viewOf(id).scene)); } } });
    sound = { leading: false, mix: 0, line };
    line.lately(); follow(); emit("sound", line);
    return line;
  }
  function follow() {
    const next = ofLine(sound.line.s);
    if (sameScene(next, S.scene)) return;
    sound.leading = true; setScene(next, { fresh: true }); sound.leading = false;
  }
  function endSound() { if (!sound) return; sound = null; emit("sound", null); }

  // ------------------------------------------------------------------ values at a place
  // Land as the picture shows it: the even-odd rule over the base map's polygons.
  function onLand(lat, lon) {
    const { ringOff, ringXY } = basemap, x = 100 * (((lon + 540) % 360) - 180), y = 100 * lat;
    let inside = false;
    for (let r = 0; r < ringOff.length - 1; r++) for (let a = ringOff[r], b = ringOff[r + 1] - 1; a < ringOff[r + 1]; b = a++) {
      const ya = ringXY[2 * a + 1], yb = ringXY[2 * b + 1];
      if ((ya > y) !== (yb > y) && x < ((ringXY[2 * b] - ringXY[2 * a]) * (y - ya)) / (yb - ya) + ringXY[2 * a]) inside = !inside;
    }
    return inside;
  }
  // [u, v] of a moving field now, at best the native grid. null: not here yet. NaN: no data there.
  function uv(f, lat, lon, native = false) { const s = src[f]; return !s ? null : native ? s.sample(S.t, lat, lon) || s.sampleCoarser(S.t, lat, lon)?.uv || null : s.sampleResident(S.t, lat, lon); }
  const windField = () => (S.windSrc === "ref" ? "ref" : "pred");
  function spin(lat, lon, native) {       // zeta / f, as the shader and pelagos/diagnostics.py
    const g = src.ocean?.gridObj;
    if (!g || Math.abs(lat) < 5) return NaN;
    const d = g.dlat, [e, w, n, s, c] = [[0, d], [0, -d], [d, 0], [-d, 0], [0, 0]].map(([a, b]) => uv("ocean", lat + a, lon + b, native));
    if (!e || !w || !n || !s || !c) return null;
    const p = (lat * Math.PI) / 180, dy = (2 * EARTH_RADIUS_M * d * Math.PI) / 180, dx = dy * Math.cos(p);
    return ((e[1] - w[1]) / dx - (n[0] - s[0]) / dy + (c[0] * Math.tan(p)) / EARTH_RADIUS_M) / (2 * 7.2921159e-5 * Math.sin(p));
  }
  // One number: what a surface shows at a place. null while loading, NaN where there is nothing.
  function value(id, lat, lon, native = true) {
    const f = SURFACES[id];
    if (!f || id === "none") return null;
    if (f.layer) { if (!layers?.get(f.layer[0])) return null; const v = layers.sample(f.layer[0], lat, lon); return v ? v[f.layer[1]] : NaN; }
    if (id === "rossby") return spin(lat, lon, native);
    const a = uv(id === "cspeed" ? "ocean" : id === "werror" ? "pred" : windField(), lat, lon, native);
    if (!a) return null;
    if (id !== "werror") return Math.hypot(...a);
    const b = uv("ref", lat, lon, native);
    return b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : null;
  }
  let words = null; PARTS.coverage().then((C) => (words = C)).catch(() => {});
  // A value with the reason when there is none (coverage.js): {state, text}.
  function stateOf(v, lat, lon, calm = 0) {
    const none = v !== null && !Number.isFinite(v);
    if (!words) return { state: v === null ? "loading" : none ? "none" : "data", text: none ? "no data" : "" };
    return words.stateAt({ value: v, gap: none && layers?.get("coverage") ? layers.sample("coverage", lat, lon)?.[0] : null, land: none && onLand(lat, lon), lat, lon, calm });
  }
  // Everything known about a place: [{id, label, value, unit, more, state, why}]. Of layers only
  // those already here; loadLayers brings the others.
  function readings(lat, lon) {
    const out = [], row = (id, label, v, text, unit, more = "", calm = 0) => {
      const st = stateOf(v, lat, lon, calm);
      out.push({ id, label, value: Number.isFinite(v) ? text : "", unit, more: st.state === "calm" ? "calm" : Number.isFinite(v) ? more : "", state: st.state, why: st.text });
    };
    for (const [f, label, d, word, deg, calm] of [["pred", "wind, forecast", 1, "from the", windFromDeg, 0.1], ["ref", "wind, reference", 1, "from the", windFromDeg, 0.1], ["ocean", "current", 2, "toward the", currentTowardDeg, 0.01]]) {
      if (!src[f]) continue;
      const a = uv(f, lat, lon, true), v = a && Math.hypot(...a);
      row(f, label, v, Number.isFinite(v) ? v.toFixed(d) : "", "m s⁻¹", v >= calm ? `${word} ${rose(deg(...a))}` : "", calm);
    }
    for (const [n, k, id, label, unit, d, more] of [["height", 0, "height", "sea height", "m", 2, "5 January"], ["push", 0, "push", "wind power", "mW m⁻²", 1, "ten-day mean"], ["stretch", 0, "stretch", "parting", "per day", 2, "over three days"],
      ["ground", 0, "floor", "elevation", "m", 0, ""], ["ground", 1, "geoid", "level", "m", 1, "against an ellipsoid"]]) {
      if (!layers?.get(n)) continue;
      const v = layers.sample(n, lat, lon)?.[k] ?? NaN, a = Math.abs(v);
      row(id, label, v, `${v < 0 ? "−" : id === "floor" || id === "stretch" ? "" : "+"}${d ? a.toFixed(d) : n0(a)}`, unit, more);
    }
    return out;
  }
  // How the values of a surface are spread over the Earth, by area: {bins, lo, hi}. For layers
  // once; for moving fields from the coarse picture, every few hours of the clock.
  const spreads = new Map();
  function distribution(id, n = 64) {
    const f = SURFACES[id]; if (!f?.range) return null;
    const l = f.layer && layers?.get(f.layer[0]), key = f.layer ? l : `${Math.round(S.t / (mobile ? 24 : 6))}${S.windSrc}`, had = spreads.get(id);
    if (f.layer && !l) return null;
    if (had && had.key === key) return had.d;
    const bins = new Float32Array(n), [lo, hi] = f.range, step = f.layer ? 1.5 : 3;
    for (let lat = -90 + step / 2; lat < 90; lat += step) {
      const a = Math.cos((lat * Math.PI) / 180);
      for (let lon = -179.5; lon < 180; lon += step) {
        const v = value(id, lat, lon, false);
        if (v === null) return had?.d || null;
        if (Number.isFinite(v) && !(id === "floor" && v > 0)) bins[clamp(Math.floor(((v - lo) / (hi - lo)) * n), 0, n - 1)] += a;
      }
    }
    const d = { bins, lo, hi };
    spreads.set(id, { key, d });
    return d;
  }
  // Mean of a surface along each circle of latitude: [[lat, mean], ...], from the pole down.
  const zonals = new Map();
  function zonal(id) {
    const f = SURFACES[id]; if (!f?.range) return null;
    const l = f.layer && layers?.get(f.layer[0]), key = f.layer ? l : `${Math.round(S.t / (mobile ? 24 : 6))}${S.windSrc}`, had = zonals.get(id);
    if (f.layer && !l) return null;
    if (had && had.key === key) return had.d;
    const d = [];
    for (let lat = 87; lat >= -87; lat -= 3) {
      let sum = 0, n = 0;
      for (let lon = -178; lon < 180; lon += 4) { const v = value(id, lat, lon, false); if (v === null) return had?.d || null; if (Number.isFinite(v) && !(id === "floor" && v > 0)) { sum += v; n++; } }
      d.push([lat, n > 4 ? sum / n : NaN]);
    }
    zonals.set(id, { key, d });
    return d;
  }
  const ramp = (id) => { const r = SURFACES[id]?.ramp; return r ? (r[0] === "live" ? RAMPS : EARTH_RAMPS)[r[1]] : null; };
  const month = (t) => new Date(t).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const named = (s) => String(s || "external").split(/[(,]/)[0].trim();
  // What is drawn and who made it, and when: [[[name, kind], ...], when].
  function credits() {
    const c = cut?.active ? cut : null;
    const list = creditScene(S.scene, { windSrc: S.windSrc, pred: src.pred && (W.m.model?.name || "model").replaceAll("_", " "), ref: src.ref && named(src.ref.entry.source), ocean: src.ocean && named(src.ocean.entry.source),
      cut: !!c, quakes: c && c.goal === 1 && c.quakes.length && quakes ? [...new Set([quakes.first, quakes.last].map(month))].join(" to ") : "", buoys: !!lab?.active && lab.mode === "drifters" });
    const windOnly = S.scene.wind && !needsOcean(S.scene);
    return [list, !list.length ? "" : clockOf(S.scene) === "none" ? "not live" : W?.m.mode === "live" && windOnly ? "live" : `${primary ? month(primary.times[0] * H) : ""}, not live`];
  }

  // ------------------------------------------------------------------ instruments
  async function toLoad(load) { try { return await load(); } catch (e) { console.warn(e); wrong("an instrument", `could not be loaded (${e.message})`); emit("lost"); return null; } }
  // What can be let go at a place: dye into the water one is looking at, else smoke into the wind.
  function inkFor(lat, lon) {
    const s = S.scene, sea = src.ocean && s.sea > -20 && needsOcean(s), air = src.pred && s.wind;
    return sea && (!air || !onLand(lat, lon)) ? "water" : air ? "air" : null;
  }
  const inGap = (lat, lon) => !!layers?.get("coverage") && layers.sample("coverage", lat, lon)?.[0] > 0.5;       // no water data there at all
  const pourable = (lat, lon) => { const ink = !cut?.active && !cam.map && !guest && inkFor(lat, lon); return !!ink && (ink === "air" || !inGap(lat, lon)); };
  // The fine coast (coast.js): what the globe shows near a place and what things there land on. It is fetched when one first
  // comes close to a coast. A run keeps the window it began in; otherwise the window follows the view.
  let near = null, nearing = null, nearAt = 0;
  async function coastAt(lat, lon, beyond) {
    try { const C = await PARTS.coast(); near ||= new C.NearCoast(globe); const w = await near.at(lat, lon); if (errors.delete("the fine coast")) emit("trouble"); return w && C.landIn(w, beyond); }
    catch (e) { console.warn(e); wrong("the fine coast", "could not be loaded; the coarse one stays"); return null; }
  }
  function followCoast(now) {
    const ran = guest?.coastPlace ?? (dye?.run ? [dye.run.lat, dye.run.lon] : null), at = ran && R_KM * angleBetween(ran, [cam.lat, cam.lon]) < 1100 ? ran : [cam.lat, cam.lon], close = !cam.map && Math.min(tilt ? tilt.far : 9, cam.dist - 1) < 0.42;
    oceanLayer.shore = close && near?.w ? globe : null;
    if (!close || nearing || cam.fly || now < nearAt || near?.holds(...at)) return;
    nearing = coastAt(...at).finally(() => { nearing = null; nearAt = performance.now() + (near?.s ? 250 : 4000); });
  }
  let dyeClock = 0, linger = 0, pouring = null, afloat = null;
  const dyeTime = () => (dye.run.frozen ? dye.run.t0 + dyeClock : S.t);
  async function pour(lat, lon, km) {
    const kind = inkFor(lat, lon);
    if (!kind || cut?.active || cam.map) return;
    const field = kind === "air" ? src.pred : src.ocean, mode = clockOf(S.scene), frozen = mode === "still", window = mode === "window" && S.loop;
    if (lab?.active) lab.close();
    const D = await toLoad(PARTS.dye); if (!D) return;
    dye ||= new D.Dye(gl, { n: mobile ? 1000 : 2400 });
    const last = field.times.at(-1), tale = !window && !frozen && S.story, begin = tale ? clamp(tale.begin, field.times[0], last - 1) : window ? window[0] : frozen ? S.t : clamp(Math.round(S.t), field.times[0], Math.max(field.times[0], last - DYE_HOURS)), hours = Math.round(Math.min(tale ? tale.hours : DYE_HOURS, last - begin));
    if (hours < 1) return;
    dyeClock = linger = 0;
    if (!frozen) { if (Math.abs(S.t - begin) > 12) jumped = true; S.t = begin; S.loop = [begin, begin + hours]; setPlaying(true); }      // from nearly the same hour the lines on the water stay
    const run = dye.pour({ field, lat, lon, km, t0: begin, hours, frozen, ink: kind, shore: kind === "water" ? coastAt(lat, lon) : null }), close = 1 + Math.max(0.28, (km / R_KM) * 26) * (mobile ? 1.6 : 1);
    if (cam.dist > 1.15 * close) flyTo(lat, lon, close, 2.4);
    turning(); emit("dye"); await run;
  }
  function washDye() { if (!dye?.run) return; afloat?.clear(); dye.clear(); if (clockOf(S.scene) === "play") S.loop = null; turning(); emit("dye"); }
  // The story of the dye from its beginning; hours: only so much of it, for what else is let go there (afloat.js).
  function replay(hours = dye.run.hours) { const r = dye?.run; if (!r) return; linger = dyeClock = 0; r.shown = hours; jumped = true; if (!r.frozen) { S.t = r.t0; S.loop = [r.t0, r.t0 + hours]; } if (!still) setPlaying(true); else if (!r.frozen) S.t = r.t0 + hours; else dyeClock = hours; }
  async function letGo(thing, hours) {
    const A = await toLoad(PARTS.afloat); if (!A || !dye?.run || !src.ref) return null; afloat ||= new A.Afloat(core); return afloat.letGo(thing, hours);
  }
  // Where the dye is and what became of it, or null.
  function dyeFacts() {
    const r = dye?.run; if (!r) return null;
    const s = r.error ? null : dye.stats(dyeTime());
    return { lat: s ? s.at[0] : r.lat, lon: s ? s.at[1] : r.lon, air: r.ink === "air", error: r.error, frozen: r.frozen, start: 2 * r.km, hours: s ? s.hours : 0, long: s?.long, wide: s?.wide, moved: s?.moved, lost: s ? 1 - s.share : 0 };
  }

  let thread = null, asked = 0;
  async function openCut(a, b) {
    const turn = ++asked, C = await toLoad(PARTS.cut), f = C?.cutFrame(a, b);
    if (!f || cam.map) { thread = null; return false; }
    await Promise.all([loadEarth(), loadLayers(["ground"]), quakes || PARTS.layers().then((L) => L.loadQuakes()).then((d) => (quakes = d)).catch((e) => console.warn(e.message))]);
    if (turn !== asked || !layers?.get("ground")) { thread = null; return false; }
    if (!cut) { cut = new C.Cut(gl, cam); cut.quakeKm = C.QUAKE_KM; cut.onEnd = () => { turning(); emit("cut"); }; }
    const read = (lat, lon) => { const g = layers.sample("ground", lat, lon), h = layers.sample("height", lat, lon); return { ground: g[0], geoid: g[1], sea_height: h ? h[0] : NaN }; };
    washDye(); setPicked(null); if (lab?.active) lab.close();
    const near = quakes ? C.quakesNear(f, quakes.events) : [], deep = C.reachDown(f, near);
    cut.below = near.length - C.onWall(deep, near).length;
    cut.open(deep, C.cutProfile(deep, read), near, { share: mobile ? 0.72 : 0.6 });
    thread = null; turning(); emit("cut");
    return true;
  }
  function closeCut() { asked++; thread = null; if (!cut?.active) return; cut.shut(); emit("cut"); }
  const cellKm = () => Math.round(layers.get("ground").grid.dlat * 111.2);

  const makeLab = lazy(async () => {
    const { Lab } = await PARTS.lab();
    lab = new Lab({ gl, src, S, cam, coastAt, onChange: (what) => {
      jumped = true;
      if (lab.active && what === "mode") {
        setPicked(null); washDye();
        setScene(lab.mode === "wind" ? { wind: true, ...(clockOf(S.scene) === "still" ? { surface: "none", shape: "ball" } : {}) } : { current: true, ...(clockOf(S.scene) === "still" || S.scene.sea < -20 ? { surface: "none", shape: "ball", sea: 0 } : {}) });
      }
      if (what === "release") setPlaying(true);
      if (what === "time") setPlaying(false);
      turning(); emit("lab", what);
    } });
    lab.share = () => { const r = room || { w: canvas.clientWidth, h: canvas.clientHeight }; return (0.72 * Math.min(r.w, r.h)) / (canvas.clientHeight || 1); };
    return lab;
  });
  // from: { at, t0, thing, still }: what was let go elsewhere on the page, to be let go here again.
  async function openLab(mode, from = null) { const l = await toLoad(makeLab); if (l) { if (cut?.active) closeCut(); if (mode === "link") l.openLink(); else l.open(mode, from); } }

  // ------------------------------------------------------------------ view and hands
  let room = null, aim = null, fitted = 0, tilt = null, next = null, refit = null;      // refit: a whole globe is on its way to its new size
  // Centre the globe in this part of the screen (CSS px) and fit it there until the visitor zooms.
  function setRoom(r, { now = false, fill = 0.94 } = {}) {
    room = r;
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, fit = cam.fitDistance(fill, Math.min(r.w, r.h) / h);
    aim = [(2 * (r.x + r.w / 2)) / w - 1, 1 - (2 * (r.y + r.h / 2)) / h];
    if (now) cam.shift = [...aim];
    cam.maxDist = Math.max(12, fit * 1.25); cam.ceiling = fit * 1.12;
    const first = !fitted, whole = first || refit !== null || Math.abs(cam.dist - fitted) < 1e-6;
    const bound = cam.fly && fitted && Math.abs(cam.fly.to[2] - fitted) < 1e-6; fitted = fit;      // before flyTo, which asks whether this is the whole globe
    if (bound) flyTo(cam.fly.to[0], cam.fly.to[1], fit);
    else if (whole) { if (now || first || still) { cam.dist = fit; refit = null; } else refit = cam.hands; }
  }
  // A page that shows the globe through an opening says so, and nothing is drawn outside it (CSS px).
  let opening = null;
  const setOpening = (r) => (opening = r);
  const home = (lat = cam.lat, lon = cam.lon) => flyTo(lat, lon, fitted || cam.fitDistance(0.82));
  // dist in globe radii for a whole screen; a smaller room stands further back.
  function flyTo(lat, lon, dist = cam.dist, seconds) {
    refit = null;
    const k = room && dist !== fitted ? Math.max(1, (0.86 * (canvas.clientHeight || 1)) / Math.min(room.w, room.h)) : 1;
    cam.flyTo(lat, lon, 1 + (dist - 1) * k, still ? 0.01 : seconds);
  }
  // Go to a place and, if it has a view worth it, come down into a slanting look across it, all in one
  // movement: look {toward, lean, far} as in tilt.js. Touching the globe on the way ends it.
  function travel([lat, lon], { dist = cam.dist, look = null, seconds } = {}) {
    if (cut?.active) closeCut();
    if (cam.map) setMap(false);
    const busy = tilt && tilt.goal === 1 && tilt.x > 0; if (tilt) untilt();
    next = null;
    flyTo(lat, lon, look ? 1 + look.far * 1.2 : dist, seconds);
    if (!look) return;
    const T = cam.fly?.T ?? 1, plan = { ...look, yields: true, delay: look.delay ?? 0.42 * T, time: look.time ?? Math.max(0.9, 0.66 * T), lift: () => liftAt(lat, lon) };
    if (busy || tilt) next = { lat, lon, plan, hands: cam.hands }; else tilt = new Tilt(cam, lat, lon, plan);
  }
  // Look across a place instead of down on it; untilt() comes back to the globe.
  function tiltTo(lat, lon, o) {
    if (cut?.active) closeCut();
    if (cam.map) setMap(false);
    next = null; cam.fly = cam.goal = null; cam.lat = lat; cam.lon = lon;
    tilt = new Tilt(cam, lat, lon, { ...o, lift: () => liftAt(lat, lon) });
  }
  function untilt() {
    next = null; if (!tilt) return;
    if (tilt.goal === 1 && tilt.x >= 1 && !cam.fly) { cam.lat = tilt.lat; cam.lon = tilt.lon; cam.dist = 1 + tilt.far * 1.1; }
    tilt.leave();
  }
  function setMap(flat) {
    if (flat === (!!cam.map && unroll >= 0)) return;
    if (flat && cam.map) { unroll = 1; emit("map", true); return; }
    if (flat) { washDye(); closeCut(); setPicked(null); if (S.scene.shape !== "ball" || SURFACES[S.scene.surface].weight) setScene({ shape: "ball", surface: "none", current: true }); }
    if (still) { cam.setFlat(flat); jumped = true; emit("map", flat); return; }
    // The globe turns until the middle of the map faces us, and is unrolled (shaders.js, UNROLL).
    if (flat) { if (tilt) untilt(); wasAt = [cam.lat, cam.lon, cam.dist]; flyTo(...CENTRE, fitted, 1.5); cam.map = { x: 0, y: 0, zoom: 1 }; cam.open = 0; unroll = 1; }
    else { cam.map = { ...cam.map }; unroll = -1; }
    jumped = true; emit("map", flat);
  }
  let unroll = 0, wasAt = null, wait = 0;       // 1 opening, -1 closing
  function unrolling(dt) {
    if (!unroll) return;
    if (unroll > 0 && cam.fly && (wait += dt) < 0.7) return;
    wait = 0;
    const m = cam.map; if (unroll < 0) { const k = Math.exp(-dt * 4); m.x *= k; m.y *= k; m.zoom = 1 + (m.zoom - 1) * k; }
    cam.open = clamp(cam.open + (unroll * dt) / 1.9, 0, 1); jumped = cam.open === 0 || cam.open === 1;
    if (cam.open === 1 || cam.open === 0) { if (!cam.open) { cam.map = null; if (wasAt) flyTo(...wasAt); } unroll = 0; }
  }
  // The globe turns only while nobody is looking at anything in particular.
  function turning() { cam.autoRotate = S.turn && !still && !lab?.active && !S.picked && !dye?.run && !cut?.active && !guest; }
  function setPicked(ll) { S.picked = ll; if (!ll) for (const f of [src.pred, src.ref, src.ocean]) f?.stopSampling(); turning(); emit("pick", ll); }
  const liftAt = (lat, lon) => (mats?.earth ? earth.lift(lat, lon, mats.earth) : 0);
  const pickAt = (x, y) => mats && cam.pick(x, y, mats.inv, mats.eye, mats.earth ? liftAt : null);
  const locate = (lat, lon) => mats && cam.locate(lat, lon, mats, 1 + liftAt(lat, lon));
  cam.onTap = (x, y) => {
    if (!mats) return;
    const ll = pickAt(x, y);
    if (guest?.tap?.(ll, x, y) || core.tapped?.(ll, x, y)) return;
    if (cut?.active) { emit("probe", cut.locate(x, y, mats), x, y); return; }
    if (lab?.active) { if (ll) lab.click(...ll); return; }
    setPicked(ll);
  };
  function pull(from, done = null) {       // a thread between two places becomes a cut, or what done makes of it
    let to = null;
    return {
      move: (x, y) => { to = pickAt(x, y) || to; if (!to) return; const km = R_KM * angleBetween(from, to); thread = arc(from, to); emit("pull", km, x, y); if (km > 250 && !done) { loadEarth(); loadLayers(["ground"]); } },
      end: (x, y, cancelled) => { emit("pull", null); if (cancelled || !to) thread = null; else if (done) { thread = null; done(from, to); } else openCut(from, to); },
    };
  }
  const nearPin = (x, y, reach) => { const p = S.picked && !cut?.active && !cam.map && !lab?.active ? locate(...S.picked) : null; return !!p && Math.hypot(x - p[0], y - p[1]) < reach; };
  cam.onPress = (x, y, finger) => guest?.press?.(x, y, finger) || (nearPin(x, y, finger ? 30 : 16) ? pull(S.picked) : null);
  const pourKm = (now = performance.now()) => (pouring.air ? 3 : 1) * clamp(30 * Math.exp((now - pouring.began) / 900), 30, 300);
  // Where there is something that carries, a held pointer pours; elsewhere it begins a thread.
  cam.onHold = (x, y, finger, began = performance.now()) => {      // began: when it had rested long enough, by the clock of the events
    const at = pickAt(x, y);
    if (!at || lab?.active || cut?.active || cam.map || guest) return null;
    navigator.vibrate?.(12);
    if (!pourable(...at)) { setPicked(at); return pull(at); }
    pouring = { at, began, air: inkFor(...at) === "air" };
    PARTS.dye().catch(() => {}); if (!pouring.air) coastAt(...at);
    return { move: (px, py) => { pouring.at = pickAt(px, py) || pouring.at; }, end: (px, py, cancelled, when) => { const p = pouring, r = pourKm(when); pouring = null; if (!cancelled) pour(...p.at, r); } };
  };
  canvas.addEventListener("pointermove", (e) => {
    if (!mats || e.pointerType === "touch") return;
    if (cut?.active) { if (!e.buttons) emit("probe", cut.opened > 0.9 ? cut.locate(e.clientX, e.clientY, mats) : null, e.clientX, e.clientY); return; }
    S.hover = pickAt(e.clientX, e.clientY);
    canvas.classList.toggle("grip", nearPin(e.clientX, e.clientY, 16) || !!guest?.grip?.(e.clientX, e.clientY));
  });
  canvas.addEventListener("pointerleave", () => (S.hover = null));
  // Everything a visitor has set, to be put back later: () => void.
  function remember() {
    const was = { scene: { ...S.scene }, src: S.windSrc, tall: { ...S.tall }, t: S.t, playing: S.playing, speed: S.speed, at: [cam.lat, cam.lon, cam.dist], whole: Math.abs(cam.dist - fitted) < 1e-3 * fitted, picked: S.picked, turn: S.turn,
      look: tilt && tilt.goal === 1 ? { toward: tilt.toward, lean: tilt.lean, far: tilt.far } : null, on: tilt && [tilt.lat, tilt.lon] };
    return ({ fly = true } = {}) => {
      Object.assign(S.tall, was.tall); S.speed = was.speed; S.turn = was.turn; S.loop = null;
      setScene(was.scene, { fresh: true }); setWind(was.src);
      if (timed() && clockOf(S.scene) === "play") { S.t = was.t; setPlaying(was.playing); } jumped = true;
      if (fly) { if (was.look) travel(was.on, { look: was.look }); else { if (tilt) untilt(); refit = null; cam.flyTo(was.at[0], was.at[1], was.whole ? fitted : was.at[2], still ? 0.01 : undefined); } }      // the very distance: flyTo above would fit it to the room again
      setPicked(was.picked);
    };
  }
  // A lesson, or a page's own tool, may take the globe: {tap, press, grip, frame(dt), draw(view, pxPerRad, px), ink(pen), sample}
  const setGuest = (g) => { guest = g; turning(); emit("guest", g); };

  // ------------------------------------------------------------------ frame loop
  // Screens start at two pixels per CSS pixel at most and step down only if frames stay slow: a picture that is a little softer and moves
  // is better than a sharp one that jerks. The first seconds do not count: they show how fast the page loads, not how fast it draws.
  const DENSITY = [2, 1.5, 1.2, 1], started = performance.now();
  // The hills of the sea, seen from the side, are the heaviest picture of all: there one pixel per CSS pixel is enough, until the way out of them is over.
  let density = 0, slow = 0, heavy = 0;
  function resize(dt, now) {
    if (now > started + 5000 && density < DENSITY.length - 1) { slow = dt > (touch ? 0.04 : 0.03) && dt < 0.1 ? slow + dt : Math.max(0, slow - 2 * dt); if (slow > 2) { do density++; while (density < DENSITY.length - 1 && DENSITY[density] >= (devicePixelRatio || 1)); slow = 0; } }
    if (!touch) heavy = S.scene.shape === "hills" && cam.pose ? 3.5 : Math.max(0, heavy - dt); const dpr = heavy > 0 ? 1 : Math.min(devicePixelRatio || 1, DENSITY[density]), w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    for (const l of [windLayer, refLayer, oceanLayer]) if (l) l.width = touch && dpr > 1 ? 1.2 * dpr : 0;
    if (lab) lab.px = touch ? dpr : 1;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  function tick(dt) {
    if (dye?.run?.frozen) { const long = dye.run.shown ?? dye.run.hours; dyeClock += S.speed * dt; if (dye.run.done >= long && dyeClock > long + 8) dyeClock = 0; }
    if (!S.playing) return;
    const [a, b] = span(), run = dye?.run && !dye.run.frozen && !dye.run.error ? dye.run : null;
    if (run && run.done < run.hours && S.t >= run.t0 + run.done - 0.5) return;        // not faster than the specks are computed
    if (run && S.t >= b && (linger += dt) < 1.6) return;                              // the end of the story stays for a moment
    S.t += S.speed * dt;
    if (S.t > b && run && !linger) S.t = b;
    else if (S.t > b || S.t < a) { S.t = a; linger = 0; jumped = true; }
  }
  const field = (b, o) => ({ soA: b.so, a0: b.f0, a1: b.f1, w: b.w, grid: b.grid, dims: b.dims, ...o });
  function liveColour(wb, ob) {
    const id = S.scene.surface, f = SURFACES[id];
    if (!f.live) return null;
    const o = { mode: f.live[1], ramp: ramps[f.ramp[1]], max: f.range[1], sea: f.live[0] === "ocean" };
    if (f.live[0] === "ocean") return ob && field(ob, o);
    if (id === "wspeed") return wb && field(wb, o);
    const a = src.pred?.bind(S.t), b = src.ref?.bind(S.t);
    return a && b ? field(a, { ...o, soB: b.so, b0: b.f0, b1: b.f1 }) : null;
  }
  let last = started, lastUI = 0, split = 0.5;
  // Between two scenes: the last picture is kept and fades over the first ones of what follows, so that nothing goes out from one frame to the next.
  let melting = null, meltBy = null;
  function melt(seconds = 0.9) {
    if (lost || !mats || document.hidden) return; const t = melting?.tex || gl.createTexture(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, canvas.width, canvas.height, 0);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindTexture(gl.TEXTURE_2D, null); melting = { tex: t, left: 1, seconds };
  }
  function drawMelt(dt) {
    if (!melting) return; melting.left -= Math.min(dt, 0.04) / melting.seconds; if (melting.left <= 0) { gl.deleteTexture(melting.tex); melting = null; return; }
    meltBy ||= { ...program(gl, QUAD_VS, `${HEADER}uniform sampler2D uTex; uniform vec2 uView; uniform float uShow; out vec4 o; void main() { o = vec4(texture(uTex, gl_FragCoord.xy / uView).rgb, uShow); }`), vao: gl.createVertexArray() }; const x = melting.left, { p, u, vao } = meltBy;
    gl.useProgram(p); gl.bindVertexArray(vao); gl.uniform1i(u.uTex, bindTex(gl, 0, melting.tex)); gl.uniform2f(u.uView, canvas.width, canvas.height); gl.uniform1f(u.uShow, x * x * (3 - 2 * x)); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(null);
  }
  function frame(now) {
    if (lost) return; requestAnimationFrame(frame);      // asked for first: an error in one frame must not be the last frame
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    tick(dt); guest?.frame?.(dt); cut?.update(dt, still);
    if (sound) {
      sound.line.update(dt); follow();
      const l = { live: 0, clear: 0, shade: 0, ...lookAt(sound.line.s, { hills: S.tall.hills, seafloor: S.tall.floor, level: S.tall.level }) };
      sound.mix = Math.min(1, sound.mix + dt);           // from any composition onto the line without a jump
      look = sound.mix < 1 ? easeLook(look, l, dt * 2) : l;
    } else { const goal = sceneLook(S.scene, S.tall); look = still ? goal : easeLook(look, goal, dt); if (S.flood !== null && look.disp[0]) look = { ...look, sea: S.flood, clear: 0 }; }
    if (jumped) { windLayer.clearTrails(); refLayer?.clearTrails(); oceanLayer.clearTrails(); jumped = false; }
    cam.update(dt, now); unrolling(dt);
    if (tilt) {
      tilt.update(dt, still);
      if (tilt.goal === 1 && tilt.far > 1.25 && !guest) untilt();           // far enough away, it is a globe again
      if (tilt.done) { tilt = null; if (next) { if (next.hands === cam.hands) { const T = cam.fly ? cam.fly.T - cam.fly.t : 0; tilt = new Tilt(cam, next.lat, next.lon, { ...next.plan, delay: 0.3 * T, time: Math.max(0.9, 0.7 * T) }); } next = null; } }
    }
    if (refit !== null) { if (cam.fly || refit !== cam.hands && cam.wheel) refit = null; else { cam.dist += (fitted - cam.dist) * (1 - Math.exp(-dt * 6)); if (Math.abs(cam.dist - fitted) < 2e-4 * fitted) { cam.dist = fitted; refit = null; } } }
    if (aim) { const k = 1 - Math.exp(-dt * 5.5); cam.shift = cam.shift.map((v, i) => v + (aim[i] - v) * k); }
    resize(dt, now);
    // Close in, particles live near the view and move more slowly.
    const near = cam.pose?.cap ? cam.visibleCap() : touch ? cam.visibleCap() : cam.height < 1 ? cam.visibleCap(3, 1.7) : null;
    for (const l of [windLayer, refLayer, oceanLayer]) if (l) { l.near = near; l.slow = Math.min(1, (tilt ? tilt.far : cam.height) / 0.7) * (S.stride ?? 1); }      // stride: longer lines where the water is slow
    const f = SURFACES[S.scene.surface], dtScale = clamp(dt * 60, 0.5, 2), err = S.scene.surface === "werror";
    const windOn = look.wind > 0.02 && !!src.pred, oceanOn = look.ocean > 0.02 && !!src.ocean;
    const back = lab?.active || dye?.run ? (near ? 0.35 : 0.45) : 1;         // the flow steps back while something is followed
    const windSrc = S.windSrc === "ref" ? src.ref : src.pred, compare = S.windSrc === "both" && S.scene.wind && windOn && !cut?.active;
    const pace = { playing: S.playing, speed: S.speed }, use = (s, shown) => { if (s && (shown || s.needNative)) s.update(S.t, pace); };
    const liveWind = f.live?.[0] === "wind", liveOcean = f.live?.[0] === "ocean";
    if (!S.picked && !guest?.sample && !S.reading && !S.asking) for (const s of [src.pred, src.ref, src.ocean]) s?.stopSampling();
    use(src.pred, err || (windSrc === src.pred && (windOn || liveWind)));
    use(src.ref, err || compare || (windSrc === src.ref && (windOn || liveWind)));
    use(src.ocean, oceanOn || liveOcean);
    const wb = windOn || liveWind ? windSrc?.bind(S.t) : null, rb = compare ? src.ref.bind(S.t) : null, ob = (oceanOn || liveOcean) && src.ocean ? src.ocean.bind(S.t) : null;
    if (src.ocean && !oceanOn && !liveOcean) src.ocean.releaseGPU();
    if (wb && windOn && (!compare || rb)) windLayer.step(wb, dtScale);
    if (wb && rb) refLayer.step(rb, dtScale);
    if (ob && oceanOn) oceanLayer.step(ob, dtScale);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.016, 0.024, 0.039, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    mats = cam.matrices(canvas.width / canvas.height);
    const solid = !cam.map && earth?.ready && (look.body || cut?.active), px = canvas.width / (canvas.clientWidth || 1);
    if (solid) mats.earth = earth.shape(look, cut?.active ? cut.notch : null, cut?.active ? cut.flat : 0);
    const colour = liveColour(wb, ob), bare = solid ? look.weights.floor * (1 - look.clear) : 0;
    // Where the sea is raised, the grid would clutter the slopes; the coast stays, on a land that goes on where the sea ends (layers.js).
    // The hatching of water without data goes with them in a lesson; elsewhere it stays in the view from above.
    const raised = solid ? clamp((look.disp[2] * 6371000) / 30000, 0, 1) : 0, across = raised * (tilt ? tilt.pose.mix : 0);
    const lines = 1 - Math.max(across, raised * Math.min(1, look.live + Object.values(look.weights).reduce((a, b) => a + b, 0)));
    const scene = (wl, wf) => {
      const live = colour && look.live > 0.01;
      if (solid) earth.draw(mats, look.weights, { diff: S.scene.surface === "pushback" ? 1 : 0, px, clear: look.clear, shade: look.shade, live: live ? { ...colour, alpha: 0.92 * look.live } : null });
      else globe.draw(mats, live ? { ...colour, alpha: 0.85 * look.live } : null);
      globe.drawLines(mats, live && !solid ? { coast: 0.7, graticule: 0.05 } : { coast: lines * (tilt ? 0.12 : 0.5 - 0.25 * bare) * (1 - raised) + 0.42 * raised, graticule: lines * 0.06 * (1 - bare) });
      if (needsOcean(S.scene)) coverage?.draw(mats, layers?.get("coverage"), (guest ? lines : 1 - across) * (1 - bare), px);
      if (ob && oceanOn) oceanLayer.draw(mats, 0.9 * look.ocean * back * S.trail);
      if (wf && windOn) wl.draw(mats, 0.9 * look.wind * back * S.trail);
    };
    if (compare && wb && rb) {
      const x = Math.round(split * canvas.width);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, x, canvas.height); scene(windLayer, wb);
      gl.scissor(x, 0, canvas.width - x, canvas.height); scene(refLayer, rb);
      gl.disable(gl.SCISSOR_TEST);
    } else {
      if (opening) { const y = canvas.clientHeight - opening.y - opening.h; gl.enable(gl.SCISSOR_TEST); gl.scissor(...[opening.x, y, opening.w, opening.h].map((v) => Math.round(v * px))); }
      if (!guest?.solo?.()) scene(windLayer, wb);           // solo: the guest fills the window by itself
      gl.disable(gl.SCISSOR_TEST);
    }
    if (dye?.run && !cut?.active) { const scale = canvas.height / (2 * Math.tan(FOV / 2) * cam.height); dye.draw(mats, dyeTime(), scale, px); afloat?.draw(mats, scale, px); }
    guest?.draw?.(mats, canvas.height / (2 * Math.tan(FOV / 2) * cam.height), px);
    lab?.draw(mats, canvas.width, canvas.height, canvas.height / (2 * Math.tan(FOV / 2) * cam.height), px);
    if (thread) globe.drawPath(mats, thread, [1, 0.93, 0.8, 0.9]);
    if (pouring) globe.drawPath(mats, circle(...pouring.at, pourKm()), [1, 0.6, 0.45, 0.95]);
    if (cut?.active) cut.draw(mats, px);
    drawMelt(dt);
    ink.begin();
    if (cut?.active) cutMarks();
    if (S.picked && !cut?.active) ink.dot(...S.picked, { r: 11, fill: null, ring: "#f1ead9", width: 1.3 });
    if (dye?.run && !cut?.active) afloat?.ink(ink);
    guest?.ink?.(ink); lab?.ink(ink);
    emit("frame", dt, ink);
    if (now - lastUI > 120) { lastUI = now; followCoast(now); if (lab?.active && lab.run?.error == null) lab.render(); emit("tick", now); }
  }
  // Depths beside the wall and the places of its ends. Numbers only where there is room for them.
  function cutMarks() {
    const c = cut; if (c.opened < 0.98 || c.closing) return;
    const { rule } = c, deep = (c.f.depth * EARTH_RADIUS_M) / c.scale, unit = (d) => (rule >= 1000 ? `${n0(d / 1000)} km` : `${n0(d)} m`);
    const [a, b] = [0, -rule].map((d) => c.project(0, d, mats)), gap = Math.hypot(a[0] - b[0], a[1] - b[1]), each = rule * ([1, 2, 5, 10].find((k) => k * gap >= 14) || 10);
    for (let d = each, i = 0; d < deep * 0.98 && i < 12; d += each, i++) { const p = c.project(0, -d, mats); ink.text(unit(d), Math.max(ink.measure(unit(d), 10) + 4, p[0] - 8), p[1], { size: 10, align: "right", color: "#8a95a1" }); }
    for (const [x, p] of [[0, c.profile[0]], [1, c.profile.at(-1)]]) { const q = c.project(x, 0, mats); ink.text(`${Math.abs(p.lat).toFixed(0)}°${p.lat < 0 ? "S" : "N"} ${Math.abs(p.lon).toFixed(0)}°${p.lon < 0 ? "W" : "E"}`, x && room ? Math.min(q[0], room.x + room.w + 20) : q[0], q[1] - 16, { size: 10.5, align: x ? "right" : "left" }); }
  }

  const core = { gl, cam, src, S, W, O, t0, t1, pool, globe, windLayer, oceanLayer, ink, errors, mobile, touch, still, hasData: !!(W || O), catalogEmpty: !pick.wind && !pick.ocean,
    on, emit, melt, setScene, setView, prepare, loadLayers, loadEarth, span, timed, setPlaying, go, setWind, startSound, endSound, onLand, uv, value, stateOf, readings, distribution, zonal, ramp, credits, inkFor, pourable, pour, washDye, dyeFacts, letGo, replay, coastAt, dyeTime: () => (dye?.run ? dyeTime() : S.t),
    travel, remember, tiltTo, untilt, openCut, closeCut, cellKm, openLab, makeLab, setRoom, setOpening, home, flyTo, setMap, turning, setPicked, locate, pickAt, setGuest, pull, kmBetween: (a, b) => R_KM * angleBetween(a, b), toLoad, month, offset,
    setSplit: (x) => (split = clamp(x, 0.02, 0.98)), setTall: (k, v) => { S.tall[k] = clamp(v, 1, SHAPES[k].tall[1]); emit("scene", S.scene); },
    jump: () => (jumped = true), stepWeights: () => timeWeights(src.ocean.times, S.t), start: () => { clock(); prepare(S.scene); turning(); requestAnimationFrame(frame); } };
  for (const [k, get] of Object.entries({ layers: () => layers, earth: () => earth, lab: () => lab, dye: () => dye, near: () => near, afloat: () => afloat, cut: () => cut, mats: () => mats, look: () => look, guest: () => guest, sound: () => sound, quakes: () => quakes, refLayer: () => refLayer, fitted: () => fitted, tilt: () => tilt, room: () => room, split: () => split }))
    Object.defineProperty(core, k, { get, enumerable: true });
  return core;
}
