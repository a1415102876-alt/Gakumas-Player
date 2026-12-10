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
WEIGHTS = ["constraintWeight0.x", "constraintWeight0.y", "fieldConstraintWeight0.x", "fieldConstraintWeight0.y"]


def crc32(text: str) -> int:
    return zlib.crc32(text.encode("utf-8"))


def gltf_position(v):
    return [-v[0], v[1], v[2]]


def gltf_rotation(q):
    return [q[0], -q[1], -q[2], q[3]]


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
            key = field_path.split("FieldConstraint__", 1)[1].split(f"_{prop}__", 1)[0] if field_path else prop.removeprefix("Prop_").lower()
            short = prop.removeprefix("Prop_").lower()
            candidates = sorted(p.name for p in bundles.glob(f"mdl_prp_{key}-*_{key}") if p.is_file())
            # Howling's chains are mdl_prp_chain-env-00_chainleft, not mdl_prp_<key>-*_<key>.
            if not candidates:
                candidates = sorted(p.name for p in bundles.glob(f"mdl_prp_*_{short}") if p.is_file())
            if not candidates:
                report["issues"].append(f"{actor['slot']} {prop}: no mdl_prp_{key}-*_{key} bundle")
                continue
            bundle = candidates[0]
            root = f"Root_{prop.removeprefix('Prop_')}/{prop}"
            target = (constraint.get("constraintTargets") or [None])[0]
            attach = ATTACH.get(target)
            # Moving parts: Transform bindings below the prop root.
            parts = sorted({b["path"] for b in bindings if b.get("type") == "UnityEngine.Transform"
                            and b["path"].startswith(root + "/")})
            # The attach bone itself is keyed in the body clip (local euler + position under the
            # hand): the held prop follows that, not the bone's rest offset.
            target_path = next((b["path"] for b in bindings if target and b.get("type") == "UnityEngine.Transform"
                                and b["path"].endswith("/" + target)), None)
            props.append({
                "actor": actor["slot"], "prop": prop, "bundle": bundle, "key": key, "target": target, "attach": attach,
                "isField": bool(constraint.get("isFieldConstraint", 0)), "clip": clip, "field": field_path, "root": root,
                "parts": parts, "targetPath": target_path,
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
        entry["channels"] = 16 + 7 * len(parts)
        entry["target_channels"] = _transform_channels(clip, entry["targetPath"]) if entry["targetPath"] else (None, None, None)
        entry["part_channels"] = parts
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

            target_w = value("constraintWeight0.x", 0.0) if entry["attach"] else 0.0
            field_w = value("fieldConstraintWeight0.x", 1.0 if entry["isField"] else 0.0)
            position, euler, rotation = _transform_channels(clip, entry["field"]) if entry["field"] else (None, None, None)
            p = clip.evaluate(position, ct) if position is not None else [0.0, 0.0, 0.0]
            if rotation is not None:
                q = clip.evaluate(rotation, ct)
            else:
                q = euler_quat(clip.evaluate(euler, ct)) if euler is not None else [0.0, 0.0, 0.0, 1.0]
            values = [target_w, field_w, *gltf_position(p), *gltf_rotation(q)]
            tb, te, tr = entry["target_channels"]
            tp = clip.evaluate(tb, ct) if tb is not None else None
            if tr is not None:
                tq = clip.evaluate(tr, ct)
            else:
                tq = euler_quat(clip.evaluate(te, ct)) if te is not None else None
            if tq is not None:
                # LeftHand1_I (ttmr-001 mic) used inverted + 180 deg X; RightHand1_I (atbm-001
                # megaphone) already matches Unity -> glTF directly without inversion or flip.
                if entry["target"] == "LeftHand1_I":
                    inv = [-tq[0], -tq[1], -tq[2], tq[3]]
                    gx, gy, gz, gw = gltf_rotation(inv)
                    tq_gltf = [gw, gz, -gy, -gx]
                else:
                    tq_gltf = gltf_rotation(tq)
            values += [*(gltf_position(tp) if tp else [float("nan")] * 3), *(tq_gltf if tq is not None else [float("nan")] * 4)]
            for _, (pb, eb, rb) in entry["part_channels"]:
                pp = clip.evaluate(pb, ct) if pb is not None else None
                if rb is not None:
                    pq = clip.evaluate(rb, ct)
                else:
                    pq = euler_quat(clip.evaluate(eb, ct)) if eb is not None else None
                values += [*(gltf_position(pp) if pp else [float("nan")] * 3), *(gltf_rotation(pq) if pq else [float("nan")] * 4)]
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
