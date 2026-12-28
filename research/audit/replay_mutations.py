"""Replay Neon's 13 in-memory mutants. Only a failed scientific assertion counts."""
import json
import os
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[2]
TESTS = ["tests/test_diagnostics.py", "tests/test_metrics_time.py", "tests/test_interp_advect.py",
         "tests/test_geo.py", "tests/test_drift.py", "tests/test_instruments.py"]


def run(code, temp):
    program = code + "\nimport pytest\nraise SystemExit(pytest.main(" + repr(
        ["-q", "--tb=short", "-p", "no:cacheprovider", "--basetemp", temp, *TESTS]) + "))"
    return subprocess.run([sys.executable, "-X", "utf8", "-c", program], cwd=ROOT, env={**os.environ, "PYTHONUTF8":"1"},
                          capture_output=True, text=True, encoding="utf8", timeout=180)


if __name__ == "__main__":
    cases = json.loads(Path(__file__).with_name("science-mutants.json").read_bytes())
    folder = ROOT / "runs/tmp"
    folder.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=folder) as tmp:
        baseline = run("", str(Path(tmp) / "baseline"))
        if baseline.returncode:
            sys.exit(baseline.stdout + baseline.stderr)
        for key, spec in cases.items():
            result = run(spec["code"], str(Path(tmp) / key))
            failures = [line for line in result.stdout.splitlines() if line.startswith("FAILED tests/")]
            if result.returncode != 1 or not failures:
                sys.exit(f"{key}: inconclusive or survived\n{result.stdout}\n{result.stderr}")
            print(key, failures[0], flush=True)
