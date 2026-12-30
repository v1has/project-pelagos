"""The viewer must fail visibly and keep whatever still works. Exit code 1 on any failure.

    python scripts/check_failures.py [--angle swiftshader]

Uses small synthetic artifacts in a temporary folder (test data, never shown as forecasts).
"""

from __future__ import annotations

import argparse
import shutil
import sys
import tempfile
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "tests"), str(ROOT / "scripts")]

from chrome import Chrome  # noqa: E402
from run_browser_tests import serve  # noqa: E402
from web_cases import GRID, make_artifact  # noqa: E402

from pelagos import webpack  # noqa: E402
from pelagos.artifact import ArtifactWriter, FieldSpec, Manifest  # noqa: E402
from pelagos.provenance import DataKind, RunMode  # noqa: E402

NO_WEBGL2 = """{ const g = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t === 'webgl2' ? null : g.call(this, t, ...a); }; }"""


def make_wind(dest: Path) -> None:
    w = ArtifactWriter(dest, "wind-test")
    one = np.full((3, GRID.nlat, GRID.nlon), 5.0, np.float32)
    w.add_vector_field(FieldSpec("wind10m", "prediction", DataKind.LOCAL_PREDICTION, "m s-1", 0.01, source="unit test"), one, -one)
    t = [f"2022-01-01T{6 * i:02d}:00:00Z" for i in range(3)]
    w.finish(Manifest("wind-test", "t", RunMode.HISTORICAL, {"name": "x"}, t[0], t, GRID))


