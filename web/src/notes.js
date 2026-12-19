// The notes: what a researcher wants to know about the present view, out of the way until asked
// for. Colour scales, the controls only this view has, limits, sources. Everything here follows
// the stop of the sounding line; nothing here is needed to enjoy the globe.
import { el, setChildren, chartFont } from "./ui.js";
import { RAMPS, rampCSS } from "./colormap.js";
import { fmtLat, fmtLon } from "./geo.js";
import { stretch, CENTRE } from "./projection.js";
import { STOPS, n0 } from "./stops.js";
import { hoursOf } from "./artifacts.js";

const $ = (id) => document.getElementById(id);
export const KIND_LABEL = {
  local_prediction: "local prediction", reanalysis: "reanalysis", analysis: "analysis / model forecast",
  external_forecast: "external forecast", observed: "observed", compilation: "compiled from many surveys", derived: "computed by Pelagos",
};
export const ERROR_MAX = 12;       // as the M2 error maps (scripts/evaluate_graphcast.py VMAX)
export const ROSSBY_MAX = 0.4;     // |zeta / f| of the 0.24° currents: 95th percentile 0.20, 99th 0.38
const COLOURS = {
  wind: [["none", "nothing"], ["wspeed", "wind speed"], ["werror", "error |forecast − reference|"]],
  currents: [["none", "nothing"], ["cspeed", "current speed"], ["rossby", "vorticity ζ/f"]],
};
// s: the layers' stats (scripts/build_layers.py), so the numbers are those of the files shown.
const ABOUT = {
  wind: () => "The forecast starts from one analysis of the atmosphere and is then on its own. Compare it with the reference, or colour the globe by the difference, to see it lose its way.",
  touch: (s) => `Over ten days the model ocean receives ${s.push.relative_tw} TW this way. Were the water standing still, the same wind would give ${s.push.still_sea_tw} TW: a moving sea takes less. ` +
    "Most of that difference falls on the mean currents, not on eddies, so it must not be read as a map of eddies being killed.",
  currents: () => "The trails follow the current of one moment at a time, much faster than water moves. For paths over days, pour dye or open the lab.",
  parting: (s) => `Where a thread is bright, dye poured there is drawn out most: over ${s.stretch.dye_drops} test drops the two ranked alike (rank correlation ${s.stretch.dye_rank_correlation.toFixed(2)}). ` +
    "It says how strongly neighbours part, not where water ends up. Backward in time it marks places where water now side by side came from far apart; our test found no sign that dye gathers there.",
  hills: (s) => `Poleward of 15°, the slope and the Earth's rotation alone explain ${Math.round(100 * s.height.geostrophic_share)} % of the model's surface current (by variance), and ` +
    `${Math.round(100 * s.height.geostrophic_share_fast)} % where it is faster than 0.5 m/s. That compares the model with itself. The rest is wind, tides and curvature. Near the equator the balance fails.`,
  seafloor: (s) => `Deepest cell ${n0(-s.ground.deepest_m)} m before averaging, mean depth ${n0(s.ground.mean_depth_m)} m. The level falls everywhere at once; seas that would be cut off are drained as well.`,
  level: () => "The geoid: the surface a resting ocean would take. Its hollows and hills come from uneven mass inside the Earth. The hills of the sea are a hundred times smaller and stand on top of this.",
};
// [ramp, what it shows, ticks]
const SCALE = {
  touch: ["touch", "power into the surface current, ten-day mean", ["−40", "0", "+40 mW m⁻²"]],
  parting: ["parting", "rate at which neighbours part, over three days", ["0.08", "0.25", "0.42 per day"]],
  hills: ["hills", "height of the sea above the model's level; lines every 0.2 m", ["−1.4", "−0.1", "+1.2 m"]],
  seafloor: ["floor", "elevation of the seafloor; land in grey", ["−7 000", "−3 500", "0 m"]],
  level: ["level", "geoid above the ellipsoid; lines every 10 m", ["−100", "0", "+100 m"]],
};

