// Pelagos viewer: wires artifacts, globe, particle layers, timeline and inspector.
import { createContext, rgbaTexture } from "./gl.js";
import { Globe, loadBasemap } from "./globe.js";
import { ParticleLayer } from "./particles.js";
import { Camera } from "./camera.js";
import { RAMPS, rampTexels, rampCSS } from "./colormap.js";
import { loadManifest, loadField } from "./artifact.js";
import { loadWebIndex } from "./webindex.js";
import { StreamedField, WebProvider, WholeFieldProvider } from "./stream.js";
import { DecodePool } from "./decode-pool.js";
import { timeWeights } from "./sample.js";
import { fmtLat, fmtLon, fmtBearing, windFromDeg, currentTowardDeg } from "./geo.js";
import { el, setChildren, oceanStepLabel, chartFont } from "./ui.js";
import { Sheets, PHONE } from "./sheets.js";
import { Lab } from "./lab.js";
import { stretch, CENTRE } from "./projection.js";

// "from 270°" / "toward 045°", or "calm" when the vector has no direction.
const dirText = (word, deg) => (Number.isFinite(deg) ? `${word} ${fmtBearing(deg)}` : "calm");

const $ = (id) => document.getElementById(id);
const H = 3.6e6;
const hoursOf = (iso) => Date.parse(iso) / H;
const fmtTime = (h) => new Date(h * H).toISOString().slice(0, 16).replace("T", " ") + " UTC";
// Same scale as the M2 error maps (scripts/evaluate_graphcast.py VMAX).
const ERROR_MAX = 12;
// |zeta / f| of the 0.24° surface currents: 95th percentile 0.20, 99th 0.38.
const ROSSBY_MAX = 0.4;
const KIND_LABEL = {
  local_prediction: "local prediction", reanalysis: "reanalysis", analysis: "analysis / model forecast",
  external_forecast: "external forecast", observed: "observed",
};

function setStatus(msg, err = false) {
  const s = $("status");
  s.textContent = msg || "";
  s.classList.toggle("err", err);
  s.hidden = !msg;
}

const MB = 1024 * 1024;

// Returns {m, sources: {"name.role": StreamedField}}. Prefers the streamed web derivative;
// a local research artifact without one is decoded whole, then served through the same
// interface. `budget` gives the CPU/GPU cache sizes per field.
async function openArtifact(gl, item, pool, budget, onError) {
  const base = `artifacts/${encodeURIComponent(item.id)}`;
  const sources = {};
  let m;
  if (item.web) {
    m = await loadWebIndex(`${base}/web`);
    const provider = new WebProvider(`${base}/web`, pool);
    for (const f of m.fields)
      sources[`${f.name}.${f.role}`] = new StreamedField(gl, { provider, entry: f, grid: m.grid, levels: f.levels,
        times: m.valid_times.map(hoursOf), ...budget, onError: (e, info) => onError(f, e, info) });
  } else {
    m = await loadManifest(base);
    for (const e of m.fields) {
      setStatus(`loading ${m.artifact_id} · ${e.file}`);
      const field = await loadField(base, e);
      sources[`${e.name}.${e.role}`] = new StreamedField(gl, { provider: new WholeFieldProvider(field), entry: e, grid: m.grid,
        levels: [{ factor: 1, grid: m.grid }], times: m.valid_times.map(hoursOf), ...budget, onError: (x, info) => onError(e, x, info) });
    }
  }
  return { m, sources };
}

