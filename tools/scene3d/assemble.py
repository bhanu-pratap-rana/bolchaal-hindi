"""Write clips.json, check every clip, and join one conversation into a preview with its audio.
Usage: assemble.py <dir with motion.json and the clips> <scene audio mp3> <variant>"""
import json, os, subprocess, sys
import numpy as np
D, AUDIO, V = sys.argv[1:4]
W, H, FPS, FADE = 1280, 720, 24, 6
motion = json.load(open(f"{D}/motion.json"))

def probe(p, what):
    return json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-count_frames", "-show_entries", what, "-of", "json", p]))

def frames(name):
    raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", f"{D}/{name}.mp4", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])
    return np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)

diff = lambda a, b: float(np.abs(a.astype(np.int16) - b).mean())
still = np.frombuffer(subprocess.check_output(["ffmpeg", "-v", "error", "-i", f"{D}/auto-still.png", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]), np.uint8).reshape(H, W, 3)
out, bad, cache = [], [], {}
for c in motion:
    n, p = c["name"], f"{D}/{c['name']}.mp4"
    i = probe(p, "stream=codec_name,codec_type,width,height,pix_fmt,avg_frame_rate,nb_read_frames:format=duration")
    s, f = i["streams"], frames(n)
    head = open(p, "rb").read(200000); fast = 0 <= head.find(b"moov") < (head.find(b"mdat") if b"mdat" in head else 1 << 60)
    size, d0, d1 = os.path.getsize(p), diff(f[0], still), diff(f[-1], still)
    steps = [diff(f[k], f[k + 1]) for k in range(len(f) - 1)]
    want = c["cue"][1] - c["cue"][0] if c.get("cue") else c["T"]
    ok = len(s) == 1 and s[0]["codec_name"] == "h264" and s[0]["pix_fmt"] == "yuv420p" and s[0]["avg_frame_rate"] == "24/1" and len(f) == c["frames"] and size < 1.5e6 and fast and abs(len(f) / FPS - want) <= 1 / FPS and d0 < 3
    if not ok: bad.append(n)
    print(f"{'ok ' if ok else 'BAD'} {n:12} {len(f):4} frames {len(f)/FPS:.3f}s cue {want:.3f}s {size/1e3:.0f} kB  first-still {d0:.2f} last-still {d1:.2f} join {diff(f[-1], f[0]):.2f} step median {np.median(steps):.2f} max {max(steps):.2f}")
    out.append({"file": n + ".mp4", "line": c["line"], "variant": c["variant"], "duration": round(len(f) / FPS, 3), **({"cue": c["cue"]} if c.get("cue") else {"loop": True})})
    if n == "auto-listen" or c["variant"] == V: cache[n] = f
json.dump({"scene": "d08s2", "still": "auto-still.png", "fps": FPS, "width": W, "height": H, "clips": out}, open(f"{D}/clips.json", "w"), indent=1)

total = round(float(probe(AUDIO, "format=duration")["format"]["duration"]) * FPS)
L, seq = cache["auto-listen"], [None] * total
for c in motion:
    if c["variant"] == V:
        a = round(c["cue"][0] * FPS)
        for k in range(c["frames"]):
            if a + k < total: seq[a + k] = (c["name"], k)
enc = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", AUDIO, "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", f"{D}/auto-preview.mp4"], stdin=subprocess.PIPE)
g = 0  # position inside the listening loop; restarts at rest after each spoken line
for k in range(total):
    if seq[k]: im = cache[seq[k][0]][seq[k][1]]; g = 0
    else:
        im = L[g % len(L)]; g += 1
        left = next((j for j in range(1, FADE + 1) if k + j < total and seq[k + j]), 0)
        if left:  # ease back to the rest pose just before the driver speaks
            w = 1 - left / (FADE + 1); im = (im * (1 - w) + still * w).round().astype(np.uint8)
    enc.stdin.write(im.tobytes())
enc.stdin.close(); enc.wait()
print("preview", total, "frames,", os.path.getsize(f"{D}/auto-preview.mp4") // 1000, "kB"); print("problems:", bad or "none")
