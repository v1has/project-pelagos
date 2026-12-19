// The sounding line: the one control that changes what the globe is. A lead hangs on a thin line
// at the edge of the screen; pulling it down takes the visitor from the wind to the shape of
// gravity (stops.js). Between the hills of the sea and the seafloor the lead's height is the
// water level, so there it may be left anywhere; elsewhere it settles on the nearest knot.
import { el, setChildren } from "./ui.js";
import { STOPS, LAST, indexOf, nearest, waterLevel, heightText } from "./stops.js";

const HILLS = indexOf("hills");
const clamp = (x) => Math.min(LAST, Math.max(0, x));
export const draining = (s) => s > HILLS + 0.015 && s < HILLS + 0.97;

// Where the lead comes to rest when let go at s.
export function settle(s) { return draining(s) ? s : nearest(s); }

// One step of the way from s to goal, at an even, unhurried pace; slower while water drains.
export function glide(s, goal, dt) {
  const gap = goal - s, most = (s > HILLS && s < HILLS + 1) || (s === HILLS && gap > 0) || (s === HILLS + 1 && gap < 0) ? 0.5 : 1.7;
  const step = Math.min(Math.abs(gap), Math.max(0.15 * dt, Math.min(most * dt, Math.abs(gap) * (1 - Math.exp(-dt * 5)))));
  return Math.abs(gap) < 1e-3 ? goal : s + Math.sign(gap) * step;
}

export class SoundingLine {
  // box: the element; onReach(i): the nearest stop changed; onGrab: the visitor is about to move it.
  constructor(box, { s = 2, onReach = () => {}, onGrab = () => {}, still = false } = {}) {
    Object.assign(this, { box, s, goal: s, onReach, onGrab, still });
    this.at = nearest(s);
    this.dragging = false;
    this.rope = el("div", { class: "rope" });
    this.lead = el("div", { class: "lead", role: "slider", tabindex: "0", "aria-orientation": "vertical", "aria-label": "sounding line",
      "aria-valuemin": "0", "aria-valuemax": String(LAST) }, el("i"));
    this.knots = STOPS.map((t, i) => {
      const b = el("button", { class: "knot", tabindex: "-1", style: { "--y": `${(i / LAST) * 100}%` } }, el("span", null, t.label));
      b.addEventListener("click", () => this.go(i));
      b.addEventListener("pointerenter", () => onGrab(i));
      return b;
    });
    setChildren(box, this.rope, this.knots, this.lead);
    const move = (e) => { const r = box.getBoundingClientRect(); this.goal = clamp(((e.clientY - r.top) / r.height) * LAST); this.s = this.goal; this.lately(); };
    this.lead.addEventListener("pointerdown", (e) => {
      e.preventDefault(); this.lead.focus({ preventScroll: true });
      try { this.lead.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
      this.dragging = true; box.classList.add("drag"); onGrab(this.at);
    });
    this.lead.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });
    this.lead.addEventListener("pointermove", (e) => { if (this.dragging) move(e); });
    for (const k of ["pointerup", "pointercancel"]) this.lead.addEventListener(k, () => {
      if (!this.dragging) return;
      this.dragging = false; box.classList.remove("drag");
      this.goal = settle(this.s);
    });
    box.addEventListener("wheel", (e) => { e.preventDefault(); this._wheel = (this._wheel || 0) + e.deltaY; if (Math.abs(this._wheel) > 60) { this.step(Math.sign(this._wheel)); this._wheel = 0; } }, { passive: false });
    this.lead.addEventListener("keydown", (e) => { if (this.key(e)) e.preventDefault(); });
    this.render();
  }

  // Arrow up and down: next stop; with shift: a little of the way, to set the water level.
  key(e) {
    const d = { ArrowDown: 1, ArrowUp: -1, PageDown: 1, PageUp: -1 }[e.key];
    if (d) { if (e.shiftKey) this.go(clamp(this.goal + 0.04 * d), true); else this.step(d); return true; }
    if (e.key === "Home" || e.key === "End") { this.go(e.key === "Home" ? 0 : LAST); return true; }
    return false;
  }
  step(d) { this.go(clamp(d > 0 ? Math.floor(this.goal + 1e-6) + 1 : Math.ceil(this.goal - 1e-6) - 1)); }
  go(s, exact = false) { this.goal = exact && draining(s) ? s : settle(s); this.onGrab(nearest(this.goal)); this.lately(); }

  // Names stay for a moment after a move, then only the present one does.
  lately() { this.box.classList.add("lately"); clearTimeout(this._t); this._t = setTimeout(() => this.box.classList.remove("lately"), 2600); }

  update(dt) {
    const was = this.s;
    if (!this.dragging) this.s = this.still ? this.goal : glide(this.s, this.goal, dt);
    const i = nearest(this.s);
    if (i !== this.at) { this.at = i; if (this.dragging) navigator.vibrate?.(8); this.onReach(i); }
    if (was !== this.s || this.s !== this._drawn) this.render();
  }

  render() {
    this._drawn = this.s;
    this.box.style.setProperty("--s", `${(this.s / LAST) * 100}%`);
    this.knots.forEach((b, i) => b.classList.toggle("on", i === this.at));
    const wet = draining(this.s);
    this.lead.setAttribute("aria-valuenow", this.s.toFixed(2));
    this.lead.setAttribute("aria-valuetext", wet ? `water level ${heightText(waterLevel(this.s))}` : STOPS[this.at].label);
  }
}
