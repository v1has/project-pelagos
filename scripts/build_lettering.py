"""Draw Pelagos' own lettering and write it as a variable font, web/fonts/pelagos.woff.

    python scripts/build_lettering.py

Like the engraved lettering of instruments, every letter is one line of even width; a letter is stored
here as the path of the point that cuts it. The font follows two rules:

* ``slnt``: on nautical charts what is water is written sloping and what is solid upright. The slope is an
  axis (0 to 24 degrees), so that the page can let a name lean as far as its water is fast.
* ``wght``: the width of the line is an axis. It never changes how much room a letter takes, so words can
  grow heavier or be drawn in without anything moving.

Arches rise steeply and fall slowly, as waves do near a shore. Only numpy and the standard library are used:
the TrueType tables are written by hand below. The font is part of this project; nothing was copied from another.
"""

from __future__ import annotations

import math
import re
import struct
import zlib
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web" / "fonts" / "pelagos.woff"
UPM, ASC, DESC = 1000, 930, -270
WIDTH = {100: 26, 400: 78, 700: 132}      # of the line, by weight
SLOPE = 24.0
K = 0.60                                  # a circle would be 0.552: bowls are a little square, and stay open when small


def ring(cx, cy, rx, ry, k=K) -> str:
    return (f"M{cx + rx} {cy} C{cx + rx} {cy + k * ry} {cx + k * rx} {cy + ry} {cx} {cy + ry} C{cx - k * rx} {cy + ry} {cx - rx} {cy + k * ry} {cx - rx} {cy} "
            f"C{cx - rx} {cy - k * ry} {cx - k * rx} {cy - ry} {cx} {cy - ry} C{cx + k * rx} {cy - ry} {cx + rx} {cy - k * ry} {cx + rx} {cy}")


def drop(w, h, t=26) -> str:
    """A round of width w and height h that leans: its crest t ahead of the middle, its foot t behind."""
    x, y, k = w / 2, h / 2, K
    return (f"M{w} {y} C{w} {y + k * y} {x + t + k * (x - t)} {h} {x + t} {h} C{x + t - k * (x + t)} {h} 0 {y + (k - 0.12) * y} 0 {y} "
            f"C0 {y - k * y} {x - t - k * (x - t)} 0 {x - t} 0 C{x - t + k * (x + t)} 0 {w} {y - (k - 0.12) * y} {w} {y}")


BOWL = "M0 120 C25 45 85 0 165 0 C310 0 392 110 392 262 C392 400 325 480 210 480 C105 480 22 400 0 285"      # at the right of a stem
LOBE = "M392 195 C370 80 287 0 182 0 C67 0 0 80 0 218 C0 370 82 480 227 480 C307 480 367 435 392 360"
ARCH = "M0 215 C18 380 120 480 238 480 C335 480 372 410 372 300 L372 0"
SIX = "M338 622 C306 676 264 700 216 700 C72 700 0 550 0 322 C0 110 66 0 186 0 C310 0 380 85 380 215 C380 345 310 425 200 425 C100 425 25 360 5 250"

