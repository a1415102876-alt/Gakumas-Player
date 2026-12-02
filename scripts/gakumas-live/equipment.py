"""Stage lighting equipment of a Gakumas live: fixtures and the equipment timeline.

The live prefab (tln_live_<live>) carries the whole lighting rig:
- EquipmentReceiver/<group>/...: fixtures (Campus.Live.Equipment.Environment.*). Each has an
  integer `id`. LiveLightBasic is a moving head: `horizontal` (pan) and `vertical` (tilt)
  transforms, a VLB.VolumetricLightBeamSD beam on its lens, ProFlare flares and the body
  renderer. LiveLightComponent drives a real Light; LiveDirectionalLight the key light.
- EquipmentController/<group>/...: EquipmentValue objects. `id` / `reverseId` are 448-bit
  sets (7 x int64) of fixture ids.
- Director "EquipmentController": LiveEquipment*Track per EquipmentValue, each with
  LiveEquipment*Clip assets and child "sub tracks" (isSubTrack) that share the parent's value.

What the runtime does with them (decompiled from the game, see README "灯光与设备"):
per frame every track resets the animation data of its ids; each active clip then adds
weight * curve(t) into intensity / color / v0 (yaw) / v1 (pitch) / v2 / v3 of every id it
covers, with a per-id delay (fire type) and +-1 factors (reverse flags). The first
EquipmentValue to touch an id in a frame owns it. LiveEquipmentStreamJob turns that into
stream data (color, intensity, yaw/pitch quaternions, beam parameters) that the fixtures
apply. That evaluation runs in the player (gakumas-live-equipment.js); this module only
exports the data it needs, in glTF space (X mirrored) for transforms.
"""

from __future__ import annotations

import math
from pathlib import Path

from timeline import director_name, exposed_references, find_directors, track_bindings
from unity_assets import AssetSet

NS = "Campus.Live.Equipment"
FIXTURE_SCRIPTS = {
    f"{NS}.Environment.LiveLightBasic": "light",
    f"{NS}.Environment.LiveLightComponent": "component",
    f"{NS}.Environment.LiveDirectionalLight": "directional",
    f"{NS}.Environment.LiveLaser": "laser",
    f"{NS}.Environment.LivePsyllium": "psyllium",
    f"{NS}.Environment.LiveParticleEffect": "particle",
}
TRACK_JOBS = {
    f"{NS}.Timeline.LiveEquipmentLightTrack": "light",
    f"{NS}.Timeline.LiveEquipmentDirectionalLightTrack": "directional",
    f"{NS}.Timeline.LiveEquipmentLaserTrack": "laser",
    f"{NS}.Timeline.LiveEquipmentPsylliumTrack": "psyllium",
    f"{NS}.Timeline.LiveEquipmentEffectTrack": "effect",
}
LIGHT_TYPES = {0: "spot", 1: "directional", 2: "point", 3: "area"}


# ---- math (Unity space in, glTF space out) ----------------------------------------------
def quat_matrix(q, t, s):
    x, y, z, w = q
    r = [
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ]
    return [[r[i][0] * s[0], r[i][1] * s[1], r[i][2] * s[2], t[i]] for i in range(3)] + [[0.0, 0.0, 0.0, 1.0]]


def mat_mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def identity():
    return [[1.0 if i == j else 0.0 for j in range(4)] for i in range(4)]


def to_gltf(m):
    """F * M * F with F = diag(-1, 1, 1, 1), as a column-major array for THREE.Matrix4.fromArray."""
    sign = [-1.0, 1.0, 1.0, 1.0]
    g = [[m[i][j] * sign[i] * sign[j] for j in range(4)] for i in range(4)]
    return [round(g[i][j], 6) for j in range(4) for i in range(4)]


def gltf_vec(v):
    return [round(-v[0], 6), round(v[1], 6), round(v[2], 6)]


def gltf_quat(q):
    return [round(q[0], 7), round(-q[1], 7), round(-q[2], 7), round(q[3], 7)]


def color_list(c):
    return [round(float(c[k]), 6) for k in "rgba"]


