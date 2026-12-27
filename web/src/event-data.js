// Past events: web/data/events/<id>/event.json and event.bin.gz, written and described by pelagos/events.py. The rules are the
// same there and here. An event is layers, each of a kind and with a voice (seen, forecast, computed, field), and scenes that use
// them. Nothing in this file knows what sort of event it is.
import { ArtifactError, gunzipLimited, sha256Hex } from "./artifact.js";
import { fetchLimited } from "./chunk.js";
import { Film } from "./drift-engine.js";

export const VOICES = ["seen", "forecast", "computed", "field"], SCENES = ["observe", "reconstruct", "experiment"];
export const KINDS = { shapes: ["rings", "points"], marks: ["points", "days"], paths: ["points", "alive"], film: ["values"], stations: [] };
const MOST = 8e6, TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/, need = (ok, what) => { if (!ok) throw new ArtifactError(`event: ${what}`); }, https = (u) => typeof u === "string" && u.startsWith("https://"), count = (x) => Number.isInteger(x) && x > 0, text = (x) => typeof x === "string" && x.length > 0 && x.length < 600;
export const hourOf = (t) => Date.parse(t) / 3.6e6;

export function validateEvent(d) {
  need(d?.format === "pelagos-event" && d.format_version === 1, "unsupported format"); const f = d.file; need(f && count(f.bytes) && f.bytes <= MOST && count(f.raw_bytes) && f.raw_bytes <= 4 * MOST && /^[0-9a-f]{64}$/.test(f.sha256) && typeof f.arrays === "object", "sizes or checksum"); let at = 0;
  for (const [name, a] of Object.entries(f.arrays)) { need(a?.at === at && Array.isArray(a.shape) && a.shape.length && a.shape.every(count), `${name}: place`); at += a.shape.reduce((x, y) => x * y, 1); } need(2 * at === f.raw_bytes, "arrays do not fill the file");
  need(text(d.title) && text(d.event) && [d.at?.lat, d.at?.lon, d.at?.far, ...(d.origin || [NaN])].every(Number.isFinite) && Array.isArray(d.layers) && d.layers.length < 60 && Array.isArray(d.scenes) && d.scenes.length > 0 && d.scenes.length < 9, "head"); const ids = {};
  for (const y of d.layers) {
    need(text(y?.id) && !ids[y.id], "a layer without a name of its own"); ids[y.id] = y; need(KINDS[y.kind] && VOICES.includes(y.voice) && (y.kind === "film") === (y.voice === "field"), `${y.id}: kind or voice`); need(text(y.title) && text(y.source) && https(y.url), `${y.id}: says not where it comes from`);
    need(KINDS[y.kind].every((a) => f.arrays[`${y.id}/${a}`]), `${y.id}: an array is missing`); need(y.voice !== "computed" || text(y.model), `${y.id}: computed, but by what?`); need(!y.items || Array.isArray(y.items), `${y.id}: items`);
    for (const t of [...(y.kind === "shapes" ? y.items.map((x) => x.t) : []), ...["start", "since"].filter((k) => k in y).map((k) => y[k])]) need(TIME.test(t), `${y.id}: a time that is none`); need(y.voice !== "forecast" || text(y.by) && y.items.every((x) => TIME.test(x.made)), `${y.id}: a forecast says when it was made`);
  }
  for (const s of d.scenes) {
    need(SCENES.includes(s?.type) && text(s.id) && text(s.name), "a scene of no known type"); const cases = s.cases || []; for (const name of [...(s.layers || []), ...cases.flatMap((c) => ["current", "wind"].filter((k) => k in c).map((k) => c[k])), ...cases.flatMap((c) => c.models || []).filter((m) => "layer" in m).map((m) => m.layer)]) need(ids[name], `${s.id}: no layer ${name}`);
    for (const c of cases) for (const k of ["begin", "after"]) need(ids[c[k]?.[0]]?.voice === "seen" && ids[c[k][0]].items[c[k][1]], `${s.id}: ${k} must be something seen`); need(s.type !== "reconstruct" || s.verdict?.length, `${s.id}: a reconstruction says how good it is`);
    need(text(s.press) && (s.type !== "reconstruct" || text(s.thing)) && (s.type !== "experiment" || (text(s.outside) && s.knob && ["label", "min", "max", "step", "real", "times", "digits", "unit"].every((k) => k in s.knob))), `${s.id}: words the page needs are missing`);
  }
  for (const h of d.harm || []) need(text(h?.what) && text(h.value) && https(h.url), "harm without a source"); need(d.limits?.length, "an event says what is not known"); return d;
}

