// The North Sea on 10 June 2015, when oil was let out on purpose and a radar watched it for eight hours: the same Earth, the same black water and
// the same orange as the summer of 2010 (veils.js), only from much nearer, as the four patches are a kilometre long.
//
// Seen: the outlines drawn on 22 radar pictures, one going over into the next; brown, where they have been before; paler, where nobody looked for
// hours, and there the last outline stands. Computed: turquoise, the way of every speck the two models let go.
//
// From so near the ground is flat, and single precision ends at the size of a patch. So everything here is laid out in metres from the place
// where the oil went in, with the camera's own numbers (chartOf), and not on the ball.
import { HEADER, QUAD_VS } from "./shaders.js";
import { program } from "./gl.js";
import { INK } from "./event-draw.js";
import { TAN } from "./camera.js";
import { EARTH_RADIUS_M } from "./geo.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, TAU = 2 * Math.PI, RAD = Math.PI / 180, DEG = EARTH_RADIUS_M * RAD;      // DEG: metres in a degree
export const FIRST_H = 4.8, LAST_H = 13.333, TWO = ["gnome", "openoil"], TITLE = { gnome: ["PyGNOME", "United States"], openoil: ["OpenOil", "Norway"] };
// What was let out: a plant oil, and three emulsions with 40, 60 and 80 parts of oil in 100 (doi:10.18710/OXBB8M).
const NAMES = { PO: "plant oil", E40: "40 % oil, rest water", E60: "60 % oil", E80: "80 % oil" };
// The last picture taken by an hour, and how long ago that was.
export function seenBy(list, h) { let s = null; for (const x of list) { if (x.h > h) break; s = x; } return s; }
export function along(track, h) { const { h: H, mid } = track; let i = 0; while (i < H.length - 2 && H[i + 1] < h) i++; const x = clamp((h - H[i]) / (H[i + 1] - H[i]), 0, 1); return { i, x, at: [0, 1].map((k) => mid[i][k] + (mid[i + 1][k] - mid[i][k]) * x) }; }
const mix = (a, b, x) => [a[0] + (b[0] - a[0]) * x, a[1] + (b[1] - a[1]) * x];

// What the camera of the globe sees, in metres east and north of an origin: to() gives a point of the window, from() the way back, mpp the metres in a pixel.
export function chartOf({ lat, lon, dist, shift = [0, 0] }, W, H, [la, lo]) {
  const mpp = (2 * TAN * (dist - 1) * EARTH_RADIUS_M) / H, mid = [((1 + shift[0]) * W) / 2, ((1 - shift[1]) * H) / 2], at = [((((lon - lo + 180) % 360) + 360) % 360 - 180) * DEG * Math.cos(la * RAD), (lat - la) * DEG];
  return { mpp, mid, at, to: ([e, n]) => [mid[0] + (e - at[0]) / mpp, mid[1] - (n - at[1]) / mpp], from: ([x, y]) => [at[0] + (x - mid[0]) * mpp, at[1] - (y - mid[1]) * mpp] };
}
// Where that camera has to stand so that `at` lies in the middle of a room of the window, and a stretch of [wide, high] metres just fits into it.
export function eyeFor(r, W, H, [sx, sy], [la, lo], at, [wide, high]) {
  const mpp = Math.max(wide / r.w, high / r.h), e = at[0] - (r.x + r.w / 2 - ((1 + sx) * W) / 2) * mpp, n = at[1] + (r.y + r.h / 2 - ((1 - sy) * H) / 2) * mpp; return [la + n / DEG, lo + e / (DEG * Math.cos(la * RAD)), 1 + (mpp * H) / (2 * TAN * EARTH_RADIUS_M)];
}

