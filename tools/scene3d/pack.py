"""Turn the GLB parts into one binary the renderer reads: smooth normals, material, name. Usage: pack.py <dir with glb>"""
import json, struct, sys
from pathlib import Path
import numpy as np
out = Path(sys.argv[1])
FILES = ["head", "face", "hair", "body", "arm", "auto", "street"]
HARD = {"auto": 38, "street": 30, "face": 60, "head": 80, "hair": 80, "body": 55, "arm": 80}

def read(path):
    b = path.read_bytes(); n = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20:20 + n]); return g, b[20 + n + 8:]
T = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
def acc(g, bin_, i):
    a = g["accessors"][i]; v = g["bufferViews"][a["bufferView"]]; k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    t = np.dtype(T[a["componentType"]]); o = v.get("byteOffset", 0) + a.get("byteOffset", 0); s = v.get("byteStride", t.itemsize * k)
    return np.lib.stride_tricks.as_strided(np.frombuffer(bin_, np.uint8, offset=o)[: s * (a["count"] - 1) + t.itemsize * k].copy(), (a["count"], t.itemsize * k), (s, 1)).copy().view(t).reshape(a["count"], k)
def mat4(nd):
    if "matrix" in nd: return np.array(nd["matrix"], float).reshape(4, 4).T
    m = np.eye(4); q = nd.get("rotation", [0, 0, 0, 1]); x, y, z, w = q
    r = np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
    m[:3, :3] = r * np.array(nd.get("scale", [1, 1, 1])); m[:3, 3] = nd.get("translation", [0, 0, 0]); return m
def normals(p, deg):
    """p: (F,3,3). Normal per corner: neighbours within the angle are averaged by area"""
    fn = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); ln = np.linalg.norm(fn, axis=1, keepdims=True); keep = ln[:, 0] > 1e-9
    p, fn, ln = p[keep], fn[keep], ln[keep]; un = fn / ln
    q = np.round(p.reshape(-1, 3) * 2e3).astype(np.int64); _, vid = np.unique(q, axis=0, return_inverse=True); vid = vid.ravel()
    order = np.argsort(vid, kind="stable"); sv = vid[order]; start = np.searchsorted(sv, np.arange(sv[-1] + 1)); cnt = np.diff(np.append(start, len(sv)))
    face = np.repeat(np.arange(len(p)), 3); res = np.zeros((len(face), 3)); c = np.cos(np.radians(deg)); mine = cnt[vid]
    for k in range(cnt.max()):
        ok = np.nonzero(mine > k)[0]; other = face[order[start[vid[ok]] + k]]
        near = (un[face[ok]] * un[other]).sum(1) > c
        res[ok[near]] += fn[other[near]]
    res /= np.maximum(np.linalg.norm(res, axis=1, keepdims=True), 1e-12)
    return p, res.reshape(-1, 3, 3)

parts, chunks, first = [], [], 0
for f in FILES:
    g, b = read(out / f"{f}.glb")
    def walk(i, m):
        global first
        nd = g["nodes"][i]; m = m @ mat4(nd)
        if "mesh" in nd:
            for pr in g["meshes"][nd["mesh"]]["primitives"]:
                pos = acc(g, b, pr["attributes"]["POSITION"]).astype(float); idx = acc(g, b, pr["indices"]).ravel() if "indices" in pr else np.arange(len(pos))
                w = pos @ m[:3, :3].T + m[:3, 3]; w = np.stack([w[:, 0], -w[:, 2], w[:, 1]], 1)  # glTF y-up back to z-up
                p, n = normals(w[idx].reshape(-1, 3, 3), HARD[f])
                mt = g["materials"][pr["material"]] if "material" in pr else {}; pb = mt.get("pbrMetallicRoughness", {})
                parts.append(dict(file=f, name=nd.get("name") or g["meshes"][nd["mesh"]].get("name"), first=first, count=len(p) * 3, color=pb.get("baseColorFactor", [.8, .8, .8, 1]),
                                  metal=pb.get("metallicFactor", 0), rough=pb.get("roughnessFactor", .6), emit=mt.get("emissiveFactor", [0, 0, 0]), lo=p.min((0, 1)).round(2).tolist(), hi=p.max((0, 1)).round(2).tolist()))
                chunks.append(np.concatenate([p, n], 2).astype(np.float32).reshape(-1, 6)); first += len(p) * 3
        for c in nd.get("children", []): walk(c, m)
    for r in g["scenes"][g.get("scene", 0)]["nodes"]: walk(r, np.eye(4))
np.concatenate(chunks).tofile(out / "scene.bin"); (out / "scene.json").write_text(json.dumps(parts))
print(len(parts), "parts", first // 3, "triangles"); 
for p in parts: print(p["file"], p["name"], p["count"] // 3, p["lo"], p["hi"], [round(c, 2) for c in p["color"]])
