// Pelagos viewer: wires artifacts, globe, particle layers, timeline and inspector.
import { createContext, floatTexture, rgbaTexture } from "./gl.js";
import { Globe, loadBasemap } from "./globe.js";
import { ParticleLayer } from "./particles.js";
import { Camera } from "./camera.js";
import { RAMPS, rampTexels, rampCSS } from "./colormap.js";
import { loadManifest, loadField, stepToRGBA } from "./artifact.js";
import { timeWeights, sampleUV, sampleUVAt } from "./sample.js";
import { fmtLat, fmtLon, fmtDeg, windFromDeg, currentTowardDeg } from "./geo.js";
import { spilhausInverse } from "./projection.js";
import { DrifterLayer, computeExperiment } from "./drifter.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const H = 3.6e6;
const hoursOf = (iso) => Date.parse(iso) / H;
const fmtTime = (h) => new Date(h * H).toISOString().slice(0, 16).replace("T", " ") + " UTC";
// Same scale as the M2 error maps (scripts/evaluate_graphcast.py VMAX).
const ERROR_MAX = 12;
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

// One vector field of one artifact, with GPU textures cached per time step.
class FieldSource {
  constructor(gl, manifest, field, maxCached) {
    this.gl = gl;
    this.m = manifest;
    this.f = field;
    this.entry = field.entry;
    const g = manifest.grid;
    this.gridObj = g;
    this.grid = new Float32Array([g.lat0, g.dlat, g.lon0, g.dlon]);
    this.dims = [g.nlat, g.nlon];
    this.times = manifest.valid_times.map(hoursOf);
    this.maxCached = maxCached;
    this.cache = new Map();
    this.buf = new Float32Array(g.nlat * g.nlon * 4);
  }
  tex(i) {
    if (this.cache.has(i)) {
      const t = this.cache.get(i);
      this.cache.delete(i); this.cache.set(i, t);
      return t;
    }
    const t = floatTexture(this.gl, this.dims[1], this.dims[0], stepToRGBA(this.f, i, this.buf));
    this.cache.set(i, t);
    while (this.cache.size > this.maxCached) {
      const [k, old] = this.cache.entries().next().value;
      this.cache.delete(k);
      this.gl.deleteTexture(old);
    }
    return t;
  }
  bind(tH) {
    const [i0, i1, w] = timeWeights(this.times, tH);
    // Fetch i1 first so i0 stays most-recent; both survive (maxCached >= 3).
    const f1 = this.tex(i1), f0 = this.tex(i0);
    return { f0, f1, w, grid: this.grid, dims: this.dims, i0, i1 };
  }
  sample(tH, lat, lon) { return sampleUVAt(this.f, this.gridObj, this.times, tH, lat, lon); }
  covers(tH) { return tH >= this.times[0] - 1e-6 && tH <= this.times[this.times.length - 1] + 1e-6; }
}