// The part of the sea the outlines can lie in, metres; the picture of the oil covers it.
const BOX = [-2600, -3400, 4300, 5200], WIDE = 640, HIGH = 768;
// The oil as in 2010: a lit rim, darker towards the middle, a glow around it, and the stain of everywhere it has been.
const FS = `${HEADER}
uniform vec2 uView, uMid, uAt; uniform float uPx, uMpp, uSure, uShow; uniform vec4 uBox; uniform sampler2D uOil; out vec4 o;
void main() {
  vec2 q = vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y) / uPx, m = uAt + vec2(q.x - uMid.x, uMid.y - q.y) * uMpp, uv = vec2((m.x - uBox.x) / (uBox.z - uBox.x), (uBox.w - m.y) / (uBox.w - uBox.y)); if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) discard;
  const vec3 IN = vec3(0.32, 0.10, 0.03), OUT = vec3(1.0, 0.54, 0.24);
  float a = textureLod(uOil, uv, 1.0).r, wide = textureLod(uOil, uv, 3.4).r, was = smoothstep(0.05, 0.13, textureLod(uOil, uv, 1.6).g), e = max(fwidth(a), 0.02), body = smoothstep(0.5 - e, 0.5 + e, a), rim = 1.0 - smoothstep(0.0, 1.5 * uPx * e, abs(a - 0.5) - e);
  float k = body * (0.50 + 0.26 * uSure); vec4 c = vec4(mix(OUT, IN, smoothstep(0.50, 0.95, wide)) * k, k); c += vec4(OUT * 1.25, 0.6) * rim * 0.55 * uSure; c += vec4(OUT * 0.30 * smoothstep(0.04, 0.5, wide) * (1.0 - body), 0.0); c += vec4(OUT * 0.13, 0.13) * was * (1.0 - c.a);
  o = c * uShow;
}`;

const trace = (g, ring, X) => { const P = ring.map(X), m = P.length, half = (i) => [(P[i][0] + P[(i + 1) % m][0]) / 2, (P[i][1] + P[(i + 1) % m][1]) / 2]; g.moveTo(...half(m - 1)); for (let i = 0; i < m; i++) g.quadraticCurveTo(P[i][0], P[i][1], ...half(i)); g.closePath(); };

