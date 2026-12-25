"""Maya 2 Native, batched for one Mac GPU (or CPU). Started by tools/tts/maya_tts.py as its own process.

  MAYA_CODE=... MAYA_WEIGHTS=... MIMI_WEIGHTS=... python tools/maya/generate.py jobs.json

It is a separate process for two reasons: the memory (about 6 GB) is given back when it ends, so Whisper can run
next, and Maya's own packages are called `tts` and `scripts`, which would clash with this project's tools/tts.

jobs.json: {"takes": [{"voice", "text", "seed", "wav"}...], "batch": 16}. Each take is written to `wav` as 32-bit
float (the codec can overshoot full scale; 16-bit files would clip it) and is skipped if the file is already there.

Decoding follows the reference in the Maya repository (named prompt, controlled stop, presence penalty on codebook 0,
length cap). What is different is only how it is computed:
  * fixed-size key/value buffers, so the GPU never has to compile a new shape per frame;
  * the depth decoder keeps key/values inside each shared weight group (118 positions per frame instead of 527);
  * cross-attention over the single "no speaker" token is a constant, so it is computed once;
  * every take draws its randomness from its own seed, so a take does not depend on what else is in the batch.
"""
from __future__ import annotations

import json
import math
import os
import sys
import time
from pathlib import Path

FPS, SR, LEVELS, TOP_K = 12.5, 24000, 32, 64
CB0_TEMP, DEPTH_TEMP, PRESENCE, WINDOW = 0.9, 0.7, 0.8, 12


