// Small pool of decode workers with a main-thread fallback.
import { loadChunk } from "./chunk.js";

export class DecodePool {
  constructor(size = Math.max(1, Math.min(2, (navigator.hardwareConcurrency || 2) - 1)), { useWorkers = true } = {}) {
    this.jobs = new Map();
    this.nextId = 1;
    this.workers = [];
    this.mode = "main";
    if (!useWorkers) return;
    try {
      for (let i = 0; i < size; i++) {
        const w = new Worker(new URL("./decode-worker.js", import.meta.url), { type: "module" });
        w.onmessage = (e) => this._reply(e.data);
        w.onerror = () => this._fallback();
        this.workers.push(w);
      }
      this.mode = "worker";
    } catch { this._fallback(); }
  }

  // Workers could not start (old browser, blocked by policy): decode on the main thread.
  _fallback() {
    if (this.mode === "main" && !this.workers.length) return;
    this.workers.forEach((w) => w.terminate());
    this.workers = []; this.mode = "main";
    for (const j of [...this.jobs.values()]) this._runMain(j);
  }

  _runMain(j) {
    loadChunk(j.m.url, j.m.meta, j.m.nlat, j.m.nlon, j.signal).then(j.resolve, j.reject).finally(() => this.jobs.delete(j.m.id));
  }

  _reply(r) {
    if (r.ready) return;
    const j = this.jobs.get(r.id);
    if (!j) return;
    this.jobs.delete(r.id);
    if (r.ok) j.resolve(r.data);
    else { const e = new Error(r.error); e.name = r.name; e.transient = r.transient; j.reject(e); }
  }

  load(url, meta, nlat, nlon, signal) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const m = { id, url: new URL(url, location.href).href, meta, nlat, nlon };
      const j = { m, resolve, reject, signal };
      this.jobs.set(id, j);
      if (!this.workers.length) return this._runMain(j);
      const w = this.workers[id % this.workers.length];
      signal?.addEventListener("abort", () => w.postMessage({ id, abort: true }), { once: true });
      w.postMessage(m);
    });
  }

  dispose() { this.workers.forEach((w) => w.terminate()); this.workers = []; }
}
