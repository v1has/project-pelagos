// What becomes of oil. Two pictures that the summer of 2010 leads to, and both come out of runs of models that others built and use:
// PyGNOME (NOAA) and OpenOil (Norway's weather service), run by branch research/oil-transport-investigation, packed by scripts/build_fate.py.
//
// Column: the sea, cut open. Of 1 000 cubic metres every speck is one, and each stands where a model has it: in the air, on the water, mixed
// into it. The two stand side by side, as two answers. They are not the two ends of a range: nobody has shown that the truth lies between them.
// How many specks are where is the models' word, after 24, 48 and 72 hours, and drawn evenly in between. How deep a speck hangs and how high
// the waves go is drawing: the runs did not keep it, and the page says so.
//
// Tried: the North Sea on 10 June 2015, when oil was let out on purpose and a radar watched it for eight hours. Orange is what was seen,
// turquoise what the two models make of the wind and the currents of that day. Both miss by more than the oil moved, and that is the point.
import { HEADER, QUAD_VS } from "./shaders.js";
import { program } from "./gl.js";
import { INK } from "./event-draw.js";
import { el } from "./ui.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, num = (x, a, b) => typeof x === "number" && Number.isFinite(x) && x >= a && x <= b, TAU = 2 * Math.PI;
export const SPECKS = 1000, TWO = ["gnome", "openoil"], WINDS = [0, 4, 8, 12], TITLE = { gnome: ["PyGNOME", "United States"], openoil: ["OpenOil", "Norway"] };
export const BLOWS = { 0: "no wind", 4: "a gentle breeze", 8: "a fresh breeze", 12: "a strong breeze" };

export function readFate(d) {
  const bad = (m) => { throw new Error(`fate.json: ${m}`); }, a = d?.ageing, n = d?.norse; if (d?.format !== "pelagos-fate" || d.version !== 1) bad("unknown format");
  if (!a?.oils || String(a.winds) !== String(WINDS) || String(a.hours) !== "24,48,72") bad("the oils");
  for (const o of ["light", "bunker"]) for (const m of TWO) for (const w of WINDS) { const r = a.oils[o]?.[m]?.[w]; if (!Array.isArray(r) || r.length !== 3 || !r.every((q) => q.length === 4 && q.every((x) => num(x, 0, 1)) && q[0] + q[1] + q[2] < 1.01)) bad(`${o}, ${m}, ${w}`); }
  const spot = (p) => Array.isArray(p) && p.length === 2 && p.every((x) => num(x, -1e5, 1e5)); if (!n?.slicks || !["PO", "E40", "E60", "E80"].every((o) => Array.isArray(n.slicks[o]) && n.slicks[o].length > 1 && n.slicks[o].every((s) => num(s.h, 0, 24) && spot(s.mid) && s.rings.every((r) => r.length < 1000 && r.every(spot))))) bad("the slicks");
  if (!TWO.every((m) => { const t = n.tracks?.[m]; return t && t.h.length === t.mid.length && t.h.length === t.specks.length && t.h.every((h) => num(h, 0, 24)) && t.mid.every(spot) && t.specks.every((s) => s.every(spot)); })) bad("the tracks");
  if (!["PO", "E40", "E60", "E80"].every((o) => num(n.score?.[o]?.moved, 0, 100) && TWO.every((m) => num(n.score[o][m]?.off, 0, 100)))) bad("the scores"); return d;
}
// The parts of the oil after `h` hours: { air, top, deep, water, lost }. lost: what a model's own account no longer holds.
export function partsAt(table, h) {
  const x = clamp(h, 0, 72) / 24, i = Math.min(2, Math.floor(x)), a = i ? table[i - 1] : [1, 0, 0, 0], b = table[i], v = a.map((q, k) => q + (b[k] - q) * (x - i)); return { top: v[0], air: v[1], deep: v[2], water: v[3], lost: Math.max(0, 1 - v[0] - v[1] - v[2]) };
}
export const AIR = 0, TOP = 1, DEEP = 2, LOST = 3;
// Where speck number `rank` of SPECKS is. The first to go into the air are always the same ones, and so are the first to go down.
export function placeOf(rank, p) { const u = (rank + 0.5) / SPECKS; return u < p.air ? AIR : u >= 1 - p.deep ? DEEP : u >= 1 - p.deep - p.lost ? LOST : TOP; }

