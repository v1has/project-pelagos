// The journey over land: from cities that lie at or under the sea, up to the highest plateau, and then a sea that can be set to any height.
//
// land: six cities, each with its own reason and its own picture. The story by itself goes to three of them (ROUTE): a ground that sinks, one that
// was stopped from sinking, one that shuts its gates. The others are lights on the Earth, and side roads at the end. The order is no ranking of danger: what holds the water back, and how much there is to lose, no height can say. roof: from the mouth of the Ganges up to
// Lhasa. level: a thought experiment on the whole planet, with the two marks nature itself has set or could set, and everything past them.
//
// What may be said, and why: docs/experiments/world-plan.md. Ground is spoken of in whole metres ("lies lower than"), never as
// "will flood". Every scene is a function of one number, its second, so it can be halted, entered anywhere and run again.
import { el } from "./ui.js";
import { button, setText, reading } from "./parts.js";
import { City } from "./city.js";
import { Lights } from "./veils.js";
import { fetchLimited } from "./chunk.js";
import { angleBetween, latLonToXyz, xyzToLatLon, EARTH_RADIUS_M } from "./geo.js";

const R_KM = EARTH_RADIUS_M / 1000, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), MINE = "#f2559b", MAGENTA = [0.95, 0.33, 0.61], ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, up = (s, a, b) => ease((s - a) / (b - a)), n0 = (x) => Math.round(x).toLocaleString("en-GB").replace(/,/g, "\u202f");

// ------------------------------------------------------------------ Venice: tides of 110 cm and more, for each year (ISPRA and the city of Venice)
export const TIDES = { from: 1924, town: [0, 0, 0, 1, 1, 0, 0, 0, 0, 2, 2, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 3, 0, 1, 3, 1, 0, 1, 0, 0, 1, 4, 2, 6, 1, 2, 5, 0, 1, 3, 3, 5, 4, 3, 3, 4, 2, 0, 2, 3, 1, 3, 10, 3, 6, 7, 1, 4, 1, 2, 3, 0, 0, 5, 1, 7, 4, 1, 1, 8, 8, 4, 5, 7, 5, 12, 0, 6, 1, 1, 0, 6, 16, 18, 1, 7, 5, 15, 8, 4, 1, 8, 28, 2, 0, 0, 0, 1, 0], gates: 2020, sea: [16, 10, 8, 18, 9, 7] };
const YEARS = TIDES.town.length, tideAt = (y) => { const i = Math.floor(y - TIDES.from), n = TIDES.town[i] || 0, f = (y - TIDES.from - i) * n; return n ? Math.exp(-3.2 * (f - Math.floor(f))) : 0; };
export const tides = (a, b, list = TIDES.town, from = TIDES.from) => list.slice(Math.max(0, a - from), Math.max(0, b - from)).reduce((x, y) => x + y, 0);

