"""tools/docx_import.py: DOCX wording wins, reviewed fields survive, nothing is lost."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import docx_diff as dd  # noqa: E402
import docx_import as di  # noqa: E402


def sit(title, turns):
    s = dd.Sit(1, title)
    s.turns = turns
    return s


def day(hi, en):
    d = dd.Day()
    d.num, d.hi, d.en = 1, hi, en
    return d


LESSON = {"id": "d01", "roles": {"t": {"hi": "यात्री"}, "o": {"hi": "अधिकारी"}}, "scenes": [
    {"id": "d01s1", "title_hi": "पासपोर्ट की जाँच", "title_en": "Passport", "situation": "You wait.", "lines": [
        {"role": "o", "hi": "आप कब आए?", "roman": "Aap kab aae?", "en": "When did you arrive?", "f": {"hi": "आप कब आईं?", "roman": "Aap kab aaeen?"}},
        {"role": "t", "hi": "मैं आज सुबह दिल्ली आया।", "roman": "Main aaj subah Dillee aayaa.", "en": "I came this morning."}]},
    {"id": "d01s2", "title_hi": "पुराना दृश्य", "title_en": "Old", "situation": "Old.", "lines": [
        {"role": "t", "hi": "बिल्कुल अलग बात", "roman": "x", "en": "x"}]}]}


class ImportTest(unittest.TestCase):
    def setUp(self):
        hi = [sit("पासपोर्ट की जाँच", [("अधिकारी", "आप कब आए?"), ("यात्री", "मैं कल रात मुंबई पहुँचा।")]), sit("टिकट लेना", [("ग्राहक", "एक टिकट दीजिए।")])]
        en = [sit("Passport check", [("Officer", "when did u come"), ("Traveller", "I reached Mumbai last night.")]), sit("Buying a ticket", [("Customer", "One ticket, please.")])]
        self.day = day(hi, en)
        self.new, self.gone, self.notes = di.build(self.day, LESSON)

    def test_unchanged_line_keeps_reviewed_fields(self):
        self.assertEqual(self.new["scenes"][0]["lines"][0], LESSON["scenes"][0]["lines"][0])

    def test_changed_line_takes_docx_text_and_asks_for_roman(self):
        self.assertEqual(self.new["scenes"][0]["lines"][1], {"role": "t", "hi": "मैं कल रात मुंबई पहुँचा।", "roman": "TODO", "en": "I reached Mumbai last night."})

    def test_ids_are_stable_and_new_scenes_get_a_free_number(self):
        self.assertEqual([s["id"] for s in self.new["scenes"]], ["d01s1", "d01s3"])

    def test_dropped_scene_is_handed_back_for_the_archive(self):
        self.assertEqual([s["id"] for s in self.gone], ["d01s2"])

    def test_unknown_speaker_is_reported(self):
        self.assertTrue(any("ग्राहक" in n for n in self.notes))
        self.assertEqual(self.new["scenes"][1]["lines"][0]["role"], "TODO:ग्राहक")

    def test_result_matches_the_docx(self):
        self.assertEqual([d for d in di.differences(self.day, self.new, {}) if "(English)" not in d], [])


if __name__ == "__main__":
    unittest.main()