// ------------------------------------------------------------------ the picture
const WAVES = `
uniform float uAmp, uT, uTall;
float wave(float x) { return uAmp * (0.62 * sin(0.0105 * x - 1.05 * uT) + 0.27 * sin(0.0231 * x - 1.72 * uT + 1.3) + 0.11 * sin(0.061 * x - 2.6 * uT + 0.4)); }`;
const SEA_FS = `${HEADER}${WAVES}
uniform vec2 uView; uniform float uPx, uTop, uSplit, uFrom, uAbove; out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 q = vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y) / uPx; vec3 c;
  if (uAbove > 0.5) {      // the sea from above
    float w = noise(q / 130.0 + 0.03 * uT), v = noise(q / 41.0 - 0.05 * uT), a = 0.0; c = mix(vec3(0.008, 0.028, 0.046), vec3(0.014, 0.066, 0.090), 0.6 * w + 0.4 * v);
    for (int i = 0; i < 3; i++) { float f = float(i), k = 0.16 + 0.11 * f, t = 0.42 * f - 0.35; a += pow(0.5 + 0.5 * sin(k * (q.x * cos(t) + q.y * sin(t)) + 7.0 * w + 4.0 * v + (0.7 + 0.35 * f) * uT), 9.0) * noise(q / (23.0 - 6.0 * f) + 0.11 * uT + 9.0 * f); }
    c += vec3(0.05, 0.19, 0.21) * 0.30 * a; c = mix(c, vec3(0.016, 0.024, 0.039), 0.8 * smoothstep(0.0, 260.0, uFrom - q.x + 60.0));
  } else {
    float s = uTop + wave(q.x), d = q.y - s, deep = clamp(d / (uTall * 0.62), 0.0, 1.0);
    float ray = noise(vec2((q.x + 0.42 * d) / 46.0, 0.10 * uT)) * noise(vec2((q.x + 0.42 * d) / 17.0, 0.17 * uT + 4.0));
    vec3 sea = mix(vec3(0.020, 0.215, 0.262), vec3(0.005, 0.030, 0.058), pow(deep, 0.62)) + vec3(0.05, 0.16, 0.17) * ray * exp(-3.2 * deep);
    float up = clamp(-d / max(uTop, 1.0), 0.0, 1.0); vec3 air = mix(vec3(0.060, 0.098, 0.128), vec3(0.016, 0.024, 0.039), pow(up, 0.55));
    float far = uTop - 7.0 + 0.55 * wave(q.x * 1.7 + 420.0) - 0.3 * uAmp; air = mix(air, vec3(0.022, 0.105, 0.135), smoothstep(-0.8, 0.8, q.y - far));
    c = mix(air, sea, smoothstep(-0.7, 0.7, d)); c += vec3(0.55, 0.80, 0.82) * 0.55 * exp(-d * d / 2.2) + vec3(0.10, 0.25, 0.27) * exp(-abs(d) / 9.0) * step(0.0, d);
    float foam = smoothstep(9.0, 22.0, uAmp) * smoothstep(0.25 * uAmp, 0.8 * uAmp, -wave(q.x)) * noise(vec2(q.x / 5.0 - 2.0 * uT, d / 3.0)); c += vec3(0.75, 0.85, 0.86) * foam * exp(-abs(d - 2.0) / 4.5);
    c = mix(c, vec3(0.016, 0.024, 0.039), 0.55 * smoothstep(0.0, 200.0, uFrom - q.x)); if (uSplit > 0.0) c += vec3(0.16) * smoothstep(1.0, 0.2, abs(q.x - uSplit)) * smoothstep(0.0, 30.0, q.y - 60.0);
  }
  o = vec4(c, 1.0);
}`;
const DOT_VS = `${HEADER}layout(location = 0) in vec4 aAt; uniform vec2 uView; uniform float uPx, uSize; out float vA, vUp;
void main() { gl_Position = vec4(2.0 * aAt.x * uPx / uView.x - 1.0, 1.0 - 2.0 * aAt.y * uPx / uView.y, 0.0, 1.0); gl_PointSize = uSize * aAt.w * uPx; vA = aAt.z; vUp = smoothstep(1.13, 1.5, aAt.w); }`;
const DOT_FS = `${HEADER}in float vA, vUp; uniform vec3 uInk; out vec4 o;
void main() { float r = length(gl_PointCoord * 2.0 - 1.0), a = (smoothstep(0.66, 0.40, r) + 0.30 * exp(-3.6 * r * r) * step(r, 1.0)) * vA; if (a < 0.01) discard; o = vec4(mix(uInk, vec3(0.80, 0.83, 0.82), 0.85 * vUp) * a, a * 0.94); }`;