// ------------------------------------------------------------------ the cities
// keys: [second, {x, y (km from the middle), bearing, lean, far (km)}]. words: [second, title, text, small]. set(c, s): the picture at that second.
export const CITIES = [
  { id: "amsterdam", name: "Amsterdam", at: [52.355, 4.875], long: 31, from: [0.47, 0.5],
    keys: [[0, { x: 0, y: 1, bearing: 12, lean: 26, far: 30 }], [6, { x: 0, y: 1, bearing: 20, lean: 44, far: 21 }], [15, { x: -0.5, y: 0.5, bearing: 48, lean: 80, far: 11 }], [23, { x: 0, y: 0.5, bearing: 74, lean: 70, far: 14 }], [31, { x: 0, y: 0, bearing: 92, lean: 48, far: 22 }]],
    words: [[0, "Amsterdam.", "Every light is a street."], [6, "Up here is the sea.", "The sheet of water stands as high as the sea does. The streets are beneath it."], [15, "They live lower than the sea.", (c) => `${Math.round(100 * c.lower(0))} of every 100 patches of land in this picture lie lower than the sea.`], [23, "It is dry because people keep it dry.", "Dykes stand around it, and pumps lift the water out, day and night."]],
    set(c, s) { c.level = -9 + 9 * up(s, 6, 13); c.sheet = up(s, 6, 9); c.tall = 0.05 + 0.03 * up(s, 5, 14); c.floor = -6; c.dim = 1 - 0.25 * up(s, 8, 14); }, hold: ["take the dykes away", 0, (c) => `Blue would be under water: ${Math.round(100 * c.lower(0))} of 100 patches.`] },
  { id: "jakarta", name: "Jakarta", at: [-6.155, 106.825], long: 28, from: [0.5, 0.7],
    keys: [[0, { x: 0, y: 0, bearing: 0, lean: 18, far: 31 }], [4.5, { x: -2, y: 3.6, bearing: -14, lean: 58, far: 15 }], [15.5, { x: -3.6, y: 4.6, bearing: -34, lean: 66, far: 10 }], [23.5, { x: -1, y: 2, bearing: -24, lean: 46, far: 19 }], [30.5, { x: 0, y: 0, bearing: -10, lean: 40, far: 25 }]],
    words: [[0, "Jakarta.", "Here the land goes to meet the sea."], [4.5, "The ground is sinking.", "In the worst places by as much as four metres within about four decades."], [11.3, "The sea comes up by millimetres a year.", "This ground sinks by about three and a half centimetres, on average, mostly because water is pumped out from under it."], [21.5, "So a wall was built.", (c) => `Some 20 kilometres of it since 2014. Blue: ground lower than two metres above the sea, ${Math.round(100 * c.lower(2))} of 100 patches here.`]],
    set(c, s) { c.level = 2; c.mark = up(s, 20.5, 23.5); c.tall = 0.05; c.floor = -2; },
    ink(ink, c, s) { post(ink, c, [-6.1125, 106.795], up(s, 5, 6.5) * (1 - up(s, 20.5, 22)), (g, x, y, k) => { const m = 34, fall = 4 * up(s, 6.5, 12.5); person(g, x + 26, y, 1.7 * m, k); line(g, x, y, x, y - 4.6 * m); for (let i = 0; i <= 4; i++) { line(g, x - 5, y - i * m, x, y - i * m); label(ink, `${i} m`, x - 9, y - i * m, "right"); } const top = y - fall * m; g.strokeStyle = "#fff"; g.setLineDash([5, 4]); line(g, x - 2, top, x + 62, top); g.setLineDash([]); if (fall > 0.3) label(ink, "the ground was here", x + 68, top, "left"); label(ink, "the ground today", x + 68, y - 2, "left"); g.lineWidth = 2; line(g, x - 26, y, x + 62, y); }); } },
  { id: "shanghai", name: "Shanghai", at: [31.225, 121.49], long: 22.6, from: [0.5, 0.52],
    keys: [[0, { x: 0, y: 0, bearing: 24, lean: 10, far: 34 }], [4, { x: -1.5, y: 0, bearing: 30, lean: 34, far: 24 }], [15.2, { x: -2.5, y: 0.6, bearing: 66, lean: 70, far: 14 }], [26.5, { x: 0, y: 0, bearing: 96, lean: 40, far: 26 }]],
    words: [[0, "Shanghai.", "It sank too, and earlier."], [4, "A bowl under the old city.", "By 1965 the middle had gone down by as much as 2.6 metres, for the same reason: wells. Blue: ground lower than two metres above the sea."], [15.2, "Then it almost stopped.", "Fewer wells, and water was put back into the ground. In 1965 it sank by 38 millimetres a year, since then by 7 or less."]],
    set(c, s) { c.level = 2; c.mark = 0.9 * up(s, 4, 8); c.tall = 0.04 + 0.08 * up(s, 4, 12); c.floor = 0; } },
  { id: "venice", name: "Venice", at: [45.437, 12.335], long: 27, from: [0.49, 0.5],
    keys: [[0, { x: 0, y: 0.2, bearing: -8, lean: 14, far: 14 }], [4.5, { x: 0, y: 0, bearing: -22, lean: 56, far: 7.4 }], [15.5, { x: 0.4, y: -0.3, bearing: 28, lean: 60, far: 6.4 }], [27, { x: 0.6, y: -0.6, bearing: 48, lean: 46, far: 10 }]],
    words: [[0, "Venice.", "High tide has always come into the streets here. Now and then."], [4.5, null, null], [16, null, null, "", 8.6], [23, "Now it stays outside.", "Since 2020 gates rise from the bottom of the lagoon when the sea does. They have to be shut more and more often.", "Tides of 110 cm and more, measured. ISPRA and the city of Venice."]],
    set(c, s) { const y = this.year(s); c.glow = s < 4.5 ? 0 : y < TIDES.gates ? tideAt(y) : 0; c.tall = 0.05; c.floor = -1; c.mark = 0; c.level = 1; }, year: (s) => TIDES.from + (s < 16.5 ? 96 * clamp((s - 5) / 11, 0, 1) ** 0.92 : 96 + 6 * clamp((s - 16.8) / 5, 0, 1)),
    say(s) { if (s < 4.5 || s >= 23) return null; const y = this.year(s), Y = Math.min(2025, Math.floor(y)); return Y < TIDES.gates ? [`${Y}`, "Each flash is a tide that came into the town.", `${tides(TIDES.from, Y + 1)} since ${TIDES.from}.`] : [`${Y}`, `Since 2020: ${tides(2020, Y + 1, TIDES.sea, 2020)} such tides out at sea, ${tides(2020, Y + 1)} in the town.`, "Rings: tides at sea, kept out."]; },
    ink(ink, c, s, W, H) { if (s < 4.5) return; bars(ink, this.year(s), W, H, up(s, 4.5, 6)); } },
  { id: "mumbai", name: "Mumbai", at: [18.985, 72.845], long: 27, from: [0.45, 0.4],
    keys: [[0, { x: -0.5, y: 0, bearing: 0, lean: 12, far: 30 }], [7, { x: -1.4, y: -2, bearing: 10, lean: 24, far: 24 }], [18, { x: -1.6, y: -1.2, bearing: -40, lean: 62, far: 14 }], [27, { x: 0, y: 0, bearing: -58, lean: 46, far: 25 }]],
    words: [[0, "Mumbai.", "One city on one long piece of land."], [7, "It was seven islands.", "Between them the tide came in. From 1784 on, dams and rubble joined them, within some sixty years."], [17, "The ground remembers.", "Blue: ground lower than four metres above the sea. Much of it lies where water once was."]],
    set(c, s) { c.level = 4; c.mark = up(s, 8, 12) * (1 - 0.55 * up(s, 22, 26)); c.tall = 0.03; c.floor = 0; } },
  { id: "new-york", name: "New York", at: [40.715, -73.985], long: 27, from: [0.45, 0.55],
    keys: [[0, { x: 0, y: 0, bearing: 28, lean: 14, far: 32 }], [7, { x: -2.6, y: -1.6, bearing: 28, lean: 64, far: 10 }], [18, { x: -2.4, y: -0.6, bearing: 60, lean: 70, far: 10 }], [27, { x: 0, y: 0, bearing: 84, lean: 40, far: 27 }]],
    words: [[0, "New York.", "Somebody has been reading the sea here for a very long time."], [7, "1856 to today.", "At the tip of Manhattan the sea now stands half a metre higher than when the readings began."], [17, "Half a metre is a step, not a wave.", "But every storm now begins from the top of that step. How does that look from the pavement?"]],
    set(c, s) { c.level = 2; c.mark = 0.8 * up(s, 18, 21); c.tall = 0.02; c.floor = 0; }, street: true,
    ink(ink, c, s) { post(ink, c, [40.7006, -74.0142], up(s, 7, 8.5) * (1 - up(s, 16.5, 18)), (g, x, y, k) => { const m = 78, h = 0.49 * up(s, 8.5, 15); g.fillStyle = "rgba(90,175,255,0.35)"; g.fillRect(x, y - h * m, 78, h * m); g.strokeStyle = "#8fd0ff"; line(g, x, y - h * m, x + 78, y - h * m); g.strokeStyle = "#fff"; person(g, x + 40, y, 1.7 * m, k); g.lineWidth = 1.5; line(g, x, y, x, y - 2 * m); line(g, x - 14, y, x + 78, y); label(ink, `${Math.round(100 * h)} cm`, x + 84, y - h * m, "left"); label(ink, `${Math.round(1856 + 168 * up(s, 8.5, 15))}`, x - 8, y - 2 * m, "right"); }); } },
];

// The picture waits for its words: between one line and the next its clock goes no faster than the line can be read. rows: [second, title, text,
// small, seconds]; before: for how long the first of them stood already; after: how long the last still will. Returns how fast the clock may go.
export function tempo(rows, long, s, before = 2, after = 2.5) {
  const i = Math.max(0, rows.findLastIndex((r) => s >= r[0])), r = rows[i], last = i === rows.length - 1, has = (last ? long : rows[i + 1][0]) - r[0], need = (r[4] ?? (r[1] ? reading(r[1], r[2], r[3]) : 0)) - (i ? 0 : before) - (last ? after : 0); return need > has ? has / need : 1;
}

// Where the story goes by itself.
export const ROUTE = ["jakarta", "shanghai", "venice"].map((id) => CITIES.findIndex((c) => c.id === id));

