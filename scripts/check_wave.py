"""The page's own solver of the wave of 2011 (web/src/wave.js) on this machine's graphics card, for 30 hours at every buoy.

    python scripts/check_wave.py            # cells of 0.2 degrees, as on the page: data/arrivals/wave/page.json
    python scripts/check_wave.py fine FILE  # 0.1 degrees, FILE: earth_relief_06m_g.grd (SRTM15+): page1.json
    python research/arrivals/wave.py page   # compares both with the reference: docs/experiments/arrivals-wave-page.json
"""

from __future__ import annotations

import base64
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]; sys.path[:0] = [str(ROOT / "scripts"), str(ROOT / "research" / "arrivals")]
import wave as W  # noqa: E402  (research/arrivals/wave.py)
from chrome import Chrome  # noqa: E402
from run_browser_tests import serve  # noqa: E402

SETUP = """(async () => { const [{ Wave }, { lifter }, L] = await Promise.all([import('/src/wave.js'), import('/src/tsunami.js'), import('/src/layers.js')]);
  const gl = document.createElement('canvas').getContext('webgl2'); gl.getExtension('EXT_color_buffer_float'); let ground; if (FINE) { const s = atob(window.__fine.join('')), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); const z = new Int16Array(b.buffer), d = new Int16Array(2 * z.length); z.forEach((v, i) => (d[2 * i] = v)); ground = { d, scales: [1], grid: GRID }; } else ground = await GROUND;
  const w = new Wave(gl, ground), d = await (await fetch('/data/shores/wave.json')).json(), l = lifter(d.lift); w.watch(PLACES, EVERY); w.lift(l.up, l.box, l.step); window.__w = w; return [w.n, w.rows, w.dt, w.ok, w.volume / 1e9]; })()"""


def main() -> int:
    fine = sys.argv[1:2] == ["fine"]; at = W.buoys(); ids = sorted(at); srv = serve(); t0 = time.time(); c = Chrome()
    try:
        c.goto(f"http://127.0.0.1:{srv.server_port}/sea-level/"); c.wait("document.readyState === 'complete'"); js = SETUP.replace("FINE", "true" if fine else "false").replace("PLACES", json.dumps([at[i][1:] for i in ids])).replace("EVERY", "4" if fine else "2")
        if fine:
            import netCDF4
            import numpy as np
            with netCDF4.Dataset(sys.argv[2]) as d:
                la, lo, z = d["lat"][:].filled(), d["lon"][:-1].filled(), np.rint(d["z"][:, :-1].filled(0)).astype("<i2")
            s = base64.b64encode(z.tobytes()).decode(); c.eval("window.__fine = [], 1"); n = 3 * 2**19 * 4 // 3
            for i in range(0, len(s), n):
                c.eval(f"window.__fine.push({json.dumps(s[i:i + n])})")
            js = js.replace("GRID", json.dumps({"lat0": float(la[0]), "dlat": float(la[1] - la[0]), "nlat": len(la), "lon0": float(lo[0]), "dlon": float(lo[1] - lo[0]), "nlon": len(lo)}))
        else:
            js = js.replace("GRID", "null")
        js = js.replace("await GROUND", "await (async () => { const { DecodePool } = await import('/src/decode-pool.js'), a = new L.Layers(gl, new DecodePool(), { base: '/data/layers' }); return a.load('ground'); })()"); print(c.eval(js))
        while c.eval("(() => { const w = window.__w; for (let i = 0; i < 60 && w.t < 30 * 3600; i++) w.run(1); w.gl.finish(); w.collect(true); return w.t < 30 * 3600; })()"):
            pass
        out = c.eval("({ each: __w.each, dt: __w.dt, h: __w.probes.map((p) => p.h.map((v) => +v.toFixed(5))) })"); out["ids"] = ids; (W.DATA / ("page1.json" if fine else "page.json")).write_text(json.dumps(out)); print(len(out["h"]), "buoys,", len(out["h"][0]), "readings,", round(time.time() - t0), "s")
    finally:
        c.close(); srv.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