# ---- hierarchy helpers ----------------------------------------------------------------
class Hierarchy:
    def __init__(self, assets: AssetSet):
        self.assets = assets
        self._world = {}

    def transform_of(self, obj):
        go = self.assets.game_object(obj)
        return self.assets.transform(go) if go is not None else None

    def local(self, transform):
        t = self.assets.tree(transform)
        p, r, s = t["m_LocalPosition"], t["m_LocalRotation"], t["m_LocalScale"]
        return ([p["x"], p["y"], p["z"]], [r["x"], r["y"], r["z"], r["w"]], [s["x"], s["y"], s["z"]])

    def world(self, transform):
        if transform is None:
            return identity()
        key = (id(transform.assets_file), transform.path_id)
        if key not in self._world:
            p, r, s = self.local(transform)
            parent = self.assets.resolve(self.assets.tree(transform).get("m_Father"), transform)
            self._world[key] = mat_mul(self.world(parent), quat_matrix(r, p, s))
        return self._world[key]

    def parent(self, transform):
        return self.assets.resolve(self.assets.tree(transform).get("m_Father"), transform)


# ---- curves ------------------------------------------------------------------------------
def float_curve(c) -> dict | None:
    """Campus.Common.FloatCurve -> {valid, mode, value | keys, pre, post, template}."""
    if not isinstance(c, dict):
        return None
    out = {"valid": bool(c.get("isValid")), "mode": int(c.get("mode", 0)), "value": float(c.get("constant", 0.0) or 0.0)}
    curve = c.get("curve") or {}
    keys = curve.get("m_Curve") or []
    if keys:
        out["keys"] = [[round(k["time"], 6), round(k["value"], 6), k["inSlope"], k["outSlope"],
                        round(k.get("inWeight", 1 / 3), 6), round(k.get("outWeight", 1 / 3), 6), int(k.get("weightedMode", 0))]
                       for k in keys]
        out["pre"], out["post"] = int(curve.get("m_PreInfinity", 2)), int(curve.get("m_PostInfinity", 2))
    guid = c.get("templateGUID") or {}
    if guid.get("m_GuidLow") or guid.get("m_GuidHigh"):
        out["template"] = f"{guid.get('m_GuidHigh', 0):016x}{guid.get('m_GuidLow', 0):016x}"
    # JSON cannot hold +-inf: encode infinite slopes (stepped keys) as strings.
    for key in out.get("keys", []):
        for i in (2, 3):
            v = key[i]
            key[i] = "inf" if v == math.inf else "-inf" if v == -math.inf else round(v, 6)
    return out


def gradient(g) -> dict:
    """UnityEngine.Gradient -> {mode, colors: [[t, r, g, b]], alphas: [[t, a]]}."""
    colors = [[round(g[f"ctime{i}"] / 65535, 6)] + [round(g[f"key{i}"][k], 6) for k in "rgb"] for i in range(g["m_NumColorKeys"])]
    alphas = [[round(g[f"atime{i}"] / 65535, 6), round(g[f"key{i}"]["a"], 6)] for i in range(g["m_NumAlphaKeys"])]
    return {"mode": int(g.get("m_Mode", 0)), "colors": colors, "alphas": alphas}


def color_curve(c) -> dict | None:
    if not isinstance(c, dict):
        return None
    out = {"valid": bool(c.get("isValid")), "mode": int(c.get("mode", 0)), "value": color_list(c.get("constant") or {"r": 0, "g": 0, "b": 0, "a": 0})}
    if isinstance(c.get("curve"), dict) and "m_NumColorKeys" in c["curve"]:
        out["gradient"] = gradient(c["curve"])
    return out


def id_bits(value: dict) -> list[int]:
    out = []
    for word in range(7):
        bits = int(value.get(f"id{word}", 0)) & ((1 << 64) - 1)
        for bit in range(64):
            if bits >> bit & 1:
                out.append(word * 64 + bit)
    return out


def flags4(value) -> list[bool]:
    value = value or {}
    return [bool(value.get(f"v{i}", 0)) for i in range(4)]


