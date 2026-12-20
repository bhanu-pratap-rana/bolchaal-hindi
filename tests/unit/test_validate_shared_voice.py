import contextlib
import io
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import validate_content as vc  # noqa: E402

VOICES = {
    "male_1": {"label": "A", "gender": "m"},
    "male_2": {"label": "C", "gender": "m"},
    "female_1": {"label": "B", "gender": "f"},
}


def lesson(status, second_slot):
    roles = {
        "x": {"learner": True, "grammar": "learner", "voice": {"m": "male_1", "f": "female_1"}},
        "y": {"grammar": "m", "voice": {"m": second_slot, "f": second_slot}},
    }
    line = {"hi": "नमस्ते", "roman": "namaste", "en": "hello"}
    return {
        "id": "dtest", "status": status, "roles": roles, "vocab": [],
        "scenes": [{"id": "dtests1", "lines": [dict(line, role="x"), dict(line, role="y")]}],
    }


def run(status, second_slot):
    out = io.StringIO()
    with mock.patch.object(vc, "load", return_value=(VOICES, [lesson(status, second_slot)])), \
            mock.patch.object(sys, "argv", ["validate_content.py"]), \
            contextlib.redirect_stdout(out):
        vc.main()
    return out.getvalue()


class SharedVoice(unittest.TestCase):
    def test_review_lesson_only_warns(self):
        out = run("review", "male_1")  # y shares male_1 with x (variant m)
        self.assertIn("WARN  dtests1 (m): roles", out)
        self.assertNotIn("ERROR dtests1", out)

    def test_published_lesson_errors(self):
        out = run("published", "male_1")
        self.assertIn("ERROR dtests1 (m): roles", out)
        self.assertIn("share voice A", out)

    def test_published_without_sharing_has_no_voice_error(self):
        out = run("published", "male_2")
        self.assertNotIn("share voice", out)


if __name__ == "__main__":
    unittest.main()
