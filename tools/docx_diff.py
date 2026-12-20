"""Read-only diff between the course DOCX and content/lessons/dNN.json.

Stdlib only (zipfile + xml.etree), so it runs where python-docx is not installed.

  python3 tools/docx_diff.py "/path/to/course.docx" --out docs/review-notes/docx-update-2026-12.md

For every day (header `दिवस-NN`) it extracts the numbered situations and the
speaker lines of the Hindi and English table columns, then compares the Hindi
column with the repo lesson: scene count, line count, and line text (exact
match after whitespace normalisation). It writes a Markdown report for the
teacher and the owner only to the path given with --out (there is no default,
so nothing is written unless you ask). It never writes to content/ and never
"fixes" wording.
"""
from __future__ import annotations

import argparse
import difflib
import json
import re
import sys
import unicodedata
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

COLON = ":："
VISARGA = "\u0903"  # ः, used as a colon in some DOCX speaker labels
KIND_WORDS = r"(?:स्थिति|परिस्थिति|दृश्य|Situation|Condition|Scene)"
RE_KIND_HEAD = re.compile(r"^" + KIND_WORDS + r"\s*(\d+)\s*[:：\u0903.\-–]?\s*(.*)$", re.I)
RE_KIND_DESC = re.compile(r"^" + KIND_WORDS + r"\s*[:：\u0903]\s*(.*)$", re.I)
RE_NUM_HEAD = re.compile(r"^\(?\s*(\d{1,2})\s*[.)]\s*(\S.*)$")
RE_MARKER = re.compile(r"^(संवाद|Conversation|Dialogue|English Translation)\s*[:：]?$", re.I)
RE_TAIL = re.compile(r"उपयोगी|Useful|शब्दावली|Glossary|ऑडियो|Audio|Vocabulary|अभ्यास|Practice", re.I)
RE_LABEL = re.compile(r"^([^:：\u0903.?!।,\d]{1,40}?)\s*[:：\u0903]\s*(.*)$", re.S)
RE_DAY = re.compile(r"^\s*दिवस\s*([-–—:.]?)\s*(\d+)\s*(.*)$")
KNOWN_VARIANTS = {"पयर्टक": "पर्यटक"}


