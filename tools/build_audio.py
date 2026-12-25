"""Generate and stitch lesson audio once, at build time.

  python3 tools/build_audio.py --profile launch-maya              # the course voices; docs/VOICES.md has the setup
  python3 tools/build_audio.py --profile launch-maya --lesson d07  # one lesson only
  PIPER_VOICES_DIR=./voices python3 tools/build_audio.py --profile demo-piper

1. The displayed Hindi is turned into spoken text (tools/tts/text.py +
   content/pronunciation.json). Displayed text is never changed.
2. One clip per (voice, settings, spoken text) is cached in .cache, so re-runs synthesise only lines whose text or
   voice changed. A provider with `prepare` (Maya) gets all missing lines at once, checks every take and keeps
   the best; the others make one clip at a time.
3. Every clip is trimmed, given short fades and set to the same loudness (tools/stitch.py), then one MP3 per scene
   per learner variant (m, f) goes to media/scenes/, with natural gaps between lines and each line's start/end
   computed from sample counts. One clip per vocabulary item goes to media/vocab/.
4. media/manifest.json records audio, cues, word times and every spoken-text substitution.
   media/ is committed, so the site can be built without any TTS engine.
   variants.<m|f>.words has one entry per line: [start, end] in the scene file for each whitespace-separated word of
   the displayed Hindi, or null where the alignment cannot be trusted.
5. media/review.json lists every clip that still fails the quality check, with the reasons: listen to these first.
Requires ffmpeg on PATH, numpy, scipy and pyloudnorm.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tts import cache_key, get_provider, get_provider_class  # noqa: E402
from stitch import SR, bitrate_for, drop_blip, gap_after, level, trim  # noqa: E402
from tts.quality import is_short  # noqa: E402
from tts.text import leftover_latin, scene_fingerprint, to_speech  # noqa: E402
from tts.words import display_times, trusted  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
CLIPS = ROOT / ".cache/clips"
MEDIA = Path(os.environ["MEDIA_DIR"]).resolve() if os.environ.get("MEDIA_DIR") else ROOT / "media"  # override to build a second voice set side by side
VOCAB_SLOT = "female_1"
VOCAB_KBPS = 64
CLIP_SR = 22050  # cached clips of the one-at-a-time providers
TRIM = ("silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,areverse,"
        "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.12,areverse")


def ff(args: list[str], data: bytes | None = None) -> bytes:
    """Run ffmpeg. A run killed by a signal (seen once on a busy Mac) is tried again; a real error is not."""
    for attempt in range(3):
        run = subprocess.run(["ffmpeg", "-v", "error", "-y", *args], input=data, capture_output=True)
        if run.returncode == 0:
            return run.stdout
        if run.returncode > 0 or attempt == 2:
            raise RuntimeError(f"ffmpeg failed ({run.returncode}): {run.stderr.decode(errors='replace')[-400:]}")
        time.sleep(2 * (attempt + 1))
    raise AssertionError("unreachable")


def post_filter(spec: dict) -> str:
    """Optional pitch shift so one demo voice can stand in as a second, different-sounding voice."""
    p = spec.get("pitch")
    if not p:
        return TRIM
    return f"{TRIM},asetrate={int(CLIP_SR * p)},aresample={CLIP_SR},atempo={1 / p:.4f}"


def compact(manifest: dict) -> str:
    dump = lambda x: json.dumps(x, ensure_ascii=False)  # noqa: E731
    head = [f" {dump(k)}: {dump(v)}" for k, v in manifest.items() if k != "lessons"]
    lessons = []
    for lid, L in manifest["lessons"].items():
        scenes = ",\n".join(f"    {dump(k)}: {dump(v)}" for k, v in L["scenes"].items())
        vocab = ",\n".join(f"    {dump(k)}: {dump(v)}" for k, v in L["vocab"].items())
        lessons.append(f'  {dump(lid)}: {{\n   "scenes": {{\n{scenes}\n   }},\n   "vocab": {{\n{vocab}\n   }}\n  }}')
    return "{\n" + ",\n".join([*head, ' "lessons": {\n' + ",\n".join(lessons) + "\n }"]) + "\n}\n"


def mp3(samples, kbps: int) -> bytes:
    """Written to a real file, not a pipe: only then can ffmpeg go back and store the encoder's delay in the header
    for players to skip. Through a pipe every line sounds 46 ms after its cue; this way 22 ms (decoded with ffmpeg)."""
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "x.mp3"
        ff(["-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-c:a", "libmp3lame", "-b:a", f"{kbps}k", str(f)],
           samples.astype("<f4").tobytes())
        return f.read_bytes()


def save(path: Path, data: bytes) -> None:
    """Renamed when complete: a file that exists is reused, so a stopped build must not leave half of one."""
    part = path.with_suffix(".part")
    part.write_bytes(data)
    part.replace(path)


def all_short_words(lexicon: dict) -> list[str]:
    """Every short vocabulary word and line of the course: the wrong answers in the "which word was said?" check."""
    out = set()
    for p in sorted((ROOT / "content/lessons").glob("*.json")):
        L = json.loads(p.read_text())
        out |= {to_speech(v.get("tts") or v["hi"], lexicon)[0] for v in L.get("vocab", [])}
        out |= {to_speech(ln.get("tts") or ln["hi"], lexicon)[0] for s in L["scenes"] for ln in s["lines"]}
    return sorted(w for w in out if is_short(w))


class Clips:
    """Finished clips (samples ready to join) for (slot, spoken text), whichever provider makes them."""

    def __init__(self, profile: dict, lexicon: dict):
        self.profile, self.lexicon = profile, lexicon
        self.providers: dict[str, object] = {}
        self.ready: dict[tuple, dict] = {}
        self.stats = {"synthesised": 0, "cached": 0}

    def provider(self, name: str):
        if name not in self.providers:  # load each model once, and only when a clip is missing
            self.providers[name] = get_provider(name)
        return self.providers[name]

    def prepare(self, wanted: list[tuple[str, str]]) -> None:
        jobs: dict[str, list] = {}
        for slot, spoken in wanted:
            spec = self.profile[slot]
            if hasattr(get_provider_class(spec["provider"]), "prepare"):
                jobs.setdefault(spec["provider"], []).append((spoken, spec))
        for name, todo in jobs.items():
            self.provider(name).prepare(todo, all_short_words(self.lexicon))

    def get(self, slot: str, spoken: str) -> dict:
        """{"audio": samples, "words": [[start, end]...] for the spoken words or None, "problems": [...], "info": {...}}"""
        import numpy as np
        spec = self.profile[slot]
        cls = get_provider_class(spec["provider"])
        key = cache_key(spec, cls.settings, spoken)
        if key in self.ready:
            return self.ready[key]
        words, problems, info = None, [], {}
        if hasattr(cls, "prepare"):
            import soundfile as sf
            wav, info, problems = self.provider(spec["provider"]).best(spoken, spec)
            raw = drop_blip(sf.read(wav, dtype="float32")[0])
            if trusted(info["words"], info["probs"], info["seconds"]):
                words = info["words"]
        else:
            raw = np.frombuffer(ff(["-i", str(self._single(key, spec, spoken)), "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"]), "<f4")
        x, cut = trim(raw)
        if not len(x):
            raise RuntimeError(f"silent clip for: {spoken}")
        if words:
            words = [[max(0.0, a - cut), min(len(x) / SR, b - cut)] for a, b in words]
        self.ready[key] = {"key": key, "audio": level(x), "words": words, "problems": problems, "info": info}
        return self.ready[key]

    def _single(self, key: str, spec: dict, spoken: str) -> Path:
        """One clip from a provider that makes one at a time, cached as MP3."""
        path = CLIPS / f"{key}.mp3"
        if path.exists():
            self.stats["cached"] += 1
            return path
        wav = self.provider(spec["provider"]).synthesize(spoken, spec)
        part = path.with_suffix(".part")  # renamed when complete, so a stopped build leaves no half clip
        part.write_bytes(ff(["-f", "wav", "-i", "-", "-af", post_filter(spec), "-ac", "1", "-ar", str(CLIP_SR),
                             "-b:a", "48k", "-f", "mp3", "-"], wav))
        part.replace(path)
        self.stats["synthesised"] += 1
        if self.stats["synthesised"] % 25 == 0:
            print(f"  {self.stats['synthesised']} clips synthesised, {self.stats['cached']} reused", flush=True)
        return path


def stitch_scene(lines: list[dict]) -> tuple:
    """lines: {"role", "hi", "spoken", "clip"}. Returns (samples, cues, words)."""
    import numpy as np
    parts, cues, words, at = [], [], [], 0
    for i, ln in enumerate(lines):
        x = ln["clip"]["audio"]
        cue = [round(at / SR, 3), round((at + len(x)) / SR, 3)]
        cues.append(cue)
        w = ln["clip"]["words"]
        words.append(w and display_times(ln["hi"], ln["spoken"], [[at / SR + a, at / SR + b] for a, b in w], tuple(cue), digits=2))
        parts.append(x)
        at += len(x)
        if i < len(lines) - 1:
            nxt = lines[i + 1]
            gap = int(SR * gap_after(ln["hi"], nxt["hi"], nxt["role"] == ln["role"]))
            parts.append(np.zeros(gap, np.float32))
            at += gap
    return np.concatenate(parts), cues, words


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--profile", default="demo-piper")
    ap.add_argument("--lesson", help="only this lesson id (e.g. d07)")
    args = ap.parse_args()

    profile = json.loads((ROOT / "content/voices.json").read_text())["profiles"][args.profile]
    lexicon = json.loads((ROOT / "content/pronunciation.json").read_text())["replace"]
    lessons = [json.loads(p.read_text()) for p in sorted((ROOT / "content/lessons").glob("*.json"))]
    if args.lesson:
        lessons = [L for L in lessons if L["id"] == args.lesson]
    for d in (CLIPS, MEDIA / "scenes", MEDIA / "vocab"):
        d.mkdir(parents=True, exist_ok=True)
    man_path, review_path = MEDIA / "manifest.json", MEDIA / "review.json"
    manifest = json.loads(man_path.read_text()) if man_path.exists() else {"lessons": {}}
    review = json.loads(review_path.read_text()) if review_path.exists() and args.lesson else {}
    if not args.lesson:
        manifest["lessons"] = {}
    if manifest.get("profile") not in (None, args.profile) and args.lesson:
        print(f"note: manifest was built with {manifest['profile']}; mixing profiles for one lesson")
    substitutions = 0
    warnings: list[str] = []

    def speak(where: str, text: str, override: str | None) -> tuple[str, list]:
        nonlocal substitutions
        # A tts field replaces the wording, but its digits, times and amounts still become words.
        spoken, subs = to_speech(override or text, lexicon)
        if override:
            subs = [("(line tts field)", override), *subs]
        for w in leftover_latin(spoken):
            warnings.append(f"{where}: Latin word '{w}' sent to the voice; add it to content/pronunciation.json")
        substitutions += len(subs)
        return spoken, subs

    # What has to be said, by whom
    plan = []
    for L in lessons:
        scenes = {}
        for s in L["scenes"]:
            for var in ("m", "f"):
                rows = []
                for i, ln in enumerate(s["lines"]):
                    src = ln["f"] if var == "f" and "f" in ln else ln
                    spoken, subs = speak(f"{s['id']} line {i + 1} ({var})", src["hi"], src.get("tts"))
                    rows.append({"role": ln["role"], "slot": L["roles"][ln["role"]]["voice"][var], "hi": src["hi"],
                                 "spoken": spoken, "changed": bool(subs)})
                scenes[s["id"], var] = rows
        vocab = [(v["hi"], speak(f"{L['id']} vocab {v['hi']}", v["hi"], v.get("tts"))[0]) for v in L.get("vocab", [])]
        plan.append((L, scenes, vocab))
    clips = Clips(profile, lexicon)
    clips.prepare([(r["slot"], r["spoken"]) for _, scenes, _ in plan for rows in scenes.values() for r in rows]
                  + [(VOCAB_SLOT, spoken) for _, _, vocab in plan for _, spoken in vocab])

    n_words = n_lines = 0
    for L, scenes, vocab in plan:
        print(f"{L['id']}: {L['title_en']}", flush=True)
        out: dict = {"scenes": {}, "vocab": {}}
        failing: dict[str, dict] = {}

        def note(where: str, slot: str, spoken: str, c: dict) -> None:
            if c["problems"]:
                failing.setdefault(c["key"], {"where": [], "voice": profile[slot]["label"], "text": spoken,
                                              "reasons": c["problems"]})["where"].append(where)

        for s in L["scenes"]:
            variants, spoken_lines = {}, {}
            for var in ("m", "f"):
                rows = scenes[s["id"], var]
                for i, r in enumerate(rows):
                    r["clip"] = clips.get(r["slot"], r["spoken"])
                    note(f"{s['id']} line {i + 1} ({var})", r["slot"], r["spoken"], r["clip"])
                    if r["changed"]:
                        spoken_lines[f"{i}:{var}"] = r["spoken"]
                x, cues, words = stitch_scene(rows)
                seconds = len(x) / SR
                kbps = bitrate_for(seconds)
                h = hashlib.sha256(x.tobytes() + str(kbps).encode()).hexdigest()[:12]
                name = f"{s['id']}-{var}-{h}.mp3"
                if not (MEDIA / "scenes" / name).exists():
                    save(MEDIA / "scenes" / name, mp3(x, kbps))
                variants[var] = {"audio": f"scenes/{name}", "duration": round(seconds, 3), "cues": cues}
                if any(words):
                    variants[var]["words"] = words
                n_lines, n_words = n_lines + len(words), n_words + sum(w is not None for w in words)
            out["scenes"][s["id"]] = {"variants": variants, "spoken": spoken_lines,
                                      "fingerprint": scene_fingerprint(L, s, lexicon)}
        for hi, spoken in vocab:
            c = clips.get(VOCAB_SLOT, spoken)
            note(f"{L['id']} vocabulary", VOCAB_SLOT, spoken, c)
            name = f"{hashlib.sha256(c['audio'].tobytes()).hexdigest()[:16]}.mp3"
            if not (MEDIA / "vocab" / name).exists():
                save(MEDIA / "vocab" / name, mp3(c["audio"], VOCAB_KBPS))
            out["vocab"][hi] = f"vocab/{name}"
        manifest["lessons"][L["id"]] = out
        review[L["id"]] = list(failing.values())

    manifest["profile"] = args.profile
    manifest.pop("scene_gap", None)  # gaps now depend on the lines (tools/stitch.py)
    manifest["voices"] = {slot: {"label": v["label"], "gender": v["gender"], "licence": v["licence"],
                                 "commercial": v.get("commercial", False), "provider": v["provider"]}
                          for slot, v in profile.items()}
    # One line per scene keeps the file and its diffs small now that it holds a time for every word.
    save(man_path, compact(manifest).encode())
    save(review_path, (json.dumps(review, ensure_ascii=False, indent=1) + "\n").encode())

    if not args.lesson:  # prune audio no longer referenced
        used = {p for L in manifest["lessons"].values() for sc in L["scenes"].values() for p in
                (v["audio"] for v in sc["variants"].values())} | {p for L in manifest["lessons"].values()
                                                                   for p in L["vocab"].values()}
        for f in list((MEDIA / "scenes").glob("*.mp3")) + list((MEDIA / "vocab").glob("*.mp3")):
            if f"{f.parent.name}/{f.name}" not in used:
                f.unlink()
    for w in warnings:
        print("WARN ", w)
    for x in (x for items in review.values() for x in items):
        print(f"LISTEN {', '.join(x['where'])} ({x['voice']}): {'; '.join(x['reasons'])}")
    print({**clips.stats, "substitutions": substitutions}, f"{len(lessons)} lessons -> {man_path}")
    print(f"word times for {n_words} of {n_lines} line versions; {sum(map(len, review.values()))} clips to listen to -> {review_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
