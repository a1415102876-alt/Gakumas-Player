"""Post-processing / environment Volumes driven by the live timeline.

Most of a live's look (lightmap darkening and tint, sphere / depth fog, colour grading,
bloom, paraffin flares, vignette, the idol's light and rim) comes from URP Volumes under
the prefab's PostEffect/ (Override, Cut, lightmap, Fog, Other). They are disabled at rest;
CampusVolumeTimelineTrack clips switch them on. Decompiled behaviour
(CampusVolumeTimelineMixerBehaviour.ProcessFrame):

- a clip's playable activates its Volume's GameObject while the clip plays;
- per track, with one active clip: volume.weight = clip weight, priority = its own;
- with two overlapping clips: the one that started earlier gets weight 1 and its own
  priority, the later one gets the clip weight and priority + 1 (it blends on top);
- Unity's VolumeManager then lerps overridden parameters in ascending priority.

The profiles are written in the stage exporter's scene.json "volumes" format, so the player
resolves them with gakumas-scene-core.js resolveVolumeStack / sceneGrade / scenePost.
"""

from __future__ import annotations

import math

from timeline import director_name, exposed_references, find_directors, track_bindings
from unity_assets import AssetSet

VOLUME_TRACK = "Campus.Timeline.CampusVolumeTimelineTrack"
# Later lives (atbm, hkne) drive the same profiles from this track instead of a Volume
# component. The clip points straight at a VolumeProfile; the track binds to a
# CampusLiveVolumeController that carries the real `_priority`.
PROFILE_TRACK = "Campus.Timeline.CampusVolumeProfileTimelineTrack"
VOLUME_CONTROLLER = "Campus.live.CampusLiveVolumeController"
VOLUME_SCRIPT = "UnityEngine.Rendering.Volume"


def _profile_priority(name: str) -> float:
    """Match the Volume priorities on the older lives: lightmap 50, fog 100, cut ~200,
    paraffin/rim/override 205-210. A Dof track sits just above its cut so its VLDOF
    replaces the cut's. The first track of a band is the top one in the timeline."""
    key = name.lower()
    if "lightmap" in key:
        return 50.0
    if "fog" in key:
        return 100.0
    if "cut" in key:
        return 200.0
    if "paraffin" in key:
        return 205.0
    if "dof" in key:
        return 206.0
    if "rim" in key:
        return 208.0
    if "override" in key:
        return 210.0
    return 150.0


def _class_name(assets: AssetSet, obj) -> str:
    name = assets.script_name(obj)
    return name.rsplit(".", 1)[-1] if name else ""


def volume_profile(assets: AssetSet, profile) -> dict | None:
    """Same shape as gakumas-scene-export: {name, components: {Class: {field: {override, value}}}}."""
    if profile is None:
        return None
    tree = assets.tree(profile)
    components = {}
    for pptr in tree.get("components", []):
        component = assets.resolve(pptr, profile)
        if component is None:
            continue
        values = {}
        for field, value in assets.tree(component).items():
            if field in ("m_GameObject", "m_Enabled", "m_Script", "m_Name"):
                continue
            if isinstance(value, dict) and "m_OverrideState" in value:
                values[field] = {"override": bool(value["m_OverrideState"]), "value": _plain(value["m_Value"])}
            else:
                values[field] = _plain(value)
        components[_class_name(assets, component) or assets.name(component)] = values
    return {"name": tree.get("m_Name", ""), "components": components}


