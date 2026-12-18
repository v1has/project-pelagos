"""The page preloads exactly the modules main.js imports, directly or not."""

import re
from pathlib import Path

WEB = Path(__file__).resolve().parents[1] / "web"


def test_preload_list_matches_the_import_graph():
    seen, todo = set(), ["main.js"]
    while todo:
        f = todo.pop()
        if f not in seen:
            seen.add(f)
            todo += re.findall(r'^import [^;]*?from "\./([\w-]+\.js)"', (WEB / "src" / f).read_text(encoding="utf-8"), re.M)
    listed = re.findall(r'<link rel="modulepreload" href="src/([\w-]+\.js)">', (WEB / "index.html").read_text(encoding="utf-8"))
    assert len(listed) == len(set(listed)) and set(listed) == seen
