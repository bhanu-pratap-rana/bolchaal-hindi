#!/usr/bin/env python3
"""WCAG 2.x contrast check for the colour tokens in web/src/css/base.css.

base.css has page tokens (light :root, and two identical dark blocks) and surfaces that replace some of them:
.on-ink (the scene, the footer, dark bands), .on-stock (one of the four part colours) and .on-page (a white sheet).
A surface inherits what it does not set, so every surface is built here as the page tokens of the theme plus its own.
Checked on each surface: text 4.5:1 (also words not spoken yet, --text-wait, and the four speaker colours) and
non-text 3:1 (control edges, the graphic accent, the focus ring). Also the constant pairs: ink on orange, tabs, buttons.
Exits non-zero on any failure, or when the two dark blocks differ. There is no list of tolerated failures.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

CSS = Path(__file__).resolve().parents[1] / "web" / "src" / "css" / "base.css"

TEXT, NONTEXT = 4.5, 3.0
STOCKS = ("move", "city", "help", "folk")
TEXT_FG = ("text", "text-2", "text-wait", "ok", "no", "s1", "s2", "s3", "s4")
UI_FG = ("line", "mark", "focus")
# the same in both themes and on every surface
CONSTANT = [("text ink on orange", "ink", "hot", TEXT), ("text on-hot on orange", "on-hot", "hot", TEXT),
            ("text ink on white (tab, button)", "ink", "white", TEXT), ("text white on ink (current tab)", "white", "ink", TEXT)]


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
        "ink": parse_tokens(_block(css, "\n.on-ink{")),
        "print": parse_tokens(_block(css, "\n.on-stock,.on-page{")),
    }


def surfaces(blocks: dict[str, dict[str, str]], theme: str) -> dict[str, dict[str, str]]:
    """Every surface of a theme with its complete tokens, --bg included."""
    page = blocks["light"] if theme == "light" else {**blocks["light"], **blocks["dark-attr"]}
    out = {"paper": page, "ink": {**page, **blocks["ink"]}}
    for stock in STOCKS:
        out[f"stock {stock}"] = {**page, **blocks["print"], "bg": page[stock]}
    out["sheet"] = {**page, **blocks["print"], "bg": page["page"]}
    return out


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
        problems.append("dark blocks differ: " + ", ".join(k for k in keys if blocks["dark-media"].get(k) != blocks["dark-attr"].get(k)))
    rows = []

    def add(theme: str, label: str, fg: str, bg: str, need: float) -> None:
        r = ratio(fg, bg)
        rows.append((theme, label, r, need, "pass" if r >= need else "FAIL"))
        if r < need:
            problems.append(f"{theme}: '{label}' {r:.2f}:1 < {need}:1")

    for theme in ("light", "dark"):
        for name, t in surfaces(blocks, theme).items():
            for ground in ("bg", "raise", "tint"):
                for fg in TEXT_FG:
                    add(theme, f"text {fg} on {name} {ground}", t[fg], t[ground], TEXT)
                for fg in UI_FG:
                    add(theme, f"ui {fg} on {name} {ground}", t[fg], t[ground], NONTEXT)
            add(theme, f"text bg on text, {name} (pressed)", t["bg"], t["text"], TEXT)
        t = surfaces(blocks, theme)["paper"]
        for label, fg, bg, need in CONSTANT:
            add(theme, label, t[fg], t[bg], need)
    return rows, problems


def main(argv: list[str]) -> int:
    path = Path(argv[1]) if len(argv) > 1 else CSS
    rows, problems = evaluate(load_blocks(path.read_text(encoding="utf-8")))
    print(f"{'theme':6} {'pair':42} {'ratio':>7} {'min':>5}  status")
    for theme, label, r, need, status in rows:
        print(f"{theme:6} {label:42} {r:7.2f} {need:5.1f}  {status}")
    print(f"\n{len(rows)} pairs, {len(problems)} problems")
    for p in problems:
        print("PROBLEM:", p)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
