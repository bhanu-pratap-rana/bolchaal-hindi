"""Tests for tools/docx_diff.py using a tiny synthetic DOCX (no real course text)."""
import contextlib
import io
import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import docx_diff  # noqa: E402

NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'


def para(text):
    return f"<w:p><w:r><w:t>{escape(text)}</w:t></w:r></w:p>"


def cell(lines):
    return "<w:tc>" + "".join(para(x) for x in lines) + "</w:tc>"


def table(rows):
    return "<w:tbl>" + "".join("<w:tr>" + "".join(cell(c) for c in r) + "</w:tr>" for r in rows) + "</w:tbl>"


def make_docx(path, hi, en):
    body = (
        para("Toc") + table([[["Day"]], [["01"]]])
        + para("दिवस-01") + para("Test title")
        + table([[["H"], ["E"]], [hi, en], [["R"], ["V"]]])
    )
    xml = f'<?xml version="1.0"?><w:document {NS}><w:body>{body}</w:body></w:document>'
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("word/document.xml", xml)


HI = [
    "1. First", "संवाद", "A : alpha one", "B : beta", "continued tail",
    "3. Third", "संवाद", "A : gamma", "B : delta",
]
EN = [
    "1. First", "Conversation", "A: one", "B: two", "3. Third", "Conversation", "A: three", "B: four",
]


def lesson(lines1, lines2):
    return {
        "roles": {"ra": {"hi": "A"}, "rb": {"hi": "B"}},
        "scenes": [
            {"id": "d01s1", "title_hi": "First", "lines": lines1},
            {"id": "d01s2", "title_hi": "Third", "lines": lines2},
        ],
    }