// Small drawings at the height of a person, standing where they are true. Lines only: they are drawings, not measurements of that very spot.
const line = (g, a, b, c, d) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }, label = (ink, t, x, y, align) => ink.text(t, x, y, { size: 13.5, color: "#fff", align });
function person(g, x, y, h) { const r = 0.085 * h; g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y - h + r, r, 0, 7); g.fill(); g.save(); g.lineCap = g.lineJoin = "round"; g.strokeStyle = "#fff"; g.lineWidth = 0.12 * h; line(g, x, y - 0.74 * h, x, y - 0.47 * h); g.lineWidth = 0.065 * h; line(g, x, y - 0.47 * h, x - 0.07 * h, y - 0.03 * h); line(g, x, y - 0.47 * h, x + 0.07 * h, y - 0.03 * h); line(g, x - 0.05 * h, y - 0.74 * h, x - 0.13 * h, y - 0.45 * h); line(g, x + 0.05 * h, y - 0.74 * h, x + 0.13 * h, y - 0.45 * h); g.restore(); }
function post(ink, c, at, show, draw) {
  if (show < 0.02) return; const [x, y] = c.km(at), p = c.locate(x, y, c.stand(x, y)); if (!p) return; const g = ink._on(), lift = innerHeight * 0.1, px = clamp(p[0] + 30, 90, innerWidth - 230), py = clamp(p[1] - lift, 240, innerHeight - 170); g.save(); g.globalAlpha = show; g.setLineDash([]); g.lineCap = "round"; g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 1; line(g, p[0], p[1], px + 20, py + 4); g.beginPath(); g.arc(p[0], p[1], 4, 0, 7); g.fillStyle = "#fff"; g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 1.4; draw(g, px, py, 1); g.restore();
}
// The way from one place to the next, over the Earth: up until the globe is in view, along while it turns, and down. x: 0 to 1; low, end: heights at
// the two ends, top: in between, in radii of the Earth. Returns [latitude, longitude, height, how much of the way is behind].
const GROW = 2.4;      // seconds in which the houses rise; they begin while one still comes down
export function voyage([a, b], [c, d], low, end, top, x) {
  const go = ease((x - 0.1) / 0.72), up = ease(x / 0.42), down = ease((x - 0.52) / 0.48), h = Math.exp(Math.log(low) + (Math.log(top) - Math.log(low)) * up + (Math.log(end) - Math.log(top)) * down); return [a + (c - a) * go, b + (((((d - b + 540) % 360) + 360) % 360) - 180) * go, h, go];
}
// A hundred years of tides as a row of small strokes: one for each year, as long as there were tides that came in.
function bars(ink, year, W, H, show) {
  const g = ink._on(), phone = W < 821, x0 = phone ? 24 : Math.max(380, 0.36 * W), x1 = W - (phone ? 24 : 60), y = phone ? 0.5 * H : H - 118, w = (x1 - x0) / YEARS, k = phone ? 2.6 : 4.4; g.save(); g.globalAlpha = show; g.setLineDash([]); g.lineCap = "butt"; g.lineWidth = Math.max(1.5, 0.62 * w);
  for (let i = 0; i < YEARS; i++) { const Y = TIDES.from + i, x = x0 + (i + 0.5) * w; if (Y > year) { g.strokeStyle = "rgba(255,255,255,0.14)"; line(g, x, y, x, y - 1.5); continue; } const part = Math.floor(year) === Y ? year - Y : 1, n = TIDES.town[i] * part, age = year - Y; g.strokeStyle = age < 1.5 && Y < 2020 ? "#fff" : "rgba(160,212,255,0.85)"; line(g, x, y, x, y - Math.max(1.5, n * k)); if (Y >= TIDES.gates) { g.lineWidth = 1; g.strokeStyle = "rgba(255,255,255,0.8)"; const h = TIDES.sea[Y - TIDES.gates] * part * k; g.strokeRect(x - 0.34 * w, y - h, 0.68 * w, h); g.lineWidth = Math.max(1.5, 0.62 * w); } }
  for (const Y of phone ? [1924, 1970, 2020] : [1924, 1940, 1960, 1980, 2000, 2020]) ink.text(`${Y}`, x0 + (Y - TIDES.from + 0.5) * w, y + 14, { size: 12.5, color: "#cfd8dc", align: "center" }); g.restore();
}

// ------------------------------------------------------------------ up from the shore to the plateau
// [second, latitude, longitude, looking towards, lean, distance]
const WAY = [[0, 21.6, 90.2, -28, 48, 0.3], [7, 24.2, 87.8, -40, 60, 0.2], [13.8, 26.2, 86.4, 10, 70, 0.17], [20, 28.0, 86.9, 26, 68, 0.15], [28.5, 29.6, 90.6, 58, 62, 0.2], [35.5, 31.6, 89.0, 96, 46, 0.36]];
// The river, drawn through the cities on its banks; and the two heights that a grid of 25 km cannot show, as they were surveyed.
const GANGES = [[29.95, 78.17], [28.8, 78.2], [27.1, 79.9], [26.47, 80.37], [25.43, 81.88], [25.3, 83.02], [25.75, 84.2], [25.62, 85.15], [25.38, 86.47], [25.25, 87.0], [24.8, 87.92], [24.1, 88.9], [23.8, 89.75], [23.25, 90.6], [22.4, 90.85]], ALONG = [["Kanpur", 26.47, 80.37], ["Varanasi", 25.3, 83.02], ["Patna", 25.62, 85.15], ["Dhaka", 23.76, 90.4]], TOPS = [[19, 28.5, 27.988, 86.925, "8 849 m", "Everest"], [28.5, 99, 29.65, 91.13, "3 650 m", "Lhasa"]];
const smooth = (p) => p.flatMap((q, i) => { if (i === p.length - 1) return [q]; const a = p[Math.max(0, i - 1)], b = p[i + 1], c = p[Math.min(p.length - 1, i + 2)]; return [0, 0.25, 0.5, 0.75].map((t) => [0, 1].map((k) => 0.5 * (2 * q[k] + (b[k] - a[k]) * t + (2 * a[k] - 5 * q[k] + 4 * b[k] - c[k]) * t * t + (3 * q[k] - a[k] - 3 * b[k] + c[k]) * t * t * t))); }), RIVER = smooth(GANGES);
export const ROOF = [[0, "The mouth of the Ganges.", "More than a hundred million people live on the mud it has brought, hardly anywhere higher than a house."], [7, "Up the river.", "A thousand kilometres inland the plain is little more than a hundred metres high."], [13.8, "Then the Earth stands up.", "India pushes under Asia, by some centimetres a year."], [19, "The highest rock on Earth was sea floor.", "The top of Everest is limestone, with shells of sea animals in it, some 450 million years old."], [28.5, "Lhasa, 3 650 metres.", "No ice on Earth holds enough water to come anywhere near this place. So how much water would it take?"]];

