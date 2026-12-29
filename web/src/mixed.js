// Two blocks of the sea with small plastic in them (block.js draws the water). First the uppermost five metres, on a calm day and in the wind: how
// much of it a net at the surface catches (Kukulka 2012). Then the uppermost six hundred: what happens to a piece on which living things settle
// (Kooi 2017). Where a speck hangs follows from the two formulas, in web/data/shores/plastic.json; its place sideways, its sway and the height of
// the waves are drawing.
import { Blocks, room, wave, WIDE, DEPTH } from "./block.js";
import { INK } from "./event-draw.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), FIVE = 5, TAU = 2 * Math.PI;
export const PIECES = 700, FAR = 600, NET = 0.15, ALL = 5;      // specks in a block; metres: down to where the second picture goes, the net, the first picture

// How deep the piece with rank u (0 to 1) hangs, when the wind stirs with A (m2/s) and it rises with w (m/s): of all within ALL metres.
export function depthOf(u, A, w) { const L = A / w; if (L < 1e-4) return 0; return Math.min(ALL, -L * Math.log(1 - u * (1 - Math.exp(-ALL / L)))); }
// The share of them that a net at the surface takes.
export function caught(A, w) { const L = A / w; return L < 1e-4 ? 1 : (1 - Math.exp(-NET / L)) / (1 - Math.exp(-ALL / L)); }
// How deep the grown piece is on a day, metres.
export function sunk(deep, id, day) { const { days, sink } = deep, i = clamp(day / (days[1] - days[0]), 0, days.length - 1.001), a = Math.floor(i); return sink[id][a] + (sink[id][a + 1] - sink[id][a]) * (i - a); }

