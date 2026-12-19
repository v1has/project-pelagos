// Pelagos viewer. One globe, one line to change what it is (line.js, stops.js), and instruments
// that are fetched when first used: the shaped Earth and its layers, dye, the cut, the release
// lab, guided journeys. This file holds the state and the frame loop; see docs/architecture.md.
import { createContext, rgbaTexture } from "./gl.js";
import { Globe, loadBasemap } from "./globe.js";
import { ParticleLayer } from "./particles.js";
import { Camera, FOV } from "./camera.js";
import { RAMPS, rampTexels } from "./colormap.js";
import { openArtifact, pickArtifacts, hoursOf } from "./artifacts.js";
import { DecodePool } from "./decode-pool.js";
import { timeWeights } from "./sample.js";
import { fmtLat, fmtLon, fmtBearing, windFromDeg, currentTowardDeg, latLonToXyz, arc, circle, offset, angleBetween, EARTH_RADIUS_M } from "./geo.js";
import { el, setChildren, oceanStepLabel } from "./ui.js";
import { Sheets, PHONE } from "./sheets.js";
import { SoundingLine, draining } from "./line.js";
import { STOPS, lookAt, credit, indexOf, heightText, n0 } from "./stops.js";
import { Notes, ERROR_MAX, ROSSBY_MAX } from "./notes.js";
import { stretch } from "./projection.js";

