# Numerical Assumptions & Physical Limitations (`exp/observatory-prototypes`)

This document records the exact mathematical formulas, assumptions, and physical limitations of the four experimental calculations implemented on `exp/observatory-prototypes` (`web/src/shaders.js`, `web/src/projection.js`, `web/src/main.js`).

---

## 1. Air–Sea Wind Power Input / Wind Work (`uMode == 5`, `web/src/shaders.js`)

**Implementation:**
$$\boldsymbol{\tau} = \rho_a C_d |\mathbf{w}|\mathbf{w}, \qquad P = \boldsymbol{\tau} \cdot \mathbf{u}_o \quad (\text{W m}^{-2})$$
with constants $\rho_a = 1.225\text{ kg m}^{-3}$ and $C_d = 1.3 \times 10^{-3}$, displayed with signed square-root compression $\operatorname{sgn}(P)\sqrt{\min(1, |P| / 0.35)}$ (`uRangeMax = 0.35 W m⁻²`).

**Assumptions & Limitations:**
1. **Constant bulk drag & air density:** Uses fixed $\rho_a = 1.225\text{ kg m}^{-3}$ and neutral $C_d = 1.3 \times 10^{-3}$. Real $C_d$ increases above ~7 m s⁻¹ (e.g., Large & Pond / COARE formulations reach $>2.0 \times 10^{-3}$ in storms) and depends on atmospheric boundary-layer stability and sea state.
2. **Absolute wind rather than relative wind:** Stress is computed from $\mathbf{w}$ instead of $(\mathbf{w} - \mathbf{u}_o)$. Neglecting $\mathbf{u}_o$ slightly overestimates positive wind work and misses current-feedback eddy killing over fast western boundary currents.
3. **Uncoupled, disparate grids:** Blends 1.0° GraphCast/ERA5 10 m wind with 0.24° point-strided HYCOM 0 m velocity. Sub-1° wind structures (frontal gradients, coastal jets) are absent, while HYCOM's `6×3` server-side striding aliases mesoscale eddies.
4. **Surface-only power vs. total Ekman work:** $\boldsymbol{\tau} \cdot \mathbf{u}_o$ at `z = 0 m` includes direct wind-wave/Ekman surface drift alignment as well as geostrophic current interaction; it is not the depth-integrated work on the geostrophic circulation ($\boldsymbol{\tau} \cdot \mathbf{u}_g$).
5. **Non-linear display mapping:** The `sqrt(|P| / 0.35)` ramp boost emphasizes weak-to-moderate eddy damping (`±0.03–0.15 W m⁻²`) while saturating intense storm cores (`>0.35 W m⁻²`; real Jan 2022 peak reached `+0.962 W m⁻²`).

---

## 2. Wind–Current Deflection Angle (`uMode == 6`, `web/src/shaders.js`)

**Implementation:**
$$\Delta\theta = \operatorname{atan2s}(w_x c_y - w_y c_x,\; w_x c_x + w_y c_y) \quad (\text{degrees})$$
where negative angles mean the surface current vector lies **clockwise (to the right)** of the wind vector, and positive angles mean **counter-clockwise (to the left)**. Displayed with `uRangeMax = 90°`, gated by `smoothstep(3.0, 9.0, |w|) * smoothstep(0.05, 0.18, |c|)`.

**Assumptions & Limitations:**
1. **Total surface velocity, not isolated Ekman drift:** HYCOM 0 m velocity $\mathbf{c} = \mathbf{u}_g + \mathbf{u}_{\text{Ekman}} + \mathbf{u}_{\text{inertial}} + \dots$ includes strong permanent geostrophic currents (Gulf Stream, ACC, Equatorial Undercurrent/SEC). Strong western boundary currents and meanders frequently oppose the local wind (`|Δθ| > 90°`), which does *not* reflect Ekman physics.
2. **Idealized 45° Ekman vs. real ocean:** Classical infinite-depth steady Ekman theory predicts 45° deflection at `z = 0`. Real stratified mixed layers with finite boundary-layer depth and wave-Stokes drift typically exhibit **15°–35°** surface deflection (matching the empirical Jan 2022 HYCOM/ERA5 circular means of `−25.7°` NH and `+32.9°` SH).
3. **Display saturation beyond `±90°`:** Values with `90° < |Δθ| ≤ 180°` (opposing flow) clamp to `±90°` on the color ramp (`±1.0`), making opposing geostrophic currents visually indistinguishable from 90° cross-wind currents in the overlay (though the point inspector prints the true signed angle up to `180°`).
4. **6-hourly aliasing & spin-up lag:** 6-hourly sampling aliases near-inertial oscillations ($T_i = 12\text{ h}/\sin|\phi|$) and ignores the ~3–12 h lag during rapid frontal passages.

---

## 3. Normalized Relative Vorticity (`uMode == 4`, `web/src/shaders.js`)