# ---- fixtures ----------------------------------------------------------------------------
def _joints(assets: AssetSet, h: Hierarchy, obj, t: dict) -> dict:
    """Pan (`horizontal`) / tilt (`vertical`) joints of a moving head or laser."""
    joints = {}
    for name in ("horizontal", "vertical"):
        joint = assets.resolve(t.get(name), obj)
        if joint is None:
            continue
        p, r, s = h.local(joint)
        joints[name] = {"path": assets.path(joint), "parentWorld": to_gltf(h.world(h.parent(joint))),
                        "position": gltf_vec(p), "rotation": gltf_quat(r), "scale": [round(v, 6) for v in s],
                        "world": to_gltf(h.world(joint))}
    return joints


LASER_MATERIALS: dict = {}


def export_fixture(assets: AssetSet, h: Hierarchy, obj, kind: str) -> dict:
    t = assets.tree(obj)
    transform = h.transform_of(obj)
    out = {"id": int(t.get("id", -1)), "type": kind, "master": bool(t.get("master", 1)),
           "path": assets.path(obj), "world": to_gltf(h.world(transform))}
    if kind == "laser":
        # LiveLaser: the Beam renderer below the tilt joint draws `count` camera-facing strips
        # fanned over `angle` degrees about its local Y, along +Z (UpdatePlane / UpdateLaserVertex).
        out["joints"] = _joints(assets, h, obj, t)
        renderer = assets.resolve(t.get("_renderer"), obj)
        laser = {"color": color_list(t.get("color") or {"r": 1, "g": 1, "b": 1, "a": 1}),
                 "laserType": int(t.get("laserType", 0)), "lightType": int(t.get("lightType", 0)),
                 "count": int(t.get("laserCount", 0)), "angle": float(t.get("laserAngle", 0.0)),
                 "radius": float(t.get("radius", 0.01)), "length": float(t.get("length", 10.0)),
                 "randomSpeed": float(t.get("randomSpeed", 0.0)), "animationTime": float(t.get("animationTime", 0.0))}
        if renderer is not None:
            rt = h.transform_of(renderer)
            p, r, sc = h.local(rt)
            laser["renderer"] = {"path": assets.path(rt), "world": to_gltf(h.world(rt)), "parentWorld": to_gltf(h.world(h.parent(rt))),
                                 "position": gltf_vec(p), "rotation": gltf_quat(r), "scale": [round(v, 6) for v in sc]}
            for pointer in assets.tree(renderer).get("m_Materials") or []:
                material = assets.resolve(pointer, renderer)
                if material is not None:
                    LASER_MATERIALS.setdefault(assets.name(material), material)
        out["laser"] = laser
        return out
    if kind == "light":
        horizontal = assets.resolve(t.get("horizontal"), obj)
        vertical = assets.resolve(t.get("vertical"), obj)
        beam = assets.resolve(t.get("beam"), obj)
        joints = {}
        for name, joint in (("horizontal", horizontal), ("vertical", vertical)):
            if joint is None:
                continue
            p, r, s = h.local(joint)
            joints[name] = {"path": assets.path(joint), "parentWorld": to_gltf(h.world(h.parent(joint))),
                            "position": gltf_vec(p), "rotation": gltf_quat(r), "scale": [round(v, 6) for v in s],
                            "world": to_gltf(h.world(joint))}
        out["joints"] = joints
        if beam is not None:
            b = assets.tree(beam)
            beam_transform = h.transform_of(beam)
            out["beam"] = {
                "path": assets.path(beam), "world": to_gltf(h.world(beam_transform)),
                "spotAngle": b.get("spotAngle", 30.0), "coneRadiusStart": b.get("coneRadiusStart", 0.1),
                "fallOffStart": b.get("fallOffStart", 0.0), "fallOffEnd": b.get("fallOffEnd", 3.0),
                "fresnelPow": b.get("fresnelPow", 8.0), "intensityInside": b.get("intensityInside", 1.0),
                "intensityOutside": b.get("intensityOutside", 1.0), "intensityMultiplier": b.get("intensityMultiplier", 1.0),
                "attenuationEquation": b.get("attenuationEquation", 1), "attenuationCustomBlending": b.get("attenuationCustomBlending", 0.5),
                "glareFrontal": b.get("glareFrontal", 0.5), "glareBehind": b.get("glareBehind", 0.5),
                "noiseIntensity": b.get("noiseIntensity", 0.0), "cameraClippingDistance": b.get("cameraClippingDistance", 0.5),
                "depthBlendDistance": b.get("depthBlendDistance", 2.0), "blendingMode": b.get("blendingMode", 0),
            }
            # LiveLightBasic.UpdateInitialData: v1 = (1 - fresnelPow / 10 clamped, 0, fallOffEnd, spotAngle).
            out["initial"] = [min(max(1.0 - out["beam"]["fresnelPow"] / 10.0, 0.0), 1.0), 0.0, out["beam"]["fallOffEnd"], float(int(out["beam"]["spotAngle"]))]
        flares = []
        for pptr in t.get("flares") or []:
            flare = assets.resolve(pptr, obj)
            if flare is None:
                flares.append(None)
                continue
            ft = assets.tree(flare)
            ft_transform = h.transform_of(flare)
            sprites = [{"sprite": e.get("SpriteName"), "scale": e.get("Scale", 1.0), "brightness": e.get("Brightness", 1.0),
                        "angle": e.get("angle", 0.0), "tint": color_list(e.get("ElementTint") or {"r": 1, "g": 1, "b": 1, "a": 1}),
                        "position": e.get("position", -1.0), "visible": bool(e.get("Visible", 1)),
                        "anamorphic": [float((e.get("Anamorphic") or {}).get(k, 0.0)) for k in "xyz"]}
                       for e in ft.get("Elements") or []]
            # ProFlare globals: element size = GlobalScale x (transform scale) x element Scale,
            # colour = tint x Brightness x GlobalBrightness; distance / angle fades.
            # Occlusion: ProFlare fades the *whole* flare when the source is blocked (shapes stay).
            # Authored RaycastPhysics / pixelBasedOcclusion are often 0 on live fixtures; the player
            # approximates source visibility with a soft depth sample at the lens instead.
            mask = ft.get("mask") or {}
            pixel_mask = ft.get("pixelLayerMask") or {}
            flares.append({"path": assets.path(flare), "name": assets.name(assets.game_object(flare)),
                           "scale": h.local(ft_transform)[2][0], "elements": sprites,
                           "globalScale": float(ft.get("GlobalScale", 100.0)),
                           "multiplyScale": bool(ft.get("MultiplyScaleByTransformScale", 0)),
                           "globalBrightness": float(ft.get("GlobalBrightness", 1.0)),
                           "useDistanceScale": bool(ft.get("useDistanceScale", 0)),
                           "useDistanceFade": bool(ft.get("useDistanceFade", 0)),
                           "maxDistance": float(ft.get("GlobalMaxDistance", 150.0)),
                           "useAngleBrightness": bool(ft.get("UseAngleBrightness", 0)),
                           "useAngleScale": bool(ft.get("UseAngleScale", 0)),
                           "maxAngle": float(ft.get("maxAngle", 90.0)),
                           "raycastPhysics": bool(ft.get("RaycastPhysics", 0)),
                           "pixelBasedOcclusion": bool(ft.get("pixelBasedOcclusion", 0)),
                           "occludeScale": bool(ft.get("OccludeScale", 1)),
                           "occlusionBrightnessSpeed": float(ft.get("occlusionBrightnessSpeed", 32.0)),
                           "occlusionScaleSpeed": float(ft.get("occlusionScaleSpeed", 4.0)),
                           "layerMask": int(mask.get("m_Bits", 0) or 0),
                           "pixelLayerMask": int(pixel_mask.get("m_Bits", 0) or 0)})
            atlas = assets.resolve(ft.get("_Atlas"), flare)
            if atlas is not None:
                FLARE_ATLASES.setdefault((id(atlas.assets_file), atlas.path_id), atlas)
        out["flares"] = flares
        renderer = assets.resolve(t.get("renderer"), obj)
        out["renderer"] = assets.path(renderer) if renderer is not None else None
    elif kind in ("component", "directional"):
        light = assets.resolve(t.get("_light"), obj)
        if light is not None:
            lt = assets.tree(light)
            light_transform = h.transform_of(light)
            p, r, s = h.local(light_transform)
            out["light"] = {"path": assets.path(light), "type": LIGHT_TYPES.get(lt.get("m_Type"), lt.get("m_Type")),
                            "color": color_list(lt["m_Color"]), "intensity": lt.get("m_Intensity", 1.0),
                            "range": lt.get("m_Range", 10.0), "spotAngle": lt.get("m_SpotAngle", 30.0),
                            "innerSpotAngle": lt.get("m_InnerSpotAngle", 0.0), "enabled": bool(lt.get("m_Enabled", 1)),
                            "world": to_gltf(h.world(light_transform)), "parentWorld": to_gltf(h.world(h.parent(light_transform))),
                            "position": gltf_vec(p), "rotation": gltf_quat(r)}
        out["intensityScale"] = t.get("_intensityScale", 1.0)
    return out