async function loadArtifact(id) {
  const base = `artifacts/${encodeURIComponent(id)}`;
  const m = await loadManifest(base);
  const fields = {};
  for (const e of m.fields) {
    setStatus(`loading ${m.artifact_id} · ${e.file}`);
    fields[`${e.name}.${e.role}`] = await loadField(base, e);
  }
  return { m, fields };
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
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    setStatus("WebGL context lost — reload page to restore GPU state.", true);
  });
  setStatus("loading basemap");
  const [basemap, cat] = await Promise.all([
    loadBasemap("assets/basemap.bin"),
    fetch("artifacts/index.json").then((r) => (r.ok ? r.json() : { artifacts: [] })).catch(() => ({ artifacts: [] })),
  ]);
  const globe = new Globe(gl, basemap);
  const ramps = Object.fromEntries(Object.entries(RAMPS).map(([k, v]) => [k, rgbaTexture(gl, rampTexels(v))]));
  const pick = pickArtifacts(cat);
  if (!pick.wind && !pick.ocean) {
    setStatus("No forecast artifacts found.\nGenerate one (scripts/run_graphcast.py, scripts/fetch_hycom.py)\n" +
              "or download one, place it in artifacts/<id>/, and reload.", true);
  }
  const W = pick.wind ? await loadArtifact(pick.wind.id) : null;
  const O = pick.ocean ? await loadArtifact(pick.ocean.id) : null;

  const src = {};
  if (W) {
    src.pred = new FieldSource(gl, W.m, W.fields["wind10m.prediction"], 64);
    if (W.fields["wind10m.reference"]) src.ref = new FieldSource(gl, W.m, W.fields["wind10m.reference"], 64);
  }
  if (O) src.ocean = new FieldSource(gl, O.m, O.fields["current_surface.external"], 4);

  const mobile = Math.min(innerWidth, innerHeight) < 600;
  const windLayer = new ParticleLayer(gl, {
    side: mobile ? 112 : 176, trail: 10, radius: 1.0045, dt: 1500, lifetime: 70, drop: 0.004,
    speedMax: 18, ramp: ramps.wind, floor: 0.25, seed: 1.7,
  });
  const oceanLayer = new ParticleLayer(gl, {
    side: mobile ? 128 : 240, trail: 16, radius: 1.0015, dt: 26000, lifetime: 110, drop: 0.003,
    speedMax: 1.0, ramp: ramps.current, floor: 0.3, gamma: 0.5, seed: 9.3,
  });
  const drifterLayer = new DrifterLayer(gl);

  // ------------------------------------------------------------------ state
  const primary = src.pred || src.ocean;
  const t0 = primary ? primary.times[0] : 0, t1 = primary ? primary.times[primary.times.length - 1] : 0;
  const S = {
    t: t0, playing: t1 > t0, speed: 6,
    wind: !!src.pred, ocean: !!src.ocean, windOp: 0.9, oceanOp: 0.9,
    overlay: "none", windSrc: "pred", proj: 0,
    oceanPanX: 0, oceanPanY: -0.08, oceanZoom: 0.43,
    picked: null, hover: null, drifter: null,
  };
  const q = new URLSearchParams(location.search);
  if (q.get("export") === "1") document.body.classList.add("export");

  // ------------------------------------------------------------------ provenance
  function provenance() {
    const lines = [];
    if (W) {
      const m = W.m;
      lines.push(`<b>wind 10 m</b> · ${esc(m.model?.name || "model")} · ${esc(KIND_LABEL[W.fields["wind10m.prediction"].entry.kind])} · ` +
                 `init ${fmtTime(hoursOf(m.init_time))} · ${m.valid_times.length} × ${esc(m.model?.step_hours ?? "?")} h · ` +
                 `<span class="warn">${m.mode === "live" ? "live" : "historical, not live"}</span>`);
      if (src.ref) lines.push(`<b>reference</b> · ${esc(W.fields["wind10m.reference"].entry.source || "reanalysis")} · ${esc(KIND_LABEL[W.fields["wind10m.reference"].entry.kind])}`);
      const run = m.run || {};
      lines.push(`run · ${esc(run.device || run.backend || "?")} · pelagos ${esc(String(run.pelagos_commit || "?").slice(0, 10))} · ${esc(m.artifact_id)}`);
    }
    if (O) {
      const e = O.fields["current_surface.external"].entry;
      lines.push(`<b>current 0 m</b> · ${esc(e.source || "external")} · ${esc(KIND_LABEL[e.kind])} · external, not a Pelagos prediction`);
    }
    if (W && O) lines.push(`independent fields shown together · not a coupled atmosphere–ocean simulation`);
    $("prov-lines").innerHTML = lines.map((l) => `<div>${l}</div>`).join("");
  }
  provenance();

  // ------------------------------------------------------------------ legend
  function legend() {
    const items = [];
    const bar = (title, ramp, max, unit, note, signed = false) => {
      const ticks = signed
        ? `<span>−${max}</span><span>0</span><span>+${max} ${unit}</span>`
        : `<span>0</span><span>${(max / 2).toFixed(max < 3 ? 1 : 0)}</span><span>${max} ${unit}</span>`;
      return `<div class="lg"><div class="row" style="min-height:0"><span style="width:auto">${title}</span></div>` +
        `<div class="bar" style="background:${rampCSS(ramp)}"></div>` +
        `<div class="ticks">${ticks}</div>` +
        (note ? `<div class="note" style="padding-top:1px">${note}</div>` : "") + `</div>`;
    };
    if (S.wind && src.pred) items.push(bar(`wind speed · ${S.windSrc === "pred" ? "prediction" : "reference"}`, RAMPS.wind, 18, "m s⁻¹",
      `trails: streamlines, ${windLayer.dt} s drift / frame`));
    if (S.ocean && src.ocean) items.push(bar("current speed", RAMPS.current, 1.0, "m s⁻¹",
      `trails: streamlines, ${oceanLayer.dt} s drift / frame`));
    if (S.overlay === "werror") items.push(bar("field · |pred − ref| vector error", RAMPS.error, ERROR_MAX, "m s⁻¹"));
    else if (S.overlay === "wspeed") items.push(bar("field · wind speed", RAMPS.wind, 25, "m s⁻¹"));
    else if (S.overlay === "cspeed") items.push(bar("field · current speed", RAMPS.current, 1.5, "m s⁻¹"));
    else if (S.overlay === "vort") items.push(bar("field · ocean vorticity ζ / |f|", RAMPS.vorticity, 0.6, "Ro", "blue anticyclonic · amber cyclonic", true));
    else if (S.overlay === "work") items.push(bar(`field · wind work τ·u (${S.windSrc})`, RAMPS.work, 0.35, "W m⁻²", "indigo damping · gold spin-up", true));
    else if (S.overlay === "ekman") items.push(bar(`field · Ekman deflection (${S.windSrc})`, RAMPS.ekman, 90, "°", "cyan right (NH) · rose left (SH)", true));
    $("legend").innerHTML = items.join("");
  }

  // ------------------------------------------------------------------ controls
  $("layers-toggle").addEventListener("click", () => {
    const open = $("layers").classList.toggle("open");
    $("layers-toggle").setAttribute("aria-expanded", open);
    $("layers-caret").textContent = open ? "▾" : "▸";
  });
  const bindCheck = (id, key, after) => {
    const el = $(id); el.checked = S[key];
    el.addEventListener("change", () => { S[key] = el.checked; after && after(); legend(); });
  };
  bindCheck("l-wind", "wind");
  bindCheck("l-ocean", "ocean");
  $("o-wind").addEventListener("input", (e) => (S.windOp = +e.target.value));
  $("o-ocean").addEventListener("input", (e) => (S.oceanOp = +e.target.value));
  if (!src.pred) { $("l-wind").disabled = true; $("o-wind").disabled = true; }
  if (!src.ocean) { $("l-ocean").disabled = true; $("o-ocean").disabled = true; }
  const ov = $("overlay");
  for (const opt of ov.options) {
    if ((opt.value === "werror" && !(src.pred && src.ref)) || (opt.value === "wspeed" && !src.pred) ||
        ((opt.value === "cspeed" || opt.value === "vort") && !src.ocean) ||
        ((opt.value === "work" || opt.value === "ekman") && !(src.pred && src.ocean))) opt.disabled = true;
  }
  ov.addEventListener("change", () => { S.overlay = ov.value; legend(); });
  // Browsers restore form state on reload; start from what the controls show.
  if (!ov.selectedOptions[0]?.disabled) S.overlay = ov.value; else ov.value = "none";
  S.windOp = +$("o-wind").value; S.oceanOp = +$("o-ocean").value;
  if (src.pred) S.wind = $("l-wind").checked;
  if (src.ocean) S.ocean = $("l-ocean").checked;
  const setSrc = (k) => {
    S.windSrc = k;
    $("src-pred").classList.toggle("on", k === "pred"); $("src-pred").setAttribute("aria-pressed", k === "pred");
    $("src-ref").classList.toggle("on", k === "ref"); $("src-ref").setAttribute("aria-pressed", k === "ref");
    legend(); renderInspector();
  };
  $("src-pred").addEventListener("click", () => setSrc("pred"));
  $("src-ref").addEventListener("click", () => src.ref && setSrc("ref"));
  if (!src.ref) $("src-ref").disabled = true;
  const cam = new Camera(canvas);
  const setProj = (p) => {
    S.proj = p;
    cam.enabled = p === 0;
    $("proj-globe").classList.toggle("on", p === 0); $("proj-globe").setAttribute("aria-pressed", p === 0);
    $("proj-ocean").classList.toggle("on", p === 1); $("proj-ocean").setAttribute("aria-pressed", p === 1);
  };
  $("proj-globe").addEventListener("click", () => setProj(0));
  $("proj-ocean").addEventListener("click", () => setProj(1));
  $("autorot").addEventListener("change", (e) => (cam.autoRotate = e.target.checked));
  cam.autoRotate = $("autorot").checked;
  S.speed = +$("speed").value || 6;
  const notes = [];
  if (!src.ocean) notes.push("no ocean-current artifact loaded");
  if (!src.pred) notes.push("no wind artifact loaded");
  if (src.ocean && src.pred && !(src.ocean.covers(t0) && src.ocean.covers(t1)))
    notes.push(`ocean artifact covers ${fmtTime(src.ocean.times[0])} – ${fmtTime(src.ocean.times[src.ocean.times.length - 1])}; outside that the nearest step is held`);
  notes.push("click inspect · shift+click drifter · p projection");
  $("layer-note").textContent = notes.join(" · ");

  // timeline
  const scrub = $("scrub");
  const play = $("play");
  const setPlaying = (p) => { S.playing = p && t1 > t0; play.textContent = S.playing ? "❚❚" : "▶"; };
  setPlaying(S.playing);
  play.addEventListener("click", () => setPlaying(!S.playing));
  $("speed").addEventListener("change", (e) => (S.speed = +e.target.value));
  scrub.addEventListener("input", () => { S.t = t0 + (t1 - t0) * (+scrub.value / 10000); setPlaying(false); });
  addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    if (e.code === "Space") { e.preventDefault(); setPlaying(!S.playing); }
    const ts = primary ? primary.times : [];
    if (e.code === "ArrowRight" && ts.length) {
      const next = ts.find((t) => t > S.t + 1e-4);
      S.t = next !== undefined ? next : ts[ts.length - 1];
      setPlaying(false);
    }
    if (e.code === "ArrowLeft" && ts.length) {
      let prev = ts[0];
      for (const t of ts) { if (t < S.t - 1e-4) prev = t; else break; }
      S.t = prev;
      setPlaying(false);
    }
    if (e.key === "h") document.body.classList.toggle("export");
    if (e.key === "p" || e.key === "P") setProj(S.proj === 0 ? 1 : 0);
    if (e.key === "Escape" && S.drifter) { S.drifter = null; renderInspector(); }
  });

  // sparkline: global vector RMSE by lead, prediction vs persistence
  const spark = $("spark");
  const met = W?.m.metrics?.wind10m;
  function drawSpark() {
    const dpr = devicePixelRatio || 1, w = spark.clientWidth, h = spark.clientHeight;
    const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
    if (spark.width !== bw || spark.height !== bh) { spark.width = bw; spark.height = bh; }
    const g = spark.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const x = (tH) => (t1 > t0 ? ((tH - t0) / (t1 - t0)) * (w - 14) + 7 : 7);
    if (met && met.vector_rmse && W) {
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
      g.fillStyle = "rgba(107,118,130,1)"; g.font = "10px " + getComputedStyle(document.body).fontFamily;
      g.fillText(`global wind vector RMSE vs reference · ${ymax.toFixed(1)} m s⁻¹ top · dashed: persistence`, 7, 10);
    }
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
  function windRow(label, uv) {
    const sp = Math.hypot(uv[0], uv[1]);
    return `<span>${label}</span><span>${f2(sp)} m s⁻¹ · from ${fmtDeg(windFromDeg(uv[0], uv[1]))} · u ${f2(uv[0])} v ${f2(uv[1])}</span>`;
  }
  function drawCompass(v) {
    const c = $("i-compass"), dpr = devicePixelRatio || 1, size = 56;
    const bw = Math.round(size * dpr), bh = Math.round(size * dpr);
    if (c.width !== bw || c.height !== bh) { c.width = bw; c.height = bh; }
    const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, size, size);
    const cx = size / 2, cy = size / 2, r = size / 2 - 5;
    g.strokeStyle = "rgba(150,170,190,0.22)"; g.lineWidth = 1;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(cx, cy - r); g.lineTo(cx, cy + r); g.moveTo(cx - r, cy); g.lineTo(cx + r, cy); g.stroke();
    const arrow = (uv, col, scaleMax) => {
      if (!uv || !Number.isFinite(uv[0])) return;
      const sp = Math.hypot(uv[0], uv[1]);
      if (sp < 1e-6) return;
      const len = Math.min(1, Math.max(0.22, sp / scaleMax)) * (r - 2);
      const tx = cx + (uv[0] / sp) * len, ty = cy - (uv[1] / sp) * len;
      g.strokeStyle = col; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(tx, ty); g.stroke();
      g.fillStyle = col; g.beginPath(); g.arc(tx, ty, 2, 0, Math.PI * 2); g.fill();
    };
    const wv = S.windSrc === "ref" && v.ref ? v.ref : v.pred;
    arrow(wv, "#e9c46a", 20);
    arrow(v.ocean, "#6fe8dc", 1.0);
  }
  function launchDrifter(lat, lon) {
    S.drifter = computeExperiment(src, lat, lon, S.t, t1);
    S.picked = [lat, lon];
    renderInspector();
  }
  function renderInspector() {
    const box = $("inspect");
    if (!S.picked) { box.hidden = true; return; }
    box.hidden = false;
    const [lat, lon] = S.picked;
    $("i-pos").textContent = `${fmtLat(lat)} ${fmtLon(lon)}`;
    const v = valuesAt(S.t, lat, lon);
    let rows = `<span>valid</span><span>${fmtTime(S.t)}</span>`;
    if (v.pred) rows += windRow("wind pred", v.pred);
    if (v.ref) rows += windRow("wind ref", v.ref);
    if (v.pred && v.ref) rows += `<span>|pred − ref|</span><span>${f2(Math.hypot(v.pred[0] - v.ref[0], v.pred[1] - v.ref[1]))} m s⁻¹</span>`;
    if (v.ocean) {
      const ok = Number.isFinite(v.ocean[0]);
      rows += `<span>current</span><span>${ok ? `${f2(Math.hypot(...v.ocean))} m s⁻¹ · toward ${fmtDeg(currentTowardDeg(...v.ocean))}` : "land / no data"}</span>`;
      const wv = S.windSrc === "ref" && v.ref ? v.ref : v.pred;
      if (ok && wv && Number.isFinite(wv[0])) {
        const wsp = Math.hypot(wv[0], wv[1]), csp = Math.hypot(v.ocean[0], v.ocean[1]);
        const tauX = 1.225 * 1.3e-3 * wsp * wv[0], tauY = 1.225 * 1.3e-3 * wsp * wv[1];
        const pw = tauX * v.ocean[0] + tauY * v.ocean[1];
        rows += `<span>wind work</span><span>${pw >= 0 ? "+" : ""}${pw.toFixed(3)} W m⁻²</span>`;
        if (wsp > 1 && csp > 0.02) {
          const deg = Math.atan2(wv[0] * v.ocean[1] - wv[1] * v.ocean[0], wv[0] * v.ocean[0] + wv[1] * v.ocean[1]) * 180 / Math.PI;
          rows += `<span>Ekman Δθ</span><span>${Math.abs(deg).toFixed(0)}° ${deg < 0 ? "right" : "left"} of wind</span>`;
        }
      }
    }
    $("i-body").innerHTML = `<div class="kv">${rows}</div>`;
    drawPointChart(lat, lon);
    drawCompass(v);
    const drBox = $("i-drifter");
    if (S.drifter) {
      drBox.hidden = false;
      const sep = S.drifter.separationAt(S.t);
      const spr = S.drifter.oceanSpreadAt(S.t);
      drBox.innerHTML = `<div class="d-head"><span>drifter · released ${fmtLat(S.drifter.lat0)} ${fmtLon(S.drifter.lon0)}</span>` +
        `<button id="d-clear">clear</button></div>` +
        `<div>air parcel Δ(pred vs ref): <b>${sep !== null ? `${sep.toFixed(0)} km` : "—"}</b>` +
        (spr !== null ? ` · ocean patch spread: <b>${spr.toFixed(0)} km</b>` : "") + `</div>`;
      $("d-clear").addEventListener("click", () => { S.drifter = null; renderInspector(); });
    } else drBox.hidden = true;
  }
  function drawPointChart(lat, lon) {
    const c = $("i-chart"), dpr = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
    if (c.width !== bw || c.height !== bh) { c.width = bw; c.height = bh; }
    const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    if (!src.pred) { $("i-chart-note").textContent = ""; return; }
    const ts = src.pred.times;
    const sp = (s, i) => { const uv = sampleUV(s.f, s.gridObj, i, lat, lon); return Math.hypot(uv[0], uv[1]); };
    const P = ts.map((_, i) => sp(src.pred, i)), R = src.ref ? ts.map((_, i) => sp(src.ref, i)) : [];
    const ymax = Math.max(1, ...P, ...R) * 1.1;
    const x = (tH) => (t1 > t0 ? ((tH - t0) / (t1 - t0)) * (w - 4) + 2 : 2), y = (v) => h - 3 - (v / ymax) * (h - 8);
    const line = (vals, col, dash) => {
      g.strokeStyle = col; g.setLineDash(dash); g.lineWidth = 1; g.beginPath();
      vals.forEach((v, i) => (i ? g.lineTo(x(ts[i]), y(v)) : g.moveTo(x(ts[i]), y(v)))); g.stroke();
    };
    if (R.length) line(R, "rgba(140,177,196,0.9)", [2, 2]);
    line(P, "rgba(233,227,211,0.95)", []);
    g.setLineDash([]); g.strokeStyle = "rgba(217,181,107,0.9)";
    g.beginPath(); g.moveTo(x(S.t), 0); g.lineTo(x(S.t), h); g.stroke();
    $("i-chart-note").textContent = `wind speed at point, 0–${ymax.toFixed(0)} m s⁻¹ · solid: prediction · dashed: reference`;
  }
  $("i-close").addEventListener("click", () => { S.picked = null; renderInspector(); });

  function pickScreen(clientX, clientY) {
    if (S.proj === 1) {
      const r = canvas.getBoundingClientRect();
      const nx = (2 * (clientX - r.left)) / r.width - 1;
      const ny = 1 - (2 * (clientY - r.top)) / r.height;
      const aspect = r.width / Math.max(1, r.height);
      const x = (nx * aspect) / S.oceanZoom + S.oceanPanX;
      const y = ny / S.oceanZoom + S.oceanPanY;
      return spilhausInverse(x, y);
    }
    return mats ? cam.pick(clientX, clientY, mats.inv, mats.eye) : null;
  }

  let mats = null, downAt = null, lastPan = null, maxPtrs = 0;
  const activePtrs = new Set();
  canvas.addEventListener("pointerdown", (e) => {
    activePtrs.add(e.pointerId);
    maxPtrs = Math.max(maxPtrs, activePtrs.size);
    downAt = activePtrs.size === 1 ? [e.clientX, e.clientY] : null;
    lastPan = activePtrs.size === 1 ? [e.clientX, e.clientY] : null;
  });
  const endPtr = (e) => {
    activePtrs.delete(e.pointerId);
    if (e.type === "pointerup" && maxPtrs === 1 && downAt) {
      if (Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < 4) {
        const ll = pickScreen(e.clientX, e.clientY);
        if (ll && e.shiftKey) launchDrifter(ll[0], ll[1]);
        else { S.picked = ll; renderInspector(); }
      }
    }
    if (activePtrs.size === 0) { downAt = null; lastPan = null; maxPtrs = 0; }
  };
  canvas.addEventListener("pointerup", endPtr);
  canvas.addEventListener("pointercancel", endPtr);
  canvas.addEventListener("pointermove", (e) => {
    if (S.proj === 1 && lastPan && activePtrs.size === 1) {
      const r = canvas.getBoundingClientRect();
      const dx = (2 * (e.clientX - lastPan[0])) / Math.max(1, r.height);
      const dy = (2 * (e.clientY - lastPan[1])) / Math.max(1, r.height);
      S.oceanPanX = Math.max(-2.5, Math.min(2.5, S.oceanPanX - dx / S.oceanZoom));
      S.oceanPanY = Math.max(-2.5, Math.min(2.5, S.oceanPanY + dy / S.oceanZoom));
      lastPan = [e.clientX, e.clientY];
      return;
    }
    S.hover = pickScreen(e.clientX, e.clientY);
  });
  canvas.addEventListener("wheel", (e) => {
    if (S.proj !== 1) return;
    e.preventDefault();
    S.oceanZoom = Math.max(0.32, Math.min(5.0, S.oceanZoom * Math.exp(-e.deltaY * 0.0012)));
  }, { passive: false });
  canvas.addEventListener("pointerleave", () => (S.hover = null));

  // Deterministic URL parameter configuration (reproducible observatory views & captures).
  if (q.has("lat")) cam.lat = +q.get("lat");
  if (q.has("lon")) cam.lon = +q.get("lon");
  if (q.has("dist")) cam.dist = +q.get("dist");
  if (q.get("autorot") === "0") { cam.autoRotate = false; $("autorot").checked = false; }
  if (q.get("showWind") === "0") { S.wind = false; $("l-wind").checked = false; }
  if (q.get("showOcean") === "0") { S.ocean = false; $("l-ocean").checked = false; }
  if (q.get("windSrc") === "ref" && src.ref) setSrc("ref");
  if (q.has("overlay")) { ov.value = q.get("overlay"); if (!ov.selectedOptions[0]?.disabled) S.overlay = ov.value; }
  if (q.get("proj") === "ocean") setProj(1);
  if (q.has("step") && primary) {
    const idx = Math.max(0, Math.min(primary.times.length - 1, +q.get("step") | 0));
    S.t = primary.times[idx];
  }
  if (q.get("paused") === "1") { setPlaying(false); cam.autoRotate = false; $("autorot").checked = false; }
  if (q.has("drifter")) {
    const [la, lo] = q.get("drifter").split(",").map(Number);
    if (Number.isFinite(la) && Number.isFinite(lo)) {
      const relT = q.has("releaseStep") && primary ? primary.times[Math.max(0, Math.min(primary.times.length - 1, +q.get("releaseStep") | 0))] : t0;
      S.drifter = computeExperiment(src, la, lo, relT, t1);
      S.picked = [la, lo];
    }
  }
  if (q.has("inspect")) {
    const [la, lo] = q.get("inspect").split(",").map(Number);
    if (Number.isFinite(la) && Number.isFinite(lo)) S.picked = [la, lo];
  }
  const warmupN = Math.max(0, Math.min(120, +(q.get("warmup") || 0) | 0));
  if (warmupN > 0) {
    const windSrc0 = S.windSrc === "ref" && src.ref ? src.ref : src.pred;
    if (S.wind && windSrc0) windLayer.warmUp(windSrc0.bind(S.t), warmupN);
    if (S.ocean && src.ocean) oceanLayer.warmUp(src.ocean.bind(S.t), warmupN);
  }
  if (S.picked) renderInspector();

  // ------------------------------------------------------------------ frame loop
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  legend();
  setStatus("");
  $("t-foot").innerHTML = `<span>${fmtTime(t0)}</span><span>${primary ? primary.times.length : 0} steps · interpolated linearly between steps</span><span>${fmtTime(t1)}</span>`;
  let last = performance.now(), lastUI = 0, stepAcc = 0;
  function updateHUD() {
      if (t1 > t0) scrub.value = String(Math.round(((S.t - t0) / (t1 - t0)) * 10000));
      let lab = `valid <b>${fmtTime(S.t)}</b>`;
      if (W) lab += ` · lead +${(S.t - hoursOf(W.m.init_time)).toFixed(0)} h`;
      if (src.ocean) {
        const tau = src.ocean.entry.tau_hours, [i0, i1, w] = timeWeights(src.ocean.times, S.t);
        const k = w < 0.5 ? i0 : i1;
        if (!src.ocean.covers(S.t)) lab += ` · <span class="warn">current held at ${fmtTime(src.ocean.times[k])}</span>`;
        else if (tau) {
          const tauTxt = (i0 !== i1 && w > 0.02 && w < 0.98)
            ? `interp +${tau[i0]}→+${tau[i1]} h`
            : (tau[k] === 0 ? "analysis" : `analysis +${tau[k]} h`);
          lab += ` · current ${tauTxt}`;
        }
      }
      $("t-label").innerHTML = lab;
      drawSpark();
      const hv = S.hover;
      if (hv) {
        const v = valuesAt(S.t, hv[0], hv[1]);
        let s = `${fmtLat(hv[0])} ${fmtLon(hv[1])}`;
        const wv = S.windSrc === "ref" ? v.ref : v.pred;
        if (wv) s += ` · wind ${f2(Math.hypot(...wv))} m s⁻¹ from ${fmtDeg(windFromDeg(...wv))}`;
        if (v.ocean && Number.isFinite(v.ocean[0])) s += ` · current ${f2(Math.hypot(...v.ocean))} m s⁻¹ toward ${fmtDeg(currentTowardDeg(...v.ocean))}`;
        $("cursor").textContent = s;
      } else $("cursor").textContent = "";
      if (S.picked) renderInspector();
  }
  updateHUD();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (S.playing) { S.t += S.speed * dt; if (S.t > t1) S.t = t0; }
    cam.update(dt, now);
    resize();
    const windSrc = S.windSrc === "ref" && src.ref ? src.ref : src.pred;
    const wb = windSrc ? windSrc.bind(S.t) : null;
    const ob = src.ocean ? src.ocean.bind(S.t) : null;
    stepAcc += dt;
    let sub = 0;
    const FIXED_DT = 1 / 60;
    while (stepAcc >= FIXED_DT && sub < 3) {
      if (S.wind && wb) windLayer.step(wb, 1);
      if (S.ocean && ob) oceanLayer.step(ob, 1);
      stepAcc -= FIXED_DT;
      sub++;
    }
    if (sub === 3) stepAcc = 0;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.016, 0.024, 0.039, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    const aspect = canvas.width / Math.max(1, canvas.height);
    mats = cam.matrices(aspect);
    const oceanView = [S.oceanPanX, S.oceanPanY, S.oceanZoom, aspect];
    let overlay = null;
    if (S.overlay === "wspeed" && wb) overlay = { mode: 1, a0: wb.f0, a1: wb.f1, w: wb.w, grid: wb.grid, dims: wb.dims, ramp: ramps.wind, max: 25, alpha: 0.8 };
    if (S.overlay === "cspeed" && ob) overlay = { mode: 1, a0: ob.f0, a1: ob.f1, w: ob.w, grid: ob.grid, dims: ob.dims, ramp: ramps.current, max: 1.5, alpha: 0.8 };
    if (S.overlay === "werror" && src.pred && src.ref) {
      const a = src.pred.bind(S.t), b = src.ref.bind(S.t);
      overlay = { mode: 2, a0: a.f0, a1: a.f1, b0: b.f0, b1: b.f1, w: a.w, grid: a.grid, dims: a.dims, ramp: ramps.error, max: ERROR_MAX, alpha: 0.85 };
    }
    if (S.overlay === "vort" && ob) {
      overlay = { mode: 4, a0: ob.f0, a1: ob.f1, w: ob.w, grid: ob.grid, dims: ob.dims, ramp: ramps.vorticity, max: 0.6, alpha: 0.9 };
    }
    if (S.overlay === "work" && wb && ob) {
      overlay = { mode: 5, a0: wb.f0, a1: wb.f1, b0: ob.f0, b1: ob.f1, w: wb.w, wB: ob.w,
        grid: wb.grid, dims: wb.dims, gridB: ob.grid, dimsB: ob.dims, ramp: ramps.work, max: 0.35, alpha: 0.92 };
    }
    if (S.overlay === "ekman" && wb && ob) {
      overlay = { mode: 6, a0: wb.f0, a1: wb.f1, b0: ob.f0, b1: ob.f1, w: wb.w, wB: ob.w,
        grid: wb.grid, dims: wb.dims, gridB: ob.grid, dimsB: ob.dims, ramp: ramps.ekman, max: 90, alpha: 0.88 };
    }
    globe.draw(mats.mvp, mats.eye, overlay, S.proj, oceanView);
    globe.drawLines(mats.mvp, mats.eye, overlay ? { coast: 0.7, graticule: 0.05 } : undefined, S.proj, oceanView);
    if (S.ocean && ob) oceanLayer.draw(mats.mvp, mats.eye, S.oceanOp, S.proj, oceanView);
    if (S.wind && wb) windLayer.draw(mats.mvp, mats.eye, S.windOp * (S.ocean && ob ? 0.8 : 1), S.proj, oceanView);
    if (S.drifter) drifterLayer.draw(S.drifter, S.t, mats.mvp, mats.eye, S.proj, oceanView);

    if (now - lastUI > 120) {  // throttle DOM updates
      lastUI = now;
      updateHUD();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__pelagos = { S, src, cam, windLayer, oceanLayer, drifterLayer, gl };
}

main().catch((e) => { console.error(e); setStatus(String(e.message || e), true); });
