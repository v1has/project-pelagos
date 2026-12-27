// The fine coast: shapes of Natural Earth 1:10m, turned into cells of 0.01 degrees around one place. These cells are what
// the globe shows there and what things land on, so the picture and the reckoning cannot disagree. The file and the rule are
// those of pelagos/coast.py; it is fetched the first time one comes close to a coast, and never by the first page.
import { ArtifactError, gunzipLimited, sha256Hex } from "./artifact.js";
import { fetchLimited } from "./chunk.js";

const STEP = 10, ROUND = 360000, fail = (m) => { throw new ArtifactError(`coast: ${m}`); }, int = (x, hi) => Number.isInteger(x) && x > 0 && x <= hi;      // units of 0.001 degrees in a cell, around the Earth
export const CELLS = 1200;

export function validateCoast(d) {
  if (!d || d.format !== "pelagos-coast" || d.format_version !== 1 || d.unit !== 0.001 || d.cell !== 0.01 || d.tile !== 5) fail("unsupported format");
  if (!int(d.rings, 1e5) || !int(d.points, 2e6) || !int(d.bytes, 2e6) || d.raw_bytes !== 3 * d.rings + 6 * d.points || !/^[0-9a-f]{64}$/.test(d.sha256) || !/^[0-9a-f]{648}$/.test(d.tiles)) fail("invalid sizes or checksum");
  return d;
}
// {m, off, box, xy}: rings, where each begins, its west south east north, its points; every ring closed.
export function readCoast(d, raw) {
  const m = d.rings, n = d.points; if (raw.length !== 3 * m + 6 * n) fail("wrong size");
  const at = (o, len, i) => { const z = raw[o + i] | (raw[o + len + i] << 8) | (raw[o + 2 * len + i] << 16); return (z >>> 1) ^ -(z & 1); };
  const off = new Int32Array(m + 1), box = new Int32Array(4 * m), xy = new Int32Array(2 * (n + m)); let x = 0, y = 0, k = 0, j = 0;
  for (let i = 0; i < m; i++) {
    const len = at(0, m, i), a = j; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; if (len < 2 || k + len > n) fail("wrong rings");
    for (const end = k + len; k < end; k++, j++) { x += at(3 * m, n, k); y += at(3 * m + 3 * n, n, k); xy[2 * j] = x; xy[2 * j + 1] = y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    xy[2 * j] = xy[2 * a]; xy[2 * j + 1] = xy[2 * a + 1]; j++; off[i + 1] = j; box.set([x0, y0, x1, y1], 4 * i);
  }
  if (k !== n) fail("wrong rings"); return { m, off, box, xy };
}
// Is there any coast in the 5 degree cells a window around this place touches?
export function coastNear(d, lat, lon, reach = CELLS / 200) {
  for (let la = lat - reach; ; la = Math.min(lat + reach, la + 5)) {
    for (let lo = lon - reach; ; lo = Math.min(lon + reach, lo + 5)) {
      if (Math.abs(la) < 90) { const b = Math.floor((la + 90) / 5) * 72 + Math.floor((((lo + 180) % 360) + 360) % 360 / 5); if ((parseInt(d.tiles.slice(2 * (b >> 3), 2 * (b >> 3) + 2), 16) >> (b & 7)) & 1) return true; }
      if (lo >= lon + reach) break;
    }
    if (la >= lat + reach) return false;
  }
}

export const corner = (lat, lon, n = CELLS) => [Math.floor(lat * 100 + 0.5) - n / 2, Math.floor(lon * 100 + 0.5) - n / 2];
// n by n cells from a south-western corner given in whole cells, and the lines of the coast inside, as lat, lon, lat, lon.
// The window may lie across the date line: the shapes are gone through once for every turn of the Earth.
export function cells({ m, off, box, xy }, lat0, lon0, n = CELLS) {
  const a = new Uint8Array(n * n), X0 = lon0 * STEP, Y0 = lat0 * STEP, X1 = X0 + n * STEP, Y1 = Y0 + n * STEP, tiny = [], lines = [];
  for (const turn of [-ROUND, 0, ROUND]) for (let i = 0; i < m; i++) {
    const b = 4 * i; if (box[b + 2] + turn < X0 || box[b + 3] < Y0 || box[b] + turn > X1 || box[b + 1] > Y1) continue;
    if (box[b + 2] - box[b] < 2 * STEP && box[b + 3] - box[b + 1] < 2 * STEP) tiny.push(xy[2 * off[i]] + turn, xy[2 * off[i] + 1]);
    for (let k = off[i]; k < off[i + 1] - 1; k++) {
      const x1 = xy[2 * k] + turn, y1 = xy[2 * k + 1], x2 = xy[2 * k + 2] + turn, y2 = xy[2 * k + 3];
      // the edge along which the source cuts the land at the date line is no coast
      if (!(x1 === x2 && Math.abs(x1 - turn) === ROUND / 2) && Math.max(x1, x2) >= X0 && Math.min(x1, x2) <= X1 && Math.max(y1, y2) >= Y0 && Math.min(y1, y2) <= Y1) lines.push(y1 / 1000, x1 / 1000, y2 / 1000, x2 / 1000);
      if (y1 === y2) continue;
      const lo = Math.min(y1, y2), hi = Math.max(y1, y2), r1 = Math.min(n - 1, -Math.floor((Y0 + STEP / 2 - hi) / STEP) - 1);
      for (let r = Math.max(0, -Math.floor((Y0 + STEP / 2 - lo) / STEP)); r <= r1; r++) {
        const x = x1 + ((Y0 + (r + 0.5) * STEP - y1) * (x2 - x1)) / (y2 - y1), c = Math.max(0, Math.ceil((x - X0) / STEP - 0.5)); if (c < n) a[r * n + c] ^= 1;
      }
    }
  }
  for (let r = 0; r < n; r++) for (let c = 1, i = r * n + 1; c < n; c++, i++) a[i] ^= a[i - 1];
  for (let i = 0; i < tiny.length; i += 2) { const r = Math.floor((tiny[i + 1] - Y0) / STEP), c = Math.floor((tiny[i] - X0) / STEP); if (r >= 0 && c >= 0 && r < n && c < n) a[r * n + c] = 1; }
  return { a, n, r0: lat0, c0: lon0, lat0: lat0 / 100, lon0: lon0 / 100, size: n / 100, lines: new Float32Array(lines) };
}
// Land around a place: the cells of a window, and outside of it `beyond`, the coarse grid (shore.js), if there is one.
export function landIn(w, beyond = () => false) {
  const f = (lat, lon) => { const r = Math.floor(lat * 100 - w.r0), c = Math.floor((((lon * 100 - w.c0) % 36000) + 36000) % 36000); return r >= 0 && r < w.n && c < w.n ? w.a[r * w.n + c] === 1 : beyond(lat, lon); };
  f.step = 0.01; return f;
}

let held = null;
export function loadCoast(base = "data/shore") {
  return (held ||= (async () => {
    let d; const b = await fetchLimited(`${base}/coast.json`, 64 * 1024); try { d = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(b)); } catch { fail("not valid JSON"); }
    validateCoast(d); let shapes = null;
    return { head: d, near: (lat, lon) => coastNear(d, lat, lon),
      shapes: () => (shapes ||= (async () => { const z = await fetchLimited(`${base}/coast.bin.gz`, d.bytes); if (z.byteLength !== d.bytes || (await sha256Hex(z)) !== d.sha256) fail("checksum mismatch"); return readCoast(d, new Uint8Array(await gunzipLimited(z, d.raw_bytes, "coast.bin.gz"))); })().catch((e) => { shapes = null; throw e; })) };
  })().catch((e) => { held = null; throw e; }));
}

// The window that lies over the globe at present. It moves only when a place would come near its edge.
export class NearCoast {
  constructor(globe, base) { Object.assign(this, { globe, base, w: null, ms: 0, wait: null }); }
  holds(lat, lon) { const { w } = this; return !!w && Math.abs(lat - w.lat0 - w.size / 2) < w.size / 5 && Math.abs((((lon - w.lon0 - w.size / 2 + 540) % 360) + 360) % 360 - 180) < w.size / 5; }
  // The window around a place, fetched if need be; null in the open ocean, where there is nothing to draw or to land on.
  async at(lat, lon) {
    const c = await loadCoast(this.base); if (!c.near(lat, lon)) return null;
    const s = this.s || (this.s = await c.shapes()); return this.look(lat, lon, s);
  }
  // The same at once, if the shapes are here.
  look(lat, lon, s = this.s) {
    if (!s || this.holds(lat, lon)) return this.w; const t = performance.now(); this.w = cells(s, ...corner(lat, lon)); this.globe.setNear(this.w); this.ms = performance.now() - t; return this.w;
  }
}
