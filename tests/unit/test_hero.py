"""Home hero entry in course.json (docs/redesign-plan.md 4.1, plan step 20, concept A).

The hero is the first line of the first scene of the first built day. build_web.py reads it from content/lessons at
build time, so it can never drift from the lesson: these tests build the preview into a scratch folder and compare the
built entry with content/lessons/d01.json and media/manifest.json.
"""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import build_web  # noqa: E402

D01 = json.loads((ROOT / "content/lessons/d01.json").read_text(encoding="utf-8"))
MANIFEST = json.loads((ROOT / "media/manifest.json").read_text(encoding="utf-8"))


def compact(obj) -> bytes:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


class BuiltHero(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        out = Path(cls.tmp.name) / "dist"
        run = subprocess.run([sys.executable, str(ROOT / "tools/build_web.py"), "--only", "all", "--out", str(out)],
                             capture_output=True, text=True)
        if run.returncode:
            raise AssertionError(f"build failed: {run.stderr}")
        cls.course = json.loads((out / "data/course.json").read_text(encoding="utf-8"))

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_hero_is_the_first_line_of_day_1_scene_1(self):
        hero = self.course["hero"]
        scene, line = D01["scenes"][0], D01["scenes"][0]["lines"][0]
        self.assertEqual(hero["day"], "d01")
        self.assertEqual(hero["scene"], scene["id"])
        self.assertEqual(self.course["days"][0]["scenes"][0]["id"], hero["scene"])
        self.assertEqual((hero["hi"], hero["roman"], hero["en"]), (line["hi"], line["roman"], line["en"]))
        self.assertEqual(hero.get("f"), {k: line["f"][k] for k in ("hi", "roman")} if line.get("f") else None)

    def test_speaker_role_voice_and_audio_per_variant(self):
        hero = self.course["hero"]
        line = D01["scenes"][0]["lines"][0]
        role = D01["roles"][line["role"]]
        self.assertEqual(hero["role"], line["role"])
        self.assertEqual((hero["role_en"], hero["role_hi"]), (role["en"], role["hi"]))
        self.assertEqual(hero["learner"], bool(role.get("learner")))
        self.assertEqual(hero["voice"], {v: MANIFEST["voices"][slot]["label"] for v, slot in role["voice"].items()})
        variants = MANIFEST["lessons"]["d01"]["scenes"][D01["scenes"][0]["id"]]["variants"]
        self.assertEqual(hero["audio"], {v: a["audio"] for v, a in variants.items()})
        self.assertEqual(set(hero["audio"]), {"m", "f"})

    def test_cast_position_matches_the_app_order(self):
        # util.js roleColors / roleMarks: the learner first, then the other roles in file order
        roles = list(D01["roles"])
        learner = next(r for r in roles if D01["roles"][r].get("learner"))
        order = [learner] + [r for r in roles if r != learner]
        self.assertEqual(self.course["hero"]["cast"], order.index(self.course["hero"]["role"]))

    def test_under_one_kilobyte(self):
        self.assertLess(len(compact(self.course["hero"])), 1024)


class HeroEntry(unittest.TestCase):
    def lesson(self, **line):
        base = {"role": "guest", "hi": "नमस्ते", "roman": "Namaste", "en": "Hello"}
        return {"id": "d09", "roles": {
            "host": {"hi": "मेज़बान", "en": "Host", "voice": {"m": "male_2", "f": "male_2"}},
            "guest": {"hi": "मेहमान", "en": "Guest", "learner": True, "voice": {"m": "male_1", "f": "female_1"}}},
            "scenes": [{"id": "d09s1", "lines": [{**base, **line}, {"role": "host", "hi": "जी", "roman": "Ji", "en": "Yes"}]}]}

    AUDIO = {"variants": {"m": {"audio": "scenes/a-m.mp3"}, "f": {"audio": "scenes/a-f.mp3"}}}
    VOICES = {"male_1": {"label": "Aman"}, "male_2": {"label": "Rohit"}, "female_1": {"label": "Rani"}}

    def test_feminine_variant_is_carried_without_extra_keys(self):
        hero = build_web.hero_entry(self.lesson(f={"hi": "आई हूँ", "roman": "aaee hoon", "tts": "x"}), self.AUDIO, self.VOICES)
        self.assertEqual(hero["f"], {"hi": "आई हूँ", "roman": "aaee hoon"})
        self.assertEqual(hero["voice"], {"m": "Aman", "f": "Rani"})

    def test_learner_is_first_in_cast_order_even_when_listed_second(self):
        hero = build_web.hero_entry(self.lesson(), self.AUDIO, self.VOICES)
        self.assertEqual((hero["cast"], hero["learner"]), (0, True))
        other = self.lesson(role="host")
        self.assertEqual(build_web.hero_entry(other, self.AUDIO, self.VOICES)["cast"], 1)

    def test_no_feminine_key_when_the_line_has_none(self):
        self.assertNotIn("f", build_web.hero_entry(self.lesson(), self.AUDIO, self.VOICES))


if __name__ == "__main__":
    unittest.main()
