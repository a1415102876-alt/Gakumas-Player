"""Monitor canvas of a Gakumas live: the HDR render texture that lights the stage bulbs.

The prefab's Monitor object is a camera (CanvasRT.CanvasRenderTexture, 768 x 768, HDR) that
renders a UI canvas. Its lower part holds rows of Campus.Live.Monitor.MonitorRepeatImage
strips (336 x 24 px). Stage materials with the Environment/CanvasEmission shader (the bulbs:
Geo_illumination_*, Geo_circle_light, ...) sample that texture at their third UV set (uv2),
so each bulb row shows its strip; CampusDecalLight spill reads it at a fixed _uvPivot.

MonitorRepeatImage (decompiled OnPopulateMesh): the rect is split into uvScale.x x uvScale.y
tiles shifted by fract(scrollOffset + scrollSpeed * time); each vertex carries the main
sprite's UV and _sprite2's UV. The Monitor director animates m_Color (the "img" tracks set
alpha 1 / 0 = main sprite / sprite2, "col" tracks the brightness), _uvScale, _scrollOffset and
_scrollSpeed (CRC32 attribute names), which are baked here per strip as sparse keys.

The upper 768 x 432 of the canvas is what the stage screen (Environment/CanvasMonitor, uv0)
shows. There:
  - Monitor3DImage ("Chara") is a live render of the idols through a fixed virtual camera
    (CM vcam1, posed by a recorded clip on the Monitor director), shown while an Activation
    track enables it;
  - UI Images on top (the frame sprites) switch sprite / colour / enabled from recorded clips;
  - the VideoPlayer only feeds RawImages whose CampusTargetImageClip alpha is 0 and its own
    VideoImage is disabled, so the movie is not on screen (fktn-001: the game shows a dark
    screen at 19.6 s and 55.3 s while the movie is bright).
"""

from __future__ import annotations

import json
import math
import struct
import zlib
from pathlib import Path

from anim_clip import Clip
from timeline import director_name, find_directors, track_bindings
from unity_assets import AssetSet

REPEAT_SCRIPT = "Campus.Live.Monitor.MonitorRepeatImage"
CANVAS_RT_SCRIPT = "CanvasRT.CanvasRenderTexture"
CHANNELS = ["m_Color.r", "m_Color.g", "m_Color.b", "m_Color.a", "_uvScale.x", "_uvScale.y",
            "_scrollOffset.x", "_scrollOffset.y", "_scrollSpeed.x", "_scrollSpeed.y"]
HASHES = {zlib.crc32(name.encode()): name for name in CHANNELS}
CANVAS_EMISSION = "Environment/CanvasEmission"
CANVAS_MONITOR = "Environment/CanvasMonitor"


def _defaults(tree: dict) -> dict:
    c, s, o, v = tree["m_Color"], tree["_uvScale"], tree["_scrollOffset"], tree["_scrollSpeed"]
    return {"m_Color.r": c["r"], "m_Color.g": c["g"], "m_Color.b": c["b"], "m_Color.a": c["a"],
            "_uvScale.x": s["x"], "_uvScale.y": s["y"], "_scrollOffset.x": o["x"], "_scrollOffset.y": o["y"],
            "_scrollSpeed.x": v["x"], "_scrollSpeed.y": v["y"]}


def _smooth(x: float) -> float:
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)


def _clip_weight(clip: dict, t: float) -> float:
    start, end = clip["start"], clip["end"]
    w = 1.0
    if clip["blendIn"] > 0 and t < start + clip["blendIn"]:
        w *= _smooth((t - start) / clip["blendIn"])
    if clip["blendOut"] > 0 and t > end - clip["blendOut"]:
        w *= 1 - _smooth((t - (end - clip["blendOut"])) / clip["blendOut"])
    return w


