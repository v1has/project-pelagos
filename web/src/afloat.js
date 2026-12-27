// What if it were not water? Beside the dye, at the same place and hour, one may let go oil, a person or a raft. The dye is the
// water itself (release.js). The others are the same water and a push of the wind (drift-engine.js), and end where they meet the
// coast that is drawn. So what is seen between the two is what the wind does. One thing at a time: three together hid each other.
//
// Not in here, and said so on the page: oil ageing, sinking or being stirred in, waves, tides. How sure all this is: the
// experiment "adrift", which "how sure?" opens at the same place.
import { drift, disc, THINGS, ASHORE, LEFT } from "./drift-engine.js";
import { Forcing } from "./drift-data.js";
import { loadShore } from "./shore.js";
import { Dye } from "./dye.js";
import { distanceKm } from "./release.js";
import { latLonToXyz } from "./geo.js";
import { HUE } from "./diagram.js";

export const NAMES = { oil: "oil", person: "a person", raft: "a raft" };
export const LONG = { oil: 24, person: 72, raft: 72 };       // hours followed at first: beyond a day, too much happens to oil that is not in here

export class Afloat {
  constructor(core) { Object.assign(this, { core, force: new Forcing(core.src.ocean, core.src.ref), thing: null, busy: "", error: "", o: null, turn: 0, hours: 0 }); this.dye = new Dye(core.gl, { n: core.mobile ? 700 : 1500 }); this.n = this.dye.n; }
  clear() { this.turn++; this.dye.clear(); Object.assign(this, { thing: null, busy: "", error: "", o: null, hours: 0 }); }

  async letGo(thing, hours = LONG[thing]) {
    const { core } = this, r = core.dye?.run; if (!r || r.ink !== "water" || r.error === "land") return null; if (this.thing === thing && this.hours === hours) { this.clear(); core.replay(); return null; }
    const turn = ++this.turn, T = Math.min(hours, r.hours); this.busy = thing; this.error = ""; core.emit("dye");
    try {
      const [shore] = await Promise.all([loadShore(), this.force.load(r.t0, r.t0 + (r.frozen ? 0.01 : T), undefined, [r.lat, r.lon])]), land = (await core.coastAt(r.lat, r.lon, shore.land)) || shore.land; if (turn !== this.turn || core.dye?.run !== r) return null;
      const films = this.force.films(r.lat, r.lon, r.t0, r.t0 + (r.frozen ? 0.01 : T)); if (!films[0] || !films[1]) throw new Error("no data here");
      this.o = letGo({ lat: r.lat, lon: r.lon, km: r.km, t0: r.t0, hours: T, frozen: r.frozen }, thing, films, land, this.n);
      this.dye.show({ ...this.o.specks, hours: T, lat: r.lat, lon: r.lon, km: r.km, t0: r.t0, ink: thing }); Object.assign(this, { thing, hours: T, films }); core.replay(T);
    } catch (e) { console.warn(e); if (turn === this.turn) { this.clear(); this.error = "The wind and the sea of these days could not be loaded. Try again."; } }
    if (turn === this.turn || this.error) { this.busy = ""; core.emit("dye"); } return this.o;
  }
  // What became of it by now, beside the dye: {thing, km, land, hours} or null.
  facts() {
    const { o, core } = this, t = core.dyeTime(), r = core.dye?.run; if (!o || !r) return null;
    const h = Math.min(this.hours, Math.max(0, t - r.t0)), s = this.dye.stats(t), w = core.dye.stats(t); let ash = 0; for (let i = 0; i < o.n; i++) if (o.r.fate[i] === ASHORE && o.r.when[i] > 0 && o.r.when[i] <= h) ash++;
    return { thing: this.thing, hours: h, km: s && w ? distanceKm(...s.at, ...w.at) : null, land: o.wet ? ash / o.wet : 0, at: s?.at, dye: w?.at };
  }
  draw(view, scale, px) { if (this.o) this.dye.draw(view, this.core.dyeTime(), scale, px); }
  // Names on the globe, and the push that makes the difference.
  ink(pen) {
    const f = this.facts(); if (!f?.at || f.hours < 2) return; const { core } = this, p = core.locate(...f.at), q = f.dye && core.locate(...f.dye); if (!p) return;
    const far = q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : 0; if (far > 46) { pen.text("dye", q[0], q[1], { size: 14, align: "center", color: "#fff" }); pen.text(NAMES[this.thing], p[0], p[1], { size: 14, align: "center", color: "#fff" }); }
    const v = wind(this.films[1], core.dye.run.frozen ? core.dye.run.t0 : core.dyeTime(), f.at), s = v && Math.hypot(...v); if (s > 1) pen.arrowAt(...f.at, v, Math.min(110, 16 + 7 * s), { color: HUE.push, width: 2, label: `wind, ${Math.round(s)} m/s`, size: 13 });
  }
}
function wind(film, t, [lat, lon]) { const g = film.grid, w = film.at(t), r = Math.round((lat - g.lat0) / g.dlat), c = Math.round(((((lon - g.lon0) % 360) + 360) % 360) / g.dlon), i = r * g.nlon + c; return r >= 0 && r < g.nlat && c < g.nlon ? [w.u[i], w.v[i]] : null; }

// The reckoning, without a page: n specks of a thing from the disc of the dye. wet: how many began in the water.
export function letGo({ lat, lon, km, t0, hours, frozen = false }, thing, [cur, air], land, n = 1500) {
  const [la, lo] = disc(lat, lon, km, n), r = drift(la, lo, t0, hours, cur, air, THINGS[thing], { land, frozen }), pos = new Float32Array(3 * n * (hours + 1)), q = new Float32Array(n).map((_, i) => Math.sqrt((i + 0.5) / n)); let wet = 0;
  for (let i = 0; i < n; i++) {
    if (r.when[i] === 0) continue; wet++;                                     // began on land or where there are no data
    for (let h = 0; h <= hours; h++) if (!(r.fate[i] === LEFT && r.when[i] <= h)) pos.set(latLonToXyz(r.lat[h * n + i], r.lon[h * n + i]), 3 * (h * n + i));
  }
  return { r, n, wet, specks: { pos, q } };
}
