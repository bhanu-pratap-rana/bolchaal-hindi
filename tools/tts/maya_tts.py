"""Maya 2 Native adapter (Apache-2.0, 20 built-in synthetic voices, runs offline on an Apple Silicon Mac).

Environment (see docs/VOICES.md):
  MAYA_CODE        clone of github.com/MayaResearch/maya2-native
  MAYA_WEIGHTS     huggingface.co/maya-research/maya2-native
  MIMI_WEIGHTS     huggingface.co/kyutai/mimi
  WHISPER_WEIGHTS  huggingface.co/openai/whisper-large-v3-turbo (checks every take and times the words)

The model is slow for one line and fast for many, so build_audio.py hands over all lines at once (`prepare`):
  1. two takes of every line and four of every short word, 24 at a time (tools/maya/generate.py);
  2. Whisper listens to each take and it is measured (tools/maya/listen.py);
  3. lines with no acceptable take (tts/quality.py) go round again with new seeds, up to `max_takes`;
  4. the best take is used; if even that one fails, build_audio.py lists it with the reasons.
One model is in memory at a time. Every take is a file in .cache/maya, so a stopped run continues where it was.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from .base import TTSProvider, cache_key
from .quality import distance, is_short, judge, phonetic, score

ROOT = Path(__file__).resolve().parents[2]
LISTENER = 3   # raise when tools/maya/listen.py measures differently: takes are kept, but listened to again
NEEDED = ("MAYA_CODE", "MAYA_WEIGHTS", "MIMI_WEIGHTS", "WHISPER_WEIGHTS")


def choices_for(text: str, universe: list[str], limit: int = 24) -> list[str]:
    """The course's short words most like `text`, for the "which of these was said?" check. Homophones are left out."""
    me, seen, rows = phonetic(text), {phonetic(text)}, []
    for w in universe:
        p = phonetic(w)
        if p and p not in seen:
            seen.add(p)
            rows.append((distance(me, p), p, w))
    return [w for *_, w in sorted(rows)[:limit]]


class MayaProvider(TTSProvider):
    name = "maya"
    # Part of every cache key: change "decoder" when generate.py changes the sound.
    settings = {"model": "maya-research/maya2-native", "release": "1.0", "decoder": 1, "cb0_temp": 0.9, "depth_temp": 0.7}
    first_takes, step, max_takes = 2, 2, 8

    def __init__(self, cache: Path | None = None) -> None:
        self.cache = cache or ROOT / ".cache/maya"
        self.batch = int(os.environ.get("MAYA_BATCH", "24"))

    # ------------------------------------------------------------ the two model processes
    def run(self, script: str, job: dict) -> None:
        missing = [k for k in NEEDED if not os.environ.get(k)]
        if missing:
            raise RuntimeError(f"set {', '.join(missing)} to the folders of the model files (docs/VOICES.md)")
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "job.json"
            f.write_text(json.dumps(job, ensure_ascii=False))
            env = {"HF_HUB_OFFLINE": "1", "TOKENIZERS_PARALLELISM": "false", **os.environ}
            for attempt in range(3):  # finished takes are kept, so trying again after a crash loses little
                code = subprocess.run([sys.executable, "-W", "ignore", str(ROOT / "tools/maya" / script), str(f)], env=env).returncode
                if code == 0:
                    return
                if code in (-2, 130):
                    raise KeyboardInterrupt
                print(f"{script} stopped with code {code} (attempt {attempt + 1} of 3)", flush=True)
        raise RuntimeError(f"tools/maya/{script} failed; run the same command again to continue")

    # ------------------------------------------------------------ takes on disk
    def key(self, text: str, spec: dict) -> str:
        """Only the voice and the text decide the sound; notes and the usual pitch (f0) may change freely."""
        return cache_key({"provider": self.name, "voice": spec["voice"]}, self.settings, text)

    def _dir(self, text: str, spec: dict) -> Path:
        return self.cache / self.key(text, spec)

    def _takes(self, text: str, spec: dict) -> list[tuple[Path, dict]]:
        out = []
        for n in range(self.max_takes):
            wav = self._dir(text, spec) / f"{n}.wav"
            info = wav.with_suffix(".json")
            m = json.loads(info.read_text()) if wav.exists() and info.exists() else {}
            if m.get("version") == LISTENER:
                out.append((wav, {**m, "stop": wav.with_suffix(".stop").read_text()}))
        return out

    def _first(self, text: str) -> int:
        """Short words vary most from take to take and cost least, so they get more to choose from."""
        return min(self.first_takes * (2 if is_short(text) else 1), self.max_takes)

    def _passes(self, text: str, spec: dict) -> bool:
        return any(not judge(text, m, spec.get("f0")) for _, m in self._takes(text, spec))

    def prepare(self, jobs: list[tuple[str, dict]], universe: list[str]) -> None:
        """Make and check takes for every (text, voice spec) until each has a passing one or `max_takes` is reached."""
        todo = {self.key(t, s): (t, s) for t, s in jobs}
        for upto in range(self.first_takes, self.max_takes + 1, self.step):
            left = [(k, t, s) for k, (t, s) in todo.items()
                    if len(self._takes(t, s)) < upto and (upto <= self._first(t) or not self._passes(t, s))]
            if not left:
                continue
            print(f"Maya: takes up to {upto} for {len(left)} of {len(todo)} lines", flush=True)
            takes = [{"voice": s["voice"], "text": t, "seed": int(k[:8], 16) + n, "wav": str(self.cache / k / f"{n}.wav"),
                      "choices": choices_for(t, universe) if is_short(t) else None}
                     for k, t, s in left for n in range(upto)]
            self.run("generate.py", {"takes": takes, "batch": self.batch})
            self.run("listen.py", {"version": LISTENER, "takes": takes})

    def best(self, text: str, spec: dict) -> tuple[Path, dict, list[str]]:
        """(wav, measurements, reasons it still fails)."""
        takes = self._takes(text, spec)
        if not takes:
            raise RuntimeError(f"no take for: {text}")
        wav, m = max(takes, key=lambda x: score(text, x[1], spec.get("f0")))
        return wav, m, judge(text, m, spec.get("f0"))

    def synthesize(self, text: str, spec: dict) -> bytes:
        """One line on its own (tools/voice_samples.py)."""
        import io

        import soundfile as sf

        from stitch import drop_blip
        self.prepare([(text, spec)], [])
        x, sr = sf.read(self.best(text, spec)[0], dtype="float32")
        x = drop_blip(x)
        buf = io.BytesIO()
        sf.write(buf, x * min(1.0, 0.89 / max(abs(x).max(), 1e-6)), sr, format="WAV", subtype="PCM_16")
        return buf.getvalue()