// Read what the kinds need. Every layer gets what is drawn: places in degrees, times in hours since 1970.
const READ = {
  shapes(y, a, o) {
    const n = a.rings.v, p = a.points.v, rings = []; let k = 0; for (const m of n) { const r = []; let la = 0, lo = 0; need(m > 2 && 2 * (k + m) <= p.length, `${y.id}: rings`); for (const end = k + m; k < end; k++) { la += p[2 * k]; lo += p[2 * k + 1]; r.push([o[0] + la / 100, o[1] + lo / 100]); } rings.push(r); }
    y.items.forEach((x) => { need(Number.isInteger(x.first) && Number.isInteger(x.count) && x.first >= 0 && x.first + x.count <= rings.length, `${y.id}: rings`); x.h = hourOf(x.t); x.rings = rings.slice(x.first, x.first + x.count); });
  },
  marks(y, a, o) { const p = a.points.v, d = a.days, m = d.shape[1], t0 = hourOf(y.since); need(p.length === 2 * d.shape[0] && y.levels?.length === m, `${y.id}: marks`); y.marks = Array.from({ length: d.shape[0] }, (_, i) => ({ at: [o[0] + p[2 * i] / 1000, o[1] + p[2 * i + 1] / 1000], h: Array.from({ length: m }, (__, j) => { const x = d.v[i * m + j]; return x < 0 ? Infinity : t0 + 24 * x; }) })); },
  paths(y, a, o) { const [s, n, two] = a.points.shape; need(two === 2 && s > 1 && a.alive.v.length === 2 * n && count(y.step_h), `${y.id}: paths`); Object.assign(y, { n, steps: s, h: hourOf(y.start), at: (k, i) => (k < a.alive.v[2 * i] || k > a.alive.v[2 * i + 1] ? null : [o[0] + a.points.v[2 * (k * n + i)] / 1000, o[1] + a.points.v[2 * (k * n + i) + 1] / 1000]) }); },
  film(y, a) {
    const [s, two, r, c] = a.values.shape, g = y.grid, n = r * c, u = [], v = []; need(two === 2 && s > 1 && g?.nlat === r && g.nlon === c && [g.lat0, g.dlat, g.lon0, g.dlon, y.scale].every(Number.isFinite), `${y.id}: grid`);
    const one = (k) => Float64Array.from(a.values.v.subarray(k * n, (k + 1) * n), (x) => (x === -32768 ? NaN : x * y.scale)); for (let k = 0; k < s; k++) { u.push(one(2 * k)); v.push(one(2 * k + 1)); } y.film = new Film(u.map((_, k) => hourOf(y.start) + k * y.step_h), g, u, v);
  },
  stations(y) { need(y.items.length && y.items.every((x) => text(x.name) && [x.lat, x.lon].every(Number.isFinite) && [x.seen, x.computed].every((t) => t === null || Number.isFinite(t))), `${y.id}: stations`); },
};
export async function readEvent(d, z) {
  validateEvent(d); const f = d.file; need(z.byteLength === f.bytes && (await sha256Hex(z)) === f.sha256, "checksum mismatch"); const raw = new Uint8Array(await gunzipLimited(z, f.raw_bytes, "event.bin.gz")); need(raw.byteLength === f.raw_bytes, "wrong size"); const by = {};
  for (const [name, a] of Object.entries(f.arrays)) { const n = a.shape.reduce((x, y) => x * y, 1), o = 2 * a.at, v = new Int16Array(n); for (let i = 0; i < n; i++) v[i] = raw[o + i] | (raw[o + n + i] << 8); const [y, k] = name.split("/"); (by[y] ||= {})[k] = { v, shape: a.shape }; }
  const e = structuredClone(d), layers = {}; for (const y of e.layers) { READ[y.kind](y, by[y.id] || {}, e.origin); layers[y.id] = y; } return { ...e, layers };
}
const held = new Map();
export function loadEvent(id, base = "data/events") {
  if (!/^[a-z0-9-]{1,40}$/.test(id)) throw new ArtifactError("event: no such name"); const key = `${base}/${id}`; if (held.has(key)) return held.get(key);
  const p = (async () => { const b = await fetchLimited(`${key}/event.json`, 1e6); let d; try { d = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(b)); } catch { need(false, "not valid JSON"); } validateEvent(d); return readEvent(d, await fetchLimited(`${key}/event.bin.gz`, d.file.bytes)); })();
  held.set(key, p); p.catch(() => held.delete(key)); return p;
}
