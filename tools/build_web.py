"""Build the static site into dist/ (deploy this folder).

  python3 tools/build_web.py                    # production: published lessons only
  python3 tools/build_web.py --only all         # preview/staging: every lesson, with a preview banner
  python3 tools/build_web.py --only review      # published + review

Combines content/lessons/*.json with media/manifest.json (audio + cues from
build_audio.py), writes dist/data/course.json (small index) and
dist/data/lessons/<id>.json (loaded on demand), copies only the audio the
included lessons use, and stamps the service worker with a build version.
Photos: content/photos.json is written to data/photos.json (credits page) and, reduced to what a picture needs, into
course.json (`photos`); each lesson lists its own files for the offline pack. They are not in the service worker shell. course.json also carries a small `hero` entry, which home shows when none of its covers can be built:
the first line of the first scene of the first built day, read from the lesson here, never copied by hand. The other lines
that talk outside a scene come from tools/home_lines.py: `covers` and `open` in course.json, and data/home.json.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from home_lines import home_lines, opening, say  # noqa: E402
from tts.text import scene_fingerprint  # noqa: E402
SRC, MEDIA = ROOT / "web/src", ROOT / "media"
LEVELS = {"published": {"published"}, "review": {"published", "review"}, "all": {"published", "review", "draft"}}
HERO_MAX_BYTES = 1024


def hero_entry(lesson: dict, scene_audio: dict, voices: dict) -> dict:
    """The line home falls back to when no cover can be built: the first line of the lesson's first scene, its speaker and audio per variant.

    `cast` is the speaker's position in the cast order the app uses for mark shape and colour (util.js roleColors and
    roleMarks: the learner first, then the other roles in file order). `voice` holds the voice name per learner variant,
    so the page can show the existing "<name>, AI voice" label without loading the lesson.
    """
    scene = lesson["scenes"][0]
    line = scene["lines"][0]
    roles = lesson["roles"]
    learner = next((r for r, x in roles.items() if x.get("learner")), None)
    order = [learner] + [r for r in roles if r != learner]
    role = roles[line["role"]]
    hero = {"day": lesson["id"], "scene": scene["id"], "role": line["role"], "role_en": role["en"], "role_hi": role["hi"],
            "learner": bool(role.get("learner")), "cast": order.index(line["role"]),
            "hi": line["hi"], "roman": line["roman"], "en": line["en"]}
    if line.get("f"):
        hero["f"] = {k: line["f"][k] for k in ("hi", "roman") if k in line["f"]}
    hero["voice"] = {v: voices[slot]["label"] for v, slot in role["voice"].items() if slot in voices}
    hero["audio"] = {v: a["audio"] for v, a in scene_audio["variants"].items()}
    hero["cue"] = {v: a["cues"][0] for v, a in scene_audio["variants"].items() if a.get("cues")}
    return hero


def photo_map(credits: list[dict], photos: Path) -> dict[str, dict]:
    """What js/photo.js needs to draw each photo, keyed by file stem: subject for alt text, focus point, widths of the
    large file (w) and of the small one (s, absent when there is none). Raises when a credited file is missing."""
    out = {}
    for c in credits:
        stem = Path(c["file"]).stem
        entry = {"alt": c["subject"], "focus": c["focus"], "w": webp_width(photos / c["file"])}
        if c.get("small"):
            if c["small"] != f"{stem}-s.webp":
                raise ValueError(f"{c['small']}: the small file must be called {stem}-s.webp")
            entry["s"] = webp_width(photos / c["small"])
        out[stem] = entry
    return out


def webp_width(path: Path) -> int:
    """Pixel width from a WebP header (lossy, lossless or extended)."""
    b = path.read_bytes()[:30]
    kind = b[12:16]
    if b[:4] != b"RIFF" or b[8:12] != b"WEBP":
        raise ValueError(f"{path}: not a WebP file")
    if kind == b"VP8 ":
        return int.from_bytes(b[26:28], "little") & 0x3FFF
    if kind == b"VP8L":
        return (int.from_bytes(b[21:25], "little") & 0x3FFF) + 1
    return int.from_bytes(b[24:27], "little") + 1


def lesson_photos(lesson: dict, photos: dict[str, dict], more: tuple[str, ...] = ()) -> list[str]:
    """Files of the day's own photo, of any scene photo (<scene id>.webp) and of `more`, for the offline pack."""
    ids = dict.fromkeys([lesson["id"], *(s["id"] for s in lesson["scenes"]), *more])
    return [f"photos/{i}{x}.webp" for i in ids if i in photos for x in (["-s", ""] if "s" in photos[i] else [""])]


