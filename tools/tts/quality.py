"""Is this take good enough? Pure text and number logic, no audio libraries (the measuring is in tools/maya/listen.py).

A take is transcribed by Whisper and compared with what the voice was asked to say. Whisper picks its own spelling,
so both sides are first reduced to a phonetic form: digits become words, and spellings that sound the same become one.
Differences that change the sound of a word (आया/आई, दाल/डाल) stay.
"""
from __future__ import annotations

import math
import re
import unicodedata

from .text import LETTERS, to_speech

DEV = "\u0900-\u0963\u0971-\u097f"
VOWEL = "अआइईउऊऋएऐओऔऑािीुूृेैोौॉ"
WHOLE = {"यह": "ये", "वह": "वो", "छह": "छे", "छः": "छे", "छ": "छे", "छै": "छे", "ना": "न", "वा": "वाह", "सो": "सौ", "बारा": "बारह"}
SPELL = (("टिकेट", "टिकट"), ("होटेल", "होटल"), ("बोटल", "बोतल"), ("ीजिए", "ीजे"), ("ीजिये", "ीजे"), ("तयार", "तैयार"),
         ("नमबर", "नंबर"), ("नम्बर", "नंबर"), ("आखिरी", "आखरी"), ("वैवस्था", "व्यवस्था"), ("त्यौहार", "त्योहार"),
         ("तियोहार", "त्योहार"), ("प्लाटफ", "प्लेटफ"), ("ाएए", "ाइए"), ("ख्ष", "क्ष"), ("ण", "न"))

MAX_CER = 0.06          # one letter in about 17; more means a wrong, missing or extra word. One letter is always allowed:
                        # that is Whisper's spelling, and `score` still prefers the take without it
PACE = (3.2, 6.5)       # syllables per second allowed for a full line, pauses included
BEST_PACE = 5.2
CUT_OFF = -20           # dB against the loud parts: a take that still sounds like this in its last 20 ms was cut
SHORT_LETTERS = 9
SHORT_CER = 0.4         # a short word that Whisper picks from similar words must still sound close to it


def phonetic(text: str) -> str:
    t = re.sub(r"(?<!\d)(\d)(\d{3})(?!\d)", r"\1,\2", text)         # 1080 is an amount here, not a digit string
    t = to_speech(t, {})[0]
    t = re.sub(r"(?<![A-Za-z])([A-Za-z])(?![A-Za-z])", lambda m: LETTERS[m.group(1).upper()], t)
    t = unicodedata.normalize("NFD", t).replace("\u093c", "")       # nukta: ज़/ज, फ़/फ (ड़ too)
    t = t.replace("ँ", "ं").replace("\u200d", "").replace("\u200c", "").replace("-", "")
    t = " ".join(WHOLE.get(w, w) for w in re.findall(rf"[{DEV}]+|[A-Za-z]+", t))
    t = re.sub(r"रुप(?:ये|येए|एए|ेए|ए|य|या|े|ै)(?= |$)", "रुपये", t)
    for a, b in SPELL:
        t = t.replace(a, b)
    t = t.replace("ष", "श").replace("ृ", "्रि").replace("ऋ", "रि").replace("ऑ", "आ").replace("ॉ", "ा")
    t = re.sub(r"[नमणङञ]्(?=[क-मलवशस])", "ं", t)                    # हिन्दी = हिंदी
    t = t.replace("्", "")                                           # कार्यक्रम / कारयकरम: Whisper guesses at clusters
    t = re.sub(r"कार(?:य|े|ि)कर[मु]म?", "कारयकरम", t)
    t = re.sub(rf"(?<=[{VOWEL}])य(?=[ेी])", "", t)                   # चाहिये -> चाहिे, folded on the next line
    t = re.sub(r"(?<=[ािीुूेोअआइईउऊएओ])े", "ए", t)                  # दिखाईये = दिखाइए
    t = re.sub(r"(?<=[क-ह])ये(?= |$)", "ए", t)                       # गये = गए
    t = re.sub(r"[ईि](?=ए)|ी(?=ए)", lambda m: "इ" if m.group(0) == "ई" else "ि", t)
    t = t.replace("ः", "").replace("टठ", "ठ").replace("ि", "ी").replace("ु", "ू").replace("ई", "इ")  # Whisper guesses at length
    return re.sub(rf"[^{DEV}A-Za-z]", "", t)


def distance(a: str, b: str) -> float:
    """Letters to change, add or drop. A nasal dot counts a third: Whisper drops and adds it freely (कहाँ/कहा, है/हैं)."""
    cost = lambda c: 0.34 if c == "ं" else 1.0  # noqa: E731
    d = [0.0]
    for y in b:
        d.append(d[-1] + cost(y))
    for x in a:
        prev, d[0] = d[0], d[0] + cost(x)
        for j, y in enumerate(b, 1):
            prev, d[j] = d[j], min(d[j] + cost(x), d[j - 1] + cost(y), prev + (x != y))
    return d[-1]


ENDINGS = set("ाीेआइए")   # after phonetic(): -aa, -ii, -e, the letters that carry gender and number