# name or character: (path, room at the left, room at the right). "." in a path is a dot: ".x y r".
STEM, ROUND, OPEN, SLANT = 100, 74, 54, 32
G: dict[str, tuple[str, float, float]] = {
    "a": ("M22 378 C48 446 112 480 194 480 C295 480 342 420 342 318 L342 0 M342 290 C300 278 250 280 196 270 C62 246 0 205 0 124 C0 44 58 0 140 0 C245 0 326 72 342 190", 58, STEM),
    "b": ("M0 740 L0 0 " + BOWL, STEM, ROUND), "c": ("M352 392 C322 450 278 480 224 480 C82 480 0 370 0 218 C0 80 66 0 182 0 C248 0 305 34 346 100", ROUND, OPEN),
    "d": ("M390 740 L390 0 " + LOBE, ROUND, STEM), "e": ("M6 212 L388 292 C380 412 322 480 224 480 C84 480 0 370 0 218 C0 80 68 0 190 0 C262 0 322 32 366 96", ROUND, ROUND),
    "f": ("M178 730 C52 752 0 700 0 590 L0 0 M0 470 L172 470", 84, 16), "g": ("M390 480 L390 -50 C390 -165 315 -218 192 -218 C120 -218 62 -198 22 -158 " + LOBE, ROUND, STEM),
    "h": ("M0 740 L0 0 " + ARCH, STEM, 84), "i": ("M0 480 L0 0 .0 672 1.3", STEM, STEM), "j": ("M60 480 L60 -90 C60 -188 15 -222 -65 -210 .60 672 1.3", 60, STEM),
    "k": ("M0 740 L0 0 M335 480 L0 165 M128 285 L355 0", STEM, SLANT), "l": ("M0 740 L0 120 C0 30 38 -4 118 6", STEM, 44),
    "m": ("M0 480 L0 0 M0 215 C16 380 104 480 204 480 C286 480 316 410 316 300 L316 0 M316 215 C332 380 420 480 520 480 C602 480 632 410 632 300 L632 0", STEM, 84),
    "n": ("M0 480 L0 0 " + ARCH, STEM, 84), "o": (drop(412, 480), ROUND, ROUND), "p": ("M0 480 L0 -215 " + BOWL, STEM, ROUND), "q": ("M390 480 L390 -215 " + LOBE, ROUND, STEM),
    "r": ("M0 480 L0 0 M0 215 C16 385 110 500 238 468", STEM, 8), "s": ("M312 400 C278 455 225 480 162 480 C72 480 16 436 16 366 C16 284 88 264 170 245 C262 223 330 200 330 122 C330 45 262 0 166 0 C92 0 36 26 0 78", 54, 54),
    "t": ("M0 650 L0 135 C0 30 56 -10 168 12 M0 470 L172 470", 84, 30), "u": ("M372 480 L372 0 M372 265 C354 100 252 0 134 0 C37 0 0 70 0 180 L0 480", 84, STEM),
    "v": ("M0 480 L192 0 L384 480", SLANT, SLANT), "w": ("M0 480 L150 0 L300 450 L450 0 L600 480", SLANT, SLANT), "x": ("M0 480 L350 0 M350 480 L0 0", 36, 36),
    "y": ("M0 480 L198 0 M390 480 L168 -110 C135 -195 92 -222 20 -208", SLANT, SLANT), "z": ("M8 480 L335 480 L0 0 L345 0", 50, 50),
    "A": ("M0 0 L275 700 L550 0 M92 235 L458 235", SLANT, SLANT), "B": ("M0 0 L0 700 L228 700 C350 700 405 632 405 538 C405 440 345 375 228 375 L0 375 M228 375 C370 375 440 300 440 190 C440 72 362 0 235 0 L0 0", STEM, ROUND),
    "C": ("M505 560 C450 652 378 700 290 700 C108 700 0 560 0 350 C0 140 108 0 290 0 C378 0 450 48 505 140", ROUND, OPEN), "D": ("M0 0 L0 700 L180 700 C392 700 515 570 515 350 C515 130 392 0 180 0 L0 0", STEM, ROUND),
    "E": ("M400 700 L0 700 L0 0 L408 0 M0 368 L345 368", STEM, 46), "F": ("M395 700 L0 700 L0 0 M0 355 L335 355", STEM, 34),
    "G": ("M510 575 C455 655 380 700 292 700 C108 700 0 560 0 350 C0 140 108 0 292 0 C392 0 480 40 532 112 L532 330 L335 330", ROUND, 84), "H": ("M0 700 L0 0 M490 700 L490 0 M0 362 L490 362", STEM, STEM),
    "I": ("M0 700 L0 0", STEM, STEM), "J": ("M265 700 L265 190 C265 60 205 0 105 0 C62 0 28 10 0 30", 44, STEM), "K": ("M0 700 L0 0 M430 700 L0 265 M150 417 L455 0", STEM, SLANT), "L": ("M0 700 L0 0 L385 0", STEM, 34),
    "M": ("M0 0 L0 700 L300 190 L600 700 L600 0", STEM, STEM), "N": ("M0 0 L0 700 L490 0 L490 700", STEM, STEM), "O": (drop(600, 700, 30), ROUND, ROUND),
    "P": ("M0 0 L0 700 L238 700 C372 700 432 625 432 512 C432 398 368 322 238 322 L0 322", STEM, 50), "Q": (drop(600, 700, 30) + " M385 165 L560 -55", ROUND, 60),
    "R": ("M0 0 L0 700 L238 700 C372 700 432 628 432 518 C432 405 368 335 238 335 L0 335 M240 335 L455 0", STEM, 34), "S": ("M412 588 C368 662 300 700 215 700 C100 700 28 636 28 535 C28 425 112 394 224 365 C352 332 436 298 436 180 C436 65 346 0 226 0 C130 0 50 40 0 118", 56, 58),
    "T": ("M0 700 L500 700 M250 700 L250 0", 30, 30), "U": ("M0 700 L0 250 C0 88 82 0 240 0 C398 0 480 88 480 250 L480 700", 86, 86), "V": ("M0 700 L268 0 L536 700", SLANT, SLANT),
    "W": ("M0 700 L190 0 L385 640 L580 0 L770 700", SLANT, SLANT), "X": ("M0 700 L450 0 M450 700 L0 0", 36, 36), "Y": ("M0 700 L240 330 L480 700 M240 330 L240 0", SLANT, SLANT), "Z": ("M8 700 L440 700 L0 0 L452 0", 46, 46),
    "&": ("M470 290 C450 110 350 0 200 0 C80 0 0 65 0 175 C0 280 80 335 165 385 C250 435 300 480 300 560 C300 640 250 700 175 700 C100 700 50 645 50 570 C50 490 100 420 165 340 L455 0", 54, 34),
    "@": (ring(300, 290, 135, 145) + " M435 430 L435 220 C435 160 470 140 510 140 C590 140 630 220 630 330 C630 550 500 690 320 690 C130 690 0 540 0 330 C0 110 130 -40 330 -40 C400 -40 460 -25 510 5", 60, 60),
    "?": ("M0 565 C22 652 90 700 172 700 C280 700 338 642 338 548 C338 415 168 395 168 215 .168 0 1.35", 50, 50), "!": ("M0 700 L0 215 .0 0 1.35", STEM, STEM),
    ".": (".0 0 1.35", 78, 78), ",": ("M18 18 L-28 -120", 92, 70), ":": (".0 0 1.35 .0 420 1.35", 86, 86), ";": ("M18 18 L-28 -120 .10 420 1.35", 92, 76), "…": (".0 0 1.35 .230 0 1.35 .460 0 1.35", 78, 78), "·": (".0 270 1.3", 92, 92), "•": (".0 290 2.4", 130, 130),
    "-": ("M0 250 L215 250", 62, 62), "–": ("M0 250 L420 250", 50, 50), "—": ("M0 250 L760 250", 50, 50), "_": ("M0 -120 L480 -120", 10, 10), "|": ("M0 780 L0 -200", 110, 110), "/": ("M0 -70 L300 760", 30, 30), "\\": ("M0 760 L300 -70", 30, 30),
    "(": ("M170 790 C55 660 0 490 0 300 C0 110 55 -60 170 -190", 80, 34), ")": ("M0 790 C115 660 170 490 170 300 C170 110 115 -60 0 -190", 34, 80), "[": ("M160 780 L0 780 L0 -180 L160 -180", 92, 40), "]": ("M0 780 L160 780 L160 -180 L0 -180", 40, 92),
    "{": ("M200 780 C90 780 100 690 100 560 C100 380 70 300 0 300 C70 300 100 220 100 40 C100 -90 90 -180 200 -180", 50, 40), "}": ("M0 780 C110 780 100 690 100 560 C100 380 130 300 200 300 C130 300 100 220 100 40 C100 -90 110 -180 0 -180", 40, 50),
    "'": ("M0 730 L0 550", 78, 78), '"': ("M0 730 L0 550 M150 730 L150 550", 78, 78), "’": ("M30 725 L-12 565", 70, 60), "‘": ("M-12 725 L30 565", 70, 60), "“": ("M-12 725 L30 565 M128 725 L170 565", 70, 60), "”": ("M30 725 L-12 565 M170 725 L128 565", 70, 60),
    "′": ("M55 730 L0 540", 50, 60), "″": ("M55 730 L0 540 M185 730 L130 540", 50, 60), "°": (ring(98, 600, 98, 98, 0.552), 56, 56), "*": ("M130 730 L130 450 M8 660 L252 520 M8 520 L252 660", 60, 60), "~": ("M0 220 C70 330 160 330 230 265 C300 200 390 200 460 310", 60, 60), "^": ("M0 480 L170 720 L340 480", 50, 50), "`": ("M0 730 L90 600", 70, 70),
    "#": ("M150 700 L70 0 M390 700 L310 0 M30 480 L460 480 M0 220 L430 220", 50, 50), "$": ("M352 575 C315 632 258 662 190 662 C95 662 35 612 35 532 C35 445 105 415 195 393 C298 367 370 338 370 240 C370 150 298 98 198 98 C118 98 48 130 8 192 M190 780 L190 -20", 60, 60), "%": (ring(120, 560, 120, 140) + " " + ring(480, 140, 120, 140) + " M510 700 L90 0", 56, 56),
    "<": ("M340 520 L0 300 L340 80", 70, 80), ">": ("M0 520 L340 300 L0 80", 80, 70), "‹": ("M150 430 L0 250 L150 70", 60, 70), "›": ("M0 430 L150 250 L0 70", 70, 60), "«": ("M150 430 L0 250 L150 70 M330 430 L180 250 L330 70", 60, 70), "»": ("M0 430 L150 250 L0 70 M180 430 L330 250 L180 70", 70, 60),
    "→": ("M0 250 L620 250 M430 420 L620 250 L430 80", 60, 60), "←": ("M620 250 L0 250 M190 420 L0 250 L190 80", 60, 60), "↑": ("M170 -20 L170 640 M0 450 L170 640 L340 450", 60, 60), "↓": ("M170 660 L170 0 M0 190 L170 0 L340 190", 60, 60), "↕": ("M150 -40 L150 700 M0 530 L150 700 L300 530 M0 130 L150 -40 L300 130", 60, 60), "↔": ("M0 250 L700 250 M170 400 L0 250 L170 100 M530 400 L700 250 L530 100", 60, 60), "↻": ("M520 420 C480 560 390 620 280 620 C110 620 0 500 0 320 C0 140 110 20 280 20 C410 20 510 90 545 200 M535 610 L520 420 L335 440", 60, 60),
    "ζ": ("M60 730 L330 730 C130 610 0 430 0 220 C0 70 80 20 200 12 C300 5 320 -60 290 -120 C270 -160 230 -190 180 -200", 56, 40), "π": ("M0 480 L470 480 M110 480 L110 0 M350 480 L350 120 C350 30 390 -5 460 8", 40, 40), "µ": ("M0 480 L0 -215 M370 480 L370 0 M370 210 C345 80 250 0 145 0 C40 0 0 75 0 190", STEM, STEM), "Δ": ("M0 0 L275 700 L550 0 L0 0", 40, 40), "σ": (ring(200, 225, 200, 225) + " M200 450 L460 450", ROUND, 30), "≈": ("M0 330 C60 420 140 420 200 370 C260 320 340 320 400 410 M0 140 C60 230 140 230 200 180 C260 130 340 130 400 220", 70, 70),
    "▶": ("M0 0 L0 560 L440 280 L0 0", 80, 60), "×": ("M0 460 L300 160 M300 460 L0 160", 100, 100),
}
DIGITS = {
    "0": drop(380, 700, 18), "1": "M65 560 L225 700 L225 0", "2": "M15 552 C35 650 100 700 192 700 C302 700 362 632 362 528 C362 425 300 345 205 240 L0 0 L385 0",
    "3": "M12 598 C52 665 110 700 185 700 C293 700 352 638 352 545 C352 442 288 385 178 385 C305 385 378 315 378 198 C378 72 300 0 180 0 C95 0 35 36 0 108", "4": "M285 0 L285 700 L0 190 L395 190",
    "5": "M345 700 L72 700 L45 395 C85 428 135 446 190 446 C312 446 378 355 378 226 C378 85 300 0 180 0 C95 0 35 36 0 102", "6": SIX, "7": "M0 700 L378 700 L135 0", "8": ring(190, 535, 165, 165) + " " + ring(190, 185, 190, 185),
    "−": "M0 320 L370 320", "+": "M0 320 L370 320 M185 505 L185 135", "=": "M0 415 L370 415 M0 225 L370 225", "±": "M0 400 L370 400 M185 570 L185 230 M0 60 L370 60",
}
TAB = 560      # figures all take the same room


