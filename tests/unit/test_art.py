import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import check_art  # noqa: E402

GOOD = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 700" aria-hidden="true">'
    "<style>.a{fill:var(--neel,#2B3A9E)}"
    "@media(prefers-reduced-motion:no-preference){.p .a{animation:m 2s infinite}}"
    "</style><rect class=\"a\" width=\"10\" height=\"10\"/></svg>"
)


def check(text: str) -> list[str]:
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "x.svg"
        p.write_text(text, encoding="utf-8")
        return check_art.check_svg(p)


class SvgRules(unittest.TestCase):
    def test_good_svg_passes(self):
        self.assertEqual(check(GOOD), [])

    def test_text_rejected(self):
        self.assertTrue(any("<text>" in e for e in check(GOOD.replace("</svg>", "<text>hi</text></svg>"))))

    def test_external_url_rejected(self):
        bad = GOOD.replace("</svg>", '<rect fill="url(https://x.test/a.png)"/></svg>')
        self.assertTrue(check(bad))

    def test_script_rejected(self):
        self.assertTrue(check(GOOD.replace("</svg>", "<script>1</script></svg>")))

    def test_unguarded_animation_rejected(self):
        bad = GOOD.replace("</style>", ".b{animation:m 2s}</style>")
        self.assertTrue(any("guard" in e for e in check(bad)))

    def test_malformed_xml_rejected(self):
        bad = GOOD.replace('<rect class="a"', '<rect class="a" class="b"')
        self.assertTrue(any("malformed XML" in e for e in check(bad)))
        self.assertTrue(any("malformed XML" in e for e in check(GOOD.replace("</svg>", ""))))

    def test_animation_after_guard_rejected(self):
        bad = GOOD.replace("</style>", ".b{animation:m 2s}</style>")
        self.assertTrue(any("guard" in e for e in check(bad)))
        bad2 = GOOD.replace("</style>", "@media(prefers-color-scheme:dark){.a{fill:red}}.b{animation-name:m}</style>")
        self.assertTrue(any("guard" in e for e in check(bad2)))

    def test_two_guarded_animations_pass(self):
        ok = GOOD.replace("}}</style>", "}.q .a{animation:m 3s}}</style>")
        self.assertEqual(check(ok), [])

    def test_smil_rejected(self):
        for tag in ("animate", "set", "animateTransform", "animateMotion"):
            bad = GOOD.replace("</svg>", f'<{tag} attributeName="x"/></svg>')
            self.assertTrue(any("SMIL" in e for e in check(bad)), tag)

    def test_title_desc_rejected(self):
        for tag in ("title", "desc"):
            bad = GOOD.replace("<style>", f"<{tag}>hello</{tag}><style>")
            self.assertTrue(any(f"<{tag}>" in e for e in check(bad)), tag)

    def test_aria_hidden_on_root_only(self):
        bad = GOOD.replace(' aria-hidden="true">', '>', 1).replace("<rect", '<rect aria-hidden="true"')
        self.assertTrue(any("root" in e for e in check(bad)))

    def test_aria_hidden_required(self):
        self.assertTrue(check(GOOD.replace(' aria-hidden="true"', "")))

    def test_size_budget(self):
        import random

        rnd = random.Random(1)
        noise = "".join(f"M{rnd.random()*9999:.4f} {rnd.random()*9999:.4f}" for _ in range(6000))
        bad = GOOD.replace("</svg>", f'<path d="{noise}"/></svg>')
        self.assertTrue(any("gzip size" in e for e in check(bad)))


class Repo(unittest.TestCase):
    def test_four_backdrops_exist(self):
        names = {p.stem for p in check_art.ART.glob("*.svg")}
        self.assertTrue({"airport", "station", "market", "hotel"} <= names)

    def test_repo_art_and_settings_clean(self):
        errs, sizes = check_art.run()
        self.assertEqual(errs, [])
        self.assertTrue(all(s <= check_art.MAX_GZIP for s in sizes.values()))

    def test_settings_status_review(self):
        import json

        data = json.loads(check_art.SETTINGS.read_text(encoding="utf-8"))
        self.assertEqual(data["status"], "review")


if __name__ == "__main__":
    unittest.main()
