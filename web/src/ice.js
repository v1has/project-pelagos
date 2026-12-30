// How much is that? The land ice of one year as one block on Manhattan, at one scale.
// The ice: Greenland loses 264 and Antarctica 135 billion tonnes a year, the mean of 2002 to 2025 (NASA, GRACE and GRACE-FO). Other counts: 352 (2002 to
// 2025, 251 and 101) and 466 (the 2010s, IMBIE, 264 and 202). Solid ice, 917 kilograms a cubic metre. The tower: One World Trade Center, 541.3 m (CTBUH).
import { AREA, BOX, ISLAND, SHORES } from "./manhattan.js";
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), D = Math.PI / 180;

export const LOST = [264, 135], OTHER = [352, 466], TALLEST = { m: 541.3, at: [40.713, -74.0132] };
export const thick = (gt) => gt / 0.917 / AREA, YEARLY = thick(LOST[0] + LOST[1]), COVERED = (365.25 * TALLEST.m) / 1000 / YEARLY;      // kilometres; days

const pairs = (a) => { const out = []; for (let i = 0; i < a.length; i += 2) out.push([a[i] / 100, a[i + 1] / 100]); return out; }, isle = pairs(ISLAND), shores = SHORES.map(pairs), corners = [[BOX[0], BOX[1]], [BOX[2], BOX[1]], [BOX[2], BOX[3]], [BOX[0], BOX[3]]].map((p) => p.map((v) => v / 100));
const LEFT = isle.reduce((s, p, i) => { const q = isle[(i + 1) % isle.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) > 0 ? 1 : -1;      // which way round it is drawn
const tower = [(TALLEST.at[1] + 73.968) * 111.195 * Math.cos(40.785 * D), (TALLEST.at[0] - 40.785) * 111.195];

// It is seen from above first, as a map, and the eye comes down to its side in DOWN seconds: starting gently, and slower and slower at the end. Meanwhile it
// turns a little about the middle of the island, anticlockwise from above: degrees at first, degrees a second. The angles of the eye are above the ground.
const MID = [0.26, 0.4], ROUND = 13.6, HALF = 10.7, FROM = -24.5, PACE = 1.5, ABOVE = 80, ASIDE = 20, DOWN = 13;
export const SETTLED = 11, eye = (t) => { const x = clamp(t / DOWN, 0, 1); return ASIDE + (ABOVE - ASIDE) * (1 - x) ** 3 * (1 + 3 * x); };
// The block in a room {x, y, w, h}. x: 0 to 1, how much of the year has gone by. t: seconds, for the turn of it.
export function slab(ink, r, x, t = 0, show = 1) {
  const g = ink._on(), P = eye(t) * D, a = (FROM + PACE * t) * D, ca = Math.cos(a), sa = Math.sin(a), up = Math.cos(P), sp = Math.sin(P), high = YEARLY * x;
  const u = Math.min((r.w - 60) / (2 * ROUND), (0.52 * r.w - 96) / HALF, (r.h - 70) / (YEARLY * up + (ROUND + HALF + 2.9 * sp) * sp)), cx = r.x + 0.48 * r.w, cy = r.y + r.h - 40 - ROUND * sp * u, at = ([e, n], z = 0) => { e -= MID[0]; n -= MID[1]; return [cx + u * (e * ca - n * sa), cy - u * ((e * sa + n * ca) * sp + z * up)]; };
  const trace = (list, z = 0) => { g.beginPath(); list.forEach((p, i) => (i ? g.lineTo(...at(p, z)) : g.moveTo(...at(p, z)))); g.closePath(); };
  g.save(); g.setLineDash([]); g.lineJoin = "round"; g.globalAlpha = show;
  trace(corners); g.fillStyle = "#0a2f3b"; g.fill(); for (const s of shores) { trace(s); g.fillStyle = "#262d33"; g.fill(); g.strokeStyle = "rgba(223,229,232,0.28)"; g.lineWidth = 1; g.stroke(); }
  trace(isle); g.fillStyle = "#3a434a"; g.fill(); g.strokeStyle = "rgba(255,255,255,0.75)"; g.stroke();
  // The tallest tower, true to scale: under the ice within the first month.
  const foot = at(tower), top = at(tower, TALLEST.m / 1000), bare = clamp(1.6 - high / (TALLEST.m / 1000), 0, 1); g.fillStyle = "#fff"; g.fillRect(foot[0] - 1.2, top[1], 2.4, foot[1] - top[1]);
  if (high > 0) {
    const walls = isle.map((p, i) => { const q = isle[(i + 1) % isle.length], n = [LEFT * (q[1] - p[1]), LEFT * (p[0] - q[0])], l = Math.hypot(...n) || 1, away = (n[0] * sa + n[1] * ca) / l; return { p, q, away, side: (n[0] * ca - n[1] * sa) / l, far: (p[0] + q[0]) * sa + (p[1] + q[1]) * ca }; }).filter((w) => w.away < 0).sort((v, w) => w.far - v.far);
    for (const { p, q, side } of walls) {
      const [a0, a1, b1, b0] = [at(p), at(q), at(q, high), at(p, high)], k = 0.66 - 0.24 * side, c = (f) => `rgb(${Math.round(150 * k * f + 18)},${Math.round(212 * k * f + 26)},${Math.round(236 * k * f + 30)})`, f = g.createLinearGradient(0, b0[1], 0, a0[1]); f.addColorStop(0, c(1.12)); f.addColorStop(1, c(0.62));
      g.fillStyle = g.strokeStyle = f; g.lineWidth = 0.8; g.beginPath(); g.moveTo(...a0); g.lineTo(...a1); g.lineTo(...b1); g.lineTo(...b0); g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = "rgba(255,255,255,0.20)"; g.beginPath(); for (let m = 1; m < 12 && (YEARLY * m) / 12 < high; m++) { g.moveTo(...at(p, (YEARLY * m) / 12)); g.lineTo(...at(q, (YEARLY * m) / 12)); } g.stroke();      // a line for every month
    }
    trace(isle, high); g.fillStyle = "#e3f1f5"; g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 1; g.stroke();
    // The ruler stands at the right-hand edge. Its foot is the mean of the shore there, or it would jump from corner to corner as the block turns.
    const shore = isle.map((p) => at(p)), edge = Math.max(...shore.map((p) => p[0])), near = shore.reduce((s, p) => { const w = Math.exp((p[0] - edge) / (0.7 * u)); return [s[0] + w, s[1] + w * p[1]]; }, [0, 0]), lo = [edge, near[1] / near[0]], hi = [edge, lo[1] - u * high * up], ex = edge + 16; g.strokeStyle = "rgba(255,255,255,0.7)"; g.beginPath(); g.moveTo(ex - 5, lo[1]); g.lineTo(ex + 5, lo[1]); g.moveTo(ex, lo[1]); g.lineTo(ex, hi[1]); g.moveTo(ex - 5, hi[1]); g.lineTo(ex + 5, hi[1]); g.stroke(); ink.text(`${high.toFixed(1)} km`, ex + 12, hi[1] + 5, { size: 20, color: "#fff" });
  }
  if (bare > 0.02) { g.globalAlpha = show * bare; ink.text("the tallest tower, 541 m", top[0], top[1] - 16, { size: 15, color: "#fff", align: "center" }); }
  g.globalAlpha = show; ink.text(x >= 1 ? "one year" : `month ${Math.min(12, Math.floor(12 * x) + 1)}`, cx, r.y + r.h - 6, { size: 16, color: "#fff", align: "center" }); g.restore();
}