def parse(d: str) -> list:
    """-> strokes, each a list of cubics (4 points), split where the direction changes; dots as (x, y, r)."""
    out, cur, pos = [], [], None
    for c, rest in re.findall(r"([MLC@])([^MLC@]*)", re.sub(r"(?:(?<=\s)|^)\.(?=-?\d)", "@", d)):
        v = [float(x) for x in rest.split()]
        if c == "M":
            if cur:
                out.append(cur)
            cur, pos = [], np.array(v)
        elif c == "L":
            q = np.array(v)
            cur.append(np.array([pos, pos + (q - pos) / 3, pos + (q - pos) * 2 / 3, q]))
            pos = q
        elif c == "C":
            p = np.array(v).reshape(3, 2)
            cur.append(np.array([pos, *p]))
            pos = p[2]
        else:
            out.append(tuple(v))
    if cur:
        out.append(cur)
    done = []
    for s in out:
        if isinstance(s, tuple):
            done.append(s)
            continue
        part = [s[0]]
        for a, b in zip(s, s[1:]):
            ta, tb = a[3] - a[2], b[1] - b[0]
            if np.dot(ta, tb) < 0.985 * np.linalg.norm(ta) * np.linalg.norm(tb):
                done.append(part)
                part = []
            part.append(b)
        done.append(part)
    return done


