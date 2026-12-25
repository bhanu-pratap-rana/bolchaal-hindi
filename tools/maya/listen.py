"""Listen to takes with Whisper large-v3-turbo and measure them. Started by tools/tts/maya_tts.py as its own process.

  WHISPER_WEIGHTS=... python tools/maya/listen.py jobs.json

jobs.json: {"version": n, "takes": [{"wav", "text", "choices"}...]}. For x.wav it writes x.json with:
  asr          what Whisper hears, not knowing the text
  words        [start, end] in the file for each word of the known text (forced alignment: the text is given to
               Whisper's decoder and the attention of its alignment heads shows where each word is)
  probs        how likely Whisper finds each of those words
  rank         only with "choices": the place of the text when Whisper scores it against the other choices
  and length, pace, pause, clipping, noise and pitch figures used by tools/tts/quality.py
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from stitch import SR, _frames_db, drop_blip, speech_frames  # noqa: E402

FRAME = 0.02  # one encoder position


def dtw(cost) -> list[int]:
    """Cheapest monotone path; returns the first frame of each token row. Plain lists: faster than numpy cell by cell."""
    n, m = cost.shape
    inf = float("inf")
    prev, came = [0.0] + [inf] * m, []
    for row in cost.tolist():
        cur, step = [inf] * (m + 1), bytearray(m + 1)
        for j in range(1, m + 1):
            best, k = prev[j - 1], 0
            if cur[j - 1] < best:
                best, k = cur[j - 1], 1
            if prev[j] < best:
                best, k = prev[j], 2
            cur[j], step[j] = row[j - 1] + best, k
        prev = cur
        came.append(step)
    i, j, first = n, m, [0] * n
    while i > 0 and j > 0:
        first[i - 1] = j - 1
        k = came[i - 1][j]
        i, j = (i - 1, j - 1) if k == 0 else (i, j - 1) if k == 1 else (i - 1, j)
    return first


class Listener:
    def __init__(self):
        import torch
        from transformers import WhisperForConditionalGeneration, WhisperProcessor
        from transformers.utils import logging
        logging.set_verbosity_error()
        w = os.environ["WHISPER_WEIGHTS"]
        self.torch = torch
        self.dev = os.environ.get("WHISPER_DEVICE") or (
            "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu")
        self.dt = torch.float32 if self.dev == "cpu" else torch.float16
        self.proc = WhisperProcessor.from_pretrained(w)
        self.m = WhisperForConditionalGeneration.from_pretrained(w, dtype=self.dt, use_safetensors=True,
                                                                 attn_implementation="eager").to(self.dev).eval()
        self.tok = self.proc.tokenizer
        self.heads = self.m.generation_config.alignment_heads
        self.sot = self.tok.convert_tokens_to_ids(["<|startoftranscript|>", "<|hi|>", "<|transcribe|>", "<|notimestamps|>"])
        self.eot = self.tok.convert_tokens_to_ids("<|endoftext|>")
        # The spoken text never has Latin letters or digits, so Whisper may not write "seat" or "450" either.
        self.foreign = [i for i in range(self.eot) if re.search("[A-Za-z0-9]", self.tok.decode([i]))]

    def _ids(self, word):
        return self.tok.encode(" " + word, add_special_tokens=False)

    def hear(self, x16s: list) -> list[tuple]:
        """[(free transcript, encoder output)] for a batch of 16 kHz clips."""
        t = self.torch
        f = self.proc(x16s, sampling_rate=16000, return_tensors="pt").input_features.to(self.dev, self.dt)
        with t.inference_mode():
            # Fast attention is right for the encoder but, on MPS with torch 2.8, gives wrong numbers for some rows of
            # the decoder (checked against eager and against transformers' generate), so only the encoder uses it.
            self.m.config._attn_implementation = "sdpa"
            enc = self.m.model.encoder(f).last_hidden_state
            self.m.config._attn_implementation = "eager"
            out = self._greedy(enc, limit=int(30 + 14 * max(map(len, x16s)) / 16000))
        return list(zip((s.strip() for s in self.tok.batch_decode(out, skip_special_tokens=True)), enc))

    def _greedy(self, enc, limit: int):
        """Plain greedy decoding. (transformers' own generate() fails on ready-made encoder output when it retries a clip.)"""
        t, g = self.torch, self.m.generation_config
        B = enc.shape[0]
        ids, past, done = t.tensor([self.sot] * B, device=self.dev), None, t.zeros(B, dtype=t.bool)
        out = []
        for i in range(limit):
            o = self.m(encoder_outputs=self._enc(enc), decoder_input_ids=ids, past_key_values=past, use_cache=True)
            past, lg = o.past_key_values, o.logits[:, -1].float().cpu()
            lg[:, g.suppress_tokens + (g.begin_suppress_tokens if i == 0 else [])] = -float("inf")
            lg[:, self.foreign] = -float("inf")
            lg[:, self.sot[-1]:] = -float("inf")       # no timestamps
            nxt = lg.argmax(-1).masked_fill(done, self.eot)
            done |= nxt == self.eot
            out.append(nxt)
            if bool(done.all()):
                break
            ids = nxt[:, None].to(self.dev)
        return t.stack(out, 1)

    def _enc(self, h):
        from transformers.modeling_outputs import BaseModelOutput
        return BaseModelOutput(last_hidden_state=h)

    def align(self, enc, text: str, seconds: float) -> tuple[list, list]:
        t = self.torch
        parts = [self._ids(w) for w in text.split()]
        ids = [i for p in parts for i in p]
        inp = t.tensor([self.sot + ids + [self.eot]], device=self.dev)
        with t.inference_mode():
            o = self.m(encoder_outputs=self._enc(enc[None]), decoder_input_ids=inp, output_attentions=True)
        n0, frames = len(self.sot), max(2, min(1500, int(np.ceil(seconds / FRAME))))
        lp = o.logits[0].float().log_softmax(-1)[n0 - 1:-2].gather(1, inp[0, n0:-1, None])[:, 0].exp().cpu().numpy()
        a = t.stack([o.cross_attentions[l][0, h] for l, h in self.heads]).float().cpu().numpy()[:, :, :frames]
        from scipy.ndimage import median_filter
        a = median_filter(a, (1, 1, 3))
        a = (a - a.mean(1, keepdims=True)) / (a.std(1, keepdims=True) + 1e-8)
        # Rows: each text token as it is read back in, then the end token. Measured on joined single words, whose true
        # edges are known: starts are off by 60 ms (median), 0 to 20 ms next to a pause. The row before (the usual
        # choice) was 170 ms early. What is left is 30 ms late on average, taken off here.
        first = [max(0.0, f * FRAME - 0.03) for f in dtw(-a.mean(0)[n0:])]
        words, probs, k = [], [], 0
        for p in parts:
            words.append([first[k], first[k + len(p)]])
            probs.append(float(np.mean(lp[k:k + len(p)])))
            k += len(p)
        return words, probs

    def rank(self, enc, text: str, choices: list[str]) -> int:
        """1 if Whisper finds `text` the likeliest of the choices, 2 if one other is likelier, ..."""
        t = self.torch
        texts = [text] + [c for c in dict.fromkeys(choices) if c != text]
        ids = [[i for w in c.split() for i in self._ids(w)] + [self.eot] for c in texts]
        L = max(map(len, ids))
        inp = t.tensor([self.sot + i + [self.eot] * (L - len(i)) for i in ids], device=self.dev)
        with t.inference_mode():  # repeat, not expand: Metal aborts on an expanded half-precision tensor (torch 2.8)
            lg = self.m(encoder_outputs=self._enc(enc[None].repeat(len(ids), 1, 1)), decoder_input_ids=inp).logits
        lp = lg.float().log_softmax(-1)[:, len(self.sot) - 1:-1].gather(2, inp[:, len(self.sot):, None])[..., 0].cpu().numpy()
        s = [lp[i, :len(x)].sum() for i, x in enumerate(ids)]
        return 1 + int(sum(v > s[0] for v in s[1:]))


def snap(words, on):
    """Move word edges out of silences: attention tends to put a pause inside the word next to it."""
    edges = np.flatnonzero(np.diff(np.concatenate([[0], (~on).astype(int), [0]])))
    quiet = [(a / 100, b / 100) for a, b in edges.reshape(-1, 2) if b - a >= 8]
    voiced = np.flatnonzero(on)
    lo, hi = voiced[0] / 100, (voiced[-1] + 1) / 100
    w = [[min(max(a, lo), hi), min(max(b, lo), hi)] for a, b in words]
    w[0][0], w[-1][1] = lo, hi
    for x, y in zip(w, w[1:]):
        edge = x[1]
        near = [q for q in quiet if q[0] - 0.12 <= edge <= q[1] + 0.12 and q[0] > x[0] + 0.04 and q[1] < y[1] - 0.04]
        if near:
            q = min(near, key=lambda q: abs((q[0] + q[1]) / 2 - edge))
            x[1], y[0] = q
    return [[round(float(a), 3), round(float(b), 3)] for a, b in w]


def signal(x) -> dict:
    import parselmouth
    on = speech_frames(x)
    db = _frames_db(x)
    v = np.flatnonzero(on)
    if not len(v):
        return {"seconds": len(x) / SR, "speech": 0.0, "lead": 0.0, "longest_pause": 0.0, "clipped": 0, "end": -99, "f0": 0, "f0_range": 0, "noise": -99}
    run = longest = 0
    for z in on[v[0]:v[-1] + 1]:
        run = 0 if z else run + 1
        longest = max(longest, run)
    f0 = np.zeros(0)
    if len(x) > 0.06 * SR:
        f0 = parselmouth.Sound(x.astype(np.float64), SR).to_pitch_ac(0.01, 60, pitch_ceiling=450).selected_array["frequency"]
        f0 = f0[f0 > 0]
    st = 12 * np.log2(f0 / np.median(f0)) if len(f0) else np.zeros(1)
    top = np.abs(x).max()
    flat = np.abs(x) >= max(top * 0.9999, 1e-6)      # float takes do not clip; a flat top means the model's own sound is cut
    return {"seconds": round(len(x) / SR, 3), "speech": round((v[-1] + 1 - v[0]) / 100, 2), "lead": round(v[0] / 100, 2),
            "longest_pause": round(longest / 100, 2), "clipped": int((flat[1:] & flat[:-1]).sum()),
            "peak": round(float(top), 3), "end": round(float(db[-2:].max() - np.percentile(db, 95)), 1), "f0": round(float(np.median(f0)), 1) if len(f0) else 0,
            "f0_range": round(float(np.percentile(st, 95) - np.percentile(st, 5)), 1),
            "noise": round(float(np.percentile(db, 3) - np.percentile(db, 95)), 1)}


def main() -> int:
    import soundfile as sf
    from scipy.signal import resample_poly
    job = json.loads(Path(sys.argv[1]).read_text())

    def measured(k) -> bool:
        p = Path(k["wav"]).with_suffix(".json")
        return p.exists() and json.loads(p.read_text()).get("version") == job["version"]
    todo = [k for k in job["takes"] if not measured(k)]
    if not todo:
        return 0
    t0 = time.time()
    m = Listener()
    print(f"Whisper running on {m.dev}, loaded in {time.time() - t0:.0f}s; {len(todo)} takes to check", flush=True)
    t0 = time.time()
    parent = os.getppid()
    for a in range(0, len(todo), 8):
        if os.getppid() != parent:
            return 1  # the build was killed: do not go on alone beside the next one
        part = todo[a:a + 8]
        xs = [drop_blip(sf.read(k["wav"], dtype="float32")[0]) for k in part]
        x16 = [resample_poly(x, 2, 3).astype(np.float32) for x in xs]
        for k, x, (asr, enc) in zip(part, xs, m.hear(x16)):
            r = {"version": job["version"], **signal(x), "asr": asr, "words": [], "probs": [], "rank": None}
            if r["speech"] > 0:
                w, r["probs"] = m.align(enc, k["text"], len(x) / SR)
                r["words"], r["probs"] = snap(w, speech_frames(x)), [round(p, 3) for p in r["probs"]]
                if k.get("choices"):
                    r["rank"] = m.rank(enc, k["text"], k["choices"])
            p = Path(k["wav"]).with_suffix(".json")
            tmp = p.with_suffix(".tmp")
            tmp.write_text(json.dumps(r, ensure_ascii=False))
            tmp.replace(p)
        if (a // 8) % 10 == 9 or a + 8 >= len(todo):
            print(f"  {min(a + 8, len(todo))}/{len(todo)} checked in {time.time() - t0:.0f}s", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
