"""Wind stress on a moving sea, and the power it delivers to the surface current.

Two fields meet here that never met in a model: a 10 m wind and an ocean current from
different systems. The result is a diagnostic of the two, not a coupled simulation.

    stress   tau = rho C_D(|W|) |W| W
    power    P   = tau . u                      (W per square metre of sea surface)

W is the wind over a still sea (`at_rest`) or the wind relative to the moving water
(`relative`). The difference between the two powers, relative minus at rest, can never be
positive: stress grows with W, so (tau(w - u) - tau(w)) . u <= 0 for every wind and current.
It is therefore no evidence by itself that the wind removes energy from *eddies*. In the
January 2022 window 63 % of it falls on the ten-day mean current
(docs/experiments/futures-audit.md). "Eddy killing" in the literature (Renault et al. 2016)
is the part on eddies, in models where the atmosphere answers; that is not computed here.
"""

from __future__ import annotations

import numpy as np

RHO_AIR = 1.225     # kg/m3, constant


def drag_coefficient(speed):
    """Neutral 10 m drag coefficient, Large & Pond (1981); constant up to 11 m/s."""
    speed = np.asarray(speed, np.float64)
    return np.where(speed <= 11.0, 1.2e-3, (0.49 + 0.065 * speed) * 1e-3)


def wind_stress(u, v):
    """(tau_x, tau_y) in N/m2 for a wind (u, v) in m/s."""
    s = np.hypot(u, v)
    k = RHO_AIR * drag_coefficient(s) * s
    return k * u, k * v


def wind_power(uw, vw, uo, vo):
    """Power into the surface current: (relative, at_rest), W/m2."""
    rx, ry = wind_stress(np.asarray(uw) - uo, np.asarray(vw) - vo)
    ax, ay = wind_stress(uw, vw)
    return rx * uo + ry * vo, ax * uo + ay * vo
