// Plastic does not run like dye: it stays in pieces. Here every piece is drawn on its own, far too large, where the engine says it is.
// Four looks for the same pieces. A piece: { at: [lat, lon], seed: 0 to 1, way: where it has been }. t: seconds, only for how it lies and glints.
export const LOOKS = { bottles: "bottles", strung: "bottles on threads", shards: "fragments", threads: "threads" };
const TAU = 2 * Math.PI, GLASS = ["#d7ecf5", "#d7ecf5", "#7cc4ee", "#8fd9b0", "#e9eef0"], CAP = ["#ff6b5e", "#4fa8f0", "#ffd45e", "#ffffff"], SCRAP = ["#f4f7f8", "#f4f7f8", "#8ed3ff", "#ffd45e", "#ff6b5e", "#4fa8f0"], fr = (x) => x - Math.floor(x);

// A bottle from beside: body, shoulder, neck and cap. L: its length in pixels.
function bottle(g, L, seed) {
  const h = 0.19 * L, a = -0.5 * L, b = 0.18 * L, c = 0.33 * L, n = 0.075 * L; g.beginPath(); g.moveTo(a + h * 0.5, -h); g.lineTo(b, -h); g.quadraticCurveTo(c * 0.92, -h, c, -n); g.lineTo(0.41 * L, -n); g.lineTo(0.41 * L, n); g.lineTo(c, n); g.quadraticCurveTo(c * 0.92, h, b, h); g.lineTo(a + h * 0.5, h); g.quadraticCurveTo(a, h, a, h * 0.4); g.lineTo(a, -h * 0.4); g.quadraticCurveTo(a, -h, a + h * 0.5, -h); g.closePath();
  const body = GLASS[Math.floor(fr(seed * 23.3) * GLASS.length)], all = g.globalAlpha; g.fillStyle = "#04060a"; g.fill(); g.globalAlpha = 0.5 * all; g.fillStyle = body; g.fill(); g.globalAlpha = all; g.strokeStyle = body; g.lineWidth = Math.max(0.9, 0.06 * L); g.stroke(); g.fillStyle = CAP[Math.floor(fr(seed * 31.7) * CAP.length)]; g.fillRect(0.41 * L, -1.35 * n, 0.12 * L, 2.7 * n); g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = Math.max(0.6, 0.04 * L); g.beginPath(); g.moveTo(a + 0.12 * L, -0.45 * h); g.lineTo(b * 0.7, -0.45 * h); g.stroke();
}
// A broken piece: three to five corners, turning over, so that now its face is seen and now its edge.
function shard(g, L, seed, t) {
  const n = 3 + Math.floor(fr(seed * 7.3) * 3), turn = Math.cos(t * (0.5 + fr(seed * 3.7)) + TAU * seed), flat = 0.28 + 0.72 * Math.abs(turn); g.scale(1, flat); g.beginPath(); for (let i = 0; i < n; i++) { const a = (TAU * (i + 0.6 * fr(seed * (11 + 5 * i)))) / n, r = 0.5 * L * (0.62 + 0.5 * fr(seed * (17 + 3 * i))); g.lineTo(r * Math.cos(a), r * Math.sin(a)); } g.closePath();
  g.globalAlpha *= 0.55 + 0.45 * Math.abs(turn); g.fillStyle = SCRAP[Math.floor(fr(seed * 13.7) * SCRAP.length)]; g.fill(); g.strokeStyle = "rgba(4,6,10,0.7)"; g.lineWidth = 0.8; g.stroke();
}
export function drawPieces(ink, list, look, t, { size = 13, color = "#fff" } = {}) {
  const g = ink._on(); g.save(); g.setLineDash([]); g.lineJoin = g.lineCap = "round";
  if (look === "threads" || look === "strung") { g.strokeStyle = color; g.lineWidth = 0.8; for (const p of list) if (p.way?.length > 1) { g.globalAlpha = look === "strung" ? 0.2 : 0.34; g.beginPath(); let on = false; for (const q of p.way) { const s = ink.locate(...q); if (s) on ? g.lineTo(s[0], s[1]) : g.moveTo(s[0], s[1]); on = !!s; } g.stroke(); } }
  for (const p of list) {
    const s = ink.locate(...p.at); if (!s) continue; g.save(); g.translate(s[0], s[1]); g.globalAlpha = 1; if (look === "threads") { g.fillStyle = "#fff"; g.beginPath(); g.arc(0, 0, 0.13 * size, 0, TAU); g.fill(); g.restore(); continue; }
    g.rotate(TAU * p.seed + 0.35 * Math.sin(0.7 * t + 9 * p.seed)); if (look === "shards") shard(g, 0.8 * size, p.seed, t); else bottle(g, 1.3 * size, p.seed); g.restore();
  }
  g.restore();
}
