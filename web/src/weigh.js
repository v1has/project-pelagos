// How much is that? Things everybody can picture, drawn at one scale beside what the page speaks of.
//   A week of plastic out of the rivers, weighed in Eiffel Towers: one bead is ten tonnes, and a tower is full when its beads weigh as much as its iron.
//   The oil of 2010 as one block, true to size, beside the same tower and a person.
// The tower: 330 m, its iron 7 300 tonnes (toureiffel.paris, key figures). The plastic: Meijer et al. 2021, a model, 0.8 to 2.7 million tonnes a year.
// The oil: 3.19 million barrels into the sea (US District Court, E.D. Louisiana, MDL 2179, January 2015), 0.158987 m3 each; nobody knows it exactly, the court says so itself.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export const TOWER = { high: 330, iron: 7300 }, BEAD = 10, YEAR = 1005984, RANGE = [0.8e6, 2.7e6], WEEKS = 365.25 / 7;
export const BURJ = 828, EVEREST = 8849, FLY = 11000, SHARE = YEAR / (365.25 * 86400) * 1000;      // metres; kilograms a second
export const week = (t = YEAR) => t / WEEKS, towers = (t) => t / TOWER.iron;
export const OIL = { barrels: 3.19e6, m3: 3.19e6 * 0.158987, pool: 2500 }; OIL.edge = Math.cbrt(OIL.m3);

