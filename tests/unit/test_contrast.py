import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import check_contrast as cc  # noqa: E402


class Maths(unittest.TestCase):
    def test_extremes(self):
        self.assertAlmostEqual(cc.ratio("#000000", "#FFFFFF"), 21.0, places=2)
        self.assertAlmostEqual(cc.ratio("#777777", "#777777"), 1.0, places=3)

    def test_known_value(self):
        # #767676 on white is the classic 4.54:1 AA boundary colour.
        self.assertAlmostEqual(cc.ratio("#767676", "#FFFFFF"), 4.54, places=2)


class CurrentTokens(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.css = cc.CSS.read_text(encoding="utf-8")
        cls.blocks = cc.load_blocks(cls.css)

    def test_blocks_parsed(self):
        for name, toks in self.blocks.items():
            self.assertIn("paper", toks, name)
            self.assertGreater(len(toks), 15, name)

    def test_dark_blocks_match(self):
        self.assertEqual(self.blocks["dark-media"], self.blocks["dark-attr"])

    def test_no_new_failures_and_no_stale_known_failures(self):
        _, problems = cc.evaluate(self.blocks)
        self.assertEqual(problems, [])

    def test_text_pairs_all_pass(self):
        rows, _ = cc.evaluate(self.blocks)
        bad = [r for r in rows if r[3] == cc.TEXT and r[4] != "pass"]
        self.assertEqual(bad, [])


class Detection(unittest.TestCase):
    def setUp(self):
        self.blocks = {k: dict(v) for k, v in
                       cc.load_blocks(cc.CSS.read_text(encoding="utf-8")).items()}

    def test_dark_mismatch_reported(self):
        self.blocks["dark-media"]["ink"] = "#FFFFFF"
        _, problems = cc.evaluate(self.blocks)
        self.assertTrue(any("dark blocks differ" in p for p in problems))

    def test_new_failure_reported(self):
        self.blocks["light"]["ink-3"] = "#CCCCCC"
        _, problems = cc.evaluate(self.blocks)
        self.assertTrue(any("ink-3" in p for p in problems))

    def test_fixed_known_failure_reported(self):
        self.blocks["light"]["line"] = "#000000"
        _, problems = cc.evaluate(self.blocks)
        self.assertTrue(any("now passes" in p and "line on paper" in p for p in problems))


if __name__ == "__main__":
    unittest.main()