export class Column {
  constructor(gl) {
    this.gl = gl; this.sea = program(gl, QUAD_VS, SEA_FS); this.dots = program(gl, DOT_VS, DOT_FS); this.empty = gl.createVertexArray(); const n = SPECKS * TWO.length; this.at = new Float32Array(4 * n); this.lot = new Float32Array(4 * n); this.rank = new Uint16Array(n);
    let s = 20150610; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
    for (let k = 0; k < TWO.length; k++) { const r = Array.from({ length: SPECKS }, (_, i) => i); for (let i = SPECKS - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } for (let i = 0; i < SPECKS; i++) { this.rank[k * SPECKS + i] = r[i]; this.lot.set([(i + rnd()) / SPECKS, rnd(), rnd(), rnd()], 4 * (k * SPECKS + i)); } }
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.at.byteLength, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    this.t = 0; this.amp = 2; this.fresh = true;
  }
  // The room the picture has: beside the words, or above them.
  room() { const W = innerWidth, H = innerHeight, phone = document.body.classList.contains("phone"), wide = W > H; return phone && !wide ? { x: 8, w: W - 16, y: 111, h: Math.max(230, H - 443), up: 0.44 } : phone ? { x: 0.45 * W, w: 0.53 * W, y: 40, h: H - 100 } : { x: Math.max(400, 0.33 * W), w: W - Math.max(400, 0.33 * W) - 28, y: 64, h: H - 176 }; }
  wave(x) { const { amp: a, t } = this; return a * (0.62 * Math.sin(0.0105 * x - 1.05 * t) + 0.27 * Math.sin(0.0231 * x - 1.72 * t + 1.3) + 0.11 * Math.sin(0.061 * x - 2.6 * t + 0.4)); }
  half(k) { const r = this.r, w = r.w / 2; return { x: r.x + k * w + 0.04 * w, w: 0.92 * w }; }
  // parts: one { air, top, deep, water, lost } for each model. now: without a way there.
  step(dt, parts, wind, now = false) {
    this.r = this.room(); this.top = this.r.y + (this.r.up ?? 0.36) * this.r.h; this.t += dt; this.amp += (2 + 1.55 * wind - this.amp) * (now ? 1 : 1 - Math.exp(-1.1 * dt)); const { at, lot, rank, r } = this, sky = this.top - r.y - 34, floor = r.y + r.h - this.top - 20; now ||= this.fresh; this.fresh = false; this.parts = parts;
    for (let k = 0; k < TWO.length; k++) {
      const { x: x0, w } = this.half(k), p = parts[k], thick = 2.5 + 11 * p.water;
      for (let i = k * SPECKS; i < (k + 1) * SPECKS; i++) {
        const j = 4 * i, a = lot[j], soft = w * 0.055 * (lot[j + 3] - 0.5) * 4 * Math.pow(Math.abs(2 * a - 1), 6), b = lot[j + 1], c = lot[j + 2], q = placeOf(rank[i], p), sway = this.t * (0.25 + 0.5 * c) + 9 * b; let x = x0 + w * a, y, light, size = 1;
        if (q === AIR) { const e = Math.pow(b, 1.25); x += soft * (1 + e) + (10 + 16 * e) * Math.sin(0.7 * sway) - (a - 0.5) * w * 0.16 * e; y = this.top - 20 - sky * (0.9 + 0.1 * c) * e + 6 * Math.sin(1.3 * sway); light = 0.52 * (1 - 0.72 * e); size = 1.15 + 0.7 * e; }
        else if (q === DEEP) { x += 1.4 * soft + 14 * Math.sin(sway) * (0.4 + wind / 12); y = this.top + 26 + (floor - 30) * Math.pow(b, 1.7) + 8 * Math.cos(sway * 1.2); light = 0.9 - 0.45 * b; size = 0.86; }
        else { x += 5 * Math.sin(sway); y = this.top + this.wave(x) + thick * (b - 0.35); light = q === LOST ? 0 : 1; size = 1.12; }
        const f = now ? 1 : 1 - Math.exp(-dt * (0.7 + 1.5 * c)), g = q === TOP && Math.abs(at[j + 1] - y) < 26 ? 1 - Math.exp(-dt * 14) : f; at[j] += (x - at[j]) * (now ? 1 : 1 - Math.exp(-dt * 3)); at[j + 1] += (y - at[j + 1]) * g; at[j + 2] += (light - at[j + 2]) * f; at[j + 3] += (size - at[j + 3]) * f;
      }
    }
  }
  _back(px, above) {
    const { gl } = this, { p, u } = this.sea, r = this.r ?? this.room(); gl.useProgram(p); gl.bindVertexArray(this.empty); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.uniform2f(u.uView, gl.drawingBufferWidth, gl.drawingBufferHeight);
    for (const [k, v] of [["uPx", px], ["uAmp", this.amp], ["uT", this.t % 3600], ["uTall", r.h], ["uTop", this.top ?? 200], ["uSplit", above ? 0 : r.x + r.w / 2], ["uFrom", r.x > 100 ? r.x : -200], ["uAbove", above ? 1 : 0]]) gl.uniform1f(u[k], v); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  draw(px, above = false) {
    const { gl } = this; this._back(px, above); if (!above && this.r) {
      const { p, u } = this.dots; gl.useProgram(p); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.at); gl.uniform2f(u.uView, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform1f(u.uPx, px); gl.uniform1f(u.uSize, clamp(this.r.w / 130, 3.6, 7)); gl.uniform3f(u.uInk, 1, 0.74, 0.38);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.POINTS, 0, SPECKS * TWO.length); gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null); gl.enable(gl.DEPTH_TEST);
  }
  // Who says it, and how many of 100 parts are where.
  ink(ink, show = 1) {
    if (!this.r || !this.parts) return; const g = ink._on(), { r } = this, small = r.w < 460, size = small ? 12.5 : 15; g.globalAlpha = show;
    TWO.forEach((m, k) => {
      const { x } = this.half(k), p = this.parts[k], n = (v) => Math.round(100 * v); ink.text(TITLE[m][0], x + 4, r.y + 6, { size: small ? 15 : 19, color: INK.computed }); if (!small) ink.text(TITLE[m][1], x + 4, r.y + 27, { size: 13, color: "#cfd8dc" });
      const big = small ? 19 : 32, air = this.top - r.y; for (const [v, t, y] of [[p.air, "in the air", this.top - (small ? 0.5 : 0.52) * air], [p.top, "afloat", this.top - (small ? 17 : 25) - 0.8 * this.amp], [p.deep, "mixed in", this.top + 0.22 * r.h]]) if (n(v) > 0) { const s = `${n(v)}`; ink.text(s, x + 2, y, { size: big, color: "#fff" }); ink.text(t, x + 7 + s.length * big * 0.56, y + big * 0.1, { size, color: "#e6ebee" }); }
    }); g.globalAlpha = 1;
  }
  dispose() { const { gl } = this; gl.deleteBuffer(this.buf); for (const v of [this.vao, this.empty]) gl.deleteVertexArray(v); for (const q of [this.sea, this.dots]) gl.deleteProgram(q.p); }
}

