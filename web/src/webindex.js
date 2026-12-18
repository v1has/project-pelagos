// Validation of an untrusted web index; mirrors pelagos/webpack.py validate_web_index
// (the browser suite checks that both agree on the same cases).
import { ArtifactError, validateManifest, validateGrid } from "./artifact.js";
import { fetchLimited } from "./chunk.js";

const MAX_INDEX = 1024 * 1024, MAX_CHUNK = 64 * 1024 * 1024;
const SHA = /^[0-9a-f]{64}$/;
const ENC = { dtype: "int16-le", layout: "nlat,nlon,2", filter: "byteshuffle2", compression: "gzip", missing: -32768 };
const V1_KEYS = ["file", "dtype", "compression", "shape", "sha256_uncompressed"];
const fail = (m) => { throw new ArtifactError(m); };
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;

export function coarseGrid(g, f) {
  if (f === 1) return { ...g };
  return { lat0: g.lat0 + (g.dlat * (f - 1)) / 2, dlat: g.dlat * f, nlat: Math.floor(g.nlat / f),
           lon0: g.lon0 + (g.dlon * (f - 1)) / 2, dlon: g.dlon * f, nlon: Math.floor(g.nlon / f) };
}

export function validateWebIndex(ix) {
  if (!isObj(ix)) fail("index: expected an object");
  if (ix.format !== "pelagos-web" || ix.format_version !== 1) fail("unsupported web format/version");
  const enc = ix.encoding;
  if (!isObj(enc) || Object.keys(enc).length !== Object.keys(ENC).length || Object.entries(ENC).some(([k, v]) => enc[k] !== v))
    fail("unsupported encoding");
  const d = ix.derived_from;
  if (!isObj(d) || typeof d.manifest_sha256 !== "string" || !SHA.test(d.manifest_sha256)) fail("derived_from.manifest_sha256 missing");
  if (d.builder !== undefined && (typeof d.builder !== "string" || d.builder.length > 100)) fail("derived_from.builder");
  if (!Array.isArray(ix.fields) || !ix.fields.length) fail("fields: expected a list");
  const nt = Array.isArray(ix.valid_times) ? ix.valid_times.length : 0;
  validateGrid(ix.grid);
  const g = ix.grid;
  // The research-level keys go through the manifest validator on a v1-shaped view.
  const { format, format_version, derived_from, encoding, fields, ...shadow } = ix;
  shadow.format = "pelagos-artifact"; shadow.format_version = 1;
  shadow.fields = fields.map((f) => {
    if (!isObj(f)) fail("field: expected an object");
    for (const k of V1_KEYS) if (k in f) fail(`field: research-format key ${k} not allowed in a web index`);
    if (!Array.isArray(f.levels)) fail("field.levels: expected a list");
    const rf = f.research_file;
    if (!isObj(rf) || typeof rf.sha256_uncompressed !== "string" || !SHA.test(rf.sha256_uncompressed)) fail("field.research_file invalid");
    const { levels, research_file, ...v1 } = f;
    return { ...v1, file: `${f.name}.${f.role}.i16.gz`, dtype: "int16-le", compression: "gzip",
             shape: [nt, 2, g.nlat, g.nlon], sha256_uncompressed: rf.sha256_uncompressed };
  });
  validateManifest(shadow);
  for (const f of fields) {
    if (f.levels.length < 1 || f.levels.length > 4) fail("levels: expected 1..4");
    const seen = new Set();
    for (const lv of f.levels) {
      if (!isObj(lv) || !int(lv.factor, 1, 16) || seen.has(lv.factor)) fail("level.factor invalid or duplicate");
      seen.add(lv.factor);
      validateGrid(lv.grid);
      const want = coarseGrid(g, lv.factor);
      for (const k of Object.keys(want)) if (Math.abs(lv.grid[k] - want[k]) > 1e-9) fail(`level ${lv.factor}: grid does not match the factor`);
      if (!Array.isArray(lv.chunks) || lv.chunks.length !== nt) fail(`level ${lv.factor}: expected one chunk per valid time`);
      lv.chunks.forEach((c, t) => {
        if (!isObj(c) || Object.keys(c).sort().join() !== "bytes,file,sha256") fail(`chunk ${t}: expected file, bytes, sha256`);
        if (c.file !== `${f.name}.${f.role}.L${lv.factor}.${String(t).padStart(4, "0")}.bin.gz`) fail(`chunk ${t}: unexpected file name`);
        if (!int(c.bytes, 20, MAX_CHUNK)) fail(`chunk ${t}: invalid size`);
        if (typeof c.sha256 !== "string" || !SHA.test(c.sha256)) fail(`chunk ${t}: invalid sha256`);
      });
      if (!int(lv.bytes_total, 0, 1e12)) fail("level.bytes_total invalid");
      for (const k of Object.keys(lv)) if (!["factor", "grid", "chunks", "bytes_total", "degradation"].includes(k)) fail("level: unexpected key");
      if (lv.degradation !== undefined) {
        if (!isObj(lv.degradation)) fail("level.degradation");
        for (const v of Object.values(lv.degradation))
          if (!(Number.isFinite(v) || (isObj(v) && Object.values(v).every(Number.isFinite)))) fail("level.degradation");
      }
    }
    if (!seen.has(1)) fail("levels: the native grid (factor 1) is required");
  }
}

export function parseWebIndexBytes(bytes) {
  if (bytes.byteLength > MAX_INDEX) fail("index too large");
  let ix;
  try { ix = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { fail("index is not valid JSON"); }
  validateWebIndex(ix);
  return ix;
}

export async function loadWebIndex(base) {
  return parseWebIndexBytes(await fetchLimited(`${base}/index.json`, MAX_INDEX));
}