export class Notes {
  // ctx: {S, W, src, cam, fmtTime, t0, t1, met, layers(), ramps(), stop()}
  constructor(ctx) { Object.assign(this, ctx); this.key = ""; }

  // Rebuild for the present stop, if anything it depends on has changed.
  render(force = false) {
    const { S, src } = this, id = this.stop(), key = [id, S.overlay, S.windSrc, S.pushDiff, !!this.cam.map, !!this.layers()?.entries, !!this.ramps()].join();
    if (key === this.key && !force) return;
    this.key = key;
    $("n-head").textContent = STOPS.find((s) => s.id === id).label;
    for (const n of document.querySelectorAll("#notes [data-stop]")) n.hidden = !n.dataset.stop.split(" ").includes(id);
    $("row-rotate").hidden = !!this.cam.map;
    if (!this.met?.vector_rmse) $("chart-box").hidden = true;
    if (COLOURS[id]) {
      const have = { none: true, wspeed: src.pred, werror: src.pred && src.ref, cspeed: src.ocean, rossby: src.ocean };
      setChildren($("overlay"), COLOURS[id].map(([v, t]) => el("option", { value: v, disabled: have[v] ? null : "" }, t)));
      $("overlay").value = S.overlay;
    }
    setChildren($("legend"), this._scales(id));
    let about = "";
    try { about = ABOUT[id](this.layers()?.stats() || {}); } catch { /* its numbers have not arrived */ }
    $("n-about").textContent = about;
    const entries = STOPS.find((s) => s.id === id).needs.map((n) => this.layers()?.entries?.find((l) => l.name === n)).filter(Boolean).slice(0, 1);
    $("n-limits").textContent = entries.map((e) => e.note).join(" ");
    this._sources(id, entries);
  }

  _bar(title, ramp, ticks, note = null) {
    return el("div", { class: "lg" }, el("div", null, title), el("div", { class: "bar", style: { background: rampCSS(ramp) } }),
      el("div", { class: "ticks" }, ticks.map((t) => el("span", null, t))), note && el("div", { class: "note" }, note));
  }

  _scales(id) {
    const { S, src, cam } = this, out = [], speed = (max) => ["0", (max / 2).toFixed(max < 3 ? 1 : 0), `${max} m s⁻¹`];
    const trails = (s, what) => `Trails follow the ${what} of the moment. ${s.gridObj.dlat}° grid, interpolated between points.`;
    if (SCALE[id] && this.ramps()) {
      const [ramp, title, ticks] = SCALE[id];
      out.push(this._bar(id === "touch" && S.pushDiff ? "what the moving water takes from that power" : title, this.ramps()[ramp], ticks));
    }
    if (id === "wind" && src.pred) out.push(this._bar(`wind speed · ${{ pred: "forecast", ref: "reference", both: "forecast | reference" }[S.windSrc]}`, RAMPS.wind, speed(18), trails(src.pred, "wind")));
    if (["touch", "currents", "hills", "parting"].includes(id) && src.ocean) out.push(this._bar("current speed", RAMPS.current, speed(1), trails(src.ocean, "current")));
    if (S.overlay === "werror") out.push(this._bar("surface · |forecast − reference|", RAMPS.error, speed(ERROR_MAX)));
    else if (S.overlay === "wspeed") out.push(this._bar("surface · wind speed", RAMPS.wind, speed(25)));
    else if (S.overlay === "cspeed") out.push(this._bar("surface · current speed", RAMPS.current, speed(1.5)));
    else if (S.overlay === "rossby") out.push(this._bar("surface · vorticity of the current, ζ/f", RAMPS.rossby, [`−${ROSSBY_MAX}`, "0", `+${ROSSBY_MAX}`],
      "Blue: anticyclonic. Orange: cyclonic, in both hemispheres. Differences over two grid cells, so sharp fronts are weaker than in the sea. Not defined within 5° of the equator."));
    if (cam.map) out.push(el("div", { class: "lg note" },
      `Ocean map: Lambert azimuthal equal-area, centred ${fmtLat(CENTRE[0])} ${fmtLon(CENTRE[1])}. Areas are true; shapes stretch toward the rim, ` +
      `${stretch(35, 142).toFixed(0)}× off Japan and ${stretch(36, -70).toFixed(0)}× at the Gulf Stream.`));
    return out;
  }