function pickArtifacts(cat) {
  const q = new URLSearchParams(location.search);
  const has = (a, name) => a.fields.some((f) => f.name === name);
  const winds = cat.artifacts.filter((a) => has(a, "wind10m")).sort((a, b) => b.n_times - a.n_times);
  const oceans = cat.artifacts.filter((a) => has(a, "current_surface")).sort((a, b) => b.n_times - a.n_times);
  const byId = (k) => cat.artifacts.find((a) => a.id === q.get(k)) || null;
  const wind = q.get("wind") === "none" ? null : q.get("wind") ? byId("wind") : winds[0];
  let ocean = q.get("ocean") ? byId("ocean") : null;
  if (!q.get("ocean") && oceans.length) {
    // Prefer the ocean artifact overlapping the wind window most.
    const w0 = wind ? hoursOf(wind.first_time) : -Infinity, w1 = wind ? hoursOf(wind.last_time) : Infinity;
    const ov = (a) => Math.min(w1, hoursOf(a.last_time)) - Math.max(w0, hoursOf(a.first_time));
    ocean = [...oceans].sort((a, b) => ov(b) - ov(a) || b.n_times - a.n_times)[0];
  }
  return { wind, ocean };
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
  const globe = new Globe(gl, basemap, { int16: true, landSize: mobile ? [2048, 1024] : [4096, 2048] });
  const ramps = Object.fromEntries(Object.entries(RAMPS).map(([k, v]) => [k, rgbaTexture(gl, rampTexels(v))]));
  const pick = pickArtifacts(cat);
  if (!pick.wind && !pick.ocean) {
    setStatus("No forecast artifacts found.\nGenerate one (scripts/run_graphcast.py, scripts/fetch_hycom.py)\n" +
              "or download one, place it in artifacts/<id>/, and reload.", true);
  }
  const pool = new DecodePool();
  const loadErrors = new Map();   // field name -> message, shown in the layer note
  const onError = (f, e, info) => {
    console.warn(`${f.name}.${f.role} step ${info.step} (1/${info.factor}):`, e.message);
    if (info.fatal) { loadErrors.set(`${f.name}.${f.role}`, e.message); layerNote(); }
  };
  // Wind: the whole 10-day field is ~10 MB, so every step may stay resident. Ocean: 4.3 MB
  // per native step; phones draw the 0.48° level and fetch native slices only to inspect.
  // One unreadable artifact must not take the other down with it.
  const failed = [];
  const open = (item, budget) => openArtifact(gl, item, pool, budget, onError).catch((e) => {
    console.warn(`${item.id}:`, e.message);
    failed.push(`${item.id} could not be opened (${e.message})`);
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
  const S = {
    t: t0, playing: t1 > t0, speed: 6,
    wind: !!src.pred, ocean: !!src.ocean, windOp: 0.9, oceanOp: 0.9,
    overlay: "none", windSrc: "pred", picked: null, hover: null,
    loop: null,   // [t0, t1] the clock repeats while a release is shown
  };
  const q = new URLSearchParams(location.search);
  if (q.get("export") === "1") document.body.classList.add("export");

  // ------------------------------------------------------------------ provenance
  // All manifest strings are untrusted: rendered as text nodes only (ui.js).
  function provenance() {
    const lines = [];
    const sep = " · ";
    const wind = W && (!lab?.active || shows("wind")), ocean = O && (!lab?.active || shows("ocean"));
    if (wind) {
      const m = W.m;
      lines.push([el("b", null, "wind 10 m"), sep, m.model?.name || "model", sep,
                  KIND_LABEL[src.pred.entry.kind], sep,
                  `init ${fmtTime(hoursOf(m.init_time))}`, sep, `${m.valid_times.length} × ${m.model?.step_hours ?? "?"} h`, sep,
                  el("span", { class: "warn" }, m.mode === "live" ? "live" : "historical, not live")]);
      if (src.ref) lines.push([el("b", null, "reference"), sep, src.ref.entry.source || "reanalysis", sep,
                               KIND_LABEL[src.ref.entry.kind]]);
      const run = m.run || {};
      lines.push([`run · ${run.device || run.backend || "?"} · pelagos ${String(run.pelagos_commit || "?").slice(0, 10)} · ${m.artifact_id}`]);
    }
    if (ocean) {
      const e = src.ocean.entry;
      lines.push([el("b", null, "current 0 m"), sep, e.source || "external", sep, KIND_LABEL[e.kind], sep,
                  "external, not a Pelagos prediction"]);
    }
    if (wind && ocean) lines.push(["independent fields shown together · not a coupled atmosphere–ocean simulation"]);
    setChildren($("prov-lines"), lines.map((l) => el("div", null, l)));
    // Phones: two short lines on screen, the rest in the sources sheet.
    const short = (s) => String(s || "external").split(/[(,]/)[0].trim();
    setChildren($("prov-short"),
      el("div", null, [wind && `${W.m.model?.name || "model"} wind`, ocean && `${short(src.ocean.entry.source)} currents`].filter(Boolean).join(" · ")),
      el("div", null, wind && el("span", { class: "warn" }, W.m.mode === "live" ? "live" : "historical, not live"),
        wind && ocean ? " · not a coupled simulation" : ocean && "external, not a Pelagos prediction"));
  }

  // ------------------------------------------------------------------ legend
  // The lab shows only the flow its experiment is about; the layer switches keep their state.
  let lab = null;
  const shows = (k) => (lab?.active ? (k === "wind") === (lab.mode === "wind") && !!(k === "wind" ? src.pred : src.ocean) : S[k]);
  function legend() {
    setChildren($("legend"), scales());
    setChildren($("legend-full"), phoneMQ.matches ? scales() : []);   // with the notes the phone's short legend leaves out
  }
  // Closer than the data: say that the detail between grid points is not from the model.
  const FINE = 0.2;
  const driftText = (l) => (l.drift < l.dt ? Math.max(10, Math.round(l.drift / 50) * 50) : l.dt);
  const trailNote = (l, s) => `trails: streamlines, ${driftText(l)} s drift / frame${cam.height < FINE ? ` · ${s.gridObj.dlat}° grid, interpolated between points` : ""}`;
  let noted = "";
  function scales() {
    const items = [];
    const bar = (title, ramp, max, unit, note) =>
      el("div", { class: "lg" },
        el("div", { class: "row", style: { "min-height": "0" } }, el("span", { style: { width: "auto" } }, title)),
        el("div", { class: "bar", style: { background: rampCSS(ramp) } }),
        el("div", { class: "ticks" }, el("span", null, "0"), el("span", null, (max / 2).toFixed(max < 3 ? 1 : 0)),
           el("span", null, `${max} ${unit}`)),
        note ? el("div", { class: "note", style: { "padding-top": "1px" } }, note) : null);
    if (shows("wind") && src.pred) items.push(bar(`wind speed · ${{ pred: "forecast", ref: "reference", both: "forecast | reference" }[S.windSrc]}`, RAMPS.wind, 18, "m s⁻¹",
      trailNote(windLayer, src.pred)));
    if (shows("ocean") && src.ocean) items.push(bar("current speed", RAMPS.current, 1.0, "m s⁻¹",
      trailNote(oceanLayer, src.ocean)));
    if (S.overlay === "werror") items.push(bar("field · |pred − ref| vector error", RAMPS.error, ERROR_MAX, "m s⁻¹"));
    else if (S.overlay === "wspeed") items.push(bar("field · wind speed", RAMPS.wind, 25, "m s⁻¹"));
    else if (S.overlay === "cspeed") items.push(bar("field · current speed", RAMPS.current, 1.5, "m s⁻¹"));
    else if (S.overlay === "rossby") items.push(el("div", { class: "lg" },
      el("div", null, "field · current vorticity ζ/f"),
      el("div", { class: "bar", style: { background: rampCSS(RAMPS.rossby) } }),
      el("div", { class: "ticks" }, el("span", null, `−${ROSSBY_MAX}`), el("span", null, "0"), el("span", null, `+${ROSSBY_MAX}`)),
      el("div", { class: "note", style: { "padding-top": "1px" } }, "blue: anticyclonic · orange: cyclonic, in both hemispheres. Differences over two grid cells, so sharp fronts are weaker than in the sea. Not defined within 5° of the equator.")));
    if (cam.map) items.push(el("div", { class: "lg note" },
      `ocean map: Lambert azimuthal equal-area, centred ${fmtLat(CENTRE[0])} ${fmtLon(CENTRE[1])}. Areas are true; shapes stretch toward the rim, ` +
      `${stretch(35, 142).toFixed(0)}× off Japan and ${stretch(36, -70).toFixed(0)}× at the Gulf Stream.`));
    return items;
  }

  // ------------------------------------------------------------------ controls
  const bindCheck = (id, key, after) => {
    const el = $(id); el.checked = S[key];
    el.addEventListener("change", () => { S[key] = el.checked; after && after(); legend(); });
  };
  bindCheck("l-wind", "wind", () => (jumped = true));
  bindCheck("l-ocean", "ocean", () => (jumped = true));
  $("o-wind").addEventListener("input", (e) => (S.windOp = +e.target.value));
  $("o-ocean").addEventListener("input", (e) => (S.oceanOp = +e.target.value));
  if (!src.pred) { $("l-wind").disabled = true; $("o-wind").disabled = true; }
  if (!src.ocean) { $("l-ocean").disabled = true; $("o-ocean").disabled = true; }
  const ov = $("overlay");
  for (const opt of ov.options) {
    if ((opt.value === "werror" && !(src.pred && src.ref)) || (opt.value === "wspeed" && !src.pred) ||
        ((opt.value === "cspeed" || opt.value === "rossby") && !src.ocean)) opt.disabled = true;
  }
  ov.addEventListener("change", () => { S.overlay = ov.value; legend(); });
  // Browsers restore form state on reload; start from what the controls show.
  if (!ov.selectedOptions[0]?.disabled) S.overlay = ov.value; else ov.value = "none";
  S.windOp = +$("o-wind").value; S.oceanOp = +$("o-ocean").value;
  if (src.pred) S.wind = $("l-wind").checked;
  if (src.ocean) S.ocean = $("l-ocean").checked;
  let jumped = false;   // the field clock or source jumped: trails restart (particles.clearTrails)
  const setSrc = (k) => {
    S.windSrc = k;
    for (const b of ["pred", "ref", "both"]) { $(`src-${b}`).classList.toggle("on", k === b); $(`src-${b}`).setAttribute("aria-pressed", k === b); }
    if (k === "both") { refLayer ||= new ParticleLayer(gl, windOpts); windLayer.reset(); refLayer.reset(); }
    legend(); renderInspector();
    jumped = true;
  };
  $("src-pred").addEventListener("click", () => setSrc("pred"));
  $("src-ref").addEventListener("click", () => src.ref && setSrc("ref"));
  $("src-both").addEventListener("click", () => src.ref && setSrc("both"));
  if (!src.ref) $("src-ref").disabled = $("src-both").disabled = true;
  // Divider between forecast (left) and reference (right): one camera, one clock.
  let split = 0.5;
  const setSplit = (x) => {
    split = Math.min(0.98, Math.max(0.02, x));
    $("split").style.setProperty("--x", `${split * 100}%`);
    $("split-bar").setAttribute("aria-valuenow", Math.round(split * 100));
  };
  $("split-bar").addEventListener("pointerdown", (e) => { e.target.setPointerCapture(e.pointerId); e.preventDefault(); e.target.focus(); });
  $("split-bar").addEventListener("pointermove", (e) => { if (e.target.hasPointerCapture(e.pointerId)) setSplit(e.clientX / innerWidth); });
  $("split-bar").addEventListener("keydown", (e) => {
    const d = { ArrowLeft: -0.02, ArrowRight: 0.02 }[e.code];
    if (d) { setSplit(split + d); e.preventDefault(); e.stopPropagation(); }
  });
  const cam = new Camera(canvas);
  // A phone stops turning while a place is inspected, so that its marker stays in view.
  const setRotate = () => (cam.autoRotate = $("autorot").checked && !lab?.active && !(phoneMQ.matches && S.picked));
  const setMap = (on) => {
    cam.setFlat(on);
    $("view-map").classList.toggle("on", on); $("view-map").setAttribute("aria-pressed", on);
    $("view-globe").classList.toggle("on", !on); $("view-globe").setAttribute("aria-pressed", !on);
    legend(); jumped = true;
  };
  $("view-map").addEventListener("click", () => setMap(true));
  $("view-globe").addEventListener("click", () => setMap(false));
  $("autorot").addEventListener("change", setRotate);
  lab = new Lab({ gl, src, S, cam, onChange: (what) => {
    jumped = true;
    document.body.classList.toggle("lab", lab.active);
    $("lab").dataset.mode = lab.mode;
    if (lab.active) setPicked(null);
    setRotate();
    // Phones: the sheet comes up to choose an experiment and steps aside to watch one.
    if (what === "mode" && sheets.base !== "lab") sheets.open("lab");
    if (what === "release") sheets.open("lab", "peek");
    if (what === "close") sheets.close("lab");
    if (what === "release") setPlaying(true);
    if (what === "time") setPlaying(false);
    if (what === "mode" || what === "close") { legend(); provenance(); }
  } });
  $("lab-open").disabled = $("dock-lab").disabled = !src.ocean && !src.pred;

  // ------------------------------------------------------------------ phone layout
  const panels = {
    layers: { box: $("layers") }, sources: { box: $("sources") },
    lab: { box: $("lab"), base: true, peek: true }, inspect: { box: $("inspect"), base: true },
  };
  const sheets = new Sheets(panels, {
    room: () => ({ height: $("timeline").offsetTop - $("prov").offsetHeight * !onSide(), side: onSide() }),
    onClose: (name) => { if (name === "inspect") setPicked(null); else if (name === "lab") lab.close(); else sheets.close(name); },
    onChange: () => {
      document.body.classList.toggle("sheet-up", !!sheets.top);
      for (const k of ["layers", "lab", "sources"]) {
        $(`dock-${k}`).classList.toggle("on", sheets.top === k);
        $(`dock-${k}`).setAttribute("aria-expanded", String(sheets.top === k));
      }
      if (sheets.top === "sources") drawSpark();
    },
  });
  const onSide = () => innerHeight <= 520 && innerWidth >= innerHeight;   // as in style.css
  for (const k of ["layers", "sources"]) $(`dock-${k}`).addEventListener("click", () => sheets.toggle(k));
  $("dock-lab").addEventListener("click", () => {
    if (!lab.active) lab.open();
    else if (sheets.top === "lab") sheets.step("lab");
    else sheets.open("lab", sheets.snap.lab);
  });
  // Half the free width or height beside the panels, as a share of half the screen height, less a margin.
  lab.share = () => {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    if (!phoneMQ.matches) return 0.7 * Math.min(1, Math.max(0.5, (w - 800) / h));
    const { height, side } = sheets.room();
    return (0.75 * Math.min(side ? w * 0.54 : w, side ? height : height * 0.7)) / h;
  };
  let aim = null;             // where cam.shift is going
  let fitted = 0;             // distance at which the globe fits; followed until the visitor zooms
  // Measure what covers the globe, centre the globe in the rest, and fit it to the screen.
  function frameGlobe(now = false) {
    if (!phoneMQ.matches) { cam.shift = [0, 0]; aim = null; return; }
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, side = onSide();
    const head = $("prov").offsetHeight, bar = $("timeline").offsetTop, box = sheets.top && panels[sheets.top].box;
    const root = document.documentElement.style;
    root.setProperty("--bar", `${h - bar}px`);
    root.setProperty("--head", `${head}px`);
    const scale = bar - $("legend").offsetHeight - 16;      // top of the colour scales
    let x = w / 2, top = head, bottom = scale;
    if (side) { top = 0; bottom = bar; if (box) x = (w - box.offsetWidth) / 2; }
    else if (box) bottom = Math.max(head + 0.2 * h, bar - box.offsetHeight);
    aim = [(2 * x) / w - 1, 1 - (top + bottom) / h];
    if (now) cam.shift = [...aim];
    const fit = cam.fitDistance(0.94, Math.min(w, side ? bar : scale - head) / h);
    cam.maxDist = Math.max(12, fit * 1.25);
    if (!fitted || Math.abs(cam.dist - fitted) < 1e-6) cam.dist = fit;
    fitted = fit;
  }
  function arrange() {
    const on = phoneMQ.matches;
    if (on) { $("sources-lines").append($("prov-lines")); $("sources-chart").append($("spark")); }
    else { $("prov").append($("prov-lines")); $("scrub").before($("spark")); fitted = 0; cam.maxDist = 12; }
    legend(); setRotate(); sheets.refresh(); frameGlobe(true);
  }
  phoneMQ.addEventListener("change", arrange);
  addEventListener("resize", () => { if (phoneMQ.matches) { sheets.refresh(); frameGlobe(true); } });
  const seen = new ResizeObserver(() => frameGlobe());
  for (const n of [$("prov"), $("timeline"), $("legend"), ...Object.values(panels).map((p) => p.box)]) seen.observe(n);
  const notes = [...failed];
  if (!src.ocean) notes.push("no ocean-current artifact loaded");
  if (!src.pred) notes.push("no wind artifact loaded");
  if (src.ocean && src.pred && !(src.ocean.covers(t0) && src.ocean.covers(t1)))
    notes.push(`ocean artifact covers ${fmtTime(src.ocean.times[0])} – ${fmtTime(src.ocean.times[src.ocean.times.length - 1])}; outside that the nearest step is held`);
  function layerNote() {
    $("layer-note").textContent = [...notes, ...[...loadErrors].map(([k, v]) => `${k}: some steps failed to load (${v})`)].join(" · ");
  }
  layerNote();

  // timeline
  const scrub = $("scrub");
  const play = $("play");
  const setPlaying = (p) => { S.playing = p && t1 > t0; play.textContent = S.playing ? "❚❚" : "▶"; };
  setPlaying(S.playing);
  play.addEventListener("click", () => setPlaying(!S.playing));
  $("speed").addEventListener("change", (e) => (S.speed = +e.target.value));
  scrub.addEventListener("input", () => { S.t = t0 + (t1 - t0) * (+scrub.value / 10000); setPlaying(false); jumped = true; });
  addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    if (e.code === "Space") { e.preventDefault(); setPlaying(!S.playing); }
    const step = (primary && primary.times.length > 1) ? primary.times[1] - primary.times[0] : 1;
    if (e.code === "ArrowRight") { S.t = Math.min(t1, S.t + step); setPlaying(false); jumped = true; }
    if (e.code === "ArrowLeft") { S.t = Math.max(t0, S.t - step); setPlaying(false); jumped = true; }
    if (e.key === "h") document.body.classList.toggle("export");
  });

  // sparkline: global vector RMSE by lead, prediction vs persistence
  const spark = $("spark");
  const met = W?.m.metrics?.wind10m;
  function drawSpark() {
    if (phoneMQ.matches && sheets.top !== "sources") return;
    let caption = "";
    const dpr = devicePixelRatio || 1, w = spark.clientWidth, h = spark.clientHeight;
    spark.width = w * dpr; spark.height = h * dpr;
    const g = spark.getContext("2d");
    g.scale(dpr, dpr);
    g.clearRect(0, 0, w, h);
    const x = (tH) => (t1 > t0 ? ((tH - t0) / (t1 - t0)) * (w - 14) + 7 : 7);
    if (met && met.vector_rmse && W && (!lab.active || lab.mode === "wind")) {
      const init = hoursOf(W.m.init_time);
      const series = [[met.vector_rmse, "rgba(201,209,217,0.85)", []]];
      if (met.persistence?.vector_rmse) series.push([met.persistence.vector_rmse, "rgba(107,118,130,0.8)", [2, 3]]);
      const ymax = Math.max(...series.flatMap((s) => s[0])) * 1.08 || 1;
      const y = (v) => h - 4 - (v / ymax) * (h - 10);
      for (const [vals, col, dash] of series) {
        g.strokeStyle = col; g.lineWidth = 1; g.setLineDash(dash); g.beginPath();
        vals.forEach((v, i) => { const xx = x(init + met.lead_hours[i]); i ? g.lineTo(xx, y(v)) : g.moveTo(xx, y(v)); });
        g.stroke();
      }
      g.setLineDash([]);
      caption = `global wind vector RMSE vs reference · ${ymax.toFixed(1)} m s⁻¹ top · dashed: persistence`;
      if (!phoneMQ.matches) {
        g.fillStyle = "rgba(107,118,130,1)"; g.font = chartFont().font;
        g.fillText(caption, 7, 10);
      }
    }
    if ($("spark-note").textContent !== caption) $("spark-note").textContent = caption;
    g.strokeStyle = "rgba(217,181,107,0.9)";
    g.beginPath(); g.moveTo(x(S.t), 0); g.lineTo(x(S.t), h); g.stroke();
  }

  // ------------------------------------------------------------------ inspector
  function valuesAt(tH, lat, lon) {
    const out = {};
    if (src.pred) out.pred = src.pred.sample(tH, lat, lon);
    if (src.ref) out.ref = src.ref.sample(tH, lat, lon);
    if (src.ocean) out.ocean = src.ocean.sample(tH, lat, lon);
    return out;
  }
  const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : "—");
  const f0 = (x) => (Number.isFinite(x) ? x.toFixed(0) : "—");
  const kv = (k, v) => [el("span", null, k), el("span", null, v)];
  function windText(uv) {
    const sp = Math.hypot(uv[0], uv[1]);
    return `${f2(sp)} m s⁻¹ · ${dirText("from", windFromDeg(uv[0], uv[1]))} · u ${f2(uv[0])} v ${f2(uv[1])}`;
  }
  function oceanLabel(tH) {
    const [i0, i1, w] = timeWeights(src.ocean.times, tH);
    const k = w < 0.5 ? i0 : i1;
    return oceanStepLabel(src.ocean.entry.tau_hours, i0, i1, w, src.ocean.covers(tH), fmtTime(src.ocean.times[k]));
  }
  // What resolution is drawn, when it is not the native grid (preview while streaming, phones).
  function levelNote(s) {
    return !s.shown ? " · loading" : s.shown.factor > 1 ? ` · ${s.shown.dlat.toFixed(2)}° mean` : "";
  }
  // Choose the inspected place, or none.
  function setPicked(ll) {
    S.picked = ll;
    setRotate();
    renderInspector();
    if (!ll) { if (sheets.base === "inspect") sheets.close("inspect"); }
    else if (sheets.top !== "inspect") sheets.open("inspect");
  }
  function renderInspector() {
    const box = $("inspect");
    if (!S.picked) { box.hidden = true; return; }
    box.hidden = false;
    const [lat, lon] = S.picked;
    $("i-pos").textContent = `${fmtLat(lat)} ${fmtLon(lon)}`;
    const v = valuesAt(S.t, lat, lon);
    const rows = [kv("valid", fmtTime(S.t))];
    // Until the full-resolution value is here: the coarser one behind the picture, marked as such.
    const waiting = (label, s, show) => {
      const c = s.sampleCoarser(S.t, lat, lon);
      return kv(label, c ? [show(c.uv), el("span", { class: "dim" }, ` · ${c.dlat.toFixed(2)}° mean, ${c.failed ? "full resolution unavailable" : "full resolution loading"}`)] : "loading full resolution…");
    };
    const currentText = (uv) => `${f2(Math.hypot(...uv))} m s⁻¹ · ${dirText("toward", currentTowardDeg(...uv))}`;
    if (src.pred) rows.push(v.pred ? kv("wind pred", windText(v.pred)) : waiting("wind pred", src.pred, windText));
    if (src.ref) rows.push(v.ref ? kv("wind ref", windText(v.ref)) : waiting("wind ref", src.ref, windText));
    if (v.pred && v.ref) rows.push(kv("|pred − ref|", `${f2(Math.hypot(v.pred[0] - v.ref[0], v.pred[1] - v.ref[1]))} m s⁻¹`));
    if (src.ocean) {
      rows.push(!v.ocean ? waiting("current", src.ocean, currentText) : kv("current", Number.isFinite(v.ocean[0]) ? currentText(v.ocean) : "land / no data"));
      rows.push(kv("current is", oceanLabel(S.t).text.replace(/^current /, "")));
    }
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
    const line = (vals, col, dash) => {
      g.strokeStyle = col; g.setLineDash(dash); g.lineWidth = 1; g.beginPath();
      let pen = false;   // steps still loading leave a gap, not a line to zero
      vals.forEach((v, i) => { if (!Number.isFinite(v)) { pen = false; return; } if (pen) g.lineTo(x(ts[i]), y(v)); else g.moveTo(x(ts[i]), y(v)); pen = true; }); g.stroke();
    };
    if (R.length) line(R, "rgba(140,177,196,0.9)", [2, 2]);
    line(P, "rgba(233,227,211,0.95)", []);
    g.setLineDash([]); g.strokeStyle = "rgba(217,181,107,0.9)";
    g.beginPath(); g.moveTo(x(S.t), 0); g.lineTo(x(S.t), h); g.stroke();
    $("i-chart-note").textContent = `wind speed at point, 0–${ymax.toFixed(0)} m s⁻¹ · solid: prediction · dashed: reference${missing ? ` · loading ${missing} values` : ""}`;
  }
  $("i-close").addEventListener("click", () => setPicked(null));

  let mats = null, hoverX = 0;
  cam.onTap = (x, y) => {
    if (!mats) return;
    if (phoneMQ.matches && sheets.over) { sheets.close(sheets.over); return; }   // a tap on the globe puts the menu away
    const ll = cam.pick(x, y, mats.inv, mats.eye);
    if (lab.active) { if (ll) lab.click(ll[0], ll[1]); } else setPicked(ll);
  };
  canvas.addEventListener("pointermove", (e) => {
    // A finger has no hover, and sampling under it would fetch full-resolution slices.
    if (!mats || e.pointerType === "touch") return;
    S.hover = cam.pick(e.clientX, e.clientY, mats.inv, mats.eye); hoverX = e.clientX;
  });
  canvas.addEventListener("pointerleave", () => (S.hover = null));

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
    lab.px = touch ? dpr : 1;
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  legend();
  provenance();
  if (W || O) setStatus("");
  else if (failed.length) setStatus(failed.join("\n"), true);   // otherwise "No forecast artifacts" stays
  arrange();
  const started = performance.now();
  let last = started, lastUI = 0;
  function frame(now) {
    if (contextLost) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const [loop0, loop1] = S.loop || [t0, t1];
    if (S.playing) { S.t += S.speed * dt; if (S.t > loop1 || S.t < loop0) { S.t = loop0; jumped = true; } }
    if (jumped) { windLayer.clearTrails(); refLayer?.clearTrails(); oceanLayer.clearTrails(); jumped = false; }
    cam.update(dt, now);
    if (aim) { const k = 1 - Math.exp(-dt * 12); cam.shift = cam.shift.map((v, i) => v + (aim[i] - v) * k); }
    govern(dt, now);
    resize();
    // Close in, particles start only around the view and drift less a frame, so trails stay
    // smooth curves; phones have few particles and do this from further out.
    const near = touch ? cam.visibleCap() : cam.height < 1 ? cam.visibleCap(3, 1.7) : null;
    for (const l of [windLayer, refLayer, oceanLayer]) if (l) { l.near = near; l.slow = Math.min(1, cam.height / 0.7); }
    const dtScale = Math.max(0.5, Math.min(2, dt * 60));
    const err = S.overlay === "werror", windOn = shows("wind"), oceanOn = shows("ocean"), dim = !lab.active ? 1 : near ? (touch ? 0.25 : 0.35) : 0.45;   // tracks stand out
    const windSrc = S.windSrc === "ref" && src.ref ? src.ref : src.pred;
    const needWind = windOn || S.overlay === "wspeed", compare = S.windSrc === "both" && !!src.ref && needWind;
    const needOcean = oceanOn || S.overlay === "cspeed" || S.overlay === "rossby";
    if ($("split").hidden === compare) $("split").hidden = !compare;
    if ($("row-src").hidden === needWind) $("row-src").hidden = !needWind;       // controls only where they act
    if ($("row-rotate").hidden !== !!cam.map) $("row-rotate").hidden = !!cam.map;
    // Load and bind a field only when something on screen uses it.
    const play = { playing: S.playing, speed: S.speed }, inspecting = !!S.picked;
    const use = (f, shown, all = false) => { if (f && (shown || all || f.needNative)) f.update(S.t, { ...play, all }); };
    if (!S.picked && !S.hover) for (const f of [src.pred, src.ref, src.ocean]) f?.stopSampling();
    use(src.pred, err || (windSrc === src.pred && needWind), inspecting);
    use(src.ref, err || compare || (windSrc === src.ref && needWind), inspecting);
    use(src.ocean, needOcean);
    const wb = windSrc && needWind ? windSrc.bind(S.t) : null, rb = compare ? src.ref.bind(S.t) : null;
    const ob = src.ocean && needOcean ? src.ocean.bind(S.t) : null;
    if (src.ocean && !needOcean) src.ocean.releaseGPU();
    // Compared layers step together or not at all, so their particles stay paired.
    if (windOn && wb && (!compare || rb)) windLayer.step(wb, dtScale);
    if (windOn && wb && rb) refLayer.step(rb, dtScale);
    if (oceanOn && ob) oceanLayer.step(ob, dtScale);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.016, 0.024, 0.039, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    mats = cam.matrices(canvas.width / canvas.height);
    let overlay = null;
    const field = (b, o) => ({ soA: b.so, a0: b.f0, a1: b.f1, w: b.w, grid: b.grid, dims: b.dims, ...o });
    const windSpeed = (b) => field(b, { mode: 1, ramp: ramps.wind, max: 25, alpha: 0.8 });
    if (S.overlay === "wspeed" && wb) overlay = windSpeed(wb);
    if (S.overlay === "rossby" && ob) overlay = field(ob, { mode: 4, ramp: ramps.rossby, max: ROSSBY_MAX, alpha: 0.9 });
    if (S.overlay === "cspeed" && ob) overlay = { mode: 1, soA: ob.so, a0: ob.f0, a1: ob.f1, w: ob.w, grid: ob.grid, dims: ob.dims, ramp: ramps.current, max: 1.5, alpha: 0.8 };
    if (S.overlay === "werror" && src.pred && src.ref) {
      const a = src.pred.bind(S.t), b = src.ref.bind(S.t);
      if (a && b) overlay = { mode: 2, soA: a.so, soB: b.so, a0: a.f0, a1: a.f1, b0: b.f0, b1: b.f1, w: a.w, grid: a.grid, dims: a.dims, ramp: ramps.error, max: ERROR_MAX, alpha: 0.85 };
    }
    const scene = (over, wl, wf) => {
      globe.draw(mats, over);
      globe.drawLines(mats, over ? { coast: 0.7, graticule: 0.05 } : undefined);
      if (oceanOn && ob) oceanLayer.draw(mats, S.oceanOp * dim);
      if (windOn && wf) wl.draw(mats, S.windOp * dim * (oceanOn && ob ? 0.8 : 1));
    };
    if (compare) {        // the same view twice, each half scissored to its own wind
      const x = Math.round(split * canvas.width);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, x, canvas.height);
      scene(overlay, windLayer, wb);
      gl.scissor(x, 0, canvas.width - x, canvas.height);
      scene(S.overlay === "wspeed" ? (rb ? windSpeed(rb) : null) : overlay, refLayer, rb);
      gl.disable(gl.SCISSOR_TEST);
    } else scene(overlay, windLayer, wb);
    lab.draw(mats, canvas.width, canvas.height);
    const pin = S.picked && phoneMQ.matches ? cam.locate(S.picked[0], S.picked[1], mats) : null;
    if ($("pin").hidden === !!pin) $("pin").hidden = !pin;
    if (pin) $("pin").style.setProperty("transform", `translate(${pin[0].toFixed(1)}px, ${pin[1].toFixed(1)}px)`);

    if (now - lastUI > 120) {  // throttle DOM updates
      lastUI = now;
      const n = `${driftText(windLayer)} ${driftText(oceanLayer)} ${cam.height < FINE}`;
      if (n !== noted) { if (noted) legend(); noted = n; }
      if (t1 > t0) scrub.value = String(Math.round(((S.t - t0) / (t1 - t0)) * 10000));
      lab.render();
      const tl = ["valid ", el("b", null, fmtTime(S.t))];
      if (W) tl.push(` · lead +${(S.t - hoursOf(W.m.init_time)).toFixed(0)} h`);
      if (src.ocean) {
        const ol = oceanLabel(S.t);
        tl.push(" · ", ol.warn ? el("span", { class: "warn" }, ol.text) : ol.text);
        if (needOcean) tl.push(levelNote(src.ocean));
      }
      if (phoneMQ.matches) {   // time and lead in the bar; what the fields are at this moment, in the sources sheet
        const held = src.ocean && oceanLabel(S.t).warn;
        setChildren($("t-label"), el("div", null, el("b", null, fmtTime(S.t))),
          el("div", { class: "dim" }, W && `lead +${(S.t - hoursOf(W.m.init_time)).toFixed(0)} h`, held && el("span", { class: "warn" }, " current held")));
        setChildren($("t-detail"), tl, " · interpolated linearly between steps");
      } else setChildren($("t-label"), tl);
      setChildren($("t-foot"), el("span", null, fmtTime(t0)),
                  el("span", null, `${primary ? primary.times.length : 0} steps · interpolated linearly between steps`),
                  el("span", null, fmtTime(t1)));
      drawSpark();
      const hv = S.hover;
      if (hv) {
        const v = valuesAt(S.t, hv[0], hv[1]);
        let s = `${fmtLat(hv[0])} ${fmtLon(hv[1])}`;
        const right = S.windSrc === "both" && hoverX > split * innerWidth;
        const wv = S.windSrc === "ref" || right ? v.ref : v.pred;
        if (cam.map) s += ` · shapes stretched ${stretch(hv[0], hv[1]).toFixed(1)}×`;
        if (wv) s += ` · wind ${f2(Math.hypot(...wv))} m s⁻¹ ${dirText("from", windFromDeg(...wv))}`;
        if (v.ocean && Number.isFinite(v.ocean[0])) s += ` · current ${f2(Math.hypot(...v.ocean))} m s⁻¹ ${dirText("toward", currentTowardDeg(...v.ocean))}`;
        $("cursor").textContent = s;
      } else $("cursor").textContent = "";
      if (S.picked) renderInspector();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__pelagos = { S, src, cam, windLayer, oceanLayer, gl, pool, globe, lab, sheets, setMap, setSrc, setSplit, get refLayer() { return refLayer; } };
  lab.openLink();
}

main().catch((e) => { console.error(e); setStatus(String(e.message || e), true); });
