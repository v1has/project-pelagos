// Names on the globe, as on an old chart, with the value of what is shown there. Few from afar, more
// from near, first those that have something to say under the present colour, and none on top of
// another. A name is a button: it takes one there. Only a tap counts, though: a drag or a long press that
// begins on a name belongs to the globe beneath, so the names themselves never catch the pointer.
import { el, setChildren } from "./ui.js";
import { SURFACES, formatValue } from "./scene.js";
import { setText } from "./parts.js";
import { PLACES } from "./places.js";
import { LANDMARKS } from "./world.js";
import { matter, style } from "./hand.js";

// The lights of the story stand on the open Earth too, as long as it is the moving sea one looks at. go: the scene one enters there.
export const LIGHTS = LANDMARKS.map((m) => ({ ...m, rank: 1.4, with: ["cspeed"], note: m.kind ?? "a city by the sea" }));
export const shownQuantity = (s) => (s.surface !== "none" ? s.surface : s.current && s.sea > -20 ? "cspeed" : s.wind ? "wspeed" : null);
// Order in which places get their label: the one visited, then what suits the colour, then rank. 0: not now.
export function weigh(p, { quantity, here, near }) {
  if (p === here) return 100;
  const fits = quantity === null ? p.rank === 1 : p.with.includes(quantity);
  if (p.rank > 1 && near < 1.35) return fits ? 1 : 0;
  return fits ? 10 - p.rank : 0;
}
// Do two boxes [x0, y0, x1, y1] touch, with some air between them?
export const collide = (a, b, air = 6) => a[0] < b[2] + air && b[0] < a[2] + air && a[1] < b[3] + air && b[1] < a[3] + air;

