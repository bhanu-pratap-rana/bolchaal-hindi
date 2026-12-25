"""Joining lines into a scene: natural gaps, equal loudness, clean edges, and the bitrate that fits the size limit.

Gaps and bitrate are plain arithmetic. The signal functions need numpy, scipy and pyloudnorm (audio-build machine only).
"""
from __future__ import annotations

import hashlib

SR = 24000                    # Maya's own rate; nothing is resampled
SCENE_MAX_BYTES = 1_165_000   # tools/budget.json scene_audio_max
BITRATES = (64, 56, 48, 40, 32)   # kbit/s, mono 24 kHz MP3, constant so that seeking to a line is exact
LUFS = -18.0
CEILING = 0.84                # -1.5 dBFS: MP3 decoding can overshoot by about 1 dB
GAP_MIN, GAP_MAX = 0.35, 0.80


def gap_after(text: str, following: str, same_speaker: bool) -> float:
    """Silence after a line, in seconds. The same lines always give the same gap."""
    words = len(text.split())
    if words <= 2:
        g = 0.42
    else:
        g = 0.48 + 0.012 * min(words - 3, 15)     # a long line needs a moment to sink in
    if text.rstrip().endswith("?"):
        g += 0.12                                 # the other person thinks before answering
    if same_speaker:
        g -= 0.08
    h = int(hashlib.sha256(f"{text}|{following}".encode()).hexdigest()[:8], 16) / 0xFFFFFFFF
    return round(min(max(g + (h - 0.5) * 0.08, GAP_MIN), GAP_MAX), 3)


def bitrate_for(seconds: float) -> int:
    """Best bitrate whose file stays under the limit."""
    for k in BITRATES:
        if seconds * k * 125 + 4000 <= SCENE_MAX_BYTES:
            return k
    raise ValueError(f"a scene of {seconds:.0f} s cannot fit in {SCENE_MAX_BYTES} bytes; split the scene")


# ------------------------------------------------------------------ signal (numpy)
def _frames_db(x, sr=SR):
    import numpy as np
    h = sr // 100
    fr = x[:len(x) // h * h].reshape(-1, h).astype(np.float64)
    return 20 * np.log10(np.sqrt((fr ** 2).mean(1)) + 1e-7)


def speech_frames(x, sr=SR, below=38.0):
    """True for each 10 ms frame that holds sound, judged against the clip's own loud parts."""
    import numpy as np
    db = _frames_db(x, sr)
    return db > max(np.percentile(db, 95) - below, -62) if len(db) else np.zeros(0, bool)


def drop_blip(x):
    """The take without a stray sound at its very end.

    Voices trained on closely cut recordings (Ritvik, Ishwari, Vrinda) finish the line, stay silent for 0.12 to 0.6 s and
    then start the next sentence for one codec frame (80 ms) before they stop. That start would be heard as a click.
    """
    import numpy as np
    on = speech_frames(x)
    runs = np.flatnonzero(np.diff(np.concatenate([[0], on.astype(int), [0]]))).reshape(-1, 2)
    if len(runs) < 2:
        return x
    (_, spoken_end), (a, b) = runs[-2], runs[-1]
    if len(on) - b <= 2 and b - a <= 12 and a - spoken_end >= 12:   # 10 ms frames
        return x[:max(spoken_end, a - 3) * (SR // 100)]   # 30 ms earlier: the stray sound begins below the threshold
    return x


def trim(x, lead=0.04, tail=0.10):
    """(clip without its silent ends, seconds cut from the front). Edges fade, so nothing clicks."""
    import numpy as np
    on = np.flatnonzero(speech_frames(x))
    if not len(on):
        return x[:0], 0.0
    h = SR // 100
    a, b = max(0, on[0] * h - int(lead * SR)), min(len(x), (on[-1] + 1) * h + int(tail * SR))
    y = x[a:b].astype(np.float32).copy()
    i, o = min(int(.008 * SR), len(y) // 4), min(int(.03 * SR), len(y) // 4)
    y[:i] *= 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, i))
    y[-o:] *= 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, o))
    return y, a / SR


def loudness(x) -> float:
    """Integrated loudness (ITU-R BS.1770). Very short words are repeated to fill the meter's window."""
    import numpy as np
    import pyloudnorm
    if len(x) < SR:
        x = np.tile(x, SR // max(len(x), 1) + 1)
    return float(pyloudnorm.Meter(SR).integrated_loudness(x.astype(np.float64)))


def limit(x):
    """Turn down only the peaks above the ceiling, smoothly (5 ms look-ahead); the result never exceeds it."""
    import numpy as np
    from scipy.ndimage import minimum_filter1d
    g = np.minimum(1.0, CEILING / np.maximum(np.abs(x), 1e-9))
    if g.min() >= 1.0:
        return x.astype(np.float32)
    k = int(.005 * SR)
    w = np.hanning(2 * k + 3)[1:-1]
    g = np.convolve(np.pad(minimum_filter1d(g, 2 * k + 1), k, mode="edge"), w / w.sum(), "valid")
    return (x * g).astype(np.float32)


def level(x):
    """Every clip at the same loudness, whichever voice made it."""
    y = x
    for _ in range(3):  # the limiter takes a little loudness away; make it up
        y = limit(y * 10 ** ((LUFS - loudness(y)) / 20))
    return y