**Implementation:**
$$\zeta = \frac{\partial v}{\partial x} - \frac{\partial u}{\partial y} + \frac{u \tan\phi}{R}, \qquad \text{Ro} = \frac{\zeta}{\max(|2\Omega\sin\phi|,\; 10^{-5})}$$
evaluated via 2-cell centered finite differences on the ocean texture grid (`±dlon, ±dlat`), spherical $R = 6{,}371\text{ km}$, $\Omega = 7.2921 \times 10^{-5}\text{ rad s}^{-1}$, `tan(clamp(lat, -85°, 85°))`, equatorial fade `smoothstep(3°, 9°, |lat|)`, and `uRangeMax = 0.6`.

**Assumptions & Limitations:**
1. **Unsigned `|f|` flips dynamical sign in the Southern Hemisphere:** Dividing by **`|f|`** (magnitude) rather than **signed `f = 2 Ω sin φ`** means positive values (`+` amber) represent **cyclonic** rotation in the Northern Hemisphere ($\zeta > 0, f > 0$), but **anticyclonic** rotation in the Southern Hemisphere ($\zeta > 0, f < 0$). The legend text (`blue anticyclonic · amber cyclonic`) is strictly accurate only in the Northern Hemisphere!
2. **2-cell stencil width & bilinear pre-smoothing:** Centered differences across `(±dlat, ±dlon)` span `2 × 0.24° = 0.48°` (`~53 km` at the equator), plus `sampleBlend` bilinearly interpolates `u, v` at the 4 neighbor locations. Narrow frontal shear zones and submesoscale filaments narrower than ~50 km are damped.
3. **1-cell coastal erosion:** Requiring all 5 stencil samples (`center, E, W, N, S`) to be valid ocean points blanks out a 1-cell (`0.24°`) strip along every coastline and island.
4. **Aliasing from server-side striding:** The underlying HYCOM artifact uses `6×3` point sampling (`0.24°` from `0.04° × 0.08°`) rather than block averaging, so unresolved sub-grid eddies alias into the finite-difference derivatives.
5. **Equatorial singularity masking:** As $f \to 0$ near the equator, $\zeta / |f|$ diverges; `smoothstep(3°, 9°, |lat|)` suppresses values within `±9°` of the equator.

---

## 4. Spilhaus-Aspect World Ocean Projection (`web/src/projection.js`, `web/src/shaders.js`, `web/src/globe.js`)

**Implementation:**
Oblique **Lambert Azimuthal Equal-Area (LAEA)** projection centered on Athelstan Spilhaus's ocean pole `(-49.5637°S, +66.9497°E)` with a `90°` in-plane basis rotation, mapping the unit sphere into a disc of radius $R_{\text{disc}} = 2$:
$$(X, Y) = \sqrt{\frac{2}{1 + \mathbf{p}\cdot\mathbf{e}_{\text{pole}}}}\,(\mathbf{p}\cdot\mathbf{e}_{\text{right}},\; \mathbf{p}\cdot\mathbf{e}_{\text{up}}), \qquad \mathbf{p} = (1 - \tfrac{1}{2}r^2)\mathbf{e}_{\text{pole}} + \sqrt{1 - \tfrac{1}{4}r^2}\,(X\mathbf{e}_{\text{right}} + Y\mathbf{e}_{\text{up}})$$

**Assumptions & Limitations:**
1. **Oblique LAEA, not Adams World-in-a-Square II:** True 1942/ArcGIS Spilhaus maps the sphere conformally into a periodic square via elliptic integrals (Adams World-in-a-Square II), preserving local angles while distorting area dramatically near the corners. Pelagos's prototype instead uses **Oblique Lambert Azimuthal Equal-Area** around Spilhaus's exact pole: **equal-area everywhere** (so uniform random particle seeding maintains physically uniform spatial density across oceans without Jacobian reweighting), at the expense of growing angular/shape distortion (tangential stretch, radial compression) toward the outer rim.
2. **Antipode singularity & aggressive `-0.92` vector culling:** The antipode `(+49.5637°N, −113.0503°W)` lies inland in southern Alberta, Canada, so the scalar quad (`GLOBE_FS`) renders all oceans continuously up to `r = 2.0`. However, coastline/graticule (`globe.js`) and particle/drifter (`shaders.js`, `drifter.js`) segment filters currently discard any vertex with **`dot(p, SP_POLE) < -0.92`** — an angular radius of **`23.07°` (`2,566 km`)** around the antipode! Empirically, this clips coastline and particle segments near **Vancouver/BC** (`dot = −0.9935`), **Seattle** (`−0.9937`), **Gulf of Alaska** (`−0.9519`), **SW Hudson Bay** (`−0.9680`), and **Baja/Southern California** (`−0.9565`), even though the underlying ocean scalar field is drawn there. Tightening this threshold to `-0.995` (with screen-space chord culling) removes all coastal clipping.
3. **Planar pan/zoom & spherical Earth:** Pan and zoom translate/scale `(X, Y)` in the projected plane rather than rotating the oblique pole on the sphere; Earth is treated as spherical (`R = 6,371 km`) rather than WGS84 ellipsoidal.
