#!/usr/bin/env python3
"""WCAG 2.x contrast check for the colour tokens in web/src/css/app.css.

Parses the three token blocks (light :root, prefers-color-scheme dark, and
:root[data-theme="dark"]), computes contrast for text pairs (4.5:1) and
non-text pairs (3:1: borders, controls, focus ring, active-line tint), prints a
table and exits non-zero on any unexpected result. It also fails if the two dark
blocks differ.

KNOWN_FAILURES lists pairs that fail today. They are tolerated so the check is
green now, but a NEW failure is reported, and a listed pair that starts passing
is reported too ("remove from KNOWN_FAILURES") so the list cannot go stale.
The list is empty since docs/redesign-plan.md step 14 (new tokens, --rekha-ui borders).
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

CSS = Path(__file__).resolve().parents[1] / "web" / "src" / "css" / "app.css"

TEXT, NONTEXT = 4.5, 3.0

# (label, foreground token, background token, minimum ratio)
# Token names are the plan 3.1 names: kaagaz (page), panna (surface), panna-active (active line),
# syahi / syahi-2 / syahi-3 (text), neel (action), hingul, hartal, hartal-soft, rekha-ui, focus, s1-s4.
_TEXT_FG = ["syahi", "syahi-2", "syahi-3", "neel", "hingul", "ok", "warn", "s1", "s2", "s3", "s4"]
_SURFACES = ("kaagaz", "panna", "panna-active")
PAIRS: list[tuple[str, str, str, float]] = []
for _bg in _SURFACES:
    for _fg in _TEXT_FG:
        PAIRS.append((f"text {_fg} on {_bg}", _fg, _bg, TEXT))
for _fg in ("syahi", "syahi-2", "syahi-3", "neel", "hingul", "s2", "s4"):
    PAIRS.append((f"text {_fg} on hartal-soft", _fg, "hartal-soft", TEXT))
PAIRS += [
    ("text on-action on neel", "on-action", "neel", TEXT),
    ("text on-action on ok", "on-action", "ok", TEXT),
    # non-text (WCAG 1.4.11): control borders, track, your-turn band edge, focus ring
    *[(f"ui rekha-ui on {_bg}", "rekha-ui", _bg, NONTEXT) for _bg in (*_SURFACES, "hartal-soft")],
    *[(f"ui focus on {_bg}", "focus", _bg, NONTEXT) for _bg in _SURFACES],
    *[(f"ui neel on {_bg}", "neel", _bg, NONTEXT) for _bg in _SURFACES],
]
# Pairs that only make sense in one theme: (theme, label, fg, bg, min).
# Light: the learner marker (hartal) needs a syahi outline because hartal on the page is 1.27:1.
# Dark: hartal on the page is a plain 3:1 non-text pair and needs no outline.
THEME_PAIRS: list[tuple[str, str, str, str, float]] = [
    ("light", "ui marker outline syahi on hartal", "syahi", "hartal", NONTEXT),
    ("light", "ui marker outline syahi on kaagaz", "syahi", "kaagaz", NONTEXT),
    ("dark", "ui marker hartal on kaagaz", "hartal", "kaagaz", NONTEXT),
]

# (theme, label) pairs that fail today. Empty since plan step 14: every text pair is 4.5:1 and every
# non-text pair 3:1 in both themes. A new entry here needs a written reason.
KNOWN_FAILURES: set[tuple[str, str]] = set()


def parse_tokens(body: str) -> dict[str, str]:
    return {k: v.strip().upper() for k, v in re.findall(r"--([\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\b", body)}


def _block(css: str, opener: str) -> str:
    i = css.find(opener)
    if i < 0:
        raise ValueError(f"token block not found: {opener}")
    j = css.index("{", i + len(opener) - 1 if opener.endswith("{") else i)
    depth, k = 0, j
    while True:
        if css[k] == "{":
            depth += 1
        elif css[k] == "}":
            depth -= 1
            if depth == 0:
                break
        k += 1
    return css[j + 1:k]


def load_blocks(css: str) -> dict[str, dict[str, str]]:
    media = _block(css, "@media (prefers-color-scheme:dark){:root:not([data-theme=\"light\"]){")
    return {
        "light": parse_tokens(_block(css, ":root{")),
        "dark-media": parse_tokens(media),
        "dark-attr": parse_tokens(_block(css, ':root[data-theme="dark"]{')),
    }


def luminance(hex_: str) -> float:
    h = hex_.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4)
    return 0.2126 * out[0] + 0.7152 * out[1] + 0.0722 * out[2]


def ratio(a: str, b: str) -> float:
    la, lb = luminance(a), luminance(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def evaluate(blocks: dict[str, dict[str, str]]):
    """Return (rows, problems). rows: (theme, label, ratio, min, status)."""
    problems: list[str] = []
    if blocks["dark-media"] != blocks["dark-attr"]:
        keys = sorted(set(blocks["dark-media"]) | set(blocks["dark-attr"]))
        diff = [k for k in keys if blocks["dark-media"].get(k) != blocks["dark-attr"].get(k)]
        problems.append("dark blocks differ: " + ", ".join(diff))
    rows = []
    for theme, toks in (("light", blocks["light"]), ("dark", blocks["dark-attr"])):
        for label, fg, bg, need in PAIRS + [(l, f, b, n) for t, l, f, b, n in THEME_PAIRS if t == theme]:
            if fg not in toks or bg not in toks:
                problems.append(f"{theme}: missing token for '{label}' ({fg}/{bg})")
                continue
            r = ratio(toks[fg], toks[bg])
            ok = r >= need
            known = (theme, label) in KNOWN_FAILURES
            if ok and known:
                status = "FIXED"
                problems.append(f"{theme}: '{label}' now passes ({r:.2f}); remove from KNOWN_FAILURES")
            elif ok:
                status = "pass"
            elif known:
                status = "known"
            else:
                status = "FAIL"
                problems.append(f"{theme}: '{label}' {r:.2f}:1 < {need}:1")
            rows.append((theme, label, r, need, status))
    return rows, problems


def main(argv: list[str]) -> int:
    path = Path(argv[1]) if len(argv) > 1 else CSS
    rows, problems = evaluate(load_blocks(path.read_text(encoding="utf-8")))
    print(f"{'theme':6} {'pair':42} {'ratio':>7} {'min':>5}  status")
    for theme, label, r, need, status in rows:
        print(f"{theme:6} {label:42} {r:7.2f} {need:5.1f}  {status}")
    known = sum(1 for r in rows if r[4] == "known")
    print(f"\n{len(rows)} pairs, {known} known failures, {len(problems)} problems")
    for p in problems:
        print("PROBLEM:", p)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