// ------------------------------------------------------------------ the sea at any height
// [second, metres, latitude, longitude, distance as a share of the whole Earth]
const DOWN = 48;      // from here on the water sinks back
export const TIDE = [[0, 0, 12, 105, 0.8], [2, 0, 8, 108, 0.6], [7, -130, 4, 110, 0.5], [14, -130, 8, 112, 0.55], [18, 0, 30, 60, 0.8], [23, 70, 46, 12, 0.5], [29, 70, 30, 96, 0.6], [30.5, 70, 27, 92, 0.6], [37, 1000, 28, 90, 0.7], [43, 4500, 31, 88, 0.62], [DOWN, 4500, 32, 88, 0.55], [51.5, 0, 22, 84, 1], [52.5, 0, 18, 82, 1.1]];
// Through the places of a list without stopping at any of them: never past one, and never with a jerk (Fritsch and Carlson's monotone curve).
export function passing(keys, s) {
  let i = 1; while (i < keys.length - 1 && keys[i][0] < s) i++; const a = keys[i - 1], b = keys[i], h = b[0] - a[0], x = clamp((s - a[0]) / h, 0, 1), v = {}, slope = (j, k) => (keys[j][1][k] - keys[j - 1][1][k]) / (keys[j][0] - keys[j - 1][0]);
  const at = (j, k) => { if (j < 1 || j > keys.length - 2) return 0; const p = slope(j, k), q = slope(j + 1, k); if (!(p * q > 0)) return 0; const g = keys[j][0] - keys[j - 1][0], w = keys[j + 1][0] - keys[j][0]; return (3 * (g + w)) / ((2 * w + g) / p + (w + 2 * g) / q); };
  for (const k in b[1]) { const m = at(i - 1, k) * h, n = at(i, k) * h, d = b[1][k] - a[1][k]; v[k] = a[1][k] + x * m + x * x * (3 * d - 2 * m - n) + x * x * x * (m + n - 2 * d); } return v;
}
// How long each part of it takes, for tempo(): how high?, down to the ice age, up again, all the ice, no such water, Tibet, and back.
const SPANS = [[0, 5.2], [3.2, 13.2], [14, 7.2], [18.6, 15], [30.7, 12], [41.8, 9.6], [48, 5.2]].map(([s, need]) => [s, "", "", "", need]);
export const MARKS = [[-130, "the last ice age"], [0, "today"], [70, "all ice melted"], [1000, "1 000 m"], [4500, "Tibet"], [8849, "Everest"]];
const track = (rows, s) => { let i = 1; while (i < rows.length - 1 && rows[i][0] < s) i++; const a = rows[i - 1], b = rows[i], x = clamp((s - a[0]) / (b[0] - a[0]), 0, 1); return [a, b, x]; };
export function levelAt(s) { const [a, b, x] = track(TIDE, s), e = ease(x), q = b[1] * a[1] >= 0 && Math.max(a[1], b[1]) > 300 ? (Math.max(a[1], 1) ** (1 - e)) * Math.max(b[1], 1) ** e : a[1] + (b[1] - a[1]) * e; return a[1] === b[1] ? a[1] : q; }
// On the scale the first metres have as much room as the last thousands: today sits a quarter up.
export const toScale = (m) => (m < 0 ? 0.22 + 0.22 * (m / 130) : 0.22 + (0.78 * Math.log1p(m / 40)) / Math.log1p(8849 / 40)), fromScale = (x) => (x < 0.22 ? (130 * (x - 0.22)) / 0.22 : 40 * Math.expm1(((x - 0.22) / 0.78) * Math.log1p(8849 / 40)));
// How much of today's land would lie under a level, and how many times today's ocean the water for it would be: counted on the page's own ground.
export function hypsometry(d, grid, unit = 1) {
  const land = new Float64Array(901), under = new Float64Array(901); let all = 0, ocean = 0, dry = 0; const R2 = 6371.0088 ** 2, da = (grid.dlat * Math.PI) / 180, db = (grid.dlon * Math.PI) / 180;
  for (let r = 0; r < grid.nlat; r++) { const a = R2 * da * db * Math.cos(((grid.lat0 + r * grid.dlat) * Math.PI) / 180); if (!(a > 0)) continue; for (let c = 0; c < grid.nlon; c++) { const h = d[2 * (r * grid.nlon + c)] * unit; all += a; if (h <= 0) { ocean += (-h / 1000) * a; continue; } dry += a; land[Math.min(900, Math.floor(h / 10))] += a; } }
  let below = 0, vol = 0; for (let k = 0; k <= 900; k++) { under[k] = below / dry; vol = 0; below += land[k]; }
  return { share: (m) => (m <= 0 ? 0 : under[clamp(Math.round(m / 10), 0, 900)]), water: (m) => { vol = (all - dry) * (m / 1000); for (let k = 0; k <= 900 && 10 * k < m; k++) vol += land[k] * Math.max(0, m - (10 * k + 5)) / 1000; return vol / ocean; } };
}

export class ClimbStory {
  constructor(quiet, name) { Object.assign(this, { quiet, core: quiet.core, name, on: false, phase: "", s: 0, k: 0, turn: 0, shown: 0, want: 0, night: 0, spots: [], free: null }); this.city = new City(quiet.core); }
  get credit() { return this.name === "land" ? this.core.mobile ? "Ground: DeltaDTM (Copernicus), good to about a metre; the real sea is often some decimetres higher. Streets: OpenStreetMap contributors." : "Ground: DeltaDTM, from Copernicus WorldDEM-30 and laser satellites, good to about a metre. In many places the real sea stands some decimetres higher. Streets: OpenStreetMap contributors. Night lights: NASA." : this.name === "roof" ? "Heights: ETOPO 2022 (NOAA), drawn 14 times too tall." : "A thought experiment on today's ground (ETOPO 2022, NOAA). Coasts and floors would move under such water; here they do not."; }
  say(...a) { this.quiet.say(...a); }
  get list() { return CITIES; }
  get place() { return this.name === "land" ? CITIES[this.k] : null; }
  // The cities are one scene (world.js): seen when the last of the way is; left before, it goes on with the next one.
  get whole() { const { been, world } = this.quiet; return this.name !== "land" || (this._on() === null && (!world.thread || ROUTE.every((k) => been.has(CITIES[k].id)))); }
  // The next city of the way, from the one we are in; from a side road, the first of them that has not been seen.
  _on() { const i = ROUTE.indexOf(this.k), been = this.quiet.been; return i >= 0 ? ROUTE[i + 1] ?? null : ROUTE.find((k) => !been.has(CITIES[k].id)) ?? null; }
  // Where the story goes on after somebody has left: in this city, if its words were not all said; else in the next.
  rest() { const on = this._on(), c = CITIES[this.s < 0.7 * this.long || on === null ? this.k : on]; return { id: "land", arg: c.id, label: `next: ${c.name}` }; }

