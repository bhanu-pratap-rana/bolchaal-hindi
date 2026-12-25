import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
from tts.quality import cer, is_short, judge, phonetic, score, syllables  # noqa: E402

GOOD = {"seconds": 2.2, "speech": 2.0, "longest_pause": 0.1, "clipped": 0, "stop": "end", "f0": 200, "f0_range": 9.0,
        "asr": "आप कैसे हैं और कहाँ जा रहे हैं", "rank": None, "noise": -50}
TEXT = "आप कैसे हैं और कहाँ जा रहे हैं?"


class Phonetic(unittest.TestCase):
    def test_spellings_that_sound_the_same_are_equal(self):
        for a, b in (("यह होटल", "ये होटेल"), ("कीजिए", "कीजिये"), ("आइए", "आईए"), ("रुपये", "रुपए"), ("हिन्दी", "हिंदी"),
                     ("हाँ", "हां"), ("ज़रूर", "जरूर"), ("विशेष", "विशेश"), ("टिकट", "टिकेट"), ("वह", "वो"),
                     ("वाई-फ़ाई", "वाईफाई"), ("गए", "गये"), ("चाहिए।", "चाहिये"),
                     ("वाह! यह कार्यक्रम", "वा, ये कारेकरम"), ("कार्यक्रम", "कारिकरम"), ("धन्यवाद", "धनयवाद"), ("आपत्ति", "आपत्ती"), ("लीजिए", "लीजे"),
                     ("साधारण", "साधारन"), ("तैयार", "तयार"), ("नंबर", "नमबर"), ("दो सौ", "दो सो"), ("निःशुल्क", "निशुल्क"), ("प्रतीक्षा", "प्रतिक्षा"),
                     ("अट्ठाईस", "अठाइस"), ("बारह", "बारा")):
            self.assertEqual(phonetic(a), phonetic(b), (a, b))

    def test_numbers_are_compared_as_words(self):
        self.assertEqual(phonetic("एक हज़ार अस्सी रुपये"), phonetic("₹1,080"))
        self.assertEqual(phonetic("एक हज़ार अस्सी रुपये"), phonetic("1080 रुपए"))
        self.assertEqual(phonetic("पंद्रह सौ"), phonetic("1500"))
        self.assertEqual(phonetic("साढ़े छह बजे"), phonetic("6:30 बजे"))
        self.assertEqual(phonetic("छः"), phonetic("छह"))

    def test_letters_read_out_are_compared_as_words(self):
        self.assertEqual(phonetic("जी"), phonetic("G."))
        self.assertEqual(phonetic("यू पी आई"), phonetic("UPI"))

    def test_different_words_stay_different(self):
        for a, b in (("घर", "फल"), ("आया", "आई"), ("सकता", "सकती"), ("दाल", "डाल"), ("तीन", "दिन"), ("नहीं", "यहीं")):
            self.assertNotEqual(phonetic(a), phonetic(b), (a, b))

    def test_error_rate(self):
        self.assertEqual(cer("आप कैसे हैं", "आप कैसे हैं?"), 0)
        self.assertGreater(cer("आप कैसे हैं", "आप हैं"), 0.3)
        self.assertEqual(cer("जी", ""), 1)


class Syllables(unittest.TestCase):
    def test_counts(self):
        for w, n in (("घर", 1), ("पानी", 2), ("नमस्ते", 3), ("टिकट", 2), ("जी", 1), ("हैं", 1)):
            self.assertEqual(syllables(w), n, w)


class Gate(unittest.TestCase):
    def test_a_good_take_passes(self):
        self.assertEqual(judge(TEXT, GOOD), [])

    def test_each_defect_is_named(self):
        for change, word in (({"asr": "आप कैसे हैं"}, "words"), ({"stop": "cap"}, "stop"), ({"clipped": 9}, "clip"),
                             ({"longest_pause": 1.3}, "pause"), ({"speech": 0.9}, "fast"), ({"speech": 5.0}, "slow"),
                             ({"noise": -15}, "noise"), ({"speech": 0}, "silent")):
            why = judge(TEXT, {**GOOD, **change})
            self.assertTrue(any(word in w for w in why), (change, why))

    def test_one_letter_is_spelling_two_are_not(self):
        t = "आपके होटल का नाम क्या है?"
        self.assertEqual(judge(t, {**GOOD, "asr": "आपके होटल का नाम क्या हे"}), [])
        self.assertTrue(judge(t, {**GOOD, "asr": "आपके होटल का काम क्यों है"}))

    def test_a_lost_word_or_wrong_ending_fails_even_in_a_long_line(self):
        t = "मैं कल नहीं आ सकता हूँ क्योंकि मुझे दिल्ली जाना है और वहाँ बहुत सारा ज़रूरी काम है"
        m = {**GOOD, "speech": 5.0}
        self.assertEqual(judge(t, {**m, "asr": t}), [])
        for asr, word in ((t.replace("नहीं ", ""), "missing"), (t.replace("सकता", "सकती"), "ending"),
                          (t.replace("और ", "और यहाँ "), "extra")):
            self.assertTrue(any(word in w for w in judge(t, {**m, "asr": asr})), asr)
        self.assertEqual(cer("कृपया टैग दिखाइए", "कृपया टैग दिखाईये"), 0)

    def test_a_take_cut_off_while_sounding_fails(self):
        self.assertTrue(any("cut off" in w for w in judge(TEXT, {**GOOD, "end": -9.0})))
        self.assertEqual(judge(TEXT, {**GOOD, "end": -45.0}), [])

    def test_a_nasal_mark_alone_is_not_a_wrong_word(self):
        t = "क्षमा कीजिए, इमिग्रेशन काउंटर कहाँ है?"
        self.assertEqual(judge(t, {**GOOD, "speech": 2.4, "asr": "क्षमा कीजिए, इमिग्रेशन काउंटर कहा हैं?"}), [])
        self.assertGreater(cer("कहाँ", "कहा"), 0)

    def test_a_voice_far_from_its_usual_pitch_fails(self):
        self.assertEqual(judge(TEXT, GOOD, usual_f0=190), [])
        self.assertTrue(any("pitch" in w for w in judge(TEXT, GOOD, usual_f0=100)))

    def test_a_short_word_may_pass_by_closed_set_choice(self):
        self.assertTrue(is_short("घर"))
        self.assertFalse(is_short(TEXT))
        word = {**GOOD, "seconds": 0.6, "speech": 0.4, "asr": "नगद", "f0_range": 2}
        self.assertTrue(judge("नकद", {**word, "rank": 5}))
        self.assertEqual(judge("नकद", {**word, "rank": 1}), [])
        self.assertTrue(judge("नकद", {**word, "asr": "गासल का", "rank": 1}), "chosen, but it sounds like something else")
        self.assertTrue(judge(TEXT, {**GOOD, "asr": "कुछ और", "rank": 1}), "long lines cannot use the short-word check")

    def test_the_better_take_scores_higher(self):
        self.assertGreater(score(TEXT, GOOD), score(TEXT, {**GOOD, "asr": "आप कैसे है"}))
        self.assertGreater(score(TEXT, GOOD), score(TEXT, {**GOOD, "speech": 1.45}))       # rushed
        self.assertGreater(score(TEXT, GOOD), score(TEXT, {**GOOD, "f0_range": 2.0}))      # flat
        self.assertGreater(score(TEXT, {**GOOD, "f0_range": 3}), score(TEXT, {**GOOD, "stop": "cap"}))


if __name__ == "__main__":
    unittest.main()
