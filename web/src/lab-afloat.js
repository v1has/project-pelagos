// What happens to something lost at sea: the lab's first experiment. Oil, a person or a raft is let go, and beside it the water it began in, for three
// days. The difference between the two is what the wind does. The dashed line holds 90 of 100 computed ends when what is unknown about the currents is let vary
// (drift-run.js, drift-engine.js); orange marks the coast that is reached. How it was checked: docs/experiments/adrift-results.md.
import { follow, PLAIN, HOURS } from "./drift-run.js";
import { Forcing } from "./drift-data.js";
import { loadShore } from "./shore.js";
import { Dye } from "./dye.js";
import { HUE } from "./diagram.js";
import { HIT } from "./event-draw.js";

export const THING = { oil: "oil", person: "a person", raft: "a raft" }, LASTS = HOURS;
export const TRY = [["off Cornwall", 49.6, -7, 0], ["off South Africa", -34, 26.5, 96], ["off Mauritius", -20.9, 57.9, 48]];      // hours after the data begin
const track = (path, t0) => path.map(([lat, lon], h) => ({ tH: t0 + h, lat, lon })), short = (name) => name.split(",")[0];
// What is said about the land: of 100 computed ways how many reach it, when the first does, and where most of them do.
export function landSaid(m) {
  if (!(m.ashore > 0)) return "none in three days"; const n = Math.round(100 * m.ashore), top = m.coasts[0];
  return `${n < 1 ? "fewer than 1" : n} of 100, the first after ${Math.round(m.first)} hours${top ? `, most at ${short(top.name)}` : ""}`;
}

export class Lost {
  constructor({ gl, src, coastAt }) { Object.assign(this, { force: new Forcing(src.ocean, src.ref), coastAt, specks: new Dye(gl, { n: 900 }), m: null, turn: 0 }); }
  clear() { this.turn++; this.m = null; this.specks.clear(); }
  // onPart(share): while the days are fetched. Null when something else was asked for in the meantime. frozen: the sea of that hour stands still.
  async go(lat, lon, t0, thing, frozen, onPart) {
    this.clear(); const turn = this.turn, at = [lat, lon], how = { ...PLAIN, thing, t0, still: frozen }, [shore] = await Promise.all([loadShore(), this.force.load(t0, t0 + HOURS, (x) => { if (turn === this.turn) onPart(x); }, at)]); if (turn !== this.turn) return null;
    const land = (await this.coastAt(lat, lon, shore.land)) || shore.land; if (turn !== this.turn) return null; if (land(lat, lon)) return { error: "That is land. Try the water." };
    const films = this.force.films(lat, lon, t0, t0 + HOURS); if (!films[0] || !films[1]) return { error: "There is no data here. Try another sea." };
    const m = follow(at, films, how, shore, { n: [900, 300], land }), water = follow(at, films, { ...how, noWind: true }, shore, { n: [300, 0], land });
    if (m.best.when.every((w) => w < 1) || m.path.length < 2) return { error: "The model has no water here. Try a little further out." };
    this.m = m; this.specks.show({ ...m.specks(), ink: "yours" }); return { m, a: track(m.path, t0), b: track(water.path, t0), round: (m.outline(HOURS)?.lines ?? []).flat().map(([la, lo]) => ({ lat: la, lon: lo })) };
  }
  _h(t) { return Math.min(HOURS, Math.max(0, t - this.m.how.t0)); }
  draw(view, t, scale, px) { if (this.m) this.specks.draw(view, this._h(t), scale, px); }
  ink(pen, t) {
    const { m } = this; if (!m) return; const h = this._h(t); if (h > 1) for (const l of m.between(h).lines) pen.path(l, { color: HUE.you, width: 1.5, dash: [6, 5] });
    for (const c of m.cells) { let k = 0; while (k < c.hours.length && c.hours[k] <= h) k++; if (k) pen.dot(...c.at, { r: 1.6 + 2.4 * Math.min(1, Math.sqrt(k / (0.02 * m.doubt.n))), fill: HIT }); }
  }
}
