"""Offline pack size per learner variant, written into each lesson file by build_web.py (docs/redesign-plan.md 9.4)."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import build_web  # noqa: E402


class PackBytes(unittest.TestCase):
    def test_scenes_of_one_variant_plus_each_word_clip_once(self):
        with tempfile.TemporaryDirectory() as tmp:
            media = Path(tmp)
            for name, size in {"a-m.mp3": 100, "a-f.mp3": 70, "w.mp3": 5}.items():
                (media / name).write_bytes(b"x" * size)
            lesson = {"scenes": [{"variants": {"m": {"audio": "a-m.mp3"}, "f": {"audio": "a-f.mp3"}}}],
                      "vocab": [{"audio": "w.mp3"}, {"audio": "w.mp3"}, {"audio": None}]}
            self.assertEqual(build_web.pack_bytes(lesson, media), {"m": 105, "f": 75})

    def test_built_lessons_carry_the_size(self):
        built = ROOT / "dist/data/lessons/d01.json"
        if not built.exists():
            self.skipTest("dist/ not built")
        lesson = json.loads(built.read_text(encoding="utf-8"))
        self.assertEqual(lesson["pack"], build_web.pack_bytes(lesson, ROOT / "dist/media"))


if __name__ == "__main__":
    unittest.main()
