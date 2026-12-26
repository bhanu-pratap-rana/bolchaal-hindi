"""Word times: from the words the voice said to the words the learner sees.

The voice says "एक हज़ार अस्सी रुपये" where the learner sees "₹1,080". Alignment gives a time for each spoken word;
this file gives one [start, end] to each whitespace-separated displayed word.
"""
from __future__ import annotations

import re
from difflib import SequenceMatcher

from .text import to_speech

MIN_WORD = 0.06   # shorter would only flash on the screen


def _bare(w: str) -> str:
    return re.sub(r"[^\w\u0900-\u0963\u0971-\u097f]", "", w)


def display_groups(shown: str, spoken: str) -> list[tuple[list[int], list[int]]]:
    """[(displayed word numbers, spoken word numbers)] in order; every word of both sides is in exactly one group."""
    a, b = shown.split(), spoken.split()
    if len(a) == len(b):
        return [([i], [i]) for i in range(len(a))]
    out: list[tuple[list[int], list[int]]] = []
    for op, i1, i2, j1, j2 in SequenceMatcher(None, [_bare(w) or f"\0{i}" for i, w in enumerate(a)],
                                              [_bare(w) for w in b], autojunk=False).get_opcodes():
        if op == "equal":
            out += [([i], [j]) for i, j in zip(range(i1, i2), range(j1, j2))]
            continue
        # A changed stretch: what does each displayed word turn into on its own?
        i, j = i1, j1
        while i < i2:
            if not _bare(a[i]):
                out.append(([i], []))
                i += 1
                continue
            alone = to_speech(a[i])[0].split()
            if i2 - i > 1 and [_bare(x) for x in b[j:j + len(alone)]] == [_bare(x) for x in alone] and j + len(alone) <= j2:
                out.append(([i], list(range(j, j + len(alone)))))
                i, j = i + 1, j + len(alone)
                continue
            break
        if i < i2:
            out.append((list(range(i, i2)), list(range(j, j2))))
        elif j < j2:
            if out:
                out[-1][1].extend(range(j, j2))
            else:
                out.append(([], list(range(j, j2))))
    # spoken words with no displayed word join the group before (or after, at the start)
    merged: list[tuple[list[int], list[int]]] = []
    carry: list[int] = []
    for d, s in out:
        if not d:
            if merged:
                merged[-1][1].extend(s)
            else:
                carry += s
            continue
        merged.append((d, carry + s))
        carry = []
    return merged


def display_times(shown: str, spoken: str, times: list[list[float]], cue: tuple[float, float],
                  digits: int = 3) -> list[list[float]] | None:
    """One [start, end] per displayed word, increasing and inside `cue`. None if it cannot be done."""
    n = len(shown.split())
    if len(times) != len(spoken.split()) or not n or not times:
        return None
    groups = display_groups(shown, spoken)
    out: list[list[float]] = []
    for g, (d, s) in enumerate(groups):
        if s:
            a, b = times[s[0]][0], times[s[-1]][1]
        else:  # a lone dash: the silence between its neighbours
            a = out[-1][1] if out else cue[0]
            after = next((x[0] for _, x in groups[g + 1:] if x), None)
            b = times[after][0] if after is not None else cue[1]
        size = [max(len(_bare(shown.split()[i])), 1) for i in d]  # several words in one group share it by length
        t = a
        for k in size:
            out.append([t, t + (b - a) * k / sum(size)])
            t = out[-1][1]
    # tidy: strictly increasing, inside the cue, never empty
    last = cue[0]
    for i, w in enumerate(out):
        limit = cue[1] - MIN_WORD * (n - 1 - i)
        w[0] = min(max(w[0], last), limit - MIN_WORD)
        w[1] = min(max(w[1], w[0] + MIN_WORD), limit)
        last = w[1]
    out = [[round(a, digits), round(b, digits)] for a, b in out]
    out[0][0], out[-1][1] = max(out[0][0], cue[0]), min(out[-1][1], cue[1])   # rounding must not leave the line
    ok = all(b > a for a, b in out) and all(x[1] <= y[0] for x, y in zip(out, out[1:]))
    return out if ok and out[0][0] >= cue[0] - 1e-6 and out[-1][1] <= cue[1] + 1e-6 else None


def trusted(times: list[list[float]], probs: list[float], seconds: float) -> bool:
    """Believe the alignment only if Whisper finds the words likely and their lengths are possible."""
    if not times or len(times) != len(probs):
        return False
    if any(b < a for a, b in times) or any(x[1] > y[0] + 1e-6 for x, y in zip(times, times[1:])):
        return False
    if times[0][0] < -1e-6 or times[-1][1] > seconds + 0.05:
        return False
    if sum(b - a < 0.04 for a, b in times) > 0.1 * len(times):
        return False
    return sum(probs) / len(probs) >= 0.35