def slips(expected: str, heard: str) -> list[str]:
    """Mistakes that a low letter error rate hides in a long line: a whole word left out, extra words, or a word with
    another gender/number ending (सकता/सकती)."""
    words = [w for w in (phonetic(w) for w in expected.split()) if w]
    a, b = [(c, i) for i, w in enumerate(words) for c in w], phonetic(heard)
    n, m = len(a), len(b)
    d = [[0.0] * (m + 1) for _ in range(n + 1)]
    for i in range(n + 1):
        for j in range(m + 1):
            if i and j:
                d[i][j] = min(d[i - 1][j - 1] + 1.5 * (a[i - 1][0] != b[j - 1]), d[i - 1][j] + 1, d[i][j - 1] + 1)
            else:
                d[i][j] = i + j
    same, swapped = [0] * len(words), [[] for _ in words]
    i, j = n, m
    while i or j:
        if i and j and d[i][j] == d[i - 1][j - 1] + 1.5 * (a[i - 1][0] != b[j - 1]):
            w = a[i - 1][1]
            if a[i - 1][0] == b[j - 1]:
                same[w] += 1
            else:
                last = i == n or a[i][1] != w
                swapped[w].append((last, a[i - 1][0], b[j - 1]))
            i, j = i - 1, j - 1
        elif i and d[i][j] == d[i - 1][j] + 1:
            i -= 1
        else:
            j -= 1
    out = []
    for w, ok, sw in zip(words, same, swapped):
        if len(w.replace("ं", "")) >= 2 and not ok and not sw:
            out.append(f"“{w}” is missing")
        elif ok == len(w) - 1 and len(w) >= 2 and sw and sw[0][0] and {sw[0][1], sw[0][2]} <= ENDINGS:
            out.append(f"“{w}” has another ending ({sw[0][2]})")
    extra = sum(c != "ं" for c in b) - sum(c != "ं" for c, _ in a)
    return out + (["extra words"] if extra >= 3 else [])


def cer(expected: str, heard: str) -> float:
    a = phonetic(expected)
    return distance(a, phonetic(heard)) / max(len(a), 1)


def syllables(text: str) -> int:
    """Vowels plus consonants that keep their inherent vowel (dropped at the end of a word, as in speech)."""
    n = 0
    for w in re.findall(r"[\u0900-\u097f]+", text):
        w = unicodedata.normalize("NFD", w).replace("\u093c", "")
        k = 0
        for i, c in enumerate(w):
            nxt = w[i + 1] if i + 1 < len(w) else ""
            if "\u0905" <= c <= "\u0914":
                k += 1
            elif "\u0915" <= c <= "\u0939" and nxt != "्" and not (nxt == "" and k):
                k += 1
        n += max(k, 1)
    return n


def is_short(text: str) -> bool:
    """One or two small words. Whisper needs context, so these get a second kind of check."""
    return len(phonetic(text)) <= SHORT_LETTERS


def pace(text: str, m: dict) -> float:
    return syllables(text) / max(m["speech"], 0.05)


def judge(text: str, m: dict, usual_f0: float | None = None) -> list[str]:
    """Reasons this take must not be used; an empty list means it passes.

    m: seconds, speech (first to last sound), longest_pause, clipped, stop, f0, f0_range (semitones), noise (dB below
    the speech), asr, and rank: for short words, the place of the right word when Whisper has to choose between it
    and similar words of the course (1 = chosen).
    """
    if m["speech"] <= 0.08:
        return ["silent"]
    why = []
    wrong = cer(text, m["asr"])
    allowed = max(MAX_CER, 1.01 / max(len(phonetic(text)), SHORT_LETTERS + 1))
    if wrong > allowed and not (is_short(text) and m.get("rank") == 1 and wrong <= SHORT_CER):
        why.append(f"words differ ({wrong:.0%}): heard “{m['asr']}”")
    elif not is_short(text):
        why += [f"{x}: heard “{m['asr']}”" for x in slips(text, m["asr"])]
    if m.get("end", -99) > CUT_OFF:
        why.append(f"cut off at the end (still {m['end']:.0f} dB)")
    if m["stop"] != "end":
        why.append("did not stop by itself")
    if m["clipped"] > 3:
        why.append(f"clipped ({m['clipped']} samples)")
    if m["longest_pause"] > 0.9 and "…" not in text:   # "…" is a blank to fill in: a pause belongs there
        why.append(f"long pause inside ({m['longest_pause']:.2f} s)")
    if m["noise"] > -25:
        why.append(f"noise ({m['noise']:.0f} dB)")
    p, n = pace(text, m), syllables(text)
    if n >= 5 and p > PACE[1]:
        why.append(f"too fast ({p:.1f} syllables/s)")
    if n >= 5 and p < PACE[0] or n < 5 and m["speech"] > 0.45 * n + 0.6:
        why.append(f"too slow ({p:.1f} syllables/s)")
    if usual_f0 and m["f0"] and abs(12 * math.log2(m["f0"] / usual_f0)) > 7:
        why.append(f"pitch {m['f0']:.0f} Hz is far from this voice's usual {usual_f0:.0f} Hz")
    return why


def score(text: str, m: dict, usual_f0: float | None = None) -> float:
    """Higher is better. Passing takes always beat failing ones; then right words, natural pace and lively pitch."""
    s = -10.0 * len(judge(text, m, usual_f0))
    wrong = cer(text, m["asr"])
    s -= (6 if is_short(text) else 20) * min(wrong, 0.4)
    if is_short(text) and m.get("probs"):
        s += 2 * sum(m["probs"]) / len(m["probs"])      # how sure Whisper is of the word itself
    if syllables(text) >= 5:
        s -= 1.2 * max(0.0, abs(pace(text, m) - BEST_PACE) - 0.4)
        s -= 0.25 * max(0.0, 6.0 - m["f0_range"]) + 0.1 * max(0.0, m["f0_range"] - 16)
    s -= 2 * max(0.0, m["longest_pause"] - 0.5)
    if usual_f0 and m["f0"]:
        s -= 0.15 * max(0.0, abs(12 * math.log2(m["f0"] / usual_f0)) - 2)
    return s
