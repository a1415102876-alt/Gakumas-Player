"""Hand-held / stage props of an idol's motion (microphone, microphone stand, ...).

The ActorMotionDefine (mot_live_chr_<idol>_<live>_00_in) lists propConstraints, e.g.
  {prop: Prop_Microphone, constraintTargets: [LeftHand1_I], isFieldConstraint: 1}.
The prop prefab (mdl_prp_<key>-*_<key>) carries ActorAnimationConstraintTransformBone; at run
time its source 0 is the target bone and its field source is the transform
Root_Body/FieldConstraint__<key>_<Prop>__..., which the body clip animates (local to Root_Body,
the actor root without the dance's floor travel). The body clip also animates the weights
(constraintWeight0.x/y = target, fieldConstraintWeight0.x/y = field) and the prop's own moving
parts (e.g. Microphonestandtrans / Microphonestandholder).

Output: actor-props.json + actor-props.bin (per frame and prop: target weight, field weight,
field position xyz and rotation xyzw in glTF actor space, the attach bone's local position xyz
and rotation xyzw under the hand (NaN when not keyed: rest offset), then each part's local
position xyz and rotation xyzw) and one GLB per prop prefab. The player blends target bone x attach offset
with actor root x field (weights normalised, as a weighted constraint).
"""

from __future__ import annotations

import math
import shutil
import struct
import zlib
from pathlib import Path

from anim_clip import Clip
from equipment import Hierarchy, to_gltf
from lights import euler_quat
from prefab_geometry import export_prefab
from unity_assets import AssetSet

# Attach bones under the humanoid hands (mdl_chr_*_body: same offset for every costume).
ATTACH = {
    "LeftHand1_I": {"bone": "LeftHand", "offset": [-0.0631, -0.013, 0.0]},
    "RightHand1_I": {"bone": "RightHand", "offset": [0.0631, 0.013, 0.0]},
}
WEIGHTS = [
    "constraintWeight0.x", "constraintWeight0.y",
    "constraintWeight1.x", "constraintWeight1.y",
    "fieldConstraintWeight0.x", "fieldConstraintWeight0.y",
]


def crc32(text: str) -> int:
    return zlib.crc32(text.encode("utf-8"))


def gltf_position(v):
    return [-v[0], v[1], v[2]]


def gltf_rotation(q):
    return [q[0], -q[1], -q[2], q[3]]


def euler_quat_xyz(e):
    """Unity FBX/Maya intrinsic XYZ Euler (degrees): q = qz * qy * qx."""
    x, y, z = (math.radians(v) / 2 for v in e)
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    return [
        cz * cy * sx - sz * sy * cx,
        cz * sy * cx + sz * cy * sx,
        sz * cy * cx - cz * sy * sx,
        cz * cy * cx + sz * sy * sx,
    ]


