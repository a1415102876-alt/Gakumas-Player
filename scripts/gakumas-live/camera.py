"""Export the live camera of a Gakumas live (gakumas-camera/1).

How the game drives it (tln_live_<live>, director "Camera"):
- A CinemachineTrack holds one CinemachineShot per cut; each shot's VirtualCamera is an
  exposed reference to CameraRoot/<cut name>, a CinemachineVirtualCamera with no Follow
  or LookAt, so the live camera simply takes that object's pose.
- An AnimationTrack per cut, bound to the same object, plays mot_live_<live>_in_c_NNN:
  streamed curves for the local position/rotation, Camera.m_FocalLength and the virtual
  camera's m_Lens.FocalLength (scale is constant). Depth of field focuses on the
  VLCinemachineFocusPoint target (e.g. VirtualActor_00/Head) plus its static offset.
- The brain camera is a physical camera: field of view = 2·atan(sensor height / 2 / focal).
"""

from __future__ import annotations

import math

from anim_clip import Clip
from timeline import director_name, exposed_references, find_directors, track_bindings
from unity_assets import AssetSet

ANIMATION_TRACK = "UnityEngine.Timeline.AnimationTrack"
CINEMACHINE_TRACK = "CinemachineTrack"  # Cinemachine 2 declares it without a namespace
CINEMACHINE_TRACK_ALT = "Cinemachine.Timeline.CinemachineTrack"


# ---- quaternion / transform helpers (Unity convention: xyzw, left-handed) -------------
def quat_mul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return [aw * bx + ax * bw + ay * bz - az * by,
            aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw,
            aw * bw - ax * bx - ay * by - az * bz]


def quat_rotate(q, v):
    x, y, z, w = q
    vx, vy, vz = v
    # v' = v + 2w(q×v) + 2 q×(q×v)
    cx, cy, cz = y * vz - z * vy, z * vx - x * vz, x * vy - y * vx
    cx2, cy2, cz2 = y * cz - z * cy, z * cx - x * cz, x * cy - y * cx
    return [vx + 2 * (w * cx + cx2), vy + 2 * (w * cy + cy2), vz + 2 * (w * cz + cz2)]


def compose(parent, child):
    """World pose = parent ∘ child; poses are (position, rotation, scale)."""
    p_pos, p_rot, p_scale = parent
    c_pos, c_rot, c_scale = child
    scaled = [c_pos[i] * p_scale[i] for i in range(3)]
    position = [p_pos[i] + r for i, r in enumerate(quat_rotate(p_rot, scaled))]
    return position, quat_mul(p_rot, c_rot), [p_scale[i] * c_scale[i] for i in range(3)]


def angle_between(a, b) -> float:
    dot = abs(sum(x * y for x, y in zip(a, b)))
    return math.degrees(2 * math.acos(min(1.0, dot)))


# ---- extraction -----------------------------------------------------------------------
def script_field_names(assets: AssetSet, game_object) -> list[str]:
    """Field names of the MonoBehaviours on an object (flattened 'a.b'), for CRC32 matching."""
    names = []
    for component in assets.components(game_object):
        if component.type.name != "MonoBehaviour":
            continue
        stack = [("", assets.tree(component))]
        while stack:
            prefix, node = stack.pop()
            for key, value in node.items():
                full = prefix + key
                names.append(full)
                if isinstance(value, dict) and not ({"m_FileID", "m_PathID"} <= set(value)):
                    stack.append((full + ".", value))
    return names


def iter_tracks(assets: AssetSet, timeline):
    stack = list(reversed(assets.tree(timeline).get("m_Tracks", [])))
    owner_stack = [timeline] * len(stack)
    while stack:
        pptr, owner = stack.pop(), owner_stack.pop()
        track = assets.resolve(pptr, owner)
        if track is None:
            continue
        yield track
        children = assets.tree(track).get("m_Children", [])
        stack.extend(reversed(children))
        owner_stack.extend([track] * len(children))


