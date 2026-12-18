// Reader for Pelagos forecast artifacts (docs/data-format.md). Mirrors the validation
// rules of pelagos/artifact.py so a malformed or tampered artifact is rejected here too.

import { sha256HexJS } from "./sha256.js";

const FORMAT = "pelagos-artifact";
const FORMAT_VERSION = 1;
const ID_RE = /^[a-z0-9][a-z0-9._-]{2,95}$/;
const NAME_RE = /^[a-z0-9_]{1,40}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const SHA_RE = /^[0-9a-f]{64}$/;
const KEY_RE = /^[A-Za-z0-9_.-]{1,64}$/;
const KINDS = new Set(["observed", "reanalysis", "analysis", "external_forecast", "local_prediction"]);
const MODES = new Set(["historical", "live"]);
const MISSING = -32768;
export const LIMITS = {
  manifestBytes: 256 * 1024, times: 2000, fields: 16, gridCells: 16_000_000, fieldBytes: 512 * 1024 * 1024,
};
const PER_STEP_KEYS = new Set(["tau_hours", "hycom_time_index"]);
const FIELD_KEYS = new Set(["name", "role", "kind", "units", "components", "file", "dtype", "compression", "shape",
  "scale", "offset", "missing", "sha256_uncompressed", "source", "description", "max_speed"]);

export class ArtifactError extends Error {}

// Mirrors pelagos/artifact.py validate_manifest (the browser suite cross-checks both on
// the same cases). Untrusted input: every value is type-checked and bounded.
const fail = (msg) => { throw new ArtifactError(msg); };
const isNum = (x) => typeof x === "number" && Number.isFinite(x);
function num(x, what, lo = -Infinity, hi = Infinity, integer = false) {
  if (!isNum(x) || (integer && !Number.isInteger(x))) fail(`${what}: expected a number`);
  if (x < lo || x > hi) fail(`${what}: ${x} outside [${lo}, ${hi}]`);
  return x;
}
function str(x, what, maxLen) {
  if (typeof x !== "string") fail(`${what}: expected a string`);
  if (x.length > maxLen) fail(`${what}: longer than ${maxLen} characters`);
  return x;
}
function iso(x, what) {
  if (typeof x !== "string" || !ISO_RE.test(x) || !Number.isFinite(Date.parse(x))) fail(`${what}: expected YYYY-MM-DDTHH:MM:SSZ`);
  return Date.parse(x);
}
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
function metadata(x, what, depth = 0) {
  if (depth > 5) fail(`${what}: nested too deeply`);
  if (x === null || typeof x === "boolean") return;
  if (typeof x === "number") num(x, what);
  else if (typeof x === "string") str(x, what, 500);
  else if (Array.isArray(x)) {
    if (x.length > LIMITS.times * 2) fail(`${what}: list too long`);
    x.forEach((v, i) => metadata(v, `${what}[${i}]`, depth + 1));
  } else if (isObj(x)) {
    const keys = Object.keys(x);
    if (keys.length > 200) fail(`${what}: too many keys`);
    for (const k of keys) { if (!KEY_RE.test(k)) fail(`${what}: invalid key`); metadata(x[k], `${what}.${k}`, depth + 1); }
  } else fail(`${what}: unsupported type`);
}

export function validateGrid(g) {
  if (!isObj(g)) fail("grid: expected an object");
  for (const k of ["lat0", "dlat", "nlat", "lon0", "dlon", "nlon"]) if (!(k in g)) fail(`grid.${k} missing`);
  const nlat = num(g.nlat, "grid.nlat", 2, 20000, true), nlon = num(g.nlon, "grid.nlon", 2, 40000, true);
  if (nlat * nlon > LIMITS.gridCells) fail("grid has too many cells");
  const lat0 = num(g.lat0, "grid.lat0", -90, 90), dlat = num(g.dlat, "grid.dlat", 1e-6, 180);
  num(g.lon0, "grid.lon0", -360, 360);
  const dlon = num(g.dlon, "grid.dlon", 1e-6, 360);
  if (lat0 + dlat * (nlat - 1) > 90 + 1e-6) fail("grid extends beyond 90 N");
  if (dlon * nlon > 360 + 1e-6) fail("grid wraps more than 360 degrees of longitude");
  return g;
}

