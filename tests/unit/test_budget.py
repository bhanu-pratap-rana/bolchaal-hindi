import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import check_budget  # noqa: E402


class ModuleGraph(unittest.TestCase):
    def test_static_imports_are_followed_and_dynamic_imports_are_not(self):
        with tempfile.TemporaryDirectory() as d:
            js = Path(d).resolve()
            (js / "app.js").write_text("import { a } from './a.js';\nimport './side.js';\nconst x = () => import('./lazy.js');\n")
            (js / "a.js").write_text("import {\n  b,\n  c } from \"./b.js\";\nexport { d } from './d.js';\nexport { b };\n")
            for n in ("b", "d", "side", "lazy"):
                (js / f"{n}.js").write_text("export const z = 1;\n")
            names = [p.name for p in check_budget.module_graph(js / "app.js")]
        self.assertEqual(names, ["a.js", "app.js", "b.js", "d.js", "side.js"])


class Ceilings(unittest.TestCase):
    def test_over_the_ceiling_is_reported_and_at_the_ceiling_is_not(self):
        self.assertEqual(check_budget.check({"a": 10, "b": 5}, {"a": 10, "b": 5}), [])
        errors = check_budget.check({"a": 11}, {"a": 10})
        self.assertEqual(len(errors), 1)
        self.assertIn("a", errors[0])

    def test_a_ceiling_for_an_unknown_figure_is_an_error(self):
        self.assertTrue(check_budget.check({}, {"typo": 1}))

    @unittest.skipUnless((ROOT / "dist" / "index.html").exists(), "dist/ is not built")
    def test_the_built_site_is_within_budget(self):
        ceilings = json.loads(check_budget.BUDGET.read_text())["ceilings"]
        figures = check_budget.measure()
        self.assertEqual(set(ceilings), set(figures))
        self.assertEqual(check_budget.check(figures, ceilings), [])


if __name__ == "__main__":
    unittest.main()
