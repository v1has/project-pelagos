// The chart: one trace for every quantity along the section, from the wind down to the shape of
// level, all on the same distance. The sounding line hangs through them. Moved sideways it goes along
// the section, and the globe marks the place; its lead, moved up and down, chooses which trace
// colours the globe. On a phone the line hangs still and the chart is pulled along under it.
import { SURFACES, DRAINED, formatValue } from "./scene.js";
import { el, setChildren } from "./ui.js";
import { letters } from "./hand.js";
import { rampColor } from "./colormap.js";
import { n0 } from "./stops.js";
import { fmtLat, fmtLon, currentTowardDeg } from "./geo.js";
import { rose } from "./core.js";
import { setText } from "./parts.js";

// colours: what the trace can put on the globe. move / shape: what else of it the globe can take on.
const BANDS = [
  { id: "wind", colours: ["wspeed", "werror"], move: "wind", tall: 1.15 },
  { id: "current", colours: ["cspeed", "rossby"], move: "current", tall: 1.35 },
  { id: "push", colours: ["push", "pushback"], tall: 0.8 },
  { id: "stretch", colours: ["stretch"], tall: 0.7 },
  { id: "height", colours: ["height"], shape: "hills", tall: 1.35 },
  { id: "floor", colours: ["floor"], shape: "floor", tall: 2.1 },
  { id: "level", colours: ["geoid"], shape: "level", tall: 0.85 },
];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), INK = "#dfe6ec", GRID = "rgba(120,160,195,0.17)", DIM = "#8f9cab";
const ends = (v, least) => { const ok = (v || []).filter(Number.isFinite); if (!ok.length) return [-least / 2, least / 2]; let a = Math.min(...ok), b = Math.max(...ok); if (b - a < least) { const m = (a + b) / 2; a = m - least / 2; b = m + least / 2; } const pad = 0.12 * (b - a); return [a - pad, b + pad]; };

