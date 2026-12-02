"""Actor slots of a Gakumas live: root placement and the motions each slot plays.

Director "Actor" (MasterTimeline/Actor) has MotionDefinePlayerTimelineTracks:
- "ActorLayout" plays the layout motion (Campus.Common.LayoutMotionDefine,
  bundle mot_live_<live>_in_layout). Its base clip animates ActorLayout/Actor_NN
  (localPosition / localEulerAngles); CampusActorLayout pins each idol's root to her slot.
- "Actor_NN" plays the idol's motion (VL.ActorMotionDefine, bundle
  mot_live_chr_<idol>_<live>_00_in): baseAnimation (_b, Humanoid body) and
  faceAnimation (_f). The body is baked by the motion workbench (Unity Humanoid
  bake onto the idol's avatar); here we only record which clips to use.
"""

from __future__ import annotations

import math
import zlib

from anim_clip import Clip
from timeline import director_name, find_directors, track_bindings
from unity_assets import AssetSet

MOTION_TRACK = "VL.Animation.Timeline.MotionDefinePlayerTimelineTrack"


def _clip_from_define(assets: AssetSet, define, field: str):
    """baseAnimation / faceAnimation are structs {clip, customClip, mask, bindings, ...}."""
    if define is None:
        return None
    value = assets.tree(define).get(field)
    if isinstance(value, dict) and "clip" in value:
        value = value["clip"]
    clip = assets.resolve(value, define)
    return clip if clip is not None and clip.type.name == "AnimationClip" else None


def collect_actor_tracks(assets: AssetSet, bundle: str) -> list[dict]:
    director = next((d for d in find_directors(assets, bundle) if director_name(assets, d) == "Actor"), None)
    if director is None:
        return []
    timeline = assets.resolve(assets.tree(director).get("m_PlayableAsset"), director)
    bindings = track_bindings(assets, director)
    rows = []
    for pptr in assets.tree(timeline).get("m_Tracks", []):
        track = assets.resolve(pptr, timeline)
        if track is None or assets.script_name(track) != MOTION_TRACK:
            continue
        tree = assets.tree(track)
        bound = bindings.get((id(track.assets_file), track.path_id))
        for clip in tree.get("m_Clips", []):
            asset = assets.resolve(clip.get("m_Asset"), track)
            define = assets.resolve(assets.tree(asset).get("motion"), asset) if asset is not None else None
            rows.append({
                "track": tree.get("m_Name", ""),
                "binding": assets.path(bound) if bound is not None else None,
                "start": float(clip["m_Start"]), "duration": float(clip["m_Duration"]),
                "speed": float(clip.get("m_TimeScale", 1.0)),
                "clip_in": float(clip.get("m_ClipIn", 0.0)),
                "define": define,
                "define_name": assets.name(define) if define is not None else None,
                "define_type": assets.script_name(define) if define is not None else None,
            })
    return rows


def euler_to_yaw(euler: list[float]) -> float:
    return float(euler[1]) if euler else 0.0


def build_actors(assets: AssetSet, bundle: str, fps: int, duration: float) -> tuple[list[dict], dict]:
    tracks = collect_actor_tracks(assets, bundle)
    layout = next((t for t in tracks if t["track"] == "ActorLayout"), None)
    layout_clip = _clip_from_define(assets, layout["define"], "baseAnimation") if layout else None
    decoded = Clip(assets.tree(layout_clip)) if layout_clip is not None else None
    frame_count = int(math.ceil(duration * fps)) + 1
    actors, issues = [], []
    for track in tracks:
        if not track["track"].startswith("Actor_") or track["track"] == "ActorLayout":
            continue
        slot = track["track"]
        body = _clip_from_define(assets, track["define"], "baseAnimation")
        face = _clip_from_define(assets, track["define"], "faceAnimation")
        actor = {
            "slot": slot,
            "motion_define": track["define_name"],
            "motion_bundle": None,
            "body_clip": assets.name(body) if body is not None else None,
            "face_clip": assets.name(face) if face is not None else None,
            "start": track["start"], "clip_in": track["clip_in"], "speed": track["speed"],
        }
        if track["define"] is None:
            issues.append(f"{slot}: motion define is in a bundle that was not loaded")
        if decoded is not None:
            path_hash = zlib.crc32(slot.encode())
            pos_b = decoded.binding(4, "localPosition", path_hash)
            eul_b = decoded.binding(4, "localEulerAngles", path_hash)
            positions, yaws = [], []
            for frame in range(frame_count):
                t = frame / fps - (layout["start"] if layout else 0.0) + (layout["clip_in"] if layout else 0.0)
                p = decoded.evaluate(pos_b, t) if pos_b else [0.0, 0.0, 0.0]
                e = decoded.evaluate(eul_b, t) if eul_b else [0.0, 0.0, 0.0]
                positions += [round(v, 6) for v in p]
                yaws.append(round(euler_to_yaw(e), 5))
            actor["root"] = {"space": "unity", "fps": fps, "position": positions, "yaw": yaws,
                             "layout_clip": decoded.name, "animated": bool(pos_b or eul_b)}
        actors.append(actor)
    report = {"tracks": [{k: v for k, v in t.items() if k != "define"} for t in tracks], "issues": issues}
    return actors, report