def collect(assets: AssetSet, bundle: str) -> dict:
    director = next((d for d in find_directors(assets, bundle) if director_name(assets, d) == "Camera"), None)
    if director is None:
        raise RuntimeError("no 'Camera' PlayableDirector in " + bundle)
    timeline = assets.resolve(assets.tree(director).get("m_PlayableAsset"), director)
    bindings = track_bindings(assets, director)
    exposed = exposed_references(assets, director)
    cuts, shots = [], []
    for track in iter_tracks(assets, timeline):
        kind = assets.script_name(track)
        tree = assets.tree(track)
        if kind == ANIMATION_TRACK:
            bound = bindings.get((id(track.assets_file), track.path_id))
            game_object = assets.game_object(bound)
            if game_object is None or tree.get("m_Muted"):
                continue
            field_names = script_field_names(assets, game_object)
            for clip in tree.get("m_Clips", []):
                playable = assets.resolve(clip.get("m_Asset"), track)
                anim = assets.resolve(assets.tree(playable).get("m_Clip"), playable) if playable is not None else None
                if anim is None:
                    continue
                decoded = Clip(assets.tree(anim))
                decoded.name_attributes(field_names)
                cuts.append({"start": float(clip["m_Start"]), "duration": float(clip["m_Duration"]),
                             "clip_in": float(clip.get("m_ClipIn", 0.0)), "time_scale": float(clip.get("m_TimeScale", 1.0)) or 1.0,
                             "clip": decoded, "object": game_object, "path": assets.path(game_object)})
        elif kind in (CINEMACHINE_TRACK, CINEMACHINE_TRACK_ALT) and not tree.get("m_Muted"):
            for clip in tree.get("m_Clips", []):
                shot = assets.resolve(clip.get("m_Asset"), track)
                vcam = None
                if shot is not None:
                    reference = assets.tree(shot).get("VirtualCamera", {})
                    vcam = exposed.get(int(reference.get("exposedName", 0))) or assets.resolve(reference.get("defaultValue"), shot)
                shots.append({"start": float(clip["m_Start"]), "duration": float(clip["m_Duration"]),
                              "ease_in": float(clip.get("m_EaseInDuration", 0.0)), "blend_in": float(clip.get("m_BlendInDuration", 0.0)),
                              "path": assets.path(vcam) if vcam is not None else None, "vcam": vcam})
    cuts.sort(key=lambda c: c["start"])
    shots.sort(key=lambda s: s["start"])
    return {"director": director, "cuts": cuts, "shots": shots}


def lens_of(assets: AssetSet, game_object) -> dict:
    vcam = assets.component(game_object, script="Cinemachine.CinemachineVirtualCamera")
    lens = assets.tree(vcam).get("m_Lens", {}) if vcam is not None else {}
    # A vcam can carry several VLCinemachineFocusPoint extensions (hski-001: two each, often the
    # first without a target). One without a target leaves focalPoint not overridden, so the one
    # with a target decides.
    focus, focus_tree, target = None, {}, None
    for component in assets.components(game_object):
        if component.type.name != "MonoBehaviour" or assets.script_name(component) != "VL.VLCinemachineFocusPoint":
            continue
        tree = assets.tree(component)
        if not tree.get("m_Enabled", 1):
            continue
        resolved = assets.resolve(tree.get("target"), component)
        if focus is None or (target is None and resolved is not None):
            focus, focus_tree, target = component, tree, resolved
    out = {
        "near": lens.get("NearClipPlane"), "far": lens.get("FarClipPlane"), "dutch": lens.get("Dutch"),
        "lens_shift": [lens.get("LensShift", {}).get("x", 0.0), lens.get("LensShift", {}).get("y", 0.0)],
        "focus_target": assets.path(target) if target is not None else None,
        "focus_offset": focus_tree.get("offset"),
    }
    # Targets other than the idol (PostEffect/Dof_Target/..., a light): their rest world
    # position (Unity space). VLCinemachineFocusPoint sets VLDOF.focalPoint to
    # |camera - target| + offset; with no target the volume's own focalPoint stays.
    if target is not None and not out["focus_target"].startswith("VirtualActor"):
        from equipment import Hierarchy
        transform = target if target.type.name in ("Transform", "RectTransform") else assets.transform(target)
        world = Hierarchy(assets).world(transform)
        out["focus_position"] = [round(world[i][3], 5) for i in range(3)]
    return out


def pick_cut(cuts: list[dict], shot: dict | None, t: float):
    """The cut animating the live virtual camera at time t."""
    candidates = [c for c in cuts if c["start"] - 1e-6 <= t < c["start"] + c["duration"] + 1e-6]
    if shot is not None and shot["path"]:
        same = [c for c in candidates if c["path"] == shot["path"]]
        if same:
            return same[-1]
    return candidates[-1] if candidates else None


