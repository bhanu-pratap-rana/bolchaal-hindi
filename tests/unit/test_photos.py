"""Every photo in the app has a credit, a licence that allows reuse and changes, and a sensible size."""
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PHOTOS = ROOT / "web/src/photos"
CREDITS = json.loads((ROOT / "content/photos.json").read_text(encoding="utf-8"))
ALLOWED = re.compile(r"^(CC BY(-SA)? \d\.\d|CC0( 1\.0)?|Public domain)$")


class PhotoTests(unittest.TestCase):
    def test_files_and_credits_match(self):
        credited = {n for p in CREDITS for n in (p["file"], p["small"]) if n}
        self.assertEqual(credited, {f.name for f in PHOTOS.iterdir() if f.suffix == ".webp"})

    def test_every_day_has_a_large_and_a_small_photo(self):
        by_file = {p["file"]: p for p in CREDITS}
        for lesson in (ROOT / "content/lessons").glob("d*.json"):
            self.assertTrue(by_file[f"{lesson.stem}.webp"]["small"], lesson.stem)

    def test_licences_allow_reuse_and_credits_are_complete(self):
        for p in CREDITS:
            with self.subTest(p["file"]):
                self.assertRegex(p["licence"], ALLOWED)
                self.assertTrue(p["author"].strip() and p["subject"].strip() and p["changes"].strip())
                self.assertTrue(p["source"].startswith("https://") and p["licence_url"].startswith("https://"))
                self.assertIn(p["source"], (ROOT / "docs/LICENCES.md").read_text(encoding="utf-8"))

    def test_sizes(self):
        for p in CREDITS:
            limit = 215_000 if p["file"].startswith("hero") else 120_000
            self.assertLess((PHOTOS / p["file"]).stat().st_size, limit, p["file"])
            if p["small"]:
                self.assertLess((PHOTOS / p["small"]).stat().st_size, 26_000, p["small"])


if __name__ == "__main__":
    unittest.main()
