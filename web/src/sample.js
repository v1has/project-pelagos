// CPU sampling of artifact fields: the same algorithms as pelagos/interp.py
// (periodic bilinear with "missing if any corner is missing", linear time blend).

export function timeWeights(timesH, t) {
  const n = timesH.length;
  if (t <= timesH[0]) return [0, 0, 0];
  if (t >= timesH[n - 1]) return [n - 1, n - 1, 0];
  let i1 = 1;
  while (timesH[i1] <= t) i1++;  // first index with time > t (searchsorted side=right)
  const i0 = i1 - 1;
  return [i0, i1, (t - timesH[i0]) / (timesH[i1] - timesH[i0])];
}

function fractionalIndex(grid, lat, lon) {
  const row = (lat - grid.lat0) / grid.dlat;
  const dl = ((((lon - grid.lon0) % 360) + 360) % 360);
  return [row, dl / grid.dlon];
}

export function periodic(grid) {
  return Math.abs(Math.abs(grid.dlon) * grid.nlon - 360) < 1e-6;
}

// Bilinear sample of a scalar accessor get(row, col) -> number|NaN.
export function bilinear(get, grid, lat, lon) {
  let [row, col] = fractionalIndex(grid, lat, lon);
  if (row < -1e-6 || row > grid.nlat - 1 + 1e-6) return NaN;  // outside latitude coverage
  const per = periodic(grid);
  if (!per) {  // regional grid: no data outside its longitude span (never extend the edge)
    const span = 360 / Math.abs(grid.dlon);
    if (col > span - 1e-6) col -= span;
    if (col < -1e-6 || col > grid.nlon - 1 + 1e-6) return NaN;
  }
  row = Math.max(0, Math.min(grid.nlat - 1, row));
  const r0 = Math.max(0, Math.min(grid.nlat - 2, Math.floor(row)));
  const fr = row - r0;
  let c0 = Math.floor(col), fc = col - c0, c1;
  if (per) {
    c0 = ((c0 % grid.nlon) + grid.nlon) % grid.nlon;
    c1 = (c0 + 1) % grid.nlon;
  } else {
    c0 = Math.max(0, Math.min(grid.nlon - 2, c0));
    fc = Math.max(0, Math.min(1, col - c0));
    c1 = c0 + 1;
  }
  const f00 = get(r0, c0), f01 = get(r0, c1), f10 = get(r0 + 1, c0), f11 = get(r0 + 1, c1);
  const top = f00 * (1 - fc) + f01 * fc, bot = f10 * (1 - fc) + f11 * fc;
  return top * (1 - fr) + bot * fr;  // NaN propagates, as in numpy
}

// (u, v) of a loaded field at step t, NaN where missing.
export function sampleUV(field, grid, t, lat, lon) {
  const { data, nlat, nlon, entry } = field;
  const n = nlat * nlon, s = entry.scale, o = entry.offset || 0, miss = entry.missing;
  const getter = (base) => (r, c) => {
    const x = data[base + r * nlon + c];
    return x === miss ? NaN : x * s + o;
  };
  return [bilinear(getter(t * 2 * n), grid, lat, lon), bilinear(getter((t * 2 + 1) * n), grid, lat, lon)];
}

// Same, blended in time between bracketing steps (components blended independently).
// A zero-weight step does not contribute (or mask): at an exact step time the sample
// is that step's value, as pelagos.interp.lerp_in_time.
export function sampleUVAt(field, grid, timesH, tH, lat, lon) {
  const [i0, i1, w] = timeWeights(timesH, tH);
  const a = sampleUV(field, grid, i0, lat, lon);
  if (i0 === i1 || w === 0) return a;
  const b = sampleUV(field, grid, i1, lat, lon);
  return [a[0] * (1 - w) + b[0] * w, a[1] * (1 - w) + b[1] * w];
}