def _simplify(times: list[float], values: list[float], tolerance: float = 1e-3) -> list[float]:
    """Keep only the keys needed for linear interpolation within `tolerance` (flat [t, v, ...]).
    Each segment runs from a kept sample to the farthest sample whose straight line stays within
    `tolerance` of every sample in between (the slope window of all of them still contains it)."""
    keep = [0]
    n = len(values)
    a = 0
    while a < n - 1:
        lo, hi = -math.inf, math.inf
        end = a + 1
        for j in range(a + 1, n):
            dt = times[j] - times[a]
            if dt <= 0 or abs(values[j] - values[j - 1]) > 0.25 and j > a + 1:
                break
            slope = (values[j] - values[a]) / dt
            if not lo - 1e-12 <= slope <= hi + 1e-12:
                break
            end = j
            lo = max(lo, (values[j] - tolerance - values[a]) / dt)
            hi = min(hi, (values[j] + tolerance - values[a]) / dt)
            if lo > hi:
                break
        keep.append(end)
        a = end
    out = []
    for i in keep:
        out += [round(times[i], 4), round(values[i], 5)]
    return out


def collect_strip_tracks(assets: AssetSet, bundle: str) -> dict[str, list[dict]]:
    """Strip path -> ordered list of tracks, each a list of clips with their decoded Clip."""
    director = next((d for d in find_directors(assets, bundle) if director_name(assets, d) == "Monitor"), None)
    if director is None:
        return {}
    timeline = assets.resolve(assets.tree(director).get("m_PlayableAsset"), director)
    bindings = track_bindings(assets, director)
    out: dict[str, list[dict]] = {}

    def walk(pptrs, owner, inherited=None):
        for pptr in pptrs:
            track = assets.resolve(pptr, owner)
            if track is None:
                continue
            tree = assets.tree(track)
            bound = bindings.get((id(track.assets_file), track.path_id), inherited)
            path = assets.path(bound) if bound is not None else None
            clips = []
            for clip in tree.get("m_Clips", []):
                asset = assets.resolve(clip.get("m_Asset"), track)
                anim = assets.resolve(assets.tree(asset).get("m_Clip"), asset) if asset is not None else None
                if anim is None or anim.type.name != "AnimationClip":
                    continue
                start, duration = float(clip["m_Start"]), float(clip["m_Duration"])
                clips.append({"start": start, "end": start + duration,
                              "blendIn": max(0.0, float(clip.get("m_BlendInDuration", -1))),
                              "blendOut": max(0.0, float(clip.get("m_BlendOutDuration", -1))),
                              "clipIn": float(clip.get("m_ClipIn", 0.0)), "timeScale": float(clip.get("m_TimeScale", 1.0)),
                              "clip": Clip(assets.tree(anim))})
            if path and clips and not tree.get("m_Muted", 0):
                out.setdefault(path, []).append({"name": tree.get("m_Name", ""), "clips": clips})
            walk(tree.get("m_Children", []), track, bound)

    walk(assets.tree(timeline).get("m_Tracks", []), timeline)
    return out


def bake_strip(tracks: list[dict], defaults: dict, duration: float, fps: int = 30) -> dict[str, list[float]]:
    count = int(math.ceil(duration * fps)) + 1
    times = [i / fps for i in range(count)]
    series = {name: [] for name in CHANNELS}
    for t in times:
        value = dict(defaults)
        for track in tracks:  # later tracks override earlier ones, weighted
            sums, total = {}, {}
            for clip in track["clips"]:
                if t < clip["start"] or t >= clip["end"]:
                    continue
                w = _clip_weight(clip, t)
                if w <= 0:
                    continue
                local = (t - clip["start"]) * clip["timeScale"] + clip["clipIn"]
                decoded = clip["clip"]
                for binding in decoded.bindings:
                    name = HASHES.get(binding.attribute)
                    if name is None or binding.type_id != 114:
                        continue
                    v = decoded.evaluate(binding, local)
                    if not v:
                        continue
                    sums[name] = sums.get(name, 0.0) + w * v[0]
                    total[name] = total.get(name, 0.0) + w
            for name, s in sums.items():
                w = min(total[name], 1.0)
                value[name] = value[name] * (1 - w) + (s / total[name]) * w if total[name] > 0 else value[name]
        for name in CHANNELS:
            series[name].append(value[name])
    return {name: _simplify(times, values) for name, values in series.items()}


