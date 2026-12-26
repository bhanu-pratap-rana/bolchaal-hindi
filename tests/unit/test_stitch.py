import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
from stitch import bitrate_for, gap_after  # noqa: E402

try:
    import numpy as np
except ImportError:  # the logic tests run without it; the signal tests need the audio-build environment
    np = None

LONG = "कुछ मंदिरों में पोशाक को लेकर विशेष नियम होते हैं, इसलिए पहले पूछ लेना अच्छा होता है।"


class Gaps(unittest.TestCase):
    def test_range_and_order(self):
        short, normal, question, long_ = (gap_after(t, "क", False) for t in ("जी।", "मुझे स्टेशन जाना है।", "आप कहाँ जा रहे हैं?", LONG))
        for g in (short, normal, question, long_):
            self.assertGreaterEqual(g, 0.35)
            self.assertLessEqual(g, 0.8)
        self.assertLess(short, normal)
        self.assertLess(normal, question)
        self.assertLess(normal, long_)

    def test_deterministic_but_not_all_the_same(self):
        a = [gap_after(f"मुझे {w} जाना है।", "ठीक है", False) for w in ("घर", "बाज़ार", "स्टेशन", "मंदिर", "होटल")]
        self.assertEqual(a, [gap_after(f"मुझे {w} जाना है।", "ठीक है", False) for w in ("घर", "बाज़ार", "स्टेशन", "मंदिर", "होटल")])
        self.assertGreater(len(set(a)), 2)

    def test_same_speaker_going_on_waits_less(self):
        t = "मुझे स्टेशन जाना है।"
        self.assertLess(gap_after(t, "ठीक है", True), gap_after(t, "ठीक है", False))


class Bitrate(unittest.TestCase):
    def test_largest_that_fits(self):
        self.assertEqual(bitrate_for(60), 64)
        self.assertEqual(bitrate_for(160), 56)
        self.assertEqual(bitrate_for(190), 48)
        for s in range(10, 280, 7):
            self.assertLessEqual(s * bitrate_for(s) * 125 + 3000, 1_165_000)

    def test_too_long_is_an_error(self):
        with self.assertRaises(ValueError):
            bitrate_for(600)


@unittest.skipIf(np is None, "needs numpy (audio-build environment)")
class Signal(unittest.TestCase):
    def tone(self, level, seconds=2.0, f=200):
        t = np.arange(int(24000 * seconds)) / 24000
        return (level * np.sin(2 * np.pi * f * t) * (0.6 + 0.4 * np.sin(2 * np.pi * 3 * t))).astype(np.float32)

    def test_loudness_is_equal_and_never_clips(self):
        from stitch import CEILING, level, loudness
        spiky = self.tone(0.05)
        spiky[20000:20040] = 0.99
        out = [level(x) for x in (self.tone(0.02), self.tone(0.9), self.tone(0.3, 0.35), spiky)]
        for x in out:
            self.assertLessEqual(np.abs(x).max(), CEILING + 1e-6)
            self.assertAlmostEqual(loudness(x), loudness(out[0]), delta=0.7)

    def test_a_stray_start_of_the_next_sentence_is_dropped(self):
        from stitch import drop_blip
        speech, quiet = self.tone(0.5, 1.0), np.zeros(int(24000 * 0.3), np.float32)
        blip = np.concatenate([speech, quiet, self.tone(0.1, 0.07)])
        self.assertAlmostEqual(len(drop_blip(blip)) / 24000, 1.27, delta=0.04)
        for whole in (np.concatenate([speech, quiet]),                              # ends in silence
                      np.concatenate([speech, quiet, self.tone(0.3, 0.3)]),         # a real last word
                      np.concatenate([speech, quiet, self.tone(0.1, 0.07), quiet]),  # sound, then silence: part of the line
                      np.concatenate([speech, quiet[:1900], self.tone(0.1, 0.05)]),  # closed lips before a last consonant
                      speech):
            self.assertEqual(len(drop_blip(whole)), len(whole))

    def test_trim_keeps_a_little_air_and_fades_to_zero(self):
        from stitch import trim
        x = np.concatenate([np.zeros(24000), self.tone(0.5, 1.0), np.zeros(24000)]).astype(np.float32)
        y, cut = trim(x)
        self.assertAlmostEqual(len(y) / 24000, 1.0, delta=0.25)
        self.assertAlmostEqual(cut, 1.0, delta=0.1)
        self.assertEqual(y[0], 0)
        self.assertEqual(y[-1], 0)


if __name__ == "__main__":
    unittest.main()
