"""The two starts of "three days" in the event of 2010 (docs/events.md), for PyGNOME and OpenOil.

    python research/events/dwh_starts.py                       # data/events/dwh/starts.npz and seen.json
    export PELAGOS_STARTS=data/events/dwh/starts.npz PELAGOS_RUNS=data/events/dwh/runs
    micromamba run -n gn312 python research/oil/run_gnome.py O-C
    micromamba run -n od python research/oil/run_openoil.py O-C

Which days: chosen by what is known of the images, never by how well a model did. Of the 24 days whose outline can be traced to
images (docs/experiments/audit-seen.json), those where the oil of the day AND that of three days later each come from one
moment (all images within 0.1 h), and a 72 h map of NOAA's can be read. There are two: 28 and 31 May.
The oil begins in the one image of that moment, not in the outline of the day, and at the hour of the image.
"""

import json
import pickle
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]; sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]
import check_drift_oil as c  # noqa: E402

OUT, H, D = ROOT / "data" / "events" / "dwh", np.timedelta64(1, "h"), np.timedelta64(1, "D"); N, MORE = 4000, 1200


def maps():
    """72 h maps by the American day they were made on, the last of each."""
    got = pickle.load(open(ROOT / "data" / "audit" / "maps" / "72.pkl", "rb"))
    return {(x["made"] - 5 * H).astype("M8[D]"): (n, x) for n, x, _ in sorted((g for g in got if g[1]), key=lambda g: g[0])}


def days():
    seen = json.loads((ROOT / "docs" / "experiments" / "audit-seen.json").read_text())["days"]; m = maps(); whole = lambda k: k in seen and (seen[k]["explained"] or 0) >= 0.8 and seen[k]["first to last, h"] <= 0.1      # noqa: E731
    return [np.datetime64(k) for k in sorted(seen) if whole(k) and whole(str(np.datetime64(k) + 3 * D)) and np.datetime64(k) in m]


def image(day):
    """(time, name, polygon) of the image that shows most of the outline of a day."""
    p = c.outlines()[day] if not hasattr(image, "days") else image.days[day]; im = pickle.load(open(ROOT / "data" / "audit" / "images.pkl", "rb"))
    return max((x for x in im if abs((x[0] - day.astype("M8[s]")) / H - 12) <= 12), key=lambda x: x[2].intersection(p).area / x[2].union(p).area)


def main():
    image.days = c.outlines(); pick = days(); rows = {"day": [], "hour": [], "lat": [], "lon": []}; seen = []
    for d in pick:
        a, b = image(d), image(d + 3 * D); la, lo = c.places(a[2], N, 5); hour = round(float((a[0] - d.astype("M8[s]")) / H))
        rows["day"].append(str(d)); rows["hour"].append(hour); rows["lat"].append(np.append(la, np.full(MORE, c.WELL[0]))); rows["lon"].append(np.append(lo, np.full(MORE, c.WELL[1])))
        seen.append({"day": str(d), "start": f"{d}T{hour:02d}:00:00Z", "image": [str(a[0]), a[1]], "after": [str(b[0]), b[1]], "map": maps()[d][0]})
    OUT.mkdir(parents=True, exist_ok=True); np.savez(OUT / "starts.npz", **rows, wait=np.append(np.zeros(N), 72.0 * (np.arange(MORE) + 0.5) / MORE)); (OUT / "seen.json").write_text(json.dumps(seen, indent=1)); print(json.dumps(seen, indent=1))


if __name__ == "__main__":
    main()
