"""Minimal Chrome DevTools Protocol driver (standard library only) for the browser tests
and benchmarks. Starts its own headless Chrome with a throwaway profile and stops only
that process tree.
"""

from __future__ import annotations

import base64
import json
import os
import shutil
import socket
import struct
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path

CANDIDATES = [os.environ.get("CHROME", ""), "google-chrome", "chromium", "chromium-browser",
              r"C:\Program Files\Google\Chrome\Application\chrome.exe",
              "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]


def find_chrome() -> str:
    for c in CANDIDATES:
        if c and (shutil.which(c) or Path(c).is_file()):
            return shutil.which(c) or c
    raise SystemExit("Chrome not found; set CHROME to its path")


class WebSocket:
    """Client-side RFC 6455, text frames only, localhost only."""

    def __init__(self, url: str, timeout: float):
        host, path = url.removeprefix("ws://").split("/", 1)
        h, p = host.split(":")
        self.s = socket.create_connection((h, int(p)), timeout=timeout)
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f"GET /{path} HTTP/1.1\r\nHost: {host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                        f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        self.buf = b""
        while b"\r\n\r\n" not in self.buf:
            self.buf += self.s.recv(4096)
        head, self.buf = self.buf.split(b"\r\n\r\n", 1)
        if b" 101 " not in head.split(b"\r\n")[0]:
            raise ConnectionError(head[:200])

    def send(self, text: str) -> None:
        b, mask = text.encode(), os.urandom(4)
        n = len(b)
        head = b"\x81" + (bytes([0x80 | n]) if n < 126 else b"\xfe" + struct.pack(">H", n) if n < 65536
                          else b"\xff" + struct.pack(">Q", n))
        self.s.sendall(head + mask + bytes(x ^ mask[i & 3] for i, x in enumerate(b)))

    def _read(self, n: int) -> bytes:
        while len(self.buf) < n:
            d = self.s.recv(1 << 16)
            if not d:
                raise ConnectionError("Chrome closed the connection")
            self.buf += d
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def recv(self) -> str:
        msg = b""
        while True:
            b0, b1 = self._read(2)
            n = b1 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._read(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._read(8))[0]
            data = self._read(n)
            if b0 & 0x0F in (1, 0, 2):
                msg += data
                if b0 & 0x80:
                    return msg.decode()


class Chrome:
    def __init__(self, angle: str = "default", window=(1440, 900), args=(), timeout: float = 120.0):
        self.dir = tempfile.mkdtemp(prefix="pelagos-chrome-")
        cmd = [find_chrome(), "--headless=new", f"--user-data-dir={self.dir}", "--remote-debugging-port=0",
               "--no-first-run", "--no-default-browser-check", "--disable-extensions",
               "--enable-precise-memory-info",
               "--disable-features=BackForwardCache",     # else every page left stays alive, some 400 MB each with a full window
               f"--window-size={window[0]},{window[1]}", *args]
        if angle != "default":
            cmd.append(f"--use-angle={angle}")
        if angle == "swiftshader":
            cmd.append("--enable-unsafe-swiftshader")
        if os.environ.get("CI"):
            cmd.append("--no-sandbox")   # container runners only
        self.timeout = timeout
        self.proc = subprocess.Popen([*cmd, "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        port_file = Path(self.dir) / "DevToolsActivePort"
        end = time.time() + 30
        def port() -> str:
            try:
                return port_file.read_text()
            except OSError:      # not there yet, or (Windows) still being written
                return ""
        while port().count("\n") < 1:
            if time.time() > end or self.proc.poll() is not None:
                self.close()
                raise RuntimeError("Chrome did not start")
            time.sleep(0.05)
        self.port = int(port_file.read_text().split()[0])
        pages = json.load(urllib.request.urlopen(f"http://127.0.0.1:{self.port}/json/list", timeout=10))
        self.ws = WebSocket(next(p for p in pages if p["type"] == "page")["webSocketDebuggerUrl"], timeout)
        self.n = 0
        self.events: list[dict] = []
        for d in ("Page", "Runtime", "Network", "Log"):
            self.call(f"{d}.enable")

    def call(self, method: str, **params):
        self.n += 1
        i = self.n
        self.ws.send(json.dumps({"id": i, "method": method, "params": params}))
        while True:
            m = json.loads(self.ws.recv())
            if m.get("id") == i:
                if "error" in m:
                    raise RuntimeError(f"{method}: {m['error']}")
                return m["result"]
            if "method" in m:
                self.events.append(m)

    def post(self, method: str, **params) -> None:
        """As call, but without waiting for the answer: a finger does not wait for the page either. The next call reads past it."""
        self.n += 1
        self.ws.send(json.dumps({"id": self.n, "method": method, "params": params}))

    def eval(self, js: str):
        """Evaluate (promises awaited) and return the JSON value."""
        r = self.call("Runtime.evaluate", expression=js, awaitPromise=True, returnByValue=True, userGesture=True)
        if "exceptionDetails" in r:
            e = r["exceptionDetails"]
            raise RuntimeError(e.get("exception", {}).get("description") or e.get("text"))
        return r["result"].get("value")

    def goto(self, url: str) -> None:
        self.call("Page.navigate", url=url)

    def wait(self, js: str, timeout: float = 60.0, every: float = 0.05):
        end = time.time() + timeout
        while time.time() < end:
            try:
                v = self.eval(js)
                if v:
                    return v
            except RuntimeError:
                pass   # page still navigating
            time.sleep(every)
        raise TimeoutError(f"timed out waiting for {js[:80]}")

    def screenshot(self, path) -> None:
        Path(path).write_bytes(base64.b64decode(self.call("Page.captureScreenshot", format="png")["data"]))

    def pids(self) -> dict[str, list[int]]:
        """Process ids of this Chrome by type (needs psutil)."""
        import psutil
        out: dict[str, list[int]] = {"browser": [self.proc.pid]}
        for c in psutil.Process(self.proc.pid).children(recursive=True):
            try:
                t = next((a.split("=", 1)[1] for a in c.cmdline() if a.startswith("--type=")), "other")
            except psutil.Error:
                continue
            out.setdefault(t, []).append(c.pid)
        return out

    def close(self) -> None:
        try:
            self.call("Browser.close")
        except Exception:
            pass
        try:
            self.proc.wait(10)
        except subprocess.TimeoutExpired:
            self.proc.kill()
        shutil.rmtree(self.dir, ignore_errors=True)

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()
