"""Motion budget (docs/redesign-plan.md section 7, plan step 18), checked statically on the shipped source.

- Every transition or animation in app.css is opt-in: inside @media (prefers-reduced-motion: no-preference).
  The only exception is the reduced-motion backstop, which sets them to none.
- Transitions move transform and opacity only, and each ends within the 240 ms handoff.
- The only keyframe animation is the existing recording-dot pulse.
- No script animation: no element.animate() anywhere in web/src/js.
"""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CSS = ROOT / "web" / "src" / "css" / "app.css"
JS = ROOT / "web" / "src" / "js"
OPT_IN = "prefers-reduced-motion:no-preference"
REDUCE = "prefers-reduced-motion:reduce"


def rules(css: str):
    """(enclosing preludes, declaration text) for every innermost block"""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    stack, buf, out = [], "", []
    for ch in css:
        if ch == "{":
            stack.append(re.sub(r"\s+", "", buf))
            buf = ""
        elif ch == "}":
            if buf.strip():
                out.append((tuple(stack), buf))
            stack.pop()
            buf = ""
        else:
            buf += ch
    return out


def declarations(text: str):
    for d in text.split(";"):
        if ":" in d:
            prop, value = d.split(":", 1)
            yield prop.strip().lower(), value.strip()


def split_top(value: str):
    parts, depth, cur = [], 0, ""
    for ch in value:
        depth += ch == "("
        depth -= ch == ")"
        if ch == "," and not depth:
            parts.append(cur.strip())
            cur = ""
        else:
            cur += ch
    return parts + [cur.strip()]


def ms(token: str) -> float:
    return float(token[:-2]) if token.endswith("ms") else float(token[:-1]) * 1000


def motion_decls(css: str):
    for stack, body in rules(css):
        for prop, value in declarations(body):
            if prop.startswith(("transition", "animation")):
                yield stack, prop, value


class MotionBudget(unittest.TestCase):
    def setUp(self):
        self.css = CSS.read_text(encoding="utf-8")

    def test_every_transition_and_animation_is_opt_in(self):
        for stack, prop, value in motion_decls(self.css):
            off = re.sub(r"\s*!important$", "", value).strip() == "none"
            if off:
                self.assertTrue(any(REDUCE in s for s in stack), f"{stack} {prop}:{value} turns motion off outside the reduce block")
                continue
            self.assertTrue(any(OPT_IN in s for s in stack), f"{' > '.join(stack)} {{{prop}:{value}}} is not inside the {OPT_IN} block")

    def test_transitions_move_transform_and_opacity_within_240ms(self):
        found = 0
        for stack, prop, value in motion_decls(self.css):
            if prop != "transition" or value.startswith("none"):
                self.assertNotIn(prop, ("transition-property", "transition-duration", "transition-delay"), "use the transition shorthand")
                continue
            for item in split_top(value):
                tokens = item.split()
                times = [ms(t) for t in tokens if re.fullmatch(r"\d*\.?\d+m?s", t)]
                self.assertIn(tokens[0], ("transform", "opacity"), f"{' > '.join(stack)}: transition of {tokens[0]}")
                self.assertTrue(times, f"{item}: no duration")
                self.assertLessEqual(sum(times[:2]), 240, f"{' > '.join(stack)}: {item} ends after 240 ms")
                found += 1
        self.assertGreaterEqual(found, 8, "the rekha handoff transitions are missing")

    def test_only_the_recording_pulse_is_a_keyframe_animation(self):
        names = {m for m in re.findall(r"@keyframes\s+([\w-]+)", self.css)}
        self.assertEqual(names, {"pulse"})
        for stack, prop, value in motion_decls(self.css):
            if prop.startswith("animation") and not value.startswith("none"):
                self.assertTrue(any(s.startswith(".rec-dot") for s in stack), f"{stack} {prop}:{value}")

    def test_no_script_animation(self):
        for f in JS.glob("*.js"):
            self.assertNotRegex(f.read_text(encoding="utf-8"), r"\.animate\s*\(", f"{f.name} uses element.animate()")

    def test_guard_catches_a_stray_transition(self):
        bad = self.css + "\n.x{transition:background-color .2s}"
        stray = [p for s, p, v in motion_decls(bad) if not any(OPT_IN in x for x in s) and not v.startswith("none")]
        self.assertTrue(stray)


if __name__ == "__main__":
    unittest.main()