class DocxDiff(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.docx = self.tmp / "t.docx"
        make_docx(self.docx, HI, EN)

    def test_parse_situations_and_turns(self):
        p = docx_diff.parse_docx(self.docx)
        self.assertEqual(p["toc_tables"], 1)
        (d,) = p["days"]
        self.assertEqual(d.num, 1)
        self.assertEqual(d.title, "Test title")
        self.assertEqual([s.number for s in d.hi], [1, 3])
        self.assertEqual(d.hi[0].turns, [("A", "alpha one"), ("B", "beta continued tail")])
        self.assertEqual(len(d.en[1].turns), 2)
        self.assertEqual(docx_diff.numbering_oddities(d.hi), ["missing number(s): 2"])

    def test_diff_changed_added_removed(self):
        p = docx_diff.parse_docx(self.docx)
        d = p["days"][0]
        l1 = [
            {"role": "ra", "hi": "alpha  one", "en": ""},  # whitespace only: identical
            {"role": "rb", "hi": "beta continued tai", "en": ""},  # changed
            {"role": "ra", "hi": "extra line", "en": ""},  # added
        ]
        l2 = [{"role": "ra", "hi": "gamma", "en": ""}]  # delta removed
        les = lesson(l1, l2)
        pairs = docx_diff.align(d.hi, les["scenes"])
        self.assertTrue(all(s and c for s, c in pairs))
        r1 = docx_diff.diff_lines(d.hi[0].turns, l1, docx_diff.role_map(les))
        self.assertEqual(r1["same"], 1)
        self.assertEqual(len(r1["changed"]), 1)
        self.assertEqual([x[1] for x in r1["added"]], ["extra line"])
        r2 = docx_diff.diff_lines(d.hi[1].turns, l2, docx_diff.role_map(les))
        self.assertEqual([x[1] for x in r2["removed"]], ["delta"])

    def test_report_end_to_end(self):
        les_dir = self.tmp / "lessons"
        les_dir.mkdir()
        les = lesson([{"role": "ra", "hi": "alpha one", "en": ""}], [{"role": "rb", "hi": "zzz", "en": ""}])
        (les_dir / "d01.json").write_text(json.dumps(les), encoding="utf8")
        out = self.tmp / "r.md"
        rc = docx_diff.main([str(self.docx), "-o", str(out), "--lessons", str(les_dir)])
        self.assertEqual(rc, 0)
        md = out.read_text(encoding="utf8")
        self.assertIn("missing number(s): 2", md)
        self.assertIn("## Summary", md)
        self.assertIn("only in DOCX", md)

    def test_no_pairing_without_identical_turns(self):
        # Regression: similar-looking but entirely different situations must not be paired.
        sit = docx_diff.Sit(8, "SIM card problem")
        sit.turns = [("A", "my sim card is dead"), ("B", "please show your passport")]
        other = docx_diff.Sit(9, "Bank help")
        other.turns = [("A", "I lost my debit card"), ("B", "we will block it now")]
        scenes = [
            {"id": "s1", "title_hi": "Passport theft suspected", "lines": [{"role": "ra", "hi": "zzz qqq", "en": ""}]},
            {"id": "s2", "title_hi": "Help after an accident", "lines": [{"role": "ra", "hi": "mmm nnn", "en": ""}]},
        ]
        pairs = docx_diff.align([sit, other], scenes)
        self.assertEqual([(s and s.number, c and c["id"]) for s, c in pairs],
                         [(8, None), (9, None), (None, "s1"), (None, "s2")])

    def test_optimal_not_greedy_matching(self):
        # Greedy would take (x1, s1) first (highest single score) and strand x2;
        # the optimal assignment pairs x1-s2 and x2-s1 for a higher total.
        x1 = docx_diff.Sit(1, "t")
        x1.turns = [("A", "aaaa bbbb"), ("B", "cccc dddd"), ("A", "eeee ffff")]
        x2 = docx_diff.Sit(2, "t")
        x2.turns = [("A", "aaaa bbbb"), ("B", "gggg hhhh")]
        s1 = {"id": "s1", "title_hi": "t", "lines": [{"role": "ra", "hi": "aaaa bbbb", "en": ""},
                                                       {"role": "ra", "hi": "gggg hhhh", "en": ""}]}
        s2 = {"id": "s2", "title_hi": "t", "lines": [{"role": "ra", "hi": "aaaa bbbb", "en": ""},
                                                       {"role": "ra", "hi": "cccc dddd", "en": ""},
                                                       {"role": "ra", "hi": "eeee ffff", "en": ""}]}
        pairs = {s.number: c["id"] for s, c in docx_diff.align([x1, x2], [s1, s2]) if s and c}
        self.assertEqual(pairs, {1: "s2", 2: "s1"})

    def test_unnumbered_situation_label(self):
        self.assertEqual(docx_diff.sit_label(docx_diff.Sit(None, "Visa")), "unnumbered situation (`Visa`)")
        self.assertNotIn("None", docx_diff.sit_label(docx_diff.Sit(None, "")))
        self.assertEqual(docx_diff.sit_label(docx_diff.Sit(3, "X")), "situation 3 (`X`)")

    def test_strip_gloss_for_title_match(self):
        self.assertEqual(docx_diff.strip_gloss("बस का समय पूछना (Asking About the Bus Timing)"), "बस का समय पूछना")
        self.assertEqual(docx_diff.strip_gloss("बस का समय पूछना"), "बस का समय पूछना")
        sit = docx_diff.Sit(2, "बस का समय पूछना (Asking About the Bus Timing)")
        scene = {"title_hi": "बस का समय पूछना", "lines": []}
        self.assertGreater(docx_diff.pair_score(sit, scene), 0.0)

    def test_out_is_required_and_nothing_written_by_default(self):
        before = set(ROOT.glob("docs/review-notes/*"))
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            docx_diff.main([str(self.docx)])
        self.assertEqual(set(ROOT.glob("docs/review-notes/*")), before)

    def test_rejects_entities(self):
        bad = self.tmp / "bad.docx"
        with zipfile.ZipFile(bad, "w") as z:
            z.writestr("word/document.xml", '<!DOCTYPE x [<!ENTITY a "b">]><w:document ' + NS + "/>")
        with self.assertRaises(ValueError):
            docx_diff.parse_docx(bad)


if __name__ == "__main__":
    unittest.main()
