// Time-slice streaming of one vector field (docs/architecture.md, "Streaming").
//
// Only the steps around the playhead are held, as int16: decoded slices in a
// byte-budgeted CPU cache and RG16I textures in a byte-budgeted GPU cache. The coarsest
// level of every step is fetched in the background so any scrub shows something at
// once; the native grid then replaces it. Both ends of a time blend always come from
// the same level. Values are read from the native grid (inspector, experiments); only the inspector may
// show a coarser one meanwhile, and says so (sampleCoarser).
import { timeWeights, bilinear } from "./sample.js";
import { int16Texture } from "./gl.js";

const MB = 1024 * 1024;

// Chunks of a web derivative, through the decode pool.
export class WebProvider {
  constructor(base, pool) { this.base = base; this.pool = pool; this.netBytes = 0; }
  async load(level, t, signal) {
    const c = level.chunks[t];
    const d = await this.pool.load(`${this.base}/${c.file}`, c, level.grid.nlat, level.grid.nlon, signal);
    this.netBytes += c.bytes;
    return d;
  }
}

// A research artifact already decoded whole (local use without a web derivative).
export class WholeFieldProvider {
  constructor(field) { this.field = field; }
  async load(level, t) {
    const { data, nlat, nlon } = this.field, n = nlat * nlon, out = new Int16Array(2 * n);
    const ub = 2 * t * n, vb = ub + n;
    for (let i = 0; i < n; i++) { out[2 * i] = data[ub + i]; out[2 * i + 1] = data[vb + i]; }
    return out;
  }
}

export class StreamedField {
  // opts: {provider, entry, grid, times (hours), levels, cpuBudget, gpuBudget, displayFactor, concurrency, onError}
  constructor(gl, opts) {
    this.gl = gl;
    this.provider = opts.provider;
    this.entry = opts.entry;
    this.gridObj = opts.grid;
    this.times = opts.times;
    this.cpuBudget = opts.cpuBudget ?? 32 * MB;
    this.gpuBudget = opts.gpuBudget ?? 24 * MB;
    this.displayFactor = opts.displayFactor ?? 1;     // finest level drawn (memory-limited devices)
    this.concurrency = opts.concurrency ?? 3;
    this.onError = opts.onError || (() => {});
    this.so = new Float32Array([opts.entry.scale, opts.entry.offset || 0]);
    this.levels = [...opts.levels].sort((a, b) => a.factor - b.factor).map((l) => {
      const g = l.grid, raw = g.nlat * g.nlon * 4;
      return { ...l, raw, grid: g, gridVec: new Float32Array([g.lat0, g.dlat, g.lon0, g.dlon]), dims: [g.nlat, g.nlon],
               net: l.bytes_total ? l.bytes_total / opts.times.length : raw };
    });
    this.native = this.levels[0];
    const last = this.levels[this.levels.length - 1];
    this.preview = this.levels.length > 1 ? last : null;     // kept for every step, outside the budget
    this.cpu = new Map();      // "factor:t" -> Int16Array, in LRU order
    this.gpu = new Map();      // "factor:t" -> texture, in LRU order
    this.inflight = new Map();
    this.failed = new Map();   // key -> {n, until, fatal}
    this.queue = [];
    this.rate = 0;             // bytes/s, smoothed, while loading
    this.needNative = null;    // [i0, i1] requested by sample()
    this.shown = null;         // last bound {factor, i0, i1}
    this.stats = { loads: 0, uploads: 0, gpuBytes: 0, cpuBytes: 0, peakGpu: 0, peakCpu: 0 };
    this._plan = "";
  }

  key(l, t) { return `${l.factor}:${t}`; }
  has(l, t) { return this.cpu.has(this.key(l, t)) || this.gpu.has(this.key(l, t)); }
  covers(tH) { return tH >= this.times[0] - 1e-6 && tH <= this.times[this.times.length - 1] + 1e-6; }
  stepHours() { return this.times.length > 1 ? this.times[1] - this.times[0] : 1; }

  // Level to aim for: the finest allowed, or coarser while playback outruns the network.
  target(playing, speed) {
    const allowed = this.levels.filter((l) => l.factor >= this.displayFactor);
    if (!playing || !this.rate) return allowed[0];
    const need = (l) => (speed / this.stepHours()) * l.net * 1.3;
    return allowed.find((l) => need(l) <= this.rate) || allowed[allowed.length - 1];
  }

