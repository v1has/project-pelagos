// The static layers (web/data/layers, pelagos/layers.py): seafloor and geoid, sea height, wind
// power, stretching. Nothing is fetched until a visitor goes where a layer is needed; every
// file is checked against its pinned size and SHA-256 by the same decoder as the currents.
import { ArtifactError, validateGrid } from "./artifact.js";
import { coarseGrid } from "./webindex.js";
import { fetchLimited } from "./chunk.js";
import { int16Texture } from "./gl.js";

const MAX_INDEX = 64 * 1024, MAX_FILE = 8 * 1024 * 1024, MISSING = -32768;
const KINDS = ["observed", "reanalysis", "analysis", "compilation", "derived"];
const NAME = /^[a-z0-9_]{1,40}$/, SHA = /^[0-9a-f]{64}$/, TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const fail = (m) => { throw new ArtifactError(`layers: ${m}`); };
const obj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const keys = (x, want) => obj(x) && Object.keys(x).sort().join() === want;
const num = (x, lo, hi, int = false) => typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi && (!int || Number.isInteger(x));
const text = (x, n) => typeof x === "string" && x.length <= n;

// Mirrors validate_index in pelagos/layers.py.
export function validateLayers(ix) {
  if (!keys(ix, "format,format_version,layers") || ix.format !== "pelagos-layers" || ix.format_version !== 1) fail("unsupported format");
  if (!Array.isArray(ix.layers) || ix.layers.length < 1 || ix.layers.length > 32) fail("expected 1..32 layers");
  const seen = new Set();
  for (const la of ix.layers) {
    if (!keys(la, "channels,kind,levels,name,note,source,stats,title,valid")) fail("unexpected keys");
    if (!text(la.name, 40) || !NAME.test(la.name) || seen.has(la.name)) fail("invalid or duplicate name");
    seen.add(la.name);
    if (!KINDS.includes(la.kind)) fail("unknown kind");
    for (const k of ["title", "source", "note"]) if (!text(la[k], 600) || !la[k].trim()) fail(`${k} is required`);
    if (!Array.isArray(la.valid) || la.valid.length > 2 || !la.valid.every((t) => text(t, 20) && TIME.test(t))) fail("invalid times");
    if (!obj(la.stats) || Object.keys(la.stats).length > 40 || !Object.values(la.stats).every((v) => num(v, -1e12, 1e12))) fail("invalid stats");
    if (!Array.isArray(la.channels) || la.channels.length !== 2 ||
        !la.channels.every((c) => keys(c, "name,scale,units") && text(c.name, 40) && NAME.test(c.name) && text(c.units, 30) && num(c.scale, 1e-9, 1e6))) fail("invalid channels");
    if (!Array.isArray(la.levels) || la.levels.length < 1 || la.levels.length > 4) fail("expected 1..4 levels");
    const factors = new Set();
    for (const lv of la.levels) {
      if (!keys(lv, "bytes,factor,file,grid,sha256") || !num(lv.factor, 1, 16, true) || factors.has(lv.factor)) fail("invalid level");
      factors.add(lv.factor);
      validateGrid(lv.grid);
      if (lv.file !== `${la.name}.L${lv.factor}.bin.gz`) fail("unexpected file name");
      if (!num(lv.bytes, 20, MAX_FILE, true) || typeof lv.sha256 !== "string" || !SHA.test(lv.sha256)) fail("invalid size or checksum");
    }
    const base = la.levels.find((l) => l.factor === 1)?.grid;
    if (!base) fail("the full grid is required");
    for (const lv of la.levels) {
      const want = coarseGrid(base, lv.factor);
      for (const k of Object.keys(want)) if (Math.abs(lv.grid[k] - want[k]) > 1e-9) fail("grid does not match the factor");
    }
  }
  return ix;
}

// Weighted mean of the valid corners of a cell, as `pair` in earth.js: [a, b], or null where
// less than half of the weight is valid. The edges of these maps are drawn, so they are read
// the same way; numbers from the currents keep the stricter rule of sample.js.
export function samplePair(d, g, scales, lat, lon) {
  const row = Math.min(g.nlat - 1, Math.max(0, (lat - g.lat0) / g.dlat));
  const col = ((((lon - g.lon0) % 360) + 360) % 360) / g.dlon;
  const r0 = Math.min(g.nlat - 2, Math.floor(row)), fr = row - r0, c = Math.floor(col), fc = col - c;
  let a = 0, b = 0, wa = 0, wb = 0;
  for (const [r, cc, k] of [[r0, c, (1 - fr) * (1 - fc)], [r0, c + 1, (1 - fr) * fc], [r0 + 1, c, fr * (1 - fc)], [r0 + 1, c + 1, fr * fc]]) {
    const i = 2 * (r * g.nlon + (cc % g.nlon));
    if (d[i] !== MISSING) { a += k * d[i]; wa += k; }
    if (d[i + 1] !== MISSING) { b += k * d[i + 1]; wb += k; }
  }
  return wa < 0.5 && wb < 0.5 ? null : [wa >= 0.5 ? a / wa * scales[0] : NaN, wb >= 0.5 ? b / wb * scales[1] : NaN];
}