// ------------------------------------------------------------------ the North Sea, watched
export const FIRST_H = 4.8, LAST_H = 13.333;
// The last picture taken by an hour, and how long ago that was.
export function seenBy(list, h) { let s = null; for (const x of list) { if (x.h > h) break; s = x; } return s; }
export function along(track, h) { const { h: H, mid } = track; let i = 0; while (i < H.length - 2 && H[i + 1] < h) i++; const x = clamp((h - H[i]) / (H[i + 1] - H[i]), 0, 1); return { i, x, at: [0, 1].map((k) => mid[i][k] + (mid[i + 1][k] - mid[i][k]) * x) }; }
const mix = (a, b, x) => [a[0] + (b[0] - a[0]) * x, a[1] + (b[1] - a[1]) * x];

export class Tried {
  constructor(norse) { this.n = norse; this.wide = 0; }
  // h: the hour on the day; models: 0 to 1, how much of the two models is shown, with the hour they are at; wide: 0 the four places, 1 the four slicks, 2 the models too.
  ink(ink, r, h, models, hm, wide) {
    const g = ink._on(), { n } = this, near = r.w < 460, span = wide < 1 ? 5200 + 4900 * wide : 10100 + 2300 * (wide - 1), s = Math.min(r.w / span, r.h / (span * 0.78)), mid = wide < 1 ? mix([400, 1100], [1000, 750], wide) : mix([1000, 750], [3300, 100], wide - 1), X = ([e, u]) => [r.x + r.w / 2 + (e - mid[0]) * s, r.y - (r.up ? 24 : 0) + r.h / 2 - (u - mid[1]) * s], size = near ? 12.5 : 14; g.save(); g.setLineDash([]); g.lineJoin = g.lineCap = "round";
    for (const [o, list] of Object.entries(n.slicks)) {
      const dim = models > 0 && o !== "PO" ? 1 - 0.72 * models : 1, now = seenBy(list, h), rel = n.release[o]; if (h < rel.h) continue; if (!now) { const p = X(rel.at); g.globalAlpha = dim; g.fillStyle = INK.found; g.beginPath(); g.arc(...p, 3.2, 0, TAU); g.fill(); continue; }
      g.globalAlpha = 0.6 * dim; g.strokeStyle = INK.found; g.lineWidth = 1.3; g.setLineDash([2, 5]); g.beginPath(); g.moveTo(...X(rel.at)); for (const q of list) { if (q.h > h) break; g.lineTo(...X(q.mid)); } g.stroke(); g.setLineDash([]);
      // Between two pictures one outline goes over into the next, both carried along; where the radar was away for hours, only the last one stands, empty.
      const next = list[list.indexOf(now) + 1], f = next ? clamp((h - now.h) / (next.h - now.h), 0, 1) : 0, blind = next && next.h - now.h > 1 ? clamp((h - now.h) / 0.25, 0, 1) * clamp((next.h - h) / 0.1, 0, 1) : 0, c = blind || !next || next.h - now.h > 1 ? now.mid : mix(now.mid, next.mid, f);
      for (const [q, a] of [[now, blind ? 1 : next && next.h - now.h < 1 ? 1 - ease(f) : 1], [next && next.h - now.h < 1 ? next : null, ease(f)]]) {
        if (!q || a <= 0.01) continue; const dx = c[0] - q.mid[0], dy = c[1] - q.mid[1]; g.fillStyle = `rgba(255,138,92,${0.5 * (1 - blind)})`; g.strokeStyle = INK.found; g.lineWidth = 1.1; g.setLineDash(blind > 0.5 ? [3, 5] : []); g.beginPath();
        for (const ring of q.rings) { const P = ring.map((p) => X([p[0] + dx, p[1] + dy])), m = P.length, half = (i) => [(P[i][0] + P[(i + 1) % m][0]) / 2, (P[i][1] + P[(i + 1) % m][1]) / 2]; g.moveTo(...half(m - 1)); for (let i = 0; i < m; i++) g.quadraticCurveTo(...P[i], ...half(i)); g.closePath(); }
        g.globalAlpha = a * dim; g.fill("evenodd"); g.globalAlpha = a * dim * 0.75; g.stroke(); g.setLineDash([]);
      }
    }
    if (models > 0) for (const m of TWO) {
      const t = n.tracks[m], a = along(t, hm), end = X(a.at); g.globalAlpha = models; g.strokeStyle = INK.computed; g.lineWidth = 2; g.setLineDash(m === "gnome" ? [] : [7, 5]); g.beginPath(); g.moveTo(...X(t.mid[0])); for (let i = 1; i <= a.i; i++) g.lineTo(...X(t.mid[i])); g.lineTo(...end); g.stroke(); g.setLineDash([]); g.fillStyle = INK.computed; g.globalAlpha = 0.6 * models;
      t.specks[a.i].forEach((p, j) => { const q = X(mix(p, t.specks[Math.min(t.h.length - 1, a.i + 1)][j], a.x)); g.beginPath(); g.arc(...q, 2, 0, TAU); g.fill(); }); g.globalAlpha = models; if (hm > 6.5) ink.text(TITLE[m][0], end[0] + (near ? -6 : 14), end[1] + (m === "gnome" && !near ? -14 : m === "openoil" && near ? 5 : 17), { size, color: INK.computed, align: near ? "right" : "left" });
    }
    if (h > 5.6) { const p = X(seenBy(n.slicks.PO, h).mid); g.globalAlpha = 1; ink.text(models > 0 ? "the oil" : "", p[0] - 480 * s - 8, p[1], { size, color: INK.found, align: "right" }); }
    const km = 1000 * s, x = r.x + r.w - km - 14, y = r.y + r.h - 8; g.globalAlpha = 1; g.strokeStyle = "#fff"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x, y); g.lineTo(x + km, y); g.lineTo(x + km, y - 6); g.stroke(); ink.text("1 km", x + km / 2, y - 14, { size, color: "#fff", align: "center" }); g.restore();
  }
}

