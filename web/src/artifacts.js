// Which forecast and which currents to open, and how. Prefers the streamed web derivative; a
// local research artifact without one is decoded whole, then served through the same interface.
import { loadManifest, loadField } from "./artifact.js";
import { loadWebIndex } from "./webindex.js";
import { StreamedField, WebProvider, WholeFieldProvider } from "./stream.js";

export const hoursOf = (iso) => Date.parse(iso) / 3.6e6;

// Returns {m, sources: {"name.role": StreamedField}}. budget: CPU and GPU cache sizes per field.
export async function openArtifact(gl, item, pool, budget, { onError, onStatus = () => {} }) {
  const base = `artifacts/${encodeURIComponent(item.id)}`, sources = {};
  let m;
  if (item.web) {
    m = await loadWebIndex(`${base}/web`);
    const provider = new WebProvider(`${base}/web`, pool);
    for (const f of m.fields)
      sources[`${f.name}.${f.role}`] = new StreamedField(gl, { provider, entry: f, grid: m.grid, levels: f.levels,
        times: m.valid_times.map(hoursOf), ...budget, onError: (e, info) => onError(f, e, info) });
  } else {
    m = await loadManifest(base);
    for (const e of m.fields) {
      onStatus(`loading ${m.artifact_id} · ${e.file}`);
      const field = await loadField(base, e);
      sources[`${e.name}.${e.role}`] = new StreamedField(gl, { provider: new WholeFieldProvider(field), entry: e, grid: m.grid,
        levels: [{ factor: 1, grid: m.grid }], times: m.valid_times.map(hoursOf), ...budget, onError: (x, info) => onError(e, x, info) });
    }
  }
  return { m, sources };
}

// The wind with most steps and the currents that overlap it most, unless the address names others.
export function pickArtifacts(cat, search = location.search) {
  const q = new URLSearchParams(search), has = (a, name) => a.fields.some((f) => f.name === name);
  const winds = cat.artifacts.filter((a) => has(a, "wind10m")).sort((a, b) => b.n_times - a.n_times);
  const oceans = cat.artifacts.filter((a) => has(a, "current_surface")).sort((a, b) => b.n_times - a.n_times);
  const byId = (k) => cat.artifacts.find((a) => a.id === q.get(k)) || null;
  const wind = q.get("wind") === "none" ? null : q.get("wind") ? byId("wind") : winds[0];
  let ocean = q.get("ocean") ? byId("ocean") : null;
  if (!q.get("ocean") && oceans.length) {
    const w0 = wind ? hoursOf(wind.first_time) : -Infinity, w1 = wind ? hoursOf(wind.last_time) : Infinity;
    const ov = (a) => Math.min(w1, hoursOf(a.last_time)) - Math.max(w0, hoursOf(a.first_time));
    ocean = [...oceans].sort((a, b) => ov(b) - ov(a) || b.n_times - a.n_times)[0];
  }
  return { wind, ocean };
}
