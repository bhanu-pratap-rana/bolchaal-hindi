import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
try:
    import numpy as np
except ImportError:
    np = None
import build_audio  # noqa: E402
from stitch import SR  # noqa: E402


class Manifest(unittest.TestCase):
    def test_compact_form_is_the_same_data(self):
        m = {"profile": "p", "voices": {"a": {"label": "अ"}}, "lessons": {
            "d01": {"scenes": {"d01s1": {"variants": {"m": {"cues": [[0, 1]], "words": [None, [[0, 0.5]]]}}}}, "vocab": {"घर": "vocab/x.mp3"}},
            "d02": {"scenes": {}, "vocab": {}}}}
        text = build_audio.compact(m)
        self.assertEqual(json.loads(text), m)
        self.assertEqual(sum('"d01s1"' in line for line in text.splitlines()), 1)


class Casting(unittest.TestCase):
    def test_no_two_roles_of_a_scene_share_a_voice_in_the_launch_profile(self):
        profile = json.loads((ROOT / "content/voices.json").read_text())["profiles"]["launch-maya"]
        self.assertEqual(len({v["voice"] for v in profile.values()}), len(profile))
        for p in sorted((ROOT / "content/lessons").glob("*.json")):
            L = json.loads(p.read_text())
            for s in L["scenes"]:
                roles = {ln["role"] for ln in s["lines"]}
                for var in ("m", "f"):
                    self.assertEqual(len({profile[L["roles"][r]["voice"][var]]["voice"] for r in roles}), len(roles), (s["id"], var))

    def test_every_profile_has_the_same_slots(self):
        profiles = json.loads((ROOT / "content/voices.json").read_text())["profiles"]
        self.assertEqual(len({tuple(sorted(p)) for p in profiles.values()}), 1)


@unittest.skipIf(np is None, "needs numpy (audio-build environment)")
class Scene(unittest.TestCase):
    def line(self, role, hi, seconds, words):
        return {"role": role, "hi": hi, "spoken": hi, "clip": {"audio": np.ones(int(SR * seconds), np.float32) * .1, "words": words}}

    def test_cues_gaps_and_words_agree(self):
        rows = [self.line("a", "आप कैसे हैं?", 1.0, [[0.05, 0.3], [0.3, 0.6], [0.6, 0.9]]),
                self.line("b", "ठीक हूँ।", 0.7, None),
                self.line("a", "अच्छा।", 0.5, [[0.04, 0.45]])]
        x, cues, words = build_audio.stitch_scene(rows)
        self.assertAlmostEqual(len(x) / SR, cues[-1][1], places=3)
        for a, b in zip(cues, cues[1:]):
            self.assertTrue(0.35 <= b[0] - a[1] <= 0.801, (a, b))
        self.assertIsNone(words[1])
        for cue, w, r in zip(cues, words, rows):
            if w:
                self.assertEqual(len(w), len(r["hi"].split()))
                flat = [t for pair in w for t in pair]
                self.assertEqual(flat, sorted(flat))
                self.assertTrue(cue[0] <= flat[0] and flat[-1] <= cue[1])
        self.assertAlmostEqual(words[2][0][0], cues[2][0] + 0.04, delta=0.01)

    def test_a_file_is_never_left_half_written(self):
        with tempfile.TemporaryDirectory() as d, mock.patch.object(Path, "replace", side_effect=KeyboardInterrupt):
            with self.assertRaises(KeyboardInterrupt):
                build_audio.save(Path(d) / "a.mp3", b"abc")
            self.assertFalse((Path(d) / "a.mp3").exists())

    @unittest.skipIf(shutil.which("ffmpeg") is None, "needs ffmpeg")
    def test_the_mp3_plays_in_step_with_the_cues(self):
        x = np.zeros(SR, np.float32)
        x[SR // 2:] = 0.5 * np.sin(np.arange(SR // 2) * 2 * np.pi * 300 / SR)
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "a.mp3"
            f.write_bytes(build_audio.mp3(x, 64))
            y = np.frombuffer(build_audio.ff(["-i", str(f), "-f", "f32le", "-"]), "<f4")
        self.assertAlmostEqual(np.argmax(np.abs(y) > 0.2) / SR, 0.5, delta=0.03)
        self.assertAlmostEqual(len(y) / SR, 1.0, delta=0.06)


if __name__ == "__main__":
    unittest.main()
