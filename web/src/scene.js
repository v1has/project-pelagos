// What the globe shows, as a combination rather than a place in a list: one colour on the surface,
// one shape of the surface, and whatever moves over it. Any colour goes with any shape. Where two
// choices do not belong to the same moment or the same system, that is said (remarks), not forbidden;
// only what cannot exist is left out (no currents on a drained seafloor).
//
// Pure description and arithmetic: core.js draws it, the page decides how it is chosen.
import { EARTH_RADIUS_M } from "./geo.js";
import { n0 } from "./stops.js";

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const pct = (x) => `${Math.round(100 * x)} %`;

// ramp: [which set, name]. weight: its slot in earth.js. live: [field, mode of globe.js]. ocean: needs
// the ocean model, so its gaps are marked. time: what the clock must do for it.
export const SURFACES = {
  none: { label: "nothing", title: "Bare globe", time: "none" },
  wspeed: { label: "wind speed", title: "Wind speed", unit: "m s⁻¹", range: [0, 25], ramp: ["live", "wind"], live: ["wind", 1], time: "play",
    what: "Speed of the wind ten metres up, from the forecast or the reference." },
  werror: { label: "forecast error", title: "Forecast error", unit: "m s⁻¹", range: [0, 12], ramp: ["live", "error"], live: ["wind", 2], time: "play",
    what: "How far the forecast wind is from the reference wind at the same moment, as a vector." },
  push: { label: "wind power", title: "Wind power into the sea", unit: "mW m⁻²", range: [-40, 40], ramp: ["earth", "touch"], weight: "touch", layer: ["push", 0], ocean: true, time: "play",
    what: (s) => `Amber: the wind feeds the current. Blue: the current works against the wind, over ${pct(s.push.braking_area_share)} of the sea. ${s.push.relative_tw} TW in all. A ten-day mean.` },
  pushback: { label: "power taken back", title: "Power lost because the sea moves", unit: "mW m⁻²", range: [-40, 40], ramp: ["earth", "touch"], weight: "touch", layer: ["push", 1], ocean: true, time: "play",
    what: (s) => `Over still water the same wind would give ${s.push.still_sea_tw} TW and not ${s.push.relative_tw}. This is the difference. It can only be negative: that follows from the formula.` },
  cspeed: { label: "current speed", title: "Current speed", unit: "m s⁻¹", range: [0, 1.5], ramp: ["live", "current"], live: ["ocean", 1], ocean: true, time: "play",
    what: "Speed of the water at the surface." },
  rossby: { label: "spin of the water", title: "Spin of the water, ζ/f", unit: "ζ/f", range: [-0.4, 0.4], ramp: ["live", "rossby"], live: ["ocean", 4], ocean: true, time: "play",
    what: "How fast the water itself turns, as a share of the Earth's own turning there. Orange: the way the Earth turns, in both hemispheres. Not defined within 5° of the equator, where the Earth's own turning under the sea fades to nothing." },
  stretch: { label: "parting water", title: "Where water parts", unit: "per day", range: [0.08, 0.42], ramp: ["earth", "parting"], weight: "parting", layer: ["stretch", 0], ocean: true, time: "window",
    what: (s) => `How fast neighbours are pulled apart over three days. Dye poured on bright threads is drawn out most (rank correlation ${s.stretch.dye_rank_correlation.toFixed(2)} over ${s.stretch.dye_drops} drops). It does not show where water gathers.` },
  height: { label: "sea height", title: "Height of the sea", unit: "m", range: [-1.4, 1.2], ramp: ["earth", "hills"], weight: "hills", layer: ["height", 0], ocean: true, time: "still",
    what: (s) => `The sea stands up to ${s.height.highest_m.toFixed(1)} m above and ${(-s.height.lowest_m).toFixed(1)} m below the model's own level. Only differences mean something.` },
  floor: { label: "seafloor", title: "The seafloor", unit: "m", range: [-7000, 0], ramp: ["earth", "floor"], weight: "floor", layer: ["ground", 0], time: "none",
    what: (s) => `Depth of the seafloor, ${n0(s.ground.mean_depth_m)} m on average. Much of it is inferred from satellite gravity, not sounded by ships.` },
  geoid: { label: "level", title: "The shape of level", unit: "m", range: [-100, 100], ramp: ["earth", "level"], weight: "level", layer: ["ground", 1], time: "none",
    what: (s) => `The surface a still ocean would take: ${n0(-s.ground.geoid_min_m)} m low south of India, ${n0(s.ground.geoid_max_m)} m high near New Guinea. Nothing flows down it.` },
};
// tall: how many times too tall it is drawn, at first and at most.
export const SHAPES = {
  ball: { label: "smooth", tall: null, time: "none" },
  hills: { label: "sea height", layer: "height", tall: [100000, 250000], time: "still", ocean: true },
  floor: { label: "seafloor", layer: "ground", tall: [12, 60], time: "none" },
  level: { label: "level", layer: "ground", tall: [12000, 24000], time: "none" },
};
export const DRAINED = -11000;

