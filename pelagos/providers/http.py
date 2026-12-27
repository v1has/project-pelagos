"""Guarded HTTPS download used by every data provider and the site builder.

* https only, and only to hosts on the allow-list; every redirect hop is re-checked, so
  a feed cannot steer a job to another host or to an internal address;
* size and time limits are enforced while reading, not taken from headers;
* anything that looks like a credential is removed from error messages.
"""

from __future__ import annotations

import re
import time
import urllib.error
import urllib.parse
import urllib.request

ALLOWED_HOSTS = frozenset({
    "tds.hycom.org",
    "erddap.aoml.noaa.gov",                   # NOAA Global Drifter Program
    "nomads.ncep.noaa.gov", "noaa-gfs-bdp-pds.s3.amazonaws.com",
    "gibs.earthdata.nasa.gov",
    "www.nhc.noaa.gov", "www.ncei.noaa.gov",
    "satepsanone.nesdis.noaa.gov",            # NOAA/NESDIS satellite outlines of oil at sea
    "storage.googleapis.com",                 # dm_graphcast public bucket
    "github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com",
})
USER_AGENT = "pelagos-research/0.1"
_AUTH = re.compile(r"(?i)(authorization\s*[=:]\s*|\b(?:bearer|basic)\s+)(?:(?:bearer|basic|digest|token)\s+)?[^\s'\",]+")
_SECRET = re.compile(r"(?i)(token|api[_-]?key|access[_-]?key|secret|password|signature|sig|credential)"
                     r"(\s*[=:]\s*|\s+)[^\s&'\",]+")


class FetchError(OSError):
    pass


def redact(text: str) -> str:
    """Strip credential-like values, and whole query strings, from log text."""
    text = re.sub(r"(https?://)[^\s/@]+@", r"\1[redacted]@", str(text))
    text = re.sub(r"(https?://[^\s?'\"]+)\?[^\s'\"]+", r"\1?[query removed]", text)
    text = _AUTH.sub(lambda m: f"{m.group(1)}[redacted]", text)
    return _SECRET.sub(lambda m: f"{m.group(1)}{m.group(2)}[redacted]", text)


def check_url(url: str, allowed=ALLOWED_HOSTS) -> str:
    p = urllib.parse.urlsplit(url)
    if p.scheme != "https" or p.username or p.password or p.port not in (None, 443) or p.hostname not in allowed:
        raise FetchError(f"refused url {redact(url)[:200]}")
    return url


class _CheckedRedirects(urllib.request.HTTPRedirectHandler):
    max_redirections = 4

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(url: str, *, max_bytes: int, timeout: float = 60.0) -> bytes:
    """GET at most max_bytes within `timeout` seconds in total."""
    check_url(url)
    end = time.monotonic() + timeout
    opener = urllib.request.build_opener(_CheckedRedirects)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    parts, n = [], 0
    try:
        with opener.open(req, timeout=min(30.0, timeout)) as r:
            while b := r.read(1 << 16):
                n += len(b)
                if n > max_bytes:
                    raise FetchError(f"response larger than {max_bytes} bytes")
                if time.monotonic() > end:
                    raise FetchError(f"no complete response within {timeout:.0f} s")
                parts.append(b)
    except FetchError:
        raise
    except (urllib.error.URLError, OSError) as e:
        raise FetchError(redact(f"{url}: {e}")) from None
    return b"".join(parts)