class Maya:
    def __init__(self, device: str | None = None):
        code, weights, mimi = (os.environ[k] for k in ("MAYA_CODE", "MAYA_WEIGHTS", "MIMI_WEIGHTS"))
        sys.path.insert(0, code)
        import torch
        from maya3.guards import DurationPrior
        from maya3.prompt import NamedSpeakerBuilder, Voice
        from scripts import s2_serve_controls as serve
        from transformers import MimiModel
        from tts.data.packing_v2 import PackerV2
        from tts.model.load_s3 import load_model_for_eval

        self.torch, self.serve, self.Voice = torch, serve, Voice
        self.dev = device or os.environ.get("MAYA_DEVICE") or (
            "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu")
        self.dt = torch.bfloat16
        self.depth_dt = {"fp16": torch.float16, "fp32": torch.float32, "bf16": torch.bfloat16}[
            os.environ.get("MAYA_DEPTH_DTYPE", "fp32" if self.dev == "cpu" else "fp16")]
        self.m, _ = load_model_for_eval(weights, device=self.dev, dtype=self.dt, verbose=False,
                                        cfg={"model": {"backbone": f"{weights}/backbone", "attn": "sdpa"},
                                             "data": {"max_tokens": 8192}}, config=f"{code}/configs/s3_fresh_v1.yaml")
        self.m.depth.to(self.depth_dt)
        self.mimi = MimiModel.from_pretrained(mimi, use_safetensors=True).to(self.dev).eval()
        self.packer = PackerV2(self.m.backbone.tokenizer, self.m.backbone.token_ids)
        self.prior, self.dur = serve.load_prior(f"{code}/configs/text_frames_prior.json"), DurationPrior()
        self.builder = NamedSpeakerBuilder()
        self.names = {v["name"] for v in json.loads(Path(weights, "voices/voices.json").read_text())["voices"]}
        d = self.m.depth
        with torch.inference_mode():  # softmax over one memory token is 1, so each cross layer adds a constant
            self.cross = [c.o(c.kv(d.null_mem.to(self.depth_dt)).chunk(2, -1)[1]) for c in d.cross]

    # ---------------------------------------------------------------- backbone (Qwen3) with fixed-size buffers
    def _rope(self, pos):
        t = self.torch
        cfg = self.m.backbone.lm.config
        inv = 1.0 / (cfg.rope_parameters["rope_theta"] ** (t.arange(0, cfg.head_dim, 2, device=self.dev).float() / cfg.head_dim))
        f = pos[..., None].float() * inv
        f = t.cat([f, f], -1)
        return f.cos().to(self.dt)[:, None], f.sin().to(self.dt)[:, None]

    def _backbone(self, x, at: int, pos, mask, kv):
        """x (B, T, d) written at buffer slots at..at+T; mask (B, 1, T, size) True = may look."""
        t, F = self.torch, self.torch.nn.functional
        cos, sin = self._rope(pos)
        B, T, _ = x.shape

        def turn(z):
            a, b = z.chunk(2, -1)
            return z * cos + t.cat([-b, a], -1) * sin
        lm = self.m.backbone.lm.model
        for layer, (K, V) in zip(lm.layers, kv):
            a = layer.self_attn
            h = layer.input_layernorm(x)
            q = turn(a.q_norm(a.q_proj(h).view(B, T, -1, a.head_dim)).transpose(1, 2))
            k = turn(a.k_norm(a.k_proj(h).view(B, T, -1, a.head_dim)).transpose(1, 2))
            v = a.v_proj(h).view(B, T, -1, a.head_dim).transpose(1, 2)
            K[:, :, at:at + T], V[:, :, at:at + T] = k, v
            g = a.num_key_value_groups
            o = F.scaled_dot_product_attention(q, K.repeat_interleave(g, 1), V.repeat_interleave(g, 1), attn_mask=mask)
            x = x + a.o_proj(o.transpose(1, 2).reshape(B, T, -1))
            x = x + layer.mlp(layer.post_attention_layernorm(x))
        return lm.norm(x)

    # ---------------------------------------------------------------- depth decoder: codebooks 1..31 of one frame
    def _depth(self, h, cb0, gumbel):
        from tts.model.depth_v2 import D, GROUP_OF_LEVEL, H
        t, F, d = self.torch, self.torch.nn.functional, self.m.depth
        B = h.shape[0]
        emb = [d.in_proj(h.to(self.depth_dt)) + d.level_emb.weight[0]]
        codes, group, kv, done = [cb0], None, None, 0
        for level in range(1, LEVELS):
            c = d.code_lo(codes[-1] + (level - 1) * d.n_codes)
            emb.append(d.code_up(c) + d.level_emb.weight[level])
            if GROUP_OF_LEVEL[level] != group:
                group, kv, done = GROUP_OF_LEVEL[level], [None] * len(d.cross), 0
            x = t.stack(emb[done:level + 1], 1)
            T, first = x.shape[1], done == 0
            for i, blk in enumerate(d.groups[group]):
                q, k, v = (z.view(B, T, H, D // H).transpose(1, 2) for z in blk.qkv(blk.n1(x)).chunk(3, -1))
                if not first:
                    k, v = t.cat([kv[i][0], k], 2), t.cat([kv[i][1], v], 2)
                kv[i] = (k, v)
                o = F.scaled_dot_product_attention(q, k, v, is_causal=first)
                x = x + blk.o(o.transpose(1, 2).reshape(B, T, D))
                x = x + blk.f2(F.gelu(blk.f1(blk.n2(x)))) + self.cross[i]
            done = level + 1
            lg, ix = d.heads[level - 1](d.norm(x[:, -1])).float().topk(TOP_K, -1)
            codes.append(ix.gather(1, (lg / DEPTH_TEMP + gumbel[:, level]).argmax(-1, keepdim=True)).squeeze(-1))
        return t.stack(codes, -1)

    # ---------------------------------------------------------------- one batch
    def limits(self, text: str, voice: str) -> tuple[int, int, float]:
        """(shortest, longest, expected) number of 80 ms frames for this text."""
        named = self.builder.render(self.Voice(voice, "named", meta={"name": voice}), text)
        exp, resid = self.serve.expected_frames(self.prior, "hi", len(named))
        cap = min(int(2 * (exp + resid) + 40), max(int(exp * .5) + 8, self.dur.cap_frames(text, "hi")))
        return max(4, int(.5 * exp)), cap, exp

    def batch(self, takes: list[dict]) -> list[tuple]:
        """[(float32 waveform, why it stopped)] for each {"voice", "text", "seed"}."""
        t = self.torch
        with t.inference_mode():
            return self._batch(takes)

    def _batch(self, takes):
        t, dev, bb = self.torch, self.dev, self.m.backbone
        B = len(takes)
        prompts, lims = [], []
        for k in takes:
            if k["voice"] not in self.names:
                raise ValueError(f"Maya has no voice named {k['voice']}")
            v = self.Voice(k["voice"], "named", builder=self.builder, meta={"name": k["voice"]})
            ex = self.builder.example(self.packer, v, k["text"], "hi")
            prompts.append(self.serve.prompt_from_example(ex, self.m, dev, self.dt, LEVELS)[0][0])
            lims.append(self.limits(k["text"], k["voice"]))
        P = math.ceil(max(p.shape[0] for p in prompts) / 32) * 32          # round up: fewer shapes to compile
        cap = math.ceil(max(c for _, c, _ in lims) / 32) * 32
        size = P + cap
        x = t.zeros(B, P, prompts[0].shape[-1], device=dev, dtype=self.dt)
        n = t.tensor([p.shape[0] for p in prompts], device=dev)
        for i, p in enumerate(prompts):
            x[i, P - p.shape[0]:] = p
        cfg = bb.lm.config
        kv = [tuple(t.zeros(B, cfg.num_key_value_heads, size, cfg.head_dim, device=dev, dtype=self.dt) for _ in "kv")
              for _ in range(cfg.num_hidden_layers)]
        slots = t.arange(size, device=dev)
        real = slots[None] >= (P - n)[:, None]                             # left padding is never looked at
        pos = (slots[None, :P] - (P - n)[:, None]).clamp_min(0)
        causal = slots[None, :P, None].expand(B, P, 1) >= slots[None, None]
        eye = slots[:P, None] == slots[None]                               # a padded row must see something (itself)
        h = self._backbone(x, 0, pos, ((causal & real[:, None]) | eye[None])[:, None], kv)[:, -1]

        # randomness per take, drawn on the CPU from its own seed
        noise = t.empty(B, cap, LEVELS, TOP_K)
        for i, k in enumerate(takes):
            g = t.Generator().manual_seed(int(k["seed"]))
            u = t.rand(cap, LEVELS, TOP_K, generator=g).clamp_(1e-9, 1 - 1e-7)
            noise[i] = -(-u.log()).log()
        noise = noise.to(dev)
        aeos = bb.cb0_head.out_features - 1
        hist = t.full((B, WINDOW), aeos, device=dev)
        end, why, hazard = [None] * B, ["cap"] * B, [0.0] * B
        frames = []
        for f in range(cap):
            lg = bb.cb0_logits(h).float() / CB0_TEMP
            pen = t.zeros_like(lg).scatter_(1, hist, 1.0)
            pen[:, aeos] = 0
            top, ix = (lg - PRESENCE * pen).topk(TOP_K, -1)
            pr = top.softmax(-1)
            is_end = ix == aeos
            for i, (pa, first) in enumerate(t.stack([(pr * is_end).sum(-1), is_end[:, 0].float()], -1).tolist()):
                lo, hi, _ = lims[i]
                if end[i] is not None:
                    continue
                if f >= hi:
                    end[i] = f
                elif f >= lo:
                    hazard[i] = 1 - (1 - hazard[i]) * (1 - pa)
                    if first or pa >= .35 or hazard[i] >= .6:
                        end[i], why[i] = f, "end"
            if all(e is not None for e in end):
                break
            pick = (top.masked_fill(is_end, -math.inf) + noise[:, f, 0]).argmax(-1, keepdim=True)
            cb0 = ix.gather(1, pick).squeeze(-1)
            hist = t.cat([hist[:, 1:], cb0[:, None]], 1)
            fr = self._depth(h, cb0, noise[:, f])
            frames.append(fr)
            see = (real & (slots[None] <= P + f))[:, None, None]
            h = self._backbone(self.m.audio_in.norm(self._sum(fr))[:, None].to(self.dt), P + f, (n + f)[:, None], see, kv)[:, -1]
        codes = t.stack(frames, -1)                                        # (B, 32, F)
        F = codes.shape[-1]
        pad = t.zeros(B, LEVELS, math.ceil(F / 32) * 32 - F, device=dev, dtype=codes.dtype)
        audio = self.mimi.decode(t.cat([codes, pad], -1)).audio_values[:, 0].float().cpu().numpy()
        hop = int(SR / FPS)  # Mimi's decoder is causal, so the padding cannot change what comes before it
        return [(audio[i, :(end[i] or F) * hop], why[i]) for i in range(B)]

    def _sum(self, fr):
        a = self.m.audio_in
        return a.table(fr + self.torch.arange(LEVELS, device=self.dev) * a.n_codes).sum(1) / math.sqrt(LEVELS)


def main() -> int:
    import soundfile as sf
    job = json.loads(Path(sys.argv[1]).read_text())
    todo = [k for k in job["takes"] if not Path(k["wav"]).exists()]
    if not todo:
        return 0
    t0 = time.time()
    m = Maya()
    print(f"Maya 2 Native running on {m.dev}, loaded in {time.time() - t0:.0f}s; {len(todo)} takes to make", flush=True)
    todo.sort(key=lambda k: m.limits(k["text"], k["voice"])[2])  # similar lengths together: little waiting
    t0, made = time.time(), 0.0
    parent = os.getppid()
    for a in range(0, len(todo), job["batch"]):
        if os.getppid() != parent:
            return 1  # the build was killed: do not go on alone beside the next one
        part = todo[a:a + job["batch"]]
        for k, (w, why) in zip(part, m.batch(part)):
            p = Path(k["wav"])
            p.parent.mkdir(parents=True, exist_ok=True)
            tmp = p.with_suffix(".part")
            sf.write(tmp, w, SR, subtype="FLOAT", format="WAV")
            p.with_suffix(".stop").write_text(why)
            tmp.replace(p)
            made += len(w) / SR
        if m.dev == "mps":
            m.torch.mps.empty_cache()  # give the batch's buffers back: lengths differ from batch to batch
        el = time.time() - t0
        print(f"  {a + len(part)}/{len(todo)} takes, {made:.0f}s of speech in {el:.0f}s", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
