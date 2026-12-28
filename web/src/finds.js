// What became of the dye, told from the paths of its own specks and from nothing else. Six things can happen to a patch of
// water, and each is measured, not guessed: it stays, it goes round, it runs, it is drawn out, it parts, or it meets land.
// No page and no words here; quiet.js says them. How often each happens, and where the limits were set: docs/design/press-2026-12.md.
import { EARTH_RADIUS_M } from "./geo.js";

const R = EARTH_RADIUS_M / 1000, TURN = 2 * Math.PI;
const median = (a) => { if (!a.length) return NaN; const s = Float64Array.from(a).sort(), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// The limits. days: how long a story is.
export const LIMITS = { loops: 0.6, round: 60, whole: 2.4, run: 250, thread: 3, shore: 0.25, still: 60, apart: 2.5 };

// Follow a run of dye hour by hour. pos: rows of n unit vectors, one row per hour, 0 0 0 where a speck is gone (dye.js).
export class Watch {
  constructor(n, stride = 1) { Object.assign(this, { n, stride, h: 0, at: [] }); this.m = Math.floor(n / stride); this.path = new Float64Array(this.m); this.wound = new Float64Array(this.m); this.dir = new Array(this.m).fill(null); this.first = null; }
  // Take in the rows up to hour `done`. dry(i): a speck that began on land.
  take(pos, done) {
    const { n, m, stride } = this, at = (h, k) => { const j = 3 * (n * h + k * stride); return [pos[j], pos[j + 1], pos[j + 2]]; };
    if (!this.first && done >= 1) { this.wet = []; for (let k = 0; k < m; k++) { const p = at(0, k); if (dot(p, p) > 0.5) this.wet.push(k); } this.first = this._shape(pos, 0); this.at[0] = this._sum(pos, 0); }
    while (this.h < done) {
      const h = ++this.h;
      for (const k of this.wet) {
        const a = at(h - 1, k), b = at(h, k); if (dot(b, b) < 0.5 || dot(a, a) < 0.5) continue;
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d); this.path[k] += R * l; if (l * R < 0.05) continue;
        // How far its way has bent since the hour before, counted with its sign: the winding of a path that goes round adds up, that of a path that swings does not.
        const u = d.map((x) => x / l), was = this.dir[k]; if (was) this.wound[k] += Math.atan2(dot(b, cross(was, u)), dot(was, u)); this.dir[k] = u;
      }
      this.at[h] = this._sum(pos, h);
    }
    return this.at[Math.min(done, this.h)];
  }
  // Middle, length and width (four standard deviations, as patch() of dye.js) of the row h.
  _shape(pos, h) {
    const { n, m, stride } = this, p = [], c = [0, 0, 0];
    for (let k = 0; k < m; k++) { const j = 3 * (n * h + k * stride), q = [pos[j], pos[j + 1], pos[j + 2]]; if (dot(q, q) < 0.5) continue; p.push(q); for (let i = 0; i < 3; i++) c[i] += q[i]; }
    if (p.length < 3) return null; const l = Math.hypot(...c), o = c.map((x) => x / l), s = Math.hypot(o[0], o[2]) || 1e-9, e = [o[2] / s, 0, -o[0] / s], no = cross(o, e); let xx = 0, xy = 0, yy = 0;
    const xyz = p.map((q) => { const x = dot(q, e), y = dot(q, no); xx += x * x; xy += x * y; yy += y * y; return [x, y]; }), N = p.length; xx /= N; xy /= N; yy /= N; const hh = (xx + yy) / 2, dd = Math.hypot((xx - yy) / 2, xy), a = 0.5 * Math.atan2(2 * xy, xx - yy);
    return { n: N, mid: o, long: 4 * R * Math.sqrt(hh + dd), wide: 4 * R * Math.sqrt(Math.max(0, hh - dd)), apart: apart(xyz.map(([x, y]) => x * Math.cos(a) + y * Math.sin(a))) };
  }
  _sum(pos, h) {
    const s = this._shape(pos, h), wet = this.wet?.length || 0; if (!s || !wet) return { h, left: 0, ashore: 1 };
    const live = this.wet.filter((k) => { const j = 3 * (this.n * h + k * this.stride); return pos[j] || pos[j + 1] || pos[j + 2]; }), w = live.map((k) => this.wound[k] / TURN), turns = median(w);
    const o = this.first?.mid || s.mid, moved = R * Math.acos(Math.min(1, dot(o, s.mid)));
    return { h, left: s.n / wet, ashore: 1 - s.n / wet, mid: s.mid, long: s.long, wide: s.wide, grown: s.long / (this.first?.long || s.long), ...s.apart, turns, run: median(live.map((k) => this.path[k])), moved };
  }
}

// Has a line of specks come apart into two? The cut that leaves the two halves tightest; score: distance of their middles over
// their spread; gap: the empty stretch between them, km; share: of the smaller half.
export function apart(x) {
  const s = Float64Array.from(x).sort(), n = s.length; let sum = 0, sq = 0; for (const v of s) { sum += v; sq += v * v; } let a = 0, b = 0, best = null;
  for (let i = 1; i < n; i++) {
    a += s[i - 1]; b += s[i - 1] ** 2; if (i < 0.2 * n || i > 0.8 * n) continue; const m1 = a / i, m2 = (sum - a) / (n - i), v = (b - i * m1 * m1 + (sq - b) - (n - i) * m2 * m2) / n;
    if (!best || v < best.v) best = { v, i, d: m2 - m1 };
  }
  if (!best) return { score: 0, gap: 0, share: 0 }; const { v, i, d } = best; return { score: d / (2 * Math.sqrt(Math.max(v, 1e-18))), gap: R * (s[i] - s[i - 1]), share: Math.min(i, n - i) / n };
}

// The one thing worth saying about a patch by hour h: the first of these that is true.
export function findOf(x, L = LIMITS) {
  if (!x || x.long === undefined) return x?.ashore ? "shore" : null;
  if (x.ashore >= L.shore) return "shore";
  if (Math.abs(x.turns) >= L.loops && x.run >= L.round && x.moved < 0.7 * x.run && x.grown < L.whole) return "ring";       // a wheel keeps its water together, and one can see it
  if (x.score >= L.apart) return "parted";
  if (x.moved >= L.run) return "river";
  if (x.grown >= L.thread) return "thread";
  if (x.moved < L.still && x.grown < 2.2) return "still";
  return "drift";
}