// For the picture only: the values of the last water carried on, cell by cell, to where the coast is drawn. The coast of a model
// is a stair of its own cells, and between it and the shore there would be a black edge that looks like land. What is read at
// a place (samplePair) stays as it was: no value where the model has none.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ON = new Set(["height", "push", "stretch"]), REACH = 0.75;      // the maps of the sea; how far, degrees
export function carriedOn(d, g, times) {
  const out = d.slice(), { nlat, nlon } = g; let left = [], two = false; for (let i = 1; i < d.length && !two; i += 2) two = d[i] !== MISSING && d[i] !== 0; for (let i = 0; i < nlat * nlon; i++) if (d[2 * i] === MISSING || (two && d[2 * i + 1] === MISSING)) left.push(i);
  for (let n = 0; n < times; n++) {
    const set = [], rest = [];
    for (const i of left) {
      const r = (i / nlon) | 0, c = i - r * nlon; let some = false;
      for (let k = 0; k < (two ? 2 : 1); k++) { if (out[2 * i + k] !== MISSING) continue; let sum = 0, w = 0; for (let y = r > 0 ? -1 : 0; y <= (r < nlat - 1 ? 1 : 0); y++) for (let x = -1; x <= 1; x++) { const v = out[2 * ((r + y) * nlon + ((c + x + nlon) % nlon)) + k]; if (v !== MISSING) { const q = x && y ? 1 : 2; sum += q * v; w += q; } } if (w) { set.push(2 * i + k, Math.round(sum / w)); some = true; } }
      if (!some) rest.push(i);
    }
    for (let j = 0; j < set.length; j += 2) out[set[j]] = set[j + 1]; left = rest;
  }
  return out;
}

// Beside a sea raised some 100 000 times the land has to rise too, or it would lie below the hills of the water. It cannot be at the same scale (a hill of 100 m would leave the
// picture): from the shore it climbs with the distance, over some 250 km, to HIGH metres of sea height. d: the sea as the model has it; full: the heights below the land, changed in place.
const HIGH = 0.95, SLOPE = 2.4;
export function ashore(d, full, { nlat, nlon, lat0, dlat }, scale) {
  const far = new Float32Array(nlat * nlon), end = SLOPE + 0.3; for (let i = 0; i < far.length; i++) far[i] = d[2 * i] === MISSING ? end : 0;
  const pass = (from, to, by, side) => { for (let r = from; r !== to; r += by) { const w = dlat * Math.max(0.05, Math.cos(((lat0 + r * dlat) * Math.PI) / 180)), x = Math.hypot(w, dlat), o = r - by, on = o >= 0 && o < nlat;
    for (let turn = 0, n = 2 * nlon; turn < n; turn++) { const c = side > 0 ? turn % nlon : nlon - 1 - (turn % nlon), i = r * nlon + c, a = (c - 1 + nlon) % nlon, b = (c + 1) % nlon; let v = far[i]; if (!v) continue; v = Math.min(v, far[r * nlon + (side > 0 ? a : b)] + w); if (on) v = Math.min(v, far[o * nlon + c] + dlat, far[o * nlon + a] + x, far[o * nlon + b] + x); far[i] = v; } } };
  pass(0, nlat, 1, 1); pass(nlat - 1, -1, -1, -1); pass(0, nlat, 1, -1); pass(nlat - 1, -1, -1, 1);
  for (let i = 0; i < far.length; i++) if (far[i]) { const x = clamp((far[i] - 0.3) / SLOPE, 0, 1); full[2 * i + 1] += Math.round((HIGH * x * x * (3 - 2 * x)) / scale); }
  return full;
}

