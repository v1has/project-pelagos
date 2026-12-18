// Precomputed drifter comparison (scripts/compare_drifters.py), validated before use.
import { ArtifactError } from "./artifact.js";
import { fetchLimited } from "./chunk.js";

const MAX = 8 * 1024 * 1024;
const fail = (m) => { throw new ArtifactError(`drifters: ${m}`); };
const num = (x, lo, hi) => typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi;

export function parseDrifters(d) {
  if (d === null || typeof d !== "object" || d.format !== "pelagos-drifters" || d.format_version !== 1) fail("unsupported format");
  const t0 = Date.parse(d.start) / 3.6e6;
  if (!Number.isFinite(t0) || !num(d.step_hours, 1, 24) || !Number.isInteger(d.steps) || !num(d.steps, 2, 1000)) fail("bad time axis");
  if (!num(d.depth_m, 0, 5000) || typeof d.observed !== "string" || typeof d.model !== "string") fail("missing source");
  if (!Array.isArray(d.drifters) || !d.drifters.length || d.drifters.length > 5000) fail("expected a list of drifters");
  const s = d.summary?.leads?.["72"];
  if (!s || !num(s.cases, 1, 1e6) || !["evolving", "frozen", "stay"].every((k) => num(s.median_km?.[k], 0, 2e4)) ||
      ![s.frozen_minus_evolving_km, s.stay_minus_evolving_km].every((g) => num(g?.median, -2e4, 2e4) && Array.isArray(g.ci95) &&
        g.ci95.length === 2 && g.ci95.every((x) => num(x, -2e4, 2e4)))) fail("missing 72 h summary");
  // A track ends at its first missing position; nothing is drawn beyond a gap.
  const track = (a) => {
    if (!Array.isArray(a) || a.length !== d.steps) fail("track length");
    const out = [];
    for (let k = 0; k < a.length && a[k] !== null; k++) {
      if (!Array.isArray(a[k]) || a[k].length !== 2 || !num(a[k][0], -90, 90) || !num(a[k][1], -180, 180)) fail("position out of range");
      out.push({ tH: t0 + k * d.step_hours, lat: a[k][0], lon: a[k][1] });
    }
    return out;
  };
  const drifters = d.drifters.map((x) => {
    if (typeof x?.id !== "string" || !/^[0-9A-Za-z]{1,20}$/.test(x.id)) fail("bad id");
    const o = { id: x.id, observed: track(x.observed), evolving: track(x.evolving), frozen: track(x.frozen) };
    if (o.observed.length !== d.steps) fail("an observed track has gaps");
    return o;
  });
  return { t0, t1: t0 + (d.steps - 1) * d.step_hours, depth_m: d.depth_m, observed: d.observed, model: d.model, summary: d.summary, drifters };
}

export async function loadDrifters(url) {
  const buf = await fetchLimited(url, MAX);
  let d;
  try { d = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buf)); } catch { fail("not valid JSON"); }
  return parseDrifters(d);
}