def export_sprite(assets: AssetSet, sprite, folder: Path, written: dict) -> str | None:
    if sprite is None:
        return None
    name = assets.name(sprite)
    if name not in written:
        image = sprite.read().image
        file = f"sprites/{name}.png"
        (folder / "sprites").mkdir(parents=True, exist_ok=True)
        image.save(folder / file)
        written[name] = {"file": file, "size": list(image.size)}
    return name


def _key(obj) -> tuple[int, int]:
    return id(obj.assets_file), obj.path_id


def canvas_rect(assets: AssetSet, transform, root_key: tuple[int, int], width: float, height: float) -> list[float]:
    """[x, y, w, h] in canvas pixels (origin bottom left) of a RectTransform under the canvas root."""
    if transform is None or _key(transform) == root_key:
        return [0.0, 0.0, float(width), float(height)]
    t = assets.tree(transform)
    px, py, pw, ph = canvas_rect(assets, assets.resolve(t.get("m_Father"), transform), root_key, width, height)
    amin, amax, pos, size, pivot = t["m_AnchorMin"], t["m_AnchorMax"], t["m_AnchoredPosition"], t["m_SizeDelta"], t["m_Pivot"]
    x0, x1 = px + amin["x"] * pw, px + amax["x"] * pw
    y0, y1 = py + amin["y"] * ph, py + amax["y"] * ph
    w, h = x1 - x0 + size["x"], y1 - y0 + size["y"]
    x = x0 + (x1 - x0) * pivot["x"] + pos["x"] - w * pivot["x"]
    y = y0 + (y1 - y0) * pivot["y"] + pos["y"] - h * pivot["y"]
    return [round(x, 3), round(y, 3), round(w, 3), round(h, 3)]


def _monitor_tracks(assets: AssetSet, bundle: str) -> list[tuple[object, dict, object]]:
    """(track, track tree, bound scene object) for every track of the Monitor director."""
    director = next((d for d in find_directors(assets, bundle) if director_name(assets, d) == "Monitor"), None)
    if director is None:
        return []
    timeline = assets.resolve(assets.tree(director).get("m_PlayableAsset"), director)
    bindings = track_bindings(assets, director)
    out = []

    def walk(pptrs, owner):
        for pptr in pptrs:
            track = assets.resolve(pptr, owner)
            if track is None:
                continue
            tree = assets.tree(track)
            if not tree.get("m_Muted", 0):
                out.append((track, tree, bindings.get(_key(track))))
            walk(tree.get("m_Children", []), track)

    walk(assets.tree(timeline).get("m_Tracks", []), timeline)
    return out


def _bake(clip: Clip, binding, duration: float, fps: int = 30) -> list[list[float]]:
    """Per component sparse keys of a float binding sampled over the live."""
    count = int(math.ceil(duration * fps)) + 1
    times = [i / fps for i in range(count)]
    samples = [clip.evaluate(binding, t) for t in times]
    return [_simplify(times, [s[c] for s in samples]) for c in range(binding.curve_count)]


def _infinite_clip(assets: AssetSet, tracks, game_object) -> tuple[Clip, object] | tuple[None, None]:
    """Recorded (infinite) clip of the AnimationTrack bound to this object's Animator, and its asset."""
    for track, tree, bound in tracks:
        if bound is None or assets.script_name(track) != "UnityEngine.Timeline.AnimationTrack":
            continue
        if _key(assets.game_object(bound)) != _key(game_object):
            continue
        anim = assets.resolve(tree.get("m_InfiniteClip"), track)
        if anim is not None:
            return Clip(assets.tree(anim)), anim
    return None, None