def samples(stroke: list) -> tuple[np.ndarray, np.ndarray]:
    """Points and unit directions along a smooth stroke, close enough for quadratic pieces between them."""
    pts, dirs = [], []
    for i, c in enumerate(stroke):
        d1, d2 = c[1] - c[0], c[3] - c[2]
        turn = abs(math.atan2(d1[0] * d2[1] - d1[1] * d2[0], float(np.dot(d1, d2))))
        bend = np.linalg.norm((c[1] - c[0]) - (c[3] - c[0]) / 3) + np.linalg.norm((c[2] - c[0]) - (c[3] - c[0]) * 2 / 3)
        n = 1 if bend < 1 else max(2, math.ceil(turn / (math.pi / 5)))
        for t in np.linspace(0, 1, n + 1)[0 if i == 0 else 1:]:
            u = 1 - t
            pts.append(u**3 * c[0] + 3 * u * u * t * c[1] + 3 * u * t * t * c[2] + t**3 * c[3])
            d = u * u * (c[1] - c[0]) + 2 * u * t * (c[2] - c[1]) + t * t * (c[3] - c[2])
            dirs.append(d / np.linalg.norm(d))
    return np.array(pts), np.array(dirs)


def outline(stroke, w: float) -> list[tuple[float, float, bool]]:
    """The line of width w around a stroke: the same points for every width, so widths can be blended."""
    if isinstance(stroke, tuple):
        x, y, r = stroke
        r *= w / 2
        t = math.tan(math.pi / 8)
        return [p for k in range(8) for a in [k * math.pi / 4] for p in
                ((x + r * math.cos(a), y - r * math.sin(a), True), (x + r * (math.cos(a) - t * math.sin(a)), y - r * (math.sin(a) + t * math.cos(a)), False))]
    P, T = samples(stroke)
    N = np.stack([-T[:, 1], T[:, 0]], 1) * (w / 2)
    ring_ = []

    def side(p, t):
        for i in range(len(p)):
            ring_.append((*p[i], True))
            if i + 1 < len(p):
                cr = t[i][0] * t[i + 1][1] - t[i][1] * t[i + 1][0]
                if abs(cr) > 1e-3:      # where the two tangents meet
                    d = p[i + 1] - p[i]
                    ring_.append((*(p[i] + t[i] * (d[0] * t[i + 1][1] - d[1] * t[i + 1][0]) / cr), False))

    def cap(c, n, t):      # half a circle from c + n round to c - n, in direction t
        h = math.tan(math.pi / 8)
        ang = [0, math.pi / 4, math.pi / 2, 3 * math.pi / 4, math.pi]
        f = np.linalg.norm(n) * t
        for k in range(4):
            a = ang[k]
            q = c + n * math.cos(a) + f * math.sin(a)
            g = -n * math.sin(a) + f * math.cos(a)
            if k:
                ring_.append((*q, True))
            ring_.append((*(q + h * g), False))

    side(P + N, T)
    cap(P[-1], N[-1], T[-1])
    side((P - N)[::-1], -T[::-1])
    cap(P[0], -N[0], -T[0])
    return ring_