export class Chart {
  // onMove(): the place on the line changed
  constructor(core, box, track, { onMove = () => {}, phone }) {
    Object.assign(this, { core, box, track, onMove, phone, w: 0, h: 0, rows: [] });
    this.roll = el("div", { class: "roll" }, el("div", { class: "long" })); this.cv = el("canvas", { role: "img", "aria-label": "values along the section" }); this.g = this.cv.getContext("2d");
    this.labels = el("div", { class: "labels" }); this.lead = el("div", { class: "weight", role: "slider", tabindex: "0", "aria-label": "sounding line: left and right along the section, up and down between traces", "aria-valuemin": "0", "aria-valuemax": "100" }, el("i"));
    this.hair = el("div", { class: "hair" }, el("div", { class: "where" }), BANDS.map(() => el("div", { class: "val" })), this.lead);
    this.level = el("div", { class: "level", role: "slider", tabindex: "0", "aria-label": "water level", "aria-valuemin": `${DRAINED}`, "aria-valuemax": "0" }, el("span"));
    setChildren(box, this.cv, this.roll, this.labels, this.level, this.hair);
    setChildren(this.labels, BANDS.map((b) => {
      const n = el("div", { class: "band" }, b.colours.map((id) => { const c = el("button", { class: "colour", "data-id": id }, el("i"), SURFACES[id].label); c.firstChild.style.setProperty("background", `linear-gradient(90deg, ${[0.05, 0.3, 0.5, 0.7, 0.95].map((x) => `rgb(${rampColor(core.ramp(id), x)})`).join()})`); c.addEventListener("click", () => core.setScene({ surface: core.S.scene.surface === id ? "none" : id })); return c; }));
      if (b.move || b.shape) { const t = el("button", { class: "also" }, b.move ? "moving" : "raised"); t.addEventListener("click", () => { const s = core.S.scene; core.setScene(b.move ? { [b.move]: !s[b.move], ...(b.move === "current" && s.sea < -20 ? { sea: 0 } : {}) } : { shape: s.shape === b.shape ? "ball" : b.shape }); }); n.append(t); }
      return n;
    }));
    this._hands();
  }
  _hands() {
    const { roll, lead, level, core, track } = this, at = (e) => (e.clientX - this.box.getBoundingClientRect().left) / this.w;
    let mode = null;
    roll.addEventListener("pointerdown", (e) => { if (this.phone() || e.button) return; e.preventDefault(); roll.setPointerCapture(e.pointerId); mode = "x"; this.move(at(e)); });
    roll.addEventListener("pointermove", (e) => { if (mode) this.move(at(e)); });
    for (const k of ["pointerup", "pointercancel"]) roll.addEventListener(k, () => (mode = null));
    roll.addEventListener("scroll", () => { if (this.phone() && this.long) { track.s = clamp(roll.scrollLeft / this.long, 0, 1); this.touched = performance.now(); this.draw(); this.onMove(); } }, { passive: true });
    // The lead: both ways at once.
    lead.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); lead.setPointerCapture(e.pointerId); lead.focus({ preventScroll: true }); this.held = true; this.from = [e.clientX, track.s]; });
    lead.addEventListener("pointermove", (e) => {
      if (!this.held) return;
      const y = e.clientY - this.box.getBoundingClientRect().top, i = clamp(this.rows.findIndex((r) => y < r.y + r.h), 0, 99); this.y = clamp(y, 10, this.h - 10);
      if (!this.phone()) this.move(at(e)); else this.move(this.from[1] - (e.clientX - this.from[0]) / this.long);      // the tape comes along
      const b = BANDS[y >= this.h ? BANDS.length - 1 : i]; if (!b.colours.includes(core.S.scene.surface)) core.setScene({ surface: b.colours[0] }); this.hang();
    });
    for (const k of ["pointerup", "pointercancel"]) lead.addEventListener(k, () => { this.held = false; this.hang(); });
    lead.addEventListener("keydown", (e) => {
      const x = { ArrowLeft: -1, ArrowRight: 1 }[e.key], y = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (!x && !y) return;
      e.preventDefault(); e.stopPropagation();
      if (x) this.move(track.s + x * (e.shiftKey ? 0.05 : 1 / (track.at.length - 1))); else { const i = this.band(); core.setScene({ surface: BANDS[clamp(i < 0 ? 0 : i + y, 0, BANDS.length - 1)].colours[0] }); }
    });
    // Water level, in the trace of the seafloor.
    const pull = (e) => { const r = this.rows.find((q) => q.b.id === "floor"), y = e.clientY - this.box.getBoundingClientRect().top, z = this.zFloor(y, r); core.setScene({ shape: "floor", sea: z > -60 ? 0 : z < this.deepest * 0.97 ? DRAINED : z }); };
    level.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); level.setPointerCapture(e.pointerId); this.pulling = true; }); level.addEventListener("pointermove", (e) => { if (this.pulling) pull(e); });
    for (const k of ["pointerup", "pointercancel"]) level.addEventListener(k, () => (this.pulling = false));
    level.addEventListener("keydown", (e) => { const d = { ArrowUp: 250, ArrowDown: -250 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); core.setScene({ shape: "floor", sea: clamp(core.S.scene.sea + d, DRAINED, 0) }); } });
  }
  band() { return BANDS.findIndex((b) => b.colours.includes(this.core.S.scene.surface)); }
  move(s) { this.track.s = clamp(s, 0, 1); if (this.phone()) this.roll.scrollLeft = this.track.s * this.long; this.hang(); this.onMove(); }
  resize() {
    this.w = this.box.clientWidth; this.h = this.box.clientHeight; this.box.classList.toggle("tight", this.h < 300);      // no room for the switches under the names
    this.long = this.phone() ? 2.4 * this.w : 0; this.roll.firstChild.style.setProperty("width", `${this.phone() ? this.long + this.w : this.w}px`);
    if (this.phone()) this.roll.scrollLeft = this.track.s * this.long;
    const k = Math.min(2, devicePixelRatio || 1); this.cv.width = this.w * k; this.cv.height = this.h * k; this.k = k;
    const foot = 22, tall = (b) => (this.phone() && b.id === "push" ? 1.15 : b.tall), all = BANDS.reduce((n, b) => n + tall(b), 0), u = (this.h - foot) / all; let y = 0;
    this.rows = BANDS.map((b, i) => { const r = { b, y, h: tall(b) * u }; y += r.h; const n = this.labels.children[i]; n.style.setProperty("top", `${r.y}px`); n.style.setProperty("height", `${r.h}px`); this.hair.children[i + 1].style.setProperty("top", `${r.y}px`); return r; });
    this.draw(); this.hang();
  }
  // Pixels of the chart <-> share of the way.
  X(s) { return this.phone() ? this.w / 2 + (s - this.track.s) * this.long : s * this.w; }
  zFloor(y, r) { return ((y - r.y - 8) / (r.h - 14)) * this.deepest; }

  draw() {
    const { g, k, w, h, track: t, core } = this, d = t.d, n = t.at?.length; if (!n || !w) return;
    const s = core.S.scene, X = (i) => this.X(i / (n - 1)), step = X(1) - X(0), i0 = clamp(Math.floor(-X(0) / step) - 1, 0, n - 1), i1 = clamp(Math.ceil((w - X(0)) / step) + 1, 0, n - 1);
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); g.font = letters(11);
    // distance
    const rule = [20, 50, 100, 200, 500, 1000, 2000].find((r) => (r / t.km) * (X(n - 1) - X(0)) > 62) || 5000;
    g.textBaseline = "alphabetic"; g.textAlign = "center";
    for (let km = 0; km <= t.km; km += rule) { const x = Math.round(this.X(km / t.km)) + 0.5; g.fillStyle = GRID; g.fillRect(x, 0, 1, h - 22); g.fillStyle = DIM; if (x > 24 && x < w - 34) g.fillText(km ? n0(km) : "0 km", x, h - 6); }
    const col = (i) => { const a = Math.round(X(i - 0.5)), b = Math.round(X(i + 0.5)); return [a, b - a]; };
    const line = (v, y, o = {}) => { g.strokeStyle = o.color || INK; g.lineWidth = o.width || 1.4; g.setLineDash(o.dash || []); g.beginPath(); let open = false; for (let i = i0; i <= i1; i++) { if (!Number.isFinite(v[i])) { open = false; continue; } const p = [X(i), y(v[i])]; open ? g.lineTo(...p) : g.moveTo(...p); open = true; } g.stroke(); g.setLineDash([]); };
    const bars = (v, y, base, id, way = (x) => x) => { const [lo, hi] = SURFACES[id].range, ramp = core.ramp(id); for (let i = i0; i <= i1; i++) if (Number.isFinite(v[i])) { const a = y(v[i]), b = base; g.fillStyle = `rgb(${rampColor(ramp, clamp((way(v[i], i) - lo) / (hi - lo), 0, 1))})`; const [x, wide] = col(i); g.fillRect(x, Math.min(a, b), wide, Math.max(1, Math.abs(a - b))); } };
    const none = (v, r) => { if (!v) return; g.save(); g.beginPath(); for (let i = i0; i <= i1; i++) if (v[i] !== null && !Number.isFinite(v[i])) { const [x, wide] = col(i); g.rect(x, r.y + 1, wide, r.h - 2); } g.clip(); g.strokeStyle = "rgba(150,165,180,0.3)"; g.lineWidth = 1; g.beginPath(); for (let x = -r.h; x < w; x += 6) { g.moveTo(x, r.y + r.h); g.lineTo(x + r.h, r.y); } g.stroke(); g.restore(); };
    for (const r of this.rows) r.edge = 0;
    const tick = (r, y, text) => { if (y < r.y + 30) r.edge = Math.max(r.edge, g.measureText(text).width); g.textAlign = "right"; g.textBaseline = "middle"; g.fillStyle = DIM; g.fillText(text, w - 5, clamp(y, r.y + 8, r.y + r.h - 7)); };
    for (const r of this.rows) {
      const top = r.y + 8, low = r.y + r.h - 6, scale = (a, b) => (v) => low - ((clamp(v, a, b) - a) / (b - a)) * (low - top), on = r.b.colours.includes(s.surface);
      if (on) { g.fillStyle = "rgba(242,85,155,0.06)"; g.fillRect(0, r.y, w, r.h); }
      g.fillStyle = "rgba(140,175,205,0.32)"; g.fillRect(0, Math.round(r.y + r.h), w, 1);
      if (r.b.id === "wind" && d.pred.some(Number.isFinite)) {
        const most = Math.max(12, 1.15 * Math.max(...d.pred, ...d.ref)), y = scale(0, most); g.fillStyle = "rgba(236,122,69,0.4)"; g.beginPath(); for (let i = i0; i <= i1; i++) g.lineTo(X(i), y(d.pred[i])); for (let i = i1; i >= i0; i--) if (Number.isFinite(d.ref[i])) g.lineTo(X(i), y(d.ref[i])); g.fill();
        if (d.ref.some(Number.isFinite)) line(d.ref, y, { dash: [3, 3], color: "#b9c4cf", width: 1.2 }); line(d.pred, y); tick(r, top, `${n0(most)} m/s`); tick(r, low, "0");
      } else if (r.b.id === "current") {
        none(d.speed, r); const most = Math.max(0.4, 1.1 * Math.max(0, ...d.through.filter(Number.isFinite).map(Math.abs))), y = scale(-most, most), mid = (top + low) / 2; bars(d.through, y, mid, "cspeed", (_, i) => 0.25 + d.speed[i]); line(d.through, y, { width: 1 }); g.fillStyle = GRID; g.fillRect(0, mid, w, 1);
        const to = (o) => (this.phone() ? `${most.toFixed(1)} ${this.towards(o)}` : `${most.toFixed(1)} m/s to the ${this.towards(o)}`); tick(r, top, to(false)); tick(r, low, to(true));
      } else if (r.b.id === "push" && d.push) { none(d.push, r); const y = scale(-45, 45), mid = (top + low) / 2; bars(s.surface === "pushback" ? d.back : d.push, y, mid, "push"); tick(r, top, "+45 mW/m²"); tick(r, low, "−45"); }
      else if (r.b.id === "stretch" && d.stretch) { none(d.stretch, r); const y = scale(0, 0.5); bars(d.stretch, y, low, "stretch"); tick(r, top, "0.5 per day"); tick(r, low, "0"); }
      else if ((r.b.id === "height" && d.height) || (r.b.id === "level" && d.geoid)) {
        const hills = r.b.id === "height", v = hills ? d.height : d.geoid; none(v, r); const [a, b] = ends(v, hills ? 0.4 : 8), y = scale(a, b); g.globalAlpha = 0.5; bars(v, y, low + 2, hills ? "height" : "geoid"); g.globalAlpha = 1; line(v, y, { width: 1.8 }); const f = hills ? (x) => `${x < 0 ? "−" : "+"}${Math.abs(x).toFixed(2)} m` : (x) => `${x < 0 ? "−" : "+"}${n0(Math.abs(x))} m`; tick(r, top, f(b)); tick(r, low, f(a));
      } else if (r.b.id === "floor" && d.floor) {
        this.deepest = Math.min(-200, ...d.floor.filter(Number.isFinite)) * 1.06; const y = (z) => r.y + 8 + (clamp(z / this.deepest, -0.04, 1) * (r.h - 14)), sea = s.shape === "floor" ? Math.max(s.sea, this.deepest * 1.2) : 0;
        for (let i = i0; i <= i1; i++) { const z = d.floor[i], [x, wide] = col(i); if (z < sea) { const gr = 0.18 + 0.5 * (1 - z / this.deepest); g.fillStyle = `rgba(62,128,178,${gr.toFixed(2)})`; g.fillRect(x, y(sea), wide, y(z) - y(sea)); } g.fillStyle = "#3a3229"; g.fillRect(x, y(z), wide, r.y + r.h - y(z)); }
        line(d.floor, y, { color: "#e8cf9c", width: 1.6 }); tick(r, low, `${n0(-this.deepest)} m down`);
        const times = ((r.h - 14) / -this.deepest) / ((X(n - 1) - X(0)) / (t.km * 1000)); tick(r, top + 14, `${n0(times)} times too tall`.replace(this.phone() ? / times too tall/ : /$^/, "×"));
        this.level.hidden = false; this.level.style.setProperty("top", `${sea <= this.deepest ? r.y + r.h - 3 : y(sea)}px`); this.level.classList.toggle("dry", sea < 0.6 * this.deepest); setText(this.level.firstChild, sea > -1 ? "pull the sea down" : s.sea <= DRAINED ? "no water" : `${n0(-sea)} m lower`); this.level.setAttribute("aria-valuenow", Math.round(s.sea));
      } else { g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = DIM; g.fillText("loading", w / 2, r.y + r.h / 2); }
    }
    this.values();
  }
  // Compass name of the side that positive flow goes to, in the middle of the section.
  towards(other = false) { const [e, n] = this.track.left[this.track.index(0.5)], k = other ? -1 : 1; return rose(currentTowardDeg(e * k, n * k)); }

  // The line: where it hangs, and the value of each trace there.
  hang() {
    if (!this.rows.length) return;
    const x = this.X(this.track.s), i = this.band(); this.hair.style.setProperty("transform", `translateX(${x.toFixed(1)}px)`);
    const turned = !this.phone() && x > this.w - 250;      // a value gives way to the name of its trace on the left and to the words of its scale on the right
    this.hair.classList.toggle("turned", turned);
    this.rows.forEach((r, k) => { r.label ||= this.labels.children[k].offsetWidth; this.hair.children[k + 1].style.setProperty("--by", `${Math.max(8, turned ? x + (r.edge || 0) + 14 - this.w : r.label + 6 - x).toFixed(0)}px`); });
    if (!this.phone()) {      // the handle of the water level: never under the reading at the line, nor on the words at the edge
      const px = this.track.s * this.w, label = (this.rows[5]?.label || 0) + 10, after = Math.max(px + 130, label + 115), free = after < this.w - 235;
      this.level.style.setProperty("--at", `${clamp(this.track.s < 0.55 ? (free || px - 130 < label ? after : px - 130) : px - (turned ? Math.max(8, x + (this.rows[5]?.edge || 0) + 14 - this.w) + 240 : 260), 100, this.w - 140)}px`);
    }
    const r = this.rows[i], y = this.held ? this.y : r ? r.y + r.h / 2 : 14; this.lead.style.setProperty("top", `${y}px`); this.lead.setAttribute("aria-valuenow", Math.round(100 * this.track.s)); this.lead.setAttribute("aria-valuetext", `${this.hair.firstChild.textContent}, ${r ? SURFACES[this.core.S.scene.surface].label : "no trace"}`);
    this.values();
  }
  values() {
    const { track: t, core } = this; if (!t.at) return;
    const i = t.index(), d = t.d, p = t.at[i], v = (a) => (a ? a[i] : null), set = (k, text) => setText(this.hair.children[k + 1], text), ok = Number.isFinite, sea = core.stateOf(v(d.speed), ...p, 0.01);
    setText(this.hair.firstChild, `${fmtLat(p[0])} ${fmtLon(p[1])}, ${n0(t.km * t.s)} km`);
    const why = sea.state === "land" ? "land" : sea.state === "loading" ? "…" : sea.state === "data" || sea.state === "calm" ? "" : "no data", uv = t.sea[i];
    const err = core.S.scene.surface === "werror";
    set(0, ok(v(d.pred)) ? (err && ok(v(d.error)) ? `${v(d.error).toFixed(1)} m/s apart` : `${v(d.pred).toFixed(1)} m/s${ok(v(d.ref)) ? ` (${v(d.ref).toFixed(1)})` : ""}`) : "…");
    set(1, why || (core.S.scene.surface === "rossby" ? `${formatValue("rossby", core.value("rossby", ...p, false))} ζ/f` : sea.state === "calm" ? "calm" : `${v(d.speed).toFixed(2)} m/s ${rose(currentTowardDeg(...uv))}`));
    const back = core.S.scene.surface === "pushback"; set(2, ok(v(back ? d.back : d.push)) ? `${formatValue("push", v(back ? d.back : d.push))} mW/m²` : why);
    set(3, ok(v(d.stretch)) ? `${v(d.stretch).toFixed(2)} per day` : why); set(4, ok(v(d.height)) ? `${formatValue("height", v(d.height))} m` : why);
    set(5, ok(v(d.floor)) ? (v(d.floor) < 0 ? `${n0(-v(d.floor))} m deep` : `${n0(v(d.floor))} m high`) : ""); set(6, ok(v(d.geoid)) ? `${formatValue("geoid", v(d.geoid))} m` : "");
  }
  show() {
    const s = this.core.S.scene;
    this.labels.querySelectorAll(".colour").forEach((b) => { const on = b.dataset.id === s.surface; b.classList.toggle("on", on); b.setAttribute("aria-pressed", `${on}`); });
    BANDS.forEach((b, i) => { const t = this.labels.children[i].querySelector(".also"); if (t) t.setAttribute("aria-pressed", `${b.move ? s[b.move] : s.shape === b.shape}`); });
    for (const r of this.rows) r.label = 0; this.draw(); this.hang();
  }
}