def _activation(assets: AssetSet, tracks, game_object) -> list[list[float]] | None:
    """[start, end] windows of the Activation track bound to this object; None when unbound."""
    for track, tree, bound in tracks:
        if bound is None or assets.script_name(track) != "UnityEngine.Timeline.ActivationTrack":
            continue
        if _key(assets.game_object(bound)) == _key(game_object):
            return [[round(float(c["m_Start"]), 4), round(float(c["m_Start"]) + float(c["m_Duration"]), 4)]
                    for c in tree.get("m_Clips", [])]
    return None


def export_chara_layers(assets: AssetSet, bundle: str, tracks, root_key, width, height, duration, report) -> list[dict]:
    """Monitor3DImage: idols rendered through a fixed virtual camera into a canvas rect."""
    layers = []
    for obj in assets.objects(bundle):
        if obj.type.name != "MonoBehaviour" or assets.script_name(obj) != "Campus.Live.Monitor.Monitor3DImage":
            continue
        tree = assets.tree(obj)
        go = assets.game_object(obj)
        vcam = assets.resolve(tree.get("targetCamera"), obj)
        if vcam is None:
            report["issues"].append(f"{assets.path(go)}: Monitor3DImage without target camera")
            continue
        vcam_go = assets.game_object(vcam)
        if assets.tree(assets.transform(vcam_go)).get("m_Father", {}).get("m_PathID"):
            report["issues"].append(f"{assets.path(vcam_go)}: parented virtual camera, pose exported as local")
        lens = assets.tree(vcam)["m_Lens"]
        camera = {"path": assets.path(vcam_go), "near": lens["NearClipPlane"], "far": lens["FarClipPlane"],
                  "focalLength": lens.get("FocalLength"), "fieldOfView": lens["FieldOfView"]}
        clip, _ = _infinite_clip(assets, tracks, vcam_go)
        if clip is not None:
            clip.name_attributes(["m_Lens.FocalLength", "m_Lens.FieldOfView", "m_Lens.Dutch"])
            for key, type_id, name in (("position", 4, "localPosition"), ("euler", 4, "localEulerAngles"),
                                       ("rotation", 4, "localRotation"), ("focalLength", 114, "m_Lens.FocalLength")):
                binding = clip.binding(type_id, name)
                if binding is not None:
                    camera[key] = _bake(clip, binding, duration)
        else:
            t = assets.tree(assets.transform(vcam_go))
            camera["position"] = [[0.0, t["m_LocalPosition"][c]] for c in "xyz"]
            camera["rotation"] = [[0.0, t["m_LocalRotation"][c]] for c in "xyzw"]
        layers.append({
            "path": assets.path(go),
            "rect": canvas_rect(assets, assets.transform(go), root_key, width, height),
            "active": _activation(assets, tracks, go) or ([[0.0, duration]] if assets.tree(go).get("m_IsActive", 1) else []),
            "camera": camera,
        })
    report["charaLayers"] = len(layers)
    return layers