export function validateManifest(m) {
  if (!isObj(m)) fail("manifest: expected an object");
  if (m.format !== FORMAT || m.format_version !== FORMAT_VERSION) fail("unsupported artifact format/version");
  if (typeof m.artifact_id !== "string" || !ID_RE.test(m.artifact_id)) fail("invalid artifact id");
  str(m.title ?? "", "title", 200);
  if (!MODES.has(m.mode)) fail("invalid mode");
  if (!isObj(m.model ?? {})) fail("model: expected an object");
  metadata(m.model ?? {}, "model");
  iso(m.init_time, "init_time");
  const times = m.valid_times;
  if (!Array.isArray(times) || times.length < 1 || times.length > LIMITS.times) fail("valid_times: bad length");
  const parsed = times.map((t, i) => iso(t, `valid_times[${i}]`));
  for (let i = 1; i < parsed.length; i++) if (!(parsed[i] > parsed[i - 1])) fail("valid_times must be strictly increasing");
  if (!("grid" in m)) fail("grid missing");
  const g = validateGrid(m.grid), nt = times.length;
  if (!Array.isArray(m.fields) || m.fields.length < 1 || m.fields.length > LIMITS.fields) fail("fields: bad length");
  const seen = new Set();
  m.fields.forEach((f, i) => {
    const w = `fields[${i}]`;
    if (!isObj(f)) fail(`${w}: expected an object`);
    for (const k of FIELD_KEYS) if (k !== "max_speed" && k !== "description" && !(k in f)) fail(`${w}: missing ${k}`);
    if (typeof f.name !== "string" || !NAME_RE.test(f.name) || typeof f.role !== "string" || !NAME_RE.test(f.role))
      fail(`${w}: name/role must match [a-z0-9_]{1,40}`);
    const key = `${f.name}.${f.role}`;
    if (seen.has(key)) fail(`${w}: duplicate field ${key}`);
    seen.add(key);
    if (!KINDS.has(f.kind)) fail(`${w}: invalid data kind`);
    str(f.units, `${w}.units`, 40);
    if (!Array.isArray(f.components) || f.components.length !== 2 || f.components[0] !== "u_east" || f.components[1] !== "v_north")
      fail(`${w}: components must be [u_east, v_north]`);
    if (f.file !== `${f.name}.${f.role}.i16.gz`) fail(`${w}: file must be ${f.name}.${f.role}.i16.gz`);
    if (f.dtype !== "int16-le" || f.compression !== "gzip") fail(`${w}: unsupported dtype/compression`);
    const sh = f.shape;
    if (!Array.isArray(sh) || sh.length !== 4 || sh[0] !== nt || sh[1] !== 2 || sh[2] !== g.nlat || sh[3] !== g.nlon)
      fail(`${w}: shape does not match grid/times`);
    num(f.scale, `${w}.scale`, 1e-9, 1e6);
    num(f.offset, `${w}.offset`, -1e9, 1e9);
    if (f.missing !== MISSING) fail(`${w}: missing value must be ${MISSING}`);
    if (typeof f.sha256_uncompressed !== "string" || !SHA_RE.test(f.sha256_uncompressed)) fail(`${w}: invalid sha256`);
    str(f.source, `${w}.source`, 500);
    str(f.description ?? "", `${w}.description`, 2000);
    if (f.max_speed !== undefined && f.max_speed !== null) num(f.max_speed, `${w}.max_speed`, 0, 1e4);
    for (const [k, v] of Object.entries(f)) {
      if (FIELD_KEYS.has(k)) continue;
      if (PER_STEP_KEYS.has(k)) {
        if (!Array.isArray(v) || v.length !== nt) fail(`${w}.${k}: expected one value per valid time`);
        v.forEach((x, j) => num(x, `${w}.${k}[${j}]`));
      } else if (!KEY_RE.test(k)) fail(`${w}: invalid key`);
      else metadata(v, `${w}.${k}`, 1);
    }
    if (nt * 2 * g.nlat * g.nlon * 2 > LIMITS.fieldBytes) fail(`${w}: field too large`);
  });
  for (const k of ["metrics", "run"]) {
    if (!isObj(m[k] ?? {})) fail(`${k}: expected an object`);
    metadata(m[k] ?? {}, k);
  }
  for (const [k, nMax] of [["attribution", 20], ["notes", 50]]) {
    const v = m[k] ?? [];
    if (!Array.isArray(v) || v.length > nMax) fail(`${k}: expected a list of at most ${nMax} strings`);
    v.forEach((x, j) => str(x, `${k}[${j}]`, 1000));
  }
  return m;
}