// Combinations worth a name. Starting points, not stations: each can be reached from any other and
// changed at will. stop: the place of the sounding line that shows nearly the same.
export const VIEWS = [
  { id: "wind", name: "Wind", title: "The air never rests", scene: { wind: true }, stop: "wind" },
  { id: "error", name: "Forecast error", title: "Where the forecast loses its way", scene: { surface: "werror", wind: true }, stop: "wind" },
  { id: "push", name: "Wind on water", title: "Where the wind pushes the sea", scene: { surface: "push", wind: true, current: true }, stop: "touch" },
  { id: "currents", name: "Currents", title: "The sea is never still", scene: { current: true }, stop: "currents" },
  { id: "eddies", name: "Eddies", title: "A sea full of wheels", scene: { surface: "rossby", current: true }, stop: "currents", at: [-39, 22, 1.55] },
  { id: "parting", name: "Parting water", title: "Where water parts", scene: { surface: "stretch", current: true }, stop: "parting" },
  { id: "hills", name: "Hills of the sea", title: "The sea has hills", scene: { surface: "height", shape: "hills", current: true }, stop: "hills" },
  { id: "over", name: "Over the floor", title: "Does the floor steer the water?", scene: { surface: "floor", current: true }, stop: "currents", at: [-54, 0, 2.2] },
  { id: "floor", name: "Seafloor", title: "The Earth without its water", scene: { surface: "floor", shape: "floor", sea: DRAINED }, stop: "seafloor" },
  { id: "level", name: "Shape of level", title: "Level is not round", scene: { surface: "geoid", shape: "level" }, stop: "level" },
];
export const viewOf = (id) => VIEWS.find((v) => v.id === id) || null;

const EMPTY = { surface: "none", shape: "ball", wind: false, current: false, sea: 0 };
// A scene from any partial one; unknown or impossible parts fall back to nothing.
export function makeScene(part = {}) {
  const s = { ...EMPTY };
  for (const k of Object.keys(EMPTY)) if (k in part) s[k] = part[k];
  if (!Object.hasOwn(SURFACES, s.surface)) s.surface = "none";
  if (!Object.hasOwn(SHAPES, s.shape)) s.shape = "ball";
  s.wind = !!s.wind; s.current = !!s.current;
  s.sea = Number.isFinite(s.sea) && s.shape === "floor" ? clamp(s.sea, DRAINED, 0) : 0;       // only a sea with a floor can be let out
  return s;
}
export const sameScene = (a, b) => Object.keys(EMPTY).every((k) => a[k] === b[k]);
export const viewLike = (s) => VIEWS.find((v) => sameScene(makeScene(v.scene), s)) || null;

// A title for any scene: its own if it has a name, else what it is made of.
const SHAPE_WORDS = { hills: "the shape of the sea", floor: "the shape of the seafloor", level: "the shape of level" };
export function titleOf(s) {
  const v = viewLike(s); if (v) return v.title;
  const flow = [s.wind && "wind", s.current && s.sea > -20 && "currents"].filter(Boolean).join(" and "), shape = SHAPE_WORDS[s.shape];
  if (s.surface !== "none") return `${SURFACES[s.surface].title}${flow ? `, under the ${flow}` : ""}`;
  const t = flow ? `${flow}${shape ? ` on ${shape}` : ""}` : shape || "the bare Earth";
  return t[0].toUpperCase() + t.slice(1);
}

