"""Export the packed crowd mesh and the per-person live layout."""
from __future__ import annotations
import json
import math
from pathlib import Path
from anim_clip import Clip, crc32
from UnityPy.helpers.MeshHelper import MeshHandler
from unity_assets import AssetSet
from timeline import director_name, find_directors


def _rotate_vec_quat(v: list[float], q: list[float]) -> list[float]:
    qx, qy, qz, qw = q
    vx, vy, vz = v
    tx = 2.0 * (qy * vz - qz * vy)
    ty = 2.0 * (qz * vx - qx * vz)
    tz = 2.0 * (qx * vy - qy * vx)
    return [
        vx + qw * tx + (qy * tz - qz * ty),
        vy + qw * ty + (qz * tx - qx * tz),
        vz + qw * tz + (qx * ty - qy * tx),
    ]


def crowd_look_at_target(assets: AssetSet, live_bundle: str) -> list[float] | None:
    """Return Campus.Crowd.CrowdVolume.lookAtTarget world position in glTF coordinates."""
    if live_bundle not in assets.bundles:
        return None
    for obj in assets.objects(live_bundle):
        if obj.type.name != "MonoBehaviour" or not assets.script_name(obj).endswith(".CrowdVolume"):
            continue
        target = assets.resolve(assets.tree(obj).get("lookAtTarget"), obj)
        if target is None:
            continue
        chain = assets.parent_chain(target)
        if not chain:
            continue
        pos = list(chain[0]["position"])
        for ancestor in chain[1:]:
            sx, sy, sz = ancestor["scale"]
            pos = _rotate_vec_quat([pos[0] * sx, pos[1] * sy, pos[2] * sz], ancestor["rotation"])
            ax, ay, az = ancestor["position"]
            pos = [pos[0] + ax, pos[1] + ay, pos[2] + az]
        return [round(-pos[0], 4), round(pos[1], 4), round(pos[2], 4)]
    return None


def has_unbaked_crowd_rotations(people: list[list]) -> bool:
    """Older CrowdData assets leave every person at the default Unity forward (0, 1) and rely on CrowdVolume.lookAtTarget."""
    return bool(people) and all(abs(p[3]) < 1e-4 and abs(p[4] - 1.0) < 1e-4 for p in people)


def orient_unbaked_people(people: list[list], target: list[float] | None) -> bool:
    """Aim unbaked (0, 1) crowd entries toward `target` (glTF [x, y, z]). Returns True if modified."""
    if not has_unbaked_crowd_rotations(people):
        return False
    tx, tz = (float(target[0]), float(target[2])) if target and len(target) >= 3 else (0.0, 0.0)
    for person in people:
        dx = tx - float(person[0])
        dz = tz - float(person[2])
        dist = math.hypot(dx, dz)
        if dist > 1e-4:
            # Crowd rotation stores Unity (rx, ry); glTF forward is (-rx, ry).
            person[3] = round(-dx / dist, 5)
            person[4] = round(dz / dist, 5)
        else:
            person[3] = 0.0
            person[4] = -1.0
    return True


def export_motion(assets, live_bundle, model):
    bones = model["bones"]
    paths = {crc32(name): index for index, name in enumerate(bones)}
    clips, segments = {}, []
    for track in assets.objects(live_bundle):
        if not assets.script_name(track).endswith(".CrowdTimelineTrack"):
            continue
        for segment in assets.tree(track)["m_Clips"]:
            asset = assets.resolve(segment["m_Asset"], track)
            # Some tracks carry a placeholder clip whose script did not load, so the
            # typetree has no behaviour. The playable clips on the same live still do.
            behaviour = assets.tree(asset).get("behaviour") if asset is not None else None
            if not isinstance(behaviour, dict) or "crowdMotionDefine" not in behaviour:
                continue
            definition = assets.resolve(behaviour["crowdMotionDefine"], asset)
            names = []
            for entry in assets.tree(definition)["_animationDataArray"]:
                obj = assets.resolve(entry["clip"], definition)
                name = assets.name(obj)
                names.append(name)
                if name in clips:
                    continue
                clip = Clip(assets.tree(obj))
                tracks = []
                for b in clip.bindings:
                    if b.type_id != 4 or b.path not in paths:
                        continue
                    channels = []
                    for curve in clip.curves[b.curve_start:b.curve_start + b.curve_count]:
                        if curve.kind == "streamed":
                            channels.append({"keys": curve.keys})
                        elif curve.kind == "dense":
                            channels.append({"samples": curve.samples, "rate": curve.rate, "begin": curve.begin})
                        else:
                            channels.append(curve.value)
                    tracks.append([paths[b.path], b.attribute, channels])
                clips[name] = {"duration": clip.stop, "tracks": tracks,
                               "loop": bool(assets.tree(obj)["m_MuscleClip"].get("m_LoopTime"))}
            segments.append({**{k: behaviour[k] for k in ("skipDuration", "maxDelay", "delayRandomSeed", "hidePenlight")},
                             "start": segment["m_Start"], "duration": segment["m_Duration"],
                             "clipIn": segment["m_ClipIn"], "speed": segment["m_TimeScale"], "clips": names})
    return {"bones": bones, "inverseBind": [[m[f"e{r}{c}"] for c in range(4) for r in range(4)]
                                            for m in model["bindPoses"]],
            "hand": model["rightHandBoneIndex"], "handOffset": [0.0, 0.0, 0.0], "clips": clips, "segments": sorted(segments, key=lambda x: x["start"])}