  // Decide what to load for time tH. Cheap; call every frame the field is in use.
  update(tH, { playing = false, speed = 0, all = false } = {}) {
    const [i0, i1, w] = timeWeights(this.times, tH), N = this.times.length;
    const goal = this.target(playing, speed);
    const nn = this.needNative;
    const plan = `${i0}:${i1}:${w === 0}:${goal.factor}:${playing}:${all}:${nn}`;
    if (plan === this._plan && !this._dirty) return;
    this._plan = plan; this._dirty = false;
    const want = [], add = (l, t) => { if (l && t >= 0 && t < N) want.push([l, t]); };
    if (this.preview) { add(this.preview, i0); add(this.preview, i1); }
    add(goal, i0); if (w > 0) add(goal, i1);
    if (nn) { add(this.native, nn[0]); add(this.native, nn[1]); }
    add(goal, i1);
    const ahead = playing ? 2 : 1;
    for (let k = 1; k <= ahead; k++) add(goal, playing ? (i1 + k) % N : i1 + k);
    if (this.preview) for (let k = 1; k < N; k++) { add(this.preview, i0 + k); add(this.preview, i0 - k); }
    if (all) for (let t = 0; t < N; t++) add(this.native, t);
    this.needed = new Set(want.slice(0, 8).map(([l, t]) => this.key(l, t)));
    const seen = new Set();
    this.queue = want.filter(([l, t]) => { const k = this.key(l, t); if (seen.has(k) || this.cpu.has(k)) return false; seen.add(k); return true; });
    const keep = new Set(this.queue.map(([l, t]) => this.key(l, t)));
    for (const [k, job] of this.inflight) if (!keep.has(k)) job.ctrl.abort();
    this._pump();
  }

  _pump() {
    const now = performance.now();
    for (const [l, t] of this.queue) {
      if (this.inflight.size >= this.concurrency) return;
      const k = this.key(l, t), bad = this.failed.get(k);
      if (this.inflight.has(k) || this.cpu.has(k) || (bad && (bad.fatal || now < bad.until))) continue;
      this._load(l, t, k);
    }
  }

  _load(l, t, k) {
    const ctrl = new AbortController(), began = performance.now();
    const p = this.provider.load(l, t, ctrl.signal).then((d) => {
      if (ctrl.signal.aborted && !this.needed?.has(k)) return;
      this.stats.loads++;
      const r = (l.net * this.concurrency) / Math.max(1e-3, (performance.now() - began) / 1000);
      this.rate = this.rate ? 0.7 * this.rate + 0.3 * r : r;
      this.failed.delete(k);
      this._put(l, k, d);
    }).catch((e) => {
      if (e.name === "AbortError" || ctrl.signal.aborted) return;
      const n = (this.failed.get(k)?.n || 0) + 1;
      const fatal = e.transient === false || n >= 4;      // integrity failures are never retried
      const wait = 1000 * 4 ** (n - 1);
      this.failed.set(k, { n, fatal, until: performance.now() + wait, error: e.message });
      if (!fatal) setTimeout(() => this._pump(), wait + 20);
      this.onError(e, { factor: l.factor, step: t, fatal });
    }).finally(() => { this.inflight.delete(k); this._dirty = true; this._pump(); });
    this.inflight.set(k, { ctrl, p });
  }

  _put(l, k, d) {
    this.cpu.set(k, d);
    this.stats.cpuBytes += d.byteLength;
    const pinned = (key) => (this.preview && key.startsWith(`${this.preview.factor}:`)) || this.needed?.has(key);
    const budgeted = () => { let s = 0; for (const [key, v] of this.cpu) if (!(this.preview && key.startsWith(`${this.preview.factor}:`))) s += v.byteLength; return s; };
    for (const key of [...this.cpu.keys()]) {
      if (budgeted() <= this.cpuBudget) break;
      if (pinned(key)) continue;
      this.stats.cpuBytes -= this.cpu.get(key).byteLength;
      this.cpu.delete(key);
    }
    this.stats.peakCpu = Math.max(this.stats.peakCpu, this.stats.cpuBytes);
  }

  _touch(map, k) { const v = map.get(k); map.delete(k); map.set(k, v); return v; }

  // Upload on first use only.
  _tex(l, t, protect) {
    const k = this.key(l, t);
    if (this.gpu.has(k)) return this._touch(this.gpu, k).tex;
    const d = this._touch(this.cpu, k);
    const tex = int16Texture(this.gl, l.dims[1], l.dims[0], d);
    this.gpu.set(k, { tex, bytes: l.raw });
    this.stats.uploads++; this.stats.gpuBytes += l.raw;
    for (const [key, v] of this.gpu) {
      if (this.stats.gpuBytes <= this.gpuBudget) break;
      if (key === k || protect.includes(key)) continue;
      this.gl.deleteTexture(v.tex); this.gpu.delete(key); this.stats.gpuBytes -= v.bytes;
    }
    this.stats.peakGpu = Math.max(this.stats.peakGpu, this.stats.gpuBytes);
    return tex;
  }

