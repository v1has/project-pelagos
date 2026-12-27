"""How much oil of the first outline is left after 72 h, by the two established models: docs/experiments/oil-models-left.json."""
import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]; R = ROOT / "data" / "oil" / "runs"; EACH = 48730 * 850; out = {}      # kg in the outline's 4000 particles, as released
three = lambda v: [round(float(x), 3) for x in (np.median(v), v.min(), v.max())]      # noqa: E731
for case in ("O-B", "O-C"):
    g, o = [], []
    for f in sorted((R / f"gnome-{case}").glob("*.npz")):
        a, b = np.load(f), np.load(R / f"openoil-{case}" / f.name); k = b["who"] - b["who"].min() < 4000; m = b["mass0"][k].sum()
        g.append(np.nansum(a["mass72"][:4000]) / EACH); o.append([(m - b["evap"][k].sum() - b["disp"][k].sum()) / m, b["evap"][k].sum() / m, b["disp"][k].sum() / m])
    g, o = np.array(g), np.array(o); out[case] = {"PyGNOME, left": three(g), "OpenOil, left": three(o[:, 0]), "OpenOil, evaporated": three(o[:, 1]), "OpenOil, mixed in": three(o[:, 2])}
(ROOT / "docs" / "experiments" / "oil-models-left.json").write_text(json.dumps({"what": "share after 72 h: median, smallest, largest over the starts"} | out, indent=1)); print(json.dumps(out, indent=1))