def export_image_layers(assets: AssetSet, bundle: str, tracks, root_key, width, height, duration,
                        folder: Path, sprites: dict, report) -> list[dict]:
    """UI Images on the canvas (frames over the idol render): sprite / colour / enabled per time."""
    layers = []
    for obj in assets.objects(bundle):
        if obj.type.name != "MonoBehaviour" or assets.script_name(obj) != "UnityEngine.UI.Image":
            continue
        go = assets.game_object(obj)
        if not assets.path(go).startswith("Monitor/"):
            continue
        tree = assets.tree(obj)
        material = assets.resolve(tree.get("m_Material"), obj)
        material_info = None
        if material is not None:
            mt = assets.tree(material)
            colors = dict(mt["m_SavedProperties"]["m_Colors"])
            shader = assets.resolve(mt.get("m_Shader"), material)
            material_info = {"name": assets.name(material),
                             "shader": assets.tree(shader).get("m_ParsedForm", {}).get("m_Name") if shader is not None else None,
                             "emission": [colors.get("_EmissionColor", {}).get(c, 0.0) for c in "rgb"]}
        color = tree["m_Color"]
        layer = {
            "path": assets.path(go),
            "rect": canvas_rect(assets, assets.transform(go), root_key, width, height),
            "material": material_info,
            "defaults": {"enabled": bool(tree.get("m_Enabled", 1)) and bool(assets.tree(go).get("m_IsActive", 1)),
                         "color": [color[c] for c in "rgba"],
                         "sprite": export_sprite(assets, assets.resolve(tree.get("m_Sprite"), obj), folder, sprites)},
            "channels": {},
            "sprites": None,
        }
        # An Activation track keeps the object inactive outside its clips (hski-001: 73.25-74.55 s).
        active = _activation(assets, tracks, go)
        if active is not None:
            layer["active"] = active
        clip, anim = _infinite_clip(assets, tracks, go)
        if clip is not None:
            clip.name_attributes(["m_Enabled", "m_Sprite", "m_Color.r", "m_Color.g", "m_Color.b", "m_Color.a"])
            mapping = [export_sprite(assets, assets.resolve(p, anim), folder, sprites) for p in clip.pptr_mapping]
            for binding in clip.bindings:
                if binding.type_id != 114 or binding.path != 0:
                    continue
                if binding.is_pptr and binding.attribute_name == "m_Sprite":
                    # [time, sprite name or null] steps; the first step also covers earlier times.
                    layer["sprites"] = [[round(t, 4), mapping[i] if 0 <= i < len(mapping) else None]
                                        for t, i in clip.pptr_keys(binding)]
                elif binding.attribute_name in ("m_Enabled", "m_Color.r", "m_Color.g", "m_Color.b", "m_Color.a"):
                    layer["channels"][binding.attribute_name] = _bake(clip, binding, duration)[0]
        layers.append(layer)
    report["imageLayers"] = len(layers)
    return layers


def export_video_info(assets: AssetSet, bundle: str, tracks, root_key, width, height, folder: Path | None = None) -> list[dict]:
    """VideoPlayers on the canvas, their playing windows and the clip extracted as mp4.

    CampusVideoPlayerTrackBehaviour.PlayVideo enables the VideoImage (disabled in the prefab)
    once the player is prepared and StopVideo disables it again, so the video shows on the
    canvas for as long as a clip of the video track plays (decompiled; fktn-001 and hski-001
    both play their eff_cav_mov_<live> clip for the whole song)."""
    target_alpha = {}
    for track, tree, bound in tracks:
        if bound is not None and assets.script_name(track) == "Campus.Timeline.CampusTargetImageTrack":
            alphas = [assets.tree(assets.resolve(c.get("m_Asset"), track))["behaviour"]["alpha"] for c in tree.get("m_Clips", [])]
            target_alpha[assets.path(bound)] = max(alphas, default=0.0)
    out = []
    for obj in assets.objects(bundle):
        if obj.type.name != "VideoPlayer":
            continue
        go = assets.game_object(obj)
        tree = assets.tree(obj)
        clip = assets.resolve(tree.get("m_VideoClip"), obj)
        external = None
        if clip is None and tree.get("m_VideoClip", {}).get("m_FileID"):
            external = obj.assets_file.externals[tree["m_VideoClip"]["m_FileID"] - 1].path
        image = assets.component(go, script="Campus.Common.VideoImage")
        image_enabled = bool(image is not None and assets.tree(image).get("m_Enabled", 1))
        playing = []
        for track, track_tree, bound in tracks:
            if bound is not None and assets.path(bound) == assets.path(go) and "VideoPlayerTrack" in assets.script_name(track)                     and not track_tree.get("m_Muted", 0):
                playing += [[round(float(c["m_Start"]), 4), round(float(c["m_Start"]) + float(c["m_Duration"]), 4)]
                            for c in track_tree.get("m_Clips", [])]
        file = _export_video(assets, clip, folder) if clip is not None and folder is not None and image is not None else None
        out.append({
            "path": assets.path(go),
            "rect": canvas_rect(assets, assets.transform(go), root_key, width, height),
            "clip": assets.name(clip) if clip is not None else external,
            "size": [assets.tree(clip)["Width"], assets.tree(clip)["Height"]] if clip is not None else None,
            "loop": bool(tree.get("m_Looping", 0)),
            "videoImageEnabled": image_enabled,
            "targetImageAlpha": target_alpha,
            "playing": playing,
            "file": file,
            "shown": bool(file) and (bool(playing) or image_enabled),
        })
    return out