const $ = (id) => document.getElementById(id);
const H = 3.6e6, MB = 1024 * 1024, DYE_HOURS = 72, R_KM = EARTH_RADIUS_M / 1000;
const fmtTime = (h) => new Date(h * H).toISOString().slice(0, 16).replace("T", " ") + " UTC";
const fmtDay = (h) => new Date(h * H).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
// "from 270°" / "toward 045°", or "calm" when the vector has no direction.
const dirText = (word, deg) => (Number.isFinite(deg) ? `${word} ${fmtBearing(deg)}` : "calm");
const ROSE = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
const rose = (deg) => ROSE[Math.round(deg / 45) % 8];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : "—");
const km = (x) => `${x < 10 ? x.toFixed(1) : n0(x)} km`;
const signed = (x, d) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(d)}`;
// Optional parts: fetched once, when first asked for, and again if that failed.
const lazy = (load) => { let p = null; return () => (p ||= load().catch((e) => { p = null; throw e; })); };
const PARTS = {
  earth: lazy(() => import("./earth.js")), layers: lazy(() => import("./layers.js")), dye: lazy(() => import("./dye.js")),
  cut: lazy(() => import("./cut.js")), lab: lazy(() => import("./lab.js")), journey: lazy(() => import("./journey.js")),
};

function setStatus(msg, err = false) {
  const s = $("status");
  s.textContent = msg || "";
  s.classList.toggle("err", err);
  s.hidden = !msg;
}

async function main() {
  const canvas = $("globe");
  const gl = createContext(canvas);
  // Browsers drop the GPU context under memory pressure, on driver resets and, on phones,
  // in the background. Every texture is gone then; say so instead of freezing.
  let contextLost = false;
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    contextLost = true;
    setStatus("The browser reset the graphics context.\nReload the page to continue.", true);
  });
  setStatus("loading basemap");
  const [basemap, cat] = await Promise.all([
    loadBasemap("assets/basemap.bin"),
    fetch("artifacts/index.json").then((r) => (r.ok ? r.json() : { artifacts: [] })).catch(() => ({ artifacts: [] })),
  ]);
  const mobile = Math.min(innerWidth, innerHeight) < 600;   // memory and particle budgets, fixed at start
  const phoneMQ = matchMedia(PHONE);                          // layout, may change when the phone is turned
  const touch = matchMedia("(pointer: coarse)").matches;      // drawing for fingers and dense screens
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const globe = new Globe(gl, basemap, { int16: true, landSize: mobile ? [2048, 1024] : [4096, 2048] });
  const ramps = Object.fromEntries(Object.entries(RAMPS).map(([k, v]) => [k, rgbaTexture(gl, rampTexels(v))]));
  const pick = pickArtifacts(cat);
  if (!pick.wind && !pick.ocean) {
    setStatus("No forecast artifacts found.\nGenerate one (scripts/run_graphcast.py, scripts/fetch_hycom.py)\n" +
              "or download one, place it in artifacts/<id>/, and reload.", true);
  }
  const pool = new DecodePool();
  const loadErrors = new Map();   // what -> message
  const onError = (f, e, info) => {
    console.warn(`${f.name}.${f.role} step ${info.step} (1/${info.factor}):`, e.message);
    if (info.fatal) { loadErrors.set(`${f.name}.${f.role}`, `some steps failed to load (${e.message})`); trouble(); }
  };
  // Wind: the whole 10-day field is ~10 MB, so every step may stay resident. Ocean: 4.3 MB
  // per native step; phones draw the 0.48° level and fetch native slices only to inspect.
  // One unreadable artifact must not take the other down with it.
  const open = (item, budget) => openArtifact(gl, item, pool, budget, { onError, onStatus: setStatus }).catch((e) => {
    console.warn(`${item.id}:`, e.message);
    loadErrors.set(item.id, `could not be opened (${e.message})`);
    return null;
  });
  const [W, O] = await Promise.all([
    pick.wind ? open(pick.wind, { cpuBudget: 12 * MB, gpuBudget: 2 * MB }) : null,
    pick.ocean ? open(pick.ocean, mobile ? { cpuBudget: 14 * MB, gpuBudget: 8 * MB, displayFactor: 2 } : { cpuBudget: 30 * MB, gpuBudget: 18 * MB }) : null,
  ]);
  const src = {};
  if (W) {
    src.pred = W.sources["wind10m.prediction"];
    if (W.sources["wind10m.reference"]) src.ref = W.sources["wind10m.reference"];
  }
  if (O) src.ocean = O.sources["current_surface.external"];

  const windOpts = {
    side: mobile ? 112 : 176, trail: 10, radius: 1.0045, dt: 1500, lifetime: 70, drop: 0.004, int16: true,
    speedMax: 18, ramp: ramps.wind, floor: 0.25, seed: 1.7,
  };
  const windLayer = new ParticleLayer(gl, windOpts);
  let refLayer = null;   // second wind layer, made when forecast and reference are first compared
  const oceanLayer = new ParticleLayer(gl, {
    side: mobile ? 128 : 240, trail: 16, radius: 1.0015, dt: 26000, lifetime: 110, drop: 0.003, int16: true,
    speedMax: 1.0, ramp: ramps.current, floor: 0.3, gamma: 0.5, seed: 9.3,
  });

  // ------------------------------------------------------------------ state
  const primary = src.pred || src.ocean;
  const t0 = primary ? primary.times[0] : 0, t1 = primary ? primary.times[primary.times.length - 1] : 0;
  const q = new URLSearchParams(location.search);
  const S = {
    t: t0, playing: t1 > t0, speed: 6,
    overlay: "none", windSrc: "pred", pushDiff: false, back: false,     // choices made in the notes
    picked: null, full: false, hover: null,        // the place asked about; whether all its values are shown
    loop: null,                                    // [t0, t1] the clock repeats, while a release or dye is followed
    tall: Object.fromEntries(STOPS.filter((s) => s.tall).map((s) => [s.id, s.tall[0]])),
  };
  const colours = { wind: "none", currents: "none" };    // surface colour chosen at each of these stops
  let jumped = false;                                    // the clock or source jumped: trails restart
  let layers = null, earth = null, earthRamps = null;    // fetched by prepare()
  let lab = null, dye = null, cut = null, journey = null;
  let look = null, mats = null;
  if (q.get("export") === "1") document.body.classList.add("export");
  const cam = new Camera(canvas);

  // What is missing, in the notes; one line on the page if a load failed.
  function trouble() {
    const all = [...loadErrors, ...(layers?.errors || [])].map(([k, v]) => `${k}: ${v}`);
    const loud = all.length;
    if (!src.ocean) all.push("no ocean-current artifact loaded");
    if (!src.pred) all.push("no wind artifact loaded");
    if (src.ocean && src.pred && !(src.ocean.covers(t0) && src.ocean.covers(t1)))
      all.push(`ocean artifact covers ${fmtTime(src.ocean.times[0])} – ${fmtTime(src.ocean.times.at(-1))}; outside that the nearest step is held`);
    $("layer-note").textContent = all.join(" · ");
    $("trouble").hidden = !loud;
    $("trouble").textContent = loud ? "Some data could not be loaded; the notes say which." : "";
  }

  // ------------------------------------------------------------------ the shaped Earth
  // Fetch the code and layers of these stops. Safe to call often; failures are named, not thrown.
  async function prepare(...ids) {
    const names = [...new Set(ids.flatMap((id) => STOPS[indexOf(id)].needs))];
    if (!names.length) return;
    try {
      const [L, E] = await Promise.all([PARTS.layers(), PARTS.earth()]);
      layers ||= new L.Layers(gl, pool, { coarse: mobile });
      earth ||= new E.Earth(gl, globe, layers, { fine: !mobile });
      earthRamps = E.EARTH_RAMPS;
      await Promise.allSettled(names.map((n) => layers.load(n)));
      if (stop().time === "window") clock();       // its window is in the layer's entry
    } catch (e) { console.warn(e.message); loadErrors.set("the shaped Earth", e.message); }
    trouble(); notes.render(); say();
  }

  // ------------------------------------------------------------------ the line
  const line = new SoundingLine($("line"), { still, onReach: reach,
    onGrab: (i) => prepare(...[i - 1, i, i + 1].filter((k) => STOPS[k]).map((k) => STOPS[k].id)) });
  const stop = () => STOPS[line.at];
  // The clock belongs to the stop: it runs, repeats the window a layer was computed over, or
  // stands at the moment a layer shows. Coming back, it goes on where it was.
  const saved = { t: null, playing: false, mode: "play" };
  function clock() {
    const st = stop(), mode = st.time;
    if (mode === saved.mode && mode !== "window") return;
    if (saved.mode === "play") Object.assign(saved, { t: S.t, playing: S.playing });
    if (mode === "play") { S.loop = null; S.t = saved.t; setPlaying(saved.playing); }
    else if (mode === "window") {
      const win = layers?.entries?.find((l) => l.name === "stretch")?.valid.map(hoursOf);
      if (win?.length !== 2 || !src.ocean?.covers(win[0]) || (S.loop && S.loop[0] === win[0])) return;
      S.loop = win; S.t = clamp(S.t, ...win); setPlaying(true);
    } else {
      S.loop = null; setPlaying(false);
      if (st.at && src.ocean?.covers(hoursOf(st.at))) S.t = hoursOf(st.at);
    }
    saved.mode = mode; jumped = true;
  }
  function reach() {
    const id = stop().id, flows = ["wind", "currents"].includes(id);
    if (dye?.run && dyeFor(id) !== dye.run.ink) washDye();
    if (lab?.active && !flows) lab.close();
    if (cam.map && !flows) setMap(false);
    S.overlay = colours[id] || "none";
    clock(); prepare(id);
    notes.render(); say(); renderTag();
  }

  // ------------------------------------------------------------------ the caption: one voice
  // The most particular thing speaks: a journey's step, the cut, the falling water, the stop.
  const WORDS = { hold: touch ? "Hold" : "Hold the mouse on", tap: touch ? "Tap" : "Click" };
  const LEVELS = [
    [-60, "The shelves begin to dry. They are the drowned edge of the continents, mostly shallower than 200 metres."],
    [-175, "About here the sea stood 20 000 years ago, when ice sheets held its water. This is today's seafloor; the land has shifted a little since."],
    [-1000, "The shelves are dry. The true edge of the continents is out here, where the floor falls away."],
    [-3400, "A mountain chain comes up in the middle of the oceans. It runs around the Earth like the seam of a ball."],
    [-6000, "The wide plains between 3 000 and 6 000 metres are most of the seafloor."],
    [-1e9, "Only the trenches still hold water, where one plate bends down under another."],
  ];
  let spoken = "", cutBefore = false;      // what the caption says now; whether the visitor has made a cut
  const button = (text, fn, props = null) => { const b = el("button", props, text); b.addEventListener("click", fn); return b; };
  function saying() {
    const st = stop(), stats = layers?.stats() || {}, c = cut?.active && !cut.closing ? cut : null;
    if (journey?.step) {
      const p = journey.step;
      return { key: `j${journey.i}`, title: p.title, text: [p.say], live: `${journey.doc.title} · ${journey.i + 1} of ${journey.doc.steps.length}`, acts: () => [
        button(journey.last ? "explore on your own" : "next", () => (journey.last ? endJourney() : journey.go(journey.i + 1)), { class: "main" }),
        journey.i > 0 && button("back", () => journey.go(journey.i - 1)), !journey.last && button("leave", endJourney)] };
    }
    if (c) {
      const z = c.profile.map((p) => p.ground).filter((v) => v < 0), real = c.goal === 1, n = c.quakes.length;
      const below = !c.below ? "" : c.below === n ? " All of them lie deeper than this picture reaches." : ` ${n0(c.below)} of them lie deeper than this picture reaches.`;
      const rings = n ? `The rings are the ${n0(n)} earthquakes of one month (magnitude 4.5 and above) within ${c.quakeKm} km of the cut, at their depth: down to ${n0(Math.max(...c.quakes.map((e) => e[1])))} km.${below}`
        : "No earthquake of the listed month lies near this cut.";
      return { key: `c${c.f.km}${real}${n}`, title: `${km(c.f.km)} through the Earth`, live: "",
        text: [real ? `Nothing is exaggerated now. The ocean is the film along the top. ${rings}`
          : !z.length ? "All of it land. Pull a thread across an ocean to see the water stand on its floor."
            : `The water is ${n0(-z.reduce((a, b) => a + b, 0) / z.length)} m deep on average here and ${n0(-Math.min(...z))} m at most, averaged over ${cellKm()} km and drawn ${n0(c.goal)} times too tall. Its colour only means depth: these data say nothing about the water between the surface and the floor.`],
        acts: () => [button(real ? "tall again" : "true scale", () => c.toScale(real ? c.most : 1), { class: "main" }),
          button("copy as CSV", (e) => { const b = e.currentTarget; navigator.clipboard.writeText(c.csv()).then(() => (b.textContent = "copied"), () => (b.textContent = "the browser refused")); }),
          button("close", closeCut)] };
    }
    if (draining(line.s)) {
      const part = earth?.dry(look.sea), i = LEVELS.findIndex(([z]) => look.sea > z);
      return { key: `d${i}`, title: heightText(look.sea), text: [LEVELS[i][1]],
        live: !Number.isFinite(part) ? "" : `${part < 0.1 ? (100 * part).toFixed(1) : Math.round(100 * part)} % of the seafloor is dry.` };
    }
    const failed = st.needs.some((n) => layers?.errors.has(n)) || (st.needs.length && loadErrors.has("the shaped Earth"));
    const waiting = st.needs.some((n) => !layers?.get(n)) || (st.needs.length > 0 && !earth?.ready);
    let text = [];
    try { text = [st.text(stats, WORDS)].flat(); } catch { /* its numbers are in a layer that has not arrived */ }
    const dry = st.id === "seafloor" || st.id === "level";
    return { key: `s${st.id}${waiting}`, title: st.title, text, live: failed ? "This layer could not be loaded; the notes say why." : waiting ? "fetching…"
      : dry && !cutBefore ? `${WORDS.tap} a place, then pull its mark across the globe to cut the Earth open.` : "",
      acts: () => [st.id === "currents" && button("show me around", () => startJourney())] };
  }
  function say(fresh = false) {
    const m = saying();
    if (m.key !== spoken || fresh) {
      spoken = m.key;
      setChildren($("c-text"), m.text.map((p) => (p === "TALL" ? scrubNumber(stop()) : p)));
      setChildren($("c-do"), (m.acts?.() || []).filter(Boolean));
      frameGlobe();
    }
    if ($("c-title").textContent !== m.title) $("c-title").textContent = m.title;
    if ($("c-live").textContent !== m.live) $("c-live").textContent = m.live;
  }
  // The number in the sentence is itself the control for how tall the surface is drawn.
  function scrubNumber(st) {
    const [, most] = st.tall, n = el("span", { class: "scrub", role: "slider", tabindex: "0", "aria-label": "times too tall", "aria-valuemin": "1", "aria-valuemax": String(most) });
    const set = (v) => {
      v = clamp(v, 1, most);
      const unit = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1);
      S.tall[st.id] = Math.round(v / unit) * unit;
      n.textContent = n0(S.tall[st.id]); n.setAttribute("aria-valuenow", S.tall[st.id]);
    };
    set(S.tall[st.id]);
    let from = null;
    n.addEventListener("pointerdown", (e) => { e.preventDefault(); n.focus(); from = [e.clientX, S.tall[st.id]]; try { n.setPointerCapture(e.pointerId); } catch { /* synthetic */ } });
    n.addEventListener("pointermove", (e) => from && set(from[1] * most ** ((e.clientX - from[0]) / 360)));
    for (const k of ["pointerup", "pointercancel"]) n.addEventListener(k, () => (from = null));
    n.addEventListener("keydown", (e) => {
      const v = S.tall[st.id], k = { ArrowRight: 1.2, ArrowUp: 1.2, ArrowLeft: 1 / 1.2, ArrowDown: 1 / 1.2 }[e.key], to = { Home: 1, End: most }[e.key] ?? (k && (k > 1 ? Math.max(v + 1, v * k) : Math.min(v - 1, v * k)));
      if (to !== undefined) { set(to); e.preventDefault(); e.stopPropagation(); }
    });
    return n;
  }

  // ------------------------------------------------------------------ the place asked about
  const oceanStep = (tH) => {
    const [i0, i1, w] = timeWeights(src.ocean.times, tH);
    return oceanStepLabel(src.ocean.entry.tau_hours, i0, i1, w, src.ocean.covers(tH), fmtTime(src.ocean.times[w < 0.5 ? i0 : i1]));
  };
  // One value in words for the view one is in: [value, what it means].
  function answer(lat, lon) {
    const id = stop().id, at = (n) => layers?.sample(n, lat, lon), none = ["", "land, or no data"], wait = ["…", "loading"];
    if (id === "wind" || id === "currents") {
      const s = id === "currents" ? src.ocean : S.windSrc === "ref" ? src.ref : src.pred;
      if (!s) return ["", "not loaded"];
      const now = s.sample(S.t, lat, lon), uv = now || s.sampleCoarser(S.t, lat, lon)?.uv;
      if (!uv) return wait;
      if (!Number.isFinite(uv[0])) return none;
      const v = Math.hypot(...uv), rough = now ? "" : " · coarse grid";
      if (id === "wind") return [`${v.toFixed(1)} m/s`, (v < 0.05 ? "calm" : `wind from the ${rose(windFromDeg(...uv))}`) + rough];
      return [`${v.toFixed(2)} m/s`, (v < 0.005 ? "still" : `toward the ${rose(currentTowardDeg(...uv))} · ${n0(v * 86.4)} km a day`) + rough];
    }
    const v = at(stop().needs[0]);
    if (!v) return layers?.get(stop().needs[0]) ? none : wait;
    if (id === "touch") return [`${signed(v[S.pushDiff ? 1 : 0], 1)} mW/m²`, S.pushDiff ? "taken back because the water moves" : v[0] >= 0 ? "the wind feeds the current" : "the current works against the wind"];
    if (id === "parting") { const r = v[S.back ? 1 : 0]; return [`× ${Math.exp(3 * r).toFixed(1)} in three days`, `neighbours part, ${r.toFixed(2)} per day${S.back ? ", back in time" : ""}`]; }
    if (id === "hills") return [`${signed(v[0], 2)} m`, "from the model's own level"];
    if (id === "level") return [`${signed(v[1], 1)} m`, "level, against a smooth ellipsoid"];
    return v[0] >= 0 ? [`${n0(v[0])} m up`, `land, averaged over ${cellKm()} km`] : [`${n0(-v[0])} m down`, look.sea > v[0] ? "still under water" : `seafloor, averaged over ${cellKm()} km`];
  }
  // Phones load the coarser elevation, and averages flatten trenches and peaks: say over how much.
  const cellKm = () => Math.round(layers.get("ground").grid.dlat * 111.2);
  function setPicked(ll, full = false) {
    S.picked = ll; S.full = !!ll && full;
    setRotate(); renderTag(); renderInspector();
    if (S.full) { if (sheets.top !== "inspect") sheets.open("inspect"); } else if (sheets.base === "inspect") sheets.close("inspect");
  }
  function renderTag() {
    if (!S.picked) return;
    const [v, m] = answer(...S.picked);
    if ($("tag-value").textContent !== v) $("tag-value").textContent = v;
    if ($("tag-sub").textContent !== m) $("tag-sub").textContent = m;
    $("do-pour").hidden = !pourable();
    $("do-pour").textContent = stop().id === "wind" ? "let smoke go" : "pour dye";
    $("do-cut").hidden = !!cam.map;
  }
  $("do-close").addEventListener("click", () => setPicked(null));
  $("do-more").addEventListener("click", () => setPicked(S.picked, !S.full));
  $("do-pour").addEventListener("click", () => pour(...S.picked, stop().id === "wind" ? 300 : 80));
  $("do-cut").addEventListener("click", () => openCut(offset(...S.picked, -1500, 0), offset(...S.picked, 1500, 0)));   // without a thread: 3 000 km, west to east

  const kv = (k, v) => [el("span", null, k), el("span", null, v)];
  const windText = (uv) => `${f2(Math.hypot(...uv))} m s⁻¹ · ${dirText("from", windFromDeg(...uv))} · u ${f2(uv[0])} v ${f2(uv[1])}`;
  const currentText = (uv) => `${f2(Math.hypot(...uv))} m s⁻¹ · ${dirText("toward", currentTowardDeg(...uv))}`;
  function renderInspector() {
    $("inspect").hidden = !S.full;
    $("do-more").setAttribute("aria-expanded", S.full);
    if (!S.full) return;
    const [lat, lon] = S.picked, rows = [kv("valid", fmtTime(S.t))], v = {};
    $("i-pos").textContent = `${fmtLat(lat)} ${fmtLon(lon)}`;
    for (const k of ["pred", "ref", "ocean"]) if (src[k]) v[k] = src[k].sample(S.t, lat, lon);
    // Until the full-resolution value is here: the coarser one behind the picture, marked as such.
    const waiting = (label, s, show) => {
      const c = s.sampleCoarser(S.t, lat, lon);
      return kv(label, c ? [show(c.uv), el("span", { class: "dim" }, ` · ${c.dlat.toFixed(2)}° mean, ${c.failed ? "full resolution unavailable" : "full resolution loading"}`)] : "loading full resolution…");
    };
    if (src.pred) rows.push(v.pred ? kv("wind pred", windText(v.pred)) : waiting("wind pred", src.pred, windText));
    if (src.ref) rows.push(v.ref ? kv("wind ref", windText(v.ref)) : waiting("wind ref", src.ref, windText));
    if (v.pred && v.ref) rows.push(kv("|pred − ref|", `${f2(Math.hypot(v.pred[0] - v.ref[0], v.pred[1] - v.ref[1]))} m s⁻¹`));
    if (src.ocean) {
      rows.push(!v.ocean ? waiting("current", src.ocean, currentText) : kv("current", Number.isFinite(v.ocean[0]) ? currentText(v.ocean) : "land / no data"));
      rows.push(kv("current is", oceanStep(S.t).text.replace(/^current /, "")));
    }
    // Of the layers, only those already here: asking for a value does not fetch megabytes.
    const at = (n) => layers?.sample(n, lat, lon), g = at("ground"), h = at("height"), p = at("push"), f = at("stretch");
    if (h) rows.push(kv("sea height", `${h[0].toFixed(3)} m · 5 Jan 12 UTC`));
    if (g) rows.push(kv("elevation", `${n0(g[0])} m`), kv("geoid", `${g[1].toFixed(2)} m`));
    if (p) rows.push(kv("wind power", `${p[0].toFixed(1)} mW m⁻² · ${(p[0] - p[1]).toFixed(1)} over still water`));
    if (f) rows.push(kv("stretching", `${f[0].toFixed(3)} per day forward · ${f[1].toFixed(3)} backward`));
    setChildren($("i-body"), el("div", { class: "kv" }, rows));
    drawPointChart(lat, lon);
  }
  function drawPointChart(lat, lon) {
    const c = $("i-chart"), dpr = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    c.width = w * dpr; c.height = h * dpr;
    const g = c.getContext("2d"); g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
    if (!src.pred) { $("i-chart-note").textContent = ""; return; }
    const ts = src.pred.times;
    const sp = (s, i) => { const uv = s.sampleStep(i, lat, lon); return uv ? Math.hypot(uv[0], uv[1]) : NaN; };
    const P = ts.map((_, i) => sp(src.pred, i)), R = src.ref ? ts.map((_, i) => sp(src.ref, i)) : [];
    const ymax = Math.max(1, ...P.filter(Number.isFinite), ...R.filter(Number.isFinite)) * 1.1;
    const missing = [...P, ...R].filter((v) => !Number.isFinite(v)).length;
    const x = (tH) => (t1 > t0 ? ((tH - t0) / (t1 - t0)) * (w - 4) + 2 : 2), y = (v) => h - 3 - (v / ymax) * (h - 8);
    const plot = (vals, col, dash) => {
      g.strokeStyle = col; g.setLineDash(dash); g.lineWidth = 1; g.beginPath();
      let pen = false;   // steps still loading leave a gap, not a line to zero
      vals.forEach((v, i) => { if (!Number.isFinite(v)) { pen = false; return; } if (pen) g.lineTo(x(ts[i]), y(v)); else g.moveTo(x(ts[i]), y(v)); pen = true; }); g.stroke();
    };
    if (R.length) plot(R, "rgba(140,177,196,0.9)", [2, 2]);
    plot(P, "rgba(233,227,211,0.95)", []);
    g.setLineDash([]); g.strokeStyle = "rgba(217,181,107,0.9)";
    g.beginPath(); g.moveTo(x(S.t), 0); g.lineTo(x(S.t), h); g.stroke();
    $("i-chart-note").textContent = `wind speed at this point, 0–${ymax.toFixed(0)} m s⁻¹ · solid: forecast · dashed: reference${missing ? ` · loading ${missing} values` : ""}`;
  }
  $("i-close").addEventListener("click", () => setPicked(S.picked));

  // ------------------------------------------------------------------ dye
  let dyeClock = 0, linger = 0, pouring = null;
  // What can be let go at a stop: smoke into the wind, dye into the water, or nothing.
  const dyeFor = (id) => (id === "wind" ? src.pred && "air" : ["touch", "currents", "parting", "hills"].includes(id) && src.ocean && "water") || null;
  const pourable = () => !cut?.active && !cam.map && !!dyeFor(stop().id);
  const dyeTime = () => (dye.run.frozen ? dye.run.t0 + dyeClock : S.t);
  async function pour(lat, lon, radiusKm) {
    if (!pourable()) return;
    const ink = dyeFor(stop().id), field = ink === "air" ? src.pred : src.ocean, frozen = stop().time === "still", window = stop().time === "window" && S.loop;
    setPicked(null);
    if (lab?.active) lab.close();
    const D = await toLoad(PARTS.dye);
    if (!D) return;
    dye ||= new D.Dye(gl, { n: mobile ? 1000 : 2400 });
    const last = field.times.at(-1), begin = window ? window[0] : frozen ? S.t : clamp(Math.round(S.t), field.times[0], Math.max(field.times[0], last - DYE_HOURS));
    const hours = Math.round(Math.min(DYE_HOURS, last - begin));
    if (hours < 1) return;
    dyeClock = linger = 0;
    if (!frozen) { S.t = begin; S.loop = [begin, begin + hours]; setPlaying(true); jumped = true; }
    const run = dye.pour({ field, lat, lon, km: radiusKm, t0: begin, hours, frozen, ink });
    // Lean in to watch, unless one is close already.
    const close = 1 + Math.max(0.28, (radiusKm / R_KM) * 26) * (phoneMQ.matches ? 1.6 : 1);
    if (!journey && cam.dist > 1.15 * close) cam.flyTo(lat, lon, close, still ? 0.01 : 2.4);
    setRotate();
    await run;
  }
  function washDye() {
    if (!dye?.run) return;
    dye.clear(); $("dye-tag").hidden = true;
    if (stop().time === "play") S.loop = null;
    setRotate();
  }
  $("dye-close").addEventListener("click", washDye);
  // What became of the dye, beside it.
  function dyeTag() {
    const r = dye?.run, box = $("dye-tag");
    if (!r || cut?.active) { box.hidden = true; return; }
    const s = r.error ? null : dye.stats(dyeTime()), at = s ? s.at : [r.lat, r.lon], air = r.ink === "air", p = cam.locate(...at, mats, 1 + liftAt(...at));
    const lost = s && s.share < 0.97 ? ` · ${Math.round(100 * (1 - s.share))} % met land or the edge of the data` : "";
    const t = r.error === "land" ? (air ? "no wind data here" : "land: nothing to pour into") : r.error ? `stopped: ${r.error}`
      : s ? `${Math.round(s.hours)} h · ${km(2 * r.km)} across, now ${km(s.long)} × ${km(s.wide)}${r.frozen ? " · current held still" : ""}${lost}` : "";
    if ($("dye-text").textContent !== t) $("dye-text").textContent = t;
    box.hidden = !p || !t;
    if (p && t) beside(box, p[0], p[1] + 34);
  }

  // ------------------------------------------------------------------ the cut
  let thread = null, quakes = null, asked = 0;
  async function openCut(a, b) {
    const turn = ++asked;
    const C = await toLoad(PARTS.cut), f = C?.cutFrame(a, b);
    if (!f || cam.map) { thread = null; return; }
    await Promise.all([prepare("seafloor"), quakes || PARTS.layers().then((L) => L.loadQuakes()).then((d) => (quakes = d)).catch((e) => console.warn(e.message))]);
    if (turn !== asked || !layers?.get("ground")) { thread = null; say(true); return; }
    if (!cut) {
      cut = new C.Cut(gl, cam);
      cut.quakeKm = C.QUAKE_KM;
      cut.onEnd = () => { setChildren($("rules")); $("probe").hidden = true; setRotate(); say(true); };
    }
    const read = (lat, lon) => { const g = layers.sample("ground", lat, lon), h = layers.sample("height", lat, lon); return { ground: g[0], geoid: g[1], sea_height: h ? h[0] : NaN }; };
    washDye(); setPicked(null); notesOpen(false);
    if (lab?.active) lab.close();
    const near = quakes ? C.quakesNear(f, quakes.events) : [], deep = C.reachDown(f, near);
    cut.below = near.length - C.onWall(deep, near).length;
    cut.open(deep, C.cutProfile(deep, read), near, { share: phoneMQ.matches ? 0.72 : 0.68 });
    cutBefore = true; thread = null;
    document.body.classList.add("cut");
    setRotate(); say(true);
  }
  function closeCut() { asked++; thread = null; cut?.shut(); document.body.classList.remove("cut"); say(true); }
  // Depths beside the wall and the places of its ends.
  function cutLabels() {
    const c = cut, out = [];
    if (c.opened > 0.98 && !c.closing) {
      const { rule } = c, deep = (c.f.depth * EARTH_RADIUS_M) / c.scale, unit = (d) => (rule >= 1000 ? `${n0(d / 1000)} km` : `${n0(d)} m`);
      // Every line of the wall has its number only where there is room for it.
      const [a, b] = [0, -rule].map((d) => c.project(0, d, mats)), gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const each = rule * ([1, 2, 5, 10].find((k) => k * gap >= 13) || 10);
      for (let d = each; d < deep * 0.98 && out.length < 12; d += each) out.push([c.project(0, -d, mats), unit(d), "depth"]);
      for (const [x, p] of [[0, c.profile[0]], [1, c.profile.at(-1)]])
        out.push([c.project(x, 0, mats), `${Math.abs(p.lat).toFixed(0)}°${p.lat < 0 ? "S" : "N"} ${Math.abs(p.lon).toFixed(0)}°${p.lon < 0 ? "W" : "E"}`, x ? "end" : "end left"]);
    }
    const box = $("rules");
    while (box.children.length > out.length) box.lastChild.remove();
    out.forEach(([p, t, k], i) => {
      const n = box.children[i] || box.appendChild(el("span"));
      if (n.textContent !== t) n.textContent = t;
      if (n.className !== k) n.className = k;
      n.style.setProperty("--x", `${p[0].toFixed(1)}px`); n.style.setProperty("--y", `${p[1].toFixed(1)}px`);
    });
  }
  function probe(x, y) {
    const at = cut.opened > 0.9 && mats ? cut.locate(x, y, mats) : null, p = $("probe");
    cut.probe = at ? at.x : null; p.hidden = !at;
    if (!at) return;
    const g = cut.profile[Math.round(at.x * (cut.profile.length - 1))];
    setChildren(p, el("b", null, g.ground < 0 ? `seafloor ${n0(-g.ground)} m down` : `land, ${n0(g.ground)} m up`), el("div", null, `${fmtLat(g.lat)} ${fmtLon(g.lon)} · ${km(g.km)} along`));
    beside(p, x, y);
  }
  // Put a label beside a point, kept on the screen.
  function beside(n, x, y) {
    const w = n.offsetWidth, h = n.offsetHeight, right = innerWidth - (phoneMQ.matches ? 40 : 8);
    let left = x + 16 + w > right ? x - 16 - w : x + 16;
    // Upright phones have no room at the sides. Always the same choice, or a label would jump about as its text changes.
    if (left < 8 || (phoneMQ.matches && !onSide())) { left = x - w / 2; y += (y + h + 24 < innerHeight * 0.7 ? 1 : -1) * (h / 2 + 18); }
    n.style.setProperty("transform", `translate(${clamp(left, 8, Math.max(8, right - w)).toFixed(1)}px, ${clamp(y - h / 2, 8, Math.max(8, innerHeight - h - 8)).toFixed(1)}px)`);
  }

  // ------------------------------------------------------------------ journeys and the lab
  // Fetch an optional part; if that fails say so and go on without it.
  async function toLoad(load) {
    try { return await load(); } catch (e) { console.warn(e); loadErrors.set("an instrument", `could not be loaded (${e.message})`); trouble(); return null; }
  }
  // What a journey may do; the same things a visitor can.
  const settled = (going) => new Promise((ok) => { const f = () => (!going() || (line.s === line.goal && !cam.fly) ? ok() : requestAnimationFrame(f)); f(); });
  const stage = {
    line: (s) => line.go(s, true),
    look: (lat, lon, dist) => cam.flyTo(lat, lon, phoneMQ.matches ? 1 + (dist - 1) * 1.7 : dist, still ? 0.01 : 2.6),
    time: (iso) => { const t = hoursOf(iso); if (primary && t >= t0 && t <= t1) { S.t = saved.t = t; jumped = true; } },
    pour: async (lat, lon, r) => { const i = journey?.i, here = () => journey?.i === i; await settled(here); if (here()) pour(lat, lon, r); },
    cut: openCut, scale: (k) => cut?.toScale(k === "true" ? 1 : cut.most),
    clear: () => { washDye(); if (cut?.active) closeCut(); setPicked(null); }, say: () => say(true),
  };
  async function startJourney(id = "descent") {
    const made = await toLoad(async () => { const J = await PARTS.journey(); return new J.Journey(await J.loadJourney(id), stage); });
    if (!made) return;
    if (lab?.active) lab.close();
    notesOpen(false);
    journey = made; setRotate(); journey.go(0);
  }
  function endJourney() { journey = null; setRotate(); if (cut?.active) closeCut(); else say(true); }

  const makeLab = lazy(async () => {
    const { Lab } = await PARTS.lab();
    lab = new Lab({ gl, src, S, cam, onChange: (what) => {
      jumped = true;
      document.body.classList.toggle("lab", lab.active);
      $("lab").dataset.mode = lab.mode;
      if (lab.active) { setPicked(null); dye?.clear(); line.go(indexOf(lab.mode === "wind" ? "wind" : "currents")); }
      setRotate();
      // Phones: the sheet comes up to choose an experiment and steps aside to watch one.
      if (what === "mode" && sheets.base !== "lab") sheets.open("lab");
      if (what === "release") sheets.open("lab", "peek");
      if (what === "close") sheets.close("lab");
      if (what === "release") setPlaying(true);
      if (what === "time") setPlaying(false);
      if (what === "mode" || what === "close") { notes.render(); say(); }
    } });
    // Half the free width or height beside the panels, as a share of half the screen height, less a margin.
    lab.share = () => {
      const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
      if (!phoneMQ.matches) return 0.7 * Math.min(1, Math.max(0.5, (w - 800) / h));
      const { height, side } = sheets.room();
      return (0.75 * Math.min(side ? w * 0.54 : w, side ? height : height * 0.7)) / h;
    };
    return lab;
  });
  async function openLab(mode) {
    const l = await toLoad(makeLab);
    if (!l) return;
    notesOpen(false); closeCut(); l.open(mode);
  }
  $("lab-open").disabled = !src.ocean && !src.pred;
  $("lab-open").addEventListener("click", () => (lab?.active ? lab.close() : openLab(stop().id === "wind" ? "wind" : "ocean")));

  // ------------------------------------------------------------------ notes and their controls
  const notes = new Notes({ S, W, src, cam, fmtTime, t0, t1, met: W?.m.metrics?.wind10m, layers: () => layers, ramps: () => earthRamps, stop: () => stop().id });
  const choose = (pairs, value) => { for (const [id, v] of pairs) { $(id).classList.toggle("on", v === value); $(id).setAttribute("aria-pressed", v === value); } };
  const segment = (pairs, set) => { for (const [id, v] of pairs) $(id).addEventListener("click", () => { set(v); choose(pairs, v); notes.render(); renderTag(); }); };
  const SOURCES = [["src-pred", "pred"], ["src-ref", "ref"], ["src-both", "both"]];
  const setSrc = (k) => {
    if (k !== "pred" && !src.ref) return;
    S.windSrc = k; choose(SOURCES, k);
    if (k === "both") { refLayer ||= new ParticleLayer(gl, windOpts); windLayer.reset(); refLayer.reset(); }
    jumped = true;
  };
  segment(SOURCES, setSrc);
  if (!src.ref) $("src-ref").disabled = $("src-both").disabled = true;
  segment([["push-power", false], ["push-diff", true]], (v) => (S.pushDiff = v));
  segment([["part-fwd", false], ["part-bwd", true]], (v) => (S.back = v));
  $("overlay").addEventListener("change", (e) => { S.overlay = colours[stop().id] = e.target.value; notes.render(); });
  // Divider between forecast (left) and reference (right): one camera, one clock.
  let split = 0.5;
  const setSplit = (x) => {
    split = clamp(x, 0.02, 0.98);
    $("split").style.setProperty("--x", `${split * 100}%`);
    $("split-bar").setAttribute("aria-valuenow", Math.round(split * 100));
  };
  $("split-bar").addEventListener("pointerdown", (e) => { e.target.setPointerCapture(e.pointerId); e.preventDefault(); e.target.focus(); });
  $("split-bar").addEventListener("pointermove", (e) => { if (e.target.hasPointerCapture(e.pointerId)) setSplit(e.clientX / innerWidth); });
  $("split-bar").addEventListener("keydown", (e) => {
    const d = { ArrowLeft: -0.02, ArrowRight: 0.02 }[e.code];
    if (d) { setSplit(split + d); e.preventDefault(); e.stopPropagation(); }
  });
  // The globe turns only while nobody is looking at anything in particular.
  function setRotate() { cam.autoRotate = $("autorot").checked && !still && !lab?.active && !S.picked && !dye?.run && !journey && !cut?.active; }
  const VIEWS = [["view-map", true], ["view-globe", false]];
  function setMap(on) {
    if (on) { washDye(); closeCut(); setPicked(null); }
    cam.setFlat(on); choose(VIEWS, on); notes.render(); jumped = true;
  }
  segment(VIEWS, setMap);
  if (q.get("autorot") === "0") $("autorot").checked = false;
  $("autorot").addEventListener("change", setRotate);

  // ------------------------------------------------------------------ layout
  const panels = { notes: { box: $("notes") }, lab: { box: $("lab"), base: true, peek: true }, inspect: { box: $("inspect"), base: true } };
  const onSide = () => innerHeight <= 520 && innerWidth >= innerHeight;   // as in style.css
  const sheets = new Sheets(panels, {
    room: () => ({ height: $("time").offsetTop - $("mast").offsetHeight * !onSide(), side: onSide() }),
    onClose: (name) => { if (name === "inspect") setPicked(S.picked); else if (name === "lab") lab.close(); else notesOpen(false); },
    onChange: () => { document.body.classList.toggle("sheet-up", !!sheets.top); frameGlobe(); },
  });
  function notesOpen(on) {
    if (on === document.body.classList.contains("notes")) return;
    document.body.classList.toggle("notes", on);
    for (const id of ["c-notes", "honest"]) $(id).setAttribute("aria-expanded", on);
    if (on) { notes.render(true); sheets.open("notes"); } else sheets.close("notes");
  }
  for (const id of ["c-notes", "honest"]) $(id).addEventListener("click", () => notesOpen(!document.body.classList.contains("notes")));
  $("n-close").addEventListener("click", () => notesOpen(false));

  let aim = null;             // where cam.shift is going
  let fitted = 0;             // distance at which the globe fits; followed until the visitor zooms
  const ROPE = 34;            // px the sounding line takes at the right edge of a phone
  // Measure what covers the globe, centre the globe in the rest, and fit it to the screen.
  function frameGlobe(now = false) {
    if (!phoneMQ.matches) { cam.shift = [0, 0]; aim = null; return; }
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, side = onSide();
    const head = $("mast").offsetHeight, bar = $("time").offsetTop, box = sheets.top && panels[sheets.top].box;
    const root = document.documentElement.style;
    root.setProperty("--bar", `${h - bar}px`);
    root.setProperty("--head", `${head}px`);
    let x = (w - ROPE) / 2, top = head, bottom = $("caption").offsetTop;
    if (side) { top = 0; bottom = h; x = box ? (w - box.offsetWidth) / 2 : (w + $("caption").offsetWidth - ROPE) / 2; }
    else if (box) bottom = Math.max(head + 0.2 * h, bar - box.offsetHeight);
    aim = [(2 * x) / w - 1, 1 - (top + bottom) / h];
    if (now) cam.shift = [...aim];
    const fit = cam.fitDistance(0.94, Math.min(w - ROPE, side ? h : 0.7 * h - head) / h);
    cam.maxDist = Math.max(12, fit * 1.25);
    if (!fitted || Math.abs(cam.dist - fitted) < 1e-6) cam.dist = fit;
    fitted = fit;
  }
  function arrange() {
    if (!phoneMQ.matches) { fitted = 0; cam.maxDist = 12; }
    setRotate(); sheets.refresh(); frameGlobe(true);
  }
  phoneMQ.addEventListener("change", arrange);
  addEventListener("resize", () => { if (phoneMQ.matches) { sheets.refresh(); frameGlobe(true); } });
  const seen = new ResizeObserver(() => frameGlobe());
  for (const n of [$("mast"), $("time"), $("caption"), ...Object.values(panels).map((p) => p.box)]) seen.observe(n);

  // ------------------------------------------------------------------ time
  const scrub = $("scrub"), play = $("play");
  const span = () => S.loop || [t0, t1];
  const timed = () => (["play", "window"].includes(stop().time) || !!lab?.active) && !cut?.active;
  function setPlaying(p) { S.playing = p && t1 > t0; play.textContent = S.playing ? "❚❚" : "▶"; }
  const go = (t) => { S.t = clamp(t, ...span()); setPlaying(false); jumped = true; };
  setPlaying(S.playing);
  play.addEventListener("click", () => setPlaying(!S.playing));
  S.speed = +$("speed").value;                          // browsers restore form state on reload
  $("speed").addEventListener("change", (e) => (S.speed = +e.target.value));
  scrub.addEventListener("input", () => { const [a, b] = span(); go(a + (b - a) * (+scrub.value / 10000)); });

  // ------------------------------------------------------------------ keys
  // Escape puts away what is on top, one thing at a time.
  function putAway() {
    if (cut?.active) { if (journey) endJourney(); else closeCut(); } else if (journey) endJourney(); else if (S.full) setPicked(S.picked);
    else if (S.picked) setPicked(null); else if (dye?.run) washDye(); else notesOpen(false);
  }
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") { putAway(); return; }
    if (["INPUT", "SELECT"].includes(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === "Space") { if (e.target.tagName === "BUTTON") return; e.preventDefault(); if (timed()) setPlaying(!S.playing); }
    const step = primary?.times.length > 1 ? primary.times[1] - primary.times[0] : 1;
    if (e.code === "ArrowRight" && timed()) go(S.t + step);
    if (e.code === "ArrowLeft" && timed()) go(S.t - step);
    if (!e.defaultPrevented && !e.target.closest?.("#notes, #lab, #inspect") && line.key(e)) e.preventDefault();
    if (e.key === "h") document.body.classList.toggle("export");
  });

  // ------------------------------------------------------------------ hands on the globe
  // Tap: ask. Hold: pour. Pull the mark: cut. Anything else turns the globe (camera.js).
  const liftAt = (lat, lon) => (mats?.earth ? earth.lift(lat, lon, mats.earth) : 0);
  const pickAt = (x, y) => mats && cam.pick(x, y, mats.inv, mats.eye, mats.earth ? liftAt : null);
  const pinAt = () => S.picked && mats && cam.locate(...S.picked, mats, 1 + liftAt(...S.picked));
  cam.onTap = (x, y) => {
    if (!mats) return;
    if (cut?.active) { probe(x, y); return; }
    if (phoneMQ.matches && sheets.over) { notesOpen(false); return; }   // a tap on the globe puts the notes away
    const ll = pickAt(x, y);
    if (lab?.active) { if (ll) lab.click(ll[0], ll[1]); } else setPicked(ll);
  };
  // A thread from one place to another; letting go cuts along it.
  function pull(from) {
    let to = null;
    return {
      move: (x, y) => {
        to = pickAt(x, y) || to;
        if (!to) return;
        const far = R_KM * angleBetween(from, to);
        thread = arc(from, to);
        $("probe").hidden = false; $("tag").classList.add("away");
        setChildren($("probe"), far < 300 ? `${km(far)} · pull further` : `${km(Math.min(far, 11000))} · let go to cut`);
        beside($("probe"), x, y);
        if (far > 250) prepare("seafloor");
      },
      end: (x, y, cancelled) => { $("probe").hidden = true; $("tag").classList.remove("away"); if (cancelled || !to) thread = null; else openCut(from, to); },
    };
  }
  const nearPin = (x, y, reach) => { const p = !cut?.active && !cam.map && !lab?.active ? pinAt() : null; return !!p && Math.hypot(x - p[0], y - p[1]) < reach; };
  cam.onPress = (x, y, finger) => (nearPin(x, y, finger ? 30 : 16) ? pull(S.picked) : null);
  cam.onHold = (x, y) => {
    const at = pickAt(x, y);
    if (!at || lab?.active || cut?.active || cam.map) return null;
    navigator.vibrate?.(12);
    if (!pourable()) { setPicked(at); return pull(at); }
    pouring = { at, began: performance.now(), air: dyeFor(stop().id) === "air" };
    PARTS.dye().catch(() => { /* pour() will say so */ });
    return { move: (px, py) => { pouring.at = pickAt(px, py) || pouring.at; }, end: (px, py, cancelled) => { const p = pouring, r = pourKm(); pouring = null; if (!cancelled) pour(...p.at, r); } };
  };
  const pourKm = () => (pouring.air ? 3 : 1) * clamp(30 * Math.exp((performance.now() - pouring.began) / 900), 30, 300);     // held longer, larger
  canvas.addEventListener("pointermove", (e) => {
    if (cut?.active) { if (!e.buttons) probe(e.clientX, e.clientY); return; }
    if (!mats || e.pointerType === "touch") return;                 // a finger has no hover
    S.hover = pickAt(e.clientX, e.clientY);
    canvas.classList.toggle("grip", nearPin(e.clientX, e.clientY, 16));
  });
  canvas.addEventListener("pointerleave", () => (S.hover = null));
  // Left alone, the page shows only the Earth, its caption and where the data come from.
  let lastHand = performance.now();
  for (const k of ["pointermove", "pointerdown", "keydown", "wheel", "focusin"]) addEventListener(k, () => { lastHand = performance.now(); document.body.classList.remove("idle"); }, { passive: true });

  // ------------------------------------------------------------------ frame loop
  // Phones draw at up to 2 device pixels per CSS pixel: more costs time and shows little. If
  // even that stays below 25 frames/s for two seconds, the next step down is used from then on.
  // Trails and tracks are sized in CSS pixels, so they keep their width at every step.
  const DENSITY = [2, 1.5, 1.2, 1];
  let density = 0, slow = 0;
  function govern(dt, now) {
    if (!touch || now < started + 5000 || density === DENSITY.length - 1) return;
    slow = dt > 0.04 ? slow + dt : Math.max(0, slow - 2 * dt);
    if (slow > 2) { density++; slow = 0; }
  }
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, DENSITY[density]);
    for (const l of [windLayer, refLayer, oceanLayer]) if (l) l.width = touch && dpr > 1 ? 1.2 * dpr : 0;
    if (lab) lab.px = touch ? dpr : 1;
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  // Where the picture comes from and that it is not now: always on screen, and only what is drawn.
  let credited = null;
  function honest() {
    const name = (s) => String(s || "external").split(/[(,]/)[0].trim(), c = cut?.active ? cut : null;
    const solid = !cam.map && earth?.ready && (look.body || c), both = S.windSrc === "both" || S.overlay === "werror";
    const month = (t) => new Date(t).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
    const wind = [(S.windSrc !== "ref" || both) && src.pred && `${(W.m.model?.name || "model").replaceAll("_", " ")} wind`,
      (S.windSrc === "ref" || both) && src.ref && `${name(src.ref.entry.source)} wind`].filter(Boolean);
    const [names, when] = credit(solid ? look : { ...look, weights: {} }, { wind, ocean: src.ocean && name(src.ocean.entry.source), cut: !!c,
      quakes: c && c.goal === 1 && c.quakes.length ? [...new Set([quakes.first, quakes.last].map(month))].join(" to ") : "",
      buoys: lab?.active && lab.mode === "drifters", month: primary ? month(primary.times[0] * H) : "", live: W?.m.mode === "live" });
    const key = [...names, when].join("|");
    if (key === credited) return;
    credited = key;
    setChildren($("honest"), names.join(" · "), names.length > 0 && " · ", names.length > 0 && el("span", { class: "warn" }, when));
  }
  trouble();
  if (W || O) setStatus("");
  else if (loadErrors.size) setStatus([...loadErrors].map(([k, v]) => `${k} ${v}`).join("\n"), true);   // otherwise "No forecast artifacts" stays
  look = lookAt(line.s, S.tall);
  notes.render(); honest(); say(); arrange(); line.lately();
  const started = performance.now();
  let last = started, lastUI = 0;
  function tick(dt) {
    if (dye?.run?.frozen) { dyeClock += S.speed * dt; if (dye.run.done >= dye.run.hours && dyeClock > dye.run.hours + 8) dyeClock = 0; }
    if (!S.playing) return;
    const [a, b] = span(), run = dye?.run && !dye.run.frozen && !dye.run.error ? dye.run : null;
    if (run && run.done < run.hours && S.t >= run.t0 + run.done - 0.5) return;       // the dye is still being computed
    if (run && S.t >= b && (linger += dt) < 1.6) return;                             // look at where it ended
    S.t += S.speed * dt;
    if (S.t > b && run && !linger) S.t = b;
    else if (S.t > b || S.t < a) { S.t = a; linger = 0; jumped = true; }
  }
  const field = (b, o) => ({ soA: b.so, a0: b.f0, a1: b.f1, w: b.w, grid: b.grid, dims: b.dims, ...o });
  const windSpeed = (b) => field(b, { mode: 1, ramp: ramps.wind, max: 25, alpha: 0.8 });
  function colourOf(wb, ob) {
    if (S.overlay === "wspeed" && wb) return windSpeed(wb);
    if (S.overlay === "rossby" && ob) return field(ob, { mode: 4, ramp: ramps.rossby, max: ROSSBY_MAX, alpha: 0.9 });
    if (S.overlay === "cspeed" && ob) return field(ob, { mode: 1, ramp: ramps.current, max: 1.5, alpha: 0.8 });
    if (S.overlay !== "werror" || !src.pred || !src.ref) return null;
    const a = src.pred.bind(S.t), b = src.ref.bind(S.t);
    return a && b ? field(a, { mode: 2, soB: b.so, b0: b.f0, b1: b.f1, ramp: ramps.error, max: ERROR_MAX, alpha: 0.85 }) : null;
  }
  function frame(now) {
    if (contextLost) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    line.update(dt);
    tick(dt);
    cut?.update(dt, still);
    look = lookAt(line.s, S.tall);
    if (jumped) { windLayer.clearTrails(); refLayer?.clearTrails(); oceanLayer.clearTrails(); jumped = false; }
    cam.update(dt, now);
    if (aim) { const k = 1 - Math.exp(-dt * 12); cam.shift = cam.shift.map((v, i) => v + (aim[i] - v) * k); }
    govern(dt, now);
    resize();
    // Close in, particles start only around the view and drift less a frame, so trails stay
    // smooth curves; phones have few particles and do this from further out.
    const near = touch ? cam.visibleCap() : cam.height < 1 ? cam.visibleCap(3, 1.7) : null;
    for (const l of [windLayer, refLayer, oceanLayer]) if (l) { l.near = near; l.slow = Math.min(1, cam.height / 0.7); }
    const dtScale = clamp(dt * 60, 0.5, 2), windOn = look.wind > 0.02 && !!src.pred, oceanOn = look.ocean > 0.02 && !!src.ocean;
    const back = lab?.active || dye?.run ? (near ? (touch ? 0.25 : 0.35) : 0.45) : 1;            // tracks and dye stand out
    const windSrc = S.windSrc === "ref" ? src.ref : src.pred, err = S.overlay === "werror";
    const compare = S.windSrc === "both" && stop().id === "wind" && windOn && !cut?.active;
    if ($("split").hidden === compare) $("split").hidden = !compare;
    // Load and bind a field only when something on screen uses it.
    const pace = { playing: S.playing, speed: S.speed };
    const use = (f, shown, all = false) => { if (f && (shown || all || f.needNative)) f.update(S.t, { ...pace, all }); };
    if (!S.picked) for (const f of [src.pred, src.ref, src.ocean]) f?.stopSampling();
    use(src.pred, err || (windSrc === src.pred && windOn), S.full);
    use(src.ref, err || compare || (windSrc === src.ref && windOn), S.full);
    use(src.ocean, oceanOn);
    const wb = windOn ? windSrc.bind(S.t) : null, rb = compare ? src.ref.bind(S.t) : null, ob = oceanOn ? src.ocean.bind(S.t) : null;
    if (src.ocean && !oceanOn) src.ocean.releaseGPU();
    // Compared layers step together or not at all, so their particles stay paired.
    if (wb && (!compare || rb)) windLayer.step(wb, dtScale);
    if (wb && rb) refLayer.step(rb, dtScale);
    if (ob) oceanLayer.step(ob, dtScale);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.016, 0.024, 0.039, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    mats = cam.matrices(canvas.width / canvas.height);
    // The shaped Earth when the stop or the cut needs it; else the plain globe, which costs less.
    const solid = !cam.map && earth?.ready && (look.body || cut?.active);
    if (solid) mats.earth = earth.shape(look, cut?.active ? cut.notch : null, cut?.active ? cut.flat : 0);
    const px = canvas.width / (canvas.clientWidth || 1), bare = solid ? look.weights.floor : 0;
    const scene = (colour, wl, wf) => {
      if (solid) earth.draw(mats, look.weights, { back: S.back ? 1 : 0, diff: S.pushDiff ? 1 : 0, px });
      else globe.draw(mats, colour);
      globe.drawLines(mats, colour && !solid ? { coast: 0.7, graticule: 0.05 } : { coast: 0.5 - 0.25 * bare, graticule: 0.06 * (1 - bare) });
      if (ob) oceanLayer.draw(mats, 0.9 * look.ocean * back);
      if (wf) wl.draw(mats, 0.9 * look.wind * back);
    };
    const colour = colourOf(wb, ob);
    if (compare) {        // the same view twice, each half scissored to its own wind
      const x = Math.round(split * canvas.width);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, x, canvas.height);
      scene(colour, windLayer, wb);
      gl.scissor(x, 0, canvas.width - x, canvas.height);
      scene(S.overlay === "wspeed" ? (rb ? windSpeed(rb) : null) : colour, refLayer, rb);
      gl.disable(gl.SCISSOR_TEST);
    } else scene(colour, windLayer, wb);
    if (dye?.run && !cut?.active) dye.draw(mats, dyeTime(), canvas.height / (2 * Math.tan(FOV / 2) * cam.height), px);
    lab?.draw(mats, canvas.width, canvas.height);
    if (thread) globe.drawPath(mats, thread, [1, 0.93, 0.8, 0.9]);
    if (pouring) globe.drawPath(mats, circle(...pouring.at, pourKm()), [1, 0.6, 0.45, 0.95]);
    if (cut?.active) { cut.draw(mats, px); cutLabels(); }
    const pin = cut?.active ? null : pinAt();
    if ($("pin").hidden === !!pin) $("pin").hidden = $("tag").hidden = !pin;
    if (pin) { $("pin").style.setProperty("transform", `translate(${pin[0].toFixed(1)}px, ${pin[1].toFixed(1)}px)`); beside($("tag"), pin[0], pin[1]); }

    if (now - lastUI > 120) {  // throttle DOM updates
      lastUI = now;
      document.body.classList.toggle("idle", now - lastHand > 8000 && !cam.held);
      const [a, b] = span();
      $("time").classList.toggle("off", !timed());
      if (b > a) scrub.value = String(Math.round(((S.t - a) / (b - a)) * 10000));
      setChildren($("t-label"), dye?.run && !dye.run.frozen ? `${Math.round(S.t - dye.run.t0)} h after` : fmtDay(S.t),
        ob && oceanStep(S.t).warn ? el("span", { class: "warn" }, " · current held") : null);
      lab?.render();
      honest(); say(); renderTag(); dyeTag();
      if (S.full) renderInspector();
      if (document.body.classList.contains("notes")) {
        notes.render(); notes.spark();
        const parts = stop().time === "none" ? [] : [`Shown: ${fmtTime(S.t)}`];
        if (windOn && W) parts.push(`lead +${(S.t - hoursOf(W.m.init_time)).toFixed(0)} h`);
        if (oceanOn) parts.push(oceanStep(S.t).text + (!src.ocean.shown ? ", loading" : src.ocean.shown.factor > 1 ? `, ${src.ocean.shown.dlat.toFixed(2)}° mean` : ""));
        if (parts.length) parts.push("interpolated linearly between steps");
        if (cam.map && S.hover) parts.push(`shapes stretched ${stretch(...S.hover).toFixed(1)}× under the pointer`);
        $("t-detail").textContent = parts.join(" · ");
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  // For the checks in scripts/ and for the console.
  window.__pelagos = { S, src, cam, windLayer, oceanLayer, gl, pool, globe, sheets, line, notes, setMap, setSrc, setSplit, setPicked, pour, openCut, closeCut, openLab, startJourney, notesOpen, PARTS };
  for (const [k, get] of Object.entries({ refLayer: () => refLayer, lab: () => lab, layers: () => layers, earth: () => earth, dye: () => dye, cut: () => cut, journey: () => journey, mats: () => mats, look: () => look }))
    Object.defineProperty(window.__pelagos, k, { get });
  // ?lab=…&at=…&t=… repeats a release, ?stop=hills opens at a depth, ?journey=descent starts one.
  if (q.has("lab")) toLoad(makeLab).then((l) => l?.openLink());
  else if (q.has("journey")) startJourney(q.get("journey"));
  else if (indexOf(q.get("stop")) >= 0) line.go(indexOf(q.get("stop")));
}

main().catch((e) => { console.error(e); setStatus(String(e.message || e), true); });
