// Colour ramps for physical quantities. Each ramp is a list of [position, "#rrggbb"]
// stops, interpolated in linear RGB into a 256-entry RGBA8 lookup texture.

export const RAMPS = {
  // 10 m wind speed: dim slate -> pale neutral -> warm.
  wind: [[0, "#1d2733"], [0.18, "#3f5a72"], [0.36, "#8cb1c4"], [0.55, "#e9e3d3"],
         [0.72, "#f3c56a"], [0.86, "#ec8a3b"], [1, "#d6432f"]],
  // Surface current speed: deep teal -> cyan -> pale aqua.
  current: [[0, "#06232a"], [0.2, "#0d4a55"], [0.45, "#11817f"], [0.7, "#2fc0b5"],
            [0.88, "#8de8dc"], [1, "#e4fffb"]],
  // Vector error magnitude: sequential, dark violet -> rose -> pale gold.
  error: [[0, "#100b1c"], [0.2, "#35184f"], [0.42, "#6f2366"], [0.62, "#b53c5a"],
          [0.8, "#ec7a45"], [1, "#fbd98b"]],
  // Ocean relative vorticity / Rossby number (diverging: anticyclonic - <-> cyclonic +).
  vorticity: [[0, "#3ca3e8"], [0.25, "#174870"], [0.5, "#0b1118"], [0.75, "#782b1d"], [1, "#f27844"]],
  // Air-sea wind power input tau · u_ocean (diverging: eddy damping - <-> storm spin-up +).
  work: [[0, "#5078f0"], [0.25, "#1f2e66"], [0.5, "#0b1118"], [0.75, "#785319"], [1, "#f5cb5c"]],
  // Ekman deflection angle relative to wind (diverging: right of wind NH <-> left of wind SH).
  ekman: [[0, "#29d0dc"], [0.25, "#0e4954"], [0.5, "#0b1118"], [0.75, "#612136"], [1, "#e86382"]],
};

function hexToLin(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => (c / 255) ** 2.2);
}

export function rampColor(stops, x) {
  x = Math.max(0, Math.min(1, x));
  let i = 1;
  while (i < stops.length - 1 && stops[i][0] < x) i++;
  const [p0, c0] = stops[i - 1], [p1, c1] = stops[i];
  const t = p1 > p0 ? (x - p0) / (p1 - p0) : 0;
  const a = hexToLin(c0), b = hexToLin(c1);
  return a.map((v, k) => Math.round(((v + (b[k] - v) * t) ** (1 / 2.2)) * 255));
}

export function rampTexels(stops) {
  const out = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    const c = rampColor(stops, i / 255);
    out.set([c[0], c[1], c[2], 255], i * 4);
  }
  return out;
}

export function rampCSS(stops) {
  return `linear-gradient(90deg, ${stops.map(([p, c]) => `${c} ${(p * 100).toFixed(0)}%`).join(", ")})`;
}