def build_camera(assets: AssetSet, bundle: str, fps: int = 60, sensor=(56.4, 24.0), sensor_source="default") -> tuple[dict, dict]:
    data = collect(assets, bundle)
    cuts, shots = data["cuts"], data["shots"]
    end = max([c["start"] + c["duration"] for c in cuts] + [s["start"] + s["duration"] for s in shots] + [0.0])
    frame_count = int(math.ceil(end * fps)) + 1
    parents = {}
    for cut in cuts:
        chain = assets.parent_chain(cut["object"])[1:]  # parents only, child -> root
        pose = ([0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 1.0], [1.0, 1.0, 1.0])
        for link in reversed(chain):
            pose = compose(pose, (link["position"], link["rotation"], link["scale"]))
        parents[cut["path"]] = pose
    cut_index = {id(c): i for i, c in enumerate(cuts)}
    positions, rotations, focal, focus_offset, frame_cut = [], [], [], [], []
    issues = {"frames_without_cut": 0, "shots_without_matching_cut": 0, "clips_with_curve_mismatch": 0}
    shot_cursor = 0
    previous = None
    for frame in range(frame_count):
        t = frame / fps
        while shot_cursor + 1 < len(shots) and shots[shot_cursor + 1]["start"] <= t + 1e-6:
            shot_cursor += 1
        shot = shots[shot_cursor] if shots and shots[shot_cursor]["start"] <= t + 1e-6 else None
        cut = pick_cut(cuts, shot, t)
        if cut is None:
            issues["frames_without_cut"] += 1
            if previous is None:
                positions += [0.0, 0.0, 0.0]; rotations += [0.0, 0.0, 0.0, 1.0]; focal.append(50.0); focus_offset.append(0.0); frame_cut.append(-1)
            else:
                positions += previous[0]; rotations += previous[1]; focal.append(previous[2]); focus_offset.append(previous[3]); frame_cut.append(previous[4])
            continue
        clip = cut["clip"]
        local_t = (t - cut["start"]) * cut["time_scale"] + cut["clip_in"]
        pos_b = clip.binding(4, "localPosition")
        rot_b = clip.binding(4, "localRotation")
        scl_b = clip.binding(4, "localScale")
        foc_b = clip.binding(20, "m_FocalLength")
        off_b = clip.binding(114, "m_Lens.FocalLength")
        local = (clip.evaluate(pos_b, local_t) if pos_b else [0.0, 0.0, 0.0],
                 clip.evaluate(rot_b, local_t) if rot_b else [0.0, 0.0, 0.0, 1.0],
                 clip.evaluate(scl_b, local_t) if scl_b else [1.0, 1.0, 1.0])
        world_pos, world_rot, _ = compose(parents[cut["path"]], local)
        f = clip.evaluate(foc_b, local_t)[0] if foc_b else 50.0
        o = clip.evaluate(off_b, local_t)[0] if off_b else f
        index = cut_index[id(cut)]
        previous = ([round(v, 6) for v in world_pos], [round(v, 7) for v in world_rot], round(f, 5), round(o, 5), index)
        positions += previous[0]; rotations += previous[1]; focal.append(previous[2]); focus_offset.append(previous[3]); frame_cut.append(index)
    for shot in shots:
        if not any(c["path"] == shot["path"] for c in cuts):
            issues["shots_without_matching_cut"] += 1
    issues["clips_with_curve_mismatch"] = sum(1 for c in cuts if c["clip"].curve_mismatch)
    unnamed = sorted({b.attribute for c in cuts for b in c["clip"].bindings if not b.attribute_name})
    camera = {
        "format": "gakumas-camera/1",
        "space": "unity",  # left-handed, metres; the player converts to glTF/three.js
        "fps": fps,
        "duration": round(end, 6),
        "frame_count": frame_count,
        "sensor_size": list(sensor),
        "sensor_source": sensor_source,
        "fov_rule": "vertical_fov = 2*atan(sensor_size[1] / 2 / focal_length)",
        "cuts": [{"index": i, "start": round(c["start"], 6), "end": round(c["start"] + c["duration"], 6),
                  "clip": c["clip"].name, "object": c["path"], **lens_of(assets, c["object"])} for i, c in enumerate(cuts)],
        "shots": [{"start": round(s["start"], 6), "end": round(s["start"] + s["duration"], 6), "camera": s["path"],
                   "blend_in": s["blend_in"], "ease_in": s["ease_in"]} for s in shots],
        "frames": {"cut": frame_cut, "position": positions, "rotation": rotations,
                   "focal_length": focal, "vcam_focal_length": focus_offset},
    }
    report = {"cuts": len(cuts), "shots": len(shots), "frames": frame_count, "issues": issues,
              "unnamed_attributes": unnamed,
              "bindings_example": cuts[0]["clip"].describe_bindings() if cuts else []}
    return camera, report


def find_sensor(assets: AssetSet) -> tuple[list[float], str] | None:
    """Physical sensor size of a Camera component in the loaded bundles, if any uses one."""
    for obj in assets.objects():
        if obj.type.name != "Camera":
            continue
        tree = assets.tree(obj)
        size = tree.get("m_SensorSize")
        if tree.get("m_projectionMatrixMode") == 2 and size:  # physical camera
            return [float(size["x"]), float(size["y"])], f"Camera on {assets.path(obj)}"
    return None
