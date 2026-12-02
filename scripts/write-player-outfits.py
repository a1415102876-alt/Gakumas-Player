"""Write the Player's outfit-manifest.json: every costume of an outfit export batch,
with the size and SHA-256 of each file the Player downloads for it.

usage: python write-player-outfits.py <batch dir> <stage dir> <player dir>

The Player merges this file into library.json / resource-manifest.json at load time
(outfit-library.js), so a costume key such as "hski-cstm-0002" works as a Beat costume
and in the Live cast panel. Files are published on R2 under
  outfits/<key>/<key>.glb, outfits/<key>/Texture2D/<file>          (the batch's models/)
  secondary-motion-profiles/bundle-derived/<file>                  (the Stage's profiles)
Only the texture kinds the Player loads for GLB models are listed (see gakumas-materials.js).
"""

import hashlib
import json
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

batch, stage, player = (Path(arg) for arg in sys.argv[1:4])
models = json.loads((batch / "index.json").read_text(encoding="utf-8"))["models"]
stage_rows = json.loads((stage / "secondary-motion-manifest.json").read_text(encoding="utf-8"))["models"]
by_hash = {row["glbSha256"].lower(): row for row in stage_rows if row.get("matchGlbHash") and row.get("glbSha256")}

# gakumas-materials.js: textureDescriptor() and GAKUMAS_ACTIVE_TEXTURE_KINDS
KINDS = {"sdw": "shade", "shade": "shade", "def": "def", "rmp": "ramp", "ramp": "ramp", "toon": "ramp",
         "hhl": "highlight", "sph": "highlight", "highlight": "highlight", "hl": "highlight", "rma": "rampAdd"}
SUFFIX = re.compile(r"^(.*?)[_-](col_alp|col|sdw|shade|def|rmp|ramp|toon|hhl|sph|highlight|hl|rma|lyr|aniso|anisotropic)"
                    r"(?:_[a-z0-9]+)?(?:\.(?:png|jpe?g|webp))?$")


def active_texture(name):
    match = SUFFIX.match(name.lower())
    return bool(match and match.group(2) in KINDS)


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def describe(model):
    key = model["key"]
    folder = batch / "models" / key
    glb = folder / f"{key}.glb"
    glb_hash = sha256(glb)
    row = by_hash.get(glb_hash)
    if not row:
        raise SystemExit(f"{key}: GLB hash not registered in the Stage manifest (run register-outfit-profiles.py)")
    profile = stage / row["profile"]
    textures = sorted(p for p in (folder / "Texture2D").glob("*") if p.is_file() and active_texture(p.name))
    return {
        "key": key,
        "idol": model["character"],
        "name": model.get("name") or "",
        "glb": [glb.stat().st_size, glb_hash],
        "tex": [[p.name, p.stat().st_size, sha256(p)] for p in textures],
        "profile": [row["profile"].replace("\\", "/").removeprefix("./"), profile.stat().st_size, sha256(profile), row["profileId"]],
    }


started = time.time()
with ThreadPoolExecutor(8) as pool:
    outfits = []
    for index, item in enumerate(pool.map(describe, models), 1):
        outfits.append(item)
        if index % 100 == 0:
            print(f"{index}/{len(models)} hashed ({time.time() - started:.0f} s)", flush=True)

result = {"version": 1, "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "r2Prefix": "outfits", "outfits": outfits}
target = player / "outfit-manifest.json"
target.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
print(f"{len(outfits)} outfits, {sum(len(o['tex']) for o in outfits)} textures -> {target} ({target.stat().st_size / 1024:.0f} KiB)")
