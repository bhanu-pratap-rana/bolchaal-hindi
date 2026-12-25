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

    def test_every_pair_passes_on_every_surface_in_both_themes(self):
        rows, problems = cc.evaluate(self.blocks)
        self.assertEqual(problems, [])
        self.assertEqual({r[0] for r in rows}, {"light", "dark"})
        for surface in ("paper", "ink", "sheet", *(f"stock {s}" for s in cc.STOCKS)):
            self.assertTrue(any(f"text-wait on {surface} bg" in r[1] for r in rows), surface)

    def test_dark_blocks_match(self):
        self.assertEqual(self.blocks["dark-media"], self.blocks["dark-attr"])

    def test_dark_replaces_every_page_token_and_surfaces_set_every_text_token(self):
        constants = {"ink", "white", "hot", "hot-lip", "on-hot"}
        self.assertEqual(set(self.blocks["light"]) - set(self.blocks["dark-attr"]), constants)
        need = {*cc.TEXT_FG, *cc.UI_FG, "raise", "tint", "halo"}
        for name in ("ink", "print"):
            self.assertEqual(need - set(self.blocks[name]), set(), name)


class Detection(unittest.TestCase):
    def setUp(self):
        self.blocks = cc.load_blocks(cc.CSS.read_text(encoding="utf-8"))

    def problems(self):
        return cc.evaluate(self.blocks)[1]

    def test_dark_mismatch_reported(self):
        self.blocks["dark-media"]["text"] = "#FFFFFF"
        self.assertTrue(any("dark blocks differ" in p for p in self.problems()))

    def test_pale_waiting_words_on_a_stock_are_reported(self):
        self.blocks["print"]["text-wait"] = "#8A7A40"  # what fading words did in the prototype
        self.assertTrue(any("text-wait on stock move" in p for p in self.problems()))

    def test_weak_control_edge_reported(self):
        self.blocks["light"]["line"] = "#D9DEEA"
        self.assertTrue(any("line on paper bg" in p for p in self.problems()))


if __name__ == "__main__":
    unittest.main()
