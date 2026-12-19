// A great circle between two places and what lies along it: every quantity the page has, read at the
// same points, so that they can be drawn under one another.
import { arc, angleBetween, EARTH_RADIUS_M, latLonToXyz, tangents } from "./geo.js";

export const POINTS = 241;
// Sections worth drawing. Notes say where to look; the numbers are the reader's to find.
export const SECTIONS = [
  { id: "gulf", name: "Across the Gulf Stream", from: [41.2, -70.6], to: [32.4, -64.8], scene: { surface: "height", current: true }, note: "Find where the sea surface is steepest. Then look straight up the line: that is where the current runs hardest. The wind above shows nothing of it." },
  { id: "africa", name: "South of Africa", from: [-34.6, 22.5], to: [-45, 16], scene: { surface: "cspeed", current: true }, note: "Strong flows lie side by side and run opposite ways: the current that arrives from the Indian Ocean, and the same water after it has turned back." },
  { id: "equator", name: "Across the equator", from: [-12, -140], to: [12, -140], scene: { surface: "cspeed", current: true }, note: "Follow the current trace from south to north and count how often it changes sides. Neighbouring bands of water pass each other here." },
  { id: "drake", name: "Drake Passage", from: [-55.6, -66.5], to: [-63.2, -60], scene: { surface: "floor", current: true }, note: "From Cape Horn to Antarctica. The current that circles the continent has to come through this gap. At the surface all of it crosses to the same side, fastest in one narrow stream." },
  { id: "atlantic", name: "From Florida to Africa", from: [26, -79.5], to: [21, -17.5], scene: { surface: "floor", shape: "floor" }, note: "An ocean with a mountain range in the middle. Pull the water level down in the trace of the seafloor, and the globe follows." },
  { id: "mariana", name: "Into the Mariana Trench", from: [5.5, 141], to: [18.5, 144], scene: { surface: "floor", shape: "floor", sea: -11000 }, note: "The floor falls away in one narrow slot. In reality it is deeper still: the map behind this trace averages over 22 km." },
  { id: "low", name: "Down to the low of level", from: [-45, 80], to: [7.5, 77.6], scene: { surface: "geoid", shape: "level" }, note: "Two traces of height. Level itself sinks by more than a hundred metres towards India. The sea goes down with it and stays within about a metre of it." },
];

export class Track {
  constructor(core) { Object.assign(this, { core, s: 0.5, d: {} }); }
  set(from, to) {
    const p = arc(from, to, POINTS - 1), at = [];
    for (let i = 0; i < p.length; i += 2) at.push([p[i], p[i + 1]]);
    Object.assign(this, { from, to, at, km: (angleBetween(from, to) * EARTH_RADIUS_M) / 1000 });
    // To the left of the way: positive flow crosses the section towards there.
    this.left = at.map((q, i) => {
      const a = latLonToXyz(...at[Math.max(0, i - 1)]), b = latLonToXyz(...at[Math.min(at.length - 1, i + 1)]), v = b.map((x, k) => x - a[k]), [e, n] = tangents(latLonToXyz(...q));
      const te = v[0] * e[0] + v[1] * e[1] + v[2] * e[2], tn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2], l = Math.hypot(te, tn) || 1;
      return [-tn / l, te / l];
    });
    this.fixed = null; this.read();
  }
  index(s = this.s) { return Math.round(s * (this.at.length - 1)); }
  here(s = this.s) { return this.at[this.index(s)]; }
  // Values along the way. What does not move is read once, when its layer has come.
  read() {
    const { core, at } = this, d = (this.d = { ...(this.fixed || {}) }), s = core.S.scene;
    // At best the native grid; on a phone the sea that is drawn anyway will do.
    const one = (f) => at.map((p) => core.uv(f, ...p, !core.mobile || f !== "ocean" || !s.current));
    const pred = one("pred"), ref = one("ref"), sea = one("ocean"), size = (v) => (v ? Math.hypot(...v) : null);
    d.pred = pred.map(size); d.ref = ref.map(size); d.speed = sea.map(size); this.sea = sea;
    d.error = pred.map((v, i) => (v && ref[i] ? Math.hypot(v[0] - ref[i][0], v[1] - ref[i][1]) : null));
    d.through = sea.map((v, i) => (v ? v[0] * this.left[i][0] + v[1] * this.left[i][1] : null));
    const layer = (n, k) => (core.layers?.get(n) ? at.map((p) => core.layers.sample(n, ...p)?.[k] ?? NaN) : null);
    if (!this.fixed || Object.values(this.fixed).some((v) => !v)) { this.fixed = { push: layer("push", 0), back: layer("push", 1), stretch: layer("stretch", 0), height: layer("height", 0), floor: layer("ground", 0), geoid: layer("ground", 1) }; Object.assign(d, this.fixed); }
  }
  csv() {
    const d = this.d, cols = [["lat", this.at.map((p) => p[0])], ["lon", this.at.map((p) => p[1])], ["wind_forecast_m_s", d.pred], ["wind_reference_m_s", d.ref], ["current_speed_m_s", d.speed], ["current_through_section_m_s", d.through], ["wind_power_mW_m2", d.push], ["stretching_per_day", d.stretch], ["sea_height_m", d.height], ["elevation_m", d.floor], ["geoid_m", d.geoid]].filter((c) => c[1]);
    const put = (v) => (Number.isFinite(v) ? +v.toFixed(4) : "");
    return [["km", ...cols.map((c) => c[0])].join(), ...this.at.map((_, i) => [((this.km * i) / (this.at.length - 1)).toFixed(1), ...cols.map((c) => put(c[1][i]))].join())].join("\n");
  }
}