# ---- tracks ------------------------------------------------------------------------------
def clip_params(assets: AssetSet, asset, track_obj, refs) -> dict:
    a = assets.tree(asset)
    curves = a.get("curves") or {}
    out = {
        "sub": bool(a.get("isSubTrack", 0)),
        "fire": int(a.get("_fireType", 0)), "delayInterval": a.get("_delayInterval", 0.0), "delayOffset": a.get("_delayOffset", 0.0),
        "useBpm": bool(a.get("_useBpm", 0)), "beat": int(a.get("_beat", 0)), "beatOffset": int(a.get("_beatOffset", 0)),
        "loop": int(a.get("m_Loop", 0)), "ignoreReverse": flags4(a.get("_ignoreReverseFlags")),
        "movingMode": int(a.get("_movingMode", 0)),
        "rotateSpeed": float_curve(a.get("rotateSpeed")), "rotateAngle": float_curve(a.get("rotateAngle")),
        "intensity": float_curve(curves.get("intensity")), "color": color_curve(curves.get("colorGradient")),
        "v0": float_curve(curves.get("Yow")), "v1": float_curve(curves.get("Pitch")),
        "v2": float_curve(curves.get("v2")), "v3": float_curve(curves.get("v3")),
    }
    target = a.get("_lookAtTarget") or {}
    name = target.get("exposedName")
    resolved = refs.get(int(name)) if name not in (None, "", "0") and str(name).lstrip("-").isdigit() else None
    out["lookAt"] = assets.path(resolved) if resolved is not None else None
    if "laserCount" in a:  # LiveEquipmentLaserClip (LiveEquipmentLaserAssetBehaviour)
        out["laser"] = {"laserType": int(a.get("laserType", 0)), "lightType": int(a.get("lightType", 0)),
                        "count": int(a.get("laserCount", 0)), "length": float(a.get("laserLength", 0)),
                        "radius": float(a.get("laserRadius", 0)), "angle": float_curve(a.get("laserAngle")),
                        "randomSpeed": float(a.get("randomSpeed", 0.0)), "lightOnTime": a.get("lightOnTime", 0.0),
                        "lightOffTime": a.get("lightOffTime", 0.0), "lightDelay": a.get("lightDelay", 0.0)}
    if "spotAngle" in a:  # LiveEquipmentLightClip
        out["light"] = {"spotAngle": int(a.get("spotAngle", 0)), "sideThickness": a.get("sideThickness", 0.0),
                        "rangeLimit": a.get("rangeLimit", 0.0), "noiseIntensity": a.get("noiseIntensity", 0.0),
                        "flareIndex": int(a.get("flareIndex", 0)), "flareScale": a.get("flareScale", 0.0),
                        "specular": float_curve(a.get("specularStrength")), "realLight": float_curve(a.get("realLightMultiplier"))}
    return out


