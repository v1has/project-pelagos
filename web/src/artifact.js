// Reader for Pelagos forecast artifacts (docs/data-format.md). Mirrors the validation
// rules of pelagos/artifact.py so a malformed or tampered artifact is rejected here too.

const FORMAT = "pelagos-artifact";
const FORMAT_VERSION = 1;
const ID_RE = /^[a-z0-9][a-z0-9._-]{2,95}$/;
const KINDS = new Set(["observed", "reanalysis", "analysis", "external_forecast", "local_prediction"]);
const MODES = new Set(["historical", "live"]);
const MAX_FIELD_BYTES = 512 * 1024 * 1024;

export class ArtifactError extends Error {}

export function validateManifest(m) {
  if (m.format !== FORMAT || m.format_version !== FORMAT_VERSION)
    throw new ArtifactError("unsupported artifact format/version");
  if (!ID_RE.test(String(m.artifact_id || ""))) throw new ArtifactError("invalid artifact id");
  if (!MODES.has(m.mode)) throw new ArtifactError("invalid mode");
  const g = m.grid, nt = Array.isArray(m.valid_times) ? m.valid_times.length : 0;
  if (!g || nt < 1 || !Number.isInteger(g.nlat) || !Number.isInteger(g.nlon) ||
      g.nlat < 2 || g.nlon < 2 || !Number.isFinite(g.dlat) || !Number.isFinite(g.dlon) ||
      g.dlat === 0 || g.dlon === 0)
    throw new ArtifactError("invalid grid or valid_times");
  if (nt * 2 * g.nlat * g.nlon * 2 > MAX_FIELD_BYTES)
    throw new ArtifactError("field too large");
  for (const f of m.fields) {
    if (!KINDS.has(f.kind)) throw new ArtifactError("invalid data kind");
    const name = String(f.file || "");
    if (name.includes("/") || name.includes("\\") || name.startsWith(".") || !name.endsWith(".i16.gz"))
      throw new ArtifactError(`invalid field file name ${name}`);
    const [t, c, ny, nx] = f.shape;
    if (t !== nt || c !== 2 || ny !== g.nlat || nx !== g.nlon)
      throw new ArtifactError(`field ${name} shape does not match grid/times`);
  }
  return m;
}

export async function loadManifest(base) {
  const r = await fetch(`${base}/manifest.json`);
  if (!r.ok) throw new ArtifactError(`manifest ${r.status}`);
  return validateManifest(await r.json());
}

const LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

async function sha256Hex(buf) {
  const h = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Decode one field payload (gzip or already-inflated bytes) and verify it.
// Returns {entry, data: Int16Array (T,2,nlat,nlon), T, nlat, nlon}.
export async function decodeField(raw, entry) {
  const [T, C, ny, nx] = entry.shape;
  const expected = T * C * ny * nx * 2;
  if (!Number.isFinite(expected) || expected <= 0 || expected > MAX_FIELD_BYTES)
    throw new ArtifactError(`${entry.file}: declared shape exceeds size ceiling`);
  let buf;
  // Servers may already have removed the gzip layer (Content-Encoding); detect by magic.
  if (raw[0] === 0x1f && raw[1] === 0x8b) {
    const ds = new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"));
    buf = await new Response(ds).arrayBuffer();
  } else {
    buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  }
  if (buf.byteLength !== expected)
    throw new ArtifactError(`${entry.file}: expected ${expected} bytes, got ${buf.byteLength}`);
  if (entry.sha256_uncompressed) {
    if (!globalThis.crypto?.subtle)
      throw new ArtifactError("SHA-256 verification unavailable in non-secure context");
    if ((await sha256Hex(buf)) !== entry.sha256_uncompressed)
      throw new ArtifactError(`${entry.file}: checksum mismatch`);
  }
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
