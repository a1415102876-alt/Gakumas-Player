"""Animated stage props of a live prefab (doors, moving monitors, camera crane / dolly ...).

Timeline AnimationTracks in the Environment / Other / Effect directors drive Animators on
prefab objects. Their clips animate the bound object (path 0) and children (paths are CRC32 of
the path relative to the Animator). Tracks bound to lights, cameras, actors, the monitor canvas
and Deco beams are handled elsewhere and skipped here; only objects with mesh renderers below
them are exported.

Mixing follows lights.py (Unity Timeline): clips blend in / out, extrapolate (hold), override
child tracks replace what the tracks above them set, and infinite "Recorded" clips are root
motion placed with the track's infinite-clip offset. Each animated transform's world matrix
(glTF, X mirrored) is baked at a fixed rate; the player moves the prefab meshes below it by
world(t) x restWorld^-1.
"""

from __future__ import annotations

import math
import struct
import zlib

from anim_clip import KNOWN_ATTRIBUTES, Clip
from equipment import Hierarchy, mat_mul, quat_matrix, to_gltf
from lights import TimelineClipRow, euler_quat, euler_quat_xyz, quat_euler, quat_mul, quat_rotate
from timeline import director_name, find_directors, track_bindings
from unity_assets import AssetSet

ANIMATION_TRACK = "UnityEngine.Timeline.AnimationTrack"
SKIP_DIRECTORS = {"Camera", "Light", "Gobo", "Actor", "Mob", "Monitor", "Crowd", "AudiencePenlight",
                  "EquipmentController", "MasterTimeline", "Audio", "Subtitle"}
SKIP_PREFIXES = ("RealLight/", "EquipmentReceiver/", "DecoLight/", "Monitor/", "Mob/", "VirtualActor", "PostEffect/",
                 "Gobo/", "Camera", "CM ", "ActorLayout")
RENDERERS = ("MeshRenderer", "SkinnedMeshRenderer")
TRANSFORM_KEYS = {"localPosition": "position", "localRotation": "rotation", "localEulerAngles": "euler", "localScale": "scale"}


def crc32(text: str) -> int:
    return zlib.crc32(text.encode("utf-8"))


class PropLayer:
    """One AnimationTrack (clips or an infinite clip) evaluated for every transform it animates."""

    def __init__(self, assets: AssetSet, track):
        tree = assets.tree(track)
        self.name = assets.name(track)
        self.muted = bool(tree.get("m_Muted", 0))
        self.rows = [TimelineClipRow(assets, track, row) for row in tree.get("m_Clips", [])]
        for row, raw in zip(self.rows, tree.get("m_Clips", [])):
            playable = assets.resolve(raw.get("m_Asset"), track)
            fields = assets.tree(playable) if playable is not None else {}
            position = fields.get("m_Position") or {}
            rotation = fields.get("m_Rotation") or {}
            row.offset_position = [float(position.get(k, 0)) for k in "xyz"]
            row.offset_rotation = [float(rotation.get(k, 0)) for k in "xyzw"] if rotation else [0.0, 0.0, 0.0, 1.0]
            row.remove_start = bool(fields.get("m_RemoveStartOffset", 0))
        infinite = assets.resolve(tree.get("m_InfiniteClip"), track) if not self.rows else None
        self.infinite = _clip(assets, infinite)
        position = tree.get("m_InfiniteClipOffsetPosition") or {}
        euler = tree.get("m_InfiniteClipOffsetEulerAngles") or {}
        self.offset_position = [float(position.get(k, 0)) for k in "xyz"]
        self.offset_rotation = euler_quat([float(euler.get(k, 0)) for k in "xyz"])
        self.time_offset = float(tree.get("m_InfiniteClipTimeOffset", 0) or 0)

    def clips(self):
        if self.infinite is not None:
            yield self.infinite
        for row in self.rows:
            if row.clip is not None:
                yield row.clip

    def paths(self) -> set[int]:
        return {b.path for clip in self.clips() for b in clip.bindings if b.type_id == 4}

    def apply(self, t: float, state: dict) -> None:
        if self.muted:
            return
        if self.infinite is not None:
            values = transform_values(self.infinite, t + self.time_offset)
            root = values.get(0)
            if root:
                place(root, self.offset_position, self.offset_rotation)
            for path, channels in values.items():
                state.setdefault(path, {}).update(channels)
            return
        sums, weights = {}, {}
        for row in self.rows:
            sampled = row.sample(t)
            if sampled is None or sampled[1] <= 0 or row.clip is None:
                continue
            local, weight = sampled
            values = transform_values(row.clip, local, euler_fn=euler_quat_xyz)
            root = values.get(0)
            if root and (row.remove_start or any(row.offset_position) or row.offset_rotation != [0.0, 0.0, 0.0, 1.0]):
                if row.remove_start:
                    start = transform_values(row.clip, row.clip_in).get(0, {})
                    if "position" in root and "position" in start:
                        root["position"] = [a - b for a, b in zip(root["position"], start["position"])]
                place(root, row.offset_position, row.offset_rotation)
            for path, channels in values.items():
                for key, value in channels.items():
                    target = sums.setdefault((path, key), [0.0] * len(value))
                    for i, v in enumerate(value):
                        target[i] += v * weight
                    weights[(path, key)] = weights.get((path, key), 0.0) + weight
        for (path, key), total in sums.items():
            rest = max(0.0, 1.0 - weights[(path, key)])
            channels = state.setdefault(path, {})
            below = channels.get(key)
            channels[key] = [total[i] + rest * (below[i] if below else 0.0) for i in range(len(total))] if below else total