def mix_curve(curve) -> list | None:
    keys = (curve or {}).get("m_Curve") or []
    if not keys:
        return None
    return [[round(k["time"], 6), round(k["value"], 6), k["inSlope"] if math.isfinite(k["inSlope"]) else 0.0,
             k["outSlope"] if math.isfinite(k["outSlope"]) else 0.0] for k in keys]


def export_tracks(assets: AssetSet, director, report) -> list[dict]:
    timeline = assets.resolve(assets.tree(director).get("m_PlayableAsset"), director)
    bindings = track_bindings(assets, director)
    refs = exposed_references(assets, director)
    values = {}
    tracks = []

    def value_entry(value_obj):
        key = (id(value_obj.assets_file), value_obj.path_id)
        if key not in values:
            vt = assets.tree(value_obj)
            target = assets.resolve(vt.get("targetTransform"), value_obj)
            values[key] = {"index": len(values), "path": assets.path(value_obj), "ids": id_bits(vt.get("id") or {}),
                           "reverse": id_bits(vt.get("reverseId") or {}), "target": assets.path(target) if target is not None else None}
        return values[key]["index"]

    def walk(track_pptrs, owner, inherited=None, depth=0):
        for pptr in track_pptrs:
            track = assets.resolve(pptr, owner)
            if track is None:
                continue
            script = assets.script_name(track)
            tree = assets.tree(track)
            value = inherited
            if script in TRACK_JOBS:
                bound = bindings.get((id(track.assets_file), track.path_id))
                if bound is not None and assets.script_name(bound) == f"{NS}.EquipmentValue":
                    value = value_entry(bound)
                if value is None:
                    report["issues"].append(f"track {tree.get('m_Name')} has no EquipmentValue")
                clips = []
                for clip in tree.get("m_Clips", []):
                    asset = assets.resolve(clip.get("m_Asset"), track)
                    if asset is None:
                        continue
                    start, duration = float(clip["m_Start"]), float(clip["m_Duration"])
                    entry = {"start": round(start, 6), "end": round(start + duration, 6),
                             "blendIn": max(0.0, float(clip.get("m_BlendInDuration", -1.0))),
                             "blendOut": max(0.0, float(clip.get("m_BlendOutDuration", -1.0))),
                             "easeIn": float(clip.get("m_EaseInDuration", 0.0)), "easeOut": float(clip.get("m_EaseOutDuration", 0.0)),
                             "timeScale": float(clip.get("m_TimeScale", 1.0)), "clipIn": float(clip.get("m_ClipIn", 0.0))}
                    mix_in, mix_out = mix_curve(clip.get("m_MixInCurve")), mix_curve(clip.get("m_MixOutCurve"))
                    if mix_in:
                        entry["mixIn"] = mix_in
                    if mix_out:
                        entry["mixOut"] = mix_out
                    entry.update(clip_params(assets, asset, track, refs))
                    clips.append(entry)
                if value is not None and not tree.get("m_Muted", 0):
                    reverse_flags = flags4((tree.get("_reverseFlags") or {}))
                    tracks.append({"name": tree.get("m_Name", ""), "job": TRACK_JOBS[script], "value": value,
                                   "depth": depth, "reverseFlags": reverse_flags, "clips": clips})
            walk(tree.get("m_Children", []), track, value if script in TRACK_JOBS else None, depth + 1)

    walk(assets.tree(timeline).get("m_Tracks", []), timeline)
    ordered = sorted(values.values(), key=lambda v: v["index"])
    return tracks, ordered