  // Finest level available for both ends of the blend, or null while nothing has arrived.
  bind(tH) {
    const [i0, i1, w] = timeWeights(this.times, tH);
    const single = w === 0 || i0 === i1;
    for (const l of this.levels) {
      if (l.factor < this.displayFactor) continue;
      if (!this.has(l, i0) || (!single && !this.has(l, i1))) continue;
      const protect = [this.key(l, i0), this.key(l, i1)];
      const f0 = this._tex(l, i0, protect), f1 = single ? f0 : this._tex(l, i1, protect);
      this.shown = { factor: l.factor, i0, i1, dlat: l.grid.dlat };
      return { f0, f1, w: single ? 0 : w, grid: l.gridVec, dims: l.dims, so: this.so, i0, i1, factor: l.factor };
    }
    this.shown = null;
    return null;
  }

  // Free GPU textures while the layer is hidden.
  releaseGPU() {
    for (const v of this.gpu.values()) this.gl.deleteTexture(v.tex);
    this.gpu.clear(); this.stats.gpuBytes = 0;
  }

  _at(d, l, lat, lon) {
    const nx = l.dims[1], sc = this.entry.scale, off = this.entry.offset || 0, miss = this.entry.missing;
    const get = (c) => (r, k) => { const x = d[2 * (r * nx + k) + c]; return x === miss ? NaN : x * sc + off; };
    return [bilinear(get(0), l.grid, lat, lon), bilinear(get(1), l.grid, lat, lon)];
  }

  // Native-grid value at one step, or null if that slice is not resident.
  sampleStep(t, lat, lon) {
    const d = this.cpu.get(this.key(this.native, t));
    return d ? this._at(d, this.native, lat, lon) : null;
  }

  // Native-grid value, linear in time; null while the slices load (they are requested).
  sample(tH, lat, lon) {
    const [i0, i1, w] = timeWeights(this.times, tH);
    if (String(this.needNative) !== String([i0, i1])) { this.needNative = [i0, i1]; this._dirty = true; }
    const a = this.sampleStep(i0, lat, lon);
    if (!a) return null;
    if (i0 === i1 || w === 0) return a;
    const b = this.sampleStep(i1, lat, lon);
    return b ? [a[0] * (1 - w) + b[0] * w, a[1] * (1 - w) + b[1] * w] : null;
  }
  // A stand-in while sample() returns null: {uv, dlat, failed} from the finest coarser level in
  // memory for both ends of the blend, else null. These are block means, so the caller must
  // label them. Near a coast the mean may be missing where the native grid has a value: also
  // null, never "no data". failed: the native slices will not come.
  sampleCoarser(tH, lat, lon) {
    const [i0, i1, w] = timeWeights(this.times, tH), ends = w === 0 || i0 === i1 ? [i0] : [i0, i1];
    for (const l of this.levels.slice(1)) {
      const d = ends.map((t) => this.cpu.get(this.key(l, t)));
      if (d.some((x) => !x)) continue;
      const a = this._at(d[0], l, lat, lon), b = d[1] ? this._at(d[1], l, lat, lon) : a;
      const uv = [a[0] * (1 - w) + b[0] * w, a[1] * (1 - w) + b[1] * w];
      return Number.isFinite(uv[0]) && Number.isFinite(uv[1])
        ? { uv, dlat: l.grid.dlat, failed: ends.some((t) => this.failed.get(this.key(this.native, t))?.fatal) } : null;
    }
    return null;
  }
  // From whatever level is already in memory, the finest first; asks for nothing. null: no
  // level is here yet. NaN: nothing at that level, which near a coast is not yet proof of no data.
  sampleResident(tH, lat, lon) {
    const [i0, i1, w] = timeWeights(this.times, tH), ends = w === 0 || i0 === i1 ? [i0] : [i0, i1];
    for (const l of this.levels) {
      const d = ends.map((t) => this.cpu.get(this.key(l, t)));
      if (d.some((x) => !x)) continue;
      const a = this._at(d[0], l, lat, lon), b = d[1] ? this._at(d[1], l, lat, lon) : a;
      return [a[0] * (1 - w) + b[0] * w, a[1] * (1 - w) + b[1] * w];
    }
    return null;
  }
  stopSampling() { if (this.needNative) { this.needNative = null; this._dirty = true; } }

  // Resolve when the native slices for these steps are resident (experiments, export).
  async ensureNative(steps) {
    const out = [];
    for (const t of steps) {
      const k = this.key(this.native, t);
      if (this.cpu.has(k)) { out.push(this.cpu.get(k)); continue; }
      const d = await this.provider.load(this.native, t);
      this._put(this.native, k, d);
      out.push(d);
    }
    return out;
  }

  dispose() { for (const j of this.inflight.values()) j.ctrl.abort(); this.queue = []; this.releaseGPU(); this.cpu.clear(); }
}