def place(root: dict, offset_position, offset_rotation) -> None:
    if "position" in root:
        rotated = quat_rotate(offset_rotation, root["position"])
        root["position"] = [rotated[i] + offset_position[i] for i in range(3)]
    if "euler" in root:
        root["euler"] = quat_euler(quat_mul(offset_rotation, euler_quat(root["euler"])))
    if "rotation" in root:
        root["rotation"] = quat_mul(offset_rotation, root["rotation"])


def _clip(assets, animation):
    if animation is None or animation.type.name != "AnimationClip":
        return None
    clip = Clip(assets.tree(animation))
    clip.name_attributes(KNOWN_ATTRIBUTES)
    clip.length = float(assets.tree(animation).get("m_MuscleClip", {}).get("m_StopTime", 0.0) or 0.0)
    return clip


def transform_values(clip, t: float, euler_fn=None) -> dict:
    t = min(max(t, 0.0), clip.length) if clip.length > 0 else max(t, 0.0)
    out = {}
    for binding in clip.bindings:
        key = TRANSFORM_KEYS.get(binding.attribute_name)
        if binding.type_id != 4 or key is None:
            continue
        val = list(clip.evaluate(binding, t))
        if key == "euler" and euler_fn is not None:
            # Imported Maya/FBX clips (mot_live_env_*) store localEulerAngles in intrinsic XYZ order.
            out.setdefault(binding.path, {})["rotation"] = euler_fn(val)
        else:
            out.setdefault(binding.path, {})[key] = val
    return out


def _descendants(assets: AssetSet, transform, prefix=""):
    """(relative path, transform) for the transform and everything under it."""
    yield prefix, transform
    for pointer in assets.tree(transform).get("m_Children", []):
        child = assets.resolve(pointer, transform)
        if child is None:
            continue
        name = assets.name(assets.resolve(assets.tree(child).get("m_GameObject"), child))
        yield from _descendants(assets, child, f"{prefix}/{name}" if prefix else name)


def _has_renderer(assets: AssetSet, transform) -> bool:
    for _, node in _descendants(assets, transform):
        game_object = assets.resolve(assets.tree(node).get("m_GameObject"), node)
        if game_object is not None and any(c.type.name in RENDERERS for c in assets.components(game_object)):
            return True
    return False


