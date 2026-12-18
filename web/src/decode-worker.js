// Module worker: fetch + verify + inflate + unshuffle off the main thread.
import { loadChunk } from "./chunk.js";

const running = new Map();
self.onmessage = async ({ data: m }) => {
  if (m.abort) { running.get(m.id)?.abort(); return; }
  const ctrl = new AbortController();
  running.set(m.id, ctrl);
  try {
    const out = await loadChunk(m.url, m.meta, m.nlat, m.nlon, ctrl.signal);
    self.postMessage({ id: m.id, ok: true, data: out }, [out.buffer]);
  } catch (e) {
    self.postMessage({ id: m.id, ok: false, name: e.name, error: String(e.message || e), transient: e.transient });
  } finally { running.delete(m.id); }
};
self.postMessage({ ready: true });
