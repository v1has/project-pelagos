// Three things that reach a shore, on one scale of time: a wave in hours, oil in days, the sea itself in decades. The scale is the way
// between them; each decade of time has the same length. It comes once a visitor has let dye go, and carries their dye as well.
import { el, setChildren } from "./ui.js";
import { button } from "./parts.js";

const HOUR = 1, DAY = 24, YEAR = 8766, FROM = 0.4, TO = 130 * YEAR;
export const placeOn = (h) => (Math.log(h) - Math.log(FROM)) / (Math.log(TO) - Math.log(FROM));
export const THINGS = [
  { id: "wave", name: "a wave", when: "hours", span: [0.5 * HOUR, 24 * HOUR], hint: "11 March 2011: how long a wave needs to cross an ocean" },
  { id: "oil", name: "oil", when: "days", span: [3 * DAY, 120 * DAY], hint: "The Gulf of Mexico in 2010, and 72 hours anywhere" },
  { id: "sea", name: "the sea itself", when: "decades", span: [10 * YEAR, 125 * YEAR], hint: "The tide gauges of the world, and five towns where the sea is coming up" },
];

export class Shores {
  constructor(quiet) {
    this.quiet = quiet; const at = (h) => `${(100 * placeOn(h)).toFixed(2)}%`;
    this.items = THINGS.map((t) => { const b = button("", () => quiet.enter(t.id), { class: "arrival", title: t.hint, "aria-pressed": "false" }), [a, z] = t.span.map(placeOn); b.style.setProperty("--a", `${100 * a}%`); b.style.setProperty("--w", `${100 * (z - a)}%`); setChildren(b, el("b", null, t.name), el("i", { "aria-hidden": "true" })); return [t.id, b]; });
    const marks = [["1 hour", HOUR], ["1 day", DAY], ["1 month", 30 * DAY], ["1 year", YEAR], ["100 years", 100 * YEAR]].map(([n, h]) => { const s = el("span", { class: "tick" }, n); s.style.setProperty("--a", at(h)); return s; });
    this.mine = el("span", { class: "mine", hidden: "", title: "your dye: five days" }); this.mine.style.setProperty("--a", at(5 * DAY));
    this.root = el("nav", { id: "shores", "aria-label": "What reaches a shore: in hours, in days, in decades", hidden: "" }, el("p", null, "What reaches a shore"), el("div", { class: "scale" }, ...this.items.map((i) => i[1]), this.mine, ...marks));
  }
  come() { if (!this.root.hidden) return; this.root.hidden = false; document.body.classList.add("shores"); this.quiet.page.layout(); }
  show(name) { for (const [id, b] of this.items) b.setAttribute("aria-pressed", `${id === name}`); this.mine.hidden = !this.quiet.tried; }
}
