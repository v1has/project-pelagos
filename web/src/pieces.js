// Plastic does not run like dye: it stays in pieces. Everywhere on this page it is white beads, each on its own and far too large, where a run, a model
// or a formula puts it. In the cut sea and on the globe the card draws them (block.js, dye.js); here a few of them, in two dimensions, look the same.
export const WHITE = "#f2f5f0";

// list: { at: [lat, lon], seed: 0 to 1, off: pixels beside that place }. t: seconds, only for how they bob. size: pixels across.
export function drawPieces(ink, list, t, { size = 6, color = WHITE } = {}) {
  const g = ink._on(), all = g.globalAlpha, r = size / 2; g.save(); g.setLineDash([]); g.fillStyle = color; g.strokeStyle = "rgba(4,6,10,0.75)"; g.lineWidth = 0.9;
  const spots = []; for (const p of list) { const s = ink.locate(...p.at); if (s) spots.push([s[0] + (p.off?.[0] ?? 0) + 0.7 * Math.sin(0.9 * t + 9 * p.seed), s[1] + (p.off?.[1] ?? 0) + 0.7 * Math.cos(0.7 * t + 17 * p.seed)]); }
  g.globalAlpha = 0.1 * all; if (spots.length < 12) for (const [x, y] of spots) { g.beginPath(); g.arc(x, y, 2.1 * r, 0, 7); g.fill(); }      // a little light around them
  g.globalAlpha = all; for (const [x, y] of spots) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); } g.restore();      // the dark rim keeps neighbours apart
}
// A handful of them for one computed place: the middle of a patch. How they lie around it is drawing.
export function handful(at, n = 7, wide = 5, seed = 0) { return Array.from({ length: n }, (_, i) => { const r = wide * Math.sqrt(i), a = 2.4 * i + 5 * seed; return { at, seed: (0.618034 * (i + 1) + seed) % 1, off: [r * Math.cos(a), r * Math.sin(a)] }; }); }