export class Mixed {
  constructor(gl, deep) {
    Object.assign(this, { gl, deep, blocks: new Blocks(gl), t: 0, fresh: true, amp: [0.006, 0.006], far: 0 }); this.blocks.color = [0.95, 0.96, 0.94]; const n = 2 * PIECES; this.at = new Float32Array(FIVE * n); this.lot = new Float32Array(4 * n);
    let s = 20120329; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647); for (let k = 0; k < 2; k++) for (let i = 0; i < PIECES; i++) this.lot.set([(i + rnd()) / PIECES, rnd(), rnd(), rnd()], 4 * (k * PIECES + i));
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.at.byteLength, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12); gl.bindVertexArray(null);
  }
  // winds: [left, right], m/s, out of deep.winds. day: null for the first picture, or the day of the second.
  step(dt, winds, day, now = false) {
    const r = (this.r = room()), { at, lot, deep } = this, head = r.w < 460 ? 22 : 50, grown = day !== null; this.t += dt; const t = this.t; this.blocks.place({ ...r, y: r.y + head, h: r.h - head - 30 }, t); now ||= this.fresh; this.fresh = false; Object.assign(this, { winds, day });
    for (let k = 0; k < 2; k++) {
      this.amp[k] += (0.006 + 0.0036 * (grown ? 1 : winds[k]) - this.amp[k]) * (now ? 1 : 1 - Math.exp(-1.1 * dt)); const amp = this.amp[k], A = deep.mix[deep.winds.indexOf(winds[k])], w = deep.rise.two, down = grown ? sunk(deep, k ? "one" : "ten", day) : 0;
      for (let i = k * PIECES; i < (k + 1) * PIECES; i++) {
        const j = FIVE * i, l = 4 * i, b = lot[l + 1], c = lot[l + 2], sway = t * (0.25 + 0.5 * c) + 9 * b, x = 0.47 * (2 * lot[l] - 1) + 0.012 * Math.sin(sway), z = 0.47 * WIDE * (2 * lot[l + 3] - 1) + 0.01 * Math.cos(0.8 * sway);
        // A piece in the wind does not stay at its depth: it goes up and down, and the picture as a whole stays the same.
        const u = Math.abs((((b + (A > 1e-3 ? 0.035 * t * (0.6 + c) : 0)) % 2) + 2) % 2 - 1), deepM = grown ? down * (0.86 + 0.28 * b) : depthOf(u, A, w), y = wave(x, z, amp, t) + 0.004 - (Math.min(1, deepM / (grown ? FAR : ALL)) * (DEPTH - 0.02 - amp)), inNet = !grown && deepM <= NET, light = grown || inNet ? 1 : 0.55, f = now ? 1 : 1 - Math.exp(-dt * (grown ? 5 : 2.4)), e = now ? 1 : 1 - Math.exp(-dt * 3);
        at[j] += (x - at[j]) * e; at[j + 1] += (y - at[j + 1]) * (Math.abs(at[j + 1] - y) < 0.05 ? (now ? 1 : 1 - Math.exp(-dt * 12)) : f); at[j + 2] += (z - at[j + 2]) * e; at[j + 3] += (light - at[j + 3]) * f; at[j + 4] = grown && !k ? 1.35 : 0.95;
      }
    }
  }
  draw(px) { const { gl } = this; this.blocks.backdrop(this.r ?? room(), px); if (!this.r) return; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.at); this.blocks.draw(px, this.amp, this.t, (k) => { gl.bindVertexArray(this.vao); gl.drawArrays(gl.POINTS, k * PIECES, PIECES); }); gl.bindVertexArray(null); }
  ink(ink, show = 1) {
    if (!this.r) return; const g = ink._on(), { r, blocks: B, deep, winds, day } = this, small = r.w < 460, size = small ? 12.5 : 15, big = small ? 19 : 32, grown = day !== null, Z = WIDE / 2; g.save(); g.setLineDash([]); g.globalAlpha = show;
    for (const k of [0, 1]) {
      const amp = this.amp[k], corner = (y) => B.project(k, [-0.5, y, -Z]), [x] = corner(0), top = Math.max(r.y + 6, corner(0.34)[1] - (small ? 8 : 20)); B.edges(g, k, amp, this.t);
      ink.text(grown ? (k ? "pieces of 1 mm" : "pieces of 1 cm") : winds[k] < 1 ? "no wind" : `wind of ${winds[k]} m/s`, x, top, { size: small ? 14 : 19, color: "#fff" });
      if (!grown) {      // the net: the uppermost 15 cm, drawn along the cut
        const n = Math.round(100 * caught(deep.mix[deep.winds.indexOf(winds[k])], deep.rise.two)), low = -(NET / ALL) * DEPTH; g.strokeStyle = INK.found; g.lineWidth = 1.6; g.beginPath(); for (const [a, b] of [[[-0.5, -Z], [-0.5, Z]], [[-0.5, Z], [0.5, Z]]]) for (let i = 0; i <= 18; i++) { const px = a[0] + ((b[0] - a[0]) * i) / 18, pz = a[1] + ((b[1] - a[1]) * i) / 18, p = B.project(k, [px, wave(px, pz, amp, this.t) + low, pz]); i || a[0] !== -0.5 || a[1] !== -Z ? g.lineTo(...p) : g.moveTo(...p); } g.stroke();
        const y1 = corner(0.16)[1], y2 = corner(-0.42 * DEPTH)[1]; for (const [v, t, y, dx] of [[n, "in the net", y1, 0], [100 - n, "beneath it", y2, small ? 6 : 12]]) if (v > 0) { const s = `${v}`; ink.text(s, x + dx, y, { size: big, color: "#fff" }); ink.text(t, x + dx + 5 + s.length * big * 0.56, y + big * 0.1, { size, color: "#e6ebee" }); }
      }
    }
    // How far down it goes, at the outer edge of the second block.
    const e = [0.5, WIDE / 2], a = B.project(1, [e[0], 0, e[1]]), b = B.project(1, [e[0], -DEPTH, e[1]]); g.strokeStyle = "rgba(255,255,255,0.7)"; g.lineWidth = 1; for (const [p, t] of [[a, "0"], [b, grown ? `${FAR} m` : `${ALL} m`]]) { g.beginPath(); g.moveTo(...p); g.lineTo(p[0] + 7, p[1]); g.stroke(); ink.text(t, p[0] - 7, p[1] + (p === a ? 12 : -9), { size, color: "#cfd8dc", align: "right" }); } g.restore();
  }
  dispose() { const { gl } = this; gl.deleteBuffer(this.buf); gl.deleteVertexArray(this.vao); this.blocks.dispose(); }
}
