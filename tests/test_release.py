"""Release experiments: integration accuracy, missing data, independent cross-check, drifter QC."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

from pelagos.geo import EARTH_RADIUS_M, RegularGrid, great_circle_distance_m
from pelagos.ocean import drifters
from pelagos.release import distance_km, release, ring

ROOT = Path(__file__).resolve().parents[1]
G = RegularGrid(-90.0, 1.0, 181, 0.0, 1.0, 360)
HYCOM = ROOT / "artifacts" / "hycom-gofs31-surface-2022-01-01-41steps"


def solid_body(days_per_turn, nt=3, axis_lat=90.0):
    """Rotation about an axis through (axis_lat, 0 E): exact paths are known."""
    om = 2 * np.pi / (days_per_turn * 86400)
    la, lo = np.meshgrid(np.radians(G.lats), np.radians(G.lons), indexing="ij")
    a = np.radians(axis_lat)
    u = om * EARTH_RADIUS_M * (np.sin(a) * np.cos(la) - np.cos(a) * np.sin(la) * np.cos(lo))
    v = om * EARTH_RADIUS_M * np.cos(a) * np.sin(lo)
    return np.repeat(u[None], nt, 0), np.repeat(v[None], nt, 0)


def test_solid_body_rotation_over_the_pole_closes():
    """A full turn about an equatorial axis passes over both poles and returns to the start."""
    u, v = solid_body(10, nt=41, axis_lat=0.0)
    t = np.arange(41) * 6.0
    _, la, lo = release(u, v, t, G, [0.0, 40.0], [90.0, 60.0], 0, 240, dt_s=1800)
    assert np.abs(la).max() > 89
    assert distance_km(la[0], lo[0], la[-1], lo[-1]).max() < 8     # of 40 000 km, limited by the 1 deg grid


def test_time_dependent_flow_matches_the_exact_displacement():
    """u grows linearly in time on the equator: displacement is the integral, 0.5 a t^2."""
    t = np.arange(5) * 6.0
    u = np.ones((5, 181, 360)) * (0.1 * t)[:, None, None]
    _, la, lo = release(u, 0 * u, t, G, 0.0, 10.0, 0, 24)
    want = 0.5 * 0.1 * 24 ** 2 * 3600
    assert great_circle_distance_m(0, 10, la[-1], lo[-1])[0] == pytest.approx(want, rel=1e-6)
    _, la, lo = release(u, 0 * u, t, G, 0.0, 10.0, 12, 24, frozen=True)
    assert great_circle_distance_m(0, 10, la[-1], lo[-1])[0] == pytest.approx(0.1 * 12 * 12 * 3600, rel=1e-6)


def test_tracks_stop_at_land_and_never_resume():
    u = np.ones((2, 181, 360))
    u[:, :, 20:25] = np.nan
    _, la, lo = release(u, 0 * u, [0.0, 240.0], G, [0.0, 0.0, 0.0], [15.0, 22.0, 30.0], 0, 240)
    ok = np.isfinite(lo)
    assert not ok[:, 1].any() and ok[:, 2].all()                    # started on land; open ocean
    stop = np.argmin(ok[:, 0])
    assert 0 < stop and not ok[stop:, 0].any() and np.nanmax(lo[:, 0]) <= 19.0 + 1e-6


def test_windows_outside_the_field_are_refused():
    u, v = solid_body(10)
    for t0, t1 in ((-1, 6), (0, 13), (6, 6)):
        with pytest.raises(ValueError):
            release(u, v, [0, 6, 12], G, 0, 0, t0, t1)


def test_ring_is_equidistant_including_near_the_pole():
    for lat in (0.0, 55.0, -89.95):
        la, lo = ring(lat, 170.0, 25.0)
        np.testing.assert_allclose(distance_km(lat, 170.0, la, lo), 25.0, rtol=1e-9)


@pytest.mark.skipif(not HYCOM.is_dir(), reason="needs the local HYCOM artifact")
def test_agrees_with_the_independent_two_drifts_prototype():
    """Sol's prototype (codex/pelagos-research-audit, 5ecde95) integrates in lat/lon with its
    own sampler. Same field, same releases: the tracks must agree."""
    from pelagos.artifact import read_manifest, read_vector_field
    ref = json.loads((ROOT / "tests" / "fixtures" / "two_drifts_tracks.json").read_text())
    m = read_manifest(HYCOM)
    f = m["fields"][0]
    assert f["sha256_uncompressed"] == ref["checksum"]
    u, v = read_vector_field(HYCOM, f)
    g = RegularGrid.from_dict(m["grid"])
    i = m["valid_times"].index(ref["start"])
    u, v = u[i:i + 13], v[i:i + 13]
    seeds = np.array([s["seed"] for s in ref["seeds"]])
    tracks = {}
    for key, frozen in (("evolving", False), ("frozen", True)):
        _, la, lo = release(u, v, np.arange(13) * 6.0, g, seeds[:, 0], seeds[:, 1], 0, 72, frozen=frozen)
        tracks[key] = la, lo
        want = np.array([s[key] for s in ref["seeds"]]).transpose(1, 0, 2)
        assert distance_km(la, lo, want[..., 0], want[..., 1]).max() < 0.05      # km, over 72 h
    sep = distance_km(*(x[-1] for x in tracks["evolving"]), *(x[-1] for x in tracks["frozen"]))
    np.testing.assert_allclose(sep, [115.2, 125.6, 23.9], atol=0.1)


TIMES = np.arange(np.datetime64("2022-01-01T00"), np.datetime64("2022-01-01T13"), np.timedelta64(6, "h"))


def write_gdp(tmp_path, **kw):
    """Five drifters, one per rule: good, incomplete, wrong depth, drogue lost, imprecise."""
    rows, meta = [], []
    for i, name in enumerate(["good", "gap", "shallow", "lost", "vague"]):
        for k, t in enumerate(TIMES):
            if name == "gap" and k == 1:
                continue
            lost = "2022-01-01T06:00:00Z" if name == "lost" else "2023-01-01T00:00:00Z"
            err = 0.5 if name == "vague" and k == 2 else 0.002
            rows.append(f"{name},{t}:00:00Z,{10 + i},{190 + k},-999999.0,0.1,{err},0.002,{lost},SVP")
        meta.append(f"{name},,,{'0 m' if name == 'shallow' else '15 m'}")
    a, b = tmp_path / "t.csv", tmp_path / "d.csv"
    a.write_text("ID,time,latitude,longitude,ve,vn,err_lat,err_lon,drogue_lost_date,typebuoy\n,UTC,,,,,,,UTC,\n" + "\n".join(rows))
    b.write_text("ID,DrogueType,DrogueLength,DrogueCenterDepth\n,,,\n" + "\n".join(meta))
    return a, b


def test_drifter_quality_rules(tmp_path):
    d = drifters.load_drogued(*write_gdp(tmp_path), TIMES)
    assert d.ids.tolist() == ["good"] and list(d.rejected.values()) == [1, 1, 1, 1]
    assert d.lat[:, 0].tolist() == [10, 10, 10] and d.lon[:, 0].tolist() == [-170, -169, -168]


def test_drifter_query_is_built_from_times_only():
    q = drifters.query_urls("2022-01-01T06", "2022-01-11T06")["tracks"]
    assert q.startswith("https://erddap.aoml.noaa.gov/") and "time%3E=2022-01-01T06:00:00Z&time%3C=2022-01-11T06:00:00Z" in q
    with pytest.raises(ValueError):
        drifters.query_urls("2022-01-01&evil=1", "2022-01-11")
