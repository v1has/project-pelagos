// The sea-level room. One stands on a street of Norfolk and pulls the sea up. The flood is NOAA's: rise.png (scripts/build_rise.py)
// says for every place at which height of the sea the water arrives. At 1, 3 and 6 feet that is NOAA's map to the pixel; between
// them it is estimated from NOAA's shading, and the page says which of the two one is looking at.
import { el, setChildren } from "../src/ui.js";
import { write, answer, letters, lettering, YOURS, SAID, DIM } from "../src/hand.js";
import { program } from "../src/gl.js";

export const FOOT = 0.3048, NOAA = [1, 3, 6], TOP = 6, STEPS = 40, TALL = 1.7, PIXEL_M = 30.6;
const $ = (id) => document.getElementById(id), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), still = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------------------------------------------------------------- what the file says
// A place: from = the height of the sea, in feet, at which water arrives (0: it is sea; Infinity: not by 6 ft);
// low = the first of NOAA's heights at which it lies below the water without being connected; unsure = NOAA's confidence is low, for each of the three.
export function placeOf(px, i) { const r = px[4 * i], g = px[4 * i + 1], b = px[4 * i + 2]; return { from: r === 0 ? 0 : r === 255 ? Infinity : r / STEPS, low: g, unsure: NOAA.map((_, k) => !!(b >> k & 1)) }; }
// The share of the land on this map that the sea covers, for every step of the height.
export function flooded(px) { const h = new Float64Array(256); for (let i = 0; i < px.length; i += 4) h[px[i]]++; let land = 0, s = 0; for (let v = 1; v < 256; v++) land += h[v]; const out = new Float64Array(TOP * STEPS + 1); for (let v = 1; v <= TOP * STEPS; v++) { s += h[v]; out[v] = s / land; } return out; }
// How deep one stands in it, in words. depth in metres.
export const body = (d) => (d < 0.06 ? "The sea is here." : d < 0.2 ? "Over your shoes." : d < 0.38 ? "Half way to your knees." : d < 0.6 ? "Up to your knees." : d < 0.8 ? "Over your knees." : d < 1.05 ? "Up to your waist." : d < 1.35 ? "Up to your chest." : d < 1.52 ? "Up to your neck." : d < TALL ? "Up to your eyes." : "Over your head.");
// Where a hand that comes near one of NOAA's three heights ends up: on it.
export const catchLevel = (ft) => { const n = [0, ...NOAA].find((x) => Math.abs(x - ft) < 0.07); return n ?? clamp(ft, 0, TOP); };
export const isNoaa = (ft) => NOAA.some((x) => Math.abs(x - ft) < 0.013);

const VS = `#version 300 es
void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(p, 0., 1.); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uRise, uGround; uniform vec2 uSize, uAt; uniform float uZoom, uLevel, uDpr; out vec4 o;
vec3 water(float m) { vec3 c = mix(vec3(.894, 1., .984), vec3(.553, .910, .863), smoothstep(0., .10, m)); c = mix(c, vec3(.184, .753, .710), smoothstep(.08, .38, m)); c = mix(c, vec3(.067, .506, .498), smoothstep(.35, .95, m)); return mix(c, vec3(.051, .29, .333), smoothstep(.9, 1.85, m)); }
void main() {
  vec2 s = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y), p = uAt + (s - .5 * uSize) / uZoom; vec2 q = p - .5, f = fract(q); ivec2 i = ivec2(floor(q));
  if (p.x < 0. || p.y < 0. || p.x > 1024. || p.y > 1024.) { o = vec4(.0157, .0235, .0392, 1.); return; }
  float wet = 0., old = 0., deep = 0., low = 0.;
  for (int k = 0; k < 4; k++) {
    ivec2 d = ivec2(k & 1, k >> 1); vec3 t = floor(texelFetch(uRise, clamp(i + d, ivec2(0), ivec2(1023)), 0).rgb * 255. + .5); float w = (d.x == 1 ? f.x : 1. - f.x) * (d.y == 1 ? f.y : 1. - f.y), l = uLevel * ${STEPS}.;
    if (t.r < .5) old += w; else if (t.r <= l + .01 && t.r < 254.5) { wet += w; deep += w * (l - t.r) / ${STEPS}. * ${FOOT}; } else if (t.g > .5 && t.g <= uLevel + .01) low += w;
  }
  float g = texture(uGround, p / 1024.).r, road = smoothstep(.315, .40, g), land = smoothstep(.17, .26, g);
  vec3 c = mix(vec3(.047, .055, .067), vec3(.082, .090, .102), land) + road * vec3(.27, .285, .305);
  float sharp = clamp(uZoom / uDpr * .9, 1., 4.);
  float sea = clamp((old + .0001 - .5) * sharp + .5, 0., 1.), edge = 1. - smoothstep(.0, .5, abs(old + wet * .999 - .5) * 1.6), flood = clamp((wet + old - .5) * sharp + .5, 0., 1.) * (1. - sea);
  c = mix(c, vec3(.016, .024, .039) + road * .05, sea);
  float shore = 1. - smoothstep(.0, .42, abs(old - .5)); c += shore * vec3(.30, .33, .35) * (1. - .5 * flood);
  if (wet > 0.) { vec3 w = water(deep / wet); c = mix(c, w * (1. - .12 * road) + road * .10, flood * .96); }
  float hatch = step(mod((s.x + s.y) / uDpr, 6.), 1.5); c = mix(c, vec3(.184, .753, .710), smoothstep(.4, .6, low) * hatch * .85 * (1. - flood));
  o = vec4(c, 1.);
}`;