export class Hotspots {
  // page: {here(), visit(place), off() -> bool, walls() -> boxes nothing may cover, right() -> the last usable x, passed(point) -> bool: the opening has come that far}
  constructor(core, box, page) {
    Object.assign(this, { core, box, page, t: 1, most: 6 });
    this.tags = [...PLACES, ...LIGHTS].map((p) => { const b = el("button", { class: "tag off", tabindex: "-1" }, el("b", null, p.name), el("span")); b.addEventListener("click", () => page.visit(p)); return { p, b, on: 0, flip: false, want: false }; });
    setChildren(box, this.tags.map((t) => t.b));
    core.on("frame", (dt, ink) => this.frame(dt, ink));
    const tap = core.cam.onTap, c = core.cam.canvas; let hot = null;
    core.cam.onTap = (x, y, ...more) => { const t = this.hit(x, y); if (t) page.visit(t.p); else tap?.(x, y, ...more); };
    c.addEventListener("pointermove", (e) => { const t = e.pointerType === "touch" || e.buttons ? null : this.hit(e.clientX, e.clientY); if (t === hot) return; hot?.b.classList.remove("hot"); hot = t; t?.b.classList.add("hot"); c.classList.toggle("name", !!t); });
  }
  // The name, or its dot, under a point of the screen.
  hit(x, y) {
    const more = this.core.touch ? 12 : 5; let best = null, d = 1e9;
    for (const t of this.tags) { if (!t.live) continue; const r = t.b.getBoundingClientRect(), x0 = r.left - (t.flip ? more : 20), x1 = r.right + (t.flip ? 20 : more); if (x < x0 || x > x1 || y < r.top - more || y > r.bottom + more) continue; const l = Math.hypot(x - (r.left + r.right) / 2, y - (r.top + r.bottom) / 2); if (l < d) { d = l; best = t; } }
    return best;
  }
  measure() { for (const t of this.tags) t.w = 0; }
  _decide(quantity, here) {
    const { core, page } = this, { cam } = core, limb = cam.limb(), near = cam.pose ? 1.6 : core.fitted / cam.dist, right = page.right(), taken = [...page.walls()], most = this.most + (near > 1.4 ? 3 : quantity === "cspeed" ? 2 : 0); let n = 0;
    const order = this.tags.map((t) => ({ t, k: weigh(t.p, { quantity, here, near }) })).map((o) => ({ ...o, k: o.k && o.k + (o.t.want ? 1.5 : 0) })).sort((a, b) => b.k - a.k);       // a name that is there stays if it can
    for (const { t, k } of order) {
      const at = !k || n >= most ? null : core.locate(...t.p.at); t.want = false;
      if (!at || at[1] < 46 || at[1] > innerHeight - 40 || at[0] < 12 || at[0] > right - 8) continue;
      if (limb && Math.hypot(at[0] - limb.x, at[1] - limb.y) > 0.93 * limb.r) continue;       // at the very edge everything is foreshortened
      t.w ||= t.b.offsetWidth + 4; t.h ||= t.b.offsetHeight;
      for (const flip of t.flip ? [true, false] : [false, true]) {
        const x0 = flip ? at[0] - 14 - t.w : at[0] + 14, b = [x0, at[1] - 15, x0 + t.w, at[1] + t.h - 15];
        if (x0 < 8 || x0 + t.w > right || taken.some((q) => collide(b, q))) continue;
        t.flip = flip; t.want = true; taken.push(b, [at[0] - 6, at[1] - 6, at[0] + 6, at[1] + 6]); n++; break;
      }
    }
    this._values(quantity);
  }
  frame(dt, ink) {
    const { core, page } = this, off = page.off(), here = page.here(); this.t += dt;
    if (off) for (const t of this.tags) t.want = false; else if (this.t > 0.12) { this.t = 0; this._decide(shownQuantity(core.S.scene), here); }
    for (const t of this.tags) {
      const at = !t.want && t.on < 0.02 ? null : core.locate(...t.p.at); t.on += ((t.want && at && page.passed(at) ? 1 : 0) - t.on) * (1 - Math.exp(-dt * (off ? 20 : 9)));
      const show = !!at && t.on > 0.02; if (show !== t.shown) { t.shown = show; t.b.classList.toggle("off", !show); }
      const live = show && t.want && t.on > 0.5; if (live !== t.live) { t.live = live; t.b.tabIndex = live ? 0 : -1; t.b.classList.toggle("live", live); }
      if (!show) continue;
      const me = t.p === here; t.b.classList.toggle("left", t.flip); t.b.classList.toggle("here", me); t.b.style.setProperty("opacity", t.on.toFixed(2));
      t.b.style.setProperty("transform", `translate(${(at[0] + (t.flip ? -14 : 14)).toFixed(1)}px, ${(at[1] - 15).toFixed(1)}px)${t.flip ? " translateX(-100%)" : ""}`);
      const g = ink._on(); g.globalAlpha = t.on; ink.dot(...t.p.at, { r: me ? 4.5 : 2.8, fill: me ? "#f2559b" : "#f3f6f7", ring: "rgba(4,6,10,0.8)", width: 1.5 });
      if ((t.p.lesson || t.p.go) && !me) ink.dot(...t.p.at, { r: 7, fill: null, ring: "rgba(243,246,247,0.9)", width: 1.2 });
      g.globalAlpha = 1;
    }
  }
  _values(id) {
    const { core } = this, kind = matter(core.S.scene);
    for (const t of this.tags) {
      if (!t.want) continue;
      const speed = kind === "water" ? core.value("cspeed", ...t.p.at, false) : kind === "air" ? core.value("wspeed", ...t.p.at, false) : NaN, w = style(kind, speed), key = `${w.slope}|${w.weight}`;
      if (key !== t.key) { t.key = key; t.b.style.setProperty("--slope", `${w.slope}deg`); t.b.style.setProperty("--weight", `${w.weight}`); }
      if (t.p.go) { setText(t.b.lastChild, t.p.note); continue; }
      const n = t.b.lastChild, was = n.textContent, v = id ? core.value(id, ...t.p.at, false) : NaN, st = id ? core.stateOf(v, ...t.p.at) : { state: "none" };
      setText(n, st.state === "loading" ? was : Number.isFinite(v) ? `${formatValue(id, v)} ${SURFACES[id].unit}` : st.state === "gap" ? "no data here" : "");
      if (n.textContent.length !== was.length) t.w = 0;
    }
  }
}