def _position_followers(assets: AssetSet, hierarchy: Hierarchy, by_crc: dict, animated: list) -> list[dict]:
    """Descendants with a single-source PositionConstraint on one of the animated transforms.
    Unity: world position = source + m_TranslationOffset on the affected axes (weight 1)."""
    by_id = {by_crc[crc][1].path_id: crc for crc in animated}
    out = []
    for crc, (rel, node) in by_crc.items():
        game_object = assets.resolve(assets.tree(node).get("m_GameObject"), node)
        if game_object is None:
            continue
        for component in assets.components(game_object):
            if component.type.name != "PositionConstraint":
                continue
            tree = assets.tree(component)
            if not tree.get("m_Enabled", 1) or not tree.get("m_Active", True) or float(tree.get("m_Weight", 1)) < 0.999:
                continue
            sources = [assets.resolve(row.get("sourceTransform"), component) for row in tree.get("m_Sources", [])
                       if float(row.get("weight", 0)) > 0]
            if len(sources) != 1 or sources[0] is None:
                continue
            source = sources[0] if sources[0].type.name == "Transform" else assets.transform(sources[0])
            if source is None or source.path_id not in by_id:
                continue
            offset = tree.get("m_TranslationOffset") or {}
            rest = tree.get("m_TranslationAtRest") or {}
            out.append({"key": ("follow", crc), "rel": rel, "source": by_id[source.path_id],
                        "rest": hierarchy.world(node),
                        "offset": [float(offset.get(k, 0.0)) for k in "xyz"],
                        "atRest": [float(rest.get(k, 0.0)) for k in "xyz"],
                        "axes": [bool(tree.get(f"m_AffectTranslation{axis}", True)) for axis in "XYZ"]})
    return out


def _two_bone_iks(assets: AssetSet, by_crc: dict) -> list[dict]:
    """Animation Rigging TwoBoneIKConstraints below an animated object (kllj-001 elevator0:
    LeftBase / RightBase -> Middle -> Top tip reach the clip-driven Top, which spreads the
    scissor-lift arms; Geo_Arm is skinned to the Base / Middle bones)."""
    by_id = {node.path_id: crc for crc, (_, node) in by_crc.items()}
    out = []
    for crc, (rel, node) in by_crc.items():
        game_object = assets.resolve(assets.tree(node).get("m_GameObject"), node)
        if game_object is None:
            continue
        for component in assets.components(game_object):
            if component.type.name != "MonoBehaviour" or not assets.script_name(component).endswith("TwoBoneIKConstraint"):
                continue
            tree = assets.tree(component)
            data = tree.get("m_Data") or {}
            if not tree.get("m_Enabled", 1) or float(tree.get("m_Weight", 1)) <= 0:
                continue

            def ref(name):
                target = assets.resolve(data.get(name), component) if isinstance(data.get(name), dict) else None
                if target is not None and target.type.name != "Transform":
                    target = assets.transform(target)
                return by_id.get(target.path_id) if target is not None else None

            bones = {name: ref(f"m_{name.capitalize()}") for name in ("root", "mid", "tip", "target")}
            if None in bones.values():
                continue
            out.append({**bones, "weight": float(tree.get("m_Weight", 1)),
                        "positionWeight": float(data.get("m_TargetPositionWeight", 1)),
                        "maintainOffset": bool(data.get("m_MaintainTargetPositionOffset", 0))})
    return out


def _vsub(a, b):
    return [a[i] - b[i] for i in range(3)]


def _vlen(a):
    return math.sqrt(sum(v * v for v in a))


