"""Compare camera.json with the live camera recorded by the F9 live capture (frames.jsonl).

The capture reads the camera in CampusActorController.LateUpdate, before Cinemachine
updates it that frame, so the camera pose in capture frame N belongs to the timeline time
of frame N-1. Frames whose two times fall in different cuts are reported separately.

    python validate_camera.py --camera output/gakumas-live/fktn-001/camera.json --capture <capture dir>
"""

from __future__ import annotations

import argparse
import json
import math
import statistics
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from camera import angle_between  # noqa: E402


def sample(camera: dict, t: float):
    """Pose at time t from the 60 fps frames; interpolates only within one cut."""
    fps = camera["fps"]
    frames = camera["frames"]
    count = camera["frame_count"]
    x = max(0.0, min(t * fps, count - 1))
    i = int(math.floor(x))
    j = min(i + 1, count - 1)
    a = x - i
    if frames["cut"][i] != frames["cut"][j]:
        j, a = i, 0.0
    pos = [frames["position"][i * 3 + k] * (1 - a) + frames["position"][j * 3 + k] * a for k in range(3)]
    qa = frames["rotation"][i * 4:i * 4 + 4]
    qb = frames["rotation"][j * 4:j * 4 + 4]
    if sum(p * q for p, q in zip(qa, qb)) < 0:
        qb = [-v for v in qb]
    q = [qa[k] * (1 - a) + qb[k] * a for k in range(4)]
    n = math.sqrt(sum(v * v for v in q)) or 1.0
    q = [v / n for v in q]
    focal = frames["focal_length"][i] * (1 - a) + frames["focal_length"][j] * a
    return pos, q, focal, frames["cut"][i]


def cut_at(camera: dict, t: float) -> int:
    for cut in camera["cuts"]:
        if cut["start"] - 1e-6 <= t < cut["end"] - 1e-6:
            return cut["index"]
    return -1


def stats(values):
    if not values:
        return None
    ordered = sorted(values)
    return {"mean": statistics.fmean(values), "p95": ordered[int(0.95 * (len(ordered) - 1))], "max": ordered[-1]}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--camera", type=Path, required=True)
    parser.add_argument("--capture", type=Path, required=True)
    parser.add_argument("--camera-name", default="Game3DManager")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()

    camera = json.loads(args.camera.read_text(encoding="utf-8"))
    trace = json.loads((args.capture / "trace-objects.json").read_text(encoding="utf-8"))
    cam_index = next(c["i"] for c in trace["cameras"] if c["name"] == args.camera_name)
    dir_index = next(d["i"] for d in trace["directors"] if str(d.get("asset", "")).endswith("_Camera"))
    rows = [json.loads(line) for line in (args.capture / "frames.jsonl").read_text(encoding="utf-8").splitlines() if line]

    pos_err, rot_err, focal_err, fov_err = [], [], [], []
    boundary, skipped, worst = 0, 0, []
    previous_time = None
    for row in rows:
        director = next((d for d in row["directors"] if d["i"] == dir_index), None)
        game = next((c for c in row["cameras"] if c["i"] == cam_index), None)
        if director is None or game is None or "position" not in game:
            skipped += 1
            previous_time = None
            continue
        t_now = director["time"]
        if previous_time is None:
            previous_time = t_now
            continue
        t = previous_time
        previous_time = t_now
        if cut_at(camera, t) != cut_at(camera, t_now):
            boundary += 1
            continue
        pos, rot, focal, cut = sample(camera, t)
        e_pos = math.dist(pos, game["position"])
        e_rot = angle_between(rot, game["rotation"])
        pos_err.append(e_pos)
        rot_err.append(e_rot)
        if game.get("focal_length") is not None:
            focal_err.append(abs(focal - game["focal_length"]))
        if game.get("fov") is not None:
            fov = math.degrees(2 * math.atan(camera["sensor_size"][1] / 2 / focal))
            fov_err.append(abs(fov - game["fov"]))
        worst.append((e_pos, row["frame"], round(t, 4), cut))
    worst.sort(reverse=True)
    result = {
        "capture": str(args.capture),
        "frames_compared": len(pos_err),
        "frames_at_cut_boundary": boundary,
        "frames_skipped": skipped,
        "position_error_m": stats(pos_err),
        "rotation_error_deg": stats(rot_err),
        "focal_error_mm": stats(focal_err),
        "fov_error_deg": stats(fov_err),
        "worst_position_frames": [{"error_m": round(e, 5), "frame": f, "time": t, "cut": c} for e, f, t, c in worst[:8]],
    }
    out = args.out or args.camera.with_name("camera-validation.json")
    out.write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