  async open(arg) {
    const { core } = this; this.on = true; core.setPlaying(false); core.setPicked(null); this.lights = new Lights(core.gl); this.lights.load();
    core.setGuest({ tap: (ll, x, y) => this.press(ll, x, y), frame: (dt) => this.step(dt), draw: (view, scale, px) => this.draw(view, px), solo: () => this.shown > 0.995 && this.city.c });
    if (this.name === "land") { core.setScene({}, { fresh: true }); const k = CITIES.findIndex((c) => c.id === arg); return this.go(k < 0 ? ROUTE[0] : k); }
    try { await core.loadLayers(["ground"]); const g = core.layers?.get("ground"); if (!g) throw new Error("no ground"); this.ground = g; } catch (e) { console.warn(e); if (this.on) this.say("It cannot be shown here.", "The heights of the Earth could not be loaded.", []); if (this.on) this.quiet.world.ready(8); return false; } if (!this.on) return false;
    return this.name === "roof" ? this.roof() : this.level();
  }
  enter(arg) { const k = CITIES.findIndex((c) => c.id === arg); if (this.name === "land" && k >= 0) this.go(k); else if (this.name === "land") this.go(ROUTE[0]); else if (this.name === "roof") this.roof(); else this.level(); }
  close() {
    const { core } = this; this.on = false; this.turn++; if (this.city.c && this.shown > 0.3) { core.cam.lat = this.city.c.at[0]; core.cam.lon = this.city.c.at[1]; core.cam.dist = 1.08; } if (core.cam.pose === this.hand) core.cam.pose = null; core.S.flood = null; core.S.tall.floor = this.tall0 ?? core.S.tall.floor; this.scale?.remove(); if (core.tilt) core.untilt(); if (core.guest) core.setGuest(null); this.city.dispose(); this.lights.dispose?.(); document.body.classList.remove("city", "level");
  }

