"""Bring content/lessons/dNN.json in line with the course DOCX (first step of a content update).

  python3 tools/docx_import.py course.docx                 # report only: what would change
  python3 tools/docx_import.py course.docx --write         # rewrite the lessons that changed
  python3 tools/docx_import.py course.docx --check         # exit 1 unless every lesson matches the DOCX

Hindi comes from the DOCX word for word. A line whose Hindi is unchanged keeps its Roman, English, feminine
variant and other fields. A new or changed line gets "TODO" for the parts a DOCX cannot give (Roman, sometimes
English); the validator refuses to pass while any TODO is left. Scenes keep their ids; new scenes get the next
free number. Scenes the DOCX no longer has move to content/archive/ and are never deleted.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import docx_diff as dd  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
LESSONS, ARCHIVE = ROOT / "content/lessons", ROOT / "content/archive"
# Speaker labels in the DOCX that name an existing role in other words.
ALIAS = {(3, "रेलवे कर्मचारी"): "staff", (5, "यात्री (विदेशी)"): "passenger", (8, "ऑटो चालक"): "driver"}
ACCEPTED = ROOT / "content/docx-exceptions.json"  # reviewed differences: {"d03s10": "reason", ...}


def clean(s: str) -> str:
    return dd.norm_nfc(dd.norm_ws(s))


def build(day, lesson: dict) -> tuple[dict, list[dict], list[str]]:
    """Return (new lesson, archived scenes, notes) for one DOCX day."""
    rmap, notes = dd.role_map(lesson), []
    # align() lists every DOCX situation in DOCX order first, each with its scene or None
    matched = [scene for sit, scene in dd.align(day.hi, lesson["scenes"]) if sit is not None]
    top = max(int(s["id"].split("s")[1]) for s in lesson["scenes"])
    arch = ARCHIVE / f"{lesson['id']}.json"
    if arch.exists():
        top = max([top] + [int(s["id"].split("s")[1]) for s in json.loads(arch.read_text())])
    known = {clean(ln["hi"]): ln for s in lesson["scenes"] for ln in s["lines"]}
    scenes = []
    for i, sit in enumerate(day.hi):
        old = matched[i]
        en = day.en[i] if len(day.en) == len(day.hi) else None
        if old is None:
            top += 1
        en_ok = en is not None and len(en.turns) == len(sit.turns)
        sid = old["id"] if old else f"{lesson['id']}s{top}"
        if not en_ok:
            notes.append(f"{sid}: {len(sit.turns)} Hindi turns but {len(en.turns) if en else '?'} English turns; pair the English by hand")
        pool = {clean(ln["hi"]): ln for ln in old["lines"]} if old else {}
        lines = []
        for k, (label, hi) in enumerate(sit.turns):
            role = ALIAS.get((int(day.num), label)) or rmap.get(label)
            if role is None:
                role = f"TODO:{label}"
                notes.append(f"{sid} line {k + 1}: speaker '{label}' has no role")
            prev = pool.get(clean(hi)) or known.get(clean(hi))
            # an unchanged line keeps its reviewed English; differences() lists where the DOCX words it otherwise
            en_text = prev["en"] if prev else (clean(en.turns[k][1]) if en_ok else "TODO")
            ln = {"role": role, "hi": clean(hi), "roman": prev["roman"] if prev else "TODO", "en": en_text}
            if prev:
                ln.update({x: prev[x] for x in ("f", "tts", "gender_ok") if x in prev})
            lines.append(ln)
        sc = {"id": sid, "title_hi": old["title_hi"] if old else sit.title, "title_en": old["title_en"] if old else (dd.strip_gloss(en.title) if en else "TODO"),
              "situation": old["situation"] if old else "TODO", "lines": lines}
        if old:
            sc = {**old, **sc}
        scenes.append(sc)
    kept = {s["id"] for s in scenes}
    gone = [s for s in lesson["scenes"] if s["id"] not in kept]
    return {**lesson, "scenes": scenes}, gone, notes


def differences(day, lesson: dict, accepted: dict) -> list[str]:
    """Every place where a lesson's scenes or Hindi differ from the DOCX, and (marked English) reworded translations."""
    out, sits, scenes = [], day.hi, lesson["scenes"]
    if len(sits) != len(scenes):
        return [f"{lesson['id']}: DOCX has {len(sits)} scenes, lesson has {len(scenes)}"]
    for i, (sit, sc) in enumerate(zip(sits, scenes)):
        if sc["id"] in accepted:
            continue
        a, b = [clean(t) for _, t in sit.turns], [clean(ln["hi"]) for ln in sc["lines"]]
        if len(a) != len(b):
            out.append(f"{sc['id']}: DOCX has {len(a)} lines, lesson has {len(b)}")
            continue
        out += [f"{sc['id']} line {k + 1}: '{y}' should be '{x}'" for k, (x, y) in enumerate(zip(a, b)) if x != y]
        en = day.en[i].turns if len(day.en) == len(sits) else []
        if len(en) == len(b):
            out += [f"{sc['id']} line {k + 1} (English): '{ln['en']}' should be '{clean(t)}'"
                    for k, ((_, t), ln) in enumerate(zip(en, sc["lines"])) if clean(t) != clean(ln["en"])]
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("docx")
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--day", type=int, help="only this day")
    a = ap.parse_args(argv)
    parsed, bad = dd.parse_docx(a.docx), 0
    accepted = json.loads(ACCEPTED.read_text()) if ACCEPTED.exists() else {}
    for day in parsed["days"]:
        n = int(day.num)
        if a.day and n != a.day:
            continue
        path = LESSONS / f"d{n:02d}.json"
        lesson = json.loads(path.read_text())
        diff = differences(day, lesson, accepted)
        if a.check:
            for d in diff:  # English may be corrected in review, so it is listed but does not fail the check
                bad += "(English)" not in d
                print("note" if "(English)" in d else "DIFF", d)
            continue
        if not [d for d in diff if "(English)" not in d]:
            print(f"d{n:02d}: matches the DOCX")
            continue
        new, gone, notes = build(day, lesson)
        text = json.dumps(new, ensure_ascii=False)
        print(f"d{n:02d}: {len(new['scenes'])} scenes, {sum(len(s['lines']) for s in new['scenes'])} lines, "
              f"{len(re.findall(chr(34) + 'TODO', text))} parts to fill, {len(gone)} scenes to archive")
        for x in notes:
            print("   ", x)
        if a.write:
            path.write_text(json.dumps(new, ensure_ascii=False, indent=2) + "\n")
            if gone:
                ARCHIVE.mkdir(exist_ok=True)
                arch = ARCHIVE / path.name
                before = json.loads(arch.read_text()) if arch.exists() else []
                arch.write_text(json.dumps(before + gone, ensure_ascii=False, indent=2) + "\n")
    if a.check:
        print(f"{bad} Hindi or scene differences from the DOCX")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
