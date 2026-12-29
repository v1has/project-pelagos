// What becomes of oil. Two pictures that the summer of 2010 leads to, and both come out of runs of models that others built and use:
// PyGNOME (NOAA) and OpenOil (Norway's weather service), run by branch research/oil-transport-investigation, packed by scripts/build_fate.py.
//
// Column: two blocks cut out of the sea (block.js draws them). Of 1 000 cubic metres every speck is one, and each stands where a model has it: in the air, on the water, mixed
// into it. The two stand side by side, as two answers. They are not the two ends of a range: nobody has shown that the truth lies between them.
// How many specks are where is the models' word, after 24, 48 and 72 hours, and drawn evenly in between. How deep a speck hangs and how high
// the waves go is drawing: the runs did not keep it, and the page says so.
//
// Tried: the North Sea on 10 June 2015, when oil was let out on purpose and a radar watched it for eight hours. Orange is what was seen,
// turquoise what the two models make of the wind and the currents of that day. The chart lies on the sea, and one looks across it. Both miss by more than the oil moved, and that is the point.
import { HEADER, QUAD_VS } from "./shaders.js";
import { program } from "./gl.js";
import { Blocks, wave, WIDE, DEPTH, SKY } from "./block.js";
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
// The sea from above, leaning back: uTip is by how much, uFar how far the eye is, uMid the point of the window one looks at. As Sight below.
const SEA_FS = `${HEADER}
uniform vec2 uView, uMid; uniform float uPx, uT, uFrom, uAbove, uTip, uFar, uTurn; out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 q = vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y) / uPx; vec3 night = vec3(0.016, 0.024, 0.039), c = night;
  if (uAbove > 0.5) {
    vec2 at = vec2(q.x - uMid.x, uMid.y - q.y); float under = cos(uTip) - at.y * sin(uTip) / uFar; if (under > 0.02) {
      float gy = at.y / under, f = 1.0 + gy * sin(uTip) / uFar; vec2 g = vec2(at.x * f, gy); g = vec2(cos(uTurn) * g.x + sin(uTurn) * g.y, -sin(uTurn) * g.x + cos(uTurn) * g.y);
      float w = noise(g / 130.0 + 0.03 * uT), v = noise(g / 41.0 - 0.05 * uT), a = 0.0; c = mix(vec3(0.008, 0.028, 0.046), vec3(0.014, 0.066, 0.090), 0.6 * w + 0.4 * v);
      for (int i = 0; i < 3; i++) { float n = float(i), k = 0.16 + 0.11 * n, t = 0.42 * n - 0.35; a += pow(0.5 + 0.5 * sin(k * (g.x * cos(t) + g.y * sin(t)) + 7.0 * w + 4.0 * v + (0.7 + 0.35 * n) * uT), 9.0) * noise(g / (23.0 - 6.0 * n) + 0.11 * uT + 9.0 * n); }
      c += vec3(0.05, 0.19, 0.21) * 0.30 * a / max(1.0, f * f); c = mix(c, vec3(0.030, 0.072, 0.094), 0.75 * smoothstep(1.15, 2.6, f));
    } else c = vec3(0.030, 0.072, 0.094);
    c = mix(c, night, 0.8 * smoothstep(0.0, 260.0, uFrom - q.x + 60.0));
  } else { vec2 d = (q - uMid) / vec2(0.62 * uFar, 0.5 * uFar); c += vec3(0.010, 0.034, 0.042) * exp(-2.2 * dot(d, d)); }      // the blocks stand in the dark, with a little light behind them
  o = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;
const HALF = 0.5, FIVE = 5;      // numbers for each speck: x, y, z, light, size

export class Column {
  constructor(gl) {
    this.gl = gl; this.sea = program(gl, QUAD_VS, SEA_FS); this.blocks = new Blocks(gl); this.empty = gl.createVertexArray(); const n = SPECKS * TWO.length; this.at = new Float32Array(FIVE * n); this.lot = new Float32Array(4 * n); this.rank = new Uint16Array(n);
    let s = 20150610; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
    for (let k = 0; k < TWO.length; k++) { const r = Array.from({ length: SPECKS }, (_, i) => i); for (let i = SPECKS - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } for (let i = 0; i < SPECKS; i++) { this.rank[k * SPECKS + i] = r[i]; this.lot.set([(i + rnd()) / SPECKS, rnd(), rnd(), rnd()], 4 * (k * SPECKS + i)); } }
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.at.byteLength, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12); gl.bindVertexArray(null);
    this.t = 0; this.amp = 0.006; this.fresh = true;
  }
  // The room the picture has: beside the words, or above them.
  room() { const W = innerWidth, H = innerHeight, phone = document.body.classList.contains("phone"), wide = W > H; return phone && !wide ? { x: 8, w: W - 16, y: 111, h: Math.max(230, H - 443), up: true } : phone ? { x: 0.5 * W, w: 0.49 * W, y: 40, h: H - 100 } : { x: Math.max(400, 0.33 * W), w: W - Math.max(400, 0.33 * W) - 28, y: 64, h: H - 176 }; }
  // parts: one { air, top, deep, water, lost } for each model. now: without a way there.
  step(dt, parts, wind, now = false) {
    const r = (this.r = this.room()); this.t += dt; this.amp += (0.006 + 0.0036 * wind - this.amp) * (now ? 1 : 1 - Math.exp(-1.1 * dt)); const { at, lot, rank, t, amp } = this, head = r.w < 460 ? 22 : 50; this.blocks.place({ ...r, y: r.y + head, h: r.h - head }, t); now ||= this.fresh; this.fresh = false; this.parts = parts;
    for (let k = 0; k < TWO.length; k++) {
      const p = parts[k], thick = 0.006 + 0.03 * p.water;
      for (let i = k * SPECKS; i < (k + 1) * SPECKS; i++) {
        const j = FIVE * i, l = 4 * i, b = lot[l + 1], c = lot[l + 2], q = placeOf(rank[i], p), sway = t * (0.25 + 0.5 * c) + 9 * b, far = Math.sqrt(lot[l]), way = TAU * lot[l + 3]; let x = 0.44 * far * Math.cos(way), z = 0.43 * WIDE * far * Math.sin(way), y, light, size = 1;
        if (q === AIR) { const e = Math.pow(b, 1.25); x = x * (1 - 0.12 * e) + (0.02 + 0.035 * e) * Math.sin(0.7 * sway); z = z * (1 - 0.12 * e) + 0.03 * e * Math.cos(0.6 * sway); y = 0.05 + amp + (SKY - 0.05) * (0.9 + 0.1 * c) * e + 0.012 * Math.sin(1.3 * sway); light = 0.62 * (1 - 0.7 * e); size = 1.15 + 0.7 * e; }
        else if (q === DEEP) { x = clamp(1.08 * x + 0.03 * Math.sin(sway) * (0.4 + wind / 12), -0.475, 0.475); z = clamp(1.08 * z + 0.02 * Math.cos(0.8 * sway), -0.475 * WIDE, 0.475 * WIDE); y = -(0.06 + amp + (DEPTH - 0.11 - amp) * Math.pow(b, 1.7)) + 0.012 * Math.cos(sway * 1.2); light = 0.95 - 0.35 * b; size = 0.9; }
        else { x += 0.008 * Math.sin(sway); y = wave(x, z, amp, t) + thick * (b - 0.2); light = q === LOST ? 0 : 1; size = 1.12; }
        const f = now ? 1 : 1 - Math.exp(-dt * (0.7 + 1.5 * c)), g = q === TOP && Math.abs(at[j + 1] - y) < 0.07 ? 1 - Math.exp(-dt * 14) : f, e = now ? 1 : 1 - Math.exp(-dt * 3); at[j] += (x - at[j]) * e; at[j + 1] += (y - at[j + 1]) * g; at[j + 2] += (z - at[j + 2]) * e; at[j + 3] += (light - at[j + 3]) * f; at[j + 4] += (size - at[j + 4]) * f;
      }
    }
  }
  // sight: how the sea lies when it is seen from above; without it the blocks stand in the dark.
  draw(px, sight = null) {
    const { gl } = this, { p, u } = this.sea, r = this.r ?? this.room(); gl.useProgram(p); gl.bindVertexArray(this.empty); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.uniform2f(u.uView, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform2f(u.uMid, ...(sight?.mid ?? [r.x + r.w / 2, r.y + 0.6 * r.h]));
    for (const [k, v] of [["uPx", px], ["uT", this.t % 3600], ["uFrom", r.x > 100 ? r.x : -200], ["uAbove", sight ? 1 : 0], ["uTip", sight?.tip ?? 0], ["uFar", sight?.far ?? Math.max(r.w, 1.2 * r.h)], ["uTurn", sight?.turn ?? 0]]) gl.uniform1f(u[k], v); gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!sight && this.r) { gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.at); this.blocks.draw(px, this.amp, this.t, (k) => { gl.bindVertexArray(this.vao); gl.drawArrays(gl.POINTS, k * SPECKS, SPECKS); }); }
    gl.bindVertexArray(null); gl.enable(gl.DEPTH_TEST);
  }
  // Who says it, and how many of 100 parts are where.
  ink(ink, show = 1) {
    if (!this.r || !this.parts) return; const g = ink._on(), { r, blocks: B, amp } = this, small = r.w < 460, size = small ? 12.5 : 15, big = small ? 19 : 32; g.save(); g.setLineDash([]); g.globalAlpha = show;
    TWO.forEach((m, k) => {
      const p = this.parts[k], n = (v) => Math.round(100 * v), corner = (y) => B.project(k, [-HALF, y, -WIDE / 2]), x = corner(0)[0], over = Math.max(r.y + 6, corner(SKY)[1] - (small ? 14 : 62)); B.edges(g, k, amp, this.t); ink.text(TITLE[m][0], x, over, { size: small ? 15 : 19, color: INK.computed }); if (!small) ink.text(TITLE[m][1], x, over + 21, { size: 13, color: "#cfd8dc" });
      for (const [v, t, y, dx] of [[p.air, "in the air", corner(0.62 * SKY)[1], 0], [p.top, "afloat", corner(amp)[1] - (small ? 15 : 24), 0], [p.deep, "mixed in", corner(-0.42 * DEPTH)[1], small ? 6 : 12]]) if (n(v) > 0) { const s = `${n(v)}`; ink.text(s, x + dx, y, { size: big, color: "#fff" }); ink.text(t, x + dx + 5 + s.length * big * 0.56, y + big * 0.1, { size, color: "#e6ebee" }); }
    }); g.restore();
  }
  dispose() { const { gl } = this; gl.deleteBuffer(this.buf); this.blocks.dispose(); for (const v of [this.vao, this.empty]) gl.deleteVertexArray(v); gl.deleteProgram(this.sea.p); }
}

// ------------------------------------------------------------------ the North Sea, watched
export const FIRST_H = 4.8, LAST_H = 13.333;
// The last picture taken by an hour, and how long ago that was.
export function seenBy(list, h) { let s = null; for (const x of list) { if (x.h > h) break; s = x; } return s; }
export function along(track, h) { const { h: H, mid } = track; let i = 0; while (i < H.length - 2 && H[i + 1] < h) i++; const x = clamp((h - H[i]) / (H[i + 1] - H[i]), 0, 1); return { i, x, at: [0, 1].map((k) => mid[i][k] + (mid[i + 1][k] - mid[i][k]) * x) }; }
const mix = (a, b, x) => [a[0] + (b[0] - a[0]) * x, a[1] + (b[1] - a[1]) * x];

const TIP = 0.92;      // how far the chart leans back in the end
// A chart in kilometres that lies on the sea, and an eye that looks across it to the north. to([east, north]) in metres gives a point of the
// window and by how much smaller things are there; the sea itself is drawn with the same numbers (SEA_FS).
export function sightOf(r, wide, tip, t) {
  const span = wide < 1 ? 5200 + 4900 * wide : 10100 + 2300 * (wide - 1), a = TIP * tip, s = Math.min(r.w / span, r.h / (span * (0.78 - 0.2 * tip))), at = wide < 1 ? mix([400, 1100], [1000, 750], wide) : mix([1000, 750], [3300, 100], wide - 1), far = 1.7 * Math.max(r.h, 0.75 * r.w), turn = 0.05 * Math.sin(0.21 * t) * tip, mid = [r.x + r.w / 2, r.y - (r.up ? 24 : 0) + r.h * (0.5 + 0.04 * tip)], c = Math.cos(turn), q = Math.sin(turn);
  const to = ([e, u]) => { const x = (e - at[0]) * s, y = (u - at[1]) * s, X = c * x - q * y, Y = q * x + c * y, f = Math.max(0.25, 1 + (Y * Math.sin(a)) / far); return [mid[0] + X / f, mid[1] - (Y * Math.cos(a)) / f, f]; }; return { tip: a, far, turn, mid, s, at, to };
}

export class Tried {
  constructor(norse) { this.n = norse; }
  // h: the hour on the day; models: 0 to 1, how much of the two models is shown, with the hour they are at; sight: as above.
  ink(ink, r, h, models, hm, sight) {
    const g = ink._on(), { n } = this, near = r.w < 460, { s, to, at } = sight, X = (p) => to(p).slice(0, 2), size = near ? 12.5 : 14; g.save(); g.setLineDash([]); g.lineJoin = g.lineCap = "round";
    // A net of 2 km on the water, so that one sees how it lies.
    g.strokeStyle = "rgba(160,215,225,0.17)"; g.lineWidth = 1; g.beginPath(); const K = 2000, o = at.map((v) => K * Math.round(v / K)); for (let i = -5; i <= 5; i++) for (const [a, b] of [[[o[0] + i * K, o[1] - 5 * K], [o[0] + i * K, o[1] + 5 * K]], [[o[0] - 5 * K, o[1] + i * K], [o[0] + 5 * K, o[1] + i * K]]]) { g.moveTo(...X(a)); g.lineTo(...X(b)); } g.stroke();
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
    if (h > 5.6) { const p = X(seenBy(n.slicks.PO, h).mid); g.globalAlpha = 1; ink.text(models > 0 ? "the oil" : "", p[0] - (480 * s) / to(seenBy(n.slicks.PO, h).mid)[2] - 8, p[1], { size, color: INK.found, align: "right" }); }
    g.globalAlpha = 1; ink.text("each square is 2 km wide", r.x + r.w - 14, r.y + r.h - (near ? 4 : 14), { size, color: "#cfd8dc", align: "right" }); g.restore();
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
    if (this.part === "below") { const m = this.mine, { b, h } = at(this.beats, this.s), w = m ? m.wind : b.wind, o = m ? m.oil : b.oil; this.sea.step(dt, TWO.map((k) => partsAt(this.data.ageing.oils[o][k][w], m ? 72 : h)), w, core.still); } else { this.sea.t += dt; this.sea.r = this.sea.room(); const { b, x } = at(this.beats, this.s); this.sight = sightOf(this.sea.r, b.id === "models" ? 1 + ease(1.6 * x) : b.id === "watch" ? ease(2.2 * x) : 0, b.id === "pour" ? 0.15 + 0.85 * ease(1.3 * x) : 1, this.sea.t); }
    if (!this.over) { this[`_${this.part}`](); if (this.s >= this.long) { this.over = true; if (this.part === "below") this._yours(); this.quiet.world.ready(this.part === "below" ? 13 : 16, this.done, NEXT[this.part]); } }
  }
  _below() {
    const { b, h } = at(this.beats, this.s), { quiet } = this, [g, o] = TWO.map((k) => partsAt(this.data.ageing.oils[b.oil][k][b.wind], 72)), n = Math.floor(h), made = "Worked out by models, not measured. How deep the oil goes was not worked out: depth is drawn.";
    if (b.id === "cut") quiet.clock("Cut the sea open.", "A thousand cubic metres of light oil have just run out. Each speck is one of them.", [], "Water of 25 degrees. Not the spill of 2010, but oil of its kind.");
    else if (b.id === "calm") quiet.clock(`${n} hours, no wind`, "Some of it turns into vapour. The two blocks are two models. Both are used when real oil is loose.", [], made);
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
  draw(px) { this.sea.draw(px, this.part === "tried" ? this.sight : null); }
  ink(ink) {
    if (!this.solo) return; if (this.part === "below") { this.sea.ink(ink, ease(this.s / 1.5 - 0.2)); return; } const { b, x, h } = at(this.beats, this.s), run = b.id === "models", r = this.sea.r ?? this.sea.room();
    this.north.ink(ink, r, h, run ? ease(6 * x) : 0, h, this.sight);
  }
  close() { this.solo = false; this.sea.dispose(); }
}
