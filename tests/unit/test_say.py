import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
from home_lines import say  # noqa: E402

ROLES = {"me": {"learner": True}, "driver": {}}


class Say(unittest.TestCase):
    def one(self, *lines):
        return say({"roles": ROLES}, {"lines": list(lines)})

    def test_takes_the_learners_question_not_the_greeting(self):
        out = self.one({"role": "driver", "hi": "आप कहाँ जाएँगे जी?", "roman": "Aap kahaan jaaenge jee?"},
                       {"role": "me", "hi": "नमस्ते! क्या आप मीटर से चलेंगे?", "roman": "Namaste! Kyaa aap meter se chalenge?"})
        self.assertEqual(out, {"hi": "क्या आप मीटर से चलेंगे?", "roman": "Kyaa aap meter se chalenge?"})

    def test_keeps_the_woman_learners_form(self):
        out = self.one({"role": "me", "hi": "क्या मैं कार्ड दे सकता हूँ?", "roman": "Kyaa main card de saktaa hoon?",
                        "f": {"hi": "क्या मैं कार्ड दे सकती हूँ?", "roman": "Kyaa main card de saktee hoon?"}})
        self.assertEqual(out["f"]["roman"], "Kyaa main card de saktee hoon?")

    def test_whole_line_when_the_sentences_do_not_match(self):
        out = self.one({"role": "me", "hi": "जी हाँ। मुझे जाना है।", "roman": "Jee haan, mujhe jaanaa hai."})
        self.assertEqual(out["hi"], "जी हाँ। मुझे जाना है।")

    def test_nothing_when_the_learner_only_says_yes(self):
        self.assertEqual(self.one({"role": "me", "hi": "जी।", "roman": "Jee."}), {})


if __name__ == "__main__":
    unittest.main()
