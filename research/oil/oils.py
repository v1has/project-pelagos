"""Write the four ADIOS records used here to data/oil/ (OpenDrift's environment; it carries a copy of NOAA's CC0 database)."""
import json
from pathlib import Path

from opendrift.models.openoil.adios.dirjs import __get_archive__ as archive

OIL = Path(__file__).resolve().parents[2] / "data" / "oil"; (OIL / "oils").mkdir(parents=True, exist_ok=True); a = {o["oil_id"]: o for o in archive()}
for name, i in {"lls": "AD01554", "diesel": "AD02083", "medium": "AD00062", "heavy": "AD02428"}.items():
    (OIL / "oils" / f"{name}.json").write_text(json.dumps(a[i])); print(name, i, a[i]["metadata"]["name"], a[i]["metadata"].get("API"))
(OIL / "lls.json").write_text(json.dumps(a["AD01554"]))
