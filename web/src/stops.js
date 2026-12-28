// The sounding line: seven depths, from the wind down to the shape of gravity, on one axis.
//
// A position s between 0 and 6 says where the lead hangs. Whole numbers are stops; between them
// the Earth is part way from one to the next, so letting the line down is one movement and not a
// series of switches. This file only describes: what each stop shows, needs and says. Adding a
// depth (docs/architecture.md) means adding an entry here.
import { EARTH_RADIUS_M } from "./geo.js";

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const n0 = (x) => Math.round(x).toLocaleString("en").replaceAll(",", "\u00a0");
const hm = (iso) => iso.slice(0, 16).replace("T", " ") + " UTC";

// time: "play" the clock runs; "window" it repeats the layer's own interval; "still" one moment;
// "none" the picture has no date. needs: static layers (layers.js). look: weight name in earth.js.
// tall: how many times too tall the surface is drawn, at first and at most.
export const STOPS = [
  {
    id: "wind", label: "wind", time: "play", needs: [],
    title: "The air never rests",
    text: () => "Wind ten metres up, over ten days in January 2022. What moves here is a forecast by a weather model that learned from the past.",
    gain: "Bright is fast.",
  },
  {
    id: "touch", label: "touch", time: "play", needs: ["push"], look: "touch",
    title: "Where the wind pushes the sea",
    text: (s) => `Amber shows positive wind work. Blue shows stress opposing the surface current, over ${Math.round(100 * s.push.braking_area_share)} % of the sea. Ten-day mean at 0 m. This uncoupled estimate includes ice-covered waters and uses a drag law extended to light winds.`,
  },
  {
    id: "currents", label: "currents", time: "play", needs: [],
    title: "The sea is never still",
    text: (s, t) => `Trails show the flow at the displayed hour in January 2022. ${t.hold} the water to pour in dye, and see where it goes.`,
  },
  {
    id: "parting", label: "parting", time: "window", needs: ["stretch"], look: "parting",
    title: "Where water parts",
    text: (s, t) => `Two drops let go side by side on a bright thread are pulled apart fastest over the next three days. ${t.hold} a bright place, then a dark one.`,
  },
  {
    id: "hills", label: "hills", time: "still", needs: ["height", "ground"], look: "hills", tall: [100000, 250000], at: "2022-01-05T12:00:00Z",
    title: "The sea has hills",
    text: () => ["Only about a metre high and hundreds of kilometres wide. Water does not run down them: the turning Earth bends it along their sides. Drawn ", "TALL", " times too tall."],
  },
  {
    id: "seafloor", label: "seafloor", time: "none", needs: ["ground"], look: "floor", tall: [12, 60],
    title: "Let the water out",
    text: () => ["Pull the line slowly and the sea drains away. First the shelves dry, then the mountain chain that runs through every ocean. Drawn ", "TALL", " times too tall."],
  },
  {
    id: "level", label: "level", time: "none", needs: ["ground"], look: "level", tall: [12000, 24000],
    title: "Level is not round",
    text: (s) => [`Earth's uneven gravity shapes what “level” means: ${n0(-s.ground.geoid_min_m)} m low south of India, ${n0(s.ground.geoid_max_m)} m high near New Guinea. Water does not flow into the hollow. It is level there too. Drawn `, "TALL", " times too tall."],
  },
];
export const LAST = STOPS.length - 1;
export const indexOf = (id) => STOPS.findIndex((s) => s.id === id);
export const nearest = (s) => clamp(Math.round(s), 0, LAST);
// Share of stop i at position s: 1 on it, 0 from the next one on.
export const share = (s, i) => clamp(1 - Math.abs(s - i));

// Water level (m) while the line passes from the sea's surface to the bare floor: 0 at the hills,
// below every trench at the seafloor. Slow at first, where the shelves are.
export const DRY = -11000;
export function waterLevel(s) {
  const f = clamp(s - indexOf("hills"));
  return f <= 0 ? 0 : DRY * f ** 1.6;
}

// What is drawn at position s. tall: {hills, seafloor, level}, times too tall.
export function lookAt(s, tall) {
  const I = indexOf, w = (id) => share(s, I(id)), R = EARTH_RADIUS_M;
  const hills = w("hills"), drain = clamp(s - I("hills")), level = w("level");
  // Draining starts from the sea as it was: the floor's picture takes over before
  // the first shelves are dry.
  const floor = s >= I("hills") && s <= I("seafloor") ? ease(drain / 0.06) : w("seafloor");
  const weights = { touch: w("touch"), parting: w("parting"), hills: s > I("hills") ? 1 : hills, floor, level };
  if (s > I("seafloor")) weights.hills = 0;
  if (s > I("seafloor")) weights.floor = 1;              // the level surface fades in over it
  const body = Object.values(weights).some((x) => x > 0);
  const swell = s > I("hills") ? 1 - ease(drain / 0.06) : ease(hills);
  return {
    weights, body, sea: waterLevel(s),
    disp: [(tall.seafloor / R) * floor * (1 - ease(level)), (tall.level / R) * ease(level), (tall.hills / R) * swell],
    // Light shows slopes the outline cannot: the seafloor always as if 45 times too steep.
    relief: [(Math.max(45, tall.seafloor) / R) * floor * (1 - ease(level)), (tall.level / R) * ease(level), (tall.hills / R) * swell],
    wind: s <= 1 ? 1 - 0.5 * s : clamp(0.5 * (2 - s)),
    ocean: s <= 1 ? 0.7 * s : s <= 2 ? 0.7 + 0.3 * (s - 1) : s <= 4 ? 1 - 0.45 * share(s, 3) : clamp(1 - 12 * (s - 4)),
  };
}

// Who made what is drawn right now: [names, what to say about its time]. look: from lookAt, its
// weights empty where the plain globe is drawn. have: the names of the moving fields in use and
// what else is open (main.js, honest).
export function credit(look, have) {
  const w = look.weights, on = (x) => x > 0.02, names = [], cover = w.floor || 0, level = w.level || 0;
  const wind = on(look.wind) ? have.wind : [], sea = on(look.ocean) && have.ocean;
  const push = on(w.touch), parting = on(w.parting), hills = on((w.hills || 0) * (1 - cover));
  names.push(...wind);
  if (sea) names.push(`${sea} currents`);
  if (push) names.push("power computed from ERA5 and HYCOM");
  if (parting) names.push("stretching computed from HYCOM");
  if (hills) names.push("HYCOM sea height");
  if (on(cover * (1 - level)) || have.cut) names.push("SRTM15+ seafloor, partly inferred from gravity");
  if (on(level)) names.push("EGM2008 gravity model");
  if (have.buoys) names.push("NOAA drifters");
  if (have.quakes) names.push(`USGS earthquakes, ${have.quakes}`);
  const dated = wind.length || sea || push || parting || hills || have.buoys;
  const when = !names.length ? "" : !dated ? "not live" : have.live && wind.length && !(sea || push || parting || hills || have.buoys) ? "live" : `${have.month}, not live`;
  return [names, when];
}

export const heightText = (m) => `${m < 0 ? "−" : ""}${n0(Math.abs(m))} m`;
export { n0, hm };
