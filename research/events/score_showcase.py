"""Score bundled DWH cases with the actual browser ES modules in headless Chrome.

Runs the exact same 0.05-deg area-weighted occupancy grid evaluation as score_showcase.mjs,
without requiring Node.js. Computes IoU, centroid error (km), centroid transport bearing (deg),
footprint/observed area (km2), model valid hour, exact satellite acquisition hour, timing
offset delta_h (model - observation), and ensemble dispersion radius (km) for particle models.

Run: .venv/Scripts/python.exe -X utf8 research/events/score_showcase.py
"""
from __future__ import annotations

import functools
import http.server
import json
import socketserver
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / "scripts"), str(ROOT / "tests")]

from chrome import Chrome  # noqa: E402
from pelagos import events  # noqa: E402

HTML = r"""<!DOCTYPE html>
<meta charset="utf-8">
<title>Pelagos DWH Showcase Scorer</title>
<script type="module">
import { readEvent, hourOf } from "./src/event-data.js";
import { loadCoast, cells, corner, landIn } from "./src/coast.js";
import { ENGINES, evenOdd } from "./src/event-models.js";
import { angleBetween, EARTH_RADIUS_M } from "./src/geo.js";

window.__done = false;
window.__result = null;
window.__error = null;

try {
  const head = await (await fetch("./data/events/dwh-2010/event.json")).json();
  const bin = await (await fetch("./data/events/dwh-2010/event.bin.gz")).arrayBuffer();
  const event = await readEvent(head, bin);
  const coastShapes = await (await loadCoast("./data/shore")).shapes();
  const land = landIn(cells(coastShapes, ...corner(event.at.lat, event.at.lon)));

  const grid = [], radians = Math.PI / 180, step = 0.05, cols = 200, rows = 120;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const lat = 25 + (row + 0.5) * step;
      const lon = -93 + (col + 0.5) * step;
      grid.push({ lat, lon, area: (step * radians * EARTH_RADIUS_M / 1000) ** 2 * Math.cos(lat * radians) });
    }
  }
  const outline = (item) => grid.map((p) => evenOdd(item.rings, p.lat, p.lon));
  function geometry(mask) {
    let area = 0, y = 0, x = 0;
    grid.forEach((p, i) => { if (mask[i]) { area += p.area; y += p.lat * p.area; x += p.lon * p.area; } });
    if (!area) throw new Error("Empty footprint");
    return { area, centre: [y / area, x / area] };
  }
  function footprint(points, maxArea) {
    const counts = new Uint32Array(grid.length);
    for (const [lat, lon] of points) {
      const row = Math.floor((lat - 25) / step), col = Math.floor((lon + 93) / step);
      if (row >= 0 && row < rows && col >= 0 && col < cols) counts[row * cols + col]++;
    }
    const order = grid.map((_, i) => i).filter((i) => counts[i]).sort((i, j) => counts[j] / grid[j].area - counts[i] / grid[i].area);
    const mask = grid.map(() => false);
    let area = 0;
    for (const i of order) { if (area + grid[i].area > maxArea) break; mask[i] = true; area += grid[i].area; }
    return mask;
  }
  function spreadKm(points) {
    if (!points.length) return null;
    let sy = 0, sx = 0;
    for (const [la, lo] of points) { sy += la; sx += lo; }
    const c = [sy / points.length, sx / points.length];
    let s2 = 0;
    for (const p of points) { const d = angleBetween(p, c) * EARTH_RADIUS_M / 1000; s2 += d * d; }
    return rounded(Math.sqrt(s2 / points.length), 1);
  }
  const rounded = (x, digits = 2) => Number(x.toFixed(digits));
  function describe(mask, target, initial, hour, obsHour, extra = {}) {
    const predicted = geometry(mask), seen = geometry(target);
    const intersection = grid.reduce((a, p, i) => a + (mask[i] && target[i] ? p.area : 0), 0);
    const [lat, lon] = predicted.centre, dy = lat - initial[0], dx = (lon - initial[1]) * Math.cos(initial[0] * radians);
    return {
      hour: rounded(hour),
      delta_h: rounded(hour - obsHour),
      iou: rounded(intersection / (seen.area + predicted.area - intersection), 4),
      centroid_km: rounded(angleBetween(predicted.centre, seen.centre) * EARTH_RADIUS_M / 1000),
      area_km2: Math.round(predicted.area),
      bearing_deg: dx || dy ? rounded((360 + Math.atan2(dx, dy) / radians) % 360, 1) : null,
      ...extra,
    };
  }

  const out = {};
  for (const c of head.scenes.find((s) => s.type === "reconstruct").cases) {
    const item = ([layer, i]) => event.layers[layer].items[i];
    const start = item(c.begin), after = item(c.after), fc = item(c.forecast);
    const t0 = hourOf(c.start), obsHour = after.h - t0, target = outline(after), stay = outline(start), initial = geometry(stay);
    const scores = {
      stay: describe(stay, target, initial.centre, 0, obsHour),
      theirs: describe(outline(fc), target, initial.centre, fc.h - t0, obsHour, { made: fc.made, valid: fc.t }),
    };
    for (const model of c.models) {
      const points = [];
      let hour;
      if (model.engine) {
        const { r } = ENGINES[model.engine]({
          begin: start.rings, from: event.source, t0, hours: c.hours,
          current: event.layers[c.current].film, wind: event.layers[c.wind].film, land, n: 3000,
        });
        hour = Math.round(obsHour);
        for (let i = 0; i < r.n; i++) {
          const released = i < 3000 || hour >= c.hours * (i - 3000 + 0.5) / (r.n - 3000);
          if (released && r.when[i] > hour) points.push([r.lat[hour * r.n + i], r.lon[hour * r.n + i]]);
        }
      } else {
        const layer = event.layers[model.layer], k = Math.round(obsHour / layer.step_h);
        hour = k * layer.step_h;
        for (let i = 0; i < layer.n; i++) { const point = layer.at(k, i); if (point) points.push(point); }
      }
      scores[model.id] = describe(footprint(points, initial.area), target, initial.centre, hour, obsHour, {
        spread_km: spreadKm(points),
        afloat_particles: points.length,
      });
    }
    out[c.name] = {
      start: c.start,
      observed_at: after.t,
      observation_hour: rounded(obsHour),
      observed: describe(target, target, initial.centre, obsHour, obsHour),
      scores,
    };
  }
  window.__result = out;
} catch (err) {
  window.__error = err && (err.stack || String(err));
} finally {
  window.__done = true;
}
</script>
"""


class ScorerHandler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/__score__.html":
            body = HTML.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        return super().do_GET()

    def log_message(self, format, *args):
        pass


def main() -> None:
    handler = functools.partial(ScorerHandler, directory=str(ROOT / "web"))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        with Chrome("default") as c:
            c.goto(f"http://127.0.0.1:{httpd.server_address[1]}/__score__.html")
            c.wait("window.__done === true", 120)
            err = c.eval("window.__error")
            if err:
                sys.exit(f"Browser scoring failed:\n{err}")
            comparisons = c.eval("window.__result")
    finally:
        httpd.shutdown()
        httpd.server_close()

    event_path = events.DIR / "dwh-2010" / "event.json"
    head = json.loads(event_path.read_text(encoding="utf-8"))
    rec = next(s for s in head["scenes"] if s["type"] == "reconstruct")
    for case in rec["cases"]:
        case["comparison"] = comparisons[case["name"]]
    event_path.write_text(json.dumps(head, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    # Re-validate the full bundle (event.json + event.bin.gz)
    events.read(events.DIR / "dwh-2010")
    print(json.dumps(comparisons, indent=2))


if __name__ == "__main__":
    main()