def _plain(value):
    """Drop PPtrs (textures, cubemaps) and non-finite floats so the JSON stays portable."""
    if isinstance(value, dict):
        if set(value) >= {"m_FileID", "m_PathID"}:
            return None
        return {k: _plain(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_plain(v) for v in value]
    if isinstance(value, float) and not math.isfinite(value):
        return None
    return value


def _volume_of(assets: AssetSet, obj):
    if obj is None:
        return None
    if obj.type.name == "MonoBehaviour" and assets.script_name(obj) == VOLUME_SCRIPT:
        return obj
    go = assets.game_object(obj)
    return assets.component(go, script=VOLUME_SCRIPT) if go is not None else None


def _active(assets: AssetSet, obj) -> bool:
    go = assets.game_object(obj)
    transform = assets.transform(go) if go is not None else None
    while transform is not None:
        game_object = assets.resolve(assets.tree(transform).get("m_GameObject"), transform)
        if game_object is not None and not assets.tree(game_object).get("m_IsActive", 1):
            return False
        transform = assets.resolve(assets.tree(transform).get("m_Father"), transform)
    return True


def export_volume(assets: AssetSet, obj) -> dict:
    tree = assets.tree(obj)
    return {
        "id": obj.path_id, "path": assets.path(obj),
        "enabled": bool(tree.get("m_Enabled", 1)) and _active(assets, obj),
        "global": bool(tree.get("m_IsGlobal", 1)), "priority": float(tree.get("priority", 0)),
        "weight": float(tree.get("weight", 1)), "blendDistance": float(tree.get("blendDistance", 0)),
        "profile": volume_profile(assets, assets.resolve(tree.get("sharedProfile"), obj)),
    }


def _mix(curve) -> list | None:
    keys = (curve or {}).get("m_Curve") or []
    if not keys:
        return None
    finite = lambda v: v if math.isfinite(v) else 0.0  # noqa: E731
    return [[round(k["time"], 6), round(k["value"], 6), finite(k["inSlope"]), finite(k["outSlope"])] for k in keys]


def _clip_entry(clip, volume_id: int) -> dict:
    start, duration = float(clip["m_Start"]), float(clip["m_Duration"])
    entry = {"start": round(start, 6), "end": round(start + duration, 6), "volume": volume_id,
             "blendIn": max(0.0, float(clip.get("m_BlendInDuration", -1.0))),
             "blendOut": max(0.0, float(clip.get("m_BlendOutDuration", -1.0))),
             "easeIn": float(clip.get("m_EaseInDuration", 0.0)), "easeOut": float(clip.get("m_EaseOutDuration", 0.0))}
    for key, field in (("mixIn", "m_MixInCurve"), ("mixOut", "m_MixOutCurve")):
        curve = _mix(clip.get(field))
        if curve:
            entry[key] = curve
    return entry


def _controller_priority(assets: AssetSet, obj) -> float | None:
    if obj is None:
        return None
    ctrl = obj if (obj.type.name == "MonoBehaviour" and assets.script_name(obj) == VOLUME_CONTROLLER) else None
    if ctrl is None:
        go = assets.game_object(obj) if obj.type.name != "GameObject" else obj
        ctrl = assets.component(go, script=VOLUME_CONTROLLER) if go is not None else None
    if ctrl is None:
        return None
    prio = assets.tree(ctrl).get("_priority")
    return float(prio) if prio is not None else None


def build_volumes(assets: AssetSet, bundle: str) -> tuple[dict, dict]:
    report = {"tracks": 0, "clips": 0, "unresolved": 0, "issues": []}
    volumes = {}
    tracks = []
    for director in find_directors(assets, bundle):
        name = director_name(assets, director)
        timeline = assets.resolve(assets.tree(director).get("m_PlayableAsset"), director)
        refs = exposed_references(assets, director)
        bindings = track_bindings(assets, director)
        # First track of a priority band is the top one in the timeline, so it wins ties.
        band_seen = {}

        def walk(pptrs, owner):
            for pptr in pptrs:
                track = assets.resolve(pptr, owner)
                if track is None:
                    continue
                tree = assets.tree(track)
                script = assets.script_name(track)
                if script in (VOLUME_TRACK, PROFILE_TRACK) and not tree.get("m_Muted", 0):
                    priority = None
                    if script == PROFILE_TRACK:
                        bound = bindings.get((id(track.assets_file), track.path_id))
                        priority = _controller_priority(assets, bound)
                        if priority is None:
                            base = _profile_priority(tree.get("m_Name", ""))
                            priority = base - band_seen.get(base, 0)
                            band_seen[base] = band_seen.get(base, 0) + 1
                    clips = []
                    for clip in tree.get("m_Clips", []):
                        asset = assets.resolve(clip.get("m_Asset"), track)
                        if asset is None:
                            continue
                        if script == VOLUME_TRACK:
                            exposed = (assets.tree(asset).get("volume") or {}).get("exposedName")
                            target = refs.get(int(exposed)) if str(exposed).lstrip("-").isdigit() else None
                            volume = _volume_of(assets, target)
                            if volume is None:
                                report["unresolved"] += 1
                                continue
                            if volume.path_id not in volumes:
                                volumes[volume.path_id] = export_volume(assets, volume)
                            volume_id = volume.path_id
                        else:
                            profile = assets.resolve(assets.tree(asset).get("volumeProfile"), asset)
                            if profile is None:
                                report["unresolved"] += 1
                                continue
                            volume_id = profile.path_id
                            if volume_id not in volumes:
                                label = clip.get("m_DisplayName") or tree.get("m_Name", "")
                                volumes[volume_id] = {
                                    "id": volume_id,
                                    "path": assets.path(profile) or f"PostEffect/{tree.get('m_Name', '')}/{label}",
                                    "enabled": False, "global": True, "priority": priority,
                                    "weight": 1.0, "blendDistance": 0.0,
                                    "profile": volume_profile(assets, profile),
                                }
                        clips.append(_clip_entry(clip, volume_id))
                    tracks.append({"director": name, "name": tree.get("m_Name", ""), "clips": clips})
                walk(tree.get("m_Children", []), track)

        walk(assets.tree(timeline).get("m_Tracks", []), timeline)
    # Volumes that are on without any clip (e.g. PostEffect/Other, priority 10).
    for obj in assets.objects(bundle):
        if obj.type.name == "MonoBehaviour" and assets.script_name(obj) == VOLUME_SCRIPT and obj.path_id not in volumes:
            entry = export_volume(assets, obj)
            if entry["enabled"]:
                volumes[obj.path_id] = entry
    report["tracks"] = len(tracks)
    report["clips"] = sum(len(t["clips"]) for t in tracks)
    report["volumes"] = len(volumes)
    report["alwaysOn"] = [v["path"] for v in volumes.values() if v["enabled"]]
    data = {"format": "gakumas-volumes/1", "volumes": sorted(volumes.values(), key=lambda v: v["id"]), "tracks": tracks}
    return data, report