// ------------------------------------------------------------------ both, told
// Everything follows from the second one is at. h: from which hour to which. The last beat stays, and there the wind is the visitor's.
export const BELOW = [
  { id: "cut", sec: 6.5, h: [0, 0], wind: 0, oil: "light" }, { id: "calm", sec: 9, h: [0, 72], wind: 0, oil: "light" }, { id: "calm-end", sec: 5.5, h: [72, 72], wind: 0, oil: "light" },
  { id: "again", sec: 3.5, h: [0, 0], wind: 8, oil: "light" }, { id: "blow", sec: 9, h: [0, 72], wind: 8, oil: "light" }, { id: "two", sec: 11, h: [72, 72], wind: 8, oil: "light" }, { id: "fuel", sec: 9, h: [0, 72], wind: 8, oil: "bunker" },
];
export const TRY = [{ id: "pour", sec: 6, h: [FIRST_H, 5.58] }, { id: "watch", sec: 14, h: [5.58, LAST_H] }, { id: "models", sec: 11, h: [FIRST_H, LAST_H] }];
const total = (b) => b.reduce((a, x) => a + x.sec, 0), at = (beats, s) => { let i = 0, a = 0; while (i < beats.length - 1 && s >= a + beats[i].sec) a += beats[i++].sec; const b = beats[i], x = clamp((s - a) / b.sec, 0, 1); return { b, x, h: b.h[0] + (b.h[1] - b.h[0]) * x }; }, pc = (v) => Math.round(100 * v), hhmm = (h) => { const m = Math.floor(h * 60 + 1e-6); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
export const NEXT = { below: "has anybody tried it?", tried: "where would it go now?" };

export class Fate {
  constructor(quiet, data) { Object.assign(this, { quiet, core: quiet.core, data, part: "", s: 0, solo: false, mine: null }); this.sea = new Column(quiet.core.gl); this.north = new Tried(data.norse); }
  // done(): what follows. The globe is still there while one flies; then the picture takes the window.
  below(done) { this._open("below", BELOW, -1.7, done); this.quiet.follow(() => [28.74, -88.37, 1.06], 1.7); this.quiet.say("And the oil?", "The satellites lost sight of it. That does not mean that it was gone."); }
  tried(done) { this._open("tried", TRY, -3.4, done); this.quiet.follow(() => [60.03, 2.4, 1.09], 3.2); this.quiet.say("Somebody has tried it.", "In the North Sea, on 10 June 2015."); }
  _open(part, beats, s, done) { if (this.solo) this.core.melt(1.2); Object.assign(this, { part, beats, s, done, long: total(beats), solo: false, over: false, mine: null }); this.quiet.anchor = null; if (this.quiet.world) this.quiet.world.wait = null; }
  skip() { this.done(); }
  step(dt) {
    const { core } = this, was = this.s; this.s = Math.min(this.long, this.s + dt * (core.still ? 4 : 1)); if (was < 0 && this.s >= 0) { core.melt(1.3); this.quiet.follow(null); this.solo = true; this.sea.fresh = true; } if (!this.solo) return;
    if (this.part === "below") { const m = this.mine, { b, h } = at(this.beats, this.s), w = m ? m.wind : b.wind, o = m ? m.oil : b.oil; this.sea.step(dt, TWO.map((k) => partsAt(this.data.ageing.oils[o][k][w], m ? 72 : h)), w, core.still); } else { this.sea.t += dt; this.sea.r = this.sea.room(); }
    if (!this.over) { this[`_${this.part}`](); if (this.s >= this.long) { this.over = true; if (this.part === "below") this._yours(); this.quiet.world.ready(this.part === "below" ? 13 : 16, this.done, NEXT[this.part]); } }
  }
  _below() {
    const { b, h } = at(this.beats, this.s), { quiet } = this, [g, o] = TWO.map((k) => partsAt(this.data.ageing.oils[b.oil][k][b.wind], 72)), n = Math.floor(h), made = "Worked out by models, not measured. How deep the oil goes was not worked out: depth is drawn.";
    if (b.id === "cut") quiet.clock("Cut the sea open.", "A thousand cubic metres of light oil have just run out. Each speck is one of them.", [], "Water of 25 degrees. Not the spill of 2010, but oil of its kind.");
    else if (b.id === "calm") quiet.clock(`${n} hours, no wind`, "Some of it turns into vapour. The two halves are two models. Both are used when real oil is loose.", [], made);
    else if (b.id === "calm-end") quiet.clock("Without wind they are close.", `After three days ${pc(g.air)} of 100 parts are in the air, or ${pc(o.air)}. The rest lies on the water.`, [], made);
    else if (b.id === "again") quiet.clock("The same, with wind.", "Eight metres a second, a fresh breeze.", [], made);
    else if (b.id === "blow") quiet.clock(`${n} hours, a fresh breeze`, "Waves break the oil into drops and press them under.", [], made);
    else if (b.id === "two") quiet.clock("Now they part.", `One leaves ${pc(g.top)} of 100 parts afloat, the other ${pc(o.top)}: there most of it is mixed into the water, where no satellite sees it. Which of them is right, these runs cannot say.`, [], "What still floats has taken up water, in both models: nine parts of ten. The patch is ten times as much as the oil in it.");
    else quiet.clock("The fuel of big ships", `Heavier oil. Little of it turns into vapour, and it takes up no water. ${h < 71 ? "In the wind the two part again." : `Afloat after three days: ${pc(g.top)} of 100 parts, or ${pc(o.top)}.`}`, [], made);
  }
  // The end of the first picture: the wind and the oil are the visitor's, as far as there are runs for them.
  _yours() {
    const { quiet } = this, last = this.beats.at(-1); this.mine = { wind: last.wind, oil: last.oil }; const range = el("input", { type: "range", min: "0", max: "3", step: "1", value: "2", "aria-label": "the wind" }), out = el("output"), oils = [["light", "light oil"], ["bunker", "ship's fuel"]].map(([id, name]) => { const b = el("button", { type: "button" }, name); b.addEventListener("click", () => { this.mine.oil = id; tell(); }); return [id, b]; });
    const tell = () => { const m = this.mine, [g, o] = TWO.map((k) => partsAt(this.data.ageing.oils[m.oil][k][m.wind], 72)); for (const [id, b] of oils) b.setAttribute("aria-pressed", `${id === m.oil}`); out.textContent = m.wind ? `${BLOWS[m.wind]}, ${m.wind} m/s` : BLOWS[0]; range.setAttribute("aria-valuetext", out.textContent); quiet.clock("Another wind?", `After three days ${pc(g.top)} of 100 parts are afloat in the one, ${pc(o.top)} in the other.`, this.hand, `${g.lost > 0.01 ? `${pc(g.lost)} of 100 parts are missing from PyGNOME's own account. ` : ""}Above 12 m/s the runs cannot be used. Depth is drawn.`); };
    range.addEventListener("input", () => { this.mine.wind = WINDS[+range.value]; tell(); quiet.world.touch(); }); this.hand = [el("label", { class: "blow" }, out, range), ...oils.map((q) => q[1])]; tell();
  }
  _tried() {
    const { b, h } = at(this.beats, this.s), { quiet } = this, k = this.data.norse.score.PO, km = (v) => v.toFixed(1);
    if (this.s >= this.long) quiet.clock("The oil turns back. The models go on.", `The oil ended ${km(k.moved)} km from where the radar first saw it. PyGNOME ends ${km(k.gnome.off)} km away from it, OpenOil ${km(k.openoil.off)}. \u201cIt stays where it is\u201d would have been closer.`, [], "The currents they were given have no tide; a tide added afterwards did not help. One day and four patches, no more than that.");
    else if (b.id === "pour") quiet.clock(`${hhmm(h)}, 10 June 2015`, "Four patches of oil are let into the North Sea, on purpose, for science. None is larger than half a cubic metre.", [], "NORSE2015: University of Troms\u00f8, JPL, the weather service of Norway.");
    else if (b.id === "watch") quiet.clock(h > 8.95 && h < 11.79 ? hhmm(h) : `${hhmm(h)}, seen by radar`, h < 8.95 ? "An aeroplane flies over them again and again. They drift south." : h < 11.79 ? "For almost three hours there is no picture." : "They have turned round, as the tide does there.", [], "Orange: outlines drawn by hand on 22 radar pictures. Between two of them one goes over into the next.");
    else quiet.clock(h > 6 ? `${hhmm(h)}, and the models` : "And the models?", "One of the four once more, and beside it the same day worked out from wind and currents. PyGNOME lets both carry the oil. OpenOil also lets waves press it under.", [], "Turquoise: computed. Currents: HYCOM, without tides. Wind: ERA5.");
  }
  draw(px) { this.sea.draw(px, this.part === "tried"); }
  ink(ink) {
    if (!this.solo) return; if (this.part === "below") { this.sea.ink(ink, ease(this.s / 1.5 - 0.2)); return; } const { b, x, h } = at(this.beats, this.s), run = b.id === "models", r = this.sea.r ?? this.sea.room();
    this.north.ink(ink, r, h, run ? ease(6 * x) : 0, h, run ? 1 + ease(1.6 * x) : b.id === "watch" ? ease(2.2 * x) : 0);
  }
  close() { this.solo = false; this.sea.dispose(); }
}