// Half the width of the tower at a height, metres: its four legs run together on the way up. And of the opening between them.
const LINE = [[0, 62.5], [20, 51], [57, 35.4], [57.1, 33], [85, 25], [115, 20], [115.1, 18], [150, 12.6], [200, 8.6], [250, 6.2], [276, 5.2], [276.1, 7.5], [282, 7.5], [282.1, 4], [300, 2.6], [301, 0.9], [330, 0.5]];
const between = (l, h) => { let i = 1; while (i < l.length - 1 && l[i][0] < h) i++; const [a, b] = [l[i - 1], l[i]]; return a[1] + ((b[1] - a[1]) * clamp(h - a[0], 0, b[0] - a[0])) / (b[0] - a[0] || 1); };
export const half = (h) => between(LINE, h);
export const open = (h) => (h < 40 ? 37 * Math.sqrt(Math.max(0, 1 - (h / 40) ** 2)) : h > 63 && h < 108 ? Math.max(0, between([[63, 16], [108, 6]], h)) : h > 122 && h < 168 ? Math.max(0, between([[122, 7], [168, 0]], h)) : 0);
// So many places inside it, evenly spread, the lowest first, [x, height] in metres.
export function places(n) {
  const at = (d) => { const out = []; let odd = 0; for (let h = d / 2; h < 296; h += d * 0.866) { const w = half(h) - d * 0.42, o = open(h) ? open(h) + d * 0.42 : -1; odd ^= 1; for (let x = -Math.floor(w / d) * d - (odd ? d / 2 : 0); x <= w; x += d) if (x >= -w && Math.abs(x) > o) out.push([x, h]); } return out; };
  let a = 1, b = 12; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (at(m).length >= n) a = m; else b = m; } return { d: a, at: at(a).slice(0, n) };
}
function outline(g, X, Y, u) {
  const side = (s) => { for (const [h, w] of s > 0 ? LINE : [...LINE].reverse()) g.lineTo(X + s * w * u, Y - h * u); };
  g.beginPath(); g.moveTo(X - 62.5 * u, Y); side(1); side(-1); g.closePath(); g.stroke();
  g.beginPath(); for (let i = 0; i <= 24; i++) { const a = (Math.PI * i) / 24; g.lineTo(X - 37 * u * Math.cos(a), Y - 40 * u * Math.sin(a)); } g.stroke();
  for (const [lo, hi] of [[63, 108], [122, 168]]) { g.beginPath(); g.moveTo(X - open(lo + 0.1) * u, Y - lo * u); g.lineTo(X - open(hi - 0.1) * u, Y - hi * u); g.lineTo(X + open(hi - 0.1) * u, Y - hi * u); g.lineTo(X + open(lo + 0.1) * u, Y - lo * u); g.closePath(); g.stroke(); }
  g.beginPath(); for (const h of [57, 115, 276]) { g.moveTo(X - half(h) * u, Y - h * u); g.lineTo(X + half(h) * u, Y - h * u); } g.stroke();
}
// Somebody, 1.7 m tall at the same scale. That is hardly a pixel, so an arrow of words says where.
function you(ink, x, y, u) { const g = ink._on(), h = Math.max(2, 1.7 * u); g.fillStyle = "#f2559b"; g.fillRect(x - 1, y - h, 2, h); g.strokeStyle = "rgba(242,85,155,0.8)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y - h - 4); g.lineTo(x, y - h - 20); g.stroke(); ink.text("you", x, y - h - 29, { size: 14, color: "#f2559b", align: "center" }); }

// The picture of the week in a room {x, y, w, h}. day: 0 to 7, how much of it has gone by. show: 0 to 1.
export class Week {
  constructor() { const n = Math.round(TOWER.iron / BEAD); this.one = places(n); this.n = Math.round(week() / BEAD); this.per = n; this.many = Math.ceil(this.n / n); }
  draw(ink, r, day, show = 1) {
    const g = ink._on(), { many, per } = this, gap = 34, wide = many * 125 + (many - 1) * gap, u = Math.min((r.w - 60) / wide, (r.h - 96) / TOWER.high), Y = r.y + r.h - 46, x0 = r.x + (r.w - wide * u) / 2, X = (k) => x0 + (62.5 + k * (125 + gap)) * u, rad = Math.max(1.1, this.one.d * u * 0.43), sent = (day / 7) * this.n;
    g.save(); g.setLineDash([]); g.globalAlpha = show; g.strokeStyle = "rgba(223,229,232,0.35)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x0 - 24, Y + 0.5); g.lineTo(x0 + wide * u + 24, Y + 0.5); g.stroke();
    g.strokeStyle = "rgba(223,229,232,0.62)"; g.lineWidth = 1.2; for (let k = 0; k < many; k++) outline(g, X(k), Y, u);
    g.fillStyle = "#fff"; g.beginPath(); for (let i = 0; i < Math.min(this.n, Math.floor(sent)); i++) { const k = Math.floor(i / per), [x, h] = this.one.at[i % per] ?? [0, 0], px = X(k) + x * u, py = Y - h * u; g.moveTo(px + rad, py); g.arc(px, py, rad, 0, 7); } g.fill();
    // Those on their way: they come in from above, one after the other, and slow down to where they will lie.
    const late = 90; g.fillStyle = "rgba(255,255,255,0.8)"; g.beginPath(); for (let i = Math.floor(sent); i < Math.min(this.n, sent + late) && day > 0; i++) { const q = 1 - (i - sent) / late, k = Math.floor(i / per), [x, h] = this.one.at[i % per], lot = ((i * 0.618034) % 1) - 0.5, px = X(k) + (x + lot * 46 * (1 - q)) * u, py = r.y - 20 + (Y - h * u - r.y + 20) * q * q; g.moveTo(px + rad, py); g.arc(px, py, rad, 0, 7); } if (day < 7) g.fill();
    g.globalAlpha = show; ink.text("330 m", X(0) + 14 * u, Y - 316 * u, { size: 14, color: "#aeb8bd" }); you(ink, X(0) + (62.5 + gap / 2) * u, Y, u); g.globalAlpha = show; ink.text(`day ${Math.min(7, Math.floor(day) + 1)}`, x0 + (wide * u) / 2, Y + 24, { size: 16, color: "#fff", align: "center" }); g.restore();
  }
}
// One whole tower, white, with its arch and its windows left open.
function solid(g, X, Y, u) {
  g.beginPath(); SIDE.forEach(([a, h], i) => (i ? g.lineTo(X + a * u, Y - h * u) : g.moveTo(X + a * u, Y - h * u))); g.closePath(); for (let i = 0; i <= 16; i++) { const a = (Math.PI * i) / 16, p = [X - 37 * u * Math.cos(a), Y - 40 * u * Math.sin(a)]; if (i) g.lineTo(...p); else g.moveTo(...p); } g.closePath();
  for (const [lo, hi] of [[63, 108], [122, 168]]) { g.moveTo(X - open(lo + 0.1) * u, Y - lo * u); g.lineTo(X - open(hi - 0.1) * u, Y - hi * u); g.lineTo(X + open(hi - 0.1) * u, Y - hi * u); g.lineTo(X + open(lo + 0.1) * u, Y - lo * u); g.closePath(); } g.fill("evenodd");
  g.fillRect(X - 0.8, Y - TOWER.high * u, 1.6, 205 * u);      // the upper half would be too thin to see from afar
}
// The same towers one on top of the other, week after week for a year, while one steps back from them: past the highest building, the highest mountain and the airliners.
export const high = (weeks) => towers(week()) * weeks * TOWER.high;
const SIDE = [...LINE.map(([h, w]) => [w, h]), ...[...LINE].reverse().map(([h, w]) => [-w, h])], SPIRE = [[0, 58], [120, 46], [121, 38], [260, 33], [261, 27], [400, 21], [401, 16], [560, 11], [600, 5], [700, 3], [828, 0.6]], PEAK = [[-9600, 0], [-6900, 2300], [-5600, 2900], [-3900, 5200], [-2900, 5700], [-1300, 7900], [-500, 8300], [0, EVEREST], [700, 8000], [1500, 7300], [2500, 5900], [3600, 5400], [5400, 2900], [7100, 2100], [9700, 0]];
export class Stack {
  // x: 0 to 1, how much of the year has gone by.
  draw(ink, r, x, show = 1) {
    const g = ink._on(), weeks = Math.exp(Math.log(WEEKS) * x), top = high(weeks), room_ = r.h - 104, u = room_ / (top * (1.42 - 0.34 * x)), Y = r.y + r.h - 46, X = r.x + 0.36 * r.w, one = TOWER.high * u, seen = (px, a, b) => clamp((px - a) / (b - a), 0, 1);
    g.save(); g.setLineDash([]); g.globalAlpha = show; g.strokeStyle = "rgba(223,229,232,0.35)"; g.lineWidth = 1; g.beginPath(); g.moveTo(r.x + 20, Y + 0.5); g.lineTo(r.x + r.w - 20, Y + 0.5); g.stroke();
    // What it is held against. Each stands there from the start and grows small as one steps back.
    const shape = (list, at, color, fill) => { g.beginPath(); list.forEach(([a, b], i) => (i ? g.lineTo(at + a * u, Y - b * u) : g.moveTo(at + a * u, Y - b * u))); g.strokeStyle = color; g.fillStyle = fill; g.fill(); g.stroke(); }, right = r.x + r.w - 26, name = (text, px, y, a) => { g.globalAlpha = show * a; if (a > 0.02) ink.text(text, px, y, { size: 15, color: "#dfe5e8", align: "left" }); g.globalAlpha = show; };
    const e = seen(EVEREST * u, 2.4 * room_, 1.02 * room_) ; if (EVEREST * u < 2.4 * room_) { const at = X + Math.max(0.3 * r.w, 9700 * u + 24);      // clear of the stack
      g.globalAlpha = show * Math.min(1, e); shape(PEAK, at, "rgba(223,229,232,0.6)", "rgba(24,30,38,0.9)"); name("Mount Everest, 8.8 km", at + 12, Y - EVEREST * u - 14, Math.min(1, e)); }
    const b = seen(BURJ * u, 9, 34); if (b > 0) { const at = X + 0.2 * r.w; g.globalAlpha = show * b; shape([...SPIRE.map(([h, w]) => [w, h]), ...[...SPIRE].reverse().map(([h, w]) => [-w, h])], at, "rgba(223,229,232,0.7)", "rgba(24,30,38,0.9)"); name("the highest building, 828 m", at + 14, Y - BURJ * u - 2, b); }
    const f = seen(FLY * u, 1.2 * room_, 0.9 * room_); if (f > 0) { g.globalAlpha = 0.6 * show * f; g.strokeStyle = "#aeb8bd"; g.setLineDash([2, 6]); g.beginPath(); g.moveTo(X + 30, Y - FLY * u); g.lineTo(right, Y - FLY * u); g.stroke(); g.setLineDash([]); g.globalAlpha = show * f; if (f > 0.02) ink.text("airliners, 11 km", right, Y - FLY * u - 12, { size: 15, color: "#aeb8bd", align: "right" }); }
    // The stack. Near by they are towers, far away a white line that still shows where one ends and the next begins.
    g.globalAlpha = show; const n = towers(week()) * weeks; for (let k = 0; k < Math.ceil(n); k++) { const y0 = Y - k * one, part = Math.min(1, n - k); if (one > 9) { g.save(); g.beginPath(); g.rect(X - 80, y0 - one * part, 160, one * part); g.clip(); g.fillStyle = "#f2f5f0"; solid(g, X, y0, u); g.restore(); } else { const w = Math.max(1.8, 70 * u); g.fillStyle = k % 2 ? "#f2f5f0" : "#c3cbcd"; g.fillRect(X - w / 2, y0 - one * part, w, one * part + 0.3); } }
    ink.text(top < 9950 ? `${(top / 1000).toFixed(1)} km` : `${Math.round(top / 1000)} km`, X - Math.max(14, 40 * u), Y - top * u + 4, { size: 20, color: "#fff", align: "right" }); ink.text(x >= 1 ? "one year" : `week ${Math.max(1, Math.floor(weeks))}`, X, Y + 24, { size: 16, color: "#fff", align: "center" });
    if (1.7 * u > 0.35) you(ink, X - 100 * u - 16, Y, u); g.restore();
  }
}
// So many people as weigh what the rivers have brought since the page was opened, 70 kg each.
export const people = (seconds) => Math.floor((seconds * SHARE) / 70);
export function crowdOf(ink, r, n, show = 1) {
  const g = ink._on(); let s = 64; while (s > 7 && Math.floor((r.w - 60) / (0.62 * s)) * Math.floor((r.h - 90) / (1.35 * s)) < n * 1.15) s -= 1; const cols = Math.floor((r.w - 60) / (0.62 * s)), Y = r.y + r.h - 46; g.save(); g.setLineDash([]); g.fillStyle = "#f2f5f0";
  for (let i = 0; i < n; i++) { const x = r.x + 30 + ((i % cols) + 0.5) * 0.62 * s, y = Y - Math.floor(i / cols) * 1.35 * s; g.globalAlpha = show * (i === n - 1 ? 1 : 0.82); g.beginPath(); g.arc(x, y - 0.88 * s, 0.12 * s, 0, 7); g.fill(); g.beginPath(); g.roundRect(x - 0.17 * s, y - 0.73 * s, 0.34 * s, 0.4 * s, 0.1 * s); g.fill(); g.fillRect(x - 0.12 * s, y - 0.4 * s, 0.1 * s, 0.4 * s); g.fillRect(x + 0.02 * s, y - 0.4 * s, 0.1 * s, 0.4 * s); }
  g.globalAlpha = show; ink.text(`${n}`, r.x + 30, Y + 24, { size: 16, color: "#fff" }); g.restore();
}
// The oil as one block, in a little picture for beside the words. cv: a canvas; ink is not at hand there, so the letters are drawn plainly.
export function block(cv, font) {
  const g = cv.getContext("2d"), W = cv.width, H = cv.height, u = (H - 44) / TOWER.high, Y = H - 26, e = OIL.edge * u, X = 0.25 * W, B = 0.52 * W; g.clearRect(0, 0, W, H); g.save(); g.lineWidth = 2; g.strokeStyle = "rgba(223,229,232,0.35)"; g.beginPath(); g.moveTo(24, Y); g.lineTo(W - 24, Y); g.stroke(); g.strokeStyle = "rgba(223,229,232,0.75)"; g.lineWidth = 1.6; outline(g, X, Y, u);
  const dx = 0.42 * e, dy = 0.24 * e, face = (p, c) => { g.beginPath(); p.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.fillStyle = c; g.fill(); }; face([[B, Y], [B + e, Y], [B + e, Y - e], [B, Y - e]], "#d8902c"); face([[B, Y - e], [B + e, Y - e], [B + e + dx, Y - e - dy], [B + dx, Y - e - dy]], "#f0a83a"); face([[B + e, Y], [B + e + dx, Y - dy], [B + e + dx, Y - e - dy], [B + e, Y - e]], "#a86c1e");
  g.fillStyle = "#f2559b"; g.fillRect(B - 30, Y - 4, 3, 4); g.font = font; g.textAlign = "center"; g.fillText("you", B - 28, Y - 14); g.fillStyle = "#dfe5e8"; g.textAlign = "left"; g.fillText("330 m", X + 16, Y - 312 * u); g.fillText(`${Math.round(OIL.edge)} m`, B + e + dx + 12, Y - e / 2); g.restore();
}
