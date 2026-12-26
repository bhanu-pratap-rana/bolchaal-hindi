import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from tts.text import to_speech  # noqa: E402
from tts.words import display_groups, display_times, trusted  # noqa: E402

LEX = json.loads((ROOT / "content/pronunciation.json").read_text())["replace"]


def times(n, step=0.5):
    return [[round(i * step, 3), round((i + 1) * step - 0.05, 3)] for i in range(n)]


class Mapping(unittest.TestCase):
    def check(self, shown, spoken=None):
        spoken = spoken or to_speech(shown, LEX)[0]
        n = len(spoken.split())
        out = display_times(shown, spoken, times(n), (0.0, n * 0.5))
        self.assertEqual(len(out), len(shown.split()), shown)
        last = 0.0
        for a, b in out:
            self.assertGreaterEqual(a, last)
            self.assertGreater(b, a)
            last = b
        self.assertLessEqual(last, n * 0.5)
        return out

    def test_plain_words_map_one_to_one(self):
        self.assertEqual(self.check("आप कैसे हैं?"), times(3))

    def test_an_amount_covers_all_its_spoken_words(self):
        out = self.check("यह ₹1,080 का है।")   # यह | एक हज़ार अस्सी रुपये | का | है
        self.assertEqual(out[1], [0.5, 2.45])
        self.assertEqual(out[2], [2.5, 2.95])

    def test_time_with_swallowed_word(self):
        out = self.check("बस 6:30 बजे आएगी।")  # 6:30 -> साढ़े छह, बजे -> बजे
        self.assertEqual(out[1], [0.5, 1.45])
        self.assertEqual(out[2], [1.5, 1.95])

    def test_lone_punctuation_gets_a_small_place_in_the_gap(self):
        self.check("कमरा – दो लोगों का")
        self.check("– दो लोग")
        self.check("दो लोग –")

    def test_rewritten_line_is_still_covered(self):
        self.check("PNR: 4521 है", "पी एन आर नंबर चार पाँच दो एक है")

    def test_groups_cover_every_spoken_word_once(self):
        for p in sorted((ROOT / "content/lessons").glob("*.json")):
            for s in json.loads(p.read_text())["scenes"]:
                for ln in s["lines"]:
                    for src in (ln, ln.get("f", ln)):
                        spoken = to_speech(src.get("tts") or src["hi"], LEX)[0]
                        g = display_groups(src["hi"], spoken)
                        self.assertEqual([i for d, _ in g for i in d], list(range(len(src["hi"].split()))), src["hi"])
                        self.assertEqual([i for _, w in g for i in w], list(range(len(spoken.split()))), src["hi"])
                        self.check(src["hi"], spoken)


class Trust(unittest.TestCase):
    def test_good_alignment(self):
        self.assertTrue(trusted(times(6), [0.8] * 6, 3.0))

    def test_bad_alignment(self):
        self.assertFalse(trusted(times(6), [0.05] * 6, 3.0), "the voice did not say these words")
        self.assertFalse(trusted([[0, 0.01], [0.01, 0.02], [0.02, 0.03], [0.03, 2.9]], [0.9] * 4, 3.0), "words squeezed")
        self.assertFalse(trusted([[0, 1], [0.5, 1.5]], [0.9] * 2, 3.0), "going back in time")
        self.assertFalse(trusted([[0, 1], [1, 3.5]], [0.9] * 2, 3.0), "past the end")
        self.assertFalse(trusted([], [], 3.0))


if __name__ == "__main__":
    unittest.main()
