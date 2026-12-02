"""Actor motion binaries from the motion workbench's Unity Humanoid bake.

tools/gakumas-motion-workbench bakes a Humanoid clip onto the idol's own Avatar and
writes samples.json: per 30 fps frame, the Unity local transform of every bone path.
The web player wants 60 fps float32 frames, the layout live-player.js already reads:
    [hips.x, hips.y, hips.z, (bone.x, bone.y, bone.z, bone.w) * len(bones)]
in Unity coordinates (the player mirrors X). Only the 52 Humanoid bones are written, so
hair, skirt and helper bones stay with the player's secondary motion.
"""

from __future__ import annotations

import json
import math
import struct
from pathlib import Path

HUMAN_BONES = (
    ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head"]
    + [f"{side}{name}" for side in ("Left", "Right") for name in ("Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot", "ToeBase")]
    + [f"{side}Hand{finger}{n}" for side in ("Left", "Right") for finger in ("Thumb", "Index", "Middle", "Ring", "Pinky") for n in (1, 2, 3)]
)


def slerp(a, b, t):
    dot = sum(x * y for x, y in zip(a, b))
    if dot < 0:
        b = [-v for v in b]
        dot = -dot
    if dot > 0.9995:
        out = [x + (y - x) * t for x, y in zip(a, b)]
    else:
        theta = math.acos(min(1.0, dot))
        s = math.sin(theta)
        wa, wb = math.sin((1 - t) * theta) / s, math.sin(t * theta) / s
        out = [x * wa + y * wb for x, y in zip(a, b)]
    n = math.sqrt(sum(v * v for v in out)) or 1.0
    return [v / n for v in out]


def leaf(path: str) -> str:
    return path.rsplit("/", 1)[-1]


def build_motion(samples_path: Path, rest_path: Path, out_path: Path, fps: int = 60, frame_count: int | None = None) -> dict:
    samples = json.loads(Path(samples_path).read_text(encoding="utf-8"))
    paths = samples["paths"]
    rate = float(samples.get("frameRate", 30.0))
    frames = samples["frames"]
    by_leaf = {}
    for index, path in enumerate(paths):
        if path.startswith("Reference/") and leaf(path) in HUMAN_BONES and leaf(path) not in by_leaf:
            by_leaf[leaf(path)] = index
    bones = [name for name in HUMAN_BONES if name in by_leaf]
    missing = [name for name in HUMAN_BONES if name not in by_leaf]
    hips = by_leaf["Hips"]
    source_duration = (len(frames) - 1) / rate
    count = frame_count or int(math.floor(source_duration * fps)) + 1

    def pose(i):
        bones_row = frames[i]["bones"]
        p = bones_row[hips]["position"]
        rotations = []
        for name in bones:
            r = bones_row[by_leaf[name]]["rotation"]
            rotations.append([r["x"], r["y"], r["z"], r["w"]])
        return [p["x"], p["y"], p["z"]], rotations

    out = bytearray()
    for f in range(count):
        x = min(f / fps * rate, len(frames) - 1)
        i = int(math.floor(x))
        j = min(i + 1, len(frames) - 1)
        t = x - i
        pa, ra = pose(i)
        pb, rb = pose(j) if j != i else (pa, ra)
        values = [pa[k] + (pb[k] - pa[k]) * t for k in range(3)]
        for qa, qb in zip(ra, rb):
            values += slerp(qa, qb, t)
        out += struct.pack(f"<{len(values)}f", *values)
    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    Path(out_path).write_bytes(bytes(out))

    rest_hips = None
    if rest_path and Path(rest_path).is_file():
        rest = json.loads(Path(rest_path).read_text(encoding="utf-8"))
        rest_paths = rest.get("paths", [])
        if "Reference/Hips" in rest_paths:
            p = rest["bones"][rest_paths.index("Reference/Hips")]["position"]
            rest_hips = [p["x"], p["y"], p["z"]]
    return {"bones": bones, "missing_bones": missing, "frames": count, "fps": fps,
            "source_frames": len(frames), "source_rate": rate, "rest_hips": rest_hips,
            "bytes": len(out), "clip": samples.get("clipName")}