class Room {
  constructor() {
    Object.assign(this, { at: [545, 560], zoom: 1, to: null, level: 0, shown: 0, mark: null, place: null, raised: false, page: "water", year: 2020, talk: "", t: 0, dirty: true });
    this.map = $("map"); this.ink = $("ink"); this.g = this.ink.getContext("2d"); this.staff = $("staff"); this.box = $("said"); [this.h, this.p, this.f] = [this.box.querySelector("h1"), this.box.querySelector(".text"), this.box.querySelector(".fine")]; this.acts = this.box.querySelector(".acts"); this.days = $("days");
  }
  async open() {
    const gl = this.gl = this.map.getContext("webgl2", { antialias: false, alpha: false }); if (!gl) throw new Error("This page needs WebGL 2, which this browser does not offer.");
    const image = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; }, [rise, ground, src] = await Promise.all([image("rise.png"), image("basemap_dark.png"), fetch("sources.json").then((r) => { if (!r.ok) throw new Error("sources.json"); return r.json(); }), lettering]); this.src = src;
    const cv = new OffscreenCanvas(1024, 1024), c = cv.getContext("2d", { willReadFrequently: true }); c.drawImage(rise, 0, 0); this.px = c.getImageData(0, 0, 1024, 1024).data; this.share = flooded(this.px);
    ({ p: this.prog, u: this.u } = program(gl, VS, FS)); gl.bindVertexArray(gl.createVertexArray()); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    const tex = (unit, img, f) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img); for (const n of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, n, f); for (const n of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, n, gl.CLAMP_TO_EDGE); }; tex(0, new ImageData(this.px, 1024, 1024), gl.NEAREST); tex(1, ground, gl.LINEAR);
    this.map.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; $("status").hidden = false; $("status").textContent = "The browser reset the graphics. Reload the page."; });
    const sp = src.sewells_point, y = (s) => { const [m, , yr] = s.split("/").map(Number); return yr + (m - 0.5) / 12; }; this.risen = (sp.historical_trend_mm_yr * (y(sp.end_date) - y(sp.start_date))) / 1000; this.since = sp.start_date.slice(-4); this.until = sp.end_date.slice(-4); this.years = Object.fromEntries(sp.minor_htf_days_per_year_by_decade.map((r) => [r.decade, [r.low, r.high]]));
    $("from").textContent = `Flood maps: NOAA Office for Coastal Management. Tide gauge: NOAA, ${sp.station_name}. Ground: ${src.basemap_attribution.replace(/ \(.*/, "")}.`;
    this._hands(); this.layout(); this.zoom = this.least * (this.phone ? 1.35 : 1.12); this._hold(); $("status").hidden = true; document.body.classList.add("ready"); this.tell(); requestAnimationFrame((t) => this._frame(t)); return this;
  }

  // ---------------------------------------------------------------- where things are
  layout() {
    const w = innerWidth, h = innerHeight, d = this.dpr = Math.min(devicePixelRatio || 1, 2); this.phone = Math.min(w, h) < 520 || w < 760; this.land = this.phone && w > h; document.body.classList.toggle("phone", this.phone); document.body.classList.toggle("land", this.land);
    for (const c of [this.map, this.ink]) { c.width = Math.round(w * d); c.height = Math.round(h * d); } const tall = this.phone && !this.land; this.W = w; this.H = h; this.least = Math.max(w / 1024, h / 1024);
    // The staff: metres upward from its foot. Above its end there must still be room for a person.
    this.foot = tall ? 0.56 * h : 0.8 * h; this.per = (this.foot - (tall ? 0.115 : 0.11) * h) / (TOP * FOOT + TALL + 0.08); this.x = w - (tall ? 92 : 178); const top = this.foot - TOP * FOOT * this.per; Object.assign(this.staff.style, { left: `${this.x - 74}px`, width: `${w - this.x + 74}px`, top: `${top - 30}px`, height: `${this.foot - top + 74}px` }); this._hold(); this.dirty = true; this._days();
  }
  _hold() { this.zoom = clamp(this.zoom, this.least, this.least * 7); const a = this.W / 2 / this.zoom, b = this.H / 2 / this.zoom; this.at = [clamp(this.at[0], a, 1024 - a), clamp(this.at[1], b, 1024 - b)]; this.dirty = true; }
  toMap = (x, y) => [this.at[0] + (x - this.W / 2) / this.zoom, this.at[1] + (y - this.H / 2) / this.zoom];
  toScreen = ([x, y]) => [(x - this.at[0]) * this.zoom + this.W / 2, (y - this.at[1]) * this.zoom + this.H / 2];
  yOf = (metres) => this.foot - metres * this.per;

  // ---------------------------------------------------------------- hands
  _hands() {
    const { map, staff } = this, on = new Map(); let moved = 0, gap = 0; answer(document.body); const two = () => { const [a, b] = [...on.values()]; return [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
    map.addEventListener("pointerdown", (e) => { try { map.setPointerCapture(e.pointerId); } catch { /* synthetic */ } on.set(e.pointerId, [e.clientX, e.clientY]); if (on.size === 1) moved = 0; else { moved = 99; gap = two()[0]; } });
    map.addEventListener("pointermove", (e) => {
      const was = on.get(e.pointerId); if (!was) return; const dx = e.clientX - was[0], dy = e.clientY - was[1]; on.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.hypot(dx, dy);
      if (on.size > 1) { const [g, x, y] = two(); this._zoomAt(x, y, g / (gap || g)); gap = g; this.at = [this.at[0] - dx / 2 / this.zoom, this.at[1] - dy / 2 / this.zoom]; } else if (moved > 6) { map.classList.add("drag"); this.at = [this.at[0] - dx / this.zoom, this.at[1] - dy / this.zoom]; } this._hold();
    });
    const up = (e) => { if (!on.delete(e.pointerId)) return; if (!on.size) map.classList.remove("drag"); if (e.type === "pointerup" && moved <= 6) this.stand(this.toMap(e.clientX, e.clientY)); }; map.addEventListener("pointerup", up); map.addEventListener("pointercancel", up);
    map.addEventListener("wheel", (e) => { e.preventDefault(); this._zoomAt(e.clientX, e.clientY, Math.exp(-clamp(e.deltaY, -160, 160) * 0.0022)); }, { passive: false });
    map.addEventListener("keydown", (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); const m = this.mark || this.at, k = e.shiftKey ? 20 : 4; this.stand([clamp(m[0] + k * d[0], 0, 1023), clamp(m[1] + k * d[1], 0, 1023)]); const [x, y] = this.toScreen(this.mark); if (x < 60 || y < 60 || x > this.W - 260 || y > this.H - 60) { this.at = this.mark.slice(); this._hold(); } });
    let hand = null; const pull = (e) => { this.raise(((this.foot - e.clientY - hand) / this.per) / FOOT); };
    staff.addEventListener("pointerdown", (e) => { try { staff.setPointerCapture(e.pointerId); } catch { /* synthetic */ } const d = this.foot - e.clientY - this.level * FOOT * this.per; hand = Math.abs(d) < 34 ? d : 0; pull(e); }); staff.addEventListener("pointermove", (e) => { if (hand !== null) pull(e); });
    for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) staff.addEventListener(n, () => (hand = null));
    staff.addEventListener("keydown", (e) => { const n = { ArrowUp: 0.1, ArrowRight: 0.1, ArrowDown: -0.1, ArrowLeft: -0.1 }[e.key]; let to = n ? this.level + n : null; if (e.key === "Home") to = 0; if (e.key === "End") to = TOP; if (e.key === "PageUp") to = NOAA.find((x) => x > this.level + 0.02) ?? TOP; if (e.key === "PageDown") to = [0, ...NOAA].filter((x) => x < this.level - 0.02).pop() ?? 0; if (to === null) return; e.preventDefault(); this.raise(to, !n); });
    staff.addEventListener("wheel", (e) => { e.preventDefault(); this.raise(this.level - clamp(e.deltaY, -100, 100) * 0.002); }, { passive: false });
    $("back").addEventListener("click", () => this.leave("../")); $("mast").addEventListener("click", (e) => { e.preventDefault(); this.leave("../"); }); $("left-out").addEventListener("click", () => { this.page = this.page === "out" ? "water" : "out"; this.tell(); });
    addEventListener("keydown", (e) => { if (e.key !== "Escape") return; if (this.page !== "water") { this.page = "water"; this.tell(); } else this.leave("../"); }); addEventListener("resize", () => this.layout()); addEventListener("pageshow", (e) => { if (e.persisted) document.body.classList.remove("going"); });
  }
  _zoomAt(x, y, k) { const p = this.toMap(x, y); this.zoom = clamp(this.zoom * k, this.least, this.least * 7); const q = this.toMap(x, y); this.at = [this.at[0] + p[0] - q[0], this.at[1] + p[1] - q[1]]; this._hold(); }
  leave(to) { document.body.classList.add("going"); setTimeout(() => (location.href = to), still ? 0 : 420); }
  stand(p) { const [x, y] = p.map((v) => clamp(Math.floor(v), 0, 1023)); this.mark = [x + 0.5, y + 0.5]; this.place = placeOf(this.px, y * 1024 + x); this.page = "water"; this.tell(); this.dirty = true; }
  raise(ft, exact) { ft = exact ? clamp(ft, 0, TOP) : catchLevel(ft); if (ft === this.level) return; if (isNoaa(ft) && !isNoaa(this.level)) navigator.vibrate?.(8); this.level = ft; this.raised ||= ft > 0; if (this.page !== "water") this.page = "water"; this.tell(); this.dirty = true; }

  // ---------------------------------------------------------------- words
  say(title, text, acts = [], fine = "", seg = false) {
    const key = `${title}|${text}|${fine}|${acts.map((a) => a[0] + !!a[2])}`; if (key === this.talk) return; const fresh = title !== this.h.textContent, same = this.acts.dataset.key === `${acts.map((a) => a[0])}`; this.talk = key; this.h.textContent = title; this.p.textContent = text; this.f.textContent = fine; this.acts.classList.toggle("seg", seg); this.days.hidden = this.page !== "days";
    if (!same) { this.acts.dataset.key = `${acts.map((a) => a[0])}`; setChildren(this.acts, acts.map(([name, go]) => { const b = el("button", null, name); b.addEventListener("click", go); return b; })); } [...this.acts.children].forEach((b, i) => { b.classList.toggle(seg ? "on" : "main", !!acts[i][2]); if (seg) b.setAttribute("aria-pressed", `${!!acts[i][2]}`); }); if (fresh) write(this.h, 400, still);
  }
  metres = (ft) => (ft * FOOT < 0.995 ? `${Math.round(ft * FOOT * 100)} cm` : `${(ft * FOOT).toFixed(1)} m`);
  tell() {
    const { level: l, place: at } = this, m = this.metres(l), pct = 100 * this.share[Math.round(l * STEPS)], cover = pct < 0.5 ? "" : ` It covers ${pct.toFixed(0)}% of the land on this map.`; this.staff.setAttribute("aria-valuenow", `${Math.round(l * FOOT * 100)}`); this.staff.setAttribute("aria-valuetext", l ? `${m} above the average high tide, ${isNoaa(l) ? "NOAA's map" : "estimated between NOAA's maps"}` : "as it is"); $("left-out").classList.toggle("on", this.page === "out"); $("left-out").setAttribute("aria-pressed", `${this.page === "out"}`);
    if (this.page === "out") return this.say("What this map leaves out.", "Walls, pumps and gates. Storms, waves and rain. Shores that wash away, and whatever people build until then. It asks one thing only: where would water lie that stands this much higher?", [["back to the water", () => { this.page = "water"; this.tell(); }, true]], "At 1, 3 and 6 feet this is NOAA's own map. In between, the shore is estimated from the shading of those maps; between 1 and 3 feet two ways of reading it agree within 13 cm in nine places out of ten. Heights are above the average higher high tide (MHHW). Not a forecast, and not for deciding where to live.");
    if (this.page === "days") { const [a, b] = this.years[this.year]; this._days(); this.days.setAttribute("aria-label", `${a} to ${b} of 365 days`); return this.say(this.year === 2020 ? "It comes already." : `${a === b ? a : `${a} to ${b}`} days a year.`, this.year === 2020 ? `Around 2020 high tide flooded low streets here on about ${a} days a year.` : `Around ${this.year} high tide would flood low streets here on ${a === b ? a : `${a} to ${b}`} days a year, depending on how fast the sea rises.`, Object.keys(this.years).map((y) => [y, () => { this.year = +y; this.tell(); }, +y === this.year]), "One stroke is a day. Full strokes: even if the sea rises slowly. Short ones: only if it rises fast. Minor high-tide flooding at Sewells Point, NOAA 2022.", true); }
    const more = [["how often does it come?", () => { this.page = "days"; this.tell(); }, true]];
    if (!at) return this.say(l ? `${m} higher.` : "Norfolk, Virginia.", l ? `${cover.trim()} Press a street, and stand there.` : "Press a street, and stand there.");
    if (at.from === 0) return this.say("That is the sea already.", "Press the land.");
    if (!l && !this.raised) return this.say("You stand here.", "Now pull the sea up.", [], `One point of this map is ${Math.round(PIXEL_M)} metres wide.`);
    const near = NOAA.reduce((a, b) => (Math.abs(b - Math.min(at.from, 6)) < Math.abs(a - Math.min(at.from, 6)) ? b : a)), doubt = at.unsure[NOAA.indexOf(near)] ? "NOAA is less than 80% sure of this place." : "";
    if (at.from <= l + 0.001) { const d = (l - at.from) * FOOT; return this.say(body(d), `The water came when the sea stood ${at.from <= 1 ? "less than 30 cm" : `about ${this.metres(at.from)}`} higher. It has already risen ${Math.round(100 * this.risen)} cm here since ${this.since}.`, more, doubt); }
    if (at.low && at.low <= l + 0.001) return this.say("You stand lower than the sea.", "No open way leads the water here on this map. Through drains and through the ground it may still come.", more, doubt);
    if (l >= TOP) return this.say("Still dry.", `${m} is as high as the sea goes on this page.${cover} Try lower ground, near a creek.`, more, doubt);
    return this.say(l ? "Still dry here." : "You stand here.", l ? `The sea stands ${m} higher than the average high tide.${cover}` : "Pull the sea up.", [], l ? doubt : "");
  }
  // 365 strokes: what every one of NOAA's scenarios has, and what only the fastest has.
  _days() {
    const c = this.days, w = this.phone ? this.W * (this.land ? 0.46 : 1) - (this.land ? 0 : 40) : 372, h = 44, g = c.getContext("2d"); c.width = w * this.dpr; c.height = h * this.dpr; g.scale(this.dpr, this.dpr); const [a, b] = this.years?.[this.year] || [0, 0], s = w / 365;
    for (let i = 0; i < 365; i++) { g.fillStyle = i < a ? "#8de8dc" : i < b ? "#2fc0b5" : "#46515c"; const t = i < a ? 26 : i < b ? 13 : 5; g.fillRect(i * s, 30 - t, Math.max(0.7, s * 0.6), t); }
    g.font = letters(11); g.fillStyle = DIM; g.textBaseline = "top"; g.fillText("1", 0, 33); g.textAlign = "right"; g.fillText("365 days", w, 33);
  }

  // ---------------------------------------------------------------- drawing
  _frame(now) {
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000); this.last = now; const goal = this.level, k = still ? 1 : 1 - Math.exp(-dt * 11); if (this.shown !== goal) { this.shown += (goal - this.shown) * k; if (Math.abs(this.shown - goal) < 0.004) this.shown = goal; this.dirty = true; }
    if (!this.raised && this.mark && !still) this.dirty = true; if (this.dirty && !this.lost) { this.dirty = false; this._draw(now / 1000); } requestAnimationFrame((t) => this._frame(t));
  }
  _draw(t) {
    const { gl, u, W, H, dpr } = this; gl.viewport(0, 0, this.map.width, this.map.height); gl.useProgram(this.prog); gl.uniform1i(u.uRise, 0); gl.uniform1i(u.uGround, 1); gl.uniform2f(u.uSize, this.map.width, this.map.height); gl.uniform2f(u.uAt, ...this.at); gl.uniform1f(u.uZoom, this.zoom * dpr); gl.uniform1f(u.uLevel, this.shown); gl.uniform1f(u.uDpr, dpr); gl.drawArrays(gl.TRIANGLES, 0, 3);
    const { g } = this; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); this._names(g); if (this.mark) this._mark(g); this._staff(g, t);
  }
  // Waters slope, ground stands upright. The places are those of the map beneath.
  _names(g) {
    const big = this.zoom > 1.9 * this.least; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; g.setLineDash([]);
    for (const [s, x, y, slope, near] of [["Norfolk", 524, 610, 0], ["Portsmouth", 462, 690, 0], ["Hampton Roads", 253, 246, 13], ["Elizabeth River", 384, 443, 13], ["Willoughby Bay", 502, 230, 13, true], ["Sewells Point", 397, 281, 0, true]]) { if (near && !big) continue; const [a, b] = this.toScreen([x, y]); g.font = letters(slope ? 13 : 15, { slope, weight: slope ? 380 : 440 }); g.strokeStyle = "rgba(4,6,10,0.85)"; g.lineWidth = 5; g.strokeText(s, a, b); g.fillStyle = slope ? "#9fb4b8" : SAID; g.fillText(s, a, b); }
  }
  // Where one stands, in the visitor's ink.
  _mark(g) { const [x, y] = this.toScreen(this.mark), r = Math.max(5, (this.zoom * 1) / 2 + 3); g.lineWidth = 5; g.strokeStyle = "rgba(4,6,10,0.7)"; g.beginPath(); g.arc(x, y, r + 5, 0, 7); g.stroke(); g.lineWidth = 2; g.strokeStyle = YOURS; g.beginPath(); g.arc(x, y, r + 5, 0, 7); g.stroke(); this._person(g, x, y, 34, YOURS); }
  // A person, feet at (x, y), h tall.
  _person(g, x, y, h, color, edge = "rgba(4,6,10,0.85)") {
    const l = (w, ...p) => { g.lineWidth = w * h; g.beginPath(); g.moveTo(x + p[0] * h, y - p[1] * h); for (let i = 2; i < p.length; i += 2) g.lineTo(x + p[i] * h, y - p[i + 1] * h); g.stroke(); }; g.lineCap = g.lineJoin = "round"; g.setLineDash([]);
    for (const [c, o] of edge ? [[edge, 0.05], [color, 0]] : [[color, 0]]) { g.strokeStyle = g.fillStyle = c; g.beginPath(); g.arc(x, y - 0.925 * h, (0.062 + o / 2) * h, 0, 7); g.fill(); l(0.115 + o, 0, 0.765, 0, 0.56); l(0.058 + o, -0.028, 0.53, -0.042, 0.28, -0.045, 0.03); l(0.058 + o, 0.028, 0.53, 0.036, 0.28, 0.062, 0.03); l(0.04 + o, -0.062, 0.8, -0.1, 0.62, -0.085, 0.46); l(0.04 + o, 0.062, 0.8, 0.1, 0.63, 0.115, 0.47); } g.lineCap = "butt";
  }
  // The staff is a cut through the shore: the scale, the sea at its height, the ground of the chosen street, and the visitor on it, all to the same measure.
  _staff(g, t) {
    const { x, foot, per, W, H, phone, place } = this, tall = phone && !this.land, right = W - (tall ? 6 : 24), y = this.yOf(this.shown * FOOT), top = this.yOf(TOP * FOOT), size = tall ? 12 : 13, say = (s, px, py, { align = "left", color = SAID, weight = 400, z = size } = {}) => { g.font = letters(z, { weight }); g.textAlign = align; g.textBaseline = "middle"; g.lineJoin = "round"; g.strokeStyle = "rgba(4,6,10,0.9)"; g.lineWidth = 4; g.setLineDash([]); g.strokeText(s, px, py); g.fillStyle = color; g.fillText(s, px, py); };
    const dark = g.createLinearGradient(x - 170, 0, x - 20, 0); dark.addColorStop(0, "rgba(4,6,10,0)"); dark.addColorStop(1, "rgba(4,6,10,0.86)"); g.fillStyle = dark; g.fillRect(x - 170, tall ? 60 : 0, W - x + 170, tall ? foot + 18 : H);
    const low = foot + 26, on = place && place.from > 0, high = on && place.from === Infinity, gy = on ? this.yOf(Math.min(place.from, TOP) * FOOT) - (high ? 12 : 0) : 0, gx = x + (tall ? 30 : 56), mid = (gx + right) / 2;
    g.save(); g.beginPath(); g.rect(x, 0, right - x, low); g.clip();
    if (on) { g.fillStyle = "#15181b"; g.fillRect(gx, gy, right - gx, low - gy); g.strokeStyle = "#8b959b"; g.lineWidth = 1.5; g.setLineDash([]); g.beginPath(); g.moveTo(gx, low); g.lineTo(gx, gy); g.stroke(); g.setLineDash(high ? [2, 4] : [7, 4]); g.beginPath(); g.moveTo(gx, gy); g.lineTo(right, gy); g.stroke(); g.setLineDash([]); this._person(g, mid, gy, TALL * per, YOURS, null); }
    // Sea: over the ground only once it has come over it, or if there is no ground chosen.
    const over = !on || (!high && this.shown * FOOT >= place.from * FOOT - 0.004); g.fillStyle = "rgba(47,192,181,0.42)"; g.fillRect(x, y, (over ? right : gx) - x, Math.max(0, (over && on ? gy : low) - y)); if (over && on) g.fillRect(x, gy, gx - x, low - gy); g.fillStyle = "#e4fffb"; g.fillRect(x, y - 1, (over ? right : gx) - x, 2); g.restore();
    // The scale. Whole strokes are NOAA's maps; between them the line is broken.
    g.strokeStyle = SAID; g.lineWidth = 1.2; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, foot); g.lineTo(x, top); g.stroke(); g.setLineDash([]); g.lineWidth = 2; for (const f of [0, ...NOAA]) { const q = this.yOf(f * FOOT); g.beginPath(); g.moveTo(x - 9, q); g.lineTo(x + 5, q); g.stroke(); if (Math.abs(q - y) > 15) say(f ? `${f} ft` : tall ? "high tide" : "average high tide", x - 14, q, { align: "right", color: DIM }); }
    // As much as the sea has already risen here: a length, not a height of today.
    if (!tall) { const a = this.yOf(0), b = this.yOf(this.risen), z = right + 8; g.strokeStyle = DIM; g.lineWidth = 1.2; g.beginPath(); g.moveTo(z - 5, a); g.lineTo(z, a); g.lineTo(z, b); g.lineTo(z - 5, b); g.stroke(); say(`${Math.round(100 * this.risen)} cm: risen`, right + 8, low + 14, { align: "right", color: DIM, z: 12 }); say(`${this.since} to ${this.until}`, right + 8, low + 29, { align: "right", color: DIM, z: 12 }); }
    // The hand on the water.
    const l = this.level, name = this.metres(l), idle = !this.raised && this.mark && !still ? 5 * Math.abs(Math.sin(t * 2.4)) : 0; g.fillStyle = YOURS; g.strokeStyle = "#04060a"; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 2, y); g.lineTo(x - 13, y - 8); g.lineTo(x - 13, y + 8); g.closePath(); g.stroke(); g.fill();
    if (!l) { say("pull", x - 19, y - 9 - idle, { align: "right", weight: 520 }); g.strokeStyle = YOURS; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 12, y - 16 - idle); g.lineTo(x - 7.5, y - 21 - idle); g.lineTo(x - 3, y - 16 - idle); g.stroke(); say(tall ? "high tide" : "average high tide", x - 19, y + 9, { align: "right", color: DIM }); }
    else { say(name, x - 19, y - 8, { align: "right", weight: 560, z: tall ? 15 : 18 }); say(`${l.toFixed(isNoaa(l) ? 0 : 1)} ft, ${isNoaa(l) ? "NOAA's map" : tall ? "estimate" : "estimated between maps"}`, x - 19, y + 9, { align: "right", color: isNoaa(l) ? SAID : DIM, z: 12 }); }
  }
}
export const room = document.getElementById("map") && new Room();
if (room) room.open().catch((e) => { console.warn(e); $("status").hidden = false; $("status").classList.add("bad"); $("status").textContent = `The map could not be shown. ${e.message}`; document.body.classList.remove("ready"); }); window.__room = room;