def bpm_segments(assets: AssetSet, bundle: str) -> list[dict]:
    """CampusBpmTimelineTrack clips of the master timeline; the runtime curve is stepped."""
    out = []
    for director in find_directors(assets, bundle):
        timeline = assets.resolve(assets.tree(director).get("m_PlayableAsset"), director)
        stack = list(assets.tree(timeline).get("m_Tracks", []))
        owner = timeline
        for pptr in stack:
            track = assets.resolve(pptr, owner)
            if track is None or assets.script_name(track) != "Campus.Timeline.CampusBpmTimelineTrack":
                continue
            for clip in assets.tree(track).get("m_Clips", []):
                asset = assets.resolve(clip.get("m_Asset"), track)
                behaviour = assets.tree(asset).get("behaviour", {}) if asset is not None else {}
                out.append({"start": round(float(clip["m_Start"]), 6), "end": round(float(clip["m_Start"]) + float(clip["m_Duration"]), 6),
                            "bpm": behaviour.get("Bpm", 0.0), "numerator": behaviour.get("beatNumerator", 4),
                            "denominator": behaviour.get("beatDenominator", 4)})
    return sorted(out, key=lambda s: s["start"])


FLARE_ATLASES: dict = {}


def export_flare_atlas(assets: AssetSet, out_dir: Path | None, report: dict) -> dict | None:
    """The ProFlareAtlas every flare draws from: its texture as PNG plus sprite name -> UV rect
    (x, y, width, height in [0, 1], Unity's bottom-left origin)."""
    if not FLARE_ATLASES:
        return None
    if len(FLARE_ATLASES) > 1:
        report["issues"].append(f"{len(FLARE_ATLASES)} flare atlases, exporting the first")
    atlas = next(iter(FLARE_ATLASES.values()))
    tree = assets.tree(atlas)
    sprites = {e.get("name"): [float(e["UV"][k]) for k in ("x", "y", "width", "height")]
               for e in tree.get("elementsList") or [] if e.get("UV")}
    texture = assets.resolve(tree.get("texture"), atlas)
    data = {"file": None, "sprites": sprites}
    if texture is not None and out_dir is not None:
        try:
            out_dir.mkdir(parents=True, exist_ok=True)
            texture.read().image.save(out_dir / "flare-atlas.png")
            data["file"] = "flare-atlas.png"
        except Exception as error:  # noqa: BLE001 (UnityPy decoders raise many types)
            report["issues"].append(f"flare atlas texture: {error}")
    return data