// The heights of the sea carried on beneath the land, smoothly and for the shape only, or the raised sea would break off at every coast
// and tear the land into splinters. Means of ever larger cells are taken where there is water, and handed back down where there is none.
export function underLand(d, { nlat, nlon }) {
  const up = [{ h: nlat, w: nlon, v: new Float32Array(nlat * nlon), k: new Float32Array(nlat * nlon) }], full = up[0]; for (let i = 0; i < nlat * nlon; i++) if (d[2 * i] !== MISSING) { full.v[i] = d[2 * i]; full.k[i] = 1; }
  for (let a = full; a.h > 2 && a.w > 2; ) {
    const h = (a.h + 1) >> 1, w = (a.w + 1) >> 1, b = { h, w, v: new Float32Array(h * w), k: new Float32Array(h * w) };
    for (let r = 0; r < a.h; r++) for (let c = 0; c < a.w; c++) { const i = r * a.w + c, j = (r >> 1) * w + (c >> 1); if (a.k[i] > 0) { b.v[j] += a.v[i]; b.k[j] += 1; } }
    for (let j = 0; j < h * w; j++) if (b.k[j]) { b.v[j] /= b.k[j]; b.k[j] = 1; } up.push(b); a = b;
  }
  for (let n = up.length - 2; n >= 0; n--) {
    const a = up[n], b = up[n + 1]; for (let r = 0; r < a.h; r++) for (let c = 0; c < a.w; c++) {
      const i = r * a.w + c; if (a.k[i] > 0) continue; const y = clamp((r - 0.5) / 2, 0, b.h - 1), x = (c - 0.5) / 2, r0 = Math.min(b.h - 2, Math.floor(y)), c0 = Math.floor(x), fy = y - r0, fx = x - c0, at = (q, p) => b.v[q * b.w + ((p + b.w) % b.w)];
      a.v[i] = (at(r0, c0) * (1 - fx) + at(r0, c0 + 1) * fx) * (1 - fy) + (at(r0 + 1, c0) * (1 - fx) + at(r0 + 1, c0 + 1) * fx) * fy;
    }
  }
  const out = d.slice(); for (let i = 0; i < nlat * nlon; i++) out[2 * i + 1] = Math.round(full.v[i]); return out;
}

export class Layers {
  constructor(gl, pool, { base = "data/layers", coarse = false } = {}) {
    Object.assign(this, { gl, pool, base, coarse });
    this.items = new Map();       // name -> {entry, d, grid, tex, gridVec, dims, scales}
    this.busy = new Map();
    this.errors = new Map();
    this.entries = null;          // the index, once it is here
  }

  async index() {
    this._index ||= fetchLimited(`${this.base}/index.json`, MAX_INDEX).then((b) => {
      let ix;
      try { ix = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(b)); } catch { fail("not valid JSON"); }
      validateLayers(ix);
      this.entries = ix.layers;
      return ix;
    }).catch((e) => { this._index = null; throw e; });
    return this._index;
  }

  // Load a layer once. Phones stay on the coarse level where there is one; others see it first.
  load(name) {
    if (this.busy.has(name)) return this.busy.get(name);
    const p = (async () => {
      const entry = (await this.index()).layers.find((l) => l.name === name);
      if (!entry) fail(`no layer ${name}`);
      const levels = [...entry.levels].sort((a, b) => b.factor - a.factor), want = this.coarse ? levels.slice(0, 1) : levels;
      for (const lv of want) {
        const d = await this.pool.load(`${this.base}/${lv.file}`, { file: lv.file, bytes: lv.bytes, sha256: lv.sha256 }, lv.grid.nlat, lv.grid.nlon);
        const g = lv.grid, on = ON.has(name) ? carriedOn(d, g, Math.round(REACH / g.dlat)) : d, full = name === "height" ? ashore(d, underLand(on, g), g, entry.channels[0].scale) : null, tex = int16Texture(this.gl, g.nlon, g.nlat, full || on), old = this.items.get(name);
        this.items.set(name, { entry, d, full, grid: g, tex, gridVec: new Float32Array([g.lat0, g.dlat, g.lon0, g.dlon]), dims: [g.nlat, g.nlon],
          scales: entry.channels.map((c) => (full ? entry.channels[0].scale : c.scale)) });      // full: height once as it is, once carried on beneath the land
        if (old) this.gl.deleteTexture(old.tex);
      }
      this.errors.delete(name);
      return this.items.get(name);
    })();
    this.busy.set(name, p);
    p.catch((e) => { this.errors.set(name, `could not be loaded (${e.message})`); this.busy.delete(name); });      // may be asked for again
    return p;
  }

  get(name) { return this.items.get(name) || null; }
  stats() { return Object.fromEntries((this.entries || []).map((l) => [l.name, l.stats])); }
  // How high the drawn sea stands, also where land lies on it.
  shape(lat, lon) { const l = this.items.get("height"); return l ? samplePair(l.full, l.grid, l.scales, lat, lon)?.[1] ?? 0 : 0; }
  sample(name, lat, lon) { const l = this.items.get(name); return l ? samplePair(l.d, l.grid, l.scales, lat, lon) : null; }
}

// Earthquakes for the cross-section: a fixed list, validated like everything else.
export async function loadQuakes(url = "data/layers/quakes.json") {
  let d;
  try { d = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await fetchLimited(url, 1024 * 1024))); } catch (e) { if (e instanceof ArtifactError) throw e; fail("quakes: not valid JSON"); }
  if (!keys(d, "columns,events,first,format,format_version,last,source") || d.format !== "pelagos-quakes" || d.format_version !== 1 ||
      !TIME.test(d.first) || !TIME.test(d.last) || !text(d.source, 200) || !Array.isArray(d.events) || d.events.length > 20000 ||
      !d.events.every((e) => Array.isArray(e) && e.length === 4 && num(e[0], -90, 90) && num(e[1], -180, 180) && num(e[2], 0, 800) && num(e[3], 0, 10))) fail("quakes: unexpected content");
  return d;
}
