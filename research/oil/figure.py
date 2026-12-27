"""docs/experiments/oil-models.png from the JSON files beside it (OpenDrift's environment has matplotlib)."""
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

D = Path(__file__).resolve().parents[2] / "docs" / "experiments"; read = lambda n: json.loads((D / n).read_text())      # noqa: E731
INK, SOFT, GRID, MARK, BACK = "#1a1a19", "#5f5e5a", "#e4e3df", "#2a78d6", "#fcfcfb"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 10, "text.color": INK, "axes.labelcolor": SOFT, "xtick.color": SOFT, "ytick.color": INK})
m = read("oil-models.json")["models"]; g = read("oil-models-glad.json")["difference of medians at 72 h, km, 95 %"]; z = read("oil-models-laser.json")["with drogue (the test)"]["L1: 0.48 deg minus stay, 72 h, 97.5 %"]
left = [("Same conditions, 1/25° currents", [("Adrift", "adrift-O-A"), ("PyGNOME", "gnome-O-A"), ("OpenOil", "openoil-O-A")]), ("With their own oil physics", [("PyGNOME", "gnome-O-B"), ("OpenOil", "openoil-O-B")]),
        ("The same, with 1/100° currents", [("Adrift", "adrift-O-A-fine"), ("PyGNOME", "gnome-O-C"), ("OpenOil", "openoil-O-C")])]
right = [("GLAD 2012, 294 drifters", [("1/25° currents", g["adrift-wind1-coarse minus stay"]), ("1/100° currents", g["adrift-wind1-fine minus stay"])]), ("LASER 2016, 737 drifters", [("1/100° model\naveraged to 0.48°", z)])]
fig, ax = plt.subplots(1, 2, figsize=(12.5, 5.1), dpi=200, facecolor=BACK, gridspec_kw={"width_ratios": [1.25, 1], "wspace": 0.62})


def forest(a, groups, fmt, edge):
    y, ticks = 0.0, []
    for head, rows in groups:
        a.text(edge, y, head, transform=a.get_yaxis_transform(), va="center", color=SOFT, fontsize=9.5); y += 0.85
        for name, (mid, lo, hi) in rows:
            a.plot([lo, hi], [y, y], color=MARK, lw=2, solid_capstyle="round"); a.plot(mid, y, "o", ms=8, color=MARK, mec=BACK, mew=1.5); ticks.append((y, name)); a.text(1.02, y, fmt.format(mid).replace("-", "−"), transform=a.get_yaxis_transform(), va="center"); y += 1
        y += 0.35
    a.set_ylim(y - 0.4, -0.6); a.set_yticks([t for t, _ in ticks], [n for _, n in ticks]); a.axvline(0, color=INK, lw=1); a.grid(axis="x", color=GRID, lw=0.8); a.set_axisbelow(True); a.set_facecolor(BACK); a.tick_params(length=0)
    [s.set_visible(False) for s in a.spines.values()]


forest(ax[0], [(h, [(n, m[k]["72 h"]["iou minus stay"]) for n, k in r]) for h, r in left], "{:+.3f}", -0.3)
ax[0].set_xlim(-0.1, 0.04); ax[0].set_title("Oil of 2010: every model overlaps the observed\nslick less than an outline that stays put", loc="left", fontsize=11.5, x=-0.3, pad=12); ax[0].set_xlabel("worse  ←  overlap after 72 h, model minus staying put  →  better")
forest(ax[1], right, "{:+.1f}", -0.42); ax[1].set_xlim(-24, 14); ax[1].set_title("Drifters: better currents look closer,\nbut no interval is clear of zero", loc="left", fontsize=11.5, x=-0.42, pad=12); ax[1].set_xlabel("closer  ←  km from the real place after 72 h, minus staying put  →  farther", x=0.42)
fig.text(0.01, 0.005, "Dots: median of the paired differences over 48 starts (oil), difference of the medians over 20 starts (drifters). Lines: 95 % intervals, LASER 97.5 %, from resampled blocks of starts.", color=SOFT, fontsize=8.5)
fig.subplots_adjust(left=0.15, right=0.945, top=0.83, bottom=0.15); fig.savefig(D / "oil-models.png", facecolor=BACK)
