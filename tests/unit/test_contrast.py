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
            self.assertIn("kaagaz", toks, name)
            self.assertGreaterEqual(len(toks), 20, name)

    def test_dark_blocks_match(self):
        self.assertEqual(self.blocks["dark-media"], self.blocks["dark-attr"])

    def test_no_new_failures_and_no_stale_known_failures(self):
        _, problems = cc.evaluate(self.blocks)
        self.assertEqual(problems, [])

    def test_known_failures_empty(self):
        self.assertEqual(cc.KNOWN_FAILURES, set())

    def test_plan_tokens_present_in_every_block(self):
        need = {"kaagaz", "panna", "panna-active", "syahi", "syahi-2", "syahi-3", "rekha", "rekha-ui", "neel",
                "on-action", "hingul", "hartal", "hartal-soft", "ok", "warn", "focus", "s1", "s2", "s3", "s4"}
        for name, toks in self.blocks.items():
            self.assertEqual(need - set(toks), set(), name)

    def test_plan_values(self):
        # docs/redesign-plan.md 3.1: spot-check ratios the plan quotes.
        L, D = self.blocks["light"], self.blocks["dark-attr"]
        self.assertAlmostEqual(cc.ratio(L["syahi"], L["kaagaz"]), 15.13, places=1)
        self.assertAlmostEqual(cc.ratio(L["rekha-ui"], L["kaagaz"]), 3.43, places=1)
        self.assertAlmostEqual(cc.ratio(D["rekha-ui"], D["panna-active"]), 3.73, places=1)

    def test_every_pair_runs_in_both_themes_and_passes(self):
        rows, _ = cc.evaluate(self.blocks)
        self.assertEqual({r[0] for r in rows}, {"light", "dark"})
        self.assertTrue(all(r[4] == "pass" for r in rows))
        self.assertGreaterEqual(sum(1 for r in rows if r[3] == cc.NONTEXT), 20)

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
        self.blocks["light"]["syahi-3"] = "#CCCCCC"
        _, problems = cc.evaluate(self.blocks)
        self.assertTrue(any("syahi-3" in p for p in problems))

    def test_weak_control_border_reported(self):
        self.blocks["light"]["rekha-ui"] = cc.parse_tokens("--x:#D9DEEA")["x"]
        _, problems = cc.evaluate(self.blocks)
        self.assertTrue(any("rekha-ui on kaagaz" in p for p in problems))

    def test_stale_known_failure_reported(self):
        old = cc.KNOWN_FAILURES
        cc.KNOWN_FAILURES = {("light", "ui rekha-ui on kaagaz")}
        try:
            _, problems = cc.evaluate(self.blocks)
        finally:
            cc.KNOWN_FAILURES = old
        self.assertTrue(any("now passes" in p and "rekha-ui on kaagaz" in p for p in problems))


if __name__ == "__main__":
    unittest.main()
