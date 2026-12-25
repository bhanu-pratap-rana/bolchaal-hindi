#!/usr/bin/env python3
"""Byte budget for the built site (docs/redesign-plan.md section 8, plan step 7).

  python3 tools/build_web.py --only all && python3 tools/check_budget.py

Reads dist/ and compares what a first visit costs with the ceilings in tools/budget.json. Text files count gzipped
(level 9), fonts and audio raw, as the host serves them. Exits 1 if any figure is over its ceiling.

What is counted:
- home_text_gzip: index.html, css/base.css and css/pages.css, every JS module statically imported from js/app.js and from
  js/home.js (home's own script; other import()s are lazy and not counted), data/course.json, plus sw.js, the manifest
  and the icon that the page also requests.
- home_images: the badge and the first cover's photo, at the larger size of each.
- home_js_raw: the same JS modules, raw: the script a browser parses and runs on home.
- fonts_count / fonts_raw: the woff2 files base.css declares in @font-face (all are used on first-run home).
- first_load: home_text_gzip + fonts_raw.
- sw_install_extra: the service-worker shell minus what home already loaded. Fonts are not counted again because the
  worker precaches them with the default cache mode (seen as one request per font in Chromium; not checked elsewhere).
- first_run_prefetch: day 1's lesson JSON (gzip) and the man variant's audio that "Start day 1" plays first (course.open, the
  passport desk; without one the first scene), which home idle-prefetches.
- lesson_json_max / scene_audio_max: the largest single lesson file (raw) and scene MP3.
"""
from __future__ import annotations

import gzip
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
BUDGET = ROOT / "tools" / "budget.json"
TEXT = {".html", ".css", ".js", ".json", ".svg", ".webmanifest", ".txt"}
STATIC_IMPORT = re.compile(r"""^\s*(?:import|export)\b[^'"()]*?(?:\bfrom\s*)?['"](\.{1,2}/[^'"]+)['"]""", re.M)
FONT_URL = re.compile(r"@font-face\s*{[^}]*?url\(\s*['\"]?([^)'\"]+\.woff2)['\"]?\s*\)", re.S)


def gz(data: bytes) -> int:
    return len(gzip.compress(data, 9, mtime=0))


def wire(path: Path) -> int:
    """Bytes on the wire: gzip for text, raw for binary files"""
    data = path.read_bytes()
    return gz(data) if path.suffix in TEXT else len(data)


def module_graph(entry: Path) -> list[Path]:
    """Every module reachable from entry through static import / export-from statements (dynamic import() excluded)"""
    seen: list[Path] = []
    todo = [entry.resolve()]
    while todo:
        p = todo.pop()
        if p in seen or not p.exists():
            continue
        seen.append(p)
        src = re.sub(r"/\*.*?\*/", "", p.read_text(encoding="utf-8"), flags=re.S)
        for spec in STATIC_IMPORT.findall(src):
            todo.append((p.parent / spec).resolve())
    return sorted(seen)


def shell_files(dist: Path) -> list[str]:
    m = re.search(r"const SHELL_FILES = (\[.*?\]);", (dist / "sw.js").read_text(encoding="utf-8"), re.S)
    return json.loads(m.group(1)) if m else []


def measure(dist: Path = DIST) -> dict[str, int]:
    course = json.loads((dist / "data" / "course.json").read_text(encoding="utf-8"))
    js = sorted({*module_graph(dist / "js" / "app.js"), *module_graph(dist / "js" / "home.js")})
    css = dist / "css" / "base.css"
    fonts = [(css.parent / u).resolve() for u in dict.fromkeys(FONT_URL.findall(css.read_text(encoding="utf-8")))]
    home = [dist / "index.html", css, dist / "css" / "pages.css", *js, dist / "data" / "course.json", dist / "sw.js",
            dist / "manifest.webmanifest", dist / "favicon.svg"]
    home = [p.resolve() for p in home if p.exists()]
    home_text = sum(wire(p) for p in home)
    fonts_raw = sum(p.stat().st_size for p in fonts if p.exists())
    first = ((course.get("covers") or [None])[0] or course.get("hero") or {}).get("day") or (course["days"][0]["id"] if course["days"] else "")
    images = [p for p in (dist / "img" / "badge.webp", dist / "photos" / f"{first}.webp") if p.exists()]
    loaded = set(home) | set(fonts) | {p.resolve() for p in images}
    extra = [dist / f for f in shell_files(dist)]
    sw_extra = sum(wire(p) for p in extra if p.exists() and p.resolve() not in loaded)
    prefetch = 0
    hero = course.get("open") or course.get("hero")
    if hero:
        prefetch = gz((dist / "data" / "lessons" / f"{hero['day']}.json").read_bytes())
        audio = dist / "media" / hero["audio"]["m"]
        prefetch += audio.stat().st_size if audio.exists() else 0
    lessons = list((dist / "data" / "lessons").glob("*.json"))
    scenes = list((dist / "media").rglob("scenes/**/*.mp3"))
    return {
        "home_text_gzip": home_text,
        "home_js_raw": sum(p.stat().st_size for p in js),
        "fonts_count": len(fonts),
        "fonts_raw": fonts_raw,
        "home_images": sum(p.stat().st_size for p in images),
        "first_load": home_text + fonts_raw,
        "sw_install_extra": sw_extra,
        "first_run_prefetch": prefetch,
        "lesson_json_max": max((p.stat().st_size for p in lessons), default=0),
        "scene_audio_max": max((p.stat().st_size for p in scenes), default=0),
    }


def check(figures: dict[str, int], ceilings: dict[str, int]) -> list[str]:
    errors = []
    for key, limit in ceilings.items():
        if key not in figures:
            errors.append(f"{key}: no such figure")
        elif figures[key] > limit:
            errors.append(f"{key}: {figures[key]:,} is over the ceiling of {limit:,}")
    return errors


def main() -> int:
    if not (DIST / "index.html").exists():
        print("dist/ not built: run python3 tools/build_web.py --only all first", file=sys.stderr)
        return 2
    ceilings = {k: v for k, v in json.loads(BUDGET.read_text())["ceilings"].items()}
    figures = measure()
    for k, v in figures.items():
        limit = ceilings.get(k)
        print(f"{k:20} {v:>10,}" + (f"  / {limit:,}" if limit is not None else ""))
    errors = check(figures, ceilings)
    for e in errors:
        print("OVER", e, file=sys.stderr)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