// What a key must explain: the colour of the surface or, where there is none, of the trails.
// pos: where in its ramp a share of the range is drawn (core.js gives the trails these numbers).
export const TRAILS = { current: { max: 1, gamma: 0.5, floor: 0.3 }, wind: { max: 18, gamma: 1, floor: 0.25 } };
export function keyOf(s) {
  if (s.surface !== "none") { const [lo, hi] = SURFACES[s.surface].range; return { id: s.surface, lo, hi, pos: (t) => t, trails: false }; }
  const k = s.current && s.sea > -20 ? "current" : s.wind ? "wind" : null;
  return k && { id: k === "wind" ? "wspeed" : "cspeed", lo: 0, hi: TRAILS[k].max, pos: (t) => Math.max(TRAILS[k].floor, t ** TRAILS[k].gamma), trails: true };
}

// Layers a scene needs (layers.js).
export const layersOf = (s) => [...new Set([SURFACES[s.surface].layer?.[0], SHAPES[s.shape].layer].filter(Boolean))];
export const needsOcean = (s) => s.current || !!SURFACES[s.surface].ocean || !!SHAPES[s.shape].ocean;

// What the clock does: "still" at the moment of the sea heights, "window" of the stretching, "play", or "none".
export function clockOf(s) {
  const t = [SURFACES[s.surface].time, SHAPES[s.shape].time];
  if (t.includes("still")) return "still";
  if (t.includes("window")) return "window";
  return t.includes("play") || s.wind || s.current ? "play" : "none";
}

// The numbers earth.js and the trails draw with; as lookAt of stops.js, with three more:
// live: share of a moving field's colour; clear: how far one sees through the water to the floor;
// shade: light on a shape whose colour would not show it.
const SLOTS = ["touch", "parting", "hills", "floor", "level"];
export function sceneLook(s, tall) {
  const R = EARTH_RADIUS_M, f = SURFACES[s.surface], weights = Object.fromEntries(SLOTS.map((k) => [k, f.weight === k ? 1 : 0]));
  const k = { floor: s.shape === "floor" ? tall.floor / R : 0, level: s.shape === "level" ? tall.level / R : 0, hills: s.shape === "hills" ? tall.hills / R : 0 };
  const lit = s.shape !== "ball" || ["hills", "floor", "level"].includes(f.weight);
  return {
    weights, body: !!f.weight || s.shape !== "ball", live: f.live ? 1 : 0, clear: s.surface === "floor" && s.sea > -1 ? 1 : 0, shade: s.shape !== "ball" ? 1 : 0, sea: s.sea,
    disp: [k.floor, k.level, k.hills],
    relief: lit ? [s.shape === "floor" || s.surface === "floor" ? Math.max(45, s.shape === "floor" ? tall.floor : 0) / R : 0,
      s.shape === "level" || s.surface === "geoid" ? tall.level / R : 0, s.shape === "hills" || s.surface === "height" ? tall.hills / R : 0] : [0, 0, 0],
    wind: s.wind ? 1 : 0, ocean: s.current && s.sea > -20 ? 1 : 0,
  };
}
// Towards another look: every number on its way, so that any scene turns into any other without a cut.
export function easeLook(a, b, dt) {
  const k = 1 - Math.exp(-dt * 4.5), to = (x, y, eps = 1e-3) => (Math.abs(y - x) < eps * Math.max(Math.abs(y), Math.abs(x), 1e-9) || Math.abs(y - x) < 1e-12 ? y : x + (y - x) * k);
  const each = (p, q) => p.map((x, i) => to(x, q[i]));
  const weights = Object.fromEntries(SLOTS.map((n) => [n, Math.abs(b.weights[n] - a.weights[n]) < 0.004 ? b.weights[n] : to(a.weights[n], b.weights[n])]));
  const num = (n) => (Math.abs(b[n] - a[n]) < 0.004 ? b[n] : to(a[n], b[n])), disp = each(a.disp, b.disp);
  const sea = a.sea === b.sea ? b.sea : b.sea < a.sea ? Math.max(b.sea, a.sea - dt * (250 + 0.9 * Math.abs(a.sea) + 900)) : Math.min(b.sea, a.sea + dt * (400 + 1.6 * Math.abs(a.sea)));
  return { weights, disp, relief: each(a.relief, b.relief), sea, live: num("live"), clear: num("clear"), shade: num("shade"), wind: num("wind"), ocean: num("ocean"),
    body: b.body || Object.values(weights).some((x) => x > 0) || disp.some((x) => x !== 0) };
}

