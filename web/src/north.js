// The North Sea on 10 June 2015, when oil was let out on purpose and a radar watched it for eight hours, seen by night from an aeroplane.
//
// Three things that must not be mixed up, each with its own way of being there. Seen: the outlines drawn on 22 radar pictures; the oil in them
// is smooth, dark copper on rough water, because that is what it does to the waves and why a radar sees it. Computed: turquoise threads of light,
// the way of every speck the two models let go. Drawn: the waves, the moon and the light that runs over the water once for each picture. When
// nobody looked, for almost three hours, the light goes out, and the last outline stands there empty.
import { HEADER, QUAD_VS } from "./shaders.js";
import { program } from "./gl.js";
import { INK } from "./event-draw.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, TAU = 2 * Math.PI;
export const FIRST_H = 4.8, LAST_H = 13.333, TWO = ["gnome", "openoil"], TITLE = { gnome: ["PyGNOME", "United States"], openoil: ["OpenOil", "Norway"] };
// What was let out: a plant oil, and three emulsions with 40, 60 and 80 parts of oil in 100 (doi:10.18710/OXBB8M).
const NAMES = { PO: "plant oil", E40: "40 % oil, the rest water", E60: "60 % oil", E80: "80 % oil" };
// The last picture taken by an hour, and how long ago that was.
export function seenBy(list, h) { let s = null; for (const x of list) { if (x.h > h) break; s = x; } return s; }
export function along(track, h) { const { h: H, mid } = track; let i = 0; while (i < H.length - 2 && H[i + 1] < h) i++; const x = clamp((h - H[i]) / (H[i + 1] - H[i]), 0, 1); return { i, x, at: [0, 1].map((k) => mid[i][k] + (mid[i + 1][k] - mid[i][k]) * x) }; }
const mix = (a, b, x) => [a[0] + (b[0] - a[0]) * x, a[1] + (b[1] - a[1]) * x];
export const hhmm = (h) => { const m = Math.floor(h * 60 + 1e-6); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

const TIP = 1.0;      // how far the chart leans back in the end
// A chart in kilometres that lies on the sea, and an eye that looks across it to the north. to([east, north]) in metres gives a point of the
// window and by how much smaller things are there; from() is the way back. The sea itself is drawn with the same numbers (FS).
export function sightOf(r, wide, tip, t) {
  const span = wide < 1 ? 5200 + 4900 * wide : 10100 + 3900 * (wide - 1), a = TIP * tip, s = Math.min(r.w / span, r.h / (span * (0.78 - 0.2 * tip))), at = wide < 1 ? mix([400, 1100], [1000, 750], wide) : mix([1000, 750], [3700, -900], wide - 1), far = 1.45 * Math.max(r.h, 0.75 * r.w), turn = 0.05 * Math.sin(0.21 * t) * tip, mid = [r.x + r.w / 2, r.y - (r.up ? 24 : 0) + r.h * (0.5 + 0.04 * tip)], c = Math.cos(turn), q = Math.sin(turn);
  const to = ([e, u]) => { const x = (e - at[0]) * s, y = (u - at[1]) * s, X = c * x - q * y, Y = q * x + c * y, f = Math.max(0.25, 1 + (Y * Math.sin(a)) / far); return [mid[0] + X / f, mid[1] - (Y * Math.cos(a)) / f, f]; };
  const from = ([x, y]) => { const v = mid[1] - y, Y = v / Math.max(0.02, Math.cos(a) - (v * Math.sin(a)) / far), X = (x - mid[0]) * (1 + (Y * Math.sin(a)) / far); return [at[0] + (c * X + q * Y) / s, at[1] + (c * Y - q * X) / s]; };
  return { tip: a, far, turn, mid, s, at, to, from };
}

// The part of the sea the outlines can lie in, metres; the picture of the oil covers it.
const BOX = [-2600, -3400, 4300, 5200], WIDE = 640, HIGH = 768;
const FS = `${HEADER}
uniform vec2 uView, uMid, uAt; uniform float uPx, uT, uFrom, uTip, uFar, uTurn, uS, uSweep, uLight, uBlind; uniform sampler2D uOil; out vec4 o;
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 q = vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y) / uPx, at = vec2(q.x - uMid.x, uMid.y - q.y); float under = max(0.05, cos(uTip) - at.y * sin(uTip) / uFar), gy = at.y / under, f = max(0.2, 1.0 + gy * sin(uTip) / uFar);
  vec2 g = vec2(at.x * f, gy); g = vec2(cos(uTurn) * g.x + sin(uTurn) * g.y, -sin(uTurn) * g.x + cos(uTurn) * g.y); vec2 m = uAt + g / uS;
  // the oil: r now, g where it has been; and the same, blurred, for its rim
  vec2 uv = vec2(m.x - ${BOX[0].toFixed(1)}, ${BOX[3].toFixed(1)} - m.y) / vec2(${(BOX[2] - BOX[0]).toFixed(1)}, ${(BOX[3] - BOX[1]).toFixed(1)}); vec2 e = step(vec2(0.0), uv) * step(uv, vec2(1.0)); float in_ = e.x * e.y; uv += (vec2(noise(m / 70.0 + 0.2 * uT), noise(m / 70.0 + 40.0 - 0.2 * uT)) - 0.5) * 0.003;
  float oil = smoothstep(0.12, 0.8, texture(uOil, uv).r) * in_, soft = textureLod(uOil, uv, 3.6).r * in_, was = textureLod(uOil, uv, 1.5).g * in_;
  // the water: long swell, short waves, and the light of a moon that stands in the north
  float w = noise(g / 150.0 + vec2(0.02, 0.05) * uT), v = noise(g / 47.0 - vec2(0.05, 0.02) * uT), near = 1.0 / max(0.55, f), a = 0.0;
  for (int i = 0; i < 4; i++) { float n = float(i), k = (0.17 + 0.13 * n), t = 0.5 * n - 0.75; a += pow(0.5 + 0.5 * sin(k * (g.y * cos(t) + g.x * sin(t)) + 6.5 * w + 4.5 * v + (0.8 + 0.4 * n) * uT), 7.0) * noise(g / (21.0 - 4.0 * n) + 0.13 * uT + 9.0 * n); }
  float calm = 1.0 - 0.94 * oil, moon = exp(-pow((q.x - uMid.x - 0.16 * uFar) / (0.17 * uFar + 0.30 * abs(at.y)), 2.0)), high = smoothstep(-0.35, 0.42, at.y / uFar);
  vec3 c = mix(vec3(0.007, 0.024, 0.042), vec3(0.013, 0.066, 0.092), 0.55 * w + 0.45 * v); c += vec3(0.018, 0.055, 0.070) * high * high;
  c += (vec3(0.05, 0.17, 0.19) * 0.42 + vec3(0.55, 0.70, 0.74) * 0.62 * moon * (0.25 + 0.75 * high)) * a * calm * near;
  // the light of the radar: rough water throws it back, smooth water does not
  float d = (m.y - uSweep) / 1000.0, beam = exp(-pow(d / 0.16, 2.0)) + 0.35 * exp(-max(0.0, d) / 1.1) * step(0.0, d); c += vec3(0.20, 0.42, 0.44) * uLight * beam * calm * (0.35 + 0.65 * noise(q * 0.62 + 3.0 * w)) * 0.55;
  // the oil itself, copper by moonlight, and a warm rim
  float swell = 0.5 + 0.5 * sin(0.105 * (g.y * 0.94 + g.x * 0.34) + 5.0 * w + 1.6 * v + 0.55 * uT), thin = smoothstep(0.95, 0.35, soft), rim = clamp(soft * 2.1, 0.0, 1.0) * (1.0 - oil), film = noise(m / vec2(330.0, 90.0) + 0.02 * uT + 1.4 * w);
  float shine = pow(swell, 5.0) * (0.35 + 0.65 * film) * (0.55 + 0.9 * moon * high + 0.35 * high) + 0.5 * thin * film; vec3 metal = mix(vec3(0.115, 0.034, 0.016), vec3(0.78, 0.27, 0.115), clamp(0.16 + 0.95 * shine, 0.0, 1.0)) + vec3(0.55, 0.42, 0.30) * pow(shine, 3.0) * 0.8;
  c = mix(c, metal, 0.95 * oil) + vec3(1.0, 0.46, 0.27) * (0.24 * rim + 0.10 * was * (1.0 - oil));
  c = mix(c, vec3(0.010, 0.030, 0.045), 0.62 * uBlind); c = mix(c, vec3(0.045, 0.098, 0.118), 0.85 * smoothstep(1.35, 2.7, f));
  c = mix(c, vec3(0.016, 0.024, 0.036), 0.86 * smoothstep(0.0, 300.0, uFrom - q.x + 80.0));
  o = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

const trace = (g, ring, X) => { const P = ring.map(X), m = P.length, half = (i) => [(P[i][0] + P[(i + 1) % m][0]) / 2, (P[i][1] + P[(i + 1) % m][1]) / 2]; g.moveTo(...half(m - 1)); for (let i = 0; i < m; i++) g.quadraticCurveTo(P[i][0], P[i][1], ...half(i)); g.closePath(); };

export class North {
  constructor(gl, norse) {
    Object.assign(this, { gl, n: norse, drawn: -1 }); this.sea = program(gl, QUAD_VS, FS); this.empty = gl.createVertexArray(); this.sheet = Object.assign(document.createElement("canvas"), { width: WIDE, height: HIGH }); this.g = this.sheet.getContext("2d"); this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.hours = [...new Set(Object.values(norse.slicks).flatMap((l) => l.map((s) => s.h)))].sort((a, b) => a - b);
    const X = (p) => [((p[0] - BOX[0]) / (BOX[2] - BOX[0])) * WIDE, ((BOX[3] - p[1]) / (BOX[3] - BOX[1])) * HIGH];
    this.shapes = new Map(Object.values(norse.slicks).flat().map((s) => { const p = new Path2D(); for (const r of s.rings) trace(p, r, X); return [s, p]; })); this.px = [WIDE / (BOX[2] - BOX[0]), HIGH / (BOX[3] - BOX[1])];
  }
  // How a patch lies at an hour: between two pictures one outline goes over into the next, both carried along; where nobody looked for hours only
  // the last one stands. Returns [[outline, how much of it, moved by], ...], its middle, and how blind one is.
  state(list, h) {
    const now = seenBy(list, h); if (!now) return null; const next = list[list.indexOf(now) + 1], gap = next && next.h - now.h > 1, f = next ? clamp((h - now.h) / (next.h - now.h), 0, 1) : 0, blind = gap ? clamp((h - now.h) / 0.25, 0, 1) * clamp((next.h - h) / 0.1, 0, 1) : 0; if (gap || !next) return { mid: now.mid, blind, all: [[now, 1, [0, 0]]] };
    const mid = mix(now.mid, next.mid, f), by = (q) => [mid[0] - q.mid[0], mid[1] - q.mid[1]]; return { mid, blind, all: [[now, 1 - ease(f), by(now)], [next, ease(f), by(next)]] };
  }
  // The oil as a picture for the card: red where it is, green where it was seen before. others: how much of the three that no model was asked about.
  _paint(h, others) {
    const key = `${h.toFixed(4)}|${others.toFixed(2)}`; if (key === this.drawn) return; this.drawn = key; const { g, gl } = this; g.globalCompositeOperation = "source-over"; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = "#000"; g.fillRect(0, 0, WIDE, HIGH); g.globalCompositeOperation = "lighter";
    for (const [o, list] of Object.entries(this.n.slicks)) {
      const s = this.state(list, h), k = o === "PO" ? 1 : others; if (!s) continue; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = `rgb(0,${Math.round(34 * k)},0)`; for (const q of list) { if (q.h >= h) break; g.fill(this.shapes.get(q), "evenodd"); }
      for (const [q, a, by] of s.all) { g.setTransform(1, 0, 0, 1, by[0] * this.px[0], -by[1] * this.px[1]); g.fillStyle = `rgb(${Math.round(255 * a * k * (1 - 0.92 * s.blind))},0,0)`; g.fill(this.shapes.get(q), "evenodd"); }
    }
    gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.sheet); gl.generateMipmap(gl.TEXTURE_2D);
  }
  // The light runs over the water from north to south, so that it is through in the moment a picture was taken; without pictures it is out.
  _sweep(h) { const H = this.hours, i = H.findIndex((x) => x >= h); if (i < 1 || H[i] - H[i - 1] > 1) return [0, 0]; const x = (h - H[i - 1]) / (H[i] - H[i - 1]); return [5200 - 8600 * x, Math.min(1, 6 * x, 6 * (1 - x))]; }
  // r: the room; h: the hour; models: 0 to 1, how much of the two models is there.
  draw(px, r, sight, t, h, models, still = false) {
    const { gl } = this, { p, u } = this.sea; this._paint(h, 1 - 0.72 * models); const [y, lit] = still || models ? [0, 0] : this._sweep(h), blind = this.state(this.n.slicks.PO, h)?.blind ?? 0; gl.useProgram(p); gl.bindVertexArray(this.empty); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(u.uOil, 0);
    gl.uniform2f(u.uView, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform2f(u.uMid, ...sight.mid); gl.uniform2f(u.uAt, ...sight.at); for (const [k, v] of [["uPx", px], ["uT", t % 3600], ["uFrom", r.x > 100 ? r.x : -400], ["uTip", sight.tip], ["uFar", sight.far], ["uTurn", sight.turn], ["uS", sight.s], ["uSweep", y], ["uLight", lit], ["uBlind", models ? 0 : blind]]) gl.uniform1f(u[k], v);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindVertexArray(null); gl.enable(gl.DEPTH_TEST);
  }
  // h, models: as above; named: 0 to 1, the names of the four; far: 0 to 1, how far apart it all ended.
  ink(ink, r, h, models, sight, { named = 0, far = 0, t = 0 } = {}) {
    const g = ink._on(), { n } = this, small = r.w < 460, { to } = sight, X = (p) => to(p).slice(0, 2), size = small ? 12.5 : 14.5; g.save(); g.setLineDash([]); g.lineJoin = g.lineCap = "round";
    for (const [o, list] of Object.entries(n.slicks)) {
      const k = models > 0 && o !== "PO" ? 1 - 0.8 * models : 1, rel = n.release[o], since = h - rel.h, s = this.state(list, h); if (since < 0) continue; const p = to(rel.at);
      // It runs in: rings on the water, and a drop that lies there until the first picture shows how large it has become.
      if (since < 1.2 && !models) for (const j of [0, 1, 2]) { const q = clamp(since / 0.42 - 0.3 * j, 0, 1); if (q <= 0 || q >= 1) continue; g.globalAlpha = 0.7 * (1 - q); g.strokeStyle = INK.found; g.lineWidth = 1.5; g.beginPath(); g.ellipse(p[0], p[1], (46 * ease(q)) / p[2], (46 * ease(q) * Math.cos(sight.tip)) / p[2], 0, 0, TAU); g.stroke(); }
      if (!s) { g.globalAlpha = k * clamp(since * 12, 0, 1); g.fillStyle = INK.found; g.beginPath(); g.ellipse(p[0], p[1], 6 / p[2], (6 * Math.cos(sight.tip)) / p[2] + 1, 0, 0, TAU); g.fill(); }
      else { g.strokeStyle = INK.found; for (const [q, a, by] of s.all) { if (a <= 0.02) continue; g.globalAlpha = a * k * (0.5 + 0.35 * s.blind); g.lineWidth = 1.1; g.setLineDash(s.blind > 0.4 ? [3, 6] : []); g.beginPath(); for (const ring of q.rings) trace(g, ring, (v) => X([v[0] + by[0], v[1] + by[1]])); g.stroke(); } g.setLineDash([]); }
      if (named > 0) { g.globalAlpha = named * clamp(since * 8, 0, 1); const q = to(s?.mid ?? rel.at); ink.text(NAMES[o], q[0] + (small ? 26 : 48) / q[2], q[1], { size, color: "#ffd9c9" }); }
    }
    if (models > 0) { const s = this.state(n.slicks.PO, h); if (s) { const q = to(s.mid); g.globalAlpha = models; ink.text("the oil", q[0], q[1] + 420 * sight.s / q[2] * Math.cos(sight.tip) + 15, { size: size + 1.5, color: INK.found, align: "center" }); } g.globalAlpha = 1; for (const m of TWO) this._way(ink, X, m, h, models, small, size, t); }
    if (far > 0) this._apart(ink, X, h, far, small, size);
    this._scale(ink, r, sight, small, size); g.restore();
  }
  // Every speck of a model leaves its way behind, as a thread of light.
  _way(ink, X, m, h, k, small, size, t) {
    const g = ink._on(), w = this.n.tracks[m], a = along(w, h), last = Math.min(w.h.length - 1, a.i + 1), head = (j) => mix(w.specks[a.i][j], w.specks[last][j], a.x), end = X(a.at); g.save(); g.globalCompositeOperation = "lighter"; g.strokeStyle = INK.computed; g.fillStyle = INK.computed;
    const heads = w.specks[0].map((_, j) => X(head(j))); for (const [wide, alpha] of [[5, 0.045], [1.1, 0.30]]) { g.lineWidth = wide; g.globalAlpha = k * alpha; for (let j = 0; j < heads.length; j++) { let was = X(w.specks[0][j]); g.beginPath(); g.moveTo(...was); for (let i = 1; i <= a.i; i++) { const q = X(w.specks[i][j]); g.quadraticCurveTo(was[0], was[1], (was[0] + q[0]) / 2, (was[1] + q[1]) / 2); was = q; } g.quadraticCurveTo(was[0], was[1], ...heads[j]); g.stroke(); } }
    heads.forEach((q, j) => { const b = 0.75 + 0.25 * Math.sin(2.1 * t + 1.7 * j); g.globalAlpha = k * 0.16 * b; g.beginPath(); g.arc(...q, 8, 0, TAU); g.fill(); g.globalAlpha = k * 0.95; g.beginPath(); g.arc(...q, 2.1, 0, TAU); g.fill(); }); g.restore();
    g.globalAlpha = k * clamp((h - 6.2) / 0.8, 0, 1); const low = Math.max(...heads.map((q) => q[1])), right = Math.max(...heads.map((q) => q[0])), left = Math.min(...heads.map((q) => q[0])); if (m === "gnome") ink.text(TITLE[m][0], small ? right + 6 : (left + right) / 2, small ? low + 16 : Math.min(...heads.map((q) => q[1])) - 18, { size: size + 1.5, color: INK.computed, align: small ? "right" : "center" }); else ink.text(TITLE[m][0], (left + right) / 2, low + 20, { size: size + 1.5, color: INK.computed, align: "center" });
  }
  // How far each ended from the oil, and how far the oil itself had come.
  _apart(ink, X, h, k, small, size) {
    const g = ink._on(), l = this.n.slicks.PO, oil = X(l.at(-1).mid), first = X(l[0].mid), sc = this.n.score.PO, say = (a, b, x, text, color, up) => { const e = ease(x), q = [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e]; if (e <= 0) return; g.globalAlpha = 0.9; g.strokeStyle = color; g.lineWidth = 1.3; g.setLineDash([2, 5]); g.beginPath(); g.moveTo(...a); g.lineTo(...q); g.stroke(); g.setLineDash([]); g.globalAlpha = clamp(3 * x - 2, 0, 1); ink.text(text, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + up, { size: small ? 14 : 19, color: "#fff", align: "center" }); };
    g.globalAlpha = clamp(4 * k, 0, 1); g.strokeStyle = "#fff"; g.lineWidth = 1.4; g.beginPath(); g.arc(...first, 5, 0, TAU); g.stroke(); if (!small) ink.text("where the radar first saw it", first[0] + 12, first[1] - 6, { size: 13, color: "#e6ebee" });
    const km = (v) => `${v.toFixed(1)} km`; say(first, oil, clamp(3 * k, 0, 1), small ? "" : km(sc.moved), "#fff", -16); say(oil, X(along(this.n.tracks.gnome, h).at), clamp(3 * k - 0.8, 0, 1), km(sc.gnome.off), INK.computed, small ? -13 : -17); say(oil, X(along(this.n.tracks.openoil, h).at), clamp(3 * k - 1.6, 0, 1), km(sc.openoil.off), INK.computed, small ? 15 : 20); g.globalAlpha = 1;
  }
  // Two kilometres and the north, lying on the water.
  _scale(ink, r, sight, small, size) {
    const g = ink._on(), { from, to } = sight, a = from([r.x + r.w - (small ? 18 : 30), r.y + r.h - (small ? 22 : 34)]), one = 2000 * sight.s > 0.34 * r.w ? 1000 : 2000, X = (e, n) => to([a[0] + e, a[1] + n]).slice(0, 2), b = X(-one, 0), c = X(0, 0), k = X(0, 0.45 * one); g.globalAlpha = 0.8; g.strokeStyle = "#dfe7ea"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(...X(-one, 0.08 * one)); g.lineTo(...b); g.lineTo(...c); g.lineTo(...k); g.stroke(); g.globalAlpha = 1; ink.text(`${one / 1000} km`, (b[0] + c[0]) / 2, (b[1] + c[1]) / 2 + 13, { size, color: "#cfd8dc", align: "center" }); ink.text("N", k[0], k[1] - 10, { size, color: "#cfd8dc", align: "center" });
  }
  dispose() { const { gl } = this; gl.deleteTexture(this.tex); gl.deleteVertexArray(this.empty); gl.deleteProgram(this.sea.p); }
}

// Where in the day one is: a line with its hours, a stroke for whatever was measured, and a light that runs along it. The clock stands here, in the
// picture, and not in the words: words that change with every minute cannot be read.
export function dayLine(ink, x0, x1, y, { from, to, now, ticks = [], names = [], label = "", color = "#fff", note = null }) {
  const g = ink._on(), X = (h) => x0 + ((x1 - x0) * (h - from)) / (to - from), x = X(clamp(now, from, to)), size = x1 - x0 < 460 ? 12 : 13; g.save(); g.setLineDash([]); g.lineCap = "round"; g.lineWidth = 1; g.strokeStyle = "rgba(223,231,234,0.35)"; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
  g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y); g.lineTo(x, y); g.stroke(); for (const h of ticks) { g.globalAlpha = h <= now + 1e-3 ? 1 : 0.4; g.strokeStyle = color; g.lineWidth = 1.6; g.beginPath(); g.moveTo(X(h), y - 4); g.lineTo(X(h), y - 11); g.stroke(); } g.globalAlpha = 1;
  const w = ink.measure(label, size + 2) / 2, at = clamp(x, x0 + w, x1 - w); for (const [h, t] of names) { const q = X(h), m = ink.measure(t, size) / 2 + 6; if (Math.abs(q - at) < m + w) continue; ink.text(t, clamp(q, x0 + m - 6, x1 - m + 6), y + 15, { size, color: "#aeb8bd", align: "center" }); }
  if (note) ink.text(note[1], X(note[0]), y - 9, { size, color: "#cfd8dc", align: "center" }); g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, 4, 0, TAU); g.fill(); ink.text(label, at, y + 15, { size: size + 2, color: "#fff", align: "center" }); g.restore();
}