export class North {
  constructor(gl, norse) {
    Object.assign(this, { gl, n: norse, drawn: "" }); this.sea = program(gl, QUAD_VS, FS); this.empty = gl.createVertexArray(); this.sheet = Object.assign(document.createElement("canvas"), { width: WIDE, height: HIGH }); this.g = this.sheet.getContext("2d"); this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.hours = [...new Set(Object.values(norse.slicks).flatMap((l) => l.map((s) => s.h)))].sort((a, b) => a - b);
    const X = (p) => [((p[0] - BOX[0]) / (BOX[2] - BOX[0])) * WIDE, ((BOX[3] - p[1]) / (BOX[3] - BOX[1])) * HIGH];
    this.shapes = new Map(Object.values(norse.slicks).flat().map((s) => { const p = new Path2D(); for (const r of s.rings) trace(p, r, X); return [s, p]; })); this.px = [WIDE / (BOX[2] - BOX[0]), HIGH / (BOX[3] - BOX[1])];
    this.reach = new Map(Object.values(norse.slicks).flat().map((s) => [s, s.rings.flat().reduce(([a, b], p) => [Math.min(a, p[0] - s.mid[0]), Math.max(b, p[0] - s.mid[0])], [0, 0])]));      // how far it goes to the west and the east of its middle
  }
  // How a patch lies at an hour: between two pictures one outline goes over into the next, both carried along; where nobody looked for hours only
  // the last one stands. Returns [[outline, how much of it, moved by], ...], its middle, and how blind one is.
  state(list, h) {
    const now = seenBy(list, h); if (!now) return null; const next = list[list.indexOf(now) + 1], gap = next && next.h - now.h > 1, f = next ? clamp((h - now.h) / (next.h - now.h), 0, 1) : 0, blind = gap ? clamp((h - now.h) / 0.25, 0, 1) * clamp((next.h - h) / 0.1, 0, 1) : 0; if (gap || !next) return { mid: now.mid, blind, all: [[now, 1, [0, 0]]] };
    const mid = mix(now.mid, next.mid, f), by = (q) => [mid[0] - q.mid[0], mid[1] - q.mid[1]]; return { mid, blind, all: [[now, 1 - ease((f - 0.58) / 0.16), by(now)], [next, ease((f - 0.26) / 0.16), by(next)]] };      // in between both stand, as one: two half outlines would be two rims
  }
  // The oil as a picture for the card: red where it is, green where it was seen before. others: how much of the three that no model was asked about.
  _paint(h, others) {
    const key = `${h.toFixed(4)}|${others.toFixed(2)}`; if (key === this.drawn) return; this.drawn = key; const { g, gl } = this; g.globalCompositeOperation = "source-over"; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = "#000"; g.fillRect(0, 0, WIDE, HIGH); g.globalCompositeOperation = "lighter";
    for (const [o, list] of Object.entries(this.n.slicks)) {
      const s = this.state(list, h), k = o === "PO" ? 1 : others; if (!s || k < 0.01) continue; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = `rgb(0,${Math.round(40 * k)},0)`; for (const q of list) { if (q.h >= h) break; g.fill(this.shapes.get(q), "evenodd"); }
      for (const [q, a, by] of s.all) { g.setTransform(1, 0, 0, 1, by[0] * this.px[0], -by[1] * this.px[1]); g.fillStyle = `rgb(${Math.round(255 * a * k)},0,0)`; g.fill(this.shapes.get(q), "evenodd"); }
    }
    gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.sheet); gl.generateMipmap(gl.TEXTURE_2D);
  }
  // chart: chartOf; h: the hour; models: 0 to 1, how much of the two models is there, and then the other three patches are not.
  draw(px, chart, h, models = 0, show = 1) {
    if (show <= 0.01) return; const { gl } = this, { p, u } = this.sea; this._paint(h, 1 - models); const blind = this.state(this.n.slicks.PO, h)?.blind ?? 0; gl.useProgram(p); gl.bindVertexArray(this.empty); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(u.uOil, 0);
    gl.uniform2f(u.uView, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform2f(u.uMid, ...chart.mid); gl.uniform2f(u.uAt, ...chart.at); gl.uniform4f(u.uBox, ...BOX); for (const [k, v] of [["uPx", px], ["uMpp", chart.mpp], ["uSure", 1 - 0.75 * blind * (1 - models)], ["uShow", show]]) gl.uniform1f(u[k], v);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindVertexArray(null); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
  }
  // named: 0 to 1, the names of the four; far: 0 to 1, how far apart it all ended; r: the room.
  ink(ink, r, chart, h, models, { named = 0, far = 0, show = 1, t = 0 } = {}) {
    if (show <= 0.01) return; const g = ink._on(), { n } = this, small = r.w < 460, X = chart.to, size = small ? 12.5 : 14.5, now = this.state(n.slicks.PO, h); g.save(); g.setLineDash([]); g.lineJoin = g.lineCap = "round";
    for (const [o, list] of Object.entries(n.slicks)) {      // it runs in, as at the well of 2010: a point, and a ring that widens
      const rel = n.release[o], since = h - rel.h, s = this.state(list, h), k = show * (o === "PO" ? 1 : 1 - models); if (since < 0 || k < 0.02) continue; const p = X(rel.at), q = (t / 1.9) % 1; if (!s) { g.globalAlpha = 0.8 * (1 - q) * k; g.strokeStyle = "#fff"; g.lineWidth = 1.4; g.beginPath(); g.arc(...p, 4 + 15 * q, 0, TAU); g.stroke(); }
      if (!s) { g.globalAlpha = k; g.fillStyle = "#fff"; g.beginPath(); g.arc(...p, 3, 0, TAU); g.fill(); } if (named > 0) { g.globalAlpha = named * k * clamp(since * 8, 0, 1); const m = X(s?.mid ?? rel.at), go = s ? this.reach.get(s.all.reduce((a, b) => (b[1] > a[1] ? b : a))[0]) : [0, 0], off = (k) => 14 + Math.max(12, Math.abs(go[k]) / chart.mpp), left = m[0] + off(1) + ink.measure(NAMES[o], size) > innerWidth - 8; ink.text(NAMES[o], m[0] + (left ? -off(0) : off(1)), m[1], { size, color: "#dfe5e8", align: left ? "right" : "left" }); }
    }
    if (models > 0.01) { if (now) { const q = X(now.mid); g.globalAlpha = models; ink.text("the oil", q[0], q[1] + 420 / chart.mpp + 15, { size: size + 1.5, color: INK.found, align: "center" }); } for (const m of TWO) this._way(ink, X, m, h, models, small, size); }
    if (far > 0) this._apart(ink, X, h, far, small);
    const one = [1, 2, 5, 10].find((k) => (1000 * k) / chart.mpp > (small ? 60 : 90)); if (one) { const w = (1000 * one) / chart.mpp, x = r.x + r.w - (small ? 10 : 18), y = r.y + r.h - 16; g.globalAlpha = 0.8 * show; g.strokeStyle = "#dfe7ea"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x - w, y - 5); g.lineTo(x - w, y); g.lineTo(x, y); g.lineTo(x, y - 5); g.stroke(); ink.text(`${one} km`, x - w / 2, y - 11, { size, color: "#cfd8dc", align: "center" }); }
    g.restore();
  }
  // Every speck of a model leaves its way behind.
  _way(ink, X, m, h, k, small, size) {
    const g = ink._on(), w = this.n.tracks[m], a = along(w, h), last = Math.min(w.h.length - 1, a.i + 1), heads = w.specks[0].map((_, j) => X(mix(w.specks[a.i][j], w.specks[last][j], a.x))); g.strokeStyle = g.fillStyle = INK.computed; g.lineWidth = 1.2; g.globalAlpha = 0.42 * k; g.beginPath();
    for (let j = 0; j < heads.length; j++) { let was = X(w.specks[0][j]); g.moveTo(...was); for (let i = 1; i <= a.i; i++) { const q = X(w.specks[i][j]); g.quadraticCurveTo(was[0], was[1], (was[0] + q[0]) / 2, (was[1] + q[1]) / 2); was = q; } g.quadraticCurveTo(was[0], was[1], ...heads[j]); } g.stroke();
    g.globalAlpha = 0.95 * k; for (const q of heads) { g.beginPath(); g.arc(...q, 2.6, 0, TAU); g.fill(); }
    g.globalAlpha = k * clamp((h - 6.2) / 0.8, 0, 1); const low = Math.max(...heads.map((q) => q[1])), right = Math.max(...heads.map((q) => q[0])), left = Math.min(...heads.map((q) => q[0])), o = { size: size + 1.5, color: INK.computed }; if (m === "gnome") ink.text(TITLE[m][0], right + (small ? 6 : 12), small ? low + 16 : (low + Math.min(...heads.map((q) => q[1]))) / 2, { ...o, align: small ? "right" : "left" }); else ink.text(TITLE[m][0], (left + right) / 2, low + 20, { ...o, align: "center" });
  }
  // How far each ended from the oil, and how far the oil itself had come.
  _apart(ink, X, h, k, small) {
    const g = ink._on(), l = this.n.slicks.PO, oil = X(l.at(-1).mid), first = X(l[0].mid), sc = this.n.score.PO, say = (a, b, x, text, color, up) => { const e = ease(x), q = mix(a, b, e); if (e <= 0) return; g.globalAlpha = 0.9; g.strokeStyle = color; g.lineWidth = 1.3; g.setLineDash([2, 5]); g.beginPath(); g.moveTo(...a); g.lineTo(...q); g.stroke(); g.setLineDash([]); g.globalAlpha = clamp(3 * x - 2, 0, 1); ink.text(text, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + up, { size: small ? 14 : 19, color: "#fff", align: "center" }); };
    g.globalAlpha = clamp(4 * k, 0, 1); g.strokeStyle = "#fff"; g.lineWidth = 1.4; g.beginPath(); g.arc(...first, 5, 0, TAU); g.stroke(); if (!small) ink.text("where the radar first saw it", first[0], first[1] - 38, { size: 13, color: "#e6ebee", align: "center" });
    const km = (v) => `${v.toFixed(1)} km`; say(first, oil, clamp(3 * k, 0, 1), small ? "" : km(sc.moved), "#fff", -16); say(oil, X(along(this.n.tracks.gnome, h).at), clamp(3 * k - 0.8, 0, 1), km(sc.gnome.off), INK.computed, small ? -13 : -17); say(oil, X(along(this.n.tracks.openoil, h).at), clamp(3 * k - 1.6, 0, 1), km(sc.openoil.off), INK.computed, small ? 15 : 20); g.globalAlpha = 1;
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
