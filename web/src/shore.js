// The shore: which 0.05 degree cells are land, the names of the coasts and the towns near them. The file is made by
// scripts/build_shore.py from Natural Earth and described in pelagos/shore.py; it is fetched when an experiment needs
// it, checked against its size and SHA-256, and read here without being unpacked: one bit per cell.
import { ArtifactError, gunzipLimited, sha256Hex } from "./artifact.js";
import { fetchLimited } from "./chunk.js";

const fail = (m) => { throw new ArtifactError(`shore: ${m}`); }, int = (x, hi) => Number.isInteger(x) && x >= 0 && x <= hi, text = (x, n) => typeof x === "string" && x.length <= n;

export function validateShore(d) {
  if (!d || d.format !== "pelagos-shore" || d.format_version !== 1 || d.step !== 0.05 || d.nlat !== 3600 || d.nlon !== 7200) fail("unsupported format");
  if (!int(d.bytes, 2e6) || !int(d.coast, 1e6) || !/^[0-9a-f]{64}$/.test(d.sha256)) fail("invalid size or checksum");
  if (!Array.isArray(d.regions) || d.regions.length > 65535 || !d.regions.every((x) => text(x, 120))) fail("invalid names");
  if (!Array.isArray(d.towns) || d.towns.length > 20000 || !d.towns.every((t) => Array.isArray(t) && text(t[0], 120) && Math.abs(t[1]) <= 90 && Math.abs(t[2]) <= 180 && int(t[3], 1e8))) fail("invalid towns");
  return d;
}

export class Shore {
  constructor(head, raw) {
    const n = (head.nlat * head.nlon) / 8; if (raw.byteLength !== n + 2 * head.coast) fail("wrong size");
    Object.assign(this, { head, nlat: head.nlat, nlon: head.nlon, bits: raw.subarray(0, n), names: head.regions, towns: head.towns });
    const ids = raw.subarray(n), view = new DataView(ids.buffer, ids.byteOffset, ids.byteLength), row = new Int32Array(head.nlat + 1); let k = 0;
    // The names belong to the coast cells in the order of the mask: keep where each row begins.
    this.cells = new Int32Array(head.coast); this.region = new Uint16Array(head.coast);
    for (let r = 0; r < head.nlat; r++) { row[r] = k; for (let c = 0; c < head.nlon; c++) { if ((c & 7) === 0 && !this.bits[(r * head.nlon + c) >> 3]) { c += 7; continue; } if (this._coast(r, c)) { if (k < head.coast) { this.cells[k] = r * head.nlon + c; this.region[k] = view.getUint16(2 * k, true); } k++; } } }
    row[head.nlat] = k; this.row = row; if (k !== head.coast) fail(`${k} coast cells, expected ${head.coast}`);
  }
  _bit(r, c) { const i = r * this.nlon + c; return (this.bits[i >> 3] >> (i & 7)) & 1; }
  _coast(r, c) {
    if (!this._bit(r, c)) return false; const N = this.nlon, a = c ? c - 1 : N - 1, b = c + 1 < N ? c + 1 : 0;
    if (!this._bit(r, a) || !this._bit(r, b)) return true;
    for (const q of [r - 1, r + 1]) if (q >= 0 && q < this.nlat && (!this._bit(q, a) || !this._bit(q, c) || !this._bit(q, b))) return true;
    return false;
  }
  cell(lat, lon) { const x = (lon + 180) % 360; return [Math.min(this.nlat - 1, Math.max(0, Math.floor((lat + 90) / 0.05))), Math.floor((x < 0 ? x + 360 : x) / 0.05) % this.nlon]; }
  // The middle of a cell given as row * nlon + column.
  middle(i) { return [(Math.floor(i / this.nlon) + 0.5) * 0.05 - 90, ((i % this.nlon) + 0.5) * 0.05 - 180]; }
  land = (lat, lon) => { const [r, c] = this.cell(lat, lon); return this._bit(r, c) === 1; };
  // Number of the region of the nearest named coast cell, at most three cells away; 0 if there is none.
  regionAt(lat, lon) {
    const [r, c] = this.cell(lat, lon); let best = 1e9, id = 0;
    for (let a = -3; a <= 3; a++) { const q = r + a; if (q < 0 || q >= this.nlat) continue; for (let b = -3; b <= 3; b++) if (a * a + b * b < best) { const x = this._id(q, (c + b + this.nlon) % this.nlon); if (x) { best = a * a + b * b; id = x; } } }
    return id;
  }
  _id(r, c) { const want = r * this.nlon + c; let lo = this.row[r], hi = this.row[r + 1] - 1; while (lo <= hi) { const m = (lo + hi) >> 1, x = this.cells[m]; if (x === want) return this.region[m]; if (x < want) lo = m + 1; else hi = m - 1; } return 0; }
  name(lat, lon) { return this.names[this.regionAt(lat, lon)]; }
  // Middles of the cells of islands no larger than `most` cells, within `deg` of a place and with no other land near: a map may leave them out.
  islets(lat, lon, deg, most = 24) {
    const [r0, c0] = this.cell(lat, lon), dr = Math.round(deg / 0.05), dc = Math.min(3599, Math.round(dr / Math.max(0.15, Math.cos((lat * Math.PI) / 180)))), N = this.nlon, seen = new Set(), out = [];
    for (let r = Math.max(1, r0 - dr); r < Math.min(this.nlat - 1, r0 + dr); r++) for (let c = c0 - dc; c <= c0 + dc; c++) {
      const i = r * N + ((c % N) + N) % N; if (seen.has(i) || !this._bit(r, i % N)) continue; const all = [i], todo = [i]; seen.add(i);
      while (todo.length && all.length <= most) { const x = todo.pop(), y = Math.floor(x / N), z = x % N; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const k = (y + a) * N + (z + b + N) % N; if (y + a > 0 && y + a < this.nlat && !seen.has(k) && this._bit(y + a, k % N)) { seen.add(k); all.push(k); todo.push(k); } } }
      if (all.length > most) continue; const own = new Set(all); let alone = true;
      for (const x of all) { const y = Math.floor(x / N), z = x % N; for (let a = -4; a < 5 && alone; a++) for (let b = -4; b < 5; b++) { const k = (y + a) * N + (z + b + N) % N; if (y + a >= 0 && y + a < this.nlat && !own.has(k) && this._bit(y + a, k % N)) { alone = false; break; } } }
      if (alone) out.push(...all.map((k) => this.middle(k)));
    }
    return out;
  }
  // Towns within km of a place, the largest first: [[name, lat, lon, people], ...].
  near(lat, lon, km) { const k = Math.cos((lat * Math.PI) / 180); return this.towns.filter((t) => Math.hypot(t[1] - lat, (((t[2] - lon + 540) % 360) - 180) * k) * 111.2 < km); }
}

let held = null;
export function loadShore(base = "data/shore") {
  return (held ||= (async () => {
    let d; const b = await fetchLimited(`${base}/shore.json`, 512 * 1024); try { d = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(b)); } catch { fail("not valid JSON"); }
    validateShore(d); const z = await fetchLimited(`${base}/shore.bin.gz`, d.bytes); if (z.byteLength !== d.bytes || (await sha256Hex(z)) !== d.sha256) fail("checksum mismatch");
    return new Shore(d, new Uint8Array(await gunzipLimited(z, (d.nlat * d.nlon) / 8 + 2 * d.coast, "shore.bin.gz")));
  })().catch((e) => { held = null; throw e; }));
}