def pack_bytes(lesson: dict, media: Path, src: Path = SRC) -> dict[str, int]:
    """Bytes of an offline day pack per learner variant: audio and photos (web/src/js/offline.js shows it before the download)."""
    words = {w["audio"] for w in lesson.get("vocab", []) if w.get("audio")}
    pictures = sum((src / rel).stat().st_size for rel in lesson.get("photos", []))
    return {v: pictures + sum((media / rel).stat().st_size for rel in words | {s["variants"][v]["audio"] for s in lesson["scenes"]})
            for v in ("m", "f")}


def put_app_in_front(out: Path) -> list[str]:
    """index.html becomes the app and the earlier site moves to classic.html. Returns what the app needs offline."""
    classic = (out / "index.html").read_text(encoding="utf-8").replace("<title>", '<meta name="robots" content="noindex">\n<title>', 1)
    (out / "classic.html").write_text(classic, encoding="utf-8")
    page = (out / "app.html").read_text(encoding="utf-8")
    page = page.replace('<html lang="en">', '<html lang="en" data-front="app">', 1).replace('<meta name="robots" content="noindex">\n', "", 1)
    (out / "index.html").write_text(page, encoding="utf-8")
    (out / "app.html").unlink()
    seen, todo = set(), [out / "app/main.js"]
    while todo:
        p = todo.pop().resolve()
        if p not in seen:
            seen.add(p)
            todo += [p.parent / m for m in re.findall(r"""from\s+['"](\.[^'"]+)['"]""", p.read_text(encoding="utf-8"))]
    rest = ["app/app.css", *(str(p.relative_to(out)) for p in sorted((out / "app/fonts").glob("*.woff2"))), "img/badge-s.webp", "favicon.svg",
            *(str(p.relative_to(out)) for p in sorted((out / "img/team").glob("*.webp"))),
            "manifest.webmanifest", "data/course.json", "data/say.json", "data/video.json", "data/photos.json"]
    return sorted(str(p.relative_to(out.resolve())) for p in seen) + rest


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=LEVELS, default="published")
    ap.add_argument("--out", type=Path, default=ROOT / "dist")
    ap.add_argument("--front", choices=("classic", "app"), default="classic", help="which page is index.html; the published site uses app, and the earlier site is then classic.html")
    ap.add_argument("--skip-missing", action="store_true", help="dev only: leave out lessons without audio")
    ap.add_argument("--report-url", default="https://github.com/bhanu-pratap-rana/bolchaal-hindi/issues/new",
                    help="where 'Report a problem' opens a prefilled issue")
    args = ap.parse_args()
    out: Path = args.out

    manifest = json.loads((MEDIA / "manifest.json").read_text())
    credits = json.loads((ROOT / "content/photos.json").read_text(encoding="utf-8"))
    try:
        photos = photo_map(credits, SRC / "photos")
    except (OSError, ValueError) as err:
        print(f"ERROR photos: {err}", file=sys.stderr)
        return 1
    lexicon = json.loads((ROOT / "content/pronunciation.json").read_text())["replace"]
    lessons = [json.loads(p.read_text()) for p in sorted((ROOT / "content/lessons").glob("*.json"))]
    keep = [L for L in lessons if L.get("status") in LEVELS[args.only]]
    missing = [L["id"] for L in keep if L["id"] not in manifest["lessons"]]
    if missing and args.skip_missing:
        print(f"skipping lessons without audio: {missing}")
        keep = [L for L in keep if L["id"] in manifest["lessons"]]
    elif missing:
        print(f"ERROR no audio for {missing}; run tools/build_audio.py first", file=sys.stderr)
        return 1

    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(SRC, out)
    (out / "data/lessons").mkdir(parents=True)
    used: set[str] = set()
    days = []
    desk = opening(keep[0], manifest["lessons"][keep[0]["id"]]["scenes"]) if keep else None  # the passport desk, js/start.js
    for L in keep:
        audio = manifest["lessons"][L["id"]]
        scenes_idx = []
        for s in L["scenes"]:
            a = audio["scenes"].get(s["id"])
            if not a or a.get("fingerprint") != scene_fingerprint(L, s, lexicon):
                print(f"ERROR {s['id']}: audio is out of date with the text; rebuild audio", file=sys.stderr)
                return 1
            s["variants"], s["spoken"] = a["variants"], a.get("spoken", {})
            used |= {v["audio"] for v in a["variants"].values()}
            scenes_idx.append({"id": s["id"], "title_hi": s["title_hi"], "title_en": s["title_en"],
                               "lines": len(s["lines"]), "duration": a["variants"]["m"]["duration"]})
        for v in L.get("vocab", []):
            v["audio"] = audio["vocab"].get(v["hi"])
            if v["audio"]:
                used.add(v["audio"])
        L["photos"] = lesson_photos(L, photos, (desk["photo"],) if desk and desk["day"] == L["id"] else ())
        L["pack"] = pack_bytes(L, MEDIA)
        (out / "data/lessons" / f"{L['id']}.json").write_text(json.dumps(L, ensure_ascii=False, separators=(",", ":")))
        days.append({"id": L["id"], "day": L["day"], "status": L["status"], "title_hi": L["title_hi"],
                     "title_en": L["title_en"], "scenes": scenes_idx, "vocab": len(L.get("vocab", [])),
                     "minutes": round(sum(x["duration"] for x in scenes_idx) / 60, 1)})

    for rel in sorted(used):
        dst = out / "media" / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(MEDIA / rel, dst)

    voices = manifest["voices"]
    h = hashlib.sha256(args.front.encode())
    for p in sorted(out.rglob("*")):
        if p.is_file() and "media" not in p.parts:
            h.update(p.read_bytes())
    version = h.hexdigest()[:10]
    course = {"version": version, "preview": args.only != "published", "profile": manifest["profile"],
              "voices": voices, "report_url": args.report_url, "photos": photos, "days": days}
    if keep:
        first = keep[0]
        hero = hero_entry(first, manifest["lessons"][first["id"]]["scenes"][first["scenes"][0]["id"]], voices)
        hero_size = len(json.dumps(hero, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
        if hero_size >= HERO_MAX_BYTES:
            print(f"WARNING: the home hero entry is {hero_size} bytes (budget {HERO_MAX_BYTES})", file=sys.stderr)
        course["hero"] = hero
        # other lines that talk outside a scene: the covers of home come with the course, the rest is fetched by home and course
        course["covers"], more = home_lines(json.loads((ROOT / "content/home-lines.json").read_text(encoding="utf-8")), keep, manifest)
        if desk:
            course["open"] = desk
        (out / "data/home.json").write_text(json.dumps(more, ensure_ascii=False, separators=(",", ":")))
    (out / "data/course.json").write_text(json.dumps(course, ensure_ascii=False, separators=(",", ":")))

    # what the learner says in each conversation, for its thumbnail in the app
    (out / "data/say.json").write_text(json.dumps({s["id"]: say(L, s) for L in keep for s in L["scenes"]}, ensure_ascii=False, separators=(",", ":")))

    # moving pictures of the people in the scenes (app/scene-video.js); like the app prototype they are not in the offline shell
    video = ROOT / "content/video.json"
    if video.exists():
        clips = json.loads(video.read_text(encoding="utf-8"))
        files = [x[k] for x in clips["sets"].values() for k in ("still", "listen", "talk") if k in x] + [f for x in clips.get("lines", {}).values() for f in x.values()]
        gone = [f for f in files if not (SRC / f).is_file()]
        if gone:
            print(f"ERROR content/video.json names missing files: {gone}", file=sys.stderr)
            return 1
        (out / "data/video.json").write_text(json.dumps(clips, ensure_ascii=False, separators=(",", ":")))

    (out / "data/photos.json").write_text(json.dumps(credits, ensure_ascii=False, separators=(",", ":")))

    shell = sorted(str(p.relative_to(out)) for p in out.rglob("*") if p.is_file()
                   and p.suffix in (".html", ".css", ".js", ".woff2", ".svg", ".png", ".webmanifest", ".json", ".webp")
                   and not {"media", "lessons", "photos", "video", "app", "team"} & set(p.relative_to(out).parts)
                   and p.name not in ("app.html", "video.json", "say.json", "sw.js", "icon.svg", "icon-192.png", "icon-512.png", "maskable-512.png", "apple-touch-icon.png"))  # icons for the system, not the page
    if args.front == "app":
        shell = put_app_in_front(out)
    sw = (out / "sw.js").read_text().replace("__VERSION__", version).replace("__SHELL__", json.dumps(shell))
    (out / "sw.js").write_text(sw)
    (out / ".nojekyll").write_text("")
    shutil.copy2(out / "index.html", out / "404.html")
    (out / "_headers").write_text(
        "/media/*\n  Cache-Control: public, max-age=31536000, immutable\n"
        "/photos/*\n  Cache-Control: public, max-age=604800\n"
        "/fonts/*\n  Cache-Control: public, max-age=31536000, immutable\n"
        "/data/*\n  Cache-Control: no-cache\n/index.html\n  Cache-Control: no-cache\n/sw.js\n  Cache-Control: no-cache\n")
    if not days:
        print(f"WARNING: no lessons have status in {sorted(LEVELS[args.only])}; the site will say none are published yet.",
              file=sys.stderr)
    size = sum(p.stat().st_size for p in out.rglob("*") if p.is_file())
    print(f"dist/: {len(days)} lessons ({args.only}), {len(used)} audio files, {size / 1e6:.1f} MB, version {version}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