def _cross(a, b):
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def _axis_angle(axis, angle):
    """3x3 rotation about a unit axis."""
    x, y, z = axis
    c, s = math.cos(angle), math.sin(angle)
    t = 1 - c
    return [[t * x * x + c, t * x * y - s * z, t * x * z + s * y],
            [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
            [t * x * z - s * y, t * y * z + s * x, t * z * z + c]]


def _from_to(a, b):
    la, lb = _vlen(a), _vlen(b)
    if la < 1e-9 or lb < 1e-9:
        return _axis_angle([0, 1, 0], 0)
    a, b = [v / la for v in a], [v / lb for v in b]
    axis = _cross(a, b)
    s = _vlen(axis)
    d = max(-1.0, min(1.0, sum(a[i] * b[i] for i in range(3))))
    if s < 1e-9:
        return _axis_angle([0, 1, 0], 0)  # (anti)parallel: Unity's FromToRotation keeps it
    return _axis_angle([v / s for v in axis], math.atan2(s, d))


def _rotate_world(matrix, rotation, pivot):
    """Rotate a world matrix by a 3x3 world rotation about `pivot`."""
    out = [row[:] for row in matrix]
    for i in range(3):
        for j in range(3):
            out[i][j] = sum(rotation[i][k] * matrix[k][j] for k in range(3))
        out[i][3] = pivot[i] + sum(rotation[i][k] * (matrix[k][3] - pivot[k]) for k in range(3))
    return out


def _triangle_angle(a_len, b_len, c_len):
    """Angle opposite `a_len` (Animation Rigging AnimationRuntimeUtils.TriangleAngle)."""
    if b_len * c_len < 1e-12:
        return 0.0
    return math.acos(max(-1.0, min(1.0, (b_len * b_len + c_len * c_len - a_len * a_len) / (2 * b_len * c_len))))


def _solve_two_bone(root, mid, tip, target, weight=1.0):
    """AnimationRuntimeUtils.SolveTwoBoneIK without hint: bend the mid joint so root->tip matches
    root->target, about the current bend normal, then aim the root. World matrices in / out."""
    a = [root[i][3] for i in range(3)]
    b = [mid[i][3] for i in range(3)]
    c = [tip[i][3] for i in range(3)]
    t = [c[i] + (target[i] - c[i]) * weight for i in range(3)]
    ab, bc, ac, at = _vsub(b, a), _vsub(c, b), _vsub(c, a), _vsub(t, a)
    ab_len, bc_len = _vlen(ab), _vlen(bc)
    old = _triangle_angle(_vlen(ac), ab_len, bc_len)
    new = _triangle_angle(_vlen(at), ab_len, bc_len)
    axis = _cross(ab, bc)
    if _vlen(axis) < 1e-8:
        axis = _cross(at, bc)
    if _vlen(axis) < 1e-8:
        axis = [0.0, 1.0, 0.0]
    length = _vlen(axis)
    axis = [v / length for v in axis]
    bend = _axis_angle(axis, old - new)
    mid2 = _rotate_world(mid, bend, b)
    tip2 = _rotate_world(tip, bend, b)
    aim = _from_to(_vsub([tip2[i][3] for i in range(3)], a), at)
    return _rotate_world(root, aim, a), _rotate_world(mid2, aim, a)


def build_props(assets: AssetSet, bundle: str, duration: float, fps: int = 30):
    hierarchy = Hierarchy(assets)
    targets = {}  # bound game object key -> {path, transform, layers}
    for director in find_directors(assets, bundle):
        if director_name(assets, director) in SKIP_DIRECTORS:
            continue
        timeline = assets.resolve(assets.tree(director).get("m_PlayableAsset"), director)
        if timeline is None:
            continue
        bindings = track_bindings(assets, director)

        def visit(track, bound):
            target = bindings.get((id(track.assets_file), track.path_id))
            if target is not None:
                game_object = assets.game_object(target)
                bound = game_object
            if bound is not None and assets.script_name(track) == ANIMATION_TRACK:
                key = (getattr(bound.assets_file, 'name', ''), bound.path_id)
                entry = targets.get(key)
                if entry is None:
                    entry = {"game_object": bound, "layers": []}
                    targets[key] = entry
                entry["layers"].append(PropLayer(assets, track))
            for pointer in assets.tree(track).get("m_Children", []):
                child = assets.resolve(pointer, track)
                if child is not None:
                    visit(child, bound)

        for pointer in assets.tree(timeline).get("m_Tracks", []):
            track = assets.resolve(pointer, timeline)
            if track is not None:
                visit(track, None)

    frame_count = int(math.floor(duration * fps)) + 1
    nodes, samples, report = [], [], []
    for entry in targets.values():
        game_object = entry["game_object"]
        root_path = assets.path(game_object)
        if root_path.startswith(SKIP_PREFIXES):
            continue
        root = assets.transform(game_object)
        if root is None or not _has_renderer(assets, root):
            continue
        layers = [layer for layer in entry["layers"] if any(True for _ in layer.clips())]
        if not layers:
            continue
        by_crc = {crc32(rel) if rel else 0: (rel, node) for rel, node in _descendants(assets, root)}
        animated = set().union(*(layer.paths() for layer in layers))
        animated = [crc for crc in animated if crc in by_crc]
        if not animated:
            continue
        # Rest local TRS for every animated transform.
        rest = {}
        for crc in animated:
            position, rotation, scale = hierarchy.local(by_crc[crc][1])
            rest[crc] = {"position": position, "rotation": rotation, "scale": scale}
        # Order parents before children so world matrices chain.
        order = sorted(animated, key=lambda crc: by_crc[crc][0].count("/") + (0 if by_crc[crc][0] else -1))
        frames = {crc: [] for crc in order}
        # Meshes that follow an animated transform through a PositionConstraint instead of the
        # hierarchy (kllj-001 elevator0: Geo_Top / Geo_Light follow Top + (0, -1.493, 0) while the
        # clip only moves Top).
        followers = _position_followers(assets, hierarchy, by_crc, animated)
        for follower in followers:
            frames[follower["key"]] = []
        # Two-bone IK chains (bones in the hierarchy at their rest locals, target animated). The
        # target offset is bound at rest (MaintainTargetPositionOffset): tip - target, in the
        # target's frame.
        iks = _two_bone_iks(assets, by_crc)
        for ik in iks:
            for name in ("root", "mid", "tip", "target"):
                ik[f"{name}Rest"] = hierarchy.world(by_crc[ik[name]][1])
            target_rest, tip_rest = ik["targetRest"], ik["tipRest"]
            delta = [tip_rest[i][3] - target_rest[i][3] for i in range(3)] if ik["maintainOffset"] else [0.0] * 3
            # Into the target's local frame (rotation x scale inverse via the 3x3 inverse).
            m = [row[:3] for row in target_rest[:3]]
            det = (m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
                   + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]))
            inverse = [[(m[(j + 1) % 3][(i + 1) % 3] * m[(j + 2) % 3][(i + 2) % 3] - m[(j + 1) % 3][(i + 2) % 3] * m[(j + 2) % 3][(i + 1) % 3]) / det
                        for j in range(3)] for i in range(3)]
            ik["offset"] = [sum(inverse[i][k] * delta[k] for k in range(3)) for i in range(3)]
            ik["locals"] = {}
            for name in ("root", "mid", "tip"):
                position, rotation, scale = hierarchy.local(by_crc[ik[name]][1])
                ik["locals"][name] = quat_matrix(rotation, position, scale)
            ik["parent"] = hierarchy.parent(by_crc[ik["root"]][1])
            frames[("ik", ik["root"])] = []
            frames[("ik", ik["mid"])] = []
        for frame in range(frame_count):
            t = frame / fps
            state = {}
            for layer in layers:
                layer.apply(t, state)
            world = {}
            for crc in order:
                rel, node = by_crc[crc]
                channels = state.get(crc, {})
                position = channels.get("position", rest[crc]["position"])
                if "rotation" in channels:
                    rotation = channels["rotation"]
                    length = math.sqrt(sum(v * v for v in rotation)) or 1.0
                    rotation = [v / length for v in rotation]
                elif "euler" in channels:
                    rotation = euler_quat(channels["euler"])
                else:
                    rotation = rest[crc]["rotation"]
                scale = channels.get("scale", rest[crc]["scale"])
                local = quat_matrix(rotation, position, scale)
                parent = hierarchy.parent(node)
                parent_key = next((c for c in order if by_crc[c][1].path_id == parent.path_id), None) if parent is not None else None
                parent_world = world[parent_key] if parent_key in world else hierarchy.world(parent)
                world[crc] = mat_mul(parent_world, local)
                frames[crc].append(to_gltf(world[crc]))
            for follower in followers:
                source = world[follower["source"]]
                matrix = [row[:] for row in follower["rest"]]
                for i in range(3):
                    matrix[i][3] = source[i][3] + follower["offset"][i] if follower["axes"][i] else follower["atRest"][i]
                frames[follower["key"]].append(to_gltf(matrix))
            for ik in iks:
                parent = ik["parent"]
                parent_key = next((c for c in order if by_crc[c][1].path_id == parent.path_id), None) if parent is not None else None
                parent_world = world[parent_key] if parent_key in world else hierarchy.world(parent)
                root_world = mat_mul(parent_world, ik["locals"]["root"])
                mid_world = mat_mul(root_world, ik["locals"]["mid"])
                tip_world = mat_mul(mid_world, ik["locals"]["tip"])
                target_world = world.get(ik["target"]) or ik["targetRest"]
                goal = [target_world[i][3] + sum(target_world[i][k] * ik["offset"][k] for k in range(3)) for i in range(3)]
                root_world, mid_world = _solve_two_bone(root_world, mid_world, tip_world, goal, ik["weight"] * ik["positionWeight"])
                frames[("ik", ik["root"])].append(to_gltf(root_world))
                frames[("ik", ik["mid"])].append(to_gltf(mid_world))
        for ik in iks:
            for name in ("root", "mid"):
                values = frames[("ik", ik[name])]
                if any(max(abs(a - b) for a, b in zip(values[0], v)) > 1e-5 for v in values[1:]):
                    nodes.append({"path": f"{root_path}/{by_crc[ik[name]][0]}", "restWorld": to_gltf(ik[f"{name}Rest"])})
                    samples.append(values)
        for follower in followers:
            values = frames[follower["key"]]
            if any(max(abs(a - b) for a, b in zip(values[0], v)) > 1e-5 for v in values[1:]):
                nodes.append({"path": f"{root_path}/{follower['rel']}", "restWorld": to_gltf(follower["rest"])})
                samples.append(values)
        for crc in order:
            rel, node = by_crc[crc]
            path = f"{root_path}/{rel}" if rel else root_path
            values = frames[crc]
            moving = any(max(abs(a - b) for a, b in zip(values[0], v)) > 1e-5 for v in values[1:])
            if not moving:
                continue
            nodes.append({"path": path, "restWorld": to_gltf(hierarchy.world(node))})
            samples.append(values)
        report.append({"object": root_path, "layers": [layer.name for layer in layers], "animated": len(animated)})

    blob = bytearray()
    for frame in range(frame_count):
        for values in samples:
            blob += struct.pack("<16f", *values[frame])
    # Animated objects with moving nodes: the player shades their Environment/Default meshes
    # with the stage material (kllj-001's lifts are the stage floor when lowered).
    roots = sorted({entry["object"] for entry in report
                    if any(node["path"] == entry["object"] or node["path"].startswith(entry["object"] + "/") for node in nodes)})
    data = {"format": "gakumas-live-props/1", "fps": fps, "frames": frame_count, "file": "props.bin", "nodes": nodes, "roots": roots}
    return data, bytes(blob), {"objects": report, "nodes": len(nodes), "bytes": len(blob)}
