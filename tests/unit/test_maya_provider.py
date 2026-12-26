import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
from tts import get_provider_class  # noqa: E402
from tts.maya_tts import LISTENER, MayaProvider, choices_for  # noqa: E402

SPEC = {"provider": "maya", "voice": "Ishwari", "label": "Ishwari", "gender": "f", "f0": 200}
OK = {"seconds": 1.5, "speech": 1.3, "longest_pause": 0.0, "clipped": 0, "f0": 200, "f0_range": 9.0, "noise": -50,
      "asr": "मुझे स्टेशन जाना है", "rank": None, "words": [], "probs": []}
BAD = {**OK, "asr": "कुछ और ही बात"}


class FakeRuns:
    """Stands in for the two model processes: writes the files they would write."""
    def __init__(self, results):
        self.results, self.made, self.calls = results, [], []

    def __call__(self, script, job):
        self.calls.append(script)
        for k in job["takes"]:
            p = Path(k["wav"])
            n = int(p.stem)
            if script == "generate.py":
                if not p.exists():
                    p.parent.mkdir(parents=True, exist_ok=True)
                    p.write_bytes(b"x")
                    p.with_suffix(".stop").write_text("end")
                    self.made.append((k["text"], n, k["seed"]))
            else:
                p.with_suffix(".json").write_text(json.dumps({**self.results(k["text"], n), "version": job["version"]}, ensure_ascii=False))


class Rounds(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)

    def provider(self, results):
        p = MayaProvider(cache=Path(self.dir.name))
        p.run = FakeRuns(results)
        return p

    def test_registered_and_importable_without_the_model(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertIs(get_provider_class("maya"), MayaProvider)
            MayaProvider(cache=Path(self.dir.name))

    def test_two_takes_when_the_first_round_passes(self):
        p = self.provider(lambda t, n: OK)
        p.prepare([("मुझे स्टेशन जाना है", SPEC)], [])
        self.assertEqual(len(p.run.made), 2)
        wav, m, why = p.best("मुझे स्टेशन जाना है", SPEC)
        self.assertEqual(why, [])
        self.assertTrue(wav.exists())

    def test_only_failing_lines_are_retried_with_new_seeds(self):
        p = self.provider(lambda t, n: BAD if "स्टेशन" in t and n < 3 else {**OK, "asr": t})
        p.prepare([("मुझे स्टेशन जाना है", SPEC), ("आप कैसे हैं जी", SPEC)], [])
        a = [m for m in p.run.made if "स्टेशन" in m[0]]
        self.assertEqual(len(a), 4)
        self.assertEqual(len({s for *_, s in a}), 4)
        self.assertEqual(len(p.run.made) - len(a), 2)
        self.assertEqual(p.best("मुझे स्टेशन जाना है", SPEC)[0].stem, "3")

    def test_gives_up_keeps_the_best_and_says_why(self):
        p = self.provider(lambda t, n: BAD if n != 1 else {**OK, "asr": "मुझे स्टेशन जाना था"})
        p.prepare([("मुझे स्टेशन जाना है", SPEC)], [])
        wav, _, why = p.best("मुझे स्टेशन जाना है", SPEC)
        self.assertEqual(wav.stem, "1")
        self.assertTrue(why)
        self.assertEqual(len(p.run.made), p.max_takes)

    def test_a_second_run_does_nothing(self):
        self.provider(lambda t, n: OK).prepare([("मुझे स्टेशन जाना है", SPEC)], [])
        again = self.provider(lambda t, n: OK)
        again.prepare([("मुझे स्टेशन जाना है", SPEC)], [])
        self.assertEqual(again.run.calls, [])

    def test_old_measurements_are_redone_but_takes_are_kept(self):
        first = self.provider(lambda t, n: OK)
        first.prepare([("मुझे स्टेशन जाना है", SPEC)], [])
        for f in Path(self.dir.name).glob("*/*.json"):
            f.write_text(json.dumps({**OK, "version": LISTENER - 1}))
        again = self.provider(lambda t, n: OK)
        again.prepare([("मुझे स्टेशन जाना है", SPEC)], [])
        self.assertEqual(again.run.made, [])
        self.assertEqual(again.best("मुझे स्टेशन जाना है", SPEC)[2], [])

    def test_missing_paths_are_explained(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(RuntimeError, "MAYA_CODE"):
                MayaProvider(cache=Path(self.dir.name)).prepare([("घर", SPEC)], [])


class Choices(unittest.TestCase):
    def test_nearest_words_first_and_never_a_homophone(self):
        c = choices_for("घर", ["घर।", "डर", "घड़ी", "अंतरराष्ट्रीय", "कर", "घर"], limit=3)
        self.assertNotIn("घर।", c)
        self.assertNotIn("घर", c)
        self.assertEqual(len(c), 3)
        self.assertNotIn("अंतरराष्ट्रीय", c)


if __name__ == "__main__":
    unittest.main()