def norm_ws(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def norm_nfc(s: str) -> str:
    return unicodedata.normalize("NFC", norm_ws(s))


def ptext(p: ET.Element) -> str:
    out = []
    for x in p.iter():
        if x.tag == W + "t":
            out.append(x.text or "")
        elif x.tag in (W + "br", W + "cr"):
            out.append("\n")
        elif x.tag == W + "tab":
            out.append(" ")
    return "".join(out)


def para_lines(el: ET.Element) -> list[str]:
    res = []
    for p in el.iter(W + "p"):
        for ln in ptext(p).split("\n"):
            ln = ln.strip()
            if ln:
                res.append(ln)
    return res


class Sit:
    def __init__(self, number: int | None, title: str):
        self.number = number
        self.title = title
        self.desc = ""
        self.turns: list[tuple[str, str]] = []
        self.notes: list[str] = []


def split_label(line: str, known: set[str]):
    """Return (label, text) when the line is `Speaker: text`, else None."""
    if RE_KIND_HEAD.match(line) or RE_KIND_DESC.match(line):
        return None
    m = RE_LABEL.match(line)
    if not m:
        return None
    label, text = norm_ws(m.group(1)), m.group(2).strip()
    if len(label.split()) > 4:
        return None
    uses_visarga = VISARGA in line[len(m.group(1)):len(m.group(1)) + 3] and not re.search(
        r"[:：]", line[: m.end(1) + 3]
    )
    if uses_visarga and label not in known:
        return None
    return label, text


def collect_labels(lines: list[str]) -> set[str]:
    known = set()
    for ln in lines:
        m = RE_LABEL.match(ln)
        if m and re.search(r"[:：]", ln[: m.end(1) + 3]) and len(m.group(1).split()) <= 4:
            if not (RE_KIND_HEAD.match(ln) or RE_KIND_DESC.match(ln)):
                known.add(norm_ws(m.group(1)))
    return known


def parse_column(lines: list[str]) -> tuple[list[Sit], list[str]]:
    """Group a column's lines into situations. Returns (situations, extras)."""
    known = collect_labels(lines)
    sits: list[Sit] = []
    extras: list[str] = []
    cur: Sit | None = None
    last_turn = False
    want_desc = False
    tail = False
    for idx, ln in enumerate(lines):
        nxt = lines[idx + 1] if idx + 1 < len(lines) else ""
        if tail:
            m = RE_KIND_HEAD.match(ln) or RE_NUM_HEAD.match(ln)
            if not m:
                extras.append(ln)
                continue
            tail = False
        if RE_MARKER.match(ln):
            last_turn = False
            continue
        if RE_TAIL.search(ln) and not split_label(ln, known):
            tail, last_turn = True, False
            extras.append(ln)
            continue
        m = RE_KIND_HEAD.match(ln)
        if m:
            cur = Sit(int(m.group(1)), norm_ws(m.group(2)))
            sits.append(cur)
            last_turn, want_desc = False, False
            continue
        m = RE_NUM_HEAD.match(ln)
        if m and not split_label(ln, known):
            cur = Sit(int(m.group(1)), norm_ws(m.group(2)))
            sits.append(cur)
            last_turn, want_desc = False, False
            continue
        m = RE_KIND_DESC.match(ln)
        if m and cur is not None and cur.turns and norm_ws(m.group(1)):
            cur = Sit(None, norm_ws(m.group(1)))  # `परिस्थिति : title` with no number
            sits.append(cur)
            last_turn, want_desc = False, False
            continue
        if m:
            if cur is None:
                cur = Sit(None, "")
                sits.append(cur)
            cur.desc = norm_ws(m.group(1))
            want_desc = not cur.desc
            last_turn = False
            continue
        if want_desc and cur is not None:
            cur.desc = norm_ws(ln)
            want_desc = False
            continue
        sp = split_label(ln, known)
        if sp and cur is None and not sp[1].strip():
            extras.append(ln)  # title such as `एयरपोर्ट पर आगमन :` (label with no text) before the first situation
            continue
        nxt_is_turn = bool(nxt) and split_label(nxt, known) is not None
        if not sp and not RE_MARKER.match(ln) and not re.match(r"^\(.*\)$", ln) and (
                RE_MARKER.match(nxt) or RE_KIND_DESC.match(nxt)
                or (nxt_is_turn and len(ln) <= 90 and not re.search(r"[।?!.]\s*$", ln))):
            if cur is not None and not cur.title and not cur.turns and not cur.desc:
                cur.title = norm_ws(ln)  # title on the line after `दृश्य 2:`
            else:
                cur = Sit(None, norm_ws(ln))  # unnumbered heading, recognised by what follows it
                sits.append(cur)
            last_turn, want_desc = False, False
            continue
        if sp:
            if cur is None:
                cur = Sit(None, "")
                sits.append(cur)
            cur.turns.append(sp)
            last_turn = True
            continue
        if cur is None:
            extras.append(ln)  # intro text before any situation
            continue
        if re.match(r"^\(.*\)$", ln):
            cur.notes.append(ln)
            last_turn = False
            continue
        if last_turn and cur.turns:
            lab, txt = cur.turns[-1]
            cur.turns[-1] = (lab, (txt + " " + ln).strip())
            continue
        if cur.turns or cur.desc:
            cur.notes.append(ln)
        elif not cur.title:
            cur.title = norm_ws(ln)
        else:
            cur.notes.append(ln)
    return sits, extras


class Day:
    def __init__(self):
        self.num: int = 0
        self.header_raw = ""
        self.header_kind = ""
        self.title = ""
        self.hi: list[Sit] = []
        self.en: list[Sit] = []
        self.hi_extras: list[str] = []
        self.en_extras: list[str] = []
        self.hi_lines: list[str] = []
        self.en_lines: list[str] = []
        self.rows = 0


def header_kind(m: re.Match[str]) -> str:
    sep = m.group(1) or "(none)"
    rest = m.group(3).strip()
    return f"`दिवस{sep}NN`" + (" + title on same line" if rest else " + title on next paragraph")


def parse_docx(path) -> dict:
    with zipfile.ZipFile(path) as z:
        data = z.read("word/document.xml")
    if b"<!DOCTYPE" in data or b"<!ENTITY" in data:  # stdlib parser: refuse entity tricks
        raise ValueError("document.xml contains a DOCTYPE/ENTITY declaration; refusing to parse")
    root = ET.fromstring(data)
    body = root.find(W + "body")
    if body is None:
        raise ValueError("document.xml has no w:body")
    days: list[Day] = []
    pending = None  # (num, raw, kind, title)
    tables_seen = 0
    toc_tables = 0
    all_text = []
    after_header = 0
    for el in body:
        if el.tag == W + "p":
            for ln in [s.strip() for s in ptext(el).split("\n") if s.strip()]:
                all_text.append(ln)
                m = RE_DAY.match(ln)
                if m and tables_seen >= 1:
                    pending = {
                        "num": int(m.group(2)),
                        "raw": ln,
                        "kind": header_kind(m),
                        "title": m.group(3).strip(" :："),
                    }
                    after_header = 0
                elif pending is not None and not pending["title"] and after_header == 0:
                    pending["title"] = ln
                    after_header += 1
        elif el.tag == W + "tbl":
            tables_seen += 1
            rows = el.findall(W + "tr")
            for ln in para_lines(el):
                all_text.append(ln)
            if pending is None:
                toc_tables += 1
                continue
            d = Day()
            d.num, d.header_raw, d.header_kind, d.title = (
                pending["num"], pending["raw"], pending["kind"], pending["title"])
            d.rows = len(rows)
            # row 0 = column titles; row 1 = the dialogue; later rows are Roman/Video placeholders
            for row in rows[1:2]:
                cells = row.findall(W + "tc")
                if len(cells) >= 1:
                    d.hi_lines += para_lines(cells[0])
                if len(cells) >= 2:
                    d.en_lines += para_lines(cells[1])
            d.hi, d.hi_extras = parse_column(d.hi_lines)
            d.en, d.en_extras = parse_column(d.en_lines)
            days.append(d)
            pending = None
    return {"days": days, "text": "\n".join(all_text), "toc_tables": toc_tables}


# ---------------------------------------------------------------- repo side

def load_repo(day: int, lessons_dir: Path | None = None):
    lessons_dir = lessons_dir or ROOT / "content" / "lessons"
    f = lessons_dir / f"d{day:02d}.json"
    if not f.exists():
        return None
    return json.loads(f.read_text(encoding="utf8"))


def role_map(lesson: dict) -> dict[str, str]:
    return {norm_nfc(r["hi"]): k for k, r in lesson["roles"].items()}


def sim(a: str, b: str) -> float:
    if not a or not b:
        return 0.0
    return difflib.SequenceMatcher(None, a, b, autojunk=False).ratio()


def sit_text(s: Sit) -> str:
    return norm_nfc(" ".join(t for _, t in s.turns))


def scene_text(sc: dict) -> str:
    return norm_nfc(" ".join(l["hi"] for l in sc["lines"]))


NEAR_TURN = 0.85  # a DOCX turn counts as "near-identical" to a repo line at or above this similarity


def turn_overlap(sit: Sit, scene: dict) -> int:
    """How many DOCX turns have a (near-)identical Hindi line in the scene."""
    lines = [norm_nfc(l["hi"]) for l in scene["lines"]]
    return sum(1 for _, t in sit.turns if any(sim(norm_nfc(t), x) >= NEAR_TURN for x in lines))


TITLE_MATCH = 0.8  # titles at or above this similarity are strong evidence on their own


def strip_gloss(title: str) -> str:
    """Drop a trailing parenthetical English gloss, e.g. `title (Asking About ...)`, used only
    for title comparison; the printed title is never altered."""
    return re.sub(r"\s*\([A-Za-z][^()]*\)\s*$", "", title or "").strip()


def pair_score(sit: Sit, scene: dict) -> float:
    """0.0 when the pair is not allowed. A pair needs evidence: at least one near-identical
    turn, or (for rewritten situations) a near-identical title. Similar-looking topics or
    text alone never pair; both sides are then reported as unpaired."""
    ov = turn_overlap(sit, scene)
    title = sim(norm_nfc(strip_gloss(sit.title)), norm_nfc(scene.get("title_hi", "")))
    if ov == 0 and title < TITLE_MATCH:
        return 0.0
    frac = ov / max(1, min(len(sit.turns), len(scene["lines"])))
    return 0.05 + 0.55 * frac + 0.3 * title + 0.1 * sim(sit_text(sit), scene_text(scene))


def max_assignment(score: list[list[float]]) -> dict[int, int]:
    """Optimal one-to-one assignment maximising total score (Hungarian algorithm, O(n^3)).

    Rows with no positive-score column stay unassigned. Returns {row: column}.
    """
    nr = len(score)
    nc = len(score[0]) if nr else 0
    n = max(nr, nc)
    if n == 0:
        return {}
    cost = [[0.0] * (n + 1) for _ in range(n + 1)]
    for i in range(nr):
        for j in range(nc):
            cost[i + 1][j + 1] = -score[i][j]
    inf = float("inf")
    u, v = [0.0] * (n + 1), [0.0] * (n + 1)
    way, p = [0] * (n + 1), [0] * (n + 1)
    for i in range(1, n + 1):
        p[0] = i
        j0 = 0
        minv = [inf] * (n + 1)
        used = [False] * (n + 1)
        while True:
            used[j0] = True
            i0, delta, j1 = p[j0], inf, 0
            for j in range(1, n + 1):
                if not used[j]:
                    cur = cost[i0][j] - u[i0] - v[j]
                    if cur < minv[j]:
                        minv[j], way[j] = cur, j0
                    if minv[j] < delta:
                        delta, j1 = minv[j], j
            for j in range(n + 1):
                if used[j]:
                    u[p[j]] += delta
                    v[j] -= delta
                else:
                    minv[j] -= delta
            j0 = j1
            if p[j0] == 0:
                break
        while j0:
            j1 = way[j0]
            p[j0] = p[j1]
            j0 = j1
    out = {}
    for j in range(1, n + 1):
        i = p[j] - 1
        if 0 <= i < nr and j - 1 < nc and score[i][j - 1] > 0:
            out[i] = j - 1
    return out


def align(sits: list[Sit], scenes: list[dict]):
    """Pair situations with scenes optimally (maximum total score, order ignored).

    A pair is only allowed with evidence (see pair_score). Returns [(sit|None, scene|None)]: every DOCX situation in
    DOCX order (scene None = not in repo), then the unpaired repo scenes in repo order
    (sit None = not in DOCX).
    """
    score = [[pair_score(st, sc) for sc in scenes] for st in sits]
    match = max_assignment(score)
    out = [(st, scenes[match[i]] if i in match else None) for i, st in enumerate(sits)]
    paired = set(match.values())
    out += [(None, sc) for j, sc in enumerate(scenes) if j not in paired]
    return out


def sit_label(sit: Sit) -> str:
    n = f"situation {sit.number}" if sit.number is not None else "unnumbered situation"
    return f"{n} (`{md_cell(sit.title or sit.desc or '(untitled)')}`)"


def diff_lines(turns: list[tuple[str, str]], lines: list[dict], rmap: dict[str, str]):
    """Return list of change dicts between DOCX turns and repo lines (Hindi text)."""
    a = [norm_ws(t) for _, t in turns]
    b = [norm_ws(l["hi"]) for l in lines]
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    res = {"same": 0, "unicode": 0, "changed": [], "removed": [], "added": [], "role": []}

    def check_role(i, j):
        lab = norm_nfc(turns[i][0])
        want = rmap.get(lab)
        if want is None:
            res["role"].append((turns[i][0], None, lines[j]["role"]))
        elif want != lines[j]["role"]:
            res["role"].append((turns[i][0], want, lines[j]["role"]))

    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            for k in range(i2 - i1):
                res["same"] += 1
                check_role(i1 + k, j1 + k)
            continue
        di = list(range(i1, i2))
        dj = list(range(j1, j2))
        # pair by similarity, keeping order
        used_j = set()
        for i in di:
            cand = [(sim(norm_nfc(a[i]), norm_nfc(b[j])), j) for j in dj if j not in used_j]
            cand = [c for c in cand if c[0] >= 0.5]
            if not cand:
                res["removed"].append((turns[i][0], a[i]))
                continue
            r, j = max(cand)
            used_j.add(j)
            if norm_nfc(a[i]) == norm_nfc(b[j]):
                res["unicode"] += 1
            else:
                res["changed"].append((turns[i][0], a[i], lines[j]["role"], b[j], r))
            check_role(i, j)
        for j in dj:
            if j not in used_j:
                res["added"].append((lines[j]["role"], b[j]))
    return res


def en_match_counts(turns, lines):
    a = [norm_ws(t) for _, t in turns]
    b = [norm_ws(l["en"]) for l in lines]
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    return sum(i2 - i1 for tag, i1, i2, _, _ in sm.get_opcodes() if tag == "equal")


# ------------------------------------------------------------------ oddities

def numbering_oddities(sits: list[Sit]) -> list[str]:
    nums = [s.number for s in sits]
    out = []
    got = [n for n in nums if n is not None]
    if None in nums:
        out.append(f"{nums.count(None)} situation(s) without a number")
    if got:
        missing = [n for n in range(1, max(got) + 1) if n not in got]
        if missing:
            out.append("missing number(s): " + ", ".join(map(str, missing)))
        dups = sorted({n for n in got if got.count(n) > 1})
        if dups:
            out.append("duplicate number(s): " + ", ".join(map(str, dups)))
        if got != sorted(got):
            out.append("out of order: " + " -> ".join(map(str, got)))
    return out


def md_cell(s: str) -> str:
    return s.replace("|", "\\|").replace("\n", " ")


def build_report(parsed: dict, source: str, lessons_dir: Path | None = None) -> str:
    days: list[Day] = parsed["days"]
    out: list[str] = []
    odd: list[str] = []
    summary_rows = []
    body: list[str] = []

    fmt_count: dict[str, list[int]] = {}
    for d in days:
        fmt_count.setdefault(d.header_kind, []).append(d.num)
    nums = [d.num for d in days]
    if nums != list(range(1, len(nums) + 1)):
        odd.append(f"Day numbers in DOCX order: {nums} (expected 1..{len(nums)})")
    if len(fmt_count) > 1:
        for k, v in fmt_count.items():
            odd.append(f"Day-header format {k}: days {', '.join(f'{n:02d}' for n in v)}")
    for var, std in KNOWN_VARIANTS.items():
        cnt, std_cnt = parsed["text"].count(var), parsed["text"].count(std)
        if cnt:
            where = [f"d{d.num:02d}" for d in days if var in "\n".join(d.hi_lines + [d.title, d.header_raw])]
            odd.append(f"Spelling variant `{var}` (standard `{std}`): {cnt} occurrence(s) vs {std_cnt} of the standard; "
                       f"in {', '.join(where) or 'the table of contents only (not in any day table)'}")

    tot = dict(same=0, unicode=0, changed=0, removed=0, added=0, docx_turns=0, repo_lines=0,
               docx_sits=0, repo_scenes=0, en_same=0)
    for d in days:
        lesson = load_repo(d.num, lessons_dir)
        h = f"### Day {d.num:02d} — {d.title or '(no title)'}"
        body.append(h)
        body.append("")
        body.append(f"DOCX header: `{d.header_raw}`")
        body.append("")
        dodd = []
        for e in numbering_oddities(d.hi):
            dodd.append(f"Hindi column: {e}")
        for e in numbering_oddities(d.en):
            dodd.append(f"English column: {e}")
        if len(d.hi) != len(d.en):
            dodd.append(f"Hindi column has {len(d.hi)} situation(s), English column has {len(d.en)}")
        else:
            for k, (a, b) in enumerate(zip(d.hi, d.en), 1):
                if len(a.turns) != len(b.turns):
                    dodd.append(f"situation at position {k}: {len(a.turns)} Hindi turn(s) vs {len(b.turns)} English turn(s)")
        if lesson is None:
            body.append("No `content/lessons` file for this day.")
            body.append("")
            odd += [f"d{d.num:02d}: {x}" for x in dodd]
            continue
        scenes = lesson["scenes"]
        rmap = role_map(lesson)
        pairs = align(d.hi, scenes)
        en_for = {id(h): (d.en[k] if k < len(d.en) else None) for k, h in enumerate(d.hi)}
        idx = [scenes.index(sc) for st, sc in pairs if st and sc]
        if idx != sorted(idx):
            dodd.append("repo scene order differs from DOCX order: DOCX situations map to "
                        + ", ".join(scenes[i]["id"] for i in idx))
        nturn = sum(len(s.turns) for s in d.hi)
        nline = sum(len(s["lines"]) for s in scenes)
        tot["docx_turns"] += nturn
        tot["repo_lines"] += nline
        tot["docx_sits"] += len(d.hi)
        tot["repo_scenes"] += len(scenes)
        body.append(f"DOCX situations: {len(d.hi)} · repo scenes: {len(scenes)} · "
                    f"DOCX turns: {nturn} · repo lines: {nline}")
        body.append("")
        body.append("| DOCX # | DOCX situation | turns | repo scene | repo lines | same / changed |")
        body.append("|---|---|---|---|---|---|")
        details = []
        d_same = d_chg = d_rem = d_add = 0
        unmatched_labels = set()
        for sit, sc in pairs:
            if sit and sc:
                res = diff_lines(sit.turns, sc["lines"], rmap)
                body.append(f"| {sit.number if sit.number is not None else '—'} | {md_cell(sit.title or sit.desc)} | "
                            f"{len(sit.turns)} | {sc['id']} {md_cell(sc.get('title_hi', ''))} | {len(sc['lines'])} | "
                            f"{res['same'] + res['unicode']} / {len(res['changed'])} |")
                d_same += res["same"] + res["unicode"]
                d_chg += len(res["changed"])
                d_rem += len(res["removed"])
                d_add += len(res["added"])
                tot["same"] += res["same"]
                tot["unicode"] += res["unicode"]
                tot["changed"] += len(res["changed"])
                tot["removed"] += len(res["removed"])
                tot["added"] += len(res["added"])
                en_sit = en_for.get(id(sit))
                if en_sit is not None:
                    tot["en_same"] += en_match_counts(en_sit.turns, sc["lines"])
                for lab, want, got in res["role"]:
                    if want is None:
                        unmatched_labels.add(lab)
                if res["changed"] or res["removed"] or res["added"] or res["unicode"] or res["role"]:
                    details.append((sit, sc, res))
            elif sit:
                body.append(f"| {sit.number if sit.number is not None else '—'} | {md_cell(sit.title or sit.desc)} | "
                            f"{len(sit.turns)} | **not in repo** | — | — |")
                d_rem += len(sit.turns)
                tot["removed"] += len(sit.turns)
                details.append((sit, None, None))
            elif sc:
                body.append(f"| — | **not in DOCX** | — | {sc['id']} {md_cell(sc.get('title_hi', ''))} | "
                            f"{len(sc['lines'])} | — |")
                d_add += len(sc["lines"])
                tot["added"] += len(sc["lines"])
                details.append((None, sc, None))
        body.append("")
        body.append(f"Lines: {d_same} identical, {d_chg} changed, {d_rem} only in DOCX, {d_add} only in repo.")
        body.append("")
        for sit, sc, res in details:
            if sit and not sc:
                body.append(f"**DOCX {sit_label(sit)} is not in repo (no scene shares a near-identical line or title).** Its turns:")
                body.append("")
                for lab, txt in sit.turns:
                    body.append(f"- DOCX only — {lab}: {txt}")
                body.append("")
                continue
            if sc and not sit:
                body.append(f"**Repo scene {sc['id']} is not in DOCX (no situation shares a near-identical line or title).** Its lines:")
                body.append("")
                for l in sc["lines"]:
                    body.append(f"- repo only — {l['role']}: {l['hi']}")
                body.append("")
                continue
            body.append(f"**DOCX {sit_label(sit)} ↔ {sc['id']}**")
            body.append("")
            for lab, txt in res["removed"]:
                body.append(f"- removed (DOCX only) — {lab}: {txt}")
            for lab, a, role, b, r in res["changed"]:
                body.append(f"- changed — DOCX {lab}: {a}")
                body.append(f"  - repo {role}: {b} (similarity {r:.2f})")
            for role, txt in res["added"]:
                body.append(f"- added (repo only) — {role}: {txt}")
            if res["unicode"]:
                body.append(f"- {res['unicode']} line(s) equal only after Unicode NFC normalisation")
            for lab, want, got in res["role"]:
                if want is None:
                    body.append(f"- speaker label `{lab}` has no role with that Hindi name (repo role `{got}`)")
                else:
                    body.append(f"- speaker `{lab}` maps to role `{want}` but the repo line has `{got}`")
            body.append("")
        if unmatched_labels:
            dodd.append("speaker labels not matching a repo role name: " + ", ".join(sorted(unmatched_labels)))
        labels = sorted({lab for s in d.hi for lab, _ in s.turns})
        rare = [lab for lab in labels if sum(1 for s in d.hi for l, _ in s.turns if l == lab) == 1]
        if rare:
            dodd.append("speaker label used once only: " + ", ".join(rare))
        notes = [n for s in d.hi for n in s.notes]
        if notes:
            dodd.append(f"{len(notes)} stage-direction/continuation line(s) outside speaker turns, e.g. `{notes[0][:60]}`")
        if d.hi_extras:
            dodd.append(f"{len(d.hi_extras)} Hindi cell line(s) outside any situation (intro or tail lists), e.g. `{d.hi_extras[0][:60]}`")
        if dodd:
            body.append("DOCX oddities for this day:")
            body.append("")
            body += [f"- {x}" for x in dodd]
            body.append("")
            odd += [f"d{d.num:02d}: {x}" for x in dodd]
        summary_rows.append((d.num, len(d.hi), len(d.en), len(scenes), nturn, nline, d_same, d_chg, d_rem, d_add))

    out.append("# DOCX update diff (December 2026)")
    out.append("")
    out.append(f"Source: `{source}`. Generated by `tools/docx_diff.py` (stdlib only). "
               "Read-only: nothing in `content/lessons/` was changed, and no wording was corrected. "
               "This is a diff for the teacher and the owner to decide on.")
    out.append("")
    out.append("How to read it: lines are compared on the Hindi text only, after collapsing whitespace. "
               "A DOCX *turn* is one speaker label plus its text (continuation lines are joined). "
               "A repo *line* is one entry in `scenes[].lines`. Situations are paired with scenes one-to-one by an optimal assignment (order ignored); a pair needs at least one near-identical turn or a near-identical title, otherwise both sides are listed as *not in repo* / *not in DOCX*. The `same / changed` column counts lines of a paired situation, so a missing DOCX number (for example 6) or a reordered scene does not shift the pairing.")
    out.append("")
    out.append("## Summary")
    out.append("")
    out.append(f"- Days in DOCX: {len(days)} (plus {parsed['toc_tables']} table-of-contents table(s))")
    out.append(f"- DOCX situations: {tot['docx_sits']} · repo scenes: {tot['repo_scenes']}")
    out.append(f"- DOCX speaker turns: {tot['docx_turns']} · repo lines: {tot['repo_lines']}")
    out.append(f"- Identical lines: {tot['same'] + tot['unicode']} · changed: {tot['changed']} · "
               f"only in DOCX: {tot['removed']} · only in repo: {tot['added']}")
    out.append(f"- English column: {tot['en_same']} line(s) identical to the repo `en` text (informational; wording is not listed per line)")
    out.append("")
    out.append("| Day | DOCX sit. (hi) | DOCX sit. (en) | repo scenes | DOCX turns | repo lines | same | changed | DOCX only | repo only |")
    out.append("|---|---|---|---|---|---|---|---|---|---|")
    for r in summary_rows:
        out.append("| " + " | ".join([f"{r[0]:02d}"] + [str(x) for x in r[1:]]) + " |")
    out.append("")
    out.append("## DOCX oddities")
    out.append("")
    out += [f"- {x}" for x in odd] or ["- none found"]
    out.append("")
    out.append("## Per-day detail")
    out.append("")
    out += body
    return "\n".join(out).rstrip() + "\n"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    ap.add_argument("docx")
    ap.add_argument("-o", "--out", required=True, help="report path (required; nothing is written by default)")
    ap.add_argument("--lessons", default=None, help="lessons dir (default content/lessons)")
    a = ap.parse_args(argv)
    parsed = parse_docx(a.docx)
    rep = build_report(parsed, Path(a.docx).name, Path(a.lessons) if a.lessons else None)
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(rep, encoding="utf8")
    print(f"{len(parsed['days'])} days -> {a.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
