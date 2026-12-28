"""Join NESDIS browse-product filenames to single-image outlines by exact UTC minute."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import hashlib
import json
import re
from urllib.parse import unquote
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
BASE = "https://satepsanone.nesdis.noaa.gov/pub/OMS/disasters/DeepwaterHorizon/mpsr/2010/"
SENSORS = {r"envisat|asar": "Envisat", r"radarsat[-_ ]?1|rs1": "RADARSAT-1",
           r"radarsat[-_ ]?2|rs2": "RADARSAT-2", r"csk[1-4]?|cosmo[-_ ]?skymed": "COSMO-SkyMed",
           r"alos|palsar": "ALOS", r"aster": "ASTER", r"terra[-_ ]?sar[-_ ]?x|tsx": "TerraSAR-X",
           r"modis": "MODIS", r"meris": "MERIS"}


def listing(day):
    folder = ROOT / "data/audit/catalog"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{day}.html"
    if not path.exists():
        path.write_bytes(urlopen(BASE + day + "/", timeout=45).read())
    return day, path.read_bytes()


if __name__ == "__main__":
    event = json.loads((ROOT / "web/data/events/dwh-2010/event.json").read_bytes())
    times = {i["t"] for i in event["layers"][0]["items"]}
    by_time = {}
    with ThreadPoolExecutor(6) as pool:
        for day, content in pool.map(listing, sorted({t[:10].replace("-", "") for t in times})):
            for href in re.findall(r'href="([^"?/]+)"', content.decode(errors="replace")):
                name = unquote(href)
                match = re.search(r"(2010\d{4})[_T-]?(\d{4})(?!\d)", name)
                if not match:
                    continue
                date, hour = match.groups()
                time = f"{date[:4]}-{date[4:6]}-{date[6:]}T{hour[:2]}:{hour[2:]}:00Z"
                ids = {label for pattern, label in SENSORS.items()
                       if re.search(rf"(?<![a-z0-9])(?:{pattern})(?![a-z0-9])", name, re.I)}
                if time in times and len(ids) == 1:
                    sensor = ids.pop()
                    by_time.setdefault(time, {}).setdefault(sensor, dict(by=sensor, url=BASE + day + "/" + href,
                        listing_sha256=hashlib.sha256(content).hexdigest()))
    # Conflicting platforms at a shared minute stay unresolved.
    result = {time: next(iter(options.values())) for time, options in sorted(by_time.items()) if len(options) == 1}
    (ROOT / "research/events/dwh-sensors.json").write_text(json.dumps(result, indent=1) + "\n", encoding="utf8")
    print(len(result), "unambiguous catalog joins from", len(times), "observation times")