def _export_video(assets: AssetSet, clip, folder: Path) -> str | None:
    """The VideoClip's mp4 bytes (m_ExternalResources inside the bundle's .resource file)."""
    tree = assets.tree(clip)
    resource = tree.get("m_ExternalResources") or {}
    name = (resource.get("m_Source") or "").split("/")[-1].lower()
    if not name or not resource.get("m_Size"):
        return None
    data = None
    for env in assets.bundles.values():
        for container in env.files.values():
            for key, item in getattr(container, "files", {}).items():
                if key.lower() == name:
                    raw = item.bytes if hasattr(item, "bytes") else item.read()
                    data = raw[resource["m_Offset"]: resource["m_Offset"] + resource["m_Size"]]
    if not data or data[4:8] != b"ftyp":
        return None
    out = folder / f"{tree['m_Name']}.mp4"
    out.write_bytes(data)
    return out.name


def _canvas_meshes(scene_dir: Path) -> dict[str, int]:
    """Meshes drawn with Environment/CanvasEmission in an exported stage or prefab, with vertex
    counts. Their uv2 is written in the glb's vertex order (the scene exporter keeps Unity's order)."""
    data = (scene_dir / "scene.glb").read_bytes()
    length = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20:20 + length])
    materials = {i for i, m in enumerate(gltf.get("materials", []))
                 if m.get("extras", {}).get("unity", {}).get("shader") == CANVAS_EMISSION}
    out = {}
    for node in gltf.get("nodes", []):
        if "mesh" not in node:
            continue
        mesh = gltf["meshes"][node["mesh"]]
        if any(p.get("material") in materials for p in mesh["primitives"]):
            out[mesh.get("name") or node.get("name")] = gltf["accessors"][mesh["primitives"][0]["attributes"]["POSITION"]]["count"]
    return out