def flip(path: Path) -> None:
    b = bytearray(path.read_bytes())
    b[len(b) // 2] ^= 0xFF
    path.write_bytes(b)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--angle", default="default")
    ap.add_argument("--only", default="", help="only cases whose name holds this")
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    bad = 0
    status = "(() => { const s = document.getElementById('status'); return s.hidden ? '' : s.textContent; })()"
    note = "document.getElementById('trouble').textContent"
    running = "new Promise((r) => { const a = __pelagos.oceanLayer.frame; setTimeout(() => r(__pelagos.oceanLayer.frame > a), 500); })"
    with tempfile.TemporaryDirectory(prefix="pelagos-fail-") as tmp, Chrome(a.angle) as c:
        good = Path(tmp) / "good"
        good.mkdir()
        make_artifact(good)
        make_wind(good)
        for d in good.iterdir():
            webpack.build(d, log=lambda *_: None)

        def case(name, art, steps, web=ROOT / "web"):
            nonlocal bad
            if a.only not in name:
                return
            srv = serve(art=art, web=web)
            t0 = time.perf_counter()
            c.events.clear()
            try:
                c.goto(f"http://127.0.0.1:{srv.server_port}/?autorot=0&desk")
                for js in steps:
                    c.wait(js, 30)
                print(f"ok    {name} ({time.perf_counter() - t0:.1f} s)")
            except (TimeoutError, RuntimeError) as e:
                bad += 1
                print(f"FAIL  {name}: {e} · status={c.eval(status)!r} · {[m['params'] for m in c.events if m['method'] in ('Runtime.exceptionThrown', 'Network.loadingFailed', 'Log.entryAdded')][:3]}")
            finally:
                srv.shutdown()

        def variant(name):
            d = Path(tmp) / name
            shutil.copytree(good, d)
            return d

        ready = f"!!window.__pelagos && {status} === ''"
        case("intact artifacts load and animate", good, [ready, "!!__pelagos.src.ocean.shown", running, "__pelagos.gl.getError() === 0"])

        d = variant("tampered")
        flip(d / "web-test" / "web" / "current_surface.external.L1.0000.bin.gz")
        case("a tampered ocean step is refused and named; the page keeps running", d,
             [ready, f"{note}.includes('current_surface.external: some steps failed')", "__pelagos.src.ocean.sampleStep(0, -70, 10) === null",
              "new Promise((r) => { const a = __pelagos.S.t; setTimeout(() => r(__pelagos.S.t !== a), 500); })"])

        case("missing buoy data is named; a release on the ocean still works", good,
             [ready, "__pelagos.openLab('drifters').then(() => true)",
              "!!__pelagos.lab.data || document.getElementById('lab-body').textContent.includes('Buoy data unavailable')",
              "(__pelagos.lab.setMode('ocean'), __pelagos.lab.click(-70, 10), true)", "__pelagos.lab.run.done === __pelagos.lab.run.total && __pelagos.lab.run.a.length > 1"])

        web = Path(tmp) / "web"
        shutil.copytree(ROOT / "web", web, ignore=shutil.ignore_patterns("prototypes"))
        flip(web / "data" / "layers" / "ground.L1.bin.gz")
        flip(web / "data" / "layers" / "ground.L3.bin.gz")
        (web / "data" / "layers" / "quakes.json").write_text("{")
        case("a tampered seafloor is refused and named; the currents and the other depths still work", good,
             [ready, "(__pelagos.setView('floor'), true)", f"{note}.includes('ground')", "!__pelagos.layers.get('ground')",
              "(__pelagos.setView('currents'), true)", "__pelagos.S.scene.current === true", running,
              "(__page.begin('balance'), true)", "!!__pelagos.lesson && !!document.querySelector('#lesson h2').textContent", "(__pelagos.lesson.leave(), !__pelagos.lesson)"], web)
        flip(web / "data" / "shore" / "coast.bin.gz")
        # Patagonia: the invented sea of this check reaches from 80 to 40 degrees south.
        case("a tampered fine coast is refused and named; the coarse one stays and dye can still be poured", good,
             [ready, "(__pelagos.flyTo(-50, -76, 1.3, 0.1), true)", f"{note}.includes('the fine coast')", "(__pelagos.pour(-50, -76.5, 30), true)", "__pelagos.dye?.run?.done >= 6", "__pelagos.gl.getError() === 0", running], web)
        flip(web / "data" / "events" / "dwh-2010" / "event.bin.gz")
        case("a tampered event is refused, says so and shows nothing in its place; one can leave", good,
             [ready, "(__page.begin('dwh-2010'), true)", "document.body.textContent.includes('Nothing is shown in their place')", "!__pelagos.lesson.run.scene", "(__pelagos.lesson?.leave(), !__pelagos.lesson)", running], web)
        flip(web / "data" / "shore" / "shore.bin.gz")
        case("a tampered coast is refused; the experiment that needs it says so, and the page keeps running", good,
             [ready, "(__pelagos.src.ref ||= __pelagos.src.pred, __pelagos.openLab('afloat', { at: [49.6, -7], t0: 0, thing: 'oil' }), true)", "/could not/.test(document.getElementById('lab-body').textContent)", "(__pelagos.lab.close(), !__pelagos.lab.active)", running], web)
        (web / "src" / "section.js").unlink()
        case("an instrument whose code is missing is named; the page keeps running", good,
             [ready, "(__page.startSection({ id: 'gulf' }), true)", f"{note}.includes('an instrument') && !__page.section", running], web)

        d = variant("badindex")
        (d / "wind-test" / "web" / "index.json").write_text("{")
        case("an unreadable wind artifact does not stop the ocean", d,
             [ready, f"{note}.includes('wind-test: could not be opened')", "!!__pelagos.src.ocean.shown", running])

        empty = Path(tmp) / "empty"
        empty.mkdir()
        case("no artifacts: says how to get one", empty, [f"{status}.includes('No forecast artifacts')"])

        case("a lost graphics context is reported", good,
             [ready, "(__pelagos.gl.getExtension('WEBGL_lose_context').loseContext(), true)", f"{status}.includes('coming back') && getComputedStyle(document.getElementById('globe')).visibility === 'hidden'"])

        sid = c.call("Page.addScriptToEvaluateOnNewDocument", source=NO_WEBGL2)["identifier"]
        case("no WebGL2: says so", good, [f"{status}.includes('WebGL2 is not available')"])
        c.call("Page.removeScriptToEvaluateOnNewDocument", identifier=sid)
    print(f"{a.angle}: {bad} failed")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