def _variant_material(assets: AssetSet, owner, pointer, out_dir: Path | None, written: dict) -> dict | None:
    """Albedo and colour of a crowd sub-mesh's material (Campus/Crowd/Live: _BaseMap x _BaseColor).
    The texture is written once to <out_dir>/crowd/<name>.png."""
    material = assets.resolve(pointer, owner) if isinstance(pointer, dict) else None
    if material is None:
        return None
    props = assets.tree(material)["m_SavedProperties"]
    colors = dict(props.get("m_Colors", []))
    base = colors.get("_BaseColor") or {"r": 1.0, "g": 1.0, "b": 1.0, "a": 1.0}
    result = {"color": [round(float(base[k]), 4) for k in "rgba"], "map": None}
    texture = next((assets.resolve(v["m_Texture"], material) for k, v in props.get("m_TexEnvs", []) if k == "_BaseMap"), None)
    if texture is not None and out_dir is not None:
        name = assets.name(texture)
        if name not in written:
            folder = out_dir / "crowd"
            folder.mkdir(parents=True, exist_ok=True)
            texture.read().image.save(folder / f"{name}.png")
            written[name] = f"crowd/{name}.png"
        result["map"] = written[name]
    return result


def build_crowd(assets: AssetSet, live_bundle: str, layout_bundle: str | None = None, model_bundle: str | None = None, out_dir: Path | None = None) -> dict | None:
    if live_bundle not in assets.bundles:
        return None
    layout_assets = assets
    crowd_data = None
    model_data = None
    for obj in layout_assets.objects(live_bundle):
        if obj.type.name != "MonoBehaviour" or not layout_assets.script_name(obj).endswith(".CrowdVolume"):
            continue
        tree = layout_assets.tree(obj)
        if crowd_data is None:
            resolved = layout_assets.resolve(tree.get("crowdData"), obj)
            if resolved is not None and layout_assets.script_name(resolved).endswith(".CrowdData"):
                crowd_data = resolved
        if model_data is None:
            resolved = layout_assets.resolve(tree.get("modelData"), obj)
            if resolved is not None and layout_assets.script_name(resolved).endswith(".CrowdModelData"):
                model_data = resolved
    if crowd_data is None and layout_bundle and layout_bundle in assets.bundles:
        crowd_data = next((o for o in layout_assets.objects(layout_bundle)
                           if o.type.name == "MonoBehaviour" and layout_assets.script_name(o).endswith(".CrowdData")), None)
    if model_data is None and model_bundle and model_bundle in assets.bundles:
        model_data = next((o for o in layout_assets.objects(model_bundle)
                           if o.type.name == "MonoBehaviour" and layout_assets.script_name(o).endswith(".CrowdModelData")), None)
    if crowd_data is None or model_data is None:
        return None
    resolved_layout_bundle = getattr(crowd_data.assets_file, "parent", None)
    resolved_layout_name = layout_bundle or (getattr(resolved_layout_bundle, "name", None) if resolved_layout_bundle else None)
    resolved_model_bundle = getattr(model_data.assets_file, "parent", None)
    resolved_model_name = model_bundle or (getattr(resolved_model_bundle, "name", None) if resolved_model_bundle else None)
    layout = layout_assets.tree(crowd_data)
    model = layout_assets.tree(model_data)
    packed = model["crowdMeshData"]
    mesh_obj = layout_assets.resolve(packed["mesh"], model_data)
    if mesh_obj is None:
        return None
    mesh = mesh_obj.read()
    handler = MeshHandler(mesh)
    handler.process()
    vertices, normals, uvs, colors, variants = [], [], [], [], []
    written: dict = {}
    for variant, sub in enumerate(packed["subMeshes"]):
        start, count = int(sub["vertexStart"]), int(sub["vertexCount"])
        index_start, index_count = int(sub["indexStart"]), int(sub["indexCount"])
        end = start + count
        idx = handler.m_IndexBuffer[index_start:index_start + index_count]
        joints = []
        for word, *_ in handler.m_UV3[start:end]:
            # The high half is 0xFFFF on almost every vertex. A few vertices on
            # newer crowd meshes use another flag there, while the low half is
            # still variant * boneCount + local joint.
            joint = (word & 65535) - variant * len(model["bones"])
            if not 0 <= joint < len(model["bones"]):
                raise ValueError(f"Unsupported packed crowd influence {word:#x}")
            joints.append(joint)
        variants.append({
            "joint": joints,
            "position": [round(v, 5) for row in handler.m_Vertices[start:end] for v in (-row[0], row[1], row[2])],
            "normal": [round(v, 5) for row in handler.m_Normals[start:end] for v in (-row[0], row[1], row[2])],
            "uv": [round(v, 6) for row in handler.m_UV0[start:end] for v in row],
            "color": [int(v) for row in handler.m_Colors[start:end] for v in row],
            "index": [int(v - start) for v in idx],
            # In the game the crowd is lit like the stage (mostly near black, picked out by
            # the lights): the player shades this albedo with the stage lights.
            "material": _variant_material(layout_assets, model_data, sub.get("material"), out_dir, written),
        })
    count = int(layout["length"])
    people = []
    for person in layout["personInfos"][:count]:
        pos, rot = person["position"], person["rotation"]
        people.append([round(-pos["x"], 4), round(pos["y"], 4), round(pos["z"], 4),
                       round(float(rot["x"]), 5), round(float(rot["y"]), 5),
                       round(float(person["scale"]), 4), round(float(person["intensity"]), 4),
                       int(person["flags"])])
    look_at_target = crowd_look_at_target(layout_assets, live_bundle)
    orient_unbaked_people(people, look_at_target)
    color_segments = []
    for director in find_directors(layout_assets, live_bundle):
        if director_name(layout_assets, director) != "AudiencePenlight":
            continue
        timeline = layout_assets.resolve(layout_assets.tree(director).get("m_PlayableAsset"), director)
        for pptr in layout_assets.tree(timeline).get("m_Tracks", []):
            track = layout_assets.resolve(pptr, timeline)
            if "AudiencePenlightTimelineTrack" not in layout_assets.script_name(track):
                continue
            for clip in layout_assets.tree(track).get("m_Clips", []):
                asset = layout_assets.resolve(clip.get("m_Asset"), track)
                behavior = layout_assets.tree(asset).get("behaviour", {})
                table = behavior.get("ColorTable", [])
                if table:
                    color_segments.append({"start": round(float(clip["m_Start"]), 4),
                                          "end": round(float(clip["m_Start"] + clip["m_Duration"]), 4),
                                          "colors": [[round(float(c[k]), 4) for k in ("r", "g", "b")] for c in table]})
    pen_mesh = layout_assets.resolve(model["penlightMeshData"]["mesh"], model_data)
    ph = MeshHandler(pen_mesh.read())
    ph.process()
    result = {"format": "gakumas-live-crowd/2", "rig": export_motion(assets, live_bundle, model), "people": people, "variants": variants,
              "penlight": {"position": [round(v, 5) for row in ph.m_Vertices for v in (-row[0], row[1], row[2])],
                           "normal": [round(v, 5) for row in ph.m_Normals for v in (-row[0], row[1], row[2])],
                           "uv": [round(v, 6) for row in ph.m_UV0 for v in row],
                           "index": [int(v) for v in ph.m_IndexBuffer]},
              "penlightColors": color_segments, "source": {"layout": resolved_layout_name, "model": resolved_model_name}}
    if look_at_target is not None:
        result["lookAtTarget"] = look_at_target
    return result

