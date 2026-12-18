// Fetch, verify and decode one chunk of a web derivative (pelagos/webpack.py). Runs in
// the decode worker, or on the main thread when workers are unavailable.
import { ArtifactError, gunzipLimited, sha256Hex } from "./artifact.js";

// Read a response body, refusing to buffer more than `limit` bytes.
export async function fetchLimited(url, limit, signal) {
  const r = await fetch(url, { signal, credentials: "omit", redirect: "error" });
  if (!r.ok) { const e = new ArtifactError(`${url.split("/").pop()}: HTTP ${r.status}`); e.transient = r.status >= 500 || r.status === 429; throw e; }
  const reader = r.body.getReader(), parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > limit) { await reader.cancel(); throw new ArtifactError(`${url.split("/").pop()}: larger than ${limit} bytes`); }
    parts.push(value);
  }
  if (parts.length === 1) return parts[0];
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.byteLength; }
  return out;
}

// Compressed bytes -> Int16Array, interleaved (nlat, nlon, 2): the layout of an RG16I
// texture. Length and SHA-256 are checked before anything is inflated.
export async function decodeChunk(raw, meta, nlat, nlon) {
  if (raw.byteLength !== meta.bytes) throw new ArtifactError(`${meta.file}: ${raw.byteLength} bytes, expected ${meta.bytes}`);
  if ((await sha256Hex(raw)) !== meta.sha256) throw new ArtifactError(`${meta.file}: checksum mismatch`);
  const n = nlat * nlon * 2;
  const b = new Uint8Array(await gunzipLimited(raw, 2 * n, meta.file));
  if (b.byteLength !== 2 * n) throw new ArtifactError(`${meta.file}: inflates to ${b.byteLength} bytes, expected ${2 * n}`);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) out[i] = b[i] | (b[n + i] << 8);   // undo the byte shuffle
  return out;
}

export async function loadChunk(url, meta, nlat, nlon, signal) {
  try {
    return await decodeChunk(await fetchLimited(url, meta.bytes, signal), meta, nlat, nlon);
  } catch (e) {
    // Network errors may pass; a wrong size, checksum or 4xx will not (never retried).
    e.transient ??= !(e instanceof ArtifactError);
    throw e;
  }
}