def export_laser_material(assets: AssetSet, out_dir: Path | None, report: dict) -> dict | None:
    """Campus/LaserShader material of the laser beams (additive): _BaseMap (strip atlas, the
    beam picks a column by u) and _NoiseMap as PNG."""
    if not LASER_MATERIALS:
        return None
    material = next(iter(LASER_MATERIALS.values()))
    props = assets.tree(material)["m_SavedProperties"]
    colors = dict(props.get("m_Colors", []))
    data = {"name": assets.name(material), "baseColor": color_list(colors.get("_BaseColor") or {"r": 1, "g": 1, "b": 1, "a": 1})}
    for key, slot in (("map", "_BaseMap"), ("noise", "_NoiseMap")):
        entry = next((v for k, v in props.get("m_TexEnvs", []) if k == slot), None)
        texture = assets.resolve(entry["m_Texture"], material) if entry else None
        data[key] = None
        if texture is None or out_dir is None:
            continue
        try:
            out_dir.mkdir(parents=True, exist_ok=True)
            name = f"laser-{key}.png"
            texture.read().image.save(out_dir / name)
            data[key] = name
        except Exception as error:  # noqa: BLE001
            report["issues"].append(f"laser texture {slot}: {error}")
    return data


def build_equipment(assets: AssetSet, bundle: str, out_dir: Path | None = None) -> tuple[dict | None, dict]:
    report = {"issues": [], "fixtures": {}, "tracks": 0, "clips": 0}
    director = next((d for d in find_directors(assets, bundle) if director_name(assets, d) == "EquipmentController"), None)
    if director is None:
        report["issues"].append("no EquipmentController director")
        return None, report
    h = Hierarchy(assets)
    FLARE_ATLASES.clear()
    LASER_MATERIALS.clear()
    fixtures = []
    for obj in assets.objects(bundle):
        if obj.type.name != "MonoBehaviour":
            continue
        kind = FIXTURE_SCRIPTS.get(assets.script_name(obj))
        if kind is None:
            continue
        fixtures.append(export_fixture(assets, h, obj, kind))
        report["fixtures"][kind] = report["fixtures"].get(kind, 0) + 1
    fixtures.sort(key=lambda f: (f["id"], f["path"]))
    tracks, values = export_tracks(assets, director, report)
    report["tracks"] = len(tracks)
    report["clips"] = sum(len(t["clips"]) for t in tracks)
    clips = [c for t in tracks for c in t["clips"]]
    report["templateCurves"] = sum(1 for c in clips for k in ("intensity", "v0", "v1", "v2", "v3") if (c.get(k) or {}).get("template"))
    report["rotateClips"] = sum(1 for c in clips if c["movingMode"] in (1, 2))
    report["lookAtClips"] = sum(1 for c in clips if c["lookAt"] and (c.get("v3") or {}).get("valid"))
    known = {f["id"] for f in fixtures}
    report["unknownIds"] = sorted({i for v in values for i in v["ids"]} - known)
    data = {"format": "gakumas-equipment/1", "space": "gltf", "bpm": bpm_segments(assets, bundle),
            "fixtures": fixtures, "values": values, "tracks": tracks,
            "flareAtlas": export_flare_atlas(assets, out_dir, report),
            "laserMaterial": export_laser_material(assets, out_dir, report)}
    return data, report