def _pick_euler_fn(clip: Clip, binding, frame_count: int, fps: int, default_xyz: bool = False):
    """Choose XYZ (Maya/FBX) vs ZXY (Unity Transform) Euler order by checking gimbal-lock jumps."""
    if binding is None:
        return euler_quat
    if default_xyz:
        return euler_quat_xyz
    step = max(1, frame_count // 600)
    max_zxy = max_xyz = 0.0
    prev_zxy = prev_xyz = None
    for f in range(0, frame_count, step):
        t = min(max(f / fps, 0.0), clip.length) if clip.length > 0 else f / fps
        e = clip.evaluate(binding, t)
        qz, qx = euler_quat(e), euler_quat_xyz(e)
        if prev_zxy is not None:
            dz = math.degrees(2.0 * math.acos(min(1.0, abs(sum(prev_zxy[i] * qz[i] for i in range(4))))))
            dx = math.degrees(2.0 * math.acos(min(1.0, abs(sum(prev_xyz[i] * qx[i] for i in range(4))))))
            if dz > max_zxy:
                max_zxy = dz
            if dx > max_xyz:
                max_xyz = dx
        prev_zxy, prev_xyz = qz, qx
    return euler_quat_xyz if (max_zxy > 25.0 and max_xyz < max_zxy * 0.6) else euler_quat


def _target_uses_xyz(prop: str, target: str | None) -> bool:
    # Reference*_I props, atbm-001's RightHand1_I, and fktn-004's Prop_Penlight*
    # use FBX/Maya intrinsic XYZ Euler curves on the attach bone.
    return (
        (target or "").startswith("Reference")
        or (prop == "Prop_Atbmspeaker" and target == "RightHand1_I")
        or (prop or "").startswith("Prop_Penlight")
    )


def _motion_define(assets: AssetSet, name: str):
    for obj in assets.objects():
        if obj.type.name == "MonoBehaviour" and assets.script_name(obj).endswith("ActorMotionDefine") and assets.name(obj) == name:
            return assets.tree(obj)
    return None


def _body_clip(assets: AssetSet, name: str):
    for obj in assets.objects():
        if obj.type.name == "AnimationClip" and assets.name(obj) == name:
            tree = assets.tree(obj)
            clip = Clip(tree)
            clip.name_attributes(WEIGHTS)
            clip.length = float(tree.get("m_MuscleClip", {}).get("m_StopTime", 0.0) or 0.0)
            return clip
    return None


def _transform_channels(clip: Clip, path: str):
    crc = crc32(path)
    position = next((b for b in clip.bindings if b.path == crc and b.attribute_name == "localPosition"), None)
    euler = next((b for b in clip.bindings if b.path == crc and b.attribute_name == "localEulerAngles"), None)
    rotation = next((b for b in clip.bindings if b.path == crc and b.attribute_name == "localRotation"), None)
    return position, euler, rotation


def build_actor_props(assets: AssetSet, actors: list[dict], bundles: Path, out_dir: Path, tool_dir: Path | None,
                      fps: int, frame_count: int, export_meshes: bool = True):
    """Returns (actor-props.json dict or None, bin bytes, report)."""
    report = {"props": [], "issues": []}
    props = []
    for actor in actors:
        define = _motion_define(assets, actor.get("motion_define") or "")
        if not define or not define.get("propConstraints"):
            continue
        clip = _body_clip(assets, actor.get("body_clip") or "")
        if clip is None:
            report["issues"].append(f"{actor['slot']}: body clip {actor.get('body_clip')} not loaded")
            continue
        bindings = (define.get("baseAnimation") or {}).get("bindings") or []
        for constraint in define["propConstraints"]:
            prop = constraint.get("prop")
            field_path = next((b["path"] for b in bindings if b.get("name", "").startswith("FieldConstraint__")
                               and f"_{prop}__" in b.get("name", "")), None)
            # Discover actual prop root from bindings (e.g. Root_Bangasa/Prop_Kasa instead of Root_Kasa/Prop_Kasa).
            discovered_root = None
            for b in bindings:
                bp = b.get("path") or ""
                if bp.endswith("/" + prop):
                    discovered_root = bp
                    break
                marker = f"/{prop}/"
                if marker in bp:
                    discovered_root = bp.split(marker, 1)[0] + f"/{prop}"
                    break
            root = discovered_root or f"Root_{prop.removeprefix('Prop_')}/{prop}"
            root_key = root.split("/", 1)[0].removeprefix("Root_").lower()
            key = field_path.split("FieldConstraint__", 1)[1].split(f"_{prop}__", 1)[0] if field_path else root_key
            short = prop.removeprefix("Prop_").lower()
            candidates = sorted(p.name for p in bundles.glob(f"mdl_prp_{key}-*_{key}") if p.is_file())
            if not candidates and root_key != key:
                candidates = sorted(p.name for p in bundles.glob(f"mdl_prp_{root_key}-*_{root_key}") if p.is_file())
            # Howling's chains are mdl_prp_chain-env-00_chainleft, not mdl_prp_<key>-*_<key>.
            if not candidates:
                candidates = sorted(p.name for p in bundles.glob(f"mdl_prp_*_{short}") if p.is_file())
            if not candidates:
                report["issues"].append(f"{actor['slot']} {prop}: no mdl_prp_{key}-*_{key} bundle")
                continue
            bundle = candidates[0]
            targets = [t for t in (constraint.get("constraintTargets") or []) if t]
            target = targets[0] if targets else None
            target2 = targets[1] if len(targets) > 1 else None
            attach = ATTACH.get(target)
            attach2 = ATTACH.get(target2)
            # Moving parts: Transform bindings below the prop root.
            parts = sorted({b["path"] for b in bindings if b.get("type") == "UnityEngine.Transform"
                            and b["path"].startswith(root + "/")})
            # The attach bone itself is keyed in the body clip (local euler + position under the
            # hand): the held prop follows that, not the bone's rest offset.
            target_path = next((b["path"] for b in bindings if target and b.get("type") == "UnityEngine.Transform"
                                and b["path"].endswith("/" + target)), None)
            target2_path = next((b["path"] for b in bindings if target2 and b.get("type") == "UnityEngine.Transform"
                                 and b["path"].endswith("/" + target2)), None)
            props.append({
                "actor": actor["slot"], "prop": prop, "bundle": bundle, "key": key,
                "target": target, "attach": attach, "targetPath": target_path,
                "target2": target2, "attach2": attach2, "target2Path": target2_path,
                "isField": bool(constraint.get("isFieldConstraint", 0)), "clip": clip, "field": field_path, "root": root,
                "parts": parts,
            })
    if not props:
        return None, b"", report

    meshes = {}
    for entry in props:
        if entry["bundle"] in meshes:
            continue
        folder = out_dir / "actor-props" / entry["key"]
        glb = None
        if export_meshes and tool_dir is not None and (tool_dir / "export_scene.py").is_file():
            if folder.exists():
                shutil.rmtree(folder)
            try:
                export_prefab(bundles, entry["bundle"], folder, tool_dir)
                glb = f"actor-props/{entry['key']}/scene.glb"
            except RuntimeError as error:
                report["issues"].append(f"{entry['bundle']}: {error}")
        elif (folder / "scene.glb").is_file():
            glb = f"actor-props/{entry['key']}/scene.glb"
        meshes[entry["bundle"]] = glb

    # Rest world matrices (glTF, column-major) of the prop root and its moving parts in the prop
    # prefab: the exported GLB bakes every mesh at these, so the player moves a mesh below a
    # node by world(t) x restWorld^-1.
    for entry in props:
        prefab = AssetSet([bundles / entry["bundle"]])
        hierarchy = Hierarchy(prefab)
        by_path = {prefab.path(obj): obj for obj in prefab.objects(entry["bundle"]) if obj.type.name == "GameObject"}
        prefix = entry["root"].split("/", 1)[0]

        def rest(path):
            game_object = by_path.get(path.replace(prefix, entry["bundle"], 1))
            transform = prefab.transform(game_object) if game_object is not None else None
            return to_gltf(hierarchy.world(transform)) if transform is not None else None

        entry["restRoot"] = rest(entry["root"])
        entry["restParts"] = [rest(path) for path in entry["parts"]]
        mesh_rest = {}
        for obj in prefab.objects(entry["bundle"]):
            if obj.type.name in ("MeshRenderer", "SkinnedMeshRenderer"):
                tr = hierarchy.transform_of(obj)
                if tr is not None:
                    mesh_rest[prefab.path(obj)] = to_gltf(hierarchy.world(tr))
        entry["meshRest"] = mesh_rest
        if entry["restRoot"] is None:
            report["issues"].append(f"{entry['bundle']}: {entry['root']} not in the prefab")

    blob = bytearray()
    channels = []
    for entry in props:
        clip = entry["clip"]
        crc = crc32(entry["root"])
        weight = {name: next((b for b in clip.bindings if b.path == crc and b.attribute_name == name), None) for name in WEIGHTS}
        field = _transform_channels(clip, entry["field"]) if entry["field"] else (None, None, None)
        parts = [(path, _transform_channels(clip, path)) for path in entry["parts"]]
        entry["target2Offset"] = (16 + 7 * len(parts)) if entry["target2"] else None
        entry["channels"] = 16 + 7 * len(parts) + (8 if entry["target2"] else 0)
        entry["field_channels"] = field
        entry["field_euler_fn"] = _pick_euler_fn(clip, field[1], frame_count, fps)
        entry["target_channels"] = _transform_channels(clip, entry["targetPath"]) if entry["targetPath"] else (None, None, None)
        entry["target_euler_fn"] = _pick_euler_fn(
            clip, entry["target_channels"][1], frame_count, fps,
            default_xyz=_target_uses_xyz(entry["prop"], entry["target"]),
        )
        entry["target2_channels"] = _transform_channels(clip, entry["target2Path"]) if entry["target2Path"] else (None, None, None)
        entry["target2_euler_fn"] = _pick_euler_fn(
            clip, entry["target2_channels"][1], frame_count, fps,
            default_xyz=_target_uses_xyz(entry["prop"], entry["target2"]),
        )
        entry["part_channels"] = [(path, ch, _pick_euler_fn(clip, ch[1], frame_count, fps)) for path, ch in parts]
        channels.append(entry["channels"])
    for frame in range(frame_count):
        t = frame / fps
        for entry in props:
            clip = entry["clip"]
            ct = min(max(t, 0.0), clip.length) if clip.length > 0 else t
            crc = crc32(entry["root"])

            def value(name, default):
                binding = next((b for b in clip.bindings if b.path == crc and b.attribute_name == name), None)
                return clip.evaluate(binding, ct)[0] if binding is not None else default

            has_target = bool(entry["attach"] or (entry["target"] and entry["targetPath"]))
            default_tw = 1.0 if (has_target and not entry["isField"]) else 0.0
            target_w = value("constraintWeight0.x", default_tw) if has_target else 0.0
            field_w = value("fieldConstraintWeight0.x", 1.0 if entry["isField"] else 0.0)
            position, euler, rotation = entry["field_channels"]
            p = clip.evaluate(position, ct) if position is not None else [0.0, 0.0, 0.0]
            if rotation is not None:
                q = clip.evaluate(rotation, ct)
            else:
                q = entry["field_euler_fn"](clip.evaluate(euler, ct)) if euler is not None else [0.0, 0.0, 0.0, 1.0]
            values = [target_w, field_w, *gltf_position(p), *gltf_rotation(q)]
            tb, te, tr = entry["target_channels"]
            tp = clip.evaluate(tb, ct) if tb is not None else None
            if tr is not None:
                tq = clip.evaluate(tr, ct)
            elif te is not None:
                tq = entry["target_euler_fn"](clip.evaluate(te, ct))
            else:
                tq = None
            if tq is not None:
                # LeftHand1_I on ttmr-001's microphone uses inverse + 180 deg X.
                # Other hand-attached props (RightHand1_I, fktn-004 Prop_Penlightleft, etc.)
                # need only the normal glTF mirror after Euler decoding.
                if entry["target"] == "LeftHand1_I" and entry["prop"] == "Prop_Microphone":
                    inv = [-tq[0], -tq[1], -tq[2], tq[3]]
                    gx, gy, gz, gw = gltf_rotation(inv)
                    tq_gltf = [gw, gz, -gy, -gx]
                else:
                    tq_gltf = gltf_rotation(tq)
            values += [*(gltf_position(tp) if tp else [float("nan")] * 3), *(tq_gltf if tq is not None else [float("nan")] * 4)]
            for _, (pb, eb, rb), part_euler_fn in entry["part_channels"]:
                pp = clip.evaluate(pb, ct) if pb is not None else None
                if rb is not None:
                    pq = clip.evaluate(rb, ct)
                else:
                    pq = part_euler_fn(clip.evaluate(eb, ct)) if eb is not None else None
                values += [*(gltf_position(pp) if pp else [float("nan")] * 3), *(gltf_rotation(pq) if pq else [float("nan")] * 4)]
            if entry["target2"]:
                t2_w = value("constraintWeight1.x", 0.0)
                t2b, t2e, t2r = entry["target2_channels"]
                t2p = clip.evaluate(t2b, ct) if t2b is not None else None
                if t2r is not None:
                    t2q = clip.evaluate(t2r, ct)
                elif t2e is not None:
                    t2q = entry["target2_euler_fn"](clip.evaluate(t2e, ct))
                else:
                    t2q = None
                if t2q is not None:
                    if entry["target2"] == "LeftHand1_I":
                        inv = [-t2q[0], -t2q[1], -t2q[2], t2q[3]]
                        gx, gy, gz, gw = gltf_rotation(inv)
                        t2q_gltf = [gw, gz, -gy, -gx]
                    else:
                        t2q_gltf = gltf_rotation(t2q)
                values += [t2_w, *(gltf_position(t2p) if t2p else [float("nan")] * 3), *(t2q_gltf if t2q is not None else [float("nan")] * 4)]
            blob += struct.pack(f"<{len(values)}f", *values)
    data = {
        "format": "gakumas-live-actor-props/1",
        "fps": fps,
        "frames": frame_count,
        "file": "actor-props.bin",
        "stride": sum(channels),
        "props": [{
            "actor": entry["actor"], "prop": entry["prop"], "bundle": entry["bundle"], "glb": meshes[entry["bundle"]],
            "target": entry["target"],
            "bone": entry["attach"]["bone"] if entry["attach"] else None,
            "offset": gltf_position(entry["attach"]["offset"]) if entry["attach"] else None,
            **({"target2": entry["target2"],
                "bone2": entry["attach2"]["bone"] if entry["attach2"] else None,
                "offset2": gltf_position(entry["attach2"]["offset"]) if entry["attach2"] else None,
                "target2Offset": entry["target2Offset"]} if entry["target2"] else {}),
            "root": entry["root"], "parts": entry["parts"], "channels": entry["channels"],
            "restRoot": entry["restRoot"], "restParts": entry["restParts"],
            "meshRest": entry["meshRest"],
            "meshPrefix": entry["bundle"],
        } for entry in props],
    }
    report["props"] = [{"actor": e["actor"], "prop": e["prop"], "bundle": e["bundle"], "glb": meshes[e["bundle"]],
                        "target": e["target"], "parts": len(e["parts"])} for e in props]
    return data, bytes(blob), report


__all__ = ["build_actor_props"]
