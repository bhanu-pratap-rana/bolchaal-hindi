"""Lines the pages outside a scene may play: the covers, the situations and the "slow" line of home, one line per day, and
the opening of day 1. Everything is read from the lessons and the audio manifest at build time; content/home-lines.json
only names scenes. Used by tools/build_web.py.

A line is chosen by a score, not by its position, so an edited lesson keeps working: the learner's own line, about twenty
characters long (it is set very large), a question if there is one, and not a bare thank-you.
"""
from __future__ import annotations

import re

IDEAL, TOO_LONG = 20, 48
DESK_PHOTO = "d02"  # behind the passport desk: people walking through an airport; saved offline with the day it opens


def score(lesson: dict, line: dict, like: str = "") -> int:
    learner = lesson["roles"][line["role"]].get("learner")
    return ((0 if learner else 60) + abs(len(line["hi"]) - IDEAL) + (0 if "?" in line["hi"] else 8)
            + (40 if re.search(r"thank|^(yes|no|okay|sure)\b", line["en"], re.I) else 0)
            + (0 if not like or like in line["en"].lower() else 500))


def pick(lesson: dict, scene: dict, like: str = "") -> int:
    return min(range(len(scene["lines"])), key=lambda i: score(lesson, scene["lines"][i], like))


def entry(lesson: dict, scene: dict, i: int, audio: dict, voices: dict) -> dict:
    """One playable line: text, the woman learner's text when it differs, and per variant the voice, the file and the times."""
    line, role = scene["lines"][i], lesson["roles"][scene["lines"][i]["role"]]
    out = {"day": lesson["id"], "scene": scene["id"], "title_en": scene["title_en"],
           "hi": line["hi"], "roman": line["roman"], "en": line["en"]}
    if line.get("f"):
        out["f"] = {k: line["f"][k] for k in ("hi", "roman", "en") if k in line["f"]}
    out["voice"] = {v: voices[slot]["label"] for v, slot in role["voice"].items() if slot in voices}
    out["audio"] = {v: a["audio"] for v, a in audio["variants"].items()}
    out["cue"] = {v: a["cues"][i] for v, a in audio["variants"].items()}
    words = {v: a["words"][i] for v, a in audio["variants"].items() if a.get("words") and a["words"][i]}  # real word times, per learner
    if words:
        out["words"] = words
    return out


def opening(lesson: dict, audio: dict) -> dict | None:
    """The passport desk (js/start.js): the scene that begins with someone asking the learner for a passport."""
    for s in lesson["scenes"]:
        a, b = (s["lines"] + [None, None])[:2]
        if a and b and "passport" in a["en"].lower() and not lesson["roles"][a["role"]].get("learner") \
                and lesson["roles"][b["role"]].get("learner") and len(s["lines"]) > 2:
            return {"day": lesson["id"], "scene": s["id"], "photo": DESK_PHOTO, "audio": {v: x["audio"] for v, x in audio[s["id"]]["variants"].items()}}
    return None


def home_lines(config: dict, lessons: list[dict], manifest: dict) -> tuple[list[dict], dict]:
    """(covers for course.json, the rest for data/home.json)"""
    by_day = {L["id"]: L for L in lessons}
    voices = manifest["voices"]

    def make(scene_id: str, like: str = "", limit: int = TOO_LONG) -> dict | None:
        L = by_day.get(scene_id[:3])
        s = L and next((x for x in L["scenes"] if x["id"] == scene_id), None)
        if not s:
            return None
        i = pick(L, s, like)
        if len(s["lines"][i]["hi"]) > limit or score(L, s["lines"][i]) >= 40:
            return None
        return entry(L, s, i, manifest["lessons"][L["id"]]["scenes"][s["id"]], voices)

    covers = [x for c in config["covers"] if (x := make(c["scene"], c.get("like", ""), 40))]
    rails = []
    for r in config["rails"]:
        items = [x for s in r["scenes"] if (x := make(s))]
        if len(items) > 1:
            rails.append({"day": r["day"], "items": items})
    days = {}
    for L in lessons:
        s, i = min(((s, pick(L, s)) for s in L["scenes"]), key=lambda x: score(L, x[0]["lines"][x[1]]))
        days[L["id"]] = entry(L, s, i, manifest["lessons"][L["id"]]["scenes"][s["id"]], voices)
    slow = make(config["slow"]["scene"], config["slow"].get("like", ""))
    return covers, {"rails": rails, "slow": slow, "days": days}


def _parts(text: str) -> list[str]:
    return [x for x in re.split(r"(?<=[।?!.])\s+", text.strip()) if x]


def say(lesson: dict, scene: dict) -> dict:
    """One short sentence the learner says in this conversation, for its thumbnail: { hi, roman, f?: { hi, roman } }.
    A whole sentence as it stands in the lesson, never shortened; a question if there is one, no bare greeting or thanks."""
    best = None
    for line in scene["lines"]:
        if not lesson["roles"][line["role"]].get("learner"):
            continue
        hi, ro, f = _parts(line["hi"]), _parts(line["roman"]), line.get("f") or {}
        fh, fr = _parts(f.get("hi", line["hi"])), _parts(f.get("roman", line["roman"]))
        if not len(hi) == len(ro) == len(fh) == len(fr):
            hi, ro, fh, fr = [line["hi"]], [line["roman"]], [f.get("hi", line["hi"])], [f.get("roman", line["roman"])]
        for k, x in enumerate(hi):
            n = len(x)
            filler = re.search(r"धन्यवाद|शुक्रिया|नमस्ते|कोई बात नहीं|अच्छा लगा|बहुत अच्छा|^ठीक है|^जी,|^जी हाँ|रुकिए|रुपये\?$", x)
            cost = abs(n - 24) + (0 if "?" in x else 14) + (200 if n < 12 else 0) + 3 * max(0, n - 34) + (120 if filler else 0)
            if best is None or cost < best[0]:
                best = (cost, {"hi": x, "roman": ro[k], **({"f": {"hi": fh[k], "roman": fr[k]}} if fh[k] != x else {})})
    return best[1] if best and len(best[1]["hi"]) > 7 else {}  # a bare "yes" says nothing about the lesson