def build_monitor(assets: AssetSet, bundle: str, out: Path, duration: float, stage_dir: Path | None, mesh_bundles: list[Path],
                  prefab_dir: Path | None = None) -> tuple[dict | None, dict]:
    """`prefab_dir`: the exported live prefab, whose CanvasEmission meshes (kllj-001's elevator
    LED rims, Geo_Light) take their uv2 from the cmn-parts bundles in `mesh_bundles` too."""
    report = {"strips": 0, "sprites": 0, "uv2Meshes": [], "issues": []}
    rt = next((o for o in assets.objects(bundle) if o.type.name == "MonoBehaviour" and assets.script_name(o) == CANVAS_RT_SCRIPT), None)
    if rt is None:
        report["issues"].append("no CanvasRenderTexture")
        return None, report
    rtt = assets.tree(rt)
    height = int(rtt.get("_baseHeight", 768))
    width = int(round(height * float(rtt.get("_aspectRatio", 1.0))))
    folder = out / "monitor"
    folder.mkdir(parents=True, exist_ok=True)
    tracks = collect_strip_tracks(assets, bundle)
    sprites: dict = {}
    strips = []
    for obj in assets.objects(bundle):
        if obj.type.name != "MonoBehaviour" or assets.script_name(obj) != REPEAT_SCRIPT:
            continue
        tree = assets.tree(obj)
        go = assets.game_object(obj)
        rect = assets.tree(assets.transform(go))
        pos, size, pivot = rect["m_AnchoredPosition"], rect["m_SizeDelta"], rect["m_Pivot"]
        anchor = rect["m_AnchorMin"]
        x = anchor["x"] * width + pos["x"] - size["x"] * pivot["x"]
        y = anchor["y"] * height + pos["y"] - size["y"] * pivot["y"]
        path = assets.path(obj)
        defaults = _defaults(tree)
        strip = {
            "path": path, "rect": [round(x, 3), round(y, 3), size["x"], size["y"]],
            "active": bool(assets.tree(go).get("m_IsActive", 1)) and bool(tree.get("m_Enabled", 1)),
            "sprite": export_sprite(assets, assets.resolve(tree.get("m_Sprite"), obj), folder, sprites),
            "sprite2": export_sprite(assets, assets.resolve(tree.get("_sprite2"), obj), folder, sprites),
            "defaults": {k: round(v, 5) for k, v in defaults.items()},
            "channels": bake_strip(tracks.get(path, []), defaults, duration) if path in tracks else {},
        }
        strips.append(strip)
    strips.sort(key=lambda s: s["path"])
    report["strips"] = len(strips)
    report["animatedStrips"] = sum(1 for s in strips if s["channels"])

    canvas = assets.resolve(rtt.get("_canvas"), rt)
    root_key = _key(assets.transform(assets.game_object(canvas))) if canvas is not None else (0, 0)
    monitor_tracks = _monitor_tracks(assets, bundle)
    chara = export_chara_layers(assets, bundle, monitor_tracks, root_key, width, height, duration, report)
    images = export_image_layers(assets, bundle, monitor_tracks, root_key, width, height, duration, folder, sprites, report)
    videos = export_video_info(assets, bundle, monitor_tracks, root_key, width, height, out / "monitor")
    report["videosShown"] = sum(1 for v in videos if v["shown"])
    report["sprites"] = len(sprites)

    uv2 = {}
    scene_dirs = [d for d in (stage_dir, prefab_dir) if d is not None and (d / "scene.glb").is_file()]
    if scene_dirs:
        wanted = {}
        for scene_dir in scene_dirs:
            wanted.update(_canvas_meshes(scene_dir))
        mesh_assets = AssetSet(mesh_bundles) if mesh_bundles else None
        blob = bytearray()
        from UnityPy.helpers.MeshHelper import MeshHandler
        for path in mesh_bundles:
            for obj in mesh_assets.objects(path.name):
                if obj.type.name != "Mesh":
                    continue
                name = mesh_assets.name(obj)
                if name not in wanted or name in uv2:
                    continue
                handler = MeshHandler(obj.read())
                handler.process()
                source = handler.m_UV2
                if source is None or len(source) != wanted[name]:
                    report["issues"].append(f"{name}: uv2 missing or vertex count differs")
                    continue
                flat = [float(c) for uv in source for c in (uv[0], uv[1])]
                uv2[name] = {"offset": len(blob), "count": len(source)}
                blob += struct.pack(f"<{len(flat)}f", *flat)
        if blob:
            (folder / "uv2.bin").write_bytes(bytes(blob))
        report["uv2Meshes"] = sorted(uv2)
    data = {"format": "gakumas-monitor/1", "canvas": {"width": width, "height": height, "hdr": bool(rtt.get("_isHDRFormat", 1))},
            "sprites": sprites, "strips": strips, "chara": chara, "images": images, "videos": videos,
            "uv2": {"file": "uv2.bin", "meshes": uv2} if uv2 else None,
            "emissionShader": CANVAS_EMISSION, "screenShader": CANVAS_MONITOR}
    (folder / "monitor.json").write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    return data, report
