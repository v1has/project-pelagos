// What is drawn beside something that drifts moves as evenly as it does: arrows, their names, and the line around a crowd.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), turn = (a, b) => ((((b - a + 540) % 360) + 360) % 360) - 180;
// A field of a film at a place and an hour, from the cells around it: along the way of something that drifts it changes without a step. NaN where nothing is near.
export function around(film, t, [lat, lon]) {
  const { grid: g, hours: h } = film, r = (lat - g.lat0) / g.dlat, c = ((((lon - g.lon0) % 360) + 360) % 360) / g.dlon, at = clamp(t, h[0], h.at(-1)); let k = 0; while (k < h.length - 2 && h[k + 1] <= at) k++; const l = Math.min(k + 1, h.length - 1), w = l === k ? 0 : (at - h[k]) / (h[l] - h[k]); let u = 0, v = 0, all = 0;
  for (const [i, a] of [[Math.floor(r), 1 - (r - Math.floor(r))], [Math.floor(r) + 1, r - Math.floor(r)]]) for (const [j, b] of [[Math.floor(c), 1 - (c - Math.floor(c))], [Math.floor(c) + 1, c - Math.floor(c)]]) {
    if (i < 0 || i >= g.nlat || j < 0 || !(a * b > 0)) continue; const q = i * g.nlon + (j < g.nlon ? j : Math.abs(g.nlon * g.dlon - 360) < 0.01 ? 0 : g.nlon - 1), x = film.u[k][q] * (1 - w) + film.u[l][q] * w, y = film.v[k][q] * (1 - w) + film.v[l][q] * w; if (!Number.isFinite(x + y)) continue; u += a * b * x; v += a * b * y; all += a * b;
  }
  return all > 0 ? [u / all, v / all] : [NaN, NaN];
}
// Numbers that follow others without a jerk: what is drawn beside something that moves. After a pause, or where nothing is to move, they are there at once.
export class Even {
  constructor(seconds = 0.35) { this.seconds = seconds; this.now = new Map(); }
  to(key, want, still = false) { const t = performance.now() / 1000, had = this.now.get(key), dt = had ? t - had.t : 9, k = still || dt > 0.4 ? 1 : 1 - Math.exp(-dt / this.seconds), at = had ? had.at.map((x, i) => x + (want[i] - x) * k) : [...want]; this.now.set(key, { t, at }); return at; }
}
// A closed line as n points, equally far apart, always the same way round.
export function evenly(line, n = 96) {
  const l0 = line[0][1], k = Math.cos((line[0][0] * Math.PI) / 180), p = line.map(([a, b]) => [turn(l0, b) * k, a]); if (Math.hypot(p[0][0] - p.at(-1)[0], p[0][1] - p.at(-1)[1]) > 1e-9) p.push(p[0]);
  let area = 0; const sum = [0]; for (let i = 1; i < p.length; i++) { area += p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1]; sum.push(sum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); }
  const out = []; for (let i = 0, j = 1; i < n; i++) { const d = (sum.at(-1) * i) / n; while (j < p.length - 1 && sum[j] < d) j++; const w = (d - sum[j - 1]) / (sum[j] - sum[j - 1] || 1); out.push([p[j - 1][1] + (p[j][1] - p[j - 1][1]) * w, l0 + (p[j - 1][0] + (p[j][0] - p[j - 1][0]) * w) / k]); } return area < 0 ? out.reverse() : out;
}
// The way from one such line into another: each point goes to its nearest partner, as far as all of them can. Returns what lies in between at w, 0 to 1.
export function between(a, b) {
  const n = a.length, k = Math.cos((a[0][0] * Math.PI) / 180), far = (s) => { let d = 0; for (let i = 0; i < n; i += 4) { const q = b[(i + s) % n]; d += (q[0] - a[i][0]) ** 2 + (k * turn(a[i][1], q[1])) ** 2; } return d; }; let best = 0, least = Infinity; for (let s = 0; s < n; s++) { const d = far(s); if (d < least) { least = d; best = s; } }
  return (w) => { const out = a.map((p, i) => { const q = b[(i + best) % n]; return [p[0] + (q[0] - p[0]) * w, p[1] + turn(p[1], q[1]) * w]; }); out.push(out[0]); return out; };
}
