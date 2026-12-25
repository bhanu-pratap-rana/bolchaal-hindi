"""Motion rules, checked statically on the shipped source.

- Movement that a hand can catch is a spring in js/physics.js, js/line.js, js/touch.js or js/world.js. All of them ask reduced().
- Every CSS transition or animation is opt-in: inside @media (prefers-reduced-motion: no-preference).
  The only exceptions are the reduced-motion backstops, which set them to none.
- Transitions move transform and opacity only, and end within 240 ms.
- Keyframes: pulse (recording, waiting) and the entrances of sheets and pages.
- No script animation: no element.animate() anywhere in web/src/js.
"""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CSS = ROOT / "web" / "src" / "css"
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
        self.css = "\n".join(p.read_text(encoding="utf-8") for p in sorted(CSS.glob("*.css")))

    def test_every_transition_and_animation_is_opt_in(self):
        for stack, prop, value in motion_decls(self.css):
            off = re.sub(r"\s*!important$", "", value).strip() == "none"
            if off:
                self.assertTrue(any(REDUCE in s or OPT_IN in s for s in stack), f"{stack} {prop}:{value} turns motion off outside a motion query")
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
        self.assertGreaterEqual(found, 1, "no transition was parsed")

    def test_keyframes_are_the_known_few_and_animate_transform_and_opacity(self):
        self.assertEqual(set(re.findall(r"@keyframes\s+([\w-]+)", self.css)), {"pulse", "vt-up", "vt-in"})
        for stack, body in rules(self.css):
            if any(s.startswith("@keyframes") for s in stack):
                self.assertLessEqual({p for p, _ in declarations(body)}, {"transform", "opacity"}, stack)

    def test_every_spring_module_asks_for_reduced_motion(self):
        for name in ("physics", "line", "touch", "world"):
            self.assertRegex((JS / f"{name}.js").read_text(encoding="utf-8"), r"reduced\(\)", name)

    def test_no_script_animation(self):
        for f in JS.glob("*.js"):
            self.assertNotRegex(f.read_text(encoding="utf-8"), r"\.animate\s*\(", f"{f.name} uses element.animate()")

    def test_guard_catches_a_stray_transition(self):
        bad = self.css + "\n.x{transition:background-color .2s}"
        stray = [p for s, p, v in motion_decls(bad) if not any(OPT_IN in x for x in s) and not v.startswith("none")]
        self.assertTrue(stray)


if __name__ == "__main__":
    unittest.main()