// Parse untrusted manifest bytes with a size cap.
export function parseManifestBytes(bytes) {
  if (bytes.byteLength > LIMITS.manifestBytes) fail(`manifest larger than ${LIMITS.manifestBytes} bytes`);
  let m;
  try { m = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch (e) { fail(`manifest is not valid JSON: ${e.message}`); }
  return validateManifest(m);
}

export async function loadManifest(base) {
  const r = await fetch(`${base}/manifest.json`);
  if (!r.ok) throw new ArtifactError(`manifest ${r.status}`);
  return parseManifestBytes(new Uint8Array(await r.arrayBuffer()));
}

const LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

// WebCrypto where available (secure contexts); otherwise the plain-JS digest. Never skip.
export async function sha256Hex(buf, { forceJS = false } = {}) {
  if (!forceJS && globalThis.crypto?.subtle) {
    const h = await crypto.subtle.digest("SHA-256", buf);
    return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  return sha256HexJS(new Uint8Array(buf));
}

// Inflate gzip bytes, refusing to produce more than `limit` bytes (decompression bombs
// are aborted mid-stream, not after they have filled memory).
export async function gunzipLimited(raw, limit, what = "payload") {
  const reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  const out = new Uint8Array(limit);
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (n + value.byteLength > limit) {
      await reader.cancel();
      throw new ArtifactError(`${what}: inflates beyond the declared ${limit} bytes`);
    }
    out.set(value, n);
    n += value.byteLength;
  }
  return n === limit ? out.buffer : out.buffer.slice(0, n);
}

// Decode one field payload (gzip or already-inflated bytes) and verify it.
// Returns {entry, data: Int16Array (T,2,nlat,nlon), T, nlat, nlon}.
export async function decodeField(raw, entry) {
  let buf;
  const [T, C, ny, nx] = entry.shape;
  const expected = T * C * ny * nx * 2;
  // Servers may already have removed the gzip layer (Content-Encoding); detect by magic.
  if (raw[0] === 0x1f && raw[1] === 0x8b) buf = await gunzipLimited(raw, expected, entry.file);
  else buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  if (buf.byteLength !== expected)
    throw new ArtifactError(`${entry.file}: expected ${expected} bytes, got ${buf.byteLength}`);
  if ((await sha256Hex(buf)) !== entry.sha256_uncompressed)
    throw new ArtifactError(`${entry.file}: checksum mismatch`);
  let data = new Int16Array(buf);
  if (!LITTLE_ENDIAN) {
    const dv = new DataView(buf);
    data = Int16Array.from({ length: data.length }, (_, i) => dv.getInt16(2 * i, true));
  }
  return { entry, data, T, nlat: ny, nlon: nx };
}

export async function loadField(base, entry) {
  const r = await fetch(`${base}/${entry.file}`);
  if (!r.ok) throw new ArtifactError(`${entry.file}: ${r.status}`);
  return decodeField(new Uint8Array(await r.arrayBuffer()), entry);
}

// Fill an RGBA Float32 texture buffer for step t: (u, v, valid, 0).
export function stepToRGBA(field, t, out) {
  const { data, nlat, nlon, entry } = field;
  const n = nlat * nlon, s = entry.scale, o = entry.offset || 0, miss = entry.missing;
  const ub = (t * 2) * n, vb = (t * 2 + 1) * n;
  for (let i = 0; i < n; i++) {
    const a = data[ub + i], b = data[vb + i];
    const ok = a !== miss && b !== miss;
    out[4 * i] = ok ? a * s + o : 0;
    out[4 * i + 1] = ok ? b * s + o : 0;
    out[4 * i + 2] = ok ? 1 : 0;
    out[4 * i + 3] = 0;
  }
  return out;
}
