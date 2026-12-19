// Bottom sheets for phones. The same panels the desktop shows in fixed places (layers, release
// lab, inspector) slide up from the timeline instead, one at a time, and the globe moves into
// the space that is left. style.css does the layout; this file decides which sheet is up, how
// far, and follows the finger on its handle. Outside the phone layout it does nothing.
//
// A sheet is as tall as its content, up to a limit: "peek" (a few lines), "half" or "full".

// Narrow windows, and phones on their side. The same condition is in style.css.
export const PHONE = "(max-width: 760px), (max-height: 520px) and (pointer: coarse)";

const SHARE = { peek: 0.3, half: 0.5, full: 1 };   // of the room between header and timeline

export class Sheets {
  // panels: {name: {box, base, peek}}. base: the panel stays, underneath, while a menu is on
  // top. peek: pulled down it rests at a few lines instead of closing.
  // room(): {height, side}: CSS px a sheet may use; side: it stands beside the globe.
  // onClose(name): the visitor pulled a sheet away.
  constructor(panels, { room, onClose, onChange = () => {} }) {
    Object.assign(this, { panels, room, onClose, onChange });
    this.mq = matchMedia(PHONE);
    this.base = null;      // lab or inspector
    this.over = null;      // layers or sources
    this.snap = {};        // name -> how far up it is
    for (const [name, p] of Object.entries(panels)) {
      p.box.classList.add("sheet");
      p.grab = p.box.querySelector(".grab");
      p.grab.addEventListener("click", () => this.step(name));
      this._drag(name, p);
    }
    addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !this.mq.matches || !this.over) return;
      e.stopImmediatePropagation();      // close this one, not the lab beneath it
      this.close(this.over);
    }, true);
  }

  get top() { return this.over || this.base; }

  open(name, snap = "half") {
    if (this.panels[name].base) { this.base = name; this.over = null; } else this.over = name;
    this.panels[name].box.scrollTop = 0;
    this._to(name, snap);
  }
  close(name) {
    if (this.over === name) this.over = null;
    if (this.base === name) this.base = null;
    this._apply();
  }
  toggle(name) { if (this.top === name) this.close(name); else this.open(name); }

  // The handle, pressed: up one stop, and from the top back down.
  step(name) {
    const p = this.panels[name], s = this.snap[name], more = p.box.scrollHeight > p.box.clientHeight + 2;
    if (s === "peek") this._to(name, "half");
    else if (s === "half" && more && !this.room().side) this._to(name, "full");
    else if (p.peek) this._to(name, "peek");
    else this.onClose(name);
  }

  // Window turned or resized.
  refresh() { this._apply(); }

  _to(name, snap) { this.snap[name] = snap; this._apply(); }

  _limit(snap) {
    const { height, side } = this.room();
    return Math.round(height * (side && snap !== "peek" ? 1 : SHARE[snap]));
  }

  _apply() {
    const on = this.mq.matches;
    for (const [name, p] of Object.entries(this.panels)) {
      const up = on && this.top === name, peek = up && this.snap[name] === "peek";
      // Animate from the height on screen now: a limit far above the content would look like a delay.
      if (up) { p.box.style.setProperty("max-height", `${p.box.classList.contains("up") ? p.box.offsetHeight : 0}px`); void p.box.offsetHeight; }
      p.box.classList.toggle("up", up);
      p.box.classList.toggle("peek", peek);
      p.grab.setAttribute("aria-expanded", String(up && !peek));
      if (up) p.box.style.setProperty("max-height", `${this._limit(this.snap[name])}px`);
      else p.box.style.removeProperty("max-height");
    }
    this.onChange();
  }

  _drag(name, p) {
    let from = null;
    const start = (e) => {
      const b = e.target.closest("button");
      if (!this.mq.matches || (b && b !== e.currentTarget)) return;      // the close button is not a handle
      from = { id: e.pointerId, y: e.clientY, last: e.clientY, at: performance.now(), v: 0, h: p.box.offsetHeight, moving: false };
    };
    const move = (e) => {
      if (!from || e.pointerId !== from.id) return;
      const dy = from.y - e.clientY;
      if (!from.moving) {
        if (Math.abs(dy) < 8) return;
        from.moving = true;
        p.box.classList.add("drag");
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* already lifted */ }
      }
      const now = performance.now(), dt = now - from.at;
      if (dt > 0) from.v += ((from.last - e.clientY) / dt - from.v) * Math.min(1, dt / 40);   // px per ms, upwards
      from.last = e.clientY; from.at = now;
      p.box.style.setProperty("max-height", `${Math.max(0, Math.min(this._limit("full"), from.h + dy))}px`);
    };
    const end = (e) => {
      if (!from || e.pointerId !== from.id) return;
      const f = from;
      from = null;
      p.box.classList.remove("drag");
      if (!f.moving) return;
      const goal = p.box.offsetHeight + (performance.now() - f.at > 100 ? 0 : f.v) * 160;
      // The nearest stop, a flick counting as more distance. Stops the content does not tell
      // apart count once.
      const most = p.box.scrollHeight, stops = p.peek ? [] : [[null, 0]];
      for (const s of ["peek", "half", "full"]) {
        if ((s === "peek" && !p.peek) || (s === "full" && this.room().side)) continue;
        const h = Math.min(most, this._limit(s));
        if (!stops.length || h > stops.at(-1)[1] + 8) stops.push([s, h]);
      }
      const [snap] = stops.reduce((a, b) => (Math.abs(b[1] - goal) < Math.abs(a[1] - goal) ? b : a));
      if (snap) this._to(name, snap); else this.onClose(name);
      // Letting go is not also a press of the handle.
      const stop = (c) => { c.stopPropagation(); c.preventDefault(); };
      addEventListener("click", stop, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", stop, { capture: true }), 50);
    };
    for (const h of [p.grab, p.box.querySelector(".head")]) {
      h.addEventListener("pointerdown", start);
      h.addEventListener("pointermove", move);
      // Ours, not a fling: Chrome would swallow the next tap after one (camera.js).
      h.addEventListener("touchmove", (e) => { if (e.cancelable && this.mq.matches) e.preventDefault(); }, { passive: false });
      h.addEventListener("pointerup", end);
      h.addEventListener("pointercancel", end);
    }
  }
}