def glyphs() -> dict[str, dict]:
    """character -> strokes and width of its room."""
    out = {" ": dict(strokes=[], adv=270), "\u00a0": dict(strokes=[], adv=270), "\u202f": dict(strokes=[], adv=150), "\u2009": dict(strokes=[], adv=150)}

    def move(strokes, dx, dy=0.0, k=1.0):
        return [(s[0] * k + dx, s[1] * k + dy, s[2]) if isinstance(s, tuple) else [c * k + np.array([dx, dy]) for c in s] for s in strokes]

    for ch, (d, l, r) in G.items():
        st = parse(d)
        xs = [x for s in st for x in ([s[0]] if isinstance(s, tuple) else np.concatenate(s)[:, 0])]
        out[ch] = dict(strokes=move(st, l - min(min(xs), 0) if ch in ",;’‘“”j" else l), adv=round(max(xs) - (min(min(xs), 0) if ch in ",;’‘“”j" else 0) + l + r))
    for ch, d in DIGITS.items():
        out[ch] = dict(strokes=move(parse(d), (TAB - 380) / 2), adv=TAB)
    turned = [[np.array([[380 - x, 700 - y] for x, y in c]) for c in s] for s in parse(SIX)]
    out["9"] = dict(strokes=move(turned, (TAB - 380) / 2), adv=TAB)
    for hi, lo in {"⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "−"}.items():
        out[hi] = dict(strokes=move(out[lo]["strokes"], 0, 330, 0.6), adv=round(TAB * 0.6), thin=0.8)
    for lo, n in {"₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4", "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9"}.items():
        out[lo] = dict(strokes=move(out[n]["strokes"], 0, -120, 0.6), adv=round(TAB * 0.6), thin=0.8)
    # letters with marks above
    marks = {"acute": "M0 0 L90 130", "grave": "M90 0 L0 130", "dia": ".0 50 1.2 .170 50 1.2", "hat": "M0 0 L85 110 L170 0", "tilde": "M0 40 C45 105 95 95 125 65 C155 35 200 30 240 95"}
    for base, mark, res in [("e", "acute", "é"), ("e", "grave", "è"), ("a", "acute", "á"), ("o", "acute", "ó"), ("u", "acute", "ú"), ("u", "dia", "ü"), ("o", "dia", "ö"), ("a", "dia", "ä"), ("n", "tilde", "ñ"), ("a", "tilde", "ã"), ("e", "hat", "ê"), ("o", "hat", "ô"), ("O", "dia", "Ö"), ("U", "dia", "Ü"), ("A", "dia", "Ä"), ("E", "acute", "É")]:
        m = parse(marks[mark])
        wide = max(x for s in m for x in ([s[0]] if isinstance(s, tuple) else np.concatenate(s)[:, 0]))
        b = out[base]
        out[res] = dict(strokes=b["strokes"] + move(m, (b["adv"] - wide) / 2, 790 if base.isupper() else 590), adv=b["adv"])
    dotless = out["i"]
    out["í"] = dict(strokes=[s for s in dotless["strokes"] if not isinstance(s, tuple)] + move(parse(marks["acute"]), dotless["adv"] / 2 - 30, 590), adv=dotless["adv"])
    return out


def kerning(gl: dict) -> dict[tuple[str, str], int]:
    """Pairs that stand too far apart or too close, judged by the space between them, height by height."""
    letters = [c for c in gl if c.isalpha() and c.isascii()] + list(",.’-")
    bands = np.arange(-200, 760, 40)
    prof = {}
    for c in letters:
        lo, hi = np.full(len(bands), np.inf), np.full(len(bands), -np.inf)
        for s in gl[c]["strokes"]:
            p = np.array([s[:2]]) if isinstance(s, tuple) else np.concatenate([np.stack([(1 - t)**3 * q[0] + 3 * (1 - t)**2 * t * q[1] + 3 * (1 - t) * t * t * q[2] + t**3 * q[3] for t in np.linspace(0, 1, 24)]) for q in s])
            for x, y in p:
                k = np.abs(bands - y) < 46
                lo[k], hi[k] = np.minimum(lo[k], x), np.maximum(hi[k], x)
        prof[c] = (lo, gl[c]["adv"] - hi)

    def space(a, b):
        gap = np.minimum(prof[a][1], 330) + np.minimum(prof[b][0], 330)
        near = (bands > -60) & (bands < (740 if a.isupper() or b.isupper() else 520))
        gap = np.minimum(gap[near], 330)
        return float(0.35 * gap.min() + 0.65 * gap.mean())

    want = space("n", "n")
    out = {}
    for a in letters:
        for b in letters:
            k = 0.62 * (want - space(a, b))
            if a.islower() and b.isupper() or a in ",.’-":
                continue
            if b in ",.’-":      # points and dashes only move under what overhangs them
                if a not in "FPTVWYrvwy":
                    continue
                k = max(k, -60)
            k = max(-95, min(30, k))
            if abs(k) >= 16:
                out[a, b] = round(k)
    return out


# ---------------------------------------------------------------- the file
def pad(b: bytes) -> bytes:
    return b + b"\0" * (-len(b) % 4)


def simple_glyph(points: np.ndarray, on: list[bool], ends: list[int]) -> bytes:
    if not ends:
        return b""
    p = points.astype(int)
    out = struct.pack(">hhhhh", len(ends), *p.min(0), *p.max(0)) + struct.pack(f">{len(ends)}H", *ends) + struct.pack(">H", 0)
    flags, xs, ys, prev = bytearray(), b"", b"", np.zeros(2, int)
    for i, q in enumerate(p):
        dx, dy = (int(v) for v in q - prev)
        prev = q
        f = int(on[i]) | (0x40 if i == 0 else 0)      # 0x40: the pieces of a letter overlap
        for d, short, same in ((dx, 2, 16), (dy, 4, 32)):
            if d == 0:
                f |= same
                add = b""
            elif -256 < d < 256:
                f |= short | (same if d > 0 else 0)
                add = bytes([abs(d)])
            else:
                add = struct.pack(">h", d)
            if short == 2:
                xs += add
            else:
                ys += add
        flags.append(f)
    return pad(out + bytes(flags) + xs + ys)


def packed(deltas: np.ndarray) -> bytes:
    d, out, i = [int(v) for v in deltas], bytearray(), 0
    kind = lambda v: 0 if v == 0 else 1 if -128 <= v <= 127 else 2
    while i < len(d):
        k, j = kind(d[i]), i
        while j < len(d) and j - i < 64 and kind(d[j]) == k:
            j += 1
        n = j - i - 1
        out.append({0: 0x80, 1: 0, 2: 0x40}[k] | n)
        if k:
            out += struct.pack(f">{j - i}{'b' if k == 1 else 'h'}", *d[i:j])
        i = j
    return bytes(out)


def build() -> bytes:
    gl = glyphs()
    chars = sorted(gl, key=ord)
    index = {c: i + 1 for i, c in enumerate(chars)}
    box = dict(strokes=parse("M0 0 L0 700 L400 700 L400 0 L0 0"), adv=580)
    items = [dict(strokes=[[c + np.array([90, 0]) for c in s] for s in box["strokes"]], adv=580)] + [gl[c] for c in chars]
    tan = math.tan(math.radians(SLOPE))
    glyf, loca, gvar, hmtx, most, xmin_all, box_all = b"", [0], [], b"", (0, 0), [], []
    for g in items:
        shape = {}
        for wt, w in WIDTH.items():
            rings = [outline(s, w * g.get("thin", 1)) for s in g["strokes"]]
            shape[wt] = np.array([p[:2] for r in rings for p in r], float).reshape(-1, 2)
        on = [p[2] for r in rings for p in r]
        ends = list(np.cumsum([len(r) for r in rings]) - 1)
        base = np.round(shape[400])
        data = simple_glyph(base, on, [int(e) for e in ends])
        glyf += data
        loca.append(len(glyf))
        x0 = int(base[:, 0].min()) if len(base) else 0
        hmtx += struct.pack(">Hh", g["adv"], x0)
        xmin_all.append(x0)
        if len(base):
            box_all.append((*base.min(0), *base.max(0)))
        most = (max(most[0], len(base)), max(most[1], len(ends)))
        if not len(base):
            gvar.append(b"")
            continue
        lean = lambda s: np.stack([s[:, 1] * tan, np.zeros(len(s))], 1)
        light, heavy = shape[100] - shape[400], shape[700] - shape[400]
        tuples = [light, heavy, lean(shape[400]), lean(light), lean(heavy)]
        body, head = b"\0", b""      # one leading zero: every point moves
        for k, d in enumerate(tuples):
            d = np.concatenate([np.round(d), np.zeros((4, 2))])
            ser = packed(d[:, 0]) + packed(d[:, 1])
            head += struct.pack(">HH", len(ser), k)
            body += ser
        gvar.append(pad(struct.pack(">HH", 0x8000 | len(tuples), 4 + len(head)) + head + body))
    n = len(items)
    f2 = lambda *v: struct.pack(f">{len(v)}h", *(round(x * 16384) for x in v))
    shared = f2(-1, 0) + f2(1, 0) + f2(0, -1) + f2(-1, -1) + f2(1, -1)
    head_len = 20 + 4 * (n + 1)
    offs = np.cumsum([0] + [len(b) for b in gvar])
    t: dict[str, bytes] = {}
    t["gvar"] = struct.pack(">HHHHIHHI", 1, 0, 2, 5, head_len, n, 1, head_len + len(shared)) + struct.pack(f">{n + 1}I", *(int(o) for o in offs)) + shared + b"".join(gvar)
    names = {1: "Pelagos Lettering", 2: "Regular", 3: "Pelagos Lettering 1", 4: "Pelagos Lettering", 5: "Version 1.0", 6: "PelagosLettering-Regular", 256: "Weight", 257: "Slope"}
    raw, recs = b"", b""
    for i, s in names.items():
        e = s.encode("utf-16-be")
        recs += struct.pack(">6H", 3, 1, 0x409, i, len(e), len(raw))
        raw += e
    t["name"] = struct.pack(">HHH", 0, len(names), 6 + len(recs)) + recs + raw
    fx = lambda v: round(v * 65536)
    t["fvar"] = struct.pack(">HHHHHHHH", 1, 0, 16, 2, 2, 20, 0, 12) + b"wght" + struct.pack(">iiiHH", fx(100), fx(400), fx(700), 0, 256) + b"slnt" + struct.pack(">iiiHH", fx(-SLOPE), 0, 0, 0, 257)
    b = np.array(box_all)
    xmin, ymin, xmax, ymax = int(b[:, 0].min()), int(b[:, 1].min()), int(b[:, 2].max()), int(b[:, 3].max())
    advs = [g["adv"] for g in items]
    t["head"] = struct.pack(">HHIIIHHqqhhhhHHhhh", 1, 0, 0x10000, 0, 0x5F0F3CF5, 0b1011, UPM, 3849984000, 3849984000, xmin, ymin, xmax, ymax, 0, 8, 2, 1, 0)
    t["hhea"] = struct.pack(">HHhhhHhhhhhhhhhhhH", 1, 0, ASC, DESC, 0, max(advs), min(xmin_all), 0, xmax, 1, 0, 0, 0, 0, 0, 0, 0, n)
    t["maxp"] = struct.pack(">IHHHHHHHHHHHHHH", 0x10000, n, most[0], most[1], 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0)
    t["hmtx"], t["glyf"], t["loca"] = hmtx, glyf, struct.pack(f">{n + 1}I", *loca)
    t["OS/2"] = (struct.pack(">HhHHH", 4, round(np.mean(advs)), 400, 5, 0) + struct.pack(">10h", 600, 600, 0, 120, 600, 600, 0, 330, 60, 300) + struct.pack(">h", 0) + bytes(10)
                 + struct.pack(">4I", 0b1 | 1 << 31, 0, 0, 0) + b"PLGS" + struct.pack(">HHH", 0x40, min(ord(c) for c in chars), min(0xFFFF, max(ord(c) for c in chars)))
                 + struct.pack(">hhhHH", ASC, DESC, 0, ASC, -DESC) + struct.pack(">II", 1, 0) + struct.pack(">hhHHH", 480, 700, 0, 32, 2))
    t["post"] = struct.pack(">IiihhIIIII", 0x30000, 0, -130, 60, 0, 0, 0, 0, 0, 0)
    # cmap format 4: runs of neighbouring characters
    runs, codes = [], [(ord(c), index[c]) for c in chars]
    for c, g in codes:
        if runs and c == runs[-1][1] + 1 and g == runs[-1][2] + c - runs[-1][0]:
            runs[-1][1] = c
        else:
            runs.append([c, c, g])
    runs.append([0xFFFF, 0xFFFF, 0])
    s = len(runs)
    p2 = 2 ** int(math.log2(s))
    sub = struct.pack(">HHHH", s * 2, p2 * 2, int(math.log2(p2)), (s - p2) * 2) + struct.pack(f">{s}H", *(r[1] for r in runs)) + b"\0\0" + struct.pack(f">{s}H", *(r[0] for r in runs)) \
        + struct.pack(f">{s}H", *((r[2] - r[0]) % 65536 if r[0] != 0xFFFF else 1 for r in runs)) + bytes(2 * s)
    t["cmap"] = struct.pack(">HHHHI", 0, 1, 3, 1, 12) + struct.pack(">HHH", 4, 6 + len(sub), 0) + sub
    pairs = sorted((index[a], index[b_], v) for (a, b_), v in kerning(gl).items())
    p2 = 2 ** int(math.log2(len(pairs)))
    body = struct.pack(">HHHH", len(pairs), p2 * 6, int(math.log2(p2)), (len(pairs) - p2) * 6) + b"".join(struct.pack(">HHh", *q) for q in pairs)
    t["kern"] = struct.pack(">HH", 0, 1) + struct.pack(">HHH", 0, min(0xFFFF, 6 + len(body)), 1) + body
    return woff(t)


def checksum(b: bytes) -> int:
    b = pad(b)
    return sum(struct.unpack(f">{len(b) // 4}I", b)) % 2**32


def woff(t: dict[str, bytes]) -> bytes:
    tags = sorted(t)
    s = len(tags)
    p2 = 2 ** int(math.log2(s))
    sfnt = struct.pack(">IHHHH", 0x10000, s, p2 * 16, int(math.log2(p2)), (s - p2) * 16)
    off = 12 + 16 * s
    for k in tags:
        sfnt += k.encode() + struct.pack(">III", checksum(t[k]), off, len(t[k]))
        off += len(pad(t[k]))
    whole = checksum(sfnt) + sum(checksum(t[k]) for k in tags)
    t["head"] = t["head"][:8] + struct.pack(">I", (0xB1B0AFBA - whole) % 2**32) + t["head"][12:]
    at, dirs, data = 44 + 20 * s, b"", b""
    for k in tags:
        z = zlib.compress(t[k], 9)
        z = z if len(z) < len(t[k]) else t[k]
        plain = t[k][:8] + b"\0\0\0\0" + t[k][12:] if k == "head" else t[k]
        dirs += k.encode() + struct.pack(">IIII", at + len(data), len(z), len(t[k]), checksum(plain))
        data += pad(z)
    return b"wOFF" + struct.pack(">IIHHIHHIIIII", 0x10000, at + len(data), s, 0, off, 1, 0, 0, 0, 0, 0, 0) + dirs + data


if __name__ == "__main__":
    data = build()
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_bytes(data)
    print(f"{OUT.relative_to(ROOT)}: {len(data) / 1000:.1f} kB, {len(glyphs())} characters")