  // ---------------------------------------------------------------- from city to city
  // One goes there: out of the streets until the Earth is a globe, along the line to the next city while it turns, and down into its streets. The
  // camera of the city and that of the globe see with the same eyes, so in the moment they change places nothing jumps.
  async go(k) {
    const { core, city, quiet } = this, turn = ++this.turn, c = CITIES[k], from = this.shown > 0.3 && city.c ? city.c : null, was = this.phase === "city" ? this.k : -1, got = City.fetch(c.id); got.catch(() => {});
    if (from) { core.cam.lat = from.at[0]; core.cam.lon = from.at[1]; } core.cam.pose = core.cam.fly = core.cam.goal = null; document.body.classList.remove("city"); quiet.follow(null); quiet.anchor = null;
    const at = from ? from.at : [core.cam.lat, core.cam.lon], far = angleBetween(at, c.at); Object.assign(this, { k, phase: "flying", s: 0, told: "", spots: [], mine: false, held: false, wet: 0, wide: innerWidth < innerHeight ? 1.5 : 1 });
    this.trip = { from: at, to: c.at, old: from && { ...city.view }, low: from ? city.view.far / R_KM : core.cam.dist - 1, end: this.at(0).far / R_KM, top: (core.fitted - 1) * clamp(0.36 + 0.36 * far, 0.5, 0.92), x: from ? 0 : 0.1, sec: core.still ? 0.01 : 3.7 + 0.8 * Math.min(2, far), hands: core.cam.hands, next: null, put: false, was, line: !!from };
    if (far > 0.02) { const km = Math.round((far * R_KM) / 100) * 100; this.say(`On to ${c.name}.`, from ? `${n0(km)} km from here.` : ""); } else this.words();
    let data; try { data = await got; } catch (e) { console.warn(e); if (turn === this.turn) { this.trip = null; this.phase = "broken"; this.shown = city.show = 0; this.say(c.name, "The city could not be loaded.", []); quiet.world.ready(3, () => this.next(), this._city()); } return; } if (turn !== this.turn || !this.on) return;
    if (this.trip) this.trip.next = data; await this.until(() => !this.trip, turn); if (turn !== this.turn || !this.on) return;
    this.phase = "city"; this.hand = { eye: [0, 0, 0], target: [0, 0, 0], up: [0, 1, 0], mix: 0, turn: (dx, dy) => { const v = this.city.view; v.bearing -= dx * 0.25; v.lean = clamp(v.lean - dy * 0.18, 4, 84); this.mine = true; }, zoom: (z) => this.zoom(z) }; core.cam.pose = this.hand; document.body.classList.add("city"); quiet.been.add(c.id); this.words();
  }
  _fly(dt, run) {
    const { core, city, trip: t } = this, { cam } = core; if (run) { const wait = !t.next && t.x < 0.54; t.x = Math.min(wait ? 0.5 : t.next ? 1 : t.x, t.x + dt / t.sec); }
    if (cam.hands !== t.hands && t.x < 0.6) { t.hands = cam.hands; if (!t.old || t.x > 0.3) { t.old = null; t.from = [cam.lat, cam.lon]; t.low = cam.dist - 1; t.x = 0; } }      // a hand has turned the globe: it goes on from there
    if (cam.held) return; const [lat, lon, h, gone] = voyage(t.from, t.to, t.low, t.end, t.top, t.x); cam.lat = clamp(lat, -85, 85); cam.lon = lon; cam.dist = 1 + h; cam.vLat = cam.vLon = 0; cam.fly = cam.goal = cam.wheel = null; cam.lastInput = performance.now(); t.gone = gone;
    const away = (v, near) => clamp(1 - Math.log(v / Math.max(1.36 * city.c.km, 1.05 * near)) / Math.log(4.5), 0, 1), flat = (v, q) => { const w = { x: 0, y: 0, z: 0, bearing: 0, lean: 0, far: h * R_KM }, b = v.bearing - 360 * Math.round(v.bearing / 360); for (const n of ["x", "y", "z", "lean"]) w[n] = (v[n] || 0) * q; w.bearing = b * q; return w; };
    if (t.old && t.x < 0.5) { const q = 1 - ease(t.x / 0.2); city.look(flat(t.old, q)); this.own = q; this.shown = ease(away(h * R_KM, t.low * R_KM)); }
    else if (t.next && !t.put) { t.put = true; this.shown = 0; city.put(t.next); city.from = this.place.from; city.grow = 0; this.grown = 0; }
    if (t.put) { const q = ease((t.x - 0.84) / 0.16); city.look(flat(this.at(0), q)); this.own = q; this.shown = ease(away(h * R_KM, t.end * R_KM)); this.place.set(city, 0); if (this.shown > 0.03) this.grown += 2 * dt; city.grow = clamp(this.grown / GROW, 0, 1.2); if (t.x > 0.74) this.words(); }
    if (t.x >= 1 && t.put) { this.trip = null; this.shown = 1; this.own = 1; } city.show = this.shown; this.want = 1;
  }
  async until(ok, turn) { while (this.on && turn === this.turn && !ok()) await new Promise((r) => setTimeout(r, 60)); }
  zoom(z) { const v = this.city.view, far = v.far * z; this.mine = true; if (far > 2 * this.city.c.km) { this.quiet.away(); return; } v.far = clamp(far, 2.2, 2.1 * this.city.c.km); }
  // Where the eye is at a second of the scene.
  at(s) { const v = passing(this.place.keys, s); v.far *= this.wide || 1; return v; }
  words() {
    const { place: c, city, quiet } = this, own = c.say?.(this.s); if (own) { quiet.clock(own[0], own[1], [], own[2]); return; } let w = c.words[0]; for (const q of c.words) if (this.s >= q[0] && q[1]) w = q; const key = `${c.id}${w[0]}`; if (key === this.told) return; this.told = key; const last = w === c.words.at(-1), acts = !last ? [] : [...(c.hold ? [this.holder(c)] : c.street ? [["stand in a street", () => quiet.toTown({ id: "new-york" })]] : []), ...this._others()];
    this.say(w[1], typeof w[2] === "function" ? w[2](city) : w[2], acts, w[3] || "");
  }
  // As long as the hand is on it, what holds the water back is gone. In magenta: it did not happen.
  holder(c) {
    const b = el("button", { class: "hold" }, c.hold[0]), set = (v) => { if (this.held === v) return; this.held = v; b.classList.toggle("on", v); b.setAttribute("aria-pressed", `${v}`); this.quiet.whisper(v ? c.hold[2](this.city) + " A thought experiment: water would need time and a way in." : ""); };
    b.addEventListener("pointerdown", (e) => { try { b.setPointerCapture(e.pointerId); } catch { /* synthetic */ } set(true); }); for (const n of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) b.addEventListener(n, () => set(false)); b.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (!e.repeat) set(true); } }); b.addEventListener("keyup", () => set(false)); b.addEventListener("contextmenu", (e) => e.preventDefault()); return b;
  }
  // The cities beside the way, as long as there is one that has not been seen: offered wherever nothing else of the way is left.
  _others() { if (this.quiet.world.thread || this._on() !== null) return []; return CITIES.map((q, k) => [q.name, () => this.go(k), k]).filter(([, , k]) => !ROUTE.includes(k) && k !== this.k && !this.quiet.been.has(CITIES[k].id)).map((q) => q.slice(0, 2)); }
  _city() { return this.name === "land" && !this.quiet.world.thread && this._on() !== null ? `next: ${CITIES[this._on()].name}` : ""; }
  way() { if (this.trip && this.trip.x < 0.8) return [`down to ${this.place.name}`, () => { if (this.trip) this.trip.sec = Math.min(this.trip.sec, 2.4); }]; const t = this._city(); return t ? [t, () => this.next()] : null; }
  next() { const on = this._on(); if (on !== null && !this.quiet.world.thread) this.go(on); else this.quiet.world.next(); }

  // ---------------------------------------------------------------- the clock of all three
  get long() { return this.name === "land" ? this.place.long : this.name === "roof" ? WAY.at(-1)[0] : TIDE.at(-1)[0]; }
  get progress() { const x = clamp(this.s / this.long, 0, 1); if (this.name !== "land") return x; const i = ROUTE.indexOf(this.k), n = ROUTE.length; return i < 0 ? (this._on() === null ? 1 : ROUTE.indexOf(this._on()) / n) : x >= 1 && i === n - 1 ? 1 : (i + Math.min(x, 0.98)) / n; }
  seek(x) { if (this.name === "land") { const n = ROUTE.length, i = Math.min(n - 1, Math.floor(x * n)); if (ROUTE[i] !== this.k) this.go(ROUTE[i]); else if (this.phase === "city") { this.s = (x * n - i) * this.long; this.told = ""; } return; } this.s = x * this.long; this.told = ""; this.free = null; }
  step(dt) {
    if (!this.on) return; const { core, quiet, city } = this, still = core.still; this.night = this.name === "land" ? Math.min(1, this.night + dt * 0.8) : 0; const idle = quiet.world.idle, run = !quiet.paused && !this.held && dt > 0;
    if (this.name === "land") {
      if (this.trip) { this._fly(dt, !quiet.paused && dt > 0); return; } if (this.phase !== "city") return; this.shown = city.show = 1; if (run) { const fast = tempo(this.place.words.map((w) => (typeof w[2] === "function" ? [w[0], w[1], w[2](city), w[3]] : w)), this.long, this.s); this.fast = (this.fast ?? fast) + (fast - (this.fast ?? fast)) * (1 - Math.exp(-dt * 2)); this.s = Math.min(this.long, this.s + dt * Math.min(this.fast, 1.15 * fast)); } city.glow = 0; city.sheet = 0; city.grow = clamp((this.grown + this.s) / GROW, 0, 1.2); this.place.set(city, this.s); if (this.held) { this.wet = Math.min(1, (this.wet || 0) + dt * 0.7); } else this.wet = Math.max(0, (this.wet || 0) - dt); if (this.wet > 0) { city.mark = this.wet; city.level = this.place.hold[1]; city.low = [0.10, 0.36, 0.85]; city.edge = MAGENTA; } else { city.low = [0.12, 0.40, 0.95]; city.edge = [0.75, 0.92, 1]; }
      if (!this.mine || idle > 7) { const want = this.at(still ? this.place.words.map((w) => w[0]).find((t) => t > this.s) ?? this.long : this.s), e = this.mine ? 1 - Math.exp(-dt * 1.1) : still ? 1 : 1 - Math.exp(-dt * 2.4); for (const q in want) city.view[q] += (want[q] - city.view[q]) * e; if (this.mine && Math.abs(want.far - city.view.far) < 0.02 * want.far) this.mine = false; } this.words(); if (this.s >= this.long && !quiet.world.wait) quiet.world.ready(this.place.hold || this.place.street ? 9 : 3, () => this.next(), this._city()); return;
    }
    if (!this.phase) return;      // the heights are still on their way
    if (this.name === "roof") { if (run) this.s = Math.min(this.long, this.s + dt * tempo(ROOF, this.long, this.s)); this._climb(dt); return; }
    this._sea(dt, idle, run);
  }

  // ---------------------------------------------------------------- up to the plateau
  roof() {
    const { core } = this; core.melt(1.2); this.phase = "roof"; this.s = 0; this.told = ""; this.tall0 ??= core.S.tall.floor; core.S.tall.floor = 14; core.S.flood = 0; core.setScene({ surface: "floor", shape: "floor" }, { fresh: true }); const w = WAY[0]; core.travel([w[1], w[2]], { look: { toward: w[3], lean: w[4], far: w[5] * this._wide() }, seconds: core.still ? 0.01 : 3 }); this.say(ROOF[0][1], ROOF[0][2]); return true;
  }
  _wide() { return innerWidth < innerHeight ? 1.7 : 1; }
  height(lat, lon) { const { d, grid: g, scales } = this.ground, r = clamp((lat - g.lat0) / g.dlat, 0, g.nlat - 1.001), c = (((lon - g.lon0) / g.dlon) % g.nlon + g.nlon) % g.nlon, i = Math.floor(r), j = Math.floor(c), a = r - i, b = c - j, v = (y, x) => d[2 * (y * g.nlon + (x % g.nlon))] * scales[0]; return (v(i, j) * (1 - b) + v(i, j + 1) * b) * (1 - a) + (v(i + 1, j) * (1 - b) + v(i + 1, j + 1) * b) * a; }
  _climb(dt) {
    const { core, quiet } = this, { tilt } = core; if (!tilt || tilt.x < 0.9) { this.s = 0; return; } const k = ROOF.findLastIndex((r) => this.s >= r[0]), [a, b, x] = track(WAY, core.still ? (ROOF[k][0] + (ROOF[k + 1]?.[0] ?? this.long)) / 2 : this.s), e = 0.35 * ease(x) + 0.65 * x, w = a.map((v, i) => v + (b[i] - v) * e); quiet.glide([w[1], w[2], w[3], w[4], w[5] * this._wide()], dt);
    let q = ROOF[0]; for (const r of ROOF) if (this.s >= r[0]) q = r; if (`${q[0]}` !== this.told) { this.told = `${q[0]}`; this.say(q[1], q[2]); } this.up = Math.max(0, this.height(tilt.lat, tilt.lon)); if (this.s >= this.long && !quiet.world.wait) quiet.world.ready(1.8);
  }

  // ---------------------------------------------------------------- the sea at any height
  level() {
    const { core, quiet } = this; core.melt(1.2); this.phase = "level"; this.s = 0; this.told = ""; this.free = null; this.sums ||= hypsometry(this.ground.d, this.ground.grid, this.ground.scales[0]); this.tall0 ??= core.S.tall.floor; core.S.tall.floor = 12; if (core.tilt) core.untilt(); core.setScene({ surface: "floor", shape: "floor" }, { fresh: true }); core.S.flood = 0; document.body.classList.add("level");
    if (!this.scale) { this.range = el("input", { type: "range", min: "0", max: "1000", step: "1", "aria-label": "how high the sea stands" }); this.range.addEventListener("input", () => { this.free = fromScale(this.range.value / 1000); if (Math.abs(this.free) < 4) this.free = 0; quiet.world.touch(); this.told = ""; }); this.scale = el("div", { id: "level" }, el("div", { class: "marks" }, MARKS.map(([m, t]) => { const b = button(t, () => { this.free = m; quiet.world.touch(); this.told = ""; }, { class: "tick" }); b.style.setProperty("--y", `${100 * toScale(m)}%`); return b; })), this.range); this.out = el("b"); this.scale.append(this.out); quiet.root.append(this.scale); }
    this.hands = core.cam.hands; quiet.follow(() => { const [a, b, x] = track(TIDE, this.s), e = ease(x); let d = ((b[3] - a[3] + 540) % 360) - 180; return [a[2] + (b[2] - a[2]) * e, a[3] + d * e, 1 + (core.fitted - 1) * (a[4] + (b[4] - a[4]) * e)]; }, 2.4); return true;
  }
  _sea(dt, idle, run) {
    const { core, quiet } = this; if (this.free !== null) { if (run && idle > 15 && !core.still) { this.s = DOWN; this.free = null; } } else if (run) { this.s = Math.min(this.long, this.s + dt * tempo(SPANS, this.long, this.s, 0, 0)); if (core.still) this.s = Math.min(this.s, 2); }
    const to = this.free ?? levelAt(this.s), was = core.S.flood ?? 0; core.S.flood = this.free === null && Math.abs(to - was) < 40 + 0.05 * Math.abs(was) ? to : was + (to - was) * (1 - Math.exp(-dt * 4)); const m = core.S.flood; if (document.activeElement !== this.range || this.free === null) this.range.value = String(Math.round(1000 * clamp(toScale(m), 0, 1))); setText(this.out, `${m > 0.5 ? "+" : m < -0.5 ? "\u2212" : ""}${n0(Math.abs(Math.abs(m) > 300 ? Math.round(m / 10) * 10 : m))} m`); this.out.style.setProperty("--y", `${100 * clamp(toScale(m), 0, 1)}%`); document.body.classList.toggle("unreal", m > 72); this._level(m);
    if (this.s >= this.long && this.free === null && !quiet.world.wait) quiet.world.ready(1.5);
  }
  _level(m) {
    const { sums, quiet, s } = this, share = Math.round(100 * sums.share(m)), more = sums.water(m), auto = this.free === null; let t, x, f = "";
    if (auto && s >= DOWN) { t = "And back."; x = "This is the water there is."; }
    else if (auto && s > 14 && s < 23 && m <= 4) { t = "Then it came back up."; x = "Most of it within some ten thousand years."; }
    else if (m < -20) { t = "The last ice age."; x = "So much water lay on the land as ice. One could walk from Malaya to Borneo and Java."; f = "About 130 metres lower than today, read from old corals and shores."; }
    else if (m <= 4) { t = "How high can the sea stand?"; x = "Pull the scale, or watch."; }
    else if (m <= 78) { t = "If all the ice melted."; x = `Antarctica, Greenland and every glacier hold about 70 metres of sea. ${share} of 100 parts of today's land lie lower than this.`; f = "It would take thousands of years. By 2100: some decimetres to a metre, two not ruled out."; }
    else { t = "There is no such water."; x = m > 3800 && m < 5200 ? "Tibet would be an island, and the Andes a chain of rocks." : `About ${share} of 100 parts of today's land would lie under it.`; f = `It would take ${more < 0.95 ? `${Math.max(1, Math.round(100 * more))}% more water than the oceans hold` : `${more.toFixed(1)} more oceans like today's`}. A thought experiment.`; }
    quiet.clock(t, x, [], f);
  }

  // ---------------------------------------------------------------- hands and pictures
  // A press in a city: how high the ground is there, in whole metres.
  press(ll, x, y) {
    if (this.name !== "land") return false; if (this.phase !== "city") return true; const q = this.city.pick(x, y); if (!q) return true; const h = this.city.height(...q); if (!Number.isFinite(h)) return true; const m = Math.round(h); this.spots.push({ at: q, h, born: performance.now(), t: m < 0 ? `${-m} m lower than the sea` : m === 0 ? "as high as the sea" : `${m >= 30 ? "30 m or more" : `${m} m`} above the sea` }); this.spots = this.spots.slice(-3); return true;
  }
  key(k) {
    if (k === "Escape") { this.quiet.leave(); return true; } if (this.name !== "land" || this.phase !== "city") return false; const v = this.city.view, d = { ArrowLeft: ["bearing", -8], ArrowRight: ["bearing", 8], ArrowUp: ["lean", 5], ArrowDown: ["lean", -5] }[k]; if (!d) return false; v[d[0]] += d[1]; v.lean = clamp(v.lean, 4, 84); this.mine = true; return true;
  }
  // The way over the globe: the line from city to city as far as one has come, the older ones behind it, and the names of the two ends.
  _route(ink) {
    const { core, trip: t } = this, show = clamp((core.cam.dist - 1.05) / 0.2, 0, 1); if (show <= 0.01) return; const g = ink._on(), leg = (a, b, x) => { const P = latLonToXyz(...a), Q = latLonToXyz(...b), w = Math.max(1e-6, angleBetween(a, b)), n = 48; return Array.from({ length: n + 1 }, (_, i) => { const f = (x * i) / n, u = Math.sin((1 - f) * w) / Math.sin(w), v = Math.sin(f * w) / Math.sin(w); return xyzToLatLon(P[0] * u + Q[0] * v, P[1] * u + Q[1] * v, P[2] * u + Q[2] * v); }); };
    g.save(); g.globalAlpha = 0.45 * show; const way = ROUTE.slice(0, Math.max(0, ROUTE.indexOf(this.k))); for (let i = 0; i < way.length - 1; i++) ink.path(leg(CITIES[way[i]].at, CITIES[way[i + 1]].at, 1), { color: "#ffd9a0", width: 1.1, halo: false });
    g.globalAlpha = show; if (t.line) { const w = leg(t.from, t.to, t.gone); ink.path(w, { color: "#ffd9a0", width: 2.2 }); ink.dot(...w.at(-1), { r: 3.4, fill: "#fff" }); }
    CITIES.forEach((c, i) => { const here = i === this.k || i === t.was; g.globalAlpha = show * (here ? 1 : 0.6); const p = ink.dot(...c.at, { r: here ? 4 : 2.6, fill: this.quiet.been.has(c.id) ? "#ffd9a0" : "#04060a", ring: "#ffd9a0", width: 1.4 }); if (p && here) { const left = p[0] + 11 + ink.measure(c.name, 16) > innerWidth - 8; ink.text(c.name, p[0] + (left ? -11 : 11), p[1], { size: 16, color: "#fff", align: left ? "right" : "left" }); } }); g.restore();
  }
  draw(view, px) { if (this.night > 0.01 && this.shown < 0.995 && this.name === "land") this.lights.draw(view, this.night * clamp((this.core.cam.dist - 1.012) / 0.08, 0.05, 1)); if (this.name === "land") { const phone = innerWidth < 821; const s = this.core.cam.shift, own = phone ? (innerWidth > innerHeight ? [0.36, 0] : [0, 0.26]) : [0.17, 0.04]; this.city.draw(px, own.map((v, i) => s[i] + (v - s[i]) * (this.own ?? 1))); } }
  ink(ink) {
    if (this.name === "roof") {
      const { core, s } = this, { tilt } = core; if (this.phase !== "roof" || !(tilt?.x > 0.9)) return; const g = ink._on(), mast = (lat, lon, t, name) => { const p = core.locate(lat, lon); if (!p) return; g.strokeStyle = "rgba(255,255,255,0.8)"; g.lineWidth = 1.4; g.setLineDash([]); line(g, p[0], p[1] - 6, p[0], p[1] - 70); ink.text(t, p[0] + 9, p[1] - 62, { size: 26, color: "#fff" }); if (name) ink.text(name, p[0] + 9, p[1] - 40, { size: 14, color: "#fff" }); ink.dot(lat, lon, { r: 3.4, fill: "#fff" }); };
      const river = up(s, 0.5, 3) * (1 - up(s, 19, 22.5)); if (river > 0.01) { const box = this.quiet.box.getBoundingClientRect(); g.globalAlpha = river; g.save(); g.beginPath(); g.rect(0, 0, innerWidth, innerHeight); g.rect(box.left - 8, box.top - 6, box.width + 16, box.height + 12); g.clip("evenodd"); ink.path(RIVER, { color: "rgba(111,195,255,0.85)", width: 1.7 }); g.restore();      // not through the words
         for (const [n, la, lo] of ALONG) { const at = core.locate(la, lo); if (!at || (at[0] < box.right + 6 && at[0] > box.left - 90 && at[1] > box.top - 12 && at[1] < box.bottom + 12)) continue; const p = ink.dot(la, lo, { r: 2.6, fill: "#fff" }); if (p) ink.text(n, p[0] + 8, p[1], { size: 13, color: "#e6ebee" }); } g.globalAlpha = 1; }
      const top = TOPS.find((t) => s >= t[0] && s < t[1]); if (top) mast(top[2], top[3], top[4], top[5]); else mast(tilt.lat, tilt.lon, `${n0(this.up > 200 ? Math.round(this.up / 50) * 50 : Math.round(this.up / 5) * 5)} m`); return;
    }
    if (this.trip) { this._route(ink); return; }
    if (this.name !== "land" || this.shown < 0.6 || !this.city.c) return; const now = performance.now(); this.place.ink?.(ink, this.city, this.s, innerWidth, innerHeight); this.spots = this.spots.filter((q) => now - q.born < 6000);
    for (const q of this.spots) { const p = this.city.locate(q.at[0], q.at[1], this.city.stand(...q.at)); if (!p) continue; const g = ink._on(); g.globalAlpha = Math.min(1, (6000 - (now - q.born)) / 700); g.fillStyle = "#fff"; g.beginPath(); g.arc(p[0], p[1], 3.5, 0, 7); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 1.2; g.setLineDash([]); line(g, p[0], p[1], p[0], p[1] - 34); ink.text(q.t, p[0] + 7, p[1] - 32, { size: 15, color: "#fff" }); g.globalAlpha = 1; }
  }
}
