"""Mouth movement from the real voice. lips.py <lesson.json> <media dir> <scene> <out clips.json>
Loudness opens the jaw; the balance of low and high vowel energy makes the mouth round (o, u) or wide (e, i)."""
import json, subprocess, sys
import numpy as np
lesson, media, scene, out = sys.argv[1:5]; SR, FPS = 16000, 24
sc = next(s for s in json.load(open(lesson))["scenes"] if s["id"] == scene)
clips = [dict(name="auto-listen", kind="listen", T=5.0, frames=120, car=1, line=None, variant=None)]
def smooth(x, up, down):
    y = np.zeros_like(x); v = 0.
    for i, a in enumerate(x): v += (a - v) * (up if a > v else down); y[i] = v
    return y
for var, v in sc["variants"].items():
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f"{media}/{v['audio']}", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    a = np.frombuffer(raw, np.float32)
    for i, line in enumerate(sc["lines"]):
        if line["role"] == "passenger": continue
        t0, t1 = v["cues"][i]; T = t1 - t0; n = round(T * FPS); win = np.hanning(800); f = np.fft.rfftfreq(1024, 1 / SR); E = np.zeros((n, 4))
        for k in range(n):
            c = int((t0 + k / FPS + 0.015) * SR); x = a[max(0, c - 400): c + 400]; x = np.pad(x, (0, 800 - len(x))) * win; p = np.abs(np.fft.rfft(x, 1024)) ** 2
            E[k] = [p[(f > 150) & (f < 4000)].sum(), p[(f > 250) & (f < 650)].sum(), p[(f > 650) & (f < 1150)].sum(), p[(f > 1700) & (f < 2900)].sum()]
        rms = np.sqrt(E[:, 0]); ref = np.percentile(rms, 92) or 1; loud = np.clip(rms / ref, 0, 1.15)
        a_like = E[:, 2] / (E[:, 1:].sum(1) + 1e-9); bright = np.log10((E[:, 3] + 1e-6) / (E[:, 1] + E[:, 2] + 1e-6)); voiced = loud > 0.12
        med = np.median(bright[voiced]); wide = np.clip((bright - med) / 0.7, -1, 1) * np.clip(loud * 2, 0, 1)
        op = np.clip((loud - 0.10) / 0.9, 0, 1) ** 0.8 * (0.50 + 0.85 * np.clip(a_like * 1.6, 0, 1)); op = smooth(op, 0.85, 0.62); wide = smooth(wide + 1, 0.6, 0.6) - 1; wide[0:1] = 0
        e = np.clip(np.minimum(np.arange(n), np.arange(n)[::-1]) / 2.5, 0, 1); op, wide = op * e, wide * e
        clips.append(dict(name=f"{scene}-{var}-{i}", kind="talk", T=n / FPS, frames=n, line=i, variant=var, cue=[t0, t1], seed=i * 1.3 + 0.4, car=1 if i % 4 == 1 else -1, no=line["hi"].startswith("नहीं"),
                          nod={1: 1.55, 7: 0.9}.get(i), track=[[round(float(x), 3), round(float(y), 3), round(float(z), 3)] for x, y, z in zip(op, wide, smooth(loud, .4, .15))]))
        lag = [np.corrcoef(op[max(0, d):n + min(0, d)], loud[max(0, -d):n - max(0, d)])[0, 1] for d in range(-3, 4)]
        print(clips[-1]["name"], n, "frames; open mean %.2f max %.2f; closed %.0f%%; best lag %+d frames (r=%.2f)" % (op.mean(), op.max(), 100 * (op < .06).mean(), int(np.argmax(lag)) - 3, max(lag)))
json.dump(clips, open(out, "w"))