// What must be said about a combination. Never a reason to forbid it.
export function remarks(s) {
  const f = SURFACES[s.surface], out = [];
  if (clockOf(s) === "still") out.push("Sea heights are of one moment, 5 January 12 UTC. The clock stands there.");
  else if (clockOf(s) === "window") out.push("Parting is computed for 3 to 6 January. The clock repeats those days.");
  if (f.weight === "touch" && (s.wind || s.current)) out.push("The colour is a ten-day mean, the trails are of the moment.");
  if ((s.wind && needsOcean(s)) || f.weight === "touch") out.push("Wind and sea come from separate systems, not from one coupled model.");
  if (s.surface === "floor" && s.current && s.sea > -20) out.push("These are surface currents. The water between them and the floor is not shown.");
  if (s.current && s.sea <= -20) out.push("The sea has been let out: there is no water to flow.");
  if (s.shape === "level" && s.surface !== "geoid") out.push("The shape is that of level. Nothing flows down its slopes.");
  return out;
}

// Who made what is drawn: [[what, source, kind]...], and whether it is now. have: names of the moving fields.
export function creditScene(s, have) {
  const f = SURFACES[s.surface], out = [];
  const wind = have.windSrc === "ref" ? ["ref"] : have.windSrc === "both" ? ["pred", "ref"] : ["pred"], used = new Set();
  if (s.wind || f.live?.[0] === "wind") wind.forEach((w) => used.add(w));
  if (s.surface === "werror") ["pred", "ref"].forEach((w) => used.add(w));
  if (used.has("pred") && have.pred) out.push([`${have.pred} wind`, "prediction"]);
  if (used.has("ref") && have.ref) out.push([`${have.ref} wind`, "reanalysis"]);
  if (((s.current && s.sea > -20) || f.live?.[0] === "ocean") && have.ocean) out.push([`${have.ocean} currents`, "analysis"]);
  if (f.weight === "touch") out.push(["power from ERA5 and HYCOM", "computed"]);
  if (f.weight === "parting") out.push(["stretching from HYCOM", "computed"]);
  if (s.surface === "height" || s.shape === "hills") out.push(["HYCOM sea height", "analysis"]);
  if (s.surface === "floor" || s.shape === "floor" || have.cut) out.push(["SRTM15+ seafloor", "compiled, partly inferred from gravity"]);
  if (s.surface === "geoid" || s.shape === "level") out.push(["EGM2008 geoid", "gravity model"]);
  if (["height", "push", "pushback", "stretch", "cspeed", "rossby"].includes(s.surface)) out.push(["the strip along a coast", "filled in from the nearest water"]);      // up to some three cells of the map (layers.js, shaders.js)
  if (have.quakes) out.push([`USGS earthquakes, ${have.quakes}`, "observed"]);
  if (have.buoys) out.push(["NOAA drifters", "observed"]);
  return out;
}

// Value -> text with its unit, in the same form everywhere.
export function formatValue(id, v) {
  if (!Number.isFinite(v)) return "—";
  const f = SURFACES[id], sign = f.range[0] < 0 && id !== "floor" ? (v >= 0 ? "+" : "−") : v < 0 ? "−" : "", a = Math.abs(v);
  const d = { height: 2, cspeed: 2, rossby: 2, stretch: 2, stretchback: 2, floor: 0, geoid: 0 }[id] ?? 1;
  return `${sign}${d ? a.toFixed(d) : n0(a)}`;
}
