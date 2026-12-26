"""The lines pages may play outside a scene: read from the lessons, chosen by score, never typed in by hand."""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import home_lines as hl  # noqa: E402

LESSONS = [json.loads(p.read_text(encoding="utf-8")) for p in sorted((ROOT / "content/lessons").glob("d*.json"))]
MANIFEST = json.loads((ROOT / "media/manifest.json").read_text(encoding="utf-8"))
CONFIG = json.loads((ROOT / "content/home-lines.json").read_text(encoding="utf-8"))


def lesson(*lines):
    return {"id": "d01", "roles": {"me": {"en": "You", "learner": True, "voice": {"m": "male_1"}}, "o": {"en": "Officer", "voice": {"m": "male_2"}}},
            "scenes": [{"id": "d01s1", "title_en": "T", "lines": [{"role": r, "hi": hi, "roman": "x", "en": en} for r, hi, en in lines]}]}


class Choice(unittest.TestCase):
    def test_the_learners_question_wins_over_thanks_and_over_other_speakers(self):
        L = lesson(("o", "आपका पासपोर्ट कहाँ है?", "Where?"), ("me", "धन्यवाद।", "Thank you."), ("me", "यह कितने का है?", "How much is it?"))
        self.assertEqual(hl.pick(L, L["scenes"][0]), 2)

    def test_a_keyword_narrows_the_choice(self):
        L = lesson(("me", "यह कितने का है?", "How much is it?"), ("me", "मेरा कोच कौन सा है?", "Which is my coach?"))
        self.assertEqual(hl.pick(L, L["scenes"][0], "coach"), 1)

    def test_the_opening_needs_someone_asking_for_the_passport(self):
        audio = {"d01s1": {"variants": {"m": {"audio": "a.mp3"}}}}
        ok = lesson(("o", "पासपोर्ट", "Your passport, please."), ("me", "जी", "Here."), ("o", "क", "Why?"))
        self.assertEqual(hl.opening(ok, audio)["scene"], "d01s1")
        self.assertIsNone(hl.opening(lesson(("me", "क", "My passport"), ("o", "ख", "Yes"), ("me", "ग", "Ok")), audio))

    def test_word_times_go_with_the_line_for_each_learner(self):
        L = lesson(("o", "क ख", "One"), ("me", "ग घ", "Two"))
        t = [[1.0, 1.2], [1.3, 1.6]]
        audio = {"variants": {v: {"audio": f"{v}.mp3", "cues": [[0, 0.9], [1.0, 1.6]], "words": w} for v, w in (("m", [None, t]), ("f", [None, None]))}}
        self.assertEqual(hl.entry(L, L["scenes"][0], 1, audio, {})["words"], {"m": t})
        self.assertNotIn("words", hl.entry(L, L["scenes"][0], 0, audio, {}))


class RealCourse(unittest.TestCase):
    def test_every_line_is_a_line_of_its_scene_with_audio_for_both_learners(self):
        covers, more = hl.home_lines(CONFIG, LESSONS, MANIFEST)
        self.assertGreaterEqual(len(covers), 2)
        self.assertEqual(set(more["days"]), {L["id"] for L in LESSONS})
        by = {s["id"]: s for L in LESSONS for s in L["scenes"]}
        for x in [*covers, *(i for r in more["rails"] for i in r["items"]), more["slow"], *more["days"].values()]:
            if not x:
                continue
            with self.subTest(x["scene"]):
                self.assertIn((x["hi"], x["roman"], x["en"]), [(ln["hi"], ln["roman"], ln["en"]) for ln in by[x["scene"]]["lines"]])
                self.assertEqual(set(x["audio"]), {"m", "f"})
                for v in "mf":
                    self.assertLess(x["cue"][v][0], x["cue"][v][1])


if __name__ == "__main__":
    unittest.main()