  // All manifest strings are untrusted: rendered as text nodes only (ui.js).
  _sources(id, entries) {
    const { W, src, fmtTime } = this, lines = [], sep = " · ";
    if (W && (id === "wind" || id === "touch")) {
      const m = W.m;
      lines.push([el("b", null, "wind 10 m"), sep, m.model?.name || "model", sep, KIND_LABEL[src.pred.entry.kind], sep, `init ${fmtTime(hoursOf(m.init_time))}`, sep,
        `${m.valid_times.length} × ${m.model?.step_hours ?? "?"} h`, sep, el("span", { class: "warn" }, m.mode === "live" ? "live" : "historical, not live")]);
      if (src.ref) lines.push([el("b", null, "reference"), sep, src.ref.entry.source || "reanalysis", sep, KIND_LABEL[src.ref.entry.kind]]);
      const run = m.run || {};
      lines.push([`run · ${run.device || run.backend || "?"} · pelagos ${String(run.pelagos_commit || "?").slice(0, 10)} · ${m.artifact_id}`]);
    }
    if (src.ocean && ["touch", "currents", "parting", "hills"].includes(id)) {
      const e = src.ocean.entry;
      lines.push([el("b", null, "current 0 m"), sep, e.source || "external", sep, KIND_LABEL[e.kind], sep, "external, not a Pelagos prediction"]);
    }
    for (const e of entries) lines.push([el("b", null, e.title), sep, e.source, sep, KIND_LABEL[e.kind], e.valid.length ? `${sep}${e.valid.map((t) => fmtTime(hoursOf(t))).join(" to ")}` : ""]);
    if (id === "touch") lines.push(["Independent fields shown together; not a coupled atmosphere–ocean simulation."]);
    setChildren($("prov-lines"), lines.map((l) => el("div", null, l)));
  }

  // Global wind error by lead time, forecast against persistence.
  spark() {
    const c = $("spark"), w = c.clientWidth, h = c.clientHeight, met = this.met;
    if (!w || !met?.vector_rmse) return;
    const dpr = devicePixelRatio || 1, g = c.getContext("2d"), { t0, t1 } = this, init = hoursOf(this.W.m.init_time);
    c.width = w * dpr; c.height = h * dpr;
    g.scale(dpr, dpr);
    const series = [[met.vector_rmse, "rgba(201,209,217,0.85)", []]];
    if (met.persistence?.vector_rmse) series.push([met.persistence.vector_rmse, "rgba(138,149,161,0.8)", [2, 3]]);
    const ymax = Math.max(...series.flatMap((s) => s[0])) * 1.08 || 1;
    const x = (tH) => (t1 > t0 ? ((tH - t0) / (t1 - t0)) * (w - 4) + 2 : 2), y = (v) => h - 4 - (v / ymax) * (h - 10);
    for (const [vals, col, dash] of series) {
      g.strokeStyle = col; g.lineWidth = 1; g.setLineDash(dash); g.beginPath();
      vals.forEach((v, i) => { const xx = x(init + met.lead_hours[i]); i ? g.lineTo(xx, y(v)) : g.moveTo(xx, y(v)); });
      g.stroke();
    }
    g.setLineDash([]); g.strokeStyle = "rgba(217,181,107,0.9)";
    g.beginPath(); g.moveTo(x(this.S.t), 0); g.lineTo(x(this.S.t), h); g.stroke();
    g.fillStyle = "#8a95a1"; g.font = chartFont().font; g.fillText(`${ymax.toFixed(1)} m s⁻¹`, 2, 10);
    const note = "Error of the global wind as the forecast goes on (vector RMSE against the reference). Dashed: assuming nothing changes.";
    if ($("spark-note").textContent !== note) $("spark-note").textContent = note;
  }
}
