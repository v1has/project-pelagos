// What is known of a pressed place, on the open Earth: how the water runs there, the wind, how high the sea stands, how deep it is. The numbers stand
// beside the place itself and run on with the clock. They are those of the models and maps the page has already, and it says of which hour.
import { el, setChildren } from "./ui.js";
import { button, setText, dateText } from "./parts.js";
import { fmtLat, fmtLon } from "./geo.js";

export const ROWS = { ocean: "current", ref: "wind", height: "sea height", floor: "sea floor" };
// One row for each thing that has a number here: [name, number with unit, more]. list: core.readings().
export function rowsOf(list, only = Object.keys(ROWS)) {
  const out = []; for (const id of only) { const r = list.find((q) => q.id === id); if (!r || ["gap", "edge", "land", "none"].includes(r.state)) continue; const wait = r.state === "loading", up = id === "floor" && !wait && !r.value.startsWith("\u2212"); out.push([up ? "land" : ROWS[id], wait ? "\u2026" : `${id === "floor" ? r.value.replace(/^[\u2212+]/, "") : r.value} ${r.unit.replace("m s\u207b\u00b9", "m/s")}`, wait ? "" : id === "floor" ? (up ? "above the sea" : "down") : id === "height" ? (r.value.startsWith("\u2212") ? "below its middle" : "above its middle") : r.more]); }
  return out;
}
export class Point {
  constructor(quiet) {
    Object.assign(this, { quiet, core: quiet.core, at: null, age: 0 }); this.where = el("b"); this.rows = el("dl"); this.when = el("p", { class: "fine" }); this.dye = button("let dye go here", () => { const { at } = this; this.hide(); quiet.press(at, true); });
    this.box = el("section", { id: "point", hidden: "", "aria-label": "What is known of this place", "aria-live": "polite" }, this.where, this.rows, this.dye, this.when);
  }
  // only: which of them. In a scene that tells of another year the sea and the wind of this one would be out of place; the heights are not.
  show(at, only) { this.at = at; this.only = only; this.core.S.asking = true; this.age = 0; this.key = ""; this.core.loadLayers(["ground", "height"]); setText(this.where, `${fmtLat(at[0])}  ${fmtLon(at[1])}`); this.dye.hidden = !this.core.pourable(...at) || this.core.onLand(...at); this.box.hidden = false; this.said = null; this._fill(); }
  hide() { this.at = null; this.core.S.asking = false; this.box.hidden = true; }
  _fill() {
    const rows = rowsOf(this.core.readings(...this.at), this.only), key = rows.map((r) => r[0]).join(); if (key !== this.key) { this.key = key; setChildren(this.rows, rows.length ? rows.map(([name]) => el("div", null, el("dt", null, name), el("dd"), el("i"))) : el("p", null, "Nothing is known here.")); }
    rows.forEach(([, value, more], i) => { const n = this.rows.children[i].children; setText(n[1], value); setText(n[2], more); }); setText(this.when, this.only ? "ETOPO 2022, NOAA." : `${dateText(this.core)}. From models and maps.`);
  }
  // free: nothing else goes on, so it stays; in the story it goes by itself after a while.
  frame(dt, ink, free) {
    if (!this.at) return; const { box, core } = this; this.age += dt; if (box.matches(":hover, :focus-within")) this.age = 0; if ((!free && this.age > (this.quiet.act ? 8 : 16)) || core.guest?.solo?.()) { this.hide(); return; } if ((this.said = (this.said ?? 0) + dt) > 0.25) { this.said = 0; this._fill(); }
    const p = core.locate(...this.at), W = innerWidth, H = innerHeight, w = box.offsetWidth, h = box.offsetHeight; box.style.setProperty("opacity", p ? "1" : "0"); box.style.setProperty("pointer-events", p ? "auto" : "none"); if (!p) return;
    // Beside the place, where it covers least: neither the words of the story, nor the lights with names, nor the edge.
    const phone = this.quiet.page.phone(), low = H - (phone ? 170 : 110), over = (x, y, r) => Math.max(0, Math.min(x + w, r.right + 14) - Math.max(x, r.left - 14)) * Math.max(0, Math.min(y + h, r.bottom + 8) - Math.max(y, r.top - 8));
    const taken = [this.quiet.box, ...document.querySelectorAll("#seed")].map((n) => n.getBoundingClientRect()).filter((r) => r.width && r.height); taken.push({ left: p[0], right: p[0], top: p[1], bottom: p[1] });
    const hit = ([x, y]) => taken.reduce((a, r) => a + over(x, y, r), 0) + 3 * h * (Math.max(0, 10 - x) + Math.max(0, x + w - W + 10));
    const y = Math.max(60, Math.min(low - h, p[1] - 0.35 * h)), mid = Math.max(12, Math.min(W - w - 12, p[0] - w / 2)), ways = [[p[0] + 30, y], [p[0] - 30 - w, y], [mid, p[1] - 30 - h], [mid, p[1] + 30]].filter((q) => q[1] >= 50 && q[1] + h <= low + 30), to = ways.reduce((a, q) => (hit(q) < hit(a) - 40 ? q : a), ways[0] ?? [mid, y]);
    box.style.setProperty("transform", `translate(${to[0].toFixed(1)}px, ${to[1].toFixed(1)}px)`); ink.dot(...this.at, { r: 6.5, fill: null, ring: "#fff", width: 1.6 }); ink.dot(...this.at, { r: 1.8, fill: "#fff" });
  }
}
