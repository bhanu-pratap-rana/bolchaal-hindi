#!/usr/bin/env python3
"""Check the decorative scene backdrops (web/src/art/*.svg) and content/scene-settings.json.

Rules (see docs/ART_STYLE_GUIDE.md): well-formed XML, no <text>/<title>/<desc>, no SMIL, no external URLs, no scripts,
gzip size <= 12288 bytes, and every mapping in scene-settings.json points to an
existing backdrop and an existing scene id.
"""
from __future__ import annotations

import gzip
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "web" / "src" / "art"
SETTINGS = ROOT / "content" / "scene-settings.json"
LESSONS = ROOT / "content" / "lessons"
MAX_GZIP = 12288
NAME_RE = re.compile(r"^[a-z][a-z0-9-]*$")


def gzip_size(data: bytes) -> int:
    return len(gzip.compress(data, 9, mtime=0))


FORBIDDEN_TAGS = {
    "animate": "SMIL <animate>",
    "set": "SMIL <set>",
    "animatetransform": "SMIL <animateTransform>",
    "animatemotion": "SMIL <animateMotion>",
    "title": "<title> text",
    "desc": "<desc> text",
}
ANIM_RE = re.compile(r"(?<![\w-])animation(-[a-z-]+)?\s*:", re.I)
GUARD = "prefers-reduced-motion:no-preference"


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].lower()


def unguarded_animation(css: str) -> bool:
    """True if an animation declaration sits outside a no-preference @media block.

    Walks the stylesheet by brace depth, so a guard that closes early does not
    cover later rules.
    """
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    stack: list[str] = []
    buf = ""
    for ch in css:
        if ch == "{":
            stack.append(re.sub(r"\s+", "", buf).lower())
            buf = ""
        elif ch == "}":
            if ANIM_RE.search(buf) and not any(GUARD in p for p in stack):
                return True
            buf = ""
            if stack:
                stack.pop()
        elif ch == ";":
            if ANIM_RE.search(buf) and not any(GUARD in p for p in stack):
                return True
            buf = ""
        else:
            buf += ch
    return bool(ANIM_RE.search(buf)) and not any(GUARD in p for p in stack)


def check_svg(path: Path) -> list[str]:
    errs: list[str] = []
    raw = path.read_bytes()
    name = path.name
    try:
        text = raw.decode("utf-8")
        root = ET.fromstring(raw)
    except (UnicodeDecodeError, ET.ParseError) as e:
        return [f"{name}: malformed XML ({e})"]
    if _local(root.tag) != "svg":
        errs.append(f"{name}: root element must be <svg>")
    if not NAME_RE.match(path.stem):
        errs.append(f"{name}: file name must be lowercase letters, digits, hyphens")
    if re.search(r"<\s*text\b|<\s*tspan\b|<\s*textPath\b", text, re.I):
        errs.append(f"{name}: contains <text> (no text inside backdrops)")
    if re.search(r"<\s*(script|foreignObject|image|use|a|iframe)\b", text, re.I):
        errs.append(f"{name}: contains a script, link, image or embed element")
    for el in root.iter():
        label = FORBIDDEN_TAGS.get(_local(el.tag))
        if label:
            errs.append(f"{name}: contains {label} (not allowed in backdrops)")
    if re.search(r"\son[a-z]+\s*=", text, re.I):
        errs.append(f"{name}: contains an event-handler attribute")
    # the xmlns declaration is a namespace name, not a fetch
    stripped = re.sub(r'xmlns(:\w+)?="[^"]*"', "", text)
    if re.search(r"https?:|//|href\s*=|@import|javascript:|data:", stripped, re.I):
        errs.append(f"{name}: contains an external URL or link")
    if re.search(r"url\(\s*(?!#)", stripped, re.I):
        errs.append(f"{name}: url() may only point to an in-file #id")
    if root.get("aria-hidden") != "true":
        errs.append(f'{name}: root <svg> must have aria-hidden="true"')
    css = "\n".join(el.text or "" for el in root.iter() if _local(el.tag) == "style")
    if unguarded_animation(css):
        errs.append(f"{name}: animation outside the prefers-reduced-motion: no-preference guard")
    for el in root.iter():
        if ANIM_RE.search(el.get("style", "")):
            errs.append(f"{name}: inline style animation is not guarded by prefers-reduced-motion")
            break
    size = gzip_size(raw)
    if size > MAX_GZIP:
        errs.append(f"{name}: gzip size {size} > {MAX_GZIP} bytes")
    return errs


def lesson_scene_ids() -> set[str]:
    ids: set[str] = set()
    for f in sorted(LESSONS.glob("d*.json")):
        data = json.loads(f.read_text(encoding="utf-8"))
        ids.update(s["id"] for s in data.get("scenes", []))
    return ids


def check_settings(art_names: set[str]) -> list[str]:
    errs: list[str] = []
    if not SETTINGS.exists():
        return [f"{SETTINGS.name}: missing"]
    data = json.loads(SETTINGS.read_text(encoding="utf-8"))
    declared = data.get("backdrops", [])
    for b in declared:
        if b not in art_names:
            errs.append(f"scene-settings: backdrop '{b}' has no file in web/src/art/")
    known = lesson_scene_ids()
    for sid, b in data.get("scenes", {}).items():
        if sid not in known:
            errs.append(f"scene-settings: scene id '{sid}' not found in content/lessons")
        if b is not None and b not in art_names:
            errs.append(f"scene-settings: scene {sid} uses missing backdrop '{b}'")
        if b is not None and b not in declared:
            errs.append(f"scene-settings: scene {sid} uses undeclared backdrop '{b}'")
    return errs


def run() -> tuple[list[str], dict[str, int]]:
    errs: list[str] = []
    sizes: dict[str, int] = {}
    files = sorted(ART.glob("*.svg"))
    if not files:
        errs.append("web/src/art: no SVG files")
    for f in files:
        errs += check_svg(f)
        sizes[f.name] = gzip_size(f.read_bytes())
    errs += check_settings({f.stem for f in files})
    return errs, sizes


def main() -> int:
    errs, sizes = run()
    for n, s in sizes.items():
        print(f"{n}: {s} bytes gzip")
    for e in errs:
        print("ERROR", e)
    print(f"{len(errs)} errors")
    return 1 if errs else 0


if __name__ == "__main__":
    sys.exit(main())
